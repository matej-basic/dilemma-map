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
- BACI licence terms for publishing derived aggregates: check before committing the trade JSON.
- Which BACI year to use: depends on the latest release available when the pipeline is built.
- Public name of the site and the exact subdomain: decide before deploy.
- Strategy-share chart form (stacked area or lines): decide when building the sandbox.

## Tasks

### Engine (headless)
- [ ] Scaffold Vite + TypeScript + Svelte project with Vitest
- [ ] Define core types: Country, Move, Strategy, Message, Graph, Weights, Config
- [ ] Implement a seeded random number generator used by the whole engine
- [ ] Implement an iterated game between two strategies with noise and the optional message phase
- [ ] Implement the starting strategies
  - [ ] Always C, Always D, Random
  - [ ] Tit-for-Tat, Generous TFT, Tit-for-Two-Tats
  - [ ] Grudger, Pavlov
  - [ ] TFT that apologises after its own noisy defection, using speak/hear
- [ ] Implement weight functions: equal, trade share, GDP ratio, all normalised per country
- [ ] Implement a generation: play every edge, weighted scores, imitation, mutation
- [ ] Write tests: TFT vs Always D, noise breaking TFT vs TFT, Generous TFT recovering, normalisation, reproducibility from a seed
- [ ] Add a Node script that runs generations on a toy graph and prints strategy shares

### Data pipeline
- [ ] Check the BACI licence for redistributing country-pair aggregates
- [ ] Write a script aggregating BACI to country-pair trade totals for one year
- [ ] Write a script fetching World Bank GDP for the same year
- [ ] Write a script producing country shapes and land-border pairs from Natural Earth
- [ ] Write blocs.json by hand for the seven blocs
- [ ] Reconcile country codes across all sources and list dropped countries
- [ ] Emit countries.json, trade.json, borders.json, blocs.json to public/data/

### Sandbox UI
- [ ] Run the engine in a Web Worker with a message protocol for config, step and results
- [ ] Draw the world map with d3-geo, countries coloured by strategy
- [ ] Draw trade-partner arcs on a canvas overlay
- [ ] Add controls: strategy per country and per bloc, graph, weight, k, noise, imitation, mutation, seed
- [ ] Add play, pause, step and reset
- [ ] Add the strategy-share chart over generations and per-bloc aggregates
- [ ] Add country hover and click details: partners, weights, score, strategy
- [ ] Serialise the configuration as a JSON preset and encode it in the URL

### Deploy
- [ ] Create the public GitHub repo and push
- [ ] Deploy to Vercel and point the chosen matejbasic.com subdomain at it as a DNS-only record
- [ ] Credit data sources on the site

### After v1
- [ ] Add tournament mode
- [ ] Write guided story chapters as presets plus text
- [ ] Design further communicating strategies
- [ ] Design bloc mechanics on top of communication
