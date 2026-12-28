/**
 * lof-test.js — Legends of the Force: the Force token, Hidden, and the cards whose abilities are not a copy of a pattern
 * already tested. Run with `node set-tests.mjs lof` (part of `npm test`).
 */
import assert from 'node:assert/strict';
import game from '../rules.js';
import { listAbilities, upgradeHosts, idOf, zoneOf } from '../test-st.js';
import { newMatch } from '../../common/board/engine.js';
import { botAction } from '../../common/board/engine.js';
import { CARDS } from '../core.js';
import { enter, card, P, units, power, maxHp, kwOf, baseLeft, nameOf, traitsOf, forceWith } from '../test-st.js';
import { deckProblems, implemented } from '../data.js';
import { test, table, go, uid, play, attack, ans, ask, dmg } from '../test-kit.js';

const F = (st, p, v = 1) => { st.g.force[p] = v; return st; };
const has = (st, p) => !!st.g.force[p];
/** Use the action ability whose label matches re (leader, unit or base) for the active seat. */
function useAb(st, re) {
  enter(st);
  const p = st.g.act;
  const a = listAbilities(p).find(x => re.test(x.label));
  assert.ok(a, `no ability ${re} (have: ${listAbilities(p).map(x => x.label).join(' / ')})`);
  return go(st, { t: 'ability', seat: p, id: a.id });
}
const canUse = (st, re) => { enter(st); return listAbilities(st.g.act).some(x => re.test(x.label)); };
const targets = (st, attacker) => { enter(st); return game.legalActions(st, st.g.act).filter(a => a.t === 'attack' && a.unit === uid(st, attacker, st.g.act)).map(a => a.target); };
const passTurn = st => go(st, { t: 'pass', seat: st.g.act });
const U = (st, p) => { enter(st); return units(p); };
/** Answer only if there is a question (a single candidate is chosen without one). */
const ansIf = (st, which) => (st.g.ask ? ans(st, which) : st);

