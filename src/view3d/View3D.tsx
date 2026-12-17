/**
 * Vue 3D, entièrement dérivée du projet (CLAUDE.md, règle 1) : rien n'y est stocké.
 * Vue d'ensemble (tourner, zoomer, déplacer) et vue intérieure à hauteur d'œil (1,60 m).
 */
import { Component, createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { segmentIntersection, signedArea, type Vec } from '../core/geometry'
import { computeSolids, hubSurfaces, toWorld, wallSurfaces, type Pane, type Surfaces, type WallSolid } from '../core/mesh3d'
import { shownFloor, shownWallFinish, type FaceKey, type Surface } from '../core/finishes'
import { finishMaterial } from './finishTextures'
import { computeRooms, wallsOfView, type Room } from '../core/rooms'
import type { Finish, Item, Product, Project, WallSide } from '../core/schema'
import { productOf } from '../core/furniture'
import { FITTINGS } from '../core/fittings'
import { runPath3d } from '../core/runs'
import { fitScale, useModel } from './models'
import type { Run } from '../core/schema'
import { itemParts, type Tone } from '../core/furniture3d'
import { useEditorStore } from '../store/editorStore'
import { useProjectStore } from '../store/projectStore'
import { getLevel, levelViews } from '../core/levels'
import { usePreference } from '../ui/usePreference'

/** Hauteur des yeux en vue intérieure (docs/SPEC.md). */
export const EYE_HEIGHT = 1600

const COLORS = {
  wallSide: '#f3f1ed',
  wallTop: '#374151',
  selectedSide: '#cfe1da',
  selectedTop: '#2f5d50',
  floor: '#d9c9ae',
  selectedFloor: '#cfe1da',
  glass: '#a9c8d8',
  selectedGlass: '#2f5d50',
  background: '#f7f7f5',
}

function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'))
  } catch {
    return false
  }
}

function Unavailable() {
  return (
    <div className="view3d view3d-unavailable" role="status" data-testid="view3d-unavailable">
      <p>
        <strong>La vue 3D n’est pas disponible sur cet ordinateur.</strong>
      </p>
      <p>Le navigateur ne permet pas l’affichage 3D (WebGL désactivé ou carte graphique non prise en charge). Le plan 2D reste utilisable normalement.</p>
    </div>
  )
}

class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override render() {
    return this.state.failed ? <Unavailable /> : this.props.children
  }
}

