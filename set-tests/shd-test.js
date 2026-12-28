/**
 * shd-test.js — Shadows of the Galaxy: the mechanics it brings to the engine (Bounty, Smuggle, Capture and rescue,
 * plays from the discard pile, units that can't be hurt by enemy abilities) and its cards. Run alone: node set-tests.mjs shd
 *
 * The engine cases use made-up test cards (TST_…) so that they do not depend on any one card of the set.
 */
import assert from 'node:assert/strict';
import { test, table, go, uid, play, attack, ans, ask, dmg } from '../test-kit.js';
import { CARDS, REG } from '../core.js';
import { addFx, card, P, capture, capturedBy, bountiesOf, readyRes, isUnit, damage, defeat, asActor, enter, power, maxHp, hasKw, hasTrait, units, baseDmg, kwOf, idOf, zoneOf, ctrlOf } from '../test-st.js';
import { legalOf } from '../rules.js';
import { playCost, listAbilities } from '../test-st.js';
import { implemented, deckProblems } from '../data.js';

// ---------------------------------------------------------------------------------------------
// Test cards
// ---------------------------------------------------------------------------------------------
const fake = (id, d, abil) => { CARDS[id] = { id, asp: [], text: '', rar: 'Common', ...d }; if (abil) REG.abil[id] = abil; };
fake('TST_001', { n: 'Bounty Tester', t: 'unit', ar: ['ground'], cost: 2, p: 2, hp: 2, text: 'Bounty - Draw a card.' }, { bounty: { label: 'Draw a card', run: (_, c) => { P(c.p).hand.push(P(c.p).deck.pop()); } } });
fake('TST_002', { n: 'Smuggle Tester', t: 'unit', ar: ['ground'], cost: 2, p: 2, hp: 2, asp: ['Command'], text: 'Smuggle [C=3 Command] (If this card is a resource, you may play it for its smuggle cost.)' }, { played: (_, c) => { card(c.me).seenSmug = !!c.ev.o.smug; } });
fake('TST_003', { n: 'Captor Tester', t: 'unit', ar: ['ground'], cost: 3, p: 3, hp: 4, text: 'When Played: This unit captures an enemy non-leader ground unit.' }, {});
fake('TST_004', { n: 'Costly Smuggler', t: 'unit', ar: ['space'], cost: 5, p: 4, hp: 4, asp: ['Villainy'], text: 'Smuggle [C=5 Vigilance Villainy, deal 4 damage to a friendly unit]' }, {});
fake('TST_005', { n: 'Phantom Tester', t: 'unit', ar: ['ground'], cost: 2, p: 1, hp: 3, text: 'This unit can\'t be captured, damaged, or defeated by enemy card abilities.' }, { enemyProof: true });
fake('TST_006', { n: 'Second Look', t: 'event', cost: 1, text: 'Test: play it again from the discard pile this phase.' }, { fromDisc: () => ({}), event: () => {} });

// ---------------------------------------------------------------------------------------------
// Bounty
// ---------------------------------------------------------------------------------------------
test('Bounty: the opponent of the defeated unit\'s controller may collect it', () => {
  const st = table({ 0: { ground: ['Battlefield Marine'] }, 1: { ground: ['Bounty Tester'] } });
  assert.equal(bountiesOf(uid(st, 'Bounty Tester')).length, 1);
  const before = st.g.P[0].hand.length;
  attack(st, 'Battlefield Marine', 'Bounty Tester');
  assert.match(ask(st), /Collect the Bounty on Bounty Tester/);
  ans(st, 'Collect it');
  assert.equal(st.g.P[0].hand.length, before + 1);
  assert.ok(st.log.some(l => /collects the Bounty on Bounty Tester/.test(l)));
});
test('Bounty: declining it collects nothing; a unit that lost its abilities has no Bounty', () => {
  const st = table({ 0: { ground: ['Battlefield Marine'] }, 1: { ground: ['Bounty Tester'] } });
  const before = st.g.P[0].hand.length;
  attack(st, 'Battlefield Marine', 'Bounty Tester');
  ans(st, 'No');
  assert.equal(st.g.P[0].hand.length, before);
  const st2 = table({ 1: { ground: ['Bounty Tester'] } });
  addFx({ k: 'noAbil', u: uid(st2, 'Bounty Tester'), until: 'phase' });
  assert.equal(bountiesOf(uid(st2, 'Bounty Tester')).length, 0);
});

// ---------------------------------------------------------------------------------------------
// Capture and rescue
// ---------------------------------------------------------------------------------------------
test('Capture: the captured unit leaves play with its upgrades and tokens gone; its Bounty is collected', () => {
  const st = table({ 0: { ground: ['Captor Tester'] }, 1: { ground: ['Bounty Tester'] } });
  const cap = uid(st, 'Captor Tester'), t = uid(st, 'Bounty Tester');
  card(t).d = 1; card(t).sh = 1;
  const before = st.g.P[0].hand.length;
  st.g.pend = { a: {}, ans: ['y'] };
  capture(cap, t);
  assert.ok(!isUnit(t)); assert.equal(zoneOf(t), 'cap'); assert.deepEqual(capturedBy(cap), [t]);
  assert.equal(card(t).d, 0); assert.equal(card(t).sh, 0);
  assert.equal(st.g.P[0].hand.length, before + 1, 'the captor\'s controller collected the Bounty');
});
test('Rescue: when the guard leaves play, the captured card enters play exhausted under its owner\'s control', () => {
  const st = table({ 0: { ground: ['Captor Tester'] }, 1: { ground: ['Battlefield Marine', 'Death Star Stormtrooper'] } });
  const cap = uid(st, 'Captor Tester'), t = uid(st, 'Battlefield Marine', 1);
  capture(cap, t);
  assert.ok(!st.g.P[1].ground.includes(t));
  defeat(cap);
  assert.ok(st.g.P[1].ground.includes(t)); assert.equal(ctrlOf(t), 1); assert.equal(card(t).x, 1);
  assert.deepEqual(capturedBy(cap), []);
});
test('Capture: a leader unit cannot be captured', () => {
  const st = table({ 0: { ground: ['Captor Tester'] }, 1: {} });
  const l = st.g.P[1].lead;
  st.g.P[1].lead = undefined; card(l).dep = 1; card(l).z = 'ground'; st.g.P[1].ground.push(l);
  assert.equal(capture(uid(st, 'Captor Tester'), l), false);
  assert.ok(isUnit(l));
});

