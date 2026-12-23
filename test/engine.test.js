// Plays full games against the engine with fake players. Run with: npm test
'use strict';
const assert = require('assert');
const E = require('../public/engine.js');
const { Room, CONFIG } = E;

CONFIG.introMs = 20; CONFIG.finalIntroMs = 0; // speed things up
CONFIG.allAnsweredMs = 20;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 3000) {
  const t = Date.now();
  while (!fn()) { if (Date.now() - t > ms) throw new Error('timed out'); await sleep(5); }
}

// Question generators: always 4 distinct options and one right answer.
for (let i = 0; i < 1000; i++) {
  for (const make of [E.makeStroop, E.makeCount, E.makePuzzle, () => E.makeMemory(4 + (i % 3))]) {
    const q = make();
    assert.equal(new Set(q.options.map(String)).size, 4);
    assert.ok(q.correct >= 0 && q.correct < 4);
  }
  const c = E.makeCount();
  const target = c.text.replace('How many ', '').replace('?', '');
  assert.equal(String(c.display.items.filter((x) => x.e === target).length), c.options[c.correct], 'count answer matches the picture');
  const s = E.makeStroop();
  assert.notEqual(s.options[s.correct].toUpperCase(), s.display.word, 'stroop ink differs from the word');
}
// Every kind of memory game: 4 different rows of distinct items, the right one is the pattern, and
// each wrong row differs from it in at most two places.
for (const kind of Object.keys(E.MEMORY_KINDS)) {
  for (let i = 0; i < 500; i++) {
    const q = E.makeMemory(4 + (i % 3), kind);
    assert.equal(q.memory.id, kind);
    assert.equal(new Set(q.options.map(String)).size, 4, `${kind}: 4 different rows`);
    assert.deepEqual(q.options[q.correct], q.pattern);
    for (const row of q.options) {
      assert.equal(new Set(row).size, row.length, `${kind}: no repeats in a row`);
      assert.ok(row.filter((t, j) => t !== q.pattern[j]).length <= 2, `${kind}: wrong rows are close to the pattern`);
    }
  }
}
console.log(`✓ ${Object.keys(E.MEMORY_KINDS).length} kinds of memory game`);
// Game speed: relaxed is the default, and multiplies every time limit.
{
  const r = new Room({});
  assert.equal(r.settings.pace, 'relaxed');
  r.setPace('slow'); assert.equal(r.settings.pace, 'slow');
  r.setPace('silly'); assert.equal(r.settings.pace, 'slow');
  for (const [pace, f] of Object.entries(E.PACES)) {
    const room = new Room({ pace });
    room.join({ name: 'A' });
    room.start();
    room.schedule = ['reaction', 'trivia']; room.phase = 'results';
    room.next();
    const t = room.round.type;
    const base = { math: CONFIG.mathLimitMs, trivia: CONFIG.triviaLimitMs, timemachine: CONFIG.triviaLimitMs, memory: CONFIG.memoryLimitMs, stroop: CONFIG.stroopLimitMs, count: CONFIG.countLimitMs, puzzle: CONFIG.puzzleLimitMs }[t];
    assert.equal(room.round.limitMs, Math.round(base * f), `${pace} ${t} limit`);
    room.destroy();
  }
  r.destroy();
}
console.log('✓ game speeds');
// Every built-in question has a recorded clip in every voice (run tools/make_voice.py after adding questions).
{
  const fs = require('fs');
  const path = require('path');
  const V = require('../public/voice.js');
  const manifest = require('../public/voice/manifest.json');
  const texts = [...require('../public/questions.js').map((q) => q.q), ...E.ERAS.flatMap((e) => e.questions.map((q) => q.q))];
  for (let i = 0; i < 3000; i++) texts.push(E.makeMath().text, E.makeCount().text, E.makeStroop().text, E.makePuzzle().text);
  texts.push(...Object.values(V.LINES));
  const missing = new Set();
  for (const t of texts) {
    for (const key of V.plan(t)) {
      const id = manifest.clips[key];
      if (!id) { missing.add(key); continue; }
      for (const voice of Object.keys(manifest.voices)) {
        assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', 'voice', voice, id + '.mp3')), `clip file for ${key} (${voice})`);
      }
    }
  }
  const introKeys = [...E.ROUND_TYPES.filter((t) => t !== 'timemachine' && t !== 'memory').map((type) => ({ type })),
    ...E.ERAS.map((era) => ({ type: 'timemachine', era })), ...Object.keys(E.MEMORY_KINDS).map((id) => ({ type: 'memory', memory: { id } }))].map(V.introKey);
  for (const key of introKeys) if (!manifest.clips[key]) missing.add(key);
  // Announcements: all the lines, and every character that has a spoken name.
  for (const t of [...Object.values(V.PARTY).flat(), ...V.ROASTS]) if (!manifest.clips['q:' + t]) missing.add(t);
  for (const [a, c] of Object.entries(V.CHARACTERS)) { assert.ok(E.AVATARS.info(a), `${a} can be picked`); if (!manifest.clips['c:' + c]) missing.add(c); }
  const has = (k) => !!manifest.clips[k];
  assert.deepEqual(V.whoKeys('Grandma 2', '🐼', has), ['m:grandma']);
  assert.deepEqual(V.whoKeys('Uncle Bob', '🐼', has), ['m:uncle', 'm:bob']);
  assert.deepEqual(V.whoKeys('Zoë', '🐼', has), ['m:zoe']);
  assert.deepEqual(V.whoKeys('Xqzt', '🐼', has), ['c:panda']);
  assert.deepEqual(V.whoKeys('小明', '👩', has), ['q:' + V.PARTY.look]);
  assert.deepEqual([...missing], [], 'questions without a recording: run tools/make_voice.py');
  assert.deepEqual(V.plan('12 × 7 = ?'), ['w:whatIs', 'n:12', 'w:times', 'n:7']);
  assert.deepEqual(V.plan('5 + ? = 12'), ['n:5', 'w:plusWhat', 'n:12']);
}
console.log('✓ every question has a recording');
// Avatars: every one the picker can send is accepted, and anything else gets a friendly default.
{
  const A = E.AVATARS;
  const all = A.GROUPS.flatMap((g) => g.list);
  assert.equal(new Set(all).size, all.length, 'no duplicate avatars');
  const room = new Room({});
  const avatarOf = (avatar) => { const { playerId } = room.join({ name: 'A', avatar }); const a = room.players.get(playerId).avatar; room.remove(playerId); return a; };
  for (const a of all) for (const t of A.TONES) assert.equal(avatarOf(A.withTone(a, t)), A.withTone(a, t));
  for (const bad of ['🧦', '<b>', undefined]) assert.ok(A.DEFAULTS.includes(avatarOf(bad)));
  room.destroy();
  console.log(`✓ ${all.length} avatars`);
}
// Picture puzzles: exactly one piece missing, and it's really the one the pattern calls for.
for (let i = 0; i < 4000; i++) {
  const q = E.makePuzzle();
  const { kind, cells } = q.display;
  const hole = cells.indexOf(null);
  assert.equal(cells.filter((c) => c === null).length, 1);
  const ok = q.options.filter((o) => {
    const full = cells.map((c, j) => (j === hole ? o : c));
    if (kind === 'quilt') { // the same left-to-right and top-to-bottom
      const at = (x, y) => full[(y > 2 ? 2 : 0) + (x > 2 ? 1 : 0)].slice(2)[(y % 3) * 3 + (x % 3)];
      for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) if (at(x, y) !== at(5 - x, y) || at(x, y) !== at(x, 5 - y)) return false;
      return true;
    }
    // Each attribute is the same along every row, or all different along every row; and likewise for columns.
    const val = (r, c, k) => full[r * 3 + c].split(':')[k];
    return [1, 2, 3].every((k) => [val, (r, c, kk) => val(c, r, kk)].every((v) => {
      const sizes = [0, 1, 2].map((r) => new Set([0, 1, 2].map((c) => v(r, c, k))).size);
      return sizes.every((n) => n === sizes[0]) && sizes[0] !== 2;
    }));
  });
  assert.deepEqual(ok, [q.options[q.correct]], JSON.stringify(q));
}
console.log('✓ picture puzzles have exactly one right piece');
// Every math question's marked answer really is the answer.
function solveMath(text) {
  let m;
  if ((m = text.match(/^Half of (\d+) = \?$/))) return m[1] / 2;
  if ((m = text.match(/^Double (\d+) = \?$/))) return m[1] * 2;
  if ((m = text.match(/^(\d+) \+ \? = (\d+)$/))) return m[2] - m[1];
  if ((m = text.match(/^(\d+) × \? = (\d+)$/))) return m[2] / m[1];
  const expr = text.replace(' = ?', '').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
  assert.match(expr, /^[\d +*/-]+$/, `unexpected math question: ${text}`);
  return Function(`return (${expr})`)();
}
const styles = new Set();
for (let i = 0; i < 5000; i++) {
  const q = E.makeMath();
  assert.equal(new Set(q.options).size, 4);
  assert.equal(String(solveMath(q.text)), q.options[q.correct], q.text);
  assert.ok(q.options.every((o) => Number(o) >= 0));
  styles.add(q.text.replace(/\d+/g, 'n'));
}
assert.ok(styles.size >= 8, 'math has variety');
const Q = require('../public/questions.js');
assert.ok(Q.length >= 130);
assert.equal(new Set(Q.map((q) => q.q)).size, Q.length, 'no duplicate trivia');
console.log(`✓ question generators (${styles.size} math styles, ${Q.length} trivia questions)`);

