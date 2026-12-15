/** Éditeur SVG du plan. Tout est dérivé du projet ; la vue ne stocke aucune géométrie (règle 1). */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { add, cross, dist, leftNormal, normalize, projectOnSegment, scale, sub, type Vec } from '../core/geometry'
import { computeOutlines } from '../core/outline'
import { formatLength, parseLength } from '../core/format'
import { pointAtDistance, snapPoint } from '../core/snap'
import { addWall, getNode, moveNode, splitWall } from '../core/walls'
import type { Opening, Project, Wall } from '../core/schema'
import { history, useProjectStore } from '../store/projectStore'
import { useEditorStore } from '../store/editorStore'

type View = { scale: number; ox: number; oy: number } // px par mm, décalage en px
const SNAP_PX = 10
const MIN_SCALE = 0.005
const MAX_SCALE = 2

const isTyping = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
}

const toPath = (poly: Vec[]) => poly.map((v, i) => `${i ? 'L' : 'M'}${v.x} ${v.y}`).join(' ') + ' Z'

function fitView(p: Project, w: number, h: number): View {
  if (p.nodes.length === 0 || w === 0 || h === 0) return { scale: 0.08, ox: w / 2, oy: h / 2 }
  const xs = p.nodes.map((n) => n.x)
  const ys = p.nodes.map((n) => n.y)
  const minX = Math.min(...xs) - 500
  const maxX = Math.max(...xs) + 500
  const minY = Math.min(...ys) - 500
  const maxY = Math.max(...ys) + 500
  const s = Math.min(MAX_SCALE, (w * 0.85) / (maxX - minX || 1), (h * 0.85) / (maxY - minY || 1))
  return { scale: s, ox: w / 2 - ((minX + maxX) / 2) * s, oy: h / 2 - ((minY + maxY) / 2) * s }
}

