# Noise experiment: which strategies take over the map

Date: 2026-11-22

## Question

How does the noise level (the probability ε that a move flips) change which strategies take over the world map, and how much cooperation survives? Where are the tipping points?

The starting point is the claim from Veritasium's prisoner's dilemma video: when moves can go wrong by accident, forgiving strategies do better than strict Tit-for-Tat.

## Setup

- Data: 219 countries, bilateral trade for 2024 from CEPII BACI release V202601 (HS17), aggregated to country pairs. GDP is not used, because the weights are trade shares.
- Engine defaults: trade top-8 graph (each country plays its 8 largest trade partners, edges are the union, so some countries have more than 8), trade-share weights normalised per country, payoffs T=5 R=3 P=1 S=0, 50 rounds per game, imitation probability 0.5, mutation 0.
- Start: every country gets one of the 9 strategies uniformly at random (seeded). Strategies: Always C, Always D, Random, Tit-for-Tat (TFT), Generous TFT (forgives a defection with probability 1/3), Tit-for-Two-Tats (TF2T), Grudger, Pavlov, and TFT with apology (says sorry after its own flipped move and forgives a partner who says sorry; it is the only strategy that uses the message phase).
- Dynamics per generation: every edge plays a 50-round game; a country's score is its trade-weighted mean payoff per round; then with probability 0.5 each country copies the strategy of its best-scoring neighbour, itself included (a tie keeps its own strategy).
- Stop rule: a run stops as "fixated" after the first generation in which all 219 countries play the same strategy (with mutation 0 that state is absorbing). Otherwise it stops at the cap of 300 generations ("capped"), and its winner is only the plurality strategy.
- Metrics: `coop_tail` is the mean edge cooperation rate (fraction of actual C moves) over the last 20 played generations of a run. "Coop at gen 300" is read from `timeseries.csv`: the mean over seeds of the cooperation in generation 300, with fixated runs carried forward at their final state. The two differ, see the note under the main table.
- Main grid: ε from 0 to 0.30 in steps of 0.01, seeds 1 to 50, so 1550 runs.
- Code: commit `2cc3938` with uncommitted changes (the sweep tools were not yet committed when the sweeps ran; `meta.json` records `dirty: true`). Node v24.21.0, 16 workers.

Intervals are 95% normal intervals of the mean over seeds (mean ± 1.96 standard errors).

## Results

### Main sweep (`experiments/noise.json`)

Wins count fixated runs only, out of 50 seeds. "Capped" runs hit 300 generations without fixating. Grudger and Always D winners at ε ≥ 0.02 are both defecting worlds; see the reference table below.

