import { z } from 'zod'

/** Longueurs en millimètres entiers, argent en centimes entiers (CLAUDE.md, règle 2). */
const mm = z.number().int()
const cents = z.number().int()
const id = z.string().min(1)

export const SCHEMA_VERSION = 2

export const nodeSchema = z.object({ id, x: mm, y: mm })

export const wallSchema = z.object({
  id,
  a: id,
  b: id,
  thickness: mm.positive(),
  height: mm.positive(),
  status: z.enum(['existing', 'demolished', 'new']),
  structure: z.enum(['bearing', 'non-bearing', 'unknown']),
  color: z.string().nullable(),
})

export const openingSchema = z.object({
  id,
  wallId: id,
  kind: z.enum(['door', 'window', 'passage']),
  offset: mm.nonnegative(),
  width: mm.positive(),
  height: mm.positive(),
  sill: mm.nonnegative(),
  hinge: z.enum(['start', 'end']),
  side: z.union([z.literal(1), z.literal(-1)]),
})

export const roomLabelSchema = z.object({
  id,
  x: mm,
  y: mm,
  name: z.string(),
  floorColor: z.string().nullable(),
  view: z.enum(['existing', 'project']),
})

export const productSchema = z.object({
  id,
  name: z.string(),
  category: z.string(),
  width: mm.positive(),
  depth: mm.positive(),
  height: mm.positive(),
  price: cents.nonnegative().nullable(),
  priceDate: z.string().nullable(),
  url: z.string().nullable(),
  imageId: z.string().nullable(),
  brand: z.string().nullable(),
  color: z.string(),
})

export const itemSchema = z.object({
  id,
  productId: id,
  x: mm,
  y: mm,
  elevation: mm.nonnegative(),
  rotation: z.number(),
  owned: z.boolean(),
})

export const workSchema = z.object({
  id,
  label: z.string(),
  unit: z.enum(['fixed', 'm2', 'm', 'unit']),
  quantity: z.number().nonnegative(),
  unitPrice: cents.nonnegative().nullable(),
  wallId: z.string().nullable(),
})

/** Point électrique ou d'eau (version 2). */
export const FITTING_KINDS = ['socket', 'socket-special', 'switch', 'light', 'network', 'water-supply', 'drain'] as const

export const fittingSchema = z.object({
  id,
  kind: z.enum(FITTING_KINDS),
  x: mm,
  y: mm,
  /** Hauteur du point au-dessus du sol. */
  height: mm.nonnegative(),
  /** Existant ; à créer (travaux) ; déposé (travaux, gardé et barré dans la vue Projet). */
  status: z.enum(['existing', 'new', 'removed']),
  /** Prix du travail (création ou dépose), en centimes TTC ; `null` : à renseigner. Sans objet pour un point existant. */
  price: cents.nonnegative().nullable(),
})

export const backgroundSchema = z.object({
  imageId: id,
  mmPerPixel: z.number().positive(),
  x: z.number(),
  y: z.number(),
  opacity: z.number().min(0).max(1),
  locked: z.boolean(),
})

