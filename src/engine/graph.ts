import type { Graph, GraphKind, WorldData } from './types'

export function edgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`
}

export function buildGraph(data: WorldData, kind: GraphKind, k: number): Graph {
  const nodes = data.countries.map((c) => c.id).sort()
  const known = new Set(nodes)
  const seen = new Set<string>()
  const edges: [string, string][] = []
  const add = (a: string, b: string) => {
    if (a === b || !known.has(a) || !known.has(b)) return
    const key = edgeKey(a, b)
    if (seen.has(key)) return
    seen.add(key)
    edges.push(a < b ? [a, b] : [b, a])
  }

  if (kind === 'borders') {
    for (const [a, b] of data.borders) add(a, b)
  } else {
    const partners = new Map<string, [string, number][]>()
    for (const [a, b, v] of data.trade) {
      if (a === b || !known.has(a) || !known.has(b)) continue
      if (!partners.has(a)) partners.set(a, [])
      if (!partners.has(b)) partners.set(b, [])
      partners.get(a)!.push([b, v])
      partners.get(b)!.push([a, v])
    }
    for (const [id, list] of partners) {
      list.sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))
      for (const [other] of list.slice(0, Math.max(0, k))) add(id, other)
    }
  }
  edges.sort((x, y) => (x[0] === y[0] ? (x[1] < y[1] ? -1 : 1) : x[0] < y[0] ? -1 : 1))
  return { nodes, edges }
}
