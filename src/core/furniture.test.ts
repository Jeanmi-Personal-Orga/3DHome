import { describe, expect, it } from 'vitest'
import fixture from '../../fixtures/appartement-test.json'
import { CATALOG, catalogEntry, SETS } from './catalog'
import { computeBudget } from './costs'
import {
  convexOverlap,
  deleteItem,
  duplicateItem,
  footprint,
  itemConflicts,
  moveItem,
  placeCatalogItem,
  placeSet,
  resizeItem,
  rotateItem,
  rotationFacing,
  updateItem,
  refreshPrice,
  updateProduct,
} from './furniture'
import { itemParts } from './furniture3d'
import { dot, leftNormal, normalize } from './geometry'
import { createEmptyProject, parseProject, type Project } from './schema'
import { addWall, type WallProps } from './walls'

const load = (): Project => {
  const r = parseProject(fixture)
  if (!r.ok) throw new Error(r.errors.join('\n'))
  return r.project
}
function must<T>(r: { ok: true; project: Project; value: T } | { ok: false; reason: string }) {
  if (!r.ok) throw new Error(r.reason)
  return r
}
const opts = { tolerance: 300 }
const props: WallProps = { thickness: 200, height: 2500, status: 'existing', structure: 'unknown' }

describe('catalogue générique', () => {
  it('contient les objets de départ de ETAPES.md, rangés par pièce', () => {
    const names = CATALOG.map((c) => c.name)
    for (const n of ['Meuble bas', 'Meuble haut', 'Évier', 'Plaque de cuisson', 'Four', 'Réfrigérateur', 'Lave-vaisselle', 'Îlot', 'Table', 'Chaise',
      'Lit simple', 'Lit double', 'Chevet', 'Commode', 'Armoire', 'Canapé', 'Fauteuil', 'Table basse', 'Meuble TV', 'Bibliothèque', 'Tapis',
      'Douche', 'Baignoire', 'Lavabo', 'WC', 'Lave-linge', 'Bureau', 'Chaise de bureau', 'Étagère', 'Luminaire', 'Plante'])
      expect(names).toContain(n)
    // Les 31 objets d'origine gardent leur clé (= leur catégorie) ; s'y ajoutent des tailles courantes.
    expect(CATALOG.slice(0, 31).every((c) => c.key === c.category)).toBe(true)
    expect(new Set(CATALOG.map((c) => c.key)).size).toBe(CATALOG.length)
    expect(new Set(CATALOG.map((c) => c.name)).size).toBe(CATALOG.length)
    expect(new Set(CATALOG.map((c) => c.room))).toEqual(new Set(['kitchen', 'bedroom', 'living', 'bathroom', 'entry', 'office', 'storage']))
  })

  it('catalogue étendu : plusieurs tailles standard par pièce', () => {
    const named = (n: string) => CATALOG.find((c) => c.name === n)!
    for (const [n, w] of [
      ['Meuble bas 30 cm', 300],
      ['Meuble bas 40 cm', 400],
      ['Meuble bas', 600],
      ['Meuble bas 80 cm', 800],
      ['Lit simple', 900],
      ['Lit 140 cm', 1400],
      ['Lit double', 1600],
      ['Lit 180 cm', 1800],
    ] as const)
      expect(named(n).width).toBe(w)
    for (const n of ['Colonne four', 'Hotte', 'Plan de travail 120 cm', 'Canapé d’angle', 'Armoire 3 portes', 'Meuble double vasque 120 cm', 'Sèche-linge', 'Meuble à chaussures', 'Bureau d’angle'])
      expect(named(n)).toBeDefined()
    const count = (room: string) => CATALOG.filter((c) => c.room === room).length
    expect(count('kitchen')).toBeGreaterThanOrEqual(25)
    for (const room of ['bedroom', 'living', 'bathroom']) expect(count(room)).toBeGreaterThanOrEqual(10)
    expect(count('entry')).toBeGreaterThanOrEqual(5)
    // Une variante garde la forme 3D et la hauteur de pose de sa catégorie.
    expect(named('Meuble haut 40 cm')).toMatchObject({ category: 'wall-cabinet', elevation: 1400 })
  })

  it('le plan de travail se pose sur les meubles bas, la hotte au-dessus de la plaque, sans conflit', () => {
    let p = { ...createEmptyProject('t', 'Test', '2026-12-15T10:00:00.000Z') }
    for (const key of ['base-cabinet', 'worktop', 'cooktop', 'hood', 'wall-cabinet'])
      p = must(placeCatalogItem(p, key, { x: key === 'cooktop' || key === 'hood' ? 2000 : 0, y: 0 }, { tolerance: 0 })).project
    expect(itemConflicts(p).size).toBe(0)
  })

  it('aucun objet générique n’a de prix inventé', () => {
    let p = createEmptyProject('t', 'Test', '2026-12-15T10:00:00.000Z')
    for (const c of CATALOG) p = must(placeCatalogItem(p, c.key, { x: 0, y: 0 }, opts)).project
    for (const s of SETS) p = must(placeSet(p, s.key, { x: 0, y: 0 }, opts)).project
    expect(p.products.length).toBeGreaterThan(0)
    for (const pr of p.products) expect([pr.price, pr.priceDate, pr.url, pr.brand]).toEqual([null, null, null, null])
    const b = computeBudget(p)
    expect(b.furniture).toBe(0)
    expect(b.missingCount).toBe(p.products.length)
  })

  it('poser deux fois le même objet partage la même fiche', () => {
    let p = createEmptyProject('t', 'Test', '2026-12-15T10:00:00.000Z')
    p = must(placeCatalogItem(p, 'chair', { x: 0, y: 0 }, opts)).project
    p = must(placeCatalogItem(p, 'chair', { x: 1000, y: 0 }, opts)).project
    expect(p.products).toHaveLength(1)
    expect(computeBudget(p).lines[0]).toMatchObject({ kind: 'furniture', quantity: 2 })
  })
})

