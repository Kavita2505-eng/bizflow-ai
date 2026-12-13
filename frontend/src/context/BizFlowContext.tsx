import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  getProductUnit,
  INITIAL_CUSTOMERS,
  INITIAL_EMPLOYEES,
  INITIAL_ORDERS,
  INITIAL_PRODUCTS,
  INITIAL_PURCHASE_ORDERS,
  INITIAL_SALES,
  INITIAL_SETTINGS,
  INITIAL_SUPPLIERS,
  isWeightBasedRice,
} from '../data/initialData'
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
  ProductUnit,
  PurchaseOrder,
  PurchaseOrderItem,
  PurchasePaymentStatus,
  ReceiveGoodsInput,
  ReceiveGoodsResult,
  Sale,
  SaleItem,
  Supplier,
} from '../types/bizflow'
import { BizFlowContext } from './bizFlowStore'

const STORAGE_KEY = 'bizflow_ai_state_v1'
const PURCHASES_STORAGE_KEY = 'bizflow_ai_purchases_v1'

interface CorePersistedState {
  products: Product[]
  orders: Order[]
  sales: Sale[]
  customers: Customer[]
  employees: Employee[]
  settings: BusinessSettings
}

interface PurchasesPersistedState {
  suppliers: Supplier[]
  purchaseOrders: PurchaseOrder[]
}

interface PersistedState extends CorePersistedState, PurchasesPersistedState {}

function defaultCoreState(): CorePersistedState {
  return {
    products: INITIAL_PRODUCTS,
    orders: INITIAL_ORDERS,
    sales: INITIAL_SALES,
    customers: INITIAL_CUSTOMERS,
    employees: INITIAL_EMPLOYEES,
    settings: INITIAL_SETTINGS,
  }
}

function defaultPurchasesState(): PurchasesPersistedState {
  return {
    suppliers: INITIAL_SUPPLIERS,
    purchaseOrders: INITIAL_PURCHASE_ORDERS,
  }
}

function defaultState(): PersistedState {
  return {
    ...defaultCoreState(),
    ...defaultPurchasesState(),
  }
}

function roundQty(value: number): number {
  return Math.round(value * 1000) / 1000
}

function isValidPositiveQty(qty: number, unit: ProductUnit): boolean {
  if (!Number.isFinite(qty) || qty <= 0) return false
  return unit === 'piece' ? Number.isInteger(qty) : true
}

function isValidNonNegativeQty(qty: number, unit: ProductUnit): boolean {
  if (!Number.isFinite(qty) || qty < 0) return false
  return unit === 'piece' ? Number.isInteger(qty) : true
}

function parseCoreState(raw: string | null): CorePersistedState | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<CorePersistedState>
    const rawProducts = Array.isArray(parsed.products)
      ? parsed.products
      : INITIAL_PRODUCTS
    const normalizedProducts = rawProducts.map((product) => {
      if (isWeightBasedRice(product)) {
        const resolvedUnit = getProductUnit(product)
        return product.unit === resolvedUnit
          ? product
          : { ...product, unit: resolvedUnit }
      }
      return product
    })

    const rawSales = Array.isArray(parsed.sales) ? parsed.sales : INITIAL_SALES
    const normalizedSales = rawSales.map((sale) => ({
      ...sale,
      items: Array.isArray(sale.items)
        ? sale.items.map((item) =>
            isWeightBasedRice(item) && (!item.unit || item.unit === 'piece')
              ? { ...item, unit: 'kg' as const }
              : item
          )
        : [],
    }))

    return {
      products: normalizedProducts,
      orders: Array.isArray(parsed.orders) ? parsed.orders : INITIAL_ORDERS,
      sales: normalizedSales,
      customers: Array.isArray(parsed.customers) ? parsed.customers : INITIAL_CUSTOMERS,
      employees: Array.isArray(parsed.employees) ? parsed.employees : INITIAL_EMPLOYEES,
      settings: parsed.settings
        ? { ...INITIAL_SETTINGS, ...parsed.settings }
        : INITIAL_SETTINGS,
    }
  } catch {
    return null
  }
}

function parsePurchasesState(raw: string | null): PurchasesPersistedState | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<PurchasesPersistedState>
    const rawPOs = Array.isArray(parsed.purchaseOrders)
      ? parsed.purchaseOrders
      : INITIAL_PURCHASE_ORDERS
    const normalizedPOs = rawPOs.map((po) => ({
      ...po,
      items: Array.isArray(po.items)
        ? po.items.map((item) =>
            isWeightBasedRice({ name: item.productName, sku: item.sku }) &&
            (!item.unit || item.unit === 'piece')
              ? { ...item, unit: 'kg' as const }
              : item
          )
        : [],
    }))

    return {
      suppliers: Array.isArray(parsed.suppliers)
        ? parsed.suppliers
        : INITIAL_SUPPLIERS,
      purchaseOrders: normalizedPOs,
    }
  } catch {
    return null
  }
}

