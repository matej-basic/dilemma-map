import { getStrategy } from '../../strategies'
import { playMatch } from './game'
import { buildGraph, edgeKey } from './graph'
import { createRng, type Rng } from './rng'
import type { Config, GenerationResult, Graph, Weights, WorldData } from './types'
import { computeWeights } from './weights'

export interface Simulation {
  /** Plays the current assignment as the next generation and returns its result. */
  step(): GenerationResult
  /** Latest result. Generation 0 is the initial assignment, not yet played (scores 0). */
  current(): GenerationResult
  readonly graph: Graph
  readonly weights: Weights
  reset(config?: Config): void
  /**
   * Switches one country's strategy for the next generation to be played, without a restart.
   * Imitation and mutation after that generation work as usual, and `reset` drops the override.
   * Throws for a country outside the graph or an unknown strategy id.
   */
  override(countryId: string, strategyId: string): void
}

function shares(strategyOf: Record<string, string>): Record<string, number> {
  const counts: Record<string, number> = {}
  const ids = Object.keys(strategyOf)
  for (const id of ids) counts[strategyOf[id]] = (counts[strategyOf[id]] ?? 0) + 1
  for (const s of Object.keys(counts)) counts[s] /= ids.length
  return counts
}

export function createSimulation(data: WorldData, initialConfig: Config): Simulation {
  let config = initialConfig
  let graph: Graph
  let weights: Weights
  let rng: Rng
  let generation: number
  /** Strategies for the next generation to be played. */
  let assignment: Record<string, string>
  let latest: GenerationResult

  const countryById = new Map(data.countries.map((c) => [c.id, c]))

  function initialAssignment(): Record<string, string> {
    const init = rng.fork('init')
    const out: Record<string, string> = {}
    for (const id of graph.nodes) out[id] = config.strategies.length ? init.pick(config.strategies) : 'always-c'
    for (const bloc of data.blocs) {
      const sid = config.blocAssignments[bloc.id]
      if (sid === undefined) continue
      for (const m of bloc.members) if (m in out) out[m] = sid
    }
    for (const [id, sid] of Object.entries(config.assignments)) if (id in out) out[id] = sid
    for (const sid of Object.values(out)) getStrategy(sid) // fail early on unknown ids
    return out
  }

  function reset(next?: Config): void {
    if (next) config = next
    graph = buildGraph(data, config.graph, config.k)
    weights = computeWeights(data, graph, config.weight)
    rng = createRng(config.seed)
    generation = 0
    assignment = initialAssignment()
    const score: Record<string, number> = {}
    for (const id of graph.nodes) score[id] = 0
    latest = { generation: 0, strategyOf: { ...assignment }, score, shares: shares(assignment), edgeCoop: {} }
  }

  function step(): GenerationResult {
    const n = generation + 1
    const played = assignment
    const score: Record<string, number> = {}
    for (const id of graph.nodes) score[id] = 0
    const edgeCoop: Record<string, number> = {}

    for (const [a, b] of graph.edges) {
      const matchRng = rng.fork(`gen${n}:${a}|${b}`)
      const ca = countryById.get(a)!
      const cb = countryById.get(b)!
      const wa = weights[a][b]
      const wb = weights[b][a]
      const res = playMatch(
        { strategy: getStrategy(played[a]), ctx: { self: ca, partner: cb, weight: wa, rng: matchRng.fork('a') } },
        { strategy: getStrategy(played[b]), ctx: { self: cb, partner: ca, weight: wb, rng: matchRng.fork('b') } },
        { payoffs: config.payoffs, rounds: config.rounds, noise: config.noise, rng: matchRng },
      )
      score[a] += wa * res.scoreA
      score[b] += wb * res.scoreB
      edgeCoop[edgeKey(a, b)] = (res.coopA + res.coopB) / 2
    }

    const neighbours = new Map<string, string[]>(graph.nodes.map((id) => [id, []]))
    for (const [a, b] of graph.edges) {
      neighbours.get(a)!.push(b)
      neighbours.get(b)!.push(a)
    }
    const upd = rng.fork(`gen${n}:update`)
    const next: Record<string, string> = {}
    for (const id of graph.nodes) {
      // Fixed draw order keeps runs reproducible.
      const rImit = upd.next()
      const rMut = upd.next()
      const mutant = config.strategies.length ? upd.pick(config.strategies) : played[id]
      let chosen = played[id]
      if (rImit < config.imitation) {
        let best = id
        for (const j of neighbours.get(id)!) {
          if (score[j] > score[best] || (score[j] === score[best] && best !== id && j < best)) best = j
        }
        // best starts at self, so a tie keeps self; among tied neighbours the lowest id wins.
        chosen = played[best]
      }
      if (rMut < config.mutation) chosen = mutant
      next[id] = chosen
    }

    latest = { generation: n, strategyOf: { ...played }, score, shares: shares(played), edgeCoop }
    generation = n
    assignment = next
    return latest
  }

  function override(countryId: string, strategyId: string): void {
    if (!(countryId in assignment)) throw new Error(`Unknown country: ${countryId}`)
    getStrategy(strategyId) // throws on an unknown id
    assignment[countryId] = strategyId
  }

  reset()
  return {
    step,
    current: () => latest,
    get graph() {
      return graph
    },
    get weights() {
      return weights
    },
    reset,
    override,
  }
}
