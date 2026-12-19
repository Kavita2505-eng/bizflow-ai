import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'

const currentDir = path.dirname(fileURLToPath(import.meta.url))
const candidateEnvPaths = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), 'backend/.env'),
  path.resolve(currentDir, '../../.env'),
  path.resolve(currentDir, '../../../.env'),
]

const resolvedEnvPath = candidateEnvPaths.find((candidate) =>
  fs.existsSync(candidate)
)

if (resolvedEnvPath) {
  dotenv.config({ path: resolvedEnvPath })
} else {
  dotenv.config()
}

const parsedPort = Number(process.env.PORT ?? 4000)
const parsedJwtTtl = Number(process.env.JWT_EXPIRES_IN_SECONDS ?? 604800)

const DEFAULT_OPENROUTER_MODELS =
  'google/gemma-4-31b-it:free,google/gemma-4-26b-a4b-it:free,nvidia/nemotron-3.5-super-vl:free'
const DEFAULT_OPENROUTER_VISION_MODELS =
  'nvidia/nemotron-3.5-super-vl:free,google/gemma-4-31b-it:free,google/gemma-4-26b-a4b-it:free'

export const env = {
  port: Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 4000,
  nodeEnv: process.env.NODE_ENV ?? 'development',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  databaseUrl: process.env.DATABASE_URL ?? '',
  jwtSecret: (process.env.JWT_SECRET ?? '').trim(),
  jwtExpiresInSeconds:
    Number.isFinite(parsedJwtTtl) && parsedJwtTtl > 0 ? parsedJwtTtl : 604800,
  openRouterApiKey: (process.env.OPENROUTER_API_KEY ?? '').trim(),
  openRouterModels: (process.env.OPENROUTER_MODELS ?? DEFAULT_OPENROUTER_MODELS)
    .split(',')
    .map((model) => model.trim())
    .filter(Boolean),
  openRouterVisionModels: (
    process.env.OPENROUTER_VISION_MODELS ?? DEFAULT_OPENROUTER_VISION_MODELS
  )
    .split(',')
    .map((model) => model.trim())
    .filter(Boolean),
}
