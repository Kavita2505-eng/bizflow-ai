<p align="center">
  <img src="brand-assets/logos/bizflow-ai-logo-light.svg" alt="BizFlow AI Logo" width="320" />
</p>

<h1 align="center">BizFlow AI</h1>

<p align="center">
  <strong>Multi-Tenant Retail & Wholesale Operations SaaS Platform</strong><br/>
  Inventory Management · POS Billing · Purchase & Restocking · Customers · Analytics · Role-Based Access Control
</p>

<p align="center">
  <a href="https://bizflow-ai-mu.vercel.app">Live Web App (Vercel)</a> ·
  <a href="https://bizflow-ai-backend-yg2x.onrender.com/api/health">Backend Health API (Render)</a> ·
  <a href="https://github.com/Kavita2505-eng/bizflow-ai">GitHub Repository</a>
</p>

---

## Introduction

**BizFlow AI** is a full-stack multi-tenant SaaS application built for small businesses, retailers, and wholesalers to manage daily store operations from a single workspace. Each registered business gets an isolated tenant workspace backed by **Supabase PostgreSQL** and **Prisma ORM**, with role-based permissions (`ADMIN` and `STAFF`), atomic stock transactions, sequential document codes, and business analytics.

---

## Main Features

- **Multi-Tenant Authentication & RBAC**
  - Self-service business registration (`POST /api/auth/register`) creating an isolated `Business`, `BusinessSettings`, and `ADMIN` user.
  - First-admin bootstrap (`POST /api/auth/setup`) when initializing a fresh legacy environment.
  - `crypto.scryptSync` salted password hashing + HMAC-SHA256 JWT (`HS256`) with `tokenVersion`-based session revocation.
  - Strict `ADMIN` vs `STAFF` access control (only `ADMIN` can manage team accounts, employees, business settings, and destructive deletes).
  - Sliding-window rate limiting on setup, registration, login, and team-admin endpoints.
- **Inventory Management**
  - Full product CRUD with SKU uniqueness per business (`[businessId, sku]`), built-in & custom product categories, and unit support (`piece`, `kg`, `litre`).
  - Automatic weight-unit handling (`kg` enforcement for Rice) and low-stock filtering.
- **POS Billing & Sales History**
  - Live product search, cart management, and automatic subtotal calculation.
  - Atomic PostgreSQL stock deduction (`stock >= requestedQty`) preventing overselling during concurrent checkouts.
  - Idempotent checkout (`[businessId, requestToken]`) and automatic `Customer` order count / lifetime spend updates inside the same Prisma transaction.
  - Honest payment status tracking distinguishing `Cash` from manually recorded unverified `UPI` / `Card` entries.
- **Purchase Orders & Suppliers**
  - Supplier directory CRUD and multi-line Purchase Orders (`Draft`, `Ordered`, `Partially Received`, `Received`).
  - Inventory increases only upon goods receipt (`POST /api/purchase-orders/:id/receive`), protected by `receiptToken` deduplication, updating product `purchaseCost` without overwriting selling price.
  - Low-stock reorder suggestions adjusted for open incoming POs and printable purchase receipts.
- **Orders, Customers, Employees & Reports**
  - Customer segments (`VIP`, `Returning`, `New`), customer orders workflow, staff directory, and timeframe reports (`7d` / `30d` / `90d`) with CSV export.
  - Rule-based **AI Assistant** providing live workspace insights from PostgreSQL inventory, sales, and customer metrics.

---

## Application Screenshots

| Sign In & Workspace Registration | Executive Dashboard |
| :---: | :---: |
| ![Login Screen](docs/screenshots/01-login-auth.png) | ![Dashboard](docs/screenshots/02-dashboard.png) |

| Inventory Management | POS Billing Terminal |
| :---: | :---: |
| ![Inventory Management](docs/screenshots/03-inventory.png) | ![POS Billing](docs/screenshots/07-pos-billing.png) |

| Purchase & Restocking | Reports & Analytics |
| :---: | :---: |
| ![Purchase Orders](docs/screenshots/04-purchases.png) | ![Reports and Analytics](docs/screenshots/05-reports.png) |

