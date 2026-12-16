/**
 * Bibliothèque de produits partagée entre les projets. Elle n'est pas dans le projet ni dans son historique :
 * chaque changement est enregistré tout de suite sur le serveur local (data/library.json).
 */
import { create } from 'zustand'
import { api, ApiError } from '../api'
import { addToLibrary, removeFromLibrary, type Library, type ProductFields } from '../core/library'
import type { Product } from '../core/schema'
import { useEditorStore } from './editorStore'

type LibraryState = {
  library: Library | null
  /** Bibliothèque illisible ou serveur absent : affichée, jamais écrasée. */
  error: string | null
  load: () => Promise<void>
  add: (products: (Product | ProductFields)[]) => Promise<{ added: number; skipped: number } | null>
  remove: (id: string) => Promise<void>
}

let saving: Promise<unknown> = Promise.resolve()

export const useLibraryStore = create<LibraryState>()((set, get) => {
  /** Enregistre une nouvelle version ; en cas d'échec, revient à la précédente et le dit. */
  const save = async (next: Library) => {
    const before = get().library
    set({ library: next })
    const run = saving.then(() => api.saveLibrary(next))
    saving = run.catch(() => undefined)
    try {
      await run
      return true
    } catch (e) {
      set({ library: before })
      useEditorStore.getState().notify(`Bibliothèque non enregistrée : ${e instanceof ApiError ? e.message : 'erreur inconnue'}`)
      return false
    }
  }

  return {
    library: null,
    error: null,
    load: async () => {
      try {
        set({ library: await api.getLibrary(), error: null })
      } catch (e) {
        set({ library: null, error: e instanceof ApiError ? e.message : 'Bibliothèque illisible.' })
      }
    },
    add: async (products) => {
      const lib = get().library
      if (!lib) {
        useEditorStore.getState().notify(get().error ?? 'Bibliothèque pas encore chargée.')
        return null
      }
      const r = addToLibrary(lib, products)
      if (r.added.length === 0) return { added: 0, skipped: r.skipped }
      return (await save(r.library)) ? { added: r.added.length, skipped: r.skipped } : null
    },
    remove: async (id) => {
      const lib = get().library
      if (lib) await save(removeFromLibrary(lib, id))
    },
  }
})
