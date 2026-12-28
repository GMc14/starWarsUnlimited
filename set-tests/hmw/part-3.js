/** hmw/part-3.js — Homeworlds cards HMW_181–272 (cards-hmw-3.js; see ../hmw-test.js). */
import assert from 'node:assert/strict';
import { enter, card, P, units, power, hasKw, nameOf, isUnit, baseDmg, listAbilities, giveShield, upgradesOn } from '../../test-st.js';
import { test, table, go, uid, play, attack, ans, dmg } from '../../test-kit.js';

const ansIf = (st, which) => (st.g.ask ? ans(st, which) : st);
const U = (st, p) => { enter(st); return units(p).map(u => nameOf(u)); };

test('Defoliator Tank\'s On Attack on Darth Maul (Improvised Identity): paid once, both non-Vehicle defenders get 2 Weakness tokens', () => {
  const st = table({ 0: { ground: ['TWI_135'], hand: ['ASH_230'], deck: ['HMW_248', 'Wampa', 'Wampa'] }, 1: { ground: ['Wampa', 'Battlefield Marine'] } });
  play(st, 'Improvised Identity', { to: uid(st, 'Darth Maul', 0) });
  st.g.act = 0;
  go(st, { t: 'ability', seat: 0, id: listAbilities(0).find(a => /Improvised/.test(a.label)).id });
  for (const a of [/Defoliator/, /^Yes/, 'Wampa', 'Battlefield Marine']) { if (!st.g.ask) break; const o = st.g.ask.opts.find(o => (a.test ? a.test(o.label) : o.label === a)); if (o) ans(st, o.v); }
  for (let i = 0; i < 6 && st.g.ask; i++) ans(st, (st.g.ask.opts.find(o => /^Yes|Wampa|Battlefield/.test(o.label)) || st.g.ask.opts[0]).v);
  assert.ok(st.log.includes('Wampa gets 2 Weakness tokens') && st.log.includes('Battlefield Marine gets 2 Weakness tokens'), st.log.slice(-12).join(' | '));
});
test('token upgrades cost 0: Frenzied Tri-Fighters may defeat a Shield token, Sandcrawler Sales Team may return one', () => {
  for (const [name, base] of [['HMW_249', undefined], ['HMW_222', 'HMW_019']]) {
    const st = table({ 0: { base, hand: [name] }, 1: { ground: ['Wampa'] } });
    enter(st); const w = uid(st, 'Wampa', 1); giveShield(w, 1);
    play(st, name === 'HMW_249' ? 'Frenzied Tri-Fighters' : 'Sandcrawler Sales Team');
    ans(st, /Shield/);
    enter(st); assert.equal(upgradesOn(w).length, 0, name);
  }
});
test('Ritual Dragon: with a Tatooine base, friendly units enter play ready', () => {
  const st = table({ 0: { base: 'HMW_019', ground: ['HMW_234'], hand: ['Battlefield Marine'] }, 1: {} });
  play(st, 'Battlefield Marine');
  assert.equal(card(uid(st, 'Battlefield Marine', 0)).x, 0);
});
test('Ty Yorrick: a friendly ability may deal 1 more damage', () => {
  const st = table({ 0: { ground: ['HMW_185'], hand: ['HMW_207'] }, 1: { ground: ['Wampa'] } });
  play(st, 'Maim'); ansIf(st, 'Wampa');
  ans(st, 'Yes');
  assert.equal(dmg(st, 'Wampa', 1), 2);
});
test('Catch the Scent: 2 Beast tokens, 1 of them ready', () => {
  const st = table({ 0: { hand: ['HMW_195'] }, 1: {} });
  play(st, 'Catch the Scent');
  if (st.g.ask) ans(st, st.g.ask.opts[0].v);
  enter(st);
  const bs = units(0).filter(u => nameOf(u) === 'Beast');
  assert.equal(bs.length, 2); assert.equal(bs.filter(u => !card(u).x).length, 1);
});
test('Wrecker: each player chooses a unit they control; each is dealt 3 damage', () => {
  const st = table({ 0: { hand: ['HMW_263'], ground: ['Wampa'] }, 1: { ground: ['Battlefield Marine'] } });
  play(st, 'Wrecker');
  while (st.g.ask) ans(st, st.g.ask.opts.find(o => o.label === 'Wampa' || o.label === 'Battlefield Marine').v);
  assert.equal(dmg(st, 'Wampa', 0), 3); assert.ok(!U(st, 1).includes('Battlefield Marine'));
});
test('Pack Guardian: Sentinel only while ready; Landing Pad gives friendly space units +1/+0', () => {
  const st = table({ 0: { ground: ['HMW_259'], space: ['TIE/ln Fighter'], hand: ['HMW_271'] }, 1: {} });
  enter(st);
  const g = uid(st, 'Pack Guardian', 0);
  assert.ok(hasKw(g, 'sentinel')); card(g).x = 1; assert.ok(!hasKw(g, 'sentinel'));
  const tie = uid(st, 'TIE/ln Fighter', 0), p0 = power(tie);
  play(st, 'Landing Pad', { to: P(0).base });
  enter(st);
  assert.equal(power(tie), p0 + 1);
});
test('Tech: dealt damage he does not survive, his ability does not trigger', () => {
  const st = table({ 0: { ground: ['HMW_093'] }, 1: { ground: ['HMW_211'] } });
  attack(st, 'Coastal Catamarans', 'Tech');
  assert.ok(!U(st, 1).includes('Tech'));
  assert.ok(!st.g.ask || !/exhaust a unit/.test(st.g.ask.prompt));
});
test('The Chieftain: a defending Tusken unit gets +1/+0 for each Raid it has, gained Raid too (the Chieftain\'s own)', () => {
  const st = table({ 0: { ground: ['Wampa'] }, 1: { ground: ['HMW_212', 'HMW_224'] } });
  attack(st, 'Wampa', 'The Chieftain');
  assert.equal(dmg(st, 'Wampa', 0), 3);   // 2 power + Raid 1 (one other friendly Tusken)
});
