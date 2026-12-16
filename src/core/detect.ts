/**
 * Lecture des murs sur l'image de fond (docs/ETAPES.md, étape 6). Calcul pur et local : aucune sortie réseau.
 *
 * Principe : les murs sont les traits sombres les plus épais du plan.
 * 1. Pixels sombres (plus foncés que le fond).
 * 2. Épaisseur des murs : l'épaisseur de trait la plus fréquente (au moins 3 px).
 * 3. Ouverture morphologique : tout trait plus fin (meubles, textes, arcs de porte) disparaît.
 * 4. Bandes horizontales et verticales, réunies par-dessus les portes et fenêtres.
 * 5. Murs en biais : ce qui reste du masque épais, hors des bandes droites, en morceaux allongés dont on calcule
 *    l'axe (direction principale) ; les morceaux d'un même axe sont réunis comme en 4.
 * 6. Extrémités raccordées sur l'axe des murs qu'elles touchent (angles et jonctions en T, droits ou en biais).
 * 7. Chaque interruption comblée aux étapes 4 et 5 est une ouverture proposée : porte si un arc d'ouverture
 *    (quart de cercle fin) part d'un de ses bords, fenêtre si des traits fins la traversent dans le sens du mur,
 *    passage sinon.
 * Limite : un mur presque droit (à moins de 8° de l'horizontale ou de la verticale) n'est lu que s'il est droit.
 *
 * Coordonnées en pixels « bords » : le pixel (x, y) couvre [x, x + 1] × [y, y + 1].
 */
import type { Vec } from './geometry'
import type { Project } from './schema'
import { insertOpening, type OpeningKind } from './openings'
import { addWall, getWall, openingRange, type Result, type WallProps, wallEnds } from './walls'

/** Image RGBA, comme `ImageData`. */
export type Raster = { width: number; height: number; data: ArrayLike<number> }

/**
 * Ouverture lue dans une bande, en pixels le long du mur (`from`–`to`). Pour une porte : le bord où se trouve
 * l'axe de rotation (`hinge`) et le côté où elle s'ouvre (`side` : +1 vers les `c` croissants).
 */
export type BandOpening = { from: number; to: number; kind: OpeningKind; hinge?: 'from' | 'to'; side?: 1 | -1 }

/**
 * Bande de mur, en pixels : axe `c` (travers), étendue `from`–`to` (long), épaisseur, ouvertures lues.
 * `h` : le long = x, le travers = y ; `v` : le long = y, le travers = x ; `d` (en biais) : repère tourné de `angle`
 * (radians, entre −90° et 90°), le long suivant (cos, sin) et le travers suivant (−sin, cos).
 */
export type Band = { axis: 'h' | 'v' | 'd'; angle?: number; c: number; from: number; to: number; thickness: number; openings?: BandOpening[] }

type Frame = Pick<Band, 'axis' | 'angle'>

/** Direction du mur, vecteur unitaire. */
function bandDir(b: Frame): [number, number] {
  if (b.axis === 'h') return [1, 0]
  if (b.axis === 'v') return [0, 1]
  return [Math.cos(b.angle ?? 0), Math.sin(b.angle ?? 0)]
}

/** Point de l'image (x, y) à la position (`along`, `across`) du repère d'une bande. */
export function bandPoint(b: Frame, along: number, across: number): [number, number] {
  if (b.axis === 'h') return [along, across]
  if (b.axis === 'v') return [across, along]
  const [ux, uy] = bandDir(b)
  return [along * ux - across * uy, along * uy + across * ux]
}

/** Position d'un point de l'image dans le repère d'une bande. */
function bandCoords(b: Frame, x: number, y: number): { along: number; across: number } {
  if (b.axis === 'h') return { along: x, across: y }
  if (b.axis === 'v') return { along: y, across: x }
  const [ux, uy] = bandDir(b)
  return { along: x * ux + y * uy, across: -x * uy + y * ux }
}

export type Detection = { ok: true; wallThickness: number; bands: Band[] } | { ok: false; reason: string }

export type DetectOptions = {
  /** Écart maximal comblé entre deux morceaux d'un même mur (porte, fenêtre), en pixels. Par défaut : 8 épaisseurs. */
  maxGap?: number
}

const UNREADABLE = 'Aucun mur n’a pu être lu sur cette image. Trace les murs à la main (mode Manuel).'

/** Luminance 0–255 ; un pixel transparent compte comme du blanc. */
export function luminance(r: Raster): Uint8Array {
  const n = r.width * r.height
  const out = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    const a = r.data[i * 4 + 3]! / 255
    const l = 0.299 * r.data[i * 4]! + 0.587 * r.data[i * 4 + 1]! + 0.114 * r.data[i * 4 + 2]!
    out[i] = Math.round(l * a + 255 * (1 - a))
  }
  return out
}

