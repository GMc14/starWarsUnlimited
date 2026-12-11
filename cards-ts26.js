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
function twoPlayers(c) {
  if (G().p.length === 2) return [c.p, opp(c)];
  const out = [];
  for (let k = 0; k < 2; k++) out.push(Number(ask1(c.p, `Choose a player (${k + 1} of 2)`, players().filter(q => !out.includes(q)).map(q => ({ v: `p${q}`, label: q === c.p ? 'You' : seatName(q) })), { hint: 'me' }).slice(1)));
  return out;
}

/** p's leader units (a leader deployed as a unit, or a Vehicle a leader pilots). */
const leaderUnits = p => units(p).filter(isLeader);
/** "This event costs 1 less to play for each friendly leader unit." */
const lessPerLeader = (u, p) => -leaderUnits(p).length;
/** Units that entered play this phase: entries made under p (by: true), or every entry; those still in play under p's control. */
const enteredBy = p => (ph().entered || []).filter(e => e.p === p);
const enteredNow = (p, by) => [...new Set((ph().entered || []).filter(e => !by || e.p === p).map(e => e.u))].filter(u => isUnit(u) && ctrlOf(u) === p);
/** The different keywords a unit has (printed or gained; Bounty, Coordinate, Smuggle, Piloting and Plot count): Forceteki card.keywords. */
function kwSet(u) {
  const out = new Set(keywordsOf(u));
  const d = data(u), txt = (d.t === 'leader' ? (card(u).dep ? d.back : d.text) : d.text) || '';
  if (bountiesOf(u).length) out.add('bounty');
  if (abilOf(u).coord || /\bCoordinate\b/.test(txt)) out.add('coordinate');
  if (printedSmuggle(card(u).id)) out.add('smuggle');
  if (pilotingCost(u) !== null) out.add('piloting');
  if (/(^|\s)Plot(?= \(When you deploy|\s*$)/.test(txt)) out.add('plot');
  return out;
}
/** How many different keywords there are among p's units (The Darksaber). */
const friendlyKeywords = p => new Set(units(p).flatMap(u => [...kwSet(u)])).size;
/** Look at the top card of p's deck: play it (reduce: for that much less), discard it, or leave it there (Ahsoka Tano). */
function topChoice(c, reduce = 0) {
  const top = topCards(c.p, 1)[0];
  if (top === undefined) return;
  peek(c.p, [top]);
  const o = reduce ? { reduce } : {};
  const opts = [];
  if (canPlay(c.p, top, o)) opts.push(['play', reduce ? `Play ${nameOf(top)} (it costs ${reduce} less)` : `Play ${nameOf(top)} (paying its cost)`]);
  opts.push(['discard', `Discard ${nameOf(top)}`], ['leave', `Leave ${nameOf(top)} on top of your deck`]);
  const v = choose(c.p, `The top card of your deck is ${nameOf(top)}`, opts);
  if (v === 'splay') playCard(c.p, top, o);
  else if (v === 'sdiscard') { discardTop(c.p, 1); say(`${seatName(c.p)} discards ${nameOf(top)} from their deck`); }
}

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
// Count Dooku, Offering Aid: "Choose 2 players": with two players, both
A.TS26_001 = {
  lead: { action: [{ label: 'Both players heal 1 damage from their base and create a Battle Droid token', cost: { exh: 1 }, run: c => {
    const two = twoPlayers(c);
    for (const q of two) healBase(q, 1);
    for (const q of two) battleDroids(q, 1);
  } }] },
  unit: { attack: c => battleDroids(c.p, 2) },
};
// Anakin Skywalker, Protect Her At All Costs
const anakinCands = p => enteredNow(p, true);
A.TS26_002 = {
  lead: { action: [{ label: 'Give a Shield token to a friendly unit that entered play this phase', cost: { exh: 1 }, can: c => enteredBy(c.p).length >= 2 && anakinCands(c.p).length > 0, run: c => {
    const t = pick(c, 'Give a Shield token to a friendly unit that entered play this phase', anakinCands(c.p), { hint: 'ally' });
    if (t !== null) giveShield(t);
  } }] },
  unit: { attack: c => { const t = pick(c, 'Give a Shield token to another friendly unit that entered play this phase', enteredNow(c.p).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) giveShield(t); } },
};
// Maul, Collective Ambition
const maulAmbition = c => {
  const t = pick(c, 'Choose a unit: if it has more different keywords than Experience tokens, it gets an Experience token and 1 damage', all(), { hint: 'ally' });
  if (t === null) return;
  if (kwSet(t).size > card(t).ex) { giveExp(t); damage(t, 1); } else say(`${nameOf(t)} does not have more keywords than Experience tokens`);
};
A.TS26_003 = {
  lead: { action: [{ label: 'Choose a unit: an Experience token and 1 damage if it has more keywords than Experience tokens', cost: { exh: 1 }, run: maulAmbition }] },
  unit: { deployed: maulAmbition, attack: maulAmbition },
};
// Padmé Amidala, Follow My Lead
const padmeCands = (p, list) => list.filter(u => canAttack(u, { any: true, noBase: true }));
A.TS26_004 = {
  lead: { action: [{ label: 'Attack with a friendly unit that entered play this phase, even if exhausted (not a base)', cost: { exh: 1 }, can: c => enteredBy(c.p).length >= 2 && padmeCands(c.p, enteredNow(c.p, true)).length > 0, run: c => {
    const list = padmeCands(c.p, enteredNow(c.p, true));
    attackWith(c.p, { filter: u => list.includes(u), any: true, noBase: true, prompt: 'Attack with a unit that entered play this phase (it can\'t attack bases)' });
  } }] },
  unit: { completes: c => {
    const list = padmeCands(c.p, enteredNow(c.p).filter(u => u !== c.me));
    if (list.length) attackWith(c.p, { filter: u => list.includes(u), any: true, noBase: true, may: true, prompt: 'You may attack with another unit that entered play this phase, even if exhausted (not a base)' });
  } },
};
// Savage Opress, You Must Have Your Revenge: power read without his own Overwhelm (it changes no power)
let savBusy = false;
const mostPowerful = (p, u) => {
  if (savBusy) return false;
  savBusy = true;
  try { const us = units(p); return us.includes(u) && power(u) === Math.max(...us.map(power)); } finally { savBusy = false; }
};
A.TS26_005 = {
  lead: { stat: (s, u) => (ctrlOf(u) === ctrlOf(s) && mostPowerful(ctrlOf(s), u) ? { kw: { overwhelm: true } } : null) },
  unit: { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) ? { kw: { overwhelm: true } } : null) },
};
// Rex, No Other Option: readying an exhausted enemy unit is part of the cost
const nextEventLess = (p, n) => { addFx({ k: 'cost', p, n: -n, req: { type: 'event' }, once: 1, until: 'phase' }); say(`The next event ${seatName(p)} plays this phase costs ${n} less`); };
const readyable = c => foes(c).filter(u => card(u).x && !cantReady(u));
A.TS26_006 = {
  lead: { action: [{ label: 'Ready an exhausted enemy unit: the next event you play this phase costs 1 less', cost: { exh: 1 }, can: c => readyable(c).length > 0, run: c => {
    const t = pick(c, 'Ready an exhausted enemy unit (cost)', readyable(c), { hint: 'foe' });
    if (t === null) return;
    ready(t); say(`${nameOf(t)} readies`);
    nextEventLess(c.p, 1);
  } }] },
  unit: { attack: c => {
    const t = pick(c, 'You may ready an exhausted enemy unit (the next event you play this phase costs 2 less)', readyable(c), { may: true, hint: 'foe' });
    if (t === null) return;
    ready(t);
    if (!card(t).x) { say(`${nameOf(t)} readies`); nextEventLess(c.p, 2); }
  } },
};
// Asajj Ventress, Ambitious Apprentice
A.TS26_007 = {
  lead: { action: [{ label: 'Attack with a token unit; it gets +1/+0 for this attack', cost: { exh: 1 }, can: c => mine(c).some(u => isToken(u) && canAttack(u)), run: c => attackWith(c.p, { filter: isToken, p: 1 }) }] },
  unit: { stat: (s, u) => (u === s && (ph().atks || []).some(a => a.p === ctrlOf(s) && a.token) ? { p: 2 } : null) },
};
// Ahsoka Tano, I Have an Idea
A.TS26_008 = {
  lead: { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.t === 'event' && !card(c.me).x && P(c.p).deck.length > 0, may: 'exhaust Ahsoka Tano to look at the top card of your deck', run: c => { exhaust(c.me); topChoice(c, 0); } }] },
  unit: { completes: c => topChoice(c, 1) },
};

