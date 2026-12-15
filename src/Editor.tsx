import { Component, lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useStore } from 'zustand'
import { api, ApiError } from './api'
import { computeBudget, hasWallChanges } from './core/costs'
import { formatArea, formatMoney, formatMoneyDelta, lengthToInput, moneyToInput, parseLength, parseMoney } from './core/format'
import { deleteOpening } from './core/openings'
import { computeRooms } from './core/rooms'
import type { Project } from './core/schema'
import { deleteWall } from './core/walls'
import { PlanView } from './plan2d/PlanView'
import { WallProperties } from './panels/WallProperties'
import { OpeningProperties } from './panels/OpeningProperties'
import { RoomProperties } from './panels/RoomProperties'
import { BackgroundPanel } from './panels/BackgroundPanel'
import { BudgetPanel } from './panels/BudgetPanel'
import { DemolishDialog } from './panels/DemolishDialog'
import { flushOnExit, hasUnsavedChanges, markLoaded, retrySave, useSaveStatus } from './store/autosave'
import { useEditorStore, type Layout, type Tool } from './store/editorStore'
import { EXISTING_READ_ONLY, history, useProjectStore } from './store/projectStore'
import type { ViewKind } from './core/rooms'

const TOOLS: { id: Tool; label: string; key: string }[] = [
  { id: 'select', label: 'Sélection', key: 'V' },
  { id: 'wall', label: 'Mur', key: 'M' },
  { id: 'door', label: 'Porte', key: 'P' },
  { id: 'window', label: 'Fenêtre', key: 'F' },
  { id: 'split', label: 'Couper', key: 'C' },
  { id: 'demolish', label: 'Casser', key: 'K' },
  { id: 'measure', label: 'Mesurer', key: 'L' },
]

const VIEWS: { id: ViewKind; label: string; title: string }[] = [
  { id: 'existing', label: 'Existant', title: 'Le logement avant travaux' },
  { id: 'project', label: 'Projet', title: 'Le logement après travaux' },
]
// La 3D n'est chargée qu'à sa première ouverture : le plan 2D démarre plus vite.
const View3D = lazy(() => import('./view3d/View3D').then((m) => ({ default: m.View3D })))

/** Si la 3D ne se charge pas (application mise à jour pendant que l'onglet était ouvert…), la 2D reste utilisable. */
class View3DLoadGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="view3d view3d-unavailable" role="alert" data-testid="view3d-load-error">
        <p>
          <strong>La vue 3D n’a pas pu se charger.</strong>
        </p>
        <p>L’application a sans doute été mise à jour pendant que cette page était ouverte. Recharge la page : ton travail est enregistré.</p>
        <p>
          <button type="button" className="btn" onClick={() => window.location.reload()}>
            Recharger la page
          </button>
        </p>
      </div>
    )
  }
}

const LAYOUTS: { id: Layout; label: string }[] = [
  { id: '2d', label: '2D' },
  { id: '3d', label: '3D' },
  { id: 'split', label: '2D+3D' },
]

const KEYS: Record<string, Tool> = { v: 'select', m: 'wall', p: 'door', f: 'window', c: 'split', k: 'demolish', l: 'measure' }

const TOOL_HELP: Partial<Record<Tool, string>> = {
  door: 'Clique sur un mur pour y poser une porte. Elle s’ouvre du côté du curseur.',
  window: 'Clique sur un mur pour y poser une fenêtre.',
  split: 'Clique sur un mur à l’endroit où le couper en deux.',
  demolish: 'Clique sur un mur pour le casser. Il reste en pointillés sur le plan et une ligne de travaux est ajoutée. Pour n’en casser qu’une partie, coupe-le d’abord.',
  measure: 'Clique deux points pour mesurer une distance. Rien n’est enregistré. Échap pour effacer.',
  calibrate: 'Mise à l’échelle : suis les étapes dans le panneau de droite.',
}

const isTyping = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
}

