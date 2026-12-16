/**
 * Import d'un produit depuis le lien d'une page (docs/DONNEES.md, « Import d'un produit ») : règles pures.
 * La lecture de la page elle-même se fait sur le serveur local ; ici, seulement les calculs vérifiables.
 */

export const DEFAULT_IMPORT_SITES = ['ikea.com', 'but.fr', 'leroymerlin.fr', 'conforama.fr']
export const STALE_PRICE_DAYS = 30

/** Provenance d'une valeur lue : on la montre à l'utilisateur, qui vérifie toujours. */
export type Source = 'structured' | 'opengraph' | 'text'
export const SOURCE_LABELS: Record<Source, string> = {
  structured: 'données produit de la page',
  opengraph: 'aperçu de la page (Open Graph)',
  text: 'texte de la page',
}

export type Read<T> = { value: T; source: Source } | null

export type ProductPreview = {
  name: Read<string>
  brand: Read<string>
  /** Centimes ; `null` si aucun prix en euros n'a été trouvé. Jamais 0 par défaut. */
  price: Read<number>
  width: Read<number>
  depth: Read<number>
  height: Read<number>
  /** Vrai quand l'ordre des dimensions n'est pas sûr : l'utilisateur les attribue. */
  dimensionsAmbiguous: boolean
  /** Adresse de l'image principale, affichée comme texte : elle n'est pas téléchargée. */
  imageUrl: Read<string>
}

export type PreviewResult =
  | { ok: true; url: string; preview: ProductPreview }
  | { ok: false; kind: 'invalid' | 'not-allowed' | 'refused' | 'error'; url: string; message: string }

// ——— Sites et adresses ———

/** `www.ikea.com` est accepté pour `ikea.com` ; `ikea.com.example.org` ne l'est pas. */
export function isAllowedHost(host: string, sites: string[]): boolean {
  const h = host.toLowerCase().replace(/\.$/, '')
  return sites.some((s) => {
    const d = s.toLowerCase().trim().replace(/^\.+|\.$/g, '')
    return d !== '' && (h === d || h.endsWith(`.${d}`))
  })
}

/** Nom de domaine simple, sans chemin ni schéma : « ikea.com ». */
export function normalizeSite(input: string): string | null {
  const s = input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/^www\./, '')
  return /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(s) ? s : null
}

function ipv4(s: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s)
  if (!m) return null
  const b = m.slice(1).map(Number)
  return b.every((x) => x <= 255) ? b : null
}

/** Adresse publique d'Internet : ni locale, ni privée, ni réservée. Une adresse illisible n'est pas publique. */
export function isPublicAddress(ip: string): boolean {
  const a = ip.toLowerCase().replace(/^\[|\]$/g, '')
  const v4 = ipv4(a) ?? (a.startsWith('::ffff:') ? ipv4(a.slice(7)) : null)
  if (v4) {
    const [x, y] = v4 as [number, number, number, number]
    if (x === 0 || x === 10 || x === 127) return false
    if (x === 100 && y >= 64 && y <= 127) return false // partagé (CGNAT)
    if (x === 169 && y === 254) return false // lien local, dont 169.254.169.254
    if (x === 172 && y >= 16 && y <= 31) return false
    if (x === 192 && y === 168) return false
    if (x === 192 && y === 0) return false
    if (x === 198 && (y === 18 || y === 19)) return false
    if (x >= 224) return false // multidiffusion, réservé, diffusion
    return true
  }
  if (!a.includes(':')) return false
  if (a === '::' || a === '::1') return false
  if (a.startsWith('::ffff:')) return false // forme hexadécimale d'une adresse IPv4 : refusée par prudence
  const first = parseInt(a.split(':')[0] || '0', 16)
  if (Number.isNaN(first)) return false
  if ((first & 0xfe00) === 0xfc00) return false // fc00::/7, adresses privées
  if ((first & 0xffc0) === 0xfe80) return false // fe80::/10, lien local
  if ((first & 0xff00) === 0xff00) return false // multidiffusion
  if (a.startsWith('64:ff9b:') || a.startsWith('2001:db8:')) return false
  return true
}

// ——— Valeurs lues ———

/**
 * « 1 234,50 € », « 1234.50 », « 499 », « 499,- », « 12,99€ » → centimes. `null` si illisible, négatif ou nul
 * (une page qui affiche 0 € n'a pas de vrai prix).
 */
