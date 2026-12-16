import { useEffect, useRef, useState } from 'react'
import { lengthToInput, parseLength, type LengthUnit } from '../core/format'

/**
 * Texte modifiable lié à une valeur du projet. N'enregistre que ce que l'utilisateur a tapé, et toujours sur
 * l'élément qu'il était en train de modifier : la fonction d'enregistrement est retenue au moment de la frappe.
 * Sans cela, valider puis cliquer sur un autre objet (le champ perd alors le focus) réécrivait l'ancien texte
 * sur l'objet nouvellement sélectionné.
 */
export function useEditable(source: string) {
  const [text, setText] = useState(source)
  const pending = useRef<((text: string) => void) | null>(null)
  useEffect(() => {
    setText(source)
    pending.current = null
  }, [source])
  return {
    text,
    /** Saisie : `save` est la fonction qui enregistrera ce texte, prise au moment de la frappe. */
    edit: (t: string, save: (text: string) => void) => {
      setText(t)
      pending.current = save
    },
    /** Enregistre la saisie en cours, s'il y en a une. */
    commit: () => {
      const save = pending.current
      pending.current = null
      save?.(text)
    },
    /** Abandonne la saisie et réaffiche la valeur du projet. */
    reset: () => {
      pending.current = null
      setText(source)
    },
  }
}

/** Champ de longueur : saisie dans l'unité du réglage, validée à Entrée ou en quittant le champ. */
export function LengthField({
  id,
  label,
  mm,
  unit,
  allowZero = false,
  signed = false,
  onCommit,
}: {
  id: string
  label: string
  mm: number
  unit: LengthUnit
  allowZero?: boolean
  /** Accepte une valeur négative (« -2,7 ») et zéro : hauteur d'un sous-sol. */
  signed?: boolean
  onCommit: (mm: number) => string | null
}) {
  const field = useEditable(lengthToInput(mm, unit))
  const [error, setError] = useState<string | null>(null)
  useEffect(() => setError(null), [mm, unit])
  const save = (input: string) => {
    const negative = signed && /^\s*-/.test(input)
    const text = negative ? input.replace(/^\s*-/, '') : input
    const read = (allowZero || signed) && /^\s*0([.,]0*)?\s*$/.test(text) ? 0 : parseLength(text, unit)
    const v = read !== null && negative ? -read : read
    if (v === null) {
      setError('Longueur invalide.')
      return
    }
    if (v === mm) return setError(null)
    const reason = onCommit(v)
    setError(reason)
    if (reason) field.reset()
  }
  return (
    <div className={`field${error ? ' has-error' : ''}`}>
      <label htmlFor={id}>
        {label} ({unit})
      </label>
      <input
        id={id}
        inputMode="decimal"
        value={field.text}
        onChange={(e) => field.edit(e.target.value, save)}
        onBlur={field.commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') field.commit()
          if (e.key === 'Escape') {
            field.reset()
            setError(null)
            ;(e.target as HTMLInputElement).blur()
          }
        }}
      />
      {error && <span className="error">{error}</span>}
    </div>
  )
}

export const reason = (r: { ok: boolean; reason?: string }) => (r.ok ? null : (r.reason ?? 'Action impossible.'))

/**
 * Champ couleur. L'aperçu suit le sélecteur, mais le projet n'est modifié qu'à sa fermeture (événement natif `change`) :
 * une seule entrée dans l'historique. `onReset` propose de revenir à la couleur par défaut.
 */
export function ColorField({
  id,
  label,
  color,
  fallback,
  onCommit,
  onReset,
}: {
  id: string
  label: string
  color: string | null
  fallback: string
  onCommit: (color: string) => void
  onReset?: () => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  const commit = useRef(onCommit)
  useEffect(() => {
    commit.current = onCommit
  })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const change = () => commit.current(el.value)
    el.addEventListener('change', change)
    return () => el.removeEventListener('change', change)
  }, [])
  // Champ non contrôlé : on le remet à jour quand la couleur du projet change (annuler, autre objet…).
  useEffect(() => {
    if (ref.current) ref.current.value = color ?? fallback
  }, [color, fallback])
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="row">
        <input ref={ref} id={id} type="color" className="color-input" defaultValue={color ?? fallback} data-testid={id} />
        {onReset && color !== null && (
          <button type="button" className="btn" onClick={onReset}>
            Couleur par défaut
          </button>
        )}
      </div>
    </div>
  )
}
