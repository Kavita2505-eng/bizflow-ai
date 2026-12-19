import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import './App.css'
import { AuthGate } from './components/AuthGate'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Layout } from './components/Layout'
import { ToastContainer } from './components/ToastContainer'
import { BizFlowProvider } from './context/BizFlowContext'
import { ToastProvider } from './context/ToastContext'
import { useBizFlow } from './context/bizFlowStore'
import { AIAssistantPage } from './pages/AIAssistantPage'
import { CustomersPage } from './pages/CustomersPage'
import { DashboardPage } from './pages/DashboardPage'
import { EmployeesPage } from './pages/EmployeesPage'
import { InventoryPage } from './pages/InventoryPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { OrdersPage } from './pages/OrdersPage'
import { POSPage } from './pages/POSPage'
import { PurchasesPage } from './pages/PurchasesPage'
import { ReportsPage } from './pages/ReportsPage'
import { SalesHistoryPage } from './pages/SalesHistoryPage'
import { SettingsPage } from './pages/SettingsPage'

function AdminRoute({
  children,
  description,
}: {
  children: ReactNode
  description: string
}) {
  const navigate = useNavigate()
  const { currentUser } = useBizFlow()

  if (currentUser?.role !== 'ADMIN') {
    return (
      <section className="panel">
        <div className="page-toolbar">
          <div>
            <h3>Administrator Access Required</h3>
            <p className="subtle-inline-text">{description}</p>
          </div>
          <button
            type="button"
            className="primary-btn"
            onClick={() => navigate('/')}
          >
            Back to Dashboard
          </button>
        </div>
      </section>
    )
  }

  return <>{children}</>
}

function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <BizFlowProvider>
          <AuthGate>
            <BrowserRouter>
              <Routes>
                <Route element={<Layout />}>
                  <Route path="/" element={<DashboardPage />} />
                  <Route path="/dashboard" element={<Navigate to="/" replace />} />
                  <Route path="/pos" element={<POSPage />} />
                  <Route path="/sales-history" element={<SalesHistoryPage />} />
                  <Route path="/inventory" element={<InventoryPage />} />
                  <Route path="/purchases" element={<PurchasesPage />} />
                  <Route path="/orders" element={<OrdersPage />} />
                  <Route path="/customers" element={<CustomersPage />} />
                  <Route
                    path="/employees"
                    element={
                      <AdminRoute description="Employee records can only be viewed or managed by an administrator of your business.">
                        <EmployeesPage />
                      </AdminRoute>
                    }
                  />
                  <Route path="/reports" element={<ReportsPage />} />
                  <Route path="/assistant" element={<AIAssistantPage />} />
                  <Route path="/ai-assistant" element={<Navigate to="/assistant" replace />} />
                  <Route
                    path="/settings"
                    element={
                      <AdminRoute description="Business settings, team accounts, logs, and billing plans can only be managed by an administrator.">
                        <SettingsPage />
                      </AdminRoute>
                    }
                  />
                  <Route path="*" element={<NotFoundPage />} />
                </Route>
              </Routes>
            </BrowserRouter>
          </AuthGate>
        </BizFlowProvider>
        <ToastContainer />
      </ToastProvider>
    </ErrorBoundary>
  )
}

export default App
