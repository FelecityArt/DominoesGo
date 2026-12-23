# Evaluation results: Heuristic and number of guesses

2000 seeded deals per matchup, each played twice with sides swapped (4000 hands). Hard makes 300 guesses of who has what per decision unless the label says otherwise. 95% CI by bootstrap over whole deals (10,000 resamples). Generated 2026-12-23 by `node eval/evaluate.js 2000 300 more`.

| Side A | Side B | A wins | B wins | Drawn | A win rate (decided hands) | 95% CI |
|---|---|---:|---:|---:|---:|---|
| Hard (inference + Monte Carlo, 300 guesses) | Heuristic (most playable tiles next) | 2647 | 1320 | 33 | 66.7% | 65.3%–68.1% |
| Heuristic (most playable tiles next) | Medium (greedy, heaviest tile) | 2118 | 1837 | 45 | 53.6% | 52.1%–55.0% |
| Hard, 10 guesses | Medium (greedy, heaviest tile) | 2600 | 1346 | 54 | 65.9% | 64.5%–67.3% |
| Hard, 50 guesses | Medium (greedy, heaviest tile) | 2804 | 1158 | 38 | 70.8% | 69.4%–72.2% |
| Hard, 150 guesses | Medium (greedy, heaviest tile) | 2883 | 1085 | 32 | 72.7% | 71.3%–74.0% |
| Hard (inference + Monte Carlo, 300 guesses) | Medium (greedy, heaviest tile) | 2910 | 1055 | 35 | 73.4% | 72.1%–74.7% |
| Hard, 1000 guesses | Medium (greedy, heaviest tile) | 2996 | 976 | 28 | 75.4% | 74.1%–76.7% |

| Player | Decisions timed | ms per decision | Playouts per decision | Guesses that ignored the passes |
|---|---:|---:|---:|---:|
| Hard (inference + Monte Carlo, 300 guesses) | 57678 | 1.480 | 836 | 0 of 17303400 (0.000%) |
| Heuristic (most playable tiles next) | 56485 | 0.001 | 0 | — |
| Medium (greedy, heaviest tile) | 161283 | 0.000 | 0 | — |
| Hard, 10 guesses | 28987 | 0.052 | 28 | 0 of 289870 (0.000%) |
| Hard, 50 guesses | 29059 | 0.246 | 141 | 0 of 1452950 (0.000%) |
| Hard, 150 guesses | 29126 | 0.729 | 422 | 0 of 4368900 (0.000%) |
| Hard, 1000 guesses | 29331 | 4.900 | 2810 | 0 of 29331000 (0.000%) |

Only decisions with two or more legal moves are timed. "Guesses that ignored the passes": Hard could not build a guess that fits every pass in 45 tries, so it built that one guess without them. The ablation ignores passes on purpose, so it shows —.
