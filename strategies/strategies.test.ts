import { describe, expect, it, vi } from 'vitest'
import { playMatch } from '../src/engine/game'
import { createRng } from '../src/engine/rng'
import { DEFAULT_CONFIG, type Country, type Move, type Strategy } from '../src/engine/types'
import { STRATEGIES, getStrategy } from './index'

const P = DEFAULT_CONFIG.payoffs
const A: Country = { id: 'AAA', name: 'A', gdp: 1 }
const B: Country = { id: 'BBB', name: 'B', gdp: 1 }

function player(id: string, seed: number, side: 'a' | 'b') {
  const self = side === 'a' ? A : B
  const partner = side === 'a' ? B : A
  return { strategy: getStrategy(id), ctx: { self, partner, weight: 1, rng: createRng(`${seed}${side}`) } }
}

function match(a: string, b: string, o: { rounds?: number; noise?: number; seed?: number } = {}) {
  const seed = o.seed ?? 1
  return playMatch(player(a, seed, 'a'), player(b, seed, 'b'), {
    payoffs: P,
    rounds: o.rounds ?? 50,
    noise: o.noise ?? 0,
    rng: createRng(seed),
  })
}

/** Runs a strategy against a scripted partner, returning its actual moves. */
function moves(s: Strategy, theirs: Move[]): Move[] {
  let st = s.init({ self: A, partner: B, weight: 1, rng: createRng(1) })
  const out: Move[] = []
  for (const t of theirs) {
    const m = s.move(st)
    out.push(m)
    st = s.update(st, m, t, { intendedMine: m })
  }
  return out
}

const meanCoop = (a: string, b: string, noise: number, seeds = 20) => {
  let sum = 0
  for (let s = 1; s <= seeds; s++) {
    const r = match(a, b, { rounds: 200, noise, seed: s })
    sum += (r.coopA + r.coopB) / 2
  }
  return sum / seeds
}

describe('symmetric prisoner’s dilemma', () => {
  it('orders the default rewards and favours cooperation over alternating exploitation', () => {
    expect(P.T).toBeGreaterThan(P.R)
    expect(P.R).toBeGreaterThan(P.P)
    expect(P.P).toBeGreaterThan(P.S)
    expect(2 * P.R).toBeGreaterThan(P.T + P.S)
  })

  it('pays both players from the same matrix in every outcome', () => {
    for (const [a, b, left, right] of [
      ['always-c', 'always-c', P.R, P.R],
      ['always-c', 'always-d', P.S, P.T],
      ['always-d', 'always-c', P.T, P.S],
      ['always-d', 'always-d', P.P, P.P],
    ] as const) {
      const result = match(a, b, { rounds: 1 })
      expect([result.scoreA, result.scoreB]).toEqual([left, right])
    }
  })
})

describe('registry', () => {
  it('uses unique ids', () => {
    expect(new Set(STRATEGIES.map((s) => s.id)).size).toBe(STRATEGIES.length)
  })
  it('has ids matching the default config', () => {
    expect(STRATEGIES.map((s) => s.id).sort()).toEqual([...DEFAULT_CONFIG.strategies].sort())
    for (const s of STRATEGIES) {
      expect(s.name.length).toBeGreaterThan(0)
      expect(s.description.length).toBeGreaterThan(0)
    }
  })
  it('throws for unknown ids', () => {
    expect(() => getStrategy('nope')).toThrow()
  })
})

describe('classic matches', () => {
  it('TFT loses only the first round to Always D', () => {
    const r = 50
    const res = match('tft', 'always-d', { rounds: r })
    expect(res.scoreA).toBeCloseTo((P.P * (r - 1) + P.S) / r)
    expect(res.scoreB).toBeCloseTo((P.P * (r - 1) + P.T) / r)
  })
  it('TFT vs TFT without noise is all R', () => {
    const res = match('tft', 'tft')
    expect(res.scoreA).toBe(P.R)
    expect(res.scoreB).toBe(P.R)
    expect(res.coopA).toBe(1)
  })
  it('noise breaks TFT vs TFT; GTFT recovers more cooperation', () => {
    const tft = meanCoop('tft', 'tft', 0.05)
    const gtft = meanCoop('gtft', 'gtft', 0.05)
    expect(tft).toBeLessThan(0.8)
    expect(gtft).toBeGreaterThan(tft + 0.1)
  })
  it('tft-apology pair beats TFT pair on cooperation under noise', () => {
    const tft = meanCoop('tft', 'tft', 0.05)
    const apology = meanCoop('tft-apology', 'tft-apology', 0.05)
    expect(apology).toBeGreaterThan(tft + 0.1)
  })
})

