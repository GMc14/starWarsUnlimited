/**
 * rules.js — Star Wars: Unlimited on the shared board engine: setup, the action phase (play a card, attack, use an
 * action ability, take the initiative, pass), the regroup phase, combat, deploying leaders, and the rules object the
 * table drives. core.js has the machinery (card instances, power, damage, triggers, decisions); cards.js the
 * abilities of every card.
 *
 * A move is a top-level action { t: 'play' | 'attack' | 'ability' | 'init' | 'pass' | … } or an answer { t: 'ans', v }
 * to the question g.ask (see core.js: a move is run again with its answers).
 */
import {
  CARDS, REG, G, lcg, runMove, card, data, nameOf, ctrlOf, other, P, say, isLeader, isUnit, units, allUnits, hasTrait, aspectsOf, calc, power, remaining,
  kwOf, hasKw, baseLeft, baseHp, resources, readyRes, hasInitiative, ask1, pickUnit, yn, newCard, moveTo, shuffleDeck, draw,
  discardFromHand, addResource, expireFx, addFx, damage, damageBase, healBase, giveShield, giveExp, exhaust, ready, sweep, defeat, defeatAll, emit, fireSelf, selfItems, abilOf, abilLost,
  sources, rnd, choose, topCards, arenaOf, ph, End, checkOver, seatName, asActor, cantReady, bounce, detach,
  isToken, pickMany, holdTriggers, as, costOfCard, printedKw, forceWith, useForce, playedAgain,
  canPilot, upgradeDefeated, traitsOf, enteredPlay, printedPlot, num, capture, isUnique, usableCredits, defeatCredits,
  players, opponents, clockwise, isOut, zeros, leaderCards, leadersHome, putOnBottom, eliminate,
  supportAbil, advAttackEnds, defeatUpgrade, idOf, zoneOf, ownerOf, setDown, shift, hang, capturedBy, rescue, fxOn, fxFor, fxAll, hasFx, dropFx,
} from './core.js';
import * as S from '../common/cards/lcg/state.js?v=20261228c';
import { LIMITED_SETS, limited, trilogyStart, deckLeft } from './formats.js';
import { SETS } from './cards-data.js';
import { answers, isLegalAnswer } from '../common/cards/lcg/decide.js?v=20261227';
import { makeSecrets } from '../common/cards/lcg/secrets.js?v=20261226';
import { safeBot, runStep } from '../common/cards/lcg/safety.js?v=20261228';
import { refresh } from '../common/lib/known.js?v=20261208';
import { deckFor, DECK_TILES, PREMIER_KEYS, TRIO, deckName, SAMPLE_KEYS, TS_TILES, TS_SAMPLE_KEYS } from './data.js';
import './cards.js';
// later sets, in release order: one file each (cards-shd.js, cards-twi.js, …), registered after Spark of Rebellion
import './cards-shd.js';
import './cards-twi.js';
import './cards-jtl.js';
import './cards-lof.js';
import './cards-ibh.js';
import './cards-sec.js';
import './cards-ts26.js';
import './cards-law.js';
import './cards-ash.js';
import './cards-hmw.js';
import './cards-ic27.js';

import { botMove } from './bot.js';
import { guardCards, faceUpSomewhere } from './guards.js';   // after every card is registered: a card that throws is left out

guardCards();

export const MIN_START = 6;

/**
 * Per-phase facts. attacks: [{ u, t, p }] every attack (t: a uid or 'base'); discarded: [{ u, p, from: 'hand' | 'deck' }];
 * drawn: cards drawn by each player; healed: units healed; deployed: leaders deployed; force: times each player used the Force.
 */
export const newPh = st => { const z = (...a) => zeros(st, ...a), ls = () => z().map(() => []); return { defeated: [], left: [], played: ls(), attacked: [], baseDmg: z(), dealt: z(), cards: ls(), drawn: z(), healed: [], attacks: [], discarded: [], deployed: [], force: z(), acts: z(), lastAct: z().map(() => null), tokens: z(), crPaid: z() }; };

// ---------------------------------------------------------------------------------------------
// Costs and playing a card
// ---------------------------------------------------------------------------------------------
/**
 * The aspect penalty: 2 for every aspect icon on the card that the leader and base do not both... match one for one.
 * o.asp: the icons to check instead of the card's (a Smuggle cost's). The card's own ignoreAsp(u, p, o) may ignore
 * its penalty (true) or some icons ([aspect]); another card's noPenalty(s, p, u, o) ignores it all. o.ignoreOne: [aspect]:
 * "ignoring 1 of its Vigilance, Command, Aggression, or Cunning aspect penalties" (A Lawless Time's common bases).
 */
export function aspectPenalty(st, p, u, o = {}) {
  if (o.noPenalty || sourcesAny(st, s => abilOf(st, s).noPenalty && abilOf(st, s).noPenalty(st, s, p, u, o))) return 0;
  // an ability that works from p's discard pile (Anakin Skywalker, Destined for Darkness, Icons 2027): discNoPenalty(s, p, u)
  if (P(st, p).disc.some(s => { const f = (REG.abil[idOf(st, s)] || {}).discNoPenalty; return f && f(st, s, p, u); })) return 0;
  const ign = abilOf(st, u).ignoreAsp ? abilOf(st, u).ignoreAsp(st, u, p, o) : null;
  if (ign === true) return 0;
  const have = [...leaderCards(st, p).flatMap(x => aspectsOf(st, x)), ...aspectsOf(st, P(st, p).base)];   // Twin Suns: both leaders' icons (CR 12.3.2)
  // "While you are paying costs, this unit provides its aspect icons" (The Darksaber, Ashes of the Empire): upgrade provideAsp
  for (const x of units(st, p)) if (card(st, x).att.some(up => (REG.abil[idOf(st, up)] || {}).provideAsp)) have.push(...aspectsOf(st, x));
  // o.ignoreAsp: "ignoring its Villainy aspect penalties" (Osha, Homeworlds): every icon of those aspects
  const list = (o.asp || aspectsOf(st, u)).filter(a => !(o.ignoreAsp || []).includes(a));
  if (Array.isArray(ign)) for (const a of ign) { const i = list.indexOf(a); if (i >= 0) list.splice(i, 1); }
  let pen = 0, skip = o.ignoreOne ? 1 : 0;
  for (const a of list) { const i = have.indexOf(a); if (i >= 0) have.splice(i, 1); else if (skip && o.ignoreOne.includes(a)) skip--; else pen += 2; }
  return pen;
}

// ---------------------------------------------------------------------------------------------
// Smuggle (Shadows of the Galaxy): "Smuggle [cost, aspects, extra]": a resource with it may be played for that cost;
// the top card of the deck replaces it as a resource (Forceteki PlayCardAction: the smuggled card pays first).
// ---------------------------------------------------------------------------------------------
const ASPECTS = ['Vigilance', 'Command', 'Aggression', 'Cunning', 'Heroism', 'Villainy'];
const smugCache = new Map();
/** The Smuggle printed on a card: { cost, asp, dmgFriendly? } or null. */
export function printedSmuggle(id) {
  if (smugCache.has(id)) return smugCache.get(id);
  const m = /Smuggle \[([^\]]*)\]/.exec(CARDS[id].text || '');
  let r = null;
  if (m) {
    const t = m[1].replace(/[{}]/g, ' ');
    const c = /C=(\d+)/.exec(t), dmg = /deal (\d+) damage to a friendly unit/i.exec(t);
    r = { cost: c ? Number(c[1]) : 0, asp: (t.split(',')[0].match(/[A-Za-z]+/g) || []).filter(w => ASPECTS.includes(w)), ...(dmg ? { dmgFriendly: Number(dmg[1]) } : {}) };
  }
  smugCache.set(id, r);
  return r;
}
/** The ways p may smuggle resource u: its printed Smuggle and any gained one (abilOf(s).giveSmuggle(s, u, p): Tech). */
export function smuggleOpts(st, p, u) {
  if (zoneOf(st, u) !== 'res' || ctrlOf(st, u) !== p) return [];
  const out = [];
  const pr = printedSmuggle(idOf(st, u));
  if (pr) out.push(pr);
  for (const s of sources(st)) { const gs = abilOf(st, s).giveSmuggle; const r = gs && ctrlOf(st, s) === p && gs(st, s, u, p); if (r) out.push(r); }
  return out;
}
/** Pay a Smuggle: the card leaves the resources (used first to pay), the top card of the deck replaces it, then any extra cost. */
function paySmuggle(st, p, u, cost, sm) {
  const crUsed = payFromRes(st, p, u, cost);
  const top = P(st, p).deck[P(st, p).deck.length - 1];
  if (top !== undefined) { addResource(st, p, top); say(st, `${seatName(st, p)} puts the top card of their deck into play as a resource`); }
  if (sm.dmgFriendly) { const t = pickUnit(st, p, `Smuggle cost: deal ${sm.dmgFriendly} damage to a friendly unit`, units(st, p), { hint: 'sac' }); if (t !== null) damage(st, t, sm.dmgFriendly); }
  return crUsed;
}
/**
 * Pay `cost` for card u that is leaving p's resources (Smuggle, Plot): it is used first to pay (Forceteki
 * rearrangeResourceExhaustState), so the resources left keep as many ready ones as they can. Droid units pay the part the
 * resources can't (Vuutun Palaa).
 */
function payFromRes(st, p, u, cost) {
  const crUsed = payCredits(st, p, cost, `playing ${nameOf(st, u)}`, canPayN(st, p));   // Credit tokens (A Lawless Time) first, if the player wants
  cost -= crUsed;
  const short = Math.max(0, cost - readyRes(st, p).length);
  if (short) { payWithUnits(st, p, short); cost -= short; }
  const n = P(st, p).res.length, r = readyRes(st, p).length;
  const target = Math.max(0, Math.min(n - 1, r - cost));
  moveTo(st, u, 'out');
  const rest = P(st, p).res, rdy = rest.filter(x => !card(st, x).x);
  while (rdy.length > target) exhaust(st, rdy.pop());
  for (const x of rest) if (rdy.length < target && card(st, x).x) { card(st, x).x = 0; rdy.push(x); }
  return crUsed;
}
// ---------------------------------------------------------------------------------------------
// Plot (Secrets of Power): "When you deploy a leader, you may play this card from your resources, paying its cost. Replace
// it with the top card of your deck." (Forceteki PlotAbility: one optional trigger per card, in the leader's window; the
// card pays first like a smuggled one; the replacement resource enters exhausted.)
// ---------------------------------------------------------------------------------------------
/** Can p play resource u using Plot now (it has Plot, its abilities, and p can pay)? */
export const canPlot = (st, p, u) => zoneOf(st, u) === 'res' && ctrlOf(st, u) === p && printedPlot(idOf(st, u)) && !abilLost(st, u) && canPlay(st, p, u, { plot: 1 });
/** Play resource u using Plot (paying its cost), then put the top card of the deck into play as a resource. */
export function playWithPlot(st, p, u) {
  playCard(st, p, u, { plot: 1 });
  const top = P(st, p).deck[P(st, p).deck.length - 1];
  if (top !== undefined) { addResource(st, p, top); say(st, `${seatName(st, p)} puts the top card of their deck into play as a resource`); }
}
/** The Plot triggers of p's resources when p deploys a leader, as trigger-window items. */
function plotItems(st, p) {
  return P(st, p).res.filter(u => printedPlot(idOf(st, u))).map(u => ({ seat: p, src: u, key: `plot:${u}`, label: `${nameOf(st, u)}: Plot`, run: () => {
    if (!canPlot(st, p, u) || !yn(st, p, `Plot: play ${nameOf(st, u)} from your resources (paying its cost) and replace it with the top card of your deck?`, { yes: 'Play it', no: 'No', src: u })) return;
    playWithPlot(st, p, u);
  } }));
}
// ---------------------------------------------------------------------------------------------
// "Each friendly Droid unit may be exhausted to pay costs as if it were a resource" (Vuutun Palaa: abilOf(s).droidsPay)
// ---------------------------------------------------------------------------------------------
/** The ready units p may exhaust to pay costs. */
export const unitPayers = (st, p) => (units(st, p).some(s => !abilLost(st, s) && abilOf(st, s).droidsPay) ? units(st, p).filter(u => !card(st, u).x && hasTrait(st, u, 'Droid')) : []);
/** What p can pay now: ready resources and unit payers. */
export const canPayN = (st, p) => readyRes(st, p).length + unitPayers(st, p).length;
/** Exhaust exactly n unit payers (the player picks them). */
function payWithUnits(st, p, n) {
  const got = pickMany(st, p, `Exhaust a Droid unit to pay (${n} needed)`, unitPayers(st, p), n, { min: n, hint: 'sac' });
  for (const u of got) exhaust(st, u);
  say(st, `${seatName(st, p)} exhausts ${got.map(x => nameOf(st, x)).join(', ')} to pay`);
}
/**
 * How p may play card u from the discard pile now, as playCard options, or null: a lasting effect (fx k 'playFromDisc'
 * { p, u, n: costs n less } or k 'playDisc' { p, u, free }), or the card's own fromDisc(u, p) → options.
 */
