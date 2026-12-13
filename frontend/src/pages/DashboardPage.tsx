import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useBizFlow } from '../context/bizFlowStore'
import { formatINR, getProductUnit } from '../data/initialData'

const WEEKLY_SALES = [
  { day: 'Mon', height: 45 },
  { day: 'Tue', height: 65 },
  { day: 'Wed', height: 52 },
  { day: 'Thu', height: 85 },
  { day: 'Fri', height: 62 },
  { day: 'Sat', height: 95 },
  { day: 'Sun', height: 75 },
]

const MONTHLY_SALES = [
  { day: 'W1', height: 58 },
  { day: 'W2', height: 74 },
  { day: 'W3', height: 82 },
  { day: 'W4', height: 94 },
]

export function DashboardPage() {
  const navigate = useNavigate()
  const { products, orders, sales, customers, settings } = useBizFlow()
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

  const stats = [
    {
      title: 'Total Revenue',
      value: formatINR(233807 + totalRevenue),
      change: '+12.5%',
      icon: '₹',
    },
    {
      title: 'Total Orders',
      value: (1279 + orders.length).toLocaleString('en-IN'),
      change: '+8.2%',
      icon: '▤',
    },
    {
      title: 'Total Products',
      value: products.length.toLocaleString('en-IN'),
      change: '+4.3%',
      icon: '▦',
    },
    {
      title: 'Total Customers',
      value: (2445 + customers.length).toLocaleString('en-IN'),
      change: '+10.8%',
      icon: '♙',
    },
  ]

  const chartData = salesPeriod === 'This week' ? WEEKLY_SALES : MONTHLY_SALES
  const salesTotal = salesPeriod === 'This week' ? '₹84,250' : '₹3,42,600'
  const salesDelta = salesPeriod === 'This week' ? '↑ 14.8%' : '↑ 18.4%'

  const recentOrders = orders.slice(0, 4)
  const topProducts = products.slice(0, 4)

  return (
    <>
      <section className="welcome-banner">
        <div>
          <span className="banner-tag">BUSINESS OVERVIEW</span>
          <h2>Grow your business with confidence.</h2>
          <p>Track your performance, manage operations and discover new opportunities.</p>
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
              <span className="positive">{stat.change}</span> vs last month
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
                  ? 'Your weekly sales performance'
                  : 'Your monthly sales performance'}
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
              <div className="chart-column" key={item.day}>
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
            <h4>Sales are growing!</h4>
            <p>Your sales increased by 14.8% this week compared to the previous week.</p>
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
                {recentOrders.map((order) => (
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
                ))}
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
          {topProducts.map((product) => {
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
          })}
        </article>
      </section>
    </>
  )
}
