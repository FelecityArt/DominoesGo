/* DominoesGo — game engine (Jamaican house rules)
 *
 * House rules:
 *  - Double-six set, four players, 7 dominoes each, no boneyard.
 *  - Every hand: whoever holds 6|6 must lead it.
 *  - A player who cannot play must knock (pass).
 *  - First to play all their dominoes wins the hand ("domino!").
 *  - Blocked game (nobody can play): lowest pip count wins.
 *    A tie between opposing sides scores nothing.
 *  - Each hand won is one point; first to 6 takes the match.
 *  - Partner mode: seats 0 & 2 vs seats 1 & 3. Solo mode: every seat for itself.
 */
(function () {
  'use strict';
  const DG = (window.DG = window.DG || {});

  DG.TARGET = 6;

  DG.fullSet = function () {
    const s = [];
    for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) s.push({ a, b, id: a + '-' + b });
    return s;
  };

  DG.shuffle = function (arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  DG.pips = (t) => t.a + t.b;
  DG.isDouble = (t) => t.a === t.b;
  DG.has = (t, n) => t.a === n || t.b === n;
  DG.team = (mode, seat) => (mode === 'partner' ? seat % 2 : seat);
  DG.handPips = (h) => h.reduce((s, t) => s + t.a + t.b, 0);

  /** Deal a new hand. leader === null means "whoever holds 6|6 leads it", which is
   *  what the game and the evaluation always use. The tests pass a seat number to
   *  set up a position by hand. */
  DG.newHand = function (mode, leader) {
    const tiles = DG.shuffle(DG.fullSet());
    const hands = [0, 1, 2, 3].map((i) => tiles.slice(i * 7, i * 7 + 7));
    let mustLead = null;
    if (leader == null) {
      leader = hands.findIndex((h) => h.some((t) => t.id === '6-6'));
      mustLead = '6-6';
    }
    return {
      mode,
      hands,
      board: { center: null, left: [], right: [] },
      turn: leader,
      leader,
      mustLead,
      passes: 0,
      history: [],
      voids: [new Set(), new Set(), new Set(), new Set()], // numbers each seat has publicly shown it lacks
      over: false,
      result: null,
    };
  };

  DG.ends = function (b) {
    if (!b.center) return null;
    const L = b.left.length ? b.left[b.left.length - 1].outer : b.center.a;
    const R = b.right.length ? b.right[b.right.length - 1].outer : b.center.b;
    return [L, R];
  };

  DG.legalMoves = function (state, seat) {
    const hand = state.hands[seat];
    const b = state.board;
    if (!b.center) {
      const pool = state.mustLead ? hand.filter((t) => t.id === state.mustLead) : hand;
      return pool.map((t) => ({ tile: t, side: 'C' }));
    }
    const [L, R] = DG.ends(b);
    const out = [];
    for (const t of hand) {
      const fl = DG.has(t, L);
      const fr = DG.has(t, R);
      if (fl && fr && L === R) {
        // Both ends identical: either side gives the same game, pick the shorter arm.
        out.push({ tile: t, side: b.left.length <= b.right.length ? 'L' : 'R' });
      } else {
        if (fl) out.push({ tile: t, side: 'L' });
        if (fr) out.push({ tile: t, side: 'R' });
      }
    }
    return out;
  };

  /** Put a tile on a board object (mutates b). */
  DG.place = function (b, tile, side) {
    if (side === 'C') {
      b.center = { a: tile.a, b: tile.b, id: tile.id };
      return b.center;
    }
    const [L, R] = DG.ends(b);
    const end = side === 'L' ? L : R;
    const rec = { inner: end, outer: tile.a === end ? tile.b : tile.a, id: tile.id };
    (side === 'L' ? b.left : b.right).push(rec);
    return rec;
  };

  DG.play = function (state, seat, move) {
    const h = state.hands[seat];
    h.splice(h.findIndex((t) => t.id === move.tile.id), 1);
    DG.place(state.board, move.tile, move.side);
    state.mustLead = null;
    state.passes = 0;
    state.history.push({ seat, tile: move.tile, side: move.side });
    if (h.length === 0) {
      state.over = true;
      state.result = { type: 'domino', winner: seat, winTeam: DG.team(state.mode, seat) };
      return;
    }
    if (![0, 1, 2, 3].some((s) => DG.legalMoves(state, s).length)) {
      state.over = true;
      state.result = DG.blockResult(state);
      return;
    }
    state.turn = (seat + 1) % 4;
  };

  DG.pass = function (state, seat) {
    const [L, R] = DG.ends(state.board);
    state.voids[seat].add(L);
    state.voids[seat].add(R);
    state.passes++;
    state.history.push({ seat, pass: true });
    state.turn = (seat + 1) % 4;
  };

  DG.blockResult = function (state) {
    const counts = state.hands.map(DG.handPips);
    const min = Math.min(...counts);
    const lows = [0, 1, 2, 3].filter((s) => counts[s] === min);
    const teams = new Set(lows.map((s) => DG.team(state.mode, s)));
    if (teams.size === 1) return { type: 'block', winner: lows[0], winTeam: [...teams][0], counts };
    return { type: 'block', winner: null, winTeam: null, counts, draw: true };
  };
})();