export function View3D() {
  const [supported] = useState(webglAvailable)
  const camera = useEditorStore((s) => s.camera)
  const hideNearWalls = useEditorStore((s) => s.hideNearWalls)
  const view = useEditorStore((s) => s.view)
  const layout = useEditorStore((s) => s.layout)
  // Un niveau encore vide s'affiche quand même en 3D si un autre niveau a des murs : on voit où on construit.
  const hasWalls = useProjectStore((s) => !!s.doc && levelViews(s.doc).some(({ view: v }) => wallsOfView(v, view).length > 0))
  const hasBackground = useProjectStore((s) => !!s.project?.background)
  const { setCamera, setHideNearWalls } = useEditorStore.getState()
  const [showUpper, setShowUpper] = usePreference('3d:upper-levels', false)
  const [showRuns, setShowRuns] = usePreference('3d:runs', true)
  const hasRuns = useProjectStore((s) => !!s.doc && levelViews(s.doc).some(({ view: v }) => v.runs.length > 0))
  const hasUpper = useProjectStore((s) => {
    const base = s.doc && getLevel(s.doc, s.levelId)
    return !!base && !!s.doc && [s.doc.mainLevel.elevation, ...s.doc.levels.map((l) => l.elevation)].some((e) => e > base.elevation)
  })
  if (!supported) return <Unavailable />
  if (!hasWalls)
    return (
      <div className="view3d view3d-unavailable" role="status" data-testid="view3d-empty">
        <p>
          <strong>Rien à afficher en 3D pour l’instant : aucun mur n’est tracé.</strong>
        </p>
        <p>
          La 3D se construit à partir des murs du plan 2D.{' '}
          {hasBackground
            ? 'L’image de ton plan sert de modèle. Mets-la à l’échelle, puis trace les murs avec l’outil Mur (touche M) : en mode Automatique, ils peuvent être détectés sur l’image.'
            : 'Importe une image de ton plan pour la décalquer, ou trace directement les murs avec l’outil Mur (touche M).'}
        </p>
        {layout === '3d' && (
          <p>
            <button type="button" className="btn" onClick={() => useEditorStore.getState().setLayout('split')}>
              Afficher le plan 2D à côté
            </button>
          </p>
        )}
      </div>
    )

  const goInside = () => {
    const p = useProjectStore.getState().project!
    const rooms = computeRooms(p, useEditorStore.getState().view)
    const sel = useEditorStore.getState().selection
    const room = (sel?.kind === 'room' && rooms.find((r) => r.key === sel.key)) || [...rooms].sort((a, b) => b.area - a.area)[0]
    if (room) setCamera({ kind: 'inside', at: room.anchor })
    else useEditorStore.getState().notify('Trace d’abord une pièce fermée pour pouvoir y entrer.')
  }

  const capture = async () => {
    const blob = captureScene ? await captureScene() : null
    if (!blob) return useEditorStore.getState().notify('La capture de la vue 3D a échoué.')
    const name = useProjectStore.getState().project?.name ?? 'projet'
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${name.replace(/[\\/:*?"<>|]+/g, '-')} - 3D.png`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="view3d" data-testid="view3d">
      <div className="view3d-bar">
        <div className="segmented" role="group" aria-label="Caméra 3D">
          <button type="button" className="btn" aria-pressed={camera.kind === 'orbit'} onClick={() => setCamera({ kind: 'orbit' })}>
            Vue d’ensemble
          </button>
          <button type="button" className="btn" aria-pressed={camera.kind === 'inside'} onClick={goInside}>
            Vue intérieure
          </button>
        </div>
        <button type="button" className="btn" onClick={() => void capture()} data-testid="capture-3d" title="Enregistrer l’image de la vue 3D (PNG)">
          Capture
        </button>
        {camera.kind === 'orbit' && (
          <label className="check">
            <input type="checkbox" checked={hideNearWalls} onChange={(e) => setHideNearWalls(e.target.checked)} />
            Masquer les murs devant la caméra
          </label>
        )}
        {hasRuns && (
          <label className="check">
            <input type="checkbox" checked={showRuns} onChange={(e) => setShowRuns(e.target.checked)} data-testid="show-runs" />
            Afficher les gaines et tuyaux
          </label>
        )}
        {hasUpper && (
          <label className="check">
            <input type="checkbox" checked={showUpper} onChange={(e) => setShowUpper(e.target.checked)} data-testid="show-upper-levels" />
            Afficher les niveaux au-dessus
          </label>
        )}
      </div>
      <p className="view3d-help">
        {camera.kind === 'orbit'
          ? 'Glisser : tourner · Clic droit glissé : déplacer · Molette : zoomer · Double-clic sur un sol : entrer dans la pièce'
          : 'Glisser : regarder autour · Flèches ou ZQSD : avancer et tourner · Échap : vue d’ensemble'}
      </p>
      <Guard>
        <Scene showUpper={showUpper} showRuns={showRuns} />
      </Guard>
    </div>
  )
}

function Scene({ showUpper, showRuns }: { showUpper: boolean; showRuns: boolean }) {
  const project = useProjectStore((s) => s.project)!
  const camera = useEditorStore((s) => s.camera)
  const down = useRef<{ x: number; y: number } | null>(null)
  return (
    <Canvas
      frameloop="demand"
      camera={{ fov: 50, near: 0.05, far: 500, position: [0, 10, 10] }}
      dpr={[1, 2]}
      onPointerDown={(e) => (down.current = { x: e.clientX, y: e.clientY })}
      onPointerMissed={(e) => {
        // Un clic dans le vide désélectionne ; un glisser pour tourner la vue ne désélectionne pas.
        const d = down.current
        if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) useEditorStore.getState().select(null)
      }}
      aria-label="Vue 3D"
    >
      <color attach="background" args={[COLORS.background]} />
      <hemisphereLight args={['#ffffff', '#e8e2d8', 1.5]} />
      <directionalLight position={[6, 14, 9]} intensity={1.6} />
      <directionalLight position={[-8, 6, -6]} intensity={0.6} />
      <ShowRuns.Provider value={showRuns}>
        <Model project={project} />
        <OtherLevels showUpper={showUpper} />
      </ShowRuns.Provider>
      {camera.kind === 'orbit' ? <OrbitView project={project} /> : <InsideView at={camera.at} />}
      <CaptureBridge />
    </Canvas>
  )
}

/**
 * Les autres niveaux, à leur hauteur par rapport au niveau affiché (qui reste à 0 : caméras et vue intérieure
 * ne changent pas). Ceux du dessus cachent le niveau affiché : masqués sauf demande.
 */
function OtherLevels({ showUpper }: { showUpper: boolean }) {
  const doc = useProjectStore((s) => s.doc)!
  const levelId = useProjectStore((s) => s.levelId)
  const others = useMemo(() => {
    const base = getLevel(doc, levelId)?.elevation ?? 0
    return levelViews(doc)
      .filter(({ level }) => level.id !== levelId)
      .map(({ level, view }) => ({ level, view, dy: (level.elevation - base) / 1000 }))
  }, [doc, levelId])
  return (
    <ActiveLevel.Provider value={false}>
      {others
        .filter((o) => showUpper || o.dy < 0)
        .map(({ level, view, dy }) => (
          <group key={level.id} position={[0, dy, 0]} userData={{ levelId: level.id }}>
            <Model project={view} />
          </group>
        ))}
    </ActiveLevel.Provider>
  )
}

/** Capture de la vue 3D : rendue à la demande puis lue aussitôt (le tampon n'a pas besoin d'être conservé). */
let captureScene: (() => Promise<Blob | null>) | null = null

function CaptureBridge() {
  const { gl, scene, camera } = useThree()
  useEffect(() => {
    captureScene = () =>
      new Promise((resolve) => {
        gl.render(scene, camera)
        gl.domElement.toBlob(resolve, 'image/png')
      })
    return () => {
      captureScene = null
    }
  }, [gl, scene, camera])
  return null
}

/** Rectangle englobant des nœuds, en mm. */
function bounds(p: Project) {
  if (p.nodes.length === 0) return { cx: 0, cy: 0, w: 8000, h: 8000 }
  const xs = p.nodes.map((n) => n.x)
  const ys = p.nodes.map((n) => n.y)
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: Math.max(x1 - x0, 2000), h: Math.max(y1 - y0, 2000) }
}

/** Murs à cacher : ceux qui coupent la ligne entre la caméra et le centre de la vue, vue de dessus. */
const hiddenWalls = new Set<string>()

function OrbitView({ project }: { project: Project }) {
  const controls = useRef<OrbitControlsImpl>(null)
  const { camera, invalidate, size } = useThree()
  const projectId = project.id
  const aspect = size.width / Math.max(size.height, 1)

  // Cadrage au premier affichage du projet : tout le plan est visible, le haut du plan au fond.
  useEffect(() => {
    const b = bounds(useProjectStore.getState().project!)
    const target = new THREE.Vector3(...toWorld({ x: b.cx, y: b.cy }, 0))
    // Sphère qui englobe le plan et la hauteur des murs, vue sous le plus petit des deux angles de champ.
    const radius = Math.hypot(b.w, b.h, 2 * 2500) / 2 / 1000
    const vfov = THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov)
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect)
    const distance = (radius / Math.sin(Math.min(vfov, hfov) / 2)) * 1.05
    const elevation = THREE.MathUtils.degToRad(55)
    camera.position.set(target.x, target.y + distance * Math.sin(elevation), target.z + distance * Math.cos(elevation))
    camera.lookAt(target)
    controls.current?.target.copy(target)
    controls.current?.update()
    invalidate()
    // Recadrage seulement pour un autre projet, pas à chaque redimensionnement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, camera, invalidate])

  useFrame(() => {
    const c = controls.current
    const hide = useEditorStore.getState().hideNearWalls
    const p = useProjectStore.getState().project!
    hiddenWalls.clear()
    if (!c || !hide) return
    const eye = { x: camera.position.x * 1000, y: camera.position.z * 1000 }
    const center = { x: c.target.x * 1000, y: c.target.z * 1000 }
    const nodes = new Map(p.nodes.map((n) => [n.id, n]))
    for (const w of p.walls) {
      const a = nodes.get(w.a)
      const b = nodes.get(w.b)
      if (a && b && segmentIntersection(eye, center, a, b)) hiddenWalls.add(w.id)
    }
  }, -1)

  // En quittant la vue d'ensemble, plus aucun mur n'est caché.
  useEffect(() => () => hiddenWalls.clear(), [])

  return <OrbitControls ref={controls} makeDefault enableDamping={false} maxPolarAngle={Math.PI / 2 - 0.05} minDistance={1} maxDistance={200} />
}

const MOVE_KEYS: Record<string, 'forward' | 'back' | 'left' | 'right' | 'turnLeft' | 'turnRight'> = {
  arrowup: 'forward',
  z: 'forward',
  w: 'forward',
  arrowdown: 'back',
  s: 'back',
  arrowleft: 'turnLeft',
  arrowright: 'turnRight',
  q: 'left',
  a: 'left',
  d: 'right',
}

function InsideView({ at }: { at: Vec }) {
  const { camera, gl, invalidate } = useThree()
  const look = useRef({ yaw: 0, pitch: 0 })
  const keys = useRef(new Set<string>())

  // Champ de vision plus large à l'intérieur, comme quand on se tient dans une pièce.
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera
    const before = cam.fov
    cam.fov = 75
    cam.updateProjectionMatrix()
    invalidate()
    return () => {
      cam.fov = before
      cam.updateProjectionMatrix()
    }
  }, [camera, invalidate])

  useEffect(() => {
    const [x, y, z] = toWorld(at, EYE_HEIGHT)
    camera.position.set(x, y, z)
    look.current = { yaw: 0, pitch: 0 }
    camera.rotation.set(0, 0, 0, 'YXZ')
    invalidate()
  }, [at, camera, invalidate])

  // Glisser pour regarder autour.
  useEffect(() => {
    const el = gl.domElement
    let last: { x: number; y: number } | null = null
    const down = (e: PointerEvent) => {
      last = { x: e.clientX, y: e.clientY }
      el.setPointerCapture(e.pointerId)
    }
    const move = (e: PointerEvent) => {
      if (!last) return
      const l = look.current
      l.yaw += (e.clientX - last.x) * 0.004
      l.pitch = Math.max(-1.3, Math.min(1.3, l.pitch + (e.clientY - last.y) * 0.004))
      last = { x: e.clientX, y: e.clientY }
      invalidate()
    }
    const up = () => (last = null)
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    return () => {
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
    }
  }, [gl, invalidate])

  // Clavier : avancer, reculer, tourner ; Échap pour revenir à la vue d'ensemble.
  useEffect(() => {
    const typing = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      return !!t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')
    }
    const down = (e: KeyboardEvent) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'Escape') return useEditorStore.getState().setCamera({ kind: 'orbit' })
      const k = e.key.toLowerCase()
      if (MOVE_KEYS[k]) {
        keys.current.add(MOVE_KEYS[k])
        e.preventDefault()
        invalidate()
      }
    }
    const up = (e: KeyboardEvent) => {
      const m = MOVE_KEYS[e.key.toLowerCase()]
      if (m) keys.current.delete(m)
    }
    const blur = () => keys.current.clear()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [invalidate])

  useFrame((_, dt) => {
    const k = keys.current
    const l = look.current
    const step = Math.min(dt, 0.1)
    if (k.has('turnLeft')) l.yaw += 1.6 * step
    if (k.has('turnRight')) l.yaw -= 1.6 * step
    const fwd = (k.has('forward') ? 1 : 0) - (k.has('back') ? 1 : 0)
    const side = (k.has('right') ? 1 : 0) - (k.has('left') ? 1 : 0)
    const speed = 1.6 * step
    camera.position.x += (-Math.sin(l.yaw) * fwd + Math.cos(l.yaw) * side) * speed
    camera.position.z += (-Math.cos(l.yaw) * fwd - Math.sin(l.yaw) * side) * speed
    camera.rotation.set(-l.pitch, l.yaw, 0, 'YXZ')
    if (k.size > 0) invalidate()
  })
  return null
}

