# Star Wars: Unlimited — guesses

Every decision this version makes where the Comprehensive Rules or an official ruling do not settle the question,
with the simplifications, scope and bot decisions. Written by `node guesses.mjs` from `GUESSES` in `data.js` (the
page's `<!?>` tag shows the same list); do not edit by hand. To settle one: check the card's SWU-DB page (text and
rulings) and the Comprehensive Rules, change the code if needed, and take the entry out of `GUESSES`.

## Rules and scope (3)

1. **Premier only**: two players, Premier rules; Twin Suns (three or more players) is not here yet (a ticket in the game's Linear project).
   Look up: CR 12 "Twin Suns".
   Forceteki: is two-player too ("TODO TWIN SUNS" in Game.ts): a scope decision ([core/Game.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/core/Game.ts)).
2. **Cards you look at**: a card an ability lets you look at in your own deck (Thrawn, a search) stays listed under "You looked at" in your hidden panel until the round ends; cards seen in the other hand stay face up there while they stay in it.
   Look up: nothing: a reminder on the page, not a rule.
   Forceteki: shows the hand once and keeps no list: this reminder is the page's own ([cards/01_SOR/units/ViperProbeDroid.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/cards/01_SOR/units/ViperProbeDroid.ts)).
3. **Bots**: the medium bot plays by rules of thumb (keep the hand, play the most expensive card it can, deploy its leader at once, attack what it can defeat, else the base); the easy bot answers at random. No tuning.
   Look up: nothing: bot behaviour, not a rule.
   Forceteki: has no bots to compare with ([core/Game.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/core/Game.ts)).

## Cards (2)

1. **Chancellor Palpatine // Darth Sidious: each side's traits**: the card data lists both sides' traits together (Force, Separatist, Sith, Republic, Official); here the Palpatine side is Republic, Official and the Sidious side Force, Separatist, Sith, as the printed sides show.
   Look up: the printed card, both faces.
   Cards: [Chancellor Palpatine // Darth Sidious](https://swudb.com/card/TWI/017).
   Forceteki: Forceteki keeps a trait list per side (getPrintedTraits: printedTraits or backsidePrintedTraits), from card data this version does not have; which trait sits on which side is read from the faces' names ([core/card/DoubleSidedLeaderCard.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/core/card/DoubleSidedLeaderCard.ts)).
2. **"When you use the Force" triggers**: they resolve at once, inside the ability that used the Force (Yoda, The Father, Avar Kriss's count), as this engine resolves every trigger; the rules wait until that ability has resolved.
   Look up: CR 7.6 (when triggered abilities resolve).
   Cards: [Yoda](https://swudb.com/card/LOF/101), [The Father](https://swudb.com/card/LOF/260).
   Forceteki: emits onForceUsed as an event of the ability's own window ([gameSystems/UseTheForceSystem.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/gameSystems/UseTheForceSystem.ts)).
