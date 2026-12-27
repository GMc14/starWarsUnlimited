/**
 * cards-ts26.js — Twin Suns 2026 (TS26), the card set (not the multiplayer format): every card's abilities, registered in
 * REG.abil like cards.js (see its header for an entry's shape). Forceteki (server/game/cards/07_TS26) was read for each card.
 *
 * The set is made for Twin Suns (three or more players). With two players its cards play as Forceteki plays them: "each
 * opponent", "an opponent (of your choice)", "each enemy base", "for each player" and "choose 2 players" mean the one
 * opponent, the opponent's base, both players. With more, "an opponent" asks which (pickOpp) and "each" means each.
 * No card reprints an earlier set's card. Rush Clovis, Gar Saxon, Arena Reek, Bo-Katan Kryze and Pre Vizsla are keywords
 * only and Champion has no text: they need no entry. Secret Marriage's Plot is Secrets of Power's keyword (rules.js).
 *
 * Engine pieces this set needed (core.js / rules.js): ph.entered (units that entered play this phase, tokens and leaders
 * included: core.js enteredPlay), ph.baseHealed (bases healed this phase), fx k 'noAtkVs' (a unit can't attack one
 * player's base or units), and cards played from another player's discard pile (fx playFromDisc with noPenalty).
 */
import {
  G, card, data, nameOf, ctrlOf, other, P, say, isLeader, isUnit, isToken, units, hasTrait, isUnique, costOfCard, power,
  isDamaged, readyRes, resources, pickUnit, pickMany, yn, choose, num, moveTo, draw, topCards, discardTop, discardFromHand,
  addResource, addFx, damage, damageBase, healBase, heal, giveExp, giveShield, exhaust, ready, cantReady, bounce, takeControl,
  sweep, arenaOf, ph, seatName, abilOf, abilLost, bountiesOf, capture, battleDroids, cloneTroopers, baseDmg, REG, CARDS,
  leaderCards, players, opponents, clockwise, ask1,
} from './core.js';
import { attackWith, playCard, canPlay, canAttack, pay, canPay, keywordsOf, printedSmuggle, pilotingCost } from './rules.js';
import { A, E, opp, foes, mine, all, stFx, kwFx, pick, nonLeader, ground, peek, pickUnitOrBase, hitAny, bottomRandom, playFromHand, searchTop, host, opps, pickOpp, defender } from './cards.js';
/** "Choose 2 players": both with two; with more, the card's player picks two different players. */
function twoPlayers(st, c) {
  if (G(st).p.length === 2) return [c.p, opp(st, c)];
  const out = [];
  for (let k = 0; k < 2; k++) out.push(Number(ask1(st, c.p, `Choose a player (${k + 1} of 2)`, players(st).filter(q => !out.includes(q)).map(q => ({ v: `p${q}`, label: q === c.p ? 'You' : seatName(st, q) })), { hint: 'me' }).slice(1)));
  return out;
}

