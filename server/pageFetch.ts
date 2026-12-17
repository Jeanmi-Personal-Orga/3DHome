/**
 * Téléchargement d'UNE page produit demandée par l'utilisateur (CLAUDE.md, règles 7 et 8 ; docs/DONNEES.md).
 * - https seulement, site présent dans la liste, adresse publique ; revérifié à chaque redirection (5 au plus) ;
 * - l'adresse IP est vérifiée au moment même de la connexion (pas de changement de DNS entre contrôle et connexion) ;
 * - 10 s et 5 Mo au plus, sans exécuter de JavaScript ;
 * - un refus (403, 429, CAPTCHA, page vide…) est rendu tel quel : jamais contourné, jamais réessayé.
 */
import { lookup as dnsLookup, type LookupAddress } from 'node:dns'
import { request } from 'node:https'
import { isAllowedHost, isPublicAddress } from '../src/core/productImport'

export const FETCH_TIMEOUT_MS = 10_000
export const MAX_PAGE_BYTES = 5 * 1024 * 1024
export const MAX_REDIRECTS = 5
/** Identification honnête : l'application ne se fait pas passer pour un navigateur. */
/** En-tête HTTP : caractères ASCII seulement. */
export const USER_AGENT = 'MonPlan3D/1.0 (application personnelle; lecture d une page produit a la demande)'

export type Response = { status: number; location: string | null; contentType: string; body: Buffer }
/** Une requête GET vers une adresse déjà contrôlée. Le transport réel vérifie aussi l'IP à la connexion. */
export type Transport = (url: URL, want?: 'page' | 'image') => Promise<Response>

export type PageResult =
  | { kind: 'ok'; html: string; url: string }
  | { kind: 'invalid' | 'not-allowed' | 'refused' | 'error'; message: string }

const REFUSED = 'Ce site ne permet pas la lecture automatique. Ouvre la page du produit dans ton navigateur et clique sur le favori « → Mon Plan 3D », ou saisis le produit toi-même.'

/** Contrôle d'une adresse avant toute connexion. */
export function checkUrl(raw: string, sites: string[]): { ok: true; url: URL } | { ok: false; kind: 'invalid' | 'not-allowed'; message: string } {
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    return { ok: false, kind: 'invalid', message: 'Ce lien n’est pas une adresse web valide.' }
  }
  if (url.protocol !== 'https:') return { ok: false, kind: 'invalid', message: 'Seuls les liens en https:// sont lus.' }
  if (url.username || url.password) return { ok: false, kind: 'invalid', message: 'Un lien avec identifiant ou mot de passe n’est pas lu.' }
  if (url.port && url.port !== '443') return { ok: false, kind: 'not-allowed', message: 'Ce lien utilise un port inhabituel : il n’est pas lu.' }
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (/^[\d.]+$/.test(host) || host.includes(':'))
    return { ok: false, kind: 'not-allowed', message: 'Une adresse IP n’est pas lue : seuls les sites de la liste le sont.' }
  if (!isAllowedHost(host, sites))
    return { ok: false, kind: 'not-allowed', message: `« ${host} » n’est pas dans la liste des sites lus. Tu peux saisir le produit toi-même, ou ajouter ce site à la liste.` }
  url.hash = ''
  return { ok: true, url }
}

/** Indices d'une page de contrôle anti-robot : on s'arrête là. */
export function looksLikeChallenge(html: string): boolean {
  return /captcha|cf-chl-|challenge-platform|datadome|px-captcha|access denied|accès refusé|are you a robot|êtes-vous un robot/i.test(html.slice(0, 200_000))
}

type Followed = { kind: 'ok'; res: Response; url: URL } | { kind: 'invalid' | 'not-allowed' | 'refused' | 'error'; message: string }

/** Une requête, et ses redirections : chacune contrôlée comme le lien de départ. Jamais réessayée. */
async function follow(raw: string, sites: string[], transport: Transport, want: 'page' | 'image'): Promise<Followed> {
  let check = checkUrl(raw, sites)
  if (!check.ok) return { kind: check.kind, message: check.message }
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let res: Response
    try {
      res = await transport(check.url, want)
    } catch (e) {
      const msg = (e as Error).message
      if (msg === 'not-public') return { kind: 'not-allowed', message: 'Ce site renvoie vers une adresse locale ou privée : il n’est pas lu.' }
      if (msg === 'too-large') return { kind: 'error', message: 'Le fichier dépasse la taille permise : il n’est pas lu.' }
      if (msg === 'timeout') return { kind: 'error', message: 'Le site n’a pas répondu en 10 secondes.' }
      return { kind: 'error', message: 'Le site est injoignable. Vérifie ta connexion à Internet.' }
    }
    if (res.status >= 300 && res.status < 400 && res.location) {
      let next: string
      try {
        next = new URL(res.location, check.url).href
      } catch {
        return { kind: 'error', message: 'Le site renvoie vers une adresse illisible.' }
      }
      check = checkUrl(next, sites)
      if (!check.ok) return { kind: check.kind === 'invalid' ? 'not-allowed' : check.kind, message: `Le site renvoie ailleurs : ${check.message}` }
      continue
    }
    if (res.status === 401 || res.status === 403 || res.status === 429 || res.status === 503) return { kind: 'refused', message: REFUSED }
    if (res.status !== 200) return { kind: 'error', message: `Le site a répondu par une erreur (${res.status}).` }
    return { kind: 'ok', res, url: check.url }
  }
  return { kind: 'error', message: 'Trop de redirections.' }
}

