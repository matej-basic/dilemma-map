import { describe, expect, it } from 'vitest'
import { STRATEGIES, type WorldData } from '../src/engine'
import { DEFAULT_CONFIG } from '../src/engine'
import {
  SpecError,
  csvCell,
  expandGrid,
  isUniform,
  runConfig,
  runOne,
  runsCsv,
  tailMean,
  timeseriesCsv,
  validateSpec,
  type RunOptions,
  type RunResult,
} from './sweep-lib'

const ids = STRATEGIES.map((s) => s.id)
const ok = { name: 'x', seeds: 2 }
const problems = (raw: unknown) => {
  try {
    validateSpec(raw, ids)
    return []
  } catch (e) {
    return (e as SpecError).problems
  }
}

/** Fake countries and made-up trade, only to exercise the runner. */
function toy(): WorldData {
  const cs = 'ABCDEFGH'.split('').map((c) => c.repeat(3))
  const trade: [string, string, number][] = []
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) trade.push([cs[i], cs[j], 10 + ((i * 7 + j * 13) % 29)])
  return { countries: cs.map((id, i) => ({ id, name: id, gdp: 100 * (i + 1) })), trade, borders: [], blocs: [] }
}
const opts = (o: Partial<RunOptions> = {}): RunOptions => ({ maxGenerations: 40, tailWindow: 5, timeseries: false, strategyIds: ids, ...o })

describe('validateSpec', () => {
  it('fills defaults', () => {
    const s = validateSpec(ok, ids)
    expect(s).toMatchObject({ maxGenerations: 300, tailWindow: 20, timeseries: false, grid: {}, base: {} })
  })
  it('reports unknown keys, empty lists and bad types together', () => {
    const p = problems({ ...ok, bogus: 1, base: { nois: 0.1, k: 2.5 }, grid: { noise: [], mutation: [2], graph: ['x'], seed: [1] } })
    expect(p.join('\n')).toMatch(/unknown top-level key "bogus"/)
    expect(p.join('\n')).toMatch(/base: unknown Config key "nois"/)
    expect(p.join('\n')).toMatch(/base\.k: must be a positive integer/)
    expect(p.join('\n')).toMatch(/grid\.noise: the list is empty/)
    expect(p.join('\n')).toMatch(/grid\.mutation\[0\]/)
    expect(p.join('\n')).toMatch(/grid\.graph\[0\]/)
    expect(p.join('\n')).toMatch(/grid: "seed"/)
  })
  it('rejects bad seeds, name, window, duplicates and overlap', () => {
    expect(problems({ name: 'a b', seeds: 0 }).length).toBe(2)
    expect(problems({ ...ok, maxGenerations: 10, tailWindow: 11 })).toHaveLength(1)
    expect(problems({ ...ok, grid: { noise: [0, 0] } })[0]).toMatch(/duplicate/)
    expect(problems({ ...ok, base: { noise: 0 }, grid: { noise: [0.1] } })[0]).toMatch(/both base and grid/)
    expect(problems([])).toHaveLength(1)
  })
  it('checks strategy ids and payoffs', () => {
    expect(problems({ ...ok, base: { strategies: ['tft', 'nope'] } })[0]).toMatch(/known strategy ids/)
    expect(problems({ ...ok, base: { assignments: { USA: 'nope' } } })[0]).toMatch(/unknown strategy/)
    expect(problems({ ...ok, base: { payoffs: { T: 3, R: 5, P: 1, S: 0 } } })[0]).toMatch(/prisoner/)
    expect(problems({ ...ok, base: { payoffs: { T: 5, R: 3, P: 1, S: 0 }, strategies: ['tft', 'always-d'] } })).toEqual([])
  })
})

describe('expandGrid', () => {
  it('is the cartesian product with the last key fastest', () => {
    const pts = expandGrid({ noise: [0, 0.1], k: [4, 8, 12] })
    expect(pts).toHaveLength(6)
    expect(pts[0].values).toEqual({ noise: 0, k: 4 })
    expect(pts[1].values).toEqual({ noise: 0, k: 8 })
    expect(pts[3].values).toEqual({ noise: 0.1, k: 4 })
    expect(pts.map((p) => p.index)).toEqual([0, 1, 2, 3, 4, 5])
  })
  it('gives one point for an empty grid', () => {
    expect(expandGrid({})).toEqual([{ index: 0, values: {} }])
  })
  it('runConfig layers defaults, base, point and seed', () => {
    const spec = validateSpec({ ...ok, base: { k: 3, rounds: 9 }, grid: { noise: [0.1] } }, ids) as never
    const c = runConfig(spec, { index: 0, values: { noise: 0.1 } }, 7)
    expect(c).toMatchObject({ k: 3, noise: 0.1, seed: 7, rounds: 9 })
  })
})

