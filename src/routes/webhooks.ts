import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { db } from "../db";
import { users } from "../db/schema";
import { handlePaymentSucceeded } from "../services/orders";
import { constructWebhookEvent } from "../services/payments";
import { handlePayoutFailed, handlePayoutPaid } from "../services/payouts";

const webhooks = new Hono();

// POST /webhooks/stripe - Handle Stripe webhook events
webhooks.post("/stripe", async (c) => {
  const signature = c.req.header("stripe-signature");

  if (!signature) {
    return c.json(
      { error: "MISSING_SIGNATURE", message: "Missing Stripe signature" },
      400,
    );
  }

  // Get raw body for signature verification
  const rawBody = await c.req.text();

  let event;
  try {
    event = constructWebhookEvent(rawBody, signature);
  } catch (error) {
    console.error("Webhook signature verification failed:", error);
    return c.json(
      { error: "INVALID_SIGNATURE", message: "Invalid webhook signature" },
      400,
    );
  }

  // Handle different event types
  switch (event.type) {
    case "payment_intent.succeeded": {
      const paymentIntent = event.data.object;
      console.log(`Payment succeeded: ${paymentIntent.id}`);
      await handlePaymentSucceeded(paymentIntent.id);
      break;
    }

    case "payment_intent.payment_failed": {
      const paymentIntent = event.data.object;
      console.log(`Payment failed: ${paymentIntent.id}`);
      // Optionally handle payment failure (e.g., notify user)
      break;
    }

    case "account.updated": {
      // Handle Stripe Connect account updates
      const account = event.data.object;

      // Find user with this Stripe account
      const user = await db.query.users.findFirst({
        where: eq(users.stripeAccountId, account.id),
      });

      if (user) {
        let newStatus: "pending" | "active" | "restricted" | "disabled" =
          "pending";

        if (account.charges_enabled && account.payouts_enabled) {
          newStatus = "active";
        } else if (account.requirements?.disabled_reason) {
          newStatus = "disabled";
        } else if (account.requirements?.currently_due?.length) {
          newStatus = "restricted";
        }

        await db
          .update(users)
          .set({
            stripeAccountStatus: newStatus,
            updatedAt: new Date(),
          })
          .where(eq(users.id, user.id));
      }
      break;
    }

    case "transfer.paid": {
      const transfer = event.data.object;
      console.log(`Transfer paid: ${transfer.id}`);
      await handlePayoutPaid(transfer.id);
      break;
    }

    case "transfer.failed": {
      const transfer = event.data.object;
      console.log(`Transfer failed: ${transfer.id}`);
      await handlePayoutFailed(transfer.id);
      break;
    }

    default:
      console.log(`Unhandled event type: ${event.type}`);
  }

  return c.json({ received: true });
});

export default webhooks;
