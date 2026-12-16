import { describe, expect, it } from 'vitest'
import fixture from '../../fixtures/appartement-test.json'
import { applyRoomNames, matchRoomName, proposeRoomNames, roomRects, type OcrLine } from './roomNames'
import { computeRooms } from './rooms'
import { parseProject, type Project } from './schema'

const base = (): Project => {
  const r = parseProject(fixture)
  if (!r.ok) throw new Error(r.errors.join())
  return r.project
}

describe('noms de pièces lus sur l’image', () => {
  it('reconnaît un nom, même mal lu d’une lettre, abrégé ou numéroté', () => {
    expect(matchRoomName('SÉJOUR')).toBe('Séjour')
    expect(matchRoomName('Sejuor')).toBe('Séjour')
    expect(matchRoomName('Cuisime')).toBe('Cuisine')
    expect(matchRoomName('CH. 2')).toBe('Chambre 2')
    expect(matchRoomName('Chambre 1')).toBe('Chambre 1')
    expect(matchRoomName('CH2')).toBe('Chambre 2')
    expect(matchRoomName('SdB')).toBe('Salle de bain')
    expect(matchRoomName('Salle de bains')).toBe('Salle de bain')
    expect(matchRoomName("Salle d'eau")).toBe('Salle d’eau')
    expect(matchRoomName('W.C.')).toBe('WC')
    expect(matchRoomName('S.d.B.')).toBe('Salle de bain')
    expect(matchRoomName('Séjour 29,10 m²')).toBe('Séjour')
  })

  it('ignore les surfaces, les cotes, les textes inconnus et les mots trop courts', () => {
    for (const t of ['12,35 m²', '3,20', '320', 'Lit 160', 'Echelle 1/100', 'Nord', 'ab', 'Chat', ''] as const) expect(matchRoomName(t)).toBeNull()
  })

  it('propose un nom par pièce, à partir des mots lus dans la pièce, en tenant compte de la position de l’image', () => {
    const p = base()
    const rooms = computeRooms(p, 'project')
    // Image décalée de (−500 ; −400) mm, 10 mm par pixel : le pixel (px, py) est au point (px × 10 − 500 ; py × 10 − 400).
    const bg = { mmPerPixel: 10, x: -500, y: -400 }
    const word = (text: string, x: number, y: number, confidence = 90) => ({
      text,
      confidence,
      bbox: { x0: (x + 500) / 10 - 20, y0: (y + 400) / 10 - 5, x1: (x + 500) / 10 + 20, y1: (y + 400) / 10 + 5 },
    })
    const lines: OcrLine[] = [
      { words: [word('CUISINE', 2500, 2000)] }, // séjour (déjà nommé « Séjour ») : il devient « Cuisine »
      { words: [word('CH.', 6400, 2000), word('1', 6700, 2000)] }, // chambre : déjà « Chambre »
      { words: [word('SdB', 6600, 5000, 30)] }, // confiance trop faible
      { words: [word('6,25', 6600, 5400), word('m²', 6800, 5400)] }, // surface
      { words: [word('Salle', 6400, 5600), word("d'eau", 6800, 5600)] },
    ]
    const props = proposeRoomNames(rooms, lines, bg)
    const byCurrent = Object.fromEntries(props.map((x) => [x.current, x.name]))
    expect(byCurrent).toEqual({ Séjour: 'Cuisine', Chambre: 'Chambre 1', 'Salle de bain': 'Salle d’eau' })
    // Le nom s'écrit à l'endroit habituel de l'étiquette de la pièce.
    const chambre = props.find((x) => x.name === 'Chambre 1')!
    expect(chambre.at).toEqual(rooms.find((r) => r.key === chambre.roomKey)!.anchor)
    // Une pièce qui porte déjà le nom lu n'est pas proposée.
    expect(proposeRoomNames(rooms, [{ words: [word('Séjour', 2500, 2000)] }], bg)).toEqual([])
  })
})

describe('appliquer les noms proposés', () => {
  it('nomme les pièces choisies en une seule opération, dans les deux vues', () => {
    const p = base()
    const rooms = computeRooms(p, 'project')
    const r = applyRoomNames(
      p,
      rooms.slice(0, 2).map((room, k) => ({ roomKey: room.key, polygon: room.polygon, at: room.anchor, name: k ? 'Bureau' : 'Cuisine' })),
    )
    if (!r.ok) throw new Error(r.reason)
    expect(r.value.count).toBe(2)
    const names = computeRooms(r.project, 'existing').map((x) => x.label?.name)
    expect(names).toContain('Cuisine')
    expect(names).toContain('Bureau')
  })

  it('refuse si une pièce proposée n’existe plus (murs, niveau ou vue changés depuis la lecture)', () => {
    const p = base()
    const room = computeRooms(p, 'project')[0]!
    const r = applyRoomNames(p, [{ roomKey: 'n1,n99', polygon: room.polygon, at: room.anchor, name: 'Cuisine' }])
    expect(r).toMatchObject({ ok: false, reason: expect.stringContaining('Relis les noms') })
  })
})

describe('zones de l’image à lire', () => {
  it('une zone par pièce, à l’intérieur des murs, limitée à l’image', () => {
    const p = base()
    const rooms = computeRooms(p, 'project')
    // 10 mm par pixel, image posée en (0 ; 0) : la chambre (5 000 → 8 200 ; 0 → 4 000) devient (500 → 820 ; 0 → 400) px,
    // réduite de 200 / 2 / 10 + 2 = 12 px de chaque côté ; l'image ne fait que 800 px de large.
    const rects = roomRects(rooms, { mmPerPixel: 10, x: 0, y: 0 }, 800, 1000, 200)
    expect(rects).toHaveLength(rooms.length)
    expect(rects).toContainEqual({ left: 512, top: 12, width: 288, height: 376 })
    // Image trop petite : aucune zone.
    expect(roomRects(rooms, { mmPerPixel: 10, x: 0, y: 0 }, 10, 10, 200)).toEqual([])
  })
})
