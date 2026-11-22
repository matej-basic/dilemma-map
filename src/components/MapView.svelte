<script lang="ts">
  import { geoEqualEarth, geoGraticule, geoGraticule10, geoPath } from 'd3-geo'
  import { edgeKey, type Weights } from '../engine'
  import type { Shape } from '../lib/data'
  import { NEUTRAL_FILL, SEA_FILL, coopColor } from '../lib/colors'
  import { zoom as d3zoom, zoomIdentity, type D3ZoomEvent, type ZoomBehavior, type ZoomTransform } from 'd3-zoom'
  import { select } from 'd3-selection'
  import { untrack } from 'svelte'

  export type ArcMode = 'all' | 'focus' | 'off'

  interface Props {
    shapes: Shape[]
    centroids: Map<string, [number, number]>
    /** shape id -> fill colour; ids missing here are drawn neutral. */
    fills: Record<string, string>
    edges: [string, string][]
    weights: Weights
    edgeCoop: Record<string, number>
    arcMode: ArcMode
    hoverId: string | null
    selectedId: string | null
    /** Bloc members to highlight, or null. */
    highlight: Set<string> | null
    /** Countries with a fixed starting strategy; they get a dashed outline. */
    assigned: Set<string>
    /** CSS cursor while the paint tool is on, or null when it is off. A click then paints instead of selecting. */
    paintCursor: string | null
    describe: (id: string) => { title: string; lines: string[] }
    onhover: (id: string | null) => void
    onselect: (id: string | null) => void
    onpaint: (id: string) => void
  }

  let {
    shapes,
    centroids,
    fills,
    edges,
    weights,
    edgeCoop,
    arcMode,
    hoverId,
    selectedId,
    highlight,
    assigned,
    paintCursor,
    describe,
    onhover,
    onselect,
    onpaint,
  }: Props = $props()

  let width = $state(0)
  let canvas: HTMLCanvasElement | undefined = $state()
  let dpr = $state(typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1)
  let tip = $state<{ x: number; y: number } | null>(null)

  /** Southern edge of the frame: no modelled land lies below this latitude (there is no Antarctica). */
  const SOUTH = -60
  const SPHERE = { type: 'Sphere' } as const
  const projection = $derived(geoEqualEarth().fitWidth(Math.max(1, width), SPHERE))
  const pathGen = $derived(geoPath(projection))
  const height = $derived(width > 0 ? Math.ceil(projection([0, SOUTH])?.[1] ?? width / 2) + 1 : 0)
  const spherePath = $derived(width > 0 ? (pathGen(SPHERE) ?? '') : '')
  const graticulePath = $derived(width > 0 ? (pathGen(geoGraticule10()) ?? '') : '')
  /** Every third grid line is drawn stronger, like the major lines on plotting paper. */
  const majorPath = $derived(width > 0 ? (pathGen(geoGraticule().step([30, 30]).extentMinor([[-180, -80], [180, 80.01]])()) ?? '') : '')
  /** Path strings are rebuilt only when the size changes, never per generation. */
  const paths = $derived.by(() => {
    const out: Record<string, string> = {}
    for (const s of shapes) out[s.properties.id] = pathGen(s) ?? ''
    return out
  })
  const focusId = $derived(hoverId ?? selectedId)

  $effect(() => {
    const onChange = () => (dpr = window.devicePixelRatio || 1)
    const mq = window.matchMedia(`(resolution: ${dpr}dppx)`)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  })

  // ---- Zoom and pan (d3-zoom). The transform only moves one <g> and the canvas; paths are never rebuilt. ----
  const MAX_K = 12
  let svgEl: SVGSVGElement | undefined = $state()
  let zt = $state.raw<ZoomTransform>(zoomIdentity)
  let dragging = $state(false)
  let behavior: ZoomBehavior<SVGSVGElement, unknown> | null = $state.raw(null)
  let sizedFor = 0

  $effect(() => {
    if (!svgEl) return
    const sel = select(svgEl)
    const b = d3zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, MAX_K])
      // A press that moves more than a few pixels is a pan, and d3-zoom then swallows the click.
      .clickDistance(4)
      .on('start', (e: D3ZoomEvent<SVGSVGElement, unknown>) => {
        if (e.sourceEvent?.type === 'mousedown') dragging = true
      })
      .on('zoom', (e: D3ZoomEvent<SVGSVGElement, unknown>) => (zt = e.transform))
      .on('end', () => (dragging = false))
    sel.call(b)
    behavior = b
    return () => {
      sel.on('.zoom', null)
      behavior = null
    }
  })

  // Extents follow the size; on a resize the view keeps its centre and scale.
  $effect(() => {
    if (!behavior || !svgEl || width === 0) return
    behavior.extent([
      [0, 0],
      [width, height],
    ])
    behavior.translateExtent([
      [0, 0],
      [width, height],
    ])
    const prev = sizedFor
    sizedFor = width
    if (prev > 0 && prev !== width) {
      const t = untrack(() => zt)
      const r = width / prev
      behavior.transform(select(svgEl), zoomIdentity.translate(t.x * r, t.y * r).scale(t.k))
    }
  })

  // ---- Grid references: real longitudes along the bottom edge, latitudes inside the left edge. ----
  // They stay on the frame while the map zooms, and label every 10 degree line once zoomed in.
  // The bottom-right corner is left to the zoom buttons.
  const fmtLon = (l: number) => (l === 0 ? '0°' : `${Math.abs(l)}°${l < 0 ? 'W' : 'E'}`)
  const fmtLat = (l: number) => (l === 0 ? '0°' : `${Math.abs(l)}°${l < 0 ? 'S' : 'N'}`)
  const tickStep = $derived(zt.k >= 3 ? 10 : 30)
  const lonTicks = $derived.by(() => {
    if (width === 0) return []
    // Latitude under the visible bottom edge (Equal Earth parallels are straight lines).
    const yMap = (height - zt.y) / zt.k
    const lat = Math.max(SOUTH, projection.invert?.([width / 2, yMap])?.[1] ?? SOUTH)
    const out: { l: number; x: number; label: string }[] = []
    for (let l = -180 + tickStep; l < 180; l += tickStep) {
      const x = zt.x + zt.k * (projection([l, lat])?.[0] ?? 0)
      if (x > 16 && x < width - 50) out.push({ l, x, label: fmtLon(l) })
    }
    return out
  })
  const latTicks = $derived.by(() => {
    if (width === 0) return []
    const out: { l: number; x: number; y: number; label: string }[] = []
    for (let l = 90 - tickStep; l > SOUTH; l -= tickStep) {
      const p = projection([-180, l]) ?? [0, 0]
      const y = zt.y + zt.k * p[1]
      if (y < 14 || y > height - 18) continue
      out.push({ l, x: Math.max(0, zt.x + zt.k * p[0]), y, label: fmtLat(l) })
    }
    return out
  })

  function zoomBy(f: number) {
    if (behavior && svgEl) behavior.scaleBy(select(svgEl), f)
  }
  function resetView() {
    if (behavior && svgEl) behavior.transform(select(svgEl), zoomIdentity)
  }

  // ---- Arcs on the canvas ----
  /** Projected great-circle arcs, rebuilt only when the size or the network changes. */
  const arcPaths = $derived.by(() => {
    const out = new Map<string, Path2D>()
    if (width === 0 || typeof Path2D === 'undefined') return out
    for (const [x, y] of edges) {
      const a = centroids.get(x)
      const b = centroids.get(y)
      if (!a || !b || (a[0] === b[0] && a[1] === b[1])) continue
      const p = new Path2D()
      // Arcs are great circles: they bow toward the pole as real routes do, and a route across the
      // Pacific leaves one edge of the map and re-enters at the other instead of crossing the whole map.
      geoPath(projection, p as unknown as CanvasRenderingContext2D)({ type: 'LineString', coordinates: [a, b] })
      out.set(edgeKey(x, y), p)
    }
    return out
  })
  const spherePath2D = $derived(typeof Path2D === 'undefined' ? null : new Path2D(spherePath))

  type ArcItem = { path: Path2D; w: number; coop: number; focus: boolean }
  const arcItems = $derived.by(() => {
    const items: ArcItem[] = []
    if (arcMode === 'off' || (arcMode === 'focus' && !focusId)) return items
    for (const [x, y] of edges) {
      const focus = focusId !== null && (x === focusId || y === focusId)
      if (arcMode === 'focus' && !focus) continue
      const key = edgeKey(x, y)
      const path = arcPaths.get(key)
      if (!path) continue
      const w = ((weights[x]?.[y] ?? 0) + (weights[y]?.[x] ?? 0)) / 2
      items.push({ path, w, coop: edgeCoop[key] ?? NaN, focus })
    }
    // Light, thin arcs first so the strong ones sit on top.
    items.sort((p, q) => Number(p.focus) - Number(q.focus) || p.w - q.w)
    return items
  })

  let frame = 0
  // Any input of the drawing schedules one redraw on the next animation frame.
  $effect(() => {
    void [arcItems, zt, width, height, dpr, spherePath2D, focusId, arcMode]
    if (!frame) frame = requestAnimationFrame(draw)
  })
  $effect(() => () => {
    if (frame) cancelAnimationFrame(frame)
    frame = 0
  })

  function draw() {
    frame = 0
    if (!canvas || width === 0) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const cw = Math.round(width * dpr)
    const ch = Math.round(height * dpr)
    if (canvas.width !== cw) canvas.width = cw
    if (canvas.height !== ch) canvas.height = ch
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)
    if (arcItems.length === 0 || !spherePath2D) return

    const k = zt.k
    const dim = arcMode === 'all' && focusId !== null
    const scale = Math.max(0.6, width / 1000)
    ctx.save()
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * zt.x, dpr * zt.y)
    ctx.clip(spherePath2D)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (const it of arcItems) {
      const t = Math.min(1, Math.sqrt(it.w / 0.4))
      // Many faint arcs add up to a haze, so the background layer stays very light.
      let alpha = (Number.isNaN(it.coop) ? 0.02 : 0.03) + 0.4 * t ** 1.6
      if (dim && !it.focus) alpha *= 0.3
      if (it.focus) alpha = Math.max(0.55 + 0.45 * t, 0.7)
      // Widths are divided by the zoom scale so arcs keep their on-screen width.
      const lw = ((0.35 + 1.8 * t) * scale) / k
      if (it.focus) {
        // A table-coloured casing lifts the focused arcs off the country fills.
        ctx.strokeStyle = 'rgba(13,31,33,0.9)'
        ctx.lineWidth = lw * 1.4 + 2 / k
        ctx.stroke(it.path)
      }
      ctx.strokeStyle = Number.isNaN(it.coop) ? `rgba(232,225,201,${(alpha * 0.45).toFixed(3)})` : coopColor(it.coop, alpha)
      ctx.lineWidth = it.focus ? lw * 1.4 : lw
      ctx.stroke(it.path)
    }
    ctx.restore()
  }

  function idFrom(e: Event): string | null {
    const el = e.target as Element | null
    return el?.getAttribute?.('data-id') ?? null
  }

  function onMove(e: PointerEvent) {
    if (dragging) {
      tip = null
      return
    }
    const id = idFrom(e)
    if (id !== hoverId) onhover(id)
    if (id) {
      const box = (e.currentTarget as Element).getBoundingClientRect()
      tip = { x: e.clientX - box.left, y: e.clientY - box.top }
    } else tip = null
  }

  function onLeave() {
    tip = null
    onhover(null)
  }

  function onClick(e: MouseEvent) {
    const id = idFrom(e)
    if (paintCursor !== null) {
      if (id) onpaint(id)
    } else onselect(id)
  }

  const tipInfo = $derived(hoverId ? describe(hoverId) : null)
