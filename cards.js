/**
 * cards.js — the abilities of every Spark of Rebellion card, registered in REG.abil[<set>_<number>].
 *
 * A card's entry (all optional):
 * Every hook below is called with `st` (the match) as its first argument, before the ones shown: played(st, c), stat(st, src, u).
 *   played(c)     When Played (a unit, or an upgrade as it attaches: c.ev.host)
 *   attack(c)     On Attack (c.ev.t: the defender's uid, or 'base')
 *   defend(c)     "When this unit is attacked"
 *   combat(c)     "When this unit deals combat damage" (c.ev.toBase, c.ev.tUnit, c.ev.t)
 *   completes(c)  "When this unit completes an attack" (c.ev.defeated, c.ev.excess)
 *   defeated(c)   When Defeated (the card is already in the discard pile; c.p is who controlled it)
 *   event(c)      an event's ability
 *   action: [{ label, cost: { exh, res, defeatSelf, defeatFriendly }, can?(c), run(c) }]   Action [cost]: …
 *   stat(src, u)  a constant ability: what it gives unit u now ({ p, h, kw: { sentinel: true, raid: 1, … } })
 *   when: [{ ev, if?(c), may?, run(c) }]   abilities that trigger on game events (unitDefeated, played, leavesPlay,
 *                 baseDamaged, phaseStart, regroupReady, attackBegins, attackEnds)
 *   costSelf(u, p) / costMod(src, p, u, o) / extraCost(src, p, u) / noPenalty(src, p, u) / altCost(card)   costs
 *   grant: { attack(c), … }   an upgrade's "attached unit gains: …" (c.me is the attached unit)
 *   onAttach(c) / onDetach(c)  an upgrade becoming attached / unattached
 *   Engine hooks added with Twilight of the Republic (core.js / rules.js):
 *   coord: { … }  Coordinate: these entries are in force while the controller has 3 or more units (any key above)
 *   giveAction(src, u) → [action entries] for unit u (Satine Kryze, Strategic Acumen); giveDefeated(src, u) → fn, a
 *                 When Defeated u gains (Nala Se); giveSelf: { attack(src, u) → fn, … } triggered abilities u gains
 *   upDefeated(c) an upgrade's own When Defeated (Roger Roger); host(h, p) which units an upgrade may attach to
 *   twoDefenders  "can attack 2 units instead of 1"; tokensReady: your token units enter ready; blankLeaders: leaders
 *                 lose their abilities (Brain Invaders); noBaseHeal: bases can't be healed; immune (an upgrade): the
 *                 attached unit can't be defeated or returned to hand by enemy abilities (Shadowed Intentions)
 *   Exploit N is read from the card text (or o.exploit / fx { k: 'exploit', p, n, req, once }) by rules.js playCard.
 *   Tokens: createToken(p, id, n, { ready }), battleDroids(p, n), cloneTroopers(p, n) in core.js.
 * A leader is { lead: { … its leader side … }, unit: { … its unit side, deployed(c) … } }; a base { epic(c) }. A
 * double-sided leader (Chancellor Palpatine) has back: { … } for its flipped side (card.flip) and sides: [front, back]
 * card data.
 * c = { me: the card's uid, p: its controller, ev: what triggered it }. Keywords printed at the start of a card's text
 * (Sentinel, Raid 2, …) come from the card data (core.js printedKw): cards with nothing else need no entry here.
 * Forceteki (github.com/SWU-Karabast/forceteki, server/game/cards/01_SOR) was the reference for each ruling.
 */
import { see } from '../common/lib/known.js?v=20261208';
import {
  REG, G, card, data, nameOf, ctrlOf, ownerOf, other, P, say, isLeader, isUnit, units, hasTrait, isUnique, costOfCard, aspectsOf, hasAspect,
  power, remaining, isDamaged, kwOf, hasKw, resources, readyRes, hasInitiative, pickUnit, pickMany, yn, choose, num, ask1, pickPlayer,
  moveTo, shuffleDeck, draw, topCards, discardFromHand, discardTop, putOnBottom, addResource, addFx, damage, damageBase, healBase, heal,
  giveExp, giveShield, exhaust, ready, defeat, defeatAll, bounce, takeControl, upgradesOn, defeatUpgrade, detach, sweep, arenaOf, ph, rnd, baseLeft, CARDS, GRANTS, seatName,
  KW_ONLY,
  atHome, leadersHome, opponents, players, idOf, zoneOf, toDeck,
} from './core.js';
import { attackWith, playCard, canPlay, doAttack, attackTargets, deployLeader, pay, canAttack, canPay, funds } from './rules.js';

const A = REG.abil;
/** The opponent with two players; with more, the next opponent clockwise (only where the card's wording leaves no choice). */
const opp = (st, c) => other(st, c.p);
/** Every enemy unit: the units of each opponent (all of them with three or more players). */
const foes = (st, c) => opponents(st, c.p).flatMap(x => units(st, x));
const mine = (st, c) => units(st, c.p);
const all = st => players(st).flatMap(x => units(st, x));
/** "Each opponent" / "opponents": every opponent still in, clockwise. */
const opps = (st, c) => opponents(st, c.p);
/**
 * "An opponent" (CR 11.4.2): the player who played or controls the card chooses which opponent; no question when only
 * one is possible (two players, or o.filter leaves one). Returns the seat.
 */
function pickOpp(st, c, prompt = 'Choose an opponent', o = {}) {
  const every = opponents(st, c.p), qs = o.filter ? every.filter(o.filter) : every;
  const list = qs.length ? qs : every;
  if (list.length <= 1) return list.length ? list[0] : other(st, c.p);
  return Number(ask1(st, c.p, prompt, list.map(q => ({ v: `p${q}`, label: seatName(st, q) })), { hint: o.hint || 'opp' }).slice(1));
}
/**
 * n "enemy resources" (Scanning Officer, Elia Kane, The Wrong Ride): the card does not say "one player's", so with three or
 * more players they can come from any of the opponents (Karabast's Twin Suns rulings R29). The card's player says whose
 * each one is; which of that player's face-down resources it is, is drawn at random. Returns [{ r, q }].
 */
function enemyRes(st, c, n, what, pool = q => st.g.P[q].res) {
  const left = new Map(opps(st, c).map(q => [q, pool(q).slice()])), out = [];
  while (out.length < n) {
    const qs = [...left.keys()].filter(q => left.get(q).length); if (!qs.length) break;
    const q = qs.length === 1 ? qs[0] : pickOpp(st, c, `${what} ${out.length + 1} of ${n}: whose resource?`, { hint: 'foe', filter: s => qs.includes(s) });
    const l = left.get(q); out.push({ r: l.splice(Math.floor(rnd(st) * l.length), 1)[0], q });
  }
  return out;
}
/** "The defending player" during an attack: the defender's controller or the attacked base's owner. */
const defender = (st, c) => { const a = G(st).atk; return a && a.q !== undefined ? a.q : a && a.t !== 'base' && G(st).code[a.t] && ctrlOf(st, a.t) !== c.p ? ctrlOf(st, a.t) : other(st, c.p); };
/** Each defending player: two when a unit attacks units of two opponents (Darth Maul in Twin Suns). */
export const defenders = (st, c) => { const a = G(st).atk; return a && a.q2 !== undefined ? [a.q, a.q2] : [defender(st, c)]; };
const stFx = (st, u, p, h, until = 'phase') => { if (isUnit(st, u)) { addFx(st, { k: 'mod', u, v: { p, h }, until }); say(st, `${nameOf(st, u)} gets ${p >= 0 ? '+' : ''}${p}/${h >= 0 ? '+' : ''}${h}`); sweep(st); } };
const kwFx = (st, u, kw, until = 'phase') => { if (isUnit(st, u)) addFx(st, { k: 'mod', u, v: { kw }, until }); };
const pick = (st, c, prompt, cands, o = {}) => pickUnit(st, c.p, prompt, cands, o);
const nonLeader = (st, u) => !isLeader(st, u);
const ground = (st, u) => arenaOf(st, u) === 'ground';
const atkNow = st => G(st).atk;
const hasForce = (st, p) => units(st, p).some(u => hasTrait(st, u, 'Force'));
const controls = (st, p, name) => units(st, p).some(u => nameOf(st, u) === name) || leadersHome(st, p).some(l => nameOf(st, l) === name);
const playedThisPhase = (st, c) => ph(st).played[c.p].filter(u => u !== c.me);
/** p looks at these cards. Cards in the other player's hand stay known while they stay there (common/lib/known.js). */
const peek = (st, p, uids) => {
  G(st).peek[p] = [...new Set([...(G(st).peek[p] || []), ...uids])];
  const inHand = uids.filter(u => zoneOf(st, u) === 'hand' && ownerOf(st, u) !== p);
  if (inHand.length) { see(G(st), p, inHand, `hand:${ownerOf(st, inHand[0])}`); say(st, `${seatName(st, p)} sees ${inHand.map(u => nameOf(st, u)).join(', ')}`); }
};

/** A unit or a base: the uid, or 'b0' / 'b1'. */
function pickUnitOrBase(st, p, prompt, unitCands, o = {}) {
  const opts = unitCands.map(u => ({ v: `c${u}`, u, label: nameOf(st, u) }));
  const bases = o.bases || [p, ...opponents(st, p)];
  for (const q of bases) opts.push({ v: `b${q}`, label: q === p ? 'Your base' : `${seatName(st, q)}'s base`, base: q });
  const v = ask1(st, p, prompt, opts, o);
  return v === null ? null : v[0] === 'b' ? `b${v.slice(1)}` : Number(v.slice(1));
}
const hitAny = (st, t, n, by) => { if (typeof t === 'string') damageBase(st, Number(t.slice(1)), n, { by }); else damage(st, t, n); };
/** Search the top n of p's deck for up to max cards (filter); draw them, the rest go to the bottom in a random order. */
function searchTop(st, p, n, filter, max, verb = 'draw') {
  n = searchCount(st, p, n);
  const top = topCards(st, p, n);
  peek(st, p, top);
  let left = top.slice();
  const got = [];
  while (got.length < max) {
    const cands = left.filter(u => filter(u, got));
    if (!cands.length) break;
    const u = pickUnit(st, p, `Choose a card to ${verb} (${got.length + 1} of up to ${max})`, cands, { may: true, hint: 'best' });
    if (u === null) break;
    got.push(u); left = left.filter(x => x !== u);
  }
  if (verb === 'draw') for (const u of got) { moveTo(st, u, 'hand'); say(st, `${seatName(st, p)} reveals and draws ${nameOf(st, u)}`); }
  bottomRandom(st, left);
  return got;
}
/**
 * "If you would search a number of cards from your deck, search twice that number of cards instead" (Arcana Star Map,
 * Ashes of the Empire): an upgrade with searchTwice on a unit p controls doubles n (once per such upgrade).
 */
