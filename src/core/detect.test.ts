import { describe, expect, it } from 'vitest'
import { isCalibrated } from './background'
import { acceptWalls, detectWalls, snapToImage, toPlan, type Band, type Raster } from './detect'
import { computeRooms } from './rooms'
import { createEmptyProject } from './schema'

/** Image de test : fond crème, rectangles pleins de la couleur donnée. */
function draw(width: number, height: number, rects: [number, number, number, number, number][]): Raster {
  const data = new Uint8Array(width * height * 4)
  for (let i = 0; i < width * height; i++) data.set([252, 248, 229, 255], i * 4)
  for (const [x0, y0, w, h, gray] of rects)
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) data.set([gray, gray, gray, 255], (y * width + x) * 4)
  return { width, height, data }
}

const W = 170 // gris des murs
/**
 * Deux pièces de 100 × 80 px (murs de 10 px), cloison verticale percée d'une porte,
 * fenêtre dans le mur du haut, meuble en traits fins, « texte » en petits traits.
 */
const twoRooms = () =>
  draw(240, 120, [
    [10, 10, 220, 10, W], // haut
    [10, 100, 220, 10, W], // bas
    [10, 10, 10, 100, W], // gauche
    [220, 10, 10, 100, W], // droite
    [115, 10, 10, 35, W], // cloison, au-dessus de la porte
    [115, 75, 10, 35, W], // cloison, sous la porte
    [150, 10, 40, 10, 255], // fenêtre : interruption blanche du mur du haut…
    [150, 14, 40, 1, 60], // …avec un trait fin
    [30, 30, 50, 2, 40], // meuble : contour fin
    [30, 60, 50, 2, 40],
    [30, 30, 2, 32, 40],
    [78, 30, 2, 32, 40],
    [150, 50, 2, 6, 30], // « texte »
    [154, 50, 4, 2, 30],
    [160, 50, 2, 6, 30],
  ])

const byAxis = (bands: Band[], axis: 'h' | 'v') => bands.filter((b) => b.axis === axis).sort((a, b) => a.c - b.c || a.from - b.from)

describe('lecture des murs sur une image', () => {
  it('trouve les murs épais, ignore meubles et textes, comble porte et fenêtre, raccorde les angles', () => {
    const d = detectWalls(twoRooms())
    if (!d.ok) throw new Error(d.reason)
    expect(d.wallThickness).toBe(10)
    const h = byAxis(d.bands, 'h')
    const v = byAxis(d.bands, 'v')
    expect(h.map((b) => [b.c, b.from, b.to])).toEqual([
      [15, 15, 225],
      [105, 15, 225],
    ])
    expect(v.map((b) => [b.c, b.from, b.to])).toEqual([
      [15, 15, 105],
      [120, 15, 105],
      [225, 15, 105],
    ])
    for (const b of d.bands) expect(b.thickness).toBeCloseTo(10)
  })

  it('une image sans trait épais est déclarée illisible', () => {
    expect(detectWalls(draw(100, 100, [])).ok).toBe(false)
    const thin = detectWalls(draw(100, 100, [[10, 50, 80, 2, 0], [50, 10, 2, 80, 0]]))
    expect(thin.ok).toBe(false)
    if (!thin.ok) expect(thin.reason).toMatch(/à la main/)
  })

  it('passe en mm sur le plan selon la position et l’échelle de l’image', () => {
    const walls = toPlan([{ axis: 'h', c: 15, from: 15, to: 225, thickness: 10 }], { x: 1000, y: -500, mmPerPixel: 20 })
    expect(walls).toEqual([{ a: { x: 1300, y: -200 }, b: { x: 5500, y: -200 }, thickness: 200 }])
  })

  it('accepter les propositions crée des nœuds communs aux angles et aux jonctions', () => {
    const d = detectWalls(twoRooms())
    if (!d.ok) throw new Error(d.reason)
    const r = acceptWalls(createEmptyProject('t', 'T', '2026-12-15T10:00:00.000Z'), toPlan(d.bands, { x: 0, y: 0, mmPerPixel: 20 }), {
      height: 2500,
      status: 'existing',
      structure: 'unknown',
    })
    if (!r.ok) throw new Error(r.reason)
    expect(r.project.nodes).toHaveLength(6)
    const rooms = computeRooms(r.project, 'existing')
    expect(rooms).toHaveLength(2)
    // Intérieur de chaque pièce : (105 − 10) × (90 − 10) px à 20 mm/px.
    for (const room of rooms) expect(room.area).toBe(95 * 20 * 80 * 20)
    // Accepter une seconde fois n'ajoute rien.
    expect(acceptWalls(r.project, toPlan(d.bands, { x: 0, y: 0, mmPerPixel: 20 }), { height: 2500, status: 'existing', structure: 'unknown' }).ok).toBe(false)
  })
})

