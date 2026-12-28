/**
 * rules-test.js — the rules and the cards, checked on set-up tables, then bot matches between every deck.
 * Run with `npm test` (node rules-test.js && node render-test.js).
 */
import assert from 'node:assert/strict';
import game, { legalOf, secrets } from './rules.js';
import { newPh, idOf, aspectPenalty, zoneOf, ctrlOf, setDown } from './test-st.js';
import { newMatch, apply, replay, botAction, canUndo, check } from '../common/board/engine.js';
import { knownAt } from '../common/lib/known.js';
import { CARDS, REG, emit, addFx } from './core.js';
import { enter, card, P, units, power, remaining, maxHp, kwOf, baseLeft, newCard, nameOf } from './test-st.js';
import * as data from './data.js';
import { encodeDeck, decodeDeck, deckProblems, parseSwuDb, STARTERS, SAMPLES, SPOTLIGHTS, SAMPLE_KEYS, DECK_TILES, implemented, INTRO } from './data.js';

import { PRINTINGS } from './printings.js';
import { test, stats, done, seats, id, FILLER, table, go, uid, play, attack, ans, ask, dmg } from './test-kit.js';

// ---------------------------------------------------------------------------------------------
// Setup and the round
// ---------------------------------------------------------------------------------------------
test('setup: flip, initiative, six cards, one mulligan each, two resources, round 1', () => {
  const st = newMatch(game, { seats, seed: 11, options: { deck0: 'luke', deck1: 'vader' } });
  const g = st.g;
  assert.match(g.ask.prompt, /won the flip/);
  const w = g.ask.seat;
  go(st, { t: 'ans', seat: w, v: 'sopp' });
  assert.equal(st.g.init, 1 - w);
  assert.equal(st.g.P[0].hand.length, 6); assert.equal(st.g.P[1].hand.length, 6);
  assert.equal(st.g.step, 'mull'); assert.equal(game.toMove(st), st.g.init);
  go(st, { t: 'mull', seat: st.g.init, yes: true });
  go(st, { t: 'mull', seat: 1 - st.g.init, yes: false });
  assert.equal(st.g.P[0].hand.length, 6);
  for (const p of [0, 1]) for (let k = 0; k < 2; k++) go(st, { t: 'res', seat: p, card: st.g.P[p].hand[0] });
  assert.equal(st.g.round, 1); assert.equal(st.g.phase, 'action'); assert.equal(st.g.act, st.g.init);
  assert.equal(st.g.P[0].res.length, 2); assert.ok(st.g.P[0].res.every(u => !st.g.cs[u].x), 'starting resources are ready');
  assert.equal(st.g.P[0].hand.length, 4);
});

test('passing: two passes in a row end the action phase; regroup draws 2, resources 0 or 1, readies everything', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Battlefield Marine'], deck: ['Wing Leader', 'R2-D2', 'Yoda'] }, 1: { leader: 'Darth Vader', base: 'Command Center', deck: ['TIE/ln Fighter', 'Admiral Motti', 'AT-ST'] } });
  card(uid(st, 'Battlefield Marine')).x = 1;
  go(st, { t: 'pass', seat: 0 });
  assert.equal(st.g.act, 1);
  go(st, { t: 'pass', seat: 1 });
  assert.equal(st.g.phase, 'regroup');
  assert.equal(st.g.P[0].hand.length, 2); assert.equal(st.g.P[1].hand.length, 2);
  assert.equal(game.toMove(st), 0);
  go(st, { t: 'res', seat: 0, card: st.g.P[0].hand[0] });
  go(st, { t: 'res', seat: 1 });
  assert.equal(st.g.P[0].res.length, 11); assert.equal(st.g.P[1].res.length, 10);
  assert.equal(st.g.round, 2); assert.equal(card(uid(st, 'Battlefield Marine')).x, 0);
  assert.ok(st.g.P[0].res.every(u => !st.g.cs[u].x), 'the new resource readies too');
});

test('a pass, then an action, then a pass does not end the phase', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower' }, 1: { leader: 'Darth Vader', base: 'Command Center', hand: ['TIE/ln Fighter'] } });
  go(st, { t: 'pass', seat: 0 });
  play(st, 'TIE/ln Fighter');
  assert.equal(st.g.act, 0);
  go(st, { t: 'pass', seat: 0 });
  assert.equal(st.g.phase, 'action');
  go(st, { t: 'pass', seat: 1 });
  assert.equal(st.g.phase, 'regroup');
});

test('taking the initiative: the taker passes for the phase, the other keeps acting, the taker goes first next round', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower' }, 1: { leader: 'Darth Vader', base: 'Command Center', hand: ['TIE/ln Fighter', 'Admiral Motti'] } });
  st.g.init = 1; st.g.act = 0;
  go(st, { t: 'init', seat: 0 });
  assert.equal(st.g.init, 0);
  assert.ok(!legalOf(st, 1).some(a => a.t === 'init'), 'only one player takes it each round');
  play(st, 'TIE/ln Fighter'); assert.equal(st.g.act, 1);
  play(st, 'Admiral Motti'); assert.equal(st.g.act, 1);
  go(st, { t: 'pass', seat: 1 });
  assert.equal(st.g.phase, 'regroup');
  go(st, { t: 'res', seat: 0 }); go(st, { t: 'res', seat: 1 });
  assert.equal(st.g.act, 0);
});

test('taking the initiative right after the opponent passes ends the action phase', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower' }, 1: { leader: 'Darth Vader', base: 'Command Center', hand: ['TIE/ln Fighter'] } });
  go(st, { t: 'pass', seat: 0 });
  go(st, { t: 'init', seat: 1 });
  assert.equal(st.g.phase, 'regroup'); assert.equal(st.g.init, 1);
});

test('an empty deck: each card not drawn deals 3 damage to the base', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', deck: ['R2-D2'] }, 1: { leader: 'Darth Vader', base: 'Command Center', deck: [] } });
  const b1 = baseLeft(1);
  go(st, { t: 'pass', seat: 0 }); go(st, { t: 'pass', seat: 1 });
  assert.equal(baseLeft(1), b1 - 6);
  assert.equal(st.g.P[0].hand.length, 1);
  assert.equal(baseLeft(0), 30 - 3);
});

// ---------------------------------------------------------------------------------------------
// Costs
// ---------------------------------------------------------------------------------------------
test('aspect penalty: 2 more for each aspect icon the leader and base do not cover', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['Saw Gerrera', 'Wolffe', 'Yoda', 'Bodhi Rook'], res: 5 }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  const legal = legalOf(st, 0).filter(a => a.t === 'play').map(a => nameOf(a.card));
  assert.ok(legal.includes('Yoda'), 'Yoda (3, Vigilance/Heroism) costs 3');
  assert.ok(legal.includes('Wolffe'), 'Wolffe (2, Aggression) costs 4');
  assert.ok(!legal.includes('Saw Gerrera'), 'Saw Gerrera (4, Aggression ×2) costs 8');
  assert.ok(legal.includes('Bodhi Rook'), 'Bodhi Rook (3, Cunning ×2): the base covers one Cunning, so 5');
  play(st, 'Bodhi Rook');
  assert.equal(st.g.P[0].res.filter(u => st.g.cs[u].x).length, 5);
});

test('Del Meeko: events played by opponents cost 1 more', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['Repair'], res: 1 }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['Del Meeko'] } });
  assert.ok(!legalOf(st, 0).some(a => a.t === 'play'));
});

test('Saw Gerrera: an opponent deals 2 damage to their own base to play an event', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['Repair'], res: 3 }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['Saw Gerrera'] } });
  card(st.g.P[0].base).d = 5;
  play(st, 'Repair'); ans(st, /Your base/);
  assert.equal(card(st.g.P[0].base).d, 5 - 3 + 2);
});

// ---------------------------------------------------------------------------------------------
// Combat and keywords
// ---------------------------------------------------------------------------------------------
test('attack: both deal combat damage at once; a unit with no HP left is defeated; attacking exhausts', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Battlefield Marine', 'Consular Security Force'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['Death Star Stormtrooper', 'Admiral Motti'] } });
  attack(st, 'Battlefield Marine', 'Death Star Stormtrooper');
  assert.deepEqual(st.g.P[1].ground.map(nameOf), ['Admiral Motti']);
  assert.deepEqual(st.g.P[0].ground.map(nameOf), ['Consular Security Force'], 'the 3/3 Marine and the 3/1 Stormtrooper defeat each other');
  st.g.act = 0;
  attack(st, 'Consular Security Force', 'Admiral Motti');
  const m = uid(st, 'Consular Security Force');
  assert.equal(card(m).d, CARDS[id('Admiral Motti')].p); assert.equal(card(m).x, 1);
  assert.ok(!legalOf(st, 1).some(a => a.t === 'attack'));
});

