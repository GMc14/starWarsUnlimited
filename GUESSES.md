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
3. **Twin Suns: "an opponent" with no choice to make**: a card that names "an opponent" asks its player which, except where the wording ties it to one player: "the defending player" is the attacked unit's controller or the attacked base's owner, and a constant ability that compares you with "an opponent" (more units, more resources, more cards) is met when any opponent meets it.
   Look up: CR 11.4.2 and each card's rulings.
   Forceteki: is two-player only: nothing to compare ([core/Game.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/core/Game.ts)).
4. **Twin Suns: Bounties**: with three or more players, the player who defeated or captured the unit collects its Bounty (an ability's controller, or the other side of the attack); when the unit's own controller did it, the next opponent clockwise collects.
   Look up: CR 7.5.13 ("your opponent collects its bounty").
   Forceteki: is two-player only: nothing to compare ([abilities/keyword/BountyAbility.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/abilities/keyword/BountyAbility.ts)).
5. **Twin Suns: one player left**: when every player but one (or every player) is eliminated, the game ends at once rather than at the end of the phase: nobody is left to play the phase out.
   Look up: CR 12.7.1 (the game ends once the current phase ends).
   Forceteki: is two-player only: nothing to compare ([core/Game.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/core/Game.ts)).
6. **Twin Suns: who eliminated a player**: the player who heals 5 is the one who last dealt damage to the eliminated player's base, through combat or a card ability; damage for drawing from an empty deck has no dealer, and nobody heals.
   Look up: CR 12.6.2 ("such as by being the last player to damage the eliminated player's base").
   Forceteki: is two-player only: nothing to compare ([core/Game.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/core/Game.ts)).
7. **Twin Suns: the initiative after its holder is eliminated**: the counter goes back to the middle, available; if nobody takes it before the round ends, the next player clockwise from the eliminated one starts the next round.
   Look up: CR 11.3.4, 11.2.3.
   Forceteki: is two-player only: nothing to compare ([core/Game.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/core/Game.ts)).
8. **Cards you look at**: a card an ability lets you look at in your own deck (Thrawn, a search) stays listed under "You looked at" in your hidden panel until the round ends; cards seen in the other hand stay face up there while they stay in it.
   Look up: nothing: a reminder on the page, not a rule.
   Forceteki: shows the hand once and keeps no list: this reminder is the page's own ([cards/01_SOR/units/ViperProbeDroid.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/cards/01_SOR/units/ViperProbeDroid.ts)).
9. **Bots**: the medium bot plays by rules of thumb (keep the hand, play the most expensive card it can, deploy its leader at once, attack what it can defeat, else the base); the easy bot answers at random. No tuning.
   Look up: nothing: bot behaviour, not a rule.
   Forceteki: has no bots to compare with ([core/Game.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/core/Game.ts)).

## Cards (5)

1. **Twin Suns: one enemy base or one opponent's resources**: "for each Heroism card, deal 1 damage to an enemy base" (For a Cause I Believe In) deals it all to one enemy base its player chooses; "3 enemy resources" (Scanning Officer, Elia Kane) and "2 enemy resources" (The Wrong Ride) are one opponent's, chosen by the card's player.
   Look up: the cards' rulings for multiplayer.
   Cards: [For a Cause I Believe In](https://swudb.com/card/SOR/152), [Scanning Officer](https://swudb.com/card/SHD/114), [Elia Kane](https://swudb.com/card/SEC/242), [The Wrong Ride](https://swudb.com/card/SEC/235).
   Forceteki: is two-player only: nothing to compare ([core/Game.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/core/Game.ts)).
2. **Twin Suns: "the player to their right"**: turns go clockwise in seat order, so the player to your right is the previous seat (Impropriety Among Thieves: each player takes the chosen unit of the player to their right; Reveal Intentions: each player discards from that player's hand).
   Look up: CR 11.2.3 (play passes clockwise).
   Cards: [Impropriety Among Thieves](https://swudb.com/card/TWI/204), [Reveal Intentions](https://swudb.com/card/TS26/080).
   Forceteki: is two-player only: nothing to compare ([core/Game.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/core/Game.ts)).
3. **Twin Suns: "you lose the game" / "you win the game"**: with three or more players, Final Showdown's player is eliminated at the start of the regroup phase (the rest play on), and Confidence in Victory's player wins the game outright.
   Look up: CR 11.3 (player elimination); the cards' rulings.
   Cards: [Final Showdown](https://swudb.com/card/SHD/208), [Confidence in Victory](https://swudb.com/card/SEC/145).
   Forceteki: is two-player only: nothing to compare ([core/Game.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/core/Game.ts)).
4. **Chancellor Palpatine // Darth Sidious: each side's traits**: the card data lists both sides' traits together (Force, Separatist, Sith, Republic, Official); here the Palpatine side is Republic, Official and the Sidious side Force, Separatist, Sith, as the printed sides show.
   Look up: the printed card, both faces.
   Cards: [Chancellor Palpatine // Darth Sidious](https://swudb.com/card/TWI/017).
   Forceteki: Forceteki keeps a trait list per side (getPrintedTraits: printedTraits or backsidePrintedTraits), from card data this version does not have; which trait sits on which side is read from the faces' names ([core/card/DoubleSidedLeaderCard.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/core/card/DoubleSidedLeaderCard.ts)).
5. **"When you use the Force" triggers**: they resolve at once, inside the ability that used the Force (Yoda, The Father, Avar Kriss's count), as this engine resolves every trigger; the rules wait until that ability has resolved.
   Look up: CR 7.6 (when triggered abilities resolve).
   Cards: [Yoda](https://swudb.com/card/LOF/101), [The Father](https://swudb.com/card/LOF/260).
   Forceteki: emits onForceUsed as an event of the ability's own window ([gameSystems/UseTheForceSystem.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/gameSystems/UseTheForceSystem.ts)).
