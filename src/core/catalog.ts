/**
 * Catalogue générique (docs/ETAPES.md, étape 5). Formes et dimensions courantes, rangées par pièce.
 * Aucun prix : un objet générique n'a jamais de prix inventé (CLAUDE.md, règle 5).
 */

export type CatalogRoom = 'kitchen' | 'bedroom' | 'living' | 'bathroom' | 'office' | 'storage'

export const ROOM_LABELS: Record<CatalogRoom, string> = {
  kitchen: 'Cuisine',
  bedroom: 'Chambre',
  living: 'Salon',
  bathroom: 'Salle de bain',
  office: 'Bureau',
  storage: 'Rangement',
}

export type CatalogEntry = {
  /** Catégorie du produit : elle détermine la forme 3D. */
  category: string
  name: string
  room: CatalogRoom
  width: number
  depth: number
  height: number
  /** Hauteur de pose par défaut (meuble haut). */
  elevation: number
  color: string
}

const e = (category: string, name: string, room: CatalogRoom, width: number, depth: number, height: number, color: string, elevation = 0): CatalogEntry => ({
  category,
  name,
  room,
  width,
  depth,
  height,
  elevation,
  color,
})

export const CATALOG: CatalogEntry[] = [
  // Cuisine
  e('base-cabinet', 'Meuble bas', 'kitchen', 600, 600, 900, '#e8e4dc'),
  e('wall-cabinet', 'Meuble haut', 'kitchen', 600, 350, 700, '#e8e4dc', 1400),
  e('sink', 'Évier', 'kitchen', 800, 600, 900, '#e8e4dc'),
  e('cooktop', 'Plaque de cuisson', 'kitchen', 600, 600, 900, '#e8e4dc'),
  e('oven', 'Four', 'kitchen', 600, 600, 900, '#d9d6d0'),
  e('fridge', 'Réfrigérateur', 'kitchen', 600, 650, 1850, '#f2f2f0'),
  e('dishwasher', 'Lave-vaisselle', 'kitchen', 600, 600, 900, '#e8e4dc'),
  e('kitchen-island', 'Îlot', 'kitchen', 1200, 800, 900, '#e6e2da'),
  e('table', 'Table', 'kitchen', 1400, 800, 750, '#9c7650'),
  e('chair', 'Chaise', 'kitchen', 450, 500, 900, '#9c7650'),
  // Chambre
  e('single-bed', 'Lit simple', 'bedroom', 900, 2000, 900, '#c8b59b'),
  e('double-bed', 'Lit double', 'bedroom', 1600, 2000, 900, '#c8b59b'),
  e('nightstand', 'Chevet', 'bedroom', 450, 400, 500, '#b89a78'),
  e('dresser', 'Commode', 'bedroom', 1000, 500, 850, '#b89a78'),
  e('wardrobe', 'Armoire', 'bedroom', 1200, 600, 2100, '#d8d2c6'),
  // Salon
  e('sofa', 'Canapé', 'living', 2000, 900, 850, '#7a8a99'),
  e('armchair', 'Fauteuil', 'living', 850, 850, 850, '#8a7a99'),
  e('coffee-table', 'Table basse', 'living', 1100, 600, 400, '#9c7650'),
  e('tv-stand', 'Meuble TV', 'living', 1600, 400, 500, '#5f5a54'),
  e('bookcase', 'Bibliothèque', 'living', 800, 300, 2000, '#b89a78'),
  e('rug', 'Tapis', 'living', 2000, 1400, 10, '#c9b8a0'),
  e('floor-lamp', 'Luminaire', 'living', 400, 400, 1600, '#3f3f3f'),
  e('plant', 'Plante', 'living', 400, 400, 1000, '#5d8a5a'),
  // Salle de bain
  e('shower', 'Douche', 'bathroom', 900, 900, 2000, '#f4f4f2'),
  e('bathtub', 'Baignoire', 'bathroom', 1700, 750, 550, '#f4f4f2'),
  e('washbasin', 'Lavabo', 'bathroom', 600, 450, 850, '#f4f4f2'),
  e('toilet', 'WC', 'bathroom', 380, 650, 780, '#f4f4f2'),
  e('washing-machine', 'Lave-linge', 'bathroom', 600, 600, 850, '#f2f2f0'),
  // Bureau
  e('desk', 'Bureau', 'office', 1200, 600, 750, '#b89a78'),
  e('office-chair', 'Chaise de bureau', 'office', 600, 600, 1000, '#3f3f3f'),
  // Rangement
  e('shelf', 'Étagère', 'storage', 800, 300, 1800, '#b89a78'),
]

