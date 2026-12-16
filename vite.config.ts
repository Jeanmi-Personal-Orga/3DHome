import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { createReadStream, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'

export const SERVER_PORT = 5174

/**
 * Fichiers de la reconnaissance de texte (étape 16), servis par l'application elle-même sous /ocr/ : jamais de CDN
 * (règle 7). En développement, lus dans node_modules ; à la compilation, copiés dans dist/ocr/.
 */
const FILES: Record<string, string> = {
  'worker.min.js': 'tesseract.js/dist/worker.min.js',
  // Le lecteur choisit la variante du moteur selon le navigateur (SIMD détendu, SIMD ou aucun).
  'tesseract-core-relaxedsimd-lstm.wasm.js': 'tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js',
  'tesseract-core-simd-lstm.wasm.js': 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'tesseract-core-lstm.wasm.js': 'tesseract.js-core/tesseract-core-lstm.wasm.js',
  'fra.traineddata.gz': '@tesseract.js-data/fra/4.0.0_best_int/fra.traineddata.gz',
}

const source = (name: string) => join(import.meta.dirname, 'node_modules', FILES[name]!)

function ocrAssets(): Plugin {
  return {
    name: 'ocr-assets',
    apply: (_config, env) => !env.isSsrBuild,
    configureServer(server) {
      server.middlewares.use('/ocr', (req, res, next) => {
        const name = (req.url ?? '').replace(/^\//, '').split('?')[0]!
        if (!(name in FILES)) return next()
        res.setHeader('content-type', name.endsWith('.gz') ? 'application/gzip' : 'text/javascript')
        createReadStream(source(name)).pipe(res)
      })
    },
    generateBundle() {
      for (const name of Object.keys(FILES)) this.emitFile({ type: 'asset', fileName: `ocr/${name}`, source: readFileSync(source(name)) })
    },
  }
}

export default defineConfig({
  plugins: [react(), ocrAssets()],
  server: {
    // Règle 7 : uniquement sur cette machine.
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: { '/api': `http://127.0.0.1:${SERVER_PORT}` },
  },
  preview: { host: '127.0.0.1' },
  test: {
    include: ['src/**/*.test.ts', 'server/**/*.test.ts'],
    environment: 'node',
  },
})
