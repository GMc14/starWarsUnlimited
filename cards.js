/**
 * cards.js — the abilities of every Spark of Rebellion card, registered in REG.abil[<set>_<number>].
 *
 * A card's entry (all optional):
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
  atHome, leadersHome, opponents, players,
} from './core.js';
import { attackWith, playCard, canPlay, doAttack, attackTargets, deployLeader, pay, canAttack, canPay, funds } from './rules.js';

const A = REG.abil;
/** The opponent with two players; with more, the next opponent clockwise (only where the card's wording leaves no choice). */
const opp = c => other(c.p);
/** Every enemy unit: the units of each opponent (all of them with three or more players). */
const foes = c => opponents(c.p).flatMap(units);
const mine = c => units(c.p);
const all = () => players().flatMap(units);
/** "Each opponent" / "opponents": every opponent still in, clockwise. */
const opps = c => opponents(c.p);
/**
 * "An opponent" (CR 11.4.2): the player who played or controls the card chooses which opponent; no question when only
 * one is possible (two players, or o.filter leaves one). Returns the seat.
 */
function pickOpp(c, prompt = 'Choose an opponent', o = {}) {
  const every = opponents(c.p), qs = o.filter ? every.filter(o.filter) : every;
  const list = qs.length ? qs : every;
  if (list.length <= 1) return list.length ? list[0] : other(c.p);
  return Number(ask1(c.p, prompt, list.map(q => ({ v: `p${q}`, label: seatName(q) })), { hint: o.hint || 'opp' }).slice(1));
}
/** "The defending player" during an attack: the defender's controller or the attacked base's owner. */
const defender = c => { const a = G().atk; return a && a.q !== undefined ? a.q : a && a.t !== 'base' && G().c[a.t] && ctrlOf(a.t) !== c.p ? ctrlOf(a.t) : other(c.p); };
const stFx = (u, p, h, until = 'phase') => { if (isUnit(u)) { addFx({ k: 'st', u, p, h, until }); say(`${nameOf(u)} gets ${p >= 0 ? '+' : ''}${p}/${h >= 0 ? '+' : ''}${h}`); sweep(); } };
const kwFx = (u, kw, until = 'phase') => { if (isUnit(u)) addFx({ k: 'kw', u, kw, until }); };
const pick = (c, prompt, cands, o = {}) => pickUnit(c.p, prompt, cands, o);
const nonLeader = u => !isLeader(u);
const ground = u => arenaOf(u) === 'ground';
const atkNow = () => G().atk;
const hasForce = p => units(p).some(u => hasTrait(u, 'Force'));
const controls = (p, name) => units(p).some(u => nameOf(u) === name) || leadersHome(p).some(l => nameOf(l) === name);
const playedThisPhase = (c) => ph().played[c.p].filter(u => u !== c.me);
/** p looks at these cards. Cards in the other player's hand stay known while they stay there (common/lib/known.js). */
const peek = (p, uids) => {
  G().peek[p] = [...new Set([...(G().peek[p] || []), ...uids])];
  const inHand = uids.filter(u => G().c[u].z === 'hand' && G().c[u].own !== p);
  if (inHand.length) { see(G(), p, inHand, `hand:${G().c[inHand[0]].own}`); say(`${seatName(p)} sees ${inHand.map(u => nameOf(u)).join(', ')}`); }
};

/** A unit or a base: the uid, or 'b0' / 'b1'. */
function pickUnitOrBase(p, prompt, unitCands, o = {}) {
  const opts = unitCands.map(u => ({ v: `c${u}`, u, label: nameOf(u) }));
  const bases = o.bases || [p, ...opponents(p)];
  for (const q of bases) opts.push({ v: `b${q}`, label: q === p ? 'Your base' : `${seatName(q)}'s base`, base: q });
  const v = ask1(p, prompt, opts, o);
  return v === null ? null : v[0] === 'b' ? `b${v.slice(1)}` : Number(v.slice(1));
}
const hitAny = (t, n, by) => { if (typeof t === 'string') damageBase(Number(t.slice(1)), n, { by }); else damage(t, n); };
/** Search the top n of p's deck for up to max cards (filter); draw them, the rest go to the bottom in a random order. */
function searchTop(p, n, filter, max, verb = 'draw') {
  n = searchCount(p, n);
  const top = topCards(p, n);
  peek(p, top);
  let left = top.slice();
  const got = [];
  while (got.length < max) {
    const cands = left.filter(u => filter(u, got));
    if (!cands.length) break;
    const u = pickUnit(p, `Choose a card to ${verb} (${got.length + 1} of up to ${max})`, cands, { may: true, hint: 'best' });
    if (u === null) break;
    got.push(u); left = left.filter(x => x !== u);
  }
  if (verb === 'draw') for (const u of got) { moveTo(u, 'hand'); say(`${seatName(p)} reveals and draws ${nameOf(u)}`); }
  bottomRandom(left);
  return got;
}
/**
 * "If you would search a number of cards from your deck, search twice that number of cards instead" (Arcana Star Map,
 * Ashes of the Empire): an upgrade with searchTwice on a unit p controls doubles n (once per such upgrade).
 */
function searchCount(p, n) {
  for (const u of units(p)) for (const up of card(u).ups) if ((A[card(up).id] || {}).searchTwice) n *= 2;
  return n;
}
function bottomRandom(list) {
  const l = list.slice();
  for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
  for (const u of l) if (card(u).z === 'deck') putOnBottom(u);
}
/** Play a card from p's hand that passes the filter, with o's discounts (o.upgrades: upgrades too); returns its uid or null. */
function playFromHand(p, o = {}) {
  const cands = P(p).hand.filter(u => (o.upgrades || data(u).t !== 'upgrade') && (!o.filter || o.filter(u)) && canPlay(p, u, o));
  const u = pickUnit(p, o.prompt || 'Play a card from your hand', cands, { may: !!o.may, hint: 'play' });
  if (u === null) return null;
  playCard(p, u, o);
  return u;
}
/** "Choose two, in any order": the modes are [label, fn]. */
function chooseTwo(c, modes) {
  const left = modes.map((m, i) => [String(i), m[0]]);
  for (let k = 0; k < 2; k++) {
    const v = choose(c.p, k === 0 ? 'Choose the first of two' : 'Choose the second', left.filter(x => x));
    const i = Number(v.slice(1));
    left[left.findIndex(x => x && x[0] === String(i))] = null;
    say(`${seatName(c.p)} chooses: ${modes[i][0]}`);
    modes[i][1]();
    sweep();
  }
}
/** Deal n damage divided as p chooses among the cands (a function giving the live list). */
function divide(p, n, cands, prompt) {
  let left = n;
  while (left > 0) {
    const cs = cands();
    if (!cs.length) break;
    const u = pick({ p }, `${prompt} (${left} left)`, cs, { hint: 'foe' });
    const k = num(p, `How much of it to ${nameOf(u)}?`, 1, left);
    damage(u, k); left -= k;
  }
}
const pickUpgrade = (p, prompt, hosts, o = {}) => {
  const opts = hosts.flatMap(h => upgradesOn(h).filter(it => !o.filter || o.filter(it)).map(it => ({ v: it.v, u: h, label: `${nameOf(h)}: ${it.label}`, it })));
  const v = ask1(p, prompt, opts, o);
  return v === null ? null : opts.find(x => x.v === v).it;
};
/** Rearrange the top n: each may go to the bottom; the rest go back on top in the order chosen. */
function rearrangeTop(p, n) {
  const top = topCards(p, n);
  peek(p, top);
  const keep = [];
  for (const u of top) { if (yn(p, `Put ${nameOf(u)} on the bottom of your deck?`)) putOnBottom(u); else keep.push(u); }
  if (keep.length === 2) {
    const first = pickUnit(p, 'Which goes on top?', keep);
    const second = keep.find(u => u !== first);
    moveTo(second, 'deck'); moveTo(first, 'deck');
  }
}
const allCardNames = () => [...new Set(Object.values(CARDS).filter(d => d.t !== 'leader' && d.t !== 'base' && d.t !== 'token').map(d => d.n))].sort();
const nameACard = (c, prompt) => {
  const names = allCardNames();
  const v = choose(c.p, prompt, names.map((n, i) => [String(i), n]), { hint: 'name' });
  return names[Number(v.slice(1))];
};

