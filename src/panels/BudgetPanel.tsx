/** Budget (docs/SPEC.md § 6, docs/INTERFACE.md « Panneaux ») : tout est recalculé depuis le projet. */
import { useEffect, useState } from 'react'
import type { FinishLine } from '../core/finishes'
import type { FittingLine } from '../core/fittings'
import type { RunLine } from '../core/runs'
import { addWork, computeBudget, deleteWork, updateWork, UNIT_LABELS, type BudgetLine, type WorkLine } from '../core/costs'
import { computeProjectBudget, projectBudgetCsv } from '../core/levels'
import { formatArea, formatLength, formatMoney, moneyToInput, parseMoney } from '../core/format'
import type { Project, Work } from '../core/schema'
import { isPriceStale } from '../core/productImport'
import { useEditorStore } from '../store/editorStore'
import { useProjectStore } from '../store/projectStore'

/** Prix manquants d'abord, puis l'ordre du projet. */
const todayIso = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const missingFirst = <T extends BudgetLine>(lines: T[]) => [...lines].sort((a, b) => (a.amount === null ? 0 : 1) - (b.amount === null ? 0 : 1))

/** `project` : le niveau affiché ; `doc` : le projet complet, pour les sous-totaux par niveau et l'export. */
export function BudgetPanel({ project, doc }: { project: Project; doc: Project }) {
  const budget = computeBudget(project)
  const home = computeProjectBudget(doc)
  const levelId = useProjectStore((s) => s.levelId)
  const multi = home.levels.length > 1
  const levelName = home.levels.find((l) => l.level.id === levelId)?.level.name
  const furniture = missingFirst(budget.lines.filter((l) => l.kind === 'furniture'))
  const works = missingFirst(budget.lines.filter((l): l is WorkLine => l.kind === 'work'))
  const fittings = missingFirst(budget.lines.filter((l): l is FittingLine => l.kind === 'fitting'))
  const runs = missingFirst(budget.lines.filter((l): l is RunLine => l.kind === 'run'))
  const finishes = missingFirst(budget.lines.filter((l): l is FinishLine => l.kind === 'finish'))
  const { notify } = useEditorStore.getState()

  const exportCsv = () => {
    const blob = new Blob([projectBudgetCsv(doc, home)], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${project.id}-budget.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <section className="panel-section budget" aria-labelledby="budget-title" data-testid="budget">
      <h2 id="budget-title">{multi ? `Budget · ${levelName}` : 'Budget'}</h2>
      {budget.missingCount > 0 && (
        <p className="callout callout-warning" data-testid="budget-missing">
          Total provisoire : {budget.missingCount} prix à renseigner.
        </p>
      )}

      <h3>Mobilier et équipement</h3>
      {furniture.length === 0 ? (
        <p className="hint">Aucun meuble à acheter pour l’instant.</p>
      ) : (
        <ul className="budget-lines">
          {furniture.map((l) => (
            <li key={l.productId} className={l.amount === null ? 'missing' : undefined}>
              <span>
                <button
                  type="button"
                  className="line-link"
                  title="Voir l’objet sur le plan"
                  onClick={() => {
                    const item = project.items.find((i) => i.productId === l.productId && !i.owned)
                    if (!item) return
                    const st = useEditorStore.getState()
                    if (st.view !== 'project') st.setView('project')
                    st.select({ kind: 'item', id: item.id })
                  }}
                >
                  {l.label}
                </button>
                {l.quantity > 1 && <span className="qty"> × {l.quantity}</span>}
              </span>
              <span className="amount">
                {l.amount === null ? 'Prix à renseigner' : formatMoney(l.amount)}
                {l.amount !== null && isPriceStale(project.products.find((x) => x.id === l.productId)?.priceDate ?? null, todayIso()) && (
                  <span className="stale" title="Prix noté il y a plus de 30 jours" data-testid="budget-stale">
                    {' '}
                    · à vérifier
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="subtotal">
        <span>Sous-total mobilier</span>
        <span data-testid="budget-furniture">{formatMoney(budget.furniture)}</span>
      </p>

      <h3>Travaux</h3>
      {works.length === 0 && <p className="hint">Aucune ligne de travaux.</p>}
      {works.map((l) => (
        <WorkEditor key={l.work.id} line={l} />
      ))}
      {fittings.length > 0 && (
        <ul className="budget-lines" data-testid="budget-fittings">
          {fittings.map((l) => (
            <li key={l.key} className={l.amount === null ? 'missing' : undefined}>
              <span>
                <button
                  type="button"
                  className="line-link"
                  title="Voir le point sur le plan ; le prix se renseigne dans ses propriétés"
                  onClick={() => {
                    const st = useEditorStore.getState()
                    if (st.view !== 'project') st.setView('project')
                    st.select({ kind: 'fitting', id: l.fittingIds[0]! })
                  }}
                >
                  {l.label}
                </button>
                {l.quantity > 1 && <span className="qty"> × {l.quantity}</span>}
              </span>
              <span className="amount">{l.amount === null ? 'Prix à renseigner' : formatMoney(l.amount)}</span>
            </li>
          ))}
        </ul>
      )}
      {runs.length > 0 && (
        <ul className="budget-lines" data-testid="budget-runs">
          {runs.map((l) => (
            <li key={l.key} className={l.amount === null ? 'missing' : undefined}>
              <span>
                <button
                  type="button"
                  className="line-link"
                  title="Voir le tracé sur le plan ; le prix au mètre se renseigne dans ses propriétés"
                  onClick={() => {
                    const st = useEditorStore.getState()
                    if (st.view !== 'project') st.setView('project')
                    st.select({ kind: 'run', id: l.runIds[0]! })
                  }}
                >
                  {l.label}
                </button>
                <span className="qty"> · {formatLength(l.length, 'm')}</span>
              </span>
              <span className="amount">{l.amount === null ? 'Prix à renseigner' : formatMoney(l.amount)}</span>
            </li>
          ))}
        </ul>
      )}
      {finishes.length > 0 && (
        <ul className="budget-lines" data-testid="budget-finishes">
          {finishes.map((l) => (
            <li key={l.key} className={l.amount === null ? 'missing' : undefined}>
              <span>
                <button
                  type="button"
                  className="line-link"
                  title="Voir la surface ; le prix au m² se renseigne dans ses propriétés"
                  onClick={() => {
                    const st = useEditorStore.getState()
                    if (st.view !== 'project') st.setView('project')
                    st.select(l.target.kind === 'wall' ? { kind: 'wall', id: l.target.id } : { kind: 'room', key: l.target.key, at: l.target.at })
                  }}
                >
                  {l.label}
                </button>
                <span className="qty"> · {formatArea(l.area)}</span>
              </span>
              <span className="amount">{l.amount === null ? 'Prix à renseigner' : formatMoney(l.amount)}</span>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        className="btn"
        onClick={() => {
          const r = useProjectStore.getState().apply((p) => addWork(p), { anyView: true })
          if (!r.ok) notify(r.reason)
        }}
      >
        Ajouter des travaux
      </button>
      <p className="subtotal">
        <span>Sous-total travaux</span>
        <span data-testid="budget-works">{formatMoney(budget.works)}</span>
      </p>

      <p className="total">
        <span>
          {budget.missingCount > 0 ? 'Total provisoire' : 'Total'}
          {multi ? ' du niveau' : ''}
        </span>
        <span data-testid="budget-total">{formatMoney(budget.total)}</span>
      </p>
      {multi && (
        <div className="budget-home" data-testid="budget-home">
          <h3>Logement entier</h3>
          <ul className="budget-lines">
            {[...home.levels].reverse().map(({ level, budget: b }) => (
              <li key={level.id} className={b.missingCount > 0 ? 'missing' : undefined}>
                <span>
                  <button type="button" className="line-link" title="Afficher ce niveau" onClick={() => useProjectStore.getState().setLevel(level.id)}>
                    {level.name}
                  </button>
                  {b.missingCount > 0 && <span className="qty"> · {b.missingCount} prix à renseigner</span>}
                </span>
                <span className="amount" data-testid={`budget-level-${level.id}`}>
                  {formatMoney(b.total)}
                </span>
              </li>
            ))}
          </ul>
          <p className="total">
            <span>{home.missingCount > 0 ? 'Total provisoire du logement' : 'Total du logement'}</span>
            <span data-testid="budget-home-total">{formatMoney(home.total)}</span>
          </p>
        </div>
      )}
      <p className="hint">Prix TTC saisis par toi. Le prix par défaut d’une démolition se règle dans les réglages du projet ; ce n’est pas une estimation du marché.</p>
      <button type="button" className="btn" onClick={exportCsv} data-testid="export-csv">
        {multi ? 'Exporter tous les niveaux en CSV (Excel)' : 'Exporter en CSV (Excel)'}
      </button>
    </section>
  )
}

function WorkEditor({ line }: { line: WorkLine }) {
  const w = line.work
  const apply = useProjectStore((s) => s.apply)
  const { notify, select } = useEditorStore.getState()
  const upd = (patch: Partial<Pick<Work, 'label' | 'unit' | 'quantity' | 'unitPrice'>>) => {
    const r = apply((p) => updateWork(p, w.id, patch), { anyView: true })
    if (!r.ok) notify(r.reason)
    return r.ok
  }
  const [label, setLabel] = useState(w.label)
  const [quantity, setQuantity] = useState(String(w.quantity).replace('.', ','))
  const [price, setPrice] = useState(moneyToInput(w.unitPrice))
  useEffect(() => setLabel(w.label), [w.label])
  useEffect(() => setQuantity(String(w.quantity).replace('.', ',')), [w.quantity])
  useEffect(() => setPrice(moneyToInput(w.unitPrice)), [w.unitPrice])
  const linked = w.wallId !== null

  return (
    <div className={`work${line.amount === null ? ' missing' : ''}`} data-testid={`work-${w.id}`}>
      <div className="work-head">
        {linked ? (
          <button type="button" className="btn-link work-label" onClick={() => select({ kind: 'wall', id: w.wallId! })} title="Voir le mur sur le plan">
            {w.label}
          </button>
        ) : (
          <input
            aria-label="Libellé"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            onBlur={() => label !== w.label && !upd({ label }) && setLabel(w.label)}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
        )}
        <span className="amount">{line.amount === null ? 'Prix à renseigner' : formatMoney(line.amount)}</span>
      </div>
      <div className="work-fields">
        {!linked && (
          <>
            <input
              aria-label="Quantité"
              inputMode="decimal"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              onBlur={() => {
                const q = Number(quantity.replace(/\s/g, '').replace(',', '.'))
                if (quantity.trim() === '' || !Number.isFinite(q) || q < 0 || !upd({ quantity: q })) {
                  if (!(Number.isFinite(q) && q >= 0)) notify('Quantité invalide.')
                  setQuantity(String(w.quantity).replace('.', ','))
                }
              }}
            />
            <select aria-label="Unité" value={w.unit} onChange={(e) => upd({ unit: e.target.value as Work['unit'] })}>
              {(Object.keys(UNIT_LABELS) as Work['unit'][]).map((u) => (
                <option key={u} value={u}>
                  {u === 'fixed' ? 'forfait' : `par ${UNIT_LABELS[u]}`}
                </option>
              ))}
            </select>
          </>
        )}
        <input
          aria-label={linked ? `Prix de ${w.label} (€)` : 'Prix unitaire (€)'}
          inputMode="decimal"
          placeholder="Prix à renseigner"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          onBlur={() => {
            const v = parseMoney(price)
            if (v === undefined) {
              notify('Prix invalide.')
              setPrice(moneyToInput(w.unitPrice))
            } else if (v !== w.unitPrice && !upd({ unitPrice: v })) setPrice(moneyToInput(w.unitPrice))
          }}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
        <span className="unit">€{w.unit === 'fixed' ? '' : ` / ${UNIT_LABELS[w.unit]}`}</span>
        {!linked && (
          <button
            type="button"
            className="btn btn-danger btn-small"
            aria-label={`Supprimer la ligne ${w.label}`}
            onClick={() => {
              const r = apply((p) => deleteWork(p, w.id), { anyView: true })
              if (!r.ok) notify(r.reason)
            }}
          >
            ×
          </button>
        )}
      </div>
    </div>
  )
}
