'use strict';
/*
 * Christmas Party Gauntlet — game server.
 * Serves the static pages in /public and runs game rooms over a WebSocket at /ws.
 * All state lives in memory: one process is plenty for family-sized rooms.
 */
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const QRCode = require('qrcode');
const TRIVIA_BANK = require('./questions');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const CONFIG = {
  introMs: 4000,            // "Round 3: Quick Math" splash + countdown
  mathLimitMs: 10000,
  triviaLimitMs: 15000,
  reactionMinDelay: 2000,   // random wait before a phone turns green…
  reactionMaxDelay: 5000,   // …chosen separately for every player
  reactionWindowMs: 3000,   // how long you have to tap after green
  graceMs: 1500,            // network slack before the server closes a round
  falseStartPenalty: 200,
  minHumanMs: 100,          // faster than this is anticipation, so it counts as a false start
  maxPlayers: 30,
  roomTtlMs: 8 * 3600 * 1000,
};
const ROUND_ORDER = ['reaction', 'math', 'trivia'];
const ROUND_CHOICES = [3, 6, 9, 12, 15];
const REACTION_POINTS = [1000, 800, 650, 550, 450, 400, 350, 300];
const AVATARS = ['🎅', '🤶', '🦌', '⛄', '🎄', '🧝', '🍪', '🎁', '🔔', '⭐', '🐧', '🍭', '🧦', '❄️', '🐻‍❄️', '🕯️'];

/* ---------------------------------------------------------------- HTTP --- */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    return res.end('ok');
  }

  if (url.pathname === '/qr') {
    const data = url.searchParams.get('data') || '';
    if (!data || data.length > 300) { res.writeHead(400); return res.end(); }
    try {
      const svg = await QRCode.toString(data, { type: 'svg', margin: 1, color: { dark: '#0b2a1f', light: '#ffffff' } });
      res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=3600' });
      return res.end(svg);
    } catch {
      res.writeHead(500); return res.end();
    }
  }

  let p = url.pathname;
  if (p === '/') p = '/index.html';
  else if (p === '/host' || p === '/host/') p = '/host.html';
  const file = path.normalize(path.join(PUBLIC_DIR, p));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(404); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      return res.end('Not found');
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(buf);
  });
});

/* ------------------------------------------------------------- helpers --- */

const newId = () => crypto.randomBytes(9).toString('base64url');
const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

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

function triviaRound(item) {
  const options = shuffle([item.a, ...item.wrong.slice(0, 3)]);
  return { text: item.q, options, correct: options.indexOf(item.a), custom: !!item.custom };
}

/* --------------------------------------------------------------- rooms --- */

const rooms = new Map();

function makeCode() {
  const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O: too easy to confuse with 1 and 0
  let code;
  do { code = Array.from({ length: 4 }, () => L[crypto.randomInt(L.length)]).join(''); } while (rooms.has(code));
  return code;
}

function createRoom(opts = {}) {
  const room = {
    code: makeCode(),
    hostToken: newId(),
    hosts: new Set(),
    players: new Map(),
    settings: { rounds: ROUND_CHOICES.includes(Number(opts.rounds)) ? Number(opts.rounds) : 9 },
    customTrivia: parseCustomTrivia(opts.triviaText),
    phase: 'lobby',
    phaseEndsAt: null,
    schedule: [],
    roundIndex: -1,
    round: null,
    triviaQueue: [],
    prevRanks: null,
    timer: null,
    lastActive: Date.now(),
  };
  rooms.set(room.code, room);
  return room;
}

function standings(room) {
  const list = [...room.players.values()].sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt);
  let rank = 0;
  let prev = null;
  return list.map((p, i) => {
    if (p.score !== prev) { rank = i + 1; prev = p.score; }
    return {
      id: p.id, name: p.name, avatar: p.avatar, score: p.score, rank,
      connected: p.connected, lastPoints: p.lastPoints,
      prevRank: room.prevRanks ? room.prevRanks[p.id] ?? null : null,
    };
  });
}

function setPhase(room, phase, ms, next) {
  clearTimeout(room.timer);
  room.timer = null;
  room.phase = phase;
  room.phaseEndsAt = ms ? Date.now() + ms : null;
  if (ms && next) room.timer = setTimeout(next, ms);
  broadcast(room);
}

function startGame(room) {
  const n = room.settings.rounds;
  room.schedule = Array.from({ length: n }, (_, i) => ROUND_ORDER[i % ROUND_ORDER.length]);
  // Family questions first (they're the best part), then the built-in bank.
  room.triviaQueue = [...shuffle(room.customTrivia), ...shuffle(TRIVIA_BANK)];
  room.roundIndex = -1;
  room.prevRanks = null;
  for (const p of room.players.values()) { p.score = 0; p.lastPoints = null; }
  startRound(room);
}

