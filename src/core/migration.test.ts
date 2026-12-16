import { describe, expect, it } from 'vitest'
import v1 from '../../fixtures/appartement-test-v1.json'
import v2 from '../../fixtures/appartement-test-v2.json'
import v3 from '../../fixtures/appartement-test.json'
import { migrateProject, parseProject, SCHEMA_VERSION } from './schema'

const MAIN = { name: 'Niveau principal', elevation: 0 }

describe('migration des projets', () => {
  it('un projet de la version 1 s’ouvre en version 3, sans rien perdre ni inventer', () => {
    expect(SCHEMA_VERSION).toBe(3)
    expect(v1.schemaVersion).toBe(1)
    const r = parseProject(v1)
    if (!r.ok) throw new Error(r.errors.join())
    // Tout est conservé ; seuls la version, la liste (vide) des points et les niveaux sont ajoutés.
    expect(r.project).toEqual({ ...v1, schemaVersion: 3, fittings: [], mainLevel: MAIN, levels: [] })
    expect(r.project).toEqual(v3)
  })

  it('un projet de la version 2 devient le niveau principal d’un projet version 3', () => {
    expect(v2.schemaVersion).toBe(2)
    const r = parseProject(v2)
    if (!r.ok) throw new Error(r.errors.join())
    expect(r.project).toEqual({ ...v2, schemaVersion: 3, mainLevel: MAIN, levels: [] })
    expect(r.project).toEqual(v3)
  })

  it('ne touche pas à un projet déjà à jour, ni à ce qui n’est pas un projet', () => {
    expect(migrateProject(v3)).toBe(v3)
    expect(migrateProject(null)).toBe(null)
    expect(migrateProject([1])).toEqual([1])
  })

  it('refuse une version inconnue ou un projet incomplet', () => {
    expect(parseProject({ ...v3, schemaVersion: 4 }).ok).toBe(false)
    const noFittings: Record<string, unknown> = { ...v2 }
    delete noFittings.fittings
    expect(parseProject(noFittings).ok).toBe(false)
    const noLevels: Record<string, unknown> = { ...v3 }
    delete noLevels.levels
    expect(parseProject(noLevels).ok).toBe(false)
  })
})