/** Pixels nettement plus foncés que le fond (la teinte la plus fréquente parmi les teintes claires). */
export function darkMask(r: Raster): Uint8Array {
  const lum = luminance(r)
  const hist = new Array<number>(256).fill(0)
  for (const v of lum) hist[v]!++
  let paper = 255
  for (let v = 128; v < 256; v++) if (hist[v]! > hist[paper]!) paper = v
  const threshold = paper - 40
  const mask = new Uint8Array(lum.length)
  for (let i = 0; i < lum.length; i++) mask[i] = lum[i]! < threshold ? 1 : 0
  return mask
}

/**
 * Épaisseur des murs, en pixels : la longueur de traversée sombre la plus fréquente, horizontalement et
 * verticalement, à partir de 3 px (les traits fins ne comptent pas). `null` si rien d'épais n'apparaît.
 */
export function estimateWallThickness(mask: Uint8Array, width: number, height: number): number | null {
  const max = Math.max(3, Math.floor(Math.min(width, height) / 4))
  const count = new Array<number>(max + 2).fill(0)
  const run = (len: number) => {
    if (len >= 3 && len <= max) count[len]!++
  }
  for (let y = 0; y < height; y++) {
    let len = 0
    for (let x = 0; x <= width; x++) {
      if (x < width && mask[y * width + x]) len++
      else {
        run(len)
        len = 0
      }
    }
  }
  for (let x = 0; x < width; x++) {
    let len = 0
    for (let y = 0; y <= height; y++) {
      if (y < height && mask[y * width + x]) len++
      else {
        run(len)
        len = 0
      }
    }
  }
  // Fenêtre de ±1 px : une épaisseur de 13 ou 14 px selon l'anticrénelage compte pour la même.
  let best = 0
  let bestScore = 0
  for (let l = 3; l <= max; l++) {
    const score = count[l - 1]! + count[l]! + count[l + 1]!
    if (score > bestScore) {
      best = l
      bestScore = score
    }
  }
  // Un trait épais isolé ne suffit pas à dire qu'il y a des murs.
  if (bestScore < 4) return null
  // Dans la fenêtre retenue, l'épaisseur la plus fréquente (les égalités de fenêtre ne départagent pas 9 et 10 px).
  let mode = best
  for (const l of [best - 1, best + 1]) if (l >= 3 && l <= max && count[l]! > count[mode]!) mode = l
  return mode
}

/** Minimum (érosion) ou maximum (dilatation) sur une fenêtre de 2r + 1, dans une direction. */
function slide(src: Uint8Array, width: number, height: number, r: number, horizontal: boolean, keep: 'min' | 'max'): Uint8Array {
  const out = new Uint8Array(src.length)
  const lines = horizontal ? height : width
  const len = horizontal ? width : height
  const at = (line: number, k: number) => (horizontal ? line * width + k : k * width + line)
  for (let line = 0; line < lines; line++) {
    // Nombre de pixels allumés dans la fenêtre glissante [k - r, k + r] (hors image : éteint).
    let on = 0
    for (let k = 0; k <= Math.min(r, len - 1); k++) on += src[at(line, k)]!
    for (let k = 0; k < len; k++) {
      const size = 2 * r + 1
      out[at(line, k)] = keep === 'min' ? (on === size ? 1 : 0) : on > 0 ? 1 : 0
      const enter = k + r + 1
      const leave = k - r
      if (enter < len) on += src[at(line, enter)]!
      if (leave >= 0) on -= src[at(line, leave)]!
    }
  }
  return out
}

/** Ouverture par un carré de côté 2r + 1 : efface les traits plus fins, garde la forme des traits épais. */
export function openMask(mask: Uint8Array, width: number, height: number, r: number): Uint8Array {
  const eroded = slide(slide(mask, width, height, r, true, 'min'), width, height, r, false, 'min')
  return slide(slide(eroded, width, height, r, true, 'max'), width, height, r, false, 'max')
}

const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]!
}

/**
 * Bandes d'un axe : suites de lignes (ou colonnes) consécutives portant un segment sombre d'au moins une épaisseur.
 * Les morceaux courts (bout de mur entre une porte et un angle) sont gardés ici, puis réunis à leur mur.
 */
