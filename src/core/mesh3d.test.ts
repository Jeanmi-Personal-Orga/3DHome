import { describe, expect, it } from 'vitest'
import fixture from '../../fixtures/appartement-test.json'
import { dot, normalize, signedArea } from './geometry'
import { computeSolids, prismTriangles, toWorld, type Prism } from './mesh3d'
import { addOpening } from './openings'
import { computeOutlines } from './outline'
import { createEmptyProject, parseProject, type Project } from './schema'
import { addWall, type WallProps } from './walls'

const load = (): Project => {
  const r = parseProject(fixture)
  if (!r.ok) throw new Error(r.errors.join('\n'))
  return r.project
}
const props: WallProps = { thickness: 200, height: 2500, status: 'existing', structure: 'unknown' }
const volume = (prisms: Prism[]) => prisms.reduce((s, q) => s + Math.abs(signedArea(q.polygon)) * (q.top - q.bottom), 0)

describe('volumes des murs', () => {
  it('chaque ouverture retire exactement largeur × épaisseur × hauteur', () => {
    const p = load()
    const { walls } = computeSolids(p, 'existing')
    const outlines = computeOutlines(p, () => true)
    for (const w of p.walls) {
      const full = Math.abs(signedArea(outlines.walls.get(w.id)!)) * w.height
      const holes = p.openings.filter((o) => o.wallId === w.id).reduce((s, o) => s + o.width * w.thickness * o.height, 0)
      const solid = walls.find((x) => x.wallId === w.id)!
      expect(volume(solid.prisms)).toBeCloseTo(full - holes, 0)
    }
  })

  it('une porte donne deux côtés pleins et un linteau, sans allège', () => {
    // o2 sur w8 (x = 5000, de y = 0 à 4000) : de 2900 à 3730, hauteur 2040 sous un mur de 2500.
    const w8 = computeSolids(load(), 'existing').walls.find((x) => x.wallId === 'w8')!
    expect(w8.prisms.map((q) => [q.bottom, q.top])).toEqual([
      [0, 2500],
      [2040, 2500],
      [0, 2500],
    ])
    const lintel = w8.prisms[1]!.polygon
    expect(Math.min(...lintel.map((v) => v.y))).toBeCloseTo(2900)
    expect(Math.max(...lintel.map((v) => v.y))).toBeCloseTo(3730)
    expect(Math.min(...lintel.map((v) => v.x))).toBeCloseTo(4950)
    expect(Math.max(...lintel.map((v) => v.x))).toBeCloseTo(5050)
  })

  it('une fenêtre donne une allège, un linteau et une vitre au bon endroit', () => {
    // o4 sur w1 (y = 0, de x = 0 à 5000) : de 1600 à 3400, allège 900, hauteur 1250.
    const s = computeSolids(load(), 'existing')
    const w1 = s.walls.find((x) => x.wallId === 'w1')!
    expect(w1.prisms.map((q) => [q.bottom, q.top])).toEqual([
      [0, 2500],
      [0, 900],
      [2150, 2500],
      [0, 2500],
    ])
    expect(s.panes.find((x) => x.openingId === 'o4')).toMatchObject({ from: { x: 1600, y: 0 }, to: { x: 3400, y: 0 }, bottom: 900, top: 2150 })
  })

  it('sur un mur en biais, l’ouverture est percée le long de son axe', () => {
    let p = createEmptyProject('t', 'Test', '2026-12-15T10:00:00.000Z')
    const added = addWall(p, { x: 0, y: 0 }, { x: 3000, y: 4000 }, props)
    if (!added.ok) throw new Error(added.reason)
    p = added.project
    const r = addOpening(p, p.walls[0]!.id, 'door', 2000)
    if (!r.ok) throw new Error(r.reason)
    p = r.project
    const o = p.openings[0]!
    const [solid] = computeSolids(p, 'existing').walls
    const lintel = solid!.prisms.find((q) => q.bottom > 0)!
    const u = normalize({ x: 3000, y: 4000 })
    for (const v of lintel.polygon) {
      const along = dot(v, u)
      const across = dot(v, { x: -u.y, y: u.x })
      expect(along).toBeGreaterThan(o.offset - 0.001)
      expect(along).toBeLessThan(o.offset + o.width + 0.001)
      expect(Math.abs(across)).toBeLessThan(100.001)
    }
    expect(Math.abs(signedArea(lintel.polygon))).toBeCloseTo(o.width * 200, 3)
  })

  it('les jonctions de trois murs ou plus sont comblées à la hauteur des murs', () => {
    const { hubs } = computeSolids(load(), 'existing')
    expect(hubs).toHaveLength(4)
    for (const h of hubs) expect([h.bottom, h.top]).toEqual([0, 2500])
  })

  it('un mur démoli disparaît de la vue Projet', () => {
    const p = load()
    const q = { ...p, walls: p.walls.map((w) => (w.id === 'w8' ? { ...w, status: 'demolished' as const } : w)) }
    expect(computeSolids(q, 'project').walls.map((w) => w.wallId)).not.toContain('w8')
    expect(computeSolids(q, 'existing').walls.map((w) => w.wallId)).toContain('w8')
  })
})

describe('repère 3D', () => {
  it('le plan n’est pas en miroir : x reste x, y du plan devient z, en mètres', () => {
    expect(toWorld({ x: 1000, y: 2000 }, 2500)).toEqual([1, 2.5, 2])
  })

  it('toutes les faces regardent vers l’extérieur, quel que soit le sens du polygone', () => {
    const square = [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
      { x: 1000, y: 1000 },
      { x: 0, y: 1000 },
    ]
    for (const polygon of [square, [...square].reverse()]) {
      const { sides, caps } = prismTriangles({ polygon, bottom: 0, top: 1000 })
      const center = [0.5, 0.5, 0.5]
      for (const tris of [sides, caps]) {
        for (let i = 0; i < tris.length; i += 9) {
          const [a, b, c] = [tris.slice(i, i + 3), tris.slice(i + 3, i + 6), tris.slice(i + 6, i + 9)]
          const e1 = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!]
          const e2 = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!]
          const n = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!]
          const mid = [0, 1, 2].map((k) => (a[k]! + b[k]! + c[k]!) / 3)
          const out = [0, 1, 2].reduce((s, k) => s + n[k]! * (mid[k]! - center[k]!), 0)
          if (Math.hypot(n[0]!, n[1]!, n[2]!) > 1e-12) expect(out).toBeGreaterThan(0)
        }
      }
    }
  })

  it('le dessus d’un mur regarde vers le haut', () => {
    const { caps } = prismTriangles({ polygon: [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 0, y: 1000 }], bottom: 0, top: 1000 })
    const [a, b, c] = [caps.slice(0, 3), caps.slice(3, 6), caps.slice(6, 9)]
    const ny = (b[2]! - a[2]!) * (c[0]! - a[0]!) - (b[0]! - a[0]!) * (c[2]! - a[2]!)
    expect(a[1]).toBe(1)
    expect(ny).toBeGreaterThan(0)
  })
})

