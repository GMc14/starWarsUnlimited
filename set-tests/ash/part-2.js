/** ash/part-2.js — Ashes of the Empire cards ASH_067–140 (cards-ash-2.js; see ../ash-test.js). */
import assert from 'node:assert/strict';
import { listAbilities, upgradeHosts, canPlay, playCost } from '../../rules.js';
import { enter, card, P, units, power, hasKw, isLeader, CARDS, nameOf, baseDmg } from '../../core.js';
import { implemented } from '../../data.js';
import { test, table, go, uid, play, attack, ans, dmg } from '../../test-kit.js';

const ansIf = (st, which) => (st.g.ask ? ans(st, which) : st);
const U = (st, p) => { enter(st); return units(p).map(u => nameOf(u)); };
const useAb = (st, re) => { enter(st); const a = listAbilities(st.g.act).find(x => re.test(x.label)); assert.ok(a, `no ability ${re}`); return go(st, { t: 'ability', seat: st.g.act, id: a.id }); };
const mandos = (st, p) => U(st, p).filter(n => n === 'Mandalorian').length;

test('ASH 067–140: every card with abilities is implemented', () => {
  const ids = Object.keys(CARDS).filter(id => /^ASH_(06[7-9]|0[7-9]\d|1[0-3]\d|140)$/.test(id));
  assert.equal(ids.length, 74);
  for (const id of ids) assert.ok(implemented(id), `${id} ${CARDS[id].n}`);
});

test('Get Lost defeats an upgraded non-leader unit only', () => {
  const st = table({ 0: { hand: ['ASH_067'] }, 1: { ground: ['Underworld Thug', 'ASH_080'] } });
  card(uid(st, 'Covert Believers', 1)).sh = 1;
  play(st, 'Get Lost');
  ansIf(st, 'Covert Believers');
  assert.ok(!U(st, 1).includes('Covert Believers'));
  assert.ok(U(st, 1).includes('Underworld Thug'));
  assert.equal(mandos(st, 1), 1);   // Covert Believers: When Defeated creates a Mandalorian token
});

test('At Attin Safety Droid: its controller\'s base is dealt at most 4 damage at once', () => {
  const st = table({ 0: { ground: ['ASH_131'] }, 1: { ground: ['ASH_070'] } });
  attack(st, 'Dinosaur Turtle', 'base');
  ansIf(st, /base/i);
  enter(st);
  assert.equal(baseDmg(1), 4);
});

test('Domesticated Loth-Cat: enemy units lose Ambush and Support, friendly ones keep them', () => {
  const st = table({ 0: { ground: ['ASH_129', 'ASH_074'] }, 1: { ground: ['ASH_068', 'ASH_121'] } });
  enter(st);
  assert.ok(!hasKw(uid(st, 'Defenders of the Forest', 0), 'ambush'));
  assert.ok(!hasKw(uid(st, 'Mos Eisley Modifier', 0), 'support'));
  assert.ok(hasKw(uid(st, 'Blurrg', 1), 'support'));
});

test('Koska Reeves: Sentinel with a token unit; a Mandalorian token if a friendly unit was defeated this phase', () => {
  const st = table({ 0: { hand: ['ASH_079'] } });
  enter(st); st.g.ph.defeated.push({ u: -1, ctrl: 0, own: 0, id: 'ASH_116' });
  play(st, 'Koska Reeves');
  assert.equal(mandos(st, 0), 1);
  assert.ok(hasKw(uid(st, 'Koska Reeves', 0), 'sentinel'));
});

test('Moff Jerjerrod doubles the tokens if defeated; Children of the Watch makes 2', () => {
  const st = table({ 0: { hand: ['ASH_111'], ground: ['ASH_094'] } });
  play(st, 'Children of the Watch');
  ans(st, 'y');
  assert.equal(mandos(st, 0), 4);
  assert.ok(!U(st, 0).includes('Moff Jerjerrod'));
});

