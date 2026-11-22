/** Seeded, deterministic PRNG (mulberry32). No Math.random. */

export interface Rng {
  /** Uniform float in [0, 1). */
  next(): number
  /** Uniform integer in 0..n-1. */
  int(n: number): number
  pick<T>(a: readonly T[]): T
  /** Independent deterministic stream derived from this stream's seed and a label. */
  fork(label: string): Rng
}

/** FNV-1a hash of a string to an unsigned 32-bit integer. */
function hashString(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** Avalanche mix of two 32-bit values. */
function mix(a: number, b: number): number {
  let h = (a ^ Math.imul(b, 0x9e3779b1)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}

function toSeed32(seed: number | string): number {
  if (typeof seed === 'string') return hashString(seed)
  return Number.isFinite(seed) ? Math.trunc(seed) >>> 0 : 0
}

function make(seed32: number): Rng {
  let a = seed32 >>> 0
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    next,
    int(n: number): number {
      return Math.floor(next() * n)
    },
    pick<T>(arr: readonly T[]): T {
      return arr[Math.floor(next() * arr.length)]
    },
    // Depends only on the original seed and the label, not on how many
    // numbers this stream has produced.
    fork(label: string): Rng {
      return make(mix(seed32, hashString(label)))
    },
  }
}

export function createRng(seed: number | string): Rng {
  return make(toSeed32(seed))
}
