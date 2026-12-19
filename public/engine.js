/*
 * Christmas Party Olympics — game engine.
 * Runs inside the host's browser (the iPad / TV screen). Players' phones connect to it
 * directly, so no server is needed. It also loads in Node for the tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./questions.js'), require('./eras.js'));
  else root.GameEngine = factory(root.XG_QUESTIONS, root.XG_ERAS);
})(typeof self !== 'undefined' ? self : this, function (TRIVIA_BANK, ERAS) {
  'use strict';

  const CONFIG = {
    introMs: 7000,            // "Round 3: Quick Math" splash + rules + countdown (time to read them aloud)
    mathLimitMs: 20000,       // answer times are generous so every age can keep up
    triviaLimitMs: 25000,
    memoryLimitMs: 20000,     // time to pick after the items disappear
    stroopLimitMs: 15000,
    countLimitMs: 20000,
    sequenceLimitMs: 25000,
    memoryMsPerTile: 1500,    // how long the items stay up: 1.5 s per item…
    memoryExtraMs: 3000,      // …plus a little extra
    reactionMinDelay: 2000,   // random wait before a phone turns green…
    reactionMaxDelay: 5000,   // …chosen separately for every player
    reactionWindowMs: 4000,   // how long you have to tap after green
    allAnsweredMs: 3000,      // once everyone has answered, wait this long before showing the answer
    graceMs: 1500,            // network slack before a round is closed
    falseStartPenalty: 200,
    minHumanMs: 100,          // faster than this is anticipation: counts as a false start
    maxPlayers: 30,
  };
  const ROUND_TYPES = ['reaction', 'math', 'trivia', 'timemachine', 'memory', 'stroop', 'count', 'sequence'];
  const ROUND_CHOICES = [9, 12, 18, 27];
  // Game speed: multiplies the intro, the memorize time and every answer time limit.
  const PACES = { normal: 1, relaxed: 1.5, slow: 2 };
  const DEFAULT_PACE = 'relaxed';
  const REACTION_POINTS = [1000, 800, 650, 550, 450, 400, 350, 300];
  const AVATARS = ['🎅', '🤶', '🦌', '⛄', '🎄', '🧝', '🍪', '🎁', '🔔', '⭐', '🐧', '🍭', '🧦', '❄️', '🐻‍❄️', '🕯️'];
  const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O

  /* ------------------------------------------------------------- helpers --- */

  const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const clean = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
  const makeCode = () => Array.from({ length: 4 }, () => pick(CODE_LETTERS)).join('');

  function makeMath() {
    const style = pick(['+', '+', '−', '−', '×', '×', '×', '÷', 'missing', 'missing', 'half', 'double', 'three']);
    let text, ans, plausible = [];
    if (style === '+') { const a = randInt(6, 75), b = randInt(5, 49); ans = a + b; text = `${a} + ${b} = ?`; plausible = [ans + 10, ans - 10]; }
    else if (style === '−') { const a = randInt(20, 99), b = randInt(3, a - 5); ans = a - b; text = `${a} − ${b} = ?`; plausible = [ans + 10, a + b]; }
    else if (style === '×') { const a = randInt(2, 12), b = randInt(2, 12); ans = a * b; text = `${a} × ${b} = ?`; plausible = [ans + a, ans - b, a + b]; }
    else if (style === '÷') { const b = randInt(2, 10); ans = randInt(2, 12); text = `${b * ans} ÷ ${b} = ?`; plausible = [ans + 1, b]; }
    else if (style === 'missing') {
      // Fill in the blank: "? + 7 = 15" or "6 × ? = 42"
      if (Math.random() < 0.5) { const a = randInt(3, 40), b = randInt(3, 40); ans = b; text = `${a} + ? = ${a + b}`; plausible = [a + b, a]; }
      else { const a = randInt(2, 10), b = randInt(2, 10); ans = b; text = `${a} × ? = ${a * b}`; plausible = [a, b + 1]; }
    }
    else if (style === 'half') { ans = randInt(6, 50); text = `Half of ${ans * 2} = ?`; plausible = [ans * 4, ans + 2]; }
    else if (style === 'double') { const a = randInt(6, 60); ans = a * 2; text = `Double ${a} = ?`; plausible = [a + 2, ans + 10]; }
    else { const a = randInt(2, 9), b = randInt(2, 9), c = randInt(2, 9); ans = a + b + c; text = `${a} + ${b} + ${c} = ?`; plausible = [ans + 1, ans - 1]; }
    return { text, ...numberOptions(ans, plausible) };
  }

  function parseCustomTrivia(text) {
    const out = [];
    for (const line of String(text || '').split(/\r?\n/)) {
      const parts = line.split('|').map((s) => clean(s, 120)).filter(Boolean);
      if (parts.length < 3) continue;
      out.push({ q: clean(parts[0], 200), a: parts[1], wrong: parts.slice(2, 5), custom: true });
      if (out.length >= 60) break;
    }
    return out;
  }

  /* Memory rounds. Every memory round uses a different kind of thing to remember.
     Item ids: Mahjong tiles are d1-d9 dots, b1-b9 bamboo, c1-c9 characters, wE wS wW wN winds,
     dr dg dw dragons; other items are "e:<emoji>", "n:<digit>" or "k:<rank><suit>" (playing card). */
  const SUITS = ['d', 'b', 'c'];
  const HONORS = ['wE', 'wS', 'wW', 'wN', 'dr', 'dg', 'dw'];
  function similarTile(t) {
    if (HONORS.includes(t)) return pick(HONORS.filter((h) => h !== t));
    const suit = t[0];
    const n = Number(t[1]);
    const near = [n - 1, n + 1].filter((x) => x >= 1 && x <= 9).map((x) => suit + x);
    const other = SUITS.filter((x) => x !== suit).map((x) => x + n);
    return pick(Math.random() < 0.6 ? near : other);
  }
  const emojiKind = (list) => {
    const ids = list.map((e) => 'e:' + e);
    return { random: () => pick(ids), similar: (t) => pick(ids.filter((x) => x !== t)) };
  };
  const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const CARD_SUITS = ['♠', '♥', '♦', '♣'];
  const card = (rank, suit) => `k:${RANKS[rank]}${CARD_SUITS[suit]}`;
  const parseCard = (t) => ({ rank: RANKS.indexOf(t.slice(2, -1)), suit: CARD_SUITS.indexOf(t.slice(-1)) });
  const MEMORY_KINDS = {
    mahjong: {
      icon: '🀄', label: 'Mahjong tiles', reveal: 'The tiles were…',
      rules: 'Memorize the Mahjong tiles before they vanish, then pick the row that matches <b>exactly</b>, in the same order.',
      random: () => (Math.random() < 0.75 ? pick(SUITS) + randInt(1, 9) : pick(HONORS)),
      similar: similarTile,
    },
    christmas: {
      icon: '🎄', label: 'Christmas things', reveal: 'The Christmas things were…',
      rules: 'A row of Christmas things will appear. Remember them <b>in order</b>, then pick the matching row.',
      ...emojiKind(['🎅', '🤶', '🦌', '⛄', '🎄', '🎁', '🔔', '⭐', '🍪', '🧦', '🕯️', '🍭', '🛷', '🧸', '🎀']),
    },
    food: {
      icon: '🛒', label: 'Shopping list', reveal: 'The shopping list was…',
      rules: "Here's the shopping list! Remember the food <b>in order</b>, then pick the matching list.",
      ...emojiKind(['🍎', '🍌', '🍇', '🍓', '🍒', '🍐', '🍊', '🍋', '🥕', '🌽', '🥦', '🍉', '🥚', '🧀', '🍞']),
    },
    animals: {
      icon: '🐾', label: 'Animal parade', reveal: 'The animals were…',
      rules: 'The animals are marching past! Remember them <b>in order</b>, then pick the matching parade.',
      ...emojiKind(['🐶', '🐱', '🐭', '🐰', '🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐮', '🐷', '🐸', '🐵', '🐧']),
    },
    colors: {
      icon: '🎨', label: 'Colored lights', reveal: 'The lights were…',
      rules: 'The Christmas lights light up in a row. Remember the colors <b>in order</b>, then pick the matching row.',
      ...emojiKind(['🔴', '🟠', '🟡', '🟢', '🔵', '🟣', '🟤', '⚫', '⚪']),
    },
    digits: {
      icon: '☎️', label: 'Phone number', reveal: 'The number was…',
      rules: 'A phone number will appear. Remember the digits <b>in order</b>, then pick the matching number.',
      random: () => 'n:' + randInt(0, 9),
      similar: (t) => { const n = Number(t.slice(2)); return 'n:' + pick([n - 1, n + 1, n + 2, n - 2].filter((x) => x >= 0 && x <= 9)); },
    },
    cards: {
      icon: '🃏', label: 'Playing cards', reveal: 'The cards were…',
      rules: 'Some playing cards will be dealt. Remember them <b>in order</b>, then pick the matching hand.',
      random: () => card(randInt(0, 12), randInt(0, 3)),
      similar: (t) => {
        const { rank, suit } = parseCard(t);
        if (Math.random() < 0.5) return card(rank, pick([0, 1, 2, 3].filter((x) => x !== suit)));
        return card(pick([rank - 1, rank + 1].filter((x) => x >= 0 && x <= 12)), suit);
      },
    },
  };
  const MEMORY_KIND_IDS = Object.keys(MEMORY_KINDS);
  function makeMemory(len, kindId = 'mahjong') {
    const kind = MEMORY_KINDS[kindId] || MEMORY_KINDS.mahjong;
    const pattern = [];
    while (pattern.length < len) { const t = kind.random(); if (!pattern.includes(t)) pattern.push(t); }
    const key = (row) => row.join(',');
    const seen = new Set([key(pattern)]);
    const variants = [];
    let guard = 0;
    while (variants.length < 3 && guard++ < 500) {
      const v = pattern.slice();
      const i = randInt(0, len - 1);
      if (Math.random() < 0.3 && i < len - 1) [v[i], v[i + 1]] = [v[i + 1], v[i]]; // two items swapped
      else v[i] = kind.similar(v[i]);                                              // one item changed
      if (new Set(v).size !== len || seen.has(key(v))) continue;
      seen.add(key(v));
      variants.push(v);
    }
    const options = shuffle([pattern, ...variants]);
    return {
      kind: 'memory', pattern, options, correct: options.indexOf(pattern),
      memorizeMs: len * CONFIG.memoryMsPerTile + CONFIG.memoryExtraMs,
      memory: { id: kindId in MEMORY_KINDS ? kindId : 'mahjong', icon: kind.icon, label: kind.label, rules: kind.rules, reveal: kind.reveal },
    };
  }

  // Each block of 9 rounds has every game type once, plus a second Time Machine (so more
  // generations get their turn), in a shuffled order. A reaction round always opens the game,
  // and the same type never comes twice in a row.
  const BLOCK = [...ROUND_TYPES, 'timemachine'];
  function makeSchedule(n) {
    const out = [];
    while (out.length < n) {
      let block;
      for (;;) {
        block = shuffle(BLOCK);
        if (out.length === 0) block = ['reaction', ...block.filter((t) => t !== 'reaction')];
        const all = [...out, ...block];
        if (all.every((t, i) => i === 0 || t !== all[i - 1])) break;
      }
      out.push(...block);
    }
    return out.slice(0, n);
  }

  // Three wrong answers close to a number (plus any "plausible mistake" answers given first).
  function nearNumbers(ans, plausible = [], tight = false) {
    const wrong = [];
    const add = (n) => { if (Number.isInteger(n) && n >= 0 && n !== ans && !wrong.includes(n) && wrong.length < 3) wrong.push(n); };
    shuffle(plausible).slice(0, 2).forEach(add);
    shuffle(tight ? [ans + 1, ans - 1, ans + 2, ans - 2, ans + 3, ans - 3] : [ans + 1, ans - 1, ans + 2, ans - 2, ans + 3, ans + 10, ans - 10]).forEach(add);
    for (let k = 4; wrong.length < 3; k++) add(ans + k);
    return wrong;
  }
  function numberOptions(ans, plausible, tight) {
    const options = shuffle([ans, ...nearNumbers(ans, plausible, tight)]).map(String);
    return { options, correct: options.indexOf(String(ans)) };
  }

  /* 🎨 Color Clash (Stroop): a color word in a different ink. Tap the ink color. */
  const COLORS = [
    { name: 'Red', hex: '#ff4d4d' }, { name: 'Blue', hex: '#4d9bff' }, { name: 'Green', hex: '#3ddc84' },
    { name: 'Yellow', hex: '#ffd23f' }, { name: 'Purple', hex: '#c77dff' }, { name: 'Orange', hex: '#ff9f1c' },
    { name: 'Pink', hex: '#ff70a6' },
  ];
  function makeStroop() {
    const [word, ink, ...rest] = shuffle(COLORS);
    // The word itself is always one of the options: that's the trap.
    const options = shuffle([ink.name, word.name, ...rest.slice(0, 2).map((c) => c.name)]);
    return { kind: 'stroop', text: 'What color is the INK?', display: { word: word.name.toUpperCase(), ink: ink.hex }, options, correct: options.indexOf(ink.name) };
  }

  /* 🔔 Quick Count: a scatter of Christmas emoji. How many of one kind? */
  const COUNT_EMOJI = ['🎅', '🦌', '⛄', '🎁', '🔔', '⭐', '🍪', '🧦', '🎄', '🕯️', '🧤', '🎀', '🍭', '🛷', '❄️', '🐧', '🌟', '🧣'];
  function makeCount() {
    const [target, ...others] = shuffle(COUNT_EMOJI);
    const nTarget = randInt(4, 11);
    const total = Math.min(30, nTarget + randInt(8, 14));
    const kinds = [...Array(nTarget).fill(target)];
    const fillers = others.slice(0, 2);
    while (kinds.length < total) kinds.push(pick(fillers));
    // One item per cell of a 6×5 grid, nudged a little, so nothing overlaps.
    const cells = shuffle(Array.from({ length: 30 }, (_, i) => i)).slice(0, total);
    const items = shuffle(kinds).map((e, i) => ({
      e,
      x: Math.round(((cells[i] % 6) + 0.5) / 6 * 100 + randInt(-4, 4)),
      y: Math.round((Math.floor(cells[i] / 6) + 0.5) / 5 * 100 + randInt(-4, 4)),
      r: randInt(-25, 25),
    }));
    return { kind: 'count', text: `How many ${target}?`, display: { items }, ...numberOptions(nTarget, [nTarget + 1, nTarget - 1], true) };
  }

  /* 🧩 What's Next?: emoji patterns (easy for kids) and number patterns (for the grown-ups). */
  const SEQ_EMOJI = ['🎅', '🎄', '⭐', '🎁', '🦌', '⛄', '🔔', '🍪', '🧦', '🍭', '❄️', '🐧', '🛷', '🎀'];
  function makeSequence() {
    if (Math.random() < 0.45) {
      const unit = pick(['AB', 'ABC', 'AAB', 'ABB', 'ABCB', 'AABB', 'ABCD', 'AABC', 'ABAC']);
      const letters = [...new Set(unit)];
      const pool = shuffle(SEQ_EMOJI);
      const map = Object.fromEntries(letters.map((l, i) => [l, pool[i]]));
      const len = unit.length * 2 + randInt(0, unit.length - 1);
      const items = Array.from({ length: len }, (_, i) => map[unit[i % unit.length]]);
      const ans = map[unit[len % unit.length]];
      const choices = [...letters.map((l) => map[l]), ...pool.slice(letters.length)].slice(0, 4);
      const options = shuffle(choices);
      return { kind: 'sequence', text: 'What comes next?', display: { items }, options, correct: options.indexOf(ans) };
    }
    let seq;
    let plausible = [];
    const kind = pick(['up', 'down', 'double', 'zigzag', 'squares', 'growing', 'tens', 'halves', 'odds']);
    if (kind === 'up') { const a = randInt(1, 20), d = randInt(2, 9); seq = [0, 1, 2, 3, 4, 5].map((i) => a + i * d); plausible = [seq[5] + 1, seq[5] - 1]; }
    else if (kind === 'down') { const d = randInt(2, 9), a = randInt(6 * d + 5, 99); seq = [0, 1, 2, 3, 4, 5].map((i) => a - i * d); plausible = [seq[5] + 1, seq[5] - 1]; }
    else if (kind === 'double') { const a = randInt(1, 5); seq = [0, 1, 2, 3, 4, 5].map((i) => a * 2 ** i); plausible = [seq[4] + (seq[4] - seq[3]), seq[4] * 3]; }
    else if (kind === 'zigzag') { const a = randInt(1, 10), p = randInt(3, 7), m = randInt(1, p - 1); seq = [a]; for (let i = 1; i < 6; i++) seq.push(seq[i - 1] + (i % 2 ? p : -m)); plausible = [seq[4] - m, seq[4] + p + p]; }
    else if (kind === 'squares') { const k = randInt(1, 4); seq = [0, 1, 2, 3, 4, 5].map((i) => (k + i) ** 2); plausible = [seq[4] + (seq[4] - seq[3]), seq[5] + 1]; }
    else if (kind === 'tens') { const a = randInt(1, 9), d = pick([10, 20, 25, 50]); seq = [0, 1, 2, 3, 4, 5].map((i) => a + i * d); plausible = [seq[5] + 1, seq[5] - d + 1]; }
    else if (kind === 'halves') { const end = randInt(1, 6); seq = [5, 4, 3, 2, 1, 0].map((i) => end * 2 ** i); plausible = [seq[4] - 2, seq[4] / 2 + 1]; }
    else if (kind === 'odds') { const a = randInt(0, 10) * 2 + 1, d = pick([2, 4]); seq = [0, 1, 2, 3, 4, 5].map((i) => a + i * d); plausible = [seq[5] + 1, seq[5] - 1]; }
    else { const a = randInt(1, 10); seq = [a]; for (let i = 1; i < 6; i++) seq.push(seq[i - 1] + i); plausible = [seq[4] + 4, seq[4] + 6]; }
    const ans = seq[5];
    return { kind: 'sequence', text: 'What comes next?', display: { items: seq.slice(0, 5).map(String) }, ...numberOptions(ans, plausible) };
  }

  function triviaRound(item) {
    const options = shuffle([item.a, ...item.wrong.slice(0, 3)]);
    return { text: item.q, options, correct: options.indexOf(item.a), custom: !!item.custom };
  }

  /* ---------------------------------------------------------------- room --- */

  class Room {
    /**
     * @param {object} o
     * @param {string} [o.code]
     * @param {number} [o.rounds]
     * @param {string} [o.triviaText]
     * @param {function} o.onUpdate  called after every state change
     */
    constructor(o = {}) {
      this.code = o.code || makeCode();
      this.onUpdate = o.onUpdate || (() => {});
      this.players = new Map();
      this.settings = { rounds: ROUND_CHOICES.includes(Number(o.rounds)) ? Number(o.rounds) : 12, pace: o.pace in PACES ? o.pace : DEFAULT_PACE };
      this.customTrivia = parseCustomTrivia(o.triviaText);
      this.phase = 'lobby';
      this.phaseEndsAt = null;
      this.schedule = [];
      this.roundIndex = -1;
      this.round = null;
      this.triviaQueue = [];
      this.prevRanks = null;
      this.timer = null;
    }

    /* ---- persistence (so a reloaded host page can carry on) ---- */

    serialize() {
      const r = this.round;
      return {
        code: this.code, settings: this.settings, customTrivia: this.customTrivia,
        phase: this.phase, schedule: this.schedule, roundIndex: this.roundIndex,
        triviaQueue: this.triviaQueue.slice(0, 40), prevRanks: this.prevRanks,
        eraOrder: this.eraOrder, eraQueues: this.eraQueues, memoryOrder: this.memoryOrder,
        players: [...this.players.values()].map(({ id, name, avatar, score, lastPoints, joinedAt }) => ({ id, name, avatar, score, lastPoints, joinedAt })),
        round: r && { ...r, answers: [...r.answers], delays: [...r.delays], ending: false },
      };
    }

    static restore(data, onUpdate) {
      const room = new Room({ code: data.code, onUpdate });
      Object.assign(room, {
        settings: data.settings, customTrivia: data.customTrivia || [], phase: data.phase,
        schedule: data.schedule || [], roundIndex: data.roundIndex, triviaQueue: data.triviaQueue || [],
        prevRanks: data.prevRanks || null, eraOrder: data.eraOrder, eraQueues: data.eraQueues, memoryOrder: data.memoryOrder,
      });
      for (const p of data.players || []) room.players.set(p.id, { ...p, connected: false });
      if (data.round) room.round = { ...data.round, answers: new Map(data.round.answers), delays: new Map(data.round.delays) };
      // A round that was running when the page closed: restart the splash, or score what came in.
      if (room.phase === 'intro') room._setPhase('intro', room._introMs(), () => room._beginActive(), true);
      else if (room.phase === 'active') { room.phase = 'active'; room._endRound(true); }
      return room;
    }

    destroy() { clearTimeout(this.timer); this.onUpdate = () => {}; }

    /* ---- players ---- */

    join(msg) {
      let p = msg.playerId ? this.players.get(msg.playerId) : null;
      if (!p) {
        const name = clean(msg.name, 14);
        if (!name) return { error: 'Please enter your name.' };
        if (this.players.size >= CONFIG.maxPlayers) return { error: 'This room is full.' };
        p = {
          id: newId(), name: this._uniqueName(name),
          avatar: AVATARS.includes(msg.avatar) ? msg.avatar : pick(AVATARS),
          score: 0, lastPoints: null, joinedAt: Date.now(),
        };
        this.players.set(p.id, p);
      }
      p.connected = true;
      this._changed();
      return { playerId: p.id };
    }

    setConnected(id, on) {
      const p = this.players.get(id);
      if (!p || p.connected === on) return;
      p.connected = on;
      this._changed();
      if (!on) this._checkAllAnswered();
    }

    remove(id) {
      if (!this.players.delete(id)) return;
      this._changed();
      this._checkAllAnswered();
    }

    _uniqueName(name) {
      const taken = new Set([...this.players.values()].map((p) => p.name.toLowerCase()));
      if (!taken.has(name.toLowerCase())) return name;
      for (let i = 2; ; i++) {
        const n = `${name.slice(0, 12)} ${i}`;
        if (!taken.has(n.toLowerCase())) return n;
      }
    }

    /* ---- host controls ---- */

    _paceFactor() { return PACES[this.settings.pace] || PACES[DEFAULT_PACE]; }
    _introMs() { return Math.round(CONFIG.introMs * this._paceFactor()); }
    setPace(p) { if (this.phase === 'lobby' && p in PACES) { this.settings.pace = p; this._changed(); } }
    setRounds(n) { if (this.phase === 'lobby' && ROUND_CHOICES.includes(Number(n))) { this.settings.rounds = Number(n); this._changed(); } }
    setTrivia(text) { this.customTrivia = parseCustomTrivia(text); this._changed(); }

    start() {
      if (!(this.phase === 'lobby' || this.phase === 'final') || this.players.size === 0) return;
      const n = this.settings.rounds;
      this.schedule = makeSchedule(n);
      // Family questions first (they're the best part), then the built-in bank.
      // Questions this iPad hasn't asked before come before ones it has.
      const seen = new Set(this.seenTrivia || []);
      const bank = shuffle(TRIVIA_BANK);
      this.triviaQueue = [...shuffle(this.customTrivia), ...bank.filter((q) => !seen.has(q.q)), ...bank.filter((q) => seen.has(q.q))];
      // Time Machine: go through the generations in a shuffled order, so each gets its turn.
      this.eraOrder = shuffle(ERAS.map((e) => e.id));
      this.memoryOrder = shuffle(MEMORY_KIND_IDS);
      this.eraQueues = Object.fromEntries(ERAS.map((e) => {
        const qs = shuffle(e.questions);
        return [e.id, [...qs.filter((q) => !seen.has(q.q)), ...qs.filter((q) => seen.has(q.q))]];
      }));
      this.roundIndex = -1;
      this.prevRanks = null;
      for (const p of this.players.values()) { p.score = 0; p.lastPoints = null; }
      this._startRound();
    }

    next() {
      if (this.phase === 'results') this._startRound();
      else if (this.phase === 'active') this._endRound();
    }

    finish() { if (this.phase !== 'lobby') { this.round = null; this._setPhase('final', 0); } }

    toLobby() {
      this.round = null;
      this.roundIndex = -1;
      this.prevRanks = null;
      for (const p of this.players.values()) { p.score = 0; p.lastPoints = null; }
      this._setPhase('lobby', 0);
    }

    /* ---- answers ---- */

    answer(playerId, msg) {
      const r = this.round;
      const player = this.players.get(playerId);
      if (!player || this.phase !== 'active' || !r || msg.roundId !== r.id || r.answers.has(playerId)) return;
      let ans;
      if (r.type === 'reaction') {
        const ms = Number(msg.ms);
        if (msg.falseStart) ans = { falseStart: true };
        else if (msg.ms == null || !Number.isFinite(ms) || ms <= 0 || ms > CONFIG.reactionWindowMs) ans = { missed: true };
        else if (ms < CONFIG.minHumanMs) ans = { falseStart: true, ms: Math.round(ms) };
        else ans = { ms: Math.round(ms) };
      } else {
        const choice = Number(msg.choice);
        if (!Number.isInteger(choice) || choice < 0 || choice >= r.q.options.length) return;
        let ms = Number(msg.ms);
        if (!Number.isFinite(ms) || ms < 0) ms = r.limitMs;
        ans = { choice, ms: Math.min(Math.round(ms), r.limitMs) };
      }
      r.answers.set(playerId, ans);
      if (!this._checkAllAnswered()) this._changed();
    }

    /* ---- round flow ---- */

    _changed() { this.onUpdate(this); }

    _setPhase(phase, ms, next, silent) {
      clearTimeout(this.timer);
      this.timer = null;
      this.phase = phase;
      this.phaseEndsAt = ms ? Date.now() + ms : null;
      if (ms && next) this.timer = setTimeout(next, ms);
      if (!silent) this._changed();
    }

    _startRound() {
      this.roundIndex++;
      if (this.roundIndex >= this.schedule.length) return this.finish();
      const type = this.schedule[this.roundIndex];
      const round = {
        id: newId(), type,
        multiplier: this.roundIndex === this.schedule.length - 1 && this.schedule.length > 1 ? 2 : 1,
        answers: new Map(), delays: new Map(), results: null, q: null, limitMs: 0,
      };
      if (type === 'math') {
        round.q = makeMath();
        round.limitMs = CONFIG.mathLimitMs;
      } else if (type === 'trivia') {
        if (!this.triviaQueue.length) this.triviaQueue = shuffle(TRIVIA_BANK);
        round.q = triviaRound(this.triviaQueue.shift());
        round.limitMs = CONFIG.triviaLimitMs;
      } else if (type === 'timemachine') {
        if (!this.eraOrder || !this.eraOrder.length) this.eraOrder = shuffle(ERAS.map((e) => e.id));
        const eraId = this.eraOrder.shift();
        const era = ERAS.find((e) => e.id === eraId) || ERAS[0];
        this.eraQueues = this.eraQueues || {};
        if (!this.eraQueues[era.id] || !this.eraQueues[era.id].length) this.eraQueues[era.id] = shuffle(era.questions);
        round.q = { ...triviaRound(this.eraQueues[era.id].shift()), era: { icon: era.icon, label: era.label, who: era.who } };
        round.limitMs = CONFIG.triviaLimitMs;
      } else if (type === 'memory') {
        // Rows get longer as the game goes on: 4, 4, 5, 5, 6…
        const n = this.schedule.slice(0, this.roundIndex).filter((t) => t === 'memory').length;
        if (!this.memoryOrder || !this.memoryOrder.length) this.memoryOrder = shuffle(MEMORY_KIND_IDS);
        round.q = makeMemory(Math.min(6, 4 + Math.floor(n / 2)), this.memoryOrder.shift());
        round.limitMs = CONFIG.memoryLimitMs;
      } else if (type === 'stroop') {
        round.q = makeStroop();
        round.limitMs = CONFIG.stroopLimitMs;
      } else if (type === 'count') {
        round.q = makeCount();
        round.limitMs = CONFIG.countLimitMs;
      } else if (type === 'sequence') {
        round.q = makeSequence();
        round.limitMs = CONFIG.sequenceLimitMs;
      }
      this.round = round;
      const m = this._paceFactor();
      round.limitMs = Math.round(round.limitMs * m);
      if (round.q && round.q.memorizeMs) round.q.memorizeMs = Math.round(round.q.memorizeMs * m);
      this._setPhase('intro', this._introMs(), () => this._beginActive());
    }

    _delay(playerId) {
      const r = this.round;
      if (!r.delays.has(playerId)) r.delays.set(playerId, randInt(CONFIG.reactionMinDelay, CONFIG.reactionMaxDelay));
      return r.delays.get(playerId);
    }

    _beginActive() {
      const r = this.round;
      r.startedAt = Date.now();
      let ms;
      if (r.type === 'reaction') {
        for (const p of this.players.values()) this._delay(p.id);
        ms = CONFIG.reactionMaxDelay + CONFIG.reactionWindowMs + CONFIG.graceMs + 1000;
      } else {
        ms = (r.q.memorizeMs || 0) + r.limitMs + CONFIG.graceMs;
      }
      this._setPhase('active', ms, () => this._endRound());
    }

    _checkAllAnswered() {
      const r = this.round;
      if (this.phase !== 'active' || !r || r.ending) return false;
      const waiting = [...this.players.values()].filter((p) => p.connected && !r.answers.has(p.id));
      if (waiting.length || r.answers.size === 0) return false;
      r.ending = true;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this._endRound(), CONFIG.allAnsweredMs);
      this._changed();
      return true;
    }

    _endRound() {
      const r = this.round;
      if (this.phase !== 'active' || !r) return;
      const prevRanks = {};
      for (const s of this.standings()) prevRanks[s.id] = s.rank;

      const results = [];
      if (r.type === 'reaction') {
        const valid = [...r.answers.entries()].filter(([, a]) => a.ms != null && !a.falseStart).sort((x, y) => x[1].ms - y[1].ms);
        const place = new Map(valid.map(([id], i) => [id, i]));
        for (const p of this.players.values()) {
          const a = r.answers.get(p.id) || { missed: true };
          let points = 0;
          if (a.falseStart) points = -CONFIG.falseStartPenalty;
          else if (place.has(p.id)) points = REACTION_POINTS[place.get(p.id)] ?? 250;
          results.push({ id: p.id, name: p.name, avatar: p.avatar, ms: a.ms ?? null, falseStart: !!a.falseStart, missed: !!a.missed, points: points * r.multiplier });
        }
        const order = (x) => (x.falseStart ? 1e9 : x.missed ? 2e9 : x.ms);
        results.sort((x, y) => order(x) - order(y));
      } else {
        for (const p of this.players.values()) {
          const a = r.answers.get(p.id);
          const correct = !!a && a.choice === r.q.correct;
          const points = correct ? 500 + Math.round(500 * (1 - a.ms / r.limitMs)) : 0;
          results.push({ id: p.id, name: p.name, avatar: p.avatar, choice: a ? a.choice : null, ms: a ? a.ms : null, correct, missed: !a, points: points * r.multiplier });
        }
        results.sort((x, y) => y.points - x.points || (x.ms ?? 1e9) - (y.ms ?? 1e9));
        r.counts = r.q.options.map((_, i) => results.filter((x) => x.choice === i).length);
      }

      for (const res of results) {
        const p = this.players.get(res.id);
        p.score = Math.max(0, p.score + res.points);
        p.lastPoints = res.points;
      }
      r.results = results;
      this.prevRanks = prevRanks;
      this._setPhase('results', 0);
    }

    /* ---- views ---- */

    standings() {
      const list = [...this.players.values()].sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt);
      let rank = 0;
      let prev = null;
      return list.map((p, i) => {
        if (p.score !== prev) { rank = i + 1; prev = p.score; }
        return {
          id: p.id, name: p.name, avatar: p.avatar, score: p.score, rank,
          connected: !!p.connected, lastPoints: p.lastPoints,
          prevRank: this.prevRanks ? this.prevRanks[p.id] ?? null : null,
        };
      });
    }

    _msLeft() {
      if (!this.phaseEndsAt) return null;
      let left = this.phaseEndsAt - Date.now();
      if (this.phase === 'active' && this.round && this.round.type !== 'reaction') left -= CONFIG.graceMs;
      return Math.max(0, left);
    }

    _roundPublic(withResults) {
      const r = this.round;
      if (!r) return null;
      const o = { id: r.id, type: r.type, multiplier: r.multiplier, number: this.roundIndex + 1, total: this.schedule.length };
      if (r.q && r.q.memory) o.memory = r.q.memory; // which kind of memory game, for the intro screen
      if (r.q && r.q.era) o.era = r.q.era; // shown on the intro screen too: "this one's for the grandparents!"
      if (r.q && this.phase !== 'intro') {
        o.question = r.q.text;
        o.options = r.q.options;
        o.limitMs = r.limitMs;
        if (this.phase === 'active' && r.ending) o.allIn = true; // everyone has answered: the answer is coming
        o.custom = r.q.custom;
        if (r.q.kind === 'memory') { o.pattern = r.q.pattern; o.memorizeMs = r.q.memorizeMs; }
        if (r.q.display) o.display = r.q.display;
      }
      if (this.phase === 'results') {
        if (r.q) { o.correct = r.q.correct; o.counts = r.counts; }
        if (withResults) o.results = r.results;
      }
      return o;
    }

    hostView() {
      const r = this.round;
      return {
        code: this.code, phase: this.phase, msLeft: this._msLeft(),
        settings: this.settings, roundChoices: ROUND_CHOICES, paces: Object.keys(PACES),
        triviaCount: this.customTrivia.length,
        players: this.standings(),
        round: this._roundPublic(true),
        answered: r && this.phase === 'active' ? [...r.answers.keys()] : [],
      };
    }

    playerView(playerId, st = this.standings()) {
      const r = this.round;
      const v = {
        t: 'state',
        code: this.code, phase: this.phase, msLeft: this._msLeft(),
        me: st.find((s) => s.id === playerId) || null,
        playerCount: this.players.size,
        round: this._roundPublic(false),
      };
      if (r && this.phase === 'active') {
        const a = r.answers.get(playerId);
        v.answered = !!a;
        if (a && a.choice != null) v.choice = a.choice;
        if (r.type === 'reaction') { v.delay = this._delay(playerId); v.windowMs = CONFIG.reactionWindowMs; }
      }
      if (r && this.phase === 'results') v.myResult = (r.results || []).find((x) => x.id === playerId) || null;
      if (this.phase === 'final') v.podium = st.slice(0, 3);
      return v;
    }
  }

  return { Room, CONFIG, PACES, ROUND_TYPES, BLOCK, ERAS, ROUND_CHOICES, AVATARS, parseCustomTrivia, makeCode, makeMath, makeMemory, MEMORY_KINDS, makeStroop, makeCount, makeSequence, makeSchedule };
});
