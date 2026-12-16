/**
 * Formes 3D simples des meubles (docs/SPEC.md § 4) : quelques blocs, cylindres et sphères par catégorie,
 * calculés à partir des dimensions de la fiche. Changer les dimensions adapte la forme.
 * Repère local de l'objet, en mm : x le long de la largeur (centré), y le long de la profondeur (centré,
 * dos côté y négatif), z la hauteur depuis le dessous de l'objet.
 */

export type Tone = 'main' | 'dark' | 'light' | 'metal' | 'glass' | 'green'

export type Part = {
  shape: 'box' | 'cylinder' | 'sphere'
  /** Centre de la pièce. */
  x: number
  y: number
  z: number
  /** Tailles le long de x, y, z (pour un cylindre ou une sphère : diamètres et hauteur). */
  sx: number
  sy: number
  sz: number
  tone: Tone
}

const box = (x: number, y: number, z: number, sx: number, sy: number, sz: number, tone: Tone = 'main'): Part => ({ shape: 'box', x, y, z, sx, sy, sz, tone })
const cyl = (x: number, y: number, z: number, d: number, h: number, tone: Tone = 'main'): Part => ({ shape: 'cylinder', x, y, z, sx: d, sy: d, sz: h, tone })

/** Pieds aux quatre coins, sous un plateau. */
function legs(w: number, d: number, h: number, leg: number, tone: Tone = 'main'): Part[] {
  const lx = w / 2 - leg / 2
  const ly = d / 2 - leg / 2
  return [-1, 1].flatMap((i) => [-1, 1].map((j) => box(i * lx, j * ly, h / 2, leg, leg, h, tone)))
}

