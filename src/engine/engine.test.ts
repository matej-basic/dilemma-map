import { describe, expect, it } from 'vitest'
import { buildGraph, computeWeights, createSimulation, toWorldData, DEFAULT_CONFIG } from './index'
import type { Config, GraphKind, WeightKind, WorldData } from './index'

function world(ids: string[], trade: [string, string, number][], borders: [string, string][] = [], gdps: Record<string, number | null> = {}): WorldData {
  return {
    countries: ids.map((id) => ({ id, name: id, gdp: gdps[id] === undefined ? 100 : gdps[id] })),
    trade,
    borders,
    blocs: [],
  }
}

function toy(): WorldData {
  const ids = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF', 'ZZZ']
  const trade: [string, string, number][] = [
    ['AAA', 'BBB', 10], ['AAA', 'CCC', 5], ['AAA', 'DDD', 1], ['BBB', 'CCC', 8], ['BBB', 'EEE', 3],
    ['CCC', 'DDD', 7], ['DDD', 'EEE', 2], ['EEE', 'FFF', 9], ['CCC', 'FFF', 4],
  ]
  return world(ids, trade, [['AAA', 'BBB'], ['BBB', 'CCC']], { FFF: null })
}

const cfg = (o: Partial<Config> = {}): Config => ({ ...DEFAULT_CONFIG, rounds: 20, ...o })

describe('graph', () => {
  it('top-k edges are the undirected union, each once, ids sorted', () => {
    const data = toy()
    const g = buildGraph(data, 'trade-top-k', 1)
    // top-1: AAA-BBB, BBB-AAA, CCC-BBB, DDD-CCC, EEE-FFF, FFF-EEE
    expect(g.edges.map((e) => e.join('|'))).toEqual(['AAA|BBB', 'BBB|CCC', 'CCC|DDD', 'EEE|FFF'])
    for (const [a, b] of g.edges) expect(a < b).toBe(true)
    expect(g.nodes).toContain('ZZZ')
  })
  it('degree can exceed k', () => {
    const star = world(['HUB', 'L1', 'L2', 'L3', 'L4'], [['HUB', 'L1', 4], ['HUB', 'L2', 3], ['HUB', 'L3', 2], ['HUB', 'L4', 1]])
    const g = buildGraph(star, 'trade-top-k', 1)
    const deg = g.edges.filter((e) => e.includes('HUB')).length
    expect(deg).toBe(4)
  })
  it('uses borders and keeps isolated nodes', () => {
    const g = buildGraph(toy(), 'borders', 8)
    expect(g.edges).toEqual([['AAA', 'BBB'], ['BBB', 'CCC']])
    expect(g.nodes).toHaveLength(7)
  })
})

describe('weights', () => {
  const kinds: WeightKind[] = ['trade-share', 'equal', 'gdp-ratio']
  const graphs: GraphKind[] = ['trade-top-k', 'borders']
  for (const gk of graphs) {
    for (const wk of kinds) {
      it(`rows sum to 1 for ${gk} / ${wk}`, () => {
        const data = toy()
        const g = buildGraph(data, gk, 2)
        const w = computeWeights(data, g, wk)
        for (const id of g.nodes) {
          const vals = Object.values(w[id])
          if (vals.length === 0) expect(g.edges.some((e) => e.includes(id))).toBe(false)
          else expect(vals.reduce((a, b) => a + b, 0)).toBeCloseTo(1)
        }
        expect(w['ZZZ']).toEqual({})
      })
    }
  }
  it('trade-share is proportional to trade', () => {
    const data = toy()
    const g = buildGraph(data, 'trade-top-k', 8)
    const w = computeWeights(data, g, 'trade-share')
    expect(w['AAA']['BBB'] / w['AAA']['CCC']).toBeCloseTo(2)
  })
  it('gdp-ratio weights by partner gdp, missing gdp becomes the median', () => {
    const data = world(['AAA', 'BBB', 'CCC', 'DDD'], [['AAA', 'BBB', 1], ['AAA', 'CCC', 1], ['AAA', 'DDD', 1]], [], { BBB: 100, CCC: 300, DDD: null })
    const g = buildGraph(data, 'trade-top-k', 8)
    const w = computeWeights(data, g, 'gdp-ratio')
    // median of [100, 100(AAA default), 300] = 100
    expect(w['AAA']['CCC'] / w['AAA']['BBB']).toBeCloseTo(3)
    expect(w['AAA']['DDD'] / w['AAA']['BBB']).toBeCloseTo(1)
  })
})

describe('toWorldData', () => {
  it('converts parsed JSON files', () => {
    const d = toWorldData({
      countries: { year: 2022, countries: [{ id: 'AAA', name: 'A', gdp: 5, gdpYear: 2022, centroid: [1, 2] }, { id: 'BBB', name: 'B' }] },
      trade: { pairs: [['BBB', 'AAA', 3]] },
      borders: { pairs: [['AAA', 'BBB']] },
      blocs: { blocs: [{ id: 'X', name: 'X', members: ['AAA'] }] },
    })
    expect(d.countries[1].gdp).toBeNull()
    expect(d.trade).toEqual([['AAA', 'BBB', 3]])
    expect(d.blocs[0].members).toEqual(['AAA'])
  })
})

