/** Éditeur SVG du plan. Tout est dérivé du projet ; la vue ne stocke aucune géométrie (règle 1). */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { add, cross, dist, leftNormal, normalize, projectOnSegment, scale, sub, type Vec } from '../core/geometry'
import { computeOutlines } from '../core/outline'
import { formatArea, formatLength, parseLength } from '../core/format'
import { OPENING_DEFAULTS, addOpening, moveOpening, offsetAlongWall, sideOfWall } from '../core/openings'
import { shownFloor } from '../core/finishes'
import { computeRooms, freeEnds, wallsOfView } from '../core/rooms'
import { pointAtDistance, snapPoint } from '../core/snap'
import { addWall, getNode, moveNode, openingRange, splitWall } from '../core/walls'
import type { Item, Opening, Product, Project, Wall } from '../core/schema'
import { catalogItem } from '../core/catalog'
import { placeLibraryProduct } from '../core/library'
import { footprint, itemConflicts, moveItem, placeCatalogItem, placeProduct, placeSet, productOf, snapItem } from '../core/furniture'
import { history, useProjectStore } from '../store/projectStore'
import { useEditorStore } from '../store/editorStore'
import { requestDemolish } from '../panels/demolish'
import { useImageSize } from './useImageSize'
import { useImageWalls } from './imageWalls'
import { snapToImage, toPlan } from '../core/detect'
import { autoTracing } from '../panels/WallTracing'
import { useChoicePreference, usePreference } from '../ui/usePreference'
import { addFitting, fittingsOfView, moveFitting, placeOnWall } from '../core/fittings'
import { FittingShape } from './FittingShape'
import { RunShape } from './RunShape'
import { addRun, moveRunPoint, runsOfView, snapRunPoint } from '../core/runs'
import { DEFAULT_GRID_STEP, GRID_LABELS, GRID_STEPS, gridLines } from './grid'
import { levelBelow, levelView } from '../core/levels'

type View = { scale: number; ox: number; oy: number } // px par mm, décalage en px
const SNAP_PX = 10
const MIN_SCALE = 0.005
const MAX_SCALE = 2
const PLAN_BG = '#fbfbfa'

const isTyping = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
}

export const toPath = (poly: Vec[]) => poly.map((v, i) => `${i ? 'L' : 'M'}${v.x} ${v.y}`).join(' ') + ' Z'

function fitView(p: Project, w: number, h: number, image: { w: number; h: number } | null): View {
  const pts: Vec[] = p.nodes.map((n) => ({ x: n.x, y: n.y }))
  if (p.background && image) {
    const bg = p.background
    pts.push({ x: bg.x, y: bg.y }, { x: bg.x + image.w * bg.mmPerPixel, y: bg.y + image.h * bg.mmPerPixel })
  }
  if (pts.length === 0 || w === 0 || h === 0) return { scale: 0.08, ox: w / 2, oy: h / 2 }
  const xs = pts.map((n) => n.x)
  const ys = pts.map((n) => n.y)
  const minX = Math.min(...xs) - 500
  const maxX = Math.max(...xs) + 500
  const minY = Math.min(...ys) - 500
  const maxY = Math.max(...ys) + 500
  const s = Math.min(MAX_SCALE, (w * 0.85) / (maxX - minX || 1), (h * 0.85) / (maxY - minY || 1))
  return { scale: s, ox: w / 2 - ((minX + maxX) / 2) * s, oy: h / 2 - ((minY + maxY) / 2) * s }
}

type Drag =
  | { kind: 'node'; nodeId: string; end: () => void }
  | { kind: 'opening'; id: string; grab: number; end: () => void }
  | { kind: 'background'; from: Vec; start: Vec; end: () => void }
  | { kind: 'item'; id: string; grab: Vec; end: () => void }
  | { kind: 'fitting'; id: string; grab: Vec; end: () => void }
  | { kind: 'runPoint'; id: string; index: number; end: () => void }

