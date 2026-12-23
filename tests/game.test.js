/* Unit and scenario tests for the rules engine and the AI.  Run: node --test tests/ */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { DG, seed } = require('../eval/load');

const T = (a, b) => ({ a, b, id: a + '-' + b });

/** Build a position by hand: four hands and the two open ends [L, R].
 * Every domino not in a hand is treated as already played, so the position is
 * consistent (28 dominoes in total), which the AI's sampler relies on. Only the
 * ends matter to the rules, so the played dominoes are stored as a plain list.
 */
function position({ hands, ends, turn = 0, mode = 'partner' }) {
  const st = DG.newHand(mode, 0);
  st.hands = hands.map((h) => h.map(([a, b]) => T(a, b)));
  const held = new Set(st.hands.flat().map((t) => t.id));
  const played = DG.fullSet().filter((t) => !held.has(t.id));
  const [L, R] = ends;
  st.board = { center: { a: L, b: R, id: played[0].id }, left: played.slice(1).map((t) => ({ inner: L, outer: L, id: t.id })), right: [] };
  st.turn = turn;
  st.mustLead = null;
  return st;
}

test('the deal uses all 28 dominoes, 7 each, and the 6|6 holder must lead it', () => {
  seed(1);
  const st = DG.newHand('partner', null);
  const ids = st.hands.flat().map((t) => t.id);
  assert.equal(ids.length, 28);
  assert.equal(new Set(ids).size, 28);
  st.hands.forEach((h) => assert.equal(h.length, 7));
  const moves = DG.legalMoves(st, st.turn);
  assert.deepEqual(moves.map((m) => m.tile.id), ['6-6']);
});

test('legal moves match either open end, and a knock records both ends as voids', () => {
  // Board: 3|5 in the middle, so the ends are 3 and 5.
  const st = position({ ends: [3, 5], hands: [[[3, 1], [5, 6], [2, 2]], [[0, 0]], [[1, 1]], [[4, 4]]] });
  const moves = DG.legalMoves(st, 0);
  assert.deepEqual(moves.map((m) => m.tile.id + m.side).sort(), ['3-1L', '5-6R']);
  assert.equal(DG.legalMoves(st, 1).length, 0);
  DG.pass(st, 1);
  assert.ok(st.voids[1].has(3) && st.voids[1].has(5));
});

test('playing the last domino wins the hand for that side', () => {
  const st = position({ ends: [3, 5], hands: [[[5, 2]], [[0, 0], [0, 1]], [[1, 1], [1, 2]], [[4, 4], [4, 0]]] });
  DG.play(st, 0, { tile: st.hands[0][0], side: 'R' });
  assert.equal(st.result.type, 'domino');
  assert.equal(st.result.winTeam, 0);
});

test('blocked game: lowest pip count wins; a tie across sides is a draw', () => {
  const st = position({ ends: [3, 5], hands: [[[0, 1]], [[2, 2]], [[6, 6]], [[6, 5]]] });
  assert.deepEqual(DG.blockResult(st), { type: 'block', winner: 0, winTeam: 0, counts: [1, 4, 12, 11] });
  st.hands[1] = [T(0, 1)];
  assert.equal(DG.blockResult(st).draw, true);
});

test('sampled hidden hands respect every knock (the inference step)', () => {
  seed(7);
  const st = position({
    ends: [3, 5],
    hands: [[[1, 2], [6, 6]], [[0, 0], [0, 4], [4, 4]], [[3, 6], [5, 5], [3, 3]], [[1, 1], [2, 4], [0, 6]]],
  });
  st.voids[1] = new Set([3, 5]); // seat 1 knocked on 3 and 5
  const unknown = DG.AI._unknownTiles(st, 0);
  for (let i = 0; i < 200; i++) {
    const deal = DG.AI._sampleDeal(st, 0, unknown, true);
    assert.ok(deal, 'a consistent deal exists');
    assert.equal(deal[1].length, 3);
    for (const t of deal[1]) assert.ok(![t.a, t.b].some((n) => n === 3 || n === 5), `seat 1 got ${t.id}`);
  }
});

test('Hard AI takes a domino win when it has one', () => {
  seed(3);
  // Ends are 3 and 5. Seat 0 holds 5|2 and 3|5. Playing 3|5 on the 3 leaves
  // ends 5 & 5 for the last tile 5|2, but playing 5|2 first leaves 3|5, which
  // still fits either end, so both lines win: the AI should report a sure win.
  const st = position({ ends: [3, 5], hands: [[[5, 2], [3, 5]], [[0, 0], [0, 1]], [[1, 1], [1, 2]], [[4, 4], [4, 0]]] });
  const m = DG.AI.smart(st, 0, { worlds: 50 });
  assert.ok(['5-2', '3-5'].includes(m.tile.id));
  // With a single winning domino in hand, it simply plays it.
  st.hands[0] = [T(5, 2)];
  assert.equal(DG.AI.smart(st, 0, { worlds: 50 }).tile.id, '5-2');
});

test('Hard AI avoids blocking the game while holding the heavier hand', () => {
  seed(11);
  // Ends are 4 and 6, and every other 4 is already played. Seat 0 holds
  // 6|1, 6|4 and 2|2 (11 pips after this move). Playing 6|4 on the 6 leaves
  // ends 4 & 4 that nobody can match: a blocked game seat 0 loses on pips.
  // The other two moves keep the game open.
  const st = position({
    ends: [4, 6],
    hands: [
      [[6, 1], [6, 4], [2, 2]],
      [[6, 5]],
      [[0, 0], [0, 1], [0, 2]],
      [[3, 3], [3, 1], [1, 1]],
    ],
  });
  st.voids[1] = new Set([1, 2]);
  const m = DG.AI.smart(st, 0, { worlds: 400 });
  assert.ok(!(m.tile.id === '6-4' && m.side === 'R'), 'played the blocking move');
  const blocker = m.candidates.find((c) => c.id === '6-4' && c.side === 'R');
  for (const c of m.candidates) if (c !== blocker) assert.ok(c.est > blocker.est + 0.3, 'blocking move is clearly worst');
});

test('Heuristic plays the tile that leaves the most playable tiles, then the heaviest', () => {
  // The walkthrough's example: ends 2 and 5, holding 2|3, 2|6, 3|4 and 1|3.
  // 2|3 leaves ends 3 and 5, so 3|4 and 1|3 can be played next (2 tiles).
  // 2|6 leaves ends 6 and 5, so nothing can be played next (0 tiles).
  let st = position({ ends: [2, 5], hands: [[[2, 3], [2, 6], [3, 4], [1, 3]], [[0, 0]], [[1, 1]], [[4, 4]]] });
  assert.equal(DG.AI.heuristic(st, 0).tile.id, '2-3');
  // A tie: 2|3 leaves 3|5 and 3|3 playable, 3|5 leaves 2|3 and 3|3 playable.
  // Both leave 2 tiles, so it plays the heavier 3|5.
  st = position({ ends: [2, 5], hands: [[[2, 3], [3, 5], [3, 3]], [[0, 0]], [[1, 1]], [[4, 4]]] });
  assert.equal(DG.AI.heuristic(st, 0).tile.id, '3-5');
});

test('evaluation hands are reproducible from their seed', () => {
  const run = () => {
    seed(42);
    const st = DG.newHand('partner', null);
    while (!st.over) {
      const s = st.turn;
      if (!DG.legalMoves(st, s).length) { DG.pass(st, s); continue; }
      DG.play(st, s, DG.AI.smart(st, s, { worlds: 40 }));
    }
    return JSON.stringify(st.history);
  };
  assert.equal(run(), run());
});
