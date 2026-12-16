import type {
  BusinessSettings,
  Customer,
  Employee,
  Order,
  PlanTier,
  Product,
  PurchaseOrder,
  PurchaseOrderItem,
  PurchaseOrderStatus,
  PurchasePaymentStatus,
  PurchaseReceipt,
  Sale,
  SaleItem,
  Supplier,
} from '@prisma/client'
import { EmployeeStatus } from '@prisma/client'

export type PurchaseOrderWithRelations = PurchaseOrder & {
  items: PurchaseOrderItem[]
  receipts: PurchaseReceipt[]
}

export type SaleWithItems = Sale & {
  items: SaleItem[]
}

export function roundQty(value: number): number {
  return Math.round(value * 1000) / 1000
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100
}

export function serializeProduct(p: Product) {
  return {
    id: p.id,
    name: p.name,
    sku: p.sku,
    category: p.category,
    price: Number(p.price),
    ...(p.purchaseCost !== null ? { purchaseCost: Number(p.purchaseCost) } : {}),
    unit: p.unit,
    stock: Number(p.stock),
  }
}

export function serializeSale(sale: SaleWithItems) {
  return {
    id: sale.saleCode,
    dbId: sale.id,
    date: sale.soldAt.toISOString().slice(0, 10),
    createdAt: sale.soldAt.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    }),
    items: sale.items.map((item) => ({
      productId: item.productId,
      name: item.productName,
      sku: item.sku,
      unit: item.unit,
      unitPrice: Number(item.unitPrice),
      quantity: Number(item.quantity),
      lineTotal: Number(item.lineTotal),
    })),
    subtotal: Number(sale.subtotal),
    totalAmount: Number(sale.totalAmount),
    paymentMethod: sale.paymentMethod,
    paymentStatus: sale.paymentStatus,
    ...(sale.paymentReference ? { paymentReference: sale.paymentReference } : {}),
    ...(sale.customerId ? { customerId: sale.customerId } : {}),
    ...(sale.customerName ? { customerName: sale.customerName } : {}),
  }
}

export function serializeSupplier(s: Supplier) {
  return {
    id: s.id,
    name: s.name,
    phone: s.phone,
    email: s.email,
    address: s.address,
  }
}

const PO_STATUS_LABEL: Record<PurchaseOrderStatus, string> = {
  Draft: 'Draft',
  Ordered: 'Ordered',
  PartiallyReceived: 'Partially Received',
  Received: 'Received',
}

const PO_PAYMENT_LABEL: Record<PurchasePaymentStatus, string> = {
  Unpaid: 'Unpaid',
  Partial: 'Partial',
  PaidRecordedLocally: 'Paid (Recorded Locally)',
}

export function serializePurchaseOrder(po: PurchaseOrderWithRelations) {
  return {
    id: po.poCode,
    dbId: po.id,
    date: po.orderDate.toISOString().slice(0, 10),
    supplierId: po.supplierId,
    supplierName: po.supplierName,
    ...(po.supplierPhone ? { supplierPhone: po.supplierPhone } : {}),
    ...(po.supplierEmail ? { supplierEmail: po.supplierEmail } : {}),
    ...(po.supplierAddress ? { supplierAddress: po.supplierAddress } : {}),
    items: po.items.map((item) => ({
      productId: item.productId,
      productName: item.productName,
      sku: item.sku,
      unit: item.unit,
      orderedQty: Number(item.orderedQty),
      receivedQty: Number(item.receivedQty),
      purchasePrice: Number(item.purchasePrice),
      lineTotal: Number(item.lineTotal),
    })),
    totalCost: Number(po.totalCost),
    status: PO_STATUS_LABEL[po.status],
    paymentStatus: PO_PAYMENT_LABEL[po.paymentStatus],
    ...(po.notes ? { notes: po.notes } : {}),
    receivedReceipts: po.receipts.map((r) => r.receiptToken),
  }
}

export function serializeOrder(o: Order) {
  return {
    id: o.orderCode,
    dbId: o.id,
    customer: o.customer,
    product: o.product,
    quantity: o.quantity,
    amount: Number(o.amount),
    status: o.status,
    date: o.orderDate,
  }
}

export function serializeCustomer(c: Customer) {
  return {
    id: c.id,
    name: c.name,
    email: c.email,
    phone: c.phone,
    segment: c.segment,
    ordersCount: c.ordersCount,
    totalSpent: Number(c.totalSpent),
  }
}

export function serializeEmployee(e: Employee) {
  return {
    id: e.id,
    name: e.name,
    role: e.role,
    department: e.department,
    email: e.email,
    status: e.status === EmployeeStatus.OnLeave ? 'On Leave' : 'Active',
  }
}

const PLAN_LABEL: Record<PlanTier, string> = {
  Starter: 'Starter',
  GrowthPro: 'Growth Pro',
  Enterprise: 'Enterprise',
}

export function serializeSettings(s: BusinessSettings, includeAdminDetails = true) {
  return {
    businessName: s.businessName,
    adminName: includeAdminDetails ? s.adminName : '',
    adminRole: includeAdminDetails ? s.adminRole : '',
    adminEmail: includeAdminDetails ? s.adminEmail : '',
    lowStockThreshold: s.lowStockThreshold,
    lowStockAlertsEnabled: s.lowStockAlertsEnabled,
    emailDigestEnabled: s.emailDigestEnabled,
    plan: includeAdminDetails ? PLAN_LABEL[s.plan] : 'Starter',
  }
}
