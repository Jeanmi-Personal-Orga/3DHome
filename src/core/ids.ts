/** Prochain identifiant libre de la forme `<préfixe><nombre>` (w11, n9…). Stable et lisible. */
export function nextId(prefix: string, existing: Iterable<{ id: string }>): string {
  let max = 0
  const re = new RegExp(`^${prefix}(\\d+)$`)
  for (const e of existing) {
    const m = re.exec(e.id)
    if (m) max = Math.max(max, Number(m[1]))
  }
  return `${prefix}${max + 1}`
}
