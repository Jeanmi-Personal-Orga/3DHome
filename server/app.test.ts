import { mkdtemp, readdir, rm, writeFile, readFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { serve } from '@hono/node-server'
import type { AddressInfo } from 'node:net'
import fixture from '../fixtures/appartement-test.json'
import fixtureV1 from '../fixtures/appartement-test-v1.json'
import { createApp } from './app'
import { KEPT_VERSIONS } from './storage'
import { tinyGlb } from '../src/core/glb'

let dir: string
let app: ReturnType<typeof createApp>
const local = { host: '127.0.0.1:5174' }
const json = { ...local, 'content-type': 'application/json' }

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'plan3d-'))
  app = createApp(dir)
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

const put = (id: string, body: unknown, headers: Record<string, string> = json) =>
  app.request(`/api/projects/${id}`, { method: 'PUT', headers, body: JSON.stringify(body) })

describe('API des projets', () => {
  it('enregistre, liste, relit et supprime un projet', async () => {
    expect((await put('appartement-test', fixture)).status).toBe(200)
    const list = await (await app.request('/api/projects', { headers: local })).json()
    expect(list).toEqual([{ id: 'appartement-test', name: 'Appartement de test', updatedAt: fixture.updatedAt }])
    const back = await (await app.request('/api/projects/appartement-test', { headers: local })).json()
    expect(back).toEqual(fixture)
    expect((await app.request('/api/projects/appartement-test', { method: 'DELETE', headers: local })).status).toBe(200)
    expect((await app.request('/api/projects/appartement-test', { headers: local })).status).toBe(404)
  })

  it('refuse un projet invalide sans rien écrire', async () => {
    const r = await put('appartement-test', { ...fixture, walls: 'non' })
    expect(r.status).toBe(400)
    expect(await readdir(dir)).toEqual([])
  })

  it('refuse un identifiant qui sortirait du dossier', async () => {
    expect((await app.request('/api/projects/..%2F..%2Fetc', { headers: local })).status).toBe(400)
    expect((await put('..', fixture)).status).toBeGreaterThanOrEqual(400) // l'URL est normalisée : aucune route
    expect((await put('..%2Fsecret', fixture)).status).toBe(400)
    expect((await put('Majuscules', { ...fixture, id: 'Majuscules' })).status).toBe(400)
    expect(await readdir(dir)).toEqual([])
  })

  it('refuse un identifiant qui ne correspond pas au contenu', async () => {
    expect((await put('autre', fixture)).status).toBe(400)
  })

  it('garde les 5 versions précédentes', async () => {
    for (let i = 0; i < KEPT_VERSIONS + 3; i++) {
      const r = await put('appartement-test', { ...fixture, name: `v${i}` })
      expect(r.status).toBe(200)
      await new Promise((res) => setTimeout(res, 2))
    }
    const versions = await readdir(join(dir, 'projects', '.versions', 'appartement-test'))
    expect(versions).toHaveLength(KEPT_VERSIONS)
    const latest = JSON.parse(await readFile(join(dir, 'projects', 'appartement-test.json'), 'utf8'))
    expect(latest.name).toBe(`v${KEPT_VERSIONS + 2}`)
  })

  it('n’écrase jamais un fichier abîmé et le signale', async () => {
    await mkdir(join(dir, 'projects'), { recursive: true })
    const file = join(dir, 'projects', 'appartement-test.json')
    await writeFile(file, '{ abîmé')
    const get = await app.request('/api/projects/appartement-test', { headers: local })
    expect(get.status).toBe(422)
    expect((await put('appartement-test', fixture)).status).toBe(409)
    expect(await readFile(file, 'utf8')).toBe('{ abîmé')
  })
})

describe('migration', () => {
  it('un fichier de la version 1 s’ouvre dans la version actuelle ; au premier enregistrement, l’original reste dans les versions', async () => {
    await mkdir(join(dir, 'projects'), { recursive: true })
    await writeFile(join(dir, 'projects', 'appartement-test.json'), JSON.stringify(fixtureV1))
    const opened = await (await app.request('/api/projects/appartement-test', { headers: local })).json()
    expect(opened).toEqual(fixture)
    // Le fichier n'est pas réécrit à la simple lecture.
    expect(JSON.parse(await readFile(join(dir, 'projects', 'appartement-test.json'), 'utf8')).schemaVersion).toBe(1)
    expect((await put('appartement-test', opened)).status).toBe(200)
    const versions = await readdir(join(dir, 'projects', '.versions', 'appartement-test'))
    expect(versions).toHaveLength(1)
    expect(JSON.parse(await readFile(join(dir, 'projects', '.versions', 'appartement-test', versions[0]!), 'utf8'))).toEqual(fixtureV1)
  })
})