describe('simulation', () => {
  it('generation 0 is the unplayed initial assignment', () => {
    const sim = createSimulation(toy(), cfg())
    const c = sim.current()
    expect(c.generation).toBe(0)
    expect(Object.values(c.score).every((s) => s === 0)).toBe(true)
    expect(Object.keys(c.strategyOf)).toHaveLength(7)
    expect(sim.step().generation).toBe(1)
  })
  it('same seed gives identical results over 10 generations, different seed differs', () => {
    const run = (seed: number) => {
      const sim = createSimulation(toy(), cfg({ seed, noise: 0.05, mutation: 0.1 }))
      return Array.from({ length: 10 }, () => sim.step())
    }
    expect(run(5)).toEqual(run(5))
    expect(run(5)).not.toEqual(run(6))
  })
  it('reset reproduces the run', () => {
    const sim = createSimulation(toy(), cfg({ noise: 0.05 }))
    const first = Array.from({ length: 5 }, () => sim.step())
    sim.reset()
    expect(Array.from({ length: 5 }, () => sim.step())).toEqual(first)
  })
  it('applies bloc assignments and then country overrides', () => {
    const data = toy()
    data.blocs = [{ id: 'B1', name: 'B1', members: ['AAA', 'BBB', 'CCC'] }]
    const sim = createSimulation(data, cfg({ blocAssignments: { B1: 'always-d' }, assignments: { BBB: 'tft' } }))
    const s = sim.current().strategyOf
    expect([s.AAA, s.BBB, s.CCC]).toEqual(['always-d', 'tft', 'always-d'])
  })
  it('reports edge cooperation and shares', () => {
    const sim = createSimulation(toy(), cfg({ assignments: { AAA: 'always-d', BBB: 'always-c' } }))
    const r = sim.step()
    expect(r.edgeCoop!['AAA|BBB']).toBeCloseTo(0.5)
    expect(Object.values(r.shares).reduce((a, b) => a + b, 0)).toBeCloseTo(1)
    expect(r.score.ZZZ).toBe(0)
  })

  it('star graph: centre Always D, leaves Always C, imitation 1, mutation 0', () => {
    const leaves = ['L1', 'L2', 'L3', 'L4']
    const data = world(['HUB', ...leaves], leaves.map((l): [string, string, number] => ['HUB', l, 1]))
    const sim = createSimulation(data, cfg({
      imitation: 1, mutation: 0, k: 8, weight: 'equal', strategies: ['always-c', 'always-d'],
      assignments: { HUB: 'always-d', L1: 'always-c', L2: 'always-c', L3: 'always-c', L4: 'always-c' },
    }))
    // Gen 1: hub exploits every leaf (T=5), leaves get S=0 from their only edge.
    const g1 = sim.step()
    expect(g1.score.HUB).toBeCloseTo(5)
    for (const l of leaves) expect(g1.score[l]).toBeCloseTo(0)
    expect(g1.shares['always-d']).toBeCloseTo(0.2)
    // Gen 2: every leaf copied the hub (best among self+neighbour); hub keeps its strategy.
    const g2 = sim.step()
    expect(Object.values(g2.strategyOf)).toEqual(Array(5).fill('always-d'))
    for (const id of ['HUB', ...leaves]) expect(g2.score[id]).toBeCloseTo(1)
    // Gen 3: all P scores tie, everyone keeps its own strategy.
    const g3 = sim.step()
    expect(g3.shares['always-d']).toBe(1)
  })

  it('override changes the strategy for the next step only, without a restart', () => {
    const base = cfg({ noise: 0.05, imitation: 0.5, mutation: 0.05 })
    const plain = createSimulation(toy(), base)
    const sim = createSimulation(toy(), base)
    const before = [plain.step(), plain.step()]
    expect([sim.step(), sim.step()]).toEqual(before)
    const ref = plain.step()
    const target = ref.strategyOf.AAA === 'always-d' ? 'always-c' : 'always-d'
    sim.override('AAA', target)
    const r = sim.step()
    expect(r.generation).toBe(3)
    expect(r.strategyOf.AAA).toBe(target)
    for (const id of Object.keys(ref.strategyOf)) if (id !== 'AAA') expect(r.strategyOf[id]).toBe(ref.strategyOf[id])
    expect(r.score).not.toEqual(ref.score)
    expect(() => sim.override('NOPE', 'tft')).toThrow()
    expect(() => sim.override('AAA', 'no-such-strategy')).toThrow()
    // reset drops the override and reproduces the plain run
    sim.reset()
    expect([sim.step(), sim.step(), sim.step()]).toEqual([...before, ref])
  })
  it('override at generation 0 applies to generation 1', () => {
    const sim = createSimulation(toy(), cfg({ assignments: { AAA: 'always-c' } }))
    sim.override('AAA', 'always-d')
    expect(sim.current().strategyOf.AAA).toBe('always-c')
    expect(sim.step().strategyOf.AAA).toBe('always-d')
  })
})
