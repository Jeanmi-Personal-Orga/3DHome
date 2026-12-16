/**
 * Meubles posés (docs/SPEC.md § 4). Un objet (`Item`) renvoie à une fiche (`Product`) partagée.
 * Modifier les dimensions d'un seul objet crée une copie de sa fiche (docs/DONNEES.md).
 */
import { CATALOG, catalogEntry, catalogItem, FLOOR_COVERINGS, SETS, type CatalogEntry } from './catalog'
import { add, dot, leftNormal, normalize, scale, sub, type Vec } from './geometry'
import { nextId } from './ids'
import { computeOutlines } from './outline'
import { wallsOfView } from './rooms'
import type { Item, Product, Project } from './schema'
import { openingRange, wallLength, type Result } from './walls'

const fail = (reason: string): { ok: false; reason: string } => ({ ok: false, reason })
const ok = <T>(project: Project, value: T): Result<T> => ({ ok: true, project, value })

/** Angle ramené entre 0 et 360. */
export const normAngle = (deg: number) => ((Math.round(deg * 1000) / 1000) % 360 + 360) % 360

/** Rotation du plan (y vers le bas : sens horaire à l'écran) appliquée à un vecteur local. */
export function rotate(v: Vec, deg: number): Vec {
  const r = (deg * Math.PI) / 180
  const c = Math.cos(r)
  const s = Math.sin(r)
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c }
}

/**
 * Emprise au sol d'un objet : rectangle `width` × `depth` centré, tourné de `rotation`.
 * En repère local, x suit la largeur et y la profondeur ; le dos de l'objet est du côté y négatif.
 */
export function footprint(center: Vec, width: number, depth: number, rotation: number): Vec[] {
  return [
    { x: -width / 2, y: -depth / 2 },
    { x: width / 2, y: -depth / 2 },
    { x: width / 2, y: depth / 2 },
    { x: -width / 2, y: depth / 2 },
  ].map((v) => add(center, rotate(v, rotation)))
}

export function itemFootprint(p: Project, item: Item): Vec[] {
  const pr = productOf(p, item)
  return footprint(item, pr.width, pr.depth, item.rotation)
}

export function productOf(p: Project, item: Item): Product {
  const pr = p.products.find((x) => x.id === item.productId)
  if (!pr) throw new Error(`Produit inconnu : ${item.productId}`)
  return pr
}

// ——— Accrochage le long des murs ———

export type ItemSnap = { center: Vec; rotation: number | null; wallId: string | null }

/** Rotation qui met le dos d'un objet contre un mur dont `n` est la normale tournée vers la pièce. */
export const rotationFacing = (n: Vec) => normAngle((Math.atan2(-n.x, n.y) * 180) / Math.PI)

/**
 * Accroche un objet contre la face de mur la plus proche du point visé : dos contre la face, même pour un mur en biais.
 * Sans mur assez proche (ou accrochage désactivé), l'objet reste au point visé et garde sa rotation.
 */
export function snapItem(p: Project, pt: Vec, size: { width: number; depth: number }, options: { tolerance: number; disabled?: boolean }): ItemSnap {
  const free: ItemSnap = { center: pt, rotation: null, wallId: null }
  if (options.disabled) return free
  const nodes = new Map(p.nodes.map((n) => [n.id, n]))
  let best: { score: number; snap: ItemSnap } | null = null
  for (const w of wallsOfView(p, 'project')) {
    const a = nodes.get(w.a)!
    const b = nodes.get(w.b)!
    const len = wallLength(p, w)
    if (len < 1) continue
    const u = normalize(sub(b, a))
    const t = dot(sub(pt, a), u)
    if (t < 0 || t > len) continue
    const across = dot(sub(pt, a), leftNormal(u))
    const n = across >= 0 ? leftNormal(u) : scale(leftNormal(u), -1)
    const half = w.thickness / 2
    // Distance entre le dos de l'objet (centré sur le point visé) et la face du mur.
    const gap = Math.abs(across) - half - size.depth / 2
    if (gap > options.tolerance || Math.abs(across) < half) continue
    // Le long du mur, l'objet reste dans la partie libre de la face quand il y tient.
    const r = openingRange(p, w)
    const along = r.end - r.start >= size.width ? Math.min(Math.max(t, r.start + size.width / 2), r.end - size.width / 2) : t
    const center = add(add(a, scale(u, along)), scale(n, half + size.depth / 2))
    const score = Math.abs(gap)
    if (!best || score < best.score) best = { score, snap: { center, rotation: rotationFacing(n), wallId: w.id } }
  }
  if (!best) return free
  return { ...best.snap, center: { x: Math.round(best.snap.center.x), y: Math.round(best.snap.center.y) } }
}

