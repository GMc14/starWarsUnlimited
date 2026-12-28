/**
 * jtl-test.js — Jump to Lightspeed: the mechanics it brings to the engine (Piloting, Pilot leaders, the X-Wing and TIE
 * Fighter tokens, indirect damage, leader arenas, its deck rules) and its cards. Run alone: node set-tests.mjs jtl
 */
import assert from 'node:assert/strict';
import { test, table, go, uid, play, attack, ans, ask, dmg } from '../test-kit.js';
import { CARDS } from '../core.js';
import { card, isUnit, power, kwOf, pilotsOn, isToken, units, readyRes, newCard, idOf, zoneOf, ownerOf, ctrlOf, setDown } from '../test-st.js';
import { legalOf } from '../rules.js';
import { playCost, aspectPenalty, noMulligan } from '../test-st.js';
import { REG } from '../core.js';
import { deckProblems, implemented } from '../data.js';

const lead = (st, p = 0) => st.g.P[p].lead;
/** Give seat p this leader (or base) by card id: names like Darth Vader match an older printing first. */
const setLeader = (st, p, id) => { const u = newCard(id, p); setDown(u, p, 'lead'); st.g.P[p].lead = u; st.g.P[p].ldr = u; return u; };
const setBase = (st, p, id) => { const u = newCard(id, p); setDown(u, p, 'base'); st.g.P[p].base = u; return u; };
/** The printed cost of a card without the aspect penalty of the test table's leader and base. */
const base = (st, name, o = {}) => playCost(0, uid(st, name, 0), o) - aspectPenalty(0, uid(st, name, 0), o);
const ability = (st, u, i) => go(st, { t: 'ability', seat: st.g.act, id: `${u}:${i}` });
const pilotOn = (st, pilot, hostName) => go(st, { t: 'play', seat: st.g.act, card: uid(st, pilot, st.g.act), to: uid(st, hostName), pilot: 1 });
const tokens = (st, p, name) => units(p).filter(u => isToken(u) && CARDS[idOf(u)].n === name).length;
/** A card anywhere (attached upgrades too), by name. */
const find = (st, name) => Number(Object.keys(st.g.code).find(k => idOf(k) === name || (CARDS[idOf(k)] && CARDS[idOf(k)].n === name)));
/** Both seats pass; answer the regroup questions with the first option and keep no resource, up to round 2's action phase. */
function nextRound(st) {
  pass(st); pass(st);
  for (let k = 0; k < 50 && !(st.g.step === 'act' && !st.g.ask); k++) { if (st.g.ask) ans(st, st.g.ask.opts[0].v); else if (st.g.step === 'rres') go(st, { t: 'res', seat: st.g.rseat }); else break; }
}
const pass = st => go(st, { t: 'pass', seat: st.g.act });

// ---------------------------------------------------------------------------------------------
// Card data and deck rules
// ---------------------------------------------------------------------------------------------
test('every Jump to Lightspeed card is written', () => {
  const left = Object.values(CARDS).filter(d => d.id.startsWith('JTL_') && ['unit', 'event', 'upgrade', 'leader', 'base'].includes(d.t) && !implemented(d.id));
  assert.deepEqual(left.map(d => d.id), []);
});
test('deck rules: Data Vault needs 60 cards; Swarming Vulture Droid may have 15 copies', () => {
  const deck = { 'SOR_046': 3 };
  for (const d of Object.values(CARDS).filter(x => x.t === 'unit' && x.id.startsWith('SOR_') && !x.u).slice(0, 17)) deck[d.id] = 3;
  const n = Object.values(deck).reduce((a, b) => a + b, 0);
  assert.ok(n >= 50 && n < 60, `test deck of ${n}`);
  assert.deepEqual(deckProblems({ leader: 'SOR_010', base: 'SOR_022', deck }), []);
  assert.ok(deckProblems({ leader: 'SOR_010', base: 'JTL_024', deck }).some(m => /at least 60/.test(m)));
  assert.deepEqual(deckProblems({ leader: 'SOR_010', base: 'SOR_022', deck: { ...deck, JTL_256: 15 } }), []);
  assert.ok(deckProblems({ leader: 'SOR_010', base: 'SOR_022', deck: { ...deck, JTL_256: 16 } }).some(m => /at most 15/.test(m)));
});

