/**
 * Headless simulation CLI.
 *   npx tsx scripts/sim.ts [--gens 30] [--seed 1] [--noise 0] [--graph trade-top-k|borders]
 *                          [--weight trade-share|equal|gdp-ratio] [--k 8] [--data public/data]
 * Without --data it runs on a TOY world (fake countries AAA..JJJ, made-up trade).
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_CONFIG, STRATEGIES, createSimulation, toWorldData } from '../src/engine'
import type { Config, GraphKind, RawWorld, WeightKind, WorldData } from '../src/engine'

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : undefined
}

/** TOY DATA: fake countries and made-up numbers, only for exercising the engine. */
function toyWorld(): WorldData {
  const ids = 'ABCDEFGHIJ'.split('').map((c) => c.repeat(3))
  const trade: [string, string, number][] = []
  let x = 7
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      x = (x * 31 + 11) % 97
      if (x % 3 !== 0) trade.push([ids[i], ids[j], 10 + x])
    }
  }
  return {
    countries: ids.map((id, i) => ({ id, name: `Toy ${id}`, gdp: 100 * (i + 1) })),
    trade,
    borders: ids.slice(1).map((id, i): [string, string] => [ids[i], id]),
    blocs: [],
  }
}

function loadReal(dir: string): WorldData | null {
  const names = ['countries', 'trade', 'borders', 'blocs']
  const files = names.map((n) => join(dir, `${n}.json`))
  const missing = files.filter((f) => !existsSync(f))
  if (missing.length) {
    console.error(`Data files missing (${missing.join(', ')}); using the toy world instead.`)
    return null
  }
  const [countries, trade, borders, blocs] = files.map((f) => JSON.parse(readFileSync(f, 'utf8')))
  return toWorldData({ countries, trade, borders, blocs } as RawWorld)
}

/** Same rule as the UI seed box: digits become a number, anything else stays a string. */
function parseSeed(t: string | undefined): string | number | undefined {
  if (t === undefined) return undefined
  return /^-?\d+$/.test(t) && t.length < 15 ? Number(t) : t
}

const dataDir = arg('data')
const real = dataDir ? loadReal(dataDir) : null
const data = real ?? toyWorld()
const gens = Number(arg('gens') ?? 30)
const config: Config = {
  ...DEFAULT_CONFIG,
  seed: parseSeed(arg('seed')) ?? DEFAULT_CONFIG.seed,
  noise: Number(arg('noise') ?? DEFAULT_CONFIG.noise),
  graph: (arg('graph') ?? DEFAULT_CONFIG.graph) as GraphKind,
  weight: (arg('weight') ?? DEFAULT_CONFIG.weight) as WeightKind,
  k: Number(arg('k') ?? DEFAULT_CONFIG.k),
}

console.log(real ? `World: ${dataDir}` : 'World: TOY data (fake countries AAA..JJJ, made-up trade)')
console.log(`${data.countries.length} countries, seed=${config.seed} noise=${config.noise} graph=${config.graph} weight=${config.weight} k=${config.k}\n`)

const ids = STRATEGIES.map((s) => s.id)
const sim = createSimulation(data, config)
const row = (label: string, shares: Record<string, number>) =>
  console.log(label.padStart(4), ...ids.map((id) => (shares[id] ? (shares[id] * 100).toFixed(0) + '%' : '.').padStart(11)))
console.log('gen '.padStart(4), ...ids.map((id) => id.padStart(11)))
row('0', sim.current().shares)
for (let g = 1; g <= gens; g++) row(String(g), sim.step().shares)
