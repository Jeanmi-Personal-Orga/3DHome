/**
 * Volumes de la vue 3D (docs/DONNEES.md, « Murs en 3D »).
 * Chaque mur est découpé en blocs pleins autour de ses ouvertures : côtés, allège, linteau.
 * Pas d'opération booléenne. Tout reste en millimètres et en coordonnées du plan ;
 * `toWorld` fait le seul passage vers le repère 3D.
 */
import { dot, normalize, signedArea, sub, type Vec } from './geometry'
import { faceKey, hubEdgeOwner, wallFrame, faceOfEdge, type FaceKey } from './finishes'
import { computeOutlines } from './outline'
import { wallsOfView, type ViewKind } from './rooms'
import type { Project } from './schema'

/** Polygone du plan extrudé verticalement, de `bottom` à `top` (mm). */
export type Prism = { polygon: Vec[]; bottom: number; top: number }

/** Vitre d'une fenêtre : rectangle vertical sur l'axe du mur. */
export type Pane = { openingId: string; wallId: string; from: Vec; to: Vec; bottom: number; top: number }

export type WallSolid = { wallId: string; prisms: Prism[] }

/** `hubNodes[i]` : nœud du bouche-trou `hubs[i]`. */
export type Solids = { walls: WallSolid[]; hubs: Prism[]; hubNodes: string[]; panes: Pane[] }

/** Garde la partie du polygone convexe où `s(p) = dot(p − origin, dir)` est entre `lo` et `hi`. */
export function clipAlong(poly: Vec[], origin: Vec, dir: Vec, lo: number, hi: number): Vec[] {
  const s = (p: Vec) => dot(sub(p, origin), dir)
  const cut = (pts: Vec[], keep: (v: number) => number): Vec[] => {
    const out: Vec[] = []
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!
      const q = pts[(i + 1) % pts.length]!
      const kp = keep(s(p))
      const kq = keep(s(q))
      if (kp >= 0) out.push(p)
      if ((kp >= 0) !== (kq >= 0)) {
        const t = kp / (kp - kq)
        out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t })
      }
    }
    return out
  }
  let pts = poly
  if (lo > -Infinity) pts = cut(pts, (v) => v - lo)
  if (hi < Infinity) pts = cut(pts, (v) => hi - v)
  return pts.length >= 3 && Math.abs(signedArea(pts)) > 1 ? pts : []
}

/** Murs, bouche-trous d'angle et vitres de la vue demandée. */
export function computeSolids(p: Project, view: ViewKind): Solids {
  const walls = wallsOfView(p, view)
  const ids = new Set(walls.map((w) => w.id))
  const outlines = computeOutlines(p, (w) => ids.has(w.id))
  const nodes = new Map(p.nodes.map((n) => [n.id, n]))
  const solids: WallSolid[] = []
  const panes: Pane[] = []

  for (const w of walls) {
    const poly = outlines.walls.get(w.id)
    if (!poly) continue
    const a = nodes.get(w.a)!
    const u = normalize(sub(nodes.get(w.b)!, a))
    const at = (s: number): Vec => ({ x: a.x + u.x * s, y: a.y + u.y * s })
    const prisms: Prism[] = []
    const push = (lo: number, hi: number, bottom: number, top: number) => {
      if (top <= bottom || hi <= lo) return
      const piece = clipAlong(poly, a, u, lo, hi)
      if (piece.length) prisms.push({ polygon: piece, bottom, top })
    }
    let prev = -Infinity
    const openings = p.openings.filter((o) => o.wallId === w.id).sort((x, y) => x.offset - y.offset)
    for (const o of openings) {
      const end = o.offset + o.width
      push(prev, o.offset, 0, w.height)
      push(o.offset, end, 0, o.sill) // allège
      push(o.offset, end, o.sill + o.height, w.height) // linteau
      if (o.kind === 'window') panes.push({ openingId: o.id, wallId: w.id, from: at(o.offset), to: at(end), bottom: o.sill, top: o.sill + o.height })
      prev = end
    }
    push(prev, Infinity, 0, w.height)
    solids.push({ wallId: w.id, prisms })
  }

  const heightAt = (nodeId: string) => Math.max(...walls.filter((w) => w.a === nodeId || w.b === nodeId).map((w) => w.height))
  const hubs = outlines.hubs.map((polygon, i) => ({ polygon, bottom: 0, top: heightAt(outlines.hubNodes[i]!) }))
  return { walls: solids, hubs, hubNodes: outlines.hubNodes, panes }
}

/**
 * Repère 3D : x du plan → x, y du plan → z, hauteur → y ; en mètres.
 * Vu d'au-dessus (caméra en +y, haut de l'écran vers −z), le plan apparaît tel qu'il est dessiné, sans miroir.
 */
export function toWorld(v: Vec, height: number): [number, number, number] {
  return [v.x / 1000, height / 1000, v.y / 1000]
}

/**
 * Triangles d'un prisme (9 nombres par triangle), faces tournées vers l'extérieur.
 * `caps` reçoit le dessus et le dessous, `sides` les faces verticales.
 */
