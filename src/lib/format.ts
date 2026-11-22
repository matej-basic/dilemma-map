export function formatGdp(gdp: number | null | undefined): string {
  if (gdp == null) return 'no data'
  if (gdp >= 1e12) return `$${(gdp / 1e12).toFixed(2)} trillion`
  if (gdp >= 1e9) return `$${(gdp / 1e9).toFixed(1)} billion`
  return `$${(gdp / 1e6).toFixed(0)} million`
}

export const pct = (x: number | undefined, digits = 0): string => (x == null || !Number.isFinite(x) ? '–' : `${(x * 100).toFixed(digits)}%`)
export const num = (x: number | undefined, digits = 2): string => (x == null || !Number.isFinite(x) ? '–' : x.toFixed(digits))

export function randomSeed(): string {
  return Math.random().toString(36).slice(2, 8)
}
