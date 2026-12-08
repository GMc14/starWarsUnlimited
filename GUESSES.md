# Star Wars: Unlimited — guesses

Every decision this version makes where the Comprehensive Rules or an official ruling do not settle the question,
with the simplifications, scope and bot decisions. Written by `node guesses.mjs` from `GUESSES` in `data.js` (the
page's `<!?>` tag shows the same list); do not edit by hand. To settle one: check the card's SWU-DB page (text and
rulings) and the Comprehensive Rules, change the code if needed, and take the entry out of `GUESSES`.

## Rules and scope (4)

1. **A unit's own abilities before other cards' reactions**: when several abilities trigger together the players order them (the active player chooses whose resolve first, then each picks which of theirs is next: CR 7.6.10), but a unit's own When Played, On Attack and similar abilities resolve before other cards' reactions to the same event, and Ambush last, without asking.
   Look up: CR 7.6.9–10 (triggered abilities at the same time): whether a unit's own When Played belongs in the same window as other cards' "when a unit is played" reactions.
   Forceteki: [core/gameSteps/abilityWindow/TriggeredAbilityWindow.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/core/gameSteps/abilityWindow/TriggeredAbilityWindow.ts).
2. **Premier only**: two players, Premier rules; Twin Suns (three or more players) is not here yet (a ticket in the game's Linear project).
   Look up: CR 12 "Twin Suns".
   Forceteki: [core/Game.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/core/Game.ts).
3. **Cards you look at**: a card an ability lets you look at (Thrawn, Viper Probe Droid, a search) stays listed under "You looked at" in your hidden panel until the round ends.
   Look up: nothing: a reminder on the page, not a rule.
   Forceteki: [cards/01_SOR/units/ViperProbeDroid.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/cards/01_SOR/units/ViperProbeDroid.ts).
4. **Bots**: the medium bot plays by rules of thumb (keep the hand, play the most expensive card it can, deploy its leader at once, attack what it can defeat, else the base); the easy bot answers at random. No tuning.
   Look up: nothing: bot behaviour, not a rule.
   Forceteki: [core/Game.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/core/Game.ts).

## Cards (6)

1. **Naming a card**: Regional Governor and Chimaera offer every Spark of Rebellion card name; a name from a later set cannot matter while only Spark of Rebellion is played.
   Look up: the list again once later sets are lobby options.
   Cards: [Regional Governor](https://swudb.com/card/SOR/062), [Chimaera](https://swudb.com/card/SOR/185).
   Forceteki: [cards/01_SOR/units/RegionalGovernor.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/cards/01_SOR/units/RegionalGovernor.ts).
2. **General Krell**: his ability is a reaction on Krell himself ("another friendly unit is defeated: you may draw"), so a unit defeated at the same moment as Krell (Superlaser Blast, Bombing Run) does not draw; Forceteki gives each other friendly unit the When Defeated ability instead.
   Look up: whether units defeated together with Krell keep the gained ability (CR "last known information").
   Cards: [General Krell](https://swudb.com/card/SOR/105).
   Forceteki: [cards/01_SOR/units/GeneralKrellHeartlessTactician.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/cards/01_SOR/units/GeneralKrellHeartlessTactician.ts).
3. **Relentless**: the first event each opponent plays in the round loses its abilities, counting events played before Relentless entered play that round (Forceteki counts events played this phase, which is the same action phase).
   Look up: the card's rulings.
   Cards: [Relentless](https://swudb.com/card/SOR/089).
   Forceteki: [cards/01_SOR/units/RelentlessKonstantinesFolly.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/cards/01_SOR/units/RelentlessKonstantinesFolly.ts).
4. **Snapshot Reflexes**: SWU-DB lists it as an event; it is played here as the upgrade it is (Learned trait, attach to a unit), as Forceteki has it.
   Look up: the printed card.
   Cards: [Snapshot Reflexes](https://swudb.com/card/SOR/215).
   Forceteki: [cards/01_SOR/upgrades/SnapshotReflexes.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/cards/01_SOR/upgrades/SnapshotReflexes.ts).
5. **Smoke and Cinders**: the player who played it keeps their 2 cards first, then the opponent, who sees what was discarded.
   Look up: whether both players choose at the same time.
   Cards: [Smoke and Cinders](https://swudb.com/card/SOR/174).
   Forceteki: [cards/01_SOR/events/SmokeAndCinders.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/cards/01_SOR/events/SmokeAndCinders.ts).
6. **Millennium Falcon**: she asks for her 1 resource as the regroup phase's ready step begins, before anything readies (Forceteki: onRegroupPhaseReadyCards), so with no ready resource left she goes back to hand.
   Look up: the card's rulings.
   Cards: [Millennium Falcon](https://swudb.com/card/SOR/193).
   Forceteki: [cards/01_SOR/units/MillenniumFalconPieceOfJunk.ts](https://github.com/SWU-Karabast/forceteki/blob/main/server/game/cards/01_SOR/units/MillenniumFalconPieceOfJunk.ts).
