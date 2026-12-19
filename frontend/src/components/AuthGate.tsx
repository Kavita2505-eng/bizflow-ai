import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { useBizFlow } from '../context/bizFlowStore'
import { sanitizeUserError } from '../utils/validation'
import { BrandMark } from './BrandMark'

type AuthMode = 'login' | 'register' | 'setup'

export function AuthGate({ children }: { children: ReactNode }) {
  const {
    currentUser,
    isAuthChecking,
    setupRequired,
    authNotice,
    clearAuthNotice,
    loadError,
    login,
    setupAdmin,
    registerBusiness,
  } = useBizFlow()

  const [selectedMode, setSelectedMode] = useState<'login' | 'register'>('login')
  const [businessName, setBusinessName] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authError, setAuthError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (isAuthChecking) {
    return (
      <div className="auth-gate-shell">
        <div className="panel auth-card">
          <div className="auth-brand">
            <BrandMark variant="light" size={44} className="brand-mark-svg" />
            <div>
              <h2>
                BizFlow <span>AI</span>
              </h2>
              <small>Verifying your session...</small>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (currentUser) {
    return <>{children}</>
  }

  const activeMode: AuthMode =
    setupRequired && selectedMode !== 'register' ? 'setup' : selectedMode

  const switchMode = (nextMode: 'login' | 'register') => {
    setSelectedMode(nextMode)
    setAuthError(null)
    clearAuthNotice()
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setAuthError(null)
    clearAuthNotice()
    setIsSubmitting(true)
    try {
      if (activeMode === 'setup') {
        await setupAdmin(
          name.trim(),
          email.trim(),
          password,
          businessName.trim() || undefined
        )
      } else if (activeMode === 'register') {
        await registerBusiness(
          businessName.trim(),
          name.trim(),
          email.trim(),
          password
        )
      } else {
        await login(email.trim(), password)
      }
      setSelectedMode('login')
      setPassword('')
    } catch (err) {
      setAuthError(
        sanitizeUserError(err, 'Unable to sign in. Please check your details and try again.')
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="auth-gate-shell">
      <div className="panel auth-card">
        <div className="auth-brand">
          <BrandMark variant="light" size={44} className="brand-mark-svg" />
          <div>
            <h2>
              BizFlow <span>AI</span>
            </h2>
            <small>Multi-Business SaaS Platform</small>
          </div>
        </div>

        <div className="auth-mode-tabs" role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            role="tab"
            aria-selected={activeMode !== 'register'}
            className={`tab-pill${activeMode !== 'register' ? ' active' : ''}`}
            onClick={() => switchMode('login')}
          >
            {setupRequired ? 'First Admin Setup' : 'Sign In'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeMode === 'register'}
            className={`tab-pill${activeMode === 'register' ? ' active' : ''}`}
            onClick={() => switchMode('register')}
          >
            Register New Business
          </button>
        </div>

        <div className="auth-heading">
          <h3>
            {activeMode === 'setup'
              ? 'Create First Administrator Account'
              : activeMode === 'register'
                ? 'Create Your Business Workspace'
                : 'Sign In to BizFlow AI'}
          </h3>
          <p>
            {activeMode === 'setup'
              ? 'Claim the primary business workspace and create its administrator account in PostgreSQL.'
              : activeMode === 'register'
                ? 'Register a new isolated business workspace with its own inventory, POS, suppliers, and customers.'
                : 'Sign in to access your isolated business workspace.'}
          </p>
        </div>

        {authNotice && !authError && (
          <div className="form-notice" role="status">
            {authNotice}
          </div>
        )}

        {(authError || loadError) && (
          <div className="form-error" role="alert">
            {authError || loadError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="modal-form">
          {(activeMode === 'register' || activeMode === 'setup') && (
            <div className="form-field">
              <label htmlFor="auth-business-name">
                {activeMode === 'setup' ? 'Business Name (optional)' : 'Business Name'}
              </label>
              <input
                id="auth-business-name"
                type="text"
                className="form-input"
                placeholder={
                  activeMode === 'setup'
                    ? 'BizFlow Retail Pvt. Ltd.'
                    : 'e.g. Horizon Grocers Pvt. Ltd.'
                }
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                required={activeMode === 'register'}
              />
            </div>
          )}

          {(activeMode === 'register' || activeMode === 'setup') && (
            <div className="form-field">
              <label htmlFor="auth-name">Full Name</label>
              <input
                id="auth-name"
                type="text"
                className="form-input"
                placeholder="e.g. Kavita Kumari"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
          )}

          <div className="form-field">
            <label htmlFor="auth-email">Email Address</label>
            <input
              id="auth-email"
              type="email"
              className="form-input"
              placeholder="name@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="auth-password">Password</label>
            <input
              id="auth-password"
              type="password"
              className="form-input"
              placeholder={
                activeMode === 'login'
                  ? 'Enter your password'
                  : 'Minimum 8 characters'
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={
                activeMode === 'login' ? 'current-password' : 'new-password'
              }
              minLength={activeMode === 'login' ? 1 : 8}
              required
            />
          </div>

          <button
            type="submit"
            className="primary-btn auth-submit-btn"
            disabled={isSubmitting}
          >
            {isSubmitting
              ? activeMode === 'setup'
                ? 'Creating Admin Account...'
                : activeMode === 'register'
                  ? 'Creating Workspace...'
                  : 'Signing In...'
              : activeMode === 'setup'
                ? 'Create Admin & Claim Workspace'
                : activeMode === 'register'
                  ? 'Register Business & Continue'
                  : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  )
}