describe('accès local uniquement', () => {
  it('refuse un en-tête Host qui n’est pas local', async () => {
    const r = await app.request('/api/projects', { headers: { host: '192.168.1.20:5174' } })
    expect(r.status).toBe(403)
    const r2 = await app.request('/api/projects', { headers: { host: 'attaquant.example:5174' } })
    expect(r2.status).toBe(403)
  })

  it('refuse une page d’un autre site, même vers 127.0.0.1', async () => {
    const r = await put('appartement-test', fixture, { ...json, origin: 'https://attaquant.example' })
    expect(r.status).toBe(403)
  })

  it('accepte la page locale', async () => {
    const r = await put('appartement-test', fixture, { ...json, origin: 'http://127.0.0.1:5173' })
    expect(r.status).toBe(200)
  })

  it('le serveur n’écoute que sur 127.0.0.1', async () => {
    const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port: 0 })
    await new Promise((res) => server.once('listening', res))
    expect((server.address() as AddressInfo).address).toBe('127.0.0.1')
    server.close()
    // Et le point d'entrée réel utilise bien cette adresse.
    const main = await readFile(join(import.meta.dirname, 'main.ts'), 'utf8')
    expect(main).toMatch(/HOST = process\.env\.HOST \?\? '127\.0\.0\.1'/)
    expect(main).toMatch(/hostname: HOST/)
  })
})

describe('bibliothèque partagée', () => {
  const lib = { version: 2, products: [{ id: 'l1', name: 'Lampe', category: 'floor-lamp', width: 300, depth: 300, height: 1600, price: null, priceDate: null, url: null, imageId: null, brand: null, color: '#3f3f3f', modelId: null }] }
  const putLib = (body: unknown) => app.request('/api/library', { method: 'PUT', headers: json, body: JSON.stringify(body) })

  it('vide au départ, puis enregistrée et relue, avec la version précédente gardée', async () => {
    expect(await (await app.request('/api/library', { headers: local })).json()).toEqual({ version: 2, products: [] })
    expect((await putLib(lib)).status).toBe(200)
    expect(await (await app.request('/api/library', { headers: local })).json()).toEqual(lib)
    expect((await putLib({ version: 1, products: [] })).status).toBe(200)
    expect(JSON.parse(await readFile(join(dir, 'library.previous.json'), 'utf8'))).toEqual(lib)
  })

  it('refuse une bibliothèque invalide sans rien écrire', async () => {
    const r = await putLib({ version: 1, products: [{ ...lib.products[0], price: -5 }] })
    expect(r.status).toBe(400)
    expect((await readdir(dir)).includes('library.json')).toBe(false)
  })

  it('n’écrase jamais un fichier abîmé et le signale', async () => {
    await writeFile(join(dir, 'library.json'), '{ abîmé', 'utf8')
    expect((await app.request('/api/library', { headers: local })).status).toBe(422)
    expect((await putLib(lib)).status).toBe(409)
    expect(await readFile(join(dir, 'library.json'), 'utf8')).toBe('{ abîmé')
  })

  it('refusée depuis une page d’un autre site', async () => {
    const r = await app.request('/api/library', { headers: { ...local, origin: 'https://exemple.com' } })
    expect(r.status).toBe(403)
  })
})

