import type { Order, OrderItem, User } from '../db/schema';

// Notification service stub - can be extended with email providers like SendGrid, Postmark, etc.

export interface NotificationPayload {
  to: string;
  subject: string;
  body: string;
  type: 'order_created' | 'order_paid' | 'order_shipped' | 'order_delivered' | 'order_cancelled';
}

// In-memory queue for development/testing
const notificationQueue: NotificationPayload[] = [];

export async function sendNotification(payload: NotificationPayload): Promise<void> {
  // In production, integrate with an email provider
  // For now, log and queue notifications
  console.log(`[Notification] ${payload.type}: ${payload.subject} -> ${payload.to}`);
  notificationQueue.push(payload);
}

export async function notifyOrderCreated(buyer: User, order: Order): Promise<void> {
  await sendNotification({
    to: buyer.email,
    subject: `Order #${order.id} Created`,
    body: `Your order has been created. Total: $${(order.totalInCents / 100).toFixed(2)}`,
    type: 'order_created',
  });
}

export async function notifyOrderPaid(buyer: User, order: Order): Promise<void> {
  await sendNotification({
    to: buyer.email,
    subject: `Order #${order.id} Payment Confirmed`,
    body: `Your payment has been confirmed. Your order is now being processed.`,
    type: 'order_paid',
  });
}

export async function notifyOrderItemShipped(
  buyer: User,
  seller: User,
  order: Order,
  item: OrderItem
): Promise<void> {
  // Notify buyer
  await sendNotification({
    to: buyer.email,
    subject: `Item Shipped - Order #${order.id}`,
    body: `An item from your order has been shipped by ${seller.firstName || 'the seller'}.`,
    type: 'order_shipped',
  });
}

export async function notifyOrderDelivered(buyer: User, order: Order): Promise<void> {
  await sendNotification({
    to: buyer.email,
    subject: `Order #${order.id} Delivered`,
    body: `Your order has been delivered. Thank you for shopping with us!`,
    type: 'order_delivered',
  });
}

export async function notifyOrderCancelled(buyer: User, order: Order): Promise<void> {
  await sendNotification({
    to: buyer.email,
    subject: `Order #${order.id} Cancelled`,
    body: `Your order has been cancelled.`,
    type: 'order_cancelled',
  });
}

export async function notifySellerNewOrder(
  seller: User,
  order: Order,
  items: OrderItem[]
): Promise<void> {
  const totalForSeller = items.reduce((sum, item) => sum + item.priceInCents * item.quantity, 0);

  await sendNotification({
    to: seller.email,
    subject: `New Order Received - #${order.id}`,
    body: `You have received a new order for $${(totalForSeller / 100).toFixed(2)}.`,
    type: 'order_created',
  });
}

// For testing/debugging
export function getNotificationQueue(): NotificationPayload[] {
  return [...notificationQueue];
}

export function clearNotificationQueue(): void {
  notificationQueue.length = 0;
}
