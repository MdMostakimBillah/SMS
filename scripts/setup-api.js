import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const apiDir = path.join(rootDir, 'apps', 'api')
const apiNodeModules = path.join(apiDir, 'node_modules')
const prismaSchema = path.join(apiDir, 'prisma', 'schema.prisma')
const prismaTypes = path.join(apiNodeModules, '.prisma', 'client', 'index.d.ts')
const hasBuildTools =
  fs.existsSync(path.join(apiNodeModules, '.bin', 'tsc')) &&
  fs.existsSync(path.join(apiNodeModules, '.bin', 'prisma'))

if (!fs.existsSync(apiNodeModules) || !hasBuildTools) {
  console.log('[setup-api] Installing apps/api dependencies...')
  execSync('npm ci --prefix apps/api --no-audit --no-fund', { cwd: rootDir, stdio: 'inherit' })
}

const hasGeneratedTypes =
  fs.existsSync(prismaTypes) &&
  fs.readFileSync(prismaTypes, 'utf8').includes('SchoolSelect') &&
  fs.statSync(prismaTypes).mtimeMs >= fs.statSync(prismaSchema).mtimeMs

if (!hasGeneratedTypes) {
  console.log('[setup-api] Generating Prisma client for apps/api...')
  execSync('npm run db:generate --prefix apps/api', { cwd: rootDir, stdio: 'inherit' })
}