// ---------------------------------------------------------------------------------------------
// Bases: "for each friendly leader unit"
// ---------------------------------------------------------------------------------------------
A.TS26_009 = { epic: c => {
  const n = leaderUnits(c.p).length;
  for (let k = 0; k < n; k++) { const t = pick(c, `Give an Experience token to a unit (${k + 1} of ${n})`, all(), { hint: 'ally' }); if (t !== null) giveExp(t); }
} };
A.TS26_010 = { epic: c => {
  const n = leaderUnits(c.p).length;
  playFromHand(c.p, { filter: u => data(u).t === 'unit', reduce: n, prompt: `Play a unit from your hand (it costs ${n} less)` });
} };
A.TS26_011 = { epic: c => {
  const n = leaderUnits(c.p).length, ts = [];
  for (let k = 0; k < n; k++) { const t = pick(c, `You may deal 2 damage to a unit (${k + 1} of ${n})`, all(), { may: true, hint: 'foe' }); if (t !== null) ts.push(t); }
  for (const t of ts) damage(t, 2, { defer: true });
  sweep();
} };
A.TS26_012 = { epic: c => {
  const n = leaderUnits(c.p).length;
  const got = pickMany(c.p, 'Resource a card from your hand (it enters ready)', P(c.p).hand, n, { hint: 'worst' });
  for (const u of got) addResource(c.p, u, { ready: true });
  if (!got.length) return;
  say(`${seatName(c.p)} resources ${got.length === 1 ? 'a card' : `${got.length} cards`} ready; ${got.length === 1 ? 'a resource' : `${got.length} resources`} will be defeated at the start of the regroup phase`);
  addFx({ k: 'atRegroup', name: 'sundariPalace', p: c.p, n: got.length });
} };
REG.delayed.sundariPalace = f => {
  const r = P(f.p).res, n = Math.min(f.n, r.length);
  const got = pickMany(f.p, 'Sundari Palace: defeat a resource', r, n, { min: n, hint: 'res' });
  for (const u of got) moveTo(u, 'disc');
  if (got.length) say(`${seatName(f.p)} defeats ${got.length === 1 ? 'a resource' : `${got.length} resources`} (Sundari Palace)`);
};

