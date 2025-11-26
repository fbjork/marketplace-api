import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { authMiddleware, requireSeller } from "../middleware/auth";
import { ConflictError } from "../middleware/error";
import * as orderService from "../services/orders";
import {
  OrderListParams,
  SellerOrderListParams,
  UpdateOrderItemStatusRequest,
} from "../types";

const orders = new Hono();

// All order routes require authentication
orders.use("*", authMiddleware);

function formatOrderResponse(order: orderService.OrderWithItems) {
  return {
    id: order.id,
    buyerId: order.buyerId,
    status: order.status,
    totalInCents: order.totalInCents,
    items: order.items.map((item) => ({
      id: item.id,
      orderId: item.orderId,
      productId: item.productId,
      sellerId: item.sellerId,
      quantity: item.quantity,
      priceInCents: item.priceInCents,
      status: item.status,
      ...(item.product && {
        product: {
          id: item.product.id,
          sellerId: item.product.sellerId,
          categoryId: item.product.categoryId,
          name: item.product.name,
          slug: item.product.slug,
          description: item.product.description,
          priceInCents: item.product.priceInCents,
          inventory: item.product.inventory,
          images: item.product.images,
          status: item.product.status,
          createdAt: item.product.createdAt.toISOString(),
          updatedAt: item.product.updatedAt.toISOString(),
        },
      }),
    })),
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
  };
}

// POST /orders - Create order from cart
orders.post("/", async (c) => {
  const user = c.get("user");

  try {
    const { order, clientSecret } = await orderService.createOrderFromCart(
      user.id,
    );

    return c.json(
      {
        order: formatOrderResponse(order),
        clientSecret,
      },
      201,
    );
  } catch (error) {
    if (error instanceof ConflictError && (error as any).conflictingItems) {
      return c.json(
        {
          error: "INVENTORY_CONFLICT",
          message: error.message,
          conflictingItems: (error as any).conflictingItems,
        },
        409,
      );
    }
    throw error;
  }
});

// GET /orders - List buyer's orders
orders.get("/", zValidator("query", OrderListParams), async (c) => {
  const user = c.get("user");
  const params = c.req.valid("query");

  const { items, nextCursor, hasMore } = await orderService.getBuyerOrders(
    user.id,
    params,
  );

  return c.json({
    items: items.map(formatOrderResponse),
    nextCursor,
    hasMore,
  });
});

// GET /orders/seller - List seller's order items (seller only)
orders.get(
  "/seller",
  requireSeller(),
  zValidator("query", SellerOrderListParams),
  async (c) => {
    const user = c.get("user");
    const params = c.req.valid("query");

    const { items, nextCursor, hasMore } =
      await orderService.getSellerOrderItems(user.id, params);

    return c.json({
      items: items.map((item) => ({
        id: item.id,
        orderId: item.orderId,
        productId: item.productId,
        sellerId: item.sellerId,
        quantity: item.quantity,
        priceInCents: item.priceInCents,
        status: item.status,
        ...(item.product && {
          product: {
            id: (item as any).product.id,
            name: (item as any).product.name,
            slug: (item as any).product.slug,
          },
        }),
        ...(item.order && {
          order: {
            id: (item as any).order.id,
            status: (item as any).order.status,
            totalInCents: (item as any).order.totalInCents,
            createdAt: (item as any).order.createdAt.toISOString(),
          },
        }),
      })),
      nextCursor,
      hasMore,
    });
  },
);

// PATCH /orders/seller/:orderItemId/status - Update fulfillment status (seller only)
orders.patch(
  "/seller/:orderItemId/status",
  requireSeller(),
  zValidator("json", UpdateOrderItemStatusRequest),
  async (c) => {
    const user = c.get("user");
    const orderItemId = Number.parseInt(c.req.param("orderItemId"), 10);
    const { status } = c.req.valid("json");

    if (Number.isNaN(orderItemId)) {
      return c.json(
        { error: "INVALID_ID", message: "Invalid order item ID" },
        400,
      );
    }

    const item = await orderService.updateOrderItemStatus(
      orderItemId,
      user.id,
      status,
    );

    return c.json({
      id: item.id,
      orderId: item.orderId,
      productId: item.productId,
      sellerId: item.sellerId,
      quantity: item.quantity,
      priceInCents: item.priceInCents,
      status: item.status,
    });
  },
);

// GET /orders/:orderId - Get order details
orders.get("/:orderId", async (c) => {
  const user = c.get("user");
  const orderId = Number.parseInt(c.req.param("orderId"), 10);

  if (Number.isNaN(orderId)) {
    return c.json({ error: "INVALID_ID", message: "Invalid order ID" }, 400);
  }

  const order = await orderService.getOrderById(orderId, user.id);

  if (!order) {
    return c.json({ error: "NOT_FOUND", message: "Order not found" }, 404);
  }

  return c.json(formatOrderResponse(order));
});

// POST /orders/:orderId/cancel - Cancel order
orders.post("/:orderId/cancel", async (c) => {
  const user = c.get("user");
  const orderId = Number.parseInt(c.req.param("orderId"), 10);

  if (Number.isNaN(orderId)) {
    return c.json({ error: "INVALID_ID", message: "Invalid order ID" }, 400);
  }

  const order = await orderService.cancelOrder(orderId, user.id);

  return c.json(formatOrderResponse(order));
});

export default orders;
