-- Additive migration:
-- 1. Sequential ODR-0001 starting counter on Business.nextOrderSeq (preserves existing historical orders)
-- 2. Database-level CHECK constraints enforcing 7-digit max (<= 9,999,999) and non-negative numeric bounds
-- 3. Centralized AppLog and AIUsageLog tables with RLS enabled

CREATE TYPE "LogLevel" AS ENUM ('INFO', 'WARN', 'ERROR');
CREATE TYPE "LogCategory" AS ENUM (
  'AUTH', 'ORDER', 'INVENTORY', 'POS', 'PURCHASE', 'CUSTOMER',
  'EMPLOYEE', 'SUPPLIER', 'SETTINGS', 'AI', 'API', 'DATABASE', 'SYSTEM'
);
CREATE TYPE "AICapability" AS ENUM ('CHAT', 'VISION', 'STRUCTURED', 'TOOL_CALL');
CREATE TYPE "AIRequestStatus" AS ENUM ('SUCCESS', 'FAILED', 'RATE_LIMITED', 'TIMEOUT', 'FALLBACK');

CREATE TABLE "AppLog" (
  "id" TEXT NOT NULL,
  "businessId" TEXT,
  "userId" TEXT,
  "category" "LogCategory" NOT NULL,
  "level" "LogLevel" NOT NULL DEFAULT 'INFO',
  "action" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "method" TEXT,
  "path" TEXT,
  "statusCode" INTEGER,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AppLog_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AIUsageLog" (
  "id" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "userId" TEXT,
  "model" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "capability" "AICapability" NOT NULL DEFAULT 'CHAT',
  "inputTokens" INTEGER,
  "outputTokens" INTEGER,
  "inputPricePerMillion" DECIMAL(12,6),
  "outputPricePerMillion" DECIMAL(12,6),
  "inputCost" DECIMAL(14,8),
  "outputCost" DECIMAL(14,8),
  "totalCost" DECIMAL(14,8),
  "status" "AIRequestStatus" NOT NULL,
  "httpStatus" INTEGER,
  "durationMs" INTEGER NOT NULL,
  "errorDetails" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AIUsageLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AppLog_businessId_createdAt_idx" ON "AppLog"("businessId", "createdAt");
CREATE INDEX "AppLog_category_idx" ON "AppLog"("category");
CREATE INDEX "AppLog_level_idx" ON "AppLog"("level");
CREATE INDEX "AppLog_createdAt_idx" ON "AppLog"("createdAt");

CREATE INDEX "AIUsageLog_businessId_createdAt_idx" ON "AIUsageLog"("businessId", "createdAt");
CREATE INDEX "AIUsageLog_requestId_idx" ON "AIUsageLog"("requestId");
CREATE INDEX "AIUsageLog_model_idx" ON "AIUsageLog"("model");
CREATE INDEX "AIUsageLog_status_idx" ON "AIUsageLog"("status");
CREATE INDEX "AIUsageLog_createdAt_idx" ON "AIUsageLog"("createdAt");

ALTER TABLE "AppLog" ADD CONSTRAINT "AppLog_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AppLog" ADD CONSTRAINT "AppLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AIUsageLog" ADD CONSTRAINT "AIUsageLog_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AIUsageLog" ADD CONSTRAINT "AIUsageLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Enable Row Level Security to match existing Supabase posture
ALTER TABLE "AppLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AIUsageLog" ENABLE ROW LEVEL SECURITY;

-- Set ODR-0001 default counter cleanly for new orders (preserving all existing records)
ALTER TABLE "Business" ALTER COLUMN "nextOrderSeq" SET DEFAULT 1;
UPDATE "Business" b
SET "nextOrderSeq" = COALESCE(
  (SELECT MAX(NULLIF(regexp_replace(o."orderCode", '^ODR-', ''), '')::integer) + 1
   FROM "Order" o
   WHERE o."businessId" = b."id" AND o."orderCode" ~ '^ODR-[0-9]+$'),
  1
);

-- Enforce strict 7-digit max (<= 9,999,999) and non-negative CHECK constraints
ALTER TABLE "Product"
  ADD CONSTRAINT "Product_price_range_chk" CHECK ("price" >= 0 AND "price" <= 9999999),
  ADD CONSTRAINT "Product_stock_range_chk" CHECK ("stock" >= 0 AND "stock" <= 9999999),
  ADD CONSTRAINT "Product_purchaseCost_range_chk" CHECK ("purchaseCost" IS NULL OR ("purchaseCost" >= 0 AND "purchaseCost" <= 9999999));

ALTER TABLE "Order"
  ADD CONSTRAINT "Order_quantity_range_chk" CHECK ("quantity" >= 1 AND "quantity" <= 9999999),
  ADD CONSTRAINT "Order_amount_range_chk" CHECK ("amount" >= 0 AND "amount" <= 9999999);

ALTER TABLE "Sale"
  ADD CONSTRAINT "Sale_subtotal_range_chk" CHECK ("subtotal" >= 0 AND "subtotal" <= 9999999),
  ADD CONSTRAINT "Sale_totalAmount_range_chk" CHECK ("totalAmount" >= 0 AND "totalAmount" <= 9999999);

ALTER TABLE "SaleItem"
  ADD CONSTRAINT "SaleItem_unitPrice_range_chk" CHECK ("unitPrice" >= 0 AND "unitPrice" <= 9999999),
  ADD CONSTRAINT "SaleItem_quantity_range_chk" CHECK ("quantity" > 0 AND "quantity" <= 9999999),
  ADD CONSTRAINT "SaleItem_lineTotal_range_chk" CHECK ("lineTotal" >= 0 AND "lineTotal" <= 9999999);

ALTER TABLE "PurchaseOrder"
  ADD CONSTRAINT "PurchaseOrder_totalCost_range_chk" CHECK ("totalCost" >= 0 AND "totalCost" <= 9999999);

ALTER TABLE "PurchaseOrderItem"
  ADD CONSTRAINT "PurchaseOrderItem_orderedQty_range_chk" CHECK ("orderedQty" > 0 AND "orderedQty" <= 9999999),
  ADD CONSTRAINT "PurchaseOrderItem_receivedQty_range_chk" CHECK ("receivedQty" >= 0 AND "receivedQty" <= 9999999),
  ADD CONSTRAINT "PurchaseOrderItem_purchasePrice_range_chk" CHECK ("purchasePrice" >= 0 AND "purchasePrice" <= 9999999),
  ADD CONSTRAINT "PurchaseOrderItem_lineTotal_range_chk" CHECK ("lineTotal" >= 0 AND "lineTotal" <= 9999999);

ALTER TABLE "Customer"
  ADD CONSTRAINT "Customer_ordersCount_range_chk" CHECK ("ordersCount" >= 0 AND "ordersCount" <= 9999999),
  ADD CONSTRAINT "Customer_totalSpent_range_chk" CHECK ("totalSpent" >= 0 AND "totalSpent" <= 9999999);
