-- Phase 1 Multi-Tenant Schema Migration (Expand -> Backfill -> Contract)
-- Preserves all existing business records under legacy Business 'biz_legacy_default'.

-- 1. Create Business table
CREATE TABLE "Business" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "nextSaleSeq" INTEGER NOT NULL DEFAULT 1001,
    "nextPoSeq" INTEGER NOT NULL DEFAULT 2001,
    "nextOrderSeq" INTEGER NOT NULL DEFAULT 1024,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Business_pkey" PRIMARY KEY ("id")
);

-- 2. Seed single legacy Business from existing BusinessSettings & max sequence values
INSERT INTO "Business" ("id", "name", "isActive", "nextSaleSeq", "nextPoSeq", "nextOrderSeq", "createdAt", "updatedAt")
VALUES (
    'biz_legacy_default',
    COALESCE((SELECT "businessName" FROM "BusinessSettings" WHERE "id" = 1 LIMIT 1), 'BizFlow Retail Pvt. Ltd.'),
    true,
    GREATEST(
        1001,
        COALESCE(
            (SELECT MAX(NULLIF(regexp_replace("saleCode", '^#SALE-', ''), '')::integer) + 1
             FROM "Sale"
             WHERE "saleCode" ~ '^#SALE-[0-9]+$'),
            1001
        )
    ),
    GREATEST(
        2001,
        COALESCE(
            (SELECT MAX(NULLIF(regexp_replace("poCode", '^#PO-', ''), '')::integer) + 1
             FROM "PurchaseOrder"
             WHERE "poCode" ~ '^#PO-[0-9]+$'),
            2001
        )
    ),
    GREATEST(
        1024,
        COALESCE(
            (SELECT MAX(NULLIF(regexp_replace("orderCode", '^#ORD-', ''), '')::integer) + 1
             FROM "Order"
             WHERE "orderCode" ~ '^#ORD-[0-9]+$'),
            1024
        )
    ),
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
);

-- 3. Expand: Add nullable businessId & User.tokenVersion
ALTER TABLE "Product" ADD COLUMN "businessId" TEXT;
ALTER TABLE "Sale" ADD COLUMN "businessId" TEXT;
ALTER TABLE "SaleItem" ADD COLUMN "businessId" TEXT;
ALTER TABLE "Supplier" ADD COLUMN "businessId" TEXT;
ALTER TABLE "PurchaseOrder" ADD COLUMN "businessId" TEXT;
ALTER TABLE "PurchaseOrderItem" ADD COLUMN "businessId" TEXT;
ALTER TABLE "PurchaseReceipt" ADD COLUMN "businessId" TEXT;
ALTER TABLE "Order" ADD COLUMN "businessId" TEXT;
ALTER TABLE "Customer" ADD COLUMN "businessId" TEXT;
ALTER TABLE "Employee" ADD COLUMN "businessId" TEXT;
ALTER TABLE "BusinessSettings" ADD COLUMN "businessId" TEXT;
ALTER TABLE "User" ADD COLUMN "businessId" TEXT, ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 0;

-- 4. Backfill all existing records to 'biz_legacy_default'
UPDATE "Product" SET "businessId" = 'biz_legacy_default' WHERE "businessId" IS NULL;
UPDATE "Sale" SET "businessId" = 'biz_legacy_default' WHERE "businessId" IS NULL;
UPDATE "SaleItem" SET "businessId" = 'biz_legacy_default' WHERE "businessId" IS NULL;
UPDATE "Supplier" SET "businessId" = 'biz_legacy_default' WHERE "businessId" IS NULL;
UPDATE "PurchaseOrder" SET "businessId" = 'biz_legacy_default' WHERE "businessId" IS NULL;
UPDATE "PurchaseOrderItem" SET "businessId" = 'biz_legacy_default' WHERE "businessId" IS NULL;
UPDATE "PurchaseReceipt" SET "businessId" = 'biz_legacy_default' WHERE "businessId" IS NULL;
UPDATE "Order" SET "businessId" = 'biz_legacy_default' WHERE "businessId" IS NULL;
UPDATE "Customer" SET "businessId" = 'biz_legacy_default' WHERE "businessId" IS NULL;
UPDATE "Employee" SET "businessId" = 'biz_legacy_default' WHERE "businessId" IS NULL;
UPDATE "BusinessSettings" SET "businessId" = 'biz_legacy_default' WHERE "businessId" IS NULL;
UPDATE "User" SET "businessId" = 'biz_legacy_default' WHERE "businessId" IS NULL;

