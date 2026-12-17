/**
 * Casser, restaurer, chiffrer (docs/DONNEES.md, « Coûts » et « Démolition »).
 * Argent en centimes entiers. Un prix inconnu vaut `null`, jamais 0 (CLAUDE.md, règle 5).
 */
import { finishLines, type FinishLine } from './finishes'
import { fittingLines, type FittingLine } from './fittings'
import { nextId } from './ids'
import { runLines, type RunLine } from './runs'
import type { Project, Work } from './schema'
import { getWall, type Result } from './walls'

const fail = (reason: string): { ok: false; reason: string } => ({ ok: false, reason })

/** Le projet diffère-t-il de l'existant (un mur cassé ou ajouté) ? La vue Existant passe alors en lecture seule. */
export function hasWallChanges(p: Project): boolean {
  return p.walls.some((w) => w.status !== 'existing')
}

/** Faut-il l'avertissement « mur peut-être porteur » avant de casser ce mur ? */
export function needsBearingWarning(p: Project, wallId: string): boolean {
  const w = getWall(p, wallId)
  return !!w && w.structure !== 'non-bearing'
}

/**
 * Casse un mur, en une seule action annulable : statut `demolished` et une ligne de travaux forfaitaire liée au mur.
 * Prix : `settings.demolitionPrice`, ou `null` si le mur est porteur.
 */
export function demolishWall(p: Project, wallId: string): Result<{ workId: string }> {
  const w = getWall(p, wallId)
  if (!w) return fail('Mur introuvable.')
  if (w.status === 'demolished') return fail('Ce mur est déjà cassé.')
  if (w.status === 'new') return fail('Ce mur a été ajouté dans le projet : pour le retirer, supprime-le plutôt que de le casser.')
  const work: Work = {
    id: nextId('t', p.works),
    label: `Démolition du mur ${w.id}`,
    unit: 'fixed',
    quantity: 1,
    unitPrice: w.structure === 'bearing' ? null : p.settings.demolitionPrice,
    wallId: w.id,
  }
  return {
    ok: true,
    project: {
      ...p,
      walls: p.walls.map((x) => (x.id === wallId ? { ...x, status: 'demolished' } : x)),
      works: [...p.works.filter((t) => t.wallId !== wallId), work],
    },
    value: { workId: work.id },
  }
}

/** Annule la démolition : le mur redevient existant et sa ligne de travaux disparaît. */
export function restoreWall(p: Project, wallId: string): Result<null> {
  const w = getWall(p, wallId)
  if (!w) return fail('Mur introuvable.')
  if (w.status !== 'demolished') return fail('Ce mur n’est pas cassé.')
  return {
    ok: true,
    project: {
      ...p,
      walls: p.walls.map((x) => (x.id === wallId ? { ...x, status: 'existing' } : x)),
      works: p.works.filter((t) => t.wallId !== wallId),
    },
    value: null,
  }
}

// ——— Lignes de travaux libres ———

export function addWork(p: Project): Result<{ workId: string }> {
  const work: Work = { id: nextId('t', p.works), label: 'Travaux', unit: 'fixed', quantity: 1, unitPrice: null, wallId: null }
  return { ok: true, project: { ...p, works: [...p.works, work] }, value: { workId: work.id } }
}

export type WorkPatch = Partial<Pick<Work, 'label' | 'unit' | 'quantity' | 'unitPrice'>>

export function updateWork(p: Project, workId: string, patch: WorkPatch): Result<null> {
  const t = p.works.find((x) => x.id === workId)
  if (!t) return fail('Ligne introuvable.')
  const next = { ...t, ...patch }
  if (!next.label.trim()) return fail('Le libellé ne peut pas être vide.')
  if (!(Number.isFinite(next.quantity) && next.quantity >= 0)) return fail('Quantité invalide.')
  if (next.unitPrice !== null && !(Number.isInteger(next.unitPrice) && next.unitPrice >= 0)) return fail('Prix invalide.')
  // La démolition d'un mur reste un forfait d'une unité : une seule ligne par mur.
  if (t.wallId && (next.unit !== 'fixed' || next.quantity !== 1)) return fail('La démolition d’un mur est un forfait.')
  return { ok: true, project: { ...p, works: p.works.map((x) => (x.id === workId ? next : x)) }, value: null }
}

export function deleteWork(p: Project, workId: string): Result<null> {
  const t = p.works.find((x) => x.id === workId)
  if (!t) return fail('Ligne introuvable.')
  if (t.wallId) return fail('Cette ligne suit la démolition du mur : restaure le mur pour la retirer.')
  return { ok: true, project: { ...p, works: p.works.filter((x) => x.id !== workId) }, value: null }
}

// ——— Budget ———

