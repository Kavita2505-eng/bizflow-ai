import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import {
  createCustomerApi,
  createEmployeeApi,
  createOrderApi,
  createProductApi,
  createPurchaseOrderApi,
  createSaleApi,
  createSupplierApi,
  deleteCustomerApi,
  deleteEmployeeApi,
  deleteOrderApi,
  deleteProductApi,
  deletePurchaseOrderApi,
  deleteSupplierApi,
  fetchBootstrap,
  fetchProducts,
  markPurchaseOrderedApi,
  receivePurchaseGoodsApi,
  resetDemoDataApi,
  updateCustomerApi,
  updateEmployeeApi,
  updateOrderStatusApi,
  updateProductApi,
  updatePurchasePaymentStatusApi,
  updateSettingsApi,
  updateSupplierApi,
} from '../api/bizflowApi'
import { INITIAL_SETTINGS } from '../data/initialData'
import type {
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
import { BizFlowContext } from './bizFlowStore'

interface WorkspaceState {
  products: Product[]
  orders: Order[]
  sales: Sale[]
  suppliers: Supplier[]
  purchaseOrders: PurchaseOrder[]
  customers: Customer[]
  employees: Employee[]
  settings: BusinessSettings
}

const EMPTY_STATE: WorkspaceState = {
  products: [],
  orders: [],
  sales: [],
  suppliers: [],
  purchaseOrders: [],
  customers: [],
  employees: [],
  settings: INITIAL_SETTINGS,
}

export function BizFlowProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<WorkspaceState>(EMPTY_STATE)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const reloadData = useCallback(async () => {
    setIsLoading(true)
    setLoadError(null)
    try {
      const data = await fetchBootstrap()
      setState(data)
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to connect to the BizFlow backend API.'
      setLoadError(msg)
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    fetchBootstrap()
      .then((data) => {
        if (!active) return
        setState(data)
        setLoadError(null)
      })
      .catch((err: unknown) => {
        if (!active) return
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Unable to connect to the BizFlow backend API.'
        )
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const addProduct = async (product: Omit<Product, 'id'>): Promise<Product> => {
    const created = await createProductApi(product)
    setState((prev) => ({
      ...prev,
      products: [created, ...prev.products],
    }))
    return created
  }

  const updateProduct = async (
    id: string,
    updates: Omit<Product, 'id'>
  ): Promise<Product> => {
    const updated = await updateProductApi(id, updates)
    setState((prev) => ({
      ...prev,
      products: prev.products.map((item) => (item.id === id ? updated : item)),
    }))
    return updated
  }

  const deleteProduct = async (id: string): Promise<void> => {
    await deleteProductApi(id)
    setState((prev) => ({
      ...prev,
      products: prev.products.filter((item) => item.id !== id),
    }))
  }

  const completeSale = async (
    input: CompleteSaleInput
  ): Promise<CompleteSaleResult> => {
    try {
      const sale = await createSaleApi(input)
      const latestProducts = await fetchProducts()
      setState((prev) => ({
        ...prev,
        products: latestProducts,
        sales: [sale, ...prev.sales],
      }))
      return { ok: true, sale }
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Unable to complete sale. Please try again.',
      }
    }
  }

  const addSupplier = async (
    supplier: Omit<Supplier, 'id'>
  ): Promise<Supplier> => {
    const created = await createSupplierApi(supplier)
    setState((prev) => ({
      ...prev,
      suppliers: [created, ...prev.suppliers],
    }))
    return created
  }

  const updateSupplier = async (
    id: string,
    updates: Omit<Supplier, 'id'>
  ): Promise<Supplier> => {
    const updated = await updateSupplierApi(id, updates)
    setState((prev) => ({
      ...prev,
      suppliers: prev.suppliers.map((sup) => (sup.id === id ? updated : sup)),
    }))
    return updated
  }

  const deleteSupplier = async (id: string): Promise<void> => {
    await deleteSupplierApi(id)
    setState((prev) => ({
      ...prev,
      suppliers: prev.suppliers.filter((sup) => sup.id !== id),
    }))
  }

  const createPurchaseOrder = async (
    input: CreatePurchaseOrderInput
  ): Promise<CreatePurchaseOrderResult> => {
    try {
      const purchaseOrder = await createPurchaseOrderApi(input)
      setState((prev) => ({
        ...prev,
        purchaseOrders: [purchaseOrder, ...prev.purchaseOrders],
      }))
      return { ok: true, purchaseOrder }
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Failed to create purchase order.',
      }
    }
  }

  const markPurchaseOrdered = async (id: string): Promise<void> => {
    const updated = await markPurchaseOrderedApi(id)
    setState((prev) => ({
      ...prev,
      purchaseOrders: prev.purchaseOrders.map((po) =>
        po.id === id ? updated : po
      ),
    }))
  }

  const updatePurchasePaymentStatus = async (
    id: string,
    paymentStatus: PurchasePaymentStatus
  ): Promise<void> => {
    const updated = await updatePurchasePaymentStatusApi(id, paymentStatus)
    setState((prev) => ({
      ...prev,
      purchaseOrders: prev.purchaseOrders.map((po) =>
        po.id === id ? updated : po
      ),
    }))
  }

  const deletePurchaseOrder = async (id: string): Promise<void> => {
    await deletePurchaseOrderApi(id)
    setState((prev) => ({
      ...prev,
      purchaseOrders: prev.purchaseOrders.filter((po) => po.id !== id),
    }))
  }

  const receivePurchaseGoods = async (
    input: ReceiveGoodsInput
  ): Promise<ReceiveGoodsResult> => {
    try {
      const { purchaseOrder, receivedUnits } =
        await receivePurchaseGoodsApi(input)
      const latestProducts = await fetchProducts()
      setState((prev) => ({
        ...prev,
        products: latestProducts,
        purchaseOrders: prev.purchaseOrders.map((po) =>
          po.id === purchaseOrder.id ? purchaseOrder : po
        ),
      }))
      return { ok: true, purchaseOrder, receivedUnits }
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Unable to receive purchase goods.',
      }
    }
  }

  const addOrder = async (order: Omit<Order, 'id'>): Promise<Order> => {
    const created = await createOrderApi(order)
    setState((prev) => ({
      ...prev,
      orders: [created, ...prev.orders],
    }))
    return created
  }

  const updateOrderStatus = async (
    id: string,
    status: OrderStatus
  ): Promise<void> => {
    const updated = await updateOrderStatusApi(id, status)
    setState((prev) => ({
      ...prev,
      orders: prev.orders.map((order) => (order.id === id ? updated : order)),
    }))
  }

  const deleteOrder = async (id: string): Promise<void> => {
    await deleteOrderApi(id)
    setState((prev) => ({
      ...prev,
      orders: prev.orders.filter((order) => order.id !== id),
    }))
  }

  const addCustomer = async (
    customer: Omit<Customer, 'id'>
  ): Promise<Customer> => {
    const created = await createCustomerApi(customer)
    setState((prev) => ({
      ...prev,
      customers: [created, ...prev.customers],
    }))
    return created
  }

  const updateCustomer = async (
    id: string,
    updates: Omit<Customer, 'id'>
  ): Promise<Customer> => {
    const updated = await updateCustomerApi(id, updates)
    setState((prev) => ({
      ...prev,
      customers: prev.customers.map((c) => (c.id === id ? updated : c)),
    }))
    return updated
  }

  const deleteCustomer = async (id: string): Promise<void> => {
    await deleteCustomerApi(id)
    setState((prev) => ({
      ...prev,
      customers: prev.customers.filter((c) => c.id !== id),
    }))
  }

  const addEmployee = async (
    employee: Omit<Employee, 'id'>
  ): Promise<Employee> => {
    const created = await createEmployeeApi(employee)
    setState((prev) => ({
      ...prev,
      employees: [created, ...prev.employees],
    }))
    return created
  }

  const updateEmployee = async (
    id: string,
    updates: Omit<Employee, 'id'>
  ): Promise<Employee> => {
    const updated = await updateEmployeeApi(id, updates)
    setState((prev) => ({
      ...prev,
      employees: prev.employees.map((e) => (e.id === id ? updated : e)),
    }))
    return updated
  }

  const deleteEmployee = async (id: string): Promise<void> => {
    await deleteEmployeeApi(id)
    setState((prev) => ({
      ...prev,
      employees: prev.employees.filter((e) => e.id !== id),
    }))
  }

  const updateSettings = async (
    updates: Partial<BusinessSettings>
  ): Promise<void> => {
    const updated = await updateSettingsApi(updates)
    setState((prev) => ({
      ...prev,
      settings: updated,
    }))
  }

  const resetDemoData = async (): Promise<void> => {
    const fresh = await resetDemoDataApi()
    setState(fresh)
  }

  return (
    <BizFlowContext.Provider
      value={{
        products: state.products,
        orders: state.orders,
        sales: state.sales,
        suppliers: state.suppliers,
        purchaseOrders: state.purchaseOrders,
        customers: state.customers,
        employees: state.employees,
        settings: state.settings,
        isLoading,
        loadError,
        reloadData,
        addProduct,
        updateProduct,
        deleteProduct,
        completeSale,
        addSupplier,
        updateSupplier,
        deleteSupplier,
        createPurchaseOrder,
        markPurchaseOrdered,
        updatePurchasePaymentStatus,
        deletePurchaseOrder,
        receivePurchaseGoods,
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