export const projectSchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    id,
    name: z.string(),
    updatedAt: z.iso.datetime(),
    settings: z.object({
      wallHeight: mm.positive(),
      displayUnit: z.enum(['cm', 'm']),
      demolitionPrice: cents.nonnegative(),
    }),
    background: backgroundSchema.nullable(),
    nodes: z.array(nodeSchema),
    walls: z.array(wallSchema),
    openings: z.array(openingSchema),
    roomLabels: z.array(roomLabelSchema),
    products: z.array(productSchema),
    items: z.array(itemSchema),
    works: z.array(workSchema),
    fittings: z.array(fittingSchema),
  })
  .superRefine((p, ctx) => {
    // Cohérence des références : un fichier abîmé doit être refusé, jamais « réparé » en silence.
    const nodeIds = new Set(p.nodes.map((n) => n.id))
    const wallIds = new Set(p.walls.map((w) => w.id))
    const productIds = new Set(p.products.map((pr) => pr.id))
    const dup = (list: { id: string }[], what: string) => {
      const seen = new Set<string>()
      for (const e of list) {
        if (seen.has(e.id)) ctx.addIssue({ code: 'custom', message: `${what} : identifiant en double « ${e.id} »` })
        seen.add(e.id)
      }
    }
    dup(p.nodes, 'Nœuds')
    dup(p.walls, 'Murs')
    dup(p.openings, 'Ouvertures')
    dup(p.products, 'Produits')
    dup(p.items, 'Objets')
    dup(p.works, 'Travaux')
    dup(p.fittings, 'Points électriques et d’eau')
    for (const w of p.walls) {
      if (!nodeIds.has(w.a) || !nodeIds.has(w.b))
        ctx.addIssue({ code: 'custom', message: `Le mur « ${w.id} » relie un nœud inconnu` })
    }
    for (const o of p.openings) {
      if (!wallIds.has(o.wallId))
        ctx.addIssue({ code: 'custom', message: `L'ouverture « ${o.id} » est sur un mur inconnu` })
    }
    for (const i of p.items) {
      if (!productIds.has(i.productId))
        ctx.addIssue({ code: 'custom', message: `L'objet « ${i.id} » renvoie à un produit inconnu` })
    }
  })

export type Project = z.infer<typeof projectSchema>
export type Node = z.infer<typeof nodeSchema>
export type Wall = z.infer<typeof wallSchema>
export type Opening = z.infer<typeof openingSchema>
export type RoomLabel = z.infer<typeof roomLabelSchema>
export type Product = z.infer<typeof productSchema>
export type Item = z.infer<typeof itemSchema>
export type Work = z.infer<typeof workSchema>
export type Fitting = z.infer<typeof fittingSchema>
export type FittingKind = Fitting['kind']
export type WallStatus = Wall['status']
export type WallStructure = Wall['structure']

export const PROJECT_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/

export type ParseResult = { ok: true; project: Project } | { ok: false; errors: string[] }

/**
 * Migrations : chaque fonction fait passer un projet d'une version à la suivante (docs/DONNEES.md, « Versions »).
 * Elles n'enlèvent rien et n'inventent aucune valeur : elles ajoutent seulement ce que la version suivante exige.
 */
const MIGRATIONS: Record<number, (p: Record<string, unknown>) => Record<string, unknown>> = {
  // 1 → 2 : points électriques et d'eau, aucun au départ.
  1: (p) => ({ ...p, schemaVersion: 2, fittings: [] }),
}

/** Fait passer un projet lu d'une version antérieure à la version actuelle ; le reste est laissé tel quel. */
export function migrateProject(data: unknown): unknown {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return data
  let p = data as Record<string, unknown>
  while (typeof p.schemaVersion === 'number' && p.schemaVersion < SCHEMA_VERSION && MIGRATIONS[p.schemaVersion]) {
    p = MIGRATIONS[p.schemaVersion]!(p)
  }
  return p
}

/** Valide un projet chargé, après migration ; renvoie des messages lisibles en cas d'échec. */
export function parseProject(data: unknown): ParseResult {
  const r = projectSchema.safeParse(migrateProject(data))
  if (r.success) return { ok: true, project: r.data }
  return {
    ok: false,
    errors: r.error.issues.map((i) => (i.path.length ? `${i.path.join('.')} : ${i.message}` : i.message)),
  }
}

export function createEmptyProject(id: string, name: string, now: string): Project {
  return {
    schemaVersion: SCHEMA_VERSION,
    id,
    name,
    updatedAt: now,
    settings: { wallHeight: 2500, displayUnit: 'm', demolitionPrice: 10000 },
    background: null,
    nodes: [],
    walls: [],
    openings: [],
    roomLabels: [],
    products: [],
    items: [],
    works: [],
    fittings: [],
  }
}