| noise | capped | Apology | Pavlov | GTFT | TFT | Grudger | AllD | other | coop_tail (95% CI) | coop at gen 300 | median gens to fixation |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 45 | 0 | 0 | 0 | 0 | 5 | 0 | 0 | 0.99 (0.98 to 1.00) | 1.00 | 15 |
| 0.01 | 2 | 35 | 11 | 1 | 1 | 0 | 0 | 0 | 0.86 (0.82 to 0.89) | 0.96 | 22 |
| 0.02 | 2 | 35 | 3 | 2 | 0 | 3 | 1 | 4 | 0.79 (0.74 to 0.83) | 0.92 | 20 |
| 0.03 | 2 | 43 | 1 | 2 | 0 | 2 | 0 | 0 | 0.73 (0.69 to 0.78) | 0.92 | 19.5 |
| 0.04 | 1 | 44 | 0 | 0 | 0 | 3 | 0 | 2 | 0.71 (0.67 to 0.75) | 0.92 | 16 |
| 0.05 | 3 | 42 | 0 | 1 | 1 | 0 | 1 | 2 | 0.69 (0.65 to 0.74) | 0.89 | 16 |
| 0.06 | 0 | 45 | 0 | 0 | 1 | 4 | 0 | 0 | 0.67 (0.62 to 0.72) | 0.87 | 16 |
| 0.07 | 2 | 45 | 0 | 1 | 0 | 1 | 0 | 1 | 0.69 (0.65 to 0.72) | 0.89 | 15 |
| 0.08 | 2 | 45 | 0 | 0 | 0 | 3 | 0 | 0 | 0.67 (0.63 to 0.71) | 0.87 | 16 |
| 0.09 | 1 | 45 | 0 | 0 | 0 | 2 | 1 | 1 | 0.66 (0.62 to 0.70) | 0.85 | 15 |
| 0.10 | 1 | 44 | 0 | 1 | 1 | 3 | 0 | 0 | 0.65 (0.60 to 0.69) | 0.85 | 15 |
| 0.11 | 0 | 47 | 0 | 0 | 0 | 2 | 1 | 0 | 0.62 (0.58 to 0.65) | 0.85 | 15 |
| 0.12 | 0 | 43 | 0 | 2 | 0 | 3 | 2 | 0 | 0.60 (0.56 to 0.65) | 0.80 | 16 |
| 0.13 | 2 | 40 | 0 | 0 | 0 | 6 | 2 | 0 | 0.58 (0.53 to 0.63) | 0.76 | 14.5 |
| 0.14 | 2 | 40 | 0 | 1 | 0 | 3 | 3 | 1 | 0.59 (0.54 to 0.63) | 0.77 | 15.5 |
| 0.15 | 1 | 39 | 0 | 0 | 1 | 4 | 4 | 1 | 0.56 (0.51 to 0.60) | 0.73 | 16 |
| 0.16 | 2 | 38 | 0 | 0 | 1 | 5 | 4 | 0 | 0.54 (0.49 to 0.58) | 0.71 | 16 |
| 0.17 | 1 | 37 | 0 | 0 | 0 | 10 | 2 | 0 | 0.51 (0.46 to 0.56) | 0.68 | 16 |
| 0.18 | 1 | 37 | 0 | 0 | 0 | 8 | 3 | 1 | 0.52 (0.47 to 0.56) | 0.68 | 16 |
| 0.19 | 1 | 33 | 0 | 0 | 2 | 11 | 1 | 2 | 0.50 (0.45 to 0.55) | 0.65 | 19 |
| 0.20 | 0 | 31 | 0 | 0 | 0 | 11 | 8 | 0 | 0.44 (0.39 to 0.49) | 0.58 | 19.5 |
| 0.21 | 0 | 30 | 0 | 0 | 0 | 13 | 7 | 0 | 0.44 (0.39 to 0.49) | 0.57 | 19 |
| 0.22 | 0 | 27 | 0 | 0 | 2 | 10 | 11 | 0 | 0.42 (0.37 to 0.46) | 0.54 | 21 |
| 0.23 | 1 | 26 | 0 | 0 | 1 | 10 | 12 | 0 | 0.42 (0.38 to 0.46) | 0.53 | 20 |
| 0.24 | 0 | 28 | 0 | 0 | 2 | 6 | 13 | 1 | 0.43 (0.39 to 0.47) | 0.56 | 20.5 |
| 0.25 | 0 | 26 | 0 | 0 | 0 | 8 | 15 | 1 | 0.42 (0.38 to 0.46) | 0.52 | 20.5 |
| 0.26 | 0 | 21 | 0 | 0 | 0 | 8 | 21 | 0 | 0.39 (0.35 to 0.43) | 0.47 | 22.5 |
| 0.27 | 0 | 17 | 0 | 0 | 0 | 12 | 21 | 0 | 0.37 (0.34 to 0.41) | 0.43 | 34 |
| 0.28 | 0 | 17 | 0 | 0 | 0 | 5 | 28 | 0 | 0.38 (0.35 to 0.42) | 0.43 | 33 |
| 0.29 | 0 | 15 | 0 | 0 | 0 | 8 | 27 | 0 | 0.37 (0.34 to 0.41) | 0.42 | 37 |
| 0.30 | 0 | 12 | 0 | 0 | 0 | 5 | 33 | 0 | 0.36 (0.33 to 0.39) | 0.40 | 46 |

Note on the two cooperation columns. Most runs fixate within 15 to 25 generations, which is shorter than the 20-generation tail window, so `coop_tail` of a fixated run averages over almost the whole run, including the mixed start. It therefore understates the cooperation of the world that is left at the end: at ε = 0.10 the tail mean is 0.65 while generation 300 shows 0.85. The cooperation chart from `plot_sweep.py` plots `coop_tail`. For "how much cooperation survives", read the gen-300 column.

### Reference: each strategy alone (`experiments/noise-mono.json`)

One strategy everywhere, one generation, 5 seeds. Cooperation rate:

