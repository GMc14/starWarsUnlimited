/**
 * rules-test.js — the rules and the cards, checked on set-up tables, then bot matches between every deck.
 * Run with `npm test` (node rules-test.js && node render-test.js).
 */
import assert from 'node:assert/strict';
import game, { newPh, legalOf, secrets } from './rules.js';
import { newMatch, apply, replay, botAction, canUndo, check } from '../common/board/engine.js';
import { knownAt } from '../common/lib/known.js';
import { enter, card, P, units, power, remaining, maxHp, kwOf, baseLeft, newCard, CARDS, nameOf } from './core.js';
import * as data from './data.js';
import { encodeDeck, decodeDeck, deckProblems, parseSwuDb, STARTERS, SAMPLES, SAMPLE_KEYS, DECK_TILES, implemented } from './data.js';

let passed = 0, failed = 0, lastSt = null;
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY, 'i') : null;
function test(name, fn) {
  if (ONLY && !ONLY.test(name)) return;
  try { fn(); passed++; } catch (e) {
    failed++; console.error(`✗ ${name}\n  ${e.stack.split('\n').slice(0, 4).join('\n  ')}`);
    if (process.env.LOG && lastSt) console.error('  log: ' + lastSt.log.slice(-25).join('\n       '));
  }
}
const seats = [{ name: 'Ann' }, { name: 'Ben' }];
const id = (n, t) => { const d = Object.values(CARDS).find(c => c.n === n && (!t || c.t === t)); if (!d) throw new Error(`no card ${n}`); return d.id; };
const FILLER = id('Underworld Thug');

/**
 * A table set up by hand, in round 1 of the action phase with Ann (seat 0) to act and holding the initiative.
 * spec: { 0: { leader, base, ground, space, hand, deck, res (number of ready resources), disc }, 1: { … } }; cards by name
 * (or [name, type]); units come in ready.
 */
function table(spec = {}) {
  const st = newMatch(game, { seats, seed: 5, options: { deck0: 'luke', deck1: 'vader' } });
  lastSt = st;
  enter(st);
  const g = st.g;
  Object.assign(g, { ask: null, pend: null, snap: null, phase: 'action', step: 'act', round: 1, act: 0, init: 0, passed: [0, 0], prevPass: 0, claimed: 0, ph: newPh(), fx: [], mull: -1 });
  for (const p of [0, 1]) {
    const s = spec[p] || {}, z = g.p[p];
    for (const k of ['hand', 'ground', 'space', 'res', 'disc']) z[k] = [];
    const mk = (nm, zone) => { const u = newCard(Array.isArray(nm) ? id(...nm) : nm.startsWith('SOR_') ? nm : id(nm), p); g.c[u].z = zone; g.c[u].ent = 0; return u; };
    if (s.leader) { const u = mk([s.leader, 'leader'], 'lead'); z.lead = u; z.ldr = u; }
    if (s.base) { const u = mk([s.base, 'base'], 'base'); z.base = u; }
    for (const nm of s.ground || []) { const u = mk(nm, 'ground'); z.ground.push(u); }
    for (const nm of s.space || []) { const u = mk(nm, 'space'); z.space.push(u); }
    for (const nm of s.hand || []) z.hand.push(mk(nm, 'hand'));
    for (const nm of s.disc || []) z.disc.push(mk(nm, 'disc'));
    z.deck = []; for (const nm of s.deck || Array(10).fill(FILLER)) z.deck.unshift(mk(nm, 'deck'));   // listed top first; 10 Underworld Thugs by default
    for (let k = 0; k < (s.res ?? 10); k++) { const u = mk(FILLER, 'res'); z.res.push(u); }
  }
  return st;
}
const go = (st, a) => { const r = apply(game, st, a); assert.ok(r.ok, `${JSON.stringify(a)}: ${r.error}`); enter(st); return st; };
const uid = (st, name, p) => { enter(st); const g = st.g; const zs = p === undefined ? [0, 1] : [p]; for (const q of zs) for (const k of ['ground', 'space', 'hand', 'disc', 'res', 'deck']) { const u = g.p[q][k].find(x => nameOf(x) === name); if (u !== undefined) return u; } const l = zs.map(q => g.p[q].lead).find(x => x !== undefined && nameOf(x) === name); if (l !== undefined) return l; throw new Error(`${name} not found`); };
const play = (st, name, extra = {}) => go(st, { t: 'play', seat: st.g.act, card: uid(st, name, st.g.act), ...extra });
const attack = (st, name, target) => go(st, { t: 'attack', seat: st.g.act, unit: uid(st, name, st.g.act), target: target === 'base' ? 'base' : String(uid(st, target, 1 - st.g.act)) });
/** Answer the question: by an option's label (regex or string), or its value. */
function ans(st, which) {
  const q = st.g.ask; assert.ok(q, `no question (wanted ${which})`);
  const o = q.opts.find(x => (which instanceof RegExp ? which.test(x.label) : x.v === which || x.label === which));
  assert.ok(o, `no option ${which} in "${q.prompt}": ${q.opts.map(x => x.label).join(' / ')}`);
  return go(st, { t: 'ans', seat: q.seat, v: o.v });
}
const ask = st => st.g.ask && st.g.ask.prompt;
const dmg = (st, name, p) => card(uid(st, name, p)).d;

