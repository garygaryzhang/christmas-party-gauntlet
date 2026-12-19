// End-to-end protocol test: starts the server, one host and three bot players, and plays a full 3-round game.
// Run with: npm test
'use strict';
const { spawn } = require('child_process');
const path = require('path');
const assert = require('assert');
const WebSocket = require('ws');

const PORT = 3000 + Math.floor(Math.random() * 2000) + 1000;
const URL = `ws://localhost:${PORT}/ws`;

function client() {
  const ws = new WebSocket(URL);
  const c = { ws, last: null, msgs: [], waiters: [] };
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    c.msgs.push(m);
    if (m.t === 'state') c.last = m;
    c.waiters = c.waiters.filter((w) => (w.pred(m) ? (w.resolve(m), false) : true));
  });
  c.send = (o) => ws.send(JSON.stringify(o));
  c.wait = (pred, ms = 15000) => new Promise((resolve, reject) => {
    const hit = c.msgs.find(pred);
    if (hit) { c.msgs = []; return resolve(hit); }
    const t = setTimeout(() => reject(new Error('timeout waiting for message')), ms);
    c.waiters.push({ pred, resolve: (m) => { clearTimeout(t); c.msgs = []; resolve(m); } });
  });
  c.ready = new Promise((r) => ws.on('open', r));
  return c;
}

(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r) => srv.stdout.on('data', (d) => String(d).includes('running') && r()));
  try {
    const host = client();
    await host.ready;
    host.send({ t: 'host:create', rounds: 3, triviaText: 'What did Uncle Mike burn in 2019? | The turkey | The pie | The tree | His eyebrows' });
    const ok = await host.wait((m) => m.t === 'host:ok');
    assert.match(ok.code, /^[A-Z]{4}$/);
    await host.wait((m) => m.t === 'state' && m.triviaCount === 1);

    const names = ['Grandma', 'Kid', 'Dad'];
    const players = [];
    for (const name of names) {
      const p = client();
      await p.ready;
      p.send({ t: 'player:join', code: ok.code.toLowerCase(), name, avatar: '🎅' });
      const j = await p.wait((m) => m.t === 'joined');
      p.id = j.playerId;
      players.push(p);
    }
    await host.wait((m) => m.t === 'state' && m.players.length === 3);

    // Bad room code is rejected.
    const lost = client();
    await lost.ready;
    lost.send({ t: 'player:join', code: 'ZZZZ', name: 'Lost' });
    assert.ok((await lost.wait((m) => m.t === 'error')).fatal);
    lost.ws.close();

    host.send({ t: 'host:start' });

    // Round 1: reaction. Grandma 250ms, Kid false-starts, Dad 180ms.
    let s = await players[0].wait((m) => m.t === 'state' && m.phase === 'active');
    assert.equal(s.round.type, 'reaction');
    assert.ok(s.delay >= 2000 && s.delay <= 5000, 'per-player delay');
    const rid = s.round.id;
    players[0].send({ t: 'player:answer', roundId: rid, ms: 250 });
    players[1].send({ t: 'player:answer', roundId: rid, falseStart: true });
    players[2].send({ t: 'player:answer', roundId: rid, ms: 180 });
    s = await host.wait((m) => m.t === 'state' && m.phase === 'results');
    const byName = Object.fromEntries(s.round.results.map((r) => [r.name, r]));
    assert.equal(byName.Dad.points, 1000);
    assert.equal(byName.Grandma.points, 800);
    assert.equal(byName.Kid.points, -200);
    assert.equal(s.players.find((p) => p.name === 'Kid').score, 0, 'score floors at 0');
    console.log('✓ reaction round scored', s.round.results.map((r) => `${r.name}:${r.points}`).join(' '));

    // Round 2: math. Everyone answers; only correct ones score.
    host.send({ t: 'host:next' });
    s = await players[0].wait((m) => m.t === 'state' && m.phase === 'active' && m.round.number === 2);
    assert.equal(s.round.type, 'math');
    const { question, options } = s.round;
    const expr = question.replace('= ?', '').replace('×', '*').replace('÷', '/').replace('−', '-');
    const answer = String(Function(`return (${expr})`)());
    const correct = options.indexOf(answer);
    assert.ok(correct >= 0, `correct answer present for ${question}`);
    players[0].send({ t: 'player:answer', roundId: s.round.id, choice: correct, ms: 2000 });
    players[1].send({ t: 'player:answer', roundId: s.round.id, choice: (correct + 1) % 4, ms: 900 });
    players[2].send({ t: 'player:answer', roundId: s.round.id, choice: correct, ms: 5000 });
    s = await host.wait((m) => m.t === 'state' && m.phase === 'results' && m.round.number === 2);
    assert.equal(s.round.correct, correct);
    const m2 = Object.fromEntries(s.round.results.map((r) => [r.name, r]));
    assert.equal(m2.Grandma.points, 900);
    assert.equal(m2.Dad.points, 750);
    assert.equal(m2.Kid.points, 0);
    console.log('✓ math round scored', question, '→', answer);

    // Round 3 (last): trivia, uses the family question first, double points. Dad disconnects mid-round.
    host.send({ t: 'host:next' });
    s = await players[0].wait((m) => m.t === 'state' && m.phase === 'active' && m.round.number === 3);
    assert.equal(s.round.type, 'trivia');
    assert.equal(s.round.question, 'What did Uncle Mike burn in 2019?');
    assert.equal(s.round.multiplier, 2);
    assert.equal(s.round.correct, undefined, 'answer not leaked during question');
    const tidx = s.round.options.indexOf('The turkey');
    players[2].ws.close();
    players[0].send({ t: 'player:answer', roundId: s.round.id, choice: tidx, ms: 0 });
    players[1].send({ t: 'player:answer', roundId: s.round.id, choice: tidx, ms: 15000 });
    s = await host.wait((m) => m.t === 'state' && m.phase === 'results' && m.round.number === 3); // ends without waiting for Dad
    const m3 = Object.fromEntries(s.round.results.map((r) => [r.name, r]));
    assert.equal(m3.Grandma.points, 2000);
    assert.equal(m3.Kid.points, 1000);
    console.log('✓ trivia round: family question first, double points, disconnected player not waited on');

    // Dad reconnects with his id and keeps his score.
    const dad = client();
    await dad.ready;
    dad.send({ t: 'player:join', code: ok.code, playerId: players[2].id });
    const dj = await dad.wait((m) => m.t === 'state');
    assert.equal(dj.me.name, 'Dad');
    assert.equal(dj.me.score, 1750);
    console.log('✓ reconnect keeps identity and score');

    host.send({ t: 'host:next' });
    s = await host.wait((m) => m.t === 'state' && m.phase === 'final');
    assert.deepEqual(s.players.map((p) => p.name), ['Grandma', 'Dad', 'Kid']);
    console.log('✓ final standings', s.players.map((p) => `${p.name} ${p.score}`).join(', '));

    console.log('\nAll checks passed 🎄');
    process.exitCode = 0;
  } catch (err) {
    console.error('✗', err);
    process.exitCode = 1;
  } finally {
    srv.kill();
    setTimeout(() => process.exit(), 100);
  }
})();
