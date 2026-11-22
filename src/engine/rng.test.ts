import { describe, expect, it } from 'vitest'
import { createRng } from './rng'

const take = (r: ReturnType<typeof createRng>, n: number) => Array.from({ length: n }, () => r.next())

describe('createRng', () => {
  it('is deterministic for the same seed', () => {
    expect(take(createRng(42), 20)).toEqual(take(createRng(42), 20))
    expect(take(createRng('abc'), 20)).toEqual(take(createRng('abc'), 20))
  })

  it('differs across seeds', () => {
    expect(take(createRng(1), 10)).not.toEqual(take(createRng(2), 10))
    expect(take(createRng('a'), 10)).not.toEqual(take(createRng('b'), 10))
  })

  it('returns floats in [0, 1)', () => {
    const r = createRng(7)
    for (let i = 0; i < 1000; i++) {
      const x = r.next()
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThan(1)
    }
  })

  it('int stays in 0..n-1 and hits every value', () => {
    const r = createRng(3)
    const seen = new Set<number>()
    for (let i = 0; i < 500; i++) {
      const v = r.int(6)
      expect(Number.isInteger(v)).toBe(true)
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThanOrEqual(5)
      seen.add(v)
    }
    expect(seen.size).toBe(6)
  })

  it('pick returns members of the array', () => {
    const r = createRng(5)
    const arr = ['x', 'y', 'z']
    for (let i = 0; i < 50; i++) expect(arr).toContain(r.pick(arr))
  })

  it('is roughly uniform', () => {
    const r = createRng('uniform')
    const buckets = new Array(10).fill(0)
    const n = 20000
    for (let i = 0; i < n; i++) buckets[Math.floor(r.next() * 10)]++
    for (const b of buckets) expect(Math.abs(b - n / 10)).toBeLessThan(n / 10 * 0.1)
  })
})

describe('fork', () => {
  it('is deterministic for the same parent seed and label', () => {
    expect(take(createRng(9).fork('edge:A-B'), 10)).toEqual(take(createRng(9).fork('edge:A-B'), 10))
  })

  it('does not depend on how much the parent has been consumed', () => {
    const fresh = createRng(9)
    const used = createRng(9)
    take(used, 100)
    expect(take(used.fork('x'), 10)).toEqual(take(fresh.fork('x'), 10))
  })

  it('differs by label and by parent seed', () => {
    const r = createRng(9)
    expect(take(r.fork('a'), 10)).not.toEqual(take(r.fork('b'), 10))
    expect(take(createRng(1).fork('a'), 10)).not.toEqual(take(createRng(2).fork('a'), 10))
  })

  it('does not disturb the parent stream', () => {
    const a = createRng(11)
    const b = createRng(11)
    a.fork('side').next()
    expect(take(a, 10)).toEqual(take(b, 10))
  })

  it('child stream is independent of the parent stream', () => {
    const parent = createRng(11)
    const child = parent.fork('c')
    expect(take(child, 10)).not.toEqual(take(parent, 10))
  })
})
