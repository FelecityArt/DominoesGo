/* DominoesGo — table, seats, turn loop and the win slam */
(function () {
  'use strict';
  const DG = window.DG;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* Board geometry, in board units (one domino = W x L). */
  const W = 34, L = 68, MAXX = 300;
  const POS = ['bottom', 'right', 'top', 'left'];
  const DIR = { bottom: [0, 1], right: [1, 0], top: [0, -1], left: [-1, 0] };
  const HAND_ROT = { bottom: 0, right: -90, top: 180, left: 90 }; // wrist points back to the seat
  const SEAT_LABEL = ['South', 'East', 'North', 'West'];
  const SOLO_COLORS = ['#7fe0a3', '#ffcf3a', '#ff9b85', '#8fd0ff'];
  const TEAM_COLORS = ['#7fe0a3', '#ffcf3a'];
  const TYPE_LABEL = { human: 'Human', smart: 'AI · Hard', greedy: 'AI · Medium', random: 'AI · Easy' };
  const DIFF_LABEL = { random: 'Easy', greedy: 'Medium', smart: 'Hard' };
  const MODE_BLURB = {
    partner: 'Two against two. Seats across from each other are a team.',
    solo: 'Cutthroat: every seat plays for itself.',
  };

  /* South (seat 0) is the human player, or an AI for an all-AI game with no human.
   * AI seats are named by level; a level that appears more than once is numbered.
   * For fairness, hidden hands are shown only when there is no human. */
  const AI_NAME = {
    smart: (n) => `Ackee AI${n}`,
    greedy: (n) => `Bot${n} (Medium)`,
    random: (n) => `Bot${n} (Easy)`,
  };
  function nameSeats(seats) {
    const total = {}, seen = {};
    seats.forEach((x) => { if (x.type !== 'human') total[x.type] = (total[x.type] || 0) + 1; });
    return seats.map((x) => {
      if (x.type === 'human') return x;
      seen[x.type] = (seen[x.type] || 0) + 1;
      return { ...x, name: AI_NAME[x.type](total[x.type] > 1 ? ' ' + seen[x.type] : '') };
    });
  }

  const cfg = {
    mode: 'partner',
    diff: 'smart',
    target: 6,
    speed: 800,
    seats: nameSeats([
      { name: 'You', type: 'human' },
      { type: 'smart' },
      { type: 'smart' },
      { type: 'smart' },
    ]),
  };

  let match = null;
  let state = null;
  let runToken = 0;
  let pending = null; // waiting on a human: { seat, moves, resolve, selected }
  let boardFit = { s: 1, tx: 0, ty: 0 };
  let preview = false;
  let revealAll = false;

  const seatColor = (s) => (cfg.mode === 'partner' ? TEAM_COLORS[s % 2] : SOLO_COLORS[s]);
  const initial = (s) => esc((cfg.seats[s].name.trim()[0] || '?').toUpperCase());
  const isHuman = (s) => cfg.seats[s].type === 'human';
  const isYou = (s) => isHuman(s) && /^you$/i.test(cfg.seats[s].name.trim());
  const nm = (s) => esc(cfg.seats[s].name);
  const teamName = (t) => (cfg.mode === 'partner' ? `${cfg.seats[t].name} & ${cfg.seats[t + 2].name}` : cfg.seats[t].name);
  const revealOthers = () => !cfg.seats.some((x) => x.type === 'human');
  const mini = (t) => `<span class="mini">${t.a}<i></i>${t.b}</span>`;

  /* ================= Sound (synthesised, no files) ================= */
  const Sound = {
    ctx: null,
    init() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      try {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        this.out = this.ctx.createGain();
        this.out.gain.value = 0.8;
        this.out.connect(this.ctx.destination);
      } catch (e) { this.ctx = null; }
    },
    noise() {
      if (this._nb) return this._nb;
      const c = this.ctx, b = c.createBuffer(1, c.sampleRate, c.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      return (this._nb = b);
    },
    burst(t, dur, freq, q, gain, type = 'bandpass') {
      const c = this.ctx, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      src.buffer = this.noise();
      f.type = type; f.frequency.value = freq; f.Q.value = q;
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f).connect(g).connect(this.out);
      src.start(t, Math.random() * 0.4);
      src.stop(t + dur + 0.02);
    },
    tone(t, f0, f1, dur, gain, type = 'sine') {
      const c = this.ctx, o = c.createOscillator(), g = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(this.out);
      o.start(t); o.stop(t + dur + 0.02);
    },
    clack() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      this.burst(t, 0.05, 3200, 2, 0.5);
      this.burst(t + 0.012, 0.04, 1800, 3, 0.3);
      this.tone(t, 900, 500, 0.05, 0.08, 'triangle');
    },
    knock() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      [0, 0.17].forEach((o) => { this.tone(t + o, 160, 70, 0.14, 0.55); this.burst(t + o, 0.07, 500, 1, 0.35, 'lowpass'); });
    },
    whoosh() {
      if (!this.ctx) return;
      const c = this.ctx, t = c.currentTime, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      src.buffer = this.noise();
      f.type = 'bandpass'; f.Q.value = 1.2;
      f.frequency.setValueAtTime(250, t);
      f.frequency.exponentialRampToValueAtTime(1900, t + 0.26);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.4, t + 0.2);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      src.connect(f).connect(g).connect(this.out);
      src.start(t); src.stop(t + 0.32);
    },
    slam() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      this.tone(t, 120, 32, 0.55, 1.0);
      this.tone(t, 62, 28, 0.75, 0.7);
      this.burst(t, 0.35, 700, 0.7, 1.0, 'lowpass');
      this.burst(t, 0.08, 2500, 1, 0.6);
      for (let i = 0; i < 34; i++) { // the other dominoes rattling and skidding
        const o = 0.04 + Math.random() * 0.8;
        this.burst(t + o, 0.025 + Math.random() * 0.03, 2000 + Math.random() * 3500, 4, (0.05 + Math.random() * 0.25) * (1 - o * 0.9));
      }
    },
  };

  /* ================= Domino elements ================= */
  const PIPS = {
    0: [], 1: [[50, 50]], 2: [[27, 27], [73, 73]], 3: [[25, 25], [50, 50], [75, 75]],
    4: [[27, 27], [73, 27], [27, 73], [73, 73]], 5: [[25, 25], [75, 25], [50, 50], [25, 75], [75, 75]],
  };
  const SIX_V = [[28, 22], [28, 50], [28, 78], [72, 22], [72, 50], [72, 78]];
  const SIX_H = [[22, 28], [50, 28], [78, 28], [22, 72], [50, 72], [78, 72]];

  function half(n, v) {
    const h = document.createElement('div');
    h.className = 'half';
    for (const [x, y] of n === 6 ? (v ? SIX_V : SIX_H) : PIPS[n]) {
      const p = document.createElement('i');
      p.className = 'pip';
      p.style.left = x + '%';
      p.style.top = y + '%';
      h.appendChild(p);
    }
    return h;
  }

  function makeTile(a, b, vertical, back) {
    const el = document.createElement('div');
    el.className = 'tile ' + (vertical ? 'v' : 'h') + (back ? ' back' : '');
    if (!back) el.append(half(a, vertical), half(b, vertical));
    return el;
  }

  /* ================= Board layout (snake that turns at the edges) ================= */
  function chain(list, d, startX, out) {
    let x = startX, cy = 0, dir = d, afterCorner = false;
    const vdir = d; // right arm turns down, left arm turns up
    for (const t of list) {
      const dbl = t.inner === t.outer;
      const across = dbl && !afterCorner; // doubles sit crosswise
      const size = across ? W : L;
      const over = dir > 0 ? x + size > MAXX : x - size < -MAXX;
      if (over && !afterCorner) {
        const x0 = dir > 0 ? x : x - W;
        const y0 = vdir > 0 ? cy - W / 2 : cy + W / 2 - L;
        out.push({ id: t.id, x: x0, y: y0, w: W, h: L, v: true, first: vdir > 0 ? t.inner : t.outer, second: vdir > 0 ? t.outer : t.inner });
        x = dir > 0 ? x0 + W : x0;
        cy = vdir > 0 ? y0 + L + W / 2 : y0 - W / 2;
        dir = -dir;
        afterCorner = true;
        continue;
      }
      afterCorner = false;
      if (across) {
        const x0 = dir > 0 ? x : x - W;
        out.push({ id: t.id, x: x0, y: cy - L / 2, w: W, h: L, v: true, first: t.inner, second: t.outer });
        x = dir > 0 ? x0 + W : x0;
      } else {
        const x0 = dir > 0 ? x : x - L;
        out.push({ id: t.id, x: x0, y: cy - W / 2, w: L, h: W, v: false, first: dir > 0 ? t.inner : t.outer, second: dir > 0 ? t.outer : t.inner });
        x = dir > 0 ? x0 + L : x0;
      }
    }
  }

  function layout(b) {
    const out = [];
    if (!b.center) return out;
    const c = b.center;
    const cr = c.a === c.b ? { x: -W / 2, y: -L / 2, w: W, h: L, v: true } : { x: -L / 2, y: -W / 2, w: L, h: W, v: false };
    out.push({ id: c.id, ...cr, first: c.a, second: c.b });
    chain(b.right, 1, cr.x + cr.w, out);
    chain(b.left, -1, cr.x, out);
    return out;
  }

  function withMove(board, tile, side) {
    const b = { center: board.center, left: board.left.slice(), right: board.right.slice() };
    DG.place(b, tile, side);
    return b;
  }

  function fit(rects) {
    const area = $('#boardArea').getBoundingClientRect();
    if (!rects.length) return { s: 1, tx: area.width / 2, ty: area.height / 2 };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const r of rects) { x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); }
    const pad = W;
    const s = Math.max(0.2, Math.min(1.7, (area.width - 20) / (x1 - x0 + 2 * pad), (area.height - 70) / (y1 - y0 + 2 * pad)));
    return { s, tx: area.width / 2 - s * (x0 + x1) / 2, ty: area.height / 2 - s * (y0 + y1) / 2 };
  }

  function renderBoard(opts = {}) {
    const boardEl = $('#board');
    if (!state) { boardEl.innerHTML = ''; return []; }
    const rects = layout(state.board);
    const ghosts = (opts.ghosts || []).map((m) => ({ ...layout(withMove(state.board, m.tile, m.side)).find((q) => q.id === m.tile.id), move: m }));
    boardFit = fit(rects.concat(ghosts));
    boardEl.style.transform = `translate(${boardFit.tx}px, ${boardFit.ty}px) scale(${boardFit.s})`;
    $$('.ghost', boardEl).forEach((e) => e.remove());

    const have = new Map($$('.tile[data-id]', boardEl).map((e) => [e.dataset.id, e]));
    const keep = new Set();
    for (const r of rects) {
      keep.add(r.id);
      if (have.has(r.id)) continue;
      const el = makeTile(r.first, r.second, r.v);
      el.dataset.id = r.id;
      el.style.left = r.x + 'px';
      el.style.top = r.y + 'px';
      boardEl.appendChild(el);
      if (opts.hideId === r.id) el.style.opacity = '0';
      else if (opts.animId === r.id) flyIn(el, opts.from);
    }
    have.forEach((e, id) => { if (!keep.has(id)) e.remove(); });

    for (const g of ghosts) {
      const el = makeTile(g.first, g.second, g.v);
      el.classList.add('ghost');
      el.style.left = g.x + 'px';
      el.style.top = g.y + 'px';
      el.title = 'Play here';
      el.addEventListener('click', () => commit(g.move));
      boardEl.appendChild(el);
    }
    return rects;
  }

  function flyIn(el, seat) {
    const [dx, dy] = DIR[POS[seat]];
    const d = 260 / boardFit.s;
    el.animate([
      { transform: `translate(${dx * d}px, ${dy * d}px) rotate(${rnd(-30, 30)}deg) scale(1.25)`, opacity: 0 },
      { offset: 0.6, opacity: 1 },
      { transform: 'none', opacity: 1 },
    ], { duration: 420, easing: 'cubic-bezier(.2,.8,.25,1)' });
  }

  /* ================= Seats, scoreboard, status ================= */
  function renderSeats(opts = {}) {
    for (let s = 0; s < 4; s++) {
      const sec = $('#seat' + s);
      if (!sec.dataset.built) {
        sec.innerHTML = '<div class="nameplate"><span class="avatar"></span><span class="name"></span><span class="tag"></span><span class="count"></span></div><div class="hand"></div><div class="bubble"></div>';
        sec.dataset.built = '1';
      }
      const human = isHuman(s);
      sec.style.setProperty('--seat', seatColor(s));
      sec.classList.toggle('human', human);
      sec.classList.toggle('active', !!state && !state.over && state.turn === s);
      $('.name', sec).textContent = cfg.seats[s].name;
      $('.avatar', sec).innerHTML = initial(s);
      const level = human ? '' : DIFF_LABEL[cfg.seats[s].type];
      $('.tag', sec).textContent = level;
      // no tag when the name already says the level, e.g. "Bot 2 (Medium)"
      $('.tag', sec).style.display = !level || cfg.seats[s].name.includes(level) ? 'none' : '';

      const handEl = $('.hand', sec);
      handEl.innerHTML = '';
      handEl.classList.toggle('deal', !!opts.deal);
      if (!state) { $('.count', sec).textContent = ''; continue; }
      const hand = state.hands[s];
      $('.count', sec).textContent = revealAll && state.over
        ? `${DG.handPips(hand)} pips`
        : `${hand.length} left`;

      const faceUp = human || revealOthers() || revealAll;
      const pos = POS[s];
      const vertical = pos === 'top' || pos === 'bottom';
      const tiles = hand.slice();
      if (faceUp) tiles.sort((x, y) => DG.pips(y) - DG.pips(x) || y.a - x.a);
      const myTurn = pending && pending.seat === s;
      tiles.forEach((t, i) => {
        const el = makeTile(t.a, t.b, vertical, !faceUp);
        el.style.setProperty('--i', i + s * 2);
        if (myTurn) {
          const ok = pending.moves.some((m) => m.tile.id === t.id);
          el.classList.add(ok ? 'playable' : 'dead');
          if (pending.selected && pending.selected.id === t.id) el.classList.add('selected');
          el.addEventListener('click', () => pickTile(t, el));
        }
        handEl.appendChild(el);
      });
    }
  }

  function renderScore() {
    const el = $('#scoreboard');
    if (!match) { el.innerHTML = ''; return; }
    const teams = cfg.mode === 'partner' ? [0, 1] : [0, 1, 2, 3];
    el.innerHTML = teams.map((t) => `
      <div class="score-pill" style="--seat:${seatColor(t)}">
        <span class="num">${match.scores[t]}</span><span class="avatar">${initial(t)}</span>
        <span class="who">${esc(teamName(t))}<small>first to ${cfg.target}</small></span>
      </div>`).join('');
  }

  const setStatus = (html) => { $('#status').innerHTML = html || ''; };
  const setTicker = (html) => { $('#ticker').innerHTML = html || ''; };

  function bubble(s, text) {
    const el = $('#seat' + s + ' .bubble');
    el.textContent = text;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }

  /* ================= Human input ================= */
  function humanTurn(s, moves) {
    return new Promise((resolve) => {
      pending = { seat: s, moves, resolve, selected: null };
      const who = isYou(s) ? 'Your' : `${nm(s)}'s`;
      const ends = DG.ends(state.board);
      if (!ends && state.mustLead) setStatus(`${isYou(s) ? 'You hold' : nm(s) + ' holds'} the double six — lead it.`);
      else if (!ends) setStatus(`${who} lead — play any domino.`);
      else setStatus(`${who} turn · ends <b>${ends[0]}</b> and <b>${ends[1]}</b>`);
      renderSeats();
    });
  }

  function humanKnock(s) {
    return new Promise((resolve) => {
      const ends = DG.ends(state.board);
      setStatus(`${isYou(s) ? 'You have' : nm(s) + ' has'} no <b>${ends[0]}</b> or <b>${ends[1]}</b>. <button class="btn primary knock" type="button">Pass ✊</button>`);
      $('#status .knock').onclick = () => resolve();
      renderSeats();
    });
  }

  function pickTile(t, el) {
    if (!pending) return;
    const opts = pending.moves.filter((m) => m.tile.id === t.id);
    if (!opts.length) {
      el.classList.remove('nope');
      void el.offsetWidth;
      el.classList.add('nope');
      return;
    }
    if (opts.length === 1) return commit(opts[0]);
    if (pending.selected && pending.selected.id === t.id) {
      pending.selected = null;
      renderBoard();
      renderSeats();
      return;
    }
    pending.selected = t;
    renderBoard({ ghosts: opts });
    renderSeats();
    setStatus('It fits both ends — tap the glowing spot where you want it.');
  }

  function commit(move) {
    if (!pending) return;
    const p = pending;
    pending = null;
    renderBoard();
    p.resolve(move);
  }

  /* ================= Turn loop ================= */
  async function playHand(token) {
    pending = null;
    revealAll = false;
    $('#board').innerHTML = '';
    $('#fx').innerHTML = '';
    setTicker(`Hand ${match.handNo + 1}`);
    renderScore();
    renderSeats({ deal: true });
    renderBoard();
    setStatus('Shuffling and dealing…');
    await sleep(1000);

    while (!state.over) {
      if (token !== runToken) return;
      const s = state.turn;
      const seat = cfg.seats[s];
      const moves = DG.legalMoves(state, s);
      renderSeats();

      if (!moves.length) {
        if (seat.type === 'human') await humanKnock(s);
        else { setStatus(`<span class="thinking"></span>${nm(s)} is looking…`); await sleep(cfg.speed * 0.6); }
        if (token !== runToken) return;
        DG.pass(state, s);
        bubble(s, 'Pass ✊');
        Sound.knock();
        $('#table').animate([{ transform: 'none' }, { transform: 'translateY(2px)' }, { transform: 'none' }], { duration: 160 });
        setTicker(`${nm(s)} passed`);
        renderSeats();
        await sleep(Math.max(450, cfg.speed * 0.7));
        continue;
      }

      let move;
      if (seat.type === 'human') {
        move = await humanTurn(s, moves);
      } else {
        setStatus(`<span class="thinking"></span>${nm(s)} is thinking…`);
        await sleep(cfg.speed * 0.55);
        if (token !== runToken) return;
        const t0 = performance.now();
        move = DG.AI[seat.type](state, s);
        await sleep(Math.max(0, cfg.speed * 0.45 - (performance.now() - t0)));
      }
      if (token !== runToken) return;

      const finishing = state.hands[s].length === 1;
      DG.play(state, s, move);
      const est = move.est != null ? ` · <span style="opacity:.7">est. ${Math.round(move.est * 100)}% to win</span>` : '';
      setTicker(`${nm(s)} played ${mini(move.tile)}${est}`);
      if (finishing) {
        await slam(s, move, token);
        break;
      }
      renderBoard({ animId: move.tile.id, from: s });
      Sound.clack();
      renderSeats();
      setStatus('');
      await sleep(380);
    }
    if (token !== runToken) return;
    if (state.result.type === 'block') {
      revealAll = true;
      renderSeats();
      Sound.knock();
      setStatus('Blocked! Count your pips…');
      await sleep(1600);
      if (token !== runToken) return;
    }
    endHand();
  }

  /* ================= The slam ================= */
  const HAND_SVG = `
<svg class="ghost-hand" viewBox="0 0 240 320" xmlns="http://www.w3.org/2000/svg">
  <g mask="url(#armMask)">
    <g filter="url(#ghostEdge)" fill="#cfe6ff">
      <rect x="72" y="208" width="100" height="125" rx="40"/>
      <path d="M56 122 C52 176 60 232 120 244 C182 240 194 192 191 134 C189 104 60 98 56 122 Z"/>
      <rect x="58" y="42" width="31" height="112" rx="15.5"/>
      <rect x="92" y="22" width="32" height="128" rx="16"/>
      <rect x="127" y="34" width="31" height="118" rx="15.5"/>
      <rect x="160" y="66" width="27" height="92" rx="13.5"/>
      <rect x="30" y="118" width="32" height="98" rx="16" transform="rotate(-22 62 212)"/>
    </g>
    <g fill="none" stroke="#5a7890" stroke-opacity=".5" stroke-width="1.6" stroke-linecap="round">
      <rect x="64" y="48" width="19" height="22" rx="8"/>
      <rect x="98.5" y="28" width="19" height="22" rx="8"/>
      <rect x="133" y="40" width="19" height="22" rx="8"/>
      <rect x="165" y="72" width="17" height="19" rx="7"/>
      <path d="M64 96q9 4 19 0M64 120q9 3 19 0M98 84q10 4 20 0M98 110q10 3 20 0M133 92q9 4 19 0M133 116q9 3 19 0M165 108q8 3 17 0M165 128q8 2 17 0"/>
      <path stroke-opacity=".28" d="M62 158q12-7 24 0M96 154q12-7 24 0M131 156q12-7 24 0M162 160q10-6 21 0"/>
      <path stroke-opacity=".14" d="M82 170Q92 205 104 236M110 168Q114 205 118 238M140 170Q136 205 132 238"/>
    </g>
    <ellipse cx="112" cy="176" rx="42" ry="26" fill="#fff" fill-opacity=".07"/>
  </g>
</svg>`;

  async function slam(s, move, token) {
    renderSeats();
    const rects = renderBoard({ hideId: move.tile.id });
    const r = rects.find((q) => q.id === move.tile.id);
    const fitNow = boardFit;
    const area = $('#boardArea').getBoundingClientRect();
    const cx = area.left + fitNow.tx + fitNow.s * (r.x + r.w / 2);
    const cy = area.top + fitNow.ty + fitNow.s * (r.y + r.h / 2);
    setStatus(isYou(s) ? "You're going down with the last one…" : `${nm(s)} is going down with the last one…`);

    const fx = $('#fx');
    const rot = HAND_ROT[POS[s]];
    const shadow = document.createElement('div');
    shadow.className = 'slam-shadow';
    const grp = document.createElement('div');
    grp.className = 'slam';
    [shadow, grp].forEach((e) => { e.style.left = cx + 'px'; e.style.top = cy + 'px'; });

    // the domino being slammed, sized to match the board
    const tile = makeTile(r.first, r.second, r.v);
    tile.style.setProperty('--u', W * fitNow.s + 'px');
    tile.style.left = -r.w * fitNow.s / 2 + 'px';
    tile.style.top = -r.h * fitNow.s / 2 + 'px';

    // the see-through hand, wrist pointing back to the player's seat
    const hw = Math.max(170, L * fitNow.s * 2.6);
    const hh = hw * 320 / 240;
    const wrap = document.createElement('div');
    wrap.className = 'hand-wrap';
    wrap.style.transform = `rotate(${rot}deg)`;
    wrap.innerHTML = HAND_SVG;
    const svg = wrap.firstElementChild;
    Object.assign(svg.style, { width: hw + 'px', height: hh + 'px', left: -hw / 2 + 'px', top: -hh * 128 / 320 + 'px' });
    shadow.style.width = hw * 0.85 + 'px';
    shadow.style.height = hh * 0.7 + 'px';

    grp.append(tile, wrap);
    fx.append(shadow, grp);

    const [dx, dy] = DIR[POS[s]];
    const T = 1150, HIT = 0.8, up = -70;
    const k = (x, y, sc, deg) => `translate(${x}px, ${y}px) scale(${sc}) rotate(${deg}deg)`;
    grp.animate([
      { offset: 0, transform: k(dx * 360, dy * 360 + up, 3, -14), opacity: 0, easing: 'cubic-bezier(.2,.7,.3,1)' },
      { offset: 0.36, transform: k(dx * 110, dy * 110 + up * 1.2, 2.4, -6), opacity: 1, easing: 'ease-in-out' },
      { offset: 0.64, transform: k(dx * 160, dy * 160 + up * 1.9, 2.85, -11), opacity: 1, easing: 'cubic-bezier(.75,0,1,.5)' }, // wind up
      { offset: HIT, transform: k(0, 0, 1, 0), opacity: 1, easing: 'ease-out' }, // SLAM
      { offset: 0.87, transform: 'translate(0px, 0px) scale(1.06, .92) rotate(0deg)', opacity: 1 },
      { offset: 1, transform: k(0, 0, 1, 0), opacity: 1 },
    ], { duration: T, fill: 'forwards' });
    shadow.animate([
      { offset: 0, transform: `translate(-50%, -50%) rotate(${rot}deg) scale(2.3)`, opacity: 0, filter: 'blur(30px)' },
      { offset: 0.64, transform: `translate(-50%, -50%) rotate(${rot}deg) scale(1.8)`, opacity: 0.28, filter: 'blur(24px)', easing: 'cubic-bezier(.75,0,1,.5)' },
      { offset: HIT, transform: `translate(-50%, -50%) rotate(${rot}deg) scale(.85)`, opacity: 0.75, filter: 'blur(6px)' },
      { offset: 1, transform: `translate(-50%, -50%) rotate(${rot}deg) scale(.85)`, opacity: 0.75, filter: 'blur(6px)' },
    ], { duration: T, fill: 'forwards' });

    await sleep(T * 0.64);
    Sound.whoosh();
    await sleep(T * (HIT - 0.64));
    if (token !== runToken) return;

    // ---- impact ----
    tile.remove();
    const real = $(`#board .tile[data-id="${move.tile.id}"]`);
    if (real) real.style.opacity = '1';
    Sound.slam();
    shakeTable();
    scatter(r, move.tile.id);
    shockwave(cx, cy);
    setStatus('');

    await sleep(420);
    wrap.animate([
      { transform: `rotate(${rot}deg) translate(0px, 0px) scale(1)`, opacity: 1 },
      { transform: `rotate(${rot}deg) translate(0px, 110px) scale(1.3)`, opacity: 0 },
    ], { duration: 620, easing: 'cubic-bezier(.3,.6,.3,1)', fill: 'forwards' });
    shadow.animate([{ opacity: 0.75 }, { opacity: 0 }], { duration: 500, fill: 'forwards' });
    await sleep(700);
    grp.remove();
    shadow.remove();
    await sleep(250);
  }

  function shakeTable() {
    const kf = [];
    const n = 16;
    for (let i = 0; i <= n; i++) {
      const a = Math.pow(1 - i / n, 2);
      kf.push({ transform: i === n ? 'none' : `translate(${rnd(-26, 26) * a}px, ${rnd(-22, 22) * a}px) rotate(${rnd(-1.8, 1.8) * a}deg)` });
    }
    const o = { duration: 800, easing: 'linear' };
    $('#table').animate(kf, o);
    $('#fx').animate(kf, o);
    $('#hud').animate(kf.map((f) => ({ transform: f.transform.replace(/rotate\([^)]*\)/, '') })), o);
    $('#room').animate([{ filter: 'brightness(1.4)' }, { filter: 'brightness(1)' }], { duration: 280 });
  }

  function scatter(hit, hitId) {
    const hx = hit.x + hit.w / 2, hy = hit.y + hit.h / 2;
    const map = new Map(layout(state.board).map((r) => [r.id, r]));
    $$('#board .tile[data-id]').forEach((el) => {
      const r = map.get(el.dataset.id);
      if (!r) return;
      if (el.dataset.id === hitId) {
        el.animate([{ transform: 'none' }, { transform: `rotate(${rnd(-7, 7)}deg) scale(.97)` }], { duration: 260, fill: 'forwards' });
        return;
      }
      let vx = r.x + r.w / 2 - hx, vy = r.y + r.h / 2 - hy;
      const d = Math.hypot(vx, vy) || 1;
      vx /= d; vy /= d;
      const near = Math.exp(-d / 260);
      const push = 30 + 130 * near + rnd(0, 50);
      const tx = vx * push + rnd(-35, 35), ty = vy * push + rnd(-35, 35);
      const spin = (Math.random() < 0.5 ? -1 : 1) * (25 + 120 * near) * rnd(0.5, 1);
      const hop = 1.08 + 0.2 * near;
      el.animate([
        { transform: 'translate(0px, 0px) rotate(0deg) scale(1)' },
        { offset: 0.3, transform: `translate(${tx * 0.55}px, ${ty * 0.55}px) rotate(${spin * 0.6}deg) scale(${hop})` },
        { offset: 0.7, transform: `translate(${tx * 0.95}px, ${ty * 0.95}px) rotate(${spin * 0.95}deg) scale(1)` },
        { transform: `translate(${tx}px, ${ty}px) rotate(${spin}deg) scale(1)` },
      ], { duration: 700 + rnd(0, 380), delay: d * 0.35, easing: 'cubic-bezier(.12,.85,.3,1)', fill: 'forwards' });
    });
    // tiles standing in players' hands topple and slide too
    $$('.hand .tile').forEach((el) => {
      const tx = rnd(-22, 22), ty = rnd(-14, 14), spin = rnd(-40, 40);
      el.animate([
        { transform: 'none' },
        { offset: 0.35, transform: `translate(${tx * 0.6}px, ${ty * 0.6 - 10}px) rotate(${spin * 0.6}deg) scale(1.08)` },
        { transform: `translate(${tx}px, ${ty}px) rotate(${spin}deg)` },
      ], { duration: 600 + rnd(0, 300), delay: rnd(40, 160), easing: 'cubic-bezier(.15,.8,.3,1)', fill: 'forwards' });
    });
  }

  function shockwave(x, y) {
    const fx = $('#fx');
    const ring = document.createElement('div');
    ring.className = 'shock';
    ring.style.left = x + 'px';
    ring.style.top = y + 'px';
    fx.appendChild(ring);
    ring.animate([
      { transform: 'translate(-50%, -50%) scale(.15)', opacity: 0.95 },
      { transform: 'translate(-50%, -50%) scale(1)', opacity: 0 },
    ], { duration: 650, easing: 'cubic-bezier(.1,.7,.3,1)', fill: 'forwards' }).onfinish = () => ring.remove();
    for (let i = 0; i < 18; i++) {
      const p = document.createElement('div');
      p.className = 'dust';
      const sz = rnd(3, 9);
      Object.assign(p.style, { left: x + 'px', top: y + 'px', width: sz + 'px', height: sz + 'px' });
      fx.appendChild(p);
      const a = rnd(0, Math.PI * 2), dist = rnd(60, 200);
      p.animate([
        { transform: 'translate(-50%, -50%)', opacity: 0.9 },
        { transform: `translate(calc(-50% + ${Math.cos(a) * dist}px), calc(-50% + ${Math.sin(a) * dist}px)) scale(.3)`, opacity: 0 },
      ], { duration: rnd(450, 900), easing: 'cubic-bezier(.1,.8,.3,1)', fill: 'forwards' }).onfinish = () => p.remove();
    }
  }

  /* ================= End of hand / banner ================= */
  function winnerLine(r) {
    const s = r.winner;
    if (cfg.mode === 'partner') {
      const mate = (s + 2) % 4;
      if (isYou(mate)) return `${nm(mate)} & ${nm(s)} win the hand`;
      return `${nm(s)} & ${nm(mate)} win the hand`;
    }
    return isYou(s) ? 'You win the hand' : `${nm(s)} wins the hand`;
  }

  function endHand() {
    const r = state.result;
    let champ = -1;
    if (!preview) {
      match.handNo++;
      if (r.winTeam != null) match.scores[r.winTeam]++;
      renderScore();
      champ = match.scores.findIndex((x) => x >= cfg.target);
    }

    let title = r.type === 'domino' ? 'DOMINO!' : r.draw ? 'BLOCKED' : 'BLOCKED!';
    let sub = r.draw
      ? 'Lowest count is tied across sides. Nobody scores.'
      : winnerLine(r) + (r.type === 'block' ? ` with the lowest count (${r.counts[r.winner]})` : '');
    let kicker = preview ? 'Preview' : `Hand ${match.handNo}`;
    if (champ >= 0) {
      const others = match.scores.filter((_, t) => t !== champ && (cfg.mode === 'solo' || t < 2));
      title = others.every((x) => x === 0) ? 'SIX LOVE!' : 'MATCH!';
      kicker = 'Match over';
      sub = `${esc(teamName(champ))} ${cfg.mode === 'partner' || isYou(champ) ? 'take' : 'takes'} the match ${match.scores[champ]}–${Math.max(...others)}`;
    }
    $('#bKicker').textContent = kicker;
    $('#bTitle').textContent = title;
    $('#bSub').innerHTML = sub;
    $('#bScore').innerHTML = [0, 1, 2, 3]
      .filter((s) => state.hands[s].length)
      .map((s) => `<span>${nm(s)}: ${state.hands[s].length} left · ${DG.handPips(state.hands[s])} pips</span>`)
      .join('');

    const next = $('#bNext'), alt = $('#bAlt');
    if (preview) {
      next.textContent = 'Play for real';
      next.onclick = () => { hideBanner(); openSetup(); };
      alt.textContent = 'Slam again';
      alt.onclick = runPreview;
    } else if (champ >= 0) {
      next.textContent = 'Rematch';
      next.onclick = startMatch;
      alt.textContent = 'Setup';
      alt.onclick = () => { hideBanner(); openSetup(); };
    } else {
      next.textContent = 'Next hand';
      next.onclick = startHand;
      alt.textContent = 'Setup';
      alt.onclick = () => { hideBanner(); openSetup(); };
    }
    $('#banner').hidden = false;
    next.focus();
  }

  const hideBanner = () => { $('#banner').hidden = true; };

  /* ================= Match control ================= */
  function startMatch() {
    preview = false;
    match = { scores: [0, 0, 0, 0], handNo: 0 };
    startHand();
    renderDecor();
  }

  function startHand() {
    hideBanner();
    preview = false;
    runToken++;
    state = DG.newHand(cfg.mode, null); // whoever holds 6|6 leads every hand
    playHand(runToken);
  }

  /** Fast-forward a random hand to the moment before someone dominoes, then slam. */
  function runPreview() {
    hideBanner();
    closeSetup();
    Sound.init();
    runToken++;
    const token = runToken;
    preview = true;
    pending = null;
    revealAll = false;
    let demo = null;
    for (let i = 0; i < 300 && !demo; i++) {
      const st = DG.newHand(cfg.mode, null);
      while (!st.over) {
        const s = st.turn;
        const m = DG.legalMoves(st, s);
        if (!m.length) { DG.pass(st, s); continue; }
        if (st.hands[s].length === 1 && st.board.left.length + st.board.right.length >= 12) { demo = { st, s, move: m[0] }; break; }
        DG.play(st, s, DG.AI.greedy(st, s));
      }
    }
    if (!demo) return;
    state = demo.st;
    state.turn = demo.s;
    if (!match) { match = { scores: [0, 0, 0, 0], handNo: 0 }; }
    $('#board').innerHTML = '';
    $('#fx').innerHTML = '';
    renderScore();
    renderSeats();
    renderBoard();
    setTicker('Preview');
    setStatus(`${nm(demo.s)} has one domino left…`);
    (async () => {
      await sleep(900);
      if (token !== runToken) return;
      DG.play(state, demo.s, demo.move);
      setTicker(`${nm(demo.s)} played ${mini(demo.move.tile)}`);
      await slam(demo.s, demo.move, token);
      if (token !== runToken) return;
      endHand();
    })();
  }

  /* ================= Setup modal ================= */
  function buildSetup() {
    const rows = $('#seatRows');
    rows.innerHTML = '';
    cfg.seats.forEach((seat, i) => {
      const row = document.createElement('div');
      row.className = 'seat-row';
      if (i === 0) { // your seat: play it yourself, or give it to an AI to watch an all-AI game
        row.innerHTML = `<span class="team-tag" data-i="0"></span>
          <span><input type="text" maxlength="16" name="n0" aria-label="Your name"><span class="seat-fixed" data-name="0"></span></span>
          <select name="t0" aria-label="Seat 1 player">${Object.entries(TYPE_LABEL)
            .map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>`;
        $('input', row).value = seat.type === 'human' ? seat.name : 'You';
        $('select', row).value = seat.type;
      } else { // AI seat: pick a level; the name follows the level
        row.innerHTML = `<span class="team-tag" data-i="${i}"></span>
          <span class="seat-fixed" data-name="${i}"></span>
          <select name="t${i}" aria-label="Seat ${i + 1} level">${Object.entries(TYPE_LABEL)
            .filter(([k]) => k !== 'human').map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>`;
        $('select', row).value = seat.type;
      }
      rows.appendChild(row);
    });
    updateAiNames();
    $(`input[name=mode][value=${cfg.mode}]`).checked = true;
    $(`input[name=diff][value=${cfg.diff}]`).checked = true;
    const tv = $(`input[name=target][value="${cfg.target}"]`);
    if (tv) tv.checked = true;
    $('#optSpeed').value = String(cfg.speed);
    updateTags();
  }

  function updateTags() {
    const mode = $('input[name=mode]:checked').value;
    $$('.team-tag').forEach((el) => {
      const i = +el.dataset.i;
      el.textContent = mode === 'partner' ? `${SEAT_LABEL[i]} · ${i % 2 ? 'B' : 'A'}` : SEAT_LABEL[i];
      el.style.setProperty('--c', mode === 'partner' ? (i % 2 ? '#c98a12' : '#2f9c5e') : ['#2f9c5e', '#c98a12', '#d0604a', '#3d8fc9'][i]);
    });
    $('#modeBlurb').textContent = MODE_BLURB[mode];
  }

  /** Seat list as chosen in the setup form, with AI names filled in from their levels. */
  function seatsFromForm() {
    return nameSeats(cfg.seats.map((_, i) => {
      const type = $(`[name=t${i}]`).value;
      return type === 'human' ? { name: $('[name=n0]').value.trim() || 'You', type } : { type };
    }));
  }

  function updateAiNames() {
    seatsFromForm().forEach((seat, i) => {
      const label = $(`[data-name="${i}"]`);
      const human = seat.type === 'human';
      label.hidden = human;
      label.textContent = human ? '' : seat.name;
      if (i === 0) $('[name=n0]').hidden = !human;
    });
  }

  function readSetup() {
    cfg.mode = $('input[name=mode]:checked').value;
    cfg.diff = $('input[name=diff]:checked').value;
    cfg.target = +$('input[name=target]:checked').value;
    cfg.seats = seatsFromForm();
    cfg.speed = +$('#optSpeed').value;
    updateInfo();
  }

  function updateInfo() {
    const kinds = [...new Set(cfg.seats.filter((x) => x.type !== 'human').map((x) => DIFF_LABEL[x.type]))];
    const txt = `${cfg.mode === 'partner' ? 'Partners' : 'Solo'} · ${kinds.join(' / ') || 'All human'} · first to ${cfg.target}`;
    $('#hudMode').textContent = txt;
  }

  /* Decorative dominoes scattered on the felt while nothing is being played. */
  function renderDecor() {
    const el = $('#decor');
    el.innerHTML = '';
    if (state) return;
    [[2, 3, false, 4, 34, -8], [6, 2, false, 13, 62, 0], [4, 4, true, 8, 48, -12], [1, 5, true, 80, 40, 0],
     [3, 6, true, 85, 47, 0], [0, 2, false, 73, 66, 6]].forEach(([a, b, v, x, y, r]) => {
      const t = makeTile(a, b, v);
      Object.assign(t.style, { left: x + '%', top: y + '%', transform: `rotate(${r}deg)` });
      el.appendChild(t);
    });
  }

  function openSetup(opts = {}) { buildSetup(); $('.more').open = !!opts.more; $('#setup').hidden = false; }
  function closeSetup() { $('#setup').hidden = true; }

  /* ================= Wire up ================= */
  $('#setupForm').addEventListener('submit', (e) => {
    e.preventDefault();
    readSetup();
    Sound.init();
    closeSetup();
    startMatch();
  });
  $('#setupForm').addEventListener('change', (e) => {
    if (e.target.name === 'mode') updateTags();
    if (e.target.name === 'diff') { // difficulty applies to every AI seat
      $$('#seatRows select').forEach((sel) => { if (sel.value !== 'human') sel.value = e.target.value; });
    }
    if (e.target.name === 'diff' || /^t\d$/.test(e.target.name)) updateAiNames();
  });
  $('#btnPreview').addEventListener('click', () => { readSetup(); runPreview(); renderDecor(); });
  $('#btnSetup').addEventListener('click', () => openSetup());
  $('#btnOptions').addEventListener('click', () => openSetup({ more: true }));
  $('#btnRules').addEventListener('click', () => { $('#rules').hidden = false; $('#rulesClose').focus(); });
  $('#rulesClose').addEventListener('click', () => { $('#rules').hidden = true; });
  $('#btnDark').addEventListener('click', () => document.body.classList.toggle('dark'));
  $('#zoom').addEventListener('input', (e) => {
    $('#zoomOut').textContent = e.target.value;
    document.documentElement.style.setProperty('--zoom', e.target.value / 10);
    if (state) renderBoard();
  });

  let resizeT = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeT);
    resizeT = setTimeout(() => {
      if (!state) return;
      if (pending) pending.selected = null;
      renderBoard();
      renderSeats();
    }, 120);
  });

  renderSeats();
  renderDecor();
  updateInfo();
  openSetup();
})();
