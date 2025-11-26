# Tasks: E-Commerce Marketplace API

**Input**: Design documents from `/specs/001-marketplace-api/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/

**Tests**: Not explicitly requested - test tasks omitted.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3, US4)
- Include exact file paths in descriptions

## Path Conventions

Based on plan.md structure:
- Source code: `src/` at repository root
- Database: `src/db/`
- Routes: `src/routes/`
- Services: `src/services/`
- Middleware: `src/middleware/`
- Types: `src/types/`
- Tests: `tests/`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Project initialization and basic structure

- [x] T001 Create project structure with src/db/, src/routes/, src/services/, src/middleware/, src/types/, tests/ directories
- [x] T002 Initialize Bun project with package.json and dependencies (hono, @hono/zod-openapi, zod, drizzle-orm, stripe)
- [x] T003 [P] Configure TypeScript with tsconfig.json for Bun runtime
- [x] T004 [P] Configure ESLint and Prettier for code formatting
- [x] T005 [P] Create .env.example with required environment variables (DATABASE_URL, JWT_SECRET, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET)
- [x] T006 [P] Create drizzle.config.ts for database migrations

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core infrastructure that MUST be complete before ANY user story can be implemented

**CRITICAL**: No user story work can begin until this phase is complete

- [x] T007 Create database connection in src/db/index.ts using Bun SQL driver
- [x] T008 Create shared Zod schemas and TypeScript types in src/types/index.ts
- [x] T009 [P] Define PostgreSQL enums in src/db/schema.ts (user_role, stripe_account_status, product_status, order_status, order_item_status, payout_status)
- [x] T010 [P] Create users table schema in src/db/schema.ts with all fields from data-model.md
- [x] T011 [P] Create categories table schema in src/db/schema.ts
- [ ] T012 Generate initial database migration with `bun drizzle-kit generate`
- [x] T013 Create error handling middleware in src/middleware/error.ts with structured Error responses
- [x] T014 [P] Implement JWT authentication service in src/services/auth.ts (token generation, verification, refresh token rotation)
- [x] T015 [P] Create auth middleware in src/middleware/auth.ts (JWT verification, role extraction)
- [x] T016 Implement auth routes in src/routes/auth.ts (POST /auth/register, POST /auth/login, POST /auth/refresh, POST /auth/logout)
- [x] T017 Create main Hono app entry point in src/index.ts with middleware chain and route mounting
- [x] T018 Implement user profile routes in src/routes/users.ts (GET /users/me, PATCH /users/me)

**Checkpoint**: Foundation ready - user story implementation can now begin in parallel

---

## Phase 3: User Story 1 - Seller Product Management (Priority: P1)

**Goal**: Enable sellers to list, update, and delete products on the marketplace

**Independent Test**: Create a seller account, add products, verify they appear in the catalog. Update and delete products.

### Implementation for User Story 1

- [x] T019 [P] [US1] Create products table schema in src/db/schema.ts with sellerId, categoryId, name, slug, description, priceInCents, inventory, images, status
- [x] T020 [US1] Define products relations in src/db/schema.ts (seller → users, category → categories)
- [ ] T021 [US1] Generate migration for products table with `bun drizzle-kit generate`
- [x] T022 [P] [US1] Create Zod schemas for product validation in src/types/index.ts (CreateProductRequest, UpdateProductRequest, ProductResponse)
- [x] T023 [US1] Implement ProductService in src/services/products.ts with CRUD operations
- [x] T024 [US1] Add slug generation utility to ProductService (URL-safe from product name)
- [x] T025 [US1] Implement seller authorization check in ProductService (verify product ownership)
- [x] T026 [US1] Implement product routes in src/routes/products.ts:
  - POST /products (create product - seller only)
  - GET /products/:productId (get single product - public)
  - PUT /products/:productId (update product - owner only)
  - DELETE /products/:productId (delete product - owner only, no pending orders)
  - GET /products/me (list seller's own products with status filter)
- [x] T027 [US1] Add role-based middleware for seller-only endpoints in src/routes/products.ts
- [x] T028 [US1] Implement categories routes in src/routes/categories.ts (GET /categories)
- [ ] T029 [US1] Seed initial categories in database (optional, can be done via migration or seed script)

**Checkpoint**: Sellers can register, create products, and manage their listings independently

---

## Phase 4: User Story 2 - Buyer Product Discovery and Purchase (Priority: P1)

**Goal**: Enable buyers to browse products, manage cart, and complete purchases via Stripe

**Independent Test**: Browse catalog, search/filter products, add to cart, complete checkout with test card, verify order created.

### Implementation for User Story 2

- [x] T030 [P] [US2] Create carts table schema in src/db/schema.ts (userId unique)
- [x] T031 [P] [US2] Create cart_items table schema in src/db/schema.ts (cartId, productId, quantity, priceInCents)
- [x] T032 [P] [US2] Create orders table schema in src/db/schema.ts (buyerId, status, totalInCents, stripePaymentIntentId)
- [x] T033 [P] [US2] Create order_items table schema in src/db/schema.ts (orderId, productId, sellerId, quantity, priceInCents, status)
- [x] T034 [US2] Define relations for carts, cart_items, orders, order_items in src/db/schema.ts
- [ ] T035 [US2] Generate migration for cart and order tables with `bun drizzle-kit generate`
- [x] T036 [P] [US2] Create Zod schemas for cart and order validation in src/types/index.ts
- [x] T037 [US2] Implement public product listing in src/routes/products.ts:
  - GET /products (browse active products with pagination, search, category filter, price range)
- [x] T038 [US2] Add cursor-based pagination helper in src/services/products.ts
- [x] T039 [US2] Implement product search with full-text matching in ProductService
- [x] T040 [US2] Implement CartService in src/services/cart.ts (getOrCreateCart, addItem, updateItem, removeItem, clearCart)
- [x] T041 [US2] Add inventory validation in CartService (check stock before adding)
- [x] T042 [US2] Implement cart routes in src/routes/cart.ts:
  - GET /cart (get current user's cart with items)
  - POST /cart/items (add item to cart)
  - PATCH /cart/items/:itemId (update quantity)
  - DELETE /cart/items/:itemId (remove item)
  - DELETE /cart (clear cart)
- [x] T043 [US2] Initialize Stripe client in src/services/payments.ts
- [x] T044 [US2] Implement PaymentService in src/services/payments.ts (createPaymentIntent, createStripeCustomer)
- [x] T045 [US2] Implement OrderService in src/services/orders.ts (createOrderFromCart, validateInventory)
- [x] T046 [US2] Add inventory conflict detection in OrderService (return conflicting items on 409)
- [x] T047 [US2] Implement order creation route in src/routes/orders.ts:
  - POST /orders (create order from cart, returns clientSecret for Stripe)
- [x] T048 [US2] Implement Stripe webhook handler in src/routes/webhooks.ts:
  - POST /webhooks/stripe (signature verification, event processing)
- [x] T049 [US2] Handle payment_intent.succeeded webhook to update order status to 'paid' and decrement inventory
- [x] T050 [US2] Implement buyer order routes in src/routes/orders.ts:
  - GET /orders (list buyer's orders with pagination)
  - GET /orders/:orderId (get order details)
  - POST /orders/:orderId/cancel (cancel order if not shipped)

**Checkpoint**: Complete buyer flow works - browse, cart, checkout, payment, order confirmation

---

## Phase 5: User Story 3 - Order Management and Fulfillment (Priority: P2)

**Goal**: Enable sellers to view and manage orders for their products, buyers to track order status

**Independent Test**: Place test order, seller views order, updates status to processing/shipped/delivered, buyer sees status updates.

### Implementation for User Story 3

- [x] T051 [US3] Implement seller order view in OrderService (get orders containing seller's products)
- [x] T052 [US3] Implement order item status update in OrderService (validate status transitions)
- [x] T053 [US3] Implement seller order routes in src/routes/orders.ts:
  - GET /orders/seller (list seller's order items with pagination)
  - PATCH /orders/seller/:orderItemId/status (update fulfillment status)
- [x] T054 [US3] Add order status transition validation (pending → processing → shipped → delivered)
- [x] T055 [P] [US3] Implement NotificationService in src/services/notifications.ts (email/notification stubs)
- [x] T056 [US3] Trigger notifications on order status changes in OrderService
- [x] T057 [US3] Update order-level status based on order item statuses (all delivered → order delivered)

**Checkpoint**: Sellers can fulfill orders, buyers receive status updates

---

## Phase 6: User Story 4 - Seller Payout Management (Priority: P2)

**Goal**: Enable sellers to connect Stripe accounts and receive payouts with commission deduction

**Independent Test**: Seller connects Stripe account, completes order delivery, sees payout with commission breakdown.

### Implementation for User Story 4

- [x] T058 [P] [US4] Create payouts table schema in src/db/schema.ts (sellerId, orderId, grossAmountInCents, commissionInCents, netAmountInCents, commissionRate, stripeTransferId, status)
- [x] T059 [US4] Define payouts relations in src/db/schema.ts (seller → users, order → orders)
- [ ] T060 [US4] Generate migration for payouts table with `bun drizzle-kit generate`
- [x] T061 [P] [US4] Create Zod schemas for payout responses in src/types/index.ts
- [x] T062 [US4] Implement Stripe Connect in src/services/payments.ts:
  - createConnectAccount (Express account)
  - createAccountLink (onboarding URL)
  - getAccountStatus
- [x] T063 [US4] Implement Stripe Connect onboarding route in src/routes/users.ts:
  - POST /users/me/stripe/connect (generate onboarding link)
- [x] T064 [US4] Handle account.updated webhook to update seller stripeAccountStatus
- [x] T065 [US4] Implement PayoutService in src/services/payouts.ts (createPayout, calculateCommission, initiateTransfer)
- [x] T066 [US4] Create payout records when order items are delivered (triggered from OrderService)
- [x] T067 [US4] Implement Stripe transfer in PayoutService (transfer to connected account minus commission)
- [x] T068 [US4] Handle payout.paid and payout.failed webhooks to update payout status
- [x] T069 [US4] Implement payout routes in src/routes/payouts.ts:
  - GET /payouts (list seller's payouts with pagination)
  - GET /payouts/summary (earnings dashboard with totals)

**Checkpoint**: Complete seller revenue flow - connect Stripe, sell products, receive payouts

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Improvements that affect multiple user stories

- [x] T070 [P] Add rate limiting middleware for auth endpoints in src/middleware/rateLimit.ts
- [x] T071 [P] Add request logging middleware in src/middleware/logging.ts
- [x] T072 Add input sanitization for all user inputs (prevent XSS)
- [ ] T073 [P] Add OpenAPI documentation endpoint using @hono/zod-openapi
- [x] T074 Review and update all error messages for consistency
- [x] T075 Add database indexes for frequently queried fields (per data-model.md)
- [ ] T076 Run quickstart.md validation - verify all setup steps work
- [x] T077 Security review: verify no hardcoded secrets, all env vars documented

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies - can start immediately
- **Foundational (Phase 2)**: Depends on Setup completion - BLOCKS all user stories
- **User Story 1 (Phase 3)**: Depends on Foundational phase completion
- **User Story 2 (Phase 4)**: Depends on Foundational phase completion + products from US1
- **User Story 3 (Phase 5)**: Depends on orders from US2
- **User Story 4 (Phase 6)**: Depends on delivered orders from US3
- **Polish (Phase 7)**: Depends on all user stories being complete

### User Story Dependencies

```
Foundational ─┬─► US1 (Seller Products) ─────────────────────┐
              │                                               │
              └─► US2 (Buyer Purchase) ─► US3 (Fulfillment) ─► US4 (Payouts)
