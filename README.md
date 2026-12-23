# 🎄 Christmas Party Olympics

A party game for the whole family. Everyone plays on their own phone, and an iPad (or a TV, or a
laptop) is the big screen. **No server, no app, no laptop needed:** it's just a web page.

Every game mixes fifteen kinds of round, from fast thumbs to brain teasers, so every age gets a chance to shine. Every point goes onto one shared leaderboard:

| Round | What happens | Who usually wins |
|---|---|---|
| ⚡ **Reaction** | Your phone says *Wait…* for a random 2–5 s, then turns **green**. Tap as fast as you can. Tapping early is a false start and costs 200 points. | Kids and fast thumbs |
| 🧮 **Quick Math** | `7 × 8 = ?` with 4 big buttons. Faster correct answers score more. | Anyone |
| 🎄 **Christmas Trivia** | Multiple choice, including **your own family questions**. | Grandparents |
| 🎨 **Color Clash** | A color word like **BLUE** is painted in a different color. Tap the color you *see*, not the word. Harder than it sounds! | Anyone who stays calm |
| 🔔 **Quick Count** | A scatter of Christmas emoji. "How many 🎅?" Count fast, tap the number. | Sharp eyes |
| 🧩 **Picture Puzzle** | A picture with one piece missing: a grid of ornaments that follows a pattern, or a quilt that mirrors itself. Pick the piece that fits. | Sharp eyes |
| 🏁 **Animal Race** | Tap, tap, tap! Everyone rides an animal around an oval track on the big screen, with the live order in the middle; 50 taps is one lap. | Kids |
| ⏳ **Time Machine** | A question from one generation's childhood: 1940s–50s, 60s–70s, 80s, 90s, 2000s or today. The screen announces whose era it is ("this one's for the grandparents!"). | Whoever's era it is |
| 🍽️ **Steady Waiter** | Balance your phone flat on your open hand while gently making everyone else tip theirs. 15 seconds, and the allowed tilt keeps shrinking. | Steady hands |
| 🛎️ **Jingle Bells** | First to 40 shakes. Tickling the others is encouraged. | Kids |
| 🗿 **Freeze** | Hold the phone up and stay still while the iPad tells jokes and everyone tries to make you laugh. | Straight faces |
| 🌀 **Spin Around** | Turn around three times, or sit and tap. Distracting is fine, touching isn't. | The dizzy |
| 🎵 **Name That Tune** | The iPad plays 30 seconds of a song; pick its name. Add your own music files with **🎵 Add my own songs** on the start screen (they stay on that device); without any, it plays built-in old favorites. | Everyone |
| 🗺️ **Home Towns** | A question about somewhere the family comes from: Atlanta, Nashville, Pensacola, Mississippi, New York, Los Angeles, China or Scotland. | Locals |
| 🧠 **Memory Game** | A row of things shows for a few seconds, then vanishes. Pick the row that matches exactly. The wrong rows differ by just one item. Each memory round uses something different: Mahjong tiles, Christmas things, a shopping list, an animal parade, colored lights, a phone number or playing cards. | Sharp eyes |

The last round is worth **double points**, so nobody is out of it until the end.

## How to play

1. On the **iPad**, open the game's link and add `host.html` to the end, e.g.
   `https://<you>.github.io/christmas-party-gauntlet/host.html`.
   You'll see a QR code and a 4-letter room code.
   - Want it on the TV? Use AirPlay Screen Mirroring from the iPad to an Apple TV or AirPlay TV.
2. Everyone points their iPhone camera at the QR code, then picks a name and a character.
   (The host can play too, using their own phone.)
3. Optional: tap **⚙️ Options** to choose 10/15/20/30 rounds (every 10 rounds have the reaction round, the race, 2 motion games and 6 of the 9 quiz games, taking turns), to leave out Spin Around or all motion games, or add family questions, one per line:
   ```
   What did Uncle Mike burn in 2019? | The turkey | The pie | His eyebrows | The tree
   Who fell asleep first last Christmas? | Grandpa | Dad | The dog | Mom
   ```
   Put the right answer first (the game shuffles the options). Family questions come before the
   built-in ones, and they're saved on the iPad for next time.