function searchCount(st, p, n) {
  for (const u of units(st, p)) for (const up of card(st, u).att) if ((A[idOf(st, up)] || {}).searchTwice) n *= 2;
  return n;
}
function bottomRandom(st, list) {
  const l = list.slice();
  for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rnd(st) * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
  for (const u of l) if (zoneOf(st, u) === 'deck') putOnBottom(st, u);
}
/** Play a card from p's hand that passes the filter, with o's discounts (o.upgrades: upgrades too); returns its uid or null. */
function playFromHand(st, p, o = {}) {
  const cands = P(st, p).hand.filter(u => (o.upgrades || data(st, u).t !== 'upgrade') && (!o.filter || o.filter(u)) && canPlay(st, p, u, o));
  const u = pickUnit(st, p, o.prompt || 'Play a card from your hand', cands, { may: !!o.may, hint: 'play' });
  if (u === null) return null;
  playCard(st, p, u, o);
  return u;
}
/** "Choose two, in any order": the modes are [label, fn]. */
function chooseTwo(st, c, modes) {
  const left = modes.map((m, i) => [String(i), m[0]]);
  for (let k = 0; k < 2; k++) {
    const v = choose(st, c.p, k === 0 ? 'Choose the first of two' : 'Choose the second', left.filter(x => x));
    const i = Number(v.slice(1));
    left[left.findIndex(x => x && x[0] === String(i))] = null;
    say(st, `${seatName(st, c.p)} chooses: ${modes[i][0]}`);
    modes[i][1]();
    sweep(st);
  }
}
/** Deal n damage divided as p chooses among the cands (a function giving the live list). */
function divide(st, p, n, cands, prompt) {
  let left = n;
  while (left > 0) {
    const cs = cands();
    if (!cs.length) break;
    const u = pick(st, { p }, `${prompt} (${left} left)`, cs, { hint: 'foe' });
    const k = num(st, p, `How much of it to ${nameOf(st, u)}?`, 1, left);
    damage(st, u, k); left -= k;
  }
}
/** The units "the defender" / "the defending unit" means for an On Attack: both, when a unit attacks 2 (Darth Maul; a gained
 *  ability applies to each, as Forceteki has it). */
export const defUnits = (st, c) => [c.ev.t, c.ev.t2].filter(t => t !== undefined && t !== 'base' && isUnit(st, t));
const pickUpgrade = (st, p, prompt, hosts, o = {}) => {
  const opts = hosts.flatMap(h => upgradesOn(st, h).filter(it => !o.filter || o.filter(it)).map(it => ({ v: it.v, u: h, label: `${nameOf(st, h)}: ${it.label}`, it })));
  const v = ask1(st, p, prompt, opts, o);
  return v === null ? null : opts.find(x => x.v === v).it;
};
/** Rearrange the top n: each may go to the bottom; the rest go back on top in the order chosen. */
function rearrangeTop(st, p, n) {
  const top = topCards(st, p, n);
  peek(st, p, top);
  const keep = [];
  for (const u of top) { if (yn(st, p, `Put ${nameOf(st, u)} on the bottom of your deck?`)) putOnBottom(st, u); else keep.push(u); }
  if (keep.length === 2) {
    const first = pickUnit(st, p, 'Which goes on top?', keep);
    const second = keep.find(u => u !== first);
    moveTo(st, second, 'deck'); moveTo(st, first, 'deck');
  }
}
const allCardNames = () => [...new Set(Object.values(CARDS).filter(d => d.t !== 'leader' && d.t !== 'base' && d.t !== 'token').map(d => d.n))].sort();
const nameACard = (st, c, prompt) => {
  const names = allCardNames();
  const v = choose(st, c.p, prompt, names.map((n, i) => [String(i), n]), { hint: 'name' });
  return names[Number(v.slice(1))];
};

// ---------------------------------------------------------------------------------------------
// Vigilance and Villainy / Heroism units
// ---------------------------------------------------------------------------------------------
A.SOR_031 = { played: (st, c) => rearrangeTop(st, c.p, 2), defeated: (st, c) => rearrangeTop(st, c.p, 2) };
A.SOR_033 = { played: (st, c) => {
  const f = pick(st, c, 'Deal 2 damage to a friendly ground unit', mine(st, c).filter(x => ground(st, x)), { hint: 'sac' }); if (f !== null) damage(st, f, 2);
  const e = pick(st, c, 'Deal 2 damage to an enemy ground unit', foes(st, c).filter(x => ground(st, x)), { hint: 'foe' }); if (e !== null) damage(st, e, 2);
} };
A.SOR_034 = { costMod: (st, s, p, u) => (ctrlOf(st, s) !== p && data(st, u).t === 'event' ? 1 : 0) };
A.SOR_035 = { played: (st, c) => {
  const vig = P(st, c.p).hand.filter(u => hasAspect(st, u, 'Vigilance'));
  const shown = pickMany(st, c.p, 'Reveal a Vigilance card', vig, 4, { hint: 'best' });
  if (shown.length) { say(st, `${seatName(st, c.p)} reveals ${shown.map(x => nameOf(st, x)).join(', ')}`); giveExp(st, c.me, shown.length); }
} };
A.SOR_036 = { when: [{ ev: 'unitDefeated', if: (st, c) => c.ev.ctrl !== c.p, run: (st, c) => { const t = pick(st, c, 'Give an Experience token to a friendly unit', mine(st, c), { hint: 'ally' }); if (t !== null) giveExp(st, t); } }] };
A.SOR_037 = { played: (st, c) => { for (const u of mine(st, c).filter(x => isDamaged(st, x))) giveExp(st, u); } };
A.SOR_038 = { played: (st, c) => { const t = pick(st, c, 'You may defeat a unit with 4 or less remaining HP', all(st).filter(u => remaining(st, u) <= 4), { may: true, hint: 'foe' }); if (t !== null) defeat(st, t); } };
A.SOR_039 = { played: st => { for (const u of all(st).filter(x => ground(st, x))) exhaust(st, u); say(st, 'All ground units are exhausted'); } };
const avenger = (st, c) => { const q = pickOpp(st, c, `${nameOf(st, c.me)}: which opponent chooses a non-leader unit they control to defeat?`); const t = pickUnit(st, q, 'Choose a non-leader unit you control: it is defeated', units(st, q).filter(x => nonLeader(st, x)), { hint: 'sac' }); if (t !== null) defeat(st, t); };
A.SOR_040 = { played: avenger, attack: avenger };
A.SOR_045 = { defeated: (st, c) => { for (const q of [c.p, ...opps(st, c)]) if (yn(st, c.p, `Yoda: does ${q === c.p ? 'you' : seatName(st, q)} draw a card?`)) draw(st, q, 1); } };
A.SOR_047 = { attack: (st, c) => {
  const n = mine(st, c).filter(u => hasTrait(st, u, 'Spectre')).length;
  const q = defender(st, c);
  if (!n || !yn(st, c.p, `Discard ${n} card${n > 1 ? 's' : ''} from ${seatName(st, q)}'s deck?`)) return;
  const gone = discardTop(st, q, n);
  const asp = new Set(gone.flatMap(x => aspectsOf(st, x)));
  say(st, `Discarded ${gone.map(x => nameOf(st, x)).join(', ') || 'nothing'}`);
  healBase(st, c.p, asp.size);
} };
A.SOR_048 = { stat: (st, s, u) => (u === s && card(st, s).d === 0 ? { kw: { sentinel: true } } : null) };
A.SOR_049 = { defeated: (st, c) => { const t = pick(st, c, 'Give 2 Experience tokens to another friendly unit', mine(st, c), { hint: 'ally' }); if (t === null) return; giveExp(st, t, 2); if (hasTrait(st, t, 'Force')) draw(st, c.p, 1); } };
const ghost = (st, c) => { const t = pick(st, c, 'You may give a Shield token to another SPECTRE unit', all(st).filter(u => u !== c.me && hasTrait(st, u, 'Spectre')), { may: true, hint: 'ally' }); if (t !== null) giveShield(st, t); };
A.SOR_050 = { played: ghost, attack: ghost };
A.SOR_051 = { played: (st, c) => { const t = pick(st, c, 'Give an enemy unit -3/-3 (−6/−6 if a friendly unit was defeated this phase)', foes(st, c), { hint: 'foe' }); if (t === null) return; const six = ph(st).defeated.some(x => x.ctrl === c.p); stFx(st, t, six ? -6 : -3, six ? -6 : -3); } };
A.SOR_052 = { played: (st, c) => {
  let left = 8, total = 0;
  while (left > 0) {
    const cands = all(st).filter(u => u !== c.me && card(st, u).d > 0);
    const bases = players(st).filter(q => card(st, P(st, q).base).d > 0);
    if (!cands.length && !bases.length) break;
    const t = pickUnitOrBase(st, c.p, `Redemption: heal from (${left} left)`, cands, { may: true, bases, hint: 'heal' });
    if (t === null) break;
    const max = Math.min(left, typeof t === 'string' ? card(st, P(st, Number(t.slice(1))).base).d : card(st, t).d);
    const k = num(st, c.p, 'Heal how much?', 1, max);
    total += typeof t === 'string' ? healBase(st, Number(t.slice(1)), k) : heal(st, t, k);
    left -= k;
  }
  if (total) damage(st, c.me, total);
} };
A.SOR_056 = { attack: (st, c) => addFx(st, { k: 'cost', p: c.p, n: -2, req: { notAsp: ['Heroism', 'Villainy'] }, once: 1, until: 'phase' }) };
A.SOR_059 = { attack: (st, c) => { const t = pick(st, c, 'You may heal 2 damage from another unit', all(st).filter(u => u !== c.me && card(st, u).d > 0), { may: true, hint: 'heal' }); if (t !== null) heal(st, t, 2); } };
A.SOR_060 = { defeated: (st, c) => { const t = pick(st, c, 'You may give a Shield token to a Vigilance unit', all(st).filter(u => hasAspect(st, u, 'Vigilance')), { may: true, hint: 'ally' }); if (t !== null) giveShield(st, t); } };
A.SOR_061 = { costMod: (st, s, p, u, o) => (ctrlOf(st, s) === p && data(st, u).t === 'upgrade' && o && o.to === s && card(st, s).upPlayed !== G(st).round ? -1 : 0) };
A.SOR_062 = { played: (st, c) => { const n = nameACard(st, c, 'Name a card your opponent cannot play while Regional Governor is in play'); card(st, c.me).named = n; say(st, `${seatName(st, c.p)} names ${n}`); } };
A.SOR_065 = { stat: (st, s, u) => (u === s && hasInitiative(st, ctrlOf(st, s)) ? { kw: { sentinel: true } } : null) };
A.SOR_067 = { attack: (st, c) => { if (mine(st, c).some(x => isLeader(st, x)) && yn(st, c.p, 'Draw a card?')) draw(st, c.p, 1); } };
A.SOR_068 = { played: (st, c) => { if (mine(st, c).some(u => u !== c.me && hasAspect(st, u, 'Vigilance'))) healBase(st, c.p, 4); } };

