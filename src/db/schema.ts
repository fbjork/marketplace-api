import { relations } from 'drizzle-orm';
import {
  decimal,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';

// ============ ENUMS ============

export const userRoleEnum = pgEnum('user_role', ['buyer', 'seller', 'both']);
export const stripeAccountStatusEnum = pgEnum('stripe_account_status', [
  'pending',
  'active',
  'restricted',
  'disabled',
]);
export const productStatusEnum = pgEnum('product_status', ['draft', 'active', 'archived']);
export const orderStatusEnum = pgEnum('order_status', [
  'pending',
  'paid',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
]);
export const orderItemStatusEnum = pgEnum('order_item_status', [
  'pending',
  'processing',
  'shipped',
  'delivered',
]);
export const payoutStatusEnum = pgEnum('payout_status', [
  'pending',
  'processing',
  'paid',
  'failed',
]);

// ============ USERS TABLE ============

export const users = pgTable(
  'users',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    email: varchar('email', { length: 255 }).notNull(),
    passwordHash: varchar('password_hash', { length: 255 }).notNull(),
    role: userRoleEnum('role').default('buyer').notNull(),
    firstName: varchar('first_name', { length: 100 }),
    lastName: varchar('last_name', { length: 100 }),
    stripeCustomerId: varchar('stripe_customer_id', { length: 255 }),
    stripeAccountId: varchar('stripe_account_id', { length: 255 }),
    stripeAccountStatus: stripeAccountStatusEnum('stripe_account_status').default('pending'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_users_email').on(table.email),
    uniqueIndex('idx_users_stripe_customer').on(table.stripeCustomerId),
    uniqueIndex('idx_users_stripe_account').on(table.stripeAccountId),
  ]
);

// ============ CATEGORIES TABLE ============

export const categories = pgTable(
  'categories',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    name: varchar('name', { length: 100 }).notNull(),
    slug: varchar('slug', { length: 100 }).notNull(),
    description: text('description'),
    parentId: integer('parent_id'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_categories_slug').on(table.slug),
    index('idx_categories_parent').on(table.parentId),
  ]
);

// ============ PRODUCTS TABLE ============

export const products = pgTable(
  'products',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    sellerId: integer('seller_id')
      .references(() => users.id)
      .notNull(),
    categoryId: integer('category_id').references(() => categories.id),
    name: varchar('name', { length: 255 }).notNull(),
    slug: varchar('slug', { length: 255 }).notNull(),
    description: text('description'),
    priceInCents: integer('price_in_cents').notNull(),
    inventory: integer('inventory').default(0).notNull(),
    images: text('images').array(),
    status: productStatusEnum('status').default('draft').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idx_products_slug').on(table.slug),
    index('idx_products_seller').on(table.sellerId),
    index('idx_products_category').on(table.categoryId),
    index('idx_products_status').on(table.status),
  ]
);

// ============ CARTS TABLE ============

export const carts = pgTable(
  'carts',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    userId: integer('user_id')
      .references(() => users.id)
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('idx_carts_user').on(table.userId)]
);

// ============ CART ITEMS TABLE ============

export const cartItems = pgTable(
  'cart_items',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    cartId: integer('cart_id')
      .references(() => carts.id, { onDelete: 'cascade' })
      .notNull(),
    productId: integer('product_id')
      .references(() => products.id)
      .notNull(),
    quantity: integer('quantity').notNull(),
    priceInCents: integer('price_in_cents').notNull(),
  },
  (table) => [
    index('idx_cart_items_cart').on(table.cartId),
    uniqueIndex('idx_cart_items_cart_product').on(table.cartId, table.productId),
  ]
);

// ============ ORDERS TABLE ============