export function discPlay(st, p, u) {
  if (zoneOf(st, u) !== 'disc') return null;
  const f = [...fxOn(st, u, 'playFromDisc'), ...fxOn(st, u, 'playDisc')].find(x => x.p === p);
  if (f) return { ...(f.n ? { reduce: f.n } : {}), ...(f.free ? { free: true } : {}), ...(f.noPenalty ? { noPenalty: true } : {}), ...(f.mark ? { mark: f.mark } : {}) };
  const own = abilOf(st, u).fromDisc;
  return own && ownerOf(st, u) === p ? own(st, u, p) : null;
}
const sourcesAny = (st, fn) => sources(st).some(s => ctrlOf(st, s) !== undefined && fn(s));
/** What p pays to play u now: printed cost (or a Smuggle cost, o.smug) and the aspect penalty, then increases, then reductions (never below 0). */
export function playCost(st, p, u, o = {}) {
  if (o.free) return 0;
  let inc = 0, dec = o.reduce || 0;
  const sm = o.smug ? smuggleOpts(st, p, u)[o.smug - 1] : null;
  const printed = o.pilot ? pilotingCost(st, u) : (data(st, u).cost || 0);   // Piloting (Jump to Lightspeed): its Piloting cost
  const base = sm ? sm.cost + aspectPenalty(st, p, u, { ...o, asp: sm.asp }) : printed + aspectPenalty(st, p, u, o);
  const self = !o.pilot && abilOf(st, u).costSelf; if (self) { const d = self(st, u, p, o); if (d > 0) inc += d; else dec -= d; }
  for (const s of sources(st)) { const f = abilOf(st, s).costMod; if (!f) continue; const d = f(st, s, p, u, o) || 0; if (d > 0) inc += d; else dec -= d; }
  for (const f of fxFor(st, p, 'cost')) if (!(f.may && o.noFree) && costReq(st, f.req, u, o)) dec += -f.n;
  let n = Math.max(0, base + inc - dec);
  // "While paying costs, you pay half as many resources, rounded up" (The Starhawk)
  return halved(st, p, n);
}
/** "While paying costs, you pay half as many resources, rounded up" (The Starhawk): card and ability costs alike. */
export const halved = (st, p, n) => (sources(st).some(s => ctrlOf(st, s) === p && isUnit(st, s) && !abilLost(st, s) && abilOf(st, s).halfCosts) ? Math.ceil(n / 2) : n);
/** The keywords a card has: in play, what it has now; elsewhere, what is printed on it. */
export const keywordsOf = (st, u) => Object.keys(isUnit(st, u) ? kwOf(st, u) : printedKw(idOf(st, u))).filter(k => KEYWORDS.includes(k));
const KEYWORDS = ['ambush', 'grit', 'hidden', 'overwhelm', 'raid', 'restore', 'saboteur', 'sentinel', 'shielded', 'bounty', 'smuggle', 'coordinate', 'exploit', 'piloting', 'plot', 'support', 'fortify'];
/** What kind of card u is being played as: a unit played with Piloting is an upgrade (Jump to Lightspeed). */
export const playedAs = (st, u, o = {}) => (o.pilot ? 'upgrade' : data(st, u).t);
/** The Piloting cost printed on a unit ("Piloting [C=2 …]"), or null. */
export function pilotingCost(st, u) { const m = /Piloting \[C=(\d+)/.exec(data(st, u).text || ''); return m ? Number(m[1]) : null; }
function costReq(st, req, u, o = {}) {
  if (!req) return true;
  if (req.sharesKw && !keywordsOf(st, u).some(k => units(st, ctrlOf(st, u) ?? ownerOf(st, u)).some(f => keywordsOf(st, f).includes(k)))) return false;
  if (req.notAsp && req.notAsp.some(a => aspectsOf(st, u).includes(a))) return false;
  if (req.type && playedAs(st, u, o) !== req.type) return false;
  if (req.unit && playedAs(st, u, o) !== 'unit') return false;
  if (req.trait && !hasTrait(st, u, req.trait)) return false;
  if (req.fn && !req.fn(u, o)) return false;
  if (req.plot && !(o && o.plot)) return false;   // "the next card you play using Plot" (Chancellor Palpatine)
  if (req.copyOf && (data(st, u).n !== req.copyOf[0] || (data(st, u).sub || '') !== req.copyOf[1])) return false;   // "a copy of that unit" (Jump to Lightspeed)
  return true;
}

// ---------------------------------------------------------------------------------------------
// Exploit (TWI): "As you play this card, you may defeat up to X units you control; it costs 2 less for each."
// ---------------------------------------------------------------------------------------------
/** The card's Exploit value as p plays it now: printed, given by the play (o.exploit) and lasting effects (fx 'exploit'); several add up. */
export function exploitOf(st, p, u, o = {}) {
  let n = (data(st, u).t !== 'upgrade' ? kwOf0(st, u).exploit || 0 : 0) + (o.exploit || 0);
  for (const f of fxFor(st, p, 'exploit')) if (costReq(st, f.req, u)) n += f.n;
  return n;
}
const kwOf0 = (st, u) => printedKw(idOf(st, u));
/** The most Exploit can take off: 2 for each unit p could defeat, up to the Exploit value. */
export const exploitMax = (st, p, u, o = {}) => 2 * Math.min(exploitOf(st, p, u, o), units(st, p).length);
/** Pay Exploit: ask, defeat the chosen units with their triggers held for the card's own window; returns { n, held, exploited }. */
function payExploit(st, p, u, o, cost) {
  const x = exploitOf(st, p, u, o), mine = units(st, p);
  if (!x || !mine.length || o.free) return { n: 0, held: [], exploited: [] };
  const need = Math.max(0, Math.ceil((cost - funds(st, p)) / 2));
  if (!need && !yn(st, p, `Exploit ${x}: defeat up to ${x} of your units to pay 2 less for ${nameOf(st, u)} for each?`, { yes: 'Trigger Exploit', no: 'Play without Exploit', src: u })) return { n: 0, held: [], exploited: [] };
  const chosen = pickMany(st, p, `Exploit: defeat a unit you control (${nameOf(st, u)} costs 2 less for each${need ? `; at least ${need}` : ''})`, mine, Math.min(x, mine.length), { min: need, hint: 'sac' });
  const exploited = chosen.map(t => ({ u: t, p: power(st, t), id: idOf(st, t) }));
  const held = holdTriggers(st, () => { for (const t of chosen) defeat(st, t); });
  say(st, `${seatName(st, p)} exploits ${chosen.length} unit${chosen.length === 1 ? '' : 's'}`);
  return { n: chosen.length, held, exploited };
}
/** What p can pay now: ready resources (and Droid units: Vuutun Palaa) and Credit tokens that still have their ability (A Lawless Time). */
export const funds = (st, p) => canPayN(st, p) + usableCredits(st, p);
/** Can p pay n resources now? */
export const canPay = (st, p, n) => funds(st, p) >= n;
/**
 * Before paying n: p may defeat Credit tokens to pay 1 less each (at least as many as the ready resources, `ready`, fall
 * short; Forceteki DefeatCreditTokensCostAdjuster). Returns how many were defeated.
 */
function payCredits(st, p, n, what, ready = readyRes(st, p).length) {
  const cr = usableCredits(st, p);
  if (n <= 0 || cr <= 0) return 0;
  const min = Math.max(0, n - ready), max = Math.min(cr, n);
  const k = min === max ? max : num(st, p, `Defeat how many Credit tokens to pay 1 less each for ${what}?`, min, max);
  return defeatCredits(st, p, k, { pay: true });
}
/** Pay n resources (Credit tokens first if p wants: see payCredits); returns how many Credit tokens paid. o.what: what for. */
export function pay(st, p, n, o = {}) {
  const c = payCredits(st, p, n, o.what || 'this cost', canPayN(st, p));
  n -= c;
  const r = readyRes(st, p), us = unitPayers(st, p);
  // Vuutun Palaa: the player chooses how much of it Droid units pay
  const k = us.length && n > 0 ? num(st, p, `Pay ${n}: how many Droid units do you exhaust instead of resources?`, Math.max(0, n - r.length), Math.min(n, us.length), { src: undefined }) : 0;
  if (k) payWithUnits(st, p, k);
  for (let i = 0; i < n - k; i++) exhaust(st, r[i]);
  return c;
}
/** Is a card of the hand ok to play (cost, bans and a host for an upgrade)? */
export function canPlay(st, p, u, o = {}) {
  const d = data(st, u);
  if (d.t === 'leader' || d.t === 'base' || d.t === 'token' || d.t === 'tokenUnit') return false;
  if (o.pilot && pilotingCost(st, u) === null) return false;
  if (o.smug) { const sm = smuggleOpts(st, p, u)[o.smug - 1]; if (!sm || (sm.dmgFriendly && !units(st, p).length)) return false; }
  if (o.plot && (zoneOf(st, u) !== 'res' || !printedPlot(idOf(st, u)))) return false;
  // "This card can't be played from your hand" (One in a Million), "Play only as your first action" (Confidence in Victory)
  const pif = abilOf(st, u).playIf; if (pif && !pif(st, u, p, o)) return false;
  // "they can't play events for this phase" (Trade Route Taxation): { k: 'noEvents', p }
  if (d.t === 'event' && !o.pilot && fxFor(st, p, 'noEvents').length) return false;
  if (d.t === 'upgrade' && o.to === undefined) return upgradeHosts(st, p, u).some(h => canPlay(st, p, u, { ...o, to: h }));
  // "While playing this unit, you may …: for each …, it costs N less" (Homeworlds: Greater Sarlacc, The Marauder): prePay.max(p, u)
  // is how much more it lets p afford
  const pre = !o.free && abilOf(st, u).prePay ? abilOf(st, u).prePay.max(st, p, u) : 0;
  if (funds(st, p) + pre < playCost(st, p, u, o) - exploitMax(st, p, u, o)) return false;   // Exploit (and Credit tokens) can pay part of it
  if (opponents(st, p).some(q => units(st, q).some(x => card(st, x).named === d.n && !abilLost(st, x)))) return false;
  if (fxAll(st, 'noPlayName').some(f => f.name === d.n)) return false;   // Transmission Jamming: "can't be played this phase"
  return true;
}
/**
 * Units an upgrade may attach to: "Attach to a [friendly] [non-]<Trait> … unit" (a non-Vehicle unit, a friendly unit, a
 * non-leader unit, a Jedi non-Vehicle unit, a Force unit…): each word before "unit" is a condition; the card's own
 * host(h, p) adds one.
 */
export function upgradeHosts(st, p, u) {
  // Fortify (Homeworlds): "Attach this to your base, not a unit"
  if (printedKw(idOf(st, u)).fortify) return [P(st, p).base];
  const m =/^Attach to an? ([^.]*?)\s*unit\b/i.exec((data(st, u).text || '').replace(/\u2013/g, '-'));
  const own = abilOf(st, u).host;
  // "a Capital Ship or Transport unit": a choice of traits is the card's own host()
  const words = m && !(own && / or /i.test(m[1])) ? m[1].split(/\s+/).filter(Boolean) : [];
  // "Attach to a damaged unit" (Mark My Words, ASH)
  const is = (h, w) => { const x = w.toLowerCase(); return x === 'token' ? isToken(st, h) : x === 'leader' ? isLeader(st, h) : x === 'unique' ? isUnique(st, h) : x === 'damaged' ? card(st, h).d > 0 : x === 'ground' || x === 'space' ? arenaOf(st, h) === x : hasTrait(st, h, w); };
  return [...units(st, p), ...opponents(st, p).flatMap(x => units(st, x))].filter(h => (!own || own(st, h, p)) && words.every(w => {
    if (/^friendly$/i.test(w)) return ctrlOf(st, h) === p;
    if (/^enemy$/i.test(w)) return ctrlOf(st, h) !== p;
    const non = /^non-(.+)$/i.exec(w);
    return non ? !is(h, non[1]) : is(h, w);
  }));
}
/** Play card u from p's hand (or elsewhere): o = { free, reduce, ready, to, alt, noPenalty, fx (lasting effects on the unit as it enters), ex / sh (tokens it enters with) }. */
export function playCard(st, p, u, o = {}) {
  const d = data(st, u);
  // an upgrade's host is chosen first: its cost can depend on it (Grievous's Wheel Bike, The Darksaber)
  if (d.t === 'upgrade' && o.to === undefined) { const h = pickUnit(st, p, `Attach ${d.n} to`, upgradeHosts(st, p, u).filter(x => canPlay(st, p, u, { ...o, to: x })), { hint: 'ally' }); if (h === null) return; o = { ...o, to: h }; }
  // "you may play it for free" (Jump to Lightspeed): the player's choice, asked when paying in full is possible too
  if (!o.smug && !o.plot && o.alt === undefined && fxFor(st, p, 'cost').some(f => f.may && costReq(st, f.req, u, o))) {
    const full = playCost(st, p, u, { ...o, noFree: 1 });
    if (full > 0 && canPay(st, p, full) && !yn(st, p, `Play ${d.n} for free (Jump to Lightspeed)?`, { yes: 'For free', no: `Pay ${full}` })) o = { ...o, noFree: 1 };
  }
  // prePay.run(p, u, cost) → the reduction the player chose to buy while playing it (Greater Sarlacc, The Marauder)
  if (!o.free && abilOf(st, u).prePay) { const red = abilOf(st, u).prePay.run(st, p, u, playCost(st, p, u, o)); if (red) o = { ...o, reduce: (o.reduce || 0) + red }; }
  let cost = playCost(st, p, u, o);
  o = { ...o, from: o.from || zoneOf(st, u) };
  const ex = payExploit(st, p, u, o, cost);
  cost = Math.max(0, cost - 2 * ex.n);
  o = { ...o, exploited: ex.exploited, paid: cost };
  let crUsed = 0;
  if (o.smug) crUsed = paySmuggle(st, p, u, cost, smuggleOpts(st, p, u)[o.smug - 1]);
  else if (o.plot || o.fromRes) crUsed = payFromRes(st, p, u, cost);   // fromRes: "play an upgrade from your resources" (The Armorer, Ashes of the Empire)
  else if (o.alt !== undefined) { discardFromHand(st, p, o.alt); } else crUsed = pay(st, p, cost, { what: d.n });
  // "If you defeated a Credit while paying its cost, that unit gains …" (Jabba the Hutt): o.creditFx, lasting effects on the unit
  if (crUsed && o.creditFx) o = { ...o, fx: [...(o.fx || []), ...o.creditFx] };
  // the resources paid, not counting Credit tokens: "if no resources were paid to play this unit" (Weequay Pirate)
  o = { ...o, resPaid: o.alt !== undefined ? 0 : cost - crUsed };
  dropFx(st, f => (f.k === 'playDisc' || f.k === 'playFromDisc') && f.u === u);
  const extra = sources(st).filter(s => abilOf(st, s).extraCost && ctrlOf(st, s) !== p).map(s => abilOf(st, s).extraCost(st, s, p, u)).filter(Boolean);
  for (const e of extra) if (e.baseDmg) damageBase(st, p, e.baseDmg);
  consumeCostFx(st, p, u, o);
  dropFx(st, f => f.k === 'exploit' && f.p === p && f.once && costReq(st, f.req, u));
  say(st, `${seatName(st, p)} plays ${d.n}${o.pilot ? ' as a Pilot' : ''}${o.plot ? ' using Plot' : ''}${cost ? ` (${cost})` : ''}`);
  const info = { u, p, t: o.pilot ? 'upgrade' : d.t, paid: o.alt !== undefined ? 0 : cost, printed: d.cost || 0, credits: crUsed, smug: !!o.smug, from: o.from, ...(o.pilot ? { pilot: true } : {}), ...(o.plot ? { plot: true } : {}) };
  ph(st).played[p].push(u);
  if (o.pilot) (ph(st).pilots = ph(st).pilots || []).push(u);   // played as a Pilot upgrade, not as a unit
  const g = G(st);
  if (o.pilot) {   // Piloting (Jump to Lightspeed): an upgrade on a friendly Vehicle without a Pilot
    const host = o.to !== undefined ? o.to : pickUnit(st, p, `Attach ${d.n} as a Pilot to`, units(st, p).filter(h => canPilot(st, u, h)), { hint: 'ally' });
    attach(st, u, host, p);
    emit(st, 'played', { ...info, host }, ex.held);
    sweep(st);
  } else if (d.t === 'event') {
    moveTo(st, u, 'disc');
    const ev = abilOf(st, u).event;
    const blocked = g.evRound[p] !== g.round && sources(st).some(s => abilOf(st, s).eventBlock && abilOf(st, s).eventBlock(st, s, p));   // Relentless
    g.evRound[p] = g.round;
    if (blocked) say(st, `${d.n} loses all abilities (Relentless)`);
    else if (ev && !abilLost(st, u)) as(st, u, p, () => ev(st, { me: u, p, ev: o }));   // Galen Erso: a named event has no abilities
    emit(st, 'played', info, ex.held);
    sweep(st);
  } else if (d.t === 'unit') {
    const pre = abilOf(st, u).preEnter;   // "enter play as a copy of …" (Clone): decided before it enters
    const rec = (pre && as(st, u, p, () => pre(st, { me: u, p, ev: o }))) || {};   // what it enters with: { copy }, { wp }
    moveTo(st, u, (rec.copy ? CARDS[rec.copy] : data(st, u)).ar[0], p, { ...rec, ent: g.round, pf: o.from });
    const c = card(st, u);
    const er = abilOf(st, u).entersReady;   // true, or a condition (Corellian Hounds)
    // "the next unit you play this phase with 1 or less power enters play ready" (Neel, Ashes of the Empire): { k: 'nextReady', p, maxP }
    const nr = fxFor(st, p, 'nextReady').find(f => (data(st, u).p || 0) <= f.maxP);
    if (nr) dropFx(st, nr);
    // "friendly units enter play ready" (Ritual Dragon, Homeworlds): a source with unitsReady(src, p)
    const allReady = sources(st).some(s => ctrlOf(st, s) === p && !(isUnit(st, s) && abilLost(st, s)) && abilOf(st, s).unitsReady && abilOf(st, s).unitsReady(st, s, p));
    if (!(o.ready || nr || allReady || (er && !abilLost(st, u) && (er === true || er(st, u, p))))) c.x = 1;
    if (o.fx) for (const f of o.fx) addFx(st, { ...f, u });
    // "the next unit you play this phase gains …" (Third Sister, Deceptive Shade): { k: 'nextUnit', p, kw }
    const [nx] = fxFor(st, p, 'nextUnit');
    if (nx) { dropFx(st, nx); addFx(st, { k: 'mod', u, v: { kw: nx.kw }, until: 'phase' }); }
    if (hasKw(st, u, 'shielded')) giveShield(st, u);
    if (o.ex) giveExp(st, u, o.ex);
    if (o.sh) giveShield(st, u, o.sh);
    // "The chosen unit captures it. (When Played abilities resolve after the unit is captured.)" (DJ, Need a Lift?)
    if (o.capturedBy !== undefined) capture(st, o.capturedBy, u);
    // When Played, Ambush and other cards' "when a unit is played" reactions: one window (CR 7.6.10; Forceteki AmbushAbility)
    const own = [...selfItems(st, u, 'played', { o }), ...ex.held];
    if (hasKw(st, u, 'ambush')) own.push({ seat: p, src: u, key: `ambush:${u}`, label: `${d.n}: Ambush`, last: true, run: () => { if (isUnit(st, u) && hasKw(st, u, 'ambush')) ambush(st, u); } });
    if (hasKw(st, u, 'support')) own.push(supportItem(st, u, p));
    emit(st, 'played', info, own);
    sweep(st);
  } else if (d.t === 'upgrade') {
    const host = o.to !== undefined ? o.to : pickUnit(st, p, `Attach ${d.n} to`, upgradeHosts(st, p, u), { hint: 'ally' });
    attach(st, u, host, p, o);
    emit(st, 'played', { ...info, host }, ex.held);
    sweep(st);
  }
}
function consumeCostFx(st, p, u, o = {}) {
  for (const f of fxFor(st, p, 'cost')) if (f.left && costReq(st, f.req, u, o)) f.left--;   // "each of the next 3 … cards"
  dropFx(st, f => f.k === 'cost' && f.p === p && ((f.once && costReq(st, f.req, u, o)) || f.left === 0));
  for (const s of sources(st)) { const f = abilOf(st, s).costUsed; if (f) f(st, s, p, u, o); }   // "the first unit you play each round costs 1 less": spent
}
/**
 * Attach card u (an upgrade, a unit played with Piloting, a unit or leader becoming an upgrade, an upgrade moving) to host
 * for p. o.moved / o.noPlay: it is not being played: no "When Played" / "when played as an upgrade". "When this upgrade
 * attaches" (onAttach) and other cards' "when a Pilot attaches to this unit" (event 'attached') fire.
 */
export function attach(st, u, host, p, o = {}) {
  const g = G(st);
  if (isUnit(st, u)) shedUpgrades(st, u);
  hang(st, u, host, p);
  say(st, `${nameOf(st, u)} attaches to ${nameOf(st, host)}`);
  const a = abilOf(st, u);
  if (a.played && !o.noPlay && !o.moved) {
    const run = () => as(st, u, p, () => a.played(st, { me: u, p, ev: { host, smug: !!o.smug, from: o.from } }));
    run();
    playedAgain(st, p, () => { if (card(st, u).on === host) run(); });
  }
  if (a.onAttach) as(st, u, p, () => a.onAttach(st, { me: u, p, ev: { host } }));
  const played = !o.moved && !o.noPlay;
  if (played) card(st, host).upPlayed = g.round;
  emit(st, 'attached', { up: u, host, p, played, pilot: hasTrait(st, u, 'Pilot') });
  sweep(st);
}
/** Move an upgrade already in play to another host (Jocasta Nu): not played, so no When Played. */
export function moveUpgrade(st, up, host) {
  attach(st, up, host, ctrlOf(st, up), { moved: true });
}
/** A unit becoming an upgrade: its own upgrades are defeated, its damage and tokens removed (L3-37, Corvus, Phantom II). */
function shedUpgrades(st, u) {
  for (const up of card(st, u).att.slice()) upgradeDefeated(st, up);
  for (const r of capturedBy(st, u).slice()) rescue(st, r);   // it is no longer a unit: the cards it guarded are rescued
  dropFx(st, f => f.u === u);
}
/** A Pilot upgrade (a unit card or a leader) becomes a unit again in an arena (Eject; Luke Skywalker), exhausted unless o.ready. */
export function pilotToArena(st, up, arena = 'ground', o = {}) {
  const p = ctrlOf(st, up);
  S.detach(G(st), up);
  if (CARDS[idOf(st, up)].t === 'leader') { shift(st, up, arena, p); Object.assign(card(st, up), { dep: 1, d: 0 }); enteredPlay(st, up, p); }
  else moveTo(st, up, arena, p);
  Object.assign(card(st, up), { x: o.ready ? 0 : 1, ent: G(st).round });
  say(st, `${nameOf(st, up)} moves to the ${arena} arena as a unit`);
  emit(st, 'entered', { u: up, p });
}
/** Deploy a leader as a Pilot upgrade on a friendly Vehicle (Jump to Lightspeed): "When deployed as an upgrade" is pilot.deployed. */
export function deployPilot(st, u, host, p) {
  unhome(st, p, u);
  hang(st, u, host, p);
  Object.assign(card(st, u), { dep: 0, ent: G(st).round });
  say(st, `${seatName(st, p)} deploys ${nameOf(st, u)} as a Pilot on ${nameOf(st, host)}`);
  (ph(st).deployed = ph(st).deployed || []).push(u);
  const a = abilOf(st, u);
  if (a.onAttach) as(st, u, p, () => a.onAttach(st, { me: u, p, ev: { host } }));
  emit(st, 'attached', { up: u, host, p, played: false, pilot: true, deployed: true });
  const own = a.deployed ? [{ seat: p, src: u, key: `dep:${u}`, label: `${nameOf(st, u)}: When Deployed as an upgrade`, run: () => { if (card(st, u).on >= 0) a.deployed(st, { me: u, p, ev: { host } }); } }] : [];
  emit(st, 'leaderDeployed', { u, p, pilot: true }, [...own, ...plotItems(st, p)]);
  sweep(st);
}
/** Leader u leaves p's base zone (its slot: lead, or lead2 for a Twin Suns player's second leader). */
const unhome = (st, p, u) => { const z = G(st).P[p]; if (z.lead2 === u) z.lead2 = undefined; else z.lead = undefined; };
/** "After you play this unit, it may ready and attack an enemy unit." */
export function ambush(st, u) {
  const p = ctrlOf(st, u);
  // "Friendly units can attack bases while using Ambush" (Fett's Firespray, Homeworlds): a source with ambushBases
  const toBase = sources(st).some(s => ctrlOf(st, s) === p && !(isUnit(st, s) && abilLost(st, s)) && abilOf(st, s).ambushBases);
  const ts = attackTargets(st, u, toBase ? {} : { noBase: true });
  if (!ts.length) return;
  if (!yn(st, p, `Ambush: ${nameOf(st, u)} may ready and attack`, { src: u })) return;
  ready(st, u);
  const t = pickTarget(st, p, u, ts);
  doAttack(st, u, t, { ambush: true });
}
/**
 * Support (Ashes of the Empire): "When you play this unit [a leader: when you deploy this leader], you may attack with
 * another unit. It gains this unit's other abilities for this attack." One trigger in the When Played / When Deployed
 * window, like Ambush. The attacker (another friendly unit that can attack) borrows, for that attack only (g.atk.o.sup =
 * the Support unit; core.js supportAbil gives its entry, a leader's unit side): its printed keywords but Support (o.kw:
 * Raid, Overwhelm, Saboteur, Restore, Grit…), its On Attack (attack), combat, completes and defeats abilities (core.js
 * selfItems), its `when` entries on 'attackEnds' (When Attack Ends: run with c.me = the attacker) and its stat(src, u),
 * called with src = the attacker (core.js calc): write a Support unit's "while attacking" stats as
 * `stat: (s, u) => (G().atk && G().atk.u === s && …) ? {…} : null` so they follow the attacker.
 */
export function support(st, s) {
  const p = ctrlOf(st, s);
  const kw = supportKw(st, s);
  const cands = units(st, p).filter(u => u !== s && canAttack(st, u, { kw }));
  if (!cands.length) return;
  const u = pickUnit(st, p, `Support (${nameOf(st, s)}): you may attack with another unit (it gains ${nameOf(st, s)}'s other abilities for this attack)`, cands, { may: true, hint: 'ally', src: s, mayLabel: 'No attack' });
  if (u === null) return;
  const t = pickTarget(st, p, u, attackTargets(st, u, { kw }));
  say(st, `${nameOf(st, u)} gains ${nameOf(st, s)}'s abilities for this attack (Support)`);
  doAttack(st, u, t, { kw, sup: s });
}
/** The keywords an attack borrowing card s's abilities gains: s's printed ones (a leader in play: its unit side) but Support. */
export const supportKw = (st, s) => ((isUnit(st, s) && abilLost(st, s)) ? {} : Object.fromEntries(Object.entries(printedKw(idOf(st, s), card(st, s).dep)).filter(([k]) => k !== 'support')));
const supportItem = (st, u, p) => ({ seat: p, src: u, key: `support:${u}`, label: `${nameOf(st, u)}: Support`, last: true, run: () => { if (isUnit(st, u) && hasKw(st, u, 'support')) support(st, u); } });

// ---------------------------------------------------------------------------------------------
// Attacking
// ---------------------------------------------------------------------------------------------
/**
 * What a unit may attack: enemy units in its arena (Sentinel first), else also the base; 'base' stands for the base.
 * With three or more players, any opponent's units or base (CR 11.2.2): their bases are 'b<seat>', and a Sentinel only
 * guards its own controller's units and base (CR 11.4.4).
 */
export function attackTargets(st, u, o = {}) {
  const p = ctrlOf(st, u);
  if (G(st).P.length === 2) return attackTargetsVs(st, u, other(st, p), o);
  return opponents(st, p).flatMap(q => attackTargetsVs(st, u, q, o).map(t => (t === 'base' ? `b${q}` : t)));
}
/** Is an attack target a base ('base', or 'b<seat>' with three or more players)? */
export const isBaseT = t => t === 'base' || (typeof t === 'string' && /^b\d$/.test(t));
/** An attack target as doAttack takes it: a uid, or 'base' / 'b<seat>'. */
export const targetOf = s => (isBaseT(s) ? s : Number(s));
function attackTargetsVs(st, u, q, o) {
  const arena = arenaOf(st, u), k = kwOf(st, u);
  const ground = !!k.groundTargets || (o.kw && o.kw.groundTargets);
  const space = !!k.spaceTargets || (o.kw && o.kw.spaceTargets);
  let cands = units(st, q).filter(t => (arenaOf(st, t) === arena || (ground && arenaOf(st, t) === 'ground') || (space && arenaOf(st, t) === 'space')) && !(kwOf(st, t).untargetable && !kwOf(st, t).sentinel));
  // "it can't attack your base or units you control for this phase" (Chaotic Diversion: fx k 'noAtkVs', p: the protected player)
  if (fxOn(st, u, 'noAtkVs').some(f => f.p === q)) return [];
  const sab = k.saboteur || (o.kw && o.kw.saboteur) || o.sab;
  const sents = units(st, q).filter(t => arenaOf(st, t) === arena && hasKw(st, t, 'sentinel'));
  if (sents.length && !sab) return cands.filter(t => sents.includes(t));
  if (!o.noBase && !k.noBase && !hasFx(st, u, 'noBaseAtk')) cands = [...cands, 'base'];
  return cands;
}
const pickTarget = (st, p, u, ts) => {
  const v = ask1(st, p, `${nameOf(st, u)} attacks:`, ts.map(t => t === 'base' ? { v: 'base', label: `${seatName(st, other(st, p))}'s base` } : isBaseT(t) ? { v: t, label: `${seatName(st, Number(t.slice(1)))}'s base`, base: Number(t.slice(1)) } : { v: `c${t}`, u: t, label: nameOf(st, t) }), { hint: 'foe' });
  return isBaseT(v) ? v : Number(v.slice(1));
};
export const canAttack = (st, u, o = {}) => isUnit(st, u) && (o.any || !card(st, u).x) && !abilBlocksAttack(st, u) && !hasFx(st, u, 'noAttack') && attackTargets(st, u, o).length > 0;
const abilBlocksAttack = (st, u) => sources(st).some(s => abilOf(st, s).cantAttack && abilOf(st, s).cantAttack(st, s, u));
/** "For this phase, that unit can't deal combat damage" (Betrayed Trust): { k: 'noDealCombat', u } (core.js damage checks the defender's). */
const noCombatDamage = (st, u) => hasFx(st, u, 'noDealCombat');
/** "Attack with a unit": the player picks the attacker and its target; returns false when nothing can attack. */
export function attackWith(st, p, o = {}) {
  // o.sup: a card (in play or not: Improvised Identity) whose abilities the attacker gains for this attack, as Support does
  if (o.sup !== undefined) o = { ...o, kw: { ...supportKw(st, o.sup), ...(o.kw || {}) } };
  const cands = units(st, p).filter(u => (!o.filter || o.filter(u)) && canAttack(st, u, o));
  if (!cands.length) return false;
  const u = pickUnit(st, p, o.prompt || 'Attack with', cands, { hint: 'ally', may: !!o.may });
  if (u === null) return false;
  const ts = attackTargets(st, u, o);
  const t = pickTarget(st, p, u, ts);
  // "for this attack, it gains: On Attack …" (Force Speed): a granted ability that lasts for the attack
  // (a name: an On Attack; an object { attack, combat, … } of GRANTS names is read from the attack's options: Trench Run)
  if (typeof o.grant === 'string') addFx(st, { k: 'grant', u, key: 'attack', name: o.grant, until: 'attack' });
  // effects that last for this attack, set once attacker and defender are known (One Way Out: the defender loses all abilities)
  if (o.before) o.before(u, t);
  doAttack(st, u, t, { ...o, p: (o.p || 0) + (o.bonusFn ? o.bonusFn(u) : 0) + (o.bonusT ? o.bonusT(u, t) : 0), second: o.bonusT && ((x, t2) => (o.anyDefender ? Math.max(0, o.bonusT(x, t2) - o.bonusT(x, t)) : o.bonusT(x, t2))), dp: (o.dp || 0) + (o.dpT ? o.dpT(u, t) : 0) || undefined, ...(o.kwFn ? { kw: { ...(o.kw || {}), ...o.kwFn(u, t) } } : {}) });
  return true;
}
/**
 * Resolve one attack (rules 6.3): exhaust, begin, combat damage, end. o: { p, kw, first, defeatSelf, sab, noBase, dp,
 * hpDmg (it deals damage equal to its remaining HP instead of its power: Babu Frik), defeatAfter (defeat it after completing
 * the attack: true (Saw Gerrera), or 'base': only if it dealt combat damage to a base (Flash the Vents); kept in g.atk, so data) }. g.atk.o.defFirst: the defender deals
 * its combat damage first (The Stranger's choice, A Lawless Time).
 */
export function doAttack(st, u, t, o = {}) {
  const g = G(st), p = ctrlOf(st, u);
  // the defending player: the defender's controller, or the base's owner ('b<seat>' with three or more players)
  let q = other(st, p);
  if (isBaseT(t) && t !== 'base') { q = Number(t.slice(1)); t = 'base'; } else if (g.P.length > 2 && t !== 'base' && card(st, t) && ctrlOf(st, t) !== p) q = ctrlOf(st, t);
  // "This unit can attack 2 units instead of 1" (Darth Maul, Revenge at Last): a second defender among the legal ones
  let t2;
  if (t !== 'base' && abilOf(st, u).twoDefenders && !abilLost(st, u)) {
    const more = attackTargets(st, u, o).filter(x => !isBaseT(x) && x !== t);
    t2 = pickUnit(st, p, `${nameOf(st, u)} may also attack a second unit`, more, { may: true, hint: 'foe' });
    if (t2 === null) t2 = undefined;
    if (t2 !== undefined && o.before) o.before(u, t2);   // what an event does to "the defender" (One Way Out), to the second too
    // "for each unit the defending player controls" (Fearless Attack, Masterstroke): a second defending player's count too
    if (t2 !== undefined && ctrlOf(st, t2) !== q && o.second) o = { ...o, p: (o.p || 0) + o.second(u, t2) };
  }
  // with two defenders of different players both are defending players (Twin Suns): q2 is the second one
  const q2 = t2 !== undefined && ctrlOf(st, t2) !== q ? ctrlOf(st, t2) : undefined;
  g.atk = { u, t, ...(t2 !== undefined ? { t2 } : {}), ...(g.P.length > 2 ? { q } : {}), ...(q2 !== undefined ? { q2 } : {}), o: Object.fromEntries(Object.entries(o).filter(([k, v]) => ['p', 'kw', 'first', 'defeatSelf', 'sab', 'noBase', 'dp', 'ambush', 'noDmg', 'grant', 'hpDmg', 'defeatAfter', 'sup'].includes(k) && v !== undefined)) };
  g.lastAttacker = u;
  // "While attacking or defending, this unit deals combat damage after the other attacking or defending unit" (Greedo,
  // Big-Timer, Icons 2027: dmgLast): the other side deals its combat damage first (o.defFirst / o.first)
  const last = x => x !== undefined && x !== 'base' && isUnit(st, x) && !abilLost(st, x) && !!abilOf(st, x).dmgLast;
  if (last(u) && !last(t)) g.atk.o.defFirst = true; else if (last(t) && !last(u)) g.atk.o.first = true;
  if (t === 'base' && g.cur) { g.cur.base = true; if (g.P.length > 2) (g.cur.bases ||= []).push(q); }
  ph(st).attacked.push(u);
  ph(st).attacks.push({ u, t, p, q, tr: traitsOf(st, u) });   // q: the defending player ("if your base was attacked this phase")
  // what attacked this phase, as it was (Jump to Lightspeed: "if you attacked with a Fighter / non-token Vehicle unit this phase")
  const tr0 = traitsOf(st, u);
  (ph(st).atks = ph(st).atks || []).push({ u, p, tr: tr0, token: isToken(st, u) });
  (ph(st).attackers = ph(st).attackers || []).push({ u, p, sep: hasTrait(st, u, 'Separatist') });
  exhaust(st, u);
  say(st, `${nameOf(st, u)} attacks ${t === 'base' ? `${seatName(st, q)}'s base` : nameOf(st, t)}${t2 !== undefined ? ` and ${nameOf(st, t2)}` : ''}`);
  const k = kwOf(st, u);
  if (k.first) g.atk.o.first = true;
  if (k.restore) healBase(st, p, k.restore, { by: p });
  if (t !== 'base' && (k.saboteur) && isUnit(st, t) && card(st, t).sh) { card(st, t).sh = 0; say(st, `${nameOf(st, t)}'s Shield tokens are defeated`); }
  // On Attack, the defender's When Attacked and reactions to the attack: one window
  emit(st, 'attackBegins', { u, t, t2 }, [...selfItems(st, u, 'attack', { t, t2 }), ...(t !== 'base' && isUnit(st, t) ? selfItems(st, t, 'defend', { by: u }) : []), ...(t2 !== undefined && isUnit(st, t2) ? selfItems(st, t2, 'defend', { by: u }) : [])]);
  sweep(st);
  const aliveA = isUnit(st, u);
  const tUnit = t !== 'base' && isUnit(st, t);
  g.atk.alive = aliveA ? [t, t2].filter(x => x !== undefined && x !== 'base' && isUnit(st, x)) : [];
  let dealtToUnit = 0, dealtToBase = 0, excess0 = 0, dealtToAtk = 0;
  const hit = [];   // whose bases its combat damage reached
  const toBaseOf = (s, n) => { if (n <= 0) return; damageBase(st, s, n, { by: p, src: u, combat: true }); dealtToBase += n; hit.push(s); };
  // Overwhelm: what each defender did not need goes to the base of the player who controls it
  const spill = (a, b) => { if (!hasKw(st, u, 'overwhelm')) return; if (q2 === undefined) toBaseOf(q, a + b); else { toBaseOf(q, a); toBaseOf(q2, b); } };
  if (aliveA) {
    let aP = noCombatDamage(st, u) ? 0 : g.atk.o.hpDmg ? Math.max(0, remaining(st, u)) : power(st, u);
    // Asajj Ventress, Death From Above (Icons 2027): she may take the attacker's place before it damages the base
    if (t === 'base' && aP > 0) { const h = deathFromAbove(st, u, p); if (h !== null) { u = h; aP = noCombatDamage(st, u) ? 0 : power(st, u); } }
    if (t === 'base') toBaseOf(q, aP); else if (tUnit) {
      const exc = () => Math.max(0, aP - remaining(st, t));
      excess0 = exc();
      const shielded = card(st, t).sh > 0;
      const two = t2 !== undefined && isUnit(st, t2);
      const exc2 = two ? Math.max(0, aP - remaining(st, t2)) : 0, shielded2 = two && card(st, t2).sh > 0;
      if (g.atk.o.defFirst && !g.atk.o.first) {   // the defender(s) first, then the attacker if it survived
        const back = power(st, t) + (two ? power(st, t2) : 0);
        dealtToAtk = damage(st, u, back, { defer: true, combat: true, src: t });
        sweep(st);
        if (isUnit(st, u)) {
          const aP2 = noCombatDamage(st, u) ? 0 : g.atk.o.hpDmg ? Math.max(0, remaining(st, u)) : power(st, u);
          const over = !shielded && isUnit(st, t) ? Math.max(0, aP2 - remaining(st, t)) : 0, over2 = two && !shielded2 && isUnit(st, t2) ? Math.max(0, aP2 - remaining(st, t2)) : 0;
          if (isUnit(st, t)) dealtToUnit = damage(st, t, aP2, { defer: true, combat: true, src: u });
          if (two && isUnit(st, t2)) dealtToUnit += damage(st, t2, aP2, { defer: true, combat: true, src: u });
          spill(over, over2);
        }
      } else if (g.atk.o.first) {
        const before = exc();
        dealtToUnit = damage(st, t, aP, { defer: true, combat: true, src: u });
        if (two) dealtToUnit += damage(st, t2, aP, { defer: true, combat: true, src: u });
        spill(shielded ? 0 : before, two && !shielded2 ? exc2 : 0);
        sweep(st);
        const back = (isUnit(st, t) ? power(st, t) : 0) + (two && isUnit(st, t2) ? power(st, t2) : 0);
        if ((isUnit(st, t) || (two && isUnit(st, t2))) && isUnit(st, u)) dealtToAtk = damage(st, u, back, { defer: true, combat: true, src: isUnit(st, t) ? t : t2 });
      } else {
        const dP = power(st, t), dP2 = two ? power(st, t2) : 0;
        const excess = exc();
        dealtToUnit = damage(st, t, aP, { defer: true, combat: true, src: u });
        if (two) dealtToUnit += damage(st, t2, aP, { defer: true, combat: true, src: u });
        dealtToAtk = damage(st, u, dP, { defer: true, combat: true, src: t });
        if (two) dealtToAtk += damage(st, u, dP2, { defer: true, combat: true, src: t2 });
        spill(shielded ? 0 : excess, two && !shielded2 ? exc2 : 0);
      }
    } else if (hasKw(st, u, 'overwhelm')) toBaseOf(q, aP);
  }
  g.atk.combat = true;   // defeats from here on are the combat damage's (core.js defeatedBy)
  if (dealtToUnit || dealtToBase) {
    if (g.atk.o.defeatSelf && isUnit(st, u)) { sweep(st); defeat(st, u); }
    if (isUnit(st, u)) fireSelf(st, u, 'combat', { t, toBase: !!dealtToBase, toUnit: dealtToUnit, tUnit });
  }
  sweep(st);
  // "when a unit is dealt combat damage" (Phase-III Dark Trooper, Tarfful): the unit, how much, and whether it survived
  for (const [x, n] of [[t, dealtToUnit], [u, dealtToAtk]]) if (x !== 'base' && n > 0) emit(st, 'combatDamaged', { u: x, n, alive: isUnit(st, x), atk: u });
  // with two defenders, "the defending unit was defeated" if either was
  const deadT = t === 'base' ? undefined : [t, t2].find(x => x !== undefined && !isUnit(st, x)), defeatedT = deadT !== undefined;
  // "When this unit attacks and defeats a unit" (Jango Fett, Arquitens, Ruthlessness): a defender its combat damage defeated
  if (isUnit(st, u)) for (const x of [t, t2]) if (x !== undefined && x !== 'base' && card(st, x) && !isUnit(st, x) && g.atk.alive.includes(x)) fireSelf(st, u, 'defeats', { t: x, leader: CARDS[idOf(st, x)].t === 'leader' });
  // "When a (friendly) unit attacks and defeats a unit" (Darth Revan, Drengir Spawn, Oggdo Bogdo)
  if (defeatedT) emit(st, 'attackDefeats', { u, t: deadT, p, cost: data(st, deadT).cost || 0 });
  const da = g.atk.o.defeatAfter;   // read now: an ability below may start (and end) another attack
  if (isUnit(st, u)) fireSelf(st, u, 'completes', { t, defeated: defeatedT, excess: excess0 });
  // "When Attack Ends" / "when a friendly unit's attack ends" (A Lawless Time): who attacked, whether the defender was
  // defeated, whether the attacker survived and dealt combat damage to a base
  // q: the defending player (Whistling Birds, Rash Action, ASH: "that opponent")
  const endD = { u, t, p, q: hit[0] ?? q, hit, tr: tr0, defeated: defeatedT, survived: isUnit(st, u), toBase: dealtToBase, tUnit: t !== 'base' };
  // Advantage tokens on the attacker and the defenders now: defeated when this attack ends (after the When Attack Ends window)
  const advs = [u, t, t2].filter(x => x !== undefined && x !== 'base' && isUnit(st, x) && card(st, x).adv > 0).map(x => [x, card(st, x).adv]);
  // Support: the Support unit's When Attack Ends, used by the attacker (c.me = the attacker)
  const supEnds = o.sup !== undefined && isUnit(st, u) && !abilLost(st, u) ? (supportAbil(st, o.sup).when || []).map((w, i) => [w, i]).filter(([w]) => w.ev === 'attackEnds' && (!w.if || w.if(st, { me: u, p, ev: endD })))
    .map(([w, i]) => ({ seat: p, src: u, key: `supEnd:${u}:${i}`, label: `${nameOf(st, u)}: When Attack Ends (${nameOf(st, o.sup)})`, run: () => { if (w.may && !yn(st, p, `${nameOf(st, u)}: ${w.may}?`, { src: u })) return; w.run(st, { me: u, p, ev: endD }); } })) : [];
  emit(st, 'attackEnds', endD, supEnds);
  advAttackEnds(st, advs);
  g.atk = null;
  expireFx(st, 'attack');
  sweep(st);
  // "After completing this attack, defeat it" (Saw Gerrera; Flash the Vents: only if it damaged a base)
  if (da && isUnit(st, u) && (da !== 'base' || dealtToBase > 0)) { defeat(st, u); sweep(st); }
}

/**
 * "If a friendly non-leader ground unit would deal combat damage while attacking a base, you may reveal this unit from your
 * hand and pay 5 resources [Cunning Villainy]. If you do, return the attacker to its owner's hand and put this unit into
 * play as the attacker. She deals combat damage to that base instead." (Asajj Ventress, Death From Above, Icons 2027:
 * abilOf(card in hand).dfa = { cost, asp }; the aspect icons on the payment add their penalty, Forceteki payResources.)
 * Returns the new attacker, or null.
 */
function deathFromAbove(st, u, p) {
  if (isLeader(st, u) || arenaOf(st, u) !== 'ground' || ctrlOf(st, u) !== p) return null;
  for (const h of P(st, p).hand) {
    const f = (REG.abil[idOf(st, h)] || {}).dfa;
    if (!f) continue;
    const cost = halved(st, p, f.cost + aspectPenalty(st, p, h, { asp: f.asp }));
    if (canPayN(st, p) < cost || !yn(st, p, `${nameOf(st, h)}: reveal her from your hand and pay ${cost} to return ${nameOf(st, u)} to its owner's hand and put her into play as the attacker?`, { yes: 'Death From Above', no: 'No', src: h })) continue;
    say(st, `${seatName(st, p)} reveals ${nameOf(st, h)}`);
    pay(st, p, cost);
    bounce(st, u);
    moveTo(st, h, 'ground', p);
    card(st, h).x = 1; card(st, h).ent = G(st).round;
    const g = G(st);
    g.atk.u = h; g.atk.o = { ...g.atk.o, p: 0, kw: undefined };
    say(st, `${nameOf(st, h)} is put into play as the attacker`);
    emit(st, 'entered', { u: h, p });
    return h;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Leaders and action abilities
// ---------------------------------------------------------------------------------------------
const epicNeed = (st, u) => { const m = /(\d+) or more resources/.exec(data(st, u).epic || ''); return m ? Number(m[1]) : 99; };
/** May p deploy this leader now? Its leader side's deployIf(p) when the epic action is not "N or more resources" (Avar Kriss). */
const canDeploy = (st, u, p) => { const f = abilOf(st, u).deployIf; return f ? f(st, p) : resources(st, p) >= epicNeed(st, u); };
/** Flip a leader into play as a unit (ready, in the arena printed on it: most often the ground). */
export function deployLeader(st, u, p) {
  const g = G(st);
  const arena = (data(st, u).ar || ['ground'])[0];   // the arena printed on the leader (every leader so far: the ground)
  Object.assign(shift(st, u, arena, p), { dep: 1, x: 0, ent: g.round });
  unhome(st, p, u);
  enteredPlay(st, u, p);
  say(st, `${seatName(st, p)} deploys ${nameOf(st, u)}`);
  (ph(st).deployed = ph(st).deployed || []).push(u);
  if (hasKw(st, u, 'shielded')) giveShield(st, u);
  const a = abilOf(st, u);
  // its When Deployed and "when you deploy a leader" reactions (Droid Manufactory): one window
  const own = a.deployed ? [{ seat: p, src: u, key: `dep:${u}`, label: `${nameOf(st, u)}: When Deployed`, run: () => { if (isUnit(st, u)) a.deployed(st, { me: u, p, ev: {} }); } }] : [];
  if (hasKw(st, u, 'support')) own.push(supportItem(st, u, p));   // Support on a leader's unit side: "When you deploy this leader, …"
  emit(st, 'leaderDeployed', { u, p }, [...own, ...plotItems(st, p)]);   // Plot: each Plot card in p's resources triggers
  sweep(st);
}
/** Can this leader be deployed as a Pilot upgrade ("Deploy this leader as an upgrade on a friendly Vehicle unit without a Pilot on it")? */
const pilotDeploy = (st, u) => /as an upgrade on a friendly Vehicle/.test(data(st, u).epic || '');
/** The action abilities p can use now: [{ id, u, label, cost, run, can }]. */
export function listAbilities(st, p) {
  const g = G(st), out = [];
  const add = (u, entry, i) => out.push({ id: `${u}:${i}`, u, ...entry });
  for (const lead of leadersHome(st, p)) {   // Twin Suns: each of the two leaders on its own (CR 12.3.3)
    const c = card(st, lead);
    const epicCost = abilOf(st, lead).epicCost;   // "Action [C=3, Exhaust]: If you control 6 or more resources, deploy this leader" (Admiral Trench)
    // an action that deploys (epicCost) is not the once-a-game Epic Action: it can be used again after the leader comes back
    if ((epicCost || !c.eu) && canDeploy(st, lead, p)) add(lead, { label: `Deploy ${nameOf(st, lead)}${pilotDeploy(st, lead) ? ' as a unit' : ''}`, deploy: true, epic: !epicCost, cost: epicCost || {}, run: () => { if (!epicCost) c.eu = 1; deployLeader(st, lead, p); } }, 'e');
    // Jump to Lightspeed: "… choose one: Deploy this leader. Deploy this leader as an upgrade on a friendly Vehicle unit without a Pilot on it."
    if (!c.eu && pilotDeploy(st, lead) && canDeploy(st, lead, p) && units(st, p).some(h => canPilot(st, lead, h))) add(lead, { label: `Deploy ${nameOf(st, lead)} as a Pilot upgrade`, deploy: true, epic: true, cost: {}, run: () => {
      c.eu = 1;
      deployPilot(st, lead, pickUnit(st, p, `Deploy ${nameOf(st, lead)} as a Pilot on`, units(st, p).filter(x => canPilot(st, lead, x)), { hint: 'ally' }), p);
    } }, 'p');
    (abilOf(st, lead).action || []).forEach((e, i) => add(lead, e, i));
  }
  for (const u of units(st, p)) {
    if (!abilLost(st, u)) (abilOf(st, u).action || []).forEach((e, i) => add(u, e, i));
    for (const up of card(st, u).att) if (ctrlOf(st, up) === p) (abilOf(st, up).action || []).forEach((e, i) => add(up, e, i));   // a Pilot's or a leader upgrade's own actions
  }
  // actions other cards give a unit (Satine Kryze: every unit; Strategic Acumen: the attached unit)
  for (const u of units(st, p)) if (!(isLeader(st, u) && abilLost(st, u))) for (const s of sources(st)) { const ga = abilOf(st, s).giveAction; if (ga) (ga(st, s, u) || []).forEach((e, i) => add(u, e, `g${s}.${i}`)); }
  // "Any player may use this ability" (Mercenary Gunship)
  for (const u of opponents(st, p).flatMap(x => units(st, x))) if (!abilLost(st, u)) (abilOf(st, u).anyAction || []).forEach((e, i) => add(u, { ...e, any: true }, `a${i}`));
  const b = P(st, p).base, bc = card(st, b);
  const be = (REG.abil[idOf(st, b)] || {}).epic;
  // a base's epic action: a function, or { run, cost?, can? } (A Lawless Time: "Epic Action [C=1]: …")
  if (be && !bc.eu) add(b, { label: `${nameOf(st, b)}: epic action`, epic: true, cost: be.cost || {}, ...(be.can ? { can: be.can } : {}), run: be.run || be }, 'e');
  ((REG.abil[idOf(st, b)] || {}).action || []).forEach((e, i) => add(b, e, i));   // a base's action abilities (Legends of the Force)
  for (const up of bc.att) if (ctrlOf(st, up) === p) (abilOf(st, up).action || []).forEach((e, i) => add(up, e, i));   // an upgrade on the base (Fortify, Homeworlds)
  return out.filter(a => abilityUsable(st, p, a));
}
function abilityUsable(st, p, a) {
  const c = a.cost || {};
  const cc = card(st, a.u);
  if (c.exh && cc.x) return false;
  if (c.res && !canPay(st, p, halved(st, p, c.res))) return false;
  if (c.defeatFriendly && units(st, p).filter(x => x !== a.u).length === 0) return false;
  if (c.force && !forceWith(st, p)) return false;
  if (c.exhFriendly && !units(st, p).some(x => !card(st, x).x)) return false;
  if (c.discard && P(st, p).hand.length < c.discard) return false;   // discard N cards (Bail Organa: 2)
  if (c.dmgFriendly && !units(st, p).length) return false;
  if (c.round && cc.ur === G(st).round) return false;   // once each round
  if (a.can && !a.can(st, { me: a.u, p, ev: {} })) return false;
  return true;
}
function useAbility(st, p, id) {
  const a = listAbilities(st, p).find(x => x.id === id);
  if (!a) throw new Error('ability not usable');
  const c = a.cost || {};
  if (a.epic && a.u !== undefined && !a.deploy) card(st, a.u).eu = 1;
  if (c.exh) exhaust(st, a.u);
  if (c.res) pay(st, p, halved(st, p, c.res), { what: nameOf(st, a.u) });
  if (c.round) card(st, a.u).ur = G(st).round;
  if (c.baseDmg) damageBase(st, p, c.baseDmg);
  if (c.defeatSelf) defeat(st, a.u);
  if (c.defeatFriendly) { const t = pickUnit(st, p, 'Defeat a friendly unit', units(st, p).filter(x => x !== a.u), { hint: 'sac' }); defeat(st, t); }
  for (let k = 0; k < (c.discard || 0); k++) { const t = pickUnit(st, p, 'Discard a card from your hand', P(st, p).hand, { hint: 'worst' }); discardFromHand(st, p, t); }
  if (c.dmgFriendly) { const t = pickUnit(st, p, `Deal ${c.dmgFriendly} damage to a friendly unit`, units(st, p), { hint: 'sac' }); damage(st, t, c.dmgFriendly); }
  if (c.defeatUp && a.up !== undefined) { detach(st, a.up, 'disc'); say(st, `${nameOf(st, a.up)} is defeated`); }
  // "Action [defeat this upgrade]" (Homeworlds: Bacta Tank, Carbonite Chamber on a base)
  if (c.defeatThis) defeatUpgrade(st, { k: 'up', u: card(st, a.u).on, up: a.u });
  if (c.bounceSelf) bounce(st, a.u);
  if (c.exhFriendly) { const t = pickUnit(st, p, 'Exhaust a friendly unit', units(st, p).filter(x => !card(st, x).x), { hint: 'sac' }); exhaust(st, t); }
  say(st, `${seatName(st, p)} uses ${nameOf(st, a.u)}: ${a.label}`);
  // a Force cost: "when you use the Force" waits for the ability (CR 7.6.8)
  as(st, a.u, p, () => { if (c.force) useForce(st, p); runStep(lcg(st), () => idOf(st, a.u), () => a.run(st, { me: a.u, p, ev: {} })); });
  sweep(st);
}

// ---------------------------------------------------------------------------------------------
// The flow: setup, rounds, phases
// ---------------------------------------------------------------------------------------------
function makeDeck(st, p, spec) {
  const g = G(st);
  // a drafted or sealed deck comes ready made (formats.js)
  const d = typeof spec === 'object' && spec ? spec : deckFor(spec, g.ts ? { format: 'twinSuns' } : g.premier ? { format: 'premier' } : {});
  const pz = g.P[p];
  const lead = newCard(st, d.leader, p); setDown(st, lead, p, 'lead'); pz.lead = lead; pz.ldr = lead;
  // Twin Suns: the second leader goes into play below the base too, leader side up (CR 12.4.1A)
  if (g.ts && d.leader2) { const l2 = newCard(st, d.leader2, p); setDown(st, l2, p, 'lead'); pz.lead2 = l2; pz.ldr2 = l2; }
  const base = newCard(st, d.base, p); setDown(st, base, p, 'base'); pz.base = base;
  for (const [id, n] of Object.entries(d.deck)) for (let k = 0; k < n; k++) pz.deck.push(newCard(st, id, p));
  shuffleDeck(st, p);
}
/** A board before any deck is on it (also between the games of a Trilogy match). */
function blank(n) {
  const zs = () => Array(n).fill(0);
  return {
    ...S.initState({}, n, ['deck', 'hand', 'disc', 'res', 'ground', 'space']), nextUid: 1, fx: [], ph: null, round: 0, phase: 'setup', step: 'first',
    act: null, init: 0, passed: zs(), prevPass: 0, claimed: 0, pend: null, ask: null, mull: 0, winner: -1, peek: zs().map(() => []), evRound: zs(), lastAttacker: -1, force: zs(),
  };
}
function setup(st, rng) {
  const options = st.options || {};
  const n = Math.max(2, Math.min(4, (st.seats || []).length || 2));
  st.g = blank(n);
  const g = st.g;

  // the Premier card pool (rotation and suspensions) has its own deck rows, pdeck0…pdeck3; otherwise any set (Eternal)
  const premier = options.pool === 'premier', keys = premier ? PREMIER_KEYS : SAMPLE_KEYS;
  const pick = v => v === 'random' ? keys[Math.floor(rng() * keys.length)] : v;
  // Twin Suns (CR 12): three or four players, two leaders each, the blast and plan counters beside the initiative
  if (n > 2) { g.streak = []; if (options.format === 'twinSuns') { g.ts = 1; g.blast = -1; g.plan = -1; } }
  g.ph = newPh(st);
  if (premier && !g.ts) g.premier = 1;
  // Twin Suns decks come from their own lobby rows (ts0…ts3); 'random' is one of the format's sample decks
  const tsPick = v => (v === 'random' ? TS_SAMPLE_KEYS[Math.floor(rng() * TS_SAMPLE_KEYS.length)] : v);
  if (options.mode === 'draft' || options.mode === 'sealed') {
    // limited play (CR 10): the packs are opened and the decks built in the first move
    delete g.premier; delete g.ts;
    g.pre = { mode: options.mode, set: LIMITED_SETS.includes(options.set) ? options.set : LIMITED_SETS[0] };
  } else if (n === 2 && options.match === 'trilogy') {
    g.tri = { game: 0, wins: [0, 0], out: [[], []], banned: [-1, -1], cur: [-1, -1], next: -1, decks: [0, 1].map(p => [0, 1, 2].map(i => pick(options[`tri${p}${i}`] ?? TRIO[p][i]))) };
  } else for (let p = 0; p < n; p++) makeDeck(st, p, g.ts && options[`ts${p}`] !== undefined ? tsPick(options[`ts${p}`]) : pick(options[`${g.premier ? 'p' : ''}deck${p}`] ?? (g.premier ? PREMIER_KEYS[p] : undefined)));
  make(st, { t: '_start' });
}

/** Make a move, or answer its question: core.js runMove. */
const make = (st, a) => runMove(st, a, root => {
  delete G(st).no;
  try { exec(st, root); settle(st); } catch (e) { if (!(e instanceof End)) throw e; finishGame(st); }
}, {
  shown: (v, id) => faceUpSomewhere(st, id),
  stuck: () => G(st).phase !== 'over' && [].concat(toMove(st) ?? []).length === 0,
  refuse: (v, { v: root }) => refuse(st, root),
});
/** A move nothing could carry out (../common/cards/lcg/safety.js) is not offered again until another is made (g.no), if there is another. */
function refuse(st, root) {
  if (root.t === '_start') return false;
  G(st).no = [...(G(st).no || []), key(root)];
  return legalActions(st, root.seat).length > 0;
}
function finishGame(st) {
  const g = G(st);
  if (g.P.length > 2) {
    // three or more players (CR 12.7): the player(s) with the most HP left on their base win; tied players share it
    const left = players(st);
    const hp = p => Math.max(0, baseLeft(st, p));
    const best = left.length ? Math.max(...left.map(hp)) : 0;
    g.winners = g.won !== undefined ? [g.won] : left.filter(p => hp(p) === best);
    g.phase = 'over'; g.step = 'over'; g.ask = null;
    g.winner = g.winners.length === 1 ? g.winners[0] : -1;
    g.draw = g.winners.length !== 1;
    say(st, g.winners.length ? `${g.winners.map(x => seatName(st, x)).join(' and ')} ${g.winners.length === 1 ? 'wins' : 'share the victory'}` : 'Every base fell: nobody wins');
    return;
  }
  const dead = g.lost !== undefined ? [g.lost] : [0, 1].filter(p => baseLeft(st, p) <= 0);
  g.phase = 'over'; g.step = 'over'; g.ask = null;
  g.winner = dead.length === 2 ? -1 : other(st, dead[0]);
  g.draw = dead.length === 2;
  if (g.tri) trilogyGameOver(st);
}
/** A Trilogy game ended: the winning deck is put aside (a draw is replayed); the first to two games wins the match. */
function trilogyGameOver(st) {
  const g = G(st), tri = g.tri, w = g.winner;
  if (w >= 0) { tri.wins[w]++; tri.out[w].push(tri.cur[w]); }
  say(st, w >= 0 ? `${seatName(st, w)} wins game ${tri.game} (${tri.wins[0]}–${tri.wins[1]})` : `Game ${tri.game} is a draw: it is played again with the same decks`);
  if (w >= 0 && tri.wins[w] === 2) return;
  tri.drawn = w < 0 ? 1 : 0;
  tri.next = w >= 0 ? other(st, w) : 0;   // the loser chooses their deck
  g.phase = 'setup'; g.step = 'between'; g.winner = -1; g.draw = false; delete g.lost; delete g.won;
}

function exec(st, a) {
  const g = G(st);
  const p = a.seat;
  // "its controller's next action must be an attack with that unit" (Give In to Your Anger) lasts one action
  if (['play', 'attack', 'ability', 'init', 'pass', 'counter'].includes(a.t)) dropFx(st, f => f.k === 'mustAttack' && f.p === p);
  // the action in progress (Secrets of Power): "your first action" (Confidence in Victory) counts ph.acts; "an opponent
  // attacked your base during their previous action" (Fully Armed and Operational) reads ph.lastAct[q].base
  const counted = g.step === 'act' && ['play', 'attack', 'ability', 'init', 'pass', 'counter'].includes(a.t);
  if (counted) g.cur = { p, base: false };
  execAction(st, a, p);
  if (counted && G(st).ph) { const h = G(st).ph; h.acts = h.acts || zeros(st); h.lastAct = h.lastAct || zeros(st).map(() => null); h.acts[p]++; h.lastAct[p] = G(st).cur; }
  G(st).cur = null;
}
function execAction(st, a, p) {
  const g = G(st);
  switch (a.t) {
    case 'game': {   // the next game of a Trilogy match: a fresh board, then the decks chosen for it
      const tri = g.tri, premier = g.premier;
      tri.cur = [0, 1].map(q => (tri.drawn ? tri.cur[q] : q === p ? a.d : deckLeft(tri, q)[0]));
      tri.game++; tri.drawn = 0; tri.next = -1;
      for (const k of Object.keys(g)) if (k !== 'pend' && k !== 'ask') delete g[k];
      const { pend, ask, ...fresh } = blank(2);
      Object.assign(g, fresh, { tri, ...(premier ? { premier } : {}) });
      g.ph = newPh(st);
      say(st, `— Game ${tri.game} of the Trilogy match —`);
      for (const q of [0, 1]) { say(st, `${seatName(st, q)} plays ${deckName(tri.decks[q][tri.cur[q]])}`); makeDeck(st, q, tri.decks[q][tri.cur[q]]); }
    }
    // falls through: the new game starts like any other
    case '_start': {
      if (g.pre) { limited(st).forEach((d, q) => makeDeck(st, q, d)); delete g.pre; }
      else if (g.tri && !g.tri.game) { trilogyStart(st); for (const q of [0, 1]) makeDeck(st, q, g.tri.decks[q][g.tri.cur[q]]); }
      const n = g.P.length;
      const w = Math.floor(rnd(st) * n);
      if (n === 2) {
        const who = choose(st, w, 'You won the flip. Who takes the initiative?', [['me', 'I do'], ['opp', 'My opponent']]);
        g.init = who === 'sme' ? w : other(st, w);
      } else {
        const who = choose(st, w, 'You were chosen at random. Who takes the initiative?', clockwise(st, w).map(q => [String(q), q === w ? 'I do' : seatName(st, q)]));
        g.init = Number(who.slice(1));
      }
      say(st, `${seatName(st, w)} wins the flip; ${seatName(st, g.init)} takes the initiative`);
      for (const q of n === 2 ? [g.init, other(st, g.init)] : clockwise(st, g.init)) draw(st, q, startHand(st, q));
      g.step = 'mull'; g.mull = g.init;
      break;
    }
    case 'mull': {
      if (a.yes) {
        const z = P(st, p);
        for (const u of z.hand.slice()) moveTo(st, u, 'deck');
        shuffleDeck(st, p); draw(st, p, startHand(st, p));
        say(st, `${seatName(st, p)} takes a mulligan`);
      }
      // each player in turn, clockwise from the initiative player (CR 11.2.1)
      const seq = order(st), i = seq.indexOf(p);
      if (i < seq.length - 1) g.mull = seq[i + 1]; else { g.step = 'res'; g.mull = -1; }
      break;
    }
    case 'res': {
      if (g.step === 'res') {
        addResource(st, p, a.card, { ready: true });
        if (players(st).every(q => P(st, q).res.length >= 2)) startRound(st);
      } else {   // regroup: 0 or 1
        if (a.card !== undefined) { addResource(st, p, a.card); say(st, `${seatName(st, p)} resources a card`); } else say(st, `${seatName(st, p)} does not resource a card`);
        if (g.P.length === 2) { if (p === g.init) g.rseat = other(st, p); else endRegroup(st); } else {
          const seq = order(st), i = seq.indexOf(p);
          if (i >= 0 && i < seq.length - 1) g.rseat = seq[i + 1]; else endRegroup(st);
        }
      }
      break;
    }
    case 'play': { acted(st); const f = discPlay(st, p, a.card); playCard(st, p, a.card, { to: a.to, alt: a.alt, smug: a.smug, ...(a.pilot ? { pilot: 1 } : {}), ...(f || {}) }); rotate(st); break; }
    case 'attack': acted(st); doAttack(st, a.unit, targetOf(a.target), {}); rotate(st); break;
    case 'ability': acted(st); useAbility(st, p, a.id); rotate(st); break;
    case 'counter': {   // Twin Suns: take an available counter (CR 12.5); the player passes for the rest of the phase
      g.passed[p] = 1; g.streak.push(p);
      if (a.c === 'init') { g.init = p; g.claimed = 1; say(st, `${seatName(st, p)} takes the initiative counter`); emit(st, 'takeInit', { p }); }
      else if (a.c === 'blast') { g.blast = p; say(st, `${seatName(st, p)} takes the blast counter: 1 damage to each opponent's base`); for (const q of opponents(st, p)) damageBase(st, q, 1, { by: p }); }
      else {
        g.plan = p; say(st, `${seatName(st, p)} takes the plan counter: draw a card, then put a card from their hand on the bottom of their deck`);
        draw(st, p, 1);
        const u = pickUnit(st, p, 'Plan counter: put a card from your hand on the bottom of your deck', P(st, p).hand, { hint: 'worst' });
        if (u !== null) { putOnBottom(st, u); say(st, `${seatName(st, p)} puts a card on the bottom of their deck`); }
      }
      sweep(st);
      advance(st, p);
      break;
    }
    case 'init': if (g.P.length > 2) {   // three or more players: taking the initiative counts as a pass (CR 11.2.4)
      g.init = p; g.claimed = 1; g.passed[p] = 1; g.streak.push(p);
      say(st, `${seatName(st, p)} takes the initiative`);
      emit(st, 'takeInit', { p });
      sweep(st);
      advance(st, p);
      break;
    } else {
      const after = g.prevPass;   // right after the opponent passed: the phase ends (CR 1.15.5c)
      g.init = p; g.claimed = 1; g.passed[p] = 1; g.prevPass = 0;
      say(st, `${seatName(st, p)} takes the initiative`);
      emit(st, 'takeInit', { p });
      sweep(st);
      if (g.passed[other(st, p)] || after) endAction(st); else g.act = other(st, p);
      break;
    }
    case 'pass': {
      say(st, `${seatName(st, p)} passes`);
      if (g.P.length > 2) { if (!g.streak.includes(p)) g.streak.push(p); advance(st, p); break; }
      if (g.prevPass) { g.passed = [1, 1]; endAction(st); } else if (g.passed[other(st, p)]) { g.passed[p] = 1; endAction(st); } else { g.prevPass = 1; g.act = other(st, p); }
      break;
    }
    default: throw new Error(`unknown action ${a.t}`);
  }
}
/** The starting hand: 6, more or less as the base or the leader says ("Draw 1 less card in your starting hand": REG startHand; a leader's lead.startHand). */
const startHand = (st, p) => 6 + ((REG.abil[idOf(st, P(st, p).base)] || {}).startHand || 0) + ((((REG.abil[idOf(st, P(st, p).ldr)] || {}).lead) || {}).startHand || 0);   // a leader too (Luke Skywalker, Icons 2027)
/** A base that says "You can't take a mulligan" (Nabat Village). */
export const noMulligan = (st, p) => !!(REG.abil[idOf(st, P(st, p).base)] || {}).noMull;
/** "Take an extra action after this one" (Kazuda Xiono): p acts again once the action in progress ends. */
export const extraAction = (st, p) => { G(st).extra = p + 1; };
function rotate(st) {
  const g = G(st), me = g.act;
  if (g.P.length > 2) { sweep(st); if (g.step !== 'act') return; if (g.extra === me + 1 && !isOut(st, me)) { g.extra = 0; say(st, `${seatName(st, me)} takes an extra action`); return; } g.extra = 0; advance(st, me); return; }
  const opp = other(st, me);
  sweep(st);
  if (g.step !== 'act') return;
  if (g.extra === me + 1) { g.extra = 0; say(st, `${seatName(st, me)} takes an extra action`); return; }
  if (!g.passed[opp]) g.act = opp; else if (g.passed[me]) endAction(st);
}
/** An action other than a pass: two players, no pass right before it; more, the run of passes starts again. */
function acted(st) { const g = G(st); g.prevPass = 0; if (g.streak) g.streak = []; }
/**
 * Three or more players (CR 11.2.3–4, 12.6): the phase ends once every player still in has passed in a row (a player who
 * took a counter or the initiative passes every turn after that). Otherwise the next player clockwise who can still act.
 */
function advance(st, me) {
  const g = G(st);
  if (g.step !== 'act') return;
  const live = players(st);
  if (live.every(q => g.passed[q] || g.streak.includes(q))) { endAction(st); return; }
  const next = clockwise(st, me).filter(q => q !== me).concat(isOut(st, me) ? [] : [me]).find(q => !g.passed[q]);
  g.act = next;
}
/** Twin Suns: the counters not taken this round (CR 12.5): 'init', 'blast', 'plan'. */
export const availableCounters = st => { const g = G(st); return g.ts ? [...(g.claimed ? [] : ['init']), ...(g.blast >= 0 ? [] : ['blast']), ...(g.plan >= 0 ? [] : ['plan'])] : []; };
/** The players in turn order: the initiative player first, then clockwise. */
const order = st => { const g = G(st); return g.P.length === 2 ? [g.init, other(st, g.init)] : clockwise(st, firstSeat(st)); };
/** Who holds the initiative, or (its holder was eliminated and nobody has taken it since) the next player clockwise. */
const firstSeat = st => { const g = G(st); return g.init >= 0 && !isOut(st, g.init) ? g.init : clockwise(st, g.initWas ?? 0)[0]; };
function settle(st) {
  const g = G(st);
  sweep(st);
  checkOver(st);
}
function startRound(st) {
  const g = G(st);
  g.round++; g.phase = 'action'; g.step = 'act';
  if (g.P.length > 2) { g.init = firstSeat(st); g.streak = []; }
  g.passed = zeros(st); g.prevPass = 0; g.claimed = 0; g.act = g.init; g.ph = newPh(st); g.peek = g.P.map(() => []);
  say(st, `— Round ${g.round}: action phase —`);
  for (const q of order(st)) {   // delayed: "at the start of the next action phase, defeat a resource"
    const fs = dropFx(st, f => f.k === 'defeatRes' && f.p === q);
    for (const f of fs) { const r = P(st, q).res; if (r.length) { const u = pickUnit(st, q, 'Defeat a resource', r, { hint: 'res' }); moveTo(st, u, 'disc'); say(st, `${seatName(st, q)} defeats a resource`); } }
  }
  // delayed: "at the start of the next action phase" (The Eye of Aldhani): { k: 'atAction', p, name } → REG.delayed[name](st, f)
  emit(st, 'phaseStart', { round: g.round }, delayedItems(st, dropFx(st, f => f.k === 'atAction')));
  sweep(st);
}
const DELAYED_LABEL = {
  ash200: 'its owner takes control of', lawMaz: 'Maz Kanata puts on the bottom of its owner\'s deck', lawSalvaged: 'defeat the upgrade',
  eyeOfAldhani: 'The Eye of Aldhani', arrest: 'release the captive', zorii: 'Zorii Bliss: discard a card', jetpack: 'the Jetpack\'s Shield is defeated on',
  defeatIt: 'defeat', sundariPalace: 'Sundari Palace',
};
/**
 * Delayed effects that fall due together, as trigger-window items: their players order them among themselves and with
 * the triggered abilities of the same moment (CR 7.7.4.E). Each is the player's whose card created it (f.p).
 */
function delayedItems(st, list) {
  return list.map((f, i) => {
    const [label, run] = f.k === 'loseAtRegroup' ? ['Final Showdown: you lose the game', () => loseGame(st, f)]
      : f.k === 'winAtRegroup' ? [`Confidence in Victory: the ${f.arena} arena`, () => winByArena(st, f)]
      : f.k === 'defeatAtRegroup' ? [`defeat ${nameOf(st, f.u)}`, () => { if (isUnit(st, f.u)) defeat(st, f.u); }]
      : f.k === 'bounceAtRegroup' || f.k === 'bounceAtEnd' ? [`return ${nameOf(st, f.u)} to its owner's hand`, () => { if (isUnit(st, f.u)) bounce(st, f.u); }]
      : [DELAYED_LABEL[f.name] + (f.u === undefined || ['lawSalvaged', 'arrest'].includes(f.name) ? '' : ` ${nameOf(st, f.u)}`), () => { if (REG.delayed[f.name]) REG.delayed[f.name](st, f); }];
    return { seat: f.p, src: f.u, key: `due:${f.k}:${f.name || ''}:${f.u ?? ''}:${i}`, label, run: () => asActor(st, f.p, run) };
  });
}
function loseGame(st, f) {
  const g = G(st);
  say(st, `${seatName(st, f.p)} loses the game (Final Showdown)`);
  if (g.P.length === 2) { g.lost = f.p; throw new End(); }
  eliminate(st, f.p);
  if (players(st).length <= 1) throw new End();
}
// Confidence in Victory: "if you are the only player who controls units in that arena, you win the game"
function winByArena(st, f) {
  const g = G(st), z = f.arena;
  if (isOut(st, f.p) || !P(st, f.p)[z].length || opponents(st, f.p).some(q => P(st, q)[z].length)) return;
  if (g.P.length > 2) g.won = f.p; else g.lost = other(st, f.p);
  g.wonBy = 'Confidence in Victory';
  say(st, `${seatName(st, f.p)} is the only player with units in the ${z} arena and wins the game (Confidence in Victory)`);
  throw new End();
}
function endAction(st) {
  const g = G(st);
  // end of the action phase: "this phase" effects expire, delayed ones fire
  for (const f of fxAll(st, 'controlBack')) if (isUnit(st, f.u)) shift(st, f.u, zoneOf(st, f.u), f.p);
  dropFx(st, f => f.k === 'controlBack');
  expireFx(st, 'phase');
  // a player was eliminated: the game ends with the phase (CR 12.7.1), after "this phase" effects expire (12.7.2)
  if (g.endAfterPhase) throw new End();
  startRegroup(st);
}
/** The regroup phase: its start (delayed effects, "when the regroup phase starts"), then draw 2 each and resource. */
function startRegroup(st) {
  const g = G(st);
  g.step = 'regroupStart';
  g.phase = 'regroup';
  say(st, '— Regroup phase —');
  // "At the start of the regroup phase": a player who played Final Showdown loses; then delayed effects (fx k 'atRegroup',
  // REG.delayed[name](st, f)) and triggered abilities (when ev 'regroupStart')
  // Twin Suns: the blast and plan counters go back to the middle (CR 12.5.5)
  if (g.ts) { g.blast = -1; g.plan = -1; }
  const due = ['loseAtRegroup', 'winAtRegroup', 'atRegroup', 'defeatAtRegroup', 'bounceAtEnd', 'bounceAtRegroup'];
  const items = delayedItems(st, due.flatMap(k => dropFx(st, f => f.k === k)));
  sweep(st);
  emit(st, 'regroupStart', { round: g.round }, items);   // "when the regroup phase starts (before drawing cards)": Vergence Temple, Dume
  sweep(st);
  // "Draw 1 more card during the regroup phase" (Admiral Holdo, Icons 2027): regroupDraw on a friendly unit
  for (const q of order(st)) draw(st, q, 2 + units(st, q).filter(u => !abilLost(st, u)).reduce((n, u) => n + (abilOf(st, u).regroupDraw || 0), 0));
  g.step = 'res'; g.step = 'rres'; g.rseat = order(st)[0];
}
/**
 * "Each opponent can't ready more than 1 ground unit and 1 space unit during the regroup phase" (Count Dooku, Silver-Tongued,
 * Icons 2027: limitReady on an enemy unit): q picks which exhausted unit of each arena readies; returns the ones that stay.
 */
function limitedReady(st, q) {
  if (!opponents(st, q).some(o => units(st, o).some(s => !abilLost(st, s) && abilOf(st, s).limitReady))) return [];
  const held = [];
  for (const z of ['ground', 'space']) {
    const ex = P(st, q)[z].filter(u => card(st, u).x && !cantReady(st, u) && !(!abilLost(st, u) && abilOf(st, u).noReadyIf && abilOf(st, u).noReadyIf(st, u)) && !hasFx(st, u, 'noRegroupReady'));
    if (ex.length < 2) continue;
    const keep = pickUnit(st, q, `Count Dooku: you can ready only 1 ${z} unit. Which one?`, ex, { hint: 'ally' });
    held.push(...ex.filter(u => u !== keep));
  }
  if (held.length) say(st, `${seatName(st, q)} readies only 1 ground and 1 space unit (Count Dooku)`);
  return held;
}
function endRegroup(st) {
  const g = G(st);
  g.step = 'readying';
  // "when you ready cards in the regroup phase" (Millennium Falcon) resolves as the step begins, before anything readies
  for (const q of order(st)) emit(st, 'regroupReady', { p: q });
  // ready everything: cards that do not ready are kept
  const readied = [];
  for (const q of order(st)) {
    const held = limitedReady(st, q);
    for (const u of [...P(st, q).res, ...units(st, q), ...leadersHome(st, q)]) {
      if (cantReady(st, u) || held.includes(u)) continue;
      if (isUnit(st, u) && !abilLost(st, u) && abilOf(st, u).noReadyIf && abilOf(st, u).noReadyIf(st, u)) continue;   // Rampart
      if (hasFx(st, u, 'noRegroupReady')) continue;   // "doesn't ready during the next regroup phase" (Dryden Vos)
      if (isUnit(st, u) && card(st, u).x) readied.push(u);
      card(st, u).x = 0;
    }
  }
  for (const u of readied) if (isUnit(st, u)) emit(st, 'readied', { u, regroup: true });   // "when attached unit readies" (In Debt to Crimson Dawn)
  expireFx(st, 'round');
  sweep(st);
  if (g.endAfterPhase) throw new End();   // a player was eliminated during the regroup phase (CR 12.7.1)
  // "There is an additional regroup phase after the first regroup phase each round" (Max Rebo): once a round, however many
  if (g.extraRegroup !== g.round && sources(st).some(s => isUnit(st, s) && !abilLost(st, s) && abilOf(st, s).extraRegroup)) {
    g.extraRegroup = g.round; g.ph = newPh(st);
    say(st, '— An additional regroup phase (Max Rebo) —');
    startRegroup(st);
    return;
  }
  startRound(st);
}

// ---------------------------------------------------------------------------------------------
// The table's hooks
// ---------------------------------------------------------------------------------------------
function toMove(st) {
  const g = st.g;
  if (!g || g.phase === 'over') return null;
  if (g.ask) return g.ask.seat;
  if (g.step === 'between') return g.tri.next;
  if (g.step === 'mull') return g.mull;
  if (g.step === 'res') return g.P.map((z, p) => p).filter(p => !isOut(st, p) && g.P[p].res.length < 2);
  if (g.step === 'rres') return g.rseat;
  if (g.step === 'act') return g.act;
  return null;
}
function legalActions(st, seat) {
  const all = allActions(st, seat), { no } = st.g;
  return no && !st.g.ask ? all.filter(a => !no.includes(key(a))) : all;
}
function allActions(st, seat) {
  const g = st.g;
  const mv = toMove(st);
  const who = Array.isArray(mv) ? mv : mv == null ? [] : [mv];
  if (!who.includes(seat)) return [];
  if (g.ask) return answers(g.ask, { limit: Infinity }).map(v => ({ t: 'ans', seat, v }));
  const out = [];
  if (g.step === 'between') return g.tri.drawn ? [{ t: 'game', seat }] : deckLeft(g.tri, seat).map(d => ({ t: 'game', seat, d }));
  if (g.step === 'mull') return noMulligan(st, seat) ? [{ t: 'mull', seat, yes: false }] : [{ t: 'mull', seat, yes: false }, { t: 'mull', seat, yes: true }];
  if (g.step === 'res') return P(st, seat).hand.map(u => ({ t: 'res', seat, card: u }));
  if (g.step === 'rres') return [{ t: 'res', seat }, ...P(st, seat).hand.map(u => ({ t: 'res', seat, card: u }))];
  if (g.step !== 'act') return [];
  const p = seat;
  // Give In to Your Anger: this action must be an attack with that unit (on a unit if it can), if able
  const must = fxAll(st, 'mustAttack').find(f => f.p === p && isUnit(st, f.u) && ctrlOf(st, f.u) === p && canAttack(st, f.u));
  if (must) { const ts = attackTargets(st, must.u), us = ts.filter(t => !isBaseT(t)); return (us.length ? us : ts).map(t => ({ t: 'attack', seat, unit: must.u, target: isBaseT(t) ? t : String(t) })); }
  // Smuggle: a resource played for its smuggle cost
  for (const u of P(st, p).res) smuggleOpts(st, p, u).forEach((sm, i) => {
    const o = { smug: i + 1 };
    if (data(st, u).t === 'upgrade') { for (const h of upgradeHosts(st, p, u)) if (canPlay(st, p, u, { ...o, to: h })) out.push({ t: 'play', seat, card: u, ...o, to: h }); } else if (canPlay(st, p, u, o)) out.push({ t: 'play', seat, card: u, ...o });
  });
  for (const u of P(st, p).hand) {
    const d = data(st, u);
    if (d.t === 'upgrade') { for (const h of upgradeHosts(st, p, u)) if (canPlay(st, p, u, { to: h })) out.push({ t: 'play', seat, card: u, to: h }); } else if (canPlay(st, p, u)) out.push({ t: 'play', seat, card: u });
    const alt = abilOf(st, u).altCost;
    if (alt && (d.t === 'event' || d.t === 'unit')) for (const a of P(st, p).hand.filter(x => x !== u && alt(st, x))) out.push({ t: 'play', seat, card: u, alt: a });
    // Piloting (Jump to Lightspeed): the unit as an upgrade on a friendly Vehicle without a Pilot, for its Piloting cost
    if (d.t === 'unit' && pilotingCost(st, u) !== null) for (const h of units(st, p).filter(x => canPilot(st, u, x))) if (canPlay(st, p, u, { pilot: 1, to: h })) out.push({ t: 'play', seat, card: u, to: h, pilot: 1 });
  }
  // cards an ability lets you play from your discard pile (Aid from the Innocent, Second Chance) or that say so (Brutal Traditions);
  // the opponent's discard pile only through a lasting effect naming p (Stolen AT-Hauler, Obi-Wan Kenobi)
  for (const u of [...P(st, p).disc, ...(g.P.length === 2 ? [other(st, p)] : opponents(st, p)).flatMap(q => P(st, q).disc)]) {
    const o = discPlay(st, p, u); if (!o) continue;
    if (data(st, u).t === 'upgrade') { for (const h of upgradeHosts(st, p, u)) if (canPlay(st, p, u, { ...o, to: h })) out.push({ t: 'play', seat, card: u, to: h }); } else if (canPlay(st, p, u, o)) out.push({ t: 'play', seat, card: u });
  }
  for (const u of units(st, p)) if (canAttack(st, u)) for (const t of attackTargets(st, u)) out.push({ t: 'attack', seat, unit: u, target: isBaseT(t) ? t : String(t) });
  for (const a of listAbilities(st, p)) out.push({ t: 'ability', seat, id: a.id });
  if (g.ts) {
    // Twin Suns (CR 12.6.1): take an available counter instead of the initiative; pass only when none is left
    const free = availableCounters(st);
    for (const c of free) out.push({ t: 'counter', seat, c });
    if (!free.length) out.push({ t: 'pass', seat });
    return out;
  }
  if (!g.claimed) out.push({ t: 'init', seat });
  out.push({ t: 'pass', seat });
  return out;
}
const key = a => JSON.stringify(Object.keys(a).sort().map(k => [k, String(a[k])]));
function isLegal(st, a) {
  const g = st.g;
  if (g.ask && a.t !== 'ans') return 'Answer the question first';
  if (!g.ask && a.t === 'ans') return 'Nothing to answer';
  if (g.ask) { return isLegalAnswer(lcg(st), a); }
  const legal = legalActions(st, a.seat);
  const k = key(a);
  return legal.some(x => key(x) === k) || 'Not a legal move';
}
/**
 * Everything hidden from `seat`: both decks in order, the other seat's hand and face-down resources, the cards it knows
 * (common/lib/known.js) and the cards it has looked at. A move that changes any of it showed that seat something, so it
 * cannot be taken back (canUndo). Random draws and shuffles are already blocked by the engine.
 */
const hiddenSig = (g, seat) => JSON.stringify([g.P.map(z => z.deck), g.P.filter((z, q) => q !== seat).map(z => [z.hand, z.res]), g.known && g.known[seat], g.peek[seat]]);
const whereOf = st => u => (zoneOf(st, u) === 'hand' ? `hand:${ownerOf(st, u)}` : '');
function apply(st, a, rng) {
  const before = st.g && st.g.P && a.seat !== undefined && a.seat >= 0 ? hiddenSig(st.g, a.seat) : null;
  const pre = st.g && (st.g.pre || st.g.step === 'between');
  applyMove(st, a, rng);
  if (st.g.known) refresh(st.g, whereOf(st));
  // a draft pick, or a Trilogy choice, has shown what comes next: never taken back
  st.showed = !!pre || !!(st.g.pre || (st.g.tri && st.g.ask)) || before === null || hiddenSig(st.g, a.seat) !== before;
}
function applyMove(st, a, rng) {
  // the numbers come from st.rng (core.js rnd): one call of the engine's rng tells it that this move drew
  if (make(st, a)) { const at = st.rng; rng(); st.rng = at; }
}
/** The deck rows of a single constructed game. */
const plain = o => o.mode !== 'draft' && o.mode !== 'sealed' && o.match !== 'trilogy';
const rules = {
  id: 'starWarsUnlimited',
  name: 'Star Wars: Unlimited',
  minPlayers: 2,
  maxPlayers: 4,
  options: [
    // three or four players: Premier rules for more players (CR 11) or Twin Suns (CR 12); two players always play Premier
    { key: 'format', label: 'Format', hint: 'Which rules three or four players use; two players always play Premier', default: 'premier', players: [3, 4], choices: [
      { value: 'premier', title: 'Premier', detail: 'The usual decks (one leader, 50 or more cards), every player against every other (Comprehensive Rules 11).', icon: '⚔', hint: 'Premier rules for three or four players: one leader, 50-card decks, take the initiative or pass.' },
      { value: 'twinSuns', title: 'Twin Suns', detail: 'Two leaders each, 80 different cards, and the Blast, Plan and Initiative counters (Comprehensive Rules 12).', icon: '☀', hint: 'Twin Suns: two leaders, 80-card singleton decks, three counters to take; the most base HP left when someone falls wins.' },
    ] },
    { key: 'mode', label: 'Decks', hint: 'Where the decks come from', default: 'constructed', when: o => o.format !== 'twinSuns', choices: [
      { value: 'constructed', title: 'Constructed', detail: 'Built-in and saved decks.', icon: '🗂️', hint: 'Play with decks made before the game.' },
      { value: 'draft', title: 'Booster draft', detail: 'Draft a leader, then three packs, and build from your picks (Comprehensive Rules 10).', icon: '🔁', hint: 'Each player drafts from booster packs, then builds a deck of 30 or more cards.' },
      { value: 'sealed', title: 'Sealed', detail: 'Six packs each; build from what you open (Comprehensive Rules 10).', icon: '📦', hint: 'Each player opens six booster packs and builds a deck of 30 or more cards.' },
    ] },
    { key: 'set', label: 'Booster set', hint: 'Which set the packs come from', default: LIMITED_SETS[0], when: o => o.format !== 'twinSuns' && (o.mode === 'draft' || o.mode === 'sealed'), choices: LIMITED_SETS.map(k => ({ value: k, img: `boxes/${k}.jpg`, title: SETS.find(x => x[0] === k)[1], detail: `Booster packs of ${SETS.find(x => x[0] === k)[1]}.`, icon: '📦', hint: `Open ${SETS.find(x => x[0] === k)[1]} packs.` })) },
    { key: 'match', label: 'Match', hint: 'One game, or a Trilogy match of up to three', default: 'single', players: [2], when: o => o.mode !== 'draft' && o.mode !== 'sealed', choices: [
      { value: 'single', title: 'One game', detail: 'A single game.', icon: '1', hint: 'One game.' },
      { value: 'trilogy', title: 'Trilogy', detail: 'Three decks each, one ban each, best of three; a winning deck is put aside (Comprehensive Rules 9.3).', icon: '🎬', hint: 'Bring three decks, ban one of the opponent\'s, and win two games with two different decks.' },
    ] },
    ...[0, 1].flatMap(n => [0, 1, 2].map(i => ({ key: `tri${n}${i}`, hint: `Seat ${n + 1}'s Trilogy deck ${i + 1}`, default: TRIO[n][i], players: [2], when: o => o.match === 'trilogy' && o.mode !== 'draft' && o.mode !== 'sealed', choices: [...DECK_TILES.map(t => ({ ...t, title: `Seat ${n + 1}, deck ${i + 1}: ${t.title}` })), { value: 'random', title: `Seat ${n + 1}, deck ${i + 1}: a random sample deck`, detail: 'One of the sample decks, drawn when the game starts.', icon: '🎲', hint: 'A sample deck chosen at random.' }] }))),
    { key: 'pool', label: 'Cards allowed', hint: 'Which sets and cards the decks may use', default: 'eternal', when: o => o.format !== 'twinSuns' && o.mode !== 'draft' && o.mode !== 'sealed', choices: [
      { value: 'eternal', title: 'Eternal', detail: 'Every set, with every built-in and saved deck.', icon: '♾', hint: 'Eternal: cards from every set; only Data Vault is suspended.' },
      { value: 'premier', title: 'Premier', detail: 'The current sets only, without suspended cards.', icon: '📅', hint: 'Premier: rotated sets and suspended cards are out, so only legal decks are offered.' },
    ] },
    ...[0, 1, 2, 3].map(n => ({ key: `deck${n}`, hint: `Seat ${n + 1}'s sample deck: its leader, base and cards`, default: ['luke', 'vader', 'sabine', 'tarkin'][n], ...(n > 1 ? { players: n > 2 ? [4] : [3, 4] } : {}), when: o => o.format !== 'twinSuns' && o.pool !== 'premier' && plain(o), choices: [...DECK_TILES.map(t => ({ ...t, title: `Seat ${n + 1}: ${t.title}` })), { value: 'random', title: `Seat ${n + 1}: a random sample deck`, detail: 'One of the sample decks, drawn when the game starts.', icon: '🎲', hint: 'A sample deck chosen at random.' }] })),
    ...[0, 1, 2, 3].map(n => ({ key: `pdeck${n}`, hint: `Seat ${n + 1}'s Premier-legal deck: its leader, base and cards`, default: ['spotLawLeia', 'spotLawJabba', 'spotAshEmperor', 'spotAshLuke'][n], ...(n > 1 ? { players: n > 2 ? [4] : [3, 4] } : {}), when: o => o.format !== 'twinSuns' && o.pool === 'premier' && plain(o), choices: [...DECK_TILES.filter(t => PREMIER_KEYS.includes(t.value)).map(t => ({ ...t, title: `Seat ${n + 1}: ${t.title}` })), { value: 'random', title: `Seat ${n + 1}: a random Premier deck`, detail: 'One of the Premier-legal sample decks, drawn when the game starts.', icon: '🎲', hint: 'A Premier-legal sample deck chosen at random.' }] })),
    ...[0, 1, 2, 3].map(n => ({ key: `ts${n}`, hint: `Seat ${n + 1}'s Twin Suns sample deck: its two leaders, base and cards`, default: n % 2 ? 'tsVillains' : 'tsHeroes', players: n > 2 ? [4] : [3, 4], when: o => o.format === 'twinSuns', choices: [...TS_TILES.map(t => ({ ...t, title: `Seat ${n + 1}: ${t.title}` })), { value: 'random', title: `Seat ${n + 1}: a random Twin Suns sample deck`, detail: 'One of the Twin Suns sample decks, drawn when the game starts.', icon: '🎲', hint: 'A Twin Suns sample deck chosen at random.' }] })),
  ],
  speed: { penalties: {}, actions: { ans: 'Answer', play: 'Play a card', attack: 'Attack', ability: 'Use an ability', game: 'Start the next game', init: 'Take the initiative', pass: 'Pass', res: 'Resource a card', mull: 'Mulligan' }, maxTurns: 400, note: 'Every choice is one move.' },
  setup,
  toMove,
  legalActions,
  isLegal,
  apply,
  isOver: st => st.g.phase === 'over',
  // takebacks (../common/board/engine.js): your own last move, if it drew nothing and showed you nothing hidden
  canUndo: st => !st.showed,
  bot: safeBot((st, seat, rng, level) => botMove(st, seat, rng, level)),
  score: st => st.g.P.map((z, p) => { if (z.base === undefined) return 0; return isOut(st, p) ? 0 : Math.max(0, baseLeft(st, p)); }),
  outcome(st) {
    const g = st.g;
    if (g.P.length > 2) {   // three or more players: the most HP left wins, ties share it (CR 12.7)
      const hp = p => (isOut(st, p) ? -1 : baseLeft(st, p));
      const ranking = g.P.map((z, p) => p).sort((a, b) => hp(b) - hp(a));
      const ws = g.winners || [];
      const names = ws.map(w => st.seats[w].name).join(' and ');
      return { winners: ws, ranking, title: ws.length === 1 ? `${names} wins` : ws.length ? `${names} share the victory` : 'Nobody wins', detail: g.wonBy ? `${names} won at the start of the regroup phase (${g.wonBy})` : `The most HP left on their base when the game ended in round ${g.round}` };
    }
    if (g.draw || g.winner < 0) return { winners: [0, 1], title: 'A draw', detail: 'Both bases fell together' };
    const w = g.winner;
    if (g.tri) return { winners: [w], ranking: [w, other(st, w)], title: `${st.seats[w].name} wins the match`, detail: `Trilogy, ${g.tri.wins[w]} games to ${g.tri.wins[1 - w]}` };
    return { winners: [w], ranking: [w, other(st, w)], title: `${st.seats[w].name} wins`, detail: g.wonBy ? `${st.seats[w].name} won at the start of the regroup phase (${g.wonBy})` : g.lost !== undefined ? `${st.seats[other(st, w)].name} lost at the start of the regroup phase (Final Showdown)` : `${st.seats[other(st, w)].name}'s base was destroyed in round ${g.round}` };
  },
};
const seen = makeSecrets({ name: (v, u) => { const st = v.match; return nameOf(st, u); }, extras: {
  'You looked at': (v, seat) => (v.g.peek[seat] || []).filter(u => v.code[u]),
  // "You may look at the top card of your deck at any time" (Hondo Ohnaka: abilOf(u).seeTop)
  'Top of your deck': (v, seat) => { const st = v.match; return units(st, seat).some(u => !abilLost(st, u) && abilOf(st, u).seeTop) ? P(st, seat).deck.slice(-1) : []; },
} });
export const secrets = (st, seat) => { return seen(lcg(st), seat); };
export { toMove as moverOf, legalActions as legalOf, isLegal as legalCheck, CARDS };
export default rules;
