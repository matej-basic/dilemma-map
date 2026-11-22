<script lang="ts">
  import { strategyColor } from '../lib/colors'
  import { pct } from '../lib/format'

  interface Props {
    strategies: { id: string; name: string }[]
    /** Shares to read off: the hovered generation, else the one on the map. */
    shares: Record<string, number>
    /** Caption above the list, e.g. "Generation 12". */
    caption: string
    focus?: string | null
    onfocus?: (id: string | null) => void
    /** Strategy currently on the paint brush, marked in the list. */
    picked?: string | null
    onpick?: (id: string) => void
  }

  let { strategies, shares, caption, focus = null, onfocus, picked = null, onpick }: Props = $props()
</script>

<div class="legend">
  <p class="cap">{caption}</p>
  <ul>
    {#each strategies as s (s.id)}
      {@const share = shares[s.id] ?? 0}
      <li class:zero={share === 0} class:on={focus === s.id} onpointerenter={() => onfocus?.(s.id)} onpointerleave={() => onfocus?.(null)}>
        <button
          type="button"
          class:picked={picked === s.id}
          onclick={() => onpick?.(s.id)}
          onfocus={() => onfocus?.(s.id)}
          onblur={() => onfocus?.(null)}
          title="Paint {s.name} onto countries"
        >
          <i style:background={strategyColor(s.id)}></i>
          <span class="name">{s.name}</span>
          <span class="v">{pct(share)}</span>
        </button>
      </li>
    {/each}
  </ul>
</div>

<style>
  .legend {
    font-family: var(--font-ui);
    font-size: var(--fs-ui);
  }
  .cap {
    margin: 0 0 3px;
    font-size: var(--fs-micro);
    color: var(--paper-3);
    font-variant-numeric: tabular-nums;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    margin: 0 -4px;
    border-radius: 2px;
    line-height: 1.3;
  }
  li:hover,
  li.on {
    background: var(--hover);
  }
  button {
    width: 100%;
    display: grid;
    grid-template-columns: 11px minmax(0, 1fr) 3em;
    align-items: center;
    gap: 7px;
    padding: 1px 4px;
    border: none;
    border-radius: 2px;
    background: none;
    color: inherit;
    font: inherit;
    line-height: inherit;
    text-align: left;
  }
  button:hover:not(:disabled) {
    background: none;
  }
  button.picked {
    box-shadow: inset 0 0 0 1.5px var(--pencil);
  }
  li.zero {
    color: var(--ink-3);
  }
  i {
    width: 11px;
    height: 11px;
    border-radius: 1px;
  }
  li.zero i {
    opacity: 0.45;
  }
  .name {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .v {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
</style>
