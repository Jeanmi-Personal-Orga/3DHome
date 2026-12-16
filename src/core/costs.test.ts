import { describe, expect, it } from 'vitest'
import fixture from '../../fixtures/appartement-test.json'
import { addWork, budgetCsv, computeBudget, deleteWork, demolishWall, hasWallChanges, needsBearingWarning, restoreWall, updateWork } from './costs'
import { formatMoney, formatMoneyDelta, moneyToInput, parseMoney } from './format'
import { computeRooms } from './rooms'
import { parseProject, type Project } from './schema'
import { getWall, splitWall } from './walls'

const load = (): Project => {
  const r = parseProject(fixture)
  if (!r.ok) throw new Error(r.errors.join('\n'))
  return r.project
}
function must<T>(r: { ok: true; project: Project; value: T } | { ok: false; reason: string }) {
  if (!r.ok) throw new Error(r.reason)
  return r
}
const M2 = 1e6
const TOL = 0.0001 * M2
const areas = (p: Project, view: 'existing' | 'project') => Object.fromEntries(computeRooms(p, view).map((r) => [r.label?.name ?? '?', r.area]))

describe('appartement de test : premier tableau', () => {
  it('mobilier 849,00 €, travaux 480,00 €, total 1 329,00 € provisoire, 1 prix manquant', () => {
    const b = computeBudget(load())
    expect(b.furniture).toBe(84900)
    expect(b.works).toBe(48000)
    expect(b.total).toBe(132900)
    expect(b.missingCount).toBe(1)
  })
})

describe('casser w8 : second tableau', () => {
  const broken = () => must(demolishWall(load(), 'w8')).project

  it('vue Projet : 2 pièces, séjour agrandi 41,2275 m², salle de bain 6,2525 m²', () => {
    const p = broken()
    expect(computeRooms(p, 'project')).toHaveLength(2)
    const a = areas(p, 'project')
    expect(Math.abs(a['Séjour']! - 41.2275 * M2)).toBeLessThan(TOL)
    expect(Math.abs(a['Salle de bain']! - 6.2525 * M2)).toBeLessThan(TOL)
  })

  it('travaux 580,00 €, total 1 429,00 € provisoire, 1 prix manquant', () => {
    const b = computeBudget(broken())
    expect(b.works).toBe(58000)
    expect(b.total).toBe(142900)
    expect(b.missingCount).toBe(1)
  })

  it('une seule ligne forfaitaire liée au mur, au prix des réglages', () => {
    const p = broken()
    expect(getWall(p, 'w8')!.status).toBe('demolished')
    expect(p.works.filter((t) => t.wallId === 'w8')).toEqual([
      { id: 't2', label: 'Démolition du mur w8', unit: 'fixed', quantity: 1, unitPrice: 10000, wallId: 'w8' },
    ])
    expect(demolishWall(p, 'w8').ok).toBe(false)
  })

  it('vue Existant : les trois pièces d’origine restent inchangées', () => {
    const a = areas(broken(), 'existing')
    expect(Math.abs(a['Séjour']! - 29.1 * M2)).toBeLessThan(TOL)
    expect(Math.abs(a['Chambre']! - 11.7425 * M2)).toBeLessThan(TOL)
    expect(Math.abs(a['Salle de bain']! - 6.2525 * M2)).toBeLessThan(TOL)
  })

  it('restaurer w8 ramène toutes les valeurs du premier tableau', () => {
    const p = must(restoreWall(broken(), 'w8')).project
    expect(getWall(p, 'w8')!.status).toBe('existing')
    expect(p.works).toEqual(load().works)
    const b = computeBudget(p)
    expect([b.furniture, b.works, b.total, b.missingCount]).toEqual([84900, 48000, 132900, 1])
    const a = areas(p, 'project')
    expect(computeRooms(p, 'project')).toHaveLength(3)
    expect(Math.abs(a['Séjour']! - 29.1 * M2)).toBeLessThan(TOL)
    expect(Math.abs(a['Chambre']! - 11.7425 * M2)).toBeLessThan(TOL)
    expect(Math.abs(a['Salle de bain']! - 6.2525 * M2)).toBeLessThan(TOL)
  })
})

describe('murs porteurs ou inconnus', () => {
  it('l’avertissement concerne les murs porteurs et inconnus, pas les non porteurs', () => {
    const p = load()
    expect(needsBearingWarning(p, 'w1')).toBe(true) // porteur
    expect(needsBearingWarning(p, 'w9')).toBe(true) // inconnu
    expect(needsBearingWarning(p, 'w8')).toBe(false) // non porteur
  })
  it('casser un mur porteur crée une ligne sans prix : le total reste provisoire', () => {
    const p = must(demolishWall(load(), 'w1')).project
    expect(p.works.find((t) => t.wallId === 'w1')!.unitPrice).toBeNull()
    const b = computeBudget(p)
    expect(b.works).toBe(48000) // la ligne sans prix n'entre pas dans la somme
    expect(b.missingCount).toBe(2)
  })
  it('un mur inconnu reçoit le prix par défaut', () => {
    const p = must(demolishWall(load(), 'w9')).project
    expect(p.works.find((t) => t.wallId === 'w9')!.unitPrice).toBe(10000)
  })
})

