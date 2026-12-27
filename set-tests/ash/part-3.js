/** ash/part-3.js — Ashes of the Empire cards ASH_141–200 (cards-ash-3.js; see ../ash-test.js). */
import assert from 'node:assert/strict';
import { listAbilities } from '../../test-st.js';
import { CARDS } from '../../core.js';
import { enter, card, P, units, power, hasKw, nameOf, baseDmg, ctrlOf, maxHp } from '../../test-st.js';
import { implemented } from '../../data.js';
import { test, table, go, uid, play, attack, ans, dmg } from '../../test-kit.js';

const ansIf = (st, which) => (st.g.ask ? ans(st, which) : st);
const U = (st, p) => { enter(st); return units(p).map(u => nameOf(u)); };
const useAb = (st, re) => { enter(st); const a = listAbilities(st.g.act).find(x => re.test(x.label)); assert.ok(a, `no ability ${re}`); return go(st, { t: 'ability', seat: st.g.act, id: a.id }); };
const adv = (st, name, p) => { enter(st); return card(uid(st, name, p)).adv || 0; };

test('ASH 141–200: every card with abilities is implemented', () => {
  const ids = Object.keys(CARDS).filter(id => /^ASH_(14[1-9]|1[5-9]\d|200)$/.test(id));
  assert.equal(ids.length, 60);
  for (const id of ids) assert.ok(implemented(id), `${id} ${CARDS[id].n}`);
});

test('Mortar Trooper deals 1 damage to each of up to 3 ground units', () => {
  const st = table({ 0: { ground: ['ASH_142'] }, 1: { ground: ['Battlefield Marine', 'Wampa'] } });
  useAb(st, /up to 3 ground/);
  ans(st, 'Battlefield Marine'); ans(st, 'Wampa'); ansIf(st, /^(No|Done|Pass|None)/i);
  if (st.g.ask) ans(st, st.g.ask.opts[st.g.ask.opts.length - 1].v);
  assert.equal(dmg(st, 'Battlefield Marine', 1), 1);
  assert.equal(dmg(st, 'Wampa', 1), 1);
  assert.equal(dmg(st, 'Mortar Trooper', 0), 0);
});

test('Eviscerator: 2 Advantage tokens to each other friendly unit, kept after its attack', () => {
  const st = table({ 0: { res: 30, hand: ['ASH_149'], ground: ['Battlefield Marine'] } });
  play(st, 'Eviscerator');
  assert.equal(adv(st, 'Battlefield Marine', 0), 2);
  assert.equal(adv(st, 'Eviscerator', 0), 0);
  enter(st); assert.equal(power(uid(st, 'Battlefield Marine', 0)), 5);
  st.g.act = 0;
  attack(st, 'Battlefield Marine', 'base');
  assert.equal(adv(st, 'Battlefield Marine', 0), 2);
});

test('Deadly Vulnerability doubles damage and takes Overwhelm from its attacker', () => {
  const st = table({ 0: { res: 30, hand: ['ASH_150'], ground: ['ASH_143'] }, 1: { ground: ['Wampa'] } });
  play(st, 'Deadly Vulnerability', { to: uid(st, 'Wampa', 1) });
  st.g.act = 0;
  attack(st, 'Tempest Lieutenant', 'Wampa');
  enter(st);
  assert.ok(!U(st, 1).includes('Wampa'));   // 3 damage doubled to 6 on a 5 HP unit
  assert.equal(baseDmg(1), 0);               // no Overwhelm against it
});

test('Operation Cinder deals 5 to your base and 5 to each unit', () => {
  const st = table({ 0: { res: 30, hand: ['ASH_151'], ground: ['Wampa'] }, 1: { ground: ['Battlefield Marine'] } });
  play(st, 'Operation Cinder');
  enter(st);
  assert.equal(baseDmg(0), 5);
  assert.deepEqual(U(st, 0), []);
  assert.deepEqual(U(st, 1), []);
});

test('Han Solo deals 3 damage to himself and gives 3 Advantage tokens', () => {
  const st = table({ 0: { res: 30, hand: ['ASH_158'], ground: ['Battlefield Marine'] } });
  play(st, 'Han Solo');
  ansIf(st, 'Battlefield Marine');
  assert.equal(dmg(st, 'Han Solo', 0), 3);
  assert.equal(adv(st, 'Battlefield Marine', 0), 3);
});

