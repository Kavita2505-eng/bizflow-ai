import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import {
  INITIAL_CUSTOMERS,
  INITIAL_EMPLOYEES,
  INITIAL_ORDERS,
  INITIAL_PRODUCTS,
  INITIAL_SETTINGS,
} from '../data/initialData'
import type {
  BusinessSettings,
  Customer,
  Employee,
  Order,
  OrderStatus,
  Product,
} from '../types/bizflow'
import { BizFlowContext } from './bizFlowStore'

const STORAGE_KEY = 'bizflow_ai_state_v1'

interface PersistedState {
  products: Product[]
  orders: Order[]
  customers: Customer[]
  employees: Employee[]
  settings: BusinessSettings
}

function loadInitialState(): PersistedState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return {
        products: INITIAL_PRODUCTS,
        orders: INITIAL_ORDERS,
        customers: INITIAL_CUSTOMERS,
        employees: INITIAL_EMPLOYEES,
        settings: INITIAL_SETTINGS,
      }
    }
    const parsed = JSON.parse(raw) as Partial<PersistedState>
    return {
      products: Array.isArray(parsed.products) ? parsed.products : INITIAL_PRODUCTS,
      orders: Array.isArray(parsed.orders) ? parsed.orders : INITIAL_ORDERS,
      customers: Array.isArray(parsed.customers) ? parsed.customers : INITIAL_CUSTOMERS,
      employees: Array.isArray(parsed.employees) ? parsed.employees : INITIAL_EMPLOYEES,
      settings: parsed.settings
        ? { ...INITIAL_SETTINGS, ...parsed.settings }
        : INITIAL_SETTINGS,
    }
  } catch {
    return {
      products: INITIAL_PRODUCTS,
      orders: INITIAL_ORDERS,
      customers: INITIAL_CUSTOMERS,
      employees: INITIAL_EMPLOYEES,
      settings: INITIAL_SETTINGS,
    }
  }
}

export function BizFlowProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PersistedState>(loadInitialState)

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch {
      // Ignore storage quota or private browsing errors
    }
  }, [state])

  const addProduct = (product: Omit<Product, 'id'>): Product => {
    const newProduct: Product = {
      ...product,
      id: `prod-${Date.now()}`,
    }
    setState((prev) => ({
      ...prev,
      products: [newProduct, ...prev.products],
    }))
    return newProduct
  }

  const updateProduct = (id: string, updates: Omit<Product, 'id'>) => {
    setState((prev) => ({
      ...prev,
      products: prev.products.map((item) =>
        item.id === id ? { ...updates, id } : item
      ),
    }))
  }

  const deleteProduct = (id: string) => {
    setState((prev) => ({
      ...prev,
      products: prev.products.filter((item) => item.id !== id),
    }))
  }

  const addOrder = (order: Omit<Order, 'id'>): Order => {
    const nextNum = 1024 + state.orders.length + Math.floor(Math.random() * 10)
    const newOrder: Order = {
      ...order,
      id: `#ORD-${nextNum}`,
    }
    setState((prev) => ({
      ...prev,
      orders: [newOrder, ...prev.orders],
    }))
    return newOrder
  }

  const updateOrderStatus = (id: string, status: OrderStatus) => {
    setState((prev) => ({
      ...prev,
      orders: prev.orders.map((order) =>
        order.id === id ? { ...order, status } : order
      ),
    }))
  }

  const deleteOrder = (id: string) => {
    setState((prev) => ({
      ...prev,
      orders: prev.orders.filter((order) => order.id !== id),
    }))
  }

  const addCustomer = (customer: Omit<Customer, 'id'>): Customer => {
    const newCustomer: Customer = {
      ...customer,
      id: `cust-${Date.now()}`,
    }
    setState((prev) => ({
      ...prev,
      customers: [newCustomer, ...prev.customers],
    }))
    return newCustomer
  }

  const updateCustomer = (id: string, updates: Omit<Customer, 'id'>) => {
    setState((prev) => ({
      ...prev,
      customers: prev.customers.map((c) => (c.id === id ? { ...updates, id } : c)),
    }))
  }

  const deleteCustomer = (id: string) => {
    setState((prev) => ({
      ...prev,
      customers: prev.customers.filter((c) => c.id !== id),
    }))
  }

  const addEmployee = (employee: Omit<Employee, 'id'>): Employee => {
    const newEmployee: Employee = {
      ...employee,
      id: `emp-${Date.now()}`,
    }
    setState((prev) => ({
      ...prev,
      employees: [newEmployee, ...prev.employees],
    }))
    return newEmployee
  }

  const updateEmployee = (id: string, updates: Omit<Employee, 'id'>) => {
    setState((prev) => ({
      ...prev,
      employees: prev.employees.map((e) => (e.id === id ? { ...updates, id } : e)),
    }))
  }

  const deleteEmployee = (id: string) => {
    setState((prev) => ({
      ...prev,
      employees: prev.employees.filter((e) => e.id !== id),
    }))
  }

  const updateSettings = (updates: Partial<BusinessSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...updates },
    }))
  }

  const resetDemoData = () => {
    setState({
      products: INITIAL_PRODUCTS,
      orders: INITIAL_ORDERS,
      customers: INITIAL_CUSTOMERS,
      employees: INITIAL_EMPLOYEES,
      settings: INITIAL_SETTINGS,
    })
  }

  return (
    <BizFlowContext.Provider
      value={{
        products: state.products,
        orders: state.orders,
        customers: state.customers,
        employees: state.employees,
        settings: state.settings,
        addProduct,
        updateProduct,
        deleteProduct,
        addOrder,
        updateOrderStatus,
        deleteOrder,
        addCustomer,
        updateCustomer,
        deleteCustomer,
        addEmployee,
        updateEmployee,
        deleteEmployee,
        updateSettings,
        resetDemoData,
      }}
    >
      {children}
    </BizFlowContext.Provider>
  )
}