```

- **User Story 1**: Standalone after Foundational - creates products for US2
- **User Story 2**: Needs products from US1 to purchase - creates orders for US3
- **User Story 3**: Needs orders from US2 to fulfill - triggers payouts for US4
- **User Story 4**: Needs delivered orders from US3 to process payouts

### Within Each User Story

- Schema before relations
- Migrations after schema changes
- Services before routes
- Core implementation before edge cases

### Parallel Opportunities

**Phase 1 (Setup):**
```
T003 (TypeScript) || T004 (Linting) || T005 (.env) || T006 (Drizzle config)
```

**Phase 2 (Foundational):**
```
T009 (Enums) || T010 (Users) || T011 (Categories)
T014 (Auth service) || T015 (Auth middleware)
```

**Phase 3 (US1):**
```
T019 (Products schema) || T022 (Zod schemas)
```

**Phase 4 (US2):**
```
T030 (Carts) || T031 (CartItems) || T032 (Orders) || T033 (OrderItems)
T036 (Zod schemas)
```

---

## Parallel Example: Phase 2 Foundational

```bash
# After T007-T008, launch schema tasks together:
Task: "Define PostgreSQL enums in src/db/schema.ts"
Task: "Create users table schema in src/db/schema.ts"
Task: "Create categories table schema in src/db/schema.ts"

