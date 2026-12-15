/**
 * Catalogue générique (docs/ETAPES.md, étape 5). Formes et dimensions courantes, rangées par pièce.
 * Aucun prix : un objet générique n'a jamais de prix inventé (CLAUDE.md, règle 5).
 */

export type CatalogRoom = 'kitchen' | 'bedroom' | 'living' | 'bathroom' | 'entry' | 'office' | 'storage'

export const ROOM_LABELS: Record<CatalogRoom, string> = {
  kitchen: 'Cuisine',
  bedroom: 'Chambre',
  living: 'Salon',
  bathroom: 'Salle de bain',
  entry: 'Entrée',
  office: 'Bureau',
  storage: 'Rangement',
}

export type CatalogEntry = {
  /** Identifiant unique de l'entrée (plusieurs tailles d'un même meuble partagent la catégorie). */
  key: string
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
  key: category,
  category,
  name,
  room,
  width,
  depth,
  height,
  elevation,
  color,
})

/** Variante : sa propre clé, une catégorie existante pour la forme 3D. */
const v = (key: string, category: string, name: string, room: CatalogRoom, width: number, depth: number, height: number, color: string, elevation = 0): CatalogEntry => ({
  ...e(category, name, room, width, depth, height, color, elevation),
  key,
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

  // ——— Tailles et meubles courants supplémentaires (dimensions standard du commerce, sans prix) ———
  // Cuisine
  v('base-cabinet-30', 'base-cabinet', 'Meuble bas 30 cm', 'kitchen', 300, 600, 900, '#e8e4dc'),
  v('base-cabinet-40', 'base-cabinet', 'Meuble bas 40 cm', 'kitchen', 400, 600, 900, '#e8e4dc'),
  v('base-cabinet-80', 'base-cabinet', 'Meuble bas 80 cm', 'kitchen', 800, 600, 900, '#e8e4dc'),
  v('corner-cabinet', 'base-cabinet', 'Meuble bas d’angle', 'kitchen', 1280, 680, 900, '#e8e4dc'),
  v('wall-cabinet-30', 'wall-cabinet', 'Meuble haut 30 cm', 'kitchen', 300, 350, 700, '#e8e4dc', 1400),
  v('wall-cabinet-40', 'wall-cabinet', 'Meuble haut 40 cm', 'kitchen', 400, 350, 700, '#e8e4dc', 1400),
  v('wall-cabinet-80', 'wall-cabinet', 'Meuble haut 80 cm', 'kitchen', 800, 350, 700, '#e8e4dc', 1400),
  v('tall-cabinet', 'tall-cabinet', 'Colonne', 'kitchen', 600, 600, 2100, '#e8e4dc'),
  v('oven-column', 'tall-cabinet', 'Colonne four', 'kitchen', 600, 600, 2100, '#e8e4dc'),
  v('fridge-column', 'tall-cabinet', 'Colonne réfrigérateur', 'kitchen', 600, 600, 2100, '#e8e4dc'),
  v('hood', 'hood', 'Hotte', 'kitchen', 600, 500, 400, '#cfcfcf', 1550),
  v('worktop', 'worktop', 'Plan de travail 120 cm', 'kitchen', 1200, 620, 40, '#8f7b66', 900),
  v('fridge-american', 'fridge', 'Réfrigérateur américain', 'kitchen', 910, 720, 1780, '#f2f2f0'),
  v('freezer', 'fridge', 'Congélateur armoire', 'kitchen', 600, 650, 1850, '#f2f2f0'),
  v('sink-double', 'sink', 'Évier 2 bacs', 'kitchen', 1200, 600, 900, '#e8e4dc'),
  v('table-round', 'table', 'Table ronde 4 personnes', 'kitchen', 1100, 1100, 750, '#9c7650'),
  v('table-6', 'table', 'Table 6 personnes', 'kitchen', 1800, 900, 750, '#9c7650'),
  v('bar-stool', 'chair', 'Tabouret de bar', 'kitchen', 400, 400, 1000, '#5f5a54'),
  // Chambre
  v('bed-140', 'double-bed', 'Lit 140 cm', 'bedroom', 1400, 2000, 900, '#c8b59b'),
  v('bed-180', 'double-bed', 'Lit 180 cm', 'bedroom', 1800, 2000, 900, '#c8b59b'),
  v('bunk-bed', 'single-bed', 'Lit superposé', 'bedroom', 970, 2060, 1600, '#c8b59b'),
  v('cot', 'single-bed', 'Lit bébé', 'bedroom', 650, 1250, 900, '#e6dccb'),
  v('wardrobe-1', 'wardrobe', 'Armoire 1 porte', 'bedroom', 600, 600, 2000, '#d8d2c6'),
  v('wardrobe-3', 'wardrobe', 'Armoire 3 portes', 'bedroom', 1500, 600, 2100, '#d8d2c6'),
  v('dressing', 'wardrobe', 'Dressing 2 m', 'bedroom', 2000, 600, 2300, '#d8d2c6'),
  v('dresser-small', 'dresser', 'Commode 3 tiroirs', 'bedroom', 800, 480, 800, '#b89a78'),
  v('dressing-table', 'desk', 'Coiffeuse', 'bedroom', 1000, 450, 750, '#b89a78'),
  // Salon
  v('sofa-2', 'sofa', 'Canapé 2 places', 'living', 1600, 900, 850, '#7a8a99'),
  v('sofa-corner', 'sofa', 'Canapé d’angle', 'living', 2700, 1650, 850, '#7a8a99'),
  v('sofa-bed', 'sofa', 'Canapé convertible', 'living', 2000, 1000, 900, '#7a8a99'),
  v('sideboard', 'dresser', 'Buffet', 'living', 1800, 450, 800, '#b89a78'),
  v('display-cabinet', 'tall-cabinet', 'Vitrine', 'living', 900, 400, 1900, '#d8d2c6'),
  v('bookcase-40', 'bookcase', 'Bibliothèque 40 cm', 'living', 400, 300, 2000, '#b89a78'),
  v('bookcase-120', 'bookcase', 'Bibliothèque 120 cm', 'living', 1200, 300, 2000, '#b89a78'),
  v('side-table', 'coffee-table', 'Table d’appoint', 'living', 450, 450, 500, '#9c7650'),
  v('rug-large', 'rug', 'Tapis 2 × 3 m', 'living', 3000, 2000, 10, '#c9b8a0'),
  // Salle de bain
  v('shower-80', 'shower', 'Douche 80 × 80', 'bathroom', 800, 800, 2000, '#f4f4f2'),
  v('shower-120', 'shower', 'Douche 120 × 80', 'bathroom', 1200, 800, 2000, '#f4f4f2'),
  v('vanity-60', 'washbasin', 'Meuble vasque 60 cm', 'bathroom', 600, 460, 850, '#f4f4f2'),
  v('vanity-80', 'washbasin', 'Meuble vasque 80 cm', 'bathroom', 800, 460, 850, '#f4f4f2'),
  v('vanity-double', 'washbasin', 'Meuble double vasque 120 cm', 'bathroom', 1200, 460, 850, '#f4f4f2'),
  v('bathroom-column', 'tall-cabinet', 'Colonne de salle de bain', 'bathroom', 400, 300, 1700, '#f4f4f2'),
  v('towel-radiator', 'towel-radiator', 'Sèche-serviettes', 'bathroom', 500, 100, 1200, '#f4f4f2', 200),
  v('bathtub-160', 'bathtub', 'Baignoire 160 cm', 'bathroom', 1600, 700, 550, '#f4f4f2'),
  v('dryer', 'washing-machine', 'Sèche-linge', 'bathroom', 600, 600, 850, '#f2f2f0'),
  // Entrée
  v('shoe-cabinet', 'dresser', 'Meuble à chaussures', 'entry', 800, 300, 1000, '#d8d2c6'),
  v('console', 'table', 'Console', 'entry', 1000, 350, 800, '#9c7650'),
  v('coat-rack', 'shelf', 'Vestiaire', 'entry', 800, 350, 1800, '#b89a78'),
  v('entry-cupboard', 'wardrobe', 'Placard d’entrée', 'entry', 1000, 600, 2300, '#d8d2c6'),
  v('bench', 'coffee-table', 'Banc', 'entry', 1000, 350, 450, '#9c7650'),
  // Bureau
  v('desk-100', 'desk', 'Bureau 100 cm', 'office', 1000, 500, 750, '#b89a78'),
  v('desk-140', 'desk', 'Bureau 140 cm', 'office', 1400, 700, 750, '#b89a78'),
  v('desk-corner', 'desk', 'Bureau d’angle', 'office', 1600, 1200, 750, '#b89a78'),
  v('filing-cabinet', 'nightstand', 'Caisson de bureau', 'office', 420, 500, 600, '#d8d2c6'),
  // Rangement
  v('shelf-cube', 'shelf', 'Étagère à cases 4 × 4', 'storage', 1470, 390, 1470, '#f2f2f0'),
  v('shelf-low', 'shelf', 'Étagère basse', 'storage', 800, 300, 900, '#b89a78'),
  v('storage-cabinet', 'tall-cabinet', 'Armoire de rangement', 'storage', 800, 400, 1800, '#d8d2c6'),
]

/** Entrée de référence d'une catégorie (la première) : hauteur de pose par défaut, nom du type. */
export function catalogEntry(category: string): CatalogEntry | undefined {
  return CATALOG.find((c) => c.category === category)
}

/** Entrée du catalogue par sa clé. */
export function catalogItem(key: string): CatalogEntry | undefined {
  return CATALOG.find((c) => c.key === key)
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