export type FurnitureLine = {
  kind: 'furniture'
  productId: string
  label: string
  /** Objets posés et non possédés. */
  quantity: number
  unitPrice: number | null
  amount: number | null
}

export type WorkLine = { kind: 'work'; work: Work; amount: number | null }

export type BudgetLine = FurnitureLine | WorkLine | FittingLine | RunLine | FinishLine

export type Budget = {
  furniture: number
  works: number
  total: number
  /** Lignes dont le prix est à renseigner : le total est alors provisoire. */
  missingCount: number
  lines: BudgetLine[]
}

/**
 * Mobilier : une ligne par produit, pour ses objets non possédés. Travaux : une ligne par `Work`,
 * arrondie au centime. Un prix `null` n'entre pas dans la somme et compte comme prix à renseigner.
 */
export function computeBudget(p: Project): Budget {
  const lines: BudgetLine[] = []
  for (const product of p.products) {
    const quantity = p.items.filter((i) => i.productId === product.id && !i.owned).length
    if (quantity === 0) continue
    lines.push({
      kind: 'furniture',
      productId: product.id,
      label: product.name,
      quantity,
      unitPrice: product.price,
      amount: product.price === null ? null : product.price * quantity,
    })
  }
  for (const work of p.works) {
    lines.push({ kind: 'work', work, amount: work.unitPrice === null ? null : Math.round(work.quantity * work.unitPrice) })
  }
  // Points électriques et d'eau à créer ou à déposer : des travaux.
  lines.push(...fittingLines(p))
  // Tracés (gaines, tuyaux) à créer ou à déposer : des travaux, au mètre.
  lines.push(...runLines(p))
  // Revêtements à poser (sols, faces de murs) : des travaux, au m².
  lines.push(...finishLines(p))
  let furniture = 0
  let works = 0
  let missingCount = 0
  for (const l of lines) {
    if (l.amount === null) missingCount++
    else if (l.kind === 'furniture') furniture += l.amount
    else works += l.amount
  }
  return { furniture, works, total: furniture + works, missingCount, lines }
}

// ——— Export CSV ———

export const UNIT_LABELS: Record<Work['unit'], string> = { fixed: 'forfait', m2: 'm²', m: 'm', unit: 'unité' }

/** Nombre pour Excel en français : virgule décimale, sans séparateur de milliers. */
export const num = (v: number, digits: number) => v.toFixed(digits).replace('.', ',')
export const euros = (cents: number | null) => (cents === null ? '' : num(cents / 100, 2))
export const qty = (v: number) => (Number.isInteger(v) ? String(v) : num(v, 2).replace(/,?0+$/, ''))

export function cell(v: string): string {
  return /[";\r\n]/.test(v) || v !== v.trim() ? `"${v.replace(/"/g, '""')}"` : v
}

/**
 * Budget au format CSV lisible par Excel en français : UTF-8 avec BOM (accents),
 * point-virgule comme séparateur, virgule décimale, fins de ligne CRLF.
 */
export function budgetCsv(p: Project, b: Budget = computeBudget(p)): string {
  const rows: string[][] = [['Catégorie', 'Libellé', 'Quantité', 'Unité', 'Prix unitaire (€)', 'Montant (€)', 'Remarque']]
  const missing = (amount: number | null) => (amount === null ? 'Prix à renseigner' : '')
  for (const l of b.lines) {
    if (l.kind === 'furniture') rows.push(['Mobilier et équipement', l.label, qty(l.quantity), 'unité', euros(l.unitPrice), euros(l.amount), missing(l.amount)])
  }
  for (const l of b.lines) {
    if (l.kind === 'work') rows.push(['Travaux', l.work.label, qty(l.work.quantity), UNIT_LABELS[l.work.unit], euros(l.work.unitPrice), euros(l.amount), missing(l.amount)])
    if (l.kind === 'fitting') rows.push(['Travaux', l.label, qty(l.quantity), 'unité', euros(l.unitPrice), euros(l.amount), missing(l.amount)])
    if (l.kind === 'run') rows.push(['Travaux', l.label, qty(l.quantity), 'm', euros(l.unitPrice), euros(l.amount), missing(l.amount)])
    if (l.kind === 'finish') rows.push(['Travaux', l.label, num(l.quantity, 2), 'm²', euros(l.unitPrice), euros(l.amount), missing(l.amount)])
  }
  rows.push([])
  rows.push(['Sous-total', 'Mobilier et équipement', '', '', '', euros(b.furniture), ''])
  rows.push(['Sous-total', 'Travaux', '', '', '', euros(b.works), ''])
  const note = b.missingCount > 0 ? `Total provisoire : ${b.missingCount} prix à renseigner` : ''
  rows.push(['Total', p.name, '', '', '', euros(b.total), note])
  return '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n'
}
