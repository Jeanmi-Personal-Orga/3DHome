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

/** Affichage de la zone centrale (docs/INTERFACE.md). */
export type Layout = '2d' | '3d' | 'split'

/** Caméra 3D : vue d'ensemble qui tourne autour du plan, ou vue intérieure à hauteur d'œil. */
export type CameraMode = { kind: 'orbit' } | { kind: 'inside'; at: Vec }

type EditorState = {
  tool: Tool
  layout: Layout
  camera: CameraMode
  /** Vue d'ensemble : cacher les murs entre la caméra et le centre de la vue. */
  hideNearWalls: boolean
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
  setLayout: (l: Layout) => void
  setCamera: (c: CameraMode) => void
  setHideNearWalls: (v: boolean) => void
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
  layout: '2d',
  camera: { kind: 'orbit' },
  hideNearWalls: true,
  selection: null,
  draftFrom: null,
  typed: '',
  newWallThickness: 200,
  measure: [],
  calibration: [],
  message: null,
  setTool: (tool) => set({ tool, draftFrom: null, typed: '', measure: [], calibration: [], ...(tool === 'calibrate' ? { selection: null } : {}) }),
  select: (selection) => set({ selection }),
  setLayout: (layout) => set({ layout }),
  setCamera: (camera) => set({ camera }),
  setHideNearWalls: (hideNearWalls) => set({ hideNearWalls }),
  setDraft: (draftFrom) => set({ draftFrom, typed: '' }),
  setTyped: (typed) => set({ typed }),
  setNewWallThickness: (newWallThickness) => set({ newWallThickness }),
  setMeasure: (measure) => set({ measure }),
  setCalibration: (calibration) => set({ calibration }),
  notify: (text) => set({ message: { text, id: ++messageId } }),
  clearMessage: () => set({ message: null }),
  reset: () => set({ tool: 'select', layout: '2d', camera: { kind: 'orbit' }, selection: null, draftFrom: null, typed: '', measure: [], calibration: [], message: null }),
}))
