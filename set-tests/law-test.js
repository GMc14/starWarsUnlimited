/**
 * law-test.js — A Lawless Time: Credit tokens, the other rules the set brings (see cards-law.js's header) and the cards
 * whose abilities are not a copy of a pattern already tested. Run with `node set-tests.mjs law` (part of `npm test`).
 */
import assert from 'node:assert/strict';
import game from '../rules.js';
import { listAbilities } from '../test-st.js';
import { CARDS } from '../core.js';
import { enter, card, P, units, power, maxHp, kwOf, baseLeft, nameOf, traitsOf, credits } from '../test-st.js';
import { deckProblems, implemented, encodeDeck, decodeDeck } from '../data.js';
import { newMatch, botAction } from '../../common/board/engine.js';
import { test, table, go, uid, play, attack, ans, ask, dmg } from '../test-kit.js';

const CR = (st, p, n) => { st.g.cr = st.g.cr || [0, 0]; st.g.cr[p] = n; return st; };
const cr = (st, p) => { enter(st); return credits(p); };
function useAb(st, re) {
  enter(st);
  const p = st.g.act;
  const a = listAbilities(p).find(x => re.test(x.label));
  assert.ok(a, `no ability ${re} (have: ${listAbilities(p).map(x => x.label).join(' / ')})`);
  return go(st, { t: 'ability', seat: p, id: a.id });
}
const canUse = (st, re) => { enter(st); return listAbilities(st.g.act).some(x => re.test(x.label)); };
const passTurn = st => go(st, { t: 'pass', seat: st.g.act });
const U = (st, p) => { enter(st); return units(p).map(nameOf); };
const ansIf = (st, which) => (st.g.ask ? ans(st, which) : st);
/** Make seat p's leader card id (table() finds leaders by name, and several sets share names). o.deployed: as a unit. */
function leader(st, p, cid, o = {}) {
  enter(st); const u = P(p).lead; st.g.code[u] = cid;
  if (o.deployed) { card(u).dep = 1; card(u).z = 'ground'; card(u).x = 0; P(p).ground.push(u); P(p).lead = undefined; }
  return u;
}
const game_legal = st => game.legalActions(st, st.g.act);
const listPlayable = st => { enter(st); return P(st.g.act).hand.filter(u => game_legal(st).some(a => a.t === 'play' && a.card === u)).map(nameOf); };
const readyN = (st, p) => { enter(st); return P(p).res.filter(u => !card(u).x).length; };

test('every A Lawless Time card is written, and a deck of them is legal', () => {
  const ids = Object.keys(CARDS).filter(k => /^LAW_\d/.test(k));
  assert.ok(ids.length > 250);
  assert.deepEqual(ids.filter(i => !implemented(i)), []);
  const deck = {}; for (const i of ['LAW_244', 'LAW_248', 'LAW_232', 'LAW_235', 'LAW_262', 'LAW_227', 'LAW_258']) deck[i] = 3;
  for (const i of ['LAW_236', 'LAW_238', 'LAW_240', 'LAW_241', 'LAW_242', 'LAW_243', 'LAW_246']) deck[i] = 3;
  for (const i of ['LAW_247', 'LAW_249', 'LAW_257', 'LAW_261', 'LAW_264', 'LAW_229']) deck[i] = 3;
  assert.deepEqual(deckProblems({ leader: 'LAW_018', base: 'LAW_028', deck }), []);
});

