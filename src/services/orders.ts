import { and, desc, eq, gt } from "drizzle-orm";
import { db } from "../db";
import {
  type NewOrder,
  type Order,
  type OrderItem,
  orderItems,
  orders,
  products,
  users,
} from "../db/schema";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "../middleware/error";
import type {
  OrderItemStatus,
  OrderListParams,
  SellerOrderListParams,
} from "../types";
import { calculateCartTotal, clearCart, getCartWithItems } from "./cart";
import * as notifications from "./notifications";
import { createPaymentIntent, createStripeCustomer } from "./payments";
import * as payoutService from "./payouts";
import { decrementInventory, incrementInventory } from "./products";

export interface OrderWithItems extends Order {
  items: (OrderItem & { product?: any; seller?: any })[];
}

export interface InventoryConflict {
  productId: number;
  productName: string;
  requestedQuantity: number;
  availableQuantity: number;
}

export async function createOrderFromCart(
  userId: number,
): Promise<{ order: OrderWithItems; clientSecret: string }> {
  const cart = await getCartWithItems(userId);

  if (cart.items.length === 0) {
    throw new ValidationError("Cart is empty");
  }

  // Validate inventory for all items
  const conflicts: InventoryConflict[] = [];

  for (const item of cart.items) {
    const product = await db.query.products.findFirst({
      where: eq(products.id, item.productId),
    });

    if (!product) {
      conflicts.push({
        productId: item.productId,
        productName: "Unknown product",
        requestedQuantity: item.quantity,
        availableQuantity: 0,
      });
      continue;
    }

    if (product.status !== "active") {
      conflicts.push({
        productId: item.productId,
        productName: product.name,
        requestedQuantity: item.quantity,
        availableQuantity: 0,
      });
      continue;
    }

    if (product.inventory < item.quantity) {
      conflicts.push({
        productId: item.productId,
        productName: product.name,
        requestedQuantity: item.quantity,
        availableQuantity: product.inventory,
      });
    }
  }

  if (conflicts.length > 0) {
    const error = new ConflictError("Some items have insufficient inventory");
    (error as any).conflictingItems = conflicts;
    throw error;
  }

  // Get or create Stripe customer
  const user = await db.query.users.findFirst({
    where: eq(users.id, userId),
  });

  if (!user) {
    throw new NotFoundError("User", userId);
  }

  const stripeCustomerId = await createStripeCustomer(user);

  // Calculate total
  const totalInCents = calculateCartTotal(cart.items);

  // Create the order
  const [order] = await db
    .insert(orders)
    .values({
      buyerId: userId,
      totalInCents,
      status: "pending",
    } as NewOrder)
    .returning();

  // Create order items
  for (const item of cart.items) {
    const product = await db.query.products.findFirst({
      where: eq(products.id, item.productId),
    });

    if (product) {
      await db.insert(orderItems).values({
        orderId: order.id,
        productId: item.productId,
        sellerId: product.sellerId,
        quantity: item.quantity,
        priceInCents: item.priceInCents,
        status: "pending",
      });
    }
  }

  // Create payment intent
  const paymentIntent = await createPaymentIntent(
    totalInCents,
    stripeCustomerId,
    {
      orderId: order.id.toString(),
      userId: userId.toString(),
    },
  );

  // Update order with payment intent ID
  await db
    .update(orders)
    .set({ stripePaymentIntentId: paymentIntent.id })
    .where(eq(orders.id, order.id));

  // Clear the cart
  await clearCart(userId);

  // Get full order with items
  const orderWithItems = await getOrderById(order.id, userId);

  return {
    order: orderWithItems!,
    clientSecret: paymentIntent.client_secret!,
  };
}

export async function getOrderById(
  orderId: number,
  userId?: number,
): Promise<OrderWithItems | null> {
  const order = await db.query.orders.findFirst({
    where: userId
      ? and(eq(orders.id, orderId), eq(orders.buyerId, userId))
      : eq(orders.id, orderId),
    with: {
      items: {
        with: {
          product: {
            with: {
              seller: true,
              category: true,
            },
          },
          seller: true,
        },
      },
    },
  });

  return order || null;
}

