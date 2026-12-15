/** Plan importé en fond et mise à l'échelle (docs/SPEC.md, « Plan 2D »). */
import { dist, type Vec } from './geometry'
import type { Project } from './schema'

export type Background = NonNullable<Project['background']>

/** Échelle de départ d'une image importée : 1 pixel = 10 mm, en attendant la mise à l'échelle. */
export const DEFAULT_MM_PER_PIXEL = 10

/**
 * L'image a-t-elle été mise à l'échelle ? Le projet ne garde que le rapport mm par pixel : tant qu'il vaut
 * l'échelle de départ, l'image n'a pas été mise à l'échelle (une vraie mise à l'échelle ne tombe pas pile sur 10).
 */
export const isCalibrated = (bg: Background | null): boolean => !!bg && bg.mmPerPixel !== DEFAULT_MM_PER_PIXEL

/**
 * Mise à l'échelle : deux points cliqués sur l'image (en mm, à l'échelle actuelle) et leur distance réelle.
 * Le premier point reste en place ; l'image grandit ou rétrécit autour de lui.
 */
export function calibrate(bg: Background, p1: Vec, p2: Vec, realMm: number): { ok: true; background: Background } | { ok: false; reason: string } {
  if (!(realMm > 0)) return { ok: false, reason: 'La distance réelle doit être positive.' }
  // Position des deux points en pixels de l'image.
  const px1 = { x: (p1.x - bg.x) / bg.mmPerPixel, y: (p1.y - bg.y) / bg.mmPerPixel }
  const px2 = { x: (p2.x - bg.x) / bg.mmPerPixel, y: (p2.y - bg.y) / bg.mmPerPixel }
  const pixels = dist(px1, px2)
  if (pixels < 2) return { ok: false, reason: 'Les deux points sont trop proches : choisis-les plus loin l’un de l’autre.' }
  const mmPerPixel = realMm / pixels
  return {
    ok: true,
    background: { ...bg, mmPerPixel, x: p1.x - px1.x * mmPerPixel, y: p1.y - px1.y * mmPerPixel },
  }
}

/** Écart entre une longueur mesurée sur le plan et la cote connue, en mm et en %. */
export function deviation(measured: number, known: number): { mm: number; percent: number } {
  return { mm: measured - known, percent: known === 0 ? 0 : ((measured - known) / known) * 100 }
}
