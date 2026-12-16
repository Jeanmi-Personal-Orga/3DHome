/**
 * Import d'une liste de produits préparée par l'utilisateur (fichier CSV d'un tableur).
 * Rien n'est lu sur Internet : les données viennent du fichier. Voir docs/DONNEES.md.
 */
import { CATALOG } from './catalog'
import { parseLength, parseMoney, type LengthUnit } from './format'
import { nextId } from './ids'
import type { Product, Project } from './schema'
import type { Result } from './walls'

export const MAX_CSV_ROWS = 1000
const DEFAULT_COLOR = '#c8c2b8'

/** Fiche lue dans le fichier, sans identifiant : il est attribué à l'ajout. */
export type ProductDraft = Omit<Product, 'id'>

export type CsvRow =
  | { line: number; status: 'ok'; product: ProductDraft }
  | { line: number; status: 'duplicate'; product: ProductDraft }
  | { line: number; status: 'error'; reason: string }

export type CsvImport = { ok: true; rows: CsvRow[] } | { ok: false; reason: string }

// ——— Lecture du format CSV ———

/** Sépare le texte en lignes de champs. Chaque ligne garde le numéro de ligne du fichier où elle commence. */
export function parseCsv(text: string, sep: string): { line: number; cells: string[] }[] {
  const out: { line: number; cells: string[] }[] = []
  let cells: string[] = []
  let cell = ''
  let quoted = false
  let line = 1
  let start = 1
  const endRow = () => {
    cells.push(cell)
    if (cells.some((c) => c.trim() !== '')) out.push({ line: start, cells })
    cells = []
    cell = ''
  }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else {
        if (ch === '\n') line++
        cell += ch
      }
    } else if (ch === '"' && cell.trim() === '') {
      cell = ''
      quoted = true
    } else if (ch === sep) {
      cells.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      endRow()
      line++
      start = line
    } else cell += ch
  }
  if (cell !== '' || cells.length > 0) endRow()
  return out
}

/** Point-virgule (Excel en français) ou virgule : celui qui revient le plus, hors guillemets, sur la ligne d'en-tête. */
export function detectSeparator(text: string): string {
  let semi = 0
  let comma = 0
  let quoted = false
  for (const ch of text) {
    if (ch === '"') quoted = !quoted
    else if (!quoted && (ch === '\n' || ch === '\r')) break
    else if (!quoted && ch === ';') semi++
    else if (!quoted && ch === ',') comma++
  }
  return comma > semi ? ',' : ';'
}

// ——— En-têtes ———

export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()

type Field = 'name' | 'width' | 'depth' | 'height' | 'price' | 'priceDate' | 'type' | 'url' | 'brand' | 'color'

const HEADERS: Record<string, Field> = {
  nom: 'name',
  largeur: 'width',
  profondeur: 'depth',
  hauteur: 'height',
  prix: 'price',
  'date du prix': 'priceDate',
  type: 'type',
  lien: 'url',
  marque: 'brand',
  couleur: 'color',
}
const REQUIRED: [Field, string][] = [
  ['name', 'Nom'],
  ['width', 'Largeur'],
  ['depth', 'Profondeur'],
  ['height', 'Hauteur'],
]

/** « Largeur (m) » → champ `width` en mètres ; « Prix (€) » → `price`. */
function readHeader(h: string): { field: Field; unit: 'mm' | 'cm' | 'm' | null } | null {
  const m = /^(.*?)\s*(?:\(([^)]*)\))?$/.exec(fold(h))!
  const field = HEADERS[m[1]!.replace(/\s+/g, ' ')]
  if (!field) return null
  const u = m[2]?.trim()
  return { field, unit: u === 'mm' || u === 'cm' || u === 'm' ? u : null }
}

// ——— Valeurs ———

/** 80 → 800 mm (cm par défaut), « 0,8 m » → 800 mm. Le suffixe de la valeur l'emporte sur l'unité de l'en-tête. */
function readLength(v: string, unit: 'mm' | 'cm' | 'm'): number | null {
  if (unit === 'mm') {
    // parseLength ne connaît que cm et m comme unité par défaut.
    const plain = /^\s*\d+(?:[.,]\d*)?\s*$/.test(v)
    if (plain) {
      const mm = Math.round(Number(v.trim().replace(',', '.')))
      return mm > 0 ? mm : null
    }
    return parseLength(v, 'cm')
  }
  return parseLength(v, unit as LengthUnit)
}

/** JJ/MM/AAAA ou AAAA-MM-JJ → AAAA-MM-JJ, si la date existe. */
export function readDate(v: string): string | null {
  const fr = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v)
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v)
  const [y, m, d] = fr ? [+fr[3]!, +fr[2]!, +fr[1]!] : iso ? [+iso[1]!, +iso[2]!, +iso[3]!] : [0, 0, 0]
  if (!y) return null
  const date = new Date(Date.UTC(y, m - 1, d))
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null
  return date.toISOString().slice(0, 10)
}

function readType(v: string): { category: string; color: string } | null {
  const f = fold(v)
  const c = CATALOG.find((x) => fold(x.name) === f || x.key === f || x.category === f)
  return c ? { category: c.category, color: c.color } : null
}

const same = (a: ProductDraft, b: ProductDraft) =>
  a.name === b.name && a.width === b.width && a.depth === b.depth && a.height === b.height && a.url === b.url

// ——— Import ———

