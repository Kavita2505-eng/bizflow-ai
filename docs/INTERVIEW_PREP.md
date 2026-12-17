# BizFlow AI — Technical Interview Preparation Guide

This guide prepares a B.Tech CSE fresher to present, explain, and defend **BizFlow AI** confidently in Full Stack Developer interviews.

---

## 1. Architecture & Core Design Explanations

### Architecture Explanation
BizFlow AI uses a decoupled 3-tier client–server architecture: a **React 19 + TypeScript** SPA hosted on **Vercel**, a RESTful **Express 5 + TypeScript** backend hosted on **Render**, and **Supabase PostgreSQL** accessed via **Prisma ORM**. The frontend authenticates via Bearer JWT tokens stored by the client API layer, hydrates initial workspace state through `/api/bootstrap`, and performs domain mutations through REST endpoints (`/api/products`, `/api/sales`, `/api/suppliers`, `/api/purchase-orders`, `/api/orders`, `/api/customers`, `/api/employees`, `/api/settings`).

### Database Explanation
PostgreSQL stores 13 domain models plus `_prisma_migrations` managed declaratively in `backend/prisma/schema.prisma`. Multi-tenancy centers on the `Business` table (`id`, `name`, `isActive`, and atomic document sequence counters `nextSaleSeq`, `nextPoSeq`, `nextOrderSeq`). Operational uniqueness constraints are business-scoped composites such as `@@unique([businessId, sku])` and `@@unique([businessId, email])` on `Customer`/`Employee`, allowing independent businesses to reuse SKUs or customer emails without collision. All 14 public tables also enforce Supabase Row Level Security (`rowsecurity = true`) with zero public PostgREST policies as database defense-in-depth.

### Authentication Explanation
Passwords are salted with 16 random bytes (`crypto.randomBytes(16)`) and hashed via `crypto.scryptSync(..., 64)`, verified in constant time with `crypto.timingSafeEqual`. Upon login or workspace registration, the backend issues an HMAC-SHA256 (`HS256`) JWT containing `{ sub, email, role, businessId, tokenVersion, iat, exp }`. On every protected request, `requireAuth` validates the signature and expiration, then re-reads `User` from PostgreSQL to ensure `user.tokenVersion === claims.tokenVersion` and `user.business.isActive === true`. Calling `/api/auth/logout`, changing a member's role, or resetting a password increments `tokenVersion`, immediately revoking all old JWTs without requiring a Redis blacklist.

### Multi-Tenancy Explanation
BizFlow AI enforces **shared-database, shared-schema multi-tenancy with application-layer tenant scoping (`businessId`)**. Rather than accepting a `businessId` from request payloads or URL parameters (which enables IDOR attacks), `requireBusinessId(req)` derives `businessId` strictly from the database-verified `req.user` set by `requireAuth`. Every Prisma `findMany`, `findFirst`, `create`, `update`, and `delete` scopes queries by `businessId`. Cross-tenant access attempts return `404` or `403`, never leaking foreign tenant records.

### API Workflow (Example: Atomic POS Checkout)
1. Client sends `POST /api/sales` with `items`, `paymentMethod`, optional `customerId`/`customerName`, and a client UUID `requestToken` plus `Authorization: Bearer <token>`.
2. `requireAuth` verifies JWT + `tokenVersion` and sets `req.user.businessId`.
3. Route handler validates non-empty cart, quantity units (`integer` for `piece`, decimal permitted for `kg`/`litre`), and checks product ownership inside `businessId`.
4. Inside `prisma.$transaction`:
   - Checks `businessId_requestToken` to block duplicate retries (`409`).
   - Atomically decrements each product's `stock` with `where: { id, businessId, stock: { gte: requestedQty } }` so two concurrent cashiers cannot oversell (`P2025` maps to `409 Conflict`).
   - Increments `Business.nextSaleSeq` to generate `#SALE-xxxx`.
   - Creates `Sale` + `SaleItem[]` and updates `Customer.ordersCount` and `Customer.totalSpent`.