for (const n of E.ROUND_CHOICES) {
  const s = E.makeSchedule(n);
  assert.equal(s.length, n);
  assert.equal(s[0], 'reaction', 'reaction opens the game');
  assert.ok(s.every((t, i) => i === 0 || t !== s[i - 1]), 'no type twice in a row');
  if (n >= 10) {
    assert.equal(new Set(s.slice(0, 10)).size, E.ROUND_TYPES.length, 'every type in each block of 10');
    assert.equal(s.slice(0, 10).filter((t) => t === 'timemachine').length, 2, 'two Time Machine rounds per block');
  }
}
console.log('✓ schedules');

// Time Machine eras: every question valid, no duplicates anywhere.
const allQ = new Set(Q.map((q) => q.q));
for (const era of E.ERAS) {
  assert.ok(era.icon && era.label && era.who);
  assert.ok(era.questions.length >= 12, `${era.label} has enough questions`);
  for (const q of era.questions) {
    assert.equal(q.wrong.length, 3, q.q);
    assert.equal(new Set([q.a, ...q.wrong]).size, 4, q.q);
    assert.ok(!allQ.has(q.q), `duplicate question: ${q.q}`);
    allQ.add(q.q);
  }
}
console.log(`✓ ${E.ERAS.length} eras, ${E.ERAS.reduce((n, e) => n + e.questions.length, 0)} Time Machine questions`);

