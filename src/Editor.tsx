import { Component, lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { rememberProject } from './panels/received'
import { useStore } from 'zustand'
import { api, ApiError } from './api'
import { hasWallChanges } from './core/costs'
import { adjacentLevel, computeProjectBudget, levelList, levelViews } from './core/levels'
import { formatArea, formatMoney, formatMoneyDelta, moneyToInput, parseMoney } from './core/format'
import { deleteItem, duplicateItem, rotateItem } from './core/furniture'
import { deleteOpening } from './core/openings'
import { computeRooms } from './core/rooms'
import type { Project } from './core/schema'
import { deleteWall } from './core/walls'
import { PlanView } from './plan2d/PlanView'
import { WallProperties } from './panels/WallProperties'
import { OpeningProperties } from './panels/OpeningProperties'
import { RoomProperties } from './panels/RoomProperties'
import { BackgroundPanel } from './panels/BackgroundPanel'
import { RoomNamesPanel } from './panels/RoomNamesPanel'
import { BudgetPanel } from './panels/BudgetPanel'
import { DemolishDialog } from './panels/DemolishDialog'
import { ItemProperties } from './panels/ItemProperties'
import { FittingProperties } from './panels/FittingProperties'
import { RunProperties } from './panels/RunProperties'
import { deleteRun, runsOfView } from './core/runs'
import { deleteFitting, fittingsOfView } from './core/fittings'
import { Sidebar } from './panels/Sidebar'
import { PrintSheet } from './panels/PrintSheet'
import { flushOnExit, hasUnsavedChanges, markLoaded, retrySave, useSaveStatus } from './store/autosave'
import { useEditorStore, type Layout, type Tool } from './store/editorStore'
import { EXISTING_READ_ONLY, history, useProjectStore } from './store/projectStore'
import type { ViewKind } from './core/rooms'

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

const KEYS: Record<string, Tool> = { v: 'select', m: 'wall', p: 'door', f: 'window', c: 'split', k: 'demolish', l: 'measure', e: 'fitting' }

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
        rememberProject(p.id)
        useProjectStore.getState().load(p)
        markLoaded(p)
        // Un projet déjà commencé s'ouvre sur la vue Projet.
        useEditorStore.getState().setView(levelViews(p).some(({ view }) => hasWallChanges(view)) ? 'project' : 'existing')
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
  const selection = useEditorStore((s) => s.selection)
  const layout = useEditorStore((s) => s.layout)
  const view = useEditorStore((s) => s.view)
  const [panelTab, setPanelTab] = useState<'properties' | 'budget'>('properties')
  const [printing, setPrinting] = useState(false)
  const { setTool, select, notify } = useEditorStore.getState()
  const canUndo = useStore(useProjectStore.temporal, (s) => s.pastStates.length > 0)
  const canRedo = useStore(useProjectStore.temporal, (s) => s.futureStates.length > 0)
  const apply = useProjectStore((s) => s.apply)
  const doc = useProjectStore((s) => s.doc)!
  const levelId = useProjectStore((s) => s.levelId)
  const levels = levelList(doc)
  const save = useSaveStatus((s) => s.status)

  // Autre niveau (choisi, ou ramené par Annuler) : la sélection ne vaut plus.
  useEffect(() => select(null), [levelId, select])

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
      const st = useEditorStore.getState()
      const item = st.selection?.kind === 'item' ? st.selection.id : null
      if (mod && k === 'd') {
        e.preventDefault()
        if (!item) return
        const r = useProjectStore.getState().apply((p) => duplicateItem(p, item))
        if (r.ok) select({ kind: 'item', id: r.value.itemId })
        else notify(r.reason)
        return
      }
      if (mod || e.altKey) return
      if (e.key === 'PageUp' || e.key === 'PageDown') {
        const ps = useProjectStore.getState()
        const next = ps.doc && adjacentLevel(ps.doc, ps.levelId, e.key === 'PageUp' ? 1 : -1)
        if (next) ps.setLevel(next.id)
        e.preventDefault()
        return
      }
      if (k === 'r' && item) {
        const r = useProjectStore.getState().apply((p) => rotateItem(p, item, 90))
        if (!r.ok) notify(r.reason)
        e.preventDefault()
        return
      }
      if (st.tool === 'wall' && st.draftFrom && /^[0-9.,]$/.test(e.key)) return
      const t = KEYS[k]
      if (t) setTool(t)
      else if ((e.key === 'Delete' || e.key === 'Backspace') && (st.selection?.kind === 'wall' || st.selection?.kind === 'opening' || st.selection?.kind === 'item' || st.selection?.kind === 'fitting' || st.selection?.kind === 'run')) {
        const sel = st.selection
        const r = useProjectStore
          .getState()
          .apply((p) => (sel.kind === 'wall' ? deleteWall(p, sel.id) : sel.kind === 'item' ? deleteItem(p, sel.id) : sel.kind === 'fitting' ? deleteFitting(p, sel.id) : sel.kind === 'run' ? deleteRun(p, sel.id) : deleteOpening(p, sel.id)))
        if (r.ok) select(null)
        e.preventDefault()
      }
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [setTool, select, notify])

  const rooms = useMemo(() => computeRooms(project, view), [project, view])
  const totalArea = rooms.reduce((s, r) => s + r.area, 0)
  // La barre d'état montre le total du logement entier, tous niveaux.
  const budget = useMemo(() => computeProjectBudget(doc), [doc])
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
  // Les meubles n'existent que dans la vue Projet.
  const selectedItem = selection?.kind === 'item' && view === 'project' ? project.items.find((i) => i.id === selection.id) : undefined
  const selectedFitting = selection?.kind === 'fitting' ? fittingsOfView(project, view).find((f) => f.id === selection.id) : undefined
  const selectedRun = selection?.kind === 'run' ? runsOfView(project, view).find((r) => r.id === selection.id) : undefined
  const selectionExists = !selection || !!(selectedWall || selectedOpening || selectedRoom || selectedItem || selectedFitting || selectedRun)
  useEffect(() => {
    if (!selectionExists) select(null)
  }, [selectionExists, select])

  const download = () => {
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' })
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
        <select
          className="level-select"
          aria-label="Niveau affiché"
          title="Niveau affiché (Page précédente / Page suivante)"
          value={levelId}
          onChange={(e) => useProjectStore.getState().setLevel(e.target.value)}
          data-testid="level-select"
        >
          {[...levels].reverse().map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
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
        <button className="btn" type="button" onClick={() => setPrinting(true)} data-testid="print-open" title="Plan et budget sur des pages A4">
          Imprimer
        </button>
        <div className="segmented" role="group" aria-label="Affichage">
          {LAYOUTS.map((l) => (
            <button key={l.id} type="button" className="btn" aria-pressed={layout === l.id} onClick={() => useEditorStore.getState().setLayout(l.id)} data-testid={`layout-${l.id}`}>
              {l.label}
            </button>
          ))}
        </div>
      </header>

      <Sidebar project={project} />
      {printing && <PrintSheet doc={doc} view={view} onClose={() => setPrinting(false)} />}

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
          <BudgetPanel project={project} doc={doc} />
        ) : selectedWall ? (
          <WallProperties wall={selectedWall} />
        ) : selectedOpening ? (
          <OpeningProperties opening={selectedOpening} />
        ) : selectedItem ? (
          <ItemProperties item={selectedItem} />
        ) : selectedFitting ? (
          <FittingProperties fitting={selectedFitting} />
        ) : selectedRun ? (
          <RunProperties run={selectedRun} />
        ) : selectedRoom && selection?.kind === 'room' ? (
          <RoomProperties room={selectedRoom} at={selection.at} />
        ) : (
          <>
            <BackgroundPanel project={project} />
            {/* Les propositions ne valent que pour ce niveau, cette vue et cette image : le panneau repart de zéro si l'un change. */}
            <RoomNamesPanel key={`${levelId}:${view}:${project.background?.imageId ?? ''}`} project={project} />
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
          {levels.length > 1 && <>{levels.find((l) => l.id === levelId)?.name} · </>}Surface {formatArea(totalArea)} · {rooms.length} pièce{rooms.length > 1 ? 's' : ''}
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
