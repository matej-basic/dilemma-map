"""
Charts for a sweep output directory written by scripts/sweep.ts.

  uv run --with matplotlib --with pandas python -I scripts/plot_sweep.py experiments/out/<name> \
      [--x noise] [--values 0,0.02,0.05,0.1]

Writes final_shares, winners, cooperation and timeseries_<value> as PNG (2x) and SVG into the same
directory. With a 1-D grid the grid key is x. With a 2-D grid --x is required and the other key
becomes small multiples (cooperation: one line per value). Strategy colours and names are read from
src/lib/colors.ts (STRATEGY_COLORS, STRATEGY_SHORT), so the charts match the map.
"""
import argparse
import json
import re
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
# The strategy colours were validated against the map sea, so the charts use the same dark surface.
SURFACE, INK, INK2, GRID = "#173538", "#e6efec", "#a9bdb7", "#2b4a4c"
# Series colours for the "other key" lines in cooperation.png (not strategy identities).
LINE_COLORS = ["#4ad4da", "#e0b43a", "#d97a63", "#b399fc", "#b7ca56", "#6cc6ff"]
PNG_DPI = 200  # 2x of matplotlib's 100 dpi


def read_colors():
    """Parse STRATEGY_COLORS and STRATEGY_SHORT out of src/lib/colors.ts."""
    src = (ROOT / "src/lib/colors.ts").read_text()

    def block(name):
        m = re.search(rf"export const {name}[^=]*=\s*\{{(.*?)\n\}}", src, re.S)
        return dict(re.findall(r"'?([\w-]+)'?:\s*'([^']+)'", m.group(1)))

    return block("STRATEGY_COLORS"), block("STRATEGY_SHORT")


COLORS, NAMES = read_colors()


def style():
    plt.rcParams.update({
        "figure.facecolor": SURFACE, "axes.facecolor": SURFACE, "savefig.facecolor": SURFACE,
        "text.color": INK, "axes.labelcolor": INK2, "xtick.color": INK2, "ytick.color": INK2,
        "axes.edgecolor": GRID, "axes.grid": True, "grid.color": GRID, "grid.linewidth": 0.6,
        "axes.axisbelow": True, "axes.spines.top": False, "axes.spines.right": False, "font.size": 10,
        "axes.titlesize": 11, "legend.frameon": False, "legend.labelcolor": INK,
    })


def save(fig, out, name):
    fig.savefig(out / f"{name}.png", dpi=PNG_DPI)
    fig.savefig(out / f"{name}.svg")
    plt.close(fig)
    print(f"wrote {out / name}.png")


def title(fig, main, sub):
    fig.suptitle(main, x=0.01, ha="left", fontsize=13, fontweight="bold", y=0.995)
    fig.text(0.01, 0.955, sub, ha="left", va="top", color=INK2, fontsize=9)


def legend(fig, ax, ids):
    handles = [plt.Rectangle((0, 0), 1, 1, color=COLORS.get(i, "#8fa39c")) for i in ids]
    labels = [NAMES.get(i, i) for i in ids]
    fig.legend(handles, labels, loc="lower center", ncol=min(len(ids), 5), fontsize=8.5,
               bbox_to_anchor=(0.5, 0.0), columnspacing=1.2, handlelength=1.0)


def fmt(v):
    return f"{v:g}" if isinstance(v, (int, float, np.number)) else str(v)


def xpos(values):
    """Numeric grid values plot at their value, anything else at 0..n-1 with labels."""
    numeric = all(isinstance(v, (int, float, np.number)) and not isinstance(v, bool) for v in values)
    return (list(values), True) if numeric else (list(range(len(values))), False)


def split_facets(df, x, other):
    if other is None:
        return [(None, df)]
    return [(v, df[df[other] == v]) for v in sorted(df[other].unique(), key=lambda t: (str(type(t)), t))]


def facet_axes(n, sharey=True, h=3.6, w=4.6):
    fig, axes = plt.subplots(1, n, figsize=(w * n + 0.6, h + 1.4), sharey=sharey, squeeze=False)
    fig.subplots_adjust(top=0.80, bottom=0.26, left=0.5 / (4.6 * n + 0.6) + 0.04, right=0.99, wspace=0.12)
    return fig, axes[0]


