import { Router } from 'express'
import {
  AICapability,
  AIRequestStatus,
  EmployeeStatus,
  PurchaseOrderStatus,
  UserRole,
} from '@prisma/client'
import { env } from '../config/env.js'
import {
  askOpenRouterWithFallback,
  type ChatHistoryTurn,
  type ModelPricing,
  validateVisionImageDataUrl,
  type WorkspaceSnapshot,
} from '../lib/aiAssistant.js'
import { asyncHandler, HttpError } from '../lib/httpError.js'
import { prisma } from '../lib/prisma.js'
import { roundMoney } from '../lib/serializers.js'
import {
  type AuthenticatedRequest,
  requireBusinessId,
  requireRole,
} from '../middleware/auth.js'
import { createRateLimiter } from '../middleware/rateLimit.js'

export interface AIRouterConfig {
  windowMs?: number
  maxRequests?: number
  fetchImpl?: typeof fetch
  apiKeyOverride?: string
  modelsOverride?: string[]
  visionModelsOverride?: string[]
  pricingMapOverride?: Map<string, ModelPricing>
}

const VALID_STATUSES = new Set<string>(Object.values(AIRequestStatus))
const VALID_CAPABILITIES = new Set<string>(Object.values(AICapability))

function parseHistory(raw: unknown): ChatHistoryTurn[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(
      (item): item is { role?: unknown; sender?: unknown; text?: unknown; content?: unknown } =>
        Boolean(item) && typeof item === 'object'
    )
    .map((item) => {
      const rawRole = item.role ?? item.sender
      const role: 'user' | 'assistant' =
        rawRole === 'assistant' ? 'assistant' : 'user'
      const rawContent = item.content ?? item.text
      const content =
        typeof rawContent === 'string' ? rawContent.trim().slice(0, 1000) : ''
      return { role, content }
    })
    .filter((item) => Boolean(item.content))
    .slice(-6)
}