export function PlanView() {
  const project = useProjectStore((s) => s.project)!
  const apply = useProjectStore((s) => s.apply)
  const tool = useEditorStore((s) => s.tool)
  const viewKind = useEditorStore((s) => s.view)
  const fittingKind = useEditorStore((s) => s.fittingKind)
  const selection = useEditorStore((s) => s.selection)
  const draftFrom = useEditorStore((s) => s.draftFrom)
  const runKind = useEditorStore((s) => s.runKind)
  const runDraft = useEditorStore((s) => s.runDraft)
  const typed = useEditorStore((s) => s.typed)
  const measure = useEditorStore((s) => s.measure)
  const calibration = useEditorStore((s) => s.calibration)
  const message = useEditorStore((s) => s.message)
  const placing = useEditorStore((s) => s.placing)
  const wallMode = useEditorStore((s) => s.wallMode)
  const proposals = useEditorStore((s) => s.proposals)
  const selectedProposal = useEditorStore((s) => s.selectedProposal)
  const { select, setDraft, setTyped, notify, clearMessage, setMeasure, setCalibration } = useEditorStore.getState()

  const wrapRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [view, setView] = useState<View | null>(null)
  const [cursor, setCursor] = useState<Vec | null>(null)
  const [alt, setAlt] = useState(false)
  const [hoverWall, setHoverWall] = useState<string | null>(null)
  const [spaceDown, setSpaceDown] = useState(false)
  const [panning, setPanning] = useState(false)
  const panRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null)
  const dragRef = useRef<Drag | null>(null)
  // Quadrillage de 1 m : préférence d'affichage, hors projet et hors historique.
  const [grid, setGrid] = usePreference('plan:grid', true)
  const [gridStep, setGridStep] = useChoicePreference('plan:grid-step', GRID_STEPS, DEFAULT_GRID_STEP)
  // Niveau du dessous en transparence, pour tracer par-dessus : murs de son état Projet (ce qui sera réellement dessous).
  const [showBelow, setShowBelow] = usePreference('plan:level-below', true)
  const doc = useProjectStore((s) => s.doc)
  const levelId = useProjectStore((s) => s.levelId)
  const below = useMemo(() => (doc ? levelBelow(doc, levelId) : undefined), [doc, levelId])
  const belowShapes = useMemo(() => {
    if (!doc || !below) return null
    const v = levelView(doc, below.id)
    const ids = new Set(wallsOfView(v, 'project').map((w) => w.id))
    const o = computeOutlines(v, (w) => ids.has(w.id))
    return [...o.walls.values(), ...o.hubs]
  }, [doc, below])

  const bg = project.background
  const imageUrl = bg ? `/api/images/${bg.imageId}` : null
  const imageSize = useImageSize(imageUrl)

  // Tracé automatique : murs lus sur l'image, en mm sur le plan (l'image peut avoir bougé depuis la lecture).
  const autoMode = tool === 'wall' && wallMode === 'auto' && autoTracing(project).ok
  const detection = useImageWalls(autoMode && bg ? bg.imageId : null)
  const imagePlanWalls = useMemo(() => (bg && detection?.ok ? toPlan(detection.bands, bg) : []), [bg, detection])
  const proposedWalls = useMemo(() => (bg && proposals ? toPlan(proposals, bg) : []), [bg, proposals])

  // Taille de la zone, puis cadrage initial sur le plan (après chargement de l'image de fond).
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setSize({ w: entry.contentRect.width, h: entry.contentRect.height })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    if (!view && size.w > 0 && (!bg || imageSize)) setView(fitView(project, size.w, size.h, imageSize))
  }, [size, view, project, bg, imageSize])
  // Changement d'affichage (2D, 2D+3D) : la zone change de largeur, on recadre quand sa nouvelle taille est connue.
  const layout = useEditorStore((s) => s.layout)
  const fittedLayout = useRef(layout)
  const refitPending = useRef(false)
  useEffect(() => {
    if (fittedLayout.current !== layout) {
      fittedLayout.current = layout
      refitPending.current = true
    }
  }, [layout])
  useEffect(() => {
    if (!refitPending.current || size.w === 0) return
    refitPending.current = false
    setView(fitView(project, size.w, size.h, imageSize))
    // Seule la nouvelle taille déclenche ce recadrage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size])
  // Nouvelle image de fond : on recadre pour la voir en entier.
  const fittedImage = useRef(bg?.imageId ?? null)
  useEffect(() => {
    if (!bg || !imageSize || fittedImage.current === bg.imageId) return
    fittedImage.current = bg.imageId
    setView(fitView(project, size.w, size.h, imageSize))
  }, [bg, imageSize, project, size])

  const v = view ?? { scale: 0.08, ox: 0, oy: 0 }
  const tolerance = SNAP_PX / v.scale
  /** Un meuble s'accroche à un mur dès qu'il en est à moins de 30 px à l'écran (et au moins 15 cm). */
  const placeTolerance = Math.max(150, 30 / v.scale)

  const toMm = useCallback(
    (clientX: number, clientY: number): Vec => {
      const r = svgRef.current!.getBoundingClientRect()
      return { x: (clientX - r.left - v.ox) / v.scale, y: (clientY - r.top - v.oy) / v.scale }
    },
    [v.ox, v.oy, v.scale],
  )

  const visibleWalls = useMemo(() => wallsOfView(project, viewKind), [project, viewKind])
  const outlines = useMemo(() => {
    const ids = new Set(visibleWalls.map((w) => w.id))
    return computeOutlines(project, (w) => ids.has(w.id))
  }, [project, visibleWalls])
  // Vue Projet : les murs cassés restent visibles en pointillés rouges, avec leur forme d'avant travaux.
  const demolished = useMemo(() => {
    if (viewKind !== 'project') return []
    const walls = project.walls.filter((w) => w.status === 'demolished')
    if (walls.length === 0) return []
    const before = computeOutlines(project, (w) => w.status !== 'new')
    return walls.flatMap((w) => {
      const poly = before.walls.get(w.id)
      return poly ? [{ wall: w, poly }] : []
    })
  }, [project, viewKind])
  const rooms = useMemo(() => computeRooms(project, viewKind), [project, viewKind])
  // Meubles : seulement dans la vue Projet (docs/INTERFACE.md).
  const items = viewKind === 'project' ? project.items : []
  const conflicts = useMemo(() => (viewKind === 'project' ? itemConflicts(project) : new Set<string>()), [project, viewKind])
  // Extrémité libre signalée, sauf si elle vient d'un mur cassé exprès (vue Projet).
  const looseEnd = useMemo(() => {
    const broken = new Set(viewKind === 'project' ? project.walls.filter((w) => w.status === 'demolished').flatMap((w) => [w.a, w.b]) : [])
    return freeEnds(project, viewKind).find((e) => Number.isFinite(e.gap) && !broken.has(e.nodeId)) ?? null
  }, [project, viewKind])

  // Point visé par les outils Mur et Mesurer, avec accrochage.
  const snapFrom = tool === 'wall' ? draftFrom : tool === 'measure' && measure.length === 1 ? measure[0]! : null
  /**
   * Accrochage du tracé : nœuds et murs déjà tracés d'abord ; en mode Automatique, ensuite l'axe des murs de l'image,
   * avec l'épaisseur du trait.
   */
  const snapAt = useCallback(
    (pt: Vec, from: Vec | undefined, noSnap: boolean): { point: Vec; kind: string; thickness?: number } => {
      const s = snapPoint(project, pt, { from, tolerance, disabled: noSnap })
      if (!autoMode || noSnap || s.kind === 'node' || s.kind === 'wall') return s
      const img = snapToImage(imagePlanWalls, pt, tolerance)
      return img ? { point: img.point, kind: 'image', thickness: img.thickness } : s
    },
    [project, tolerance, autoMode, imagePlanWalls],
  )
  const snap = useMemo(() => {
    if ((tool !== 'wall' && tool !== 'measure') || !cursor) return null
    return snapAt(cursor, snapFrom ?? undefined, alt)
  }, [tool, cursor, snapFrom, alt, snapAt])
  const typedLength = typed ? parseLength(typed, project.settings.displayUnit) : null
  const target: Vec | null =
    tool === 'wall' && draftFrom && cursor && typedLength ? pointAtDistance(draftFrom, cursor, typedLength, !alt) : (snap?.point ?? null)

  const commitPoint = useCallback(
    (pt: Vec) => {
      if (!draftFrom) {
        setDraft(pt)
        return
      }
      // Rejoindre un mur ou un nœud déjà dessiné (fermer une pièce, finir une cloison) termine le tracé.
      const joinsExisting = snapPoint(project, pt, { tolerance: 1 }).kind !== 'free'
      const r = apply((p) =>
        addWall(p, draftFrom, pt, {
          thickness: useEditorStore.getState().newWallThickness,
          height: p.settings.wallHeight,
          // Un mur tracé en vue Projet est un mur nouveau (travaux) ; en vue Existant, il décrit l'existant.
          status: useEditorStore.getState().view === 'project' ? 'new' : 'existing',
          structure: 'unknown',
        }),
      )
      if (!r.ok) {
        if (dist(draftFrom, pt) >= 1) notify(r.reason)
        return
      }
      setDraft(joinsExisting ? null : pt)
    },
    [draftFrom, apply, setDraft, notify, project],
  )

  // Outil Tracé : sommet visé (accroché), fin du tracé.
  const runSnap = useMemo(() => {
    if (tool !== 'run' || !cursor) return null
    return snapRunPoint(project, viewKind, cursor, runDraft.at(-1) ?? null, tolerance, alt)
  }, [tool, cursor, project, viewKind, runDraft, tolerance, alt])
  const finishRun = useCallback(() => {
    const st = useEditorStore.getState()
    const pts = st.runDraft
    st.setRunDraft([])
    if (pts.length < 2) return
    const r = apply((p) => addRun(p, st.runKind, pts, st.view))
    if (!r.ok) return notify(r.reason)
    select({ kind: 'run', id: r.value.runId })
  }, [apply, notify, select])

  // Clavier propre au plan : longueur tapée, Entrée, Échap, espace (déplacer la vue), Alt.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAlt(true)
      if (isTyping(e)) return
      if (e.key === ' ') {
        setSpaceDown(true)
        e.preventDefault()
        return
      }
      const st = useEditorStore.getState()
      if (st.tool === 'run' && st.runDraft.length && e.key === 'Enter') {
        finishRun()
        e.preventDefault()
        return
      }
      if (st.tool === 'wall' && st.draftFrom) {
        if (/^[0-9.,]$/.test(e.key) && !e.ctrlKey && !e.metaKey) {
          setTyped(st.typed + e.key)
          e.preventDefault()
          return
        }
        if (e.key === 'Backspace' && st.typed) {
          setTyped(st.typed.slice(0, -1))
          e.preventDefault()
          return
        }
        if (e.key === 'Enter' && target) {
          commitPoint(target)
          e.preventDefault()
          return
        }
      }
      if (e.key === 'Escape') {
        if (st.tool === 'place') st.setTool('select')
        else if (st.typed) setTyped('')
        else if (st.draftFrom) setDraft(null)
        else if (st.runDraft.length) st.setRunDraft([])
        else if (st.measure.length) setMeasure([])
        else if (st.calibration.length) setCalibration([])
        else if (st.selectedProposal !== null) st.selectProposal(null)
        else select(null)
      }
    }
    const up = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAlt(false)
      if (e.key === ' ') setSpaceDown(false)
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [target, commitPoint, setTyped, setDraft, select, setMeasure, setCalibration, finishRun])

  // Molette : zoom autour du curseur (écouteur non passif pour bloquer le défilement de la page).
  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const px = e.clientX - r.left
      const py = e.clientY - r.top
      setView((c) => {
        if (!c) return c
        const s = Math.min(MAX_SCALE, Math.max(MIN_SCALE, c.scale * Math.exp(-e.deltaY * 0.0015)))
        return { scale: s, ox: px - ((px - c.ox) / c.scale) * s, oy: py - ((py - c.oy) / c.scale) * s }
      })
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])

  // Message temporaire.
  useEffect(() => {
    if (!message) return
    const t = setTimeout(clearMessage, 5000)
    return () => clearTimeout(t)
  }, [message, clearMessage])

  const attr = (e: ReactPointerEvent, name: string) => (e.target as Element).closest(`[${name}]`)?.getAttribute(name) ?? null

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    const pt = toMm(e.clientX, e.clientY)
    setAlt(e.altKey)
    if (e.button === 1 || (e.button === 0 && spaceDown)) {
      panRef.current = { x: e.clientX, y: e.clientY, ox: v.ox, oy: v.oy }
      setPanning(true)
      svgRef.current!.setPointerCapture(e.pointerId)
      e.preventDefault()
      return
    }
    if (e.button !== 0) return
    const capture = () => svgRef.current!.setPointerCapture(e.pointerId)

    const proposal = attr(e, 'data-proposal')
    if (proposal !== null && tool !== 'wall') {
      useEditorStore.getState().selectProposal(Number(proposal))
      return
    }
    switch (tool) {
      case 'place': {
        if (!placing) return
        const opts = { tolerance: placeTolerance, disabled: e.altKey }
        const r =
          placing.kind === 'set'
            ? apply((p) => placeSet(p, placing.key, pt, opts))
            : placing.kind === 'library'
              ? apply((p) => placeLibraryProduct(p, placing.product, pt, opts))
              : apply((p) => (placing.kind === 'catalog' ? placeCatalogItem(p, placing.key, pt, opts) : placeProduct(p, placing.productId, pt, opts)))
        if (!r.ok) return notify(r.reason)
        const ids = 'itemIds' in r.value ? r.value.itemIds : [r.value.itemId]
        useEditorStore.getState().setTool('select')
        select(ids.length === 1 ? { kind: 'item', id: ids[0]! } : null)
        if (ids.length > 1) notify(`${ids.length} objets posés. Chacun se déplace ensuite séparément.`)
        return
      }
      case 'wall': {
        // Le point vient du clic lui-même, pas de la dernière position affichée (qui peut avoir un temps de retard).
        if (draftFrom && typedLength) return commitPoint(pointAtDistance(draftFrom, pt, typedLength, !e.altKey))
        const s = snapAt(pt, draftFrom ?? undefined, e.altKey)
        // Mur suivi sur l'image : son épaisseur devient celle du mur tracé (modifiable dans le panneau).
        if (s.thickness) useEditorStore.getState().setNewWallThickness(s.thickness)
        commitPoint(s.point)
        return
      }
      case 'measure': {
        const p = snapPoint(project, pt, { from: measure.length === 1 ? measure[0] : undefined, tolerance, disabled: e.altKey }).point
        setMeasure(measure.length === 1 ? [measure[0]!, p] : [p])
        return
      }
      case 'calibrate': {
        if (!bg) return notify('Importe d’abord une image de plan.')
        setCalibration(calibration.length === 1 ? [calibration[0]!, pt] : [pt])
        return
      }
      case 'door':
      case 'window': {
        const wallId = attr(e, 'data-wall-id')
        if (!wallId) return notify('Clique sur un mur pour y poser une ' + (tool === 'door' ? 'porte.' : 'fenêtre.'))
        const r = apply((p) => addOpening(p, wallId, tool, offsetAlongWall(p, wallId, pt), sideOfWall(p, wallId, pt)))
        if (!r.ok) notify(r.reason)
        else select({ kind: 'opening', id: r.value.openingId })
        return
      }
      case 'run': {
        const st = useEditorStore.getState()
        const last = st.runDraft.at(-1) ?? null
        const s = snapRunPoint(project, viewKind, pt, last, tolerance, e.altKey)
        // Second clic d'un double-clic, au même endroit : rien à ajouter.
        if (last && dist(last, s.point) < 1) return
        st.setRunDraft([...st.runDraft, s.point])
        return
      }
      case 'fitting': {
        const r = apply((p) => addFitting(p, fittingKind, pt, viewKind))
        if (!r.ok) return notify(r.reason)
        select({ kind: 'fitting', id: r.value.fittingId })
        return
      }
      case 'demolish': {
        const wallId = attr(e, 'data-wall-id')
        if (!wallId) return notify('Clique sur un mur pour le casser.')
        requestDemolish(wallId)
        return
      }
      case 'split': {
        const wallId = attr(e, 'data-wall-id')
        if (!wallId) return
        const r = apply((p) => splitWall(p, wallId, pt))
        if (!r.ok) notify(r.reason)
        else select({ kind: 'wall', id: wallId })
        return
      }
      case 'select': {
        const nodeId = attr(e, 'data-node-id')
        if (nodeId) {
          dragRef.current = { kind: 'node', nodeId, end: history.beginGesture().end }
          capture()
          return
        }
        const openingId = attr(e, 'data-opening-id')
        if (openingId) {
          const o = project.openings.find((x) => x.id === openingId)!
          select({ kind: 'opening', id: openingId })
          dragRef.current = { kind: 'opening', id: openingId, grab: offsetAlongWall(project, o.wallId, pt) - o.offset, end: history.beginGesture().end }
          capture()
          return
        }
        const runId = attr(e, 'data-run-id')
        const runPoint = attr(e, 'data-run-point')
        if (runId && runPoint !== null) {
          dragRef.current = { kind: 'runPoint', id: runId, index: Number(runPoint), end: history.beginGesture().end }
          capture()
          return
        }
        if (runId) return select({ kind: 'run', id: runId })
        const fittingId = attr(e, 'data-fitting-id')
        if (fittingId) {
          const f = project.fittings.find((x) => x.id === fittingId)!
          select({ kind: 'fitting', id: fittingId })
          dragRef.current = { kind: 'fitting', id: fittingId, grab: sub(pt, f), end: history.beginGesture().end }
          capture()
          return
        }
        const itemId = attr(e, 'data-item-id')
        if (itemId) {
          const it = project.items.find((x) => x.id === itemId)!
          select({ kind: 'item', id: itemId })
          dragRef.current = { kind: 'item', id: itemId, grab: sub(pt, it), end: history.beginGesture().end }
          capture()
          return
        }
        const wallId = attr(e, 'data-wall-id')
        if (wallId) return select({ kind: 'wall', id: wallId })
        const roomKey = attr(e, 'data-room-key')
        if (bg && !bg.locked && attr(e, 'data-background')) {
          dragRef.current = { kind: 'background', from: pt, start: { x: bg.x, y: bg.y }, end: history.beginGesture().end }
          capture()
          select(null)
          return
        }
        select(roomKey ? { kind: 'room', key: roomKey, at: pt } : null)
      }
    }
  }

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (panRef.current) {
      const p = panRef.current
      setView({ scale: v.scale, ox: p.ox + e.clientX - p.x, oy: p.oy + e.clientY - p.y })
      return
    }
    const pt = toMm(e.clientX, e.clientY)
    setCursor(pt)
    if (e.altKey !== alt) setAlt(e.altKey)
    const d = dragRef.current
    if (!d) return
    // Pendant un glisser, un refus (nœud occupé, mur trop court…) laisse simplement l'élément en place.
    if (d.kind === 'node') {
      const s = snapPoint(project, pt, { tolerance, disabled: e.altKey, ignoreNodeId: d.nodeId })
      apply((p) => moveNode(p, d.nodeId, s.point))
    } else if (d.kind === 'item') {
      apply((p) => moveItem(p, d.id, sub(pt, d.grab), { tolerance: placeTolerance, disabled: e.altKey }))
    } else if (d.kind === 'runPoint') {
      // Le sommet s'accroche comme pendant le tracé (points, autres sommets) ; Alt : sans accrochage.
      const others = { ...project, runs: project.runs.filter((r) => r.id !== d.id) }
      const s = snapRunPoint(others, viewKind, pt, null, tolerance, e.altKey)
      apply((p) => moveRunPoint(p, d.id, d.index, s.point))
    } else if (d.kind === 'fitting') {
      // Alt : sans accrochage au mur (comme pour les meubles).
      apply((p) => moveFitting(p, d.id, sub(pt, d.grab), viewKind, e.altKey))
    } else if (d.kind === 'opening') {
      apply((p) => {
        const o = p.openings.find((x) => x.id === d.id)!
        return moveOpening(p, d.id, offsetAlongWall(p, o.wallId, pt) - d.grab)
      })
    } else {
      const x = d.start.x + pt.x - d.from.x
      const y = d.start.y + pt.y - d.from.y
      apply((p) => ({ ok: true, project: { ...p, background: p.background && { ...p.background, x, y } }, value: null }), { anyView: true })
    }
  }

  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (panRef.current) {
      panRef.current = null
      setPanning(false)
    }
    if (dragRef.current) {
      dragRef.current.end()
      dragRef.current = null
    }
    if (svgRef.current?.hasPointerCapture(e.pointerId)) svgRef.current.releasePointerCapture(e.pointerId)
  }

  const onDoubleClick = () => {
    if (tool === 'wall') setDraft(null)
    if (tool === 'run') finishRun()
  }

  const zoomBy = (k: number) =>
    setView((c) => {
      const cur = c ?? v
      const s = Math.min(MAX_SCALE, Math.max(MIN_SCALE, cur.scale * k))
      const cx = size.w / 2
      const cy = size.h / 2
      return { scale: s, ox: cx - ((cx - cur.ox) / cur.scale) * s, oy: cy - ((cy - cur.oy) / cur.scale) * s }
    })

  const selectedWall = selection?.kind === 'wall' ? project.walls.find((w) => w.id === selection.id) : undefined
  const px = (n: number) => n / v.scale // taille écran → mm
  const visible = { x: -v.ox / v.scale, y: -v.oy / v.scale, w: size.w / v.scale, h: size.h / v.scale }
  const unit = project.settings.displayUnit

  // Aperçu de l'ouverture sous le curseur, pour les outils Porte et Fenêtre.
  const fittings = useMemo(() => fittingsOfView(project, viewKind), [project, viewKind])
  const runs = useMemo(() => runsOfView(project, viewKind), [project, viewKind])
  const fittingGhost = useMemo(() => {
    if (tool !== 'fitting' || !cursor) return null
    const { point } = placeOnWall(project, viewKind, fittingKind, cursor)
    return { id: 'ghost', kind: fittingKind, ...point, height: 0, status: viewKind === 'project' ? ('new' as const) : ('existing' as const), price: null }
  }, [tool, cursor, project, viewKind, fittingKind])

  const ghost = useMemo((): { wall: Wall; opening: Opening } | null => {
    if ((tool !== 'door' && tool !== 'window') || !hoverWall || !cursor) return null
    const wall = visibleWalls.find((w) => w.id === hoverWall)
    if (!wall) return null
    const def = OPENING_DEFAULTS[tool]
    const r = openingRange(project, wall)
    if (def.width > r.end - r.start) return null
    const center = offsetAlongWall(project, wall.id, cursor)
    const offset = Math.round(Math.min(Math.max(center - def.width / 2, r.start), r.end - def.width))
    return { wall, opening: { id: 'ghost', wallId: wall.id, kind: tool, offset, ...def, hinge: 'start', side: sideOfWall(project, wall.id, cursor) } }
  }, [tool, hoverWall, cursor, visibleWalls, project])

  // Repère d'accroche pour l'outil Couper.
  const splitMarker = useMemo(() => {
    if (tool !== 'split' || !hoverWall || !cursor) return null
    const w = project.walls.find((x) => x.id === hoverWall)
    if (!w) return null
    const a = getNode(project, w.a)
    const b = getNode(project, w.b)
    const pr = projectOnSegment(cursor, a, b)
    const n = leftNormal(normalize(sub(b, a)))
    const h = w.thickness / 2 + 6 / v.scale
    return { p1: add(pr.point, scale(n, h)), p2: add(pr.point, scale(n, -h)) }
  }, [tool, hoverWall, cursor, project, v.scale])

  const typedScreen =
    draftFrom && cursor && tool === 'wall' && typed ? { left: cursor.x * v.scale + v.ox + 16, top: cursor.y * v.scale + v.oy + 16 } : null

  const measureEnd = measure.length === 2 ? measure[1]! : measure.length === 1 && tool === 'measure' ? (snap?.point ?? null) : null
  const calibEnd = calibration.length === 2 ? calibration[1]! : calibration.length === 1 && tool === 'calibrate' ? cursor : null
  const roomsInteractive = tool === 'select'

  // Aperçu de l'objet ou de l'ensemble à poser, accroché comme il le sera au clic.
  const placeGhost = useMemo((): { poly: Vec[]; front: [Vec, Vec] }[] => {
    if (tool !== 'place' || !placing || !cursor) return []
    const opts = { tolerance: placeTolerance, disabled: alt }
    if (placing.kind === 'set') {
      const r = placeSet(project, placing.key, cursor, opts)
      if (!r.ok) return []
      return r.value.itemIds.map((id) => itemOutline(r.project.items.find((i) => i.id === id)!, productOf(r.project, r.project.items.find((i) => i.id === id)!)))
    }
    const size =
      placing.kind === 'catalog' ? catalogItem(placing.key) : placing.kind === 'library' ? placing.product : project.products.find((x) => x.id === placing.productId)
    if (!size) return []
    const s = snapItem(project, cursor, size, opts)
    const it = { x: s.center.x, y: s.center.y, rotation: s.rotation ?? 0 }
    return [itemOutline(it, size)]
  }, [tool, placing, cursor, project, placeTolerance, alt])

  return (
    <div ref={wrapRef} className={`plan tool-${tool}${panning || spaceDown ? ' panning' : ''}`} data-testid="plan">
      <svg
        ref={svgRef}
        role="application"
        aria-label="Plan 2D"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => setCursor(null)}
        onDoubleClick={onDoubleClick}
        onContextMenu={(e) => e.preventDefault()}
      >
        <g transform={`translate(${v.ox} ${v.oy}) scale(${v.scale})`}>
          {grid && <GridLines visible={visible} scale={v.scale} step={Number(gridStep)} />}

          {/* Plan importé en fond */}
          {bg && imageUrl && imageSize && (
            <image
              href={imageUrl}
              x={bg.x}
              y={bg.y}
              width={imageSize.w * bg.mmPerPixel}
              height={imageSize.h * bg.mmPerPixel}
              opacity={bg.opacity}
              preserveAspectRatio="none"
              data-background={bg.locked ? undefined : 'true'}
              data-testid="background-image"
              style={{ cursor: !bg.locked && tool === 'select' ? 'move' : undefined }}
              pointerEvents={bg.locked ? 'none' : 'auto'}
            />
          )}

          {showBelow && belowShapes && (
            <g className="level-below" pointerEvents="none" data-testid="level-below">
              {belowShapes.map((poly, i) => (
                <path key={i} d={toPath(poly)} />
              ))}
            </g>
          )}

          {/* Sols : teinte du revêtement visible dans la vue (sous la sélection, laisse voir le plan de fond) */}
          <g pointerEvents="none">
            {rooms.map((r) => {
              const floor = shownFloor(project, r, viewKind)
              return floor ? <path key={r.key} d={toPath(r.polygon)} fill={floor.color} fillOpacity={0.55} data-testid="room-floor-fill" data-color={floor.color} /> : null
            })}
          </g>

          {/* Pièces */}
          <g>
            {rooms.map((r) => (
              <path
                key={r.key}
                d={toPath(r.polygon)}
                data-room-key={r.key}
                data-testid="room"
                className={`room-shape${selection?.kind === 'room' && selection.key === r.key ? ' selected' : ''}`}
                pointerEvents={roomsInteractive ? 'auto' : 'none'}
              />
            ))}
          </g>

          {/* Murs */}
          <g>
            {outlines.hubs.map((h, i) => (
              <path key={`hub${i}`} d={toPath(h)} className="wall-shape" />
            ))}
            {demolished.map(({ wall: w, poly }) => (
              <path
                key={w.id}
                d={toPath(poly)}
                className={`wall-shape demolished${selectedWall?.id === w.id ? ' selected' : ''}`}
                data-wall-id={w.id}
                data-testid={`wall-${w.id}`}
                data-status="demolished"
              />
            ))}
            {visibleWalls.map((w) => {
              const poly = outlines.walls.get(w.id)
              if (!poly) return null
              const cls = `wall-shape${w.status === 'new' ? ' new' : ''}${selectedWall?.id === w.id ? ' selected' : hoverWall === w.id && tool !== 'wall' && tool !== 'measure' && tool !== 'calibrate' ? ' hover' : ''}`
              return (
                <path
                  key={w.id}
                  d={toPath(poly)}
                  className={cls}
                  data-wall-id={w.id}
                  data-testid={`wall-${w.id}`}
                  data-status={w.status}
                  onPointerEnter={() => setHoverWall(w.id)}
                  onPointerLeave={() => setHoverWall((h) => (h === w.id ? null : h))}
                />
              )
            })}
          </g>

          {/* Portes et fenêtres */}
          <g pointerEvents={tool === 'select' ? 'auto' : 'none'}>
            {project.openings.map((o) => {
              const w = visibleWalls.find((x) => x.id === o.wallId)
              return w ? (
                <OpeningShape key={o.id} project={project} wall={w} opening={o} selected={selection?.kind === 'opening' && selection.id === o.id} />
              ) : null
            })}
            {ghost && <OpeningShape project={project} wall={ghost.wall} opening={ghost.opening} ghost />}
          </g>

          {/* Meubles (vue Projet) */}
          <g pointerEvents={tool === 'select' ? 'auto' : 'none'}>
            {items.map((i) => (
              <ItemShape
                key={i.id}
                item={i}
                product={productOf(project, i)}
                selected={selection?.kind === 'item' && selection.id === i.id}
                conflict={conflicts.has(i.id)}
                px={px}
              />
            ))}
            {placeGhost.map((g, k) => (
              <g key={k} data-testid="place-ghost" pointerEvents="none">
                <path d={toPath(g.poly)} fill="rgba(47, 93, 80, 0.15)" stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="5 3" vectorEffect="non-scaling-stroke" />
                <line x1={g.front[0].x} y1={g.front[0].y} x2={g.front[1].x} y2={g.front[1].y} stroke="var(--accent)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
              </g>
            ))}
          </g>

          {/* Murs lus sur l'image, en attente d'acceptation : pointillés, jamais confondus avec des murs tracés */}
          <g pointerEvents={tool === 'wall' ? 'none' : 'auto'}>
            {proposedWalls.map((w, i) => {
              const sel = selectedProposal === i
              return (
                <g key={i} data-proposal={i} data-testid="proposal" style={{ cursor: 'pointer' }}>
                  <line x1={w.a.x} y1={w.a.y} x2={w.b.x} y2={w.b.y} stroke={sel ? 'var(--accent)' : '#7c3aed'} strokeOpacity={sel ? 0.45 : 0.22} strokeWidth={w.thickness} />
                  <line
                    x1={w.a.x}
                    y1={w.a.y}
                    x2={w.b.x}
                    y2={w.b.y}
                    stroke={sel ? 'var(--accent)' : '#7c3aed'}
                    strokeWidth={sel ? 3 : 2}
                    strokeDasharray="8 5"
                    vectorEffect="non-scaling-stroke"
                  />
                  {(w.openings ?? []).map((o, k) => {
                    const horizontal = w.a.y === w.b.y
                    const h = w.thickness / 2
                    const x = horizontal ? o.center.x - o.width / 2 : o.center.x - h
                    const y = horizontal ? o.center.y - h : o.center.y - o.width / 2
                    const letter = o.kind === 'door' ? 'P' : o.kind === 'window' ? 'F' : '—'
                    const label = o.kind === 'door' ? 'Porte proposée' : o.kind === 'window' ? 'Fenêtre proposée' : 'Passage proposé'
                    return (
                      <g key={k} data-testid="proposal-opening" data-kind={o.kind}>
                        <title>{label}</title>
                        <rect x={x} y={y} width={horizontal ? o.width : w.thickness} height={horizontal ? w.thickness : o.width} fill="#fff" stroke="#7c3aed" strokeWidth={1.5} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
                        {o.hingePoint && o.swingPoint && (
                          <path
                            d={doorArc(o.hingePoint, o.center, o.swingPoint, o.width)}
                            fill="none"
                            stroke="#7c3aed"
                            strokeWidth={1.5}
                            strokeDasharray="4 3"
                            vectorEffect="non-scaling-stroke"
                          />
                        )}
                        <text x={o.center.x} y={o.center.y} fontSize={Math.max(120, w.thickness)} textAnchor="middle" dominantBaseline="central" fill="#7c3aed" fontWeight={700}>
                          {letter}
                        </text>
                      </g>
                    )
                  })}
                </g>
              )
            })}
          </g>

          {/* Repères « N » (mur nouveau) et « D » (mur démoli) : jamais la couleur seule */}
          <g pointerEvents="none">
            {[...visibleWalls.filter((w) => w.status === 'new'), ...demolished.map((d) => d.wall)].map((w) => {
              const a = getNode(project, w.a)
              const b = getNode(project, w.b)
              const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
              const isNew = w.status === 'new'
              return (
                <g key={`mark-${w.id}`} data-testid={`wall-mark-${w.id}`}>
                  <circle cx={mid.x} cy={mid.y} r={px(9)} fill="#fff" stroke={isNew ? 'var(--new-wall)' : 'var(--error)'} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
                  <text x={mid.x} y={mid.y + px(4.5)} fontSize={px(12)} textAnchor="middle" fontWeight={700} fill={isNew ? 'var(--new-wall)' : 'var(--error)'}>
                    {isNew ? 'N' : 'D'}
                  </text>
                </g>
              )
            })}
          </g>

          {/* Noms et surfaces */}
          <g pointerEvents="none">
            {rooms.map((r) => (
              <g key={r.key} data-testid="room-label">
                <Label at={{ x: r.anchor.x, y: r.anchor.y - px(4) }} size={px(14)} weight={600} muted={!r.label?.name}>
                  {r.label?.name || 'Pièce sans nom'}
                </Label>
                <Label at={{ x: r.anchor.x, y: r.anchor.y + px(14) }} size={px(13)}>
                  {formatArea(r.area)}
                </Label>
              </g>
            ))}
          </g>

          {/* Tracés (gaines, tuyaux), sous les points qu'ils relient */}
          <g pointerEvents={tool === 'select' ? 'auto' : 'none'}>
            {runs.map((r) => (
              <RunShape key={r.id} run={r} px={px} unit={unit} selected={selection?.kind === 'run' && selection.id === r.id} />
            ))}
            {tool === 'run' && (runDraft.length > 0 || runSnap) && (
              <g opacity={0.75} pointerEvents="none" data-testid="run-draft">
                {runDraft.length + (runSnap ? 1 : 0) >= 2 && (
                  <RunShape
                    run={{ kind: runKind, points: runSnap ? [...runDraft, runSnap.point] : runDraft, status: viewKind === 'project' ? 'new' : 'existing', extra: 0 }}
                    px={px}
                    unit={unit}
                    plain
                  />
                )}
                {runSnap && runSnap.kind !== 'free' && (
                  <circle cx={runSnap.point.x} cy={runSnap.point.y} r={px(6)} fill="none" stroke="var(--accent)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
                )}
              </g>
            )}
          </g>

          {/* Points électriques et d'eau (les deux vues ; les déposés restent barrés dans la vue Projet), au-dessus des noms de pièces */}
          <g pointerEvents={tool === 'select' ? 'auto' : 'none'}>
            {fittings.map((f) => (
              <FittingShape key={f.id} fitting={f} px={px} selected={selection?.kind === 'fitting' && selection.id === f.id} />
            ))}
            {fittingGhost && (
              <g opacity={0.6} pointerEvents="none" data-testid="fitting-ghost">
                <FittingShape fitting={fittingGhost} px={px} plain />
              </g>
            )}
          </g>

          {/* Extrémité libre la plus proche d'un autre mur : pièce sans doute pas fermée */}
          {looseEnd && !draftFrom && (() => {
            const n = getNode(project, looseEnd.nodeId)
            return (
              <g pointerEvents="none" data-testid="loose-end">
                <title>Extrémité libre, à {formatLength(Math.round(looseEnd.gap), unit)} d’un autre mur</title>
                <circle cx={n.x} cy={n.y} r={px(9)} fill="#fff" stroke="#b54708" strokeWidth={2} vectorEffect="non-scaling-stroke" />
                <text x={n.x} y={n.y + px(4.5)} fontSize={px(13)} textAnchor="middle" fontWeight={700} fill="#b54708">
                  !
                </text>
              </g>
            )
          })()}

          {/* Mur sélectionné : poignées et structure inconnue */}
          {selectedWall && tool === 'select' && <SelectedWallMarks project={project} wall={selectedWall} px={px} />}

          {/* Repère de coupe */}
          {splitMarker && (
            <line
              x1={splitMarker.p1.x}
              y1={splitMarker.p1.y}
              x2={splitMarker.p2.x}
              y2={splitMarker.p2.y}
              stroke="var(--accent)"
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />
          )}

          {/* Mesure : rien n'est enregistré */}
          {measure.length > 0 && measureEnd && (
            <Dimension from={measure[0]!} to={measureEnd} px={px} color="#7a2e0e" testId="measure" text={formatLength(Math.round(dist(measure[0]!, measureEnd)), unit)} />
          )}

          {/* Mise à l'échelle */}
          {calibration.length > 0 && (
            <g pointerEvents="none" data-testid="calibration">
              {calibEnd && <Dimension from={calibration[0]!} to={calibEnd} px={px} color="var(--accent)" />}
              {calibration.map((c, i) => (
                <circle key={i} cx={c.x} cy={c.y} r={px(5)} fill="var(--accent)" />
              ))}
            </g>
          )}

          {/* Tracé en cours */}
          {(tool === 'wall' || (tool === 'measure' && measure.length !== 1)) && target && (
            <g pointerEvents="none">
              {tool === 'wall' && draftFrom && (
                <>
                  <line
                    x1={draftFrom.x}
                    y1={draftFrom.y}
                    x2={target.x}
                    y2={target.y}
                    stroke="var(--accent)"
                    strokeWidth={useEditorStore.getState().newWallThickness}
                    strokeOpacity={0.35}
                  />
                  <line
                    x1={draftFrom.x}
                    y1={draftFrom.y}
                    x2={target.x}
                    y2={target.y}
                    stroke="var(--accent)"
                    strokeWidth={1.5}
                    strokeDasharray="6 4"
                    vectorEffect="non-scaling-stroke"
                  />
                  {dist(draftFrom, target) > 0 && (
                    <Label at={add(scale(add(draftFrom, target), 0.5), { x: 0, y: -px(14) })} size={px(13)}>
                      {formatLength(Math.round(dist(draftFrom, target)), unit)}
                    </Label>
                  )}
                </>
              )}
              <SnapMark kind={snap?.kind} at={target} px={px} />
            </g>
          )}
          {tool === 'measure' && measure.length === 1 && snap && <SnapMark kind={snap.kind} at={snap.point} px={px} />}
        </g>
      </svg>

      {tool === 'wall' && (
        <div className={`tracing-badge${autoMode ? ' auto' : ''}`} data-testid="tracing-badge">
          {autoMode ? 'Tracé automatique : accroché aux murs de l’image' : 'Tracé manuel'}
        </div>
      )}

      {typedScreen && (
        <div className="typed" style={typedScreen} data-testid="typed-length">
          {typed} {unit}
        </div>
      )}

      <div className="zoom">
        <button className="btn" type="button" onClick={() => zoomBy(1.25)} aria-label="Zoomer">
          +
        </button>
        <button className="btn" type="button" onClick={() => zoomBy(0.8)} aria-label="Dézoomer">
          −
        </button>
        <button className="btn" type="button" onClick={() => setView(fitView(project, size.w, size.h, imageSize))} aria-label="Recentrer le plan">
          ⤢
        </button>
        <button
          className="btn grid-toggle"
          type="button"
          aria-pressed={grid}
          aria-label={grid ? 'Masquer le quadrillage' : 'Afficher le quadrillage'}
          title={grid ? `Masquer le quadrillage (carreaux de ${GRID_LABELS[gridStep]})` : `Afficher le quadrillage (carreaux de ${GRID_LABELS[gridStep]})`}
          onClick={() => setGrid(!grid)}
          data-testid="grid-toggle"
        >
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
            <rect x="2.5" y="2.5" width="15" height="15" rx="1" />
            <path d="M7.5 2.5v15M12.5 2.5v15M2.5 7.5h15M2.5 12.5h15" />
            {!grid && <path d="M3 17L17 3" strokeWidth="2" />}
          </svg>
        </button>
        <select
          className="grid-step"
          value={gridStep}
          disabled={!grid}
          onChange={(e) => setGridStep(e.target.value as typeof gridStep)}
          aria-label="Taille des carreaux du quadrillage"
          title="Taille des carreaux"
          data-testid="grid-step"
        >
          {GRID_STEPS.map((s) => (
            <option key={s} value={s}>
              {GRID_LABELS[s]}
            </option>
          ))}
        </select>
        {below && (
          <button
            className="btn grid-toggle"
            type="button"
            aria-pressed={showBelow}
            aria-label={showBelow ? `Masquer le niveau du dessous (${below.name})` : `Afficher le niveau du dessous (${below.name}) en transparence`}
            title={showBelow ? `Masquer le niveau du dessous (${below.name})` : `Afficher le niveau du dessous (${below.name}) en transparence`}
            onClick={() => setShowBelow(!showBelow)}
            data-testid="level-below-toggle"
          >
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M10 3l7 4-7 4-7-4z" />
              <path d="M3 11l7 4 7-4" strokeDasharray={showBelow ? undefined : '2 2'} />
            </svg>
          </button>
        )}
      </div>

      {project.walls.length === 0 && !draftFrom && !bg && (
        <div className="overlay-hint">
          <p>
            <strong>Le plan est vide.</strong> Importe une image de ton plan depuis le panneau de droite, ou choisis l’outil <strong>Mur</strong>{' '}
            (touche M) et clique pour poser le premier point.
          </p>
        </div>
      )}
      {project.walls.length === 0 && !draftFrom && bg && tool !== 'calibrate' && !message && (
        <div className="overlay-hint at-bottom" data-testid="trace-hint">
          <p>
            <strong>Ton plan est en fond : il reste à tracer les murs par-dessus.</strong> Mets d’abord l’image à l’échelle (panneau de droite), puis
            choisis l’outil <strong>Mur</strong> (touche M). En mode Automatique, les murs de l’image peuvent être détectés pour toi, ou suivis point par
            point. La 3D et les surfaces se construisent à partir de ces murs.
          </p>
        </div>
      )}

      {tool === 'wall' && draftFrom && !typed && (
        <p className="sr-only" aria-live="polite">
          Tape une longueur puis Entrée, ou clique pour poser le point suivant. Échap pour terminer.
        </p>
      )}

      {message && (
        <div className="toast" role="status" key={message.id}>
          {message.text}
        </div>
      )}
    </div>
  )
}