// ---------------------------------------------------------------------------------------------
// Setup and the round
// ---------------------------------------------------------------------------------------------
test('setup: flip, initiative, six cards, one mulligan each, two resources, round 1', () => {
  const st = newMatch(game, { seats, seed: 11, options: { deck0: 'luke', deck1: 'vader' } });
  const g = st.g;
  assert.match(g.ask.prompt, /won the flip/);
  const w = g.ask.seat;
  go(st, { t: 'ans', seat: w, v: 'sopp' });
  assert.equal(st.g.init, 1 - w);
  assert.equal(st.g.p[0].hand.length, 6); assert.equal(st.g.p[1].hand.length, 6);
  assert.equal(st.g.step, 'mull'); assert.equal(game.toMove(st), st.g.init);
  go(st, { t: 'mull', seat: st.g.init, yes: true });
  go(st, { t: 'mull', seat: 1 - st.g.init, yes: false });
  assert.equal(st.g.p[0].hand.length, 6);
  for (const p of [0, 1]) for (let k = 0; k < 2; k++) go(st, { t: 'res', seat: p, card: st.g.p[p].hand[0] });
  assert.equal(st.g.round, 1); assert.equal(st.g.phase, 'action'); assert.equal(st.g.act, st.g.init);
  assert.equal(st.g.p[0].res.length, 2); assert.ok(st.g.p[0].res.every(u => !st.g.c[u].x), 'starting resources are ready');
  assert.equal(st.g.p[0].hand.length, 4);
});

test('passing: two passes in a row end the action phase; regroup draws 2, resources 0 or 1, readies everything', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Battlefield Marine'], deck: ['Wing Leader', 'R2-D2', 'Yoda'] }, 1: { leader: 'Darth Vader', base: 'Command Center', deck: ['TIE/ln Fighter', 'Admiral Motti', 'AT-ST'] } });
  card(uid(st, 'Battlefield Marine')).x = 1;
  go(st, { t: 'pass', seat: 0 });
  assert.equal(st.g.act, 1);
  go(st, { t: 'pass', seat: 1 });
  assert.equal(st.g.phase, 'regroup');
  assert.equal(st.g.p[0].hand.length, 2); assert.equal(st.g.p[1].hand.length, 2);
  assert.equal(game.toMove(st), 0);
  go(st, { t: 'res', seat: 0, card: st.g.p[0].hand[0] });
  go(st, { t: 'res', seat: 1 });
  assert.equal(st.g.p[0].res.length, 11); assert.equal(st.g.p[1].res.length, 10);
  assert.equal(st.g.round, 2); assert.equal(card(uid(st, 'Battlefield Marine')).x, 0);
  assert.ok(st.g.p[0].res.every(u => !st.g.c[u].x), 'the new resource readies too');
});

test('a pass, then an action, then a pass does not end the phase', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower' }, 1: { leader: 'Darth Vader', base: 'Command Center', hand: ['TIE/ln Fighter'] } });
  go(st, { t: 'pass', seat: 0 });
  play(st, 'TIE/ln Fighter');
  assert.equal(st.g.act, 0);
  go(st, { t: 'pass', seat: 0 });
  assert.equal(st.g.phase, 'action');
  go(st, { t: 'pass', seat: 1 });
  assert.equal(st.g.phase, 'regroup');
});

test('taking the initiative: the taker passes for the phase, the other keeps acting, the taker goes first next round', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower' }, 1: { leader: 'Darth Vader', base: 'Command Center', hand: ['TIE/ln Fighter', 'Admiral Motti'] } });
  st.g.init = 1; st.g.act = 0;
  go(st, { t: 'init', seat: 0 });
  assert.equal(st.g.init, 0);
  assert.ok(!legalOf(st, 1).some(a => a.t === 'init'), 'only one player takes it each round');
  play(st, 'TIE/ln Fighter'); assert.equal(st.g.act, 1);
  play(st, 'Admiral Motti'); assert.equal(st.g.act, 1);
  go(st, { t: 'pass', seat: 1 });
  assert.equal(st.g.phase, 'regroup');
  go(st, { t: 'res', seat: 0 }); go(st, { t: 'res', seat: 1 });
  assert.equal(st.g.act, 0);
});

test('taking the initiative right after the opponent passes ends the action phase', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower' }, 1: { leader: 'Darth Vader', base: 'Command Center', hand: ['TIE/ln Fighter'] } });
  go(st, { t: 'pass', seat: 0 });
  go(st, { t: 'init', seat: 1 });
  assert.equal(st.g.phase, 'regroup'); assert.equal(st.g.init, 1);
});

test('an empty deck: each card not drawn deals 3 damage to the base', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', deck: ['R2-D2'] }, 1: { leader: 'Darth Vader', base: 'Command Center', deck: [] } });
  const b1 = baseLeft(1);
  go(st, { t: 'pass', seat: 0 }); go(st, { t: 'pass', seat: 1 });
  assert.equal(baseLeft(1), b1 - 6);
  assert.equal(st.g.p[0].hand.length, 1);
  assert.equal(baseLeft(0), 30 - 3);
});

// ---------------------------------------------------------------------------------------------
// Costs
// ---------------------------------------------------------------------------------------------
test('aspect penalty: 2 more for each aspect icon the leader and base do not cover', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['Saw Gerrera', 'Wolffe', 'Yoda', 'Bodhi Rook'], res: 5 }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  const legal = legalOf(st, 0).filter(a => a.t === 'play').map(a => nameOf(a.card));
  assert.ok(legal.includes('Yoda'), 'Yoda (3, Vigilance/Heroism) costs 3');
  assert.ok(legal.includes('Wolffe'), 'Wolffe (2, Aggression) costs 4');
  assert.ok(!legal.includes('Saw Gerrera'), 'Saw Gerrera (4, Aggression ×2) costs 8');
  assert.ok(legal.includes('Bodhi Rook'), 'Bodhi Rook (3, Cunning ×2): the base covers one Cunning, so 5');
  play(st, 'Bodhi Rook');
  assert.equal(st.g.p[0].res.filter(u => st.g.c[u].x).length, 5);
});

