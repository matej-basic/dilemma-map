/**
 * Parameter-sweep runner.
 *   npm run sweep -- experiments/<name>.json [--workers N] [--data public/data] [--out experiments/out]
 * Runs grid x seeds on the real data in a worker pool and writes runs.csv, timeseries.csv (optional)
 * and meta.json to <out>/<name>/. Output does not depend on the worker count.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import { join, resolve } from 'node:path'
import { Worker } from 'node:worker_threads'
import { STRATEGIES } from '../src/engine'
import { dataInfo } from './sweep-data'
import { SpecError, expandGrid, runConfig, runsCsv, timeseriesCsv, validateSpec, type RunOptions, type RunResult } from './sweep-lib'
import type { Job, WorkerInit } from './sweep-worker'

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : undefined
}
function fail(msg: string): never {
  console.error(msg)
  process.exit(1)
}

const specPath = process.argv.slice(2).find((a, i, all) => !a.startsWith('--') && (i === 0 || !all[i - 1].startsWith('--')))
if (!specPath) fail('Usage: npm run sweep -- experiments/<name>.json [--workers N] [--data public/data] [--out experiments/out]')
const dataDir = arg('data') ?? 'public/data'
const outRoot = arg('out') ?? 'experiments/out'
const defaultWorkers = Math.max(1, os.availableParallelism() - 2)
const workers = Number(arg('workers') ?? defaultWorkers)
if (!Number.isInteger(workers) || workers < 1) fail('--workers must be a positive integer')

const strategyIds = STRATEGIES.map((s) => s.id)
let spec
try {
  spec = validateSpec(JSON.parse(readFileSync(specPath, 'utf8')), strategyIds)
} catch (e) {
  if (e instanceof SpecError) fail(`${specPath}: ${e.message}`)
  fail(`${specPath}: ${e instanceof Error ? e.message : e}`)
}

const git = (...a: string[]) => {
  try {
    return execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return null
  }
}

const points = expandGrid(spec.grid)
const jobs: Job[] = []
for (const p of points) {
  for (let seed = 1; seed <= spec.seeds; seed++) jobs.push({ id: jobs.length, pointIndex: p.index, config: runConfig(spec, p, seed) })
}
const opts: RunOptions = { maxGenerations: spec.maxGenerations, tailWindow: spec.tailWindow, timeseries: spec.timeseries, strategyIds }
const nWorkers = Math.min(workers, jobs.length)
console.error(`${spec.name}: ${points.length} grid points x ${spec.seeds} seeds = ${jobs.length} runs on ${nWorkers} workers`)

const t0 = Date.now()
const results = new Array<RunResult>(jobs.length)
let next = 0
let done = 0
let lastLog = 0

function progress(final = false) {
  const now = Date.now()
  if (!final && now - lastLog < 1000) return
  lastLog = now
  const el = (now - t0) / 1000
  const eta = done ? (el / done) * (jobs.length - done) : NaN
  console.error(`  ${done}/${jobs.length} runs, ${el.toFixed(1)}s elapsed, ETA ${Number.isFinite(eta) ? eta.toFixed(0) + 's' : '?'}`)
}

await new Promise<void>((resolveAll, rejectAll) => {
  let alive = nWorkers
  const pool: Worker[] = []
  const dispatch = (w: Worker) => {
    if (next < jobs.length) w.postMessage(jobs[next++])
    else w.postMessage('stop')
  }
  for (let i = 0; i < nWorkers; i++) {
    const init: WorkerInit = { dataDir: resolve(dataDir), opts }
    const w = new Worker(new URL('./sweep-worker.ts', import.meta.url), { workerData: init })
    pool.push(w)
    w.on('message', (m: { ready?: boolean; id?: number; result?: RunResult; error?: string }) => {
      if (m.error !== undefined) {
        pool.forEach((x) => x.terminate())
        return rejectAll(new Error(`run ${m.id} failed: ${m.error}`))
      }
      if (m.result) {
        results[m.id!] = m.result
        done++
        progress()
      }
      dispatch(w)
    })
    w.on('error', (e) => {
      pool.forEach((x) => x.terminate())
      rejectAll(e)
    })
    w.on('exit', () => {
      if (--alive === 0) resolveAll()
    })
  }
})
progress(true)
const wall = (Date.now() - t0) / 1000

// Jobs were enumerated by grid point then seed and results are stored by job id, so the order is fixed.
const outDir = join(outRoot, spec.name)
mkdirSync(outDir, { recursive: true })
writeFileSync(join(outDir, 'runs.csv'), runsCsv(spec, points, results, strategyIds))
if (spec.timeseries) writeFileSync(join(outDir, 'timeseries.csv'), timeseriesCsv(spec, points, results, strategyIds))
const meta = {
  spec,
  gridKeys: Object.keys(spec.grid),
  strategyIds,
  gridPoints: points.length,
  runs: jobs.length,
  fixated: results.filter((r) => r.stop === 'fixated').length,
  git: { commit: git('rev-parse', 'HEAD'), dirty: (git('status', '--porcelain') ?? '') !== '' },
  data: dataInfo(dataDir),
  workers: nWorkers,
  wallSeconds: wall,
  runsPerSecond: jobs.length / wall,
  node: process.version,
}
writeFileSync(join(outDir, 'meta.json'), JSON.stringify(meta, null, 2) + '\n')
console.error(`Done in ${wall.toFixed(1)}s (${(jobs.length / wall).toFixed(2)} runs/s). Wrote ${outDir}`)