(async () => {
  let room = new Room({ rounds: 10, triviaText: 'What did Uncle Mike burn in 2019? | The turkey | The pie | The tree | His eyebrows\nbad line', onUpdate() {} });
  assert.match(room.code, /^[A-Z]{4}$/);
  assert.equal(room.customTrivia.length, 1);

  const g = room.join({ name: 'Grandma', avatar: '🎅' }).playerId;
  const k = room.join({ name: '  Kid  ' }).playerId;
  const d = room.join({ name: 'Dad' }).playerId;
  const d2 = room.join({ name: 'dad' }).playerId;
  assert.equal(room.players.get(d2).name, 'dad 2', 'duplicate names get a number');
  room.remove(d2);
  assert.ok(room.join({ name: '   ' }).error, 'empty name rejected');
  assert.equal(room.players.get(k).name, 'Kid');

  const expected = { [g]: 0, [k]: 0, [d]: 0 };
  // Questions already asked on this iPad go to the back of the queue.
  room.seenTrivia = Q.slice(0, 100).map((q) => q.q);
  room.start();
  const fresh = room.triviaQueue.slice(1, Q.length - 100 + 1);
  assert.ok(fresh.every((q) => !room.seenTrivia.includes(q.q)), 'unseen questions come first');
  assert.deepEqual([...new Set(room.schedule)].sort(), [...E.ROUND_TYPES].sort());

  const erasSeen = [];
  for (let n = 1; n <= 10; n++) {
    assert.equal(room.phase, 'intro');
    assert.equal(room.playerView(g).round.question, undefined, 'question hidden during intro');
    await until(() => room.phase === 'active');
    const r = room.round;
    const view = room.playerView(g).round;
    assert.equal(view.number, n);
    assert.equal(view.correct, undefined, 'answer not leaked during the question');
    const mult = n === 10 ? 2 : 1;
    assert.equal(r.multiplier, mult);
    const dadOffline = n === 3; // Dad's phone locks in round 3: the round must not wait for him
    if (dadOffline) room.setConnected(d, false);

    if (r.type === 'reaction') {
      assert.ok(room.playerView(g).delay >= 2000);
      room.answer(g, { roundId: r.id, ms: 250 });
      room.answer(k, { roundId: r.id, falseStart: true });
      if (!dadOffline) { room.answer(d, { roundId: r.id, ms: 180 }); room.answer(d, { roundId: r.id, ms: 120 }); }
      expected[g] += (dadOffline ? 1000 : 800) * mult;
      expected[k] = Math.max(0, expected[k] - 200 * mult);
      if (!dadOffline) expected[d] += 1000 * mult;
    } else if (r.type === 'race') {
      assert.equal(room.hostView().lanes.length, 3);
      assert.ok(room.playerView(k).racer);
      room.steps(k, { roundId: r.id, n: 30 });
      room.steps(k, { roundId: r.id, n: 12 }); // late message: never goes backwards
      room.steps(g, { roundId: r.id, n: 20 });
      if (!dadOffline) room.steps(d, { roundId: r.id, n: 5 });
      assert.equal(room.playerView(k).steps, 30);
      room.answer(k, { roundId: r.id, ms: 6000 });
      room.next(); // time's up: Grandma and Dad are still running
      expected[k] += 1000 * mult; expected[g] += 800 * mult; if (!dadOffline) expected[d] += 650 * mult;
    } else {
      if (r.type === 'trivia') assert.equal(view.question, 'What did Uncle Mike burn in 2019?', 'family question first');
      if (r.type === 'timemachine') { assert.ok(view.era && view.era.label); erasSeen.push(view.era.label); }
      if (r.type === 'memory') assert.equal(r.q.memorizeMs, 7000);
      if (r.type === 'memory') assert.ok(room.playerView(g).msLeft > r.limitMs, 'memorize time comes first');
      if (['stroop', 'count', 'puzzle'].includes(r.type)) assert.ok(view.display, 'brain games send their picture');
      const right = r.q.correct;
      room.answer(g, { roundId: r.id, choice: right, ms: 1000 });
      room.answer(k, { roundId: r.id, choice: (right + 1) % 4, ms: 300 });
      if (!dadOffline) room.answer(d, { roundId: r.id, choice: right, ms: r.limitMs / 2 });
      expected[g] += (500 + Math.round(500 * (1 - 1000 / r.limitMs))) * mult;
      if (!dadOffline) expected[d] += 750 * mult;
    }
    await until(() => room.phase === 'results');
    if (dadOffline) room.join({ playerId: d });
    for (const id of [g, k, d]) assert.equal(room.players.get(id).score, expected[id], `${r.type} round ${n} score for ${room.players.get(id).name}`);
    console.log(`✓ round ${n} ${r.type.padEnd(8)}`, room.standings().map((p) => `${p.name} ${p.score}`).join(', '));

    if (n === 4) {
      // The iPad page reloads: save, restore, everyone rejoins with their id and keeps their score.
      const saved = JSON.parse(JSON.stringify(room.serialize()));
      room.destroy();
      room = Room.restore(saved, () => {});
      assert.equal(room.phase, 'results');
      for (const id of [g, k, d]) { assert.equal(room.players.get(id).connected, false); room.join({ playerId: id }); }
      assert.equal(room.playerView(d).me.score, expected[d]);
      console.log('✓ restore after reload keeps scores');
    }
    room.next();
  }
  assert.equal(room.phase, 'final');
  assert.equal(erasSeen.length, 2);
  assert.notEqual(erasSeen[0], erasSeen[1], 'Time Machine visits different generations');
  console.log('✓ Time Machine eras this game:', erasSeen.join(', '));
  const order = Object.entries(expected).sort((a, b) => b[1] - a[1]).map(([id]) => id);
  assert.deepEqual(room.standings().map((p) => p.id), order);
  console.log('✓ final', room.standings().map((p) => `${p.name} ${p.score}`).join(', '));
  room.destroy();

  // Restoring mid-question scores what came in instead of hanging.
  const r3 = new Room({ rounds: 10, onUpdate() {} });
  const p1 = r3.join({ name: 'A' }).playerId;
  r3.join({ name: 'B' });
  r3.start();
  await until(() => r3.phase === 'active');
  r3.answer(p1, { roundId: r3.round.id, ms: 300 });
  const r4 = Room.restore(JSON.parse(JSON.stringify(r3.serialize())), () => {});
  r3.destroy();
  assert.equal(r4.phase, 'results');
  console.log('✓ restore mid-round closes the round');
  r4.destroy();

  console.log('\nAll checks passed 🎄');
})().catch((e) => { console.error('✗', e); process.exit(1); });
