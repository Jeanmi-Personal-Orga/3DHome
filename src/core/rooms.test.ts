import { describe, expect, it } from 'vitest'
import fixture from '../../fixtures/appartement-test.json'
import { computeRooms, freeEnds, intersectionArea, setRoomFloorColor, setRoomName } from './rooms'
import { createEmptyProject, parseProject, type Project } from './schema'
import { addWall, type WallProps } from './walls'

const load = (): Project => {
  const r = parseProject(fixture)
  if (!r.ok) throw new Error(r.errors.join('\n'))
  return r.project
}
const M2 = 1e6
const TOL = 0.0001 * M2 // exact à 0,0001 m² près
const byName = (rooms: ReturnType<typeof computeRooms>) => Object.fromEntries(rooms.map((r) => [r.label?.name ?? '?', r.area]))

describe('surfaces de l’appartement de test', () => {
  for (const view of ['existing', 'project'] as const) {
    it(`trois pièces exactes (vue ${view})`, () => {
      const rooms = computeRooms(load(), view)
      expect(rooms).toHaveLength(3)
      const a = byName(rooms)
      expect(Math.abs(a['Séjour']! - 29.1 * M2)).toBeLessThan(TOL)
      expect(Math.abs(a['Chambre']! - 11.7425 * M2)).toBeLessThan(TOL)
      expect(Math.abs(a['Salle de bain']! - 6.2525 * M2)).toBeLessThan(TOL)
      const total = rooms.reduce((s, r) => s + r.area, 0)
      expect(Math.abs(total - 47.095 * M2)).toBeLessThan(TOL)
    })
  }

  it('contrôle de l’algorithme : sans w8, la vue Projet fusionne séjour et chambre (second tableau)', () => {
    const p = load()
    const demolished = { ...p, walls: p.walls.map((w) => (w.id === 'w8' ? { ...w, status: 'demolished' as const } : w)) }
    const rooms = computeRooms(demolished, 'project')
    expect(rooms).toHaveLength(2)
    const a = byName(rooms)
    expect(Math.abs(a['Séjour']! - 41.2275 * M2)).toBeLessThan(TOL)
    expect(Math.abs(a['Salle de bain']! - 6.2525 * M2)).toBeLessThan(TOL)
    // La chambre fusionnée garde son étiquette, non affichée.
    expect(rooms.find((r) => r.label?.name === 'Séjour')!.extraLabels.map((l) => l.name)).toEqual(['Chambre'])
    // En vue Existant, rien ne change.
    expect(computeRooms(demolished, 'existing')).toHaveLength(3)
  })
})

describe('cloison qui ne ferme pas de pièce', () => {
  const props: WallProps = { thickness: 200, height: 2500, status: 'existing', structure: 'unknown' }
  const room = () => {
    let p = createEmptyProject('t', 't', '2026-12-15T10:00:00.000Z')
    const pts = [
      { x: 0, y: 0 },
      { x: 4000, y: 0 },
      { x: 4000, y: 3000 },
      { x: 0, y: 3000 },
      { x: 0, y: 0 },
    ]
    for (let i = 0; i + 1 < pts.length; i++) {
      const r = addWall(p, pts[i]!, pts[i + 1]!, props)
      if (!r.ok) throw new Error(r.reason)
      p = r.project
    }
    return p
  }

  it('une pièce de 4 × 3 m sur axe, murs de 20 cm : 3,80 × 2,80 m au sol', () => {
    const rooms = computeRooms(room(), 'existing')
    expect(rooms).toHaveLength(1)
    expect(Math.abs(rooms[0]!.area - 3800 * 2800)).toBeLessThan(TOL)
  })

  it('réduit la surface de son emprise réelle', () => {
    // Cloison de 10 cm partant du mur du haut (axe y = 0, face intérieure y = 100) jusqu'à y = 1500.
    const r = addWall(room(), { x: 2000, y: 0 }, { x: 2000, y: 1500 }, { ...props, thickness: 100 })
    if (!r.ok) throw new Error(r.reason)
    const rooms = computeRooms(r.project, 'existing')
    expect(rooms).toHaveLength(1)
    expect(Math.abs(rooms[0]!.area - (3800 * 2800 - 1400 * 100))).toBeLessThan(TOL)
  })

  it('le nom d’une pièce sans étiquette s’écrit loin des murs et des cloisons', () => {
    const r = addWall(room(), { x: 2000, y: 0 }, { x: 2000, y: 1500 }, { ...props, thickness: 100 })
    if (!r.ok) throw new Error(r.reason)
    const a = computeRooms(r.project, 'existing')[0]!.anchor
    // Au moins 70 cm de la cloison (axe x = 2000) et des murs.
    expect(Math.abs(a.x - 2000) - 50).toBeGreaterThan(700)
    expect(a.y).toBeGreaterThan(800)
    expect(a.y).toBeLessThan(2200)
  })

  it('une cloison isolée au milieu retire toute son emprise', () => {
    const r = addWall(room(), { x: 1000, y: 1500 }, { x: 3000, y: 1500 }, { ...props, thickness: 100 })
    if (!r.ok) throw new Error(r.reason)
    const rooms = computeRooms(r.project, 'existing')
    expect(Math.abs(rooms[0]!.area - (3800 * 2800 - 2000 * 100))).toBeLessThan(TOL)
  })

  it('signale l’extrémité libre la plus proche d’un autre mur', () => {
    let p = room()
    const r = addWall(p, { x: 2000, y: 0 }, { x: 2000, y: 2700 }, { ...props, thickness: 100 })
    if (!r.ok) throw new Error(r.reason)
    p = r.project
    const ends = freeEnds(p, 'existing')
    expect(ends).toHaveLength(1)
    expect(ends[0]!.gap).toBe(300)
  })
})

