# Data Model: E-Commerce Marketplace API

**Date**: 2025-01-26
**Branch**: `001-marketplace-api`

## Entity Relationship Diagram

```
┌─────────────┐       ┌─────────────┐       ┌─────────────┐
│    User     │       │   Product   │       │  Category   │
├─────────────┤       ├─────────────┤       ├─────────────┤
│ id (PK)     │◄──────│ sellerId    │       │ id (PK)     │
│ email       │       │ id (PK)     │──────►│ name        │
│ password    │       │ categoryId  │       │ slug        │
│ role        │       │ name        │       │ description │
│ stripeId    │       │ description │       └─────────────┘
│ createdAt   │       │ priceInCents│
│ updatedAt   │       │ inventory   │
└─────────────┘       │ images      │
       │              │ status      │
       │              │ createdAt   │
       │              │ updatedAt   │
       │              └─────────────┘
       │
       │         ┌─────────────┐
       │         │    Cart     │
       │         ├─────────────┤
       └────────►│ id (PK)     │
                 │ userId (FK) │
                 │ createdAt   │
                 │ updatedAt   │
                 └─────────────┘
                        │
                        ▼
                 ┌─────────────┐
                 │  CartItem   │
                 ├─────────────┤
                 │ id (PK)     │
                 │ cartId (FK) │
                 │ productId   │
                 │ quantity    │
                 │ priceInCents│
                 └─────────────┘

┌─────────────┐       ┌─────────────┐       ┌─────────────┐
│    Order    │       │  OrderItem  │       │   Payout    │
├─────────────┤       ├─────────────┤       ├─────────────┤
│ id (PK)     │◄──────│ orderId     │       │ id (PK)     │
│ buyerId(FK) │       │ id (PK)     │       │ sellerId    │
│ status      │       │ productId   │       │ orderId     │
│ totalCents  │       │ sellerId    │       │ grossCents  │
│ stripePayId │       │ quantity    │       │ commission  │
│ createdAt   │       │ priceInCents│       │ netCents    │
│ updatedAt   │       │ status      │       │ stripeTransId│
└─────────────┘       └─────────────┘       │ status      │
                                            │ createdAt   │
                                            └─────────────┘
```

---

## Entities

### User

Represents a registered marketplace user (buyer, seller, or both).

| Field | Type | Constraints | Description |
|-------|------|-------------|-------------|
| `id` | `integer` | PK, identity | Unique identifier |
| `email` | `varchar(255)` | unique, not null | Login email |
| `passwordHash` | `varchar(255)` | not null | Argon2id hashed password |
| `role` | `user_role` enum | not null, default 'buyer' | User type: `buyer`, `seller`, `both` |
| `firstName` | `varchar(100)` | | User's first name |
| `lastName` | `varchar(100)` | | User's last name |
| `stripeCustomerId` | `varchar(255)` | unique | Stripe customer ID (for buyers) |
| `stripeAccountId` | `varchar(255)` | unique | Stripe Connect account ID (for sellers) |
| `stripeAccountStatus` | `stripe_account_status` enum | default 'pending' | `pending`, `active`, `restricted`, `disabled` |
| `createdAt` | `timestamp` | not null, default now() | Creation timestamp |
| `updatedAt` | `timestamp` | not null | Last update timestamp |

**Validation Rules**:
- Email must be valid format and unique
- Password must be minimum 8 characters before hashing
- Sellers must complete Stripe Connect onboarding before listing products

**Indexes**:
- `idx_users_email` on `email`
- `idx_users_stripe_account` on `stripeAccountId`

---

### Product

Represents a sellable item in the marketplace.

| Field | Type | Constraints | Description |
|-------|------|-------------|-------------|
| `id` | `integer` | PK, identity | Unique identifier |
| `sellerId` | `integer` | FK → users.id, not null | Seller who owns product |
| `categoryId` | `integer` | FK → categories.id | Product category |
| `name` | `varchar(255)` | not null | Product name |
| `slug` | `varchar(255)` | unique, not null | URL-friendly identifier |
| `description` | `text` | | Detailed description |
| `priceInCents` | `integer` | not null, check > 0 | Price in cents (USD) |
| `inventory` | `integer` | not null, default 0, check >= 0 | Available stock count |
| `images` | `text[]` | | Array of image URLs |
| `status` | `product_status` enum | not null, default 'draft' | `draft`, `active`, `archived` |
| `createdAt` | `timestamp` | not null, default now() | Creation timestamp |
| `updatedAt` | `timestamp` | not null | Last update timestamp |

