import { describe, expect, it } from 'vitest'
import fixture from '../../fixtures/appartement-test.json'
import { calibrate, deviation } from './background'
import { add, dist, normalize, scale, sub } from './geometry'
import { addOpening, deleteOpening, moveOpening, offsetAlongWall, sideOfWall, updateOpening } from './openings'
import { parseProject, type Project } from './schema'
import { addWall, getNode, getWall, moveNode, openingRange, updateWall, wallLength } from './walls'
import { createEmptyProject } from './schema'

const load = (): Project => {
  const r = parseProject(fixture)
  if (!r.ok) throw new Error(r.errors.join('\n'))
  return r.project
}
function must<T>(r: { ok: true; project: Project; value: T } | { ok: false; reason: string }) {
  if (!r.ok) throw new Error(r.reason)
  return r
}
/** Position réelle du début et de la fin d'une ouverture, sur l'axe du mur. */
function openingEnds(p: Project, id: string) {
  const o = p.openings.find((x) => x.id === id)!
  const w = getWall(p, o.wallId)!
  const a = getNode(p, w.a)
  const d = normalize(sub(getNode(p, w.b), a))
  return { start: add(a, scale(d, o.offset)), end: add(a, scale(d, o.offset + o.width)), o, w }
}

describe('poser une ouverture', () => {
  it('une fenêtre se centre sur le point visé', () => {
    const { project, value } = must(addOpening(load(), 'w3', 'window', 2000))
    const o = project.openings.find((x) => x.id === value.openingId)!
    expect(o).toMatchObject({ wallId: 'w3', kind: 'window', offset: 1400, width: 1200, sill: 900 })
  })
  it('près d’une extrémité, elle reste dans le mur', () => {
    // Le mur extérieur w2 (200 mm) recouvre les 100 premiers millimètres de w3.
    const { project, value } = must(addOpening(load(), 'w3', 'door', 50))
    expect(project.openings.find((x) => x.id === value.openingId)!.offset).toBe(100)
  })
  it('refuse de chevaucher une autre ouverture', () => {
    expect(addOpening(load(), 'w8', 'door', 3300).ok).toBe(false)
  })
  it('refuse un mur trop court', () => {
    // w10 fait 3200 mm, utilisables de 50 à 3100 : trois portes de 830 passent (50 à 2540), pas une quatrième
    let p = load()
    p = must(addOpening(p, 'w10', 'door', 465)).project
    p = must(addOpening(p, 'w10', 'door', 1295)).project
    p = must(addOpening(p, 'w10', 'door', 2125)).project
    expect(addOpening(p, 'w10', 'door', 2900).ok).toBe(false)
  })
  it('trouve le côté et la position le long du mur', () => {
    const p = load()
    expect(offsetAlongWall(p, 'w1', { x: 1234, y: 80 })).toBeCloseTo(1234)
    expect(sideOfWall(p, 'w1', { x: 1000, y: 500 })).toBe(1)
    expect(sideOfWall(p, 'w1', { x: 1000, y: -500 })).toBe(-1)
  })
})

describe('une porte suit son mur', () => {
  it('quand le mur se déplace, la porte se déplace avec lui', () => {
    const p = load()
    // n2 tient au mur extérieur : on déplace n8, w8 pivote autour de n2.
    const q = must(moveNode(p, 'n8', { x: 5500, y: 4000 })).project
    const before = openingEnds(p, 'o2')
    const after = openingEnds(q, 'o2')
    expect(after.o.offset).toBe(before.o.offset)
    // La porte reste sur l'axe du mur, à la même distance de n2.
    const a = getNode(q, after.w.a)
    expect(dist(a, after.start)).toBeCloseTo(2900)
    expect(dist(after.end, getNode(q, after.w.b))).toBeGreaterThanOrEqual(0)
    expect(after.start.x).toBeGreaterThan(before.start.x)
  })
  it('elle n’en dépasse jamais, même raccourci', () => {
    let p = load()
    for (const y of [3800, 3600, 3400, 3000, 1500, 900]) {
      const r = moveNode(p, 'n8', { x: 5000, y })
      if (!r.ok) break
      p = r.project
      const { o, w } = openingEnds(p, 'o2')
      expect(o.offset).toBeGreaterThanOrEqual(0)
      expect(o.offset + o.width).toBeLessThanOrEqual(wallLength(p, w))
    }
    // Plus court que la porte : refusé.
    expect(moveNode(p, 'n8', { x: 5000, y: 500 }).ok).toBe(false)
  })
  it('glisser une ouverture la garde dans le mur', () => {
    const p = load()
    expect(must(moveOpening(p, 'o2', 99999)).project.openings.find((o) => o.id === 'o2')!.offset).toBe(3950 - 830) // w10 recouvre 50 mm au bout de w8
    expect(must(moveOpening(p, 'o2', -50)).project.openings.find((o) => o.id === 'o2')!.offset).toBe(100) // mur extérieur : 100 mm
  })
  it('modifier une ouverture vérifie largeur et hauteur', () => {
    const p = load()
    expect(updateOpening(p, 'o2', { width: 5000 }).ok).toBe(false)
    expect(updateOpening(p, 'o4', { sill: 2000 }).ok).toBe(false)
    const widened = must(updateOpening(p, 'o2', { width: 1200 })).project.openings.find((o) => o.id === 'o2')!
    expect(widened.offset + widened.width).toBeLessThanOrEqual(4000)
    expect(must(deleteOpening(p, 'o2')).project.openings).toHaveLength(4)
  })
})

