---
board: active
---
# Plan: dilemma-map, iterated prisoner's dilemma between countries

Date: 2026-11-22
Source: grilling session on 2026-11-22 (no brainstorm log)

## Decisions
- Purpose is an explorable explainer, a fun project: not a paper, so no research-paper process.
- Countries shape the game (graph) and its stakes (weights): otherwise they would only be decoration.
- Every pairwise game is a symmetric PD; asymmetry comes only from per-pair weights: keeps classic strategies and the video's lessons valid.
- Default weight is bilateral trade as a share of i's trade, with equal and GDP weights in a dropdown: trade is what states actually risk, and the comparison is cheap to offer.
- Weights are normalised per country to sum to 1: otherwise big economies always look more successful and everyone imitates them.
- One year of data, no time series: enough for the explainer.
- Default graph is each country's top k trade partners (k = 8), drawn as arcs; land borders in a dropdown: islands get partners, and graph and weights share one data source.
- Evolution on the graph is built first, tournament mode second from the same engine: evolution is the reason to have a map.
- Noise slider from v1: central to the forgiveness argument.
- Strategies are TypeScript modules with per-relationship state and optional speak/hear hooks; no in-browser editor in v1: the hooks leave room for communication strategies, while an editor needs a sandbox.
- Blocs (EU, NATO, ASEAN, BRICS, African Union, Mercosur, GCC) are labels, aggregates and scenario setup only: bloc mechanics fit better once communication exists.
- Stack is Vite + TypeScript + Svelte, d3-geo with a canvas arc layer, engine in a Web Worker, Python data scripts, Vercel on a matejbasic.com subdomain: static, light, and the engine stays framework-free and testable.
- Repo lives at ~/git/dilemma-map, outside science/; remote will be public matej-basic/dilemma-map: not a research project, and meant to be shared.
- Sandbox first, guided story chapters later; presets are JSON and encoded in the URL: chapters then become presets plus text.
- Defaults: payoffs T=5 R=3 P=1 S=0, 50 rounds per game, imitation probability 0.5, mutation 0, noise 0, seeded random initial strategies: Axelrod's values and reproducible runs.

## Still open
- BACI licence terms for publishing derived aggregates: resolved 2026-11-22, Etalab Open Licence 2.0 allows it with attribution (see scripts/README.md).
- Which BACI year to use: resolved 2026-11-22, release V202601 (HS17), year 2024.
- Subdomain: resolved 2026-11-22, dilemma.matejbasic.com. Public site name still open.
- Strategy-share chart form: resolved 2026-11-22, stacked area as the timeline dock.
- Historical scenarios (Cold War arms race first): need historical borders and blocs (e.g. CShapes for the USSR, Warsaw Pact membership) and a payoff framing such as military spending; decide after v2.

## Tasks

### Engine (headless)
- [x] Scaffold Vite + TypeScript + Svelte project with Vitest (2026-11-22)
- [x] Define core types: Country, Move, Strategy, Message, Graph, Weights, Config (2026-11-22)
- [x] Implement a seeded random number generator used by the whole engine (2026-11-22)
- [x] Implement an iterated game between two strategies with noise and the optional message phase (2026-11-22)
- [x] Implement the starting strategies (2026-11-22)
  - [x] Always C, Always D, Random (2026-11-22)
  - [x] Tit-for-Tat, Generous TFT, Tit-for-Two-Tats (2026-11-22)
  - [x] Grudger, Pavlov (2026-11-22)
  - [x] TFT that apologises after its own noisy defection, using speak/hear (2026-11-22)
- [x] Implement weight functions: equal, trade share, GDP ratio, all normalised per country (2026-11-22)
- [x] Implement a generation: play every edge, weighted scores, imitation, mutation (2026-11-22)
- [x] Write tests: TFT vs Always D, noise breaking TFT vs TFT, Generous TFT recovering, normalisation, reproducibility from a seed (2026-11-22)
- [x] Add a Node script that runs generations on a toy graph and prints strategy shares (2026-11-22)

### Data pipeline
- [x] Check the BACI licence for redistributing country-pair aggregates (2026-11-22)
- [x] Write a script aggregating BACI to country-pair trade totals for one year (2026-11-22)
- [x] Write a script fetching World Bank GDP for the same year (2026-11-22)
- [x] Write a script producing country shapes and land-border pairs from Natural Earth (2026-11-22)
- [x] Write blocs.json by hand for the seven blocs (2026-11-22)
- [x] Reconcile country codes across all sources and list dropped countries (2026-11-22)
- [x] Emit countries.json, trade.json, borders.json, blocs.json to public/data/ (2026-11-22)

### Sandbox UI
- [x] Run the engine in a Web Worker with a message protocol for config, step and results (2026-11-22)
- [x] Draw the world map with d3-geo, countries coloured by strategy (2026-11-22)
- [x] Draw trade-partner arcs on a canvas overlay (2026-11-22)
- [x] Add controls: strategy per country and per bloc, graph, weight, k, noise, imitation, mutation, seed (2026-11-22)
- [x] Add play, pause, step and reset (2026-11-22)
- [x] Add the strategy-share chart over generations and per-bloc aggregates (2026-11-22)
- [x] Add country hover and click details: partners, weights, score, strategy (2026-11-22)
- [x] Serialise the configuration as a JSON preset and encode it in the URL (2026-11-22)
- [x] Add map zoom and pan (2026-11-22)
- [x] Add a paint tool to set any country's strategy from the start or mid-run (2026-11-22)
- [x] Apply the situation-room visual design (2026-11-22)
- [x] Apply the timeline dock layout with generation replay (2026-11-22)

### Deploy
- [x] Create the public GitHub repo and push (2026-11-22)
- [x] Deploy to Vercel at dilemma-map.vercel.app (2026-11-22)
- [x] Point dilemma.matejbasic.com at Vercel as a DNS-only record (2026-11-22)
- [x] Credit data sources on the site (2026-11-22)

### After v1
- [ ] Add tournament mode
- [ ] Write guided story chapters as presets plus text
- [ ] Design further communicating strategies
- [ ] Design bloc mechanics on top of communication
- [ ] Design historical scenario chapters, starting with the Cold War nuclear arms race