**Validation Rules**:
- Price must be positive integer (minimum 1 cent)
- Inventory cannot be negative
- Slug must be unique and URL-safe
- Only sellers with active Stripe accounts can have `active` products

**Indexes**:
- `idx_products_seller` on `sellerId`
- `idx_products_category` on `categoryId`
- `idx_products_status` on `status` WHERE status = 'active'
- `idx_products_slug` on `slug`
- Full-text index on `name` and `description` for search

---

### Category

Product categorization for browsing and filtering.

| Field | Type | Constraints | Description |
|-------|------|-------------|-------------|
| `id` | `integer` | PK, identity | Unique identifier |
| `name` | `varchar(100)` | not null | Display name |
| `slug` | `varchar(100)` | unique, not null | URL-friendly identifier |
| `description` | `text` | | Category description |
| `parentId` | `integer` | FK → categories.id | Parent for nested categories |
| `createdAt` | `timestamp` | not null, default now() | Creation timestamp |

**Indexes**:
- `idx_categories_slug` on `slug`
- `idx_categories_parent` on `parentId`

---

### Cart

Shopping cart for authenticated buyers.

| Field | Type | Constraints | Description |
|-------|------|-------------|-------------|
| `id` | `integer` | PK, identity | Unique identifier |
| `userId` | `integer` | FK → users.id, unique, not null | Cart owner |
| `createdAt` | `timestamp` | not null, default now() | Creation timestamp |
| `updatedAt` | `timestamp` | not null | Last update timestamp |

**Notes**:
- One cart per user (unique constraint on userId)
- Cart persists until checkout or explicit clearing

---

### CartItem

Line items in a shopping cart.

| Field | Type | Constraints | Description |
|-------|------|-------------|-------------|
| `id` | `integer` | PK, identity | Unique identifier |
| `cartId` | `integer` | FK → carts.id, not null, cascade delete | Parent cart |
| `productId` | `integer` | FK → products.id, not null | Product reference |
| `quantity` | `integer` | not null, check > 0 | Number of items |
| `priceInCents` | `integer` | not null | Price at time of addition |

**Validation Rules**:
- Quantity must be positive
- Unique constraint on (cartId, productId) - update quantity instead of duplicate
- Price captured at add time (may differ from current product price)

**Indexes**:
- `idx_cart_items_cart` on `cartId`
- Unique index on `(cartId, productId)`

---

### Order

Completed purchase transaction.

| Field | Type | Constraints | Description |
|-------|------|-------------|-------------|
| `id` | `integer` | PK, identity | Unique identifier |
| `buyerId` | `integer` | FK → users.id, not null | Buyer who placed order |
| `status` | `order_status` enum | not null, default 'pending' | Order lifecycle status |
| `totalInCents` | `integer` | not null | Total amount charged |
| `stripePaymentIntentId` | `varchar(255)` | unique | Stripe Payment Intent ID |
| `createdAt` | `timestamp` | not null, default now() | Order placement time |
| `updatedAt` | `timestamp` | not null | Last status change |

**Order Status Lifecycle**:
```
pending → paid → processing → shipped → delivered
                     ↓
                 cancelled
```

| Status | Description |
|--------|-------------|
| `pending` | Order created, awaiting payment |
| `paid` | Payment successful via Stripe |
| `processing` | Seller preparing items |
| `shipped` | Items dispatched |
| `delivered` | Confirmed delivery |
| `cancelled` | Order cancelled (before shipping) |

**Indexes**:
- `idx_orders_buyer` on `buyerId`
- `idx_orders_status` on `status`
- `idx_orders_stripe_payment` on `stripePaymentIntentId`

---

### OrderItem

Individual items within an order, grouped by seller for fulfillment.

| Field | Type | Constraints | Description |
|-------|------|-------------|-------------|
| `id` | `integer` | PK, identity | Unique identifier |
| `orderId` | `integer` | FK → orders.id, not null, cascade delete | Parent order |
| `productId` | `integer` | FK → products.id, not null | Product purchased |
| `sellerId` | `integer` | FK → users.id, not null | Seller for fulfillment |
| `quantity` | `integer` | not null | Number of items |
| `priceInCents` | `integer` | not null | Unit price at purchase |
| `status` | `order_item_status` enum | not null, default 'pending' | Item-level fulfillment status |