/** Murs, bouche-trous, vitres et sols, recalculés à chaque changement du projet. */
function Model({ project }: { project: Project }) {
  const view = useEditorStore((s) => s.view)
  const solids = useMemo(() => computeSolids(project, view), [project, view])
  const rooms = useMemo(() => computeRooms(project, view), [project, view])
  const active = useContext(ActiveLevel)
  const showRuns = useContext(ShowRuns)
  const current = useEditorStore((s) => s.selection)
  const selection = active ? current : null
  const materials = useMemo(
    (): Materials => ({
      side: new THREE.MeshStandardMaterial({ color: COLORS.wallSide, roughness: 0.9 }),
      top: new THREE.MeshStandardMaterial({ color: COLORS.wallTop, roughness: 0.9 }),
      selectedSide: new THREE.MeshStandardMaterial({ color: COLORS.selectedSide, roughness: 0.9 }),
      selectedTop: new THREE.MeshStandardMaterial({ color: COLORS.selectedTop, roughness: 0.9 }),
      floor: new THREE.MeshStandardMaterial({ color: COLORS.floor, roughness: 1 }),
      selectedFloor: new THREE.MeshStandardMaterial({ color: COLORS.selectedFloor, roughness: 1 }),
      glass: new THREE.MeshStandardMaterial({ color: COLORS.glass, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }),
      selectedGlass: new THREE.MeshStandardMaterial({ color: COLORS.selectedGlass, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }),
    }),
    [],
  )
  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials])
  const { invalidate } = useThree()
  useEffect(() => invalidate(), [solids, rooms, selection, invalidate])

  const finishes = useFinishMaterials()
  // Revêtement visible de chaque face de mur dans cette vue (dans le Projet, celui de l'Existant à défaut).
  const faceMaterial = (key: FaceKey): THREE.Material => {
    const [wallId, side] = key.split(':') as [string, WallSide]
    const wall = project.walls.find((w) => w.id === wallId)
    const f = wall ? shownWallFinish(wall, side, view) : null
    return f ? finishes('wall', f) : materials.side
  }
  const hub = useMemo(() => surfaceGeometry(hubSurfaces(project, view, solids)), [project, view, solids])
  useEffect(() => () => hub.geometry.dispose(), [hub])

  return (
    <group>
      {rooms.map((r) => (
        <Floor key={r.key} room={r} selected={selection?.kind === 'room' && selection.key === r.key} materials={materials} finish={shownFloor(project, r, view)} finishes={finishes} />
      ))}
      {solids.walls.map((w) => (
        <WallMesh key={w.wallId} project={project} solid={w} faceMaterial={faceMaterial} selected={selection?.kind === 'wall' && selection.id === w.wallId} materials={materials} />
      ))}
      <mesh geometry={hub.geometry} material={[...hub.faces.map(faceMaterial), materials.side, materials.top]} />
      {solids.panes.map((p) => (
        <PaneMesh key={p.openingId} pane={p} material={selection?.kind === 'opening' && selection.id === p.openingId ? materials.selectedGlass : materials.glass} />
      ))}
      {view === 'project' && <Furniture project={project} selectedId={selection?.kind === 'item' ? selection.id : null} />}
      <Fittings project={project} view={view} selectedId={selection?.kind === 'fitting' ? selection.id : null} />
      {showRuns && <Runs project={project} view={view} selectedId={selection?.kind === 'run' ? selection.id : null} />}
    </group>
  )
}