export function parsePagePrice(input: string | number): number | null {
  if (typeof input === 'number') return Number.isFinite(input) && input > 0 ? Math.round(input * 100) : null
  let t = input.replace(/[\s\u00a0\u202f]/g, '').replace(/€|EUR/gi, '').replace(/,-$/, '')
  if (!/^\d[\d.,]*$/.test(t)) return null
  const lastSep = Math.max(t.lastIndexOf(','), t.lastIndexOf('.'))
  if (lastSep >= 0 && t.length - lastSep - 1 === 3 && /^\d{1,3}([.,]\d{3})+$/.test(t)) t = t.replace(/[.,]/g, '') // séparateur de milliers seul
  else if (lastSep >= 0) t = t.slice(0, lastSep).replace(/[.,]/g, '') + '.' + t.slice(lastSep + 1)
  const v = Number(t)
  return Number.isFinite(v) && v > 0 ? Math.round(v * 100) : null
}

const UNIT: Record<string, number> = { mm: 1, cm: 10, m: 1000 }
const num = (s: string) => Number(s.replace(',', '.'))

/** « 100 cm », « 1,2 m », « 450 mm », « 80 » (cm) → mm, ou `null`. Une valeur QuantitativeValue est aussi acceptée. */
export function parseLengthValue(v: unknown): number | null {
  if (v && typeof v === 'object') {
    const q = v as { value?: unknown; unitCode?: unknown; unitText?: unknown }
    const unit = q.unitCode === 'MMT' ? 'mm' : q.unitCode === 'MTR' ? 'm' : q.unitCode === 'CMT' ? 'cm' : typeof q.unitText === 'string' ? q.unitText : 'cm'
    return parseLengthValue(`${String(q.value ?? '')} ${unit}`)
  }
  if (typeof v === 'number') return v > 0 ? Math.round(v * 10) : null
  if (typeof v !== 'string') return null
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(mm|cm|m)?\s*$/i.exec(v)
  if (!m) return null
  const mm = Math.round(num(m[1]!) * UNIT[(m[2] ?? 'cm').toLowerCase()]!)
  return mm > 0 && mm <= 20000 ? mm : null
}

/** Passages qui décrivent l'emballage : leurs dimensions ne sont jamais celles du meuble. */
const PACKAGE = /(emballage|colis|paquet|carton|dimensions? du colis|dimensions? emball)/gi

/** Retire du texte les passages d'emballage (300 caractères après chaque mention). */
export function withoutPackaging(text: string): string {
  let out = ''
  let i = 0
  for (const m of text.matchAll(PACKAGE)) {
    if (m.index! < i) continue
    out += text.slice(i, m.index)
    i = m.index! + 300
  }
  return out + text.slice(i)
}

const L = String.raw`(\d+(?:[.,]\d+)?)\s*(mm|cm|m)\b`

/**
 * Dimensions lues dans le texte de la page, hors emballage.
 * Étiquetées (« Largeur : 80 cm ») : attribuées. « 80 x 40 x 90 cm » : proposées dans l'ordre L × P × H, mais ambiguës.
 * « Longueur » seule n'est pas attribuée d'office : sur certains sites c'est la largeur, sur d'autres la profondeur.
 */
export function dimensionsFromText(text: string): { width: number | null; depth: number | null; height: number | null; ambiguous: boolean } {
  const t = withoutPackaging(text.replace(/[\u00a0\u202f]/g, ' '))
  const labeled = (label: string) => {
    const m = new RegExp(String.raw`\b${label}\s*(?:\([^)]*\))?\s*:?\s*` + L, 'i').exec(t)
    return m ? Math.round(num(m[1]!) * UNIT[m[2]!.toLowerCase()]!) : null
  }
  let width = labeled('largeur')
  let depth = labeled('profondeur')
  const height = labeled('hauteur')
  const length = labeled('longueur')
  let ambiguous = false
  if (length !== null) {
    if (width === null) width = length
    else if (depth === null) depth = length
    ambiguous = true
  }
  if (width !== null || depth !== null || height !== null) return { width, depth, height, ambiguous }

  const triple = new RegExp(String.raw`(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*(mm|cm|m)\b`, 'i').exec(t)
  if (triple) {
    const k = UNIT[triple[4]!.toLowerCase()]!
    const [a, b, c] = [triple[1]!, triple[2]!, triple[3]!].map((s) => Math.round(num(s) * k))
    return { width: a!, depth: b!, height: c!, ambiguous: true }
  }
  return { width: null, depth: null, height: null, ambiguous: false }
}

// ——— Date du prix ———

/** Prix noté il y a plus de 30 jours : « à vérifier ». Un prix sans date n'est pas signalé (saisi à la main). */
export function isPriceStale(priceDate: string | null, today: string): boolean {
  if (!priceDate) return false
  const days = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${priceDate}T00:00:00Z`)) / 86_400_000
  return days > STALE_PRICE_DAYS
}
