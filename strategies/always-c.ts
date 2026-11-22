import type { Strategy } from '../src/engine/types'

export const alwaysC: Strategy<null> = {
  id: 'always-c',
  name: 'Always Cooperate',
  description: 'Cooperates every round, no matter what the partner does.',
  init: () => null,
  move: () => 'C',
  update: () => null,
}
