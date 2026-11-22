import type { Rng } from '../src/engine/rng'
import type { Move, Strategy } from '../src/engine/types'

/**
 * Forgiveness probability. For the default payoffs (T=5, R=3, P=1, S=0):
 * 1/3 = min(1 - (T-R)/(R-S), (R-P)/(T-P)) = min(1 - 2/3, 2/4) = min(1/3, 1/2).
 */
export const GTFT_FORGIVENESS = 1 / 3

export const gtft: Strategy<{ last: Move; rng: Rng }> = {
  id: 'gtft',
  name: 'Generous Tit-for-Tat',
  description: 'Like Tit-for-Tat, but forgives a defection about one time in three, which repairs mistakes.',
  init: (ctx) => ({ last: 'C', rng: ctx.rng }),
  move: (s) => (s.last === 'D' && s.rng.next() < GTFT_FORGIVENESS ? 'C' : s.last),
  update: (s, _mine, theirs) => ({ ...s, last: theirs }),
}