// ---------------------------------------------------------------------------------------------
// Credit tokens
// ---------------------------------------------------------------------------------------------
test('Credit tokens: created, they pay 1 less each while paying (the player chooses how many), and count as funds', () => {
  const st = table({ 0: { hand: ['Unmarked Credits', 'Windfall', 'Swoop Bike Marauder'], res: 6 }, 1: {} });
  play(st, 'Unmarked Credits');
  assert.equal(cr(st, 0), 1);
  passTurn(st);
  play(st, 'Windfall');   // 5: 1 resource left; the credit may pay
  ans(st, '0');           // keep the credit
  assert.equal(cr(st, 0), 4);
  assert.equal(readyN(st, 0), 0);
  passTurn(st);
  play(st, 'Swoop Bike Marauder');   // cost 4, no resources: 4 credits must pay (no question)
  assert.equal(cr(st, 0), 0);
  assert.ok(U(st, 0).includes('Swoop Bike Marauder'));
});
test('Credit tokens: an action cost [C=1] can be paid with one', () => {
  const st = table({ 0: { res: 0 }, 1: {} });
  leader(st, 0, 'LAW_005');
  assert.ok(!canUse(st, /search the top 3/));
  CR(st, 0, 1);
  useAb(st, /search the top 3/);
  assert.equal(cr(st, 0), 0);
});
test('Conveyex Security Captain: enemy Credit tokens lose their abilities (they pay for nothing)', () => {
  const st = table({ 0: { hand: ['Swoop Bike Marauder'], res: 0 }, 1: { ground: ['Conveyex Security Captain'] } });
  CR(st, 0, 4);
  assert.ok(!listPlayable(st).includes('Swoop Bike Marauder'));
  enter(st); st.g.P[1].ground = [];   // the Captain gone: the credits pay again
  assert.ok(listPlayable(st).includes('Swoop Bike Marauder'));
});
test('Lieutenant Gorn takes an enemy Credit token; Defiant Scrapper defeats one', () => {
  const st = table({ 0: { ground: ['Lieutenant Gorn'], hand: ['Defiant Scrapper'] }, 1: { ground: ['Underworld Thug'] } });
  CR(st, 1, 2);
  attack(st, 'Lieutenant Gorn', 'base');
  assert.equal(cr(st, 0), 1); assert.equal(cr(st, 1), 1);
  passTurn(st);
  play(st, 'Defiant Scrapper'); ans(st, '0'); ans(st, 'y');
  assert.equal(cr(st, 1), 0);
});
test('Hunter For Hire: any player may defeat their own Credit token to take control of it', () => {
  const st = table({ 0: {}, 1: { ground: ['Hunter For Hire'] } });
  assert.ok(!canUse(st, /Take control/i));
  CR(st, 0, 1);
  useAb(st, /take control/i);
  assert.ok(U(st, 0).includes('Hunter For Hire'));
  assert.equal(cr(st, 0), 0);
});
test('Jabba the Hutt (unit): an Underworld unit paid with a Credit token gains Ambush', () => {
  const st = table({ 0: { hand: ['Swoop Bike Marauder'], res: 10 }, 1: { ground: ['Battlefield Marine'] } });
  leader(st, 0, 'LAW_015', { deployed: true });
  CR(st, 0, 1);
  useAb(st, /Underworld unit from your hand/);   // the only candidate: no question
  ans(st, '1');
  enter(st);
  assert.ok(kwOf(uid(st, 'Swoop Bike Marauder', 0)).ambush);
});