// ---------------------------------------------------------------------------------------------
// Piloting
// ---------------------------------------------------------------------------------------------
test('Piloting: a Pilot unit plays as an upgrade on a friendly Vehicle for its Piloting cost; only one Pilot per Vehicle', () => {
  const st = table({ 0: { space: ['Red Squadron Y-Wing'], hand: ['Interceptor Ace', 'Interceptor Ace'] } });
  const y = uid(st, 'Red Squadron Y-Wing'), [a1, a2] = st.g.P[0].hand;
  assert.ok(legalOf(st, 0).some(x => x.t === 'play' && x.card === a1 && x.pilot && x.to === y));
  const before = readyRes(0).length, cost = playCost(0, a1, { pilot: 1 });
  assert.equal(cost - aspectPenalty(0, a1, { pilot: 1 }), 3, 'the Piloting cost');
  go(st, { t: 'play', seat: 0, card: a1, to: y, pilot: 1 });
  assert.equal(before - readyRes(0).length, cost);
  assert.deepEqual(pilotsOn(y), [a1]);
  assert.ok(kwOf(y).grit, 'attached unit gains Grit');
  assert.equal(power(y), 1 + CARDS.JTL_034.up[0]);
  pass(st);
  assert.ok(!legalOf(st, 0).some(x => x.t === 'play' && x.card === a2 && x.pilot), 'the Vehicle already has a Pilot');
});
test('Piloting: R2-D2 goes on a Vehicle that has a Pilot, and a Vehicle with R2-D2 takes one more Pilot', () => {
  const st = table({ 0: { space: ['Red Squadron Y-Wing', 'Red Squadron Y-Wing'], hand: ['Interceptor Ace', 'JTL_245', 'Interceptor Ace'] } });
  const [y1, y2] = st.g.P[0].space;
  const [a1, r2, a2] = st.g.P[0].hand;
  go(st, { t: 'play', seat: 0, card: a1, to: y1, pilot: 1 }); pass(st);
  assert.ok(legalOf(st, 0).some(x => x.t === 'play' && x.card === r2 && x.pilot && x.to === y1), 'R2-D2 on a piloted Vehicle');
  go(st, { t: 'play', seat: 0, card: r2, to: y2, pilot: 1 }); pass(st);
  assert.ok(legalOf(st, 0).some(x => x.t === 'play' && x.card === a2 && x.pilot && x.to === y2), 'one more Pilot next to R2-D2');
  assert.ok(!legalOf(st, 0).some(x => x.t === 'play' && x.card === a2 && x.pilot && x.to === y1));
});
test('Pilot leader: Darth Vader deploys as an upgrade (2 TIE Fighter tokens) and goes home when the Vehicle is defeated', () => {
  const st = table({ 0: { space: ['Red Squadron Y-Wing'] }, 1: { space: ['Executor'] } });
  const v = setLeader(st, 0, 'JTL_006'), y = uid(st, 'Red Squadron Y-Wing');
  ability(st, v, 'p');
  assert.deepEqual(pilotsOn(y), [v]);
  assert.equal(tokens(st, 0, 'TIE Fighter'), 2);
  assert.equal(st.g.P[0].lead, undefined);
  attack(st, 'Executor', 'Red Squadron Y-Wing');
  while (ask(st)) ans(st, /./);
  assert.ok(!isUnit(y));
  assert.equal(st.g.P[0].lead, v, 'Vader is back in the base zone');
  assert.ok(card(v).x);
});
test('tokens: a defeated X-Wing token leaves the game', () => {
  const st = table({ 0: { hand: ['Dedicated Wingmen'] }, 1: { space: ['Executor'] } });
  play(st, 'Dedicated Wingmen');
  assert.equal(tokens(st, 0, 'X-Wing'), 2);
  const x = units(0).find(isToken);
  go(st, { t: 'attack', seat: 1, unit: uid(st, 'Executor'), target: String(x) });
  while (ask(st)) ans(st, /./);
  assert.equal(zoneOf(x), 'out');
});
test('leader arena: a leader deploys to the arena printed on it', () => {
  CARDS.TST_JTL1 = { ...CARDS.JTL_016, id: 'TST_JTL1', n: 'Space Leader Tester', ar: ['space'] };
  const st = table();
  ability(st, setLeader(st, 0, 'TST_JTL1'), 'e');
  assert.equal(zoneOf(units(0)[0]), 'space');
  delete CARDS.TST_JTL1;
});

