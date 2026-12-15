/**
 * Contour des murs (docs/DONNEES.md, « Contour des murs »).
 * Le mur est centré sur son axe. Aux angles, les faces sont prolongées jusqu'à leur intersection (onglet),
 * limitée à 4 fois l'épaisseur ; au-delà, le mur se termine en biseau.
 */
import { add, angleDeg, dist, leftNormal, lineIntersection, normalize, scale, sub, type Vec } from './geometry'
import type { Project, Wall } from './schema'

export const MITER_LIMIT = 4

type End = { wall: Wall; dir: Vec; half: number; angle: number }
type Corners = { left: Vec; right: Vec }

export type WallOutlines = {
  /**
   * Polygone de chaque mur : coin droit en a, coin gauche en b, coin droit en b, coin gauche en a.
   * Les murs et les bouche-trous ne se chevauchent pas : la somme de leurs aires est l'emprise totale.
   */
  walls: Map<string, Vec[]>
  /** Petits polygones qui comblent le centre des jonctions de trois murs ou plus. */
  hubs: Vec[][]
  /** Nœud de chaque bouche-trou, dans le même ordre que `hubs`. */
  hubNodes: string[]
}

export function computeOutlines(p: Project, include: (w: Wall) => boolean): WallOutlines {
  const walls = p.walls.filter(include)
  const pos = new Map(p.nodes.map((n) => [n.id, { x: n.x, y: n.y }]))
  const ends = new Map<string, End[]>()
  for (const w of walls) {
    const a = pos.get(w.a)
    const b = pos.get(w.b)
    if (!a || !b || dist(a, b) === 0) continue
    const d = normalize(sub(b, a))
    const push = (nodeId: string, dir: Vec) => {
      const list = ends.get(nodeId) ?? []
      list.push({ wall: w, dir, half: w.thickness / 2, angle: angleDeg(dir) })
      ends.set(nodeId, list)
    }
    push(w.a, d)
    push(w.b, scale(d, -1))
  }

  // Coins de chaque extrémité de mur, nœud par nœud.
  const corners = new Map<string, Corners>() // clé : `${wallId}@${nodeId}`
  const hubs: Vec[][] = []
  const hubNodes: string[] = []
  for (const [nodeId, list] of ends) {
    const n = pos.get(nodeId)!
    list.sort((u, v) => u.angle - v.angle)
    const ring: Vec[] = []
    list.forEach((e, i) => {
      const L = leftNormal(e.dir)
      const ownLeft = add(n, scale(L, e.half))
      const ownRight = add(n, scale(L, -e.half))
      let left = ownLeft
      let right = ownRight
      if (list.length > 1) {
        const next = list[(i + 1) % list.length]!
        const prev = list[(i - 1 + list.length) % list.length]!
        // Face gauche de ce mur contre face droite du voisin suivant (sens des angles croissants).
        const nextRight = add(n, scale(leftNormal(next.dir), -next.half))
        const l = lineIntersection(ownLeft, e.dir, nextRight, next.dir)
        const limit = MITER_LIMIT * Math.max(e.half, next.half) * 2
        if (l && dist(l, n) <= limit) left = l
        const prevLeft = add(n, scale(leftNormal(prev.dir), prev.half))
        const r = lineIntersection(ownRight, e.dir, prevLeft, prev.dir)
        const limitR = MITER_LIMIT * Math.max(e.half, prev.half) * 2
        if (r && dist(r, n) <= limitR) right = r
      }
      corners.set(`${e.wall.id}@${nodeId}`, { left, right })
      ring.push(right, left)
    })
    if (list.length >= 3) {
      hubs.push(ring)
      hubNodes.push(nodeId)
    }
  }

  const out = new Map<string, Vec[]>()
  for (const w of walls) {
    const ca = corners.get(`${w.id}@${w.a}`)
    const cb = corners.get(`${w.id}@${w.b}`)
    if (!ca || !cb) continue
    out.set(w.id, [ca.right, cb.left, cb.right, ca.left])
  }
  return { walls: out, hubs, hubNodes }
}
