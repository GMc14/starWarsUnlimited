# Star Wars: Unlimited — progress

## Done (first version, 2026-12-07)

- Premier rules for two players: setup (coin flip, initiative choice, 6 cards, one mulligan each with the initiative
  player first, 2 ready resources), the action phase (play, attack, action ability, take the initiative, pass; two
  passes in a row end it; taking the initiative right after a pass ends it), the regroup phase (draw 2, resource 0
  or 1 starting with the initiative player, ready), an empty deck dealing 3 damage per card not drawn, the game
  ending when a base has no HP left (both at once: a draw).
- Costs with the aspect penalty, increases and decreases; leaders deploying ready to the ground arena once a game
  and returning exhausted when defeated; base epic actions once a game.
- Combat: simultaneous damage, "deals combat damage first", Overwhelm (not through a Shield; all to the base when
  the defender is gone), Sentinel per arena, Saboteur, Shield and Experience tokens, upgrades.
- Every Spark of Rebellion card (cards.js). No card is left unwritten: `deckProblems` refuses only cards from later
  sets, which arrive with their tickets.
- Lobby: 2 starter decks, 3 sample decks, a random sample deck, and imported SWU-DB JSON decks.
- 2026-12-08: what just happened plays as beats (the shared ../common/cards/playback.js: a banner per log line,
  named cards lit, base damage floating up; bots wait), and simultaneous triggers are ordered by the players
  (../common/lib/triggers.js, CR 7.6.10).
- 2026-12-08: takebacks (../common/board/engine.js): your own last move, unless it drew or showed you anything hidden
  (a deck's order, the other hand or face-down resources, a look at cards). Lasting peeks (../common/lib/known.js):
  cards seen in the other hand (Viper Probe Droid, Bodhi Rook, Spark of Rebellion) and units returned to their owner's hand
  stay face up to the seat that saw them, on later turns too, until they leave that hand; the log names them.
- 2026-12-09: every guess checked against Forceteki. Changed to match it: a unit's own abilities, Ambush and other
  cards' reactions now share one trigger window the players order; General Krell's draw is each other unit's gained
  When Defeated (units defeated with him draw); Smoke and Cinders discards for both players at once. Matched and
  removed: card naming, Relentless, Snapshot Reflexes, Millennium Falcon. Kept: Premier only, the "You looked at"
  reminder, bots (GUESSES.md). A 200-game random-deck stress run (every card played, 2765 takebacks
  redone) found no errors.
- 2026-12-10: Jump to Lightspeed (JTL): all 262 cards (cards-jtl.js; 3 reprints reuse their Spark of Rebellion
  entries). Engine: Piloting (Pilot units played as upgrades, one Pilot per Vehicle, R2-D2 and Millennium Falcon
  allow one more), Pilot leaders deployed as upgrades and sent home, the X-Wing and TIE Fighter tokens, indirect
  damage (the damaged player assigns it; Devastator and Targeting Computer let the dealer assign), leaders that
  deploy to space (the official card database's arena now wins over SWU-DB's), extra actions, half costs (The
  Starhawk), plays from the opponent's discard pile, bases that change the starting hand, mulligan or deck size, and
  15-copy cards. Tests: 32 set cases in set-tests/jtl-test.js; a 340-game random JTL (and JTL+SOR) bot run found no
  errors. No official JTL starter or sample decks to add.
- Tests: 54 rules and card cases, bot matches between every deck pairing (with a replay check), and the page drawn
  for every position of four bot games for both seats and a spectator (`npm test`). A random-deck fuzz run (200
  games, every card played) found no errors.

## Bot win rates (medium vs medium, 16 games per deck, information only)

luke 8/16, vader 5/16, sabine 13/16, boba 10/16, tarkin 4/16 (from `npm test`; no bot tuning).

## Tickets (Linear project starWarsUnlimited): every later set is one issue, GMC-4489, a checklist in release order

| Ticket | Set |
|---|---|
| [GMC-4489](https://linear.app/gmc14/issue/GMC-4489) | Shadows of the Galaxy (SHD) |
| [GMC-4489](https://linear.app/gmc14/issue/GMC-4489) | Twilight of the Republic (TWI) |
| [GMC-4489](https://linear.app/gmc14/issue/GMC-4489) | Jump to Lightspeed (JTL) |
| [GMC-4489](https://linear.app/gmc14/issue/GMC-4489) | Legends of the Force (LOF) |
| [GMC-4489](https://linear.app/gmc14/issue/GMC-4489) | Intro Battle: Hoth (IBH) |
| [GMC-4489](https://linear.app/gmc14/issue/GMC-4489) | Secrets of Power (SEC) |
| [GMC-4489](https://linear.app/gmc14/issue/GMC-4489) | A Lawless Time (LAW) |
| [GMC-4489](https://linear.app/gmc14/issue/GMC-4489) | Twin Suns 2026 (TS26) |
| [GMC-4489](https://linear.app/gmc14/issue/GMC-4489) | Ashes of the Empire (ASH) |
| [GMC-4489](https://linear.app/gmc14/issue/GMC-4489) | Homeworlds (HMW) |
| [GMC-4489](https://linear.app/gmc14/issue/GMC-4489) | Icons 2027 (IC27) |
| [GMC-4500](https://linear.app/gmc14/issue/GMC-4500) | Twin Suns, the multiplayer format |

## Not done

- Browser and phone layout checks: the site-wide layout tickets cover them (no per-game ticket).
