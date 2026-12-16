/** Propriétés d'un point électrique ou d'eau (docs/INTERFACE.md) : type, hauteur, prix, déposer, supprimer. */
import { useEffect, useState } from 'react'
import { defaultHeight, deleteFitting, FITTING_KIND_ORDER, FITTINGS, keepFitting, removeFitting, samePriceForSimilar, updateFitting } from '../core/fittings'
import { moneyToInput, parseMoney } from '../core/format'
import type { Fitting, FittingKind } from '../core/schema'
import { useEditorStore } from '../store/editorStore'
import { useProjectStore } from '../store/projectStore'
import { LengthField, reason as res, useEditable } from './fields'

export function FittingProperties({ fitting: f }: { fitting: Fitting }) {
  const project = useProjectStore((s) => s.project)!
  const apply = useProjectStore((s) => s.apply)
  const view = useEditorStore((s) => s.view)
  const { select, notify } = useEditorStore.getState()
  const info = FITTINGS[f.kind]
  const unit = project.settings.displayUnit
  // Dans la vue Existant, un point déposé était là : il s'affiche comme existant.
  const status = view === 'existing' && f.status === 'removed' ? 'existing' : f.status
  const priced = status !== 'existing'

  const price = useEditable(moneyToInput(f.price))
  const [priceError, setPriceError] = useState<string | null>(null)
  useEffect(() => setPriceError(null), [f.id])
  const savePrice = (id: string, before: number | null) => (text: string) => {
    const v = parseMoney(text)
    if (v === undefined) return setPriceError('Indique un prix en euros, par exemple 85 ou 85,50. Laisse vide si tu ne le connais pas.')
    setPriceError(null)
    if (v !== before) apply((p) => updateFitting(p, id, { price: v }))
  }

  const changeKind = (kind: FittingKind) => {
    // La hauteur suit le nouveau type si elle n'avait pas été changée à la main.
    const height = f.height === defaultHeight(project, f.kind) ? defaultHeight(project, kind) : f.height
    const r = apply((p) => updateFitting(p, f.id, { kind, height }))
    if (!r.ok) notify(r.reason)
  }

  const similar = project.fittings.filter((x) => x.id !== f.id && x.kind === f.kind && x.status === f.status && x.price === null).length

  return (
    <section aria-labelledby="fitting-props-title" className="panel-section" data-testid="fitting-properties">
      <h2 id="fitting-props-title">{info.label}</h2>
      <p className="hint">
        État : <strong data-testid="fitting-status">{status === 'new' ? 'À créer' : status === 'removed' ? 'À déposer' : 'Existant'}</strong>
      </p>
      <div className="field">
        <label htmlFor="fitting-kind">Type</label>
        <select id="fitting-kind" value={f.kind} onChange={(e) => changeKind(e.target.value as FittingKind)}>
          {FITTING_KIND_ORDER.map((k) => (
            <option key={k} value={k}>
              {FITTINGS[k].label}
            </option>
          ))}
        </select>
      </div>
      <LengthField id="fitting-height" label="Hauteur depuis le sol" mm={f.height} unit={unit} allowZero onCommit={(v) => res(apply((p) => updateFitting(p, f.id, { height: v })))} />

      {priced && (
        <div className={`field${priceError ? ' has-error' : ''}`}>
          <label htmlFor="fitting-price">{status === 'new' ? 'Prix de la création (€)' : 'Prix de la dépose (€)'}</label>
          <input
            id="fitting-price"
            inputMode="decimal"
            value={price.text}
            placeholder="Prix à renseigner"
            onChange={(e) => price.edit(e.target.value, savePrice(f.id, f.price))}
            onBlur={price.commit}
            onKeyDown={(e) => e.key === 'Enter' && price.commit()}
            data-testid="fitting-price"
          />
          {priceError ? <span className="error">{priceError}</span> : <span className="help">Fourniture et pose, TTC. Laisse vide si tu ne le connais pas : le total restera provisoire.</span>}
        </div>
      )}
      {priced && f.price !== null && similar > 0 && (
        <button
          type="button"
          className="btn"
          data-testid="fitting-same-price"
          onClick={() => {
            const r = apply((p) => samePriceForSimilar(p, f.id))
            if (r.ok) notify(`Prix appliqué à ${r.value.count} autre${r.value.count > 1 ? 's' : ''} point${r.value.count > 1 ? 's' : ''}.`)
            else notify(r.reason)
          }}
        >
          Même prix pour {similar} autre{similar > 1 ? 's' : ''} {info.plural.toLowerCase()} sans prix
        </button>
      )}

      <div className="row">
        {view === 'project' && f.status === 'existing' && (
          <button
            type="button"
            className="btn"
            data-testid="fitting-remove"
            onClick={() =>
              notifyIfRefused(
                apply((p) => removeFitting(p, f.id)),
                notify,
              )
            }
          >
            Déposer
          </button>
        )}
        {view === 'project' && f.status === 'removed' && (
          <button
            type="button"
            className="btn"
            data-testid="fitting-keep"
            onClick={() =>
              notifyIfRefused(
                apply((p) => keepFitting(p, f.id)),
                notify,
              )
            }
          >
            Garder
          </button>
        )}
        <button
          type="button"
          className="btn btn-danger"
          data-testid="fitting-delete"
          onClick={() => {
            if (apply((p) => deleteFitting(p, f.id)).ok) select(null)
          }}
        >
          Supprimer
        </button>
      </div>
      <p className="hint">« Déposer » prévoit de retirer un point existant : il reste barré sur le plan et compte dans les travaux. « Supprimer » corrige seulement une erreur de saisie.</p>
    </section>
  )
}

function notifyIfRefused(r: { ok: boolean; reason?: string }, notify: (t: string) => void) {
  if (!r.ok && r.reason) notify(r.reason)
}