export function createAIRouter(config: AIRouterConfig = {}) {
  const router = Router()
  const aiRateLimiter = createRateLimiter({
    windowMs: config.windowMs ?? 15 * 60 * 1000,
    maxRequests: config.maxRequests ?? 30,
    message: 'Too many AI Assistant requests. Please wait a minute and try again.',
    keyGenerator: (req) => {
      const authReq = req as AuthenticatedRequest
      const clientIp = req.ip || req.socket.remoteAddress || 'unknown'
      return `${authReq.user?.id ?? clientIp}:ai-chat`
    },
  })

  router.post(
    '/chat',
    aiRateLimiter,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const businessId = requireBusinessId(req)
      const isAdmin = req.user?.role === UserRole.ADMIN
      const body = (req.body ?? {}) as Record<string, unknown>

      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
      if (!prompt) {
        throw new HttpError(400, 'Please enter a message or question for BizFlow AI.')
      }
      if (prompt.length > 1500) {
        throw new HttpError(400, 'Message must be 1,500 characters or fewer.')
      }

      let imageDataUrl: string | undefined
      try {
        imageDataUrl = validateVisionImageDataUrl(body.imageDataUrl)
      } catch (err) {
        throw new HttpError(
          400,
          err instanceof Error ? err.message : 'Invalid image upload.'
        )
      }

      const history = parseHistory(body.history)
      const structuredJson = Boolean(body.structuredJson)

      const [
        products,
        orders,
        sales,
        customers,
        purchaseOrders,
        settings,
        activeEmployeesCount,
      ] = await Promise.all([
        prisma.product.findMany({ where: { businessId } }),
        prisma.order.findMany({ where: { businessId } }),
        prisma.sale.findMany({ where: { businessId } }),
        prisma.customer.findMany({ where: { businessId } }),
        prisma.purchaseOrder.findMany({
          where: {
            businessId,
            status: {
              in: [
                PurchaseOrderStatus.Ordered,
                PurchaseOrderStatus.PartiallyReceived,
              ],
            },
          },
          select: { id: true },
        }),
        prisma.businessSettings.findUnique({ where: { businessId } }),
        isAdmin
          ? prisma.employee.count({
              where: { businessId, status: EmployeeStatus.Active },
            })
          : Promise.resolve(null),
      ])

      const threshold = settings?.lowStockThreshold ?? 10
      const lowStockProducts = products
        .filter((p) => Number(p.stock) < threshold)
        .map((p) => ({
          name: p.name,
          sku: p.sku,
          stock: Number(p.stock),
          unit: p.unit,
        }))

      const categoryMap = new Map<string, { value: number; skus: number }>()
      let inventoryValue = 0
      for (const product of products) {
        const val = Number(product.price) * Number(product.stock)
        inventoryValue += val
        const cur = categoryMap.get(product.category) ?? { value: 0, skus: 0 }
        categoryMap.set(product.category, {
          value: roundMoney(cur.value + val),
          skus: cur.skus + 1,
        })
      }

      const ordersRevenue = orders.reduce((sum, o) => sum + Number(o.amount), 0)
      const salesRevenue = sales.reduce((sum, s) => sum + Number(s.totalAmount), 0)
      const completedOrdersCount = orders.filter(
        (o) => o.status === 'Completed'
      ).length
      const vipCustomers = customers
        .filter((c) => c.segment === 'VIP')
        .map((c) => ({ name: c.name, totalSpent: Number(c.totalSpent) }))
      const totalCustomerSpend = roundMoney(
        customers.reduce((sum, c) => sum + Number(c.totalSpent), 0)
      )

      const snapshot: WorkspaceSnapshot = {
        businessName:
          req.user?.businessName ??
          settings?.businessName ??
          'BizFlow Business',
        userRole: isAdmin ? 'ADMIN' : 'STAFF',
        lowStockThreshold: threshold,
        productCount: products.length,
        inventoryValue: roundMoney(inventoryValue),
        lowStockProducts,
        categoryValues: Array.from(categoryMap.entries()).map(
          ([category, info]) => ({
            category,
            value: info.value,
            skus: info.skus,
          })
        ),
        ordersCount: orders.length,
        completedOrdersCount,
        pendingOrdersCount: orders.length - completedOrdersCount,
        salesCount: sales.length,
        totalRevenue: roundMoney(ordersRevenue + salesRevenue),
        customerCount: customers.length,
        vipCustomers,
        totalCustomerSpend,
        openPurchaseOrdersCount: purchaseOrders.length,
        activeEmployeesCount,
      }

      const result = await askOpenRouterWithFallback({
        prompt,
        history,
        snapshot,
        apiKey: config.apiKeyOverride ?? env.openRouterApiKey,
        models: config.modelsOverride ?? env.openRouterModels,
        visionModels: config.visionModelsOverride ?? env.openRouterVisionModels,
        imageDataUrl,
        structuredJson,
        businessId,
        userId: req.user?.id ?? null,
        fetchImpl: config.fetchImpl,
        pricingMapOverride: config.pricingMapOverride,
      })

      res.json(result)
    })
  )

  router.get(
    '/usage',
    requireRole(UserRole.ADMIN),
    asyncHandler(async (req, res) => {
      const businessId = requireBusinessId(req)
      const rawLimit = Number(req.query.limit ?? 50)
      const limit = Number.isFinite(rawLimit)
        ? Math.min(200, Math.max(1, Math.trunc(rawLimit)))
        : 50
      const status =
        typeof req.query.status === 'string' && VALID_STATUSES.has(req.query.status)
          ? (req.query.status as AIRequestStatus)
          : undefined
      const capability =
        typeof req.query.capability === 'string' &&
        VALID_CAPABILITIES.has(req.query.capability)
          ? (req.query.capability as AICapability)
          : undefined
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : ''

      const whereClause = {
        businessId,
        ...(status ? { status } : {}),
        ...(capability ? { capability } : {}),
        ...(q
          ? {
              OR: [
                { model: { contains: q, mode: 'insensitive' as const } },
                { provider: { contains: q, mode: 'insensitive' as const } },
                { requestId: { contains: q, mode: 'insensitive' as const } },
              ],
            }
          : {}),
      }

      const [rows, totals] = await Promise.all([
        prisma.aIUsageLog.findMany({
          where: whereClause,
          orderBy: { createdAt: 'desc' },
          take: limit,
        }),
        prisma.aIUsageLog.aggregate({
          where: whereClause,
          _count: { id: true },
          _sum: {
            inputTokens: true,
            outputTokens: true,
            totalCost: true,
          },
          _avg: {
            durationMs: true,
          },
        }),
      ])

      res.json({
        summary: {
          totalRequests: totals._count.id,
          totalInputTokens: totals._sum.inputTokens ?? null,
          totalOutputTokens: totals._sum.outputTokens ?? null,
          totalCost:
            totals._sum.totalCost !== null
              ? Number(totals._sum.totalCost)
              : null,
          avgDurationMs:
            totals._avg.durationMs !== null
              ? Math.round(totals._avg.durationMs)
              : 0,
        },
        logs: rows.map((row) => ({
          id: row.id,
          requestId: row.requestId,
          userId: row.userId,
          model: row.model,
          provider: row.provider,
          capability: row.capability,
          inputTokens: row.inputTokens,
          outputTokens: row.outputTokens,
          inputPricePerMillion:
            row.inputPricePerMillion !== null
              ? Number(row.inputPricePerMillion)
              : null,
          outputPricePerMillion:
            row.outputPricePerMillion !== null
              ? Number(row.outputPricePerMillion)
              : null,
          inputCost: row.inputCost !== null ? Number(row.inputCost) : null,
          outputCost: row.outputCost !== null ? Number(row.outputCost) : null,
          totalCost: row.totalCost !== null ? Number(row.totalCost) : null,
          status: row.status,
          httpStatus: row.httpStatus,
          durationMs: row.durationMs,
          errorDetails: row.errorDetails,
          createdAt: row.createdAt.toISOString(),
        })),
      })
    })
  )

  return router
}

export const aiRouter = createAIRouter()