| Settings & Team Accounts |
| :---: |
| ![Settings and Team Accounts](docs/screenshots/06-settings.png) |

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8, React Router 7, CSS3 (`Plus Jakarta Sans` & `Inter`) |
| **Backend** | Node.js, Express 5, TypeScript, CORS, `dotenv`, built-in `node:crypto` & `node:test` |
| **Database & ORM** | Supabase PostgreSQL, Prisma ORM (`@prisma/client` 6.19) with SQL migrations |
| **Hosting** | Vercel (Frontend SPA) · Render (Node/Express API) · Supabase (Managed PostgreSQL) |

---

## Architecture Overview

```text
┌───────────────────────────┐      HTTPS + Bearer JWT       ┌────────────────────────────────────┐
│   React 19 + Vite SPA     │ ────────────────────────────▶ │   Express 5 REST API (TypeScript)  │
│   (Vercel · Browser UI)   │ ◀──────────────────────────── │   (Render · Auth + RBAC + Routes)  │
└───────────────────────────┘          JSON Responses       └──────────────────┬─────────────────┘
                                                                               │ Prisma ORM
                                                                               │ (businessId-scoped)
                                                                               ▼
                                                            ┌────────────────────────────────────┐
                                                            │     Supabase PostgreSQL DB         │
                                                            │  14 Tables · RLS Enabled · Pooler  │
                                                            └────────────────────────────────────┘
```

1. **Frontend (`frontend/`)**: Single `BizFlowProvider` loads workspace data via `/api/bootstrap` after verifying JWT validity through `/api/auth/me` and enforces client-side `AdminRoute` guards.
2. **Backend (`backend/`)**: `requireAuth` validates the `HS256` JWT, verifies `user.tokenVersion` and `business.isActive` against PostgreSQL, and attaches `req.user` (`businessId`, `role`). All queries filter explicitly by the verified `req.user.businessId` — never trusting client-supplied tenant IDs.
3. **Database (`backend/prisma/`)**: Normalized relational schema across 14 PostgreSQL tables (`Business`, `User`, `BusinessSettings`, `Product`, `Sale`, `SaleItem`, `Supplier`, `PurchaseOrder`, `PurchaseOrderItem`, `PurchaseReceipt`, `Order`, `Customer`, `Employee`, `_prisma_migrations`) with Supabase RLS enabled across all `public` tables.

---

## Documentation Index

- [**Project Architecture**](docs/PROJECT_ARCHITECTURE.md) — System topology, request lifecycle, multi-tenancy, and concurrency design
- [**Technology Stack**](docs/TECH_STACK.md) — Exact versions, scripts, and architectural trade-offs
- [**Database Documentation**](docs/DATABASE_DOCUMENTATION.md) — Prisma schema, ERD relationships, composite unique keys, and migrations
- [**API Documentation**](docs/API_DOCUMENTATION.md) — Complete REST endpoint catalog, auth headers, and status codes
- [**Local Setup Guide**](docs/SETUP_GUIDE.md) — Step-by-step environment configuration, migrations, and local launch
- [**Brand Assets Guide**](brand-assets/README.md) — Approved Concept 2 SVG/PNG logos, favicons, app icons, and hex palette

---

## Quick Installation

```bash
# 1. Clone repository
git clone https://github.com/Kavita2505-eng/bizflow-ai.git
cd bizflow-ai

# 2. Install & configure backend
cd backend
npm install
cp .env.example .env   # Add DATABASE_URL, DIRECT_URL, and 32+ char JWT_SECRET
npx prisma generate
npx prisma migrate deploy
npm run dev

# 3. Install & configure frontend (new terminal)
cd ../frontend
npm install
cp .env.example .env.local
npm run dev
```

See [docs/SETUP_GUIDE.md](docs/SETUP_GUIDE.md) for full details and troubleshooting.

---

## Links & Limitations

- **Live Frontend:** [https://bizflow-ai-mu.vercel.app](https://bizflow-ai-mu.vercel.app)
- **Live Backend Health:** [https://bizflow-ai-backend-yg2x.onrender.com/api/health](https://bizflow-ai-backend-yg2x.onrender.com/api/health)
- **GitHub Repository:** [https://github.com/Kavita2505-eng/bizflow-ai](https://github.com/Kavita2505-eng/bizflow-ai)
- **Current Scope Notes:** No external UPI/Card payment gateway, external LLM API, or automated supplier email/SMS gateway is connected; digital POS/purchase payments are transparently marked as locally recorded and unverified.

---

## Author

**Kavita Kumari** · B.Tech Computer Science & Engineering
