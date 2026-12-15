/**
 * Aperçu d'impression (docs/ETAPES.md, étape 8) : des pages A4 paysage. Page 1 : le plan de la vue affichée, avec
 * les pièces et leurs surfaces ; puis le budget. Tout est dérivé du projet, rien n'est stocké.
 */
import { useMemo } from 'react'
import { computeBudget, UNIT_LABELS } from '../core/costs'
import { formatArea, formatMoney } from '../core/format'
import { computeRooms } from '../core/rooms'
import type { Project } from '../core/schema'
import { PlanDrawing } from '../plan2d/PlanDrawing'

/** Largeur utile d'une page A4 paysage (297 mm − 2 × 10 mm de marge), en pixels CSS (96 par pouce). */
const PAGE_WIDTH_PX = (277 / 25.4) * 96

const dateFr = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' })

export function PrintSheet({ project, view, onClose }: { project: Project; view: 'existing' | 'project'; onClose: () => void }) {
  const rooms = useMemo(() => computeRooms(project, view), [project, view])
  const budget = useMemo(() => computeBudget(project), [project])

  const total = rooms.reduce((s, r) => s + r.area, 0)
  const furniture = budget.lines.filter((l) => l.kind === 'furniture')
  const works = budget.lines.filter((l) => l.kind !== 'furniture')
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
          <PlanDrawing project={project} view={view} widthPx={PAGE_WIDTH_PX} ratio={150 / 277} className="print-plan" />
          <footer className="print-foot">
            Carreaux de 1 m. Surfaces intérieures au sol.{view === 'project' ? ' Murs nouveaux en bleu ; murs démolis retirés.' : ''}
            {project.fittings.length > 0 &&
              ` Points : cercle = électricité (P prise, PS prise spécialisée, I interrupteur, L point lumineux, R réseau), carré = eau (E arrivée, Év évacuation)${view === 'project' ? ' ; bleu = à créer, rouge barré = à déposer' : ''}.`}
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
                ) : l.kind === 'fitting' ? (
                  <tr key={l.key}>
                    <td>{l.label}</td>
                    <td>{l.quantity}</td>
                    <td>{money(l.unitPrice)}</td>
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