| strategy | ε=0 | 0.05 | 0.10 | 0.15 | 0.20 | 0.25 | 0.30 |
|---|---|---|---|---|---|---|---|
| Always C | 1.00 | 0.95 | 0.90 | 0.85 | 0.80 | 0.75 | 0.70 |
| TFT + apology | 1.00 | 0.95 | 0.90 | 0.85 | 0.80 | 0.75 | 0.70 |
| TF2T | 1.00 | 0.95 | 0.89 | 0.83 | 0.76 | 0.70 | 0.65 |
| Generous TFT | 1.00 | 0.88 | 0.79 | 0.72 | 0.67 | 0.63 | 0.59 |
| Pavlov | 1.00 | 0.87 | 0.76 | 0.67 | 0.61 | 0.57 | 0.54 |
| TFT | 1.00 | 0.59 | 0.54 | 0.52 | 0.51 | 0.51 | 0.50 |
| Random | 0.50 | 0.50 | 0.50 | 0.50 | 0.50 | 0.50 | 0.50 |
| Grudger | 1.00 | 0.24 | 0.19 | 0.21 | 0.24 | 0.28 | 0.32 |
| Always D | 0.00 | 0.05 | 0.10 | 0.15 | 0.20 | 0.25 | 0.30 |

A world of apologising TFT behaves exactly like Always C (cooperation 1 − ε, the same score): every defection among them is a flipped move, it is apologised for at once and forgiven, so nobody ever intends to defect. A world of Grudger under noise is nearly as bad as Always D, because within 50 rounds a single flip almost always starts permanent mutual defection. In the main sweep, runs won by Grudger at ε between 0.04 and 0.30 had `coop_tail` between 0.16 and 0.41.

### Regimes and tipping points

1. ε = 0, frozen. 45 of 50 runs hit the cap without fixating, and all 45 end with every edge cooperating (`coop_tail` = 1.00). Once Always D and Random are gone, every remaining strategy is nice, all pairs score R = 3 every round, every country's score is exactly 3, and the tie rule keeps everyone's strategy. The cap check confirms this: the 45 runs have identical shares at generation 300 and at generation 1000. The frozen map is mostly Grudger: it is the plurality in 31 of the 45, with a mean final share of 0.68. The other 5 runs fixated on Grudger.
2. ε = 0.001 to about 0.012, apology plus Pavlov. Any noise at all breaks the ties. At ε = 0.001 all 50 runs fixate (none capped) and the apology strategy wins 36. Pavlov is the second winner in this band: 3 to 16 wins per level, most at ε = 0.004 to 0.008 (12 to 16 wins). Cooperation at generation 300 stays at 0.93 to 1.00.
3. ε ≈ 0.013 to 0.12, apology dominates. Pavlov drops to 0 to 7 wins from ε = 0.013 and to 0 from ε = 0.04. The apology strategy wins 35 to 47 of 50 runs per level from 0.01 to 0.12. Defecting outcomes (fixation on Grudger or Always D) appear at 4 to 9 per level from ε = 0.013 in the fine grid, and at 0 to 5 per level in the main grid up to 0.12. Cooperation at generation 300 falls from 0.96 (ε = 0.01) to 0.80 (ε = 0.12), close to the 1 − ε of an all-apology world.
4. ε ≈ 0.13 to 0.25, gradual erosion. Apology wins fall from 40 to 26; Grudger plus Always D wins rise from 8 (ε = 0.13) to 19 to 23 (ε = 0.20 to 0.25). Cooperation at generation 300 falls from 0.76 to 0.52.
5. ε ≥ 0.26, defection wins. Grudger plus Always D first win more than half the runs at ε = 0.26 (29 of 50) and reach 38 of 50 at ε = 0.30. In the high-noise check (30 seeds) the apology strategy still wins 5 of 30 at ε = 0.32 and 2 of 30 at 0.34, and none from 0.36 to 0.48, where every run ends in Always D or Grudger (one run at ε = 0.46 is capped with Always D as plurality). At ε = 0.50 moves are pure coin flips, strategies no longer matter, and the winners are scattered over all strategies (cooperation 0.50), as expected.

Only the first tipping point is sharp (from 45 of 50 frozen at ε = 0 to 0 of 50 at ε = 0.001). The move from cooperation to defection is gradual: it runs from about ε = 0.13 to 0.36, and the 50-50 point sits near ε = 0.26.