function loadInitialState(): PersistedState {
  try {
    const core = parseCoreState(window.localStorage.getItem(STORAGE_KEY))
    const purchases = parsePurchasesState(
      window.localStorage.getItem(PURCHASES_STORAGE_KEY)
    )
    return {
      ...(core ?? defaultCoreState()),
      ...(purchases ?? defaultPurchasesState()),
    }
  } catch {
    return defaultState()
  }
}

function writeCoreStorage(state: CorePersistedState) {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        products: state.products,
        orders: state.orders,
        sales: state.sales,
        customers: state.customers,
        employees: state.employees,
        settings: state.settings,
      })
    )
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function writePurchasesStorage(state: PurchasesPersistedState) {
  try {
    window.localStorage.setItem(
      PURCHASES_STORAGE_KEY,
      JSON.stringify({
        suppliers: state.suppliers,
        purchaseOrders: state.purchaseOrders,
      })
    )
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function validateAndApplySale(
  snapshot: PersistedState,
  input: CompleteSaleInput,
  saleId: string,
  dateStr: string,
  createdAt: string
): { nextState: PersistedState; sale: Sale } | { error: string } {
  if (!input.items.length) {
    return { error: 'Cart is empty. Add at least one product before completing a sale.' }
  }

  const qtyByProduct = new Map<string, number>()
  for (const line of input.items) {
    if (!Number.isFinite(line.quantity) || line.quantity <= 0) {
      return { error: 'All cart item quantities must be greater than 0.' }
    }
    qtyByProduct.set(
      line.productId,
      roundQty((qtyByProduct.get(line.productId) ?? 0) + line.quantity)
    )
  }

  const productMap = new Map(snapshot.products.map((p) => [p.id, p]))
  const saleItems: SaleItem[] = []

  for (const [productId, requestedQty] of qtyByProduct.entries()) {
    const product = productMap.get(productId)
    if (!product) {
      return { error: 'One or more selected products no longer exist in inventory.' }
    }
    const unit = getProductUnit(product)
    if (!isValidPositiveQty(requestedQty, unit)) {
      return {
        error: `Quantity for "${product.name}" (${unit}) must be a positive whole number.`,
      }
    }
    if (product.stock < requestedQty) {
      return {
        error: `Insufficient stock for "${product.name}": requested ${requestedQty} ${unit}, available ${product.stock} ${unit}.`,
      }
    }
    const lineTotal = Math.round(product.price * requestedQty * 100) / 100
    saleItems.push({
      productId: product.id,
      name: product.name,
      sku: product.sku,
      unit,
      unitPrice: product.price,
      quantity: requestedQty,
      lineTotal,
    })
  }

  const subtotal =
    Math.round(saleItems.reduce((sum, item) => sum + item.lineTotal, 0) * 100) / 100
  const paymentStatus =
    input.paymentMethod === 'Cash'
      ? 'Recorded (Cash)'
      : 'Recorded (Unverified — No Gateway)'

  const newSale: Sale = {
    id: saleId,
    date: dateStr,
    createdAt,
    items: saleItems,
    subtotal,
    totalAmount: subtotal,
    paymentMethod: input.paymentMethod,
    paymentStatus,
    ...(input.paymentReference?.trim()
      ? { paymentReference: input.paymentReference.trim() }
      : {}),
    ...(input.customerName?.trim()
      ? { customerName: input.customerName.trim() }
      : {}),
  }

  const updatedProducts = snapshot.products.map((product) => {
    const soldQty = qtyByProduct.get(product.id)
    if (!soldQty) return product
    return {
      ...product,
      stock: roundQty(product.stock - soldQty),
    }
  })

  return {
    sale: newSale,
    nextState: {
      ...snapshot,
      products: updatedProducts,
      sales: [newSale, ...snapshot.sales],
    },
  }
}

function validateAndApplyReceive(
  snapshot: PersistedState,
  input: ReceiveGoodsInput
):
  | { nextState: PersistedState; purchaseOrder: PurchaseOrder; receivedUnits: number }
  | { error: string } {
  const po = snapshot.purchaseOrders.find((p) => p.id === input.purchaseOrderId)
  if (!po) {
    return { error: 'Purchase order not found.' }
  }
  if (po.status === 'Draft') {
    return {
      error: `Purchase order ${po.id} is still a Draft. Mark it as Ordered before receiving goods.`,
    }
  }
  if (po.status === 'Received') {
    return {
      error: `Purchase order ${po.id} is already marked as Received. Duplicate stock addition is blocked.`,
    }
  }
  if (po.receivedReceipts.includes(input.receiptToken)) {
    return {
      error: `Duplicate receipt submission detected for ${po.id}. Stock was not added again.`,
    }
  }

  const receiveByProduct = new Map<string, number>()
  for (const entry of input.quantities) {
    if (!Number.isFinite(entry.receiveQty) || entry.receiveQty < 0) {
      return { error: 'Received quantities must be 0 or greater.' }
    }
    receiveByProduct.set(
      entry.productId,
      roundQty((receiveByProduct.get(entry.productId) ?? 0) + entry.receiveQty)
    )
  }

  let totalReceivingNow = 0
  const updatedItems: PurchaseOrderItem[] = []
  const costUpdates = new Map<string, { addQty: number; purchasePrice: number }>()

  for (const item of po.items) {
    const receiveNow = receiveByProduct.get(item.productId) ?? 0
    if (!isValidNonNegativeQty(receiveNow, item.unit)) {
      return {
        error: `Received quantity for "${item.productName}" (${item.unit}) must be a valid non-negative whole number.`,
      }
    }
    const remaining = roundQty(item.orderedQty - item.receivedQty)
    if (receiveNow > remaining) {
      return {
        error: `Cannot receive ${receiveNow} ${item.unit} of "${item.productName}" — only ${remaining} remaining on ${po.id}.`,
      }
    }
    totalReceivingNow = roundQty(totalReceivingNow + receiveNow)
    if (receiveNow > 0) {
      costUpdates.set(item.productId, {
        addQty: receiveNow,
        purchasePrice: item.purchasePrice,
      })
    }
    updatedItems.push({
      ...item,
      receivedQty: roundQty(item.receivedQty + receiveNow),
    })
  }

  if (totalReceivingNow <= 0) {
    return { error: 'Enter a positive quantity to receive before confirming.' }
  }

  const allFullyReceived = updatedItems.every(
    (item) => item.receivedQty >= item.orderedQty
  )

  const updatedPO: PurchaseOrder = {
    ...po,
    items: updatedItems,
    status: allFullyReceived ? 'Received' : 'Partially Received',
    receivedReceipts: [...po.receivedReceipts, input.receiptToken],
  }

  const updatedProducts = snapshot.products.map((product) => {
    const delta = costUpdates.get(product.id)
    if (!delta) return product
    return {
      ...product,
      stock: roundQty(product.stock + delta.addQty),
      // Update purchaseCost without overwriting the product's selling price
      purchaseCost: delta.purchasePrice,
    }
  })

  const updatedPOs = snapshot.purchaseOrders.map((existing) =>
    existing.id === updatedPO.id ? updatedPO : existing
  )

  return {
    purchaseOrder: updatedPO,
    receivedUnits: totalReceivingNow,
    nextState: {
      ...snapshot,
      products: updatedProducts,
      purchaseOrders: updatedPOs,
    },
  }
}

export function BizFlowProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PersistedState>(loadInitialState)
  const stateRef = useRef<PersistedState>(state)
  const skipNextStorageWriteRef = useRef(false)

  const readLatestSnapshot = (): PersistedState => {
    try {
      const core = parseCoreState(window.localStorage.getItem(STORAGE_KEY))
      const purchases = parsePurchasesState(
        window.localStorage.getItem(PURCHASES_STORAGE_KEY)
      )
      return {
        ...(core ?? {
          products: stateRef.current.products,
          orders: stateRef.current.orders,
          sales: stateRef.current.sales,
          customers: stateRef.current.customers,
          employees: stateRef.current.employees,
          settings: stateRef.current.settings,
        }),
        ...(purchases ?? {
          suppliers: stateRef.current.suppliers,
          purchaseOrders: stateRef.current.purchaseOrders,
        }),
      }
    } catch {
      return stateRef.current
    }
  }

  useEffect(() => {
    stateRef.current = state
    if (skipNextStorageWriteRef.current) {
      skipNextStorageWriteRef.current = false
      return
    }
    writeCoreStorage(state)
    writePurchasesStorage(state)
  }, [state])

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) {
        const syncedCore = parseCoreState(event.newValue)
        if (syncedCore) {
          skipNextStorageWriteRef.current = true
          setState((prev) => {
            const next = { ...prev, ...syncedCore }
            stateRef.current = next
            return next
          })
        }
      } else if (event.key === PURCHASES_STORAGE_KEY) {
        const syncedPurchases = parsePurchasesState(event.newValue)
        if (syncedPurchases) {
          skipNextStorageWriteRef.current = true
          setState((prev) => {
            const next = { ...prev, ...syncedPurchases }
            stateRef.current = next
            return next
          })
        }
      }
    }
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])

  const addProduct = (product: Omit<Product, 'id'>): Product => {
    const newProduct: Product = {
      ...product,
      unit: getProductUnit(product),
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
        item.id === id
          ? { ...item, ...updates, unit: getProductUnit(updates), id }
          : item
      ),
    }))
  }

  const deleteProduct = (id: string) => {
    setState((prev) => ({
      ...prev,
      products: prev.products.filter((item) => item.id !== id),
    }))
  }

  const completeSale = (input: CompleteSaleInput): CompleteSaleResult => {
    const latestSnapshot = readLatestSnapshot()

    const existingNums = latestSnapshot.sales
      .map((s) => Number(s.id.replace('#SALE-', '')))
      .filter((n) => Number.isFinite(n))
    const nextNum = existingNums.length > 0 ? Math.max(...existingNums) + 1 : 1001
    let saleId = `#SALE-${nextNum}`
    if (latestSnapshot.sales.some((s) => s.id === saleId)) {
      saleId = `#SALE-${Date.now()}`
    }

    const now = new Date()
    const dateStr = now.toISOString().slice(0, 10)
    const createdAt = now.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    })

    const outcome = validateAndApplySale(
      latestSnapshot,
      input,
      saleId,
      dateStr,
      createdAt
    )

    if ('error' in outcome) {
      return { ok: false, error: outcome.error }
    }

    stateRef.current = outcome.nextState
    writeCoreStorage(outcome.nextState)

    setState((prev) => {
      if (prev.sales.some((s) => s.id === saleId)) {
        return prev
      }
      const atomicCheck = validateAndApplySale(
        prev,
        input,
        saleId,
        dateStr,
        createdAt
      )
      if ('error' in atomicCheck) {
        return prev
      }
      return atomicCheck.nextState
    })

    return { ok: true, sale: outcome.sale }
  }

  const addSupplier = (supplier: Omit<Supplier, 'id'>): Supplier => {
    const newSupplier: Supplier = {
      ...supplier,
      id: `sup-${Date.now()}`,
    }
    const nextSuppliers = [newSupplier, ...stateRef.current.suppliers]
    stateRef.current = { ...stateRef.current, suppliers: nextSuppliers }
    writePurchasesStorage({
      suppliers: nextSuppliers,
      purchaseOrders: stateRef.current.purchaseOrders,
    })
    setState((prev) => ({
      ...prev,
      suppliers: [newSupplier, ...prev.suppliers],
    }))
    return newSupplier
  }

  const updateSupplier = (id: string, updates: Omit<Supplier, 'id'>) => {
    setState((prev) => ({
      ...prev,
      suppliers: prev.suppliers.map((sup) =>
        sup.id === id ? { ...updates, id } : sup
      ),
    }))
  }

  const deleteSupplier = (id: string) => {
    setState((prev) => ({
      ...prev,
      suppliers: prev.suppliers.filter((sup) => sup.id !== id),
    }))
  }

  const createPurchaseOrder = (
    input: CreatePurchaseOrderInput
  ): CreatePurchaseOrderResult => {
    const latestSnapshot = readLatestSnapshot()
    const supplier = latestSnapshot.suppliers.find(
      (s) => s.id === input.supplierId
    )
    if (!supplier) {
      return { ok: false, error: 'Please select a valid supplier.' }
    }
    if (!input.items.length) {
      return {
        ok: false,
        error: 'Add at least one inventory product to the purchase order.',
      }
    }

    const productMap = new Map(latestSnapshot.products.map((p) => [p.id, p]))
    const mergedItems = new Map<string, PurchaseOrderItem>()

    for (const line of input.items) {
      const product = productMap.get(line.productId)
      if (!product) {
        return {
          ok: false,
          error: 'One or more selected products no longer exist in inventory.',
        }
      }
      if (!isValidPositiveQty(line.orderedQty, line.unit)) {
        return {
          ok: false,
          error: `Ordered quantity for "${product.name}" (${line.unit}) must be greater than 0.`,
        }
      }
      if (Number.isNaN(line.purchasePrice) || line.purchasePrice < 0) {
        return {
          ok: false,
          error: `Purchase price for "${product.name}" must be 0 or greater.`,
        }
      }

      const existing = mergedItems.get(product.id)
      if (existing) {
        const combinedQty = roundQty(existing.orderedQty + line.orderedQty)
        mergedItems.set(product.id, {
          ...existing,
          orderedQty: combinedQty,
          purchasePrice: line.purchasePrice,
          unit: line.unit,
          lineTotal: Math.round(combinedQty * line.purchasePrice * 100) / 100,
        })
      } else {
        const cleanQty = roundQty(line.orderedQty)
        mergedItems.set(product.id, {
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          unit: line.unit,
          orderedQty: cleanQty,
          receivedQty: 0,
          purchasePrice: line.purchasePrice,
          lineTotal: Math.round(cleanQty * line.purchasePrice * 100) / 100,
        })
      }
    }

    const poItems = Array.from(mergedItems.values())
    const totalCost =
      Math.round(poItems.reduce((sum, item) => sum + item.lineTotal, 0) * 100) / 100

    const existingNums = latestSnapshot.purchaseOrders
      .map((po) => Number(po.id.replace('#PO-', '')))
      .filter((n) => Number.isFinite(n))
    const nextNum = existingNums.length > 0 ? Math.max(...existingNums) + 1 : 2001
    let poId = `#PO-${nextNum}`
    if (latestSnapshot.purchaseOrders.some((po) => po.id === poId)) {
      poId = `#PO-${Date.now()}`
    }

    const newPO: PurchaseOrder = {
      id: poId,
      date: new Date().toISOString().slice(0, 10),
      supplierId: supplier.id,
      supplierName: supplier.name,
      supplierPhone: supplier.phone,
      supplierEmail: supplier.email,
      supplierAddress: supplier.address,
      items: poItems,
      totalCost,
      status: input.status,
      paymentStatus: input.paymentStatus,
      ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
      receivedReceipts: [],
    }

    const nextPOs = [newPO, ...latestSnapshot.purchaseOrders]
    stateRef.current = { ...latestSnapshot, purchaseOrders: nextPOs }
    writePurchasesStorage({
      suppliers: latestSnapshot.suppliers,
      purchaseOrders: nextPOs,
    })

    // Creating a Draft or Ordered PO does NOT increase inventory stock.
    setState((prev) => ({
      ...prev,
      purchaseOrders: [newPO, ...prev.purchaseOrders],
    }))

    return { ok: true, purchaseOrder: newPO }
  }

  const markPurchaseOrdered = (id: string) => {
    setState((prev) => ({
      ...prev,
      purchaseOrders: prev.purchaseOrders.map((po) =>
        po.id === id && po.status === 'Draft'
          ? { ...po, status: 'Ordered' }
          : po
      ),
    }))
  }

  const updatePurchasePaymentStatus = (
    id: string,
    paymentStatus: PurchasePaymentStatus
  ) => {
    setState((prev) => ({
      ...prev,
      purchaseOrders: prev.purchaseOrders.map((po) =>
        po.id === id ? { ...po, paymentStatus } : po
      ),
    }))
  }

  const deletePurchaseOrder = (id: string) => {
    setState((prev) => ({
      ...prev,
      purchaseOrders: prev.purchaseOrders.filter((po) => po.id !== id),
    }))
  }

  const receivePurchaseGoods = (
    input: ReceiveGoodsInput
  ): ReceiveGoodsResult => {
    const latestSnapshot = readLatestSnapshot()
    const outcome = validateAndApplyReceive(latestSnapshot, input)

    if ('error' in outcome) {
      return { ok: false, error: outcome.error }
    }

    stateRef.current = outcome.nextState
    writeCoreStorage(outcome.nextState)
    writePurchasesStorage(outcome.nextState)

    setState((prev) => {
      const target = prev.purchaseOrders.find(
        (po) => po.id === input.purchaseOrderId
      )
      if (!target || target.receivedReceipts.includes(input.receiptToken)) {
        return prev
      }
      const atomicCheck = validateAndApplyReceive(prev, input)
      if ('error' in atomicCheck) {
        return prev
      }
      return atomicCheck.nextState
    })

    return {
      ok: true,
      purchaseOrder: outcome.purchaseOrder,
      receivedUnits: outcome.receivedUnits,
    }
  }

  const addOrder = (order: Omit<Order, 'id'>): Order => {
    const nextNum = 1024 + stateRef.current.orders.length + Math.floor(Math.random() * 10)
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
    const fresh = defaultState()
    stateRef.current = fresh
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