test('attacking a base: the base takes the power; space units attack only space', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', space: ['Alliance X-Wing'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['AT-ST'] } });
  const ts = legalOf(st, 0).filter(a => a.t === 'attack').map(a => a.target);
  assert.deepEqual(ts, ['base']);
  attack(st, 'Alliance X-Wing', 'base');
  assert.equal(baseLeft(1), CARDS[id('Command Center')].hp - 2);
});

test('Sentinel: units in its arena must attack it; Saboteur ignores it and defeats Shield tokens', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Battlefield Marine', 'Rebel Pathfinder'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['Admiral Motti', 'Cell Block Guard'] } });
  const tsOf = n => legalOf(st, 0).filter(a => a.t === 'attack' && a.unit === uid(st, n)).map(a => (a.target === 'base' ? 'base' : nameOf(Number(a.target))));
  assert.deepEqual(tsOf('Battlefield Marine'), ['Cell Block Guard']);
  assert.ok(kwOf(uid(st, 'Rebel Pathfinder')).saboteur);
  assert.deepEqual(tsOf('Rebel Pathfinder').sort(), ['Admiral Motti', 'Cell Block Guard', 'base']);
  card(uid(st, 'Admiral Motti')).sh = 1;
  attack(st, 'Rebel Pathfinder', 'Admiral Motti');
  assert.equal(card(uid(st, 'Admiral Motti', 1)).sh, 0, 'Saboteur defeats the Shield before damage');
});

test('Shield tokens: one prevents all the damage of one hit and is gone', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Battlefield Marine'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['AT-ST'] } });
  const at = uid(st, 'AT-ST'); card(at).sh = 1;
  attack(st, 'Battlefield Marine', 'AT-ST');
  assert.equal(card(at).d, 0); assert.equal(card(at).sh, 0);
});

test('Overwhelm: excess damage goes to the base, but not when a Shield prevents it', () => {
  const st = table({ 0: { leader: 'Darth Vader', base: 'Command Center', ground: ['Wampa', 'AT-ST'] }, 1: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Death Star Stormtrooper', 'Rebel Pathfinder'] } });
  const b = baseLeft(1);
  attack(st, 'Wampa', 'Death Star Stormtrooper');
  assert.equal(baseLeft(1), b - (4 - 1));
  st.g.act = 0;
  const pf = uid(st, 'Rebel Pathfinder'); card(pf).sh = 1;
  const st2 = st;
  // AT-ST has no Overwhelm: give it one for this test through an Experience-free route: Wampa is exhausted, so check the rule on Wampa again next round
  card(uid(st2, 'Wampa')).x = 0;
  attack(st2, 'Wampa', 'Rebel Pathfinder');
  assert.equal(baseLeft(1), b - 3, 'the Shield prevented the damage, so there is no excess');
});

test('Raid and Grit: power while attacking, power per damage', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Volunteer Soldier', 'Baze Malbus'] }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  const vs = uid(st, 'Volunteer Soldier'), bz = uid(st, 'Baze Malbus');
  assert.equal(power(vs), 2);
  card(bz).d = 3;
  assert.equal(power(bz), CARDS[id('Baze Malbus')].p + 3);
  const b = baseLeft(1);
  attack(st, 'Volunteer Soldier', 'base');
  assert.equal(baseLeft(1), b - 3);
});

test('Restore: heals the attacker\'s base as it attacks', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', space: ['Restored ARC-170'] }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  card(st.g.P[0].base).d = 4;
  attack(st, 'Restored ARC-170', 'base');
  assert.equal(card(st.g.P[0].base).d, 3, 'Restore 1');
});

test('Ambush: played, it may ready and attack an enemy unit (never a base); with none it does nothing', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['Snowspeeder'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['AT-ST', 'Admiral Motti'] } });
  play(st, 'Snowspeeder');
  assert.match(ask(st), /Ambush/);
  ans(st, 'Yes');
  assert.ok(!st.g.ask.opts.some(o => o.v === 'base'));
  ans(st, 'Admiral Motti');
  assert.ok(!units(1).some(u => nameOf(u) === 'Admiral Motti'));
  const st2 = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['Snowspeeder'] }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  play(st2, 'Snowspeeder');
  assert.equal(st2.g.ask, null); assert.equal(card(uid(st2, 'Snowspeeder')).x, 1);
});

test('Shielded: the unit enters play with a Shield token', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['Wilderness Fighter', 'Consular Security Force'] }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  const shielded = Object.values(CARDS).find(d => d.t === 'unit' && /^Shielded/i.test(d.text));
  const st2 = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: [shielded.id] }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  go(st2, { t: 'play', seat: 0, card: st2.g.P[0].hand[0] });
  while (st2.g.ask) ans(st2, st2.g.ask.opts[st2.g.ask.opts.length - 1].v);
  assert.equal(card(units(0)[0]).sh, 1, `${shielded.n} comes in with a Shield`);
});

test('Experience tokens give +1/+1; units enter exhausted', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['Battlefield Marine'] }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  play(st, 'Battlefield Marine');
  const m = uid(st, 'Battlefield Marine');
  assert.equal(card(m).x, 1);
  card(m).ex = 2;
  assert.equal(power(m), 5); assert.equal(maxHp(m), 5);
});

test('upgrades: attach, add power and HP, go to the discard pile with the unit', () => {
  const st = table({ 0: { leader: 'Darth Vader', base: 'Command Center', hand: ['Academy Training'], ground: ['Admiral Motti'] }, 1: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['AT-ST'] } });
  const motti = uid(st, 'Admiral Motti');
  go(st, { t: 'play', seat: 0, card: uid(st, 'Academy Training'), to: motti });
  assert.equal(power(motti), CARDS[id('Admiral Motti')].p + 2);
  st.g.act = 0;
  attack(st, 'Admiral Motti', 'AT-ST');
  assert.equal(st.g.P[0].disc.map(nameOf).sort().join(), 'Academy Training,Admiral Motti');
});

// ---------------------------------------------------------------------------------------------
// Leaders and bases
// ---------------------------------------------------------------------------------------------
test('deploying a leader: an epic action at its resource count, once a game; defeated, it goes back exhausted', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', res: 5 }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['AT-ST'] } });
  const luke = st.g.P[0].lead;
  assert.ok(!legalOf(st, 0).some(a => a.t === 'ability' && a.id === `${luke}:e`), 'Luke needs 6 resources');
  setDown(newCard(FILLER, 0), 0, 'res');
  go(st, { t: 'ability', seat: 0, id: `${luke}:e` });
  assert.ok(units(0).includes(luke)); assert.equal(card(luke).x, 0, 'deployed ready');
  st.g.act = 1;
  card(luke).d = remaining(luke) - 1; card(luke).sh = 0;
  attack(st, 'AT-ST', 'Luke Skywalker');
  assert.equal(st.g.P[0].lead, luke); assert.equal(card(luke).x, 1);
  assert.ok(!legalOf(st, 0).some(a => a.t === 'ability' && a.id === `${luke}:e`), 'a leader deploys only once');
});

test('Darth Vader (leader): after a Villainy card, 1 damage to a unit and 1 to a base', () => {
  const st = table({ 0: { leader: 'Darth Vader', base: 'Command Center', hand: ['Admiral Motti'], res: 4 }, 1: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Battlefield Marine'] } });
  play(st, 'Admiral Motti'); st.g.act = 0;
  const v = st.g.P[0].lead;
  go(st, { t: 'ability', seat: 0, id: `${v}:0` });
  ans(st, 'Battlefield Marine'); ans(st, /Ben's base/);
  assert.equal(dmg(st, 'Battlefield Marine', 1), 1); assert.equal(baseLeft(1), CARDS[id('Administrator\'s Tower')].hp - 1);
  assert.equal(card(v).x, 1);
});

test('Luke Skywalker (leader): a Shield to a Heroism unit played this phase', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['Battlefield Marine'] }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  play(st, 'Battlefield Marine'); st.g.act = 0;
  go(st, { t: 'ability', seat: 0, id: `${st.g.P[0].lead}:0` });
  assert.equal(card(uid(st, 'Battlefield Marine')).sh, 1);
});

test('base epic action: once a game (Jedha City gives -4/-0)', () => {
  const st = table({ 0: { leader: 'Boba Fett', base: 'Jedha City' }, 1: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['AT-ST'] } });
  const b = st.g.P[0].base;
  go(st, { t: 'ability', seat: 0, id: `${b}:e` });
  assert.equal(power(uid(st, 'AT-ST')), CARDS[id('AT-ST')].p - 4);
  st.g.act = 0;
  assert.ok(!legalOf(st, 0).some(a => a.t === 'ability' && a.id === `${b}:e`));
});