export function itemParts(category: string, w: number, d: number, h: number): Part[] {
  const t = (v: number, max: number) => Math.min(v, max) // épaisseur qui ne dépasse pas l'objet
  switch (category) {
    case 'table':
    case 'desk':
    case 'coffee-table': {
      const top = t(40, h / 3)
      return [box(0, 0, h - top / 2, w, d, top), ...legs(w, d, h - top, t(50, Math.min(w, d) / 4))]
    }
    case 'chair':
    case 'office-chair': {
      const seat = h * 0.5
      const thick = t(50, seat / 2)
      const back = t(60, d / 4)
      return [
        box(0, back / 2, seat - thick / 2, w, d - back, thick),
        box(0, -d / 2 + back / 2, (seat + h) / 2, w, back, h - seat, 'main'),
        ...legs(w, d, seat - thick, t(40, Math.min(w, d) / 4), category === 'office-chair' ? 'metal' : 'main'),
      ]
    }
    case 'single-bed':
    case 'double-bed': {
      const head = t(80, d / 6)
      const base = h * 0.35
      const mattress = Math.min(h * 0.25, h - base)
      return [
        box(0, head / 2, base / 2, w, d - head, base),
        box(0, head / 2, base + mattress / 2, w - 20, d - head - 20, mattress, 'light'),
        box(0, -d / 2 + head / 2, h / 2, w, head, h, 'dark'),
      ]
    }
    case 'sofa':
    case 'armchair': {
      const seat = h * 0.5
      const back = t(200, d / 3)
      const arm = t(180, w / 5)
      return [
        box(0, back / 2, seat / 2, w - 2 * arm, d - back, seat),
        box(0, -d / 2 + back / 2, h / 2, w, back, h, 'dark'),
        box(-w / 2 + arm / 2, back / 2, (h * 0.7) / 2, arm, d - back, h * 0.7, 'dark'),
        box(w / 2 - arm / 2, back / 2, (h * 0.7) / 2, arm, d - back, h * 0.7, 'dark'),
      ]
    }
    case 'sink':
    case 'cooktop':
    case 'washbasin': {
      const counter = t(40, h / 4)
      const body = h - counter
      const insetW = w * 0.6
      const insetD = d * 0.6
      const tone: Tone = category === 'cooktop' ? 'dark' : 'metal'
      const inset = category === 'washbasin' ? box(0, 0, h + 5, insetW, insetD, 10, 'light') : box(0, 20, h + 5, insetW, insetD, 10, tone)
      return [box(0, 0, body / 2, w, d, body), box(0, 0, h - counter / 2, w, d, counter, 'dark'), inset]
    }
    case 'oven':
    case 'dishwasher':
    case 'washing-machine': {
      // Façade : vitre du four ou du hublot (carré, les cylindres étant verticaux), bandeau du lave-vaisselle.
      const porthole = Math.min(w, h) * 0.55
      const front =
        category === 'washing-machine'
          ? box(0, d / 2 - 5, h * 0.55, porthole, 10, porthole, 'glass')
          : box(0, d / 2 - 5, h * 0.45, w * 0.8, 10, h * 0.5, category === 'oven' ? 'glass' : 'metal')
      return [box(0, -5, h / 2, w, d - 10, h), front]
    }
    case 'fridge':
      return [box(0, 0, h / 2, w, d, h), box(w / 2 - 40, d / 2 + 5, h * 0.6, 20, 10, h * 0.3, 'metal')]
    case 'shower':
      return [box(0, 0, 40, w, d, 80, 'light'), box(0, d / 2 - 5, h / 2, w, 10, h, 'glass'), box(w / 2 - 5, 0, h / 2, 10, d - 10, h, 'glass')]
    case 'bathtub':
      return [box(0, 0, h / 2, w, d, h), box(0, 0, h - 5, w - 120, d - 120, 10, 'light')]
    case 'toilet': {
      const tank = t(180, d / 3)
      return [box(0, -d / 2 + tank / 2, h / 2, w, tank, h), cyl(0, tank / 2, (h * 0.55) / 2, Math.min(w, d - tank), h * 0.55)]
    }
    case 'bookcase':
    case 'shelf': {
      const side = t(20, w / 10)
      const shelves = Math.max(2, Math.round(h / 400))
      const parts: Part[] = [box(-w / 2 + side / 2, 0, h / 2, side, d, h), box(w / 2 - side / 2, 0, h / 2, side, d, h), box(0, -d / 2 + 5, h / 2, w, 10, h, 'dark')]
      for (let k = 0; k <= shelves; k++) parts.push(box(0, 0, Math.min(h - side / 2, side / 2 + (k * (h - side)) / shelves), w - 2 * side, d, side))
      return parts
    }
    case 'rug':
    case 'worktop':
      return [box(0, 0, h / 2, w, d, h)]
    case 'hood': {
      // Caisson bas et cheminée centrale.
      const body = t(120, h / 2)
      return [box(0, 0, body / 2, w, d, body, 'metal'), box(0, -d / 2 + Math.min(d, 250) / 2, body + (h - body) / 2, Math.min(w, 250), Math.min(d, 250), h - body, 'metal')]
    }
    case 'towel-radiator': {
      const bars = Math.max(3, Math.round(h / 150))
      const parts: Part[] = [box(-w / 2 + 15, 0, h / 2, 30, d, h, 'light'), box(w / 2 - 15, 0, h / 2, 30, d, h, 'light')]
      for (let k = 0; k < bars; k++) parts.push(box(0, 0, 15 + (k * (h - 30)) / (bars - 1), w - 60, Math.min(d, 30), 20, 'light'))
      return parts
    }
    case 'floor-lamp': {
      const shade = Math.min(h * 0.25, Math.min(w, d))
      return [cyl(0, 0, 15, Math.min(w, d) * 0.7, 30, 'dark'), cyl(0, 0, (h - shade) / 2, 25, h - shade, 'metal'), cyl(0, 0, h - shade / 2, Math.min(w, d), shade, 'light')]
    }
    case 'plant': {
      const pot = h * 0.35
      const leaves = Math.min(w, d, h - pot)
      return [cyl(0, 0, pot / 2, Math.min(w, d) * 0.7, pot, 'dark'), { shape: 'sphere', x: 0, y: 0, z: h - leaves / 2, sx: Math.min(w, d), sy: Math.min(w, d), sz: leaves, tone: 'green' }]
    }
    case 'wall-cabinet':
    case 'base-cabinet':
    case 'kitchen-island':
    case 'dresser':
    case 'nightstand':
    case 'wardrobe':
    case 'tall-cabinet':
    case 'tv-stand': {
      // Caisson avec plinthe (meubles posés au sol) et une poignée en façade.
      const plinth = category === 'wall-cabinet' ? 0 : t(80, h / 6)
      const parts: Part[] = [box(0, 0, plinth + (h - plinth) / 2, w, d, h - plinth)]
      if (plinth > 0) parts.push(box(0, -20, plinth / 2, w - 20, d - 40, plinth, 'dark'))
      parts.push(box(0, d / 2 + 5, plinth + (h - plinth) * 0.8, Math.min(w * 0.3, 160), 10, 15, 'metal'))
      return parts
    }
    default:
      return [box(0, 0, h / 2, w, d, h)]
  }
}