export function catalogEntry(category: string): CatalogEntry | undefined {
  return CATALOG.find((c) => c.category === category)
}

/** Tapis : se pose sous les autres meubles sans être signalé comme un chevauchement. */
export const FLOOR_COVERINGS = new Set(['rug'])

/**
 * Élément d'un ensemble, dans le repère de l'ensemble : x le long du mur (centré sur l'ensemble),
 * y en s'éloignant du mur (0 = dos contre le mur), rotation relative en degrés.
 */
export type SetElement = { category: string; x: number; y: number; rotation: number; elevation?: number }

export type FurnitureSet = { key: string; name: string; elements: SetElement[] }

/** Place les éléments côte à côte le long du mur, dos au mur, centrés sur l'ensemble. */
function row(categories: (string | { category: string; gap?: number; elevation?: number })[]): SetElement[] {
  const parts = categories.map((c) => (typeof c === 'string' ? { category: c } : c))
  const sizes = parts.map((p) => catalogEntry(p.category)!)
  const total = parts.reduce((s, p, i) => s + sizes[i]!.width + ((p as { gap?: number }).gap ?? 0), 0)
  let x = -total / 2
  return parts.map((p, i) => {
    x += (p as { gap?: number }).gap ?? 0
    const c = sizes[i]!
    const el: SetElement = { category: p.category, x: x + c.width / 2, y: c.depth / 2, rotation: 0, elevation: (p as { elevation?: number }).elevation ?? c.elevation }
    x += c.width
    return el
  })
}

/** Cuisine en ligne : un meuble haut au-dessus de l'évier, du lave-vaisselle et de la plaque, centré sur chacun. */
function kitchenLine(): SetElement[] {
  const base = row(['fridge', 'sink', 'dishwasher', 'cooktop', 'oven'])
  const cabinet = catalogEntry('wall-cabinet')!
  const above = base
    .filter((e) => ['sink', 'dishwasher', 'cooktop'].includes(e.category))
    .map((e) => ({ category: 'wall-cabinet', x: e.x, y: cabinet.depth / 2, rotation: 0, elevation: cabinet.elevation }))
  return [...base, ...above]
}

export const SETS: FurnitureSet[] = [
  {
    key: 'kitchen-line',
    name: 'Cuisine en ligne',
    // Réfrigérateur, évier, lave-vaisselle, plaque, four ; meubles hauts au-dessus de l'évier, du lave-vaisselle et de la plaque.
    elements: kitchenLine(),
  },
  {
    key: 'double-bedroom',
    name: 'Chambre double',
    elements: row(['nightstand', 'double-bed', 'nightstand', { category: 'dresser', gap: 400 }]),
  },
  {
    key: 'living-room',
    name: 'Salon',
    elements: [
      { category: 'sofa', x: 0, y: 450, rotation: 0 },
      { category: 'rug', x: 0, y: 1500, rotation: 0 },
      { category: 'coffee-table', x: 0, y: 1500, rotation: 0 },
      // Rotation de 90° : le devant du fauteuil (y local) regarde vers −x, vers la table basse.
      { category: 'armchair', x: 1500, y: 1700, rotation: 90 },
      // Rotation de 180° : le meuble TV fait face au canapé.
      { category: 'tv-stand', x: 0, y: 3000, rotation: 180 },
    ],
  },
]
