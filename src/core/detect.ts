/**
 * Lecture des murs sur l'image de fond (docs/ETAPES.md, étape 6). Calcul pur et local : aucune sortie réseau.
 *
 * Principe : les murs sont les traits sombres les plus épais du plan.
 * 1. Pixels sombres (plus foncés que le fond).
 * 2. Épaisseur des murs : l'épaisseur de trait la plus fréquente (au moins 3 px).
 * 3. Ouverture morphologique : tout trait plus fin (meubles, textes, arcs de porte) disparaît.
 * 4. Bandes horizontales et verticales, réunies par-dessus les portes et fenêtres.
 * 5. Extrémités raccordées sur l'axe des murs perpendiculaires (angles et jonctions en T).
 * Limite : seuls les murs horizontaux et verticaux de l'image sont lus.
 *
 * Coordonnées en pixels « bords » : le pixel (x, y) couvre [x, x + 1] × [y, y + 1].
 */
import type { Vec } from './geometry'
import type { Project } from './schema'
import { addWall, type Result, type WallProps } from './walls'

/** Image RGBA, comme `ImageData`. */
export type Raster = { width: number; height: number; data: ArrayLike<number> }

/** Bande de mur, en pixels : axe `c` (travers), étendue `from`–`to` (long), épaisseur. */
export type Band = { axis: 'h' | 'v'; c: number; from: number; to: number; thickness: number }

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
    out.push({ axis, c: (b.first + b.last + 1) / 2, from, to, thickness })
  }
  return out
}

/** Réunit les morceaux d'un même mur coupés par une porte ou une fenêtre. */
function mergeCollinear(bands: Band[], t: number, maxGap: number): Band[] {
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
        const w = b.to - b.from
        cur.c = (cur.c * weight + b.c * w) / (weight + w)
        cur.thickness = (cur.thickness * weight + b.thickness * w) / (weight + w)
        cur.to = Math.max(cur.to, b.to)
        weight += w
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

/**
 * Raccorde chaque extrémité à l'axe du mur perpendiculaire qu'elle touche : angle ou jonction en T.
 * Une extrémité libre reste au bout du trait.
 */
function connect(bands: Band[]): Band[] {
  const out = bands.map((b) => ({ ...b }))
  for (const b of out) {
    for (const end of ['from', 'to'] as const) {
      let best: { d: number; c: number } | null = null
      for (const o of out) {
        if (o.axis === b.axis) continue
        const tol = Math.max(b.thickness, o.thickness) * 0.75 + 1
        const d = Math.abs(b[end] - o.c)
        if (d > tol) continue
        // Le mur perpendiculaire doit passer à hauteur de cette extrémité.
        if (b.c < o.from - tol || b.c > o.to + tol) continue
        if (!best || d < best.d) best = { d, c: o.c }
      }
      if (best) b[end] = best.c
    }
  }
  return out
}

/** Lit les murs horizontaux et verticaux de l'image. */
export function detectWalls(r: Raster, options: DetectOptions = {}): Detection {
  if (r.width < 8 || r.height < 8) return { ok: false, reason: UNREADABLE }
  const mask = darkMask(r)
  const t = estimateWallThickness(mask, r.width, r.height)
  if (t === null) return { ok: false, reason: UNREADABLE }
  const opened = openMask(mask, r.width, r.height, Math.max(1, Math.floor(t / 4)))
  const raw = [...extractBands(opened, r.width, r.height, 'h', t), ...extractBands(opened, r.width, r.height, 'v', t)]
  if (raw.length === 0) return { ok: false, reason: UNREADABLE }
  const maxGap = options.maxGap ?? 8 * t
  const merged = [...mergeCollinear(raw.filter((b) => b.axis === 'h'), t, maxGap), ...mergeCollinear(raw.filter((b) => b.axis === 'v'), t, maxGap)]
  // Réunis, les morceaux d'au moins deux épaisseurs sont des murs ; un bout isolé plus court est écarté.
  const walls = merged.filter((b) => b.to - b.from >= 2 * t)
  if (walls.length === 0) return { ok: false, reason: UNREADABLE }
  return { ok: true, wallThickness: t, bands: connect(walls) }
}

// ——— Passage au plan (mm) ———

/** Position et échelle de l'image sur le plan. */
export type ImagePlacement = { x: number; y: number; mmPerPixel: number }

/** Mur proposé, en mm sur le plan : axe de `a` à `b`, épaisseur arrondie au centimètre. */
export type ProposedWall = { a: Vec; b: Vec; thickness: number }

export function toPlan(bands: Band[], place: ImagePlacement): ProposedWall[] {
  const k = place.mmPerPixel
  const pt = (x: number, y: number): Vec => ({ x: Math.round(place.x + x * k), y: Math.round(place.y + y * k) })
  return bands.map((b) => ({
    a: b.axis === 'h' ? pt(b.from, b.c) : pt(b.c, b.from),
    b: b.axis === 'h' ? pt(b.to, b.c) : pt(b.c, b.to),
    thickness: Math.max(10, Math.round((b.thickness * k) / 10) * 10),
  }))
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
    const horizontal = w.a.y === w.b.y
    const across = horizontal ? Math.abs(cursor.y - w.a.y) : Math.abs(cursor.x - w.a.x)
    const lo = horizontal ? Math.min(w.a.x, w.b.x) : Math.min(w.a.y, w.b.y)
    const hi = horizontal ? Math.max(w.a.x, w.b.x) : Math.max(w.a.y, w.b.y)
    const along = horizontal ? cursor.x : cursor.y
    if (across > w.thickness / 2 + tolerance || along < lo - tolerance || along > hi + tolerance) continue
    // Le long du mur : accroché à une extrémité ou à un raccord proche, sinon le curseur.
    let pos = Math.min(Math.max(along, lo), hi)
    for (const end of [lo, hi]) if (Math.abs(along - end) <= tolerance) pos = end
    for (const o of walls) {
      if (o === w || (o.a.y === o.b.y) === horizontal) continue
      const cross = horizontal ? o.a.x : o.a.y
      const oLo = horizontal ? Math.min(o.a.y, o.b.y) : Math.min(o.a.x, o.b.x)
      const oHi = horizontal ? Math.max(o.a.y, o.b.y) : Math.max(o.a.x, o.b.x)
      const at = horizontal ? w.a.y : w.a.x
      if (Math.abs(along - cross) <= tolerance && at >= oLo - 1 && at <= oHi + 1) pos = cross
    }
    const point = horizontal ? { x: Math.round(pos), y: w.a.y } : { x: w.a.x, y: Math.round(pos) }
    if (!best || across < best.d) best = { d: across, snap: { point, thickness: w.thickness } }
  }
  return best?.snap ?? null
}

// ——— Acceptation ———

/**
 * Ajoute au projet les murs proposés que l'utilisateur a acceptés, en une seule opération (un seul Ctrl+Z).
 * Chaque contact devient un nœud commun (`addWall`). Un mur déjà tracé est ignoré, pas dupliqué.
 */
export function acceptWalls(p: Project, walls: ProposedWall[], props: Omit<WallProps, 'thickness'>): Result<{ wallIds: string[]; skipped: number }> {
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
  return { ok: true, project: proj, value: { wallIds, skipped } }
}
