/** Géométrie plane pure. Coordonnées en millimètres, x vers la droite, y vers le bas. */

export type Vec = { x: number; y: number }

export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y })
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y })
export const scale = (a: Vec, k: number): Vec => ({ x: a.x * k, y: a.y * k })
export const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y
export const cross = (a: Vec, b: Vec): number => a.x * b.y - a.y * b.x
export const len = (a: Vec): number => Math.hypot(a.x, a.y)
export const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y)
export const roundVec = (a: Vec): Vec => ({ x: Math.round(a.x), y: Math.round(a.y) })

export function normalize(a: Vec): Vec {
  const l = len(a)
  return l === 0 ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l }
}

/** Normale « gauche » d'une direction : rotation de +90° dans le repère du plan. */
export const leftNormal = (d: Vec): Vec => ({ x: -d.y, y: d.x })

/** Projection d'un point sur le segment [a, b] : paramètre t (0..1), point projeté et distance. */
export function projectOnSegment(p: Vec, a: Vec, b: Vec): { t: number; point: Vec; distance: number } {
  const ab = sub(b, a)
  const l2 = dot(ab, ab)
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2))
  const point = add(a, scale(ab, t))
  return { t, point, distance: dist(p, point) }
}

/** Intersection de deux segments. Renvoie les paramètres t (sur ab) et u (sur cd), ou null si parallèles ou disjoints. */
export function segmentIntersection(a: Vec, b: Vec, c: Vec, d: Vec): { t: number; u: number; point: Vec } | null {
  const r = sub(b, a)
  const s = sub(d, c)
  const den = cross(r, s)
  if (Math.abs(den) < 1e-9) return null
  const ca = sub(c, a)
  const t = cross(ca, s) / den
  const u = cross(ca, r) / den
  const eps = 1e-9
  if (t < -eps || t > 1 + eps || u < -eps || u > 1 + eps) return null
  return { t, u, point: add(a, scale(r, t)) }
}

/** Intersection de deux droites (point + direction), ou null si parallèles. */
export function lineIntersection(p: Vec, d: Vec, q: Vec, e: Vec): Vec | null {
  const den = cross(d, e)
  if (Math.abs(den) < 1e-9) return null
  const t = cross(sub(q, p), e) / den
  return add(p, scale(d, t))
}

/** Aire signée d'un polygone (formule du lacet). Positive si les sommets tournent dans le sens des aiguilles dans un repère y vers le bas. */
export function signedArea(poly: Vec[]): number {
  let s = 0
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!
    const q = poly[(i + 1) % poly.length]!
    s += p.x * q.y - q.x * p.y
  }
  return s / 2
}

/** Angle d'une direction en degrés, de 0 à 360. */
export function angleDeg(d: Vec): number {
  const a = (Math.atan2(d.y, d.x) * 180) / Math.PI
  return a < 0 ? a + 360 : a
}
