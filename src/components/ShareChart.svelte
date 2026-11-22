<script lang="ts">
  import { strategyColor } from '../lib/colors'

  export interface SharePoint {
    generation: number
    shares: Record<string, number>
  }

  interface Props {
    history: SharePoint[]
    strategies: { id: string; name: string }[]
    /** Strategy whose area is emphasised, or null. */
    focus?: string | null
    /** Generation the map shows while replaying, or null while live. */
    scrub: number | null
    /** Generation under the pointer (not dragging), reported so the legend can read it. */
    onhover?: (gen: number | null) => void
    /** A drag or click on the plot asks for this generation (unclamped, may be fractional). */
    onscrub: (gen: number) => void
    /** Home / End on the focused playhead. */
    onjump: (where: 'first' | 'live') => void
  }

  let { history, strategies, focus = null, scrub, onhover, onscrub, onjump }: Props = $props()

  let width = $state(0)
  let height = $state(0)
  const m = { top: 20, right: 14, bottom: 20, left: 36 }
  /** The x axis spans at least this many generations, so an early run fills the plot from the left. */
  const MIN_SPAN = 25
  let hoverGen = $state<number | null>(null)
  let dragging = $state(false)

  const innerW = $derived(Math.max(1, width - m.left - m.right))
  const innerH = $derived(Math.max(1, height - m.top - m.bottom))
  const g0 = $derived(history.length ? history[0].generation : 0)
  const gLast = $derived(history.length ? history[history.length - 1].generation : 0)
  const g1 = $derived(Math.max(gLast, g0 + MIN_SPAN))
  const x = (g: number) => m.left + ((g - g0) / (g1 - g0)) * innerW
  const y = (v: number) => m.top + (1 - v) * innerH
  /** Width of the single column drawn before the first generation has been played. */
  const startW = 8
  const playGen = $derived(scrub ?? gLast)

  /** One closed area path per strategy, stacked in the order of `strategies`. */
  const areas = $derived.by(() => {
    if (history.length === 0 || width === 0 || height === 0) return []
    const n = history.length
    const lower = new Float64Array(n)
    const out: { id: string; d: string }[] = []
    for (const s of strategies) {
      const upper = new Float64Array(n)
      let any = false
      for (let i = 0; i < n; i++) {
        const v = history[i].shares[s.id] ?? 0
        if (v > 0) any = true
        upper[i] = lower[i] + v
      }
      if (any) {
        const xs = n === 1 ? [m.left, m.left + startW] : Array.from(history, (h) => x(h.generation))
        const up = n === 1 ? [upper[0], upper[0]] : Array.from(upper)
        const lo = n === 1 ? [lower[0], lower[0]] : Array.from(lower)
        let d = `M${xs[0].toFixed(1)},${y(up[0]).toFixed(1)}`
        for (let i = 1; i < xs.length; i++) d += `L${xs[i].toFixed(1)},${y(up[i]).toFixed(1)}`
        for (let i = xs.length - 1; i >= 0; i--) d += `L${xs[i].toFixed(1)},${y(lo[i]).toFixed(1)}`
        out.push({ id: s.id, d: d + 'Z' })
      }
      lower.set(upper)
    }
    return out
  })

  const ticks = $derived.by(() => {
    const span = g1 - g0
    const target = Math.max(4, Math.floor(innerW / 70))
    const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find((s) => span / s <= target) ?? 1000
    const out: number[] = []
    for (let g = Math.ceil(g0 / step) * step; g <= g1; g += step) out.push(g)
    return out
  })

  function genAt(clientX: number, el: Element): number {
    const box = el.getBoundingClientRect()
    return g0 + ((clientX - box.left - m.left) / innerW) * (g1 - g0)
  }

  function onDown(e: PointerEvent) {
    if (history.length < 2 || e.button !== 0) return
    const el = e.currentTarget as Element
    ;(el as HTMLElement).setPointerCapture?.(e.pointerId)
    // A mouse scrub should not leave the keyboard focus ring on the strip.
    e.preventDefault()
    dragging = true
    hoverGen = null
    onhover?.(null)
    onscrub(genAt(e.clientX, el))
  }
  function onMove(e: PointerEvent) {
    if (history.length < 2) return
    const g = genAt(e.clientX, e.currentTarget as Element)
    if (dragging) onscrub(g)
    else {
      const r = Math.max(g0, Math.min(gLast, Math.round(g)))
      if (r !== hoverGen) {
        hoverGen = r
        onhover?.(r)
      }
    }
  }
  function onUp() {
    dragging = false
  }
  function onLeave() {
    if (dragging) return
    hoverGen = null
    onhover?.(null)
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === 'Home') onjump('first')
    else if (e.key === 'End') onjump('live')
    else if (e.key === 'PageUp') onscrub(playGen - 10)
    else if (e.key === 'PageDown') onscrub(playGen + 10)
    else return
    e.preventDefault()
  }

  const early = $derived(history.length < 2)
  const headLabel = $derived(scrub === null ? `${gLast}` : `${scrub}`)
</script>

