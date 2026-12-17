/**
 * Choix d'un revêtement (docs/INTERFACE.md, « Revêtements ») : matière, teinte et, dans la vue Projet,
 * travaux à faire avec leur prix au m². Chaque changement est une seule entrée de l'historique.
 */
import { useEffect, useState } from 'react'
import { allowedKinds, FINISH_LABELS, newFinish, type Surface } from '../core/finishes'
import { formatArea, formatMoney, moneyToInput, parseMoney } from '../core/format'
import type { ViewKind } from '../core/rooms'
import type { Finish, FinishKind } from '../core/schema'
import { useEditorStore } from '../store/editorStore'
import { ColorField } from './fields'

const MIXED = 'mixed'

export const sameFinish = (a: Finish | null, b: Finish | null) => JSON.stringify(a) === JSON.stringify(b)

export function FinishField({
  id,
  title,
  surface,
  view,
  value,
  inherited,
  mixed = false,
  fresh = false,
  area,
  onChange,
}: {
  id: string
  title: string
  surface: Surface
  view: ViewKind
  /** Revêtement propre à cette vue ; `null` : aucun (dans le Projet : comme l'Existant). */
  value: Finish | null
  /** Vue Projet : revêtement de l'Existant, montré tant qu'on n'en choisit pas d'autre. */
  inherited: Finish | null
  /** Plusieurs surfaces aux revêtements différents (murs d'une pièce). */
  mixed?: boolean
  /** Surface sans état existant (mur ajouté dans le projet) : « aucun » plutôt que « comme l'existant ». */
  fresh?: boolean
  /** Surface concernée, en mm². */
  area: number
  onChange: (f: Finish | null) => { ok: boolean; reason?: string }
}) {
  const { notify } = useEditorStore.getState()
  const set = (f: Finish | null) => {
    const r = onChange(f)
    if (!r.ok) notify(r.reason ?? 'Action impossible.')
    return r.ok
  }
  const labels = FINISH_LABELS[surface]
  const none =
    view === 'project' && !fresh
      ? `Comme l’existant${inherited ? ` (${labels[inherited.kind]!.toLowerCase()})` : ''}`
      : surface === 'floor'
        ? 'Aucun (sol par défaut)'
        : 'Aucun (mur blanc)'
  const [price, setPrice] = useState(moneyToInput(value?.unitPrice ?? null))
  useEffect(() => setPrice(moneyToInput(value?.unitPrice ?? null)), [value?.unitPrice])
  const work = view === 'project' && value?.status === 'new'
  const amount = work && value.unitPrice !== null ? Math.round((area * value.unitPrice) / 1e6) : null

  return (
    <fieldset className="finish" data-testid={id}>
      <legend>{title}</legend>
      <div className="field">
        <label htmlFor={`${id}-kind`}>Revêtement</label>
        <select
          id={`${id}-kind`}
          value={mixed ? MIXED : (value?.kind ?? '')}
          onChange={(e) => {
            const kind = e.target.value as FinishKind | ''
            if (kind === '') return set(null)
            // Nouvelle matière : sa teinte par défaut ; les travaux et le prix déjà saisis sont gardés.
            const fresh = newFinish(surface, kind, view)
            set(value && !mixed ? { ...fresh, status: value.status, unitPrice: value.unitPrice } : fresh)
          }}
        >
          {mixed && (
            <option value={MIXED} disabled>
              Différents selon les murs
            </option>
          )}
          <option value="">{none}</option>
          {allowedKinds(surface).map((k) => (
            <option key={k} value={k}>
              {labels[k]}
            </option>
          ))}
        </select>
      </div>
      {value && !mixed && (
        <>
          <ColorField id={`${id}-color`} label="Teinte" color={value.color} fallback={value.color} onCommit={(color) => set({ ...value, color })} />
          {view === 'project' && (
            <label className="check">
              <input type="checkbox" checked={value.status === 'new'} onChange={(e) => set({ ...value, status: e.target.checked ? 'new' : 'existing' })} />
              À poser (travaux)
            </label>
          )}
          {work && (
            <div className="field">
              <label htmlFor={`${id}-price`}>Prix posé, au m² (€)</label>
              <input
                id={`${id}-price`}
                inputMode="decimal"
                placeholder="Prix à renseigner"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                onBlur={() => {
                  const v = parseMoney(price)
                  if (v === undefined) {
                    notify('Prix invalide.')
                    setPrice(moneyToInput(value.unitPrice))
                  } else if (v !== value.unitPrice && !set({ ...value, unitPrice: v })) setPrice(moneyToInput(value.unitPrice))
                }}
                onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              />
            </div>
          )}
        </>
      )}
      <p className="hint" data-testid={`${id}-area`}>
        Surface : {formatArea(area)}
        {work && <> · {amount === null ? 'prix à renseigner' : formatMoney(amount)}</>}
      </p>
    </fieldset>
  )
}
