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

export const env = {
  port: Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 4000,
  nodeEnv: process.env.NODE_ENV ?? 'development',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  databaseUrl: process.env.DATABASE_URL ?? '',
}
