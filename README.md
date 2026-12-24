# DominoesGo

Four-player Jamaican dominoes in the browser, with an AI that guesses the hidden hands and tests each move by Monte Carlo playouts. COMP3220 Final Project, Track A.

## What's in the repo

- The game: `index.html`, `css/`
- Rules: `js/engine.js`
- AI players (Easy, Medium, Hard, plus Heuristic for testing): `js/ai.js`
- Screen and turns: `js/ui.js`
- Evaluation scripts and results: `eval/`
- 9 rule and AI tests: `tests/`

## Run it

1. Download or clone this repository.
2. Open `index.html` in a browser to play.
3. For tests and evaluation, install [Node.js](https://nodejs.org) 18 or newer. No packages needed.
4. `npm test` runs the tests.
5. `npm run eval` and `npm run eval:more` run the evaluation.

## Results

4,000 hands per matchup. Win rate leaves out draws.

| Matchup | Win rate | 95% CI |
|---|---:|---|
| Hard vs Medium (baseline) | 73.4% | 72.1–74.7% |
| Hard vs Easy | 73.3% | 72.0–74.6% |
| Hard vs Heuristic | 66.7% | 65.3–68.1% |

Full tables: [eval/results.md](eval/results.md), [eval/results-more.md](eval/results-more.md).

## Code sources

- Claude Code was used to assist with code correctness, test validation and summaries, and stylesheet.
- No third-party libraries.
- Fonts: Fira Sans Condensed and Lilita One (Google Fonts, SIL Open Font License).
- Random number generator: mulberry32 (public domain), in `eval/load.js`.
