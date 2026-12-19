// Shared helpers for the host screen and the player phones.
window.XG = (() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => Number(n || 0).toLocaleString('en-US');
  const MARKERS = ['🎁', '🎄', '⭐', '❄️'];
  const TYPES = {
    reaction: { icon: '⚡', title: 'Reaction Round', rules: 'Wait for your screen to turn <b>GREEN</b>, then tap as fast as you can. Tap too early and you lose points!' },
    math: { icon: '🧮', title: 'Quick Math', rules: 'Solve it in your head. The fastest correct answer scores the most.' },
    trivia: { icon: '🎄', title: 'Christmas Trivia', rules: 'Pick the right answer. The faster you answer, the more you score.' },
  };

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

  return { esc, fmt, MARKERS, TYPES, hostPeerId, peerOptions, netBanner, playerLink, setDeadline, onSecond: (fn) => secListeners.push(fn) };
})();
