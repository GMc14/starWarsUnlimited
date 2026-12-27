/** ash/part-1.js — Ashes of the Empire cards ASH_001–066 (cards-ash-1.js; see ../ash-test.js). */
import assert from 'node:assert/strict';
import { listAbilities } from '../../test-st.js';
import { CARDS } from '../../core.js';
import { enter, card, P, units, power, hasKw, nameOf, baseDmg, isUnit } from '../../test-st.js';
import { implemented } from '../../data.js';
import { test, table, go, uid, play, attack, ans, dmg } from '../../test-kit.js';

const ansIf = (st, which) => (st.g.ask ? ans(st, which) : st);
const U = (st, p) => { enter(st); return units(p).map(u => nameOf(u)); };
const abil = (st, re) => { enter(st); return listAbilities(st.g.act).find(x => re.test(x.label)); };
const useAb = (st, re) => { const a = abil(st, re); assert.ok(a, `no ability ${re}`); return go(st, { t: 'ability', seat: st.g.act, id: a.id }); };
const mandos = (st, p) => U(st, p).filter(n => n === 'Mandalorian').length;

test('ASH 001–066: every card with abilities is implemented', () => {
  const ids = Object.keys(CARDS).filter(id => /^ASH_0([0-5]\d|6[0-6])$/.test(id) && id !== 'ASH_000');
  assert.equal(ids.length, 66);
  for (const id of ids) assert.ok(implemented(id), `${id} ${CARDS[id].n}`);
});

test('Bo-Katan Kryze deploys with resources plus friendly Mandalorian units at 10', () => {
  let st = table({ 0: { leader: 'ASH_010', res: 9 } });
  assert.ok(!abil(st, /^Deploy Bo-Katan/));
  st = table({ 0: { leader: 'ASH_010', res: 8, ground: ['ASH_058', 'ASH_058'] } });
  assert.ok(abil(st, /^Deploy Bo-Katan/));
});

test('Grogu has no Epic Action; he may deploy when you play a unique unit that costs 4 or more', () => {
  const st = table({ 0: { leader: 'ASH_018', res: 30, hand: ['ASH_060'] } });
  assert.ok(!abil(st, /^Deploy Grogu/));
  play(st, 'Cobb Vanth');
  ans(st, 'Yes');
  assert.ok(U(st, 0).includes('Grogu'));
});

test('Grogu (unit): a friendly defender gets +1/+0', () => {
  const st = table({ 0: { ground: ['Wampa'] }, 1: { ground: ['ASH_018', 'Battlefield Marine'] } });
  enter(st); card(uid(st, 'Grogu', 1)).dep = 1;
  attack(st, 'Wampa', 'Battlefield Marine');
  assert.equal(dmg(st, 'Wampa', 0), 4);   // Battlefield Marine 3 + 1
});

test('Poe Dameron: all units lose Sentinel', () => {
  const st = table({ 0: { ground: ['ASH_040'] }, 1: { ground: ['ASH_048'] } });
  enter(st);
  assert.ok(!hasKw(uid(st, 'Imperial Armored Commando', 1), 'sentinel'));
});

test('Marrok loses Sentinel and gains Saboteur while upgraded', () => {
  const st = table({ 0: { ground: ['ASH_030'] } });
  enter(st); const m = uid(st, 'Marrok', 0);
  assert.ok(hasKw(m, 'sentinel') && !hasKw(m, 'saboteur'));
  card(m).sh = 1;
  assert.ok(!hasKw(m, 'sentinel') && hasKw(m, 'saboteur'));
});

test('Paz Vizsla: 2 Mandalorian tokens unless defeated by combat damage', () => {
  let st = table({ 0: { res: 30, hand: ['Open Fire'], ground: ['ASH_028'] } });
  enter(st); card(uid(st, 'Paz Vizsla', 0)).d = 4;
  play(st, 'Open Fire'); ansIf(st, 'Paz Vizsla');
  assert.equal(mandos(st, 0), 2);
  st = table({ 0: { ground: ['ASH_028'] }, 1: { ground: ['Wampa'] } });
  enter(st); card(uid(st, 'Paz Vizsla', 0)).d = 5;
  attack(st, 'Paz Vizsla', 'Wampa');
  assert.ok(!U(st, 0).includes('Paz Vizsla'));
  assert.equal(mandos(st, 0), 0);
});

