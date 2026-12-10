# Star Wars: Unlimited — rules audit

Source: the Comprehensive Rules v8.0 (**CR**, on the gmc14 rulebook shelf, BGG 387866), with Forceteki as a second
opinion where the CR leaves a card open. Code is in `rules.js` unless noted (`core.js` for computed values and
damage, `cards.js` for abilities); tests are the named cases in `rules-test.js`.

## Setup and the round (CR 5)

| Rule | Code | Test |
|---|---|---|
| Random player chooses who takes the initiative; draw 6; one mulligan each, initiative player first; resource exactly 2, ready (CR 5.2) | `exec` `_start`, `mull`, `res` | "setup: flip, initiative, six cards…" |
| Action phase: alternate one action; two consecutive passes end it (CR 5.4) | `exec` `pass`, `rotate` | "passing: two passes in a row…", "a pass, then an action, then a pass…" |
| Take the initiative: counts as passing for the rest of the phase; right after the opponent's pass it ends the phase (CR 1.15.5) | `exec` `init` | "taking the initiative…", "taking the initiative right after…" |
| Regroup: start (phase effects expire), draw 2, resource 0–1 starting with the active player, exhausted; ready all; round effects expire (CR 5.5) | `endAction`, `endRegroup` | "passing: …regroup draws 2…" |
| Empty deck: 3 damage per card not drawn | `core.js` `draw` | "an empty deck…" |
| A base at 0 HP loses at once; both at once: a draw (CR 5.6) | `core.js` `checkOver`, `finishGame` | "a base at 0 HP ends the game…" |

## Costs (CR 8.1)

| Rule | Code | Test |
|---|---|---|
| +2 per aspect icon not covered one for one by the leader's and base's icons | `aspectPenalty` | "aspect penalty…" |
| Increases before decreases, never below 0; additional costs (Saw Gerrera) | `playCost`, `playCard` | "Del Meeko…", "Saw Gerrera…" |

## Units, combat and keywords (CR 3, 7.5, 8)

| Rule | Code | Test |
|---|---|---|
| Units enter exhausted (unless an ability says ready); Experience +1/+1; Shield prevents one instance of damage | `playCard`, `core.js` `calc`, `damage` | "Experience tokens…", "Shield tokens…" |
| Attack: exhaust, On Attack, simultaneous combat damage, defeat; a base deals no damage back | `doAttack` | "attack: both deal combat damage…", "attacking a base…" |
| Sentinel: per attacker's arena (Forceteki AttackStepsSystem the same); Saboteur ignores it and defeats Shields | `attackTargets`, `doAttack` | "Sentinel: …" |
| Overwhelm: excess to the base, not through a Shield, all to the base if the defender left (CR 7.5.7) | `doAttack` | "Overwhelm…" |
| Grit, Raid (stacks), Restore (stacks) | `core.js` `calc`, `doAttack` | "Raid and Grit…", "Restore…" |
| Ambush attacks an enemy unit only, and only if one exists | `ambush` | "Ambush…" |
| Shielded | `playCard`, `deployLeader` | "Shielded…" |
| Upgrades attach to any unit unless the text limits them; they are defeated with the unit | `upgradeHosts`, `attach`, `core.js` `leavePlay` | "upgrades…", "Traitorous…" |

## Leaders and bases (CR 3.4)

| Rule | Code | Test |
|---|---|---|
| Deploy as an epic action at N resources, exhausted or not, to the ground arena ready, once a game | `listAbilities`, `deployLeader` | "deploying a leader…" |
| A defeated leader unit returns exhausted; its other leader-side abilities stay usable | `core.js` `leavePlay` | "deploying a leader…" |
| Base epic actions once a game | `listAbilities`, `useAbility` | "base epic action…" |

## Triggered abilities (CR 7.6)

| Rule | Code | Test |
|---|---|---|
| Triggers resolve after the event; simultaneous ones: the active player chooses whose resolve first, each player picks which of theirs is next (7.6.10, ../common/lib/triggers.js); a unit's own abilities (When Played, On Attack, When Attacked, When Defeated, Ambush) share the window with other cards' reactions, as in Forceteki's TriggerWindowBase | `core.js` `emit`, `selfItems`; `rules.js` `playCard`, `doAttack` | the card cases |
| When Defeated uses last known information (the controller when it left play) | `core.js` `defeat` | "Superlaser Technician…" |

## Cards checked against Forceteki

I Am Your Father (the unit's controller says no: the player draws 3), Relentless, Millennium Falcon (pays before the
ready step), Snapshot Reflexes (an upgrade), General Krell (a gained When Defeated: units defeated with him still draw), Smoke and Cinders (both choose, then discard together), Regional Governor and Chimaera (every non-leader, non-base, non-token name), Boba Fett's leader (your own
resources), Strafing Gunship (Sentinel per its own arena).

