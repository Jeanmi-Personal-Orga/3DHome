/** Noms des pièces lus sur l'image de fond (étape 16) : propositions à cocher, appliquées en une seule opération. */
import { useMemo, useState } from 'react'
import { formatArea } from '../core/format'
import { applyRoomNames, proposeRoomNames, roomRects, type RoomNameProposal } from '../core/roomNames'
import { computeRooms } from '../core/rooms'
import type { Project } from '../core/schema'
import { readImageText } from '../plan2d/roomText'
import { useEditorStore } from '../store/editorStore'
import { useProjectStore } from '../store/projectStore'

export function RoomNamesPanel({ project }: { project: Project }) {
  const apply = useProjectStore((s) => s.apply)
  const view = useEditorStore((s) => s.view)
  const { notify } = useEditorStore.getState()
  const rooms = useMemo(() => computeRooms(project, view), [project, view])
  const [state, setState] = useState<{ kind: 'idle' } | { kind: 'reading'; progress: number } | { kind: 'done'; proposals: RoomNameProposal[]; checked: Set<string> }>({ kind: 'idle' })
  const bg = project.background
  if (!bg) return null

  const read = async () => {
    setState({ kind: 'reading', progress: 0 })
    const thickness = Math.max(0, ...project.walls.map((w) => w.thickness))
    const r = await readImageText(
      bg.imageId,
      (width, height) => roomRects(rooms, bg, width, height, thickness),
      (progress) => setState((s) => (s.kind === 'reading' ? { kind: 'reading', progress } : s)),
    )
    if (!r.ok) {
      setState({ kind: 'idle' })
      return notify(r.reason)
    }
    const proposals = proposeRoomNames(rooms, r.lines, bg)
    if (proposals.length === 0) {
      setState({ kind: 'idle' })
      return notify('Aucun nom de pièce reconnu sur l’image. Nomme les pièces à la main : clic sur une pièce, puis son nom.')
    }
    // Une pièce déjà nommée n'est pas cochée : son nom actuel a peut-être été choisi exprès.
    setState({ kind: 'done', proposals, checked: new Set(proposals.filter((x) => !x.current).map((x) => x.roomKey)) })
  }

  const area = (key: string) => rooms.find((r) => r.key === key)?.area ?? 0

  return (
    <section className="panel-section" aria-labelledby="room-names-title" data-testid="room-names">
      <h2 id="room-names-title">Noms des pièces</h2>
      {rooms.length === 0 ? (
        <p className="hint">Ferme d’abord les pièces avec des murs : les noms lus sur l’image leur seront proposés.</p>
      ) : state.kind === 'done' ? (
        <>
          <p className="hint">Noms lus sur l’image. Coche ceux à garder ; rien n’est changé avant « Appliquer ».</p>
          <ul className="room-names" data-testid="room-names-list">
            {state.proposals.map((x) => (
              <li key={x.roomKey}>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={state.checked.has(x.roomKey)}
                    onChange={(e) => {
                      const checked = new Set(state.checked)
                      if (e.target.checked) checked.add(x.roomKey)
                      else checked.delete(x.roomKey)
                      setState({ ...state, checked })
                    }}
                  />
                  <span>
                    <strong>{x.name}</strong>
                    <span className="help">
                      {' '}
                      · {formatArea(area(x.roomKey))} · {x.current ? `aujourd’hui « ${x.current} »` : 'sans nom'}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="row">
            <button
              type="button"
              className="btn btn-primary"
              disabled={state.checked.size === 0}
              data-testid="room-names-apply"
              onClick={() => {
                const chosen = state.proposals.filter((x) => state.checked.has(x.roomKey))
                const r = apply((p) => applyRoomNames(p, chosen))
                if (!r.ok) return notify(r.reason)
                notify(`${r.value.count} pièce${r.value.count > 1 ? 's' : ''} nommée${r.value.count > 1 ? 's' : ''}. Ctrl+Z pour annuler.`)
                setState({ kind: 'idle' })
              }}
            >
              Appliquer ({state.checked.size})
            </button>
            <button type="button" className="btn" onClick={() => setState({ kind: 'idle' })}>
              Fermer
            </button>
          </div>
        </>
      ) : (
        <>
          <button type="button" className="btn" disabled={state.kind === 'reading'} onClick={() => void read()} data-testid="room-names-read">
            {state.kind === 'reading' ? `Lecture de l’image… ${Math.round(state.progress * 100)} %` : 'Lire les noms sur l’image'}
          </button>
          <p className="hint">Lit les noms écrits sur le plan (Séjour, Chambre 2, SdB…) et les propose pour tes pièces. L’analyse se fait sur cet ordinateur.</p>
        </>
      )}
    </section>
  )
}
