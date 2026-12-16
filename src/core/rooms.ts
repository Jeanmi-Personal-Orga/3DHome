/**
 * Pièces et surfaces (docs/DONNEES.md, « Pièces »).
 * 1. Murs de l'état affiché. 2. Branches mortes retirées pour la recherche des boucles.
 * 3. Faces du graphe plan, face extérieure écartée.
 * 4. Surface = polygone de la face moins l'emprise réelle de tous les murs (branches mortes comprises).
 * 5. Nom : premier RoomLabel de la même vue situé dans la pièce.
 * Ce n'est pas une surface « loi Carrez ».
 */
import { angleDeg, cross, signedArea, sub, type Vec } from './geometry'
import { computeOutlines } from './outline'
import type { Project, RoomLabel, Wall } from './schema'

export type ViewKind = 'existing' | 'project'

export type Room = {
  /** Clé stable : identifiants des nœuds du contour, triés. */
  key: string
  /** Contour sur l'axe des murs, sens positif. */
  polygon: Vec[]
  /** Surface intérieure au sol, en mm² (non arrondie). */
  area: number
  label: RoomLabel | null
  /** Autres étiquettes présentes dans la pièce (après une fusion) : conservées, non affichées. */
  extraLabels: RoomLabel[]
  /** Point où afficher le nom et la surface. */
  anchor: Vec
}

export function wallsOfView(p: Project, view: ViewKind): Wall[] {
  return p.walls.filter((w) => (view === 'existing' ? w.status !== 'new' : w.status !== 'demolished'))
}

