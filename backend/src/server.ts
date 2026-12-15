import cors from 'cors'
import express from 'express'
import { env } from './config/env.js'
import { errorHandler } from './lib/httpError.js'
import { prisma } from './lib/prisma.js'
import { productsRouter } from './routes/products.js'
import { purchasesRouter } from './routes/purchases.js'
import { salesRouter } from './routes/sales.js'
import { suppliersRouter } from './routes/suppliers.js'
import { workspaceRouter } from './routes/workspace.js'

const app = express()

const normalizeOrigin = (value: string) => value.trim().replace(/\/+$/, '')

const allowedOrigins = new Set([
  ...env.corsOrigin.split(',').map(normalizeOrigin).filter(Boolean),
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
])

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.has(normalizeOrigin(origin))) {
        callback(null, true)
      } else {
        callback(null, false)
      }
    },
  })
)
app.use(express.json())

app.get('/api/health', async (_req, res) => {
  if (!env.databaseUrl) {
    res.status(200).json({
      status: 'ok',
      database: 'not_configured',
      message:
        'Express server is running. Set DATABASE_URL in backend/.env to connect PostgreSQL.',
    })
    return
  }

  try {
    await prisma.$queryRaw`SELECT 1`
    res.status(200).json({
      status: 'ok',
      database: 'connected',
    })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unable to reach PostgreSQL'
    res.status(503).json({
      status: 'degraded',
      database: 'disconnected',
      error: message,
    })
  }
})

app.use('/api/products', productsRouter)
app.use('/api/sales', salesRouter)
app.use('/api/suppliers', suppliersRouter)
app.use('/api/purchase-orders', purchasesRouter)
app.use('/api', workspaceRouter)

app.use((_req, res) => {
  res.status(404).json({ error: 'API route not found.' })
})

app.use(errorHandler)

app.listen(env.port, () => {
  console.log(`BizFlow AI backend listening on http://localhost:${env.port}`)
})