test('Chirrut Îmwe (unit side): not defeated for having no HP during the action phase, defeated in regroup', () => {
  const st = table({ 0: { leader: 'Chirrut Îmwe', base: 'Administrator\'s Tower', res: 5 }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['AT-ST'] } });
  const c = st.g.P[0].lead;
  go(st, { t: 'ability', seat: 0, id: `${c}:e` });
  card(c).sh = 0;
  attack(st, 'AT-ST', 'Chirrut Îmwe');
  assert.ok(units(0).includes(c), 'still in play');
  go(st, { t: 'pass', seat: 0 }); go(st, { t: 'pass', seat: 1 });
  assert.ok(!units(0).includes(c), 'defeated at the regroup phase');
});

// ---------------------------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------------------------
test('I Am Your Father: 7 damage, or the player who played it draws 3', () => {
  const st = table({ 0: { leader: 'Darth Vader', base: 'Command Center', hand: ['I Am Your Father'], deck: ['TIE/ln Fighter', 'AT-ST', 'Admiral Motti', 'Viper Probe Droid'] }, 1: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Consular Security Force'] } });
  play(st, 'I Am Your Father');
  assert.equal(st.g.ask.seat, 1);
  ans(st, /"No"/);
  assert.equal(st.g.P[0].hand.length, 3);
  const st2 = table({ 0: { leader: 'Darth Vader', base: 'Command Center', hand: ['I Am Your Father'] }, 1: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Consular Security Force'] } });
  play(st2, 'I Am Your Father'); ans(st2, /Take 7/);
  assert.equal(units(1).length, 0);
});

test('Relentless: the first event an opponent plays each round loses all abilities', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['Repair', 'Repair'] }, 1: { leader: 'Darth Vader', base: 'Command Center', space: ['Relentless'] } });
  card(st.g.P[0].base).d = 6;
  play(st, 'Repair');
  assert.equal(st.g.ask, null); assert.equal(card(st.g.P[0].base).d, 6);
  st.g.act = 0;
  play(st, 'Repair'); ans(st, /Your base/);
  assert.equal(card(st.g.P[0].base).d, 3);
});

test('Change of Heart: control of the unit until the regroup phase', () => {
  const st = table({ 0: { leader: 'Han Solo', base: 'Administrator\'s Tower', hand: ['Change of Heart'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['AT-ST'] } });
  play(st, 'Change of Heart');
  const at = uid(st, 'AT-ST'); assert.equal(ctrlOf(at), 0);
  go(st, { t: 'pass', seat: 1 }); go(st, { t: 'pass', seat: 0 });
  assert.equal(ctrlOf(at), 1); assert.ok(units(1).includes(at));
});

test('Sneak Attack: the unit enters ready, costs 3 less, and is defeated at the start of the regroup phase', () => {
  const st = table({ 0: { leader: 'Han Solo', base: 'Administrator\'s Tower', hand: ['Sneak Attack', 'Bodhi Rook'], res: 4 }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  play(st, 'Sneak Attack');
  const b = uid(st, 'Bodhi Rook', 0); assert.equal(card(b).x, 0);
  assert.equal(st.g.P[0].res.filter(u => st.g.cs[u].x).length, 2, 'Sneak Attack 2, Bodhi Rook 3 - 3');
  go(st, { t: 'pass', seat: 1 }); go(st, { t: 'pass', seat: 0 });
  assert.ok(!units(0).includes(b));
});

test('Millennium Falcon: enters ready; as cards ready in the regroup phase, pay 1 or return her to hand', () => {
  const st = table({ 0: { leader: 'Han Solo', base: 'Administrator\'s Tower', hand: ['Millennium Falcon'], res: 3 }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  play(st, 'Millennium Falcon');
  const f = uid(st, 'Millennium Falcon'); assert.equal(card(f).x, 0);
  go(st, { t: 'pass', seat: 1 }); go(st, { t: 'pass', seat: 0 });
  go(st, { t: 'res', seat: 0 }); go(st, { t: 'res', seat: 1 });
  assert.equal(st.g.ask, null, 'no ready resource before the ready step: she goes back to hand');
  assert.ok(st.g.P[0].hand.includes(f));
  const st2 = table({ 0: { leader: 'Han Solo', base: 'Administrator\'s Tower', hand: ['Millennium Falcon'], res: 4 }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  play(st2, 'Millennium Falcon');
  go(st2, { t: 'pass', seat: 1 }); go(st2, { t: 'pass', seat: 0 });
  go(st2, { t: 'res', seat: 0 }); go(st2, { t: 'res', seat: 1 });
  ans(st2, 'Pay 1');
  assert.ok(units(0).some(u => nameOf(u) === 'Millennium Falcon'));
  assert.ok(st2.g.P[0].res.every(u => !st2.g.cs[u].x), 'paid before the ready step: every resource readies');
});

test('triggers of both players at once: the active player chooses whose resolve first (CR 7.6.10)', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['General Krell', 'Battlefield Marine'], deck: ['R2-D2'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['AT-ST', 'Gideon Hask'] } });
  st.g.act = 1;
  attack(st, 'AT-ST', 'Battlefield Marine');
  assert.equal(st.g.ask.seat, 1, 'Ben is the active player');
  assert.match(ask(st), /whose resolve first/);
  ans(st, /Ann's first/);
  assert.match(ask(st), /General Krell/, 'Ann\'s Krell resolves before Ben\'s Gideon Hask'); ans(st, 'Yes');
  assert.equal(st.g.P[0].hand.length, 1);
});

test('units defeated at the same time: all their When Defeated abilities are one window, the active player orders the players (CR 7.6.10)', () => {
  const st = table({ 0: { leader: 'Darth Vader', base: 'Command Center', hand: ['Superlaser Blast'], ground: ['Yoda'] }, 1: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Yoda'] } });
  play(st, 'Superlaser Blast');
  assert.equal(st.g.ask.seat, 0);
  assert.match(ask(st), /whose resolve first/);
  assert.equal(st.g.P[0].ground.length + st.g.P[1].ground.length, 0, 'both are defeated before either ability resolves');
});

test('delayed effects due at the same time: their player orders them (CR 7.7.4.E)', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Battlefield Marine', 'R2-D2'] }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  const [a, b] = ['Battlefield Marine', 'R2-D2'].map(n => uid(st, n));
  st.g.fx.push({ id: 901, k: 'defeatAtRegroup', u: a, p: 0 }, { id: 902, k: 'bounceAtRegroup', u: b, p: 0 });
  go(st, { t: 'pass', seat: 0 }); go(st, { t: 'pass', seat: 1 });
  assert.equal(st.g.ask.seat, 0);
  assert.match(ask(st), /which resolves next/);
  assert.deepEqual(st.g.ask.opts.map(o => o.label), ['defeat Battlefield Marine', 'return R2-D2 to its owner\'s hand']);
  ans(st, /return R2-D2/);
  assert.equal(st.g.P[0].ground.length, 0);
  assert.equal(st.g.phase, 'regroup');
});

test('two of one player\'s triggers at once: they choose which resolves next', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['General Krell', 'Agent Kallus', 'R2-D2'], deck: ['Battlefield Marine', 'Alliance X-Wing'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['AT-ST'] } });
  st.g.act = 1;
  attack(st, 'AT-ST', 'R2-D2');
  assert.equal(st.g.ask.seat, 0);
  assert.match(ask(st), /which resolves next/);
  assert.deepEqual(st.g.ask.opts.map(o => o.label), ['R2-D2: draw a card (General Krell)', 'Agent Kallus']);
  ans(st, 'Agent Kallus');
  assert.match(ask(st), /Agent Kallus: draw/); ans(st, 'Yes');
  assert.match(ask(st), /General Krell/); ans(st, 'Yes');
  assert.equal(st.g.P[0].hand.length, 2);
});

test('General Krell: another friendly unit defeated, you may draw', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['General Krell', 'Battlefield Marine'], deck: ['R2-D2'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['AT-ST'] } });
  st.g.act = 1;
  attack(st, 'AT-ST', 'Battlefield Marine');
  assert.match(ask(st), /General Krell/); ans(st, 'Yes');
  assert.equal(st.g.P[0].hand.length, 1);
});

