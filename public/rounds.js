/* Every kind of round: its icon, name, tag (for the list on the lobby screen) and rules. The rules are shown on the "Round 3" screen and read
   aloud word for word, so keep them short: name + rules must fit in the 6-second countdown.
   After changing any text here, run tools/make_voice.py again to record it. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.XG_ROUNDS = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  return {
    reaction: { icon: '⚡', title: 'Reaction Round', tag: 'Who taps first?', rules: 'Wait for your phone to turn <b>green</b>, then tap as fast as you can!' },
    race: { icon: '🏁', title: 'Animal Race', tag: 'Tap to run!', rules: 'Tap, tap, tap your phone as fast as you can to run to the finish!' },
    steady: { icon: '🍽️', title: 'Steady Waiter', tag: 'Tip everyone else', rules: 'Keep your phone flat on your open hand, and gently make everyone else tip theirs. No tables!' },
    shake: { icon: '🛎️', title: 'Jingle Bells', tag: 'Shake it!', rules: 'Hold on tight and shake your phone like a sleigh bell. Tickle everyone else to slow them down!' },
    freeze: { icon: '🗿', title: 'Freeze', tag: 'Don’t laugh', rules: 'Hold your phone up like a camera and don’t move. Make everyone else laugh!' },
    spin: { icon: '🌀', title: 'Spin Around', tag: 'Turn, or sit and tap', rules: 'Hug your phone and turn around three times, or sit and tap. Distract the others, but no touching!' },
    math: { icon: '🧮', title: 'Quick Math', tag: 'Sums in your head', rules: 'Solve it in your head. Faster answers score more.' },
    trivia: { icon: '🎄', title: 'Christmas Trivia', tag: 'How well do you know it?', rules: 'Pick the right answer. Faster answers score more.' },
    stroop: {
      icon: '🎨', title: 'Color Clash', tag: 'Trust your eyes', rules: "Don't read the word. Tap the color the letters are painted in.",
      example: '<div class="stroop-ex">Example: <b style="color:#ff4d4d">BLUE</b> → tap <b>Red</b></div>',
    },
    count: { icon: '🔔', title: 'Quick Count', tag: 'How many can you see?', rules: 'Count the pictures, then tap the right number.' },
    puzzle: { icon: '🧩', title: 'Picture Puzzle', tag: 'Find the missing piece', rules: 'One piece of the picture is missing. Find the piece that fits the pattern.' },
    timemachine: { icon: '⏳', title: 'Time Machine', tag: 'From the 1940s to today', rules: 'A question from one generation’s childhood.' },
    places: { icon: '🗺️', title: 'Home Towns', tag: 'Places our family calls home', rules: 'A question about a place our family comes from.' },
    tune: { icon: '🎵', title: 'Name That Tune', tag: 'Do you know this song?', rules: 'Listen to the music, then pick the name of the song!' },
    memory: { icon: '🧠', title: 'Memory Game', tag: 'Look, then remember', rules: 'Remember the row, in order. Then find the match.' },
  };
});