export function PlanView() {
  const project = useProjectStore((s) => s.project)!
  const apply = useProjectStore((s) => s.apply)
  const tool = useEditorStore((s) => s.tool)
  const selection = useEditorStore((s) => s.selection)
  const draftFrom = useEditorStore((s) => s.draftFrom)
  const typed = useEditorStore((s) => s.typed)
  const message = useEditorStore((s) => s.message)
  const { select, setDraft, setTyped, notify, clearMessage } = useEditorStore.getState()

  const wrapRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [view, setView] = useState<View | null>(null)
  const [cursor, setCursor] = useState<Vec | null>(null)
  const [alt, setAlt] = useState(false)
  const [hoverWall, setHoverWall] = useState<string | null>(null)
  const [spaceDown, setSpaceDown] = useState(false)
  const [panning, setPanning] = useState(false)
  const panRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null)
  const dragRef = useRef<{ nodeId: string; end: () => void } | null>(null)
  const chainStartRef = useRef<Vec | null>(null)

  // Taille de la zone, puis cadrage initial sur le plan.
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setSize({ w: entry.contentRect.width, h: entry.contentRect.height })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    if (!view && size.w > 0) setView(fitView(project, size.w, size.h))
  }, [size, view, project])

  const v = view ?? { scale: 0.08, ox: 0, oy: 0 }
  const tolerance = SNAP_PX / v.scale

  const toMm = useCallback(
    (clientX: number, clientY: number): Vec => {
      const r = svgRef.current!.getBoundingClientRect()
      return { x: (clientX - r.left - v.ox) / v.scale, y: (clientY - r.top - v.oy) / v.scale }
    },
    [v.ox, v.oy, v.scale],
  )

  const visibleWalls = useMemo(() => project.walls.filter((w) => w.status !== 'demolished'), [project.walls])
  const outlines = useMemo(() => computeOutlines(project, (w) => w.status !== 'demolished'), [project])

  // Point visé par l'outil Mur, avec accrochage ou longueur tapée.
  const snap = useMemo(() => {
    if (tool !== 'wall' || !cursor) return null
    return snapPoint(project, cursor, { from: draftFrom ?? undefined, tolerance, disabled: alt })
  }, [tool, cursor, project, draftFrom, tolerance, alt])
  const typedLength = typed ? parseLength(typed, project.settings.displayUnit) : null
  const target: Vec | null =
    draftFrom && cursor && typedLength ? pointAtDistance(draftFrom, cursor, typedLength, !alt) : (snap?.point ?? null)

  const commitPoint = useCallback(
    (pt: Vec) => {
      if (!draftFrom) {
        chainStartRef.current = pt
        setDraft(pt)
        return
      }
      const r = apply((p) =>
        addWall(p, draftFrom, pt, {
          thickness: useEditorStore.getState().newWallThickness,
          height: p.settings.wallHeight,
          status: 'existing',
          structure: 'unknown',
        }),
      )
      if (!r.ok) {
        if (dist(draftFrom, pt) >= 1) notify(r.reason)
        return
      }
      // Revenir au point de départ ferme la pièce et termine le tracé.
      const start = chainStartRef.current
      if (start && dist(start, pt) < 1) {
        setDraft(null)
        chainStartRef.current = null
      } else setDraft(pt)
    },
    [draftFrom, apply, setDraft, notify],
  )

  // Clavier propre au plan : longueur tapée, Entrée, Échap, espace (déplacer la vue), Alt.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAlt(true)
      if (isTyping(e)) return
      if (e.key === ' ') {
        setSpaceDown(true)
        e.preventDefault()
        return
      }
      const st = useEditorStore.getState()
      if (st.tool === 'wall' && st.draftFrom) {
        if (/^[0-9.,]$/.test(e.key) && !e.ctrlKey && !e.metaKey) {
          setTyped(st.typed + e.key)
          e.preventDefault()
          return
        }
        if (e.key === 'Backspace' && st.typed) {
          setTyped(st.typed.slice(0, -1))
          e.preventDefault()
          return
        }
        if (e.key === 'Enter' && target) {
          commitPoint(target)
          e.preventDefault()
          return
        }
      }
      if (e.key === 'Escape') {
        if (st.typed) setTyped('')
        else if (st.draftFrom) {
          setDraft(null)
          chainStartRef.current = null
        } else select(null)
      }
    }
    const up = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAlt(false)
      if (e.key === ' ') setSpaceDown(false)
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [target, commitPoint, setTyped, setDraft, select])

  // Molette : zoom autour du curseur (écouteur non passif pour bloquer le défilement de la page).
  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const px = e.clientX - r.left
      const py = e.clientY - r.top
      setView((c) => {
        if (!c) return c
        const s = Math.min(MAX_SCALE, Math.max(MIN_SCALE, c.scale * Math.exp(-e.deltaY * 0.0015)))
        return { scale: s, ox: px - ((px - c.ox) / c.scale) * s, oy: py - ((py - c.oy) / c.scale) * s }
      })
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])

  // Message temporaire.
  useEffect(() => {
    if (!message) return
    const t = setTimeout(clearMessage, 5000)
    return () => clearTimeout(t)
  }, [message, clearMessage])

  const wallAt = (e: ReactPointerEvent) => (e.target as Element).closest('[data-wall-id]')?.getAttribute('data-wall-id') ?? null
  const nodeAt = (e: ReactPointerEvent) => (e.target as Element).closest('[data-node-id]')?.getAttribute('data-node-id') ?? null

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    const pt = toMm(e.clientX, e.clientY)
    setAlt(e.altKey)
    if (e.button === 1 || (e.button === 0 && spaceDown)) {
      panRef.current = { x: e.clientX, y: e.clientY, ox: v.ox, oy: v.oy }
      setPanning(true)
      svgRef.current!.setPointerCapture(e.pointerId)
      e.preventDefault()
      return
    }
    if (e.button !== 0) return
    if (tool === 'wall') {
      const p = target ?? snapPoint(project, pt, { from: draftFrom ?? undefined, tolerance, disabled: e.altKey }).point
      commitPoint(p)
      return
    }
    if (tool === 'split') {
      const wallId = wallAt(e)
      if (!wallId) return
      const r = apply((p) => splitWall(p, wallId, pt))
      if (!r.ok) notify(r.reason)
      else select({ kind: 'wall', id: wallId })
      return
    }
    // Sélection
    const nodeId = nodeAt(e)
    if (nodeId) {
      dragRef.current = { nodeId, end: history.beginGesture().end }
      svgRef.current!.setPointerCapture(e.pointerId)
      return
    }
    const wallId = wallAt(e)
    select(wallId ? { kind: 'wall', id: wallId } : null)
  }

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (panRef.current) {
      const p = panRef.current
      setView({ scale: v.scale, ox: p.ox + e.clientX - p.x, oy: p.oy + e.clientY - p.y })
      return
    }
    const pt = toMm(e.clientX, e.clientY)
    setCursor(pt)
    if (e.altKey !== alt) setAlt(e.altKey)
    if (dragRef.current) {
      const s = snapPoint(project, pt, { tolerance, disabled: e.altKey, ignoreNodeId: dragRef.current.nodeId })
      // Pendant le glisser, un refus (nœud occupé, mur trop court) laisse simplement le nœud en place.
      apply((p) => moveNode(p, dragRef.current!.nodeId, s.point))
    }
  }

  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (panRef.current) {
      panRef.current = null
      setPanning(false)
    }
    if (dragRef.current) {
      dragRef.current.end()
      dragRef.current = null
    }
    if (svgRef.current?.hasPointerCapture(e.pointerId)) svgRef.current.releasePointerCapture(e.pointerId)
  }

  const onDoubleClick = () => {
    if (tool === 'wall') {
      setDraft(null)
      chainStartRef.current = null
    }
  }

  const zoomBy = (k: number) =>
    setView((c) => {
      const cur = c ?? v
      const s = Math.min(MAX_SCALE, Math.max(MIN_SCALE, cur.scale * k))
      const cx = size.w / 2
      const cy = size.h / 2
      return { scale: s, ox: cx - ((cx - cur.ox) / cur.scale) * s, oy: cy - ((cy - cur.oy) / cur.scale) * s }
    })

  const selectedWall = selection?.kind === 'wall' ? project.walls.find((w) => w.id === selection.id) : undefined
  const px = (n: number) => n / v.scale // taille écran → mm
  const visible = {
    x: -v.ox / v.scale,
    y: -v.oy / v.scale,
    w: size.w / v.scale,
    h: size.h / v.scale,
  }

  // Repère d'accroche pour l'outil Couper.
  const splitMarker = useMemo(() => {
    if (tool !== 'split' || !hoverWall || !cursor) return null
    const w = project.walls.find((x) => x.id === hoverWall)
    if (!w) return null
    const a = getNode(project, w.a)
    const b = getNode(project, w.b)
    const pr = projectOnSegment(cursor, a, b)
    const n = leftNormal(normalize(sub(b, a)))
    const h = w.thickness / 2 + px(6)
    return { p1: add(pr.point, scale(n, h)), p2: add(pr.point, scale(n, -h)) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool, hoverWall, cursor, project, v.scale])

  const typedScreen =
    draftFrom && cursor && tool === 'wall' && typed ? { left: cursor.x * v.scale + v.ox + 16, top: cursor.y * v.scale + v.oy + 16 } : null

  return (
    <div
      ref={wrapRef}
      className={`plan tool-${tool}${panning || spaceDown ? ' panning' : ''}`}
      data-testid="plan"
    >
      <svg
        ref={svgRef}
        role="application"
        aria-label="Plan 2D"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => setCursor(null)}
        onDoubleClick={onDoubleClick}
        onContextMenu={(e) => e.preventDefault()}
      >
        <defs>
          <pattern id="grid-1m" width={1000} height={1000} patternUnits="userSpaceOnUse">
            <path d="M 1000 0 L 0 0 0 1000" fill="none" stroke="#e5e7eb" vectorEffect="non-scaling-stroke" />
          </pattern>
        </defs>
        <g transform={`translate(${v.ox} ${v.oy}) scale(${v.scale})`}>
          <rect x={visible.x} y={visible.y} width={visible.w} height={visible.h} fill="url(#grid-1m)" />

          {/* Murs */}
          <g>
            {outlines.hubs.map((h, i) => (
              <path key={`hub${i}`} d={toPath(h)} className="wall-shape" />
            ))}
            {visibleWalls.map((w) => {
              const poly = outlines.walls.get(w.id)
              if (!poly) return null
              const cls = `wall-shape${selectedWall?.id === w.id ? ' selected' : hoverWall === w.id && tool !== 'wall' ? ' hover' : ''}`
              return (
                <path
                  key={w.id}
                  d={toPath(poly)}
                  className={cls}
                  data-wall-id={w.id}
                  data-testid={`wall-${w.id}`}
                  onPointerEnter={() => setHoverWall(w.id)}
                  onPointerLeave={() => setHoverWall((h) => (h === w.id ? null : h))}
                />
              )
            })}
          </g>

          {/* Portes et fenêtres */}
          <g pointerEvents="none">
            {project.openings.map((o) => {
              const w = visibleWalls.find((x) => x.id === o.wallId)
              return w ? <OpeningShape key={o.id} project={project} wall={w} opening={o} /> : null
            })}
          </g>

          {/* Mur sélectionné : poignées et structure inconnue */}
          {selectedWall && tool === 'select' && (
            <SelectedWallMarks project={project} wall={selectedWall} px={px} />
          )}

          {/* Repère de coupe */}
          {splitMarker && (
            <line
              x1={splitMarker.p1.x}
              y1={splitMarker.p1.y}
              x2={splitMarker.p2.x}
              y2={splitMarker.p2.y}
              stroke="var(--accent)"
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />
          )}

          {/* Tracé en cours */}
          {tool === 'wall' && target && (
            <g pointerEvents="none">
              {draftFrom && (
                <>
                  <line
                    x1={draftFrom.x}
                    y1={draftFrom.y}
                    x2={target.x}
                    y2={target.y}
                    stroke="var(--accent)"
                    strokeWidth={useEditorStore.getState().newWallThickness}
                    strokeOpacity={0.35}
                  />
                  <line
                    x1={draftFrom.x}
                    y1={draftFrom.y}
                    x2={target.x}
                    y2={target.y}
                    stroke="var(--accent)"
                    strokeWidth={1.5}
                    strokeDasharray="6 4"
                    vectorEffect="non-scaling-stroke"
                  />
                  {dist(draftFrom, target) > 0 && (
                    <Label at={add(scale(add(draftFrom, target), 0.5), { x: 0, y: -px(14) })} size={px(13)}>
                      {formatLength(Math.round(dist(draftFrom, target)), project.settings.displayUnit)}
                    </Label>
                  )}
                </>
              )}
              {snap?.kind === 'node' ? (
                <circle cx={target.x} cy={target.y} r={px(7)} fill="none" stroke="var(--accent)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
              ) : snap?.kind === 'wall' ? (
                <rect x={target.x - px(5)} y={target.y - px(5)} width={px(10)} height={px(10)} fill="none" stroke="var(--accent)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
              ) : (
                <circle cx={target.x} cy={target.y} r={px(3)} fill="var(--accent)" />
              )}
            </g>
          )}
        </g>
      </svg>

      {typedScreen && (
        <div className="typed" style={typedScreen} data-testid="typed-length">
          {typed} {project.settings.displayUnit}
        </div>
      )}

      <div className="zoom">
        <button className="btn" type="button" onClick={() => zoomBy(1.25)} aria-label="Zoomer">+</button>
        <button className="btn" type="button" onClick={() => zoomBy(0.8)} aria-label="Dézoomer">−</button>
        <button className="btn" type="button" onClick={() => setView(fitView(project, size.w, size.h))} aria-label="Recentrer le plan">⤢</button>
      </div>

      {project.walls.length === 0 && !draftFrom && (
        <div className="overlay-hint">
          <p>
            <strong>Le plan est vide.</strong> Choisis l’outil <strong>Mur</strong> (touche M), clique pour poser le premier point, puis tape une
            longueur et appuie sur Entrée.
          </p>
        </div>
      )}

      {tool === 'wall' && draftFrom && !typed && (
        <p className="sr-only" aria-live="polite">Tape une longueur puis Entrée, ou clique pour poser le point suivant. Échap pour terminer.</p>
      )}

      {message && (
        <div className="toast" role="status" key={message.id}>
          {message.text}
        </div>
      )}
    </div>
  )
}

