/* Reads the phone's movement sensors for the motion games.
   The detectors are plain functions of sensor samples, so test/engine.test.js can feed them pretend movement.
   A sample is { t: ms, g: [x,y,z] acceleration with gravity, a: [x,y,z] without gravity (or null), w: [x,y,z] turning speed in degrees/s (or null) }.
   To make a game easier or harder, change TUNE. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(null);
  else root.XG_MOTION = factory(root);
})(typeof self !== 'undefined' ? self : this, function (win) {
  'use strict';
  const TUNE = {
    shakeForce: 8,       // m/s² for a movement to count as a shake (lower = gentler shakes count)
    shakeGapMs: 90,      // the soonest the next shake can count
    tiltStart: 35,       // Steady Waiter: degrees of tilt allowed at the start…
    tiltEnd: 12,         // …shrinking to this by the end
    freezeMelt: 0.05,    // Freeze: how fast moving melts you (higher = stricter)
  };
  const len = (v) => Math.hypot(v[0], v[1], v[2]);
  const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

  // Smooths gravity (so bumps don't look like tilting) and works out what's left when a phone doesn't say.
  function base() {
    let g = null;
    let last = null;
    return (s) => {
      const dt = last == null ? 0 : clamp(s.t - last, 0, 100);
      last = s.t;
      const k = g ? 1 - Math.exp(-dt / 150) : 1;
      g = g ? g.map((x, i) => x + (s.g[i] - x) * k) : [...s.g];
      return { dt: dt / 1000, g, a: s.a || s.g.map((x, i) => x - g[i]) };
    };
  }

  // Counts shakes: a strong push, then a strong push the other way, and so on.
  function shake() {
    const read = base();
    let n = 0; let dir = null; let at = -1e9;
    return (s) => {
      const { a } = read(s);
      const f = len(a);
      if (f >= TUNE.shakeForce && s.t - at >= TUNE.shakeGapMs && (!dir || dot(a, dir) / f < -0.3)) { n++; at = s.t; dir = a.map((x) => x / f); }
      return n;
    };
  }

  // Degrees turned. Adds up turning as a direction, so wiggling back and forth cancels itself out.
  function spin() {
    const read = base();
    const sum = [0, 0, 0];
    let best = 0;
    return (s) => {
      const { dt } = read(s);
      if (s.w) for (let i = 0; i < 3; i++) sum[i] += s.w[i] * dt;
      best = Math.max(best, len(sum));
      return Math.round(best);
    };
  }

  // Degrees away from lying flat.
  function tilt() {
    const read = base();
    return (s) => { const { g } = read(s); return Math.acos(clamp(Math.abs(g[2]) / (len(g) || 1), 0, 1)) * 180 / Math.PI; };
  }
  const allowedTilt = (part) => TUNE.tiltStart + (TUNE.tiltEnd - TUNE.tiltStart) * clamp(part, 0, 1);

  // Freeze: 100 is a perfect statue; it only goes down. `up` is false while the phone isn't held upright
  // (lying on a table would be cheating), which melts you too.
  function still() {
    const read = base();
    let moved = 0;
    return (s) => {
      const { dt, g, a } = read(s);
      const up = Math.abs(g[2]) / (len(g) || 1) < 0.8;
      moved += (len(a) + (s.w ? len(s.w) / 60 : 0) + (up ? 0 : 3)) * dt;
      return { up, value: Math.round(1000 * Math.exp(-moved * TUNE.freezeMelt)) / 10 };
    };
  }

  /* ---- the real sensors (only in a browser) ---- */

  const live = { ok: false, answer: null, supported: false };
  const listeners = new Set();
  if (win) {
    const DME = win.DeviceMotionEvent;
    live.supported = !!DME;
    const vec = (o, keys) => (o && o[keys[0]] != null ? keys.map((k) => o[k] || 0) : null);
    const onMotion = (e) => {
      const g = vec(e.accelerationIncludingGravity, ['x', 'y', 'z']);
      if (!g || !len(g)) return; // a laptop, or no sensor
      if (!live.ok) { live.ok = true; if (live.onReady) live.onReady(); }
      const s = { t: performance.now(), g, a: vec(e.acceleration, ['x', 'y', 'z']), w: vec(e.rotationRate, ['alpha', 'beta', 'gamma']) };
      for (const fn of listeners) fn(s);
    };
    const attach = () => { win.removeEventListener('devicemotion', onMotion); win.addEventListener('devicemotion', onMotion); };
    // iPhones show an Allow / Don't Allow question, and only if this is called straight from a tap.
    live.ask = () => {
      if (!DME) return Promise.resolve('unsupported');
      if (typeof DME.requestPermission !== 'function') { attach(); return Promise.resolve('granted'); }
      let p;
      try { p = DME.requestPermission(); } catch (e) { p = Promise.reject(e); }
      return p.then((r) => { live.answer = r; if (r === 'granted') attach(); return r; }, () => 'not-asked');
    };
    live.listen = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
    live.ask(); // phones that don't need asking, or have already said yes
  }
  return { TUNE, shake, spin, tilt, allowedTilt, still, live };
});
