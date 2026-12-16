/**
 * Tracés (docs/ETAPES.md, étape 13) : gaines électriques et tuyaux d'eau, en lignes brisées sur le plan, chiffrés
 * au mètre. Comme les points : un tracé existant se « dépose » dans la vue Projet ; « supprimer » corrige une erreur.
 */
import { add, dist, roundVec, scale, type Vec } from './geometry'
import { fittingsOfView } from './fittings'
import { nextId } from './ids'
import type { ViewKind } from './rooms'
import type { Project, Run, RunKind } from './schema'
import { snapDirection } from './snap'
import type { Result } from './walls'

export type RunInfo = {
  label: string
  /** Pluriel, pour les lignes du budget ; distinct de celui des points (« Évacuations » désigne des points). */
  plural: string
  group: 'electricity' | 'water'
  /** Repère écrit à côté de la longueur : le type se lit sans la couleur. */
  mark: string
  /** Trait sur le plan : pointillés (longueurs en px d'écran) ; `null` : trait plein. */
  dash: string | null
  /** Épaisseur du trait, en px d'écran. */
  width: number
}

export const RUNS: Record<RunKind, RunInfo> = {
  electric: { label: 'Gaine électrique', plural: 'Gaines électriques', group: 'electricity', mark: 'G', dash: '6 4', width: 2 },
  'water-supply': { label: 'Alimentation d’eau', plural: 'Tuyaux d’alimentation d’eau', group: 'water', mark: 'A', dash: null, width: 2.5 },
  drain: { label: 'Évacuation (tuyau)', plural: 'Tuyaux d’évacuation', group: 'water', mark: 'Ev', dash: '14 4 3 4', width: 4 },
}

export const RUN_KIND_ORDER: RunKind[] = ['electric', 'water-supply', 'drain']

const fail = (reason: string): { ok: false; reason: string } => ({ ok: false, reason })

/** Longueur sur le plan, en mm (somme des segments). */
export function planLength(points: Vec[]): number {
  let s = 0
  for (let i = 1; i < points.length; i++) s += dist(points[i - 1]!, points[i]!)
  return s
}

/** Longueur comptée : celle du plan, plus les montées et descentes, arrondie au mm. */
export function runLength(r: Run): number {
  return Math.round(planLength(r.points) + r.extra)
}

/** Tracés affichés : Existant = existants et déposés ; Projet = tous, les déposés barrés. */
export function runsOfView(p: Project, view: ViewKind): Run[] {
  return view === 'existing' ? p.runs.filter((r) => r.status !== 'new') : p.runs
}

export type RunSnap = { point: Vec; kind: 'fitting' | 'vertex' | 'angle' | 'free' }

/**
 * Accroche d'un sommet : point électrique ou d'eau affiché, sommet d'un autre tracé (à `tolerance` mm près),
 * sinon direction à 45° depuis le sommet précédent, sinon le curseur. `disabled` (Alt) : aucune accroche.
 */
export function snapRunPoint(p: Project, view: ViewKind, cursor: Vec, from: Vec | null, tolerance: number, disabled = false): RunSnap {
  if (disabled) return { point: roundVec(cursor), kind: 'free' }
  let best: { d: number; point: Vec; kind: 'fitting' | 'vertex' } | null = null
  for (const f of fittingsOfView(p, view)) {
    const d = dist(cursor, f)
    if (d <= tolerance && (!best || d < best.d)) best = { d, point: { x: f.x, y: f.y }, kind: 'fitting' }
  }
  for (const r of runsOfView(p, view))
    for (const v of r.points) {
      const d = dist(cursor, v)
      if (d <= tolerance && (!best || d < best.d)) best = { d, point: { x: v.x, y: v.y }, kind: 'vertex' }
    }
  if (best) return { point: best.point, kind: best.kind }
  if (from && dist(from, cursor) > 0) {
    const s = snapDirection({ x: cursor.x - from.x, y: cursor.y - from.y })
    if (s.snapped) {
      const len = s.dir.x * (cursor.x - from.x) + s.dir.y * (cursor.y - from.y)
      return { point: roundVec(add(from, scale(s.dir, len))), kind: 'angle' }
    }
  }
  return { point: roundVec(cursor), kind: 'free' }
}

