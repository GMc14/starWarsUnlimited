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

Every card guess has been settled against Forceteki (2026-12-09).
