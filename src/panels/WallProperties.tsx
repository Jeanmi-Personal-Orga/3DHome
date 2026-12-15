import { formatLength } from '../core/format'
import { LengthField, reason as res } from './fields'
import type { Wall, WallStructure } from '../core/schema'
import { deleteWall, setWallLength, updateWall, wallLength } from '../core/walls'
import { useEditorStore } from '../store/editorStore'
import { useProjectStore } from '../store/projectStore'

const STRUCTURES: { value: WallStructure; label: string }[] = [
  { value: 'unknown', label: 'Inconnu' },
  { value: 'bearing', label: 'Porteur' },
  { value: 'non-bearing', label: 'Non porteur' },
]

export function WallProperties({ wall }: { wall: Wall }) {
  const project = useProjectStore((s) => s.project)!
  const apply = useProjectStore((s) => s.apply)
  const { select, setTool } = useEditorStore.getState()
  const unit = project.settings.displayUnit
  const length = Math.round(wallLength(project, wall))

  return (
    <section aria-labelledby="wall-props-title" className="panel-section">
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