function startRound(room) {
  room.roundIndex++;
  if (room.roundIndex >= room.schedule.length) return finishGame(room);
  const type = room.schedule[room.roundIndex];
  const round = {
    id: newId(),
    type,
    multiplier: room.roundIndex === room.schedule.length - 1 && room.schedule.length > 1 ? 2 : 1,
    answers: new Map(),
    delays: new Map(),
    results: null,
    q: null,
    limitMs: 0,
  };
  if (type === 'math') {
    round.q = makeMath();
    round.limitMs = CONFIG.mathLimitMs;
  } else if (type === 'trivia') {
    if (!room.triviaQueue.length) room.triviaQueue = shuffle(TRIVIA_BANK);
    round.q = triviaRound(room.triviaQueue.shift());
    round.limitMs = CONFIG.triviaLimitMs;
  }
  room.round = round;
  setPhase(room, 'intro', CONFIG.introMs, () => beginActive(room));
}

function reactionDelay(round, playerId) {
  if (!round.delays.has(playerId)) round.delays.set(playerId, randInt(CONFIG.reactionMinDelay, CONFIG.reactionMaxDelay));
  return round.delays.get(playerId);
}

function beginActive(room) {
  const r = room.round;
  r.startedAt = Date.now();
  let ms;
  if (r.type === 'reaction') {
    for (const p of room.players.values()) reactionDelay(r, p.id);
    ms = CONFIG.reactionMaxDelay + CONFIG.reactionWindowMs + CONFIG.graceMs + 1000;
  } else {
    ms = r.limitMs + CONFIG.graceMs;
  }
  setPhase(room, 'active', ms, () => endRound(room));
}

function handleAnswer(room, player, msg) {
  const r = room.round;
  if (room.phase !== 'active' || !r || msg.roundId !== r.id || r.answers.has(player.id)) return;
  let ans;
  if (r.type === 'reaction') {
    const ms = Number(msg.ms);
    if (msg.falseStart) ans = { falseStart: true };
    else if (!Number.isFinite(ms) || ms <= 0 || ms > CONFIG.reactionWindowMs) ans = { missed: true };
    else if (ms < CONFIG.minHumanMs) ans = { falseStart: true, ms: Math.round(ms) };
    else ans = { ms: Math.round(ms) };
  } else {
    const choice = Number(msg.choice);
    if (!Number.isInteger(choice) || choice < 0 || choice >= r.q.options.length) return;
    let ms = Number(msg.ms);
    if (!Number.isFinite(ms) || ms < 0) ms = r.limitMs;
    ans = { choice, ms: Math.min(Math.round(ms), r.limitMs) };
  }
  r.answers.set(player.id, ans);
  if (!checkAllAnswered(room)) broadcast(room);
}

function checkAllAnswered(room) {
  const r = room.round;
  if (room.phase !== 'active' || !r || r.ending) return false;
  const waiting = [...room.players.values()].filter((p) => p.connected && !r.answers.has(p.id));
  if (waiting.length || r.answers.size === 0) return false;
  r.ending = true;
  clearTimeout(room.timer);
  room.timer = setTimeout(() => endRound(room), 700);
  broadcast(room);
  return true;
}

function endRound(room) {
  const r = room.round;
  if (room.phase !== 'active' || !r) return;
  const prevRanks = {};
  for (const s of standings(room)) prevRanks[s.id] = s.rank;

  const results = [];
  if (r.type === 'reaction') {
    const valid = [...r.answers.entries()].filter(([, a]) => a.ms != null && !a.falseStart).sort((x, y) => x[1].ms - y[1].ms);
    const place = new Map(valid.map(([id], i) => [id, i]));
    for (const p of room.players.values()) {
      const a = r.answers.get(p.id) || { missed: true };
      let points = 0;
      if (a.falseStart) points = -CONFIG.falseStartPenalty;
      else if (place.has(p.id)) points = REACTION_POINTS[place.get(p.id)] ?? 250;
      results.push({ id: p.id, name: p.name, avatar: p.avatar, ms: a.ms ?? null, falseStart: !!a.falseStart, missed: !!a.missed, points: points * r.multiplier });
    }
    const order = (x) => (x.falseStart ? 1e9 : x.missed ? 2e9 : x.ms);
    results.sort((x, y) => order(x) - order(y));
  } else {
    for (const p of room.players.values()) {
      const a = r.answers.get(p.id);
      const correct = !!a && a.choice === r.q.correct;
      const points = correct ? 500 + Math.round(500 * (1 - a.ms / r.limitMs)) : 0;
      results.push({ id: p.id, name: p.name, avatar: p.avatar, choice: a ? a.choice : null, ms: a ? a.ms : null, correct, missed: !a, points: points * r.multiplier });
    }
    results.sort((x, y) => y.points - x.points || (x.ms ?? 1e9) - (y.ms ?? 1e9));
    r.counts = r.q.options.map((_, i) => results.filter((x) => x.choice === i).length);
  }

  for (const res of results) {
    const p = room.players.get(res.id);
    p.score = Math.max(0, p.score + res.points);
    p.lastPoints = res.points;
  }
  r.results = results;
  room.prevRanks = prevRanks;
  setPhase(room, 'results', 0);
}