// ---------------------------------------------------------------------------------------------
// Smuggle
// ---------------------------------------------------------------------------------------------
test('Smuggle: play a resource for its smuggle cost; the top card of the deck replaces it, exhausted', () => {
  const st = table({ 0: { res: 5, resCards: ['Smuggle Tester'], deck: ['Battlefield Marine', 'Underworld Thug'] } });
  const u = uid(st, 'Smuggle Tester', 0);
  const a = legalOf(st, 0).find(x => x.t === 'play' && x.card === u);
  assert.ok(a && a.smug === 1, 'smuggling is a legal play');
  assert.equal(playCost(0, u, { smug: 1 }), 3 + 2, 'C=3, and +2 for the Command icon Luke and his base do not cover');
  assert.ok(!legalOf(st, 0).some(x => x.t === 'play' && x.card === u && !x.smug), 'a resource is not played for its printed cost');
  go(st, a);
  assert.ok(isUnit(u)); assert.equal(card(u).seenSmug, true, 'When Played knows it was smuggled');
  assert.equal(st.g.P[0].res.length, 6, 'still 6 resources');
  assert.equal(readyRes(0).length, 1, '6 ready, 5 paid (the smuggled card first)');
  const top = st.g.P[0].res.find(x => idOf(x) !== 'SOR_247');
  assert.ok(top !== undefined && card(top).x === 1, 'the new resource is exhausted');
});
test('Smuggle: the cost includes the aspect penalty of its own icons and any extra cost', () => {
  const st = table({ 0: { res: 8, resCards: ['Costly Smuggler'], ground: ['Battlefield Marine'] } });
  const u = uid(st, 'Costly Smuggler', 0);
  const a = legalOf(st, 0).find(x => x.t === 'play' && x.card === u);
  assert.ok(a);
  go(st, a);
  // 5 + 2 (Villainy, not on Luke or his base) = 7 of 9 ready resources; the Vigilance icon is covered
  assert.equal(readyRes(0).length, 2);
  assert.ok(isUnit(uid(st, 'Costly Smuggler')));
  assert.ok(!isUnit(uid(st, 'Battlefield Marine')) || dmg(st, 'Battlefield Marine') === 4, 'the extra cost dealt 4 damage to a friendly unit');
  const st2 = table({ 0: { res: 8, resCards: ['Costly Smuggler'] } });
  assert.ok(!legalOf(st2, 0).some(x => x.t === 'play' && x.card === uid(st2, 'Costly Smuggler', 0)), 'no friendly unit: the extra cost cannot be paid');
});

// ---------------------------------------------------------------------------------------------
// Plays from the discard pile; enemy-ability protection
// ---------------------------------------------------------------------------------------------
test('A card may be played from the discard pile when it says so', () => {
  const st = table({ 0: { disc: ['Second Look'] } });
  const u = uid(st, 'Second Look', 0);
  const a = legalOf(st, 0).find(x => x.t === 'play' && x.card === u);
  assert.ok(a && a.alt === undefined);
  go(st, a);
  assert.ok(st.log.some(l => /plays Second Look/.test(l)));
});
test('A unit protected from enemy card abilities: not damaged, defeated or captured by them; combat still hurts it', () => {
  const st = table({ 0: { ground: ['Captor Tester'] }, 1: { ground: ['Phantom Tester'] } });
  const t = uid(st, 'Phantom Tester');
  asActor(0, () => { damage(t, 2); defeat(t); capture(uid(st, 'Captor Tester'), t); });
  assert.ok(isUnit(t)); assert.equal(card(t).d, 0);
  asActor(1, () => damage(t, 1));
  assert.equal(card(t).d, 1, 'its own controller\'s abilities can');
  attack(st, 'Captor Tester', 'Phantom Tester');
  assert.ok(!isUnit(t), 'combat damage defeats it');
});


// ---------------------------------------------------------------------------------------------
// The cards
// ---------------------------------------------------------------------------------------------
const L0 = { leader: 'Leia Organa', base: 'Echo Base' }, L1 = { leader: 'Darth Vader', base: 'Command Center' };
const T = (a = {}, b = {}) => table({ 0: { ...L0, ...a }, 1: { ...L1, ...b } });
/** Deploy p's leader as a unit (ready). */
const deploy = (st, p) => { enter(st); const l = st.g.P[p].lead; st.g.P[p].lead = undefined; Object.assign(card(l), { dep: 1, z: 'ground', x: 0 }); st.g.P[p].ground.push(l); return l; };
/** Use an action ability of p's whose label matches. */
const useAb = (st, re, p = st.g.act) => { enter(st); const a = listAbilities(p).find(x => re.test(x.label)); assert.ok(a, `no ability ${re}: ${listAbilities(p).map(x => x.label).join(' / ')}`); return go(st, { t: 'ability', seat: p, id: a.id }); };
const toRegroup = st => { go(st, { t: 'pass', seat: st.g.act }); go(st, { t: 'pass', seat: st.g.act }); return st; };
const hand = (st, p) => st.g.P[p].hand.length;
const answerAll = (st, re, max = 20) => { for (let k = 0; k < max && st.g.ask && re.test(st.g.ask.prompt); k++) ans(st, st.g.ask.opts[0].v); };

