import { describe, expect, it } from 'vitest'
import fixture from '../../fixtures/appartement-test.json'
import { signedArea } from './geometry'
import { computeOutlines } from './outline'
import { parseProject, createEmptyProject } from './schema'
import { addWall } from './walls'
import { formatArea, formatLength, parseLength, lengthToInput } from './format'
import { pointAtDistance, snapDirection, snapPoint } from './snap'

const project = (() => {
  const r = parseProject(fixture)
  if (!r.ok) throw new Error('fixture')
  return r.project
})()

describe('contour des murs', () => {
  const { walls, hubs } = computeOutlines(project, () => true)

  it('un angle droit extérieur est en onglet', () => {
    // w1 (n1 → n2) : à l'angle n1, faces prolongées jusqu'à (-100, -100) et (100, 100).
    const w1 = walls.get('w1')!
    expect(w1).toContainEqual({ x: -100, y: -100 })
    expect(w1).toContainEqual({ x: 100, y: 100 })
  })

  it('une cloison s’arrête sur la face du mur qu’elle rejoint', () => {
    // w8 (n2 → n8), 100 mm, rejoint w1/w2 en n2 : elle commence à y = 100.
    const w8 = walls.get('w8')!
    expect(w8).toContainEqual({ x: 4950, y: 100 })
    expect(w8).toContainEqual({ x: 5050, y: 100 })
  })

  it('les jonctions en T reçoivent un bouche-trou', () => {
    expect(hubs.length).toBe(4) // n2, n4, n6 et n8
  })

  it('un mur isolé a pour aire longueur × épaisseur', () => {
    const p = addWall(createEmptyProject('t', 't', '2026-12-15T10:00:00.000Z'), { x: 0, y: 0 }, { x: 3000, y: 4000 }, {
      thickness: 100,
      height: 2500,
      status: 'existing',
      structure: 'unknown',
    })
    if (!p.ok) throw new Error(p.reason)
    const poly = computeOutlines(p.project, () => true).walls.get('w1')!
    expect(Math.abs(signedArea(poly))).toBeCloseTo(5000 * 100, 6)
  })

  it('un angle très aigu finit en biseau au lieu d’une pointe interminable', () => {
    let p = createEmptyProject('t', 't', '2026-12-15T10:00:00.000Z')
    const props = { thickness: 200, height: 2500, status: 'existing' as const, structure: 'unknown' as const }
    let r = addWall(p, { x: 0, y: 0 }, { x: 5000, y: 0 }, props)
    if (!r.ok) throw new Error(r.reason)
    p = r.project
    r = addWall(p, { x: 0, y: 0 }, { x: 5000, y: 100 }, props)
    if (!r.ok) throw new Error(r.reason)
    const poly = computeOutlines(r.project, () => true).walls.get('w1')!
    for (const v of poly) expect(Math.hypot(v.x, v.y)).toBeLessThanOrEqual(5000 + 200 * 4)
    for (const v of poly.slice(0, 1)) expect(Math.hypot(v.x, v.y)).toBeLessThanOrEqual(200 * 4)
  })
})

describe('accrochage', () => {
  it('accroche la direction à 45° près', () => {
    expect(snapDirection({ x: 100, y: 3 }).dir).toEqual({ x: 1, y: 0 })
    expect(snapDirection({ x: 100, y: 95 }).snapped).toBe(true)
    expect(snapDirection({ x: 100, y: 40 }).snapped).toBe(false)
  })
  it('une longueur tapée donne un point exact', () => {
    expect(pointAtDistance({ x: 0, y: 0 }, { x: 900, y: 12 }, 4000)).toEqual({ x: 4000, y: 0 })
    expect(pointAtDistance({ x: 4000, y: 0 }, { x: 4010, y: 800 }, 3000)).toEqual({ x: 4000, y: 3000 })
  })
  it('s’accroche à une extrémité proche', () => {
    expect(snapPoint(project, { x: 30, y: -20 }, { tolerance: 100 })).toMatchObject({ kind: 'node', nodeId: 'n1' })
  })
  it('s’accroche le long d’un mur', () => {
    expect(snapPoint(project, { x: 2000, y: 40 }, { tolerance: 100 })).toMatchObject({ kind: 'wall', wallId: 'w1', point: { x: 2000, y: 0 } })
  })
  it('Alt désactive l’accrochage', () => {
    expect(snapPoint(project, { x: 30, y: -20 }, { tolerance: 100, disabled: true }).kind).toBe('free')
  })
})

describe('formats', () => {
  it('affiche en m ou en cm, à la française', () => {
    expect(formatLength(4000, 'm')).toBe('4,00 m')
    expect(formatLength(4000, 'cm')).toBe('400 cm')
    expect(formatLength(4005, 'cm')).toBe('400,5 cm')
  })
  it('lit une longueur tapée', () => {
    expect(parseLength('4', 'm')).toBe(4000)
    expect(parseLength('3,5', 'm')).toBe(3500)
    expect(parseLength('350', 'cm')).toBe(3500)
    expect(parseLength('350 cm', 'm')).toBe(3500)
    expect(parseLength('2,05m', 'cm')).toBe(2050)
    expect(parseLength('abc', 'm')).toBeNull()
    expect(parseLength('0', 'm')).toBeNull()
  })
  it('affiche une surface', () => {
    expect(formatArea(12_345_000)).toBe('12,35 m²')
    expect(formatArea(47_095_000)).toBe('47,10 m²')
  })
  it('prépare une valeur de champ', () => {
    expect(lengthToInput(2500, 'm')).toBe('2,5')
    expect(lengthToInput(2500, 'cm')).toBe('250')
  })
})
