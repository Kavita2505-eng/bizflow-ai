import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  createUserApi,
  deleteTeamUserApi,
  fetchAIUsageApi,
  fetchAppLogsApi,
  fetchUsersApi,
  resetTeamUserPasswordApi,
  updateTeamUserRoleApi,
} from '../api/bizflowApi'
import { Modal } from '../components/Modal'
import { useBizFlow } from '../context/bizFlowStore'
import { useToast } from '../context/toastStore'
import type {
  AIUsageLogEntry,
  AIUsageResponse,
  AppLogEntry,
  AuthRole,
  AuthUser,
  PlanTier,
} from '../types/bizflow'
import {
  MAX_NUMERIC_VALUE,
  blockInvalidNumberKeys,
  sanitizeUserError,
  validateNumberInput,
} from '../utils/validation'

type SettingsTab = 'profile' | 'alerts' | 'billing' | 'team' | 'logs'

const PLANS: Array<{
  tier: PlanTier
  price: string
  description: string
  features: string[]
}> = [
  {
    tier: 'Starter',
    price: '₹0 / mo',
    description: 'Essential inventory & order tracking for growing stores.',
    features: ['Up to 500 SKUs', 'Basic AI insights', 'CSV report exports'],
  },
  {
    tier: 'Growth Pro',
    price: '₹2,499 / mo',
    description: 'Automated restock alerts and multi-team workflows.',
    features: ['Unlimited SKUs', 'Smart AI forecasting', 'Priority team support'],
  },
  {
    tier: 'Enterprise',
    price: '₹7,999 / mo',
    description: 'Dedicated infrastructure and custom ERP integrations.',
    features: ['Multi-warehouse sync', 'Custom AI models', '24/7 SLA'],
  },
]

export function SettingsPage() {
  const navigate = useNavigate()
  const { currentUser, settings } = useBizFlow()

  if (currentUser?.role !== 'ADMIN') {
    return (
      <section className="panel">
        <div className="page-toolbar">
          <div>
            <h3>Administrator Access Required</h3>
            <p className="subtle-inline-text">
              Business settings, team accounts, and billing plans can only be managed by an administrator.
            </p>
          </div>
          <button type="button" className="primary-btn" onClick={() => navigate('/')}>
            Back to Dashboard
          </button>
        </div>
      </section>
    )
  }

  const settingsKey = `${currentUser.businessId}:${settings.businessName}:${settings.adminName}:${settings.adminRole}:${settings.adminEmail}:${settings.lowStockThreshold}`
  return <SettingsPageContent key={settingsKey} />
}

