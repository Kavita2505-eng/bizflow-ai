import type {
  AuthRole,
  AuthUser,
  BusinessSettings,
  CompleteSaleInput,
  CreatePurchaseOrderInput,
  Customer,
  Employee,
  Order,
  OrderStatus,
  Product,
  PurchaseOrder,
  PurchasePaymentStatus,
  ReceiveGoodsInput,
  Sale,
  Supplier,
} from '../types/bizflow'

const rawApiUrl = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '')
const normalizedOrigin = rawApiUrl.replace(/\/api$/i, '')
const API_BASE = `${normalizedOrigin}/api`

const AUTH_TOKEN_KEY = 'bizflow_auth_token'
let onUnauthorizedCallback: ((message?: string) => void) | null = null

export function getStoredAuthToken(): string | null {
  try {
    return window.localStorage.getItem(AUTH_TOKEN_KEY)
  } catch {
    return null
  }
}

export function setStoredAuthToken(token: string) {
  try {
    window.localStorage.setItem(AUTH_TOKEN_KEY, token)
  } catch {
    // Ignore storage write failure in restricted contexts
  }
}

export function clearStoredAuthToken() {
  try {
    window.localStorage.removeItem(AUTH_TOKEN_KEY)
  } catch {
    // Ignore storage removal failure
  }
}

export function setOnUnauthorizedHandler(
  handler: ((message?: string) => void) | null
) {
  onUnauthorizedCallback = handler
}

export interface AuthResponse {
  token: string
  user: AuthUser
}

export interface BootstrapPayload {
  products: Product[]
  orders: Order[]
  sales: Sale[]
  suppliers: Supplier[]
  purchaseOrders: PurchaseOrder[]
  customers: Customer[]
  employees: Employee[]
  settings: BusinessSettings
}

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredAuthToken()
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      ...(init?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  })

  if (response.status === 204) {
    return undefined as T
  }

  const text = await response.text()
  let payload: Record<string, unknown> | null = null

  if (text) {
    try {
      payload = JSON.parse(text) as Record<string, unknown>
    } catch {
      if (!response.ok) {
        throw new Error(`Request failed (${response.status})`)
      }
      throw new Error('Server returned an unexpected non-JSON response.')
    }
  }

  if (!response.ok) {
    const message =
      payload && typeof payload.error === 'string'
        ? payload.error
        : `Request failed (${response.status})`
    if (
      response.status === 401 &&
      !path.startsWith('/auth/login') &&
      !path.startsWith('/auth/setup') &&
      !path.startsWith('/auth/register')
    ) {
      clearStoredAuthToken()
      onUnauthorizedCallback?.(message)
    }
    throw new Error(message)
  }

  return payload as T
}

export function fetchAuthStatus() {
  return apiRequest<{ setupRequired: boolean; registrationEnabled?: boolean }>(
    '/auth/status'
  )
}