### Technical Challenges & Solutions
1. **Concurrent ID Collisions (`#SALE-xxxx`, `#PO-xxxx`)**: Replaced `MAX + 1` scans with atomic transactional counter increments on `Business` (`nextSaleSeq`, `nextPoSeq`, `nextOrderSeq`) alongside database sequences.
2. **Overselling & Duplicate Retries in POS/Purchasing**: Solved using Prisma `$transaction`, conditional `stock: { gte: qty }` updates, and idempotency keys (`requestToken` for sales, `receiptToken` for PO goods receiving).
3. **Zero-Downtime Multi-Tenant Migration**: Used an Expand → Backfill → Contract SQL migration (`20261216223500_multi_tenant_business_scoping`) assigning all pre-existing production records to `biz_legacy_default` before enforcing `NOT NULL` and foreign keys.
4. **Stateless JWT Revocation**: Added `User.tokenVersion` so password resets, role changes, and explicit logouts invalidate existing tokens immediately without adding external cache infrastructure.

---

## 2. 30 Technical Interview Questions & Model Answers

1. **Why did you separate `DATABASE_URL` and `DIRECT_URL` in Prisma?**  
   `DATABASE_URL` routes runtime queries through Supabase's PgBouncer transaction pooler (port `6543`, `?pgbouncer=true`) to handle serverless/container connection limits, whereas `DIRECT_URL` connects directly on port `5432` because Prisma schema migrations require advisory locks and session-level features unsupported by transaction pooling.

2. **How do you prevent one business from reading or editing another business's records?**  
   `businessId` is never trusted from client input. `requireAuth` attaches the verified `req.user.businessId` from PostgreSQL, and every Prisma query filters explicitly by `{ id, businessId }`. Cross-business IDs fail with `404 Not Found`.

3. **How does `tokenVersion` solve JWT revocation?**  
   Standard JWTs are stateless until `exp`. By embedding `tokenVersion` in the JWT payload and comparing it against `user.tokenVersion` in `requireAuth`, incrementing `tokenVersion` on `/logout`, role change, or password reset invalidates every older token immediately.

4. **Why use `crypto.scryptSync` and `crypto.timingSafeEqual` instead of plain SHA-256?**  
   SHA-256 is too fast for password hashing and vulnerable to GPU brute-forcing. `scryptSync` is a memory-hard KDF with a unique 16-byte random salt per user, and `timingSafeEqual` avoids timing side-channel leaks during hash and HMAC comparisons.

5. **How did you prevent overselling when two checkouts happen at the same time?**  
   Inside `prisma.$transaction`, each item runs `prisma.product.update` with `where: { id, businessId, stock: { gte: item.requestedQty } }`. PostgreSQL acquires a row lock; if a concurrent sale drops stock below `requestedQty`, the second transaction fails with Prisma error `P2025`, triggers rollback, and returns `409 Conflict`.

6. **How do you prevent accidental double-charging or duplicate stock deduction on network retries?**  
   POS checkout generates a UUID `requestToken` on the client enforced by `@@unique([businessId, requestToken])` in `Sale`, and PO receiving enforces `@@unique([businessId, receiptToken])` in `PurchaseReceipt`. Replaying the same token returns `409 Conflict`.

7. **How does your Purchase Receiving workflow protect product pricing?**  
   Creating a `Draft` or `Ordered` PO never touches `Product.stock`. Only `POST /api/purchase-orders/:id/receive` increments `stock` and updates `purchaseCost` (cost price), intentionally never overwriting the product's retail selling `price`.

8. **Why convert global unique constraints into composite constraints like `@@unique([businessId, sku])`?**  
   In a multi-tenant SaaS, two independent stores must both be allowed to create `SKU-001` or register the same customer email without interfering with each other.

9. **Why keep `User.email` globally unique (`@unique`) while scoping `Customer.email` by `businessId`?**  
   During login (`/api/auth/login`), users sign in with email and password without selecting a tenant subdomain/slug first; global email uniqueness uniquely resolves the user's `businessId`.

10. **What role-based access control (RBAC) rules exist between `ADMIN` and `STAFF`?**  
    Both can run daily POS, inventory updates, purchases, orders, and customers. Only `ADMIN` can access `/api/auth/users*`, `/api/employees*`, `/api/settings*`, and destructive `DELETE` routes for products, suppliers, orders, customers, and draft POs—enforced both on backend via `requireRole(UserRole.ADMIN)` and on frontend via `AdminRoute`.