describe('tracé semi-automatique', () => {
  const walls = [
    { a: { x: 0, y: 0 }, b: { x: 4000, y: 0 }, thickness: 200 },
    { a: { x: 0, y: 0 }, b: { x: 0, y: 3000 }, thickness: 200 },
    { a: { x: 2000, y: 0 }, b: { x: 2000, y: 3000 }, thickness: 100 },
  ]
  it('accroche le curseur sur l’axe du mur survolé et propose son épaisseur', () => {
    expect(snapToImage(walls, { x: 1234, y: 60 }, 50)).toEqual({ point: { x: 1234, y: 0 }, thickness: 200 })
    expect(snapToImage(walls, { x: 2030, y: 1500 }, 50)).toEqual({ point: { x: 2000, y: 1500 }, thickness: 100 })
  })
  it('accroche aux extrémités et aux raccords proches', () => {
    expect(snapToImage(walls, { x: 30, y: 40 }, 50)!.point).toEqual({ x: 0, y: 0 })
    expect(snapToImage(walls, { x: 1980, y: 20 }, 50)!.point).toEqual({ x: 2000, y: 0 })
  })
  it('rien d’assez proche : pas d’accroche', () => {
    expect(snapToImage(walls, { x: 1000, y: 1000 }, 50)).toBeNull()
  })
})

describe('mise à l’échelle', () => {
  it('une image gardant l’échelle de départ n’est pas mise à l’échelle', () => {
    const bg = { imageId: 'x', mmPerPixel: 10, x: 0, y: 0, opacity: 0.5, locked: false }
    expect(isCalibrated(null)).toBe(false)
    expect(isCalibrated(bg)).toBe(false)
    expect(isCalibrated({ ...bg, mmPerPixel: 20.59 })).toBe(true)
  })
})

/** Trace un quart de cercle fin (arc de porte) de centre (cx, cy) et rayon r, dans le quadrant (sx, sy). */
function arc(img: Raster, cx: number, cy: number, r: number, sx: 1 | -1, sy: 1 | -1) {
  const data = img.data as Uint8Array
  for (let i = 0; i <= 200; i++) {
    const a = (i / 200) * (Math.PI / 2)
    const x = Math.round(cx + sx * r * Math.cos(a))
    const y = Math.round(cy + sy * r * Math.sin(a))
    data.set([60, 60, 60, 255], (y * img.width + x) * 4)
  }
  // Battant : de l'axe de rotation vers l'intérieur de la pièce.
  for (let k = 0; k <= r; k++) data.set([60, 60, 60, 255], ((cy + sy * k) * img.width + cx) * 4)
}

