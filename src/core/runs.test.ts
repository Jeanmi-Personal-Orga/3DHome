import { describe, expect, it } from 'vitest'
import fixture from '../../fixtures/appartement-test.json'
import { compareProjects } from './compare'
import { budgetCsv, computeBudget } from './costs'
import { addFitting } from './fittings'
import { addLevel, computeProjectBudget, mergeLevel, levelView, projectBudgetCsv } from './levels'
import { addRun, deleteRun, runHeight, runPath3d, keepRun, moveRunPoint, removeRun, runLength, runLines, runsOfView, samePriceForSimilarRuns, snapRunPoint, updateRun } from './runs'
import { parseProject, type Project } from './schema'

const base = (): Project => {
  const r = parseProject(fixture)
  if (!r.ok) throw new Error(r.errors.join())
  return { ...r.project, items: [], products: [], works: [] }
}
const ok = <T>(r: { ok: true; project: Project; value: T } | { ok: false; reason: string }) => {
  if (!r.ok) throw new Error(r.reason)
  return r
}

describe('tracés : gaines et tuyaux', () => {
  it('un tracé en vue Projet est à créer, sans prix ; sa longueur est celle du plan plus les montées', () => {
    let p = base()
    const r = ok(
      addRun(
        p,
        'electric',
        [
          { x: 1000, y: 1000 },
          { x: 4000, y: 1000 },
          { x: 4000, y: 5000 },
        ],
        'project',
      ),
    )
    p = r.project
    const run = p.runs[0]!
    expect(run).toEqual({
      id: 'c1',
      kind: 'electric',
      points: [
        { x: 1000, y: 1000 },
        { x: 4000, y: 1000 },
        { x: 4000, y: 5000 },
      ],
      extra: 0,
      status: 'new',
      unitPrice: null,
    })
    // 3 000 + 4 000 mm.
    expect(runLength(run)).toBe(7000)
    p = ok(updateRun(p, 'c1', { extra: 2400 })).project
    expect(runLength(p.runs[0]!)).toBe(9400)
    // En vue Existant, un tracé est existant.
    expect(
      ok(
        addRun(
          base(),
          'drain',
          [
            { x: 0, y: 0 },
            { x: 10, y: 0 },
          ],
          'existing',
        ),
      ).project.runs[0]!.status,
    ).toBe('existing')
  })

  it('refuse un tracé réduit à un point, une longueur ajoutée ou un prix invalide', () => {
    const p = base()
    expect(
      addRun(
        p,
        'electric',
        [
          { x: 5, y: 5 },
          { x: 5.2, y: 5.1 },
        ],
        'project',
      ).ok,
    ).toBe(false)
    // Les sommets répétés sont retirés.
    const q = ok(
      addRun(
        p,
        'electric',
        [
          { x: 0, y: 0 },
          { x: 0, y: 0 },
          { x: 1000, y: 0 },
        ],
        'project',
      ),
    ).project
    expect(q.runs[0]!.points).toHaveLength(2)
    expect(updateRun(q, 'c1', { extra: -1 }).ok).toBe(false)
    expect(updateRun(q, 'c1', { extra: 1.5 }).ok).toBe(false)
    expect(updateRun(q, 'c1', { unitPrice: 12.5 }).ok).toBe(false)
    expect(moveRunPoint(q, 'c1', 1, { x: 0, y: 0 }).ok).toBe(false)
    expect(ok(moveRunPoint(q, 'c1', 1, { x: 0, y: 2000.4 })).project.runs[0]!.points[1]).toEqual({ x: 0, y: 2000 })
  })

  it('le sommet s’accroche aux points électriques et d’eau, aux autres tracés, puis aux angles de 45°', () => {
    let p = base()
    p = ok(addFitting(p, 'light', { x: 2000, y: 2000 }, 'project')).project
    p = ok(
      addRun(
        p,
        'electric',
        [
          { x: 3000, y: 3000 },
          { x: 3500, y: 3000 },
        ],
        'project',
      ),
    ).project
    expect(snapRunPoint(p, 'project', { x: 2040, y: 1970 }, null, 100)).toEqual({ point: { x: 2000, y: 2000 }, kind: 'fitting' })
    expect(snapRunPoint(p, 'project', { x: 3480, y: 3030 }, null, 100)).toEqual({ point: { x: 3500, y: 3000 }, kind: 'vertex' })
    // Angle : presque horizontal depuis (0, 0) → horizontal, projeté sur l'horizontale.
    expect(snapRunPoint(p, 'project', { x: 1000, y: 60 }, { x: 0, y: 0 }, 100)).toEqual({ point: { x: 1000, y: 0 }, kind: 'angle' })
    // Alt : aucune accroche.
    expect(snapRunPoint(p, 'project', { x: 2040, y: 1970 }, null, 100, true)).toEqual({ point: { x: 2040, y: 1970 }, kind: 'free' })
  })

  it('déposer, garder, supprimer : comme les points', () => {
    let p = ok(
      addRun(
        base(),
        'water-supply',
        [
          { x: 0, y: 0 },
          { x: 1000, y: 0 },
        ],
        'existing',
      ),
    ).project
    p = ok(
      addRun(
        p,
        'water-supply',
        [
          { x: 0, y: 500 },
          { x: 1000, y: 500 },
        ],
        'project',
      ),
    ).project
    expect(removeRun(p, 'c2').ok).toBe(false)
    p = ok(removeRun(p, 'c1')).project
    expect(p.runs[0]!.status).toBe('removed')
    expect(runsOfView(p, 'existing').map((r) => r.id)).toEqual(['c1'])
    expect(runsOfView(p, 'project').map((r) => r.id)).toEqual(['c1', 'c2'])
    p = ok(updateRun(p, 'c1', { unitPrice: 800 })).project
    p = ok(keepRun(p, 'c1')).project
    expect(p.runs[0]).toMatchObject({ status: 'existing', unitPrice: null })
    p = ok(deleteRun(p, 'c2')).project
    expect(p.runs).toHaveLength(1)
  })

  it('budget : regroupé par type, statut et prix au mètre ; arrondi au centime ; un prix inconnu rend le total provisoire', () => {
    let p = base()
    const before = computeBudget(p)
    p = ok(
      addRun(
        p,
        'electric',
        [
          { x: 0, y: 0 },
          { x: 3333, y: 0 },
        ],
        'project',
      ),
    ).project
    p = ok(
      addRun(
        p,
        'electric',
        [
          { x: 0, y: 500 },
          { x: 1000, y: 500 },
        ],
        'project',
      ),
    ).project
    p = ok(
      addRun(
        p,
        'drain',
        [
          { x: 0, y: 900 },
          { x: 2500, y: 900 },
        ],
        'project',
      ),
    ).project
    p = ok(
      addRun(
        p,
        'drain',
        [
          { x: 0, y: 1200 },
          { x: 1000, y: 1200 },
        ],
        'existing',
      ),
    ).project
    // Prix inconnu : ligne sans montant, budget incomplet.
    expect(runLines(p).map((l) => [l.label, l.length, l.amount])).toEqual([
      ['Gaines électriques à créer', 4333, null],
      ['Tuyaux d’évacuation à créer', 2500, null],
    ])
    expect(computeBudget(p).missingCount - before.missingCount).toBe(2)
    // 1 250 c/m : 4,333 m × 12,50 € = 54,1625 € → 54,16 €.
    p = ok(updateRun(p, 'c1', { unitPrice: 1250 })).project
    p = ok(samePriceForSimilarRuns(p, 'c1')).project
    p = ok(updateRun(p, 'c3', { unitPrice: 2000 })).project
    expect(runLines(p).map((l) => l.amount)).toEqual([5416, 5000])
    const b = computeBudget(p)
    expect(b.missingCount).toBe(before.missingCount)
    expect(b.works - before.works).toBe(10416)
    // Le tracé existant ne coûte rien ; déposé, il compte.
    p = ok(removeRun(p, 'c4')).project
    p = ok(updateRun(p, 'c4', { unitPrice: 500 })).project
    expect(runLines(p).at(-1)).toMatchObject({ label: 'Tuyaux d’évacuation à déposer', length: 1000, amount: 500 })
    // Export CSV : quantité en mètres.
    expect(budgetCsv(p)).toContain('Travaux;Gaines électriques à créer;4,33;m;12,50;54,16;')
  })

  it('les variantes et les niveaux comptent les tracés', () => {
    const a = base()
    const b = ok(
      addRun(
        a,
        'electric',
        [
          { x: 0, y: 0 },
          { x: 2000, y: 0 },
        ],
        'project',
      ),
    ).project
    const withPrice = ok(updateRun(b, 'c1', { unitPrice: 1000 })).project
    const cmp = compareProjects([a, withPrice])
    expect(cmp.deltas[1]!.amount).toBe(2000)
    // Sur un étage : compté dans le total du logement et dans le CSV avec sa colonne Niveau.
    let doc = ok(addLevel(a)).project
    const id = doc.levels[0]!.id
    const upper = ok(
      updateRun(
        ok(
          addRun(
            levelView(doc, id),
            'water-supply',
            [
              { x: 0, y: 0 },
              { x: 1500, y: 0 },
            ],
            'project',
          ),
        ).project,
        'c1',
        { unitPrice: 2000 },
      ),
    ).project
    doc = mergeLevel(doc, id, upper)
    expect(doc.levels[0]!.runs).toHaveLength(1)
    expect(computeProjectBudget(doc).total - computeBudget(a).total).toBe(3000)
    expect(projectBudgetCsv(doc)).toContain('Étage 1;Travaux;Tuyaux d’alimentation d’eau à créer;1,5;m;20,00;30,00;')
  })
})