Plain Tit-for-Tat never takes over: it fixates in at most 2 of 50 runs at any ε > 0 in the main sweep (at ε = 0.19 it is also the plurality of one capped run, so 3 of 50 lead with TFT there). Its own world collapses fast (cooperation 0.59 at ε = 0.05), and a single flip between two TFT players starts an echo of alternating defections.

The outcome is decided early. Median generations to fixation are 14.5 to 22.5 for ε from 0.01 to 0.26 and 33 to 46 above that. With imitation of the best neighbour, whatever scores best in the first few generations of the random mix spreads.

## Robustness

### Without the apology strategy (`experiments/noise-no-apology.json`)

Same grid and seeds, `tft-apology` removed from the random start (8 strategies).

| noise | capped | GTFT | Pavlov | TF2T | TFT | Grudger | AllD | other | coop_tail (95% CI) | coop at gen 300 | median gens to fixation |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 43 | 0 | 0 | 0 | 1 | 6 | 0 | 0 | 0.98 (0.96 to 1.00) | 1.00 | 12 |
| 0.01 | 3 | 18 | 16 | 7 | 0 | 5 | 1 | 0 | 0.89 (0.84 to 0.93) | 0.92 | 41 |
| 0.02 | 3 | 21 | 2 | 7 | 1 | 12 | 3 | 1 | 0.71 (0.64 to 0.79) | 0.75 | 48 |
| 0.03 | 7 | 16 | 2 | 6 | 1 | 13 | 3 | 2 | 0.66 (0.58 to 0.74) | 0.69 | 43 |
| 0.04 | 8 | 24 | 1 | 1 | 1 | 11 | 0 | 4 | 0.70 (0.63 to 0.78) | 0.73 | 42 |
| 0.05 | 9 | 13 | 1 | 6 | 4 | 9 | 3 | 5 | 0.59 (0.52 to 0.67) | 0.65 | 38 |
| 0.06 | 9 | 13 | 1 | 4 | 4 | 14 | 1 | 4 | 0.55 (0.48 to 0.63) | 0.58 | 32 |
| 0.07 | 8 | 18 | 0 | 4 | 3 | 8 | 4 | 5 | 0.57 (0.49 to 0.64) | 0.61 | 36.5 |
| 0.08 | 9 | 11 | 0 | 2 | 3 | 14 | 4 | 7 | 0.49 (0.41 to 0.57) | 0.52 | 41 |
| 0.09 | 12 | 16 | 1 | 2 | 2 | 12 | 3 | 2 | 0.56 (0.48 to 0.63) | 0.58 | 38.5 |
| 0.10 | 6 | 18 | 1 | 5 | 3 | 15 | 0 | 2 | 0.55 (0.48 to 0.62) | 0.60 | 39.5 |
| 0.11 | 7 | 14 | 0 | 1 | 3 | 16 | 6 | 3 | 0.46 (0.38 to 0.53) | 0.47 | 34 |
| 0.12 | 7 | 14 | 1 | 1 | 1 | 19 | 4 | 3 | 0.45 (0.38 to 0.52) | 0.45 | 38 |
| 0.13 | 12 | 6 | 0 | 3 | 2 | 21 | 6 | 0 | 0.41 (0.34 to 0.48) | 0.43 | 24.5 |
| 0.14 | 7 | 8 | 0 | 2 | 4 | 23 | 6 | 0 | 0.40 (0.33 to 0.47) | 0.40 | 30 |
| 0.15 | 6 | 6 | 0 | 2 | 6 | 24 | 5 | 1 | 0.37 (0.31 to 0.43) | 0.39 | 30.5 |
| 0.16 | 10 | 3 | 0 | 5 | 5 | 16 | 10 | 1 | 0.37 (0.31 to 0.43) | 0.42 | 26 |
| 0.17 | 10 | 4 | 1 | 1 | 1 | 23 | 10 | 0 | 0.36 (0.30 to 0.42) | 0.37 | 32 |
| 0.18 | 3 | 1 | 1 | 3 | 4 | 22 | 16 | 0 | 0.29 (0.25 to 0.33) | 0.31 | 30 |
| 0.19 | 10 | 0 | 0 | 5 | 4 | 20 | 11 | 0 | 0.35 (0.30 to 0.40) | 0.38 | 32.5 |
| 0.20 | 7 | 0 | 0 | 3 | 5 | 20 | 15 | 0 | 0.31 (0.27 to 0.35) | 0.34 | 36 |
| 0.21 | 8 | 0 | 0 | 2 | 4 | 17 | 19 | 0 | 0.32 (0.28 to 0.36) | 0.33 | 44.5 |
| 0.22 | 4 | 0 | 0 | 4 | 2 | 18 | 22 | 0 | 0.30 (0.27 to 0.34) | 0.31 | 34 |
| 0.23 | 0 | 0 | 0 | 3 | 4 | 15 | 28 | 0 | 0.28 (0.26 to 0.31) | 0.29 | 37 |
| 0.24 | 0 | 0 | 0 | 0 | 3 | 21 | 26 | 0 | 0.27 (0.26 to 0.29) | 0.27 | 42.5 |
| 0.25 | 0 | 0 | 0 | 1 | 3 | 16 | 30 | 0 | 0.28 (0.26 to 0.30) | 0.28 | 54.5 |
| 0.26 | 0 | 0 | 0 | 0 | 0 | 14 | 36 | 0 | 0.27 (0.27 to 0.27) | 0.27 | 43.5 |
| 0.27 | 0 | 0 | 0 | 0 | 0 | 7 | 43 | 0 | 0.28 (0.27 to 0.28) | 0.27 | 46 |
| 0.28 | 0 | 0 | 0 | 0 | 0 | 5 | 45 | 0 | 0.29 (0.28 to 0.29) | 0.28 | 46 |
| 0.29 | 0 | 0 | 0 | 0 | 0 | 9 | 41 | 0 | 0.30 (0.30 to 0.30) | 0.29 | 48.5 |
| 0.30 | 0 | 0 | 0 | 0 | 0 | 5 | 45 | 0 | 0.31 (0.30 to 0.31) | 0.30 | 50.5 |