// ---------------------------------------------------------------------------------------------
// Indirect damage
// ---------------------------------------------------------------------------------------------
test('indirect damage: the damaged player assigns it among their units and base', () => {
  const st = table({ 0: { space: ['Red Squadron Y-Wing'] }, 1: { ground: ['Battlefield Marine'] } });
  attack(st, 'Red Squadron Y-Wing', 'base');
  assert.equal(st.g.ask.seat, 1);
  ans(st, 'Battlefield Marine (3 HP left)'); ans(st, '1');
  ans(st, /base/); ans(st, '2');
  assert.equal(dmg(st, 'Battlefield Marine', 1), 1);
  assert.equal(card(st.g.P[1].base).d, 2 + 1, '2 indirect + 1 combat');
});
test('indirect damage: Devastator assigns it himself; Hunting Aggressor adds 1', () => {
  const st = table({ 0: { space: ['Hunting Aggressor'], hand: ['JTL_143'], res: 14 }, 1: { ground: ['Battlefield Marine'] } });
  play(st, 'Devastator');
  assert.equal(st.g.ask.seat, 0, 'Devastator\'s controller assigns');
  assert.match(ask(st), /Assign 5/);
  ans(st, /base/); ans(st, '5');
  assert.equal(card(st.g.P[1].base).d, 5);
});

