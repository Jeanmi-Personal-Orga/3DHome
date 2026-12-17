import { describe, expect, it } from 'vitest'
import fixture from '../../fixtures/appartement-test.json'
import { compareProjects } from './compare'
import { computeBudget, budgetCsv, demolishWall } from './costs'
import { addLevel, projectBudgetCsv } from './levels'
import {
  faceKey,
  faceSegments,
  finishLines,
  newFinish,
  roomWallFaces,
  setRoomFloor,
  setWallFinish,
  setWallFinishes,
  shownFloor,
  shownWallFinish,
  sideLabel,
  wallFaceArea,
  wallSideRooms,
} from './finishes'
import { computeRooms } from './rooms'
import { parseProject, type Finish, type Project } from './schema'
import { getWall, splitWall } from './walls'

function load(): Project {
  const r = parseProject(fixture)
  if (!r.ok) throw new Error(r.errors.join('\n'))
  return r.project
}
function must<T>(r: { ok: true; project: Project; value: T } | { ok: false; reason: string }) {
  if (!r.ok) throw new Error(r.reason)
  return r
}
const sejourOf = (p: Project, view: 'existing' | 'project') => computeRooms(p, view).find((r) => r.label?.name === 'Séjour')!
const M2 = 1e6

describe('côtés des murs', () => {
  it('chaque face sait quelle pièce elle regarde', () => {
    const p = load()
    // w1 va de n1 (0, 0) à n2 (5000, 0) : sa face gauche (vers y positif) donne sur le Séjour, l'autre dehors.
    const sides = wallSideRooms(p, getWall(p, 'w1')!, 'existing')
    expect(sides.left?.label?.name).toBe('Séjour')
    expect(sides.right).toBeNull()
    expect(sideLabel(p, getWall(p, 'w1')!, 'left', sides.left)).toBe('Côté Séjour')
    expect(sideLabel(p, getWall(p, 'w1')!, 'right', null)).toBe('Côté haut du plan')
    // w8 sépare le Séjour (gauche) de la Chambre (droite).
    const w8 = wallSideRooms(p, getWall(p, 'w8')!, 'existing')
    expect([w8.left?.label?.name, w8.right?.label?.name]).toEqual(['Séjour', 'Chambre'])
  })

  it('les murs du Séjour sont les faces gauches de w1, w6, w7, w8 et w9', () => {
    const p = load()
    const faces = roomWallFaces(p, sejourOf(p, 'existing'), 'existing')
    expect(faces.map((f) => `${f.wallId}:${f.side}`).sort()).toEqual(['w1:left', 'w6:left', 'w7:left', 'w8:left', 'w9:left'])
  })
})

describe('surfaces des murs', () => {
  it('face du Séjour de w1 : 4,85 m de long (entre les faces de w7 et de w8) × 2,5 m, moins la fenêtre de 1,80 × 1,25 m', () => {
    const p = load()
    const seg = faceSegments(p, 'existing').get(faceKey('w1', 'left'))
    // 4 850 × 2 500 − 1 800 × 1 250 = 12 125 000 − 2 250 000 = 9 875 000 mm²
    expect(wallFaceArea(getWall(p, 'w1')!, p.openings, seg)).toBeCloseTo(9_875_000, 3)
  })

  it('tour du Séjour : périmètre intérieur 2 × (4,85 + 6,00) m × 2,5 m, moins une fenêtre et trois portes', () => {
    const p = load()
    const segments = faceSegments(p, 'existing')
    const total = roomWallFaces(p, sejourOf(p, 'existing'), 'existing').reduce((s, f) => s + wallFaceArea(getWall(p, f.wallId)!, p.openings, segments.get(faceKey(f.wallId, f.side))), 0)
    // 21 700 × 2 500 = 54 250 000 ; trous : 1 800 × 1 250 + 900 × 2 040 + 830 × 2 040 + 730 × 2 040 = 7 268 400
    expect(total).toBeCloseTo(46_981_600, 3)
  })
})

