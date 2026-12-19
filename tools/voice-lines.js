// Prints every line the voice needs, as JSON: [{ key, text }]. Used by tools/make_voice.py.
'use strict';
const V = require('../public/voice.js');
const TRIVIA = require('../public/questions.js');
const ERAS = require('../public/eras.js');
const texts = [...TRIVIA.map((q) => q.q), ...ERAS.flatMap((e) => e.questions.map((q) => q.q))];
process.stdout.write(JSON.stringify(V.allKeys(texts).map((key) => ({ key, text: V.speakText(key) })), null, 1));
