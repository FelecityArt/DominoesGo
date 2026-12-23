# Evaluation results

2000 seeded deals per matchup, each played twice with sides swapped (4000 hands). Hard makes 300 guesses of who has what per decision unless the label says otherwise. 95% CI by bootstrap over whole deals (10,000 resamples). Generated 2026-12-23 by `node eval/evaluate.js 2000 300`.

| Side A | Side B | A wins | B wins | Drawn | A win rate (decided hands) | 95% CI |
|---|---|---:|---:|---:|---:|---|
| Hard (inference + Monte Carlo, 300 guesses) | Medium (greedy, heaviest tile) | 2910 | 1055 | 35 | 73.4% | 72.1%–74.7% |
| Hard (inference + Monte Carlo, 300 guesses) | Easy (random) | 2902 | 1058 | 40 | 73.3% | 72.0%–74.6% |
| Medium (greedy, heaviest tile) | Easy (random) | 2054 | 1879 | 67 | 52.2% | 50.7%–53.7% |
| Hard (inference + Monte Carlo, 300 guesses) | Hard without inference (ablation) | 2040 | 1923 | 37 | 51.5% | 50.4%–52.5% |

| Player | Decisions timed | ms per decision | Playouts per decision | Guesses that ignored the passes |
|---|---:|---:|---:|---:|
| Hard (inference + Monte Carlo, 300 guesses) | 85527 | 1.471 | 842 | 0 of 25658100 (0.000%) |
| Medium (greedy, heaviest tile) | 54619 | 0.000 | 0 | — |
| Easy (random) | 54974 | 0.000 | 0 | — |
| Hard without inference (ablation) | 27295 | 1.388 | 840 | — |

Only decisions with two or more legal moves are timed. "Guesses that ignored the passes": Hard could not build a guess that fits every pass in 45 tries, so it built that one guess without them. The ablation ignores passes on purpose, so it shows —.
