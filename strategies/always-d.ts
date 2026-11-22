import type { Strategy } from '../src/engine/types'

export const alwaysD: Strategy<null> = {
  id: 'always-d',
  name: 'Always Defect',
  description: 'Defects every round, no matter what the partner does.',
  init: () => null,
  move: () => 'D',
  update: () => null,
}