describe('portes, fenêtres et passages lus sur l’image', () => {
  /** Une pièce de 200 × 120 px, murs de 10 px : porte (avec arc) en bas, fenêtre en haut, passage à droite. */
  const room = () => {
    const img = draw(240, 160, [
      [10, 10, 220, 10, W], // haut
      [10, 140, 220, 10, W], // bas
      [10, 10, 10, 140, W], // gauche
      [220, 10, 10, 140, W], // droite
      [60, 10, 50, 10, 255], // fenêtre : interruption de 50 px…
      [60, 13, 50, 1, 60], // …traversée de deux traits fins
      [60, 16, 50, 1, 60],
      [140, 140, 40, 10, 255], // porte : interruption de 40 px
      [220, 60, 10, 30, 255], // passage : interruption vide de 30 px
    ])
    // Arc de la porte : axe de rotation au bord gauche (x = 140), ouverture vers l'intérieur (y décroissants).
    arc(img, 140, 140, 40, 1, -1)
    return img
  }

  it('reconnaît chaque ouverture, sa largeur, et le sens d’ouverture de la porte', () => {
    const d = detectWalls(room())
    if (!d.ok) throw new Error(d.reason)
    const all = d.bands.flatMap((b) => (b.openings ?? []).map((o) => ({ axis: b.axis, c: b.c, ...o })))
    expect(all).toHaveLength(3)
    expect(all.find((o) => o.kind === 'window')).toMatchObject({ axis: 'h', c: 15, from: 60, to: 110 })
    expect(all.find((o) => o.kind === 'door')).toMatchObject({ axis: 'h', c: 145, from: 140, to: 180, hinge: 'from', side: -1 })
    expect(all.find((o) => o.kind === 'passage')).toMatchObject({ axis: 'v', c: 225, from: 60, to: 90 })
  })

  it('un meuble plein ou un arc trop petit ne fait pas une porte', () => {
    const img = draw(240, 160, [
      [10, 10, 220, 10, W],
      [10, 140, 220, 10, W],
      [10, 10, 10, 140, W],
      [220, 10, 10, 140, W],
      [140, 140, 40, 10, 255],
      [142, 102, 36, 36, 60], // bloc plein contre l'ouverture
    ])
    const d = detectWalls(img)
    if (!d.ok) throw new Error(d.reason)
    expect(d.bands.flatMap((b) => b.openings ?? []).map((o) => o.kind)).toEqual(['passage'])
  })

  it('accepter les murs perce les ouvertures au bon endroit, avec la largeur lue ; sans elles sur demande', () => {
    const d = detectWalls(room())
    if (!d.ok) throw new Error(d.reason)
    const proposed = toPlan(d.bands, { x: 0, y: 0, mmPerPixel: 20 })
    const props = { height: 2500, status: 'existing' as const, structure: 'unknown' as const }
    const r = acceptWalls(createEmptyProject('t', 'T', '2026-12-15T10:00:00.000Z'), proposed, props)
    if (!r.ok) throw new Error(r.reason)
    expect(r.value.openingIds).toHaveLength(3)
    expect(r.value.openingsSkipped).toBe(0)
    const byKind = Object.fromEntries(r.project.openings.map((o) => [o.kind, o]))
    // Fenêtre : 50 px à 20 mm/px = 1 000 mm ; porte 800 mm ; passage 600 mm.
    expect(byKind.window!.width).toBe(1000)
    expect(byKind.door!.width).toBe(800)
    expect(byKind.passage!.width).toBe(600)
    expect(byKind.window).toMatchObject({ height: 1250, sill: 900 })
    // Centre de la porte : x = 160 px = 3 200 mm, sur le mur du bas.
    const wall = r.project.walls.find((w) => w.id === byKind.door!.wallId)!
    const [a, b] = [r.project.nodes.find((n) => n.id === wall.a)!, r.project.nodes.find((n) => n.id === wall.b)!]
    expect(a.y).toBe(2900)
    expect(b.y).toBe(2900)
    const start = Math.min(a.x, b.x)
    expect(start + byKind.door!.offset + byKind.door!.width / 2).toBe(3200)
    // Sens : axe de rotation côté x = 140 px, ouverture vers l'intérieur de la pièce (y plus petits).
    const hingeX = a.x < b.x === (byKind.door!.hinge === 'start') ? 2800 : 3600
    expect(hingeX).toBe(2800)
    const side = byKind.door!.side
    const dir = Math.sign(b.x - a.x)
    // Gauche de a → b (side 1) : y croissants si le mur va vers +x.
    expect(side * dir).toBe(-1)

    const bare = acceptWalls(createEmptyProject('t', 'T', '2026-12-15T10:00:00.000Z'), proposed, props, false)
    if (!bare.ok) throw new Error(bare.reason)
    expect(bare.project.openings).toHaveLength(0)
  })

  it('une ouverture est percée même si son mur est recoupé ensuite par un mur en T', () => {
    const walls = [
      { a: { x: 0, y: 0 }, b: { x: 6000, y: 0 }, thickness: 200, openings: [{ kind: 'door' as const, center: { x: 1500, y: 0 }, width: 800 }] },
      { a: { x: 3000, y: 0 }, b: { x: 3000, y: 3000 }, thickness: 200 },
    ]
    const r = acceptWalls(createEmptyProject('t', 'T', '2026-12-15T10:00:00.000Z'), walls, { height: 2500, status: 'existing', structure: 'unknown' })
    if (!r.ok) throw new Error(r.reason)
    expect(r.value.openingsSkipped).toBe(0)
    expect(r.project.openings).toHaveLength(1)
  })

  it('une ouverture lue à peine plus large que la place entre deux murs (arrondi) est ajustée', () => {
    const walls = [
      { a: { x: 0, y: 0 }, b: { x: 1000, y: 0 }, thickness: 200, openings: [{ kind: 'door' as const, center: { x: 500, y: 0 }, width: 810 }] },
      { a: { x: 0, y: 0 }, b: { x: 0, y: 2000 }, thickness: 200 },
      { a: { x: 1000, y: 0 }, b: { x: 1000, y: 2000 }, thickness: 200 },
    ]
    const r = acceptWalls(createEmptyProject('t', 'T', '2026-12-15T10:00:00.000Z'), walls, { height: 2500, status: 'existing', structure: 'unknown' })
    if (!r.ok) throw new Error(r.reason)
    // Place utile : 1 000 − 2 × 100 = 800 mm.
    expect(r.project.openings.map((o) => o.width)).toEqual([800])
  })

  it('toPlan donne aux ouvertures leur centre et leur largeur en mm', () => {
    const [w] = toPlan([{ axis: 'h', c: 15, from: 15, to: 225, thickness: 10, openings: [{ from: 60, to: 110, kind: 'window' }] }], { x: 0, y: 0, mmPerPixel: 20 })
    expect(w!.openings).toEqual([{ kind: 'window', center: { x: 1700, y: 300 }, width: 1000 }])
  })
})

