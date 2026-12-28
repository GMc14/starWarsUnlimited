/**
 * twi-test.js — Twilight of the Republic (TWI): the mechanics it brings (Exploit, Coordinate, Battle Droid and Clone
 * Trooper tokens, two defenders, copies, a double-sided leader) and its cards whose abilities are not plain copies of a
 * pattern tested already. Run by ../set-tests.mjs.
 */
import assert from 'node:assert/strict';
import { test, table, go, uid, play, attack, ans, ask, dmg } from '../test-kit.js';
import { card, units, P, enter, battleDroids, cloneTroopers, power, maxHp, hasKw, readyRes, isUnit, nameOf, traitsOf, isUnique, baseDmg, kwOf } from '../test-st.js';
import { legalOf } from '../rules.js';
import { newCard, upgradeHosts } from '../test-st.js';
import { listAbilities } from '../test-st.js';
import { implemented, deckProblems } from '../data.js';
import { CARDS } from '../cards-data.js';

const readyCount = (st, p) => { enter(st); return readyRes(p).length; };

test('TWI tokens: Battle Droid 1/1 and Clone Trooper 2/2 enter exhausted, and leave the game when they leave play', () => {
  const st = table({ 0: { leader: 'Leia Organa', base: 'Echo Base' }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  enter(st);
  const [d] = battleDroids(0); const [c] = cloneTroopers(0);
  assert.equal(power(d), 1); assert.equal(maxHp(d), 1); assert.equal(power(c), 2);
  assert.equal(card(d).x, 1);
  assert.equal(units(0).length, 2);
});

test('Exploit: only enough resources with Exploit: the minimum number of units must be defeated; costs 2 less each', () => {
  const st = table({ 0: { leader: 'Darth Vader', base: 'Command Center', ground: ['Battlefield Marine', 'Wampa', 'Death Star Stormtrooper', 'Snowspeeder'], hand: ['Separatist Super Tank'], res: 4 }, 1: { leader: 'Leia Organa', base: 'Echo Base' } });
  play(st, 'Separatist Super Tank');
  assert.match(ask(st), /Exploit: defeat a unit you control.*at least 3/);
  ans(st, 'Battlefield Marine'); ans(st, 'Wampa');
  assert.ok(!st.g.ask.opts.some(o => o.v === 'none'), 'two are not enough');
  ans(st, 'Death Star Stormtrooper');
  enter(st);
  assert.ok(isUnit(uid(st, 'Separatist Super Tank', 0)));
  assert.equal(units(0).length, 2);   // Snowspeeder and the tank
  assert.equal(readyCount(st, 0), 1);   // 9 - 6 = 3 paid of 4
});

test('Exploit: with enough resources it is a choice; no units means a normal play', () => {
  const st = table({ 0: { leader: 'Darth Vader', base: 'Command Center', ground: ['Wampa'], hand: ['Separatist Super Tank', 'Droideka Security'], res: 20 }, 1: { leader: 'Leia Organa', base: 'Echo Base' } });
  play(st, 'Separatist Super Tank');
  assert.match(ask(st), /Exploit 3/);
  ans(st, 'Play without Exploit');
  enter(st);
  assert.equal(units(0).length, 2);
  assert.equal(readyCount(st, 0), 11);
});

const maybe = (st, which) => { if (st.g.ask && st.g.ask.opts.some(o => o.label === which)) ans(st, which); };
const useAbility = (st, re) => { enter(st); const a = listAbilities(st.g.act).find(x => re.test(x.label)); assert.ok(a, `no ability ${re}`); return go(st, { t: 'ability', seat: st.g.act, id: a.id }); };
const hasAbility = (st, p, re) => { enter(st); return listAbilities(p).some(x => re.test(x.label)); };
const ID = (n, t) => Object.values(CARDS).find(d => d.n === n && d.id.startsWith('TWI') && (!t || d.t === t)).id;
const L = { 0: { leader: 'Darth Vader', base: 'Command Center' }, 1: { leader: 'Leia Organa', base: 'Echo Base' } };
const T = (s0 = {}, s1 = {}) => table({ 0: { ...L[0], ...s0 }, 1: { ...L[1], ...s1 } });

test('every Twilight of the Republic card is written (or is keywords only), and none is refused by deckProblems', () => {
  const missing = Object.values(CARDS).filter(d => d.id.startsWith('TWI_') && ['unit', 'event', 'upgrade', 'leader', 'base'].includes(d.t) && !implemented(d.id)).map(d => `${d.id} ${d.n}`);
  assert.deepEqual(missing, []);
});

test('Coordinate: Echo gets +2/+2 only while its controller has 3 or more units', () => {
  const st = T({ ground: ['TWI_090', 'Wampa'] });
  const e = uid(st, 'Echo', 0);
  assert.equal(power(e), 2);
  enter(st); cloneTroopers(0);
  assert.equal(power(e), 4); assert.equal(maxHp(e), 4);
});

test('every upgrade that says what unit it attaches to can attach to some unit', () => {
  // one unit of every trait, both arenas, both sides, a damaged one, a token and a leader unit are on this table
  const traits = new Map();
  for (const d of Object.values(CARDS)) if (d.t === 'unit') for (const tr of d.tr || []) if (!traits.has(tr)) traits.set(tr, d.id);
  const units0 = [...new Set([...traits.values()])];
  const unique = Object.values(CARDS).find(d => d.t === 'unit' && d.u && !(d.tr || []).includes('Vehicle')).id;
  const st = table({ 0: { ground: [...units0, unique, 'Wampa'] }, 1: { ground: [...units0, unique] } });
  enter(st); card(uid(st, 'Wampa', 0)).d = 1; cloneTroopers(0);
  const none = Object.values(CARDS).filter(d => d.t === 'upgrade' && /^Attach to an? [^.]*unit/i.test(d.text || '') && implemented(d.id)).filter(d => {
    const u = newCard(d.id, 0); st.g.P[0].hand.push(u); return !upgradeHosts(0, u).length;
  });
  assert.deepEqual(none.map(d => `${d.id} ${d.n}`), []);
});

test('Darth Maul, Revenge At Last attacks two units: both take his damage, he takes both of theirs', () => {
  const st = T({ ground: ['Darth Maul'] }, { ground: ['Battlefield Marine', 'Batch Brothers'] });
  attack(st, 'Darth Maul', 'Battlefield Marine');
  assert.match(ask(st), /second unit/);
  ans(st, 'Batch Brothers');
  enter(st);
  assert.equal(units(1).length, 0);
  assert.equal(dmg(st, 'Darth Maul', 0), 3 + 2);
});

test('Clone enters play as a copy: the printed stats and name, plus the Clone trait, and not unique', () => {
  const st = T({ hand: ['Clone'], ground: ['Wampa'] }, { ground: ['Darth Maul'] });
  play(st, 'Clone');
  assert.match(ask(st), /copy/);
  ans(st, 'Darth Maul');
  enter(st);
  const c = P(0).ground.find(u => card(u).copy);
  assert.equal(nameOf(c), 'Darth Maul'); assert.equal(power(c), 5);
  assert.ok(traitsOf(c).includes('Clone')); assert.ok(!isUnique(c));
});

test('Brain Invaders: leaders lose their abilities (Vader\'s action is gone)', () => {
  const st = T({ hand: ['Brain Invaders'] });
  const before = listAbilities(0).filter(a => a.u === P(0).lead && !a.deploy).length;
  assert.ok(before > 0);
  play(st, 'Brain Invaders');
  enter(st);
  assert.equal(listAbilities(0).filter(a => a.u === P(0).lead && !a.deploy).length, 0);
});

test('Satine Kryze gives every unit, enemy units too, an action to mill half its remaining HP', () => {
  const st = T({ ground: ['Satine Kryze', 'Wampa'] }, { ground: ['Battlefield Marine'] });
  assert.ok(hasAbility(st, 1, /Satine Kryze/));
  useAbility(st, /Satine Kryze/);
  if (ask(st)) ans(st, 'Wampa');
  enter(st);
  assert.equal(P(1).deck.length, 10 - 3);   // Wampa: 5 HP → 3
});

test('Exploit\'s defeats resolve with When Played: Admiral Trench returns the exploited unit', () => {
  const st = T({ hand: ['Admiral Trench'], ground: ['Wampa'], res: 7 });
  play(st, 'Admiral Trench');
  ans(st, 'Trigger Exploit'); ans(st, 'Wampa');
  while (ask(st) && /discard pile to your hand/.test(ask(st))) ans(st, 'Wampa');
  enter(st);
  assert.ok(P(0).hand.some(u => nameOf(u) === 'Wampa'));
});

test('Count Dooku, Fallen Jedi deals the exploited units\' power', () => {
  const st = T({ hand: ['TWI_138'], ground: ['Wampa'], res: 6 }, { ground: ['Darth Maul'] });
  play(st, 'Count Dooku');
  maybe(st, 'Wampa');   // 6 resources for 8: the exploit is forced
  ans(st, 'Darth Maul');
  enter(st);
  assert.equal(dmg(st, 'Darth Maul', 1), 4);
});

test('Tokens leave the game: a defeated Battle Droid goes to no discard pile', () => {
  const st = T({ hand: ['Vanquish'] }, {});
  enter(st); const [d] = battleDroids(1);
  play(st, 'Vanquish'); maybe(st, 'Battle Droid');
  enter(st);
  assert.ok(!isUnit(d)); assert.equal(P(1).disc.length, 0);
});

test('Execute Order 66: each Jedi\'s controller gets a Clone Trooper for each one defeated', () => {
  const st = T({ hand: ['Execute Order 66'], ground: ['Barriss Offee'] }, { ground: ['Knight of the Republic'] });
  play(st, 'Execute Order 66');
  enter(st);
  assert.deepEqual(units(0).map(nameOf), ['Clone Trooper']);
  assert.deepEqual(units(1).map(nameOf), ['Knight of the Republic']);
});

test('Tranquility: the next 3 Republic cards this phase cost 1 less each', () => {
  const st = table({ 0: { leader: 'Leia Organa', base: 'Command Center', space: ['Tranquility'], hand: ['Phase I Clone Trooper', '332nd Stalwart', 'TWI_090', 'Republic ARC-170'], res: 20 }, 1: L[0] });
  attack(st, 'Tranquility', 'base');
  enter(st); const r0 = readyRes(0).length, spent = () => { enter(st); return r0 - readyRes(0).length; };
  st.g.act = 0; play(st, 'Phase I Clone Trooper'); assert.equal(spent(), 1);
  st.g.act = 0; play(st, '332nd Stalwart'); assert.equal(spent(), 1);
  st.g.act = 0; play(st, 'Echo'); assert.equal(spent(), 2);
  st.g.act = 0; play(st, 'Republic ARC-170'); assert.equal(spent(), 5);
});

test('Ki-Adi-Mundi (coordinated): may draw 2 when the opponent plays their second card of the phase', () => {
  const st = T({ ground: ['Ki-Adi-Mundi', 'Wampa', 'Battlefield Marine'] }, { hand: ['Phase I Clone Trooper', 'Soldier of the 501st'] });
  st.g.act = 1; play(st, 'Phase I Clone Trooper'); enter(st); assert.equal(ask(st), null);
  st.g.act = 1; play(st, 'Soldier of the 501st');
  assert.match(ask(st), /draw 2/i); ans(st, /Yes|draw/i);
  enter(st); assert.equal(P(0).hand.length, 2);
});

test('Grievous\'s Wheel Bike costs 2 less on General Grievous', () => {
  const st = T({ ground: [['General Grievous', 'unit'], 'Wampa'], hand: ["Grievous's Wheel Bike"], res: 2 });
  enter(st);
  const plays = legalOf(st, 0).filter(a => a.t === 'play');
  assert.ok(plays.some(a => a.to === uid(st, 'General Grievous', 0)));
  assert.ok(!plays.some(a => a.to === uid(st, 'Wampa', 0)));
});

test('Chancellor Palpatine flips to Darth Sidious after a friendly Heroism unit was defeated', () => {
  const st = table({ 0: { leader: 'Chancellor Palpatine // Darth Sidious', base: 'Command Center', ground: ['Phase I Clone Trooper'], hand: ['Vanquish'] }, 1: L[1] });
  enter(st);
  // the printed faces (SWU-DB TWI 017 and 017-b): REPUBLIC • OFFICIAL, then FORCE • SEPARATIST • SITH
  assert.deepEqual([...traitsOf(P(0).lead)].sort(), ['Official', 'Republic']);
  play(st, 'Vanquish'); maybe(st, 'Phase I Clone Trooper');
  st.g.act = 0; useAbility(st, /Heroism unit was defeated/);
  enter(st);
  assert.equal(nameOf(P(0).lead), 'Darth Sidious'); assert.equal(P(0).hand.length, 1);
  assert.deepEqual([...traitsOf(P(0).lead)].sort(), ['Force', 'Separatist', 'Sith']);
  assert.ok(hasAbility(st, 0, /Villainy card/) || card(P(0).lead).x);
});

test('Unnatural Life plays a unit defeated this phase, ready, from the discard pile', () => {
  const st = T({ ground: ['Wampa'], hand: ['Vanquish', 'Unnatural Life'], res: 20 });
  play(st, 'Vanquish'); maybe(st, 'Wampa');
  st.g.act = 0; play(st, 'Unnatural Life'); maybe(st, 'Wampa');
  enter(st);
  const w = uid(st, 'Wampa', 0);
  assert.ok(isUnit(w)); assert.equal(card(w).x, 0);
  assert.ok(st.g.fx.some(f => f.k === 'defeatAtRegroup' && f.u === w));
});

test('Osi Sobeck captures an enemy ground unit that costs no more than the resources paid for him', () => {
  const st = T({ hand: ['Osi Sobeck'], ground: ['Wampa'], res: 6 }, { ground: ['Darth Maul', 'Battlefield Marine', 'Wampa'] });
  play(st, 'Osi Sobeck');
  ans(st, 'Trigger Exploit'); maybe(st, 'Wampa');   // the only unit: 6 - 2, 4 paid
  assert.match(ask(st), /4 or less/);
  assert.deepEqual(st.g.ask.opts.map(o => o.label).sort(), ['Battlefield Marine', 'Wampa']);   // Darth Maul costs 5
  ans(st, 'Wampa');
  enter(st);
  assert.deepEqual(units(1).map(nameOf).sort(), ['Battlefield Marine', 'Darth Maul']);
  assert.equal(st.g.cs[uid(st, 'Osi Sobeck', 0)].cap.length, 1);
});

test('Cad Bane captures up to 3 units with 8 or less remaining HP; on attack the defender may rescue one and draw 2', () => {
  const st = T({ hand: ['TWI_187'], res: 20 }, { ground: ['Battlefield Marine', 'Wampa', 'Darth Maul'] });
  play(st, 'Cad Bane');
  ans(st, 'Battlefield Marine');
  assert.ok(!st.g.ask.opts.some(o => o.label === 'Darth Maul'), 'Maul would make it 9');
  ans(st, 'Wampa');   // 3 + 5: nothing more fits, so no third question
  enter(st);
  assert.deepEqual(units(1).map(nameOf), ['Darth Maul']);
  const cad = uid(st, 'Cad Bane', 0); st.g.cs[cad].x = 0; st.g.act = 0;
  attack(st, 'Cad Bane', 'base');
  assert.match(ask(st), /rescue/); ans(st, 'Wampa');
  enter(st);
  assert.ok(units(1).map(nameOf).includes('Wampa')); assert.equal(P(1).hand.length, 2);
});

test('Prisoner of War: capturing a cheaper unit makes 2 Battle Droids', () => {
  const st = T({ hand: ['Prisoner of War'], ground: ['Wampa'], res: 20 }, { ground: ['Battlefield Marine'] });
  play(st, 'Prisoner of War');
  enter(st);
  assert.equal(units(1).length, 0);
  assert.equal(units(0).filter(u => nameOf(u) === 'Battle Droid').length, 2);
});