test('Del Meeko: events played by opponents cost 1 more', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['Repair'], res: 1 }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['Del Meeko'] } });
  assert.ok(!legalOf(st, 0).some(a => a.t === 'play'));
});

test('Saw Gerrera: an opponent deals 2 damage to their own base to play an event', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['Repair'], res: 3 }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['Saw Gerrera'] } });
  card(st.g.p[0].base).d = 5;
  play(st, 'Repair'); ans(st, /Your base/);
  assert.equal(card(st.g.p[0].base).d, 5 - 3 + 2);
});

// ---------------------------------------------------------------------------------------------
// Combat and keywords
// ---------------------------------------------------------------------------------------------
test('attack: both deal combat damage at once; a unit with no HP left is defeated; attacking exhausts', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Battlefield Marine', 'Consular Security Force'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['Death Star Stormtrooper', 'Admiral Motti'] } });
  attack(st, 'Battlefield Marine', 'Death Star Stormtrooper');
  assert.deepEqual(st.g.p[1].ground.map(nameOf), ['Admiral Motti']);
  assert.deepEqual(st.g.p[0].ground.map(nameOf), ['Consular Security Force'], 'the 3/3 Marine and the 3/1 Stormtrooper defeat each other');
  st.g.act = 0;
  attack(st, 'Consular Security Force', 'Admiral Motti');
  const m = uid(st, 'Consular Security Force');
  assert.equal(card(m).d, CARDS[id('Admiral Motti')].p); assert.equal(card(m).x, 1);
  assert.ok(!legalOf(st, 1).some(a => a.t === 'attack'));
});

test('attacking a base: the base takes the power; space units attack only space', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', space: ['Alliance X-Wing'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['AT-ST'] } });
  const ts = legalOf(st, 0).filter(a => a.t === 'attack').map(a => a.target);
  assert.deepEqual(ts, ['base']);
  attack(st, 'Alliance X-Wing', 'base');
  assert.equal(baseLeft(1), CARDS[id('Command Center')].hp - 2);
});

test('Sentinel: units in its arena must attack it; Saboteur ignores it and defeats Shield tokens', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Battlefield Marine', 'Rebel Pathfinder'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['Admiral Motti', 'Cell Block Guard'] } });
  const tsOf = n => legalOf(st, 0).filter(a => a.t === 'attack' && a.unit === uid(st, n)).map(a => (a.target === 'base' ? 'base' : nameOf(Number(a.target))));
  assert.deepEqual(tsOf('Battlefield Marine'), ['Cell Block Guard']);
  assert.ok(kwOf(uid(st, 'Rebel Pathfinder')).saboteur);
  assert.deepEqual(tsOf('Rebel Pathfinder').sort(), ['Admiral Motti', 'Cell Block Guard', 'base']);
  card(uid(st, 'Admiral Motti')).sh = 1;
  attack(st, 'Rebel Pathfinder', 'Admiral Motti');
  assert.equal(card(uid(st, 'Admiral Motti', 1)).sh, 0, 'Saboteur defeats the Shield before damage');
});

test('Shield tokens: one prevents all the damage of one hit and is gone', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Battlefield Marine'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['AT-ST'] } });
  const at = uid(st, 'AT-ST'); card(at).sh = 1;
  attack(st, 'Battlefield Marine', 'AT-ST');
  assert.equal(card(at).d, 0); assert.equal(card(at).sh, 0);
});

test('Overwhelm: excess damage goes to the base, but not when a Shield prevents it', () => {
  const st = table({ 0: { leader: 'Darth Vader', base: 'Command Center', ground: ['Wampa', 'AT-ST'] }, 1: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Death Star Stormtrooper', 'Rebel Pathfinder'] } });
  const b = baseLeft(1);
  attack(st, 'Wampa', 'Death Star Stormtrooper');
  assert.equal(baseLeft(1), b - (4 - 1));
  st.g.act = 0;
  const pf = uid(st, 'Rebel Pathfinder'); card(pf).sh = 1;
  const st2 = st;
  // AT-ST has no Overwhelm: give it one for this test through an Experience-free route: Wampa is exhausted, so check the rule on Wampa again next round
  card(uid(st2, 'Wampa')).x = 0;
  attack(st2, 'Wampa', 'Rebel Pathfinder');
  assert.equal(baseLeft(1), b - 3, 'the Shield prevented the damage, so there is no excess');
});

test('Raid and Grit: power while attacking, power per damage', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Volunteer Soldier', 'Baze Malbus'] }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  const vs = uid(st, 'Volunteer Soldier'), bz = uid(st, 'Baze Malbus');
  assert.equal(power(vs), 2);
  card(bz).d = 3;
  assert.equal(power(bz), CARDS[id('Baze Malbus')].p + 3);
  const b = baseLeft(1);
  attack(st, 'Volunteer Soldier', 'base');
  assert.equal(baseLeft(1), b - 3);
});

test('Restore: heals the attacker\'s base as it attacks', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', space: ['Restored ARC-170'] }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  card(st.g.p[0].base).d = 4;
  attack(st, 'Restored ARC-170', 'base');
  assert.equal(card(st.g.p[0].base).d, 3, 'Restore 1');
});

