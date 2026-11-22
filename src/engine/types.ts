import type { Rng } from './rng'

export type Move = 'C' | 'D'

export interface Country {
  /** ISO3 code. */
  id: string
  name: string
  gdp: number | null
}

export interface Message {
  kind: string
  [key: string]: unknown
}

export interface StrategyContext {
  self: Country
  partner: Country
  weight: number
  rng: Rng
}

export interface Strategy<S = any> {
  id: string
  name: string
  description: string
  init(ctx: StrategyContext): S
  /** Optional pre-move message. The engine runs the message phase only if a strategy has this. */
  speak?(state: S): Message
  hear?(state: S, msg: Message): S
  move(state: S): Move
  /** `intendedMine` is the move the strategy chose, before noise possibly flipped it. */
  update(state: S, mine: Move, theirs: Move, ctx?: { intendedMine: Move }): S
}

export interface Payoffs {
  T: number
  R: number
  P: number
  S: number
}

/** Undirected graph, each edge listed once. */
export interface Graph {
  nodes: string[]
  edges: [string, string][]
}

/** w[i][j]; each row sums to 1 over i's neighbours. */
export type Weights = Record<string, Record<string, number>>

export type GraphKind = 'trade-top-k' | 'borders'
export type WeightKind = 'trade-share' | 'equal' | 'gdp-ratio'

export interface Config {
  seed: string | number
  payoffs: Payoffs
  rounds: number
  /** Probability that a move flips. */
  noise: number
  /** Probability that a country copies its best-scoring neighbour each generation. */
  imitation: number
  mutation: number
  graph: GraphKind
  k: number
  weight: WeightKind
  /** Strategy ids allowed in random init and mutation. */
  strategies: string[]
  /** countryId -> strategyId overrides. */
  assignments: Record<string, string>
  /** blocId -> strategyId, applied before country overrides. */
  blocAssignments: Record<string, string>
}

export const DEFAULT_CONFIG: Config = {
  seed: 1,
  payoffs: { T: 5, R: 3, P: 1, S: 0 },
  rounds: 50,
  noise: 0,
  imitation: 0.5,
  mutation: 0,
  graph: 'trade-top-k',
  k: 8,
  weight: 'trade-share',
  strategies: ['always-c', 'always-d', 'random', 'tft', 'gtft', 'tf2t', 'grudger', 'pavlov', 'tft-apology'],
  assignments: {},
  blocAssignments: {},
}

export interface GenerationResult {
  generation: number
  /** countryId -> strategyId used this generation. */
  strategyOf: Record<string, string>
  score: Record<string, number>
  /** strategyId -> share of countries using it. */
  shares: Record<string, number>
  /** "AAA|BBB" (ids sorted) -> mean cooperation rate of the two sides this generation. */
  edgeCoop?: Record<string, number>
}

export interface WorldCountry extends Country {
  gdpYear?: number | null
  centroid?: [number, number] | null
}

export interface Bloc {
  id: string
  name: string
  members: string[]
}

/** Engine input. Mirrors public/data/{countries,trade,borders,blocs}.json. */
export interface WorldData {
  countries: WorldCountry[]
  /** Undirected, a < b. */
  trade: [string, string, number][]
  borders: [string, string][]
  blocs: Bloc[]
}
