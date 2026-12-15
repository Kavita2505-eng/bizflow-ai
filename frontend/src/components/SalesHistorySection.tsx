import { useMemo, useState } from 'react'
import { Modal } from './Modal'
import { useBizFlow } from '../context/bizFlowStore'
import { formatINR, getProductUnit } from '../data/initialData'
import type { PaymentMethod, Sale } from '../types/bizflow'

export function SalesHistorySection() {
  const { sales } = useBizFlow()
  const [searchTerm, setSearchTerm] = useState('')
  const [methodFilter, setMethodFilter] = useState<'All' | PaymentMethod>('All')
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null)

  const filteredSales = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    return sales.filter((sale) => {
      const matchesMethod =
        methodFilter === 'All' || sale.paymentMethod === methodFilter
      const matchesSearch =
        !q ||
        sale.id.toLowerCase().includes(q) ||
        (sale.customerName ?? 'Walk-in Customer').toLowerCase().includes(q) ||
        sale.items.some(
          (item) =>
            item.name.toLowerCase().includes(q) ||
            item.sku.toLowerCase().includes(q)
        )
      return matchesMethod && matchesSearch
    })
  }, [sales, searchTerm, methodFilter])

  const stats = useMemo(() => {
    const totalVolume = sales.reduce((sum, s) => sum + s.totalAmount, 0)
    const totalUnits = sales.reduce(
      (sum, s) => sum + s.items.reduce((itemSum, item) => itemSum + item.quantity, 0),
      0
    )
    const cashCount = sales.filter((s) => s.paymentMethod === 'Cash').length
    const digitalRecordedCount = sales.filter(
      (s) => s.paymentMethod === 'UPI' || s.paymentMethod === 'Card'
    ).length
    return { totalVolume, totalUnits, cashCount, digitalRecordedCount }
  }, [sales])

  return (
    <>
      <div className="local-storage-banner">
        <strong>Connected to PostgreSQL API:</strong> POS transactions and inventory deductions are stored in Supabase PostgreSQL. UPI and Card payments remain recorded as unverified until a live payment gateway is connected.
      </div>

      <section className="stats-grid">
        <article className="stat-card">
          <div className="stat-top">
            <span>Completed POS Sales</span>
            <div className="stat-icon">🧾</div>
          </div>
          <h2>{sales.length}</h2>
          <p>Recorded local transactions</p>
        </article>
        <article className="stat-card">
          <div className="stat-top">
            <span>Total Sales Volume</span>
            <div className="stat-icon">₹</div>
          </div>
          <h2>{formatINR(stats.totalVolume)}</h2>
          <p>{stats.totalUnits} total units sold</p>
        </article>
        <article className="stat-card">
          <div className="stat-top">
            <span>Cash Sales</span>
            <div className="stat-icon">💵</div>
          </div>
          <h2>{stats.cashCount}</h2>
          <p>Recorded cash receipts</p>
        </article>
        <article className="stat-card">
          <div className="stat-top">
            <span>UPI / Card Recorded</span>
            <div className="stat-icon">💳</div>
          </div>
          <h2>{stats.digitalRecordedCount}</h2>
          <p>Unverified (no live gateway)</p>
        </article>
      </section>

      <section className="panel">
        <div className="page-toolbar">
          <div className="toolbar-filters">
            <input
              type="search"
              className="form-input toolbar-search"
              placeholder="Search sale ID, customer, product, or SKU..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              aria-label="Search sales history"
            />
            <select
              className="form-select"
              value={methodFilter}
              onChange={(e) =>
                setMethodFilter(e.target.value as 'All' | PaymentMethod)
              }
              aria-label="Filter sales by payment method"
            >
              <option value="All">All Payment Methods</option>
              <option value="Cash">Cash</option>
              <option value="UPI">UPI</option>
              <option value="Card">Card</option>
            </select>
          </div>
        </div>

        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>SALE ID</th>
                <th>DATE &amp; TIME</th>
                <th>CUSTOMER</th>
                <th>ITEMS</th>
                <th>TOTAL AMOUNT</th>
                <th>PAYMENT METHOD</th>
                <th>PAYMENT STATUS</th>
                <th>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {filteredSales.length === 0 ? (
                <tr>
                  <td colSpan={8} className="empty-table-cell">
                    No POS sales recorded yet. Complete a sale on the POS Billing screen to see it here.
                  </td>
                </tr>
              ) : (
                filteredSales.map((sale) => {
                  const totalItems = sale.items.reduce(
                    (sum, item) => sum + item.quantity,
                    0
                  )
                  return (
                    <tr key={sale.id}>
                      <td>
                        <strong>{sale.id}</strong>
                      </td>
                      <td>
                        {sale.date} · {sale.createdAt}
                      </td>
                      <td>{sale.customerName ?? 'Walk-in Customer'}</td>
                      <td>
                        {totalItems} ({sale.items
                          .map(
                            (i) =>
                              `${i.name} ×${i.quantity} ${getProductUnit(i)}`
                          )
                          .join(', ')})
                      </td>
                      <td>
                        <strong>{formatINR(sale.totalAmount)}</strong>
                      </td>
                      <td>
                        <span className="sku-badge">{sale.paymentMethod}</span>
                      </td>
                      <td>
                        <span
                          className={`status ${
                            sale.paymentMethod === 'Cash' ? 'completed' : 'pending'
                          }`}
                        >
                          {sale.paymentStatus}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="action-btn edit-btn"
                          onClick={() => setSelectedSale(sale)}
                        >
                          Receipt
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Modal
        isOpen={Boolean(selectedSale)}
        title={`Sale Receipt ${selectedSale?.id ?? ''}`}
        subtitle={
          selectedSale
            ? `${selectedSale.date} at ${selectedSale.createdAt} · ${selectedSale.customerName ?? 'Walk-in Customer'}`
            : undefined
        }
        onClose={() => setSelectedSale(null)}
      >
        {selectedSale && (
          <div className="receipt-body">
            <div className="receipt-status-box">
              <div>
                <small>Payment Method</small>
                <strong>{selectedSale.paymentMethod}</strong>
              </div>
              <div>
                <small>Payment Recording Status</small>
                <span
                  className={`status ${
                    selectedSale.paymentMethod === 'Cash' ? 'completed' : 'pending'
                  }`}
                >
                  {selectedSale.paymentStatus}
                </span>
              </div>
            </div>

            {selectedSale.paymentReference && (
              <p className="receipt-ref">
                Manual Reference Note: <code>{selectedSale.paymentReference}</code>
              </p>
            )}

            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>ITEM</th>
                    <th>QTY</th>
                    <th>PRICE</th>
                    <th>TOTAL</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedSale.items.map((item) => {
                    const unit = getProductUnit(item)
                    return (
                      <tr key={item.productId}>
                        <td>
                          <strong>{item.name}</strong>
                          <div>
                            <small>{item.sku}</small>
                          </div>
                        </td>
                        <td>
                          {item.quantity} {unit}
                        </td>
                        <td>
                          {formatINR(item.unitPrice)} / {unit}
                        </td>
                        <td>
                          <strong>{formatINR(item.lineTotal)}</strong>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <div className="receipt-totals">
              <div className="receipt-total-row">
                <span>Subtotal</span>
                <span>{formatINR(selectedSale.subtotal)}</span>
              </div>
              <div className="receipt-total-row grand">
                <strong>Total Paid / Recorded</strong>
                <strong>{formatINR(selectedSale.totalAmount)}</strong>
              </div>
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="primary-btn"
                onClick={() => setSelectedSale(null)}
              >
                Close Receipt
              </button>
            </div>
          </div>
        )}
      </Modal>
    </>
  )
}
