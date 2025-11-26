# Research: E-Commerce Marketplace API

**Date**: 2025-01-26
**Branch**: `001-marketplace-api`

## Executive Summary

This document consolidates research findings for building a REST API marketplace with Bun, PostgreSQL/Drizzle ORM, OpenAPI contracts, Stripe payments, and JWT authentication.

---

## 1. Framework Selection: Hono vs Elysia

### Decision: **Hono** with `@hono/zod-openapi`

### Rationale
- **Production maturity**: v4.10.6, used by Cloudflare for internal APIs, zero dependencies
- **OpenAPI-first excellence**: `@hono/zod-openapi` provides single source of truth for validation, types, and documentation
- **Multi-runtime support**: Works across Bun, Deno, Cloudflare Workers, Node.js, AWS Lambda (future-proofs the API)
- **TypeScript inference**: Battle-tested, stable type inference with Zod integration
- **REST-first design**: Better fit for OpenAPI-driven marketplace API vs Elysia's RPC-focused approach

### Alternatives Considered

| Framework | Why Rejected |
|-----------|-------------|
| **Elysia** | Bun-specific lock-in; newer/less mature; optimizes for tRPC patterns over REST/OpenAPI |
| **Raw Bun.serve()** | Lacks routing abstractions, middleware ecosystem, and OpenAPI integration |

### Key Patterns
- Use Zod schemas as single source of truth for validation and OpenAPI docs
- Leverage Hono's middleware composition for auth, error handling, validation
- Generate client types automatically from OpenAPI spec

---

## 2. Drizzle ORM with PostgreSQL

### Decision: **Drizzle ORM** with **Bun SQL** driver (native bindings)

### Schema Design Patterns

| Pattern | Implementation |
|---------|----------------|
| **Identity columns** | Use `generatedAlwaysAsIdentity()` over serial types |
| **Reusable timestamps** | Extract `createdAt`, `updatedAt`, `deletedAt` as shared pattern |
| **Enums** | TypeScript enum mapped to `pgEnum()` for compile + runtime safety |
| **Relations** | Define foreign keys in schema, relations separately for query API |

### Migration Workflow
- **Development**: `drizzle-kit generate` + `drizzle-kit migrate`
- **Production**: Never use `push` (bypasses migration history)
- **Naming**: `YYYYMMDD_description.sql`
- **Transactions**: Wrap all production migrations in transactions

### Query Patterns

| Pattern | Purpose |
|---------|---------|
| **Relational queries** | Use `with` option to prevent N+1 queries |
| **Prepared statements** | ~10% performance boost, SQL injection prevention |
| **Cursor pagination** | For large datasets with real-time changes |
| **Transactions** | Wrap multi-table mutations in `db.transaction()` |

### Connection Management
- **Primary**: Bun SQL native bindings (`drizzle-orm/bun-sql`) for maximum performance
- **Fallback**: postgres.js if portability needed
- **Pool size**: 10-20 connections for standard apps; 1-2 for serverless

---

## 3. Stripe Marketplace Integration

### Decision: **Express accounts** with **Separate Charges and Transfers**

### Account Type Selection

| Type | Use Case |
|------|----------|
| **Express** (chosen) | Stripe-managed onboarding, compliance handled, fastest seller setup |
| Standard | Complex compliance needs (rejected: higher management burden) |
| Custom | Maximum UX control (rejected: must manage verification ourselves) |

### Payment Architecture

| Pattern | When to Use |
|---------|-------------|
| **Payment Intents** | Multi-vendor transactions, split payments, custom checkout |
| Checkout Sessions | Simple one-time purchases (not for marketplace) |

### Commission Handling
- **Multi-vendor orders**: Separate Charges and Transfers with `transfer_group`
- **Simple splits**: Application Fees for destination charges
- **Refunds**: Proportional refund with `refund_application_fee: true`

### Critical Webhooks

| Priority | Event | Action |
|----------|-------|--------|
| P1 | `payment_intent.succeeded` | Fulfill purchases |
| P1 | `account.updated` | Monitor seller account status |
| P2 | `payout.paid` | Confirm seller payouts |
| P2 | `payout.failed` | Alert seller, disable external account |

### Webhook Security
- **Signature verification**: Required on all webhooks (use raw request body)
- **Idempotency**: Store processed event IDs in database
- **Retries**: Respond 200 OK only after successful processing

### Payout Strategy
- **Default**: Automatic daily payouts to Express accounts
- **Override**: Manual holds for disputes, high-risk sellers
- **Negative balances**: Platform responsible for covering deficits

