/**
 * ic27-test.js — Icons 2027: the engine pieces it brings (a leader's starting hand, regroup draws, Count Dooku's regroup
 * limit, losing When Defeated abilities, dealing combat damage last, Asajj Ventress from the hand, an ability in the discard
 * pile, "when you resource a card", "when you heal your base") and the cards whose abilities are not a copy of a pattern
 * already tested; its reprints reuse their earlier entries. Run alone: node set-tests.mjs ic27
 */
import assert from 'node:assert/strict';
import game from '../rules.js';
import { listAbilities, playCost, aspectPenalty, idOf, zoneOf } from '../test-st.js';
import { newMatch, botAction } from '../../common/board/engine.js';
import { CARDS, REG } from '../core.js';
import { createToken, enter, card, P, units, power, maxHp, hasKw, baseLeft, baseDmg, nameOf, isUnit } from '../test-st.js';
import { deckProblems, implemented, encodeDeck } from '../data.js';
import { REPRINTS } from '../cards-ic27.js';
import { test, table as table0, go, uid, play, attack, ans, dmg } from '../test-kit.js';

function useAb(st, re) {
  enter(st);
  const p = st.g.act;
  const a = listAbilities(p).find(x => re.test(x.label));
  assert.ok(a, `no ability ${re} (have: ${listAbilities(p).map(x => x.label).join(' / ')})`);
  return go(st, { t: 'ability', seat: p, id: a.id });
}
const canUse = (st, re) => { enter(st); return listAbilities(st.g.act).some(x => re.test(x.label)); };
const passTurn = st => go(st, { t: 'pass', seat: st.g.act });
const U = (st, p) => { enter(st); return units(p); };
const ansIf = (st, which) => (st.g.ask ? ans(st, which) : st);
const exhaust = (st, name, p) => { card(uid(st, name, p)).x = 1; };
const hand = (st, p) => { enter(st); return P(p).hand.map(u => nameOf(u)); };
const logHas = (st, re) => st.log.some(l => re.test(l));
const IC = Object.values(CARDS).filter(d => d.id.startsWith('IC27_'));
/** A test table where a name of a new Icons 2027 card (not a reprint) means that card, not an earlier one of the same name. */
const NEW = new Map();
for (const d of IC) if (!REPRINTS[d.id]) NEW.set(d.n, NEW.has(d.n) ? null : d.id);
const ic = n => (typeof n === 'string' && NEW.get(n)) || n;
function table(spec = {}) {
  const out = {};
  for (const [p, s] of Object.entries(spec)) {
    out[p] = { ...s };
    for (const k of ['ground', 'space', 'hand', 'disc', 'deck', 'resCards']) if (s[k]) out[p][k] = s[k].map(ic);
  }
  return table0(out);
}
function randomDeck(seed, leader, base) {
  let s = seed;
  const r = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const pool = IC.filter(d => ['unit', 'event', 'upgrade'].includes(d.t) && implemented(d.id));
  const leaders = IC.filter(d => d.t === 'leader'), bases = IC.filter(d => d.t === 'base');
  const deck = {};
  let n = 0;
  while (n < 50) { const d = pool[Math.floor(r() * pool.length)]; if ((deck[d.id] || 0) < 3) { deck[d.id] = (deck[d.id] || 0) + 1; n++; } }
  return encodeDeck({ name: 'IC27', leader: leader || leaders[Math.floor(r() * leaders.length)].id, base: base || bases[Math.floor(r() * bases.length)].id, deck });
}

