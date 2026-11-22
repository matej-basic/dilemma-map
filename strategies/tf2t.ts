import type { Move, Strategy } from '../src/engine/types'

export const tf2t: Strategy<{ prev: Move; last: Move }> = {
  id: 'tf2t',
  name: 'Tit-for-Two-Tats',
  description: 'Defects only after the partner has defected twice in a row, so it shrugs off single slips.',
  init: () => ({ prev: 'C', last: 'C' }),
  move: (s) => (s.prev === 'D' && s.last === 'D' ? 'D' : 'C'),
  update: (s, _mine, theirs) => ({ prev: s.last, last: theirs }),
}
