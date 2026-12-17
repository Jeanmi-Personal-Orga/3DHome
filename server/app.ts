import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { serveStatic } from '@hono/node-server/serve-static'
import { relative } from 'node:path'
import { ImageStore, MAX_IMAGE_BYTES } from './images'
import { ModelStore } from './models'
import { MAX_MODEL_BYTES } from '../src/core/glb'

/** Taille maximale d'un fichier de projet exporté (proche de la plus longue chaîne que Node sait lire d'un coup). */
export const MAX_PROJECT_FILE_BYTES = 500 * 1024 * 1024
import { parseProject, type Project } from '../src/core/schema'
import { duplicateProject, exportFileName, makeProjectFile, parseProjectFile, projectImageIds, projectModelIds, remapImages, remapModels } from '../src/core/projectFile'
import { Storage } from './storage'
import { LibraryStore } from './library'
import { parseLibrary } from '../src/core/library'
import { ImportSites } from './importSites'
import { fetchImage, fetchPage, httpsTransport, type Transport } from './pageFetch'
import { extractProduct } from './productPage'
import type { PreviewResult } from '../src/core/productImport'
import { isWebUrl, MAX_CAPTURE_CHARS } from '../src/core/pageCapture'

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

/** `pageTransport` : remplacé dans les tests par les pages fictives de fixtures/pages (aucune sortie réseau). */
export function createApp(dataDir: string, options: { staticDir?: string; pageTransport?: Transport; maxProjectFileBytes?: number } = {}) {
  const maxFile = options.maxProjectFileBytes ?? MAX_PROJECT_FILE_BYTES
  const storage = new Storage(dataDir)
  const images = new ImageStore(dataDir)
  const models = new ModelStore(dataDir)
  const library = new LibraryStore(dataDir)
  const importSites = new ImportSites(dataDir)
  const transport = options.pageTransport ?? httpsTransport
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

  const freeId = async (base: string) => {
    const stem = base.slice(0, 50).replace(/-+$/, '') || 'projet'
    for (let i = 2; ; i++) {
      const id = `${stem}-${i}`
      if (!(await storage.exists(id))) return id
    }
  }

  /** Projet complet, images comprises, en un seul fichier à télécharger. */
  app.get('/api/projects/:id/export', async (c) => {
    const id = c.req.param('id')
    if (!Storage.isValidId(id)) return c.json({ error: 'Identifiant de projet invalide.' }, 400)
    const r = await storage.read(id)
    if (r.kind === 'missing') return c.json({ error: 'Projet introuvable.' }, 404)
    if (r.kind === 'invalid') return c.json({ error: 'Ce fichier de projet est abîmé : restaure d’abord une version précédente.' }, 422)
    const embedded = []
    for (const imageId of projectImageIds(r.project)) {
      const img = await images.read(imageId)
      if (!img) return c.json({ error: `Image introuvable (${imageId}) : l’export serait incomplet.` }, 409)
      embedded.push({ id: imageId, data: Buffer.from(img.bytes).toString('base64') })
    }
    const embeddedModels = []
    for (const modelId of projectModelIds(r.project)) {
      const m = await models.read(modelId)
      if (!m) return c.json({ error: `Modèle 3D introuvable (${modelId}) : l’export serait incomplet.` }, 409)
      embeddedModels.push({ id: modelId, data: Buffer.from(m).toString('base64') })
    }
    const file = makeProjectFile(r.project, embedded, new Date().toISOString(), embeddedModels)
    // Un export qu'on ne pourrait pas réimporter ne sert à rien : refusé avec un message, plutôt qu'une sauvegarde inutilisable.
    const size = [...embedded, ...embeddedModels].reduce((n, x) => n + x.data.length, 0) + JSON.stringify(r.project).length
    if (size > maxFile)
      return c.json({ error: 'Projet trop lourd pour un seul fichier (plus de 500 Mo) : retire des modèles 3D ou des images très lourds, puis exporte à nouveau.' }, 413)
    c.header('content-disposition', `attachment; filename="${exportFileName(r.project)}"`)
    return c.json(file)
  })

  /** Réimporte un fichier exporté. Un projet existant n'est jamais écrasé : en cas de doublon, nouvel identifiant. */
  app.post('/api/projects/import', bodyLimit({ maxSize: maxFile, onError: (c) => c.json({ error: 'Fichier trop lourd : 500 Mo au maximum.' }, 413) }), async (c) => {
    let body: unknown
    try {
      body = await c.req.json()
    } catch {
      return c.json({ error: 'Ce fichier n’est pas un projet exporté par Mon Plan 3D.' }, 400)
    }
    const f = parseProjectFile(body)
    if (!f.ok) return c.json({ error: f.errors[0], details: f.errors.slice(1) }, 400)
    const map = new Map<string, string>()
    for (const img of f.file.images) {
      const saved = await images.restore(img.id, new Uint8Array(Buffer.from(img.data, 'base64')))
      if (!saved.ok) return c.json({ error: saved.reason }, 400)
      if (saved.id !== img.id) map.set(img.id, saved.id)
    }
    const modelMap = new Map<string, string>()
    for (const m of f.file.models) {
      const saved = await models.restore(m.id, new Uint8Array(Buffer.from(m.data, 'base64')))
      if (!saved.ok) return c.json({ error: saved.reason }, 400)
      if (saved.id !== m.id) modelMap.set(m.id, saved.id)
    }
    let project: Project = remapModels(remapImages(f.file.project, map), modelMap)
    const renamed = await storage.exists(project.id)
    if (renamed) project = { ...project, id: await freeId(project.id), name: `${project.name} (importé)` }
    await storage.write(project)
    return c.json({ ok: true, id: project.id, renamed })
  })

  app.post('/api/projects/:id/duplicate', async (c) => {
    const id = c.req.param('id')
    if (!Storage.isValidId(id)) return c.json({ error: 'Identifiant de projet invalide.' }, 400)
    const r = await storage.read(id)
    if (r.kind === 'missing') return c.json({ error: 'Projet introuvable.' }, 404)
    if (r.kind === 'invalid') return c.json({ error: 'Ce fichier de projet est abîmé : restaure d’abord une version précédente.' }, 422)
    const copy = duplicateProject(r.project, await freeId(id), `${r.project.name} (copie)`, new Date().toISOString())
    await storage.write(copy)
    return c.json({ ok: true, id: copy.id })
  })

  app.get('/api/projects/:id/versions', async (c) => {
    const id = c.req.param('id')
    if (!Storage.isValidId(id)) return c.json({ error: 'Identifiant de projet invalide.' }, 400)
    return c.json(await storage.versionInfos(id))
  })

  app.post('/api/projects/:id/restore', bodyLimit({ maxSize: 1000 }), async (c) => {
    const id = c.req.param('id')
    if (!Storage.isValidId(id)) return c.json({ error: 'Identifiant de projet invalide.' }, 400)
    const body = (await c.req.json().catch(() => null)) as { version?: unknown } | null
    const r = await storage.restore(id, typeof body?.version === 'string' ? body.version : '')
    return r.ok ? c.json({ ok: true, name: r.project.name }) : c.json({ error: r.reason }, 400)
  })

  app.delete('/api/projects/:id', async (c) => {
    const id = c.req.param('id')
    if (!Storage.isValidId(id)) return c.json({ error: 'Identifiant de projet invalide.' }, 400)
    return (await storage.remove(id)) ? c.json({ ok: true }) : c.json({ error: 'Projet introuvable.' }, 404)
  })

  app.get('/api/library', async (c) => {
    const r = await library.read()
    if (r.kind === 'invalid') return c.json({ error: 'Le fichier de la bibliothèque est abîmé. Il n’a pas été modifié.', details: r.errors }, 422)
    return c.json(r.library)
  })

  app.put('/api/library', async (c) => {
    let body: unknown
    try {
      body = await c.req.json()
    } catch {
      return c.json({ error: 'Contenu illisible.' }, 400)
    }
    const r = parseLibrary(body)
    if (!r.ok) return c.json({ error: 'Bibliothèque invalide : rien n’a été enregistré.', details: r.errors }, 400)
    if ((await library.read()).kind === 'invalid') return c.json({ error: 'Le fichier de la bibliothèque est abîmé : il n’a pas été écrasé.' }, 409)
    await library.write(r.library)
    return c.json({ ok: true })
  })

  app.get('/api/import-sites', async (c) => c.json({ sites: await importSites.read() }))

  app.put('/api/import-sites', async (c) => {
    const body = (await c.req.json().catch(() => null)) as { sites?: unknown } | null
    if (!body || !Array.isArray(body.sites) || !body.sites.every((s) => typeof s === 'string') || body.sites.length > 100)
      return c.json({ error: 'Liste de sites invalide.' }, 400)
    return c.json({ sites: await importSites.write(body.sites as string[]) })
  })

  /** Lit UNE page produit demandée par l'utilisateur. La réponse est toujours 200 : le formulaire s'ouvre dans tous les cas. */
  app.post('/api/products/preview', bodyLimit({ maxSize: 10_000 }), async (c) => {
    const body = (await c.req.json().catch(() => null)) as { url?: unknown } | null
    const url = typeof body?.url === 'string' ? body.url.trim() : ''
    const page = await fetchPage(url, await importSites.read(), transport)
    const result: PreviewResult = page.kind === 'ok' ? { ok: true, url: page.url, preview: extractProduct(page.html, page.url) } : { ok: false, kind: page.kind, url, message: page.message }
    return c.json(result)
  })

  /**
   * Page d'un produit envoyée par le bouton « → Mon Plan 3D » depuis le navigateur de l'utilisateur :
   * lue ici, sans aucune requête vers le site. La réponse est toujours 200, comme pour un lien.
   */
  app.post('/api/products/parse', bodyLimit({ maxSize: 4 * MAX_CAPTURE_CHARS, onError: (c) => c.json({ error: 'Page trop lourde.' }, 413) }), async (c) => {
    const body = (await c.req.json().catch(() => null)) as { url?: unknown; html?: unknown } | null
    const url = typeof body?.url === 'string' ? body.url.trim() : ''
    const html = typeof body?.html === 'string' ? body.html : null
    if (!isWebUrl(url) || html === null || html.length > MAX_CAPTURE_CHARS) {
      const result: PreviewResult = { ok: false, kind: 'invalid', url, message: 'Page reçue illisible. Tu peux saisir le produit toi-même.' }
      return c.json(result)
    }
    const result: PreviewResult = { ok: true, url: new URL(url).href, preview: extractProduct(html, url) }
    return c.json(result)
  })

  /** Photo d'un produit, téléchargée après validation par l'utilisateur ; enregistrée comme les autres images. */
  app.post('/api/products/image', bodyLimit({ maxSize: 10_000 }), async (c) => {
    const body = (await c.req.json().catch(() => null)) as { url?: unknown } | null
    const url = typeof body?.url === 'string' ? body.url.trim() : ''
    const r = await fetchImage(url, await importSites.read(), transport)
    if (r.kind !== 'ok') return c.json({ ok: false, message: r.message })
    const saved = await images.save(new Uint8Array(r.bytes))
    return c.json(saved.ok ? { ok: true, id: saved.id } : { ok: false, message: `Photo refusée : ${saved.reason}` })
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

  /** Modèle 3D personnel (GLB), choisi par l'utilisateur pour un produit. */
  app.post(
    '/api/models',
    bodyLimit({ maxSize: MAX_MODEL_BYTES, onError: (c) => c.json({ error: 'Modèle trop lourd : 50 Mo au maximum.' }, 413) }),
    async (c) => {
      const r = await models.save(new Uint8Array(await c.req.arrayBuffer()))
      return r.ok ? c.json({ id: r.id }, 201) : c.json({ error: r.reason }, 400)
    },
  )

  app.get('/api/models/:id', async (c) => {
    const m = await models.read(c.req.param('id'))
    if (!m) return c.json({ error: 'Modèle introuvable.' }, 404)
    return c.body(m as Uint8Array<ArrayBuffer>, 200, {
      'content-type': 'model/gltf-binary',
      'cache-control': 'private, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
    })
  })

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
    // Les fichiers de assets/ ont une empreinte dans leur nom : ils ne changent jamais, le navigateur peut les garder.
    // index.html, lui, est toujours redemandé : après une mise à jour, il désigne les nouveaux fichiers.
    app.use('*', async (c, next) => {
      await next()
      if (c.req.path.startsWith('/assets/') && c.res.status === 200) c.header('cache-control', 'public, max-age=31536000, immutable')
      else if (c.res.headers.get('content-type')?.startsWith('text/html')) c.header('cache-control', 'no-cache')
    })
    app.use('*', serveStatic({ root }))
    // Un fichier de l'interface introuvable (ancienne version encore ouverte dans un onglet) : 404, jamais index.html
    // à la place d'un script, ce qui ferait échouer son chargement sans message clair.
    app.get('/assets/*', (c) => c.text('Fichier introuvable. Recharge la page : l’application a peut-être été mise à jour.', 404))
    app.get('*', serveStatic({ root, path: 'index.html' }))
  }

  return app
}
