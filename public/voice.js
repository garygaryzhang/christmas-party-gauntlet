/* Which recorded clips read a question aloud. The clips themselves are made ahead of time by
   tools/make_voice.py (a natural-sounding voice) and live in public/voice/<voice>/.
   Most questions have one clip of their own; Quick Math questions are made of short pieces
   ("What is" + "12" + "times" + "7"), since there are too many to record one by one. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.XG_VOICE = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const WORDS = {
    whatIs: 'What is', plus: 'plus', minus: 'minus', times: 'times', div: 'divided by',
    plusWhat: 'plus what equals', timesWhat: 'times what equals',
    double: 'What is double', half: 'What is half of',
  };
  const OPS = { '+': 'plus', '−': 'minus', '×': 'times', '÷': 'div' };
  // Quick Count asks "How many 🎄?": the voice says the name of the picture.
  const COUNT_WORDS = {
    '🎅': 'Santas', '🦌': 'reindeer', '⛄': 'snowmen', '🎁': 'presents', '🔔': 'bells', '⭐': 'stars',
    '🍪': 'cookies', '🧦': 'socks', '🎄': 'Christmas trees', '🕯️': 'candles', '🧤': 'gloves', '🎀': 'bows',
    '🍭': 'lollipops', '🛷': 'sleds', '❄️': 'snowflakes', '🐧': 'penguins', '🌟': 'shining stars', '🧣': 'scarves',
  };
  const MAX_NUMBER = 150;

  // The clip keys that read this question, in order.
  function plan(text) {
    const t = String(text || '');
    let m;
    const n = (x) => 'n:' + Number(x);
    if ((m = t.match(/^(\d+) \+ (\d+) \+ (\d+) = \?$/))) return ['w:whatIs', n(m[1]), 'w:plus', n(m[2]), 'w:plus', n(m[3])];
    if ((m = t.match(/^(\d+) ([+−×÷]) (\d+) = \?$/))) return ['w:whatIs', n(m[1]), 'w:' + OPS[m[2]], n(m[3])];
    if ((m = t.match(/^(\d+) \+ \? = (\d+)$/))) return [n(m[1]), 'w:plusWhat', n(m[2])];
    if ((m = t.match(/^(\d+) × \? = (\d+)$/))) return [n(m[1]), 'w:timesWhat', n(m[2])];
    if ((m = t.match(/^Double (\d+) = \?$/))) return ['w:double', n(m[1])];
    if ((m = t.match(/^Half of (\d+) = \?$/))) return ['w:half', n(m[1])];
    return ['q:' + t];
  }

  // What the voice should say for a clip key.
  function speakText(key) {
    const body = key.slice(2);
    if (key.startsWith('w:')) return WORDS[body];
    if (key.startsWith('n:')) return body;
    const m = body.match(/^How many (.+)\?$/);
    if (m && COUNT_WORDS[m[1]]) return `How many ${COUNT_WORDS[m[1]]}?`;
    return body;
  }

  // Every clip the game can ask for, given the question banks (used by tools/make_voice.py).
  function allKeys(questionTexts) {
    const keys = new Set();
    Object.keys(WORDS).forEach((w) => keys.add('w:' + w));
    for (let i = 0; i <= MAX_NUMBER; i++) keys.add('n:' + i);
    Object.keys(COUNT_WORDS).forEach((e) => keys.add(`q:How many ${e}?`));
    ['What color is the INK?', 'What comes next?'].forEach((q) => keys.add('q:' + q));
    questionTexts.forEach((q) => keys.add('q:' + q));
    return [...keys];
  }

  return { plan, speakText, allKeys, COUNT_WORDS, MAX_NUMBER };
});