test('Ambush: played, it may ready and attack an enemy unit (never a base); with none it does nothing', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['Snowspeeder'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['AT-ST', 'Admiral Motti'] } });
  play(st, 'Snowspeeder');
  assert.match(ask(st), /Ambush/);
  ans(st, 'Yes');
  assert.ok(!st.g.ask.opts.some(o => o.v === 'base'));
  ans(st, 'Admiral Motti');
  assert.ok(!units(1).some(u => nameOf(u) === 'Admiral Motti'));
  const st2 = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['Snowspeeder'] }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  play(st2, 'Snowspeeder');
  assert.equal(st2.g.ask, null); assert.equal(card(uid(st2, 'Snowspeeder')).x, 1);
});

test('Shielded: the unit enters play with a Shield token', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['Wilderness Fighter', 'Consular Security Force'] }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  const shielded = Object.values(CARDS).find(d => d.t === 'unit' && /^Shielded/i.test(d.text));
  const st2 = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: [shielded.id] }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  go(st2, { t: 'play', seat: 0, card: st2.g.p[0].hand[0] });
  while (st2.g.ask) ans(st2, st2.g.ask.opts[st2.g.ask.opts.length - 1].v);
  assert.equal(card(units(0)[0]).sh, 1, `${shielded.n} comes in with a Shield`);
});

test('Experience tokens give +1/+1; units enter exhausted', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['Battlefield Marine'] }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  play(st, 'Battlefield Marine');
  const m = uid(st, 'Battlefield Marine');
  assert.equal(card(m).x, 1);
  card(m).ex = 2;
  assert.equal(power(m), 5); assert.equal(maxHp(m), 5);
});

test('upgrades: attach, add power and HP, go to the discard pile with the unit', () => {
  const st = table({ 0: { leader: 'Darth Vader', base: 'Command Center', hand: ['Academy Training'], ground: ['Admiral Motti'] }, 1: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['AT-ST'] } });
  const motti = uid(st, 'Admiral Motti');
  go(st, { t: 'play', seat: 0, card: uid(st, 'Academy Training'), to: motti });
  assert.equal(power(motti), CARDS[id('Admiral Motti')].p + 2);
  st.g.act = 0;
  attack(st, 'Admiral Motti', 'AT-ST');
  assert.equal(st.g.p[0].disc.map(nameOf).sort().join(), 'Academy Training,Admiral Motti');
});

// ---------------------------------------------------------------------------------------------
// Leaders and bases
// ---------------------------------------------------------------------------------------------
test('deploying a leader: an epic action at its resource count, once a game; defeated, it goes back exhausted', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', res: 5 }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['AT-ST'] } });
  const luke = st.g.p[0].lead;
  assert.ok(!legalOf(st, 0).some(a => a.t === 'ability' && a.id === `${luke}:e`), 'Luke needs 6 resources');
  st.g.p[0].res.push(newCard(FILLER, 0)); st.g.c[st.g.p[0].res[5]].z = 'res';
  go(st, { t: 'ability', seat: 0, id: `${luke}:e` });
  assert.ok(units(0).includes(luke)); assert.equal(card(luke).x, 0, 'deployed ready');
  st.g.act = 1;
  card(luke).d = remaining(luke) - 1; card(luke).sh = 0;
  attack(st, 'AT-ST', 'Luke Skywalker');
  assert.equal(st.g.p[0].lead, luke); assert.equal(card(luke).x, 1);
  assert.ok(!legalOf(st, 0).some(a => a.t === 'ability' && a.id === `${luke}:e`), 'a leader deploys only once');
});

test('Darth Vader (leader): after a Villainy card, 1 damage to a unit and 1 to a base', () => {
  const st = table({ 0: { leader: 'Darth Vader', base: 'Command Center', hand: ['Admiral Motti'], res: 4 }, 1: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Battlefield Marine'] } });
  play(st, 'Admiral Motti'); st.g.act = 0;
  const v = st.g.p[0].lead;
  go(st, { t: 'ability', seat: 0, id: `${v}:0` });
  ans(st, 'Battlefield Marine'); ans(st, /Ben's base/);
  assert.equal(dmg(st, 'Battlefield Marine', 1), 1); assert.equal(baseLeft(1), CARDS[id('Administrator\'s Tower')].hp - 1);
  assert.equal(card(v).x, 1);
});

test('Luke Skywalker (leader): a Shield to a Heroism unit played this phase', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['Battlefield Marine'] }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  play(st, 'Battlefield Marine'); st.g.act = 0;
  go(st, { t: 'ability', seat: 0, id: `${st.g.p[0].lead}:0` });
  assert.equal(card(uid(st, 'Battlefield Marine')).sh, 1);
});

test('base epic action: once a game (Jedha City gives -4/-0)', () => {
  const st = table({ 0: { leader: 'Boba Fett', base: 'Jedha City' }, 1: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['AT-ST'] } });
  const b = st.g.p[0].base;
  go(st, { t: 'ability', seat: 0, id: `${b}:e` });
  assert.equal(power(uid(st, 'AT-ST')), CARDS[id('AT-ST')].p - 4);
  st.g.act = 0;
  assert.ok(!legalOf(st, 0).some(a => a.t === 'ability' && a.id === `${b}:e`));
});

