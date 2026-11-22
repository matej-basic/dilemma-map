import type { Strategy } from '../src/engine/types'

export const grudger: Strategy<{ betrayed: boolean }> = {
  id: 'grudger',
  name: 'Grudger',
  description: 'Cooperates until the partner defects once, then defects forever.',
  init: () => ({ betrayed: false }),
  move: (s) => (s.betrayed ? 'D' : 'C'),
  update: (s, _mine, theirs) => ({ betrayed: s.betrayed || theirs === 'D' }),
}
