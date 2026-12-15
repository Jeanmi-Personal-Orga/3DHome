import { describe, expect, it } from 'vitest'
import v1 from '../../fixtures/appartement-test-v1.json'
import v2 from '../../fixtures/appartement-test.json'
import { migrateProject, parseProject, SCHEMA_VERSION } from './schema'

describe('migration des projets', () => {
  it('un projet de la version 1 s’ouvre en version 2, sans rien perdre ni inventer', () => {
    expect(SCHEMA_VERSION).toBe(2)
    expect(v1.schemaVersion).toBe(1)
    const r = parseProject(v1)
    if (!r.ok) throw new Error(r.errors.join())
    // Tout est conservé ; seuls la version et la liste (vide) des points électriques et d'eau sont ajoutées.
    expect(r.project).toEqual({ ...v1, schemaVersion: 2, fittings: [] })
    expect(r.project).toEqual(v2)
  })

  it('ne touche pas à un projet déjà à jour, ni à ce qui n’est pas un projet', () => {
    expect(migrateProject(v2)).toBe(v2)
    expect(migrateProject(null)).toBe(null)
    expect(migrateProject([1])).toEqual([1])
  })

  it('refuse une version inconnue ou un projet version 2 incomplet', () => {
    expect(parseProject({ ...v2, schemaVersion: 3 }).ok).toBe(false)
    const noFittings: Record<string, unknown> = { ...v2 }
    delete noFittings.fittings
    expect(parseProject(noFittings).ok).toBe(false)
  })
})
