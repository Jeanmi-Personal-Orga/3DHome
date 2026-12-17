import { z } from 'zod'

/** Longueurs en millimètres entiers, argent en centimes entiers (CLAUDE.md, règle 2). */
const mm = z.number().int()
const cents = z.number().int()
const id = z.string().min(1)

export const SCHEMA_VERSION = 6

export const nodeSchema = z.object({ id, x: mm, y: mm })

/** Revêtements (version 6) : matière d'un sol ou d'une face de mur. */
export const FLOOR_FINISH_KINDS = ['paint', 'parquet', 'tile', 'concrete', 'carpet'] as const
export const WALL_FINISH_KINDS = ['paint', 'tile', 'wood'] as const

export const finishSchema = z.object({
  kind: z.enum(['paint', 'parquet', 'tile', 'concrete', 'carpet', 'wood']),
  /** Teinte, `#rrggbb` (vérifiée à la saisie ; un fichier ancien n'est pas refusé pour autant). */
  color: z.string(),
  /** Déjà en place ; ou à poser (travaux, vue Projet seulement). */
  status: z.enum(['existing', 'new']),
  /** Prix du m² posé, en centimes TTC ; `null` : à renseigner. Sans objet pour un revêtement déjà en place. */
  unitPrice: cents.nonnegative().nullable(),
})

/** Les deux faces d'un mur : `left` du côté de `leftNormal(b − a)`, `right` de l'autre. `null` : rien de choisi. */
export const wallSidesSchema = z.object({ left: finishSchema.nullable(), right: finishSchema.nullable() })