/** p's leader units (a leader deployed as a unit, or a Vehicle a leader pilots). */
const leaderUnits = (st, p) => units(st, p).filter(x => isLeader(st, x));
/** "This event costs 1 less to play for each friendly leader unit." */
const lessPerLeader = (st, u, p) => -leaderUnits(st, p).length;
/** Units that entered play this phase: entries made under p (by: true), or every entry; those still in play under p's control. */
const enteredBy = (st, p) => (ph(st).entered || []).filter(e => e.p === p);
const enteredNow = (st, p, by) => [...new Set((ph(st).entered || []).filter(e => !by || e.p === p).map(e => e.u))].filter(u => isUnit(st, u) && ctrlOf(st, u) === p);
/** The different keywords a unit has (printed or gained; Bounty, Coordinate, Smuggle, Piloting and Plot count): Forceteki card.keywords. */
function kwSet(st, u) {
  const out = new Set(keywordsOf(st, u));
  const d = data(st, u), txt = (d.t === 'leader' ? (card(st, u).dep ? d.back : d.text) : d.text) || '';
  if (bountiesOf(st, u).length) out.add('bounty');
  if (abilOf(st, u).coord || /\bCoordinate\b/.test(txt)) out.add('coordinate');
  if (printedSmuggle(card(st, u).id)) out.add('smuggle');
  if (pilotingCost(st, u) !== null) out.add('piloting');
  if (/(^|\s)Plot(?= \(When you deploy|\s*$)/.test(txt)) out.add('plot');
  return out;
}
/** How many different keywords there are among p's units (The Darksaber). */
const friendlyKeywords = (st, p) => new Set(units(st, p).flatMap(u => [...kwSet(st, u)])).size;
/** Look at the top card of p's deck: play it (reduce: for that much less), discard it, or leave it there (Ahsoka Tano). */
function topChoice(st, c, reduce = 0) {
  const top = topCards(st, c.p, 1)[0];
  if (top === undefined) return;
  peek(st, c.p, [top]);
  const o = reduce ? { reduce } : {};
  const opts = [];
  if (canPlay(st, c.p, top, o)) opts.push(['play', reduce ? `Play ${nameOf(st, top)} (it costs ${reduce} less)` : `Play ${nameOf(st, top)} (paying its cost)`]);
  opts.push(['discard', `Discard ${nameOf(st, top)}`], ['leave', `Leave ${nameOf(st, top)} on top of your deck`]);
  const v = choose(st, c.p, `The top card of your deck is ${nameOf(st, top)}`, opts);
  if (v === 'splay') playCard(st, c.p, top, o);
  else if (v === 'sdiscard') { discardTop(st, c.p, 1); say(st, `${seatName(st, c.p)} discards ${nameOf(st, top)} from their deck`); }
}

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
// Count Dooku, Offering Aid: "Choose 2 players": with two players, both
A.TS26_001 = {
  lead: { action: [{ label: 'Both players heal 1 damage from their base and create a Battle Droid token', cost: { exh: 1 }, run: (st, c) => {
    const two = twoPlayers(st, c);
    for (const q of two) healBase(st, q, 1);
    for (const q of two) battleDroids(st, q, 1);
  } }] },
  unit: { attack: (st, c) => battleDroids(st, c.p, 2) },
};
// Anakin Skywalker, Protect Her At All Costs
const anakinCands = (st, p) => enteredNow(st, p, true);
A.TS26_002 = {
  lead: { action: [{ label: 'Give a Shield token to a friendly unit that entered play this phase', cost: { exh: 1 }, can: (st, c) => enteredBy(st, c.p).length >= 2 && anakinCands(st, c.p).length > 0, run: (st, c) => {
    const t = pick(st, c, 'Give a Shield token to a friendly unit that entered play this phase', anakinCands(st, c.p), { hint: 'ally' });
    if (t !== null) giveShield(st, t);
  } }] },
  unit: { attack: (st, c) => { const t = pick(st, c, 'Give a Shield token to another friendly unit that entered play this phase', enteredNow(st, c.p).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) giveShield(st, t); } },
};
// Maul, Collective Ambition
const maulAmbition = (st, c) => {
  const t = pick(st, c, 'Choose a unit: if it has more different keywords than Experience tokens, it gets an Experience token and 1 damage', all(st), { hint: 'ally' });
  if (t === null) return;
  if (kwSet(st, t).size > card(st, t).ex) { giveExp(st, t); damage(st, t, 1); } else say(st, `${nameOf(st, t)} does not have more keywords than Experience tokens`);
};
A.TS26_003 = {
  lead: { action: [{ label: 'Choose a unit: an Experience token and 1 damage if it has more keywords than Experience tokens', cost: { exh: 1 }, run: maulAmbition }] },
  unit: { deployed: maulAmbition, attack: maulAmbition },
};
// Padmé Amidala, Follow My Lead
const padmeCands = (st, p, list) => list.filter(u => canAttack(st, u, { any: true, noBase: true }));
A.TS26_004 = {
  lead: { action: [{ label: 'Attack with a friendly unit that entered play this phase, even if exhausted (not a base)', cost: { exh: 1 }, can: (st, c) => enteredBy(st, c.p).length >= 2 && padmeCands(st, c.p, enteredNow(st, c.p, true)).length > 0, run: (st, c) => {
    const list = padmeCands(st, c.p, enteredNow(st, c.p, true));
    attackWith(st, c.p, { filter: u => list.includes(u), any: true, noBase: true, prompt: 'Attack with a unit that entered play this phase (it can\'t attack bases)' });
  } }] },
  unit: { completes: (st, c) => {
    const list = padmeCands(st, c.p, enteredNow(st, c.p).filter(u => u !== c.me));
    if (list.length) attackWith(st, c.p, { filter: u => list.includes(u), any: true, noBase: true, may: true, prompt: 'You may attack with another unit that entered play this phase, even if exhausted (not a base)' });
  } },
};
// Savage Opress, You Must Have Your Revenge: power read without his own Overwhelm (it changes no power)
let savBusy = false;
const mostPowerful = (st, p, u) => {
  if (savBusy) return false;
  savBusy = true;
  try { const us = units(st, p); return us.includes(u) && power(st, u) === Math.max(...us.map(x => power(st, x))); } finally { savBusy = false; }
};
A.TS26_005 = {
  lead: { stat: (st, s, u) => (ctrlOf(st, u) === ctrlOf(st, s) && mostPowerful(st, ctrlOf(st, s), u) ? { kw: { overwhelm: true } } : null) },
  unit: { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) ? { kw: { overwhelm: true } } : null) },
};
// Rex, No Other Option: readying an exhausted enemy unit is part of the cost
const nextEventLess = (st, p, n) => { addFx(st, { k: 'cost', p, n: -n, req: { type: 'event' }, once: 1, until: 'phase' }); say(st, `The next event ${seatName(st, p)} plays this phase costs ${n} less`); };
const readyable = (st, c) => foes(st, c).filter(u => card(st, u).x && !cantReady(st, u));
A.TS26_006 = {
  lead: { action: [{ label: 'Ready an exhausted enemy unit: the next event you play this phase costs 1 less', cost: { exh: 1 }, can: (st, c) => readyable(st, c).length > 0, run: (st, c) => {
    const t = pick(st, c, 'Ready an exhausted enemy unit (cost)', readyable(st, c), { hint: 'foe' });
    if (t === null) return;
    ready(st, t); say(st, `${nameOf(st, t)} readies`);
    nextEventLess(st, c.p, 1);
  } }] },
  unit: { attack: (st, c) => {
    const t = pick(st, c, 'You may ready an exhausted enemy unit (the next event you play this phase costs 2 less)', readyable(st, c), { may: true, hint: 'foe' });
    if (t === null) return;
    ready(st, t);
    if (!card(st, t).x) { say(st, `${nameOf(st, t)} readies`); nextEventLess(st, c.p, 2); }
  } },
};
// Asajj Ventress, Ambitious Apprentice
A.TS26_007 = {
  lead: { action: [{ label: 'Attack with a token unit; it gets +1/+0 for this attack', cost: { exh: 1 }, can: (st, c) => mine(st, c).some(u => isToken(st, u) && canAttack(st, u)), run: (st, c) => attackWith(st, c.p, { filter: x => isToken(st, x), p: 1 }) }] },
  unit: { stat: (st, s, u) => (u === s && (ph(st).atks || []).some(a => a.p === ctrlOf(st, s) && a.token) ? { p: 2 } : null) },
};
// Ahsoka Tano, I Have an Idea
A.TS26_008 = {
  lead: { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'event' && !card(st, c.me).x && P(st, c.p).deck.length > 0, may: 'exhaust Ahsoka Tano to look at the top card of your deck', run: (st, c) => { exhaust(st, c.me); topChoice(st, c, 0); } }] },
  unit: { completes: (st, c) => topChoice(st, c, 1) },
};

