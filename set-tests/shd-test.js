/**
 * shd-test.js — Shadows of the Galaxy: the mechanics it brings to the engine (Bounty, Smuggle, Capture and rescue,
 * plays from the discard pile, units that can't be hurt by enemy abilities) and its cards. Run alone: node set-tests.mjs shd
 *
 * The engine cases use made-up test cards (TST_…) so that they do not depend on any one card of the set.
 */
import assert from 'node:assert/strict';
import { test, table, go, uid, play, attack, ans, ask, dmg } from '../test-kit.js';
import { CARDS, REG, card, P, capture, capturedBy, bountiesOf, readyRes, isUnit, damage, defeat, asActor } from '../core.js';
import { legalOf, playCost } from '../rules.js';

// ---------------------------------------------------------------------------------------------
// Test cards
// ---------------------------------------------------------------------------------------------
const fake = (id, d, abil) => { CARDS[id] = { id, asp: [], text: '', rar: 'Common', ...d }; if (abil) REG.abil[id] = abil; };
fake('TST_001', { n: 'Bounty Tester', t: 'unit', ar: ['ground'], cost: 2, p: 2, hp: 2, text: 'Bounty - Draw a card.' }, { bounty: { label: 'Draw a card', run: c => { P(c.p).hand.push(P(c.p).deck.pop()); card(P(c.p).hand.at(-1)).z = 'hand'; } } });
fake('TST_002', { n: 'Smuggle Tester', t: 'unit', ar: ['ground'], cost: 2, p: 2, hp: 2, asp: ['Command'], text: 'Smuggle [C=3 Command] (If this card is a resource, you may play it for its smuggle cost.)' }, { played: c => { card(c.me).seenSmug = !!c.ev.o.smug; } });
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
  const before = st.g.p[0].hand.length;
  attack(st, 'Battlefield Marine', 'Bounty Tester');
  assert.match(ask(st), /Collect the Bounty on Bounty Tester/);
  ans(st, 'Collect it');
  assert.equal(st.g.p[0].hand.length, before + 1);
  assert.ok(st.log.some(l => /collects the Bounty on Bounty Tester/.test(l)));
});
test('Bounty: declining it collects nothing; a unit that lost its abilities has no Bounty', () => {
  const st = table({ 0: { ground: ['Battlefield Marine'] }, 1: { ground: ['Bounty Tester'] } });
  const before = st.g.p[0].hand.length;
  attack(st, 'Battlefield Marine', 'Bounty Tester');
  ans(st, 'No');
  assert.equal(st.g.p[0].hand.length, before);
  const st2 = table({ 1: { ground: ['Bounty Tester'] } });
  st2.g.fx.push({ k: 'noAbil', u: uid(st2, 'Bounty Tester'), until: 'phase' });
  assert.equal(bountiesOf(uid(st2, 'Bounty Tester')).length, 0);
});

// ---------------------------------------------------------------------------------------------
// Capture and rescue
// ---------------------------------------------------------------------------------------------
test('Capture: the captured unit leaves play with its upgrades and tokens gone; its Bounty is collected', () => {
  const st = table({ 0: { ground: ['Captor Tester'] }, 1: { ground: ['Bounty Tester'] } });
  const cap = uid(st, 'Captor Tester'), t = uid(st, 'Bounty Tester');
  card(t).d = 1; card(t).sh = 1;
  const before = st.g.p[0].hand.length;
  st.g.pend = { a: {}, ans: ['y'] };
  capture(cap, t);
  assert.ok(!isUnit(t)); assert.equal(card(t).z, 'cap'); assert.deepEqual(capturedBy(cap), [t]);
  assert.equal(card(t).d, 0); assert.equal(card(t).sh, 0);
  assert.equal(st.g.p[0].hand.length, before + 1, 'the captor\'s controller collected the Bounty');
});
test('Rescue: when the guard leaves play, the captured card enters play exhausted under its owner\'s control', () => {
  const st = table({ 0: { ground: ['Captor Tester'] }, 1: { ground: ['Battlefield Marine', 'Death Star Stormtrooper'] } });
  const cap = uid(st, 'Captor Tester'), t = uid(st, 'Battlefield Marine', 1);
  capture(cap, t);
  assert.ok(!st.g.p[1].ground.includes(t));
  defeat(cap);
  assert.ok(st.g.p[1].ground.includes(t)); assert.equal(card(t).ctrl, 1); assert.equal(card(t).x, 1);
  assert.deepEqual(capturedBy(cap), []);
});
test('Capture: a leader unit cannot be captured', () => {
  const st = table({ 0: { ground: ['Captor Tester'] }, 1: {} });
  const l = st.g.p[1].lead;
  st.g.p[1].lead = undefined; card(l).dep = 1; card(l).z = 'ground'; st.g.p[1].ground.push(l);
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
  assert.equal(st.g.p[0].res.length, 6, 'still 6 resources');
  assert.equal(readyRes(0).length, 1, '6 ready, 5 paid (the smuggled card first)');
  const top = st.g.p[0].res.find(x => card(x).id !== 'SOR_247');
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
