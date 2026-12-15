/**
 * Panneau de gauche (docs/INTERFACE.md) : sections repliables « Outils » et « Catalogue ».
 * L'état ouvert ou fermé de chaque section est une préférence d'affichage, gardée dans le navigateur, pas dans le projet.
 */
import { useState, type ReactNode } from 'react'
import { CATALOG, ROOM_LABELS, SETS, type CatalogRoom } from '../core/catalog'
import { lengthToInput, parseLength } from '../core/format'
import type { Project } from '../core/schema'
import { useEditorStore, type Placing, type Tool } from '../store/editorStore'

export const TOOLS: { id: Tool; label: string; key: string }[] = [
  { id: 'select', label: 'Sélection', key: 'V' },
  { id: 'wall', label: 'Mur', key: 'M' },
  { id: 'door', label: 'Porte', key: 'P' },
  { id: 'window', label: 'Fenêtre', key: 'F' },
  { id: 'split', label: 'Couper', key: 'C' },
  { id: 'demolish', label: 'Casser', key: 'K' },
  { id: 'measure', label: 'Mesurer', key: 'L' },
]

const TOOL_HELP: Partial<Record<Tool, string>> = {
  door: 'Clique sur un mur pour y poser une porte. Elle s’ouvre du côté du curseur.',
  window: 'Clique sur un mur pour y poser une fenêtre.',
  split: 'Clique sur un mur à l’endroit où le couper en deux.',
  demolish: 'Clique sur un mur pour le casser. Il reste en pointillés sur le plan et une ligne de travaux est ajoutée. Pour n’en casser qu’une partie, coupe-le d’abord.',
  measure: 'Clique deux points pour mesurer une distance. Rien n’est enregistré. Échap pour effacer.',
  calibrate: 'Mise à l’échelle : suis les étapes dans le panneau de droite.',
  place: 'Clique sur le plan pour poser. Près d’un mur, l’objet se met dos au mur. Alt : sans accrochage. Échap : annuler.',
}

const STORAGE_PREFIX = 'mon-plan-3d:sidebar:'

/** Section ouverte ou fermée, retenue d'une visite à l'autre. */
function useOpen(key: string, initial: boolean): [boolean, (v: boolean) => void] {
  const [open, setOpen] = useState(() => {
    try {
      const v = localStorage.getItem(STORAGE_PREFIX + key)
      return v === null ? initial : v === '1'
    } catch {
      return initial
    }
  })
  const set = (v: boolean) => {
    setOpen(v)
    try {
      localStorage.setItem(STORAGE_PREFIX + key, v ? '1' : '0')
    } catch {
      // Stockage indisponible : l'état vaut pour cette visite seulement.
    }
  }
  return [open, set]
}

/** Section repliable : un vrai bouton (clavier, `aria-expanded`) et un contenu masqué quand elle est fermée. */
function Section({
  id,
  title,
  level,
  initial,
  children,
  count,
  forceOpen = false,
}: {
  id: string
  title: string
  level: 'main' | 'sub'
  initial: boolean
  children: ReactNode
  count?: number
  /** Pendant une recherche, les catégories qui ont des résultats s'ouvrent. */
  forceOpen?: boolean
}) {
  const [stored, setOpen] = useOpen(id, initial)
  const open = stored || forceOpen
  const bodyId = `section-${id}`
  return (
    <section className={`fold fold-${level}`}>
      <button type="button" className="fold-head" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)} data-testid={`fold-${id}`}>
        <span className="fold-arrow" aria-hidden="true">
          {open ? '▾' : '▸'}
        </span>
        <span className="fold-title">{title}</span>
        {count !== undefined && <span className="fold-count">{count}</span>}
      </button>
      <div id={bodyId} className="fold-body" hidden={!open}>
        {children}
      </div>
    </section>
  )
}

const samePlacing = (a: Placing | null, b: Placing) => !!a && JSON.stringify(a) === JSON.stringify(b)

/** Recherche sans tenir compte des accents ni des majuscules. */
const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

const cm = (mm: number) => Math.round(mm / 10)

export function Sidebar({ project }: { project: Project }) {
  const tool = useEditorStore((s) => s.tool)
  const placing = useEditorStore((s) => s.placing)
  const thickness = useEditorStore((s) => s.newWallThickness)
  const { setTool, notify, setNewWallThickness, startPlacing } = useEditorStore.getState()
  const [query, setQuery] = useState('')
  const q = fold(query.trim())
  const match = (name: string) => !q || fold(name).includes(q)

  const rooms = Object.keys(ROOM_LABELS) as CatalogRoom[]
  const sets = SETS.filter((s) => match(s.name))
  const mine = project.products.filter((p) => match(p.name))

  const entry = (key: string, p: Placing, name: string, detail: string) => (
    <li key={key}>
      <button type="button" className="btn catalog-item" aria-pressed={samePlacing(placing, p)} onClick={() => startPlacing(p)} data-testid={`catalog-${key}`}>
        <span className="catalog-name">{name}</span>
        <span className="catalog-size">{detail}</span>
      </button>
    </li>
  )

  return (
    <nav className="sidebar" aria-label="Outils et catalogue">
      <Section id="tools" title="Outils" level="main" initial>
        <div className="fold-list">
          {TOOLS.map((t) => (
            <button key={t.id} type="button" className="btn tool" aria-pressed={tool === t.id} onClick={() => setTool(t.id)} data-testid={`tool-${t.id}`}>
              {t.label}
              <kbd>{t.key}</kbd>
            </button>
          ))}
        </div>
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
      </Section>

      <Section id="catalog" title="Catalogue" level="main" initial>
        <div className="field">
          <label htmlFor="catalog-search">Rechercher</label>
          <input id="catalog-search" type="search" value={query} placeholder="Lit, évier…" onChange={(e) => setQuery(e.target.value)} />
        </div>
        {sets.length > 0 && (
          <Section id="catalog-sets" title="Ensembles" level="sub" initial count={sets.length} forceOpen={!!q}>
            <ul className="catalog-list">{sets.map((s) => entry(`set-${s.key}`, { kind: 'set', key: s.key }, s.name, `${s.elements.length} objets`))}</ul>
          </Section>
        )}
        {rooms.map((room) => {
          const items = CATALOG.filter((c) => c.room === room && match(c.name))
          if (items.length === 0) return null
          return (
            <Section key={room} id={`catalog-${room}`} title={ROOM_LABELS[room]} level="sub" initial={false} count={items.length} forceOpen={!!q}>
              <ul className="catalog-list">
                {items.map((c) => entry(c.category, { kind: 'catalog', category: c.category }, c.name, `${cm(c.width)} × ${cm(c.depth)} cm`))}
              </ul>
            </Section>
          )
        })}
        {mine.length > 0 && (
          <Section id="catalog-mine" title="Mes produits" level="sub" initial={false} count={mine.length} forceOpen={!!q}>
            <ul className="catalog-list">
              {mine.map((p) => entry(`product-${p.id}`, { kind: 'product', productId: p.id }, p.name, `${cm(p.width)} × ${cm(p.depth)} cm`))}
            </ul>
          </Section>
        )}
        {q && sets.length === 0 && mine.length === 0 && !CATALOG.some((c) => match(c.name)) && <p className="hint">Aucun objet ne correspond.</p>}
        <p className="hint">Les objets génériques n’ont pas de prix : renseigne-le dans les propriétés de l’objet.</p>
      </Section>

      {TOOL_HELP[tool] && <p className="hint sidebar-help">{TOOL_HELP[tool]}</p>}
    </nav>
  )
}