// ——— Murs en biais (étape 12) ———

/** Rectangle tourné : trait d'axe (x0, y0) → (x1, y1), d'épaisseur `t`, prolongé de `t / 2` à chaque bout. */
function bar(img: Raster, x0: number, y0: number, x1: number, y1: number, t: number, gray = W, extend = t / 2) {
  const data = img.data as Uint8Array
  const len = Math.hypot(x1 - x0, y1 - y0)
  const ux = (x1 - x0) / len
  const uy = (y1 - y0) / len
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++) {
      const dx = x + 0.5 - x0
      const dy = y + 0.5 - y0
      const along = dx * ux + dy * uy
      const across = -dx * uy + dy * ux
      if (along >= -extend && along <= len + extend && Math.abs(across) <= t / 2) data.set([gray, gray, gray, 255], (y * img.width + x) * 4)
    }
}

/** Efface (fond crème) la partie `from`–`to` d'un mur en biais, sur toute son épaisseur. */
function gap(img: Raster, x0: number, y0: number, x1: number, y1: number, t: number, from: number, to: number) {
  const len = Math.hypot(x1 - x0, y1 - y0)
  const [ux, uy] = [(x1 - x0) / len, (y1 - y0) / len]
  const data = img.data as Uint8Array
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++) {
      const along = (x + 0.5 - x0) * ux + (y + 0.5 - y0) * uy
      const across = -(x + 0.5 - x0) * uy + (y + 0.5 - y0) * ux
      if (along >= from && along <= to && Math.abs(across) <= t / 2 + 1) data.set([252, 248, 229, 255], (y * img.width + x) * 4)
    }
}

