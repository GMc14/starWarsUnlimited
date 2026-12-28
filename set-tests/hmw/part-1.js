/** hmw/part-1.js — Homeworlds cards HMW_001–090 (cards-hmw-1.js; see ../hmw-test.js). */
import assert from 'node:assert/strict';
import { listAbilities } from '../../test-st.js';
import { CARDS } from '../../core.js';
import { enter, card, P, units, power, maxHp, hasKw, nameOf, baseDmg, isUnit, baseUpgrades, giveShield, newCard, hang, capture, zoneOf, ctrlOf } from '../../test-st.js';
import { implemented } from '../../data.js';
import { test, table, go, uid, play, attack, ans, dmg } from '../../test-kit.js';

const ansIf = (st, which) => (st.g.ask ? ans(st, which) : st);
const U = (st, p) => { enter(st); return units(p).map(u => nameOf(u)); };
const useAb = (st, re) => { enter(st); const a = listAbilities(st.g.act).find(x => re.test(x.label)); assert.ok(a, `no ability ${re}`); return go(st, { t: 'ability', seat: st.g.act, id: a.id }); };

test('HMW_001–272: every card is written (or keywords only / no text)', () => {
  const ids = Object.keys(CARDS).filter(id => /^HMW_\d+$/.test(id));
  assert.equal(ids.length, 272);
  assert.equal(ids.filter(id => !implemented(id)).map(id => `${id} ${CARDS[id].n}`).join(', '), '');
});
test('Doctor Hemlock: a Weakness token on a unit without one', () => {
  const st = table({ 0: { leader: 'HMW_003' }, 1: { ground: ['Wampa'] } });
  useAb(st, /Weakness token to a unit without/);
  ansIf(st, 'Wampa');
  enter(st);
  assert.equal(card(uid(st, 'Wampa', 1)).wk, 1); assert.equal(power(uid(st, 'Wampa', 1)), 3);
});
test('Darth Vader, Might of the Empire: friendly units that cost 3 or more gain Raid 1', () => {
  const st = table({ 0: { leader: 'HMW_007', ground: ['Wampa', 'Battlefield Marine'] }, 1: {} });
  enter(st);
  assert.ok(hasKw(uid(st, 'Wampa', 0), 'raid')); assert.ok(!hasKw(uid(st, 'Battlefield Marine', 0), 'raid'));   // it costs 2
});
test('Tarfful: discard a card and pay 2 to create a 3/3 Beast token', () => {
  const st = table({ 0: { leader: 'HMW_010', hand: ['Wampa'] }, 1: {} });
  useAb(st, /Beast token/);
  assert.deepEqual(U(st, 0), ['Beast']);
});
test('Bacta Tank (Fortify): on the base, heals; its action puts a unit from the discard pile on top of the deck', () => {
  const st = table({ 0: { ground: ['Wampa'], hand: ['HMW_037'], disc: ['Battlefield Marine'] }, 1: {} });
  enter(st); card(uid(st, 'Wampa', 0)).d = 2;
  play(st, 'Bacta Tank', { to: P(0).base });
  ansIf(st, 'Wampa'); if (st.g.ask) ans(st, '2');
  assert.equal(dmg(st, 'Wampa', 0), 0);
  assert.equal(baseUpgrades(0).length, 1);
  go(st, { t: 'pass', seat: 1 });
  useAb(st, /Bacta Tank/);
  enter(st);
  assert.equal(baseUpgrades(0).length, 0);
  assert.equal(nameOf(P(0).deck[P(0).deck.length - 1]), 'Battlefield Marine');
});
test('Clone of the Zillo Beast: other friendly units get -2/-2', () => {
  const st = table({ 0: { ground: ['HMW_065', 'Wampa'] }, 1: {} });
  enter(st);
  assert.equal(power(uid(st, 'Wampa', 0)), 2); assert.equal(maxHp(uid(st, 'Wampa', 0)), 3);
});
test('Alliance Shield Generator: 5 or more damage to the base is prevented, it is defeated and its controller draws', () => {
  const st = table({ 0: { hand: ['HMW_081'] }, 1: { ground: ['HMW_093'] } });
  play(st, 'Alliance Shield Generator', { to: P(0).base });
  attack(st, 'Coastal Catamarans', 'base');
  enter(st);
  assert.equal(baseDmg(0), 0); assert.equal(baseUpgrades(0).length, 0); assert.equal(P(0).hand.length, 1);
});
test('Third Sister: 2 damage, then the damaged unit\'s controller may deal 3', () => {
  const st = table({ 0: { hand: ['HMW_051'], ground: ['Battlefield Marine'] }, 1: { ground: ['Wampa'] } });
  play(st, 'Third Sister');
  ans(st, 'Wampa');
  assert.equal(st.g.ask.seat, 1);
  ans(st, 'Battlefield Marine');
  assert.equal(dmg(st, 'Wampa', 1), 2);
  assert.ok(!U(st, 0).includes('Battlefield Marine'));
});
test('Third Sister: damage all prevented by a Shield token ends the chain ("if you do")', () => {
  const st = table({ 0: { hand: ['HMW_051'], ground: ['Battlefield Marine'] }, 1: { ground: ['Wampa'] } });
  enter(st); giveShield(uid(st, 'Wampa', 1));
  play(st, 'Third Sister');
  ans(st, 'Wampa');
  assert.equal(dmg(st, 'Wampa', 1), 0); assert.equal(card(uid(st, 'Wampa', 1)).sh || 0, 0);
  assert.ok(!st.g.ask);
});
test('Seismic Detonation: at the start of the next regroup phase, 3 damage to each enemy unit in the chosen arena', () => {
  const st = table({ 0: { hand: ['HMW_054'] }, 1: { ground: ['Wampa'], space: ['TIE/ln Fighter'] } });
  play(st, 'Seismic Detonation'); ans(st, /ground/);
  go(st, { t: 'pass', seat: 1 }); go(st, { t: 'pass', seat: 0 });
  assert.equal(dmg(st, 'Wampa', 1), 3); assert.ok(isUnit(uid(st, 'TIE/ln Fighter', 1)));
});
test("Darth Sidious, There is no Mercy: damage dealt by his player's event counts as theirs", () => {
  const st = table({ 0: { leader: 'HMW_011', hand: ['Open Fire'] }, 1: { ground: ['Wampa', 'Battlefield Marine'] } });
  play(st, 'Open Fire'); ans(st, 'Wampa');
  assert.match(st.g.ask.prompt, /Darth Sidious/);
  ans(st, 'Yes'); ans(st, 'Battlefield Marine');
  assert.equal(card(uid(st, 'Battlefield Marine', 1)).d, 1);
});
test('New Tactics: a unit put into its owner\'s deck leaves its upgrades in the discard pile and frees its captives', () => {
  const st = table({ 0: { ground: ['Battlefield Marine'], hand: ['New Tactics'] }, 1: { ground: ['Wampa'] } });
  const w = uid(st, 'Wampa', 1), m = uid(st, 'Battlefield Marine', 0), t = newCard(Object.values(CARDS).find(d => d.n === 'Academy Training').id, 1);
  hang(t, w, 1); capture(w, m);
  assert.equal(zoneOf(m), 'cap');
  play(st, 'New Tactics'); if (/Choose/.test(st.g.ask.prompt)) ans(st, 'Wampa'); ans(st, /bottom/);
  assert.equal(P(1).deck[0], w); assert.equal(zoneOf(t), 'disc');
  assert.ok(isUnit(m), 'the captive is rescued'); assert.equal(ctrlOf(m), 0);
});