describe('stop rule and tail metrics', () => {
  it('isUniform', () => {
    expect(isUniform({ a: 'tft', b: 'tft' })).toBe(true)
    expect(isUniform({ a: 'tft', b: 'always-d' })).toBe(false)
    expect(isUniform({})).toBe(true)
  })
  it('tailMean uses the last window values', () => {
    expect(tailMean([1, 2, 3, 4], 2)).toBe(3.5)
    expect(tailMean([1, 2], 5)).toBe(1.5)
    expect(tailMean([], 3)).toBeNaN()
  })
  it('stops at fixation when mutation is 0 and the stop state is uniform', () => {
    const r = runOne(toy(), { ...DEFAULT_CONFIG, seed: 1, strategies: ['tft', 'always-d'] }, opts({ maxGenerations: 200 }))
    expect(r.stop).toBe('fixated')
    expect(r.generations).toBeLessThan(200)
    expect(Math.max(...r.shares)).toBe(1)
    expect(ids[r.shares.indexOf(1)]).toBe(r.winner)
  })
  it('never fixates early with mutation > 0', () => {
    const r = runOne(toy(), { ...DEFAULT_CONFIG, seed: 1, imitation: 1, mutation: 0.05, k: 8 }, opts({ maxGenerations: 30 }))
    expect(r).toMatchObject({ stop: 'max', generations: 30 })
  })
  it('plays at least one generation when the start is already uniform', () => {
    const r = runOne(toy(), { ...DEFAULT_CONFIG, seed: 1, strategies: ['tft'] }, opts())
    expect(r).toMatchObject({ stop: 'fixated', generations: 1, winner: 'tft' })
    expect(r.coopTail).toBe(1)
  })
  it('is deterministic per seed and differs across seeds', () => {
    const cfg = (seed: number) => ({ ...DEFAULT_CONFIG, seed, noise: 0.05 })
    const a = runOne(toy(), cfg(3), opts({ timeseries: true }))
    expect(runOne(toy(), cfg(3), opts({ timeseries: true }))).toEqual(a)
    expect(runOne(toy(), cfg(4), opts({ timeseries: true }))).not.toEqual(a)
  })
  it('timeseries arrays cover generations 0..generations', () => {
    const r = runOne(toy(), { ...DEFAULT_CONFIG, seed: 2 }, opts({ timeseries: true }))
    expect(r.seriesCoop).toHaveLength(r.generations + 1)
    expect(r.seriesShares).toHaveLength((r.generations + 1) * ids.length)
    expect(r.seriesCoop![0]).toBeNaN()
  })
})

describe('csv', () => {
  it('quotes cells that need it and blanks NaN', () => {
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    expect(csvCell({ T: 5 })).toBe('"{""T"":5}"')
    expect(csvCell(NaN)).toBe('')
    expect(csvCell(0.1)).toBe('0.1')
  })
  const spec = validateSpec({ ...ok, grid: { noise: [0, 0.1] }, maxGenerations: 3, tailWindow: 1, timeseries: true }, ids)
  const pts = expandGrid(spec.grid)
  const mk = (pointIndex: number, seed: number, g: number, share: number): RunResult => ({
    pointIndex,
    seed,
    generations: g,
    stop: g < 3 ? 'fixated' : 'max',
    winner: 'tft',
    shares: ids.map((id) => (id === 'tft' ? share : 0)),
    coopTail: 0.5,
    scoreTail: 2,
    seriesShares: Array.from({ length: g + 1 }, (_, t) => ids.map((id) => (id === 'tft' ? (t === g ? share : 0.5) : 0))).flat(),
    seriesCoop: [NaN, ...Array.from({ length: g }, (_, t) => (t + 1) / 10)],
  })
  const runs = [mk(0, 1, 1, 1), mk(0, 2, 3, 0.8), mk(1, 1, 3, 0.4), mk(1, 2, 3, 0.6)]
  it('runsCsv has grid columns, share columns and tails', () => {
    const lines = runsCsv(spec, pts, runs, ids).trim().split('\n')
    expect(lines[0]).toBe(`noise,seed,generations,stop,winner,${ids.map((i) => `share_${i}`).join(',')},coop_tail,score_tail`)
    expect(lines).toHaveLength(5)
    expect(lines[1].startsWith('0,1,1,fixated,tft,')).toBe(true)
  })
  it('timeseriesCsv carries fixated runs forward at their final state', () => {
    const lines = timeseriesCsv(spec, pts, runs, ids).trim().split('\n')
    expect(lines).toHaveLength(1 + 2 * 4)
    const col = lines[0].split(',').indexOf('share_tft')
    const rowFor = (i: number) => lines[i].split(',')
    // point 0, generation 3: run 1 stopped at 1 (share 1), run 2 is at 0.8 -> mean 0.9
    expect(Number(rowFor(4)[col])).toBeCloseTo(0.9)
    // generation 0: both runs at 0.5, coop empty
    expect(Number(rowFor(1)[col])).toBeCloseTo(0.5)
    expect(rowFor(1).at(-1)).toBe('')
    // generation 2 coop: run1 carried at its gen 1 value (0.1), run 2 at 0.2 -> 0.15
    expect(Number(rowFor(3).at(-1))).toBeCloseTo(0.15)
  })
})
