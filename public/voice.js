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
  // Moments without a written question get a short line, so there's a voice every turn.
  const LINES = {
    double: 'Final round! Double points!',
    go: 'Go!',
    memorize: 'Remember this row!',
    recall: 'Which row was it?',
    shake: 'Shake, shake, shake!',
    spin: 'Round and round we go!',
    steady: 'Hold it steady!',
    attackSteady: 'Attack! Tip somebody else’s plate!',
    attackShake: 'Attack! Tickle somebody!',
    attackFreeze: 'Attack! Make somebody laugh!',
    attackSpin: 'Attack! Count out loud, and get it wrong!',
    hurry: 'Five seconds left! Get them!',
    freeze: 'Freeze!',
  };
  // Told during Freeze, to make people laugh. Each is [question, punch line], recorded as one line.
  const JOKES = [
    ['What do you call a snowman with a six-pack?', 'An abdominal snowman!'],
    ['What do elves learn at school?', 'The elf-abet!'],
    ['Why did the turkey join the band?', 'Because it had the drumsticks!'],
    ['What do you get if you cross a snowman with a vampire?', 'Frostbite!'],
    ['Why is Santa so good at karate?', 'Because he has a black belt!'],
    ['What do snowmen eat for breakfast?', 'Snowflakes!'],
    ['What do you call an elf who sings?', 'A wrapper!'],
    ['Why was the snowman looking through the carrots?', 'He was picking his nose!'],
    ['What do reindeer hang on their Christmas trees?', 'Horn-aments!'],
    ['What do you call a broke Santa?', 'Saint Nickel-less!'],
    ['What goes, oh, oh, oh?', 'Santa walking backwards!'],
    ['How does a sheep say Merry Christmas?', 'Fleece Navidad!'],
  ];
  // Announcements. A name goes after the winner lines; it's recorded separately (tools/names.txt).
  const PARTY = {
    winner: ['This round goes to…', 'And the winner is…', 'Gold star for…', 'Too good for the rest of us…', 'Make some noise for…', 'Santa is impressed with…'],
    nobody: ['Nobody got that one! Even the elves are shaking their heads.', 'No winner this time! Santa saw nothing.', 'Nobody! Shall we blame the eggnog?'],
    tie: "It's a tie!",
    champion: 'The games are over! And the Christmas Party Olympics champion is…',
    championTie: "The games are over! And it's a tie for the gold medal, between…",
    and: 'and',
    last: 'And now, a very special mention for last place…',
    lastTie: 'And now, a very special mention for everyone tied for last place.',
    look: 'Look at the screen!',
    bye: 'We love you anyway! Merry Christmas, everyone!',
    byeNoRoast: 'Well played! Merry Christmas, everyone!',
  };
  // For last place. Rule: joke about the score, never about the person. It might be a four-year-old, or a great-grandma.
  const ROASTS = [
    'Santa checked his list twice, and he still could not find your points.',
    'The Christmas tree stood still all night, and it almost beat you.',
    'Somewhere, a snowman is melting faster than you were tapping.',
    'Even the fruitcake is surprised.',
    'You were just saving your energy for dessert, right?',
    'The reindeer would like to offer you some private lessons.',
    'Were you using your phone as a plate for your cookies?',
    'You put the oh no in ho, ho, oh no!',
    'Good news! From here, you can only go up.',
    'The turkey had a better day than you. And we ate the turkey.',
  ];
  // Characters, for players whose name isn't recorded. Plain faces are left out: nobody wants to be "the bald man".
  const CHARACTERS = {
    '👩‍🍳': 'chef', '👨‍🍳': 'chef', '👩‍🎤': 'rock star', '👨‍🎤': 'rock star', '👩‍🎨': 'artist', '👨‍🎨': 'artist', '👩‍🚀': 'astronaut', '👨‍🚀': 'astronaut',
    '👩‍⚕️': 'doctor', '👨‍⚕️': 'doctor', '👩‍🏫': 'teacher', '👨‍🏫': 'teacher', '👩‍🚒': 'firefighter', '👨‍🚒': 'firefighter', '🕵️‍♀️': 'detective', '🕵️‍♂️': 'detective',
    '🎅': 'Santa', '🤶': 'Mrs. Claus', '🧑‍🎄': 'Santa', '🧝‍♀️': 'elf', '🧝‍♂️': 'elf', '🧝': 'elf', '🦌': 'reindeer', '⛄': 'snowman', '☃️': 'snowman', '👼': 'angel', '🐧': 'penguin', '🐻‍❄️': 'polar bear',
    '🐶': 'puppy', '🐱': 'kitty cat', '🐼': 'panda', '🐻': 'bear', '🦊': 'fox', '🐰': 'bunny', '🐯': 'tiger', '🦁': 'lion', '🐨': 'koala', '🐵': 'monkey', '🐸': 'frog', '🐷': 'piggy',
    '🐮': 'cow', '🐭': 'mouse', '🐹': 'hamster', '🐺': 'wolf', '🐴': 'horse', '🐔': 'chicken', '🐤': 'baby chick', '🦉': 'owl', '🦄': 'unicorn', '🐲': 'dragon', '🐢': 'turtle', '🐙': 'octopus',
    '🦸‍♀️': 'superhero', '🦸‍♂️': 'superhero', '🦹‍♀️': 'super villain', '🦹‍♂️': 'super villain', '🧙‍♀️': 'wizard', '🧙‍♂️': 'wizard', '🧚‍♀️': 'fairy', '🧚‍♂️': 'fairy', '👸': 'princess', '🤴': 'prince', '🧜‍♀️': 'mermaid', '🧜‍♂️': 'merman',
    '🧛‍♀️': 'vampire', '🧛‍♂️': 'vampire', '🥷': 'ninja', '🧞‍♀️': 'genie', '🧞‍♂️': 'genie', '🤠': 'cowboy', '🥳': 'party animal', '😎': 'cool one', '🤓': 'genius', '🤖': 'robot', '👽': 'alien', '👻': 'ghost',
  };
  const MAX_NUMBER = 150;

  // "Zoë", "zoe" and "Zoe 2" (the second Zoe in the room) are all said "Zoe".
  const cleanName = (name) => String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  // The clips that say who a player is: their name if every word of it is recorded, else their character
  // (`character` is the avatar without its skin tone), else "Look at the screen!".
  function whoKeys(name, character, has) {
    const n = cleanName(name);
    if (n && has('m:' + n)) return ['m:' + n];
    const words = n.split(' ').map((w) => 'm:' + w);
    if (n && words.every(has)) return words;
    if (CHARACTERS[character]) return ['c:' + CHARACTERS[character]];
    return ['q:' + PARTY.look];
  }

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

  // The clip that reads a round's name and rules. Time Machine has one per era, Memory one per kind of row.
  const introKey = (r) => 'i:' + r.type + (r.era ? ':' + r.era.id : r.memory ? ':' + r.memory.id : '');

  // What the voice should say for a clip key.
  function speakText(key) {
    const body = key.slice(2);
    if (key.startsWith('w:')) return WORDS[body];
    if (key.startsWith('n:')) return body;
    if (key.startsWith('c:')) return /^(Santa|Mrs)/.test(body) ? `${body}!` : `The ${body}!`;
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
    ['What color are the letters?', 'Which piece is missing?', ...Object.values(LINES), ...Object.values(PARTY).flat(), ...ROASTS, ...JOKES.map((j) => j.join(' '))].forEach((q) => keys.add('q:' + q));
    Object.values(CHARACTERS).forEach((c) => keys.add('c:' + c));
    questionTexts.forEach((q) => keys.add('q:' + q));
    return [...keys];
  }

  return { plan, introKey, PARTY, JOKES, ROASTS, CHARACTERS, cleanName, whoKeys, speakText, allKeys, LINES, COUNT_WORDS, MAX_NUMBER };
});
