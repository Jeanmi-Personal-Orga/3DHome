import { useEffect, useState } from 'react'
import { formatArea } from '../core/format'
import type { Vec } from '../core/geometry'
import { setRoomName, type Room } from '../core/rooms'
import { useEditorStore } from '../store/editorStore'
import { useProjectStore } from '../store/projectStore'

export function RoomProperties({ room, at }: { room: Room; at: Vec }) {
  const apply = useProjectStore((s) => s.apply)
  const { notify } = useEditorStore.getState()
  const current = room.label?.name ?? ''
  const [name, setName] = useState(current)
  useEffect(() => setName(current), [current])
  const save = () => {
    if (name.trim() === current) return
    const r = apply((p) => setRoomName(p, room.polygon, name, room.label ? room.anchor : at))
    if (!r.ok) {
      notify(r.reason)
      setName(current)
    }
  }
  return (
    <section aria-labelledby="room-props-title" className="panel-section">
      <h2 id="room-props-title">Pièce</h2>
      <div className="field">
        <label htmlFor="room-name">Nom</label>
        <input
          id="room-name"
          value={name}
          placeholder="Séjour, Chambre…"
          onChange={(e) => setName(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => e.key === 'Enter' && save()}
        />
      </div>
      <p>
        <strong data-testid="room-area">{formatArea(room.area)}</strong>
      </p>
      <p className="hint">Surface au sol, à l’intérieur des murs. Les cloisons et les murs ne sont pas comptés.</p>
    </section>
  )
}