// ---------------------------------------------------------------------------------------------
// Reprints and every card
// ---------------------------------------------------------------------------------------------
test('reprints reuse the earlier entry; every Icons 2027 card is written and accepted by the deck checks', () => {
  for (const [id, old] of Object.entries(REPRINTS)) {
    assert.equal(CARDS[id].n, CARDS[old].n, id); assert.equal(CARDS[id].sub || '', CARDS[old].sub || '', id);
    assert.equal(REG.abil[id], REG.abil[old], id);
  }
  assert.deepEqual(IC.filter(d => ['unit', 'event', 'upgrade', 'leader', 'base'].includes(d.t) && !implemented(d.id)).map(d => d.n), []);
  const deck = {};
  for (const d of IC.filter(x => ['unit', 'event', 'upgrade'].includes(x.t))) deck[d.id] = 1;
  assert.deepEqual(deckProblems({ leader: 'IC27_001', base: 'IC27_009', deck }), []);
});

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
test('Luke Skywalker, I Have to Face Him: 8 cards in the starting hand; deployed, discard a card for +2/+0', () => {
  const st = newMatch(game, { seats: [{ name: 'Ann' }, { name: 'Ben' }], seed: 3, options: { deck0: randomDeck(5, 'IC27_006'), deck1: 'vader' } });
  enter(st);
  if (st.g.ask) go(st, { t: 'ans', seat: st.g.ask.seat, v: st.g.ask.opts[0].v });   // the flip winner chooses the initiative
  enter(st);
  assert.equal(st.g.P[0].hand.length, 8); assert.equal(st.g.P[1].hand.length, 6);
  const t = table({ 0: { leader: 'IC27_006', hand: ['Underworld Thug'] }, 1: {} });
  useAb(t, /Deploy/); passTurn(t);
  attack(t, 'Luke Skywalker', 'base');
  ans(t, 'Underworld Thug');
  assert.equal(baseDmg(1), 6);
});
test('Darth Vader, No One to Stop Us: defeat a friendly unit to draw and heal 2; deployed, the same On Attack', () => {
  const st = table({ 0: { leader: 'IC27_001', ground: ['Battlefield Marine', 'Underworld Thug'], res: 20 }, 1: {} });
  card(P(0).base).d = 5;
  useAb(st, /Draw a card and heal 2/); ans(st, 'Battlefield Marine');
  assert.equal(U(st, 0).length, 1); assert.equal(P(0).hand.length, 1); assert.equal(baseDmg(0), 3);
  passTurn(st); useAb(st, /Deploy/); passTurn(st);
  attack(st, 'Darth Vader', 'base'); ans(st, 'Underworld Thug');
  assert.equal(P(0).hand.length, 2); assert.equal(baseDmg(0), 1);
});
test('Mace Windu, Here With Backup: an attack with Restore 2; deployed, he resources the top card (Maz Kanata gets Experience)', () => {
  const st = table({ 0: { leader: 'IC27_004', ground: ['Battlefield Marine', 'Maz Kanata'] }, 1: {} });
  card(P(0).base).d = 4;
  useAb(st, /Restore 2/); ans(st, 'Battlefield Marine'); ansIf(st, /base/);
  assert.equal(baseDmg(0), 2);
  passTurn(st);
  const res = P(0).res.length;
  useAb(st, /Deploy/);
  assert.equal(P(0).res.length, res + 1);
  assert.equal(card(uid(st, 'Maz Kanata', 0)).ex, 1);
});
test('Asajj Ventress, Bald and Beautiful: after the attack, if the attacker survived, she may ready a resource of either player', () => {
  const st = table({ 0: { leader: 'IC27_007', ground: ['Battlefield Marine'] }, 1: {} });
  card(P(0).res[0]).x = 1; card(P(1).res[0]).x = 1;
  useAb(st, /Attack with a unit/);
  ans(st, 'Yes'); ans(st, 'Opponent');
  assert.equal(card(P(1).res[0]).x, 0); assert.equal(card(P(0).res[0]).x, 1);
});
test('Princess Leia, On a Diplomatic Mission: draw, then a card from hand goes on top or bottom of the deck', () => {
  const st = table({ 0: { leader: 'IC27_008', hand: ['Battlefield Marine'], deck: ['Wampa', 'Underworld Thug'] }, 1: {} });
  useAb(st, /Draw a card, then put/);
  ans(st, 'Battlefield Marine'); ans(st, /top/);
  assert.deepEqual(hand(st, 0), ['Wampa']);
  assert.equal(nameOf(P(0).deck[P(0).deck.length - 1]), 'Battlefield Marine');
});
test('Kylo Ren, Supreme Leader: discard a card to give an Experience token; deployed, a unit comes back from the discard pile', () => {
  const st = table({ 0: { leader: 'IC27_003', hand: ['Wampa'], ground: ['Battlefield Marine'], disc: ['Underworld Thug'] }, 1: {} });
  useAb(st, /Experience token to a unit/); ansIf(st, 'Battlefield Marine');
  assert.equal(card(uid(st, 'Battlefield Marine', 0)).ex, 1); assert.equal(P(0).hand.length, 0);
  passTurn(st); useAb(st, /Deploy/); ans(st, 'Underworld Thug');
  assert.deepEqual(hand(st, 0), ['Underworld Thug']);
});