describe('accrochage le long des murs', () => {
  it('contre le mur du haut : dos contre la face intérieure, sans rotation', () => {
    // w1 : y = 0, épaisseur 200 → face intérieure en y = 100. Meuble bas de 600 de profondeur : centre en y = 400.
    const { project, value } = must(placeCatalogItem(load(), 'base-cabinet', { x: 2500, y: 500 }, opts))
    expect(project.items.find((i) => i.id === value.itemId)).toMatchObject({ x: 2500, y: 400, rotation: 0 })
  })

  it('contre le mur de droite : tourné de 90° pour avoir le dos au mur', () => {
    // w3 : x = 8200 → face intérieure en x = 8100 ; normale vers la pièce (−1, 0).
    const { project, value } = must(placeCatalogItem(load(), 'wardrobe', { x: 7600, y: 2000 }, opts))
    const i = project.items.find((x) => x.id === value.itemId)!
    expect(i).toMatchObject({ x: 8100 - 300, y: 2000, rotation: 90 })
  })

  it('dans un angle, le meuble s’arrête contre le mur voisin', () => {
    // Réfrigérateur visé tout près du coin haut-gauche : il bute contre la face de w7 (x = 100).
    const { project, value } = must(placeCatalogItem(load(), 'fridge', { x: 150, y: 450 }, opts))
    const i = project.items.find((x) => x.id === value.itemId)!
    expect(i.x).toBe(100 + 300)
  })

  it('un meuble s’aligne contre un mur en biais', () => {
    let p = createEmptyProject('t', 'Test', '2026-12-15T10:00:00.000Z')
    const r = addWall(p, { x: 0, y: 0 }, { x: 4000, y: 3000 }, props)
    if (!r.ok) throw new Error(r.reason)
    p = r.project
    // Point visé du côté gauche du mur (vers le bas-gauche à l'écran).
    const { project, value } = must(placeCatalogItem(p, 'dresser', { x: 1700, y: 1600 }, opts))
    const item = project.items.find((x) => x.id === value.itemId)!
    const u = normalize({ x: 4000, y: 3000 })
    const n = leftNormal(u) // (−0,6 ; 0,8) : côté du point visé
    expect(item.rotation).toBeCloseTo(rotationFacing(n), 6)
    // Les deux coins du dos touchent la face (à 100 mm de l'axe) ; l'avant est à 100 + 500 mm.
    const corners = footprint(item, 1000, 500, item.rotation).map((c) => dot(c, n))
    expect(corners[0]).toBeCloseTo(100, 0)
    expect(corners[1]).toBeCloseTo(100, 0)
    expect(corners[2]).toBeCloseTo(600, 0)
    expect(corners[3]).toBeCloseTo(600, 0)
    expect(itemConflicts(project).size).toBe(0)
  })

  it('loin des murs, ou avec l’accrochage désactivé, l’objet reste où on le pose', () => {
    const p = load()
    const far = must(placeCatalogItem(p, 'armchair', { x: 2500, y: 3000 }, opts))
    expect(far.project.items.at(-1)).toMatchObject({ x: 2500, y: 3000, rotation: 0 })
    const off = must(placeCatalogItem(p, 'armchair', { x: 2500, y: 500 }, { ...opts, disabled: true }))
    expect(off.project.items.at(-1)).toMatchObject({ x: 2500, y: 500 })
  })

  it('déplacer un objet près d’un mur l’y accroche', () => {
    const p = must(moveItem(load(), 'i3', { x: 2500, y: 5800 }, opts)).project
    // w6 : y = 6200 → face intérieure 6100 ; îlot de 800 de profondeur, dos au mur : centre 5700, tourné de 180°.
    expect(p.items.find((i) => i.id === 'i3')).toMatchObject({ x: 2500, y: 5700, rotation: 180 })
  })
})

