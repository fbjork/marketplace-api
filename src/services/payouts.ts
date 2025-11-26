import { and, desc, eq, gt } from 'drizzle-orm';
import { db } from '../db';
import { orders, type Payout, payouts } from '../db/schema';
import { NotFoundError, ValidationError } from '../middleware/error';
import type { PayoutListParams } from '../types';
import { createTransfer, getAccountStatus } from './payments';

// Default commission rate (10%)
const DEFAULT_COMMISSION_RATE = 0.1;

export interface PayoutSummary {
  totalEarningsInCents: number;
  totalCommissionInCents: number;
  totalNetInCents: number;
  pendingPayoutsInCents: number;
  pendingPayoutsCount: number;
}

export function calculateCommission(
  grossAmountInCents: number,
  commissionRate: number = DEFAULT_COMMISSION_RATE
): { commissionInCents: number; netAmountInCents: number } {
  const commissionInCents = Math.round(grossAmountInCents * commissionRate);
  const netAmountInCents = grossAmountInCents - commissionInCents;
  return { commissionInCents, netAmountInCents };
}

export async function createPayoutForOrderItem(
  sellerId: number,
  orderId: number,
  grossAmountInCents: number,
  commissionRate: number = DEFAULT_COMMISSION_RATE
): Promise<Payout> {
  const { commissionInCents, netAmountInCents } = calculateCommission(
    grossAmountInCents,
    commissionRate
  );

  const [payout] = await db
    .insert(payouts)
    .values({
      sellerId,
      orderId,
      grossAmountInCents,
      commissionInCents,
      netAmountInCents,
      commissionRate: commissionRate.toString(),
      status: 'pending',
    })
    .returning();

  return payout;
}

export async function processPayoutsForDeliveredOrder(orderId: number): Promise<void> {
  const order = await db.query.orders.findFirst({
    where: eq(orders.id, orderId),
    with: {
      items: true,
    },
  });

  if (!order || order.status !== 'delivered') {
    return;
  }

  // Group items by seller
  const sellerTotals = new Map<number, number>();
  for (const item of order.items) {
    if (item.status === 'delivered') {
      const current = sellerTotals.get(item.sellerId) || 0;
      sellerTotals.set(item.sellerId, current + item.priceInCents * item.quantity);
    }
  }

  // Create payouts for each seller
  for (const [sellerId, grossAmount] of sellerTotals) {
    // Check if payout already exists
    const existingPayout = await db.query.payouts.findFirst({
      where: and(eq(payouts.sellerId, sellerId), eq(payouts.orderId, orderId)),
    });

    if (!existingPayout) {
      await createPayoutForOrderItem(sellerId, orderId, grossAmount);
    }
  }
}

export async function initiatePayoutTransfer(payoutId: number): Promise<Payout> {
  const payout = await db.query.payouts.findFirst({
    where: eq(payouts.id, payoutId),
    with: {
      seller: true,
    },
  });

  if (!payout) {
    throw new NotFoundError('Payout', payoutId);
  }

  if (payout.status !== 'pending') {
    throw new ValidationError('Payout is not in pending status');
  }

  const seller = (payout as any).seller;
  if (!seller?.stripeAccountId) {
    throw new ValidationError('Seller has not connected a Stripe account');
  }

  // Verify account is active
  const accountStatus = await getAccountStatus(seller.stripeAccountId);
  if (accountStatus !== 'active') {
    throw new ValidationError(`Seller Stripe account is ${accountStatus}`);
  }

  // Update payout to processing
  await db.update(payouts).set({ status: 'processing' }).where(eq(payouts.id, payoutId));

  try {
    // Create the Stripe transfer
    const transfer = await createTransfer(
      payout.netAmountInCents,
      seller.stripeAccountId,
      `order_${payout.orderId}`,
      {
        payoutId: payout.id.toString(),
        sellerId: payout.sellerId.toString(),
        orderId: payout.orderId.toString(),
      }
    );

    // Update payout with transfer ID
    const [updated] = await db
      .update(payouts)
      .set({
        stripeTransferId: transfer.id,
        status: 'paid',
        paidAt: new Date(),
      })
      .where(eq(payouts.id, payoutId))
      .returning();

    return updated;
  } catch (error) {
    // Mark payout as failed
    const [failed] = await db
      .update(payouts)
      .set({ status: 'failed' })
      .where(eq(payouts.id, payoutId))
      .returning();

    console.error(`Payout transfer failed for payout ${payoutId}:`, error);
    return failed;
  }
}

export async function getSellerPayouts(
  sellerId: number,
  params: PayoutListParams
): Promise<{ items: Payout[]; nextCursor: string | null; hasMore: boolean }> {
  const conditions = [eq(payouts.sellerId, sellerId)];

  if (params.status) {
    conditions.push(eq(payouts.status, params.status));
  }

  if (params.cursor) {
    const cursorId = Number.parseInt(params.cursor, 10);
    if (!isNaN(cursorId)) {
      conditions.push(gt(payouts.id, cursorId));
    }
  }

  const limit = params.limit ?? 20;

  const items = await db.query.payouts.findMany({
    where: and(...conditions),
    with: {
      order: true,
    },
    orderBy: [desc(payouts.createdAt)],
    limit: limit + 1,
  });

  const hasMore = items.length > limit;
  const resultItems = hasMore ? items.slice(0, limit) : items;
  const nextCursor =
    hasMore && resultItems.length > 0 ? resultItems[resultItems.length - 1].id.toString() : null;

  return { items: resultItems, nextCursor, hasMore };
}

export async function getPayoutSummary(sellerId: number): Promise<PayoutSummary> {
  // Get all payouts for this seller
  const allPayouts = await db.query.payouts.findMany({
    where: eq(payouts.sellerId, sellerId),
  });

  let totalEarningsInCents = 0;
  let totalCommissionInCents = 0;
  let totalNetInCents = 0;
  let pendingPayoutsInCents = 0;
  let pendingPayoutsCount = 0;

  for (const payout of allPayouts) {
    totalEarningsInCents += payout.grossAmountInCents;
    totalCommissionInCents += payout.commissionInCents;
    totalNetInCents += payout.netAmountInCents;

    if (payout.status === 'pending') {
      pendingPayoutsInCents += payout.netAmountInCents;
      pendingPayoutsCount++;
    }
  }

  return {
    totalEarningsInCents,
    totalCommissionInCents,
    totalNetInCents,
    pendingPayoutsInCents,
    pendingPayoutsCount,
  };
}

export async function handlePayoutPaid(stripeTransferId: string): Promise<void> {
  const payout = await db.query.payouts.findFirst({
    where: eq(payouts.stripeTransferId, stripeTransferId),
  });

  if (!payout) {
    console.error(`Payout not found for transfer: ${stripeTransferId}`);
    return;
  }

  if (payout.status !== 'paid') {
    await db
      .update(payouts)
      .set({ status: 'paid', paidAt: new Date() })
      .where(eq(payouts.id, payout.id));
  }
}

export async function handlePayoutFailed(stripeTransferId: string): Promise<void> {
  const payout = await db.query.payouts.findFirst({
    where: eq(payouts.stripeTransferId, stripeTransferId),
  });

  if (!payout) {
    console.error(`Payout not found for transfer: ${stripeTransferId}`);
    return;
  }

  await db.update(payouts).set({ status: 'failed' }).where(eq(payouts.id, payout.id));
}
