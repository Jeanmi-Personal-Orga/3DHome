import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from './app'
import { checkUrl, fetchPage, fixtureTransport, httpsTransport, type Transport } from './pageFetch'
import { extractProduct } from './productPage'

const PAGES = join(import.meta.dirname, '..', 'fixtures', 'pages')
const page = async (name: string) => extractProduct(await readFile(join(PAGES, `${name}.html`), 'utf8'), `https://www.ikea.com/fr/fr/p/${name}/`)
const SITES = ['ikea.com', 'but.fr']

describe('lecture des pages fictives', () => {
  it('page complète : données structurées, sans exécuter le script de la page', async () => {
    expect(await page('complete')).toEqual({
      name: { value: 'Canapé Fictif 3 places, gris', source: 'structured' },
      brand: { value: 'Marque Fictive', source: 'structured' },
      price: { value: 59900, source: 'structured' },
      width: { value: 2100, source: 'structured' },
      depth: { value: 950, source: 'structured' },
      height: { value: 850, source: 'structured' },
      dimensionsAmbiguous: false,
      imageUrl: { value: 'https://www.ikea.com/images/canape.png', source: 'structured' },
    })
  })

  it('sans prix : le prix reste inconnu, jamais 0', async () => {
    const p = await page('sans-prix')
    expect(p.price).toBeNull()
    expect(p.name?.value).toBe('Lit Fictif 160 × 200')
    expect(p.brand?.value).toBe('Marque Fictive')
    expect([p.width?.value, p.depth?.value, p.height?.value]).toEqual([1600, 2000, 400])
  })

  it('sans dimensions : dimensions inconnues ; @graph et offres en tableau lus', async () => {
    const p = await page('sans-dimensions')
    expect([p.width, p.depth, p.height]).toEqual([null, null, null])
    expect(p.price).toEqual({ value: 3990, source: 'structured' })
    expect(p.name?.value).toBe('Lampe Fictive à poser')
  })

  it('prix avec virgule (Open Graph) et dimensions du texte, sans celles du colis', async () => {
    const p = await page('prix-virgule')
    expect(p.price).toEqual({ value: 124990, source: 'opengraph' })
    expect(p.name).toEqual({ value: 'Commode Fictive 3 tiroirs', source: 'opengraph' })
    expect(p.imageUrl?.value).toBe('https://www.ikea.com/images/commode.jpg')
    expect([p.width, p.depth, p.height]).toEqual([
      { value: 1200, source: 'text' },
      { value: 485, source: 'text' },
      { value: 820, source: 'text' },
    ])
    expect(p.dimensionsAmbiguous).toBe(false)
  })

  it('prix membre ignoré ; largeur et profondeur à vérifier', async () => {
    const p = await page('table-membre')
    expect(p.price?.value).toBe(49900)
    expect([p.width?.value, p.depth?.value, p.height?.value]).toEqual([1000, 2350, 740])
    expect(p.dimensionsAmbiguous).toBe(true)
  })

  it('« 140 x 70 x 75 cm » dans le texte : proposé, ordre à vérifier ; le colis est ignoré', async () => {
    const p = await page('texte-seul')
    expect([p.width?.value, p.depth?.value, p.height?.value]).toEqual([1400, 700, 750])
    expect(p.dimensionsAmbiguous).toBe(true)
  })
})

