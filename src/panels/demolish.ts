/** Casser un mur depuis le plan, le panneau ou la 3D : même chemin partout. */
import { demolishWall, needsBearingWarning, restoreWall } from '../core/costs'
import { getWall } from '../core/walls'
import { useEditorStore } from '../store/editorStore'
import { useProjectStore } from '../store/projectStore'

/**
 * Demande de casser un mur. Casser est une action du projet : on passe d'abord en vue Projet.
 * Un mur porteur ou inconnu attend la confirmation de l'avertissement (docs/SPEC.md).
 */
export function requestDemolish(wallId: string): void {
  const editor = useEditorStore.getState()
  const p = useProjectStore.getState().project
  const w = p && getWall(p, wallId)
  if (!p || !w) return
  if (w.status === 'demolished') return editor.notify('Ce mur est déjà cassé. Pour l’annuler, choisis « Restaurer ».')
  if (w.status === 'new') return editor.notify('Ce mur a été ajouté dans le projet : pour le retirer, supprime-le plutôt que de le casser.')
  if (editor.view === 'existing') {
    editor.setView('project')
    editor.notify('Passage en vue Projet : casser un mur fait partie des travaux.')
  }
  if (needsBearingWarning(p, wallId)) editor.setConfirmDemolish(wallId)
  else confirmDemolish(wallId)
}

/** Casse le mur après confirmation, en une seule action annulable (mur + ligne de travaux). */
export function confirmDemolish(wallId: string): void {
  const editor = useEditorStore.getState()
  editor.setConfirmDemolish(null)
  const r = useProjectStore.getState().apply((p) => demolishWall(p, wallId))
  if (!r.ok) return editor.notify(r.reason)
  editor.select({ kind: 'wall', id: wallId })
}

export function requestRestore(wallId: string): void {
  const editor = useEditorStore.getState()
  const r = useProjectStore.getState().apply((p) => restoreWall(p, wallId))
  if (!r.ok) editor.notify(r.reason)
}
