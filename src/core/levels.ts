/**
 * Plusieurs niveaux (docs/DONNEES.md, « Niveaux ») : le plan du niveau principal est à la racine du projet,
 * les autres niveaux dans `levels`. Les opérations d'édition travaillent sur la vue d'un niveau, un `Project`
 * ordinaire dont la racine porte le plan de ce niveau ; `mergeLevel` remet le résultat à sa place.
 */
import { budgetCsv, cell, computeBudget, euros, num, qty, UNIT_LABELS, type Budget } from './costs'
import { nextId } from './ids'
import { MAIN_LEVEL_ID, NO_FINISHES, type Level, type Project } from './schema'
import type { Result } from './walls'

const fail = (reason: string): { ok: false; reason: string } => ({ ok: false, reason })

/** Épaisseur de plancher ajoutée sous un nouveau niveau, en plus de la hauteur des murs ; modifiable ensuite. */
export const FLOOR_THICKNESS = 200

export type LevelInfo = { id: string; name: string; elevation: number }

type Plan = Pick<Level, 'background' | 'nodes' | 'walls' | 'openings' | 'roomLabels' | 'items' | 'works' | 'fittings' | 'runs'>

const planOf = (p: Plan): Plan => ({
  background: p.background,
  nodes: p.nodes,
  walls: p.walls,
  openings: p.openings,
  roomLabels: p.roomLabels,
  items: p.items,
  works: p.works,
  fittings: p.fittings,
  runs: p.runs,
})

const emptyPlan = (): Plan => ({ background: null, nodes: [], walls: [], openings: [], roomLabels: [], items: [], works: [], fittings: [], runs: [] })

/** Tous les niveaux, du plus bas au plus haut. */
export function levelList(p: Project): LevelInfo[] {
  const all = [{ id: MAIN_LEVEL_ID, name: p.mainLevel.name, elevation: p.mainLevel.elevation }, ...p.levels.map((l) => ({ id: l.id, name: l.name, elevation: l.elevation }))]
  return all.sort((a, b) => a.elevation - b.elevation)
}

export function getLevel(p: Project, levelId: string): LevelInfo | undefined {
  return levelList(p).find((l) => l.id === levelId)
}

/** Le projet vu depuis un niveau : la racine porte le plan de ce niveau. Le niveau principal est le projet lui-même. */
export function levelView(p: Project, levelId: string): Project {
  if (levelId === MAIN_LEVEL_ID) return p
  const l = p.levels.find((x) => x.id === levelId)
  return l ? { ...p, ...planOf(l) } : p
}

/**
 * Remet à sa place la vue d'un niveau après une opération : le plan va dans son niveau ; le nom, les réglages
 * et les produits (communs à tous les niveaux) sont repris tels quels.
 */
export function mergeLevel(p: Project, levelId: string, view: Project): Project {
  const { products, items } = shareProducts(p, levelId, view)
  const v = { ...view, products, items }
  if (levelId === MAIN_LEVEL_ID) return { ...v, mainLevel: p.mainLevel, levels: p.levels }
  const root = levelView(p, MAIN_LEVEL_ID)
  return {
    ...root,
    name: v.name,
    updatedAt: v.updatedAt,
    settings: v.settings,
    products: v.products,
    levels: p.levels.map((l) => (l.id === levelId ? { ...l, ...planOf(v) } : l)),
  }
}

/**
 * Les fiches produits sont communes à tous les niveaux, mais une opération ne voit que les objets de son niveau.
 * Ici, avec tous les niveaux sous les yeux : une fiche retirée qui sert encore ailleurs est gardée ; une fiche dont
 * les dimensions ont changé et qui sert ailleurs reste telle quelle pour les autres niveaux, et les objets de ce
 * niveau passent sur une copie (changer les dimensions d'un objet ne change jamais les autres, docs/DONNEES.md).
 * Le nom, le prix, le lien, la couleur et le modèle restent communs, comme sur un seul niveau.
 */
