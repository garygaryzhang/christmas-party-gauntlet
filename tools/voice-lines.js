// Prints every line the voice needs, as JSON: [{ key, text }]. Used by tools/make_voice.py.
'use strict';
const fs = require('fs');
const path = require('path');
const V = require('../public/voice.js');
const E = require('../public/engine.js');
const ROUNDS = require('../public/rounds.js');
const TRIVIA = require('../public/questions.js');

const texts = [...TRIVIA.map((q) => q.q), ...[...E.ERAS, ...E.PLACES].flatMap((e) => e.questions.map((q) => q.q))];
const lines = V.allKeys(texts).map((key) => ({ key, text: V.speakText(key) }));

// Round introductions: the same words as on screen.
const plain = (html) => html.replace(/<[^>]+>/g, '');
const intro = (r, rules) => lines.push({ key: V.introKey(r), text: `${ROUNDS[r.type].title}. ${plain(rules)}` });
for (const type of E.ROUND_TYPES) if (!['timemachine', 'places', 'memory'].includes(type)) intro({ type }, ROUNDS[type].rules);
for (const era of E.ERAS) intro({ type: 'timemachine', era }, `The ${era.label.replace(/\s*–\s*/, ' to ')}. ${era.who}`);
for (const place of E.PLACES) intro({ type: 'places', era: place }, `${place.label}. ${place.who}`);
for (const [id, k] of Object.entries(E.MEMORY_KINDS)) intro({ type: 'memory', memory: { id } }, k.rules);

// Players' names.
const seen = new Set();
for (const entry of fs.readFileSync(path.join(__dirname, 'names.txt'), 'utf8').replace(/^#.*$/gm, '').split(/[,\n]/)) {
  const [name, say] = entry.trim().split('=');
  const key = 'm:' + V.cleanName(name);
  if (!name || seen.has(key)) continue;
  seen.add(key);
  lines.push({ key, text: `${say || name}!` });
}

process.stdout.write(JSON.stringify(lines, null, 1));