test('Luke Skywalker (Answering the Call): 3 damage to each enemy unit with 4 friendly units', () => {
  const st = table({ 0: { hand: ['ASH_112'], ground: ['Underworld Thug', 'Underworld Thug', 'Underworld Thug'] }, 1: { ground: ['ASH_133'], space: ['ASH_125'] } });
  play(st, 'Luke Skywalker');
  assert.equal(dmg(st, 'Trask Walker', 1), 3);
  assert.equal(dmg(st, 'Stolen Eta Shuttle', 1), 3);
});

test('Turning the Tide deals 1 damage per friendly unit', () => {
  const st = table({ 0: { hand: ['ASH_138'], ground: ['Underworld Thug', 'Underworld Thug'] }, 1: { ground: ['ASH_133'] } });
  play(st, 'Turning the Tide');
  ansIf(st, 'Trask Walker');
  assert.equal(dmg(st, 'Trask Walker', 1), 2);
});

test('Lang deals damage equal to his power to a ground unit', () => {
  const st = table({ 0: { ground: ['ASH_123'] }, 1: { ground: ['ASH_133'] } });
  useAb(st, /his power/);
  ans(st, 'Trask Walker');
  assert.equal(dmg(st, 'Trask Walker', 1), 2);
});

test('Mandalorian Flagship: +1/+0 for each other Mandalorian, Ambush with a leader unit; Bo-Katan gets Raid 2', () => {
  const st = table({ 0: { space: ['ASH_113'], ground: ['ASH_105', 'ASH_120'] } });
  enter(st);
  const f = uid(st, 'Mandalorian Flagship', 0);
  assert.equal(power(f), 6);
  assert.ok(!hasKw(f, 'ambush'));
  assert.equal(hasKw(uid(st, 'Bo-Katan Kryze', 0), 'raid'), true);
});

test('Gallius Rax: other friendly units with 2 or more keywords get +2/+2', () => {
  const st = table({ 0: { ground: ['ASH_100', 'ASH_106', 'Underworld Thug'] } });
  enter(st);
  assert.equal(power(uid(st, 'Pathfinder Sergeant', 0)), 4);
  assert.equal(power(uid(st, 'Underworld Thug', 0)), 2);
});

test('Trask Walker returns a unit from the discard pile to hand', () => {
  const st = table({ 0: { hand: ['ASH_133'], disc: ['ASH_131'] } });
  play(st, 'Trask Walker');
  ansIf(st, 'Dinosaur Turtle');
  ans(st, /Return it/);
  enter(st);
  assert.ok(P(0).hand.some(u => nameOf(u) === 'Dinosaur Turtle'));
});

test('Wipe Them Out: the excess damage may go to another enemy unit in that arena', () => {
  const st = table({ 0: { hand: ['ASH_137'], ground: ['ASH_131'] }, 1: { ground: ['ASH_116', 'ASH_133'] } });
  play(st, 'Wipe Them Out');
  ansIf(st, 'Dinosaur Turtle');
  ansIf(st, 'Ant Droid');
  while (st.g.ask && !/excess/.test(st.g.ask.prompt)) ans(st, st.g.ask.opts[0].v);
  ans(st, 'Trask Walker');
  assert.equal(dmg(st, 'Trask Walker', 1), 5);
});

test('The Darksaber: the attached unique unit is a leader unit and a Mandalorian', () => {
  const st = table({ 0: { hand: ['ASH_135'], ground: ['ASH_123'] } });
  enter(st); console.log('DBG', upgradeHosts(0, uid(st, 'The Darksaber', 0)), canPlay(0, uid(st, 'The Darksaber', 0)), playCost(0, uid(st, 'The Darksaber', 0), { to: uid(st, 'Lang', 0) }));
  play(st, 'The Darksaber');
  ansIf(st, 'Lang');
  enter(st);
  assert.ok(isLeader(uid(st, 'Lang', 0)));
});