export function Editor({ id, onBack }: { id: string; onBack: () => void }) {
  const project = useProjectStore((s) => s.project)
  const [loadError, setLoadError] = useState<{ message: string; details: string[] } | null>(null)

  useEffect(() => {
    let cancelled = false
    useEditorStore.getState().reset()
    useProjectStore.getState().load(null)
    markLoaded(null)
    api
      .get(id)
      .then((p) => {
        if (cancelled) return
        useProjectStore.getState().load(p)
        markLoaded(p)
        // Un projet déjà commencé s'ouvre sur la vue Projet.
        useEditorStore.getState().setView(hasWallChanges(p) ? 'project' : 'existing')
      })
      .catch((e: unknown) => {
        if (cancelled) return
        setLoadError(e instanceof ApiError ? { message: e.message, details: e.details } : { message: 'Ouverture impossible.', details: [] })
      })
    return () => {
      cancelled = true
    }
  }, [id])

  // Rien ne se perd si l'onglet se ferme.
  useEffect(() => {
    const before = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges()) e.preventDefault()
    }
    window.addEventListener('beforeunload', before)
    window.addEventListener('pagehide', flushOnExit)
    return () => {
      window.removeEventListener('beforeunload', before)
      window.removeEventListener('pagehide', flushOnExit)
    }
  }, [])

  if (loadError)
    return (
      <div className="home">
        <div className="banner-error" role="alert">
          <p>
            <strong>{loadError.message}</strong>
          </p>
          {loadError.details.length > 0 && (
            <ul>
              {loadError.details.slice(0, 10).map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          )}
        </div>
        <p style={{ marginTop: 24 }}>
          <button className="btn" type="button" onClick={onBack}>
            ← Retour aux projets
          </button>
        </p>
      </div>
    )
  if (!project || project.id !== id) return <p className="home">Ouverture du projet…</p>
  return <EditorScreen project={project} onBack={onBack} />
}