function Label({ at, size, children }: { at: Vec; size: number; children: React.ReactNode }) {
  return (
    <text
      x={at.x}
      y={at.y}
      fontSize={size}
      textAnchor="middle"
      fill="var(--ink)"
      stroke="#fff"
      strokeWidth={size / 4}
      paintOrder="stroke"
      fontFamily="var(--font-sans)"
      fontWeight={500}
    >
      {children}
    </text>
  )
}

function SelectedWallMarks({ project, wall, px }: { project: Project; wall: Wall; px: (n: number) => number }) {
  const a = getNode(project, wall.a)
  const b = getNode(project, wall.b)
  const mid = scale(add(a, b), 0.5)
  return (
    <g>
      {wall.structure === 'unknown' && (
        <g pointerEvents="none" aria-label="Structure inconnue">
          <circle cx={mid.x} cy={mid.y} r={px(10)} fill="#fff" stroke="var(--ink)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <text x={mid.x} y={mid.y + px(5)} fontSize={px(14)} textAnchor="middle" fontWeight={600} fill="var(--ink)">
            ?
          </text>
        </g>
      )}
      {[a, b].map((n) => (
        <circle
          key={n.id}
          data-node-id={n.id}
          data-testid={`handle-${n.id}`}
          cx={n.x}
          cy={n.y}
          r={px(7)}
          fill="#fff"
          stroke="var(--accent)"
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
          style={{ cursor: 'move' }}
        />
      ))}
    </g>
  )
}

