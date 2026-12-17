/**
 * Comparaison de variantes chiffrées (docs/ETAPES.md, étape 9) : chaque variante est un projet, vu dans son état
 * « Projet ». Calcul pur, dérivé des projets : rien n'est stocké.
 */
import { num, UNIT_LABELS } from './costs'
import { computeProjectBudget, levelViews } from './levels'
import { computeRooms } from './rooms'
import type { Project } from './schema'

export type VariantColumn = {
  id: string
  name: string
  rooms: { name: string; area: number }[]
  /** Surface intérieure totale, en mm². */
  totalArea: number
  demolishedWalls: number
  newWalls: number
  furniture: number
  works: number
  total: number
  missingCount: number
}

/** Une case : ligne absente de la variante, prix inconnu, ou montant (centimes). */
export type CompareCell = { state: 'absent' } | { state: 'missing'; quantity: string } | { state: 'ok'; quantity: string; amount: number }

export type CompareRow = { key: string; kind: 'furniture' | 'work'; label: string; cells: CompareCell[] }

export type Comparison = {
  columns: VariantColumn[]
  rows: CompareRow[]
  /** Écart de chaque total avec la première variante (centimes) ; `provisional` si un des deux totaux l'est. */
  deltas: { amount: number; provisional: boolean }[]
  /** Variantes au total le plus bas ; vide si un total est provisoire (la comparaison ne serait pas fiable) ou si tous sont égaux. */
  cheapest: string[]
}

const norm = (s: string) => s.trim().toLocaleLowerCase('fr-FR')
const qty = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace('.', ',').replace(/,?0+$/, ''))

export function compareProjects(projects: Project[]): Comparison {
  const columns: VariantColumn[] = []
  const rows = new Map<string, CompareRow>()
  projects.forEach((p, i) => {
    // Tous les niveaux comptent ; avec plusieurs niveaux, chaque pièce porte le nom de son niveau.
    const views = levelViews(p)
    const multi = views.length > 1
    const rooms = views.flatMap(({ level, view }) =>
      computeRooms(view, 'project').map((r) => ({ name: `${multi ? `${level.name} · ` : ''}${r.label?.name || 'Pièce sans nom'}`, area: r.area })),
    )
    const walls = views.flatMap(({ view }) => view.walls)
    const b = computeProjectBudget(p)
    columns.push({
      id: p.id,
      name: p.name,
      rooms,
      totalArea: rooms.reduce((s, r) => s + r.area, 0),
      demolishedWalls: walls.filter((w) => w.status === 'demolished').length,
      newWalls: walls.filter((w) => w.status === 'new').length,
      furniture: b.furniture,
      works: b.works,
      total: b.total,
      missingCount: b.missingCount,
    })
    for (const l of b.levels.flatMap((x) => x.budget.lines)) {
      // Les points électriques et d'eau et les tracés sont des travaux.
      const kind = l.kind === 'furniture' ? 'furniture' : 'work'
      const label = l.kind === 'work' ? l.work.label : l.label
      const key = `${kind}:${norm(label)}`
      let row = rows.get(key)
      if (!row) {
        row = { key, kind, label, cells: projects.map((): CompareCell => ({ state: 'absent' })) }
        rows.set(key, row)
      }
      const quantity = l.kind === 'work' ? `${qty(l.work.quantity)} ${UNIT_LABELS[l.work.unit]}` : l.kind === 'run' ? `${qty(l.quantity)} m` : l.kind === 'finish' ? `${num(l.quantity, 2)} m²` : qty(l.quantity)
      const prev = row.cells[i]!
      // Deux lignes du même nom dans une variante : additionnées ; un prix inconnu rend la case inconnue.
      if (l.amount === null || prev.state === 'missing') row.cells[i] = { state: 'missing', quantity }
      else row.cells[i] = { state: 'ok', quantity: prev.state === 'ok' ? `${prev.quantity} + ${quantity}` : quantity, amount: (prev.state === 'ok' ? prev.amount : 0) + l.amount }
    }
  })
  const sorted = [...rows.values()].sort((a, b) => (a.kind === b.kind ? a.label.localeCompare(b.label, 'fr') : a.kind === 'furniture' ? -1 : 1))
  const first = columns[0]
  const deltas = columns.map((c) => ({ amount: first ? c.total - first.total : 0, provisional: c.missingCount > 0 || (first?.missingCount ?? 0) > 0 }))
  const complete = columns.length > 0 && columns.every((c) => c.missingCount === 0)
  const min = Math.min(...columns.map((c) => c.total))
  const allEqual = columns.every((c) => c.total === min)
  const cheapest = complete && columns.length > 1 && !allEqual ? columns.filter((c) => c.total === min).map((c) => c.id) : []
  return { columns, rows: sorted, deltas, cheapest }
}