function EditorScreen({ project, onBack }: { project: Project; onBack: () => void }) {
  const tool = useEditorStore((s) => s.tool)
  const selection = useEditorStore((s) => s.selection)
  const layout = useEditorStore((s) => s.layout)
  const view = useEditorStore((s) => s.view)
  const [panelTab, setPanelTab] = useState<'properties' | 'budget'>('properties')
  const thickness = useEditorStore((s) => s.newWallThickness)
  const { setTool, select, notify, setNewWallThickness } = useEditorStore.getState()
  const canUndo = useStore(useProjectStore.temporal, (s) => s.pastStates.length > 0)
  const canRedo = useStore(useProjectStore.temporal, (s) => s.futureStates.length > 0)
  const apply = useProjectStore((s) => s.apply)
  const save = useSaveStatus((s) => s.status)

  // Raccourcis globaux, inactifs pendant la saisie dans un champ.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (isTyping(e)) return
      const mod = e.ctrlKey || e.metaKey
      const k = e.key.toLowerCase()
      if (mod && k === 'z') {
        e.preventDefault()
        if (e.shiftKey) history.redo()
        else history.undo()
        return
      }
      if (mod && k === 'y') {
        e.preventDefault()
        history.redo()
        return
      }
      if (mod || e.altKey) return
      const st = useEditorStore.getState()
      if (st.tool === 'wall' && st.draftFrom && /^[0-9.,]$/.test(e.key)) return
      const t = KEYS[k]
      if (t) setTool(t)
      else if ((e.key === 'Delete' || e.key === 'Backspace') && (st.selection?.kind === 'wall' || st.selection?.kind === 'opening')) {
        const sel = st.selection
        const r = useProjectStore.getState().apply((p) => (sel.kind === 'wall' ? deleteWall(p, sel.id) : deleteOpening(p, sel.id)))
        if (r.ok) select(null)
        e.preventDefault()
      }
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [setTool, select])

  const rooms = useMemo(() => computeRooms(project, view), [project, view])
  const totalArea = rooms.reduce((s, r) => s + r.area, 0)
  const budget = useMemo(() => computeBudget(project), [project])
  const locked = view === 'existing' && hasWallChanges(project)

  // À chaque changement du total, afficher brièvement l'écart (« +100 € »).
  const [delta, setDelta] = useState<{ cents: number; id: number } | null>(null)
  const lastTotal = useRef({ projectId: project.id, total: budget.total })
  useEffect(() => {
    const last = lastTotal.current
    if (last.projectId === project.id && last.total !== budget.total) setDelta({ cents: budget.total - last.total, id: Date.now() })
    lastTotal.current = { projectId: project.id, total: budget.total }
  }, [budget.total, project.id])
  useEffect(() => {
    if (!delta) return
    const t = setTimeout(() => setDelta(null), 3000)
    return () => clearTimeout(t)
  }, [delta])

  // Une sélection qui n'existe plus (après annuler) est oubliée.
  const selectedWall = selection?.kind === 'wall' ? project.walls.find((w) => w.id === selection.id) : undefined
  const selectedOpening = selection?.kind === 'opening' ? project.openings.find((o) => o.id === selection.id) : undefined
  const selectedRoom = selection?.kind === 'room' ? rooms.find((r) => r.key === selection.key) : undefined
  const selectionExists = !selection || !!(selectedWall || selectedOpening || selectedRoom)
  useEffect(() => {
    if (!selectionExists) select(null)
  }, [selectionExists, select])

  const download = () => {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${project.id}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="editor">
      <header className="topbar">
        <button className="btn btn-link" type="button" onClick={onBack}>
          ← Projets
        </button>
        <span className="title" data-testid="project-name">
          {project.name}
        </span>
        <button className="btn" type="button" onClick={history.undo} disabled={!canUndo} title="Ctrl+Z">
          Annuler
        </button>
        <button className="btn" type="button" onClick={history.redo} disabled={!canRedo} title="Ctrl+Maj+Z">
          Rétablir
        </button>
        <span className="spacer" />
        <div className="segmented" role="group" aria-label="État affiché">
          {VIEWS.map((v) => (
            <button key={v.id} type="button" className="btn" aria-pressed={view === v.id} title={v.title} onClick={() => useEditorStore.getState().setView(v.id)} data-testid={`view-${v.id}`}>
              {v.label}
            </button>
          ))}
        </div>
        <div className="segmented" role="group" aria-label="Affichage">
          {LAYOUTS.map((l) => (
            <button key={l.id} type="button" className="btn" aria-pressed={layout === l.id} onClick={() => useEditorStore.getState().setLayout(l.id)} data-testid={`layout-${l.id}`}>
              {l.label}
            </button>
          ))}
        </div>
      </header>

      <nav className="sidebar" aria-label="Outils">
        <h2>Outils</h2>
        {TOOLS.map((t) => (
          <button
            key={t.id}
            type="button"
            className="btn tool"
            aria-pressed={tool === t.id}
            onClick={() => setTool(t.id)}
            data-testid={`tool-${t.id}`}
          >
            {t.label}
            <kbd>{t.key}</kbd>
          </button>
        ))}
        {tool === 'wall' && (
          <div className="field" style={{ marginTop: 16 }}>
            <label htmlFor="new-wall-thickness">Épaisseur des nouveaux murs (cm)</label>
            <input
              id="new-wall-thickness"
              inputMode="decimal"
              defaultValue={lengthToInput(thickness, 'cm')}
              onBlur={(e) => {
                const v = parseLength(e.target.value, 'cm')
                if (v) setNewWallThickness(v)
                else {
                  e.target.value = lengthToInput(thickness, 'cm')
                  notify('Épaisseur invalide.')
                }
              }}
            />
            <span className="help">Clique pour poser les points. Tape une longueur puis Entrée. Le tracé s’arrête quand tu rejoins un mur ; sinon Échap ou double-clic. Alt : sans accrochage.</span>
          </div>
        )}
        {TOOL_HELP[tool] && (
          <p className="hint" style={{ fontSize: 14, color: 'var(--text-2)', marginTop: 8 }}>
            {TOOL_HELP[tool]}
          </p>
        )}
      </nav>

      <main className={`workspace layout-${layout}`}>
        {locked && (
          <div className="banner-readonly" role="status" data-testid="readonly-banner">
            <span>{EXISTING_READ_ONLY}</span>
            <button type="button" className="btn" onClick={() => useEditorStore.getState().setView('project')}>
              Passer en vue Projet
            </button>
          </div>
        )}
        {layout !== '3d' && <PlanView />}
        {layout !== '2d' && (
          <View3DLoadGuard>
            <Suspense fallback={<div className="view3d view3d-unavailable">Chargement de la vue 3D…</div>}>
              <View3D />
            </Suspense>
          </View3DLoadGuard>
        )}
      </main>

      <aside className="panel" aria-label={panelTab === 'budget' ? 'Budget' : 'Propriétés'}>
        <div className="segmented tabs" role="group" aria-label="Panneau">
          <button type="button" className="btn" aria-pressed={panelTab === 'properties'} onClick={() => setPanelTab('properties')}>
            Propriétés
          </button>
          <button type="button" className="btn" aria-pressed={panelTab === 'budget'} onClick={() => setPanelTab('budget')} data-testid="tab-budget">
            Budget
          </button>
        </div>
        {panelTab === 'budget' ? (
          <BudgetPanel project={project} />
        ) : selectedWall ? (
          <WallProperties wall={selectedWall} />
        ) : selectedOpening ? (
          <OpeningProperties opening={selectedOpening} />
        ) : selectedRoom && selection?.kind === 'room' ? (
          <RoomProperties room={selectedRoom} at={selection.at} />
        ) : (
          <>
            <BackgroundPanel project={project} />
            <ProjectSettings project={project} apply={apply} />
          </>
        )}
      </aside>

      <footer className="statusbar" aria-live="polite">
        {save.kind === 'saved' && (
          <span className="saved" data-testid="save-status">
            ✓ Enregistré
          </span>
        )}
        {save.kind === 'pending' && <span data-testid="save-status">Modifications non enregistrées…</span>}
        {save.kind === 'saving' && <span data-testid="save-status">Enregistrement…</span>}
        {save.kind === 'error' && (
          <span className="save-error" role="alert" data-testid="save-status">
            ⚠ Échec de l’enregistrement : {save.message}
            <button className="btn" type="button" onClick={retrySave}>
              Réessayer
            </button>
            <button className="btn" type="button" onClick={download}>
              Télécharger le projet
            </button>
          </span>
        )}
        <span data-testid="total-area">
          Surface {formatArea(totalArea)} · {rooms.length} pièce{rooms.length > 1 ? 's' : ''}
        </span>
        <span className="status-total" data-testid="status-total">
          {budget.missingCount > 0 ? 'Total provisoire' : 'Total'} <strong>{formatMoney(budget.total)}</strong>
          {budget.missingCount > 0 && <> · {budget.missingCount} prix à renseigner</>}
        </span>
        {delta && (
          <span key={delta.id} className={`status-delta${delta.cents < 0 ? ' down' : ''}`} data-testid="status-delta">
            {formatMoneyDelta(delta.cents)}
          </span>
        )}
      </footer>
      <DemolishDialog />
    </div>
  )
}

