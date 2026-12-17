# BizFlow AI — REST API Documentation

Base URL (Production): `https://bizflow-ai-backend-yg2x.onrender.com`  
Base URL (Local Dev): `http://localhost:4000` (or proxied via Vite `/api`)

All protected endpoints require an `Authorization: Bearer <JWT>` header and automatically scope operations by the verified user's `businessId` (`User.tokenVersion` and `Business.isActive` checked on every request).

---

## 1. Health & System

| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Returns `{ "status": "ok", "message": "BizFlow AI backend is running" }` |

---

## 2. Authentication & Team Accounts (`/api/auth`)

| Method | Path | Auth / Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/auth/status` | Public | Returns `{ setupRequired, registrationEnabled }` |
| `POST` | `/api/auth/setup` | Public (1st user only, rate-limited) | Creates first `ADMIN` user when `User` table is empty and claims `biz_legacy_default` |
| `POST` | `/api/auth/register` | Public (rate-limited) | Creates a new isolated `Business`, `BusinessSettings`, and `ADMIN` user; returns `{ token, user }` |
| `POST` | `/api/auth/login` | Public (IP & account rate-limited) | Authenticates email/password via `scryptSync` + `timingSafeEqual`; returns `{ token, user }` |
| `POST` | `/api/auth/logout` | Authenticated | Increments `user.tokenVersion` in PostgreSQL, revoking existing tokens |
| `GET` | `/api/auth/me` | Authenticated | Returns `{ user }` for current verified session |
| `GET` | `/api/auth/users` | `ADMIN` only | Lists team accounts inside caller's `businessId` (never returns `passwordHash`) |
| `POST` | `/api/auth/users` | `ADMIN` only (rate-limited) | Creates a `STAFF` or `ADMIN` team account under caller's `businessId` |
| `PATCH` | `/api/auth/users/:id/role` | `ADMIN` only (rate-limited) | Updates member role (`ADMIN`/`STAFF`), blocks self-demotion & last-admin demotion, increments `tokenVersion` |
| `POST` | `/api/auth/users/:id/reset-password` | `ADMIN` only (rate-limited) | Sets new hashed password (`>= 8` chars) and increments `tokenVersion` |
| `DELETE` | `/api/auth/users/:id` | `ADMIN` only (rate-limited) | Removes a team account (cannot delete self or last business admin) |

---

## 3. Workspace Bootstrap (`/api/bootstrap`)

| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/bootstrap` | Authenticated | Loads `products`, `sales`, `suppliers`, `purchaseOrders`, `orders`, `customers`, `employees` (`ADMIN` only), and `settings` for caller's `businessId` |

---

## 4. Inventory (`/api/products`)

| Method | Path | Auth / Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/products` | Authenticated | Lists business products ordered by `createdAt DESC` |
| `POST` | `/api/products` | Authenticated | Creates product (`[businessId, sku]` unique; supports custom categories; enforces `kg` for Rice) |
| `PUT` | `/api/products/:id` | Authenticated | Updates product belonging to caller's `businessId` |
| `DELETE` | `/api/products/:id` | `ADMIN` only | Deletes product belonging to caller's `businessId` |

---

## 5. POS Sales (`/api/sales`)

| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/sales` | Authenticated | Lists completed POS sales with itemized `SaleItem[]` |
| `POST` | `/api/sales` | Authenticated | Atomically validates stock (`409` on insufficient stock), checks `requestToken` idempotency, decrements `Product.stock`, increments `Business.nextSaleSeq` (`#SALE-xxxx`), creates `Sale` + `SaleItem[]`, and increments `Customer.ordersCount` & `Customer.totalSpent`. Payment statuses: `Recorded (Cash)` or `Recorded (Unverified — No Gateway)` for `UPI`/`Card`. |

---

## 6. Suppliers & Purchase Orders (`/api/suppliers`, `/api/purchase-orders`)

| Method | Path | Auth / Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/suppliers` | Authenticated | Lists suppliers for caller's `businessId` |
| `POST` | `/api/suppliers` | Authenticated | Creates supplier (`name`, `phone`, `email`, `address` required) |
| `PUT` | `/api/suppliers/:id` | Authenticated | Updates supplier scoped by `businessId` |
| `DELETE` | `/api/suppliers/:id` | `ADMIN` only | Deletes supplier scoped by `businessId` |
| `GET` | `/api/purchase-orders` | Authenticated | Lists POs with items and `PurchaseReceipt` tokens |
| `POST` | `/api/purchase-orders` | Authenticated | Creates `Draft` or `Ordered` PO (`#PO-xxxx`, zero stock mutation) |
| `PATCH` | `/api/purchase-orders/:id/order` | Authenticated | Transitions `Draft` → `Ordered` |
| `PATCH` | `/api/purchase-orders/:id/payment-status` | Authenticated | Updates `Unpaid`, `Partial`, or `Paid (Recorded Locally)` |
| `POST` | `/api/purchase-orders/:id/receive` | Authenticated | Receives partial or full goods atomically with `receiptToken` deduplication; increments `Product.stock` and updates `purchaseCost` without overwriting selling price |
| `DELETE` | `/api/purchase-orders/:id` | `ADMIN` only | Deletes `Draft` purchase order |

---

## 7. Orders, Customers, Employees & Settings (`/api`)

| Method | Path | Auth / Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` / `POST` | `/api/orders` | Authenticated | Lists or creates customer orders (`#ORD-xxxx`) |
| `PATCH` | `/api/orders/:id/status` | Authenticated | Updates order status (`Completed`, `Pending`, `Processing`) |
| `DELETE` | `/api/orders/:id` | `ADMIN` only | Deletes order scoped by `businessId` |
| `GET` / `POST` | `/api/customers` | Authenticated | Lists or creates customers (`[businessId, email]` unique) |
| `PUT` | `/api/customers/:id` | Authenticated | Updates customer details & stats |
| `DELETE` | `/api/customers/:id` | `ADMIN` only | Deletes customer scoped by `businessId` |
| `GET` / `POST` / `PUT` / `DELETE` | `/api/employees` | `ADMIN` only | Full CRUD for employee records inside caller's `businessId` |
| `GET` / `PUT` | `/api/settings` | `ADMIN` only | Reads/updates `BusinessSettings` and syncs `Business.name` |
| `POST` | `/api/settings/reset` | `ADMIN` only | Disabled (`403`) in production unless `ALLOW_DEMO_RESET=true` outside production |

---

## 8. Standard HTTP Status Codes

- `200 OK` / `201 Created` / `204 No Content` — Successful operations
- `400 Bad Request` — Validation failure (empty fields, invalid unit/quantity, password `< 8` chars)
- `401 Unauthorized` — Missing, invalid, expired, or revoked Bearer JWT (`tokenVersion` mismatch)
- `403 Forbidden` — `STAFF` attempting an `ADMIN`-only endpoint, inactive business, or blocked setup/reset
- `404 Not Found` — Record missing or belongs to another `businessId`
- `409 Conflict` — Duplicate SKU/email, insufficient stock during checkout, or duplicate checkout/receipt submission
- `429 Too Many Requests` — Rate limit triggered on auth/team-admin endpoints (`Retry-After` header set)