/** Sommets nettoyés : arrondis au mm, sans doublon consécutif. */
function cleanPoints(points: Vec[]): Vec[] {
  const out: Vec[] = []
  for (const p of points.map(roundVec)) if (!out.length || dist(out.at(-1)!, p) > 0) out.push(p)
  return out
}

/** Pose un tracé : « à créer » dans la vue Projet, « existant » dans la vue Existant. Prix inconnu. */
export function addRun(p: Project, kind: RunKind, points: Vec[], view: ViewKind): Result<{ runId: string }> {
  const pts = cleanPoints(points)
  if (pts.length < 2) return fail('Un tracé a au moins deux points distincts.')
  const run: Run = { id: nextId('c', p.runs), kind, points: pts, extra: 0, status: view === 'project' ? 'new' : 'existing', unitPrice: null }
  return { ok: true, project: { ...p, runs: [...p.runs, run] }, value: { runId: run.id } }
}

const find = (p: Project, id: string) => p.runs.find((r) => r.id === id)
const replace = (p: Project, r: Run): Project => ({ ...p, runs: p.runs.map((x) => (x.id === r.id ? r : x)) })

export type RunPatch = Partial<Pick<Run, 'kind' | 'extra' | 'unitPrice'>>

export function updateRun(p: Project, id: string, patch: RunPatch): Result<null> {
  const r = find(p, id)
  if (!r) return fail('Tracé introuvable.')
  const next = { ...r, ...patch }
  if (!Number.isInteger(next.extra) || next.extra < 0) return fail('Longueur ajoutée invalide.')
  if (next.unitPrice !== null && (!Number.isInteger(next.unitPrice) || next.unitPrice < 0)) return fail('Prix invalide.')
  return { ok: true, project: replace(p, next), value: null }
}

/** Déplace un sommet d'un tracé. */
export function moveRunPoint(p: Project, id: string, index: number, to: Vec): Result<null> {
  const r = find(p, id)
  if (!r || index < 0 || index >= r.points.length) return fail('Tracé introuvable.')
  const points = r.points.map((v, i) => (i === index ? roundVec(to) : v))
  // Deux sommets voisins confondus : le tracé garde ses sommets, on refuse seulement un tracé réduit à un point.
  if (cleanPoints(points).length < 2) return fail('Un tracé a au moins deux points distincts.')
  return { ok: true, project: replace(p, { ...r, points }), value: null }
}

/** Déposer un tracé existant : il reste visible, barré, dans la vue Projet, et compte dans les travaux. */
export function removeRun(p: Project, id: string): Result<null> {
  const r = find(p, id)
  if (!r) return fail('Tracé introuvable.')
  if (r.status !== 'existing') return fail('Seul un tracé existant se dépose. Un tracé à créer se supprime.')
  return { ok: true, project: replace(p, { ...r, status: 'removed' }), value: null }
}

/** Annuler une dépose : le tracé redevient existant ; son prix de dépose est oublié. */
export function keepRun(p: Project, id: string): Result<null> {
  const r = find(p, id)
  if (!r || r.status !== 'removed') return fail('Ce tracé n’est pas déposé.')
  return { ok: true, project: replace(p, { ...r, status: 'existing', unitPrice: null }), value: null }
}

/** Supprimer : corrige une erreur de saisie, sans trace. */
export function deleteRun(p: Project, id: string): Result<null> {
  if (!find(p, id)) return fail('Tracé introuvable.')
  return { ok: true, project: { ...p, runs: p.runs.filter((r) => r.id !== id) }, value: null }
}

