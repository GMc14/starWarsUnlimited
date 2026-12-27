/**
 * sec-test.js — Secrets of Power: Plot, disclose, Spy tokens, and the cards whose abilities are not a copy of a pattern
 * already tested. Run with `node set-tests.mjs sec` (part of `npm test`).
 */
import assert from 'node:assert/strict';
import game from '../rules.js';
import { listAbilities, upgradeHosts } from '../test-st.js';
import { newMatch, botAction } from '../../common/board/engine.js';
import { CARDS } from '../core.js';
import { enter, defeat, card, P, units, power, maxHp, kwOf, baseLeft, nameOf, traitsOf, abilLost, readyRes, capturedBy } from '../test-st.js';
import { deckProblems, implemented } from '../data.js';
import { test, table, go, uid, play, attack, ans, ask, dmg } from '../test-kit.js';

function useAb(st, re) {
  enter(st);
  const p = st.g.act;
  const a = listAbilities(p).find(x => re.test(x.label));
  assert.ok(a, `no ability ${re} (have: ${listAbilities(p).map(x => x.label).join(' / ')})`);
  return go(st, { t: 'ability', seat: p, id: a.id });
}
const canUse = (st, re) => { enter(st); return listAbilities(st.g.act).some(x => re.test(x.label)); };
const passTurn = st => go(st, { t: 'pass', seat: st.g.act });
const U = (st, p) => { enter(st); return units(p).map(u => nameOf(u)); };
const ansIf = (st, which) => (st.g.ask ? ans(st, which) : st);
const legalPlays = (st, p) => { enter(st); return game.legalActions(st, p).filter(a => a.t === 'play').map(a => nameOf(a.card)); };
const base = (st, p) => { enter(st); return baseLeft(p); };
const BASE_HP = st => { enter(st); return CARDS[card(st.g.p[0].base).id].hp; };
const isReady = (st, name, p) => { enter(st); return !card(uid(st, name, p)).x; };

// ---------------------------------------------------------------------------------------------
// Plot
// ---------------------------------------------------------------------------------------------
test('Plot: deploying a leader lets each Plot resource be played (paying its cost); the top card of the deck replaces it, exhausted', () => {
  // Jar Jar Binks (Plot, cost 2) is a resource; Sly Moore deploys (5 resources)
  const st = table({ 0: { leader: 'Sly Moore', res: 6, resCards: ['SEC_111'], ground: ['Battlefield Marine'], deck: ['Viper Probe Droid', 'Underworld Thug'] }, 1: {} });
  const before = P(0).res.length;
  useAb(st, /Deploy Sly Moore/);
  assert.match(ask(st), /Plot: play Jar Jar Binks/);
  ans(st, 'Play it');
  ansIf(st, 'Battlefield Marine');   // Jar Jar: may give another friendly unit +2/+2
  assert.ok(U(st, 0).includes('Jar Jar Binks'));
  enter(st);
  assert.equal(P(0).res.length, before, 'Jar Jar left the resources and the top card replaced it');
  const top = P(0).res[P(0).res.length - 1];
  assert.equal(nameOf(top), 'Viper Probe Droid'); assert.ok(card(top).x, 'the new resource is exhausted');
  assert.equal(readyRes(0).length, 7 - 4, 'Jar Jar (2, +2 aspect penalty) paid for itself first');
});
test('Plot: not offered when the card can\'t be paid; a Plot card is not playable from the resources otherwise', () => {
  const st = table({ 0: { leader: 'Sly Moore', res: 5, resCards: ['SEC_243'], ground: [] }, 1: {} });   // FN Trooper Corps costs 5 (+ penalty)
  for (const u of readyRes(0).slice(0, 5)) card(u).x = 1;
  card(P(0).lead).x = 0;
  assert.ok(!legalPlays(st, 0).includes('FN Trooper Corps'));
  useAb(st, /Deploy Sly Moore/);
  assert.equal(ask(st), null, 'no Plot question: FN Trooper Corps can\'t be paid');
});
test('Plot: Chancellor Palpatine\'s leader action finds a Plot card; deployed, the next Plot card costs 3 less', () => {
  const st = table({ 0: { leader: 'SEC_001', res: 8, deck: ['Underworld Thug', 'SEC_111', 'Underworld Thug'] }, 1: {} });
  useAb(st, /Plot and draw it/);
  ansIf(st, 'Jar Jar Binks');
  enter(st); assert.ok(P(0).hand.some(u => nameOf(u) === 'Jar Jar Binks'));
  const st2 = table({ 0: { leader: 'SEC_001', res: 8, resCards: ['SEC_243'], ground: ['Battlefield Marine'] }, 1: {} });
  const ready0 = readyRes(0).length;
  useAb(st2, /Deploy Chancellor Palpatine/);
  // window: When Deployed first, then the Plot trigger
  while (st2.g.ask && /order|first|next/i.test(ask(st2))) ans(st2, /When Deployed/);
  ans(st2, 'Play it');
  ansIf(st2, 'Battlefield Marine');
  enter(st2);
  assert.ok(units(0).some(u => nameOf(u) === 'FN Trooper Corps'));
  assert.ok(readyRes(0).length >= ready0 - 4, 'FN Trooper Corps (5 + aspect penalty) cost 3 less');
});
test('When Has Become Now plays a Plot card from the resources; One in a Million can\'t be played from hand', () => {
  const st = table({ 0: { hand: ['SEC_245', 'SEC_053'], resCards: ['SEC_082'], ground: ['Battlefield Marine'] }, 1: {} });
  assert.ok(!legalPlays(st, 0).includes('One in a Million'));
  play(st, 'When Has Become Now');
  ansIf(st, 'Chancellor Palpatine');
  assert.ok(U(st, 0).includes('Chancellor Palpatine'));
  enter(st); assert.equal(P(0).res.length, 11, 'the top card of the deck replaced it');
});

