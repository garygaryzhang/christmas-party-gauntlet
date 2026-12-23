// Shared helpers for the host screen and the player phones.
window.XG = (() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => Number(n || 0).toLocaleString('en-US');
  const MARKERS = ['🎁', '🎄', '⭐', '❄️'];
  const TYPES = window.XG_ROUNDS;

  /* ------------------------------------------------------------------------
   * Networking. There is no game server: the host's browser runs the game and every
   * phone opens a direct WebRTC data channel to it. PeerJS's free public broker is only
   * used to introduce the devices to each other (by room code).
   * For local testing you can point at your own broker: ?peerhost=localhost&peerport=9000
   * ---------------------------------------------------------------------- */
  const PEER_PREFIX = 'xmas-olympics-v1-';
  const hostPeerId = (code) => PEER_PREFIX + code;
  function peerOptions() {
    const q = new URLSearchParams(location.search);
    const o = { debug: 0 };
    if (q.get('peerhost')) {
      o.host = q.get('peerhost');
      o.port = Number(q.get('peerport')) || 9000;
      o.path = q.get('peerpath') || '/';
      o.secure = q.get('peersecure') === '1';
    }
    return o;
  }
  function netBanner(on, text) {
    const net = document.getElementById('net');
    if (!net) return;
    if (text) net.textContent = text;
    net.classList.toggle('hidden', !on);
  }

  /* A phone's link to the host. Phones lose connections when the screen locks or the
     browser goes to the background, so this keeps rebuilding the link until it works,
     and gives up (onLost) only when the room really seems gone. */
  function playerLink({ onOpen, onMessage, onLost }) {
    let peer = null;
    let conn = null;
    let code = null;
    let everOpened = false;
    let failingSince = 0;
    let retryTimer = null;
    let lastSeen = 0;

    function teardown() {
      clearTimeout(retryTimer); retryTimer = null;
      const c = conn; const p = peer;
      conn = null; peer = null;
      try { c && c.close(); } catch {}
      try { p && p.destroy(); } catch {}
    }

    function lost(message) {
      teardown();
      code = null;
      netBanner(false);
      onLost(message);
    }

    function fail() {
      if (!code || retryTimer) return;
      netBanner(true, 'Reconnecting…');
      if (!failingSince) failingSince = Date.now();
      const failingFor = Date.now() - failingSince;
      if (!everOpened && failingFor > 20000) return lost("Couldn't reach that room. Check the code and your internet.");
      if (everOpened && failingFor > 120000) return lost('Lost the room. Ask the host for the code and join again.');
      retryTimer = setTimeout(() => { retryTimer = null; build(); }, 1500);
    }

    function build() {
      const want = code;
      teardown();
      if (!want) return;
      const p = (peer = new Peer(peerOptions()));
      const connectTimeout = setTimeout(() => { if (p === peer && !(conn && conn.open)) fail(); }, 12000);
      p.on('open', () => {
        if (p !== peer) return;
        const c = (conn = p.connect(hostPeerId(want), { reliable: true, serialization: 'json' }));
        c.on('open', () => {
          if (c !== conn) return;
          clearTimeout(connectTimeout);
          everOpened = true; failingSince = 0; lastSeen = Date.now();
          netBanner(false);
          onOpen();
        });
        c.on('data', (m) => {
          if (c !== conn || !m || typeof m !== 'object') return;
          lastSeen = Date.now();
          if (m.t === 'ping') { try { c.send({ t: 'pong' }); } catch {} return; }
          onMessage(m);
        });
        c.on('close', () => { if (c === conn) fail(); });
        c.on('error', () => { if (c === conn) fail(); });
      });
      p.on('error', (err) => {
        if (p !== peer) return;
        if (err.type === 'peer-unavailable' && !everOpened) { clearTimeout(connectTimeout); return lost('No room with that code. Check the big screen!'); }
        fail();
      });
      p.on('disconnected', () => { if (p === peer && !(conn && conn.open)) fail(); });
    }

    // The host pings every few seconds; silence means the link is dead even if nobody said so.
    setInterval(() => { if (conn && conn.open && Date.now() - lastSeen > 12000) { try { conn.close(); } catch {} fail(); } }, 3000);
    const wake = () => { if (code && !(conn && conn.open)) { clearTimeout(retryTimer); retryTimer = null; build(); } };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') wake(); });
    window.addEventListener('online', wake);

    return {
      connect(c) { code = c; everOpened = false; failingSince = 0; build(); },
      disconnect() { teardown(); code = null; netBanner(false); },
      send(obj) {
        if (conn && conn.open) { try { conn.send(obj); return true; } catch {} }
        return false;
      },
      get connected() { return !!(conn && conn.open); },
    };
  }

  /* ------------------------------------------------------------------------
   * Mahjong tiles, drawn as SVG (the Unicode tile characters don't show up on most phones).
   * Ids: d1-d9 dots, b1-b9 bamboo, c1-c9 characters, wE wS wW wN winds, dr dg dw dragons.
   * ---------------------------------------------------------------------- */
  const CJK = 'font-family="PingFang SC,Hiragino Sans GB,Noto Sans CJK SC,Microsoft YaHei,sans-serif" font-weight="700" text-anchor="middle" dominant-baseline="central"';
  const CN_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const DOTS = {
    1: [[30, 42]], 2: [[30, 22], [30, 62]], 3: [[15, 17], [30, 42], [45, 67]],
    4: [[18, 24], [42, 24], [18, 60], [42, 60]], 5: [[17, 20], [43, 20], [30, 42], [17, 64], [43, 64]],
    6: [[19, 17], [41, 17], [19, 42], [41, 42], [19, 67], [41, 67]],
    7: [[13, 13], [30, 21], [47, 29], [19, 50], [41, 50], [19, 69], [41, 69]],
    8: [[19, 13], [41, 13], [19, 32], [41, 32], [19, 52], [41, 52], [19, 71], [41, 71]],
    9: [[15, 18], [30, 18], [45, 18], [15, 42], [30, 42], [45, 42], [15, 66], [30, 66], [45, 66]],
  };
  const STICKS = {
    2: [[30, 24], [30, 60]], 3: [[30, 24], [18, 60], [42, 60]], 4: [[18, 24], [42, 24], [18, 60], [42, 60]],
    5: [[15, 24], [45, 24], [30, 42], [15, 60], [45, 60]], 6: [[15, 24], [30, 24], [45, 24], [15, 60], [30, 60], [45, 60]],
    7: [[30, 14], [15, 42], [30, 42], [45, 42], [15, 68], [30, 68], [45, 68]],
    8: [[12, 24], [24, 24], [36, 24], [48, 24], [12, 60], [24, 60], [36, 60], [48, 60]],
    9: [[15, 16], [30, 16], [45, 16], [15, 42], [30, 42], [45, 42], [15, 68], [30, 68], [45, 68]],
  };
  const DOT_COLORS = ['#1d4e89', '#1f8a4c', '#c1121f'];

  function tileFace(id) {
    const suit = id[0];
    const n = Number(id[1]);
    if (suit === 'd' && n) {
      const r = n === 1 ? 15 : n <= 4 ? 9.5 : n <= 6 ? 8.5 : 7;
      return DOTS[n].map(([x, y], i) => {
        const c = n === 1 ? '#c1121f' : DOT_COLORS[(i + (n % 3)) % 3];
        return `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/><circle cx="${x}" cy="${y}" r="${r * 0.62}" fill="#fdfaf2"/><circle cx="${x}" cy="${y}" r="${r * 0.32}" fill="${c}"/>`;
      }).join('');
    }
    if (suit === 'b' && n) {
      if (n === 1) {
        return '<rect x="25" y="10" width="10" height="64" rx="5" fill="#1f8a4c"/><rect x="25" y="30" width="10" height="3" fill="#fdfaf2"/><rect x="25" y="52" width="10" height="3" fill="#fdfaf2"/><circle cx="30" cy="12" r="7" fill="#c1121f"/>';
      }
      const h = n >= 7 ? 18 : 26;
      return STICKS[n].map(([x, y], i) => {
        const c = (n === 5 || n === 9) && i === Math.floor(n / 2) ? '#c1121f' : (n === 7 && i === 0 ? '#c1121f' : '#1f8a4c');
        return `<rect x="${x - 3.5}" y="${y - h / 2}" width="7" height="${h}" rx="3.5" fill="${c}"/><rect x="${x - 3.5}" y="${y - 1}" width="7" height="2" fill="#fdfaf2"/>`;
      }).join('');
    }
    if (suit === 'c' && n) {
      return `<text x="30" y="27" font-size="25" fill="#1d3557" ${CJK}>${CN_NUM[n - 1]}</text><text x="30" y="61" font-size="29" fill="#c1121f" ${CJK}>萬</text>`;
    }
    const honor = { wE: ['東', '#1d3557'], wS: ['南', '#1d3557'], wW: ['西', '#1d3557'], wN: ['北', '#1d3557'], dr: ['中', '#c1121f'], dg: ['發', '#1f8a4c'] }[id];
    if (honor) return `<text x="30" y="43" font-size="38" fill="${honor[1]}" ${CJK}>${honor[0]}</text>`;
    if (id === 'dw') return '<rect x="13" y="16" width="34" height="52" rx="4" fill="none" stroke="#1d4e89" stroke-width="4"/><rect x="19" y="22" width="22" height="40" rx="2" fill="none" stroke="#1d4e89" stroke-width="2"/>';
    return '';
  }
  const MAHJONG_BACK = '<rect x="2" y="8" width="56" height="78" rx="8" fill="#1f7a5a"/><rect x="2" y="2" width="56" height="80" rx="8" fill="#fdfaf2" stroke="#d8d0bb" stroke-width="1.5"/>';
  const CARD_BACK = '<rect x="2" y="5" width="56" height="81" rx="8" fill="#0004"/><rect x="2" y="2" width="56" height="80" rx="8" fill="#ffffff" stroke="#cfd6e0" stroke-width="1.5"/>';
  const SANS = 'text-anchor="middle" dominant-baseline="central" font-family="-apple-system,system-ui,sans-serif" font-weight="800"';
  // Memory items: Mahjong tiles, or "e:<emoji>", "n:<digit>", "k:<rank><suit>" (playing card).
  function tileSvg(id) {
    let face;
    let back = CARD_BACK;
    if (id.startsWith('e:')) face = `<text x="30" y="44" font-size="38" text-anchor="middle" dominant-baseline="central">${esc(id.slice(2))}</text>`;
    else if (id.startsWith('n:')) face = `<text x="30" y="44" font-size="50" fill="#1d3557" ${SANS}>${esc(id.slice(2))}</text>`;
    else if (id.startsWith('k:')) {
      const rank = id.slice(2, -1);
      const suit = id.slice(-1);
      const c = suit === '♥' || suit === '♦' ? '#d62828' : '#1b1b1b';
      face = `<text x="${rank === '10' ? 15 : 13}" y="15" font-size="${rank === '10' ? 15 : 17}" fill="${c}" ${SANS}>${esc(rank)}</text>`
        + `<text x="13" y="31" font-size="13" fill="${c}" ${SANS}>${suit}</text>`
        + `<text x="33" y="54" font-size="38" fill="${c}" ${SANS}>${suit}</text>`;
    } else { back = MAHJONG_BACK; face = tileFace(id); }
    return `<svg viewBox="0 0 60 88" aria-hidden="true">${back}<g transform="translate(0,-1)">${face}</g></svg>`;
  }
  const tileRow = (ids, cls = '') => `<span class="tiles ${cls}">${ids.map((t) => `<span class="tile">${tileSvg(t)}</span>`).join('')}</span>`;

  /* Picture Puzzle pieces. "g:<shape>:<color>:<count>" is a gift tag with 1-3 shapes on it;
     "q:<9 letters>" is a 3×3 patch of quilt, one letter per colored square. No red/green pairs, for color-blind players. */
  const PZ_COLORS = { r: '#d62839', b: '#2563c9', y: '#f5b81f', w: '#ffffff' };
  const PZ_SHAPES = {
    star: '<path d="M0-16 4.7-5.2 16-4.6 7.2 2.8 10.2 14 0 7.6-10.2 14-7.2 2.8-16-4.6-4.7-5.2Z"/>',
    tree: '<path d="M0-17 11-3H6L14 9H3v7h-6V9h-11L-6-3h-5Z"/>',
    ball: '<circle cy="2" r="13"/><rect x="-4" y="-17" width="8" height="6" rx="1.5"/>',
    heart: '<path d="M0 14C-22-1-15-15-7.500-15-3-15 0-11 0-9 0-11 3-15 7.500-15 15-15 22-1 0 14Z"/>',
    bell: '<path d="M0-15c8 0 10 7 10 14l4 8h-28l4-8c0-7 2-14 10-14Z"/><circle cy="11" r="4"/>',
    candy: '<path d="M-13 0-5-8H5L13 0 5 8H-5Z"/><path d="M-11 0-18-8v16ZM11 0l7-8v16Z"/>',
  };
  function piece(id) {
    const [kind, a, c, n] = id.split(':');
    if (kind === 'q') return `<span class="piece quilt">${[...a].map((x) => `<i style="background:${PZ_COLORS[x]}"></i>`).join('')}</span>`;
    const at = { 1: [[30, 30, 1.35]], 2: [[19, 21, 0.85], [41, 40, 0.85]], 3: [[30, 17, 0.72], [17, 42, 0.72], [43, 42, 0.72]] }[n];
    return `<span class="piece"><svg viewBox="0 0 60 60" aria-hidden="true" fill="${PZ_COLORS[c]}" stroke="#0003" stroke-width="1">${at.map(([x, y, k]) => `<g transform="translate(${x} ${y}) scale(${k})">${PZ_SHAPES[a]}</g>`).join('')}</svg></span>`;
  }

  /* The picture part of a brain-game question (the colored word, the emoji scatter, the pattern). */
  function promptVisual(r) {
    const d = r.display;
    if (!d) return '';
    if (r.type === 'stroop') return `<div class="stroop" style="color:${esc(d.ink)}">${esc(d.word)}</div><p class="stroop-hint">Ignore the word. Tap the color you see.</p>`;
    if (r.type === 'count') return `<div class="scene">${d.items.map((it) => `<span style="left:${it.x}%;top:${it.y}%;transform:translate(-50%,-50%) rotate(${it.r}deg)">${esc(it.e)}</span>`).join('')}</div>`;
    if (r.type === 'puzzle') return `<div class="pz pz-${d.kind}">${d.cells.map((c) => (c ? piece(c) : '<span class="piece ask">?</span>')).join('')}</div>`;
    return '';
  }

  /* Countdown timers: any element with .js-cd shows seconds left, .js-bar shrinks to zero. */
  let deadline = null;
  let total = 1;
  let lastSec = null;
  const secListeners = [];
  function setDeadline(msLeft, totalMs) {
    deadline = msLeft == null ? null : performance.now() + msLeft;
    total = totalMs || msLeft || 1;
    lastSec = null;
    tick();
  }
  function tick() {
    if (deadline == null) return;
    const left = Math.max(0, deadline - performance.now());
    const sec = Math.ceil(left / 1000);
    document.querySelectorAll('.js-cd').forEach((el) => { if (el.textContent !== String(sec)) el.textContent = sec; });
    document.querySelectorAll('.js-bar').forEach((el) => { el.style.transform = `scaleX(${Math.min(1, left / total)})`; });
    if (sec !== lastSec) { lastSec = sec; secListeners.forEach((fn) => fn(sec)); }
  }
  setInterval(tick, 100);

  // How someone did in a "move your phone" round (or the race), in words.
  const secs = (ms) => `${(ms / 1000).toFixed(1)} s`;
  function moveResult(type, x) {
    if (x.missed) return type === 'race' ? '😴 no taps' : '😴 didn’t play';
    if (type === 'steady') return x.full ? '🏅 all the way' : secs(x.ms);
    if (type === 'freeze') return `${x.v}% statue`;
    if (x.ms != null) return secs(x.ms);
    return type === 'spin' ? `${(x.steps / 360).toFixed(1)} turns` : `${x.steps} ${type === 'shake' ? 'shakes' : 'taps'}`;
  }
  const MOTION = ['steady', 'shake', 'freeze', 'spin'];
  const roundLabel = (r) => (r.practice ? 'Practice' : `Round ${r.number} of ${r.total}`);

  return { esc, fmt, moveResult, MOTION, roundLabel, MARKERS, TYPES, tileRow, piece, promptVisual, hostPeerId, peerOptions, netBanner, playerLink, setDeadline, onSecond: (fn) => secListeners.push(fn) };
})();
