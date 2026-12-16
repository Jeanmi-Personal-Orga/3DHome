import { describe, expect, it } from 'vitest'
import { computeBudget } from './costs'
import { addToLibrary, copyToProject, emptyLibrary, parseLibrary, placeLibraryProduct, removeFromLibrary, type ProductFields } from './library'
import { createEmptyProject, projectSchema } from './schema'

const sofa: ProductFields = {
  name: 'Canapé gris',
  category: 'sofa',
  width: 2100,
  depth: 950,
  height: 850,
  price: 123450,
  priceDate: '2026-12-01',
  url: 'https://exemple.fr/canape',
  imageId: null,
  brand: 'Marque A',
  color: '#7a8a99',
  modelId: null,
}
const lamp: ProductFields = { ...sofa, name: 'Lampe', category: 'floor-lamp', width: 300, depth: 300, height: 1600, price: null, priceDate: null, url: null, brand: null }
const project = () => createEmptyProject('p', 'Projet', '2026-12-15T10:00:00.000Z')

describe('bibliothèque partagée', () => {
  it('ajoute des fiches avec leurs propres identifiants, sans doublon', () => {
    const a = addToLibrary(emptyLibrary(), [sofa, lamp, sofa])
    expect(a.added).toEqual(['l1', 'l2'])
    expect(a.skipped).toBe(1)
    // Même produit au prix mis à jour : toujours le même produit, pas de doublon.
    const b = addToLibrary(a.library, [{ ...sofa, price: 99900 }])
    expect(b.added).toEqual([])
    expect(b.library.products).toHaveLength(2)
    expect(parseLibrary(b.library).ok).toBe(true)
  })

  it('garde le modèle 3D d’une fiche, et le recopie dans le projet', () => {
    const withModel = { ...sofa, modelId: 'b'.repeat(24) }
    const { library } = addToLibrary(emptyLibrary(), [withModel])
    expect(library.products[0]!.modelId).toBe('b'.repeat(24))
    const copied = copyToProject(project(), library.products[0]!)
    expect(copied.project.products.find((x) => x.id === copied.productId)!.modelId).toBe('b'.repeat(24))
  })

  it('le modèle 3D compte : une fiche sans modèle n’est pas réutilisée pour un produit qui en a un, et la bibliothèque reçoit le modèle', () => {
    const withModel = { ...sofa, modelId: 'c'.repeat(24) }
    // Le projet a déjà le même canapé, sans modèle : poser celui de la bibliothèque crée une fiche avec modèle.
    const start = copyToProject(project(), { ...sofa, id: 'l9' }).project
    const placed = copyToProject(start, { ...withModel, id: 'l1' })
    expect(placed.project.products).toHaveLength(2)
    expect(placed.project.products.find((x) => x.id === placed.productId)!.modelId).toBe('c'.repeat(24))
    // La bibliothèque a le canapé sans modèle : garder la fiche avec modèle lui donne ce modèle, sans doublon.
    const lib = addToLibrary(emptyLibrary(), [sofa]).library
    const r = addToLibrary(lib, [withModel])
    expect(r.library.products).toHaveLength(1)
    expect(r.library.products[0]!.modelId).toBe('c'.repeat(24))
    expect(r.added).toEqual([r.library.products[0]!.id])
    // Déjà là, même modèle : ignorée.
    expect(addToLibrary(r.library, [withModel]).skipped).toBe(1)
  })

  it('retire une fiche', () => {
    const { library } = addToLibrary(emptyLibrary(), [sofa, lamp])
    expect(removeFromLibrary(library, 'l1').products.map((x) => x.name)).toEqual(['Lampe'])
  })

  it('refuse un fichier abîmé : version inconnue, prix négatif, identifiant en double', () => {
    expect(parseLibrary({ version: 3, products: [] }).ok).toBe(false)
    expect(parseLibrary({ version: 2, products: [{ ...sofa, id: 'l1', price: -1 }] }).ok).toBe(false)
    expect(parseLibrary({ version: 2, products: [{ ...sofa, id: 'l1' }, { ...lamp, id: 'l1' }] }).ok).toBe(false)
    expect(parseLibrary({ version: 1, products: [{ ...lamp, id: 'l1' }] }).ok).toBe(true)
  })

  it('poser un produit de la bibliothèque le copie dans le projet, qui reste complet à lui seul', () => {
    const { library } = addToLibrary(emptyLibrary(), [sofa])
    const r = placeLibraryProduct(project(), library.products[0]!, { x: 1000, y: 1000 }, { tolerance: 300 })
    if (!r.ok) throw new Error(r.reason)
    expect(r.value.productId).toBe('p1')
    expect(r.project.products[0]).toEqual({ ...sofa, id: 'p1' })
    expect(r.project.items[0]).toMatchObject({ productId: 'p1', x: 1000, y: 1000, elevation: 0 })
    expect(projectSchema.safeParse(r.project).success).toBe(true)
    expect(computeBudget(r.project).furniture).toBe(123450)

    // Une seconde pose réutilise la même fiche ; changer la bibliothèque ne change pas le projet.
    const again = placeLibraryProduct(r.project, library.products[0]!, { x: 3000, y: 1000 }, { tolerance: 300 })
    if (!again.ok) throw new Error(again.reason)
    expect(again.project.products).toHaveLength(1)
    expect(again.project.items).toHaveLength(2)
  })

  it('un prix différent dans le projet donne une nouvelle fiche, sans toucher l’ancienne', () => {
    const p = { ...project(), products: [{ ...sofa, id: 'p1', price: 99900 }] }
    const c = copyToProject(p, { ...sofa, id: 'l1' })
    expect(c.productId).toBe('p2')
    expect(c.project.products.map((x) => x.price)).toEqual([99900, 123450])
  })

  it('un prix inconnu reste inconnu', () => {
    const { library } = addToLibrary(emptyLibrary(), [lamp])
    const r = placeLibraryProduct(project(), library.products[0]!, { x: 0, y: 0 }, { tolerance: 0 })
    if (!r.ok) throw new Error(r.reason)
    expect(r.project.products[0]!.price).toBeNull()
    expect(computeBudget(r.project).missingCount).toBe(1)
  })
})
