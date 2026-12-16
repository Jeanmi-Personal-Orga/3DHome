import { describe, expect, it } from 'vitest'
import fixture from '../../fixtures/appartement-test.json'
import { compareProjects } from './compare'
import { budgetCsv, computeBudget } from './costs'
import { addFitting, deleteFitting, fittingLines, fittingsOfView, keepFitting, moveFitting, placeOnWall, removeFitting, samePriceForSimilar, updateFitting } from './fittings'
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

describe('points électriques et d’eau', () => {
  it('un point mural s’accroche à la face du mur le plus proche, du côté du clic', () => {
    const p = base()
    // Mur du haut w1 : axe y = 0, épaisseur 200 → face intérieure à y = 100.
    expect(placeOnWall(p, 'project', 'socket', { x: 1500, y: 350 })).toEqual({
      point: { x: 1500, y: 100 },
      wallId: 'w1',
    })
    // Trop loin de tout mur : reste au clic.
    expect(placeOnWall(p, 'project', 'socket', { x: 2000, y: 2500 }).wallId).toBeNull()
    // Point lumineux : jamais accroché.
    expect(placeOnWall(p, 'project', 'light', { x: 1500, y: 350 })).toEqual({
      point: { x: 1500, y: 350 },
      wallId: null,
    })
  })

  it('posé en vue Projet : à créer, prix inconnu, hauteur par défaut ; au plafond pour un point lumineux', () => {
    const r = ok(addFitting(base(), 'switch', { x: 1500, y: 350 }, 'project'))
    expect(r.project.fittings).toEqual([
      {
        id: 'e1',
        kind: 'switch',
        x: 1500,
        y: 100,
        height: 1100,
        status: 'new',
        price: null,
      },
    ])
    const l = ok(addFitting(r.project, 'light', { x: 2000, y: 2000 }, 'existing'))
    expect(l.project.fittings[1]).toMatchObject({
      kind: 'light',
      height: 2500,
      status: 'existing',
    })
  })

  it('déposer garde le point (barré en vue Projet) ; annuler la dépose ; supprimer efface', () => {
    let p = ok(addFitting(base(), 'socket', { x: 1500, y: 350 }, 'existing')).project
    expect(removeFitting(ok(addFitting(p, 'socket', { x: 1000, y: 350 }, 'project')).project, 'e2').ok).toBe(false)
    p = ok(removeFitting(p, 'e1')).project
    expect(p.fittings[0]!.status).toBe('removed')
    expect(fittingsOfView(p, 'existing')).toHaveLength(1)
    expect(fittingsOfView(p, 'project')).toHaveLength(1)
    p = ok(updateFitting(p, 'e1', { price: 4000 })).project
    p = ok(keepFitting(p, 'e1')).project
    expect(p.fittings[0]).toMatchObject({ status: 'existing', price: null })
    expect(ok(deleteFitting(p, 'e1')).project.fittings).toEqual([])
  })

  it('déplacer raccroche au mur ; valeurs invalides refusées', () => {
    const p = ok(addFitting(base(), 'socket', { x: 1500, y: 350 }, 'project')).project
    expect(ok(moveFitting(p, 'e1', { x: 3000, y: -300 }, 'project')).project.fittings[0]).toMatchObject({ x: 3000, y: -100 })
    expect(updateFitting(p, 'e1', { height: -1 }).ok).toBe(false)
    expect(updateFitting(p, 'e1', { price: 12.5 }).ok).toBe(false)
  })

  it('budget : regroupés par type, statut et prix dans les travaux ; un prix inconnu rend le total provisoire', () => {
    let p = base()
    for (const x of [500, 1000, 1500]) p = ok(addFitting(p, 'socket', { x, y: 350 }, 'project')).project
    p = ok(addFitting(p, 'socket', { x: 2500, y: 350 }, 'existing')).project
    p = ok(removeFitting(p, 'e4')).project
    p = ok(addFitting(p, 'socket', { x: 3000, y: 350 }, 'existing')).project // existant : ne coûte rien
    p = ok(updateFitting(p, 'e1', { price: 6000 })).project
    expect(computeBudget(p).missingCount).toBe(2)
    p = ok(samePriceForSimilar(p, 'e1')).project
    expect(p.fittings.filter((f) => f.status === 'new').map((f) => f.price)).toEqual([6000, 6000, 6000])
    expect(samePriceForSimilar(p, 'e1').ok).toBe(false)
    p = ok(updateFitting(p, 'e4', { price: 2000 })).project
    expect(fittingLines(p).map((l) => [l.label, l.quantity, l.unitPrice, l.amount])).toEqual([
      ['Prises à créer', 3, 6000, 18000],
      ['Prises à déposer', 1, 2000, 2000],
    ])
    const b = computeBudget(p)
    // 3 × 60 € + 20 € = 200 € de travaux.
    expect([b.works, b.total, b.missingCount]).toEqual([20000, 20000, 0])
    expect(budgetCsv(p, b)).toContain('Travaux;Prises à créer;3;unité;60,00;180,00;')
  })
  it('les variantes comparent aussi ces points, dans les travaux', () => {
    const a = base()
    let b = ok(addFitting({ ...base(), id: 'b' }, 'socket', { x: 1500, y: 350 }, 'project')).project
    b = ok(updateFitting(b, 'e1', { price: 6000 })).project
    const c = compareProjects([a, b])
    const row = c.rows.find((r) => r.label === 'Prises à créer')!
    expect(row.kind).toBe('work')
    expect(row.cells.map((x) => x.state)).toEqual(['absent', 'ok'])
    expect(c.deltas[1]!.amount).toBe(6000)
  })
})