/** Couleur et diamètre (mm) des tracés en 3D ; un peu plus gros que nature, pour rester visibles en vue d'ensemble. */
const RUN_LOOK: Record<Run['kind'], { color: string; diameter: number }> = {
  electric: { color: '#d08a2e', diameter: 30 },
  'water-supply': { color: '#3f72b5', diameter: 30 },
  drain: { color: '#7d8590', diameter: 60 },
}
const UP = new THREE.Vector3(0, 1, 0)

/**
 * Gaines et tuyaux : un cylindre par segment du chemin 3D (`runPath3d`), une sphère à chaque coude.
 * Comme les points, la vue Projet montre l'état après travaux (sans les déposés) ; la vue Existant, sans les tracés à créer.
 */
function Runs({ project, view, selectedId }: { project: Project; view: 'existing' | 'project'; selectedId: string | null }) {
  const kit = useFurnitureKit()
  const active = useContext(ActiveLevel)
  const shown = project.runs.filter((r) => (view === 'project' ? r.status !== 'removed' : r.status !== 'new'))
  return (
    <group>
      {shown.map((r) => {
        const look = RUN_LOOK[r.kind]
        const material = kit.material(r.id === selectedId ? '#2f5d50' : look.color, false)
        const d = look.diameter / 1000
        const pts = runPath3d(project, r).points.map((v) => new THREE.Vector3(...toWorld(v, v.z)))
        const select = (e: ThreeEvent<MouseEvent>) => {
          if (!active || !isClick(e)) return
          e.stopPropagation()
          useEditorStore.getState().select({ kind: 'run', id: r.id })
        }
        return (
          <group key={r.id} userData={{ runId: r.id }} onClick={select}>
            {pts.slice(1).map((b, i) => {
              const a = pts[i]!
              const len = a.distanceTo(b)
              if (len === 0) return null
              const dir = b.clone().sub(a).normalize()
              const q = new THREE.Quaternion().setFromUnitVectors(UP, dir)
              return <mesh key={i} geometry={kit.cylinder} material={material} position={a.clone().add(b).multiplyScalar(0.5)} quaternion={q} scale={[d, len, d]} />
            })}
            {pts.map((v, i) => (
              <mesh key={`j${i}`} geometry={kit.sphere} material={material} position={v} scale={[d, d, d]} />
            ))}
          </group>
        )
      })}
    </group>
  )
}