# Then after T012, launch auth tasks together:
Task: "Implement JWT authentication service in src/services/auth.ts"
Task: "Create auth middleware in src/middleware/auth.ts"
```

## Parallel Example: Phase 4 (US2) Schema

```bash
# Launch all schema tasks together:
Task: "Create carts table schema in src/db/schema.ts"
Task: "Create cart_items table schema in src/db/schema.ts"
Task: "Create orders table schema in src/db/schema.ts"
Task: "Create order_items table schema in src/db/schema.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 + User Story 2)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL - blocks all stories)
3. Complete Phase 3: User Story 1 (Sellers can list products)
4. Complete Phase 4: User Story 2 (Buyers can purchase)
5. **STOP and VALIDATE**: End-to-end transaction flow works
6. Deploy/demo - core marketplace is functional

### Full Delivery

1. Complete MVP (US1 + US2) → Functional marketplace
2. Add US3 (Fulfillment) → Sellers can fulfill orders
3. Add US4 (Payouts) → Sellers receive revenue
4. Polish phase → Production-ready

### Parallel Team Strategy

With multiple developers after Foundational phase:
- Developer A: User Story 1 (Products)
- Developer B: User Story 2 (Cart/Orders) - coordinates with A on products
- Then: US3 and US4 can proceed sequentially or in parallel

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- User stories have dependencies (US2 needs products, US3 needs orders, US4 needs deliveries)
- Commit after each task or logical group
- All Stripe integration uses test mode keys during development
- Webhook handling requires Stripe CLI for local testing