// Command
A.SOR_079 = { stat: (st, s, u) => (ctrlOf(st, u) === ctrlOf(st, s) && !isLeader(st, u) && costOfCard(st, u) >= 6 ? { kw: { ambush: true } } : null) };
A.SOR_080 = { played: (st, c) => { for (const u of pickMany(st, c.p, 'Give an Experience token to a TROOPER unit', all(st).filter(u => hasTrait(st, u, 'Trooper')), 3, { hint: 'ally' })) giveExp(st, u); } };
A.SOR_081 = { stat: (st, s, u) => (u === s && resources(st, ctrlOf(st, s)) >= 6 ? { p: 2 } : null) };
A.SOR_082 = { stat: (st, s, u) => {
  if (u !== s) return null;
  const p = ctrlOf(st, s), r = {};
  if (units(st, p).some(x => hasTrait(st, x, 'Official'))) r.kw = { sentinel: true };
  if (controls(st, p, 'Emperor Palpatine')) r.h = 1;
  return r;
} };
A.SOR_083 = { defeated: (st, c) => { if (zoneOf(st, c.me) === 'disc' && yn(st, c.p, 'Put Superlaser Technician into play as a resource, ready?')) { addResource(st, c.p, c.me, { ready: true }); say(st, `${seatName(st, c.p)} puts Superlaser Technician into play as a resource`); } } };
A.SOR_084 = { played: (st, c) => searchTop(st, c.p, 5, u => data(st, u).t === 'unit' && hasTrait(st, u, 'Imperial'), 2) };
A.SOR_085 = { combat: (st, c) => { const t = c.ev.t; if (c.ev.tUnit && t !== 'base' && isUnit(st, t) && !isLeader(st, t)) defeat(st, t); } };
A.SOR_086 = { played: (st, c) => { const t = pick(st, c, 'Give a unit Sentinel for this phase', all(st), { hint: 'ally' }); if (t !== null) kwFx(st, t, { sentinel: true }); } };
A.SOR_087 = { played: (st, c) => {
  let left = 3;
  const top = topCards(st, c.p, 10); peek(st, c.p, top);
  let pool = top.slice();
  for (;;) {
    const cands = pool.filter(u => data(st, u).t === 'unit' && hasAspect(st, u, 'Villainy') && costOfCard(st, u) <= left);
    const u = pick(st, c, `Play a Villainy unit for free (combined cost ${3 - left} of 3)`, cands, { may: true, hint: 'best' });
    if (u === null) break;
    left -= costOfCard(st, u); pool = pool.filter(x => x !== u);
    playCard(st, c.p, u, { free: true });
  }
  bottomRandom(st, pool);
} };
A.SOR_088 = { completes: (st, c) => {
  if (!c.ev.defeated || !(c.ev.excess > 0)) return;
  const t = pick(st, c, `You may deal ${c.ev.excess} excess damage to an enemy ground unit`, foes(st, c).filter(x => ground(st, x)), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, c.ev.excess);
} };
A.SOR_089 = { eventBlock: (st, s, p) => ctrlOf(st, s) !== p };
A.SOR_090 = { played: (st, c) => { const t = pick(st, c, `You may deal ${resources(st, c.p)} damage to a unit`, all(st), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, resources(st, c.p)); } };
A.SOR_093 = { action: [{ label: 'Play a unit from your hand (it costs 1 less)', cost: { exh: 1 }, run: (st, c) => playFromHand(st, c.p, { filter: u => data(st, u).t === 'unit', reduce: 1, prompt: 'Play a unit (it costs 1 less)' }) }] };
A.SOR_094 = { action: [{ label: 'Give an Experience token to another friendly unit', cost: { exh: 1 }, run: (st, c) => { const t = pick(st, c, 'Give an Experience token to', mine(st, c).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) giveExp(st, t); } }] };
A.SOR_096 = { played: (st, c) => searchTop(st, c.p, 5, u => hasTrait(st, u, 'Rebel'), 1) };
A.SOR_097 = { played: (st, c) => { const t = pick(st, c, 'You may deal damage equal to the number of your units in its arena', all(st), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, mine(st, c).filter(u => arenaOf(st, u) === arenaOf(st, t)).length); } };
A.SOR_099 = { played: (st, c) => { const t = pick(st, c, 'You may return a friendly non-leader ground unit to its owner\'s hand, then draw', mine(st, c).filter(u => ground(st, u) && nonLeader(st, u)), { may: true, hint: 'sac' }); if (t !== null) { bounce(st, t); draw(st, c.p, 1); } } };
A.SOR_100 = { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && hasTrait(st, u, 'Vehicle') ? { p: 1, h: 1, kw: { ambush: true } } : null) };
A.SOR_101 = { played: (st, c) => { const t = pick(st, c, 'Return a unit that costs 2 or less from your discard pile to your hand', P(st, c.p).disc.filter(u => data(st, u).t === 'unit' && costOfCard(st, u) <= 2), { hint: 'best' }); if (t !== null) { moveTo(st, t, 'hand'); say(st, `${nameOf(st, t)} returns to ${seatName(st, c.p)}'s hand`); } } };
A.SOR_102 = {
  stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) ? { kw: { restore: 1 } } : null),
  played: (st, c) => { const t = pick(st, c, 'Play a Heroism unit from your discard pile (it costs 3 less)', P(st, c.p).disc.filter(u => data(st, u).t === 'unit' && hasAspect(st, u, 'Heroism') && canPlay(st, c.p, u, { reduce: 3 })), { hint: 'best' }); if (t !== null) playCard(st, c.p, t, { reduce: 3 }); },
};
A.SOR_105 = { krell: true };   // each other friendly unit gains "When Defeated: you may draw a card" (core.js defeat)
A.SOR_108 = { defeated: (st, c) => { const t = pick(st, c, 'You may give an Experience token to a unit', all(st), { may: true, hint: 'ally' }); if (t !== null) giveExp(st, t); } };
A.SOR_109 = { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'unit' && hasAspect(st, c.ev.u, 'Command'), run: (st, c) => healBase(st, c.p, 1) }] };
A.SOR_110 = { action: [{ label: 'Attack with a unit, even if it is exhausted (not a base)', cost: { defeatSelf: 1 }, can: (st, c) => mine(st, c).some(u => u !== c.me && attackTargets(st, u, { noBase: true }).length), run: (st, c) => attackWith(st, c.p, { any: true, noBase: true }) }] };
A.SOR_111 = { played: (st, c) => draw(st, c.p, 1) };
A.SOR_112 = { stat: (st, s, u) => (u === s && hasInitiative(st, ctrlOf(st, s)) ? { kw: { restore: 2 } } : null) };
A.SOR_113 = { stat: (st, s, u) => (u === s && resources(st, ctrlOf(st, s)) >= 6 ? { kw: { sentinel: true } } : null) };
A.SOR_114 = { stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).some(x => x !== s && hasAspect(st, x, 'Command')) ? { kw: { ambush: true } } : null) };
A.SOR_115 = { when: [{ ev: 'unitDefeated', if: (st, c) => c.ev.unique && c.ev.u !== c.me && card(st, c.me).kr !== G(st).round, run: (st, c) => { if (yn(st, c.p, 'Agent Kallus: draw a card?')) { card(st, c.me).kr = G(st).round; draw(st, c.p, 1); } } }] };
A.SOR_116 = { attack: (st, c) => { if (!mine(st, c).some(x => isLeader(st, x))) return; const t = pick(st, c, 'Give a friendly unit +2/+2 for this phase', mine(st, c), { hint: 'ally' }); if (t !== null) stFx(st, t, 2, 2); } };
A.SOR_118 = { stat: (st, s, u) => (u === s ? { p: resources(st, ctrlOf(st, s)), h: resources(st, ctrlOf(st, s)) } : null) };
const walker = (st, c) => {
  const top = topCards(st, c.p, 1)[0]; if (top === undefined) return;
  peek(st, c.p, [top]);
  const v = choose(st, c.p, `Top of your deck: ${nameOf(st, top)}`, [['draw', 'Draw it'], ['disc', 'Discard it and heal 3 from your base']]);
  if (v === 'sdraw') draw(st, c.p, 1); else { discardTop(st, c.p, 1); say(st, `${seatName(st, c.p)} discards ${nameOf(st, top)}`); healBase(st, c.p, 3); }
};
A.SOR_119 = { played: walker, attack: walker };

// Aggression
A.SOR_129 = { action: [{ label: 'Play an IMPERIAL unit from your hand; it enters play ready', cost: { exh: 1 }, run: (st, c) => {
  const u = playFromHand(st, c.p, { filter: x => data(st, x).t === 'unit' && hasTrait(st, x, 'Imperial'), ready: true, prompt: 'Play an IMPERIAL unit (it enters play ready)' });
  if (u === null) return;
  for (const q of opps(st, c)) { const t = pickUnit(st, q, 'You may ready a unit', units(st, q).filter(x => card(st, x).x), { may: true, hint: 'ally' }); if (t !== null) ready(st, t); }
} }] };
A.SOR_130 = { stat: (st, s, u) => { const a = atkNow(st); return u === s && a && a.u === s && a.t !== 'base' && isUnit(st, a.t) && isDamaged(st, a.t) ? { p: 2, kw: { overwhelm: true } } : null; } };
A.SOR_131 = {
  stat: (st, s, u) => (u === s && card(st, s).d ? { kw: { raid: card(st, s).d } } : null),
  attack: (st, c) => { if (!yn(st, c.p, 'Deal 1 damage to Fifth Brother and 1 damage to another ground unit?')) return; damage(st, c.me, 1); const t = pick(st, c, 'Deal 1 damage to another ground unit', all(st).filter(u => u !== c.me && ground(st, u)), { hint: 'foe' }); if (t !== null) damage(st, t, 1); },
};
A.SOR_132 = { played: (st, c) => { const t = pick(st, c, 'You may deal 3 damage to a space unit', all(st).filter(u => arenaOf(st, u) === 'space'), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 3); } };
A.SOR_133 = { combat: (st, c) => { if (!c.ev.toBase) return; const t = pick(st, c, 'You may deal 3 damage to a ground unit that opponent controls', units(st, defender(st, c)).filter(x => ground(st, x)), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 3); } };
const raider = (st, c) => { damageBase(st, pickOpp(st, c, 'Ruthless Raider: deal 2 damage to which enemy base?', { hint: 'foe' }), 2, { by: c.p }); const t = pick(st, c, 'Deal 2 damage to an enemy unit', foes(st, c), { hint: 'foe' }); if (t !== null) damage(st, t, 2); };
A.SOR_134 = { played: raider, defeated: raider };
A.SOR_135 = { played: (st, c) => divide(st, c.p, 6, () => foes(st, c), 'Deal 6 damage divided among enemy units') };
A.SOR_140 = { played: (st, c) => { const t = pick(st, c, 'A unit loses Sentinel for this phase', all(st).filter(u => hasKw(st, u, 'sentinel')), { hint: 'foe' }); if (t !== null) { addFx(st, { k: 'mod', u: t, v: { loseKw: ['sentinel'] }, until: 'phase' }); say(st, `${nameOf(st, t)} loses Sentinel for this phase`); } } };
A.SOR_142 = {
  stat: (st, s, u) => { if (u !== s) return null; const asp = new Set(units(st, ctrlOf(st, s)).filter(x => x !== s).flatMap(x => aspectsOf(st, x))); return asp.size >= 3 ? { kw: { untargetable: true } } : null; },
  attack: (st, c) => { const opts = defUnits(st, c); const t = pickUnitOrBase(st, c.p, 'You may deal 1 damage to the defender or to a base', opts, { may: true, hint: 'foe' }); if (t !== null) hitAny(st, t, 1, c.p); },
};
A.SOR_143 = { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.u !== c.me && hasAspect(st, c.ev.u, 'Aggression'), run: (st, c) => { const t = pickUnitOrBase(st, c.p, 'Fighters For Freedom: you may deal 1 damage to a base', [], { may: true, hint: 'foe' }); if (t !== null) hitAny(st, t, 1, c.p); } }] };
A.SOR_144 = { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && hasAspect(st, u, 'Heroism') ? { kw: { raid: 1 } } : null) };
A.SOR_145 = { defeated: (st, c) => { for (const q of opps(st, c)) { const v = choose(st, c.p, `K-2SO: choose for ${seatName(st, q)}`, [['base', 'Deal 3 damage to their base'], ['disc', 'They discard a card from their hand']]); if (v === 'sbase') damageBase(st, q, 3, { by: c.p }); else { const t = pickUnit(st, q, 'Discard a card from your hand', P(st, q).hand, { hint: 'worst' }); if (t !== null) discardFromHand(st, q, t); } } } };
A.SOR_146 = { completes: (st, c) => { if (!c.ev.defeated) return; const t = pick(st, c, 'You may deal 4 damage to a ground unit', all(st).filter(x => ground(st, x)), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 4); } };
const blackOne = (st, c) => { if (yn(st, c.p, 'Discard your hand and draw 3 cards?')) { for (const u of P(st, c.p).hand.slice()) discardFromHand(st, c.p, u); draw(st, c.p, 3); } };
A.SOR_147 = { played: blackOne, defeated: blackOne };
A.SOR_148 = { played: (st, c) => { if (players(st).some(q => card(st, P(st, q).base).d >= 15)) ready(st, c.me); } };
A.SOR_149 = { completes: (st, c) => { if (c.ev.defeated) { ready(st, c.me); say(st, 'Mace Windu readies'); } } };
A.SOR_153 = { extraCost: (st, s, p, u) => (data(st, u).t === 'event' ? { baseDmg: 2 } : null) };
A.SOR_156 = { attack: (st, c) => { const t = pick(st, c, 'Another friendly Aggression unit gains Raid 2 for this phase', mine(st, c).filter(u => u !== c.me && hasAspect(st, u, 'Aggression')), { hint: 'ally' }); if (t !== null) kwFx(st, t, { raid: 2 }); } };
A.SOR_158 = { attack: (st, c) => { if (!mine(st, c).some(x => isLeader(st, x))) return; const t = pickUnitOrBase(st, c.p, 'Deal 2 damage to a ground unit or a base', all(st).filter(x => ground(st, x)), { hint: 'foe' }); if (t !== null) hitAny(st, t, 2, c.p); } };
A.SOR_159 = { stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).some(x => x !== s && hasAspect(st, x, 'Aggression')) ? { kw: { raid: 2 } } : null) };
const wolffe = st => { addFx(st, { k: 'noHeal', until: 'phase' }); say(st, 'Bases cannot be healed this phase'); };
A.SOR_160 = { played: wolffe, attack: wolffe };
A.SOR_161 = { stat: (st, s, u) => (u === s && hasInitiative(st, ctrlOf(st, s)) ? { p: 2 } : null) };
A.SOR_162 = { played: (st, c) => { const it = pickUpgrade(st, c.p, 'You may defeat an upgrade', all(st), { may: true, hint: 'foe' }); if (it) defeatUpgrade(st, it); } };
A.SOR_163 = { defeated: (st, c) => { if (hasInitiative(st, c.p)) draw(st, c.p, 2); } };

