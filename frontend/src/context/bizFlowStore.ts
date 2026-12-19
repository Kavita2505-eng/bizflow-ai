import { createContext, useContext } from 'react'
import type {
  AuthUser,
  BusinessSettings,
  CompleteSaleInput,
  CompleteSaleResult,
  CreatePurchaseOrderInput,
  CreatePurchaseOrderResult,
  Customer,
  Employee,
  Order,
  OrderStatus,
  Product,
  PurchaseOrder,
  PurchasePaymentStatus,
  ReceiveGoodsInput,
  ReceiveGoodsResult,
  Sale,
  Supplier,
} from '../types/bizflow'

export interface BizFlowContextValue {
  currentUser: AuthUser | null
  isAuthChecking: boolean
  setupRequired: boolean
  authNotice: string | null
  clearAuthNotice: () => void
  login: (email: string, password: string) => Promise<void>
  setupAdmin: (
    name: string,
    email: string,
    password: string,
    businessName?: string
  ) => Promise<void>
  registerBusiness: (
    businessName: string,
    name: string,
    email: string,
    password: string
  ) => Promise<void>
  logout: () => Promise<void>
  products: Product[]
  orders: Order[]
  sales: Sale[]
  suppliers: Supplier[]
  purchaseOrders: PurchaseOrder[]
  customers: Customer[]
  employees: Employee[]
  settings: BusinessSettings
  isLoading: boolean
  loadError: string | null
  reloadData: () => Promise<void>
  addProduct: (product: Omit<Product, 'id'>) => Promise<Product>
  updateProduct: (id: string, updates: Omit<Product, 'id'>) => Promise<Product>
  deleteProduct: (id: string) => Promise<void>
  completeSale: (input: CompleteSaleInput) => Promise<CompleteSaleResult>
  addSupplier: (supplier: Omit<Supplier, 'id'>) => Promise<Supplier>
  updateSupplier: (id: string, updates: Omit<Supplier, 'id'>) => Promise<Supplier>
  deleteSupplier: (id: string) => Promise<void>
  createPurchaseOrder: (
    input: CreatePurchaseOrderInput
  ) => Promise<CreatePurchaseOrderResult>
  markPurchaseOrdered: (id: string) => Promise<void>
  updatePurchasePaymentStatus: (
    id: string,
    paymentStatus: PurchasePaymentStatus
  ) => Promise<void>
  deletePurchaseOrder: (id: string) => Promise<void>
  receivePurchaseGoods: (
    input: ReceiveGoodsInput
  ) => Promise<ReceiveGoodsResult>
  addOrder: (order: Omit<Order, 'id'>) => Promise<Order>
  updateOrder: (id: string, updates: Partial<Omit<Order, 'id'>>) => Promise<Order>
  updateOrderStatus: (id: string, status: OrderStatus) => Promise<void>
  deleteOrder: (id: string) => Promise<void>
  addCustomer: (customer: Omit<Customer, 'id'>) => Promise<Customer>
  updateCustomer: (id: string, updates: Omit<Customer, 'id'>) => Promise<Customer>
  deleteCustomer: (id: string) => Promise<void>
  addEmployee: (employee: Omit<Employee, 'id'>) => Promise<Employee>
  updateEmployee: (id: string, updates: Omit<Employee, 'id'>) => Promise<Employee>
  deleteEmployee: (id: string) => Promise<void>
  updateSettings: (updates: Partial<BusinessSettings>) => Promise<void>
  resetDemoData: () => Promise<void>
}

export const BizFlowContext = createContext<BizFlowContextValue | undefined>(
  undefined
)

export function useBizFlow(): BizFlowContextValue {
  const ctx = useContext(BizFlowContext)
  if (!ctx) {
    throw new Error('useBizFlow must be used within a BizFlowProvider')
  }
  return ctx
}