function SettingsPageContent() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { currentUser, settings, updateSettings, resetDemoData } = useBizFlow()
  const toast = useToast()

  const tabParam = searchParams.get('tab')
  const activeTab: SettingsTab =
    tabParam === 'alerts' ||
    tabParam === 'billing' ||
    tabParam === 'team' ||
    tabParam === 'logs'
      ? tabParam
      : 'profile'

  const [businessName, setBusinessName] = useState(settings.businessName)
  const [adminName, setAdminName] = useState(settings.adminName)
  const [adminRole, setAdminRole] = useState(settings.adminRole)
  const [adminEmail, setAdminEmail] = useState(settings.adminEmail)
  const [lowStockThreshold, setLowStockThreshold] = useState(
    String(settings.lowStockThreshold)
  )
  const [saveMessage, setSaveMessage] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const [teamUsers, setTeamUsers] = useState<AuthUser[]>([])
  const [hasLoadedTeam, setHasLoadedTeam] = useState(false)
  const [memberName, setMemberName] = useState('')
  const [memberEmail, setMemberEmail] = useState('')
  const [memberPassword, setMemberPassword] = useState('')
  const [memberRole, setMemberRole] = useState<AuthRole>('STAFF')
  const [busyUserId, setBusyUserId] = useState<string | null>(null)
  const [resetTargetUser, setResetTargetUser] = useState<AuthUser | null>(null)
  const [resetPasswordInput, setResetPasswordInput] = useState('')
  const [resetPasswordError, setResetPasswordError] = useState<string | null>(null)
  const [userToDelete, setUserToDelete] = useState<AuthUser | null>(null)

  const [appLogs, setAppLogs] = useState<AppLogEntry[]>([])
  const [aiUsageLogs, setAiUsageLogs] = useState<AIUsageLogEntry[]>([])
  const [aiUsageSummary, setAiUsageSummary] = useState<AIUsageResponse['summary'] | null>(null)
  const [logsSearch, setLogsSearch] = useState('')
  const [logsCategoryFilter, setLogsCategoryFilter] = useState('ALL')
  const [aiStatusFilter, setAiStatusFilter] = useState('ALL')
  const [loadedLogsKey, setLoadedLogsKey] = useState<string | null>(null)

  const currentLogsKey = `${logsSearch.trim()}|${logsCategoryFilter}|${aiStatusFilter}`
  const isLoadingLogs = activeTab === 'logs' && loadedLogsKey !== currentLogsKey

  const isLoadingTeam = activeTab === 'team' && !hasLoadedTeam

  useEffect(() => {
    if (activeTab !== 'team' || currentUser?.role !== 'ADMIN') return
    let active = true
    void fetchUsersApi()
      .then((rows) => {
        if (active) {
          setTeamUsers(rows)
          setHasLoadedTeam(true)
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setErrorMessage(
            sanitizeUserError(err, 'Unable to load team accounts.')
          )
          setHasLoadedTeam(true)
        }
      })
    return () => {
      active = false
    }
  }, [activeTab, currentUser?.role])

  useEffect(() => {
    if (activeTab !== 'logs' || currentUser?.role !== 'ADMIN') return
    let active = true
    void Promise.all([
      fetchAppLogsApi({
        q: logsSearch.trim() || undefined,
        category: logsCategoryFilter === 'ALL' ? undefined : logsCategoryFilter,
        limit: 50,
      }),
      fetchAIUsageApi({
        q: logsSearch.trim() || undefined,
        status: aiStatusFilter === 'ALL' ? undefined : aiStatusFilter,
        limit: 50,
      }),
    ])
      .then(([appRes, aiRes]) => {
        if (!active) return
        setAppLogs(appRes)
        setAiUsageLogs(aiRes.logs)
        setAiUsageSummary(aiRes.summary)
        setLoadedLogsKey(currentLogsKey)
      })
      .catch((err: unknown) => {
        if (active) {
          toast.error(sanitizeUserError(err, 'Unable to load activity and AI cost logs.'))
          setLoadedLogsKey(currentLogsKey)
        }
      })
    return () => {
      active = false
    }
  }, [activeTab, aiStatusFilter, currentLogsKey, currentUser?.role, logsCategoryFilter, logsSearch, toast])

  const switchTab = (tab: SettingsTab) => {
    setSearchParams({ tab })
  }

  const showToast = (msg: string) => {
    setErrorMessage(null)
    setSaveMessage(msg)
    toast.success(msg)
    setTimeout(() => setSaveMessage(null), 3000)
  }

  const handleProfileSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setIsSaving(true)
    setErrorMessage(null)
    try {
      await updateSettings({
        businessName: businessName.trim() || 'BizFlow Retail Pvt. Ltd.',
        adminName: adminName.trim() || 'Business Admin',
        adminRole: adminRole.trim() || 'Administrator',
        adminEmail: adminEmail.trim() || 'admin@bizflow.ai',
      })
      showToast('Business profile saved!')
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to save profile.'
      )
    } finally {
      setIsSaving(false)
    }
  }

  const handleAlertsSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const check = validateNumberInput(lowStockThreshold, {
      fieldName: 'Low stock alert threshold',
      min: 1,
      maxDecimals: 0,
      integerOnly: true,
    })
    if (!check.ok) {
      setErrorMessage(check.error)
      toast.warning(check.error)
      return
    }
    setIsSaving(true)
    setErrorMessage(null)
    try {
      await updateSettings({
        lowStockThreshold: check.value,
      })
      showToast('Alert threshold updated!')
    } catch (err) {
      setErrorMessage(
        sanitizeUserError(err, 'Unable to save preferences.')
      )
    } finally {
      setIsSaving(false)
    }
  }

  const handleReset = async () => {
    setIsSaving(true)
    setErrorMessage(null)
    try {
      await resetDemoData()
      setBusinessName('BizFlow Retail Pvt. Ltd.')
      setAdminName('Business Admin')
      setAdminRole('Administrator')
      setAdminEmail('admin@bizflow.ai')
      setLowStockThreshold('10')
      showToast('Database demo data restored to defaults.')
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to reset demo data.'
      )
    } finally {
      setIsSaving(false)
    }
  }

  const handleCreateTeamUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setIsSaving(true)
    setErrorMessage(null)
    try {
      const created = await createUserApi({
        name: memberName.trim(),
        email: memberEmail.trim(),
        password: memberPassword,
        role: memberRole,
      })
      setTeamUsers((prev) => [...prev, created])
      setMemberName('')
      setMemberEmail('')
      setMemberPassword('')
      setMemberRole('STAFF')
      showToast(`Created ${created.role} account for ${created.email}.`)
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to create team user.'
      )
    } finally {
      setIsSaving(false)
    }
  }

  const handleRoleChange = async (user: AuthUser, nextRole: AuthRole) => {
    if (user.role === nextRole) return
    setBusyUserId(user.id)
    setErrorMessage(null)
    try {
      const updated = await updateTeamUserRoleApi(user.id, nextRole)
      setTeamUsers((prev) => prev.map((u) => (u.id === user.id ? updated : u)))
      showToast(`Updated ${updated.email} to ${updated.role}.`)
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to update team role.'
      )
    } finally {
      setBusyUserId(null)
    }
  }

  const handleResetPasswordSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!resetTargetUser) return
    if (resetPasswordInput.length < 8) {
      setResetPasswordError('Password must be at least 8 characters long.')
      return
    }
    setBusyUserId(resetTargetUser.id)
    setResetPasswordError(null)
    try {
      await resetTeamUserPasswordApi(resetTargetUser.id, resetPasswordInput)
      const targetEmail = resetTargetUser.email
      setResetTargetUser(null)
      setResetPasswordInput('')
      showToast(`Password reset for ${targetEmail}. Active sessions revoked.`)
    } catch (err) {
      setResetPasswordError(
        err instanceof Error ? err.message : 'Unable to reset password.'
      )
    } finally {
      setBusyUserId(null)
    }
  }

  const handleDeleteTeamUser = async (user: AuthUser) => {
    setBusyUserId(user.id)
    setErrorMessage(null)
    try {
      await deleteTeamUserApi(user.id)
      setTeamUsers((prev) => prev.filter((u) => u.id !== user.id))
      showToast(`Removed team account ${user.email}.`)
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to remove team user.'
      )
    } finally {
      setBusyUserId(null)
    }
  }

  return (
    <section className="panel">
      <div className="page-toolbar">
        <div className="toolbar-filters">
          <button
            type="button"
            className={`tab-pill${activeTab === 'profile' ? ' active' : ''}`}
            onClick={() => switchTab('profile')}
          >
            Business Profile
          </button>
          <button
            type="button"
            className={`tab-pill${activeTab === 'team' ? ' active' : ''}`}
            onClick={() => switchTab('team')}
          >
            Team Accounts
          </button>
          <button
            type="button"
            className={`tab-pill${activeTab === 'alerts' ? ' active' : ''}`}
            onClick={() => switchTab('alerts')}
          >
            Alerts &amp; Data
          </button>
          <button
            type="button"
            className={`tab-pill${activeTab === 'billing' ? ' active' : ''}`}
            onClick={() => switchTab('billing')}
          >
            Plans &amp; Billing
          </button>
          <button
            type="button"
            className={`tab-pill${activeTab === 'logs' ? ' active' : ''}`}
            onClick={() => switchTab('logs')}
          >
            Activity &amp; AI Cost Logs
          </button>
        </div>
        {saveMessage && <span className="save-toast">{saveMessage}</span>}
      </div>

      {errorMessage && <div className="form-error">{errorMessage}</div>}

      {activeTab === 'profile' && (
        <form className="settings-form" onSubmit={handleProfileSave}>
          <div className="form-row">
            <div className="form-field">
              <label htmlFor="biz-name">Business Name</label>
              <input
                id="biz-name"
                type="text"
                className="form-input"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                required
              />
            </div>
            <div className="form-field">
              <label htmlFor="admin-email">Admin Email</label>
              <input
                id="admin-email"
                type="email"
                className="form-input"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-field">
              <label htmlFor="admin-name">Administrator Name</label>
              <input
                id="admin-name"
                type="text"
                className="form-input"
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                required
              />
            </div>
            <div className="form-field">
              <label htmlFor="admin-role">Role Title</label>
              <input
                id="admin-role"
                type="text"
                className="form-input"
                value={adminRole}
                onChange={(e) => setAdminRole(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="settings-actions">
            <button type="submit" className="primary-btn" disabled={isSaving}>
              {isSaving ? 'Saving...' : 'Save Profile Changes'}
            </button>
          </div>
        </form>
      )}

      {activeTab === 'alerts' && (
        <div className="settings-alerts-wrap">
          <form className="settings-form" onSubmit={handleAlertsSave}>
            <div className="form-field">
              <label htmlFor="low-stock-threshold">
                Low Stock Alert Threshold (units)
              </label>
              <input
                id="low-stock-threshold"
                type="number"
                min="1"
                max={MAX_NUMERIC_VALUE}
                step="1"
                className="form-input"
                placeholder="e.g. 10 (up to 9,999,999)"
                onKeyDown={blockInvalidNumberKeys}
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(e.target.value)}
              />
              <small className="input-hint">
                You will get a reminder when stock falls below this number.
              </small>
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={settings.lowStockAlertsEnabled}
                onChange={(e) => {
                  void updateSettings({
                    lowStockAlertsEnabled: e.target.checked,
                  })
                }}
              />
              <span>Show live low-stock alerts in topbar notifications</span>
            </label>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={settings.emailDigestEnabled}
                onChange={(e) => {
                  void updateSettings({ emailDigestEnabled: e.target.checked })
                }}
              />
              <span>Enable daily AI summary digest</span>
            </label>

            <div className="settings-actions">
              <button type="submit" className="primary-btn" disabled={isSaving}>
                {isSaving ? 'Saving...' : 'Save Preferences'}
              </button>
              {!import.meta.env.PROD && (
                <button
                  type="button"
                  className="secondary-btn"
                  disabled={isSaving}
                  onClick={handleReset}
                >
                  Reset Demo Data
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {activeTab === 'team' && (
        <div className="settings-alerts-wrap">
          <form className="settings-form" onSubmit={handleCreateTeamUser}>
            <div className="form-row">
              <div className="form-field">
                <label htmlFor="team-name">Full Name</label>
                <input
                  id="team-name"
                  type="text"
                  className="form-input"
                  placeholder="e.g. Meera Staff"
                  value={memberName}
                  onChange={(e) => setMemberName(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label htmlFor="team-email">Work Email</label>
                <input
                  id="team-email"
                  type="email"
                  className="form-input"
                  placeholder="staff@company.com"
                  value={memberEmail}
                  onChange={(e) => setMemberEmail(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="form-row">
              <div className="form-field">
                <label htmlFor="team-password">Temporary Password</label>
                <input
                  id="team-password"
                  type="password"
                  className="form-input"
                  placeholder="Minimum 8 characters"
                  value={memberPassword}
                  onChange={(e) => setMemberPassword(e.target.value)}
                  minLength={8}
                  required
                />
              </div>
              <div className="form-field">
                <label htmlFor="team-role">Role</label>
                <select
                  id="team-role"
                  className="form-select full-width"
                  value={memberRole}
                  onChange={(e) => setMemberRole(e.target.value as AuthRole)}
                >
                  <option value="STAFF">STAFF</option>
                  <option value="ADMIN">ADMIN</option>
                </select>
              </div>
            </div>

            <div className="settings-actions">
              <button type="submit" className="primary-btn" disabled={isSaving}>
                {isSaving ? 'Creating...' : '+ Add Team Account'}
              </button>
            </div>
          </form>

          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>NAME</th>
                  <th>EMAIL</th>
                  <th>ROLE</th>
                  <th>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {isLoadingTeam ? (
                  <tr>
                    <td colSpan={4} className="empty-table-cell">
                      Loading business user accounts...
                    </td>
                  </tr>
                ) : teamUsers.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="empty-table-cell">
                      No user accounts found.
                    </td>
                  </tr>
                ) : (
                  teamUsers.map((u) => {
                    const isSelf = u.id === currentUser?.id
                    const isBusy = busyUserId === u.id
                    return (
                      <tr key={u.id}>
                        <td>
                          <strong>{u.name}</strong>
                          {isSelf && (
                            <span className="subtle-inline-text"> (You)</span>
                          )}
                        </td>
                        <td>{u.email}</td>
                        <td>
                          {isSelf ? (
                            <span className="status completed">{u.role}</span>
                          ) : (
                            <select
                              aria-label={`Role for ${u.email}`}
                              className="form-select"
                              value={u.role}
                              disabled={isBusy}
                              onChange={(e) => {
                                void handleRoleChange(
                                  u,
                                  e.target.value as AuthRole
                                )
                              }}
                            >
                              <option value="STAFF">STAFF</option>
                              <option value="ADMIN">ADMIN</option>
                            </select>
                          )}
                        </td>
                        <td>
                          <div className="table-actions">
                            <button
                              type="button"
                              className="action-btn edit-btn"
                              disabled={isBusy}
                              onClick={() => {
                                setResetTargetUser(u)
                                setResetPasswordInput('')
                                setResetPasswordError(null)
                              }}
                            >
                              Reset Password
                            </button>
                            {!isSelf && (
                              <button
                                type="button"
                                className="action-btn delete-btn"
                                disabled={isBusy}
                                onClick={() => setUserToDelete(u)}
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'billing' && (
        <div className="plans-grid">
          {PLANS.map((plan) => {
            const isCurrent = settings.plan === plan.tier
            return (
              <article
                key={plan.tier}
                className={`plan-card${isCurrent ? ' current' : ''}`}
              >
                <div className="plan-header">
                  <h4>{plan.tier}</h4>
                  {isCurrent && <span className="status completed">Active</span>}
                </div>
                <div className="plan-price">{plan.price}</div>
                <p>{plan.description}</p>
                <ul>
                  {plan.features.map((feat) => (
                    <li key={feat}>✓ {feat}</li>
                  ))}
                </ul>
                <button
                  type="button"
                  className={isCurrent ? 'secondary-btn' : 'primary-btn'}
                  disabled={isCurrent || isSaving}
                  onClick={() => {
                    void updateSettings({ plan: plan.tier })
                      .then(() => showToast(`Switched to ${plan.tier} plan!`))
                      .catch((err: unknown) =>
                        setErrorMessage(
                          err instanceof Error
                            ? err.message
                            : 'Unable to update plan.'
                        )
                      )
                  }}
                >
                  {isCurrent ? 'Current Plan' : `Switch to ${plan.tier}`}
                </button>
              </article>
            )
          })}
        </div>
      )}
      {activeTab === 'logs' && (
        <div className="settings-alerts-wrap">
          <div className="logs-summary-grid">
            <article className="metric-card">
              <div className="metric-label">AI Requests</div>
              <div className="metric-value">
                {aiUsageSummary?.totalRequests ?? 0}
              </div>
              <small className="input-hint">
                Logged AI completions &amp; fallback attempts
              </small>
            </article>
            <article className="metric-card">
              <div className="metric-label">Tokens Used</div>
              <div className="metric-value">
                {(
                  (aiUsageSummary?.totalInputTokens ?? 0) +
                  (aiUsageSummary?.totalOutputTokens ?? 0)
                ).toLocaleString()}
              </div>
              <small className="input-hint">
                In: {(aiUsageSummary?.totalInputTokens ?? 0).toLocaleString()} · Out:{' '}
                {(aiUsageSummary?.totalOutputTokens ?? 0).toLocaleString()}
              </small>
            </article>
            <article className="metric-card">
              <div className="metric-label">Tracked AI Cost (USD)</div>
              <div className="metric-value">
                {aiUsageSummary && aiUsageSummary.totalCost !== null
                  ? `$${aiUsageSummary.totalCost.toFixed(6)}`
                  : 'Unavailable'}
              </div>
              <small className="input-hint">
                Using verified provider pricing (null if unavailable)
              </small>
            </article>
          </div>

          <div className="logs-filter-bar">
            <input
              type="search"
              className="form-input"
              placeholder="Search logs by action, model, or message..."
              value={logsSearch}
              onChange={(e) => setLogsSearch(e.target.value)}
            />
            <select
              aria-label="Filter application log category"
              className="form-select"
              value={logsCategoryFilter}
              onChange={(e) => setLogsCategoryFilter(e.target.value)}
            >
              <option value="ALL">All Event Categories</option>
              <option value="AUTH">Auth</option>
              <option value="ORDER">Orders</option>
              <option value="PRODUCT">Inventory</option>
              <option value="SALE">POS Sales</option>
              <option value="PURCHASE">Purchases</option>
              <option value="CUSTOMER">Customers</option>
              <option value="AI">AI</option>
              <option value="SYSTEM">System</option>
              <option value="DATABASE">Database</option>
            </select>
            <select
              aria-label="Filter AI request status"
              className="form-select"
              value={aiStatusFilter}
              onChange={(e) => setAiStatusFilter(e.target.value)}
            >
              <option value="ALL">All AI Statuses</option>
              <option value="SUCCESS">Success</option>
              <option value="FALLBACK">Fallback</option>
              <option value="RATE_LIMITED">Rate Limited</option>
              <option value="TIMEOUT">Timeout</option>
              <option value="FAILED">Failed</option>
            </select>
          </div>

          <h4>AI Usage &amp; Cost History</h4>
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>TIME</th>
                  <th>MODEL</th>
                  <th>TYPE</th>
                  <th>TOKENS (IN / OUT)</th>
                  <th>COST (USD)</th>
                  <th>SPEED</th>
                  <th>STATUS</th>
                </tr>
              </thead>
              <tbody>
                {isLoadingLogs ? (
                  <tr>
                    <td colSpan={7} className="empty-table-cell">
                      Loading AI usage records...
                    </td>
                  </tr>
                ) : aiUsageLogs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="empty-table-cell">
                      No AI usage records found for this filter.
                    </td>
                  </tr>
                ) : (
                  aiUsageLogs.map((row) => (
                    <tr key={row.id}>
                      <td>{new Date(row.createdAt).toLocaleString()}</td>
                      <td>
                        <strong>{row.model}</strong>
                        <div className="input-hint">{row.provider}</div>
                      </td>
                      <td>{row.capability}</td>
                      <td>
                        {row.inputTokens !== null || row.outputTokens !== null
                          ? `${row.inputTokens ?? '—'} / ${row.outputTokens ?? '—'}`
                          : 'Unavailable'}
                      </td>
                      <td>
                        {row.totalCost !== null
                          ? `$${row.totalCost.toFixed(6)}`
                          : 'Unavailable'}
                      </td>
                      <td>{row.durationMs} ms</td>
                      <td>
                        <span
                          className={`status ${
                            row.status === 'SUCCESS' || row.status === 'FALLBACK'
                              ? 'completed'
                              : 'pending'
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <h4>Business Activity &amp; System Events</h4>
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>TIME</th>
                  <th>CATEGORY</th>
                  <th>LEVEL</th>
                  <th>ACTION</th>
                  <th>MESSAGE</th>
                </tr>
              </thead>
              <tbody>
                {isLoadingLogs ? (
                  <tr>
                    <td colSpan={5} className="empty-table-cell">
                      Loading activity logs...
                    </td>
                  </tr>
                ) : appLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="empty-table-cell">
                      No activity logs match this filter.
                    </td>
                  </tr>
                ) : (
                  appLogs.map((entry) => (
                    <tr key={entry.id}>
                      <td>{new Date(entry.createdAt).toLocaleString()}</td>
                      <td>{entry.category}</td>
                      <td>
                        <span
                          className={`status ${
                            entry.level === 'ERROR'
                              ? 'pending'
                              : entry.level === 'WARN'
                                ? 'processing'
                                : 'completed'
                          }`}
                        >
                          {entry.level}
                        </span>
                      </td>
                      <td>
                        <strong>{entry.action}</strong>
                      </td>
                      <td>{entry.message}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        isOpen={Boolean(userToDelete)}
        title="Remove Team Account"
        subtitle="Please confirm before removing access."
        onClose={() => setUserToDelete(null)}
      >
        <div className="modal-form">
          <p className="confirm-message">
            Remove <strong>{userToDelete?.name}</strong> ({userToDelete?.email}) from your workspace? They will be signed out right away.
          </p>
          <div className="modal-actions">
            <button
              type="button"
              className="secondary-btn"
              onClick={() => setUserToDelete(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="danger-btn"
              disabled={Boolean(userToDelete && busyUserId === userToDelete.id)}
              onClick={() => {
                if (!userToDelete) return
                const target = userToDelete
                setUserToDelete(null)
                void handleDeleteTeamUser(target)
              }}
            >
              Remove Account
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={Boolean(resetTargetUser)}
        title="Reset Team Member Password"
        subtitle={
          resetTargetUser
            ? `Set a new password for ${resetTargetUser.name} (${resetTargetUser.email}). Active sessions will be signed out.`
            : undefined
        }
        onClose={() => {
          setResetTargetUser(null)
          setResetPasswordInput('')
          setResetPasswordError(null)
        }}
      >
        <form className="modal-form" onSubmit={handleResetPasswordSubmit}>
          {resetPasswordError && (
            <div className="form-error">{resetPasswordError}</div>
          )}
          <div className="form-field">
            <label htmlFor="reset-member-password">New Password</label>
            <input
              id="reset-member-password"
              type="password"
              className="form-input"
              placeholder="Minimum 8 characters"
              value={resetPasswordInput}
              onChange={(e) => setResetPasswordInput(e.target.value)}
              minLength={8}
              required
              autoFocus
            />
          </div>
          <div className="modal-actions">
            <button
              type="button"
              className="secondary-btn"
              onClick={() => {
                setResetTargetUser(null)
                setResetPasswordInput('')
                setResetPasswordError(null)
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="primary-btn"
              disabled={Boolean(resetTargetUser && busyUserId === resetTargetUser.id)}
            >
              {resetTargetUser && busyUserId === resetTargetUser.id
                ? 'Resetting...'
                : 'Reset Password'}
            </button>
          </div>
        </form>
      </Modal>
    </section>
  )
}