// Cunning
A.SOR_176 = { played: (st, c) => { const ev = P(st, c.p).hand.filter(u => data(st, u).t === 'event'); const e = pick(st, c, 'You may reveal an event from your hand', ev, { may: true }); if (e === null) return; say(st, `${seatName(st, c.p)} reveals ${nameOf(st, e)}`); const t = pick(st, c, 'Deal 1 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 1); } };
A.SOR_177 = { action: [{ label: 'Play an event from your hand (it costs 1 less)', cost: { exh: 1 }, run: (st, c) => playFromHand(st, c.p, { filter: u => data(st, u).t === 'event', reduce: 1, prompt: 'Play an event (it costs 1 less)' }) }] };
A.SOR_178 = { played: (st, c) => { if (!mine(st, c).some(u => u !== c.me && hasAspect(st, u, 'Cunning'))) return; const t = pick(st, c, 'Exhaust an enemy unit that costs 4 or less', foes(st, c).filter(u => costOfCard(st, u) <= 4), { hint: 'foe' }); if (t !== null) exhaust(st, t); } };
A.SOR_179 = { attack: (st, c) => { for (const t of defUnits(st, c)) if (card(st, t).x && card(st, t).ent !== G(st).round) damage(st, t, 3); } };
A.SOR_181 = {
  costMod: (st, s, p, u) => (ctrlOf(st, s) === p && data(st, u).t === 'event' && hasTrait(st, u, 'Trick') ? -1 : 0),
  played: (st, c) => searchTop(st, c.p, 8, u => data(st, u).t === 'event' && hasTrait(st, u, 'Trick'), 1),
};
A.SOR_182 = { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'event', run: (st, c) => { const t = pick(st, c, 'Bossk: you may deal 2 damage to a unit', all(st), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 2); } }] };
A.SOR_183 = { played: (st, c) => { const t = pickUnit(st, c.p, 'You may return an event from a discard pile to its owner\'s hand', players(st).flatMap(q => P(st, q).disc).filter(u => data(st, u).t === 'event'), { may: true, hint: 'best' }); if (t !== null) { moveTo(st, t, 'hand'); say(st, `${nameOf(st, t)} returns to ${seatName(st, ownerOf(st, t))}'s hand`); } } };
A.SOR_184 = {
  played: (st, c) => { if (['Boba Fett', 'Jango Fett'].some(n => controls(st, c.p, n))) ready(st, c.me); },
  action: [{ label: 'Exhaust a non-unique unit', cost: { res: 2 }, run: (st, c) => { const t = pick(st, c, 'Exhaust a non-unique unit', all(st).filter(u => !isUnique(st, u)), { hint: 'foe' }); if (t !== null) exhaust(st, t); } }],
};
A.SOR_185 = { attack: (st, c) => { const n = nameACard(st, c, 'Name a card: your opponent discards a card with that name'); const q = pickOpp(st, c, 'Chimaera: which opponent reveals their hand?'); say(st, `${seatName(st, c.p)} names ${n}; ${seatName(st, q)} reveals their hand`); const t = P(st, q).hand.find(u => nameOf(st, u) === n); if (t !== undefined) discardFromHand(st, q, t); } };
A.SOR_188 = {
  stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).some(x => x !== s && hasTrait(st, x, 'Spectre')) ? { kw: { raid: 1 } } : null),
  attack: (st, c) => { const q = defender(st, c); const [d] = discardTop(st, q, 1); if (d === undefined) return; say(st, `${nameOf(st, d)} is discarded from ${seatName(st, q)}'s deck`); if (data(st, d).t === 'event') { const r = P(st, q).res.filter(u => !card(st, u).x); if (r.length) exhaust(st, r[0]); } },
};
A.SOR_189 = { played: (st, c) => { const v = choose(st, c.p, 'Leia Organa', [['res', 'Ready a resource'], ['ex', 'Exhaust a unit']]); if (v === 'sres') { const r = P(st, c.p).res.find(u => card(st, u).x); if (r !== undefined) ready(st, r); } else { const t = pick(st, c, 'Exhaust a unit', all(st), { hint: 'foe' }); if (t !== null) exhaust(st, t); } } };
A.SOR_190 = { played: (st, c) => { if (!playedThisPhase(st, c).length) return; for (const q of opps(st, c)) { draw(st, q, 1); const h = P(st, q).hand; if (h.length) discardFromHand(st, q, h[Math.floor(rnd(st) * h.length)]); } } };
A.SOR_191 = { played: (st, c) => { const n = playedThisPhase(st, c).length; if (n) giveExp(st, c.me, n); } };
A.SOR_192 = { completes: (st, c) => {
  const top = topCards(st, c.p, 1)[0]; if (top === undefined) return; peek(st, c.p, [top]);
  const opts = [['leave', 'Leave it on top'], ['disc', 'Discard it']];
  if (data(st, top).t !== 'upgrade' && canPlay(st, c.p, top)) opts.unshift(['play', 'Play it']);
  const v = choose(st, c.p, `Top of your deck: ${nameOf(st, top)}`, opts);
  if (v === 'splay') playCard(st, c.p, top); else if (v === 'sdisc') { discardTop(st, c.p, 1); say(st, `${seatName(st, c.p)} discards ${nameOf(st, top)}`); }
} };
A.SOR_193 = { entersReady: true, when: [{ ev: 'regroupReady', if: (st, c) => c.ev.p === c.p, run: (st, c) => {
  const can = canPay(st, c.p, 1);
  const v = can ? choose(st, c.p, 'Millennium Falcon: pay 1 or return her to your hand', [['pay', 'Pay 1'], ['back', 'Return her to your hand']]) : 'sback';
  if (v === 'spay') pay(st, c.p, 1); else bounce(st, c.me);
} }] };
A.SOR_196 = { defend: (st, c) => { ready(st, c.me); say(st, 'Chewbacca readies'); } };
A.SOR_197 = { played: (st, c) => { for (const r of pickMany(st, c.p, 'Return a friendly resource to its owner\'s hand', P(st, c.p).res, 2, { hint: 'res' })) { moveTo(st, r, 'hand'); say(st, `${seatName(st, c.p)} returns a resource to hand`); } } };
A.SOR_198 = { stat: (st, s, u) => { const a = atkNow(st); return u === s && a && a.u === s ? { kw: { first: true } } : null; } };
A.SOR_201 = { played: (st, c) => { const q = pickOpp(st, c, 'Bodhi Rook: look at which opponent\'s hand?'); peek(st, c.p, P(st, q).hand); const t = pickUnit(st, c.p, `${seatName(st, q)}'s hand: discard a non-unit card`, P(st, q).hand.filter(u => data(st, u).t !== 'unit'), { hint: 'foe' }); if (t !== null) discardFromHand(st, q, t); } };
A.SOR_202 = { played: (st, c) => { const t = pick(st, c, 'You may return a non-leader unit to its owner\'s hand', all(st).filter(x => nonLeader(st, x)), { may: true, hint: 'foe' }); if (t !== null) bounce(st, t); } };
A.SOR_204 = { defeated: (st, c) => { if (!yn(st, c.p, 'Discard the top card of your deck?')) return; const [d] = discardTop(st, c.p, 1); if (d === undefined) return; say(st, `${seatName(st, c.p)} discards ${nameOf(st, d)}`); if (data(st, d).t !== 'unit') { const t = pick(st, c, 'Deal 2 damage to a ground unit', all(st).filter(x => ground(st, x)), { hint: 'foe' }); if (t !== null) damage(st, t, 2); } } };
A.SOR_206 = { attack: (st, c) => { if (canPay(st, c.p, 2) && yn(st, c.p, 'Pay 2 to draw a card?')) { pay(st, c.p, 2); draw(st, c.p, 1); } } };
A.SOR_208 = { attack: (st, c) => { if (!mine(st, c).some(x => isLeader(st, x))) return; const t = pick(st, c, 'You may exhaust a non-leader unit', all(st).filter(x => nonLeader(st, x)), { may: true, hint: 'foe' }); if (t !== null) exhaust(st, t); } };
A.SOR_209 = { played: (st, c) => { const t = pick(st, c, 'Return a friendly non-leader unit to its owner\'s hand', mine(st, c).filter(x => nonLeader(st, x)), { hint: 'sac' }); if (t !== null) bounce(st, t); } };
A.SOR_211 = { stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).some(x => x !== s && hasAspect(st, x, 'Cunning')) ? { kw: { sentinel: true } } : null) };
A.SOR_212 = { stat: (st, s, u) => { if (u === s) return { kw: { groundTargets: true } }; const a = atkNow(st); return a && a.u === s && a.t === u && arenaOf(st, u) === 'ground' ? { p: -2 } : null; } };

