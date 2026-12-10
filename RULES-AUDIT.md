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

## Twilight of the Republic (TWI): the rules it brings

Tests are the named cases in `set-tests/twi-test.js`.

| Rule | Code | Test |
|---|---|---|
| Exploit N: while playing, defeat up to N of your units, 2 less each; asked as "Trigger Exploit" / "Play without Exploit", and forced (the fewest units that make it affordable) when the resources alone are short (Forceteki ExploitCostAdjuster) | `exploitOf`, `payExploit`, `canPlay` | "Exploit: …" (two cases) |
| The units defeated by Exploit: their When Defeated and reactions share the card's When Played window (events: after the event resolves) | `core.js` `holdTriggers`; `playCard` | "Exploit's defeats resolve with When Played…" |
| Coordinate: the ability or keyword is on while its controller has 3 or more units, this one included | `core.js` `coordinated`, `abilOf` (`coord`) | "Coordinate: Echo…", "Ki-Adi-Mundi…" |
| Battle Droid (1/1) and Clone Trooper (2/2) tokens: enter exhausted unless a card says ready; leave the game when they leave play; never in a deck | `core.js` `createToken`, `moveTo`; `data.js` `deckProblems` | "TWI tokens…", "Tokens leave the game…" |
| A unit that can attack 2 units: the second defender is any other legal target, the damage is simultaneous, Overwhelm sums the excess (Darth Maul) | `doAttack` | "Darth Maul…" |
| Enter play as a copy (Clone): printed attributes of the copied unit, plus the Clone trait, not unique; it is Clone again when it leaves | `playCard` (`preEnter`), `core.js` `data`, `traitsOf`, `isUnique`, `moveTo` | "Clone enters play as a copy…" |
| A double-sided leader (Chancellor Palpatine // Darth Sidious): one side's name, aspects, traits and abilities at a time | `core.js` `data` (`sides`), `abilOf` (`back`) | "Chancellor Palpatine flips…" |
| Leaders lose their abilities except epic actions and can't gain any (Brain Invaders) | `core.js` `abilLost`, `selfItems` | "Brain Invaders…" |
| An ability on every unit, enemy units too (Satine Kryze); an action an upgrade gives (Strategic Acumen) | `listAbilities` (`giveAction`) | "Satine Kryze…" |
| Playing a card from a discard pile for this phase (Aid from the Innocent): once, as the card is a new object after it moves | `exec` `play`, `discPlay` | the random-deck run |
| An upgrade's host is chosen before its cost is paid (Grievous's Wheel Bike costs less on General Grievous) | `playCard`, `canPlay` | "Grievous's Wheel Bike…" |
| "Can't be defeated or returned to hand by enemy card abilities" (Shadowed Intentions): the rules' own defeats (0 HP) still happen | `core.js` `immuneNow`, `defeat`, `bounce` | — |

Read from the printed text where Forceteki differs: Sabine Wren, You Can Count On Me deals her 2 damage to "a ground
unit" (Forceteki: an enemy ground unit).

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

## Legends of the Force mechanics

The engine part of each is in `core.js` / `rules.js`; the cards are in `cards-lof.js`, the test cases in `set-tests/lof-test.js`.