test('General Krell: units defeated at the same moment as Krell still draw (Forceteki: a gained When Defeated)', () => {
  const st = table({ 0: { leader: 'Darth Vader', base: 'Command Center', hand: ['Superlaser Blast'], res: 12 }, 1: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['General Krell', 'Battlefield Marine', 'R2-D2'], deck: ['Alliance X-Wing', 'Alliance X-Wing'] } });
  play(st, 'Superlaser Blast');
  let draws = 0;
  for (let k = 0; k < 6 && st.g.ask; k++) {
    if (/General Krell\): draw/.test(ask(st))) { draws++; ans(st, 'Yes'); } else ans(st, st.g.ask.opts[0].v);
  }
  assert.equal(draws, 2, 'the Marine and R2-D2 each draw; Krell himself does not');
  assert.equal(st.g.P[1].hand.length, 2);
});

test('General Krell: defeated alone, no draw', () => {
  const st = table({ 0: { leader: 'Darth Vader', base: 'Command Center', ground: ['AT-ST'] }, 1: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['General Krell'] } });
  card(uid(st, 'General Krell', 1)).d = 3;
  attack(st, 'AT-ST', 'General Krell');
  assert.equal(st.g.ask, null);
  assert.equal(st.g.P[1].hand.length, 0);
});

test('Smoke and Cinders: both players choose, then both discard at once (Forceteki DiscardCardsFromHandSystem)', () => {
  const st = table({ 0: { leader: 'Sabine Wren', base: 'Command Center', hand: ['Smoke and Cinders', 'R2-D2', 'Alliance X-Wing', 'Battlefield Marine', 'Wampa'] }, 1: { leader: 'Darth Vader', base: 'Command Center', hand: ['AT-ST', 'Admiral Motti', 'TIE/ln Fighter', 'Gideon Hask'] } });
  play(st, 'Smoke and Cinders');
  for (let k = 0; k < 6 && st.g.ask && st.g.ask.seat === 0; k++) ans(st, st.g.ask.opts[0].v);
  assert.equal(st.g.ask && st.g.ask.seat, 1, 'Ben chooses next');
  assert.equal(st.g.P[0].hand.length, 4, 'Ann has not discarded yet');
  for (let k = 0; k < 6 && st.g.ask; k++) ans(st, st.g.ask.opts[0].v);
  assert.equal(st.g.P[0].hand.length, 2); assert.equal(st.g.P[1].hand.length, 2);
});

test('Superlaser Technician: defeated, it may go into play as a ready resource', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['AT-ST'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['Superlaser Technician'], res: 3 } });
  attack(st, 'AT-ST', 'Superlaser Technician');
  ans(st, 'Yes');
  assert.equal(st.g.P[1].res.length, 4); assert.equal(card(st.g.P[1].res[3]).x, 0);
});

test('Traitorous: take control of a unit that costs 3 or less; it goes back when Traitorous leaves', () => {
  const st = table({ 0: { leader: 'Darth Vader', base: 'Command Center', hand: ['Traitorous', 'Confiscate'] }, 1: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Battlefield Marine'] } });
  const m = uid(st, 'Battlefield Marine');
  go(st, { t: 'play', seat: 0, card: uid(st, 'Traitorous'), to: m });
  assert.equal(ctrlOf(m), 0);
  st.g.act = 0;
  play(st, 'Confiscate');
  assert.equal(ctrlOf(m), 1); assert.ok(units(1).includes(m));
});

test('Han Solo (leader): resource a card from hand, ready; a resource is defeated at the start of the next action phase', () => {
  const st = table({ 0: { leader: 'Han Solo', base: 'Administrator\'s Tower', hand: ['R2-D2'], res: 2 }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  go(st, { t: 'ability', seat: 0, id: `${st.g.P[0].lead}:0` });
  assert.equal(st.g.P[0].res.length, 3);
  go(st, { t: 'pass', seat: 1 }); go(st, { t: 'pass', seat: 0 });
  go(st, { t: 'res', seat: 0 }); go(st, { t: 'res', seat: 1 });
  if (st.g.ask) ans(st, st.g.ask.opts[0].v);
  assert.equal(st.g.P[0].res.length, 2);
});

test('Avenger: the opponent chooses one of their non-leader units to defeat', () => {
  const st = table({ 0: { leader: 'Darth Vader', base: 'Command Center', hand: ['Avenger'], res: 11 }, 1: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Battlefield Marine', 'Consular Security Force'] } });
  play(st, 'Avenger');
  assert.equal(st.g.ask.seat, 1);
  ans(st, 'Battlefield Marine');
  assert.deepEqual(units(1).map(nameOf), ['Consular Security Force']);
});

test('Vanquish defeats a non-leader unit; Waylay returns one to hand', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['Vanquish', 'Waylay'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['AT-ST', 'Admiral Motti'] } });
  play(st, 'Vanquish'); ans(st, 'AT-ST');
  st.g.act = 0;
  play(st, 'Waylay');
  assert.ok(st.g.P[1].hand.some(u => nameOf(u) === 'Admiral Motti'));
});

test('one trigger window: When Played, Ambush and other cards\' reactions are ordered by their player (Forceteki AmbushAbility)', () => {
  const st = table({ 0: { leader: 'Darth Vader', base: 'Command Center', ground: ['Colonel Yularen'], hand: ['Rogue Squadron Skirmisher'], disc: ['Admiral Motti'] }, 1: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Battlefield Marine'] } });
  card(st.g.P[0].base).d = 5;
  play(st, 'Rogue Squadron Skirmisher');
  const q = st.g.ask;
  assert.equal(q.seat, 0);
  assert.deepEqual(q.opts.map(o => o.label), ['Rogue Squadron Skirmisher: When Played', 'Colonel Yularen', 'Rogue Squadron Skirmisher: Ambush']);
  ans(st, 'Rogue Squadron Skirmisher: Ambush');              // Ambush first, before the When Played
  ans(st, 'Colonel Yularen');
  assert.match(ask(st), /Ambush/, 'Ambush resolves first');
  assert.ok(st.g.P[0].disc.some(u => nameOf(u) === 'Admiral Motti'), 'the When Played has not resolved yet');
});

test('one trigger window: On Attack and the defender\'s When Attacked; the active player chooses whose resolve first', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['SOR_056'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['SOR_196'] } });
  card(uid(st, 'Chewbacca', 1)).x = 1;
  attack(st, 'Bendu', 'Chewbacca');
  assert.equal(st.g.ask.seat, 0);
  assert.deepEqual(st.g.ask.opts.map(o => o.label), ['Yours first', "Ben's first"]);
  ans(st, "Ben's first");
  const i = st.log.findIndex(l => /Chewbacca readies/.test(l));
  assert.ok(i >= 0, 'Chewbacca readied');
});

// ---------------------------------------------------------------------------------------------
// Takebacks and lasting peeks (common/board/engine.js undo, common/lib/known.js)
// ---------------------------------------------------------------------------------------------
test('takebacks: a move that showed nothing comes back exactly; one that showed a hidden card cannot', () => {
  const st = newMatch(game, { seats, seed: 5, options: { deck0: 'luke', deck1: 'vader' } });
  let undone = 0, blocked = 0;
  for (let k = 0; k < 120 && !st.over && (!undone || !blocked); k++) {
    const s = [].concat(game.toMove(st))[0];
    const before = JSON.stringify(st.g);
    const a = botAction(game, st, s);
    go(st, a);
    if (!undone && a.t === 'play' && canUndo(game, st, s)) {
      go(st, { t: 'undo', seat: s });
      assert.equal(JSON.stringify(st.g), before, 'the takeback restores the table');
      undone++; go(st, a);
    } else if (!blocked && st.showed && !st.history.at(-1).drew) {
      assert.equal(canUndo(game, st, s), false);
      assert.notEqual(check(game, st, { t: 'undo', seat: s }), null);
      blocked++;
    }
  }
  assert.equal(undone, 1); assert.equal(blocked, 1);
});

test('Viper Probe Droid: the cards seen in a hand stay known while they stay there; the look cannot be taken back', () => {
  const st = table({ 0: { leader: 'Darth Vader', base: 'Command Center', hand: ['Viper Probe Droid'] }, 1: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['Battlefield Marine', 'Waylay'] } });
  const marine = uid(st, 'Battlefield Marine', 1), waylay = uid(st, 'Waylay', 1);
  play(st, 'Viper Probe Droid');
  assert.deepEqual(knownAt(st.g, 0, 'hand:1').sort(), [marine, waylay].sort());
  assert.deepEqual(knownAt(st.g, 1, 'hand:1'), []);
  assert.ok(st.log.some(l => /sees .*Battlefield Marine/.test(l) && /Waylay/.test(l)), 'the log names what was seen');
  assert.ok(st.showed); assert.equal(canUndo(game, st, 0), false);
  // later turns: still known while in the hand; the one played is hidden again (gone from the hand)
  play(st, 'Battlefield Marine');
  assert.deepEqual(knownAt(st.g, 0, 'hand:1'), [waylay]);
});

test('a unit returned to its owner\'s hand stays known to the other player until it leaves the hand', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['Waylay'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['Admiral Motti'] } });
  const motti = uid(st, 'Admiral Motti', 1);
  play(st, 'Waylay');   // the only target
  assert.deepEqual(knownAt(st.g, 0, 'hand:1'), [motti]);
  play(st, 'Admiral Motti');
  assert.equal(st.g.known, undefined, 'played: nothing hidden is known any more');
});

