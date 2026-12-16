import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  createUserApi,
  deleteTeamUserApi,
  fetchUsersApi,
  resetTeamUserPasswordApi,
  updateTeamUserRoleApi,
} from '../api/bizflowApi'
import { Modal } from '../components/Modal'
import { useBizFlow } from '../context/bizFlowStore'
import type { AuthRole, AuthUser, PlanTier } from '../types/bizflow'

type SettingsTab = 'profile' | 'alerts' | 'billing' | 'team'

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

  const tabParam = searchParams.get('tab')
  const activeTab: SettingsTab =
    tabParam === 'alerts' || tabParam === 'billing' || tabParam === 'team'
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
            err instanceof Error ? err.message : 'Unable to load team accounts.'
          )
          setHasLoadedTeam(true)
        }
      })
    return () => {
      active = false
    }
  }, [activeTab, currentUser?.role])

  const switchTab = (tab: SettingsTab) => {
    setSearchParams({ tab })
  }

  const showToast = (msg: string) => {
    setErrorMessage(null)
    setSaveMessage(msg)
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
    const threshold = Math.max(1, Number(lowStockThreshold) || 10)
    setIsSaving(true)
    setErrorMessage(null)
    try {
      await updateSettings({
        lowStockThreshold: threshold,
      })
      showToast('Alert threshold updated!')
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to save preferences.'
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
                className="form-input"
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(e.target.value)}
              />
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
                                onClick={() => {
                                  void handleDeleteTeamUser(u)
                                }}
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