export function prismTriangles(prism: Prism): { sides: number[]; caps: number[] } {
  // Dans ce repère, un polygone de signedArea négative donne un dessus tourné vers +y.
  const poly = signedArea(prism.polygon) < 0 ? prism.polygon : [...prism.polygon].reverse()
  const sides: number[] = []
  const caps: number[] = []
  const B = poly.map((v) => toWorld(v, prism.bottom))
  const T = poly.map((v) => toWorld(v, prism.top))
  // Éventail depuis le centre : convient aux blocs de mur (convexes) et aux bouche-trous (étoilés autour du nœud).
  const c = { x: poly.reduce((s, v) => s + v.x, 0) / poly.length, y: poly.reduce((s, v) => s + v.y, 0) / poly.length }
  const cT = toWorld(c, prism.top)
  const cB = toWorld(c, prism.bottom)
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length
    caps.push(...cT, ...T[i]!, ...T[j]!)
    caps.push(...cB, ...B[j]!, ...B[i]!)
  }
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length
    sides.push(...B[i]!, ...B[j]!, ...T[j]!)
    sides.push(...B[i]!, ...T[j]!, ...T[i]!)
  }
  return { sides, caps }
}

/** Triangles d'une face (9 nombres par triangle) et coordonnées de texture en mètres (6 nombres par triangle). */
export type SurfaceBuffers = { position: number[]; uv: number[] }

/** Surfaces à peindre séparément : chaque face de mur, le reste des côtés (bouts de mur), le dessus et le dessous. */
export type Surfaces = { faces: Map<FaceKey, SurfaceBuffers>; plain: number[]; caps: number[] }

type Frame = { a: Vec; u: Vec; left: Vec }

/**
 * Range les faces verticales de prismes par face de mur (`classify` dit à quelle face, et dans quel repère, appartient
 * chaque côté du polygone). Coordonnées de texture : distance le long du mur et hauteur, en mètres, pour que le
 * motif d'une face continue d'un bloc à l'autre (autour d'une fenêtre, d'un mur à son raccord).
 */
function splitPrisms(prisms: Prism[], classify: (from: Vec, to: Vec) => { key: FaceKey; frame: Frame } | null): Surfaces {
  const out: Surfaces = { faces: new Map(), plain: [], caps: [] }
  for (const prism of prisms) {
    const t = prismTriangles(prism)
    out.caps.push(...t.caps)
    const poly = signedArea(prism.polygon) < 0 ? prism.polygon : [...prism.polygon].reverse()
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]!
      const q = poly[(i + 1) % poly.length]!
      const tri = t.sides.slice(i * 18, i * 18 + 18)
      const c = classify(p, q)
      if (!c) {
        out.plain.push(...tri)
        continue
      }
      let buf = out.faces.get(c.key)
      if (!buf) out.faces.set(c.key, (buf = { position: [], uv: [] }))
      buf.position.push(...tri)
      const s = (v: Vec) => dot(sub(v, c.frame.a), c.frame.u) / 1000
      const [sp, sq] = [s(p), s(q)]
      const [b, h] = [prism.bottom / 1000, prism.top / 1000]
      // Même ordre que prismTriangles : (Bp, Bq, Tq) puis (Bp, Tq, Tp).
      buf.uv.push(sp, b, sq, b, sq, h, sp, b, sq, h, sp, h)
    }
  }
  return out
}

/** Surfaces d'un mur de la vue 3D. */
export function wallSurfaces(p: Project, solid: WallSolid): Surfaces {
  const wall = p.walls.find((w) => w.id === solid.wallId)
  const frame = wall ? wallFrame(p, wall) : null
  return splitPrisms(solid.prisms, (from, to) => {
    const side = wall && frame ? faceOfEdge(from, to, frame, wall.thickness) : null
    return side && frame ? { key: faceKey(wall!.id, side), frame } : null
  })
}

/** Surfaces des bouche-trous : un côté qui prolonge la face d'un mur prend le revêtement de cette face. */
export function hubSurfaces(p: Project, view: ViewKind, solids: Solids): Surfaces {
  const walls = wallsOfView(p, view)
  const frames = new Map(walls.map((w) => [w.id, wallFrame(p, w)]))
  const all: Surfaces = { faces: new Map(), plain: [], caps: [] }
  solids.hubs.forEach((hub, i) => {
    const node = solids.hubNodes[i]
    const around = walls.filter((w) => w.a === node || w.b === node)
    const part = splitPrisms([hub], (from, to) => {
      const owner = hubEdgeOwner([from, to], around, frames)
      const frame = owner ? frames.get(owner.wallId) : null
      return owner && frame ? { key: faceKey(owner.wallId, owner.side), frame } : null
    })
    all.plain.push(...part.plain)
    all.caps.push(...part.caps)
    for (const [k, b] of part.faces) {
      const buf = all.faces.get(k) ?? { position: [], uv: [] }
      buf.position.push(...b.position)
      buf.uv.push(...b.uv)
      all.faces.set(k, buf)
    }
  })
  return all
}