// ——— Poser ———

/** Fiche identique à l'entrée du catalogue, sans prix, lien ni marque : elle se recrée à l'identique. */
const isCatalogCopy = (x: Product, c: CatalogEntry) =>
  x.category === c.category && x.name === c.name && x.url === null && x.brand === null && x.imageId === null && x.modelId === null && x.width === c.width && x.depth === c.depth && x.height === c.height && x.price === null

/** Fiche générique d'une entrée du catalogue, réutilisée si elle existe déjà telle quelle dans le projet. */
function genericProduct(p: Project, c: CatalogEntry): { project: Project; product: Product } {
  const same = p.products.find((x) => isCatalogCopy(x, c))
  if (same) return { project: p, product: same }
  const product: Product = {
    id: nextId('p', p.products),
    name: c.name,
    category: c.category,
    width: c.width,
    depth: c.depth,
    height: c.height,
    price: null, // jamais de prix inventé
    priceDate: null,
    url: null,
    imageId: null,
    brand: null,
    color: c.color,
    modelId: null,
  }
  return { project: { ...p, products: [...p.products, product] }, product }
}

function newItem(p: Project, productId: string, at: Vec, rotation: number, elevation: number): { project: Project; item: Item } {
  const item: Item = { id: nextId('i', p.items), productId, x: Math.round(at.x), y: Math.round(at.y), elevation, rotation: normAngle(rotation), owned: false }
  return { project: { ...p, items: [...p.items, item] }, item }
}

/** Pose un objet du catalogue (par sa clé), accroché au mur le plus proche si on vise près d'un mur. */
export function placeCatalogItem(p: Project, key: string, at: Vec, opts: { tolerance: number; disabled?: boolean; rotation?: number }): Result<{ itemId: string }> {
  const c = catalogItem(key)
  if (!c) return fail('Objet inconnu.')
  const snap = snapItem(p, at, c, opts)
  const g = genericProduct(p, c)
  const r = newItem(g.project, g.product.id, snap.center, snap.rotation ?? opts.rotation ?? 0, c.elevation)
  return ok(r.project, { itemId: r.item.id })
}

/** Pose un nouvel objet d'une fiche du projet (« Mes produits »). */
export function placeProduct(p: Project, productId: string, at: Vec, opts: { tolerance: number; disabled?: boolean; rotation?: number }): Result<{ itemId: string }> {
  const pr = p.products.find((x) => x.id === productId)
  if (!pr) return fail('Produit introuvable.')
  const snap = snapItem(p, at, pr, opts)
  const r = newItem(p, pr.id, snap.center, snap.rotation ?? opts.rotation ?? 0, catalogEntry(pr.category)?.elevation ?? 0)
  return ok(r.project, { itemId: r.item.id })
}

/**
 * Pose un ensemble en une fois. Près d'un mur, l'ensemble se met dos au mur, dans son axe ; sinon il est centré
 * sur le point visé. Les objets posés sont ensuite indépendants.
 */
export function placeSet(p: Project, key: string, at: Vec, opts: { tolerance: number; disabled?: boolean }): Result<{ itemIds: string[] }> {
  const set = SETS.find((s) => s.key === key)
  if (!set) return fail('Ensemble inconnu.')
  const depth = Math.max(...set.elements.map((el) => el.y + catalogEntry(el.category)!.depth / 2))
  // On accroche le dos de l'ensemble comme celui d'un objet de profondeur nulle : le point visé glisse sur la face.
  const snap = snapItem(p, at, { width: 0, depth: 0 }, { ...opts, tolerance: opts.tolerance + depth / 2 })
  const r0 = snap.rotation ?? 0
  const origin = snap.rotation === null ? sub(at, rotate({ x: 0, y: depth / 2 }, 0)) : snap.center
  let proj = p
  const ids: string[] = []
  for (const el of set.elements) {
    const c = catalogEntry(el.category)!
    const g = genericProduct(proj, c)
    const pos = add(origin, rotate({ x: el.x, y: el.y }, r0))
    const r = newItem(g.project, g.product.id, pos, r0 + el.rotation, el.elevation ?? c.elevation)
    proj = r.project
    ids.push(r.item.id)
  }
  return ok(proj, { itemIds: ids })
}

