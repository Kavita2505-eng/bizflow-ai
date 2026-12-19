import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Modal } from '../components/Modal'
import { useBizFlow } from '../context/bizFlowStore'
import { useToast } from '../context/toastStore'
import type { Employee, EmployeeStatus } from '../types/bizflow'
import { sanitizeUserError } from '../utils/validation'

interface EmployeeFormState {
  name: string
  role: string
  department: string
  email: string
  status: EmployeeStatus
}

const EMPTY_FORM: EmployeeFormState = {
  name: '',
  role: '',
  department: 'Operations',
  email: '',
  status: 'Active',
}

const DEPARTMENTS = ['Operations', 'Supply Chain', 'Sales', 'Support', 'Finance', 'Engineering']

export function EmployeesPage() {
  const navigate = useNavigate()
  const toast = useToast()
  const { currentUser, employees, addEmployee, updateEmployee, deleteEmployee } = useBizFlow()
  const [searchTerm, setSearchTerm] = useState('')
  const [deptFilter, setDeptFilter] = useState('All')

  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null)
  const [employeeToDelete, setEmployeeToDelete] = useState<Employee | null>(null)
  const [formState, setFormState] = useState<EmployeeFormState>(EMPTY_FORM)
  const [formError, setFormError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const filteredEmployees = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    return employees.filter((emp) => {
      const matchesSearch =
        !q ||
        emp.name.toLowerCase().includes(q) ||
        emp.role.toLowerCase().includes(q) ||
        emp.email.toLowerCase().includes(q)
      const matchesDept = deptFilter === 'All' || emp.department === deptFilter
      return matchesSearch && matchesDept
    })
  }, [employees, searchTerm, deptFilter])

  const activeCount = employees.filter((e) => e.status === 'Active').length
  const leaveCount = employees.filter((e) => e.status === 'On Leave').length
  const departmentCount = new Set(employees.map((e) => e.department)).size

  if (currentUser?.role !== 'ADMIN') {
    return (
      <section className="panel">
        <div className="page-toolbar">
          <div>
            <h3>Administrator Access Required</h3>
            <p className="subtle-inline-text">
              Employee records can only be viewed or managed by an administrator of your business.
            </p>
          </div>
          <button type="button" className="primary-btn" onClick={() => navigate('/')}>
            Back to Dashboard
          </button>
        </div>
      </section>
    )
  }

  const openAdd = () => {
    setEditingEmployee(null)
    setFormState(EMPTY_FORM)
    setFormError(null)
    setIsModalOpen(true)
  }

  const openEdit = (employee: Employee) => {
    setEditingEmployee(employee)
    setFormState({
      name: employee.name,
      role: employee.role,
      department: employee.department,
      email: employee.email,
      status: employee.status,
    })
    setFormError(null)
    setIsModalOpen(true)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const name = formState.name.trim()
    const role = formState.role.trim()
    const email = formState.email.trim()

    if (!name || !role || !email) {
      setFormError('Name, role, and email are required.')
      return
    }

    const payload = {
      name,
      role,
      department: formState.department,
      email,
      status: formState.status,
    }

    setIsSubmitting(true)
    setFormError(null)
    try {
      if (editingEmployee) {
        await updateEmployee(editingEmployee.id, payload)
        toast.success(`Updated "${name}".`)
      } else {
        await addEmployee(payload)
        toast.success(`Added "${name}" to team directory.`)
      }
      setIsModalOpen(false)
    } catch (err) {
      const msg = sanitizeUserError(err, 'Unable to save employee.')
      setFormError(msg)
      toast.error(msg)
    } finally {
      setIsSubmitting(false)
    }
  }

  const confirmDeleteEmployee = async () => {
    if (!employeeToDelete) return
    setIsSubmitting(true)
    setActionError(null)
    try {
      const removed = employeeToDelete.name
      await deleteEmployee(employeeToDelete.id)
      setEmployeeToDelete(null)
      toast.info(`Removed "${removed}" from team directory.`)
    } catch (err) {
      const msg = sanitizeUserError(err, 'Unable to remove employee.')
      setActionError(msg)
      toast.error(msg)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <>
      <section className="stats-grid">
        <article className="stat-card">
          <div className="stat-top">
            <span>Total Team</span>
            <div className="stat-icon">♧</div>
          </div>
          <h2>{employees.length}</h2>
          <p>Registered employees</p>
        </article>
        <article className="stat-card">
          <div className="stat-top">
            <span>Active Now</span>
            <div className="stat-icon">✓</div>
          </div>
          <h2>{activeCount}</h2>
          <p>Available on duty</p>
        </article>
        <article className="stat-card">
          <div className="stat-top">
            <span>On Leave</span>
            <div className="stat-icon">⏳</div>
          </div>
          <h2>{leaveCount}</h2>
          <p>Scheduled time off</p>
        </article>
        <article className="stat-card">
          <div className="stat-top">
            <span>Departments</span>
            <div className="stat-icon">▦</div>
          </div>
          <h2>{departmentCount}</h2>
          <p>Functional teams</p>
        </article>
      </section>

      <section className="panel">
        {actionError && (
          <div className="form-error api-status-banner" role="alert">
            <span>{actionError}</span>
            <button
              type="button"
              className="text-button"
              onClick={() => setActionError(null)}
            >
              Dismiss
            </button>
          </div>
        )}
        <div className="page-toolbar">
          <div className="toolbar-filters">
            <input
              type="search"
              className="form-input toolbar-search"
              placeholder="Search employee name, role, or email..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              aria-label="Search employees"
            />
            <select
              className="form-select"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              aria-label="Filter by department"
            >
              <option value="All">All Departments</option>
              {DEPARTMENTS.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </div>
          <button type="button" className="primary-btn" onClick={openAdd}>
            + Add Employee
          </button>
        </div>

        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>EMPLOYEE</th>
                <th>ROLE</th>
                <th>DEPARTMENT</th>
                <th>EMAIL</th>
                <th>STATUS</th>
                <th>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan={6} className="empty-table-cell">
                    No employees found.
                  </td>
                </tr>
              ) : (
                filteredEmployees.map((emp) => (
                  <tr key={emp.id}>
                    <td>
                      <strong>{emp.name}</strong>
                    </td>
                    <td>{emp.role}</td>
                    <td>{emp.department}</td>
                    <td>{emp.email}</td>
                    <td>
                      <button
                        type="button"
                        className={`status-toggle ${
                          emp.status === 'Active' ? 'completed' : 'pending'
                        }`}
                        onClick={() => {
                          setActionError(null)
                          void updateEmployee(emp.id, {
                            name: emp.name,
                            role: emp.role,
                            department: emp.department,
                            email: emp.email,
                            status: emp.status === 'Active' ? 'On Leave' : 'Active',
                          }).catch((err: unknown) =>
                            setActionError(
                              err instanceof Error
                                ? err.message
                                : 'Unable to update employee status.'
                            )
                          )
                        }}
                        title="Click to toggle status"
                      >
                        {emp.status}
                      </button>
                    </td>
                    <td>
                      <div className="table-actions">
                        <button
                          type="button"
                          className="action-btn edit-btn"
                          onClick={() => openEdit(emp)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="action-btn delete-btn"
                          onClick={() => setEmployeeToDelete(emp)}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Modal
        isOpen={isModalOpen}
        title={editingEmployee ? 'Edit Employee' : 'Add Employee'}
        subtitle="Update team member role, department, and status."
        onClose={() => setIsModalOpen(false)}
      >
        <form className="modal-form" onSubmit={handleSubmit}>
          {formError && <div className="form-error">{formError}</div>}

          <div className="form-field">
            <label htmlFor="emp-name">Full Name</label>
            <input
              id="emp-name"
              type="text"
              className="form-input"
              value={formState.name}
              onChange={(e) =>
                setFormState((prev) => ({ ...prev, name: e.target.value }))
              }
              required
            />
          </div>

          <div className="form-row">
            <div className="form-field">
              <label htmlFor="emp-role">Role</label>
              <input
                id="emp-role"
                type="text"
                className="form-input"
                value={formState.role}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, role: e.target.value }))
                }
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="emp-dept">Department</label>
              <select
                id="emp-dept"
                className="form-select full-width"
                value={formState.department}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, department: e.target.value }))
                }
              >
                {DEPARTMENTS.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-row">
            <div className="form-field">
              <label htmlFor="emp-email">Work Email</label>
              <input
                id="emp-email"
                type="email"
                className="form-input"
                value={formState.email}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, email: e.target.value }))
                }
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="emp-status">Status</label>
              <select
                id="emp-status"
                className="form-select full-width"
                value={formState.status}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    status: e.target.value as EmployeeStatus,
                  }))
                }
              >
                <option value="Active">Active</option>
                <option value="On Leave">On Leave</option>
              </select>
            </div>
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="secondary-btn"
              onClick={() => setIsModalOpen(false)}
            >
              Cancel
            </button>
            <button type="submit" className="primary-btn" disabled={isSubmitting}>
              {isSubmitting
                ? 'Saving...'
                : editingEmployee
                  ? 'Save Changes'
                  : 'Add Employee'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(employeeToDelete)}
        title="Confirm Employee Removal"
        subtitle="Please confirm before removing this team record."
        onClose={() => setEmployeeToDelete(null)}
      >
        <p className="confirm-text">
          Are you sure you want to remove{' '}
          <strong>{employeeToDelete?.name}</strong> (
          {employeeToDelete?.email})?
        </p>
        <div className="modal-footer">
          <button
            type="button"
            className="secondary-btn"
            onClick={() => setEmployeeToDelete(null)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="danger-btn"
            disabled={isSubmitting}
            onClick={confirmDeleteEmployee}
          >
            {isSubmitting ? 'Removing...' : 'Remove Employee'}
          </button>
        </div>
      </Modal>
    </>
  )
}
