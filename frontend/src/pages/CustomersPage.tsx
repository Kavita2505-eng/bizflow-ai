import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Modal } from '../components/Modal'
import { useBizFlow } from '../context/bizFlowStore'
import { formatINR } from '../data/initialData'
import type { Customer, CustomerSegment } from '../types/bizflow'

interface CustomerFormState {
  name: string
  email: string
  phone: string
  segment: CustomerSegment
  ordersCount: string
  totalSpent: string
}

const EMPTY_FORM: CustomerFormState = {
  name: '',
  email: '',
  phone: '',
  segment: 'New',
  ordersCount: '1',
  totalSpent: '0',
}

export function CustomersPage() {
  const { currentUser, customers, addCustomer, updateCustomer, deleteCustomer } = useBizFlow()
  const isAdmin = currentUser?.role === 'ADMIN'
  const [searchTerm, setSearchTerm] = useState('')
  const [segmentFilter, setSegmentFilter] = useState<'All' | CustomerSegment>('All')

  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null)
  const [formState, setFormState] = useState<CustomerFormState>(EMPTY_FORM)
  const [formError, setFormError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const filteredCustomers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    return customers.filter((c) => {
      const matchesSearch =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
      const matchesSegment = segmentFilter === 'All' || c.segment === segmentFilter
      return matchesSearch && matchesSegment
    })
  }, [customers, searchTerm, segmentFilter])

  const summary = useMemo(() => {
    const vipCount = customers.filter((c) => c.segment === 'VIP').length
    const totalLifetime = customers.reduce((sum, c) => sum + c.totalSpent, 0)
    const avgOrder =
      customers.length > 0 ? Math.round(totalLifetime / customers.length) : 0
    return { vipCount, totalLifetime, avgOrder }
  }, [customers])

  const openAdd = () => {
    setEditingCustomer(null)
    setFormState(EMPTY_FORM)
    setFormError(null)
    setIsModalOpen(true)
  }

  const openEdit = (customer: Customer) => {
    setEditingCustomer(customer)
    setFormState({
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
      segment: customer.segment,
      ordersCount: String(customer.ordersCount),
      totalSpent: String(customer.totalSpent),
    })
    setFormError(null)
    setIsModalOpen(true)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const name = formState.name.trim()
    const email = formState.email.trim()
    const phone = formState.phone.trim()
    const ordersCount = Number(formState.ordersCount)
    const totalSpent = Number(formState.totalSpent)

    if (!name || !email) {
      setFormError('Name and email are required.')
      return
    }
    if (Number.isNaN(ordersCount) || ordersCount < 0 || Number.isNaN(totalSpent) || totalSpent < 0) {
      setFormError('Orders count and total spent must be valid non-negative numbers.')
      return
    }

    const payload = {
      name,
      email,
      phone: phone || '+91 98000 00000',
      segment: formState.segment,
      ordersCount,
      totalSpent,
    }

    setIsSubmitting(true)
    setFormError(null)
    try {
      if (editingCustomer) {
        await updateCustomer(editingCustomer.id, payload)
      } else {
        await addCustomer(payload)
      }
      setIsModalOpen(false)
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save customer.'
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
            <span>Active Customers</span>
            <div className="stat-icon">♙</div>
          </div>
          <h2>{customers.length}</h2>
          <p>In CRM directory</p>
        </article>
        <article className="stat-card">
          <div className="stat-top">
            <span>VIP Members</span>
            <div className="stat-icon">★</div>
          </div>
          <h2>{summary.vipCount}</h2>
          <p>High-retention buyers</p>
        </article>
        <article className="stat-card">
          <div className="stat-top">
            <span>Lifetime Value</span>
            <div className="stat-icon">₹</div>
          </div>
          <h2>{formatINR(summary.totalLifetime)}</h2>
          <p>Cumulative spend</p>
        </article>
        <article className="stat-card">
          <div className="stat-top">
            <span>Avg Customer Spend</span>
            <div className="stat-icon">▤</div>
          </div>
          <h2>{formatINR(summary.avgOrder)}</h2>
          <p>Per customer profile</p>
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
              placeholder="Search customer name, email, or phone..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              aria-label="Search customers"
            />
            <select
              className="form-select"
              value={segmentFilter}
              onChange={(e) =>
                setSegmentFilter(e.target.value as 'All' | CustomerSegment)
              }
              aria-label="Filter by segment"
            >
              <option value="All">All Segments</option>
              <option value="VIP">VIP</option>
              <option value="Returning">Returning</option>
              <option value="New">New</option>
            </select>
          </div>
          <button type="button" className="primary-btn" onClick={openAdd}>
            + Add Customer
          </button>
        </div>

        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>CUSTOMER</th>
                <th>EMAIL</th>
                <th>PHONE</th>
                <th>SEGMENT</th>
                <th>ORDERS</th>
                <th>TOTAL SPENT</th>
                <th>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="empty-table-cell">
                    No customers found.
                  </td>
                </tr>
              ) : (
                filteredCustomers.map((customer) => (
                  <tr key={customer.id}>
                    <td>
                      <strong>{customer.name}</strong>
                    </td>
                    <td>{customer.email}</td>
                    <td>{customer.phone}</td>
                    <td>
                      <span
                        className={`status ${
                          customer.segment === 'VIP'
                            ? 'completed'
                            : customer.segment === 'Returning'
                              ? 'processing'
                              : 'pending'
                        }`}
                      >
                        {customer.segment}
                      </span>
                    </td>
                    <td>{customer.ordersCount}</td>
                    <td>
                      <strong>{formatINR(customer.totalSpent)}</strong>
                    </td>
                    <td>
                      <div className="table-actions">
                        <button
                          type="button"
                          className="action-btn edit-btn"
                          onClick={() => openEdit(customer)}
                        >
                          Edit
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            className="action-btn delete-btn"
                            onClick={() => {
                              setActionError(null)
                              void deleteCustomer(customer.id).catch(
                                (err: unknown) =>
                                  setActionError(
                                    err instanceof Error
                                      ? err.message
                                      : 'Unable to delete customer.'
                                  )
                              )
                            }}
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

      <Modal
        isOpen={isModalOpen}
        title={editingCustomer ? 'Edit Customer' : 'Add Customer'}
        subtitle="Manage customer contact and loyalty information."
        onClose={() => setIsModalOpen(false)}
      >
        <form className="modal-form" onSubmit={handleSubmit}>
          {formError && <div className="form-error">{formError}</div>}

          <div className="form-field">
            <label htmlFor="customer-name">Full Name</label>
            <input
              id="customer-name"
              type="text"
              className="form-input"
              value={formState.name}
              onChange={(e) =>
                setFormState((prev) => ({ ...prev, name: e.target.value }))
              }
              required
            />
          </div>

          <div className="form-row">
            <div className="form-field">
              <label htmlFor="customer-email">Email</label>
              <input
                id="customer-email"
                type="email"
                className="form-input"
                value={formState.email}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, email: e.target.value }))
                }
                required
              />
            </div>
            <div className="form-field">
              <label htmlFor="customer-phone">Phone</label>
              <input
                id="customer-phone"
                type="text"
                className="form-input"
                value={formState.phone}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, phone: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-field">
              <label htmlFor="customer-segment">Segment</label>
              <select
                id="customer-segment"
                className="form-select full-width"
                value={formState.segment}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    segment: e.target.value as CustomerSegment,
                  }))
                }
              >
                <option value="VIP">VIP</option>
                <option value="Returning">Returning</option>
                <option value="New">New</option>
              </select>
            </div>
            <div className="form-field">
              <label htmlFor="customer-orders">Orders</label>
              <input
                id="customer-orders"
                type="number"
                min="0"
                className="form-input"
                value={formState.ordersCount}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, ordersCount: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="customer-spent">Total Spent (₹)</label>
            <input
              id="customer-spent"
              type="number"
              min="0"
              className="form-input"
              value={formState.totalSpent}
              onChange={(e) =>
                setFormState((prev) => ({ ...prev, totalSpent: e.target.value }))
              }
            />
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
              {isSubmitting
                ? 'Saving...'
                : editingCustomer
                  ? 'Save Changes'
                  : 'Add Customer'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  )
}