4. The iPad reads each round's name and rules, then the question, in a natural recorded voice. It also announces each round's winner, the champion, and a gentle, kid-safe roast of last place (turn it off with **⚙️ Options → Tease last place**). It knows the names in `tools/names.txt`; anyone else is called by their character ("the panda!"). Pick a woman's or man's voice in **⚙️ Options → Read questions aloud with** (you'll hear a sample), and tap 🗣️ to turn the voice off or on. Family questions typed in the lobby are read by the iPad's own voice. Tap the 🔊 button once: you should hear a chime (it also lets the iPad play sound while it's on silent). Tap **Let the games begin**. The pace is relaxed so every age can keep up: 20–35 seconds to answer, with a 6-second countdown before each round. Once everyone has answered, the game waits 3 seconds and then shows the answer. **⚙️ Options → Game speed** can make it quicker (Normal) or slower still (Extra relaxed). After each round the results stay up for 6 seconds, then the next round starts by itself. Tap **⏸ Pause** to hold the results (for example, to chat about an answer), or **Next round** to skip the wait. In **⚙️ Options** you can set the wait to 4–30 seconds, or Off to always tap Next yourself.

**Keep the iPad's screen on and Safari in front:** the game runs on the iPad, so if it goes to sleep
the game pauses. (Settings → Display & Brightness → Auto-Lock → Never, just for the party.)
If the page does reload, it picks up where it left off and the phones reconnect by themselves.

## How it works (no server)

- The **host page runs the game** right in the iPad's browser.
- Each **phone connects directly to the iPad** over WebRTC. The free public [PeerJS](https://peerjs.com)
  service is only used to introduce the devices to each other by room code. It works on home Wi-Fi
  or mobile data.
- The site itself is plain static files, published free on **GitHub Pages** by the workflow in
  `.github/workflows/pages.yml` on every push to `main`.

### Fair timing
Reaction and answer times are measured **on each phone**, from the moment the green screen or
question appears on that phone to the moment it's tapped. Only the result is sent, so a slow
connection never makes anyone lose. Each phone also gets its own random wait, so nobody can cheat
by watching their neighbour's screen turn green.

**Practice:** tap any game in the lobby's list to play just that one, without scores.

**Motion games:** iPhones ask to allow "Motion and Orientation" when joining; tap **Allow**. Anyone who
doesn't gets a touch version of those games.

Phones that lock or drop off Wi-Fi rejoin automatically and keep their score. Rounds don't wait
for someone who's offline.

## Publishing (one time)

1. Repo **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Push to `main` (or re-run the "Deploy to GitHub Pages" action). The link appears on the Pages settings page.

Note: GitHub Pages is free for **public** repos. A private repo needs a paid GitHub plan for Pages.
Nothing personal is stored in the repo: family questions live only on the host's iPad.

## Tweaking

- Built-in trivia: `public/questions.js`
- Time Machine questions by era: `public/eras.js` (add your own to any era)
- Home Towns questions by place: `public/places.js`
- Timings, penalties, scoring: `CONFIG` and `REACTION_POINTS` at the top of `public/engine.js`
- Scoring: reaction rounds give 1000 / 800 / 650 / 550 … by finishing place. All the other rounds
  give 500 to 1000 for a correct answer, depending on speed.

## Developing

```bash
npm test      # plays full games against the engine (Node 18+)
npm run dev   # serves public/ at http://localhost:8080
```

## Project layout

```
public/index.html   player page (phones)
public/host.html    big screen (iPad / TV / laptop): runs the game
public/engine.js    game rules, rounds and scoring (also used by the tests)
public/common.js    networking (phone ↔ host link) and shared helpers
public/player.js, host.js, style.css
public/questions.js built-in Christmas trivia
public/avatars.js   the characters players can pick
public/eras.js      Time Machine questions for each generation
public/rounds.js    each round's name and rules (shown and read aloud)
public/places.js    Home Towns questions for each place
public/motion.js    reads the phone's movement; sensitivity settings (TUNE) are at the top
public/songs.js     My Songs: the host's own music files, kept in the browser
public/tunes.js     songs for Name That Tune (tools/make_tunes.py makes the music)
public/voice.js     which recorded clips read each question
public/voice/       the recorded clips (made by tools/make_voice.py: run it again after adding questions)
public/vendor/      PeerJS (MIT) and qrcode-generator (MIT)
test/engine.test.js
```

Merry Christmas! 🎅