function finishGame(room) {
  room.round = null;
  setPhase(room, 'final', 0);
}

function backToLobby(room) {
  clearTimeout(room.timer);
  room.round = null;
  room.roundIndex = -1;
  room.prevRanks = null;
  for (const p of room.players.values()) { p.score = 0; p.lastPoints = null; }
  setPhase(room, 'lobby', 0);
}

/* --------------------------------------------------------------- views --- */

function phaseMsLeft(room) {
  if (!room.phaseEndsAt) return null;
  let left = room.phaseEndsAt - Date.now();
  if (room.phase === 'active' && room.round && room.round.type !== 'reaction') left -= CONFIG.graceMs;
  return Math.max(0, left);
}

function roundPublic(room, withResults) {
  const r = room.round;
  if (!r) return null;
  const o = {
    id: r.id, type: r.type, multiplier: r.multiplier,
    number: room.roundIndex + 1, total: room.schedule.length,
  };
  if (r.q && room.phase !== 'intro') {
    o.question = r.q.text;
    o.options = r.q.options;
    o.limitMs = r.limitMs;
    o.custom = r.q.custom;
  }
  if (room.phase === 'results') {
    if (r.q) { o.correct = r.q.correct; o.counts = r.counts; }
    if (withResults) o.results = r.results;
  }
  return o;
}

function hostView(room) {
  const r = room.round;
  return {
    t: 'state', role: 'host',
    code: room.code, phase: room.phase, msLeft: phaseMsLeft(room),
    settings: room.settings, roundChoices: ROUND_CHOICES,
    triviaCount: room.customTrivia.length,
    players: standings(room),
    round: roundPublic(room, true),
    answered: r && room.phase === 'active' ? [...r.answers.keys()] : [],
  };
}

function playerView(room, p) {
  const st = standings(room);
  const r = room.round;
  const v = {
    t: 'state', role: 'player',
    code: room.code, phase: room.phase, msLeft: phaseMsLeft(room),
    me: st.find((s) => s.id === p.id) || null,
    playerCount: room.players.size,
    round: roundPublic(room, false),
  };
  if (r && room.phase === 'active') {
    const a = r.answers.get(p.id);
    v.answered = !!a;
    if (a && a.choice != null) v.choice = a.choice;
    if (r.type === 'reaction') { v.delay = reactionDelay(r, p.id); v.windowMs = CONFIG.reactionWindowMs; }
  }
  if (r && room.phase === 'results') v.myResult = r.results.find((x) => x.id === p.id) || null;
  if (room.phase === 'final') v.podium = st.slice(0, 3);
  return v;
}

function send(ws, obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}

function broadcast(room) {
  if (room.hosts.size) {
    const hv = JSON.stringify(hostView(room));
    for (const ws of room.hosts) if (ws.readyState === 1) ws.send(hv);
  }
  for (const p of room.players.values()) if (p.ws) send(p.ws, playerView(room, p));
}

/* ----------------------------------------------------------- websocket --- */

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });

function uniqueName(room, name, exceptId) {
  const taken = new Set([...room.players.values()].filter((p) => p.id !== exceptId).map((p) => p.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  for (let i = 2; ; i++) {
    const n = `${name.slice(0, 12)} ${i}`;
    if (!taken.has(n.toLowerCase())) return n;
  }
}

function handle(ws, msg) {
  const ctx = ws.ctx;
  if (ctx.room) ctx.room.lastActive = Date.now();

  switch (msg.t) {
    case 'host:create': {
      const room = createRoom(msg);
      ctx.room = room; ctx.role = 'host';
      room.hosts.add(ws);
      send(ws, { t: 'host:ok', code: room.code, token: room.hostToken });
      return broadcast(room);
    }
    case 'host:resume': {
      const room = rooms.get(String(msg.code || '').toUpperCase());
      if (!room || room.hostToken !== msg.token) return send(ws, { t: 'error', fatal: true, message: 'That room has closed.' });
      ctx.room = room; ctx.role = 'host';
      room.hosts.add(ws);
      send(ws, { t: 'host:ok', code: room.code, token: room.hostToken });
      return send(ws, hostView(room));
    }
    case 'player:join': {
      const room = rooms.get(String(msg.code || '').toUpperCase().trim());
      if (!room) return send(ws, { t: 'error', fatal: true, message: 'No room with that code. Check the big screen!' });
      let p = msg.playerId ? room.players.get(msg.playerId) : null;
      if (p) {
        if (p.ws && p.ws !== ws) { p.ws.ctx.playerId = null; p.ws.close(4000, 'replaced'); }
      } else {
        const name = clean(msg.name, 14);
        if (!name) return send(ws, { t: 'error', message: 'Please enter your name.' });
        if (room.players.size >= CONFIG.maxPlayers) return send(ws, { t: 'error', message: 'This room is full.' });
        p = {
          id: newId(), name: uniqueName(room, name),
          avatar: AVATARS.includes(msg.avatar) ? msg.avatar : pick(AVATARS),
          score: 0, lastPoints: null, joinedAt: Date.now(),
        };
        room.players.set(p.id, p);
      }
      p.ws = ws; p.connected = true;
      ctx.room = room; ctx.role = 'player'; ctx.playerId = p.id;
      send(ws, { t: 'joined', code: room.code, playerId: p.id });
      return broadcast(room);
    }
  }

  const room = ctx.room;
  if (!room) return;

  if (ctx.role === 'player') {
    const p = room.players.get(ctx.playerId);
    if (!p) return;
    if (msg.t === 'player:answer') return handleAnswer(room, p, msg);
    if (msg.t === 'player:leave') {
      room.players.delete(p.id);
      ctx.playerId = null;
      broadcast(room);
      checkAllAnswered(room);
    }
    return;
  }

  if (ctx.role !== 'host') return;
  switch (msg.t) {
    case 'host:settings':
      if (room.phase === 'lobby' && ROUND_CHOICES.includes(Number(msg.rounds))) room.settings.rounds = Number(msg.rounds);
      return broadcast(room);
    case 'host:trivia':
      room.customTrivia = parseCustomTrivia(msg.text);
      return broadcast(room);
    case 'host:start':
      if ((room.phase === 'lobby' || room.phase === 'final') && room.players.size > 0) startGame(room);
      return;
    case 'host:next':
      if (room.phase === 'results') startRound(room);
      else if (room.phase === 'active') endRound(room);
      return;
    case 'host:finish':
      if (room.phase !== 'lobby') finishGame(room);
      return;
    case 'host:lobby':
      return backToLobby(room);
    case 'host:kick': {
      const p = room.players.get(msg.playerId);
      if (!p) return;
      room.players.delete(p.id);
      if (p.ws) { send(p.ws, { t: 'kicked' }); p.ws.ctx.playerId = null; }
      broadcast(room);
      return checkAllAnswered(room);
    }
  }
}

wss.on('connection', (ws) => {
  ws.ctx = { room: null, role: null, playerId: null };
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;
    try { handle(ws, msg); } catch (err) { console.error('message error', err); }
  });
  ws.on('close', () => {
    const { room, role, playerId } = ws.ctx;
    if (!room) return;
    if (role === 'host') room.hosts.delete(ws);
    if (role === 'player' && playerId) {
      const p = room.players.get(playerId);
      if (p && p.ws === ws) {
        p.ws = null; p.connected = false;
        broadcast(room);
        checkAllAnswered(room);
      }
    }
  });
});

// Keep connections alive through proxies, and drop dead ones (phones that went to sleep).
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 20000);

// Forget rooms nobody has touched for a while.
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (now - room.lastActive > CONFIG.roomTtlMs) {
      clearTimeout(room.timer);
      rooms.delete(code);
    }
  }
}, 10 * 60 * 1000);

server.listen(PORT, () => {
  console.log(`\n🎄 Christmas Party Gauntlet is running on port ${PORT}\n`);
  console.log(`   Host screen (TV / laptop):  http://localhost:${PORT}/host`);
  const lan = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal);
  for (const i of lan) console.log(`   On the same Wi-Fi:          http://${i.address}:${PORT}/host`);
  console.log('');
});

module.exports = { server, CONFIG };
