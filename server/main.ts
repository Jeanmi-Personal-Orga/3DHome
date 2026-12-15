import { serve } from '@hono/node-server'
import { resolve } from 'node:path'
import { createApp } from './app'
import { fixtureTransport } from './pageFetch'

/**
 * Règle 7 : on n'écoute que sur cette machine. `HOST` n'est changé que dans le conteneur Docker,
 * où le port n'est publié que sur 127.0.0.1 de l'ordinateur (voir docker-compose.yml).
 */
export const HOST = process.env.HOST ?? '127.0.0.1'
const port = Number(process.env.PORT ?? 5174)
const dataDir = resolve(process.env.DATA_DIR ?? 'data')
// Interface compilée (npm run build) servie par le même serveur ; absente en développement (Vite s'en charge).
const staticDir = process.env.STATIC_DIR ? resolve(process.env.STATIC_DIR) : undefined

// Tests de parcours uniquement : les pages produit sont lues dans fixtures/pages, jamais sur Internet.
const pageTransport = process.env.PRODUCT_PAGES_DIR ? fixtureTransport(resolve(process.env.PRODUCT_PAGES_DIR)) : undefined
if (pageTransport) console.log(`Pages produit fictives : ${process.env.PRODUCT_PAGES_DIR}`)

serve({ fetch: createApp(dataDir, { staticDir, pageTransport }).fetch, hostname: HOST, port }, (info) => {
  console.log(`Mon Plan 3D prêt sur http://${info.address}:${info.port} (données : ${dataDir})`)
})