// ---------------------------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------------------------
test('Admiral Trench: his deploy action is not the Epic Action: he can deploy again after he is defeated', () => {
  const st = table({ 1: { ground: ['Wampa'] } });
  const t = setLeader(st, 0, 'JTL_014');
  ability(st, t, 'e');
  while (ask(st)) ans(st, st.g.ask.opts[0].v);
  assert.ok(isUnit(t));
  card(t).d = 4;
  go(st, { t: 'attack', seat: 1, unit: uid(st, 'Wampa'), target: String(t) });
  while (ask(st)) ans(st, st.g.ask.opts[0].v);
  assert.equal(st.g.P[0].lead, t, 'back in the base zone');
  nextRound(st);
  assert.equal(st.g.act, 0);
  assert.ok(legalOf(st, 0).some(x => x.t === 'ability' && x.id === `${t}:e`));
});
test('Luke Skywalker (Pilot): moves to the ground arena instead of being defeated as an upgrade', () => {
  const st = table({ 0: { space: ['Red Squadron Y-Wing'], hand: ['JTL_094'] }, 1: { space: ['Executor'] } });
  pilotOn(st, 'Luke Skywalker', 'Red Squadron Y-Wing');
  const l = find(st, 'JTL_094');
  attack(st, 'Executor', 'Red Squadron Y-Wing');
  ans(st, 'Yes');
  assert.equal(zoneOf(l), 'ground'); assert.ok(card(l).x);
});
test('L3-37: attaches to a friendly Vehicle instead of being defeated', () => {
  const st = table({ 0: { ground: ['JTL_049'], space: ['Red Squadron Y-Wing'] }, 1: { ground: ['Wampa'] } });
  pass(st); go(st, { t: 'attack', seat: 1, unit: uid(st, 'Wampa'), target: String(find(st, 'JTL_049')) });
  ans(st, 'Yes');
  assert.deepEqual(pilotsOn(uid(st, 'Red Squadron Y-Wing')), [find(st, 'JTL_049')]);
});
test('Chewbacca as a Pilot: the attached unit can\'t be defeated by enemy card abilities', () => {
  const st = table({ 0: { space: ['Red Squadron Y-Wing'], hand: ['JTL_103'] }, 1: { hand: ['Vanquish'] } });
  pilotOn(st, 'Chewbacca', 'Red Squadron Y-Wing');
  play(st, 'Vanquish');
  if (ask(st)) ans(st, /Y-Wing/);
  assert.ok(isUnit(uid(st, 'Red Squadron Y-Wing')));
});
test('The Starhawk: you pay half as many resources, rounded up', () => {
  const st = table({ 0: { hand: ['Wampa'] } });
  const full = playCost(0, uid(st, 'Wampa'));
  const st2 = table({ 0: { space: ['The Starhawk'], hand: ['Wampa'] } });
  assert.equal(playCost(0, uid(st2, 'Wampa')), Math.ceil(full / 2));
});
test('Red Leader costs 1 less for each friendly Pilot; a Pilot attached to it creates an X-Wing', () => {
  const st = table({ 0: { ground: ['Interceptor Ace', 'JTL_049'], hand: ['Red Leader', 'JTL_094'] } });
  assert.equal(base(st, 'Red Leader'), 4 - 2);
  play(st, 'Red Leader'); pass(st);
  pilotOn(st, 'Luke Skywalker', 'Red Leader');
  assert.equal(tokens(st, 0, 'X-Wing'), 1);
});
test('Jump to Lightspeed: return a friendly space unit; play a copy of it free this phase', () => {
  const st = table({ 0: { space: ['Red Squadron Y-Wing'], hand: ['Jump to Lightspeed'] } });
  play(st, 'Jump to Lightspeed');
  if (ask(st)) ans(st, /Y-Wing/);
  while (ask(st)) ans(st, /./);
  const y = uid(st, 'Red Squadron Y-Wing', 0);
  assert.equal(zoneOf(y), 'hand');
  pass(st);
  assert.equal(playCost(0, y), 0);
});
test('Jump to Lightspeed: playing the copy, the player chooses to play it for free or pay in full', () => {
  for (const free of [true, false]) {
    const st = table({ 0: { space: ['Red Squadron Y-Wing'], hand: ['Jump to Lightspeed'] } });
    play(st, 'Jump to Lightspeed');
    if (ask(st)) ans(st, /Y-Wing/);
    while (ask(st)) ans(st, /./);
    pass(st);
    const before = st.g.P[0].res.filter(r => !card(r).x).length;
    play(st, 'Red Squadron Y-Wing');
    assert.match(ask(st), /for free/);
    ans(st, free ? 'For free' : /^Pay/);
    const after = st.g.P[0].res.filter(r => !card(r).x).length;
    if (free) assert.equal(before - after, 0, 'played for free'); else assert.ok(before - after > 0, 'paid in full');
  }
});
test('Commandeer: take control of an enemy Vehicle; it returns to its owner\'s hand at the regroup phase', () => {
  const st = table({ 0: { hand: ['Commandeer'] }, 1: { space: ['Red Squadron Y-Wing'] } });
  play(st, 'Commandeer');
  if (ask(st)) ans(st, /Y-Wing/);
  const y = uid(st, 'Red Squadron Y-Wing');
  assert.equal(ctrlOf(y), 0); assert.ok(!card(y).x);
  pass(st); pass(st);
  while (ask(st)) ans(st, /./);
  assert.equal(zoneOf(y), 'hand'); assert.equal(ownerOf(y), 1);
});
test('Stolen AT-Hauler: when defeated, the opponent may play it from its owner\'s discard pile for free this phase', () => {
  const st = table({ 0: { space: ['Executor'] }, 1: { space: ['Stolen AT-Hauler'] } });
  const h = uid(st, 'Stolen AT-Hauler');
  attack(st, 'Executor', 'Stolen AT-Hauler');
  while (ask(st)) ans(st, /./);
  assert.equal(zoneOf(h), 'disc');
  pass(st);
  assert.ok(legalOf(st, 0).some(x => x.t === 'play' && x.card === h));
  go(st, { t: 'play', seat: 0, card: h });
  assert.equal(ctrlOf(h), 0); assert.equal(ownerOf(h), 1);
});
test('Rampart: it doesn\'t ready in the regroup phase unless its power is 4 or more', () => {
  const st = table({ 0: { space: ['Rampart'], ground: ['Wampa'] } });
  for (const u of units(0)) card(u).x = 1;
  nextRound(st);
  assert.ok(card(uid(st, 'Rampart')).x);
  assert.ok(!card(uid(st, 'Wampa')).x);
});
test('Anakin Skywalker (Pilot): after the attached unit attacks he may return to hand', () => {
  const st = table({ 0: { space: ['Red Squadron Y-Wing'], hand: ['JTL_197'] } });
  pilotOn(st, 'Anakin Skywalker', 'Red Squadron Y-Wing'); pass(st);
  attack(st, 'Red Squadron Y-Wing', 'base');
  while (ask(st) && !/Anakin/.test(ask(st))) ans(st, /base/i);
  ans(st, 'Yes');
  assert.equal(zoneOf(find(st, 'Anakin Skywalker')), 'hand');
});
test('Pantoran Starship Thief: pays 3 to attach to an enemy Fighter and takes control of it', () => {
  const st = table({ 0: { hand: ['Pantoran Starship Thief'] }, 1: { space: ['Red Squadron Y-Wing'] } });
  play(st, 'Pantoran Starship Thief');
  ans(st, 'Yes');
  if (ask(st)) ans(st, /Y-Wing/);
  const y = uid(st, 'Red Squadron Y-Wing');
  assert.equal(ctrlOf(y), 0);
  assert.deepEqual(pilotsOn(y), [find(st, 'Pantoran Starship Thief')]);
});
test('Shadow Caster: may use a friendly unit\'s When Defeated abilities again', () => {
  const st = table({ 0: { space: ['Shadow Caster', 'JTL_039'] }, 1: { space: ['Executor'] } });
  pass(st); attack(st, 'Executor', 'Chimaera');
  while (ask(st)) ans(st, /Yes|Use|Shadow/);
  assert.equal(tokens(st, 0, 'TIE Fighter'), 4);
});
test('Seasoned Fleet Admiral: when an opponent draws during the action phase, give an Experience token', () => {
  const st = table({ 0: { ground: ['Seasoned Fleet Admiral'] }, 1: { hand: ['Heroic Sacrifice'] } });
  pass(st);
  play(st, 'Heroic Sacrifice');
  while (ask(st) && st.g.ask.seat === 1) ans(st, /./);
  assert.match(ask(st), /Experience/);
});
test('Trench Run: the attacker takes unpreventable damage equal to the difference of the two discarded costs', () => {
  const st = table({ 0: { space: ['Red Squadron Y-Wing'], hand: ['Trench Run'] }, 1: { deck: ['Wampa', 'Battlefield Marine', 'Wampa'] } });
  play(st, 'Trench Run');
  while (ask(st)) ans(st, st.g.ask.opts[0].v);
  assert.equal(dmg(st, 'Red Squadron Y-Wing', 0), 2);
});
test('Nabat Village: start with 3 more cards and no mulligan', () => {
  const st = table(); setBase(st, 0, 'JTL_028');
  assert.ok(noMulligan(0)); assert.ok(!noMulligan(1));
  assert.equal(REG.abil.JTL_028.startHand, 3);
});
test('Poe Dameron (leader): his action flips him onto a friendly Vehicle as a Pilot', () => {
  const st = table({ 0: { space: ['Red Squadron Y-Wing'] } });
  const p = setLeader(st, 0, 'JTL_013');
  ability(st, p, 0);
  assert.deepEqual(pilotsOn(uid(st, 'Red Squadron Y-Wing')), [p]);
});
test('Kazuda Xiono (leader): a friendly unit loses its abilities and Ann takes an extra action', () => {
  const st = table({ 0: { space: ['Rampart'] } });
  const k = setLeader(st, 0, 'JTL_018');
  ability(st, k, 0);
  while (ask(st)) ans(st, st.g.ask.opts[0].v);
  assert.equal(st.g.act, 0, 'still Ann\'s turn');
  assert.ok(st.g.fx.some(f => f.k === 'noAbil' && f.u === uid(st, 'Rampart')));
});
test('Swarming Vulture Droid: +1/+0 for each other friendly copy', () => {
  const st = table({ 0: { space: ['Swarming Vulture Droid', 'Swarming Vulture Droid', 'Swarming Vulture Droid'] } });
  assert.equal(power(st.g.P[0].space[0]), 4);
});
test('I Have You Now: all damage to the attacker is prevented during the attack', () => {
  const st = table({ 0: { space: ['Red Squadron Y-Wing'], hand: ['I Have You Now'] }, 1: { space: ['Rampart'] } });
  play(st, 'I Have You Now');
  ans(st, /Rampart/);
  while (ask(st)) ans(st, st.g.ask.opts[0].v);
  assert.equal(dmg(st, 'Red Squadron Y-Wing', 0), 0, 'Rampart\'s 3 combat damage is prevented');
});
test('Retrofitted Airspeeder: a ground unit that can attack space units, with -1/-0 doing so', () => {
  const st = table({ 0: { ground: ['Retrofitted Airspeeder'] }, 1: { space: ['Rampart'] } });
  attack(st, 'Retrofitted Airspeeder', 'Rampart');
  while (ask(st)) ans(st, st.g.ask.opts[0].v);
  assert.equal(dmg(st, 'Rampart', 1), 2);
});
test('Chimaera: when played, uses another friendly unit\'s When Defeated ability', () => {
  const st = table({ 0: { space: ['Executor'], hand: ['JTL_039'], res: 12 } });
  play(st, 'Chimaera');
  ans(st, /Executor/);
  assert.equal(tokens(st, 0, 'TIE Fighter'), 3);
});
test('Phantom II: its action attaches it to The Ghost, which gets +3/+3', () => {
  const st = table({ 0: { space: ['Phantom II', 'JTL_053'] } });
  const g = uid(st, 'The Ghost'), before = power(g);
  ability(st, uid(st, 'Phantom II'), 0);
  if (ask(st)) ans(st, /Ghost/);
  assert.equal(power(g), before + 3);
  assert.ok(kwOf(g).sentinel, 'upgraded: Sentinel');
});
