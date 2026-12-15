import { useEffect, useState } from 'react'
import { lengthToInput, parseLength, type LengthUnit } from '../core/format'

/** Champ de longueur : saisie dans l'unité du réglage, validée à Entrée ou en quittant le champ. */
export function LengthField({
  id,
  label,
  mm,
  unit,
  allowZero = false,
  onCommit,
}: {
  id: string
  label: string
  mm: number
  unit: LengthUnit
  allowZero?: boolean
  onCommit: (mm: number) => string | null
}) {
  const [text, setText] = useState(lengthToInput(mm, unit))
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setText(lengthToInput(mm, unit))
    setError(null)
  }, [mm, unit])
  const commit = () => {
    const v = allowZero && /^\s*0([.,]0*)?\s*$/.test(text) ? 0 : parseLength(text, unit)
    if (v === null) {
      setError('Longueur invalide.')
      return
    }
    if (v === mm) return
    const reason = onCommit(v)
    setError(reason)
    if (reason) setText(lengthToInput(mm, unit))
  }
  return (
    <div className={`field${error ? ' has-error' : ''}`}>
      <label htmlFor={id}>
        {label} ({unit})
      </label>
      <input
        id={id}
        inputMode="decimal"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
          if (e.key === 'Escape') {
            setText(lengthToInput(mm, unit))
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
