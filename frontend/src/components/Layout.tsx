import { useMemo, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useBizFlow } from '../context/bizFlowStore'
import { formatINR, getProductUnit } from '../data/initialData'
import { BrandMark } from './BrandMark'
import { Modal } from './Modal'

interface RouteMeta {
  title: string
  subtitle: string
}

const ROUTE_META: Record<string, RouteMeta> = {
  '/': {
    title: 'Dashboard',
    subtitle: "Welcome back! Here's what's happening with your business.",
  },
  '/pos': {
    title: 'POS Billing',
    subtitle: 'Create bills from inventory, manage cart items, and record payments.',
  },
  '/sales-history': {
    title: 'Sales History',
    subtitle: 'Review completed point-of-sale bills, receipts, and payment records.',
  },
  '/inventory': {
    title: 'Inventory Management',
    subtitle: 'Manage your product catalog, stock levels, SKUs, and pricing.',
  },
  '/purchases': {
    title: 'Purchase & Restocking',
    subtitle: 'Manage suppliers, purchase orders, incoming stock receipts, and reorder alerts.',
  },
  '/orders': {
    title: 'Orders',
    subtitle: 'Track, filter, create, and update customer order statuses.',
  },
  '/customers': {
    title: 'Customers',
    subtitle: 'View customer profiles, purchase history, and segments.',
  },
  '/employees': {
    title: 'Employees',
    subtitle: 'Manage team members, roles, departments, and availability.',
  },
  '/reports': {
    title: 'Reports & Analytics',
    subtitle: 'Explore revenue performance, category metrics, and export summaries.',
  },
  '/assistant': {
    title: 'AI Assistant',
    subtitle: 'Get data-driven insights and operational recommendations from BizFlow AI.',
  },
  '/settings': {
    title: 'Settings',
    subtitle: 'Configure your business profile, alerts, plan, and workspace data.',
  },
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/)
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  }
  return name.slice(0, 2).toUpperCase() || 'KK'
}

