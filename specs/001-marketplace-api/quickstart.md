# Quickstart: E-Commerce Marketplace API

**Date**: 2025-01-26
**Branch**: `001-marketplace-api`

## Prerequisites

- **Bun** 1.x runtime ([install](https://bun.sh/docs/installation))
- **PostgreSQL** 14+ (local or Docker)
- **Stripe Account** with test mode enabled

## Project Setup

### 1. Initialize Project

```bash
# Create project directory
mkdir marketplace-api && cd marketplace-api

# Initialize Bun project
bun init -y

# Install dependencies
bun add hono @hono/zod-openapi zod drizzle-orm stripe
bun add -d drizzle-kit @types/bun typescript
```

### 2. Environment Configuration

Create `.env` file:

```env
# Database
DATABASE_URL=postgres://user:password@localhost:5432/marketplace

# JWT Authentication
JWT_SECRET=your-256-bit-secret-key-here
JWT_ACCESS_EXPIRY=30m
JWT_REFRESH_EXPIRY=7d

# Stripe
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_CONNECT_CLIENT_ID=ca_...

# App Configuration
PORT=3000
COMMISSION_RATE=0.10
```

### 3. Database Setup

Create `drizzle.config.ts`:

```typescript
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle/migrations',
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});
```

Create database schema at `src/db/schema.ts`:

```typescript
import { pgTable, pgEnum, integer, varchar, text, timestamp, decimal, boolean } from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

// Enums
export const userRoleEnum = pgEnum('user_role', ['buyer', 'seller', 'both']);
export const stripeAccountStatusEnum = pgEnum('stripe_account_status', ['pending', 'active', 'restricted', 'disabled']);
export const productStatusEnum = pgEnum('product_status', ['draft', 'active', 'archived']);
export const orderStatusEnum = pgEnum('order_status', ['pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled']);
export const orderItemStatusEnum = pgEnum('order_item_status', ['pending', 'processing', 'shipped', 'delivered']);
export const payoutStatusEnum = pgEnum('payout_status', ['pending', 'processing', 'paid', 'failed']);

// Tables
export const users = pgTable('users', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  email: varchar('email', { length: 255 }).unique().notNull(),
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  role: userRoleEnum('role').default('buyer').notNull(),
  firstName: varchar('first_name', { length: 100 }),
  lastName: varchar('last_name', { length: 100 }),
  stripeCustomerId: varchar('stripe_customer_id', { length: 255 }).unique(),
  stripeAccountId: varchar('stripe_account_id', { length: 255 }).unique(),
  stripeAccountStatus: stripeAccountStatusEnum('stripe_account_status').default('pending'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const categories = pgTable('categories', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  name: varchar('name', { length: 100 }).notNull(),
  slug: varchar('slug', { length: 100 }).unique().notNull(),
  description: text('description'),
  parentId: integer('parent_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const products = pgTable('products', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  sellerId: integer('seller_id').references(() => users.id).notNull(),
  categoryId: integer('category_id').references(() => categories.id),
  name: varchar('name', { length: 255 }).notNull(),
  slug: varchar('slug', { length: 255 }).unique().notNull(),
  description: text('description'),
  priceInCents: integer('price_in_cents').notNull(),
  inventory: integer('inventory').default(0).notNull(),
  images: text('images').array(),
  status: productStatusEnum('status').default('draft').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const carts = pgTable('carts', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  userId: integer('user_id').references(() => users.id).unique().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const cartItems = pgTable('cart_items', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  cartId: integer('cart_id').references(() => carts.id, { onDelete: 'cascade' }).notNull(),
  productId: integer('product_id').references(() => products.id).notNull(),
  quantity: integer('quantity').notNull(),
  priceInCents: integer('price_in_cents').notNull(),
});

export const orders = pgTable('orders', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  buyerId: integer('buyer_id').references(() => users.id).notNull(),
  status: orderStatusEnum('status').default('pending').notNull(),
  totalInCents: integer('total_in_cents').notNull(),
  stripePaymentIntentId: varchar('stripe_payment_intent_id', { length: 255 }).unique(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const orderItems = pgTable('order_items', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  orderId: integer('order_id').references(() => orders.id, { onDelete: 'cascade' }).notNull(),
  productId: integer('product_id').references(() => products.id).notNull(),
  sellerId: integer('seller_id').references(() => users.id).notNull(),
  quantity: integer('quantity').notNull(),
  priceInCents: integer('price_in_cents').notNull(),
  status: orderItemStatusEnum('status').default('pending').notNull(),
});

export const payouts = pgTable('payouts', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  sellerId: integer('seller_id').references(() => users.id).notNull(),
  orderId: integer('order_id').references(() => orders.id).notNull(),
  grossAmountInCents: integer('gross_amount_in_cents').notNull(),
  commissionInCents: integer('commission_in_cents').notNull(),
  netAmountInCents: integer('net_amount_in_cents').notNull(),
  commissionRate: decimal('commission_rate', { precision: 5, scale: 4 }).notNull(),
  stripeTransferId: varchar('stripe_transfer_id', { length: 255 }).unique(),
  status: payoutStatusEnum('status').default('pending').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  paidAt: timestamp('paid_at'),
});

// Relations
export const usersRelations = relations(users, ({ many, one }) => ({
  products: many(products),
  orders: many(orders),
  cart: one(carts),
  payouts: many(payouts),
}));

export const productsRelations = relations(products, ({ one }) => ({
  seller: one(users, { fields: [products.sellerId], references: [users.id] }),
  category: one(categories, { fields: [products.categoryId], references: [categories.id] }),
}));

export const cartsRelations = relations(carts, ({ one, many }) => ({
  user: one(users, { fields: [carts.userId], references: [users.id] }),
  items: many(cartItems),
}));

export const cartItemsRelations = relations(cartItems, ({ one }) => ({
  cart: one(carts, { fields: [cartItems.cartId], references: [carts.id] }),
  product: one(products, { fields: [cartItems.productId], references: [products.id] }),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  buyer: one(users, { fields: [orders.buyerId], references: [users.id] }),
  items: many(orderItems),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
  product: one(products, { fields: [orderItems.productId], references: [products.id] }),
  seller: one(users, { fields: [orderItems.sellerId], references: [users.id] }),
}));

export const payoutsRelations = relations(payouts, ({ one }) => ({
  seller: one(users, { fields: [payouts.sellerId], references: [users.id] }),
  order: one(orders, { fields: [payouts.orderId], references: [orders.id] }),
}));
```

Run migrations:

```bash
# Generate migration
bun drizzle-kit generate

# Apply migration
bun drizzle-kit migrate
```

### 4. Application Entry Point

Create `src/index.ts`:

```typescript
import { Hono } from 'hono';
import { logger } from 'hono/logger';
import { cors } from 'hono/cors';

const app = new Hono();

// Middleware
app.use('*', logger());
app.use('*', cors());

// Health check
app.get('/health', (c) => c.json({ status: 'ok' }));

// Routes (to be implemented)
// app.route('/auth', authRoutes);
// app.route('/products', productRoutes);
// app.route('/cart', cartRoutes);
// app.route('/orders', orderRoutes);
// app.route('/payouts', payoutRoutes);
// app.route('/webhooks', webhookRoutes);

export default {
  port: Number(process.env.PORT) || 3000,
  fetch: app.fetch,
};
```

### 5. Run Development Server

```bash
bun run src/index.ts
```

## Directory Structure

```
marketplace-api/
├── src/
│   ├── db/
│   │   ├── schema.ts        # Drizzle schema
│   │   └── index.ts         # DB connection
│   ├── routes/
│   │   ├── auth.ts
│   │   ├── products.ts
│   │   ├── cart.ts
│   │   ├── orders.ts
│   │   ├── payouts.ts
│   │   └── webhooks.ts
│   ├── services/
│   │   ├── auth.ts
│   │   ├── products.ts
│   │   ├── cart.ts
│   │   ├── orders.ts
│   │   ├── payments.ts
│   │   └── notifications.ts
│   ├── middleware/
│   │   ├── auth.ts
│   │   └── error.ts
│   ├── types/
│   │   └── index.ts
│   └── index.ts
├── tests/
│   ├── unit/
│   ├── integration/
│   └── fixtures/
├── drizzle/
│   └── migrations/
├── specs/
│   └── 001-marketplace-api/
│       ├── contracts/
│       │   └── openapi.yaml
│       └── ...
├── .env
├── drizzle.config.ts
├── package.json
└── tsconfig.json
```

## Key Commands

| Command | Description |
|---------|-------------|
| `bun run src/index.ts` | Start development server |
| `bun test` | Run tests |
| `bun drizzle-kit generate` | Generate migrations |
| `bun drizzle-kit migrate` | Apply migrations |
| `bun drizzle-kit studio` | Open Drizzle Studio GUI |

## Stripe Test Mode

For development, use Stripe test mode credentials:

- Test card: `4242 4242 4242 4242`
- Any future expiry date
- Any 3-digit CVC
- Any ZIP code

Use Stripe CLI for webhook testing:

```bash
# Install Stripe CLI
brew install stripe/stripe-cli/stripe

# Login and forward webhooks
stripe login
stripe listen --forward-to localhost:3000/webhooks/stripe
```

## Next Steps

1. Implement authentication routes (`/auth/*`)
2. Implement product CRUD (`/products/*`)
3. Implement cart operations (`/cart/*`)
4. Implement order flow (`/orders/*`)
5. Implement Stripe webhooks (`/webhooks/stripe`)
6. Add seller payout management (`/payouts/*`)
7. Write unit and integration tests
