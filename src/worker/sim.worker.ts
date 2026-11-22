/// <reference lib="webworker" />
import { createSimulation, toWorldData, type Simulation, type WorldData } from '../engine'
import { MAX_STEPS_PER_REQUEST, type MainToWorker, type WorkerToMain } from './protocol'

const scope = self as unknown as DedicatedWorkerGlobalScope

let data: WorldData | null = null
let sim: Simulation | null = null

function post(msg: WorkerToMain): void {
  scope.postMessage(msg)
}

function ready(epoch: number, s: Simulation): void {
  post({ type: 'ready', epoch, graph: s.graph, weights: s.weights, initial: s.current() })
}

scope.onmessage = (ev: MessageEvent<MainToWorker>) => {
  const msg = ev.data
  try {
    switch (msg.type) {
      case 'init':
        data = toWorldData(msg.raw)
        sim = createSimulation(data, msg.config)
        ready(msg.epoch, sim)
        break
      case 'setConfig':
        if (!data) throw new Error('setConfig before init')
        // A fresh simulation keeps the old one intact if the new config throws.
        sim = createSimulation(data, msg.config)
        ready(msg.epoch, sim)
        break
      case 'reset':
        if (!sim) throw new Error('reset before init')
        sim.reset()
        ready(msg.epoch, sim)
        break
      case 'override':
        if (!sim) throw new Error('override before init')
        sim.override(msg.countryId, msg.strategyId)
        break
      case 'step': {
        if (!sim) throw new Error('step before init')
        const n = Math.max(1, Math.min(MAX_STEPS_PER_REQUEST, Math.floor(msg.n)))
        const results = []
        for (let i = 0; i < n; i++) results.push(sim.step())
        post({ type: 'results', epoch: msg.epoch, results })
        break
      }
    }
  } catch (e) {
    post({ type: 'error', epoch: msg.epoch, message: e instanceof Error ? e.message : String(e) })
  }
}
