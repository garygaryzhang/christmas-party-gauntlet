// Host / TV screen: lobby with QR code, round splash screens, live question, results and podium.
(() => {
  const { esc, fmt, MARKERS, TYPES } = XG;
  const app = document.getElementById('app');
  const actions = document.getElementById('actions');

  let sess = null;
  try { sess = JSON.parse(sessionStorage.getItem('xg.host')); } catch {}
  let state = null;
  let key = null;
  let primary = null; // what Space / Enter does

  const conn = XG.connect({
    onOpen() {
      if (sess) conn.send({ t: 'host:resume', code: sess.code, token: sess.token });
      else createRoom();
    },
    onMessage(m) {
      if (m.t === 'host:ok') {
        sess = { code: m.code, token: m.token };
        sessionStorage.setItem('xg.host', JSON.stringify(sess));
      } else if (m.t === 'error' && m.fatal) {
        sess = null;
        sessionStorage.removeItem('xg.host');
        createRoom();
      } else if (m.t === 'state') {
        const prevPhase = state && state.phase;
        state = m;
        render(prevPhase);
      }
    },
  });

  function createRoom() {
    conn.send({ t: 'host:create', rounds: Number(localStorage.getItem('xg.rounds')) || 9, triviaText: localStorage.getItem('xg.trivia') || '' });
  }

  /* ------------------------------------------------------------- sound --- */

  let soundOn = localStorage.getItem('xg.sound') !== 'off';
  let actx = null;
  const soundBtn = document.getElementById('sound');
  const syncSoundBtn = () => { soundBtn.textContent = soundOn ? '🔊' : '🔇'; };
  syncSoundBtn();
  soundBtn.onclick = () => { soundOn = !soundOn; localStorage.setItem('xg.sound', soundOn ? 'on' : 'off'); syncSoundBtn(); };
  function tone(freq, dur = 0.15, type = 'sine', vol = 0.18, delay = 0) {
    if (!soundOn) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      const t = actx.currentTime + delay;
      const o = actx.createOscillator();
      const g = actx.createGain();
      o.type = type; o.frequency.value = freq;
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(actx.destination);
      o.start(t); o.stop(t + dur + 0.02);
    } catch {}
  }
  const chime = () => [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.35, 'triangle', 0.14, i * 0.09));
  const fanfare = () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.4, 'triangle', 0.16, i * 0.14));
  document.addEventListener('pointerdown', () => { if (actx && actx.state === 'suspended') actx.resume(); });

  XG.onSecond((sec) => {
    if (!state) return;
    if (state.phase === 'intro' && sec > 0 && sec <= 3) tone(523, 0.12, 'square', 0.08);
    if (state.phase === 'active' && state.round && state.round.type !== 'reaction' && sec > 0 && sec <= 3) tone(880, 0.07, 'square', 0.05);
  });

  /* ----------------------------------------------------------- toolbar --- */

  document.getElementById('fullscreen').onclick = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.();
  };
  const endBtn = document.getElementById('endGame');
  endBtn.onclick = () => { if (confirm('End the game now and show the final podium?')) conn.send({ t: 'host:finish' }); };

  document.addEventListener('keydown', (e) => {
    if (e.target.matches('textarea, input, select')) return;
    if ((e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') && primary) { e.preventDefault(); primary(); }
  });

  function setActions(html, onPrimary) {
    actions.innerHTML = html;
    primary = onPrimary || null;
    const b = actions.querySelector('[data-primary]');
    if (b && onPrimary) b.onclick = onPrimary;
  }

  /* ------------------------------------------------------------ render --- */

  function screenKey(s) {
    const rid = s.round ? s.round.id : '';
    return `${s.phase}:${rid}`;
  }

  function render(prevPhase) {
    const s = state;
    endBtn.classList.toggle('hidden', s.phase === 'lobby' || s.phase === 'final');
    const k = screenKey(s);
    if (k !== key) {
      key = k;
      document.getElementById('confetti').innerHTML = '';
      if (s.phase === 'lobby') drawLobby(s);
      else if (s.phase === 'intro') drawIntro(s);
      else if (s.phase === 'active') drawActive(s);
      else if (s.phase === 'results') { drawResults(s); chime(); }
      else if (s.phase === 'final') { drawFinal(s); fanfare(); confetti(); }
      if (s.phase === 'active' && prevPhase === 'intro') tone(1046, 0.25, 'triangle', 0.15);
    } else {
      if (s.phase === 'lobby') updateLobby(s);
      else if (s.phase === 'active') updateActive(s);
      else if (s.phase === 'final') drawFinal(s);
    }
  }

  const chip = (p, extra = '') => `<span class="chip ${p.connected ? '' : 'off'} ${extra}" data-id="${esc(p.id)}"><span class="av">${esc(p.avatar)}</span>${esc(p.name)}</span>`;

  /* ------------------------------------------------------------- lobby --- */

  function drawLobby(s) {
    const joinUrl = `${location.origin}/?room=${s.code}`;
    const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    app.innerHTML = `
      <div class="lobby">
        <section class="card join-card">
          <div class="muted">Scan to join, or go to</div>
          <div class="url">${esc(location.host)}</div>
          <img src="/qr?data=${encodeURIComponent(joinUrl)}" alt="QR code to join">
          <div class="muted">and enter the room code</div>
          <div class="code">${esc(s.code)}</div>
          ${isLocal ? `<div class="warn">⚠️ You opened this page as <b>${esc(location.host)}</b>, which phones can't reach. Open it with your computer's Wi-Fi address instead (the server prints it when it starts), or use your deployed link.</div>` : ''}
        </section>
        <section>
          <h2 id="pcount"></h2>
          <div class="chips" id="plist"></div>
          <div class="settings card">
            <label><div class="muted small" style="margin-bottom:6px">Rounds</div>
              <select id="rounds">${s.roundChoices.map((n) => `<option value="${n}" ${n === s.settings.rounds ? 'selected' : ''}>${n} rounds</option>`).join('')}</select>
            </label>
            <details id="tdet">
              <summary>✍️ Family trivia questions (<span id="tcount">0</span>)</summary>
              <textarea id="trivia" spellcheck="false" placeholder="What did Uncle Mike burn in 2019? | The turkey | The pie | His eyebrows | The tree&#10;Who fell asleep first last Christmas? | Grandpa | Dad | The dog | Mom"></textarea>
              <div class="help">One question per line: <code>Question | Right answer | Wrong | Wrong | Wrong</code>. Your questions are used first in the trivia rounds, then built-in ones fill in. They're saved on this device.</div>
            </details>
          </div>
        </section>
      </div>`;
    const ta = document.getElementById('trivia');
    ta.value = localStorage.getItem('xg.trivia') || '';
    if (ta.value.trim()) document.getElementById('tdet').open = false;
    let deb = null;
    ta.addEventListener('input', () => {
      localStorage.setItem('xg.trivia', ta.value);
      clearTimeout(deb);
      deb = setTimeout(() => conn.send({ t: 'host:trivia', text: ta.value }), 400);
    });
    document.getElementById('rounds').addEventListener('change', (e) => {
      localStorage.setItem('xg.rounds', e.target.value);
      conn.send({ t: 'host:settings', rounds: Number(e.target.value) });
    });
    document.getElementById('plist').addEventListener('click', (e) => {
      const c = e.target.closest('.chip');
      if (!c) return;
      const p = state.players.find((x) => x.id === c.dataset.id);
      if (p && confirm(`Remove ${p.name} from the game?`)) conn.send({ t: 'host:kick', playerId: p.id });
    });
    updateLobby(s);
  }

  function updateLobby(s) {
    const n = s.players.length;
    document.getElementById('pcount').textContent = n ? `${n} player${n === 1 ? '' : 's'} ready 🎉` : 'Waiting for players…';
    document.getElementById('plist').innerHTML = n
      ? s.players.slice().reverse().map((p) => chip(p, 'kickable')).join('')
      : '<div class="empty">Grab your phones! 📱 Scan the code or type the link.</div>';
    document.getElementById('tcount').textContent = s.triviaCount;
    const sel = document.getElementById('rounds');
    if (sel && Number(sel.value) !== s.settings.rounds) sel.value = s.settings.rounds;
    setActions(`<button class="btn go" data-primary ${n ? '' : 'disabled'}>Start the Gauntlet ▶</button>`, n ? () => { tone(660, 0.1); conn.send({ t: 'host:start' }); } : null);
  }

  /* ------------------------------------------------------------- intro --- */

  function drawIntro(s) {
    const r = s.round;
    const T = TYPES[r.type];
    app.innerHTML = `
      <div class="center host-intro">
        <div class="round-no">Round ${r.number} of ${r.total}</div>
        ${r.multiplier > 1 ? '<div class="double" style="font-size:1.4rem">🔥 FINAL ROUND, DOUBLE POINTS 🔥</div>' : ''}
        <div class="type-icon">${T.icon}</div>
        <h1>${T.title}</h1>
        <p class="muted">${T.rules}</p>
        <div class="cd-big js-cd"></div>
      </div>`;
    XG.setDeadline(s.msLeft);
    setActions('');
  }

  /* ------------------------------------------------------------ active --- */

  function drawActive(s) {
    const r = s.round;
    if (r.type === 'reaction') {
      app.innerHTML = `
        <div class="react-host">
          <div class="round-no">Round ${r.number} of ${r.total}${r.multiplier > 1 ? ' · 🔥 Double points' : ''}</div>
          <div class="light"></div>
          <div class="big">Eyes on your phone! 👀</div>
          <p style="font-size:1.5rem" class="muted">Wait for <b style="color:#5ef0a1">GREEN</b>… then TAP!</p>
          <div class="status-line" style="justify-content:center;margin:20px 0 10px"><span id="acount"></span></div>
          <div class="chips" id="alist" style="justify-content:center"></div>
        </div>`;
    } else {
      const isMath = r.type === 'math';
      app.innerHTML = `
        <div class="host-q">
          <div class="status-line">
            <span>${TYPES[r.type].icon} Round ${r.number}/${r.total}${r.multiplier > 1 ? ' · 🔥 Double points' : ''} ${r.custom ? '<span class="custom-tag">FAMILY QUESTION</span>' : ''}</span>
            <span class="js-cd"></span>
          </div>
          <div class="bar"><i class="js-bar"></i></div>
          <div class="q-text ${isMath ? 'math' : ''}" style="text-align:center;font-weight:900">${esc(r.question)}</div>
          <div class="opts">${r.options.map((o, i) => `<div class="opt o${i}"><span class="mk">${MARKERS[i]}</span><span>${esc(o)}</span></div>`).join('')}</div>
          <div class="status-line"><span id="acount"></span></div>
          <div class="chips" id="alist"></div>
        </div>`;
      XG.setDeadline(s.msLeft, r.limitMs);
    }
    setActions('<button class="btn" data-primary>End round ⏭</button>', () => conn.send({ t: 'host:next' }));
    updateActive(s);
  }

  function updateActive(s) {
    const done = new Set(s.answered);
    const el = document.getElementById('alist');
    if (!el) return;
    el.innerHTML = s.players.map((p) => chip(p, done.has(p.id) ? 'done' : '')).join('');
    const active = s.players.filter((p) => p.connected).length;
    document.getElementById('acount').textContent = `${done.size} / ${active} ${s.round.type === 'reaction' ? 'tapped' : 'answered'}`;
  }

  /* ----------------------------------------------------------- results --- */

  function leaderboard(players, withDelta) {
    return `<ol class="lb">${players.slice(0, 12).map((p, i) => {
      let move = '';
      if (withDelta && p.prevRank != null && p.prevRank !== p.rank) {
        move = p.prevRank > p.rank ? `<span class="move up">▲${p.prevRank - p.rank}</span>` : `<span class="move down">▼${p.rank - p.prevRank}</span>`;
      }
      const d = p.lastPoints;
      const delta = withDelta && d != null ? `<span class="delta ${d > 0 ? 'pos-d' : d < 0 ? 'neg-d' : 'zero-d'}">${d > 0 ? '+' : ''}${fmt(d)}</span>` : '<span></span>';
      return `<li class="row ${p.rank === 1 ? 'first' : ''}" style="animation-delay:${i * 60}ms">
        <span class="pos">${p.rank <= 3 ? ['🥇', '🥈', '🥉'][p.rank - 1] : '#' + p.rank}</span>
        <span class="av">${esc(p.avatar)}</span>
        <span class="nm">${esc(p.name)}${move}</span>
        <span class="val">${fmt(p.score)}</span>
        ${delta}
      </li>`;
    }).join('')}</ol>`;
  }

  function drawResults(s) {
    const r = s.round;
    let left = '';
    if (r.type === 'reaction') {
      const rows = r.results.map((x, i) => {
        const val = x.falseStart ? '💥 false start' : x.missed ? '😴 no tap' : `${x.ms} ms`;
        const pos = x.falseStart || x.missed ? '' : i < 3 ? ['🥇', '🥈', '🥉'][i] : `#${i + 1}`;
        return `<li class="row" style="animation-delay:${i * 80}ms">
          <span class="pos">${pos}</span><span class="av">${esc(x.avatar)}</span><span class="nm">${esc(x.name)}</span>
          <span class="val">${val}</span>
          <span class="delta ${x.points > 0 ? 'pos-d' : x.points < 0 ? 'neg-d' : 'zero-d'}">${x.points > 0 ? '+' : ''}${fmt(x.points)}</span>
        </li>`;
      }).join('');
      left = `<h2>⚡ Reaction times</h2><ol class="rlist">${rows}</ol>`;
    } else {
      const winners = r.results.filter((x) => x.correct);
      const fastest = winners[0];
      left = `
        <h2>${TYPES[r.type].icon} ${esc(r.question)}</h2>
        <div class="opts" style="margin-top:12px">${r.options.map((o, i) => `
          <div class="opt reveal o${i} ${i === r.correct ? 'right' : 'wrong'}">
            <span class="count">${r.counts[i]}</span><span class="mk">${i === r.correct ? '✅' : MARKERS[i]}</span><span>${esc(o)}</span>
          </div>`).join('')}</div>
        <p class="answer-line">${fastest
          ? `⚡ Fastest: <b>${esc(fastest.avatar)} ${esc(fastest.name)}</b> in ${(fastest.ms / 1000).toFixed(1)}s`
          : '🙈 Nobody got that one!'}</p>
        <p class="muted" style="font-size:1.2rem">${winners.length} of ${r.results.length} got it right</p>`;
    }
    const last = r.number >= r.total;
    app.innerHTML = `
      <div class="results">
        <section class="card">${left}</section>
        <section><h2>🏆 Leaderboard <span class="muted small">after round ${r.number} of ${r.total}</span></h2>${leaderboard(s.players, true)}</section>
      </div>`;
    setActions(`<button class="btn ${last ? 'primary' : 'go'}" data-primary>${last ? 'Final results 🏆' : 'Next round ▶'}</button>`, () => conn.send({ t: 'host:next' }));
  }

  /* ------------------------------------------------------------- final --- */

  function drawFinal(s) {
    const top = s.players.slice(0, 3);
    const order = [1, 0, 2].filter((i) => top[i]);
    app.innerHTML = `
      <div class="center"><h1 style="font-size:3rem">🏆 The Gauntlet Champions 🏆</h1></div>
      <div class="podium">${order.map((i) => {
        const p = top[i];
        return `<div class="pod p${i + 1}"><div class="av">${esc(p.avatar)}</div><div class="nm">${esc(p.name)}</div><div class="sc">${fmt(p.score)} pts</div><div class="stand">${i + 1}</div></div>`;
      }).join('')}</div>
      ${s.players.length > 3 ? `<div class="final-rest">${leaderboard(s.players.slice(3), false)}</div>` : ''}
      <p class="center muted" style="margin-top:20px;font-size:1.2rem">Merry Christmas! 🎅🎄</p>`;
    setActions(`
      <button class="btn" id="toLobby">Back to lobby</button>
      <button class="btn go" data-primary>Play again 🔁</button>`, () => conn.send({ t: 'host:start' }));
    document.getElementById('toLobby').onclick = () => conn.send({ t: 'host:lobby' });
  }

  function confetti() {
    const box = document.getElementById('confetti');
    const colors = ['#e5383b', '#22b06b', '#f4c430', '#3a86ff', '#ffffff'];
    box.innerHTML = Array.from({ length: 120 }, () => {
      const left = Math.random() * 100;
      const dur = 3 + Math.random() * 4;
      const delay = Math.random() * 2.5;
      return `<i style="left:${left}%;background:${colors[Math.floor(Math.random() * colors.length)]};animation-duration:${dur}s;animation-delay:${delay}s"></i>`;
    }).join('');
  }
})();
