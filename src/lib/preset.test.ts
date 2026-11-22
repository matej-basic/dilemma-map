import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG, type Config } from '../engine/types'
import { cloneConfig, configDiff, decodePreset, encodePreset, hashFor, parsePresetJson, readHash } from './preset'

const custom = (): Config => ({
  ...cloneConfig(DEFAULT_CONFIG),
  seed: 'žuta-ćup',
  noise: 0.05,
  graph: 'borders',
  k: 12,
  weight: 'equal',
  strategies: ['tft', 'always-d', 'gtft'],
  assignments: { HRV: 'gtft', USA: 'always-d' },
  blocAssignments: { eu: 'tft' },
})

describe('preset encoding', () => {
  it('round-trips a non-default config', () => {
    const c = custom()
    const res = decodePreset(encodePreset(c))
    expect(res).toEqual({ ok: true, config: c })
  })

  it('round-trips through the hash', () => {
    const c = custom()
    const h = hashFor(c)
    expect(h.startsWith('#c=')).toBe(true)
    expect(h).toMatch(/^#c=[A-Za-z0-9_-]+$/)
    expect(readHash(h)).toEqual({ ok: true, config: c })
  })

  it('writes only changed fields and nothing for the defaults', () => {
    expect(configDiff(DEFAULT_CONFIG)).toEqual({})
    expect(hashFor(DEFAULT_CONFIG)).toBe('')
    expect(Object.keys(configDiff({ ...cloneConfig(DEFAULT_CONFIG), noise: 0.1 }))).toEqual(['noise'])
  })

  it('fills missing fields from the defaults', () => {
    const res = parsePresetJson('{"k":3}')
    expect(res.ok && res.config).toEqual({ ...DEFAULT_CONFIG, k: 3 })
  })

  it('returns null for a hash without a preset', () => {
    expect(readHash('')).toBeNull()
    expect(readHash('#foo=1')).toBeNull()
  })

  it('rejects invalid input', () => {
    expect(decodePreset('!!!').ok).toBe(false)
    expect(decodePreset('bm90IGpzb24').ok).toBe(false) // "not json"
    expect(parsePresetJson('[1,2]').ok).toBe(false)
    expect(parsePresetJson('{"noise":2}').ok).toBe(false)
    expect(parsePresetJson('{"k":2.5}').ok).toBe(false)
    expect(parsePresetJson('{"graph":"sea"}').ok).toBe(false)
    expect(parsePresetJson('{"strategies":["tft","nope"]}').ok).toBe(false)
    expect(parsePresetJson('{"assignments":{"USA":"nope"}}').ok).toBe(false)
    expect(parsePresetJson('{"payoffs":{"T":1,"R":3,"P":1,"S":0}}').ok).toBe(false)
  })

  it('ignores unknown keys', () => {
    const res = parsePresetJson('{"future":true,"rounds":20}')
    expect(res.ok && res.config.rounds).toBe(20)
  })
})
