import { Component } from 'react'
import type { ReactNode } from 'react'

interface ErrorBoundaryState {
  hasError: boolean
}

export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch() {
    // Prevent raw internal React tracebacks from reaching end users
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="auth-gate-shell">
          <div className="panel auth-card" role="alert">
            <h3>Something went wrong</h3>
            <p className="subtle-inline-text" style={{ marginTop: 8, marginBottom: 16 }}>
              We encountered an unexpected screen problem. Your saved business records are safe.
            </p>
            <button
              type="button"
              className="primary-btn auth-submit-btn"
              onClick={() => window.location.reload()}
            >
              Reload Page
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