describe('contrôle des liens', () => {
  it('https seulement, site de la liste, ni adresse IP, ni identifiants, ni port inhabituel', () => {
    expect(checkUrl('https://www.ikea.com/fr/fr/p/x/', SITES).ok).toBe(true)
    const kind = (u: string) => {
      const r = checkUrl(u, SITES)
      return r.ok ? 'ok' : r.kind
    }
    expect(kind('http://www.ikea.com/p/x')).toBe('invalid')
    expect(kind('pas un lien')).toBe('invalid')
    expect(kind('https://user:pw@www.ikea.com/p')).toBe('invalid')
    expect(kind('https://www.leroymerlin.fr/p')).toBe('not-allowed')
    expect(kind('https://127.0.0.1/admin')).toBe('not-allowed')
    expect(kind('https://[::1]/')).toBe('not-allowed')
    expect(kind('https://localhost/')).toBe('not-allowed')
    expect(kind('https://www.ikea.com:8443/')).toBe('not-allowed')
    expect(kind('https://ikea.com.exemple.org/')).toBe('not-allowed')
  })

  it('chaque redirection est revérifiée : adresse locale ou autre site refusés', async () => {
    const t = fixtureTransport(PAGES)
    expect(await fetchPage('https://www.ikea.com/redirige-local', SITES, t)).toMatchObject({ kind: 'not-allowed' })
    expect(await fetchPage('https://www.ikea.com/redirige-ailleurs', SITES, t)).toMatchObject({ kind: 'not-allowed', message: expect.stringContaining('exemple.org') })
  })

  it('un refus du site ou une page anti-robot : « refused », sans nouvel essai', async () => {
    let calls = 0
    const counting: Transport = async (u) => {
      calls++
      return fixtureTransport(PAGES)(u)
    }
    expect(await fetchPage('https://www.ikea.com/refus', SITES, counting)).toMatchObject({ kind: 'refused', message: 'Ce site ne permet pas la lecture automatique. Ouvre la page du produit dans ton navigateur et clique sur le favori « → Mon Plan 3D », ou saisis le produit toi-même.' })
    expect(calls).toBe(1)
    expect(await fetchPage('https://www.ikea.com/captcha', SITES, counting)).toMatchObject({ kind: 'refused' })
  })

  it('boucle de redirections, autre chose qu’une page, site injoignable', async () => {
    const loop: Transport = async () => ({ status: 302, location: '/encore', contentType: '', body: Buffer.alloc(0) })
    expect(await fetchPage('https://www.ikea.com/a', SITES, loop)).toMatchObject({ kind: 'error', message: 'Trop de redirections.' })
    const pdf: Transport = async () => ({ status: 200, location: null, contentType: 'application/pdf', body: Buffer.from('%PDF') })
    expect(await fetchPage('https://www.ikea.com/a', SITES, pdf)).toMatchObject({ kind: 'error' })
    const down: Transport = async () => {
      throw new Error('ECONNREFUSED')
    }
    expect(await fetchPage('https://www.ikea.com/a', SITES, down)).toMatchObject({ kind: 'error', message: expect.stringContaining('injoignable') })
  })

  it('le transport réel refuse une adresse locale au moment de la connexion', async () => {
    await expect(httpsTransport(new URL('https://localhost:9/'))).rejects.toThrow('not-public')
  })
})

