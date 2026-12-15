import { serve } from '@hono/node-server'
import { resolve } from 'node:path'
import { createApp } from './app'

export const HOST = '127.0.0.1'
const port = Number(process.env.PORT ?? 5174)
const dataDir = resolve(process.env.DATA_DIR ?? 'data')

// Règle 7 : on n'écoute que sur cette machine, jamais sur 0.0.0.0.
serve({ fetch: createApp(dataDir).fetch, hostname: HOST, port }, (info) => {
  console.log(`Serveur local prêt sur http://${info.address}:${info.port} (données : ${dataDir})`)
})