/**
 * Géométrie en groupes : une par face de mur (`faces`, dans cet ordre, matériaux 0 à n − 1), puis les autres côtés
 * (matériau n) et le dessus et le dessous (matériau n + 1). Coordonnées de texture en mètres.
 */
function surfaceGeometry(s: Surfaces): { geometry: THREE.BufferGeometry; faces: FaceKey[] } {
  const faces = [...s.faces.keys()]
  const position: number[] = []
  const uv: number[] = []
  const g = new THREE.BufferGeometry()
  const group = (pos: number[], uvs: number[] | null, material: number) => {
    g.addGroup(position.length / 3, pos.length / 3, material)
    position.push(...pos)
    uv.push(...(uvs ?? new Array<number>((pos.length / 3) * 2).fill(0)))
  }
  faces.forEach((k, i) => group(s.faces.get(k)!.position, s.faces.get(k)!.uv, i))
  group(s.plain, null, faces.length)
  group(s.caps, null, faces.length + 1)
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.computeVertexNormals()
  return { geometry: g, faces }
}

type FinishMaterials = (surface: Surface, f: Finish) => THREE.Material

/** Matériaux des revêtements, un par surface, matière et teinte ; libérés avec la vue. */
function useFinishMaterials(): FinishMaterials {
  const cache = useMemo(() => new Map<string, THREE.MeshStandardMaterial>(), [])
  useEffect(() => () => cache.forEach((m) => m.dispose()), [cache])
  return (surface, f) => {
    const key = `${surface}:${f.kind}:${f.color}`
    let m = cache.get(key)
    if (!m) cache.set(key, (m = finishMaterial(surface, f)))
    return m
  }
}

