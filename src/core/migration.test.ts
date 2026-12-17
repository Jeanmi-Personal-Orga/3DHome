import { describe, expect, it } from 'vitest'
import v1 from '../../fixtures/appartement-test-v1.json'
import v2 from '../../fixtures/appartement-test-v2.json'
import v3 from '../../fixtures/appartement-test-v3.json'
import v4 from '../../fixtures/appartement-test-v4.json'
import v5 from '../../fixtures/appartement-test-v5.json'
import v6 from '../../fixtures/appartement-test.json'
import { migrateProject, parseProject, SCHEMA_VERSION } from './schema'
import { parseLibrary } from './library'

const MAIN = { name: 'Niveau principal', elevation: 0 }
const noModel = <T extends object>(products: T[]) => products.map((x) => ({ ...x, modelId: null }))
/** Ce que la version 5 → 6 change sur un fichier sans couleur : aucun revêtement. */
const without = (o: object, key: string) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== key))
const NONE = { existing: { left: null, right: null }, project: { left: null, right: null } }
const toV6 = <T extends { walls: { color: string | null }[]; roomLabels: { floorColor: string | null }[] }>(p: T) => ({
  ...p,
  schemaVersion: 6,
  walls: p.walls.map((w) => ({ ...without(w, 'color'), finishes: NONE })),
  roomLabels: p.roomLabels.map((l) => ({ ...without(l, 'floorColor'), floor: null })),
})

describe('migration des projets', () => {
  it('un projet de la version 1 s’ouvre en version 6, sans rien perdre ni inventer', () => {
    expect(SCHEMA_VERSION).toBe(6)
    expect(v1.schemaVersion).toBe(1)
    const r = parseProject(v1)
    if (!r.ok) throw new Error(r.errors.join())
    // Tout est conservé ; seuls la version, les points, les tracés (vides), les niveaux et les modèles (aucun) sont ajoutés.
    expect(r.project).toEqual(toV6({ ...v1, products: noModel(v1.products), fittings: [], runs: [], mainLevel: MAIN, levels: [] }))
    expect(r.project).toEqual(v6)
  })

  it('un projet de la version 2 devient le niveau principal d’un projet version 5', () => {
    expect(v2.schemaVersion).toBe(2)
    const r = parseProject(v2)
    if (!r.ok) throw new Error(r.errors.join())
    expect(r.project).toEqual(toV6({ ...v2, products: noModel(v2.products), runs: [], mainLevel: MAIN, levels: [] }))
    expect(r.project).toEqual(v6)
  })

  it('un projet de la version 3 reçoit une liste de tracés vide, sur chaque niveau', () => {
    expect(v3.schemaVersion).toBe(3)
    const r = parseProject(v3)
    if (!r.ok) throw new Error(r.errors.join())
    expect(r.project).toEqual(v6)
    const level = { id: 'niv1', name: 'Étage 1', elevation: 2700, background: null, nodes: [], walls: [], openings: [], roomLabels: [], items: [], works: [], fittings: [] }
    const withLevel = parseProject({ ...v3, levels: [level] })
    if (!withLevel.ok) throw new Error(withLevel.errors.join())
    expect(withLevel.project.levels).toEqual([{ ...level, runs: [] }])
    expect(toV6({ ...v3, walls: [], roomLabels: [] }).walls).toEqual([])
  })

  it('un projet de la version 4 reçoit « aucun modèle 3D » sur chaque fiche produit', () => {
    expect(v4.schemaVersion).toBe(4)
    const r = parseProject(v4)
    if (!r.ok) throw new Error(r.errors.join())
    expect(r.project).toEqual(toV6({ ...v4, products: noModel(v4.products) }))
    expect(r.project).toEqual(v6)
  })

  it('un projet de la version 5 : les couleurs deviennent des revêtements déjà en place, sans prix', () => {
    expect(v5.schemaVersion).toBe(5)
    const r = parseProject(v5)
    if (!r.ok) throw new Error(r.errors.join())
    expect(r.project).toEqual(toV6(v5))
    expect(r.project).toEqual(v6)
    // Couleurs : un mur existant peint, un mur ajouté dans le projet, une pièce, sur le niveau principal et sur un autre niveau.
    const paint = (color: string) => ({ kind: 'paint', color, status: 'existing', unitPrice: null })
    const walls = v5.walls.map((w) => (w.id === 'w1' ? { ...w, color: '#aabbcc' } : w))
    const level = { id: 'niv1', name: 'Étage', elevation: 2700, background: null, nodes: v5.nodes, walls: [{ ...v5.walls[0]!, status: 'new', color: '#112233' }], openings: [], roomLabels: [{ ...v5.roomLabels[0]!, floorColor: '#445566' }], items: [], works: [], fittings: [], runs: [] }
    const colored = parseProject({ ...v5, walls, roomLabels: v5.roomLabels.map((l, i) => (i === 3 ? { ...l, floorColor: '#ddeeff' } : l)), levels: [level] })
    if (!colored.ok) throw new Error(colored.errors.join())
    const p = colored.project
    expect(p.walls[0]!.finishes).toEqual({ existing: { left: paint('#aabbcc'), right: paint('#aabbcc') }, project: { left: null, right: null } })
    expect(p.walls[1]!.finishes).toEqual(NONE)
    expect(p.roomLabels.map((l) => l.floor)).toEqual([null, null, null, paint('#ddeeff'), null, null])
    expect(p.levels[0]!.walls[0]!.finishes).toEqual({ existing: { left: null, right: null }, project: { left: paint('#112233'), right: paint('#112233') } })
    expect(p.levels[0]!.roomLabels[0]!.floor).toEqual(paint('#445566'))
    expect('color' in p.walls[0]!).toBe(false)
  })

  it('une bibliothèque de la version 1 s’ouvre en version 2, sans modèle', () => {
    const r = parseLibrary({ version: 1, products: v4.products.map((x) => ({ ...x, id: x.id.replace('p', 'l') })) })
    if (!r.ok) throw new Error(r.errors.join())
    expect(r.library.version).toBe(2)
    expect(r.library.products.map((x) => [x.name, x.modelId])).toEqual(v4.products.map((x) => [x.name, null]))
    expect(parseLibrary({ version: 3, products: [] }).ok).toBe(false)
  })

  it('ne touche pas à un projet déjà à jour, ni à ce qui n’est pas un projet', () => {
    expect(migrateProject(v6)).toBe(v6)
    expect(migrateProject(null)).toBe(null)
    expect(migrateProject([1])).toEqual([1])
  })

  it('refuse une version inconnue ou un projet incomplet', () => {
    expect(parseProject({ ...v6, schemaVersion: 7 }).ok).toBe(false)
    const noFittings: Record<string, unknown> = { ...v2 }
    delete noFittings.fittings
    expect(parseProject(noFittings).ok).toBe(false)
    const noLevels: Record<string, unknown> = { ...v3 }
    delete noLevels.levels
    expect(parseProject(noLevels).ok).toBe(false)
    const noRuns: Record<string, unknown> = { ...v6 }
    delete noRuns.runs
    expect(parseProject(noRuns).ok).toBe(false)
    expect(parseProject({ ...v6, products: v4.products }).ok).toBe(false)
    expect(parseProject({ ...v6, walls: v5.walls }).ok).toBe(false)
  })
})
