import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Modal } from '../components/Modal'
import { useBizFlow } from '../context/bizFlowStore'
import { formatINR } from '../data/initialData'
import type { OrderStatus } from '../types/bizflow'

export function OrdersPage() {
  const { currentUser, orders, products, customers, addOrder, updateOrderStatus, deleteOrder } =
    useBizFlow()
  const isAdmin = currentUser?.role === 'ADMIN'

  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState<'All' | OrderStatus>('All')
  const [isModalOpen, setIsModalOpen] = useState(false)

  const [customerName, setCustomerName] = useState(customers[0]?.name ?? '')
  const [selectedProduct, setSelectedProduct] = useState(products[0]?.name ?? '')
  const [quantity, setQuantity] = useState('1')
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
    setCustomerName(customers[0]?.name ?? '')
    setSelectedProduct(products[0]?.name ?? '')
    setQuantity('1')
    setStatus('Pending')
    setFormError(null)
    setIsModalOpen(true)
  }

  const handleCreateOrder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmedCustomer = customerName.trim()
    const qty = Number(quantity)

    if (!trimmedCustomer) {
      setFormError('Please enter or select a customer name.')
      return
    }
    if (!selectedProduct) {
      setFormError('Please select a product.')
      return
    }
    if (!Number.isInteger(qty) || qty <= 0) {
      setFormError('Quantity must be at least 1.')
      return
    }

    const matchedProduct = products.find((p) => p.name === selectedProduct)
    const unitPrice = matchedProduct?.price ?? 1499
    const today = new Date().toISOString().slice(0, 10)

    setIsSubmitting(true)
    setFormError(null)
    try {
      await addOrder({
        customer: trimmedCustomer,
        product: selectedProduct,
        quantity: qty,
        amount: unitPrice * qty,
        status,
        date: today,
      })
      setIsModalOpen(false)
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to create order.'
      )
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
                    No orders match your search criteria.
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
                          ).catch((err: unknown) =>
                            setActionError(
                              err instanceof Error
                                ? err.message
                                : 'Unable to update order status.'
                            )
                          )
                        }}
                        aria-label={`Change status for ${order.id}`}
                      >
                        <option value="Completed">Completed</option>
                        <option value="Processing">Processing</option>
                        <option value="Pending">Pending</option>
                      </select>
                    </td>
                    <td>
                      {isAdmin ? (
                        <button
                          type="button"
                          className="action-btn delete-btn"
                          onClick={() => {
                            setActionError(null)
                            void deleteOrder(order.id).catch((err: unknown) =>
                              setActionError(
                                err instanceof Error
                                  ? err.message
                                  : 'Unable to delete order.'
                              )
                            )
                          }}
                        >
                          Remove
                        </button>
                      ) : (
                        <span className="subtle-inline-text">—</span>
                      )}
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
        title="Create New Order"
        subtitle="Record a new customer order and calculate total automatically."
        onClose={() => setIsModalOpen(false)}
      >
        <form className="modal-form" onSubmit={handleCreateOrder}>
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
              placeholder="Enter customer name"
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
              onChange={(e) => setSelectedProduct(e.target.value)}
            >
              {products.map((p) => (
                <option key={p.id} value={p.name}>
                  {p.name} ({formatINR(p.price)})
                </option>
              ))}
            </select>
          </div>

          <div className="form-row">
            <div className="form-field">
              <label htmlFor="order-qty">Quantity</label>
              <input
                id="order-qty"
                type="number"
                min="1"
                className="form-input"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                required
              />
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
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="secondary-btn"
              onClick={() => setIsModalOpen(false)}
            >
              Cancel
            </button>
            <button type="submit" className="primary-btn" disabled={isSubmitting}>
              {isSubmitting ? 'Creating...' : 'Create Order'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  )
}
