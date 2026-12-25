import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const apiDir = path.join(rootDir, 'apps', 'api')
const apiNodeModules = path.join(apiDir, 'node_modules')
const prismaGenerated = path.join(apiNodeModules, '.prisma', 'client', 'index.js')

if (!fs.existsSync(apiNodeModules)) {
  console.log('[setup-api] Installing apps/api dependencies...')
  execSync('npm ci --prefix apps/api --no-audit --no-fund', { cwd: rootDir, stdio: 'inherit' })
}

if (!fs.existsSync(prismaGenerated)) {
  console.log('[setup-api] Generating Prisma client for apps/api...')
  execSync('npm run db:generate --prefix apps/api', { cwd: rootDir, stdio: 'inherit' })
}
