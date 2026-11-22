<script lang="ts">
  import type { Bloc, GenerationResult, Payoffs } from '../engine'
  import { strategyColor } from '../lib/colors'
  import { num, pct } from '../lib/format'

  interface Props {
    blocs: Bloc[]
    latest: GenerationResult
    strategies: { id: string; name: string }[]
    payoffs: Payoffs
    /** Mean cooperation rate over all edges this generation, or undefined before the first one. */
    worldCoop: number | undefined
    onhover: (blocId: string | null) => void
  }

  let { blocs, latest, strategies, payoffs, worldCoop, onhover }: Props = $props()

  const played = $derived(latest.generation > 0)

  function stats(members: string[]) {
    const ids = members.filter((m) => m in latest.strategyOf)
    const counts: Record<string, number> = {}
    let total = 0
    for (const id of ids) {
      counts[latest.strategyOf[id]] = (counts[latest.strategyOf[id]] ?? 0) + 1
      total += latest.score[id] ?? 0
    }
    const mix = strategies.filter((s) => counts[s.id]).map((s) => ({ ...s, share: counts[s.id] / ids.length }))
    return { n: ids.length, mix, mean: ids.length ? total / ids.length : NaN }
  }

  const rows = $derived(blocs.map((b) => ({ id: b.id, name: b.name, ...stats(b.members) })))
  const world = $derived(stats(Object.keys(latest.strategyOf)))
</script>

<table>
  <thead>
    <tr><th>Group</th><th class="n">Countries</th><th>Strategy mix</th><th class="n">Mean score</th></tr>
  </thead>
  <tbody>
    <tr class="world">
      <td>World</td>
      <td class="n">{world.n}</td>
      <td>
        <div class="bar">{#each world.mix as s (s.id)}<span style:flex-grow={s.share} style:background={strategyColor(s.id)} title="{s.name} {pct(s.share)}"></span>{/each}</div>
      </td>
      <td class="n">{played ? num(world.mean) : '–'}</td>
    </tr>
    {#each rows as r (r.id)}
      <tr onpointerenter={() => onhover(r.id)} onpointerleave={() => onhover(null)}>
        <td>{r.name}</td>
        <td class="n">{r.n}</td>
        <td>
          <div class="bar">{#each r.mix as s (s.id)}<span style:flex-grow={s.share} style:background={strategyColor(s.id)} title="{s.name} {pct(s.share)}"></span>{/each}</div>
        </td>
        <td class="n">{played ? num(r.mean) : '–'}</td>
      </tr>
    {/each}
  </tbody>
</table>
<p class="note">
  Mean cooperation rate across all games: <strong>{played ? pct(worldCoop, 1) : '–'}</strong>. Scores are mean payoff per round
  (mutual cooperation earns {payoffs.R}, mutual defection {payoffs.P}). Hover a row to highlight its members on the map.
</p>

<style>
  table {
    width: 100%;
    border-collapse: collapse;
    font-family: var(--font-ui);
    font-size: var(--fs-ui);
  }
  th {
    text-align: left;
    font-weight: 500;
    color: var(--ink-2);
    border-bottom: 1px solid var(--rule);
    padding: 4px 8px 4px 0;
    white-space: nowrap;
  }
  td {
    padding: 4px 8px 4px 0;
    border-bottom: 1px solid var(--rule-soft);
    white-space: nowrap;
  }
  tbody tr:not(.world) {
    cursor: default;
  }
  tbody tr:not(.world):hover {
    background: var(--hover);
    box-shadow: inset 2px 0 0 var(--pencil);
  }
  .world td {
    font-weight: 600;
    border-bottom-color: var(--rule);
  }
  .n {
    text-align: right;
    font-variant-numeric: tabular-nums;
    width: 1%;
  }
  .bar {
    display: flex;
    gap: 2px;
    height: 12px;
    min-width: 160px;
    border-radius: 1px;
    overflow: hidden;
  }
  .bar span {
    flex-basis: 0;
  }
  .note {
    font-size: var(--fs-small);
    color: var(--ink-2);
    margin: 8px 0 0;
    max-width: 78ch;
    line-height: 1.45;
  }
  .note strong {
    color: var(--ink);
    font-variant-numeric: tabular-nums;
  }
</style>
