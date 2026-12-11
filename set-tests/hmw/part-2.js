/** hmw/part-2.js — Homeworlds cards HMW_091–180 (cards-hmw-2.js; see ../hmw-test.js). */
import assert from 'node:assert/strict';
import { canPlay, playCost } from '../../rules.js';
import { enter, card, P, units, power, hasKw, nameOf, traitsOf, baseDmg } from '../../core.js';
import { test, table, go, uid, play, attack, ans, dmg } from '../../test-kit.js';

const ansIf = (st, which) => (st.g.ask ? ans(st, which) : st);
const U = (st, p) => { enter(st); return units(p).map(u => nameOf(u)); };

test('The Marauder: friendly units dealt 1 damage each make it cost 1 less (it can be played short of resources)', () => {
  // 7 plus a 2 aspect penalty = 9; 7 resources and 2 units to damage are enough
  const st = table({ 0: { hand: ['HMW_125'], ground: ['Wampa', 'Battlefield Marine'], res: 7 }, 1: {} });
  enter(st);
  const m = uid(st, 'The Marauder', 0);
  assert.equal(playCost(0, m), 9);
  assert.ok(canPlay(0, m));
  play(st, 'The Marauder');
  while (st.g.ask && /Marauder/.test(st.g.ask.prompt)) ans(st, st.g.ask.opts.find(o => o.label === 'Wampa' || o.label === 'Battlefield Marine').v);
  assert.ok(U(st, 0).includes('The Marauder'));
  assert.equal(dmg(st, 'Wampa', 0), 1);
});
test('Zam Wesell gains her leader\'s Traits but Force, even in the hand', () => {
  const st = table({ 0: { leader: 'HMW_007', hand: ['HMW_134'] }, 1: {} });
  enter(st);
  const t = traitsOf(uid(st, 'Zam Wesell', 0));
  assert.ok(t.includes('Imperial') && t.includes('Sith') && !t.includes('Force'));
});
test('Military Academy (Fortify) and Verdant Fortress: friendly units gain Overwhelm and Raid 1', () => {
  const st = table({ 0: { hand: ['HMW_112', 'HMW_126'], ground: ['Wampa'] }, 1: {} });
  play(st, 'Military Academy', { to: P(0).base });
  go(st, { t: 'pass', seat: 1 });
  play(st, 'Verdant Fortress', { to: P(0).base });
  enter(st);
  const w = uid(st, 'Wampa', 0);
  assert.ok(hasKw(w, 'overwhelm') && hasKw(w, 'raid'));
});
test('Leia Organa, These are My Friends: playing a unit that costs 3 or less heals 1 from your base', () => {
  const st = table({ 0: { ground: ['HMW_115'], hand: ['Battlefield Marine'] }, 1: {} });
  enter(st); card(P(0).base).d = 3;
  play(st, 'Battlefield Marine');
  assert.equal(baseDmg(0), 2);
});
test('Chief Chirpa gets +1/+0 for each other friendly Ewok', () => {
  const st = table({ 0: { ground: ['HMW_164', 'HMW_116', 'HMW_163'] }, 1: {} });
  enter(st);
  assert.equal(power(uid(st, 'Chief Chirpa', 0)), 3);
});
