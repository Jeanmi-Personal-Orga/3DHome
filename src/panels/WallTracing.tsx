/**
 * Réglages de l'outil Mur (docs/ETAPES.md, étape 6) : tracé Manuel ou Automatique, épaisseur des nouveaux murs,
 * détection des murs de l'image et propositions à accepter ou rejeter. Rien n'est ajouté sans validation.
 */
import { useState } from 'react'
import { isCalibrated } from '../core/background'
import { acceptWalls, toPlan, type Band } from '../core/detect'
import { formatLength, lengthToInput, parseLength } from '../core/format'
import type { Project } from '../core/schema'
import { imageWalls } from '../plan2d/imageWalls'
import { useEditorStore } from '../store/editorStore'
import { useProjectStore } from '../store/projectStore'

/** Le mode Automatique est-il possible ? Sinon, pourquoi. */
export function autoTracing(project: Project): { ok: true } | { ok: false; reason: string } {
  if (!project.background) return { ok: false, reason: 'Importe d’abord une image de ton plan (panneau de droite).' }
  if (!isCalibrated(project.background)) return { ok: false, reason: 'Mets d’abord l’image à l’échelle (panneau de droite) : sans échelle, les murs lus n’auraient pas la bonne taille.' }
  return { ok: true }
}

type OpeningCounts = { door: number; window: number; passage: number; total: number }

function countOpenings(bands: Band[]): OpeningCounts {
  const c = { door: 0, window: 0, passage: 0, total: 0 }
  for (const o of bands.flatMap((b) => b.openings ?? [])) {
    c[o.kind]++
    c.total++
  }
  return c
}