// ---------------------------------------------------------------------------------------------
// Vigilance and Villainy / Heroism units
// ---------------------------------------------------------------------------------------------
A.SOR_031 = { played: c => rearrangeTop(c.p, 2), defeated: c => rearrangeTop(c.p, 2) };
A.SOR_033 = { played: c => {
  const f = pick(c, 'Deal 2 damage to a friendly ground unit', mine(c).filter(ground), { hint: 'sac' }); if (f !== null) damage(f, 2);
  const e = pick(c, 'Deal 2 damage to an enemy ground unit', foes(c).filter(ground), { hint: 'foe' }); if (e !== null) damage(e, 2);
} };
A.SOR_034 = { costMod: (s, p, u) => (ctrlOf(s) !== p && data(u).t === 'event' ? 1 : 0) };
A.SOR_035 = { played: c => {
  const vig = P(c.p).hand.filter(u => hasAspect(u, 'Vigilance'));
  const shown = pickMany(c.p, 'Reveal a Vigilance card', vig, 4, { hint: 'best' });
  if (shown.length) { say(`${seatName(c.p)} reveals ${shown.map(nameOf).join(', ')}`); giveExp(c.me, shown.length); }
} };
A.SOR_036 = { when: [{ ev: 'unitDefeated', if: c => c.ev.ctrl !== c.p, run: c => { const t = pick(c, 'Give an Experience token to a friendly unit', mine(c), { hint: 'ally' }); if (t !== null) giveExp(t); } }] };
A.SOR_037 = { played: c => { for (const u of mine(c).filter(isDamaged)) giveExp(u); } };
A.SOR_038 = { played: c => { const t = pick(c, 'You may defeat a unit with 4 or less remaining HP', all().filter(u => remaining(u) <= 4), { may: true, hint: 'foe' }); if (t !== null) defeat(t); } };
A.SOR_039 = { played: () => { for (const u of all().filter(ground)) exhaust(u); say('All ground units are exhausted'); } };
const avenger = c => { const q = pickOpp(c, `${nameOf(c.me)}: which opponent chooses a non-leader unit they control to defeat?`); const t = pickUnit(q, 'Choose a non-leader unit you control: it is defeated', units(q).filter(nonLeader), { hint: 'sac' }); if (t !== null) defeat(t); };
A.SOR_040 = { played: avenger, attack: avenger };
A.SOR_045 = { defeated: c => { for (const q of [c.p, ...opps(c)]) if (yn(c.p, `Yoda: does ${q === c.p ? 'you' : seatName(q)} draw a card?`)) draw(q, 1); } };
A.SOR_047 = { attack: c => {
  const n = mine(c).filter(u => hasTrait(u, 'Spectre')).length;
  const q = defender(c);
  if (!n || !yn(c.p, `Discard ${n} card${n > 1 ? 's' : ''} from ${seatName(q)}'s deck?`)) return;
  const gone = discardTop(q, n);
  const asp = new Set(gone.flatMap(aspectsOf));
  say(`Discarded ${gone.map(nameOf).join(', ') || 'nothing'}`);
  healBase(c.p, asp.size);
} };
A.SOR_048 = { stat: (s, u) => (u === s && card(s).d === 0 ? { kw: { sentinel: true } } : null) };
A.SOR_049 = { defeated: c => { const t = pick(c, 'Give 2 Experience tokens to another friendly unit', mine(c), { hint: 'ally' }); if (t === null) return; giveExp(t, 2); if (hasTrait(t, 'Force')) draw(c.p, 1); } };
const ghost = c => { const t = pick(c, 'You may give a Shield token to another SPECTRE unit', all().filter(u => u !== c.me && hasTrait(u, 'Spectre')), { may: true, hint: 'ally' }); if (t !== null) giveShield(t); };
A.SOR_050 = { played: ghost, attack: ghost };
A.SOR_051 = { played: c => { const t = pick(c, 'Give an enemy unit -3/-3 (−6/−6 if a friendly unit was defeated this phase)', foes(c), { hint: 'foe' }); if (t === null) return; const six = ph().defeated.some(x => x.ctrl === c.p); stFx(t, six ? -6 : -3, six ? -6 : -3); } };
A.SOR_052 = { played: c => {
  let left = 8, total = 0;
  while (left > 0) {
    const cands = all().filter(u => u !== c.me && card(u).d > 0);
    const bases = players().filter(q => card(P(q).base).d > 0);
    if (!cands.length && !bases.length) break;
    const t = pickUnitOrBase(c.p, `Redemption: heal from (${left} left)`, cands, { may: true, bases, hint: 'heal' });
    if (t === null) break;
    const max = Math.min(left, typeof t === 'string' ? card(P(Number(t.slice(1))).base).d : card(t).d);
    const k = num(c.p, 'Heal how much?', 1, max);
    total += typeof t === 'string' ? healBase(Number(t.slice(1)), k) : heal(t, k);
    left -= k;
  }
  if (total) damage(c.me, total);
} };
A.SOR_056 = { attack: c => addFx({ k: 'cost', p: c.p, n: -2, req: { notAsp: ['Heroism', 'Villainy'] }, once: 1, until: 'phase' }) };
A.SOR_059 = { attack: c => { const t = pick(c, 'You may heal 2 damage from another unit', all().filter(u => u !== c.me && card(u).d > 0), { may: true, hint: 'heal' }); if (t !== null) heal(t, 2); } };
A.SOR_060 = { defeated: c => { const t = pick(c, 'You may give a Shield token to a Vigilance unit', all().filter(u => hasAspect(u, 'Vigilance')), { may: true, hint: 'ally' }); if (t !== null) giveShield(t); } };
A.SOR_061 = { costMod: (s, p, u, o) => (ctrlOf(s) === p && data(u).t === 'upgrade' && o && o.to === s && card(s).upPlayed !== G().round ? -1 : 0) };
A.SOR_062 = { played: c => { const n = nameACard(c, 'Name a card your opponent cannot play while Regional Governor is in play'); card(c.me).named = n; say(`${seatName(c.p)} names ${n}`); } };
A.SOR_065 = { stat: (s, u) => (u === s && hasInitiative(ctrlOf(s)) ? { kw: { sentinel: true } } : null) };
A.SOR_067 = { attack: c => { if (mine(c).some(isLeader) && yn(c.p, 'Draw a card?')) draw(c.p, 1); } };
A.SOR_068 = { played: c => { if (mine(c).some(u => u !== c.me && hasAspect(u, 'Vigilance'))) healBase(c.p, 4); } };

// Command
A.SOR_079 = { stat: (s, u) => (ctrlOf(u) === ctrlOf(s) && !isLeader(u) && costOfCard(u) >= 6 ? { kw: { ambush: true } } : null) };
A.SOR_080 = { played: c => { for (const u of pickMany(c.p, 'Give an Experience token to a TROOPER unit', all().filter(u => hasTrait(u, 'Trooper')), 3, { hint: 'ally' })) giveExp(u); } };
A.SOR_081 = { stat: (s, u) => (u === s && resources(ctrlOf(s)) >= 6 ? { p: 2 } : null) };
A.SOR_082 = { stat: (s, u) => {
  if (u !== s) return null;
  const p = ctrlOf(s), r = {};
  if (units(p).some(x => hasTrait(x, 'Official'))) r.kw = { sentinel: true };
  if (controls(p, 'Emperor Palpatine')) r.h = 1;
  return r;
} };
A.SOR_083 = { defeated: c => { if (card(c.me).z === 'disc' && yn(c.p, 'Put Superlaser Technician into play as a resource, ready?')) { addResource(c.p, c.me, { ready: true }); say(`${seatName(c.p)} puts Superlaser Technician into play as a resource`); } } };
A.SOR_084 = { played: c => searchTop(c.p, 5, u => data(u).t === 'unit' && hasTrait(u, 'Imperial'), 2) };
A.SOR_085 = { combat: c => { const t = c.ev.t; if (c.ev.tUnit && t !== 'base' && isUnit(t) && !isLeader(t)) defeat(t); } };
A.SOR_086 = { played: c => { const t = pick(c, 'Give a unit Sentinel for this phase', all(), { hint: 'ally' }); if (t !== null) kwFx(t, { sentinel: true }); } };
A.SOR_087 = { played: c => {
  let left = 3;
  const top = topCards(c.p, 10); peek(c.p, top);
  let pool = top.slice();
  for (;;) {
    const cands = pool.filter(u => data(u).t === 'unit' && hasAspect(u, 'Villainy') && costOfCard(u) <= left);
    const u = pick(c, `Play a Villainy unit for free (combined cost ${3 - left} of 3)`, cands, { may: true, hint: 'best' });
    if (u === null) break;
    left -= costOfCard(u); pool = pool.filter(x => x !== u);
    playCard(c.p, u, { free: true });
  }
  bottomRandom(pool);
} };
A.SOR_088 = { completes: c => {
  if (!c.ev.defeated || !(c.ev.excess > 0)) return;
  const t = pick(c, `You may deal ${c.ev.excess} excess damage to an enemy ground unit`, foes(c).filter(ground), { may: true, hint: 'foe' }); if (t !== null) damage(t, c.ev.excess);
} };
A.SOR_089 = { eventBlock: (s, p) => ctrlOf(s) !== p };
A.SOR_090 = { played: c => { const t = pick(c, `You may deal ${resources(c.p)} damage to a unit`, all(), { may: true, hint: 'foe' }); if (t !== null) damage(t, resources(c.p)); } };
A.SOR_093 = { action: [{ label: 'Play a unit from your hand (it costs 1 less)', cost: { exh: 1 }, run: c => playFromHand(c.p, { filter: u => data(u).t === 'unit', reduce: 1, prompt: 'Play a unit (it costs 1 less)' }) }] };
A.SOR_094 = { action: [{ label: 'Give an Experience token to another friendly unit', cost: { exh: 1 }, run: c => { const t = pick(c, 'Give an Experience token to', mine(c).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) giveExp(t); } }] };
A.SOR_096 = { played: c => searchTop(c.p, 5, u => hasTrait(u, 'Rebel'), 1) };
A.SOR_097 = { played: c => { const t = pick(c, 'You may deal damage equal to the number of your units in its arena', all(), { may: true, hint: 'foe' }); if (t !== null) damage(t, mine(c).filter(u => arenaOf(u) === arenaOf(t)).length); } };
A.SOR_099 = { played: c => { const t = pick(c, 'You may return a friendly non-leader ground unit to its owner\'s hand, then draw', mine(c).filter(u => ground(u) && nonLeader(u)), { may: true, hint: 'sac' }); if (t !== null) { bounce(t); draw(c.p, 1); } } };
A.SOR_100 = { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) && hasTrait(u, 'Vehicle') ? { p: 1, h: 1, kw: { ambush: true } } : null) };
A.SOR_101 = { played: c => { const t = pick(c, 'Return a unit that costs 2 or less from your discard pile to your hand', P(c.p).disc.filter(u => data(u).t === 'unit' && costOfCard(u) <= 2), { hint: 'best' }); if (t !== null) { moveTo(t, 'hand'); say(`${nameOf(t)} returns to ${seatName(c.p)}'s hand`); } } };
A.SOR_102 = {
  stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) ? { kw: { restore: 1 } } : null),
  played: c => { const t = pick(c, 'Play a Heroism unit from your discard pile (it costs 3 less)', P(c.p).disc.filter(u => data(u).t === 'unit' && hasAspect(u, 'Heroism') && canPlay(c.p, u, { reduce: 3 })), { hint: 'best' }); if (t !== null) playCard(c.p, t, { reduce: 3 }); },
};
A.SOR_105 = { krell: true };   // each other friendly unit gains "When Defeated: you may draw a card" (core.js defeat)
A.SOR_108 = { defeated: c => { const t = pick(c, 'You may give an Experience token to a unit', all(), { may: true, hint: 'ally' }); if (t !== null) giveExp(t); } };
A.SOR_109 = { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.t === 'unit' && hasAspect(c.ev.u, 'Command'), run: c => healBase(c.p, 1) }] };
A.SOR_110 = { action: [{ label: 'Attack with a unit, even if it is exhausted (not a base)', cost: { defeatSelf: 1 }, can: c => mine(c).some(u => u !== c.me && attackTargets(u, { noBase: true }).length), run: c => attackWith(c.p, { any: true, noBase: true }) }] };
A.SOR_111 = { played: c => draw(c.p, 1) };
A.SOR_112 = { stat: (s, u) => (u === s && hasInitiative(ctrlOf(s)) ? { kw: { restore: 2 } } : null) };
A.SOR_113 = { stat: (s, u) => (u === s && resources(ctrlOf(s)) >= 6 ? { kw: { sentinel: true } } : null) };
A.SOR_114 = { stat: (s, u) => (u === s && units(ctrlOf(s)).some(x => x !== s && hasAspect(x, 'Command')) ? { kw: { ambush: true } } : null) };
A.SOR_115 = { when: [{ ev: 'unitDefeated', if: c => c.ev.unique && c.ev.u !== c.me && card(c.me).kr !== G().round, run: c => { if (yn(c.p, 'Agent Kallus: draw a card?')) { card(c.me).kr = G().round; draw(c.p, 1); } } }] };
A.SOR_116 = { attack: c => { if (!mine(c).some(isLeader)) return; const t = pick(c, 'Give a friendly unit +2/+2 for this phase', mine(c), { hint: 'ally' }); if (t !== null) stFx(t, 2, 2); } };
A.SOR_118 = { stat: (s, u) => (u === s ? { p: resources(ctrlOf(s)), h: resources(ctrlOf(s)) } : null) };
const walker = c => {
  const top = topCards(c.p, 1)[0]; if (top === undefined) return;
  peek(c.p, [top]);
  const v = choose(c.p, `Top of your deck: ${nameOf(top)}`, [['draw', 'Draw it'], ['disc', 'Discard it and heal 3 from your base']]);
  if (v === 'sdraw') draw(c.p, 1); else { discardTop(c.p, 1); say(`${seatName(c.p)} discards ${nameOf(top)}`); healBase(c.p, 3); }
};
A.SOR_119 = { played: walker, attack: walker };