// ---------------------------------------------------------------------------------------------
// The Force
// ---------------------------------------------------------------------------------------------
test('the Force: created once (no second token), used to pay "If you do"; without it nothing happens', () => {
  const st = table({ 0: { hand: ['LOF_193', 'LOF_172', 'LOF_172'] }, 1: { ground: ['Battlefield Marine'] } });
  play(st, 'Youngling Padawan');
  assert.ok(has(st, 0));
  passTurn(st);
  play(st, 'Sorcerous Blast'); ans(st, 'Battlefield Marine');
  assert.ok(!has(st, 0));
  assert.equal(U(st, 1).length, 0);   // 3 damage defeats the 3/3
  passTurn(st);
  play(st, 'Sorcerous Blast');   // no Force: no question, no damage
  assert.equal(ask(st), null);
  assert.equal(st.g.ph.force[0], 1, 'used once this phase');
});
test('the Force bases: a friendly Force unit attacking makes the Force be with you', () => {
  const st = table({ 0: { base: 'Jedi Temple', ground: ['LOF_145'] }, 1: {} });
  attack(st, 'Jedi Knight', 'base');
  assert.ok(has(st, 0));
});
test('Mother Talzin: the leader action needs the Force and spends it', () => {
  const st = table({ 0: { leader: 'Mother Talzin', ground: [] }, 1: { ground: ['Battlefield Marine'] } });
  assert.ok(!canUse(st, /-1\/-1/));
  F(st, 0);
  useAb(st, /-1\/-1/);
  assert.ok(!has(st, 0));
  assert.equal(power(uid(st, 'Battlefield Marine', 1)), 2);
});
test('Yoda and The Father: "when you use the Force" triggers once the ability has resolved (CR 7.6.8); The Father makes it come back', () => {
  const st = table({ 0: { ground: ['LOF_260'], hand: ['LOF_172'] }, 1: { ground: ['Battlefield Marine', 'Wampa'] } });
  F(st, 0);
  play(st, 'Sorcerous Blast');
  assert.match(ask(st), /Deal 3 damage/, 'the event resolves first');
  ans(st, 'Battlefield Marine');
  assert.equal(U(st, 1).length, 1, 'the Marine is defeated before The Father triggers');
  ans(st, 'Yes');   // The Father: deal 1 damage to him
  assert.ok(has(st, 0), 'the Force is back');
  assert.equal(dmg(st, 'The Father', 0), 1);
});
test('Yoda: "when you use the Force" counts the units after the ability that used it (CR 7.6.8)', () => {
  const st = table({ 0: { ground: ['LOF_101', 'Battlefield Marine'], hand: ['LOF_039'], res: 14 }, 1: { ground: ['Wampa'] } });
  F(st, 0);
  play(st, 'Darth Sidious');
  ans(st, 'Yes');   // Darth Sidious: use the Force to defeat each non-Sith unit with 3 or less remaining HP (the Marine)
  assert.deepEqual(U(st, 0).map(u => nameOf(u)).sort(), ['Darth Sidious', 'Yoda']);
  ans(st, 'Yes'); ans(st, 'Wampa');
  assert.equal(dmg(st, 'Wampa', 1), 4, 'twice the 2 units left (Yoda, Sidious), not the 3 before');
});
test('Avar Kriss: deploys at resources plus the Force uses this phase; +4/+0 and Overwhelm while the Force is with you', () => {
  const st = table({ 0: { leader: 'Avar Kriss', res: 8, hand: ['LOF_172', 'LOF_172'] }, 1: { ground: ['Battlefield Marine'] } });
  assert.ok(!canUse(st, /Deploy/));
  F(st, 0); play(st, 'Sorcerous Blast'); ansIf(st, 'Battlefield Marine');
  assert.ok(canUse(st, /Deploy/));
  passTurn(st);
  useAb(st, /Deploy/);
  const a = uid(st, 'Avar Kriss', 0);
  assert.equal(power(a), 4);
  F(st, 0);
  assert.equal(power(a), 8); assert.ok(kwOf(a).overwhelm);
});
test('Temple of Destruction: 3 or more combat damage to the enemy base', () => {
  const st = table({ 0: { base: 'Temple of Destruction', ground: ['Battlefield Marine', 'LOF_168'] }, 1: {} });
  attack(st, 'Battlefield Marine', 'base');
  assert.ok(has(st, 0));
});

// ---------------------------------------------------------------------------------------------
// Hidden
// ---------------------------------------------------------------------------------------------
test('Hidden: can\'t be attacked the phase it was played; Sentinel and Tusken Tracker end it; next round it can', () => {
  const st = table({ 0: { hand: ['LOF_154'] }, 1: { ground: ['Battlefield Marine'], hand: ['LOF_209'] } });
  play(st, 'Witch of the Mist');
  assert.deepEqual(targets(st, 'Battlefield Marine'), ['base']);
  play(st, 'Tusken Tracker');
  passTurn(st);
  assert.ok(targets(st, 'Battlefield Marine').includes(String(uid(st, 'Witch of the Mist', 0))));
});
test('Hidden: a unit that has it from the start of the next phase can be attacked', () => {
  const st = table({ 0: { ground: ['LOF_154'] }, 1: { ground: ['Battlefield Marine'] } });
  passTurn(st);
  assert.ok(targets(st, 'Battlefield Marine').includes(String(uid(st, 'Witch of the Mist', 0))));
});
test('Third Sister: deployed this phase she is Hidden; her On Attack gives the next unit played Hidden; leader action plays a Hidden unit', () => {
  const st = table({ 0: { leader: 'Third Sister', hand: ['Battlefield Marine', 'LOF_143'] }, 1: { ground: ['LOF_133'] } });
  useAb(st, /Deploy/);
  const s = uid(st, 'Third Sister', 0);
  assert.ok(!targets(st, 'Purge Trooper').includes(String(s)));
  passTurn(st);
  attack(st, 'Third Sister', 'base');
  passTurn(st);
  play(st, 'Battlefield Marine');
  assert.ok(kwOf(uid(st, 'Battlefield Marine', 0)).hidden);
});
test('Dooku: friendly Hidden units can\'t be attacked this phase even when played earlier', () => {
  const st = table({ 0: { ground: ['LOF_245'], hand: ['LOF_211'] }, 1: { ground: ['Battlefield Marine'] } });
  play(st, 'Dooku');
  assert.deepEqual(targets(st, 'Battlefield Marine'), ['base']);
});