test('Chirrut Îmwe (unit side): not defeated for having no HP during the action phase, defeated in regroup', () => {
  const st = table({ 0: { leader: 'Chirrut Îmwe', base: 'Administrator\'s Tower', res: 5 }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['AT-ST'] } });
  const c = st.g.p[0].lead;
  go(st, { t: 'ability', seat: 0, id: `${c}:e` });
  card(c).sh = 0;
  attack(st, 'AT-ST', 'Chirrut Îmwe');
  assert.ok(units(0).includes(c), 'still in play');
  go(st, { t: 'pass', seat: 0 }); go(st, { t: 'pass', seat: 1 });
  assert.ok(!units(0).includes(c), 'defeated at the regroup phase');
});

// ---------------------------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------------------------
test('I Am Your Father: 7 damage, or the player who played it draws 3', () => {
  const st = table({ 0: { leader: 'Darth Vader', base: 'Command Center', hand: ['I Am Your Father'], deck: ['TIE/ln Fighter', 'AT-ST', 'Admiral Motti', 'Viper Probe Droid'] }, 1: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Consular Security Force'] } });
  play(st, 'I Am Your Father');
  assert.equal(st.g.ask.seat, 1);
  ans(st, /"No"/);
  assert.equal(st.g.p[0].hand.length, 3);
  const st2 = table({ 0: { leader: 'Darth Vader', base: 'Command Center', hand: ['I Am Your Father'] }, 1: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Consular Security Force'] } });
  play(st2, 'I Am Your Father'); ans(st2, /Take 7/);
  assert.equal(units(1).length, 0);
});

test('Relentless: the first event an opponent plays each round loses all abilities', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['Repair', 'Repair'] }, 1: { leader: 'Darth Vader', base: 'Command Center', space: ['Relentless'] } });
  card(st.g.p[0].base).d = 6;
  play(st, 'Repair');
  assert.equal(st.g.ask, null); assert.equal(card(st.g.p[0].base).d, 6);
  st.g.act = 0;
  play(st, 'Repair'); ans(st, /Your base/);
  assert.equal(card(st.g.p[0].base).d, 3);
});

test('Change of Heart: control of the unit until the regroup phase', () => {
  const st = table({ 0: { leader: 'Han Solo', base: 'Administrator\'s Tower', hand: ['Change of Heart'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['AT-ST'] } });
  play(st, 'Change of Heart');
  const at = uid(st, 'AT-ST'); assert.equal(card(at).ctrl, 0);
  go(st, { t: 'pass', seat: 1 }); go(st, { t: 'pass', seat: 0 });
  assert.equal(card(at).ctrl, 1); assert.ok(units(1).includes(at));
});

test('Sneak Attack: the unit enters ready, costs 3 less, and is defeated at the start of the regroup phase', () => {
  const st = table({ 0: { leader: 'Han Solo', base: 'Administrator\'s Tower', hand: ['Sneak Attack', 'Bodhi Rook'], res: 4 }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  play(st, 'Sneak Attack');
  const b = uid(st, 'Bodhi Rook', 0); assert.equal(card(b).x, 0);
  assert.equal(st.g.p[0].res.filter(u => st.g.c[u].x).length, 2, 'Sneak Attack 2, Bodhi Rook 3 - 3');
  go(st, { t: 'pass', seat: 1 }); go(st, { t: 'pass', seat: 0 });
  assert.ok(!units(0).includes(b));
});

test('Millennium Falcon: enters ready; as cards ready in the regroup phase, pay 1 or return her to hand', () => {
  const st = table({ 0: { leader: 'Han Solo', base: 'Administrator\'s Tower', hand: ['Millennium Falcon'], res: 3 }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  play(st, 'Millennium Falcon');
  const f = uid(st, 'Millennium Falcon'); assert.equal(card(f).x, 0);
  go(st, { t: 'pass', seat: 1 }); go(st, { t: 'pass', seat: 0 });
  go(st, { t: 'res', seat: 0 }); go(st, { t: 'res', seat: 1 });
  assert.equal(st.g.ask, null, 'no ready resource before the ready step: she goes back to hand');
  assert.ok(st.g.p[0].hand.includes(f));
  const st2 = table({ 0: { leader: 'Han Solo', base: 'Administrator\'s Tower', hand: ['Millennium Falcon'], res: 4 }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  play(st2, 'Millennium Falcon');
  go(st2, { t: 'pass', seat: 1 }); go(st2, { t: 'pass', seat: 0 });
  go(st2, { t: 'res', seat: 0 }); go(st2, { t: 'res', seat: 1 });
  ans(st2, 'Pay 1');
  assert.ok(units(0).some(u => nameOf(u) === 'Millennium Falcon'));
  assert.ok(st2.g.p[0].res.every(u => !st2.g.c[u].x), 'paid before the ready step: every resource readies');
});

test('triggers of both players at once: the active player chooses whose resolve first (CR 7.6.10)', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['General Krell', 'Battlefield Marine'], deck: ['R2-D2'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['AT-ST', 'Gideon Hask'] } });
  st.g.act = 1;
  attack(st, 'AT-ST', 'Battlefield Marine');
  assert.equal(st.g.ask.seat, 1, 'Ben is the active player');
  assert.match(ask(st), /whose resolve first/);
  ans(st, /Ann's first/);
  assert.match(ask(st), /General Krell/, 'Ann\'s Krell resolves before Ben\'s Gideon Hask'); ans(st, 'Yes');
  assert.equal(st.g.p[0].hand.length, 1);
});

test('two of one player\'s triggers at once: they choose which resolves next', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['General Krell', 'Agent Kallus', 'R2-D2'], deck: ['Battlefield Marine', 'Alliance X-Wing'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['AT-ST'] } });
  st.g.act = 1;
  attack(st, 'AT-ST', 'R2-D2');
  assert.equal(st.g.ask.seat, 0);
  assert.match(ask(st), /which resolves next/);
  assert.deepEqual(st.g.ask.opts.map(o => o.label), ['R2-D2: draw a card (General Krell)', 'Agent Kallus']);
  ans(st, 'Agent Kallus');
  assert.match(ask(st), /Agent Kallus: draw/); ans(st, 'Yes');
  assert.match(ask(st), /General Krell/); ans(st, 'Yes');
  assert.equal(st.g.p[0].hand.length, 2);
});

test('General Krell: another friendly unit defeated, you may draw', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['General Krell', 'Battlefield Marine'], deck: ['R2-D2'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['AT-ST'] } });
  st.g.act = 1;
  attack(st, 'AT-ST', 'Battlefield Marine');
  assert.match(ask(st), /General Krell/); ans(st, 'Yes');
  assert.equal(st.g.p[0].hand.length, 1);
});