function SnapMark({ kind, at, px }: { kind: string | undefined; at: Vec; px: (n: number) => number }) {
  if (kind === 'image')
    return (
      <path
        d={`M${at.x} ${at.y - px(7)} L${at.x + px(7)} ${at.y} L${at.x} ${at.y + px(7)} L${at.x - px(7)} ${at.y} Z`}
        fill="none"
        stroke="#7c3aed"
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
        pointerEvents="none"
        data-testid="snap-image"
      />
    )
  if (kind === 'node')
    return <circle cx={at.x} cy={at.y} r={px(7)} fill="none" stroke="var(--accent)" strokeWidth={2} vectorEffect="non-scaling-stroke" pointerEvents="none" />
  if (kind === 'wall')
    return (
      <rect
        x={at.x - px(5)}
        y={at.y - px(5)}
        width={px(10)}
        height={px(10)}
        fill="none"
        stroke="var(--accent)"
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
        pointerEvents="none"
      />
    )
  return <circle cx={at.x} cy={at.y} r={px(3)} fill="var(--accent)" pointerEvents="none" />
}

function Dimension({ from, to, px, color, text, testId }: { from: Vec; to: Vec; px: (n: number) => number; color: string; text?: string; testId?: string }) {
  const d = normalize(sub(to, from))
  const n = scale(leftNormal(d), px(6))
  const tick = (p: Vec) => <line x1={p.x - n.x} y1={p.y - n.y} x2={p.x + n.x} y2={p.y + n.y} stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" />
  return (
    <g pointerEvents="none" data-testid={testId}>
      <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      {tick(from)}
      {tick(to)}
      {text && (
        <Label at={add(scale(add(from, to), 0.5), { x: 0, y: -px(10) })} size={px(14)} weight={600} color={color}>
          {text}
        </Label>
      )}
    </g>
  )
}

