import { useNavigate } from 'react-router-dom'
import { SalesHistorySection } from '../components/SalesHistorySection'

export function SalesHistoryPage() {
  const navigate = useNavigate()

  return (
    <>
      <section className="panel report-controls-panel">
        <div className="page-toolbar no-margin">
          <div>
            <strong>POS Transaction Ledger</strong>
            <p className="subtle-inline-text">
              Completed point-of-sale bills, itemized quantities, and payment recording status.
            </p>
          </div>
          <button
            type="button"
            className="primary-btn"
            onClick={() => navigate('/pos')}
          >
            + New POS Sale
          </button>
        </div>
      </section>

      <SalesHistorySection />
    </>
  )
}
