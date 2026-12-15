/** Conversions d'affichage uniquement : le projet reste en millimètres entiers. */

export type LengthUnit = 'cm' | 'm'

const fr = (digits: number) =>
  new Intl.NumberFormat('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits })

/** 4000 → « 4,00 m » ou « 400 cm ». */
export function formatLength(mm: number, unit: LengthUnit): string {
  if (unit === 'm') return `${fr(2).format(mm / 1000)} m`
  const cm = mm / 10
  return `${fr(Number.isInteger(cm) ? 0 : 1).format(cm)} cm`
}

/**
 * Lit une longueur tapée par l'utilisateur, dans l'unité du réglage, et la renvoie en mm entiers.
 * Accepte la virgule ou le point décimal, et un suffixe explicite (« 350 cm », « 3,5 m », « 3500 mm »).
 */
export function parseLength(input: string, unit: LengthUnit): number | null {
  const m = /^\s*(\d+(?:[.,]\d*)?|[.,]\d+)\s*(mm|cm|m)?\s*$/i.exec(input)
  if (!m) return null
  const value = Number(m[1]!.replace(',', '.'))
  if (!Number.isFinite(value)) return null
  const u = (m[2]?.toLowerCase() as 'mm' | 'cm' | 'm' | undefined) ?? unit
  const factor = u === 'mm' ? 1 : u === 'cm' ? 10 : 1000
  const mm = Math.round(value * factor)
  return mm > 0 ? mm : null
}

/** Millimètres affichés dans un champ, dans l'unité du réglage, sans symbole : 2500 → « 2,5 » (m) ou « 250 » (cm). */
export function lengthToInput(mm: number, unit: LengthUnit): string {
  const v = unit === 'm' ? mm / 1000 : mm / 10
  return String(Math.round(v * 1000) / 1000).replace('.', ',')
}

/** Surface en mm² → « 12,35 m² ». */
export function formatArea(mm2: number): string {
  return `${fr(2).format(mm2 / 1e6)} m²`
}
