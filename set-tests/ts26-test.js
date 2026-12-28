/**
 * ts26-test.js — Twin Suns 2026 (the card set): the engine pieces it brings (units that entered play this phase, bases
 * healed this phase, "can't attack your base or units", plays from the other player's discard pile) and the cards whose
 * abilities are not a copy of a pattern already tested. Run alone: node set-tests.mjs ts26
 */
import assert from 'node:assert/strict';
import game from '../rules.js';
import { listAbilities, upgradeHosts, playCost, idOf, ctrlOf } from '../test-st.js';
import { newMatch, botAction } from '../../common/board/engine.js';
import { CARDS } from '../core.js';
import { enter, card, P, units, power, maxHp, kwOf, hasKw, hasTrait, baseLeft, baseDmg, nameOf, capturedBy, isUnit } from '../test-st.js';
import { deckProblems, implemented } from '../data.js';
import { test, table, go, uid, play, attack, ans, ask, dmg } from '../test-kit.js';

function useAb(st, re) {
  enter(st);
  const p = st.g.act;
  const a = listAbilities(p).find(x => re.test(x.label));
  assert.ok(a, `no ability ${re} (have: ${listAbilities(p).map(x => x.label).join(' / ')})`);
  return go(st, { t: 'ability', seat: p, id: a.id });
}
const canUse = (st, re) => { enter(st); return listAbilities(st.g.act).some(x => re.test(x.label)); };
const passTurn = st => go(st, { t: 'pass', seat: st.g.act });
const U = (st, p) => { enter(st); return units(p); };
const ansIf = (st, which) => (st.g.ask ? ans(st, which) : st);
const named = (st, p, n) => U(st, p).filter(u => nameOf(u) === n);
const exhaust = (st, name, p) => { card(uid(st, name, p)).x = 1; };
const legal = st => { enter(st); return game.legalActions(st, st.g.act); };

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
test('units that entered play this phase: Anakin Skywalker counts tokens; his action needs 2 of them', () => {
  const st = table({ 0: { leader: 'TS26_002', hand: ['TS26_023', 'Battlefield Marine'], res: 20 }, 1: {} });
  play(st, 'Battlefield Marine');
  passTurn(st);
  assert.ok(!canUse(st, /Shield token to a friendly unit that entered/), 'one unit entered');
  play(st, 'Assault Lander LAAT');   // it and 2 Clone Trooper tokens enter
  assert.equal(st.g.ph.entered.length, 4);
  passTurn(st);
  useAb(st, /Shield token to a friendly unit that entered/);
  ans(st, 'Battlefield Marine');
  assert.equal(card(uid(st, 'Battlefield Marine', 0)).sh, 1);
});
test('Padmé Amidala: attack with an exhausted unit that entered this phase, never a base', () => {
  const st = table({ 0: { leader: 'TS26_004', hand: ['TS26_023'] }, 1: { ground: ['Underworld Thug'] } });
  play(st, 'Assault Lander LAAT');
  passTurn(st);
  useAb(st, /entered play this phase, even if exhausted/);
  ans(st, 'Assault Lander LAAT');   // its only target is the Thug: no base
  assert.equal(U(st, 1).length, 0);
  assert.ok(st.log.some(l => /Assault Lander LAAT attacks Underworld Thug/.test(l)));
});
test('Maul, Collective Ambition: Experience and 1 damage only while the unit has more keywords than Experience tokens', () => {
  const st = table({ 0: { leader: 'TS26_003', ground: ['TS26_020'] }, 1: {} });   // 501st Veteran: Grit, Raid, Sentinel
  const v = uid(st, '501st Veteran', 0);
  card(v).ex = 2;
  useAb(st, /more keywords/); ansIf(st, '501st Veteran');
  assert.equal(card(v).ex, 3); assert.equal(card(v).d, 1);
  passTurn(st); card(uid(st, 'Maul', 0)).x = 0;
  useAb(st, /more keywords/); ansIf(st, '501st Veteran');   // now damaged: no Sentinel, 2 keywords, 3 tokens
  assert.equal(card(v).ex, 3);
});
test('Savage Opress: the most powerful friendly units gain Overwhelm; deployed, every other friendly unit', () => {
  const st = table({ 0: { leader: 'TS26_005', ground: ['Battlefield Marine', 'Underworld Thug'] }, 1: {} });
  assert.ok(hasKw(uid(st, 'Battlefield Marine', 0), 'overwhelm'));
  assert.ok(!hasKw(uid(st, 'Underworld Thug', 0), 'overwhelm'));
  useAb(st, /Deploy/);
  assert.ok(hasKw(uid(st, 'Underworld Thug', 0), 'overwhelm'));
  assert.ok(hasKw(uid(st, 'Savage Opress', 0), 'overwhelm'));
});
test('Rex: readying an exhausted enemy unit pays for the next event costing 1 less', () => {
  const st = table({ 0: { leader: 'TS26_006', hand: ['TS26_068'] }, 1: { ground: ['Battlefield Marine'] } });
  assert.ok(!canUse(st, /Ready an exhausted enemy unit/), 'no exhausted enemy');
  exhaust(st, 'Battlefield Marine', 1);
  useAb(st, /Ready an exhausted enemy unit/);
  assert.equal(card(uid(st, 'Battlefield Marine', 1)).x, 0);
  enter(st);
  assert.equal(playCost(0, uid(st, 'Arms Deal', 0)), 1);
});
test('Asajj Ventress: attack with a token unit at +1/+0; deployed, +2/+0 once a token attacked this phase', () => {
  const st = table({ 0: { leader: 'TS26_007', ground: ['TWI_T01'] }, 1: {} });
  useAb(st, /token unit/);
  assert.equal(baseLeft(1), 30 - 2);
  passTurn(st);
  useAb(st, /Deploy/);
  assert.equal(power(uid(st, 'Asajj Ventress', 0)), 5);
});
test('Ahsoka Tano: after an event, exhaust her to look at the top card and play it', () => {
  const st = table({ 0: { leader: 'TS26_008', hand: ['TS26_068'], deck: ['Battlefield Marine', 'Underworld Thug', 'Underworld Thug', 'Underworld Thug', 'Underworld Thug'] }, 1: {} });
  play(st, 'Arms Deal');
  assert.match(ask(st), /exhaust Ahsoka Tano/);
  ans(st, 'Yes');
  assert.match(ask(st), /top card of your deck is Underworld Thug/);   // Arms Deal drew Battlefield Marine and a Thug
  ans(st, /Play Underworld Thug/);
  assert.equal(named(st, 0, 'Underworld Thug').length, 1);
  assert.equal(card(uid(st, 'Ahsoka Tano', 0)).x, 1);
});
test('Count Dooku, Offering Aid: both players heal 1 and create a Battle Droid', () => {
  const st = table({ 0: { leader: 'TS26_001' }, 1: {} });
  card(P(0).base).d = 3; card(P(1).base).d = 3;
  useAb(st, /Both players heal/);
  assert.equal(baseDmg(0), 2); assert.equal(baseDmg(1), 2);
  assert.equal(named(st, 0, 'Battle Droid').length, 1); assert.equal(named(st, 1, 'Battle Droid').length, 1);
});

