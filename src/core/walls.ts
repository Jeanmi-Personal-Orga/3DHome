/**
 * Graphe de murs (docs/DONNEES.md, « Graphe de murs »).
 * Toutes les fonctions sont pures : elles renvoient un nouveau projet ou une raison de refus.
 */
import { dist, projectOnSegment, roundVec, segmentIntersection, sub, add, scale, normalize, type Vec } from './geometry'
import { nextId } from './ids'
import type { Node, Opening, Project, Wall, WallStatus, WallStructure } from './schema'

/** Deux points à moins de cette distance (mm) sont le même nœud. */
export const NODE_TOLERANCE = 1

export type Result<T = Project> = { ok: true; project: Project; value: T } | { ok: false; reason: string }
const ok = <T>(project: Project, value: T): Result<T> => ({ ok: true, project, value })
const fail = (reason: string): { ok: false; reason: string } => ({ ok: false, reason })

export function getNode(p: Project, id: string): Node {
  const n = p.nodes.find((x) => x.id === id)
  if (!n) throw new Error(`Nœud inconnu : ${id}`)
  return n
}

export function getWall(p: Project, id: string): Wall | undefined {
  return p.walls.find((w) => w.id === id)
}

export function wallEnds(p: Project, w: Wall): [Node, Node] {
  return [getNode(p, w.a), getNode(p, w.b)]
}

export function wallLength(p: Project, w: Wall): number {
  const [a, b] = wallEnds(p, w)
  return dist(a, b)
}

/** Murs pris en compte pour le dessin : un mur démoli n'est plus coupé ni accroché. */
const isActive = (w: Wall) => w.status !== 'demolished'

export function findNodeAt(p: Project, pt: Vec, tol = NODE_TOLERANCE): Node | undefined {
  let best: Node | undefined
  let bestD = tol
  for (const n of p.nodes) {
    const d = dist(n, pt)
    if (d < bestD) {
      best = n
      bestD = d
    }
  }
  return best
}

export function wallBetween(p: Project, n1: string, n2: string): Wall | undefined {
  return p.walls.find((w) => (w.a === n1 && w.b === n2) || (w.a === n2 && w.b === n1))
}

export function wallsAtNode(p: Project, nodeId: string): Wall[] {
  return p.walls.filter((w) => w.a === nodeId || w.b === nodeId)
}

function addNode(p: Project, pt: Vec): { project: Project; node: Node } {
  const node: Node = { id: nextId('n', p.nodes), ...roundVec(pt) }
  return { project: { ...p, nodes: [...p.nodes, node] }, node }
}

/**
 * Coupe un mur en deux au point donné (projeté sur son axe).
 * Le premier morceau garde l'identifiant ; le second reçoit un nouvel identifiant.
 * Épaisseur, hauteur, statut, structure et couleur sont conservés ; les ouvertures vont sur le bon morceau.
 */
export function splitWall(p: Project, wallId: string, at: Vec): Result<{ nodeId: string; newWallId: string }> {
  const w = getWall(p, wallId)
  if (!w) return fail('Mur introuvable.')
  if (w.status === 'demolished') return fail('Ce mur est démoli : restaure-le avant de le couper.')
  const [a, b] = wallEnds(p, w)
  const proj = projectOnSegment(at, a, b)
  const cut = roundVec(proj.point)
  if (dist(cut, a) < NODE_TOLERANCE || dist(cut, b) < NODE_TOLERANCE)
    return fail('Le point de coupe doit être à l’intérieur du mur.')
  const l1 = dist(a, cut)
  const openings = p.openings.filter((o) => o.wallId === wallId)
  if (openings.some((o) => o.offset < l1 && o.offset + o.width > l1))
    return fail('On ne peut pas couper un mur au milieu d’une porte ou d’une fenêtre.')

  const { project: withNode, node } = addNode(p, cut)
  const newWall: Wall = { ...w, id: nextId('w', p.walls), a: node.id }
  const walls: Wall[] = []
  for (const x of withNode.walls) {
    if (x.id === wallId) walls.push({ ...x, b: node.id }, newWall)
    else walls.push(x)
  }
  const moved = withNode.openings.map((o) =>
    o.wallId === wallId && o.offset + o.width > l1
      ? { ...o, wallId: newWall.id, offset: Math.max(0, Math.round(o.offset - l1)) }
      : o,
  )
  return ok({ ...withNode, walls, openings: moved }, { nodeId: node.id, newWallId: newWall.id })
}

