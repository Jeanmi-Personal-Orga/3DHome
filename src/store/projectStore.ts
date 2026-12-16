/**
 * État du projet ouvert. Le projet JSON est la seule source de vérité (règle 1).
 * Chaque action réussie = une entrée d'historique ; annuler/rétablir via zundo.
 */
import { create } from 'zustand'
import { temporal } from 'zundo'
import { hasWallChanges } from '../core/costs'
import { getLevel, levelView, mergeLevel } from '../core/levels'
import { MAIN_LEVEL_ID, type Project } from '../core/schema'
import type { Result } from '../core/walls'
import { useEditorStore } from './editorStore'

/** docs/INTERFACE.md : la vue Existant est en lecture seule une fois qu'un mur a été démoli ou ajouté. */
export const EXISTING_READ_ONLY = 'La vue Existant est en lecture seule depuis qu’un mur a été cassé ou ajouté. Passe en vue Projet pour modifier.'

/** Vue Existant figée ? */
export function isExistingLocked(p: Project | null = useProjectStore.getState().project): boolean {
  return !!p && useEditorStore.getState().view === 'existing' && hasWallChanges(p)
}

type Outcome<T> = { ok: true; value: T } | { ok: false; reason: string }

type ProjectState = {
  /** Le niveau affiché, vu comme un projet ordinaire (`levelView`) : c'est lui que l'éditeur dessine et modifie. */
  project: Project | null
  /** Le projet complet, tous niveaux : c'est lui qui est enregistré. */
  doc: Project | null
  /** Niveau affiché. Il fait partie de l'historique : annuler ramène au niveau du changement annulé. */
  levelId: string
  /** Remplace le projet sans créer d'historique (ouverture) ; affiche le niveau principal. */
  load: (p: Project | null) => void
  /**
   * Applique une opération pure du cœur au niveau affiché. Renvoie la raison du refus, ou la valeur.
   * `anyView` : réglage du projet (nom, unités, prix, plan de fond), permis même quand la vue Existant est figée.
   */
  apply: <T>(op: (p: Project) => Result<T>, options?: { anyView?: boolean }) => Outcome<T>
  /** Applique une opération au projet complet (ajouter, renommer, supprimer un niveau…), puis affiche `levelId` si donné. */
  applyDoc: <T>(op: (p: Project) => Result<T>, levelId?: (value: T) => string) => Outcome<T>
  /** Change de niveau affiché, sans entrée d'historique. */
  setLevel: (levelId: string) => void
}

export const useProjectStore = create<ProjectState>()(
  temporal(
    (set, get) => ({
      project: null,
      doc: null,
      levelId: MAIN_LEVEL_ID,
      load: (project) => {
        set({ project, doc: project, levelId: MAIN_LEVEL_ID })
        useProjectStore.temporal.getState().clear()
      },
      apply: (op, options) => {
        const { project: current, doc, levelId } = get()
        if (!current || !doc) return { ok: false, reason: 'Aucun projet ouvert.' }
        if (!options?.anyView && isExistingLocked(current)) return { ok: false, reason: EXISTING_READ_ONLY }
        const r = op(current)
        if (!r.ok) return r
        const next = mergeLevel(doc, levelId, r.project)
        set({ doc: next, project: levelView(next, levelId) })
        return { ok: true, value: r.value }
      },
      applyDoc: (op, target) => {
        const doc = get().doc
        if (!doc) return { ok: false, reason: 'Aucun projet ouvert.' }
        const r = op(doc)
        if (!r.ok) return r
        const wanted = target ? target(r.value) : get().levelId
        const levelId = getLevel(r.project, wanted) ? wanted : MAIN_LEVEL_ID
        set({ doc: r.project, levelId, project: levelView(r.project, levelId) })
        return { ok: true, value: r.value }
      },
      setLevel: (levelId) => {
        const doc = get().doc
        if (!doc || levelId === get().levelId || !getLevel(doc, levelId)) return
        const t = useProjectStore.temporal.getState()
        t.pause()
        set({ levelId, project: levelView(doc, levelId) })
        t.resume()
      },
    }),
    { partialize: (s) => ({ project: s.project, doc: s.doc, levelId: s.levelId }), limit: 200 },
  ),
)

export const history = {
  undo: () => useProjectStore.temporal.getState().undo(),
  redo: () => useProjectStore.temporal.getState().redo(),
  /** Pendant un glisser : les états intermédiaires ne vont pas dans l'historique. */
  beginGesture: () => {
    const snapshot = () => {
      const { project, doc, levelId } = useProjectStore.getState()
      return { project, doc, levelId }
    }
    const before = snapshot()
    useProjectStore.temporal.getState().pause()
    return {
      end: () => {
        const after = snapshot()
        if (after.doc === before.doc) {
          useProjectStore.temporal.getState().resume()
          return
        }
        useProjectStore.setState(before)
        useProjectStore.temporal.getState().resume()
        useProjectStore.setState(after)
      },
    }
  },
}