test('a base at 0 HP ends the game: the other player wins', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['AT-ST'] }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  card(st.g.P[1].base).d = CARDS[id('Command Center')].hp - 1;
  attack(st, 'AT-ST', 'base');
  assert.ok(st.over); assert.deepEqual(st.outcome.winners || game.outcome(st).winners, [0]);
});

// ---------------------------------------------------------------------------------------------
// Decks
// ---------------------------------------------------------------------------------------------
test('the starter and sample decks are legal and complete', () => {
  for (const [k, d] of Object.entries({ ...STARTERS, ...SAMPLES, ...SPOTLIGHTS, ...INTRO })) assert.deepEqual(deckProblems(d), [], k);
  // the twelve Spotlight Decks as printed (Homeworlds back to Jump to Lightspeed): 50 cards each, a lobby tile each
  assert.equal(Object.keys(SPOTLIGHTS).length, 12);
  for (const [k, d] of Object.entries(SPOTLIGHTS)) {
    assert.equal(Object.values(d.deck).reduce((a, b) => a + b, 0), 50, k);
    assert.ok(DECK_TILES.some(t => t.value === k && /^Spotlight: /.test(t.title)), k);
  }
  assert.equal(SPOTLIGHTS.spotSecChancellor.deck.SEC_084, 2, 'Mas Amedda, printed 85, is SWU-DB SEC_084');
  // the two Icons 2027 Starter Box decks: 30 cards, a tile each, not offered as Premier; a built deck still needs 50
  assert.equal(Object.keys(INTRO).length, 2);
  for (const [k, d] of Object.entries(INTRO)) {
    assert.equal(Object.values(d.deck).reduce((a, b) => a + b, 0), 30, k);
    assert.ok(DECK_TILES.some(t => t.value === k && /^Icons 2027 Starter: /.test(t.title)), k);
    assert.ok(!data.PREMIER_KEYS.includes(k), k);
    assert.ok(deckProblems(decodeDeck(encodeDeck(d))).some(p => /at least 50/.test(p)), k);
  }
  // the four 2026 Twin Suns box decks (fan copies of the box lists): 80 different cards each, legal for Twin Suns, a Twin Suns tile each
  for (const k of ['tsMaster', 'tsAggressive', 'tsImprovised', 'tsBrothers']) {
    const d = data.deckFor(k);
    assert.equal(Object.keys(d.deck).length, 80, k);
    assert.deepEqual(deckProblems(d, { format: 'twinSuns' }), [], k);
    assert.ok(data.TS_TILES.some(t => t.value === k && /^2026 Twin Suns: /.test(t.title)), k);
  }
  assert.equal(data.deckFor('tsImprovised').deck.TS26_030, 1, 'Improvised Tactics plays Maul, One Last Lesson (the list read 003)');
  assert.equal(DECK_TILES.length, SAMPLE_KEYS.length);
  for (const t of DECK_TILES) assert.ok(t.hint && t.title && t.detail, t.value);
});

test('deck import: a promo, Hyperspace or foil printing reads as the card it reprints', () => {
  assert.equal(PRINTINGS.SOROP_007, 'SOR_226'); assert.equal(PRINTINGS.P25_019, 'LOF_238');
  for (const [from, to] of Object.entries(PRINTINGS)) assert.ok(CARDS[to], `${from} → ${to} is a card`);
  const json = JSON.stringify({ leader: { id: 'SOR_005' }, base: { id: 'SOR_029F' }, deck: [{ id: 'SOROP_007', count: 2 }, { id: 'SOR_477', count: 1 }] });
  const d = parseSwuDb(json, PRINTINGS);
  assert.equal(d.base, 'SOR_029'); assert.deepEqual(d.deck, { SOR_226: 2, SOR_215: 1 });
});

test('every Spark of Rebellion card is written', () => {
  const missing = Object.values(CARDS).filter(d => d.id.startsWith('SOR_') && ['unit', 'event', 'upgrade', 'leader', 'base'].includes(d.t) && !implemented(d.id));
  assert.deepEqual(missing.map(d => d.n), []);
});

test('deck import: SWU-DB JSON, checks, and the lobby value round trip', () => {
  const json = JSON.stringify({ metadata: { name: 'Test deck' }, leader: { id: 'SOR_005', count: 1 }, base: { id: 'SOR_29', count: 1 }, deck: Object.entries(STARTERS.luke.deck).map(([i, count]) => ({ id: i, count })), sideboard: [] });
  const d = parseSwuDb(json);
  assert.equal(d.base, 'SOR_029'); assert.deepEqual(deckProblems(d), []);
  const v = encodeDeck(d);
  assert.ok(!/[.#$[\]/]/.test(v.replace(/\./g, '')) && !v.includes('/'));
  assert.deepEqual(decodeDeck(v), d);
  const st = newMatch(game, { seats, seed: 3, options: { deck0: v, deck1: 'vader' } });
  assert.equal(nameOf(st.g.P[0].ldr), 'Luke Skywalker');
  assert.match(parseSwuDb('nope').error, /JSON/);
  const bad = { ...d, deck: { ...d.deck, SOR_046: 4, NOPE_010: 1 } };
  const probs = deckProblems(bad).join(' ');
  assert.match(probs, /4 copies/); assert.match(probs, /NOPE_010/);
  assert.match(deckProblems({ ...d, deck: { SOR_046: 3 } }).join(' '), /at least 50/);
});

{
  const { guessesMd } = await import('./guesses.mjs');
  const { readFileSync } = await import('node:fs');
  test('GUESSES.md is written from GUESSES (node guesses.mjs); every guess names Forceteki\'s code', () => {
    assert.equal(readFileSync(new URL('./GUESSES.md', import.meta.url), 'utf8'), guessesMd());
    for (const g of data.GUESSES) { assert.ok(g.teki && g.what && g.why && g.lookUp, g.what); for (const c of g.cards || []) assert.ok(CARDS[c], c); }
  });
}

test('secrets: a seat sees its own hand only', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['R2-D2'] }, 1: { leader: 'Darth Vader', base: 'Command Center', hand: ['AT-ST'] } });
  assert.deepEqual(secrets(st, 0).Hand, ['R2-D2']); assert.deepEqual(secrets(st, 1).Hand, ['AT-ST']);
});

// ---------------------------------------------------------------------------------------------
// Bot matches: every deck against every other; replay gives the same game
// ---------------------------------------------------------------------------------------------
function botGame(d0, d1, seed, levels = ['medium', 'medium']) {
  const st = newMatch(game, { seats: [{ name: 'A', isBot: true, level: levels[0] }, { name: 'B', isBot: true, level: levels[1] }], seed, options: { deck0: d0, deck1: d1 } });
  let k = 0;
  while (!st.over && k < 5000) {
    const mv = game.toMove(st); const seat = Array.isArray(mv) ? mv[0] : mv;
    const a = botAction(game, st, seat, (...m) => { throw new Error(m.join(' ')); });
    assert.ok(a, `no move at ply ${st.ply}`);
    go(st, a); k++;
  }
  assert.ok(st.over, `${d0} vs ${d1} (seed ${seed}) did not finish`);
  return st;
}
const rates = {};
test('bot matches: every deck pairing finishes; replaying the moves gives the same game', () => {
  const keys = SAMPLE_KEYS;
  let seed = 1;
  for (const a of keys) for (const b of keys) {
    if (a === b) continue;
    for (let r = 0; r < 2; r++) {
      const st = botGame(a, b, seed++);
      const w = st.g.winner;
      for (const [k, s] of [[a, 0], [b, 1]]) { rates[k] = rates[k] || [0, 0]; rates[k][1]++; if (w === s) rates[k][0]++; }
      if (seed === 3) {
        const again = replay(game, { seats: st.seats, seed: st.seed, options: st.options }, st.history.map(h => h.a));
        assert.deepEqual(again.g.P, st.g.P); assert.deepEqual(again.log, st.log);
      }
    }
  }
});
test('easy bots and random decks finish too', () => {
  for (let s = 0; s < 6; s++) botGame(SAMPLE_KEYS[s % 5], SAMPLE_KEYS[(s + 2) % 5], 500 + s, ['easy', 'medium']);
});

