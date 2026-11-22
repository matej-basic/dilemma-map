# CLAUDE.md: dilemma-map

An explorable explainer of the iterated prisoner's dilemma, played between
countries on a world map. Started after a Veritasium video on the prisoner's
dilemma. It is a personal fun project, not a research paper: the
`research-paper` process does not apply here.

Status: design settled in a grilling session on 2026-11-22, no code yet.
Decisions, open questions and tasks live in `PLAN.md`; follow its task
marker and date conventions. v1 is the sandbox (engine, data pipeline,
map UI, deploy); tournament mode and guided story chapters come after.
Configurations are JSON presets, also encoded in the URL.

## Model

- Every pairwise game is a textbook symmetric PD (T > R > P > S, 2R > T + S).
  Asymmetry between countries comes only from per-pair weights, never from
  different payoff matrices.
- Weight w(i, j) is a pluggable function. Default: bilateral trade between i
  and j as a share of i's total trade. Alternatives in a dropdown: equal
  weights, GDP ratio. Weights are normalised per country to sum to 1, so
  scores are comparable when countries imitate each other.
- Interaction graph is pluggable. Default: each country plays its top k trade
  partners (k adjustable, start at 8), drawn as arcs. Alternative: land
  borders (Natural Earth).
- Dynamics: evolution on the graph is built first. Each generation every edge
  plays an iterated game, then each country copies its best-scoring
  neighbour's strategy (itself included) with some probability; optional
  mutation. Tournament mode (fixed strategies, one generation, no imitation)
  comes second from the same engine.
- Noise: global slider, probability epsilon that a move flips. Present from v1.
- Blocs (EU, NATO, ASEAN, BRICS, African Union, Mercosur, GCC): membership
  table used for highlighting, per-bloc aggregates and scenario setup
  ("assign strategy X to bloc Y"). Blocs have no game mechanics in v1.
- Data is a single-year snapshot, no time series.

## Strategies

Strategies are TypeScript modules in `strategies/`, registered in one list.
No in-browser strategy editor in v1. Interface:

```ts
interface Strategy {
  id: string
  init(ctx: { self: Country; partner: Country; weight: number }): State
  speak?(state: State): Message          // optional pre-move message
  hear?(state: State, msg: Message): State
  move(state: State): 'C' | 'D'
  update(state: State, mine: Move, theirs: Move): State
}
```

State is per relationship (a country keeps separate state for each partner).
The engine runs the message phase only when a strategy implements
`speak`/`hear`; this is the hook for future communication strategies.

Starting set: Always C, Always D, Tit-for-Tat, Generous TFT, Tit-for-Two-Tats,
Grudger, Pavlov (Win-Stay Lose-Shift), Random, and one communicating strategy
(TFT that apologises after its own noisy defection).

## Stack

- Vite + TypeScript + Svelte, static build, deployed on Vercel at a
  matejbasic.com subdomain (DNS on Cloudflare, DNS-only record).
- The engine (`src/engine/`) is plain TypeScript with no framework or DOM
  imports, tested with Vitest. It runs in a Web Worker.
- Map: d3-geo, countries as SVG paths, trade arcs on a canvas overlay.
- Data preprocessing in Python scripts under `scripts/`, writing static JSON
  to `public/data/`. Raw downloads go in `data/raw/` and are gitignored.

## Data sources

- Bilateral trade: CEPII BACI, aggregated to country-pair totals for one year.
  Check the licence terms for redistributing derived aggregates before
  committing the JSON, and credit the source on the site.
- GDP: World Bank.
- Borders and shapes: Natural Earth.
- Bloc membership: hand-made JSON.

## Conventions

- Repo-facing text (README, CHANGELOG, commits, comments) in English.
- Commit and push only when asked. No Claude attribution in commits.
- Remote (not created yet): public GitHub repo `matej-basic/dilemma-map`.