// Aggression
A.SOR_129 = { action: [{ label: 'Play an IMPERIAL unit from your hand; it enters play ready', cost: { exh: 1 }, run: c => {
  const u = playFromHand(c.p, { filter: x => data(x).t === 'unit' && hasTrait(x, 'Imperial'), ready: true, prompt: 'Play an IMPERIAL unit (it enters play ready)' });
  if (u === null) return;
  for (const q of opps(c)) { const t = pickUnit(q, 'You may ready a unit', units(q).filter(x => card(x).x), { may: true, hint: 'ally' }); if (t !== null) ready(t); }
} }] };
A.SOR_130 = { stat: (s, u) => { const a = atkNow(); return u === s && a && a.u === s && a.t !== 'base' && isUnit(a.t) && isDamaged(a.t) ? { p: 2, kw: { overwhelm: true } } : null; } };
A.SOR_131 = {
  stat: (s, u) => (u === s && card(s).d ? { kw: { raid: card(s).d } } : null),
  attack: c => { if (!yn(c.p, 'Deal 1 damage to Fifth Brother and 1 damage to another ground unit?')) return; damage(c.me, 1); const t = pick(c, 'Deal 1 damage to another ground unit', all().filter(u => u !== c.me && ground(u)), { hint: 'foe' }); if (t !== null) damage(t, 1); },
};
A.SOR_132 = { played: c => { const t = pick(c, 'You may deal 3 damage to a space unit', all().filter(u => arenaOf(u) === 'space'), { may: true, hint: 'foe' }); if (t !== null) damage(t, 3); } };
A.SOR_133 = { combat: c => { if (!c.ev.toBase) return; const t = pick(c, 'You may deal 3 damage to a ground unit that opponent controls', units(defender(c)).filter(ground), { may: true, hint: 'foe' }); if (t !== null) damage(t, 3); } };
const raider = c => { damageBase(pickOpp(c, 'Ruthless Raider: deal 2 damage to which enemy base?', { hint: 'foe' }), 2, { by: c.p }); const t = pick(c, 'Deal 2 damage to an enemy unit', foes(c), { hint: 'foe' }); if (t !== null) damage(t, 2); };
A.SOR_134 = { played: raider, defeated: raider };
A.SOR_135 = { played: c => divide(c.p, 6, () => foes(c), 'Deal 6 damage divided among enemy units') };
A.SOR_140 = { played: c => { const t = pick(c, 'A unit loses Sentinel for this phase', all().filter(u => hasKw(u, 'sentinel')), { hint: 'foe' }); if (t !== null) { addFx({ k: 'noKw', u: t, name: 'sentinel', until: 'phase' }); say(`${nameOf(t)} loses Sentinel for this phase`); } } };
A.SOR_142 = {
  stat: (s, u) => { if (u !== s) return null; const asp = new Set(units(ctrlOf(s)).filter(x => x !== s).flatMap(aspectsOf)); return asp.size >= 3 ? { kw: { untargetable: true } } : null; },
  attack: c => { const opts = []; if (c.ev.t !== 'base' && isUnit(c.ev.t)) opts.push(c.ev.t); const t = pickUnitOrBase(c.p, 'You may deal 1 damage to the defender or to a base', opts, { may: true, hint: 'foe' }); if (t !== null) hitAny(t, 1, c.p); },
};
A.SOR_143 = { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.u !== c.me && hasAspect(c.ev.u, 'Aggression'), run: c => { const t = pickUnitOrBase(c.p, 'Fighters For Freedom: you may deal 1 damage to a base', [], { may: true, hint: 'foe' }); if (t !== null) hitAny(t, 1, c.p); } }] };
A.SOR_144 = { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) && hasAspect(u, 'Heroism') ? { kw: { raid: 1 } } : null) };
A.SOR_145 = { defeated: c => { for (const q of opps(c)) { const v = choose(c.p, `K-2SO: choose for ${seatName(q)}`, [['base', 'Deal 3 damage to their base'], ['disc', 'They discard a card from their hand']]); if (v === 'sbase') damageBase(q, 3, { by: c.p }); else { const t = pickUnit(q, 'Discard a card from your hand', P(q).hand, { hint: 'worst' }); if (t !== null) discardFromHand(q, t); } } } };
A.SOR_146 = { completes: c => { if (!c.ev.defeated) return; const t = pick(c, 'You may deal 4 damage to a ground unit', all().filter(ground), { may: true, hint: 'foe' }); if (t !== null) damage(t, 4); } };
const blackOne = c => { if (yn(c.p, 'Discard your hand and draw 3 cards?')) { for (const u of P(c.p).hand.slice()) discardFromHand(c.p, u); draw(c.p, 3); } };
A.SOR_147 = { played: blackOne, defeated: blackOne };
A.SOR_148 = { played: c => { if (players().some(q => card(P(q).base).d >= 15)) ready(c.me); } };
A.SOR_149 = { completes: c => { if (c.ev.defeated) { ready(c.me); say('Mace Windu readies'); } } };
A.SOR_153 = { extraCost: (s, p, u) => (data(u).t === 'event' ? { baseDmg: 2 } : null) };
A.SOR_156 = { attack: c => { const t = pick(c, 'Another friendly Aggression unit gains Raid 2 for this phase', mine(c).filter(u => u !== c.me && hasAspect(u, 'Aggression')), { hint: 'ally' }); if (t !== null) kwFx(t, { raid: 2 }); } };
A.SOR_158 = { attack: c => { if (!mine(c).some(isLeader)) return; const t = pickUnitOrBase(c.p, 'Deal 2 damage to a ground unit or a base', all().filter(ground), { hint: 'foe' }); if (t !== null) hitAny(t, 2, c.p); } };
A.SOR_159 = { stat: (s, u) => (u === s && units(ctrlOf(s)).some(x => x !== s && hasAspect(x, 'Aggression')) ? { kw: { raid: 2 } } : null) };
const wolffe = () => { addFx({ k: 'noHeal', until: 'phase' }); say('Bases cannot be healed this phase'); };
A.SOR_160 = { played: wolffe, attack: wolffe };
A.SOR_161 = { stat: (s, u) => (u === s && hasInitiative(ctrlOf(s)) ? { p: 2 } : null) };
A.SOR_162 = { played: c => { const it = pickUpgrade(c.p, 'You may defeat an upgrade', all(), { may: true, hint: 'foe' }); if (it) defeatUpgrade(it); } };
A.SOR_163 = { defeated: c => { if (hasInitiative(c.p)) draw(c.p, 2); } };

