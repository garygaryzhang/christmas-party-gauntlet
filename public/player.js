// Player phone. Each screen is drawn once per "screen key", so live updates
// (other people answering) never interrupt a reaction test or a tap in progress.
(() => {
  const { esc, fmt, MARKERS, TYPES } = XG;
  const app = document.getElementById('app');
  const AVATARS = window.XG_AVATARS;
  const M = window.XG_MOTION;

  const load = (k) => { try { return JSON.parse(localStorage.getItem('xg.' + k)); } catch { return null; } };
  const save = (k, v) => (v == null ? localStorage.removeItem('xg.' + k) : localStorage.setItem('xg.' + k, JSON.stringify(v)));

  const urlRoom = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  let session = load('session'); // { code, playerId }
  if (session && urlRoom && session.code !== urlRoom) session = null; // scanned a different room's QR

  let state = null;
  let key = null;
  let joinError = '';
  let cleanup = null;
  const localAnswers = {}; // roundId -> { choice } | reaction outcome

  let lastAnswer = null;
  const sendAnswer = (msg) => { lastAnswer = msg; conn.send(msg); };
  let joining = null; // { code } while the first connection to a room is being made

  const conn = XG.playerLink({
    onOpen() {
      // Always send name + character too, so a host that restarted can re-add us.
      conn.send({ t: 'join', playerId: session ? session.playerId : null, name: load('name'), avatar: load('avatar') });
      if (session && lastAnswer) conn.send(lastAnswer); // in case it was lost while we were offline (duplicates are ignored)
    },
    onMessage(m) {
      if (m.t === 'joined') {
        session = { code: m.code, playerId: m.playerId };
        save('session', session);
        joining = null;
        keepAwake();
      } else if (m.t === 'state') {
        if (!session) return;
        state = m;
        render();
      } else if (m.t === 'race') { // your place right now, a couple of times a second
        const el = document.getElementById('racePlace');
        if (el && el.dataset.rid === m.roundId) el.textContent = ['🥇 1st', '🥈 2nd', '🥉 3rd'][m.place - 1] || `#${Number(m.place)}`;
      } else if (m.t === 'error') {
        joinError = m.message;
        if (m.fatal || !session) { conn.disconnect(); dropSession(); }
        render();
      } else if (m.t === 'kicked') {
        conn.disconnect();
        dropSession();
        joinError = 'You were removed from the room.';
        render();
      }
    },
    onLost(message) {
      dropSession();
      joinError = message;
      render();
    },
  });

  function dropSession() {
    session = null; save('session', null); state = null; joining = null;
  }

  if (session) conn.connect(session.code);

  // Keep the screen on during the game where the browser allows it (iOS 16.4+).
  let wakeLock = null;
  async function keepAwake() {
    try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch {}
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && session) keepAwake(); });

  /* ------------------------------------------------------------ render --- */

  function screenKey(s) {
    const rid = s.round ? s.round.id : '';
    switch (s.phase) {
      case 'lobby': return `lobby:${s.me ? s.me.name + s.me.avatar : ''}`;
      case 'intro': return `intro:${rid}`;
      case 'active':
        if (s.round.type === 'reaction') return `react:${rid}`;
        if (s.djSong) return `dj:${rid}`;
        if (s.round.type === 'race') return `race:${rid}`;
        if (XG.MOTION.includes(s.round.type)) return `move:${rid}`;
        return `q:${rid}:${s.answered || localAnswers[rid] ? 'y' : 'n'}`;
      case 'results': return `res:${rid}`;
      case 'final': return `final:${s.me ? s.me.rank : ''}`;
      default: return s.phase;
    }
  }

  function render() {
    if (!session) {
      if (key !== 'join') { key = 'join'; runCleanup(); drawJoin(); }
      const err = document.getElementById('err');
      if (err) err.textContent = joinError;
      const btn = document.getElementById('joinBtn');
      if (btn) { btn.disabled = !!joining; btn.textContent = joining ? 'Connecting…' : 'Join game'; }
      return;
    }
    if (!state) {
      if (key !== 'wait') { key = 'wait'; runCleanup(); app.innerHTML = '<div class="screen center"><div class="spinner"></div><p class="muted">Joining…</p></div>'; }
      return;
    }
    const k = screenKey(state);
    if (k === key) return;
    key = k;
    runCleanup();
    const s = state;
    if (s.phase === 'lobby') drawLobby(s);
    else if (s.phase === 'intro') drawIntro(s);
    else if (s.phase === 'active' && s.djSong) drawDj(s);
    else if (s.phase === 'active') s.round.type === 'reaction' ? drawReaction(s) : s.round.type === 'race' ? drawRace(s) : XG.MOTION.includes(s.round.type) ? drawMotion(s) : drawQuestion(s);
    else if (s.phase === 'results') drawResults(s);
    else if (s.phase === 'final') drawFinal(s);
  }

  function runCleanup() { if (cleanup) { cleanup(); cleanup = null; } }

  /* -------------------------------------------------------------- join --- */

  function drawJoin() {
    const saved = AVATARS.info(load('avatar')); // null if they never picked, or picked one that's gone (the sock!)
    let base = saved ? saved.base : AVATARS.DEFAULTS[Math.floor(Math.random() * AVATARS.DEFAULTS.length)];
    let tone = saved ? saved.tone : '';
    let tab = saved ? saved.group : 'people';
    const avatar = () => AVATARS.withTone(base, tone);
    app.innerHTML = `
      <div class="screen join">
        <h1 class="title">🎄 Christmas Party <span>Olympics</span></h1>
        <form id="jf" autocomplete="off">
          <div class="join-row">
          <label>Room code
            <input id="code" maxlength="4" autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="ABCD" value="${esc(urlRoom)}">
          </label>
          <label>Your name
            <input id="name" maxlength="14" autocorrect="off" spellcheck="false" placeholder="e.g. Grandma" value="${esc(load('name') || '')}">
          </label>
          </div>
          <div class="label">Pick your character</div>
          <div class="av-pick" id="avPick"></div>
          <div class="join-bar">
            <p id="err" class="err">${esc(joinError)}</p>
            <button class="btn primary big" type="submit" id="joinBtn">Join game</button>
          </div>
        </form>
        <a class="host-link" href="host.html">🖥️ Hosting? Open the big screen on a TV or laptop</a>
      </div>`;
    const codeEl = document.getElementById('code');
    const nameEl = document.getElementById('name');
    codeEl.addEventListener('input', () => { codeEl.value = codeEl.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4); });
    const pickEl = document.getElementById('avPick');
    const drawPicker = () => {
      const group = AVATARS.GROUPS.find((g) => g.id === tab);
      pickEl.innerHTML = `
        <div class="av-top">
          <div class="av-now">${avatar()}</div>
          <div class="av-tabs">${AVATARS.GROUPS.map((g) => `<button type="button" data-tab="${g.id}" class="${g.id === tab ? 'on' : ''}">${g.label}</button>`).join('')}</div>
        </div>
        ${group.list.some(AVATARS.canTone) ? `<div class="av-tones">${AVATARS.TONES.map((t, i) => `<button type="button" data-tone="${i}" aria-label="Skin tone ${i + 1}" class="${t === tone ? 'on' : ''}">${AVATARS.withTone('✋', t)}</button>`).join('')}</div>` : ''}
        <div class="avatars">${group.list.map((a) => `<button type="button" data-a="${a}" class="${a === base ? 'on' : ''}">${AVATARS.withTone(a, tone)}</button>`).join('')}</div>`;
    };
    drawPicker();
    pickEl.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.tab) tab = b.dataset.tab;
      else if (b.dataset.tone) tone = AVATARS.TONES[Number(b.dataset.tone)];
      else base = b.dataset.a;
      drawPicker();
    });
    document.getElementById('jf').addEventListener('submit', (e) => {
      e.preventDefault();
      const code = codeEl.value.trim();
      const name = nameEl.value.trim();
      const err = document.getElementById('err');
      if (code.length !== 4) { err.textContent = 'The room code has 4 letters.'; codeEl.focus(); return; }
      if (!name) { err.textContent = 'Please enter your name.'; nameEl.focus(); return; }
      askMotion(); // must come straight from this tap, or the iPhone won't ask
      save('name', name); save('avatar', avatar());
      joinError = '';
      joining = { code };
      nameEl.blur(); codeEl.blur();
      conn.connect(code);
      render();
    });
    if (!urlRoom) codeEl.focus();
  }

  /* ------------------------------------------------------------- lobby --- */

  function drawLobby(s) {
    app.innerHTML = `
      <div class="screen center">
        <div class="avatar-big">${esc(s.me?.avatar)}</div>
        <h1>${esc(s.me?.name)}</h1>
        <p class="muted">You're in room <b>${esc(s.code)}</b></p>
        <div class="card" style="margin-top:14px">
          <p><b>Look at the big screen!</b></p>
          <p class="muted">The game starts when the host is ready.</p>
        </div>
        <div id="motionBox"></div>
        <p class="muted small" style="margin-top:18px">Keep this page open with your screen on.</p>
        <button class="link" id="leave">Leave room</button>
      </div>`;
    drawMotionBox();
    document.getElementById('leave').onclick = () => {
      if (!confirm('Leave this game?')) return;
      conn.send({ t: 'leave' });
      setTimeout(() => conn.disconnect(), 300);
      dropSession();
      render();
    };
  }

  /* ------------------------------------------------------------- intro --- */

  // Name That Tune, on the DJ's phone only: what to play, and a button to say it's playing.
  function drawDj(s) {
    const r = s.round;
    const { t, by, y } = s.djSong;
    const q = encodeURIComponent(`${t} ${by}`.replace(/[’!,]/g, ''));
    const playing = s.phase === 'active';
    app.innerHTML = `
      <div class="screen center dj">
        <div class="round-no">🎧 You're the DJ! 🤫 It's a secret</div>
        <h1>${esc(t)}</h1>
        <p class="era-who">${esc(by)} · ${y}</p>
        ${playing ? '<p class="muted">Let it play! Stop the music when the iPad shows the answer.</p><p class="muted">You get the average of everyone’s points.</p>' : `
        <p><b>1.</b> Open it, turn it up and press play</p>
        <div class="dj-links">
          <a class="btn" target="_blank" rel="noopener" href="https://open.spotify.com/search/${q}">Spotify</a>
          <a class="btn" target="_blank" rel="noopener" href="https://music.apple.com/us/search?term=${q}">Apple Music</a>
          <a class="btn" target="_blank" rel="noopener" href="https://music.youtube.com/search?q=${q}">YouTube Music</a>
        </div>
        <p><b>2.</b> Come back here and tap</p>
        <button class="btn primary big" id="djGo">🎵 It's playing!</button>`}
      </div>`;
    const go = document.getElementById('djGo');
    if (go) go.onclick = () => { go.disabled = true; setTimeout(() => { go.disabled = false; }, 2000); conn.send({ t: 'djReady', roundId: r.id }); };
  }

  function drawIntro(s) {
    if (s.djSong) return drawDj(s);
    const r = s.round;
    const T = TYPES[r.type];
    app.innerHTML = `
      <div class="screen center">
        <div class="round-no">${XG.roundLabel(r)}</div>
        ${r.multiplier > 1 ? '<div class="double">🔥 Final round, double points!</div>' : ''}
        <div class="type-icon ${s.racer ? 'flip' : ''}">${s.racer || T.icon}</div>
        <h1>${T.title}</h1>
        ${r.era ? `<div class="era-badge big">${esc(r.era.icon)} ${esc(r.era.label)}</div><p class="era-who">${esc(r.era.who)}</p>` : r.memory ? `<div class="era-badge big">${esc(r.memory.icon)} ${esc(r.memory.label)}</div><p class="muted">${r.memory.rules}</p>` : `<p class="muted">${T.rules}</p>${T.example || ''}`}
        ${r.djName && !s.djSong ? `<div class="era-badge big">🎧 DJ ${esc(r.djName)}</div><p class="era-who">is finding the song…</p>` : ''}
        <div id="motionBox" data-type="${XG.MOTION.includes(r.type) ? r.type : ''}" data-rid="${esc(r.id)}"></div>
        ${r.djName ? '' : '<div class="cd-big js-cd"></div>'}
      </div>`;
    XG.setDeadline(s.msLeft);
    if (XG.MOTION.includes(r.type)) drawMotionBox();
  }

  /* ---------------------------------------------------- motion sensors --- */

  const sitting = {}; // roundId -> true: chose to tap instead of spinning
  function askMotion() { return M.live.ask().then(drawMotionBox, () => {}); }
  M.live.onReady = () => drawMotionBox();

  // On the lobby and motion-game intro screens: a button to turn the sensors on, if they aren't.
  function drawMotionBox() {
    const box = document.getElementById('motionBox');
    if (!box) return;
    const type = box.dataset.type;
    const rid = box.dataset.rid;
    if (M.live.ok) {
      if (type !== 'spin') { box.innerHTML = type ? '' : '<p class="motion-ok">📳 Motion games: ready!</p>'; return; }
      box.innerHTML = `<button class="btn big sit ${sitting[rid] ? 'on' : ''}">🪑 ${sitting[rid] ? 'OK! Sit and tap' : "I'll sit and tap"}</button>`;
      box.firstChild.onclick = () => { sitting[rid] = !sitting[rid]; drawMotionBox(); };
      return;
    }
    if (typeof (window.DeviceMotionEvent || {}).requestPermission === 'function' && M.live.answer !== 'denied') {
      box.innerHTML = '<button class="btn primary big">📳 Turn on motion games</button><p class="muted small">Then tap <b>Allow</b></p>';
      box.firstChild.onclick = askMotion;
      return;
    }
    box.innerHTML = `<p class="muted small">${type ? 'Your phone will play this one by touch.' : 'Motion is off on this phone, so you’ll play the motion games by touch.'}</p>`;
  }

  /* -------------------------------------------------------- math/trivia --- */

  // The content of an answer button: text, or a row of tiles in memory rounds.
  const optBody = (r, o) => (r.type === 'memory' ? XG.tileRow(o) : r.type === 'puzzle' ? XG.piece(o) : `<span>${esc(o)}</span>`);

  function drawQuestion(s) {
    const r = s.round;
    const mine = localAnswers[r.id] || (s.answered ? { choice: s.choice } : null);
    if (mine) {
      const c = mine.choice;
      const rowCls = r.type === 'memory' ? 'row-opt' : '';
      app.innerHTML = `
        <div class="screen center">
          ${c != null ? `<div class="opt o${c} picked ${rowCls}"><span class="mk">${MARKERS[c]}</span>${optBody(r, r.options[c])}</div>` : ''}
          <h1>Locked in! 🔒</h1>
          <p class="muted">Waiting for everyone else…</p>
          <p class="muted small" style="margin-top:10px">⏱ <span class="js-cd"></span>s</p>
        </div>`;
      XG.setDeadline(s.msLeft, r.limitMs);
      return;
    }
    if (r.type === 'memory') {
      // Show the tiles for whatever is left of the memorize time (it's synced with the big screen), then hide them.
      const memLeft = Math.max(0, s.msLeft - r.limitMs);
      if (memLeft > 300) {
        app.innerHTML = `
          <div class="screen center">
            <div class="round-no">${esc(r.memory ? r.memory.icon : '🀄')} Round ${r.number}/${r.total}${r.multiplier > 1 ? ' · 🔥×2' : ''}</div>
            <div class="memo-label">Memorize!</div>
            ${XG.tileRow(r.pattern, `memo len${r.pattern.length}`)}
            <div class="cd-big js-cd"></div>
          </div>`;
        XG.setDeadline(memLeft);
        const t = setTimeout(() => drawChoices(s, s.msLeft - memLeft), memLeft);
        cleanup = () => clearTimeout(t);
        return;
      }
    }
    drawChoices(s, s.msLeft);
  }

  function drawChoices(s, msLeft) {
    const r = s.round;
    const isMath = r.type === 'math';
    const isMemory = r.type === 'memory';
    const prompt = isMemory ? 'Which row did you see?' : r.question;
    app.innerHTML = `
      <div class="screen q ${isMath ? 'math-q' : ''}">
        <div class="q-top"><span>${TYPES[r.type].icon} Round ${r.number}/${r.total}${r.multiplier > 1 ? ' · 🔥×2' : ''}</span><span class="js-cd"></span></div>
        <div class="bar"><i class="js-bar"></i></div>
        ${r.era ? `<div class="center"><span class="era-badge">${esc(r.era.icon)} ${esc(r.era.label)}</span></div>` : ''}
        <h2 class="q-text ${isMath ? 'math' : ''} ${r.display ? 'with-visual' : ''}">${esc(prompt)}</h2>
        ${XG.promptVisual(r)}
        <div class="opts ${isMemory ? 'col' : ''} ${r.type === 'stroop' ? 'neutral' : r.type === 'puzzle' ? 'pieces' : ''} ${r.display ? 'compact' : ''}">${r.options.map((o, i) => `<button class="opt o${i} ${isMemory ? 'row-opt' : ''}" data-i="${i}"><span class="mk">${MARKERS[i]}</span>${optBody(r, o)}</button>`).join('')}</div>
      </div>`;
    XG.setDeadline(msLeft, r.limitMs);

    // Time is measured on this phone, from when the question is painted to the tap.
    let t0 = performance.now();
    requestAnimationFrame(() => { t0 = performance.now(); });
    const opts = app.querySelector('.opts');
    const onTap = (e) => {
      const b = e.target.closest('.opt');
      if (!b || localAnswers[r.id]) return;
      e.preventDefault();
      const ms = Math.round(performance.now() - t0);
      const choice = Number(b.dataset.i);
      localAnswers[r.id] = { choice };
      sendAnswer({ t: 'answer', roundId: r.id, choice, ms });
      render();
    };
    opts.addEventListener('pointerdown', onTap);
    cleanup = () => opts.removeEventListener('pointerdown', onTap);
  }

  /* ---------------------------------------------------------- reaction --- */

  function reactionDone(res) {
    let cls = 'done';
    let html;
    if (res.falseStart) {
      cls = 'bad';
      html = '<div class="emoji">💥</div><div class="big">Too early!</div><div>You jumped the gun</div>';
    } else if (res.missed) {
      html = '<div class="emoji">😴</div><div class="big">Too slow!</div><div>No tap in time</div>';
    } else if (res.ms != null) {
      const quip = res.ms < 200 ? 'Lightning reflexes! ⚡' : res.ms < 260 ? 'Speedy elf! 🧝' : res.ms < 350 ? 'Nice one! 🎯' : 'Warm up those thumbs! 🧤';
      html = `<div class="big">${res.ms} ms</div><div>${quip}</div>`;
    } else {
      html = '<div class="emoji">✅</div><div class="big">Done!</div>';
    }
    app.innerHTML = `<div class="react ${cls}"><div class="react-msg">${html}<p class="muted" style="margin-top:24px">Waiting for the others…</p></div></div>`;
  }

  function drawReaction(s) {
    const rid = s.round.id;
    if (localAnswers[rid]) return reactionDone(localAnswers[rid]);
    if (s.answered) return reactionDone({});

    app.innerHTML = `
      <div class="react wait" id="pad">
        <div class="react-msg"><div class="big">Wait…</div><div>Tap when it turns <b>GREEN</b></div></div>
      </div>`;
    const pad = document.getElementById('pad');
    let green = false;
    let done = false;
    let t0 = 0;
    let missTimer = null;

    // The random wait runs here on the phone, and so does the clock, so Wi-Fi lag can't cost anyone.
    const goTimer = setTimeout(() => {
      pad.className = 'react go';
      pad.innerHTML = '<div class="react-msg"><div class="big">TAP!</div></div>';
      green = true;
      t0 = performance.now();
      requestAnimationFrame(() => { if (!done) t0 = performance.now(); }); // closer to when it's actually painted
      missTimer = setTimeout(() => finish({ missed: true }), s.windowMs);
    }, s.delay);

    function finish(res) {
      if (done) return;
      done = true;
      clearTimeout(goTimer); clearTimeout(missTimer);
      if (res.ms != null && res.ms < 100) res = { falseStart: true, ms: res.ms };
      localAnswers[rid] = res;
      sendAnswer({ t: 'answer', roundId: rid, falseStart: !!res.falseStart, ms: res.ms ?? null });
      reactionDone(res);
    }

    const onTap = (e) => {
      e.preventDefault();
      if (done) return;
      if (!green) return finish({ falseStart: true });
      const now = performance.now();
      const t = e.timeStamp >= t0 - 50 && e.timeStamp <= now ? e.timeStamp : now;
      finish({ ms: Math.max(1, Math.round(t - t0)) });
    };
    pad.addEventListener('pointerdown', onTap);
    cleanup = () => { done = true; clearTimeout(goTimer); clearTimeout(missTimer); pad.removeEventListener('pointerdown', onTap); };
  }

  /* -------------------------------------------------------------- race --- */

  const myTaps = {}; // roundId -> taps, so a redraw or reconnect never sends you back to the start

  function drawRace(s) {
    const r = s.round;
    let taps = Math.max(myTaps[r.id] || 0, s.steps || 0);
    let done = !!(localAnswers[r.id] || s.answered);
    const t0 = performance.now() - Math.max(0, r.limitMs - s.msLeft); // joined late? the clock was already running
    app.innerHTML = `
      <div class="react race" id="pad">
        <div class="race-top"><span class="js-cd"></span><div class="race-place" id="racePlace" data-rid="${esc(r.id)}"></div></div>
        <div class="react-msg"><div class="race-animal" id="animal"><span class="flip">${s.racer}</span></div><div class="big" id="raceMsg">TAP TAP TAP!</div><div id="raceSub">Use two fingers to go faster</div></div>
        <div class="race-bar"><i id="raceFill"></i><span class="flip" id="raceMe">${s.racer}</span><b>🏁</b></div>
      </div>`;
    XG.setDeadline(s.msLeft, r.limitMs);
    const pad = document.getElementById('pad');
    const animal = document.getElementById('animal');
    const show = () => {
      const pct = Math.min(100, (taps / r.goal) * 100);
      document.getElementById('raceFill').style.width = `${pct}%`;
      document.getElementById('raceMe').style.left = `calc((100% - 44px) * ${pct / 100})`;
      if (done) {
        pad.classList.add('finished');
        document.getElementById('raceMsg').textContent = 'Finished! 🏁';
        document.getElementById('raceSub').textContent = localAnswers[r.id] ? `in ${(localAnswers[r.id].ms / 1000).toFixed(1)}s` : '';
      }
    };
    show();
    let sent = taps;
    const flush = () => { if (taps !== sent) { sent = taps; conn.send({ t: 'steps', roundId: r.id, n: taps }); } };
    const sender = setInterval(flush, 150);
    const onTap = (e) => {
      e.preventDefault();
      if (done) return;
      myTaps[r.id] = ++taps;
      animal.style.transform = taps % 2 ? 'translateY(-16px) rotate(-7deg)' : 'rotate(5deg)';
      if (taps >= r.goal) {
        done = true;
        const ms = Math.max(1, Math.round(performance.now() - t0));
        localAnswers[r.id] = { ms };
        sendAnswer({ t: 'answer', roundId: r.id, ms });
      }
      show();
    };
    pad.addEventListener('pointerdown', onTap); // one per finger
    // Fast tapping must not zoom the page or select anything.
    const stop = (e) => e.preventDefault();
    pad.addEventListener('touchstart', stop, { passive: false });
    pad.addEventListener('touchend', stop, { passive: false });
    cleanup = () => { clearInterval(sender); pad.removeEventListener('pointerdown', onTap); };
  }

  /* ------------------------------------------------------ motion games --- */

  function drawMotion(s) {
    const r = s.round;
    const taps = !M.live.ok || sitting[r.id];
    const T = TYPES[r.type];
    const elapsed0 = Math.max(0, r.limitMs - s.msLeft);
    const t0 = performance.now() - elapsed0;
    const elapsed = () => performance.now() - t0;
    app.innerHTML = `
      <div class="react race move ${r.type}" id="pad">
        <div class="race-top"><span class="js-cd"></span></div>
        <div class="react-msg"><div id="mvArt"></div><div class="big" id="mvMsg"></div><div id="mvSub"></div></div>
        ${r.goal ? '<div class="race-bar"><i id="raceFill"></i><b>🏁</b></div>' : ''}
      </div>`;
    XG.setDeadline(s.msLeft, r.limitMs);
    const pad = document.getElementById('pad');
    const art = document.getElementById('mvArt');
    const say = (msg, sub) => {
      const [m, u] = [document.getElementById('mvMsg'), document.getElementById('mvSub')];
      if (m.textContent !== msg) m.textContent = msg;
      if (sub != null && u.textContent !== sub) u.textContent = sub;
    };
    const stops = [];
    cleanup = () => stops.forEach((f) => f());
    const on = (el, type, fn, o) => { el.addEventListener(type, fn, o); stops.push(() => el.removeEventListener(type, fn, o)); };
    const every = (ms, fn) => { const t = setInterval(fn, ms); stops.push(() => clearInterval(t)); };
    for (const t of ['touchstart', 'touchmove', 'touchend']) on(pad, t, (e) => e.preventDefault(), { passive: false });
    // Jingle Bells and Spin Around: count up to the goal.
    function goalGame() {
      let n = Math.max(myTaps[r.id] || 0, s.steps || 0);
      let done = !!(localAnswers[r.id] || s.answered);
      let sent = n;
      const spin = r.type === 'spin';
      art.innerHTML = `<div class="mv-icon">${taps ? '👆' : T.icon}</div>`;
      const icon = art.firstChild;
      const show = () => {
        document.getElementById('raceFill').style.width = `${Math.min(100, (n / r.goal) * 100)}%`;
        if (done) { pad.classList.add('finished'); say('Finished! 🏁', `${localAnswers[r.id] ? `in ${(localAnswers[r.id].ms / 1000).toFixed(1)}s. ` : ''}Now go distract someone! 😈`); return; }
        if (spin) {
          icon.style.transform = `rotate(${n}deg)`;
          say(taps ? 'TAP TAP TAP!' : 'Turn around!', `${Math.min(3, Math.floor(n / 360))} of 3 turns`);
        } else {
          icon.style.transform = `rotate(${n % 2 ? 22 : -22}deg)`;
          say(taps ? 'TAP TAP TAP!' : 'SHAKE IT!', `${Math.min(n, r.goal)} of ${r.goal}`);
        }
      };
      const reach = (to) => {
        if (done || to <= n) return;
        n = myTaps[r.id] = to;
        if (n >= r.goal) {
          done = true;
          const ms = Math.max(1, Math.round(elapsed()));
          localAnswers[r.id] = { ms };
          sendAnswer({ t: 'answer', roundId: r.id, ms });
        }
        show();
      };
      const from = n;
      if (taps) on(pad, 'pointerdown', (e) => { e.preventDefault(); reach(n + (spin ? r.goal / 40 : 1)); });
      else { const d = spin ? M.spin() : M.shake(); stops.push(M.live.listen((x) => reach(from + d(x)))); }
      every(150, () => { if (n !== sent) { sent = n; conn.send({ t: 'steps', roundId: r.id, n }); } });
      show();
    }

    // Steady Waiter and Freeze share this ending.
    let over = !!(localAnswers[r.id] || s.answered);
    let live = r.type === 'steady' ? 0 : 100;
    function finish(v, ms = r.limitMs) {
      if (over) return;
      over = true;
      localAnswers[r.id] = { ms, v };
      sendAnswer({ t: 'answer', roundId: r.id, ms: Math.round(ms), v });
      showOver();
    }
    function showOver() {
      const a = localAnswers[r.id];
      art.innerHTML = '';
      if (r.type === 'steady' && a && a.ms < r.limitMs) { pad.classList.add('out'); art.innerHTML = '<div class="mv-icon">💥</div>'; say('Crash!', `You lasted ${(a.ms / 1000).toFixed(1)}s. Now go tip someone else! 😈`); return; }
      pad.classList.add('finished');
      art.innerHTML = `<div class="mv-icon">${T.icon}</div>`;
      say(r.type === 'steady' ? 'You did it!' : 'You can move!', a && r.type === 'freeze' ? `${a.v}% statue` : '');
    }
    const report = () => { if (!over) conn.send({ t: 'live', roundId: r.id, v: Math.round(live) }); };
    const settling = () => elapsed() < r.settleMs;
    const part = () => (elapsed() - r.settleMs) / (r.limitMs - r.settleMs);

    function sensorGame() {
      if (over) return showOver();
      const steady = r.type === 'steady';
      art.innerHTML = steady ? '<div class="level"><u></u><i>🍽️</i></div>' : '<div class="mv-icon">🗿</div>';
      const zone = art.querySelector('u');
      const plate = art.querySelector('i');
      const tilt = M.tilt();
      let still = null;
      let sum = 0;
      let count = 0;
      stops.push(M.live.listen((x) => {
        if (over) return;
        if (steady) {
          const deg = tilt(x);
          const allowed = settling() ? M.TUNE.tiltStart : M.allowedTilt(part());
          live = deg;
          // The plate slides downhill. (Phones disagree on which way gravity points; z tells us which kind this is.)
          const side = Math.hypot(x.g[0], x.g[1]) || 1;
          const flip = x.g[2] > 0 ? -1 : 1;
          const px = Math.min(1, deg / 45) * 42;
          plate.style.transform = `translate(${(flip * x.g[0] / side) * px}vw, ${(-flip * x.g[1] / side) * px}vw)`;
          zone.style.width = zone.style.height = `${(allowed / 45) * 84 + 14}vw`;
          pad.classList.toggle('risky', deg > allowed * 0.75);
          if (settling()) return say('Get it flat!', 'Phone on your open hand');
          sum += deg; count++;
          say('Keep it level!', 'Tip someone else’s plate! 😈');
          if (deg > allowed) finish(Math.round((sum / count) * 10) / 10, elapsed());
        } else {
          if (settling()) return say('Hold it up!', 'Like you’re taking a photo');
          still = still || M.still();
          const st = still(x);
          live = st.value;
          pad.classList.toggle('risky', !st.up);
          say(st.up ? 'Don’t move!' : 'Hold it up!', `${Math.round(st.value)}% statue`);
        }
      }));
      every(200, () => {
        report();
        if (elapsed() >= r.limitMs - 50) finish(steady ? Math.round((sum / Math.max(1, count)) * 10) / 10 : live);
      });
    }

    // No motion sensor: keep a finger on the picture as it drifts around, faster and faster.
    function followGame() {
      if (over) return showOver();
      art.innerHTML = `<div class="follow">${r.type === 'steady' ? '🍽️' : '⛄'}</div>`;
      const dot = art.firstChild;
      const steady = r.type === 'steady';
      let finger = null;
      let score = 0; // average distance, in dot widths
      let count = 0;
      const move = (e) => { e.preventDefault(); finger = { x: e.clientX, y: e.clientY }; };
      on(pad, 'pointerdown', move);
      on(pad, 'pointermove', move);
      for (const t of ['pointerup', 'pointercancel']) on(pad, t, () => { finger = null; });
      say('', 'Keep your finger on it!');
      const value = () => (steady ? Math.min(45, Math.round(score * 300) / 10) : Math.round(1000 * Math.exp(-score)) / 10);
      every(33, () => {
        if (over) return;
        const sec = elapsed() / 1000;
        const go = settling() ? 0 : sec - r.settleMs / 1000;
        const a = go * 0.9 + go * go * 0.035;
        const x = innerWidth * (0.5 + 0.3 * Math.sin(a));
        const y = innerHeight * (0.55 + 0.2 * Math.sin(a * 1.4));
        dot.style.left = `${x}px`; dot.style.top = `${y}px`;
        if (settling()) return;
        const off = finger ? Math.min(2, Math.hypot(finger.x - x, finger.y - y) / 130) : 2;
        score += (off - score) / ++count;
        live = steady ? Math.min(45, off * 30) : value();
        pad.classList.toggle('risky', off > 0.7);
        if (steady && off > 1) finish(value(), elapsed());
        else if (elapsed() >= r.limitMs - 50) finish(value());
      });
      every(200, report);
    }

    if (r.goal) goalGame(); else if (taps) followGame(); else sensorGame();
  }

  /* ----------------------------------------------------------- results --- */

  function drawResults(s) {
    const r = s.round;
    const res = s.myResult;
    const me = s.me;
    let emoji = '🎄';
    let headline = '';
    let detail = '';
    if (!res) {
      headline = 'You joined mid-round';
    } else if (res.dj) {
      emoji = '🎧'; headline = 'Thanks, DJ!'; detail = 'You get the average of everyone’s points. You can stop the music now.';
    } else if (r.type === 'reaction') {
      if (res.falseStart) { emoji = '💥'; headline = 'False start!'; }
      else if (res.missed) { emoji = '😴'; headline = 'No tap'; }
      else { emoji = '⚡'; headline = `${res.ms} ms`; }
    } else if (r.type === 'race' || XG.MOTION.includes(r.type)) {
      if (res.missed) { emoji = '😴'; headline = r.type === 'race' ? 'No taps' : 'You sat this one out'; }
      else {
        emoji = ['🥇', '🥈', '🥉'][res.place - 1] || (res.racer ? `<span class="flip">${res.racer}</span>` : TYPES[r.type].icon);
        headline = ['1st place!', '2nd place!', '3rd place!'][res.place - 1] || `#${res.place} this round`;
        detail = r.type !== 'race' ? XG.moveResult(r.type, res) : res.ms != null ? `Finished in ${(res.ms / 1000).toFixed(1)}s` : `${res.steps} taps. So close!`;
      }
    } else {
      const answer = r.type === 'memory' ? XG.tileRow(r.options[r.correct], 'answer-tiles') : r.type === 'puzzle' ? XG.piece(r.options[r.correct]) : `<b>${esc(r.options[r.correct])}</b>`;
      if (res.correct) { emoji = '✅'; headline = 'Correct!'; detail = `in ${(res.ms / 1000).toFixed(1)}s`; }
      else if (res.missed) { emoji = '⏰'; headline = 'Out of time'; detail = `Answer: ${answer}`; }
      else { emoji = '❌'; headline = 'Not quite'; detail = `Answer: ${answer}`; }
    }
    const pts = res ? res.points : 0;
    const ptsCls = pts > 0 ? 'pos' : pts < 0 ? 'neg' : 'zero';
    app.innerHTML = `
      <div class="screen center">
        <div class="result-emoji">${emoji}</div>
        <h1>${headline}</h1>
        ${detail ? `<p class="muted">${detail}</p>` : ''}
        <div class="points ${ptsCls}">${pts > 0 ? '+' : ''}${fmt(pts)}</div>
        ${r.multiplier > 1 && pts ? '<p class="muted">🔥 Double points!</p>' : ''}
        <div class="card standing" style="margin-top:12px">
          ${me ? `You're <b>#${me.rank}</b> of ${s.playerCount} · <b>${fmt(me.score)}</b> pts` : ''}
        </div>
        <p class="muted small" style="margin-top:12px">👀 Leaderboard is on the big screen</p>
      </div>`;
  }

  /* ------------------------------------------------------------- final --- */

  function drawFinal(s) {
    const me = s.me;
    const medal = me && me.rank <= 3 ? ['🥇', '🥈', '🥉'][me.rank - 1] : '🎄';
    const line = !me ? 'Game over!' : me.rank === 1 ? 'You won the gold medal! 🏅' : me.rank <= 3 ? `You finished #${me.rank}!` : `You finished #${me.rank} of ${s.playerCount}`;
    app.innerHTML = `
      <div class="screen center">
        <div class="result-emoji">${medal}</div>
        <h1>${line}</h1>
        ${me ? `<p class="points pos" style="font-size:2.4rem">${fmt(me.score)} pts</p>` : ''}
        <div class="card" style="width:100%;margin-top:10px">
          ${(s.podium || []).map((p, i) => `<p style="font-size:1.2rem">${['🥇', '🥈', '🥉'][i]} ${esc(p.avatar)} <b>${esc(p.name)}</b> · ${fmt(p.score)}</p>`).join('')}
        </div>
        <p class="muted" style="margin-top:16px">Merry Christmas! 🎅</p>
      </div>`;
  }

  render();
})();
