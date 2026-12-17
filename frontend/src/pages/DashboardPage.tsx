import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useBizFlow } from '../context/bizFlowStore'
import { formatINR, getProductUnit } from '../data/initialData'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const

function parseIsoDay(dateStr: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null
  const [y, m, d] = dateStr.split('-').map(Number)
  const parsed = new Date(y, m - 1, d)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

export function DashboardPage() {
  const navigate = useNavigate()
  const { currentUser, products, orders, sales, customers, settings } = useBizFlow()
  const [salesPeriod, setSalesPeriod] = useState<'This week' | 'This month'>('This week')

  const totalRevenue = useMemo(
    () =>
      orders.reduce((sum, order) => sum + order.amount, 0) +
      sales.reduce((sum, sale) => sum + sale.totalAmount, 0),
    [orders, sales]
  )

  const lowStockCount = useMemo(
    () => products.filter((p) => p.stock < settings.lowStockThreshold).length,
    [products, settings.lowStockThreshold]
  )

  const activeBusinessName = currentUser?.businessName ?? settings.businessName

  const stats = [
    {
      title: 'Total Revenue',
      value: formatINR(totalRevenue),
      change: `${orders.length + sales.length} transactions`,
      icon: '₹',
    },
    {
      title: 'Total Orders',
      value: (orders.length + sales.length).toLocaleString('en-IN'),
      change: `${orders.length} orders · ${sales.length} POS sales`,
      icon: '▤',
    },
    {
      title: 'Total Products',
      value: products.length.toLocaleString('en-IN'),
      change: `${lowStockCount} low stock`,
      icon: '▦',
    },
    {
      title: 'Total Customers',
      value: customers.length.toLocaleString('en-IN'),
      change: 'Registered profiles',
      icon: '♙',
    },
  ]

  const chartData = useMemo(() => {
    const transactions = [
      ...orders.map((o) => ({ date: o.date, amount: o.amount })),
      ...sales.map((s) => ({ date: s.date, amount: s.totalAmount })),
    ]

    if (salesPeriod === 'This week') {
      const totals = new Array<number>(7).fill(0)
      transactions.forEach((tx) => {
        const dt = parseIsoDay(tx.date)
        if (!dt) return
        const idx = (dt.getDay() + 6) % 7 // Mon=0 .. Sun=6
        totals[idx] += tx.amount
      })
      const maxVal = Math.max(...totals, 0)
      return WEEKDAYS.map((day, idx) => ({
        day,
        amount: totals[idx],
        height: maxVal > 0 ? Math.round((totals[idx] / maxVal) * 100) : 0,
      }))
    }

    const weekTotals = [0, 0, 0, 0]
    transactions.forEach((tx) => {
      const dt = parseIsoDay(tx.date)
      if (!dt) return
      const bucket = Math.min(3, Math.floor((dt.getDate() - 1) / 7))
      weekTotals[bucket] += tx.amount
    })
    const maxVal = Math.max(...weekTotals, 0)
    return ['W1', 'W2', 'W3', 'W4'].map((day, idx) => ({
      day,
      amount: weekTotals[idx],
      height: maxVal > 0 ? Math.round((weekTotals[idx] / maxVal) * 100) : 0,
    }))
  }, [orders, sales, salesPeriod])

  const salesTotal = formatINR(totalRevenue)
  const salesDelta = `${sales.length} POS · ${orders.length} Orders`
  const recentOrders = orders.slice(0, 4)
  const topProducts = products.slice(0, 4)

  return (
    <>
      <section className="welcome-banner">
        <div>
          <span className="banner-tag">{activeBusinessName.toUpperCase()}</span>
          <h2>Grow your business with confidence.</h2>
          <p>
            Track live performance, inventory, POS billing, and customers for{' '}
            <strong>{activeBusinessName}</strong>.
          </p>
        </div>
        <div className="banner-art">✧</div>
      </section>

      <section className="stats-grid">
        {stats.map((stat) => (
          <article className="stat-card" key={stat.title}>
            <div className="stat-top">
              <span>{stat.title}</span>
              <div className="stat-icon">{stat.icon}</div>
            </div>
            <h2>{stat.value}</h2>
            <p>
              <span className="positive">{stat.change}</span>
            </p>
          </article>
        ))}
      </section>

      <section className="dashboard-grid">
        <article className="panel sales-panel">
          <div className="panel-heading">
            <div>
              <h3>Sales Overview</h3>
              <p>
                {salesPeriod === 'This week'
                  ? 'Live revenue breakdown by weekday'
                  : 'Live revenue breakdown by week of month'}
              </p>
            </div>
            <select
              value={salesPeriod}
              onChange={(e) =>
                setSalesPeriod(e.target.value as 'This week' | 'This month')
              }
              aria-label="Sales period"
            >
              <option value="This week">This week</option>
              <option value="This month">This month</option>
            </select>
          </div>

          <div className="sales-total">
            <h2>{salesTotal}</h2>
            <span className="positive">{salesDelta}</span>
          </div>

          <div className="chart">
            {chartData.map((item) => (
              <div
                className="chart-column"
                key={item.day}
                title={`${item.day}: ${formatINR(item.amount)}`}
              >
                <div className="bar-area">
                  <div className="bar" style={{ height: `${item.height}%` }} />
                </div>
                <span>{item.day}</span>
              </div>
            ))}
          </div>
        </article>

        <article className="panel ai-panel">
          <div className="ai-heading">
            <div className="ai-symbol">✧</div>
            <div>
              <h3>BizFlow AI Insights</h3>
              <p>Your business assistant</p>
            </div>
          </div>
          <div className="insight">
            <span className="insight-label">✦ SALES INSIGHT</span>
            <h4>
              {orders.length + sales.length > 0
                ? 'Live transaction summary'
                : 'Ready for first sale'}
            </h4>
            <p>
              {orders.length + sales.length > 0
                ? `Recorded ${formatINR(totalRevenue)} across ${orders.length} order(s) and ${sales.length} POS sale(s).`
                : 'No orders or POS sales recorded yet. Create a POS bill or order to populate live trends.'}
            </p>
          </div>
          <div className="insight">
            <span className="insight-label warning-text">⚠ INVENTORY ALERT</span>
            <h4>
              {lowStockCount > 0 ? 'Stock needs attention' : 'Inventory healthy'}
            </h4>
            <p>
              {lowStockCount > 0
                ? `${lowStockCount} product${lowStockCount === 1 ? ' has' : 's have'} low inventory. Consider restocking them soon.`
                : 'All catalog products are currently stocked above your threshold.'}
            </p>
          </div>
          <button
            type="button"
            className="ai-button"
            onClick={() => navigate('/assistant')}
          >
            Explore AI Insights →
          </button>
        </article>
      </section>

      <section className="dashboard-grid bottom-grid">
        <article className="panel table-panel">
          <div className="panel-heading">
            <div>
              <h3>Recent Orders</h3>
              <p>Latest transactions from your store</p>
            </div>
            <button
              type="button"
              className="text-button"
              onClick={() => navigate('/orders')}
            >
              View all →
            </button>
          </div>

          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>ORDER ID</th>
                  <th>CUSTOMER</th>
                  <th>PRODUCT</th>
                  <th>AMOUNT</th>
                  <th>STATUS</th>
                </tr>
              </thead>
              <tbody>
                {recentOrders.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="empty-table-cell">
                      No orders recorded yet.
                    </td>
                  </tr>
                ) : (
                  recentOrders.map((order) => (
                    <tr key={order.id}>
                      <td>{order.id}</td>
                      <td>{order.customer}</td>
                      <td>{order.product}</td>
                      <td>{formatINR(order.amount)}</td>
                      <td>
                        <span className={`status ${order.status.toLowerCase()}`}>
                          {order.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </article>

        <article className="panel inventory-panel">
          <div className="panel-heading">
            <div>
              <h3>Top Products</h3>
              <p>Inventory snapshot</p>
            </div>
            <button
              type="button"
              className="text-button"
              onClick={() => navigate('/inventory')}
            >
              View all →
            </button>
          </div>
          {topProducts.length === 0 ? (
            <p className="empty-hint">No products in inventory yet.</p>
          ) : (
            topProducts.map((product) => {
              const unit = getProductUnit(product)
              return (
                <div className="product-row" key={product.id}>
                  <div className="product-image">▦</div>
                  <div className="product-info">
                    <strong>{product.name}</strong>
                    <small>
                      {product.category} · {formatINR(product.price)}
                      {unit !== 'piece' ? `/${unit}` : ''}
                    </small>
                  </div>
                  <span
                    className={
                      product.stock < settings.lowStockThreshold
                        ? 'stock-low'
                        : 'stock-good'
                    }
                  >
                    {product.stock} {unit} left
                  </span>
                </div>
              )
            })
          )}
        </article>
      </section>
    </>
  )
}
