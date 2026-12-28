/**
 * ibh-test.js — Intro Battle: Hoth: the two fixed decks and the cards whose abilities are not a copy of a pattern
 * already tested. Run with `node set-tests.mjs ibh` (part of `npm test`).
 */
import assert from 'node:assert/strict';
import { listAbilities, idOf } from '../test-st.js';
import { REG, CARDS } from '../core.js';
import { enter, card, P, power } from '../test-st.js';
import { deckProblems, implemented, STARTERS } from '../data.js';
import { test, table, go, uid, play, attack, ans, ask, dmg } from '../test-kit.js';

/** Use the action ability whose label matches re (leader, unit or base) for the active seat. */
function useAb(st, re) {
  enter(st);
  const p = st.g.act;
  const a = listAbilities(p).find(x => re.test(x.label));
  assert.ok(a, `no ability ${re} (have: ${listAbilities(p).map(x => x.label).join(' / ')})`);
  return go(st, { t: 'ability', seat: p, id: a.id });
}
const passTurn = st => go(st, { t: 'pass', seat: st.g.act });
/** Put an IBH leader (by id) in seat p's leader zone: the table finds leaders by name, and Leia and Vader have several. */
const leader = (st, p, id) => { enter(st); st.g.code[st.g.P[p].lead] = id; return st; };
const baseDmg = (st, p) => { enter(st); return card(P(p).base).d; };
const setBase = (st, p, d) => { enter(st); card(P(p).base).d = d; return st; };
const handN = (st, p) => { enter(st); return P(p).hand.length; };
const exhausted = (st, name, p) => !!card(uid(st, name, p)).x;