function Label({
  at,
  size,
  children,
  weight = 500,
  muted = false,
  color,
}: {
  at: Vec
  size: number
  children: React.ReactNode
  weight?: number
  muted?: boolean
  color?: string
}) {
  return (
    <text
      x={at.x}
      y={at.y}
      fontSize={size}
      textAnchor="middle"
      fill={color ?? (muted ? 'var(--text-3)' : 'var(--ink)')}
      stroke="#fff"
      strokeWidth={size / 4}
      paintOrder="stroke"
      fontFamily="var(--font-sans)"
      fontWeight={weight}
      fontStyle={muted ? 'italic' : undefined}
    >
      {children}
    </text>
  )
}

function SelectedWallMarks({ project, wall, px }: { project: Project; wall: Wall; px: (n: number) => number }) {
  const a = getNode(project, wall.a)
  const b = getNode(project, wall.b)
  const mid = scale(add(a, b), 0.5)
  return (
    <g>
      {wall.structure === 'unknown' && (
        <g pointerEvents="none" aria-label="Structure inconnue">
          <circle cx={mid.x} cy={mid.y} r={px(10)} fill="#fff" stroke="var(--ink)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <text x={mid.x} y={mid.y + px(5)} fontSize={px(14)} textAnchor="middle" fontWeight={600} fill="var(--ink)">
            ?
          </text>
        </g>
      )}
      {[a, b].map((n) => (
        <circle
          key={n.id}
          data-node-id={n.id}
          data-testid={`handle-${n.id}`}
          cx={n.x}
          cy={n.y}
          r={px(7)}
          fill="#fff"
          stroke="var(--accent)"
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
          style={{ cursor: 'move' }}
        />
      ))}
    </g>
  )
}

