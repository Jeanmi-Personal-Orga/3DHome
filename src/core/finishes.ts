/**
 * Revêtements des sols et des murs (docs/DONNEES.md, « Revêtements »).
 * Un revêtement est une matière, une teinte et, dans la vue Projet, éventuellement des travaux au m².
 * Dans le Projet, une surface sans revêtement à elle garde celui de l'Existant.
 * Argent en centimes entiers ; un prix inconnu vaut `null` (CLAUDE.md, règle 5).
 */
import { add, dot, leftNormal, normalize, scale, sub, type Vec } from './geometry'
import { computeOutlines } from './outline'
import { computeRooms, nextLabelId, pointInPolygon, wallsOfView, type Room, type ViewKind } from './rooms'
import {
  FLOOR_FINISH_KINDS,
  WALL_FINISH_KINDS,
  type Finish,
  type FinishKind,
  type Project,
  type Wall,
  type WallSide,
} from './schema'
import type { Result } from './walls'

export { FLOOR_FINISH_KINDS, WALL_FINISH_KINDS }
export type Surface = 'floor' | 'wall'

export const SIDES: WallSide[] = ['left', 'right']

/** Nom de chaque matière, selon la surface (une couleur unie est une peinture au mur). */
export const FINISH_LABELS: Record<Surface, Partial<Record<FinishKind, string>>> = {
  floor: { paint: 'Couleur unie', parquet: 'Parquet', tile: 'Carrelage', concrete: 'Béton ciré', carpet: 'Moquette' },
  wall: { paint: 'Peinture', tile: 'Carrelage (faïence)', wood: 'Lambris' },
}

/** Teinte proposée en choisissant une matière. */
export const FINISH_DEFAULT_COLORS: Record<Surface, Partial<Record<FinishKind, string>>> = {
  floor: { paint: '#d9c9ae', parquet: '#c49a6c', tile: '#d8d4cc', concrete: '#b9b5ae', carpet: '#8a8f99' },
  wall: { paint: '#f3f1ed', tile: '#e6edf0', wood: '#c8a27a' },
}

/** Couleurs sans revêtement choisi (celles de la vue 3D par défaut). */
export const DEFAULT_FLOOR_COLOR = '#d9c9ae'
export const DEFAULT_WALL_COLOR = '#f3f1ed'

const COLOR = /^#[0-9a-f]{6}$/i
const fail = (reason: string): { ok: false; reason: string } => ({ ok: false, reason })

export function allowedKinds(surface: Surface): readonly FinishKind[] {
  return surface === 'floor' ? FLOOR_FINISH_KINDS : WALL_FINISH_KINDS
}

/** Nouveau revêtement d'une matière : sa teinte par défaut ; dans le Projet, à poser et sans prix. */
export function newFinish(surface: Surface, kind: FinishKind, view: ViewKind): Finish {
  return { kind, color: FINISH_DEFAULT_COLORS[surface][kind] ?? DEFAULT_WALL_COLOR, status: view === 'project' ? 'new' : 'existing', unitPrice: null }
}

/**
 * Vérifie un revêtement saisi pour une surface et une vue. Dans l'Existant, tout est déjà en place :
 * le statut devient `existing` et le prix disparaît. Un revêtement déjà en place n'a pas de prix.
 */
function checkFinish(f: Finish | null, surface: Surface, view: ViewKind): { ok: true; finish: Finish | null } | { ok: false; reason: string } {
  if (f === null) return { ok: true, finish: null }
  if (!allowedKinds(surface).includes(f.kind)) return fail('Matière impossible sur cette surface.')
  if (!COLOR.test(f.color)) return fail('Couleur invalide.')
  if (f.unitPrice !== null && !(Number.isInteger(f.unitPrice) && f.unitPrice >= 0)) return fail('Prix invalide.')
  const status = view === 'existing' ? 'existing' : f.status
  return { ok: true, finish: { kind: f.kind, color: f.color.toLowerCase(), status, unitPrice: status === 'new' ? f.unitPrice : null } }
}

// ——— Ce qui est affiché ———

/** Revêtement visible d'une face de mur : dans le Projet, celui du Projet, sinon celui de l'Existant. */
export function shownWallFinish(wall: Wall, side: WallSide, view: ViewKind): Finish | null {
  return view === 'project' ? (wall.finishes.project[side] ?? wall.finishes.existing[side]) : wall.finishes.existing[side]
}

