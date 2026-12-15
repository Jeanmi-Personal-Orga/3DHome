/**
 * Lecture des murs sur l'image de fond (docs/ETAPES.md, étape 6). Calcul pur et local : aucune sortie réseau.
 *
 * Principe : les murs sont les traits sombres les plus épais du plan.
 * 1. Pixels sombres (plus foncés que le fond).
 * 2. Épaisseur des murs : l'épaisseur de trait la plus fréquente (au moins 3 px).
 * 3. Ouverture morphologique : tout trait plus fin (meubles, textes, arcs de porte) disparaît.
 * 4. Bandes horizontales et verticales, réunies par-dessus les portes et fenêtres.
 * 5. Extrémités raccordées sur l'axe des murs perpendiculaires (angles et jonctions en T).
 * 6. Chaque interruption comblée à l'étape 4 est une ouverture proposée : porte si un arc d'ouverture
 *    (quart de cercle fin) part d'un de ses bords, fenêtre si des traits fins la traversent dans le sens du mur,
 *    passage sinon.
 * Limite : seuls les murs horizontaux et verticaux de l'image sont lus.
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

/** Bande de mur, en pixels : axe `c` (travers), étendue `from`–`to` (long), épaisseur, ouvertures lues. */
export type Band = { axis: 'h' | 'v'; c: number; from: number; to: number; thickness: number; openings?: BandOpening[] }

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
  const xy = (along: number, across: number): [number, number] => (b.axis === 'h' ? [along, across] : [across, along])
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
      if (x >= 0 && y >= 0 && x < width && y < height && mask[y * width + x]) dark++
    }
    if (dark >= 0.8 * (inner[1] - inner[0])) return { from, to, kind: 'window' }
  }
  return { from, to, kind: 'passage' }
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
  const classify = (b: Band, from: number, to: number) => classifyOpening(mask, r.width, r.height, b, from, to)
  const merged = [
    ...mergeCollinear(raw.filter((b) => b.axis === 'h'), t, maxGap, classify),
    ...mergeCollinear(raw.filter((b) => b.axis === 'v'), t, maxGap, classify),
  ]
  // Réunis, les morceaux d'au moins deux épaisseurs sont des murs ; un bout isolé plus court est écarté.
  const walls = merged.filter((b) => b.to - b.from >= 2 * t)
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
    const at = (along: number, across = b.c) => (b.axis === 'h' ? pt(along, across) : pt(across, along))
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
