import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import {
  clearStoredAuthToken,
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
  fetchAuthStatus,
  fetchBootstrap,
  fetchCurrentUserApi,
  fetchProducts,
  getStoredAuthToken,
  loginApi,
  logoutApi,
  markPurchaseOrderedApi,
  receivePurchaseGoodsApi,
  registerBusinessApi,
  resetDemoDataApi,
  setOnUnauthorizedHandler,
  setStoredAuthToken,
  setupAdminApi,
  updateCustomerApi,
  updateEmployeeApi,
  updateOrderApi,
  updateOrderStatusApi,
  updateProductApi,
  updatePurchasePaymentStatusApi,
  updateSettingsApi,
  updateSupplierApi,
} from '../api/bizflowApi'
import { INITIAL_SETTINGS } from '../data/initialData'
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
import { sanitizeUserError } from '../utils/validation'
import { BizFlowContext } from './bizFlowStore'
import { useToast } from './toastStore'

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
  const toast = useToast()
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null)
  const [isAuthChecking, setIsAuthChecking] = useState(true)
  const [setupRequired, setSetupRequired] = useState(false)
  const [authNotice, setAuthNotice] = useState<string | null>(null)
  const [state, setState] = useState<WorkspaceState>(EMPTY_STATE)
  const [isLoading, setIsLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const clearAuthNotice = useCallback(() => {
    setAuthNotice(null)
  }, [])

  const reloadData = useCallback(async () => {
    setIsLoading(true)
    setLoadError(null)
    try {
      const data = await fetchBootstrap()
      setState(data)
    } catch (err) {
      const msg = sanitizeUserError(
        err,
        'Unable to connect right now. Please try again.'
      )
      setLoadError(msg)
      toast.error(msg)
    } finally {
      setIsLoading(false)
    }
  }, [toast])

  useEffect(() => {
    setOnUnauthorizedHandler((msg) => {
      setCurrentUser(null)
      setState(EMPTY_STATE)
      setLoadError(null)
      setIsLoading(false)
      setAuthNotice(
        msg || 'Your session has expired or been signed out. Please sign in again.'
      )
      void fetchAuthStatus()
        .then((res) => setSetupRequired(res.setupRequired))
        .catch(() => {})
    })
    return () => setOnUnauthorizedHandler(null)
  }, [])

  useEffect(() => {
    let active = true
    const initAuthAndWorkspace = async () => {
      const token = getStoredAuthToken()
      if (token) {
        try {
          const [{ user }, data] = await Promise.all([
            fetchCurrentUserApi(),
            fetchBootstrap(),
          ])
          if (!active) return
          setCurrentUser(user)
          setSetupRequired(false)
          setAuthNotice(null)
          setState(data)
          setLoadError(null)
          return
        } catch {
          clearStoredAuthToken()
          if (!active) return
          setCurrentUser(null)
          setAuthNotice('Your previous session expired. Please sign in again.')
        }
      }

      try {
        const status = await fetchAuthStatus()
        if (!active) return
        setSetupRequired(status.setupRequired)
      } catch (err) {
        if (!active) return
        setLoadError(
          sanitizeUserError(err, 'Unable to connect right now. Please try again.')
        )
      }
    }

    void initAuthAndWorkspace().finally(() => {
      if (active) setIsAuthChecking(false)
    })

    return () => {
      active = false
    }
  }, [])

  const login = async (email: string, password: string): Promise<void> => {
    const res = await loginApi({ email, password })
    setStoredAuthToken(res.token)
    setCurrentUser(res.user)
    setSetupRequired(false)
    setAuthNotice(null)
    await reloadData()
    toast.success(`Signed in as ${res.user.name}.`, 'Welcome back')
  }

  const setupAdmin = async (
    name: string,
    email: string,
    password: string,
    businessName?: string
  ): Promise<void> => {
    const res = await setupAdminApi({
      name,
      email,
      password,
      ...(businessName ? { businessName } : {}),
    })
    setStoredAuthToken(res.token)
    setCurrentUser(res.user)
    setSetupRequired(false)
    setAuthNotice(null)
    await reloadData()
    toast.success(`Signed in as ${res.user.name}.`, 'Welcome back')
  }

  const registerBusiness = async (
    businessName: string,
    name: string,
    email: string,
    password: string
  ): Promise<void> => {
    const res = await registerBusinessApi({ businessName, name, email, password })
    setStoredAuthToken(res.token)
    setCurrentUser(res.user)
    setSetupRequired(false)
    setAuthNotice(null)
    await reloadData()
    toast.success(`Signed in as ${res.user.name}.`, 'Welcome back')
  }

  const logout = async (): Promise<void> => {
    try {
      if (getStoredAuthToken()) {
        await logoutApi()
      }
    } catch {
      // Proceed with local sign-out even if token was already expired
    }
    clearStoredAuthToken()
    setCurrentUser(null)
    setState(EMPTY_STATE)
    setLoadError(null)
    setAuthNotice(null)
    toast.info('You have been signed out safely.', 'Signed out')
    try {
      const status = await fetchAuthStatus()
      setSetupRequired(status.setupRequired)
    } catch {
      setSetupRequired(false)
    }
  }

  const addProduct = async (product: Omit<Product, 'id'>): Promise<Product> => {
    try {
      const created = await createProductApi(product)
      setState((prev) => ({
        ...prev,
        products: [created, ...prev.products],
      }))
      toast.success(`"${created.name}" added to inventory.`, 'Product added')
      return created
    } catch (err) {
      toast.error(sanitizeUserError(err, 'Unable to add product right now.'))
      throw err
    }
  }

  const updateProduct = async (
    id: string,
    updates: Omit<Product, 'id'>
  ): Promise<Product> => {
    try {
      const updated = await updateProductApi(id, updates)
      setState((prev) => ({
        ...prev,
        products: prev.products.map((item) => (item.id === id ? updated : item)),
      }))
      toast.success(`"${updated.name}" updated.`, 'Product updated')
      return updated
    } catch (err) {
      toast.error(sanitizeUserError(err, 'Unable to update product right now.'))
      throw err
    }
  }

  const deleteProduct = async (id: string): Promise<void> => {
    try {
      await deleteProductApi(id)
      setState((prev) => ({
        ...prev,
        products: prev.products.filter((item) => item.id !== id),
      }))
      toast.info('Product removed from inventory.')
    } catch (err) {
      toast.error(sanitizeUserError(err, 'Unable to remove product right now.'))
      throw err
    }
  }

  const completeSale = async (
    input: CompleteSaleInput
  ): Promise<CompleteSaleResult> => {
    try {
      const { updatedCustomer, ...sale } = await createSaleApi(input)
      const latestProducts = await fetchProducts()
      setState((prev) => ({
        ...prev,
        products: latestProducts,
        sales: [sale, ...prev.sales],
        customers: updatedCustomer
          ? prev.customers.map((c) =>
              c.id === updatedCustomer.id ? updatedCustomer : c
            )
          : prev.customers,
      }))
      toast.success(`Bill ${sale.id} completed.`, 'Sale recorded')
      return { ok: true, sale }
    } catch (err) {
      const message = sanitizeUserError(
        err,
        'Unable to complete sale. Please try again.'
      )
      toast.error(message, 'Sale not completed')
      return {
        ok: false,
        error: message,
      }
    }
  }

  const addSupplier = async (
    supplier: Omit<Supplier, 'id'>
  ): Promise<Supplier> => {
    try {
      const created = await createSupplierApi(supplier)
      setState((prev) => ({
        ...prev,
        suppliers: [created, ...prev.suppliers],
      }))
      toast.success(`Supplier "${created.name}" saved.`, 'Supplier added')
      return created
    } catch (err) {
      toast.error(sanitizeUserError(err, 'Unable to add supplier right now.'))
      throw err
    }
  }

  const updateSupplier = async (
    id: string,
    updates: Omit<Supplier, 'id'>
  ): Promise<Supplier> => {
    try {
      const updated = await updateSupplierApi(id, updates)
      setState((prev) => ({
        ...prev,
        suppliers: prev.suppliers.map((sup) => (sup.id === id ? updated : sup)),
      }))
      toast.success(`Supplier "${updated.name}" updated.`)
      return updated
    } catch (err) {
      toast.error(sanitizeUserError(err, 'Unable to update supplier right now.'))
      throw err
    }
  }

  const deleteSupplier = async (id: string): Promise<void> => {
    try {
      await deleteSupplierApi(id)
      setState((prev) => ({
        ...prev,
        suppliers: prev.suppliers.filter((sup) => sup.id !== id),
      }))
      toast.info('Supplier removed.')
    } catch (err) {
      toast.error(sanitizeUserError(err, 'Unable to remove supplier right now.'))
      throw err
    }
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
      toast.success(
        `Purchase order ${purchaseOrder.id} created.`,
        'Purchase order saved'
      )
      return { ok: true, purchaseOrder }
    } catch (err) {
      const message = sanitizeUserError(
        err,
        'Unable to create purchase order. Please try again.'
      )
      toast.error(message, 'Purchase order not saved')
      return {
        ok: false,
        error: message,
      }
    }
  }

  const markPurchaseOrdered = async (id: string): Promise<void> => {
    try {
      const updated = await markPurchaseOrderedApi(id)
      setState((prev) => ({
        ...prev,
        purchaseOrders: prev.purchaseOrders.map((po) =>
          po.id === id ? updated : po
        ),
      }))
      toast.success(`Purchase order ${updated.id} marked as Ordered.`)
    } catch (err) {
      toast.error(sanitizeUserError(err, 'Unable to update purchase order.'))
      throw err
    }
  }

  const updatePurchasePaymentStatus = async (
    id: string,
    paymentStatus: PurchasePaymentStatus
  ): Promise<void> => {
    try {
      const updated = await updatePurchasePaymentStatusApi(id, paymentStatus)
      setState((prev) => ({
        ...prev,
        purchaseOrders: prev.purchaseOrders.map((po) =>
          po.id === id ? updated : po
        ),
      }))
      toast.success(
        `Payment marked ${updated.paymentStatus} for ${updated.id}.`
      )
    } catch (err) {
      toast.error(sanitizeUserError(err, 'Unable to update payment status.'))
      throw err
    }
  }

  const deletePurchaseOrder = async (id: string): Promise<void> => {
    try {
      await deletePurchaseOrderApi(id)
      setState((prev) => ({
        ...prev,
        purchaseOrders: prev.purchaseOrders.filter((po) => po.id !== id),
      }))
      toast.info(`Draft purchase order ${id} removed.`)
    } catch (err) {
      toast.error(sanitizeUserError(err, 'Unable to remove purchase order.'))
      throw err
    }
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
      toast.success(
        `Received goods for ${purchaseOrder.id} and updated inventory stock.`,
        'Stock replenished'
      )
      return { ok: true, purchaseOrder, receivedUnits }
    } catch (err) {
      const message = sanitizeUserError(
        err,
        'Unable to receive purchase goods right now.'
      )
      toast.error(message)
      return {
        ok: false,
        error: message,
      }
    }
  }

  const addOrder = async (order: Omit<Order, 'id'>): Promise<Order> => {
    const created = await createOrderApi(order)
    setState((prev) => ({
      ...prev,
      orders: [created, ...prev.orders],
    }))
    toast.success(`Order ${created.id} created.`, 'Order saved')
    return created
  }

  const updateOrder = async (
    id: string,
    updates: Partial<Omit<Order, 'id'>>
  ): Promise<Order> => {
    const updated = await updateOrderApi(id, updates)
    setState((prev) => ({
      ...prev,
      orders: prev.orders.map((order) => (order.id === id ? updated : order)),
    }))
    toast.success(`Order ${updated.id} updated.`, 'Order updated')
    return updated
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
    toast.success(`Order ${updated.id} marked ${updated.status}.`)
  }

  const deleteOrder = async (id: string): Promise<void> => {
    await deleteOrderApi(id)
    setState((prev) => ({
      ...prev,
      orders: prev.orders.filter((order) => order.id !== id),
    }))
    toast.info(`Order ${id} removed.`)
  }

  const addCustomer = async (
    customer: Omit<Customer, 'id'>
  ): Promise<Customer> => {
    try {
      const created = await createCustomerApi(customer)
      setState((prev) => ({
        ...prev,
        customers: [created, ...prev.customers],
      }))
      toast.success(`Customer "${created.name}" added.`, 'Customer saved')
      return created
    } catch (err) {
      toast.error(sanitizeUserError(err, 'Unable to add customer right now.'))
      throw err
    }
  }

  const updateCustomer = async (
    id: string,
    updates: Omit<Customer, 'id'>
  ): Promise<Customer> => {
    try {
      const updated = await updateCustomerApi(id, updates)
      setState((prev) => ({
        ...prev,
        customers: prev.customers.map((c) => (c.id === id ? updated : c)),
      }))
      toast.success(`Customer "${updated.name}" updated.`)
      return updated
    } catch (err) {
      toast.error(sanitizeUserError(err, 'Unable to update customer right now.'))
      throw err
    }
  }

  const deleteCustomer = async (id: string): Promise<void> => {
    try {
      await deleteCustomerApi(id)
      setState((prev) => ({
        ...prev,
        customers: prev.customers.filter((c) => c.id !== id),
      }))
      toast.info('Customer removed.')
    } catch (err) {
      toast.error(sanitizeUserError(err, 'Unable to remove customer right now.'))
      throw err
    }
  }

  const addEmployee = async (
    employee: Omit<Employee, 'id'>
  ): Promise<Employee> => {
    try {
      const created = await createEmployeeApi(employee)
      setState((prev) => ({
        ...prev,
        employees: [created, ...prev.employees],
      }))
      toast.success(`Employee "${created.name}" added.`, 'Employee saved')
      return created
    } catch (err) {
      toast.error(sanitizeUserError(err, 'Unable to add employee right now.'))
      throw err
    }
  }

  const updateEmployee = async (
    id: string,
    updates: Omit<Employee, 'id'>
  ): Promise<Employee> => {
    try {
      const updated = await updateEmployeeApi(id, updates)
      setState((prev) => ({
        ...prev,
        employees: prev.employees.map((e) => (e.id === id ? updated : e)),
      }))
      toast.success(`Employee "${updated.name}" updated.`)
      return updated
    } catch (err) {
      toast.error(sanitizeUserError(err, 'Unable to update employee right now.'))
      throw err
    }
  }

  const deleteEmployee = async (id: string): Promise<void> => {
    try {
      await deleteEmployeeApi(id)
      setState((prev) => ({
        ...prev,
        employees: prev.employees.filter((e) => e.id !== id),
      }))
      toast.info('Employee removed.')
    } catch (err) {
      toast.error(sanitizeUserError(err, 'Unable to remove employee right now.'))
      throw err
    }
  }

  const updateSettings = async (
    updates: Partial<BusinessSettings>
  ): Promise<void> => {
    try {
      const updated = await updateSettingsApi(updates)
      setState((prev) => ({
        ...prev,
        settings: updated,
      }))
      setCurrentUser((prev) =>
        prev && updated.businessName && prev.businessName !== updated.businessName
          ? { ...prev, businessName: updated.businessName }
          : prev
      )
      toast.success('Settings saved.', 'Preferences updated')
    } catch (err) {
      toast.error(sanitizeUserError(err, 'Unable to save settings right now.'))
      throw err
    }
  }

  const resetDemoData = async (): Promise<void> => {
    try {
      const fresh = await resetDemoDataApi()
      setState(fresh)
      toast.info('Workspace data restored to defaults.')
    } catch (err) {
      toast.error(sanitizeUserError(err, 'Unable to reset workspace data.'))
      throw err
    }
  }

  return (
    <BizFlowContext.Provider
      value={{
        currentUser,
        isAuthChecking,
        setupRequired,
        authNotice,
        clearAuthNotice,
        login,
        setupAdmin,
        registerBusiness,
        logout,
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
        updateOrder,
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