function shareProducts(p: Project, levelId: string, view: Project): Pick<Project, 'products' | 'items'> {
  const elsewhere = new Set(
    levelViews(p)
      .filter(({ level }) => level.id !== levelId)
      .flatMap(({ view: other }) => other.items.map((i) => i.productId)),
  )
  if (elsewhere.size === 0) return { products: view.products, items: view.items }
  let products = view.products
  let items = view.items
  for (const old of p.products) {
    if (!elsewhere.has(old.id)) continue
    const now = products.find((x) => x.id === old.id)
    if (!now) {
      products = [...products, old]
    } else if (now.width !== old.width || now.depth !== old.depth || now.height !== old.height) {
      const copy = { ...now, id: nextId('p', products) }
      products = [...products.map((x) => (x.id === old.id ? { ...now, width: old.width, depth: old.depth, height: old.height } : x)), copy]
      items = items.map((i) => (i.productId === old.id ? { ...i, productId: copy.id } : i))
    }
  }
  return { products, items }
}

/** Chaque niveau avec sa vue, du plus bas au plus haut. */
export function levelViews(p: Project): { level: LevelInfo; view: Project }[] {
  return levelList(p).map((level) => ({ level, view: levelView(p, level.id) }))
}

/** Le niveau juste en dessous, s'il existe. */
export function levelBelow(p: Project, levelId: string): LevelInfo | undefined {
  const list = levelList(p)
  const i = list.findIndex((l) => l.id === levelId)
  return i > 0 ? list[i - 1] : undefined
}

/** Le niveau suivant au-dessus (`+1`) ou en dessous (`-1`). */
export function adjacentLevel(p: Project, levelId: string, step: 1 | -1): LevelInfo | undefined {
  const list = levelList(p)
  const i = list.findIndex((l) => l.id === levelId)
  return i < 0 ? undefined : list[i + step]
}

const levelNameTaken = (p: Project, name: string, except?: string) => levelList(p).some((l) => l.id !== except && l.name.trim().toLocaleLowerCase('fr-FR') === name.trim().toLocaleLowerCase('fr-FR'))

/** Ajoute un niveau vide au-dessus du plus haut : sol à la hauteur des murs plus un plancher. */
export function addLevel(p: Project): Result<{ levelId: string }> {
  const top = levelList(p).at(-1)!
  const id = nextId('niv', p.levels)
  let n = p.levels.length + 1
  while (levelNameTaken(p, `Étage ${n}`)) n++
  const level: Level = { id, name: `Étage ${n}`, elevation: top.elevation + p.settings.wallHeight + FLOOR_THICKNESS, ...emptyPlan() }
  return { ok: true, project: { ...p, levels: [...p.levels, level] }, value: { levelId: id } }
}

export type LevelPatch = { name?: string; elevation?: number }

export function updateLevel(p: Project, levelId: string, patch: LevelPatch): Result<null> {
  const current = getLevel(p, levelId)
  if (!current) return fail('Niveau introuvable.')
  const name = patch.name === undefined ? current.name : patch.name.trim()
  const elevation = patch.elevation ?? current.elevation
  if (!name) return fail('Donne un nom au niveau.')
  if (levelNameTaken(p, name, levelId)) return fail(`Un autre niveau s’appelle déjà « ${name} ».`)
  if (!Number.isInteger(elevation)) return fail('Hauteur invalide.')
  if (levelList(p).some((l) => l.id !== levelId && l.elevation === elevation)) return fail('Un autre niveau est déjà à cette hauteur.')
  if (levelId === MAIN_LEVEL_ID) return { ok: true, project: { ...p, mainLevel: { name, elevation } }, value: null }
  return { ok: true, project: { ...p, levels: p.levels.map((l) => (l.id === levelId ? { ...l, name, elevation } : l)) }, value: null }
}

/** Un niveau est vide s'il n'a ni mur, ni pièce nommée, ni meuble, ni point, ni tracé, ni travaux, ni image de fond. */
export function isLevelEmpty(p: Project, levelId: string): boolean {
  const v = levelView(p, levelId)
  return !v.background && v.nodes.length + v.walls.length + v.roomLabels.length + v.items.length + v.works.length + v.fittings.length + v.runs.length === 0
}

/** Supprime un niveau et tout son contenu (annulable). Le niveau principal ne se supprime pas. */
export function removeLevel(p: Project, levelId: string): Result<null> {
  if (levelId === MAIN_LEVEL_ID) return fail('Le niveau principal ne peut pas être supprimé.')
  if (!p.levels.some((l) => l.id === levelId)) return fail('Niveau introuvable.')
  return { ok: true, project: { ...p, levels: p.levels.filter((l) => l.id !== levelId) }, value: null }
}