describe('dimensions et fiches', () => {
  it('changer les dimensions d’un objet ne modifie pas les autres', () => {
    let p = createEmptyProject('t', 'Test', '2026-12-15T10:00:00.000Z')
    p = must(placeCatalogItem(p, 'chair', { x: 0, y: 0 }, opts)).project
    p = must(placeCatalogItem(p, 'chair', { x: 1000, y: 0 }, opts)).project
    const [a, b] = p.items
    const { project, value } = must(resizeItem(p, a!.id, { width: 600 }))
    expect(value.productId).not.toBe(b!.productId)
    expect(project.products.find((x) => x.id === b!.productId)!.width).toBe(450)
    expect(project.products.find((x) => x.id === value.productId)!.width).toBe(600)
    expect(project.items.find((x) => x.id === b!.id)!.productId).toBe(b!.productId)
  })

  it('un objet seul sur sa fiche la modifie directement', () => {
    const { project, value } = must(resizeItem(load(), 'i1', { width: 2400 }))
    expect(value.productId).toBe('p1')
    expect(project.products).toHaveLength(4)
    expect(project.products.find((x) => x.id === 'p1')!.width).toBe(2400)
  })

  it('la forme 3D s’adapte aux dimensions et reste dans la boîte de l’objet', () => {
    for (const c of CATALOG) {
      for (const [w, d, h] of [
        [c.width, c.depth, c.height],
        [c.width * 1.5, c.depth * 0.8, c.height * 1.2],
      ] as const) {
        const parts = itemParts(c.category, w, d, h)
        expect(parts.length).toBeGreaterThan(0)
        for (const q of parts) {
          // Poignées et vasques peuvent dépasser d'un centimètre.
          expect(Math.abs(q.x) + q.sx / 2).toBeLessThanOrEqual(w / 2 + 15)
          expect(Math.abs(q.y) + q.sy / 2).toBeLessThanOrEqual(d / 2 + 15)
          expect(q.z - q.sz / 2).toBeGreaterThanOrEqual(-0.001)
          expect(q.z + q.sz / 2).toBeLessThanOrEqual(h + 15)
          expect(Math.min(q.sx, q.sy, q.sz)).toBeGreaterThan(0)
        }
      }
    }
    const narrow = itemParts('double-bed', 1400, 2000, 900)
    const wide = itemParts('double-bed', 1800, 2000, 900)
    expect(wide[0]!.sx - narrow[0]!.sx).toBe(400)
  })

  it('un prix saisi est daté du jour', () => {
    const p = must(updateProduct(load(), 'p3', { price: 89900 }, '2026-12-15')).project
    expect(p.products.find((x) => x.id === 'p3')).toMatchObject({ price: 89900, priceDate: '2026-12-15' })
    expect(computeBudget(p).missingCount).toBe(0)
  })
})

