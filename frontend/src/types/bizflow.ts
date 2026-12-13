export type OrderStatus = 'Completed' | 'Pending' | 'Processing'

export interface Product {
  id: string
  name: string
  sku: string
  category: string
  price: number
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
}
