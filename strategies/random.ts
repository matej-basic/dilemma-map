import type { Rng } from '../src/engine/rng'
import type { Strategy } from '../src/engine/types'

export const random: Strategy<{ rng: Rng }> = {
  id: 'random',
  name: 'Random',
  description: 'Flips a fair coin each round: cooperates with probability one half.',
  init: (ctx) => ({ rng: ctx.rng }),
  move: (s) => (s.rng.next() < 0.5 ? 'C' : 'D'),
  update: (s) => s,
}