describe('« Je l’ai déjà », tourner, dupliquer, supprimer', () => {
  it('« Je l’ai déjà » retire l’objet du total', () => {
    const before = computeBudget(load())
    const p = must(updateItem(load(), 'i1', { owned: true })).project
    expect(computeBudget(p).furniture).toBe(before.furniture - 49900)
  })
  it('tourner de 90° et dupliquer', () => {
    let p = must(rotateItem(load(), 'i1', 90)).project
    expect(p.items.find((i) => i.id === 'i1')!.rotation).toBe(90)
    p = must(rotateItem(p, 'i1', 300)).project
    expect(p.items.find((i) => i.id === 'i1')!.rotation).toBe(30)
    const d = must(duplicateItem(load(), 'i2'))
    const copy = d.project.items.find((i) => i.id === d.value.itemId)!
    expect(copy.productId).toBe('p2')
    expect(computeBudget(d.project).furniture).toBe(84900 + 35000)
  })
  it('supprimer le dernier objet d’une fiche garde la fiche dans « Mes produits »', () => {
    // p1 a un prix : c'est un produit de l'utilisateur, pas une copie du catalogue.
    const p = must(deleteItem(load(), 'i1')).project
    expect(p.items.find((x) => x.id === 'i1')).toBeUndefined()
    expect(p.products.find((x) => x.id === 'p1')).toMatchObject({ name: 'Canapé fictif', price: 49900 })
  })
  it('une simple copie du catalogue disparaît avec son dernier objet', () => {
    const empty = { ...load(), items: [], products: [] }
    const placed = must(placeCatalogItem(empty, 'chair', { x: 4000, y: 3000 }, opts))
    expect(placed.project.products).toHaveLength(1)
    expect(must(deleteItem(placed.project, placed.value.itemId)).project.products).toEqual([])
    // Une fois son prix saisi, ce n'est plus une copie : elle reste.
    const priced = must(updateProduct(placed.project, placed.project.products[0]!.id, { price: 4500 }, '2026-12-15')).project
    expect(must(deleteItem(priced, placed.value.itemId)).project.products).toHaveLength(1)
  })
})

describe('ensembles', () => {
  it('« Cuisine en ligne » contre le mur du haut : tout est dos au mur, sans chevauchement', () => {
    // Le canapé fictif du fichier de test (i1) occupe déjà ce mur : on part d'une pièce sans meubles.
    const empty = { ...load(), items: [], products: [] }
    const { project, value } = must(placeSet(empty, 'kitchen-line', { x: 2500, y: 300 }, opts))
    expect(value.itemIds).toHaveLength(8)
    for (const id of value.itemIds) {
      const i = project.items.find((x) => x.id === id)!
      const pr = project.products.find((x) => x.id === i.productId)!
      expect(i.rotation).toBe(0)
      expect(i.y - pr.depth / 2).toBe(100) // dos sur la face intérieure de w1
      if (pr.category === 'wall-cabinet') expect(i.elevation).toBe(1400)
    }
    const conflicts = itemConflicts(project)
    for (const id of value.itemIds) expect(conflicts.has(id)).toBe(false)
  })
  it('« Cuisine en ligne » : chaque meuble haut est centré sur l’évier, le lave-vaisselle et la plaque', () => {
    const els = SETS.find((x) => x.key === 'kitchen-line')!.elements
    const xOf = (c: string) => els.find((e) => e.category === c)!.x
    const cabinets = els.filter((e) => e.category === 'wall-cabinet').map((e) => e.x)
    expect(cabinets).toEqual([xOf('sink'), xOf('dishwasher'), xOf('cooktop')])
  })
  it('poser un ensemble sur un meuble existant signale le chevauchement', () => {
    const { project, value } = must(placeSet(load(), 'kitchen-line', { x: 2500, y: 300 }, opts))
    const conflicts = itemConflicts(project)
    expect(conflicts.has('i1')).toBe(true) // canapé fictif, x de 200 à 2 200
    expect(conflicts.has(value.itemIds[0]!)).toBe(true) // réfrigérateur, x de 900 à 1 500
  })
  it('« Chambre double » contre un mur en biais suit le mur', () => {
    let p = createEmptyProject('t', 'Test', '2026-12-15T10:00:00.000Z')
    const r = addWall(p, { x: 0, y: 0 }, { x: 8000, y: 6000 }, props)
    if (!r.ok) throw new Error(r.reason)
    p = r.project
    const { project, value } = must(placeSet(p, 'double-bedroom', { x: 3500, y: 3000 }, opts))
    const n = leftNormal(normalize({ x: 8000, y: 6000 }))
    for (const id of value.itemIds) expect(project.items.find((x) => x.id === id)!.rotation).toBeCloseTo(rotationFacing(n), 6)
    expect(itemConflicts(project).size).toBe(0)
  })
  it('les objets d’un ensemble sont ensuite indépendants', () => {
    const { project, value } = must(placeSet(load(), 'living-room', { x: 2500, y: 3000 }, opts))
    const moved = must(moveItem(project, value.itemIds[0]!, { x: 1000, y: 3000 }, { ...opts, disabled: true })).project
    expect(moved.items.find((i) => i.id === value.itemIds[1])).toEqual(project.items.find((i) => i.id === value.itemIds[1]))
  })
})