export async function getBuyerOrders(
  userId: number,
  params: OrderListParams,
): Promise<{
  items: OrderWithItems[];
  nextCursor: string | null;
  hasMore: boolean;
}> {
  const conditions = [eq(orders.buyerId, userId)];

  if (params.status) {
    conditions.push(eq(orders.status, params.status));
  }

  if (params.cursor) {
    const cursorId = Number.parseInt(params.cursor, 10);
    if (!Number.isNaN(cursorId)) {
      conditions.push(gt(orders.id, cursorId));
    }
  }

  const limit = params.limit ?? 20;

  const items = await db.query.orders.findMany({
    where: and(...conditions),
    with: {
      items: {
        with: {
          product: {
            with: {
              seller: true,
              category: true,
            },
          },
          seller: true,
        },
      },
    },
    orderBy: [desc(orders.createdAt)],
    limit: limit + 1,
  });

  const hasMore = items.length > limit;
  const resultItems = hasMore ? items.slice(0, limit) : items;
  const nextCursor =
    hasMore && resultItems.length > 0
      ? resultItems[resultItems.length - 1].id.toString()
      : null;

  return { items: resultItems, nextCursor, hasMore };
}

export async function cancelOrder(
  orderId: number,
  userId: number,
): Promise<OrderWithItems> {
  const order = await getOrderById(orderId, userId);

  if (!order) {
    throw new NotFoundError("Order", orderId);
  }

  // Can only cancel pending orders
  if (order.status !== "pending" && order.status !== "paid") {
    throw new ValidationError(
      "Can only cancel orders that have not been shipped",
    );
  }

  // Check if any items have been shipped
  const shippedItems = order.items.filter(
    (item) => item.status === "shipped" || item.status === "delivered",
  );

  if (shippedItems.length > 0) {
    throw new ValidationError(
      "Cannot cancel order - some items have already shipped",
    );
  }

  // Restore inventory for all items
  for (const item of order.items) {
    await incrementInventory(item.productId, item.quantity);
  }

  // Update order status
  await db
    .update(orders)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(eq(orders.id, orderId));

  // Notify buyer
  const buyer = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (buyer) {
    await notifications.notifyOrderCancelled(buyer, order);
  }

  return (await getOrderById(orderId))!;
}

export async function handlePaymentSucceeded(
  paymentIntentId: string,
): Promise<void> {
  const order = await db.query.orders.findFirst({
    where: eq(orders.stripePaymentIntentId, paymentIntentId),
    with: {
      items: true,
      buyer: true,
    },
  });

  if (!order) {
    console.error(`Order not found for payment intent: ${paymentIntentId}`);
    return;
  }

  // Update order status to paid
  await db
    .update(orders)
    .set({ status: "paid", updatedAt: new Date() })
    .where(eq(orders.id, order.id));

  // Decrement inventory for all items
  for (const item of order.items) {
    await decrementInventory(item.productId, item.quantity);
  }

  // Notify buyer
  if ((order as any).buyer) {
    await notifications.notifyOrderPaid((order as any).buyer, order);
  }

  // Notify sellers about new order
  const sellerIds = [...new Set(order.items.map((item) => item.sellerId))];
  for (const sellerId of sellerIds) {
    const seller = await db.query.users.findFirst({
      where: eq(users.id, sellerId),
    });
    if (seller) {
      const sellerItems = order.items.filter(
        (item) => item.sellerId === sellerId,
      );
      await notifications.notifySellerNewOrder(seller, order, sellerItems);
    }
  }
}

