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
