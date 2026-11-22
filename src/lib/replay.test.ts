import { describe, expect, it } from 'vitest'
import type { GenerationResult } from '../engine'
import { clampScrub, createRecording, firstGeneration, frameAt, lastGeneration, moveScrub, record } from './replay'

const countries = ['AAA', 'BBB', 'CCC']
const edges = ['AAA|BBB', 'BBB|CCC']
const strategies = ['tft', 'always-d']

function gen(g: number, s: string[], coop?: number[]): GenerationResult {
  return {
    generation: g,
    strategyOf: Object.fromEntries(countries.map((c, i) => [c, s[i]])),
    score: Object.fromEntries(countries.map((c, i) => [c, g + i / 4])),
    shares: { tft: s.filter((x) => x === 'tft').length / 3, 'always-d': s.filter((x) => x === 'always-d').length / 3 },
    edgeCoop: coop ? Object.fromEntries(edges.map((e, i) => [e, coop[i]])) : undefined,
  }
}

describe('replay recording', () => {
  it('round-trips a generation', () => {
    const rec = createRecording(countries, edges, strategies)
    const g = gen(3, ['tft', 'always-d', 'tft'], [0.5, 0.25])
    record(rec, g)
    expect(frameAt(rec, 3)).toEqual(g)
  })

  it('keeps generation 0 without edge cooperation', () => {
    const rec = createRecording(countries, edges, strategies)
    record(rec, gen(0, ['tft', 'tft', 'always-d']))
    const f = frameAt(rec, 0)!
    expect(f.edgeCoop).toBeUndefined()
    expect(f.strategyOf).toEqual({ AAA: 'tft', BBB: 'tft', CCC: 'always-d' })
  })

  it('leaves out countries and edges missing from a result', () => {
    const rec = createRecording(countries, edges, strategies)
    record(rec, { generation: 1, strategyOf: { AAA: 'tft' }, score: { AAA: 2 }, shares: { tft: 1 }, edgeCoop: { 'AAA|BBB': 1 } })
    const f = frameAt(rec, 1)!
    expect(f.strategyOf).toEqual({ AAA: 'tft' })
    expect(f.score).toEqual({ AAA: 2 })
    expect(f.edgeCoop).toEqual({ 'AAA|BBB': 1 })
  })

  it('drops the oldest frames past the cap', () => {
    const rec = createRecording(countries, edges, strategies, 3)
    for (let g = 0; g < 5; g++) record(rec, gen(g, ['tft', 'tft', 'tft'], [1, 1]))
    expect(firstGeneration(rec)).toBe(2)
    expect(lastGeneration(rec)).toBe(4)
    expect(frameAt(rec, 1)).toBeNull()
    expect(frameAt(rec, 3)?.generation).toBe(3)
  })

  it('replaces the tail when a generation is recorded again', () => {
    const rec = createRecording(countries, edges, strategies)
    for (let g = 0; g < 4; g++) record(rec, gen(g, ['tft', 'tft', 'tft']))
    record(rec, gen(0, ['always-d', 'always-d', 'always-d']))
    expect(rec.frames).toHaveLength(1)
    expect(frameAt(rec, 0)?.strategyOf.AAA).toBe('always-d')
  })

  it('finds frames when generations are not consecutive', () => {
    const rec = createRecording(countries, edges, strategies)
    for (const g of [0, 2, 5, 9]) record(rec, gen(g, ['tft', 'tft', 'tft']))
    expect(frameAt(rec, 5)?.generation).toBe(5)
    expect(frameAt(rec, 4)).toBeNull()
  })
})

describe('playhead', () => {
  it('steps back from live and returns to live at the end', () => {
    expect(moveScrub(null, -1, 0, 30)).toBe(29)
    expect(moveScrub(29, 1, 0, 30)).toBeNull()
    expect(moveScrub(5, -10, 0, 30)).toBe(0)
    expect(moveScrub(null, 1, 0, 30)).toBeNull()
  })

  it('clamps and rounds a dragged position', () => {
    expect(clampScrub(4.6, 0, 30)).toBe(5)
    expect(clampScrub(-3, 2, 30)).toBe(2)
    expect(clampScrub(31, 0, 30)).toBeNull()
    expect(clampScrub(0, 0, 0)).toBeNull()
  })
})
