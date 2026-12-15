import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { serveStatic } from '@hono/node-server/serve-static'
import { relative } from 'node:path'
import { ImageStore, MAX_IMAGE_BYTES } from './images'
import { parseProject } from '../src/core/schema'
import { Storage } from './storage'

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]'])

/** « 127.0.0.1:5173 » → « 127.0.0.1 » ; « [::1]:80 » → « [::1] ». */
function hostname(hostHeader: string): string {
  if (hostHeader.startsWith('[')) return hostHeader.slice(0, hostHeader.indexOf(']') + 1)
  return hostHeader.split(':')[0] ?? ''
}

export function isLocalHost(host: string | undefined): boolean {
  return !!host && LOCAL_HOSTS.has(hostname(host.toLowerCase()))
}

export function isLocalOrigin(origin: string | undefined): boolean {
  if (origin === undefined) return true // requête non issue d'un navigateur (curl, proxy de Vite)
  try {
    const u = new URL(origin)
    return u.protocol === 'http:' && isLocalHost(u.host)
  } catch {
    return false
  }
}

export function createApp(dataDir: string, options: { staticDir?: string } = {}) {
  const storage = new Storage(dataDir)
  const images = new ImageStore(dataDir)
  const app = new Hono()

  // Règle 7 : refuser toute requête dont Host ou Origin n'est pas local (protège aussi du « DNS rebinding »).
  app.use('*', async (c, next) => {
    if (!isLocalHost(c.req.header('host')) || !isLocalOrigin(c.req.header('origin')))
      return c.json({ error: 'Requête refusée : seules les pages ouvertes sur cet ordinateur sont acceptées.' }, 403)
    await next()
  })

  app.get('/api/projects', async (c) => c.json(await storage.list()))

  app.get('/api/projects/:id', async (c) => {
    const id = c.req.param('id')
    if (!Storage.isValidId(id)) return c.json({ error: 'Identifiant de projet invalide.' }, 400)
    const r = await storage.read(id)
    if (r.kind === 'missing') return c.json({ error: 'Projet introuvable.' }, 404)
    if (r.kind === 'invalid')
      return c.json({ error: 'Ce fichier de projet est abîmé. Il n’a pas été modifié.', details: r.errors, versions: await storage.versions(id) }, 422)
    return c.json(r.project)
  })

  app.put('/api/projects/:id', async (c) => {
    const id = c.req.param('id')
    if (!Storage.isValidId(id)) return c.json({ error: 'Identifiant de projet invalide.' }, 400)
    let body: unknown
    try {
      body = await c.req.json()
    } catch {
      return c.json({ error: 'Contenu illisible.' }, 400)
    }
    const r = parseProject(body)
    if (!r.ok) return c.json({ error: 'Projet invalide : rien n’a été enregistré.', details: r.errors }, 400)
    if (r.project.id !== id) return c.json({ error: 'L’identifiant ne correspond pas.' }, 400)
    // Un fichier existant abîmé n'est jamais écrasé.
    if ((await storage.read(id)).kind === 'invalid')
      return c.json({ error: 'Le fichier existant est abîmé : il n’a pas été écrasé.' }, 409)
    await storage.write(r.project)
    return c.json({ ok: true, updatedAt: r.project.updatedAt })
  })

  app.delete('/api/projects/:id', async (c) => {
    const id = c.req.param('id')
    if (!Storage.isValidId(id)) return c.json({ error: 'Identifiant de projet invalide.' }, 400)
    return (await storage.remove(id)) ? c.json({ ok: true }) : c.json({ error: 'Projet introuvable.' }, 404)
  })

  app.post(
    '/api/images',
    bodyLimit({ maxSize: MAX_IMAGE_BYTES, onError: (c) => c.json({ error: 'Image trop lourde : 20 Mo au maximum.' }, 413) }),
    async (c) => {
      const bytes = new Uint8Array(await c.req.arrayBuffer())
      const r = await images.save(bytes)
      return r.ok ? c.json({ id: r.id }, 201) : c.json({ error: r.reason }, 400)
    },
  )

  app.get('/api/images/:id', async (c) => {
    const img = await images.read(c.req.param('id'))
    if (!img) return c.json({ error: 'Image introuvable.' }, 404)
    return c.body(img.bytes as Uint8Array<ArrayBuffer>, 200, {
      'content-type': img.type,
      'cache-control': 'private, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
    })
  })

  // Interface compilée : fichiers de `dist/`, et index.html pour tout le reste (navigation par #).
  if (options.staticDir) {
    const root = relative(process.cwd(), options.staticDir) || '.'
    app.use('*', serveStatic({ root }))
    app.get('*', serveStatic({ root, path: 'index.html' }))
  }

  return app
}