// ---------------------------------------------------------------------------------------------
// Twin Suns (CR 11, 12): three or four players, two leaders, the blast / plan / initiative counters
// ---------------------------------------------------------------------------------------------
/** An 80-card singleton deck of written Spark of Rebellion cards (Heroism or Villainy only, never both), two leaders. */
function tsDeck(hero, k = 0) {
  const ok = d => ['unit', 'event', 'upgrade'].includes(d.t) && implemented(d.id) && !(d.asp || []).includes(hero ? 'Villainy' : 'Heroism');
  const seen = new Set(), deck = {};
  for (const d of Object.values(CARDS).filter(x => x.id.startsWith('SOR_') && ok(x)).sort((a, b) => a.id.localeCompare(b.id))) {
    const nm = d.n + (d.sub ? `, ${d.sub}` : '');
    if (seen.has(nm) || Object.keys(deck).length >= 80) continue;
    seen.add(nm); deck[d.id] = 1;
  }
  return hero ? { name: `Heroes ${k}`, leader: 'SOR_005', leader2: 'SOR_009', base: 'SOR_029', deck } : { name: `Villains ${k}`, leader: 'SOR_010', leader2: 'SOR_007', base: 'SOR_023', deck };
}
const TS_NAMES = ['Ann', 'Ben', 'Cat', 'Dan'];
/** A Twin Suns match of n players through setup: seat 0 takes the initiative, nobody mulligans, round 1 begins. */
function tsGame(n, seed = 7, o = {}) {
  const options = { ...(o.plain ? {} : { format: 'twinSuns' }) };
  for (let p = 0; p < n; p++) options[`deck${p}`] = encodeDeck(tsDeck(p % 2 === 0, p));
  const st = newMatch(game, { seats: TS_NAMES.slice(0, n).map(name => ({ name })), seed, options });
  go(st, { t: 'ans', seat: st.g.ask.seat, v: 's0' });
  while (st.g.step === 'mull') go(st, { t: 'mull', seat: game.toMove(st), yes: false });
  while (st.g.step === 'res') { const p = game.toMove(st)[0]; go(st, { t: 'res', seat: p, card: st.g.P[p].hand[0] }); }
  return st;
}
/** Put a card into play for seat p in a real match (ready, as if it had been there since round 0). */
function put(st, p, name, zone = 'ground') { enter(st); const u = newCard(id(name), p); setDown(u, p, zone, { ent: 0 }); return u; }
const baseOf = (st, p) => st.g.cs[st.g.P[p].base];

test('Twin Suns setup: three players, two leaders each below the base, six cards, mulligans and resources clockwise from the initiative', () => {
  const st = newMatch(game, { seats: TS_NAMES.slice(0, 3).map(name => ({ name })), seed: 4, options: { format: 'twinSuns', deck0: encodeDeck(tsDeck(true)), deck1: encodeDeck(tsDeck(false)), deck2: encodeDeck(tsDeck(true, 2)) } });
  assert.equal(st.g.ask.opts.length, 3, 'the chosen player picks any of the three to take the initiative');
  go(st, { t: 'ans', seat: st.g.ask.seat, v: 's1' });
  assert.equal(st.g.init, 1);
  for (const p of [0, 1, 2]) { assert.equal(st.g.P[p].hand.length, 6); assert.equal(zoneOf(st.g.P[p].lead), 'lead'); assert.equal(zoneOf(st.g.P[p].lead2), 'lead'); }
  assert.equal(nameOf(st.g.P[1].lead2), 'Grand Moff Tarkin');
  const order = [];
  while (st.g.step === 'mull') { const p = game.toMove(st); order.push(p); go(st, { t: 'mull', seat: p, yes: false }); }
  assert.deepEqual(order, [1, 2, 0]);
  while (st.g.step === 'res') { const p = game.toMove(st)[0]; go(st, { t: 'res', seat: p, card: st.g.P[p].hand[0] }); }
  assert.equal(st.g.round, 1); assert.equal(st.g.act, 1);
  assert.deepEqual([st.g.blast, st.g.plan, st.g.claimed], [-1, -1, 0], 'all three counters are available');
});

test('Twin Suns turn order and counters: no pass while a counter is left; blast, plan and initiative; the phase ends when the last is taken (3 players)', () => {
  const st = tsGame(3);
  assert.equal(st.g.act, 0);
  const legal = legalOf(st, 0);
  assert.ok(!legal.some(a => a.t === 'pass' || a.t === 'init'), 'no pass and no plain initiative while counters are available');
  assert.deepEqual(legal.filter(a => a.t === 'counter').map(a => a.c), ['init', 'blast', 'plan']);
  go(st, { t: 'counter', seat: 0, c: 'blast' });
  assert.deepEqual([0, 1, 2].map(p => baseOf(st, p).d), [0, 1, 1], 'the blast counter: 1 damage to each opponent\'s base');
  assert.equal(st.g.act, 1, 'clockwise: the next player acts');
  const hand = st.g.P[1].hand.length, deck = st.g.P[1].deck.length;
  go(st, { t: 'counter', seat: 1, c: 'plan' });
  assert.match(ask(st), /bottom of your deck/);
  const drawn = st.g.P[1].hand[st.g.P[1].hand.length - 1];
  ans(st, `c${drawn}`);
  assert.equal(st.g.P[1].hand.length, hand, 'plan: draw 1, then put 1 on the bottom (the card just drawn may go)');
  assert.equal(st.g.P[1].deck[0], drawn); assert.equal(st.g.P[1].deck.length, deck);
  assert.equal(st.g.act, 2);
  assert.deepEqual(legalOf(st, 2).filter(a => a.t === 'counter').map(a => a.c), ['init']);
  go(st, { t: 'counter', seat: 2, c: 'init' });
  assert.equal(st.g.phase, 'regroup', 'the third player takes the last counter: the phase ends');
  assert.equal(st.g.init, 2);
  assert.deepEqual([st.g.blast, st.g.plan], [-1, -1], 'blast and plan go back to the middle at the start of the regroup phase');
  assert.equal(game.toMove(st), 2, 'regroup: resources from the initiative player, clockwise');
  for (const p of [2, 0, 1]) { assert.equal(game.toMove(st), p); go(st, { t: 'res', seat: p }); }
  assert.equal(st.g.round, 2); assert.equal(st.g.act, 2);
});

test('Twin Suns, 4 players: a player who took a counter passes from then on; the last player acts until they pass', () => {
  const st = tsGame(4);
  go(st, { t: 'counter', seat: 0, c: 'init' });
  go(st, { t: 'counter', seat: 1, c: 'blast' });
  go(st, { t: 'counter', seat: 2, c: 'plan' }); if (st.g.ask) ans(st, st.g.ask.opts[0].v);
  assert.equal(st.g.act, 3);
  assert.deepEqual(legalOf(st, 3).filter(a => a.t === 'counter' || a.t === 'pass').map(a => a.t), ['pass'], 'no counter left: pass is allowed');
  const u = put(st, 3, 'Battlefield Marine');
  go(st, { t: 'attack', seat: 3, unit: u, target: 'b1' });
  assert.equal(st.g.act, 3, 'the others took counters: the last player acts again');
  go(st, { t: 'pass', seat: 3 });
  assert.equal(st.g.phase, 'regroup');
});

test('three players, plain rules: the initiative counts as a pass; the phase ends once every player has passed in a row', () => {
  const st = tsGame(3, 9, { plain: true });
  assert.ok(!st.g.ts);
  assert.ok(legalOf(st, 0).some(a => a.t === 'pass') && legalOf(st, 0).some(a => a.t === 'init'));
  go(st, { t: 'pass', seat: 0 });
  go(st, { t: 'init', seat: 1 });
  assert.equal(st.g.act, 2);
  const u = put(st, 2, 'Battlefield Marine');
  go(st, { t: 'attack', seat: 2, unit: u, target: 'b0' });
  assert.equal(st.g.act, 0, 'an action starts the run of passes again; seat 1 took the initiative and is skipped');
  go(st, { t: 'pass', seat: 0 });
  assert.equal(st.g.phase, 'action');
  go(st, { t: 'pass', seat: 2 });
  assert.equal(st.g.phase, 'regroup'); assert.equal(st.g.init, 1);
});