/** Le point est-il dans le polygone ? (règle pair-impair) */
export function pointInPolygon(pt: Vec, poly: Vec[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!
    const b = poly[j]!
    if (a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

/** Découpe d'un polygone quelconque par un polygone convexe de sens positif (Sutherland-Hodgman). */
function clipByConvex(subject: Vec[], clip: Vec[]): Vec[] {
  let out = subject
  for (let i = 0; i < clip.length && out.length; i++) {
    const a = clip[i]!
    const b = clip[(i + 1) % clip.length]!
    const edge = sub(b, a)
    const inside = (p: Vec) => cross(edge, sub(p, a)) >= 0
    const input = out
    out = []
    for (let j = 0; j < input.length; j++) {
      const cur = input[j]!
      const prev = input[(j - 1 + input.length) % input.length]!
      const cin = inside(cur)
      const pin = inside(prev)
      if (cin !== pin) {
        const d = sub(cur, prev)
        const den = cross(edge, d)
        if (den !== 0) {
          const t = cross(edge, sub(a, prev)) / den
          out.push({ x: prev.x + d.x * t, y: prev.y + d.y * t })
        }
      }
      if (cin) out.push(cur)
    }
  }
  return out
}

/**
 * Aire de l'intersection entre `face` (sens positif, éventuellement concave) et un polygone simple quelconque.
 * Le polygone est décomposé en triangles en éventail, comptés avec leur signe : la somme est exacte
 * même si le polygone n'est pas convexe.
 */
export function intersectionArea(face: Vec[], poly: Vec[]): number {
  if (poly.length < 3) return 0
  const o = poly[0]!
  let total = 0
  for (let i = 1; i + 1 < poly.length; i++) {
    const tri = [o, poly[i]!, poly[i + 1]!]
    const s = signedArea(tri)
    if (Math.abs(s) < 1e-9) continue
    const ccw = s > 0 ? tri : [tri[0]!, tri[2]!, tri[1]!]
    const clipped = clipByConvex(face, ccw)
    if (clipped.length >= 3) total += Math.sign(s) * signedArea(clipped)
  }
  // Un polygone parcouru dans l'autre sens donne une somme négative : l'aire, elle, est toujours positive.
  return signedArea(poly) < 0 ? -total : total
}

/** Retire de façon répétée les murs qui finissent en cul-de-sac. */
function withoutDeadBranches(walls: Wall[]): Wall[] {
  let cur = walls
  for (;;) {
    const degree = new Map<string, number>()
    for (const w of cur) {
      degree.set(w.a, (degree.get(w.a) ?? 0) + 1)
      degree.set(w.b, (degree.get(w.b) ?? 0) + 1)
    }
    const next = cur.filter((w) => degree.get(w.a)! > 1 && degree.get(w.b)! > 1)
    if (next.length === cur.length) return next
    cur = next
  }
}

/** Faces bornées du graphe plan, chacune comme liste de nœuds dans le sens positif. */
function boundedFaces(p: Project, walls: Wall[]): string[][] {
  const pos = new Map(p.nodes.map((n) => [n.id, n]))
  const out = new Map<string, { to: string; angle: number }[]>()
  for (const w of walls) {
    const a = pos.get(w.a)!
    const b = pos.get(w.b)!
    ;(out.get(w.a) ?? out.set(w.a, []).get(w.a)!).push({ to: w.b, angle: angleDeg(sub(b, a)) })
    ;(out.get(w.b) ?? out.set(w.b, []).get(w.b)!).push({ to: w.a, angle: angleDeg(sub(a, b)) })
  }
  for (const list of out.values()) list.sort((u, v) => u.angle - v.angle)

  const visited = new Set<string>()
  const faces: string[][] = []
  for (const [from, list] of out) {
    for (const e of list) {
      const startKey = `${from}>${e.to}`
      if (visited.has(startKey)) continue
      const face: string[] = []
      let u = from
      let v = e.to
      for (let guard = 0; guard < 100000; guard++) {
        const key = `${u}>${v}`
        if (visited.has(key)) break
        visited.add(key)
        face.push(u)
        // À l'arrivée en v, on repart par l'arête juste avant le retour (v → u) dans l'ordre des angles.
        const around = out.get(v)!
        const back = around.findIndex((x) => x.to === u)
        const nxt = around[(back - 1 + around.length) % around.length]!
        u = v
        v = nxt.to
      }
      const poly = face.map((id) => pos.get(id)!)
      if (signedArea(poly) > 1e-6) faces.push(face)
    }
  }
  return faces
}

export function computeRooms(p: Project, view: ViewKind): Room[] {
  const walls = wallsOfView(p, view)
  const included = new Set(walls.map((w) => w.id))
  const outlines = computeOutlines(p, (w) => included.has(w.id))
  const footprints = [...outlines.walls.values(), ...outlines.hubs]
  const pos = new Map(p.nodes.map((n) => [n.id, n]))
  const labels = p.roomLabels.filter((l) => l.view === view)

  const obstacles = walls.map((w) => ({ a: pos.get(w.a)!, b: pos.get(w.b)!, half: w.thickness / 2 }))
  return boundedFaces(p, withoutDeadBranches(walls)).map((ids) => {
    const polygon = ids.map((id) => {
      const n = pos.get(id)!
      return { x: n.x, y: n.y }
    })
    let area = signedArea(polygon)
    for (const f of footprints) area -= intersectionArea(polygon, f)
    const inside = labels.filter((l) => pointInPolygon(l, polygon))
    const label = inside[0] ?? null
    return {
      key: [...ids].sort().join(','),
      polygon,
      area,
      label,
      extraLabels: inside.slice(1),
      anchor: label ? { x: label.x, y: label.y } : labelPoint(polygon, obstacles),
    }
  })
}

type Obstacle = { a: Vec; b: Vec; half: number }

function segDist(p: Vec, a: Vec, b: Vec): number {
  const ab = sub(b, a)
  const l2 = ab.x * ab.x + ab.y * ab.y
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / l2))
  return Math.hypot(p.x - (a.x + ab.x * t), p.y - (a.y + ab.y * t))
}

/**
 * Où écrire le nom d'une pièce : le point intérieur le plus éloigné des murs (cloisons comprises),
 * cherché sur une grille puis affiné. Déterministe.
 */
export function labelPoint(poly: Vec[], obstacles: Obstacle[]): Vec {
  const score = (pt: Vec) => {
    if (!pointInPolygon(pt, poly)) return -Infinity
    let d = Infinity
    for (const o of obstacles) d = Math.min(d, segDist(pt, o.a, o.b) - o.half)
    return d
  }
  const xs = poly.map((v) => v.x)
  const ys = poly.map((v) => v.y)
  let best = interiorPoint(poly)
  let bestScore = score(best)
  let [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  for (let round = 0; round < 3; round++) {
    const N = 16
    for (let i = 0; i <= N; i++)
      for (let j = 0; j <= N; j++) {
        const pt = { x: minX + ((maxX - minX) * i) / N, y: minY + ((maxY - minY) * j) / N }
        const sc = score(pt)
        if (sc > bestScore + 1e-6) {
          best = pt
          bestScore = sc
        }
      }
    const w = (maxX - minX) / 8
    const h = (maxY - minY) / 8
    ;[minX, maxX, minY, maxY] = [best.x - w, best.x + w, best.y - h, best.y + h]
  }
  return { x: Math.round(best.x), y: Math.round(best.y) }
}

/** Un point à l'intérieur du polygone, au milieu du plus large segment horizontal qui le traverse à mi-hauteur. */
export function interiorPoint(poly: Vec[]): Vec {
  const ys = poly.map((v) => v.y)
  const y = (Math.min(...ys) + Math.max(...ys)) / 2 + 0.5
  const xs: number[] = []
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!
    const b = poly[j]!
    if (a.y > y !== b.y > y) xs.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y))
  }
  xs.sort((u, v) => u - v)
  let best = { x: poly[0]!.x, y }
  let width = -1
  for (let i = 0; i + 1 < xs.length; i += 2) {
    if (xs[i + 1]! - xs[i]! > width) {
      width = xs[i + 1]! - xs[i]!
      best = { x: (xs[i]! + xs[i + 1]!) / 2, y }
    }
  }
  return best
}

