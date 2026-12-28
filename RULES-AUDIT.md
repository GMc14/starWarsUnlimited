# Star Wars: Unlimited — rules audit

Source: the Comprehensive Rules v8.0 (**CR**, on the gmc14 rulebook shelf, BGG 387866), with Forceteki as a second
opinion where the CR leaves a card open. Code is in `rules.js` unless noted (`core.js` for computed values and
damage, `cards.js` for abilities); tests are the named cases in `rules-test.js`.

## Deck legality: Premier and Eternal (data.js `LEGALITY`, checked 2026-12-28)

| Rule | Code | Test (`legality-test.js`) |
|---|---|---|
| Premier sets: JTL, LOF, IBH, SEC, LAW, ASH, HMW, IC27; a reprint there makes every printing legal | `LEGALITY.premierSets`, `legalityProblems` | "rotated cards are Eternal only", "a reprint in a current set…" |
| Premier suspensions: ASH 11, 52, 79, 248 and SEC 179 | `LEGALITY.suspended.premier` | "suspensions…" |
| Eternal (and Twin Suns) suspensions: JTL 24 Data Vault | `LEGALITY.suspended.eternal` | "suspensions…" |

Sources: [set rotation and card legality](https://www.starwarsunlimited.com/set-rotation-and-card-legality),
[Premier update, November 2026](https://www.starwarsunlimited.com/news/premier-format-update-november-2026),
[Cad Bane](https://www.starwarsunlimited.com/news/cad-banned),
[Eternal update, November 2026](https://www.starwarsunlimited.com/news/eternal-format-update-november-2026),
[Updates and rotations](https://www.starwarsunlimited.com/news/updates-and-rotations) (reprints), CR 9.0 §9.2. The event
guide v1.6 and the /premier page's fallback text still list no suspensions; the announcements are newer.
JTL, LOF and SEC rotate with Legacy of Skywalker (February 2027): edit `LEGALITY` then.

## Setup and the round (CR 5)

| Rule | Code | Test |
|---|---|---|
| Random player chooses who takes the initiative; draw 6; one mulligan each, initiative player first; resource exactly 2, ready (CR 5.2) | `exec` `_start`, `mull`, `res` | "setup: flip, initiative, six cards…" |
| Action phase: alternate one action; two consecutive passes end it (CR 5.4) | `exec` `pass`, `rotate` | "passing: two passes in a row…", "a pass, then an action, then a pass…" |
| Take the initiative: counts as passing for the rest of the phase; right after the opponent's pass it ends the phase (CR 1.15.5) | `exec` `init` | "taking the initiative…", "taking the initiative right after…" |
| Regroup: start (phase effects expire), draw 2, resource 0–1 starting with the active player, exhausted; ready all; round effects expire (CR 5.5) | `endAction`, `endRegroup` | "passing: …regroup draws 2…" |
| Empty deck: 3 damage per card not drawn | `core.js` `draw` | "an empty deck…" |
| A base at 0 HP loses at once; both at once: a draw (CR 5.6) | `core.js` `checkOver`, `finishGame` | "a base at 0 HP ends the game…" |

## Three or four players and Twin Suns (CR 11, 12)

Two-player games take the old code paths unchanged; every rule below applies only with three or more seats.

| Rule | Code | Test |
|---|---|---|
| The chosen player gives the initiative to any player; draw, mulligan and resource clockwise from them (CR 11.2.1) | `exec` `_start`, `mull`, `res`, `order` | "Twin Suns setup…" |
| Turns go clockwise; the action phase ends once every player has passed in a row; the initiative counts as a pass (CR 11.2.3–4) | `exec` `pass`, `init`, `advance`, `acted` | "three players, plain rules…" |
| Attack any opponent's units or base; a Sentinel guards only its controller's units and base (CR 11.2.2, 11.4.4) | `attackTargets` (`b<seat>` for a base), `doAttack` | "Twin Suns attacks…" |
| Elimination: the player's cards leave play (not defeated), others' cards in their area go to their owners' discard piles, captured cards go home, the initiative returns to the middle, their triggers waiting are ignored, their base can't be damaged or healed (CR 11.3) | `core.js` `eliminate`, `checkOver`, `emitItems`, `damageBase`, `healBase` | "Twin Suns game end…" |
| Two leaders below the base, leader side up; both give their aspects; each exhausts, deploys and is defeated on its own (CR 12.3, 12.4.1A) | `makeDeck`, `aspectPenalty`, `listAbilities`, `core.js` `leadersHome`, `leaderHome` | "Twin Suns: both leaders…" |
| Take an available counter instead of the initiative, once a round; blast: 1 damage to each opponent's base; plan: draw 1, then 1 from the hand to the bottom of the deck; blast and plan back at the start of the regroup phase (CR 12.5) | `exec` `counter`, `availableCounters`, `startRegroup` | "Twin Suns turn order and counters…" |
| No pass while a counter is left; after taking one, a player passes every turn; with four, the last player acts until they pass (CR 12.6.1) | `legalActions`, `advance` | "Twin Suns, 4 players…" |
| Eliminating a player heals 5 from your base, not when they eliminated themself (CR 12.6.2) | `core.js` `eliminate` (`g.lastHit`) | "Twin Suns game end…" |
| The game ends with the phase in which a player was eliminated, "this phase" effects expiring first; the most HP left wins, ties share (CR 12.7) | `endAction`, `endRegroup`, `finishGame`, `outcome` | "Twin Suns game end…" |
| Deck: 2 different leaders not Heroism and Villainy together, 1 base, 80+ other cards, one copy of each (CR 12.2) | `data.js` `deckProblems(deck, { format: 'twinSuns' })` | "Twin Suns deck rules…" |
| Starting hand and base HP: CR 12 changes neither (6 cards, the printed HP) | `startHand` | "Twin Suns setup…" |
| "An opponent": the player who played or controls the card chooses which (CR 11.4.2); "each opponent" is every opponent; "the defending player" is the attacked one | `cards.js` `pickOpp`, `opps`, `defender`, every `cards-*.js` | "three players: …Viper Probe Droid", "…No Bargain…", "…Chopper…" |
| A Bounty is collected by the opponent who defeated or captured the unit; when its controller did it themself (or nobody did), they choose which opponent (CR 7.5.13F–G) | `core.js` `bountyItems` | "three players, Bounty…" |
| The format is the players' choice: a lobby row for three or four players (Premier by default); Twin Suns decks on their own rows | `rules.js` options `format`, `ts0`…`ts3`, `setup` | `render-test.js` (3- and 4-player games, saved two-leader deck tiles) |

### Multiplayer rulings checked 2026-12-28

Sources: CR 9.0, and Forceteki's Twin Suns rulings (github.com/SWU-Karabast/forceteki,
`long-term-project-docs/twin-suns/`). The latter are a Karabast judge's and deductions, not Fantasy Flight Games'.

| Point | Source | Here |
| --- | --- | --- |
| A constant ability comparing you with "an opponent" is met by any opponent | CR 11.4.2; R1, R45 | unchanged |
| "Enemy resources" may come from several opponents (Scanning Officer, Elia Kane, The Wrong Ride); the card's player says whose each one is | R29 | `cards.js` `enemyRes`; rules-test "enemy resources" |
| Triggers of three or more players: the active player picks one player at a time | CR 7.6.10; R58 | `core.js` window order; rules-test "triggers of all three" |
| Final Showdown eliminates its player; Confidence in Victory wins the game | R48, R49 | unchanged |
| The last player to damage an eliminated player's base heals | CR 12.6.2 | unchanged |
| Sentinel guards only its controller, checked per player | CR 11.4.4; R63 | unchanged |

Delayed effects falling due together, and the triggers of units defeated together, are ordered by their players in one
window (CR 7.7.4.E, R59). A unit attacking 2 units may pick units of two opponents (R60).

## Costs (CR 8.1)

| Rule | Code | Test |
|---|---|---|
| +2 per aspect icon not covered one for one by the leader's and base's icons | `aspectPenalty` | "aspect penalty…" |
| Increases before decreases, never below 0; additional costs (Saw Gerrera) | `playCost`, `playCard` | "Del Meeko…", "Saw Gerrera…" |
| Token upgrades cost 0 (CR 3.7), so "an upgrade that costs 3 or less" includes them (Frenzied Tri-Fighters, Sandcrawler Sales Team) | `cards-hmw-3.js` `upCostsAtMost` | "token upgrades cost 0 …" |
| An upgrade's "Attach to a ground / space / non-leader / Capital Ship or Transport unit" | `rules.js` `upgradeHosts` | "every upgrade that says what unit it attaches to …" |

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

The SHD cards are in `cards-shd.js` (test cases in the second half of `set-tests/shd-test.js`). Rules they brought:

| Rule | Code | Test |
|---|---|---|
| "When this unit attacks and defeats a unit" (Jango Fett, Arquitens Assault Cruiser, Ruthlessness): a defender the attack's combat damage defeated, while the attacker survives (entry key `defeats`) | `rules.js` `doAttack` | "Jango Fett …", "Arquitens …", "Ruthlessness …" |
| Who defeated a unit: the other side of the attack in combat, else the ability's controller (Bravado: "if you defeated a unit this phase") | `core.js` `defeatedBy` | the card cases |
| Taking control of a resource until a unit leaves play (DJ: a random ready one; fx `returnRes`) | `core.js` `controlResource`, `leavePlay` | "DJ …" |
| An upgrade played by an ability picks its host first, so its cost can depend on it (The Darksaber); aspect icons a card ignores (`ignoreAsp`: Rey / Kylo Ren, The Darksaber); no penalty for the first Clone (Omega) | `rules.js` `playCard`, `playCost` | "Aspect penalties …" |
| Damage to a unit redirected in combat only (Maul); a Shield token that is defeated later is used first (Jetpack) | `core.js` `damage` | "Maul …", "Jetpack …" |
| Granted Bounties for a phase (Jabba the Hutt, The Client: `GRANTS`), "collect it again" (Bossk), a Bounty collected without its unit's defeat (Spare the Target) | `core.js` `collectBounty`; `cards-shd.js` | "Jabba …", "Bossk …", "Spare the Target …" |

## Legends of the Force mechanics

The engine part of each is in `core.js` / `rules.js`; the cards are in `cards-lof.js`, the test cases in `set-tests/lof-test.js`.

| Rule | Code | Test |
|---|---|---|
| The Force token: "the Force is with you" gives a player the token (never a second one); "use the Force" spends it, counts for the phase (Avar Kriss) and is an event ("when you use the Force": Yoda, The Father) whose triggers wait until the ability that used the Force has resolved (CR 7.6.8: `core.js` `as`, `afterAbility`); "you may use the Force. If you do" asks only a player who has it; action costs { force: 1 } (Forceteki UseTheForceSystem, TheForceIsWithYouSystem) | `core.js` `createForce`, `useForce`, `mayUseForce`, `forceWith`; `rules.js` `abilityUsable`, `useAbility` | "the Force: …", "Mother Talzin …", "Yoda and The Father …" |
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
| Printed power and HP "considered to be" N (Obi-Wan Kenobi: `stat` → `{ printed }`; Adventurer Sniper Rifle: `{ k: 'mod', v: { printed } }`) | `core.js` `calc` | "Obi-Wan Kenobi …", "Adventurer Sniper Rifle …" |
| Cards discarded from a deck trigger: 'discarded' with from 'deck' (Sebulba's Podracer) and a card's own "when this is discarded" (That's a Rock: `onDiscard`) | `core.js` `discardTop`, `discardItems` | "That's a Rock …" |
| "Opponents can't take control of this unit", "can't be defeated by enemy card abilities" (Rey: `noSteal`, `noEnemyDefeat`); a stolen leader is defeated instead | `core.js` `takeControl`, `defeat` | "Rey …" |
| Traits of cards out of play (Malakili: `traitsOut`); "you may look at the top card of your deck at any time" (Hondo: `seeTop`); a named card can't be played this phase ({ k: 'noPlayName' }); "enters play ready if …" as a function (`entersReady(u, p)`) | `core.js` `traitsOf`; `rules.js` `secrets`, `canPlay`, `playCard` | "Malakili …", "Hondo …", "Transmission Jamming …", "Rose Tico …" |
| "If no resources were paid to play this unit" (Weequay Pirate: Credit tokens are not resources; `o.resPaid`) | `rules.js` `playCard` | "Weequay Pirate …" |

## Intro Battle: Hoth

No new rule: every card uses the engine as it was. Checked against Forceteki (server/game/cards/06_IBH): "if you control
a <aspect> unit" counts the unit itself (hasSomeArenaUnit); Leia Organa's On Attack and I'll Cover For You take exactly
two units when there are two (TargetMode.ExactlyVariable); Watch This exhausts only enemy units in the returned unit's
arena; You Have Failed Me readies only if the defeat happened (ifYouDo). Tests: `set-tests/ibh-test.js`.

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
| Leaders deploy to the arena printed on them; an action that deploys a leader (Admiral Trench) is not the Epic Action | `rules.js` `deployLeader`, `listAbilities` | "leader arena: …", "Admiral Trench: …" |
| Extra action (Kazuda Xiono); half costs, ability costs too (The Starhawk); playing from the opponent's discard pile (Stolen AT-Hauler) | `rules.js` `extraAction`, `halved`, `legalActions` | the card cases |
| Bases: starting hand size and no mulligan (Colossus, Nabat Village), minimum deck size (Data Vault, Thermal Oscillator); a card that allows 15 copies (Swarming Vulture Droid) | `rules.js` `startHand`, `noMulligan`; `data.js` `deckProblems` | "deck rules: …", "Nabat Village: …" |

## Secrets of Power mechanics

The engine part of each is in `core.js` / `rules.js`; the cards are in `cards-sec.js`, the test cases in `set-tests/sec-test.js`.

| Rule | Code | Test |
|---|---|---|
| Plot: when you deploy a leader (as a unit or a Pilot), each card with Plot in your resources triggers once, optionally: play it from the resources paying its cost (aspect penalty too; the card itself pays first, like Smuggle), then the top card of your deck replaces it, exhausted (Forceteki PlotAbility, PlayCardAction rearrangeResourceExhaustState, ResourceCardSystem readyResource false). Plot is printed last on the card. "The next card you play using Plot" (Chancellor Palpatine), playing a Plot card with an event (When Has Become Now) | `core.js` `printedPlot`, `printedKw`; `rules.js` `plotItems`, `canPlot`, `playWithPlot`, `payFromRes`, `deployLeader`, `deployPilot`, `costReq` | "Plot: …", "When Has Become Now …" |
| Disclose: reveal cards from your hand that have the listed aspect icons among them (repeats counted; one card may cover several); "any" (Leia Organa: one card with any one icon) and "and/or" (Ebon Hawk) modes; a "you may disclose" is always asked, even when the hand can't, so the question tells the opponent nothing (Forceteki DiscloseAspectsSystem masks it the same way); revealed cards stay known to the other seat while in that hand | `core.js` `disclose`, `reveal` | "disclose: …", "Leia Organa …", "Ebon Hawk …", "Warrior of Clan Ordo …" |
| Spy tokens: 0/2 Official ground token units with Raid 2, created exhausted unless an ability readies them | `core.js` `spies`, `createToken` | "Spy tokens …" |
| "When you reveal or discard 1 or more cards from your hand" fires once for a batch (Padmé Amidala) | `core.js` `discardMany`, `reveal` ('handDiscards', 'revealed' events) | "Padmé Amidala …" |
| A base captures (Arrest) and its owner rescues at the start of the regroup phase; rescued units enter play ready (DJ); a unit played and captured by a friendly unit before its When Played resolves (DJ) | `core.js` `capture`, `rescue`; `rules.js` `playCard` (o.capturedBy) | "Arrest …", "DJ …" |
| Losing every keyword for a phase (Screeching TIE Fighter); losing all abilities but Grit (Exiled from the Force); losing abilities while attacking (Condemn: its own granted On Attack still resolves); a named card losing its abilities, in every zone (Galen Erso: events do nothing, units have no keywords or triggers) | `core.js` `V` (`loseKw`, `keptKw`), `abilLost` (blankNamed, blankAttacking), `selfItems` (grant.keep); `rules.js` `playCard` | "Screeching TIE Fighter …", "Exiled from the Force …", "Condemn …", "Galen Erso …" |
| Damage made larger (Vigil: +1 from other cards) and prevented (Vigil, Umbaran Mobile Cannon once a phase, Cassian Andor against enemy abilities, Queen Amidala by defeating a unit) | `core.js` `damage` (`lessDamage` may return more) | "Vigil …", "Umbaran Mobile Cannon …", "Queen Amidala …" |
| "Can't be defeated by enemy card abilities" and "isn't defeated by having no remaining HP" while you have the initiative (Cassian Andor, Climb!); "units that damaged an opponent's base this phase can't be attacked" | `core.js` `defeat`, `spared`, `damageBase` (ph.baseHit, ph.baseBy) | "Cassian Andor, Climb! …" |
| A unit's only friendly upgrade can't be defeated or returned to hand by enemy abilities (Willrow Hood) | `core.js` `upShielded`, `upgradeDefeated`, `detach` | "Willrow Hood …" |
| Control returns to the owner when the unit that took it leaves play (Grand Moff Tarkin) | `core.js` `leavePlay` ({ k: 'ownerBack' }) | "Grand Moff Tarkin …" |
| "Your first action in the action phase" and "an opponent attacked your base during their previous action" (Forceteki ActionsThisPhaseWatcher): every action is counted per player with whether it attacked a base | `rules.js` `exec` (ph.acts, ph.lastAct), `doAttack` | "Confidence in Victory …", "Fully Armed and Operational …" |
| Winning at the start of the regroup phase (Confidence in Victory); delayed effects at the start of the next action phase (The Eye of Aldhani); "doesn't ready during the next regroup phase" (Dryden Vos); "can't play events this phase" (Trade Route Taxation); play restrictions (One in a Million: not from hand) | `rules.js` `endAction`, `startRound`, `endRegroup`, `canPlay` (playIf, noEvents) | the card cases |
| Droid units exhausted to pay costs as if they were resources (Vuutun Palaa): the player chooses how much of each cost they pay | `rules.js` `pay`, `unitPayers`, `canPayN`, `payFromRes` | "Vuutun Palaa …" |
| Playing a card from the opponent's discard pile, ignoring its aspect penalties (Obi-Wan Kenobi) | `rules.js` `discPlay`, `legalActions` | "Obi-Wan Kenobi …" |
| "Attach to a (friendly) Unique unit" | `rules.js` `upgradeHosts` | "Figure of Unity …" |

## Twin Suns 2026 (the card set)

The set is made for Twin Suns (three or more players); its cards are played in the two-player game as Forceteki plays
them with two players ("each opponent", "an opponent of your choice", "each enemy base", "for each player", "choose 2
players": the one opponent, both players). The Twin Suns format itself is not here (GMC-4500). The engine part of each
rule is in `core.js` / `rules.js`; the cards are in `cards-ts26.js`, the test cases in `set-tests/ts26-test.js`.

| Rule | Code | Test |
|---|---|---|
| "Units that entered play this phase (including tokens and leaders)": played, created, deployed, rescued, a Pilot becoming a unit, with the player they entered under (Forceteki CardsEnteredPlayThisPhaseWatcher) | `core.js` `enteredPlay`, `moveTo`; `rules.js` `deployLeader`, `pilotToArena` | "units that entered play this phase …", "Padmé Amidala …" |
| "If a base was healed this phase" (Forceteki BasesHealedThisPhaseWatcher) | `core.js` `healBase` (ph.baseHealed) | "Dooku's Solar Sailer …" |
| "It can't attack your base or units you control for this phase" (fx k 'noAtkVs') | `rules.js` `attackTargets` | "Chaotic Diversion …" |
| A card played from a discard pile ignoring its aspect penalties (fx playFromDisc with noPenalty; the other player's discard pile is Jump to Lightspeed's) | `rules.js` `discPlay` | "Mother Talzin …" |
| "Only opponents may use this ability" (C-3PO): an action offered to the other player only (SHD's anyAction) | `rules.js` `listAbilities` | "C-3PO …" |
| Different keywords on a unit (Maul, The Darksaber): printed and gained, with Bounty, Coordinate, Smuggle, Piloting and Plot (Forceteki card.keywords) | `cards-ts26.js` `kwSet` | "Maul, Collective Ambition …", "The Darksaber …" |

## Icons 2027 mechanics

The engine part of each is in `core.js` / `rules.js`; the cards are in `cards-ic27.js`, the test cases in `set-tests/ic27-test.js`.

| Rule | Code | Test |
| --- | --- | --- |
| A leader's starting hand size (Luke Skywalker, I Have to Face Him: `lead.startHand`) | `rules.js` `startHand` | "Luke Skywalker, I Have to Face Him …" |
| Extra cards drawn in the regroup phase (Admiral Holdo: `regroupDraw`) | `rules.js` regroup draw | "Admiral Holdo …" |
| "The opponent readies only 1 ground and 1 space unit in the regroup phase", the units chosen by that player (Count Dooku: `limitReady`) | `rules.js` `limitedReady`, `endRegroup` | "Count Dooku, Silver-Tongued …" |
| Units lose their When Defeated abilities (Razor Crest: `noWD`), gained ones and General Krell's draws too | `core.js` `defeat` | "Razor Crest …" |
| "Deals combat damage after the other attacking or defending unit" (Greedo: `dmgLast`, through LAW's `defFirst` / `first`) | `rules.js` `doAttack` | "Greedo, Big-Timer …" |
| Revealed from the hand and paid for (with the payment's aspect penalty), a unit replaces a friendly ground attacker before it damages a base (Asajj Ventress, Death From Above: `dfa`) | `rules.js` `deathFromAbove`, `doAttack` | "Asajj Ventress, Death From Above …" |
| An ability in the discard pile: "Darth Vader cards have no aspect penalty" (Anakin Skywalker: `discNoPenalty`) | `rules.js` `aspectPenalty` | "Anakin Skywalker, Destined for Darkness …" |
| "When you resource a card" ('resourced' event), "when you heal your base" ('baseHealed' with who healed it), the unit that damaged a base ('baseDamage' `hu`) | `core.js` `addResource`, `healBase`, `damageBase` | "Issue a Command …", "Darth Sidious …", "The Ghost …" |
| A 'created' event for each token unit created, so "when a unit enters play" sees tokens (Clone Commander Cody); Ashes of the Empire uses the same name | `core.js` `createToken` | "Clone Commander Cody: a created Republic token …" |

