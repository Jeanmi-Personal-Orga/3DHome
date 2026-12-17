/**
 * Plan dessiné pour l'impression et la comparaison : murs, ouvertures, meubles, pièces avec nom et surface, quadrillage
 * de 1 m. Dessin seul, sans interaction ; tout est dérivé du projet.
 */
import { useMemo } from 'react'
import { formatArea } from '../core/format'
import { computeOutlines } from '../core/outline'
import { shownFloor } from '../core/finishes'
import { computeRooms, wallsOfView, type ViewKind } from '../core/rooms'
import { productOf } from '../core/furniture'
import type { Project } from '../core/schema'
import { ItemShape, OpeningShape, toPath } from './PlanView'
import { FittingShape } from './FittingShape'
import { fittingsOfView } from '../core/fittings'
import { runsOfView } from '../core/runs'
import { RunShape } from './RunShape'

const MARGIN_MM = 600

/** `widthPx` : largeur du dessin une fois affiché ou imprimé, pour la taille des textes ; `ratio` : hauteur / largeur. */
export function PlanDrawing({ project, view, widthPx, ratio, className }: { project: Project; view: ViewKind; widthPx: number; ratio: number; className?: string }) {
  const walls = useMemo(() => wallsOfView(project, view), [project, view])
  const outlines = useMemo(() => {
    const ids = new Set(walls.map((w) => w.id))
    return computeOutlines(project, (w) => ids.has(w.id))
  }, [project, walls])
  const rooms = useMemo(() => computeRooms(project, view), [project, view])
  const items = view === 'project' ? project.items : []

  // Cadrage : tous les murs et meubles affichés, avec une marge.
  const pts = [...[...outlines.walls.values()].flat(), ...outlines.hubs.flat(), ...items.map((i) => ({ x: i.x, y: i.y }))]
  const empty = pts.length === 0
  const minX = empty ? 0 : Math.min(...pts.map((p) => p.x)) - MARGIN_MM
  const minY = empty ? 0 : Math.min(...pts.map((p) => p.y)) - MARGIN_MM
  const w = empty ? 1000 : Math.max(...pts.map((p) => p.x)) + MARGIN_MM - minX
  const h = empty ? 1000 : Math.max(...pts.map((p) => p.y)) + MARGIN_MM - minY
  // Taille d'un pixel imprimé, en mm du plan (le dessin occupe toute la largeur utile, ou toute la hauteur).
  const k = Math.max(w / widthPx, h / (widthPx * ratio))
  const px = (n: number) => n * k

  const grid: string[] = []
  for (let x = Math.ceil(minX / 1000) * 1000; x <= minX + w; x += 1000) grid.push(`M${x} ${minY}V${minY + h}`)
  for (let y = Math.ceil(minY / 1000) * 1000; y <= minY + h; y += 1000) grid.push(`M${minX} ${y}H${minX + w}`)

  return (
    <>
          {empty ? (
            <p className="print-empty">Le plan est vide.</p>
          ) : (
            <svg className={className} viewBox={`${minX} ${minY} ${w} ${h}`} preserveAspectRatio="xMidYMid meet" data-testid="print-plan">
              <path d={grid.join('')} stroke="#d9dcdf" strokeWidth={0.5} vectorEffect="non-scaling-stroke" fill="none" />
              {rooms.map((r) => (
                <path key={r.key} d={toPath(r.polygon)} fill={shownFloor(project, r, view)?.color ?? '#f6f3ec'} fillOpacity={0.6} />
              ))}
              {(
                <g fill="#2b2b2b" stroke="#2b2b2b" strokeWidth={0.5} vectorEffect="non-scaling-stroke">
                  {outlines.hubs.map((hub, i) => (
                    <path key={`h${i}`} d={toPath(hub)} />
                  ))}
                  {walls.map((wall) => {
                    const poly = outlines.walls.get(wall.id)
                    return poly ? <path key={wall.id} d={toPath(poly)} fill={wall.status === 'new' ? '#4a6fa5' : '#2b2b2b'} /> : null
                  })}
                </g>
              )}
              {project.openings.map((o) => {
                const wall = walls.find((x) => x.id === o.wallId)
                return wall ? <OpeningShape key={o.id} project={project} wall={wall} opening={o} plain background="#ffffff" /> : null
              })}
              {items.map((item) => {
                const product = productOf(project, item)
                return product ? <ItemShape key={item.id} item={item} product={product} selected={false} conflict={false} px={px} plain /> : null
              })}
              {rooms.map((r) => (
                <g key={r.key}>
                  <text x={r.anchor.x} y={r.anchor.y - px(3)} fontSize={px(11)} fontWeight={600} textAnchor="middle" fill="#1f1f1f">
                    {r.label?.name || 'Pièce sans nom'}
                  </text>
                  <text x={r.anchor.x} y={r.anchor.y + px(10)} fontSize={px(10)} textAnchor="middle" fill="#1f1f1f">
                    {formatArea(r.area)}
                  </text>
                </g>
              ))}
              {runsOfView(project, view).map((r) => (
                <RunShape key={r.id} run={r} px={px} unit={project.settings.displayUnit} plain />
              ))}
              {fittingsOfView(project, view).map((f) => (
                <FittingShape key={f.id} fitting={f} px={px} plain />
              ))}
            </svg>
          )}
    </>
  )
}
