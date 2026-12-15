import { formatArea } from '../core/format'
import type { Vec } from '../core/geometry'
import { setRoomFloorColor, setRoomName, type Room } from '../core/rooms'
import { ColorField, useEditable } from './fields'
import { useEditorStore } from '../store/editorStore'
import { useProjectStore } from '../store/projectStore'

export function RoomProperties({ room, at }: { room: Room; at: Vec }) {
  const apply = useProjectStore((s) => s.apply)
  const { notify } = useEditorStore.getState()
  const view = useEditorStore((s) => s.view)
  const paint = (color: string | null) => {
    const r = apply((p) => setRoomFloorColor(p, room.polygon, color, room.label ? room.anchor : at, view))
    if (!r.ok) notify(r.reason)
  }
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
      <ColorField id="room-floor-color" label="Couleur du sol (3D)" color={room.label?.floorColor ?? null} fallback="#d9c9ae" onCommit={paint} onReset={() => paint(null)} />
      <p className="hint">Surface au sol, à l’intérieur des murs. Les cloisons et les murs ne sont pas comptés.</p>
    </section>
  )
}