// Villainy / Heroism / neutral
A.SOR_226 = { defeated: (st, c) => { const t = pick(st, c, 'You may ready a Villainy unit', all(st).filter(u => hasAspect(st, u, 'Villainy')), { may: true, hint: 'ally' }); if (t !== null) ready(st, t); } };
const attackBonus = (trait, n) => (st, c) => { if (mine(st, c).some(u => !card(st, u).x && attackTargets(st, u).length) && yn(st, c.p, `Attack with a unit (a ${trait.toUpperCase()} unit gets +${n}/+0)?`)) attackWith(st, c.p, { bonusFn: u => (hasTrait(st, u, trait) ? n : 0) }); };
A.SOR_227 = { played: attackBonus('Imperial', 2) };
A.SOR_228 = { played: (st, c) => { const q = pickOpp(st, c, 'Viper Probe Droid: look at which opponent\'s hand?'); peek(st, c.p, P(st, q).hand); say(st, `${seatName(st, c.p)} looks at ${seatName(st, q)}'s hand`); } };
A.SOR_230 = { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && hasTrait(st, u, 'Imperial') ? { p: 1, h: 1 } : null) };
A.SOR_231 = { played: (st, c) => { const t = pick(st, c, 'Give 2 Experience tokens to another friendly IMPERIAL unit', mine(st, c).filter(u => u !== c.me && hasTrait(st, u, 'Imperial')), { hint: 'ally' }); if (t !== null) giveExp(st, t, 2); } };
const r2 = (st, c) => { const top = topCards(st, c.p, 1)[0]; if (top === undefined) return; peek(st, c.p, [top]); if (yn(st, c.p, `Top of your deck: ${nameOf(st, top)}. Put it on the bottom?`)) putOnBottom(st, top); };
A.SOR_236 = { played: r2, attack: r2 };
const c3po = (st, c) => { const k = num(st, c.p, 'C-3PO: choose a number', 0, 10); const top = topCards(st, c.p, 1)[0]; if (top === undefined) return; peek(st, c.p, [top]); if (costOfCard(st, top) === k && data(st, top).t !== 'leader' && yn(st, c.p, `It is ${nameOf(st, top)} (cost ${k}). Reveal and draw it?`)) { say(st, `${seatName(st, c.p)} reveals and draws ${nameOf(st, top)}`); draw(st, c.p, 1); } };
A.SOR_238 = { played: c3po, attack: c3po };
A.SOR_240 = { played: attackBonus('Rebel', 2) };
A.SOR_241 = { played: (st, c) => { const t = pick(st, c, 'Give 2 Experience tokens to another friendly REBEL unit', mine(st, c).filter(u => u !== c.me && hasTrait(st, u, 'Rebel')), { hint: 'ally' }); if (t !== null) giveExp(st, t, 2); } };
A.SOR_242 = { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && hasTrait(st, u, 'Rebel') ? { p: 1, h: 1 } : null) };
A.SOR_244 = { attack: (st, c) => { const t = pick(st, c, 'Exhaust an enemy VEHICLE ground unit', foes(st, c).filter(u => ground(st, u) && hasTrait(st, u, 'Vehicle')), { hint: 'foe' }); if (t !== null) exhaust(st, t); } };
A.SOR_248 = { costSelf: (st, u, p) => (units(st, p).some(t => hasTrait(st, t, 'Trooper')) ? -1 : 0) };
A.SOR_249 = { stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).some(x => x !== s && hasTrait(st, x, 'Vehicle')) ? { kw: { ambush: true } } : null) };

