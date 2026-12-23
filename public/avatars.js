/* The characters players can pick, in tabs. Used by the join screen and by the engine (to check what phones send). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.XG_AVATARS = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const GROUPS = [
    { id: 'people', label: 'People', list: [
      '👵', '👴', '🧓', '👩', '👨', '🧑', '👧', '👦', '🧒', '👶',
      '👩‍🦰', '👨‍🦰', '👩‍🦱', '👨‍🦱', '👱‍♀️', '👱‍♂️', '👩‍🦳', '👨‍🦳', '👨‍🦲', '🧔',
      '👩‍🍳', '👨‍🍳', '👩‍🎤', '👨‍🎤', '👩‍🎨', '👨‍🎨', '👩‍🚀', '👨‍🚀', '👩‍⚕️', '👨‍⚕️',
      '👩‍🏫', '👨‍🏫', '👩‍🚒', '👨‍🚒', '🕵️‍♀️', '🕵️‍♂️'] },
    { id: 'christmas', label: 'Christmas', list: ['🎅', '🤶', '🧑‍🎄', '🧝‍♀️', '🧝‍♂️', '🧝', '🦌', '⛄', '☃️', '👼', '🐧', '🐻‍❄️'] },
    { id: 'animals', label: 'Animals', list: [
      '🐶', '🐱', '🐼', '🐻', '🦊', '🐰', '🐯', '🦁', '🐨', '🐵', '🐸', '🐷',
      '🐮', '🐭', '🐹', '🐺', '🐴', '🐔', '🐤', '🦉', '🦄', '🐲', '🐢', '🐙'] },
    { id: 'fantasy', label: 'Fantasy', list: [
      '🦸‍♀️', '🦸‍♂️', '🦹‍♀️', '🦹‍♂️', '🧙‍♀️', '🧙‍♂️', '🧚‍♀️', '🧚‍♂️', '👸', '🤴', '🧜‍♀️', '🧜‍♂️',
      '🧛‍♀️', '🧛‍♂️', '🥷', '🧞‍♀️', '🧞‍♂️', '🤠', '🥳', '😎', '🤓', '🤖', '👽', '👻'] },
  ];
  const TONES = ['', '🏻', '🏼', '🏽', '🏾', '🏿']; // '' is the yellow default

  // Santa, elves and superheroes have skin tones too; reindeer, genies and robots don't.
  const canTone = (a) => /^\p{Emoji_Modifier_Base}/u.test(a);
  // The skin tone goes right after the person, replacing the "draw as emoji" mark if there is one.
  function withTone(a, tone) {
    if (!tone || !canTone(a)) return a;
    const [first, ...rest] = [...a];
    if (rest[0] === '\uFE0F') rest.shift();
    return first + tone + rest.join('');
  }

  const info = new Map(); // every allowed avatar -> where it is in the picker
  for (const g of GROUPS) {
    for (const base of g.list) {
      for (const tone of canTone(base) ? TONES : ['']) info.set(withTone(base, tone), { group: g.id, base, tone });
    }
  }
  // Given to players who don't choose: never guesses someone's age or looks.
  const DEFAULTS = GROUPS.filter((g) => g.id === 'christmas' || g.id === 'animals').flatMap((g) => g.list);

  return { GROUPS, TONES, DEFAULTS, canTone, withTone, info: (a) => info.get(a) || null };
});
