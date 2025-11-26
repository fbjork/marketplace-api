import { and, eq } from 'drizzle-orm';
import { db } from '../db';
import { type Cart, type CartItem, cartItems, carts, products } from '../db/schema';
import { NotFoundError, ValidationError } from '../middleware/error';

export interface CartWithItems extends Cart {
  items: (CartItem & { product?: any })[];
}

export async function getOrCreateCart(userId: number): Promise<Cart> {
  let cart = await db.query.carts.findFirst({
    where: eq(carts.userId, userId),
  });

  if (!cart) {
    const [newCart] = await db.insert(carts).values({ userId }).returning();
    cart = newCart;
  }

  return cart;
}

export async function getCartWithItems(userId: number): Promise<CartWithItems> {
  const cart = await getOrCreateCart(userId);

  const items = await db.query.cartItems.findMany({
    where: eq(cartItems.cartId, cart.id),
    with: {
      product: {
        with: {
          seller: true,
          category: true,
        },
      },
    },
  });

  return { ...cart, items };
}

export async function addItemToCart(
  userId: number,
  productId: number,
  quantity: number
): Promise<CartWithItems> {
  // Validate product exists and is active
  const product = await db.query.products.findFirst({
    where: eq(products.id, productId),
  });

  if (!product) {
    throw new NotFoundError('Product', productId);
  }

  if (product.status !== 'active') {
    throw new ValidationError('Product is not available for purchase');
  }

  // Check inventory
  if (product.inventory < quantity) {
    throw new ValidationError(`Insufficient inventory. Only ${product.inventory} items available.`);
  }

  const cart = await getOrCreateCart(userId);

  // Check if item already exists in cart
  const existingItem = await db.query.cartItems.findFirst({
    where: and(eq(cartItems.cartId, cart.id), eq(cartItems.productId, productId)),
  });

  if (existingItem) {
    // Update quantity
    const newQuantity = existingItem.quantity + quantity;

    if (product.inventory < newQuantity) {
      throw new ValidationError(
        `Insufficient inventory. Only ${product.inventory} items available.`
      );
    }

    await db
      .update(cartItems)
      .set({ quantity: newQuantity })
      .where(eq(cartItems.id, existingItem.id));
  } else {
    // Add new item
    await db.insert(cartItems).values({
      cartId: cart.id,
      productId,
      quantity,
      priceInCents: product.priceInCents,
    });
  }

  // Update cart timestamp
  await db.update(carts).set({ updatedAt: new Date() }).where(eq(carts.id, cart.id));

  return getCartWithItems(userId);
}

export async function updateCartItem(
  userId: number,
  itemId: number,
  quantity: number
): Promise<CartWithItems> {
  const cart = await getOrCreateCart(userId);

  const item = await db.query.cartItems.findFirst({
    where: and(eq(cartItems.id, itemId), eq(cartItems.cartId, cart.id)),
    with: {
      product: true,
    },
  });

  if (!item) {
    throw new NotFoundError('Cart item', itemId);
  }

  // Check inventory
  if (item.product && item.product.inventory < quantity) {
    throw new ValidationError(
      `Insufficient inventory. Only ${item.product.inventory} items available.`
    );
  }

  await db.update(cartItems).set({ quantity }).where(eq(cartItems.id, itemId));

  await db.update(carts).set({ updatedAt: new Date() }).where(eq(carts.id, cart.id));

  return getCartWithItems(userId);
}

export async function removeCartItem(userId: number, itemId: number): Promise<CartWithItems> {
  const cart = await getOrCreateCart(userId);

  const item = await db.query.cartItems.findFirst({
    where: and(eq(cartItems.id, itemId), eq(cartItems.cartId, cart.id)),
  });

  if (!item) {
    throw new NotFoundError('Cart item', itemId);
  }

  await db.delete(cartItems).where(eq(cartItems.id, itemId));

  await db.update(carts).set({ updatedAt: new Date() }).where(eq(carts.id, cart.id));

  return getCartWithItems(userId);
}

export async function clearCart(userId: number): Promise<void> {
  const cart = await db.query.carts.findFirst({
    where: eq(carts.userId, userId),
  });

  if (cart) {
    await db.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    await db.update(carts).set({ updatedAt: new Date() }).where(eq(carts.id, cart.id));
  }
}

export function calculateCartTotal(items: CartItem[]): number {
  return items.reduce((total, item) => total + item.priceInCents * item.quantity, 0);
}

export function calculateCartItemCount(items: CartItem[]): number {
  return items.reduce((count, item) => count + item.quantity, 0);
}
