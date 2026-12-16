/**
 * Portes, fenêtres et passages. Une ouverture est repérée par sa distance au nœud `a` de son mur :
 * elle suit le mur quand il bouge, et elle n'en dépasse jamais.
 */
import { dot, normalize, sub, type Vec } from './geometry'
import { nextId } from './ids'
import type { Opening, Project } from './schema'
import { getWall, openingRange, wallEnds, type Result } from './walls'

export type OpeningKind = Opening['kind']

export const OPENING_DEFAULTS: Record<OpeningKind, Pick<Opening, 'width' | 'height' | 'sill'>> = {
  door: { width: 830, height: 2040, sill: 0 },
  window: { width: 1200, height: 1250, sill: 900 },
  passage: { width: 900, height: 2040, sill: 0 },
}

const fail = (reason: string): { ok: false; reason: string } => ({ ok: false, reason })

/** Les ouvertures d'un mur ne se chevauchent pas. */
function overlaps(p: Project, wallId: string, offset: number, width: number, ignoreId?: string): boolean {
  return p.openings.some((o) => o.wallId === wallId && o.id !== ignoreId && offset < o.offset + o.width && o.offset < offset + width)
}

/** Distance, le long du mur, du nœud `a` à la projection du point. */
export function offsetAlongWall(p: Project, wallId: string, pt: Vec): number {
  const w = getWall(p, wallId)!
  const [a, b] = wallEnds(p, w)
  return dot(sub(pt, a), normalize(sub(b, a)))
}

/** Côté du mur où se trouve le point : 1 à gauche de a → b, -1 à droite. */
export function sideOfWall(p: Project, wallId: string, pt: Vec): 1 | -1 {
  const w = getWall(p, wallId)!
  const [a, b] = wallEnds(p, w)
  const d = sub(b, a)
  return d.x * (pt.y - a.y) - d.y * (pt.x - a.x) >= 0 ? 1 : -1
}

/** Pose une ouverture centrée au plus près de `center` (distance depuis a), en la gardant dans le mur. */
export function addOpening(
  p: Project,
  wallId: string,
  kind: OpeningKind,
  center: number,
  side: 1 | -1 = 1,
): Result<{ openingId: string }> {
  const w = getWall(p, wallId)
  if (!w) return fail('Mur introuvable.')
  if (w.status === 'demolished') return fail('On ne pose rien sur un mur démoli.')
  const def = OPENING_DEFAULTS[kind]
  const r = openingRange(p, w)
  if (def.width > r.end - r.start) return fail('Ce mur est trop court pour cette ouverture.')
  const offset = Math.round(Math.min(Math.max(center - def.width / 2, r.start), r.end - def.width))
  if (overlaps(p, wallId, offset, def.width)) return fail('Une autre ouverture occupe déjà cet endroit.')
  const opening: Opening = { id: nextId('o', p.openings), wallId, kind, offset, ...def, hinge: 'start', side }
  return { ok: true, project: { ...p, openings: [...p.openings, opening] }, value: { openingId: opening.id } }
}

/**
 * Perce une ouverture de largeur donnée, centrée au plus près de `center` (lecture d'une image) ;
 * hauteur et allège par défaut selon le type. Refusée si elle ne tient pas ou chevauche une voisine.
 */
export function insertOpening(
  p: Project,
  wallId: string,
  kind: OpeningKind,
  center: number,
  width: number,
  hinge: Opening['hinge'] = 'start',
  side: 1 | -1 = 1,
): Result<{ openingId: string }> {
  const w = getWall(p, wallId)
  if (!w) return fail('Mur introuvable.')
  if (w.status === 'demolished') return fail('On ne pose rien sur un mur démoli.')
  if (!Number.isInteger(width) || width < 1) return fail('Largeur invalide.')
  const def = OPENING_DEFAULTS[kind]
  if (def.sill + def.height > w.height) return fail('L’ouverture dépasserait la hauteur du mur.')
  const r = openingRange(p, w)
  if (width > r.end - r.start) return fail('Ce mur est trop court pour cette ouverture.')
  const offset = Math.round(Math.min(Math.max(center - width / 2, r.start), r.end - width))
  if (overlaps(p, wallId, offset, width)) return fail('Une autre ouverture occupe déjà cet endroit.')
  const opening: Opening = { id: nextId('o', p.openings), wallId, kind, offset, width, height: def.height, sill: def.sill, hinge, side }
  return { ok: true, project: { ...p, openings: [...p.openings, opening] }, value: { openingId: opening.id } }
}

/** Fait glisser une ouverture le long de son mur, sans sortir du mur ni chevaucher une voisine. */
export function moveOpening(p: Project, openingId: string, offset: number): Result<null> {
  const o = p.openings.find((x) => x.id === openingId)
  if (!o) return fail('Ouverture introuvable.')
  const r = openingRange(p, getWall(p, o.wallId)!)
  const clamped = Math.round(Math.min(Math.max(offset, r.start), r.end - o.width))
  if (overlaps(p, o.wallId, clamped, o.width, o.id)) return fail('Une autre ouverture occupe déjà cet endroit.')
  return { ok: true, project: { ...p, openings: p.openings.map((x) => (x.id === o.id ? { ...x, offset: clamped } : x)) }, value: null }
}

export type OpeningPatch = Partial<Pick<Opening, 'kind' | 'width' | 'height' | 'sill' | 'hinge' | 'side' | 'offset'>>

export function updateOpening(p: Project, openingId: string, patch: OpeningPatch): Result<null> {
  const o = p.openings.find((x) => x.id === openingId)
  if (!o) return fail('Ouverture introuvable.')
  const next: Opening = { ...o, ...patch }
  const w = getWall(p, o.wallId)!
  const r = openingRange(p, w)
  for (const k of ['width', 'height', 'offset', 'sill'] as const) {
    if (!Number.isInteger(next[k]) || next[k] < (k === 'width' || k === 'height' ? 1 : 0)) return fail('Valeur invalide.')
  }
  if (next.width > r.end - r.start) return fail('L’ouverture serait plus large que le mur.')
  // Une ouverture élargie reste dans le mur : on la décale vers l'intérieur si besoin.
  next.offset = Math.max(Math.min(next.offset, r.end - next.width), r.start)
  if (next.sill + next.height > w.height) return fail('L’ouverture dépasserait la hauteur du mur.')
  if (overlaps(p, o.wallId, next.offset, next.width, o.id)) return fail('Une autre ouverture occupe déjà cet endroit.')
  return { ok: true, project: { ...p, openings: p.openings.map((x) => (x.id === o.id ? next : x)) }, value: null }
}

export function deleteOpening(p: Project, openingId: string): Result<null> {
  if (!p.openings.some((o) => o.id === openingId)) return fail('Ouverture introuvable.')
  return { ok: true, project: { ...p, openings: p.openings.filter((o) => o.id !== openingId) }, value: null }
}

export { fitOpeningsToWall } from './walls'
