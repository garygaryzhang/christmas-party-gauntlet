/* My Songs: the host's own music files, for Name That Tune. Everything stays on this device (in the browser's
   storage): nothing is uploaded. For each file we read the title, find the liveliest 30 seconds and keep only that. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(null);
  else root.XG_SONGS = factory(root);
})(typeof self !== 'undefined' ? self : this, function (win) {
  'use strict';
  const RATE = 32000;
  const CLIP_SECS = 30;

  // "Billie Jean (2012 Remaster)" -> "Billie Jean"
  function cleanTitle(t) {
    const out = String(t || '')
      .replace(/\s*[([][^)\]]*\b(remaster(ed)?|feat|ft|featuring|official|video|audio|lyrics?|version|edit|mix|mono|stereo|live|explicit|clean|from|bonus|hd|hq)\b[^)\]]*[)\]]/gi, '')
      .replace(/\s+-\s+[^-]*\b(remaster(ed)?|version|edit|mix|mono|stereo|live|from)\b.*$/i, '')
      .replace(/\s+/g, ' ').trim();
    return (out || String(t || '').trim()).slice(0, 60);
  }
  // "03 - Queen - We Will Rock You.mp3" -> { by: 'Queen', t: 'We Will Rock You' }
  function fromFileName(name) {
    const base = name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' ').replace(/^\d{1,2}(-\d{1,2})?\s*[.)-]\s+|^0\d\s+|^\d-\d\d\s+/, '').trim();
    const parts = base.split(/\s+[-–]\s+/);
    return parts.length > 1 && cleanTitle(base) === base ? { by: parts[0], t: cleanTitle(parts.slice(1).join(' - ')) } : { by: '', t: cleanTitle(base) };
  }

  // Title and artist from inside the file: ID3 (mp3) or iTunes-style tags (m4a).
  function readTags(b) {
    const ascii = (i, n) => String.fromCharCode(...b.subarray(i, i + n));
    const u32 = (i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
    const safe = (i) => (b[i] << 21) | (b[i + 1] << 14) | (b[i + 2] << 7) | b[i + 3];
    const out = { t: '', by: '' };
    const tidy = (s) => s.replace(/\0[\s\S]*$/, '').trim();
    if (ascii(0, 3) === 'ID3') {
      const v = b[3];
      const end = Math.min(b.length, 10 + safe(6));
      let i = 10;
      if (b[5] & 0x40) i += v === 4 ? safe(10) : u32(10) + 4;
      const [idLen, head] = v === 2 ? [3, 6] : [4, 10];
      while (i + head < end && b[i]) {
        const id = ascii(i, idLen);
        const size = v === 2 ? (b[i + 3] << 16) | (b[i + 4] << 8) | b[i + 5] : v === 4 ? safe(i + 4) : u32(i + 4);
        if (size <= 0 || i + head + size > end) break;
        const key = { TIT2: 't', TT2: 't', TPE1: 'by', TP1: 'by' }[id];
        if (key) {
          const body = b.subarray(i + head + 1, i + head + size);
          const enc = b[i + head];
          const label = enc === 1 ? (body[0] === 0xfe ? 'utf-16be' : 'utf-16le') : enc === 2 ? 'utf-16be' : enc === 3 ? 'utf-8' : 'windows-1252';
          out[key] = tidy(new TextDecoder(label).decode(body));
        }
        i += head + size;
      }
    } else if (ascii(4, 4) === 'ftyp') {
      for (let i = 8; i < b.length - 24; i++) {
        if (b[i] !== 0xa9) continue;
        const key = { nam: 't', ART: 'by' }[ascii(i + 1, 3)];
        if (key && !out[key] && ascii(i + 8, 4) === 'data') out[key] = tidy(new TextDecoder().decode(b.subarray(i + 20, Math.min(b.length, i + 4 + u32(i + 4)))));
      }
    }
    return out;
  }

  // Where to start: the loudest stretch, which is usually a chorus. Skips the intro and the very end.
  function bestStart(x, rate, secs = CLIP_SECS) {
    const total = Math.floor(x.length / rate);
    if (total <= secs) return 0;
    const power = Array.from({ length: total }, (_, s) => { let e = 0; for (let i = s * rate; i < (s + 1) * rate; i += 7) e += x[i] * x[i]; return e; });
    const from = Math.min(Math.floor(total * 0.12), total - secs);
    const to = Math.max(from, Math.min(Math.floor(total * 0.8), total - secs));
    let best = from; let bestSum = -1;
    for (let s = from; s <= to; s++) { let sum = 0; for (let k = 0; k < secs; k++) sum += power[s + k]; if (sum > bestSum * 1.02) { best = s; bestSum = sum; } }
    return best;
  }
  function toWav(x, rate) {
    const v = new DataView(new ArrayBuffer(44 + x.length * 2));
    const str = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    str(0, 'RIFF'); v.setUint32(4, 36 + x.length * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, x.length * 2, true);
    for (let i = 0; i < x.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 32767, true);
    return v.buffer;
  }
  const api = { cleanTitle, fromFileName, readTags, bestStart, toWav, CLIP_SECS };
  if (!win) return api;

  /* ---- storage and importing (only in a browser) ---- */

  let dbp = null;
  const db = () => (dbp = dbp || new Promise((ok, fail) => {
    const r = win.indexedDB.open('xg-songs', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('songs', { keyPath: 'id' }); r.result.createObjectStore('audio'); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { dbp = null; fail(r.error); };
  }));
  const run = async (mode, fn) => {
    const tx = (await db()).transaction(['songs', 'audio'], mode);
    const req = fn(tx.objectStore('songs'), tx.objectStore('audio'));
    return new Promise((ok, fail) => { tx.oncomplete = () => ok(req.result); tx.onerror = tx.onabort = () => fail(tx.error || new Error('storage')); });
  };
  api.list = []; // [{ id, t, by, at }]
  api.load = async () => { api.list = (await run('readonly', (s) => s.getAll())).sort((a, b) => a.at - b.at); return api.list; };
  api.data = async (id) => { const d = await run('readonly', (s, a) => a.get(id)); if (!d) throw new Error('song is gone'); return d; };
  api.remove = async (id) => { await run('readwrite', (s, a) => { a.delete(id); return s.delete(id); }); return api.load(); };
  api.rename = async (id, t) => {
    const song = api.list.find((s) => s.id === id);
    if (song && t.trim()) await run('readwrite', (s) => s.put({ ...song, t: t.trim().slice(0, 60) }));
    return api.load();
  };
  // Adds one file. Throws if it can't be played (songs downloaded inside Spotify or Apple Music are locked).
  api.add = async (file) => {
    const data = await file.arrayBuffer();
    const tags = readTags(new Uint8Array(data)); // before decoding, which empties `data`
    const name = fromFileName(file.name);
    const t = cleanTitle(tags.t) || name.t;
    if (api.list.some((s) => s.t.toLowerCase() === t.toLowerCase())) return 'already';
    const Offline = win.OfflineAudioContext || win.webkitOfflineAudioContext;
    const buf = await new Promise((ok, fail) => { const p = new Offline(1, 1, RATE).decodeAudioData(data, ok, fail); if (p && p.catch) p.catch(fail); });
    const n = buf.numberOfChannels;
    const mono = new Float32Array(buf.length);
    for (let c = 0; c < n; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) mono[i] += d[i] / n; }
    const rate = buf.sampleRate;
    const start = bestStart(mono, rate) * rate;
    const clip = mono.slice(start, start + CLIP_SECS * rate);
    let peak = 0.01;
    for (const v of clip) if (Math.abs(v) > peak) peak = Math.abs(v);
    const fade = Math.min(rate, clip.length / 4) | 0;
    for (let i = 0; i < clip.length; i++) clip[i] *= (0.85 / peak) * Math.min(1, i / (fade / 3), (clip.length - i) / fade);
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    const id = Math.random().toString(36).slice(2, 12);
    await run('readwrite', (s, a) => { a.put(toWav(clip, rate), id); return s.put({ id, t, by: tags.by || name.by, at: Date.now() }); });
    await api.load();
    return 'added';
  };
  return api;
});