function extractBands(mask: Uint8Array, width: number, height: number, axis: 'h' | 'v', t: number): Band[] {
  const lines = axis === 'h' ? height : width
  const len = axis === 'h' ? width : height
  const at = (line: number, k: number) => (axis === 'h' ? line * width + k : k * width + line)
  const minLen = Math.max(t, 3)
  type Open = { first: number; last: number; runs: [number, number][] }
  let open: Open[] = []
  const done: Open[] = []
  for (let line = 0; line < lines; line++) {
    const runs: [number, number][] = []
    let start = -1
    for (let k = 0; k <= len; k++) {
      const on = k < len && mask[at(line, k)]
      if (on && start < 0) start = k
      if (!on && start >= 0) {
        if (k - start >= minLen) runs.push([start, k])
        start = -1
      }
    }
    const next: Open[] = []
    const taken = new Set<Open>()
    for (const run of runs) {
      const band = open.find((b) => {
        if (taken.has(b)) return false
        const [a0, a1] = b.runs[b.runs.length - 1]!
        const overlap = Math.min(a1, run[1]) - Math.max(a0, run[0])
        // Même segment d'une ligne à l'autre : la coupe d'un mur perpendiculaire (courte) ne prolonge pas un long mur.
        return overlap >= 0.6 * Math.max(a1 - a0, run[1] - run[0])
      })
      if (band) {
        band.runs.push(run)
        band.last = line
        taken.add(band)
        next.push(band)
      } else next.push({ first: line, last: line, runs: [run] })
    }
    for (const b of open) if (!taken.has(b)) done.push(b)
    open = next
  }
  done.push(...open)
  const out: Band[] = []
  for (const b of done) {
    const thickness = b.last - b.first + 1
    // Trop fin : reste d'un trait ; trop épais : une zone remplie, pas un mur.
    if (thickness < Math.max(2, 0.4 * t) || thickness > 2.5 * t) continue
    const from = median(b.runs.map((r) => r[0]))
    const to = median(b.runs.map((r) => r[1]))
    // Un mur est plus long qu'épais ; sinon c'est la coupe d'un mur de l'autre axe.
    if (to - from < thickness) continue
    // Les deux bouts glissent d'une ligne à l'autre dans le même sens : c'est un mur en biais, lu à part.
    const first = b.runs[0]!
    const last = b.runs[b.runs.length - 1]!
    const drift = Math.max(2, 0.5 * thickness)
    const d0 = last[0] - first[0]
    const d1 = last[1] - first[1]
    if (Math.abs(d0) > drift && Math.abs(d1) > drift && Math.sign(d0) === Math.sign(d1)) continue
    out.push({ axis, c: (b.first + b.last + 1) / 2, from, to, thickness })
  }
  return out
}

/** Réunit les morceaux d'un même mur coupés par une porte ou une fenêtre. */
function mergeCollinear(bands: Band[], t: number, maxGap: number, classify: (b: Band, from: number, to: number) => BandOpening | null): Band[] {
  const sorted = [...bands].sort((a, b) => a.c - b.c || a.from - b.from)
  const groups: Band[][] = []
  for (const b of sorted) {
    const g = groups.find((g) => Math.abs(g[0]!.c - b.c) <= t / 2 && Math.abs(g[0]!.thickness - b.thickness) <= Math.max(2, 0.3 * t))
    if (g) g.push(b)
    else groups.push([b])
  }
  const out: Band[] = []
  for (const g of groups) {
    g.sort((a, b) => a.from - b.from)
    let cur = { ...g[0]! }
    let weight = cur.to - cur.from
    for (const b of g.slice(1)) {
      if (b.from - cur.to <= maxGap) {
        const gapFrom = cur.to
        const gapTo = b.from
        const w = b.to - b.from
        cur.c = (cur.c * weight + b.c * w) / (weight + w)
        cur.thickness = (cur.thickness * weight + b.thickness * w) / (weight + w)
        cur.to = Math.max(cur.to, b.to)
        weight += w
        // Une interruption d'au moins deux épaisseurs est une ouverture ; plus courte, c'est un défaut du trait.
        if (gapTo - gapFrom >= 2 * t) {
          const o = classify(cur, gapFrom, gapTo)
          if (o) cur.openings = [...(cur.openings ?? []), o]
        }
      } else {
        out.push(cur)
        cur = { ...b }
        weight = b.to - b.from
      }
    }
    out.push(cur)
  }
  return out
}

/** Le masque contient-il un pixel sombre à moins de 1 px de (x, y) ? */
function darkNear(mask: Uint8Array, width: number, height: number, x: number, y: number): boolean {
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const px = Math.floor(x) + dx
      const py = Math.floor(y) + dy
      if (px >= 0 && py >= 0 && px < width && py < height && mask[py * width + px]) return true
    }
  return false
}

