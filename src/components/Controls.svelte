<script lang="ts">
  import { DEFAULT_CONFIG, type Bloc, type Config, type GraphKind, type WeightKind } from '../engine'
  import { strategyColor } from '../lib/colors'
  import { randomSeed } from '../lib/format'

  interface Props {
    config: Config
    blocs: Bloc[]
    strategies: { id: string; name: string }[]
    countryName: (id: string) => string
    onresetall: () => void
  }

  let { config = $bindable(), blocs, strategies, countryName, onresetall }: Props = $props()

  let seedText = $state('')
  $effect.pre(() => {
    seedText = String(config.seed)
  })

  function commitSeed() {
    const t = seedText.trim()
    config.seed = /^-?\d+$/.test(t) && t.length < 15 ? Number(t) : t
  }

  function toggleStrategy(id: string, on: boolean) {
    const set = new Set(config.strategies)
    if (on) set.add(id)
    else set.delete(id)
    config.strategies = strategies.map((s) => s.id).filter((s) => set.has(s))
  }

  function setBloc(blocId: string, sid: string) {
    if (sid) config.blocAssignments[blocId] = sid
    else delete config.blocAssignments[blocId]
  }

  const nameOf = (sid: string) => strategies.find((s) => s.id === sid)?.name ?? sid
  const assignedCount = $derived(Object.keys(config.blocAssignments).length + Object.keys(config.assignments).length)
  const overrides = $derived(Object.entries(config.assignments).sort((a, b) => countryName(a[0]).localeCompare(countryName(b[0]))))
</script>

