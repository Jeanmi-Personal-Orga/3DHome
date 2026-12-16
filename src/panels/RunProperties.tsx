/** Propriétés d'un tracé (étape 13) : type, longueur, montées et descentes, prix au mètre, déposer, supprimer. */
import { useEffect, useState } from 'react'
import { formatLength, formatMoney, moneyToInput, parseMoney } from '../core/format'
import { deleteRun, keepRun, planLength, removeRun, RUN_KIND_ORDER, runLength, runPath3d, RUNS, samePriceForSimilarRuns, updateRun } from '../core/runs'
import type { Run, RunKind } from '../core/schema'
import { useEditorStore } from '../store/editorStore'
import { useProjectStore } from '../store/projectStore'
import { LengthField, reason as res, useEditable } from './fields'

export function RunProperties({ run: r }: { run: Run }) {
  const project = useProjectStore((s) => s.project)!
  const apply = useProjectStore((s) => s.apply)
  const view = useEditorStore((s) => s.view)
  const { select, notify } = useEditorStore.getState()
  const info = RUNS[r.kind]
  const unit = project.settings.displayUnit
  // Dans la vue Existant, un tracé déposé était là : il s'affiche comme existant.
  const status = view === 'existing' && r.status === 'removed' ? 'existing' : r.status
  const priced = status !== 'existing'
  const length = runLength(r)
  const drops = runPath3d(project, r).drops
  const tell = (x: { ok: boolean; reason?: string }) => {
    const why = res(x)
    if (why) notify(why)
  }

  const price = useEditable(moneyToInput(r.unitPrice))
  const [priceError, setPriceError] = useState<string | null>(null)
  useEffect(() => setPriceError(null), [r.id])
  const savePrice = (id: string, before: number | null) => (text: string) => {
    const v = parseMoney(text)
    if (v === undefined) return setPriceError('Indique un prix en euros par mètre, par exemple 12 ou 12,50. Laisse vide si tu ne le connais pas.')
    setPriceError(null)
    if (v !== before) apply((p) => updateRun(p, id, { unitPrice: v }))
  }

  const similar = project.runs.filter((x) => x.id !== r.id && x.kind === r.kind && x.status === r.status && x.unitPrice === null).length
  const amount = r.unitPrice === null ? null : Math.round((length * r.unitPrice) / 1000)

  return (
    <section aria-labelledby="run-props-title" className="panel-section" data-testid="run-properties">
      <h2 id="run-props-title">{info.label}</h2>
      <p className="hint">
        État : <strong data-testid="run-status">{status === 'new' ? 'À créer' : status === 'removed' ? 'À déposer' : 'Existant'}</strong>
      </p>
      <div className="field">
        <label htmlFor="run-kind">Type</label>
        <select id="run-kind" value={r.kind} onChange={(e) => tell(apply((p) => updateRun(p, r.id, { kind: e.target.value as RunKind })))}>
          {RUN_KIND_ORDER.map((k) => (
            <option key={k} value={k}>
              {RUNS[k].label}
            </option>
          ))}
        </select>
      </div>
      <p className="hint">
        Sur le plan : {formatLength(Math.round(planLength(r.points)), unit)} ({r.points.length - 1} segment{r.points.length > 2 ? 's' : ''}). Glisse un sommet pour le déplacer.
      </p>
      <LengthField id="run-extra" label="Montées et descentes" mm={r.extra} unit={unit} allowZero onCommit={(v) => res(apply((p) => updateRun(p, r.id, { extra: v })))} />
      {drops > 0 && drops !== r.extra && (
        <button
          type="button"
          className="btn"
          data-testid="run-count-drops"
          title="Les verticales vont de la hauteur du tracé à celle des points électriques ou d’eau qu’il relie, comme dans la vue 3D."
          onClick={() => tell(apply((p) => updateRun(p, r.id, { extra: drops })))}
        >
          Compter les verticales ({formatLength(drops, unit)})
        </button>
      )}
      <p className="hint">
        Longueur comptée : <strong data-testid="run-length">{formatLength(length, 'm')}</strong>
      </p>

      {priced && (
        <div className={`field${priceError ? ' has-error' : ''}`}>
          <label htmlFor="run-price">{status === 'new' ? 'Prix du mètre posé (€/m)' : 'Prix du mètre déposé (€/m)'}</label>
          <input
            id="run-price"
            inputMode="decimal"
            value={price.text}
            placeholder="Prix à renseigner"
            onChange={(e) => price.edit(e.target.value, savePrice(r.id, r.unitPrice))}
            onBlur={price.commit}
            onKeyDown={(e) => e.key === 'Enter' && price.commit()}
            data-testid="run-price"
          />
          {priceError ? <span className="error">{priceError}</span> : <span className="help">Fourniture et pose, TTC. Laisse vide si tu ne le connais pas : le total restera provisoire.</span>}
        </div>
      )}
      {priced && (
        <p className="hint">
          Coût de ce tracé : <strong data-testid="run-amount">{amount === null ? 'prix à renseigner' : formatMoney(amount)}</strong>
        </p>
      )}
      {priced && r.unitPrice !== null && similar > 0 && (
        <button
          type="button"
          className="btn"
          data-testid="run-same-price"
          onClick={() => {
            const x = apply((p) => samePriceForSimilarRuns(p, r.id))
            if (x.ok) notify(`Prix appliqué à ${x.value.count} autre${x.value.count > 1 ? 's' : ''} tracé${x.value.count > 1 ? 's' : ''}.`)
            else notify(x.reason)
          }}
        >
          Même prix pour {similar} autre{similar > 1 ? 's' : ''} tracé{similar > 1 ? 's' : ''} de ce type sans prix
        </button>
      )}

      <div className="row">
        {view === 'project' && r.status === 'existing' && (
          <button type="button" className="btn" data-testid="run-remove" onClick={() => tell(apply((p) => removeRun(p, r.id)))}>
            Déposer
          </button>
        )}
        {view === 'project' && r.status === 'removed' && (
          <button type="button" className="btn" data-testid="run-keep" onClick={() => tell(apply((p) => keepRun(p, r.id)))}>
            Garder
          </button>
        )}
        <button
          type="button"
          className="btn btn-danger"
          data-testid="run-delete"
          onClick={() => {
            if (apply((p) => deleteRun(p, r.id)).ok) select(null)
          }}
        >
          Supprimer
        </button>
      </div>
      <p className="hint">« Déposer » prévoit de retirer un tracé existant : il reste barré sur le plan et compte dans les travaux. « Supprimer » corrige seulement une erreur de saisie.</p>
    </section>
  )
}