/**
 * Reconnaît l'ouverture `from`–`to` d'une bande, sur le masque d'origine (traits fins compris) :
 * - porte : un quart de cercle de rayon ≈ largeur de l'ouverture, centré sur un de ses bords, au nu du mur,
 *   avec un intérieur presque vide (pas un meuble plein) ;
 * - fenêtre : des traits fins parallèles au mur qui la traversent ;
 * - passage : ni l'un ni l'autre.
 */
function classifyOpening(mask: Uint8Array, width: number, height: number, b: Band, from: number, to: number): BandOpening {
  const w = to - from
  // (long, travers) → (x, y)
  const xy = (along: number, across: number): [number, number] => bandPoint(b, along, across)
  let best: { score: number; hinge: 'from' | 'to'; side: 1 | -1 } | null = null
  for (const hinge of ['from', 'to'] as const) {
    for (const side of [1, -1] as const) {
      const cx = hinge === 'from' ? from : to
      const toward = hinge === 'from' ? 1 : -1 // vers l'autre bord de l'ouverture
      const cy = b.c + (side * b.thickness) / 2
      let onArc = 0
      let inside = 0
      const N = 24
      for (let i = 0; i < N; i++) {
        const a = ((i + 0.5) / N) * (Math.PI / 2)
        const u = toward * Math.cos(a)
        const v = side * Math.sin(a)
        let hit = false
        for (let r = 0.7 * w; r <= 1.1 * w && !hit; r += 1) hit = darkNear(mask, width, height, ...xy(cx + u * r, cy + v * r))
        if (hit) onArc++
        // Intérieur du quart de cercle, loin de l'arc et du battant.
        if (i > 3 && i < N - 4 && darkNear(mask, width, height, ...xy(cx + u * 0.45 * w, cy + v * 0.45 * w))) inside++
      }
      const score = onArc / N
      if (score >= 0.7 && inside <= 3 && (!best || score > best.score)) best = { score, hinge, side }
    }
  }
  if (best) return { from, to, kind: 'door', hinge: best.hinge, side: best.side }
  // Traits fins dans le sens du mur, à l'intérieur de son épaisseur.
  const lo = Math.ceil(b.c - b.thickness / 2)
  const hi = Math.floor(b.c + b.thickness / 2)
  const inner = [Math.ceil(from + 1), Math.floor(to - 1)] as const
  for (let across = lo; across < hi; across++) {
    let dark = 0
    for (let along = inner[0]; along < inner[1]; along++) {
      const [x, y] = xy(along, across)
      // En biais, les échantillons tombent entre les pixels : un trait fin compte à 1 px près.
      if (b.axis === 'd') {
        if (darkNear(mask, width, height, x, y)) dark++
      } else if (x >= 0 && y >= 0 && x < width && y < height && mask[y * width + x]) dark++
    }
    if (dark >= 0.8 * (inner[1] - inner[0])) return { from, to, kind: 'window' }
  }
  return { from, to, kind: 'passage' }
}

/**
 * Raccorde chaque extrémité à l'axe du mur qu'elle touche : angle ou jonction en T, droit ou en biais.
 * Une extrémité libre reste au bout du trait.
 */
function connect(bands: Band[]): Band[] {
  const out = bands.map((b) => ({ ...b }))
  for (const b of out) {
    const [ux, uy] = bandDir(b)
    for (const end of ['from', 'to'] as const) {
      let best: { d: number; s: number } | null = null
      for (const o of out) {
        if (o === b) continue
        const [vx, vy] = bandDir(o)
        const sin = Math.abs(ux * vy - uy * vx)
        // Parallèles (à 10° près) : pas de raccord.
        if (sin < 0.17) continue
        // Intersection des deux axes : position `s` le long de b.
        const q0 = bandCoords(o, ...bandPoint(b, 0, b.c)).across
        const du = bandCoords(o, ux, uy).across
        const s = (o.c - q0) / du
        // Un mur en biais s'arrête plus loin de l'axe qu'il rejoint qu'un mur perpendiculaire.
        const slanted = b.axis === 'd' || o.axis === 'd'
        const tol = slanted ? (Math.max(b.thickness, o.thickness) * 1.2) / sin + 2 : Math.max(b.thickness, o.thickness) * 0.75 + 1
        const d = Math.abs(s - b[end])
        if (d > tol) continue
        // Le mur rejoint doit passer à hauteur de cette extrémité.
        const along = bandCoords(o, ...bandPoint(b, s, b.c)).along
        if (along < o.from - tol || along > o.to + tol) continue
        if (!best || d < best.d) best = { d, s }
      }
      if (best) b[end] = best.s
    }
  }
  return out
}

