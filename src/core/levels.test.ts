import { describe, expect, it } from 'vitest'
import fixture from '../../fixtures/appartement-test.json'
import { compareProjects } from './compare'
import { budgetCsv, computeBudget } from './costs'
import { deleteItem, placeCatalogItem, placeProduct, resizeItem, updateProduct } from './furniture'
import { addLevel, adjacentLevel, computeProjectBudget, copyWallsFrom, isLevelEmpty, levelBelow, levelList, levelView, mergeLevel, projectBudgetCsv, removeLevel, updateLevel } from './levels'
import { projectImageIds } from './projectFile'
import { MAIN_LEVEL_ID, parseProject, type Project } from './schema'
import { addWall, type Result } from './walls'

const load = (): Project => {
  const r = parseProject(fixture)
  if (!r.ok) throw new Error(r.errors.join())
  return r.project
}

const ok = <T>(r: Result<T>) => {
  if (!r.ok) throw new Error(r.reason)
  return r
}

/** Comme le store : l'opération s'applique à la vue du niveau, puis le résultat reprend sa place. */
const onLevel = <T>(p: Project, levelId: string, op: (v: Project) => Result<T>) => {
  const r = ok(op(levelView(p, levelId)))
  return { project: mergeLevel(p, levelId, r.project), value: r.value }
}

const wallProps = { thickness: 200, height: 2500, status: 'existing' as const, structure: 'unknown' as const }

