import cors from 'cors'
import express from 'express'
import { env } from './config/env.js'
import { errorHandler } from './lib/httpError.js'
import { requireAuth } from './middleware/auth.js'
import { authRouter } from './routes/auth.js'
import { aiRouter } from './routes/ai.js'
import { productsRouter } from './routes/products.js'
import { purchasesRouter } from './routes/purchases.js'
import { salesRouter } from './routes/sales.js'
import { suppliersRouter } from './routes/suppliers.js'
import { workspaceRouter } from './routes/workspace.js'

const app = express()
app.set('trust proxy', 1)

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

app.get('/api/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    message: 'BizFlow AI backend is running',
  })
})

app.use('/api/auth', authRouter)
app.use('/api/ai', requireAuth, aiRouter)
app.use('/api/products', requireAuth, productsRouter)
app.use('/api/sales', requireAuth, salesRouter)
app.use('/api/suppliers', requireAuth, suppliersRouter)
app.use('/api/purchase-orders', requireAuth, purchasesRouter)
app.use('/api', requireAuth, workspaceRouter)

app.use((_req, res) => {
  res.status(404).json({ error: 'API route not found.' })
})

app.use(errorHandler)

app.listen(env.port, () => {
  console.log(`BizFlow AI backend listening on http://localhost:${env.port}`)
})
