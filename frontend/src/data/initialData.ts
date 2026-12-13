import type {
  BusinessSettings,
  Customer,
  Employee,
  Order,
  Product,
} from '../types/bizflow'

export const INITIAL_PRODUCTS: Product[] = [
  {
    id: 'prod-1',
    name: 'Premium T-Shirt',
    sku: 'SKU-CLT-101',
    category: 'Clothing',
    price: 1499,
    stock: 124,
  },
  {
    id: 'prod-2',
    name: 'Casual Sneakers',
    sku: 'SKU-FTW-204',
    category: 'Footwear',
    price: 2999,
    stock: 8,
  },
  {
    id: 'prod-3',
    name: 'Denim Jacket',
    sku: 'SKU-CLT-108',
    category: 'Clothing',
    price: 3499,
    stock: 42,
  },
  {
    id: 'prod-4',
    name: 'Sports Shoes',
    sku: 'SKU-FTW-215',
    category: 'Footwear',
    price: 2199,
    stock: 4,
  },
  {
    id: 'prod-5',
    name: 'Leather Wallet',
    sku: 'SKU-ACC-302',
    category: 'Accessories',
    price: 899,
    stock: 67,
  },
  {
    id: 'prod-6',
    name: 'Smart Watch Band',
    sku: 'SKU-ACC-319',
    category: 'Accessories',
    price: 1299,
    stock: 19,
  },
]

export const INITIAL_ORDERS: Order[] = [
  {
    id: '#ORD-1024',
    customer: 'Aarav Sharma',
    product: 'Premium T-Shirt',
    quantity: 1,
    amount: 1499,
    status: 'Completed',
    date: '2026-12-12',
  },
  {
    id: '#ORD-1025',
    customer: 'Priya Singh',
    product: 'Casual Sneakers',
    quantity: 1,
    amount: 2999,
    status: 'Pending',
    date: '2026-12-12',
  },
  {
    id: '#ORD-1026',
    customer: 'Rahul Verma',
    product: 'Denim Jacket',
    quantity: 1,
    amount: 3499,
    status: 'Completed',
    date: '2026-12-11',
  },
  {
    id: '#ORD-1027',
    customer: 'Ananya Gupta',
    product: 'Sports Shoes',
    quantity: 1,
    amount: 2199,
    status: 'Processing',
    date: '2026-12-11',
  },
  {
    id: '#ORD-1028',
    customer: 'Vikram Patel',
    product: 'Leather Wallet',
    quantity: 2,
    amount: 1798,
    status: 'Completed',
    date: '2026-12-10',
  },
]

export const INITIAL_CUSTOMERS: Customer[] = [
  {
    id: 'cust-1',
    name: 'Aarav Sharma',
    email: 'aarav.sharma@example.in',
    phone: '+91 98201 44210',
    segment: 'VIP',
    ordersCount: 14,
    totalSpent: 28450,
  },
  {
    id: 'cust-2',
    name: 'Priya Singh',
    email: 'priya.singh@example.in',
    phone: '+91 98712 31094',
    segment: 'Returning',
    ordersCount: 6,
    totalSpent: 12990,
  },
  {
    id: 'cust-3',
    name: 'Rahul Verma',
    email: 'rahul.verma@example.in',
    phone: '+91 99105 78231',
    segment: 'VIP',
    ordersCount: 11,
    totalSpent: 24300,
  },
  {
    id: 'cust-4',
    name: 'Ananya Gupta',
    email: 'ananya.gupta@example.in',
    phone: '+91 97654 19022',
    segment: 'New',
    ordersCount: 2,
    totalSpent: 4398,
  },
  {
    id: 'cust-5',
    name: 'Vikram Patel',
    email: 'vikram.patel@example.in',
    phone: '+91 98980 55412',
    segment: 'Returning',
    ordersCount: 5,
    totalSpent: 9850,
  },
]

export const INITIAL_EMPLOYEES: Employee[] = [
  {
    id: 'emp-1',
    name: 'Karan Kapoor',
    role: 'Operations Director',
    department: 'Operations',
    email: 'karan.kapoor@bizflow.ai',
    status: 'Active',
  },
  {
    id: 'emp-2',
    name: 'Meera Nair',
    role: 'Inventory Lead',
    department: 'Supply Chain',
    email: 'meera.nair@bizflow.ai',
    status: 'Active',
  },
  {
    id: 'emp-3',
    name: 'Rohan Desai',
    role: 'Sales Manager',
    department: 'Sales',
    email: 'rohan.desai@bizflow.ai',
    status: 'Active',
  },
  {
    id: 'emp-4',
    name: 'Sneha Iyer',
    role: 'Customer Success Lead',
    department: 'Support',
    email: 'sneha.iyer@bizflow.ai',
    status: 'On Leave',
  },
]

export const INITIAL_SETTINGS: BusinessSettings = {
  businessName: 'BizFlow Retail Pvt. Ltd.',
  adminName: 'Business Admin',
  adminRole: 'Administrator',
  adminEmail: 'admin@bizflow.ai',
  lowStockThreshold: 10,
  lowStockAlertsEnabled: true,
  emailDigestEnabled: true,
  plan: 'Starter',
}

export function formatINR(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`
}