describe('aire d’intersection', () => {
  const square = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
  ]
  it('carré à cheval', () => {
    const other = square.map((v) => ({ x: v.x + 5, y: v.y + 5 }))
    expect(intersectionArea(square, other)).toBeCloseTo(25)
  })
  it('polygone non convexe et sens inverse', () => {
    const l = [
      { x: -5, y: -5 },
      { x: -5, y: 5 },
      { x: 5, y: 5 },
      { x: 5, y: 2 },
      { x: 2, y: 2 },
      { x: 2, y: -5 },
    ]
    // Partie de L dans le carré : [0,5]×[2,5] ∪ [0,2]×[0,2] = 15 + 4
    expect(intersectionArea(square, l)).toBeCloseTo(19)
  })
})

describe('nommer une pièce', () => {
  it('renomme l’étiquette existante dans les deux vues', () => {
    const p = load()
    const sejour = computeRooms(p, 'existing').find((r) => r.label?.name === 'Séjour')!
    const r = setRoomName(p, sejour.polygon, 'Salon', { x: 1000, y: 1000 })
    if (!r.ok) throw new Error(r.reason)
    expect(r.project.roomLabels.filter((l) => l.name === 'Salon').map((l) => l.id)).toEqual(['r1', 'r4'])
    expect(r.project.roomLabels).toHaveLength(6)
  })
  it('crée une étiquette dans chaque vue pour une pièce sans nom', () => {
    const p = { ...load(), roomLabels: [] }
    const room = computeRooms(p, 'existing')[0]!
    const r = setRoomName(p, room.polygon, '  Entrée ', room.anchor)
    if (!r.ok) throw new Error(r.reason)
    expect(r.project.roomLabels.map((l) => [l.name, l.view])).toEqual([
      ['Entrée', 'existing'],
      ['Entrée', 'project'],
    ])
    expect(computeRooms(r.project, 'existing').find((x) => x.key === room.key)!.label!.name).toBe('Entrée')
  })
  it('refuse un nom vide', () => {
    const p = load()
    const room = computeRooms(p, 'existing')[0]!
    expect(setRoomName(p, room.polygon, '  ', room.anchor).ok).toBe(false)
  })
})

describe('couleur du sol', () => {
  it('ne change que la vue choisie', () => {
    const p = load()
    const sejour = computeRooms(p, 'project').find((r) => r.label?.name === 'Séjour')!
    const r = setRoomFloorColor(p, sejour.polygon, '#aabbcc', sejour.anchor, 'project')
    if (!r.ok) throw new Error(r.reason)
    expect(computeRooms(r.project, 'project').find((x) => x.key === sejour.key)!.label!.floorColor).toBe('#aabbcc')
    expect(computeRooms(r.project, 'existing').find((x) => x.label?.name === 'Séjour')!.label!.floorColor).toBeNull()
  })
  it('crée une étiquette sans nom pour une pièce qui n’en a pas, et revient à la couleur par défaut', () => {
    const p = { ...load(), roomLabels: [] }
    const room = computeRooms(p, 'existing')[0]!
    const r = setRoomFloorColor(p, room.polygon, '#123456', room.anchor, 'existing')
    if (!r.ok) throw new Error(r.reason)
    expect(r.project.roomLabels.map((l) => [l.name, l.floorColor, l.view])).toEqual([['', '#123456', 'existing']])
    const back = setRoomFloorColor(r.project, room.polygon, null, room.anchor, 'existing')
    if (!back.ok) throw new Error(back.reason)
    expect(back.project.roomLabels[0]!.floorColor).toBeNull()
  })
  it('refuse une couleur invalide', () => {
    const p = load()
    const room = computeRooms(p, 'existing')[0]!
    expect(setRoomFloorColor(p, room.polygon, 'rouge', room.anchor, 'existing').ok).toBe(false)
  })
})