test('Kylo\'s TIE Silencer: discarded from the hand (Kylo Ren\'s cost), it can be played from the discard pile this phase', () => {
  const st = table({ 0: { leader: 'IC27_003', hand: ['Kylo\'s TIE Silencer'], ground: ['Battlefield Marine'] }, 1: {} });
  useAb(st, /Experience token to a unit/);
  enter(st);
  const t = uid(st, 'Kylo\'s TIE Silencer', 0);
  assert.equal(zoneOf(t), 'disc');
  passTurn(st);
  go(st, { t: 'play', seat: 0, card: t });
  assert.ok(isUnit(t));
});

// ---------------------------------------------------------------------------------------------
// Engine pieces
// ---------------------------------------------------------------------------------------------
function toRegroup(st) { passTurn(st); passTurn(st); enter(st); }
test('Admiral Holdo: her controller draws 3 in the regroup phase', () => {
  const st = table({ 0: { ground: ['Admiral Holdo'] }, 1: {} });
  toRegroup(st);
  assert.equal(P(0).hand.length, 3); assert.equal(P(1).hand.length, 2);
});
test('Count Dooku, Silver-Tongued: the opponent readies only 1 ground and 1 space unit in the regroup phase, of their choice', () => {
  const st = table({ 0: { ground: ['Count Dooku'] }, 1: { ground: ['Battlefield Marine', 'Underworld Thug'], space: ['Alliance X-Wing'] } });
  for (const n of ['Battlefield Marine', 'Underworld Thug', 'Alliance X-Wing']) exhaust(st, n, 1);
  toRegroup(st);
  go(st, { t: 'res', seat: st.g.rseat }); go(st, { t: 'res', seat: st.g.rseat });
  ans(st, 'Underworld Thug');
  assert.equal(card(uid(st, 'Underworld Thug', 1)).x, 0); assert.equal(card(uid(st, 'Battlefield Marine', 1)).x, 1);
  assert.equal(card(uid(st, 'Alliance X-Wing', 1)).x, 0);
});
test('Razor Crest, Stay Off the Ice: units lose their When Defeated abilities (Black One draws when played, not when defeated)', () => {
  const st = table({ 0: { space: ['Razor Crest'], hand: ['IC27_116', 'Open Fire'] }, 1: {} });
  play(st, 'Black One'); assert.equal(P(0).hand.length, 2);
  passTurn(st);
  play(st, 'Open Fire'); ans(st, 'Black One');
  assert.equal(P(0).hand.length, 1);
});
test('Asajj Ventress, Death From Above: revealed from the hand, she replaces a ground attacker damaging the base', () => {
  const st = table({ 0: { ground: ['Battlefield Marine'], hand: ['IC27_147'], res: 12 }, 1: {} });
  attack(st, 'Battlefield Marine', 'base');
  ans(st, 'Death From Above');
  assert.equal(baseDmg(1), 5);
  assert.deepEqual(hand(st, 0), ['Battlefield Marine']);
  assert.ok(isUnit(uid(st, 'Asajj Ventress', 0)));
  enter(st);
  assert.equal(P(0).res.filter(r => card(r).x).length, 5 + aspectPenalty(0, uid(st, 'Asajj Ventress', 0), { asp: ['Cunning', 'Villainy'] }));   // 5 and the payment's aspect penalty
});
test('Anakin Skywalker, Destined for Darkness: defeated, he finds a Darth Vader; from the discard pile, Darth Vader has no aspect penalty', () => {
  const st = table({ 0: { ground: ['Anakin Skywalker'], hand: ['Open Fire'], deck: ['Underworld Thug', 'IC27_067', 'Wampa'] }, 1: { hand: ['Open Fire'] } });
  passTurn(st);
  play(st, 'Open Fire');
  ans(st, 'Darth Vader');
  assert.ok(hand(st, 0).includes('Darth Vader'));
  enter(st);
  assert.equal(playCost(0, uid(st, 'Darth Vader', 0)), 8);
});
test('Darth Sidious, Move Against the Jedi: Restore 3 heals his base and deals that much damage to an enemy unit', () => {
  const st = table({ 0: { ground: ['Darth Sidious'] }, 1: { ground: ['Wampa'] } });
  card(P(0).base).d = 2;
  attack(st, 'Darth Sidious', 'Wampa');
  assert.equal(baseDmg(0), 0);
  assert.ok(!isUnit(uid(st, 'Wampa', 1)) || dmg(st, 'Wampa', 1) === 2 + 5);
});
test('Yoda, A Disturbing Puzzle: no combat damage to or by the chosen unit this phase', () => {
  const st = table({ 0: { ground: ['Yoda', 'Battlefield Marine'] }, 1: { ground: ['Wampa'] } });
  attack(st, 'Yoda', 'Wampa'); ans(st, 'Wampa');
  assert.equal(dmg(st, 'Wampa', 1), 0); assert.equal(dmg(st, 'Yoda', 0), 0);
});
test('Greedo, Big-Timer: attacking, the defender deals its combat damage first', () => {
  const st = table({ 0: { ground: ['Greedo'] }, 1: { ground: ['Battlefield Marine'] } });
  attack(st, 'Greedo', 'Battlefield Marine');
  assert.ok(isUnit(uid(st, 'Battlefield Marine', 1)));
  assert.ok(!isUnit(uid(st, 'Greedo', 0)));
});
test('The Ghost: a friendly unit damaging the enemy base may draw a card', () => {
  const st = table({ 0: { space: ['The Ghost'], ground: ['Battlefield Marine'] }, 1: {} });
  attack(st, 'Battlefield Marine', 'base'); ans(st, 'Yes');
  assert.equal(P(0).hand.length, 1);
});

