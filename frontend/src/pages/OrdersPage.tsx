import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Modal } from '../components/Modal'
import { useBizFlow } from '../context/bizFlowStore'
import { useToast } from '../context/toastStore'
import { formatINR } from '../data/initialData'
import type { Order, OrderStatus } from '../types/bizflow'
import {
  blockInvalidNumberKeys,
  MAX_NUMERIC_VALUE,
  sanitizeUserError,
  validateNumberInput,
} from '../utils/validation'

export function OrdersPage() {
  const { currentUser, orders, products, customers, addOrder, updateOrder, updateOrderStatus, deleteOrder } =
    useBizFlow()
  const toast = useToast()
  const isAdmin = currentUser?.role === 'ADMIN'

  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState<'All' | OrderStatus>('All')
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingOrder, setEditingOrder] = useState<Order | null>(null)
  const [orderToDelete, setOrderToDelete] = useState<Order | null>(null)

  const [customerName, setCustomerName] = useState(customers[0]?.name ?? '')
  const [selectedProduct, setSelectedProduct] = useState(products[0]?.name ?? '')
  const [quantity, setQuantity] = useState('1')
  const [amountInput, setAmountInput] = useState('')
  const [status, setStatus] = useState<OrderStatus>('Pending')
  const [formError, setFormError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const filteredOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    return orders.filter((order) => {
      const matchesSearch =
        !q ||
        order.id.toLowerCase().includes(q) ||
        order.customer.toLowerCase().includes(q) ||
        order.product.toLowerCase().includes(q)
      const matchesStatus = statusFilter === 'All' || order.status === statusFilter
      return matchesSearch && matchesStatus
    })
  }, [orders, searchTerm, statusFilter])

  const summary = useMemo(() => {
    const totalRevenue = orders.reduce((sum, o) => sum + o.amount, 0)
    const completed = orders.filter((o) => o.status === 'Completed').length
    const pending = orders.filter((o) => o.status === 'Pending').length
    const processing = orders.filter((o) => o.status === 'Processing').length
    return { totalRevenue, completed, pending, processing }
  }, [orders])

  const openCreateModal = () => {
    const firstProd = products[0]
    setEditingOrder(null)
    setCustomerName(customers[0]?.name ?? '')
    setSelectedProduct(firstProd?.name ?? '')
    setQuantity('1')
    setAmountInput(firstProd ? String(firstProd.price) : '0')
    setStatus('Pending')
    setFormError(null)
    setIsModalOpen(true)
  }

  const openEditModal = (order: Order) => {
    setEditingOrder(order)
    setCustomerName(order.customer)
    setSelectedProduct(order.product)
    setQuantity(String(order.quantity))
    setAmountInput(String(order.amount))
    setStatus(order.status)
    setFormError(null)
    setIsModalOpen(true)
  }

  const handleSaveOrder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmedCustomer = customerName.trim()
    const trimmedProduct = selectedProduct.trim()

    if (!trimmedCustomer) {
      setFormError('Please enter or pick a customer name.')
      return
    }
    if (!trimmedProduct) {
      setFormError('Please select a product.')
      return
    }

    const qtyCheck = validateNumberInput(quantity, {
      fieldName: 'Quantity',
      min: 1,
      max: MAX_NUMERIC_VALUE,
      maxDecimals: 0,
      integerOnly: true,
    })
    if (!qtyCheck.ok) {
      setFormError(qtyCheck.error)
      return
    }

    const matchedProduct = products.find((p) => p.name === trimmedProduct)
    const fallbackAmount = (matchedProduct?.price ?? 0) * qtyCheck.value
    const amountRaw = amountInput.trim() ? amountInput : String(fallbackAmount)
    const amountCheck = validateNumberInput(amountRaw, {
      fieldName: 'Order amount',
      min: 0,
      max: MAX_NUMERIC_VALUE,
      maxDecimals: 2,
    })
    if (!amountCheck.ok) {
      setFormError(amountCheck.error)
      return
    }

    const today = editingOrder?.date ?? new Date().toISOString().slice(0, 10)

    setIsSubmitting(true)
    setFormError(null)
    try {
      if (editingOrder) {
        await updateOrder(editingOrder.id, {
          customer: trimmedCustomer,
          product: trimmedProduct,
          quantity: qtyCheck.value,
          amount: amountCheck.value,
          status,
          date: today,
        })
      } else {
        await addOrder({
          customer: trimmedCustomer,
          product: trimmedProduct,
          quantity: qtyCheck.value,
          amount: amountCheck.value,
          status,
          date: today,
        })
      }
      setIsModalOpen(false)
      setEditingOrder(null)
    } catch (err) {
      const msg = sanitizeUserError(err, 'Unable to save order.')
      setFormError(msg)
      toast.error(msg)
    } finally {
      setIsSubmitting(false)
    }
  }

  const confirmDeleteOrder = async () => {
    if (!orderToDelete) return
    setIsSubmitting(true)
    setActionError(null)
    try {
      await deleteOrder(orderToDelete.id)
      setOrderToDelete(null)
    } catch (err) {
      const msg = sanitizeUserError(err, 'Unable to remove order.')
      setActionError(msg)
      toast.error(msg)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <>
      <section className="stats-grid">
        <article className="stat-card">
          <div className="stat-top">
            <span>Total Orders</span>
            <div className="stat-icon">▤</div>
          </div>
          <h2>{orders.length}</h2>
          <p>Recorded orders</p>
        </article>
        <article className="stat-card">
          <div className="stat-top">
            <span>Completed</span>
            <div className="stat-icon">✓</div>
          </div>
          <h2>{summary.completed}</h2>
          <p>Fulfilled successfully</p>
        </article>
        <article className="stat-card">
          <div className="stat-top">
            <span>In Progress</span>
            <div className="stat-icon">⏳</div>
          </div>
          <h2>{summary.pending + summary.processing}</h2>
          <p>{summary.pending} pending · {summary.processing} processing</p>
        </article>
        <article className="stat-card">
          <div className="stat-top">
            <span>Order Revenue</span>
            <div className="stat-icon">₹</div>
          </div>
          <h2>{formatINR(summary.totalRevenue)}</h2>
          <p>Combined order total</p>
        </article>
      </section>

      <section className="panel">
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
        <div className="page-toolbar">
          <div className="toolbar-filters">
            <input
              type="search"
              className="form-input toolbar-search"
              placeholder="Search order ID, customer, or product..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              aria-label="Search orders"
            />
            <select
              className="form-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'All' | OrderStatus)}
              aria-label="Filter orders by status"
            >
              <option value="All">All Statuses</option>
              <option value="Completed">Completed</option>
              <option value="Processing">Processing</option>
              <option value="Pending">Pending</option>
            </select>
          </div>
          <button type="button" className="primary-btn" onClick={openCreateModal}>
            + Create Order
          </button>
        </div>

        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>ORDER ID</th>
                <th>CUSTOMER</th>
                <th>PRODUCT</th>
                <th>QTY</th>
                <th>AMOUNT</th>
                <th>DATE</th>
                <th>STATUS</th>
                <th>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="empty-table-cell">
                    {orders.length === 0
                      ? 'No orders yet. Click "+ Create Order" above to record your first customer order (starting at ODR-0001).'
                      : 'No orders match your search or status filter.'}
                  </td>
                </tr>
              ) : (
                filteredOrders.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <strong>{order.id}</strong>
                    </td>
                    <td>{order.customer}</td>
                    <td>{order.product}</td>
                    <td>{order.quantity}</td>
                    <td>
                      <strong>{formatINR(order.amount)}</strong>
                    </td>
                    <td>{order.date}</td>
                    <td>
                      <select
                        className={`status-select ${order.status.toLowerCase()}`}
                        value={order.status}
                        onChange={(e) => {
                          setActionError(null)
                          void updateOrderStatus(
                            order.id,
                            e.target.value as OrderStatus
                          ).catch((err: unknown) => {
                            const msg = sanitizeUserError(err, 'Unable to update order status.')
                            setActionError(msg)
                            toast.error(msg)
                          })
                        }}
                        aria-label={`Change status for ${order.id}`}
                      >
                        <option value="Completed">Completed</option>
                        <option value="Processing">Processing</option>
                        <option value="Pending">Pending</option>
                      </select>
                    </td>
                    <td>
                      <div className="table-actions">
                        <button
                          type="button"
                          className="action-btn edit-btn"
                          onClick={() => openEditModal(order)}
                        >
                          Edit
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            className="action-btn delete-btn"
                            onClick={() => setOrderToDelete(order)}
                          >
                            Remove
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

      <Modal
        isOpen={isModalOpen}
        title={editingOrder ? `Edit Order ${editingOrder.id}` : 'Create New Order'}
        subtitle="Fill in the customer, item, quantity, and total amount (numbers up to 9,999,999)."
        onClose={() => {
          setIsModalOpen(false)
          setEditingOrder(null)
        }}
      >
        <form className="modal-form" onSubmit={handleSaveOrder}>
          {formError && <div className="form-error">{formError}</div>}

          <div className="form-field">
            <label htmlFor="order-customer">Customer Name</label>
            <input
              id="order-customer"
              type="text"
              className="form-input"
              list="customer-options"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Type or select customer name"
              required
            />
            <datalist id="customer-options">
              {customers.map((c) => (
                <option key={c.id} value={c.name} />
              ))}
            </datalist>
          </div>

          <div className="form-field">
            <label htmlFor="order-product">Product</label>
            <select
              id="order-product"
              className="form-select full-width"
              value={selectedProduct}
              onChange={(e) => {
                const nextName = e.target.value
                setSelectedProduct(nextName)
                const prod = products.find((p) => p.name === nextName)
                const qNum = Number(quantity)
                if (prod && Number.isFinite(qNum) && qNum > 0) {
                  setAmountInput(String(Math.round(prod.price * qNum * 100) / 100))
                }
              }}
            >
              {products.length === 0 ? (
                <option value="">Add a product in Inventory first</option>
              ) : (
                products.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name} ({formatINR(p.price)})
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="form-row">
            <div className="form-field">
              <label htmlFor="order-qty">Quantity</label>
              <input
                id="order-qty"
                type="number"
                min="1"
                max={MAX_NUMERIC_VALUE}
                step="1"
                className="form-input"
                placeholder="e.g. 2"
                value={quantity}
                onKeyDown={blockInvalidNumberKeys}
                onChange={(e) => {
                  const nextQty = e.target.value
                  setQuantity(nextQty)
                  const prod = products.find((p) => p.name === selectedProduct)
                  const qNum = Number(nextQty)
                  if (prod && Number.isFinite(qNum) && qNum > 0) {
                    setAmountInput(String(Math.round(prod.price * qNum * 100) / 100))
                  }
                }}
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="order-amount">Total Amount (₹)</label>
              <input
                id="order-amount"
                type="number"
                min="0"
                max={MAX_NUMERIC_VALUE}
                step="0.01"
                className="form-input"
                placeholder="e.g. 2998"
                value={amountInput}
                onKeyDown={blockInvalidNumberKeys}
                onChange={(e) => setAmountInput(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="order-status">Status</label>
            <select
              id="order-status"
              className="form-select full-width"
              value={status}
              onChange={(e) => setStatus(e.target.value as OrderStatus)}
            >
              <option value="Pending">Pending</option>
              <option value="Processing">Processing</option>
              <option value="Completed">Completed</option>
            </select>
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="secondary-btn"
              onClick={() => {
                setIsModalOpen(false)
                setEditingOrder(null)
              }}
            >
              Cancel
            </button>
            <button type="submit" className="primary-btn" disabled={isSubmitting}>
              {isSubmitting
                ? 'Saving...'
                : editingOrder
                  ? 'Save Changes'
                  : 'Create Order'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(orderToDelete)}
        title="Confirm Order Removal"
        subtitle="Please confirm before deleting this order."
        onClose={() => setOrderToDelete(null)}
      >
        <p className="confirm-text">
          Are you sure you want to delete order{' '}
          <strong>{orderToDelete?.id}</strong> for{' '}
          <strong>{orderToDelete?.customer}</strong>? This action cannot be undone.
        </p>
        <div className="modal-footer">
          <button
            type="button"
            className="secondary-btn"
            onClick={() => setOrderToDelete(null)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="danger-btn"
            disabled={isSubmitting}
            onClick={confirmDeleteOrder}
          >
            {isSubmitting ? 'Removing...' : 'Delete Order'}
          </button>
        </div>
      </Modal>
    </>
  )
}
