import {
  CustomerSegment,
  EmployeeStatus,
  OrderStatus,
  Prisma,
  PrismaClient,
  ProductUnit,
  PurchaseOrderStatus,
  PurchasePaymentStatus,
} from '@prisma/client'

type SeedClient = PrismaClient | Prisma.TransactionClient

export async function seedDatabase(
  prisma: SeedClient,
  businessId = 'biz_legacy_default',
  businessName = 'BizFlow Retail Pvt. Ltd.'
) {
  const existingBusiness = await prisma.business.findUnique({
    where: { id: businessId },
  })
  if (!existingBusiness) {
    await prisma.business.create({
      data: {
        id: businessId,
        name: businessName,
      },
    })
  }

  const initialProducts: Array<{
    name: string
    sku: string
    category: string
    price: number
    purchaseCost: number
    unit: ProductUnit
    stock: number
  }> = [
    {
      name: 'Premium T-Shirt',
      sku: 'SKU-CLT-101',
      category: 'Clothing',
      price: 1499,
      purchaseCost: 820,
      unit: ProductUnit.piece,
      stock: 124,
    },
    {
      name: 'Casual Sneakers',
      sku: 'SKU-FTW-204',
      category: 'Footwear',
      price: 2999,
      purchaseCost: 1750,
      unit: ProductUnit.piece,
      stock: 8,
    },
    {
      name: 'Denim Jacket',
      sku: 'SKU-CLT-108',
      category: 'Clothing',
      price: 3499,
      purchaseCost: 2100,
      unit: ProductUnit.piece,
      stock: 42,
    },
    {
      name: 'Sports Shoes',
      sku: 'SKU-FTW-215',
      category: 'Footwear',
      price: 2199,
      purchaseCost: 1320,
      unit: ProductUnit.piece,
      stock: 4,
    },
    {
      name: 'Leather Wallet',
      sku: 'SKU-ACC-302',
      category: 'Accessories',
      price: 899,
      purchaseCost: 480,
      unit: ProductUnit.piece,
      stock: 67,
    },
    {
      name: 'Smart Watch Band',
      sku: 'SKU-ACC-319',
      category: 'Accessories',
      price: 1299,
      purchaseCost: 700,
      unit: ProductUnit.piece,
      stock: 19,
    },
    {
      name: 'Rice',
      sku: 'SKU:RICE001',
      category: 'Grocery',
      price: 65,
      purchaseCost: 39,
      unit: ProductUnit.kg,
      stock: 99,
    },
  ]

  for (const product of initialProducts) {
    await prisma.product.upsert({
      where: {
        businessId_sku: {
          businessId,
          sku: product.sku,
        },
      },
      update: {},
      create: {
        ...product,
        businessId,
      },
    })
  }

  const suppliers = [
    {
      name: 'Vanguard Apparel Mills',
      phone: '+91 98210 77811',
      email: 'dispatch@vanguardmills.example.in',
      address: 'Plot 14, Textile Park, Surat, Gujarat 395003',
    },
    {
      name: 'Apex Footwear Distributors',
      phone: '+91 98114 55209',
      email: 'orders@apexfootwear.example.in',
      address: '42 Industrial Estate, Agra, UP 282004',
    },
    {
      name: 'Metro Essentials Supply Co.',
      phone: '+91 97689 12045',
      email: 'sales@metroessentials.example.in',
      address: 'B-18 MIDC Logistics Hub, Pune, MH 411019',
    },
  ]

  for (const supplier of suppliers) {
    const existingSupplier = await prisma.supplier.findFirst({
      where: { businessId, email: supplier.email },
    })
    if (!existingSupplier) {
      await prisma.supplier.create({
        data: {
          ...supplier,
          businessId,
        },
      })
    }
  }

  const premiumTee = await prisma.product.findUnique({
    where: { businessId_sku: { businessId, sku: 'SKU-CLT-101' } },
  })
  const vanguardSupplier = await prisma.supplier.findFirst({
    where: { businessId, email: 'dispatch@vanguardmills.example.in' },
  })

  if (premiumTee && vanguardSupplier) {
    await prisma.purchaseOrder.upsert({
      where: { businessId_poCode: { businessId, poCode: '#PO-2001' } },
      update: {},
      create: {
        businessId,
        poCode: '#PO-2001',
        orderDate: new Date('2026-12-10T00:00:00.000Z'),
        supplierId: vanguardSupplier.id,
        supplierName: vanguardSupplier.name,
        supplierPhone: vanguardSupplier.phone,
        supplierEmail: vanguardSupplier.email,
        supplierAddress: vanguardSupplier.address,
        totalCost: 24600,
        status: PurchaseOrderStatus.Received,
        paymentStatus: PurchasePaymentStatus.PaidRecordedLocally,
        notes: 'Seasonal cotton tee restock',
        items: {
          create: {
            businessId,
            productId: premiumTee.id,
            productName: premiumTee.name,
            sku: premiumTee.sku,
            unit: ProductUnit.piece,
            orderedQty: 30,
            receivedQty: 30,
            purchasePrice: 820,
            lineTotal: 24600,
          },
        },
        receipts: {
          create: {
            businessId,
            receiptToken: 'rcv-seed-2001',
          },
        },
      },
    })
  }

  const orders: Array<{
    orderCode: string
    customer: string
    product: string
    quantity: number
    amount: number
    status: OrderStatus
    orderDate: string
  }> = [
    {
      orderCode: '#ORD-1024',
      customer: 'Aarav Sharma',
      product: 'Premium T-Shirt',
      quantity: 1,
      amount: 1499,
      status: OrderStatus.Completed,
      orderDate: '2026-12-12',
    },
    {
      orderCode: '#ORD-1025',
      customer: 'Priya Singh',
      product: 'Casual Sneakers',
      quantity: 1,
      amount: 2999,
      status: OrderStatus.Pending,
      orderDate: '2026-12-12',
    },
    {
      orderCode: '#ORD-1026',
      customer: 'Rahul Verma',
      product: 'Denim Jacket',
      quantity: 1,
      amount: 3499,
      status: OrderStatus.Completed,
      orderDate: '2026-12-11',
    },
    {
      orderCode: '#ORD-1027',
      customer: 'Ananya Gupta',
      product: 'Sports Shoes',
      quantity: 1,
      amount: 2199,
      status: OrderStatus.Processing,
      orderDate: '2026-12-11',
    },
    {
      orderCode: '#ORD-1028',
      customer: 'Vikram Patel',
      product: 'Leather Wallet',
      quantity: 2,
      amount: 1798,
      status: OrderStatus.Completed,
      orderDate: '2026-12-10',
    },
  ]

  for (const order of orders) {
    await prisma.order.upsert({
      where: {
        businessId_orderCode: {
          businessId,
          orderCode: order.orderCode,
        },
      },
      update: {},
      create: {
        ...order,
        businessId,
      },
    })
  }

  const customers: Array<{
    name: string
    email: string
    phone: string
    segment: CustomerSegment
    ordersCount: number
    totalSpent: number
  }> = [
    {
      name: 'Aarav Sharma',
      email: 'aarav.sharma@example.in',
      phone: '+91 98201 44210',
      segment: CustomerSegment.VIP,
      ordersCount: 14,
      totalSpent: 28450,
    },
    {
      name: 'Priya Singh',
      email: 'priya.singh@example.in',
      phone: '+91 98712 31094',
      segment: CustomerSegment.Returning,
      ordersCount: 6,
      totalSpent: 12990,
    },
    {
      name: 'Rahul Verma',
      email: 'rahul.verma@example.in',
      phone: '+91 99105 78231',
      segment: CustomerSegment.VIP,
      ordersCount: 11,
      totalSpent: 24300,
    },
    {
      name: 'Ananya Gupta',
      email: 'ananya.gupta@example.in',
      phone: '+91 97654 19022',
      segment: CustomerSegment.New,
      ordersCount: 2,
      totalSpent: 4398,
    },
    {
      name: 'Vikram Patel',
      email: 'vikram.patel@example.in',
      phone: '+91 98980 55412',
      segment: CustomerSegment.Returning,
      ordersCount: 5,
      totalSpent: 9850,
    },
  ]

  for (const customer of customers) {
    await prisma.customer.upsert({
      where: {
        businessId_email: {
          businessId,
          email: customer.email,
        },
      },
      update: {},
      create: {
        ...customer,
        businessId,
      },
    })
  }

  const employees: Array<{
    name: string
    role: string
    department: string
    email: string
    status: EmployeeStatus
  }> = [
    {
      name: 'Karan Kapoor',
      role: 'Operations Director',
      department: 'Operations',
      email: 'karan.kapoor@bizflow.ai',
      status: EmployeeStatus.Active,
    },
    {
      name: 'Meera Nair',
      role: 'Inventory Lead',
      department: 'Supply Chain',
      email: 'meera.nair@bizflow.ai',
      status: EmployeeStatus.Active,
    },
    {
      name: 'Rohan Desai',
      role: 'Sales Manager',
      department: 'Sales',
      email: 'rohan.desai@bizflow.ai',
      status: EmployeeStatus.Active,
    },
    {
      name: 'Sneha Iyer',
      role: 'Customer Success Lead',
      department: 'Support',
      email: 'sneha.iyer@bizflow.ai',
      status: EmployeeStatus.OnLeave,
    },
  ]

  for (const emp of employees) {
    await prisma.employee.upsert({
      where: {
        businessId_email: {
          businessId,
          email: emp.email,
        },
      },
      update: {},
      create: {
        ...emp,
        businessId,
      },
    })
  }

  await prisma.businessSettings.upsert({
    where: { businessId },
    update: {},
    create: {
      businessId,
      businessName,
      adminName: 'Business Admin',
      adminRole: 'Administrator',
      adminEmail: 'admin@bizflow.ai',
      lowStockThreshold: 10,
      lowStockAlertsEnabled: true,
      emailDigestEnabled: true,
      plan: 'Starter',
    },
  })
}
