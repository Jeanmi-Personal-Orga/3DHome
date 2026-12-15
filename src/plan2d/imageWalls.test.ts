/**
 * Lecture des murs sur le plan de l'utilisateur (dossier exemple/, non versionné) : vérifiée quand il est présent.
 * Ce test lit un fichier : il vit hors de src/core, qui reste pur.
 */
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { decodePng } from '../../e2e/png'
import { acceptWalls, detectWalls, snapToImage, toPlan } from '../core/detect'
import { computeRooms } from '../core/rooms'
import { createEmptyProject } from '../core/schema'

// Le plan de l'utilisateur (dossier exemple/, non versionné) : vérifié quand il est présent.
const EXAMPLE = 'exemple/Pasted image.png'
describe.skipIf(!existsSync(EXAMPLE))('plan d’exemple', () => {
  it('propose les murs extérieurs et les cloisons ; surfaces proches de celles du plan', () => {
    const img = decodePng(readFileSync(EXAMPLE))
    const d = detectWalls(img)
    if (!d.ok) throw new Error(d.reason)
    expect(d.wallThickness).toBe(14)
    expect(d.bands).toHaveLength(10)
    // Échelle tirée de la chambre de droite (15,72 m²), dont l'intérieur mesure 141 × 263 px.
    const k = Math.sqrt(15.72e6 / (141 * 263))
    const r = acceptWalls(createEmptyProject('t', 'T', '2026-12-15T10:00:00.000Z'), toPlan(d.bands, { x: 0, y: 0, mmPerPixel: k }), {
      height: 2500,
      status: 'existing',
      structure: 'unknown',
    })
    if (!r.ok) throw new Error(r.reason)
    const areas = computeRooms(r.project, 'existing')
      .map((x) => x.area / 1e6)
      .sort((a, b) => a - b)
    const known = [0.96, 4.04, 7.52, 8.8, 15.72, 15.8]
    expect(areas).toHaveLength(6)
    // Un pixel vaut environ 2 cm : un pixel de bord pèse jusqu'à 5 % sur la pièce de 0,96 m², moins de 1 % sur les grandes.
    areas.forEach((a, i) => expect(Math.abs(a - known[i]!) / known[i]!).toBeLessThan(i < 2 ? 0.06 : 0.01))
  })

  it('en suivant le mur du haut, le point tombe sur son axe avec l’épaisseur du trait (± 1 cm)', () => {
    const d = detectWalls(decodePng(readFileSync(EXAMPLE)))
    if (!d.ok) throw new Error(d.reason)
    const k = Math.sqrt(15.72e6 / (141 * 263))
    const walls = toPlan(d.bands, { x: 0, y: 0, mmPerPixel: k })
    // Curseur à 10 cm sous l'axe du mur du haut (axe à 33 px), au-dessus de la pièce de 8,8 m².
    const snap = snapToImage(walls, { x: 200 * k, y: 33 * k + 100 }, 150)
    expect(snap).not.toBeNull()
    expect(snap!.point.y).toBe(Math.round(33 * k))
    // Trait de 14 px de l'image : 14 × 20,59 = 288 mm, proposé à 290 mm.
    expect(Math.abs(snap!.thickness - 14 * k)).toBeLessThanOrEqual(10)
  })
})
