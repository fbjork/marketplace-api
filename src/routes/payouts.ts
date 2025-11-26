import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { authMiddleware, requireSeller } from '../middleware/auth';
import * as payoutService from '../services/payouts';
import { PayoutListParams } from '../types';

const payouts = new Hono();

// All payout routes require authentication and seller role
payouts.use('*', authMiddleware);
payouts.use('*', requireSeller());

function formatPayoutResponse(payout: any) {
  return {
    id: payout.id,
    sellerId: payout.sellerId,
    orderId: payout.orderId,
    grossAmountInCents: payout.grossAmountInCents,
    commissionInCents: payout.commissionInCents,
    netAmountInCents: payout.netAmountInCents,
    commissionRate: Number.parseFloat(payout.commissionRate),
    status: payout.status,
    createdAt: payout.createdAt.toISOString(),
    paidAt: payout.paidAt?.toISOString() || null,
    ...(payout.order && {
      order: {
        id: payout.order.id,
        status: payout.order.status,
        totalInCents: payout.order.totalInCents,
        createdAt: payout.order.createdAt.toISOString(),
      },
    }),
  };
}

// GET /payouts - List seller's payouts
payouts.get('/', zValidator('query', PayoutListParams), async (c) => {
  const user = c.get('user');
  const params = c.req.valid('query');

  const { items, nextCursor, hasMore } = await payoutService.getSellerPayouts(user.id, params);

  return c.json({
    items: items.map(formatPayoutResponse),
    nextCursor,
    hasMore,
  });
});

// GET /payouts/summary - Get earnings dashboard summary
payouts.get('/summary', async (c) => {
  const user = c.get('user');

  const summary = await payoutService.getPayoutSummary(user.id);

  return c.json(summary);
});

export default payouts;