test('every Shadows of the Galaxy card is written and a deck of them is accepted', () => {
  const ids = Object.values(CARDS).filter(d => d.id.startsWith('SHD_') && ['unit', 'event', 'upgrade', 'leader', 'base'].includes(d.t));
  assert.equal(ids.length, 262);
  assert.deepEqual(ids.filter(d => !implemented(d.id)).map(d => d.n), []);
  const deck = {}; ids.filter(d => !['leader', 'base'].includes(d.t)).slice(0, 50).forEach(d => { deck[d.id] = 1; });
  assert.deepEqual(deckProblems({ leader: 'SHD_010', base: 'SHD_019', deck }), []);
});

// Leaders
test('Bossk (unit): when you collect a Bounty you may collect it again, once each round', () => {
  const st2 = T({ leader: 'SHD_010', ground: ['Battlefield Marine'] }, { ground: ['Hylobon Enforcer'] });
  deploy(st2, 0);
  card(uid(st2, 'Hylobon Enforcer')).d = 3;
  const h = hand(st2, 0);
  attack(st2, 'Battlefield Marine', 'Hylobon Enforcer');
  ans(st2, 'Collect it');
  ans(st2, 'Yes');   // Bossk: collect it again
  assert.equal(hand(st2, 0), h + 2);
});
test('Jabba the Hutt (leader): a unit gains a Bounty for this phase; its collector\'s next unit costs 1 less', () => {
  const st = T({ leader: 'SHD_006', ground: ['Battlefield Marine'], hand: ['Wampa'] }, { ground: ['Death Star Stormtrooper'] });
  useAb(st, /Bounty/);
  ans(st, 'Death Star Stormtrooper');
  assert.equal(bountiesOf(uid(st, 'Death Star Stormtrooper')).length, 1);
  st.g.act = 0; attack(st, 'Battlefield Marine', 'Death Star Stormtrooper');
  ans(st, 'Collect it');
  enter(st);
  assert.equal(playCost(0, uid(st, 'Wampa'), {}), 4 - 1 + 2, 'Wampa costs 4, +2 Aggression penalty, -1');
});
test('Synara San: her Bounty is there only while she is exhausted', () => {
  const st = T({}, { ground: ['Synara San'] });
  const u = uid(st, 'Synara San'); enter(st);
  assert.equal(bountiesOf(u).length, 0);
  card(u).x = 1;
  assert.equal(bountiesOf(u).length, 1);
});
test('Spare the Target: returns an enemy unit to hand and collects its Bounties', () => {
  const st = T({ hand: ['Spare the Target'] }, { ground: ['Wanted Insurgents', 'Battlefield Marine'] });
  play(st, 'Spare the Target');
  ans(st, 'Wanted Insurgents');
  // its Bounty (2 damage to a unit) is collected at once: the only unit left is Battlefield Marine
  assert.equal(zoneOf(uid(st, 'Wanted Insurgents', 1)), 'hand');
  assert.equal(dmg(st, 'Battlefield Marine', 1), 2);
});
test('Lando Calrissian (leader): smuggle a card for 2 less, then defeat a resource you own', () => {
  const st = T({ leader: 'SHD_017', res: 6, resCards: ['Collections Starhopper'] });
  useAb(st, /Smuggle/);
  enter(st);
  assert.ok(isUnit(uid(st, 'Collections Starhopper', 0)));
  if (st.g.ask) ans(st, st.g.ask.opts[0].v);   // the resource to defeat
  enter(st);
  assert.equal(st.g.P[0].res.length, 6, '7 resources, the smuggled one replaced, then one defeated');
});
test('Tech: each friendly resource gains Smuggle for its cost plus 2', () => {
  const st = T({ ground: ['Tech'], res: 8, resCards: ['Battlefield Marine'] });
  const u = uid(st, 'Battlefield Marine', 0);
  const a = legalOf(st, 0).find(x => x.t === 'play' && x.card === u);
  assert.ok(a && a.smug === 1);
  enter(st); assert.equal(playCost(0, u, { smug: 1 }), 2 + 2);
});
test('Hondo Ohnaka (leader): playing a card with Smuggle lets you exhaust him to give an Experience token', () => {
  const st = T({ leader: 'SHD_005', res: 5, resCards: ['Collections Starhopper'], ground: ['Battlefield Marine'] });
  const u = uid(st, 'Collections Starhopper', 0);
  go(st, legalOf(st, 0).find(x => x.t === 'play' && x.card === u));
  assert.match(ask(st), /Hondo/); ans(st, 'Yes');
  ans(st, 'Battlefield Marine');
  assert.equal(card(uid(st, 'Battlefield Marine')).ex, 1);
  assert.equal(card(st.g.P[0].lead).x, 1);
});
test('Privateer Crew and Cassian Andor: "When played using Smuggle" only then', () => {
  const st = T({ hand: ['Privateer Crew'], res: 8, resCards: ['Privateer Crew'] });
  play(st, 'Privateer Crew'); enter(st);
  const inHand = st.g.P[0].ground[0]; assert.equal(card(inHand).ex, 0);
  st.g.act = 0;
  const r = st.g.P[0].res.find(x => idOf(x) === 'SHD_113');
  go(st, legalOf(st, 0).find(x => x.t === 'play' && x.card === r));
  assert.equal(card(r).ex, 3);
  const st2 = T({ res: 8, resCards: ['SHD_148'] });
  const c = uid(st2, 'Cassian Andor', 0);
  go(st2, legalOf(st2, 0).find(x => x.t === 'play' && x.card === c));
  assert.equal(card(c).x, 0, 'Cassian readies');
});
test('DJ: smuggled, he takes an enemy resource until he leaves play', () => {
  const st = T({ res: 12, resCards: ['DJ'] }, { res: 4 });
  const dj = uid(st, 'DJ', 0);
  go(st, legalOf(st, 0).find(x => x.t === 'play' && x.card === dj));
  assert.equal(st.g.P[1].res.length, 3); assert.equal(st.g.P[0].res.length, 14);
  enter(st); defeat(dj);
  assert.equal(st.g.P[1].res.length, 4);
});
test('Scanning Officer: revealed enemy resources with Smuggle are defeated and replaced', () => {
  const st = T({ hand: ['Scanning Officer'] }, { res: 0, resCards: ['Collections Starhopper', 'Battlefield Marine'] });
  play(st, 'Scanning Officer');
  assert.equal(zoneOf(uid(st, 'Collections Starhopper', 1)), 'disc');
  assert.equal(st.g.P[1].res.length, 2);
  assert.ok(st.g.P[1].res.includes(uid(st, 'Battlefield Marine', 1)));
});