// Cunning
A.SOR_176 = { played: c => { const ev = P(c.p).hand.filter(u => data(u).t === 'event'); const e = pick(c, 'You may reveal an event from your hand', ev, { may: true }); if (e === null) return; say(`${seatName(c.p)} reveals ${nameOf(e)}`); const t = pick(c, 'Deal 1 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 1); } };
A.SOR_177 = { action: [{ label: 'Play an event from your hand (it costs 1 less)', cost: { exh: 1 }, run: c => playFromHand(c.p, { filter: u => data(u).t === 'event', reduce: 1, prompt: 'Play an event (it costs 1 less)' }) }] };
A.SOR_178 = { played: c => { if (!mine(c).some(u => u !== c.me && hasAspect(u, 'Cunning'))) return; const t = pick(c, 'Exhaust an enemy unit that costs 4 or less', foes(c).filter(u => costOfCard(u) <= 4), { hint: 'foe' }); if (t !== null) exhaust(t); } };
A.SOR_179 = { attack: c => { const t = c.ev.t; if (t !== 'base' && isUnit(t) && card(t).x && card(t).ent !== G().round) damage(t, 3); } };
A.SOR_181 = {
  costMod: (s, p, u) => (ctrlOf(s) === p && data(u).t === 'event' && hasTrait(u, 'Trick') ? -1 : 0),
  played: c => searchTop(c.p, 8, u => data(u).t === 'event' && hasTrait(u, 'Trick'), 1),
};
A.SOR_182 = { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.t === 'event', run: c => { const t = pick(c, 'Bossk: you may deal 2 damage to a unit', all(), { may: true, hint: 'foe' }); if (t !== null) damage(t, 2); } }] };
A.SOR_183 = { played: c => { const t = pickUnit(c.p, 'You may return an event from a discard pile to its owner\'s hand', players().flatMap(q => P(q).disc).filter(u => data(u).t === 'event'), { may: true, hint: 'best' }); if (t !== null) { moveTo(t, 'hand'); say(`${nameOf(t)} returns to ${seatName(ownerOf(t))}'s hand`); } } };
A.SOR_184 = {
  played: c => { if (['Boba Fett', 'Jango Fett'].some(n => controls(c.p, n))) ready(c.me); },
  action: [{ label: 'Exhaust a non-unique unit', cost: { res: 2 }, run: c => { const t = pick(c, 'Exhaust a non-unique unit', all().filter(u => !isUnique(u)), { hint: 'foe' }); if (t !== null) exhaust(t); } }],
};
A.SOR_185 = { attack: c => { const n = nameACard(c, 'Name a card: your opponent discards a card with that name'); const q = pickOpp(c, 'Chimaera: which opponent reveals their hand?'); say(`${seatName(c.p)} names ${n}; ${seatName(q)} reveals their hand`); const t = P(q).hand.find(u => nameOf(u) === n); if (t !== undefined) discardFromHand(q, t); } };
A.SOR_188 = {
  stat: (s, u) => (u === s && units(ctrlOf(s)).some(x => x !== s && hasTrait(x, 'Spectre')) ? { kw: { raid: 1 } } : null),
  attack: c => { const q = defender(c); const [d] = discardTop(q, 1); if (d === undefined) return; say(`${nameOf(d)} is discarded from ${seatName(q)}'s deck`); if (data(d).t === 'event') { const r = P(q).res.filter(u => !card(u).x); if (r.length) exhaust(r[0]); } },
};
A.SOR_189 = { played: c => { const v = choose(c.p, 'Leia Organa', [['res', 'Ready a resource'], ['ex', 'Exhaust a unit']]); if (v === 'sres') { const r = P(c.p).res.find(u => card(u).x); if (r !== undefined) ready(r); } else { const t = pick(c, 'Exhaust a unit', all(), { hint: 'foe' }); if (t !== null) exhaust(t); } } };
A.SOR_190 = { played: c => { if (!playedThisPhase(c).length) return; for (const q of opps(c)) { draw(q, 1); const h = P(q).hand; if (h.length) discardFromHand(q, h[Math.floor(rnd() * h.length)]); } } };
A.SOR_191 = { played: c => { const n = playedThisPhase(c).length; if (n) giveExp(c.me, n); } };
A.SOR_192 = { completes: c => {
  const top = topCards(c.p, 1)[0]; if (top === undefined) return; peek(c.p, [top]);
  const opts = [['leave', 'Leave it on top'], ['disc', 'Discard it']];
  if (data(top).t !== 'upgrade' && canPlay(c.p, top)) opts.unshift(['play', 'Play it']);
  const v = choose(c.p, `Top of your deck: ${nameOf(top)}`, opts);
  if (v === 'splay') playCard(c.p, top); else if (v === 'sdisc') { discardTop(c.p, 1); say(`${seatName(c.p)} discards ${nameOf(top)}`); }
} };
A.SOR_193 = { entersReady: true, when: [{ ev: 'regroupReady', if: c => c.ev.p === c.p, run: c => {
  const can = canPay(c.p, 1);
  const v = can ? choose(c.p, 'Millennium Falcon: pay 1 or return her to your hand', [['pay', 'Pay 1'], ['back', 'Return her to your hand']]) : 'sback';
  if (v === 'spay') pay(c.p, 1); else bounce(c.me);
} }] };
A.SOR_196 = { defend: c => { ready(c.me); say('Chewbacca readies'); } };
A.SOR_197 = { played: c => { for (const r of pickMany(c.p, 'Return a friendly resource to its owner\'s hand', P(c.p).res, 2, { hint: 'res' })) { moveTo(r, 'hand'); say(`${seatName(c.p)} returns a resource to hand`); } } };
A.SOR_198 = { stat: (s, u) => { const a = atkNow(); return u === s && a && a.u === s ? { kw: { first: true } } : null; } };
A.SOR_201 = { played: c => { const q = pickOpp(c, 'Bodhi Rook: look at which opponent\'s hand?'); peek(c.p, P(q).hand); const t = pickUnit(c.p, `${seatName(q)}'s hand: discard a non-unit card`, P(q).hand.filter(u => data(u).t !== 'unit'), { hint: 'foe' }); if (t !== null) discardFromHand(q, t); } };
A.SOR_202 = { played: c => { const t = pick(c, 'You may return a non-leader unit to its owner\'s hand', all().filter(nonLeader), { may: true, hint: 'foe' }); if (t !== null) bounce(t); } };
A.SOR_204 = { defeated: c => { if (!yn(c.p, 'Discard the top card of your deck?')) return; const [d] = discardTop(c.p, 1); if (d === undefined) return; say(`${seatName(c.p)} discards ${nameOf(d)}`); if (data(d).t !== 'unit') { const t = pick(c, 'Deal 2 damage to a ground unit', all().filter(ground), { hint: 'foe' }); if (t !== null) damage(t, 2); } } };
A.SOR_206 = { attack: c => { if (canPay(c.p, 2) && yn(c.p, 'Pay 2 to draw a card?')) { pay(c.p, 2); draw(c.p, 1); } } };
A.SOR_208 = { attack: c => { if (!mine(c).some(isLeader)) return; const t = pick(c, 'You may exhaust a non-leader unit', all().filter(nonLeader), { may: true, hint: 'foe' }); if (t !== null) exhaust(t); } };
A.SOR_209 = { played: c => { const t = pick(c, 'Return a friendly non-leader unit to its owner\'s hand', mine(c).filter(nonLeader), { hint: 'sac' }); if (t !== null) bounce(t); } };
A.SOR_211 = { stat: (s, u) => (u === s && units(ctrlOf(s)).some(x => x !== s && hasAspect(x, 'Cunning')) ? { kw: { sentinel: true } } : null) };
A.SOR_212 = { stat: (s, u) => { if (u === s) return { kw: { groundTargets: true } }; const a = atkNow(); return a && a.u === s && a.t === u && arenaOf(u) === 'ground' ? { p: -2 } : null; } };

// Villainy / Heroism / neutral
A.SOR_226 = { defeated: c => { const t = pick(c, 'You may ready a Villainy unit', all().filter(u => hasAspect(u, 'Villainy')), { may: true, hint: 'ally' }); if (t !== null) ready(t); } };
const attackBonus = (trait, n) => c => { if (mine(c).some(u => !card(u).x && attackTargets(u).length) && yn(c.p, `Attack with a unit (a ${trait.toUpperCase()} unit gets +${n}/+0)?`)) attackWith(c.p, { bonusFn: u => (hasTrait(u, trait) ? n : 0) }); };
A.SOR_227 = { played: attackBonus('Imperial', 2) };
A.SOR_228 = { played: c => { const q = pickOpp(c, 'Viper Probe Droid: look at which opponent\'s hand?'); peek(c.p, P(q).hand); say(`${seatName(c.p)} looks at ${seatName(q)}'s hand`); } };
A.SOR_230 = { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) && hasTrait(u, 'Imperial') ? { p: 1, h: 1 } : null) };
A.SOR_231 = { played: c => { const t = pick(c, 'Give 2 Experience tokens to another friendly IMPERIAL unit', mine(c).filter(u => u !== c.me && hasTrait(u, 'Imperial')), { hint: 'ally' }); if (t !== null) giveExp(t, 2); } };
const r2 = c => { const top = topCards(c.p, 1)[0]; if (top === undefined) return; peek(c.p, [top]); if (yn(c.p, `Top of your deck: ${nameOf(top)}. Put it on the bottom?`)) putOnBottom(top); };
A.SOR_236 = { played: r2, attack: r2 };
const c3po = c => { const k = num(c.p, 'C-3PO: choose a number', 0, 10); const top = topCards(c.p, 1)[0]; if (top === undefined) return; peek(c.p, [top]); if (costOfCard(top) === k && data(top).t !== 'leader' && yn(c.p, `It is ${nameOf(top)} (cost ${k}). Reveal and draw it?`)) { say(`${seatName(c.p)} reveals and draws ${nameOf(top)}`); draw(c.p, 1); } };
A.SOR_238 = { played: c3po, attack: c3po };
A.SOR_240 = { played: attackBonus('Rebel', 2) };
A.SOR_241 = { played: c => { const t = pick(c, 'Give 2 Experience tokens to another friendly REBEL unit', mine(c).filter(u => u !== c.me && hasTrait(u, 'Rebel')), { hint: 'ally' }); if (t !== null) giveExp(t, 2); } };
A.SOR_242 = { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) && hasTrait(u, 'Rebel') ? { p: 1, h: 1 } : null) };
A.SOR_244 = { attack: c => { const t = pick(c, 'Exhaust an enemy VEHICLE ground unit', foes(c).filter(u => ground(u) && hasTrait(u, 'Vehicle')), { hint: 'foe' }); if (t !== null) exhaust(t); } };
A.SOR_248 = { costSelf: (u, p) => (units(p).some(t => hasTrait(t, 'Trooper')) ? -1 : 0) };
A.SOR_249 = { stat: (s, u) => (u === s && units(ctrlOf(s)).some(x => x !== s && hasTrait(x, 'Vehicle')) ? { kw: { ambush: true } } : null) };

