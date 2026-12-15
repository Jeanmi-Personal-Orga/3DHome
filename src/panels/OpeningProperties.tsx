import { formatLength } from '../core/format'
import { deleteOpening, updateOpening, type OpeningKind } from '../core/openings'
import type { Opening } from '../core/schema'
import { getWall, wallLength } from '../core/walls'
import { useEditorStore } from '../store/editorStore'
import { useProjectStore } from '../store/projectStore'
import { LengthField, reason } from './fields'

const KINDS: { value: OpeningKind; label: string }[] = [
  { value: 'door', label: 'Porte' },
  { value: 'window', label: 'Fenêtre' },
  { value: 'passage', label: 'Passage (sans porte)' },
]

export function OpeningProperties({ opening: o }: { opening: Opening }) {
  const project = useProjectStore((s) => s.project)!
  const apply = useProjectStore((s) => s.apply)
  const { select } = useEditorStore.getState()
  const unit = project.settings.displayUnit
  const wall = getWall(project, o.wallId)!
  const length = Math.floor(wallLength(project, wall))
  const title = KINDS.find((k) => k.value === o.kind)!.label.split(' ')[0]
  const upd = (patch: Parameters<typeof updateOpening>[2]) => reason(apply((p) => updateOpening(p, o.id, patch)))

  return (
    <section aria-labelledby="opening-props-title" className="panel-section">
      <h2 id="opening-props-title">
        {title} {o.id}
      </h2>
      <p className="hint">
        Sur le mur {wall.id} ({formatLength(length, unit)}). Glisse-la sur le plan pour la déplacer le long du mur.
      </p>
      <div className="field">
        <label htmlFor="opening-kind">Type</label>
        <select id="opening-kind" value={o.kind} onChange={(e) => upd({ kind: e.target.value as OpeningKind, sill: e.target.value === 'window' ? o.sill : 0 })}>
          {KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </select>
      </div>
      <LengthField id="opening-width" label="Largeur" mm={o.width} unit={unit} onCommit={(v) => upd({ width: v })} />
      <LengthField id="opening-height" label="Hauteur" mm={o.height} unit={unit} onCommit={(v) => upd({ height: v })} />
      {o.kind === 'window' && <LengthField id="opening-sill" label="Allège (hauteur sous la fenêtre)" mm={o.sill} unit={unit} allowZero onCommit={(v) => upd({ sill: v })} />}
      <LengthField id="opening-offset" label="Distance depuis l’extrémité du mur" mm={o.offset} unit={unit} allowZero onCommit={(v) => upd({ offset: v })} />
      {o.kind === 'door' && (
        <div className="row">
          <button type="button" className="btn" onClick={() => upd({ side: o.side === 1 ? -1 : 1 })}>
            Ouvrir de l’autre côté
          </button>
          <button type="button" className="btn" onClick={() => upd({ hinge: o.hinge === 'start' ? 'end' : 'start' })}>
            Changer la charnière
          </button>
        </div>
      )}
      <div className="row">
        <button
          type="button"
          className="btn btn-danger"
          onClick={() => {
            if (apply((p) => deleteOpening(p, o.id)).ok) select(null)
          }}
        >
          Supprimer
        </button>
      </div>
    </section>
  )
}
