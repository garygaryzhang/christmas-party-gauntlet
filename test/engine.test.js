// Plays full games against the engine with fake players. Run with: npm test
'use strict';
const assert = require('assert');
const { Room, CONFIG } = require('../public/engine.js');

CONFIG.introMs = 20; // speed things up
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 3000) {
  const t = Date.now();
  while (!fn()) { if (Date.now() - t > ms) throw new Error('timed out'); await sleep(5); }
}

(async () => {
  let updates = 0;
  const room = new Room({ rounds: 4, triviaText: 'What did Uncle Mike burn in 2019? | The turkey | The pie | The tree | His eyebrows\nbad line', onUpdate: () => updates++ });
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

  room.start();
  assert.equal(room.phase, 'intro');
  assert.equal(room.playerView(g).round.question, undefined, 'question hidden during intro');
  await until(() => room.phase === 'active');

  // Round 1: reaction.
  const v = room.playerView(g);
  assert.equal(v.round.type, 'reaction');
  assert.ok(v.delay >= 2000 && v.delay <= 5000);
  const rid = v.round.id;
  room.answer(g, { roundId: rid, ms: 250 });
  room.answer(k, { roundId: rid, falseStart: true });
  room.answer(d, { roundId: rid, ms: 180 });
  room.answer(d, { roundId: rid, ms: 100 }); // second answer ignored
  await until(() => room.phase === 'results');
  let res = Object.fromEntries(room.round.results.map((r) => [r.name, r.points]));
  assert.deepEqual(res, { Dad: 1000, Grandma: 800, Kid: -200 });
  assert.equal(room.players.get(k).score, 0, 'score floors at 0');
  console.log('✓ reaction round', res);

  // Round 2: math.
  room.next();
  await until(() => room.phase === 'active');
  const m = room.playerView(g).round;
  assert.equal(m.type, 'math');
  assert.equal(m.correct, undefined, 'answer not leaked during question');
  const expr = m.question.replace('= ?', '').replace('×', '*').replace('÷', '/').replace('−', '-');
  const correct = m.options.indexOf(String(Function(`return (${expr})`)()));
  assert.ok(correct >= 0);
  room.answer(g, { roundId: m.id, choice: correct, ms: 2000 });
  room.answer(k, { roundId: m.id, choice: (correct + 1) % 4, ms: 900 });
  room.answer(d, { roundId: m.id, choice: correct, ms: 5000 });
  await until(() => room.phase === 'results');
  res = Object.fromEntries(room.round.results.map((r) => [r.name, r.points]));
  assert.deepEqual(res, { Grandma: 900, Dad: 750, Kid: 0 });
  console.log('✓ math round', m.question, res);

  // Round 3: family trivia first; Dad drops and isn't waited for.
  room.next();
  await until(() => room.phase === 'active');
  const t = room.playerView(g).round;
  assert.equal(t.question, 'What did Uncle Mike burn in 2019?');
  assert.equal(t.multiplier, 1);
  room.setConnected(d, false);
  const ti = t.options.indexOf('The turkey');
  room.answer(g, { roundId: t.id, choice: ti, ms: 0 });
  room.answer(k, { roundId: t.id, choice: ti, ms: 15000 });
  await until(() => room.phase === 'results');
  res = Object.fromEntries(room.round.results.map((r) => [r.name, r.points]));
  assert.deepEqual(res, { Grandma: 1000, Kid: 500, Dad: 0 });
  console.log('✓ trivia round: family question first, offline player skipped');

  // Host page reload: save, restore, players rejoin with their id.
  const saved = JSON.parse(JSON.stringify(room.serialize()));
  room.destroy();
  const room2 = Room.restore(saved, () => {});
  assert.equal(room2.phase, 'results');
  assert.equal(room2.players.get(d).connected, false);
  assert.equal(room2.join({ playerId: d }).playerId, d);
  assert.equal(room2.playerView(d).me.score, 1750);
  console.log('✓ restore after reload keeps scores');

  // Round 4 (last): memory tiles, double points. Kid hasn't reconnected, so isn't waited for.
  room2.join({ playerId: g });
  room2.next();
  await until(() => room2.phase === 'active');
  const mv = room2.playerView(g);
  const mr = mv.round;
  assert.equal(mr.type, 'memory');
  assert.equal(mr.multiplier, 2);
  assert.equal(mr.pattern.length, 4);
  assert.equal(mr.options.length, 4);
  assert.equal(mr.correct, undefined, 'answer not leaked');
  assert.ok(mv.msLeft > mr.limitMs, 'memorize time comes first');
  const mi = mr.options.findIndex((o) => o.join() === mr.pattern.join());
  room2.answer(g, { roundId: mr.id, choice: mi, ms: 1000 });
  room2.answer(d, { roundId: mr.id, choice: (mi + 1) % 4, ms: 500 });
  await until(() => room2.phase === 'results');
  res = Object.fromEntries(room2.round.results.map((r) => [r.name, r.points]));
  assert.deepEqual(res, { Grandma: 1900, Dad: 0, Kid: 0 });
  console.log('✓ memory round', mr.pattern.join(' '), res);

  room2.next();
  assert.equal(room2.phase, 'final');
  assert.deepEqual(room2.standings().map((p) => `${p.name} ${p.score}`), ['Grandma 4600', 'Dad 1750', 'Kid 500']);
  console.log('✓ final', room2.standings().map((p) => `${p.name} ${p.score}`).join(', '));

  // Restoring mid-question scores what came in instead of hanging.
  const r3 = new Room({ rounds: 4, onUpdate() {} });
  const p1 = r3.join({ name: 'A' }).playerId;
  r3.join({ name: 'B' });
  r3.start();
  await until(() => r3.phase === 'active');
  r3.answer(p1, { roundId: r3.round.id, ms: 300 });
  const r4 = Room.restore(JSON.parse(JSON.stringify(r3.serialize())), () => {});
  r3.destroy();
  assert.equal(r4.phase, 'results');
  console.log('✓ restore mid-round closes the round');
  r4.destroy(); room2.destroy();

  assert.ok(updates > 10);
  console.log('\nAll checks passed 🎄');
})().catch((e) => { console.error('✗', e); process.exit(1); });