/** Pixels allumés d'un masque, en composantes connexes (8 voisins). */
function components(mask: Uint8Array, width: number, height: number): number[][] {
  const seen = new Uint8Array(mask.length)
  const out: number[][] = []
  const stack: number[] = []
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || seen[i]) continue
    const comp: number[] = []
    seen[i] = 1
    stack.push(i)
    while (stack.length) {
      const k = stack.pop()!
      comp.push(k)
      const x = k % width
      const y = (k - x) / width
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
          const n = ny * width + nx
          if (mask[n] && !seen[n]) {
            seen[n] = 1
            stack.push(n)
          }
        }
    }
    out.push(comp)
  }
  return out
}

/**
 * Murs en biais : ce qui reste du masque épais une fois retirées les bandes droites. Chaque morceau assez allongé
 * donne un axe (direction principale de ses pixels) ; les petits morceaux posés sur cet axe (bout de mur entre une
 * porte et un angle) lui sont rattachés, puis les morceaux sont réunis par-dessus les ouvertures.
 */
function slantedBands(opened: Uint8Array, straight: Band[], width: number, height: number, t: number, maxGap: number, classify: (b: Band, from: number, to: number) => BandOpening | null): Band[] {
  const rest = opened.slice()
  // On retire chaque bande droite, à 1 px près.
  for (const b of straight) {
    const lo = Math.floor(b.c - b.thickness / 2 - 1)
    const hi = Math.ceil(b.c + b.thickness / 2 + 1)
    for (let along = Math.floor(b.from - 1); along <= Math.ceil(b.to + 1); along++)
      for (let across = lo; across <= hi; across++) {
        const [x, y] = bandPoint(b, along, across)
        if (x >= 0 && y >= 0 && x < width && y < height) rest[y * width + x] = 0
      }
  }
  type Piece = { xs: number[]; ys: number[]; cx: number; cy: number }
  const pieces: Piece[] = []
  for (const comp of components(rest, width, height)) {
    if (comp.length < 0.3 * t * t) continue
    const xs = comp.map((k) => (k % width) + 0.5)
    const ys = comp.map((k) => Math.floor(k / width) + 0.5)
    pieces.push({ xs, ys, cx: xs.reduce((s, v) => s + v, 0) / xs.length, cy: ys.reduce((s, v) => s + v, 0) / ys.length })
  }
  // Morceau seul, dans un repère donné : étendue le long, épaisseur moyenne, axe.
  const measure = (p: Piece, frame: Frame) => {
    let lo = Infinity
    let hi = -Infinity
    let acrossLo = Infinity
    let acrossHi = -Infinity
    let sum = 0
    for (let i = 0; i < p.xs.length; i++) {
      const { along, across } = bandCoords(frame, p.xs[i]!, p.ys[i]!)
      lo = Math.min(lo, along)
      hi = Math.max(hi, along)
      acrossLo = Math.min(acrossLo, across)
      acrossHi = Math.max(acrossHi, across)
      sum += across
    }
    const from = lo - 0.5
    const to = hi + 0.5
    return { from, to, c: sum / p.xs.length, thickness: p.xs.length / (to - from), spread: acrossHi - acrossLo + 1 }
  }
  // Direction principale d'un ensemble de pixels, entre −90° et 90°.
  const principal = (ps: Piece[]) => {
    let n = 0
    let mx = 0
    let my = 0
    for (const p of ps) {
      for (let i = 0; i < p.xs.length; i++) {
        mx += p.xs[i]!
        my += p.ys[i]!
      }
      n += p.xs.length
    }
    mx /= n
    my /= n
    let sxx = 0
    let syy = 0
    let sxy = 0
    for (const p of ps)
      for (let i = 0; i < p.xs.length; i++) {
        const dx = p.xs[i]! - mx
        const dy = p.ys[i]! - my
        sxx += dx * dx
        syy += dy * dy
        sxy += dx * dy
      }
    let angle = 0.5 * Math.atan2(2 * sxy, sxx - syy)
    if (angle > Math.PI / 2) angle -= Math.PI
    if (angle <= -Math.PI / 2) angle += Math.PI
    return angle
  }
  // Axe commun (travers moyen) et épaisseur : nombre moyen de pixels par tranche de 4 px le long du mur, sur les
  // seules tranches pleines (les bouts coupés en biseau sont maigres).
  const across = (ps: Piece[], frame: Frame) => {
    let sum = 0
    let n = 0
    const bins = new Map<number, number>()
    for (const p of ps)
      for (let i = 0; i < p.xs.length; i++) {
        const q = bandCoords(frame, p.xs[i]!, p.ys[i]!)
        sum += q.across
        n++
        const k = Math.floor(q.along / 4)
        bins.set(k, (bins.get(k) ?? 0) + 1)
      }
    const counts = [...bins.values()]
    const full = 0.75 * median(counts)
    const kept = counts.filter((v) => v >= full)
    return { c: sum / n, thickness: kept.reduce((a, b) => a + b, 0) / kept.length / 4 }
  }
  // Direction corrigée : droite passant au milieu des tranches pleines (les bouts en biseau, maigres, sont ignorés).
  const refine = (ps: Piece[], start: number) => {
    let angle = start
    for (let iter = 0; iter < 3; iter++) {
      const frame: Frame = { axis: 'd', angle }
      const bins = new Map<number, { n: number; sum: number }>()
      for (const p of ps)
        for (let i = 0; i < p.xs.length; i++) {
          const q = bandCoords(frame, p.xs[i]!, p.ys[i]!)
          const k = Math.floor(q.along / 2)
          const bin = bins.get(k) ?? { n: 0, sum: 0 }
          bin.n++
          bin.sum += q.across
          bins.set(k, bin)
        }
      const counts = [...bins.values()].map((b) => b.n).sort((a, b) => a - b)
      const full = 0.8 * counts[Math.floor(counts.length * 0.75)]!
      const pts = [...bins.entries()].filter(([, b]) => b.n >= full).map(([k, b]) => ({ u: 2 * k + 1, v: b.sum / b.n, w: b.n }))
      if (pts.length < 3) break
      const W = pts.reduce((s, p) => s + p.w, 0)
      const mu = pts.reduce((s, p) => s + p.w * p.u, 0) / W
      const mv = pts.reduce((s, p) => s + p.w * p.v, 0) / W
      const suu = pts.reduce((s, p) => s + p.w * (p.u - mu) ** 2, 0)
      if (suu === 0) break
      const slope = pts.reduce((s, p) => s + p.w * (p.u - mu) * (p.v - mv), 0) / suu
      angle += Math.atan(slope)
      if (Math.abs(slope) < 1e-4) break
    }
    if (angle > Math.PI / 2) angle -= Math.PI
    if (angle <= -Math.PI / 2) angle += Math.PI
    return angle
  }
  const lines: Band[] = []
  const used = new Set<Piece>()
  for (const seed of [...pieces].sort((a, b) => b.xs.length - a.xs.length)) {
    if (used.has(seed)) continue
    let angle = refine([seed], principal([seed]))
    const near = (a: number) => {
      const deg = Math.abs((a * 180) / Math.PI)
      return Math.min(deg, 90 - deg) < 8
    }
    if (near(angle)) continue
    const m0 = measure(seed, { axis: 'd', angle })
    // Un morceau allongé, de l'épaisseur d'un mur, et droit (pas un coude ni une zone remplie).
    if (m0.to - m0.from < t || m0.to - m0.from < 1.3 * m0.spread || m0.spread > 2.5 * t) continue
    // Morceaux posés sur le même axe ; l'axe est recalculé sur eux tous, deux fois.
    let members = [seed]
    let line = across(members, { axis: 'd', angle })
    for (let iter = 0; iter < 2; iter++) {
      const frame: Frame = { axis: 'd', angle }
      line = across(members, frame)
      members = pieces.filter((q) => {
        if (used.has(q)) return false
        if (q === seed) return true
        // Tri rapide sur le centre du morceau avant de le mesurer en entier.
        if (Math.abs(bandCoords(frame, q.cx, q.cy).across - line.c) > 2 * t) return false
        const mq = measure(q, frame)
        return Math.abs(mq.c - line.c) <= t / 2 && mq.spread <= 1.6 * line.thickness + 2
      })
      angle = refine(members, principal(members))
    }
    if (near(angle)) continue
    const frame: Frame = { axis: 'd', angle }
    line = across(members, frame)
    if (line.thickness < 0.5 * t || line.thickness > 2 * t) continue
    for (const q of members) used.add(q)
    const parts = members.map((q): Band => {
      const mq = measure(q, frame)
      return { axis: 'd', angle, c: line.c, from: mq.from, to: mq.to, thickness: line.thickness }
    })
    lines.push(...mergeCollinear(parts, t, maxGap, classify))
  }
  return lines.filter((b) => b.to - b.from >= 2 * t)
}

