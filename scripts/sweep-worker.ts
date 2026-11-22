/** Worker thread for scripts/sweep.ts: loads the world once, then runs jobs sent by the main thread. */
import { parentPort, workerData } from 'node:worker_threads'
import { loadWorld } from './sweep-data'
import { runOne, type RunOptions } from './sweep-lib'
import type { Config } from '../src/engine'

export interface WorkerInit {
  dataDir: string
  opts: RunOptions
}
export interface Job {
  id: number
  pointIndex: number
  config: Config
}

const { dataDir, opts } = workerData as WorkerInit
const data = loadWorld(dataDir)
parentPort!.on('message', (job: Job | 'stop') => {
  if (job === 'stop') return process.exit(0)
  try {
    parentPort!.postMessage({ id: job.id, result: runOne(data, job.config, opts, job.pointIndex) })
  } catch (e) {
    parentPort!.postMessage({ id: job.id, error: e instanceof Error ? e.stack ?? e.message : String(e) })
  }
})
parentPort!.postMessage({ ready: true })