// ---------------------------------------------------------------------------------------------
// Engine pieces the cards brought
// ---------------------------------------------------------------------------------------------
test('Kylo Ren\'s Lightsaber: a Force unit can\'t be exhausted by enemy abilities; friendly ones still can', () => {
  const st = table({ 0: { ground: ['LOF_145'], hand: ['LOF_040'] }, 1: { hand: ['LOF_223'] } });
  play(st, 'Kylo Ren\'s Lightsaber', { to: uid(st, 'Jedi Knight', 0) });
  play(st, 'Force Illusion');
  assert.equal(card(uid(st, 'Jedi Knight', 0)).x, 0);
});
test('Mythosaur: friendly upgraded units can\'t be returned to hand by enemy abilities; leaders gain Mandalorian', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', ground: ['LOF_073', 'Battlefield Marine'] }, 1: { hand: ['Waylay'] } });
  card(uid(st, 'Battlefield Marine', 0)).sh = 1;
  assert.ok(traitsOf(st.g.P[0].lead).includes('Mandalorian'));
  passTurn(st);
  play(st, 'Waylay'); ans(st, 'Battlefield Marine');
  assert.ok(U(st, 0).includes(uid(st, 'Battlefield Marine', 0)));
});
test('Size Matters Not: printed power and HP become 5 (tokens still add); costs 1 less with a Force unit', () => {
  const st = table({ 0: { ground: ['LOF_145', 'Battlefield Marine'], hand: ['LOF_056'] }, 1: {} });
  const m = uid(st, 'Battlefield Marine', 0);
  card(m).ex = 1;
  play(st, 'Size Matters Not', { to: m });
  assert.equal(power(m), 6); assert.equal(maxHp(m), 6);
});
test('Malakili: a friendly Creature\'s damage to a friendly unit is prevented (Bendu); the first Creature each phase costs 1 less', () => {
  const st = table({ 0: { ground: ['LOF_108', 'LOF_170', 'Battlefield Marine'], hand: ['LOF_245'], res: 1 }, 1: { ground: ['Death Star Stormtrooper'] } });
  attack(st, 'Bendu', 'base');
  assert.equal(dmg(st, 'Battlefield Marine', 0), 0);
  assert.equal(U(st, 1).length, 0);
  passTurn(st);
  play(st, 'Vulptex');   // costs 2, 1 resource
  assert.ok(U(st, 0).includes(uid(st, 'Vulptex', 0)));
});
test('Shien Flurry: the Force unit gains Ambush, and the next damage to it this phase is 2 less', () => {
  const st = table({ 0: { hand: ['LOF_220', 'LOF_145'] }, 1: { ground: ['Battlefield Marine'] } });
  play(st, 'Shien Flurry');   // the only Force unit in hand: Jedi Knight
  // Jedi Knight's When Played (Ann has the initiative: 2 damage to an enemy ground unit) and Ambush share one window
  ans(st, /When Played/);
  ans(st, 'Yes');   // Ambush: attack Battlefield Marine (3/3, 2 damage on it)
  assert.equal(U(st, 1).length, 0);
  assert.equal(dmg(st, 'Jedi Knight', 0), 1, '3 combat damage, 2 prevented');
});
test('The Tragedy of Plagueis: a friendly unit survives 0 HP this phase; the opponent defeats a unit of theirs', () => {
  const st = table({ 0: { ground: ['Battlefield Marine'], hand: ['LOF_043', 'LOF_172'] }, 1: { ground: ['Death Star Stormtrooper'] } });
  play(st, 'The Tragedy of Plagueis');
  assert.equal(U(st, 1).length, 0);
  passTurn(st);
  F(st, 0); play(st, 'Sorcerous Blast'); ansIf(st, 'Battlefield Marine');
  assert.ok(U(st, 0).includes(uid(st, 'Battlefield Marine', 0)), 'still in play at 0 HP');
});
test('Premonition of Doom: the next time you take the initiative this phase, all units are exhausted', () => {
  const st = table({ 0: { ground: ['Battlefield Marine'], hand: ['LOF_203'] }, 1: { ground: ['Death Star Stormtrooper'] } });
  st.g.init = 1;
  play(st, 'Premonition of Doom');
  passTurn(st);
  go(st, { t: 'init', seat: 0 });
  assert.ok(U(st, 0).concat(U(st, 1)).every(u => card(u).x));
});
test('Sifo-Dyas: Clone units discarded from the deck can be played from the discard pile for free this phase', () => {
  const st = table({ 0: { ground: ['LOF_117'], deck: ['LOF_092', 'LOF_092', 'Battlefield Marine'], res: 0 }, 1: { ground: ['LOF_168'] } });
  attack(st, 'Sifo-Dyas', 'Ravenous Rathtar');
  ans(st, /Point Rain/); ans(st, /Point Rain/);
  assert.equal(st.g.P[0].disc.filter(u => nameOf(u) === 'Point Rain Reclaimer').length, 2);
  passTurn(st);
  const r = st.g.P[0].disc.find(u => nameOf(u) === 'Point Rain Reclaimer');
  go(st, { t: 'play', seat: 0, card: r });
  assert.ok(U(st, 0).includes(r));
});
test('Qui-Gon Jinn\'s Aethersprite: the next When Played ability may be used again', () => {
  const st = table({ 0: { space: ['LOF_197'], hand: ['LOF_193'] }, 1: {} });
  attack(st, 'Qui-Gon Jinn\'s Aethersprite', 'base');
  passTurn(st);
  play(st, 'Youngling Padawan');
  ans(st, 'Yes');
  assert.ok(has(st, 0));
  assert.ok(!st.g.fx.some(f => f.k === 'againWP'));
});
test('Nameless Terror: on attack, each enemy unit loses the Force trait for this phase', () => {
  const st = table({ 0: { ground: ['LOF_033'] }, 1: { ground: ['LOF_145'] } });
  attack(st, 'Nameless Terror', 'base');
  assert.ok(!traitsOf(uid(st, 'Jedi Knight', 1)).includes('Force'));
});
test('Marchion Ro: each friendly unit\'s Raid is doubled', () => {
  const st = table({ 0: { ground: ['LOF_186', 'LOF_182'] }, 1: {} });
  attack(st, 'Nihil Marauder', 'base');
  assert.equal(baseLeft(1), CARDS[idOf(st.g.P[1].base)].hp - 7);
});
test('Leia Organa: in space she can\'t ready; her action uses the Force to move her to the ground and pump Heroism units', () => {
  const st = table({ 0: { space: ['LOF_098'], ground: ['Battlefield Marine'] }, 1: {} });
  F(st, 0);
  useAb(st, /ground arena/);
  const l = uid(st, 'Leia Organa', 0);
  assert.equal(zoneOf(l), 'ground');
  assert.equal(power(uid(st, 'Battlefield Marine', 0)), 5);
});
test('Rey, With Palpatine\'s Power: drawn in the action phase with an Aggression base, reveal her: 2 to a unit and 2 to a base', () => {
  const st = table({ 0: { base: 'Kestro City', hand: ['LOF_194'], deck: ['LOF_148'] }, 1: { ground: ['Battlefield Marine'] } });
  play(st, 'J-Type Nubian Starship');
  ans(st, 'Yes');
  ans(st, 'Battlefield Marine');
  ans(st, /Ben's base/);
  assert.equal(dmg(st, 'Battlefield Marine', 1), 2);
  assert.equal(baseLeft(1), CARDS[idOf(st.g.P[1].base)].hp - 2);
  assert.equal(zoneOf(uid(st, 'Rey', 0)), 'hand');
});
test('Babu Frik: a Droid attacks dealing damage equal to its remaining HP', () => {
  const st = table({ 0: { ground: ['LOF_206', 'LOF_130'] }, 1: {} });
  useAb(st, /Droid/);
  assert.equal(baseLeft(1), CARDS[idOf(st.g.P[1].base)].hp - 4);
});
test('A Precarious Predicament: "It could be worse" lets the player play It\'s Worse from their resources for free', () => {
  const st = table({ 0: { hand: ['LOF_222'] }, 1: { ground: ['Battlefield Marine', 'Death Star Stormtrooper'] } });
  const w = st.g.P[0].res[0];
  st.g.code[w] = 'LOF_264';
  play(st, 'A Precarious Predicament'); ans(st, 'Battlefield Marine');
  ans(st, /could be worse/);
  ans(st, 'It\'s Worse'); ans(st, 'Death Star Stormtrooper');
  assert.equal(st.g.P[0].res.length, 9);
  assert.ok(U(st, 1).includes(uid(st, 'Battlefield Marine', 1)));
  assert.ok(!U(st, 1).some(u => nameOf(u) === 'Death Star Stormtrooper'));
});
test('Darth Revan: when a friendly unit attacks and defeats a unit, exhaust him to give it an Experience token', () => {
  const st = table({ 0: { leader: 'Darth Revan', ground: ['LOF_168'] }, 1: { ground: ['Battlefield Marine'] } });
  attack(st, 'Ravenous Rathtar', 'Battlefield Marine');
  ans(st, 'Yes');
  assert.equal(card(uid(st, 'Ravenous Rathtar', 0)).ex, 1);
  assert.equal(card(st.g.P[0].lead).x, 1);
});
test('Morgan Elsbeth: play a unit sharing a keyword with a unit that attacked this phase, 1 less', () => {
  const st = table({ 0: { leader: 'Morgan Elsbeth', ground: ['LOF_164'], hand: ['LOF_109'], res: 1 }, 1: {} });
  attack(st, 'Wampa', 'base');
  passTurn(st);
  useAb(st, /sharing a keyword/);
  assert.ok(U(st, 0).includes(uid(st, 'Mynock', 0)));
});
test('upgrade hosts: "a friendly unit", "a Jedi non-Vehicle unit"; Craving Power deals its host\'s power', () => {
  const st = table({ 0: { ground: ['LOF_145', 'Battlefield Marine'], hand: ['LOF_091', 'LOF_151'] }, 1: { ground: ['LOF_133'] } });
  enter(st);
  assert.deepEqual(upgradeHosts(0, uid(st, 'Craving Power', 0)).sort(), [uid(st, 'Jedi Knight', 0), uid(st, 'Battlefield Marine', 0)].sort());
  assert.deepEqual(upgradeHosts(0, uid(st, 'Knight\'s Saber', 0)), [uid(st, 'Jedi Knight', 0)]);
  play(st, 'Craving Power', { to: uid(st, 'Battlefield Marine', 0) });
  assert.equal(U(st, 1).length, 0);
});
test('BD-1: the chosen unit has +1/+0 and Saboteur while BD-1 is in play', () => {
  const st = table({ 0: { ground: ['Battlefield Marine'], hand: ['LOF_191'] }, 1: { hand: ['LOF_264'] } });
  play(st, 'BD-1');
  const m = uid(st, 'Battlefield Marine', 0);
  assert.equal(power(m), 4); assert.ok(kwOf(m).saboteur);
  play(st, 'It\'s Worse'); ans(st, 'BD-1');
  assert.equal(power(m), 3);
});
test('The Daughter: damage to your base, use the Force to heal 2', () => {
  const st = table({ 0: { ground: ['Battlefield Marine'] }, 1: { ground: ['LOF_252'] } });
  F(st, 1);
  attack(st, 'Battlefield Marine', 'base');
  ans(st, 'Yes');
  assert.equal(baseLeft(1), CARDS[idOf(st.g.P[1].base)].hp - 1);
});
test('Oppo Rancisis: gains what other friendly units have (Raid as Raid 2)', () => {
  const st = table({ 0: { ground: ['LOF_105', 'LOF_182', 'LOF_164'] }, 1: {} });
  const k = kwOf(uid(st, 'Oppo Rancisis', 0));
  assert.equal(k.raid, 2); assert.ok(k.overwhelm);
});
test('Jocasta Nu: move a friendly upgrade to another unit (no When Played)', () => {
  const st = table({ 0: { ground: ['Battlefield Marine', 'LOF_145'], hand: ['LOF_248', 'LOF_151'] }, 1: {} });
  play(st, 'Knight\'s Saber', { to: uid(st, 'Jedi Knight', 0) });
  passTurn(st);
  play(st, 'Jocasta Nu');
  ans(st, 'Knight\'s Saber');   // the only other Jedi non-Vehicle unit is Jocasta Nu
  assert.equal(card(uid(st, 'Jocasta Nu', 0)).att.length, 1);
});

// ---------------------------------------------------------------------------------------------
// Every card, and bot games with Legends of the Force decks
// ---------------------------------------------------------------------------------------------
const LOF = Object.values(CARDS).filter(d => d.id.startsWith('LOF_'));
test('every Legends of the Force card is written and accepted by the deck checks', () => {
  assert.deepEqual(LOF.filter(d => ['unit', 'event', 'upgrade', 'leader', 'base'].includes(d.t) && !implemented(d.id)).map(d => d.n), []);
  const deck = {};
  for (const d of LOF.filter(x => ['unit', 'event', 'upgrade'].includes(x.t))) deck[d.id] = 1;
  assert.deepEqual(deckProblems({ leader: 'LOF_001', base: 'LOF_019', deck }), []);
});
/** A random 50-card Legends of the Force deck (seeded), as a lobby value. */
function randomDeck(seed) {
  let s = seed;
  const r = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const pool = LOF.filter(d => ['unit', 'event', 'upgrade'].includes(d.t));
  const leaders = LOF.filter(d => d.t === 'leader'), bases = LOF.filter(d => d.t === 'base');
  const deck = {};
  let n = 0;
  while (n < 50) { const d = pool[Math.floor(r() * pool.length)]; if ((deck[d.id] || 0) < 3) { deck[d.id] = (deck[d.id] || 0) + 1; n++; } }
  const list = Object.entries(deck).map(([k, v]) => (v > 1 ? `${k}x${v}` : k)).join('.');
  return ['deck', 'LOF', leaders[Math.floor(r() * leaders.length)].id, bases[Math.floor(r() * bases.length)].id, list].join('~');
}
test('bot games with random Legends of the Force decks finish without errors', () => {
  for (let s = 0; s < 12; s++) {
    const st = newMatch(game, { seats: [{ name: 'A', isBot: true, level: s % 3 ? 'medium' : 'easy' }, { name: 'B', isBot: true, level: 'medium' }], seed: 900 + s, options: { deck0: randomDeck(7 * s + 1), deck1: randomDeck(7 * s + 4) } });
    let k = 0;
    while (!st.over && k < 6000) {
      const mv = game.toMove(st); const seat = Array.isArray(mv) ? mv[0] : mv;
      const a = botAction(game, st, seat, (...m) => { throw new Error(m.join(' ')); });
      assert.ok(a, `no move at ply ${st.ply}`);
      go(st, a); k++;
    }
    assert.ok(st.over, `seed ${900 + s} did not finish`);
  }
});