/**
 * Reprend les murs de l'état existant d'un autre niveau comme point de départ d'un niveau sans murs : mêmes nœuds,
 * tous « existants » ; ni ouvertures, ni pièces, ni meubles, ni travaux.
 */
export function copyWallsFrom(p: Project, levelId: string, fromId: string): Result<{ walls: number }> {
  if (!getLevel(p, levelId) || !getLevel(p, fromId)) return fail('Niveau introuvable.')
  const target = levelView(p, levelId)
  if (target.walls.length > 0) return fail('Ce niveau a déjà des murs.')
  const from = levelView(p, fromId)
  const walls = from.walls.filter((w) => w.status !== 'new').map((w) => ({ ...w, status: 'existing' as const, finishes: NO_FINISHES }))
  if (walls.length === 0) return fail('Le niveau du dessous n’a aucun mur.')
  const used = new Set(walls.flatMap((w) => [w.a, w.b]))
  const view: Project = { ...target, nodes: from.nodes.filter((n) => used.has(n.id)), walls }
  return { ok: true, project: mergeLevel(p, levelId, view), value: { walls: walls.length } }
}

// ——— Budget du logement entier ———

export type ProjectBudget = {
  levels: { level: LevelInfo; budget: Budget }[]
  furniture: number
  works: number
  total: number
  missingCount: number
}

/** Budget de chaque niveau et du logement : les produits sont communs, les objets et les travaux propres à chaque niveau. */
export function computeProjectBudget(p: Project): ProjectBudget {
  const levels = levelViews(p).map(({ level, view }) => ({ level, budget: computeBudget(view) }))
  const sum = (f: (b: Budget) => number) => levels.reduce((s, l) => s + f(l.budget), 0)
  return { levels, furniture: sum((b) => b.furniture), works: sum((b) => b.works), total: sum((b) => b.total), missingCount: sum((b) => b.missingCount) }
}

/**
 * Budget CSV d'un projet à plusieurs niveaux : une colonne « Niveau » en tête, un sous-total par niveau,
 * puis le total du logement. Un projet à un seul niveau garde le format de `budgetCsv`.
 */
export function projectBudgetCsv(p: Project, b: ProjectBudget = computeProjectBudget(p)): string {
  if (b.levels.length === 1) return budgetCsv(p, b.levels[0]!.budget)
  const rows: string[][] = [['Niveau', 'Catégorie', 'Libellé', 'Quantité', 'Unité', 'Prix unitaire (€)', 'Montant (€)', 'Remarque']]
  const missing = (amount: number | null) => (amount === null ? 'Prix à renseigner' : '')
  for (const { level, budget } of b.levels) {
    for (const l of budget.lines) {
      if (l.kind === 'furniture') rows.push([level.name, 'Mobilier et équipement', l.label, qty(l.quantity), 'unité', euros(l.unitPrice), euros(l.amount), missing(l.amount)])
    }
    for (const l of budget.lines) {
      if (l.kind === 'work') rows.push([level.name, 'Travaux', l.work.label, qty(l.work.quantity), UNIT_LABELS[l.work.unit], euros(l.work.unitPrice), euros(l.amount), missing(l.amount)])
      if (l.kind === 'fitting') rows.push([level.name, 'Travaux', l.label, qty(l.quantity), 'unité', euros(l.unitPrice), euros(l.amount), missing(l.amount)])
      if (l.kind === 'run') rows.push([level.name, 'Travaux', l.label, qty(l.quantity), 'm', euros(l.unitPrice), euros(l.amount), missing(l.amount)])
      if (l.kind === 'finish') rows.push([level.name, 'Travaux', l.label, num(l.quantity, 2), 'm²', euros(l.unitPrice), euros(l.amount), missing(l.amount)])
    }
  }
  rows.push([])
  for (const { level, budget } of b.levels) rows.push([level.name, 'Sous-total', '', '', '', '', euros(budget.total), budget.missingCount > 0 ? `${budget.missingCount} prix à renseigner` : ''])
  rows.push(['', 'Sous-total', 'Mobilier et équipement', '', '', '', euros(b.furniture), ''])
  rows.push(['', 'Sous-total', 'Travaux', '', '', '', euros(b.works), ''])
  const note = b.missingCount > 0 ? `Total provisoire : ${b.missingCount} prix à renseigner` : ''
  rows.push(['', 'Total', p.name, '', '', '', euros(b.total), note])
  return '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n'
}
