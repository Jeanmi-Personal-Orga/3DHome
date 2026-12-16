import { describe, expect, it } from 'vitest'
import v1 from '../../fixtures/appartement-test-v1.json'
import v2 from '../../fixtures/appartement-test-v2.json'
import v3 from '../../fixtures/appartement-test-v3.json'
import v4 from '../../fixtures/appartement-test-v4.json'
import v5 from '../../fixtures/appartement-test.json'
import { migrateProject, parseProject, SCHEMA_VERSION } from './schema'
import { parseLibrary } from './library'

const MAIN = { name: 'Niveau principal', elevation: 0 }
const noModel = <T extends object>(products: T[]) => products.map((x) => ({ ...x, modelId: null }))

describe('migration des projets', () => {
  it('un projet de la version 1 s’ouvre en version 5, sans rien perdre ni inventer', () => {
    expect(SCHEMA_VERSION).toBe(5)
    expect(v1.schemaVersion).toBe(1)
    const r = parseProject(v1)
    if (!r.ok) throw new Error(r.errors.join())
    // Tout est conservé ; seuls la version, les points, les tracés (vides), les niveaux et les modèles (aucun) sont ajoutés.
    expect(r.project).toEqual({ ...v1, schemaVersion: 5, products: noModel(v1.products), fittings: [], runs: [], mainLevel: MAIN, levels: [] })
    expect(r.project).toEqual(v5)
  })

  it('un projet de la version 2 devient le niveau principal d’un projet version 5', () => {
    expect(v2.schemaVersion).toBe(2)
    const r = parseProject(v2)
    if (!r.ok) throw new Error(r.errors.join())
    expect(r.project).toEqual({ ...v2, schemaVersion: 5, products: noModel(v2.products), runs: [], mainLevel: MAIN, levels: [] })
    expect(r.project).toEqual(v5)
  })

  it('un projet de la version 3 reçoit une liste de tracés vide, sur chaque niveau', () => {
    expect(v3.schemaVersion).toBe(3)
    const r = parseProject(v3)
    if (!r.ok) throw new Error(r.errors.join())
    expect(r.project).toEqual(v5)
    const level = { id: 'niv1', name: 'Étage 1', elevation: 2700, background: null, nodes: [], walls: [], openings: [], roomLabels: [], items: [], works: [], fittings: [] }
    const withLevel = parseProject({ ...v3, levels: [level] })
    if (!withLevel.ok) throw new Error(withLevel.errors.join())
    expect(withLevel.project.levels).toEqual([{ ...level, runs: [] }])
  })

  it('un projet de la version 4 reçoit « aucun modèle 3D » sur chaque fiche produit', () => {
    expect(v4.schemaVersion).toBe(4)
    const r = parseProject(v4)
    if (!r.ok) throw new Error(r.errors.join())
    expect(r.project).toEqual({ ...v4, schemaVersion: 5, products: noModel(v4.products) })
    expect(r.project).toEqual(v5)
  })

  it('une bibliothèque de la version 1 s’ouvre en version 2, sans modèle', () => {
    const r = parseLibrary({ version: 1, products: v4.products.map((x) => ({ ...x, id: x.id.replace('p', 'l') })) })
    if (!r.ok) throw new Error(r.errors.join())
    expect(r.library.version).toBe(2)
    expect(r.library.products.map((x) => [x.name, x.modelId])).toEqual(v4.products.map((x) => [x.name, null]))
    expect(parseLibrary({ version: 3, products: [] }).ok).toBe(false)
  })

  it('ne touche pas à un projet déjà à jour, ni à ce qui n’est pas un projet', () => {
    expect(migrateProject(v5)).toBe(v5)
    expect(migrateProject(null)).toBe(null)
    expect(migrateProject([1])).toEqual([1])
  })

  it('refuse une version inconnue ou un projet incomplet', () => {
    expect(parseProject({ ...v5, schemaVersion: 6 }).ok).toBe(false)
    const noFittings: Record<string, unknown> = { ...v2 }
    delete noFittings.fittings
    expect(parseProject(noFittings).ok).toBe(false)
    const noLevels: Record<string, unknown> = { ...v3 }
    delete noLevels.levels
    expect(parseProject(noLevels).ok).toBe(false)
    const noRuns: Record<string, unknown> = { ...v5 }
    delete noRuns.runs
    expect(parseProject(noRuns).ok).toBe(false)
    expect(parseProject({ ...v5, products: v4.products }).ok).toBe(false)
  })
})
