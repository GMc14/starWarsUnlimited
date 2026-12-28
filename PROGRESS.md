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
- Lobby: the two-player starter decks, 3 sample decks, a random sample deck, and imported SWU-DB JSON decks.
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
- 2026-12-10: Twilight of the Republic (TWI) playable: all 257 cards (`cards-twi.js`: 213 written, each from its
  Forceteki file; 7 SOR reprints reuse their entries; 37 are keywords only), and the engine pieces it first printed:
  Exploit, Coordinate, Battle Droid and Clone Trooper tokens, two defenders, Clone's copy, a double-sided leader,
  blank leaders, granted actions and When Defeated (RULES-AUDIT.md). Its capture cards use SHD's capture; Outflank,
  Take Captive and Daring Raid (SHD reprints) are written in `cards-twi.js` until SHD's cards land. 21 TWI cases in
  `set-tests/twi-test.js`; a 460-game random TWI deck stress run found no errors. Its two-player starter decks (Ahsoka Tano,
  General Grievous) are published and were added on 2026-12-28.
- 2026-12-10: Legends of the Force (LOF) playable: all 264 cards (`cards-lof.js`, each written from its Forceteki
  file; Guardian of the Whills reuses SOR's entry), the Force token and "use the Force", Hidden, and the engine pieces
  the set needed (RULES-AUDIT.md). 34 LOF cases in `set-tests/lof-test.js`, including bot games with random LOF decks;
  a 150-game random LOF deck stress run found no errors. No official LOF starter deck is known, so no new lobby tile.
- 2026-12-10: Shadows of the Galaxy (SHD) playable: all 262 cards (`cards-shd.js`: 215 written, each from its
  Forceteki file; 15 SOR reprints, 10 reusing their SOR entries and 5 keywords only; 20 keywords only and 12 with no
  text), and the mechanics it first printed, in the engine for every later set: Bounty, Capture and rescue, Smuggle,
  plays from the discard pile, units enemy abilities can't touch, "when this unit attacks and defeats a unit" (the
  `defeats` key) and resources an opponent controls until a unit leaves play (DJ). TWI's Outflank, Take Captive and
  Daring Raid now alias the SHD entries. 64 SHD cases in `set-tests/shd-test.js` (119 set cases in all, 54 rules
  cases); a 430-game random SHD deck stress run found no errors. Its two-player starter decks (The Mandalorian, Moff
  Gideon) are published and were added on 2026-12-28.
- 2026-12-10: Intro Battle: Hoth (IBH) playable: all 104 cards (`cards-ibh.js`, each written from its Forceteki file). The
  set is two fixed decks, now lobby tiles: Leia Organa (IBH_001–052) and Darth Vader (IBH_053–104). Most cards are
  printed two or three times in the set; repeats reuse the first printing's entry, and no card reprints an earlier set.
  No new mechanic. SWU-DB numbers IBH cards 1–104, so `swu-data.mjs` pads every id to three digits (IBH_001). 22 IBH
  cases in `set-tests/ibh-test.js`; the bot matches now include both Hoth decks.
- 2026-12-10: Jump to Lightspeed (JTL): all 262 cards (cards-jtl.js; 3 reprints reuse their Spark of Rebellion
  entries). Engine: Piloting (Pilot units played as upgrades, one Pilot per Vehicle, R2-D2 and Millennium Falcon
  allow one more), Pilot leaders deployed as upgrades and sent home, the X-Wing and TIE Fighter tokens, indirect
  damage (the damaged player assigns it; Devastator and Targeting Computer let the dealer assign), unit arenas from
  the official card database where SWU-DB's are wrong (Kimogila Heavy Fighter, Retrofitted Airspeeder), extra actions, half costs (The
  Starhawk), plays from the opponent's discard pile, bases that change the starting hand, mulligan or deck size, and
  15-copy cards. Tests: 32 set cases in set-tests/jtl-test.js; a 340-game random JTL (and JTL+SOR) bot run found no
  errors. No official JTL starter or sample decks to add.
