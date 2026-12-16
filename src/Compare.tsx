/**
 * Comparaison de variantes chiffrées (docs/ETAPES.md, étape 9) : 2 à 4 projets côte à côte, dans leur état « Projet ».
 * Lecture seule : aucun projet n'est modifié.
 */
import { useEffect, useMemo, useState } from 'react'
import { api, ApiError } from './api'
import { compareProjects, type CompareCell } from './core/compare'
import { formatArea, formatMoney, formatMoneyDelta } from './core/format'
import { levelViews } from './core/levels'
import type { Project } from './core/schema'
import { PlanDrawing } from './plan2d/PlanDrawing'

export const MAX_COMPARED = 4

function Cell({ cell }: { cell: CompareCell }) {
  if (cell.state === 'absent')
    return (
      <td className="absent" title="Absent de cette variante">
        —
      </td>
    )
  if (cell.state === 'missing')
    return (
      <td className="missing">
        à renseigner <span className="qty">× {cell.quantity}</span>
      </td>
    )
  return (
    <td>
      {formatMoney(cell.amount)} <span className="qty">× {cell.quantity}</span>
    </td>
  )
}

export function Compare({ ids, onBack, onOpen }: { ids: string[]; onBack: () => void; onOpen: (id: string) => void }) {
  const [projects, setProjects] = useState<Project[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    Promise.all(ids.map((id) => api.get(id)))
      .then(setProjects)
      .catch((e: unknown) => setError(e instanceof ApiError ? `Un des projets est illisible : ${e.message}` : 'Projets illisibles.'))
  }, [ids])
  const c = useMemo(() => (projects ? compareProjects(projects) : null), [projects])

  if (error)
    return (
      <div className="compare">
        <button className="btn btn-link" type="button" onClick={onBack}>
          ← Projets
        </button>
        <div className="banner-error" role="alert">
          {error}
        </div>
      </div>
    )
  if (!projects || !c) return <p className="compare">Chargement…</p>

  const furniture = c.rows.filter((r) => r.kind === 'furniture')
  const works = c.rows.filter((r) => r.kind === 'work')
  const n = c.columns.length

  return (
    <div className="compare" data-testid="compare">
      <header className="compare-head">
        <button className="btn btn-link" type="button" onClick={onBack}>
          ← Projets
        </button>
        <h1>Comparer les variantes</h1>
        <p className="hint">Chaque variante est vue dans son état « Projet », avec les travaux. Rien n’est modifié ici.</p>
        <button className="btn" type="button" onClick={() => window.print()} data-testid="compare-print">
          Imprimer
        </button>
      </header>

      <table className="compare-table">
        <colgroup>
          <col className="label-col" />
          {c.columns.map((col) => (
            <col key={col.id} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th />
            {c.columns.map((col) => (
              <th key={col.id} scope="col" data-testid="compare-variant">
                <span className="name">{col.name}</span>
                {c.cheapest.includes(col.id) && (
                  <span className="badge" data-testid="compare-cheapest">
                    Le moins cher
                  </span>
                )}
                <button className="btn btn-small" type="button" onClick={() => onOpen(col.id)}>
                  Ouvrir
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr className="plans">
            <th scope="row">Plan</th>
            {projects.map((p) => (
              <td key={p.id}>
                {levelViews(p).map(({ level, view }, i, all) => (
                  <div key={level.id}>
                    {all.length > 1 && <p className="compare-level">{level.name}</p>}
                    <PlanDrawing project={view} view="project" widthPx={300} ratio={0.75} className="compare-plan" />
                  </div>
                ))}
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row">Surface</th>
            {c.columns.map((col) => (
              <td key={col.id}>
                <strong>{formatArea(col.totalArea)}</strong> · {col.rooms.length} pièce{col.rooms.length > 1 ? 's' : ''}
                <ul className="rooms">
                  {col.rooms.map((r, i) => (
                    <li key={i}>
                      {r.name} : {formatArea(r.area)}
                    </li>
                  ))}
                </ul>
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row">Murs</th>
            {c.columns.map((col) => (
              <td key={col.id}>
                {col.demolishedWalls} cassé{col.demolishedWalls > 1 ? 's' : ''} · {col.newWalls} ajouté{col.newWalls > 1 ? 's' : ''}
              </td>
            ))}
          </tr>

          <tr className="group">
            <th scope="rowgroup" colSpan={n + 1}>
              Mobilier et équipement
            </th>
          </tr>
          {furniture.map((r) => (
            <tr key={r.key} data-testid="compare-row">
              <th scope="row">{r.label}</th>
              {r.cells.map((cell, i) => (
                <Cell key={i} cell={cell} />
              ))}
            </tr>
          ))}
          <tr className="subtotal">
            <th scope="row">Sous-total mobilier</th>
            {c.columns.map((col) => (
              <td key={col.id}>{formatMoney(col.furniture)}</td>
            ))}
          </tr>

          <tr className="group">
            <th scope="rowgroup" colSpan={n + 1}>
              Travaux
            </th>
          </tr>
          {works.map((r) => (
            <tr key={r.key} data-testid="compare-row">
              <th scope="row">{r.label}</th>
              {r.cells.map((cell, i) => (
                <Cell key={i} cell={cell} />
              ))}
            </tr>
          ))}
          <tr className="subtotal">
            <th scope="row">Sous-total travaux</th>
            {c.columns.map((col) => (
              <td key={col.id}>{formatMoney(col.works)}</td>
            ))}
          </tr>
        </tbody>
        <tfoot>
          <tr className="total">
            <th scope="row">Total</th>
            {c.columns.map((col) => (
              <td key={col.id} data-testid="compare-total">
                {col.missingCount > 0 ? 'Provisoire : ' : ''}
                <strong>{formatMoney(col.total)}</strong>
                {col.missingCount > 0 && (
                  <span className="missing-note">
                    {col.missingCount} prix à renseigner
                  </span>
                )}
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row">Écart avec « {c.columns[0]!.name} »</th>
            {c.deltas.map((d, i) => (
              <td key={c.columns[i]!.id} data-testid="compare-delta">
                {i === 0 ? '—' : `${formatMoneyDelta(d.amount)}${d.provisional ? ' (provisoire)' : ''}`}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
      {c.cheapest.length === 0 && c.columns.some((col) => col.missingCount > 0) && (
        <p className="hint" data-testid="compare-incomplete">
          Des prix manquent : renseigne-les pour savoir quelle variante coûte le moins cher.
        </p>
      )}
    </div>
  )
}
