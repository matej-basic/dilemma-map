import type { Config, GenerationResult, Graph, RawWorld, Weights } from '../engine'

/**
 * Messages between the main thread and the simulation worker.
 *
 * Every message carries an `epoch`. The main thread bumps it on `setConfig` and
 * `reset`; the worker echoes the epoch of the request it is answering, so results
 * from a run that has since been reset can be dropped.
 */
export type MainToWorker =
  | { type: 'init'; epoch: number; raw: RawWorld; config: Config }
  | { type: 'setConfig'; epoch: number; config: Config }
  | { type: 'step'; epoch: number; n: number }
  | { type: 'reset'; epoch: number }
  /** Switches a country's strategy for the next generation, no restart. No reply unless it fails. */
  | { type: 'override'; epoch: number; countryId: string; strategyId: string }

export type WorkerToMain =
  /** Sent after init, setConfig and reset. `initial` is generation 0 (assignment, scores 0). */
  | { type: 'ready'; epoch: number; graph: Graph; weights: Weights; initial: GenerationResult }
  | { type: 'results'; epoch: number; results: GenerationResult[] }
  | { type: 'error'; epoch: number; message: string }

/** Upper bound on generations per step request, so one request cannot block the worker for long. */
export const MAX_STEPS_PER_REQUEST = 100