// ——— Modifier ———

function withItem(p: Project, itemId: string, f: (i: Item) => Item | string): Result<null> {
  const i = p.items.find((x) => x.id === itemId)
  if (!i) return fail('Objet introuvable.')
  const next = f(i)
  if (typeof next === 'string') return fail(next)
  return ok({ ...p, items: p.items.map((x) => (x.id === itemId ? next : x)) }, null)
}

/** Déplace un objet ; près d'un mur il s'y accroche (dos au mur). */
export function moveItem(p: Project, itemId: string, to: Vec, opts: { tolerance: number; disabled?: boolean }): Result<null> {
  const i = p.items.find((x) => x.id === itemId)
  if (!i) return fail('Objet introuvable.')
  const snap = snapItem(p, to, productOf(p, i), opts)
  return withItem(p, itemId, (x) => ({ ...x, x: snap.center.x, y: snap.center.y, rotation: snap.rotation ?? x.rotation }))
}

export function rotateItem(p: Project, itemId: string, by: number): Result<null> {
  return withItem(p, itemId, (x) => ({ ...x, rotation: normAngle(x.rotation + by) }))
}

export type ItemPatch = Partial<Pick<Item, 'x' | 'y' | 'rotation' | 'elevation' | 'owned'>>

export function updateItem(p: Project, itemId: string, patch: ItemPatch): Result<null> {
  return withItem(p, itemId, (x) => {
    const next = { ...x, ...patch, rotation: normAngle(patch.rotation ?? x.rotation) }
    if (!Number.isInteger(next.x) || !Number.isInteger(next.y)) return 'Position invalide.'
    if (!(Number.isInteger(next.elevation) && next.elevation >= 0)) return 'La hauteur de pose doit être positive ou nulle.'
    return next
  })
}

/** Duplique un objet à côté de l'original ; la copie partage la même fiche. */
export function duplicateItem(p: Project, itemId: string): Result<{ itemId: string }> {
  const i = p.items.find((x) => x.id === itemId)
  if (!i) return fail('Objet introuvable.')
  const pr = productOf(p, i)
  const shift = rotate({ x: pr.width + 100, y: 0 }, i.rotation)
  const copy: Item = { ...i, id: nextId('i', p.items), x: Math.round(i.x + shift.x), y: Math.round(i.y + shift.y) }
  return ok({ ...p, items: [...p.items, copy] }, { itemId: copy.id })
}

/**
 * Supprime un objet. Sa fiche reste dans « Mes produits » (produit importé, prix saisi…), sauf si c'est une simple
 * copie d'une entrée du catalogue que plus aucun objet n'utilise : elle se recrée à l'identique.
 */
export function deleteItem(p: Project, itemId: string): Result<null> {
  const i = p.items.find((x) => x.id === itemId)
  if (!i) return fail('Objet introuvable.')
  const items = p.items.filter((x) => x.id !== itemId)
  const pr = p.products.find((x) => x.id === i.productId)
  const entry = pr && CATALOG.find((c) => isCatalogCopy(pr, c))
  const unused = !items.some((x) => x.productId === i.productId)
  const products = unused && entry ? p.products.filter((x) => x.id !== i.productId) : p.products
  return ok({ ...p, items, products }, null)
}

/**
 * Change les dimensions d'un seul objet. Si sa fiche sert aussi à d'autres objets, elle est copiée :
 * les autres objets ne changent pas (docs/DONNEES.md).
 */
export function resizeItem(p: Project, itemId: string, size: Partial<Pick<Product, 'width' | 'depth' | 'height'>>): Result<{ productId: string }> {
  const i = p.items.find((x) => x.id === itemId)
  if (!i) return fail('Objet introuvable.')
  const pr = productOf(p, i)
  const next = { ...pr, ...size }
  for (const k of ['width', 'depth', 'height'] as const) if (!(Number.isInteger(next[k]) && next[k] > 0)) return fail('Les dimensions doivent être positives.')
  const shared = p.items.some((x) => x.id !== itemId && x.productId === pr.id)
  if (!shared) return ok({ ...p, products: p.products.map((x) => (x.id === pr.id ? next : x)) }, { productId: pr.id })
  const copy: Product = { ...next, id: nextId('p', p.products) }
  return ok({ ...p, products: [...p.products, copy], items: p.items.map((x) => (x.id === itemId ? { ...x, productId: copy.id } : x)) }, { productId: copy.id })
}