// ---------------------------------------------------------------------------------------------
// The other rules the set brings
// ---------------------------------------------------------------------------------------------
test('LAW bases: play a card ignoring 1 of its Vigilance/Command/Aggression/Cunning penalties', () => {
  // Swoop Bike Marauder is Vigilance/Heroism: with a Command/Villainy leader the Vigilance and Heroism icons would cost +4
  const st = table({ 0: { base: "Daimyo's Palace", hand: ['Swoop Bike Marauder'], res: 6 }, 1: {} });
  leader(st, 0, 'LAW_008');
  useAb(st, /epic action/);
  ansIf(st, 'Swoop Bike Marauder');
  assert.equal(readyN(st, 0), 0, '4 + 2 (Heroism) = 6');
});
test('Saw Gerrera: the attacker gets +2/+0 and Overwhelm and is defeated after the attack', () => {
  const st = table({ 0: { ground: ['Battlefield Marine'] }, 1: { ground: ['Underworld Thug'] } });
  leader(st, 0, 'LAW_001');
  useAb(st, /Attack with a unit/);
  ans(st, 'Underworld Thug');
  assert.deepEqual(U(st, 0), []);
  assert.equal(baseLeft(1), 30 - 2, '5 power - 3 HP: 2 through with Overwhelm');
});
test('Flash the Vents: defeated only if it damaged a base', () => {
  const st = table({ 0: { hand: ['Flash the Vents'], ground: ['Wampa'] }, 1: { ground: ['Scavenging Sandcrawler'] } });
  play(st, 'Flash the Vents'); ans(st, 'Scavenging Sandcrawler');   // 6 power into a 1/7: nothing through to the base
  assert.ok(U(st, 0).includes('Wampa'));
  const st2 = table({ 0: { hand: ['Flash the Vents'], ground: ['Battlefield Marine'] }, 1: {} });
  play(st2, 'Flash the Vents'); ansIf(st2, /base/);
  assert.ok(!U(st2, 0).includes('Battlefield Marine'));
  assert.equal(baseLeft(1), 25);
});
test('The Stranger: the defender may deal its combat damage first', () => {
  const st = table({ 0: { ground: ['The Stranger'] }, 1: { ground: ['Underworld Thug'] } });
  attack(st, 'The Stranger', 'Underworld Thug');
  ans(st, /defending unit deals/);
  assert.equal(dmg(st, 'The Stranger', 0), 2);
  assert.ok(!U(st, 1).includes('Underworld Thug'));
});
test('Betrayed Trust: that unit deals no combat damage this phase', () => {
  const st = table({ 0: { hand: ['Betrayed Trust'], ground: ['Battlefield Marine'] }, 1: { ground: ['Wampa'] } });
  play(st, 'Betrayed Trust'); ansIf(st, 'Wampa');
  passTurn(st);
  attack(st, 'Battlefield Marine', 'Wampa');
  assert.equal(dmg(st, 'Battlefield Marine', 0), 0);
  assert.equal(dmg(st, 'Wampa', 1), 3);
});
test('Enfys Nest (unit): an On Attack ability is used again, once each round', () => {
  const st = table({ 0: { ground: ['Swoop Bike Marauder', 'Swoop Bike Marauder'] }, 1: {} });
  leader(st, 0, 'LAW_014', { deployed: true });
  const h0 = P(0).hand.length;
  const [a] = P(0).ground;
  go(st, { t: 'attack', seat: 0, unit: a, target: 'base' });
  ans(st, 'y');
  enter(st); assert.equal(P(0).hand.length, h0 + 2);
  passTurn(st);
  const b = P(0).ground[1];
  go(st, { t: 'attack', seat: 0, unit: b, target: 'base' });
  enter(st); assert.equal(st.g.ask, null); assert.equal(P(0).hand.length, h0 + 3);
});
test('Max Rebo: an additional regroup phase (draw 2 more)', () => {
  const st = table({ 0: { ground: ['Max Rebo'] }, 1: {} });
  enter(st); const h = P(0).hand.length;
  passTurn(st); passTurn(st);
  go(st, { t: 'res', seat: 0 }); go(st, { t: 'res', seat: 1 });
  enter(st); assert.equal(st.g.step, 'rres', 'a second regroup phase');
  go(st, { t: 'res', seat: 0 }); go(st, { t: 'res', seat: 1 });
  enter(st);
  assert.equal(P(0).hand.length, h + 4);
  assert.equal(st.g.phase, 'action');
});
test('Obi-Wan Kenobi: with 7 units, their printed power and HP are 7', () => {
  const st = table({ 0: { ground: ['LAW_036', 'Battlefield Marine', 'Underworld Thug', 'Underworld Thug', 'Underworld Thug', 'Underworld Thug', 'Underworld Thug'] }, 1: {} });
  assert.equal(power(uid(st, 'Battlefield Marine', 0)), 7);
  enter(st); assert.equal(maxHp(uid(st, 'Battlefield Marine', 0)), 7);
});
test('Adventurer Sniper Rifle: an undamaged ground unit\'s printed HP is 1 for this phase', () => {
  const st = table({ 0: { ground: ['Battlefield Marine'], hand: ['Adventurer Sniper Rifle'] }, 1: { ground: ['Wampa'] } });
  play(st, 'Adventurer Sniper Rifle', { to: uid(st, 'Battlefield Marine', 0) });
  passTurn(st);
  useAb(st, /printed HP/);
  ansIf(st, 'Wampa');
  enter(st); assert.equal(maxHp(uid(st, 'Wampa', 1)), 1);
});
test("That's a Rock: discarded from the deck, its own ability may deal 1 damage; Sebulba's Podracer readies", () => {
  const st = table({ 0: { ground: ['Bracca Shipbreaker', "Sebulba's Podracer"], deck: ["That's a Rock", 'Underworld Thug'] }, 1: { ground: ['Battlefield Marine'] } });
  enter(st); card(uid(st, "Sebulba's Podracer", 0)).x = 1;
  attack(st, 'Bracca Shipbreaker', 'base');
  ans(st, /That's a Rock/);          // two triggers: the player orders them
  ans(st, 'Battlefield Marine');
  ans(st, 'y');
  assert.equal(dmg(st, 'Battlefield Marine', 1), 1);
  assert.equal(card(uid(st, "Sebulba's Podracer", 0)).x, 0);
});
test('Rey, Skywalker: opponents cannot take control of her nor defeat her with abilities', () => {
  const st = table({ 0: { hand: ['Lost and Forgotten'] }, 1: { ground: ['Rey'] } });
  play(st, 'Lost and Forgotten'); ansIf(st, 'Rey');
  assert.ok(U(st, 1).includes('Rey'));
});
test('Malakili: Creature units you own out of play gain Underworld (Jabba leader action can return them)', () => {
  const st = table({ 0: { ground: ['LAW_212'], hand: ['Milodon Rider'] }, 1: {} });
  enter(st); assert.ok(traitsOf(uid(st, 'Milodon Rider', 0)).includes('Underworld'));
});
test('Hondo Ohnaka: play the top card of the deck once each round', () => {
  const st = table({ 0: { ground: ['LAW_094'], deck: ['Battlefield Marine', 'Underworld Thug'] }, 1: {} });
  useAb(st, /top card of your deck/);
  assert.ok(U(st, 0).includes('Battlefield Marine'));
  passTurn(st);
  assert.ok(!canUse(st, /top card of your deck/));
});
test('Transmission Jamming: the named card cannot be played this phase', () => {
  const st = table({ 0: { hand: ['Transmission Jamming'] }, 1: { hand: ['Battlefield Marine'] } });
  play(st, 'Transmission Jamming');
  ans(st, 'Battlefield Marine');
  enter(st); st.g.act = 1;
  assert.ok(!game_legal(st).some(a => a.t === 'play'));
});
test('Rose Tico enters ready with a non-unique unit; Salacious Crumb with Jabba', () => {
  const st = table({ 0: { ground: ['Battlefield Marine'], hand: ['LAW_223', 'LAW_210'] }, 1: {} });
  leader(st, 0, 'LAW_015');
  play(st, 'Rose Tico');
  assert.equal(card(uid(st, 'Rose Tico', 0)).x, 0);
  passTurn(st);
  play(st, 'Salacious Crumb');
  assert.equal(card(uid(st, 'Salacious Crumb', 0)).x, 0);
});
test('Weequay Pirate: paid only with Credit tokens, it gets an Experience token', () => {
  const st = table({ 0: { hand: ['Weequay Pirate'], res: 0 }, 1: {} });
  CR(st, 0, 2);
  play(st, 'Weequay Pirate');
  assert.equal(power(uid(st, 'Weequay Pirate', 0)), 3);
});
test('Two-Faced Troig: an opponent takes control of it for 2 Credit tokens', () => {
  const st = table({ 0: { hand: ['Two-Faced Troig'] }, 1: {} });
  play(st, 'Two-Faced Troig'); ans(st, 'y');
  assert.ok(U(st, 1).includes('Two-Faced Troig'));
  assert.equal(cr(st, 0), 2);
});
test('Luke Skywalker: the opponent chooses, a Credit and he readies, or 5 damage', () => {
  const st = table({ 0: { hand: ['LAW_080'] }, 1: { ground: ['Wampa'] } });
  play(st, 'Luke Skywalker');
  ans(st, /Credit token/);
  assert.equal(cr(st, 1), 1);
  assert.equal(card(uid(st, 'Luke Skywalker', 0)).x, 0);
});
test('Double-Cross: exchange control; the one taking the cheaper unit gets the difference in Credits', () => {
  const st = table({ 0: { hand: ['Double-Cross'], ground: ['Underworld Thug'] }, 1: { ground: ['Wampa'] } });
  play(st, 'Double-Cross'); ansIf(st, 'Underworld Thug'); ansIf(st, 'Wampa');
  assert.ok(U(st, 0).includes('Wampa'));
  assert.ok(U(st, 1).includes('Underworld Thug'));
  assert.equal(cr(st, 1), 4 - 2);
});
test('Cad Bane: defeat Credits for Experience; Han Solo leader: defeat any friendly token for damage', () => {
  const st = table({ 0: { ground: ['LAW_032'] }, 1: { ground: ['Wampa'] } });
  CR(st, 0, 3);
  attack(st, 'Cad Bane', 'base');
  if (/Overwhelm|Shield/.test(ask(st) || '')) ansIf(st, st.g.ask.opts[0].v);
  ans(st, '2');
  assert.equal(cr(st, 0), 1);
  assert.equal(power(uid(st, 'Cad Bane', 0)), 8);
});
test('The Client: exhausts an enemy unit only if you created a token this phase', () => {
  const st = table({ 0: { hand: ['Unmarked Credits'] }, 1: { ground: ['Wampa'] } });
  leader(st, 0, 'LAW_016');
  useAb(st, /created a token/);
  assert.equal(card(uid(st, 'Wampa', 1)).x, 0);
  const st2 = table({ 0: { hand: ['Unmarked Credits'] }, 1: { ground: ['Wampa'] } });
  leader(st2, 0, 'LAW_016');
  play(st2, 'Unmarked Credits'); passTurn(st2);
  useAb(st2, /created a token/);
  ansIf(st2, 'Wampa');
  assert.equal(card(uid(st2, 'Wampa', 1)).x, 1);
});
test('Maul: takes a unit after hitting a base; it returns when Maul leaves play', () => {
  const st = table({ 0: { ground: ['LAW_054'], hand: ['Lost and Forgotten'] }, 1: { space: ['TIE/ln Fighter'] } });
  attack(st, 'Maul', 'base');
  ans(st, 'TIE/ln Fighter');
  assert.ok(U(st, 0).includes('TIE/ln Fighter'));
  passTurn(st);
  play(st, 'Lost and Forgotten'); ans(st, 'Maul');
  assert.ok(U(st, 1).includes('TIE/ln Fighter'), 'back to its owner');
});
test('Single Reactor Ignition: all units defeated, 1 damage to the base per enemy unit', () => {
  const st = table({ 0: { hand: ['Single Reactor Ignition'], ground: ['Battlefield Marine'], res: 14 }, 1: { ground: ['Wampa', 'Underworld Thug'] } });
  play(st, 'Single Reactor Ignition');
  assert.deepEqual(U(st, 0), []); assert.deepEqual(U(st, 1), []);
  assert.equal(baseLeft(1), 28);
});
test('Stockpile: this event and the top card become resources', () => {
  const st = table({ 0: { hand: ['Stockpile'], res: 10 }, 1: {} });
  play(st, 'Stockpile');
  enter(st); assert.equal(P(0).res.length, 12);
});
test('Salvaged Materials: an Item upgrade from the discard for 3 less, defeated at the regroup phase', () => {
  const st = table({ 0: { hand: ['Salvaged Materials'], disc: ['Thermal Detonator'], ground: ['Battlefield Marine'], res: 4 }, 1: {} });
  play(st, 'Salvaged Materials');
  ansIf(st, 'Thermal Detonator'); ansIf(st, 'Battlefield Marine');
  assert.equal(power(uid(st, 'Battlefield Marine', 0)), 4);
  enter(st); assert.equal(P(0).res.filter(u => !card(u).x).length, 4 - 1 - 2, 'Salvaged 1, the Detonator 3 + 2 (Aggression) - 3');
  passTurn(st); passTurn(st);
  assert.equal(power(uid(st, 'Battlefield Marine', 0)), 3, 'defeated at the start of the regroup phase');
});

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
test('Tobias Beckett: give a friendly unit away for a Credit; deployed, defeat units you own but don\'t control', () => {
  const st = table({ 0: { ground: ['Battlefield Marine'] }, 1: {} });
  leader(st, 0, 'LAW_002');
  useAb(st, /opponent takes control/);
  assert.ok(U(st, 1).includes('Battlefield Marine'));
  assert.equal(cr(st, 0), 1);
});
test('Aurra Sing: defeat a non-leader unit with 1 or less remaining HP', () => {
  const st = table({ 0: {}, 1: { ground: ['Battlefield Marine', 'Wampa'] } });
  leader(st, 0, 'LAW_004');
  enter(st); card(uid(st, 'Battlefield Marine', 1)).d = 2;
  useAb(st, /remaining HP/);
  assert.deepEqual(U(st, 1), ['Wampa']);
});
test('Vel Sartha: an Experience token, then the opponent creates a Credit token', () => {
  const st = table({ 0: { ground: ['Battlefield Marine'] }, 1: {} });
  leader(st, 0, 'LAW_006');
  useAb(st, /Experience token/); ansIf(st, 'Battlefield Marine');
  assert.equal(power(uid(st, 'Battlefield Marine', 0)), 4);
  assert.equal(cr(st, 1), 1);
});
test('Boba Fett leader: a friendly Bounty Hunter defeats the defender; may exhaust for a Credit', () => {
  const st = table({ 0: { ground: ['Patient Hunter'] }, 1: { ground: ['Imperial Door Technician'] } });
  const b = leader(st, 0, 'LAW_007');
  attack(st, 'Patient Hunter', 'Imperial Door Technician');
  ans(st, 'y');
  assert.equal(cr(st, 0), 1);
  assert.equal(card(b).x, 1);
});
test('Hera Syndulla: with 2 units, Heroism units are played without aspect penalties', () => {
  const st = table({ 0: { ground: ['Underworld Thug', 'Underworld Thug'], hand: ['Swoop Bike Marauder'], res: 4 }, 1: {} });
  leader(st, 0, 'LAW_009');
  play(st, 'Swoop Bike Marauder');
  assert.equal(readyN(st, 0), 0, 'cost 4, its Vigilance penalty ignored');
});
test('Leia Organa: +1/+1 per different aspect of the unit', () => {
  const st = table({ 0: { ground: ['LAW_032'] }, 1: {} });
  leader(st, 0, 'LAW_010');
  useAb(st, /each different aspect/); ansIf(st, 'Cad Bane');
  assert.equal(power(uid(st, 'Cad Bane', 0)), 6 + 3, 'Vigilance, Command, Villainy');
});
test('Darth Vader: discard a card from hand to deal 1 damage to a unit or base', () => {
  const st = table({ 0: { hand: ['Underworld Thug'] }, 1: {} });
  leader(st, 0, 'LAW_011');
  useAb(st, /unit or base/);
  ansIf(st, /Ben's base/);
  assert.equal(baseLeft(1), 29);
});
test('Chewbacca: defeat a resource for 2 damage and a Credit; he deploys for 4', () => {
  const st = table({ 0: { res: 5 }, 1: { ground: ['Battlefield Marine'] } });
  leader(st, 0, 'LAW_013');
  useAb(st, /friendly resource/);
  ansIf(st, st.g.ask && st.g.ask.opts[0].v);
  ansIf(st, 'Battlefield Marine');
  enter(st); assert.equal(P(0).res.length, 4);
  assert.equal(cr(st, 0), 1);
  assert.equal(dmg(st, 'Battlefield Marine', 1), 2);
});
test('Han Solo leader: defeat a friendly token (a Shield) to deal 1 damage', () => {
  const st = table({ 0: { ground: ['Battlefield Marine'] }, 1: { ground: ['Wampa'] } });
  leader(st, 0, 'LAW_017');
  enter(st); card(uid(st, 'Battlefield Marine', 0)).sh = 1;
  useAb(st, /friendly token/);
  ansIf(st, 'Wampa');
  enter(st); assert.equal(card(uid(st, 'Battlefield Marine', 0)).sh, 0);
  assert.equal(dmg(st, 'Wampa', 1), 1);
});
test('Lando Calrissian: an aspect named, a deck discarded; a match makes a Credit', () => {
  const st = table({ 0: {}, 1: { deck: ['Battlefield Marine', 'Underworld Thug'] } });
  leader(st, 0, 'LAW_018');
  useAb(st, /Choose an aspect/);
  ans(st, /Heroism/); ans(st, /Opponent/);
  assert.equal(cr(st, 0), 1);
});

// ---------------------------------------------------------------------------------------------
// Bases
// ---------------------------------------------------------------------------------------------
test('Alliance Outpost: defeat a friendly token (a Credit) for a Shield token', () => {
  const st = table({ 0: { base: 'Alliance Outpost', ground: ['Battlefield Marine'] }, 1: {} });
  CR(st, 0, 1);
  useAb(st, /epic action/);
  ans(st, /Shield/); ansIf(st, 'Battlefield Marine');
  assert.equal(cr(st, 0), 0);
  enter(st); assert.equal(card(uid(st, 'Battlefield Marine', 0)).sh, 1);
});
test('Great Pit of Carkoon: discard a unit to search the deck for The Sarlacc of Carkoon', () => {
  const st = table({ 0: { base: 'Great Pit of Carkoon', hand: ['Underworld Thug'], deck: ['Underworld Thug', 'The Sarlacc of Carkoon', 'Wampa'] }, 1: {} });
  useAb(st, /epic action/);
  ans(st, 'The Sarlacc of Carkoon');
  enter(st); assert.deepEqual(P(0).hand.map(nameOf), ['The Sarlacc of Carkoon']);
});
test('Citadel Research Center: [C=1] a resource back to hand, the top card resourced', () => {
  const st = table({ 0: { base: 'Citadel Research Center', res: 3, deck: ['Wampa', 'Underworld Thug'] }, 1: {} });
  useAb(st, /epic action/);
  ansIf(st, st.g.ask && st.g.ask.opts[0].v);
  enter(st); assert.equal(P(0).res.length, 3); assert.ok(P(0).res.some(u => nameOf(u) === 'Wampa'));
});

// ---------------------------------------------------------------------------------------------
// Units, upgrades and events
// ---------------------------------------------------------------------------------------------
test('Vermillion: the revealed card is played free by a chosen player; the other gets Credits equal to its cost', () => {
  const st = table({ 0: { space: ['Vermillion'], deck: ['Wampa', 'Underworld Thug'] }, 1: {} });
  attack(st, 'Vermillion', 'base');
  ans(st, /^Ann|You/); ans(st, /^Ann|You/); ans(st, 'y');
  assert.ok(U(st, 0).includes('Wampa'));
  assert.equal(cr(st, 1), 4);
});
test('L3-37: Droid units from the top 10 with combined cost 5 or less, played for free', () => {
  const st = table({ 0: { hand: ['LAW_063'], deck: ['Interrogation Droid', 'BT-1', 'Underworld Thug'] }, 1: {} });
  play(st, 'L3-37');
  ans(st, 'Interrogation Droid'); ans(st, 'BT-1');
  assert.ok(U(st, 0).includes('BT-1') && U(st, 0).includes('Interrogation Droid'));
});
test('Tear This Ship Apart: play an opponent\'s resource for free; they resource their top card', () => {
  const st = table({ 0: { hand: ['Tear This Ship Apart'], res: 12 }, 1: { res: 0, resCards: ['Wampa'], deck: ['Underworld Thug'] } });
  play(st, 'Tear This Ship Apart'); ans(st, 'Wampa');
  assert.ok(U(st, 0).includes('Wampa'));
  enter(st); assert.equal(P(1).res.length, 1);
});
test('Fire Across the Galaxy: friendly Spectre units\' When Played abilities used again', () => {
  const st = table({ 0: { hand: ['Fire Across the Galaxy'], ground: ['LAW_055'], res: 10 }, 1: {} });
  play(st, 'Fire Across the Galaxy'); ansIf(st, 'Chopper');
  assert.equal(power(uid(st, 'Chopper', 0)), 2);
});
test('Qui-Gon Jinn: look at 3, discard 1, the rest back in any order', () => {
  const st = table({ 0: { hand: ['LAW_237'], deck: ['Wampa', 'Battlefield Marine', 'Underworld Thug', 'Rose Tico'] }, 1: {} });
  play(st, 'Qui-Gon Jinn');
  ans(st, 'Wampa'); ans(st, 'Underworld Thug');
  enter(st); const d = P(0).deck.slice(-2).reverse().map(nameOf);
  assert.deepEqual(d, ['Underworld Thug', 'Battlefield Marine']);
  assert.ok(P(0).disc.some(u => nameOf(u) === 'Wampa'));
});
test('Galen Erso: the opponent may get him; enemy units gain Raid 1 and Saboteur', () => {
  const st = table({ 0: { hand: ['LAW_233'], ground: ['Battlefield Marine'] }, 1: { ground: ['Wampa'] } });
  play(st, 'Galen Erso'); ans(st, 'y');
  assert.ok(U(st, 1).includes('Galen Erso'));
  enter(st); assert.ok(kwOf(uid(st, 'Battlefield Marine', 0)).saboteur);
});
test("Anakin's Podracer: first attacker this phase deals combat damage first", () => {
  const st = table({ 0: { ground: ["Anakin's Podracer"] }, 1: { ground: ['Battlefield Marine'] } });
  attack(st, "Anakin's Podracer", 'Battlefield Marine');
  assert.ok(U(st, 0).includes("Anakin's Podracer"));
  assert.ok(!U(st, 1).includes('Battlefield Marine'));
});
test('Dengar: the highest-cost enemy unit defeated makes a Credit, once each round', () => {
  const st = table({ 0: { ground: ['LAW_053'], hand: ['Lost and Forgotten', 'Lost and Forgotten'], res: 20 }, 1: { ground: ['Wampa', 'Battlefield Marine'] } });
  play(st, 'Lost and Forgotten'); ans(st, 'Wampa');
  assert.equal(cr(st, 0), 1);
  passTurn(st);
  play(st, 'Lost and Forgotten'); ans(st, '0'); ansIf(st, 'Battlefield Marine');
  assert.ok(!U(st, 1).length);
  assert.equal(cr(st, 0), 1, 'once each round');
});
test('Maz Kanata: plays an Underworld unit for 4 less, ready, back to the deck bottom at the regroup', () => {
  const st = table({ 0: { ground: ['LAW_074'], deck: ['Wampa', 'Swoop Bike Marauder'] }, 1: {} });
  attack(st, 'Maz Kanata', 'base');
  ansIf(st, 'Swoop Bike Marauder');
  assert.ok(U(st, 0).includes('Swoop Bike Marauder'));
  assert.equal(card(uid(st, 'Swoop Bike Marauder', 0)).x, 0);
  passTurn(st); passTurn(st);
  assert.ok(!U(st, 0).includes('Swoop Bike Marauder'));
});
test('Shadow of Stygeon Prime: the unit can\'t ready; 2 damage to its controller\'s base each regroup', () => {
  const st = table({ 0: { hand: ['Shadow of Stygeon Prime'] }, 1: { ground: ['Wampa'] } });
  play(st, 'Shadow of Stygeon Prime', { to: uid(st, 'Wampa', 1) });
  passTurn(st); passTurn(st);
  assert.equal(baseLeft(1), 28);
});
test('Governor\'s Shuttle: each player chooses a unit they control; both are defeated', () => {
  const st = table({ 0: { hand: ["Governor's Shuttle"], ground: ['Underworld Thug'] }, 1: { ground: ['Wampa', 'Battlefield Marine'] } });
  play(st, "Governor's Shuttle");
  ans(st, 'Battlefield Marine'); ans(st, 'Underworld Thug');
  assert.deepEqual(U(st, 1), ['Wampa']);
  assert.deepEqual(U(st, 0), ["Governor's Shuttle"]);
});
test('Choke on Aspirations: up to 5 damage to a friendly unit; if it survives, heal that much', () => {
  const st = table({ 0: { hand: ['Choke on Aspirations'], ground: ['Wampa'] }, 1: {} });
  enter(st); st.g.bd = st.g.bd || {};
  play(st, 'Choke on Aspirations'); ansIf(st, 'Wampa'); ans(st, '4');
  assert.equal(dmg(st, 'Wampa', 0), 4);
});
test('Display Piece: the defeated unit becomes its controller\'s resource', () => {
  const st = table({ 0: { hand: ['Display Piece'] }, 1: { ground: ['Wampa'], res: 3 } });
  play(st, 'Display Piece'); ansIf(st, 'Wampa');
  enter(st); assert.equal(P(1).res.length, 4);
});
test('Intimidator: resources back to hand, a Credit each', () => {
  const st = table({ 0: { hand: ['Intimidator'], res: 20 }, 1: {} });
  play(st, 'Intimidator');
  enter(st); const r = P(0).res.slice(0, 2);
  go(st, { t: 'ans', seat: 0, v: st.g.ask.opts.find(o => o.u === r[0]).v });
  go(st, { t: 'ans', seat: 0, v: st.g.ask.opts.find(o => o.u === r[1]).v });
  ansIf(st, st.g.ask && (st.g.ask.opts.find(o => /done|none/i.test(o.label)) || {}).v);
  assert.equal(cr(st, 0), 2);
});
test('Targeted For Removal: when the unit is defeated, its opponent gets Credits equal to its cost', () => {
  const st = table({ 0: { hand: ['Targeted For Removal', 'Lost and Forgotten'], res: 20 }, 1: { ground: ['Wampa'] } });
  play(st, 'Targeted For Removal', { to: uid(st, 'Wampa', 1) });
  passTurn(st);
  play(st, 'Lost and Forgotten'); ansIf(st, 'Wampa');
  assert.equal(cr(st, 0), 4);
});
test('Fulcrum: the unit becomes Rebel and other friendly Rebels get +2/+2', () => {
  const st = table({ 0: { hand: ['Fulcrum'], ground: ['Underworld Thug', 'Battlefield Marine'] }, 1: {} });
  play(st, 'Fulcrum', { to: uid(st, 'Underworld Thug', 0) });
  enter(st); assert.ok(traitsOf(uid(st, 'Underworld Thug', 0)).includes('Rebel'));
  assert.equal(power(uid(st, 'Battlefield Marine', 0)), 5);
});
test('The Master Codebreaker: the first Gambit each round costs 1 less', () => {
  const st = table({ 0: { ground: ['The Master Codebreaker'], hand: ['The Axe Forgets'], res: 1 }, 1: { ground: ['Battlefield Marine'] } });
  play(st, 'The Axe Forgets'); ansIf(st, 'Battlefield Marine');
  assert.ok(U(st, 1).length === 0);
});
test('Hold For Questioning: exhaust, look at the hand, discard a card sharing an aspect', () => {
  const st = table({ 0: { hand: ['Hold For Questioning'], res: 10 }, 1: { ground: ['Battlefield Marine'], hand: ['Wampa', 'Swoop Bike Marauder'] } });
  play(st, 'Hold For Questioning'); ansIf(st, 'Battlefield Marine');
  ansIf(st, 'Swoop Bike Marauder');
  enter(st); assert.deepEqual(P(1).hand.map(nameOf), ['Wampa']);
});
test('Anakin Skywalker: the first attacker this phase may go back to hand to heal the base', () => {
  const st = table({ 0: { ground: ['LAW_088', 'Battlefield Marine'] }, 1: {} });
  enter(st); st.g.bd = st.g.bd;
  attack(st, 'Battlefield Marine', 'base');
  ans(st, 'y');
  enter(st); assert.ok(P(0).hand.some(u => nameOf(u) === 'Battlefield Marine'));
});
test('Improvise: play the top card for 1 less', () => {
  const st = table({ 0: { hand: ['Improvise'], deck: ['Battlefield Marine'] }, 1: {} });
  play(st, 'Improvise'); ans(st, /Play it/);
  assert.ok(U(st, 0).includes('Battlefield Marine'));
});
test('Liberty: exhaust and return cheap upgrades', () => {
  const st = table({ 0: { hand: ['Liberty'], res: 14 }, 1: { ground: ['Wampa'] } });
  enter(st); card(uid(st, 'Wampa', 1)).sh = 1;
  play(st, 'Liberty'); ansIf(st, 'Wampa');
  enter(st); assert.equal(card(uid(st, 'Wampa', 1)).sh, 0); assert.equal(card(uid(st, 'Wampa', 1)).x, 1);
});

// ---------------------------------------------------------------------------------------------
// Bot matches with A Lawless Time decks: every card gets played by the bots without an error
// ---------------------------------------------------------------------------------------------
test('bot matches with random A Lawless Time decks finish without an error', () => {
  const ids = Object.keys(CARDS).filter(k => /^LAW_\d/.test(k));
  const leaders = ids.filter(i => CARDS[i].t === 'leader'), bases = ids.filter(i => CARDS[i].t === 'base');
  const pool = ids.filter(i => ['unit', 'event', 'upgrade'].includes(CARDS[i].t));
  let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  const deckOf = k => {
    const deck = {};
    // 51 cards, 3 copies of 17 cards, walking the pool so every card is in some deck
    for (let j = 0; j < 17; j++) deck[pool[(k * 17 + j) % pool.length]] = 3;
    return encodeDeck({ name: `LAW ${k}`, leader: leaders[k % leaders.length], base: bases[Math.floor(rnd() * bases.length)], deck });
  };
  const games = Math.ceil(pool.length / 34);
  for (let k = 0; k < games; k++) {
    const d0 = deckOf(2 * k), d1 = deckOf(2 * k + 1);
    assert.deepEqual(deckProblems(decodeDeck(d0)), []);
    const st = newMatch(game, { seats: [{ name: 'A', isBot: true, level: 'medium' }, { name: 'B', isBot: true, level: 'medium' }], seed: 100 + k, options: { deck0: d0, deck1: d1 } });
    let n = 0;
    while (!st.over && n < 5000) {
      const mv = game.toMove(st); const seat = Array.isArray(mv) ? mv[0] : mv;
      const a = botAction(game, st, seat, (...m) => { throw new Error(m.join(' ')); });
      assert.ok(a, `no move at ply ${st.ply} (game ${k})`);
      go(st, a); n++;
    }
    assert.ok(st.over, `game ${k} did not finish`);
  }
});
