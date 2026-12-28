# Star Wars: Unlimited

Fantasy Flight Games' trading card game (2024) as a gmc14.com browser game, for two to four players. Each
player has a leader, a base and a deck of 50 or more cards. In the action phase players alternate one action at a
time: play a unit, event or upgrade by exhausting resources, attack with a ready unit (an enemy unit in its arena,
space or ground, or the base), use an action ability, take the initiative, or pass. The regroup phase draws 2 each,
adds a resource and readies everything. Destroy the opponent's base to win. BoardGameGeek
[387866](https://boardgamegeek.com/boardgame/387866).

## Status

**Playable (alpha)**, private until the owner has tried it.

- **The 12 released sets and the promo printings** (2,775 card records), every ability written, with the Force, tokens,
  Bounty, Smuggle, Capture, Pilots, Exploit, Coordinate, Plot and the rest of each set's mechanics.
- **Formats** (lobby options): Premier with two to four players, Twin Suns with three or four, booster draft and sealed
  (two to four), and Trilogy (two players, best of three with three decks and a ban each).
- **Card pool**: Eternal (every set, the default) or Premier (set rotation and the suspended list, `LEGALITY` in
  `data.js`), checked on imported and saved decks.
- **Decks**: the two-player starters (Spark of Rebellion, Shadows of the Galaxy, Twilight of the Republic), Intro
  Battle: Hoth's two, the Spotlight decks of the later sets, sample decks (Twin Suns too), and any deck imported as
  SWU-DB JSON (kept on the signed-in account).
- **Play**: against bots (easy or medium), pass and play, or online rooms.
- Missing: three preconstructed decks with no published list (PROGRESS.md) and the points in GUESSES.md.

## Files

| File | What |
|---|---|
| `index.html`, `starWarsUnlimited.js`, `starWarsUnlimited.css` | the page: board, hand, questions, deck import |
| `rules.js` | setup, the action and regroup phases, costs, combat, leaders, the rules object the table drives |
| `core.js` | card instances, zones, power/HP/keywords, damage, defeat, triggers, decisions (a move is run again with its answers), on the shared LCG library (`../common/cards/lcg/`: `state.js`, `effects.js`, `values.js`, `decide.js`, `windows.js`, `secrets.js`) |
| `cards.js`, `cards-*.js` | the cards' abilities, one or more files per set (`cards.js`: Spark of Rebellion and the shared helpers) |
| `formats.js` | booster draft, sealed and Trilogy |
| `guards.js` | wraps every card function, so a card that throws is left out |
| `data.js` | decks, SWU-DB import, deck checks, GUESSES |
| `bot.js` | the bots (rules of thumb, no search) |
| `cards-data.js`, `art/`, `art-list.js` | card data and pictures, written by `npm run data` (`swu-data.mjs`) from SWU-DB |
| `*-test.js`, `set-tests.mjs` + `set-tests/` | `npm test` |
| `card-check.mjs` | `npm run cards`: every card and every lobby choice played by bots; reports crashes, refused moves and dead ends (`../common/cards/lcg/tools/card-check.mjs`) |
| `GUESSES.md` (`node guesses.mjs`), `RULES-AUDIT.md`, `PROGRESS.md` | guesses, rules checked, what is left |

## A card that throws

It never stops the game (`../common/cards/lcg/safety.js`; `guards.js` wraps every registered card function). The move runs
again without the part that failed: an effect or cost for that move only, a constant ability or condition for the rest
of the game, else the one trigger or delayed effect, else the choice is taken back and not offered again. The log
and a notice say so, and the page saves a report. In Node it is off (`safety.strict`), so the tests and `npm run cards`
still show the error, and so does replaying a report: set `safety.strict = false` to replay past it. `safety-test.js`
plays games at every kind of table with one in six card functions broken.

## Running it

Rooms sync through the shared Firebase Realtime Database at `games/starWarsUnlimited/rooms` (the default shape;
no rules of its own). Run it locally with `npm start` (http://localhost:5348/starWarsUnlimited/).

Card data and pictures: [SWU-DB](https://swudb.com). Rulings checked against the Comprehensive Rules (the gmc14
rulebook shelf) with [Forceteki](https://github.com/SWU-Karabast/forceteki) as a second opinion. Star Wars:
Unlimited is © Lucasfilm and Fantasy Flight Games; this is a fan-made, non-commercial implementation.
