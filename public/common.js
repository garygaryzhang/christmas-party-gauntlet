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

  /* WebSocket with automatic reconnect. Phones drop connections when the screen locks or the
     browser goes to the background, so we reconnect on close and whenever the page is shown again. */
  function connect({ onOpen, onMessage }) {
    let ws = null;
    let retry = 0;
    let timer = null;
    const net = document.getElementById('net');
    const show = (on) => net && net.classList.toggle('hidden', !on);

    function open() {
      clearTimeout(timer);
      if (ws && ws.readyState <= 1) return;
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      ws = new WebSocket(`${proto}://${location.host}/ws`);
      ws.onopen = () => { retry = 0; show(false); onOpen(); };
      ws.onmessage = (e) => {
        let m;
        try { m = JSON.parse(e.data); } catch { return; }
        onMessage(m);
      };
      ws.onclose = () => {
        show(true);
        timer = setTimeout(open, Math.min(4000, 400 * 2 ** retry++));
      };
      ws.onerror = () => { try { ws.close(); } catch {} };
    }
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') open(); });
    window.addEventListener('pageshow', open);
    window.addEventListener('online', open);
    open();
    return {
      send(obj) {
        if (ws && ws.readyState === 1) { ws.send(JSON.stringify(obj)); return true; }
        return false;
      },
      get open() { return !!ws && ws.readyState === 1; },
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

  return { esc, fmt, MARKERS, TYPES, connect, setDeadline, onSecond: (fn) => secListeners.push(fn) };
})();