| Rule | Code | Test |
|---|---|---|
| The Force token: "the Force is with you" gives a player the token (never a second one); "use the Force" spends it, counts for the phase (Avar Kriss) and is an event ("when you use the Force": Yoda, The Father); "you may use the Force. If you do" asks only a player who has it; action costs { force: 1 } (Forceteki UseTheForceSystem, TheForceIsWithYouSystem) | `core.js` `createForce`, `useForce`, `mayUseForce`, `forceWith`; `rules.js` `abilityUsable`, `useAbility` | "the Force: …", "Mother Talzin …", "Yoda and The Father …" |
| Hidden: can't be attacked the phase it was played, or (a leader) deployed, unless it has Sentinel (Forceteki HiddenAbility: wasPlayedDeployedOrCreatedThisPhase) | `core.js` `calc`, `enteredThisPhase`; `rules.js` `deployLeader` | "Hidden: …", "Third Sister …" |
| Force bases ("when a friendly Force unit attacks"), base action abilities (Mystic Monastery, Tomb of Eilram: exhaust a friendly unit as a cost), "when the regroup phase starts" | `rules.js` `listAbilities`, `useAbility`, `endAction` | "the Force bases …", "Temple of Destruction …" |
| Traits that change (Nameless Terror: enemy units lose Force; Mythosaur: leaders gain Mandalorian; Jedi Trials) | `core.js` `traitsOf` | "Nameless Terror …", "Mythosaur …" |
| "Can't be exhausted / returned to hand by enemy card abilities" (kw `noEnemyExhaust`, `noEnemyBounce`, judged by the ability's controller, `actor()`) | `core.js` `exhaust`, `bounce` | "Kylo Ren's Lightsaber …", "Mythosaur …" |
| Damage prevention: constant (`lessDamage`: Malakili), one-time ({ k: 'prevent' }: Shien Flurry); "can't be defeated by having no remaining HP" for a phase (The Tragedy of Plagueis) | `core.js` `damage`, `spared` | "Malakili …", "Shien Flurry …", "The Tragedy of Plagueis …" |
| Printed power and HP replaced by an upgrade (Size Matters Not); Raid doubled (Marchion Ro); "can't ready" while in space (Leia Organa); moving to the other arena | `core.js` `calc`, `cantReady`, `moveArena` | the card cases |
| Delayed effects on an event (Premonition of Doom: the next time you take the initiative); the next unit played gains keywords (Third Sister); cards played from the discard pile for free (Sifo-Dyas, through SHD's `discPlay`); a When Played ability used again (Qui-Gon Jinn's Aethersprite); "when you draw this card in the action phase" (Rey); "when a unit attacks and defeats a unit" | `core.js` `emit` (DELAYED), `playedAgain`, `draw`; `rules.js` `playCard`, `doAttack` | the card cases |
| Upgrade hosts with several words ("a friendly unit", "a Jedi non-Vehicle unit", "a Force unit") | `rules.js` `upgradeHosts` | "upgrade hosts …" |

## A Lawless Time mechanics

The engine part of each is in `core.js` / `rules.js`; the cards are in `cards-law.js`, the test cases in `set-tests/law-test.js`.

| Rule | Code | Test |
| --- | --- | --- |
| Credit tokens: a count per player (`g.cr`); "while paying resources, you may defeat this token to pay 1 less" for every cost: the player picks how many, at least as many as the ready resources fall short (Forceteki DefeatCreditTokensCostAdjuster); `funds` / `canPay` count them for "can you pay" | `core.js` `createCredit`, `defeatCredits`, `takeCredit`; `rules.js` `pay`, `payCredits`, `funds`, `canPay`, `canPlay`, `paySmuggle` | "Credit tokens: …" |
| Enemy Credit tokens lose all abilities (Conveyex Security Captain: they pay for nothing); taking control of a Credit token (Lieutenant Gorn); "if you defeated a Credit while paying its cost" (Jabba the Hutt: `o.creditFx`) | `core.js` `creditsBlank`, `usableCredits`; `rules.js` `playCard` | "Conveyex …", "Lieutenant Gorn …", "Jabba …" |
| "If you created a token this phase" counts token units, Shield, Experience, Credit and Force tokens (Forceteki) | `core.js` `tokensMadeThisPhase` | "The Client …" |
| Base epic actions with a cost ({ run, cost, can }); "ignoring 1 of its Vigilance, Command, Aggression or Cunning aspect penalties" (`o.ignoreOne`) | `rules.js` `listAbilities`, `aspectPenalty` | "LAW bases …", "Citadel Research Center …" |
| "When Attack Ends" / "when a friendly unit's attack ends": the 'attackEnds' event (attacker, its traits as it attacked, defender defeated, attacker survived, combat damage to a base) | `rules.js` `doAttack` | "Boba Fett leader …", "Maul …" |
| "After completing this attack, defeat it" (`o.defeatAfter`: true, or 'base': only if it damaged a base) | `rules.js` `doAttack` | "Saw Gerrera …", "Flash the Vents …" |
| The defender deals combat damage first (The Stranger's choice, `g.atk.o.defFirst`); "can't deal combat damage" for a phase ({ k: 'noDealCombat' }) | `rules.js` `doAttack`; `core.js` `damage` | "The Stranger …", "Betrayed Trust …" |
| "When you use an On Attack ability, use that ability again" (Enfys Nest: `againOA`) | `core.js` `selfItems`, `attackAgain` | "Enfys Nest …" |
| An additional regroup phase after the first each round (Max Rebo: `extraRegroup`) | `rules.js` `endRegroup`, `startRegroup` | "Max Rebo …" |
| Printed power and HP "considered to be" N (Obi-Wan Kenobi: `printedFor`; Adventurer Sniper Rifle: { k: 'printed' }) | `core.js` `calc` | "Obi-Wan Kenobi …", "Adventurer Sniper Rifle …" |
| Cards discarded from a deck trigger: 'discarded' with from 'deck' (Sebulba's Podracer) and a card's own "when this is discarded" (That's a Rock: `onDiscard`) | `core.js` `discardTop`, `discardItems` | "That's a Rock …" |
| "Opponents can't take control of this unit", "can't be defeated by enemy card abilities" (Rey: `noSteal`, `noEnemyDefeat`); a stolen leader is defeated instead | `core.js` `takeControl`, `defeat` | "Rey …" |
| Traits of cards out of play (Malakili: `traitsOut`); "you may look at the top card of your deck at any time" (Hondo: `seeTop`); a named card can't be played this phase ({ k: 'noPlayName' }); "enters play ready if …" as a function (`entersReady(u, p)`) | `core.js` `traitsOf`; `rules.js` `secrets`, `canPlay`, `playCard` | "Malakili …", "Hondo …", "Transmission Jamming …", "Rose Tico …" |
| "If no resources were paid to play this unit" (Weequay Pirate: Credit tokens are not resources; `o.resPaid`) | `rules.js` `playCard` | "Weequay Pirate …" |

## Intro Battle: Hoth

No new rule: every card uses the engine as it was. Checked against Forceteki (server/game/cards/06_IBH): "if you control
a <aspect> unit" counts the unit itself (hasSomeArenaUnit); Leia Organa's On Attack and I'll Cover For You take exactly
two units when there are two (TargetMode.ExactlyVariable); Watch This exhausts only enemy units in the returned unit's
arena; You Have Failed Me readies only if the defeat happened (ifYouDo). Tests: `set-tests/ibh-test.js`.