describe('tracés en 3D', () => {
  it('à plat à la hauteur de son type, avec une verticale vers chaque point relié', () => {
    let p = base()
    // Interrupteur à 1 100 mm, point lumineux au plafond (2 500 mm) ; gaine sous le plafond à 2 450 mm.
    p = ok(addFitting(p, 'switch', { x: 1000, y: 350 }, 'project')).project
    p = ok(addFitting(p, 'light', { x: 2500, y: 3000 }, 'project')).project
    p = ok(
      addRun(
        p,
        'electric',
        [
          { x: 1000, y: 100 },
          { x: 1000, y: 3000 },
          { x: 2500, y: 3000 },
        ],
        'project',
      ),
    ).project
    const { points, drops } = runPath3d(p, p.runs[0]!)
    expect(points).toEqual([
      { x: 1000, y: 100, z: 1100 },
      { x: 1000, y: 100, z: 2450 },
      { x: 1000, y: 3000, z: 2450 },
      { x: 2500, y: 3000, z: 2450 },
      { x: 2500, y: 3000, z: 2500 },
    ])
    // 1 350 + 50 mm.
    expect(drops).toBe(1400)
    // Tuyaux : alimentation à 150 mm, évacuation à 100 mm ; une extrémité libre n'a pas de verticale.
    expect(runHeight(p, 'water-supply')).toBe(150)
    p = ok(
      addRun(
        p,
        'drain',
        [
          { x: 0, y: 0 },
          { x: 500, y: 0 },
        ],
        'project',
      ),
    ).project
    expect(runPath3d(p, p.runs[1]!)).toEqual({
      points: [
        { x: 0, y: 0, z: 100 },
        { x: 500, y: 0, z: 100 },
      ],
      drops: 0,
    })
  })
})