describe('API', () => {
  let dir: string
  let app: ReturnType<typeof createApp>
  const json = { host: '127.0.0.1:5174', 'content-type': 'application/json' }
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'plan3d-import-'))
    app = createApp(dir, { pageTransport: fixtureTransport(PAGES) })
  })
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })
  const preview = async (url: string) => (await app.request('/api/products/preview', { method: 'POST', headers: json, body: JSON.stringify({ url }) })).json()

  it('lit une page d’un site de la liste ; refuse un site absent, en gardant le lien', async () => {
    expect(await preview('https://www.ikea.com/fr/fr/p/complete/')).toMatchObject({ ok: true, preview: { price: { value: 59900 } } })
    expect(await preview('https://www.exemple.org/complete')).toMatchObject({ ok: false, kind: 'not-allowed', url: 'https://www.exemple.org/complete' })
  })

  it('la liste des sites se modifie ; elle est nettoyée', async () => {
    expect(await (await app.request('/api/import-sites', { headers: json })).json()).toEqual({ sites: ['ikea.com', 'but.fr', 'leroymerlin.fr', 'conforama.fr'] })
    const r = await app.request('/api/import-sites', { method: 'PUT', headers: json, body: JSON.stringify({ sites: ['https://www.Exemple.org/x', 'localhost', 'ikea.com', 'ikea.com'] }) })
    expect(await r.json()).toEqual({ sites: ['exemple.org', 'ikea.com'] })
    expect(await preview('https://www.exemple.org/complete')).toMatchObject({ ok: true })
    expect(await preview('https://www.but.fr/complete')).toMatchObject({ ok: false, kind: 'not-allowed' })
  })

  const image = async (url: string) => (await app.request('/api/products/image', { method: 'POST', headers: json, body: JSON.stringify({ url }) })).json()

  it('photo : téléchargée depuis un site de la liste, enregistrée et relue localement', async () => {
    const r = await image('https://www.ikea.com/images/canape.png')
    expect(r).toMatchObject({ ok: true })
    const back = await app.request(`/api/images/${r.id}`, { headers: json })
    expect(back.headers.get('content-type')).toBe('image/png')
  })

  it('photo : site absent, adresse locale ou contenu qui n’est pas une image refusés', async () => {
    expect(await image('https://cdn.exemple.org/canape.png')).toMatchObject({ ok: false })
    expect(await image('https://127.0.0.1/canape.png')).toMatchObject({ ok: false })
    expect(await image('https://www.ikea.com/fr/fr/p/complete/')).toMatchObject({ ok: false, message: 'Ce lien ne mène pas à une image.' })
  })

  it('photo : un fichier annoncé comme image mais qui n’en est pas une est refusé', async () => {
    const fake: Transport = async () => ({ status: 200, location: null, contentType: 'image/png', body: Buffer.from('<html>pas une image</html>') })
    const a2 = createApp(dir, { pageTransport: fake })
    const r = await (await a2.request('/api/products/image', { method: 'POST', headers: json, body: JSON.stringify({ url: 'https://www.ikea.com/x.png' }) })).json()
    expect(r.ok).toBe(false)
    expect(r.message).toContain('Photo refusée')
  })

  const parse = async (body: unknown, a = app) => (await a.request('/api/products/parse', { method: 'POST', headers: json, body: JSON.stringify(body) })).json()

  it('page envoyée par le navigateur : lue sans aucune requête vers le site, même hors de la liste', async () => {
    const noNetwork: Transport = async () => {
      throw new Error('aucune requête attendue')
    }
    const a2 = createApp(dir, { pageTransport: noNetwork })
    const html = await readFile(join(PAGES, 'complete.html'), 'utf8')
    const r = await parse({ url: 'https://www.conforama.fr/canape-fictif/p/123', html }, a2)
    expect(r).toEqual({ ok: true, url: 'https://www.conforama.fr/canape-fictif/p/123', preview: await page('complete') })
    // Dimensions dans le texte, comme pour une page lue par lien.
    const text = await parse({ url: 'https://www.but.fr/bureau', html: await readFile(join(PAGES, 'texte-seul.html'), 'utf8') }, a2)
    expect(text.preview.width).toEqual({ value: 1400, source: 'text' })
  })

  it('page envoyée : lien illisible ou non web refusé, avec un message', async () => {
    expect(await parse({ url: 'javascript:alert(1)', html: '<p>x</p>' })).toMatchObject({ ok: false, kind: 'invalid' })
    expect(await parse({ url: 'https://www.ikea.com/x' })).toMatchObject({ ok: false, kind: 'invalid' })
    const r = await app.request('/api/products/parse', { method: 'POST', headers: { ...json, origin: 'https://www.conforama.fr' }, body: '{"url":"https://www.conforama.fr/x","html":""}' })
    expect(r.status).toBe(403)
  })

  it('refusée depuis une page d’un autre site', async () => {
    const r = await app.request('/api/products/preview', { method: 'POST', headers: { ...json, origin: 'https://exemple.com' }, body: '{"url":"https://www.ikea.com/complete"}' })
    expect(r.status).toBe(403)
  })
})
