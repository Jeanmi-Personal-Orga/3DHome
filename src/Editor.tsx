import { useEffect, useState } from 'react'
import { useStore } from 'zustand'
import { api, ApiError } from './api'
import { lengthToInput, parseLength } from './core/format'
import type { Project } from './core/schema'
import { deleteWall } from './core/walls'
import { PlanView } from './plan2d/PlanView'
import { WallProperties } from './panels/WallProperties'
import { flushOnExit, hasUnsavedChanges, markLoaded, retrySave, useSaveStatus } from './store/autosave'
import { useEditorStore, type Tool } from './store/editorStore'
import { history, useProjectStore } from './store/projectStore'

const TOOLS: { id: Tool; label: string; key: string }[] = [
  { id: 'select', label: 'Sélection', key: 'V' },
  { id: 'wall', label: 'Mur', key: 'M' },
  { id: 'split', label: 'Couper', key: 'C' },
]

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
      if (k === 'v') setTool('select')
      else if (k === 'm') setTool('wall')
      else if (k === 'c') setTool('split')
      else if ((e.key === 'Delete' || e.key === 'Backspace') && st.selection?.kind === 'wall') {
        const id = st.selection.id
        const r = useProjectStore.getState().apply((p) => deleteWall(p, id))
        if (r.ok) select(null)
        e.preventDefault()
      }
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [setTool, select])

  // Une sélection qui n'existe plus (après annuler) est oubliée.
  const selectedWall = selection?.kind === 'wall' ? project.walls.find((w) => w.id === selection.id) : undefined
  useEffect(() => {
    if (selection && !selectedWall) select(null)
  }, [selection, selectedWall, select])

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
            <span className="help">Clique pour poser les points. Tape une longueur puis Entrée. Échap ou double-clic pour finir. Alt : sans accrochage.</span>
          </div>
        )}
        {tool === 'split' && <p className="hint" style={{ fontSize: 14, color: 'var(--text-2)' }}>Clique sur un mur à l’endroit où le couper en deux.</p>}
      </nav>

      <main style={{ display: 'contents' }}>
        <PlanView />
      </main>

      <aside className="panel" aria-label="Propriétés">
        {selectedWall ? (
          <WallProperties wall={selectedWall} />
        ) : (
          <ProjectSettings project={project} apply={apply} />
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
        <span>
          {project.walls.length} mur{project.walls.length > 1 ? 's' : ''}
        </span>
      </footer>
    </div>
  )
}

function ProjectSettings({ project, apply }: { project: Project; apply: ReturnType<typeof useProjectStore.getState>['apply'] }) {
  const [name, setName] = useState(project.name)
  useEffect(() => setName(project.name), [project.name])
  const rename = () => {
    const n = name.trim()
    if (!n || n === project.name) return setName(project.name)
    apply((p) => ({ ok: true, project: { ...p, name: n }, value: null }))
  }
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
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
            apply((p) => ({ ok: true, project: { ...p, settings: { ...p.settings, displayUnit: e.target.value as 'cm' | 'm' } }, value: null }))
          }
        >
          <option value="m">mètres</option>
          <option value="cm">centimètres</option>
        </select>
      </div>
      <p className="hint">Clique sur un mur pour voir et modifier ses propriétés.</p>
    </section>
  )
}
