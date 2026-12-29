import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'
import { brandLogoAnimatedSVG } from './src/lib/brandLogo'

try {
  const faviconPath = path.resolve(__dirname, 'public/favicon.svg')
  const faviconSVG = brandLogoAnimatedSVG()
  if (!fs.existsSync(faviconPath) || fs.readFileSync(faviconPath, 'utf8') !== faviconSVG) {
    fs.writeFileSync(faviconPath, faviconSVG)
  }
} catch {
  // Ignore when filesystem is read-only
}

const versionPath = path.resolve(__dirname, 'public/version.txt')
const appVersion = fs.existsSync(versionPath) ? fs.readFileSync(versionPath, 'utf8').trim() : ''

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  resolve: {
    alias: [
      { find: '@/pages', replacement: path.resolve(__dirname, './src/views') },
      { find: '@', replacement: path.resolve(__dirname, './src') },
    ],
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        chunkFileNames: 'assets/[name]-[hash].js',
        entryFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash].[ext]',
      },
    },
  },
  optimizeDeps: {
    include: ['exceljs'],
  },
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      '/health': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
})
