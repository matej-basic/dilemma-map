import type { GenerationResult } from '../engine'

/**
 * Main-thread recording of the generations already played, so the map can be rewound.
 *
 * Each frame is packed into typed arrays indexed by a fixed country and edge order:
 * about 5 kB per generation for ~220 countries and ~900 edges, against tens of kB for the
 * plain objects the worker sends. The recording keeps at most `cap` frames and drops the
 * oldest first, so the earliest replayable generation moves forward on a long run.
 */

/** Strategy index meaning "this country has no strategy in this frame". */
const NONE = 255

interface Frame {
  generation: number
  strategy: Uint8Array
  score: Float32Array
  /** NaN where the edge had no game this generation. */
  coop: Float32Array
  hasCoop: boolean
  shares: Record<string, number>
}

export interface Recording {
  readonly countries: readonly string[]
  readonly edges: readonly string[]
  readonly strategies: readonly string[]
  readonly cap: number
  frames: Frame[]
}

export function createRecording(countries: readonly string[], edges: readonly string[], strategies: readonly string[], cap = 1000): Recording {
  if (strategies.length >= NONE) throw new Error('Too many strategies for a byte index')
  return { countries: [...countries], edges: [...edges], strategies: [...strategies], cap: Math.max(1, cap), frames: [] }
}

/** Appends a generation. A generation at or before the last recorded one replaces the tail (a restart). */
export function record(rec: Recording, r: GenerationResult): void {
  const sIndex = new Map(rec.strategies.map((s, i) => [s, i]))
  const strategy = new Uint8Array(rec.countries.length)
  const score = new Float32Array(rec.countries.length)
  rec.countries.forEach((id, i) => {
    const sid = r.strategyOf[id]
    strategy[i] = sid === undefined ? NONE : (sIndex.get(sid) ?? NONE)
    score[i] = r.score[id] ?? 0
  })
  const coop = new Float32Array(rec.edges.length)
  const ec = r.edgeCoop
  rec.edges.forEach((k, i) => {
    const v = ec?.[k]
    coop[i] = v === undefined ? NaN : v
  })
  while (rec.frames.length && rec.frames[rec.frames.length - 1].generation >= r.generation) rec.frames.pop()
  rec.frames.push({ generation: r.generation, strategy, score, coop, hasCoop: ec !== undefined, shares: { ...r.shares } })
  if (rec.frames.length > rec.cap) rec.frames.splice(0, rec.frames.length - rec.cap)
}

export function firstGeneration(rec: Recording): number | null {
  return rec.frames.length ? rec.frames[0].generation : null
}

export function lastGeneration(rec: Recording): number | null {
  return rec.frames.length ? rec.frames[rec.frames.length - 1].generation : null
}

function indexOf(rec: Recording, gen: number): number {
  // Frames are consecutive generations in the normal case; fall back to a binary search.
  const f = rec.frames
  if (!f.length) return -1
  const guess = gen - f[0].generation
  if (guess >= 0 && guess < f.length && f[guess].generation === gen) return guess
  let lo = 0
  let hi = f.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const g = f[mid].generation
    if (g === gen) return mid
    if (g < gen) lo = mid + 1
    else hi = mid - 1
  }
  return -1
}

/** Rebuilds the generation result for `gen`, or null when it is not (or no longer) recorded. */
export function frameAt(rec: Recording, gen: number): GenerationResult | null {
  const i = indexOf(rec, gen)
  if (i < 0) return null
  const fr = rec.frames[i]
  const strategyOf: Record<string, string> = {}
  const score: Record<string, number> = {}
  rec.countries.forEach((id, j) => {
    const s = fr.strategy[j]
    if (s === NONE) return
    strategyOf[id] = rec.strategies[s]
    score[id] = fr.score[j]
  })
  const out: GenerationResult = { generation: fr.generation, strategyOf, score, shares: { ...fr.shares } }
  if (fr.hasCoop) {
    const edgeCoop: Record<string, number> = {}
    rec.edges.forEach((k, j) => {
      if (!Number.isNaN(fr.coop[j])) edgeCoop[k] = fr.coop[j]
    })
    out.edgeCoop = edgeCoop
  }
  return out
}

/**
 * Moves a playhead by `delta` generations inside [first, last]. `null` is the live end.
 * Returns null when the move lands on (or past) the latest generation, which means "live".
 */
export function moveScrub(scrub: number | null, delta: number, first: number, last: number): number | null {
  const from = scrub ?? last
  const to = Math.max(first, Math.min(last, from + delta))
  return to >= last ? null : to
}

/** Clamps a requested playhead to the recorded range; the latest generation means "live" (null). */
export function clampScrub(gen: number, first: number, last: number): number | null {
  const g = Math.max(first, Math.min(last, Math.round(gen)))
  return g >= last ? null : g
}