// ---------------------------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------------------------
const E = (id, fn) => { A[id] = { ...(A[id] || {}), event: fn }; };
E('SOR_041', c => { const q = pickOpp(c, 'Power of the Dark Side: which opponent chooses a unit they control to defeat?'); const t = pickUnit(q, 'Choose a unit you control: it is defeated', units(q), { hint: 'sac' }); if (t !== null) defeat(t); });
E('SOR_042', c => { const t = pickUnit(c.p, 'Search your deck for a card and draw it', P(c.p).deck.slice().reverse(), { hint: 'best' }); if (t !== null) { moveTo(t, 'hand'); say(`${seatName(c.p)} draws a card from their deck`); } shuffleDeck(c.p); });
E('SOR_043', () => defeatAll(all()));
E('SOR_055', c => {
  const t = pick(c, 'Give 2 Experience tokens to a friendly unit', mine(c), { hint: 'ally' }); if (t === null) return;
  giveExp(t, 2); if (hasForce(c.p)) giveShield(t);
  if (canAttackU(t) && yn(c.p, `Attack with ${nameOf(t)}?`)) attackWith(c.p, { filter: u => u === t });
});
const canAttackU = u => canAttack(u);
E('SOR_058', c => chooseTwo(c, [
  ['Discard 6 cards from an opponent\'s deck', () => { const q = pickOpp(c, 'Discard 6 cards from which opponent\'s deck?'); const d = discardTop(q, 6); say(`${d.length} cards are discarded from ${seatName(q)}'s deck`); }],
  ['Heal 5 damage from a base', () => { const t = pickUnitOrBase(c.p, 'Heal 5 damage from a base', [], { hint: 'heal' }); if (t !== null) healBase(Number(t.slice(1)), 5); }],
  ['Defeat a unit with 3 or less remaining HP', () => { const t = pick(c, 'Defeat a unit with 3 or less remaining HP', all().filter(u => remaining(u) <= 3), { hint: 'foe' }); if (t !== null) defeat(t); }],
  ['Give a Shield token to a unit', () => { const t = pick(c, 'Give a Shield token to a unit', all(), { hint: 'ally' }); if (t !== null) giveShield(t); }],
]));
E('SOR_073', c => { const t = pick(c, 'Give a Shield token to a unit', all(), { hint: 'ally' }); if (t !== null) giveShield(t); });
E('SOR_074', c => { const t = pickUnitOrBase(c.p, 'Heal 3 damage from a unit or base', all(), { hint: 'heal' }); if (t === null) return; if (typeof t === 'string') healBase(Number(t.slice(1)), 3); else heal(t, 3); });
E('SOR_075', c => {
  const t = pick(c, 'Heal up to 3 damage from a unit', all(), { hint: 'heal' }); if (t === null) return;
  const k = card(t).d ? num(c.p, 'Heal how much?', 0, Math.min(3, card(t).d)) : 0;
  const h = heal(t, k);
  if (h && hasForce(c.p)) { const o = pick(c, `You may deal ${h} damage to another unit`, all().filter(u => u !== t), { may: true, hint: 'foe' }); if (o !== null) damage(o, h); }
});
E('SOR_076', c => { const t = pick(c, 'Give a unit -2/-2 for this phase', all(), { hint: 'foe' }); if (t !== null) stFx(t, -2, -2); healBase(c.p, 2); });
E('SOR_077', c => { const t = pick(c, 'Defeat a unit with 5 or less remaining HP', all().filter(u => remaining(u) <= 5), { hint: 'foe' }); if (t !== null) defeat(t); });
E('SOR_078', c => { const t = pick(c, 'Defeat a non-leader unit', all().filter(nonLeader), { hint: 'foe' }); if (t !== null) defeat(t); });
E('SOR_091', c => { for (const x of ph().defeated) if (x.own === c.p && card(x.u).z === 'disc' && data(x.u).t === 'unit') { moveTo(x.u, 'hand'); say(`${nameOf(x.u)} returns to ${seatName(c.p)}'s hand`); } });
E('SOR_092', c => { const t = pick(c, 'Give a friendly unit +2/+2 for this phase', mine(c), { hint: 'ally' }); if (t === null) return; stFx(t, 2, 2); divide(c.p, power(t), () => all().filter(u => u !== t), `${nameOf(t)} deals its power in damage divided among other units`); });
E('SOR_103', c => { let first = null; attackWith(c.p, { filter: u => hasTrait(u, 'Rebel'), p: 1, prompt: 'Attack with a REBEL unit (+1/+0)', onPick: u => { first = u; } }); const done = G().lastAttacker; attackWith(c.p, { filter: u => hasTrait(u, 'Rebel') && u !== done, p: 1, prompt: 'Attack with another REBEL unit (+1/+0)' }); });
E('SOR_104', c => {
  let left = 7, n = 0; const top = topCards(c.p, 10); peek(c.p, top); let pool = top.slice();
  while (n < 3) {
    const u = pick(c, `Play a unit for free (combined cost ${7 - left} of 7, ${n} of up to 3)`, pool.filter(x => data(x).t === 'unit' && costOfCard(x) <= left), { may: true, hint: 'best' });
    if (u === null) break;
    left -= costOfCard(u); n++; pool = pool.filter(x => x !== u); playCard(c.p, u, { free: true });
  }
  bottomRandom(pool);
});
E('SOR_106', c => {
  const used = [];
  for (const [p, h] of [[3, 3], [2, 2], [1, 1]]) { const t = pick(c, `Give a friendly unit +${p}/+${h} for this phase`, mine(c).filter(u => !used.includes(u)), { hint: 'ally' }); if (t === null) break; used.push(t); stFx(t, p, h); }
});
E('SOR_107', c => chooseTwo(c, [
  ['Give 2 Experience tokens to a unit', () => { const t = pick(c, 'Give 2 Experience tokens to a unit', all(), { hint: 'ally' }); if (t !== null) giveExp(t, 2); }],
  ['A friendly unit deals damage equal to its power to a non-unique enemy unit', () => { const f = pick(c, 'Choose a friendly unit', mine(c), { hint: 'ally' }); if (f === null) return; const t = pick(c, `${nameOf(f)} deals ${power(f)} damage to a non-unique enemy unit`, foes(c).filter(u => !isUnique(u)), { hint: 'foe' }); if (t !== null) damage(t, power(f)); }],
  ['Put this event into play as a resource', () => { if (card(c.me).z === 'disc') { addResource(c.p, c.me); say('Command goes into play as a resource'); } }],
  ['Return a unit from your discard pile to your hand', () => { const t = pick(c, 'Return a unit from your discard pile to your hand', P(c.p).disc.filter(u => data(u).t === 'unit'), { hint: 'best' }); if (t !== null) moveTo(t, 'hand'); }],
]));
E('SOR_123', c => searchTop(c.p, 5, u => data(u).t === 'unit', 1));
E('SOR_124', c => { const t = pick(c, 'Give a unit +2/+2 for this phase', all(), { hint: 'ally' }); if (t !== null) stFx(t, 2, 2); });
E('SOR_125', c => searchTop(c.p, 8, u => data(u).t === 'unit' && hasTrait(u, 'Vehicle'), 2));
E('SOR_126', c => { addResource(c.p, c.me); say('Resupply goes into play as a resource'); });
E('SOR_127', c => { const f = pick(c, 'Choose a friendly unit', mine(c), { hint: 'ally' }); if (f === null) return; const t = pick(c, `${nameOf(f)} deals ${power(f)} damage to an enemy unit`, foes(c), { hint: 'foe' }); if (t !== null) damage(t, power(f)); });
E('SOR_138', c => {
  const t = pick(c, 'Choose a unit: it loses all abilities for this phase', all(), { hint: 'foe' }); if (t === null) return;
  addFx({ k: 'noAbil', u: t, until: 'phase' }); say(`${nameOf(t)} loses all abilities for this phase`);
  if (!hasForce(c.p)) return;
  const k = num(c.p, 'Pay how many resources (2 damage each)?', 0, funds(c.p));
  if (k) { pay(c.p, k); damage(t, 2 * k); }
});
A.SOR_139 = { costSelf: (u, p) => (hasForce(p) ? -1 : 0), event: c => { const t = pick(c, 'Deal 5 damage to a non-VEHICLE unit', all().filter(u => !hasTrait(u, 'Vehicle')), { hint: 'foe' }); if (t === null) return; const q = ctrlOf(t); damage(t, 5); draw(q, 1); } };
E('SOR_150', c => { draw(c.p, 1); attackWith(c.p, { p: 2, defeatSelf: true, prompt: 'Attack with a unit (+2/+0; it is defeated when it deals combat damage)' }); });
E('SOR_151', c => { const f = pick(c, 'Choose a friendly unit', mine(c), { hint: 'ally' }); if (f === null) return; const n = card(f).d + 1; const t = pick(c, `${nameOf(f)} deals ${n} damage to an enemy unit`, foes(c), { hint: 'foe' }); if (t !== null) damage(t, n); });
E('SOR_152', c => {
  const top = topCards(c.p, 4); say(`${seatName(c.p)} reveals ${top.map(nameOf).join(', ')}`);
  // "for each Heroism card revealed, deal 1 damage to an enemy base": one enemy base, chosen once (GUESSES)
  const n = top.filter(u => hasAspect(u, 'Heroism')).length; if (n) damageBase(pickOpp(c, `For a Cause I Believe In: deal ${n} damage to which enemy base?`, { hint: 'foe' }), n, { by: c.p });
  const keep = [];
  for (const u of top) { if (yn(c.p, `Discard ${nameOf(u)}?`, { yes: 'Discard', no: 'Keep' })) { moveTo(u, 'disc'); } else keep.push(u); }
  let left = keep.slice();
  const order = [];
  while (left.length > 1) { const u = pickUnit(c.p, 'Which goes deepest (it will be under the rest)?', left); order.push(u); left = left.filter(x => x !== u); }
  for (const u of [...order, ...left]) moveTo(u, 'deck');
});
E('SOR_154', c => { for (const u of mine(c)) kwFx(u, { raid: 2 }); say('Each friendly unit gains Raid 2 this phase'); });
E('SOR_155', c => chooseTwo(c, [
  ['Draw a card', () => draw(c.p, 1)],
  ['Defeat up to 2 upgrades', () => { for (let k = 0; k < 2; k++) { const it = pickUpgrade(c.p, 'Defeat an upgrade', all(), { may: true, hint: 'foe' }); if (!it) break; defeatUpgrade(it); } }],
  ['Ready a unit with 3 or less power', () => { const t = pick(c, 'Ready a unit with 3 or less power', all().filter(u => power(u) <= 3), { hint: 'ally' }); if (t !== null) ready(t); }],
  ['Deal 4 damage to a unit', () => { const t = pick(c, 'Deal 4 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 4); }],
]));
E('SOR_167', c => {
  const q = pickPlayer(c.p, 'Choose a player: they discard a card from their hand', { hint: 'opp' }); if (q === null) return;
  const d = pickUnit(q, 'Discard a card from your hand', P(q).hand, { hint: 'worst' }); if (d === null) return;
  discardFromHand(q, d);
  if (hasForce(c.p)) { const t = pick(c, `You may deal ${costOfCard(d)} damage to a unit`, all(), { may: true, hint: 'foe' }); if (t !== null) damage(t, costOfCard(d)); }
});
E('SOR_168', c => { attackWith(c.p, { kw: { saboteur: true }, sab: true, bonusFn: u => (hasTrait(u, 'Trooper') ? 2 : 0), prompt: 'Attack with a unit (it gains Saboteur; a TROOPER gets +2/+0)' }); });
E('SOR_169', c => { const t = pick(c, 'Ready a unit with 3 or less power', all().filter(u => power(u) <= 3), { hint: 'ally' }); if (t !== null) ready(t); });
E('SOR_170', c => { const h = pick(c, 'Defeat any number of upgrades on a unit', all().filter(u => upgradesOn(u).length), { hint: 'foe' }); if (h === null) return; for (;;) { const it = pickUpgrade(c.p, 'Defeat an upgrade', [h], { may: true, hint: 'foe' }); if (!it) break; defeatUpgrade(it); if (!isUnit(h)) break; } });
E('SOR_171', c => { const q = pickPlayer(c.p, 'Choose a player: they draw 2 cards', { hint: 'me' }); if (q !== null) draw(q, 2); });
E('SOR_172', c => { const t = pick(c, 'Deal 4 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 4); });
E('SOR_173', c => { const a = choose(c.p, 'Bombing Run: choose an arena', [['ground', 'Ground'], ['space', 'Space']]).slice(1); for (const u of all().filter(x => arenaOf(x) === a)) damage(u, 3, { defer: true }); sweep(); });
// Smoke and Cinders: each player chooses, then both discard together (Forceteki DiscardCardsFromHandSystem), so the second
// to choose has not seen the first one's discards
E('SOR_174', () => {
  const order = G().p.length === 2 ? [G().act, other(G().act)] : [G().act, ...opponents(G().act)];
  const keeps = order.map(q => (P(q).hand.length <= 2 ? P(q).hand.slice() : pickMany(q, 'Keep a card', P(q).hand, 2, { min: 2, hint: 'best' })));
  order.forEach((q, i) => { for (const u of P(q).hand.filter(x => !keeps[i].includes(x))) discardFromHand(q, u); });
});
E('SOR_175', c => { draw(c.p, 1 + 1); for (const q of opps(c)) if (ph().baseDmg[q] > 0) for (let k = 0; k < 2 && P(q).hand.length; k++) { const t = pickUnit(q, 'Discard a card from your hand', P(q).hand, { hint: 'worst' }); discardFromHand(q, t); } });
E('SOR_186', c => { const t = pick(c, 'Exhaust a unit: it cannot ready this round', all(), { hint: 'foe' }); if (t === null) return; exhaust(t); addFx({ k: 'noReady', u: t, until: 'round' }); });
E('SOR_187', c => {
  const ch = pickMany(c.p, 'Choose a non-leader unit', all().filter(nonLeader), 2, { hint: 'foe' }); if (!ch.length) return;
  const back = ch.length === 1 ? ch[0] : pickUnit(pickOpp(c, 'I Had No Choice: which opponent chooses?'), 'Choose the unit that returns to its owner\'s hand (the other goes to the bottom of its owner\'s deck)', ch, { hint: 'own' });
  bounce(back);
  for (const u of ch.filter(x => x !== back)) if (isUnit(u)) { if (isLeader(u)) defeat(u); else { const lki = card(u); moveTo(u, 'deckBottom'); say(`${nameOf(u)} goes to the bottom of its owner's deck`); } }
});
A.SOR_199 = { altCost: u => hasAspect(u, 'Cunning'), event: c => { const t = pick(c, 'Exhaust a unit and return each upgrade on it to its owner\'s hand', all(), { hint: 'foe' }); if (t === null) return; exhaust(t); for (const up of card(t).ups.slice()) detach(up, 'hand'); card(t).ex = 0; card(t).sh = 0; sweep(); } };
E('SOR_200', c => { const q = pickOpp(c, 'Spark of Rebellion: look at which opponent\'s hand?'); peek(c.p, P(q).hand); const t = pickUnit(c.p, `${seatName(q)}'s hand: discard a card`, P(q).hand, { hint: 'foe' }); if (t !== null) discardFromHand(q, t); });
E('SOR_203', c => chooseTwo(c, [
  ['Return a non-leader unit with 4 or less power to its owner\'s hand', () => { const t = pick(c, 'Return a non-leader unit with 4 or less power', all().filter(u => nonLeader(u) && power(u) <= 4), { hint: 'foe' }); if (t !== null) bounce(t); }],
  ['Give a unit +4/+0 for this phase', () => { const t = pick(c, 'Give a unit +4/+0 for this phase', all(), { hint: 'ally' }); if (t !== null) stFx(t, 4, 0); }],
  ['Exhaust up to 2 units', () => { for (const u of pickMany(c.p, 'Exhaust a unit', all(), 2, { hint: 'foe' })) exhaust(u); }],
  ['An opponent discards a random card from their hand', () => { const q = pickOpp(c, 'Which opponent discards a random card?'); const h = P(q).hand; if (h.length) discardFromHand(q, h[Math.floor(rnd() * h.length)]); }],
]));
E('SOR_216', c => { const t = pick(c, 'Give an enemy unit -4/-0 for this phase', foes(c), { hint: 'foe' }); if (t !== null) stFx(t, -4, 0); });
E('SOR_217', c => { attackWith(c.p, { p: 1, first: true, prompt: 'Attack with a unit (+1/+0; it deals its combat damage first)' }); });
E('SOR_218', c => { const t = pick(c, 'Exhaust an enemy unit', foes(c), { hint: 'foe' }); if (t !== null) exhaust(t); const s = pick(c, 'Give a Shield token to a friendly unit that costs 3 or less', mine(c).filter(u => costOfCard(u) <= 3), { hint: 'ally' }); if (s !== null) giveShield(s); });
E('SOR_219', c => { const u = playFromHand(c.p, { filter: x => data(x).t === 'unit', reduce: 3, ready: true, prompt: 'Play a unit (it costs 3 less and enters play ready)' }); if (u !== null && isUnit(u)) addFx({ k: 'defeatAtRegroup', u }); });
E('SOR_220', c => { attackWith(c.p, { p: 3, prompt: 'Attack with a unit (+3/+0)' }); });
E('SOR_221', c => { const a = choose(c.p, 'Outmaneuver: choose an arena', [['ground', 'Ground'], ['space', 'Space']]).slice(1); for (const u of all().filter(x => arenaOf(x) === a)) exhaust(u); say(`Each unit in the ${a} arena is exhausted`); });
E('SOR_222', c => { const t = pick(c, 'Return a non-leader unit to its owner\'s hand', all().filter(nonLeader), { hint: 'foe' }); if (t !== null) bounce(t); });
E('SOR_223', c => {
  const t = pick(c, 'Choose a unit', all(), { hint: 'foe' }); if (t === null) return;
  const shown = []; let total = 0;
  const deck = P(c.p).deck;
  while (shown.length < 7 && deck.length > shown.length) {
    const u = deck[deck.length - 1 - shown.length]; shown.push(u); total += costOfCard(u);
    say(`${seatName(c.p)} reveals ${nameOf(u)} (total ${total})`);
    if (shown.length < 7 && deck.length > shown.length && !yn(c.p, `Revealed cost ${total}. Reveal another card?`, { yes: 'Reveal another', no: 'Stop' })) break;
  }
  if (total <= 7) damage(t, total);
  bottomRandom(shown);
});
E('SOR_224', c => { const t = pick(c, 'Take control of a non-leader unit', foes(c).filter(nonLeader), { hint: 'foe' }); if (t === null) return; const was = ctrlOf(t); takeControl(t, c.p); addFx({ k: 'controlBack', u: t, p: was }); });
E('SOR_233', c => {
  const t = pick(c, 'Deal 7 damage to an enemy unit unless its controller says "no"', foes(c), { hint: 'foe' }); if (t === null) return;
  const q = ctrlOf(t);
  if (yn(q, `I Am Your Father: say "no" (${seatName(c.p)} draws 3 cards) or let ${nameOf(t)} take 7 damage?`, { yes: '"No" — they draw 3', no: 'Take 7 damage' })) { say(`${seatName(q)} says "no"`); draw(c.p, 3); } else damage(t, 7);
});
E('SOR_234', c => {
  const f = pick(c, 'A friendly IMPERIAL unit deals damage equal to its power to a unit', mine(c).filter(u => hasTrait(u, 'Imperial')), { hint: 'ally' }); if (f === null) return;
  const t = pick(c, `${nameOf(f)} deals ${power(f)} damage to`, all(), { hint: 'foe' }); if (t === null) return;
  damage(t, power(f));
  const g2 = pick(c, 'Another friendly IMPERIAL unit deals damage equal to its power to the same unit', mine(c).filter(u => u !== f && hasTrait(u, 'Imperial')), { hint: 'ally' });
  if (g2 !== null && isUnit(t)) damage(t, power(g2));
});
E('SOR_235', c => { const u = playFromHand(c.p, { filter: x => data(x).t === 'unit' && !hasAspect(x, 'Heroism'), free: true, prompt: 'Play a non-Heroism unit for free' }); if (u !== null) damageBase(c.p, costOfCard(u)); });
E('SOR_245', c => { for (const u of pickMany(c.p, 'Give an Experience token to a REBEL unit that attacked this phase', [...new Set(ph().attacked)].filter(u => isUnit(u) && hasTrait(u, 'Rebel')), 3, { hint: 'ally' })) giveExp(u); });
E('SOR_246', c => {
  const top = topCards(c.p, 1)[0]; if (top === undefined) return; peek(c.p, [top]);
  const free = baseLeft(c.p) <= 5;
  const o = free ? { free: true } : { reduce: 5 };
  if (data(top).t === 'upgrade' || !canPlay(c.p, top, o)) { say(`${seatName(c.p)} looks at the top card of their deck`); return; }
  if (yn(c.p, `Top of your deck: ${nameOf(top)}. Play it${free ? ' for free' : ' (it costs 5 less)'}?`)) playCard(c.p, top, o);
});
E('SOR_251', c => { const it = pickUpgrade(c.p, 'Defeat an upgrade', all(), { hint: 'foe' }); if (it) defeatUpgrade(it); });
E('SOR_252', c => { const ch = pickMany(c.p, 'Choose a card in a discard pile', players().flatMap(q => P(q).disc).filter(u => u !== c.me), 4, { hint: 'foe' }); bottomRandom(ch.map(u => { moveTo(u, 'deck'); return u; })); });

// ---------------------------------------------------------------------------------------------
// Upgrades (power and HP bonuses come from the card data)
// ---------------------------------------------------------------------------------------------
const host = s => card(s).on;
A.SOR_053 = { played: c => { const h = c.ev.host; if (nameOf(h) === 'Luke Skywalker') { heal(h, card(h).d); giveShield(h); } } };
A.SOR_054 = { grant: { attack: c => { if (hasTrait(c.me, 'Force') && c.ev.t !== 'base' && isUnit(c.ev.t)) stFx(c.ev.t, -2, -2); } } };
A.SOR_057 = { stat: (s, u) => (host(s) === u ? { kw: { sentinel: true } } : null) };
A.SOR_070 = { stat: (s, u) => (host(s) === u ? { kw: { restore: 2 } } : null) };
A.SOR_071 = { stat: (s, u) => { const a = atkNow(); return a && a.t === host(s) && a.u === u ? { p: -1 } : null; } };
A.SOR_072 = { stat: (s, u) => (host(s) === u ? { kw: { noBase: true } } : null) };
A.SOR_121 = { grant: { attack: c => { if (c.ev.t === 'base' || !isUnit(c.ev.t)) return; const a = arenaOf(c.ev.t); const t = pick(c, 'You may deal 2 damage to a unit in the defender\'s arena', all().filter(u => arenaOf(u) === a), { may: true, hint: 'foe' }); if (t !== null) damage(t, 2); } } };
A.SOR_122 = {
  onAttach: c => { const h = c.ev.host; if (!isLeader(h) && costOfCard(h) <= 3 && ctrlOf(h) !== c.p) takeControl(h, c.p); },
  onDetach: c => { const h = c.ev.host; if (isUnit(h) && ctrlOf(h) !== ownerOf(h)) takeControl(h, ownerOf(h)); },
};
A.SOR_136 = { played: c => { if (nameOf(c.ev.host) !== 'Darth Vader') return; const t = pick(c, 'You may deal 4 damage to a ground unit', all().filter(ground), { may: true, hint: 'foe' }); if (t !== null) damage(t, 4); } };
A.SOR_137 = { grant: { attack: c => { if (!hasTrait(c.me, 'Force')) return; const q = defender(c); for (const u of units(q).filter(ground)) damage(u, 1, { defer: true }); sweep(); } } };
A.SOR_166 = { stat: (s, u) => (host(s) === u ? { kw: { saboteur: true } } : null) };
A.SOR_214 = { grant: { attack: c => { const r = P(c.p).res.find(u => card(u).x); if (r !== undefined) { ready(r); say(`${seatName(c.p)} readies a resource`); } } } };
A.SOR_215 = { played: c => { const h = c.ev.host; if (ctrlOf(h) === c.p && canAttackU(h) && yn(c.p, `Attack with ${nameOf(h)}?`)) attackWith(c.p, { filter: u => u === h }); } };

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
const krennic = (s, u) => (ctrlOf(u) === ctrlOf(s) && isDamaged(u) ? { p: 1 } : null);
A.SOR_001 = { lead: { stat: krennic }, unit: { stat: krennic } };
A.SOR_002 = {
  lead: { action: [{ label: 'If an enemy unit was defeated this phase, heal 1 damage from your base', cost: { exh: 1 }, run: c => { if (ph().defeated.some(x => x.ctrl !== c.p)) healBase(c.p, 1); } }] },
  unit: { when: [{ ev: 'unitDefeated', if: c => c.ev.ctrl !== c.p, run: c => healBase(c.p, 1) }] },
};
A.SOR_003 = { lead: { action: [{ label: 'Play a unit that costs 3 or less; it gains Sentinel for this phase', cost: { exh: 1 }, run: c => { const u = playFromHand(c.p, { filter: x => data(x).t === 'unit' && costOfCard(x) <= 3, prompt: 'Play a unit that costs 3 or less' }); if (u !== null) kwFx(u, { sentinel: true }); } }] }, unit: {} };
A.SOR_004 = { lead: { action: [{ label: 'Give a unit +0/+2 for this phase', cost: { exh: 1 }, run: c => { const t = pick(c, 'Give a unit +0/+2 for this phase', all(), { hint: 'ally' }); if (t !== null) stFx(t, 0, 2); } }] }, unit: { noHpDefeat: true } };
A.SOR_005 = {
  lead: { action: [{ label: 'Give a Shield token to a Heroism unit you played this phase', cost: { res: 1, exh: 1 }, run: c => { const t = pick(c, 'Give a Shield token to a Heroism unit you played this phase', ph().played[c.p].filter(u => isUnit(u) && hasAspect(u, 'Heroism')), { hint: 'ally' }); if (t !== null) giveShield(t); } }] },
  unit: { attack: c => { const t = pick(c, 'You may give another unit a Shield token', all().filter(u => u !== c.me), { may: true, hint: 'ally' }); if (t !== null) giveShield(t); } },
};
A.SOR_006 = {
  lead: { action: [{ label: 'Deal 1 damage to a unit and draw a card', cost: { res: 1, exh: 1, defeatFriendly: 1 }, run: c => { const t = pick(c, 'Deal 1 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 1); draw(c.p, 1); } }] },
  unit: {
    deployed: c => { const t = pick(c, 'Take control of a damaged non-leader unit', all().filter(u => nonLeader(u) && isDamaged(u) && ctrlOf(u) !== c.p), { hint: 'foe' }); if (t !== null) takeControl(t, c.p); },
    attack: c => { const f = pick(c, 'You may defeat another friendly unit (then deal 1 damage to a unit and draw)', mine(c).filter(u => u !== c.me), { may: true, hint: 'sac' }); if (f === null) return; defeat(f); const t = pick(c, 'Deal 1 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 1); draw(c.p, 1); },
  },
};
A.SOR_007 = {
  lead: { action: [{ label: 'Give an Experience token to an IMPERIAL unit', cost: { res: 1, exh: 1 }, run: c => { const t = pick(c, 'Give an Experience token to an IMPERIAL unit', all().filter(u => hasTrait(u, 'Imperial')), { hint: 'ally' }); if (t !== null) giveExp(t); } }] },
  unit: { attack: c => { const t = pick(c, 'You may give an Experience token to another IMPERIAL unit', all().filter(u => u !== c.me && hasTrait(u, 'Imperial')), { may: true, hint: 'ally' }); if (t !== null) giveExp(t); } },
};
const hera = (s, p, u) => ctrlOf(s) === p && hasTrait(u, 'Spectre');
A.SOR_008 = { lead: { noPenalty: hera }, unit: { noPenalty: hera, attack: c => { const t = pick(c, 'You may give an Experience token to another unique unit', all().filter(u => u !== c.me && isUnique(u)), { may: true, hint: 'ally' }); if (t !== null) giveExp(t); } } };
A.SOR_009 = {
  lead: { action: [{ label: 'Attack with a REBEL unit, then you may attack with another', cost: { exh: 1 }, run: c => {
    const did = attackWith(c.p, { filter: u => hasTrait(u, 'Rebel'), prompt: 'Attack with a REBEL unit' });
    const first = G().lastAttacker;
    if (did && units(c.p).some(u => u !== first && hasTrait(u, 'Rebel') && canAttackU(u)) && yn(c.p, 'Attack with another REBEL unit?')) attackWith(c.p, { filter: u => u !== first && hasTrait(u, 'Rebel'), prompt: 'Attack with another REBEL unit' });
  } }] },
  unit: { completes: c => { if (units(c.p).some(u => u !== c.me && hasTrait(u, 'Rebel') && canAttackU(u)) && yn(c.p, 'Attack with another REBEL unit?')) attackWith(c.p, { filter: u => u !== c.me && hasTrait(u, 'Rebel'), prompt: 'Attack with another REBEL unit' }); } },
};
A.SOR_010 = {
  lead: { action: [{ label: 'If you played a Villainy card this phase, deal 1 damage to a unit and 1 damage to a base', cost: { res: 1, exh: 1 }, run: c => {
    if (!ph().played[c.p].some(u => hasAspect(u, 'Villainy'))) return;
    const t = pick(c, 'Deal 1 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 1);
    const b = pickUnitOrBase(c.p, 'Deal 1 damage to a base', [], { hint: 'foe' }); if (b !== null) hitAny(b, 1, c.p);
  } }] },
  unit: { attack: c => { const t = pick(c, 'You may deal 2 damage to a unit', all(), { may: true, hint: 'foe' }); if (t !== null) damage(t, 2); } },
};
A.SOR_011 = {
  lead: { action: [{ label: 'Deal 2 damage to a friendly unit with 3 or less power and ready it', cost: { exh: 1 }, run: c => { const t = pick(c, 'Deal 2 damage to a friendly unit with 3 or less power and ready it', mine(c).filter(u => power(u) <= 3), { hint: 'sac' }); if (t === null) return; damage(t, 2); if (isUnit(t)) ready(t); } }] },
  unit: { attack: c => { const t = pick(c, 'You may deal 1 damage to another friendly unit with 3 or less power and ready it', mine(c).filter(u => u !== c.me && power(u) <= 3), { may: true, hint: 'sac' }); if (t === null) return; damage(t, 1); if (isUnit(t)) ready(t); } },
};
A.SOR_012 = {
  lead: { action: [{ label: 'Attack with a unit (+1/+0 if you control more units)', cost: { exh: 1 }, run: c => attackWith(c.p, opps(c).length === 1 ? { p: units(c.p).length > units(opp(c)).length ? 1 : 0 } : { bonusT: (u, t) => (units(c.p).length > units(t === 'base' ? opp(c) : /^b\d$/.test(t) ? Number(t.slice(1)) : ctrlOf(t)).length ? 1 : 0) }) }] },
  unit: { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) ? { kw: { raid: 1 } } : null) },
};
A.SOR_013 = {
  lead: { action: [{ label: 'If you\'ve dealt 3 or more damage to an enemy base this phase, draw a card', cost: { res: 1, exh: 1 }, run: c => { if (opps(c).some(q => ph().baseDmg[q] >= 3)) draw(c.p, 1); } }] },
  unit: { when: [{ ev: 'baseDamaged', if: c => c.ev.by === c.p && c.ev.p !== c.p && card(c.me).kr !== G().round, run: c => { if (yn(c.p, 'Cassian Andor: draw a card?')) { card(c.me).kr = G().round; draw(c.p, 1); } } }] },
};
A.SOR_014 = {
  lead: { action: [{ label: 'Deal 1 damage to each base', cost: { exh: 1 }, run: c => { for (const q of opps(c)) damageBase(q, 1, { by: c.p }); damageBase(c.p, 1); } }] },
  unit: { attack: c => { for (const q of opps(c)) damageBase(q, 1, { by: c.p }); } },
};
const readyResOf = (c, n) => { const k = n === 1 ? 1 : num(c.p, 'Ready how many resources?', 0, Math.min(n, P(c.p).res.filter(u => card(u).x).length)); for (let i = 0; i < k; i++) { const r = P(c.p).res.find(u => card(u).x); if (r !== undefined) ready(r); } if (k) say(`${seatName(c.p)} readies ${k === 1 ? 'a resource' : `${k} resources`}`); };
A.SOR_015 = {
  lead: { when: [{ ev: 'leavesPlay', if: c => c.ev.ctrl !== c.p && !card(c.me).x && atHome(c.me), may: 'exhaust Boba Fett to ready a resource', run: c => { exhaust(c.me); readyResOf(c, 1); } }] },
  unit: { completes: c => { if (ph().left.some(x => x.ctrl !== c.p)) readyResOf(c, 2); } },
};
const thrawnLook = c => { const tops = players().map(q => topCards(q, 1)[0]).filter(u => u !== undefined); peek(c.p, tops); say(`${seatName(c.p)} looks at the top card of each deck`); };
const thrawnReveal = c => { const q = pickPlayer(c.p, 'Reveal the top card of whose deck?', { hint: 'opp' }); if (q === null) return; const top = topCards(q, 1)[0]; if (top === undefined) return; say(`${seatName(c.p)} reveals ${nameOf(top)} (cost ${costOfCard(top)})`); const t = pick(c, `Exhaust a unit that costs ${costOfCard(top)} or less`, all().filter(u => costOfCard(u) <= costOfCard(top)), { hint: 'foe' }); if (t !== null) exhaust(t); };
A.SOR_016 = {
  lead: { when: [{ ev: 'phaseStart', run: thrawnLook }], action: [{ label: 'Reveal the top card of a deck; exhaust a unit that costs the same or less', cost: { res: 1, exh: 1 }, run: thrawnReveal }] },
  unit: { when: [{ ev: 'phaseStart', run: thrawnLook }], attack: c => { if (yn(c.p, 'Reveal the top card of a deck to exhaust a unit?')) thrawnReveal(c); } },
};
A.SOR_017 = {
  lead: { action: [{ label: 'Put a card from your hand into play as a resource and ready it', cost: { exh: 1 }, can: c => P(c.p).hand.length > 0, run: c => { const t = pick(c, 'Put a card from your hand into play as a resource', P(c.p).hand, { hint: 'worst' }); if (t === null) return; addResource(c.p, t, { ready: true }); addFx({ k: 'defeatRes', p: c.p }); } }] },
  unit: { attack: c => { const top = topCards(c.p, 1)[0]; if (top === undefined) return; addResource(c.p, top, { ready: true }); say(`${seatName(c.p)} puts the top card of their deck into play as a resource`); addFx({ k: 'defeatRes', p: c.p }); } },
};
A.SOR_018 = {
  lead: { action: [{ label: 'Attack with a unit; the defender gets -1/-0', cost: { exh: 1 }, run: c => attackWith(c.p, { dp: -1 }) }] },
  unit: { stat: (s, u) => { const a = atkNow(); return a && a.t === u && ctrlOf(a.u) === ctrlOf(s) ? { p: -1 } : null; } },
};

// ---------------------------------------------------------------------------------------------
// Bases: epic actions (once a game)
// ---------------------------------------------------------------------------------------------
A.SOR_019 = { epic: c => { const t = pick(c, 'Give a Shield token to a non-leader unit', all().filter(nonLeader), { hint: 'ally' }); if (t !== null) giveShield(t); } };
A.SOR_022 = { epic: c => playFromHand(c.p, { filter: u => data(u).t === 'unit' && costOfCard(u) <= 6, fx: [{ k: 'kw', kw: { ambush: true }, until: 'phase' }], prompt: 'Play a unit that costs 6 or less (it gains Ambush)' }) };
A.SOR_025 = { epic: c => { const t = pick(c, 'Deal 3 damage to a damaged non-leader unit', all().filter(u => nonLeader(u) && isDamaged(u)), { hint: 'foe' }); if (t !== null) damage(t, 3); } };
A.SOR_028 = { epic: c => { const t = pick(c, 'Give a non-leader unit -4/-0 for this phase', all().filter(nonLeader), { hint: 'foe' }); if (t !== null) stFx(t, -4, 0); } };

/** Cards whose text has an ability not written here (none in Spark of Rebellion): the deck builder refuses them. */
export const UNIMPLEMENTED = new Set(Object.values(CARDS).filter(d => d.t !== 'token' && d.t !== 'tokenUnit' && d.text && !A[d.id] && !KW_ONLY.test(d.text.trim())).map(d => d.id));

/**
 * The helpers a later set's file (cards-<set>.js, e.g. cards-shd.js) uses: import them from './cards.js'. Add a name
 * here when a set needs another; on a merge conflict keep every name from both sides.
 */
export {
  A, E, opp, foes, mine, all, stFx, kwFx, pick, nonLeader, ground, atkNow, hasForce, controls, playedThisPhase, peek, pickUnitOrBase, hitAny,
  searchTop, bottomRandom, playFromHand, chooseTwo, divide, pickUpgrade, rearrangeTop, allCardNames, nameACard, attackBonus, canAttackU, host,
  readyResOf, opps, pickOpp, defender, searchCount,
};
