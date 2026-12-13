
import './App.css'

const stats = [
  { title: 'Total Revenue', value: '₹2,45,800', change: '+12.5%', icon: '₹' },
  { title: 'Total Orders', value: '1,284', change: '+8.2%', icon: '▤' },
  { title: 'Total Products', value: '856', change: '+4.3%', icon: '▦' },
  { title: 'Total Customers', value: '2,450', change: '+10.8%', icon: '♙' },
]

const orders = [
  { id: '#ORD-1024', customer: 'Aarav Sharma', product: 'Premium T-Shirt', amount: '₹1,499', status: 'Completed' },
  { id: '#ORD-1025', customer: 'Priya Singh', product: 'Casual Sneakers', amount: '₹2,999', status: 'Pending' },
  { id: '#ORD-1026', customer: 'Rahul Verma', product: 'Denim Jacket', amount: '₹3,499', status: 'Completed' },
  { id: '#ORD-1027', customer: 'Ananya Gupta', product: 'Sports Shoes', amount: '₹2,199', status: 'Processing' },
]

const products = [
  { name: 'Premium T-Shirt', category: 'Clothing', stock: 124, price: '₹1,499' },
  { name: 'Casual Sneakers', category: 'Footwear', stock: 8, price: '₹2,999' },
  { name: 'Denim Jacket', category: 'Clothing', stock: 42, price: '₹3,499' },
  { name: 'Sports Shoes', category: 'Footwear', stock: 4, price: '₹2,199' },
]

const sales = [
  { day: 'Mon', height: 45 },
  { day: 'Tue', height: 65 },
  { day: 'Wed', height: 52 },
  { day: 'Thu', height: 85 },
  { day: 'Fri', height: 62 },
  { day: 'Sat', height: 95 },
  { day: 'Sun', height: 75 },
]

function App() {
  return (
    <div className="app-layout">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-logo">B</div>
          <div>
            <h2>BizFlow<span>AI</span></h2>
            <small>Business Intelligence</small>
          </div>
        </div>

        <p className="menu-label">MAIN MENU</p>

        <nav className="navigation">
          <a className="nav-item active" href="#dashboard">▦ <span>Dashboard</span></a>
          <a className="nav-item" href="#inventory">▣ <span>Inventory</span></a>
          <a className="nav-item" href="#orders">▤ <span>Orders</span></a>
          <a className="nav-item" href="#customers">♙ <span>Customers</span></a>
          <a className="nav-item" href="#employees">♧ <span>Employees</span></a>
          <a className="nav-item" href="#reports">▥ <span>Reports</span></a>
        </nav>

        <p className="menu-label">OTHER</p>

        <nav className="navigation">
          <a className="nav-item" href="#assistant">✧ <span>AI Assistant</span></a>
          <a className="nav-item" href="#settings">⚙ <span>Settings</span></a>
        </nav>

        <div className="sidebar-bottom">
          <div className="upgrade-box">
            <div className="upgrade-icon">✧</div>
            <strong>Upgrade your business</strong>
            <p>Unlock smarter business insights with AI.</p>
            <button>Explore Plans →</button>
          </div>
          <div className="profile">
            <div className="avatar">KK</div>
            <div>
              <strong>Business Admin</strong>
              <small>Administrator</small>
            </div>
            <span>⋯</span>
          </div>
        </div>
      </aside>

      <main className="main-content" id="dashboard">
        <header className="topbar">
          <div>
            <h1>Dashboard</h1>
            <p>Welcome back! Here's what's happening with your business.</p>
          </div>
          <div className="topbar-actions">
            <button className="icon-button">⌕</button>
            <button className="icon-button notification">♧</button>
            <div className="top-avatar">KK</div>
          </div>
        </header>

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
              <p><span className="positive">{stat.change}</span> vs last month</p>
            </article>
          ))}
        </section>

        <section className="dashboard-grid">
          <article className="panel sales-panel">
            <div className="panel-heading">
              <div>
                <h3>Sales Overview</h3>
                <p>Your weekly sales performance</p>
              </div>
              <select defaultValue="This week" aria-label="Sales period">
                <option>This week</option>
                <option>This month</option>
              </select>
            </div>

            <div className="sales-total">
              <h2>₹84,250</h2>
              <span className="positive">↑ 14.8%</span>
            </div>

            <div className="chart">
              {sales.map((item) => (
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
              <h4>Stock needs attention</h4>
              <p>2 products have low inventory. Consider restocking them soon.</p>
            </div>
            <button className="ai-button">Explore AI Insights →</button>
          </article>
        </section>

        <section className="dashboard-grid bottom-grid">
          <article className="panel table-panel">
            <div className="panel-heading">
              <div>
                <h3>Recent Orders</h3>
                <p>Latest transactions from your store</p>
              </div>
              <button className="text-button">View all →</button>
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
                  {orders.map((order) => (
                    <tr key={order.id}>
                      <td>{order.id}</td>
                      <td>{order.customer}</td>
                      <td>{order.product}</td>
                      <td>{order.amount}</td>
                      <td><span className={`status ${order.status.toLowerCase()}`}>{order.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>

          <article className="panel inventory-panel" id="inventory">
            <div className="panel-heading">
              <div>
                <h3>Top Products</h3>
                <p>Inventory snapshot</p>
              </div>
              <button className="text-button">View all →</button>
            </div>
            {products.map((product) => (
              <div className="product-row" key={product.name}>
                <div className="product-image">▦</div>
                <div className="product-info">
                  <strong>{product.name}</strong>
                  <small>{product.category} · {product.price}</small>
                </div>
                <span className={product.stock < 10 ? 'stock-low' : 'stock-good'}>
                  {product.stock} left
                </span>
              </div>
            ))}
          </article>
        </section>

        <footer className="footer">
          © 2026 BizFlow AI · Smart Business Management Platform
        </footer>
      </main>
    </div>
  )
}

export default App