test('Twin Suns attacks: any opponent\'s units or base; a Sentinel guards only its own controller', () => {
  const st = tsGame(3);
  const sentinel = Object.values(CARDS).find(d => d.id.startsWith('SOR_') && d.t === 'unit' && (d.ar || [])[0] === 'ground' && /^Sentinel\b/.test(d.text || '')).n;
  const u = put(st, 0, 'Battlefield Marine');
  const s = put(st, 1, sentinel);
  const v = put(st, 2, 'Battlefield Marine');
  const ts = legalOf(st, 0).filter(a => a.t === 'attack' && a.unit === u).map(a => a.target);
  assert.deepEqual(ts.sort(), [String(s), String(v), 'b2'].sort(), 'seat 1\'s Sentinel guards seat 1 only');
  go(st, { t: 'attack', seat: 0, unit: u, target: 'b2' });
  assert.equal(baseOf(st, 2).d, 3); assert.equal(baseOf(st, 1).d, 0);
});

test('Twin Suns: Darth Maul attacks units of two opponents; both are defending players (Karabast R60)', () => {
  const st = tsGame(3);
  enter(st); const u = newCard('TWI_135', 0); setDown(u, 0, 'ground', { ent: 0 });
  const a = put(st, 1, 'Battlefield Marine'), b = put(st, 2, 'Battlefield Marine');
  addFx(st, { k: 'mod', u, v: { kw: { overwhelm: true } }, until: 'phase' });
  go(st, { t: 'attack', seat: 0, unit: u, target: String(a) });
  assert.match(ask(st), /second unit/);
  ans(st, /Battlefield Marine/);
  assert.equal(st.g.P[1].ground.length, 0); assert.equal(st.g.P[2].ground.length, 0);
  const p = power(u);
  assert.equal(baseOf(st, 1).d, p - 3, 'excess damage goes to the first defender\'s base');
  assert.equal(baseOf(st, 2).d, p - 3, 'and the second\'s to theirs');
});

test('Twin Suns game end: a destroyed base eliminates its player, the eliminator heals 5, the game ends with the phase, most HP wins', () => {
  const st = tsGame(3);
  const u = put(st, 0, 'Battlefield Marine');
  put(st, 2, 'Battlefield Marine', 'ground');
  baseOf(st, 0).d = 12;
  const hp2 = CARDS[idOf(st.g.P[2].base)].hp;
  baseOf(st, 2).d = hp2 - 2;
  go(st, { t: 'attack', seat: 0, unit: u, target: 'b2' });
  assert.equal(st.g.P[2].elim, 1, 'seat 2 is eliminated');
  assert.equal(st.g.P[2].ground.length, 0, 'their cards leave play');
  assert.equal(baseOf(st, 0).d, 7, 'the player who eliminated them heals 5');
  assert.ok(!st.over, 'the game goes on to the end of the phase');
  assert.equal(st.g.act, 1);
  assert.ok(!legalOf(st, 1).some(a => a.t === 'attack' && a.target === 'b2'), 'an eliminated player can\'t be attacked');
  const d2 = baseOf(st, 2).d;
  go(st, { t: 'counter', seat: 1, c: 'blast' });
  assert.equal(baseOf(st, 2).d, d2, 'or damaged');
  assert.equal(st.g.act, 0);
  go(st, { t: 'counter', seat: 0, c: 'plan' }); if (st.g.ask) ans(st, st.g.ask.opts[0].v);
  // both players left have taken a counter: the action phase ends, and the game with it
  assert.ok(st.over);
  const left = p => CARDS[idOf(st.g.P[p].base)].hp - baseOf(st, p).d;
  const w = left(0) === left(1) ? [0, 1] : [left(0) > left(1) ? 0 : 1];
  assert.deepEqual(game.outcome(st).winners, w, 'the most HP left on their base wins');
});

test('Twin Suns deck rules: two different leaders (not Heroism and Villainy), one base, 80 cards, one copy of each', () => {
  const d = tsDeck(true);
  assert.deepEqual(deckProblems(d, { format: 'twinSuns' }), []);
  assert.match(deckProblems(d).join(' '), /Only a Twin Suns deck/);
  assert.deepEqual(decodeDeck(encodeDeck(d)), d, 'the second leader survives the lobby value');
  const { leader2, ...one } = d;
  assert.match(deckProblems(one, { format: 'twinSuns' }).join(' '), /second leader/);
  assert.match(deckProblems({ ...d, leader2: 'SOR_010' }, { format: 'twinSuns' }).join(' '), /Heroism and the Villainy/);
  assert.match(deckProblems({ ...d, leader2: d.leader }, { format: 'twinSuns' }).join(' '), /different cards/);
  const first = Object.keys(d.deck)[0];
  assert.match(deckProblems({ ...d, deck: { ...d.deck, [first]: 2 } }, { format: 'twinSuns' }).join(' '), /at most 1/);
  const short = Object.fromEntries(Object.entries(d.deck).slice(0, 79));
  assert.match(deckProblems({ ...d, deck: short }, { format: 'twinSuns' }).join(' '), /at least 80/);
});

test('Twin Suns: both leaders give their aspects; each deploys on its own', () => {
  const st = tsGame(3);
  enter(st);
  const g = st.g;
  // Luke (Vigilance, Heroism) and Leia (Command, Heroism): a Command card has no aspect penalty
  const cmd = Object.values(CARDS).find(d => d.id.startsWith('SOR_') && d.t === 'unit' && (d.asp || []).length === 1 && d.asp[0] === 'Command');
  const h = newCard(cmd.id, 0); g.P[0].hand.push(h);
  assert.equal(aspectPenalty(0, h), 0);
  for (let k = 0; k < 6; k++) { const r = newCard(FILLER, 0); setDown(r, 0, 'res'); }
  const deploys = legalOf(st, 0).filter(a => a.t === 'ability' && /:e$/.test(a.id));
  assert.equal(deploys.length, 2, 'two leaders, two epic actions');
  go(st, deploys.find(a => Number(a.id.split(':')[0]) === g.P[0].lead2));
  assert.equal(st.g.P[0].lead2, undefined); assert.equal(card(st.g.P[0].ldr2).dep, 1);
  assert.notEqual(st.g.P[0].lead, undefined, 'the other leader stays in the base zone');
});

/** A headless match between medium bots: n players, Twin Suns unless plain. */
function tsBotGame(n, seed, o = {}) {
  const options = { ...(o.plain ? {} : { format: 'twinSuns' }) };
  for (let p = 0; p < n; p++) options[`deck${p}`] = encodeDeck(tsDeck(p % 2 === 0, p));
  const st = newMatch(game, { seats: TS_NAMES.slice(0, n).map(name => ({ name, isBot: true, level: 'medium' })), seed, options });
  let k = 0;
  while (!st.over && k < 8000) {
    const mv = game.toMove(st); const seat = Array.isArray(mv) ? mv[0] : mv;
    const a = botAction(game, st, seat, (...m) => { throw new Error(m.join(' ')); });
    assert.ok(a, `no move at ply ${st.ply}`);
    go(st, a); k++;
  }
  assert.ok(st.over, `${n} players (seed ${seed}) did not finish`);
  return st;
}
test('Twin Suns: 3- and 4-player games between bots finish ("an opponent" is the next opponent for now)', () => {
  for (let s = 0; s < 3; s++) { const st = tsBotGame(3, 900 + s); assert.ok(game.outcome(st).winners.length >= 1); }
  for (let s = 0; s < 3; s++) { const st = tsBotGame(4, 950 + s); assert.ok(game.outcome(st).winners.length >= 1); }
  tsBotGame(3, 990, { plain: true });
});

test('three players: triggers of all three at once: the active player picks one player at a time (CR 7.6.10)', () => {
  const ran = [];
  CARDS.TST_ORD = { id: 'TST_ORD', n: 'Order Tester', t: 'unit', ar: ['ground'], cost: 1, p: 1, hp: 1, asp: [], text: '', rar: 'Common' };
  REG.abil.TST_ORD = { when: [{ ev: 'tstPing', run: (st, c) => { ran.push(c.p); } }] };
  CARDS.TST_ALL = { id: 'TST_ALL', n: 'Sweep Tester', t: 'event', cost: 0, asp: [], text: '', rar: 'Common' };
  REG.abil.TST_ALL = { event: st => emit(st, 'tstPing', {}) };
  const st = tsGame(3);
  for (const p of [0, 1, 2]) put(st, p, 'Order Tester');
  go(st, { t: 'play', seat: 0, card: inHand(st, 0, 'TST_ALL') });
  assert.match(ask(st), /whose resolve next/);
  ran.length = 0;
  ans(st, 'p2');
  assert.match(ask(st), /whose resolve next/, 'asked again once that player has been chosen');
  ran.length = 0;
  ans(st, 'p1');
  assert.deepEqual(ran, [2, 1, 0]);
});

