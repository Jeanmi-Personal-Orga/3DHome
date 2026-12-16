/**
 * Niveaux du logement (docs/INTERFACE.md, « Niveaux ») : passer de l'un à l'autre, en ajouter, régler le niveau affiché.
 * Tout passe par des opérations pures du cœur : annulables, enregistrées comme le reste du projet.
 */
import { addLevel, copyWallsFrom, isLevelEmpty, levelBelow, levelList, levelView, removeLevel, updateLevel } from '../core/levels'
import { formatLength } from '../core/format'
import { MAIN_LEVEL_ID } from '../core/schema'
import { useEditorStore } from '../store/editorStore'
import { useProjectStore } from '../store/projectStore'
import { LengthField, reason, useEditable } from './fields'

export function LevelsSection() {
  const doc = useProjectStore((s) => s.doc)!
  const levelId = useProjectStore((s) => s.levelId)
  const { applyDoc, setLevel } = useProjectStore.getState()
  const { notify, select } = useEditorStore.getState()
  const levels = levelList(doc)
  const current = levels.find((l) => l.id === levelId)!
  const below = levelBelow(doc, levelId)
  const unit = doc.settings.displayUnit
  const empty = isLevelEmpty(doc, levelId)
  const canCopy = !!below && levelView(doc, levelId).walls.length === 0
  const name = useEditable(current.name)

  const go = (id: string) => {
    select(null)
    setLevel(id)
  }
  const saveName = (text: string) => {
    if (text.trim() === current.name) return name.reset()
    const r = applyDoc((p) => updateLevel(p, levelId, { name: text }))
    if (!r.ok) {
      notify(r.reason)
      name.reset()
    }
  }

  return (
    <div className="levels">
      <ul className="level-list" aria-label="Niveaux, du plus haut au plus bas">
        {[...levels].reverse().map((l) => (
          <li key={l.id}>
            <button type="button" className="btn tool" aria-pressed={l.id === levelId} onClick={() => go(l.id)} data-testid={`level-${l.id}`}>
              <span>{l.name}</span>
              <span className="level-elevation">{l.elevation === 0 ? 'sol à 0' : `sol à ${formatLength(l.elevation, unit)}`}</span>
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="btn"
        data-testid="level-add"
        onClick={() => {
          select(null)
          const r = applyDoc(
            (p) => addLevel(p),
            (v) => v.levelId,
          )
          if (!r.ok) notify(r.reason)
        }}
      >
        + Ajouter un niveau
      </button>

      <h3 className="level-current">Niveau affiché</h3>
      <div className="field">
        <label htmlFor="level-name">Nom</label>
        <input
          id="level-name"
          data-testid="level-name"
          value={name.text}
          onChange={(e) => name.edit(e.target.value, saveName)}
          onBlur={name.commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') name.commit()
            if (e.key === 'Escape') name.reset()
          }}
        />
      </div>
      <LengthField id="level-elevation" label="Hauteur du sol" mm={current.elevation} unit={unit} signed onCommit={(mm) => reason(applyDoc((p) => updateLevel(p, levelId, { elevation: mm })))} />
      <p className="hint">Par rapport au sol du niveau principal ; négative pour un sous-sol. Elle place le niveau en 3D.</p>
      {canCopy && (
        <button
          type="button"
          className="btn"
          data-testid="level-copy-walls"
          title="Mêmes murs que l’état existant du niveau du dessous, à modifier ensuite"
          onClick={() => {
            const r = useProjectStore.getState().applyDoc((p) => copyWallsFrom(p, levelId, below.id))
            if (r.ok) notify(`${r.value.walls} murs repris de « ${below.name} ».`)
            else notify(r.reason)
          }}
        >
          Reprendre les murs de « {below.name} »
        </button>
      )}
      {levelId !== MAIN_LEVEL_ID && (
        <button
          type="button"
          className="btn btn-danger"
          data-testid="level-remove"
          title="Supprimer ce niveau et tout ce qu’il contient"
          onClick={() => {
            if (!empty && !window.confirm(`Supprimer le niveau « ${current.name} » et tout ce qu’il contient ? (Annuler avec Ctrl+Z reste possible.)`)) return
            select(null)
            const r = applyDoc(
              (p) => removeLevel(p, levelId),
              () => below?.id ?? MAIN_LEVEL_ID,
            )
            if (!r.ok) notify(r.reason)
          }}
        >
          Supprimer
        </button>
      )}
      <p className="hint">Page précédente / Page suivante : niveau du dessus ou du dessous.</p>
    </div>
  )
}
