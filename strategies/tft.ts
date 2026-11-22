import type { Move, Strategy } from '../src/engine/types'

export const tft: Strategy<{ last: Move }> = {
  id: 'tft',
  name: 'Tit-for-Tat',
  description: 'Cooperates first, then copies whatever the partner did last round.',
  init: () => ({ last: 'C' }),
  move: (s) => s.last,
  update: (_s, _mine, theirs) => ({ last: theirs }),
}