Without the apology, no single strategy takes its place. Generous TFT is the most frequent winner from ε = 0.02 to 0.10, but with only 11 to 24 of 50 runs per level, never a majority. Pavlov competes only at ε = 0.01 (16 wins, against 18 for Generous TFT) and wins at most 2 per level from 0.02 on. TF2T wins 0 to 7 per level up to ε = 0.25.

The cooperative regime is much narrower. Grudger plus Always D wins reach 11 to 18 per level already at ε = 0.02 to 0.10, pass half the runs at ε = 0.13 (27 of 50), and take all 50 from ε = 0.26. Cooperation at generation 300 is 0.92 at ε = 0.01 and 0.75 at ε = 0.02 (0.96 and 0.92 with the apology strategy present), 0.60 at ε = 0.10 (0.85 with apology), and equal to ε itself from about ε = 0.23, which is the cooperation of an all-defect world.

Runs also mix for longer: median generations to fixation are 24 to 55, and 3 to 12 runs per level between ε = 0.01 and 0.22 reach the 300-generation cap (208 capped runs in total, plurality TF2T in 102 of them, TFT in 36, Grudger in 40). These capped runs keep a high `coop_tail` (median 0.81), so they are long-lived cooperative mixtures rather than defecting ones. The cap check below was only run for the main configuration, so it is not known whether these would fixate later.

Plain TFT again never leads: at most 6 of 50 wins per level.

### Finer grid near zero (`experiments/noise-fine.json`)

ε from 0 to 0.02 in steps of 0.001, 50 seeds. Columns are wins out of 50.

