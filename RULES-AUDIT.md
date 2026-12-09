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
