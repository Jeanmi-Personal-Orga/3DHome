import { describe, expect, it } from 'vitest'
import fixture from '../../fixtures/appartement-test.json'
import { createEmptyProject, parseProject, type Project } from './schema'
import { addWall, deleteWall, getWall, moveNode, setWallLength, splitWall, wallLength, wallsAtNode, type WallProps } from './walls'

const props: WallProps = { thickness: 200, height: 2500, status: 'existing', structure: 'unknown' }
const empty = () => createEmptyProject('t', 'Test', '2026-12-15T10:00:00.000Z')
const loadFixture = (): Project => {
  const r = parseProject(fixture)
  if (!r.ok) throw new Error(r.errors.join('\n'))
  return r.project
}
function must<T>(r: { ok: true; project: Project; value: T } | { ok: false; reason: string }) {
  if (!r.ok) throw new Error(r.reason)
  return r
}

describe('schéma', () => {
  it('accepte l’appartement de test', () => {
    expect(parseProject(fixture).ok).toBe(true)
  })
  it('refuse un mur qui relie un nœud inconnu, avec un message lisible', () => {
    const bad = structuredClone(fixture) as typeof fixture
    bad.walls[0]!.a = 'nX'
    const r = parseProject(bad)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors.join(' ')).toContain('w1')
  })
  it('refuse une longueur non entière', () => {
    const bad = structuredClone(fixture) as typeof fixture
    bad.nodes[0]!.x = 0.5
    expect(parseProject(bad).ok).toBe(false)
  })
})

describe('tracé des murs', () => {
  it('trace une pièce de 4 × 3 m en chaîne, fermée sur son premier nœud', () => {
    let p = empty()
    const pts = [
      { x: 0, y: 0 },
      { x: 4000, y: 0 },
      { x: 4000, y: 3000 },
      { x: 0, y: 3000 },
      { x: 0, y: 0 },
    ]
    for (let i = 0; i + 1 < pts.length; i++) p = must(addWall(p, pts[i]!, pts[i + 1]!, props)).project
    expect(p.walls).toHaveLength(4)
    expect(p.nodes).toHaveLength(4)
    expect(p.walls.map((w) => wallLength(p, w))).toEqual([4000, 3000, 4000, 3000])
    for (const n of p.nodes) expect(wallsAtNode(p, n.id)).toHaveLength(2)
  })

  it('fusionne deux nœuds à moins de 1 mm', () => {
    let p = must(addWall(empty(), { x: 0, y: 0 }, { x: 1000, y: 0 }, props)).project
    p = must(addWall(p, { x: 1000.4, y: 0.3 }, { x: 1000, y: 1000 }, props)).project
    expect(p.nodes).toHaveLength(3)
  })

  it('un mur qui en touche un autre crée un nœud commun et coupe le mur touché', () => {
    let p = must(addWall(empty(), { x: 0, y: 0 }, { x: 4000, y: 0 }, props)).project
    const r = must(addWall(p, { x: 1500, y: 2000 }, { x: 1500, y: 0 }, props))
    p = r.project
    expect(p.walls).toHaveLength(3)
    const junction = p.nodes.find((n) => n.x === 1500 && n.y === 0)!
    expect(junction).toBeDefined()
    expect(wallsAtNode(p, junction.id)).toHaveLength(3)
    expect(r.value.endNodeId).toBe(junction.id)
  })

  it('deux murs qui se croisent sont coupés tous les deux', () => {
    let p = must(addWall(empty(), { x: 0, y: 0 }, { x: 4000, y: 0 }, props)).project
    p = must(addWall(p, { x: 2000, y: -1000 }, { x: 2000, y: 1000 }, props)).project
    expect(p.walls).toHaveLength(4)
    const center = p.nodes.find((n) => n.x === 2000 && n.y === 0)!
    expect(wallsAtNode(p, center.id)).toHaveLength(4)
  })

  it('un mur qui part du milieu d’un autre le coupe', () => {
    let p = must(addWall(empty(), { x: 0, y: 0 }, { x: 4000, y: 0 }, props)).project
    p = must(addWall(p, { x: 1000, y: 0 }, { x: 1000, y: 2000 }, props)).project
    expect(p.walls).toHaveLength(3)
  })

  it('refuse un mur de longueur nulle', () => {
    const r = addWall(empty(), { x: 10, y: 10 }, { x: 10.3, y: 10 }, props)
    expect(r.ok).toBe(false)
  })

  it('refuse un mur en double, dans un sens ou dans l’autre', () => {
    const p = must(addWall(empty(), { x: 0, y: 0 }, { x: 4000, y: 0 }, props)).project
    expect(addWall(p, { x: 0, y: 0 }, { x: 4000, y: 0 }, props).ok).toBe(false)
    expect(addWall(p, { x: 4000, y: 0 }, { x: 0, y: 0 }, props).ok).toBe(false)
  })

  it('un mur qui en prolonge un autre en le chevauchant n’ajoute que la partie nouvelle', () => {
    let p = must(addWall(empty(), { x: 0, y: 0 }, { x: 4000, y: 0 }, props)).project
    p = must(addWall(p, { x: 2000, y: 0 }, { x: 6000, y: 0 }, props)).project
    const lengths = p.walls.map((w) => wallLength(p, w)).sort((a, b) => a - b)
    expect(lengths).toEqual([2000, 2000, 2000])
  })

  it('ignore un mur démoli : il n’est ni coupé ni accroché', () => {
    let p = must(addWall(empty(), { x: 0, y: 0 }, { x: 4000, y: 0 }, props)).project
    p = { ...p, walls: p.walls.map((w) => ({ ...w, status: 'demolished' as const })) }
    p = must(addWall(p, { x: 2000, y: -1000 }, { x: 2000, y: 1000 }, props)).project
    expect(p.walls).toHaveLength(2)
  })
})