/**
 * Lit le fichier et vérifie chaque ligne séparément. `today` (AAAA-MM-JJ) date les prix sans date
 * et refuse les dates futures. Ne modifie pas le projet : voir `addProducts`.
 */
export function readProductCsv(text: string, p: Project, today: string): CsvImport {
  const body = text.replace(/^\uFEFF/, '')
  if (body.trim() === '') return { ok: false, reason: 'Le fichier est vide.' }
  const [head, ...rows] = parseCsv(body, detectSeparator(body))
  if (!head) return { ok: false, reason: 'Le fichier est vide.' }

  const columns = head.cells.map(readHeader)
  const missing = REQUIRED.filter(([f]) => !columns.some((c) => c?.field === f)).map(([, label]) => label)
  if (missing.length)
    return {
      ok: false,
      reason: `Colonne${missing.length > 1 ? 's' : ''} manquante${missing.length > 1 ? 's' : ''} : ${missing.join(', ')}. Télécharge le modèle pour voir les en-têtes attendus.`,
    }
  if (rows.length === 0) return { ok: false, reason: 'Le fichier ne contient aucun produit sous la ligne d’en-tête.' }
  if (rows.length > MAX_CSV_ROWS) return { ok: false, reason: `Le fichier contient ${rows.length} produits : ${MAX_CSV_ROWS} au plus par import.` }

  const seen: ProductDraft[] = []
  const result: CsvRow[] = rows.map(({ line, cells }) => {
    const get = (f: Field) => {
      const i = columns.findIndex((c) => c?.field === f)
      return i < 0 ? '' : (cells[i] ?? '').trim()
    }
    const unitOf = (f: Field) => columns.find((c) => c?.field === f)?.unit ?? 'cm'
    const fail = (reason: string): CsvRow => ({ line, status: 'error', reason })

    const name = get('name')
    if (!name) return fail('nom manquant')
    if (name.length > 200) return fail('nom trop long (200 caractères au plus)')

    const dims = {} as Record<'width' | 'depth' | 'height', number>
    for (const [f, label] of [
      ['width', 'largeur'],
      ['depth', 'profondeur'],
      ['height', 'hauteur'],
    ] as const) {
      const raw = get(f)
      if (!raw) return fail(`${label} manquante`)
      const mm = readLength(raw, unitOf(f))
      if (mm === null) return fail(`${label} illisible : « ${raw} »`)
      dims[f] = mm
    }

    // Prix vide = inconnu (null), jamais 0.
    const rawPrice = get('price')
    const price = parseMoney(rawPrice)
    if (price === undefined) return fail(`prix illisible : « ${rawPrice} »`)

    let priceDate: string | null = null
    const rawDate = get('priceDate')
    if (rawDate) {
      const d = readDate(rawDate)
      if (!d) return fail(`date du prix illisible : « ${rawDate} » (JJ/MM/AAAA attendu)`)
      if (d > today) return fail(`date du prix dans le futur : « ${rawDate} »`)
      priceDate = d
    }
    if (price === null) priceDate = null
    else if (priceDate === null) priceDate = today

    const rawType = get('type')
    const type = rawType ? readType(rawType) : null
    if (rawType && !type) return fail(`type inconnu : « ${rawType} » (laisse vide pour un bloc simple)`)

    const rawUrl = get('url')
    let url: string | null = null
    if (rawUrl) {
      try {
        const u = new URL(rawUrl)
        if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error()
        url = u.href
      } catch {
        return fail(`lien illisible : « ${rawUrl} »`)
      }
    }

    const rawColor = get('color')
    if (rawColor && !/^#[0-9a-f]{6}$/i.test(rawColor)) return fail(`couleur illisible : « ${rawColor} » (#rrggbb attendu)`)

    const product: ProductDraft = {
      name,
      category: type?.category ?? 'other',
      ...dims,
      price,
      priceDate,
      url,
      imageId: null,
      brand: get('brand') || null,
      color: rawColor ? rawColor.toLowerCase() : (type?.color ?? DEFAULT_COLOR),
      modelId: null,
    }
    if (p.products.some((x) => same(x, product)) || seen.some((x) => same(x, product))) return { line, status: 'duplicate', product }
    seen.push(product)
    return { line, status: 'ok', product }
  })
  return { ok: true, rows: result }
}

/** Ajoute les fiches validées à « Mes produits », en une seule opération (un seul Ctrl+Z). */
export function addProducts(p: Project, drafts: ProductDraft[]): Result<{ productIds: string[] }> {
  if (drafts.length === 0) return { ok: false, reason: 'Aucun produit à ajouter.' }
  const products = [...p.products]
  const productIds: string[] = []
  for (const d of drafts) {
    const product: Product = { ...d, id: nextId('p', products) }
    products.push(product)
    productIds.push(product.id)
  }
  return { ok: true, project: { ...p, products }, value: { productIds } }
}

/** Modèle à remplir dans un tableur : mêmes conventions que l'export du budget (UTF-8 avec BOM, « ; », CRLF). */
export function productCsvTemplate(): string {
  const rows = [
    ['Nom', 'Largeur (cm)', 'Profondeur (cm)', 'Hauteur (cm)', 'Prix (€)', 'Date du prix', 'Type', 'Lien', 'Marque', 'Couleur'],
    ['Exemple : canapé 3 places (à remplacer)', '210', '95', '85', '', '', 'Canapé', '', '', ''],
  ]
  return '\uFEFF' + rows.map((r) => r.join(';')).join('\r\n') + '\r\n'
}