describe('niveaux', () => {
  it('un nouveau niveau est vide, au-dessus du plus haut : murs 2 500 + plancher 200', () => {
    const p = load()
    expect(levelList(p)).toEqual([{ id: MAIN_LEVEL_ID, name: 'Niveau principal', elevation: 0 }])
    const r = ok(addLevel(p))
    expect(levelList(r.project)).toEqual([
      { id: MAIN_LEVEL_ID, name: 'Niveau principal', elevation: 0 },
      { id: 'niv1', name: 'Étage 1', elevation: 2700 },
    ])
    expect(isLevelEmpty(r.project, 'niv1')).toBe(true)
    const r2 = ok(addLevel(r.project))
    expect(getElevation(r2.project, r2.value.levelId)).toBe(5400)
    expect(parseProject(r2.project).ok).toBe(true)
  })

  it('chaque niveau a son plan ; le niveau principal n’est pas touché, les identifiants sont propres au niveau', () => {
    const base = ok(addLevel(load())).project
    const { project: p, value } = onLevel(base, 'niv1', (v) => addWall(v, { x: 0, y: 0 }, { x: 4000, y: 0 }, wallProps))
    expect(value.wallIds).toEqual(['w1'])
    const up = levelView(p, 'niv1')
    expect(up.walls.map((w) => w.id)).toEqual(['w1'])
    expect(up.nodes).toHaveLength(2)
    // Le plan du niveau principal reste celui de l'appartement de test.
    expect(levelView(p, MAIN_LEVEL_ID).walls).toEqual(load().walls)
    expect(p.walls).toEqual(load().walls)
    // Le fichier reste valide, même avec deux murs « w1 » sur deux niveaux.
    const back = parseProject(JSON.parse(JSON.stringify(p)))
    expect(back.ok).toBe(true)
  })

  it('les produits sont communs : un canapé posé à l’étage compte dans le budget de l’étage et du logement', () => {
    const base = ok(addLevel(load())).project
    const { project: p } = onLevel(base, 'niv1', (v) => placeProduct(v, 'p1', { x: 1000, y: 1000 }, { tolerance: 0 }))
    expect(p.products).toEqual(load().products)
    const b = computeProjectBudget(p)
    expect(b.levels.map((l) => [l.level.name, l.budget.total])).toEqual([
      ['Niveau principal', 132900],
      ['Étage 1', 49900],
    ])
    expect([b.furniture, b.works, b.total, b.missingCount]).toEqual([134800, 48000, 182800, 1])
  })

  it('renommer et régler la hauteur : refus d’un nom vide ou pris, d’une hauteur occupée', () => {
    const p = ok(addLevel(load())).project
    expect(updateLevel(p, 'niv1', { name: '  ' }).ok).toBe(false)
    expect(updateLevel(p, 'niv1', { name: 'niveau principal' }).ok).toBe(false)
    expect(updateLevel(p, 'niv1', { elevation: 0 }).ok).toBe(false)
    expect(updateLevel(p, 'niv1', { elevation: 12.5 }).ok).toBe(false)
    const sous = ok(updateLevel(p, 'niv1', { name: ' Sous-sol ', elevation: -2700 })).project
    expect(levelList(sous).map((l) => l.name)).toEqual(['Sous-sol', 'Niveau principal'])
    const main = ok(updateLevel(sous, MAIN_LEVEL_ID, { name: 'Rez-de-chaussée' })).project
    expect(main.mainLevel).toEqual({ name: 'Rez-de-chaussée', elevation: 0 })
    expect(levelBelow(main, MAIN_LEVEL_ID)?.id).toBe('niv1')
    expect(levelBelow(main, 'niv1')).toBeUndefined()
    expect(adjacentLevel(main, 'niv1', 1)?.id).toBe(MAIN_LEVEL_ID)
    expect(adjacentLevel(main, 'niv1', -1)).toBeUndefined()
  })

  it('supprimer un niveau enlève son contenu ; le niveau principal ne se supprime pas', () => {
    const p = ok(addLevel(load())).project
    expect(removeLevel(p, MAIN_LEVEL_ID).ok).toBe(false)
    expect(removeLevel(p, 'inconnu').ok).toBe(false)
    expect(ok(removeLevel(p, 'niv1')).project).toEqual(load())
  })

  it('reprendre les murs du niveau du dessous : murs existants seulement, sans ouvertures ni meubles', () => {
    let p = ok(addLevel(load())).project
    // Un mur ajouté en bas (travaux) n'est pas repris ; un mur cassé en bas reste un mur existant en haut.
    p = onLevel(p, MAIN_LEVEL_ID, (v) => addWall(v, { x: 100, y: 100 }, { x: 900, y: 100 }, { ...wallProps, status: 'new' })).project
    const r = ok(copyWallsFrom(p, 'niv1', MAIN_LEVEL_ID))
    expect(r.value.walls).toBe(10)
    const up = levelView(r.project, 'niv1')
    expect(up.walls.map((w) => w.id)).toEqual(load().walls.map((w) => w.id))
    expect(up.walls.every((w) => w.status === 'existing' && w.finishes.existing.left === null && w.finishes.existing.right === null)).toBe(true)
    expect(up.nodes).toEqual(load().nodes)
    expect([up.openings, up.items, up.works, up.roomLabels, up.fittings]).toEqual([[], [], [], [], []])
    expect(copyWallsFrom(r.project, 'niv1', MAIN_LEVEL_ID).ok).toBe(false)
    expect(parseProject(r.project).ok).toBe(true)
  })

  it('CSV : un seul niveau garde le format habituel ; plusieurs niveaux ont une colonne « Niveau » et un sous-total chacun', () => {
    const one = load()
    expect(projectBudgetCsv(one)).toBe(budgetCsv(one, computeBudget(one)))
    const base = ok(addLevel(one)).project
    const p = onLevel(base, 'niv1', (v) => placeProduct(v, 'p2', { x: 1000, y: 1000 }, { tolerance: 0 })).project
    const lines = projectBudgetCsv(p).replace('﻿', '').split('\r\n')
    expect(lines[0]).toBe('Niveau;Catégorie;Libellé;Quantité;Unité;Prix unitaire (€);Montant (€);Remarque')
    expect(lines).toContain('Étage 1;Mobilier et équipement;Lit double fictif;1;unité;350,00;350,00;')
    expect(lines).toContain('Niveau principal;Sous-total;;;;;1329,00;1 prix à renseigner')
    expect(lines).toContain('Étage 1;Sous-total;;;;;350,00;')
    expect(lines).toContain(';Total;Appartement de test;;;;1679,00;Total provisoire : 1 prix à renseigner')
  })

  it('variantes : les pièces et les lignes de tous les niveaux comptent', () => {
    const a = load()
    let b = ok(addLevel({ ...a, id: 'b' })).project
    b = onLevel(b, 'niv1', (v) => placeProduct(v, 'p1', { x: 1000, y: 1000 }, { tolerance: 0 })).project
    const c = compareProjects([a, b])
    expect(c.columns[1]!.total - c.columns[0]!.total).toBe(49900)
    expect(c.columns[1]!.rooms.every((r) => r.name.startsWith('Niveau principal · '))).toBe(true)
    const sofa = c.rows.find((r) => r.label === 'Canapé fictif')!
    expect(sofa.cells).toEqual([
      { state: 'ok', quantity: '1', amount: 49900 },
      { state: 'ok', quantity: '1 + 1', amount: 99800 },
    ])
  })

  it('l’image de fond de chaque niveau part avec l’export', () => {
    const p = ok(addLevel(load())).project
    const withBg: Project = { ...p, levels: p.levels.map((l) => ({ ...l, background: { imageId: 'etage.png', mmPerPixel: 10, x: 0, y: 0, opacity: 0.5, locked: false } })) }
    expect(projectImageIds(withBg)).toContain('etage.png')
    expect(isLevelEmpty(withBg, 'niv1')).toBe(false)
  })
})

