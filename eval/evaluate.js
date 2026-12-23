/* DominoesGo evaluation: the Hard AI (Bayesian inference + Monte Carlo search)
 * against simpler players.
 *
 *   node eval/evaluate.js [deals] [guesses per decision] [set]
 *
 *   set "main" (default): the four original matchups  -> eval/results.json, results.md
 *   set "more": Heuristic and the guess-count test     -> eval/results-more.json, results-more.md
 *
 * Format: partners (seats 0 & 2 vs 1 & 3). "Duplicate" scoring: each deal is
 * played twice with the same cards and the two sides swapped, so the luck of
 * the deal cancels out. Every hand is a fresh deal led by whoever holds 6|6.
 * Deals used here are seeded from 1000 upward and are never used to tune the
 * AI (the AI has no trained parameters; its heuristics were fixed beforehand).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { performance } = require('perf_hooks');
const { DG, seed } = require('./load');

const DEALS = +process.argv[2] || 300;
const WORLDS = +process.argv[3] || 300;
const SET = process.argv[4] || 'main';

const hardWith = (n) => (st, s) => DG.AI.smart(st, s, { worlds: n });
const PLAYERS = {
  easy: { label: 'Easy (random)', move: (st, s) => DG.AI.random(st, s) },
  medium: { label: 'Medium (greedy, heaviest tile)', move: (st, s) => DG.AI.greedy(st, s) },
  heuristic: { label: 'Heuristic (most playable tiles next)', move: (st, s) => DG.AI.heuristic(st, s) },
  hard: { label: `Hard (inference + Monte Carlo, ${WORLDS} guesses)`, move: hardWith(WORLDS) },
  hardNoInfer: { label: 'Hard without inference (ablation)', move: (st, s) => DG.AI.smart(st, s, { worlds: WORLDS, useVoids: false }) },
  hard10: { label: 'Hard, 10 guesses', move: hardWith(10) },
  hard50: { label: 'Hard, 50 guesses', move: hardWith(50) },
  hard150: { label: 'Hard, 150 guesses', move: hardWith(150) },
  hard1000: { label: 'Hard, 1000 guesses', move: hardWith(1000) },
};

const SETS = {
  main: {
    file: 'results',
    matchups: [['hard', 'medium'], ['hard', 'easy'], ['medium', 'easy'], ['hard', 'hardNoInfer']],
  },
  more: {
    file: 'results-more',
    matchups: [
      ['hard', 'heuristic'], ['heuristic', 'medium'],
      ['hard10', 'medium'], ['hard50', 'medium'], ['hard150', 'medium'], ['hard', 'medium'], ['hard1000', 'medium'],
    ],
  },
};
if (!SETS[SET]) throw new Error(`unknown set "${SET}"; use main or more`);
const { file: FILE, matchups: MATCHUPS } = SETS[SET];

/** Play one hand. sides[team] = player key. Returns per-hand facts. */
function playHand(sides, dealSeed, timing) {
  seed(dealSeed);
  const st = DG.newHand('partner', null);
  while (!st.over) {
    const s = st.turn;
    const moves = DG.legalMoves(st, s);
    if (!moves.length) { DG.pass(st, s); continue; }
    const key = sides[s % 2];
    const c0 = { ...DG.AI.counts };
    const t0 = performance.now();
    const m = moves.length === 1 ? moves[0] : PLAYERS[key].move(st, s);
    const dt = performance.now() - t0;
    if (moves.length > 1) {
      const t = timing[key] || (timing[key] = { n: 0, ms: 0, rollouts: 0, guesses: 0, ignored: 0, failed: 0 });
      t.n++; t.ms += dt; t.rollouts += m.rollouts || 0;
      // Guesses made with the passes in use, and how many had to ignore them.
      t.guesses += DG.AI.counts.guesses - c0.guesses;
      t.ignored += DG.AI.counts.ignored - c0.ignored;
      t.failed += DG.AI.counts.failed - c0.failed;
    }
    DG.play(st, s, m);
  }
  return st.result;
}

/** Bootstrap 95% interval for a win rate, resampling whole deals.
 *  Both hands of a deal (one per seating) stay together, because they share the
 *  same cards. perDeal[i] = { wins, decided } over that deal's two hands. Draw
 *  len(perDeal) deals with replacement, record total wins / total decided, repeat,
 *  and keep the middle 95% of those rates. */
