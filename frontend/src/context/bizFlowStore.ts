import { createContext, useContext } from 'react'
import type {
  BusinessSettings,
  Customer,
  Employee,
  Order,
  OrderStatus,
  Product,
} from '../types/bizflow'

export interface BizFlowContextValue {
  products: Product[]
  orders: Order[]
  customers: Customer[]
  employees: Employee[]
  settings: BusinessSettings
  addProduct: (product: Omit<Product, 'id'>) => Product
  updateProduct: (id: string, updates: Omit<Product, 'id'>) => void
  deleteProduct: (id: string) => void
  addOrder: (order: Omit<Order, 'id'>) => Order
  updateOrderStatus: (id: string, status: OrderStatus) => void
  deleteOrder: (id: string) => void
  addCustomer: (customer: Omit<Customer, 'id'>) => Customer
  updateCustomer: (id: string, updates: Omit<Customer, 'id'>) => void
  deleteCustomer: (id: string) => void
  addEmployee: (employee: Omit<Employee, 'id'>) => Employee
  updateEmployee: (id: string, updates: Omit<Employee, 'id'>) => void
  deleteEmployee: (id: string) => void
  updateSettings: (updates: Partial<BusinessSettings>) => void
  resetDemoData: () => void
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