/**
 * Revêtement visible du sol d'une pièce. Dans le Projet, une pièce sans sol à elle reprend celui de
 * l'Existant au même endroit (étiquette de l'Existant située dans la pièce).
 */
export function shownFloor(p: Project, room: Room, view: ViewKind): Finish | null {
  if (room.label?.floor) return room.label.floor
  if (view !== 'project') return null
  const before = p.roomLabels.find((l) => l.view === 'existing' && l.floor && pointInPolygon(l, room.polygon))
  return before?.floor ?? null
}

// ——— Côtés des murs ———

/** Point d'échantillon juste devant une face, et sens de la face (normale sortante). */
function faceProbe(p: Project, wall: Wall, side: WallSide): { point: Vec; normal: Vec } | null {
  const frame = wallFrame(p, wall)
  const b = p.nodes.find((n) => n.id === wall.b)
  if (!frame || !b) return null
  const normal = side === 'left' ? frame.left : scale(frame.left, -1)
  const mid = scale(add(frame.a, b), 0.5)
  return { point: add(mid, scale(normal, wall.thickness / 2 + 50)), normal }
}

/** Pièce que regarde chaque face d'un mur, dans une vue (`null` : dehors, ou pièce non fermée). */
export function wallSideRooms(p: Project, wall: Wall, view: ViewKind, rooms: Room[] = computeRooms(p, view)): Record<WallSide, Room | null> {
  const find = (side: WallSide) => {
    const probe = faceProbe(p, wall, side)
    return probe ? (rooms.find((r) => pointInPolygon(probe.point, r.polygon)) ?? null) : null
  }
  return { left: find('left'), right: find('right') }
}

/** « Côté Séjour », « Côté pièce sans nom », ou, sans pièce, la direction sur le plan (« Côté haut du plan »). */
export function sideLabel(p: Project, wall: Wall, side: WallSide, room: Room | null): string {
  if (room) return room.label?.name ? `Côté ${room.label.name}` : 'Côté pièce sans nom'
  const n = faceProbe(p, wall, side)?.normal ?? { x: 0, y: -1 }
  const where = Math.abs(n.x) > Math.abs(n.y) ? (n.x > 0 ? 'droit' : 'gauche') : n.y > 0 ? 'bas' : 'haut'
  return `Côté ${where} du plan`
}

/** Faces de mur qui donnent sur une pièce, dans une vue. */
export function roomWallFaces(p: Project, room: Room, view: ViewKind, rooms: Room[] = computeRooms(p, view)): { wallId: string; side: WallSide }[] {
  const out: { wallId: string; side: WallSide }[] = []
  for (const w of wallsOfView(p, view)) {
    const sides = wallSideRooms(p, w, view, rooms)
    for (const side of SIDES) if (sides[side]?.key === room.key) out.push({ wallId: w.id, side })
  }
  return out
}

// ——— Modifier ———

/** Revêtement d'une face de mur, dans une vue. `null` : rien de choisi (dans le Projet : comme l'Existant). */
export function setWallFinish(p: Project, wallId: string, side: WallSide, finish: Finish | null, view: ViewKind): Result<null> {
  return setWallFinishes(p, [{ wallId, side }], finish, view)
}

/** Même revêtement sur plusieurs faces, en une seule opération (« Murs de la pièce »). */
export function setWallFinishes(p: Project, faces: { wallId: string; side: WallSide }[], finish: Finish | null, view: ViewKind): Result<null> {
  const c = checkFinish(finish, 'wall', view)
  if (!c.ok) return c
  if (faces.length === 0) return fail('Aucun mur ne borde cette pièce.')
  const shown = new Set(wallsOfView(p, view).map((w) => w.id))
  for (const f of faces) if (!shown.has(f.wallId)) return fail('Ce mur n’existe pas dans cette vue.')
  const walls = p.walls.map((w) => {
    const mine = faces.filter((f) => f.wallId === w.id)
    if (!mine.length) return w
    const sides = { ...w.finishes[view] }
    for (const f of mine) sides[f.side] = c.finish
    return { ...w, finishes: { ...w.finishes, [view]: sides } }
  })
  return { ok: true, project: { ...p, walls }, value: null }
}