test('General Krell: units defeated at the same moment as Krell still draw (Forceteki: a gained When Defeated)', () => {
  const st = table({ 0: { leader: 'Darth Vader', base: 'Command Center', hand: ['Superlaser Blast'], res: 12 }, 1: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['General Krell', 'Battlefield Marine', 'R2-D2'], deck: ['Alliance X-Wing', 'Alliance X-Wing'] } });
  play(st, 'Superlaser Blast');
  let draws = 0;
  for (let k = 0; k < 6 && st.g.ask; k++) {
    if (/General Krell\): draw/.test(ask(st))) { draws++; ans(st, 'Yes'); } else ans(st, st.g.ask.opts[0].v);
  }
  assert.equal(draws, 2, 'the Marine and R2-D2 each draw; Krell himself does not');
  assert.equal(st.g.p[1].hand.length, 2);
});

test('General Krell: defeated alone, no draw', () => {
  const st = table({ 0: { leader: 'Darth Vader', base: 'Command Center', ground: ['AT-ST'] }, 1: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['General Krell'] } });
  card(uid(st, 'General Krell', 1)).d = 3;
  attack(st, 'AT-ST', 'General Krell');
  assert.equal(st.g.ask, null);
  assert.equal(st.g.p[1].hand.length, 0);
});

test('Smoke and Cinders: both players choose, then both discard at once (Forceteki DiscardCardsFromHandSystem)', () => {
  const st = table({ 0: { leader: 'Sabine Wren', base: 'Command Center', hand: ['Smoke and Cinders', 'R2-D2', 'Alliance X-Wing', 'Battlefield Marine', 'Wampa'] }, 1: { leader: 'Darth Vader', base: 'Command Center', hand: ['AT-ST', 'Admiral Motti', 'TIE/ln Fighter', 'Gideon Hask'] } });
  play(st, 'Smoke and Cinders');
  for (let k = 0; k < 6 && st.g.ask && st.g.ask.seat === 0; k++) ans(st, st.g.ask.opts[0].v);
  assert.equal(st.g.ask && st.g.ask.seat, 1, 'Ben chooses next');
  assert.equal(st.g.p[0].hand.length, 4, 'Ann has not discarded yet');
  for (let k = 0; k < 6 && st.g.ask; k++) ans(st, st.g.ask.opts[0].v);
  assert.equal(st.g.p[0].hand.length, 2); assert.equal(st.g.p[1].hand.length, 2);
});

test('Superlaser Technician: defeated, it may go into play as a ready resource', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['AT-ST'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['Superlaser Technician'], res: 3 } });
  attack(st, 'AT-ST', 'Superlaser Technician');
  ans(st, 'Yes');
  assert.equal(st.g.p[1].res.length, 4); assert.equal(card(st.g.p[1].res[3]).x, 0);
});