describe('revêtements des murs', () => {
  it('un revêtement du Projet ne change pas l’Existant ; sans revêtement, le Projet montre celui de l’Existant', () => {
    let p = load()
    const blue: Finish = { kind: 'paint', color: '#3355aa', status: 'existing', unitPrice: null }
    p = must(setWallFinish(p, 'w1', 'left', blue, 'existing')).project
    const w = () => getWall(p, 'w1')!
    expect(shownWallFinish(w(), 'left', 'project')).toEqual(blue)
    expect(shownWallFinish(w(), 'right', 'project')).toBeNull()
    const tile = newFinish('wall', 'tile', 'project')
    expect(tile).toEqual({ kind: 'tile', color: '#e6edf0', status: 'new', unitPrice: null })
    p = must(setWallFinish(p, 'w1', 'left', tile, 'project')).project
    expect(shownWallFinish(w(), 'left', 'project')).toEqual(tile)
    expect(shownWallFinish(w(), 'left', 'existing')).toEqual(blue)
    // Revenir à « comme l'Existant ».
    p = must(setWallFinish(p, 'w1', 'left', null, 'project')).project
    expect(shownWallFinish(w(), 'left', 'project')).toEqual(blue)
  })

  it('dans l’Existant, tout est déjà en place : ni travaux ni prix', () => {
    const p = must(setWallFinish(load(), 'w1', 'left', { kind: 'paint', color: '#AABBCC', status: 'new', unitPrice: 1200 }, 'existing')).project
    expect(getWall(p, 'w1')!.finishes.existing.left).toEqual({ kind: 'paint', color: '#aabbcc', status: 'existing', unitPrice: null })
  })

  it('refuse une matière de sol au mur, une couleur ou un prix invalides, un mur absent de la vue', () => {
    const p = load()
    expect(setWallFinish(p, 'w1', 'left', { kind: 'parquet', color: '#aabbcc', status: 'new', unitPrice: null }, 'project').ok).toBe(false)
    expect(setWallFinish(p, 'w1', 'left', { kind: 'paint', color: 'bleu', status: 'new', unitPrice: null }, 'project').ok).toBe(false)
    expect(setWallFinish(p, 'w1', 'left', { kind: 'paint', color: '#aabbcc', status: 'new', unitPrice: 12.5 }, 'project').ok).toBe(false)
    const broken = must(demolishWall(p, 'w8')).project
    expect(setWallFinish(broken, 'w8', 'left', newFinish('wall', 'paint', 'project'), 'project').ok).toBe(false)
    expect(setWallFinishes(p, [], newFinish('wall', 'paint', 'project'), 'project').ok).toBe(false)
  })

  it('couper un mur garde ses revêtements sur les deux morceaux', () => {
    let p = must(setWallFinish(load(), 'w8', 'right', newFinish('wall', 'wood', 'project'), 'project')).project
    const { project, value } = must(splitWall(p, 'w8', { x: 5000, y: 1500 }))
    p = project
    expect(getWall(p, value.newWallId)!.finishes).toEqual(getWall(p, 'w8')!.finishes)
    expect(getWall(p, 'w8')!.finishes.project.right?.kind).toBe('wood')
  })
})

describe('revêtements des sols', () => {
  it('un sol du Projet ne change pas l’Existant ; sans sol à elle, une pièce du Projet reprend celui de l’Existant', () => {
    let p = load()
    const existing = sejourOf(p, 'existing')
    const oak: Finish = { kind: 'parquet', color: '#c49a6c', status: 'existing', unitPrice: null }
    p = must(setRoomFloor(p, existing.polygon, oak, existing.anchor, 'existing')).project
    expect(shownFloor(p, sejourOf(p, 'project'), 'project')).toEqual(oak)
    const tile = { ...newFinish('floor', 'tile', 'project'), unitPrice: 4500 }
    p = must(setRoomFloor(p, sejourOf(p, 'project').polygon, tile, sejourOf(p, 'project').anchor, 'project')).project
    expect(shownFloor(p, sejourOf(p, 'project'), 'project')).toEqual(tile)
    expect(shownFloor(p, sejourOf(p, 'existing'), 'existing')).toEqual(oak)
  })

  it('crée une étiquette sans nom pour une pièce qui n’en a pas, et revient à « aucun »', () => {
    const p = { ...load(), roomLabels: [] }
    const room = computeRooms(p, 'existing')[0]!
    const r = must(setRoomFloor(p, room.polygon, newFinish('floor', 'carpet', 'existing'), room.anchor, 'existing'))
    expect(r.project.roomLabels.map((l) => [l.name, l.floor?.kind, l.view])).toEqual([['', 'carpet', 'existing']])
    const back = must(setRoomFloor(r.project, room.polygon, null, room.anchor, 'existing'))
    expect(back.project.roomLabels[0]!.floor).toBeNull()
  })

  it('refuse une matière de mur au sol ou une couleur invalide', () => {
    const p = load()
    const room = computeRooms(p, 'existing')[0]!
    expect(setRoomFloor(p, room.polygon, { kind: 'wood', color: '#aabbcc', status: 'existing', unitPrice: null }, room.anchor, 'existing').ok).toBe(false)
    expect(setRoomFloor(p, room.polygon, { kind: 'paint', color: 'rouge', status: 'existing', unitPrice: null }, room.anchor, 'existing').ok).toBe(false)
  })
})