/** « 2 portes, 1 fenêtre et 1 passage » */
function describeOpenings(c: OpeningCounts): string {
  const parts = [
    c.door && `${c.door} porte${c.door > 1 ? 's' : ''}`,
    c.window && `${c.window} fenêtre${c.window > 1 ? 's' : ''}`,
    c.passage && `${c.passage} passage${c.passage > 1 ? 's' : ''}`,
  ].filter(Boolean) as string[]
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} et ${parts.at(-1)}` : (parts[0] ?? '')
}

/** `proposalsOnly` : hors de l'outil Mur, seules les propositions en attente restent affichées. */
export function WallTracing({ project, proposalsOnly = false }: { project: Project; proposalsOnly?: boolean }) {
  const mode = useEditorStore((s) => s.wallMode)
  const thickness = useEditorStore((s) => s.newWallThickness)
  const proposals = useEditorStore((s) => s.proposals)
  const selected = useEditorStore((s) => s.selectedProposal)
  const { setWallMode, setNewWallThickness, notify, setProposals, setTool, setProposalOpenings } = useEditorStore.getState()
  const auto = autoTracing(project)
  const effective = auto.ok ? mode : 'manual'
  const [busy, setBusy] = useState(false)
  const withOpenings = useEditorStore((s) => s.proposalOpenings)
  const unit = project.settings.displayUnit

  const detect = async () => {
    const bg = project.background
    if (!bg) return
    setBusy(true)
    const d = await imageWalls(bg.imageId)
    setBusy(false)
    if (!d.ok) {
      setWallMode('manual')
      return notify(d.reason)
    }
    setProposals(d.bands)
    // Outil Sélection : un clic sur un mur proposé le sélectionne, au lieu de commencer un tracé.
    setTool('select')
    const n = countOpenings(d.bands)
    notify(`${d.bands.length} murs proposés${n.total ? `, avec ${describeOpenings(n)}` : ''}, en pointillés sur le plan. Vérifie-les avant de les accepter.`)
  }

  /** Ajoute des murs proposés au projet, en une seule opération ; renvoie le nombre de murs créés. */
  const accept = (bands: Band[]) => {
    const bg = project.background
    if (!bg) return null
    const r = useProjectStore.getState().apply((p) =>
      acceptWalls(p, toPlan(bands, bg), {
        height: p.settings.wallHeight,
        // Comme un tracé à la main : en vue Projet, un mur ajouté est un mur nouveau.
        status: useEditorStore.getState().view === 'project' ? 'new' : 'existing',
        structure: 'unknown',
      }, useEditorStore.getState().proposalOpenings),
    )
    if (!r.ok) {
      notify(r.reason)
      return null
    }
    return r.value
  }

  const acceptAll = () => {
    if (!proposals) return
    const r = accept(proposals)
    if (!r) return
    setProposals(null)
    const opened = r.openingIds.length ? `, ${r.openingIds.length} ouvertures percées` : ''
    const notPlaced = r.openingsSkipped ? ` (${r.openingsSkipped} ouverture${r.openingsSkipped > 1 ? 's' : ''} sans place)` : ''
    notify(`${proposals.length - r.skipped} murs ajoutés${r.skipped ? ` (${r.skipped} déjà tracés)` : ''}${opened}${notPlaced}. Un seul Ctrl+Z les retire.`)
  }
  const acceptOne = (i: number) => {
    if (!proposals || !accept([proposals[i]!])) return
    setProposals(proposals.filter((_, k) => k !== i))
  }
  const rejectOne = (i: number) => proposals && setProposals(proposals.filter((_, k) => k !== i))

  const counts = proposals ? countOpenings(proposals) : null
  const selectedOpenings = proposals && selected !== null ? countOpenings([proposals[selected]!]) : null
  const selectedWall = proposals && selected !== null && project.background ? toPlan([proposals[selected]!], project.background)[0] : null

  const proposalPanel = proposals && (
    <div className="callout proposals" data-testid="proposals">
      <p>
        <strong>{proposals.length} murs proposés</strong>
        {counts && counts.total > 0 && <> avec {describeOpenings(counts)}</>}, en pointillés. Clique sur l’un d’eux pour le voir. Rien n’est ajouté sans ton
        accord.
      </p>
      {counts && counts.total > 0 && (
        <label className="check">
          <input type="checkbox" checked={withOpenings} onChange={(e) => setProposalOpenings(e.target.checked)} data-testid="proposals-openings" />
          Avec les portes et fenêtres
        </label>
      )}
      {selectedWall && selected !== null && (
        <div className="proposal-selected" data-testid="proposal-selected">
          <p>
            Mur proposé : {formatLength(Math.round(Math.hypot(selectedWall.b.x - selectedWall.a.x, selectedWall.b.y - selectedWall.a.y)), unit)}, épaisseur{' '}
            {formatLength(selectedWall.thickness, 'cm')}
            {selectedOpenings && selectedOpenings.total > 0 && <>, avec {describeOpenings(selectedOpenings)}</>}
          </p>
          <div className="row">
            <button type="button" className="btn btn-small" onClick={() => acceptOne(selected)} data-testid="proposal-accept">
              Accepter ce mur
            </button>
            <button type="button" className="btn btn-small" onClick={() => rejectOne(selected)} data-testid="proposal-reject">
              Rejeter
            </button>
          </div>
        </div>
      )}
      <div className="row">
        <button type="button" className="btn btn-primary" onClick={acceptAll} data-testid="proposals-accept-all">
          Tout accepter
        </button>
        <button type="button" className="btn" onClick={() => setProposals(null)} data-testid="proposals-reject-all">
          Tout rejeter
        </button>
      </div>
    </div>
  )
  if (proposalsOnly) return proposalPanel

  return (
    <div className="wall-tracing">
      <div className="segmented tracing-mode" role="group" aria-label="Mode de tracé">
        <button type="button" className="btn" aria-pressed={effective === 'manual'} onClick={() => setWallMode('manual')} data-testid="mode-manual">
          Manuel
        </button>
        <button
          type="button"
          className="btn"
          aria-pressed={effective === 'auto'}
          disabled={!auto.ok}
          aria-describedby={auto.ok ? undefined : 'auto-unavailable'}
          onClick={() => setWallMode('auto')}
          data-testid="mode-auto"
        >
          Automatique
        </button>
      </div>
      {!auto.ok && (
        <p id="auto-unavailable" className="hint" data-testid="auto-unavailable">
          Mode Automatique indisponible. {auto.reason}
        </p>
      )}

      <div className="field" key={thickness}>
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
        {effective === 'auto' && <span className="help">Proposée d’après le trait de l’image quand tu suis un mur. Tu peux la changer.</span>}
      </div>

      {effective === 'manual' ? (
        <p className="hint">Clique pour poser les points. Tape une longueur puis Entrée. Le tracé s’arrête quand tu rejoins un mur ; sinon Échap ou double-clic. Alt : sans accrochage.</p>
      ) : (
        <>
          <p className="hint">Suis les murs de l’image : le point s’accroche à leur axe, à leurs angles et à leurs raccords. Alt : sans accrochage.</p>
          {!proposals ? (
            <button type="button" className="btn" disabled={busy} onClick={() => void detect()} data-testid="detect-walls">
              {busy ? 'Lecture de l’image…' : 'Détecter les murs'}
            </button>
          ) : (
            proposalPanel
          )}
        </>
      )}
    </div>
  )
}