// ---------------------------------------------------------------------------------------------
// Bases: "for each friendly leader unit"
// ---------------------------------------------------------------------------------------------
A.TS26_009 = { epic: (st, c) => {
  const n = leaderUnits(st, c.p).length;
  for (let k = 0; k < n; k++) { const t = pick(st, c, `Give an Experience token to a unit (${k + 1} of ${n})`, all(st), { hint: 'ally' }); if (t !== null) giveExp(st, t); }
} };
A.TS26_010 = { epic: (st, c) => {
  const n = leaderUnits(st, c.p).length;
  playFromHand(st, c.p, { filter: u => data(st, u).t === 'unit', reduce: n, prompt: `Play a unit from your hand (it costs ${n} less)` });
} };
A.TS26_011 = { epic: (st, c) => {
  const n = leaderUnits(st, c.p).length, ts = [];
  for (let k = 0; k < n; k++) { const t = pick(st, c, `You may deal 2 damage to a unit (${k + 1} of ${n})`, all(st), { may: true, hint: 'foe' }); if (t !== null) ts.push(t); }
  for (const t of ts) damage(st, t, 2, { defer: true });
  sweep(st);
} };
A.TS26_012 = { epic: (st, c) => {
  const n = leaderUnits(st, c.p).length;
  const got = pickMany(st, c.p, 'Resource a card from your hand (it enters ready)', P(st, c.p).hand, n, { hint: 'worst' });
  for (const u of got) addResource(st, c.p, u, { ready: true });
  if (!got.length) return;
  say(st, `${seatName(st, c.p)} resources ${got.length === 1 ? 'a card' : `${got.length} cards`} ready; ${got.length === 1 ? 'a resource' : `${got.length} resources`} will be defeated at the start of the regroup phase`);
  addFx(st, { k: 'atRegroup', name: 'sundariPalace', p: c.p, n: got.length });
} };
REG.delayed.sundariPalace = (st, f) => {
  const r = P(st, f.p).res, n = Math.min(f.n, r.length);
  const got = pickMany(st, f.p, 'Sundari Palace: defeat a resource', r, n, { min: n, hint: 'res' });
  for (const u of got) moveTo(st, u, 'disc');
  if (got.length) say(st, `${seatName(st, f.p)} defeats ${got.length === 1 ? 'a resource' : `${got.length} resources`} (Sundari Palace)`);
};

