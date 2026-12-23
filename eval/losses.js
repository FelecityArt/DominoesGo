/* Where Hard wins and loses: the numbers behind "When Hard loses" in the walkthrough.
 *
 *   node eval/losses.js [deals] [opponent: medium | easy]
 *
 * Same method as eval/evaluate.js: deals seeded from 1000 upward, each played twice
 * with the sides swapped, Hard making 300 guesses per move. So the win and loss
 * totals here match the matching row of eval/results.md. Prints to the screen only.
 */
'use strict';
const { DG, seed } = require('./load');

const DEALS = +process.argv[2] || 2000;
const OPP = process.argv[3] || 'medium';
const MOVE = {
  hard: (st, s) => DG.AI.smart(st, s, { worlds: 300 }),
  medium: (st, s) => DG.AI.greedy(st, s),
  easy: (st, s) => DG.AI.random(st, s),
};

// Counts for Hard. "started" = Hard's team held 6|6 and so played first.
const c = {
  started: { hands: 0, wins: 0, losses: 0, draws: 0 },
  notStarted: { hands: 0, wins: 0, losses: 0, draws: 0 },
  lossOutFirst: 0, lossBlocked: 0,
};

for (let i = 0; i < DEALS; i++) {
  for (const sides of [['hard', OPP], [OPP, 'hard']]) {
    seed(1000 + i);
    const st = DG.newHand('partner', null);
    const hardTeam = sides.indexOf('hard');
    const row = st.leader % 2 === hardTeam ? c.started : c.notStarted;
    while (!st.over) {
      const s = st.turn;
      const moves = DG.legalMoves(st, s);
      if (!moves.length) { DG.pass(st, s); continue; }
      DG.play(st, s, moves.length === 1 ? moves[0] : MOVE[sides[s % 2]](st, s));
    }
    const r = st.result;
    row.hands++;
    if (r.winTeam == null) row.draws++;
    else if (r.winTeam === hardTeam) row.wins++;
    else {
      row.losses++;
      if (r.type === 'domino') c.lossOutFirst++; else c.lossBlocked++;
    }
  }
}

const pct = (a, b) => (100 * a / b).toFixed(1) + '%';
const line = (name, x) => console.log(`${name}: ${x.hands} hands, ${x.wins} wins, ${x.losses} losses, ${x.draws} draws. `
  + `Win rate ${pct(x.wins, x.wins + x.losses)} not counting draws (${pct(x.wins, x.hands)} of all hands)`);
const S = c.started, N = c.notStarted;
const losses = S.losses + N.losses;
console.log(`Hard vs ${OPP}, ${DEALS} deals x 2 = ${DEALS * 2} hands`);
console.log(`Total: ${S.wins + N.wins} wins, ${losses} losses, ${S.draws + N.draws} draws`);
line("Hard's team started", S);
line('Other team started ', N);
console.log(`Losses: ${c.lossOutFirst} an opponent played their last tile first (${pct(c.lossOutFirst, losses)}), `
  + `${c.lossBlocked} blocked with the other team on the lower count (${pct(c.lossBlocked, losses)})`);