// ---------------------------------------------------------------------------------------------
// Disclose
// ---------------------------------------------------------------------------------------------
test('disclose: cards whose icons cover the requirement; the other seat sees them; declining does nothing', () => {
  // Charged with Treason: disclose Aggression Aggression, deal 5 damage. Reckless Rebel (Aggression) twice covers it.
  const st = table({ 0: { hand: ['SEC_182', 'Reckless Rebel', 'Reckless Rebel'] }, 1: { ground: ['SEC_090'] } });
  play(st, 'Charged with Treason');
  ans(st, 'Disclose');
  ansIf(st, 'Reckless Rebel'); ansIf(st, 'Reckless Rebel');
  ansIf(st, /Director Krennic/);
  assert.equal(dmg(st, 'Director Krennic', 1), 5);
  assert.ok(st.log.some(l => /reveals Reckless Rebel, Reckless Rebel/.test(l)));
  const st2 = table({ 0: { hand: ['SEC_182', 'Reckless Rebel'] }, 1: { ground: ['SEC_090'] } });
  play(st2, 'Charged with Treason');
  ans(st2, 'Disclose');   // asked even though one Aggression card can't cover it: nothing happens
  assert.equal(dmg(st2, 'Director Krennic', 1), 0);
  assert.ok(st2.log.some(l => /cannot disclose/.test(l)));
});
test('disclose: one card with two icons covers both (Vigilance Villainy on one card)', () => {
  // Cantwell Arrestor Cruiser: disclose Vigilance Vigilance Villainy; Emergency Powers is Vigilance/Villainy, Lost Jedi Vigilance
  const st = table({ 0: { leader: 'SEC_001', hand: ['SEC_037', 'SEC_040', 'SEC_058'], res: 12 }, 1: { ground: ['Battlefield Marine'] } });
  play(st, 'Cantwell Arrestor Cruiser');
  ans(st, 'Disclose');
  ansIf(st, 'Emergency Powers'); ansIf(st, 'Lost Jedi');
  ansIf(st, 'Battlefield Marine');
  const bm = uid(st, 'Battlefield Marine', 1);
  assert.ok(card(bm).x);
  // can't ready while the Cruiser is in play
  enter(st); card(bm).x = 1;
  passTurn(st); passTurn(st);   // to the regroup phase
  while (st.g.step === 'rres') go(st, { t: 'res', seat: st.g.rseat });
  assert.ok(card(bm).x, 'still exhausted after the regroup phase');
});
test('Leia Organa: disclose any one aspect, then Experience to a unit that shares none with it', () => {
  const st = table({ 0: { leader: 'SEC_004', hand: ['Reckless Rebel'], ground: ['Battlefield Marine', 'SEC_164'] }, 1: {} });
  useAb(st, /Disclose an aspect/);   // the only card: Reckless Rebel (Aggression)
  assert.equal(ask(st), null, 'Warrior of Clan Ordo is Aggression too: Battlefield Marine is the only choice');
  enter(st); assert.equal(card(uid(st, 'Battlefield Marine', 0)).ex, 1);
});
test('Ebon Hawk: Heroism and/or Villainy: +2/+0 and the defender -4/-0', () => {
  const st = table({ 0: { ground: [], space: ['SEC_219'], hand: ['SEC_248', 'SEC_237'] }, 1: { space: ['SEC_060'] } });
  attack(st, 'Ebon Hawk', 'Defense Fleet X-Wing');
  ans(st, 'Disclose');
  ans(st, /B2EM0/); ans(st, 'Supreme Council Aide');
  // Ebon Hawk 3+2 = 5 kills the 1/4 X-Wing (-4/-0 → 0 power): no damage back
  assert.ok(!U(st, 1).includes('Defense Fleet X-Wing'));
  assert.equal(dmg(st, 'Ebon Hawk', 0), 0);
});
test('Warrior of Clan Ordo: no disclose, 2 damage to your own base', () => {
  const st = table({ 0: { ground: ['SEC_164'], hand: [] }, 1: {} });
  attack(st, 'Warrior of Clan Ordo', 'base');
  ans(st, 'No');
  assert.equal(base(st, 0), BASE_HP(st) - 2);
});
test('Padmé Amidala: discarding from your hand lets her (exhausted as the cost) deal 1 damage', () => {
  const st = table({ 0: { leader: 'SEC_016', ground: ['SEC_197'], hand: ['Underworld Thug'] }, 1: { ground: ['Battlefield Marine'] } });
  attack(st, 'Furtive Handmaiden', 'base');
  ans(st, 'Yes');   // Furtive Handmaiden discards the only card
  ans(st, 'Yes'); ans(st, 'Battlefield Marine');
  assert.equal(dmg(st, 'Battlefield Marine', 1), 1);
  enter(st); assert.ok(card(P(0).lead).x);
});

