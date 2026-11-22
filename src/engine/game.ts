import type { Rng } from './rng'
import type { Move, Payoffs, Strategy, StrategyContext } from './types'

export interface Player {
  strategy: Strategy
  ctx: StrategyContext
}

export interface MatchOptions {
  payoffs: Payoffs
  rounds: number
  /** Probability that each move flips. */
  noise: number
  /** Draws the noise flips. */
  rng: Rng
}

export interface MatchResult {
  /** Average payoff per round. */
  scoreA: number
  scoreB: number
  /** Fraction of actual C moves. */
  coopA: number
  coopB: number
}

function payoff(p: Payoffs, mine: Move, theirs: Move): number {
  if (mine === 'C') return theirs === 'C' ? p.R : p.S
  return theirs === 'C' ? p.T : p.P
}

function flip(m: Move): Move {
  return m === 'C' ? 'D' : 'C'
}

export function playMatch(a: Player, b: Player, opts: MatchOptions): MatchResult {
  const { payoffs, rounds, noise, rng } = opts
  const sa = a.strategy
  const sb = b.strategy
  let stateA = sa.init(a.ctx)
  let stateB = sb.init(b.ctx)
  const talks = sa.speak !== undefined || sb.speak !== undefined
  let totalA = 0
  let totalB = 0
  let coopA = 0
  let coopB = 0

  for (let r = 0; r < rounds; r++) {
    if (talks) {
      const msgA = sa.speak ? sa.speak(stateA) : undefined
      const msgB = sb.speak ? sb.speak(stateB) : undefined
      if (msgA && sb.hear) stateB = sb.hear(stateB, msgA)
      if (msgB && sa.hear) stateA = sa.hear(stateA, msgB)
    }
    const intendedA = sa.move(stateA)
    const intendedB = sb.move(stateB)
    let actualA = intendedA
    let actualB = intendedB
    if (noise > 0) {
      if (rng.next() < noise) actualA = flip(actualA)
      if (rng.next() < noise) actualB = flip(actualB)
    }
    totalA += payoff(payoffs, actualA, actualB)
    totalB += payoff(payoffs, actualB, actualA)
    if (actualA === 'C') coopA++
    if (actualB === 'C') coopB++
    stateA = sa.update(stateA, actualA, actualB, { intendedMine: intendedA })
    stateB = sb.update(stateB, actualB, actualA, { intendedMine: intendedB })
  }

  const n = Math.max(rounds, 1)
  return { scoreA: totalA / n, scoreB: totalB / n, coopA: coopA / n, coopB: coopB / n }
}
