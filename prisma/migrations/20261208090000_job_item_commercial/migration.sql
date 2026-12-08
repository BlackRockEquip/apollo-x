-- 2026-12-08: each inside job (JobItem) can have its own quote, sales order, invoice, payment, purchase order and transport values.
-- All columns are optional; empty means "follows the job" (Job.*), so no data changes.
ALTER TABLE "JobItem" ADD COLUMN "quoteNumber" TEXT,
ADD COLUMN "quoteDate" TIMESTAMP(3),
ADD COLUMN "salesOrderNumber" TEXT,
ADD COLUMN "salesOrderDate" TIMESTAMP(3),
ADD COLUMN "invoiceNumber" TEXT,
ADD COLUMN "invoiceDate" TIMESTAMP(3),
ADD COLUMN "paymentDateReceived" TIMESTAMP(3),
ADD COLUMN "paymentNotApplicable" BOOLEAN,
ADD COLUMN "purchaseOrderNumber" TEXT,
ADD COLUMN "purchaseOrderDate" TIMESTAMP(3),
ADD COLUMN "purchaseOrderStatus" "PurchaseOrderStatus",
ADD COLUMN "deliveryDate" TIMESTAMP(3),
ADD COLUMN "deliveryType" "DeliveryType",
ADD COLUMN "receivingTransport" "DeliveryType";