function bootstrap(perDeal, resamples = 10000) {
  const n = perDeal.length;
  if (!n) return [0, 0];
  seed(12345); // fixed seed so the interval is reproducible
  const rates = [];
  for (let r = 0; r < resamples; r++) {
    let wins = 0, decided = 0;
    for (let i = 0; i < n; i++) {
      const d = perDeal[Math.floor(Math.random() * n)];
      wins += d.wins; decided += d.decided;
    }
    rates.push(wins / decided);
  }
  rates.sort((x, y) => x - y);
  return [rates[Math.floor(0.025 * resamples)], rates[Math.ceil(0.975 * resamples) - 1]];
}

const pct = (x) => (100 * x).toFixed(1) + '%';

const results = { set: SET, deals: DEALS, worlds: WORLDS, date: new Date().toISOString().slice(0, 10), matchups: [], timing: {} };
const timing = {};

for (const [a, b] of MATCHUPS) {
  let aWins = 0, bWins = 0, draws = 0, blocked = 0;
  const perDeal = [];
  const t0 = performance.now();
  for (let i = 0; i < DEALS; i++) {
    const dealSeed = 1000 + i;
    const deal = { wins: 0, decided: 0 };
    for (const sides of [[a, b], [b, a]]) {
      const r = playHand(sides, dealSeed, timing);
      if (r.type === 'block') blocked++;
      if (r.winTeam == null) { draws++; continue; }
      deal.decided++;
      if (sides[r.winTeam] === a) { aWins++; deal.wins++; } else bWins++;
    }
    perDeal.push(deal);
  }
  const hands = DEALS * 2;
  const [lo, hi] = bootstrap(perDeal);
  const row = {
    a, b, hands, aWins, bWins, draws, blocked,
    aRate: aWins / (aWins + bWins), ci: [lo, hi],
    seconds: (performance.now() - t0) / 1000,
  };
  results.matchups.push(row);
  console.log(`${PLAYERS[a].label} vs ${PLAYERS[b].label}: ${aWins}-${bWins} (${draws} drawn), `
    + `${pct(row.aRate)} of decided hands [95% CI ${pct(lo)}–${pct(hi)}], ${blocked} blocked, ${row.seconds.toFixed(1)}s`);
}

for (const [k, t] of Object.entries(timing)) {
  results.timing[k] = { decisions: t.n, msPerDecision: t.ms / t.n, rolloutsPerDecision: t.rollouts / t.n };
  if (t.guesses || t.failed) Object.assign(results.timing[k], { guesses: t.guesses, guessesIgnoringPasses: t.ignored, failedGuesses: t.failed });
}

fs.writeFileSync(path.join(__dirname, FILE + '.json'), JSON.stringify(results, null, 2) + '\n');

const ignoredCell = (t) => (t.guesses == null ? '—' : `${t.guessesIgnoringPasses} of ${t.guesses} (${(100 * t.guessesIgnoringPasses / t.guesses).toFixed(3)}%)`);
const md = [
  `# Evaluation results${SET === 'more' ? ': Heuristic and number of guesses' : ''}`,
  ``,
  `${DEALS} seeded deals per matchup, each played twice with sides swapped (${DEALS * 2} hands). `
    + `Hard makes ${WORLDS} guesses of who has what per decision unless the label says otherwise. `
    + `95% CI by bootstrap over whole deals (10,000 resamples). Generated ${results.date} by \`node eval/evaluate.js ${DEALS} ${WORLDS}${SET === 'main' ? '' : ' ' + SET}\`.`,
  ``,
  `| Side A | Side B | A wins | B wins | Drawn | A win rate (decided hands) | 95% CI |`,
  `|---|---|---:|---:|---:|---:|---|`,
  ...results.matchups.map((r) => `| ${PLAYERS[r.a].label} | ${PLAYERS[r.b].label} | ${r.aWins} | ${r.bWins} | ${r.draws} | ${pct(r.aRate)} | ${pct(r.ci[0])}–${pct(r.ci[1])} |`),
  ``,
  `| Player | Decisions timed | ms per decision | Playouts per decision | Guesses that ignored the passes |`,
  `|---|---:|---:|---:|---:|`,
  ...Object.entries(results.timing).map(([k, t]) => `| ${PLAYERS[k].label} | ${t.decisions} | ${t.msPerDecision.toFixed(3)} | ${Math.round(t.rolloutsPerDecision)} | ${ignoredCell(t)} |`),
  ``,
  `Only decisions with two or more legal moves are timed. "Guesses that ignored the passes": Hard could not build a guess that fits every pass in 45 tries, so it built that one guess without them. The ablation ignores passes on purpose, so it shows —.`,
  ``,
].join('\n');
fs.writeFileSync(path.join(__dirname, FILE + '.md'), md);
console.log(`\nWrote eval/${FILE}.json and eval/${FILE}.md`);