-- 5. Contract: Enforce NOT NULL and autoincrement sequence on BusinessSettings.id
ALTER TABLE "Product" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Sale" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "SaleItem" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Supplier" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "PurchaseOrder" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "PurchaseOrderItem" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "PurchaseReceipt" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Order" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Customer" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Employee" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "BusinessSettings" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "User" ALTER COLUMN "businessId" SET NOT NULL;

CREATE SEQUENCE IF NOT EXISTS "BusinessSettings_id_seq";
SELECT setval('"BusinessSettings_id_seq"', GREATEST(1, COALESCE((SELECT MAX("id") FROM "BusinessSettings"), 1)), true);
ALTER TABLE "BusinessSettings" ALTER COLUMN "id" SET DEFAULT nextval('"BusinessSettings_id_seq"');
ALTER SEQUENCE "BusinessSettings_id_seq" OWNED BY "BusinessSettings"."id";

-- 6. Drop old global unique constraints
DROP INDEX IF EXISTS "Product_sku_key";
DROP INDEX IF EXISTS "Sale_saleCode_key";
DROP INDEX IF EXISTS "Sale_requestToken_key";
DROP INDEX IF EXISTS "PurchaseOrder_poCode_key";
DROP INDEX IF EXISTS "PurchaseReceipt_receiptToken_key";
DROP INDEX IF EXISTS "Order_orderCode_key";
DROP INDEX IF EXISTS "Customer_email_key";
DROP INDEX IF EXISTS "Employee_email_key";

-- 7. Create business-scoped composite unique indexes and businessId lookup indexes
CREATE UNIQUE INDEX "Product_businessId_sku_key" ON "Product"("businessId", "sku");
CREATE INDEX "Product_businessId_idx" ON "Product"("businessId");

CREATE UNIQUE INDEX "Sale_businessId_saleCode_key" ON "Sale"("businessId", "saleCode");
CREATE UNIQUE INDEX "Sale_businessId_requestToken_key" ON "Sale"("businessId", "requestToken");
CREATE INDEX "Sale_businessId_idx" ON "Sale"("businessId");

CREATE INDEX "SaleItem_businessId_idx" ON "SaleItem"("businessId");
CREATE INDEX "Supplier_businessId_idx" ON "Supplier"("businessId");

CREATE UNIQUE INDEX "PurchaseOrder_businessId_poCode_key" ON "PurchaseOrder"("businessId", "poCode");
CREATE INDEX "PurchaseOrder_businessId_idx" ON "PurchaseOrder"("businessId");

CREATE INDEX "PurchaseOrderItem_businessId_idx" ON "PurchaseOrderItem"("businessId");

CREATE UNIQUE INDEX "PurchaseReceipt_businessId_receiptToken_key" ON "PurchaseReceipt"("businessId", "receiptToken");
CREATE INDEX "PurchaseReceipt_businessId_idx" ON "PurchaseReceipt"("businessId");

CREATE UNIQUE INDEX "Order_businessId_orderCode_key" ON "Order"("businessId", "orderCode");
CREATE INDEX "Order_businessId_idx" ON "Order"("businessId");

CREATE UNIQUE INDEX "Customer_businessId_email_key" ON "Customer"("businessId", "email");
CREATE INDEX "Customer_businessId_idx" ON "Customer"("businessId");

CREATE UNIQUE INDEX "Employee_businessId_email_key" ON "Employee"("businessId", "email");
CREATE INDEX "Employee_businessId_idx" ON "Employee"("businessId");

CREATE UNIQUE INDEX "BusinessSettings_businessId_key" ON "BusinessSettings"("businessId");
CREATE INDEX "User_businessId_idx" ON "User"("businessId");

-- 8. Add foreign key constraints to Business
ALTER TABLE "Product" ADD CONSTRAINT "Product_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SaleItem" ADD CONSTRAINT "SaleItem_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Supplier" ADD CONSTRAINT "Supplier_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PurchaseOrderItem" ADD CONSTRAINT "PurchaseOrderItem_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PurchaseReceipt" ADD CONSTRAINT "PurchaseReceipt_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Order" ADD CONSTRAINT "Order_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BusinessSettings" ADD CONSTRAINT "BusinessSettings_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "User" ADD CONSTRAINT "User_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