function ProjectSettings({ project, apply }: { project: Project; apply: ReturnType<typeof useProjectStore.getState>['apply'] }) {
  const [name, setName] = useState(project.name)
  useEffect(() => setName(project.name), [project.name])
  const rename = () => {
    const n = name.trim()
    if (!n || n === project.name) return setName(project.name)
    apply((p) => ({ ok: true, project: { ...p, name: n }, value: null }), { anyView: true })
  }
  return (
    <section className="panel-section">
      <h2>Projet</h2>
      <div className="field">
        <label htmlFor="project-name">Nom</label>
        <input id="project-name" value={name} onChange={(e) => setName(e.target.value)} onBlur={rename} onKeyDown={(e) => e.key === 'Enter' && rename()} />
      </div>
      <div className="field">
        <label htmlFor="display-unit">Longueurs saisies en</label>
        <select
          id="display-unit"
          value={project.settings.displayUnit}
          onChange={(e) =>
            apply((p) => ({ ok: true, project: { ...p, settings: { ...p.settings, displayUnit: e.target.value as 'cm' | 'm' } }, value: null }), { anyView: true })
          }
        >
          <option value="m">mètres</option>
          <option value="cm">centimètres</option>
        </select>
      </div>
      <DemolitionPriceField project={project} apply={apply} />
      <p className="hint">Clique sur un mur, une porte, une fenêtre ou une pièce pour voir et modifier ses propriétés.</p>
    </section>
  )
}

/** Prix par défaut d'une démolition : une valeur choisie par l'utilisateur, pas une estimation du marché (docs/SPEC.md). */
function DemolitionPriceField({ project, apply }: { project: Project; apply: ReturnType<typeof useProjectStore.getState>['apply'] }) {
  const current = project.settings.demolitionPrice
  const [text, setText] = useState(moneyToInput(current))
  const [error, setError] = useState<string | null>(null)
  useEffect(() => setText(moneyToInput(current)), [current])
  const commit = () => {
    const v = parseMoney(text)
    if (v === null || v === undefined) {
      setError('Indique un prix en euros, par exemple 100.')
      return
    }
    setError(null)
    if (v !== current) apply((p) => ({ ok: true, project: { ...p, settings: { ...p.settings, demolitionPrice: v } }, value: null }), { anyView: true })
  }
  return (
    <div className={`field${error ? ' has-error' : ''}`}>
      <label htmlFor="demolition-price">Prix par défaut d’une démolition (€ par mur)</label>
      <input id="demolition-price" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
      {error ? <span className="error">{error}</span> : <span className="help">Utilisé pour les prochains murs cassés, sauf les murs porteurs (prix à renseigner). Les lignes déjà créées gardent leur prix.</span>}
    </div>
  )
}