/**
 * Pièce à pan coupé : axes (15, 15) → (175, 15) → (225, 65) → (225, 185) → (15, 185), murs de 10 px.
 * Le pan coupé fait 45°.
 */
const cutCorner = () => {
  const img = draw(240, 200, [])
  const axes: [number, number][] = [
    [15, 15],
    [175, 15],
    [225, 65],
    [225, 185],
    [15, 185],
  ]
  axes.forEach((a, i) => {
    const b = axes[(i + 1) % axes.length]!
    bar(img, a[0], a[1], b[0], b[1], 10)
  })
  return img
}

const slanted = (bands: Band[]) => bands.filter((b) => b.axis === 'd')

describe('murs en biais lus sur l’image', () => {
  it('le pan coupé à 45° est proposé, raccordé aux deux murs voisins', () => {
    const d = detectWalls(cutCorner())
    if (!d.ok) throw new Error(d.reason)
    expect(d.wallThickness).toBe(10)
    expect(byAxis(d.bands, 'h')).toHaveLength(2)
    expect(byAxis(d.bands, 'v')).toHaveLength(2)
    const [diag] = slanted(d.bands)
    expect(slanted(d.bands)).toHaveLength(1)
    // Épaisseur proposée à ± 1 cm, à 20 mm par pixel (le trait à 45° couvre un peu plus de 10 px : grille des pixels).
    expect(Math.abs(toPlan([diag!], { x: 0, y: 0, mmPerPixel: 20 })[0]!.thickness - 200)).toBeLessThanOrEqual(10)
    const [w] = toPlan([diag!], { x: 0, y: 0, mmPerPixel: 1 })
    const ends = [w!.a, w!.b].sort((p, q) => p.x - q.x)
    expect(ends[0]!.x).toBeCloseTo(175, -0.5)
    expect(ends[0]!.y).toBeCloseTo(15, -0.5)
    expect(ends[1]!.x).toBeCloseTo(225, -0.5)
    expect(ends[1]!.y).toBeCloseTo(65, -0.5)
    // Le mur du haut s'arrête au pan coupé, celui de droite en part.
    const top = byAxis(d.bands, 'h')[0]!
    expect(top.to).toBeCloseTo(175, -0.5)
    expect(byAxis(d.bands, 'v')[1]!.from).toBeCloseTo(65, -0.5)
  })

  it('accepter : une seule pièce fermée, surface juste à 1 % près', () => {
    const d = detectWalls(cutCorner())
    if (!d.ok) throw new Error(d.reason)
    const r = acceptWalls(createEmptyProject('t', 'T', '2026-12-16T10:00:00.000Z'), toPlan(d.bands, { x: 0, y: 0, mmPerPixel: 20 }), {
      height: 2500,
      status: 'existing',
      structure: 'unknown',
    })
    if (!r.ok) throw new Error(r.reason)
    expect(r.project.walls).toHaveLength(5)
    expect(r.project.nodes).toHaveLength(5)
    const rooms = computeRooms(r.project, 'existing')
    expect(rooms).toHaveLength(1)
    // Intérieur : 200 × 160 px moins le triangle du pan coupé, de côtés 47,07 px (faces à 5 px des axes).
    const leg = 220 - (20 + 160 - 5 * Math.SQRT2)
    const expected = (200 * 160 - (leg * leg) / 2) * 20 * 20
    expect(Math.abs(rooms[0]!.area - expected) / expected).toBeLessThan(0.01)
  })

  it('angles de 30° et 60° : un mur aligné sur l’axe dessiné', () => {
    for (const deg of [30, 60]) {
      const img = draw(260, 260, [])
      const a = (deg * Math.PI) / 180
      const [x0, y0] = [40, 40]
      const [x1, y1] = [40 + 180 * Math.cos(a), 40 + 180 * Math.sin(a)]
      // Mur isolé : le trait s'arrête au bout de l'axe (pas de recouvrement d'angle).
      bar(img, x0, y0, x1, y1, 10, W, 0)
      // Quelques murs droits, comme sur un vrai plan (l'épaisseur se lit sur eux).
      bar(img, 10, 250, 250, 250, 10)
      bar(img, 250, 10, 250, 250, 10)
      const d = detectWalls(img)
      if (!d.ok) throw new Error(d.reason)
      const s = slanted(d.bands)
      expect(s).toHaveLength(1)
      expect(Math.abs(toPlan(s, { x: 0, y: 0, mmPerPixel: 20 })[0]!.thickness - 200)).toBeLessThanOrEqual(10)
      const [w] = toPlan(s, { x: 0, y: 0, mmPerPixel: 1 })
      const angle = (Math.atan2(w!.b.y - w!.a.y, w!.b.x - w!.a.x) * 180) / Math.PI
      expect(Math.abs(((angle + 180) % 180) - deg)).toBeLessThan(1)
      // Chaque extrémité à moins de 3 px du bout de l'axe dessiné.
      const ends = [w!.a, w!.b].sort((p, q) => p.x - q.x)
      expect(Math.hypot(ends[0]!.x - x0, ends[0]!.y - y0)).toBeLessThan(3)
      expect(Math.hypot(ends[1]!.x - x1, ends[1]!.y - y1)).toBeLessThan(3)
    }
  })

  it('porte et fenêtre sur un mur en biais', () => {
    const img = cutCorner()
    const [x0, y0, x1, y1] = [175, 15, 225, 65] // pan coupé : 70,7 px de long
    // Fenêtre : interruption de 22 à 46 px, traversée d'un trait fin sur l'axe.
    gap(img, x0, y0, x1, y1, 10, 22, 46)
    bar(img, x0 + 22 / Math.SQRT2, y0 + 22 / Math.SQRT2, x0 + 46 / Math.SQRT2, y0 + 46 / Math.SQRT2, 1.2, 60, 0)
    const d = detectWalls(img)
    if (!d.ok) throw new Error(d.reason)
    const s = slanted(d.bands)
    expect(s).toHaveLength(1)
    expect(s[0]!.openings?.map((o) => o.kind)).toEqual(['window'])
    expect(Math.abs(toPlan(s, { x: 0, y: 0, mmPerPixel: 20 })[0]!.thickness - 200)).toBeLessThanOrEqual(10)
    const o = s[0]!.openings![0]!
    expect(o.to - o.from).toBeGreaterThan(21)
    expect(o.to - o.from).toBeLessThan(27)

    // Porte : interruption de 25 px, arc de rayon 25 vers l'intérieur de la pièce, axe au bout le plus haut.
    const door = cutCorner()
    gap(door, x0, y0, x1, y1, 10, 30, 55)
    const data = door.data as Uint8Array
    const u = [1 / Math.SQRT2, 1 / Math.SQRT2]
    const n = [-1 / Math.SQRT2, 1 / Math.SQRT2] // vers l'intérieur (en bas à gauche)
    const hinge = [x0 + 30 * u[0]! + 5 * n[0]!, y0 + 30 * u[1]! + 5 * n[1]!]
    for (let i = 0; i <= 300; i++) {
      const a = (i / 300) * (Math.PI / 2)
      const px = Math.floor(hinge[0]! + 25 * (Math.cos(a) * u[0]! + Math.sin(a) * n[0]!))
      const py = Math.floor(hinge[1]! + 25 * (Math.cos(a) * u[1]! + Math.sin(a) * n[1]!))
      data.set([60, 60, 60, 255], (py * door.width + px) * 4)
    }
    const dd = detectWalls(door)
    if (!dd.ok) throw new Error(dd.reason)
    const sd = slanted(dd.bands)
    expect(sd).toHaveLength(1)
    expect(sd[0]!.openings).toHaveLength(1)
    expect(sd[0]!.openings![0]).toMatchObject({ kind: 'door' })
    // Accepter perce la porte sur le pan coupé, du côté de la pièce.
    const r = acceptWalls(createEmptyProject('t', 'T', '2026-12-16T10:00:00.000Z'), toPlan(dd.bands, { x: 0, y: 0, mmPerPixel: 20 }), {
      height: 2500,
      status: 'existing',
      structure: 'unknown',
    })
    if (!r.ok) throw new Error(r.reason)
    expect(r.value.openingIds).toHaveLength(1)
    expect(r.project.openings[0]!.kind).toBe('door')
  })

  it('un trait fin en biais (meuble, cote) n’est pas un mur', () => {
    const img = cutCorner()
    bar(img, 40, 60, 140, 160, 2, 40)
    bar(img, 40, 160, 120, 100, 3, 40)
    const d = detectWalls(img)
    if (!d.ok) throw new Error(d.reason)
    expect(slanted(d.bands)).toHaveLength(1)
  })

  it('semi-automatique : suivre un mur en biais accroche sur son axe, avec son épaisseur', () => {
    const walls = [
      { a: { x: 0, y: 0 }, b: { x: 3000, y: 0 }, thickness: 200 },
      { a: { x: 3000, y: 0 }, b: { x: 5000, y: 2000 }, thickness: 150 },
    ]
    // Curseur à 60 mm de l'axe du mur en biais, au milieu : projeté sur l'axe.
    const s = snapToImage(walls, { x: 4000 - 42, y: 1000 + 42 }, 50)
    expect(s).toEqual({ point: { x: 4000, y: 1000 }, thickness: 150 })
    // Près du raccord avec le mur droit : accroché à l'angle.
    expect(snapToImage(walls, { x: 3030, y: 40 }, 50)!.point).toEqual({ x: 3000, y: 0 })
  })
})

