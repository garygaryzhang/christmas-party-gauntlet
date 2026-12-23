/*
 * Christmas Party Olympics — game engine.
 * Runs inside the host's browser (the iPad / TV screen). Players' phones connect to it
 * directly, so no server is needed. It also loads in Node for the tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./questions.js'), require('./eras.js'), require('./places.js'), require('./tunes.js'), require('./avatars.js'));
  else root.GameEngine = factory(root.XG_QUESTIONS, root.XG_ERAS, root.XG_PLACES, root.XG_TUNES, root.XG_AVATARS);
})(typeof self !== 'undefined' ? self : this, function (TRIVIA_BANK, ERAS, PLACES, SONGS, AVATARS) {
  'use strict';

  const CONFIG = {
    introMs: 6000,            // "Round 3: Quick Math" splash + countdown (the same at every game speed)
    finalIntroMs: 2000,       // extra for "Final round! Double points!"
    mathLimitMs: 20000,       // answer times are generous so every age can keep up
    triviaLimitMs: 25000,
    tuneLimitMs: 25000,
    djMs: 90000,              // Name That Tune with a DJ: the longest they get to find the song and press play
    memoryLimitMs: 20000,     // time to pick after the items disappear
    stroopLimitMs: 15000,
    countLimitMs: 20000,
    puzzleLimitMs: 25000,
    raceTaps: 50,             // taps to reach the finish line…
    raceLimitMs: 20000,       // …or as far as you get in this time (the same at every game speed)
    // Motion games. The first settleMs of Steady Waiter and Freeze are for getting into position.
    motionIntroMs: 2000,      // extra on the intro screen, to stand up or get a good grip
    settleMs: 3000,
    shakeGoal: 40, shakeLimitMs: 20000,
    spinGoal: 1080, spinLimitMs: 30000, // degrees: 3 turns
    steadyLimitMs: 15000,
    freezeLimitMs: 18000,
    memorizeMs: 7000,         // how long the row stays up (the same at every game speed)
    reactionMinDelay: 2000,   // random wait before a phone turns green…
    reactionMaxDelay: 5000,   // …chosen separately for every player
    reactionWindowMs: 4000,   // how long you have to tap after green
    allAnsweredMs: 3000,      // once everyone has answered, wait this long before showing the answer
    graceMs: 1500,            // network slack before a round is closed
    falseStartPenalty: 200,
    minHumanMs: 100,          // faster than this is anticipation: counts as a false start
    maxPlayers: 30,
  };
  const ROUND_TYPES = ['reaction', 'math', 'trivia', 'timemachine', 'places', 'tune', 'memory', 'stroop', 'count', 'puzzle', 'race', 'steady', 'shake', 'freeze', 'spin'];
  const MOTION_TYPES = ['steady', 'shake', 'freeze', 'spin'];
  const QUIZ_TYPES = ROUND_TYPES.filter((t) => t !== 'reaction' && t !== 'race' && !MOTION_TYPES.includes(t));
  const MOTION_CHOICES = ['on', 'nospin', 'off'];
  // Rounds where you count up to a goal, first one there wins. The others in MOTION_TYPES last until time's up.
  const GOALS = { race: 'raceTaps', shake: 'shakeGoal', spin: 'spinGoal' };
  const isPhysical = (t) => t === 'race' || MOTION_TYPES.includes(t);
  const ROUND_CHOICES = [10, 15, 20, 30];
  // Game speed: multiplies every answer time limit.
  const PACES = { normal: 1, relaxed: 1.5, slow: 2 };
  const DEFAULT_PACE = 'relaxed';
  const REACTION_POINTS = [1000, 800, 650, 550, 450, 400, 350, 300];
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
      rules: 'Remember the Mahjong tiles, in order. Then find the match.',
      random: () => (Math.random() < 0.75 ? pick(SUITS) + randInt(1, 9) : pick(HONORS)),
      similar: similarTile,
    },
    christmas: {
      icon: '🎄', label: 'Christmas things', reveal: 'The Christmas things were…',
      rules: 'Remember the Christmas things, in order. Then find the match.',
      ...emojiKind(['🎅', '🤶', '🦌', '⛄', '🎄', '🎁', '🔔', '⭐', '🍪', '🧦', '🕯️', '🍭', '🛷', '🧸', '🎀']),
    },
    food: {
      icon: '🛒', label: 'Shopping list', reveal: 'The shopping list was…',
      rules: 'Remember the shopping list, in order. Then find the match.',
      ...emojiKind(['🍎', '🍌', '🍇', '🍓', '🍒', '🍐', '🍊', '🍋', '🥕', '🌽', '🥦', '🍉', '🥚', '🧀', '🍞']),
    },
    animals: {
      icon: '🐾', label: 'Animal parade', reveal: 'The animals were…',
      rules: 'Remember the animals, in order. Then find the match.',
      ...emojiKind(['🐶', '🐱', '🐭', '🐰', '🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐮', '🐷', '🐸', '🐵', '🐧']),
    },
    colors: {
      icon: '🎨', label: 'Colored lights', reveal: 'The lights were…',
      rules: 'Remember the colored lights, in order. Then find the match.',
      ...emojiKind(['🔴', '🟠', '🟡', '🟢', '🔵', '🟣', '🟤', '⚫', '⚪']),
    },
    digits: {
      icon: '☎️', label: 'Phone number', reveal: 'The number was…',
      rules: 'Remember the phone number, in order. Then find the match.',
      random: () => 'n:' + randInt(0, 9),
      similar: (t) => { const n = Number(t.slice(2)); return 'n:' + pick([n - 1, n + 1, n + 2, n - 2].filter((x) => x >= 0 && x <= 9)); },
    },
    cards: {
      icon: '🃏', label: 'Playing cards', reveal: 'The cards were…',
      rules: 'Remember the playing cards, in order. Then find the match.',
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
      memorizeMs: CONFIG.memorizeMs,
      memory: { id: kindId in MEMORY_KINDS ? kindId : 'mahjong', icon: kind.icon, label: kind.label, rules: kind.rules, reveal: kind.reveal },
    };
  }

  // Each block of 10 rounds: the reaction round, the race, 2 motion games and 6 quiz games. The motion and
  // quiz games take turns, so nothing repeats until everything has had its go. (Without motion games, all 10
  // others.) A reaction round always opens the game, and rounds where you move are never back to back.
  // `must`: quiz games that have to be in the first 10. `every`: extra ones for each block of 10.
  function makeSchedule(n, motion = 'on', must = [], leaveOut = [], every = []) {
    const motions = motion === 'off' ? [] : MOTION_TYPES.filter((t) => t !== 'spin' || motion === 'on');
    const turn = (list) => {
      let queue = [];
      return (k, first = []) => {
        const out = [];
        if (first.length) { queue = shuffle(list).filter((t) => !first.includes(t)); out.push(...first); }
        while (out.length < k) {
          if (!queue.length) queue = shuffle(list);
          const i = queue.findIndex((t) => !out.includes(t));
          if (i < 0) queue.push(...shuffle(list)); else out.push(...queue.splice(i, 1));
        }
        return out;
      };
    };
    const nextMotion = turn(motions);
    const nextQuiz = turn(QUIZ_TYPES.filter((t) => !leaveOut.includes(t)));
    const out = [];
    while (out.length < n) {
      const moves = motions.length ? 2 : 0;
      const types = ['reaction', 'race', ...nextMotion(moves), ...every, ...nextQuiz(8 - moves - every.length, out.length ? [] : must)];
      let block;
      do {
        block = shuffle(types);
        if (out.length === 0) block = ['reaction', ...block.filter((t) => t !== 'reaction')];
      } while ([...out.slice(-1), ...block].some((t, i, all) => i > 0 && (t === all[i - 1] || (isPhysical(t) && isPhysical(all[i - 1])))));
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
    return { kind: 'stroop', text: 'What color are the letters?', display: { word: word.name.toUpperCase(), ink: ink.hex }, options, correct: options.indexOf(ink.name) };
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

  /* 🧩 Picture Puzzle: one piece of a picture is missing. Two kinds:
     grid  - a 3×3 grid of tags whose shape, color or count follows a rule along the rows and columns;
     quilt - a quilt that's the same left-to-right and top-to-bottom, with one corner missing. */
  const PZ_SHAPES = ['star', 'tree', 'ball', 'heart', 'bell', 'candy'];
  const PZ_COLORS = ['r', 'b', 'y'];
  const QUESTION_PUZZLE = 'Which piece is missing?';
  // Each rule says which shape, color and count (0-2) goes in row r, column c.
  const GRID_RULES = [
    { shape: (r) => r, color: (r, c) => c, count: () => 0 },             // each row a shape, each column a color
    { shape: (r) => r, color: (r) => r, count: (r, c) => c },            // 1, 2, 3 along each row
    { shape: (r, c) => (r + c) % 3, color: (r) => r, count: () => 0 },   // every shape once in each row
    { shape: (r, c) => c, color: (r, c) => (r + c) % 3, count: (r) => r },
    { shape: (r, c) => (r + c) % 3, color: (r, c) => (r + 2 * c) % 3, count: () => 0 },
  ];
  function makeGridPuzzle() {
    const shapes = shuffle(PZ_SHAPES).slice(0, 3);
    const colors = shuffle(PZ_COLORS);
    const rule = pick(GRID_RULES);
    const at = (r, c) => [rule.shape(r, c), rule.color(r, c), rule.count(r, c)];
    const id = ([s, c, n]) => `g:${shapes[s]}:${colors[c]}:${n + 1}`;
    const cells = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cells.push(at(r, c));
    const hole = randInt(0, 8);
    const ans = cells[hole];
    // Wrong pieces use the same shapes, colors and counts, starting with those that differ in just one way.
    const used = [0, 1, 2].map((k) => [...new Set(cells.map((x) => x[k]))]);
    const others = [];
    for (const a of used[0]) for (const b of used[1]) for (const n of used[2]) others.push([a, b, n]);
    const diff = (x) => x.filter((v, k) => v !== ans[k]).length;
    const wrong = shuffle(others.filter((x) => diff(x) > 0)).sort((x, y) => diff(x) - diff(y)).slice(0, 3);
    return { cells: cells.map((x, i) => (i === hole ? null : id(x))), ans: id(ans), wrong: wrong.map(id) };
  }
  function makeQuiltPuzzle() {
    const flipX = (p) => [2, 1, 0, 5, 4, 3, 8, 7, 6].map((i) => p[i]).join('');
    const flipY = (p) => [6, 7, 8, 3, 4, 5, 0, 1, 2].map((i) => p[i]).join('');
    for (;;) {
      const patch = Array.from({ length: 9 }, () => pick(['r', 'b', 'y', 'w'])).join('');
      const corners = [patch, flipX(patch), flipY(patch), flipX(flipY(patch))];
      if (new Set(corners).size < 4 || new Set(patch).size < 3) continue; // too plain: the pieces would look alike
      const hole = randInt(0, 3);
      return {
        cells: corners.map((p, i) => (i === hole ? null : 'q:' + p)),
        ans: 'q:' + corners[hole],
        wrong: corners.filter((_, i) => i !== hole).map((p) => 'q:' + p), // right squares, turned the wrong way
      };
    }
  }
  function makePuzzle() {
    const kind = Math.random() < 0.65 ? 'grid' : 'quilt';
    const { cells, ans, wrong } = kind === 'grid' ? makeGridPuzzle() : makeQuiltPuzzle();
    const options = shuffle([ans, ...wrong]);
    return { kind: 'puzzle', text: QUESTION_PUZZLE, display: { kind, cells }, options, correct: options.indexOf(ans) };
  }

  // 🏁 Animal Race: everyone rides one of these.
  const RACERS = ['🐎', '🦌', '🐇', '🐕', '🐅', '🐘', '🐪', '🦘', '🐖', '🐓', '🦏', '🐿️', '🐢', '🐄', '🐑'];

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
      this.settings = { rounds: ROUND_CHOICES.includes(Number(o.rounds)) ? Number(o.rounds) : 10, pace: o.pace in PACES ? o.pace : DEFAULT_PACE, motion: MOTION_CHOICES.includes(o.motion) ? o.motion : 'on' };
      this.practice = false;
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
        phase: this.phase, practice: this.practice, schedule: this.schedule, roundIndex: this.roundIndex,
        triviaQueue: this.triviaQueue.slice(0, 40), prevRanks: this.prevRanks,
        eraOrder: this.eraOrder, eraQueues: this.eraQueues, placeOrder: this.placeOrder, placeQueues: this.placeQueues, tuneQueue: this.tuneQueue, hitQueue: this.hitQueue, djId: this.djId, memoryOrder: this.memoryOrder,
        players: [...this.players.values()].map(({ id, name, avatar, score, lastPoints, joinedAt }) => ({ id, name, avatar, score, lastPoints, joinedAt })),
        round: r && { ...r, answers: [...r.answers], delays: [...r.delays], steps: r.steps && [...r.steps], live: r.live && [...r.live], ending: false },
      };
    }

    static restore(data, onUpdate) {
      if ((data.schedule || []).some((t) => !ROUND_TYPES.includes(t))) throw new Error('saved by an older version of the game');
      const room = new Room({ code: data.code, onUpdate });
      Object.assign(room, {
        settings: { motion: 'on', ...data.settings }, practice: !!data.practice, customTrivia: data.customTrivia || [], phase: data.phase,
        schedule: data.schedule || [], roundIndex: data.roundIndex, triviaQueue: data.triviaQueue || [],
        prevRanks: data.prevRanks || null, eraOrder: data.eraOrder, eraQueues: data.eraQueues, placeOrder: data.placeOrder, placeQueues: data.placeQueues || {}, tuneQueue: data.tuneQueue, hitQueue: data.hitQueue, djId: data.djId || null, memoryOrder: data.memoryOrder,
      });
      for (const p of data.players || []) room.players.set(p.id, { ...p, connected: false });
      if (data.round) room.round = { ...data.round, answers: new Map(data.round.answers), delays: new Map(data.round.delays), steps: data.round.steps && new Map(data.round.steps), live: data.round.live && new Map(data.round.live) };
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
          avatar: AVATARS.info(msg.avatar) ? msg.avatar : pick(AVATARS.DEFAULTS),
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
    // The last round also announces double points, so it gets a little longer.
    _introMs() {
      const r = this.round;
      if (r && r.dj) return CONFIG.djMs;
      return CONFIG.introMs + (r && r.multiplier > 1 ? CONFIG.finalIntroMs : 0) + (r && MOTION_TYPES.includes(r.type) ? CONFIG.motionIntroMs : 0);
    }
    setMotion(m) { if (this.phase === 'lobby' && MOTION_CHOICES.includes(m)) { this.settings.motion = m; this._changed(); } }
    setPace(p) { if (this.phase === 'lobby' && p in PACES) { this.settings.pace = p; this._changed(); } }
    setRounds(n) { if (this.phase === 'lobby' && ROUND_CHOICES.includes(Number(n))) { this.settings.rounds = Number(n); this._changed(); } }
    setTrivia(text) { this.customTrivia = parseCustomTrivia(text); this._changed(); }

    // only: a round type, to practice just that one game and come back to the lobby.
    start(only) {
      if (!(this.phase === 'lobby' || this.phase === 'final') || this.players.size === 0) return;
      const n = this.settings.rounds;
      const tunes = !this.muted || !!this._dj(); // no music without sound
      this.practice = ROUND_TYPES.includes(only);
      this.schedule = this.practice ? [only] : makeSchedule(n, this.settings.motion, [...(tunes && !this._dj() ? ['tune'] : []), ...(this.customTrivia.length ? ['trivia'] : [])], tunes && !this._dj() ? [] : ['tune'], this._dj() ? ['tune', 'tune'] : []); // with a DJ: two songs in every 10 rounds
      // Family questions first (they're the best part), then the built-in bank.
      // Questions this iPad hasn't asked before come before ones it has.
      const seen = new Set(this.seenTrivia || []);
      const bank = shuffle(TRIVIA_BANK);
      this.triviaQueue = [...shuffle(this.customTrivia), ...bank.filter((q) => !seen.has(q.q)), ...bank.filter((q) => seen.has(q.q))];
      // Time Machine: go through the generations in a shuffled order, so each gets its turn.
      this.eraOrder = shuffle(ERAS.map((e) => e.id));
      this.memoryOrder = shuffle(MEMORY_KIND_IDS);
      const unheard = (list, key) => { const l = shuffle(list); return [...l.filter((x) => !seen.has(key(x))), ...l.filter((x) => seen.has(key(x)))]; };
      // Tunes the iPad plays: old favorites first, then classical, and Christmas songs last.
      this.tuneQueue = ['old', 'classic', 'xmas'].flatMap((k) => unheard(SONGS.TUNES.filter((x) => x.kind === k), (x) => x.t));
      // Hits for the DJ: the 80s, 90s and 2010s take turns, with every 6th song from the 60s. Other decades only after those run out.
      const era = (e) => unheard(SONGS.HITS.filter((x) => x.era === e), (x) => x.t);
      const main = shuffle(['1980s', '1990s', '2010s']).map(era);
      const sixties = era('1960s');
      this.hitQueue = [];
      for (let turn = 0; main.some((l) => l.length); turn++) {
        const list = main[turn % 3];
        if (list.length) this.hitQueue.push(list.shift());
        if (this.hitQueue.length % 6 === 5 && sixties.length) this.hitQueue.push(sixties.shift());
      }
      this.hitQueue.push(...sixties, ...unheard(SONGS.HITS.filter((x) => !this.hitQueue.includes(x) && !sixties.includes(x)), (x) => x.t));
      this.placeOrder = shuffle(PLACES.map((p) => p.id));
      const freshFirst = (themes) => Object.fromEntries(themes.map((e) => {
        const qs = shuffle(e.questions);
        return [e.id, [...qs.filter((q) => !seen.has(q.q)), ...qs.filter((q) => seen.has(q.q))]];
      }));
      this.eraQueues = freshFirst(ERAS);
      this.placeQueues = freshFirst(PLACES);
      this.roundIndex = -1;
      this.prevRanks = null;
      for (const p of this.players.values()) { p.score = 0; p.lastPoints = null; }
      this._startRound();
    }

    // The DJ plays the songs for Name That Tune on their own phone, instead of answering. Needs someone else to answer.
    setDj(id) { this.djId = this.players.has(id) ? id : null; this._changed(); }
    _dj() { const p = this.players.get(this.djId); return p && p.connected && this.players.size > 1 ? p : null; }
    djReady(playerId, msg) { if (this.round && this.round.dj === playerId && msg.roundId === this.round.id) this._musicOn(); }
    _musicOn() { if (this.phase === 'intro' && this.round.dj) this._beginActive(); }

    next() {
      if (this.phase === 'intro') return this._musicOn();
      if (this.phase === 'results') this._startRound();
      else if (this.phase === 'active') this._endRound();
    }

    finish() {
      if (this.practice) return this.toLobby();
      if (this.phase !== 'lobby') { this.round = null; this._setPhase('final', 0); }
    }

    toLobby() {
      this.practice = false;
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
      if (!player || this.phase !== 'active' || !r || msg.roundId !== r.id || r.answers.has(playerId) || r.dj === playerId) return;
      let ans;
      if (r.type === 'reaction') {
        const ms = Number(msg.ms);
        if (msg.falseStart) ans = { falseStart: true };
        else if (msg.ms == null || !Number.isFinite(ms) || ms <= 0 || ms > CONFIG.reactionWindowMs) ans = { missed: true };
        else if (ms < CONFIG.minHumanMs) ans = { falseStart: true, ms: Math.round(ms) };
        else ans = { ms: Math.round(ms) };
      } else if (GOALS[r.type]) { // sent on reaching the goal
        const ms = Number(msg.ms);
        if (!Number.isFinite(ms) || ms <= 0) return;
        ans = { ms: Math.min(Math.round(ms), r.limitMs) };
        r.steps.set(playerId, r.goal);
      } else if (r.live) { // Steady Waiter: how long, and average tilt. Freeze: how still (0 to 100).
        const ms = Number(msg.ms);
        const v = Number(msg.v);
        if (!Number.isFinite(ms) || ms < 0 || !Number.isFinite(v)) return;
        ans = { ms: Math.min(Math.round(ms), r.limitMs), v: Math.max(0, Math.min(100, v)) };
        r.live.set(playerId, ans.v);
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

    // Race (or shake, or spin) progress. Comes in several times a second from every phone, so it doesn't trigger a full
    // update: the big screen just moves the runner. Counts are totals, so a lost message does no harm.
    steps(playerId, msg) {
      const r = this.round;
      const n = Number(msg.n);
      if (this.phase !== 'active' || !r || !r.steps || msg.roundId !== r.id || !this.players.has(playerId) || !Number.isInteger(n)) return false;
      if (n <= (r.steps.get(playerId) || 0)) return false;
      r.steps.set(playerId, Math.min(n, r.goal));
      return true;
    }

    // Steady Waiter's tilt right now, or how still you've been so far in Freeze. Also just for the big screen.
    liveValue(playerId, msg) {
      const r = this.round;
      const v = Number(msg.v);
      if (this.phase !== 'active' || !r || !r.live || msg.roundId !== r.id || !this.players.has(playerId) || r.answers.has(playerId) || !Number.isFinite(v)) return;
      r.live.set(playerId, Math.max(0, Math.min(100, v)));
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
        round.q = { ...triviaRound(this.eraQueues[era.id].shift()), era: { id: era.id, icon: era.icon, label: era.label, who: era.who } };
        round.limitMs = CONFIG.triviaLimitMs;
      } else if (type === 'places') {
        // Like the eras: a different place each time, and its fresh questions first.
        if (!this.placeOrder || !this.placeOrder.length) this.placeOrder = shuffle(PLACES.map((p) => p.id));
        const placeId = this.placeOrder.shift();
        const place = PLACES.find((p) => p.id === placeId) || PLACES[0];
        if (!this.placeQueues[place.id] || !this.placeQueues[place.id].length) this.placeQueues[place.id] = shuffle(place.questions);
        round.q = { ...triviaRound(this.placeQueues[place.id].shift()), era: { id: place.id, icon: place.icon, label: place.label, who: place.who } };
        round.limitMs = CONFIG.triviaLimitMs;
      } else if (type === 'tune') {
        const dj = this._dj();
        const [bank, name] = dj ? [SONGS.HITS, 'hitQueue'] : [SONGS.TUNES, 'tuneQueue'];
        if (!this[name] || !this[name].length) this[name] = shuffle(bank);
        const song = this[name].shift();
        const like = (x) => x.t !== song.t && (dj ? x.era === song.era : x.kind === song.kind); // wrong answers from the same era or kind
        round.q = triviaRound({ q: dj ? `Name this hit from the ${song.era}!` : SONGS.KINDS[song.kind], a: song.t, wrong: shuffle(bank.filter(like)).slice(0, 3).map((x) => x.t) });
        round.song = song;
        round.dj = dj ? dj.id : null;
        round.limitMs = CONFIG.tuneLimitMs;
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
      } else if (type === 'puzzle') {
        round.q = makePuzzle();
        round.limitMs = CONFIG.puzzleLimitMs;
      } else if (type === 'race') {
        round.limitMs = CONFIG.raceLimitMs;
        round.goal = CONFIG.raceTaps;
        round.steps = new Map(); // playerId -> taps so far
        round.racers = shuffle(RACERS);
      } else if (type === 'shake' || type === 'spin') {
        round.limitMs = CONFIG[type + 'LimitMs'];
        round.goal = CONFIG[type + 'Goal'];
        round.steps = new Map(); // playerId -> shakes, or degrees turned
      } else if (type === 'steady' || type === 'freeze') {
        round.limitMs = CONFIG[type + 'LimitMs'];
        round.live = new Map(); // playerId -> see liveValue()
      }
      this.round = round;
      const m = this._paceFactor();
      if (!isPhysical(type)) round.limitMs = Math.round(round.limitMs * m);
      this._setPhase('intro', this._introMs(), () => this._beginActive());
    }

    // Lanes go by joining order, so they don't jump around during the race.
    _racer(playerId) {
      const lane = Math.max(0, [...this.players.keys()].indexOf(playerId));
      return this.round.racers[lane % this.round.racers.length];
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
        ms = ((r.q && r.q.memorizeMs) || 0) + r.limitMs + CONFIG.graceMs;
      }
      this._setPhase('active', ms, () => this._endRound());
    }

    _checkAllAnswered() {
      const r = this.round;
      if (this.phase !== 'active' || !r || r.ending) return false;
      const waiting = [...this.players.values()].filter((p) => p.connected && !r.answers.has(p.id) && p.id !== r.dj);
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
      } else if (r.steps) {
        // Finishers by time, then everyone else by how far they got. A tie shares the place.
        for (const p of this.players.values()) {
          const a = r.answers.get(p.id);
          const steps = r.steps.get(p.id) || 0;
          results.push({ id: p.id, name: p.name, avatar: p.avatar, racer: r.racers ? this._racer(p.id) : null, ms: a ? a.ms : null, steps, missed: !steps });
        }
        const order = (x) => (x.ms != null ? x.ms : 1e9 - x.steps);
        results.sort((x, y) => order(x) - order(y));
        for (const x of results) {
          x.place = results.findIndex((y) => order(y) === order(x)) + 1;
          x.points = x.missed ? 0 : (REACTION_POINTS[x.place - 1] ?? 250) * r.multiplier;
        }
      } else if (r.live) {
        // Steady Waiter: longest, then flattest. Freeze: stillest. Without a final message, use the last thing the phone said.
        const steady = r.type === 'steady';
        for (const p of this.players.values()) {
          const heard = r.live.has(p.id) && (p.connected || r.answers.has(p.id)); // a locked phone hasn't won
          const a = r.answers.get(p.id) || { ms: r.limitMs, v: heard ? r.live.get(p.id) : 0 };
          results.push({ id: p.id, name: p.name, avatar: p.avatar, ms: a.ms, v: a.v, full: heard && a.ms >= r.limitMs, missed: !heard });
        }
        const order = (x) => (x.missed ? 1e12 : steady ? -x.ms * 1000 + x.v : -x.v);
        results.sort((x, y) => order(x) - order(y));
        for (const x of results) {
          x.place = results.findIndex((y) => order(y) === order(x)) + 1;
          x.points = x.missed ? 0 : (REACTION_POINTS[x.place - 1] ?? 250) * r.multiplier;
        }
      } else {
        for (const p of this.players.values()) {
          const a = r.answers.get(p.id);
          const correct = !!a && a.choice === r.q.correct;
          const points = correct ? 500 + Math.round(500 * (1 - a.ms / r.limitMs)) : 0;
          results.push({ id: p.id, name: p.name, avatar: p.avatar, choice: a ? a.choice : null, ms: a ? a.ms : null, correct, missed: !a, points: points * r.multiplier });
        }
        results.sort((x, y) => y.points - x.points || (x.ms ?? 1e9) - (y.ms ?? 1e9));
        if (r.dj) { // the DJ gets the average of everyone else's points
          const mine = results.find((x) => x.id === r.dj);
          const others = results.filter((x) => x !== mine);
          if (mine) Object.assign(mine, { dj: true, missed: false, points: others.length ? Math.round(others.reduce((n, x) => n + x.points, 0) / others.length) : 0 });
        }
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
      if (this.practice) o.practice = true;
      if (r.dj) { const p = this.players.get(r.dj); o.djName = p ? p.name : 'the DJ'; }
      if (r.song && this.phase === 'results') o.song = r.song;
      if (r.q && r.q.memory) o.memory = r.q.memory; // which kind of memory game, for the intro screen
      if (r.q && r.q.era) o.era = r.q.era; // the era (Time Machine) or place (Home Towns), shown on the intro screen too: "this one's for the grandparents!"
      if (r.q && this.phase !== 'intro') {
        o.question = r.q.text;
        o.options = r.q.options;
        o.limitMs = r.limitMs;
        if (this.phase === 'active' && r.ending) o.allIn = true; // everyone has answered: the answer is coming
        o.custom = r.q.custom;
        if (r.q.kind === 'memory') { o.pattern = r.q.pattern; o.memorizeMs = r.q.memorizeMs; }
        if (r.q.display) o.display = r.q.display;
      }
      if (isPhysical(r.type)) {
        o.limitMs = r.limitMs;
        o.goal = r.goal;
        if (r.live) o.settleMs = CONFIG.settleMs;
        if (this.phase === 'active' && r.ending) o.allIn = true;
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
        triviaCount: this.customTrivia.length, djId: this.djId || null,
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
        if (r.steps) v.steps = r.steps.get(playerId) || 0;
      }
      if (r && r.dj && r.dj === playerId) v.djSong = r.song; // only the DJ's phone knows
      if (r && r.type === 'race' && this.players.has(playerId)) v.racer = this._racer(playerId);
      if (r && this.phase === 'results') v.myResult = (r.results || []).find((x) => x.id === playerId) || null;
      if (this.phase === 'final') v.podium = st.slice(0, 3);
      return v;
    }
  }

  return { Room, CONFIG, PACES, ROUND_TYPES, ERAS, PLACES, ROUND_CHOICES, AVATARS, parseCustomTrivia, makeCode, makeMath, makeMemory, MEMORY_KINDS, MOTION_TYPES, MOTION_CHOICES, makeStroop, makeCount, makePuzzle, makeSchedule };
});