/** Donne le prix au mètre de ce tracé aux tracés du même type et du même statut dont le prix est encore inconnu. */
export function samePriceForSimilarRuns(p: Project, id: string): Result<{ count: number }> {
  const r = find(p, id)
  if (!r || r.unitPrice === null) return fail('Renseigne d’abord le prix de ce tracé.')
  const ids = new Set(p.runs.filter((x) => x.id !== r.id && x.kind === r.kind && x.status === r.status && x.unitPrice === null).map((x) => x.id))
  if (ids.size === 0) return fail('Aucun autre tracé de ce type sans prix.')
  return { ok: true, project: { ...p, runs: p.runs.map((x) => (ids.has(x.id) ? { ...x, unitPrice: r.unitPrice } : x)) }, value: { count: ids.size } }
}

export type RunLine = {
  kind: 'run'
  /** Type, statut et prix : une ligne par groupe. */
  key: string
  label: string
  /** Longueur totale, en mm. */
  length: number
  /** Longueur totale en mètres, pour l'affichage et le CSV. */
  quantity: number
  /** Prix du mètre, en centimes. */
  unitPrice: number | null
  amount: number | null
  runIds: string[]
}

/**
 * Lignes de travaux : les tracés à créer et à déposer, regroupés par type, statut et prix au mètre.
 * Montant = arrondi(longueur totale en m × prix du mètre), au centime. Un tracé existant ne coûte rien.
 */
export function runLines(p: Project): RunLine[] {
  const groups = new Map<string, RunLine>()
  for (const kind of RUN_KIND_ORDER)
    for (const status of ['new', 'removed'] as const)
      for (const r of p.runs.filter((x) => x.kind === kind && x.status === status)) {
        const key = `run:${kind}:${status}:${r.unitPrice ?? 'null'}`
        let g = groups.get(key)
        if (!g) {
          g = { kind: 'run', key, label: `${RUNS[kind].plural} ${status === 'new' ? 'à créer' : 'à déposer'}`, length: 0, quantity: 0, unitPrice: r.unitPrice, amount: 0, runIds: [] }
          groups.set(key, g)
        }
        g.length += runLength(r)
        g.runIds.push(r.id)
      }
  for (const g of groups.values()) {
    g.quantity = g.length / 1000
    g.amount = g.unitPrice === null ? null : Math.round((g.length * g.unitPrice) / 1000)
  }
  return [...groups.values()]
}

/** Hauteur d'un tracé en 3D, au-dessus du sol (mm) : gaine sous le plafond, tuyaux au ras du sol. */
export function runHeight(p: Project, kind: RunKind): number {
  return kind === 'electric' ? p.settings.wallHeight - RUN_CEILING_GAP : kind === 'water-supply' ? 150 : 100
}
/** Écart entre la gaine et le plafond, en mm. */
export const RUN_CEILING_GAP = 50

export type Vec3 = { x: number; y: number; z: number }

/**
 * Chemin 3D d'un tracé (mm ; x, y du plan, z = hauteur) : à plat à la hauteur de son type, avec une descente
 * (ou montée) verticale à chaque extrémité posée sur un point électrique ou d'eau, jusqu'à la hauteur de ce point.
 * `drops` : longueur totale de ces verticales, que l'on peut reprendre comme « montées et descentes ».
 */
export function runPath3d(p: Project, run: Run): { points: Vec3[]; drops: number } {
  const h = runHeight(p, run.kind)
  const at = (v: Vec) => p.fittings.find((f) => f.status !== 'removed' && dist(f, v) < 1)
  const flat = run.points.map((v) => ({ x: v.x, y: v.y, z: h }))
  const first = at(run.points[0]!)
  const last = at(run.points.at(-1)!)
  const points = [...(first && first.height !== h ? [{ ...flat[0]!, z: first.height }] : []), ...flat, ...(last && last.height !== h ? [{ ...flat.at(-1)!, z: last.height }] : [])]
  const drops = (first ? Math.abs(first.height - h) : 0) + (last ? Math.abs(last.height - h) : 0)
  return { points, drops: Math.round(drops) }
}
