import type { Message, Move, Strategy } from '../src/engine/types'

interface State {
  last: Move
  /** Our own intended C was flipped to D: apologise and cooperate next round. */
  apologise: boolean
  /** Partner apologised this round: forgive their last defection. */
  forgive: boolean
}

export const tftApology: Strategy<State> = {
  id: 'tft-apology',
  name: 'Tit-for-Tat with apology',
  description: 'Tit-for-Tat that says sorry after its own accidental defection, and forgives a partner who says sorry.',
  init: () => ({ last: 'C', apologise: false, forgive: false }),
  speak: (s): Message => (s.apologise ? { kind: 'apology' } : { kind: 'none' }),
  hear: (s, msg) => (msg.kind === 'apology' ? { ...s, forgive: true } : s),
  move: (s) => (s.apologise || s.forgive ? 'C' : s.last),
  update: (s, mine, theirs, ctx) => ({
    last: theirs,
    apologise: ctx !== undefined && ctx.intendedMine === 'C' && mine === 'D',
    forgive: false,
  }),
}
