import type { Graph, WeightKind, Weights, WorldData } from './types'
import { edgeKey } from './graph'

function median(xs: number[]): number {
  if (xs.length === 0) return 1
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

export function computeWeights(data: WorldData, graph: Graph, kind: WeightKind): Weights {
  const neighbours = new Map<string, string[]>(graph.nodes.map((n) => [n, []]))
  for (const [a, b] of graph.edges) {
    neighbours.get(a)!.push(b)
    neighbours.get(b)!.push(a)
  }

  const tradeOf = new Map<string, number>()
  for (const [a, b, v] of data.trade) tradeOf.set(edgeKey(a, b), v)

  const gdps = data.countries.map((c) => c.gdp).filter((g): g is number => g !== null && g > 0)
  const medianGdp = median(gdps)
  const gdpOf = new Map<string, number>()
  for (const c of data.countries) gdpOf.set(c.id, c.gdp !== null && c.gdp > 0 ? c.gdp : medianGdp)

  const raw = (i: string, j: string): number => {
    if (kind === 'trade-share') return tradeOf.get(edgeKey(i, j)) ?? 0
    if (kind === 'gdp-ratio') return gdpOf.get(j) ?? medianGdp
    return 1
  }

  const w: Weights = {}
  for (const i of graph.nodes) {
    const row: Record<string, number> = {}
    const ns = neighbours.get(i)!
    let total = 0
    for (const j of ns) {
      row[j] = raw(i, j)
      total += row[j]
    }
    // Fallback (e.g. border edge without trade data): equal weights.
    if (total <= 0) {
      for (const j of ns) row[j] = 1
      total = ns.length
    }
    for (const j of ns) row[j] /= total
    w[i] = row
  }
  return w
}