// "An opponent" asks which; "each opponent" means each (GMC-4658)
/** A card into seat p's hand in a real match, and n more ready resources for p. */
function inHand(st, p, cardId, n = 8) { enter(st); const g = st.g; const u = newCard(cardId, p); g.P[p].hand.push(u); for (let k = 0; k < n; k++) { const r = newCard(FILLER, p); setDown(r, p, 'res'); } return u; }
test('three players: "enemy resources" may come from several opponents (Scanning Officer, The Wrong Ride)', () => {
  const st = tsGame(3);
  const officer = inHand(st, 0, 'SHD_114');
  go(st, { t: 'play', seat: 0, card: officer });
  assert.match(ask(st), /1 of 3: whose resource/); ans(st, 'p1');
  assert.match(ask(st), /2 of 3: whose resource/); ans(st, 'p2');
  assert.match(ask(st), /3 of 3: whose resource/); ans(st, 'p2');
  assert.ok(st.log.some(l => /among Ben/.test(l)) && st.log.some(l => /among Cat/.test(l)));
  enter(st);
  const ride = inHand(st, st.g.act, 'SEC_235');
  const me = st.g.act, [a, b] = [0, 1, 2].filter(q => q !== me);
  go(st, { t: 'play', seat: me, card: ride });
  const spent = q => st.g.P[q].res.filter(u => st.g.cs[u].x).length, before = [spent(a), spent(b)];
  if (st.g.ask && /whose resource/.test(ask(st))) { ans(st, `p${a}`); if (st.g.ask) ans(st, `p${b}`); }
  assert.deepEqual([spent(a) - before[0], spent(b) - before[1]], [1, 1]);
});

test('three players: "look at an opponent\'s hand" asks which opponent (Viper Probe Droid)', () => {
  const st = tsGame(3);
  const u = inHand(st, 0, 'SOR_228');
  go(st, { t: 'play', seat: 0, card: u });
  assert.match(ask(st), /which opponent/);
  assert.deepEqual(st.g.ask.opts.map(o => o.label), ['Ben', 'Cat']);
  ans(st, 'Cat');
  assert.ok(st.log.some(l => /Ann looks at Cat's hand/.test(l)));
  assert.deepEqual([...st.g.peek[0]].sort(), [...st.g.P[2].hand].sort());
});
test('three players: "each opponent discards a card" asks both opponents (No Bargain); "each enemy base" hits both (Reckless Gunslinger)', () => {
  const st = tsGame(3);
  const e = inHand(st, 0, 'SHD_244');
  const h1 = st.g.P[1].hand.length, h2 = st.g.P[2].hand.length;
  go(st, { t: 'play', seat: 0, card: e });
  assert.equal(st.g.ask.seat, 1); ans(st, st.g.ask.opts[0].v);
  assert.equal(st.g.ask.seat, 2); ans(st, st.g.ask.opts[0].v);
  assert.deepEqual([st.g.P[1].hand.length, st.g.P[2].hand.length], [h1 - 1, h2 - 1]);
  const st2 = tsGame(3);
  const g = inHand(st2, 0, 'SHD_160');
  go(st2, { t: 'play', seat: 0, card: g });
  assert.deepEqual([0, 1, 2].map(p => baseOf(st2, p).d), [1, 1, 1], '"each base": all three');
});
test('three players: the defending player is the one attacked (Chopper discards from the defender\'s deck)', () => {
  const st = tsGame(3);
  const u = put(st, 0, 'Chopper');
  const top1 = st.g.P[1].deck.length, top2 = st.g.P[2].deck.length;
  go(st, { t: 'attack', seat: 0, unit: u, target: 'b2' });
  assert.deepEqual([st.g.P[1].deck.length, st.g.P[2].deck.length], [top1, top2 - 1]);
});
test('three players, Bounty (CR 7.5.13F–G): the opponent who defeated it collects; its controller defeating it chooses who does', () => {
  const st = tsGame(3);
  put(st, 1, 'Hylobon Enforcer');
  const v = inHand(st, 0, id('Vanquish'));
  const h0 = st.g.P[0].hand.length - 1, h2 = st.g.P[2].hand.length;
  go(st, { t: 'play', seat: 0, card: v });   // the only unit: no question
  assert.equal(st.g.ask.seat, 0); assert.match(ask(st), /Collect the Bounty on Hylobon Enforcer/);
  ans(st, 'Collect it');
  assert.deepEqual([st.g.P[0].hand.length, st.g.P[2].hand.length], [h0 + 1, h2]);
  const st2 = tsGame(3);
  put(st2, 0, 'Hylobon Enforcer');
  const v2 = inHand(st2, 0, id('Vanquish'));
  const g1 = st2.g.P[1].hand.length, g2 = st2.g.P[2].hand.length;
  go(st2, { t: 'play', seat: 0, card: v2 });
  assert.equal(st2.g.ask.seat, 0); assert.match(ask(st2), /choose the opponent who may collect it/);
  assert.deepEqual(st2.g.ask.opts.map(o => o.label), ['Ben', 'Cat']);
  ans(st2, 'Cat');
  assert.equal(st2.g.ask.seat, 2); ans(st2, 'Collect it');
  assert.deepEqual([st2.g.P[1].hand.length, st2.g.P[2].hand.length], [g1, g2 + 1]);
});

/** Every written non-leader card once, dealt into 80-card singleton decks with two random leaders and a base each (Twin Suns rules). */
function fuzzDecks(seed) {
  let s = seed; const r = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const seen = new Set(), pool = [];
  for (const d of Object.values(CARDS).filter(x => ['unit', 'event', 'upgrade'].includes(x.t) && implemented(x.id)).sort((a, b) => a.id.localeCompare(b.id))) {
    const nm = d.n + (d.sub ? `, ${d.sub}` : ''); if (!seen.has(nm)) { seen.add(nm); pool.push(d.id); }
  }
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const leaders = Object.values(CARDS).filter(x => x.t === 'leader' && implemented(x.id));
  const bases = Object.values(CARDS).filter(x => x.t === 'base' && implemented(x.id));
  const out = [];
  for (let i = 0; i < pool.length; i += 80) {
    const ids = pool.slice(i, i + 80);
    for (let k = 0; ids.length < 80; k++) if (!ids.includes(pool[k])) ids.push(pool[k]);
    const deck = Object.fromEntries(ids.map(x => [x, 1]));
    for (let tries = 0; tries < 200; tries++) {
      const dk = { name: `Fuzz ${out.length}`, leader: leaders[Math.floor(r() * leaders.length)].id, leader2: leaders[Math.floor(r() * leaders.length)].id, base: bases[Math.floor(r() * bases.length)].id, deck };
      if (!deckProblems(dk, { format: 'twinSuns' }).length) { out.push(encodeDeck(dk)); break; }
    }
  }
  return { decks: out, cards: pool.length };
}
test('Twin Suns fuzz: every written card in a deck, 3- and 4-player bot games (easy and medium) finish without errors', () => {
  const { decks, cards } = fuzzDecks(4658);
  assert.ok(decks.length * 80 >= cards, 'every card is dealt into a deck');
  let i = 0, game0 = 0;
  while (i < decks.length) {
    const n = game0 % 2 ? 3 : 4, ds = decks.slice(i, i + n);
    while (ds.length < n) ds.push(decks[ds.length]);
    const options = { format: 'twinSuns' }; ds.forEach((d, p) => { options[`deck${p}`] = d; });
    const st = newMatch(game, { seats: TS_NAMES.slice(0, n).map((name, p) => ({ name, isBot: true, level: (p + game0) % 2 ? 'easy' : 'medium' })), seed: 4658 + game0, options });
    let k = 0;
    while (!st.over && k < 12000) {
      const mv = game.toMove(st); const seat = Array.isArray(mv) ? mv[0] : mv;
      const a = botAction(game, st, seat, (...m) => { throw new Error(m.join(' ')); });
      assert.ok(a, `no move at ply ${st.ply}`);
      go(st, a); k++;
    }
    assert.ok(st.over, `fuzz game ${game0} (${n} players) did not finish`);
    i += n; game0++;
  }
});

done();
console.log('bot win rates (medium vs medium, information only):', Object.entries(rates).map(([k, [w, n]]) => `${k} ${w}/${n}`).join(', '));