/**
 * Renvoie le nœud situé à `pt`, en coupant au besoin le mur actif qui passe par là.
 * `null` si le point n'est ni sur un nœud ni sur un mur.
 */
function nodeOnGraph(p: Project, pt: Vec): Result<string | null> {
  const existing = findNodeAt(p, pt)
  if (existing) return ok(p, existing.id)
  for (const w of p.walls) {
    if (!isActive(w)) continue
    const [a, b] = wallEnds(p, w)
    const pr = projectOnSegment(pt, a, b)
    if (pr.distance < NODE_TOLERANCE && pr.t > 0 && pr.t < 1) {
      const r = splitWall(p, w.id, pt)
      if (!r.ok) return r
      return ok(r.project, r.value.nodeId)
    }
  }
  return ok(p, null)
}

export type WallProps = {
  thickness: number
  height: number
  status: WallStatus
  structure: WallStructure
}

/**
 * Ajoute un mur de `start` à `end`.
 * Chaque contact ou croisement avec un mur actif devient un nœud commun, et les deux murs y sont coupés.
 * Le nouveau mur peut donc donner plusieurs morceaux. Refuse un mur de longueur nulle ou déjà présent.
 */
export function addWall(p: Project, start: Vec, end: Vec, props: WallProps): Result<{ wallIds: string[]; startNodeId: string; endNodeId: string }> {
  const s = roundVec(start)
  const e = roundVec(end)
  if (dist(s, e) < NODE_TOLERANCE) return fail('Un mur ne peut pas avoir une longueur nulle.')

  // 1. Points où le nouveau mur touche le graphe : ses extrémités et ses croisements avec les murs actifs.
  const touch: Vec[] = [s, e]
  for (const w of p.walls) {
    if (!isActive(w)) continue
    const [a, b] = wallEnds(p, w)
    const x = segmentIntersection(s, e, a, b)
    if (x) touch.push(x.point)
  }

  // 2. Transformer chaque point de contact en nœud (en coupant le mur concerné).
  let proj = p
  for (const pt of touch) {
    const r = nodeOnGraph(proj, pt)
    if (!r.ok) return r
    proj = r.project
  }
  let startNode = findNodeAt(proj, s)
  if (!startNode) ({ project: proj, node: startNode } = addNode(proj, s))
  let endNode = findNodeAt(proj, e)
  if (!endNode) ({ project: proj, node: endNode } = addNode(proj, e))

  // 3. Tous les nœuds posés sur le segment, dans l'ordre, deviennent des jonctions.
  const sId = startNode.id
  const eId = endNode.id
  const onSegment = proj.nodes
    .map((n) => {
      if (n.id === sId) return { n, t: -1 }
      if (n.id === eId) return { n, t: 2 }
      const pr = projectOnSegment(n, s, e)
      return { n, t: pr.distance < NODE_TOLERANCE && pr.t > 0 && pr.t < 1 ? pr.t : NaN }
    })
    .filter(({ t }) => !Number.isNaN(t))
    .sort((u, v) => u.t - v.t)
    .map(({ n }) => n)

  const created: string[] = []
  for (let i = 0; i + 1 < onSegment.length; i++) {
    const a = onSegment[i]!
    const b = onSegment[i + 1]!
    if (a.id === b.id || wallBetween(proj, a.id, b.id)) continue
    const wall: Wall = { id: nextId('w', proj.walls), a: a.id, b: b.id, color: null, ...props }
    proj = { ...proj, walls: [...proj.walls, wall] }
    created.push(wall.id)
  }
  if (created.length === 0) return fail('Ce mur existe déjà.')
  return ok(proj, { wallIds: created, startNodeId: startNode.id, endNodeId: endNode.id })
}