export type ProductPatch = Partial<Pick<Product, 'name' | 'price' | 'url' | 'color' | 'modelId'>>

/** Modifie la fiche d'un objet : nom, prix (daté du jour), lien, couleur. Elle vaut pour tous les objets qui la partagent. */
export function updateProduct(p: Project, productId: string, patch: ProductPatch, today: string): Result<null> {
  const pr = p.products.find((x) => x.id === productId)
  if (!pr) return fail('Produit introuvable.')
  const next: Product = { ...pr, ...patch }
  if (!next.name.trim()) return fail('Le nom ne peut pas être vide.')
  if (next.price !== null && !(Number.isInteger(next.price) && next.price >= 0)) return fail('Prix invalide.')
  if (patch.price !== undefined && patch.price !== pr.price) next.priceDate = patch.price === null ? null : today
  if (next.url !== null && next.url.trim() === '') next.url = null
  if (!/^#[0-9a-f]{6}$/i.test(next.color)) return fail('Couleur invalide.')
  return ok({ ...p, products: p.products.map((x) => (x.id === productId ? next : x)) }, null)
}

/** Prix vérifié aujourd'hui (actualisation d'un prix ancien) : nouvelle valeur et nouvelle date, même si le prix est inchangé. */
export function refreshPrice(p: Project, productId: string, price: number, today: string): Result<null> {
  const pr = p.products.find((x) => x.id === productId)
  if (!pr) return fail('Produit introuvable.')
  if (!(Number.isInteger(price) && price > 0)) return fail('Prix invalide.')
  return ok({ ...p, products: p.products.map((x) => (x.id === productId ? { ...x, price, priceDate: today } : x)) }, null)
}

// ——— Chevauchements ———

/** Recouvrement de deux polygones convexes, en mm (théorème de l'axe séparateur). 0 s'ils se touchent seulement. */
export function convexOverlap(a: Vec[], b: Vec[]): number {
  let min = Infinity
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const e = sub(poly[(i + 1) % poly.length]!, poly[i]!)
      const l = Math.hypot(e.x, e.y)
      if (l < 1e-9) continue
      const n = { x: -e.y / l, y: e.x / l }
      const pa = a.map((v) => dot(v, n))
      const pb = b.map((v) => dot(v, n))
      const o = Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb))
      if (o <= 0) return 0
      min = Math.min(min, o)
    }
  }
  return min === Infinity ? 0 : min
}

/** Au-delà de ce recouvrement (mm), un objet est signalé. Deux objets qui se touchent ne le sont pas. */
export const CONFLICT_TOLERANCE = 1

/**
 * Objets qui chevauchent un mur de la vue Projet ou un autre objet à la même hauteur. Signalés, jamais bloqués.
 * Un tapis se pose sous les meubles sans être signalé.
 */
export function itemConflicts(p: Project): Set<string> {
  const out = new Set<string>()
  const walls = wallsOfView(p, 'project')
  const ids = new Set(walls.map((w) => w.id))
  const wallPolys = [...computeOutlines(p, (w) => ids.has(w.id)).walls.values()]
  const shapes = p.items.map((i) => {
    const pr = productOf(p, i)
    return { id: i.id, poly: footprint(i, pr.width, pr.depth, i.rotation), bottom: i.elevation, top: i.elevation + pr.height, cover: FLOOR_COVERINGS.has(pr.category) }
  })
  for (const s of shapes) if (wallPolys.some((w) => convexOverlap(s.poly, w) > CONFLICT_TOLERANCE)) out.add(s.id)
  for (let i = 0; i < shapes.length; i++) {
    for (let j = i + 1; j < shapes.length; j++) {
      const a = shapes[i]!
      const b = shapes[j]!
      if (a.cover || b.cover) continue
      if (a.top <= b.bottom || b.top <= a.bottom) continue
      if (convexOverlap(a.poly, b.poly) > CONFLICT_TOLERANCE) {
        out.add(a.id)
        out.add(b.id)
      }
    }
  }
  return out
}

export { CATALOG, SETS }
