import { describe, expect, it } from 'vitest'
import fixture from '../../fixtures/appartement-test.json'
import { compareProjects } from './compare'
import { demolishWall } from './costs'
import { parseProject, type Project } from './schema'

const base = (): Project => {
  const r = parseProject(fixture)
  if (!r.ok) throw new Error(r.errors.join())
  return r.project
}

describe('comparaison de variantes', () => {
  it('aligne les lignes, marque les absentes et les prix inconnus, calcule les écarts', () => {
    const a = { ...base(), id: 'a', name: 'Cuisine fermée' }
    // Variante B : cloison w8 cassée (100 €), canapé retiré, îlot à 150 €.
    const d = demolishWall({ ...base(), id: 'b', name: 'Cuisine ouverte' }, 'w8')
    if (!d.ok) throw new Error(d.reason)
    const b: Project = {
      ...d.project,
      items: d.project.items.filter((i) => i.productId !== 'p1'),
      products: d.project.products.map((p) => (p.id === 'p3' ? { ...p, price: 15000 } : p)),
    }
    const c = compareProjects([a, b])
    expect(c.columns.map((x) => [x.name, x.furniture, x.works, x.total, x.missingCount, x.demolishedWalls, x.rooms.length])).toEqual([
      ['Cuisine fermée', 84900, 48000, 132900, 1, 0, 3],
      ['Cuisine ouverte', 50000, 58000, 108000, 0, 1, 2],
    ])
    const row = (label: string) => c.rows.find((r) => r.label === label)!.cells
    expect(row('Canapé fictif')).toEqual([{ state: 'ok', quantity: '1', amount: 49900 }, { state: 'absent' }])
    expect(row('Îlot fictif sans prix')).toEqual([{ state: 'missing', quantity: '1' }, { state: 'ok', quantity: '1', amount: 15000 }])
    expect(row('Démolition du mur w8')).toEqual([{ state: 'absent' }, { state: 'ok', quantity: '1 forfait', amount: 10000 }])
    // Mobilier d'abord, puis travaux.
    expect(c.rows.map((r) => r.kind)).toEqual(['furniture', 'furniture', 'furniture', 'work', 'work'])
    // 1 080 − 1 329 = −249 €, provisoire car la variante A a un prix inconnu.
    expect(c.deltas).toEqual([
      { amount: 0, provisional: true },
      { amount: -24900, provisional: true },
    ])
    // Un total provisoire : pas de « moins cher » annoncé.
    expect(c.cheapest).toEqual([])
  })

  it('signale le total le plus bas quand tous les totaux sont complets', () => {
    const priced = (id: string, price: number): Project => ({ ...base(), id, name: id, products: base().products.map((p) => (p.id === 'p3' ? { ...p, price } : p)) })
    expect(compareProjects([priced('a', 20000), priced('b', 10000), priced('c', 10000)]).cheapest).toEqual(['b', 'c'])
    expect(compareProjects([priced('a', 10000), priced('b', 10000)]).cheapest).toEqual([])
  })
})
