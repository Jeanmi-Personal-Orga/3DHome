import { useEffect, useRef, useState } from 'react'
import { api, ApiError } from '../api'
import { calibrate, DEFAULT_MM_PER_PIXEL } from '../core/background'
import { dist } from '../core/geometry'
import { formatLength, parseLength } from '../core/format'
import type { Project } from '../core/schema'
import { useProjectStore } from '../store/projectStore'
import { useEditorStore } from '../store/editorStore'

const fr1 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })

export function BackgroundPanel({ project }: { project: Project }) {
  const apply = useProjectStore((s) => s.apply)
  const tool = useEditorStore((s) => s.tool)
  const calibration = useEditorStore((s) => s.calibration)
  const { setTool, notify } = useEditorStore.getState()
  const bg = project.background
  const [busy, setBusy] = useState(false)
  const [opacity, setOpacity] = useState(bg?.opacity ?? 0.5)
  useEffect(() => setOpacity(bg?.opacity ?? 0.5), [bg?.opacity])
  const fileRef = useRef<HTMLInputElement>(null)

  const setBg = (patch: Partial<NonNullable<Project['background']>> | null) =>
    apply((p) => ({ ok: true, project: { ...p, background: patch === null ? null : p.background && { ...p.background, ...patch } }, value: null }), { anyView: true })

  const upload = async (file: File) => {
    setBusy(true)
    try {
      const { id } = await api.uploadImage(file)
      apply((p) => ({
        ok: true,
        project: { ...p, background: { imageId: id, mmPerPixel: DEFAULT_MM_PER_PIXEL, x: 0, y: 0, opacity: 0.5, locked: false } },
        value: null,
      }), { anyView: true })
      setTool('calibrate')
      notify('Image importée. Clique deux points dont tu connais la distance réelle pour la mettre à l’échelle.')
    } catch (e) {
      notify(e instanceof ApiError ? e.message : 'Import impossible.')
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  return (
    <section className="panel-section" aria-labelledby="bg-title">
      <h2 id="bg-title">Plan de fond</h2>
      <input
        ref={fileRef}
        id="bg-file"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        data-testid="bg-file"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void upload(f)
        }}
      />
      {!bg ? (
        <>
          <p className="hint">Importe une image de ton plan (PNG, JPG ou WebP). Pour un PDF, fais d’abord une capture d’écran.</p>
          <button type="button" className="btn" disabled={busy} onClick={() => fileRef.current?.click()}>
            {busy ? 'Import…' : 'Importer un plan'}
          </button>
        </>
      ) : (
        <>
          {tool === 'calibrate' ? (
            <CalibrationSteps project={project} points={calibration} />
          ) : (
            <button type="button" className="btn" onClick={() => setTool('calibrate')}>
              Mettre à l’échelle
            </button>
          )}
          <p className="hint" data-testid="bg-scale">
            Échelle : 1 pixel = {fr1.format(bg.mmPerPixel)} mm
          </p>
          <div className="field">
            <label htmlFor="bg-opacity">Opacité : {Math.round(opacity * 100)} %</label>
            <input
              id="bg-opacity"
              className="range"
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={opacity}
              onChange={(e) => setOpacity(Number(e.target.value))}
              onPointerUp={() => setBg({ opacity })}
              onKeyUp={() => setBg({ opacity })}
            />
          </div>
          <label className="check">
            <input type="checkbox" checked={bg.locked} onChange={(e) => setBg({ locked: e.target.checked })} />
            Verrouiller l’image
          </label>
          {!bg.locked && <p className="hint">Image déverrouillée : avec l’outil Sélection, glisse-la pour la placer sous tes murs.</p>}
          <div className="row">
            <button type="button" className="btn" disabled={busy} onClick={() => fileRef.current?.click()}>
              Remplacer
            </button>
            <button type="button" className="btn btn-danger" onClick={() => setBg(null)}>
              Retirer
            </button>
          </div>
        </>
      )}
    </section>
  )
}

function CalibrationSteps({ project, points }: { project: Project; points: { x: number; y: number }[] }) {
  const apply = useProjectStore((s) => s.apply)
  const { setTool, notify } = useEditorStore.getState()
  const unit = project.settings.displayUnit
  const [text, setText] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (points.length === 2) inputRef.current?.focus()
  }, [points.length])

  const validate = () => {
    const real = parseLength(text, unit)
    if (!real) return notify('Distance invalide.')
    const r = apply((p) => {
      const c = calibrate(p.background!, points[0]!, points[1]!, real)
      return c.ok ? { ok: true, project: { ...p, background: c.background }, value: null } : c
    }, { anyView: true })
    if (!r.ok) return notify(r.reason)
    setText('')
    setTool('select')
    notify(`Plan mis à l’échelle : ${formatLength(real, unit)} entre les deux points.`)
  }

  return (
    <div className="callout" data-testid="calibration-steps">
      {points.length < 2 ? (
        <p>
          {points.length === 0 ? 'Clique le premier point' : 'Clique le second point'} d’une longueur connue sur l’image (par exemple les deux bouts d’un
          mur mesuré). Choisis la plus grande possible.
        </p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            validate()
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          <p>Distance actuelle sur l’image : {formatLength(Math.round(dist(points[0]!, points[1]!)), unit)}.</p>
          <div className="field">
            <label htmlFor="calib-distance">Distance réelle ({unit})</label>
            <input id="calib-distance" ref={inputRef} inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <div className="row">
            <button type="submit" className="btn btn-primary">
              Appliquer
            </button>
          </div>
        </form>
      )}
      <button type="button" className="btn btn-link" onClick={() => setTool('select')} style={{ marginTop: 8 }}>
        Annuler
      </button>
    </div>
  )
}