<div class="chart" bind:clientWidth={width} bind:clientHeight={height}>
  {#if width > 0 && height > 0}
    <!-- The playhead is a slider: the arrows are handled by the page, Home/End/PageUp/PageDown here. -->
    <svg
      {width}
      {height}
      class:dragging
      class:scrubbable={!early}
      role="slider"
      tabindex={early ? -1 : 0}
      aria-label="Playhead: generation shown on the map"
      aria-valuemin={g0}
      aria-valuemax={gLast}
      aria-valuenow={playGen}
      aria-valuetext={scrub === null ? `Generation ${gLast}, live` : `Generation ${scrub} of ${gLast}, replay`}
      onpointerdown={onDown}
      onpointermove={onMove}
      onpointerup={onUp}
      onpointercancel={onUp}
      onpointerleave={onLeave}
      onkeydown={onKey}
    >
      {#each [0, 0.5, 1] as v}
        <line class="grid" x1={m.left} x2={m.left + innerW} y1={y(v)} y2={y(v)} />
        <text class="axis" x={m.left - 6} y={y(v) + 3.5} text-anchor="end">{v * 100}%</text>
      {/each}
      <g class:dimmed={focus !== null}>
        {#each areas as a (a.id)}
          <path d={a.d} fill={strategyColor(a.id)} class:on={focus === a.id} />
        {/each}
      </g>
      {#if scrub !== null && !early}
        <!-- Generations after the playhead have been played but are not on the map now. -->
        <rect class="future" x={x(scrub)} y={m.top} width={Math.max(0, x(gLast) - x(scrub))} height={innerH} />
      {/if}
      {#each ticks as t}
        <line class="tick" x1={x(t)} x2={x(t)} y1={m.top + innerH} y2={m.top + innerH + 3} />
        <text class="axis" x={x(t)} y={height - 5} text-anchor="middle">{t}</text>
      {/each}
      {#if hoverGen !== null && hoverGen !== playGen}
        <line class="hover" x1={x(hoverGen)} x2={x(hoverGen)} y1={m.top} y2={m.top + innerH} />
      {/if}
      {#if !early}
        {@const px = x(playGen)}
        {@const tabW = 10 + headLabel.length * 7}
        {@const tabX = Math.max(m.left - 4, Math.min(width - tabW - 2, px - tabW / 2))}
        <g class="head" class:replay={scrub !== null}>
          <line x1={px} x2={px} y1={m.top - 2} y2={m.top + innerH} />
          <rect x={tabX} y={1} width={tabW} height={15} rx={2} />
          <path d="M{px - 4},{16} L{px + 4},{16} L{px},{20} Z" />
          <text x={tabX + tabW / 2} y={12.5} text-anchor="middle">{headLabel}</text>
        </g>
      {/if}
    </svg>
    {#if early}
      <p class="empty" style:left="{m.left + startW + 12}px" style:top="{m.top}px" style:height="{innerH}px">
        Generation 0: the random starting mix.<br />Press Play to record a run, then drag along this strip to replay it on the map.
      </p>
    {/if}
  {/if}
</div>

<style>
  .chart {
    position: relative;
    width: 100%;
    height: 100%;
    min-height: 110px;
    font-family: var(--font-ui);
  }
  svg {
    display: block;
    overflow: visible;
    touch-action: none;
    user-select: none;
  }
  svg.scrubbable {
    cursor: ew-resize;
  }
  svg:focus-visible {
    outline: 2px solid var(--pencil);
    outline-offset: 3px;
  }
  .grid {
    stroke: var(--rule);
    stroke-dasharray: 2 3;
  }
  .tick {
    stroke: var(--rule);
  }
  .axis {
    font-size: 11px;
    fill: var(--ink-3);
    font-variant-numeric: tabular-nums;
  }
  path {
    stroke: var(--board);
    stroke-width: 1;
    stroke-linejoin: round;
    transition: opacity 0.12s;
  }
  .dimmed path:not(.on) {
    opacity: 0.25;
  }
  .future {
    fill: var(--table);
    fill-opacity: 0.62;
    pointer-events: none;
  }
  .empty {
    position: absolute;
    right: 0;
    margin: 0;
    display: flex;
    align-items: center;
    font-size: var(--fs-small);
    line-height: 1.45;
    color: var(--ink-2);
    pointer-events: none;
  }
  .hover {
    stroke: var(--paper);
    stroke-opacity: 0.6;
    stroke-dasharray: 2 2;
    pointer-events: none;
  }
  .head {
    pointer-events: none;
  }
  .head line {
    stroke: var(--paper);
    stroke-width: 1.5;
  }
  .head rect,
  .head path {
    fill: var(--paper);
    stroke: none;
  }
  .head text {
    font-size: 11px;
    font-weight: 600;
    fill: var(--table);
    font-variant-numeric: tabular-nums;
  }
  /* While replaying the playhead is the operator's own mark: yellow pencil. */
  .head.replay line {
    stroke: var(--pencil);
    stroke-width: 2;
  }
  .head.replay rect,
  .head.replay path {
    fill: var(--pencil);
  }
  .head.replay text {
    fill: var(--pencil-ink);
  }
</style>
