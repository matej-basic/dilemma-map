import type { Strategy } from '../src/engine/types'
import { alwaysC } from './always-c'
import { alwaysD } from './always-d'
import { random } from './random'
import { tft } from './tft'
import { gtft } from './gtft'
import { tf2t } from './tf2t'
import { grudger } from './grudger'
import { pavlov } from './pavlov'
import { tftApology } from './tft-apology'

export const STRATEGIES: Strategy[] = [alwaysC, alwaysD, random, tft, gtft, tf2t, grudger, pavlov, tftApology]

const byId = new Map(STRATEGIES.map((s) => [s.id, s]))

export function getStrategy(id: string): Strategy {
  const s = byId.get(id)
  if (!s) throw new Error(`Unknown strategy: ${id}`)
  return s
}
