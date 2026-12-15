import { serve } from '@hono/node-server'
import { resolve } from 'node:path'
import { createApp } from './app'

/**
 * Règle 7 : on n'écoute que sur cette machine. `HOST` n'est changé que dans le conteneur Docker,
 * où le port n'est publié que sur 127.0.0.1 de l'ordinateur (voir docker-compose.yml).
 */
export const HOST = process.env.HOST ?? '127.0.0.1'
const port = Number(process.env.PORT ?? 5174)
const dataDir = resolve(process.env.DATA_DIR ?? 'data')
// Interface compilée (npm run build) servie par le même serveur ; absente en développement (Vite s'en charge).
const staticDir = process.env.STATIC_DIR ? resolve(process.env.STATIC_DIR) : undefined

serve({ fetch: createApp(dataDir, { staticDir }).fetch, hostname: HOST, port }, (info) => {
  console.log(`Mon Plan 3D prêt sur http://${info.address}:${info.port} (données : ${dataDir})`)
})