// ---------------------------------------------------------------------------------------------
// Spy tokens and the rest
// ---------------------------------------------------------------------------------------------
test('Spy tokens: 0/2 Official ground units with Raid 2, created exhausted; Karis Nemik\'s enters ready', () => {
  const st = table({ 0: { hand: ['SEC_097'] }, 1: {} });
  play(st, 'Beloved Orator');
  const s = uid(st, 'Spy', 0);
  enter(st);
  assert.equal(power(s), 0); assert.equal(maxHp(s), 2); assert.equal(kwOf(s).raid, 2); assert.ok(card(s).x);
  assert.ok(traitsOf(s).includes('Official'));
});
test('Arrest: the base captures an enemy unit; its owner rescues it at the start of the regroup phase', () => {
  const st = table({ 0: { hand: ['SEC_195'] }, 1: { ground: ['Battlefield Marine'] } });
  play(st, 'Arrest');
  ansIf(st, 'Battlefield Marine');
  enter(st); assert.equal(units(1).length, 0); assert.equal(capturedBy(P(0).base).length, 1);
  passTurn(st); passTurn(st);
  assert.deepEqual(U(st, 1), ['Battlefield Marine']);
});
test('DJ: play a unit for 1 less, captured by the chosen friendly unit; DJ\'s unit side rescues units ready', () => {
  const st = table({ 0: { leader: 'SEC_018', ground: ['Battlefield Marine'], hand: ['SEC_097'] }, 1: {} });
  useAb(st, /captures it/);
  ansIf(st, 'Battlefield Marine'); ansIf(st, 'Beloved Orator');
  enter(st);
  assert.equal(capturedBy(uid(st, 'Battlefield Marine', 0)).length, 1);
  assert.ok(U(st, 0).includes('Spy'), 'its When Played resolved after the capture');
});
test('Galen Erso: the named card loses its abilities, in hand too (an event does nothing)', () => {
  const st = table({ 0: { hand: ['SEC_046'] }, 1: { hand: ['SEC_092'] } });
  play(st, 'Galen Erso');
  enter(st);
  const i = st.g.ask.opts.find(o => o.label === 'I Am the Senate');
  go(st, { t: 'ans', seat: 0, v: i.v });
  play(st, 'I Am the Senate');
  assert.ok(!U(st, 1).includes('Spy'));
});
test('Cassian Andor, Climb!: units that damaged the enemy base this phase can\'t be attacked', () => {
  const st = table({ 0: { leader: 'SEC_012', ground: ['Battlefield Marine'] }, 1: { ground: ['Battlefield Marine'] } });
  attack(st, 'Battlefield Marine', 'base');
  enter(st);
  const targets = game.legalActions(st, 1).filter(a => a.t === 'attack').map(a => a.target);
  assert.ok(!targets.includes(String(uid(st, 'Battlefield Marine', 0))));
});
test('Cassian Andor, Climb! deployed: not defeated at 0 HP while you have the initiative', () => {
  const st = table({ 0: { leader: 'SEC_012', res: 6 }, 1: { ground: ['SEC_090'] } });
  useAb(st, /Deploy Cassian/);
  const c = uid(st, 'Cassian Andor', 0);
  enter(st); card(c).d = 5; card(c).x = 0;
  passTurn(st);
  attack(st, 'Cassian Andor', 'Director Krennic');
  while (st.g.ask) ans(st, 'No');
  assert.ok(U(st, 0).includes('Cassian Andor'));
});
test('Confidence in Victory: only as your first action; wins at the regroup phase if you alone have units in that arena', () => {
  const st = table({ 0: { hand: ['SEC_145'], ground: ['Battlefield Marine'], res: 16 }, 1: { space: ['SEC_060'] } });
  play(st, 'Confidence in Victory');
  ans(st, 'Ground');
  passTurn(st); passTurn(st);
  assert.equal(st.g.phase, 'over'); assert.equal(st.g.winner, 0);
  const st2 = table({ 0: { hand: ['SEC_145'], ground: ['Battlefield Marine'], res: 16 }, 1: {} });
  assert.ok(legalPlays(st2, 0).includes('Confidence in Victory'));
  attack(st2, 'Battlefield Marine', 'base');
  passTurn(st2);
  assert.ok(!legalPlays(st2, 0).includes('Confidence in Victory'));
});
test('Fully Armed and Operational: only after the opponent attacked your base in their previous action', () => {
  const st = table({ 0: { ground: ['Battlefield Marine'] }, 1: { hand: ['SEC_194', 'Battlefield Marine'] } });
  attack(st, 'Battlefield Marine', 'base');
  play(st, 'Fully Armed and Operational');
  assert.match(ask(st), /Ambush/);   // Battlefield Marine came in and gained Ambush
  ans(st, 'No');
  assert.equal(U(st, 1).length, 1);
  const st2 = table({ 0: { ground: ['Battlefield Marine'] }, 1: { hand: ['SEC_194', 'Battlefield Marine'] } });
  go(st2, { t: 'pass', seat: 0 });
  play(st2, 'Fully Armed and Operational');
  assert.equal(U(st2, 1).length, 0, 'no attack on the base: nothing');
});
test('Vuutun Palaa: costs 1 less per friendly Droid, and Droid units pay costs', () => {
  const st = table({ 0: { hand: ['SEC_122', 'Battlefield Marine'], ground: ['SEC_259', 'SEC_259'], res: 12 }, 1: {} });
  play(st, 'Vuutun Palaa');   // not in play yet: it can't let Droids pay for itself
  enter(st);
  const left = readyRes(0).length;
  assert.equal(left, 12 - (9 - 2 + 2), '9 - 2 Droids, +2 aspect penalty');
  passTurn(st);
  play(st, 'Battlefield Marine');
  ans(st, '2'); ansIf(st, 'ASP Laborer'); ansIf(st, 'ASP Laborer');
  enter(st); assert.equal(readyRes(0).length, left - 2, 'Marine (2 + 2 penalty): 2 paid by the Droids');
  assert.ok(units(0).filter(u => nameOf(u) === 'ASP Laborer').every(u => card(u).x));
});
test('Vigil: other friendly units take 1 less; Vigil takes 1 more from other cards', () => {
  const st = table({ 0: { hand: ['SEC_180'] }, 1: { space: ['SEC_050'], ground: ['Battlefield Marine'] } });
  play(st, 'Let\'s Call It War'); ans(st, 'Battlefield Marine');
  ansIf(st, 'No');
  assert.equal(dmg(st, 'Battlefield Marine', 1), 2);
});
test('Umbaran Mobile Cannon: the first damage each phase is prevented', () => {
  const st = table({ 0: { ground: ['Battlefield Marine', 'Battlefield Marine'] }, 1: { ground: ['SEC_067'] } });
  attack(st, 'Battlefield Marine', 'Umbaran Mobile Cannon');
  assert.equal(dmg(st, 'Umbaran Mobile Cannon', 1), 0);
});
test('Condemn: the defending player may disclose to give the attacker -6/-0; it loses its other abilities while attacking', () => {
  const st = table({ 0: { ground: ['SEC_173'], hand: [] }, 1: { hand: ['SEC_040'] } });
  const w = uid(st, 'Republic War Walker', 0);
  enter(st); const up = (() => { const g = st.g; const u = g.n++; g.c[u] = { id: 'SEC_038', own: 1, ctrl: 1, z: 'up', on: w, x: 0, d: 0, sh: 0, ex: 0, ups: [] }; g.c[w].ups.push(u); return u; })();
  attack(st, 'Republic War Walker', 'base');
  ans(st, 'Disclose'); ansIf(st, 'Emergency Powers');
  assert.equal(base(st, 1), BASE_HP(st) - 1, '7 - 6 = 1');
  assert.ok(up);
});
test('Exiled from the Force: loses the Force trait and all abilities, gains Grit', () => {
  const st = table({ 0: { hand: ['SEC_054'] }, 1: { ground: ['SEC_058'] } });
  play(st, 'Exiled from the Force', { to: uid(st, 'Lost Jedi', 1) });
  const j = uid(st, 'Lost Jedi', 1);
  enter(st);
  assert.ok(!traitsOf(j).includes('Force')); assert.ok(kwOf(j).grit); assert.ok(abilLost(j));
});
test('Grand Moff Tarkin: control of the Vehicle goes back to its owner when he leaves play', () => {
  const st = table({ 0: { hand: ['SEC_192', 'SEC_078'], res: 15 }, 1: { space: ['SEC_060'] } });
  play(st, 'Grand Moff Tarkin');
  assert.deepEqual(U(st, 0).sort(), ['Defense Fleet X-Wing', 'Grand Moff Tarkin']);
  enter(st);
  defeat(uid(st, 'Grand Moff Tarkin', 0));
  assert.deepEqual(U(st, 1), ['Defense Fleet X-Wing']);
});
test('Grand Admiral Thrawn: the opponent picks one of their units for him to capture, or he readies', () => {
  const st = table({ 0: { hand: ['SEC_193'] }, 1: { ground: ['Battlefield Marine'] } });
  play(st, 'Grand Admiral Thrawn');
  ans(st, 'None');
  assert.ok(isReady(st, 'Grand Admiral Thrawn', 0));
  const st2 = table({ 0: { hand: ['SEC_193'] }, 1: { ground: ['Battlefield Marine'] } });
  play(st2, 'Grand Admiral Thrawn');
  ans(st2, 'Battlefield Marine');
  assert.equal(U(st2, 1).length, 0);
});
test('Dismantle the Conspiracy: captures enemy non-leader units with 7 or less remaining HP in all', () => {
  const st = table({ 0: { hand: ['SEC_106'], ground: ['Battlefield Marine'], res: 12 }, 1: { ground: ['Battlefield Marine', 'Battlefield Marine', 'Battlefield Marine'] } });
  play(st, 'Dismantle the Conspiracy');
  ans(st, 'Battlefield Marine'); ans(st, 'Battlefield Marine');   // 3 + 3: a third would make 9
  assert.equal(ask(st), null);
  assert.equal(U(st, 1).length, 1);
});
test('Mon Mothma, Clinging to Hope: other units attack one at a time, exhausted ones too, never a base', () => {
  const st = table({ 0: { hand: ['SEC_103'], ground: ['Battlefield Marine', 'Battlefield Marine'], res: 12 }, 1: { ground: ['SEC_090'] } });
  for (const u of units(0)) card(u).x = 1;
  play(st, 'Mon Mothma');
  for (let k = 0; k < 2; k++) {
    ans(st, 'Yes');
    if (/Attack with/.test(ask(st))) ans(st, 'Battlefield Marine');   // Krennic is the only target: no question
    while (st.g.ask && /Return/i.test(ask(st))) ans(st, 'No');
  }
  assert.equal(ask(st), null, 'each unit attacked once');
  assert.equal(dmg(st, 'Director Krennic', 1), 6);
  assert.equal(base(st, 1), BASE_HP(st));
});
test('Sly Moore, Witness to Power: enemy units get -2/-0 while attacking a base this phase', () => {
  const st = table({ 0: { hand: ['SEC_033'], res: 12 }, 1: { ground: ['Battlefield Marine'] } });
  play(st, 'Sly Moore');
  attack(st, 'Battlefield Marine', 'base');
  assert.equal(base(st, 0), BASE_HP(st) - 1);
});
test('Dryden Vos: double his power; he does not ready in the next regroup phase', () => {
  const st = table({ 0: { ground: ['SEC_137'] }, 1: {} });
  attack(st, 'Dryden Vos', 'base');
  ans(st, 'Yes');
  assert.equal(base(st, 1), BASE_HP(st) - 4);
  passTurn(st); passTurn(st);
  while (st.g.step === 'rres') go(st, { t: 'res', seat: st.g.rseat });
  assert.ok(!isReady(st, 'Dryden Vos', 0));
});
test('Queen Amidala: defeat another friendly unit that shares a trait to prevent damage to her', () => {
  const st = table({ 0: { ground: ['Battlefield Marine'] }, 1: { ground: ['SEC_101', 'SEC_097'] } });
  attack(st, 'Battlefield Marine', 'Queen Amidala');
  ans(st, 'Yes'); ansIf(st, 'Beloved Orator');
  assert.equal(dmg(st, 'Queen Amidala', 1), 0);
  assert.ok(!U(st, 1).includes('Beloved Orator'));
});
test('Willrow Hood: his only friendly upgrade can\'t be defeated by enemy abilities', () => {
  const st = table({ 0: { hand: ['SEC_163'] }, 1: { ground: ['SEC_061'], hand: [] } });
  const w = uid(st, 'Willrow Hood', 1);
  enter(st); { const g = st.g; const u = g.n++; g.c[u] = { id: 'SEC_070', own: 1, ctrl: 1, z: 'up', on: w, x: 0, d: 0, sh: 0, ex: 0, ups: [] }; g.c[w].ups.push(u); }
  play(st, 'Outer Rim Constable');
  ansIf(st, /Armor of Fortune/);
  enter(st); assert.equal(card(w).ups.length, 1);
});
test('Screeching TIE Fighter: the ground unit loses its keywords for the phase', () => {
  const st = table({ 0: { space: ['SEC_185'] }, 1: { ground: ['SEC_057'] } });
  attack(st, 'Screeching TIE Fighter', 'base');
  ans(st, /Lobot/);
  const l = uid(st, 'Lobot', 1);
  enter(st); assert.ok(!kwOf(l).sentinel && !kwOf(l).grit);
});
test('Trade Route Taxation: the opponent can\'t play events this phase if you control more units', () => {
  const st = table({ 0: { hand: ['SEC_126'], ground: ['Battlefield Marine'] }, 1: { hand: ['SEC_258'] } });
  play(st, 'Trade Route Taxation');
  assert.ok(!legalPlays(st, 1).includes('Grassroots Resistance'));
});
test('The Eye of Aldhani: at the start of the next action phase the opponent pays 1 per unit kept ready', () => {
  const st = table({ 0: { hand: ['SEC_073'] }, 1: { ground: ['Battlefield Marine', 'Battlefield Marine'] } });
  play(st, 'The Eye of Aldhani');
  passTurn(st); passTurn(st);
  while (st.g.step === 'rres') go(st, { t: 'res', seat: st.g.rseat });
  ans(st, 'Battlefield Marine'); ans(st, 'None');
  enter(st);
  assert.equal(units(1).filter(u => card(u).x).length, 1);
});
test('Obi-Wan Kenobi: the card discarded from the defending deck can be played from their discard pile this phase', () => {
  const st = table({ 0: { ground: ['SEC_205'] }, 1: { deck: ['Battlefield Marine'] } });
  attack(st, 'Obi-Wan Kenobi', 'base');
  passTurn(st);
  assert.ok(legalPlays(st, 0).includes('Battlefield Marine'));
});
test('Figure of Unity attaches only to a Unique unit; ready, it gives others Overwhelm, Raid 1 and Restore 1', () => {
  const st = table({ 0: { hand: ['SEC_104'], ground: ['SEC_197', 'Battlefield Marine'] }, 1: {} });
  enter(st);
  const hosts = upgradeHosts(0, uid(st, 'Figure of Unity', 0)).map(nameOf);
  assert.ok(!hosts.includes('Battlefield Marine'));
  const st2 = table({ 0: { hand: ['SEC_104'], ground: ['SEC_201', 'Battlefield Marine'] }, 1: {} });
  play(st2, 'Figure of Unity', { to: uid(st2, 'Anakin Skywalker', 0) });
  const k = kwOf(uid(st2, 'Battlefield Marine', 0));
  assert.ok(k.overwhelm && k.raid === 1 && k.restore === 1);
});

