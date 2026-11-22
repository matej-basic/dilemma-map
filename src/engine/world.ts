import type { WorldCountry, WorldData } from './types'

/** Parsed JSON files from public/data/. Pure conversion, no fetch. */
export interface RawWorld {
  countries: { year?: number; countries: { id: string; name: string; gdp?: number | null; gdpYear?: number | null; centroid?: [number, number] | null }[] }
  trade: { pairs: [string, string, number][] }
  borders: { pairs: [string, string][] }
  blocs: { blocs: { id: string; name: string; members: string[] }[] }
}

export function toWorldData(raw: RawWorld): WorldData {
  const countries: WorldCountry[] = raw.countries.countries.map((c) => ({
    id: c.id,
    name: c.name,
    gdp: c.gdp ?? null,
    gdpYear: c.gdpYear ?? null,
    centroid: c.centroid ?? null,
  }))
  const norm = <T extends [string, string, ...unknown[]]>(p: T): T => (p[0] <= p[1] ? p : ([p[1], p[0], ...p.slice(2)] as T))
  return {
    countries,
    trade: raw.trade.pairs.map((p) => norm(p)),
    borders: raw.borders.pairs.map((p) => norm(p)),
    blocs: raw.blocs.blocs.map((b) => ({ id: b.id, name: b.name, members: [...b.members] })),
  }
}
