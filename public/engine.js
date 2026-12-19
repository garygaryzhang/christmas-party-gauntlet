/*
 * Christmas Party Olympics — game engine.
 * Runs inside the host's browser (the iPad / TV screen). Players' phones connect to it
 * directly, so no server is needed. It also loads in Node for the tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./questions.js'));
  else root.GameEngine = factory(root.XG_QUESTIONS);
})(typeof self !== 'undefined' ? self : this, function (TRIVIA_BANK) {
  'use strict';

  const CONFIG = {
    introMs: 4000,            // "Round 3: Quick Math" splash + countdown
    mathLimitMs: 10000,
    triviaLimitMs: 15000,
    memoryLimitMs: 10000,     // time to pick after the tiles disappear
    memoryMsPerTile: 1000,    // how long the tiles stay up: 1 s per tile…
    memoryExtraMs: 1500,      // …plus a little extra
    reactionMinDelay: 2000,   // random wait before a phone turns green…
    reactionMaxDelay: 5000,   // …chosen separately for every player
    reactionWindowMs: 3000,   // how long you have to tap after green
    graceMs: 1500,            // network slack before a round is closed
    falseStartPenalty: 200,
    minHumanMs: 100,          // faster than this is anticipation: counts as a false start
    maxPlayers: 30,
  };
  const ROUND_ORDER = ['reaction', 'math', 'trivia', 'memory'];
  const ROUND_CHOICES = [4, 8, 12, 16];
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
    const kind = pick(['+', '+', '−', '−', '×', '×', '×', '÷']);
    let a, b, ans;
    if (kind === '+') { a = randInt(6, 75); b = randInt(5, 49); ans = a + b; }
    else if (kind === '−') { a = randInt(20, 99); b = randInt(3, a - 5); ans = a - b; }
    else if (kind === '×') { a = randInt(2, 12); b = randInt(2, 12); ans = a * b; }
    else { b = randInt(2, 10); ans = randInt(2, 12); a = b * ans; }

    const wrong = new Set();
    const nearby = kind === '×'
      ? [ans + a, ans - a, ans + b, ans - b, ans + 1, ans - 1, ans + 2, ans + 10]
      : [ans + 1, ans - 1, ans + 2, ans - 2, ans + 10, ans - 10, ans + 3, ans + 9];
    for (const n of shuffle(nearby)) {
      if (wrong.size >= 3) break;
      if (n > 0 && n !== ans) wrong.add(n);
    }
    while (wrong.size < 3) { const n = ans + randInt(-15, 15); if (n > 0 && n !== ans) wrong.add(n); }
    const options = shuffle([ans, ...wrong]).map(String);
    return { text: `${a} ${kind} ${b} = ?`, options, correct: options.indexOf(String(ans)) };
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

  /* Memory tiles. Ids: d1-d9 dots, b1-b9 bamboo, c1-c9 characters,
     wE wS wW wN winds, dr dg dw dragons (red, green, white). */
  const SUITS = ['d', 'b', 'c'];
  const HONORS = ['wE', 'wS', 'wW', 'wN', 'dr', 'dg', 'dw'];
  const randomTile = () => (Math.random() < 0.75 ? pick(SUITS) + randInt(1, 9) : pick(HONORS));
  // A tile that's easy to mix up with t: a neighbouring number, the same number in another suit, or another honor.
  function similarTile(t) {
    if (HONORS.includes(t)) return pick(HONORS.filter((h) => h !== t));
    const suit = t[0];
    const n = Number(t[1]);
    const near = [n - 1, n + 1].filter((x) => x >= 1 && x <= 9).map((x) => suit + x);
    const other = SUITS.filter((x) => x !== suit).map((x) => x + n);
    return pick(Math.random() < 0.6 ? near : other);
  }
  function makeMemory(len) {
    const pattern = [];
    while (pattern.length < len) { const t = randomTile(); if (!pattern.includes(t)) pattern.push(t); }
    const key = (row) => row.join(',');
    const seen = new Set([key(pattern)]);
    const variants = [];
    let guard = 0;
    while (variants.length < 3 && guard++ < 500) {
      const v = pattern.slice();
      const i = randInt(0, len - 1);
      if (Math.random() < 0.3 && i < len - 1) [v[i], v[i + 1]] = [v[i + 1], v[i]]; // two tiles swapped
      else v[i] = similarTile(v[i]);                                               // one tile changed
      if (new Set(v).size !== len || seen.has(key(v))) continue;
      seen.add(key(v));
      variants.push(v);
    }
    const options = shuffle([pattern, ...variants]);
    return {
      kind: 'memory', pattern, options, correct: options.indexOf(pattern),
      memorizeMs: len * CONFIG.memoryMsPerTile + CONFIG.memoryExtraMs,
    };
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
      this.settings = { rounds: ROUND_CHOICES.includes(Number(o.rounds)) ? Number(o.rounds) : 8 };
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
        players: [...this.players.values()].map(({ id, name, avatar, score, lastPoints, joinedAt }) => ({ id, name, avatar, score, lastPoints, joinedAt })),
        round: r && { ...r, answers: [...r.answers], delays: [...r.delays], ending: false },
      };
    }

    static restore(data, onUpdate) {
      const room = new Room({ code: data.code, onUpdate });
      Object.assign(room, {
        settings: data.settings, customTrivia: data.customTrivia || [], phase: data.phase,
        schedule: data.schedule || [], roundIndex: data.roundIndex, triviaQueue: data.triviaQueue || [],
        prevRanks: data.prevRanks || null,
      });
      for (const p of data.players || []) room.players.set(p.id, { ...p, connected: false });
      if (data.round) room.round = { ...data.round, answers: new Map(data.round.answers), delays: new Map(data.round.delays) };
      // A round that was running when the page closed: restart the splash, or score what came in.
      if (room.phase === 'intro') room._setPhase('intro', CONFIG.introMs, () => room._beginActive(), true);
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

    setRounds(n) { if (this.phase === 'lobby' && ROUND_CHOICES.includes(Number(n))) { this.settings.rounds = Number(n); this._changed(); } }
    setTrivia(text) { this.customTrivia = parseCustomTrivia(text); this._changed(); }

    start() {
      if (!(this.phase === 'lobby' || this.phase === 'final') || this.players.size === 0) return;
      const n = this.settings.rounds;
      this.schedule = Array.from({ length: n }, (_, i) => ROUND_ORDER[i % ROUND_ORDER.length]);
      // Family questions first (they're the best part), then the built-in bank.
      this.triviaQueue = [...shuffle(this.customTrivia), ...shuffle(TRIVIA_BANK)];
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
      } else if (type === 'memory') {
        // Rows get longer as the game goes on: 4, 4, 5, 5, 6…
        const n = this.schedule.slice(0, this.roundIndex).filter((t) => t === 'memory').length;
        round.q = makeMemory(Math.min(6, 4 + Math.floor(n / 2)));
        round.limitMs = CONFIG.memoryLimitMs;
      }
      this.round = round;
      this._setPhase('intro', CONFIG.introMs, () => this._beginActive());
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
      this.timer = setTimeout(() => this._endRound(), 700);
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
      if (r.q && this.phase !== 'intro') {
        o.question = r.q.text;
        o.options = r.q.options;
        o.limitMs = r.limitMs;
        o.custom = r.q.custom;
        if (r.q.kind === 'memory') { o.pattern = r.q.pattern; o.memorizeMs = r.q.memorizeMs; }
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
        settings: this.settings, roundChoices: ROUND_CHOICES,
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

  return { Room, CONFIG, ROUND_CHOICES, AVATARS, parseCustomTrivia, makeCode, makeMemory };
});