// ---------------------------------------------------------------------------------------------
// Vigilance
// ---------------------------------------------------------------------------------------------
test('Qi\'ra, Survivor: 2 Experience tokens when played; defeated, a unit may get as many as she had', () => {
  const st = table({ 0: { hand: ['Qi\'ra'], ground: ['Battlefield Marine'] }, 1: { hand: ['Open Fire'] } });
  play(st, 'Qi\'ra');
  assert.equal(card(uid(st, 'Qi\'ra', 0)).ex, 2);
  play(st, 'Open Fire'); ans(st, 'Qi\'ra');
  ans(st, 'Battlefield Marine');
  assert.equal(card(uid(st, 'Battlefield Marine', 0)).ex, 2);
});
test('Chimaera: Experience for each upgrade on each friendly unit, then heal 1 for each friendly upgrade', () => {
  const st = table({ 0: { hand: ['Chimaera'], ground: ['Battlefield Marine'], res: 20 }, 1: {} });
  card(uid(st, 'Battlefield Marine', 0)).ex = 2;
  card(P(0).base).d = 10;
  play(st, 'Chimaera');
  assert.equal(card(uid(st, 'Battlefield Marine', 0)).ex, 4);
  assert.equal(card(uid(st, 'Chimaera', 0)).ex, 1);   // its Shield token
  assert.equal(baseDmg(0), 10 - (4 + 1 + 1));
});
test('General Grievous, Four-Armed Menace: each upgrade played on him chooses a mode not chosen this phase', () => {
  const st = table({ 0: { ground: ['General Grievous'], hand: ['Academy Training', 'Academy Training'], res: 20 }, 1: {} });
  play(st, 'Academy Training', { to: uid(st, 'General Grievous', 0) }); ans(st, /Draw a card/);
  assert.equal(P(0).hand.length, 2);
  passTurn(st);
  play(st, 'Academy Training', { to: uid(st, 'General Grievous', 0) });
  enter(st);
  assert.ok(!st.g.ask.opts.some(o => /Draw a card/.test(o.label)));
});
test('Moff Gideon costs 2 less once a friendly unit was defeated this phase; Grand Moff Tarkin pumps Sentinel units', () => {
  const st = table({ 0: { hand: ['Moff Gideon', 'Open Fire'], ground: ['Battlefield Marine', 'Grand Moff Tarkin', 'Kaydel Connix'], res: 20 }, 1: {} });
  enter(st);
  const gid = uid(st, 'Moff Gideon', 0), before = playCost(0, gid);
  assert.equal(power(uid(st, 'Kaydel Connix', 0)), 2); assert.equal(maxHp(uid(st, 'Kaydel Connix', 0)), 6);
  assert.equal(power(uid(st, 'Battlefield Marine', 0)), 3);
  play(st, 'Open Fire'); ans(st, 'Battlefield Marine');
  enter(st);
  assert.equal(playCost(0, gid), before - 2);
});
test('Soulless One: the chosen enemy ground unit gets -3/-0 while it is in play', () => {
  const st = table({ 0: { hand: ['Soulless One'] }, 1: { ground: ['Wampa'], hand: ['Open Fire'] } });
  play(st, 'Soulless One');
  assert.equal(power(uid(st, 'Wampa', 1)), 1);
  card(uid(st, 'Soulless One', 0)).d = 2;
  play(st, 'Open Fire'); ans(st, 'Soulless One');
  assert.equal(power(uid(st, 'Wampa', 1)), 4);
});
test('Obi-Wan Kenobi, I Sense a Trap: play a unit defeated this phase for 5 less, or -5/-5 to a unit that entered play', () => {
  const st = table({ 0: { hand: ['Obi-Wan Kenobi'], ground: ['Wampa'], res: 20 }, 1: { hand: ['Open Fire'] } });
  passTurn(st);
  card(uid(st, 'Wampa', 0)).d = 1;
  play(st, 'Open Fire');
  play(st, 'Obi-Wan Kenobi'); ans(st, /Play a unit that was defeated/);
  assert.ok(isUnit(uid(st, 'Wampa', 0)));
  const st2 = table({ 0: { hand: ['Obi-Wan Kenobi'], res: 20 }, 1: { hand: ['Battlefield Marine'] } });
  passTurn(st2); play(st2, 'Battlefield Marine');
  play(st2, 'Obi-Wan Kenobi'); ans(st2, /-5\/-5/); ans(st2, 'Battlefield Marine');
  assert.equal(U(st2, 1).length, 0);
});
test('Raddus: while he is exhausted, cards the opponent plays cost 3 more', () => {
  const st = table({ 0: { space: ['Raddus'] }, 1: { hand: ['Battlefield Marine'] } });
  enter(st);
  const m = uid(st, 'Battlefield Marine', 1), c0 = playCost(1, m);
  exhaust(st, 'Raddus', 0); enter(st);
  assert.equal(playCost(1, m), c0 + 3);
});
test('Vigilant Defense: +0/+3 and Sentinel, heal 3 from the base, defeat an enemy unit with 3 or less remaining HP', () => {
  const st = table({ 0: { hand: ['Vigilant Defense'], ground: ['Battlefield Marine'] }, 1: { ground: ['Wampa'] } });
  card(P(0).base).d = 5; card(uid(st, 'Wampa', 1)).d = 2;
  play(st, 'Vigilant Defense');
  ans(st, /Your base/);
  assert.equal(maxHp(uid(st, 'Battlefield Marine', 0)), 6); assert.ok(hasKw(uid(st, 'Battlefield Marine', 0), 'sentinel'));
  assert.equal(baseDmg(0), 2); assert.equal(U(st, 1).length, 0);
});

