import { Link } from 'react-router-dom'

export function NotFoundPage() {
  return (
    <section className="panel not-found-panel">
      <span className="banner-tag not-found-tag">404 · PAGE NOT FOUND</span>
      <h2>This route does not exist</h2>
      <p>
        The page you requested could not be found. Return to the main dashboard or select a section from the sidebar.
      </p>
      <Link to="/" className="primary-btn link-btn">
        Back to Dashboard →
      </Link>
    </section>
  )
}