test('Kachirho Militia readies when an enemy ground unit attacks its base, once each round', () => {
  const st = table({ 0: { ground: ['Battlefield Marine', 'Wampa'] }, 1: { ground: ['ASH_160'] } });
  card(uid(st, 'Kachirho Militia', 1)).x = 1;
  attack(st, 'Battlefield Marine', 'base');
  ansIf(st, /base/);
  assert.equal(card(uid(st, 'Kachirho Militia', 1)).x, 0);
  card(uid(st, 'Kachirho Militia', 1)).x = 1;
  st.g.act = 0;
  attack(st, 'Wampa', 'base');
  ansIf(st, /base/);
  assert.equal(card(uid(st, 'Kachirho Militia', 1)).x, 1);
});

test('Zeb Orrelios: each friendly Advantage token defeated deals 1 damage to a base', () => {
  const st = table({ 0: { res: 30, hand: ['ASH_161'], ground: ['Battlefield Marine'] } });
  play(st, 'Zeb Orrelios');
  ansIf(st, 'Battlefield Marine');
  assert.equal(adv(st, 'Battlefield Marine', 0), 3);
  st.g.act = 0;
  attack(st, 'Battlefield Marine', 'base');
  for (let i = 0; i < 3; i++) ans(st, /Ben's base/);
  enter(st);
  assert.equal(baseDmg(1), 6 + 3);
  assert.equal(adv(st, 'Battlefield Marine', 0), 0);
});

test('Rash Action: +1/+0, and the damaged opponent discards a card', () => {
  const st = table({ 0: { res: 30, hand: ['ASH_162'], ground: ['Battlefield Marine'] }, 1: { hand: ['Wampa'] } });
  play(st, 'Rash Action');
  ansIf(st, 'Battlefield Marine'); ansIf(st, /base/);
  ansIf(st, 'Wampa');
  enter(st);
  assert.equal(baseDmg(1), 4);
  assert.equal(P(1).hand.length, 0);
});

test('Whistling Birds: after damaging a base, 2 damage to each enemy unit in its arena', () => {
  const st = table({ 0: { res: 30, hand: ['ASH_183'], ground: ['Battlefield Marine'] }, 1: { ground: ['Wampa'], space: ['TIE/ln Fighter'] } });
  play(st, 'Whistling Birds', { to: uid(st, 'Battlefield Marine', 0) });
  st.g.act = 0;
  attack(st, 'Battlefield Marine', 'base');
  ansIf(st, /base/);
  assert.equal(dmg(st, 'Wampa', 1), 2);
  assert.equal(dmg(st, 'TIE/ln Fighter', 1), 0);
});

test('Gorian Shard\'s Corsair: its damage is unpreventable (a Shield does not stop it)', () => {
  const st = table({ 0: { res: 30, hand: ['ASH_196'] }, 1: { ground: ['Wampa'] } });
  card(uid(st, 'Wampa', 1)).sh = 1;
  play(st, 'Gorian Shard\'s Corsair');
  ansIf(st, 'Wampa');
  assert.equal(dmg(st, 'Wampa', 1), 2);
  assert.equal(card(uid(st, 'Wampa', 1)).sh, 1);
});

test('Executor: +1/+0 for each upgrade on other friendly units, after giving them Advantage tokens', () => {
  const st = table({ 0: { res: 30, hand: ['ASH_197'], ground: ['Battlefield Marine', 'Wampa'] } });
  play(st, 'Executor');
  enter(st);
  assert.equal(adv(st, 'Wampa', 0), 1);
  assert.equal(power(uid(st, 'Executor', 0)), 5 + 2);
});

test('Galvanized Leap readies a unit damaged this phase; Rehabilitation takes control with -3/-0', () => {
  const st = table({ 0: { res: 30, hand: ['ASH_188', 'ASH_200'], ground: ['Battlefield Marine'] }, 1: { ground: ['Wampa'] } });
  attack(st, 'Battlefield Marine', 'Wampa');
  st.g.act = 0;
  play(st, 'Galvanized Leap');
  ansIf(st, 'Battlefield Marine');
  assert.equal(card(uid(st, 'Battlefield Marine', 0)).x, 0);
  st.g.act = 0;
  play(st, 'Rehabilitation');
  ansIf(st, 'Wampa');
  enter(st);
  const w = uid(st, 'Wampa');
  assert.equal(ctrlOf(w), 0);
  assert.equal(power(w), 1);
  assert.ok(maxHp(w) > 0 && !hasKw(w, 'sentinel'));
});
