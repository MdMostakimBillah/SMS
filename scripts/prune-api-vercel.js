import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const apiDir = path.join(rootDir, 'apps', 'api')
const apiNodeModules = path.join(apiDir, 'node_modules')
const apiDist = path.join(apiDir, 'dist')

const force = process.argv.includes('--force')
if (process.env.VERCEL !== '1' && !force) {
  process.exit(0)
}

console.log('[prune-api-vercel] Pruning devDependencies from apps/api...')
execSync('npm prune --prefix apps/api --omit=dev --no-audit --no-fund', {
  cwd: rootDir,
  stdio: 'inherit',
})

function walkAndPrune(dir, shouldDelete) {
  if (!fs.existsSync(dir)) return
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (shouldDelete(full, entry.name, true)) {
        fs.rmSync(full, { recursive: true, force: true })
      } else {
        walkAndPrune(full, shouldDelete)
      }
    } else if (shouldDelete(full, entry.name, false)) {
      fs.rmSync(full, { force: true })
    }
  }
}

// Remove unused Prisma edge/WASM runtimes, non-Vercel musl binaries, .map, and .d.ts files
const prismaRuntimeDir = path.join(apiNodeModules, '@prisma', 'client', 'runtime')
walkAndPrune(prismaRuntimeDir, (_full, name, isDir) => {
  if (isDir) return false
  return (
    name.includes('wasm-base64') ||
    name.startsWith('query_compiler_bg') ||
    name.startsWith('wasm-') ||
    name.startsWith('edge') ||
    name.startsWith('react-native') ||
    name.startsWith('binary') ||
    name.endsWith('.map') ||
    name.endsWith('.d.ts') ||
    name.endsWith('.d.mts')
  )
})

const generatedPrismaDir = path.join(apiNodeModules, '.prisma', 'client')
walkAndPrune(generatedPrismaDir, (_full, name, isDir) => {
  if (isDir) return false
  return (
    name.endsWith('.wasm') ||
    name.startsWith('wasm') ||
    name === 'edge.js' ||
    name.endsWith('.d.ts')
  )
})

fs.rmSync(path.join(apiNodeModules, '@node-rs', 'argon2-linux-x64-musl'), {
  recursive: true,
  force: true,
})

for (const targetDir of [apiDist, apiNodeModules]) {
  walkAndPrune(targetDir, (_full, name, isDir) => {
    if (isDir) return name === '.bin'
    return name.endsWith('.map') || name.endsWith('.d.ts') || name.endsWith('.d.mts')
  })
}

console.log('[prune-api-vercel] Prune complete.')
