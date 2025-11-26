import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import type { Product } from "../db/schema";
import { authMiddleware, requireSeller } from "../middleware/auth";
import * as productService from "../services/products";
import {
  CreateProductRequest,
  ProductListParams,
  UpdateProductRequest,
} from "../types";

const products = new Hono();

function formatProductResponse(
  product: Product & { seller?: any; category?: any },
) {
  return {
    id: product.id,
    sellerId: product.sellerId,
    categoryId: product.categoryId,
    name: product.name,
    slug: product.slug,
    description: product.description,
    priceInCents: product.priceInCents,
    inventory: product.inventory,
    images: product.images,
    status: product.status,
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
    ...(product.seller && {
      seller: {
        id: product.seller.id,
        firstName: product.seller.firstName,
        lastName: product.seller.lastName,
      },
    }),
    ...(product.category && {
      category: {
        id: product.category.id,
        name: product.category.name,
        slug: product.category.slug,
      },
    }),
  };
}

// GET /products - Browse active marketplace products (public)
products.get("/", zValidator("query", ProductListParams), async (c) => {
  const params = c.req.valid("query");

  const { items, nextCursor, hasMore } =
    await productService.listProducts(params);

  return c.json({
    items: items.map(formatProductResponse),
    nextCursor,
    hasMore,
  });
});

// GET /products/me - List seller's own products (protected)
products.get(
  "/me",
  authMiddleware,
  requireSeller(),
  zValidator("query", ProductListParams),
  async (c) => {
    const user = c.get("user");
    const params = c.req.valid("query");

    const { items, nextCursor, hasMore } =
      await productService.getSellerProducts(user.id, params);

    return c.json({
      items: items.map(formatProductResponse),
      nextCursor,
      hasMore,
    });
  },
);

// POST /products - Create a new product (seller only)
products.post(
  "/",
  authMiddleware,
  requireSeller(),
  zValidator("json", CreateProductRequest),
  async (c) => {
    const user = c.get("user");
    const data = c.req.valid("json");

    const product = await productService.createProduct(user.id, data);

    return c.json(formatProductResponse(product), 201);
  },
);

// GET /products/:productId - Get product details (public)
products.get("/:productId", async (c) => {
  const productId = Number.parseInt(c.req.param("productId"), 10);

  if (Number.isNaN(productId)) {
    return c.json({ error: "INVALID_ID", message: "Invalid product ID" }, 400);
  }

  const product = await productService.getProductById(productId);

  if (!product) {
    return c.json({ error: "NOT_FOUND", message: "Product not found" }, 404);
  }

  return c.json(formatProductResponse(product));
});

// PUT /products/:productId - Update a product (owner only)
products.put(
  "/:productId",
  authMiddleware,
  requireSeller(),
  zValidator("json", UpdateProductRequest),
  async (c) => {
    const user = c.get("user");
    const productId = Number.parseInt(c.req.param("productId"), 10);
    const data = c.req.valid("json");

    if (Number.isNaN(productId)) {
      return c.json(
        { error: "INVALID_ID", message: "Invalid product ID" },
        400,
      );
    }

    const product = await productService.updateProduct(
      productId,
      user.id,
      data,
    );

    return c.json(formatProductResponse(product));
  },
);

// DELETE /products/:productId - Delete a product (owner only, no pending orders)
products.delete("/:productId", authMiddleware, requireSeller(), async (c) => {
  const user = c.get("user");
  const productId = Number.parseInt(c.req.param("productId"), 10);

  if (Number.isNaN(productId)) {
    return c.json({ error: "INVALID_ID", message: "Invalid product ID" }, 400);
  }

  await productService.deleteProduct(productId, user.id);

  return c.body(null, 204);
});

export default products;