/** Extrémités libres (murs qui ne rejoignent rien) : la plus proche d'un autre mur est sans doute un oubli. */
export function freeEnds(p: Project, view: ViewKind): { nodeId: string; gap: number }[] {
  const walls = wallsOfView(p, view)
  const degree = new Map<string, number>()
  for (const w of walls) {
    degree.set(w.a, (degree.get(w.a) ?? 0) + 1)
    degree.set(w.b, (degree.get(w.b) ?? 0) + 1)
  }
  const pos = new Map(p.nodes.map((n) => [n.id, n]))
  const res: { nodeId: string; gap: number }[] = []
  for (const [id, d] of degree) {
    if (d !== 1) continue
    const n = pos.get(id)!
    let gap = Infinity
    for (const w of walls) {
      if (w.a === id || w.b === id) continue
      const a = pos.get(w.a)!
      const b = pos.get(w.b)!
      const ab = sub(b, a)
      const l2 = ab.x * ab.x + ab.y * ab.y
      const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((n.x - a.x) * ab.x + (n.y - a.y) * ab.y) / l2))
      gap = Math.min(gap, Math.hypot(n.x - (a.x + ab.x * t), n.y - (a.y + ab.y * t)))
    }
    res.push({ nodeId: id, gap })
  }
  return res.sort((u, v) => u.gap - v.gap)
}

/**
 * Nomme une pièce. Le nom est écrit dans les deux vues (Existant et Projet) : tant que la pièce
 * existe dans une vue, son étiquette y est mise à jour, ou créée au point `at`.
 */
export function setRoomName(p: Project, polygon: Vec[], name: string, at: Vec): { ok: true; project: Project; value: null } | { ok: false; reason: string } {
  const clean = name.trim()
  if (!clean) return { ok: false, reason: 'Le nom ne peut pas être vide.' }
  if (!pointInPolygon(at, polygon)) return { ok: false, reason: 'Le point choisi n’est pas dans la pièce.' }
  let labels = p.roomLabels
  for (const view of ['existing', 'project'] as const) {
    const room = computeRooms({ ...p, roomLabels: labels }, view).find((r) => pointInPolygon(at, r.polygon))
    if (!room) continue
    if (room.label) {
      const id = room.label.id
      labels = labels.map((l) => (l.id === id ? { ...l, name: clean } : l))
    } else {
      const id = nextLabelId(labels)
      labels = [...labels, { id, x: Math.round(at.x), y: Math.round(at.y), name: clean, floorColor: null, view }]
    }
  }
  return { ok: true, project: { ...p, roomLabels: labels }, value: null }
}

/** Couleur du sol d'une pièce, dans une seule vue (le sol peut changer avec les travaux). `null` : couleur par défaut. */
export function setRoomFloorColor(
  p: Project,
  polygon: Vec[],
  color: string | null,
  at: Vec,
  view: ViewKind,
): { ok: true; project: Project; value: null } | { ok: false; reason: string } {
  if (color !== null && !/^#[0-9a-f]{6}$/i.test(color)) return { ok: false, reason: 'Couleur invalide.' }
  if (!pointInPolygon(at, polygon)) return { ok: false, reason: 'Le point choisi n’est pas dans la pièce.' }
  const room = computeRooms(p, view).find((r) => pointInPolygon(at, r.polygon))
  if (!room) return { ok: false, reason: 'Pièce introuvable dans cette vue.' }
  const labels = room.label
    ? p.roomLabels.map((l) => (l.id === room.label!.id ? { ...l, floorColor: color } : l))
    : [...p.roomLabels, { id: nextLabelId(p.roomLabels), x: Math.round(at.x), y: Math.round(at.y), name: '', floorColor: color, view }]
  return { ok: true, project: { ...p, roomLabels: labels }, value: null }
}

function nextLabelId(labels: RoomLabel[]): string {
  let max = 0
  for (const l of labels) {
    const m = /^r(\d+)$/.exec(l.id)
    if (m) max = Math.max(max, Number(m[1]))
  }
  return `r${max + 1}`
}