// ---------------------------------------------------------------------------------------------
// Bases
// ---------------------------------------------------------------------------------------------
test('Sundari Palace: resource cards ready for each leader unit; that many resources are defeated as the regroup phase starts', () => {
  const st = table({ 0: { leader: 'TS26_007', base: 'TS26_012', hand: ['Battlefield Marine', 'Underworld Thug'], res: 6 }, 1: {} });
  useAb(st, /Deploy/);
  passTurn(st);
  useAb(st, /Sundari Palace/);
  ans(st, 'Battlefield Marine'); ansIf(st, 'None');
  assert.equal(P(0).res.length, 7);
  passTurn(st); passTurn(st);
  assert.match(ask(st), /Sundari Palace: defeat a resource/);
  ans(st, 'Battlefield Marine');
  assert.equal(P(0).res.length, 6);
});
test('Dooku\'s Palace and Executioner\'s Arena: one per friendly leader unit', () => {
  const st = table({ 0: { leader: 'TS26_007', base: 'TS26_010', hand: ['TS26_036'], res: 5 }, 1: {} });
  useAb(st, /Deploy/);
  passTurn(st);
  enter(st);
  assert.equal(listAbilities(0).filter(a => /Dooku's Palace/.test(a.label)).length, 1);
  const st2 = table({ 0: { leader: 'TS26_007', base: 'TS26_011', res: 5 }, 1: { ground: ['Battlefield Marine'] } });
  useAb(st2, /Deploy/); passTurn(st2);
  useAb(st2, /Executioner's Arena/);
  ans(st2, 'Battlefield Marine');
  assert.equal(dmg(st2, 'Battlefield Marine', 1), 2);
});

// ---------------------------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------------------------
test('Darth Sidious: a non-token unit defeated makes a Battle Droid; a token does not; Separatists +1/+0', () => {
  const st = table({ 0: { ground: ['TS26_013', 'Battlefield Marine', 'TWI_T01'] }, 1: { ground: ['Underworld Thug', 'TWI_T01'] } });
  assert.equal(power(named(st, 0, 'Battle Droid')[0]), 2);
  attack(st, 'Battlefield Marine', 'Battle Droid');   // a token: no new droid
  assert.equal(named(st, 0, 'Battle Droid').length, 1);
  passTurn(st);
  const st2 = table({ 0: { ground: ['TS26_013', 'Battlefield Marine'] }, 1: { ground: ['Underworld Thug'] } });
  card(uid(st2, 'Underworld Thug', 1)).d = 2;
  attack(st2, 'Battlefield Marine', 'Underworld Thug');
  assert.equal(named(st2, 0, 'Battle Droid').length, 1);
});
test('Yoda, Begun the Clone War Has: 2 less with 7 resources; a Clone Trooper with Sentinel when played and defeated', () => {
  const st = table({ 0: { hand: ['TS26_014'], res: 6 }, 1: {} });
  enter(st); const six = playCost(0, uid(st, 'Yoda', 0));
  const st2 = table({ 0: { hand: ['TS26_014'], res: 7 }, 1: {} });
  enter(st2); assert.equal(playCost(0, uid(st2, 'Yoda', 0)), six - 2);
  play(st2, 'Yoda');
  assert.ok(hasKw(named(st2, 0, 'Clone Trooper')[0], 'sentinel'));
});
test('C-3PO, Die, Jedi Dogs!: the opponent takes control, and only an opponent of his controller may use his action', () => {
  const st = table({ 0: { hand: ['TS26_015'], ground: ['Battlefield Marine'] }, 1: {} });
  play(st, 'C-3P0');
  const c3 = uid(st, 'C-3P0', 1);
  card(c3).x = 0;
  enter(st); assert.equal(listAbilities(1).filter(a => /C-3PO's power/.test(a.label)).length, 0, 'his controller (Ben) can\'t');
  passTurn(st);
  assert.equal(st.g.act, 0);
  useAb(st, /C-3PO's power/);
  assert.equal(dmg(st, 'Battlefield Marine', 0), 2);
  assert.equal(card(c3).x, 1);
});
test('Coleman Trebor: 1 damage to the enemy base heals yours by 1', () => {
  const st = table({ 0: { hand: ['TS26_019'] }, 1: {} });
  card(P(0).base).d = 4;
  play(st, 'Coleman Trebor');
  assert.equal(baseDmg(1), 1); assert.equal(baseDmg(0), 3);
});
test('The Darksaber: Sentinel; readies the unit with 4 different keywords among friendly units', () => {
  const st = table({ 0: { hand: ['TS26_022'], ground: ['TS26_021', 'Battlefield Marine'] }, 1: {} });   // Gar Saxon: Hidden, Overwhelm, Raid, Restore
  const m = uid(st, 'Battlefield Marine', 0); card(m).x = 1;
  play(st, 'The Darksaber', { to: m });
  assert.equal(card(m).x, 0); assert.ok(hasKw(m, 'sentinel'));
  const st2 = table({ 0: { hand: ['TS26_022'], ground: ['Battlefield Marine'] }, 1: {} });
  const m2 = uid(st2, 'Battlefield Marine', 0); card(m2).x = 1;
  play(st2, 'The Darksaber', { to: m2 });
  assert.equal(card(m2).x, 1);
});
test('Assault Lander LAAT: 4 damage to itself as the regroup phase starts', () => {
  const st = table({ 0: { ground: ['TS26_023'] }, 1: {} });
  passTurn(st); passTurn(st);
  assert.equal(dmg(st, 'Assault Lander LAAT', 0), 4);
});
test('Mother Talzin, Stealing the Spirit: discard from the other hand, they draw; play the unit from their discard pile without aspect penalty', () => {
  const st = table({ 0: { ground: ['TS26_026'], leader: 'Luke Skywalker', base: 'SOR_019' }, 1: { ground: ['Battlefield Marine'], hand: ['TIE/ln Fighter'] } });
  card(uid(st, 'Mother Talzin', 0)).d = 3;
  attack(st, 'Mother Talzin', 'Battlefield Marine');
  ansIf(st, 'TIE/ln Fighter');
  enter(st);
  assert.equal(P(1).hand.length, 1, 'they drew');
  passTurn(st);
  const tie = uid(st, 'TIE/ln Fighter', 1);
  const a = legal(st).find(x => x.t === 'play' && x.card === tie);
  assert.ok(a, 'Ann may play it from Ben\'s discard pile');
  enter(st); assert.equal(playCost(0, tie, { noPenalty: true }), CARDS[idOf(tie)].cost);
  go(st, a);
  assert.ok(isUnit(tie)); assert.equal(ctrlOf(tie), 0);
});
test('Fortune and Glory: captures a non-leader unit; its Bounty lets a friendly unit capture one', () => {
  const st = table({ 0: { hand: ['TS26_027'] }, 1: { ground: ['Battlefield Marine'], space: ['TIE/ln Fighter'] } });
  play(st, 'Fortune and Glory');
  ans(st, 'TIE/ln Fighter');
  assert.equal(capturedBy(uid(st, 'Fortune and Glory', 0)).length, 1);
  const st2 = table({ 0: { ground: ['Battlefield Marine'], space: ['TS26_027'] }, 1: { ground: ['Underworld Thug'], space: ['TS26_024'] } });
  card(uid(st2, 'Fortune and Glory', 0)).d = 4;
  passTurn(st2);
  attack(st2, 'Sundari Gauntlet', 'Fortune and Glory');
  ans(st2, 'Collect it');
  ansIf(st2, 'Underworld Thug');
  ansIf(st2, 'Battlefield Marine');
  assert.equal(capturedBy(uid(st2, 'Underworld Thug', 1)).length, 1, 'Ben\'s Thug captured the Marine');
});
test('Fives, I Have Proof!: enters with the When Played abilities of another unit', () => {
  const st = table({ 0: { hand: ['TS26_034'], ground: ['TS26_023'] }, 1: {} });
  play(st, 'Fives');
  ans(st, 'Assault Lander LAAT');
  ansIf(st, /When Played/);
  assert.equal(named(st, 0, 'Clone Trooper').length, 2);
});
test('Tribunal: 2 less for each other card played this phase; each other unit -2/-2', () => {
  const st = table({ 0: { hand: ['TS26_036', 'Battlefield Marine', 'TS26_068'], res: 30 }, 1: { ground: ['Battlefield Marine'] } });
  enter(st); const full = playCost(0, uid(st, 'Tribunal', 0));
  play(st, 'Battlefield Marine'); passTurn(st);
  play(st, 'Arms Deal'); passTurn(st);
  enter(st); assert.equal(playCost(0, uid(st, 'Tribunal', 0)), full - 4);
  play(st, 'Tribunal');
  assert.equal(power(uid(st, 'Battlefield Marine', 1)), 1);
  assert.equal(maxHp(uid(st, 'Battlefield Marine', 0)), 1);
});
test('Abandoned the Order: the unit loses Jedi and gains Restore 1; may bounce a non-leader unit', () => {
  const st = table({ 0: { hand: ['TS26_037'], ground: ['TS26_040'] }, 1: { ground: ['Battlefield Marine'] } });
  const obi = uid(st, 'Obi-Wan Kenobi', 0);
  play(st, 'Abandoned the Order', { to: obi });
  ans(st, 'Battlefield Marine');
  assert.ok(!hasTrait(obi, 'Jedi')); assert.equal(kwOf(obi).restore, 1);
  assert.equal(U(st, 1).length, 0);
});
test('Dooku\'s Solar Sailer: only once a base was healed this phase', () => {
  const st = table({ 0: { hand: ['TS26_038', 'TS26_038'], ground: ['TWI_T01'] }, 1: {} });
  play(st, 'Dooku\'s Solar Sailer');
  assert.equal(card(named(st, 0, 'Battle Droid')[0]).ex, 0);
  const st2 = table({ 0: { hand: ['TS26_038'], ground: ['TWI_T01', 'TS26_017'] }, 1: {} });
  card(P(0).base).d = 5;
  attack(st2, 'Rush Clovis', 'base');   // Restore 2 heals the base
  passTurn(st2);
  play(st2, 'Dooku\'s Solar Sailer');
  ansIf(st2, /Rush Clovis|Battle Droid/);
  enter(st2);
  assert.equal(units(0).reduce((s, u) => s + card(u).ex, 0), 1);
});
test('Obi-Wan Kenobi, Steadfast Knight: other friendly Republic units gain Restore 1', () => {
  const st = table({ 0: { ground: ['TS26_040', 'TWI_T02'] }, 1: {} });
  card(P(0).base).d = 5;
  attack(st, 'Clone Trooper', 'base');
  assert.equal(baseDmg(0), 4);
});
test('General Grievous, Crush Them!: +1/+1 per resource; Sentinel while undamaged', () => {
  const st = table({ 0: { ground: ['TS26_050'], res: 6 }, 1: {} });
  const g = uid(st, 'General Grievous', 0);
  assert.equal(power(g), 6); assert.equal(maxHp(g), 6); assert.ok(hasKw(g, 'sentinel'));
  card(g).d = 1; assert.ok(!hasKw(g, 'sentinel'));
});
test('Lom Pyke: the opponent heals 5; then a unit gets 2 Experience tokens', () => {
  const st = table({ 0: { hand: ['TS26_051'] }, 1: {} });
  card(P(1).base).d = 6;
  play(st, 'Lom Pyke');
  assert.equal(st.g.ask.seat, 1);
  ans(st, 'Heal 5');
  assert.equal(baseDmg(1), 1);
  assert.equal(card(uid(st, 'Lom Pyke', 0)).ex, 2);
});
test('Jedi General: a Clone Trooper with an Experience token for a Republic leader', () => {
  const st = table({ 0: { leader: 'TS26_002', hand: ['TS26_055'] }, 1: {} });
  play(st, 'Jedi General'); ansIf(st, /Ambush/); ansIf(st, 'No');
  const t = named(st, 0, 'Clone Trooper');
  assert.equal(t.length, 1); assert.equal(card(t[0]).ex, 1);
});
test('Wartime Pirate: the opponent chooses the unit that takes 1 damage', () => {
  const st = table({ 0: { space: ['TS26_066'] }, 1: { ground: ['Battlefield Marine'] } });
  attack(st, 'Wartime Pirate', 'base');
  assert.equal(st.g.ask.seat, 1);
  ans(st, 'Wartime Pirate');
  assert.equal(dmg(st, 'Wartime Pirate', 0), 1);
});
test('Moralo Eval: when your base takes combat damage, you may deal 1 damage to a unit', () => {
  const st = table({ 0: { ground: ['Underworld Thug'] }, 1: { ground: ['TS26_073', 'Battlefield Marine'] } });
  attack(st, 'Underworld Thug', 'base');
  assert.equal(st.g.ask.seat, 1);
  ans(st, 'Yes'); ans(st, 'Underworld Thug');
  assert.equal(dmg(st, 'Underworld Thug', 0), 1);
});
test('Jango Fett, Guarding the Count: Ambush once an enemy unit attacked your base this phase', () => {
  const st = table({ 0: { ground: ['Underworld Thug'] }, 1: { hand: ['TS26_075'], ground: ['Battlefield Marine'] } });
  attack(st, 'Underworld Thug', 'base');
  play(st, 'Jango Fett');
  assert.match(ask(st), /Ambush/);
});
test('Barriss Offee: an attacking enemy unit may get an Experience token', () => {
  const st = table({ 0: { ground: ['Underworld Thug'] }, 1: { ground: ['TS26_078'] } });
  attack(st, 'Underworld Thug', 'base');
  ans(st, 'Yes');
  assert.equal(card(uid(st, 'Underworld Thug', 0)).ex, 1);
});
test('Wartime Profiteer and Wartime Mercenaries: the opponent may ready a resource / give an Experience token', () => {
  const st = table({ 0: { ground: ['Battlefield Marine'] }, 1: { ground: ['TS26_076'] } });
  card(uid(st, 'Wartime Profiteer', 1)).d = 2;
  card(P(0).res[0]).x = 1;
  attack(st, 'Battlefield Marine', 'Wartime Profiteer');
  assert.equal(st.g.ask.seat, 0);
  ans(st, 'Ready a resource');
  assert.equal(P(0).res.filter(r => card(r).x).length, 0);
});

// ---------------------------------------------------------------------------------------------
// Upgrades
// ---------------------------------------------------------------------------------------------
test('Rex\'s DC-17s: when an enemy unit readies in the action phase, the unit readies (once each round)', () => {
  const st = table({ 0: { hand: ['TS26_063', 'TS26_072'], ground: ['Battlefield Marine'], res: 20 }, 1: { ground: ['Underworld Thug'] } });
  const m = uid(st, 'Battlefield Marine', 0);
  play(st, 'Rex\'s DC-17s', { to: m });
  passTurn(st);
  attack(st, 'Battlefield Marine', 'base');
  passTurn(st);
  exhaust(st, 'Underworld Thug', 1);
  play(st, 'Fervor'); ans(st, 'Underworld Thug'); ans(st, 'Underworld Thug');
  assert.equal(card(m).x, 0, 'readied');
});
test('Underestimated: only on a unit that costs 4 or less', () => {
  const st = table({ 0: { hand: ['TS26_079'], ground: ['Battlefield Marine', 'TS26_036'] }, 1: {} });
  enter(st);
  assert.deepEqual(upgradeHosts(0, uid(st, 'Underestimated', 0)).map(nameOf), ['Battlefield Marine']);
});
test('Sith Traditions: On Attack an Experience token for the unit', () => {
  const st = table({ 0: { hand: ['TS26_052'], ground: ['Battlefield Marine'] }, 1: {} });
  play(st, 'Sith Traditions', { to: uid(st, 'Battlefield Marine', 0) });
  passTurn(st);
  attack(st, 'Battlefield Marine', 'base');
  assert.equal(card(uid(st, 'Battlefield Marine', 0)).ex, 1);
});

// ---------------------------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------------------------
test('Chaotic Diversion: the readied enemy unit can\'t attack your base or units this phase', () => {
  const st = table({ 0: { hand: ['TS26_031'], ground: ['Battlefield Marine'] }, 1: { ground: ['Underworld Thug'] } });
  exhaust(st, 'Underworld Thug', 1);
  play(st, 'Chaotic Diversion');
  assert.equal(card(uid(st, 'Underworld Thug', 1)).x, 0);
  assert.equal(card(uid(st, 'Battlefield Marine', 0)).sh, 1);
  assert.ok(!legal(st).some(a => a.t === 'attack'), 'Ben\'s Thug can\'t attack');
});
test('Secret Marriage: Shields on up to 2 non-Vehicle units, a card if one is an enemy\'s; Plot plays it from the resources as a leader deploys', () => {
  const st = table({ 0: { leader: 'TS26_007', res: 8, resCards: ['TS26_046'], ground: ['Battlefield Marine'] }, 1: { ground: ['Underworld Thug'] } });
  const hand = P(0).hand.length;
  useAb(st, /Deploy/);
  assert.match(ask(st), /Plot: play Secret Marriage/);
  ans(st, 'Play it');
  ans(st, 'Battlefield Marine'); ans(st, 'Underworld Thug');
  assert.equal(card(uid(st, 'Underworld Thug', 1)).sh, 1);
  enter(st); assert.equal(P(0).hand.length, hand + 1, 'drew a card');
});
test('Brothers: unique units attack one at a time and take no combat damage', () => {
  const st = table({ 0: { hand: ['TS26_059'], ground: ['TS26_040', 'TS26_078'] }, 1: { ground: ['Battlefield Marine'] } });
  play(st, 'Brothers');
  ans(st, 'Obi-Wan Kenobi'); ans(st, 'Battlefield Marine');
  assert.equal(dmg(st, 'Obi-Wan Kenobi', 0), 0);
  ans(st, 'Barriss Offee');
  ansIf(st, /base/);
  assert.equal(dmg(st, 'Barriss Offee', 0), 0);
});
test('Encircle: 1 less for each friendly unit; a friendly unit captures an enemy non-leader unit in its arena', () => {
  const st0 = table({ 0: { hand: ['TS26_061'] }, 1: {} });
  enter(st0); const full = playCost(0, uid(st0, 'Encircle', 0));
  const st = table({ 0: { hand: ['TS26_061'], ground: ['Battlefield Marine', 'Underworld Thug'] }, 1: { ground: ['Battlefield Marine'] } });
  enter(st); assert.equal(playCost(0, uid(st, 'Encircle', 0)), full - 2);
  play(st, 'Encircle'); ans(st, 'Underworld Thug');
  assert.equal(U(st, 1).length, 0);
});
test('Reveal Intentions: each discards from the other hand, then each draws', () => {
  const st = table({ 0: { hand: ['TS26_080', 'Battlefield Marine'] }, 1: { hand: ['Underworld Thug', 'TIE/ln Fighter'] } });
  play(st, 'Reveal Intentions');
  ans(st, 'TIE/ln Fighter');
  assert.equal(st.g.ask, null, 'Ben\'s only choice is Ann\'s one card');
  enter(st);
  assert.equal(P(0).hand.length, 1); assert.equal(P(1).hand.length, 2);
  assert.equal(nameOf(P(0).disc.find(u => nameOf(u) === 'Battlefield Marine')), 'Battlefield Marine');
});
test('Mechanize: a non-Vehicle unit from the discard pile, paying its cost, with an Experience token', () => {
  const st = table({ 0: { hand: ['TS26_057'], disc: ['Battlefield Marine', 'TIE/ln Fighter'] }, 1: {} });
  play(st, 'Mechanize');
  const m = uid(st, 'Battlefield Marine', 0);
  assert.ok(isUnit(m)); assert.equal(card(m).ex, 1);
});
test('Galactic Escalation: each player resources the top card of their deck', () => {
  const st = table({ 0: { hand: ['TS26_056'] }, 1: {} });
  play(st, 'Galactic Escalation');
  assert.equal(P(0).res.length, 11); assert.equal(P(1).res.length, 11);
});
test('Kouhun Assassination: the opponent may discard; if they do, a non-Vehicle unit gets -8/-8', () => {
  const st = table({ 0: { hand: ['TS26_033', 'TS26_033'] }, 1: { hand: ['Underworld Thug'], ground: ['Battlefield Marine'] } });
  play(st, 'Kouhun Assassination');
  ans(st, 'None');
  assert.equal(U(st, 1).length, 1);
  passTurn(st);
  play(st, 'Kouhun Assassination');
  ans(st, 'Underworld Thug');
  assert.equal(U(st, 1).length, 0);
});
test('Fearless Attack: +1/+0 for each unit the defending player controls; Take Aim: 1 less per leader unit, +2/+0 and Saboteur', () => {
  const st = table({ 0: { hand: ['TS26_084'], ground: ['Underworld Thug'] }, 1: { space: ['TIE/ln Fighter', 'TIE/ln Fighter'] } });
  play(st, 'Fearless Attack'); ansIf(st, /base/);
  assert.equal(baseDmg(1), 2 + 2);
  const st2 = table({ 0: { hand: ['TS26_083'], ground: ['Underworld Thug'] }, 1: { ground: ['TS26_044'] } });
  play(st2, 'Take Aim'); ans(st2, /base/);
  assert.equal(baseDmg(1), 4);
});

// ---------------------------------------------------------------------------------------------
// Every card, and bot games with Twin Suns 2026 decks
// ---------------------------------------------------------------------------------------------
const TS = Object.values(CARDS).filter(d => d.id.startsWith('TS26_'));
test('every Twin Suns 2026 card is written and accepted by the deck checks', () => {
  assert.deepEqual(TS.filter(d => ['unit', 'event', 'upgrade', 'leader', 'base'].includes(d.t) && !implemented(d.id)).map(d => d.n), []);
  const deck = {};
  for (const d of TS.filter(x => ['unit', 'event', 'upgrade'].includes(x.t))) deck[d.id] = 1;
  assert.deepEqual(deckProblems({ leader: 'TS26_001', base: 'TS26_009', deck }), []);
});
function randomDeck(seed) {
  let s = seed;
  const r = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const pool = TS.filter(d => ['unit', 'event', 'upgrade'].includes(d.t));
  const leaders = TS.filter(d => d.t === 'leader'), bases = TS.filter(d => d.t === 'base');
  const deck = {};
  let n = 0;
  while (n < 50) { const d = pool[Math.floor(r() * pool.length)]; if ((deck[d.id] || 0) < 3) { deck[d.id] = (deck[d.id] || 0) + 1; n++; } }
  const list = Object.entries(deck).map(([k, v]) => (v > 1 ? `${k}x${v}` : k)).join('.');
  return ['deck', 'TS26', leaders[Math.floor(r() * leaders.length)].id, bases[Math.floor(r() * bases.length)].id, list].join('~');
}
test('bot games with random Twin Suns 2026 decks finish without errors', () => {
  for (let s = 0; s < 12; s++) {
    const st = newMatch(game, { seats: [{ name: 'A', isBot: true, level: s % 3 ? 'medium' : 'easy' }, { name: 'B', isBot: true, level: 'medium' }], seed: 2600 + s, options: { deck0: randomDeck(11 * s + 3), deck1: randomDeck(11 * s + 8) } });
    let k = 0;
    while (!st.over && k < 6000) {
      const mv = game.toMove(st); const seat = Array.isArray(mv) ? mv[0] : mv;
      const a = botAction(game, st, seat, (...m) => { throw new Error(m.join(' ')); });
      assert.ok(a, `no move at ply ${st.ply}`);
      go(st, a); k++;
    }
    assert.ok(st.over, `seed ${2600 + s} did not finish`);
  }
});