describe('mise à l’échelle du plan de fond', () => {
  const bg = { imageId: 'img', mmPerPixel: 10, x: 0, y: 0, opacity: 0.5, locked: false }

  it('deux points et une distance donnent la bonne échelle', () => {
    // Sur l'image, un mur mesure 412 px. Il fait réellement 4,12 m → 10 mm/px.
    // À l'échelle provisoire de 25 mm/px, les points cliqués sont à 412 × 25 mm d'écart.
    const start = { ...bg, mmPerPixel: 25, x: 1000, y: 2000 }
    const p1 = { x: 1000 + 100 * 25, y: 2000 + 50 * 25 }
    const p2 = { x: 1000 + 512 * 25, y: 2000 + 50 * 25 }
    const r = calibrate(start, p1, p2, 4120)
    if (!r.ok) throw new Error(r.reason)
    expect(r.background.mmPerPixel).toBeCloseTo(10, 9)
    // Le premier point n'a pas bougé ; le second est maintenant à 4,12 m.
    const toMm = (px: { x: number; y: number }) => ({ x: r.background.x + px.x * 10, y: r.background.y + px.y * 10 })
    expect(toMm({ x: 100, y: 50 }).x).toBeCloseTo(p1.x, 6)
    expect(toMm({ x: 100, y: 50 }).y).toBeCloseTo(p1.y, 6)
    expect(dist(toMm({ x: 100, y: 50 }), toMm({ x: 512, y: 50 }))).toBeCloseTo(4120, 6)
  })
  it('fonctionne aussi en diagonale', () => {
    const r = calibrate(bg, { x: 0, y: 0 }, { x: 300, y: 400 }, 5000)
    if (!r.ok) throw new Error(r.reason)
    expect(r.background.mmPerPixel).toBeCloseTo(100, 9) // 50 px à 10 mm/px → 5 m
  })
  it('refuse des points confondus ou une distance nulle', () => {
    expect(calibrate(bg, { x: 0, y: 0 }, { x: 5, y: 0 }, 1000).ok).toBe(false)
    expect(calibrate(bg, { x: 0, y: 0 }, { x: 500, y: 0 }, 0).ok).toBe(false)
  })
  it('calcule l’écart avec une cote connue', () => {
    expect(deviation(4080, 4000)).toEqual({ mm: 80, percent: 2 })
  })
})

describe('une ouverture s’arrête à la face du mur voisin', () => {
  const range = (p: Project, id: string) => openingRange(p, getWall(p, id)!)
  it('murs perpendiculaires : demi-épaisseur du voisin à chaque bout', () => {
    const p = load()
    // w8 (4000) : mur extérieur de 200 en n2 → 100 ; w10 de 100 en n8 → 50 ; w9 est dans le prolongement.
    expect(range(p, 'w8')).toEqual({ start: 100, end: 3950 })
    // w10 (3200) : w8 et w9 de 100 en n8 → 50 ; mur extérieur de 200 en n4 → 100.
    expect(range(p, 'w10')).toEqual({ start: 50, end: 3100 })
    // w6 (5000), de n6 à n7 : w9 de 100 en n6 → 50 ; w7 de 200 en n7 → 100.
    expect(range(p, 'w6')).toEqual({ start: 50, end: 4900 })
  })
  it('mur en biais à 45° : la face intérieure va plus loin', () => {
    const props = { thickness: 200, height: 2500, status: 'existing', structure: 'unknown' } as const
    let p = createEmptyProject('t', 'Test', '2026-12-15T10:00:00.000Z')
    p = must(addWall(p, { x: 0, y: 0 }, { x: 4000, y: 0 }, props)).project
    p = must(addWall(p, { x: 0, y: 0 }, { x: 2000, y: 2000 }, props)).project
    // Face y = 100 du premier mur ; face basse du mur à 45° : x − y = 100·√2. Elles se coupent en x = 100 + 141,42.
    expect(range(p, p.walls[0]!.id)).toEqual({ start: 242, end: 4000 })
  })
  it('un voisin plus épais repousse la porte', () => {
    // w10 passe à 600 : il recouvre 300 sur w8, qui s'arrête à 3700 ; o2 (830) recule de 2900 à 2870.
    const { project } = must(updateWall(load(), 'w10', { thickness: 600 }))
    expect(project.openings.find((o) => o.id === 'o2')!.offset).toBe(2870)
  })
  it('un mur ajouté près d’une porte la repousse', () => {
    // Mur de 200 raccordé à w8 en y = 3800 : w8 s'arrête à 3800 − 100 = 3700 ; o2 recule à 2870.
    const props = { thickness: 200, height: 2500, status: 'new', structure: 'non-bearing' } as const
    const { project } = must(addWall(load(), { x: 5000, y: 3800 }, { x: 3000, y: 3800 }, props))
    expect(project.openings.find((o) => o.id === 'o2')!.offset).toBe(2870)
  })
  it('un mur démoli ne compte pas', () => {
    const p = load()
    const q = { ...p, walls: p.walls.map((w) => (w.id === 'w10' ? { ...w, status: 'demolished' as const } : w)) }
    expect(range(q, 'w8')).toEqual({ start: 100, end: 4000 })
  })
})