// ---------------------------------------------------------------------------------------------
// The set and its decks
// ---------------------------------------------------------------------------------------------
const IBH = Object.values(CARDS).filter(d => d.id.startsWith('IBH_'));
test('every Intro Battle: Hoth card is written; both fixed decks pass the deck checks', () => {
  assert.equal(IBH.length, 104);
  assert.deepEqual(IBH.filter(d => !implemented(d.id)).map(d => d.n), []);
  for (const k of ['hothLeia', 'hothVader']) {
    const dk = STARTERS[k];
    assert.equal(Object.values(dk.deck).reduce((a, b) => a + b, 0), 50, k);
    assert.deepEqual(deckProblems(dk), [], k);
  }
});
test('a card printed again in the set shares the first printing\'s entry', () => {
  const A = REG.abil;
  for (const [a, b] of [['IBH_010', 'IBH_042'], ['IBH_024', 'IBH_006'], ['IBH_024', 'IBH_032'], ['IBH_015', 'IBH_051'], ['IBH_074', 'IBH_102'], ['IBH_062', 'IBH_100']]) {
    assert.ok(A[a] && A[a] === A[b], `${a} ${b}`);
    assert.equal(CARDS[a].text, CARDS[b].text);
  }
});

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
test('Leia Organa: the leader action heals 1 from a friendly unit; deployed, her On Attack heals 1 from two friendly units', () => {
  const st = leader(table({ 0: { leader: 'Leia Organa', ground: ['Hoth Trooper', 'Trench Defender'] }, 1: {} }), 0, 'IBH_001');
  card(uid(st, 'Hoth Trooper', 0)).d = 2; card(uid(st, 'Trench Defender', 0)).d = 2;
  useAb(st, /Heal 1 damage from a friendly unit/);
  ans(st, 'Hoth Trooper');
  assert.equal(dmg(st, 'Hoth Trooper', 0), 1);
  assert.equal(P(0).res.filter(u => card(u).x).length, 1, 'paid 1 resource');
  passTurn(st);
  const st2 = leader(table({ 0: { leader: 'Leia Organa', ground: ['Hoth Trooper', 'Trench Defender'] }, 1: {} }), 0, 'IBH_001');
  card(uid(st2, 'Hoth Trooper', 0)).d = 2; card(uid(st2, 'Trench Defender', 0)).d = 2;
  useAb(st2, /Deploy/); passTurn(st2);
  attack(st2, 'Leia Organa', 'base');
  ans(st2, 'Hoth Trooper');
  assert.ok(!/None/.test(st2.g.ask.opts.map(o => o.label).join()), 'the second unit is not optional');
  ans(st2, 'Trench Defender');
  assert.equal(dmg(st2, 'Hoth Trooper', 0), 1); assert.equal(dmg(st2, 'Trench Defender', 0), 1);
});
test('Darth Vader: the leader action deals 1 damage to a base; deployed, his On Attack deals 2 damage to a base', () => {
  const st = leader(table({ 0: { leader: 'Darth Vader' }, 1: {} }), 0, 'IBH_053');
  useAb(st, /Deal 1 damage to a base/);
  ans(st, /Ben's base/);
  assert.equal(baseDmg(st, 1), 1);
  passTurn(st);
  useAb(st, /Deploy/); passTurn(st);
  attack(st, 'Darth Vader', 'base');
  ans(st, /Ben's base/);
  assert.equal(baseDmg(st, 1), 1 + 2 + 3, 'On Attack 2, then 3 combat damage');
});

// ---------------------------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------------------------
test('Han Solo: Raid 2, and the defender gets -2/-0 for the attack', () => {
  const st = table({ 0: { ground: ['IBH_010'] }, 1: { ground: ['First Legion Trooper'] } });
  attack(st, 'Han Solo', 'First Legion Trooper');
  assert.equal(dmg(st, 'Han Solo', 0), 1, '3 power less 2');
  enter(st); assert.equal(P(1).ground.length, 0, '4 + 2 Raid defeats the 3/4');
});
test('R2-D2: On Attack exhausts an enemy ground unit that costs 4 or less, only with a Command unit', () => {
  const st = table({ 0: { ground: ['IBH_011', 'Tauntaun Mount'] }, 1: { ground: ['Snowtrooper'] } });
  attack(st, 'R2-D2', 'base');
  assert.ok(exhausted(st, 'Snowtrooper', 1));
  const st2 = table({ 0: { ground: ['IBH_011'] }, 1: { ground: ['Snowtrooper'] } });
  attack(st2, 'R2-D2', 'base');
  assert.ok(!exhausted(st2, 'Snowtrooper', 1), 'R2-D2 is no Command unit');
});
test('C-3PO draws with a Cunning unit; Admiral Piett draws on attack with an Aggression unit', () => {
  const st = table({ 0: { hand: ['IBH_019', 'IBH_019'], ground: ['Hoth Trooper'] }, 1: {} });
  play(st, 'C-3P0');
  assert.equal(handN(st, 0), 2, 'played one, drew one');
  const st2 = table({ 0: { hand: ['IBH_019'] }, 1: {} });
  play(st2, 'C-3P0');
  assert.equal(handN(st2, 0), 0);
  const st3 = table({ 0: { ground: ['IBH_060', 'Snowtrooper'] }, 1: {} });
  attack(st3, 'Admiral Piett', 'base');
  assert.equal(handN(st3, 0), 1);
});
test('Millennium Falcon: enters ready only if your base has more damage than the enemy base', () => {
  const st = setBase(table({ 0: { hand: ['IBH_031'] }, 1: {} }), 0, 3);
  play(st, 'Millennium Falcon');
  assert.ok(!exhausted(st, 'Millennium Falcon', 0));
  const st2 = table({ 0: { hand: ['IBH_031'] }, 1: {} });
  play(st2, 'Millennium Falcon');
  assert.ok(exhausted(st2, 'Millennium Falcon', 0));
});
test('General Rieekan: exhaust to attack with another Heroism unit, +2/+0', () => {
  const st = table({ 0: { ground: ['IBH_023', 'Hoth Trooper', 'Snowtrooper'] }, 1: {} });
  useAb(st, /another Heroism unit/);
  assert.ok(exhausted(st, 'General Rieekan', 0));
  assert.equal(baseDmg(st, 1), 4, 'Hoth Trooper (the only other Heroism unit) attacks for 2 + 2');
});
test('Hoth Lieutenant: may attack with another unit, +2/+0', () => {
  const st = table({ 0: { hand: ['IBH_064'], ground: ['Snowtrooper'] }, 1: {} });
  play(st, 'Hoth Lieutenant');
  ans(st, 'Yes');
  assert.equal(baseDmg(st, 1), 3);
  const st2 = table({ 0: { hand: ['IBH_064'], ground: ['Snowtrooper'] }, 1: {} });
  play(st2, 'Hoth Lieutenant'); ans(st2, 'No');
  assert.equal(baseDmg(st2, 1), 0);
});
test('Avenger: 1 damage to each other unit, friendly ones too', () => {
  const st = table({ 0: { hand: ['IBH_072'], ground: ['Snowtrooper'] }, 1: { ground: ['Evacuation Escort', 'Hoth Trooper'] } });
  play(st, 'Avenger');
  assert.equal(dmg(st, 'Snowtrooper', 0), 1); assert.equal(dmg(st, 'Hoth Trooper', 1), 1); assert.equal(dmg(st, 'Avenger', 0), 0);
});
test('Blizzard One: may defeat a non-leader ground unit with 3 or less remaining HP', () => {
  const st = table({ 0: { hand: ['IBH_099'] }, 1: { ground: ['Hoth Trooper', 'Trench Defender'] } });
  play(st, 'Blizzard One');
  assert.deepEqual(st.g.ask.opts.map(o => o.label).filter(l => l !== 'None').map(l => l.replace(/ .*/, '')), ['Hoth']);
  ans(st, /Hoth Trooper/);
  enter(st); assert.equal(P(1).ground.length, 1);
});
test('General Veers: with a Vigilance unit, 2 damage to the enemy base and heal 2 from yours', () => {
  const st = setBase(table({ 0: { hand: ['IBH_068'], ground: ['Snowtrooper Vanguard'] }, 1: {} }), 0, 5);
  play(st, 'General Veers');
  assert.equal(baseDmg(st, 1), 2); assert.equal(baseDmg(st, 0), 3);
  const st2 = table({ 0: { hand: ['IBH_068'] }, 1: {} });
  play(st2, 'General Veers');
  assert.equal(baseDmg(st2, 1), 0);
});
test('Admiral Ozzel: when defeated, the opponent discards a card of their choice; Tauntaun Mount heals your base', () => {
  const st = table({ 0: { ground: ['Hoth Trooper'], hand: ['Recovery', 'Watch This'] }, 1: { ground: ['IBH_082'] } });
  attack(st, 'Hoth Trooper', 'Admiral Ozzel');
  assert.equal(st.g.ask.seat, 0, 'the opponent of Ozzel\'s controller chooses');
  ans(st, 'Watch This');
  enter(st); assert.deepEqual(P(0).hand.map(u => CARDS[idOf(u)].n), ['Recovery']);
  const st2 = setBase(table({ 0: { ground: ['Tauntaun Mount'] }, 1: { ground: ['First Legion Trooper'] } }), 0, 4);
  attack(st2, 'Tauntaun Mount', 'First Legion Trooper');
  assert.equal(baseDmg(st2, 0), 2);
});
test('Ion Cannon and Imperial Deck Officer: exhaust for 3 damage to a space unit / heal 2 from a Villainy unit', () => {
  const st = table({ 0: { ground: ['Ion Cannon', 'Imperial Deck Officer'] }, 1: { space: ['Scouting TIE Fighter'], ground: ['Snowtrooper'] } });
  useAb(st, /space unit/);
  enter(st); assert.equal(P(1).space.length, 0);
  passTurn(st);
  card(uid(st, 'Snowtrooper', 1)).d = 2;
  useAb(st, /Villainy unit/);
  assert.equal(dmg(st, 'Snowtrooper', 1), 0, 'any Villainy unit, an enemy one too');
});
test('Rebellion Y-Wing: On Attack, 1 damage to a base of your choice', () => {
  const st = table({ 0: { space: ['IBH_024'] }, 1: {} });
  attack(st, 'Rebellion Y-Wing', 'base');
  ans(st, 'Your base');
  assert.equal(baseDmg(st, 0), 1); assert.equal(baseDmg(st, 1), 2);
});

// ---------------------------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------------------------
test('Watch This: returns a unit that costs 6 or less and exhausts each other enemy unit in its arena', () => {
  const st = table({ 0: { hand: ['Watch This'], ground: ['Hoth Trooper'] }, 1: { ground: ['Snowtrooper', 'First Legion Trooper'], space: ['Scouting TIE Fighter'] } });
  play(st, 'Watch This');
  ans(st, /Snowtrooper/);
  enter(st);
  assert.equal(P(1).hand.length, 1);
  assert.ok(exhausted(st, 'First Legion Trooper', 1)); assert.ok(!exhausted(st, 'Scouting TIE Fighter', 1)); assert.ok(!exhausted(st, 'Hoth Trooper', 0));
});
test('I\'ve Found Them: draw a unit of the top 3 and discard the others; with no unit, all 3 are discarded', () => {
  const st = table({ 0: { hand: ['IBH_009'], deck: ['Recovery', 'Hoth Trooper', 'Trench Defender', 'Watch This'] }, 1: {} });
  play(st, 'I\'ve Found Them');
  ans(st, /Trench Defender/);
  enter(st);
  assert.deepEqual(P(0).hand.map(u => CARDS[idOf(u)].n), ['Trench Defender']);
  assert.equal(P(0).disc.length, 3, 'two revealed cards and the event');
  const st2 = table({ 0: { hand: ['IBH_009'], deck: ['Recovery', 'Watch This', 'Recovery', 'Hoth Trooper'] }, 1: {} });
  play(st2, 'I\'ve Found Them');
  enter(st2); assert.equal(P(0).hand.length, 0); assert.equal(P(0).deck.length, 1);
});
test('You Have Failed Me: defeat a friendly unit, then ready a friendly unit with 5 or less power', () => {
  const st = table({ 0: { hand: ['You Have Failed Me'], ground: ['Snowtrooper', 'First Legion Trooper', 'Ground Assault AT-AT'] }, 1: {} });
  for (const n of ['First Legion Trooper', 'Ground Assault AT-AT']) card(uid(st, n, 0)).x = 1;
  play(st, 'You Have Failed Me');
  ans(st, /Snowtrooper/);
  ans(st, /First Legion Trooper/);
  assert.ok(!exhausted(st, 'First Legion Trooper', 0));
});
test('The Desolation of Hoth: defeats up to 2 enemy units that cost 3 or less', () => {
  const st = table({ 0: { hand: ['The Desolation of Hoth'] }, 1: { ground: ['Hoth Trooper', 'Trench Defender', 'Rogue Squadron Speeder'] } });
  play(st, 'The Desolation of Hoth');
  assert.ok(!st.g.ask.opts.some(o => /Rogue Squadron/.test(o.label)));
  ans(st, /Hoth Trooper/); ans(st, /Trench Defender/);
  enter(st); assert.equal(P(1).ground.length, 1);
});
test('I\'ll Cover For You: 1 damage to two different enemy units (both must be chosen)', () => {
  const st = table({ 0: { hand: ['IBH_005'] }, 1: { ground: ['Snowtrooper', 'First Legion Trooper'] } });
  play(st, 'I\'ll Cover For You');
  ans(st, /Snowtrooper/);
  assert.equal(ask(st), null, 'the last one is forced');
  assert.equal(dmg(st, 'Snowtrooper', 1), 1); assert.equal(dmg(st, 'First Legion Trooper', 1), 1);
});
test('I Want Proof, Not Leads: draw 2, then discard a card; Improvised Detonation attacks with +2/+0', () => {
  const st = table({ 0: { hand: ['IBH_074', 'Recovery'] }, 1: {} });
  play(st, 'I Want Proof, Not Leads');
  ans(st, /Recovery/);
  enter(st); assert.equal(P(0).hand.length, 2); assert.equal(P(0).disc.length, 2);
  const st2 = table({ 0: { hand: ['IBH_021'], ground: ['Hoth Trooper'] }, 1: {} });
  play(st2, 'Improvised Detonation');
  assert.equal(baseDmg(st2, 1), 4);
  assert.equal(power(uid(st2, 'Hoth Trooper', 0)), 2, 'the bonus lasts for the attack only');
});
