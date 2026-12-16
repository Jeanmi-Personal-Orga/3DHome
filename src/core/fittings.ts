/**
 * Points électriques et d'eau (docs/ETAPES.md, étape 10). Comme les murs : un point existant se « dépose » dans la vue
 * Projet (il reste visible, barré, et compte dans les travaux) ; « supprimer » corrige une erreur de saisie.
 */
import { dot, normalize, sub, type Vec } from './geometry'
import { nextId } from './ids'
import type { ViewKind } from './rooms'
import { wallsOfView } from './rooms'
import type { Fitting, FittingKind, Project } from './schema'
import { wallEnds, type Result } from './walls'

export type FittingInfo = {
  label: string
  /** Pluriel, pour les lignes du budget. */
  plural: string
  group: 'electricity' | 'water'
  /** Posé contre un mur (accroché à sa face) ; sinon, au plafond, où l'on clique. */
  onWall: boolean
  /** Hauteur par défaut au-dessus du sol ; `null` : au plafond (hauteur des murs du projet). */
  height: number | null
  /** Repère écrit dans le symbole du plan : le type se lit sans la couleur. */
  mark: string
}

export const FITTINGS: Record<FittingKind, FittingInfo> = {
  socket: {
    label: 'Prise',
    plural: 'Prises',
    group: 'electricity',
    onWall: true,
    height: 300,
    mark: 'P',
  },
  'socket-special': {
    label: 'Prise spécialisée',
    plural: 'Prises spécialisées',
    group: 'electricity',
    onWall: true,
    height: 300,
    mark: 'PS',
  },
  switch: {
    label: 'Interrupteur',
    plural: 'Interrupteurs',
    group: 'electricity',
    onWall: true,
    height: 1100,
    mark: 'I',
  },
  light: {
    label: 'Point lumineux',
    plural: 'Points lumineux',
    group: 'electricity',
    onWall: false,
    height: null,
    mark: 'L',
  },
  network: {
    label: 'Prise réseau',
    plural: 'Prises réseau',
    group: 'electricity',
    onWall: true,
    height: 300,
    mark: 'R',
  },
  'water-supply': {
    label: 'Arrivée d’eau',
    plural: 'Arrivées d’eau',
    group: 'water',
    onWall: true,
    height: 500,
    mark: 'E',
  },
  drain: {
    label: 'Évacuation',
    plural: 'Évacuations',
    group: 'water',
    onWall: true,
    height: 400,
    mark: 'Év',
  },
}

export const FITTING_KIND_ORDER: FittingKind[] = ['socket', 'socket-special', 'switch', 'light', 'network', 'water-supply', 'drain']

/** Distance maximale (mm) entre le clic et l'axe d'un mur pour qu'un point mural s'y accroche. */
export const WALL_SNAP = 600

const fail = (reason: string): { ok: false; reason: string } => ({
  ok: false,
  reason,
})

export const defaultHeight = (p: Project, kind: FittingKind) => FITTINGS[kind].height ?? p.settings.wallHeight

/** Points affichés : Existant = existants et déposés (ils étaient là) ; Projet = tous, les déposés barrés. */
export function fittingsOfView(p: Project, view: ViewKind): Fitting[] {
  return view === 'existing' ? p.fittings.filter((f) => f.status !== 'new') : p.fittings
}

/**
 * Position d'un point : sur la face du mur le plus proche (du côté du clic) pour un point mural, à moins de
 * `WALL_SNAP` de son axe ; sinon le clic lui-même. `wall` : le mur choisi, `null` si aucun n'est assez proche.
 */
export function placeOnWall(p: Project, view: ViewKind, kind: FittingKind, at: Vec): { point: Vec; wallId: string | null } {
  if (!FITTINGS[kind].onWall)
    return {
      point: { x: Math.round(at.x), y: Math.round(at.y) },
      wallId: null,
    }
  let best: { d: number; point: Vec; wallId: string } | null = null
  for (const w of wallsOfView(p, view)) {
    const [a, b] = wallEnds(p, w)
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    if (len === 0) continue
    const u = normalize(sub(b, a))
    const t = Math.min(Math.max(dot(sub(at, a), u), 0), len)
    const foot = { x: a.x + u.x * t, y: a.y + u.y * t }
    const d = Math.hypot(at.x - foot.x, at.y - foot.y)
    if (d > WALL_SNAP || (best && d >= best.d)) continue
    // Côté du clic : la normale gauche (−u.y, u.x) ou son opposée.
    const side = -u.y * (at.x - a.x) + u.x * (at.y - a.y) >= 0 ? 1 : -1
    const off = (w.thickness / 2) * side
    best = {
      d,
      wallId: w.id,
      point: {
        x: Math.round(foot.x - u.y * off),
        y: Math.round(foot.y + u.x * off),
      },
    }
  }
  return best ? { point: best.point, wallId: best.wallId } : { point: { x: Math.round(at.x), y: Math.round(at.y) }, wallId: null }
}

