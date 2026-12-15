/** Quadrillage du plan : taille des carreaux choisie par l'utilisateur (préférence d'affichage, pas dans le projet). */

export const GRID_STEPS = ['100', '250', '500', '1000', '2000'] as const
export type GridStep = (typeof GRID_STEPS)[number]
export const GRID_LABELS: Record<GridStep, string> = { '100': '10 cm', '250': '25 cm', '500': '50 cm', '1000': '1 m', '2000': '2 m' }
export const DEFAULT_GRID_STEP: GridStep = '1000'

/** En dessous de cet écart à l'écran (px), les lignes seraient trop serrées pour être lues. */
export const MIN_GRID_PX = 8

/**
 * Lignes à dessiner au zoom donné (`scale` : pixels par mm). Le carreau choisi s'agrandit par 10 tant que ses lignes
 * seraient trop serrées. Avec des carreaux de moins d'un mètre, une ligne plus marquée tous les mètres.
 */
export function gridLines(chosen: number, scale: number): { minor: number; major: number | null } {
  let minor = chosen
  while (minor * scale < MIN_GRID_PX) minor *= 10
  const major = minor < 1000 && 1000 % minor === 0 ? 1000 : null
  return { minor, major }
}