describe('budget des revêtements', () => {
  it('sol à poser : surface de la pièce × prix du m², arrondi au centime', () => {
    let p = load()
    const s = sejourOf(p, 'project')
    // Séjour : 29,1 m² ; 45,99 €/m² → 1 338,309 € → 1 338,31 €.
    p = must(setRoomFloor(p, s.polygon, { ...newFinish('floor', 'parquet', 'project'), unitPrice: 4599 }, s.anchor, 'project')).project
    const before = computeBudget(load())
    const lines = finishLines(p)
    expect(lines).toHaveLength(1)
    expect(lines[0]!.label).toBe('Sol Séjour : parquet')
    expect(lines[0]!.area).toBeCloseTo(29.1 * M2, 3)
    expect(lines[0]!.amount).toBe(133831)
    const b = computeBudget(p)
    expect(b.works - before.works).toBe(133831)
    expect(b.missingCount).toBe(before.missingCount)
  })

  it('murs à peindre : une ligne par pièce, matière et prix ; prix inconnu = total provisoire', () => {
    let p = load()
    const s = sejourOf(p, 'project')
    const faces = roomWallFaces(p, s, 'project')
    p = must(setWallFinishes(p, faces, { ...newFinish('wall', 'paint', 'project'), unitPrice: 1250 }, 'project')).project
    let lines = finishLines(p)
    expect(lines.map((l) => l.label)).toEqual(['Murs Séjour : peinture'])
    // 46,9816 m² × 12,50 €/m² = 587,27 €
    expect(lines[0]!.area).toBeCloseTo(46_981_600, 3)
    expect(lines[0]!.amount).toBe(58727)
    // Faïence sans prix sur une face de la salle de bain : ligne à renseigner.
    p = must(setWallFinish(p, 'w9', 'right', newFinish('wall', 'tile', 'project'), 'project')).project
    lines = finishLines(p)
    expect(lines.map((l) => [l.label, l.amount])).toEqual([
      ['Murs Séjour : peinture', 58727],
      ['Murs Salle de bain : carrelage (faïence)', null],
    ])
    expect(computeBudget(p).missingCount).toBe(computeBudget(load()).missingCount + 1)
    expect(budgetCsv(p)).toContain('Travaux;Murs Séjour : peinture;46,98;m²;12,50;587,27;')
  })

  it('rien ne coûte dans l’Existant, ni un revêtement « déjà en place » du Projet', () => {
    let p = load()
    p = must(setWallFinish(p, 'w1', 'left', newFinish('wall', 'paint', 'existing'), 'existing')).project
    p = must(setWallFinish(p, 'w2', 'left', { ...newFinish('wall', 'paint', 'project'), status: 'existing', unitPrice: 999 }, 'project')).project
    expect(getWall(p, 'w2')!.finishes.project.left!.unitPrice).toBeNull()
    expect(finishLines(p)).toEqual([])
    expect(computeBudget(p)).toEqual(computeBudget(load()))
  })
})

describe('revêtements dans les variantes et l’export à plusieurs niveaux', () => {
  it('les lignes de revêtement sont comparées et exportées avec le niveau', () => {
    const base = load()
    const s = sejourOf(base, 'project')
    const priced = must(setRoomFloor(base, s.polygon, { ...newFinish('floor', 'parquet', 'project'), unitPrice: 4599 }, s.anchor, 'project')).project
    const c = compareProjects([{ ...base, id: 'a' }, { ...priced, id: 'b' }])
    const row = c.rows.find((r) => r.label === 'Sol Séjour : parquet')!
    expect(row.kind).toBe('work')
    expect(row.cells).toEqual([{ state: 'absent' }, { state: 'ok', quantity: '29,10 m²', amount: 133831 }])
    const twoLevels = must(addLevel(priced)).project
    expect(projectBudgetCsv(twoLevels)).toContain('Niveau principal;Travaux;Sol Séjour : parquet;29,10;m²;45,99;1338,31;')
  })
})