describe('images', () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])
  const post = (body: Uint8Array, type = 'image/png') =>
    app.request('/api/images', { method: 'POST', headers: { ...local, 'content-type': type }, body: body as Uint8Array<ArrayBuffer> })

  it('enregistre puis relit une image PNG', async () => {
    const r = await post(png)
    expect(r.status).toBe(201)
    const { id } = await r.json()
    const back = await app.request(`/api/images/${id}`, { headers: local })
    expect(back.status).toBe(200)
    expect(back.headers.get('content-type')).toBe('image/png')
    expect(new Uint8Array(await back.arrayBuffer())).toEqual(png)
  })

  it('reconnaît JPG et WebP par leur contenu', async () => {
    expect((await post(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0]), 'application/octet-stream')).status).toBe(201)
    const webp = new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 ')
    expect((await post(webp)).status).toBe(201)
  })

  it('refuse un fichier qui n’est pas une image, même annoncé comme PNG', async () => {
    expect((await post(new TextEncoder().encode('<svg onload="alert(1)">'))).status).toBe(400)
    expect((await post(new TextEncoder().encode('%PDF-1.7'))).status).toBe(400)
  })

  it('refuse plus de 20 Mo', async () => {
    const big = new Uint8Array(20 * 1024 * 1024 + 1)
    big.set(png)
    expect((await post(big)).status).toBe(413)
  })

  it('refuse un identifiant d’image suspect', async () => {
    expect((await app.request('/api/images/..%2F..%2Fprojects', { headers: local })).status).toBe(404)
    expect((await app.request('/api/images/abc', { headers: local })).status).toBe(404)
  })
})

describe('modèles 3D personnels', () => {
  const send = (body: Uint8Array) => app.request('/api/models', { method: 'POST', headers: { ...local, 'content-type': 'model/gltf-binary' }, body: body as Uint8Array<ArrayBuffer> })

  it('enregistre un GLB autonome et le relit à l’identique', async () => {
    const glb = tinyGlb()
    const r = await send(glb)
    expect(r.status).toBe(201)
    const { id } = (await r.json()) as { id: string }
    expect(id).toMatch(/^[a-f0-9]{24}$/)
    const back = await app.request(`/api/models/${id}`, { headers: local })
    expect(back.headers.get('content-type')).toBe('model/gltf-binary')
    expect(Buffer.from(await back.arrayBuffer()).equals(Buffer.from(glb))).toBe(true)
  })

  it('refuse avec un message clair ce qui n’est pas un GLB autonome, sans rien écrire', async () => {
    const png = await send(Buffer.from('89504e470d0a1a0a', 'hex'))
    expect(png.status).toBe(400)
    expect((await png.json()).error).toMatch(/pas un modèle GLB/)
    const web = await send(tinyGlb({ images: [{ uri: 'https://exemple.test/t.jpg' }] }))
    expect((await web.json()).error).toMatch(/adresses web/)
    await expect(readdir(join(dir, 'models'))).rejects.toThrow()
    expect((await app.request('/api/models/..%2F..%2Fprojects', { headers: local })).status).toBe(404)
  })
})

describe('interface compilée', () => {
  it('sert index.html et les fichiers, avec le même contrôle d’accès local', async () => {
    const web = await mkdtemp(join(tmpdir(), 'plan3d-web-'))
    await writeFile(join(web, 'index.html'), '<!doctype html><title>Mon Plan 3D</title>')
    await mkdir(join(web, 'assets'))
    await writeFile(join(web, 'assets', 'app.js'), 'console.log(1)')
    const withWeb = createApp(dir, { staticDir: web })
    expect(await (await withWeb.request('/', { headers: local })).text()).toContain('Mon Plan 3D')
    const asset = await withWeb.request('/assets/app.js', { headers: local })
    expect(await asset.text()).toBe('console.log(1)')
    expect(asset.headers.get('cache-control')).toContain('immutable')
    expect((await withWeb.request('/', { headers: local })).headers.get('cache-control')).toBe('no-cache')
    // Fichier d'une ancienne version : 404, pas index.html à la place d'un script.
    const gone = await withWeb.request('/assets/View3D-ancien.js', { headers: local })
    expect(gone.status).toBe(404)
    expect(gone.headers.get('content-type')).not.toContain('text/html')
    // L'API reste prioritaire.
    expect((await withWeb.request('/api/projects', { headers: local })).status).toBe(200)
    // Un site extérieur reste refusé.
    expect((await withWeb.request('/', { headers: { host: 'attaquant.example' } })).status).toBe(403)
    await rm(web, { recursive: true, force: true })
  })
})