export const orders = pgTable(
  'orders',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    buyerId: integer('buyer_id')
      .references(() => users.id)
      .notNull(),
    status: orderStatusEnum('status').default('pending').notNull(),
    totalInCents: integer('total_in_cents').notNull(),
    stripePaymentIntentId: varchar('stripe_payment_intent_id', { length: 255 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_orders_buyer').on(table.buyerId),
    index('idx_orders_status').on(table.status),
    uniqueIndex('idx_orders_stripe_payment').on(table.stripePaymentIntentId),
  ]
);

// ============ ORDER ITEMS TABLE ============

export const orderItems = pgTable(
  'order_items',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    orderId: integer('order_id')
      .references(() => orders.id, { onDelete: 'cascade' })
      .notNull(),
    productId: integer('product_id')
      .references(() => products.id)
      .notNull(),
    sellerId: integer('seller_id')
      .references(() => users.id)
      .notNull(),
    quantity: integer('quantity').notNull(),
    priceInCents: integer('price_in_cents').notNull(),
    status: orderItemStatusEnum('status').default('pending').notNull(),
  },
  (table) => [
    index('idx_order_items_order').on(table.orderId),
    index('idx_order_items_seller').on(table.sellerId),
  ]
);

// ============ PAYOUTS TABLE ============

export const payouts = pgTable(
  'payouts',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    sellerId: integer('seller_id')
      .references(() => users.id)
      .notNull(),
    orderId: integer('order_id')
      .references(() => orders.id)
      .notNull(),
    grossAmountInCents: integer('gross_amount_in_cents').notNull(),
    commissionInCents: integer('commission_in_cents').notNull(),
    netAmountInCents: integer('net_amount_in_cents').notNull(),
    commissionRate: decimal('commission_rate', {
      precision: 5,
      scale: 4,
    }).notNull(),
    stripeTransferId: varchar('stripe_transfer_id', { length: 255 }),
    status: payoutStatusEnum('status').default('pending').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    paidAt: timestamp('paid_at'),
  },
  (table) => [
    index('idx_payouts_seller').on(table.sellerId),
    index('idx_payouts_order').on(table.orderId),
    index('idx_payouts_status').on(table.status),
    uniqueIndex('idx_payouts_stripe_transfer').on(table.stripeTransferId),
  ]
);

// ============ RELATIONS ============

export const usersRelations = relations(users, ({ many, one }) => ({
  products: many(products),
  orders: many(orders),
  cart: one(carts),
  payouts: many(payouts),
  orderItems: many(orderItems),
}));

export const categoriesRelations = relations(categories, ({ one, many }) => ({
  parent: one(categories, {
    fields: [categories.parentId],
    references: [categories.id],
    relationName: 'categories',
  }),
  children: many(categories, { relationName: 'categories' }),
  products: many(products),
}));

export const productsRelations = relations(products, ({ one }) => ({
  seller: one(users, { fields: [products.sellerId], references: [users.id] }),
  category: one(categories, {
    fields: [products.categoryId],
    references: [categories.id],
    relationName: 'productCategory',
  }),
}));

export const cartsRelations = relations(carts, ({ one, many }) => ({
  user: one(users, { fields: [carts.userId], references: [users.id] }),
  items: many(cartItems),
}));

export const cartItemsRelations = relations(cartItems, ({ one }) => ({
  cart: one(carts, { fields: [cartItems.cartId], references: [carts.id] }),
  product: one(products, {
    fields: [cartItems.productId],
    references: [products.id],
  }),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  buyer: one(users, { fields: [orders.buyerId], references: [users.id] }),
  items: many(orderItems),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
  product: one(products, {
    fields: [orderItems.productId],
    references: [products.id],
  }),
  seller: one(users, { fields: [orderItems.sellerId], references: [users.id] }),
}));

export const payoutsRelations = relations(payouts, ({ one }) => ({
  seller: one(users, { fields: [payouts.sellerId], references: [users.id] }),
  order: one(orders, { fields: [payouts.orderId], references: [orders.id] }),
}));

// ============ TYPE EXPORTS ============

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Product = typeof products.$inferSelect;
export type NewProduct = typeof products.$inferInsert;
export type Category = typeof categories.$inferSelect;
export type Cart = typeof carts.$inferSelect;
export type CartItem = typeof cartItems.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type NewOrder = typeof orders.$inferInsert;
export type OrderItem = typeof orderItems.$inferSelect;
export type Payout = typeof payouts.$inferSelect;
