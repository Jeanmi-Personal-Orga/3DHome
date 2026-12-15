/**
 * Aperçu d'impression (docs/ETAPES.md, étape 8) : des pages A4 paysage. Page 1 : le plan de la vue affichée, avec
 * les pièces et leurs surfaces ; puis le budget. Tout est dérivé du projet, rien n'est stocké.
 */
import { useMemo } from 'react'
import { computeBudget, UNIT_LABELS } from '../core/costs'
import { formatArea, formatMoney } from '../core/format'
import { computeOutlines } from '../core/outline'
import { computeRooms, wallsOfView } from '../core/rooms'
import { productOf } from '../core/furniture'
import type { Project } from '../core/schema'
import { ItemShape, OpeningShape, toPath } from '../plan2d/PlanView'

/** Largeur utile d'une page A4 paysage (297 mm − 2 × 10 mm de marge), en pixels CSS (96 par pouce). */
const PAGE_WIDTH_PX = (277 / 25.4) * 96
const MARGIN_MM = 600

const dateFr = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' })

export function PrintSheet({ project, view, onClose }: { project: Project; view: 'existing' | 'project'; onClose: () => void }) {
  const walls = useMemo(() => wallsOfView(project, view), [project, view])
  const outlines = useMemo(() => {
    const ids = new Set(walls.map((w) => w.id))
    return computeOutlines(project, (w) => ids.has(w.id))
  }, [project, walls])
  const rooms = useMemo(() => computeRooms(project, view), [project, view])
  const budget = useMemo(() => computeBudget(project), [project])
  const items = view === 'project' ? project.items : []

  // Cadrage : tous les murs et meubles affichés, avec une marge.
  const pts = [...[...outlines.walls.values()].flat(), ...outlines.hubs.flat(), ...items.map((i) => ({ x: i.x, y: i.y }))]
  const empty = pts.length === 0
  const minX = empty ? 0 : Math.min(...pts.map((p) => p.x)) - MARGIN_MM
  const minY = empty ? 0 : Math.min(...pts.map((p) => p.y)) - MARGIN_MM
  const w = empty ? 1000 : Math.max(...pts.map((p) => p.x)) + MARGIN_MM - minX
  const h = empty ? 1000 : Math.max(...pts.map((p) => p.y)) + MARGIN_MM - minY
  // Taille d'un pixel imprimé, en mm du plan (le dessin occupe toute la largeur utile, ou toute la hauteur).
  const k = Math.max(w / PAGE_WIDTH_PX, h / (PAGE_WIDTH_PX * (150 / 277)))
  const px = (n: number) => n * k
  const total = rooms.reduce((s, r) => s + r.area, 0)

  const grid: string[] = []
  for (let x = Math.ceil(minX / 1000) * 1000; x <= minX + w; x += 1000) grid.push(`M${x} ${minY}V${minY + h}`)
  for (let y = Math.ceil(minY / 1000) * 1000; y <= minY + h; y += 1000) grid.push(`M${minX} ${y}H${minX + w}`)

  const furniture = budget.lines.filter((l) => l.kind === 'furniture')
  const works = budget.lines.filter((l) => l.kind === 'work')
  const money = (c: number | null) => (c === null ? 'à renseigner' : formatMoney(c))

  return (
    <div className="print-preview" role="dialog" aria-modal="true" aria-label="Aperçu avant impression" data-testid="print-preview">
      <div className="print-toolbar">
        <strong>Aperçu avant impression</strong>
        <span>Pages A4 paysage : le plan, puis le budget.</span>
        <button type="button" className="btn btn-primary" onClick={() => window.print()} data-testid="print-go">
          Imprimer
        </button>
        <button type="button" className="btn" onClick={onClose}>
          Fermer
        </button>
      </div>
      <div className="print-pages">
        <section className="print-page" data-testid="print-page">
          <header className="print-head">
            <h1>{project.name}</h1>
            <p>
              Plan {view === 'existing' ? 'de l’existant' : 'du projet, avec les travaux'} · {rooms.length} pièce{rooms.length > 1 ? 's' : ''} · surface{' '}
              {formatArea(total)} · {dateFr.format(new Date())}
            </p>
          </header>
          {empty ? (
            <p className="print-empty">Le plan est vide.</p>
          ) : (
            <svg className="print-plan" viewBox={`${minX} ${minY} ${w} ${h}`} preserveAspectRatio="xMidYMid meet" data-testid="print-plan">
              <path d={grid.join('')} stroke="#d9dcdf" strokeWidth={0.5} vectorEffect="non-scaling-stroke" fill="none" />
              {rooms.map((r) => (
                <path key={r.key} d={toPath(r.polygon)} fill={r.label?.floorColor ?? '#f6f3ec'} fillOpacity={0.6} />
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
            </svg>
          )}
          <footer className="print-foot">
            Carreaux de 1 m. Surfaces intérieures au sol.{view === 'project' ? ' Murs nouveaux en bleu ; murs démolis retirés.' : ''}
          </footer>
        </section>

        <section className="print-page print-budget" data-testid="print-page">
          <header className="print-head">
            <h1>Budget · {project.name}</h1>
            <p>Prix TTC saisis par toi. {budget.missingCount > 0 ? `Total provisoire : ${budget.missingCount} prix à renseigner.` : ''}</p>
          </header>
          <table>
            <thead>
              <tr>
                <th>Libellé</th>
                <th>Quantité</th>
                <th>Prix unitaire</th>
                <th>Montant</th>
              </tr>
            </thead>
            <tbody>
              <tr className="group">
                <th colSpan={4}>Mobilier et équipement</th>
              </tr>
              {furniture.length === 0 && (
                <tr>
                  <td colSpan={4} className="muted">
                    Aucun meuble à acheter.
                  </td>
                </tr>
              )}
              {furniture.map((l) =>
                l.kind === 'furniture' ? (
                  <tr key={l.productId}>
                    <td>{l.label}</td>
                    <td>{l.quantity}</td>
                    <td>{money(l.unitPrice)}</td>
                    <td>{money(l.amount)}</td>
                  </tr>
                ) : null,
              )}
              <tr className="subtotal">
                <td colSpan={3}>Sous-total mobilier et équipement</td>
                <td>{formatMoney(budget.furniture)}</td>
              </tr>
              <tr className="group">
                <th colSpan={4}>Travaux</th>
              </tr>
              {works.length === 0 && (
                <tr>
                  <td colSpan={4} className="muted">
                    Aucun travail prévu.
                  </td>
                </tr>
              )}
              {works.map((l) =>
                l.kind === 'work' ? (
                  <tr key={l.work.id}>
                    <td>{l.work.label}</td>
                    <td>
                      {String(l.work.quantity).replace('.', ',')} {UNIT_LABELS[l.work.unit]}
                    </td>
                    <td>{money(l.work.unitPrice)}</td>
                    <td>{money(l.amount)}</td>
                  </tr>
                ) : null,
              )}
              <tr className="subtotal">
                <td colSpan={3}>Sous-total travaux</td>
                <td>{formatMoney(budget.works)}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3}>{budget.missingCount > 0 ? 'Total provisoire' : 'Total'}</td>
                <td data-testid="print-total">{formatMoney(budget.total)}</td>
              </tr>
            </tfoot>
          </table>
        </section>
      </div>
    </div>
  )
}
