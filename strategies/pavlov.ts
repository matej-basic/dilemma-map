import type { Move, Strategy } from '../src/engine/types'

export const pavlov: Strategy<{ next: Move }> = {
  id: 'pavlov',
  name: 'Pavlov',
  description: 'Win-stay, lose-shift: repeats its move after a good round and switches after a bad one.',
  init: () => ({ next: 'C' }),
  move: (s) => s.next,
  update: (_s, mine, theirs) => ({ next: mine === theirs ? 'C' : 'D' }),
}
