import { useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Modal } from '../components/Modal'
import { useBizFlow } from '../context/bizFlowStore'
import { useToast } from '../context/toastStore'
import { formatINR, getProductUnit } from '../data/initialData'
import type {
  ProductUnit,
  PurchaseOrder,
  PurchaseOrderStatus,
  PurchasePaymentStatus,
  Supplier,
} from '../types/bizflow'
import {
  MAX_NUMERIC_VALUE,
  blockInvalidNumberKeys,
  sanitizeUserError,
  validateNumberInput,
} from '../utils/validation'

type PurchasesTab = 'orders' | 'alerts' | 'suppliers'

interface SupplierFormState {
  name: string
  phone: string
  email: string
  address: string
}

const EMPTY_SUPPLIER: SupplierFormState = {
  name: '',
  phone: '',
  email: '',
  address: '',
}

interface DraftPOLine {
  lineId: string
  productId: string
  unit: ProductUnit
  orderedQty: string
  purchasePrice: string
}

const UNITS: ProductUnit[] = ['piece', 'kg', 'litre']

function getPOStatusClass(status: PurchaseOrderStatus): string {
  if (status === 'Received') return 'completed'
  if (status === 'Partially Received') return 'processing'
  if (status === 'Ordered') return 'pending'
  return 'draft'
}

