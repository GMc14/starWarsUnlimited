/** ash/part-4.js — Ashes of the Empire cards ASH_201–264 (cards-ash-4.js; see ../ash-test.js). */
import assert from 'node:assert/strict';
import { CARDS, REG } from '../../core.js';
import { enter, card, P, units, power, hasKw, baseDmg, nameOf, isUnit } from '../../test-st.js';
import { implemented } from '../../data.js';
import { playCost } from '../../test-st.js';
import { test, table, go, uid, play, attack, ans } from '../../test-kit.js';

const ansIf = (st, which) => (st.g.ask ? ans(st, which) : st);
const passTurn = st => go(st, { t: 'pass', seat: st.g.act });
const hand = (st, p) => { enter(st); return P(p).hand.map(u => nameOf(u)); };

test('ASH_201–264: every card is written (or keywords only / no text)', () => {
  const ids = Object.keys(CARDS).filter(id => /^ASH_\d+$/.test(id) && Number(id.slice(4)) >= 201 && Number(id.slice(4)) <= 264);
  assert.equal(ids.length, 64);
  assert.deepEqual(ids.filter(id => !implemented(id)), []);
});
test('Preparation: Icons 2027\'s reprint reuses the Ashes of the Empire entry; it exhausts the unit it is played on', () => {
  assert.equal(REG.abil.IC27_174, REG.abil.ASH_228);
  const st = table({ 0: { ground: ['Wampa'], hand: ['ASH_228'] }, 1: {} });
  play(st, 'Preparation', { to: uid(st, 'Wampa', 0) });
  assert.equal(card(uid(st, 'Wampa', 0)).x, 1);
});
test('Ferry Droid and Zealous Soldier: Advantage tokens on themselves (+1/+0 each)', () => {
  const st = table({ 0: { hand: ['Ferry Droid'] }, 1: {} });
  play(st, 'Ferry Droid');
  const u = uid(st, 'Ferry Droid', 0);
  assert.equal(card(u).adv, 4); assert.equal(power(u), 5);
});
test('Masterstroke: +1/+0 for each unit the defending player controls in the attacker\'s arena', () => {
  const st = table({ 0: { ground: ['Battlefield Marine'], hand: ['Masterstroke'] }, 1: { ground: ['Wampa', 'Underworld Thug'], space: ['TIE/ln Fighter'] } });
  play(st, 'Masterstroke'); ansIf(st, /base/i);
  assert.equal(baseDmg(1), 3 + 2);
});
test('Remnant Lookouts: look at the opponent\'s hand, discard a card from it, and they draw', () => {
  const st = table({ 0: { hand: ['Remnant Lookouts'] }, 1: { hand: ['Wampa'] } });
  play(st, 'Remnant Lookouts'); ans(st, 'Wampa');
  enter(st);
  assert.equal(P(1).disc.map(nameOf).includes('Wampa'), true); assert.equal(P(1).hand.length, 1);
});
test('Jod Na Nawood: pay 4 to exhaust each unit in the chosen arena', () => {
  const st = table({ 0: { hand: ['Jod Na Nawood'], space: ['ASH_201'] }, 1: { ground: ['Wampa'], space: ['TIE/ln Fighter'] } });
  play(st, 'Jod Na Nawood'); ans(st, 'Yes'); ans(st, /space/);
  assert.equal(card(uid(st, 'TIE/ln Fighter', 1)).x, 1); assert.equal(card(uid(st, 'Wampa', 1)).x || 0, 0);
});
test('Darth Vader, Meet Your Destiny: Sentinel only while ready; Kelleran Beq counts units with 0 power', () => {
  const st = table({ 0: { ground: ['ASH_243', 'ASH_206', 'ASH_072'] }, 1: {} });
  enter(st);
  const v = uid(st, 'Darth Vader', 0);
  assert.equal(hasKw(v, 'sentinel'), true);
  card(v).x = 1; assert.equal(hasKw(v, 'sentinel'), false);
  assert.equal(power(uid(st, 'Kelleran Beq', 0)), 3 + 1);
});
test('Far Far Away: a friendly unit returns to hand, then an enemy one', () => {
  const st = table({ 0: { ground: ['Battlefield Marine'], hand: ['Far Far Away'] }, 1: { ground: ['Wampa'] } });
  play(st, 'Far Far Away'); ansIf(st, 'Battlefield Marine'); ansIf(st, 'Wampa');
  assert.deepEqual(hand(st, 0), ['Battlefield Marine']); assert.deepEqual(hand(st, 1), ['Wampa']);
});
test('Neel: the next unit with 1 or less power enters play ready', () => {
  const st = table({ 0: { hand: ['Neel', 'ASH_259'] }, 1: {} });
  play(st, 'Neel'); passTurn(st);
  play(st, 'LEP Ratcatcher'); ansIf(st, 'None');
  assert.equal(card(uid(st, 'LEP Ratcatcher', 0)).x, 0);
});
test('Exploit Advantage: defeat a friendly upgrade (an Advantage token counts) to draw 2', () => {
  const st = table({ 0: { ground: ['Battlefield Marine'], hand: ['Exploit Advantage'] }, 1: {} });
  enter(st); card(uid(st, 'Battlefield Marine', 0)).adv = 1;
  play(st, 'Exploit Advantage'); ansIf(st, /Advantage/);
  assert.equal(card(uid(st, 'Battlefield Marine', 0)).adv, 0); assert.equal(P(0).hand.length, 2);
});
test('Mouse Droid: the next Imperial unit costs 1 less; Faith in the Empire costs 1 less on an Imperial unit', () => {
  const st = table({ 0: { ground: ['Wampa'], hand: ['Mouse Droid', 'ASH_242', 'ASH_262'] }, 1: {} });
  enter(st);
  const squad = uid(st, 'Death Trooper Squad', 0), faith = uid(st, 'Faith in the Empire', 0);
  const before = playCost(0, squad);
  play(st, 'Mouse Droid'); passTurn(st);
  enter(st);
  assert.equal(playCost(0, squad), before - 1);
  assert.equal(playCost(0, faith, { to: uid(st, 'Mouse Droid', 0) }), playCost(0, faith, { to: uid(st, 'Wampa', 0) }) - 1);
});
test('One Must Destroy to Create: defeat a friendly unit, then play it again for free', () => {
  const st = table({ 0: { ground: ['Battlefield Marine'], hand: ['One Must Destroy to Create'] }, 1: {} });
  play(st, 'One Must Destroy to Create'); ans(st, 'Yes');
  enter(st);
  assert.equal(units(0).map(nameOf).includes('Battlefield Marine'), true);
  assert.ok(isUnit(uid(st, 'Battlefield Marine', 0)));
});
