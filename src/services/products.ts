import { and, desc, eq, gt, gte, ilike, lte, or, sql } from 'drizzle-orm';
import { db } from '../db';
import { categories, type NewProduct, orderItems, type Product, products } from '../db/schema';
import { ConflictError, ForbiddenError, NotFoundError } from '../middleware/error';
import type { CreateProductRequest, ProductListParams, UpdateProductRequest } from '../types';

// Generate URL-safe slug from product name
export function generateSlug(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Ensure slug is unique by appending a number if necessary
async function ensureUniqueSlug(baseSlug: string, excludeId?: number): Promise<string> {
  let slug = baseSlug;
  let counter = 0;

  while (true) {
    const existing = await db.query.products.findFirst({
      where: excludeId
        ? and(eq(products.slug, slug), sql`${products.id} != ${excludeId}`)
        : eq(products.slug, slug),
    });

    if (!existing) {
      return slug;
    }

    counter++;
    slug = `${baseSlug}-${counter}`;
  }
}

export async function createProduct(
  sellerId: number,
  data: CreateProductRequest
): Promise<Product> {
  const baseSlug = generateSlug(data.name);
  const slug = await ensureUniqueSlug(baseSlug);

  const [product] = await db
    .insert(products)
    .values({
      sellerId,
      categoryId: data.categoryId,
      name: data.name,
      slug,
      description: data.description,
      priceInCents: data.priceInCents,
      inventory: data.inventory ?? 0,
      images: data.images,
      status: data.status ?? 'draft',
    } as NewProduct)
    .returning();

  return product;
}

export async function getProductById(id: number): Promise<Product | null> {
  const product = await db.query.products.findFirst({
    where: eq(products.id, id),
    with: {
      seller: true,
      category: true,
    },
  });

  return product || null;
}

export async function getProductBySlug(slug: string): Promise<Product | null> {
  const product = await db.query.products.findFirst({
    where: eq(products.slug, slug),
    with: {
      seller: true,
      category: true,
    },
  });

  return product || null;
}

export async function updateProduct(
  id: number,
  sellerId: number,
  data: UpdateProductRequest
): Promise<Product> {
  const product = await getProductById(id);

  if (!product) {
    throw new NotFoundError('Product', id);
  }

  if (product.sellerId !== sellerId) {
    throw new ForbiddenError('You can only update your own products');
  }

  let slug = product.slug;
  if (data.name && data.name !== product.name) {
    const baseSlug = generateSlug(data.name);
    slug = await ensureUniqueSlug(baseSlug, id);
  }

  const [updated] = await db
    .update(products)
    .set({
      ...data,
      slug,
      updatedAt: new Date(),
    })
    .where(eq(products.id, id))
    .returning();

  return updated;
}

export async function deleteProduct(id: number, sellerId: number): Promise<void> {
  const product = await getProductById(id);

  if (!product) {
    throw new NotFoundError('Product', id);
  }

  if (product.sellerId !== sellerId) {
    throw new ForbiddenError('You can only delete your own products');
  }

  // Check for pending orders
  const pendingOrderItems = await db.query.orderItems.findFirst({
    where: and(
      eq(orderItems.productId, id),
      or(eq(orderItems.status, 'pending'), eq(orderItems.status, 'processing'))
    ),
  });

  if (pendingOrderItems) {
    throw new ConflictError('Cannot delete product with pending orders');
  }

  await db.delete(products).where(eq(products.id, id));
}

export async function listProducts(
  params: ProductListParams,
  sellerId?: number, // If provided, list only this seller's products
  includeNonActive = false // For sellers viewing their own products
): Promise<{ items: Product[]; nextCursor: string | null; hasMore: boolean }> {
  const conditions = [];

  // Filter by seller if provided
  if (sellerId) {
    conditions.push(eq(products.sellerId, sellerId));
  }

  // Filter by status - public browsing only shows active products
  if (params.status) {
    conditions.push(eq(products.status, params.status));
  } else if (!includeNonActive) {
    conditions.push(eq(products.status, 'active'));
  }

  // Filter by category slug
  if (params.category) {
    const category = await db.query.categories.findFirst({
      where: eq(categories.slug, params.category),
    });
    if (category) {
      conditions.push(eq(products.categoryId, category.id));
    }
  }

  // Price range filters
  if (params.minPrice !== undefined) {
    conditions.push(gte(products.priceInCents, params.minPrice));
  }
  if (params.maxPrice !== undefined) {
    conditions.push(lte(products.priceInCents, params.maxPrice));
  }

  // Search filter
  if (params.search) {
    const searchPattern = `%${params.search}%`;
    conditions.push(
      or(ilike(products.name, searchPattern), ilike(products.description, searchPattern))
    );
  }

  // Cursor-based pagination
  if (params.cursor) {
    const cursorId = Number.parseInt(params.cursor, 10);
    if (!isNaN(cursorId)) {
      conditions.push(gt(products.id, cursorId));
    }
  }

  const limit = params.limit ?? 20;

  const items = await db.query.products.findMany({
    where: conditions.length > 0 ? and(...conditions) : undefined,
    with: {
      seller: true,
      category: true,
    },
    orderBy: [desc(products.createdAt)],
    limit: limit + 1, // Fetch one extra to determine if there are more
  });

  const hasMore = items.length > limit;
  const resultItems = hasMore ? items.slice(0, limit) : items;
  const nextCursor =
    hasMore && resultItems.length > 0 ? resultItems[resultItems.length - 1].id.toString() : null;

  return { items: resultItems, nextCursor, hasMore };
}

export async function getSellerProducts(
  sellerId: number,
  params: ProductListParams
): Promise<{ items: Product[]; nextCursor: string | null; hasMore: boolean }> {
  return listProducts(params, sellerId, true);
}

export async function checkProductOwnership(productId: number, sellerId: number): Promise<boolean> {
  const product = await db.query.products.findFirst({
    where: and(eq(products.id, productId), eq(products.sellerId, sellerId)),
  });

  return !!product;
}

export async function decrementInventory(productId: number, quantity: number): Promise<void> {
  await db
    .update(products)
    .set({
      inventory: sql`${products.inventory} - ${quantity}`,
      updatedAt: new Date(),
    })
    .where(eq(products.id, productId));
}

export async function incrementInventory(productId: number, quantity: number): Promise<void> {
  await db
    .update(products)
    .set({
      inventory: sql`${products.inventory} + ${quantity}`,
      updatedAt: new Date(),
    })
    .where(eq(products.id, productId));
}
