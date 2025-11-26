import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { authMiddleware } from '../middleware/auth';
import * as cartService from '../services/cart';
import { AddToCartRequest, UpdateCartItemRequest } from '../types';

const cart = new Hono();

// All cart routes require authentication
cart.use('*', authMiddleware);

function formatCartResponse(cart: cartService.CartWithItems) {
  return {
    id: cart.id,
    items: cart.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      quantity: item.quantity,
      priceInCents: item.priceInCents,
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
          ...(item.product.seller && {
            seller: {
              id: item.product.seller.id,
              firstName: item.product.seller.firstName,
              lastName: item.product.seller.lastName,
            },
          }),
          ...(item.product.category && {
            category: {
              id: item.product.category.id,
              name: item.product.category.name,
              slug: item.product.category.slug,
            },
          }),
        },
      }),
    })),
    totalInCents: cartService.calculateCartTotal(cart.items),
    itemCount: cartService.calculateCartItemCount(cart.items),
  };
}

// GET /cart - Get current user's cart with items
cart.get('/', async (c) => {
  const user = c.get('user');
  const cartWithItems = await cartService.getCartWithItems(user.id);
  return c.json(formatCartResponse(cartWithItems));
});

// POST /cart/items - Add item to cart
cart.post('/items', zValidator('json', AddToCartRequest), async (c) => {
  const user = c.get('user');
  const { productId, quantity } = c.req.valid('json');

  const cartWithItems = await cartService.addItemToCart(user.id, productId, quantity);
  return c.json(formatCartResponse(cartWithItems), 201);
});

// PATCH /cart/items/:itemId - Update item quantity
cart.patch('/items/:itemId', zValidator('json', UpdateCartItemRequest), async (c) => {
  const user = c.get('user');
  const itemId = Number.parseInt(c.req.param('itemId'), 10);
  const { quantity } = c.req.valid('json');

  if (isNaN(itemId)) {
    return c.json({ error: 'INVALID_ID', message: 'Invalid item ID' }, 400);
  }

  const cartWithItems = await cartService.updateCartItem(user.id, itemId, quantity);
  return c.json(formatCartResponse(cartWithItems));
});

// DELETE /cart/items/:itemId - Remove item from cart
cart.delete('/items/:itemId', async (c) => {
  const user = c.get('user');
  const itemId = Number.parseInt(c.req.param('itemId'), 10);

  if (isNaN(itemId)) {
    return c.json({ error: 'INVALID_ID', message: 'Invalid item ID' }, 400);
  }

  const cartWithItems = await cartService.removeCartItem(user.id, itemId);
  return c.json(formatCartResponse(cartWithItems));
});

// DELETE /cart - Clear cart
cart.delete('/', async (c) => {
  const user = c.get('user');
  await cartService.clearCart(user.id);
  return c.body(null, 204);
});

export default cart;
