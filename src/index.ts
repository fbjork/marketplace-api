import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { errorHandler } from './middleware/error';
import authRoutes from './routes/auth';
import cartRoutes from './routes/cart';
import categoryRoutes from './routes/categories';
import orderRoutes from './routes/orders';
import payoutRoutes from './routes/payouts';
import productRoutes from './routes/products';
import userRoutes from './routes/users';
import webhookRoutes from './routes/webhooks';

const app = new Hono();

// Global middleware
app.use('*', logger());
app.use('*', cors());
app.use('*', errorHandler);

// Health check
app.get('/health', (c) => c.json({ status: 'ok', timestamp: new Date().toISOString() }));

// Mount routes
app.route('/auth', authRoutes);
app.route('/users', userRoutes);
app.route('/products', productRoutes);
app.route('/categories', categoryRoutes);
app.route('/cart', cartRoutes);
app.route('/orders', orderRoutes);
app.route('/payouts', payoutRoutes);
app.route('/webhooks', webhookRoutes);

// 404 handler
app.notFound((c) => {
  return c.json(
    {
      error: 'NOT_FOUND',
      message: `Route ${c.req.method} ${c.req.path} not found`,
    },
    404
  );
});

const port = Number(process.env.PORT) || 3000;

console.log(`Server starting on port ${port}...`);

export default {
  port,
  fetch: app.fetch,
};