- 2026-12-10: Secrets of Power (SEC) playable: all 266 cards (`cards-sec.js`: 215 written, each from its Forceteki file; Death
  Trooper, ISB Agent and Viper Probe Droid reuse their SOR entries; 46 are keywords only, Plot included, or vanilla, plus 2 tokens), and the
  mechanics SEC first printed: Plot, disclose and Spy tokens, with the engine pieces the set needed (RULES-AUDIT.md).
  38 SEC cases in `set-tests/sec-test.js`, including bot games with random SEC decks; a 150-game random SEC deck stress
  run found no errors. No official SEC starter deck is known, so no new lobby tile.
- 2026-12-10: Twin Suns 2026 (TS26, the card set) playable: all 84 cards (`cards-ts26.js`, each written from its Forceteki
  file; 6 keywords only or no text; no card reprints an earlier set), played in the two-player game as Forceteki plays
  them with two players ("each opponent" is the opponent). The engine pieces it needed: units that entered play this
  phase, bases healed this phase, "can't attack your base or units", and a card played from a discard pile ignoring
  its aspect penalties (RULES-AUDIT.md). Secret Marriage's Plot is Secrets of Power's keyword. 45 TS26 cases in `set-tests/ts26-test.js`,
  including bot games with random TS26 decks; a 270-game random TS26 deck stress run found no errors. No official TS26
  starter deck is known, so no new lobby tile. The Twin Suns format (3+ players) is GMC-4500.