// ---------------------------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------------------------
A.TS26_013 = {
  stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && hasTrait(st, u, 'Separatist') ? { p: 1 } : null),
  when: [{ ev: 'unitDefeated', if: (st, c) => !c.ev.token, run: (st, c) => battleDroids(st, c.p, 1) }],
};
const yodaClone = (st, c) => { for (const t of cloneTroopers(st, c.p, 1)) kwFx(st, t, { sentinel: true }); };
A.TS26_014 = { costSelf: (st, u, p) => (resources(st, p) >= 7 ? -2 : 0), played: yodaClone, defeated: yodaClone };
// C-3PO, Die, Jedi Dogs!: his action only opponents of his controller may use (anyAction is offered to the other player)
A.TS26_015 = {
  played: (st, c) => takeControl(st, c.me, pickOpp(st, c, 'C-3PO: which opponent takes control of him?')),
  anyAction: [{ label: 'Deal damage equal to C-3PO\'s power to another ground unit', cost: { exh: 1 }, run: (st, c) => {
    const t = pick(st, c, `Deal ${power(st, c.me)} damage to another ground unit`, all(st).filter(u => u !== c.me && ground(st, u)), { hint: 'foe' });
    if (t !== null) damage(st, t, power(st, c.me));
  } }],
};
A.TS26_016 = { played: (st, c) => { for (const u of all(st)) kwFx(st, u, { restore: 1 }); say(st, 'Every unit gains Restore 1 for this phase'); } };
A.TS26_018 = { played: (st, c) => {
  const top = topCards(st, c.p, 8);
  if (!top.length) return;
  peek(st, c.p, top);
  const t = pickUnit(st, c.p, 'Choose a card to resource', top, { hint: 'best' });
  addResource(st, c.p, t);
  say(st, `${seatName(st, c.p)} resources a card from their deck`);
  bottomRandom(st, top.filter(u => u !== t));
} };
// Coleman Trebor: "each enemy base" is the opponent's base
A.TS26_019 = { played: (st, c) => { let n = 0; for (const q of opps(st, c)) n += damageBase(st, q, 1, { by: c.p }); if (n) healBase(st, c.p, n); } };
A.TS26_020 = { stat: (st, s, u) => (u === s && !isDamaged(st, s) ? { kw: { sentinel: true } } : null) };
// The Darksaber, Only the Strongest Shall Rule
A.TS26_022 = {
  stat: (st, s, u) => (host(st, s) === u ? { kw: { sentinel: true } } : null),
  played: (st, c) => { const h = c.ev.host; if (isUnit(st, h) && friendlyKeywords(st, c.p) >= 4) { ready(st, h); say(st, `${nameOf(st, h)} readies`); } },
};
A.TS26_023 = { played: (st, c) => cloneTroopers(st, c.p, 2), when: [{ ev: 'regroupStart', run: (st, c) => damage(st, c.me, 4) }] };
A.TS26_024 = { defend: (st, c) => damageBase(st, c.p, 1, { by: c.p }) };
A.TS26_025 = { played: (st, c) => {
  const h = c.ev.host;
  const t = pick(st, c, 'You may deal 1 damage to another friendly unit and attack with it', mine(st, c).filter(u => u !== h), { may: true, hint: 'ally' });
  if (t === null) return;
  damage(st, t, 1);
  if (isUnit(st, t) && canAttack(st, t)) attackWith(st, c.p, { filter: u => u === t });
} };
// Mother Talzin, Stealing the Spirit
A.TS26_026 = { defeated: (st, c) => {
  const q = pickOpp(st, c, 'Mother Talzin: look at which opponent\'s hand?'), hand = P(st, q).hand;
  if (!hand.length) return;
  peek(st, c.p, hand);
  const t = pickUnit(st, c.p, 'Discard a card from your opponent\'s hand', hand, { hint: 'best' });
  if (t === null) return;
  discardFromHand(st, q, t);
  draw(st, q, 1);
  if (data(st, t).t === 'unit') { addFx(st, { k: 'playFromDisc', p: c.p, u: t, noPenalty: 1, until: 'phase' }); say(st, `${seatName(st, c.p)} may play ${nameOf(st, t)} from ${seatName(st, q)}'s discard pile this phase, ignoring its aspect penalties`); }
} };
// Fortune and Glory, Hondo's Luxury Yacht
A.TS26_027 = {
  played: (st, c) => { const t = pick(st, c, 'Fortune and Glory captures a non-leader unit', all(st).filter(u => u !== c.me && nonLeader(st, u)), { hint: 'foe' }); if (t !== null) capture(st, c.me, t); },
  bounty: { label: 'A friendly unit captures a non-leader unit', run: (st, c) => {
    const f = pick(st, c, 'Choose a friendly unit to capture a non-leader unit', mine(st, c).filter(x => all(st).some(u => u !== x && nonLeader(st, u))), { hint: 'ally' });
    if (f === null) return;
    const t = pick(st, c, `${nameOf(st, f)} captures a non-leader unit`, all(st).filter(u => u !== f && nonLeader(st, u)), { hint: 'foe' });
    if (t !== null) capture(st, f, t);
  } },
};
A.TS26_028 = { played: (st, c) => {
  const t = pick(st, c, 'Give a friendly unit +2/+2 for this phase', mine(st, c), { hint: 'ally' });
  if (t === null) return;
  stFx(st, t, 2, 2);
  if (!isUnit(st, t)) return;
  const ar = arenaOf(st, t), pw = power(st, t);
  for (const u of foes(st, c).filter(x => arenaOf(st, x) === ar && power(st, x) < pw)) { exhaust(st, u); say(st, `${nameOf(st, u)} is exhausted`); }
} };
// Ziton Moj: "for each player" is both players
A.TS26_029 = { attack: (st, c) => {
  const a = pick(st, c, 'Deal 1 damage to a unit you control', mine(st, c), { hint: 'sac' });
  const bs = opps(st, c).map(q => pick(st, c, opps(st, c).length === 1 ? 'Deal 1 damage to an enemy unit' : `Deal 1 damage to a unit ${seatName(st, q)} controls`, units(st, q), { hint: 'foe' }));
  if (a !== null) damage(st, a, 1, { defer: true });
  for (const b of bs) if (b !== null) damage(st, b, 1, { defer: true });
  sweep(st);
} };
A.TS26_030 = { played: (st, c) => attackWith(st, c.p, { filter: u => u !== c.me, may: true, prompt: 'You may attack with another unit' }) };
A.TS26_034 = {
  // Fives, I Have Proof!: the When Played abilities of another unit in play, chosen as he enters (Forceteki: a pre-enter-play ability)
  preEnter: (st, c) => {
    card(st, c.me).wp = undefined;
    const t = pick(st, c, 'Fives may enter play with the "When Played" abilities of another unit in play', all(st).filter(u => !abilLost(st, u) && wpOf(st, u)), { may: true, hint: 'best' });
    if (t === null) return;
    card(st, c.me).wp = wpOf(st, t);
    say(st, `Fives enters play with the "When Played" abilities of ${nameOf(st, t)}`);
  },
  played: (st, c) => { const id = card(st, c.me).wp, a = id && REG.abil[id]; if (a && a.played) a.played(st, c); },
};
/** The card id whose When Played abilities unit u has (a Fives: the ones he copied). */
function wpOf(st, u) {
  const id = card(st, u).id;
  if (id === 'TS26_034') return card(st, u).wp;
  const a = REG.abil[id];
  return a && CARDS[id].t === 'unit' && a.played ? id : undefined;
}
A.TS26_036 = {
  costSelf: (st, u, p) => -2 * ph(st).played[p].filter(x => x !== u).length,
  played: (st, c) => { for (const u of all(st).filter(x => x !== c.me)) addFx(st, { k: 'st', u, p: -2, h: -2, until: 'phase' }); say(st, 'Each other unit gets -2/-2 for this phase'); sweep(st); },
};
const sailer = (st, c) => {
  if (!(ph(st).baseHealed || []).length) return;
  const t = pick(st, c, 'Give an Experience token to another Separatist unit', all(st).filter(u => u !== c.me && hasTrait(st, u, 'Separatist')), { hint: 'ally' });
  if (t !== null) giveExp(st, t);
};
A.TS26_038 = { played: sailer, attack: sailer };
A.TS26_039 = { defeated: (st, c) => {
  searchTop(st, c.p, 3, () => true, 1);
  const h = P(st, c.p).hand;
  if (!h.length) return;
  const t = pickUnit(st, c.p, 'Put a card from your hand on top of your deck', h, { hint: 'worst' });
  moveTo(st, t, 'deck');
  say(st, `${seatName(st, c.p)} puts a card from their hand on top of their deck`);
} };
A.TS26_040 = { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && hasTrait(st, u, 'Republic') ? { kw: { restore: 1 } } : null) };
A.TS26_041 = { played: (st, c) => { if (P(st, c.p).disc.length >= 5) healBase(st, c.p, 3); } };
// Relief Frigate: with two players, the base not chosen heals
A.TS26_042 = { played: (st, c) => {
  const b = pickUnitOrBase(st, c.p, 'Choose a base: each other base heals 3 damage', [], { hint: 'heal' });
  if (b === null) return;
  const chosen = Number(b.slice(1));
  for (const q of players(st)) if (q !== chosen) healBase(st, q, 3);
} };
A.TS26_043 = { attack: (st, c) => healBase(st, pickOpp(st, c, 'Wartime Refugee: which opponent heals 1 damage from their base?'), 1) };
A.TS26_049 = (() => {
  const council = (st, c) => {
    const droids = all(st).filter(u => isToken(st, u) && nameOf(st, u) === 'Battle Droid');
    const opts = [['droid', 'Create a Battle Droid token']];
    if (droids.length) opts.push(['exp', 'Give 2 Experience tokens to a Battle Droid token']);
    if (choose(st, c.p, 'Separatist Council: choose one', opts) === 'sexp') { const t = pick(st, c, 'Give 2 Experience tokens to a Battle Droid token', droids, { hint: 'ally' }); if (t !== null) giveExp(st, t, 2); } else battleDroids(st, c.p, 1);
  };
  return { played: council, attack: council };
})();
A.TS26_050 = { stat: (st, s, u) => { if (u !== s) return null; const n = resources(st, ctrlOf(st, s)); return { p: n, h: n, ...(!isDamaged(st, s) ? { kw: { sentinel: true } } : {}) }; } };
// Lom Pyke: "in player order, each opponent" is the one opponent; healing nothing (an undamaged base) is not doing it
A.TS26_051 = { played: (st, c) => {
  // in player order, each opponent may heal 5; then 2 Experience tokens to a unit for each who did
  let n = 0;
  for (const q of opps(st, c)) if (baseDmg(st, q) && yn(st, q, 'Lom Pyke: heal 5 damage from your base? If you do, your opponent gives 2 Experience tokens to a unit', { yes: 'Heal 5', no: 'No' }) && healBase(st, q, 5)) n++;
  for (let k = 0; k < n; k++) { const t = pick(st, c, 'Give 2 Experience tokens to a unit', all(st), { hint: 'ally' }); if (t !== null) giveExp(st, t, 2); }
} };
A.TS26_053 = { played: (st, c) => {
  for (const q of [c.p, ...opps(st, c)]) if (baseDmg(st, q) && yn(st, c.p, `Heal 2 damage from ${q === c.p ? 'your' : `${seatName(st, q)}'s`} base?`)) healBase(st, q, 2);
} };
A.TS26_054 = { defeated: (st, c) => { const t = pickUnit(st, pickOpp(st, c, 'Wartime Mercenaries: which opponent may give an Experience token?'), 'Wartime Mercenaries: you may give an Experience token to a unit', all(st), { may: true, hint: 'ally' }); if (t !== null) giveExp(st, t); } };
// Jedi General: the Republic leaders p controls (as a leader or a unit): their one leader
A.TS26_055 = { played: (st, c) => {
  const n = leaderCards(st, c.p).filter(l => hasTrait(st, l, 'Republic')).length;   // Twin Suns: both leaders
  for (const t of cloneTroopers(st, c.p, n)) giveExp(st, t);
} };
A.TS26_062 = { played: (st, c) => {
  const b = pickUnitOrBase(st, c.p, 'You may deal 2 damage to a base (its controller draws a card)', [], { may: true, hint: 'foe' });
  if (b === null) return;
  const q = Number(b.slice(1));
  if (damageBase(st, q, 2, { by: c.p })) draw(st, q, 1);
} };
// Wartime Pirate: the opponent chooses the unit
A.TS26_066 = { attack: (st, c) => { const t = pickUnit(st, pickOpp(st, c, 'Wartime Pirate: which opponent deals 1 damage to a unit?'), 'Wartime Pirate: deal 1 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 1); } };
A.TS26_067 = { played: (st, c) => { if (baseDmg(st, c.p) < 15) return; const b = pickUnitOrBase(st, c.p, 'Deal 2 damage to a base', [], { hint: 'foe' }); if (b !== null) hitAny(st, b, 2, c.p); } };
A.TS26_073 = { when: [{ ev: 'baseDamage', if: (st, c) => c.ev.combat && c.ev.p === c.p, may: 'deal 1 damage to a unit', run: (st, c) => { const t = pick(st, c, 'Deal 1 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 1); } }] };
A.TS26_075 = {
  stat: (st, s, u) => (u === s && (ph(st).attacks || []).some(a => a.t === 'base' && a.p !== ctrlOf(st, s)) ? { kw: { ambush: true } } : null),
  attack: (st, c) => { const t = pick(st, c, 'Give an enemy unit -3/-0 for this phase', foes(st, c), { hint: 'foe' }); if (t !== null) stFx(st, t, -3, 0); },
};
// Wartime Profiteer: "each opponent" is the one opponent
A.TS26_076 = { defeated: (st, c) => {
  for (const q of opps(st, c)) { const ex = P(st, q).res.filter(r => card(st, r).x); if (ex.length && yn(st, q, 'Wartime Profiteer: ready a resource?', { yes: 'Ready a resource', no: 'No' })) { ready(st, ex[0]); say(st, `${seatName(st, q)} readies a resource`); } }
} };
A.TS26_077 = { played: (st, c) => {
  if (!isUnit(st, c.me) || !canPay(st, c.p, 2) || !yn(st, c.p, 'Deployed Droideka: pay 2 resources to give it an Experience token and a Shield token?', { yes: 'Pay 2', no: 'No' })) return;
  pay(st, c.p, 2); giveExp(st, c.me); giveShield(st, c.me);
} };
A.TS26_078 = { when: [{ ev: 'attackBegins', if: (st, c) => isUnit(st, c.ev.u) && ctrlOf(st, c.ev.u) !== c.p, may: 'give an Experience token to the attacking enemy unit', run: (st, c) => giveExp(st, c.ev.u) }] };

// ---------------------------------------------------------------------------------------------
// Upgrades
// ---------------------------------------------------------------------------------------------
const lightsabers = (st, c) => {
  const t = pick(st, c, 'You may give a Shield token to an enemy unit (the next event you play this phase costs 2 less)', foes(st, c), { may: true, hint: 'foe' });
  if (t === null) return;
  giveShield(st, t);
  nextEventLess(st, c.p, 2);
};
A.TS26_035 = { grant: { attack: lightsabers, defeated: lightsabers } };
A.TS26_037 = {
  traits: (st, s, u) => (host(st, s) === u ? { del: ['Jedi'] } : null),
  stat: (st, s, u) => (host(st, s) === u ? { kw: { restore: 1 } } : null),
  played: (st, c) => { const t = pick(st, c, 'You may return a non-leader unit to its owner\'s hand', all(st).filter(x => nonLeader(st, x)), { may: true, hint: 'foe' }); if (t !== null) bounce(st, t); },
};
A.TS26_052 = { grant: {
  attack: (st, c) => giveExp(st, c.me),
  defeated: (st, c) => { const t = pick(st, c, 'Give an Experience token to a friendly unit', mine(st, c), { hint: 'ally' }); if (t !== null) giveExp(st, t); },
} };
// Rex's DC-17s: the attached unit's gained "when an enemy unit readies during the action phase: ready this unit" (once each round)
A.TS26_063 = { when: [{
  ev: 'readied',
  if: (st, c) => { const h = host(st, c.me); return G(st).phase === 'action' && h !== undefined && isUnit(st, h) && !abilLost(st, h) && isUnit(st, c.ev.u) && ctrlOf(st, c.ev.u) !== ctrlOf(st, h) && !!card(st, h).x && card(st, c.me).ur !== G(st).round; },
  run: (st, c) => { const h = host(st, c.me); card(st, c.me).ur = G(st).round; ready(st, h); say(st, `${nameOf(st, h)} readies (Rex's DC-17s)`); },
}] };
A.TS26_079 = { host: (st, h) => costOfCard(st, h) <= 4 };

// ---------------------------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------------------------
E('TS26_031', (st, c) => {
  const t = pick(st, c, 'Ready an enemy unit (then it can\'t attack your base or units you control this phase)', foes(st, c), { hint: 'foe' });
  const s = pick(st, c, 'Give a Shield token to a friendly unit', mine(st, c), { hint: 'ally' });
  if (t !== null && card(st, t).x) { ready(st, t); if (!card(st, t).x) { addFx(st, { k: 'noAtkVs', u: t, p: c.p, until: 'phase' }); say(st, `${nameOf(st, t)} readies; it can't attack ${seatName(st, c.p)}'s base or units this phase`); } }
  if (s !== null) giveShield(st, s);
});
E('TS26_032', (st, c) => {
  const u = playFromHand(st, c.p, { filter: x => data(st, x).t === 'unit', reduce: 4, may: true, prompt: 'Play a unit from your hand (it costs 4 less; then 4 damage to it)' });
  if (u !== null && isUnit(st, u)) damage(st, u, 4);
});
// Kouhun Assassination: "an opponent (of your choice)" is the opponent
E('TS26_033', (st, c) => {
  const q = pickOpp(st, c, 'Kouhun Assassination: choose an opponent'), h = P(st, q).hand;
  if (!h.length) return;
  const d = pickUnit(st, q, 'Kouhun Assassination: you may discard a card from your hand (if you do, your opponent gives a non-Vehicle unit -8/-8 for this phase)', h, { may: true, hint: 'worst' });
  if (d === null) { say(st, `${seatName(st, q)} discards nothing`); return; }
  discardFromHand(st, q, d);
  const t = pick(st, c, 'Give a non-Vehicle unit -8/-8 for this phase', all(st).filter(u => !hasTrait(st, u, 'Vehicle')), { hint: 'foe' });
  if (t !== null) stFx(st, t, -8, -8);
});
E('TS26_046', (st, c) => {
  const ts = pickMany(st, c.p, 'Give a Shield token to a non-Vehicle unit', all(st).filter(u => !hasTrait(st, u, 'Vehicle')), 2, { hint: 'ally' });
  for (const t of ts) giveShield(st, t);
  if (ts.some(t => ctrlOf(st, t) !== c.p)) draw(st, c.p, 1);
});
A.TS26_047 = { costSelf: lessPerLeader };
E('TS26_047', (st, c) => {
  const t = pick(st, c, 'Heal up to 3 damage from a unit and give a Shield token to it', all(st), { hint: 'ally' });
  if (t === null) return;
  const d = Math.min(3, card(st, t).d);
  if (d) heal(st, t, num(st, c.p, `Heal how much from ${nameOf(st, t)}?`, 1, d));
  giveShield(st, t);
});
E('TS26_048', (st, c) => { for (const u of foes(st, c).filter(x => ground(st, x))) addFx(st, { k: 'st', u, p: -2, h: -2, until: 'phase' }); say(st, 'Each enemy ground unit gets -2/-2 for this phase'); sweep(st); });
// Galactic Escalation: each player (both) resources the top card of their deck, exhausted
E('TS26_056', (st, c) => {
  for (const q of [c.p, ...opps(st, c)]) { const d = P(st, q).deck, top = d[d.length - 1]; if (top !== undefined) { addResource(st, q, top); say(st, `${seatName(st, q)} resources the top card of their deck`); } }
});
E('TS26_057', (st, c) => {
  const cands = P(st, c.p).disc.filter(u => data(st, u).t === 'unit' && !hasTrait(st, u, 'Vehicle') && canPlay(st, c.p, u));
  const u = pickUnit(st, c.p, 'Play a non-Vehicle unit from your discard pile (paying its cost); it gets an Experience token', cands, { hint: 'play' });
  if (u === null) return;
  playCard(st, c.p, u);
  if (isUnit(st, u)) giveExp(st, u);
});
E('TS26_058', (st, c) => {
  const t = pick(st, c, 'Give an Experience token to a friendly unit', mine(st, c), { hint: 'ally' });
  if (t !== null) giveExp(st, t);
  const n = mine(st, c).reduce((s, u) => s + card(st, u).ex, 0);
  if (!n) return;
  const d = pick(st, c, `You may deal ${n} damage to a unit`, all(st), { may: true, hint: 'foe' });
  if (d !== null) damage(st, d, n);
});
// Brothers: up to 2 unique units, one at a time; no combat damage to each attacker for its attack
E('TS26_059', (st, c) => {
  let first = null;
  for (let k = 0; k < 2; k++) {
    const u = pick(st, c, k ? 'You may attack with another unique unit (it takes no combat damage)' : 'You may attack with a unique unit (it takes no combat damage)', mine(st, c).filter(x => x !== first && isUnique(st, x) && canAttack(st, x)), { may: true, hint: 'ally' });
    if (u === null) return;
    addFx(st, { k: 'noCombatDmg', u, until: 'attack' });
    attackWith(st, c.p, { filter: x => x === u });
    first = u;
  }
});
A.TS26_060 = { costSelf: lessPerLeader };
E('TS26_060', (st, c) => { for (const t of pickMany(st, c.p, 'Give an Experience token to a unit', all(st), 3, { hint: 'ally' })) giveExp(st, t); });
A.TS26_061 = { costSelf: (st, u, p) => -units(st, p).length };
E('TS26_061', (st, c) => {
  const prey = f => foes(st, c).filter(t => nonLeader(st, t) && arenaOf(st, t) === arenaOf(st, f));
  const f = pick(st, c, 'Choose a friendly unit: it captures an enemy non-leader unit in its arena', mine(st, c).filter(u => prey(u).length), { hint: 'ally' });
  if (f === null) return;
  const t = pick(st, c, `${nameOf(st, f)} captures`, prey(f), { hint: 'foe' });
  if (t !== null) capture(st, f, t);
});
E('TS26_064', (st, c) => { damageBase(st, c.p, 2, { by: c.p }); draw(st, c.p, 2); });
// Arms Deal: "you and an opponent"
E('TS26_068', (st, c) => { const q = pickOpp(st, c, 'Arms Deal: which opponent draws 2 cards with you?'); draw(st, c.p, 2); draw(st, q, 2); });
E('TS26_069', (st, c) => {
  const t = pick(st, c, 'Deal 2 damage to a unit (if it is a Clone, ready it)', all(st), { hint: 'foe' });
  if (t === null) return;
  const clone = hasTrait(st, t, 'Clone');
  damage(st, t, 2);
  if (clone && isUnit(st, t)) { ready(st, t); say(st, `${nameOf(st, t)} readies`); }
});
E('TS26_070', (st, c) => {
  const t = pick(st, c, 'Deal 1 damage to an enemy unit', foes(st, c), { hint: 'foe' });
  if (t !== null) damage(st, t, 1);
  const n = foes(st, c).filter(x => isDamaged(st, x)).length;
  if (!n) return;
  const d = pick(st, c, `You may deal ${n} damage to a unit`, all(st), { may: true, hint: 'foe' });
  if (d !== null) damage(st, d, n);
});
A.TS26_071 = { costSelf: lessPerLeader };
E('TS26_071', (st, c) => { const t = pick(st, c, 'Deal 3 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 3); });
E('TS26_072', (st, c) => {
  const r = pick(st, c, 'Ready a unit', all(st), { hint: 'ally' });
  const d = pick(st, c, 'Deal 3 damage to a unit', all(st), { hint: 'foe' });
  if (r !== null) ready(st, r);
  if (d !== null) damage(st, d, 3);
});
// Reveal Intentions: both hands are revealed; in player order (Forceteki: the player first) each discards a card from the other's hand; then each draws
E('TS26_080', (st, c) => {
  // in player order from you; each discards from the hand of the player to their right (with two, the other player;
  // with more, the previous seat clockwise: GUESSES)
  const ring = clockwise(st, c.p);
  for (const a of ring) for (const b of ring) if (a !== b) peek(st, a, P(st, b).hand);
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring.length === 2 ? ring[1 - i] : ring[(i - 1 + ring.length) % ring.length];
    const h = P(st, b).hand;
    if (!h.length) continue;
    const t = pickUnit(st, a, `Discard a card from ${seatName(st, b)}'s hand`, h, { hint: 'best' });
    if (t !== null) discardFromHand(st, b, t);
  }
  for (const q of ring) draw(st, q, 1);
});
E('TS26_081', (st, c) => {
  const s = pick(st, c, 'Give a Shield token to a unit', all(st), { hint: 'ally' });
  const t = pick(st, c, 'Give a unit -3/-0 for this phase', all(st), { hint: 'foe' });
  if (s !== null) giveShield(st, s);
  if (t !== null) stFx(st, t, -3, 0);
});
E('TS26_082', (st, c) => { const us = all(st).filter(u => !isUnique(st, u)); for (const t of pickMany(st, c.p, 'Exhaust a non-unique unit', us, us.length, { hint: 'foe' })) exhaust(st, t); });
A.TS26_083 = { costSelf: lessPerLeader };
E('TS26_083', (st, c) => attackWith(st, c.p, { p: 2, kw: { saboteur: true }, prompt: 'Attack with a unit (+2/+0 and Saboteur for this attack)' }));
// Fearless Attack: +1/+0 for each unit the defending player (the opponent) controls
E('TS26_084', (st, c) => attackWith(st, c.p, { ...(opps(st, c).length === 1 ? { bonusFn: u => units(st, other(st, ctrlOf(st, u))).length } : { bonusT: (u, t) => units(st, t === 'base' ? opp(st, c) : /^b\d$/.test(t) ? Number(t.slice(1)) : ctrlOf(st, t)).length }), prompt: 'Attack with a unit (+1/+0 for each unit your opponent controls)' }));
