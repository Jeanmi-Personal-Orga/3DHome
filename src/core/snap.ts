/** Accrochage pendant le tracé : extrémités, murs, angles de 45° (docs/SPEC.md, « Plan 2D »). */
import { add, dist, lineIntersection, normalize, projectOnSegment, roundVec, scale, sub, type Vec } from './geometry'
import type { Project } from './schema'

export type SnapKind = 'node' | 'wall' | 'angle' | 'free'
export type Snap = { point: Vec; kind: SnapKind; nodeId?: string; wallId?: string }

export type SnapOptions = {
  /** Point de départ du mur en cours, pour l'accrochage aux angles. */
  from?: Vec
  /** Rayon d'accrochage, en mm (dépend du zoom). */
  tolerance: number
  /** Alt maintenu : aucun accrochage. */
  disabled?: boolean
  /** Écart maximal, en degrés, pour s'accrocher à un multiple de 45°. */
  angleTolerance?: number
  /** Nœud en cours de déplacement : ni lui ni ses murs ne servent d'accroche. */
  ignoreNodeId?: string
}

/** Direction accrochée au multiple de 45° le plus proche, si l'écart est assez faible. */
export function snapDirection(d: Vec, angleTolerance = 7): { dir: Vec; snapped: boolean } {
  const a = Math.atan2(d.y, d.x)
  const step = Math.PI / 4
  const r = Math.round(a / step) * step
  if (Math.abs(a - r) <= (angleTolerance * Math.PI) / 180) {
    // Valeurs exactes pour les axes, pour éviter 3999,9999 mm.
    const c = Math.round(Math.cos(r) * 1e12) / 1e12
    const s = Math.round(Math.sin(r) * 1e12) / 1e12
    return { dir: { x: c, y: s }, snapped: true }
  }
  return { dir: normalize(d), snapped: false }
}

export function snapPoint(p: Project, cursor: Vec, opts: SnapOptions): Snap {
  if (opts.disabled) return { point: roundVec(cursor), kind: 'free' }
  const tol = opts.tolerance
  const ign = opts.ignoreNodeId
  const active = p.walls.filter((w) => w.status !== 'demolished' && w.a !== ign && w.b !== ign)
  const usedNodes = new Set(active.flatMap((w) => [w.a, w.b]))
  if (ign) usedNodes.delete(ign)

  // 1. Extrémités de murs.
  let best: { id: string; d: number; pt: Vec } | null = null
  for (const n of p.nodes) {
    if (!usedNodes.has(n.id)) continue
    const d = dist(n, cursor)
    if (d <= tol && (!best || d < best.d)) best = { id: n.id, d, pt: { x: n.x, y: n.y } }
  }
  if (best) return { point: best.pt, kind: 'node', nodeId: best.id }

  // 2. Direction accrochée à 45° depuis le point de départ.
  let guided: Vec | null = null
  let dir: Vec | null = null
  if (opts.from && dist(opts.from, cursor) > 0) {
    const s = snapDirection(sub(cursor, opts.from), opts.angleTolerance)
    if (s.snapped) {
      dir = s.dir
      const along = Math.max(0, (cursor.x - opts.from.x) * dir.x + (cursor.y - opts.from.y) * dir.y)
      guided = add(opts.from, scale(dir, along))
    }
  }

  // 3. Le long d'un mur ; si l'angle est aussi accroché, on prend leur intersection.
  const pos = new Map(p.nodes.map((n) => [n.id, n]))
  let wallSnap: Snap | null = null
  let wallD = tol
  for (const w of active) {
    const a = pos.get(w.a)!
    const b = pos.get(w.b)!
    const pr = projectOnSegment(cursor, a, b)
    if (pr.distance > wallD) continue
    let pt = pr.point
    if (opts.from && dir) {
      const x = lineIntersection(opts.from, dir, a, sub(b, a))
      if (x && dist(x, cursor) <= tol && projectOnSegment(x, a, b).distance < 0.5) pt = x
    }
    wallD = pr.distance
    wallSnap = { point: roundVec(pt), kind: 'wall', wallId: w.id }
  }
  if (wallSnap) return wallSnap
  if (guided) return { point: roundVec(guided), kind: 'angle' }
  return { point: roundVec(cursor), kind: 'free' }
}

/** Point à une distance exacte de `from`, dans la direction du curseur (accrochée à 45° si proche). */
export function pointAtDistance(from: Vec, cursor: Vec, length: number, snapAngles = true): Vec {
  const d = sub(cursor, from)
  const dir = dist(from, cursor) === 0 ? { x: 1, y: 0 } : snapAngles ? snapDirection(d).dir : normalize(d)
  return roundVec(add(from, scale(dir, length)))
}