/** `plain` : dessin seul, sans repères d'interaction (impression). */
export function OpeningShape({
  project,
  wall,
  opening: o,
  selected = false,
  ghost = false,
  plain = false,
  background = PLAN_BG,
}: {
  project: Project
  wall: Wall
  opening: Opening
  selected?: boolean
  ghost?: boolean
  plain?: boolean
  background?: string
}) {
  const a = getNode(project, wall.a)
  const b = getNode(project, wall.b)
  const d = normalize(sub(b, a))
  const n = leftNormal(d)
  const start = add(a, scale(d, o.offset))
  const end = add(a, scale(d, o.offset + o.width))
  const h = wall.thickness / 2 + 2
  const gap = [add(start, scale(n, h)), add(end, scale(n, h)), add(end, scale(n, -h)), add(start, scale(n, -h))]
  const color = selected || ghost ? 'var(--accent)' : 'var(--ink)'
  const stroke = { stroke: color, strokeWidth: selected ? 2 : 1.25, vectorEffect: 'non-scaling-stroke' as const, fill: 'none' }
  const face = wall.thickness / 2
  let detail: React.ReactNode
  if (o.kind === 'door') {
    const hinge = o.hinge === 'start' ? start : end
    const jamb = o.hinge === 'start' ? end : start
    const leaf = add(hinge, scale(n, o.side * o.width))
    const sweep = cross(sub(leaf, hinge), sub(jamb, hinge)) > 0 ? 1 : 0
    detail = (
      <>
        {/* Zone de débattement cliquable */}
        <path d={`M${hinge.x} ${hinge.y} L${leaf.x} ${leaf.y} A${o.width} ${o.width} 0 0 ${sweep} ${jamb.x} ${jamb.y} Z`} fill="transparent" stroke="none" />
        <line x1={hinge.x} y1={hinge.y} x2={leaf.x} y2={leaf.y} {...stroke} />
        <path d={`M${leaf.x} ${leaf.y} A${o.width} ${o.width} 0 0 ${sweep} ${jamb.x} ${jamb.y}`} {...stroke} strokeDasharray="4 3" />
      </>
    )
  } else if (o.kind === 'window') {
    const s1 = add(start, scale(n, face))
    const e1 = add(end, scale(n, face))
    const s2 = add(start, scale(n, -face))
    const e2 = add(end, scale(n, -face))
    detail = (
      <>
        <path d={toPath([s1, e1, e2, s2])} {...stroke} />
        <line x1={start.x} y1={start.y} x2={end.x} y2={end.y} {...stroke} />
      </>
    )
  } else {
    // Passage : deux traits aux jambages
    detail = (
      <>
        <line x1={gap[0]!.x} y1={gap[0]!.y} x2={gap[3]!.x} y2={gap[3]!.y} {...stroke} />
        <line x1={gap[1]!.x} y1={gap[1]!.y} x2={gap[2]!.x} y2={gap[2]!.y} {...stroke} />
      </>
    )
  }
  return (
    <g
      data-opening-id={ghost || plain ? undefined : o.id}
      data-testid={plain ? undefined : ghost ? 'opening-ghost' : `opening-${o.id}`}
      opacity={ghost ? 0.6 : 1}
      style={{ cursor: ghost || plain ? undefined : 'grab' }}
    >
      <path d={toPath(gap)} fill={selected ? '#e7efec' : background} />
      {detail}
    </g>
  )
}

