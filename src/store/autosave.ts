/**
 * Sauvegarde automatique une seconde après la dernière modification.
 * « Enregistré » ne s'affiche qu'après la réponse du serveur (docs/DONNEES.md).
 */
import { create } from 'zustand'
import { api, ApiError } from '../api'
import type { Project } from '../core/schema'
import { useProjectStore } from './projectStore'

export const SAVE_DELAY_MS = 1000

export type SaveStatus = { kind: 'saved' } | { kind: 'pending' } | { kind: 'saving' } | { kind: 'error'; message: string }

export const useSaveStatus = create<{ status: SaveStatus }>(() => ({ status: { kind: 'saved' } }))
const setStatus = (status: SaveStatus) => useSaveStatus.setState({ status })

let timer: ReturnType<typeof setTimeout> | null = null
let inFlight: Promise<void> | null = null
let lastSaved: Project | null = null

const stamp = (p: Project): Project => ({ ...p, updatedAt: new Date().toISOString() })

async function saveNow(): Promise<void> {
  if (inFlight) await inFlight
  const project = useProjectStore.getState().project
  if (!project || project === lastSaved) return
  setStatus({ kind: 'saving' })
  inFlight = (async () => {
    try {
      await api.save(stamp(project))
      lastSaved = project
      // D'autres changements ont pu arriver pendant l'envoi.
      setStatus(useProjectStore.getState().project === project ? { kind: 'saved' } : { kind: 'pending' })
    } catch (e) {
      setStatus({ kind: 'error', message: e instanceof ApiError ? e.message : 'Enregistrement impossible.' })
    }
  })()
  await inFlight
  inFlight = null
  if (useProjectStore.getState().project !== lastSaved && useSaveStatus.getState().status.kind === 'pending') schedule()
}

function schedule() {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    void saveNow()
  }, SAVE_DELAY_MS)
}

/** À appeler juste après l'ouverture d'un projet : il est déjà sur le disque. */
export function markLoaded(p: Project | null) {
  lastSaved = p
  if (timer) clearTimeout(timer)
  timer = null
  setStatus({ kind: 'saved' })
}

export function retrySave() {
  void saveNow()
}

export function hasUnsavedChanges(): boolean {
  const p = useProjectStore.getState().project
  return !!p && p !== lastSaved
}

/** Dernière chance : la page se ferme alors qu'il reste des changements. */
export function flushOnExit() {
  const p = useProjectStore.getState().project
  if (!p || p === lastSaved) return
  void api.save(stamp(p), true).catch(() => {})
}

useProjectStore.subscribe((s, prev) => {
  if (s.project === prev.project || !s.project) return
  if (prev.project && prev.project.id !== s.project.id) return // changement de projet : géré par markLoaded
  if (s.project === lastSaved) {
    // Annuler jusqu'à l'état déjà enregistré : rien à envoyer.
    if (timer) clearTimeout(timer)
    timer = null
    if (!inFlight) setStatus({ kind: 'saved' })
    return
  }
  setStatus({ kind: 'pending' })
  schedule()
})