**Order Item Status** (per-seller fulfillment):
- `pending` - Awaiting seller action
- `processing` - Seller preparing
- `shipped` - Seller shipped
- `delivered` - Item delivered

**Indexes**:
- `idx_order_items_order` on `orderId`
- `idx_order_items_seller` on `sellerId`

---

### Payout

Seller earnings record with commission calculation.

| Field | Type | Constraints | Description |
|-------|------|-------------|-------------|
| `id` | `integer` | PK, identity | Unique identifier |
| `sellerId` | `integer` | FK → users.id, not null | Seller receiving payout |
| `orderId` | `integer` | FK → orders.id, not null | Source order |
| `grossAmountInCents` | `integer` | not null | Total before commission |
| `commissionInCents` | `integer` | not null | Marketplace fee |
| `netAmountInCents` | `integer` | not null | Amount paid to seller |
| `commissionRate` | `decimal(5,4)` | not null | Rate applied (e.g., 0.1000 = 10%) |
| `stripeTransferId` | `varchar(255)` | unique | Stripe Transfer ID |
| `status` | `payout_status` enum | not null, default 'pending' | Transfer status |
| `createdAt` | `timestamp` | not null, default now() | Record creation |
| `paidAt` | `timestamp` | | When funds transferred |

**Payout Status**:
- `pending` - Awaiting order completion
- `processing` - Transfer initiated
- `paid` - Funds transferred to seller
- `failed` - Transfer failed

**Indexes**:
- `idx_payouts_seller` on `sellerId`
- `idx_payouts_order` on `orderId`
- `idx_payouts_status` on `status`

---

## Enums

### PostgreSQL Enum Definitions

```sql
CREATE TYPE user_role AS ENUM ('buyer', 'seller', 'both');
CREATE TYPE stripe_account_status AS ENUM ('pending', 'active', 'restricted', 'disabled');
CREATE TYPE product_status AS ENUM ('draft', 'active', 'archived');
CREATE TYPE order_status AS ENUM ('pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled');
CREATE TYPE order_item_status AS ENUM ('pending', 'processing', 'shipped', 'delivered');
CREATE TYPE payout_status AS ENUM ('pending', 'processing', 'paid', 'failed');
```

---

## Relationships Summary

| From | To | Type | Description |
|------|----|------|-------------|
| Product | User (seller) | many-to-one | Seller owns products |
| Product | Category | many-to-one | Product belongs to category |
| Cart | User | one-to-one | User has one cart |
| CartItem | Cart | many-to-one | Cart contains items |
| CartItem | Product | many-to-one | Item references product |
| Order | User (buyer) | many-to-one | Buyer places orders |
| OrderItem | Order | many-to-one | Order contains items |
| OrderItem | Product | many-to-one | Item references product |
| OrderItem | User (seller) | many-to-one | Item fulfilled by seller |
| Payout | User (seller) | many-to-one | Seller receives payouts |
| Payout | Order | many-to-one | Payout derived from order |
| Category | Category (parent) | many-to-one | Nested categories |

---

## State Transitions

### Order Lifecycle

```
                    ┌──────────────────────────────────────┐
                    │                                      │
                    ▼                                      │
┌─────────┐   ┌─────────┐   ┌────────────┐   ┌─────────┐  │   ┌───────────┐
│ pending │──►│  paid   │──►│ processing │──►│ shipped │──┴──►│ delivered │
└─────────┘   └─────────┘   └────────────┘   └─────────┘      └───────────┘
     │              │              │
     │              │              │
     ▼              ▼              ▼
┌───────────────────────────────────────┐
│              cancelled                │
└───────────────────────────────────────┘
```

**Transition Rules**:
- `pending → paid`: Stripe `payment_intent.succeeded` webhook
- `paid → processing`: Seller acknowledges order
- `processing → shipped`: Seller provides tracking
- `shipped → delivered`: Delivery confirmation
- `* → cancelled`: Only before `shipped` status

### Payout Lifecycle

```
┌─────────┐   ┌────────────┐   ┌──────┐
│ pending │──►│ processing │──►│ paid │
└─────────┘   └────────────┘   └──────┘
                    │
                    ▼
               ┌────────┐
               │ failed │
               └────────┘
```

**Transition Rules**:
- `pending → processing`: Order items delivered, transfer initiated
- `processing → paid`: Stripe `payout.paid` webhook
- `processing → failed`: Stripe `payout.failed` webhook
