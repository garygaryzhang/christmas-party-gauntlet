// Host / TV screen: lobby with QR code, round splash screens, live question, results and podium.
(() => {
  const { esc, fmt, MARKERS, TYPES } = XG;
  const app = document.getElementById('app');
  const actions = document.getElementById('actions');

  const { Room } = GameEngine;
  const SAVE_KEY = 'xg.hostRoom';
  let room = null;
  let state = null;   // room.hostView()
  let key = null;
  let primary = null; // what Space / Enter does
  let peer = null;
  let online = false;
  const conns = new Map(); // playerId -> DataConnection

  /* ---- room lifecycle ---- */

  function newRoom() {
    if (room) room.destroy();
    room = new Room({
      rounds: Number(localStorage.getItem('xg.rounds')) || undefined, // the engine falls back to its default (12)
      pace: localStorage.getItem('xg.pace') || undefined, // the engine falls back to its default (relaxed)
      motion: localStorage.getItem('xg.motion') || undefined,
      triviaText: localStorage.getItem('xg.trivia') || '',
      songs: XG_SONGS.list.map(({ id, t, by }) => ({ id, t, by })),
      onUpdate,
    });
    openPeer(false);
    onUpdate();
  }

  function restoreRoom() {
    try {
      const saved = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (!saved || Date.now() - saved.at > 8 * 3600 * 1000) return false;
      room = Room.restore(saved.data, onUpdate);
      openPeer(true);
      onUpdate();
      return true;
    } catch (e) {
      console.warn('could not restore room', e);
      return false;
    }
  }

  // Remember trivia questions this iPad has already asked, so the next game picks new ones first.
  const SEEN_KEY = 'xg.seenTrivia';
  function loadSeen() { try { return JSON.parse(localStorage.getItem(SEEN_KEY)) || []; } catch { return []; } }
  function markSeen(question) {
    const seen = loadSeen().filter((q) => q !== question);
    seen.push(question);
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen.slice(-500)));
  }

  let saveTimer = null;
  function onUpdate() {
    if (!room) return;
    const prevPhase = state && state.phase;
    state = room.hostView();
    if (state.phase === 'active' && prevPhase !== 'active' && state.round && ['trivia', 'timemachine', 'places'].includes(state.round.type) && !state.round.custom) markSeen(state.round.question);
    if (state.phase === 'active' && prevPhase !== 'active' && room.round.song) markSeen(room.round.song.t);
    render(prevPhase);
    // Each phone gets its own view (only its own answer, its own reaction delay…).
    const st = room.standings();
    for (const [pid, c] of conns) if (c.open) { try { c.send(room.playerView(pid, st)); } catch {} }
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { try { localStorage.setItem(SAVE_KEY, JSON.stringify({ at: Date.now(), data: room.serialize() })); } catch {} }, 300);
  }

  /* ---- networking: phones connect straight to this page ---- */

  let claimTries = 0;
  function openPeer(restoring) {
    if (peer) { try { peer.destroy(); } catch {} }
    online = false;
    const p = (peer = new Peer(XG.hostPeerId(room.code), XG.peerOptions()));
    p.on('open', () => {
      if (p !== peer) return;
      online = true; claimTries = 0;
      XG.netBanner(false);
      onUpdate();
    });
    p.on('connection', (c) => {
      c.lastSeen = Date.now();
      c.on('data', (m) => { c.lastSeen = Date.now(); onPlayerMessage(c, m); });
      c.on('close', () => dropConn(c));
      c.on('error', () => dropConn(c));
    });
    p.on('disconnected', () => {
      // Lost the broker (Wi-Fi blip, iPad slept). Phones already connected keep working; reconnect for new ones.
      if (p !== peer) return;
      online = false;
      setTimeout(() => { if (p === peer && !p.destroyed && p.disconnected) p.reconnect(); }, 2000);
    });
    p.on('error', (err) => {
      if (p !== peer) return;
      if (err.type === 'unavailable-id') {
        // The code is taken: either by our own page a moment ago (reload) or, rarely, by someone else.
        if (restoring && ++claimTries < 8) { XG.netBanner(true, 'Reopening the room…'); setTimeout(() => p === peer && openPeer(true), 2500); return; }
        room.code = GameEngine.makeCode();
        openPeer(false);
        onUpdate();
        return;
      }
      if (err.type === 'peer-unavailable') return; // harmless
      online = false;
      XG.netBanner(true, 'Connecting… check the internet');
      setTimeout(() => { if (p === peer) openPeer(true); }, 4000);
    });
  }

  function onPlayerMessage(c, m) {
    if (!m || typeof m !== 'object' || !room) return;
    if (m.t === 'pong') return;
    if (m.t === 'join') {
      const res = room.join(m);
      if (res.error) { c.send({ t: 'error', message: res.error, fatal: res.fatal }); return; }
      const old = conns.get(res.playerId);
      if (old && old !== c) { old.pid = null; try { old.close(); } catch {} }
      c.pid = res.playerId;
      conns.set(res.playerId, c);
      c.send({ t: 'joined', code: room.code, playerId: res.playerId });
      c.send(room.playerView(res.playerId));
      return;
    }
    if (!c.pid) return;
    if (m.t === 'answer') room.answer(c.pid, m);
    else if (m.t === 'steps') room.steps(c.pid, m); // the track reads the new count on its next frame
    else if (m.t === 'live') room.liveValue(c.pid, m);
    else if (m.t === 'leave') { conns.delete(c.pid); room.remove(c.pid); c.pid = null; }
  }

  function dropConn(c) {
    if (c.pid && conns.get(c.pid) === c) {
      conns.delete(c.pid);
      room && room.setConnected(c.pid, false);
    }
    c.pid = null;
  }

  // Ping phones; one that's gone quiet (locked screen, left Wi-Fi) is marked offline so rounds don't wait for it.
  setInterval(() => {
    for (const c of [...conns.values()]) {
      if (Date.now() - c.lastSeen > 12000) { try { c.close(); } catch {} dropConn(c); continue; }
      try { c.send({ t: 'ping' }); } catch {}
    }
  }, 4000);

  // Keep the iPad / laptop screen on while hosting.
  let wakeLock = null;
  async function keepAwake() {
    try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch {}
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    keepAwake();
    if (peer && !peer.destroyed && peer.disconnected) peer.reconnect();
  });
  document.addEventListener('pointerdown', keepAwake, { once: true });

  // Host actions call the engine directly.
  const act = {
    start: () => { room.muted = !soundOn; room.seenTrivia = loadSeen(); room.start(); },
    practice: (type) => { room.seenTrivia = loadSeen(); room.start(type); },
    motion: (m) => room.setMotion(m),
    next: () => room.next(),
    finish: () => room.finish(),
    lobby: () => room.toLobby(),
    kick: (id) => { const c = conns.get(id); if (c) { try { c.send({ t: 'kicked' }); } catch {} conns.delete(id); setTimeout(() => { try { c.close(); } catch {} }, 300); } room.remove(id); },
    rounds: (n) => room.setRounds(n),
    pace: (p) => room.setPace(p),
    trivia: (text) => room.setTrivia(text),
  };

  /* ------------------------------------------------------------- sound --- */

  let soundOn = localStorage.getItem('xg.sound') !== 'off';
  let actx = null;
  const soundBtn = document.getElementById('sound');
  const syncSoundBtn = () => { soundBtn.textContent = soundOn ? '🔊' : '🔇'; };
  syncSoundBtn();
  soundBtn.onclick = () => {
    soundOn = !soundOn;
    localStorage.setItem('xg.sound', soundOn ? 'on' : 'off');
    syncSoundBtn();
    if (soundOn) { unlockAudio(); chime(); } // a test chime, so you can check the volume
    else if (keepAlive) keepAlive.pause();
  };
  /* iPad Safari mutes web-page sound while the iPad is on silent, and won't start any sound until
     the screen has been tapped. So on every tap: switch the page to "playback" audio (plays even on
     silent, like a video), start or wake the audio engine, and keep a silent audio clip looping, which
     does the same job on older iPads without the audioSession setting. */
  function silentWavUrl() {
    const n = 4410; // 0.1 s of silence, 44.1 kHz, 8-bit mono
    const b = new Uint8Array(44 + n);
    const v = new DataView(b.buffer);
    const str = (o, t) => [...t].forEach((c, i) => { b[o + i] = c.charCodeAt(0); });
    str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true);
    v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 44100, true); v.setUint32(28, 44100, true);
    v.setUint16(32, 1, true); v.setUint16(34, 8, true); str(36, 'data'); v.setUint32(40, n, true);
    b.fill(128, 44);
    return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
  }
  let keepAlive = null;
  function unlockAudio() {
    if (!soundOn) return;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state !== 'running') actx.resume();
      // A one-sample silent buffer started inside a tap is what finally unlocks Web Audio on iOS.
      const src = actx.createBufferSource();
      src.buffer = actx.createBuffer(1, 1, 22050);
      src.connect(actx.destination);
      src.start(0);
    } catch {}
    try {
      if (!keepAlive) {
        keepAlive = new Audio(silentWavUrl());
        keepAlive.loop = true;
        keepAlive.setAttribute('playsinline', '');
      }
      if (keepAlive.paused) keepAlive.play().catch(() => {});
    } catch {}
  }
  ['pointerdown', 'touchend', 'click'].forEach((ev) => document.addEventListener(ev, unlockAudio, { capture: true }));
  // Coming back to the tab (e.g. after the iPad screen locked) needs the audio woken up again.
  document.addEventListener('visibilitychange', () => { if (!document.hidden && actx && actx.state !== 'running') actx.resume().catch(() => {}); });

  function tone(freq, dur = 0.15, type = 'sine', vol = 0.18, delay = 0) {
    if (!soundOn) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state !== 'running') actx.resume();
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

  XG.onSecond((sec) => {
    if (!state) return;
    if (state.phase === 'intro' && sec > 0 && sec <= 3) tone(523, 0.12, 'square', 0.08);
    if (state.phase === 'active' && state.round && state.round.type !== 'reaction' && sec > 0 && sec <= 3) tone(880, 0.07, 'square', 0.05);
  });

  /* ------------------------------------------------------------- voice --- */
  /* The iPad reads each question aloud. Built-in questions play clips recorded ahead of time with
     a natural-sounding voice (public/voice/, made by tools/make_voice.py). Questions without a clip
     (the family questions typed in the lobby) use the iPad's own voice. */
  const VOICE_KINDS = { woman: 'Natural voice (woman)', man: 'Natural voice (man)', ipad: "iPad's own voice" };
  const speech = window.speechSynthesis;
  let voiceOn = localStorage.getItem('xg.voice') !== 'off';
  const voiceKind = () => (localStorage.getItem('xg.voiceKind') in VOICE_KINDS ? localStorage.getItem('xg.voiceKind') : 'woman');
  let manifest = null;
  fetch('voice/manifest.json').then((r) => (r.ok ? r.json() : null)).then((m) => { manifest = m; }).catch(() => {});
  const voiceBtn = document.getElementById('voice');
  const syncVoiceBtn = () => { voiceBtn.textContent = voiceOn ? '🗣️' : '🤐'; };
  syncVoiceBtn();

  const getCtx = () => {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state !== 'running') actx.resume();
    return actx;
  };
  const buffers = new Map(); // clip url -> Promise<AudioBuffer>
  function loadClip(url) {
    if (typeof url === 'number') return Promise.resolve(url); // a pause
    if (!buffers.has(url)) {
      if (url.startsWith('song:')) for (const k of buffers.keys()) if (k.startsWith('song:')) buffers.delete(k); // these are big: keep one
      const p = (url.startsWith('song:') ? XG_SONGS.data(url.slice(5)) : fetch(url).then((r) => { if (!r.ok) throw new Error(url); return r.arrayBuffer(); }))
        .then((data) => new Promise((ok, fail) => getCtx().decodeAudioData(data, ok, fail)));
      p.catch(() => buffers.delete(url));
      buffers.set(url, p);
    }
    return buffers.get(url);
  }
  // The clip files for a question (or a list of clip keys), or null if any piece is missing (then the iPad voice reads it).
  function clipUrls(what, kind = voiceKind()) {
    if (!manifest || kind === 'ipad' || !window.XG_VOICE) return null;
    const keys = Array.isArray(what) ? what : XG_VOICE.plan(what);
    const ids = keys.map((k) => (typeof k === 'number' ? k : clipId(k)));
    return ids.every(Boolean) ? ids.map((id) => (typeof id === 'number' ? id : `voice/${kind}/${id}.mp3`)) : null;
  }
  const clipId = (k) => manifest && manifest.clips[k];
  const prefetch = (text) => { const urls = text && voiceOn && clipUrls(text); if (urls) urls.forEach((u) => loadClip(u).catch(() => {})); };

  /* iPads sometimes put Web Audio to sleep mid-game (it says "interrupted", or says "running" while its
     clock stands still), which made questions silent. So check it's really running before each question,
     and if it isn't, play the clips through a plain audio element instead. */
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  async function audioAwake() {
    try {
      const ctx = getCtx();
      for (let i = 0, t0 = ctx.currentTime; i < 6; i++) {
        await wait(60);
        if (ctx.state === 'running' && ctx.currentTime > t0) return true;
      }
    } catch {}
    return false;
  }
  const clipEl = new Audio();
  clipEl.setAttribute('playsinline', '');
  let clipElReady = false;
  // iPad Safari only lets an audio element play by itself after it has played once during a tap.
  function unlockClipEl() {
    if (clipElReady || !(voiceOn || soundOn)) return;
    clipEl.src = silentWavUrl();
    clipEl.play().then(() => { clipElReady = true; }).catch(() => {});
  }
  ['touchend', 'click'].forEach((ev) => document.addEventListener(ev, unlockClipEl, { capture: true }));
  async function playWithElement(urls, token) {
    for (const url of urls) {
      if (token !== sayToken) return;
      if (typeof url === 'number') { await wait(url * 1000); continue; }
      clipEl.src = url.startsWith('song:') ? URL.createObjectURL(new Blob([await XG_SONGS.data(url.slice(5))], { type: 'audio/wav' })) : url;
      if (token !== sayToken) return;
      await clipEl.play();
      await new Promise((ok) => { clipEl.onended = ok; clipEl.onpause = ok; clipEl.onerror = ok; });
    }
  }

  let playing = [];
  let sayToken = 0;
  function stopVoice() {
    sayToken++;
    playing.forEach((src) => { try { src.stop(); } catch {} });
    playing = [];
    clipEl.pause();
    if (speech && (speech.speaking || speech.pending)) speech.cancel(); // only when needed: it can disturb other audio on iPads
  }
  async function sayQuestion(what, kind = voiceKind(), text = what) { // text: what the iPad's own voice says instead
    stopVoice();
    if (!voiceOn || !what) return;
    const token = sayToken;
    const urls = clipUrls(what, kind);
    if (!urls || !(await playUrls(urls, token))) { if (token === sayToken) speakWithIpad(text); }
  }
  // Plays clips (and pauses) one after the other. False if it couldn't.
  async function playUrls(urls, token) {
      try {
        const [awake, bufs] = await Promise.all([
          audioAwake(),
          Promise.race([Promise.all(urls.map(loadClip)), wait(4000)]).catch(() => null),
        ]);
        if (token !== sayToken) return true; // the screen moved on while the clips were loading
        if (!awake || !bufs) { await playWithElement(urls, token); return true; }
        const ctx = getCtx();
        let t = ctx.currentTime + 0.05;
        for (const buf of bufs) {
          if (typeof buf === 'number') { t += buf; continue; }
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.connect(ctx.destination);
          src.start(t);
          playing.push(src);
          t += buf.duration + 0.06; // pieces of a math question, played back to back
        }
        return true;
      } catch { return token !== sayToken; }
  }
  // Name That Tune: the tune, over and over until the round ends. This is music, so it follows the 🔊 button, not the 🗣️ one.
  const tuneUrl = (song) => (song.mine ? `song:${song.id}` : `tunes/${song.id}.mp3`); // song: = the family's own, from songs.js
  function playTune(song) {
    const url = tuneUrl(song);
    stopVoice();
    if (!soundOn) return;
    playUrls([0.4, url, 0.8, url, 0.8, url, 0.8, url], sayToken);
  }

  // The iPad's own voice, for questions without a recorded clip.
  let ipadVoice = null;
  function pickVoice() {
    if (!speech) return;
    const vs = speech.getVoices().filter((v) => /^en[-_]/i.test(v.lang));
    const score = (v) => (/premium|enhanced/i.test(v.name) ? 4 : 0) + (/samantha|ava|karen|daniel|serena|allison/i.test(v.name) ? 2 : 0) + (/en[-_]US/i.test(v.lang) ? 1 : 0) + (v.localService ? 1 : 0);
    ipadVoice = vs.sort((a, b) => score(b) - score(a))[0] || null;
  }
  if (speech) { pickVoice(); speech.addEventListener?.('voiceschanged', pickVoice); }
  // Turn written questions into something that sounds natural: "7 × 8 = ?" → "What is 7 times 8?"
  function spoken(text) {
    let t = String(text ?? '').replace(/<[^>]+>/g, '');
    const math = /^[\w\s]*[×÷+−-][\s\S]*=|^(Half|Double) /.test(t);
    if (math) {
      t = t.replace(/×/g, ' times ').replace(/÷/g, ' divided by ').replace(/−/g, ' minus ').replace(/ - /g, ' minus ').replace(/\+/g, ' plus ');
      if (/= \?$/.test(t)) t = `What is ${t.replace(/\s*= \?$/, '')}?`;
      else t = t.replace(/\?/, 'what').replace(/=/, 'equals') + '?';
    }
    t = t.replace(/\s*–\s*/g, ' to ');
    t = t.replace(/\b[A-Z]{3,}\b/g, (w) => w.toLowerCase()); // "INK" would be spelled out letter by letter
    return t.replace(/\s+/g, ' ').trim();
  }
  function speakWithIpad(text) {
    if (!speech) return;
    const u = new SpeechSynthesisUtterance(spoken(text));
    if (ipadVoice) u.voice = ipadVoice;
    u.lang = ipadVoice ? ipadVoice.lang : 'en-US';
    u.rate = 0.92;
    speech.speak(u);
    if (speech.paused) speech.resume();
  }
  let speechUnlocked = false;
  function unlockSpeech() {
    // iPad Safari only lets a page talk after a tap: say nothing, quietly, the first time.
    if (speechUnlocked || !speech || !voiceOn || !(voiceKind() === 'ipad' || (state && state.triviaCount))) return; // only if it will be used
    speechUnlocked = true;
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    speech.speak(u);
  }
  ['pointerdown', 'touchend', 'click'].forEach((ev) => document.addEventListener(ev, unlockSpeech, { capture: true }));

  const SAMPLE = 'Which reindeer has a glowing red nose?';
  voiceBtn.onclick = () => {
    voiceOn = !voiceOn;
    localStorage.setItem('xg.voice', voiceOn ? 'on' : 'off');
    syncVoiceBtn();
    if (voiceOn) sayQuestion(SAMPLE); else stopVoice();
  };

  /* Announcements: each round's winner, then the champion and a (gentle) roast of last place. */
  const P = XG_VOICE.PARTY;
  const line = (text) => XG_VOICE.plan(text);
  const who = (p) => {
    const info = XG_AVATARS.info(p.avatar);
    return XG_VOICE.whoKeys(p.name, info && info.base, (k) => !!clipId(k));
  };
  const together = (players) => players.flatMap((p, i) => (i ? [...line(P.and), ...who(p)] : who(p)));
  const names = (players) => players.map((p) => p.name).join(' and ');
  // Everyone sharing the top score of a round (nobody, if no one scored).
  const roundWinners = (r) => { const all = r.results; return all.filter((x) => x.points > 0 && x.points === Math.max(...all.map((y) => y.points))); };

  function announceRound(r) {
    const chimeTime = 0.7;
    const won = roundWinners(r);
    if (!won.length) {
      const text = P.nobody[r.number % P.nobody.length];
      return sayQuestion([chimeTime, ...line(text)], voiceKind(), text);
    }
    if (won.length > 1) {
      const few = won.length <= 3 ? won : []; // more than that would take too long to read out
      return sayQuestion([chimeTime, ...line(P.tie), ...together(few)], voiceKind(), `${P.tie} ${names(few)}`);
    }
    const text = P.winner[r.number % P.winner.length];
    return sayQuestion([chimeTime, ...line(text), ...who(won[0])], voiceKind(), `${text} ${won[0].name}!`);
  }

  const ROAST_KEY = 'xg.roast';
  const roastOn = () => localStorage.getItem(ROAST_KEY) !== 'off';
  let roastAt = 0; // when the roast appears: about when the voice gets to it
  let roast = null; // picked once per game, so it doesn't change while the final screen is up
  // Who gets roasted: whoever has the lowest score, unless everybody has the same.
  function lastPlace(s) {
    const low = Math.min(...s.players.map((p) => p.score));
    const last = s.players.filter((p) => p.score === low);
    return roastOn() && last.length < s.players.length ? last : [];
  }
  function announceFinal(s) {
    const top = s.players.filter((p) => p.rank === 1 && p.score > 0);
    const last = lastPlace(s);
    const keys = [1.3]; // let the fanfare finish
    let text = '';
    if (top.length === 1) { keys.push(...line(P.champion), 0.5, ...who(top[0])); text += `${P.champion} ${top[0].name}! `; }
    else if (top.length) { const few = top.slice(0, 4); keys.push(...line(P.championTie), 0.3, ...together(few)); text += `${P.championTie} ${names(few)}! `; }
    if (last.length) {
      keys.push(1.2, ...(last.length === 1 ? [...line(P.last), 0.3, ...who(last[0])] : line(P.lastTie)), 0.4, ...line(roast), 0.7, ...line(P.bye));
      text += `${last.length === 1 ? `${P.last} ${last[0].name}!` : P.lastTie} ${roast} ${P.bye}`;
    } else { keys.push(0.6, ...line(P.byeNoRoast)); text += P.byeNoRoast; }
    sayQuestion(keys, voiceKind(), text);
  }

  // Two jokes for each Freeze round.
  let jokes = { id: null, list: [] };
  function jokesFor(id) {
    if (jokes.id !== id) {
      const rest = XG_VOICE.JOKES.filter((j) => !jokes.list.includes(j));
      const a = rest.splice(Math.floor(Math.random() * rest.length), 1)[0];
      jokes = { id, list: [a, rest[Math.floor(Math.random() * rest.length)]] };
    }
    return jokes.list;
  }

  // Each round's name and rules are read on its intro screen, then the question when it appears.
  function narrate(s) {
    if (s.phase === 'results') return announceRound(s.round);
    if (s.phase === 'final') return announceFinal(s);
    const r = s.round;
    if (!r) return;
    const L = XG_VOICE.LINES;
    if (s.phase === 'intro') {
      const T = TYPES[r.type];
      const double = r.multiplier > 1;
      const rules = r.era ? `${r.era.label}. ${r.era.who}` : r.memory ? r.memory.rules : T.rules;
      sayQuestion([...(double ? XG_VOICE.plan(L.double) : []), XG_VOICE.introKey(r)], voiceKind(), `${double ? L.double + ' ' : ''}${T.title}. ${rules}`);
      if (r.type === 'race') prefetch(L.go);
      else if (r.type === 'tune') { if (soundOn) loadClip(tuneUrl(room.round.song)).catch(() => {}); }
      else if (r.type === 'freeze') { [L.freeze, L.attackFreeze].forEach(prefetch); jokesFor(r.id).forEach((j) => prefetch(j.join(' '))); }
      else if (r.type === 'steady') [L.steady, L.attackSteady, L.hurry].forEach(prefetch);
      else if (r.type === 'shake') [L.shake, L.attackShake].forEach(prefetch);
      else if (r.type === 'spin') [L.spin, L.attackSpin].forEach(prefetch);
      else if (r.type === 'memory') { prefetch(L.memorize); prefetch(L.recall); }
      else if (room && room.round && room.round.q) prefetch(room.round.q.text);
    } else if (s.phase === 'active' && r.type === 'memory') {
      sayQuestion(s.msLeft - r.limitMs > 300 ? L.memorize : L.recall);
    } else if (s.phase === 'active' && r.type === 'tune') playTune(room.round.song);
    else if (s.phase === 'active' && r.type === 'race') sayQuestion(L.go);
    else if (s.phase === 'active' && r.type === 'freeze') {
      const [a, b] = jokesFor(r.id).map((j) => j.join(' '));
      sayQuestion([...line(L.freeze), 2, ...line(L.attackFreeze), 0.7, ...line(a), 1.2, ...line(b)], voiceKind(), `${L.freeze} ${L.attackFreeze} ${a} ${b}`);
    } else if (s.phase === 'active' && r.type === 'steady') {
      sayQuestion([...line(L.steady), 1.6, ...line(L.attackSteady), 4, ...line(L.hurry)], voiceKind(), `${L.steady} ${L.attackSteady}`);
    } else if (s.phase === 'active' && XG.MOTION.includes(r.type)) { // shake, spin
      const attack = r.type === 'shake' ? L.attackShake : L.attackSpin;
      sayQuestion([...line(L[r.type]), 0.8, ...line(attack)], voiceKind(), `${L[r.type]} ${attack}`);
    }
    else if (s.phase === 'active' && r.type !== 'reaction') sayQuestion(r.question);
  }

  /* ----------------------------------------------------------- toolbar --- */

  const fsBtn = document.getElementById('fullscreen');
  const de = document.documentElement;
  if (!de.requestFullscreen && !de.webkitRequestFullscreen) fsBtn.classList.add('hidden');
  fsBtn.onclick = () => {
    if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else (de.requestFullscreen || de.webkitRequestFullscreen).call(de);
  };
  document.getElementById('newRoom').onclick = () => {
    if (room && room.players.size && !confirm('Start over with a new room? Everyone will need to join again.')) return;
    for (const c of conns.values()) { try { c.close(); } catch {} }
    conns.clear();
    localStorage.removeItem(SAVE_KEY);
    newRoom();
  };
  const endBtn = document.getElementById('endGame');
  endBtn.onclick = () => { if (confirm('End the game now and show the final podium?')) act.finish(); };

  document.addEventListener('keydown', (e) => {
    if (e.target.matches('textarea, input, select') || document.querySelector('dialog[open]')) return;
    if ((e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') && primary) { e.preventDefault(); primary(); }
  });

  /* My Songs: the family's own music files for Name That Tune. Picked or dropped here, kept on this device only. */
  const songsChanged = () => { room.setSongs(XG_SONGS.list.map(({ id, t, by }) => ({ id, t, by }))); drawSongs(); };
  const songsBox = document.createElement('dialog');
  songsBox.className = 'songs';
  songsBox.innerHTML = `
    <h2>🎵 My songs</h2>
    <div class="muted">Name That Tune picks from these at random. They stay on this device; nothing is uploaded.</div>
    <label class="drop"><input type="file" id="songFiles" multiple accept="audio/*,.mp3,.m4a,.aac,.wav,.aif,.aiff,.flac">➕ Choose songs<small>Pick as many as you like, or drop them here (MP3, M4A, WAV)</small></label>
    <div id="songMsg" role="status"></div>
    <div id="songList"></div>
    <button class="btn go big" id="songsDone">Done</button>`;
  document.body.appendChild(songsBox);
  function openSongs() { document.getElementById('songMsg').textContent = ''; drawSongs(); songsBox.showModal(); }
  function drawSongs() {
    document.getElementById('songList').innerHTML = XG_SONGS.list.map((x) => `<div class="song" data-id="${esc(x.id)}"><button data-do="play" aria-label="Listen">▶</button><input value="${esc(x.t)}" aria-label="Song name" maxlength="60"><span>${esc(x.by)}</span><button data-do="del" aria-label="Remove">✕</button></div>`).join('');
  }
  document.getElementById('songsDone').onclick = () => songsBox.close();
  songsBox.addEventListener('close', () => stopVoice());
  document.getElementById('songList').addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const { id } = b.parentElement.dataset;
    stopVoice();
    if (b.dataset.do === 'play') { playUrls([`song:${id}`], sayToken); return; }
    const x = XG_SONGS.list.find((y) => y.id === id);
    if (x && confirm(`Remove "${x.t}"?`)) { await XG_SONGS.remove(id); songsChanged(); }
  });
  document.getElementById('songList').addEventListener('change', async (e) => { await XG_SONGS.rename(e.target.parentElement.dataset.id, e.target.value); songsChanged(); });
  let adding = false;
  async function addSongs(files) {
    if (adding || !files.length) return;
    adding = true;
    const msg = document.getElementById('songMsg');
    const count = { added: 0, already: 0 };
    const bad = [];
    for (const [i, f] of files.entries()) { // one at a time: a whole song takes a lot of memory
      msg.textContent = `⏳ Adding ${i + 1} of ${files.length}: ${f.name}`;
      try { count[await XG_SONGS.add(f)]++; songsChanged(); } catch (e) {
        console.warn(f.name, e);
        if (e && e.name === 'QuotaExceededError') { bad.push('This device is out of space for more songs.'); break; }
        bad.push(f.name);
      }
    }
    msg.textContent = [`✅ ${count.added} added`, count.already && `${count.already} already here`].filter(Boolean).join(', ') + (bad.length ? `\n⚠️ Couldn't use: ${bad.join(', ')}\n(Songs downloaded in Apple Music or Spotify are locked to those apps.)` : '');
    adding = false;
  }
  document.getElementById('songFiles').addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; addSongs(files); });
  document.addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('dragging'); });
  document.addEventListener('dragleave', () => document.body.classList.remove('dragging'));
  document.addEventListener('drop', (e) => {
    e.preventDefault();
    document.body.classList.remove('dragging');
    const files = [...e.dataTransfer.files];
    if (!files.length || !state || state.phase !== 'lobby') return;
    if (!songsBox.open) openSongs();
    addSongs(files);
  });
  XG_SONGS.load().then(() => { if (XG_SONGS.list.length && room) songsChanged(); }).catch((e) => console.warn('songs', e));

  /* Auto-advance: after each round's results, count down and move on by itself. */
  const MOTION_LABELS = { on: 'All of them', nospin: 'All except Spin Around', off: 'None' };
  const PACE_LABELS = { normal: 'Normal (quick families)', relaxed: 'Relaxed (recommended)', slow: 'Extra relaxed (lots of time)' };
  const AUTO_KEY = 'xg.autoNext2'; // renamed when the default got shorter, so older saved waits don't stick
  const AUTO_CHOICES = [4, 6, 10, 15, 30, 0]; // seconds; 0 = off
  const autoNextSec = () => { const v = localStorage.getItem(AUTO_KEY); return v === null ? 6 : Number(v); };
  let autoTimer = null;
  let autoLeft = 0;
  let autoPaused = false;
  function stopAuto() { clearInterval(autoTimer); autoTimer = null; }

  function setActions(html, onPrimary) {
    actions.innerHTML = html;
    primary = onPrimary || null;
    const b = actions.querySelector('[data-primary]');
    if (b && onPrimary) b.onclick = onPrimary;
  }

  /* ------------------------------------------------------------ render --- */

  function screenKey(s) {
    const rid = s.round ? s.round.id : '';
    return `${s.phase}:${rid}:${s.code}`;
  }

  function render(prevPhase) {
    const s = state;
    endBtn.classList.toggle('hidden', s.phase === 'lobby' || s.phase === 'final');
    document.getElementById('newRoom').classList.toggle('hidden', !(s.phase === 'lobby' || s.phase === 'final'));
    const k = screenKey(s);
    if (k !== key) {
      key = k;
      clearTimeout(memTimer);
      stopAuto();
      stopVoice();
      document.getElementById('confetti').innerHTML = '';
      if (s.phase === 'lobby') drawLobby(s);
      else if (s.phase === 'intro') drawIntro(s);
      else if (s.phase === 'active') drawActive(s);
      else if (s.phase === 'results') { drawResults(s); chime(); }
      else if (s.phase === 'final') { roast = XG_VOICE.ROASTS[Math.floor(Math.random() * XG_VOICE.ROASTS.length)]; roastAt = Date.now() + (voiceOn ? 8000 : 3000); drawFinal(s); fanfare(); confetti(); }
      if (s.phase === 'active' && prevPhase === 'intro') tone(1046, 0.25, 'triangle', 0.15);
      narrate(s);
    } else {
      if (s.phase === 'lobby') updateLobby(s);
      else if (s.phase === 'active') updateActive(s);
      else if (s.phase === 'final') drawFinal(s);
    }
  }

  const chip = (p, extra = '') => `<span class="chip ${p.connected ? '' : 'off'} ${extra}" data-id="${esc(p.id)}"><span class="av">${esc(p.avatar)}</span>${esc(p.name)}</span>`;

  /* ------------------------------------------------------------- lobby --- */

  function joinUrl(code) {
    const u = new URL('./', location.href);
    u.search = `?room=${code}`;
    for (const k of ['peerhost', 'peerport', 'peerpath', 'peersecure']) { const v = new URLSearchParams(location.search).get(k); if (v) u.searchParams.set(k, v); }
    return u.toString();
  }

  function qrSvg(text) {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    return qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  }

  function drawLobby(s) {
    const url = joinUrl(s.code);
    const shortUrl = url.replace(/^https?:\/\//, '').replace(/\?.*$/, '').replace(/\/$/, '');
    app.innerHTML = `
      <div class="lobby">
        <section class="lobby-players">
          <h2 id="pcount"></h2>
          <button class="btn songs-btn" id="songsBtn"></button>
          <div class="chips" id="plist"></div>
        </section>
        <section class="card join-card">
          <div class="join-how">📱 Scan with your phone to play</div>
          <div class="qr">${qrSvg(url)}</div>
          <div class="code">${esc(s.code)}</div>
          <div class="muted">or go to <b class="url">${esc(shortUrl)}</b> and enter the code</div>
          <div class="status" id="netStatus"></div>
        </section>
        <section class="lobby-games">
          <h2>${Object.keys(TYPES).length} kinds of games</h2>
          <ul id="glist">${Object.entries(TYPES).map(([k, T]) => `<li><button data-type="${k}"><span class="gi">${T.icon}</span><span><b>${T.title}</b><small>${T.tag}</small></span></button></li>`).join('')}</ul>
          <p class="muted small" id="tryHint">👆 Tap a game to practice it</p>
        </section>
          <details class="settings card" id="tdet">
            <summary>⚙️ Options: <span id="optSummary"></span></summary>
            <label class="opt-row">Rounds
              <select id="rounds">${s.roundChoices.map((n) => `<option value="${n}" ${n === s.settings.rounds ? 'selected' : ''}>${n} rounds</option>`).join('')}</select>
            </label>
            <label class="opt-row">Game speed
              <select id="pace">${s.paces.map((p) => `<option value="${p}" ${p === s.settings.pace ? 'selected' : ''}>${PACE_LABELS[p] || p}</option>`).join('')}</select>
            </label>
            <label class="opt-row">Motion games (shake, balance, spin…)
              <select id="motion">${Object.entries(MOTION_LABELS).map(([k, label]) => `<option value="${k}" ${k === s.settings.motion ? 'selected' : ''}>${label}</option>`).join('')}</select>
            </label>
            <label class="opt-row">Read questions aloud with
              <select id="voiceKind">${Object.entries(VOICE_KINDS).map(([k, label]) => `<option value="${k}" ${k === voiceKind() ? 'selected' : ''}>${label}</option>`).join('')}</select>
            </label>
            <label class="opt-row">Tease last place at the end 🔥
              <select id="roast"><option value="on" ${roastOn() ? 'selected' : ''}>On</option><option value="off" ${roastOn() ? '' : 'selected'}>Off</option></select>
            </label>
            <label class="opt-row">Next round starts by itself after
              <select id="autoNext">${AUTO_CHOICES.map((n) => `<option value="${n}" ${n === autoNextSec() ? 'selected' : ''}>${n ? `${n} seconds` : 'Off (tap Next)'}</option>`).join('')}</select>
            </label>
            <div class="opt-row" style="display:block">✍️ Family trivia questions
              <textarea id="trivia" spellcheck="false" placeholder="What did Uncle Mike burn in 2019? | The turkey | The pie | His eyebrows | The tree&#10;Who fell asleep first last Christmas? | Grandpa | Dad | The dog | Mom"></textarea>
              <div class="help">One per line: <code>Question | Right answer | Wrong | Wrong | Wrong</code>. These come first in the trivia rounds. Saved on this device.</div>
            </div>
          </details>
      </div>`;
    const ta = document.getElementById('trivia');
    ta.value = localStorage.getItem('xg.trivia') || '';
    let deb = null;
    ta.addEventListener('input', () => {
      localStorage.setItem('xg.trivia', ta.value);
      clearTimeout(deb);
      deb = setTimeout(() => act.trivia(ta.value), 400);
    });
    document.getElementById('songsBtn').onclick = openSongs;
    document.getElementById('autoNext').addEventListener('change', (e) => {
      localStorage.setItem(AUTO_KEY, e.target.value);
      updateLobby(state);
    });
    document.getElementById('voiceKind').addEventListener('change', (e) => {
      localStorage.setItem('xg.voiceKind', e.target.value);
      if (!voiceOn) { voiceOn = true; localStorage.setItem('xg.voice', 'on'); syncVoiceBtn(); }
      sayQuestion(SAMPLE, e.target.value); // a sample, so you can hear the voice
    });
    document.getElementById('motion').addEventListener('change', (e) => { localStorage.setItem('xg.motion', e.target.value); act.motion(e.target.value); });
    document.getElementById('glist').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b && state.players.length) act.practice(b.dataset.type);
      else if (b) document.getElementById('tryHint').textContent = '📱 Join with a phone first, then tap a game to practice it';
    });
    document.getElementById('roast').addEventListener('change', (e) => localStorage.setItem(ROAST_KEY, e.target.value));
    document.getElementById('pace').addEventListener('change', (e) => {
      localStorage.setItem('xg.pace', e.target.value);
      act.pace(e.target.value);
    });
    document.getElementById('rounds').addEventListener('change', (e) => {
      localStorage.setItem('xg.rounds', e.target.value);
      act.rounds(Number(e.target.value));
    });
    document.getElementById('plist').addEventListener('click', (e) => {
      const c = e.target.closest('.chip');
      if (!c) return;
      const p = state.players.find((x) => x.id === c.dataset.id);
      if (p && confirm(`Remove ${p.name} from the game?`)) act.kick(p.id);
    });
    updateLobby(s);
  }

  function updateLobby(s) {
    const n = s.players.length;
    document.getElementById('pcount').textContent = n ? `${n} player${n === 1 ? '' : 's'} ready 🎉` : 'Waiting for players…';
    document.getElementById('plist').innerHTML = n
      ? s.players.slice().reverse().map((p) => chip(p, 'kickable')).join('')
      : '<div class="empty">Grab your phones! 📱 Scan the code or type the link.</div>';
    document.getElementById('songsBtn').textContent = XG_SONGS.list.length ? `🎵 My songs (${XG_SONGS.list.length})` : '🎵 Add my own songs';
    const auto = autoNextSec();
    document.getElementById('optSummary').textContent = `${s.settings.rounds} rounds · ${(PACE_LABELS[s.settings.pace] || '').split(' (')[0].toLowerCase()} speed · ${auto ? `auto-next ${auto}s` : 'manual next'}${s.triviaCount ? ` · ${s.triviaCount} family question${s.triviaCount === 1 ? '' : 's'}` : ''}`;
    const ns = document.getElementById('netStatus');
    ns.textContent = online ? '🟢 Room is open' : '⏳ Opening room…';
    ns.className = 'status ' + (online ? 'ok' : 'wait');
    const sel = document.getElementById('rounds');
    if (sel && Number(sel.value) !== s.settings.rounds) sel.value = s.settings.rounds;
    setActions(`<button class="btn go" data-primary ${n ? '' : 'disabled'}>Let the games begin ▶</button>`, n ? () => { tone(660, 0.1); act.start(); } : null);
  }

  /* ------------------------------------------------------------- intro --- */

  function drawIntro(s) {
    const r = s.round;
    const T = TYPES[r.type];
    app.innerHTML = `
      <div class="center host-intro">
        <div class="round-no">${XG.roundLabel(r)}</div>
        ${r.multiplier > 1 ? '<div class="double" style="font-size:1.4rem">🔥 FINAL ROUND, DOUBLE POINTS 🔥</div>' : ''}
        <div class="type-icon">${T.icon}</div>
        <h1>${T.title}</h1>
        ${r.era ? `<div class="era-badge big">${esc(r.era.icon)} ${esc(r.era.label)}</div><p class="era-who">${esc(r.era.who)}</p>` : r.memory ? `<div class="era-badge big">${esc(r.memory.icon)} ${esc(r.memory.label)}</div><p class="muted">${r.memory.rules}</p>` : `<p class="muted">${T.rules}</p>${T.example || ''}`}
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
    } else if (r.type === 'race') {
      app.innerHTML = `
        <div class="host-q">
          <div class="status-line"><span>🏁 Round ${r.number}/${r.total}${r.multiplier > 1 ? ' · 🔥 Double points' : ''} · <span id="acount"></span></span><span class="race-tap">TAP! TAP! TAP!</span><span class="js-cd"></span></div>
          <div class="track" id="track"></div>
        </div>`;
      XG.setDeadline(s.msLeft, r.limitMs);
      startTrack(s);
    } else if (XG.MOTION.includes(r.type)) {
      app.innerHTML = `
        <div class="host-q">
          <div class="status-line"><span>${TYPES[r.type].icon} ${XG.roundLabel(r)}${r.multiplier > 1 ? ' · 🔥 Double points' : ''}</span><span class="race-tap" id="acount"></span><span class="js-cd"></span></div>
          <div class="clown ${r.goal ? 'slim' : ''}"><span id="clown"></span><p id="joke"></p></div>
          <div class="moves ${r.type} ${s.players.length > 6 ? 'many' : ''}" id="moves"></div>
        </div>`;
      XG.setDeadline(s.msLeft, r.limitMs);
      startMoves(s);
    } else {
      app.innerHTML = `
        <div class="host-q">
          <div class="status-line">
            <span>${TYPES[r.type].icon} Round ${r.number}/${r.total}${r.multiplier > 1 ? ' · 🔥 Double points' : ''} ${r.custom ? '<span class="custom-tag">FAMILY QUESTION</span>' : ''}${r.era ? `<span class="era-badge">${esc(r.era.icon)} ${esc(r.era.label)}</span>` : ''}</span>
            <span class="js-cd"></span>
          </div>
          <div id="qbody"></div>
          <div class="status-line"><span id="acount"></span></div>
          <div class="chips" id="alist"></div>
        </div>`;
      const memLeft = r.type === 'memory' ? Math.max(0, s.msLeft - r.limitMs) : 0;
      if (memLeft > 300) {
        // Memory round: show the tiles, then swap to the four choices when time's up.
        document.getElementById('qbody').innerHTML = `
          <div class="center" style="gap:14px;padding:10px 0">
            <div class="memo-label" style="font-size:2.6rem">${esc(r.memory ? r.memory.icon : '🀄')} Memorize the ${esc(r.memory ? r.memory.label.toLowerCase() : 'tiles')}!</div>
            ${XG.tileRow(r.pattern, `memo len${r.pattern.length}`)}
          </div>`;
        XG.setDeadline(memLeft);
        memTimer = setTimeout(() => { drawChoices(r, s.msLeft - memLeft); sayQuestion(XG_VOICE.LINES.recall); }, memLeft);
      } else {
        drawChoices(r, s.msLeft);
      }
    }
    setActions('<button class="btn" data-primary>End round ⏭</button>', () => act.next());
    updateActive(s);
  }

  /* Motion games: everyone's progress, straight from their phones. */
  function startMoves(s) {
    const box = document.getElementById('moves');
    const { id: rid, type, limitMs } = s.round;
    const t0 = performance.now() - Math.max(0, limitMs - s.msLeft);
    const goal = type === 'shake' || type === 'spin';
    const FUNNY = ['🤪', '🕺', '🐔', '🤡', '💃', '🙃', '🐒', '🥸'];
    // Mischief to suggest, a new one every few seconds (the first is also what the voice says). All gentle: there
    // are kids, grandparents and phones involved. Spin Around is look-don't-touch: people are dizzy.
    const L = XG_VOICE.LINES;
    const MISCHIEF = {
      steady: [['😈', L.attackSteady], ['🪶', 'Tickle somebody!'], ['🤪', 'Make a funny face!'], ['👉', 'Give a gentle little nudge!'], ['🌬️', 'Blow on a plate!'], ['🕺', 'Dance right next to someone!']],
      shake: [['😈', L.attackShake], ['🎤', 'Sing in somebody’s ear!'], ['🤪', 'Make a funny face!'], ['🙈', 'Get in somebody’s way!'], ['🤣', 'Make somebody laugh!']],
      spin: [['😈', L.attackSpin], ['↩️', 'Shout “Wrong way!”'], ['🤪', 'Make a funny face!'], ['🥳', 'Tell somebody they’ve already finished!'], ['🚫', 'No touching the spinners!']],
      freeze: [['😈', L.attackFreeze]],
    }[type];
    const plan = [MISCHIEF[0], ...MISCHIEF.slice(1).sort(() => Math.random() - 0.5)];
    const suggest = (sec) => {
      const [face, text] = plan[Math.floor(sec / 2.8) % plan.length];
      const j = document.getElementById('joke');
      if (j.textContent !== text) { j.textContent = text; document.getElementById('clown').textContent = face; }
    };
    let ids = '';
    const draw = () => {
      if (!box.isConnected || !room || !room.round || room.round.id !== rid || room.phase !== 'active') return clearInterval(timer);
      const r = room.round;
      const players = [...room.players.values()];
      const nowIds = players.map((p) => p.id).join();
      if (nowIds !== ids) {
        ids = nowIds;
        box.innerHTML = players.map((p, i) => `<div class="mv" style="--c:${LANE_COLORS[i % LANE_COLORS.length]}"><span class="mv-av">${esc(p.avatar)}</span><b>${esc(p.name)}</b>${goal ? '<u><i></i></u>' : ''}<small></small></div>`).join('');
      }
      players.forEach((p, i) => {
        const el = box.children[i];
        const av = el.querySelector('.mv-av');
        const a = r.answers.get(p.id);
        let text = '…';
        if (goal) {
          const n = r.steps.get(p.id) || 0;
          el.querySelector('i').style.width = `${Math.min(100, (n / r.goal) * 100)}%`;
          if (!a) av.style.transform = type === 'spin' ? `rotate(${n}deg)` : `rotate(${n ? (n % 2 ? 18 : -18) : 0}deg)`;
          text = a ? `🏁 ${(a.ms / 1000).toFixed(1)}s` : type === 'spin' ? `${(n / 360).toFixed(1)} / 3` : `${n}`;
          el.classList.toggle('done', !!a);
        } else if (r.live.has(p.id)) {
          const v = r.live.get(p.id);
          if (type === 'steady') {
            const out = a && a.ms < limitMs;
            el.classList.toggle('out', !!out);
            el.classList.toggle('done', !!a && !out);
            av.style.transform = out ? 'rotate(180deg)' : `rotate(${(i % 2 ? 1 : -1) * Math.min(45, v)}deg)`;
            text = out ? `💥 ${(a.ms / 1000).toFixed(1)}s` : a ? '🏅' : v < 8 ? 'Smooth' : v < 16 ? 'Wobbly…' : 'Whoa!!';
          } else {
            text = `${Math.round(v)}%`;
            av.style.filter = `saturate(${0.2 + v / 125})`;
            el.style.setProperty('--ice', v / 100);
          }
        }
        const small = el.querySelector('small');
        if (small.textContent !== text) small.textContent = text;
      });
      const count = document.getElementById('acount');
      const here = players.filter((p) => p.connected);
      if (goal) {
        count.textContent = `${r.answers.size} / ${here.length} finished`;
        suggest((performance.now() - t0) / 1000);
      }
      else if (type === 'steady') {
        count.textContent = `${here.filter((p) => !(r.answers.has(p.id) && r.answers.get(p.id).ms < limitMs)).length} still balancing`;
        const sec = (performance.now() - t0) / 1000 - s.round.settleMs / 1000;
        if (sec >= 0) suggest(sec);
        else { document.getElementById('clown').textContent = '🍽️'; document.getElementById('joke').textContent = 'Get your plate flat…'; }
      }
      else {
        const sec = (performance.now() - t0) / 1000;
        count.textContent = 'Don’t laugh! 🤫';
        document.getElementById('clown').textContent = FUNNY[Math.floor(sec / 1.6) % FUNNY.length];
        const [one, two] = jokesFor(rid);
        const j = document.getElementById('joke');
        const show = sec < 2.8 ? '🥶 FREEZE! 🥶' : sec < 5.2 ? MISCHIEF[0][1] : sec < 7.4 ? one[0] : sec < 10.4 ? one.join(' ') : sec < 12.6 ? two[0] : two.join(' ');
        if (j.textContent !== show) j.textContent = show;
      }
    };
    const timer = setInterval(draw, 120);
    draw();
  }

  /* 🏁 The race track, seen from above: an oval, one lap from the line back to the line. Everyone has
     their own lane, but the same number of taps always puts you at the same point of the lap, so whoever
     looks ahead is ahead. The middle shows the live order. All sizes are in a 1120 × 600 drawing. */
  const TRACK = { w: 1120, h: 600, outer: 288, inner: 138, half: 262 }; // half: half the length of a straight
  const LANE_COLORS = ['#ff5d5d', '#4d9bff', '#ffd23f', '#3ddc84', '#c77dff', '#ff9f1c', '#ff8fc7', '#5ce1e6', '#c0e35b', '#f4f4f4'];
  // Where progress p (0 to 1, a bit more for the run-out after the finish) is on the lap, for a lane of radius rad.
  function lapPoint(p, rad) {
    const { w, h, outer, inner, half } = TRACK;
    const curve = (Math.PI * (outer + inner)) / 2;
    const lap = 4 * half + 2 * curve;
    let d = (((p % 1) + 1) % 1) * lap;
    const cx = w / 2;
    const cy = h / 2;
    if (d < half) return { x: cx + d, y: cy + rad, right: true };
    d -= half;
    if (d < curve) { const t = (d / curve) * Math.PI; return { x: cx + half + Math.sin(t) * rad, y: cy + Math.cos(t) * rad, right: t < Math.PI / 2 }; }
    d -= curve;
    if (d < 2 * half) return { x: cx + half - d, y: cy - rad, right: false };
    d -= 2 * half;
    if (d < curve) { const t = (d / curve) * Math.PI; return { x: cx - half - Math.sin(t) * rad, y: cy - Math.cos(t) * rad, right: t > Math.PI / 2 }; }
    return { x: cx - half + (d - curve), y: cy + rad, right: true };
  }
  function trackSvg(lanes) {
    const { w, h, outer, inner, half } = TRACK;
    const oval = (r, attrs) => `<rect x="${w / 2 - half - r}" y="${h / 2 - r}" width="${2 * (half + r)}" height="${2 * r}" rx="${r}" ${attrs}/>`;
    const step = (outer - inner) / lanes;
    const lines = Array.from({ length: lanes - 1 }, (_, i) => oval(inner + step * (i + 1), 'fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="2"')).join('');
    const size = (outer - inner) / 10;
    const checks = Array.from({ length: 20 }, (_, i) => `<rect x="${w / 2 - size + (i % 2) * size}" y="${h / 2 + inner + Math.floor(i / 2) * size}" width="${size}" height="${size}" fill="${(i + Math.floor(i / 2)) % 2 ? '#111' : '#fff'}"/>`).join('');
    return `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${oval(outer, 'fill="#b5633a" stroke="#fff" stroke-width="5"')}${lines}${oval(inner, 'fill="#1d6b3c" stroke="#fff" stroke-width="5"')}${checks}</svg>`;
  }
  // Finishers by time, then the rest by taps (in joining order while level).
  function raceOrder() {
    const { answers, steps } = room.round;
    const goal = GameEngine.CONFIG.raceTaps;
    const list = [...room.players.values()].map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, ms: answers.has(p.id) ? answers.get(p.id).ms : null, steps: steps.get(p.id) || 0 }));
    const key = (x) => (x.ms != null ? x.ms : 1e9 - x.steps);
    list.sort((x, y) => key(x) - key(y));
    for (const x of list) { x.place = list.findIndex((y) => key(y) === key(x)) + 1; x.p = x.ms != null ? 1 : Math.min(0.99, x.steps / goal); }
    return list;
  }
  const placeText = (n) => ['🥇', '🥈', '🥉'][n - 1] || `#${n}`;

  function startTrack(s) {
    const track = document.getElementById('track');
    const rid = s.round.id;
    const shown = new Map(); // playerId -> progress on screen, which glides towards the real progress
    let ids = '';
    let lanes = 1;
    let order = [];
    let lastOrder = 0;
    let lastSent = 0;
    let before = performance.now();
    const els = new Map();
    const layout = () => { // first drawing, or someone joined or left
      const players = [...room.players.values()];
      lanes = Math.max(3, Math.min(8, players.length)); // with more than 8 players, lanes are shared
      track.style.setProperty('--size', players.length <= 5 ? 64 : players.length <= 10 ? 54 : 44);
      track.innerHTML = `${trackSvg(lanes)}<div class="infield" id="infield"></div>
        ${players.map((p, i) => `<div class="runner" data-id="${esc(p.id)}" style="--c:${LANE_COLORS[i % LANE_COLORS.length]}"><span class="mount"><i>${room._racer(p.id)}</i></span><span class="rider">${esc(p.avatar)}</span><span class="tag">${esc(p.name)}</span><span class="crown"></span></div>`).join('')}`;
      els.clear();
      track.querySelectorAll('.runner').forEach((el, i) => els.set(el.dataset.id, { el, lane: i % lanes, color: LANE_COLORS[i % LANE_COLORS.length] }));
      lastOrder = 0;
    };
    const showOrder = () => {
      const rows = order.slice(0, 10);
      const started = order.some((x) => x.steps);
      document.getElementById('infield').innerHTML = `<ol class="${rows.length > 5 ? 'two' : ''}">${rows.map((x) => `
        <li class="${x.ms != null ? 'done' : ''}" style="--c:${els.get(x.id).color}"><b>${started ? placeText(x.place) : ''}</b><span>${esc(x.avatar)}</span><em>${esc(x.name)}</em><u><i style="width:${x.p * 100}%"></i></u><small>${x.ms != null ? `${(x.ms / 1000).toFixed(1)}s` : ''}</small></li>`).join('')}</ol>`;
      for (const x of order) {
        const crown = x.ms != null ? placeText(x.place) : started && x.place === 1 && x.steps ? '👑' : '';
        const el = els.get(x.id).el.querySelector('.crown');
        if (el.textContent !== crown) el.textContent = crown;
      }
    };
    const frame = (now) => {
      if (!track.isConnected || !room || !room.round || room.round.id !== rid) return;
      requestAnimationFrame(frame);
      const nowIds = [...room.players.keys()].join();
      if (nowIds !== ids) { ids = nowIds; layout(); }
      if (now - lastOrder > 250) { lastOrder = now; order = raceOrder(); showOrder(); }
      if (now - lastSent > 500) { // tell each phone its place
        lastSent = now;
        for (const x of order) { const c = conns.get(x.id); if (c && x.steps) { try { c.send({ t: 'race', roundId: rid, place: x.place }); } catch {} } }
      }
      const glide = 1 - Math.exp(-(now - before) / 160);
      before = now;
      const scale = track.clientWidth / TRACK.w;
      const gap = (TRACK.outer - TRACK.inner) / lanes;
      const live = raceOrder();
      live.forEach((x) => {
        const it = els.get(x.id);
        if (!it) return;
        // Finishers run on past the line, the winner furthest, so they don't pile up on it.
        const target = x.ms != null ? 1 + Math.max(0.02, 0.2 - 0.045 * (x.place - 1)) : x.p;
        const was = shown.get(x.id) ?? x.p;
        const p = was + (target - was) * glide;
        shown.set(x.id, p);
        // At the start they queue diagonally behind the line, so nobody is hidden; that evens out as they get going.
        const queue = 0.02 * it.lane * Math.max(0, 1 - Math.max(0, p) / 0.15);
        const at = lapPoint(p - queue, TRACK.outer - gap * (it.lane + 0.5));
        it.el.style.transform = `translate(${at.x * scale}px, ${at.y * scale}px) scale(${scale})`;
        it.el.style.zIndex = Math.round(at.y);
        it.el.classList.toggle('right', at.right);
        it.el.classList.toggle('moving', target - p > 0.003);
      });
    };
    requestAnimationFrame(frame);
  }

  const optBody = (r, o) => (r.type === 'memory' ? XG.tileRow(o) : r.type === 'puzzle' ? XG.piece(o) : `<span>${esc(o)}</span>`);
  let memTimer = null;

  function drawChoices(r, msLeft) {
    const isMath = r.type === 'math';
    const isMemory = r.type === 'memory';
    const q = document.getElementById('qbody');
    if (!q) return;
    q.innerHTML = `
      <div class="bar" style="margin-bottom:22px"><i class="js-bar"></i></div>
      <div class="q-text ${isMath ? 'math' : ''}" style="text-align:center;font-weight:900">${esc(isMemory ? 'Which row was it?' : r.question)}</div>
      ${r.type === 'tune' ? `<div class="notes">${soundOn ? '<span>🎵</span><span>🎶</span><span>🎵</span>' : '🔇 Turn the sound on to hear it!'}</div>` : ''}
      ${XG.promptVisual(r)}
      <div class="opts ${r.type === 'stroop' ? 'neutral' : r.type === 'puzzle' ? 'pieces' : ''}" style="margin-top:22px">${r.options.map((o, i) => `<div class="opt o${i} ${isMemory ? 'row-opt' : ''}"><span class="mk">${MARKERS[i]}</span>${optBody(r, o)}</div>`).join('')}</div>`;
    XG.setDeadline(msLeft, r.limitMs);
  }

  function updateActive(s) {
    if (XG.MOTION.includes(s.round.type)) return; // startMoves keeps it up to date
    if (s.round.type === 'race') {
      const n = s.players.filter((p) => p.connected).length;
      document.getElementById('acount').textContent = s.round.allIn ? '🏁 Everyone made it!' : `${s.answered.length} / ${n} finished`;
      return;
    }
    const done = new Set(s.answered);
    const el = document.getElementById('alist');
    if (!el) return;
    el.innerHTML = s.players.map((p) => chip(p, done.has(p.id) ? 'done' : '')).join('');
    const active = s.players.filter((p) => p.connected).length;
    document.getElementById('acount').textContent = s.round.allIn ? "✅ Everyone's in! Here comes the answer…" : `${done.size} / ${active} ${s.round.type === 'reaction' ? 'tapped' : 'answered'}`;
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
    const moved = r.type === 'race' || XG.MOTION.includes(r.type);
    if (r.type === 'reaction' || moved) {
      const rows = r.results.map((x, i) => {
        const val = moved ? XG.moveResult(r.type, x) : x.falseStart ? '💥 false start' : x.missed ? '😴 no tap' : `${x.ms} ms`;
        const pos = x.falseStart || x.missed ? '' : x.place ? ['🥇', '🥈', '🥉'][x.place - 1] || `#${x.place}` : i < 3 ? ['🥇', '🥈', '🥉'][i] : `#${i + 1}`;
        return `<li class="row" style="animation-delay:${i * 80}ms">
          <span class="pos">${pos}</span><span class="av">${esc(x.avatar)}</span><span class="nm">${esc(x.name)}${x.racer ? ` <span class="flip">${x.racer}</span>` : ''}</span>
          <span class="val">${val}</span>
          <span class="delta ${x.points > 0 ? 'pos-d' : x.points < 0 ? 'neg-d' : 'zero-d'}">${x.points > 0 ? '+' : ''}${fmt(x.points)}</span>
        </li>`;
      }).join('');
      left = `<h2>${r.type === 'race' ? '🏁 Race results' : moved ? `${TYPES[r.type].icon} ${TYPES[r.type].title}` : '⚡ Reaction times'}</h2><ol class="rlist">${rows}</ol>`;
    } else {
      const winners = r.results.filter((x) => x.correct);
      const fastest = winners[0];
      left = `
        ${r.era ? `<span class="era-badge">${esc(r.era.icon)} ${esc(r.era.label)}</span>` : ''}
        <h2>${TYPES[r.type].icon} ${esc(r.type === 'memory' ? (r.memory ? r.memory.reveal : 'The tiles were…') : r.song && r.song.by ? `${r.song.t}, ${r.song.by}` : r.question)}</h2>
        ${r.display ? `<div class="visual-small">${XG.promptVisual(r)}</div>` : ''}
        <div class="opts ${r.type === 'memory' ? 'col' : ''} ${r.type === 'stroop' ? 'neutral' : r.type === 'puzzle' ? 'pieces' : ''}" style="margin-top:12px">${r.options.map((o, i) => `
          <div class="opt reveal o${i} ${i === r.correct ? 'right' : 'wrong'} ${r.type === 'memory' ? 'row-opt' : ''}">
            <span class="count">${r.counts[i]}</span><span class="mk">${i === r.correct ? '✅' : MARKERS[i]}</span>${optBody(r, o)}
          </div>`).join('')}</div>
        <p class="answer-line">${fastest
          ? `⚡ Fastest: <b>${esc(fastest.avatar)} ${esc(fastest.name)}</b> in ${(fastest.ms / 1000).toFixed(1)}s`
          : '🙈 Nobody got that one!'}</p>
        <p class="muted" style="font-size:1.2rem">${winners.length} of ${r.results.length} got it right</p>`;
    }
    const last = r.number >= r.total;
    const won = roundWinners(r);
    const banner = won.length
      ? `🏆 ${won.length > 1 ? "It's a tie!" : 'Round winner:'} ${won.length <= 3 ? won.map((x) => `<b>${esc(x.avatar)} ${esc(x.name)}</b>`).join(' & ') : ''}`
      : '🙈 No winner this round!';
    app.innerHTML = `
      <div class="winner-banner ${won.length ? '' : 'none'}">${banner}</div>
      <div class="results">
        <section class="card">${left}</section>
        <section><h2>🏆 Leaderboard <span class="muted small">${r.practice ? 'just practice!' : `after round ${r.number} of ${r.total}`}</span></h2>${leaderboard(s.players, true)}</section>
      </div>`;
    setActions(`
      <button class="btn" id="pauseBtn">⏸ Pause</button>
      <button class="btn ${last ? 'primary' : 'go'}" data-primary>${r.practice ? 'Back to lobby' : last ? 'Final results 🏆' : 'Next round ▶'} <span id="autoCd" class="auto-cd"></span></button>`,
      () => { stopAuto(); act.next(); });
    const pauseBtn = document.getElementById('pauseBtn');
    const secs = r.practice ? 0 : autoNextSec(); // after practice, take your time
    if (!secs) { pauseBtn.remove(); return; }
    autoPaused = false;
    autoLeft = secs;
    const show = () => {
      const cd = document.getElementById('autoCd');
      if (cd) cd.textContent = autoPaused ? '' : `${autoLeft}`;
    };
    show();
    autoTimer = setInterval(() => {
      if (autoPaused) return;
      autoLeft--;
      show();
      if (autoLeft <= 0) { stopAuto(); act.next(); }
    }, 1000);
    pauseBtn.onclick = () => {
      autoPaused = !autoPaused;
      pauseBtn.textContent = autoPaused ? '▶ Resume' : '⏸ Pause';
      show();
    };
  }

  /* ------------------------------------------------------------- final --- */

  function drawFinal(s) {
    const top = s.players.slice(0, 3);
    const roasted = lastPlace(s);
    const order = [1, 0, 2].filter((i) => top[i]);
    app.innerHTML = `
      <div class="center"><h1 style="font-size:3rem">🏅 Christmas Olympics Medal Ceremony 🏅</h1></div>
      <div class="podium">${order.map((i) => {
        const p = top[i];
        return `<div class="pod p${i + 1}"><div class="av">${esc(p.avatar)}</div><div class="nm">${esc(p.name)}</div><div class="sc">${fmt(p.score)} pts</div><div class="stand">${i + 1}</div></div>`;
      }).join('')}</div>
      ${roasted.length ? `<div class="card roast" style="animation-delay:${roastAt - Date.now()}ms"><b>🔥 A special mention for last place: ${roasted.length <= 3 ? roasted.map((p) => `${esc(p.avatar)} ${esc(p.name)}`).join(' & ') : `${roasted.length} of you`}</b><p>“${esc(roast)}”</p></div>` : ''}
      ${s.players.length > 3 ? `<div class="final-rest">${leaderboard(s.players.slice(3), false)}</div>` : ''}
      <p class="center muted" style="margin-top:20px;font-size:1.2rem">Merry Christmas! 🎅🎄</p>`;
    setActions(`
      <button class="btn" id="toLobby">Back to lobby</button>
      <button class="btn go" data-primary>Play again 🔁</button>`, () => act.start());
    document.getElementById('toLobby').onclick = () => act.lobby();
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
  if (!restoreRoom()) newRoom();
})();