// ---------------------------------------------------------------------------------------------
// Command
// ---------------------------------------------------------------------------------------------
test('Jabba the Hutt, Bounties Left and Right: an attacker gets +4/+0 against the chosen unit this phase', () => {
  const st = table({ 0: { ground: ['Jabba the Hutt', 'Battlefield Marine'] }, 1: { ground: ['Wampa'] } });
  useAb(st, /attacker gets \+4\/\+0/);
  passTurn(st);
  attack(st, 'Battlefield Marine', 'Wampa');
  assert.equal(U(st, 1).length, 0);
});
test('Clone Commander Cody: another friendly Republic unit entering play gets an Experience token', () => {
  const st = table({ 0: { ground: ['Clone Commander Cody'], hand: ['Republic Tactical Officer'] }, 1: {} });
  play(st, 'Republic Tactical Officer'); ansIf(st, /Cody/);
  assert.equal(card(uid(st, 'Republic Tactical Officer', 0)).ex, 1);
});
test('Clone Commander Cody: a created Republic token gets one too; Preparation exhausts the unit it is played on', () => {
  const st = table({ 0: { ground: ['Clone Commander Cody'], hand: ['Preparation'] }, 1: { ground: ['Wampa'] } });
  enter(st); createToken(0, 'TWI_T02');
  const tok = U(st, 0).find(u => idOf(u) === 'TWI_T02');
  assert.equal(card(tok).ex, 1);
  play(st, 'Preparation', { to: uid(st, 'Wampa', 1) });
  assert.equal(card(uid(st, 'Wampa', 1)).x, 1);
});
test('Mon Mothma, Truth is an Abyss: an exhausted unit attacks with Overwhelm, never a base', () => {
  const st = table({ 0: { hand: ['Mon Mothma'], ground: ['Wampa'] }, 1: { ground: ['Battlefield Marine'] } });
  exhaust(st, 'Wampa', 0);
  play(st, 'Mon Mothma'); ans(st, 'Wampa');
  assert.equal(U(st, 1).length, 0); assert.equal(baseDmg(1), 1);
});
test('Mother Talzin: a Villainy unit costing 4 or less from the discard pile for free; not Night, she takes damage equal to its cost', () => {
  const st = table({ 0: { hand: ['Mother Talzin'], disc: ['Death Star Stormtrooper'], res: 20 }, 1: {} });
  play(st, 'Mother Talzin'); ans(st, 'Death Star Stormtrooper');
  assert.ok(isUnit(uid(st, 'Death Star Stormtrooper', 0)));
  assert.equal(dmg(st, 'Mother Talzin', 0), 1);
});
test('Devastator: plays a Villainy unit from the top 5 for free', () => {
  const st = table({ 0: { hand: ['Devastator'], deck: ['Underworld Thug', 'Death Star Stormtrooper', 'Wampa'], res: 20 }, 1: {} });
  play(st, 'Devastator'); ans(st, 'Death Star Stormtrooper');
  assert.ok(isUnit(uid(st, 'Death Star Stormtrooper', 0)));
});
test('Avar Kriss gains Raid 1 for each other friendly unit; Enfys Nest gets +2/+0 and Overwhelm against a cheap unit', () => {
  const st = table({ 0: { ground: ['Avar Kriss', 'Battlefield Marine', 'Underworld Thug'] }, 1: {} });
  attack(st, 'Avar Kriss', 'base');
  assert.equal(baseDmg(1), 3);
  const s2 = table({ 0: { ground: ['Enfys Nest'] }, 1: { ground: ['Battlefield Marine'] } });
  attack(s2, 'Enfys Nest', 'Battlefield Marine');
  assert.equal(baseDmg(1), 3);
});
test('Issue a Command: a revealed unit is drawn, an Experience token, and the event becomes a resource (Maz Kanata gets one too)', () => {
  const st = table({ 0: { hand: ['Issue a Command'], ground: ['Maz Kanata'], deck: ['Wampa'] }, 1: {} });
  const r = P(0).res.length;
  play(st, 'Issue a Command'); ansIf(st, 'Maz Kanata');
  assert.deepEqual(hand(st, 0), ['Wampa']);
  assert.equal(P(0).res.length, r + 1);
  assert.equal(card(uid(st, 'Maz Kanata', 0)).ex, 2);
});
test('Negotiator: On Attack, resource the top card, then may return a resource to hand', () => {
  const st = table({ 0: { space: ['Negotiator'], deck: ['Wampa'] }, 1: {} });
  const r = P(0).res.length;
  attack(st, 'Negotiator', 'base'); ans(st, 'None');
  assert.equal(P(0).res.length, r + 1);
});

