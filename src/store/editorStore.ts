/** État de l'interface : outil, sélection, tracé en cours. Jamais enregistré, jamais dans l'historique. */
import { create } from 'zustand'
import type { Vec } from '../core/geometry'
import type { Band } from '../core/detect'
import type { ViewKind } from '../core/rooms'
import type { FittingKind, Product, RunKind } from '../core/schema'

export type Tool = 'select' | 'wall' | 'door' | 'window' | 'split' | 'demolish' | 'measure' | 'calibrate' | 'place' | 'fitting' | 'run'

/** Ce que l'outil Poser met sur le plan au prochain clic. */
export type Placing = { kind: 'catalog'; key: string } | { kind: 'library'; product: Product } | { kind: 'set'; key: string } | { kind: 'product'; productId: string }

export type Selection =
  | { kind: 'wall'; id: string }
  | { kind: 'opening'; id: string }
  | { kind: 'room'; key: string; at: Vec }
  | { kind: 'item'; id: string }
  | { kind: 'fitting'; id: string }
  | { kind: 'run'; id: string }
  | null


/** Affichage de la zone centrale (docs/INTERFACE.md). */
export type Layout = '2d' | '3d' | 'split'

/** Caméra 3D : vue d'ensemble qui tourne autour du plan, ou vue intérieure à hauteur d'œil. */
export type CameraMode = { kind: 'orbit' } | { kind: 'inside'; at: Vec }

type EditorState = {
  tool: Tool
  /** État affiché : Existant (avant travaux) ou Projet (après travaux). */
  view: ViewKind
  /** Mur en attente de confirmation avant d'être cassé (avertissement mur porteur). */
  confirmDemolish: string | null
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
  /** Tracé des murs : à la main, ou en s'appuyant sur l'image de fond (étape 6). */
  wallMode: 'manual' | 'auto'
  /** Murs lus sur l'image, en pixels de l'image, en attente d'acceptation. `null` : aucune détection en cours. */
  proposals: Band[] | null
  /** Mur proposé sélectionné (indice dans `proposals`). */
  selectedProposal: number | null
  /** Accepter les murs proposés perce aussi les ouvertures lues sur l'image. */
  proposalOpenings: boolean
  /** Objet ou ensemble en attente de pose (outil Poser). */
  placing: Placing | null
  /** Type posé par l'outil « Électricité et eau ». */
  fittingKind: FittingKind
  /** Type tracé par l'outil Tracé (gaine, alimentation, évacuation). */
  runKind: RunKind
  /** Sommets du tracé en cours. Rien n'est enregistré avant la fin du tracé. */
  runDraft: Vec[]
  message: { text: string; id: number } | null
  setTool: (t: Tool) => void
  setFittingKind: (k: FittingKind) => void
  setRunKind: (k: RunKind) => void
  setRunDraft: (pts: Vec[]) => void
  setLayout: (l: Layout) => void
  setWallMode: (m: 'manual' | 'auto') => void
  setProposals: (bands: Band[] | null) => void
  selectProposal: (i: number | null) => void
  setProposalOpenings: (v: boolean) => void
  /** Choisir un objet du catalogue : outil Poser, vue Projet (les meubles n'existent que dans le projet). */
  startPlacing: (p: Placing) => void
  setView: (v: ViewKind) => void
  setConfirmDemolish: (wallId: string | null) => void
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
  view: 'existing',
  confirmDemolish: null,
  layout: '2d',
  camera: { kind: 'orbit' },
  hideNearWalls: true,
  selection: null,
  draftFrom: null,
  typed: '',
  newWallThickness: 200,
  measure: [],
  calibration: [],
  wallMode: 'manual',
  proposals: null,
  selectedProposal: null,
  proposalOpenings: true,
  placing: null,
  fittingKind: 'socket',
  runKind: 'electric',
  runDraft: [],
  message: null,
  setTool: (tool) =>
    set({ tool, draftFrom: null, typed: '', measure: [], calibration: [], runDraft: [], ...(tool === 'place' ? {} : { placing: null }), ...(tool === 'calibrate' ? { selection: null } : {}) }),
  setFittingKind: (fittingKind) => set({ fittingKind, tool: 'fitting', draftFrom: null, typed: '', measure: [], calibration: [], placing: null, runDraft: [] }),
  setRunKind: (runKind) => set({ runKind, tool: 'run', draftFrom: null, typed: '', measure: [], calibration: [], placing: null, runDraft: [] }),
  setRunDraft: (runDraft) => set({ runDraft }),
  startPlacing: (placing) =>
    set((s) => ({ tool: 'place', placing, draftFrom: null, typed: '', measure: [], calibration: [], selection: null, ...(s.view === 'project' ? {} : { view: 'project' as const }) })),
  select: (selection) => set({ selection, ...(selection ? { selectedProposal: null } : {}) }),
  setWallMode: (wallMode) => set({ wallMode }),
  setProposals: (proposals) => set({ proposals: proposals && proposals.length ? proposals : null, selectedProposal: null }),
  setProposalOpenings: (proposalOpenings) => set({ proposalOpenings }),
  selectProposal: (selectedProposal) => set({ selectedProposal, ...(selectedProposal !== null ? { selection: null } : {}) }),
  setLayout: (layout) => set({ layout }),
  // Changer d'état efface la sélection : un mur cassé ou ajouté n'existe pas dans l'autre vue.
  setView: (view) => set({ view, selection: null, draftFrom: null, typed: '', runDraft: [] }),
  setConfirmDemolish: (confirmDemolish) => set({ confirmDemolish }),
  setCamera: (camera) => set({ camera }),
  setHideNearWalls: (hideNearWalls) => set({ hideNearWalls }),
  setDraft: (draftFrom) => set({ draftFrom, typed: '' }),
  setTyped: (typed) => set({ typed }),
  setNewWallThickness: (newWallThickness) => set({ newWallThickness }),
  setMeasure: (measure) => set({ measure }),
  setCalibration: (calibration) => set({ calibration }),
  notify: (text) => set({ message: { text, id: ++messageId } }),
  clearMessage: () => set({ message: null }),
  reset: () => set({ tool: 'select', view: 'existing', confirmDemolish: null, layout: '2d', camera: { kind: 'orbit' }, selection: null, draftFrom: null, typed: '', measure: [], calibration: [], placing: null, proposals: null, selectedProposal: null, message: null, runDraft: [] }),
}))