test('Traitorous: take control of a unit that costs 3 or less; it goes back when Traitorous leaves', () => {
  const st = table({ 0: { leader: 'Darth Vader', base: 'Command Center', hand: ['Traitorous', 'Confiscate'] }, 1: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Battlefield Marine'] } });
  const m = uid(st, 'Battlefield Marine');
  go(st, { t: 'play', seat: 0, card: uid(st, 'Traitorous'), to: m });
  assert.equal(card(m).ctrl, 0);
  st.g.act = 0;
  play(st, 'Confiscate');
  assert.equal(card(m).ctrl, 1); assert.ok(units(1).includes(m));
});

test('Han Solo (leader): resource a card from hand, ready; a resource is defeated at the start of the next action phase', () => {
  const st = table({ 0: { leader: 'Han Solo', base: 'Administrator\'s Tower', hand: ['R2-D2'], res: 2 }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  go(st, { t: 'ability', seat: 0, id: `${st.g.p[0].lead}:0` });
  assert.equal(st.g.p[0].res.length, 3);
  go(st, { t: 'pass', seat: 1 }); go(st, { t: 'pass', seat: 0 });
  go(st, { t: 'res', seat: 0 }); go(st, { t: 'res', seat: 1 });
  if (st.g.ask) ans(st, st.g.ask.opts[0].v);
  assert.equal(st.g.p[0].res.length, 2);
});

test('Avenger: the opponent chooses one of their non-leader units to defeat', () => {
  const st = table({ 0: { leader: 'Darth Vader', base: 'Command Center', hand: ['Avenger'], res: 11 }, 1: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Battlefield Marine', 'Consular Security Force'] } });
  play(st, 'Avenger');
  assert.equal(st.g.ask.seat, 1);
  ans(st, 'Battlefield Marine');
  assert.deepEqual(units(1).map(nameOf), ['Consular Security Force']);
});

test('Vanquish defeats a non-leader unit; Waylay returns one to hand', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['Vanquish', 'Waylay'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['AT-ST', 'Admiral Motti'] } });
  play(st, 'Vanquish'); ans(st, 'AT-ST');
  st.g.act = 0;
  play(st, 'Waylay');
  assert.ok(st.g.p[1].hand.some(u => nameOf(u) === 'Admiral Motti'));
});

test('one trigger window: When Played, Ambush and other cards\' reactions are ordered by their player (Forceteki AmbushAbility)', () => {
  const st = table({ 0: { leader: 'Darth Vader', base: 'Command Center', ground: ['Colonel Yularen'], hand: ['Rogue Squadron Skirmisher'], disc: ['Admiral Motti'] }, 1: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['Battlefield Marine'] } });
  card(st.g.p[0].base).d = 5;
  play(st, 'Rogue Squadron Skirmisher');
  const q = st.g.ask;
  assert.equal(q.seat, 0);
  assert.deepEqual(q.opts.map(o => o.label), ['Rogue Squadron Skirmisher: When Played', 'Colonel Yularen', 'Rogue Squadron Skirmisher: Ambush']);
  ans(st, 'Rogue Squadron Skirmisher: Ambush');              // Ambush first, before the When Played
  ans(st, 'Colonel Yularen');
  assert.match(ask(st), /Ambush/, 'Ambush resolves first');
  assert.ok(st.g.p[0].disc.some(u => nameOf(u) === 'Admiral Motti'), 'the When Played has not resolved yet');
});

test('one trigger window: On Attack and the defender\'s When Attacked; the active player chooses whose resolve first', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['SOR_056'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['SOR_196'] } });
  card(uid(st, 'Chewbacca', 1)).x = 1;
  attack(st, 'Bendu', 'Chewbacca');
  assert.equal(st.g.ask.seat, 0);
  assert.deepEqual(st.g.ask.opts.map(o => o.label), ['Yours first', "Ben's first"]);
  ans(st, "Ben's first");
  const i = st.log.findIndex(l => /Chewbacca readies/.test(l));
  assert.ok(i >= 0, 'Chewbacca readied');
});

// ---------------------------------------------------------------------------------------------
// Takebacks and lasting peeks (common/board/engine.js undo, common/lib/known.js)
// ---------------------------------------------------------------------------------------------
test('takebacks: a move that showed nothing comes back exactly; one that showed a hidden card cannot', () => {
  const st = newMatch(game, { seats, seed: 5, options: { deck0: 'luke', deck1: 'vader' } });
  let undone = 0, blocked = 0;
  for (let k = 0; k < 120 && !st.over && (!undone || !blocked); k++) {
    const s = [].concat(game.toMove(st))[0];
    const before = JSON.stringify(st.g);
    const a = botAction(game, st, s);
    go(st, a);
    if (!undone && a.t === 'play' && canUndo(game, st, s)) {
      go(st, { t: 'undo', seat: s });
      assert.equal(JSON.stringify(st.g), before, 'the takeback restores the table');
      undone++; go(st, a);
    } else if (!blocked && st.showed && !st.history.at(-1).drew) {
      assert.equal(canUndo(game, st, s), false);
      assert.notEqual(check(game, st, { t: 'undo', seat: s }), null);
      blocked++;
    }
  }
  assert.equal(undone, 1); assert.equal(blocked, 1);
});

test('Viper Probe Droid: the cards seen in a hand stay known while they stay there; the look cannot be taken back', () => {
  const st = table({ 0: { leader: 'Darth Vader', base: 'Command Center', hand: ['Viper Probe Droid'] }, 1: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['Battlefield Marine', 'Waylay'] } });
  const marine = uid(st, 'Battlefield Marine', 1), waylay = uid(st, 'Waylay', 1);
  play(st, 'Viper Probe Droid');
  assert.deepEqual(knownAt(st.g, 0, 'hand:1').sort(), [marine, waylay].sort());
  assert.deepEqual(knownAt(st.g, 1, 'hand:1'), []);
  assert.ok(st.log.some(l => /sees .*Battlefield Marine/.test(l) && /Waylay/.test(l)), 'the log names what was seen');
  assert.ok(st.showed); assert.equal(canUndo(game, st, 0), false);
  // later turns: still known while in the hand; the one played is hidden again (gone from the hand)
  play(st, 'Battlefield Marine');
  assert.deepEqual(knownAt(st.g, 0, 'hand:1'), [waylay]);
});

test('a unit returned to its owner\'s hand stays known to the other player until it leaves the hand', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['Waylay'] }, 1: { leader: 'Darth Vader', base: 'Command Center', ground: ['Admiral Motti'] } });
  const motti = uid(st, 'Admiral Motti', 1);
  play(st, 'Waylay');   // the only target
  assert.deepEqual(knownAt(st.g, 0, 'hand:1'), [motti]);
  play(st, 'Admiral Motti');
  assert.equal(st.g.known, undefined, 'played: nothing hidden is known any more');
});

test('a base at 0 HP ends the game: the other player wins', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', ground: ['AT-ST'] }, 1: { leader: 'Darth Vader', base: 'Command Center' } });
  card(st.g.p[1].base).d = CARDS[id('Command Center')].hp - 1;
  attack(st, 'AT-ST', 'base');
  assert.ok(st.over); assert.deepEqual(st.outcome.winners || game.outcome(st).winners, [0]);
});