export function PurchasesPage() {
  const {
    currentUser,
    products,
    suppliers,
    purchaseOrders,
    settings,
    addSupplier,
    updateSupplier,
    deleteSupplier,
    createPurchaseOrder,
    markPurchaseOrdered,
    updatePurchasePaymentStatus,
    deletePurchaseOrder,
    receivePurchaseGoods,
  } = useBizFlow()
  const toast = useToast()
  const isAdmin = currentUser?.role === 'ADMIN'

  const [activeTab, setActiveTab] = useState<PurchasesTab>('orders')
  const [poSearch, setPoSearch] = useState('')
  const [poStatusFilter, setPoStatusFilter] = useState<'All' | PurchaseOrderStatus>('All')
  const [supplierSearch, setSupplierSearch] = useState('')
  const [bannerMessage, setBannerMessage] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [poToDelete, setPoToDelete] = useState<PurchaseOrder | null>(null)
  const [supplierToDelete, setSupplierToDelete] = useState<Supplier | null>(null)

  // Supplier Modal
  const [isSupplierModalOpen, setIsSupplierModalOpen] = useState(false)
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null)
  const [supplierForm, setSupplierForm] = useState<SupplierFormState>(EMPTY_SUPPLIER)
  const [supplierError, setSupplierError] = useState<string | null>(null)

  // Create PO Modal
  const [isCreatePOOpen, setIsCreatePOOpen] = useState(false)
  const [poSupplierId, setPoSupplierId] = useState(suppliers[0]?.id ?? '')
  const [poStatus, setPoStatus] = useState<'Ordered' | 'Draft'>('Ordered')
  const [poPaymentStatus, setPoPaymentStatus] =
    useState<PurchasePaymentStatus>('Unpaid')
  const [poNotes, setPoNotes] = useState('')
  const [poLines, setPoLines] = useState<DraftPOLine[]>([])
  const [poError, setPoError] = useState<string | null>(null)

  // Receive Goods Modal
  const [receivingPO, setReceivingPO] = useState<PurchaseOrder | null>(null)
  const [receiveQuantities, setReceiveQuantities] = useState<Record<string, string>>({})
  const [receiveToken, setReceiveToken] = useState('')
  const [receiveError, setReceiveError] = useState<string | null>(null)

  // Receipt Modal
  const [receiptPO, setReceiptPO] = useState<PurchaseOrder | null>(null)

  const idCounterRef = useRef(1)

  const showNotice = (msg: string) => {
    setBannerMessage(msg)
  }

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  )

  const incomingByProduct = useMemo(() => {
    const map = new Map<string, number>()
    purchaseOrders.forEach((po) => {
      if (po.status !== 'Ordered' && po.status !== 'Partially Received') return
      po.items.forEach((item) => {
        const remaining = Math.max(0, item.orderedQty - item.receivedQty)
        map.set(item.productId, (map.get(item.productId) ?? 0) + remaining)
      })
    })
    return map
  }, [purchaseOrders])

  const lowStockSuggestions = useMemo(() => {
    const targetStock = Math.max(settings.lowStockThreshold * 3, 25)
    return products
      .filter((p) => p.stock < settings.lowStockThreshold)
      .map((product) => {
        const incomingQty = incomingByProduct.get(product.id) ?? 0
        const suggestedQty = Math.max(0, targetStock - (product.stock + incomingQty))
        const defaultCost =
          product.purchaseCost ?? Math.max(1, Math.round(product.price * 0.6))
        return {
          product,
          incomingQty,
          targetStock,
          suggestedQty,
          defaultCost,
        }
      })
  }, [products, settings.lowStockThreshold, incomingByProduct])

  const summary = useMemo(() => {
    const openOrders = purchaseOrders.filter(
      (po) => po.status === 'Ordered' || po.status === 'Partially Received'
    ).length
    const draftOrders = purchaseOrders.filter((po) => po.status === 'Draft').length
    const totalSpend = purchaseOrders
      .filter((po) => po.status !== 'Draft')
      .reduce((sum, po) => sum + po.totalCost, 0)
    return {
      totalPOs: purchaseOrders.length,
      openOrders,
      draftOrders,
      lowStockCount: lowStockSuggestions.length,
      totalSpend,
    }
  }, [purchaseOrders, lowStockSuggestions.length])

  const filteredPOs = useMemo(() => {
    const q = poSearch.trim().toLowerCase()
    return purchaseOrders.filter((po) => {
      const matchesStatus =
        poStatusFilter === 'All' || po.status === poStatusFilter
      const matchesQuery =
        !q ||
        po.id.toLowerCase().includes(q) ||
        po.supplierName.toLowerCase().includes(q) ||
        po.items.some(
          (i) =>
            i.productName.toLowerCase().includes(q) ||
            i.sku.toLowerCase().includes(q)
        )
      return matchesStatus && matchesQuery
    })
  }, [purchaseOrders, poSearch, poStatusFilter])

  const filteredSuppliers = useMemo(() => {
    const q = supplierSearch.trim().toLowerCase()
    return suppliers.filter(
      (s) =>
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        s.address.toLowerCase().includes(q)
    )
  }, [suppliers, supplierSearch])

  const poDraftTotal = useMemo(() => {
    return poLines.reduce((sum, line) => {
      const qty = Number(line.orderedQty)
      const price = Number(line.purchasePrice)
      if (Number.isNaN(qty) || Number.isNaN(price) || qty < 0 || price < 0) {
        return sum
      }
      return sum + qty * price
    }, 0)
  }, [poLines])

  // Supplier Handlers
  const openAddSupplier = () => {
    setEditingSupplier(null)
    setSupplierForm(EMPTY_SUPPLIER)
    setSupplierError(null)
    setIsSupplierModalOpen(true)
  }

  const openEditSupplier = (supplier: Supplier) => {
    setEditingSupplier(supplier)
    setSupplierForm({
      name: supplier.name,
      phone: supplier.phone,
      email: supplier.email,
      address: supplier.address,
    })
    setSupplierError(null)
    setIsSupplierModalOpen(true)
  }

  const handleSaveSupplier = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const name = supplierForm.name.trim()
    const phone = supplierForm.phone.trim()
    const email = supplierForm.email.trim()
    const address = supplierForm.address.trim()

    if (!name || !phone || !email || !address) {
      setSupplierError('Name, phone, email, and address are all required.')
      return
    }

    const payload = { name, phone, email, address }
    setIsSubmitting(true)
    setSupplierError(null)
    try {
      if (editingSupplier) {
        await updateSupplier(editingSupplier.id, payload)
        showNotice(`Updated supplier "${name}".`)
      } else {
        const created = await addSupplier(payload)
        setPoSupplierId(created.id)
        showNotice(`Added supplier "${name}".`)
      }
      setIsSupplierModalOpen(false)
    } catch (err) {
      setSupplierError(
        err instanceof Error ? err.message : 'Unable to save supplier.'
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  // Create PO Handlers
  const buildDraftLine = (
    productId: string,
    qty?: number,
    cost?: number
  ): DraftPOLine => {
    const product = productMap.get(productId) ?? products[0]
    const defaultPrice =
      cost ??
      product?.purchaseCost ??
      (product ? Math.max(1, Math.round(product.price * 0.6)) : 0)
    return {
      lineId: `line-${idCounterRef.current++}`,
      productId: product?.id ?? '',
      unit: product ? getProductUnit(product) : 'piece',
      orderedQty: String(qty ?? 10),
      purchasePrice: String(defaultPrice),
    }
  }

  const openCreatePOModal = (
    preselectedItems?: Array<{ productId: string; qty: number; cost: number }>
  ) => {
    setPoSupplierId(suppliers[0]?.id ?? '')
    setPoStatus('Ordered')
    setPoPaymentStatus('Unpaid')
    setPoNotes('')
    setPoError(null)

    if (preselectedItems && preselectedItems.length > 0) {
      setPoLines(
        preselectedItems.map((item) =>
          buildDraftLine(item.productId, item.qty, item.cost)
        )
      )
    } else if (products.length > 0) {
      setPoLines([buildDraftLine(products[0].id)])
    } else {
      setPoLines([])
    }

    setIsCreatePOOpen(true)
  }

  const handleAddPOLine = () => {
    if (products.length === 0) return
    const usedIds = new Set(poLines.map((l) => l.productId))
    const nextProd = products.find((p) => !usedIds.has(p.id)) ?? products[0]
    setPoLines((prev) => [...prev, buildDraftLine(nextProd.id)])
  }

  const handleChangePOLineProduct = (lineId: string, newProductId: string) => {
    const prod = productMap.get(newProductId)
    const defaultPrice =
      prod?.purchaseCost ??
      (prod ? Math.max(1, Math.round(prod.price * 0.6)) : 0)
    setPoLines((prev) =>
      prev.map((line) =>
        line.lineId === lineId
          ? {
              ...line,
              productId: newProductId,
              unit: prod ? getProductUnit(prod) : line.unit,
              purchasePrice: String(defaultPrice),
            }
          : line
      )
    )
  }

  const handleCreatePOSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setPoError(null)

    if (!poSupplierId) {
      setPoError('Please select a supplier (or add one first).')
      return
    }
    if (poLines.length === 0) {
      setPoError('Add at least one inventory product line item.')
      return
    }

    const parsedItems: Array<{
      productId: string
      unit: ProductUnit
      orderedQty: number
      purchasePrice: number
    }> = []

    for (let i = 0; i < poLines.length; i += 1) {
      const line = poLines[i]
      const decimals = line.unit === 'piece' ? 0 : 3
      const qtyCheck = validateNumberInput(line.orderedQty, {
        fieldName: `Line ${i + 1} quantity`,
        min: line.unit === 'piece' ? 1 : 0.001,
        maxDecimals: decimals,
        integerOnly: line.unit === 'piece',
      })
      if (!qtyCheck.ok) {
        setPoError(qtyCheck.error)
        toast.warning(qtyCheck.error)
        return
      }
      const priceCheck = validateNumberInput(line.purchasePrice, {
        fieldName: `Line ${i + 1} purchase price`,
        min: 0,
        maxDecimals: 2,
      })
      if (!priceCheck.ok) {
        setPoError(priceCheck.error)
        toast.warning(priceCheck.error)
        return
      }
      parsedItems.push({
        productId: line.productId,
        unit: line.unit,
        orderedQty: qtyCheck.value,
        purchasePrice: priceCheck.value,
      })
    }

    setIsSubmitting(true)
    try {
      const result = await createPurchaseOrder({
        supplierId: poSupplierId,
        status: poStatus,
        paymentStatus: poPaymentStatus,
        notes: poNotes.trim() || undefined,
        items: parsedItems,
      })

      if (!result.ok) {
        setPoError(result.error)
        return
      }

      setIsCreatePOOpen(false)
      setActiveTab('orders')
      showNotice(
        `Created ${result.purchaseOrder.id} (${result.purchaseOrder.status}) for ${result.purchaseOrder.supplierName}. Inventory stock was not changed yet.`
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  // Receive Goods Handlers
  const openReceiveModal = (po: PurchaseOrder) => {
    setReceivingPO(po)
    const initialMap: Record<string, string> = {}
    po.items.forEach((item) => {
      const remaining = Math.max(0, item.orderedQty - item.receivedQty)
      initialMap[item.productId] = String(remaining)
    })
    setReceiveQuantities(initialMap)
    setReceiveToken(`rcv-${Date.now()}-${idCounterRef.current++}`)
    setReceiveError(null)
  }

  const handleConfirmReceive = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!receivingPO) return
    setReceiveError(null)

    const quantities: Array<{ productId: string; receiveQty: number }> = []
    for (const item of receivingPO.items) {
      const remaining = Math.max(0, item.orderedQty - item.receivedQty)
      const rawVal = receiveQuantities[item.productId] ?? '0'
      const decimals = item.unit === 'piece' ? 0 : 3
      const check = validateNumberInput(rawVal, {
        fieldName: `Receive quantity for ${item.productName}`,
        min: 0,
        max: Math.min(MAX_NUMERIC_VALUE, remaining),
        maxDecimals: decimals,
        integerOnly: item.unit === 'piece',
      })
      if (!check.ok) {
        setReceiveError(check.error)
        toast.warning(check.error)
        return
      }
      quantities.push({
        productId: item.productId,
        receiveQty: check.value,
      })
    }

    setIsSubmitting(true)
    try {
      const result = await receivePurchaseGoods({
        purchaseOrderId: receivingPO.id,
        receiptToken: receiveToken,
        quantities,
      })

      if (!result.ok) {
        setReceiveError(result.error)
        return
      }

      setReceivingPO(null)
      showNotice(
        `Received ${result.receivedUnits} unit(s) on ${result.purchaseOrder.id} — status is now "${result.purchaseOrder.status}". Inventory stock and product purchase costs updated (selling prices unchanged).`
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <>
      <div className="local-storage-banner">
        <strong>Stock &amp; Supplier Sync:</strong> Suppliers, purchase orders, and stock receipts are saved automatically. Automated supplier messaging and online payments are not connected yet.
      </div>

      {actionError && (
        <div className="form-error api-status-banner" role="alert">
          <span>{actionError}</span>
          <button
            type="button"
            className="text-button"
            onClick={() => setActionError(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {bannerMessage && (
        <section className="panel sale-success-banner" role="status">
          <div>
            <span className="status completed">PURCHASE UPDATE</span>
            <p className="purchase-notice-text">{bannerMessage}</p>
          </div>
          <button
            type="button"
            className="text-button"
            onClick={() => setBannerMessage(null)}
          >
            Dismiss
          </button>
        </section>
      )}

      <section className="stats-grid">
        <article className="stat-card">
          <div className="stat-top">
            <span>Purchase Orders</span>
            <div className="stat-icon">📋</div>
          </div>
          <h2>{summary.totalPOs}</h2>
          <p>
            {summary.openOrders} open · {summary.draftOrders} draft
          </p>
        </article>
        <article className="stat-card">
          <div className="stat-top">
            <span>Low-Stock Alerts</span>
            <div className="stat-icon">⚠</div>
          </div>
          <h2>{summary.lowStockCount}</h2>
          <p>Below {settings.lowStockThreshold} units</p>
        </article>
        <article className="stat-card">
          <div className="stat-top">
            <span>Active Suppliers</span>
            <div className="stat-icon">🏭</div>
          </div>
          <h2>{suppliers.length}</h2>
          <p>Registered suppliers</p>
        </article>
        <article className="stat-card">
          <div className="stat-top">
            <span>Ordered Spend</span>
            <div className="stat-icon">₹</div>
          </div>
          <h2>{formatINR(summary.totalSpend)}</h2>
          <p>Excludes draft orders</p>
        </article>
      </section>

      <section className="panel report-controls-panel">
        <div className="page-toolbar no-margin">
          <div className="toolbar-filters">
            <button
              type="button"
              className={`tab-pill${activeTab === 'orders' ? ' active' : ''}`}
              onClick={() => setActiveTab('orders')}
            >
              Purchase Orders ({purchaseOrders.length})
            </button>
            <button
              type="button"
              className={`tab-pill${activeTab === 'alerts' ? ' active' : ''}`}
              onClick={() => setActiveTab('alerts')}
            >
              Low-Stock Alerts ({lowStockSuggestions.length})
            </button>
            <button
              type="button"
              className={`tab-pill${activeTab === 'suppliers' ? ' active' : ''}`}
              onClick={() => setActiveTab('suppliers')}
            >
              Suppliers ({suppliers.length})
            </button>
          </div>

          <div className="toolbar-actions-right">
            <button
              type="button"
              className="secondary-btn"
              onClick={openAddSupplier}
            >
              + Add Supplier
            </button>
            <button
              type="button"
              className="primary-btn"
              onClick={() => openCreatePOModal()}
            >
              + Create Purchase Order
            </button>
          </div>
        </div>
      </section>

      {activeTab === 'orders' && (
        <section className="panel">
          <div className="page-toolbar">
            <div className="toolbar-filters">
              <input
                type="search"
                className="form-input toolbar-search"
                placeholder="Search PO ID, supplier, product, or SKU..."
                value={poSearch}
                onChange={(e) => setPoSearch(e.target.value)}
                aria-label="Search purchase orders"
              />
              <select
                className="form-select"
                value={poStatusFilter}
                onChange={(e) =>
                  setPoStatusFilter(
                    e.target.value as 'All' | PurchaseOrderStatus
                  )
                }
                aria-label="Filter purchase orders by status"
              >
                <option value="All">All PO Statuses</option>
                <option value="Draft">Draft</option>
                <option value="Ordered">Ordered</option>
                <option value="Partially Received">Partially Received</option>
                <option value="Received">Received</option>
              </select>
            </div>
          </div>

          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>PO ID</th>
                  <th>DATE</th>
                  <th>SUPPLIER</th>
                  <th>ITEMS</th>
                  <th>ORDERED / RECEIVED</th>
                  <th>TOTAL COST</th>
                  <th>PO STATUS</th>
                  <th>PAYMENT STATUS</th>
                  <th>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {filteredPOs.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="empty-table-cell">
                      No purchase orders match your filters.
                    </td>
                  </tr>
                ) : (
                  filteredPOs.map((po) => {
                    const totalOrdered = po.items.reduce(
                      (s, item) => s + item.orderedQty,
                      0
                    )
                    const totalReceived = po.items.reduce(
                      (s, item) => s + item.receivedQty,
                      0
                    )
                    const canReceive =
                      po.status === 'Ordered' ||
                      po.status === 'Partially Received'

                    return (
                      <tr key={po.id}>
                        <td>
                          <strong>{po.id}</strong>
                        </td>
                        <td>{po.date}</td>
                        <td>{po.supplierName}</td>
                        <td className="po-items-cell">
                          {po.items
                            .map(
                              (i) =>
                                `${i.productName} (${i.orderedQty} ${i.unit})`
                            )
                            .join(', ')}
                        </td>
                        <td>
                          {totalReceived} / {totalOrdered}
                        </td>
                        <td>
                          <strong>{formatINR(po.totalCost)}</strong>
                        </td>
                        <td>
                          <span className={`status ${getPOStatusClass(po.status)}`}>
                            {po.status}
                          </span>
                        </td>
                        <td>
                          <select
                            className="form-select po-payment-select"
                            value={po.paymentStatus}
                            onChange={(e) => {
                              setActionError(null)
                              void updatePurchasePaymentStatus(
                                po.id,
                                e.target.value as PurchasePaymentStatus
                              ).catch((err: unknown) =>
                                setActionError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Unable to update payment status.'
                                )
                              )
                            }}
                            aria-label={`Payment status for ${po.id}`}
                          >
                            <option value="Unpaid">Unpaid</option>
                            <option value="Partial">Partial</option>
                            <option value="Paid (Recorded Locally)">
                              Paid (Recorded Locally)
                            </option>
                          </select>
                        </td>
                        <td>
                          <div className="table-actions">
                            {po.status === 'Draft' && (
                              <button
                                type="button"
                                className="action-btn edit-btn"
                                onClick={() => {
                                  setActionError(null)
                                  void markPurchaseOrdered(po.id)
                                    .then(() =>
                                      showNotice(
                                        `${po.id} marked as Ordered. Stock will update once goods are received.`
                                      )
                                    )
                                    .catch((err: unknown) =>
                                      setActionError(
                                        err instanceof Error
                                          ? err.message
                                          : 'Unable to mark order.'
                                      )
                                    )
                                }}
                              >
                                Mark Ordered
                              </button>
                            )}
                            {canReceive && (
                              <button
                                type="button"
                                className="action-btn receive-btn"
                                onClick={() => openReceiveModal(po)}
                              >
                                Receive Goods
                              </button>
                            )}
                            <button
                              type="button"
                              className="action-btn edit-btn"
                              onClick={() => setReceiptPO(po)}
                            >
                              Receipt
                            </button>
                            {isAdmin && po.status === 'Draft' && (
                              <button
                                type="button"
                                className="action-btn delete-btn"
                                onClick={() => setPoToDelete(po)}
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {activeTab === 'alerts' && (
        <section className="panel">
          <div className="page-toolbar">
            <div>
              <h3>Low-Stock Alerts &amp; Suggested Reorder Quantities</h3>
              <p className="subtle-inline-text">
                Products below your threshold ({settings.lowStockThreshold} units), adjusted for open incoming purchase orders.
              </p>
            </div>
            {lowStockSuggestions.some((item) => item.suggestedQty > 0) && (
              <button
                type="button"
                className="primary-btn"
                onClick={() =>
                  openCreatePOModal(
                    lowStockSuggestions
                      .filter((item) => item.suggestedQty > 0)
                      .map((item) => ({
                        productId: item.product.id,
                        qty: item.suggestedQty,
                        cost: item.defaultCost,
                      }))
                  )
                }
              >
                + Reorder All Low-Stock Items
              </button>
            )}
          </div>

          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>PRODUCT</th>
                  <th>SKU</th>
                  <th>CURRENT STOCK</th>
                  <th>INCOMING (OPEN PO)</th>
                  <th>SUGGESTED REORDER</th>
                  <th>LAST / EST. COST</th>
                  <th>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {lowStockSuggestions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="empty-table-cell">
                      All products are currently stocked at or above {settings.lowStockThreshold} units.
                    </td>
                  </tr>
                ) : (
                  lowStockSuggestions.map(
                    ({
                      product,
                      incomingQty,
                      suggestedQty,
                      defaultCost,
                    }) => {
                      const unit = getProductUnit(product)
                      return (
                        <tr key={product.id}>
                          <td>
                            <strong>{product.name}</strong>
                          </td>
                          <td>
                            <code className="sku-badge">{product.sku}</code>
                          </td>
                          <td>
                            <span
                              className={`status ${
                                product.stock === 0 ? 'out-of-stock' : 'pending'
                              }`}
                            >
                              {product.stock} {unit}
                            </span>
                          </td>
                          <td>
                            {incomingQty} {unit}
                          </td>
                          <td>
                            <strong>
                              {suggestedQty > 0
                                ? `${suggestedQty} ${unit}`
                                : 'Covered by open PO'}
                            </strong>
                          </td>
                          <td>
                            {formatINR(defaultCost)}
                            {unit !== 'piece' ? ` / ${unit}` : ''}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="primary-btn pos-add-btn"
                              onClick={() =>
                                openCreatePOModal([
                                  {
                                    productId: product.id,
                                    qty: Math.max(suggestedQty, 10),
                                    cost: defaultCost,
                                  },
                                ])
                              }
                            >
                              Create Reorder PO
                            </button>
                          </td>
                        </tr>
                      )
                    }
                  )
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {activeTab === 'suppliers' && (
        <section className="panel">
          <div className="page-toolbar">
            <div className="toolbar-filters">
              <input
                type="search"
                className="form-input toolbar-search"
                placeholder="Search supplier name, phone, email, or address..."
                value={supplierSearch}
                onChange={(e) => setSupplierSearch(e.target.value)}
                aria-label="Search suppliers"
              />
            </div>
            <button
              type="button"
              className="primary-btn"
              onClick={openAddSupplier}
            >
              + Add Supplier
            </button>
          </div>

          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>SUPPLIER NAME</th>
                  <th>PHONE</th>
                  <th>EMAIL</th>
                  <th>ADDRESS</th>
                  <th>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {filteredSuppliers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="empty-table-cell">
                      No suppliers found. Add a supplier to create purchase orders.
                    </td>
                  </tr>
                ) : (
                  filteredSuppliers.map((sup) => (
                    <tr key={sup.id}>
                      <td>
                        <strong>{sup.name}</strong>
                      </td>
                      <td>{sup.phone}</td>
                      <td>{sup.email}</td>
                      <td>{sup.address}</td>
                      <td>
                        <div className="table-actions">
                          <button
                            type="button"
                            className="action-btn edit-btn"
                            onClick={() => openEditSupplier(sup)}
                          >
                            Edit
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              className="action-btn delete-btn"
                              onClick={() => setSupplierToDelete(sup)}
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Supplier Add / Edit Modal */}
      <Modal
        isOpen={isSupplierModalOpen}
        title={editingSupplier ? 'Edit Supplier' : 'Add Supplier'}
        subtitle="Manage local vendor contact details (no automated messaging)."
        onClose={() => setIsSupplierModalOpen(false)}
      >
        <form className="modal-form" onSubmit={handleSaveSupplier}>
          {supplierError && <div className="form-error">{supplierError}</div>}

          <div className="form-field">
            <label htmlFor="sup-name">Supplier Name</label>
            <input
              id="sup-name"
              type="text"
              className="form-input"
              placeholder="e.g. Horizon Textiles Pvt. Ltd."
              value={supplierForm.name}
              onChange={(e) =>
                setSupplierForm((prev) => ({ ...prev, name: e.target.value }))
              }
              required
            />
          </div>

          <div className="form-row">
            <div className="form-field">
              <label htmlFor="sup-phone">Phone</label>
              <input
                id="sup-phone"
                type="text"
                className="form-input"
                placeholder="+91 98200 12345"
                value={supplierForm.phone}
                onChange={(e) =>
                  setSupplierForm((prev) => ({
                    ...prev,
                    phone: e.target.value,
                  }))
                }
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="sup-email">Email</label>
              <input
                id="sup-email"
                type="email"
                className="form-input"
                placeholder="orders@supplier.in"
                value={supplierForm.email}
                onChange={(e) =>
                  setSupplierForm((prev) => ({
                    ...prev,
                    email: e.target.value,
                  }))
                }
                required
              />
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="sup-address">Address</label>
            <input
              id="sup-address"
              type="text"
              className="form-input"
              placeholder="Warehouse / billing street address"
              value={supplierForm.address}
              onChange={(e) =>
                setSupplierForm((prev) => ({
                  ...prev,
                  address: e.target.value,
                }))
              }
              required
            />
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="secondary-btn"
              onClick={() => setIsSupplierModalOpen(false)}
            >
              Cancel
            </button>
            <button type="submit" className="primary-btn" disabled={isSubmitting}>
              {isSubmitting
                ? 'Saving...'
                : editingSupplier
                  ? 'Save Supplier'
                  : 'Add Supplier'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Create Purchase Order Modal */}
      <Modal
        isOpen={isCreatePOOpen}
        title="Create Purchase Order"
        subtitle="Select a supplier and add inventory items. Stock increases only when goods are received."
        onClose={() => setIsCreatePOOpen(false)}
      >
        <form className="modal-form po-modal-form" onSubmit={handleCreatePOSubmit}>
          {poError && <div className="form-error">{poError}</div>}

          <div className="form-row">
            <div className="form-field">
              <label htmlFor="po-supplier">Supplier</label>
              <select
                id="po-supplier"
                className="form-select full-width"
                value={poSupplierId}
                onChange={(e) => setPoSupplierId(e.target.value)}
                required
              >
                {suppliers.length === 0 ? (
                  <option value="">No suppliers available</option>
                ) : (
                  suppliers.map((sup) => (
                    <option key={sup.id} value={sup.id}>
                      {sup.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="po-initial-status">Initial Status</label>
              <select
                id="po-initial-status"
                className="form-select full-width"
                value={poStatus}
                onChange={(e) =>
                  setPoStatus(e.target.value as 'Ordered' | 'Draft')
                }
              >
                <option value="Ordered">Ordered</option>
                <option value="Draft">Draft</option>
              </select>
            </div>
          </div>

          <div className="form-row">
            <div className="form-field">
              <label htmlFor="po-pay-status">Payment Status (Local Record)</label>
              <select
                id="po-pay-status"
                className="form-select full-width"
                value={poPaymentStatus}
                onChange={(e) =>
                  setPoPaymentStatus(e.target.value as PurchasePaymentStatus)
                }
              >
                <option value="Unpaid">Unpaid</option>
                <option value="Partial">Partial</option>
                <option value="Paid (Recorded Locally)">
                  Paid (Recorded Locally)
                </option>
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="po-notes">Notes (optional)</label>
              <input
                id="po-notes"
                type="text"
                className="form-input"
                placeholder="e.g. Monthly restock batch"
                value={poNotes}
                onChange={(e) => setPoNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="po-lines-header">
            <label className="pos-section-label">Order Line Items</label>
            <button
              type="button"
              className="text-button"
              onClick={handleAddPOLine}
            >
              + Add Product Line
            </button>
          </div>

          <div className="po-lines-list">
            {poLines.map((line, index) => {
              const lineCost =
                (Number(line.orderedQty) || 0) *
                (Number(line.purchasePrice) || 0)
              return (
                <div key={line.lineId} className="po-line-card">
                  <div className="po-line-top">
                    <select
                      className="form-select full-width"
                      value={line.productId}
                      onChange={(e) =>
                        handleChangePOLineProduct(line.lineId, e.target.value)
                      }
                      aria-label={`Product for line ${index + 1}`}
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.sku} · Stock: {p.stock} {getProductUnit(p)})
                        </option>
                      ))}
                    </select>
                    {poLines.length > 1 && (
                      <button
                        type="button"
                        className="action-btn delete-btn"
                        onClick={() =>
                          setPoLines((prev) =>
                            prev.filter((item) => item.lineId !== line.lineId)
                          )
                        }
                      >
                        Remove
                      </button>
                    )}
                  </div>

                  <div className="po-line-fields">
                    <div className="form-field">
                      <label>Unit</label>
                      <select
                        className="form-select full-width"
                        value={line.unit}
                        onChange={(e) =>
                          setPoLines((prev) =>
                            prev.map((item) =>
                              item.lineId === line.lineId
                                ? {
                                    ...item,
                                    unit: e.target.value as ProductUnit,
                                  }
                                : item
                            )
                          )
                        }
                        aria-label={`Unit for line ${index + 1}`}
                      >
                        {UNITS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="form-field">
                      <label>Ordered Qty</label>
                      <input
                        type="number"
                        min={line.unit === 'piece' ? '1' : '0.001'}
                        max={MAX_NUMERIC_VALUE}
                        step={line.unit === 'piece' ? '1' : '0.1'}
                        placeholder="e.g. 10 (max 9,999,999)"
                        className="form-input"
                        onKeyDown={blockInvalidNumberKeys}
                        value={line.orderedQty}
                        onChange={(e) =>
                          setPoLines((prev) =>
                            prev.map((item) =>
                              item.lineId === line.lineId
                                ? { ...item, orderedQty: e.target.value }
                                : item
                            )
                          )
                        }
                        aria-label={`Ordered quantity for line ${index + 1}`}
                        required
                      />
                    </div>

                    <div className="form-field">
                      <label>Purchase Price (₹)</label>
                      <input
                        type="number"
                        min="0"
                        max={MAX_NUMERIC_VALUE}
                        step="0.01"
                        placeholder="e.g. 250.00 (max 9,999,999)"
                        className="form-input"
                        onKeyDown={blockInvalidNumberKeys}
                        value={line.purchasePrice}
                        onChange={(e) =>
                          setPoLines((prev) =>
                            prev.map((item) =>
                              item.lineId === line.lineId
                                ? { ...item, purchasePrice: e.target.value }
                                : item
                            )
                          )
                        }
                        aria-label={`Purchase price for line ${index + 1}`}
                        required
                      />
                    </div>
                  </div>
                  <div className="po-line-subtotal">
                    Line Total: <strong>{formatINR(lineCost)}</strong>
                  </div>
                </div>
              )
            })}
          </div>

          <div className="pos-totals">
            <div className="pos-total-row grand">
              <strong>Total Purchase Cost</strong>
              <strong>{formatINR(poDraftTotal)}</strong>
            </div>
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="secondary-btn"
              onClick={() => setIsCreatePOOpen(false)}
            >
              Cancel
            </button>
            <button type="submit" className="primary-btn" disabled={isSubmitting}>
              {isSubmitting
                ? 'Creating...'
                : poStatus === 'Draft'
                  ? 'Save Draft PO'
                  : 'Create Purchase Order'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Receive Goods Modal */}
      <Modal
        isOpen={Boolean(receivingPO)}
        title={`Receive Goods · ${receivingPO?.id ?? ''}`}
        subtitle={
          receivingPO
            ? `Supplier: ${receivingPO.supplierName} · Enter quantities received now (supports partial receiving).`
            : undefined
        }
        onClose={() => setReceivingPO(null)}
      >
        {receivingPO && (
          <form className="modal-form" onSubmit={handleConfirmReceive}>
            {receiveError && <div className="form-error">{receiveError}</div>}

            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>PRODUCT</th>
                    <th>ORDERED</th>
                    <th>RECEIVED</th>
                    <th>REMAINING</th>
                    <th>RECEIVE NOW</th>
                  </tr>
                </thead>
                <tbody>
                  {receivingPO.items.map((item) => {
                    const remaining = Math.max(
                      0,
                      item.orderedQty - item.receivedQty
                    )
                    return (
                      <tr key={item.productId}>
                        <td>
                          <strong>{item.productName}</strong>
                          <div>
                            <small>
                              {item.sku} · {formatINR(item.purchasePrice)}/{item.unit}
                            </small>
                          </div>
                        </td>
                        <td>
                          {item.orderedQty} {item.unit}
                        </td>
                        <td>
                          {item.receivedQty} {item.unit}
                        </td>
                        <td>
                          <strong>
                            {remaining} {item.unit}
                          </strong>
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            max={Math.min(MAX_NUMERIC_VALUE, remaining)}
                            step={item.unit === 'piece' ? '1' : '0.1'}
                            className="qty-input receive-qty-input"
                            onKeyDown={blockInvalidNumberKeys}
                            value={receiveQuantities[item.productId] ?? '0'}
                            disabled={remaining === 0}
                            onChange={(e) =>
                              setReceiveQuantities((prev) => ({
                                ...prev,
                                [item.productId]: e.target.value,
                              }))
                            }
                            aria-label={`Receive quantity for ${item.productName}`}
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <p className="payment-mode-note">
              Confirming receipt adds the received quantities to Inventory stock and updates each product&apos;s purchase cost without changing selling prices. Duplicate receipts are automatically blocked.
            </p>

            <div className="modal-footer">
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setReceivingPO(null)}
              >
                Cancel
              </button>
              <button type="submit" className="primary-btn" disabled={isSubmitting}>
                {isSubmitting ? 'Confirming...' : 'Confirm Goods Receipt'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Purchase Order Receipt Modal */}
      <Modal
        isOpen={Boolean(receiptPO)}
        title={`Purchase Order Receipt ${receiptPO?.id ?? ''}`}
        subtitle={
          receiptPO
            ? `Issued ${receiptPO.date} · Local record only (no external supplier sync)`
            : undefined
        }
        onClose={() => setReceiptPO(null)}
      >
        {receiptPO && (
          <div className="receipt-body">
            <div className="receipt-status-box">
              <div>
                <small>Supplier</small>
                <strong>{receiptPO.supplierName}</strong>
                {receiptPO.supplierPhone && (
                  <div className="receipt-subline">{receiptPO.supplierPhone}</div>
                )}
                {receiptPO.supplierEmail && (
                  <div className="receipt-subline">{receiptPO.supplierEmail}</div>
                )}
                {receiptPO.supplierAddress && (
                  <div className="receipt-subline">{receiptPO.supplierAddress}</div>
                )}
              </div>
              <div>
                <small>PO Status / Payment</small>
                <span className={`status ${getPOStatusClass(receiptPO.status)}`}>
                  {receiptPO.status}
                </span>
                <div className="receipt-subline">{receiptPO.paymentStatus}</div>
              </div>
            </div>

            {receiptPO.notes && (
              <p className="receipt-ref">Notes: {receiptPO.notes}</p>
            )}

            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>ITEM</th>
                    <th>UNIT</th>
                    <th>ORDERED</th>
                    <th>RECEIVED</th>
                    <th>COST</th>
                    <th>TOTAL</th>
                  </tr>
                </thead>
                <tbody>
                  {receiptPO.items.map((item) => (
                    <tr key={item.productId}>
                      <td>
                        <strong>{item.productName}</strong>
                        <div>
                          <small>{item.sku}</small>
                        </div>
                      </td>
                      <td>{item.unit}</td>
                      <td>{item.orderedQty}</td>
                      <td>{item.receivedQty}</td>
                      <td>{formatINR(item.purchasePrice)}</td>
                      <td>
                        <strong>{formatINR(item.lineTotal)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="receipt-totals">
              <div className="receipt-total-row grand">
                <strong>Total Purchase Cost</strong>
                <strong>{formatINR(receiptPO.totalCost)}</strong>
              </div>
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="secondary-btn"
                onClick={() => window.print()}
              >
                Print Receipt
              </button>
              <button
                type="button"
                className="primary-btn"
                onClick={() => setReceiptPO(null)}
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        isOpen={Boolean(poToDelete)}
        title="Delete Draft Purchase Order"
        subtitle="Please confirm before deleting this draft order."
        onClose={() => setPoToDelete(null)}
      >
        <div className="modal-form">
          <p className="confirm-message">
            Remove draft purchase order <strong>{poToDelete?.id}</strong> for{' '}
            <strong>{poToDelete?.supplierName}</strong>? This action cannot be undone.
          </p>
          <div className="modal-footer">
            <button
              type="button"
              className="secondary-btn"
              onClick={() => setPoToDelete(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="danger-btn"
              onClick={() => {
                if (!poToDelete) return
                const targetId = poToDelete.id
                setPoToDelete(null)
                setActionError(null)
                void deletePurchaseOrder(targetId).catch((err: unknown) =>
                  setActionError(
                    sanitizeUserError(err, 'Unable to delete purchase order.')
                  )
                )
              }}
            >
              Delete Purchase Order
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={Boolean(supplierToDelete)}
        title="Delete Supplier"
        subtitle="Please confirm before removing this supplier."
        onClose={() => setSupplierToDelete(null)}
      >
        <div className="modal-form">
          <p className="confirm-message">
            Remove supplier <strong>{supplierToDelete?.name}</strong> from your directory?
          </p>
          <div className="modal-footer">
            <button
              type="button"
              className="secondary-btn"
              onClick={() => setSupplierToDelete(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="danger-btn"
              onClick={() => {
                if (!supplierToDelete) return
                const targetId = supplierToDelete.id
                setSupplierToDelete(null)
                setActionError(null)
                void deleteSupplier(targetId).catch((err: unknown) =>
                  setActionError(
                    sanitizeUserError(err, 'Unable to delete supplier.')
                  )
                )
              }}
            >
              Delete Supplier
            </button>
          </div>
        </div>
      </Modal>
    </>
  )
}
