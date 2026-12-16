/**
 * Avertissement avant de casser un mur porteur ou de structure inconnue (CLAUDE.md, règle 6).
 * Le texte vient mot pour mot de docs/SPEC.md. L'application ne dit jamais qu'un mur est sans risque.
 */
import { useEffect, useRef } from 'react'
import { getWall } from '../core/walls'
import { useEditorStore } from '../store/editorStore'
import { useProjectStore } from '../store/projectStore'
import { confirmDemolish } from './demolish'

export const BEARING_WARNING =
  'Ce mur est peut-être porteur. Le casser sans étude peut mettre le bâtiment et ses occupants en danger. Fais vérifier sa structure, et la présence de gaines, d’eau, d’électricité ou d’amiante, par un professionnel avant tout travail. En copropriété, une autorisation peut aussi être nécessaire. Le prix indiqué ici n’inclut pas ces vérifications.'

export function DemolishDialog() {
  const wallId = useEditorStore((s) => s.confirmDemolish)
  const project = useProjectStore((s) => s.project)
  const ref = useRef<HTMLDialogElement>(null)
  const wall = wallId && project ? getWall(project, wallId) : undefined

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (wall && !d.open) d.showModal()
    if (!wall && d.open) d.close()
  }, [wall])

  const cancel = () => useEditorStore.getState().setConfirmDemolish(null)

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby="demolish-title"
      aria-describedby="demolish-warning"
      onCancel={(e) => {
        e.preventDefault()
        cancel()
      }}
      data-testid="demolish-dialog"
    >
      {wall && (
        <>
          <h2 id="demolish-title">Casser le mur {wall.id} ?</h2>
          <p className="dialog-meta">Structure indiquée : {wall.structure === 'bearing' ? 'porteur' : 'inconnue'}</p>
          <p id="demolish-warning" className="warning" role="alert">
            {BEARING_WARNING}
          </p>
          {wall.structure === 'bearing' && (
            <p className="dialog-meta">Aucun prix n’est proposé pour un mur porteur : la ligne de travaux sera créée avec « prix à renseigner ».</p>
          )}
          <div className="row">
            <button type="button" className="btn" onClick={cancel} autoFocus>
              Annuler
            </button>
            <button type="button" className="btn btn-primary btn-warning" onClick={() => confirmDemolish(wall.id)}>
              J’ai compris, casser ce mur
            </button>
          </div>
        </>
      )}
    </dialog>
  )
}