/** Contour d'un objet et son côté avant (le dos est contre le mur). */
function itemOutline(item: Pick<Item, 'x' | 'y' | 'rotation'>, size: Pick<Product, 'width' | 'depth'>): { poly: Vec[]; front: [Vec, Vec] } {
  const poly = footprint(item, size.width, size.depth, item.rotation)
  return { poly, front: [poly[2]!, poly[3]!] }
}

/**
 * Meuble vu de dessus : contour, trait épais côté avant, nom s'il tient.
 * En conflit : contour orange et icône « ! » (jamais la couleur seule). Posé en hauteur : contour en pointillés.
 */
export function ItemShape({ item, product, selected, conflict, px, plain = false }: { item: Item; product: Product; selected: boolean; conflict: boolean; px: (n: number) => number; plain?: boolean }) {
  const { poly, front } = itemOutline(item, product)
  const stroke = selected ? 'var(--accent)' : conflict ? '#b54708' : '#6b6259'
  const small = Math.min(product.width, product.depth)
  const fontSize = px(12)
  const showName = product.width > fontSize * product.name.length * 0.6 && small > fontSize * 1.6
  const rug = product.category === 'rug'
  return (
    <g
      data-item-id={plain ? undefined : item.id}
      data-testid={plain ? undefined : `item-${item.id}`}
      data-conflict={conflict && !plain ? 'true' : undefined}
      style={{ cursor: plain ? undefined : 'move' }}
    >
      <title>
        {product.name}
        {conflict ? ' — chevauche un mur ou un autre objet' : ''}
      </title>
      <path
        d={toPath(poly)}
        fill={product.color}
        fillOpacity={rug || item.elevation > 0 ? 0.3 : 0.75}
        stroke={stroke}
        strokeWidth={selected || conflict ? 2.5 : 1}
        strokeDasharray={item.elevation > 0 ? '5 3' : undefined}
        vectorEffect="non-scaling-stroke"
      />
      <line x1={front[0].x} y1={front[0].y} x2={front[1].x} y2={front[1].y} stroke={stroke} strokeWidth={selected || conflict ? 3 : 2} vectorEffect="non-scaling-stroke" />
      {showName && (
        <text x={item.x} y={item.y + fontSize * 0.35} fontSize={fontSize} textAnchor="middle" fill="var(--ink)" pointerEvents="none" fontFamily="var(--font-sans)">
          {product.name}
        </text>
      )}
      {conflict && (
        <g pointerEvents="none" data-testid={`item-conflict-${item.id}`}>
          <circle cx={item.x} cy={item.y - (showName ? fontSize * 1.4 : 0)} r={px(8)} fill="#fff" stroke="#b54708" strokeWidth={2} vectorEffect="non-scaling-stroke" />
          <text x={item.x} y={item.y - (showName ? fontSize * 1.4 : 0) + px(4)} fontSize={px(12)} textAnchor="middle" fontWeight={700} fill="#b54708">
            !
          </text>
        </g>
      )}
    </g>
  )
}