/** Lit les murs de l'image : droits, puis en biais. */
export function detectWalls(r: Raster, options: DetectOptions = {}): Detection {
  if (r.width < 8 || r.height < 8) return { ok: false, reason: UNREADABLE }
  const mask = darkMask(r)
  const t = estimateWallThickness(mask, r.width, r.height)
  if (t === null) return { ok: false, reason: UNREADABLE }
  const opened = openMask(mask, r.width, r.height, Math.max(1, Math.floor(t / 4)))
  const raw = [...extractBands(opened, r.width, r.height, 'h', t), ...extractBands(opened, r.width, r.height, 'v', t)]
  if (raw.length === 0) return { ok: false, reason: UNREADABLE }
  const maxGap = options.maxGap ?? 8 * t
  const classify = (b: Band, from: number, to: number) => classifyOpening(mask, r.width, r.height, b, from, to)
  const merged = [
    ...mergeCollinear(raw.filter((b) => b.axis === 'h'), t, maxGap, classify),
    ...mergeCollinear(raw.filter((b) => b.axis === 'v'), t, maxGap, classify),
  ]
  // Réunis, les morceaux d'au moins deux épaisseurs sont des murs ; un bout isolé plus court est écarté.
  const straight = merged.filter((b) => b.to - b.from >= 2 * t)
  const walls = [...straight, ...slantedBands(opened, straight, r.width, r.height, t, maxGap, classify)]
  if (walls.length === 0) return { ok: false, reason: UNREADABLE }
  return { ok: true, wallThickness: t, bands: connect(walls) }
}

