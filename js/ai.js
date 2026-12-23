/* DominoesGo — AI players
 *
 *  random : any legal move
 *  greedy : always the heaviest playable tile (baseline)
 *  heuristic : the move that leaves the most playable tiles next (evaluation only)
 *  smart  : Bayesian hand inference + Monte Carlo search
 *     1. Every knock tells the table that player holds neither end number.
 *        Those "voids" are the evidence; the posterior over hidden hands is
 *        uniform over every deal consistent with them.
 *     2. Sample deals from that posterior (determinization).
 *     3. For each legal move, play the rest of the hand out in every guess
 *        of who has what with a heuristic policy, and keep the move with the best
 *        average result for this seat's side.
 */
(function () {
  'use strict';
  const DG = window.DG;
  const AI = (DG.AI = {});

  AI.random = function (state, seat) {
    const m = DG.legalMoves(state, seat);
    return m[Math.floor(Math.random() * m.length)];
  };

  AI.greedy = function (state, seat) {
    const m = DG.legalMoves(state, seat);
    let best = null;
    let bestScore = -1;
    for (const mv of m) {
      const sc = DG.pips(mv.tile) + (DG.isDouble(mv.tile) ? 0.5 : 0) + Math.random() * 0.1;
      if (sc > bestScore) { bestScore = sc; best = mv; }
    }
    return best;
  };

  /* Heuristic: play the tile that leaves you the most tiles you can play next.
   * If there is a tie, play the heaviest one; if still tied, pick at random.
   * "Tiles you can play next" counts tiles, so a tile that fits both new ends
   * counts once. It does not guess hands, use passes or play out the hand. */
  AI.heuristic = function (state, seat) {
    const moves = DG.legalMoves(state, seat);
    let best = [];
    let bestKey = null;
    for (const m of moves) {
      const [L, R] = endsAfter(state, m);
      const next = state.hands[seat].filter((t) => t.id !== m.tile.id && (DG.has(t, L) || DG.has(t, R))).length;
      const key = [next, DG.pips(m.tile)];
      const cmp = bestKey ? key[0] - bestKey[0] || key[1] - bestKey[1] : 1;
      if (cmp > 0) { best = [m]; bestKey = key; } else if (cmp === 0) best.push(m);
    }
    return best[Math.floor(Math.random() * best.length)];
  };

  /* Counts guesses made with the passes in use, and how many of them had to
   * ignore the passes. Read by eval/evaluate.js. */
  AI.counts = { guesses: 0, ignored: 0, failed: 0 };

  function unknownTiles(state, seat) {
    const seen = new Set(state.hands[seat].map((t) => t.id));
    const b = state.board;
    if (b.center) seen.add(b.center.id);
    b.left.forEach((t) => seen.add(t.id));
    b.right.forEach((t) => seen.add(t.id));
    return DG.fullSet().filter((t) => !seen.has(t.id));
  }

  /** Draw one deal of the unknown tiles that respects every seat's known voids. */
  function sampleDeal(state, seat, unknown, useVoids = true) {
    const others = [0, 1, 2, 3].filter((s) => s !== seat);
    for (let attempt = 0; attempt < 60; attempt++) {
      const relax = !useVoids || attempt >= 45; // give up on evidence rather than stall
      const cap = {};
      const deal = {};
      others.forEach((s) => { cap[s] = state.hands[s].length; deal[s] = []; });
      const items = DG.shuffle(unknown.map((t) => ({
        t,
        el: others.filter((s) => relax || !(state.voids[s].has(t.a) || state.voids[s].has(t.b))),
      }))).sort((x, y) => x.el.length - y.el.length);
      let ok = true;
      for (const it of items) {
        const cands = it.el.filter((s) => cap[s] > 0);
        if (!cands.length) { ok = false; break; }
        let total = 0;
        cands.forEach((s) => (total += cap[s]));
        let r = Math.random() * total;
        let pick = cands[cands.length - 1];
        for (const s of cands) { r -= cap[s]; if (r < 0) { pick = s; break; } }
        deal[pick].push(it.t);
        cap[pick]--;
      }
      if (ok) {
        if (useVoids) { AI.counts.guesses++; if (relax) AI.counts.ignored++; }
        return deal;
      }
    }
    if (useVoids) AI.counts.failed++;
    return null;
  }

  function blockedReward(mode, hands, me) {
    const c = hands.map((h) => { let s = 0; for (const t of h) s += t.a + t.b; return s; });
    const min = Math.min(c[0], c[1], c[2], c[3]);
    const teams = new Set();
    c.forEach((v, s) => { if (v === min) teams.add(DG.team(mode, s)); });
    if (teams.size > 1) return 0;
    return teams.has(DG.team(mode, me)) ? 1 : -1;
  }

  /** Fast playout with a noisy "play heavy, dump doubles" policy. Mutates hands. */
  function rollout(mode, hands, L, R, turn, me) {
    let passes = 0;
    const myTeam = DG.team(mode, me);
    for (;;) {
      const h = hands[turn];
      let best = -1, bi = -1, side = 'L';
      for (let i = 0; i < h.length; i++) {
        const t = h[i];
        const fl = t.a === L || t.b === L;
        const fr = t.a === R || t.b === R;
        if (!fl && !fr) continue;
        const sc = t.a + t.b + (t.a === t.b ? 3 : 0) + Math.random() * 5;
        if (sc > best) { best = sc; bi = i; side = fl && fr ? (Math.random() < 0.5 ? 'L' : 'R') : fl ? 'L' : 'R'; }
      }
      if (bi < 0) {
        if (++passes >= 4) return blockedReward(mode, hands, me);
        turn = (turn + 1) % 4;
        continue;
      }
      passes = 0;
      const t = h[bi];
      h[bi] = h[h.length - 1];
      h.pop();
      if (side === 'L') L = t.a === L ? t.b : t.a;
      else R = t.a === R ? t.b : t.a;
      if (!h.length) return DG.team(mode, turn) === myTeam ? 1 : -1;
      turn = (turn + 1) % 4;
    }
  }

  function endsAfter(state, m) {
    if (m.side === 'C') return [m.tile.a, m.tile.b];
    const [L, R] = DG.ends(state.board);
    if (m.side === 'L') return [m.tile.a === L ? m.tile.b : m.tile.a, R];
    return [L, m.tile.a === R ? m.tile.b : m.tile.a];
  }

  AI.smart = function (state, seat, opts) {
    const moves = DG.legalMoves(state, seat);
    if (moves.length === 1) return moves[0];
    opts = opts || {};
    const target = opts.worlds || 300; // guesses of who has what; 300 in the game and the tests
    const useVoids = opts.useVoids !== false; // false = ablation: ignore the knock evidence
    const unknown = unknownTiles(state, seat);
    const stats = moves.map(() => ({ n: 0, w: 0 }));
    let worlds = 0;
    while (worlds < target) {
      const deal = sampleDeal(state, seat, unknown, useVoids);
      if (!deal) break;
      worlds++;
      // Same guess of who has what for every candidate move (common random numbers).
      moves.forEach((m, i) => {
        const hands = [0, 1, 2, 3].map((s) =>
          s === seat ? state.hands[s].filter((t) => t.id !== m.tile.id) : deal[s].slice());
        let r;
        if (!hands[seat].length) r = 1;
        else {
          const [L, R] = endsAfter(state, m);
          r = rollout(state.mode, hands, L, R, (seat + 1) % 4, seat);
        }
        stats[i].n++;
        stats[i].w += r;
      });
    }
    let bi = 0, bv = -Infinity;
    stats.forEach((s, i) => {
      const v = s.w / Math.max(1, s.n) + DG.pips(moves[i].tile) * 0.001;
      if (v > bv) { bv = v; bi = i; }
    });
    const pick = moves[bi];
    pick.est = (stats[bi].w / Math.max(1, stats[bi].n) + 1) / 2; // estimated P(win) for this side
    pick.rollouts = worlds * moves.length; // number of playouts, reported by the evaluation
    pick.candidates = moves.map((m, i) => ({ // every option's estimate, for explaining the choice
      id: m.tile.id, side: m.side, est: (stats[i].w / Math.max(1, stats[i].n) + 1) / 2,
    }));
    return pick;
  };

  // Exposed for the unit tests.
  AI._sampleDeal = sampleDeal;
  AI._unknownTiles = unknownTiles;
})();
