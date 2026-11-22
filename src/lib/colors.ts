/** Colours shared by the map, legend, chart and bloc table. */

/**
 * Categorical palette for the nine strategies, drawn as grease-pencil marks on a dark map.
 * Picked by search in OKLCH and checked with the dataviz palette validator against the sea
 * (#173538) on all pairs: worst protan/deutan distance 9.9, worst normal-vision distance 16.9
 * (OKLab x100), every colour >= 3:1 against the sea, chroma >= 0.10. Four colours sit above the
 * validator's dark lightness band (L 0.73-0.80); nine separable colours do not fit inside it.
 */
export const STRATEGY_COLORS: Record<string, string> = {
  'always-c': '#1db317',
  'always-d': '#d83787',
  random: '#7b7d2e',
  tft: '#3990c1',
  gtft: '#4ad4da',
  tf2t: '#b399fc',
  grudger: '#805cfe',
  pavlov: '#e08e89',
  'tft-apology': '#b7ca56',
}

/** Short names for tight table columns. */
export const STRATEGY_SHORT: Record<string, string> = {
  'always-c': 'Always C',
  'always-d': 'Always D',
  random: 'Random',
  tft: 'TFT',
  gtft: 'Generous TFT',
  tf2t: 'TF2T',
  grudger: 'Grudger',
  pavlov: 'Pavlov',
  'tft-apology': 'TFT + apology',
}

export const FALLBACK_COLOR = '#8fa39c'
/** Shapes that are on the map but not in the model. */
export const NEUTRAL_FILL = '#44524e'
/** Countries in the model that have no score yet (score colouring at generation 0). */
export const PENDING_FILL = '#2a4547'
/** Map water: the Equal Earth sphere under the countries. */
export const SEA_FILL = '#173538'

export function strategyColor(id: string | undefined): string {
  return (id && STRATEGY_COLORS[id]) || FALLBACK_COLOR
}

type RGB = [number, number, number]

function hex(h: string): RGB {
  const n = parseInt(h.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function interpolator(stops: string[]): (t: number) => RGB {
  const rgb = stops.map(hex)
  return (t) => {
    const x = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0)) * (rgb.length - 1)
    const i = Math.min(rgb.length - 2, Math.floor(x))
    const f = x - i
    const a = rgb[i]
    const b = rgb[i + 1]
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
  }
}

const css = ([r, g, b]: RGB, alpha = 1) =>
  alpha >= 1 ? `rgb(${r | 0},${g | 0},${b | 0})` : `rgba(${r | 0},${g | 0},${b | 0},${alpha.toFixed(3)})`

/** Single-hue amber, dark (mutual defection, P) to light (mutual cooperation, R): brighter is better on a dark map. */
export const SCORE_STOPS = ['#3b3420', '#5e4c1f', '#8a6a1f', '#b98d25', '#e0b43a', '#f7dc7e']
const scoreInterp = interpolator(SCORE_STOPS)
export const scoreColor = (t: number): string => css(scoreInterp(t))

/** Defection (0) to cooperation (1): red pencil to blue through a grey-teal midpoint, symmetric in lightness. */
export const COOP_STOPS = ['#ff5a3c', '#d97a63', '#8a9a96', '#5fa6d6', '#6cc6ff']
const coopInterp = interpolator(COOP_STOPS)
export const coopColor = (t: number, alpha = 1): string => css(coopInterp(t), alpha)

export const gradientCss = (stops: string[]): string => `linear-gradient(to right, ${stops.join(', ')})`