| noise | capped | Apology | Pavlov | TF2T | GTFT | Grudger + AllD | coop at gen 300 | median gens to fixation |
|---|---|---|---|---|---|---|---|---|
| 0 | 45 | 0 | 0 | 0 | 0 | 5 | 1.00 | 15 |
| 0.001 | 0 | 36 | 3 | 6 | 1 | 2 | 1.00 | 27.5 |
| 0.002 | 1 | 31 | 8 | 6 | 3 | 1 | 0.98 | 28 |
| 0.003 | 2 | 35 | 8 | 3 | 1 | 1 | 0.98 | 26 |
| 0.004 | 0 | 30 | 12 | 5 | 2 | 0 | 0.99 | 25.5 |
| 0.005 | 2 | 26 | 14 | 3 | 3 | 1 | 0.97 | 22 |
| 0.006 | 0 | 31 | 14 | 3 | 1 | 1 | 0.99 | 23 |
| 0.007 | 1 | 29 | 14 | 2 | 3 | 1 | 0.98 | 25 |
| 0.008 | 1 | 26 | 16 | 1 | 4 | 2 | 0.96 | 24 |
| 0.009 | 2 | 30 | 8 | 2 | 6 | 2 | 0.93 | 23.5 |
| 0.010 | 2 | 35 | 11 | 0 | 1 | 0 | 0.96 | 22 |
| 0.011 | 3 | 33 | 6 | 1 | 5 | 2 | 0.94 | 22 |
| 0.012 | 2 | 32 | 13 | 0 | 1 | 2 | 0.95 | 26 |
| 0.013 | 1 | 28 | 7 | 3 | 3 | 8 | 0.89 | 23 |
| 0.014 | 2 | 28 | 6 | 3 | 2 | 9 | 0.88 | 24.5 |
| 0.015 | 4 | 30 | 2 | 3 | 3 | 8 | 0.85 | 25 |
| 0.016 | 1 | 34 | 3 | 3 | 1 | 7 | 0.91 | 22 |
| 0.017 | 0 | 35 | 4 | 3 | 3 | 5 | 0.93 | 21 |
| 0.018 | 3 | 36 | 0 | 2 | 2 | 7 | 0.90 | 20 |
| 0.019 | 2 | 34 | 1 | 3 | 0 | 8 | 0.86 | 21 |
| 0.020 | 2 | 35 | 3 | 3 | 2 | 4 | 0.92 | 20 |

The jump from frozen to fixating happens between 0 and 0.001, below the resolution of this grid. The Pavlov band (up to about ε = 0.012) and the first defecting outcomes (from about ε = 0.013) are visible, but both move in steps that are within the seed-to-seed spread described next.

### Seed count (`experiments/noise-seeds.json`)

100 seeds at seven noise levels. Seeds 1 to 50 reproduce the main sweep exactly (all 350 rows identical), which also confirms the runs are deterministic. Comparing the two halves:

| noise | seeds | Apology | AllD | Grudger | Pavlov | capped | coop_tail (95% CI) |
|---|---|---|---|---|---|---|---|
| 0 | 1 to 50 | 0 | 0 | 5 | 0 | 45 | 0.99 ± 0.01 |
| 0 | 51 to 100 | 0 | 0 | 6 | 0 | 44 | 0.99 ± 0.01 |
| 0.01 | 1 to 50 | 35 | 0 | 0 | 11 | 2 | 0.86 ± 0.04 |
| 0.01 | 51 to 100 | 34 | 0 | 0 | 10 | 2 | 0.88 ± 0.04 |
| 0.05 | 1 to 50 | 42 | 1 | 0 | 0 | 3 | 0.69 ± 0.04 |
| 0.05 | 51 to 100 | 42 | 0 | 6 | 0 | 1 | 0.66 ± 0.05 |
| 0.10 | 1 to 50 | 44 | 0 | 3 | 0 | 1 | 0.65 ± 0.04 |
| 0.10 | 51 to 100 | 42 | 2 | 1 | 0 | 1 | 0.64 ± 0.04 |
| 0.20 | 1 to 50 | 31 | 8 | 11 | 0 | 0 | 0.44 ± 0.05 |
| 0.20 | 51 to 100 | 32 | 9 | 8 | 0 | 0 | 0.46 ± 0.05 |
| 0.25 | 1 to 50 | 26 | 15 | 8 | 0 | 0 | 0.42 ± 0.04 |
| 0.25 | 51 to 100 | 18 | 20 | 12 | 0 | 0 | 0.37 ± 0.04 |
| 0.30 | 1 to 50 | 12 | 33 | 5 | 0 | 0 | 0.36 ± 0.03 |
| 0.30 | 51 to 100 | 10 | 34 | 6 | 0 | 0 | 0.35 ± 0.02 |

The halves agree on the winner and on cooperation within the intervals at every level except ε = 0.25, which sits next to the 50-50 point: there the apology strategy wins 26 of the first 50 and 18 of the second, and the defecting strategies 23 and 32. Single-level winner counts move by up to about 8 of 50 between seed sets, so the regime boundaries above should be read to about ±0.02 in ε, and the 50-50 point as roughly ε = 0.24 to 0.27.

### Generation cap (`experiments/noise-cap.json`)

