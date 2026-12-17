# BizFlow AI — Technology Stack

Every technology listed below is verified directly against `frontend/package.json`, `backend/package.json`, and `backend/prisma/schema.prisma`.

---

## Frontend Stack (`frontend/`)

| Component | Package / Technology | Version | Purpose |
| :--- | :--- | :--- | :--- |
| UI Framework | `react` / `react-dom` | `^19.3.1` | Component-based SPA rendering |
| Language | `typescript` | `~6.0.3` | Static type safety across pages, state, and API models |
| Build Tool & Dev Server | `vite` / `@vitejs/plugin-react` | `^8.4.0` / `^6.3.0` | Fast HMR dev server, `/api` proxy, and optimized production bundling |
| Routing | `react-router-dom` | `^7.18.7` | Client-side routing, nested layouts (`Outlet`), and `AdminRoute` guards |
| Linting | `eslint` + `typescript-eslint` + React plugins | `^10.15.0` / `^8.73.0` | Code quality and hook dependency enforcement |
| Typography & Styling | Custom CSS3 + Google Fonts | — | Responsive grid/flexbox layouts using `Plus Jakarta Sans` & `Inter` |

---

## Backend Stack (`backend/`)

| Component | Package / Technology | Version | Purpose |
| :--- | :--- | :--- | :--- |
| Runtime | Node.js (ESM) | v22+ / v24 | Server runtime (`"type": "module"`) |
| Web Framework | `express` | `^5.3.0` | REST routing, JSON parsing, error middleware |
| Language & TS Runner | `typescript` / `tsx` | `^5.8.3` / `^4.19.3` | Type checking, compilation (`dist/`), and integration test runner (`tsx --test`) |
| ORM & Query Builder | `@prisma/client` / `prisma` | `^6.19.0` | Type-safe PostgreSQL client and declarative schema migrations |
| Database Driver | `pg` | `^8.23.1` | PostgreSQL connectivity support |
| Security & Auth | Node `node:crypto` | Built-in | `scryptSync` password hashing + `timingSafeEqual` + `HS256` HMAC JWT signing/verification |
| CORS & Config | `cors` / `dotenv` | `^2.8.6` / `^16.4.7` | Allowed-origin enforcement and `.env` resolution |

---

## Database & Cloud Infrastructure

| Layer | Service | Role |
| :--- | :--- | :--- |
| Relational Database | **Supabase PostgreSQL** | Managed PostgreSQL with transaction pooler (`6543`, `?pgbouncer=true`) + direct session pooler (`5432`) and default-deny RLS |
| Frontend Hosting | **Vercel** | Global CDN hosting static Vite build with SPA fallback rewrites (`frontend/vercel.json`) |
| Backend Hosting | **Render** | Managed Node.js Web Service running compiled `dist/src/server.js` |

---

## Architectural Design Choices

1. **Zero-Bloat Custom Crypto Auth**: Using Node's native `crypto.scryptSync` and `createHmac('sha256', ...)` avoids external JWT/bcrypt native binary compilation pitfalls on Windows and cloud containers while remaining cryptographically sound.
2. **Prisma Composite Tenant Constraints**: Using `@@unique([businessId, sku])` and `@@unique([businessId, orderCode])` enables multiple businesses to independently use the same SKUs and sequential invoice numbers without conflicts.
3. **Node Native Test Runner (`node:test`)**: Integration suites in `backend/tests/` run directly with `tsx --test tests/*.test.ts` with zero heavyweight test framework dependencies.
