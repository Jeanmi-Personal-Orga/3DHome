/**
 * Panneau de gauche (docs/INTERFACE.md) : sections repliables « Outils » et « Catalogue ».
 * L'état ouvert ou fermé de chaque section est une préférence d'affichage, gardée dans le navigateur, pas dans le projet.
 */
import { useState, type ReactNode } from 'react'
import { CATALOG, ROOM_LABELS, SETS, type CatalogRoom } from '../core/catalog'
import { FITTING_KIND_ORDER, FITTINGS } from '../core/fittings'
import { RUN_KIND_ORDER, RUNS } from '../core/runs'
import type { Project } from '../core/schema'
import { useEditorStore, type Placing, type Tool } from '../store/editorStore'
import { usePreference } from '../ui/usePreference'
import { LibraryList, useLibraryCount } from './LibrarySection'
import { ProductImport } from './ProductImport'
import { ShopLinks } from './ShopLinks'
import { ROOM_SEARCH } from '../core/shops'
import { WallTracing } from './WallTracing'
import { LevelsSection } from './LevelsSection'
import { useProjectStore } from '../store/projectStore'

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
  run: 'Clique point par point : le tracé s’accroche aux points électriques et d’eau, aux autres tracés et aux angles de 45°. Double-clic ou Entrée pour finir, Échap pour annuler, Alt : sans accrochage.',
  fitting: 'Clique près d’un mur : le point se pose sur sa face, du côté du clic. Un point lumineux se pose où tu cliques. En vue Projet, il est « à créer » et compte dans les travaux.',
  place: 'Clique sur le plan pour poser. Près d’un mur, l’objet se met dos au mur. Alt : sans accrochage. Échap : annuler.',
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
  lazy = false,
}: {
  id: string
  title: string
  level: 'main' | 'sub'
  initial: boolean
  children: ReactNode
  count?: number
  /** Pendant une recherche, les catégories qui ont des résultats s'ouvrent. */
  forceOpen?: boolean
  /** Contenu construit seulement quand la section est ouverte : ses champs n'existent pas, même cachés, quand elle est fermée. */
  lazy?: boolean
}) {
  const [stored, setOpen] = usePreference(`sidebar:${id}`, initial)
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
        {open || !lazy ? children : null}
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
  const fittingKind = useEditorStore((s) => s.fittingKind)
  const runKind = useEditorStore((s) => s.runKind)
  const { setTool, startPlacing, setFittingKind, setRunKind } = useEditorStore.getState()
  const levelCount = useProjectStore((s) => (s.doc ? s.doc.levels.length + 1 : 1))
  const [query, setQuery] = useState('')
  const q = fold(query.trim())
  const match = (name: string) => !q || fold(name).includes(q)

  const rooms = Object.keys(ROOM_LABELS) as CatalogRoom[]
  const sets = SETS.filter((s) => match(s.name))
  const mine = project.products.filter((p) => match(p.name))
  const libraryCount = useLibraryCount(match)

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
      <Section id="levels" title="Niveaux" level="main" initial={false} count={levelCount} lazy>
        <LevelsSection />
      </Section>
      <Section id="tools" title="Outils" level="main" initial>
        <div className="fold-list">
          {TOOLS.map((t) => (
            <button key={t.id} type="button" className="btn tool" aria-pressed={tool === t.id} onClick={() => setTool(t.id)} data-testid={`tool-${t.id}`}>
              {t.label}
              <kbd>{t.key}</kbd>
            </button>
          ))}
        </div>
        {tool === 'wall' ? <WallTracing project={project} /> : <WallTracing project={project} proposalsOnly />}
      </Section>

      <Section id="fittings" title="Électricité et eau" level="main" initial={false}>
        {(['electricity', 'water'] as const).map((group) => (
          <div key={group} className="fold-list" role="group" aria-label={group === 'electricity' ? 'Électricité' : 'Eau'}>
            {FITTING_KIND_ORDER.filter((k) => FITTINGS[k].group === group).map((k) => (
              <button
                key={k}
                type="button"
                className="btn tool"
                aria-pressed={tool === 'fitting' && fittingKind === k}
                onClick={() => setFittingKind(k)}
                data-testid={`fitting-kind-${k}`}
              >
                {FITTINGS[k].label}
                <span className={`fitting-mark ${group}`} aria-hidden="true">
                  {FITTINGS[k].mark}
                </span>
              </button>
            ))}
          </div>
        ))}
        <div className="fold-list" role="group" aria-label="Tracés">
          <p className="fold-sub">Tracés (au mètre)</p>
          {RUN_KIND_ORDER.map((k) => (
            <button key={k} type="button" className="btn tool" aria-pressed={tool === 'run' && runKind === k} onClick={() => setRunKind(k)} data-testid={`run-kind-${k}`}>
              {RUNS[k].label}
              <svg className="run-mark" width="30" height="10" viewBox="0 0 30 10" aria-hidden="true">
                <line x1="1" y1="5" x2="29" y2="5" stroke="currentColor" strokeWidth={RUNS[k].width} strokeDasharray={RUNS[k].dash ?? undefined} />
              </svg>
            </button>
          ))}
        </div>
        <p className="hint">Les prix se renseignent dans les propriétés de chaque point ou tracé. Aucun prix n’est proposé par défaut.</p>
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
                {items.map((c) => entry(c.key, { kind: 'catalog', key: c.key }, c.name, `${cm(c.width)} × ${cm(c.depth)} cm`))}
              </ul>
              <ShopLinks words={ROOM_SEARCH[room]} testId={`shops-${room}`} />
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
        {(!q || libraryCount > 0) && (
          <Section id="catalog-library" title="Ma bibliothèque" level="sub" initial={false} count={libraryCount} forceOpen={!!q}>
            <LibraryList match={match} forceOpen={!!q} placing={placing} />
          </Section>
        )}
        <ProductImport project={project} />
        {q && <ShopLinks words={query.trim()} testId="shops-query" />}
        {q && sets.length === 0 && mine.length === 0 && libraryCount === 0 && !CATALOG.some((c) => match(c.name)) && <p className="hint">Aucun objet ne correspond.</p>}
        <p className="hint">Les objets génériques n’ont pas de prix : renseigne-le dans les propriétés de l’objet.</p>
      </Section>

      {TOOL_HELP[tool] && <p className="hint sidebar-help">{TOOL_HELP[tool]}</p>}
    </nav>
  )
}