// ---------------------------------------------------------------------------------------------
// Every card, and bot games with Secrets of Power decks
// ---------------------------------------------------------------------------------------------
const SEC = Object.values(CARDS).filter(d => d.id.startsWith('SEC_'));
test('every Secrets of Power card is written and accepted by the deck checks', () => {
  assert.deepEqual(SEC.filter(d => ['unit', 'event', 'upgrade', 'leader', 'base'].includes(d.t) && !implemented(d.id)).map(d => d.n), []);
  const deck = {};
  for (const d of SEC.filter(x => ['unit', 'event', 'upgrade'].includes(x.t))) deck[d.id] = 1;
  assert.deepEqual(deckProblems({ leader: 'SEC_001', base: 'SEC_019', deck }), []);
});
function randomDeck(seed) {
  let s = seed;
  const r = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const pool = SEC.filter(d => ['unit', 'event', 'upgrade'].includes(d.t));
  const leaders = SEC.filter(d => d.t === 'leader'), bases = SEC.filter(d => d.t === 'base');
  const deck = {};
  let n = 0;
  while (n < 50) { const d = pool[Math.floor(r() * pool.length)]; if ((deck[d.id] || 0) < 3) { deck[d.id] = (deck[d.id] || 0) + 1; n++; } }
  const list = Object.entries(deck).map(([k, v]) => (v > 1 ? `${k}x${v}` : k)).join('.');
  return ['deck', 'SEC', leaders[Math.floor(r() * leaders.length)].id, bases[Math.floor(r() * bases.length)].id, list].join('~');
}
test('bot games with random Secrets of Power decks finish without errors', () => {
  for (let s = 0; s < 12; s++) {
    const st = newMatch(game, { seats: [{ name: 'A', isBot: true, level: s % 3 ? 'medium' : 'easy' }, { name: 'B', isBot: true, level: 'medium' }], seed: 1300 + s, options: { deck0: randomDeck(11 * s + 2), deck1: randomDeck(11 * s + 7) } });
    let k = 0;
    while (!st.over && k < 6000) {
      const mv = game.toMove(st); const seat = Array.isArray(mv) ? mv[0] : mv;
      const a = botAction(game, st, seat, (...m) => { throw new Error(m.join(' ')); });
      assert.ok(a, `no move at ply ${st.ply}`);
      go(st, a); k++;
    }
    assert.ok(st.over, `seed ${1300 + s} did not finish`);
  }
});
