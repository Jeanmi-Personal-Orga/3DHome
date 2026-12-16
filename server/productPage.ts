/**
 * Lecture d'une page produit déjà téléchargée (docs/DONNEES.md, « Import d'un produit ») :
 * données structurées `application/ld+json` de type Product, puis Open Graph, puis dimensions dans le texte.
 * Chaque valeur garde sa provenance ; rien n'est deviné. Le JavaScript de la page n'est jamais exécuté.
 */
import { load } from 'cheerio'
import { dimensionsFromText, parseLengthValue, parsePagePrice, type ProductPreview, type Read, type Source } from '../src/core/productImport'

type Json = Record<string, unknown>

const read = <T>(value: T | null | undefined, source: Source): Read<T> => (value === null || value === undefined || value === '' ? null : { value, source })
const text = (v: unknown): string | null => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() || null : null)
const isType = (o: Json, t: string) => (Array.isArray(o['@type']) ? (o['@type'] as unknown[]).includes(t) : o['@type'] === t)

/** Tous les objets d'un bloc JSON-LD : tableaux, `@graph`, objets imbriqués au premier niveau. */
function nodes(data: unknown): Json[] {
  if (Array.isArray(data)) return data.flatMap(nodes)
  if (!data || typeof data !== 'object') return []
  const o = data as Json
  return [o, ...(Array.isArray(o['@graph']) ? nodes(o['@graph']) : [])]
}

/**
 * Prix d'une offre en euros. On garde le prix public (`price`, `lowPrice` d'une AggregateOffer) ;
 * `priceSpecification` peut décrire un prix réservé aux membres d'un programme de fidélité : ignoré.
 */
function offerPrice(offers: unknown): number | null {
  for (const o of nodes(offers)) {
    const currency = o.priceCurrency
    if (currency !== undefined && currency !== 'EUR') continue
    const v = o.price ?? o.lowPrice
    const cents = typeof v === 'string' || typeof v === 'number' ? parsePagePrice(v) : null
    if (cents !== null) return cents
  }
  return null
}

function brandName(b: unknown): string | null {
  if (typeof b === 'string') return text(b)
  if (b && typeof b === 'object') return text((b as Json).name)
  return null
}

function imageUrl(img: unknown, base: string): string | null {
  const first = Array.isArray(img) ? img[0] : img
  const raw = typeof first === 'string' ? first : first && typeof first === 'object' ? ((first as Json).contentUrl ?? (first as Json).url) : null
  if (typeof raw !== 'string') return null
  try {
    const u = new URL(raw, base)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null
  } catch {
    return null
  }
}

export function extractProduct(html: string, pageUrl: string): ProductPreview {
  const $ = load(html)
  const preview: ProductPreview = { name: null, brand: null, price: null, width: null, depth: null, height: null, dimensionsAmbiguous: false, imageUrl: null }

  // 1. Données structurées.
  const products: Json[] = []
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      products.push(...nodes(JSON.parse($(el).text())).filter((o) => isType(o, 'Product') || isType(o, 'ProductGroup')))
    } catch {
      // Bloc illisible : ignoré, on passe aux sources suivantes.
    }
  })
  const p = products[0]
  if (p) {
    preview.name = read(text(p.name), 'structured')
    preview.brand = read(brandName(p.brand), 'structured')
    preview.price = read(offerPrice(p.offers), 'structured')
    preview.width = read(parseLengthValue(p.width), 'structured')
    preview.depth = read(parseLengthValue(p.depth), 'structured')
    preview.height = read(parseLengthValue(p.height), 'structured')
    preview.imageUrl = read(imageUrl(p.image, pageUrl), 'structured')
  }

  // 2. Open Graph.
  const meta = (prop: string) => text($(`meta[property="${prop}"]`).attr('content')) ?? text($(`meta[name="${prop}"]`).attr('content'))
  preview.name ??= read(meta('og:title'), 'opengraph')
  preview.imageUrl ??= read(imageUrl(meta('og:image'), pageUrl), 'opengraph')
  if (!preview.price) {
    const amount = meta('product:price:amount') ?? meta('og:price:amount')
    const currency = meta('product:price:currency') ?? meta('og:price:currency')
    if (amount && (!currency || currency === 'EUR')) preview.price = read(parsePagePrice(amount), 'opengraph')
  }
  preview.brand ??= read(meta('product:brand') ?? meta('og:brand'), 'opengraph')

  // 3. Dimensions dans le texte, si les données structurées n'en donnent aucune.
  if (!preview.width && !preview.depth && !preview.height) {
    $('script, style, noscript, template').remove()
    // Un espace après chaque élément : « 120 cm</p><p>Profondeur » ne doit pas devenir « 120 cmProfondeur ».
    $('body *').after(' ')
    const d = dimensionsFromText($('body').text().replace(/\s+/g, ' '))
    preview.width = read(d.width, 'text')
    preview.depth = read(d.depth, 'text')
    preview.height = read(d.height, 'text')
    preview.dimensionsAmbiguous = d.ambiguous
  } else if (preview.width && preview.depth) {
    // Selon les sites, « largeur » et « profondeur » ne désignent pas le même côté : l'utilisateur vérifie.
    preview.dimensionsAmbiguous = preview.width.value < preview.depth.value
  }
  return preview
}