function getElevation(p: Project, id: string) {
  return levelList(p).find((l) => l.id === id)!.elevation
}

describe('fiches produits communes à tous les niveaux', () => {
  const twoLevels = () => {
    let p = ok(addLevel(load())).project
    const id = p.levels[0]!.id
    // Le même canapé du catalogue sur le niveau principal et sur l'étage.
    p = onLevel(p, MAIN_LEVEL_ID, (v) => placeCatalogItem(v, 'sofa', { x: 2500, y: 3000 }, { tolerance: 0, disabled: true })).project
    const productId = p.items.at(-1)!.productId
    p = onLevel(p, id, (v) => placeCatalogItem(v, 'sofa', { x: 2500, y: 3000 }, { tolerance: 0, disabled: true })).project
    expect(p.levels[0]!.items[0]!.productId).toBe(productId)
    return { p, id, productId }
  }

  it('supprimer un objet sur un niveau ne retire pas une fiche encore utilisée sur un autre', () => {
    const { p, id, productId } = twoLevels()
    const after = onLevel(p, id, (v) => deleteItem(v, v.items[0]!.id)).project
    expect(after.products.some((x) => x.id === productId)).toBe(true)
    expect(parseProject(after).ok).toBe(true)
    // Plus utilisée nulle part : la copie du catalogue disparaît, comme sur un seul niveau.
    const main = after.items.find((x) => x.productId === productId)!
    const none = onLevel(after, MAIN_LEVEL_ID, (v) => deleteItem(v, main.id)).project
    expect(none.products.some((x) => x.id === productId)).toBe(false)
  })

  it('redimensionner un objet sur un niveau ne change pas les objets identiques des autres niveaux', () => {
    const { p, id, productId } = twoLevels()
    const width = p.products.find((x) => x.id === productId)!.width
    const after = onLevel(p, id, (v) => resizeItem(v, v.items[0]!.id, { width: width - 200 })).project
    expect(after.products.find((x) => x.id === productId)!.width).toBe(width)
    const upper = after.levels[0]!.items[0]!
    expect(upper.productId).not.toBe(productId)
    expect(after.products.find((x) => x.id === upper.productId)!.width).toBe(width - 200)
    // Depuis le niveau principal, même chose dans l'autre sens (sur les deux niveaux d'origine).
    const main = p.items.find((x) => x.productId === productId)!
    const back = onLevel(p, MAIN_LEVEL_ID, (v) => resizeItem(v, main.id, { depth: 500 })).project
    expect(back.products.find((x) => x.id === productId)!.depth).not.toBe(500)
    expect(back.levels[0]!.items[0]!.productId).toBe(productId)
    const moved = back.items.find((x) => x.id === main.id)!
    expect(back.products.find((x) => x.id === moved.productId)!.depth).toBe(500)
    // Le nom et le prix, eux, valent pour tous les objets identiques, sur tous les niveaux.
    const renamed = onLevel(after, id, (v) => updateProduct(v, upper.productId, { name: 'Canapé étage' }, '2026-12-16')).project
    expect(renamed.products.find((x) => x.id === upper.productId)!.name).toBe('Canapé étage')
    expect(parseProject(back).ok).toBe(true)
  })
})