def to_grid_values(series):
    return [v.item() if hasattr(v, "item") else v for v in series]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out_dir")
    ap.add_argument("--x", help="grid key for the x axis (required with a 2-D grid)")
    ap.add_argument("--values", help="comma-separated x values for timeseries_<value> charts")
    a = ap.parse_args()
    out = Path(a.out_dir)
    meta = json.loads((out / "meta.json").read_text())
    keys = meta["gridKeys"]
    sids = meta["strategyIds"]
    runs = pd.read_csv(out / "runs.csv")
    if len(keys) == 0:
        sys.exit("The grid is empty: nothing to plot against. Add a grid key to the spec.")
    if len(keys) > 2:
        sys.exit(f"Plots support 1-D or 2-D grids, this one has {len(keys)} keys: {keys}")
    x = a.x or (keys[0] if len(keys) == 1 else None)
    if x is None:
        sys.exit(f"The grid is 2-D {keys}: pass --x <key>.")
    if x not in keys:
        sys.exit(f"--x {x} is not a grid key {keys}.")
    other = next((k for k in keys if k != x), None)
    xs = sorted(runs[x].unique(), key=lambda t: (str(type(t)), t))
    xs = to_grid_values(xs)
    n_seeds = int(runs.groupby(keys).size().min())
    style()
    shown = [s for s in sids if runs[f"share_{s}"].max() > 0]
    sub_base = f"mean over {n_seeds} seeds per setting, {meta['spec']['maxGenerations']} generations max"
    desc = meta["spec"].get("description") or ""

    # final_shares: stacked area (numeric x) or stacked bars (categorical x) of mean final shares
    facets = split_facets(runs, x, other)
    fig, axes = facet_axes(len(facets))
    pos, numeric = xpos(xs)
    for ax, (fv, d) in zip(axes, facets):
        m = d.groupby(x)[[f"share_{s}" for s in shown]].mean().reindex(xs)
        ys = [m[f"share_{s}"].to_numpy() for s in shown]
        if numeric and len(xs) > 1:
            ax.stackplot(pos, ys, colors=[COLORS[s] for s in shown], edgecolor=SURFACE, linewidth=1)
        else:
            bottom = np.zeros(len(xs))
            for s, y in zip(shown, ys):
                ax.bar(pos, y, bottom=bottom, color=COLORS[s], edgecolor=SURFACE, linewidth=1.5, width=0.7)
                bottom += y
        ax.set_xticks(pos, [fmt(v) for v in xs])
        ax.set_ylim(0, 1)
        ax.set_xlabel(x)
        if fv is not None:
            ax.set_title(f"{other} = {fmt(fv)}", loc="left", color=INK2)
    axes[0].set_ylabel("share of countries at the end")
    title(fig, "Final strategy shares", sub_base)
    legend(fig, axes[0], shown)
    save(fig, out, "final_shares")

    # winners: fraction of seeds per winning strategy; hatched part = run hit the generation cap
    fig, axes = facet_axes(len(facets))
    wins = [s for s in sids if (runs["winner"] == s).any()]
    for ax, (fv, d) in zip(axes, facets):
        bottom = np.zeros(len(xs))
        for s in wins:
            fix = np.array([((d[x] == v) & (d.winner == s) & (d.stop == "fixated")).sum() / max((d[x] == v).sum(), 1) for v in xs])
            cap = np.array([((d[x] == v) & (d.winner == s) & (d.stop == "max")).sum() / max((d[x] == v).sum(), 1) for v in xs])
            idx = range(len(xs))
            ax.bar(idx, fix, bottom=bottom, color=COLORS[s], edgecolor=SURFACE, linewidth=1.5, width=0.7)
            ax.bar(idx, cap, bottom=bottom + fix, color=COLORS[s], edgecolor=SURFACE, linewidth=1.5, width=0.7,
                   hatch="////", alpha=0.55)
            bottom += fix + cap
        ax.set_xticks(list(range(len(xs))), [fmt(v) for v in xs])
        ax.set_ylim(0, 1)
        ax.set_xlabel(x)
        if fv is not None:
            ax.set_title(f"{other} = {fmt(fv)}", loc="left", color=INK2)
    axes[0].set_ylabel("fraction of seeds")
    title(fig, "Winning strategy", f"{sub_base}\nSolid: fixated. Hatched: hit the cap, plurality shown")
    legend(fig, axes[0], wins)
    save(fig, out, "winners")

    # cooperation: mean coop_tail with a bootstrap 95% interval across seeds
    rng = np.random.default_rng(0)

    def boot(v, n=2000):
        v = v[~np.isnan(v)]
        if len(v) == 0:
            return np.nan, np.nan, np.nan
        means = rng.choice(v, (n, len(v))).mean(axis=1)
        return v.mean(), *np.percentile(means, [2.5, 97.5])

    fig, ax = plt.subplots(figsize=(7.2, 5.0))
    fig.subplots_adjust(top=0.82, bottom=0.2, left=0.09, right=0.97)
    lines = split_facets(runs, x, other)
    for i, (fv, d) in enumerate(lines):
        stats = np.array([boot(d.loc[d[x] == v, "coop_tail"].to_numpy(dtype=float)) for v in xs])
        col = LINE_COLORS[i % len(LINE_COLORS)]
        ax.fill_between(pos, stats[:, 1], stats[:, 2], color=col, alpha=0.22, linewidth=0)
        ax.plot(pos, stats[:, 0], color=col, linewidth=2, marker="o", markersize=7,
                markeredgecolor=SURFACE, markeredgewidth=2, label=None if fv is None else f"{other} = {fmt(fv)}")
    ax.set_xticks(pos, [fmt(v) for v in xs])
    ax.set_xlabel(x)
    ax.set_ylabel(f"cooperation rate, last {meta['spec']['tailWindow']} generations")
    ax.set_ylim(0, 1.02)
    if other is not None:
        ax.legend(loc="lower left", fontsize=9)
    title(fig, "Cooperation", f"Mean edge cooperation rate over the tail window, {n_seeds} seeds per setting")
    fig.text(0.01, 0.02, "Line: mean across seeds. Band: 95% bootstrap interval of the mean (2000 resamples).",
             color=INK2, fontsize=8)
    save(fig, out, "cooperation")

    # timeseries_<value>
    ts_path = out / "timeseries.csv"
    if not ts_path.exists():
        print("no timeseries.csv, skipping timeseries charts")
        return
    ts = pd.read_csv(ts_path)
    shown = [s for s in sids if runs[f"share_{s}"].max() > 0 or ts[f"share_{s}"].max() > 0]
    if a.values:
        raw = a.values.split(",")
        chosen = []
        for r in raw:
            match = [v for v in xs if fmt(v) == r.strip()]
            if not match:
                sys.exit(f"--values {r}: not one of {[fmt(v) for v in xs]}")
            chosen.append(match[0])
    else:
        idxs = sorted({round(i * (len(xs) - 1) / 3) for i in range(4)})
        chosen = [xs[i] for i in idxs]
    for v in chosen:
        d = ts[ts[x] == v]
        panels = split_facets(d, x, other)
        fig, axs = plt.subplots(2, len(panels), figsize=(5 * len(panels) + 0.6, 6.4), sharex=True,
                                gridspec_kw={"height_ratios": [3, 1.3]}, squeeze=False)
        fig.subplots_adjust(top=0.84, bottom=0.14, left=0.6 / (5 * len(panels) + 0.6) + 0.04, right=0.99, hspace=0.12, wspace=0.14)
        for j, (fv, p) in enumerate(panels):
            p = p.sort_values("generation")
            g = p["generation"].to_numpy()
            ys = [p[f"share_{s}"].to_numpy() for s in shown]
            axs[0][j].stackplot(g, ys, colors=[COLORS[s] for s in shown], edgecolor=SURFACE, linewidth=0.8)
            axs[0][j].set_ylim(0, 1)
            axs[1][j].plot(g, p["coop"].to_numpy(), color=LINE_COLORS[0], linewidth=2)
            axs[1][j].set_ylim(0, 1.02)
            axs[1][j].set_xlim(0, g.max())
            axs[1][j].set_xlabel("generation")
            if fv is not None:
                axs[0][j].set_title(f"{other} = {fmt(fv)}", loc="left", color=INK2)
        axs[0][0].set_ylabel("share of countries")
        axs[1][0].set_ylabel("cooperation")
        title(fig, f"Strategy shares over time, {x} = {fmt(v)}",
              f"Mean over {n_seeds} seeds, fixated runs carried forward. Cooperation starts at generation 1")
        legend(fig, axs[0][0], shown)
        safe = re.sub(r"[^\w.\-]+", "_", fmt(v))
        save(fig, out, f"timeseries_{safe}")


if __name__ == "__main__":
    main()