11. **What safeguards protect team administration endpoints?**  
    An admin cannot demote or delete their own account, cannot demote or delete the last remaining `ADMIN` of a business (checked atomically inside a transaction), and `teamAdminRateLimiter` limits abuse.

12. **How did you migrate an existing single-tenant production database without losing data?**  
    Followed an Expand → Backfill → Contract pattern in SQL: added `Business`, seeded `biz_legacy_default`, added nullable `businessId`, backfilled all existing rows, applied `NOT NULL`, replaced global unique indexes with composite `[businessId, ...]` indexes, and attached `RESTRICT` foreign keys.

13. **Why use `onDelete: Restrict` instead of `Cascade` on `Business` foreign keys?**  
    `Restrict` prevents accidental bulk deletion of a business that still holds active products, invoices, or sales ledgers—ensuring financial audit history isn't silently wiped.

14. **How does rate limiting work in `backend/src/middleware/rateLimit.ts`?**  
    In-memory sliding/window tracker keyed by client IP (`loginIpRateLimiter`) and `IP + normalized email` (`loginAccountRateLimiter`) or `userId` (`teamAdminRateLimiter`), returning HTTP `429` with `Retry-After`. (`app.set('trust proxy', 1)` ensures Render's `X-Forwarded-For` IP is used.)

15. **What is the role of Supabase Row Level Security (RLS) when using Prisma?**  
    Even though Express + Prisma handles multi-tenant filtering, enabling RLS (`rowsecurity = true`) with zero public policies closes off Supabase's built-in PostgREST HTTP endpoint so attackers cannot bypass Express to query tables directly using Supabase project URLs.

16. **Why does the backend have `/api/bootstrap` instead of making 8 separate initial API calls?**  
    Aggregating initial workspace loads into one parallel `Promise.all` query (`GET /api/bootstrap`) minimizes cold-start network round trips between Vercel and Render while keeping per-module REST endpoints clean for incremental updates.

17. **How does `frontend/src/api/bizflowApi.ts` handle expired or revoked sessions?**  
    Any `401` response on non-auth routes clears local token storage (`clearStoredAuthToken()`) and invokes a registered callback in `BizFlowContext` that clears React workspace state and returns the user to `AuthGate` with a clear session-expired notice.

18. **Why do UPI and Card payments say `"Recorded (Unverified — No Gateway)"`?**  
    Real payment gateways (like Razorpay/Stripe) require merchant webhooks and cryptographic payment-signature verification. Since no gateway is connected yet, BizFlow AI honestly distinguishes manual counter logs from verified settled transactions.

19. **How does the AI Assistant currently generate insights?**  
    It performs deterministic client-side analysis over the live business state hydrated from PostgreSQL (evaluating low-stock thresholds, POS + order revenue totals, VIP spend, and category valuation breakdowns) without claiming external LLM calls.

20. **How do you handle Decimal precision in PostgreSQL/Prisma and JavaScript?**  
    Schema stores money as `@db.Decimal(12, 2)` and quantities (supporting `kg`/`litre`) as `@db.Decimal(12, 3)`. Serializers convert values safely and backend helpers (`roundMoney`, `roundQty`) normalize floating-point arithmetic (`Math.round(v * 100) / 100` and `1000`).

21. **How did you solve the React Router SPA 404 issue on Vercel refreshes?**  
    Added `frontend/vercel.json` rewriting all paths (`/(.*)`) to `/index.html` so direct visits or browser reloads on `/inventory` or `/settings` bootstrap the React router instead of returning Vercel `404`.

22. **What prevents unauthenticated users from claiming a seeded business via `/api/auth/setup`?**  
    `POST /api/auth/setup` executes inside a `Serializable` transaction checking `existingCount = await tx.user.count()`. As soon as 1 user exists anywhere, `/api/auth/setup` permanently rejects with `403`.

23. **How are `Employee` records kept separate from `User` login accounts?**  
    `Employee` represents HR/staff roster records (department, role title, leave status), while `User` stores authentication credentials (`passwordHash`, `role`, `tokenVersion`). This lets businesses track employees who don't need POS/SaaS logins while keeping credentials isolated.

24. **How does low-stock reorder calculation work in Purchases?**  
    It compares `product.stock + incomingOpenPOQty` against `settings.lowStockThreshold` so buyers don't accidentally place duplicate purchase orders for stock that is already in transit (`Ordered` or `Partially Received`).

25. **Why does `errorHandler` check `process.env.NODE_ENV !== 'production'`?**  
    In development, detailed unexpected error messages aid debugging; in production, unknown 500 errors return a generic `"Internal server error"` so internal SQL or filesystem details are never exposed.

26. **What testing strategy did you use for backend workflows?**  
    Used Node's built-in `node:test` runner with `tsx --test`, mounting real Express routers (`auth`, `products`, `sales`, `suppliers`, `purchases`, `workspace`) against a stateful in-memory Prisma mock to verify RBAC, tenant isolation, atomic stock deduction, P2002/P2025 conflicts, and rate limiting (`8/8` passing tests).

27. **How is CORS secured in production?**  
    `backend/src/server.ts` normalizes origins and validates incoming `Origin` headers against an allowlist built from `CORS_ORIGIN` (`https://bizflow-ai-mu.vercel.app`) plus local dev origins, disallowing arbitrary cross-site browser requests.

28. **What happens if a user tries to delete a product that already appears in a past sale?**  
    `SaleItem.product` uses `onDelete: Restrict`, so PostgreSQL raises foreign-key error `P2003`, which `errorHandler` translates into `409 Conflict` explaining the product is referenced by historical sales/purchase records.

29. **How would you scale rate limiting and background jobs if BizFlow AI grew to 10,000 concurrent tenants?**  
    Replace in-memory `rateLimit.ts` maps with a Redis store (shared across horizontally scaled instances), add composite keyset pagination to list endpoints (`sales`, `products`, `orders`), and offload CSV/PDF exports or email digests to an asynchronous job queue.

30. **What are the clear next-phase roadmap items you would build next?**  
    Integrating webhook-verified UPI/Card gateway checkout (Razorpay/Stripe), adding server-side pagination/filtering on large tables, supporting PostgreSQL session-variable RLS policies (`SET LOCAL app.current_business_id`), and connecting an external LLM endpoint behind a backend proxy for the AI Assistant.

---

## 3. Live Project Demonstration Script (2–3 Minutes)

1. **Hook & Architecture (20s):** Open `https://bizflow-ai-mu.vercel.app` (or local branded preview) and introduce BizFlow AI as a multi-tenant retail & wholesale operations SaaS built on React 19, Express 5, TypeScript, Prisma, and Supabase PostgreSQL. Point out the clean sign-in & workspace registration gate.
2. **Multi-Tenancy & Dashboard (30s):** Sign in as Business Admin. Highlight the `#181C32` Deep Navy sidebar displaying the active workspace name (`businessName`), live KPI cards, weekly/monthly revenue chart, and rule-based AI Insights panel.
3. **Inventory & Unit Precision (30s):** Open **Inventory**. Show SKU filtering, custom categories, and weight/volume units (`Basmati Rice` in `kg`, `Beverage` in `litre`, `Sneakers` in `piece`). Briefly open `+ Add Product` to show validation.
4. **POS Billing & Atomic Checkout (35s):** Open **POS Billing**. Add an item to the cart, explain overselling prevention (`stock >= qty` inside a Prisma transaction) and why UPI/Card clearly warn `"Recorded (Unverified — No Gateway)"`. Complete a Cash sale and verify the instant transaction receipt (`#SALE-xxxx`) and deducted stock in **Sales History**.
5. **Purchase Orders & Receiving (25s):** Open **Purchases**. Show Draft/Ordered POs, note that creating a PO does NOT add stock until **Receive Goods** executes, and explain how cost updates without overwriting selling price.
6. **Reports, RBAC & Wrap-Up (20s):** Show **Reports & Analytics** CSV export, open **Settings → Team Accounts** to demonstrate `ADMIN` vs `STAFF` role controls + password reset session revocation (`tokenVersion`), and summarize deployment on Vercel + Render + Supabase.
