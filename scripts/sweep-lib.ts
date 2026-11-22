/**
 * Pure logic for the parameter-sweep runner (scripts/sweep.ts): spec validation, grid expansion,
 * one simulation run with the stop rule and tail metrics, CSV formatting, timeseries aggregation.
 * No file or worker code here, so it can be unit-tested.
 */
import { DEFAULT_CONFIG, createSimulation } from '../src/engine'
import type { Config, WorldData } from '../src/engine'

export type ConfigKey = Exclude<keyof Config, 'seed'>

export interface SweepSpec {
  name: string
  description: string
  base: Partial<Config>
  /** Config key -> list of values; the runs are the cartesian product. */
  grid: Record<string, unknown[]>
  /** Seeds 1..seeds. */
  seeds: number
  maxGenerations: number
  tailWindow: number
  timeseries: boolean
}

export class SpecError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Invalid spec:\n  - ${problems.join('\n  - ')}`)
    this.name = 'SpecError'
  }
}

const GRAPHS = ['trade-top-k', 'borders']
const WEIGHTS = ['trade-share', 'equal', 'gdp-ratio']
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isPosInt = (v: unknown): v is number => isNum(v) && Number.isInteger(v) && v >= 1

/** Returns an error message for a bad value of a Config key, or null. */
function checkValue(key: ConfigKey, v: unknown, strategyIds: readonly string[]): string | null {
  const prob = () => (isNum(v) && v >= 0 && v <= 1 ? null : 'must be a number in [0, 1]')
  const record = () => {
    if (!isObj(v)) return 'must be an object of id -> strategy id'
    for (const [id, sid] of Object.entries(v)) {
      if (typeof sid !== 'string' || !strategyIds.includes(sid)) return `"${id}" maps to unknown strategy ${JSON.stringify(sid)}`
    }
    return null
  }
  switch (key) {
    case 'payoffs': {
      if (!isObj(v)) return 'must be an object {T, R, P, S}'
      const bad = (['T', 'R', 'P', 'S'] as const).filter((k) => !isNum(v[k]))
      if (bad.length || Object.keys(v).length !== 4) return 'must have exactly the numeric keys T, R, P, S'
      const { T, R, P, S } = v as Record<'T' | 'R' | 'P' | 'S', number>
      return T > R && R > P && P > S && 2 * R > T + S ? null : 'must be a prisoner\'s dilemma: T > R > P > S and 2R > T + S'
    }
    case 'rounds':
    case 'k':
      return isPosInt(v) ? null : 'must be a positive integer'
    case 'noise':
    case 'imitation':
    case 'mutation':
      return prob()
    case 'graph':
      return typeof v === 'string' && GRAPHS.includes(v) ? null : `must be one of ${GRAPHS.join(', ')}`
    case 'weight':
      return typeof v === 'string' && WEIGHTS.includes(v) ? null : `must be one of ${WEIGHTS.join(', ')}`
    case 'strategies':
      if (!Array.isArray(v) || v.length === 0) return 'must be a non-empty array of strategy ids'
      return v.every((s) => typeof s === 'string' && strategyIds.includes(s)) ? null : `must only contain known strategy ids (${strategyIds.join(', ')})`
    case 'assignments':
    case 'blocAssignments':
      return record()
  }
}

const CONFIG_KEYS: ConfigKey[] = ['payoffs', 'rounds', 'noise', 'imitation', 'mutation', 'graph', 'k', 'weight', 'strategies', 'assignments', 'blocAssignments']
const TOP_KEYS = ['name', 'description', 'base', 'grid', 'seeds', 'maxGenerations', 'tailWindow', 'timeseries']

/** Validates a parsed JSON spec and fills defaults. Throws SpecError listing every problem. */
export function validateSpec(raw: unknown, strategyIds: readonly string[]): SweepSpec {
  const problems: string[] = []
  if (!isObj(raw)) throw new SpecError(['the spec must be a JSON object'])
  for (const k of Object.keys(raw)) if (!TOP_KEYS.includes(k)) problems.push(`unknown top-level key "${k}" (allowed: ${TOP_KEYS.join(', ')})`)

  const name = raw.name
  if (typeof name !== 'string' || !/^[A-Za-z0-9_-]+$/.test(name)) problems.push('"name" is required and may only contain letters, digits, "-" and "_"')
  if (raw.description !== undefined && typeof raw.description !== 'string') problems.push('"description" must be a string')
  if (!isPosInt(raw.seeds)) problems.push('"seeds" is required and must be a positive integer')
  const maxGenerations = raw.maxGenerations ?? 300
  if (!isPosInt(maxGenerations)) problems.push('"maxGenerations" must be a positive integer')
  const tailWindow = raw.tailWindow ?? 20
  if (!isPosInt(tailWindow)) problems.push('"tailWindow" must be a positive integer')
  else if (isPosInt(maxGenerations) && tailWindow > maxGenerations) problems.push('"tailWindow" must not exceed "maxGenerations"')
  if (raw.timeseries !== undefined && typeof raw.timeseries !== 'boolean') problems.push('"timeseries" must be true or false')

  const base = raw.base ?? {}
  const grid = raw.grid ?? {}
  if (!isObj(base)) problems.push('"base" must be an object of Config overrides')
  if (!isObj(grid)) problems.push('"grid" must be an object of key -> list of values')
  if (isObj(base)) {
    for (const [k, v] of Object.entries(base)) {
      if (k === 'seed') problems.push('base: "seed" is set by "seeds" and cannot be overridden')
      else if (!CONFIG_KEYS.includes(k as ConfigKey)) problems.push(`base: unknown Config key "${k}" (allowed: ${CONFIG_KEYS.join(', ')})`)
      else {
        const e = checkValue(k as ConfigKey, v, strategyIds)
        if (e) problems.push(`base.${k}: ${e}`)
      }
    }
  }
  if (isObj(grid)) {
    for (const [k, list] of Object.entries(grid)) {
      if (k === 'seed') problems.push('grid: "seed" is set by "seeds" and cannot be swept')
      else if (!CONFIG_KEYS.includes(k as ConfigKey)) problems.push(`grid: unknown Config key "${k}" (allowed: ${CONFIG_KEYS.join(', ')})`)
      else if (!Array.isArray(list)) problems.push(`grid.${k}: must be a list of values`)
      else if (list.length === 0) problems.push(`grid.${k}: the list is empty`)
      else {
        list.forEach((v, i) => {
          const e = checkValue(k as ConfigKey, v, strategyIds)
          if (e) problems.push(`grid.${k}[${i}]: ${e}`)
        })
        if (new Set(list.map((v) => JSON.stringify(v))).size !== list.length) problems.push(`grid.${k}: duplicate values`)
      }
      if (isObj(base) && k in base) problems.push(`"${k}" appears in both base and grid`)
    }
  }
  if (problems.length) throw new SpecError(problems)
  return {
    name: name as string,
    description: (raw.description as string | undefined) ?? '',
    base: base as Partial<Config>,
    grid: grid as Record<string, unknown[]>,
    seeds: raw.seeds as number,
    maxGenerations: maxGenerations as number,
    tailWindow: tailWindow as number,
    timeseries: (raw.timeseries as boolean | undefined) ?? false,
  }
}

export interface GridPoint {
  index: number
  values: Record<string, unknown>
}

/** Cartesian product in grid key order; the last key varies fastest. An empty grid gives one point. */
export function expandGrid(grid: Record<string, unknown[]>): GridPoint[] {
  let points: Record<string, unknown>[] = [{}]
  for (const [key, list] of Object.entries(grid)) {
    points = points.flatMap((p) => list.map((v) => ({ ...p, [key]: v })))
  }
  return points.map((values, index) => ({ index, values }))
}

/** True when every country plays the same strategy. */
export function isUniform(strategyOf: Record<string, string>): boolean {
  let first: string | undefined
  for (const sid of Object.values(strategyOf)) {
    if (first === undefined) first = sid
    else if (sid !== first) return false
  }
  return true
}

/** Mean of the last `window` values (or all of them when fewer); NaN for none. */
export function tailMean(values: readonly number[], window: number): number {
  const tail = values.slice(Math.max(0, values.length - window))
  if (tail.length === 0) return NaN
  let sum = 0
  for (const v of tail) sum += v
  return sum / tail.length
}

function mean(values: Iterable<number>): number {
  let sum = 0
  let n = 0
  for (const v of values) {
    sum += v
    n++
  }
  return n ? sum / n : NaN
}

export interface RunOptions {
  maxGenerations: number
  tailWindow: number
  timeseries: boolean
  /** Column order for shares. */
  strategyIds: readonly string[]
}

export interface RunResult {
  pointIndex: number
  seed: number
  /** Generation at which the run stopped (fixation or maxGenerations). */
  generations: number
  stop: 'fixated' | 'max'
  winner: string
  /** Final shares at the stop generation, in strategyIds order. */
  shares: number[]
  coopTail: number
  scoreTail: number
  /** Per generation 0..generations, flattened (generation * S + s). Only with timeseries. */
  seriesShares?: number[]
  /** Mean edge cooperation per generation 0..generations; NaN at 0 (not yet played). Only with timeseries. */
  seriesCoop?: number[]
}

/**
 * Runs one simulation. Stop rule: after each played generation, stop with "fixated" when all
 * countries play the same strategy and mutation is 0 (imitation only copies strategies that are
 * present, so that state is absorbing). Otherwise stop with "max" after maxGenerations. The game
 * is always played at least once, so a run that starts uniform reports generation 1 and has tails.
 * "Generation g" is the generation the engine reports as g: its shares are the strategies played in it.
 */
export function runOne(data: WorldData, config: Config, opts: RunOptions, pointIndex = 0): RunResult {
  const sim = createSimulation(data, config)
  const S = opts.strategyIds.length
  const shareVec = (shares: Record<string, number>) => opts.strategyIds.map((id) => shares[id] ?? 0)
  const coop: number[] = []
  const score: number[] = []
  const seriesShares: number[] = opts.timeseries ? [...shareVec(sim.current().shares)] : []
  const seriesCoop: number[] = opts.timeseries ? [NaN] : []
  let last = sim.current()
  let stop: 'fixated' | 'max' = 'max'
  while (last.generation < opts.maxGenerations) {
    last = sim.step()
    const c = mean(Object.values(last.edgeCoop ?? {}))
    coop.push(c)
    score.push(mean(Object.values(last.score)))
    if (opts.timeseries) {
      seriesShares.push(...shareVec(last.shares))
      seriesCoop.push(c)
    }
    if (config.mutation === 0 && isUniform(last.strategyOf)) {
      stop = 'fixated'
      break
    }
  }
  const shares = shareVec(last.shares)
  let best = 0
  for (let i = 1; i < S; i++) if (shares[i] > shares[best]) best = i
  const res: RunResult = {
    pointIndex,
    seed: config.seed as number,
    generations: last.generation,
    stop,
    winner: opts.strategyIds[best],
    shares,
    coopTail: tailMean(coop, opts.tailWindow),
    scoreTail: tailMean(score, opts.tailWindow),
  }
  if (opts.timeseries) {
    res.seriesShares = seriesShares
    res.seriesCoop = seriesCoop
  }
  return res
}

/** Config for one run: defaults, base, grid point, seed. */
export function runConfig(spec: SweepSpec, point: GridPoint, seed: number): Config {
  return { ...DEFAULT_CONFIG, ...spec.base, ...point.values, seed } as Config
}

export function csvCell(v: unknown): string {
  if (v === undefined || v === null) return ''
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : ''
  const s = typeof v === 'string' ? v : JSON.stringify(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export const csvRow = (cells: unknown[]): string => cells.map(csvCell).join(',')

/** Rows must already be ordered by grid point then seed. */
export function runsCsv(spec: SweepSpec, points: GridPoint[], runs: RunResult[], strategyIds: readonly string[]): string {
  const keys = Object.keys(spec.grid)
  const lines = [csvRow([...keys, 'seed', 'generations', 'stop', 'winner', ...strategyIds.map((id) => `share_${id}`), 'coop_tail', 'score_tail'])]
  for (const r of runs) {
    const p = points[r.pointIndex]
    lines.push(csvRow([...keys.map((k) => p.values[k]), r.seed, r.generations, r.stop, r.winner, ...r.shares, r.coopTail, r.scoreTail]))
  }
  return lines.join('\n') + '\n'
}

/**
 * Per grid point and generation 0..maxGenerations: mean share per strategy and mean cooperation
 * across seeds. A run that stopped at generation g is carried forward at its state in g. Cooperation
 * at generation 0 is empty (nothing played yet). Runs are summed in the order given (grid point, seed).
 */
export function timeseriesCsv(spec: SweepSpec, points: GridPoint[], runs: RunResult[], strategyIds: readonly string[]): string {
  const keys = Object.keys(spec.grid)
  const S = strategyIds.length
  const G = spec.maxGenerations
  const lines = [csvRow([...keys, 'generation', ...strategyIds.map((id) => `share_${id}`), 'coop'])]
  for (const p of points) {
    const mine = runs.filter((r) => r.pointIndex === p.index)
    for (let g = 0; g <= G; g++) {
      const sums = new Array<number>(S).fill(0)
      let coop = 0
      for (const r of mine) {
        const at = Math.min(g, r.generations)
        for (let s = 0; s < S; s++) sums[s] += r.seriesShares![at * S + s]
        coop += r.seriesCoop![at]
      }
      const n = mine.length
      lines.push(csvRow([...keys.map((k) => p.values[k]), g, ...sums.map((x) => x / n), g === 0 ? NaN : coop / n]))
    }
  }
  return lines.join('\n') + '\n'
}