/** Supprime un mur dessiné par erreur, ses ouvertures et les nœuds devenus isolés. Ce n'est pas une démolition. */
export function deleteWall(p: Project, wallId: string): Result<null> {
  if (!getWall(p, wallId)) return fail('Mur introuvable.')
  const walls = p.walls.filter((w) => w.id !== wallId)
  const used = new Set(walls.flatMap((w) => [w.a, w.b]))
  return ok(
    {
      ...p,
      walls,
      nodes: p.nodes.filter((n) => used.has(n.id)),
      openings: p.openings.filter((o) => o.wallId !== wallId),
      works: p.works.filter((t) => t.wallId !== wallId),
    },
    null,
  )
}

/**
 * Après un changement de longueur d'un mur : les ouvertures qui dépassent glissent vers a,
 * en se poussant l'une l'autre. `null` si elles ne tiennent plus.
 */
export function fitOpeningsToWall(openings: Opening[], wallId: string, length: number): Opening[] | null {
  const on = openings.filter((o) => o.wallId === wallId).sort((u, v) => v.offset - u.offset)
  const moved = new Map<string, Opening>()
  let limit = Math.floor(length)
  for (const o of on) {
    const offset = Math.min(o.offset, limit - o.width)
    if (offset < 0) return null
    moved.set(o.id, offset === o.offset ? o : { ...o, offset })
    limit = offset
  }
  return openings.map((o) => moved.get(o.id) ?? o)
}

/**
 * Déplace un nœud ; les murs reliés suivent, avec leurs ouvertures (repérées depuis le nœud a).
 * Une ouverture qui dépasserait glisse pour rester dans le mur ; refus si le mur devient trop court.
 */
export function moveNode(p: Project, nodeId: string, to: Vec): Result<null> {
  const pos = roundVec(to)
  if (p.nodes.some((n) => n.id !== nodeId && dist(n, pos) < NODE_TOLERANCE))
    return fail('Ce point est déjà occupé par un autre nœud. Pour relier deux murs, trace un mur jusqu’à ce point.')
  const nodes = p.nodes.map((n) => (n.id === nodeId ? { ...n, ...pos } : n))
  let next = { ...p, nodes }
  for (const w of wallsAtNode(next, nodeId)) {
    const l = wallLength(next, w)
    if (l < NODE_TOLERANCE) return fail('Un mur ne peut pas avoir une longueur nulle.')
    const openings = fitOpeningsToWall(next.openings, w.id, l)
    if (!openings) return fail('Le mur deviendrait plus court que ses portes et fenêtres.')
    next = { ...next, openings }
  }
  return ok(next, null)
}

/** Change la longueur d'un mur en déplaçant son nœud `b` dans l'axe (docs/INTERFACE.md). */
export function setWallLength(p: Project, wallId: string, length: number): Result<null> {
  const w = getWall(p, wallId)
  if (!w) return fail('Mur introuvable.')
  if (!(length >= NODE_TOLERANCE)) return fail('Un mur ne peut pas avoir une longueur nulle.')
  const [a, b] = wallEnds(p, w)
  const dir = normalize(sub(b, a))
  return moveNode(p, w.b, add(a, scale(dir, length)))
}

export function updateWall(p: Project, wallId: string, patch: Partial<Pick<Wall, 'thickness' | 'height' | 'structure' | 'color'>>): Result<null> {
  if (!getWall(p, wallId)) return fail('Mur introuvable.')
  if (patch.thickness !== undefined && !(Number.isInteger(patch.thickness) && patch.thickness > 0))
    return fail('L’épaisseur doit être positive.')
  if (patch.height !== undefined && !(Number.isInteger(patch.height) && patch.height > 0))
    return fail('La hauteur doit être positive.')
  return ok({ ...p, walls: p.walls.map((w) => (w.id === wallId ? { ...w, ...patch } : w)) }, null)
}