describe('export, import, duplication et restauration', () => {
  /** PNG minimal valide (1 × 1). */
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cfc0f01f0005000201a5f9e2c50000000049454e44ae426082', 'hex')
  const upload = async () =>
    (await (await app.request('/api/images', { method: 'POST', headers: { ...local, 'content-type': 'image/png' }, body: png })).json()) as { id: string }
  const get = async (id: string) => (await app.request(`/api/projects/${id}`, { headers: local })).json()

  it('un projet exporté puis réimporté est identique, image comprise', async () => {
    const { id: imageId } = await upload()
    const project = { ...fixture, background: { imageId, mmPerPixel: 20, x: 0, y: 0, opacity: 0.5, locked: false } }
    expect((await put('appartement-test', project)).status).toBe(200)
    const res = await app.request('/api/projects/appartement-test/export', { headers: local })
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="appartement-de-test.monplan3d.json"')
    const file = await res.json()
    expect(file.images).toEqual([{ id: imageId, data: png.toString('base64') }])

    // Dans un autre dossier de données (autre ordinateur) : projet et image identiques.
    const other = await mkdtemp(join(tmpdir(), 'plan3d-'))
    const app2 = createApp(other)
    const r = await (await app2.request('/api/projects/import', { method: 'POST', headers: json, body: JSON.stringify(file) })).json()
    expect(r).toEqual({ ok: true, id: 'appartement-test', renamed: false })
    expect(await (await app2.request('/api/projects/appartement-test', { headers: local })).json()).toEqual(project)
    const img = await app2.request(`/api/images/${imageId}`, { headers: local })
    expect(Buffer.from(await img.arrayBuffer()).equals(png)).toBe(true)
    await rm(other, { recursive: true, force: true })
  })

  it('l’export contient les modèles 3D du projet, et l’import les restaure', async () => {
    const glb = tinyGlb()
    const { id: modelId } = (await (await app.request('/api/models', { method: 'POST', headers: local, body: glb as Uint8Array<ArrayBuffer> })).json()) as { id: string }
    const project = { ...fixture, products: fixture.products.map((x, i) => (i === 0 ? { ...x, modelId } : x)) }
    expect((await put('appartement-test', project)).status).toBe(200)
    const file = await (await app.request('/api/projects/appartement-test/export', { headers: local })).json()
    expect(file.models).toEqual([{ id: modelId, data: Buffer.from(glb).toString('base64') }])
    const other = await mkdtemp(join(tmpdir(), 'plan3d-'))
    const app2 = createApp(other)
    expect((await (await app2.request('/api/projects/import', { method: 'POST', headers: json, body: JSON.stringify(file) })).json()).ok).toBe(true)
    expect(await (await app2.request('/api/projects/appartement-test', { headers: local })).json()).toEqual(project)
    const m = await app2.request(`/api/models/${modelId}`, { headers: local })
    expect(Buffer.from(await m.arrayBuffer()).equals(Buffer.from(glb))).toBe(true)
    // Un fichier dont le modèle manque est refusé ; un export d'avant l'étape 15 (sans « models ») reste lisible.
    const missing = await app2.request('/api/projects/import', { method: 'POST', headers: json, body: JSON.stringify({ ...file, models: [] }) })
    expect((await missing.json()).error).toMatch(/Modèle 3D absent/)
    const { models: _ignored, ...old } = await (await app.request('/api/projects/appartement-test/export', { headers: local })).json()
    void _ignored
    const oldProject = { ...old, project: fixture }
    expect((await (await app2.request('/api/projects/import', { method: 'POST', headers: json, body: JSON.stringify(oldProject) })).json()).ok).toBe(true)
    await rm(other, { recursive: true, force: true })
  })

  it('un export trop lourd pour être réimporté est refusé avec un message, et l’import accepte ce que l’export produit', async () => {
    const glb = tinyGlb()
    const small = createApp(dir, { maxProjectFileBytes: 4000 })
    const { id: modelId } = (await (await small.request('/api/models', { method: 'POST', headers: local, body: glb as Uint8Array<ArrayBuffer> })).json()) as { id: string }
    const project = { ...fixture, products: fixture.products.map((x, i) => (i === 0 ? { ...x, modelId } : x)) }
    expect((await put('appartement-test', project)).status).toBe(200)
    const tooBig = await small.request('/api/projects/appartement-test/export', { headers: local })
    expect(tooBig.status).toBe(413)
    expect((await tooBig.json()).error).toMatch(/trop lourd/)
    // Avec une limite suffisante, le même fichier se réimporte : l'export et l'import ont la même limite.
    const roomy = createApp(dir, { maxProjectFileBytes: 64_000 })
    const file = await (await roomy.request('/api/projects/appartement-test/export', { headers: local })).json()
    const r = await roomy.request('/api/projects/import', { method: 'POST', headers: json, body: JSON.stringify(file) })
    expect(r.status).toBe(200)
  })

  it('réimporter à côté de l’original ne l’écrase pas', async () => {
    expect((await put('appartement-test', fixture)).status).toBe(200)
    const file = await (await app.request('/api/projects/appartement-test/export', { headers: local })).json()
    const r = await (await app.request('/api/projects/import', { method: 'POST', headers: json, body: JSON.stringify(file) })).json()
    expect(r).toEqual({ ok: true, id: 'appartement-test-2', renamed: true })
    expect((await get('appartement-test-2')).name).toBe('Appartement de test (importé)')
    expect(await get('appartement-test')).toEqual(fixture)
  })

  it('refuse un fichier qui n’est pas un export, ou dont une image manque', async () => {
    const bad = await app.request('/api/projects/import', { method: 'POST', headers: json, body: JSON.stringify(fixture) })
    expect(bad.status).toBe(400)
    expect((await bad.json()).error).toBe('Ce fichier n’est pas un projet exporté par Mon Plan 3D.')
    const project = { ...fixture, background: { imageId: 'a'.repeat(24), mmPerPixel: 20, x: 0, y: 0, opacity: 0.5, locked: false } }
    const file = { format: 'mon-plan-3d', version: 1, exportedAt: '2026-12-15T10:00:00.000Z', project, images: [] }
    const missing = await app.request('/api/projects/import', { method: 'POST', headers: json, body: JSON.stringify(file) })
    expect(missing.status).toBe(400)
    expect((await missing.json()).error).toMatch(/Image absente/)
    expect(await (await app.request('/api/projects', { headers: local })).json()).toEqual([])
  })

  it('duplique un projet sous un nouveau nom', async () => {
    expect((await put('appartement-test', fixture)).status).toBe(200)
    const r = await (await app.request('/api/projects/appartement-test/duplicate', { method: 'POST', headers: local })).json()
    expect(r).toEqual({ ok: true, id: 'appartement-test-2' })
    const copy = await get('appartement-test-2')
    expect(copy.name).toBe('Appartement de test (copie)')
    expect({ ...copy, id: fixture.id, name: fixture.name, updatedAt: fixture.updatedAt }).toEqual(fixture)
  })

  it('un fichier abîmé se restaure depuis une version précédente, sans être perdu', async () => {
    expect((await put('appartement-test', { ...fixture, name: 'Version 1' })).status).toBe(200)
    expect((await put('appartement-test', { ...fixture, name: 'Version 2' })).status).toBe(200)
    const file = join(dir, 'projects', 'appartement-test.json')
    await writeFile(file, '{ abîmé')
    const versions = await (await app.request('/api/projects/appartement-test/versions', { headers: local })).json()
    expect(versions).toHaveLength(1)
    expect(versions[0]).toMatchObject({ name: 'Version 1', valid: true })
    expect(versions[0].savedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)

    const r = await app.request('/api/projects/appartement-test/restore', { method: 'POST', headers: json, body: JSON.stringify({ version: versions[0].version }) })
    expect(await r.json()).toEqual({ ok: true, name: 'Version 1' })
    expect((await get('appartement-test')).name).toBe('Version 1')
    // Le fichier abîmé est gardé de côté.
    const kept = (await readdir(join(dir, 'projects', '.versions', 'appartement-test'))).filter((f) => f.endsWith('.abime'))
    expect(kept).toHaveLength(1)
    expect(await readFile(join(dir, 'projects', '.versions', 'appartement-test', kept[0]!), 'utf8')).toBe('{ abîmé')
  })

  it('refuse une version inventée ou un chemin détourné', async () => {
    expect((await put('appartement-test', fixture)).status).toBe(200)
    for (const version of ['../../appartement-test.json', 'x.json', '']) {
      const r = await app.request('/api/projects/appartement-test/restore', { method: 'POST', headers: json, body: JSON.stringify({ version }) })
      expect(r.status).toBe(400)
    }
  })
})