## Shadows of the Galaxy mechanics (CR 7.5, 8)

The engine part of each is in `core.js` / `rules.js`; the test cases are in `set-tests/shd-test.js` (made-up test
cards, so they hold for every later set too).

| Rule | Code | Test |
|---|---|---|
| Bounty: when the unit is defeated or captured, the opponent of its controller may collect it (optional, CR 7.5.13.E); printed, gained from upgrades (grant.bounty) and lasting effects; a unit that lost its abilities has none; "bounty collected" is an event (Bossk) | `core.js` `bountiesOf`, `collectBounty`, `defeat`, `capture` | "Bounty: …" |
| Capture: a non-leader unit leaves play (upgrades defeated, tokens and damage gone) and is guarded by the captor; when the guard leaves play its captured cards are rescued: they enter play exhausted under their owner's control (Forceteki CaptureSystem, RescueSystem) | `core.js` `capture`, `leavePlay`, `rescue` | "Capture: …", "Rescue: …" |
| Smuggle: a resource with Smuggle may be played for its smuggle cost (aspect penalty from the cost's own icons, plus any extra cost); it pays first, and the top card of the deck replaces it, exhausted (Forceteki PlayCardAction) | `rules.js` `printedSmuggle`, `smuggleOpts`, `paySmuggle`, `playCost`, `legalActions` | "Smuggle: …" |
| Cards played from the discard pile (fx `playDisc`, a card's own `fromDisc`) | `rules.js` `discPlay`, `legalActions` | "A card may be played from the discard pile…" |
| "Can't be captured, damaged, or defeated by enemy card abilities": the controller of the ability resolving (core.js `asActor`); combat damage and having no HP left are not abilities | `core.js` `protectedFrom`, `damage`, `defeat`, `capture` | "A unit protected from enemy card abilities…" |
| "At the start of the regroup phase" (delayed effects, triggers, "you lose the game"); "can't ready"; "loses its current abilities and can't gain abilities"; "when a unit is dealt combat damage"; attacks recorded per phase | `rules.js` `endAction`, `doAttack`; `core.js` `cantReady`, `abilLost`, `calc` | the card cases |

## Jump to Lightspeed mechanics (CR 3.4, 7.5, 8)

The engine part of each is in `core.js` / `rules.js`; the cards are in `cards-jtl.js`, the test cases in
`set-tests/jtl-test.js`.

| Rule | Code | Test |
|---|---|---|
| Piloting: a Pilot unit may be played as an upgrade on a friendly Vehicle without a Pilot, for its Piloting cost (aspect penalty from that cost's icons); it is an upgrade while attached ("played as an upgrade"), and its printed upgrade stats apply; R2-D2 ignores the limit and, like Millennium Falcon, lets one more Pilot on | `core.js` `canPilot`, `pilotLimit`, `pilotsOn`; `rules.js` `pilotingCost`, `canPlay`, `playCard`, `attach` | "Piloting: …" |
| Pilot leaders: "Deploy this leader as an upgrade on a friendly Vehicle without a Pilot"; when the upgrade leaves play the leader returns to its base zone exhausted, and may deploy again | `rules.js` `listAbilities`, `deployPilot`; `core.js` `detach`, `leaderHome` | "Pilot leader: …", "Poe Dameron (leader) …" |
| A Pilot upgrade that would be defeated may be replaced (Luke Skywalker, L3-37); "this upgrade can't be defeated by enemy card abilities" (`upImmune`) is apart from "the attached unit can't be defeated" (`immune`) | `core.js` `upgradeDefeated`, `immuneNow` | "Luke Skywalker (Pilot) …", "L3-37 …", "Chewbacca as a Pilot …" |
| X-Wing and TIE Fighter tokens: token units, removed from the game when they leave play | `core.js` `createToken`, `xWings`, `tieFighters`, `moveTo` | "tokens: …" |
| Indirect damage: the damaged player assigns it among their units and base, unpreventable; Devastator / Targeting Computer give the dealer the assigning; Hunting Aggressor adds 1 to opponents | `core.js` `indirect` | "indirect damage: …" |
| Leaders deploy to the arena printed on them (Grand Admiral Thrawn: space); an action that deploys a leader (Admiral Trench) is not the Epic Action | `rules.js` `deployLeader`, `listAbilities` | "leader arena: …", "Admiral Trench: …" |
| Extra action (Kazuda Xiono); half costs, ability costs too (The Starhawk); playing from the opponent's discard pile (Stolen AT-Hauler) | `rules.js` `extraAction`, `halved`, `legalActions` | the card cases |
| Bases: starting hand size and no mulligan (Colossus, Nabat Village), minimum deck size (Data Vault, Thermal Oscillator); a card that allows 15 copies (Swarming Vulture Droid) | `rules.js` `startHand`, `noMulligan`; `data.js` `deckProblems` | "deck rules: …", "Nabat Village: …" |