---

## 4. JWT Authentication

### Decision: **Argon2id** password hashing + **Access/Refresh token** pattern

### Token Strategy

| Token | Expiration | Storage |
|-------|------------|---------|
| Access token | 30 minutes | Memory or secure storage |
| Refresh token | 7 days | HTTP-only cookie (web) |

- Implement refresh token rotation on each use
- Track refresh token families server-side to detect theft

### Password Handling
- **Algorithm**: Argon2id via `Bun.password` (native support)
- **Salt**: 16 bytes (auto-generated)
- **Time cost**: 3-4 iterations
- **Memory cost**: 64 MB (adjust based on server capacity)
- **Target**: 0.5-1 second hashing time

### Middleware Implementation (Hono)
- JWT Auth Middleware for protected routes
- Optional auth middleware for public routes with user context
- Role-based middleware: `auth('buyer')`, `auth('seller')`, `auth('buyer', 'seller')`

### Role-Based Access Control

| Route Type | Auth Requirement |
|------------|-----------------|
| Product discovery, search | Public (no auth) |
| Cart, orders, payment | Buyer role required |
| Product listing, inventory | Seller role required |
| Profile updates | Authenticated (any role) |

### Security Requirements

| Measure | Implementation |
|---------|----------------|
| **HTTPS** | Mandatory for all endpoints |
| **Rate limiting** | 5-10 login attempts per 15 min per IP |
| **Brute force** | Adaptive delays + optional account lockout |
| **Algorithm validation** | Whitelist RS256/HS256, reject "none" |
| **Payload security** | Only include: user ID, roles, timestamps |

---

## 5. Edge Case Resolutions

### From Feature Spec

| Edge Case | Resolution |
|-----------|------------|
| **Out of stock during checkout** | Validate inventory at payment creation; return 409 Conflict with specific items |
| **Partial order failures (multi-vendor)** | Use `transfer_group` to track related transfers; process each vendor independently |
| **Seller Stripe disconnect mid-payout** | Monitor `account.application.deauthorized` webhook; hold pending payouts |
| **Refunds with commission deducted** | Use proportional refund pattern with `refund_application_fee: true` |
| **Webhook failures/out-of-order** | Idempotency via event ID tracking; timestamp validation; async queue processing |

---

## 6. Technology Stack Summary

| Component | Choice | Rationale |
|-----------|--------|-----------|
| Runtime | Bun 1.x | Native TypeScript, fast startup, minimal deps |
| Framework | Hono | OpenAPI-first, multi-runtime, mature |
| Database | PostgreSQL | ACID, relations, proven scale |
| ORM | Drizzle | Type-safe, migrations, Bun SQL driver |
| Payments | Stripe Connect (Express) | Managed onboarding, compliance |
| Auth | JWT + Argon2id | Stateless API, secure hashing |
| Validation | Zod | Single source for types + OpenAPI |
| API Spec | OpenAPI 3.1 | Contract-first design |

---

## Sources

### Framework & Bun
- [Hono Framework](https://hono.dev/)
- [@hono/zod-openapi Documentation](https://hono.dev/examples/zod-openapi)
- [Bun HTTP Server Documentation](https://bun.com/docs/runtime/http/server)
- [Bun Environment Variables](https://bun.com/docs/runtime/environment-variables)

### Drizzle ORM
- [Drizzle ORM PostgreSQL Guide](https://orm.drizzle.team/docs/get-started-postgresql)
- [Drizzle ORM Relations](https://orm.drizzle.team/docs/relations)
- [Drizzle Kit Migrations](https://orm.drizzle.team/docs/kit-overview)
- [Drizzle + Bun SQL](https://orm.drizzle.team/docs/connect-bun-sql)

### Stripe
- [Stripe Connect Marketplace](https://docs.stripe.com/connect/marketplace)
- [Stripe Connect Express Accounts](https://docs.stripe.com/connect/express-accounts)
- [Payment Intents API](https://docs.stripe.com/payments/payment-intents)
- [Stripe Webhooks](https://docs.stripe.com/webhooks)
- [Webhook Signature Verification](https://docs.stripe.com/webhooks/signature)

### Authentication
- [JWT Best Practices - Curity](https://curity.io/resources/learn/jwt-best-practices/)
- [Bun Password Hashing](https://bun.com/docs/api/hashing)
- [Argon2 Parameters - Ory](https://www.ory.com/blog/choose-recommended-argon2-parameters-password-hashing)
- [Hono JWT Middleware](https://hono.dev/docs/middleware/builtin/jwt)