// ——— Passage au plan (mm) ———

/** Position et échelle de l'image sur le plan. */
export type ImagePlacement = { x: number; y: number; mmPerPixel: number }

/**
 * Ouverture proposée, en mm sur le plan : centre sur l'axe du mur, largeur au centimètre.
 * Pour une porte : `hingePoint`, le bord qui porte l'axe de rotation ; `swingPoint`, un point du côté où elle s'ouvre.
 */
export type ProposedOpening = { kind: OpeningKind; center: Vec; width: number; hingePoint?: Vec; swingPoint?: Vec }

/** Mur proposé, en mm sur le plan : axe de `a` à `b`, épaisseur arrondie au centimètre, ouvertures lues. */
export type ProposedWall = { a: Vec; b: Vec; thickness: number; openings?: ProposedOpening[] }

export function toPlan(bands: Band[], place: ImagePlacement): ProposedWall[] {
  const k = place.mmPerPixel
  const pt = (x: number, y: number): Vec => ({ x: Math.round(place.x + x * k), y: Math.round(place.y + y * k) })
  return bands.map((b) => {
    const at = (along: number, across = b.c) => pt(...bandPoint(b, along, across))
    const wall: ProposedWall = { a: at(b.from), b: at(b.to), thickness: Math.max(10, Math.round((b.thickness * k) / 10) * 10) }
    if (b.openings?.length)
      wall.openings = b.openings.map((o) => ({
        kind: o.kind,
        center: at((o.from + o.to) / 2),
        width: Math.max(10, Math.round(((o.to - o.from) * k) / 10) * 10),
        ...(o.kind === 'door' && o.hinge && o.side ? { hingePoint: at(o[o.hinge]), swingPoint: at((o.from + o.to) / 2, b.c + o.side * b.thickness) } : {}),
      }))
    return wall
  })
}

// ——— Tracé semi-automatique ———

export type ImageSnap = { point: Vec; thickness: number }

/**
 * Accroche le curseur sur l'axe du mur de l'image qu'il survole (ou frôle, à `tolerance` mm près),
 * et à ses extrémités ou raccords s'il en est proche. `null` si aucun mur de l'image n'est assez proche.
 */