// Capture
test('Discerning Veteran captures an enemy ground unit; it is rescued when the Veteran is defeated', () => {
  const st = T({ hand: ['Discerning Veteran'] }, { ground: ['Battlefield Marine'], space: ['TIE/ln Fighter'] });
  const m = uid(st, 'Battlefield Marine', 1);
  play(st, 'Discerning Veteran');
  assert.equal(zoneOf(m), 'cap');
  enter(st); defeat(uid(st, 'Discerning Veteran', 0));
  assert.ok(isUnit(m)); assert.equal(ctrlOf(m), 1);
});
test('IG-11: if he would be captured he is defeated instead and deals 3 damage to each enemy ground unit', () => {
  const st = T({ hand: ['Discerning Veteran'], ground: ['Wampa'] }, { ground: ['IG-11'] });
  const ig = uid(st, 'IG-11', 1);
  play(st, 'Discerning Veteran');
  assert.equal(zoneOf(ig), 'disc');
  assert.equal(dmg(st, 'Discerning Veteran', 0), 3); assert.equal(dmg(st, 'Wampa', 0), 3);
});
test('Lurking TIE Phantom: an enemy event cannot defeat it', () => {
  const st = T({ hand: ['Rival\'s Fall'] }, { space: ['Lurking TIE Phantom'] });
  play(st, 'Rival\'s Fall');
  assert.ok(isUnit(uid(st, 'Lurking TIE Phantom', 1)));
});
test('Finalizer: each chosen friendly unit captures an enemy non-leader unit in its arena', () => {
  const st = T({ hand: ['Finalizer'], ground: ['Wampa'], res: 20 }, { ground: ['Battlefield Marine'], space: ['TIE/ln Fighter'] });
  const m = uid(st, 'Battlefield Marine', 1), f = uid(st, 'TIE/ln Fighter', 1);
  play(st, 'Finalizer');
  ans(st, 'Wampa'); ans(st, 'Finalizer');
  assert.equal(zoneOf(m), 'cap'); assert.equal(zoneOf(f), 'cap');
});
test('Rule with Respect: a friendly unit captures each enemy unit that attacked your base this phase', () => {
  const st = T({ hand: ['Rule with Respect'], ground: ['Wampa'] }, { ground: ['Battlefield Marine', 'Death Star Stormtrooper'] });
  const m = uid(st, 'Battlefield Marine', 1);
  st.g.act = 1; attack(st, 'Battlefield Marine', 'base');
  st.g.act = 0; play(st, 'Rule with Respect');
  assert.equal(zoneOf(m), 'cap');
  assert.ok(isUnit(uid(st, 'Death Star Stormtrooper', 1)));
});
test('Dryden Vos: you may play a card your unit guards, for free, under your control', () => {
  const st = T({ hand: ['Dryden Vos'], ground: ['Discerning Veteran'], res: 20 }, { ground: ['Battlefield Marine'] });
  const m = uid(st, 'Battlefield Marine', 1); enter(st); capture(uid(st, 'Discerning Veteran', 0), m);
  play(st, 'Dryden Vos'); ans(st, 'Battlefield Marine');
  assert.ok(isUnit(m)); assert.equal(ctrlOf(m), 0);
});
test('L3-37: rescue a captured card, or else she gets a Shield token', () => {
  const st = T({ hand: ['L3-37'] }, { ground: ['Discerning Veteran'] });
  play(st, 'L3-37');   // nothing captured: no question, a Shield token
  assert.equal(card(uid(st, 'L3-37', 0)).sh, 1);
  const st2 = T({ hand: ['L3-37'], ground: ['Battlefield Marine'] }, { ground: ['Discerning Veteran'] });
  enter(st2); capture(uid(st2, 'Discerning Veteran', 1), uid(st2, 'Battlefield Marine', 0));
  play(st2, 'L3-37'); ans(st2, 'Battlefield Marine');
  assert.ok(isUnit(uid(st2, 'Battlefield Marine', 0)));
  assert.equal(card(uid(st2, 'L3-37', 0)).sh, 0);
});
test('Detention Block Rescue: 6 damage to a unit that guards a captured card', () => {
  const st = T({ hand: ['Detention Block Rescue'], ground: ['Battlefield Marine'] }, { ground: ['Pirate Battle Tank'] });
  enter(st); capture(uid(st, 'Pirate Battle Tank', 1), uid(st, 'Battlefield Marine', 0));
  play(st, 'Detention Block Rescue');
  assert.equal(zoneOf(uid(st, 'Pirate Battle Tank', 1)), 'disc', '6 damage defeats the 4/6 tank');
  assert.ok(isUnit(uid(st, 'Battlefield Marine', 0)), 'and its captive is rescued');
});