// Seller order management
export async function getSellerOrderItems(
  sellerId: number,
  params: SellerOrderListParams,
): Promise<{
  items: OrderItem[];
  nextCursor: string | null;
  hasMore: boolean;
}> {
  const conditions = [eq(orderItems.sellerId, sellerId)];

  if (params.status) {
    conditions.push(eq(orderItems.status, params.status));
  }

  if (params.cursor) {
    const cursorId = Number.parseInt(params.cursor, 10);
    if (!isNaN(cursorId)) {
      conditions.push(gt(orderItems.id, cursorId));
    }
  }

  const limit = params.limit ?? 20;

  const items = await db.query.orderItems.findMany({
    where: and(...conditions),
    with: {
      product: true,
      order: true,
    },
    orderBy: [desc(orderItems.id)],
    limit: limit + 1,
  });

  const hasMore = items.length > limit;
  const resultItems = hasMore ? items.slice(0, limit) : items;
  const nextCursor =
    hasMore && resultItems.length > 0
      ? resultItems[resultItems.length - 1].id.toString()
      : null;

  return { items: resultItems, nextCursor, hasMore };
}

const ORDER_ITEM_STATUS_TRANSITIONS: Record<
  OrderItemStatus,
  OrderItemStatus[]
> = {
  pending: ["processing"],
  processing: ["shipped"],
  shipped: ["delivered"],
  delivered: [],
};

export async function updateOrderItemStatus(
  orderItemId: number,
  sellerId: number,
  newStatus: OrderItemStatus,
): Promise<OrderItem> {
  const item = await db.query.orderItems.findFirst({
    where: and(
      eq(orderItems.id, orderItemId),
      eq(orderItems.sellerId, sellerId),
    ),
    with: {
      order: true,
    },
  });

  if (!item) {
    throw new NotFoundError("Order item", orderItemId);
  }

  // Validate status transition
  const allowedTransitions =
    ORDER_ITEM_STATUS_TRANSITIONS[item.status as OrderItemStatus] || [];
  if (!allowedTransitions.includes(newStatus)) {
    throw new ValidationError(
      `Cannot transition from ${item.status} to ${newStatus}. Allowed: ${allowedTransitions.join(", ") || "none"}`,
    );
  }

  // Update the item status
  const [updated] = await db
    .update(orderItems)
    .set({ status: newStatus })
    .where(eq(orderItems.id, orderItemId))
    .returning();

  // Send notification for shipped items
  if (newStatus === "shipped") {
    const order = await db.query.orders.findFirst({
      where: eq(orders.id, item.orderId),
      with: { buyer: true },
    });
    const seller = await db.query.users.findFirst({
      where: eq(users.id, sellerId),
    });
    if (order && (order as any).buyer && seller) {
      await notifications.notifyOrderItemShipped(
        (order as any).buyer,
        seller,
        order,
        updated,
      );
    }
  }

  // Check if all items in the order have the same status and update order accordingly
  await updateOrderStatusBasedOnItems(item.orderId);

  return updated;
}

async function updateOrderStatusBasedOnItems(orderId: number): Promise<void> {
  const order = await db.query.orders.findFirst({
    where: eq(orders.id, orderId),
    with: {
      items: true,
      buyer: true,
    },
  });

  if (!order) return;

  const allDelivered = order.items.every((item) => item.status === "delivered");
  const anyShipped = order.items.some(
    (item) => item.status === "shipped" || item.status === "delivered",
  );
  const anyProcessing = order.items.some(
    (item) => item.status === "processing",
  );

  let newStatus = order.status;

  if (allDelivered) {
    newStatus = "delivered";
  } else if (anyShipped) {
    newStatus = "shipped";
  } else if (anyProcessing) {
    newStatus = "processing";
  }

  if (newStatus !== order.status) {
    await db
      .update(orders)
      .set({ status: newStatus, updatedAt: new Date() })
      .where(eq(orders.id, orderId));

    // Notify buyer when order is fully delivered
    if (newStatus === "delivered" && (order as any).buyer) {
      await notifications.notifyOrderDelivered((order as any).buyer, order);

      // Create payouts for sellers when order is delivered
      await payoutService.processPayoutsForDeliveredOrder(orderId);
    }
  }
}
