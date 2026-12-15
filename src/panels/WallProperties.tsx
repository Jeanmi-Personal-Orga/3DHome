import { formatLength } from '../core/format'
import { ColorField, LengthField, reason as res } from './fields'
import type { Wall, WallStructure } from '../core/schema'
import { deleteWall, setWallLength, updateWall, wallLength } from '../core/walls'
import { useEditorStore } from '../store/editorStore'
import { useProjectStore } from '../store/projectStore'
import { requestDemolish, requestRestore } from './demolish'

const STATUS_LABELS: Record<Wall['status'], string> = {
  existing: 'Existant',
  demolished: 'Démoli (cassé dans le projet)',
  new: 'Nouveau (ajouté dans le projet)',
}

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
      <p className="hint">
        État : <strong data-testid="wall-status">{STATUS_LABELS[wall.status]}</strong>
        <br />
        Longueur sur l’axe : {formatLength(length, unit)}
      </p>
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
      <ColorField
        id="wall-color"
        label="Couleur des faces (3D)"
        color={wall.color}
        fallback="#f3f1ed"
        onCommit={(c) => apply((p) => updateWall(p, wall.id, { color: c }))}
        onReset={() => apply((p) => updateWall(p, wall.id, { color: null }))}
      />
      <div className="row">
        {wall.status === 'existing' && (
          <button type="button" className="btn" onClick={() => requestDemolish(wall.id)}>
            Casser
          </button>
        )}
        {wall.status === 'demolished' && (
          <button type="button" className="btn" onClick={() => requestRestore(wall.id)}>
            Restaurer
          </button>
        )}
        {wall.status !== 'demolished' && (
          <button type="button" className="btn" onClick={() => setTool('split')}>
            Couper
          </button>
        )}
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
      <p className="hint">
        « Casser » prévoit une démolition : le mur reste en pointillés sur le plan et une ligne de travaux est ajoutée au budget. « Supprimer » corrige
        seulement une erreur de dessin. Pour ne casser qu’une partie du mur, coupe-le d’abord.
      </p>
    </section>
  )
}