// Leaders' constant abilities
test('Gar Saxon (unit): friendly upgraded units get +1/+0 and may return an upgrade when defeated', () => {
  const st = T({ leader: 'SHD_001', ground: ['Battlefield Marine', 'Wampa'], hand: ['Foundling'] }, { ground: ['Wampa'] });
  deploy(st, 0);
  const m = uid(st, 'Battlefield Marine', 0);
  play(st, 'Foundling', { to: m });
  enter(st);
  assert.equal(power(m), 3 + 1 + 1); assert.equal(power(uid(st, 'Wampa', 0)), 4);
  st.g.act = 0; attack(st, 'Battlefield Marine', 'Wampa');
  ans(st, 'Foundling');
  assert.equal(zoneOf(uid(st, 'Foundling', 0)), 'hand');
});
test('Qi\'ra (deployed): heal every unit, then deal half its HP to each, rounded down', () => {
  const st = T({ leader: 'SHD_002' }, { ground: ['Wampa'] });
  card(uid(st, 'Wampa', 1)).d = 3;
  enter(st); st.g.cs[st.g.P[0].lead].x = 0;
  useAb(st, /Deploy/);
  assert.equal(dmg(st, 'Wampa', 1), 2);
  assert.equal(card(units(0)[0]).d, 4, 'Qi\'ra herself: 8 HP');
});
test('Boba Fett, Daimyo (unit): other friendly units with a keyword get +1/+0', () => {
  const st = T({ leader: 'SHD_008', ground: ['Pyke Sentinel', 'Battlefield Marine'] });
  deploy(st, 0); enter(st);
  assert.equal(power(uid(st, 'Pyke Sentinel', 0)), 3);
  assert.equal(power(uid(st, 'Battlefield Marine', 0)), 3);
});
test('Kylo Ren (unit): -1/-0 for each card in your hand', () => {
  const st = T({ leader: 'SHD_011', hand: ['Wampa', 'Wampa'] });
  const k = deploy(st, 0); enter(st);
  assert.equal(power(k), 5 - 2);
});
test('Doctor Aphra (leader): discards the top card of her deck as the regroup phase starts', () => {
  const st = T({ leader: 'SHD_015' });
  toRegroup(st);
  assert.equal(st.g.P[0].disc.length, 1);
});
test('Moff Gideon (unit): a friendly unit that costs 3 or less gets +1/+0 and Overwhelm attacking a unit', () => {
  const st = T({ leader: 'SHD_007', ground: ['Battlefield Marine'] }, { ground: ['Death Star Stormtrooper'] });
  deploy(st, 0);
  const h = baseDmg(1);
  attack(st, 'Battlefield Marine', 'Death Star Stormtrooper');
  enter(st); assert.equal(baseDmg(1), h + 3, '4 power on a 1 HP unit: 3 through');
});