/** Un clic n'est pris en compte que si la souris n'a presque pas bougé (sinon c'est un glisser). */
const isClick = (e: ThreeEvent<MouseEvent>) => e.delta < 4

/**
 * Niveau affiché (modifiable) ou autre niveau, montré pour situer l'ensemble : ce dernier ne réagit pas aux clics,
 * n'a pas de sélection et ses murs ne sont jamais masqués (leurs identifiants sont propres à leur niveau).
 */
const ActiveLevel = createContext(true)
/** Case « Afficher les gaines et tuyaux ». */
const ShowRuns = createContext(true)

type Materials = Record<'side' | 'top' | 'selectedSide' | 'selectedTop' | 'floor' | 'selectedFloor' | 'glass' | 'selectedGlass', THREE.MeshStandardMaterial>

function WallMesh({
  project,
  solid,
  selected,
  materials,
  faceMaterial,
}: {
  project: Project
  solid: WallSolid
  selected: boolean
  materials: Materials
  faceMaterial: (key: FaceKey) => THREE.Material
}) {
  const ref = useRef<THREE.Mesh>(null)
  const { geometry, faces } = useMemo(() => surfaceGeometry(wallSurfaces(project, solid)), [project, solid])
  useEffect(() => () => geometry.dispose(), [geometry])
  const active = useContext(ActiveLevel)
  useFrame(() => {
    if (ref.current) ref.current.visible = !active || !hiddenWalls.has(solid.wallId)
  })
  return (
    <mesh
      ref={ref}
      geometry={geometry}
      material={selected ? [...faces.map(() => materials.selectedSide), materials.selectedSide, materials.selectedTop] : [...faces.map(faceMaterial), materials.side, materials.top]}
      userData={{ wallId: solid.wallId }}
      onClick={(e) => {
        if (!active || !isClick(e) || !ref.current?.visible) return
        e.stopPropagation()
        useEditorStore.getState().select({ kind: 'wall', id: solid.wallId })
      }}
    />
  )
}

