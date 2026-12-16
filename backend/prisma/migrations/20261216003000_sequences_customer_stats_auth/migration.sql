-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'STAFF');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'STAFF',
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateSequence & default for concurrency-safe Sale IDs
CREATE SEQUENCE IF NOT EXISTS "sale_code_seq" START WITH 1001 INCREMENT BY 1;
SELECT setval(
  'sale_code_seq',
  GREATEST(
    1000,
    COALESCE(
      (SELECT MAX(NULLIF(regexp_replace("saleCode", '^#SALE-', ''), '')::bigint)
       FROM "Sale"
       WHERE "saleCode" ~ '^#SALE-[0-9]+$'),
      1000
    )
  ),
  true
);

-- CreateSequence & default for concurrency-safe PurchaseOrder IDs
CREATE SEQUENCE IF NOT EXISTS "po_code_seq" START WITH 2001 INCREMENT BY 1;
SELECT setval(
  'po_code_seq',
  GREATEST(
    2000,
    COALESCE(
      (SELECT MAX(NULLIF(regexp_replace("poCode", '^#PO-', ''), '')::bigint)
       FROM "PurchaseOrder"
       WHERE "poCode" ~ '^#PO-[0-9]+$'),
      2000
    )
  ),
  true
);

-- AlterTable: Sale (sequence default, customer link, idempotency token)
ALTER TABLE "Sale"
  ADD COLUMN "customerId" TEXT,
  ADD COLUMN "requestToken" TEXT,
  ALTER COLUMN "saleCode" SET DEFAULT ('#SALE-' || (nextval('sale_code_seq'))::text);

-- AlterTable: PurchaseOrder (sequence default)
ALTER TABLE "PurchaseOrder"
  ALTER COLUMN "poCode" SET DEFAULT ('#PO-' || (nextval('po_code_seq'))::text);

-- CreateIndex
CREATE UNIQUE INDEX "Sale_requestToken_key" ON "Sale"("requestToken");
CREATE INDEX "Sale_customerId_idx" ON "Sale"("customerId");

-- AddForeignKey
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
