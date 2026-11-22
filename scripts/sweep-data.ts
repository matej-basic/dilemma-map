import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { toWorldData } from '../src/engine'
import type { RawWorld, WorldData } from '../src/engine'

const readJson = (dir: string, name: string) => JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8'))

export function loadWorld(dir: string): WorldData {
  const [countries, trade, borders, blocs] = ['countries', 'trade', 'borders', 'blocs'].map((n) => readJson(dir, n))
  return toWorldData({ countries, trade, borders, blocs } as RawWorld)
}

/** Data provenance for meta.json. */
export function dataInfo(dir: string) {
  const countries = readJson(dir, 'countries')
  const trade = readJson(dir, 'trade')
  const gdpYears = (countries.countries as { gdpYear?: number | null }[]).map((c) => c.gdpYear).filter((y): y is number => typeof y === 'number')
  return {
    dir,
    countriesYear: countries.year,
    gdpYearMin: Math.min(...gdpYears),
    gdpYearMax: Math.max(...gdpYears),
    tradeYear: trade.year,
    tradeSource: trade.source,
    tradeUnit: trade.unit,
    nCountries: countries.countries.length,
  }
}
