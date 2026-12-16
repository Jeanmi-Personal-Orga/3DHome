/**
 * Tracé sur le plan (étape 13). Le type se lit sans la couleur : trait propre à chaque type (tirets, plein, épais
 * en tirets et points) et repère écrit avec la longueur (« G 3,20 m »). Statut : bleu = à créer, rouge barré = à
 * déposer, noir = existant.
 */
import { formatLength, type LengthUnit } from '../core/format'
import { runLength, RUNS } from '../core/runs'
import type { Run } from '../core/schema'

const STATUS_LABEL = { existing: 'existant', new: 'à créer', removed: 'à déposer' } as const

export function RunShape({
  run,
  px,
  unit,
  selected = false,
  plain = false,
}: {
  run: Pick<Run, 'kind' | 'points' | 'status' | 'extra'> & { id?: string }
  px: (n: number) => number
  unit: LengthUnit
  selected?: boolean
  /** Dessin seul (impression, aperçu du tracé en cours) : ni sélection, ni poignées. */
  plain?: boolean
}) {
  const info = RUNS[run.kind]
  const color = selected ? 'var(--accent)' : run.status === 'new' ? 'var(--new-wall)' : run.status === 'removed' ? 'var(--error)' : 'var(--ink)'
  const d = run.points.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join('')
  // Étiquette au milieu du plus long segment, décalée de côté.
  let k = 1
  for (let i = 1; i < run.points.length; i++) {
    const len = (a: number) => Math.hypot(run.points[a]!.x - run.points[a - 1]!.x, run.points[a]!.y - run.points[a - 1]!.y)
    if (len(i) > len(k)) k = i
  }
  const a = run.points[k - 1]!
  const b = run.points[k]!
  const seg = Math.hypot(b.x - a.x, b.y - a.y) || 1
  const nx = -(b.y - a.y) / seg
  const ny = (b.x - a.x) / seg
  // Segment plutôt vertical : texte à côté, aligné sur le trait ; sinon centré au-dessus ou au-dessous.
  const side = Math.abs(nx) > Math.abs(ny)
  const mid = side ? { x: (a.x + b.x) / 2 + Math.sign(nx) * px(8), y: (a.y + b.y) / 2 } : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + Math.sign(ny || 1) * px(12) }
  const anchor = side ? (nx < 0 ? 'end' : 'start') : 'middle'
  const id = plain ? undefined : run.id
  const length = formatLength(runLength({ ...run, id: '', unitPrice: null }), unit)
  return (
    <g data-testid={id ? `run-${id}` : undefined} data-status={id ? run.status : undefined}>
      <title>{`${info.label} (${STATUS_LABEL[run.status]}) : ${length}`}</title>
      {/* Zone de clic plus large que le trait. */}
      {id && <path d={d} data-run-id={id} stroke="transparent" strokeWidth={14} fill="none" vectorEffect="non-scaling-stroke" style={{ cursor: 'pointer' }} />}
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth={info.width + (selected ? 1 : 0)}
        strokeDasharray={info.dash ?? undefined}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        pointerEvents="none"
      />
      {run.status === 'removed' &&
        run.points.slice(1).map((q, i) => {
          const p = run.points[i]!
          const c = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }
          const r = px(6)
          return (
            <g key={i} stroke="var(--error)" strokeWidth={2} vectorEffect="non-scaling-stroke" pointerEvents="none">
              <line x1={c.x - r} y1={c.y - r} x2={c.x + r} y2={c.y + r} vectorEffect="non-scaling-stroke" />
              <line x1={c.x - r} y1={c.y + r} x2={c.x + r} y2={c.y - r} vectorEffect="non-scaling-stroke" />
            </g>
          )
        })}
      <text
        x={mid.x}
        y={mid.y + px(4)}
        fontSize={px(11)}
        textAnchor={anchor}
        fontWeight={700}
        fill={color}
        stroke="#fff"
        strokeWidth={3}
        paintOrder="stroke"
        pointerEvents="none"
        fontFamily="var(--font-sans)"
        data-testid={id ? `run-label-${id}` : undefined}
      >
        {`${info.mark} ${length}`}
      </text>
      {selected &&
        id &&
        run.points.map((p, i) => (
          <circle
            key={i}
            cx={p.x}
            cy={p.y}
            r={px(5)}
            fill="#fff"
            stroke="var(--accent)"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
            data-run-id={id}
            data-run-point={i}
            style={{ cursor: 'move' }}
          />
        ))}
    </g>
  )
}