export async function fetchPage(raw: string, sites: string[], transport: Transport = httpsTransport): Promise<PageResult> {
  const f = await follow(raw, sites, transport, 'page')
  if (f.kind !== 'ok') return f
  if (!/text\/html|application\/xhtml\+xml/i.test(f.res.contentType)) return { kind: 'error', message: 'Ce lien ne mène pas à une page web.' }
  const html = f.res.body.toString('utf8')
  if (html.trim() === '' || looksLikeChallenge(html)) return { kind: 'refused', message: REFUSED }
  return { kind: 'ok', html, url: f.url.href }
}

export const MAX_PRODUCT_IMAGE_BYTES = 10 * 1024 * 1024

/**
 * Photo d'un produit, téléchargée seulement après validation par l'utilisateur : mêmes contrôles que la page
 * (https, site de la liste, adresse publique, redirections revérifiées), 10 Mo au plus.
 */
export async function fetchImage(raw: string, sites: string[], transport: Transport = httpsTransport): Promise<{ kind: 'ok'; bytes: Buffer } | { kind: 'invalid' | 'not-allowed' | 'refused' | 'error'; message: string }> {
  const f = await follow(raw, sites, transport, 'image')
  if (f.kind !== 'ok') return f
  if (!/^image\//i.test(f.res.contentType)) return { kind: 'error', message: 'Ce lien ne mène pas à une image.' }
  return { kind: 'ok', bytes: f.res.body }
}

/** Résolution DNS qui refuse toute adresse non publique, appelée par la connexion elle-même. */
function publicLookup(hostname: string, options: object, callback: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void) {
  dnsLookup(hostname, { all: true }, (err, addresses) => {
    if (err) return callback(err, '', 4)
    const list = addresses as LookupAddress[]
    if (list.length === 0 || !list.every((a) => isPublicAddress(a.address))) return callback(Object.assign(new Error('not-public'), { code: 'ENOTPUBLIC' }), '', 4)
    const wantsAll = (options as { all?: boolean }).all
    if (wantsAll) callback(null, list)
    else callback(null, list[0]!.address, list[0]!.family)
  })
}

/** Transport réel : une requête GET https, sans cookies, réponse non compressée, coupée à 5 Mo et 10 s. */
export const httpsTransport: Transport = (url, want = 'page') =>
  new Promise((resolve, reject) => {
    const max = want === 'image' ? MAX_PRODUCT_IMAGE_BYTES : MAX_PAGE_BYTES
    const req = request(
      url,
      {
        method: 'GET',
        lookup: publicLookup as never,
        headers: {
          'user-agent': USER_AGENT,
          accept: want === 'image' ? 'image/webp,image/jpeg,image/png' : 'text/html,application/xhtml+xml',
          'accept-language': 'fr-FR,fr;q=0.9',
          'accept-encoding': 'identity',
        },
        timeout: FETCH_TIMEOUT_MS,
      },
      (res) => {
        const status = res.statusCode ?? 0
        const location = typeof res.headers.location === 'string' ? res.headers.location : null
        const contentType = String(res.headers['content-type'] ?? '')
        if (status >= 300 && status < 400) {
          res.resume()
          return resolve({ status, location, contentType, body: Buffer.alloc(0) })
        }
        const declared = Number(res.headers['content-length'] ?? 0)
        if (declared > max) {
          req.destroy()
          return reject(new Error('too-large'))
        }
        const chunks: Buffer[] = []
        let size = 0
        res.on('data', (c: Buffer) => {
          size += c.length
          if (size > max) {
            req.destroy(new Error('too-large'))
            return
          }
          chunks.push(c)
        })
        res.on('end', () => resolve({ status, location, contentType, body: Buffer.concat(chunks) }))
        res.on('error', reject)
      },
    )
    const deadline = setTimeout(() => req.destroy(new Error('timeout')), FETCH_TIMEOUT_MS)
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.on('error', (e) => {
      clearTimeout(deadline)
      reject(e)
    })
    req.on('close', () => clearTimeout(deadline))
    req.end()
  })

/**
 * Transport des tests de parcours : sert les pages fictives de `fixtures/pages/` sans aucune sortie réseau.
 * `https://<site autorisé>/<nom>` → `fixtures/pages/<nom>.html` ; « refus » → 403 ; « redirige-local » → 302 vers 127.0.0.1.
 */
export function fixtureTransport(dir: string): Transport {
  const html = (status: number, body = '') => ({ status, location: null, contentType: 'text/html', body: Buffer.from(body) })
  const redirect = (status: number, location: string) => ({ status, location, contentType: '', body: Buffer.alloc(0) })
  return async (url) => {
    const { readFile } = await import('node:fs/promises')
    const { join } = await import('node:path')
    const file = url.pathname.replace(/^\/+|\/+$/g, '').split('/').pop() ?? ''
    if (file === 'refus') return html(403, '<h1>Accès refusé</h1>')
    if (file === 'captcha') return html(200, '<div id="px-captcha">Êtes-vous un robot ?</div>')
    if (file === 'redirige-local') return redirect(302, 'https://127.0.0.1/admin')
    if (file === 'redirige-ailleurs') return redirect(301, 'https://exemple.org/produit')
    const image = /^([a-z0-9-]+)\.(png|jpe?g|webp)$/.exec(file)
    if (image) {
      try {
        const type = image[2] === 'png' ? 'image/png' : image[2] === 'webp' ? 'image/webp' : 'image/jpeg'
        return { status: 200, location: null, contentType: type, body: await readFile(join(dir, file)) }
      } catch {
        return html(404)
      }
    }
    if (!/^[a-z0-9-]+$/.test(file)) return html(404)
    try {
      return { status: 200, location: null, contentType: 'text/html; charset=utf-8', body: await readFile(join(dir, `${file}.html`)) }
    } catch {
      return html(404)
    }
  }
}