// ---------------------------------------------------------------------------------------------
// Aggression
// ---------------------------------------------------------------------------------------------
test('Supreme Leader Snoke: 4 damage to each other unit, a card for each friendly unit defeated', () => {
  const st = table({ 0: { hand: ['Supreme Leader Snoke'], ground: ['Battlefield Marine'], res: 20 }, 1: { ground: ['Wampa', 'Underworld Thug'] } });
  play(st, 'Supreme Leader Snoke');
  assert.equal(P(0).hand.length, 1);
  assert.equal(U(st, 1).length, 1); assert.equal(dmg(st, 'Wampa', 1), 4);
});
test('Supremacy: half the chosen base\'s remaining HP, rounded down', () => {
  const st = table({ 0: { hand: ['Supremacy'], res: 20 }, 1: {} });
  card(P(1).base).d = 5;
  const left = baseLeft(1);
  play(st, 'Supremacy'); ans(st, /Ben's base/);
  assert.equal(baseLeft(1), left - Math.floor(left / 2));
});
test('Kylo Ren, Relentless readies after his first attack of the phase only', () => {
  const st = table({ 0: { ground: ['IC27_106'] }, 1: {} });
  attack(st, 'Kylo Ren', 'base');
  assert.equal(card(uid(st, 'Kylo Ren', 0)).x, 0);
  passTurn(st);
  attack(st, 'Kylo Ren', 'base');
  assert.equal(card(uid(st, 'Kylo Ren', 0)).x, 1);
});
test('Jyn Erso readies up to 3 units with combined cost 7 or less; they gain Saboteur', () => {
  const st = table({ 0: { hand: ['Jyn Erso'], ground: ['Wampa', 'Battlefield Marine', 'Underworld Thug'], res: 20 }, 1: {} });
  for (const n of ['Wampa', 'Battlefield Marine', 'Underworld Thug']) exhaust(st, n, 0);
  play(st, 'Jyn Erso');
  ans(st, 'Wampa'); ans(st, 'Battlefield Marine');
  enter(st);
  assert.equal(st.g.ask, null, 'the Thug is over the cost');
  assert.equal(card(uid(st, 'Wampa', 0)).x, 0); assert.ok(hasKw(uid(st, 'Wampa', 0), 'saboteur'));
  assert.equal(card(uid(st, 'Underworld Thug', 0)).x, 1);
});
test('K-2SO: defeated, 5 damage to each enemy unit and the enemy base', () => {
  const st = table({ 0: { ground: ['K-2SO'] }, 1: { ground: ['Wampa'], hand: ['Open Fire'] } });
  card(uid(st, 'K-2SO', 0)).d = 3;
  passTurn(st);
  play(st, 'Open Fire'); ans(st, 'K-2SO');
  assert.equal(U(st, 1).length, 0); assert.equal(baseDmg(1), 5);
});
test('Sabine Wren, Liberator of Krownest: discard 2 from a deck, damage equal to the cost difference', () => {
  const st = table({ 0: { hand: ['IC27_119'], res: 20 }, 1: { ground: ['Wampa'], deck: ['Wampa', 'Death Star Stormtrooper'] } });
  play(st, 'Sabine Wren'); ans(st, /opponent/); ans(st, 'Wampa');
  assert.equal(dmg(st, 'Wampa', 1), 3);
});
test('Poe Dameron and Hera Syndulla react to playing another Resistance / Rebel card', () => {
  const st = table({ 0: { ground: ['IC27_115', 'IC27_117'], hand: ['Battlefield Marine'] }, 1: {} });
  play(st, 'Battlefield Marine'); ans(st, /Ben's base/);
  assert.equal(baseDmg(1), 1);
  assert.equal(power(uid(st, 'Poe Dameron', 0)), 2);
});
test('Third Sister: 1 damage to a friendly and an enemy ground unit; Saw Gerrera doubles a unit\'s power', () => {
  const st = table({ 0: { ground: ['Third Sister', 'Battlefield Marine'] }, 1: { ground: ['Wampa'] } });
  attack(st, 'Third Sister', 'base'); ans(st, 'Battlefield Marine');
  assert.equal(dmg(st, 'Battlefield Marine', 0), 1); assert.equal(dmg(st, 'Wampa', 1), 1);
  const s2 = table({ 0: { ground: ['Saw Gerrera', 'Battlefield Marine'] }, 1: {} });
  attack(s2, 'Saw Gerrera', 'base'); ans(s2, 'Battlefield Marine');
  assert.equal(power(uid(s2, 'Battlefield Marine', 0)), 6);
});

// ---------------------------------------------------------------------------------------------
// Cunning
// ---------------------------------------------------------------------------------------------
test('Lando Calrissian, Check This Out: 3 resources back to hand, then up to 3 cards resourced', () => {
  const st = table({ 0: { hand: ['Lando Calrissian', 'Wampa'], res: 5 }, 1: {} });
  play(st, 'Lando Calrissian');
  ans(st, /Underworld Thug/); ans(st, /Underworld Thug/); ans(st, /Underworld Thug/);
  assert.equal(P(0).res.length, 2); assert.equal(P(0).hand.length, 4);
  ans(st, 'Wampa'); ans(st, 'None');
  assert.equal(P(0).res.length, 3);
});
test('Cunning Ploy: discard from the opponent\'s hand (they draw), exhaust an enemy unit, attack at +3/+0', () => {
  const st = table({ 0: { hand: ['Cunning Ploy'], ground: ['Battlefield Marine'] }, 1: { hand: ['Wampa'], ground: ['Underworld Thug'] } });
  play(st, 'Cunning Ploy'); ans(st, 'Wampa');
  assert.equal(P(1).hand.length, 1);
  assert.equal(card(uid(st, 'Underworld Thug', 1)).x, 1);
  ans(st, 'Battlefield Marine'); ans(st, /base/);
  assert.equal(baseDmg(1), 6);
});
test('Luke Skywalker, Overplaying His Hand: an enemy unit to the bottom of its owner\'s deck; they draw 2', () => {
  const st = table({ 0: { hand: ['IC27_165'], res: 20 }, 1: { ground: ['Wampa'] } });
  play(st, 'Luke Skywalker'); ans(st, 'Wampa');
  assert.equal(U(st, 1).length, 0); assert.equal(P(1).hand.length, 2);
  assert.equal(nameOf(P(1).deck[0]), 'Wampa');
});
test('Millennium Falcon, Ya-Hoo!: pay 1 to bounce a cheap friendly unit and play it again for free', () => {
  const st = table({ 0: { space: ['IC27_158'], ground: ['Battlefield Marine'] }, 1: {} });
  card(uid(st, 'Battlefield Marine', 0)).d = 2;
  attack(st, 'Millennium Falcon', 'base');
  ans(st, 'Yes'); ans(st, /for free/);
  assert.equal(dmg(st, 'Battlefield Marine', 0), 0);
  assert.equal(P(0).res.filter(r => card(r).x).length, 1);
});
test('Princess Leia, Calculated Distraction: up to 2 units in one arena, combined cost 4 or less', () => {
  const st = table({ 0: { hand: ['IC27_159'], res: 20 }, 1: { ground: ['Battlefield Marine', 'Underworld Thug', 'Wampa'], space: ['TIE/ln Fighter'] } });
  play(st, 'Princess Leia'); ans(st, 'Battlefield Marine');
  enter(st);
  assert.ok(!st.g.ask.opts.some(o => o.label === 'TIE/ln Fighter' || o.label === 'Wampa'));
  ans(st, 'Underworld Thug');
  assert.equal(card(uid(st, 'Underworld Thug', 1)).x, 1);
});
test('Boba Fett, Compensated if He Dies: when his attack defeats the defender, ready 2 resources', () => {
  const st = table({ 0: { ground: ['IC27_146'] }, 1: { ground: ['Battlefield Marine'] } });
  card(P(0).res[0]).x = 1; card(P(0).res[1]).x = 1;
  attack(st, 'Boba Fett', 'Battlefield Marine'); ans(st, 'Yes');
  assert.equal(P(0).res.filter(r => card(r).x).length, 0);
});
test('The Invisible Hand: the next card played this phase costs 9 less; Poggle: 3 less for a resource and a discard', () => {
  const st = table({ 0: { hand: ['The Invisible Hand', 'Supremacy'], res: 20 }, 1: {} });
  play(st, 'The Invisible Hand');
  enter(st);
  assert.equal(playCost(0, uid(st, 'Supremacy', 0)), Math.max(0, 10 + 4 - 9));
  const s2 = table({ 0: { ground: ['Poggle the Lesser'], hand: ['Wampa', 'Underworld Thug'] }, 1: {} });
  attack(s2, 'Poggle the Lesser', 'base'); ans(s2, 'Yes'); ans(s2, 'Underworld Thug');
  enter(s2);
  assert.equal(playCost(0, uid(s2, 'Wampa', 0)), 4 + 2 - 3);
});
test('The Inquisitor\'s TIE: each player with 4 or more cards discards one', () => {
  const st = table({ 0: { space: ['The Inquisitor\'s TIE'], hand: ['Wampa', 'Wampa', 'Wampa', 'Wampa'] }, 1: { hand: ['Wampa', 'Wampa', 'Wampa'] } });
  attack(st, 'The Inquisitor\'s TIE', 'base'); ansIf(st, 'Wampa');
  assert.equal(P(0).hand.length, 3); assert.equal(P(1).hand.length, 3);
});
test('Jar Jar Binks, Bumbling Representative and Morgan Elsbeth read the top card\'s cost', () => {
  const st = table({ 0: { ground: ['IC27_187'], deck: ['Supremacy'] }, 1: {} });
  attack(st, 'Jar Jar Binks', 'base');
  assert.equal(baseDmg(1), 5);
  const s2 = table({ 0: { ground: ['Morgan Elsbeth'], deck: ['Supremacy', 'Wampa'] }, 1: {} });
  attack(s2, 'Morgan Elsbeth', 'base');
  assert.deepEqual(hand(s2, 0), ['Supremacy']);
});

// ---------------------------------------------------------------------------------------------
// Bot games with Icons 2027 decks
// ---------------------------------------------------------------------------------------------
test('bot games with random Icons 2027 decks finish without errors', () => {
  for (let s = 0; s < 12; s++) {
    const st = newMatch(game, { seats: [{ name: 'A', isBot: true, level: s % 3 ? 'medium' : 'easy' }, { name: 'B', isBot: true, level: 'medium' }], seed: 2700 + s, options: { deck0: randomDeck(13 * s + 3), deck1: randomDeck(13 * s + 8) } });
    let k = 0;
    while (!st.over && k < 6000) {
      const mv = game.toMove(st); const seat = Array.isArray(mv) ? mv[0] : mv;
      const a = botAction(game, st, seat, (...m) => { throw new Error(m.join(' ')); });
      assert.ok(a, `no move at ply ${st.ply}`);
      go(st, a); k++;
    }
    assert.ok(st.over, `seed ${2700 + s} did not finish`);
  }
});
