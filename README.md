# Star Wars: Unlimited

Fantasy Flight Games' two-player trading card game (2024), Spark of Rebellion, as a gmc14.com browser game. Each
player has a leader, a base and a deck of 50 or more cards. In the action phase players alternate one action at a
time: play a unit, event or upgrade by exhausting resources, attack with a ready unit (an enemy unit in its arena,
space or ground, or the base), use an action ability, take the initiative, or pass. The regroup phase draws 2 each,
adds a resource and readies everything. Destroy the opponent's base to win. BoardGameGeek
[387866](https://boardgamegeek.com/boardgame/387866).

## Status

**Playable (alpha)**, private until the owner has tried it.

- **Every Spark of Rebellion card** (252, from SWU-DB's API) with its abilities: 18 leaders (both sides, deploying
  as an epic action), 12 bases (epic actions), units, events, upgrades, Shield and Experience tokens, and the
  keywords Ambush, Grit, Overwhelm, Raid, Restore, Saboteur, Sentinel and Shielded. The aspect penalty is applied.
- **Decks**: the two-player starter decks (Luke Skywalker and Darth Vader; The Mandalorian and Moff Gideon; Ahsoka Tano and General Grievous), Intro Battle: Hoth's two fixed decks (Leia
  Organa, Darth Vader), three sample built decks (Sabine Wren aggro,
  Boba Fett cunning, Grand Moff Tarkin command), and any deck imported from SWU-DB as JSON (saved in the browser,
  then a lobby tile for each seat).
- **Two players**: against a bot (easy or medium), pass and play, or online rooms.
- Later sets and Twin Suns are tickets in the game's Linear project (see PROGRESS.md).

## Files

| File | What |
|---|---|
| `index.html`, `starWarsUnlimited.js`, `starWarsUnlimited.css` | the page: board, hand, questions, deck import |
| `rules.js` | setup, the action and regroup phases, costs, combat, leaders, the rules object the table drives |
| `core.js` | card instances, zones, power/HP/keywords, damage, defeat, triggers, decisions (a move is run again with its answers), on the shared LCG library (`../common/cards/lcg/`: `state.js`, `effects.js`, `values.js`, `decide.js`, `windows.js`, `secrets.js`) |
| `cards.js` | every Spark of Rebellion card's abilities |
| `guards.js` | wraps every card function, so a card that throws is left out |
| `data.js` | decks, SWU-DB import, deck checks, GUESSES |
| `bot.js` | the bots (rules of thumb, no search) |
| `cards-data.js`, `art/`, `art-list.js` | card data and pictures, written by `npm run data` (`swu-data.mjs`) from SWU-DB |
| `rules-test.js`, `safety-test.js`, `render-test.js` | `npm test` |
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