export const wallSchema = z.object({
  id,
  a: id,
  b: id,
  thickness: mm.positive(),
  height: mm.positive(),
  status: z.enum(['existing', 'demolished', 'new']),
  structure: z.enum(['bearing', 'non-bearing', 'unknown']),
  /** Revêtement de chaque face, dans chaque vue (version 6). Dans le Projet, une face sans revêtement garde celui de l'Existant. */
  finishes: z.object({ existing: wallSidesSchema, project: wallSidesSchema }),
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
  /** Revêtement du sol dans cette vue (version 6) ; `null` : rien de choisi. */
  floor: finishSchema.nullable(),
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
  /** Modèle 3D personnel (GLB, version 5) ; `null` : formes simples. */
  modelId: z.string().nullable(),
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

/** Tracé (version 4) : gaine électrique, tuyau d'alimentation d'eau ou d'évacuation, en ligne brisée sur le plan. */
export const RUN_KINDS = ['electric', 'water-supply', 'drain'] as const

export const runSchema = z.object({
  id,
  kind: z.enum(RUN_KINDS),
  /** Sommets sur le plan, au moins deux. */
  points: z.array(z.object({ x: mm, y: mm })).min(2),
  /** Longueur ajoutée à celle du plan : montées et descentes dans les murs, en mm. */
  extra: mm.nonnegative(),
  status: z.enum(['existing', 'new', 'removed']),
  /** Prix du mètre de travail (création ou dépose), en centimes TTC ; `null` : à renseigner. */
  unitPrice: cents.nonnegative().nullable(),
})

export const backgroundSchema = z.object({
  imageId: id,
  mmPerPixel: z.number().positive(),
  x: z.number(),
  y: z.number(),
  opacity: z.number().min(0).max(1),
  locked: z.boolean(),
})

/**
 * Niveau supplémentaire (version 3) : son propre plan, avec les mêmes listes que la racine du projet.
 * Les identifiants sont propres à chaque niveau ; les produits et les réglages sont communs.
 */
export const levelSchema = z.object({
  id,
  name: z.string(),
  /** Hauteur du sol de ce niveau par rapport à celui du niveau principal (négative pour un sous-sol). */
  elevation: mm,
  background: backgroundSchema.nullable(),
  nodes: z.array(nodeSchema),
  walls: z.array(wallSchema),
  openings: z.array(openingSchema),
  roomLabels: z.array(roomLabelSchema),
  items: z.array(itemSchema),
  works: z.array(workSchema),
  fittings: z.array(fittingSchema),
  runs: z.array(runSchema),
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
    runs: z.array(runSchema),
    /** Le plan décrit à la racine est celui du niveau principal (version 3). */
    mainLevel: z.object({ name: z.string(), elevation: mm }),
    levels: z.array(levelSchema),
  })
  .superRefine((p, ctx) => {
    // Cohérence des références : un fichier abîmé doit être refusé, jamais « réparé » en silence.
    const productIds = new Set(p.products.map((pr) => pr.id))
    const dup = (list: { id: string }[], what: string) => {
      const seen = new Set<string>()
      for (const e of list) {
        if (seen.has(e.id)) ctx.addIssue({ code: 'custom', message: `${what} : identifiant en double « ${e.id} »` })
        seen.add(e.id)
      }
    }
    dup(p.products, 'Produits')
    dup(p.levels, 'Niveaux')
    if (p.levels.some((l) => l.id === MAIN_LEVEL_ID)) ctx.addIssue({ code: 'custom', message: `Niveaux : l'identifiant « ${MAIN_LEVEL_ID} » est réservé au niveau principal` })
    const plans = [{ where: '', plan: p }, ...p.levels.map((l) => ({ where: ` (niveau « ${l.name} »)`, plan: l }))]
    for (const { where, plan } of plans) {
      const nodeIds = new Set(plan.nodes.map((n) => n.id))
      const wallIds = new Set(plan.walls.map((w) => w.id))
      dup(plan.nodes, `Nœuds${where}`)
      dup(plan.walls, `Murs${where}`)
      dup(plan.openings, `Ouvertures${where}`)
      dup(plan.items, `Objets${where}`)
      dup(plan.works, `Travaux${where}`)
      dup(plan.fittings, `Points électriques et d’eau${where}`)
      dup(plan.runs, `Tracés${where}`)
      for (const w of plan.walls) {
        if (!nodeIds.has(w.a) || !nodeIds.has(w.b)) ctx.addIssue({ code: 'custom', message: `Le mur « ${w.id} »${where} relie un nœud inconnu` })
      }
      for (const o of plan.openings) {
        if (!wallIds.has(o.wallId)) ctx.addIssue({ code: 'custom', message: `L'ouverture « ${o.id} »${where} est sur un mur inconnu` })
      }
      for (const i of plan.items) {
        if (!productIds.has(i.productId)) ctx.addIssue({ code: 'custom', message: `L'objet « ${i.id} »${where} renvoie à un produit inconnu` })
      }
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
export type Run = z.infer<typeof runSchema>
export type RunKind = Run['kind']
export type WallStatus = Wall['status']
export type WallStructure = Wall['structure']

export type Level = z.infer<typeof levelSchema>
export type Finish = z.infer<typeof finishSchema>
export type FinishKind = Finish['kind']
export type WallSides = z.infer<typeof wallSidesSchema>
export type WallSide = keyof WallSides

/** Mur sans aucun revêtement choisi. */
export const NO_FINISHES: Wall['finishes'] = { existing: { left: null, right: null }, project: { left: null, right: null } }

/** Identifiant réservé du niveau principal, dont le plan est à la racine du projet. */
export const MAIN_LEVEL_ID = 'main'
/** Nom du niveau principal d'un projet nouveau ou migré ; modifiable. */
export const MAIN_LEVEL_NAME = 'Niveau principal'

export const PROJECT_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/

export type ParseResult = { ok: true; project: Project } | { ok: false; errors: string[] }

/**
 * Migrations : chaque fonction fait passer un projet d'une version à la suivante (docs/DONNEES.md, « Versions »).
 * Elles n'enlèvent rien et n'inventent aucune valeur : elles ajoutent seulement ce que la version suivante exige.
 */
const MIGRATIONS: Record<number, (p: Record<string, unknown>) => Record<string, unknown>> = {
  // 1 → 2 : points électriques et d'eau, aucun au départ.
  1: (p) => ({ ...p, schemaVersion: 2, fittings: [] }),
  // 2 → 3 : plusieurs niveaux ; le plan existant devient le niveau principal, à la hauteur 0.
  2: (p) => ({ ...p, schemaVersion: 3, mainLevel: { name: MAIN_LEVEL_NAME, elevation: 0 }, levels: [] }),
  // 3 → 4 : tracés (gaines et tuyaux), aucun au départ, sur chaque niveau.
  3: (p) => ({
    ...p,
    schemaVersion: 4,
    runs: [],
    levels: Array.isArray(p.levels) ? p.levels.map((l: unknown) => (typeof l === 'object' && l !== null ? { ...l, runs: [] } : l)) : p.levels,
  }),
  // 4 → 5 : modèle 3D personnel, aucun au départ, sur chaque fiche produit.
  4: (p) => ({ ...p, schemaVersion: 5, products: withoutModel(p.products) }),
  // 5 → 6 : revêtements. La couleur d'un mur devient une peinture sur ses deux faces, celle d'un sol un sol uni ;
  // tous deux « déjà en place », sans prix : aucun coût n'apparaît. Sans couleur, aucun revêtement.
  5: (p) => ({
    ...p,
    schemaVersion: 6,
    ...finishesV6(p),
    levels: Array.isArray(p.levels) ? p.levels.map((l: unknown) => (typeof l === 'object' && l !== null ? { ...l, ...finishesV6(l as Record<string, unknown>) } : l)) : p.levels,
  }),
}

const EMPTY_SIDES = { left: null, right: null }

/** Version 6 : `color` des murs et `floorColor` des étiquettes de pièce deviennent des revêtements. */
function finishesV6(plan: Record<string, unknown>): Record<string, unknown> {
  const painted = (c: unknown) => (typeof c === 'string' ? { kind: 'paint', color: c, status: 'existing', unitPrice: null } : null)
  const out: Record<string, unknown> = {}
  if (Array.isArray(plan.walls))
    out.walls = plan.walls.map((w: unknown) => {
      if (typeof w !== 'object' || w === null) return w
      const { color, ...rest } = w as Record<string, unknown>
      const f = painted(color)
      const sides = f ? { left: f, right: f } : EMPTY_SIDES
      // Un mur ajouté dans le projet n'existe que dans la vue Projet.
      const finishes = rest.status === 'new' ? { existing: EMPTY_SIDES, project: sides } : { existing: sides, project: EMPTY_SIDES }
      return { ...rest, finishes }
    })
  if (Array.isArray(plan.roomLabels))
    out.roomLabels = plan.roomLabels.map((l: unknown) => {
      if (typeof l !== 'object' || l === null) return l
      const { floorColor, ...rest } = l as Record<string, unknown>
      return { ...rest, floor: painted(floorColor) }
    })
  return out
}

/** Fiches produits d'un ancien fichier : chacune reçoit `modelId: null` (projet version 5, bibliothèque version 2). */
export function withoutModel(products: unknown): unknown {
  return Array.isArray(products) ? products.map((x: unknown) => (typeof x === 'object' && x !== null ? { ...x, modelId: null } : x)) : products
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
    runs: [],
    mainLevel: { name: MAIN_LEVEL_NAME, elevation: 0 },
    levels: [],
  }
}