// ---------------------------------------------------------------------------------------------
// Decks
// ---------------------------------------------------------------------------------------------
test('the starter and sample decks are legal and complete', () => {
  for (const [k, d] of Object.entries({ ...STARTERS, ...SAMPLES })) assert.deepEqual(deckProblems(d), [], k);
  assert.equal(DECK_TILES.length, SAMPLE_KEYS.length);
  for (const t of DECK_TILES) assert.ok(t.hint && t.title && t.detail, t.value);
});

test('every Spark of Rebellion card is written', () => {
  const missing = Object.values(CARDS).filter(d => ['unit', 'event', 'upgrade', 'leader', 'base'].includes(d.t) && !implemented(d.id));
  assert.deepEqual(missing.map(d => d.n), []);
});

test('deck import: SWU-DB JSON, checks, and the lobby value round trip', () => {
  const json = JSON.stringify({ metadata: { name: 'Test deck' }, leader: { id: 'SOR_005', count: 1 }, base: { id: 'SOR_29', count: 1 }, deck: Object.entries(STARTERS.luke.deck).map(([i, count]) => ({ id: i, count })), sideboard: [] });
  const d = parseSwuDb(json);
  assert.equal(d.base, 'SOR_029'); assert.deepEqual(deckProblems(d), []);
  const v = encodeDeck(d);
  assert.ok(!/[.#$[\]/]/.test(v.replace(/\./g, '')) && !v.includes('/'));
  assert.deepEqual(decodeDeck(v), d);
  const st = newMatch(game, { seats, seed: 3, options: { deck0: v, deck1: 'vader' } });
  assert.equal(nameOf(st.g.p[0].ldr), 'Luke Skywalker');
  assert.match(parseSwuDb('nope').error, /JSON/);
  const bad = { ...d, deck: { ...d.deck, SOR_046: 4, SHD_010: 1 } };
  const probs = deckProblems(bad).join(' ');
  assert.match(probs, /4 copies/); assert.match(probs, /SHD_010/);
  assert.match(deckProblems({ ...d, deck: { SOR_046: 3 } }).join(' '), /at least 50/);
});

{
  const { guessesMd } = await import('./guesses.mjs');
  const { readFileSync } = await import('node:fs');
  test('GUESSES.md is written from GUESSES (node guesses.mjs); every guess names Forceteki\'s code', () => {
    assert.equal(readFileSync(new URL('./GUESSES.md', import.meta.url), 'utf8'), guessesMd());
    for (const g of data.GUESSES) { assert.ok(g.teki && g.what && g.why && g.lookUp, g.what); for (const c of g.cards || []) assert.ok(CARDS[c], c); }
  });
}

test('secrets: a seat sees its own hand only', () => {
  const st = table({ 0: { leader: 'Luke Skywalker', base: 'Administrator\'s Tower', hand: ['R2-D2'] }, 1: { leader: 'Darth Vader', base: 'Command Center', hand: ['AT-ST'] } });
  assert.deepEqual(secrets(st, 0).Hand, ['R2-D2']); assert.deepEqual(secrets(st, 1).Hand, ['AT-ST']);
});

// ---------------------------------------------------------------------------------------------
// Bot matches: every deck against every other; replay gives the same game
// ---------------------------------------------------------------------------------------------
function botGame(d0, d1, seed, levels = ['medium', 'medium']) {
  const st = newMatch(game, { seats: [{ name: 'A', isBot: true, level: levels[0] }, { name: 'B', isBot: true, level: levels[1] }], seed, options: { deck0: d0, deck1: d1 } });
  let k = 0;
  while (!st.over && k < 5000) {
    const mv = game.toMove(st); const seat = Array.isArray(mv) ? mv[0] : mv;
    const a = botAction(game, st, seat, (...m) => { throw new Error(m.join(' ')); });
    assert.ok(a, `no move at ply ${st.ply}`);
    go(st, a); k++;
  }
  assert.ok(st.over, `${d0} vs ${d1} (seed ${seed}) did not finish`);
  return st;
}
const rates = {};
test('bot matches: every deck pairing finishes; replaying the moves gives the same game', () => {
  const keys = SAMPLE_KEYS;
  let seed = 1;
  for (const a of keys) for (const b of keys) {
    if (a === b) continue;
    for (let r = 0; r < 2; r++) {
      const st = botGame(a, b, seed++);
      const w = st.g.winner;
      for (const [k, s] of [[a, 0], [b, 1]]) { rates[k] = rates[k] || [0, 0]; rates[k][1]++; if (w === s) rates[k][0]++; }
      if (seed === 3) {
        const again = replay(game, { seats: st.seats, seed: st.seed, options: st.options }, st.history.map(h => h.a));
        assert.deepEqual(again.g.p, st.g.p); assert.deepEqual(again.log, st.log);
      }
    }
  }
});
test('easy bots and random decks finish too', () => {
  for (let s = 0; s < 6; s++) botGame(SAMPLE_KEYS[s % 5], SAMPLE_KEYS[(s + 2) % 5], 500 + s, ['easy', 'medium']);
});

console.log(`${passed} passed, ${failed} failed`);
console.log('bot win rates (medium vs medium, information only):', Object.entries(rates).map(([k, [w, n]]) => `${k} ${w}/${n}`).join(', '));
if (failed) process.exit(1);