/**
 * Quadrillage en vraies lignes, une par mètre, d'un pixel à l'écran quel que soit le zoom.
 * (Un motif SVG ne garde pas l'épaisseur à l'écran : ses lignes devenaient invisibles.)
 * Très dézoomé, seules les lignes tous les 10 m restent, pour ne pas griser le plan.
 */
function GridLines({ visible, scale, step: chosen }: { visible: { x: number; y: number; w: number; h: number }; scale: number; step: number }) {
  const { minor, major } = gridLines(chosen, scale)
  const lines = (step: number) => {
    const d: string[] = []
    for (let x = Math.ceil(visible.x / step) * step; x <= visible.x + visible.w; x += step) d.push(`M${x} ${visible.y}V${visible.y + visible.h}`)
    for (let y = Math.ceil(visible.y / step) * step; y <= visible.y + visible.h; y += step) d.push(`M${visible.x} ${y}H${visible.x + visible.w}`)
    return d.join('')
  }
  return (
    <g pointerEvents="none">
      <path d={lines(minor)} stroke={major ? '#eceef1' : '#dfe2e6'} strokeWidth={1} vectorEffect="non-scaling-stroke" fill="none" data-testid="plan-grid" data-step={minor} />
      {major && <path d={lines(major)} stroke="#d3d7dc" strokeWidth={1} vectorEffect="non-scaling-stroke" fill="none" data-testid="plan-grid-major" data-step={major} />}
    </g>
  )
}

/** Arc d'une porte proposée : battant depuis l'axe de rotation vers le côté d'ouverture, puis quart de cercle jusqu'à l'autre bord. */
function doorArc(hinge: Vec, center: Vec, swing: Vec, width: number): string {
  const along = normalize(sub(center, hinge))
  const out = { x: swing.x - center.x, y: swing.y - center.y }
  const n = normalize(out)
  const leaf = { x: hinge.x + n.x * width, y: hinge.y + n.y * width }
  const jamb = { x: hinge.x + along.x * width, y: hinge.y + along.y * width }
  const sweep = n.x * along.y - n.y * along.x > 0 ? 1 : 0
  return `M${hinge.x} ${hinge.y} L${leaf.x} ${leaf.y} A${width} ${width} 0 0 ${sweep} ${jamb.x} ${jamb.y}`
}