export function Layout() {
  const location = useLocation()
  const navigate = useNavigate()
  const {
    products,
    orders,
    sales,
    suppliers,
    purchaseOrders,
    customers,
    employees,
    settings,
    currentUser,
    logout,
    isLoading,
    loadError,
    reloadData,
  } = useBizFlow()

  const [isSearchOpen, setIsSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [isNotifOpen, setIsNotifOpen] = useState(false)
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false)
  const [isTopMenuOpen, setIsTopMenuOpen] = useState(false)

  const isAdmin = currentUser?.role === 'ADMIN'

  const currentMeta = ROUTE_META[location.pathname] ?? {
    title: 'BizFlow AI',
    subtitle: 'Smart Business Management Platform',
  }

  const lowStockProducts = useMemo(
    () => products.filter((p) => p.stock < settings.lowStockThreshold),
    [products, settings.lowStockThreshold]
  )

  const pendingOrders = useMemo(
    () => orders.filter((o) => o.status === 'Pending' || o.status === 'Processing'),
    [orders]
  )

  const notificationCount =
    (settings.lowStockAlertsEnabled ? lowStockProducts.length : 0) + pendingOrders.length

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return []
    const items: Array<{ label: string; detail: string; path: string; type: string }> = []

    products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
      )
      .slice(0, 4)
      .forEach((p) => {
        items.push({
          type: 'Product',
          label: p.name,
          detail: `${p.sku} · ${formatINR(p.price)} · ${p.stock} ${getProductUnit(p)} in stock`,
          path: '/inventory',
        })
      })

    orders
      .filter(
        (o) =>
          o.id.toLowerCase().includes(q) ||
          o.customer.toLowerCase().includes(q) ||
          o.product.toLowerCase().includes(q)
      )
      .slice(0, 3)
      .forEach((o) => {
        items.push({
          type: 'Order',
          label: `${o.id} — ${o.customer}`,
          detail: `${o.product} · ${formatINR(o.amount)} · ${o.status}`,
          path: '/orders',
        })
      })

    sales
      .filter(
        (s) =>
          s.id.toLowerCase().includes(q) ||
          (s.customerName ?? 'Walk-in Customer').toLowerCase().includes(q) ||
          s.paymentMethod.toLowerCase().includes(q)
      )
      .slice(0, 3)
      .forEach((s) => {
        items.push({
          type: 'POS Sale',
          label: `${s.id} — ${s.customerName ?? 'Walk-in Customer'}`,
          detail: `${formatINR(s.totalAmount)} · ${s.paymentMethod} · ${s.paymentStatus}`,
          path: '/sales-history',
        })
      })

    purchaseOrders
      .filter(
        (po) =>
          po.id.toLowerCase().includes(q) ||
          po.supplierName.toLowerCase().includes(q)
      )
      .slice(0, 3)
      .forEach((po) => {
        items.push({
          type: 'Purchase',
          label: `${po.id} — ${po.supplierName}`,
          detail: `${formatINR(po.totalCost)} · ${po.status}`,
          path: '/purchases',
        })
      })

    suppliers
      .filter(
        (sup) =>
          sup.name.toLowerCase().includes(q) ||
          sup.email.toLowerCase().includes(q)
      )
      .slice(0, 2)
      .forEach((sup) => {
        items.push({
          type: 'Supplier',
          label: sup.name,
          detail: `${sup.phone} · ${sup.email}`,
          path: '/purchases',
        })
      })

    customers
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q)
      )
      .slice(0, 3)
      .forEach((c) => {
        items.push({
          type: 'Customer',
          label: c.name,
          detail: `${c.segment} · ${c.email}`,
          path: '/customers',
        })
      })

    if (isAdmin) {
      employees
        .filter(
          (e) =>
            e.name.toLowerCase().includes(q) ||
            e.role.toLowerCase().includes(q) ||
            e.department.toLowerCase().includes(q)
        )
        .slice(0, 3)
        .forEach((e) => {
          items.push({
            type: 'Employee',
            label: e.name,
            detail: `${e.role} · ${e.department}`,
            path: '/employees',
          })
        })
    }

    return items
  }, [searchQuery, products, orders, sales, suppliers, purchaseOrders, customers, employees, isAdmin])

  const initials = getInitials(currentUser?.name ?? settings.adminName)

  return (
    <div className="app-layout">
      <aside className="sidebar">
        <Link to="/" className="brand" onClick={() => setIsProfileMenuOpen(false)}>
          <BrandMark variant="dark" size={42} className="brand-mark-svg" />
          <div className="brand-copy">
            <h2>
              BizFlow <span>AI</span>
            </h2>
            <small title={currentUser?.businessName ?? settings.businessName}>
              {currentUser?.businessName ?? settings.businessName}
            </small>
          </div>
        </Link>

        <p className="menu-label">MAIN MENU</p>

        <nav className="navigation" aria-label="Main Menu">
          <NavLink
            to="/"
            end
            className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
          >
            ▦ <span>Dashboard</span>
          </NavLink>
          <NavLink
            to="/pos"
            className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
          >
            ⌘ <span>POS Billing</span>
          </NavLink>
          <NavLink
            to="/sales-history"
            className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
          >
            🧾 <span>Sales History</span>
          </NavLink>
          <NavLink
            to="/inventory"
            className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
          >
            ▣ <span>Inventory</span>
          </NavLink>
          <NavLink
            to="/purchases"
            className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
          >
            📦 <span>Purchases</span>
          </NavLink>
          <NavLink
            to="/orders"
            className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
          >
            ▤ <span>Orders</span>
          </NavLink>
          <NavLink
            to="/customers"
            className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
          >
            ♙ <span>Customers</span>
          </NavLink>
          {isAdmin && (
            <NavLink
              to="/employees"
              className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
            >
              ♧ <span>Employees</span>
            </NavLink>
          )}
          <NavLink
            to="/reports"
            className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
          >
            ▥ <span>Reports</span>
          </NavLink>
        </nav>

        <p className="menu-label">OTHER</p>

        <nav className="navigation" aria-label="Other Menu">
          <NavLink
            to="/assistant"
            className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
          >
            ✧ <span>AI Assistant</span>
          </NavLink>
          {isAdmin && (
            <NavLink
              to="/settings"
              className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
            >
              ⚙ <span>Settings</span>
            </NavLink>
          )}
        </nav>

        <div className="sidebar-bottom">
          {isAdmin && (
            <div className="upgrade-box">
              <div className="upgrade-icon">✧</div>
              <strong>Upgrade your business</strong>
              <p>
                Current plan: {settings.plan}. Unlock smarter business insights with AI.
              </p>
              <button
                type="button"
                onClick={() => navigate('/settings?tab=billing')}
              >
                Explore Plans →
              </button>
            </div>
          )}

          <div className="profile-wrapper">
            {isProfileMenuOpen && (
              <div className="profile-popover" role="menu">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsProfileMenuOpen(false)
                      navigate('/settings')
                    }}
                  >
                    ⚙ Business Settings
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setIsProfileMenuOpen(false)
                    navigate('/assistant')
                  }}
                >
                  ✧ Ask AI Assistant
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsProfileMenuOpen(false)
                    navigate('/reports')
                  }}
                >
                  ▥ View Reports
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsProfileMenuOpen(false)
                    void logout()
                  }}
                >
                  ↪ Sign Out
                </button>
              </div>
            )}
            <button
              type="button"
              className="profile profile-button"
              onClick={() => setIsProfileMenuOpen((prev) => !prev)}
              aria-expanded={isProfileMenuOpen}
              aria-label="Toggle account menu"
            >
              <div className="avatar">{initials}</div>
              <div className="profile-meta">
                <strong>{currentUser?.name ?? settings.adminName}</strong>
                <small>{currentUser?.role ?? settings.adminRole}</small>
              </div>
              <span className="profile-more">⋯</span>
            </button>
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <h1>{currentMeta.title}</h1>
            <p>{currentMeta.subtitle}</p>
          </div>
          <div className="topbar-actions">
            <button
              type="button"
              className="icon-button"
              onClick={() => {
                setIsNotifOpen(false)
                setIsSearchOpen(true)
              }}
              aria-label="Quick search"
              title="Search across workspace"
            >
              ⌕
            </button>

            <div className="notif-wrapper">
              <button
                type="button"
                className="icon-button notification"
                onClick={() => setIsNotifOpen((prev) => !prev)}
                aria-label="Notifications"
                aria-expanded={isNotifOpen}
                title="View alerts and notifications"
              >
                🔔
                {notificationCount > 0 && (
                  <span className="notif-badge">{notificationCount}</span>
                )}
              </button>

              {isNotifOpen && (
                <div className="notif-popover" role="region" aria-label="Notifications">
                  <div className="notif-header">
                    <strong>Notifications</strong>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => setIsNotifOpen(false)}
                    >
                      Close
                    </button>
                  </div>
                  {notificationCount === 0 ? (
                    <p className="notif-empty">All caught up! No pending alerts.</p>
                  ) : (
                    <div className="notif-list">
                      {settings.lowStockAlertsEnabled &&
                        lowStockProducts.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            className="notif-item"
                            onClick={() => {
                              setIsNotifOpen(false)
                              navigate('/inventory')
                            }}
                          >
                            <span className="notif-tag warning">LOW STOCK</span>
                            <strong>{item.name}</strong>
                            <small>
                              Only {item.stock} left ({item.sku})
                            </small>
                          </button>
                        ))}
                      {pendingOrders.map((order) => (
                        <button
                          key={order.id}
                          type="button"
                          className="notif-item"
                          onClick={() => {
                            setIsNotifOpen(false)
                            navigate('/orders')
                          }}
                        >
                          <span className="notif-tag info">{order.status.toUpperCase()}</span>
                          <strong>
                            {order.id} · {order.customer}
                          </strong>
                          <small>
                            {order.product} · {formatINR(order.amount)}
                          </small>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="topbar-account-wrapper">
              <button
                type="button"
                className="top-avatar top-avatar-btn"
                onClick={() => {
                  if (isAdmin) {
                    setIsTopMenuOpen(false)
                    navigate('/settings')
                  } else {
                    setIsNotifOpen(false)
                    setIsTopMenuOpen((prev) => !prev)
                  }
                }}
                aria-expanded={!isAdmin ? isTopMenuOpen : undefined}
                title={isAdmin ? 'Open Profile & Settings' : 'Open Account Menu'}
                aria-label={isAdmin ? 'Open Profile & Settings' : 'Open Account Menu'}
              >
                {initials}
              </button>

              {!isAdmin && isTopMenuOpen && (
                <div className="topbar-account-popover" role="menu">
                  <div className="topbar-account-meta">
                    <strong>{currentUser?.name ?? 'Staff Member'}</strong>
                    <small>{currentUser?.role ?? 'STAFF'}</small>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsTopMenuOpen(false)
                      navigate('/assistant')
                    }}
                  >
                    ✧ Ask AI Assistant
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsTopMenuOpen(false)
                      navigate('/reports')
                    }}
                  >
                    ▥ View Reports
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsTopMenuOpen(false)
                      void logout()
                    }}
                  >
                    ↪ Sign Out
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              className="secondary-btn mobile-signout-btn"
              onClick={() => {
                void logout()
              }}
            >
              Sign Out
            </button>
          </div>
        </header>

        {loadError && (
          <div className="form-error api-status-banner" role="alert">
            <span>
              <strong>Backend Connection Error:</strong> {loadError}
            </span>
            <button
              type="button"
              className="secondary-btn"
              onClick={() => {
                void reloadData()
              }}
            >
              Retry
            </button>
          </div>
        )}

        {isLoading ? (
          <section className="panel loading-panel">
            <p>Connecting to BizFlow AI backend and loading Supabase data...</p>
          </section>
        ) : (
          <Outlet />
        )}

        <footer className="footer">
          © 2026 BizFlow AI · {settings.businessName} · Smart Business Management Platform
        </footer>
      </main>

      <Modal
        isOpen={isSearchOpen}
        title="Quick Search"
        subtitle="Search products, orders, customers, or team members"
        onClose={() => {
          setIsSearchOpen(false)
          setSearchQuery('')
        }}
      >
        <div className="quick-search-box">
          <input
            type="search"
            className="form-input"
            placeholder="Type a product name, SKU, customer, or order ID..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            autoFocus
          />
          <div className="quick-search-results">
            {!searchQuery.trim() ? (
              <p className="empty-hint">
                Try searching &ldquo;Sneakers&rdquo;, &ldquo;#ORD-1024&rdquo;, or &ldquo;Aarav&rdquo;.
              </p>
            ) : searchResults.length === 0 ? (
              <p className="empty-hint">No matching records found for &ldquo;{searchQuery}&rdquo;.</p>
            ) : (
              searchResults.map((res, idx) => (
                <button
                  key={`${res.type}-${idx}`}
                  type="button"
                  className="search-result-row"
                  onClick={() => {
                    setIsSearchOpen(false)
                    setSearchQuery('')
                    navigate(res.path)
                  }}
                >
                  <span className="search-type-pill">{res.type}</span>
                  <div>
                    <strong>{res.label}</strong>
                    <small>{res.detail}</small>
                  </div>
                  <span>→</span>
                </button>
              ))
            )}
          </div>
        </div>
      </Modal>
    </div>
  )
}