describe('casser une moitié de mur', () => {
  it('après une coupe, chaque moitié se casse et se restaure seule', () => {
    // w10 va de n8 (5000, 4000) à n4 (8200, 4000) : coupe à x = 6600.
    const { project, value } = must(splitWall(load(), 'w10', { x: 6600, y: 4000 }))
    const p = must(demolishWall(project, value.newWallId)).project
    expect(getWall(p, 'w10')!.status).toBe('existing')
    expect(getWall(p, value.newWallId)!.status).toBe('demolished')
    expect(p.works.filter((t) => t.wallId)).toHaveLength(1)
    // Un mur démoli ne se coupe plus.
    expect(splitWall(p, value.newWallId, { x: 7400, y: 4000 }).ok).toBe(false)
  })
})

describe('règles', () => {
  it('un mur ajouté ne se casse pas : on le supprime', () => {
    const p = load()
    const q = { ...p, walls: p.walls.map((w) => (w.id === 'w8' ? { ...w, status: 'new' as const } : w)) }
    expect(demolishWall(q, 'w8').ok).toBe(false)
  })
  it('la vue Existant devient en lecture seule dès qu’un mur est cassé ou ajouté', () => {
    expect(hasWallChanges(load())).toBe(false)
    expect(hasWallChanges(must(demolishWall(load(), 'w8')).project)).toBe(true)
  })
  it('lignes libres : ajout, prix au m² arrondi au centime, suppression', () => {
    let p = load()
    const { project, value } = must(addWork(p))
    p = project
    expect(computeBudget(p).missingCount).toBe(2) // nouvelle ligne sans prix
    p = must(updateWork(p, value.workId, { label: 'Parquet', unit: 'm2', quantity: 12.345, unitPrice: 3999 })).project
    // 12,345 × 39,99 € = 493,676… € → 493,68 €
    expect(computeBudget(p).works).toBe(48000 + 49368)
    expect(deleteWork(p, value.workId).ok).toBe(true)
  })
  it('la ligne d’une démolition ne se supprime pas à la main et reste un forfait', () => {
    const p = must(demolishWall(load(), 'w8')).project
    expect(deleteWork(p, 't2').ok).toBe(false)
    expect(updateWork(p, 't2', { quantity: 2 }).ok).toBe(false)
    expect(updateWork(p, 't2', { unitPrice: 25000 }).ok).toBe(true)
  })
  it('un objet possédé n’est jamais compté, ni comme prix manquant', () => {
    const p = load()
    const owned = { ...p, items: p.items.map((i) => ({ ...i, owned: true })) }
    const b = computeBudget(owned)
    expect([b.furniture, b.missingCount]).toEqual([0, 0])
  })
})

describe('export CSV pour Excel en français', () => {
  const csv = budgetCsv(load())
  it('UTF-8 avec BOM, point-virgule, fins de ligne CRLF', () => {
    expect(csv.startsWith('﻿Catégorie;Libellé;Quantité;Unité;Prix unitaire (€);Montant (€);Remarque\r\n')).toBe(true)
    expect(csv.endsWith('\r\n')).toBe(true)
  })
  it('virgule décimale, accents et prix manquants', () => {
    const lines = csv.split('\r\n')
    expect(lines).toContain('Mobilier et équipement;Canapé fictif;1;unité;499,00;499,00;')
    expect(lines).toContain('Mobilier et équipement;Îlot fictif sans prix;1;unité;;;Prix à renseigner')
    expect(lines).toContain('Travaux;Peinture (prix fictif);40;m²;12,00;480,00;')
    expect(lines).toContain('Total;Appartement de test;;;;1329,00;Total provisoire : 1 prix à renseigner')
  })
  it('les champs contenant un point-virgule ou des guillemets sont protégés', () => {
    const p = load()
    const q = { ...p, works: [{ ...p.works[0]!, label: 'Peinture "mate"; 2 couches' }] }
    expect(budgetCsv(q)).toContain('Travaux;"Peinture ""mate""; 2 couches";40;')
  })
})

describe('format de l’argent', () => {
  it('affiche et lit les montants en français', () => {
    expect(formatMoney(123450).replace(/\s/g, ' ')).toBe('1 234,50 €')
    expect(formatMoneyDelta(10000).replace(/\s/g, ' ')).toBe('+100,00 €')
    expect(formatMoneyDelta(-2550).replace(/\s/g, ' ')).toBe('−25,50 €')
    expect(parseMoney('1 234,50')).toBe(123450)
    expect(parseMoney('99.9 €')).toBe(9990)
    expect(parseMoney('')).toBeNull()
    expect(parseMoney('abc')).toBeUndefined()
    expect(moneyToInput(10000)).toBe('100')
    expect(moneyToInput(1250)).toBe('12,50')
    expect(moneyToInput(null)).toBe('')
  })
})