function PaneMesh({ pane, material }: { pane: Pane; material: THREE.Material }) {
  const active = useContext(ActiveLevel)
  const geometry = useMemo(() => {
    const a = toWorld(pane.from, pane.bottom)
    const b = toWorld(pane.to, pane.bottom)
    const c = toWorld(pane.to, pane.top)
    const d = toWorld(pane.from, pane.top)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3))
    g.computeVertexNormals()
    return g
  }, [pane])
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <mesh
      geometry={geometry}
      material={material}
      onClick={(e) => {
        if (!active || !isClick(e)) return
        e.stopPropagation()
        useEditorStore.getState().select({ kind: 'opening', id: pane.openingId })
      }}
    />
  )
}

function Floor({ room, selected, materials, finish, finishes }: { room: Room; selected: boolean; materials: Materials; finish: Finish | null; finishes: FinishMaterials }) {
  const geometry = useMemo(() => {
    const pts = room.polygon
    const tris = THREE.ShapeUtils.triangulateShape(
      pts.map((v) => new THREE.Vector2(v.x, v.y)),
      [],
    )
    // Même règle que les murs : chaque triangle est tourné pour que le sol regarde vers le haut.
    const pos: number[] = []
    const uv: number[] = []
    for (const [i, j, k] of tris) {
      const tri = [pts[i!]!, pts[j!]!, pts[k!]!]
      for (const v of signedArea(tri) < 0 ? tri : tri.reverse()) {
        pos.push(...toWorld(v, 0))
        uv.push(v.x / 1000, v.y / 1000) // en mètres : le motif garde sa taille réelle
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.computeVertexNormals()
    return g
  }, [room])
  useEffect(() => () => geometry.dispose(), [geometry])
  const active = useContext(ActiveLevel)
  const toPlan = (e: ThreeEvent<MouseEvent>): Vec => ({ x: Math.round(e.point.x * 1000), y: Math.round(e.point.z * 1000) })
  return (
    <mesh
      geometry={geometry}
      material={selected ? materials.selectedFloor : finish ? finishes('floor', finish) : materials.floor}
      onClick={(e) => {
        if (!active || !isClick(e)) return
        e.stopPropagation()
        useEditorStore.getState().select({ kind: 'room', key: room.key, at: toPlan(e) })
      }}
      onDoubleClick={(e) => {
        if (!active) return
        e.stopPropagation()
        useEditorStore.getState().setCamera({ kind: 'inside', at: toPlan(e) })
      }}
    />
  )
}

// ——— Meubles ———

/** Couleurs fixes de certaines matières ; les autres se déduisent de la couleur de l'objet. */
const TONE_COLORS: Partial<Record<Tone, string>> = { metal: '#9ca3af', glass: '#a9c8d8', green: '#5b8c5a' }
const SELECTED_TONES: Record<Tone, string> = { main: '#cfe1da', dark: '#2f5d50', light: '#e7efec', metal: '#2f5d50', glass: '#2f5d50', green: '#2f5d50' }

function toneColor(base: string, tone: Tone): string {
  const fixed = TONE_COLORS[tone]
  if (fixed) return fixed
  const c = new THREE.Color(base)
  if (tone === 'dark') c.lerp(new THREE.Color('#000000'), 0.3)
  if (tone === 'light') c.lerp(new THREE.Color('#ffffff'), 0.55)
  return `#${c.getHexString()}`
}

/** Formes unitaires et matières partagées par tous les meubles : peu d'objets three.js, même avec 100 meubles. */
function useFurnitureKit() {
  const kit = useMemo(
    () => ({
      box: new THREE.BoxGeometry(1, 1, 1),
      cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 20),
      sphere: new THREE.SphereGeometry(0.5, 16, 12),
      materials: new Map<string, THREE.MeshStandardMaterial>(),
    }),
    [],
  )
  useEffect(
    () => () => {
      kit.box.dispose()
      kit.cylinder.dispose()
      kit.sphere.dispose()
      kit.materials.forEach((m) => m.dispose())
    },
    [kit],
  )
  const material = (color: string, glass: boolean) => {
    const key = `${color}${glass ? ':glass' : ''}`
    let m = kit.materials.get(key)
    if (!m) {
      m = glass
        ? new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.45, roughness: 0.2, depthWrite: false })
        : new THREE.MeshStandardMaterial({ color, roughness: 0.75 })
      kit.materials.set(key, m)
    }
    return m
  }
  return { ...kit, material }
}

