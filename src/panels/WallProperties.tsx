import { useEffect, useState } from 'react'
import { formatLength, lengthToInput, parseLength, type LengthUnit } from '../core/format'
import type { Wall, WallStructure } from '../core/schema'
import { deleteWall, setWallLength, updateWall, wallLength } from '../core/walls'
import { useEditorStore } from '../store/editorStore'
import { useProjectStore } from '../store/projectStore'

const STRUCTURES: { value: WallStructure; label: string }[] = [
  { value: 'unknown', label: 'Inconnu' },
  { value: 'bearing', label: 'Porteur' },
  { value: 'non-bearing', label: 'Non porteur' },
]

/** Champ de longueur : saisie dans l'unité du réglage, validée à Entrée ou en quittant le champ. */
function LengthField({
  id,
  label,
  mm,
  unit,
  onCommit,
}: {
  id: string
  label: string
  mm: number
  unit: LengthUnit
  onCommit: (mm: number) => string | null
}) {
  const [text, setText] = useState(lengthToInput(mm, unit))
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setText(lengthToInput(mm, unit))
    setError(null)
  }, [mm, unit])
  const commit = () => {
    const v = parseLength(text, unit)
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

export function WallProperties({ wall }: { wall: Wall }) {
  const project = useProjectStore((s) => s.project)!
  const apply = useProjectStore((s) => s.apply)
  const { select, setTool } = useEditorStore.getState()
  const unit = project.settings.displayUnit
  const length = Math.round(wallLength(project, wall))
  const res = (r: { ok: boolean; reason?: string }) => (r.ok ? null : (r.reason ?? 'Action impossible.'))

  return (
    <section aria-labelledby="wall-props-title" className="panel-section" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <h2 id="wall-props-title">Mur {wall.id}</h2>
      <p className="hint">Longueur sur l’axe : {formatLength(length, unit)}</p>
      <LengthField id="wall-length" label="Longueur" mm={length} unit={unit} onCommit={(v) => res(apply((p) => setWallLength(p, wall.id, v)))} />
      <LengthField id="wall-thickness" label="Épaisseur" mm={wall.thickness} unit={unit} onCommit={(v) => res(apply((p) => updateWall(p, wall.id, { thickness: v })))} />
      <LengthField id="wall-height" label="Hauteur" mm={wall.height} unit={unit} onCommit={(v) => res(apply((p) => updateWall(p, wall.id, { height: v })))} />
      <div className="field">
        <label htmlFor="wall-structure">Structure</label>
        <select
          id="wall-structure"
          value={wall.structure}
          onChange={(e) => apply((p) => updateWall(p, wall.id, { structure: e.target.value as WallStructure }))}
        >
          {STRUCTURES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <span className="help">Dans le doute, laisse « Inconnu ». L’application ne peut pas savoir si un mur est porteur.</span>
      </div>
      <div className="row">
        <button type="button" className="btn" onClick={() => setTool('split')}>
          Couper
        </button>
        <button
          type="button"
          className="btn btn-danger"
          onClick={() => {
            if (apply((p) => deleteWall(p, wall.id)).ok) select(null)
          }}
        >
          Supprimer
        </button>
      </div>
      <p className="hint">« Supprimer » corrige une erreur de dessin. Pour casser un mur pendant les travaux, l’outil Casser arrivera à l’étape 4.</p>
    </section>
  )
}
