/**
 * Symbole d'un point électrique ou d'eau sur le plan. Le type se lit sans la couleur : cercle pour l'électricité,
 * carré pour l'eau, et un repère écrit (P, I, L…). Statut : bleu = à créer, rouge barré = déposé, noir = existant.
 */
import { FITTINGS } from '../core/fittings'
import type { Fitting } from '../core/schema'

const STATUS_LABEL = {
  existing: 'existant',
  new: 'à créer',
  removed: 'à déposer',
} as const

export function FittingShape({ fitting: f, px, selected = false, plain = false }: { fitting: Fitting; px: (n: number) => number; selected?: boolean; plain?: boolean }) {
  const info = FITTINGS[f.kind]
  const r = px(9)
  const color = selected ? 'var(--accent)' : f.status === 'new' ? 'var(--new-wall)' : f.status === 'removed' ? 'var(--error)' : 'var(--ink)'
  const common = {
    fill: '#fff',
    stroke: color,
    strokeWidth: selected ? 2.5 : 1.5,
    vectorEffect: 'non-scaling-stroke' as const,
    strokeDasharray: f.status === 'removed' ? '3 2' : undefined,
  }
  return (
    <g data-fitting-id={plain ? undefined : f.id} data-testid={plain ? undefined : `fitting-${f.id}`} data-status={plain ? undefined : f.status} style={{ cursor: plain ? undefined : 'move' }}>
      <title>{`${info.label} (${STATUS_LABEL[f.status]})`}</title>
      {info.group === 'water' ? <rect x={f.x - r} y={f.y - r} width={2 * r} height={2 * r} rx={px(2)} {...common} /> : <circle cx={f.x} cy={f.y} r={r} {...common} />}
      <text
        x={f.x}
        y={f.y + px(info.mark.length > 1 ? 3.5 : 4)}
        fontSize={px(info.mark.length > 1 ? 9 : 11)}
        textAnchor="middle"
        fontWeight={700}
        fill={color}
        pointerEvents="none"
        fontFamily="var(--font-sans)"
      >
        {info.mark}
      </text>
      {f.status === 'removed' && (
        <line x1={f.x - r * 1.3} y1={f.y + r * 1.3} x2={f.x + r * 1.3} y2={f.y - r * 1.3} stroke="var(--error)" strokeWidth={2} vectorEffect="non-scaling-stroke" pointerEvents="none" />
      )}
    </g>
  )
}