describe('couper un mur', () => {
  it('conserve ses propriétés et replace ses ouvertures sur le bon morceau', () => {
    const p = loadFixture()
    const before = getWall(p, 'w8')!
    // w8 va de n2 (5000, 0) à n8 (5000, 4000) ; sa porte o2 est à 2900 mm de n2, large de 830 mm.
    const { project, value } = must(splitWall(p, 'w8', { x: 5000, y: 1500 }))
    const first = getWall(project, 'w8')!
    const second = getWall(project, value.newWallId)!
    for (const k of ['thickness', 'height', 'status', 'structure', 'finishes'] as const) {
      expect(first[k]).toEqual(before[k])
      expect(second[k]).toEqual(before[k])
    }
    expect(wallLength(project, first)).toBe(1500)
    expect(wallLength(project, second)).toBe(2500)
    expect(first.a).toBe('n2')
    expect(second.b).toBe('n8')
    const door = project.openings.find((o) => o.id === 'o2')!
    expect(door.wallId).toBe(second.id)
    expect(door.offset).toBe(1400)
    expect(door.width).toBe(830)
  })

  it('laisse sur le premier morceau une ouverture placée avant la coupe', () => {
    const p = loadFixture()
    // o3 est sur w9 (n8 → n6, 2200 mm), à 700 mm, large de 730 mm.
    const { project } = must(splitWall(p, 'w9', { x: 5000, y: 5800 }))
    const door = project.openings.find((o) => o.id === 'o3')!
    expect(door.wallId).toBe('w9')
    expect(door.offset).toBe(700)
  })

  it('refuse une coupe au milieu d’une ouverture', () => {
    const p = loadFixture()
    expect(splitWall(p, 'w8', { x: 5000, y: 3200 }).ok).toBe(false)
  })

  it('refuse de couper un mur démoli', () => {
    const p = loadFixture()
    const demolished = { ...p, walls: p.walls.map((w) => (w.id === 'w8' ? { ...w, status: 'demolished' as const } : w)) }
    expect(splitWall(demolished, 'w8', { x: 5000, y: 1000 }).ok).toBe(false)
  })

  it('refuse une coupe sur une extrémité', () => {
    expect(splitWall(loadFixture(), 'w8', { x: 5000, y: 0 }).ok).toBe(false)
  })
})

describe('modifier et supprimer', () => {
  it('changer la longueur déplace le nœud b et les murs reliés suivent', () => {
    let p = must(addWall(empty(), { x: 0, y: 0 }, { x: 4000, y: 0 }, props)).project
    p = must(addWall(p, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, props)).project
    const first = p.walls[0]!
    p = must(setWallLength(p, first.id, 5000)).project
    expect(wallLength(p, getWall(p, first.id)!)).toBe(5000)
    expect(wallLength(p, p.walls[1]!)).toBeCloseTo(Math.hypot(1000, 3000), 6)
  })

  it('raccourcir un mur fait glisser sa porte pour qu’elle reste dedans', () => {
    // o2 : 2900 + 830 = 3730 mm ; w8 passe à 3000 mm et w10 devient en biais : sa face recouvre 36,7 mm
    // au bout de w8, qui s'arrête à 2963 ; la porte recule à 2963 − 830.
    const { project } = must(setWallLength(loadFixture(), 'w8', 3000))
    expect(project.openings.find((o) => o.id === 'o2')!.offset).toBe(2133)
  })

  it('refuse de raccourcir un mur sous la largeur de ses ouvertures', () => {
    expect(setWallLength(loadFixture(), 'w8', 800).ok).toBe(false)
  })

  it('refuse de déplacer un nœud sur l’autre extrémité', () => {
    const p = must(addWall(empty(), { x: 0, y: 0 }, { x: 4000, y: 0 }, props)).project
    expect(moveNode(p, p.walls[0]!.b, { x: 0, y: 0 }).ok).toBe(false)
  })

  it('supprimer un mur retire ses ouvertures et les nœuds isolés', () => {
    const p = loadFixture()
    const { project } = must(deleteWall(p, 'w8'))
    expect(project.walls.find((w) => w.id === 'w8')).toBeUndefined()
    expect(project.openings.find((o) => o.id === 'o2')).toBeUndefined()
    expect(project.nodes).toHaveLength(8) // n2 et n8 restent reliés à d'autres murs
    const lone = must(addWall(empty(), { x: 0, y: 0 }, { x: 1000, y: 0 }, props)).project
    expect(must(deleteWall(lone, lone.walls[0]!.id)).project.nodes).toHaveLength(0)
  })
})
