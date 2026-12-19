export type AuthRole = 'ADMIN' | 'STAFF'

export interface AuthUser {
  id: string
  email: string
  name: string
  role: AuthRole
  businessId: string
  businessName: string
}

export type OrderStatus = 'Completed' | 'Pending' | 'Processing'

export type ProductUnit = 'piece' | 'kg' | 'litre'

export interface Product {
  id: string
  name: string
  sku: string
  category: string
  price: number
  purchaseCost?: number
  unit?: ProductUnit
  stock: number
}

export interface Order {
  id: string
  customer: string
  product: string
  quantity: number
  amount: number
  status: OrderStatus
  date: string
}

export type CustomerSegment = 'VIP' | 'Returning' | 'New'

export interface Customer {
  id: string
  name: string
  email: string
  phone: string
  segment: CustomerSegment
  ordersCount: number
  totalSpent: number
}

export type EmployeeStatus = 'Active' | 'On Leave'

export interface Employee {
  id: string
  name: string
  role: string
  department: string
  email: string
  status: EmployeeStatus
}

export type PlanTier = 'Starter' | 'Growth Pro' | 'Enterprise'

export interface BusinessSettings {
  businessName: string
  adminName: string
  adminRole: string
  adminEmail: string
  lowStockThreshold: number
  lowStockAlertsEnabled: boolean
  emailDigestEnabled: boolean
  plan: PlanTier
}

export interface ChatMessage {
  id: string
  sender: 'assistant' | 'user'
  text: string
  timestamp: string
  model?: string
  provider?: 'openrouter' | 'local-fallback'
}

export type PaymentMethod = 'Cash' | 'UPI' | 'Card'

export type PaymentVerificationStatus =
  | 'Recorded (Cash)'
  | 'Recorded (Unverified — No Gateway)'

export interface SaleItem {
  productId: string
  name: string
  sku: string
  unit?: ProductUnit
  unitPrice: number
  quantity: number
  lineTotal: number
}

export interface Sale {
  id: string
  date: string
  createdAt: string
  items: SaleItem[]
  subtotal: number
  totalAmount: number
  paymentMethod: PaymentMethod
  paymentStatus: PaymentVerificationStatus
  paymentReference?: string
  customerId?: string
  customerName?: string
}

export interface CompleteSaleInput {
  items: Array<{ productId: string; quantity: number }>
  paymentMethod: PaymentMethod
  paymentReference?: string
  customerId?: string
  customerName?: string
  requestToken?: string
}

export type CompleteSaleResult =
  | { ok: true; sale: Sale }
  | { ok: false; error: string }

export interface Supplier {
  id: string
  name: string
  phone: string
  email: string
  address: string
}

export type PurchaseOrderStatus =
  | 'Draft'
  | 'Ordered'
  | 'Partially Received'
  | 'Received'

export type PurchasePaymentStatus =
  | 'Unpaid'
  | 'Partial'
  | 'Paid (Recorded Locally)'

export interface PurchaseOrderItem {
  productId: string
  productName: string
  sku: string
  unit: ProductUnit
  orderedQty: number
  receivedQty: number
  purchasePrice: number
  lineTotal: number
}

export interface PurchaseOrder {
  id: string
  date: string
  supplierId: string
  supplierName: string
  supplierPhone?: string
  supplierEmail?: string
  supplierAddress?: string
  items: PurchaseOrderItem[]
  totalCost: number
  status: PurchaseOrderStatus
  paymentStatus: PurchasePaymentStatus
  notes?: string
  receivedReceipts: string[]
}

export interface CreatePurchaseOrderInput {
  supplierId: string
  status: 'Draft' | 'Ordered'
  paymentStatus: PurchasePaymentStatus
  notes?: string
  items: Array<{
    productId: string
    unit: ProductUnit
    orderedQty: number
    purchasePrice: number
  }>
}

export type CreatePurchaseOrderResult =
  | { ok: true; purchaseOrder: PurchaseOrder }
  | { ok: false; error: string }

export interface ReceiveGoodsInput {
  purchaseOrderId: string
  receiptToken: string
  quantities: Array<{
    productId: string
    receiveQty: number
  }>
}

export type ReceiveGoodsResult =
  | { ok: true; purchaseOrder: PurchaseOrder; receivedUnits: number }
  | { ok: false; error: string }

export interface AppLogEntry {
  id: string
  category: string
  level: 'INFO' | 'WARN' | 'ERROR'
  action: string
  message: string
  method: string | null
  path: string | null
  statusCode: number | null
  createdAt: string
}

export interface AIUsageLogEntry {
  id: string
  requestId: string
  userId: string | null
  model: string
  provider: string
  capability: 'CHAT' | 'VISION' | 'STRUCTURED' | 'TOOL_CALL'
  inputTokens: number | null
  outputTokens: number | null
  inputPricePerMillion: number | null
  outputPricePerMillion: number | null
  inputCost: number | null
  outputCost: number | null
  totalCost: number | null
  status: 'SUCCESS' | 'FAILED' | 'RATE_LIMITED' | 'TIMEOUT' | 'FALLBACK'
  httpStatus: number | null
  durationMs: number
  errorDetails: string | null
  createdAt: string
}

export interface AIUsageResponse {
  summary: {
    totalRequests: number
    totalInputTokens: number | null
    totalOutputTokens: number | null
    totalCost: number | null
    avgDurationMs: number
  }
  logs: AIUsageLogEntry[]
}