test('Pre Vizsla defeats units with 6 or less total remaining HP and creates a token for each', () => {
  const st = table({ 0: { res: 30, hand: ['ASH_053'] }, 1: { ground: ['Battlefield Marine', 'Battlefield Marine', 'Wampa'] } });
  play(st, 'Pre Vizsla');
  const [a, b] = units(1).filter(u => nameOf(u) === 'Battlefield Marine');
  go(st, { t: 'ans', seat: 0, v: `c${a}` });
  go(st, { t: 'ans', seat: 0, v: `c${b}` });
  ansIf(st, /^(No|Done|Pass|None|Stop)/i);
  assert.deepEqual(U(st, 1), ['Wampa']);
  assert.equal(mandos(st, 0), 2);
});

test('The Mandalorian, Devoted Rescuer: defeat his Shield to prevent damage to another friendly unit', () => {
  const st = table({ 0: { ground: ['ASH_062', 'Battlefield Marine'] }, 1: { res: 30, hand: ['Open Fire'] } });
  enter(st); card(uid(st, 'The Mandalorian', 0)).sh = 1;
  st.g.act = 1;
  play(st, 'Open Fire'); ansIf(st, 'Battlefield Marine');
  ans(st, 'Yes');
  assert.equal(dmg(st, 'Battlefield Marine', 0), 0);
  assert.equal(card(uid(st, 'The Mandalorian', 0)).sh, 0);
});

test('Chimaera defeats a friendly and an enemy unit, then heals 2 from your base', () => {
  const st = table({ 0: { res: 30, hand: ['ASH_052'], ground: ['Battlefield Marine'] }, 1: { ground: ['Wampa'] } });
  enter(st); card(P(0).base).d = 5;
  play(st, 'Chimaera');
  ans(st, 'Battlefield Marine'); ansIf(st, 'Wampa');
  assert.deepEqual(U(st, 1), []);
  assert.ok(!U(st, 0).includes('Battlefield Marine'));
  assert.equal(baseDmg(0), 3);
});

test('Fennec Shand: play a unit from hand, ready', () => {
  const st = table({ 0: { leader: 'ASH_002', res: 30, hand: ['Wampa'], ground: ['Battlefield Marine'] } });
  useAb(st, /enters play ready/);
  ansIf(st, 'Battlefield Marine'); ansIf(st, 'Wampa');
  enter(st);
  assert.equal(card(uid(st, 'Battlefield Marine', 0)).x, 1);
  assert.equal(card(uid(st, 'Wampa', 0)).x, 0);
});

test('Hera Syndulla heals your base by the combat damage she dealt to a base', () => {
  const st = table({ 0: { ground: ['ASH_031'] } });
  enter(st); card(P(0).base).d = 5;
  attack(st, 'Hera Syndulla', 'base');
  assert.equal(baseDmg(1), 3);
  assert.equal(baseDmg(0), 2);
});

test('The Armorer (leader): play an upgrade from your resources on a unit that entered play this phase', () => {
  const st = table({ 0: { leader: 'ASH_001', res: 10, resCards: ['ASH_066'], hand: ['Battlefield Marine'] } });
  assert.ok(!abil(st, /from your resources/));
  play(st, 'Battlefield Marine');
  st.g.act = 0;
  useAb(st, /from your resources/);
  ansIf(st, "Luke's Jedi Lightsaber"); ansIf(st, 'Battlefield Marine');
  enter(st);
  const bm = uid(st, 'Battlefield Marine', 0);
  assert.equal(card(bm).ups.length, 1);
  assert.equal(P(0).res.length, 11);   // the upgrade left, the top card of the deck came in
  assert.equal(power(bm), 6);
});

test('Moff Gideon (unit) gains the keywords of Imperial units in your discard pile', () => {
  const st = table({ 0: { ground: ['ASH_008'], disc: ['ASH_048'] } });
  enter(st); const g = uid(st, 'Moff Gideon', 0); card(g).dep = 1;
  assert.ok(hasKw(g, 'sentinel') && hasKw(g, 'shielded') && !hasKw(g, 'ambush'));
});

test('Rancor Keeper deals 1 damage to chosen bases once each round', () => {
  const st = table({ 0: { ground: ['ASH_032', 'Wampa'] }, 1: { ground: ['Wampa'] } });
  attack(st, 'Wampa', 'Wampa');
  enter(st);
  assert.ok(st.g.ask, 'Rancor Keeper asks');
  go(st, { t: 'ans', seat: 0, v: `c${P(1).base}` });
  ansIf(st, /^(No|Done|Pass|None|Stop)/i);
  assert.equal(baseDmg(1), 1);
  assert.equal(baseDmg(0), 0);
  assert.ok(isUnit(uid(st, 'Wampa', 0)));
});