describe('move sequences', () => {
  it('Grudger never returns to C after a D', () => {
    const theirs: Move[] = ['C', 'C', 'D', 'C', 'C', 'C', 'C']
    const out = moves(getStrategy('grudger'), theirs)
    expect(out).toEqual(['C', 'C', 'C', 'D', 'D', 'D', 'D'])
  })
  it('Pavlov vs Always D plays C,D,C,D...', () => {
    const out = moves(getStrategy('pavlov'), Array(6).fill('D'))
    expect(out).toEqual(['C', 'D', 'C', 'D', 'C', 'D'])
  })
  it('Pavlov in a match against Always D alternates', () => {
    const res = match('pavlov', 'always-d', { rounds: 4 })
    // C vs D (S=0), D vs D (P=1), C vs D (0), D vs D (1)
    expect(res.scoreA).toBeCloseTo(0.5)
    expect(res.coopA).toBe(0.5)
  })
  it('TF2T tolerates a single D but answers two', () => {
    expect(moves(getStrategy('tf2t'), ['D', 'C', 'D', 'C', 'C'])).toEqual(['C', 'C', 'C', 'C', 'C'])
    expect(moves(getStrategy('tf2t'), ['D', 'D', 'C', 'C'])).toEqual(['C', 'C', 'D', 'C'])
  })
  it('GTFT forgives roughly a third of defections', () => {
    const s = getStrategy('gtft')
    let forgiven = 0
    const n = 3000
    const rng = createRng(9)
    for (let i = 0; i < n; i++) {
      let st = s.init({ self: A, partner: B, weight: 1, rng: rng.fork(`x${i}`) })
      st = s.update(st, 'C', 'D', { intendedMine: 'C' })
      if (s.move(st) === 'C') forgiven++
    }
    expect(forgiven / n).toBeGreaterThan(0.3)
    expect(forgiven / n).toBeLessThan(0.37)
  })
  it('tft-apology apologises after its own noisy defection and forgives an apology', () => {
    const s = getStrategy('tft-apology')
    let st = s.init({ self: A, partner: B, weight: 1, rng: createRng(1) })
    expect(s.move(st)).toBe('C')
    // intended C, noise flipped to D; partner played C
    st = s.update(st, 'D', 'C', { intendedMine: 'C' })
    expect(s.speak!(st)).toEqual({ kind: 'apology' })
    expect(s.move(st)).toBe('C')
    st = s.update(st, 'C', 'D', { intendedMine: 'C' })
    expect(s.speak!(st).kind).not.toBe('apology')
    expect(s.move(st)).toBe('D') // plain TFT retaliation
    // partner apologises: forgive their last defection
    st = s.hear!(st, { kind: 'apology' })
    expect(s.move(st)).toBe('C')
    // an intended defection (retaliation) is not apologised for
    let st2 = s.init({ self: A, partner: B, weight: 1, rng: createRng(1) })
    st2 = s.update(st2, 'C', 'D', { intendedMine: 'C' })
    st2 = s.update(st2, 'D', 'C', { intendedMine: 'D' })
    expect(s.speak!(st2).kind).not.toBe('apology')
  })
})

describe('message phase', () => {
  it('is skipped when no strategy speaks', () => {
    const tft = getStrategy('tft')
    const hear = vi.fn((s) => s)
    const a = { ...tft, hear }
    const speakless = playMatch(
      { strategy: a, ctx: player('tft', 1, 'a').ctx },
      { strategy: tft, ctx: player('tft', 1, 'b').ctx },
      { payoffs: P, rounds: 10, noise: 0, rng: createRng(1) },
    )
    expect(speakless.scoreA).toBe(P.R)
    expect(hear).not.toHaveBeenCalled()
  })
  it('runs when one strategy speaks, delivering to the other via hear', () => {
    const tft = getStrategy('tft')
    const speak = vi.fn(() => ({ kind: 'hello' }))
    const hear = vi.fn((s) => s)
    playMatch(
      { strategy: { ...tft, speak }, ctx: player('tft', 1, 'a').ctx },
      { strategy: { ...tft, hear }, ctx: player('tft', 1, 'b').ctx },
      { payoffs: P, rounds: 5, noise: 0, rng: createRng(1) },
    )
    expect(speak).toHaveBeenCalledTimes(5)
    expect(hear).toHaveBeenCalledTimes(5)
  })
})
