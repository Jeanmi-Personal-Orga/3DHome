/** État de l'interface : outil, sélection, tracé en cours. Jamais enregistré, jamais dans l'historique. */
import { create } from 'zustand'
import type { Vec } from '../core/geometry'
import type { ViewKind } from '../core/rooms'

export type Tool = 'select' | 'wall' | 'door' | 'window' | 'split' | 'measure' | 'calibrate'

export type Selection =
  | { kind: 'wall'; id: string }
  | { kind: 'opening'; id: string }
  | { kind: 'room'; key: string; at: Vec }
  | null

/** Vue affichée. Le choix Existant / Projet arrive à l'étape 4 ; d'ici là on trace l'existant. */
export const CURRENT_VIEW: ViewKind = 'existing'

type EditorState = {
  tool: Tool
  selection: Selection
  /** Point de départ du mur en cours de tracé. */
  draftFrom: Vec | null
  /** Longueur tapée au clavier pendant le tracé. */
  typed: string
  /** Épaisseur des prochains murs, en mm. */
  newWallThickness: number
  /** Outil Mesurer : 0, 1 ou 2 points. Rien n'est enregistré. */
  measure: Vec[]
  /** Mise à l'échelle : 0, 1 ou 2 points cliqués sur l'image. */
  calibration: Vec[]
  message: { text: string; id: number } | null
  setTool: (t: Tool) => void
  select: (s: Selection) => void
  setDraft: (from: Vec | null) => void
  setTyped: (t: string) => void
  setNewWallThickness: (mm: number) => void
  setMeasure: (pts: Vec[]) => void
  setCalibration: (pts: Vec[]) => void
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
  measure: [],
  calibration: [],
  message: null,
  setTool: (tool) => set({ tool, draftFrom: null, typed: '', measure: [], calibration: [], ...(tool === 'calibrate' ? { selection: null } : {}) }),
  select: (selection) => set({ selection }),
  setDraft: (draftFrom) => set({ draftFrom, typed: '' }),
  setTyped: (typed) => set({ typed }),
  setNewWallThickness: (newWallThickness) => set({ newWallThickness }),
  setMeasure: (measure) => set({ measure }),
  setCalibration: (calibration) => set({ calibration }),
  notify: (text) => set({ message: { text, id: ++messageId } }),
  clearMessage: () => set({ message: null }),
  reset: () => set({ tool: 'select', selection: null, draftFrom: null, typed: '', measure: [], calibration: [], message: null }),
}))