type FurnitureKit = ReturnType<typeof useFurnitureKit>

function Furniture({ project, selectedId }: { project: Project; selectedId: string | null }) {
  const kit = useFurnitureKit()
  return (
    <group>
      {project.items.map((i) => (
        <FurnitureMesh key={i.id} item={i} product={productOf(project, i)} selected={i.id === selectedId} kit={kit} />
      ))}
    </group>
  )
}

/**
 * Points électriques et d'eau : petit boîtier à sa hauteur, à moitié dans le mur ; point lumineux sous le plafond.
 * En 3D, la vue Projet montre l'état après travaux : un point déposé n'y est plus.
 */
function Fittings({ project, view, selectedId }: { project: Project; view: 'existing' | 'project'; selectedId: string | null }) {
  const kit = useFurnitureKit()
  const active = useContext(ActiveLevel)
  const shown = project.fittings.filter((f) => (view === 'project' ? f.status !== 'removed' : f.status !== 'new'))
  return (
    <group>
      {shown.map((f) => {
        const info = FITTINGS[f.kind]
        const light = f.kind === 'light'
        // Un peu plus grands que nature, pour rester visibles en vue d'ensemble.
        const size = light ? 0.2 : 0.1
        const [x, , z] = toWorld(f, 0)
        const y = (light ? f.height - 60 : f.height) / 1000
        const color = f.id === selectedId ? '#2f5d50' : info.group === 'water' ? '#5b7fa6' : light ? '#f6e7b0' : '#f7f6f2'
        return (
          <mesh
            key={f.id}
            userData={{ fittingId: f.id }}
            geometry={light ? kit.sphere : kit.box}
            material={kit.material(color, false)}
            position={[x, y, z]}
            scale={[size, light ? size / 2 : size, size]}
            onClick={(e) => {
              if (!active || !isClick(e)) return
              e.stopPropagation()
              useEditorStore.getState().select({ kind: 'fitting', id: f.id })
            }}
          />
        )
      })}
    </group>
  )
}

/**
 * Un meuble : ses pièces dans le repère de l'objet, posé à sa place.
 * Le plan a l'axe y vers le bas et tourne dans le sens horaire à l'écran ; en 3D, y devient z :
 * la même rotation s'écrit −θ autour de l'axe vertical.
 */
function FurnitureMesh({ item, product, selected, kit }: { item: Item; product: Product; selected: boolean; kit: FurnitureKit }) {
  const parts = useMemo(() => itemParts(product.category, product.width, product.depth, product.height), [product.category, product.width, product.depth, product.height])
  const [x, y, z] = toWorld(item, item.elevation)
  const active = useContext(ActiveLevel)
  // Modèle personnel : une copie par objet (géométries et matériaux partagés), à l'échelle de la boîte de l'objet.
  const model = useModel(product.modelId)
  const clone = useMemo(() => (model?.status === 'ready' ? model.scene.clone(true) : null), [model])
  const fit = model?.status === 'ready' ? fitScale(model.size, product.width / 1000, product.height / 1000, product.depth / 1000) : 1
  return (
    <group
      position={[x, y, z]}
      rotation={[0, (-item.rotation * Math.PI) / 180, 0]}
      userData={{ itemId: item.id }}
      onClick={(e) => {
        if (!active || !isClick(e)) return
        e.stopPropagation()
        useEditorStore.getState().select({ kind: 'item', id: item.id })
      }}
    >
      {model?.status === 'ready' ? (
        <>
          <primitive object={clone!} position={[-model.center.x * fit, -model.min * fit, -model.center.z * fit]} scale={fit} />
          {selected && <mesh geometry={kit.box} material={kit.material('#2f5d50', true)} position={[0, product.height / 2000, 0]} scale={[product.width / 1000, product.height / 1000, product.depth / 1000]} />}
        </>
      ) : (
        parts.map((p, k) => (
        <mesh
          key={k}
          geometry={p.shape === 'box' ? kit.box : p.shape === 'cylinder' ? kit.cylinder : kit.sphere}
          material={kit.material(selected ? SELECTED_TONES[p.tone] : toneColor(product.color, p.tone), p.tone === 'glass')}
          position={[p.x / 1000, p.z / 1000, p.y / 1000]}
          scale={[p.sx / 1000, p.sz / 1000, p.sy / 1000]}
        />
        ))
      )}
    </group>
  )
}
