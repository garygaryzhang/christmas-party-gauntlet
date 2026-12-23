/* Songs for Name That Tune.
   TUNES: played by the iPad itself, as a music box (public/tunes/<id>.mp3, made by tools/make_tunes.py). Only songs old
   enough to be free for anyone to use (in the US: published before 1931), so no modern hits here.
   HITS: real songs, for when somebody is the DJ and plays them from their own Spotify / Apple Music / YouTube. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.XG_TUNES = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const KINDS = { xmas: 'Which Christmas song is this?', old: 'Which old favorite is this?', classic: 'Which famous classical tune is this?' };
  const tune = (kind) => ([id, t]) => ({ id, kind, t });
  const TUNES = [
    ...[['jingle', 'Jingle Bells'], ['silent', 'Silent Night'], ['deck', 'Deck the Halls'], ['joy', 'Joy to the World'], ['wewish', 'We Wish You a Merry Christmas'],
      ['tree', 'O Christmas Tree'], ['faithful', 'O Come, All Ye Faithful'], ['noel', 'The First Noel'], ['bells', 'Carol of the Bells'], ['hark', 'Hark! The Herald Angels Sing'],
      ['godrest', 'God Rest Ye Merry, Gentlemen'], ['wenceslas', 'Good King Wenceslas'], ['manger', 'Away in a Manger']].map(tune('xmas')),
    ...[['auld', 'Auld Lang Syne'], ['twinkle', 'Twinkle, Twinkle, Little Star'], ['birthday', 'Happy Birthday'], ['rowrow', 'Row, Row, Row Your Boat'], ['yankee', 'Yankee Doodle'],
      ['susanna', 'Oh! Susanna'], ['saints', 'When the Saints Go Marching In'], ['grace', 'Amazing Grace'], ['macdonald', 'Old MacDonald Had a Farm'], ['london', 'London Bridge Is Falling Down'],
      ['mary', 'Mary Had a Little Lamb'], ['jacques', 'Frère Jacques'], ['anthem', 'The Star-Spangled Banner'], ['ballgame', 'Take Me Out to the Ball Game'], ['weasel', 'Pop Goes the Weasel'],
      ['jasmine', 'Jasmine Flower (Mo Li Hua)']].map(tune('old')),
    ...[['ode', 'Ode to Joy'], ['elise', 'Für Elise'], ['fifth', 'Beethoven’s Fifth Symphony'], ['bride', 'Here Comes the Bride'], ['cancan', 'The Can-Can'], ['tell', 'The Lone Ranger theme (William Tell)'],
      ['entertainer', 'The Entertainer'], ['king', 'In the Hall of the Mountain King'], ['kleine', 'Mozart’s “A Little Night Music”']].map(tune('classic')),
  ];
  const HITS = Object.entries({
    '1950s': [['Hound Dog', 'Elvis Presley', 1956], ['Johnny B. Goode', 'Chuck Berry', 1958], ['La Bamba', 'Ritchie Valens', 1958], ['That’ll Be the Day', 'Buddy Holly & The Crickets', 1957], ['Tutti Frutti', 'Little Richard', 1955], ['I Walk the Line', 'Johnny Cash', 1956]],
    '1960s': [['Georgia on My Mind', 'Ray Charles', 1960], ['Stand by Me', 'Ben E. King', 1961], ['I Want to Hold Your Hand', 'The Beatles', 1963], ['My Girl', 'The Temptations', 1964], ['Respect', 'Aretha Franklin', 1967], ['Ring of Fire', 'Johnny Cash', 1963], ['Brown Eyed Girl', 'Van Morrison', 1967], ['Sugar, Sugar', 'The Archies', 1969]],
    '1970s': [['Dancing Queen', 'ABBA', 1976], ['Stayin’ Alive', 'Bee Gees', 1977], ['Jolene', 'Dolly Parton', 1973], ['Hotel California', 'Eagles', 1976], ['Bohemian Rhapsody', 'Queen', 1975], ['Take Me Home, Country Roads', 'John Denver', 1971], ['Midnight Train to Georgia', 'Gladys Knight & The Pips', 1973], ['The Moon Represents My Heart', 'Teresa Teng', 1977], ['September', 'Earth, Wind & Fire', 1978], ['Y.M.C.A.', 'Village People', 1978]],
    '1980s': [['Billie Jean', 'Michael Jackson', 1982], ['Girls Just Want to Have Fun', 'Cyndi Lauper', 1983], ['Livin’ on a Prayer', 'Bon Jovi', 1986], ['Don’t Stop Believin’', 'Journey', 1981], ['I Wanna Dance with Somebody', 'Whitney Houston', 1987], ['Eye of the Tiger', 'Survivor', 1982], ['I’m Gonna Be (500 Miles)', 'The Proclaimers', 1988], ['Theme from New York, New York', 'Frank Sinatra', 1980], ['Take On Me', 'a-ha', 1985]],
    '1990s': [['My Heart Will Go On', 'Celine Dion', 1997], ['Macarena', 'Los del Río', 1995], ['I Want It That Way', 'Backstreet Boys', 1999], ['Achy Breaky Heart', 'Billy Ray Cyrus', 1992], ['Man! I Feel Like a Woman!', 'Shania Twain', 1997], ['I Will Always Love You', 'Whitney Houston', 1992], ['Wannabe', 'Spice Girls', 1996], ['All I Want for Christmas Is You', 'Mariah Carey', 1994], ['Friends in Low Places', 'Garth Brooks', 1990]],
    '2000s': [['Hey Ya!', 'Outkast', 2003], ['Crazy in Love', 'Beyoncé', 2003], ['Mr. Brightside', 'The Killers', 2003], ['Since U Been Gone', 'Kelly Clarkson', 2004], ['Love Story', 'Taylor Swift', 2008], ['Party in the U.S.A.', 'Miley Cyrus', 2009], ['Before He Cheats', 'Carrie Underwood', 2005], ['Hips Don’t Lie', 'Shakira', 2006]],
    '2010s': [['Uptown Funk', 'Mark Ronson and Bruno Mars', 2014], ['Shake It Off', 'Taylor Swift', 2014], ['Let It Go', 'Idina Menzel', 2013], ['Happy', 'Pharrell Williams', 2013], ['Rolling in the Deep', 'Adele', 2010], ['Gangnam Style', 'PSY', 2012], ['Old Town Road', 'Lil Nas X', 2019], ['Can’t Stop the Feeling!', 'Justin Timberlake', 2016]],
    '2020s': [['Blinding Lights', 'The Weeknd', 2019], ['Levitating', 'Dua Lipa', 2020], ['Flowers', 'Miley Cyrus', 2023], ['Espresso', 'Sabrina Carpenter', 2024], ['Golden', 'HUNTR/X', 2025], ['As It Was', 'Harry Styles', 2022], ['We Don’t Talk About Bruno', 'Encanto cast', 2021], ['Dynamite', 'BTS', 2020]],
  }).flatMap(([era, list]) => list.map(([t, by, y]) => ({ era, t, by, y })));
  return { KINDS, TUNES, HITS };
});