// ---------------------------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------------------------
const E = (id, fn) => { A[id] = { ...(A[id] || {}), event: fn }; };
E('SOR_041', (st, c) => { const q = pickOpp(st, c, 'Power of the Dark Side: which opponent chooses a unit they control to defeat?'); const t = pickUnit(st, q, 'Choose a unit you control: it is defeated', units(st, q), { hint: 'sac' }); if (t !== null) defeat(st, t); });
E('SOR_042', (st, c) => { const t = pickUnit(st, c.p, 'Search your deck for a card and draw it', P(st, c.p).deck.slice().reverse(), { hint: 'best' }); if (t !== null) { moveTo(st, t, 'hand'); say(st, `${seatName(st, c.p)} draws a card from their deck`); } shuffleDeck(st, c.p); });
E('SOR_043', st => defeatAll(st, all(st)));
E('SOR_055', (st, c) => {
  const t = pick(st, c, 'Give 2 Experience tokens to a friendly unit', mine(st, c), { hint: 'ally' }); if (t === null) return;
  giveExp(st, t, 2); if (hasForce(st, c.p)) giveShield(st, t);
  if (canAttackU(st, t) && yn(st, c.p, `Attack with ${nameOf(st, t)}?`)) attackWith(st, c.p, { filter: u => u === t });
});
const canAttackU = (st, u) => canAttack(st, u);
E('SOR_058', (st, c) => chooseTwo(st, c, [
  ['Discard 6 cards from an opponent\'s deck', () => { const q = pickOpp(st, c, 'Discard 6 cards from which opponent\'s deck?'); const d = discardTop(st, q, 6); say(st, `${d.length} cards are discarded from ${seatName(st, q)}'s deck`); }],
  ['Heal 5 damage from a base', () => { const t = pickUnitOrBase(st, c.p, 'Heal 5 damage from a base', [], { hint: 'heal' }); if (t !== null) healBase(st, Number(t.slice(1)), 5); }],
  ['Defeat a unit with 3 or less remaining HP', () => { const t = pick(st, c, 'Defeat a unit with 3 or less remaining HP', all(st).filter(u => remaining(st, u) <= 3), { hint: 'foe' }); if (t !== null) defeat(st, t); }],
  ['Give a Shield token to a unit', () => { const t = pick(st, c, 'Give a Shield token to a unit', all(st), { hint: 'ally' }); if (t !== null) giveShield(st, t); }],
]));
E('SOR_073', (st, c) => { const t = pick(st, c, 'Give a Shield token to a unit', all(st), { hint: 'ally' }); if (t !== null) giveShield(st, t); });
E('SOR_074', (st, c) => { const t = pickUnitOrBase(st, c.p, 'Heal 3 damage from a unit or base', all(st), { hint: 'heal' }); if (t === null) return; if (typeof t === 'string') healBase(st, Number(t.slice(1)), 3); else heal(st, t, 3); });
E('SOR_075', (st, c) => {
  const t = pick(st, c, 'Heal up to 3 damage from a unit', all(st), { hint: 'heal' }); if (t === null) return;
  const k = card(st, t).d ? num(st, c.p, 'Heal how much?', 0, Math.min(3, card(st, t).d)) : 0;
  const h = heal(st, t, k);
  if (h && hasForce(st, c.p)) { const o = pick(st, c, `You may deal ${h} damage to another unit`, all(st).filter(u => u !== t), { may: true, hint: 'foe' }); if (o !== null) damage(st, o, h); }
});
E('SOR_076', (st, c) => { const t = pick(st, c, 'Give a unit -2/-2 for this phase', all(st), { hint: 'foe' }); if (t !== null) stFx(st, t, -2, -2); healBase(st, c.p, 2); });
E('SOR_077', (st, c) => { const t = pick(st, c, 'Defeat a unit with 5 or less remaining HP', all(st).filter(u => remaining(st, u) <= 5), { hint: 'foe' }); if (t !== null) defeat(st, t); });
E('SOR_078', (st, c) => { const t = pick(st, c, 'Defeat a non-leader unit', all(st).filter(x => nonLeader(st, x)), { hint: 'foe' }); if (t !== null) defeat(st, t); });
E('SOR_091', (st, c) => { for (const x of ph(st).defeated) if (x.own === c.p && zoneOf(st, x.u) === 'disc' && data(st, x.u).t === 'unit') { moveTo(st, x.u, 'hand'); say(st, `${nameOf(st, x.u)} returns to ${seatName(st, c.p)}'s hand`); } });
E('SOR_092', (st, c) => { const t = pick(st, c, 'Give a friendly unit +2/+2 for this phase', mine(st, c), { hint: 'ally' }); if (t === null) return; stFx(st, t, 2, 2); divide(st, c.p, power(st, t), () => all(st).filter(u => u !== t), `${nameOf(st, t)} deals its power in damage divided among other units`); });
E('SOR_103', (st, c) => { let first = null; attackWith(st, c.p, { filter: u => hasTrait(st, u, 'Rebel'), p: 1, prompt: 'Attack with a REBEL unit (+1/+0)', onPick: u => { first = u; } }); const done = G(st).lastAttacker; attackWith(st, c.p, { filter: u => hasTrait(st, u, 'Rebel') && u !== done, p: 1, prompt: 'Attack with another REBEL unit (+1/+0)' }); });
E('SOR_104', (st, c) => {
  let left = 7, n = 0; const top = topCards(st, c.p, 10); peek(st, c.p, top); let pool = top.slice();
  while (n < 3) {
    const u = pick(st, c, `Play a unit for free (combined cost ${7 - left} of 7, ${n} of up to 3)`, pool.filter(x => data(st, x).t === 'unit' && costOfCard(st, x) <= left), { may: true, hint: 'best' });
    if (u === null) break;
    left -= costOfCard(st, u); n++; pool = pool.filter(x => x !== u); playCard(st, c.p, u, { free: true });
  }
  bottomRandom(st, pool);
});
E('SOR_106', (st, c) => {
  const used = [];
  for (const [p, h] of [[3, 3], [2, 2], [1, 1]]) { const t = pick(st, c, `Give a friendly unit +${p}/+${h} for this phase`, mine(st, c).filter(u => !used.includes(u)), { hint: 'ally' }); if (t === null) break; used.push(t); stFx(st, t, p, h); }
});
E('SOR_107', (st, c) => chooseTwo(st, c, [
  ['Give 2 Experience tokens to a unit', () => { const t = pick(st, c, 'Give 2 Experience tokens to a unit', all(st), { hint: 'ally' }); if (t !== null) giveExp(st, t, 2); }],
  ['A friendly unit deals damage equal to its power to a non-unique enemy unit', () => { const f = pick(st, c, 'Choose a friendly unit', mine(st, c), { hint: 'ally' }); if (f === null) return; const t = pick(st, c, `${nameOf(st, f)} deals ${power(st, f)} damage to a non-unique enemy unit`, foes(st, c).filter(u => !isUnique(st, u)), { hint: 'foe' }); if (t !== null) damage(st, t, power(st, f)); }],
  ['Put this event into play as a resource', () => { if (zoneOf(st, c.me) === 'disc') { addResource(st, c.p, c.me); say(st, 'Command goes into play as a resource'); } }],
  ['Return a unit from your discard pile to your hand', () => { const t = pick(st, c, 'Return a unit from your discard pile to your hand', P(st, c.p).disc.filter(u => data(st, u).t === 'unit'), { hint: 'best' }); if (t !== null) moveTo(st, t, 'hand'); }],
]));
E('SOR_123', (st, c) => searchTop(st, c.p, 5, u => data(st, u).t === 'unit', 1));
E('SOR_124', (st, c) => { const t = pick(st, c, 'Give a unit +2/+2 for this phase', all(st), { hint: 'ally' }); if (t !== null) stFx(st, t, 2, 2); });
E('SOR_125', (st, c) => searchTop(st, c.p, 8, u => data(st, u).t === 'unit' && hasTrait(st, u, 'Vehicle'), 2));
E('SOR_126', (st, c) => { addResource(st, c.p, c.me); say(st, 'Resupply goes into play as a resource'); });
E('SOR_127', (st, c) => { const f = pick(st, c, 'Choose a friendly unit', mine(st, c), { hint: 'ally' }); if (f === null) return; const t = pick(st, c, `${nameOf(st, f)} deals ${power(st, f)} damage to an enemy unit`, foes(st, c), { hint: 'foe' }); if (t !== null) damage(st, t, power(st, f)); });
E('SOR_138', (st, c) => {
  const t = pick(st, c, 'Choose a unit: it loses all abilities for this phase', all(st), { hint: 'foe' }); if (t === null) return;
  addFx(st, { k: 'noAbil', u: t, until: 'phase' }); say(st, `${nameOf(st, t)} loses all abilities for this phase`);
  if (!hasForce(st, c.p)) return;
  const k = num(st, c.p, 'Pay how many resources (2 damage each)?', 0, funds(st, c.p));
  if (k) { pay(st, c.p, k); damage(st, t, 2 * k); }
});
A.SOR_139 = { costSelf: (st, u, p) => (hasForce(st, p) ? -1 : 0), event: (st, c) => { const t = pick(st, c, 'Deal 5 damage to a non-VEHICLE unit', all(st).filter(u => !hasTrait(st, u, 'Vehicle')), { hint: 'foe' }); if (t === null) return; const q = ctrlOf(st, t); damage(st, t, 5); draw(st, q, 1); } };
E('SOR_150', (st, c) => { draw(st, c.p, 1); attackWith(st, c.p, { p: 2, defeatSelf: true, prompt: 'Attack with a unit (+2/+0; it is defeated when it deals combat damage)' }); });
E('SOR_151', (st, c) => { const f = pick(st, c, 'Choose a friendly unit', mine(st, c), { hint: 'ally' }); if (f === null) return; const n = card(st, f).d + 1; const t = pick(st, c, `${nameOf(st, f)} deals ${n} damage to an enemy unit`, foes(st, c), { hint: 'foe' }); if (t !== null) damage(st, t, n); });
E('SOR_152', (st, c) => {
  const top = topCards(st, c.p, 4); say(st, `${seatName(st, c.p)} reveals ${top.map(x => nameOf(st, x)).join(', ')}`);
  // "for each Heroism card revealed, deal 1 damage to an enemy base": one enemy base, chosen once (GUESSES)
  const n = top.filter(u => hasAspect(st, u, 'Heroism')).length; if (n) damageBase(st, pickOpp(st, c, `For a Cause I Believe In: deal ${n} damage to which enemy base?`, { hint: 'foe' }), n, { by: c.p });
  const keep = [];
  for (const u of top) { if (yn(st, c.p, `Discard ${nameOf(st, u)}?`, { yes: 'Discard', no: 'Keep' })) { moveTo(st, u, 'disc'); } else keep.push(u); }
  let left = keep.slice();
  const order = [];
  while (left.length > 1) { const u = pickUnit(st, c.p, 'Which goes deepest (it will be under the rest)?', left); order.push(u); left = left.filter(x => x !== u); }
  for (const u of [...order, ...left]) moveTo(st, u, 'deck');
});
E('SOR_154', (st, c) => { for (const u of mine(st, c)) kwFx(st, u, { raid: 2 }); say(st, 'Each friendly unit gains Raid 2 this phase'); });
E('SOR_155', (st, c) => chooseTwo(st, c, [
  ['Draw a card', () => draw(st, c.p, 1)],
  ['Defeat up to 2 upgrades', () => { for (let k = 0; k < 2; k++) { const it = pickUpgrade(st, c.p, 'Defeat an upgrade', all(st), { may: true, hint: 'foe' }); if (!it) break; defeatUpgrade(st, it); } }],
  ['Ready a unit with 3 or less power', () => { const t = pick(st, c, 'Ready a unit with 3 or less power', all(st).filter(u => power(st, u) <= 3), { hint: 'ally' }); if (t !== null) ready(st, t); }],
  ['Deal 4 damage to a unit', () => { const t = pick(st, c, 'Deal 4 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 4); }],
]));
E('SOR_167', (st, c) => {
  const q = pickPlayer(st, c.p, 'Choose a player: they discard a card from their hand', { hint: 'opp' }); if (q === null) return;
  const d = pickUnit(st, q, 'Discard a card from your hand', P(st, q).hand, { hint: 'worst' }); if (d === null) return;
  discardFromHand(st, q, d);
  if (hasForce(st, c.p)) { const t = pick(st, c, `You may deal ${costOfCard(st, d)} damage to a unit`, all(st), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, costOfCard(st, d)); }
});
E('SOR_168', (st, c) => { attackWith(st, c.p, { kw: { saboteur: true }, sab: true, bonusFn: u => (hasTrait(st, u, 'Trooper') ? 2 : 0), prompt: 'Attack with a unit (it gains Saboteur; a TROOPER gets +2/+0)' }); });
E('SOR_169', (st, c) => { const t = pick(st, c, 'Ready a unit with 3 or less power', all(st).filter(u => power(st, u) <= 3), { hint: 'ally' }); if (t !== null) ready(st, t); });
E('SOR_170', (st, c) => { const h = pick(st, c, 'Defeat any number of upgrades on a unit', all(st).filter(u => upgradesOn(st, u).length), { hint: 'foe' }); if (h === null) return; for (;;) { const it = pickUpgrade(st, c.p, 'Defeat an upgrade', [h], { may: true, hint: 'foe' }); if (!it) break; defeatUpgrade(st, it); if (!isUnit(st, h)) break; } });
E('SOR_171', (st, c) => { const q = pickPlayer(st, c.p, 'Choose a player: they draw 2 cards', { hint: 'me' }); if (q !== null) draw(st, q, 2); });
E('SOR_172', (st, c) => { const t = pick(st, c, 'Deal 4 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 4); });
E('SOR_173', (st, c) => { const a = choose(st, c.p, 'Bombing Run: choose an arena', [['ground', 'Ground'], ['space', 'Space']]).slice(1); for (const u of all(st).filter(x => arenaOf(st, x) === a)) damage(st, u, 3, { defer: true }); sweep(st); });
// Smoke and Cinders: each player chooses, then both discard together (Forceteki DiscardCardsFromHandSystem), so the second
// to choose has not seen the first one's discards
E('SOR_174', st => {
  const order = G(st).P.length === 2 ? [G(st).act, other(st, G(st).act)] : [G(st).act, ...opponents(st, G(st).act)];
  const keeps = order.map(q => (P(st, q).hand.length <= 2 ? P(st, q).hand.slice() : pickMany(st, q, 'Keep a card', P(st, q).hand, 2, { min: 2, hint: 'best' })));
  order.forEach((q, i) => { for (const u of P(st, q).hand.filter(x => !keeps[i].includes(x))) discardFromHand(st, q, u); });
});
E('SOR_175', (st, c) => { draw(st, c.p, 1 + 1); for (const q of opps(st, c)) if (ph(st).baseDmg[q] > 0) for (let k = 0; k < 2 && P(st, q).hand.length; k++) { const t = pickUnit(st, q, 'Discard a card from your hand', P(st, q).hand, { hint: 'worst' }); discardFromHand(st, q, t); } });
E('SOR_186', (st, c) => { const t = pick(st, c, 'Exhaust a unit: it cannot ready this round', all(st), { hint: 'foe' }); if (t === null) return; exhaust(st, t); addFx(st, { k: 'noReady', u: t, until: 'round' }); });
E('SOR_187', (st, c) => {
  const ch = pickMany(st, c.p, 'Choose a non-leader unit', all(st).filter(x => nonLeader(st, x)), 2, { hint: 'foe' }); if (!ch.length) return;
  const back = ch.length === 1 ? ch[0] : pickUnit(st, pickOpp(st, c, 'I Had No Choice: which opponent chooses?'), 'Choose the unit that returns to its owner\'s hand (the other goes to the bottom of its owner\'s deck)', ch, { hint: 'own' });
  bounce(st, back);
  for (const u of ch.filter(x => x !== back)) toDeck(st, u);
});
A.SOR_199 = { altCost: (st, u) => hasAspect(st, u, 'Cunning'), event: (st, c) => { const t = pick(st, c, 'Exhaust a unit and return each upgrade on it to its owner\'s hand', all(st), { hint: 'foe' }); if (t === null) return; exhaust(st, t); for (const up of card(st, t).att.slice()) detach(st, up, 'hand'); card(st, t).ex = 0; card(st, t).sh = 0; sweep(st); } };
E('SOR_200', (st, c) => { const q = pickOpp(st, c, 'Spark of Rebellion: look at which opponent\'s hand?'); peek(st, c.p, P(st, q).hand); const t = pickUnit(st, c.p, `${seatName(st, q)}'s hand: discard a card`, P(st, q).hand, { hint: 'foe' }); if (t !== null) discardFromHand(st, q, t); });
E('SOR_203', (st, c) => chooseTwo(st, c, [
  ['Return a non-leader unit with 4 or less power to its owner\'s hand', () => { const t = pick(st, c, 'Return a non-leader unit with 4 or less power', all(st).filter(u => nonLeader(st, u) && power(st, u) <= 4), { hint: 'foe' }); if (t !== null) bounce(st, t); }],
  ['Give a unit +4/+0 for this phase', () => { const t = pick(st, c, 'Give a unit +4/+0 for this phase', all(st), { hint: 'ally' }); if (t !== null) stFx(st, t, 4, 0); }],
  ['Exhaust up to 2 units', () => { for (const u of pickMany(st, c.p, 'Exhaust a unit', all(st), 2, { hint: 'foe' })) exhaust(st, u); }],
  ['An opponent discards a random card from their hand', () => { const q = pickOpp(st, c, 'Which opponent discards a random card?'); const h = P(st, q).hand; if (h.length) discardFromHand(st, q, h[Math.floor(rnd(st) * h.length)]); }],
]));
E('SOR_216', (st, c) => { const t = pick(st, c, 'Give an enemy unit -4/-0 for this phase', foes(st, c), { hint: 'foe' }); if (t !== null) stFx(st, t, -4, 0); });
E('SOR_217', (st, c) => { attackWith(st, c.p, { p: 1, first: true, prompt: 'Attack with a unit (+1/+0; it deals its combat damage first)' }); });
E('SOR_218', (st, c) => { const t = pick(st, c, 'Exhaust an enemy unit', foes(st, c), { hint: 'foe' }); if (t !== null) exhaust(st, t); const s = pick(st, c, 'Give a Shield token to a friendly unit that costs 3 or less', mine(st, c).filter(u => costOfCard(st, u) <= 3), { hint: 'ally' }); if (s !== null) giveShield(st, s); });
E('SOR_219', (st, c) => { const u = playFromHand(st, c.p, { filter: x => data(st, x).t === 'unit', reduce: 3, ready: true, prompt: 'Play a unit (it costs 3 less and enters play ready)' }); if (u !== null && isUnit(st, u)) addFx(st, { k: 'defeatAtRegroup', u, p: c.p }); });
E('SOR_220', (st, c) => { attackWith(st, c.p, { p: 3, prompt: 'Attack with a unit (+3/+0)' }); });
E('SOR_221', (st, c) => { const a = choose(st, c.p, 'Outmaneuver: choose an arena', [['ground', 'Ground'], ['space', 'Space']]).slice(1); for (const u of all(st).filter(x => arenaOf(st, x) === a)) exhaust(st, u); say(st, `Each unit in the ${a} arena is exhausted`); });
E('SOR_222', (st, c) => { const t = pick(st, c, 'Return a non-leader unit to its owner\'s hand', all(st).filter(x => nonLeader(st, x)), { hint: 'foe' }); if (t !== null) bounce(st, t); });
E('SOR_223', (st, c) => {
  const t = pick(st, c, 'Choose a unit', all(st), { hint: 'foe' }); if (t === null) return;
  const shown = []; let total = 0;
  const deck = P(st, c.p).deck;
  while (shown.length < 7 && deck.length > shown.length) {
    const u = deck[deck.length - 1 - shown.length]; shown.push(u); total += costOfCard(st, u);
    say(st, `${seatName(st, c.p)} reveals ${nameOf(st, u)} (total ${total})`);
    if (shown.length < 7 && deck.length > shown.length && !yn(st, c.p, `Revealed cost ${total}. Reveal another card?`, { yes: 'Reveal another', no: 'Stop' })) break;
  }
  if (total <= 7) damage(st, t, total);
  bottomRandom(st, shown);
});
E('SOR_224', (st, c) => { const t = pick(st, c, 'Take control of a non-leader unit', foes(st, c).filter(x => nonLeader(st, x)), { hint: 'foe' }); if (t === null) return; const was = ctrlOf(st, t); takeControl(st, t, c.p); addFx(st, { k: 'controlBack', u: t, p: was }); });
E('SOR_233', (st, c) => {
  const t = pick(st, c, 'Deal 7 damage to an enemy unit unless its controller says "no"', foes(st, c), { hint: 'foe' }); if (t === null) return;
  const q = ctrlOf(st, t);
  if (yn(st, q, `I Am Your Father: say "no" (${seatName(st, c.p)} draws 3 cards) or let ${nameOf(st, t)} take 7 damage?`, { yes: '"No" — they draw 3', no: 'Take 7 damage' })) { say(st, `${seatName(st, q)} says "no"`); draw(st, c.p, 3); } else damage(st, t, 7);
});
E('SOR_234', (st, c) => {
  const f = pick(st, c, 'A friendly IMPERIAL unit deals damage equal to its power to a unit', mine(st, c).filter(u => hasTrait(st, u, 'Imperial')), { hint: 'ally' }); if (f === null) return;
  const t = pick(st, c, `${nameOf(st, f)} deals ${power(st, f)} damage to`, all(st), { hint: 'foe' }); if (t === null) return;
  damage(st, t, power(st, f));
  const g2 = pick(st, c, 'Another friendly IMPERIAL unit deals damage equal to its power to the same unit', mine(st, c).filter(u => u !== f && hasTrait(st, u, 'Imperial')), { hint: 'ally' });
  if (g2 !== null && isUnit(st, t)) damage(st, t, power(st, g2));
});
E('SOR_235', (st, c) => { const u = playFromHand(st, c.p, { filter: x => data(st, x).t === 'unit' && !hasAspect(st, x, 'Heroism'), free: true, prompt: 'Play a non-Heroism unit for free' }); if (u !== null) damageBase(st, c.p, costOfCard(st, u)); });
E('SOR_245', (st, c) => { for (const u of pickMany(st, c.p, 'Give an Experience token to a REBEL unit that attacked this phase', [...new Set(ph(st).attacked)].filter(u => isUnit(st, u) && hasTrait(st, u, 'Rebel')), 3, { hint: 'ally' })) giveExp(st, u); });
E('SOR_246', (st, c) => {
  const top = topCards(st, c.p, 1)[0]; if (top === undefined) return; peek(st, c.p, [top]);
  const free = baseLeft(st, c.p) <= 5;
  const o = free ? { free: true } : { reduce: 5 };
  if (data(st, top).t === 'upgrade' || !canPlay(st, c.p, top, o)) { say(st, `${seatName(st, c.p)} looks at the top card of their deck`); return; }
  if (yn(st, c.p, `Top of your deck: ${nameOf(st, top)}. Play it${free ? ' for free' : ' (it costs 5 less)'}?`)) playCard(st, c.p, top, o);
});
E('SOR_251', (st, c) => { const it = pickUpgrade(st, c.p, 'Defeat an upgrade', all(st), { hint: 'foe' }); if (it) defeatUpgrade(st, it); });
E('SOR_252', (st, c) => { const ch = pickMany(st, c.p, 'Choose a card in a discard pile', players(st).flatMap(q => P(st, q).disc).filter(u => u !== c.me), 4, { hint: 'foe' }); bottomRandom(st, ch.map(u => { moveTo(st, u, 'deck'); return u; })); });

// ---------------------------------------------------------------------------------------------
// Upgrades (power and HP bonuses come from the card data)
// ---------------------------------------------------------------------------------------------
const host = (st, s) => card(st, s).on;
A.SOR_053 = { played: (st, c) => { const h = c.ev.host; if (nameOf(st, h) === 'Luke Skywalker') { heal(st, h, card(st, h).d); giveShield(st, h); } } };
A.SOR_054 = { grant: { attack: (st, c) => { if (hasTrait(st, c.me, 'Force')) for (const t of defUnits(st, c)) stFx(st, t, -2, -2); } } };
A.SOR_057 = { stat: (st, s, u) => (host(st, s) === u ? { kw: { sentinel: true } } : null) };
A.SOR_070 = { stat: (st, s, u) => (host(st, s) === u ? { kw: { restore: 2 } } : null) };
A.SOR_071 = { stat: (st, s, u) => { const a = atkNow(st); return a && a.t === host(st, s) && a.u === u ? { p: -1 } : null; } };
A.SOR_072 = { stat: (st, s, u) => (host(st, s) === u ? { kw: { noBase: true } } : null) };
A.SOR_121 = { grant: { attack: (st, c) => { if (c.ev.t === 'base' || !isUnit(st, c.ev.t)) return; const a = arenaOf(st, c.ev.t); const t = pick(st, c, 'You may deal 2 damage to a unit in the defender\'s arena', all(st).filter(u => arenaOf(st, u) === a), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 2); } } };
A.SOR_122 = {
  onAttach: (st, c) => { const h = c.ev.host; if (!isLeader(st, h) && costOfCard(st, h) <= 3 && ctrlOf(st, h) !== c.p) takeControl(st, h, c.p); },
  onDetach: (st, c) => { const h = c.ev.host; if (isUnit(st, h) && ctrlOf(st, h) !== ownerOf(st, h)) takeControl(st, h, ownerOf(st, h)); },
};
A.SOR_136 = { played: (st, c) => { if (nameOf(st, c.ev.host) !== 'Darth Vader') return; const t = pick(st, c, 'You may deal 4 damage to a ground unit', all(st).filter(x => ground(st, x)), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 4); } };
A.SOR_137 = { grant: { attack: (st, c) => { if (!hasTrait(st, c.me, 'Force')) return; for (const u of defenders(st, c).flatMap(q => units(st, q)).filter(x => ground(st, x))) damage(st, u, 1, { defer: true }); sweep(st); } } };
A.SOR_166 = { stat: (st, s, u) => (host(st, s) === u ? { kw: { saboteur: true } } : null) };
A.SOR_214 = { grant: { attack: (st, c) => { const r = P(st, c.p).res.find(u => card(st, u).x); if (r !== undefined) { ready(st, r); say(st, `${seatName(st, c.p)} readies a resource`); } } } };
A.SOR_215 = { played: (st, c) => { const h = c.ev.host; if (ctrlOf(st, h) === c.p && canAttackU(st, h) && yn(st, c.p, `Attack with ${nameOf(st, h)}?`)) attackWith(st, c.p, { filter: u => u === h }); } };

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
const krennic = (st, s, u) => (ctrlOf(st, u) === ctrlOf(st, s) && isDamaged(st, u) ? { p: 1 } : null);
A.SOR_001 = { lead: { stat: krennic }, unit: { stat: krennic } };
A.SOR_002 = {
  lead: { action: [{ label: 'If an enemy unit was defeated this phase, heal 1 damage from your base', cost: { exh: 1 }, run: (st, c) => { if (ph(st).defeated.some(x => x.ctrl !== c.p)) healBase(st, c.p, 1); } }] },
  unit: { when: [{ ev: 'unitDefeated', if: (st, c) => c.ev.ctrl !== c.p, run: (st, c) => healBase(st, c.p, 1) }] },
};
A.SOR_003 = { lead: { action: [{ label: 'Play a unit that costs 3 or less; it gains Sentinel for this phase', cost: { exh: 1 }, run: (st, c) => { const u = playFromHand(st, c.p, { filter: x => data(st, x).t === 'unit' && costOfCard(st, x) <= 3, prompt: 'Play a unit that costs 3 or less' }); if (u !== null) kwFx(st, u, { sentinel: true }); } }] }, unit: {} };
A.SOR_004 = { lead: { action: [{ label: 'Give a unit +0/+2 for this phase', cost: { exh: 1 }, run: (st, c) => { const t = pick(st, c, 'Give a unit +0/+2 for this phase', all(st), { hint: 'ally' }); if (t !== null) stFx(st, t, 0, 2); } }] }, unit: { noHpDefeat: true } };
A.SOR_005 = {
  lead: { action: [{ label: 'Give a Shield token to a Heroism unit you played this phase', cost: { res: 1, exh: 1 }, run: (st, c) => { const t = pick(st, c, 'Give a Shield token to a Heroism unit you played this phase', ph(st).played[c.p].filter(u => isUnit(st, u) && hasAspect(st, u, 'Heroism')), { hint: 'ally' }); if (t !== null) giveShield(st, t); } }] },
  unit: { attack: (st, c) => { const t = pick(st, c, 'You may give another unit a Shield token', all(st).filter(u => u !== c.me), { may: true, hint: 'ally' }); if (t !== null) giveShield(st, t); } },
};
A.SOR_006 = {
  lead: { action: [{ label: 'Deal 1 damage to a unit and draw a card', cost: { res: 1, exh: 1, defeatFriendly: 1 }, run: (st, c) => { const t = pick(st, c, 'Deal 1 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 1); draw(st, c.p, 1); } }] },
  unit: {
    deployed: (st, c) => { const t = pick(st, c, 'Take control of a damaged non-leader unit', all(st).filter(u => nonLeader(st, u) && isDamaged(st, u) && ctrlOf(st, u) !== c.p), { hint: 'foe' }); if (t !== null) takeControl(st, t, c.p); },
    attack: (st, c) => { const f = pick(st, c, 'You may defeat another friendly unit (then deal 1 damage to a unit and draw)', mine(st, c).filter(u => u !== c.me), { may: true, hint: 'sac' }); if (f === null) return; defeat(st, f); const t = pick(st, c, 'Deal 1 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 1); draw(st, c.p, 1); },
  },
};
A.SOR_007 = {
  lead: { action: [{ label: 'Give an Experience token to an IMPERIAL unit', cost: { res: 1, exh: 1 }, run: (st, c) => { const t = pick(st, c, 'Give an Experience token to an IMPERIAL unit', all(st).filter(u => hasTrait(st, u, 'Imperial')), { hint: 'ally' }); if (t !== null) giveExp(st, t); } }] },
  unit: { attack: (st, c) => { const t = pick(st, c, 'You may give an Experience token to another IMPERIAL unit', all(st).filter(u => u !== c.me && hasTrait(st, u, 'Imperial')), { may: true, hint: 'ally' }); if (t !== null) giveExp(st, t); } },
};
const hera = (st, s, p, u) => ctrlOf(st, s) === p && hasTrait(st, u, 'Spectre');
A.SOR_008 = { lead: { noPenalty: hera }, unit: { noPenalty: hera, attack: (st, c) => { const t = pick(st, c, 'You may give an Experience token to another unique unit', all(st).filter(u => u !== c.me && isUnique(st, u)), { may: true, hint: 'ally' }); if (t !== null) giveExp(st, t); } } };
A.SOR_009 = {
  lead: { action: [{ label: 'Attack with a REBEL unit, then you may attack with another', cost: { exh: 1 }, run: (st, c) => {
    const did = attackWith(st, c.p, { filter: u => hasTrait(st, u, 'Rebel'), prompt: 'Attack with a REBEL unit' });
    const first = G(st).lastAttacker;
    if (did && units(st, c.p).some(u => u !== first && hasTrait(st, u, 'Rebel') && canAttackU(st, u)) && yn(st, c.p, 'Attack with another REBEL unit?')) attackWith(st, c.p, { filter: u => u !== first && hasTrait(st, u, 'Rebel'), prompt: 'Attack with another REBEL unit' });
  } }] },
  unit: { completes: (st, c) => { if (units(st, c.p).some(u => u !== c.me && hasTrait(st, u, 'Rebel') && canAttackU(st, u)) && yn(st, c.p, 'Attack with another REBEL unit?')) attackWith(st, c.p, { filter: u => u !== c.me && hasTrait(st, u, 'Rebel'), prompt: 'Attack with another REBEL unit' }); } },
};
A.SOR_010 = {
  lead: { action: [{ label: 'If you played a Villainy card this phase, deal 1 damage to a unit and 1 damage to a base', cost: { res: 1, exh: 1 }, run: (st, c) => {
    if (!ph(st).played[c.p].some(u => hasAspect(st, u, 'Villainy'))) return;
    const t = pick(st, c, 'Deal 1 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 1);
    const b = pickUnitOrBase(st, c.p, 'Deal 1 damage to a base', [], { hint: 'foe' }); if (b !== null) hitAny(st, b, 1, c.p);
  } }] },
  unit: { attack: (st, c) => { const t = pick(st, c, 'You may deal 2 damage to a unit', all(st), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 2); } },
};
A.SOR_011 = {
  lead: { action: [{ label: 'Deal 2 damage to a friendly unit with 3 or less power and ready it', cost: { exh: 1 }, run: (st, c) => { const t = pick(st, c, 'Deal 2 damage to a friendly unit with 3 or less power and ready it', mine(st, c).filter(u => power(st, u) <= 3), { hint: 'sac' }); if (t === null) return; damage(st, t, 2); if (isUnit(st, t)) ready(st, t); } }] },
  unit: { attack: (st, c) => { const t = pick(st, c, 'You may deal 1 damage to another friendly unit with 3 or less power and ready it', mine(st, c).filter(u => u !== c.me && power(st, u) <= 3), { may: true, hint: 'sac' }); if (t === null) return; damage(st, t, 1); if (isUnit(st, t)) ready(st, t); } },
};
A.SOR_012 = {
  lead: { action: [{ label: 'Attack with a unit (+1/+0 if you control more units)', cost: { exh: 1 }, run: (st, c) => attackWith(st, c.p, opps(st, c).length === 1 ? { p: units(st, c.p).length > units(st, opp(st, c)).length ? 1 : 0 } : { anyDefender: true, bonusT: (u, t) => (units(st, c.p).length > units(st, t === 'base' ? opp(st, c) : /^b\d$/.test(t) ? Number(t.slice(1)) : ctrlOf(st, t)).length ? 1 : 0) }) }] },
  unit: { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) ? { kw: { raid: 1 } } : null) },
};
A.SOR_013 = {
  lead: { action: [{ label: 'If you\'ve dealt 3 or more damage to an enemy base this phase, draw a card', cost: { res: 1, exh: 1 }, run: (st, c) => { if (opps(st, c).some(q => ph(st).baseDmg[q] >= 3)) draw(st, c.p, 1); } }] },
  unit: { when: [{ ev: 'baseDamaged', if: (st, c) => c.ev.by === c.p && c.ev.p !== c.p && card(st, c.me).kr !== G(st).round, run: (st, c) => { if (yn(st, c.p, 'Cassian Andor: draw a card?')) { card(st, c.me).kr = G(st).round; draw(st, c.p, 1); } } }] },
};
A.SOR_014 = {
  lead: { action: [{ label: 'Deal 1 damage to each base', cost: { exh: 1 }, run: (st, c) => { for (const q of opps(st, c)) damageBase(st, q, 1, { by: c.p }); damageBase(st, c.p, 1); } }] },
  unit: { attack: (st, c) => { for (const q of opps(st, c)) damageBase(st, q, 1, { by: c.p }); } },
};
const readyResOf = (st, c, n) => { const k = n === 1 ? 1 : num(st, c.p, 'Ready how many resources?', 0, Math.min(n, P(st, c.p).res.filter(u => card(st, u).x).length)); for (let i = 0; i < k; i++) { const r = P(st, c.p).res.find(u => card(st, u).x); if (r !== undefined) ready(st, r); } if (k) say(st, `${seatName(st, c.p)} readies ${k === 1 ? 'a resource' : `${k} resources`}`); };
A.SOR_015 = {
  lead: { when: [{ ev: 'leavesPlay', if: (st, c) => c.ev.ctrl !== c.p && !card(st, c.me).x && atHome(st, c.me), may: 'exhaust Boba Fett to ready a resource', run: (st, c) => { exhaust(st, c.me); readyResOf(st, c, 1); } }] },
  unit: { completes: (st, c) => { if (ph(st).left.some(x => x.ctrl !== c.p)) readyResOf(st, c, 2); } },
};
const thrawnLook = (st, c) => { const tops = players(st).map(q => topCards(st, q, 1)[0]).filter(u => u !== undefined); peek(st, c.p, tops); say(st, `${seatName(st, c.p)} looks at the top card of each deck`); };
const thrawnReveal = (st, c) => { const q = pickPlayer(st, c.p, 'Reveal the top card of whose deck?', { hint: 'opp' }); if (q === null) return; const top = topCards(st, q, 1)[0]; if (top === undefined) return; say(st, `${seatName(st, c.p)} reveals ${nameOf(st, top)} (cost ${costOfCard(st, top)})`); const t = pick(st, c, `Exhaust a unit that costs ${costOfCard(st, top)} or less`, all(st).filter(u => costOfCard(st, u) <= costOfCard(st, top)), { hint: 'foe' }); if (t !== null) exhaust(st, t); };
A.SOR_016 = {
  lead: { when: [{ ev: 'phaseStart', run: thrawnLook }], action: [{ label: 'Reveal the top card of a deck; exhaust a unit that costs the same or less', cost: { res: 1, exh: 1 }, run: thrawnReveal }] },
  unit: { when: [{ ev: 'phaseStart', run: thrawnLook }], attack: (st, c) => { if (yn(st, c.p, 'Reveal the top card of a deck to exhaust a unit?')) thrawnReveal(st, c); } },
};
A.SOR_017 = {
  lead: { action: [{ label: 'Put a card from your hand into play as a resource and ready it', cost: { exh: 1 }, can: (st, c) => P(st, c.p).hand.length > 0, run: (st, c) => { const t = pick(st, c, 'Put a card from your hand into play as a resource', P(st, c.p).hand, { hint: 'worst' }); if (t === null) return; addResource(st, c.p, t, { ready: true }); addFx(st, { k: 'defeatRes', p: c.p }); } }] },
  unit: { attack: (st, c) => { const top = topCards(st, c.p, 1)[0]; if (top === undefined) return; addResource(st, c.p, top, { ready: true }); say(st, `${seatName(st, c.p)} puts the top card of their deck into play as a resource`); addFx(st, { k: 'defeatRes', p: c.p }); } },
};
A.SOR_018 = {
  lead: { action: [{ label: 'Attack with a unit; the defender gets -1/-0', cost: { exh: 1 }, run: (st, c) => attackWith(st, c.p, { dp: -1 }) }] },
  unit: { stat: (st, s, u) => { const a = atkNow(st); return a && a.t === u && ctrlOf(st, a.u) === ctrlOf(st, s) ? { p: -1 } : null; } },
};

// ---------------------------------------------------------------------------------------------
// Bases: epic actions (once a game)
// ---------------------------------------------------------------------------------------------
A.SOR_019 = { epic: (st, c) => { const t = pick(st, c, 'Give a Shield token to a non-leader unit', all(st).filter(x => nonLeader(st, x)), { hint: 'ally' }); if (t !== null) giveShield(st, t); } };
A.SOR_022 = { epic: (st, c) => playFromHand(st, c.p, { filter: u => data(st, u).t === 'unit' && costOfCard(st, u) <= 6, fx: [{ k: 'mod', v: { kw: { ambush: true } }, until: 'phase' }], prompt: 'Play a unit that costs 6 or less (it gains Ambush)' }) };
A.SOR_025 = { epic: (st, c) => { const t = pick(st, c, 'Deal 3 damage to a damaged non-leader unit', all(st).filter(u => nonLeader(st, u) && isDamaged(st, u)), { hint: 'foe' }); if (t !== null) damage(st, t, 3); } };
A.SOR_028 = { epic: (st, c) => { const t = pick(st, c, 'Give a non-leader unit -4/-0 for this phase', all(st).filter(x => nonLeader(st, x)), { hint: 'foe' }); if (t !== null) stFx(st, t, -4, 0); } };

/** Cards whose text has an ability not written here (none in Spark of Rebellion): the deck builder refuses them. */
export const UNIMPLEMENTED = new Set(Object.values(CARDS).filter(d => d.t !== 'token' && d.t !== 'tokenUnit' && d.text && !A[d.id] && !KW_ONLY.test(d.text.trim())).map(d => d.id));

/**
 * The helpers a later set's file (cards-<set>.js, e.g. cards-shd.js) uses: import them from './cards.js'. Add a name
 * here when a set needs another; on a merge conflict keep every name from both sides.
 */
export {
  A, E, opp, foes, mine, all, stFx, kwFx, pick, nonLeader, ground, atkNow, hasForce, controls, playedThisPhase, peek, pickUnitOrBase, hitAny,
  searchTop, bottomRandom, playFromHand, chooseTwo, divide, pickUpgrade, rearrangeTop, allCardNames, nameACard, attackBonus, canAttackU, host,
  readyResOf, opps, pickOpp, enemyRes, defender, searchCount,
};