</script>

<div class="map" class:painting={paintCursor !== null} class:dragging bind:clientWidth={width} style:height="{height}px" style:--paint-cursor={paintCursor}>
  {#if width > 0}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <svg bind:this={svgEl} {width} {height} viewBox="0 0 {width} {height}" onpointermove={onMove} onpointerleave={onLeave} onclick={onClick}>
      <g class="viewport" transform="translate({zt.x},{zt.y}) scale({zt.k})">
        <path class="sphere" d={spherePath} fill={SEA_FILL} />
        <path class="graticule" d={graticulePath} />
        <path class="graticule major" d={majorPath} />
        <g class="countries" class:highlighting={highlight !== null}>
          {#each shapes as s (s.properties.id)}
            {@const id = s.properties.id}
            <path
              d={paths[id]}
              data-id={id}
              fill={s.properties.inModel ? (fills[id] ?? NEUTRAL_FILL) : NEUTRAL_FILL}
              class:out={!s.properties.inModel}
              class:member={highlight?.has(id)}
            />
          {/each}
        </g>
        {#if assigned.size}
          <g class="outline assigned">
            {#each shapes as s (s.properties.id)}
              {#if assigned.has(s.properties.id)}<path class="under" d={paths[s.properties.id]} /><path d={paths[s.properties.id]} />{/if}
            {/each}
          </g>
        {/if}
        {#if highlight}
          <g class="outline bloc">
            {#each shapes as s (s.properties.id)}
              {#if highlight.has(s.properties.id)}<path d={paths[s.properties.id]} />{/if}
            {/each}
          </g>
        {/if}
        {#if selectedId && paths[selectedId]}
          <path class="outline casing" d={paths[selectedId]} />
          <path class="outline selected" d={paths[selectedId]} />
        {/if}
        {#if hoverId && hoverId !== selectedId && paths[hoverId]}
          <path class="outline hovered" d={paths[hoverId]} />
        {/if}
        <path class="sphere-edge" d={spherePath} />
      </g>
      <g class="ticks" aria-hidden="true">
        {#each lonTicks as t (t.l)}<text x={t.x} y={height - 5} text-anchor="middle">{t.label}</text>{/each}
        {#each latTicks as t (t.l)}<text x={t.x + 6} y={t.y - 3}>{t.label}</text>{/each}
      </g>
    </svg>
    <canvas bind:this={canvas} style:width="{width}px" style:height="{height}px"></canvas>
    <div class="zoom" role="group" aria-label="Map zoom">
      <button type="button" onclick={() => zoomBy(2)} disabled={zt.k >= MAX_K - 1e-6} aria-label="Zoom in" title="Zoom in (or scroll, or double-click the map)">+</button>
      <button type="button" onclick={() => zoomBy(0.5)} disabled={zt.k <= 1 + 1e-6} aria-label="Zoom out" title="Zoom out">&minus;</button>
      <button type="button" class="reset" onclick={resetView} disabled={zt.k === 1 && zt.x === 0 && zt.y === 0} aria-label="Reset the map view" title="Reset the map view">
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M1 4V1h3M8 1h3v3M11 8v3H8M4 11H1V8" /></svg>
      </button>
    </div>
  {/if}
  {#if tip && tipInfo}
    <div class="tooltip" style:left="{Math.min(tip.x + 14, width - 200)}px" style:top="{tip.y + 14}px">
      <strong>{tipInfo.title}</strong>
      {#each tipInfo.lines as line}<div>{line}</div>{/each}
    </div>
  {/if}
</div>

<style>
  .map {
    position: relative;
    width: 100%;
  }
  .map > svg,
  canvas {
    position: absolute;
    inset: 0;
    display: block;
  }
  canvas {
    pointer-events: none;
  }
  .map > svg {
    cursor: grab;
    touch-action: none;
  }
  .dragging > svg,
  .dragging .countries path {
    cursor: grabbing;
  }
  .countries path {
    cursor: pointer;
  }
  .painting .countries path:not(.out) {
    cursor: var(--paint-cursor);
  }
  /* Strokes keep their on-screen width at every zoom level. */
  .viewport path {
    vector-effect: non-scaling-stroke;
  }
  .sphere {
    pointer-events: none;
  }
  .graticule {
    fill: none;
    stroke: var(--plot-grid);
    stroke-opacity: 0.55;
    stroke-width: 0.5;
    pointer-events: none;
  }
  .graticule.major {
    stroke-opacity: 1;
    stroke-width: 0.8;
  }
  .ticks text {
    font-family: var(--font-ui);
    font-size: 10.5px;
    fill: var(--paper-3);
    pointer-events: none;
    font-variant-numeric: tabular-nums;
  }
  .sphere-edge {
    fill: none;
    stroke: #4b7472;
    stroke-width: 1;
    pointer-events: none;
  }
  .countries path {
    stroke: #0d1f21;
    stroke-width: 0.5;
    stroke-linejoin: round;
    transition: opacity 0.15s;
  }
  .countries path.out {
    cursor: default;
  }
  /* Fixed starts are the operator's own marks: yellow pencil dashes on a dark casing. */
  .outline.assigned path.under {
    stroke: #0b1c1e;
    stroke-width: 2.6;
    stroke-dasharray: none;
    stroke-opacity: 0.85;
  }
  .outline.assigned path {
    stroke: var(--pencil);
    stroke-width: 1.3;
    stroke-dasharray: 3 2.5;
  }
  .countries.highlighting path:not(.member) {
    opacity: 0.22;
  }
  .outline {
    fill: none;
    pointer-events: none;
    stroke-linejoin: round;
  }
  .outline.bloc path {
    stroke: var(--paper);
    stroke-width: 0.9;
  }
  path.outline.casing {
    stroke: #0b1c1e;
    stroke-width: 4.4;
  }
  path.outline.selected {
    stroke: var(--pencil);
    stroke-width: 2.4;
  }
  path.outline.hovered {
    stroke: var(--paper);
    stroke-width: 1.4;
  }
  .zoom {
    position: absolute;
    right: 8px;
    bottom: 8px;
    display: flex;
    flex-direction: column;
    z-index: 1;
  }
  .zoom button {
    width: 28px;
    height: 28px;
    padding: 0;
    display: grid;
    place-items: center;
    font-size: 17px;
    line-height: 1;
    border-radius: 0;
  }
  .zoom button + button {
    margin-top: -1px;
  }
  .zoom button:first-child {
    border-radius: 2px 2px 0 0;
  }
  .zoom button:last-child {
    border-radius: 0 0 2px 2px;
  }
  .zoom button:disabled {
    background: var(--board);
    color: var(--paper-3);
    opacity: 0.7;
  }
  .zoom .reset path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
  }
  .tooltip {
    position: absolute;
    pointer-events: none;
    background: #0d1f21;
    color: var(--paper);
    border: 1px solid var(--rule);
    border-left: 3px solid var(--pencil);
    border-radius: 2px;
    padding: 6px 10px 7px;
    font-family: var(--font-ui);
    font-size: var(--fs-small);
    line-height: 1.35;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
    max-width: 210px;
    z-index: 2;
  }
  .tooltip strong {
    display: block;
    font-size: var(--fs-ui);
    font-weight: 600;
    margin-bottom: 1px;
  }
  .tooltip div {
    color: var(--paper-2);
  }
</style>
