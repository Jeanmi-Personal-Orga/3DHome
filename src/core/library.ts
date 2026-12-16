/**
 * Bibliothèque de produits partagée entre tous les projets (docs/DONNEES.md).
 * Elle est enregistrée à part (data/library.json). Poser un de ses produits en copie la fiche dans le projet :
 * le projet reste complet à lui seul et ne dépend jamais de la bibliothèque.
 */
import { z } from 'zod'
import { normAngle, snapItem } from './furniture'
import { catalogEntry } from './catalog'
import { nextId } from './ids'
import { productSchema, withoutModel, type Item, type Product, type Project } from './schema'
import type { Vec } from './geometry'
import type { Result } from './walls'

export const LIBRARY_VERSION = 2

export const librarySchema = z
  .object({
    version: z.literal(LIBRARY_VERSION),
    products: z.array(productSchema),
  })
  .superRefine((l, ctx) => {
    const seen = new Set<string>()
    for (const p of l.products) {
      if (seen.has(p.id)) ctx.addIssue({ code: 'custom', message: `Bibliothèque : identifiant en double « ${p.id} »` })
      seen.add(p.id)
    }
  })

export type Library = z.infer<typeof librarySchema>
export type ProductFields = Omit<Product, 'id'>

export const emptyLibrary = (): Library => ({ version: LIBRARY_VERSION, products: [] })

/** Version 1 → 2 : chaque fiche reçoit `modelId: null` (modèle 3D personnel). */
export function migrateLibrary(data: unknown): unknown {
  if (typeof data !== 'object' || data === null) return data
  const l = data as { version?: unknown; products?: unknown }
  return l.version === 1 ? { ...l, version: 2, products: withoutModel(l.products) } : data
}

export function parseLibrary(data: unknown): { ok: true; library: Library } | { ok: false; errors: string[] } {
  const r = librarySchema.safeParse(migrateLibrary(data))
  return r.success ? { ok: true, library: r.data } : { ok: false, errors: r.error.issues.map((i) => `${i.path.join('.') || 'bibliothèque'} : ${i.message}`) }
}

/** Même produit : même nom, mêmes dimensions, même lien (le prix peut avoir changé). */
export const sameProduct = (a: ProductFields, b: ProductFields) =>
  a.name === b.name && a.width === b.width && a.depth === b.depth && a.height === b.height && a.url === b.url

function fields(pr: Product | ProductFields): ProductFields {
  const { name, category, width, depth, height, price, priceDate, url, imageId, brand, color, modelId } = pr
  return { name, category, width, depth, height, price, priceDate, url, imageId, brand, color, modelId }
}

/** Ajoute des fiches à la bibliothèque, sauf celles qui y sont déjà. */
export function addToLibrary(lib: Library, products: (Product | ProductFields)[]): { library: Library; added: string[]; skipped: number } {
  const list = [...lib.products]
  const added: string[] = []
  let skipped = 0
  for (const pr of products) {
    const f = fields(pr)
    const twin = list.findIndex((x) => sameProduct(x, f))
    if (twin >= 0) {
      // Même produit, mais la nouvelle fiche a un modèle 3D que la bibliothèque n'a pas encore : il le reçoit.
      if (f.modelId && list[twin]!.modelId !== f.modelId) {
        list[twin] = { ...list[twin]!, modelId: f.modelId }
        added.push(list[twin]!.id)
      } else skipped++
      continue
    }
    const id = nextId('l', list)
    list.push({ ...f, id })
    added.push(id)
  }
  return { library: { ...lib, products: list }, added, skipped }
}

export function removeFromLibrary(lib: Library, id: string): Library {
  return { ...lib, products: lib.products.filter((x) => x.id !== id) }
}

/** Fiche du projet correspondant à un produit de la bibliothèque : réutilisée si elle existe, sinon copiée. */
export function copyToProject(p: Project, pr: Product): { project: Project; productId: string } {
  const f = fields(pr)
  const same = p.products.find((x) => sameProduct(x, f) && x.price === f.price && x.category === f.category && x.color === f.color && x.modelId === f.modelId)
  if (same) return { project: p, productId: same.id }
  const id = nextId('p', p.products)
  return { project: { ...p, products: [...p.products, { ...f, id }] }, productId: id }
}

/** Pose un produit de la bibliothèque : copie de la fiche dans le projet et pose, en une seule opération. */
export function placeLibraryProduct(
  p: Project,
  pr: Product,
  at: Vec,
  opts: { tolerance: number; disabled?: boolean; rotation?: number },
): Result<{ itemId: string; productId: string }> {
  const c = copyToProject(p, pr)
  const snap = snapItem(c.project, at, pr, opts)
  const item: Item = {
    id: nextId('i', c.project.items),
    productId: c.productId,
    x: Math.round(snap.center.x),
    y: Math.round(snap.center.y),
    elevation: catalogEntry(pr.category)?.elevation ?? 0,
    rotation: normAngle(snap.rotation ?? opts.rotation ?? 0),
    owned: false,
  }
  return { ok: true, project: { ...c.project, items: [...c.project.items, item] }, value: { itemId: item.id, productId: c.productId } }
}
