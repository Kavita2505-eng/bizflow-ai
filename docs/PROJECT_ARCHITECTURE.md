# BizFlow AI — Project Architecture

## 1. System Overview

BizFlow AI follows a **3-tier decoupled web architecture** designed for strict tenant isolation, transactional data integrity, and independent frontend/backend scaling:

1. **Presentation Layer (`frontend/`)** — React 19 + TypeScript SPA built with Vite and deployed to **Vercel** (`vercel.json` SPA rewrites).
2. **Application & API Layer (`backend/`)** — Express 5 + TypeScript REST server running on **Render**, responsible for authentication, authorization, validation, rate limiting, and business logic.
3. **Persistence Layer (`backend/prisma/`)** — **Supabase PostgreSQL** managed through **Prisma ORM**, using PgBouncer transaction pooling (`DATABASE_URL`) at runtime and direct session pooling (`DIRECT_URL`) for migrations.

---

## 2. Frontend Architecture (`frontend/src/`)

- **Routing (`App.tsx`)**: React Router v7 defines routes (`/`, `/pos`, `/sales-history`, `/inventory`, `/purchases`, `/orders`, `/customers`, `/employees`, `/reports`, `/assistant`, `/settings`). Role-restricted views (`/employees`, `/settings`) wrap children in `AdminRoute`.
- **Authentication Gate (`components/AuthGate.tsx`)**: Blocks unauthenticated access until `/api/auth/status` or `/api/auth/me` resolves. Supports First Admin Setup (only when zero users exist), Self-Service Business Registration, and Sign In.
- **State Store (`context/BizFlowContext.tsx`)**: Holds workspace entities (`products`, `orders`, `sales`, `suppliers`, `purchaseOrders`, `customers`, `employees`, `settings`), hydrates via `GET /api/bootstrap` after login, and listens to global `401` callbacks from `api/bizflowApi.ts` to revoke expired local sessions immediately.
- **Branding (`components/BrandMark.tsx`, `Layout.tsx`)**: Shared Concept 2 Diamond-Spark SVG mark paired with `Plus Jakarta Sans` / `Inter` typography and responsive sidebar/topbar navigation.

---

## 3. Backend Architecture (`backend/src/`)

- **Middleware Pipeline (`server.ts`)**:
  - `trust proxy` enabled for Render reverse-proxy client IP extraction.
  - Strict origin allowlist via `CORS_ORIGIN` plus local Vite ports (`5173`, `4173`).
  - Public routes: `GET /api/health` and `/api/auth/*` (`status`, `setup`, `register`, `login`).
  - Protected routes: `requireAuth` applied globally across `/api/products`, `/api/sales`, `/api/suppliers`, `/api/purchase-orders`, and `/api/*` (`workspaceRouter`).
  - Centralized `errorHandler` (`lib/httpError.ts`) translating domain `HttpError` and Prisma errors (`P2002`, `P2003`, `P2025`) cleanly without leaking stack traces in production.

---

## 4. Multi-Tenant Data Isolation Model

Every business entity belongs explicitly to a `Business` row via a non-null `businessId` foreign key (`onDelete: Restrict`).

1. **JWT Claims & Database Verification**:
   - Signed JWT contains `sub` (userId), `email`, `role`, `businessId`, and `tokenVersion`.
   - `requireAuth` re-fetches the user on every protected request to verify `user.tokenVersion === claims.tokenVersion`, `user.businessId === claims.businessId`, and `user.business.isActive === true`.
2. **Server-Derived Tenant Scoping**:
   - Route handlers extract `const businessId = requireBusinessId(req)` from `req.user` (never from request body, params, or query strings).
   - Every `findMany`, `findFirst`, `create`, `update`, and `delete` includes `businessId`, preventing cross-tenant ID enumeration or IDOR attacks.
3. **Database-Level Defense-in-Depth**:
   - Supabase PostgreSQL has Row Level Security (`rowsecurity = true`) enabled across all 14 `public` tables with zero permissive anonymous PostgREST policies, blocking direct Supabase Data API reads/writes outside the Express backend.

---

## 5. Concurrency & Transactional Consistency

- **POS Checkout (`POST /api/sales`)**:
  - Runs inside `prisma.$transaction`: validates optional `requestToken` idempotency, atomically decrements product stock with conditional guard `where: { id, businessId, stock: { gte: qty } }` (`P2025` raises `409 Conflict`), atomically increments `Business.nextSaleSeq` for `#SALE-xxxx`, creates `Sale` + `SaleItem` rows, and increments `Customer.ordersCount` & `Customer.totalSpent`.
- **Purchase Receiving (`POST /api/purchase-orders/:id/receive`)**:
  - Prevents receiving on `Draft` or already-`Received` orders.
  - Records a unique `[businessId, receiptToken]` row inside `prisma.$transaction`, optimistically checks `receivedQty` matches expected prior state, increments `Product.stock`, updates `Product.purchaseCost` without touching selling price, and transitions PO status to `Partially Received` or `Received`.
- **Serial Document Codes**:
  - Per-tenant integer counters (`Business.nextSaleSeq`, `nextPoSeq`, `nextOrderSeq`) incremented atomically inside transactions replace race-prone application-side `MAX + 1` scans.