describe('murs droits entre deux murs en biais parallèles', () => {
  it.each([
    [60, 5],
    [60, 0],
    [45, 0],
    [70, 0],
    [35, 0],
    [20, 0],
  ])('une pièce en parallélogramme (côtés à %i°, bouts prolongés de %i px) : ses quatre murs sont proposés', (angle, extend) => {
    // Haut de (20, 20) à (220, 20), côtés penchés du même côté, 140 px plus bas ; murs de 10 px.
    const dx = Math.round(140 / Math.tan((angle * Math.PI) / 180))
    const img = draw(260 + dx, 190, [])
    const axes: [number, number][] = [
      [20, 20],
      [220, 20],
      [220 + dx, 160],
      [20 + dx, 160],
    ]
    axes.forEach((a, i) => {
      const b = axes[(i + 1) % axes.length]!
      bar(img, a[0], a[1], b[0], b[1], 10, W, extend)
    })
    const d = detectWalls(img)
    if (!d.ok) throw new Error(d.reason)
    expect(byAxis(d.bands, 'h')).toHaveLength(2)
    expect(slanted(d.bands)).toHaveLength(2)
    const r = acceptWalls(createEmptyProject('t', 'T', '2026-12-16T10:00:00.000Z'), toPlan(d.bands, { x: 0, y: 0, mmPerPixel: 20 }), {
      height: 2500,
      status: 'existing',
      structure: 'unknown',
    })
    if (!r.ok) throw new Error(r.reason)
    expect(computeRooms(r.project, 'existing')).toHaveLength(1)
  })
})
