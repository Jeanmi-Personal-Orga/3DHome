/**
 * État du projet ouvert. Le projet JSON est la seule source de vérité (règle 1).
 * Chaque action réussie = une entrée d'historique ; annuler/rétablir via zundo.
 */
import { create } from 'zustand'
import { temporal } from 'zundo'
import { hasWallChanges } from '../core/costs'
import type { Project } from '../core/schema'
import type { Result } from '../core/walls'
import { useEditorStore } from './editorStore'

/** docs/INTERFACE.md : la vue Existant est en lecture seule une fois qu'un mur a été démoli ou ajouté. */
export const EXISTING_READ_ONLY = 'La vue Existant est en lecture seule depuis qu’un mur a été cassé ou ajouté. Passe en vue Projet pour modifier.'

/** Vue Existant figée ? */
export function isExistingLocked(p: Project | null = useProjectStore.getState().project): boolean {
  return !!p && useEditorStore.getState().view === 'existing' && hasWallChanges(p)
}

type ProjectState = {
  project: Project | null
  /** Remplace le projet sans créer d'historique (ouverture). */
  load: (p: Project | null) => void
  /**
   * Applique une opération pure du cœur. Renvoie la raison du refus, ou null si tout va bien.
   * `anyView` : réglage du projet (nom, unités, prix, plan de fond), permis même quand la vue Existant est figée.
   */
  apply: <T>(op: (p: Project) => Result<T>, options?: { anyView?: boolean }) => { ok: true; value: T } | { ok: false; reason: string }
}

export const useProjectStore = create<ProjectState>()(
  temporal(
    (set, get) => ({
      project: null,
      load: (project) => {
        set({ project })
        useProjectStore.temporal.getState().clear()
      },
      apply: (op, options) => {
        const current = get().project
        if (!current) return { ok: false, reason: 'Aucun projet ouvert.' }
        if (!options?.anyView && isExistingLocked(current)) return { ok: false, reason: EXISTING_READ_ONLY }
        const r = op(current)
        if (!r.ok) return r
        set({ project: r.project })
        return { ok: true, value: r.value }
      },
    }),
    { partialize: (s) => ({ project: s.project }), limit: 200 },
  ),
)

export const history = {
  undo: () => useProjectStore.temporal.getState().undo(),
  redo: () => useProjectStore.temporal.getState().redo(),
  /** Pendant un glisser : les états intermédiaires ne vont pas dans l'historique. */
  beginGesture: () => {
    const before = useProjectStore.getState().project
    useProjectStore.temporal.getState().pause()
    return {
      end: () => {
        const after = useProjectStore.getState().project
        if (after === before) {
          useProjectStore.temporal.getState().resume()
          return
        }
        useProjectStore.setState({ project: before })
        useProjectStore.temporal.getState().resume()
        useProjectStore.setState({ project: after })
      },
    }
  },
}