// ---------------------------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------------------------
A.TS26_013 = {
  stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) && hasTrait(u, 'Separatist') ? { p: 1 } : null),
  when: [{ ev: 'unitDefeated', if: c => !c.ev.token, run: c => battleDroids(c.p, 1) }],
};
const yodaClone = c => { for (const t of cloneTroopers(c.p, 1)) kwFx(t, { sentinel: true }); };
A.TS26_014 = { costSelf: (u, p) => (resources(p) >= 7 ? -2 : 0), played: yodaClone, defeated: yodaClone };
// C-3PO, Die, Jedi Dogs!: his action only opponents of his controller may use (anyAction is offered to the other player)
A.TS26_015 = {
  played: c => takeControl(c.me, pickOpp(c, 'C-3PO: which opponent takes control of him?')),
  anyAction: [{ label: 'Deal damage equal to C-3PO\'s power to another ground unit', cost: { exh: 1 }, run: c => {
    const t = pick(c, `Deal ${power(c.me)} damage to another ground unit`, all().filter(u => u !== c.me && ground(u)), { hint: 'foe' });
    if (t !== null) damage(t, power(c.me));
  } }],
};
A.TS26_016 = { played: c => { for (const u of all()) kwFx(u, { restore: 1 }); say('Every unit gains Restore 1 for this phase'); } };
A.TS26_018 = { played: c => {
  const top = topCards(c.p, 8);
  if (!top.length) return;
  peek(c.p, top);
  const t = pickUnit(c.p, 'Choose a card to resource', top, { hint: 'best' });
  addResource(c.p, t);
  say(`${seatName(c.p)} resources a card from their deck`);
  bottomRandom(top.filter(u => u !== t));
} };
// Coleman Trebor: "each enemy base" is the opponent's base
A.TS26_019 = { played: c => { let n = 0; for (const q of opps(c)) n += damageBase(q, 1, { by: c.p }); if (n) healBase(c.p, n); } };
A.TS26_020 = { stat: (s, u) => (u === s && !isDamaged(s) ? { kw: { sentinel: true } } : null) };
// The Darksaber, Only the Strongest Shall Rule
A.TS26_022 = {
  stat: (s, u) => (host(s) === u ? { kw: { sentinel: true } } : null),
  played: c => { const h = c.ev.host; if (isUnit(h) && friendlyKeywords(c.p) >= 4) { ready(h); say(`${nameOf(h)} readies`); } },
};
A.TS26_023 = { played: c => cloneTroopers(c.p, 2), when: [{ ev: 'regroupStart', run: c => damage(c.me, 4) }] };
A.TS26_024 = { defend: c => damageBase(c.p, 1, { by: c.p }) };
A.TS26_025 = { played: c => {
  const h = c.ev.host;
  const t = pick(c, 'You may deal 1 damage to another friendly unit and attack with it', mine(c).filter(u => u !== h), { may: true, hint: 'ally' });
  if (t === null) return;
  damage(t, 1);
  if (isUnit(t) && canAttack(t)) attackWith(c.p, { filter: u => u === t });
} };
// Mother Talzin, Stealing the Spirit
A.TS26_026 = { defeated: c => {
  const q = pickOpp(c, 'Mother Talzin: look at which opponent\'s hand?'), hand = P(q).hand;
  if (!hand.length) return;
  peek(c.p, hand);
  const t = pickUnit(c.p, 'Discard a card from your opponent\'s hand', hand, { hint: 'best' });
  if (t === null) return;
  discardFromHand(q, t);
  draw(q, 1);
  if (data(t).t === 'unit') { addFx({ k: 'playFromDisc', p: c.p, u: t, noPenalty: 1, until: 'phase' }); say(`${seatName(c.p)} may play ${nameOf(t)} from ${seatName(q)}'s discard pile this phase, ignoring its aspect penalties`); }
} };
// Fortune and Glory, Hondo's Luxury Yacht
A.TS26_027 = {
  played: c => { const t = pick(c, 'Fortune and Glory captures a non-leader unit', all().filter(u => u !== c.me && nonLeader(u)), { hint: 'foe' }); if (t !== null) capture(c.me, t); },
  bounty: { label: 'A friendly unit captures a non-leader unit', run: c => {
    const f = pick(c, 'Choose a friendly unit to capture a non-leader unit', mine(c).filter(x => all().some(u => u !== x && nonLeader(u))), { hint: 'ally' });
    if (f === null) return;
    const t = pick(c, `${nameOf(f)} captures a non-leader unit`, all().filter(u => u !== f && nonLeader(u)), { hint: 'foe' });
    if (t !== null) capture(f, t);
  } },
};
A.TS26_028 = { played: c => {
  const t = pick(c, 'Give a friendly unit +2/+2 for this phase', mine(c), { hint: 'ally' });
  if (t === null) return;
  stFx(t, 2, 2);
  if (!isUnit(t)) return;
  const ar = arenaOf(t), pw = power(t);
  for (const u of foes(c).filter(x => arenaOf(x) === ar && power(x) < pw)) { exhaust(u); say(`${nameOf(u)} is exhausted`); }
} };
// Ziton Moj: "for each player" is both players
A.TS26_029 = { attack: c => {
  const a = pick(c, 'Deal 1 damage to a unit you control', mine(c), { hint: 'sac' });
  const bs = opps(c).map(q => pick(c, opps(c).length === 1 ? 'Deal 1 damage to an enemy unit' : `Deal 1 damage to a unit ${seatName(q)} controls`, units(q), { hint: 'foe' }));
  if (a !== null) damage(a, 1, { defer: true });
  for (const b of bs) if (b !== null) damage(b, 1, { defer: true });
  sweep();
} };
A.TS26_030 = { played: c => attackWith(c.p, { filter: u => u !== c.me, may: true, prompt: 'You may attack with another unit' }) };
A.TS26_034 = {
  // Fives, I Have Proof!: the When Played abilities of another unit in play, chosen as he enters (Forceteki: a pre-enter-play ability)
  preEnter: c => {
    card(c.me).wp = undefined;
    const t = pick(c, 'Fives may enter play with the "When Played" abilities of another unit in play', all().filter(u => !abilLost(u) && wpOf(u)), { may: true, hint: 'best' });
    if (t === null) return;
    card(c.me).wp = wpOf(t);
    say(`Fives enters play with the "When Played" abilities of ${nameOf(t)}`);
  },
  played: c => { const id = card(c.me).wp, a = id && REG.abil[id]; if (a && a.played) a.played(c); },
};
/** The card id whose When Played abilities unit u has (a Fives: the ones he copied). */
function wpOf(u) {
  const id = card(u).id;
  if (id === 'TS26_034') return card(u).wp;
  const a = REG.abil[id];
  return a && CARDS[id].t === 'unit' && a.played ? id : undefined;
}
A.TS26_036 = {
  costSelf: (u, p) => -2 * ph().played[p].filter(x => x !== u).length,
  played: c => { for (const u of all().filter(x => x !== c.me)) addFx({ k: 'st', u, p: -2, h: -2, until: 'phase' }); say('Each other unit gets -2/-2 for this phase'); sweep(); },
};
const sailer = c => {
  if (!(ph().baseHealed || []).length) return;
  const t = pick(c, 'Give an Experience token to another Separatist unit', all().filter(u => u !== c.me && hasTrait(u, 'Separatist')), { hint: 'ally' });
  if (t !== null) giveExp(t);
};
A.TS26_038 = { played: sailer, attack: sailer };
A.TS26_039 = { defeated: c => {
  searchTop(c.p, 3, () => true, 1);
  const h = P(c.p).hand;
  if (!h.length) return;
  const t = pickUnit(c.p, 'Put a card from your hand on top of your deck', h, { hint: 'worst' });
  moveTo(t, 'deck');
  say(`${seatName(c.p)} puts a card from their hand on top of their deck`);
} };
A.TS26_040 = { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) && hasTrait(u, 'Republic') ? { kw: { restore: 1 } } : null) };
A.TS26_041 = { played: c => { if (P(c.p).disc.length >= 5) healBase(c.p, 3); } };
// Relief Frigate: with two players, the base not chosen heals
A.TS26_042 = { played: c => {
  const b = pickUnitOrBase(c.p, 'Choose a base: each other base heals 3 damage', [], { hint: 'heal' });
  if (b === null) return;
  const chosen = Number(b.slice(1));
  for (const q of players()) if (q !== chosen) healBase(q, 3);
} };
A.TS26_043 = { attack: c => healBase(pickOpp(c, 'Wartime Refugee: which opponent heals 1 damage from their base?'), 1) };
A.TS26_049 = (() => {
  const council = c => {
    const droids = all().filter(u => isToken(u) && nameOf(u) === 'Battle Droid');
    const opts = [['droid', 'Create a Battle Droid token']];
    if (droids.length) opts.push(['exp', 'Give 2 Experience tokens to a Battle Droid token']);
    if (choose(c.p, 'Separatist Council: choose one', opts) === 'sexp') { const t = pick(c, 'Give 2 Experience tokens to a Battle Droid token', droids, { hint: 'ally' }); if (t !== null) giveExp(t, 2); } else battleDroids(c.p, 1);
  };
  return { played: council, attack: council };
})();
A.TS26_050 = { stat: (s, u) => { if (u !== s) return null; const n = resources(ctrlOf(s)); return { p: n, h: n, ...(!isDamaged(s) ? { kw: { sentinel: true } } : {}) }; } };
// Lom Pyke: "in player order, each opponent" is the one opponent; healing nothing (an undamaged base) is not doing it
A.TS26_051 = { played: c => {
  // in player order, each opponent may heal 5; then 2 Experience tokens to a unit for each who did
  let n = 0;
  for (const q of opps(c)) if (baseDmg(q) && yn(q, 'Lom Pyke: heal 5 damage from your base? If you do, your opponent gives 2 Experience tokens to a unit', { yes: 'Heal 5', no: 'No' }) && healBase(q, 5)) n++;
  for (let k = 0; k < n; k++) { const t = pick(c, 'Give 2 Experience tokens to a unit', all(), { hint: 'ally' }); if (t !== null) giveExp(t, 2); }
} };
A.TS26_053 = { played: c => {
  for (const q of [c.p, ...opps(c)]) if (baseDmg(q) && yn(c.p, `Heal 2 damage from ${q === c.p ? 'your' : `${seatName(q)}'s`} base?`)) healBase(q, 2);
} };
A.TS26_054 = { defeated: c => { const t = pickUnit(pickOpp(c, 'Wartime Mercenaries: which opponent may give an Experience token?'), 'Wartime Mercenaries: you may give an Experience token to a unit', all(), { may: true, hint: 'ally' }); if (t !== null) giveExp(t); } };
// Jedi General: the Republic leaders p controls (as a leader or a unit): their one leader
A.TS26_055 = { played: c => {
  const n = leaderCards(c.p).filter(l => hasTrait(l, 'Republic')).length;   // Twin Suns: both leaders
  for (const t of cloneTroopers(c.p, n)) giveExp(t);
} };
A.TS26_062 = { played: c => {
  const b = pickUnitOrBase(c.p, 'You may deal 2 damage to a base (its controller draws a card)', [], { may: true, hint: 'foe' });
  if (b === null) return;
  const q = Number(b.slice(1));
  if (damageBase(q, 2, { by: c.p })) draw(q, 1);
} };
// Wartime Pirate: the opponent chooses the unit
A.TS26_066 = { attack: c => { const t = pickUnit(pickOpp(c, 'Wartime Pirate: which opponent deals 1 damage to a unit?'), 'Wartime Pirate: deal 1 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 1); } };
A.TS26_067 = { played: c => { if (baseDmg(c.p) < 15) return; const b = pickUnitOrBase(c.p, 'Deal 2 damage to a base', [], { hint: 'foe' }); if (b !== null) hitAny(b, 2, c.p); } };
A.TS26_073 = { when: [{ ev: 'baseDamage', if: c => c.ev.combat && c.ev.p === c.p, may: 'deal 1 damage to a unit', run: c => { const t = pick(c, 'Deal 1 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 1); } }] };
A.TS26_075 = {
  stat: (s, u) => (u === s && (ph().attacks || []).some(a => a.t === 'base' && a.p !== ctrlOf(s)) ? { kw: { ambush: true } } : null),
  attack: c => { const t = pick(c, 'Give an enemy unit -3/-0 for this phase', foes(c), { hint: 'foe' }); if (t !== null) stFx(t, -3, 0); },
};
// Wartime Profiteer: "each opponent" is the one opponent
A.TS26_076 = { defeated: c => {
  for (const q of opps(c)) { const ex = P(q).res.filter(r => card(r).x); if (ex.length && yn(q, 'Wartime Profiteer: ready a resource?', { yes: 'Ready a resource', no: 'No' })) { ready(ex[0]); say(`${seatName(q)} readies a resource`); } }
} };
A.TS26_077 = { played: c => {
  if (!isUnit(c.me) || !canPay(c.p, 2) || !yn(c.p, 'Deployed Droideka: pay 2 resources to give it an Experience token and a Shield token?', { yes: 'Pay 2', no: 'No' })) return;
  pay(c.p, 2); giveExp(c.me); giveShield(c.me);
} };
A.TS26_078 = { when: [{ ev: 'attackBegins', if: c => isUnit(c.ev.u) && ctrlOf(c.ev.u) !== c.p, may: 'give an Experience token to the attacking enemy unit', run: c => giveExp(c.ev.u) }] };

// ---------------------------------------------------------------------------------------------
// Upgrades
// ---------------------------------------------------------------------------------------------
const lightsabers = c => {
  const t = pick(c, 'You may give a Shield token to an enemy unit (the next event you play this phase costs 2 less)', foes(c), { may: true, hint: 'foe' });
  if (t === null) return;
  giveShield(t);
  nextEventLess(c.p, 2);
};
A.TS26_035 = { grant: { attack: lightsabers, defeated: lightsabers } };
A.TS26_037 = {
  traits: (s, u) => (host(s) === u ? { del: ['Jedi'] } : null),
  stat: (s, u) => (host(s) === u ? { kw: { restore: 1 } } : null),
  played: c => { const t = pick(c, 'You may return a non-leader unit to its owner\'s hand', all().filter(nonLeader), { may: true, hint: 'foe' }); if (t !== null) bounce(t); },
};
A.TS26_052 = { grant: {
  attack: c => giveExp(c.me),
  defeated: c => { const t = pick(c, 'Give an Experience token to a friendly unit', mine(c), { hint: 'ally' }); if (t !== null) giveExp(t); },
} };
// Rex's DC-17s: the attached unit's gained "when an enemy unit readies during the action phase: ready this unit" (once each round)
A.TS26_063 = { when: [{
  ev: 'readied',
  if: c => { const h = host(c.me); return G().phase === 'action' && h !== undefined && isUnit(h) && !abilLost(h) && isUnit(c.ev.u) && ctrlOf(c.ev.u) !== ctrlOf(h) && !!card(h).x && card(c.me).ur !== G().round; },
  run: c => { const h = host(c.me); card(c.me).ur = G().round; ready(h); say(`${nameOf(h)} readies (Rex's DC-17s)`); },
}] };
A.TS26_079 = { host: h => costOfCard(h) <= 4 };

// ---------------------------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------------------------
E('TS26_031', c => {
  const t = pick(c, 'Ready an enemy unit (then it can\'t attack your base or units you control this phase)', foes(c), { hint: 'foe' });
  const s = pick(c, 'Give a Shield token to a friendly unit', mine(c), { hint: 'ally' });
  if (t !== null && card(t).x) { ready(t); if (!card(t).x) { addFx({ k: 'noAtkVs', u: t, p: c.p, until: 'phase' }); say(`${nameOf(t)} readies; it can't attack ${seatName(c.p)}'s base or units this phase`); } }
  if (s !== null) giveShield(s);
});
E('TS26_032', c => {
  const u = playFromHand(c.p, { filter: x => data(x).t === 'unit', reduce: 4, may: true, prompt: 'Play a unit from your hand (it costs 4 less; then 4 damage to it)' });
  if (u !== null && isUnit(u)) damage(u, 4);
});
// Kouhun Assassination: "an opponent (of your choice)" is the opponent
E('TS26_033', c => {
  const q = pickOpp(c, 'Kouhun Assassination: choose an opponent'), h = P(q).hand;
  if (!h.length) return;
  const d = pickUnit(q, 'Kouhun Assassination: you may discard a card from your hand (if you do, your opponent gives a non-Vehicle unit -8/-8 for this phase)', h, { may: true, hint: 'worst' });
  if (d === null) { say(`${seatName(q)} discards nothing`); return; }
  discardFromHand(q, d);
  const t = pick(c, 'Give a non-Vehicle unit -8/-8 for this phase', all().filter(u => !hasTrait(u, 'Vehicle')), { hint: 'foe' });
  if (t !== null) stFx(t, -8, -8);
});
E('TS26_046', c => {
  const ts = pickMany(c.p, 'Give a Shield token to a non-Vehicle unit', all().filter(u => !hasTrait(u, 'Vehicle')), 2, { hint: 'ally' });
  for (const t of ts) giveShield(t);
  if (ts.some(t => ctrlOf(t) !== c.p)) draw(c.p, 1);
});
A.TS26_047 = { costSelf: lessPerLeader };
E('TS26_047', c => {
  const t = pick(c, 'Heal up to 3 damage from a unit and give a Shield token to it', all(), { hint: 'ally' });
  if (t === null) return;
  const d = Math.min(3, card(t).d);
  if (d) heal(t, num(c.p, `Heal how much from ${nameOf(t)}?`, 1, d));
  giveShield(t);
});
E('TS26_048', c => { for (const u of foes(c).filter(ground)) addFx({ k: 'st', u, p: -2, h: -2, until: 'phase' }); say('Each enemy ground unit gets -2/-2 for this phase'); sweep(); });
// Galactic Escalation: each player (both) resources the top card of their deck, exhausted
E('TS26_056', c => {
  for (const q of [c.p, ...opps(c)]) { const d = P(q).deck, top = d[d.length - 1]; if (top !== undefined) { addResource(q, top); say(`${seatName(q)} resources the top card of their deck`); } }
});
E('TS26_057', c => {
  const cands = P(c.p).disc.filter(u => data(u).t === 'unit' && !hasTrait(u, 'Vehicle') && canPlay(c.p, u));
  const u = pickUnit(c.p, 'Play a non-Vehicle unit from your discard pile (paying its cost); it gets an Experience token', cands, { hint: 'play' });
  if (u === null) return;
  playCard(c.p, u);
  if (isUnit(u)) giveExp(u);
});
E('TS26_058', c => {
  const t = pick(c, 'Give an Experience token to a friendly unit', mine(c), { hint: 'ally' });
  if (t !== null) giveExp(t);
  const n = mine(c).reduce((s, u) => s + card(u).ex, 0);
  if (!n) return;
  const d = pick(c, `You may deal ${n} damage to a unit`, all(), { may: true, hint: 'foe' });
  if (d !== null) damage(d, n);
});
// Brothers: up to 2 unique units, one at a time; no combat damage to each attacker for its attack
E('TS26_059', c => {
  let first = null;
  for (let k = 0; k < 2; k++) {
    const u = pick(c, k ? 'You may attack with another unique unit (it takes no combat damage)' : 'You may attack with a unique unit (it takes no combat damage)', mine(c).filter(x => x !== first && isUnique(x) && canAttack(x)), { may: true, hint: 'ally' });
    if (u === null) return;
    addFx({ k: 'noCombatDmg', u, until: 'attack' });
    attackWith(c.p, { filter: x => x === u });
    first = u;
  }
});
A.TS26_060 = { costSelf: lessPerLeader };
E('TS26_060', c => { for (const t of pickMany(c.p, 'Give an Experience token to a unit', all(), 3, { hint: 'ally' })) giveExp(t); });
A.TS26_061 = { costSelf: (u, p) => -units(p).length };
E('TS26_061', c => {
  const prey = f => foes(c).filter(t => nonLeader(t) && arenaOf(t) === arenaOf(f));
  const f = pick(c, 'Choose a friendly unit: it captures an enemy non-leader unit in its arena', mine(c).filter(u => prey(u).length), { hint: 'ally' });
  if (f === null) return;
  const t = pick(c, `${nameOf(f)} captures`, prey(f), { hint: 'foe' });
  if (t !== null) capture(f, t);
});
E('TS26_064', c => { damageBase(c.p, 2, { by: c.p }); draw(c.p, 2); });
// Arms Deal: "you and an opponent"
E('TS26_068', c => { const q = pickOpp(c, 'Arms Deal: which opponent draws 2 cards with you?'); draw(c.p, 2); draw(q, 2); });
E('TS26_069', c => {
  const t = pick(c, 'Deal 2 damage to a unit (if it is a Clone, ready it)', all(), { hint: 'foe' });
  if (t === null) return;
  const clone = hasTrait(t, 'Clone');
  damage(t, 2);
  if (clone && isUnit(t)) { ready(t); say(`${nameOf(t)} readies`); }
});
E('TS26_070', c => {
  const t = pick(c, 'Deal 1 damage to an enemy unit', foes(c), { hint: 'foe' });
  if (t !== null) damage(t, 1);
  const n = foes(c).filter(isDamaged).length;
  if (!n) return;
  const d = pick(c, `You may deal ${n} damage to a unit`, all(), { may: true, hint: 'foe' });
  if (d !== null) damage(d, n);
});
A.TS26_071 = { costSelf: lessPerLeader };
E('TS26_071', c => { const t = pick(c, 'Deal 3 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 3); });
E('TS26_072', c => {
  const r = pick(c, 'Ready a unit', all(), { hint: 'ally' });
  const d = pick(c, 'Deal 3 damage to a unit', all(), { hint: 'foe' });
  if (r !== null) ready(r);
  if (d !== null) damage(d, 3);
});
// Reveal Intentions: both hands are revealed; in player order (Forceteki: the player first) each discards a card from the other's hand; then each draws
E('TS26_080', c => {
  // in player order from you; each discards from the hand of the player to their right (with two, the other player;
  // with more, the previous seat clockwise: GUESSES)
  const ring = clockwise(c.p);
  for (const a of ring) for (const b of ring) if (a !== b) peek(a, P(b).hand);
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring.length === 2 ? ring[1 - i] : ring[(i - 1 + ring.length) % ring.length];
    const h = P(b).hand;
    if (!h.length) continue;
    const t = pickUnit(a, `Discard a card from ${seatName(b)}'s hand`, h, { hint: 'best' });
    if (t !== null) discardFromHand(b, t);
  }
  for (const q of ring) draw(q, 1);
});
E('TS26_081', c => {
  const s = pick(c, 'Give a Shield token to a unit', all(), { hint: 'ally' });
  const t = pick(c, 'Give a unit -3/-0 for this phase', all(), { hint: 'foe' });
  if (s !== null) giveShield(s);
  if (t !== null) stFx(t, -3, 0);
});
E('TS26_082', c => { const us = all().filter(u => !isUnique(u)); for (const t of pickMany(c.p, 'Exhaust a non-unique unit', us, us.length, { hint: 'foe' })) exhaust(t); });
A.TS26_083 = { costSelf: lessPerLeader };
E('TS26_083', c => attackWith(c.p, { p: 2, kw: { saboteur: true }, prompt: 'Attack with a unit (+2/+0 and Saboteur for this attack)' }));
// Fearless Attack: +1/+0 for each unit the defending player (the opponent) controls
E('TS26_084', c => attackWith(c.p, { ...(opps(c).length === 1 ? { bonusFn: u => units(other(ctrlOf(u))).length } : { bonusT: (u, t) => units(t === 'base' ? opp(c) : /^b\d$/.test(t) ? Number(t.slice(1)) : ctrlOf(t)).length }), prompt: 'Attack with a unit (+1/+0 for each unit your opponent controls)' }));