/** Revêtement du sol d'une pièce, dans une vue (le sol peut changer avec les travaux). Crée au besoin une étiquette sans nom. */
export function setRoomFloor(p: Project, polygon: Vec[], finish: Finish | null, at: Vec, view: ViewKind): Result<null> {
  const c = checkFinish(finish, 'floor', view)
  if (!c.ok) return c
  if (!pointInPolygon(at, polygon)) return fail('Le point choisi n’est pas dans la pièce.')
  const room = computeRooms(p, view).find((r) => pointInPolygon(at, r.polygon))
  if (!room) return fail('Pièce introuvable dans cette vue.')
  const labels = room.label
    ? p.roomLabels.map((l) => (l.id === room.label!.id ? { ...l, floor: c.finish } : l))
    : [...p.roomLabels, { id: nextLabelId(p.roomLabels), x: Math.round(at.x), y: Math.round(at.y), name: '', floor: c.finish, view }]
  return { ok: true, project: { ...p, roomLabels: labels }, value: null }
}

// ——— Surfaces ———

/** Repère d'un mur : nœud `a`, direction `u` (vers `b`), normale gauche. `null` si le mur est de longueur nulle. */
export function wallFrame(p: Project, wall: Wall): { a: Vec; u: Vec; left: Vec } | null {
  const a = p.nodes.find((n) => n.id === wall.a)
  const b = p.nodes.find((n) => n.id === wall.b)
  if (!a || !b || (a.x === b.x && a.y === b.y)) return null
  const u = normalize(sub(b, a))
  return { a, u, left: leftNormal(u) }
}

/** Face d'un mur à laquelle appartient un segment vertical du contour : parallèle à l'axe, à une demi-épaisseur (à 1 mm près). */
export function faceOfEdge(from: Vec, to: Vec, frame: { a: Vec; u: Vec; left: Vec }, thickness: number): WallSide | null {
  const d = sub(to, from)
  const l = Math.hypot(d.x, d.y)
  if (l < 1e-6 || Math.abs(dot(d, frame.left)) > 1e-3 * l) return null
  const off = (dot(sub(from, frame.a), frame.left) + dot(sub(to, frame.a), frame.left)) / 2
  if (Math.abs(off - thickness / 2) < 1) return 'left'
  if (Math.abs(off + thickness / 2) < 1) return 'right'
  return null
}

export type FaceKey = `${string}:${WallSide}`
export const faceKey = (wallId: string, side: WallSide): FaceKey => `${wallId}:${side}`

/**
 * Segments du plan qui forment chaque face de mur, dans une vue : les côtés du contour du mur, plus les côtés
 * des bouche-trous de jonction qui prolongent cette face (sans eux, une face longeant un raccord en T aurait un trou).
 */
export function faceSegments(p: Project, view: ViewKind): Map<FaceKey, [Vec, Vec][]> {
  const walls = wallsOfView(p, view)
  const ids = new Set(walls.map((w) => w.id))
  const outlines = computeOutlines(p, (w) => ids.has(w.id))
  const out = new Map<FaceKey, [Vec, Vec][]>()
  const push = (k: FaceKey, seg: [Vec, Vec]) => out.set(k, [...(out.get(k) ?? []), seg])
  const frames = new Map(walls.map((w) => [w.id, wallFrame(p, w)]))
  for (const w of walls) {
    const poly = outlines.walls.get(w.id)
    const frame = frames.get(w.id)
    if (!poly || !frame) continue
    for (let i = 0; i < poly.length; i++) {
      const seg: [Vec, Vec] = [poly[i]!, poly[(i + 1) % poly.length]!]
      const side = faceOfEdge(seg[0], seg[1], frame, w.thickness)
      if (side) push(faceKey(w.id, side), seg)
    }
  }
  outlines.hubs.forEach((hub, h) => {
    const node = outlines.hubNodes[h]!
    const around = walls.filter((w) => w.a === node || w.b === node)
    // Un côté collé au bout d'un mur est intérieur : il ne se voit pas.
    const near = (u: Vec, v: Vec) => Math.hypot(u.x - v.x, u.y - v.y) < 1
    const inner = (seg: [Vec, Vec]) =>
      around.some((w) => {
        const poly = outlines.walls.get(w.id) ?? []
        return poly.some((v, k) => {
          const next = poly[(k + 1) % poly.length]!
          return (near(v, seg[0]) && near(next, seg[1])) || (near(v, seg[1]) && near(next, seg[0]))
        })
      })
    for (let i = 0; i < hub.length; i++) {
      const seg: [Vec, Vec] = [hub[i]!, hub[(i + 1) % hub.length]!]
      if (inner(seg)) continue
      const owner = hubEdgeOwner(seg, around, frames)
      if (owner) push(faceKey(owner.wallId, owner.side), seg)
    }
  })
  return out
}

