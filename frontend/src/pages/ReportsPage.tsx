import { useMemo, useState } from 'react'
import { useBizFlow } from '../context/bizFlowStore'
import { formatINR } from '../data/initialData'

type ReportRange = '7d' | '30d' | '90d'

export function ReportsPage() {
  const { products, orders, customers, settings } = useBizFlow()
  const [range, setRange] = useState<ReportRange>('30d')
  const [exportNotice, setExportNotice] = useState<string | null>(null)

  const multiplier = range === '7d' ? 1 : range === '30d' ? 4 : 11

  const metrics = useMemo(() => {
    const baseRevenue = orders.reduce((sum, o) => sum + o.amount, 0)
    const revenue = baseRevenue * multiplier
    const avgOrderValue =
      orders.length > 0 ? Math.round(baseRevenue / orders.length) : 0
    const completedOrders = orders.filter((o) => o.status === 'Completed').length
    const fulfillmentRate =
      orders.length > 0 ? Math.round((completedOrders / orders.length) * 100) : 0
    const stockValuation = products.reduce(
      (sum, p) => sum + p.price * p.stock,
      0
    )

    return {
      revenue,
      avgOrderValue,
      fulfillmentRate,
      stockValuation,
    }
  }, [orders, products, multiplier])

  const categoryBreakdown = useMemo(() => {
    const totals = new Map<string, { value: number; units: number; skus: number }>()
    products.forEach((p) => {
      const current = totals.get(p.category) ?? { value: 0, units: 0, skus: 0 }
      totals.set(p.category, {
        value: current.value + p.price * p.stock,
        units: current.units + p.stock,
        skus: current.skus + 1,
      })
    })
    const entries = Array.from(totals.entries()).map(([category, data]) => ({
      category,
      ...data,
    }))
    const maxVal = Math.max(...entries.map((e) => e.value), 1)
    return entries.map((e) => ({
      ...e,
      percent: Math.round((e.value / maxVal) * 100),
    }))
  }, [products])

  const handleExportCsv = () => {
    const rows = [
      ['Section', 'Metric', 'Value'],
      ['Business', 'Name', settings.businessName],
      ['Period', 'Range', range],
      ['KPI', 'Projected Revenue (INR)', String(metrics.revenue)],
      ['KPI', 'Average Order Value (INR)', String(metrics.avgOrderValue)],
      ['KPI', 'Fulfillment Rate (%)', String(metrics.fulfillmentRate)],
      ['KPI', 'Stock Valuation (INR)', String(metrics.stockValuation)],
      ['KPI', 'Total Customers', String(customers.length)],
      [],
      ['Product Name', 'SKU', 'Category', 'Price (INR)', 'Stock'],
      ...products.map((p) => [
        p.name,
        p.sku,
        p.category,
        String(p.price),
        String(p.stock),
      ]),
    ]

    const csv = rows
      .map((row) =>
        row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')
      )
      .join('\n')

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `bizflow-report-${range}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    setExportNotice(`Exported bizflow-report-${range}.csv`)
    setTimeout(() => setExportNotice(null), 3500)
  }

  return (
    <>
      <section className="panel report-controls-panel">
        <div className="page-toolbar no-margin">
          <div className="toolbar-filters">
            <button
              type="button"
              className={`tab-pill${range === '7d' ? ' active' : ''}`}
              onClick={() => setRange('7d')}
            >
              Last 7 Days
            </button>
            <button
              type="button"
              className={`tab-pill${range === '30d' ? ' active' : ''}`}
              onClick={() => setRange('30d')}
            >
              Last 30 Days
            </button>
            <button
              type="button"
              className={`tab-pill${range === '90d' ? ' active' : ''}`}
              onClick={() => setRange('90d')}
            >
              This Quarter
            </button>
          </div>
          <div className="toolbar-actions-right">
            {exportNotice && <span className="save-toast">{exportNotice}</span>}
            <button type="button" className="primary-btn" onClick={handleExportCsv}>
              ↓ Export CSV
            </button>
          </div>
        </div>
      </section>

      <section className="stats-grid">
        <article className="stat-card">
          <div className="stat-top">
            <span>Period Revenue</span>
            <div className="stat-icon">₹</div>
          </div>
          <h2>{formatINR(metrics.revenue)}</h2>
          <p>Based on {range.toUpperCase()} window</p>
        </article>
        <article className="stat-card">
          <div className="stat-top">
            <span>Avg Order Value</span>
            <div className="stat-icon">▤</div>
          </div>
          <h2>{formatINR(metrics.avgOrderValue)}</h2>
          <p>Across {orders.length} orders</p>
        </article>
        <article className="stat-card">
          <div className="stat-top">
            <span>Fulfillment Rate</span>
            <div className="stat-icon">✓</div>
          </div>
          <h2>{metrics.fulfillmentRate}%</h2>
          <p>Orders completed</p>
        </article>
        <article className="stat-card">
          <div className="stat-top">
            <span>Stock Valuation</span>
            <div className="stat-icon">▣</div>
          </div>
          <h2>{formatINR(metrics.stockValuation)}</h2>
          <p>Current inventory asset</p>
        </article>
      </section>

      <section className="dashboard-grid">
        <article className="panel">
          <div className="panel-heading">
            <div>
              <h3>Inventory Valuation by Category</h3>
              <p>Live distribution across your product catalog</p>
            </div>
          </div>

          <div className="category-bars">
            {categoryBreakdown.map((item) => (
              <div key={item.category} className="category-bar-row">
                <div className="category-bar-header">
                  <strong>{item.category}</strong>
                  <span>
                    {formatINR(item.value)} ({item.units} units · {item.skus} SKUs)
                  </span>
                </div>
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{ width: `${item.percent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </article>

        <article className="panel">
          <div className="panel-heading">
            <div>
              <h3>Order Status Breakdown</h3>
              <p>Operational pipeline summary</p>
            </div>
          </div>
          {(['Completed', 'Processing', 'Pending'] as const).map((status) => {
            const count = orders.filter((o) => o.status === status).length
            const pct =
              orders.length > 0 ? Math.round((count / orders.length) * 100) : 0
            return (
              <div key={status} className="category-bar-row">
                <div className="category-bar-header">
                  <strong>{status}</strong>
                  <span>
                    {count} orders ({pct}%)
                  </span>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${pct}%` }} />
                </div>
              </div>
            )
          })}
        </article>
      </section>
    </>
  )
}