/** Pose un point : « à créer » dans la vue Projet, « existant » dans la vue Existant. Prix inconnu. */
export function addFitting(p: Project, kind: FittingKind, at: Vec, view: ViewKind): Result<{ fittingId: string }> {
  const { point } = placeOnWall(p, view, kind, at)
  const f: Fitting = {
    id: nextId('e', p.fittings),
    kind,
    x: point.x,
    y: point.y,
    height: defaultHeight(p, kind),
    status: view === 'project' ? 'new' : 'existing',
    price: null,
  }
  return {
    ok: true,
    project: { ...p, fittings: [...p.fittings, f] },
    value: { fittingId: f.id },
  }
}

const find = (p: Project, id: string) => p.fittings.find((f) => f.id === id)
const replace = (p: Project, f: Fitting): Project => ({
  ...p,
  fittings: p.fittings.map((x) => (x.id === f.id ? f : x)),
})

/** Déplace un point ; il se raccroche au mur le plus proche, sauf avec `free` (touche Alt). */
export function moveFitting(p: Project, id: string, at: Vec, view: ViewKind, free = false): Result<null> {
  const f = find(p, id)
  if (!f) return fail('Point introuvable.')
  const point = free ? { x: Math.round(at.x), y: Math.round(at.y) } : placeOnWall(p, view, f.kind, at).point
  return {
    ok: true,
    project: replace(p, { ...f, x: point.x, y: point.y }),
    value: null,
  }
}

export type FittingPatch = Partial<Pick<Fitting, 'kind' | 'height' | 'price'>>

export function updateFitting(p: Project, id: string, patch: FittingPatch): Result<null> {
  const f = find(p, id)
  if (!f) return fail('Point introuvable.')
  const next = { ...f, ...patch }
  if (!Number.isInteger(next.height) || next.height < 0) return fail('Hauteur invalide.')
  if (next.price !== null && (!Number.isInteger(next.price) || next.price < 0)) return fail('Prix invalide.')
  return { ok: true, project: replace(p, next), value: null }
}

/** Déposer un point existant : il reste visible, barré, dans la vue Projet, et compte dans les travaux. */
export function removeFitting(p: Project, id: string): Result<null> {
  const f = find(p, id)
  if (!f) return fail('Point introuvable.')
  if (f.status !== 'existing') return fail('Seul un point existant se dépose. Un point à créer se supprime.')
  return {
    ok: true,
    project: replace(p, { ...f, status: 'removed' }),
    value: null,
  }
}

/** Annuler une dépose : le point redevient existant ; son prix de dépose est oublié. */
export function keepFitting(p: Project, id: string): Result<null> {
  const f = find(p, id)
  if (!f || f.status !== 'removed') return fail('Ce point n’est pas déposé.')
  return {
    ok: true,
    project: replace(p, { ...f, status: 'existing', price: null }),
    value: null,
  }
}

/** Supprimer : corrige une erreur de saisie, sans trace. */
export function deleteFitting(p: Project, id: string): Result<null> {
  if (!find(p, id)) return fail('Point introuvable.')
  return {
    ok: true,
    project: { ...p, fittings: p.fittings.filter((f) => f.id !== id) },
    value: null,
  }
}

/** Donne le prix de ce point à tous les points du même type et du même statut dont le prix est encore inconnu. */
export function samePriceForSimilar(p: Project, id: string): Result<{ count: number }> {
  const f = find(p, id)
  if (!f || f.price === null) return fail('Renseigne d’abord le prix de ce point.')
  const targets = p.fittings.filter((x) => x.id !== f.id && x.kind === f.kind && x.status === f.status && x.price === null)
  if (targets.length === 0) return fail('Aucun autre point de ce type sans prix.')
  const ids = new Set(targets.map((x) => x.id))
  return {
    ok: true,
    project: {
      ...p,
      fittings: p.fittings.map((x) => (ids.has(x.id) ? { ...x, price: f.price } : x)),
    },
    value: { count: targets.length },
  }
}

export type FittingLine = {
  kind: 'fitting'
  /** Type, statut et prix : une ligne par groupe. */
  key: string
  label: string
  quantity: number
  unitPrice: number | null
  amount: number | null
  fittingIds: string[]
}

/** Lignes de travaux : les points à créer et à déposer, regroupés par type, statut et prix. Un point existant ne coûte rien. */
export function fittingLines(p: Project): FittingLine[] {
  const groups = new Map<string, FittingLine>()
  for (const kind of FITTING_KIND_ORDER) {
    for (const status of ['new', 'removed'] as const) {
      for (const f of p.fittings.filter((x) => x.kind === kind && x.status === status)) {
        const key = `${kind}:${status}:${f.price ?? 'null'}`
        let g = groups.get(key)
        if (!g) {
          const info = FITTINGS[kind]
          g = {
            kind: 'fitting',
            key,
            label: `${info.plural} ${status === 'new' ? 'à créer' : 'à déposer'}`,
            quantity: 0,
            unitPrice: f.price,
            amount: 0,
            fittingIds: [],
          }
          groups.set(key, g)
        }
        g.quantity++
        g.fittingIds.push(f.id)
        g.amount = g.unitPrice === null ? null : g.unitPrice * g.quantity
      }
    }
  }
  return [...groups.values()]
}
