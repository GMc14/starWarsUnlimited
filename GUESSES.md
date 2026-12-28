# Star Wars: Unlimited — guesses

Every decision this version makes where the Comprehensive Rules or an official ruling do not settle the question,
with the simplifications, scope and bot decisions. Written by `node guesses.mjs` from `GUESSES` in `data.js` (the
page's `<!?>` tag shows the same list); do not edit by hand. To settle one: check the card's SWU-DB page (text and
rulings) and the Comprehensive Rules, change the code if needed, and take the entry out of `GUESSES`.

## Rules and scope (9)

1. **Twin Suns lobby decks**: the official site publishes no full 2026 Twin Suns list, so three of the four box decks (Aggressive Negotiations, Improvised Tactics, Blood Brothers) come from a fan transcription OCR'd from photos of the box lists, with two OCR slips corrected (Improvised Tactics' "Maul 003" read as TS26_030 Maul, One Last Lesson; "c-3po" as TS26_015); Master and Apprentice is left out (79 cards read, one of them "Raxus Assembly", which is no card). The two older sample decks stay, built here: Luke Skywalker and Leia Organa, Darth Vader and Grand Moff Tarkin, each with the first 80 different written Spark of Rebellion cards their aspects allow (no Villainy card in the heroes' deck, no Heroism card in the villains').
   Look up: an official Twin Suns starter or sample list, if one is published.
   Forceteki: has no lobby decks: nothing to compare ([core/Game.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/core/Game.ts)).
2. **Twin Suns deck import**: a SWU-DB JSON export's second leader is read from "secondleader" (or "secondLeader" / "leader2"); a deck with two leaders is checked by the Twin Suns deck rules and offered on the Twin Suns rows only.
   Look up: a SWU-DB Twin Suns deck exported as JSON.
   Forceteki: reads no deck files: nothing to compare ([core/Game.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/core/Game.ts)).
3. **Twin Suns: comparing you with "an opponent"**: a constant ability that compares you with "an opponent" (more units, more resources, more cards) is met when any opponent meets it. CR 11.4.2 has the card's player choose the opponent an ability affects, and CR 11.4.5 makes "the defending player" the attacked one, but a comparison affects nobody and no rule says which opponent it reads.
   Look up: each card's rulings for multiplayer.
   Forceteki: is two-player only: nothing to compare ([core/Game.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/core/Game.ts)).
4. **Twin Suns: one player left**: CR 12.7.1 ends the game with the phase in which a player was eliminated; when every player but one (or every player) is eliminated, this version ends it at once instead, as the lone player's turns could only change the result by destroying their own base.
   Look up: a ruling on a lone player playing the phase out, if one is published.
   Forceteki: is two-player only: nothing to compare ([core/Game.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/core/Game.ts)).
5. **Twin Suns: who eliminated a player**: the player who heals 5 is the one who last dealt damage to the eliminated player's base, through combat or a card ability; damage for drawing from an empty deck has no dealer, and nobody heals.
   Look up: CR 12.6.2 ("such as by being the last player to damage the eliminated player's base").
   Forceteki: is two-player only: nothing to compare ([core/Game.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/core/Game.ts)).
6. **Booster odds (draft and sealed)**: the slots are published (1 leader, 1 base or token, 9 commons, 3 uncommons, 1 rare or legendary, 1 foil) and legendaries at about 1 pack in 8 to Twilight of the Republic and 1 in 5 after. Guessed: a rare leader in 1 pack of 6; the foil common 70%, uncommon 20%, rare 8%, legendary 2%; a rare base (to A Lawless Time) as likely as any one rare card in the rare slot; no common or uncommon twice in a pack except through the foil; no Special cards; the base slot always a common base.
   Look up: per-slot pull rates from Fantasy Flight Games.
   Forceteki: opens no packs: nothing to compare. Searched: starwarsunlimited.com product and news pages, the Comprehensive Rules 9.0 and Event Guide 1.6, which give no odds ([core/Game.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/core/Game.ts)).
7. **Trilogy: who takes the initiative in games 2 and 3**: each game is set up like any other, with a random player choosing who has the initiative.
   Look up: a ruling on setup between Trilogy games (CR 9.3.3 and the Event Guide say nothing).
   Forceteki: plays no match: nothing to compare ([core/Game.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/core/Game.ts)).
8. **Cards you look at**: a card an ability lets you look at in your own deck (Thrawn, a search) stays listed under "You looked at" in your hidden panel until the round ends; cards seen in the other hand stay face up there while they stay in it.
   Look up: nothing: a reminder on the page, not a rule.
   Forceteki: shows the hand once and keeps no list: this reminder is the page's own ([cards/01_SOR/units/ViperProbeDroid.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/cards/01_SOR/units/ViperProbeDroid.ts)).
9. **Bots**: the medium bot plays by rules of thumb (keep the hand, play the most expensive card it can, deploy its leader at once, attack what it can defeat, else the base); the easy bot answers at random. No tuning.
   Look up: nothing: bot behaviour, not a rule.
   Forceteki: has no bots to compare with ([core/Game.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/core/Game.ts)).

## Cards (3)

1. **Twin Suns: one enemy base or one opponent's resources**: "for each Heroism card, deal 1 damage to an enemy base" (For a Cause I Believe In) deals it all to one enemy base its player chooses; "3 enemy resources" (Scanning Officer, Elia Kane) and "2 enemy resources" (The Wrong Ride) are one opponent's, chosen by the card's player.
   Look up: the cards' rulings for multiplayer.
   Cards: [For a Cause I Believe In](https://swudb.com/card/SOR/152), [Scanning Officer](https://swudb.com/card/SHD/114), [Elia Kane](https://swudb.com/card/SEC/242), [The Wrong Ride](https://swudb.com/card/SEC/235).
   Forceteki: is two-player only: nothing to compare ([core/Game.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/core/Game.ts)).
2. **Twin Suns: "you lose the game" / "you win the game"**: with three or more players, Final Showdown's player is eliminated at the start of the regroup phase (the rest play on), and Confidence in Victory's player wins the game outright.
   Look up: CR 11.3 (player elimination); the cards' rulings.
   Cards: [Final Showdown](https://swudb.com/card/SHD/208), [Confidence in Victory](https://swudb.com/card/SEC/145).
   Forceteki: is two-player only: nothing to compare ([core/Game.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/core/Game.ts)).
3. **Two defenders: "the defender"**: when a unit attacks 2 units (Darth Maul) and has an ability that names "the defender" or "the defending unit" (gained through Support, Improvised Identity, an upgrade or an event), the ability applies to each of them, and a cost in it is paid once (Defoliator Tank); "the defending unit was defeated" is met by either. Corner the Prey still counts the damage on the first only. CR 9.0 and the card database say nothing about a second defender.
   Look up: a ruling on abilities that name "the defending unit" while Darth Maul attacks two.
   Cards: [Darth Maul](https://swudb.com/card/TWI/135), [Defoliator Tank](https://swudb.com/card/HMW/248), [R5-D4](https://swudb.com/card/ASH/156).
   Forceteki: applies the ability to every defender (getAllTargets) ([cards/09_HMW/units/DefoliatorTank.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/cards/09_HMW/units/DefoliatorTank.ts)).