/** Mur et face que prolonge un côté de bouche-trou, s'il y en a un. */
export function hubEdgeOwner(seg: [Vec, Vec], around: Wall[], frames: Map<string, { a: Vec; u: Vec; left: Vec } | null>): { wallId: string; side: WallSide } | null {
  for (const w of around) {
    const frame = frames.get(w.id)
    const side = frame ? faceOfEdge(seg[0], seg[1], frame, w.thickness) : null
    if (side) return { wallId: w.id, side }
  }
  return null
}

/**
 * Surface d'une face de mur, en mm² : longueur de la face (ses segments, angles et raccords compris)
 * × hauteur du mur, moins la largeur × hauteur de chaque porte, fenêtre ou passage. Jamais négative.
 */
export function wallFaceArea(wall: Wall, openings: Project['openings'], segments: [Vec, Vec][] | undefined): number {
  const length = (segments ?? []).reduce((s, [a, b]) => s + Math.hypot(b.x - a.x, b.y - a.y), 0)
  if (length === 0) return 0
  const holes = openings.filter((o) => o.wallId === wall.id).reduce((sum, o) => sum + o.width * Math.min(o.height, wall.height), 0)
  return Math.max(0, length * wall.height - holes)
}

// ——— Budget ———

export type FinishLine = {
  kind: 'finish'
  key: string
  label: string
  /** Surface totale, en mm². */
  area: number
  /** Surface en m², pour le CSV. */
  quantity: number
  /** Prix du m², en centimes. */
  unitPrice: number | null
  amount: number | null
  /** Ce qu'il faut sélectionner pour voir la surface et saisir son prix. */
  target: { kind: 'room'; key: string; at: Vec } | { kind: 'wall'; id: string }
}

/**
 * Lignes de travaux des revêtements à poser (vue Projet) : une par sol, et une par pièce, matière et prix pour les murs.
 * Montant = arrondi(surface en mm² × prix du m² / 1 000 000), au centime, une fois par ligne.
 */
export function finishLines(p: Project): FinishLine[] {
  const view: ViewKind = 'project'
  const rooms = computeRooms(p, view)
  const lines: FinishLine[] = []
  for (const r of rooms) {
    const f = r.label?.floor
    if (!f || f.status !== 'new') continue
    const name = r.label!.name || 'pièce sans nom'
    lines.push({ kind: 'finish', key: `floor:${r.key}`, label: `Sol ${name} : ${FINISH_LABELS.floor[f.kind]!.toLowerCase()}`, area: r.area, quantity: 0, unitPrice: f.unitPrice, amount: null, target: { kind: 'room', key: r.key, at: { x: r.label!.x, y: r.label!.y } } })
  }
  const walls = wallsOfView(p, view)
  const segments = faceSegments(p, view)
  const groups = new Map<string, FinishLine>()
  for (const w of walls) {
    const sides = wallSideRooms(p, w, view, rooms)
    for (const side of SIDES) {
      const f = w.finishes.project[side]
      if (!f || f.status !== 'new') continue
      const room = sides[side]
      const where = room ? `Murs ${room.label?.name || 'pièce sans nom'}` : 'Murs extérieurs'
      const key = `wall:${room?.key ?? 'out'}:${f.kind}:${f.unitPrice ?? 'null'}`
      let g = groups.get(key)
      if (!g) {
        g = { kind: 'finish', key, label: `${where} : ${FINISH_LABELS.wall[f.kind]!.toLowerCase()}`, area: 0, quantity: 0, unitPrice: f.unitPrice, amount: null, target: { kind: 'wall', id: w.id } }
        groups.set(key, g)
      }
      g.area += wallFaceArea(w, p.openings, segments.get(faceKey(w.id, side)))
    }
  }
  lines.push(...groups.values())
  for (const l of lines) {
    l.quantity = l.area / 1e6
    l.amount = l.unitPrice === null ? null : Math.round((l.area * l.unitPrice) / 1e6)
  }
  return lines
}
