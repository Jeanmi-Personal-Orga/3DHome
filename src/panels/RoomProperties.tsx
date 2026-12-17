import { useMemo } from 'react'
import { faceKey, faceSegments, roomWallFaces, setRoomFloor, setWallFinishes, shownFloor, wallFaceArea } from '../core/finishes'
import { formatArea } from '../core/format'
import type { Vec } from '../core/geometry'
import { setRoomName, type Room } from '../core/rooms'
import type { Finish } from '../core/schema'
import { useEditable } from './fields'
import { FinishField, sameFinish } from './FinishField'
import { useEditorStore } from '../store/editorStore'
import { useProjectStore } from '../store/projectStore'

export function RoomProperties({ room, at }: { room: Room; at: Vec }) {
  const apply = useProjectStore((s) => s.apply)
  const { notify } = useEditorStore.getState()
  const view = useEditorStore((s) => s.view)
  const project = useProjectStore((s) => s.project)!
  // Revêtements : décrire l'Existant reste possible même quand sa géométrie est figée par les travaux.
  const point = room.label ? room.anchor : at
  const floorIn = (f: Finish | null) => apply((p) => setRoomFloor(p, room.polygon, f, point, view), { anyView: true })
  const walls = useMemo(() => {
    const faces = roomWallFaces(project, room, view)
    const segments = faceSegments(project, view)
    const own = faces.map((f) => project.walls.find((w) => w.id === f.wallId)!.finishes[view][f.side])
    const old = faces.map((f) => project.walls.find((w) => w.id === f.wallId)!.finishes.existing[f.side])
    const area = faces.reduce((s, f) => s + wallFaceArea(project.walls.find((w) => w.id === f.wallId)!, project.openings, segments.get(faceKey(f.wallId, f.side))), 0)
    const same = (list: (Finish | null)[]) => list.every((x) => sameFinish(x, list[0] ?? null))
    return { faces, value: same(own) ? (own[0] ?? null) : null, mixed: !same(own), inherited: same(old) ? (old[0] ?? null) : null, area }
  }, [project, room, view])
  // Sol de l'Existant au même endroit : ce que montre le Projet tant qu'on n'y choisit rien.
  const floorBefore = view === 'project' ? shownFloor(project, { ...room, label: null }, 'project') : null
  const current = room.label?.name ?? ''
  const name = useEditable(current)
  // Le nom vise la pièce affichée au moment de la frappe (voir useEditable).
  const save = (polygon: Vec[], point: Vec, before: string) => (text: string) => {
    if (text.trim() === before) return
    const r = apply((p) => setRoomName(p, polygon, text, point))
    if (!r.ok) {
      notify(r.reason)
      name.reset()
    }
  }
  return (
    <section aria-labelledby="room-props-title" className="panel-section">
      <h2 id="room-props-title">Pièce</h2>
      <div className="field">
        <label htmlFor="room-name">Nom</label>
        <input
          id="room-name"
          value={name.text}
          placeholder="Séjour, Chambre…"
          onChange={(e) => name.edit(e.target.value, save(room.polygon, room.label ? room.anchor : at, current))}
          onBlur={name.commit}
          onKeyDown={(e) => e.key === 'Enter' && name.commit()}
        />
      </div>
      <p>
        <strong data-testid="room-area">{formatArea(room.area)}</strong>
      </p>
      <p className="hint">Surface au sol, à l’intérieur des murs. Les cloisons et les murs ne sont pas comptés.</p>
      <FinishField
        id="room-floor"
        title="Sol"
        surface="floor"
        view={view}
        value={room.label?.floor ?? null}
        inherited={floorBefore}
        area={room.area}
        onChange={floorIn}
      />
      {walls.faces.length > 0 && (
        <FinishField
          id="room-walls"
          title={`Murs de la pièce (${walls.faces.length} faces)`}
          surface="wall"
          view={view}
          value={walls.value}
          mixed={walls.mixed}
          inherited={walls.inherited}
          area={walls.area}
          onChange={(f) => apply((p) => setWallFinishes(p, walls.faces, f, view), { anyView: true })}
        />
      )}
    </section>
  )
}