function OpeningShape({ project, wall, opening: o }: { project: Project; wall: Wall; opening: Opening }) {
  const a = getNode(project, wall.a)
  const b = getNode(project, wall.b)
  const d = normalize(sub(b, a))
  const n = leftNormal(d)
  const start = add(a, scale(d, o.offset))
  const end = add(a, scale(d, o.offset + o.width))
  const h = wall.thickness / 2 + 2
  const gap = [add(start, scale(n, h)), add(end, scale(n, h)), add(end, scale(n, -h)), add(start, scale(n, -h))]
  const stroke = { stroke: 'var(--ink)', strokeWidth: 1.25, vectorEffect: 'non-scaling-stroke' as const, fill: 'none' }
  const face = wall.thickness / 2
  let detail: React.ReactNode = null
  if (o.kind === 'door') {
    const hinge = o.hinge === 'start' ? start : end
    const jamb = o.hinge === 'start' ? end : start
    const leaf = add(hinge, scale(n, o.side * o.width))
    const sweep = cross(sub(leaf, hinge), sub(jamb, hinge)) > 0 ? 1 : 0
    detail = (
      <>
        <line x1={hinge.x} y1={hinge.y} x2={leaf.x} y2={leaf.y} {...stroke} />
        <path d={`M${leaf.x} ${leaf.y} A${o.width} ${o.width} 0 0 ${sweep} ${jamb.x} ${jamb.y}`} {...stroke} strokeDasharray="4 3" />
      </>
    )
  } else if (o.kind === 'window') {
    const s1 = add(start, scale(n, face))
    const e1 = add(end, scale(n, face))
    const s2 = add(start, scale(n, -face))
    const e2 = add(end, scale(n, -face))
    detail = (
      <>
        <path d={toPath([s1, e1, e2, s2])} {...stroke} />
        <line x1={start.x} y1={start.y} x2={end.x} y2={end.y} {...stroke} />
      </>
    )
  }
  return (
    <g data-testid={`opening-${o.id}`}>
      <path d={toPath(gap)} fill="#fbfbfa" />
      {detail}
    </g>
  )
}