// Units
test('Maul: the damage dealt to him in his attack goes to another friendly Underworld unit', () => {
  const st = T({ ground: ['SHD_090', 'Pyke Sentinel'] }, { ground: ['Wampa'] });
  attack(st, 'Maul', 'Wampa');
  ans(st, 'Pyke Sentinel');
  assert.equal(dmg(st, 'Maul', 0), 0);
  assert.equal(zoneOf(uid(st, 'Pyke Sentinel', 0)), 'disc');
});
test('Jango Fett: +3/+0 attacking a unit with a Bounty; draws when he attacks and defeats a unit', () => {
  const st = T({ ground: ['SHD_138'] }, { ground: ['Hylobon Enforcer'] });
  const t = uid(st, 'Hylobon Enforcer', 1), h = hand(st, 0), b = baseDmg(1);
  attack(st, 'Jango Fett', 'Hylobon Enforcer');
  if (st.g.ask) ans(st, /Bounty|Collect/);
  assert.equal(zoneOf(t), 'disc');
  assert.equal(hand(st, 0), h + 2, 'the Bounty and Jango each draw a card');
  enter(st); assert.equal(baseDmg(1), b + 2, '6 power (Overwhelm) on 4 HP');
});
test('Arquitens Assault Cruiser: a non-leader unit it attacks and defeats becomes your resource', () => {
  const st = T({ space: ['Arquitens Assault Cruiser'] }, { space: ['TIE/ln Fighter'] });
  const f = uid(st, 'TIE/ln Fighter', 1);
  attack(st, 'Arquitens Assault Cruiser', 'TIE/ln Fighter');
  assert.ok(st.g.P[0].res.includes(f));
});
test('Ruthlessness: the attached unit attacks and defeats a unit: 2 damage to the defending player\'s base', () => {
  const st = T({ ground: ['Wampa'], hand: ['Ruthlessness'] }, { ground: ['Battlefield Marine'] });
  play(st, 'Ruthlessness', { to: uid(st, 'Wampa', 0) }); st.g.act = 0;
  const h = baseDmg(1);
  attack(st, 'Wampa', 'Battlefield Marine');
  enter(st); assert.equal(baseDmg(1), h + 3 + 2, '6 power and Overwhelm on 3 HP, and 2 more');
});
test('Heroic Resolve: pay 2 and defeat it to attack with +4/+0 and Overwhelm', () => {
  const st = T({ ground: ['Battlefield Marine'], hand: ['Heroic Resolve'] }, { ground: ['Death Star Stormtrooper'] });
  play(st, 'Heroic Resolve', { to: uid(st, 'Battlefield Marine', 0) }); st.g.act = 0;
  const h = baseDmg(1);
  useAb(st, /Attack with this unit/);
  if (st.g.ask) ans(st, 'Death Star Stormtrooper');
  enter(st); assert.equal(baseDmg(1), h + 7 - 1, 'the upgrade is defeated as the cost: 3+4 power, 1 HP stormtrooper');
  assert.equal(zoneOf(uid(st, 'Heroic Resolve', 0)), 'disc');
});
test('Jetpack: its Shield token is used first and defeated at the start of the regroup phase', () => {
  const st = T({ ground: ['Battlefield Marine'], hand: ['Jetpack'] });
  const m = uid(st, 'Battlefield Marine', 0);
  card(m).sh = 1;
  play(st, 'Jetpack', { to: m });
  assert.equal(card(m).sh, 2);
  toRegroup(st);
  assert.equal(card(m).sh, 1);
});
test('Frozen in Carbonite: the attached unit is exhausted and does not ready', () => {
  const st = T({ hand: ['Frozen in Carbonite'] }, { ground: ['Wampa'] });
  const w = uid(st, 'Wampa', 1);
  play(st, 'Frozen in Carbonite', { to: w });
  assert.equal(card(w).x, 1);
  toRegroup(st); go(st, { t: 'res', seat: st.g.init }); go(st, { t: 'res', seat: 1 - st.g.init });
  assert.equal(card(w).x, 1);
});
test('Imprisoned: the attached unit loses its abilities; Foundling gives the Mandalorian trait', () => {
  const st = T({ hand: ['Imprisoned', 'Foundling'] }, { ground: ['Pyke Sentinel'] });
  play(st, 'Imprisoned', { to: uid(st, 'Pyke Sentinel', 1) }); enter(st);
  assert.ok(!hasKw(uid(st, 'Pyke Sentinel', 1), 'sentinel'));
  st.g.act = 0; play(st, 'Foundling', { to: uid(st, 'Pyke Sentinel', 1) }); enter(st);
  assert.ok(hasTrait(uid(st, 'Pyke Sentinel', 1), 'Mandalorian'));
});
test('Boba Fett\'s Armor prevents 2 damage to Boba Fett only', () => {
  const st = T({ ground: ['Boba Fett', 'Battlefield Marine'], hand: ['Boba Fett\'s Armor', 'Boba Fett\'s Armor'] });
  play(st, 'Boba Fett\'s Armor', { to: uid(st, 'Boba Fett', 0) }); enter(st);
  damage(uid(st, 'Boba Fett', 0), 3);
  assert.equal(dmg(st, 'Boba Fett', 0), 1);
});
test('Second Chance: the defeated unit may be played from its owner\'s discard pile for free this phase', () => {
  const st = T({ ground: ['Wampa'], hand: ['Second Chance'] });
  play(st, 'Second Chance', { to: uid(st, 'Wampa', 0) }); enter(st);
  const w = uid(st, 'Wampa', 0); defeat(w);
  st.g.act = 0;
  const a = legalOf(st, 0).find(x => x.t === 'play' && x.card === w);
  assert.ok(a); const r = readyRes(0).length; go(st, a);
  assert.ok(isUnit(w)); enter(st); assert.equal(readyRes(0).length, r);
});
test('Brutal Traditions and Kylo\'s TIE Silencer: played from the discard pile when their condition holds', () => {
  const st = T({ disc: ['Brutal Traditions'], ground: ['Wampa'] }, { ground: ['Battlefield Marine'] });
  const bt = uid(st, 'Brutal Traditions', 0);
  assert.ok(!legalOf(st, 0).some(x => x.t === 'play' && x.card === bt));
  enter(st); defeat(uid(st, 'Battlefield Marine', 1));
  assert.ok(legalOf(st, 0).some(x => x.t === 'play' && x.card === bt));
  const st2 = T({ hand: ['Kylo\'s TIE Silencer', 'Pillage'], res: 20 });
  const k = uid(st2, 'Kylo\'s TIE Silencer', 0);
  play(st2, 'Pillage'); ans(st2, 'You');
  assert.equal(zoneOf(k), 'disc');
  st2.g.act = 0;
  assert.ok(legalOf(st2, 0).some(x => x.t === 'play' && x.card === k));
});
test('Unrefusable Offer: the collector plays the unit for free, ready; it is defeated as the regroup phase starts', () => {
  const st = T({ ground: ['Wampa'], hand: ['Unrefusable Offer'] }, { ground: ['Battlefield Marine'] });
  const m = uid(st, 'Battlefield Marine', 1);
  play(st, 'Unrefusable Offer', { to: m });
  st.g.act = 1; st.g.cs[uid(st, 'Wampa', 0)].x = 0;
  st.g.act = 0; attack(st, 'Wampa', 'Battlefield Marine');
  if (st.g.ask) ans(st, /Bounty|Collect/);
  assert.ok(isUnit(m)); assert.equal(ctrlOf(m), 0); assert.equal(card(m).x, 0);
  toRegroup(st);
  assert.equal(zoneOf(m), 'disc');
});
test('Stolen Landspeeder: played from hand, the opponent takes it; its Bounty brings it back to its owner', () => {
  const st = T({ hand: ['Stolen Landspeeder'], ground: ['Wampa'] });
  play(st, 'Stolen Landspeeder');
  const s = uid(st, 'Stolen Landspeeder');
  assert.equal(ctrlOf(s), 1);
  st.g.act = 0; attack(st, 'Wampa', 'Stolen Landspeeder');
  ans(st, 'Collect it');
  assert.ok(isUnit(s)); assert.equal(ctrlOf(s), 0); assert.equal(card(s).ex, 1);
});
test('Give In to Your Anger: the opponent\'s next action must be an attack with that unit, on a unit if able', () => {
  const st = T({ hand: ['Give In to Your Anger'], ground: ['Battlefield Marine'] }, { ground: ['Wampa'] });
  play(st, 'Give In to Your Anger');
  const acts = legalOf(st, 1);
  assert.ok(acts.length > 0 && acts.every(a => a.t === 'attack' && a.target === String(uid(st, 'Battlefield Marine', 0))));
});
test('Final Showdown: ready your units; you lose at the start of the regroup phase', () => {
  const st = T({ hand: ['Final Showdown'], ground: ['Wampa'] });
  card(uid(st, 'Wampa', 0)).x = 1;
  play(st, 'Final Showdown');
  assert.equal(card(uid(st, 'Wampa', 0)).x, 0);
  toRegroup(st);
  assert.ok(st.over || st.g.phase === 'over'); assert.equal(st.g.winner, 1);
});
test('Krayt Dragon: when an opponent plays a card, you may deal its cost to their base or a ground unit', () => {
  const st = T({ hand: ['Wampa'] }, { ground: ['Krayt Dragon'] });
  play(st, 'Wampa');
  ans(st, 'Yes'); ans(st, 'Wampa');
  assert.equal(dmg(st, 'Wampa', 0), 4);
});
test('Aspect penalties: Omega (first Clone), Rey with Kylo Ren, The Darksaber on a Mandalorian', () => {
  const st = T({ ground: ['Omega'], hand: ['Clone Deserter', 'SHD_046'] });
  enter(st);
  assert.equal(playCost(0, uid(st, 'Clone Deserter', 0), {}), 1, 'Command/Heroism: no penalty with Omega');
  const st2 = table({ 0: { leader: 'SHD_011', base: 'Command Center', hand: ['SHD_046'] } });
  enter(st2); assert.equal(playCost(0, uid(st2, 'Rey', 0), {}), 5 + 2, 'only the Vigilance penalty left');
  const st3 = T({ ground: ['Mandalorian Warrior', 'Battlefield Marine'], hand: ['The Darksaber'] });
  enter(st3); const ds = uid(st3, 'The Darksaber', 0);
  assert.equal(playCost(0, ds, { to: uid(st3, 'Mandalorian Warrior', 0) }), 4);
  assert.equal(playCost(0, ds, { to: uid(st3, 'Battlefield Marine', 0) }), 4 + 0, 'Leia covers Command');
});
test('Qi\'ra, Playing Her Part: the named card costs 3 more for her opponents', () => {
  const st = T({ hand: ['SHD_202'] }, { hand: ['Wampa'] });
  play(st, 'Qi\'ra');
  ans(st, 'Wampa');
  enter(st); assert.equal(playCost(1, uid(st, 'Wampa', 1), {}), 4 + 3);
});
test('Mercenary Gunship: any player may pay 4 to take control of it', () => {
  const st = T({}, { space: ['Mercenary Gunship'] });
  useAb(st, /Take control/);
  assert.equal(ctrlOf(uid(st, 'Mercenary Gunship')), 0);
});
test('Zorii Bliss: draw on attack, discard a card at the start of the regroup phase', () => {
  const st = T({ ground: ['Zorii Bliss'] });
  const h = hand(st, 0);
  attack(st, 'Zorii Bliss', 'base');
  assert.equal(hand(st, 0), h + 1);
  toRegroup(st);
  if (st.g.ask && /Zorii/.test(st.g.ask.prompt)) ans(st, st.g.ask.opts[0].v);
  assert.equal(st.g.P[0].disc.length, 1);
});
test('Enfys Nest: a defender attacked using Ambush gets -3/-0', () => {
  const st = T({ ground: ['SHD_219'], hand: ['Cloud-Rider'] }, { ground: ['Battlefield Marine'] });
  const c = uid(st, 'Cloud-Rider', 0);
  play(st, 'Cloud-Rider'); ans(st, /Yes|Ambush/);
  if (st.g.ask) ans(st, 'Battlefield Marine');
  assert.ok(isUnit(c), 'Battlefield Marine has 0 power against the 3/1 Cloud-Rider');
  assert.equal(card(uid(st, 'Cloud-Rider', 0)).d, 0);
});
test('Han Solo (leader): play a unit for 1 less, then deal 2 damage to it', () => {
  const st = T({ leader: 'SHD_013', hand: ['Wampa'] });
  const r = readyRes(0).length;
  useAb(st, /Play a unit/);
  if (st.g.ask) ans(st, 'Wampa');
  enter(st);
  assert.equal(dmg(st, 'Wampa', 0), 2); assert.equal(readyRes(0).length, r - (4 - 1));
});
test('Cad Bane (leader): an Underworld card played: the opponent chooses which of their units takes 1 damage', () => {
  const st = T({ leader: 'SHD_014', hand: ['Underworld Thug'] }, { ground: ['Wampa', 'Battlefield Marine'] });
  play(st, 'Underworld Thug');
  ans(st, 'Yes');
  assert.equal(st.g.ask.seat, 1);
  ans(st, 'Wampa');
  assert.equal(dmg(st, 'Wampa', 1), 1);
});
test('Fennec Shand (leader): a unit that costs 4 or less is played with Ambush', () => {
  const st = T({ leader: 'SHD_016', hand: ['Battlefield Marine'] }, { ground: ['Death Star Stormtrooper'] });
  useAb(st, /costs 4 or less/);
  if (st.g.ask && /Play a unit/.test(st.g.ask.prompt)) ans(st, 'Battlefield Marine');
  assert.match(ask(st), /Ambush/);
});
test('Survivors\' Gauntlet: move an upgrade to another unit of the same player', () => {
  const st = T({ hand: ['Survivors\' Gauntlet'], ground: ['Battlefield Marine', 'Wampa'], res: 20 });
  const m = uid(st, 'Battlefield Marine', 0), w = uid(st, 'Wampa', 0);
  enter(st); card(m).sh = 1;
  play(st, 'Survivors\' Gauntlet');
  ans(st, /Shield/); ans(st, 'Wampa');
  assert.equal(card(m).sh, 0); assert.equal(card(w).sh, 1);
});
test('Evidence of the Crime: take control of an upgrade that costs 3 or less and attach it to an eligible unit', () => {
  const st = T({ hand: ['Evidence of the Crime'], ground: ['Wampa'] }, { ground: ['Battlefield Marine'], hand: ['Foundling'] });
  const f = uid(st, 'Foundling', 1);
  st.g.act = 1; play(st, 'Foundling', { to: uid(st, 'Battlefield Marine', 1) });
  st.g.act = 0; play(st, 'Evidence of the Crime');
  if (st.g.ask && /Take control/.test(st.g.ask.prompt)) ans(st, /Foundling/);
  ans(st, 'Wampa');
  assert.equal(ctrlOf(f), 0); assert.equal(card(f).on, uid(st, 'Wampa', 0));
});
test('Pre Vizsla: pay an upgrade\'s cost to take control of it and attach it to him', () => {
  const st = T({ hand: ['Pre Vizsla'], res: 20 }, { ground: ['Battlefield Marine'], hand: ['Foundling'] });
  const f = uid(st, 'Foundling', 1);
  st.g.act = 1; play(st, 'Foundling', { to: uid(st, 'Battlefield Marine', 1) });
  st.g.act = 0; play(st, 'Pre Vizsla');
  ans(st, /Foundling/);
  assert.equal(ctrlOf(f), 0); assert.equal(card(f).on, uid(st, 'Pre Vizsla', 0));
});
test('Bounty Hunter\'s Quarry: the collector searches 5 cards for a unit that costs 3 or less and plays it for free', () => {
  const st = T({ ground: ['Wampa'], deck: ['Battlefield Marine', 'Underworld Thug'] }, { ground: ['Death Star Stormtrooper'], hand: ['Bounty Hunter\'s Quarry'] });
  const m = uid(st, 'Battlefield Marine', 0);
  st.g.act = 1; play(st, 'Bounty Hunter\'s Quarry', { to: uid(st, 'Death Star Stormtrooper', 1) });
  st.g.act = 0; attack(st, 'Wampa', 'Death Star Stormtrooper');
  if (st.g.ask && /Collect|Bounty/.test(st.g.ask.prompt)) ans(st, /Collect|Yes/);
  ans(st, 'Battlefield Marine');
  assert.ok(isUnit(m));
});
test('Triple Dark Raid: a Vehicle from the top 7 is played for 5 less, ready, and returns to hand at the end of the phase', () => {
  const st = T({ hand: ['Triple Dark Raid'], deck: ['Underworld Thug', 'TIE/ln Fighter'] });
  const f = uid(st, 'TIE/ln Fighter', 0);
  play(st, 'Triple Dark Raid'); ans(st, 'TIE/ln Fighter');
  assert.ok(isUnit(f)); assert.equal(card(f).x, 0);
  toRegroup(st);
  assert.equal(zoneOf(f), 'hand');
});
test('Endless Legions: each revealed unit resource is played for free', () => {
  const st = T({ hand: ['Endless Legions'], res: 20, resCards: ['Battlefield Marine', 'Wampa'] });
  const m = uid(st, 'Battlefield Marine', 0), w = uid(st, 'Wampa', 0);
  play(st, 'Endless Legions');
  ans(st, 'Battlefield Marine'); ans(st, 'Wampa');
  if (st.g.ask && /Reveal/.test(st.g.ask.prompt)) ans(st, /None|Done/);
  answerAll(st, /Play a revealed/);
  assert.ok(isUnit(m)); assert.ok(isUnit(w));
});
test('The Mandalorian: playing an upgrade lets him exhaust to exhaust an enemy unit with 4 or less remaining HP', () => {
  const st = T({ leader: 'SHD_018', ground: ['Battlefield Marine'], hand: ['Academy Training'] }, { ground: ['Wampa', 'Death Star Stormtrooper'] });
  play(st, 'Academy Training', { to: uid(st, 'Battlefield Marine', 0) });
  ans(st, 'Yes');
  if (st.g.ask) ans(st, 'Death Star Stormtrooper');
  assert.equal(card(P(0).lead).x, 1);
  assert.equal(card(uid(st, 'Death Star Stormtrooper', 1)).x, 1);
});