describe('chevauchements signalés', () => {
  it('l’appartement de test n’en a aucun', () => {
    expect(itemConflicts(load()).size).toBe(0)
  })
  it('un objet dans un mur ou sur un autre est signalé ; posé dessus, non', () => {
    const p = load()
    const inWall = must(moveItem(p, 'i3', { x: 5000, y: 3000 }, { ...opts, disabled: true })).project
    expect(itemConflicts(inWall).has('i3')).toBe(true)
    const stacked = must(moveItem(p, 'i3', { x: 1200, y: 4600 }, { ...opts, disabled: true })).project // sur la table
    expect([...itemConflicts(stacked)].sort()).toEqual(['i3', 'i4'])
    // Un meuble haut au-dessus d'un meuble bas n'est pas un chevauchement.
    let k = must(placeCatalogItem(p, 'base-cabinet', { x: 2500, y: 400 }, opts)).project
    k = must(placeCatalogItem(k, 'wall-cabinet', { x: 2500, y: 300 }, opts)).project
    expect(itemConflicts(k).size).toBe(0)
  })
  it('deux objets qui se touchent ne sont pas signalés', () => {
    const a = footprint({ x: 0, y: 0 }, 600, 600, 0)
    const b = footprint({ x: 600, y: 0 }, 600, 600, 0)
    expect(convexOverlap(a, b)).toBe(0)
    expect(convexOverlap(a, footprint({ x: 500, y: 0 }, 600, 600, 0))).toBeCloseTo(100)
  })
  it('un tapis sous la table basse n’est pas signalé', () => {
    const { project } = must(placeSet(load(), 'living-room', { x: 2500, y: 3000 }, opts))
    const rug = project.products.find((x) => x.category === 'rug')!
    const rugItem = project.items.find((i) => i.productId === rug.id)!
    expect(itemConflicts(project).has(rugItem.id)).toBe(false)
  })
})

// Garde-fou : chaque élément d'ensemble existe dans le catalogue.
it('les ensembles n’utilisent que des objets du catalogue', () => {
  for (const s of SETS) for (const el of s.elements) expect(catalogEntry(el.category)).toBeDefined()
})

describe('actualiser un prix', () => {
  it('un prix revérifié reprend la date du jour, même inchangé', () => {
    const p = must(refreshPrice(load(), 'p1', 49900, '2027-02-01')).project
    expect(p.products.find((x) => x.id === 'p1')).toMatchObject({ price: 49900, priceDate: '2027-02-01' })
    expect(refreshPrice(load(), 'p1', 0, '2027-02-01').ok).toBe(false)
    expect(refreshPrice(load(), 'inconnu', 100, '2027-02-01').ok).toBe(false)
  })
})
