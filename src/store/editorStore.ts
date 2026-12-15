/** État de l'interface : outil, sélection, tracé en cours. Jamais enregistré, jamais dans l'historique. */
import { create } from 'zustand'
import type { Vec } from '../core/geometry'

export type Tool = 'select' | 'wall' | 'split'

export type Selection = { kind: 'wall'; id: string } | null

type EditorState = {
  tool: Tool
  selection: Selection
  /** Point de départ du mur en cours de tracé. */
  draftFrom: Vec | null
  /** Longueur tapée au clavier pendant le tracé. */
  typed: string
  /** Épaisseur des prochains murs, en mm. */
  newWallThickness: number
  message: { text: string; id: number } | null
  setTool: (t: Tool) => void
  select: (s: Selection) => void
  setDraft: (from: Vec | null) => void
  setTyped: (t: string) => void
  setNewWallThickness: (mm: number) => void
  notify: (text: string) => void
  clearMessage: () => void
  reset: () => void
}

let messageId = 0

export const useEditorStore = create<EditorState>((set) => ({
  tool: 'select',
  selection: null,
  draftFrom: null,
  typed: '',
  newWallThickness: 200,
  message: null,
  setTool: (tool) => set({ tool, draftFrom: null, typed: '' }),
  select: (selection) => set({ selection }),
  setDraft: (draftFrom) => set({ draftFrom, typed: '' }),
  setTyped: (typed) => set({ typed }),
  setNewWallThickness: (newWallThickness) => set({ newWallThickness }),
  notify: (text) => set({ message: { text, id: ++messageId } }),
  clearMessage: () => set({ message: null }),
  reset: () => set({ tool: 'select', selection: null, draftFrom: null, typed: '', message: null }),
}))
