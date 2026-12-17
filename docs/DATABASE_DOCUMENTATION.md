# BizFlow AI — Database Documentation

BizFlow AI uses **Supabase PostgreSQL** managed declaratively with **Prisma ORM** (`backend/prisma/schema.prisma`).

---

## 1. Entity-Relationship Overview

`Business` is the root tenant entity. Every operational table references `Business.id` via `businessId` (`onDelete: Restrict`) to prevent accidental cascading tenant wipes.

```text
Business (id, name, isActive, nextSaleSeq, nextPoSeq, nextOrderSeq)
 ├──< User (id, businessId, email [global unique], role, passwordHash, tokenVersion)
 ├─── BusinessSettings (id, businessId [unique], lowStockThreshold, plan, ...)
 ├──< Product (id, businessId, name, sku [unique w/ businessId], category, unit, price, purchaseCost, stock)
 ├──< Customer (id, businessId, name, email [unique w/ businessId], segment, ordersCount, totalSpent)
 │     └──< Sale (id, businessId, saleCode [unique w/ businessId], customerId?, requestToken?, totalAmount, paymentMethod)
 │           └──< SaleItem (id, businessId, saleId, productId, unit, unitPrice, quantity, lineTotal)
 ├──< Supplier (id, businessId, name, phone, email, address)
 │     └──< PurchaseOrder (id, businessId, poCode [unique w/ businessId], supplierId, status, paymentStatus, totalCost)
 │           ├──< PurchaseOrderItem (id, businessId, purchaseOrderId, productId [unique w/ PO], orderedQty, receivedQty)
 │           └──< PurchaseReceipt (id, businessId, purchaseOrderId, receiptToken [unique w/ businessId])
 ├──< Order (id, businessId, orderCode [unique w/ businessId], customer, product, quantity, amount, status)
 └──< Employee (id, businessId, name, role, department, email [unique w/ businessId], status)
```

---

## 2. Enums

| Enum | Values | Notes |
| :--- | :--- | :--- |
| `ProductUnit` | `piece`, `kg`, `litre` | Determines integer vs decimal quantity rules |
| `OrderStatus` | `Completed`, `Pending`, `Processing` | Standard order lifecycle |
| `CustomerSegment` | `VIP`, `Returning`, `New` | Customer CRM classification |
| `EmployeeStatus` | `Active`, `OnLeave` (`@map("On Leave")`) | Team roster status |
| `PlanTier` | `Starter`, `GrowthPro` (`@map("Growth Pro")`), `Enterprise` | Workspace tier display |
| `PaymentMethod` | `Cash`, `UPI`, `Card` | POS payment method |
| `PurchaseOrderStatus` | `Draft`, `Ordered`, `PartiallyReceived`, `Received` | Purchase restocking workflow |
| `PurchasePaymentStatus` | `Unpaid`, `Partial`, `PaidRecordedLocally` | Manual/local payment recording |
| `UserRole` | `ADMIN`, `STAFF` | Authentication & authorization RBAC |

---

## 3. Models & Key Constraints

| Model | Primary Key | Key Business-Scoped Unique Constraints | Key Indexes |
| :--- | :--- | :--- | :--- |
| `Business` | `cuid()` | — | PK `id` |
| `User` | `cuid()` | Global `email` (`@@unique`) | `businessId` |
| `BusinessSettings` | `autoincrement()` | `businessId` (`@unique`) | `businessId` |
| `Product` | `cuid()` | `[businessId, sku]` | `businessId`, `category`, `stock` |
| `Sale` | `cuid()` | `[businessId, saleCode]`, `[businessId, requestToken]` | `businessId`, `soldAt`, `customerId` |
| `SaleItem` | `cuid()` | — | `businessId`, `saleId`, `productId` |
| `Supplier` | `cuid()` | — | `businessId` |
| `PurchaseOrder` | `cuid()` | `[businessId, poCode]` | `businessId`, `supplierId`, `status` |
| `PurchaseOrderItem` | `cuid()` | `[purchaseOrderId, productId]` | `businessId`, `productId` |
| `PurchaseReceipt` | `cuid()` | `[businessId, receiptToken]` | `businessId`, `purchaseOrderId` |
| `Order` | `cuid()` | `[businessId, orderCode]` | `businessId` |
| `Customer` | `cuid()` | `[businessId, email]` | `businessId` |
| `Employee` | `cuid()` | `[businessId, email]` | `businessId` |

---

## 4. Applied Migrations (`backend/prisma/migrations/`)

1. **`20261215095151_init`**: Creates initial retail schema tables (`Product`, `Sale`, `SaleItem`, `Supplier`, `PurchaseOrder`, `PurchaseOrderItem`, `PurchaseReceipt`, `Order`, `Customer`, `Employee`, `BusinessSettings`) and enums.
2. **`20261216003000_sequences_customer_stats_auth`**: Adds `User` table and `UserRole`, creates database sequences `sale_code_seq` & `po_code_seq`, and adds `Sale.customerId` and `Sale.requestToken` for idempotent checkouts.
3. **`20261216223500_multi_tenant_business_scoping`**: Safe zero-data-loss **Expand → Backfill → Contract** migration:
   - Creates `Business` table and seeds `'biz_legacy_default'` with max existing sequence numbers.
   - Adds `businessId` across all operational tables + `User.tokenVersion`.
   - Backfills all pre-existing rows to `'biz_legacy_default'`, enforces `NOT NULL`, converts global unique indexes into `[businessId, ...]` composite unique indexes, and adds `Business` foreign keys.

---

## 5. Supabase Row Level Security (RLS)

All 14 `public` tables in Supabase (`Business`, `BusinessSettings`, `Customer`, `Employee`, `Order`, `Product`, `PurchaseOrder`, `PurchaseOrderItem`, `PurchaseReceipt`, `Sale`, `SaleItem`, `Supplier`, `User`, `_prisma_migrations`) have **`rowsecurity = true`** enabled with **zero permissive public PostgREST policies**, ensuring direct anonymous Data API access is denied while the Express backend communicates exclusively via the database pooler.