export function snapToImage(walls: ProposedWall[], cursor: Vec, tolerance: number): ImageSnap | null {
  let best: { d: number; snap: ImageSnap } | null = null
  for (const w of walls) {
    const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y)
    if (len === 0) continue
    const ux = (w.b.x - w.a.x) / len
    const uy = (w.b.y - w.a.y) / len
    const rx = cursor.x - w.a.x
    const ry = cursor.y - w.a.y
    const along = rx * ux + ry * uy
    const across = Math.abs(-rx * uy + ry * ux)
    if (across > w.thickness / 2 + tolerance || along < -tolerance || along > len + tolerance) continue
    // Le long du mur : accroché à une extrémité ou à un raccord proche, sinon le curseur.
    let pos = Math.min(Math.max(along, 0), len)
    for (const end of [0, len]) if (Math.abs(along - end) <= tolerance) pos = end
    for (const o of walls) {
      if (o === w) continue
      const olen = Math.hypot(o.b.x - o.a.x, o.b.y - o.a.y)
      if (olen === 0) continue
      const vx = (o.b.x - o.a.x) / olen
      const vy = (o.b.y - o.a.y) / olen
      const cross = ux * vy - uy * vx
      if (Math.abs(cross) < 0.17) continue
      // Raccord : intersection des deux axes, à `s` le long de w et `k` le long de o.
      const ox = o.a.x - w.a.x
      const oy = o.a.y - w.a.y
      const s = (ox * vy - oy * vx) / cross
      const k = (ox * uy - oy * ux) / cross
      if (Math.abs(along - s) <= tolerance && k >= -1 && k <= olen + 1) pos = s
    }
    const point = { x: Math.round(w.a.x + ux * pos), y: Math.round(w.a.y + uy * pos) }
    if (!best || across < best.d) best = { d: across, snap: { point, thickness: w.thickness } }
  }
  return best?.snap ?? null
}

// ——— Acceptation ———

/**
 * Ajoute au projet les murs proposés que l'utilisateur a acceptés, en une seule opération (un seul Ctrl+Z).
 * Chaque contact devient un nœud commun (`addWall`). Un mur déjà tracé est ignoré, pas dupliqué.
 * Avec `withOpenings`, les portes, fenêtres et passages lus sont percés dans les murs ajoutés ; une ouverture
 * qui ne tient pas (mur trop court, place prise) est comptée dans `openingsSkipped`.
 */
export function acceptWalls(
  p: Project,
  walls: ProposedWall[],
  props: Omit<WallProps, 'thickness'>,
  withOpenings = true,
): Result<{ wallIds: string[]; skipped: number; openingIds: string[]; openingsSkipped: number }> {
  let proj = p
  const wallIds: string[] = []
  let skipped = 0
  for (const w of walls) {
    const r = addWall(proj, w.a, w.b, { ...props, thickness: w.thickness })
    if (!r.ok) {
      skipped++
      continue
    }
    proj = r.project
    wallIds.push(...r.value.wallIds)
  }
  if (wallIds.length === 0) return { ok: false, reason: 'Aucun mur ajouté : ils sont déjà tous tracés.' }
  const openingIds: string[] = []
  let openingsSkipped = 0
  if (withOpenings) {
    // Murs créés par cette acceptation : un mur accepté peut avoir été recoupé par un suivant (jonction en T),
    // ses morceaux ont alors de nouveaux identifiants.
    const before = new Set(p.walls.map((w) => w.id))
    const created = proj.walls.filter((w) => !before.has(w.id)).map((w) => w.id)
    for (const o of walls.flatMap((w) => w.openings ?? [])) {
      const r = placeProposedOpening(proj, created, o)
      if (!r.ok) {
        openingsSkipped++
        continue
      }
      proj = r.project
      openingIds.push(r.value.openingId)
    }
  }
  return { ok: true, project: proj, value: { wallIds, skipped, openingIds, openingsSkipped } }
}

/** Perce une ouverture proposée dans celui des murs `wallIds` qui passe par son centre. */
function placeProposedOpening(p: Project, wallIds: string[], o: ProposedOpening): Result<{ openingId: string }> {
  for (const id of wallIds) {
    const wall = getWall(p, id)
    if (!wall) continue
    const [a, b] = wallEnds(p, wall)
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    if (len === 0) continue
    const ux = (b.x - a.x) / len
    const uy = (b.y - a.y) / len
    const along = (o.center.x - a.x) * ux + (o.center.y - a.y) * uy
    const across = Math.abs((o.center.x - a.x) * -uy + (o.center.y - a.y) * ux)
    if (across > wall.thickness / 2 + 1 || along < 0 || along > len) continue
    let hinge: 'start' | 'end' = 'start'
    let side: 1 | -1 = 1
    if (o.hingePoint && o.swingPoint) {
      const h = (o.hingePoint.x - a.x) * ux + (o.hingePoint.y - a.y) * uy
      hinge = h <= along ? 'start' : 'end'
      side = ux * (o.swingPoint.y - a.y) - uy * (o.swingPoint.x - a.x) >= 0 ? 1 : -1
    }
    // La largeur lue est arrondie au centimètre : elle peut dépasser de peu la place entre deux murs.
    const r = openingRange(p, wall)
    const room = r.end - r.start
    const width = o.width > room && o.width - room <= 20 ? room : o.width
    return insertOpening(p, id, o.kind, Math.round(along), width, hinge, side)
  }
  return { ok: false, reason: 'Aucun mur sous cette ouverture.' }
}