maxGenerations 1000 instead of 300, at ε = 0, 0.005, 0.01, 0.02, 50 seeds. All 101 runs that fixated within 300 generations at ε = 0, 0.01 and 0.02 fixate at the same generation with the same winner. Of the 49 runs capped at 300 in the main sweep at those levels:

- ε = 0: all 45 are still capped at 1000 with unchanged shares (fully frozen).
- ε = 0.01, seed 30: Always D held 0.89 of the map and Pavlov 0.11 at generation 300; Always D fixates at generation 345.
- ε = 0.01 seed 11, ε = 0.02 seeds 11 and 28: TFT and TF2T mixtures (TF2T 0.78 to 0.87) that are still mixed at generation 1000, with `coop_tail` 0.96 to 0.98.

The latest fixation at ε = 0.005 was generation 67. The 300 cap changes at most one outcome per level in this range.

## Limitations

- One data year (2024) and one network (trade top-8 with trade-share weights). Borders, other k values, equal or GDP weights, and other payoffs or round counts were not tested.
- The update rule is deterministic imitation of the best-scoring neighbour with probability 0.5 and no mutation. This rule spreads early leaders fast (median fixation 14.5 to 22.5 generations for ε up to 0.26), so results depend on the random start of each seed. Rules such as proportional imitation, or a small mutation rate that would let strategies re-enter, may give different maps.
- With mutation 0 a strategy that disappears never comes back, so a "winner" here means "survived the first few dozen generations", not evolutionary stability.
- At ε = 0 the result is mostly a frozen mixture caused by exact score ties, not a winner. The plurality there (Grudger in 31 of 45) is an artefact of the tie rule.
- The apology strategy has two advantages that plain strategies lack: it knows when its own move was flipped (it compares intended and actual move), and its message is never lost or faked. Under those assumptions an all-apology world cooperates as much as Always C. Remove it and the cooperative regime shrinks from ε ≈ 0.25 to about ε ≈ 0.12, and no plain forgiving strategy dominates.
- Generous TFT uses one fixed forgiveness probability (1/3, from the default payoffs). Other values were not tested.
- 50 rounds per game: a strategy such as Grudger is judged over a short horizon in which one flip ruins a relationship.
- `coop_tail` mixes the transient into the measure for runs that fixate within 20 generations, see the note under the main table. Intervals are given only for `coop_tail`; the gen-300 numbers come from the seed-averaged timeseries and have no interval.
- The no-apology sweep has 208 runs capped at 300 generations whose eventual outcome is unknown; the cap check covered only the main configuration.
- In the charts written by `plot_sweep.py` the x-axis tick labels overlap when there are 31 noise values. This is cosmetic and does not affect the data.

## Reproduce

From the repository root, with the data in `public/data/`:

```sh
npm run sweep -- experiments/noise.json --workers 16
npm run sweep -- experiments/noise-no-apology.json --workers 16
npm run sweep -- experiments/noise-fine.json --workers 16
npm run sweep -- experiments/noise-high.json --workers 16
npm run sweep -- experiments/noise-mono.json --workers 16
npm run sweep -- experiments/noise-seeds.json --workers 16
npm run sweep -- experiments/noise-cap.json --workers 16

uv run --with matplotlib --with pandas python -I scripts/plot_sweep.py experiments/out/noise --values 0,0.01,0.1,0.2,0.26,0.3
uv run --with matplotlib --with pandas python -I scripts/plot_sweep.py experiments/out/noise-no-apology --values 0,0.01,0.05,0.15,0.22,0.3
uv run --with matplotlib --with pandas python -I scripts/plot_sweep.py experiments/out/noise-fine --values 0,0.001,0.005,0.01
```

Wall times on this machine (18 cores, 16 workers): noise 47 s (1550 runs), noise-no-apology 95 s (1550), noise-fine 38 s (1050), noise-high 19 s (330), noise-mono 1 s (315), noise-seeds 33 s (700), noise-cap 39 s (200).

The charts land in `experiments/out/<name>/`: `winners.png`, `final_shares.png`, `cooperation.png` and `timeseries_<noise>.png`. They are not committed; regenerate them with the commands above.

Single runs can be replayed with the headless CLI, for example:

```sh
npx tsx scripts/sim.ts --data public/data --seed 1 --noise 0.2 --gens 43
```

This one reproduces the `runs.csv` row for ε = 0.2, seed 1: Always D fixates at generation 42 (one Grudger country is left at generation 41).