export function setupAdminApi(input: {
  name: string
  email: string
  password: string
  businessName?: string
}) {
  return apiRequest<AuthResponse>('/auth/setup', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function registerBusinessApi(input: {
  businessName: string
  name: string
  email: string
  password: string
}) {
  return apiRequest<AuthResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function loginApi(input: { email: string; password: string }) {
  return apiRequest<AuthResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function logoutApi() {
  return apiRequest<{ ok: boolean }>('/auth/logout', {
    method: 'POST',
  })
}

export function fetchCurrentUserApi() {
  return apiRequest<{ user: AuthUser }>('/auth/me')
}

export function fetchUsersApi() {
  return apiRequest<AuthUser[]>('/auth/users')
}

export function createUserApi(input: {
  name: string
  email: string
  password: string
  role: AuthRole
}) {
  return apiRequest<AuthUser>('/auth/users', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function updateTeamUserRoleApi(id: string, role: AuthRole) {
  return apiRequest<AuthUser>(`/auth/users/${encodeURIComponent(id)}/role`, {
    method: 'PATCH',
    body: JSON.stringify({ role }),
  })
}

export function resetTeamUserPasswordApi(id: string, password: string) {
  return apiRequest<{ ok: boolean; user: AuthUser }>(
    `/auth/users/${encodeURIComponent(id)}/reset-password`,
    {
      method: 'POST',
      body: JSON.stringify({ password }),
    }
  )
}

export function deleteTeamUserApi(id: string) {
  return apiRequest<void>(`/auth/users/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export function fetchBootstrap() {
  return apiRequest<BootstrapPayload>('/bootstrap')
}

export function fetchProducts() {
  return apiRequest<Product[]>('/products')
}

export function createProductApi(product: Omit<Product, 'id'>) {
  return apiRequest<Product>('/products', {
    method: 'POST',
    body: JSON.stringify(product),
  })
}

export function updateProductApi(id: string, updates: Omit<Product, 'id'>) {
  return apiRequest<Product>(`/products/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(updates),
  })
}

export function deleteProductApi(id: string) {
  return apiRequest<void>(`/products/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export function createSaleApi(input: CompleteSaleInput) {
  return apiRequest<Sale & { updatedCustomer?: Customer }>('/sales', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function createSupplierApi(supplier: Omit<Supplier, 'id'>) {
  return apiRequest<Supplier>('/suppliers', {
    method: 'POST',
    body: JSON.stringify(supplier),
  })
}

export function updateSupplierApi(id: string, updates: Omit<Supplier, 'id'>) {
  return apiRequest<Supplier>(`/suppliers/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(updates),
  })
}

export function deleteSupplierApi(id: string) {
  return apiRequest<void>(`/suppliers/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export function createPurchaseOrderApi(input: CreatePurchaseOrderInput) {
  return apiRequest<PurchaseOrder>('/purchase-orders', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function markPurchaseOrderedApi(id: string) {
  return apiRequest<PurchaseOrder>(
    `/purchase-orders/${encodeURIComponent(id)}/order`,
    { method: 'PATCH' }
  )
}

export function updatePurchasePaymentStatusApi(
  id: string,
  paymentStatus: PurchasePaymentStatus
) {
  return apiRequest<PurchaseOrder>(
    `/purchase-orders/${encodeURIComponent(id)}/payment-status`,
    {
      method: 'PATCH',
      body: JSON.stringify({ paymentStatus }),
    }
  )
}

export function deletePurchaseOrderApi(id: string) {
  return apiRequest<void>(`/purchase-orders/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export function receivePurchaseGoodsApi(input: ReceiveGoodsInput) {
  return apiRequest<{ purchaseOrder: PurchaseOrder; receivedUnits: number }>(
    `/purchase-orders/${encodeURIComponent(input.purchaseOrderId)}/receive`,
    {
      method: 'POST',
      body: JSON.stringify({
        receiptToken: input.receiptToken,
        quantities: input.quantities,
      }),
    }
  )
}

export function createOrderApi(order: Omit<Order, 'id'>) {
  return apiRequest<Order>('/orders', {
    method: 'POST',
    body: JSON.stringify(order),
  })
}

export function updateOrderStatusApi(id: string, status: OrderStatus) {
  return apiRequest<Order>(`/orders/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  })
}

export function deleteOrderApi(id: string) {
  return apiRequest<void>(`/orders/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export function createCustomerApi(customer: Omit<Customer, 'id'>) {
  return apiRequest<Customer>('/customers', {
    method: 'POST',
    body: JSON.stringify(customer),
  })
}

export function updateCustomerApi(id: string, updates: Omit<Customer, 'id'>) {
  return apiRequest<Customer>(`/customers/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(updates),
  })
}

export function deleteCustomerApi(id: string) {
  return apiRequest<void>(`/customers/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export function createEmployeeApi(employee: Omit<Employee, 'id'>) {
  return apiRequest<Employee>('/employees', {
    method: 'POST',
    body: JSON.stringify(employee),
  })
}

export function updateEmployeeApi(id: string, updates: Omit<Employee, 'id'>) {
  return apiRequest<Employee>(`/employees/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(updates),
  })
}

export function deleteEmployeeApi(id: string) {
  return apiRequest<void>(`/employees/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export function updateSettingsApi(updates: Partial<BusinessSettings>) {
  return apiRequest<BusinessSettings>('/settings', {
    method: 'PUT',
    body: JSON.stringify(updates),
  })
}

export function resetDemoDataApi() {
  return apiRequest<BootstrapPayload>('/settings/reset', {
    method: 'POST',
  })
}

export interface AIChatResponse {
  reply: string
  model: string
  provider: 'openrouter' | 'local-fallback'
  fallbackUsed: boolean
}

export function askAIAssistantApi(
  prompt: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }> = []
) {
  return apiRequest<AIChatResponse>('/ai/chat', {
    method: 'POST',
    body: JSON.stringify({ prompt, history }),
  })
}
