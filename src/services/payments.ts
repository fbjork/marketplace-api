import { eq } from 'drizzle-orm';
import Stripe from 'stripe';
import { db } from '../db';
import { type User, users } from '../db/schema';
import { AppError } from '../middleware/error';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || '', {
  apiVersion: '2024-11-20.acacia',
});

const RETURN_URL = process.env.STRIPE_RETURN_URL || 'http://localhost:3000';
const REFRESH_URL = process.env.STRIPE_REFRESH_URL || 'http://localhost:3000';

export async function createStripeConnectOnboardingLink(user: User): Promise<string> {
  let accountId = user.stripeAccountId;

  // Create a new Express account if user doesn't have one
  if (!accountId) {
    const account = await stripe.accounts.create({
      type: 'express',
      email: user.email,
      metadata: {
        userId: user.id.toString(),
      },
    });

    accountId = account.id;

    // Save the account ID to the user
    await db
      .update(users)
      .set({
        stripeAccountId: accountId,
        stripeAccountStatus: 'pending',
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));
  }

  // Create account link for onboarding
  const accountLink = await stripe.accountLinks.create({
    account: accountId,
    refresh_url: REFRESH_URL,
    return_url: RETURN_URL,
    type: 'account_onboarding',
  });

  return accountLink.url;
}

export async function createStripeCustomer(user: User): Promise<string> {
  if (user.stripeCustomerId) {
    return user.stripeCustomerId;
  }

  const customer = await stripe.customers.create({
    email: user.email,
    metadata: {
      userId: user.id.toString(),
    },
  });

  await db
    .update(users)
    .set({
      stripeCustomerId: customer.id,
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id));

  return customer.id;
}

export async function createPaymentIntent(
  amountInCents: number,
  customerId: string,
  metadata: Record<string, string>
): Promise<Stripe.PaymentIntent> {
  return stripe.paymentIntents.create({
    amount: amountInCents,
    currency: 'usd',
    customer: customerId,
    metadata,
    automatic_payment_methods: {
      enabled: true,
    },
  });
}

export async function createTransfer(
  amountInCents: number,
  destinationAccountId: string,
  transferGroup: string,
  metadata: Record<string, string>
): Promise<Stripe.Transfer> {
  return stripe.transfers.create({
    amount: amountInCents,
    currency: 'usd',
    destination: destinationAccountId,
    transfer_group: transferGroup,
    metadata,
  });
}

export async function getAccountStatus(
  accountId: string
): Promise<'pending' | 'active' | 'restricted' | 'disabled'> {
  const account = await stripe.accounts.retrieve(accountId);

  if (account.charges_enabled && account.payouts_enabled) {
    return 'active';
  }

  if (account.requirements?.disabled_reason) {
    return 'disabled';
  }

  if (account.requirements?.currently_due?.length) {
    return 'restricted';
  }

  return 'pending';
}

export function constructWebhookEvent(payload: string, signature: string): Stripe.Event {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!webhookSecret) {
    throw new AppError('WEBHOOK_ERROR', 'Webhook secret not configured', 500);
  }

  try {
    return stripe.webhooks.constructEvent(payload, signature, webhookSecret);
  } catch (err) {
    throw new AppError('WEBHOOK_ERROR', 'Invalid webhook signature', 400);
  }
}

export { stripe };
