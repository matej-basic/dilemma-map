/**
 * Presets: a Config as JSON, stored in the URL hash as `#c=<base64url(JSON)>`.
 * Only fields that differ from DEFAULT_CONFIG are written; missing fields fall back
 * to the defaults on load. Pure module, no DOM access.
 */
import { DEFAULT_CONFIG, type Config, type GraphKind, type WeightKind } from '../engine/types'
import { STRATEGIES } from '../../strategies'

export type PresetResult = { ok: true; config: Config } | { ok: false; error: string }

const STRATEGY_IDS = new Set(STRATEGIES.map((s) => s.id))
const GRAPHS: GraphKind[] = ['trade-top-k', 'borders']
const WEIGHTS: WeightKind[] = ['trade-share', 'equal', 'gdp-ratio']
const KEYS = Object.keys(DEFAULT_CONFIG) as (keyof Config)[]

export function cloneConfig(c: Config): Config {
  return JSON.parse(JSON.stringify(c)) as Config
}

/** Fields of `config` that differ from DEFAULT_CONFIG. */
export function configDiff(config: Config): Partial<Config> {
  const out: Record<string, unknown> = {}
  for (const key of KEYS) {
    if (JSON.stringify(config[key]) !== JSON.stringify(DEFAULT_CONFIG[key])) out[key] = config[key]
  }
  return out as Partial<Config>
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(s: string): string {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error('not base64url')
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)
  const bin = atob(b64)
  const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0))
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
}

export function encodePreset(config: Config): string {
  return toBase64Url(JSON.stringify(configDiff(config)))
}

export function decodePreset(encoded: string): PresetResult {
  let json: string
  try {
    json = fromBase64Url(encoded)
  } catch {
    return { ok: false, error: 'The preset in the link is not valid base64url.' }
  }
  return parsePresetJson(json)
}

export function parsePresetJson(json: string): PresetResult {
  let obj: unknown
  try {
    obj = JSON.parse(json)
  } catch {
    return { ok: false, error: 'The preset is not valid JSON.' }
  }
  return presetFromObject(obj)
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Validates a (partial) config object and merges it over DEFAULT_CONFIG. Unknown keys are ignored. */
export function presetFromObject(obj: unknown): PresetResult {
  if (!isObj(obj)) return { ok: false, error: 'The preset must be a JSON object.' }
  const c = cloneConfig(DEFAULT_CONFIG)
  const fail = (error: string): PresetResult => ({ ok: false, error })
  const prob = (key: 'noise' | 'imitation' | 'mutation'): string | null => {
    const v = obj[key]
    if (v === undefined) return null
    if (!isNum(v) || v < 0 || v > 1) return `${key} must be a number between 0 and 1.`
    c[key] = v
    return null
  }

  if (obj.seed !== undefined) {
    if (typeof obj.seed !== 'string' && !isNum(obj.seed)) return fail('seed must be a string or a number.')
    c.seed = obj.seed
  }
  if (obj.payoffs !== undefined) {
    const p = obj.payoffs
    if (!isObj(p) || !isNum(p.T) || !isNum(p.R) || !isNum(p.P) || !isNum(p.S)) return fail('payoffs must have numeric T, R, P and S.')
    if (!(p.T > p.R && p.R > p.P && p.P > p.S && 2 * p.R > p.T + p.S)) return fail('payoffs must satisfy T > R > P > S and 2R > T + S.')
    c.payoffs = { T: p.T, R: p.R, P: p.P, S: p.S }
  }
  if (obj.rounds !== undefined) {
    if (!Number.isInteger(obj.rounds) || (obj.rounds as number) < 1 || (obj.rounds as number) > 1000) return fail('rounds must be an integer from 1 to 1000.')
    c.rounds = obj.rounds as number
  }
  for (const key of ['noise', 'imitation', 'mutation'] as const) {
    const err = prob(key)
    if (err) return fail(err)
  }
  if (obj.graph !== undefined) {
    if (!GRAPHS.includes(obj.graph as GraphKind)) return fail(`graph must be one of ${GRAPHS.join(', ')}.`)
    c.graph = obj.graph as GraphKind
  }
  if (obj.k !== undefined) {
    if (!Number.isInteger(obj.k) || (obj.k as number) < 1 || (obj.k as number) > 50) return fail('k must be an integer from 1 to 50.')
    c.k = obj.k as number
  }
  if (obj.weight !== undefined) {
    if (!WEIGHTS.includes(obj.weight as WeightKind)) return fail(`weight must be one of ${WEIGHTS.join(', ')}.`)
    c.weight = obj.weight as WeightKind
  }
  if (obj.strategies !== undefined) {
    const s = obj.strategies
    if (!Array.isArray(s) || !s.every((x) => typeof x === 'string' && STRATEGY_IDS.has(x))) return fail('strategies must be a list of known strategy ids.')
    c.strategies = [...new Set(s as string[])]
  }
  for (const key of ['assignments', 'blocAssignments'] as const) {
    const a = obj[key]
    if (a === undefined) continue
    if (!isObj(a)) return fail(`${key} must be an object.`)
    const out: Record<string, string> = {}
    for (const [id, sid] of Object.entries(a)) {
      if (typeof sid !== 'string' || !STRATEGY_IDS.has(sid)) return fail(`${key}.${id} is not a known strategy id.`)
      out[id] = sid
    }
    c[key] = out
  }
  return { ok: true, config: c }
}

/** Reads `#c=...` from a location hash. Returns null when the hash holds no preset. */
export function readHash(hash: string): PresetResult | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  const c = params.get('c')
  if (c === null) return null
  return decodePreset(c)
}

/** Hash for a config: '' for the defaults, otherwise '#c=...'. */
export function hashFor(config: Config): string {
  return Object.keys(configDiff(config)).length ? `#c=${encodePreset(config)}` : ''
}
