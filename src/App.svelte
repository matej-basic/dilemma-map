<script lang="ts">
  import { onMount } from 'svelte'
  import { geoEqualEarth } from 'd3-geo'
  import { DEFAULT_CONFIG, STRATEGIES, edgeKey, type Config, type GenerationResult, type Graph, type Weights, type WorldCountry } from './engine'
  import type { MainToWorker, WorkerToMain } from './worker/protocol'
  import { loadData, type LoadedData } from './lib/data'
  import { cloneConfig, hashFor, parsePresetJson, readHash } from './lib/preset'
  import { COOP_STOPS, NEUTRAL_FILL, PENDING_FILL, SCORE_STOPS, STRATEGY_SHORT, gradientCss, scoreColor, strategyColor } from './lib/colors'
  import { num, pct } from './lib/format'
  import MapView, { type ArcMode } from './components/MapView.svelte'
  import ShareChart, { type SharePoint } from './components/ShareChart.svelte'
  import BlocTable from './components/BlocTable.svelte'
  import Controls from './components/Controls.svelte'
  import CountryPanel from './components/CountryPanel.svelte'
  import StrategyLegend from './components/StrategyLegend.svelte'
  import { clampScrub, createRecording, firstGeneration, frameAt, lastGeneration, moveScrub, record, type Recording } from './lib/replay'

  const strategies = STRATEGIES.map((s) => ({ id: s.id, name: s.name, description: s.description }))
  const MAX_HISTORY = 1000

  type Notice = { text: string; kind: 'info' | 'warn' | 'error' }

  // ---- Config, from the URL hash when present ----
  let notice = $state<Notice | null>(null)
  let noticeTimer: ReturnType<typeof setTimeout> | undefined
  function notify(text: string, kind: Notice['kind'] = 'info') {
    notice = { text, kind }
    clearTimeout(noticeTimer)
    if (kind !== 'error') noticeTimer = setTimeout(() => (notice = null), kind === 'warn' ? 8000 : 3500)
  }

  function configFromHash(): Config {
    const res = readHash(location.hash)
    if (res === null) return cloneConfig(DEFAULT_CONFIG)
    if (res.ok) return res.config
    notify(`The link's preset could not be read, so the default settings are used. ${res.error}`, 'warn')
    return cloneConfig(DEFAULT_CONFIG)
  }

  let config = $state<Config>(configFromHash())

  // ---- Data and simulation state ----
  let data = $state.raw<LoadedData | null>(null)
  let loadError = $state<string | null>(null)
  let graph = $state.raw<Graph | null>(null)
  let weights = $state.raw<Weights>({})
  let latest = $state.raw<GenerationResult | null>(null)
  let history = $state.raw<SharePoint[]>([])

  let playing = $state(false)
  let speed = $state(5)
  let colorMode = $state<'strategy' | 'score'>('strategy')
  let arcMode = $state<ArcMode>('all')
  let hoverId = $state<string | null>(null)
  let selectedId = $state<string | null>(null)
  let hoverBloc = $state<string | null>(null)
  let legendHover = $state<string | null>(null)

  // ---- Layout ----
  let drawerOpen = $state(false)
  type DrawerTab = 'settings' | 'blocs' | 'share'
  const DRAWER_TABS: { id: DrawerTab; label: string }[] = [
    { id: 'settings', label: 'Settings' },
    { id: 'blocs', label: 'Blocs' },
    { id: 'share', label: 'Share' },
  ]
  let drawerTab = $state<DrawerTab>('settings')
  function onTabKey(e: KeyboardEvent) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    // Arrows move between tabs here, not the playhead.
    e.preventDefault()
    e.stopPropagation()
    const i = DRAWER_TABS.findIndex((t) => t.id === drawerTab)
    const next = DRAWER_TABS[(i + (e.key === 'ArrowRight' ? 1 : DRAWER_TABS.length - 1)) % DRAWER_TABS.length]
    drawerTab = next.id
    document.getElementById(`tab-${next.id}`)?.focus()
  }
  let aboutOpen = $state(false)
  /** Wide and tall enough for the one-viewport desk; below that the page scrolls and side panels overlay. */
  let locked = $state(true)

  // ---- Replay: a compact recording of every generation played, and the playhead ----
  let recording = $state.raw<Recording | null>(null)
  /** Bumped after every change inside `recording`, whose frames are mutated in place. */
  let recVersion = $state(0)
  /** Generation shown on the map while replaying, or null while live. */
  let scrub = $state<number | null>(null)
  /** Generation under the pointer on the timeline, for the legend readout. */
  let chartHover = $state<number | null>(null)

  // ---- Paint tool ----
  type PaintMode = 'start' | 'now'
  let painting = $state(false)
  /** Strategy id to paint, or '' for the clear brush (drops the fixed starting strategy). */
  let brush = $state('tft')
  let lastStrategyBrush = 'tft'
  let paintMode = $state<PaintMode>('start')
  /**
   * "From now" switches sent to the worker, shown on the map until the generation they apply to
   * has been played. Not part of the config, so not in the URL; a restart drops them.
   */
  let pendingOverrides = $state.raw<Record<string, { sid: string; gen: number }>>({})

  // ---- Worker plumbing (plain variables, not reactive) ----
  let worker: Worker | null = null
  let epoch = 0
  let pending = false
  let lastRequest = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let sentKey = ''
  let configTimer: ReturnType<typeof setTimeout> | undefined

  function send(msg: MainToWorker) {
    worker?.postMessage(msg)
  }

  function requestStep(n: number) {
    if (!worker || pending || !latest) return
    pending = true
    lastRequest = performance.now()
    send({ type: 'step', epoch, n })
  }

  function scheduleNext() {
    clearTimeout(timer)
    if (!playing) return
    const wait = Math.max(0, 1000 / speed - (performance.now() - lastRequest))
    timer = setTimeout(() => {
      if (playing) requestStep(1)
    }, wait)
  }

  function onWorkerMessage(ev: MessageEvent<WorkerToMain>) {
    const msg = ev.data
    if (msg.epoch !== epoch) return // answer to a run that was reset since
    pending = false
    if (msg.type === 'ready') {
      pendingOverrides = {}
      graph = msg.graph
      weights = msg.weights
      latest = msg.initial
      history = [{ generation: 0, shares: msg.initial.shares }]
      recording = createRecording(msg.graph.nodes, msg.graph.edges.map(([a, b]) => edgeKey(a, b)), strategies.map((s) => s.id), MAX_HISTORY)
      record(recording, msg.initial)
      recVersion++
      scrub = null
      scheduleNext()
    } else if (msg.type === 'results') {
      if (msg.results.length === 0) return
      latest = msg.results[msg.results.length - 1]
      const gen = latest.generation
      if (Object.values(pendingOverrides).some((o) => o.gen <= gen)) {
        pendingOverrides = Object.fromEntries(Object.entries(pendingOverrides).filter(([, o]) => o.gen > gen))
      }
      const next = history.concat(msg.results.map((r) => ({ generation: r.generation, shares: r.shares })))
      history = next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next
      if (recording) {
        for (const r of msg.results) record(recording, r)
        recVersion++
        // A long run drops the oldest frames; a playhead on a dropped frame moves to the oldest kept one.
        const first = firstGeneration(recording)
        if (scrub !== null && first !== null && scrub < first) scrub = first
      }
      scheduleNext()
    } else {
      playing = false
      notify(`Simulation error: ${msg.message}`, 'error')
    }
  }

  function sendConfig() {
    const snapshot = $state.snapshot(config) as Config
    sentKey = JSON.stringify(snapshot)
    epoch++
    pending = false
    const hadRun = (latest?.generation ?? 0) > 0
    send({ type: 'setConfig', epoch, config: snapshot })
    if (hadRun) notify('Settings changed: the run restarted from generation 0.')
  }

  // Any config change: update the URL at once, restart the run after a short debounce (sliders fire often).
  $effect(() => {
    const key = JSON.stringify(config)
    const hash = hashFor(JSON.parse(key) as Config)
    if (location.hash !== hash) history_replace(hash)
    if (!worker || !data || key === sentKey) return
    clearTimeout(configTimer)
    configTimer = setTimeout(sendConfig, 150)
  })

  function history_replace(hash: string) {
    window.history.replaceState(null, '', hash || location.pathname + location.search)
  }

  function play() {
    // Play always continues the recording from its latest generation.
    scrub = null
    playing = true
    if (!pending) requestStep(1)
  }
  function pause() {
    playing = false
    clearTimeout(timer)
  }
  function stepOnce() {
    pause()
    // While replaying, a step forward moves the playhead; at the live end it plays a new generation.
    if (scrub !== null) scrub = moveScrubBy(1)
    else requestStep(1)
  }
  function stepBack() {
    pause()
    scrub = moveScrubBy(-1)
  }
  function moveScrubBy(delta: number): number | null {
    void recVersion
    const first = recording ? firstGeneration(recording) : null
    const last = recording ? lastGeneration(recording) : null
    if (first === null || last === null) return null
    return moveScrub(scrub, delta, first, last)
  }
  function scrubTo(gen: number) {
    const first = recording ? firstGeneration(recording) : null
    const last = recording ? lastGeneration(recording) : null
    if (first === null || last === null) return
    if (playing) pause()
    scrub = clampScrub(gen, first, last)
  }
  function goLive() {
    scrub = null
  }
  function resetRun() {
    if (!worker) return
    clearTimeout(timer)
    epoch++
    pending = false
    send({ type: 'reset', epoch })
  }

  onMount(() => {
    worker = new Worker(new URL('./worker/sim.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = onWorkerMessage
    worker.onerror = (e) => notify(`Worker failed: ${e.message || 'unknown error'}`, 'error')
    loadData()
      .then((d) => {
        data = d
        const snapshot = $state.snapshot(config) as Config
        sentKey = JSON.stringify(snapshot)
        epoch++
        send({ type: 'init', epoch, raw: d.raw, config: snapshot })
      })
      .catch((e: unknown) => (loadError = e instanceof Error ? e.message : String(e)))

    const onHash = () => {
      const res = readHash(location.hash)
      if (res === null) return
      if (res.ok) config = res.config
      else notify(`The link's preset could not be read. ${res.error}`, 'warn')
    }
    window.addEventListener('hashchange', onHash)
    return () => {
      window.removeEventListener('hashchange', onHash)
      clearTimeout(timer)
      clearTimeout(configTimer)
      worker?.terminate()
    }
  })

  function onKey(e: KeyboardEvent) {
    const t = e.target as HTMLElement | null
    const tag = t?.tagName
    if (e.key === 'Escape') {
      const type = tag === 'INPUT' ? (t as HTMLInputElement).type : ''
      if (tag === 'SELECT' || tag === 'TEXTAREA' || (tag === 'INPUT' && !['range', 'radio', 'checkbox'].includes(type))) return
      if (painting) stopPainting()
      else if (aboutOpen) aboutOpen = false
      else if (selectedId) selectedId = null
      else if (drawerOpen && !locked) drawerOpen = false
      else if (scrub !== null) goLive()
      else return
      e.preventDefault()
      return
    }
    if (tag === 'SELECT' || tag === 'TEXTAREA') return
    if (tag === 'INPUT' && (t as HTMLInputElement).type !== 'range') return
    if (e.key === ' ') {
      e.preventDefault()
      if (tag === 'BUTTON') t?.blur() // keep space from also clicking the focused button
      if (playing) pause()
      else play()
    } else if (e.key === 'ArrowRight' && tag !== 'INPUT') {
      e.preventDefault()
      stepOnce()
    } else if (e.key === 'ArrowLeft' && tag !== 'INPUT') {
      e.preventDefault()
      stepBack()
    }
  }

  // ---- Derived view data ----
  const countryById = $derived(new Map<string, WorldCountry>((data?.raw.countries.countries ?? []).map((c) => [c.id, c as WorldCountry])))
  const shapeName = $derived(new Map((data?.shapes ?? []).map((s) => [s.properties.id, s.properties.name])))
  const countryName = (id: string) => countryById.get(id)?.name ?? shapeName.get(id) ?? id
  const centroids = $derived(
    new Map<string, [number, number]>(
      (data?.raw.countries.countries ?? []).filter((c) => c.centroid).map((c) => [c.id, c.centroid as [number, number]]),
    ),
  )
  const blocs = $derived(data?.raw.blocs.blocs.map((b) => ({ id: b.id, name: b.name, members: b.members })) ?? [])
  /** The generation on the map: the scrubbed frame while replaying, else the latest. */
  const view = $derived.by(() => {
    void recVersion
    if (scrub === null || !recording) return latest
    return frameAt(recording, scrub) ?? latest
  })
  const replaying = $derived(scrub !== null && view !== latest)
  const lastGen = $derived(latest?.generation ?? 0)
  /** "From now" switches are drawn only on the live map. */
  const shownOverrides = $derived(replaying ? {} : pendingOverrides)

  const highlight = $derived.by(() => {
    if (hoverBloc) return new Set(blocs.find((b) => b.id === hoverBloc)?.members ?? [])
    // Hovering a strategy in the legend picks out its countries, so identity never rests on colour alone.
    if (legendHover && view) return new Set(Object.keys(view.strategyOf).filter((id) => view!.strategyOf[id] === legendHover))
    return null
  })
  const nameOfStrategy = (sid: string | undefined) => strategies.find((s) => s.id === sid)?.name ?? '–'

  const fills = $derived.by(() => {
    const out: Record<string, string> = {}
    if (!view) return out
    if (colorMode === 'strategy') {
      for (const [id, sid] of Object.entries(view.strategyOf)) out[id] = strategyColor(shownOverrides[id]?.sid ?? sid)
    } else if (view.generation > 0) {
      const { P, R } = config.payoffs
      for (const [id, s] of Object.entries(view.score)) out[id] = scoreColor((s - P) / (R - P))
    } else {
      for (const id of Object.keys(view.strategyOf)) out[id] = PENDING_FILL
    }
    return out
  })

  const worldCoop = $derived.by(() => {
    const vals = Object.values(view?.edgeCoop ?? {})
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : undefined
  })

  const leading = $derived.by(() => {
    if (!view) return null
    let best: string | null = null
    for (const [sid, v] of Object.entries(view.shares)) if (best === null || v > (view.shares[best] ?? 0)) best = sid
    return best === null ? null : { id: best, share: view.shares[best] ?? 0 }
  })

  function describe(id: string) {
    const title = countryName(id)
    if (!view || !(id in view.strategyOf)) return { title, lines: ['Not in the model (no trade data)'] }
    const lines = [`Strategy: ${nameOfStrategy(view.strategyOf[id])}`]
    if (replaying) lines.push(`Replay of generation ${view.generation}`)
    const ov = shownOverrides[id]
    if (ov) lines.push(`Switches to ${nameOfStrategy(ov.sid)} in generation ${ov.gen}`)
    lines.push(view.generation > 0 ? `Score: ${num(view.score[id] ?? 0)} per round` : 'Score: not played yet')
    const fixed = config.assignments[id]
    if (fixed) lines.push(`Starts as ${nameOfStrategy(fixed)} (fixed)`)
    if (painting) {
      if (paintMode === 'now') lines.push(`Click: switch to ${nameOfStrategy(brush)} from the next generation`)
      else lines.push(brush ? `Click: start as ${nameOfStrategy(brush)}` : 'Click: remove the fixed start')
    }
    return { title, lines }
  }

  function assign(id: string, sid: string) {
    if (sid) config.assignments[id] = sid
    else delete config.assignments[id]
  }

  const assigned = $derived(new Set(Object.keys(config.assignments)))

  function pickBrush(sid: string) {
    if (sid === '' && paintMode === 'now') return
    brush = sid
    if (sid) lastStrategyBrush = sid
    painting = true
  }
  function stopPainting() {
    painting = false
  }
  function onPaintMode() {
    // The clear brush only means something for the starting setup.
    if (paintMode === 'now' && brush === '') brush = lastStrategyBrush
  }

  function paint(id: string) {
    if (!latest || !(id in latest.strategyOf)) return // not in the model
    if (paintMode === 'start') {
      if ((config.assignments[id] ?? '') !== brush) assign(id, brush)
      return
    }
    if (!brush || !worker) return
    // A switch "from now" applies to the live run, so painting one ends a replay.
    scrub = null
    // A step already in flight plays first, so the switch lands one generation later.
    const gen = latest.generation + (pending ? 2 : 1)
    send({ type: 'override', epoch, countryId: id, strategyId: brush })
    pendingOverrides = { ...pendingOverrides, [id]: { sid: brush, gen } }
  }

  function paintCursorFor(sid: string): string {
    // A grease-pencil dot: the brush colour in a yellow ring on a dark casing, so it reads on any fill.
    const fill = sid ? strategyColor(sid) : '#152e31'
    const slash = sid ? '' : "<path d='M6 14l8-8' stroke='#e8e1c9' stroke-width='1.6'/>"
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20'><circle cx='10' cy='10' r='7' fill='${fill}' stroke='#0b1c1e' stroke-width='3.5'/><circle cx='10' cy='10' r='7' fill='none' stroke='#f2c14e' stroke-width='1.5'/>${slash}</svg>`
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 10 10, crosshair`
  }
  const paintCursor = $derived(painting ? paintCursorFor(brush) : null)

  // ---- Presets ----
  let fileInput: HTMLInputElement | undefined = $state()

  function copyLink() {
    navigator.clipboard
      .writeText(location.href)
      .then(() => notify('Link copied to the clipboard.'))
      .catch(() => notify('Could not copy automatically; copy the address bar instead.', 'warn'))
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify($state.snapshot(config), null, 2) + '\n'], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'dilemma-map-preset.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  async function importJson(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    const res = parsePresetJson(await file.text())
    if (res.ok) {
      config = res.config
      notify(`Preset loaded from ${file.name}.`)
    } else notify(`Could not import ${file.name}: ${res.error}`, 'error')
  }

  const p = $derived(config.payoffs)

  // ---- Layout: the map fills the stage by width and height, so the dock never leaves the screen ----
  const MAP_ASPECT = (() => {
    const pr = geoEqualEarth().fitWidth(1000, { type: 'Sphere' })
    return 1000 / (Math.ceil(pr([0, -60])?.[1] ?? 500) + 1)
  })()
  /** Padding and border of the map frame, both sides together. */
  const FRAME_PAD = 14
  let stageW = $state(0)
  let stageH = $state(0)
  /** Height of the key (or paint bar) under the map, taken out of the map's share. */
  let underH = $state(0)
  const mapW = $derived(
    locked && stageH > 0 ? Math.floor(Math.max(320, Math.min(stageW, (stageH - underH - FRAME_PAD) * MAP_ASPECT + FRAME_PAD))) : stageW,
  )

  onMount(() => {
    const mq = window.matchMedia('(min-width: 980px) and (min-height: 620px)')
    const sync = () => {
      locked = mq.matches
      if (locked && window.innerWidth >= 1600 && !drawerInit) drawerOpen = true
      drawerInit = true
    }
    let drawerInit = false
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  })

  // ---- Legend readout: the hovered generation on the timeline, else the one on the map ----
  const legendPoint = $derived.by(() => {
    if (chartHover !== null) {
      const h = history.find((x) => x.generation === chartHover)
      if (h) return { shares: h.shares, caption: `Generation ${h.generation} (under the pointer)` }
    }
    if (!view) return { shares: {}, caption: '' }
    return { shares: view.shares, caption: replaying ? `Generation ${view.generation} (replay)` : `Generation ${view.generation}` }
  })
  const status = $derived(replaying ? 'Replay' : playing ? 'Live' : 'Paused')
</script>

<svelte:window onkeydown={onKey} />

<div class="app" class:locked>
  <header class="bar">
    <h1>dilemma-map</h1>
    <p class="lede">
      Countries play the iterated prisoner's dilemma with their main trade partners, and each generation they may copy the best-scoring
      neighbour. Press Play, then drag along the timeline to replay any generation.
    </p>
    <div class="hbtns">
      <button type="button" class="toggle" aria-expanded={aboutOpen} aria-controls="about" onclick={() => (aboutOpen = !aboutOpen)}>How it works</button>
      <button type="button" class="toggle" aria-pressed={drawerOpen} aria-controls="drawer" onclick={() => (drawerOpen = !drawerOpen)} title="Settings, blocs and sharing">
        <svg width="14" height="12" viewBox="0 0 14 12" aria-hidden="true"><path d="M1 2h12M1 6h12M1 10h12" /><circle cx="4" cy="2" r="1.6" /><circle cx="10" cy="6" r="1.6" /><circle cx="6" cy="10" r="1.6" /></svg>
        Settings
      </button>
    </div>
    {#if aboutOpen}
      <section id="about" class="about" aria-label="How it works">
        <div class="about-text">
          <p>
            Each country plays an iterated prisoner's dilemma with its main trade partners, {config.rounds} rounds per game. Cooperating pays
            off only if the other side cooperates too. Every generation, each country may copy the strategy of its best-scoring neighbour, so
            successful strategies spread across the map. Noise flips a share of moves by mistake, which is where forgiving strategies earn
            their keep.
          </p>
          <p class="keys-help">
            Keyboard: space plays or pauses. The right arrow steps one generation (or moves the playhead forward while replaying), the left
            arrow moves the playhead back. Esc closes panels and returns to live.
          </p>
        </div>
        <table class="payoff" aria-label="Payoff matrix">
          <caption>Your payoff per round</caption>
          <thead><tr><th></th><th scope="col">They cooperate</th><th scope="col">They defect</th></tr></thead>
          <tbody>
            <tr><th scope="row">You cooperate</th><td><b>{p.R}</b> reward</td><td><b>{p.S}</b> sucker</td></tr>
            <tr><th scope="row">You defect</th><td><b>{p.T}</b> temptation</td><td><b>{p.P}</b> punishment</td></tr>
          </tbody>
        </table>
        <div class="credits">
          <p>Inspired by Veritasium's video on the prisoner's dilemma.</p>
          <p>
            Trade: CEPII BACI, release 202601 (HS 2017), year 2024, under the Etalab Open Licence 2.0; pair totals derived from the original
            data. Gaulier, G. and Zignago, S. (2010), "BACI: International Trade Database at the Product-Level. The 1994-2007 Version", CEPII
            Working Paper N°2010-23. GDP: World Bank, World Development Indicators (NY.GDP.MKTP.CD), CC BY 4.0. Country shapes and land
            borders: Natural Earth, public domain. Bloc membership compiled by hand from the organisations' official sites. Borders and names
            follow Natural Earth and imply no political position. Type: Barlow and Big Shoulders Stencil, SIL Open Font License.
          </p>
        </div>
        <button type="button" class="close" onclick={() => (aboutOpen = false)} aria-label="Close how it works">
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M1 1l8 8M9 1l-8 8" /></svg>
        </button>
      </section>
    {/if}
  </header>

  {#if notice || loadError}
    <div class="notices">
      {#if notice}
        <div class="notice {notice.kind}" role="status">
          <span>{notice.text}</span>
          <button type="button" class="link" onclick={() => (notice = null)}>Dismiss</button>
        </div>
      {/if}
      {#if loadError}
        <p class="notice error">Could not load the data: {loadError}. Reload the page to try again.</p>
      {/if}
    </div>
  {/if}

  <div class="workspace">
    {#if drawerOpen}
      {#if !locked}<button type="button" class="scrim" aria-label="Close settings" onclick={() => (drawerOpen = false)}></button>{/if}
      <aside id="drawer" class="drawer" aria-label="Settings, blocs and sharing">
        <!-- svelte-ignore a11y_interactive_supports_focus -->
        <div class="tabs" role="tablist" aria-label="Drawer sections" tabindex="-1" onkeydown={onTabKey}>
          {#each DRAWER_TABS as t (t.id)}
            <button
              type="button"
              role="tab"
              id="tab-{t.id}"
              aria-controls="drawer-panel"
              aria-selected={drawerTab === t.id}
              tabindex={drawerTab === t.id ? 0 : -1}
              onclick={() => (drawerTab = t.id)}>{t.label}</button
            >
          {/each}
          <button type="button" class="close" onclick={() => (drawerOpen = false)} aria-label="Close the drawer" title="Close">
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M1 1l8 8M9 1l-8 8" /></svg>
          </button>
        </div>
        <div class="drawer-body" role="tabpanel" id="drawer-panel" aria-labelledby="tab-{drawerTab}">
          {#if drawerTab === 'settings'}
            <p class="small">Changing a setting restarts the run from generation 0 and clears the recording.</p>
            <Controls bind:config {blocs} {strategies} {countryName} onresetall={() => (config = cloneConfig(DEFAULT_CONFIG))} />
          {:else if drawerTab === 'blocs'}
            {#if view}
              {#if replaying}<p class="small replaying">Figures for generation {view.generation} (replay).</p>{/if}
              <div class="blocs">
                <BlocTable {blocs} latest={view} {strategies} payoffs={config.payoffs} {worldCoop} onhover={(id) => (hoverBloc = id)} />
              </div>
            {/if}
          {:else}
            <p class="small">The settings live in the page address, so a link reproduces this run. Painted switches "from now" are not saved.</p>
            <div class="buttons">
              <button type="button" onclick={copyLink}>Copy link</button>
              <button type="button" onclick={exportJson}>Export JSON</button>
              <button type="button" onclick={() => fileInput?.click()}>Import JSON</button>
            </div>
          {/if}
          <input bind:this={fileInput} type="file" accept="application/json,.json" hidden onchange={importJson} />
        </div>
      </aside>
    {/if}

    <main class="stage">
      <div class="toolbar">
        <div class="group seg" role="radiogroup" aria-label="Colour countries by">
          <span>Colour</span>
          <label><input type="radio" name="colour" value="strategy" bind:group={colorMode} />strategy</label>
          <label><input type="radio" name="colour" value="score" bind:group={colorMode} />score</label>
        </div>
        <div class="group seg" role="radiogroup" aria-label="Trade arcs">
          <span>Arcs</span>
          <label><input type="radio" name="arcs" value="all" bind:group={arcMode} />all</label>
          <label title="Arcs of the hovered or selected country"><input type="radio" name="arcs" value="focus" bind:group={arcMode} />focus</label>
          <label><input type="radio" name="arcs" value="off" bind:group={arcMode} />off</label>
        </div>
        {#if painting}
          <button type="button" class="toggle paint" aria-pressed="true" onclick={stopPainting} title="Stop painting (Esc)">Done painting</button>
        {:else}
          <button type="button" class="toggle paint" aria-pressed="false" onclick={() => (painting = true)} disabled={!latest} title="Paint strategies onto countries">
            <i class="swatch" style:background={brush ? strategyColor(brush) : 'var(--raised)'}></i>Paint strategies
          </button>
        {/if}
      </div>

      <div class="mapwell" bind:clientWidth={stageW} bind:clientHeight={stageH}>
        <!-- The map and its key travel together, so the key always sits right under the map. -->
        <div class="mapcol" style:width={mapW ? `${mapW}px` : undefined}>
          <div class="frame" class:replay={replaying}>
            {#if data && view && graph}
              <MapView
                shapes={data.shapes}
                {centroids}
                {fills}
                edges={graph.edges}
                {weights}
                edgeCoop={view.edgeCoop ?? {}}
                {arcMode}
                {hoverId}
                {selectedId}
                {highlight}
                {assigned}
                {paintCursor}
                {describe}
                onhover={(id) => (hoverId = id)}
                onselect={(id) => (selectedId = id)}
                onpaint={paint}
              />
              {#if replaying && view}
                <div class="plate" role="status">
                  <span><b>Replay</b> generation {view.generation} of {lastGen}</span>
                  <button type="button" onclick={goLive}>Back to live</button>
                </div>
              {/if}
            {:else if !loadError}
              <div class="loading">Loading the map and trade data…</div>
            {/if}
          </div>

          <div class="under" bind:clientHeight={underH}>
            {#if painting}
              <div class="paintbar" role="toolbar" aria-label="Paint strategies">
                <div class="brushes" role="radiogroup" aria-label="Brush">
                  {#each strategies as s (s.id)}
                    <button type="button" class="brush" role="radio" aria-checked={brush === s.id} onclick={() => pickBrush(s.id)} title={s.name}>
                      <i style:background={strategyColor(s.id)}></i>{STRATEGY_SHORT[s.id] ?? s.name}
                    </button>
                  {/each}
                  <button
                    type="button"
                    class="brush"
                    role="radio"
                    aria-checked={brush === ''}
                    onclick={() => pickBrush('')}
                    disabled={paintMode === 'now'}
                    title={paintMode === 'now' ? 'Clearing applies to the starting setup only' : 'Remove the fixed start: the country starts random or with its bloc'}
                  >
                    <i class="clear"></i>Clear
                  </button>
                </div>
                <div class="group seg" role="radiogroup" aria-label="Painting applies">
                  <span>Applies</span>
                  <label title="Sets the starting strategy, saved in the link; the run restarts from generation 0">
                    <input type="radio" name="paintmode" value="start" bind:group={paintMode} onchange={onPaintMode} />from start
                  </label>
                  <label title="Switches the strategy for the next generation without a restart; not saved in the link">
                    <input type="radio" name="paintmode" value="now" bind:group={paintMode} onchange={onPaintMode} />from now
                  </label>
                </div>
                <span class="fixedcount">
                  Fixed starts <b>{Object.keys(config.assignments).length}</b>
                  <button type="button" class="link" onclick={() => (config.assignments = {})} disabled={Object.keys(config.assignments).length === 0}>Clear all</button>
                </span>
              </div>
            {:else}
              <div class="key">
                <span class="item"><i style:background={NEUTRAL_FILL}></i>not in the model</span>
                {#if colorMode === 'score'}
                  <span class="item">
                    Score per round
                    <span class="ends">{p.P}</span>
                    <span class="ramp" style:background={gradientCss(SCORE_STOPS)}></span>
                    <span class="ends">{p.R}</span>
                    {#if !view || view.generation === 0}<span class="muted">(after the first generation)</span>{/if}
                  </span>
                {/if}
                {#if arcMode !== 'off'}
                  <span class="item">
                    Arcs: defection
                    <span class="ramp" style:background={gradientCss(COOP_STOPS)}></span>
                    cooperation, thicker for a larger weight
                    {#if !view || view.generation === 0}<span class="muted">(grey until the first generation)</span>{/if}
                  </span>
                {/if}
                <span class="item"><i class="fixed"></i>fixed start</span>
                <span class="item hint">Click a country for details, scroll to zoom, drag to pan.</span>
              </div>
            {/if}
          </div>
        </div>
      </div>
    </main>

    {#if selectedId && view}
      {#if !locked}<button type="button" class="scrim" aria-label="Close country details" onclick={() => (selectedId = null)}></button>{/if}
      <aside class="panel" aria-label="Country details">
        <CountryPanel
          id={selectedId}
          name={countryName(selectedId)}
          country={countryById.get(selectedId)}
          latest={view}
          {weights}
          {strategies}
          assignment={config.assignments[selectedId]}
          {countryName}
          onassign={(sid) => selectedId && assign(selectedId, sid)}
          onselect={(id) => (selectedId = id)}
        />
        {#if replaying}<p class="small replaying">Showing generation {view.generation} (replay). The latest is {lastGen}.</p>{/if}
      </aside>
    {/if}
  </div>

  <section class="dock" aria-label="Timeline">
    <div class="transport">
      <div class="status" class:replay={replaying}>
        <i class="lamp" class:on={playing && !replaying} aria-hidden="true"></i>{status}
      </div>
      <div class="gen" aria-live="off">
        <span class="lbl">Generation</span>
        <b>{view ? String(view.generation).padStart(3, '0') : '–'}</b>
        {#if replaying}<span class="of">of {lastGen}</span>{/if}
      </div>
      <div class="keys" role="group" aria-label="Transport">
        <button type="button" class="icon" onclick={stepBack} disabled={!latest || lastGen === 0 || (recording !== null && view?.generation === firstGeneration(recording))} aria-label="Step back" title="Step back (left arrow)">
          <svg width="14" height="12" viewBox="0 0 14 12" aria-hidden="true"><path class="fill" d="M12 1v10L5 6z" /><path d="M2.5 1v10" /></svg>
        </button>
        {#if playing}
          <button type="button" class="primary play" onclick={pause} title="Space">
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path class="fill" d="M2 1h3v10H2zM7 1h3v10H7z" /></svg>Pause
          </button>
        {:else}
          <button type="button" class="primary play" onclick={play} disabled={!latest} title={replaying ? 'Continue from the latest generation (space)' : 'Space'}>
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path class="fill" d="M2 1l9 5-9 5z" /></svg>Play
          </button>
        {/if}
        <button type="button" class="icon" onclick={stepOnce} disabled={!latest} aria-label={replaying ? 'Step forward' : 'Play one generation'} title={replaying ? 'Step forward (right arrow)' : 'Play one generation (right arrow)'}>
          <svg width="14" height="12" viewBox="0 0 14 12" aria-hidden="true"><path class="fill" d="M2 1v10l7-5z" /><path d="M11.5 1v10" /></svg>
        </button>
        <button type="button" onclick={resetRun} disabled={!latest} title="Restart from generation 0">Reset</button>
      </div>
      <label class="speed">
        <span>Speed</span>
        <input type="range" min="1" max="20" step="1" bind:value={speed} />
        <span class="val">{speed}/s</span>
      </label>
      <dl class="readouts">
        <dt>Cooperation</dt>
        <dd>{view && view.generation > 0 ? pct(worldCoop, 1) : '–'}</dd>
        <dt>Most common</dt>
        <dd>{#if leading}<i style:background={strategyColor(leading.id)}></i>{STRATEGY_SHORT[leading.id] ?? nameOfStrategy(leading.id)} <small>{pct(leading.share)}</small>{:else}–{/if}</dd>
      </dl>
    </div>

    <div class="track">
      <div class="chartbox">
        <ShareChart
          {history}
          {strategies}
          focus={legendHover}
          scrub={replaying ? scrub : null}
          onhover={(g) => (chartHover = g)}
          onscrub={scrubTo}
          onjump={(w) => (w === 'live' ? goLive() : scrubTo(-Infinity))}
        />
      </div>
      <p class="caption">
        {#if legendHover}
          <b>{nameOfStrategy(legendHover)}:</b> {strategies.find((s) => s.id === legendHover)?.description}
        {:else if replaying}
          Replaying. Play or "Back to live" continues from generation {lastGen}; the left and right arrows step the playhead.
        {:else if history.length > 1}
          Share of countries per strategy. Drag along the strip, or press the left arrow, to replay an earlier generation on the map.
        {:else}
          Share of countries per strategy, recorded as the run plays.
        {/if}
      </p>
    </div>

    <div class="legendcol">
      <StrategyLegend
        {strategies}
        shares={legendPoint.shares}
        caption={legendPoint.caption}
        focus={legendHover}
        onfocus={(id) => (legendHover = id)}
        picked={painting ? brush : null}
        onpick={pickBrush}
      />
    </div>
  </section>
</div>

<style>
  /* ---- Page frame. On a desk-sized window the app is exactly one viewport: header, workspace, dock. ---- */
  .app {
    display: flex;
    flex-direction: column;
    min-height: 100vh;
  }
  .app.locked {
    height: 100vh;
    height: 100dvh;
    overflow: hidden;
  }

  /* ---- Header: name, one-line explainer, and the two doors (how it works, settings) ---- */
  .bar {
    position: relative;
    z-index: 20;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 22px;
    align-items: center;
    padding: 8px 16px;
    background: var(--table);
    border-bottom: 1px solid var(--rule);
  }
  .bar h1 {
    margin: 0;
    font-family: var(--font-stencil);
    font-size: 28px;
    font-weight: 800;
    line-height: 1;
    letter-spacing: 0.01em;
    color: var(--paper);
  }
  .lede {
    margin: 0;
    max-width: 96ch;
    font-size: var(--fs-ui);
    line-height: 1.4;
    color: var(--paper-2);
  }
  .hbtns {
    display: flex;
    gap: 6px;
  }
  .hbtns svg path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.3;
  }
  .hbtns svg circle {
    fill: var(--raised);
    stroke: currentColor;
    stroke-width: 1.3;
  }
  .hbtns [aria-pressed='true'] svg circle {
    fill: var(--pencil);
  }

  .about {
    position: absolute;
    top: 100%;
    left: 0;
    right: 0;
    display: grid;
    grid-template-columns: minmax(0, 1.3fr) auto minmax(0, 1fr);
    gap: 28px;
    align-items: start;
    padding: 16px 52px 18px 16px;
    background: var(--board);
    border-bottom: 1px solid var(--rule);
    box-shadow: 0 10px 24px rgba(0, 0, 0, 0.4);
  }
  .about p {
    margin: 0 0 8px;
    font-size: var(--fs-ui);
    line-height: 1.5;
    color: var(--paper-2);
    max-width: 70ch;
  }
  .about .about-text p:first-child {
    color: var(--paper);
    font-size: var(--fs-body);
  }
  .about .credits p {
    font-size: var(--fs-small);
    color: var(--paper-3);
  }
  .about > .close {
    position: absolute;
    top: 10px;
    right: 12px;
  }
  .payoff {
    font-family: var(--font-ui);
    font-size: var(--fs-small);
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }
  .payoff caption {
    text-align: left;
    color: var(--paper-3);
    padding-bottom: 2px;
  }
  .payoff th,
  .payoff td {
    padding: 2px 8px;
    font-weight: 500;
    text-align: left;
    white-space: nowrap;
  }
  .payoff thead th {
    color: var(--paper-2);
    border-bottom: 1px solid var(--rule);
  }
  .payoff tbody th {
    color: var(--paper-2);
    padding-left: 0;
    border-right: 1px solid var(--rule);
  }
  .payoff td {
    color: var(--paper-3);
  }
  .payoff td b {
    font-family: var(--font-stencil);
    color: var(--pencil);
    font-weight: 700;
    font-size: 17px;
    margin-right: 3px;
  }

  .close {
    flex: none;
    width: 26px;
    height: 26px;
    padding: 0;
    display: grid;
    place-items: center;
    border-color: transparent;
    background: transparent;
  }
  .close path {
    stroke: var(--paper);
    stroke-width: 1.6;
    stroke-linecap: round;
  }

  /* Notices float over the top of the stage, so they never push the map or the dock around. */
  .notices {
    position: relative;
    z-index: 15;
    height: 0;
  }
  .notices > .notice {
    position: relative;
    top: 6px;
    width: min(720px, calc(100% - 32px));
    margin: 0 auto;
    box-sizing: border-box;
    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.45);
  }
  .notice {
    margin: 0;
    padding: 7px 12px;
    border-radius: 2px;
    font-size: 14px;
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
    border-left: 3px solid var(--paper-3);
    background: var(--board);
  }
  .notice + .notice {
    margin-top: 6px;
  }
  .notice.warn {
    background: var(--warn-bg);
    border-left-color: var(--pencil);
  }
  .notice.error {
    background: var(--error-bg);
    border-left-color: var(--alert);
    color: var(--error-ink);
  }

  /* ---- Workspace: drawer | map stage | country panel ---- */
  .workspace {
    position: relative;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
  }
  .locked .workspace {
    flex: 1 1 0;
    min-height: 0;
  }
  .drawer {
    grid-column: 1;
    width: 316px;
    min-height: 0;
    display: flex;
    flex-direction: column;
    background: var(--board);
    border-right: 1px solid var(--rule);
  }
  .tabs {
    display: flex;
    align-items: stretch;
    gap: 2px;
    padding: 6px 8px 0 12px;
    border-bottom: 1px solid var(--rule);
  }
  .tabs [role='tab'] {
    border: 1px solid transparent;
    border-bottom: none;
    border-radius: 2px 2px 0 0;
    background: transparent;
    color: var(--paper-2);
    padding: 5px 10px 6px;
    margin-bottom: -1px;
  }
  .tabs [role='tab']:hover:not(:disabled) {
    background: var(--hover);
    border-color: transparent;
    color: var(--paper);
  }
  .tabs [role='tab'][aria-selected='true'] {
    background: var(--table);
    border-color: var(--rule);
    color: var(--paper);
    font-weight: 600;
    box-shadow: inset 0 2px 0 var(--pencil);
  }
  .tabs .close {
    margin-left: auto;
    align-self: center;
  }
  .drawer-body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    padding: 10px 14px 16px;
    background: var(--table);
    scrollbar-width: thin;
    scrollbar-color: var(--rule) transparent;
  }
  .drawer-body .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  /* The bloc table was drawn for a wide column; in the drawer the mix bar gives up width first. */
  .blocs :global(.bar) {
    min-width: 64px;
  }
  .blocs :global(td),
  .blocs :global(th) {
    padding-right: 6px;
  }
  .blocs :global(td:first-child) {
    white-space: normal;
    line-height: 1.25;
  }

  .stage {
    grid-column: 2;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    padding: 8px 16px 8px;
  }
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 20px;
    padding-bottom: 8px;
    font-family: var(--font-ui);
    font-size: var(--fs-ui);
    color: var(--paper-2);
  }
  .toolbar .paint {
    margin-left: auto;
  }
  .mapwell {
    min-width: 0;
    display: flex;
    justify-content: center;
    align-items: flex-start;
  }
  .locked .mapwell {
    flex: 1 1 0;
    min-height: 0;
    overflow: hidden;
  }

  /* The wall map: a framed board with a hairline inside a heavier edge. */
  .frame {
    position: relative;
    box-sizing: border-box;
    width: 100%;
    padding: 6px;
    background: var(--sea);
    border: 1px solid #3d6463;
    outline: 3px solid #0b1c1e;
    outline-offset: 0;
  }
  .mapcol {
    max-width: 100%;
    display: flex;
    flex-direction: column;
  }
  .mapcol:not([style]) {
    width: 100%;
  }
  .frame.replay {
    border-color: var(--pencil);
  }
  /* Top left of the map is open Pacific at every zoom-out level, so the plate hides no land there. */
  .plate {
    position: absolute;
    top: 14px;
    left: 14px;
    z-index: 3;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 4px 4px 4px 12px;
    background: var(--table);
    border: 1px solid var(--pencil);
    border-radius: 2px;
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.45);
    font-family: var(--font-ui);
    font-size: var(--fs-ui);
    color: var(--paper-2);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .plate b {
    font-family: var(--font-stencil);
    font-size: 17px;
    font-weight: 700;
    letter-spacing: 0.03em;
    color: var(--pencil);
    margin-right: 4px;
  }
  .plate button {
    padding: 3px 10px;
  }
  .loading {
    aspect-ratio: 2.3;
    display: grid;
    place-items: center;
    color: var(--paper-2);
    font-family: var(--font-ui);
  }

  .group {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .seg {
    gap: 0;
  }
  .seg > span {
    margin-right: 7px;
  }
  .seg label {
    position: relative;
    padding: 3px 9px;
    border: 1px solid var(--rule);
    background: var(--raised);
    color: var(--paper);
    cursor: pointer;
    line-height: 1.3;
  }
  .seg label + label {
    margin-left: -1px;
  }
  .seg label:nth-child(2) {
    border-radius: 2px 0 0 2px;
  }
  .seg label:last-child {
    border-radius: 0 2px 2px 0;
  }
  .seg label:hover {
    background: var(--hover);
  }
  .seg label:has(input:checked) {
    background: var(--paper);
    border-color: var(--paper);
    color: var(--table);
    font-weight: 600;
    z-index: 1;
  }
  .seg label:has(input:focus-visible) {
    outline: 2px solid var(--pencil);
    outline-offset: 2px;
    z-index: 2;
  }
  .seg input {
    position: absolute;
    opacity: 0;
    width: 1px;
    height: 1px;
    margin: 0;
  }

  /* Map key under the map */
  .key,
  .paintbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 20px;
    margin-top: 9px;
    font-family: var(--font-ui);
    font-size: var(--fs-small);
    color: var(--paper-2);
  }
  .key .item {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 6px;
  }
  .key i {
    display: inline-block;
    width: 11px;
    height: 11px;
    border-radius: 1px;
  }
  .key .hint {
    margin-left: auto;
    color: var(--paper-3);
  }
  .key i.fixed {
    background: transparent;
    border: 1.3px dashed var(--pencil);
    width: 10px;
    height: 10px;
  }

  /* Paint tool: painting is the operator's own mark, so the active brush and the pressed toggle are yellow pencil. */
  .toggle {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .toggle[aria-pressed='true'],
  .toggle[aria-pressed='true']:hover:not(:disabled),
  .toggle[aria-expanded='true'],
  .toggle[aria-expanded='true']:hover:not(:disabled) {
    background: var(--pencil);
    border-color: var(--pencil);
    color: var(--pencil-ink);
    font-weight: 600;
  }
  .swatch {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    box-shadow: 0 0 0 1.5px var(--pencil);
  }
  .paintbar {
    gap: 6px 18px;
  }
  .brushes {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .brush {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 2px 8px;
    font-size: var(--fs-small);
  }
  .brush i {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 1px;
  }
  .brush i.clear {
    background: linear-gradient(135deg, transparent 44%, var(--paper-2) 44% 56%, transparent 56%), var(--board);
    box-shadow: inset 0 0 0 1px var(--paper-3);
  }
  .brush[aria-checked='true'],
  .brush[aria-checked='true']:hover:not(:disabled) {
    border-color: var(--pencil);
    box-shadow: inset 0 0 0 1px var(--pencil);
    background: var(--hover);
    color: var(--paper);
  }
  .fixedcount {
    display: inline-flex;
    align-items: baseline;
    gap: 8px;
  }
  .fixedcount b {
    color: var(--paper);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .ramp {
    display: inline-block;
    width: 96px;
    height: 8px;
    border-radius: 1px;
  }
  .ends {
    color: var(--paper);
    font-variant-numeric: tabular-nums;
  }
  .muted {
    color: var(--paper-3);
  }

  /* Country panel: a side sheet on the right of the map. */
  .panel {
    grid-column: 3;
    width: 336px;
    min-height: 0;
    overflow-y: auto;
    padding: 8px 12px 12px 0;
    scrollbar-width: thin;
    scrollbar-color: var(--rule) transparent;
  }
  .panel :global(.scroll) {
    max-height: none;
  }
  .small {
    font-size: var(--fs-small);
    color: var(--paper-2);
    margin: 0 0 6px;
    line-height: 1.4;
  }
  .small.replaying {
    color: var(--pencil);
    margin-top: 6px;
  }

  /* ---- Timeline dock: transport, the recorded run with its playhead, and the legend ---- */
  .dock {
    display: grid;
    grid-template-columns: 228px minmax(0, 1fr) 236px;
    gap: 0;
    background: var(--board);
    border-top: 3px solid #0b1c1e;
    box-shadow: inset 0 1px 0 var(--rule);
    font-family: var(--font-ui);
    font-size: var(--fs-ui);
    color: var(--paper-2);
  }
  .transport {
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding: 10px 16px 10px;
    border-right: 1px solid var(--rule);
  }
  .status {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: var(--fs-micro);
    color: var(--paper-3);
    line-height: 1;
  }
  .status.replay {
    color: var(--pencil);
    font-weight: 600;
  }
  .lamp {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #3a5557;
  }
  .status.replay .lamp {
    background: var(--pencil);
  }
  .lamp.on {
    background: var(--alert);
    box-shadow: 0 0 6px var(--alert);
    animation: blink 1.4s steps(2, jump-none) infinite;
  }
  @keyframes blink {
    50% {
      opacity: 0.35;
    }
  }
  .gen {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin-top: -2px;
  }
  .gen .lbl {
    font-size: var(--fs-micro);
    color: var(--paper-3);
  }
  .gen b {
    font-family: var(--font-stencil);
    font-size: 34px;
    font-weight: 700;
    line-height: 0.95;
    color: var(--pencil);
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.03em;
  }
  .gen .of {
    font-variant-numeric: tabular-nums;
    color: var(--paper-2);
  }
  .keys {
    display: flex;
    gap: 4px;
  }
  .keys .icon {
    width: 32px;
    padding: 0;
    display: grid;
    place-items: center;
  }
  .keys svg path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
  }
  .keys svg path.fill {
    fill: currentColor;
    stroke: none;
  }
  .keys .play {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-width: 5.4em;
  }
  .speed {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .speed input {
    flex: 1;
    min-width: 0;
  }
  .val {
    min-width: 2.6em;
    color: var(--paper);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }
  .readouts {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 1px 10px;
    margin: 0;
    font-size: var(--fs-small);
  }
  .readouts dt {
    color: var(--paper-3);
  }
  .readouts dd {
    margin: 0;
    color: var(--paper);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    display: flex;
    align-items: center;
    gap: 5px;
    white-space: nowrap;
    overflow: hidden;
  }
  .readouts i {
    width: 10px;
    height: 10px;
    border-radius: 1px;
    flex: none;
  }
  .readouts small {
    color: var(--paper-3);
    font-weight: 500;
  }

  .track {
    min-width: 0;
    display: flex;
    flex-direction: column;
    padding: 6px 14px 8px 8px;
  }
  .chartbox {
    flex: 1 1 auto;
    min-height: 120px;
  }
  .caption {
    margin: 2px 0 0 36px;
    font-size: var(--fs-small);
    line-height: 1.35;
    color: var(--paper-2);
    min-height: 2.7em;
    max-width: 92ch;
  }
  .caption b {
    color: var(--paper);
    font-weight: 600;
  }
  .legendcol {
    padding: 8px 16px 8px 14px;
    border-left: 1px solid var(--rule);
  }

  .link {
    background: none;
    border: none;
    color: inherit;
    cursor: pointer;
    padding: 0;
    text-decoration: underline;
    text-underline-offset: 2px;
    font-size: inherit;
  }
  .link:hover:not(:disabled) {
    background: none;
  }
  .link:disabled {
    color: var(--paper-3);
    text-decoration: none;
    cursor: default;
  }

  .scrim {
    display: none;
  }

  /* Wide desks: the explainer gets room for a second sentence and the legend a little more. */
  @media (min-width: 1400px) {
    .dock {
      grid-template-columns: 240px minmax(0, 1fr) 260px;
    }
  }

  /* ---- Below the desk: the page scrolls, side panels slide over it. ---- */
  .app:not(.locked) .drawer,
  .app:not(.locked) .panel {
    position: fixed;
    top: 0;
    bottom: 0;
    z-index: 40;
    max-width: 92vw;
    box-shadow: 0 0 28px rgba(0, 0, 0, 0.55);
  }
  .app:not(.locked) .drawer {
    left: 0;
  }
  .app:not(.locked) .panel {
    right: 0;
    background: var(--table);
    padding: 8px 10px 12px;
  }
  .app:not(.locked) .scrim {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 30;
    border: none;
    border-radius: 0;
    padding: 0;
    background: rgba(6, 16, 17, 0.55);
    cursor: default;
  }
  .app:not(.locked) .scrim:hover {
    background: rgba(6, 16, 17, 0.55);
  }
  .app:not(.locked) .workspace {
    display: block;
  }

  @media (max-width: 979px) {
    .bar {
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 6px 14px;
    }
    .lede {
      grid-column: 1 / -1;
      grid-row: 2;
    }
    .about {
      grid-template-columns: minmax(0, 1fr);
      gap: 14px;
    }
    .payoff {
      display: block;
      overflow-x: auto;
    }
    .dock {
      grid-template-columns: minmax(0, 1fr);
    }
    .transport {
      flex-direction: row;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 18px;
      border-right: none;
      border-bottom: 1px solid var(--rule);
    }
    .speed {
      min-width: 180px;
    }
    .readouts {
      grid-template-columns: auto auto auto auto;
    }
    .chartbox {
      height: 150px;
    }
    .legendcol {
      border-left: none;
      border-top: 1px solid var(--rule);
    }
    .legendcol :global(ul) {
      columns: 3 170px;
      column-gap: 22px;
    }
    .key .hint {
      margin-left: 0;
    }
  }
  @media (max-width: 560px) {
    .stage,
    .bar {
      padding-left: 12px;
      padding-right: 12px;
    }
    .lede {
      font-size: var(--fs-small);
    }
  }
</style>