- 2026-12-10: A Lawless Time (LAW) playable: all 267 cards (`cards-law.js`, each written from its Forceteki file; the
  Alliance X-Wing is SOR's keyword-only unit; Rickety Quadjumper and Street Gang Recruiter reuse their SHD entries). New rules, in the engine for later sets: Credit tokens (created, stolen,
  blanked, defeated while paying any cost: a played card, an action's [C=N], "you may pay N"), the bases' "ignoring 1
  of its aspect penalties", When Attack Ends, "after completing this attack, defeat it", the defender dealing combat
  damage first, an additional regroup phase, using an On Attack ability again, printed power/HP overrides, cards
  discarded from a deck triggering, and more (RULES-AUDIT.md). The board shows each player's Credit tokens. 67 LAW
  cases in `set-tests/law-test.js`, including bot games with decks covering every LAW card; a 120-game random LAW deck
  stress run found no errors. No official LAW starter deck is known, so no new lobby tile.
- 2026-12-10: Icons 2027 (IC27) playable: all 194 cards. 90 are reprints that reuse their first printing's entry
  (`REPRINTS` in `cards-ic27.js`; Betrayed Trust is LAW's); the other 104 are written from their Forceteki files
  (10 are keyword-only or have no text). Preparation is first printed in Ashes of the Empire; since ASH landed it
  reuses that entry. New rules: a leader's starting hand size, extra regroup draws, Count
  Dooku's "ready only 1 ground and 1 space unit", units losing When Defeated abilities, dealing combat damage last,
  Asajj Ventress revealed from the hand as the attacker, an aspect-penalty exemption from the discard pile, "when you
  resource a card", "when you heal your base", and a 'created' event for tokens (RULES-AUDIT.md). 52 IC27 cases in
  `set-tests/ic27-test.js`, including bot games with random IC27 decks; a 40-game random IC27 deck stress run found
  no errors. No official IC27 starter deck is known, so no new lobby tile.
- 2026-12-11: Ashes of the Empire (ASH, GMC-4692) playable: all 264 cards and the Mandalorian token, written from their
  Forceteki files (server/game/cards/08_ASH) in `cards-ash-1.js` … `cards-ash-4.js` (loaded by `cards-ash.js`, by card
  number); no ASH card reprints an earlier set, and Icons 2027's Preparation now reuses ASH's entry. New rules, in the
  engine for later sets: Advantage tokens (+1/+0 each, an upgrade, defeated when that unit's attack or defense ends;
  Eviscerator keeps them), Support (a unit played or a leader deployed may let another unit attack with its other
  abilities; any attack can borrow a card's abilities: Improvised Identity), Mandalorian tokens, and the hooks the
  cards needed (losing keywords, a base damage cap, doubled tokens and searches, doubled and unpreventable damage, a
  unit that is a leader, playing an upgrade from your resources, "the next unit enters play ready", "when upgrades
  attach"; listed in each file's header). The board shows Advantage tokens. 63 ASH cases in `set-tests/ash-test.js`
  (engine, one file per card range, 10 bot games with random ASH decks); a 200-game random ASH deck stress run found no
  errors. No official ASH starter deck is known, so no new lobby tile.
- 2026-12-11: Homeworlds (HMW, GMC-4693) playable: all 272 cards, the Beast token and the Weakness token, written in
  `cards-hmw-1.js` … `cards-hmw-3.js` (loaded by `cards-hmw.js`, by card number) from the printed text, with Forceteki
  (server/game/cards/09_HMW) checked for the leaders and the cards whose wording leaves a choice open (listed in
  `cards-hmw.js`). New rules, in the engine for later sets: Weakness tokens (-1/-1 each, a token upgrade), Beast tokens,
  Fortify (upgrades played onto their controller's base: their constant abilities, triggers and actions work from
  there, and the board lists them on the base), "if you gave a token upgrade this phase", costs paid down "while
  playing this unit" (Greater Sarlacc, The Marauder), and the hooks the cards needed (listed in `cards-hmw.js`). The
  board shows Weakness tokens. 23 HMW cases in `set-tests/hmw-test.js` (engine, one file per card range, 10 bot games
  with random HMW decks); a 200-game random HMW deck stress run found no errors. No official HMW starter deck is known,
  so no new lobby tile.
- 2026-12-11: Homeworlds checked against Forceteki (GMC-4705). Every HMW card with text in 035–226 was compared with
  its Forceteki file. In 227–272, Forceteki was read for the cards where it could rule differently (Dragonboat
  Freighter, Forced Pacification, Booma Ball, Renew, Familiar Strategem, Wrecker, Lakeside Shaaks, Separatist
  Harbinger, Twi'lek Kalikori, Wild Space Wanderer, Mon Cal Cruiser, Ben Kenobi, Ewok Archers, Raiding Party,
  Sandstorm, Surveillance Cruiser, Defoliator Tank, Easy Prey, C-3PO, Imperial Cavalry, Villainous Ambition, Heroic
  Bravery, Queen Amidala, Blockade Ship, Howl, Frenzied Tri-Fighters, Occupation Officer, Ritual Dragon, Awakened
  Exogorth, Gaderffii Stick, Pack Guardian); all of those matched, and the rest of that range (simple stat, draw and
  token cards) was checked against the printed text only. Howl's return is a "may" as printed, though Forceteki makes
  it mandatory. Frenzied Tri-Fighters and Sandcrawler Sales Team still offer token upgrades (cost 0), as SEC's and
  ASH's "upgrade that costs N or less" do. Forceteki asks `card.hasCost()` there, so it may leave tokens out; its
  token cost was not settled. Reprints: Devotion (SOR_070) and Pounce (LOF_224) now reuse their first printing's
  entry (`REPRINTS` in `cards-hmw.js`). The 3 reprinted bases have no text. Changed to match Forceteki:
  - Third Sister stops the chain when a step's damage is all prevented ("if you do").
  - Sando Aqua Monster may choose himself.
  - Nute Gunray: with fewer enemy units than friendly ones, the player chooses which friendly units deal the damage.
  - Tireless Magnaguard: only its owner gets the free play.
  - Chewbacca, Resourceful Wookiee has Overwhelm with no resources.
  - Rex counts gained keywords and granted abilities, and treats a unit that lost its abilities as having none.
  - Trap Field and Boba Fett, Family Found also see units that enter play neither played nor created (a new core.js
    'entered' event, emitted on a rescue, an ejected Pilot and Death From Above).
  - Origin Tree Shyyyo leaves units played as Pilots out of its discount and its count.
  - Commander Gree counts upgrades you control on enemy units.
  - Rebel Operation counts a Rebel leader deployed as a Pilot.
  - Tech, Arena Acklay and Gungi trigger only if they survive.
  - The Chieftain gives a defending Tusken unit its whole Raid, gained Raid included.

  Left as is: Defoliator Tank looks only at the first defender of an attack with two.
- 2026-12-11: Twin Suns engine (GMC-4657, part 1 of GMC-4500): three or four players (CR 11) and the Twin Suns format
  (CR 12, option `format: 'twinSuns'`): turn order clockwise, the action phase ending when every player has passed in
  a row, two leaders each (both give their aspects, each deploys on its own), the blast / plan / initiative counters
  (no pass while one is left; a player who took one passes from then on), attacks on any opponent's units or base
  (targets `b<seat>`; a Sentinel guards only its controller), player elimination (cards leave play, the eliminator
  heals 5) and the game ending with the phase (most HP left wins, ties share), and the 80-card singleton deck rules in
  `deckProblems(deck, { format: 'twinSuns' })` (a lobby value carries the second leader last). Two-player games are
  unchanged.
- 2026-12-11: Twin Suns cards (GMC-4658, part 2 of GMC-4500): every card file swept for three or more players. "An
  opponent" asks the card's player which (`pickOpp` in cards.js; no question with two players or one legal choice),
  "each opponent" / "each enemy base" applies to every opponent (`opps`), "the defending player" is the attacked
  player (`defender`), enemy units are every opponent's (`foes`), and "each player" / "choose 2 players" cover every
  seat. A Bounty goes to whoever defeated or captured the unit. Two-player games play exactly as before. Tests: three
  3-player card cases and a fuzz of 3- and 4-player Twin Suns bot games (easy and medium) with every written card
  dealt into an 80-card singleton deck; the guesses this needed are in GUESSES.md.
- 2026-12-11: Twin Suns lobby and board (GMC-4659, part 3 of GMC-4500): 2–4 seats (`maxPlayers` 4). With three or four,
  a Format row picks Premier (CR 11) or Twin Suns (CR 12); it defaults to Premier, and two players always play Premier.
  Twin Suns decks have rows of their own (`ts0`…`ts3`): two built sample decks (Luke and Leia, Vader and Tarkin) and
  imported SWU-DB decks with two leaders, checked by the Twin Suns deck rules. The board draws every opponent clockwise
  (both leaders, base, arenas, hand count, resources; eliminated players greyed), the counters still in the middle and
  who took the blast and plan, buttons for each counter (no Pass while one is left), and any opponent's units and base
  as attack targets. How to play and the page text cover the format. `render-test.js` draws every position of a
  3-player and a 4-player Twin Suns game and a 3-player Premier game for each seat and a spectator.
- Tests: 54 rules and card cases, bot matches between every deck pairing (with a replay check), and the page drawn
  for every position of four bot games for both seats and a spectator (`npm test`). A random-deck fuzz run (200
  games, every card played) found no errors.
- 2026-12-28: Premier deck legality (set rotation and suspensions, beside Eternal), the Shadows of the Galaxy and
  Twilight of the Republic two-player starters, booster draft, sealed and Trilogy, and the multiplayer rulings
  (RULES-AUDIT.md): enemy resources from any opponent, trigger order for three or more players.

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

- Preconstructed decks with no published list: Twin Suns Master and Apprentice, the Icons 2027 Leia and Vader starters
  ([GMC-5288](https://linear.app/gmc14/issue/GMC-5288)).
- The open points in GUESSES.md.
- Delayed effects falling due together resolve in the order they were made; CR 7.7.4.E has the players choose.
- Units defeated at the same time by one ability fire their triggers one unit at a time, so the players don't order
  them against each other (CR 7.6.10).
- Browser and phone layout checked 2026-12-12 in the browser pane (2 and 4 players, desktop and 375 px phone): the phone board spilled off the screen and is fixed. On a phone, a four-player table's cards are small (the board fits its height); tap a card to read it.
