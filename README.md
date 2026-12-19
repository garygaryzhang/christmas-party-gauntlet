# 🎄 Christmas Party Gauntlet

A party game for the whole family. Everyone plays on their own phone, and a TV or laptop shows
the big screen. Rounds rotate between three kinds of game, and every point goes onto one
shared leaderboard:

| Round | What happens | Who usually wins |
|---|---|---|
| ⚡ **Reaction** | Your phone says *Wait…* for a random 2–5 s, then turns **green**. Tap as fast as you can. Tapping early is a false start and costs 200 points. | Kids and fast thumbs |
| 🧮 **Quick Math** | `7 × 8 = ?` with 4 big buttons. Faster correct answers score more. | Anyone |
| 🎄 **Christmas Trivia** | Multiple choice, including **your own family questions**. | Grandparents |

The last round is worth **double points**, so nobody is out of it until the end.

## How to play

1. Open **`/host`** on the TV or laptop. It shows a room code and a QR code.
2. Everyone scans the QR code, or opens the site and types the 4-letter code, then picks a name and a character.
3. Optional: in the lobby, open **✍️ Family trivia questions** and add your inside jokes, one per line:
   ```
   What did Uncle Mike burn in 2019? | The turkey | The pie | His eyebrows | The tree
   Who fell asleep first last Christmas? | Grandpa | Dad | The dog | Mom
   ```
   The right answer always comes first (the game shuffles the options). Family questions are
   used before the built-in ones, and they're saved in the host's browser for next time.
4. Pick 6, 9, 12 or 15 rounds and press **Start the Gauntlet**. Press **Next round** (or Space)
   between rounds.

### Fair timing
Reaction and answer times are measured **on each phone**, from the moment the green screen or
question appears on that phone to the moment it's tapped. Only the result goes to the server,
so a slow Wi-Fi connection never makes anyone lose. Each phone also gets its own random wait,
so nobody can cheat by watching their neighbour's screen turn green.

Phones that lock or drop off Wi-Fi rejoin automatically and keep their score.

## Running it

Requires Node.js 18 or newer.

```bash
npm install
npm start
```

### Option A: at home on your Wi-Fi (no deployment)
Run it on a laptop. The terminal prints an address like `http://192.168.1.23:3000/host`.
Open **that** address (not `localhost`) on the TV or laptop, so the QR code points somewhere the
phones can reach. Everyone needs to be on the same Wi-Fi.

### Option B: deploy it (works anywhere, including mobile data)
Any host that runs Node and supports WebSockets will work. On **Render** (free tier):

1. Push this repo to GitHub.
2. On render.com: **New → Blueprint**, then pick the repo. `render.yaml` sets everything up.
3. Open `https://<your-app>.onrender.com/host` on the TV.

Free Render apps go to sleep when idle, so open the host page a minute before the party to wake it up.
Railway and Fly.io also work: start command `npm start`, and the app listens on `$PORT`.

## Tweaking

- Built-in trivia: `questions.js`
- Timings, penalties, scoring: `CONFIG` and `REACTION_POINTS` at the top of `server.js`
- Scoring: reaction rounds give 1000 / 800 / 650 / 550 … by finishing place. Math and trivia
  give 500 to 1000 for a correct answer, depending on speed.

## Tests

```bash
npm test
```
Starts the server and plays a full 3-round game with bot players: scoring, false starts,
family questions coming first, double points, and reconnecting.

## Project layout

```
server.js          HTTP + WebSocket server, rooms, rounds, scoring (all in memory)
questions.js       built-in Christmas trivia
public/index.html  player page (phones)
public/host.html   big screen (TV / laptop)
public/*.js, *.css client code and styles
test/smoke.js      end-to-end protocol test
```

Merry Christmas! 🎅
