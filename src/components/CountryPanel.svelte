<script lang="ts">
  import { edgeKey, type GenerationResult, type Weights, type WorldCountry } from '../engine'
  import { STRATEGY_SHORT, strategyColor } from '../lib/colors'
  import { formatGdp, num, pct } from '../lib/format'

  interface Props {
    id: string
    name: string
    country: WorldCountry | undefined
    latest: GenerationResult
    weights: Weights
    strategies: { id: string; name: string }[]
    assignment: string | undefined
    countryName: (id: string) => string
    onassign: (sid: string) => void
    onselect: (id: string | null) => void
  }

  let { id, name, country, latest, weights, strategies, assignment, countryName, onassign, onselect }: Props = $props()

  const nameOf = (sid: string | undefined) => strategies.find((s) => s.id === sid)?.name ?? '–'
  const inModel = $derived(country !== undefined && id in latest.strategyOf)
  const played = $derived(latest.generation > 0)
  const partners = $derived(
    Object.entries(weights[id] ?? {})
      .map(([pid, w]) => ({ id: pid, w, coop: latest.edgeCoop?.[edgeKey(id, pid)], sid: latest.strategyOf[pid] }))
      .sort((a, b) => b.w - a.w),
  )
</script>

<section class="panel">
  <header>
    <h2>{name}</h2>
    <button type="button" class="close" onclick={() => onselect(null)} aria-label="Close country details">
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M1 1l8 8M9 1l-8 8" /></svg>
    </button>
  </header>
  {#if !inModel}
    <p class="muted">Not in the model: no trade data for this territory, so it is drawn as background.</p>
  {:else}
    <dl>
      <dt>GDP</dt>
      <dd>{formatGdp(country?.gdp)}{country?.gdpYear && country.gdpYear !== 2024 ? ` (${country.gdpYear})` : ''}</dd>
      <dt>Strategy</dt>
      <dd><i style:background={strategyColor(latest.strategyOf[id])}></i>{nameOf(latest.strategyOf[id])} <span class="muted">(gen. {latest.generation})</span></dd>
      <dt>Score</dt>
      <dd>{played ? `${num(latest.score[id] ?? 0)} per round` : 'not played yet'}</dd>
    </dl>
    <label class="assign">
      <span>Start this country as</span>
      <select value={assignment ?? ''} onchange={(e) => onassign(e.currentTarget.value)}>
        <option value="">no assignment (bloc or random)</option>
        {#each strategies as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
      </select>
    </label>
    <h3>Partners ({partners.length})</h3>
    {#if partners.length === 0}
      <p class="muted">No partners in this network, so it never plays and never changes.</p>
    {:else}
      <div class="scroll">
        <table>
          <thead><tr><th>Partner</th><th class="n">Weight</th><th class="n">Coop.</th><th>Strategy</th></tr></thead>
          <tbody>
            {#each partners as p (p.id)}
              <tr onclick={() => onselect(p.id)}>
                <td class="pname" title={countryName(p.id)}>{countryName(p.id)}</td>
                <td class="n">{pct(p.w, 1)}</td>
                <td class="n">{played ? pct(p.coop) : '–'}</td>
                <td class="strat" title={nameOf(p.sid)}><i style:background={strategyColor(p.sid)}></i>{(p.sid && STRATEGY_SHORT[p.sid]) || nameOf(p.sid)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <p class="muted small">Weight is the partner's share in this country's score. Coop. is the share of cooperative moves in their last game. Click a partner to select it.</p>
    {/if}
  {/if}
</section>

<style>
  .panel {
    font-family: var(--font-ui);
    font-size: var(--fs-ui);
    border-left: 3px solid var(--pencil);
    background: var(--board);
    padding: 8px 12px 12px;
    margin-bottom: 4px;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 8px;
  }
  h2 {
    margin: 0;
    font-family: var(--font-stencil);
    font-size: 24px;
    font-weight: 700;
    line-height: 1.1;
    letter-spacing: 0.02em;
  }
  h3 {
    margin: 12px 0 4px;
    font-size: var(--fs-ui);
    font-weight: 600;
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
    stroke: var(--ink);
    stroke-width: 1.6;
    stroke-linecap: round;
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 2px 12px;
    margin: 8px 0 10px;
  }
  dt {
    color: var(--ink-2);
  }
  dd {
    margin: 0;
    font-variant-numeric: tabular-nums;
  }
  .assign {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .assign span {
    color: var(--ink-2);
  }
  .scroll {
    max-height: 210px;
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-color: var(--rule) transparent;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--fs-small);
    table-layout: fixed;
  }
  th {
    text-align: left;
    color: var(--ink-2);
    font-weight: 500;
    border-bottom: 1px solid var(--rule);
    position: sticky;
    top: 0;
    background: var(--board);
  }
  td,
  th {
    padding: 2.5px 3px;
    white-space: nowrap;
  }
  th:nth-child(2) {
    width: 3.7em;
  }
  th:nth-child(3) {
    width: 3.5em;
  }
  th:nth-child(4) {
    width: 7.4em;
  }
  td.pname,
  td.strat {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  td.strat i {
    vertical-align: -1px;
  }
  tbody tr {
    cursor: pointer;
  }
  tbody tr:hover {
    background: var(--hover);
  }
  .n {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  i {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 1px;
    margin-right: 5px;
  }
  .muted {
    color: var(--ink-2);
  }
  .small {
    font-family: var(--font-text);
    font-size: var(--fs-micro);
    line-height: 1.4;
    margin: 6px 0 0;
  }
</style>