<div class="controls">
  <div class="fixed">
    <span>Countries with a fixed start <b>{Object.keys(config.assignments).length}</b></span>
    <button type="button" class="link" onclick={() => (config.assignments = {})} disabled={Object.keys(config.assignments).length === 0}>Clear all</button>
  </div>
  <details>
    <summary>Network <span class="cur">{config.graph === 'trade-top-k' ? `top ${config.k} trade partners` : 'land borders'}</span></summary>
    <div class="body">
      <label class="row">
        <span>Who plays whom</span>
        <select bind:value={config.graph}>
          <option value={'trade-top-k' satisfies GraphKind}>Top trade partners</option>
          <option value={'borders' satisfies GraphKind}>Land borders</option>
        </select>
      </label>
      <label class="row" class:disabled={config.graph !== 'trade-top-k'}>
        <span>Partners per country (k) <b>{config.k}</b></span>
        <input type="range" min="1" max="20" step="1" bind:value={config.k} disabled={config.graph !== 'trade-top-k'} />
      </label>
      <label class="row">
        <span>Weight of each game</span>
        <select bind:value={config.weight}>
          <option value={'trade-share' satisfies WeightKind}>Share of the country's trade</option>
          <option value={'equal' satisfies WeightKind}>Equal</option>
          <option value={'gdp-ratio' satisfies WeightKind}>Partner GDP</option>
        </select>
      </label>
    </div>
  </details>

  <details>
    <summary>Game <span class="cur">noise {(config.noise * 100).toFixed(1)}%, {config.rounds} rounds</span></summary>
    <div class="body">
      <label class="row">
        <span>Noise ε (chance a move flips) <b>{(config.noise * 100).toFixed(1)}%</b></span>
        <input type="range" min="0" max="0.3" step="0.005" bind:value={config.noise} />
      </label>
      <label class="row">
        <span>Rounds per game</span>
        <input type="number" min="1" max="1000" step="1" bind:value={config.rounds} onchange={() => (config.rounds = Math.max(1, Math.min(1000, Math.round(config.rounds || 1))))} />
      </label>
      <label class="row">
        <span>Imitation probability <b>{(config.imitation * 100).toFixed(0)}%</b></span>
        <input type="range" min="0" max="1" step="0.05" bind:value={config.imitation} />
      </label>
      <label class="row">
        <span>Mutation probability <b>{(config.mutation * 100).toFixed(1)}%</b></span>
        <input type="range" min="0" max="0.1" step="0.005" bind:value={config.mutation} />
      </label>
      <div class="row">
        <span>Seed</span>
        <div class="seed">
          <input type="text" bind:value={seedText} onchange={commitSeed} aria-label="Seed" />
          <button type="button" onclick={() => (config.seed = randomSeed())}>New seed</button>
        </div>
      </div>
    </div>
  </details>

  <details>
    <summary>Random starting mix <span class="cur">{config.strategies.length} of {strategies.length}</span></summary>
    <div class="body">
      <div class="checks">
        {#each strategies as s (s.id)}
          <label>
            <input type="checkbox" checked={config.strategies.includes(s.id)} onchange={(e) => toggleStrategy(s.id, e.currentTarget.checked)} />
            <i style:background={strategyColor(s.id)}></i>{s.name}
          </label>
        {/each}
      </div>
      {#if config.strategies.length === 0}
        <p class="warn">No strategy selected: every country without an assignment starts as Always Cooperate.</p>
      {/if}
    </div>
  </details>

  <details>
    <summary>Strategy per bloc <span class="cur">{assignedCount ? `${assignedCount} assigned` : 'all random'}</span></summary>
    <div class="body">
      {#each blocs as b (b.id)}
        <label class="row inline">
          <span>{b.name}</span>
          <select value={config.blocAssignments[b.id] ?? ''} onchange={(e) => setBloc(b.id, e.currentTarget.value)}>
            <option value="">random</option>
            {#each strategies as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
          </select>
        </label>
      {/each}
      <p class="small">Country assignments (paint them on the map, or pick one in a country's panel) override bloc assignments.</p>
      {#if overrides.length}
        <ul class="overrides">
          {#each overrides as [cid, sid] (cid)}
            <li>
              <span>{countryName(cid)}: {nameOf(sid)}</span>
              <button type="button" class="link" onclick={() => delete config.assignments[cid]} aria-label="Remove assignment for {countryName(cid)}">remove</button>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  </details>

  <button type="button" class="wide" onclick={onresetall} disabled={JSON.stringify(config) === JSON.stringify(DEFAULT_CONFIG)}>Restore default settings</button>
</div>

<style>
  .controls {
    font-family: var(--font-ui);
    font-size: var(--fs-ui);
  }
  details {
    border-top: 1px solid var(--rule);
  }
  summary {
    list-style: none;
    cursor: pointer;
    padding: 7px 0;
    font-weight: 600;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  summary::before {
    content: '';
    width: 6px;
    height: 6px;
    border-right: 1.5px solid var(--ink-2);
    border-bottom: 1.5px solid var(--ink-2);
    transform: rotate(-45deg);
    transition: transform 0.15s;
    margin: 0 2px 0 1px;
  }
  details[open] > summary::before {
    transform: rotate(45deg);
  }
  .cur {
    margin-left: auto;
    font-weight: 500;
    color: var(--ink-2);
    font-size: var(--fs-small);
    font-variant-numeric: tabular-nums;
  }
  summary:hover {
    color: var(--pencil);
  }
  .body {
    padding: 0 0 10px 17px;
  }
  .row {
    display: flex;
    flex-direction: column;
    gap: 3px;
    margin: 0 0 9px;
  }
  .row > span {
    color: var(--ink-2);
    display: flex;
    justify-content: space-between;
    gap: 8px;
  }
  .row.inline {
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    margin: 0 0 4px;
  }
  .row.inline > span {
    color: var(--ink);
  }
  .row.inline select {
    width: 54%;
  }
  .row b {
    font-weight: 600;
    color: var(--ink);
    font-variant-numeric: tabular-nums;
  }
  .disabled {
    opacity: 0.45;
  }
  input[type='range'] {
    width: 100%;
    margin: 0;
  }
  input[type='number'] {
    width: 6em;
  }
  .seed {
    display: flex;
    gap: 6px;
  }
  .seed input {
    flex: 1;
    min-width: 0;
  }
  .checks {
    display: grid;
    grid-template-columns: 1fr;
    gap: 3px;
  }
  .checks label {
    display: flex;
    align-items: center;
    gap: 7px;
    cursor: pointer;
  }
  i {
    display: inline-block;
    width: 11px;
    height: 11px;
    border-radius: 2px;
  }
  .warn {
    color: var(--error-ink);
    font-size: var(--fs-small);
    margin: 6px 0 0;
  }
  .small {
    font-family: var(--font-text);
    font-size: var(--fs-small);
    color: var(--ink-2);
    margin: 8px 0 4px;
    line-height: 1.4;
  }
  .overrides {
    list-style: none;
    padding: 0;
    margin: 2px 0 0;
    font-size: var(--fs-small);
  }
  .overrides li {
    display: flex;
    justify-content: space-between;
  }
  .link {
    background: none;
    border: none;
    color: var(--ink);
    cursor: pointer;
    padding: 0;
    font-size: var(--fs-small);
    text-decoration: underline;
    text-underline-offset: 2px;
    text-decoration-color: var(--ink-3);
  }
  .link:hover:not(:disabled) {
    background: none;
    text-decoration-color: var(--ink);
  }
  .fixed {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 8px;
    padding: 0 0 7px;
    color: var(--ink-2);
  }
  .fixed b {
    font-weight: 600;
    color: var(--ink);
    font-variant-numeric: tabular-nums;
    margin-left: 4px;
  }
  .link:disabled {
    color: var(--ink-3);
    text-decoration: none;
    cursor: default;
  }
  .wide {
    width: 100%;
    margin-top: 10px;
  }
</style>
