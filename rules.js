/**
 * rules.js — Star Wars: Unlimited on the shared board engine: setup, the action phase (play a card, attack, use an
 * action ability, take the initiative, pass), the regroup phase, combat, deploying leaders, and the rules object the
 * table drives. core.js has the machinery (card instances, power, damage, triggers, decisions); cards.js the
 * abilities of every card.
 *
 * A move is a top-level action { t: 'play' | 'attack' | 'ability' | 'init' | 'pass' | … } or an answer { t: 'ans', v }
 * to the question g.ask (see core.js: a move is replayed with its answers).
 */
import {
  CARDS, REG, enter, G, Need, card, data, nameOf, ctrlOf, other, P, say, isLeader, isUnit, units, allUnits, hasTrait, aspectsOf, calc, power, remaining,
  kwOf, hasKw, baseLeft, baseHp, resources, readyRes, hasInitiative, askRaw, resetAnswers, ask1, pickUnit, yn, newCard, moveTo, shuffleDeck, draw,
  discardFromHand, addResource, expireFx, addFx, damage, damageBase, healBase, giveShield, giveExp, exhaust, ready, sweep, defeat, defeatAll, emit, fireSelf, selfItems, abilOf, abilLost,
  sources, rnd, choose, topCards, arenaOf, ph, End, checkOver, seatName, asActor, cantReady, bounce, detach,
  isToken, pickMany, holdTriggers, emitItems, as, costOfCard, printedKw, forceWith, useForce, playedAgain,
  canPilot, upgradeDefeated, traitsOf, enteredPlay, printedPlot, num, capture, isUnique, usableCredits, defeatCredits,
} from './core.js';
import { refresh } from '../common/lib/known.js?v=20261208';
import { deckFor, DECK_TILES, SAMPLE_KEYS } from './data.js';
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
import './cards-ic27.js';

import { botMove } from './bot.js';

export const MIN_START = 6;

/**
 * Per-phase facts. attacks: [{ u, t, p }] every attack (t: a uid or 'base'); discarded: [{ u, p, from: 'hand' | 'deck' }];
 * drawn: cards drawn by each player; healed: units healed; deployed: leaders deployed; force: times each player used the Force.
 */
export const newPh = () => ({ defeated: [], left: [], played: [[], []], attacked: [], baseDmg: [0, 0], dealt: [0, 0], cards: [[], []], drawn: [0, 0], healed: [], attacks: [], discarded: [], deployed: [], force: [0, 0], acts: [0, 0], lastAct: [null, null], tokens: [0, 0], crPaid: [0, 0] });

// ---------------------------------------------------------------------------------------------
// Costs and playing a card
// ---------------------------------------------------------------------------------------------
/**
 * The aspect penalty: 2 for every aspect icon on the card that the leader and base do not both... match one for one.
 * o.asp: the icons to check instead of the card's (a Smuggle cost's). The card's own ignoreAsp(u, p, o) may ignore
 * its penalty (true) or some icons ([aspect]); another card's noPenalty(s, p, u, o) ignores it all. o.ignoreOne: [aspect]:
 * "ignoring 1 of its Vigilance, Command, Aggression, or Cunning aspect penalties" (A Lawless Time's common bases).
 */
export function aspectPenalty(p, u, o = {}) {
  if (o.noPenalty || sourcesAny(s => abilOf(s).noPenalty && abilOf(s).noPenalty(s, p, u, o))) return 0;
  // an ability that works from p's discard pile (Anakin Skywalker, Destined for Darkness, Icons 2027): discNoPenalty(s, p, u)
  if (P(p).disc.some(s => { const f = (REG.abil[card(s).id] || {}).discNoPenalty; return f && f(s, p, u); })) return 0;
  const ign = abilOf(u).ignoreAsp ? abilOf(u).ignoreAsp(u, p, o) : null;
  if (ign === true) return 0;
  const have = [...aspectsOf(P(p).ldr), ...aspectsOf(P(p).base)];
  const list = (o.asp || aspectsOf(u)).slice();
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
export function smuggleOpts(p, u) {
  if (card(u).z !== 'res' || card(u).ctrl !== p) return [];
  const out = [];
  const pr = printedSmuggle(card(u).id);
  if (pr) out.push(pr);
  for (const s of sources()) { const gs = abilOf(s).giveSmuggle; const r = gs && ctrlOf(s) === p && gs(s, u, p); if (r) out.push(r); }
  return out;
}
/** Pay a Smuggle: the card leaves the resources (used first to pay), the top card of the deck replaces it, then any extra cost. */
function paySmuggle(p, u, cost, sm) {
  const crUsed = payFromRes(p, u, cost);
  const top = P(p).deck[P(p).deck.length - 1];
  if (top !== undefined) { addResource(p, top); say(`${seatName(p)} puts the top card of their deck into play as a resource`); }
  if (sm.dmgFriendly) { const t = pickUnit(p, `Smuggle cost: deal ${sm.dmgFriendly} damage to a friendly unit`, units(p), { hint: 'sac' }); if (t !== null) damage(t, sm.dmgFriendly); }
  return crUsed;
}
/**
 * Pay `cost` for card u that is leaving p's resources (Smuggle, Plot): it is used first to pay (Forceteki
 * rearrangeResourceExhaustState), so the resources left keep as many ready ones as they can. Droid units pay the part the
 * resources can't (Vuutun Palaa).
 */
function payFromRes(p, u, cost) {
  const crUsed = payCredits(p, cost, `playing ${nameOf(u)}`, canPayN(p));   // Credit tokens (A Lawless Time) first, if the player wants
  cost -= crUsed;
  const short = Math.max(0, cost - readyRes(p).length);
  if (short) { payWithUnits(p, short); cost -= short; }
  const n = P(p).res.length, r = readyRes(p).length;
  const target = Math.max(0, Math.min(n - 1, r - cost));
  moveTo(u, 'out');
  const rest = P(p).res, rdy = rest.filter(x => !card(x).x);
  while (rdy.length > target) exhaust(rdy.pop());
  for (const x of rest) if (rdy.length < target && card(x).x) { card(x).x = 0; rdy.push(x); }
  return crUsed;
}
// ---------------------------------------------------------------------------------------------
// Plot (Secrets of Power): "When you deploy a leader, you may play this card from your resources, paying its cost. Replace
// it with the top card of your deck." (Forceteki PlotAbility: one optional trigger per card, in the leader's window; the
// card pays first like a smuggled one; the replacement resource enters exhausted.)
// ---------------------------------------------------------------------------------------------
/** Can p play resource u using Plot now (it has Plot, its abilities, and p can pay)? */
export const canPlot = (p, u) => card(u).z === 'res' && card(u).ctrl === p && printedPlot(card(u).id) && !abilLost(u) && canPlay(p, u, { plot: 1 });
/** Play resource u using Plot (paying its cost), then put the top card of the deck into play as a resource. */
export function playWithPlot(p, u) {
  playCard(p, u, { plot: 1 });
  const top = P(p).deck[P(p).deck.length - 1];
  if (top !== undefined) { addResource(p, top); say(`${seatName(p)} puts the top card of their deck into play as a resource`); }
}
/** The Plot triggers of p's resources when p deploys a leader, as trigger-window items. */
function plotItems(p) {
  return P(p).res.filter(u => printedPlot(card(u).id)).map(u => ({ seat: p, src: u, key: `plot:${u}`, label: `${nameOf(u)}: Plot`, run: () => {
    if (!canPlot(p, u) || !yn(p, `Plot: play ${nameOf(u)} from your resources (paying its cost) and replace it with the top card of your deck?`, { yes: 'Play it', no: 'No', src: u })) return;
    playWithPlot(p, u);
  } }));
}
// ---------------------------------------------------------------------------------------------
// "Each friendly Droid unit may be exhausted to pay costs as if it were a resource" (Vuutun Palaa: abilOf(s).droidsPay)
// ---------------------------------------------------------------------------------------------
/** The ready units p may exhaust to pay costs. */
export const unitPayers = p => (units(p).some(s => !abilLost(s) && abilOf(s).droidsPay) ? units(p).filter(u => !card(u).x && hasTrait(u, 'Droid')) : []);
/** What p can pay now: ready resources and unit payers. */
export const canPayN = p => readyRes(p).length + unitPayers(p).length;
/** Exhaust exactly n unit payers (the player picks them). */
function payWithUnits(p, n) {
  const got = pickMany(p, `Exhaust a Droid unit to pay (${n} needed)`, unitPayers(p), n, { min: n, hint: 'sac' });
  for (const u of got) exhaust(u);
  say(`${seatName(p)} exhausts ${got.map(nameOf).join(', ')} to pay`);
}
/**
 * How p may play card u from the discard pile now, as playCard options, or null: a lasting effect (fx k 'playFromDisc'
 * { p, u, n: costs n less } or k 'playDisc' { p, u, free }), or the card's own fromDisc(u, p) → options.
 */
export function discPlay(p, u) {
  if (card(u).z !== 'disc') return null;
  const f = G().fx.find(x => (x.k === 'playFromDisc' || x.k === 'playDisc') && x.p === p && x.u === u);
  if (f) return { ...(f.n ? { reduce: f.n } : {}), ...(f.free ? { free: true } : {}), ...(f.noPenalty ? { noPenalty: true } : {}) };
  const own = abilOf(u).fromDisc;
  return own && card(u).own === p ? own(u, p) : null;
}
const sourcesAny = fn => sources().some(s => ctrlOf(s) !== undefined && fn(s));
/** What p pays to play u now: printed cost (or a Smuggle cost, o.smug) and the aspect penalty, then increases, then reductions (never below 0). */
export function playCost(p, u, o = {}) {
  if (o.free) return 0;
  let inc = 0, dec = o.reduce || 0;
  const sm = o.smug ? smuggleOpts(p, u)[o.smug - 1] : null;
  const printed = o.pilot ? pilotingCost(u) : (data(u).cost || 0);   // Piloting (Jump to Lightspeed): its Piloting cost
  const base = sm ? sm.cost + aspectPenalty(p, u, { ...o, asp: sm.asp }) : printed + aspectPenalty(p, u, o);
  const self = !o.pilot && abilOf(u).costSelf; if (self) { const d = self(u, p, o); if (d > 0) inc += d; else dec -= d; }
  for (const s of sources()) { const f = abilOf(s).costMod; if (!f) continue; const d = f(s, p, u, o) || 0; if (d > 0) inc += d; else dec -= d; }
  for (const f of G().fx) if (f.k === 'cost' && f.p === p && !(f.may && o.noFree) && costReq(f.req, u, o)) dec += -f.n;
  let n = Math.max(0, base + inc - dec);
  // "While paying costs, you pay half as many resources, rounded up" (The Starhawk)
  return halved(p, n);
}
/** "While paying costs, you pay half as many resources, rounded up" (The Starhawk): card and ability costs alike. */
export const halved = (p, n) => (sources().some(s => ctrlOf(s) === p && isUnit(s) && !abilLost(s) && abilOf(s).halfCosts) ? Math.ceil(n / 2) : n);
/** The keywords a card has: in play, what it has now; elsewhere, what is printed on it. */
export const keywordsOf = u => Object.keys(isUnit(u) ? kwOf(u) : printedKw(card(u).id)).filter(k => KEYWORDS.includes(k));
const KEYWORDS = ['ambush', 'grit', 'hidden', 'overwhelm', 'raid', 'restore', 'saboteur', 'sentinel', 'shielded', 'bounty', 'smuggle', 'coordinate', 'exploit', 'piloting', 'plot'];
/** What kind of card u is being played as: a unit played with Piloting is an upgrade (Jump to Lightspeed). */
export const playedAs = (u, o = {}) => (o.pilot ? 'upgrade' : data(u).t);
/** The Piloting cost printed on a unit ("Piloting [C=2 …]"), or null. */
export function pilotingCost(u) { const m = /Piloting \[C=(\d+)/.exec(data(u).text || ''); return m ? Number(m[1]) : null; }
function costReq(req, u, o = {}) {
  if (!req) return true;
  if (req.sharesKw && !keywordsOf(u).some(k => units(ctrlOf(u) ?? card(u).own).some(f => keywordsOf(f).includes(k)))) return false;
  if (req.notAsp && req.notAsp.some(a => aspectsOf(u).includes(a))) return false;
  if (req.type && playedAs(u, o) !== req.type) return false;
  if (req.unit && playedAs(u, o) !== 'unit') return false;
  if (req.trait && !hasTrait(u, req.trait)) return false;
  if (req.fn && !req.fn(u, o)) return false;
  if (req.plot && !(o && o.plot)) return false;   // "the next card you play using Plot" (Chancellor Palpatine)
  if (req.copyOf && (data(u).n !== req.copyOf[0] || (data(u).sub || '') !== req.copyOf[1])) return false;   // "a copy of that unit" (Jump to Lightspeed)
  return true;
}

// ---------------------------------------------------------------------------------------------
// Exploit (TWI): "As you play this card, you may defeat up to X units you control; it costs 2 less for each."
// ---------------------------------------------------------------------------------------------
/** The card's Exploit value as p plays it now: printed, given by the play (o.exploit) and lasting effects (fx 'exploit'); several add up. */
export function exploitOf(p, u, o = {}) {
  let n = (data(u).t !== 'upgrade' ? kwOf0(u).exploit || 0 : 0) + (o.exploit || 0);
  for (const f of G().fx) if (f.k === 'exploit' && f.p === p && costReq(f.req, u)) n += f.n;
  return n;
}
const kwOf0 = u => printedKw(card(u).id);
/** The most Exploit can take off: 2 for each unit p could defeat, up to the Exploit value. */
export const exploitMax = (p, u, o = {}) => 2 * Math.min(exploitOf(p, u, o), units(p).length);
/** Pay Exploit: ask, defeat the chosen units with their triggers held for the card's own window; returns { n, held, exploited }. */
function payExploit(p, u, o, cost) {
  const x = exploitOf(p, u, o), mine = units(p);
  if (!x || !mine.length || o.free) return { n: 0, held: [], exploited: [] };
  const need = Math.max(0, Math.ceil((cost - funds(p)) / 2));
  if (!need && !yn(p, `Exploit ${x}: defeat up to ${x} of your units to pay 2 less for ${nameOf(u)} for each?`, { yes: 'Trigger Exploit', no: 'Play without Exploit', src: u })) return { n: 0, held: [], exploited: [] };
  const chosen = pickMany(p, `Exploit: defeat a unit you control (${nameOf(u)} costs 2 less for each${need ? `; at least ${need}` : ''})`, mine, Math.min(x, mine.length), { min: need, hint: 'sac' });
  const exploited = chosen.map(t => ({ u: t, p: power(t), id: card(t).id }));
  const held = holdTriggers(() => { for (const t of chosen) defeat(t); });
  say(`${seatName(p)} exploits ${chosen.length} unit${chosen.length === 1 ? '' : 's'}`);
  return { n: chosen.length, held, exploited };
}
/** What p can pay now: ready resources (and Droid units: Vuutun Palaa) and Credit tokens that still have their ability (A Lawless Time). */
export const funds = p => canPayN(p) + usableCredits(p);
/** Can p pay n resources now? */
export const canPay = (p, n) => funds(p) >= n;
/**
 * Before paying n: p may defeat Credit tokens to pay 1 less each (at least as many as the ready resources, `ready`, fall
 * short; Forceteki DefeatCreditTokensCostAdjuster). Returns how many were defeated.
 */
function payCredits(p, n, what, ready = readyRes(p).length) {
  const cr = usableCredits(p);
  if (n <= 0 || cr <= 0) return 0;
  const min = Math.max(0, n - ready), max = Math.min(cr, n);
  const k = min === max ? max : num(p, `Defeat how many Credit tokens to pay 1 less each for ${what}?`, min, max);
  return defeatCredits(p, k, { pay: true });
}
/** Pay n resources (Credit tokens first if p wants: see payCredits); returns how many Credit tokens paid. o.what: what for. */
export function pay(p, n, o = {}) {
  const c = payCredits(p, n, o.what || 'this cost', canPayN(p));
  n -= c;
  const r = readyRes(p), us = unitPayers(p);
  // Vuutun Palaa: the player chooses how much of it Droid units pay
  const k = us.length && n > 0 ? num(p, `Pay ${n}: how many Droid units do you exhaust instead of resources?`, Math.max(0, n - r.length), Math.min(n, us.length), { src: undefined }) : 0;
  if (k) payWithUnits(p, k);
  for (let i = 0; i < n - k; i++) exhaust(r[i]);
  return c;
}
/** Is a card of the hand ok to play (cost, bans and a host for an upgrade)? */
export function canPlay(p, u, o = {}) {
  const d = data(u);
  if (d.t === 'leader' || d.t === 'base' || d.t === 'token' || d.t === 'tokenUnit') return false;
  if (o.pilot && pilotingCost(u) === null) return false;
  if (o.smug) { const sm = smuggleOpts(p, u)[o.smug - 1]; if (!sm || (sm.dmgFriendly && !units(p).length)) return false; }
  if (o.plot && (card(u).z !== 'res' || !printedPlot(card(u).id))) return false;
  // "This card can't be played from your hand" (One in a Million), "Play only as your first action" (Confidence in Victory)
  const pif = abilOf(u).playIf; if (pif && !pif(u, p, o)) return false;
  // "they can't play events for this phase" (Trade Route Taxation): { k: 'noEvents', p }
  if (d.t === 'event' && !o.pilot && G().fx.some(f => f.k === 'noEvents' && f.p === p)) return false;
  if (d.t === 'upgrade' && o.to === undefined) return upgradeHosts(p, u).some(h => canPlay(p, u, { ...o, to: h }));
  if (funds(p) < playCost(p, u, o) - exploitMax(p, u, o)) return false;   // Exploit (and Credit tokens) can pay part of it
  if (units(other(p)).some(x => card(x).named === d.n && !abilLost(x))) return false;
  if (G().fx.some(f => f.k === 'noPlayName' && f.name === d.n)) return false;   // Transmission Jamming: "can't be played this phase"
  return true;
}
/**
 * Units an upgrade may attach to: "Attach to a [friendly] [non-]<Trait> … unit" (a non-Vehicle unit, a friendly unit, a
 * non-leader unit, a Jedi non-Vehicle unit, a Force unit…): each word before "unit" is a condition; the card's own
 * host(h, p) adds one.
 */
export function upgradeHosts(p, u) {
  const m = /^Attach to an? ([^.]*?)\s*unit\b/i.exec(data(u).text || '');
  const words = m ? m[1].split(/\s+/).filter(Boolean) : [];
  const own = abilOf(u).host;
  const is = (h, w) => { const x = w.toLowerCase(); return x === 'token' ? isToken(h) : x === 'leader' ? isLeader(h) : x === 'unique' ? isUnique(h) : hasTrait(h, w); };
  return [...units(p), ...units(other(p))].filter(h => (!own || own(h, p)) && words.every(w => {
    if (/^friendly$/i.test(w)) return ctrlOf(h) === p;
    if (/^enemy$/i.test(w)) return ctrlOf(h) !== p;
    const non = /^non-(.+)$/i.exec(w);
    return non ? !is(h, non[1]) : is(h, w);
  }));
}
/** Play card u from p's hand (or elsewhere): o = { free, reduce, ready, to, alt, noPenalty, fx (lasting effects on the unit as it enters), ex / sh (tokens it enters with) }. */
export function playCard(p, u, o = {}) {
  const d = data(u);
  // an upgrade's host is chosen first: its cost can depend on it (Grievous's Wheel Bike, The Darksaber)
  if (d.t === 'upgrade' && o.to === undefined) { const h = pickUnit(p, `Attach ${d.n} to`, upgradeHosts(p, u).filter(x => canPlay(p, u, { ...o, to: x })), { hint: 'ally' }); if (h === null) return; o = { ...o, to: h }; }
  // "you may play it for free" (Jump to Lightspeed): the player's choice, asked when paying in full is possible too
  if (!o.smug && !o.plot && o.alt === undefined && G().fx.some(f => f.k === 'cost' && f.may && f.p === p && costReq(f.req, u, o))) {
    const full = playCost(p, u, { ...o, noFree: 1 });
    if (full > 0 && canPay(p, full) && !yn(p, `Play ${d.n} for free (Jump to Lightspeed)?`, { yes: 'For free', no: `Pay ${full}` })) o = { ...o, noFree: 1 };
  }
  let cost = playCost(p, u, o);
  o = { ...o, from: o.from || card(u).z };
  const ex = payExploit(p, u, o, cost);
  cost = Math.max(0, cost - 2 * ex.n);
  o = { ...o, exploited: ex.exploited, paid: cost };
  let crUsed = 0;
  if (o.smug) crUsed = paySmuggle(p, u, cost, smuggleOpts(p, u)[o.smug - 1]);
  else if (o.plot) crUsed = payFromRes(p, u, cost);
  else if (o.alt !== undefined) { discardFromHand(p, o.alt); } else crUsed = pay(p, cost, { what: d.n });
  // "If you defeated a Credit while paying its cost, that unit gains …" (Jabba the Hutt): o.creditFx, lasting effects on the unit
  if (crUsed && o.creditFx) o = { ...o, fx: [...(o.fx || []), ...o.creditFx] };
  // the resources paid, not counting Credit tokens: "if no resources were paid to play this unit" (Weequay Pirate)
  o = { ...o, resPaid: o.alt !== undefined ? 0 : cost - crUsed };
  G().fx = G().fx.filter(f => !((f.k === 'playDisc' || f.k === 'playFromDisc') && f.u === u));
  const extra = sources().filter(s => abilOf(s).extraCost && ctrlOf(s) !== p).map(s => abilOf(s).extraCost(s, p, u)).filter(Boolean);
  for (const e of extra) if (e.baseDmg) damageBase(p, e.baseDmg);
  consumeCostFx(p, u, o);
  if (G().fx.some(f => f.k === 'exploit' && f.p === p && f.once && costReq(f.req, u))) G().fx = G().fx.filter(f => !(f.k === 'exploit' && f.p === p && f.once && costReq(f.req, u)));
  say(`${seatName(p)} plays ${d.n}${o.pilot ? ' as a Pilot' : ''}${o.plot ? ' using Plot' : ''}${cost ? ` (${cost})` : ''}`);
  const info = { u, p, t: o.pilot ? 'upgrade' : d.t, paid: o.alt !== undefined ? 0 : cost, printed: d.cost || 0, credits: crUsed, smug: !!o.smug, from: o.from, ...(o.pilot ? { pilot: true } : {}), ...(o.plot ? { plot: true } : {}) };
  ph().played[p].push(u);
  if (o.pilot) (ph().pilots = ph().pilots || []).push(u);   // played as a Pilot upgrade, not as a unit
  const g = G();
  if (o.pilot) {   // Piloting (Jump to Lightspeed): an upgrade on a friendly Vehicle without a Pilot
    const host = o.to !== undefined ? o.to : pickUnit(p, `Attach ${d.n} as a Pilot to`, units(p).filter(h => canPilot(u, h)), { hint: 'ally' });
    attach(u, host, p);
    emit('played', { ...info, host }, ex.held);
    sweep();
  } else if (d.t === 'event') {
    moveTo(u, 'disc'); g.c[u].z = 'disc';
    const ev = abilOf(u).event;
    const blocked = g.evRound[p] !== g.round && sources().some(s => abilOf(s).eventBlock && abilOf(s).eventBlock(s, p));   // Relentless
    g.evRound[p] = g.round;
    if (blocked) say(`${d.n} loses all abilities (Relentless)`);
    else if (ev && !abilLost(u)) as(u, p, () => ev({ me: u, p, ev: o }));   // Galen Erso: a named event has no abilities
    emit('played', info, ex.held);
    sweep();
  } else if (d.t === 'unit') {
    const pre = abilOf(u).preEnter;   // "enter play as a copy of …" (Clone): decided before it enters
    if (pre) as(u, p, () => pre({ me: u, p, ev: o }));
    moveTo(u, data(u).ar[0], p);
    const c = g.c[u]; c.ent = g.round; c.pf = o.from;
    const er = abilOf(u).entersReady;   // true, or a condition (Corellian Hounds)
    if (!(o.ready || (er && !abilLost(u) && (er === true || er(u, p))))) c.x = 1;
    if (o.fx) for (const f of o.fx) addFx({ ...f, u });
    // "the next unit you play this phase gains …" (Third Sister, Deceptive Shade): { k: 'nextUnit', p, kw }
    const nx = g.fx.find(f => f.k === 'nextUnit' && f.p === p);
    if (nx) { g.fx = g.fx.filter(f => f !== nx); addFx({ k: 'kw', u, kw: nx.kw, until: 'phase' }); }
    if (hasKw(u, 'shielded')) giveShield(u);
    if (o.ex) giveExp(u, o.ex);
    if (o.sh) giveShield(u, o.sh);
    // "The chosen unit captures it. (When Played abilities resolve after the unit is captured.)" (DJ, Need a Lift?)
    if (o.capturedBy !== undefined) capture(o.capturedBy, u);
    // When Played, Ambush and other cards' "when a unit is played" reactions: one window (CR 7.6.10; Forceteki AmbushAbility)
    const own = [...selfItems(u, 'played', { o }), ...ex.held];
    if (hasKw(u, 'ambush')) own.push({ seat: p, src: u, key: `ambush:${u}`, label: `${d.n}: Ambush`, last: true, run: () => { if (isUnit(u) && hasKw(u, 'ambush')) ambush(u); } });
    emit('played', info, own);
    sweep();
  } else if (d.t === 'upgrade') {
    const host = o.to !== undefined ? o.to : pickUnit(p, `Attach ${d.n} to`, upgradeHosts(p, u), { hint: 'ally' });
    attach(u, host, p, o);
    emit('played', { ...info, host }, ex.held);
    sweep();
  }
}
function consumeCostFx(p, u, o = {}) {
  const g = G();
  for (const f of g.fx) if (f.k === 'cost' && f.p === p && f.left && costReq(f.req, u, o)) f.left--;   // "each of the next 3 … cards"
  g.fx = g.fx.filter(f => !(f.k === 'cost' && f.p === p && ((f.once && costReq(f.req, u, o)) || f.left === 0)));
  for (const s of sources()) { const f = abilOf(s).costUsed; if (f) f(s, p, u, o); }   // "the first unit you play each round costs 1 less": spent
}
/**
 * Attach card u (an upgrade, a unit played with Piloting, a unit or leader becoming an upgrade, an upgrade moving) to host
 * for p. o.moved / o.noPlay: it is not being played: no "When Played" / "when played as an upgrade". "When this upgrade
 * attaches" (onAttach) and other cards' "when a Pilot attaches to this unit" (event 'attached') fire.
 */
export function attach(u, host, p, o = {}) {
  const g = G();
  if (isUnit(u)) shedUpgrades(u);
  if (g.c[u].on !== undefined) { const h0 = g.c[g.c[u].on]; if (h0) h0.ups = h0.ups.filter(x => x !== u); }
  moveTo(u, 'out'); g.c[u].z = 'up'; g.c[u].on = host; g.c[u].ctrl = p;
  removeLists(u);
  g.c[host].ups.push(u);
  say(`${nameOf(u)} attaches to ${nameOf(host)}`);
  const a = abilOf(u);
  if (a.played && !o.noPlay && !o.moved) {
    const run = () => as(u, p, () => a.played({ me: u, p, ev: { host, smug: !!o.smug, from: o.from } }));
    run();
    playedAgain(p, () => { if (card(u).on === host) run(); });
  }
  if (a.onAttach) as(u, p, () => a.onAttach({ me: u, p, ev: { host } }));
  const played = !o.moved && !o.noPlay;
  if (played) g.c[host].upPlayed = g.round;
  emit('attached', { up: u, host, p, played, pilot: hasTrait(u, 'Pilot') });
  sweep();
}
/** Move an upgrade already in play to another host (Jocasta Nu): not played, so no When Played. */
export function moveUpgrade(up, host) {
  const g = G(), from = g.c[up].on, p = g.c[up].ctrl;
  if (from !== undefined && g.c[from]) g.c[from].ups = g.c[from].ups.filter(x => x !== up);
  g.c[up].on = undefined;
  attach(up, host, p, { moved: true });
}
/** A unit becoming an upgrade: its own upgrades are defeated, its damage and tokens removed (L3-37, Corvus, Phantom II). */
function shedUpgrades(u) {
  const c = G().c[u];
  for (const up of c.ups.slice()) upgradeDefeated(up);
  c.ups = []; G().fx = G().fx.filter(f => f.u !== u);
}
/** A Pilot upgrade (a unit card or a leader) becomes a unit again in an arena (Eject; Luke Skywalker), exhausted unless o.ready. */
export function pilotToArena(up, arena = 'ground', o = {}) {
  const g = G(), c = g.c[up], host = c.on, p = c.ctrl;
  if (host !== undefined && g.c[host]) g.c[host].ups = g.c[host].ups.filter(x => x !== up);
  c.on = undefined;
  if (CARDS[c.id].t === 'leader') { removeLists(up); c.dep = 1; c.z = arena; c.ctrl = p; g.p[p][arena].push(up); c.d = 0; enteredPlay(up, p); }
  else moveTo(up, arena, p);
  c.x = o.ready ? 0 : 1; c.ent = g.round;
  say(`${nameOf(up)} moves to the ${arena} arena as a unit`);
}
/** Deploy a leader as a Pilot upgrade on a friendly Vehicle (Jump to Lightspeed): "When deployed as an upgrade" is pilot.deployed. */
export function deployPilot(u, host, p) {
  const g = G(), c = g.c[u];
  removeLists(u);
  g.p[p].lead = undefined; c.dep = 0; c.x = 0; c.ent = g.round; c.ctrl = p; c.z = 'up'; c.on = host;
  g.c[host].ups.push(u);
  say(`${seatName(p)} deploys ${nameOf(u)} as a Pilot on ${nameOf(host)}`);
  (ph().deployed = ph().deployed || []).push(u);
  const a = abilOf(u);
  if (a.onAttach) as(u, p, () => a.onAttach({ me: u, p, ev: { host } }));
  emit('attached', { up: u, host, p, played: false, pilot: true, deployed: true });
  const own = a.deployed ? [{ seat: p, src: u, key: `dep:${u}`, label: `${nameOf(u)}: When Deployed as an upgrade`, run: () => { if (card(u).on !== undefined) a.deployed({ me: u, p, ev: { host } }); } }] : [];
  emit('leaderDeployed', { u, p, pilot: true }, [...own, ...plotItems(p)]);
  sweep();
}
export const removeLists = u => { for (const q of [0, 1]) for (const k of ['deck', 'hand', 'disc', 'res', 'ground', 'space']) { const i = G().p[q][k].indexOf(u); if (i >= 0) G().p[q][k].splice(i, 1); } };
/** "After you play this unit, it may ready and attack an enemy unit." */
export function ambush(u) {
  const p = ctrlOf(u);
  const ts = attackTargets(u, { noBase: true });
  if (!ts.length) return;
  if (!yn(p, `Ambush: ${nameOf(u)} may ready and attack`, { src: u })) return;
  ready(u);
  const t = pickTarget(p, u, ts);
  doAttack(u, t, { ambush: true });
}

// ---------------------------------------------------------------------------------------------
// Attacking
// ---------------------------------------------------------------------------------------------
/** What a unit may attack: enemy units in its arena (Sentinel first), else also the base; 'base' stands for the base. */
export function attackTargets(u, o = {}) {
  const p = ctrlOf(u), q = other(p), arena = arenaOf(u), k = kwOf(u);
  const ground = !!k.groundTargets || (o.kw && o.kw.groundTargets);
  const space = !!k.spaceTargets || (o.kw && o.kw.spaceTargets);
  let cands = units(q).filter(t => (arenaOf(t) === arena || (ground && arenaOf(t) === 'ground') || (space && arenaOf(t) === 'space')) && !(kwOf(t).untargetable && !kwOf(t).sentinel));
  // "it can't attack your base or units you control for this phase" (Chaotic Diversion: fx k 'noAtkVs', p: the protected player)
  if (G().fx.some(f => f.k === 'noAtkVs' && f.u === u && f.p === q)) return [];
  const sab = k.saboteur || (o.kw && o.kw.saboteur) || o.sab;
  const sents = units(q).filter(t => arenaOf(t) === arena && hasKw(t, 'sentinel'));
  if (sents.length && !sab) return cands.filter(t => sents.includes(t));
  if (!o.noBase && !k.noBase && !G().fx.some(f => f.k === 'noBaseAtk' && f.u === u)) cands = [...cands, 'base'];
  return cands;
}
const pickTarget = (p, u, ts) => {
  const v = ask1(p, `${nameOf(u)} attacks:`, ts.map(t => t === 'base' ? { v: 'base', label: `${seatName(other(p))}'s base` } : { v: `c${t}`, u: t, label: nameOf(t) }), { hint: 'foe' });
  return v === 'base' ? 'base' : Number(v.slice(1));
};
export const canAttack = (u, o = {}) => isUnit(u) && (o.any || !card(u).x) && !abilBlocksAttack(u) && !G().fx.some(f => f.k === 'noAttack' && f.u === u) && attackTargets(u, o).length > 0;
const abilBlocksAttack = u => sources().some(s => abilOf(s).cantAttack && abilOf(s).cantAttack(s, u));
/** "For this phase, that unit can't deal combat damage" (Betrayed Trust): { k: 'noDealCombat', u } (core.js damage checks the defender's). */
const noCombatDamage = u => G().fx.some(f => f.k === 'noDealCombat' && f.u === u);
/** "Attack with a unit": the player picks the attacker and its target; returns false when nothing can attack. */
export function attackWith(p, o = {}) {
  const cands = units(p).filter(u => (!o.filter || o.filter(u)) && canAttack(u, o));
  if (!cands.length) return false;
  const u = pickUnit(p, o.prompt || 'Attack with', cands, { hint: 'ally', may: !!o.may });
  if (u === null) return false;
  const ts = attackTargets(u, o);
  const t = pickTarget(p, u, ts);
  // "for this attack, it gains: On Attack …" (Force Speed): a granted ability that lasts for the attack
  // (a name: an On Attack; an object { attack, combat, … } of GRANTS names is read from the attack's options: Trench Run)
  if (typeof o.grant === 'string') addFx({ k: 'grant', u, key: 'attack', name: o.grant, until: 'attack' });
  // effects that last for this attack, set once attacker and defender are known (One Way Out: the defender loses all abilities)
  if (o.before) o.before(u, t);
  doAttack(u, t, { ...o, p: (o.p || 0) + (o.bonusFn ? o.bonusFn(u) : 0) + (o.bonusT ? o.bonusT(u, t) : 0), dp: (o.dp || 0) + (o.dpT ? o.dpT(u, t) : 0) || undefined, ...(o.kwFn ? { kw: { ...(o.kw || {}), ...o.kwFn(u, t) } } : {}) });
  return true;
}
/**
 * Resolve one attack (rules 6.3): exhaust, begin, combat damage, end. o: { p, kw, first, defeatSelf, sab, noBase, dp,
 * hpDmg (it deals damage equal to its remaining HP instead of its power: Babu Frik), defeatAfter (defeat it after completing
 * the attack: true (Saw Gerrera), or 'base': only if it dealt combat damage to a base (Flash the Vents); kept in g.atk, so data) }. g.atk.o.defFirst: the defender deals
 * its combat damage first (The Stranger's choice, A Lawless Time).
 */
export function doAttack(u, t, o = {}) {
  const g = G(), p = ctrlOf(u), q = other(p);
  // "This unit can attack 2 units instead of 1" (Darth Maul, Revenge at Last): a second defender among the legal ones
  let t2;
  if (t !== 'base' && abilOf(u).twoDefenders && !abilLost(u)) {
    const more = attackTargets(u, o).filter(x => x !== 'base' && x !== t);
    t2 = pickUnit(p, `${nameOf(u)} may also attack a second unit`, more, { may: true, hint: 'foe' });
    if (t2 === null) t2 = undefined;
  }
  g.atk = { u, t, ...(t2 !== undefined ? { t2 } : {}), o: Object.fromEntries(Object.entries(o).filter(([k, v]) => ['p', 'kw', 'first', 'defeatSelf', 'sab', 'noBase', 'dp', 'ambush', 'noDmg', 'grant', 'hpDmg', 'defeatAfter'].includes(k) && v !== undefined)) };
  g.lastAttacker = u;
  // "While attacking or defending, this unit deals combat damage after the other attacking or defending unit" (Greedo,
  // Big-Timer, Icons 2027: dmgLast): the other side deals its combat damage first (o.defFirst / o.first)
  const last = x => x !== undefined && x !== 'base' && isUnit(x) && !abilLost(x) && !!abilOf(x).dmgLast;
  if (last(u) && !last(t)) g.atk.o.defFirst = true; else if (last(t) && !last(u)) g.atk.o.first = true;
  if (t === 'base' && g.cur) g.cur.base = true;
  ph().attacked.push(u);
  ph().attacks.push({ u, t, p, tr: traitsOf(u) });
  // what attacked this phase, as it was (Jump to Lightspeed: "if you attacked with a Fighter / non-token Vehicle unit this phase")
  const tr0 = traitsOf(u);
  (ph().atks = ph().atks || []).push({ u, p, tr: tr0, token: isToken(u) });
  (ph().attackers = ph().attackers || []).push({ u, p, sep: hasTrait(u, 'Separatist') });
  exhaust(u);
  say(`${nameOf(u)} attacks ${t === 'base' ? `${seatName(q)}'s base` : nameOf(t)}${t2 !== undefined ? ` and ${nameOf(t2)}` : ''}`);
  const k = kwOf(u);
  if (k.first) g.atk.o.first = true;
  if (k.restore) healBase(p, k.restore, { by: p });
  if (t !== 'base' && (k.saboteur) && isUnit(t) && card(t).sh) { card(t).sh = 0; say(`${nameOf(t)}'s Shield tokens are defeated`); }
  // On Attack, the defender's When Attacked and reactions to the attack: one window
  emit('attackBegins', { u, t, t2 }, [...selfItems(u, 'attack', { t, t2 }), ...(t !== 'base' && isUnit(t) ? selfItems(t, 'defend', { by: u }) : []), ...(t2 !== undefined && isUnit(t2) ? selfItems(t2, 'defend', { by: u }) : [])]);
  sweep();
  const aliveA = isUnit(u);
  const tUnit = t !== 'base' && isUnit(t);
  g.atk.alive = aliveA ? [t, t2].filter(x => x !== undefined && x !== 'base' && isUnit(x)) : [];
  let dealtToUnit = 0, dealtToBase = 0, excess0 = 0, dealtToAtk = 0;
  if (aliveA) {
    let aP = noCombatDamage(u) ? 0 : g.atk.o.hpDmg ? Math.max(0, remaining(u)) : power(u);
    // Asajj Ventress, Death From Above (Icons 2027): she may take the attacker's place before it damages the base
    if (t === 'base' && aP > 0) { const h = deathFromAbove(u, p); if (h !== null) { u = h; aP = noCombatDamage(u) ? 0 : power(u); } }
    if (t === 'base') { if (aP > 0) { damageBase(q, aP, { by: p, src: u, combat: true }); dealtToBase = aP; } } else if (tUnit) {
      const exc = () => Math.max(0, aP - remaining(t));
      excess0 = exc();
      const shielded = card(t).sh > 0;
      const two = t2 !== undefined && isUnit(t2);
      const exc2 = two ? Math.max(0, aP - remaining(t2)) : 0, shielded2 = two && card(t2).sh > 0;
      if (g.atk.o.defFirst && !g.atk.o.first) {   // the defender(s) first, then the attacker if it survived
        const back = power(t) + (two ? power(t2) : 0);
        dealtToAtk = damage(u, back, { defer: true, combat: true, src: t });
        sweep();
        if (isUnit(u)) {
          const aP2 = noCombatDamage(u) ? 0 : g.atk.o.hpDmg ? Math.max(0, remaining(u)) : power(u);
          const over = (!shielded && isUnit(t) ? Math.max(0, aP2 - remaining(t)) : 0) + (two && !shielded2 && isUnit(t2) ? Math.max(0, aP2 - remaining(t2)) : 0);
          if (isUnit(t)) dealtToUnit = damage(t, aP2, { defer: true, combat: true, src: u });
          if (two && isUnit(t2)) dealtToUnit += damage(t2, aP2, { defer: true, combat: true, src: u });
          if (hasKw(u, 'overwhelm') && over > 0) { damageBase(q, over, { by: p, src: u, combat: true }); dealtToBase = over; }
        }
      } else if (g.atk.o.first) {
        const before = exc();
        dealtToUnit = damage(t, aP, { defer: true, combat: true, src: u });
        if (two) dealtToUnit += damage(t2, aP, { defer: true, combat: true, src: u });
        const over = (!shielded ? before : 0) + (two && !shielded2 ? exc2 : 0);
        if (hasKw(u, 'overwhelm') && over > 0) { damageBase(q, over, { by: p, src: u, combat: true }); dealtToBase = over; }
        sweep();
        const back = (isUnit(t) ? power(t) : 0) + (two && isUnit(t2) ? power(t2) : 0);
        if ((isUnit(t) || (two && isUnit(t2))) && isUnit(u)) dealtToAtk = damage(u, back, { defer: true, combat: true, src: isUnit(t) ? t : t2 });
      } else {
        const dP = power(t), dP2 = two ? power(t2) : 0;
        const excess = exc();
        dealtToUnit = damage(t, aP, { defer: true, combat: true, src: u });
        if (two) dealtToUnit += damage(t2, aP, { defer: true, combat: true, src: u });
        dealtToAtk = damage(u, dP, { defer: true, combat: true, src: t });
        if (two) dealtToAtk += damage(u, dP2, { defer: true, combat: true, src: t2 });
        const over = (!shielded ? excess : 0) + (two && !shielded2 ? exc2 : 0);
        if (hasKw(u, 'overwhelm') && over > 0) { damageBase(q, over, { by: p, src: u, combat: true }); dealtToBase = over; }
      }
    } else if (hasKw(u, 'overwhelm') && aP > 0) { damageBase(q, aP, { by: p, src: u, combat: true }); dealtToBase = aP; }
  }
  g.atk.combat = true;   // defeats from here on are the combat damage's (core.js defeatedBy)
  if (dealtToUnit || dealtToBase) {
    if (g.atk.o.defeatSelf && isUnit(u)) { sweep(); defeat(u); }
    if (isUnit(u)) fireSelf(u, 'combat', { t, toBase: !!dealtToBase, toUnit: dealtToUnit, tUnit });
  }
  sweep();
  // "when a unit is dealt combat damage" (Phase-III Dark Trooper, Tarfful): the unit, how much, and whether it survived
  for (const [x, n] of [[t, dealtToUnit], [u, dealtToAtk]]) if (x !== 'base' && n > 0) emit('combatDamaged', { u: x, n, alive: isUnit(x), atk: u });
  const defeatedT = t !== 'base' && !isUnit(t);
  // "When this unit attacks and defeats a unit" (Jango Fett, Arquitens, Ruthlessness): a defender its combat damage defeated
  if (isUnit(u)) for (const x of [t, t2]) if (x !== undefined && x !== 'base' && card(x) && !isUnit(x) && g.atk.alive.includes(x)) fireSelf(u, 'defeats', { t: x, leader: CARDS[card(x).id].t === 'leader' });
  // "When a (friendly) unit attacks and defeats a unit" (Darth Revan, Drengir Spawn, Oggdo Bogdo)
  if (defeatedT) emit('attackDefeats', { u, t, p, cost: data(t).cost || 0 });
  const da = g.atk.o.defeatAfter;   // read now: an ability below may start (and end) another attack
  if (isUnit(u)) fireSelf(u, 'completes', { t, defeated: defeatedT, excess: excess0 });
  // "When Attack Ends" / "when a friendly unit's attack ends" (A Lawless Time): who attacked, whether the defender was
  // defeated, whether the attacker survived and dealt combat damage to a base
  emit('attackEnds', { u, t, p, tr: tr0, defeated: defeatedT, survived: isUnit(u), toBase: dealtToBase, tUnit: t !== 'base' });
  g.atk = null;
  expireFx('attack');
  sweep();
  // "After completing this attack, defeat it" (Saw Gerrera; Flash the Vents: only if it damaged a base)
  if (da && isUnit(u) && (da !== 'base' || dealtToBase > 0)) { defeat(u); sweep(); }
}

/**
 * "If a friendly non-leader ground unit would deal combat damage while attacking a base, you may reveal this unit from your
 * hand and pay 5 resources [Cunning Villainy]. If you do, return the attacker to its owner's hand and put this unit into
 * play as the attacker. She deals combat damage to that base instead." (Asajj Ventress, Death From Above, Icons 2027:
 * abilOf(card in hand).dfa = { cost, asp }; the aspect icons on the payment add their penalty, Forceteki payResources.)
 * Returns the new attacker, or null.
 */
function deathFromAbove(u, p) {
  if (isLeader(u) || arenaOf(u) !== 'ground' || ctrlOf(u) !== p) return null;
  for (const h of P(p).hand) {
    const f = (REG.abil[card(h).id] || {}).dfa;
    if (!f) continue;
    const cost = halved(p, f.cost + aspectPenalty(p, h, { asp: f.asp }));
    if (canPayN(p) < cost || !yn(p, `${nameOf(h)}: reveal her from your hand and pay ${cost} to return ${nameOf(u)} to its owner's hand and put her into play as the attacker?`, { yes: 'Death From Above', no: 'No', src: h })) continue;
    say(`${seatName(p)} reveals ${nameOf(h)}`);
    pay(p, cost);
    bounce(u);
    moveTo(h, 'ground', p);
    card(h).x = 1; card(h).ent = G().round;
    const g = G();
    g.atk.u = h; g.atk.o = { ...g.atk.o, p: 0, kw: undefined };
    say(`${nameOf(h)} is put into play as the attacker`);
    return h;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Leaders and action abilities
// ---------------------------------------------------------------------------------------------
const epicNeed = u => { const m = /(\d+) or more resources/.exec(data(u).epic || ''); return m ? Number(m[1]) : 99; };
/** May p deploy this leader now? Its leader side's deployIf(p) when the epic action is not "N or more resources" (Avar Kriss). */
const canDeploy = (u, p) => { const f = abilOf(u).deployIf; return f ? f(p) : resources(p) >= epicNeed(u); };
/** Flip a leader into play as a unit (ready, in the arena printed on it: most often the ground). */
export function deployLeader(u, p) {
  const g = G(), c = g.c[u];
  removeLists(u);
  const arena = (data(u).ar || ['ground'])[0];   // the arena printed on the leader (every leader so far: the ground)
  c.dep = 1; c.z = arena; c.x = 0; c.ent = g.round; c.ctrl = p;
  g.p[p][arena].push(u); g.p[p].lead = undefined;
  enteredPlay(u, p);
  say(`${seatName(p)} deploys ${nameOf(u)}`);
  (ph().deployed = ph().deployed || []).push(u);
  if (hasKw(u, 'shielded')) giveShield(u);
  const a = abilOf(u);
  // its When Deployed and "when you deploy a leader" reactions (Droid Manufactory): one window
  const own = a.deployed ? [{ seat: p, src: u, key: `dep:${u}`, label: `${nameOf(u)}: When Deployed`, run: () => { if (isUnit(u)) a.deployed({ me: u, p, ev: {} }); } }] : [];
  emit('leaderDeployed', { u, p }, [...own, ...plotItems(p)]);   // Plot: each Plot card in p's resources triggers
  sweep();
}
/** Can this leader be deployed as a Pilot upgrade ("Deploy this leader as an upgrade on a friendly Vehicle unit without a Pilot on it")? */
const pilotDeploy = u => /as an upgrade on a friendly Vehicle/.test(data(u).epic || '');
/** The action abilities p can use now: [{ id, u, label, cost, run, can }]. */
export function listAbilities(p) {
  const g = G(), out = [];
  const add = (u, entry, i) => out.push({ id: `${u}:${i}`, u, ...entry });
  const lead = P(p).lead;
  if (lead !== undefined) {
    const c = card(lead);
    const epicCost = abilOf(lead).epicCost;   // "Action [C=3, Exhaust]: If you control 6 or more resources, deploy this leader" (Admiral Trench)
    // an action that deploys (epicCost) is not the once-a-game Epic Action: it can be used again after the leader comes back
    if ((epicCost || !c.eu) && canDeploy(lead, p)) add(lead, { label: `Deploy ${nameOf(lead)}${pilotDeploy(lead) ? ' as a unit' : ''}`, deploy: true, epic: !epicCost, cost: epicCost || {}, run: () => { if (!epicCost) c.eu = 1; deployLeader(lead, p); } }, 'e');
    // Jump to Lightspeed: "… choose one: Deploy this leader. Deploy this leader as an upgrade on a friendly Vehicle unit without a Pilot on it."
    if (!c.eu && pilotDeploy(lead) && canDeploy(lead, p) && units(p).some(h => canPilot(lead, h))) add(lead, { label: `Deploy ${nameOf(lead)} as a Pilot upgrade`, deploy: true, epic: true, cost: {}, run: () => {
      c.eu = 1;
      deployPilot(lead, pickUnit(p, `Deploy ${nameOf(lead)} as a Pilot on`, units(p).filter(x => canPilot(lead, x)), { hint: 'ally' }), p);
    } }, 'p');
    (abilOf(lead).action || []).forEach((e, i) => add(lead, e, i));
  }
  for (const u of units(p)) {
    if (!abilLost(u)) (abilOf(u).action || []).forEach((e, i) => add(u, e, i));
    for (const up of card(u).ups) if (ctrlOf(up) === p) (abilOf(up).action || []).forEach((e, i) => add(up, e, i));   // a Pilot's or a leader upgrade's own actions
  }
  // actions other cards give a unit (Satine Kryze: every unit; Strategic Acumen: the attached unit)
  for (const u of units(p)) if (!(isLeader(u) && abilLost(u))) for (const s of sources()) { const ga = abilOf(s).giveAction; if (ga) (ga(s, u) || []).forEach((e, i) => add(u, e, `g${s}.${i}`)); }
  // "Any player may use this ability" (Mercenary Gunship)
  for (const u of units(other(p))) if (!abilLost(u)) (abilOf(u).anyAction || []).forEach((e, i) => add(u, { ...e, any: true }, `a${i}`));
  const b = P(p).base, bc = card(b);
  const be = (REG.abil[bc.id] || {}).epic;
  // a base's epic action: a function, or { run, cost?, can? } (A Lawless Time: "Epic Action [C=1]: …")
  if (be && !bc.eu) add(b, { label: `${nameOf(b)}: epic action`, epic: true, cost: be.cost || {}, ...(be.can ? { can: be.can } : {}), run: be.run || be }, 'e');
  ((REG.abil[bc.id] || {}).action || []).forEach((e, i) => add(b, e, i));   // a base's action abilities (Legends of the Force)
  return out.filter(a => abilityUsable(p, a));
}
function abilityUsable(p, a) {
  const c = a.cost || {};
  const cc = card(a.u);
  if (c.exh && cc.x) return false;
  if (c.res && !canPay(p, halved(p, c.res))) return false;
  if (c.defeatFriendly && units(p).filter(x => x !== a.u).length === 0) return false;
  if (c.force && !forceWith(p)) return false;
  if (c.exhFriendly && !units(p).some(x => !card(x).x)) return false;
  if (c.discard && P(p).hand.length < c.discard) return false;   // discard N cards (Bail Organa: 2)
  if (c.dmgFriendly && !units(p).length) return false;
  if (c.round && cc.ur === G().round) return false;   // once each round
  if (a.can && !a.can({ me: a.u, p, ev: {} })) return false;
  return true;
}
function useAbility(p, id) {
  const a = listAbilities(p).find(x => x.id === id);
  if (!a) throw new Error('ability not usable');
  const c = a.cost || {};
  if (a.epic && a.u !== undefined && !a.deploy) card(a.u).eu = 1;
  if (c.exh) exhaust(a.u);
  if (c.res) pay(p, halved(p, c.res), { what: nameOf(a.u) });
  if (c.round) card(a.u).ur = G().round;
  if (c.baseDmg) damageBase(p, c.baseDmg);
  if (c.defeatSelf) defeat(a.u);
  if (c.defeatFriendly) { const t = pickUnit(p, 'Defeat a friendly unit', units(p).filter(x => x !== a.u), { hint: 'sac' }); defeat(t); }
  for (let k = 0; k < (c.discard || 0); k++) { const t = pickUnit(p, 'Discard a card from your hand', P(p).hand, { hint: 'worst' }); discardFromHand(p, t); }
  if (c.dmgFriendly) { const t = pickUnit(p, `Deal ${c.dmgFriendly} damage to a friendly unit`, units(p), { hint: 'sac' }); damage(t, c.dmgFriendly); }
  if (c.defeatUp && a.up !== undefined) { detach(a.up, 'disc'); say(`${nameOf(a.up)} is defeated`); }
  if (c.bounceSelf) bounce(a.u);
  if (c.exhFriendly) { const t = pickUnit(p, 'Exhaust a friendly unit', units(p).filter(x => !card(x).x), { hint: 'sac' }); exhaust(t); }
  say(`${seatName(p)} uses ${nameOf(a.u)}: ${a.label}`);
  if (c.force) useForce(p);
  as(a.u, p, () => a.run({ me: a.u, p, ev: {} }));
  sweep();
}

// ---------------------------------------------------------------------------------------------
// The flow: setup, rounds, phases
// ---------------------------------------------------------------------------------------------
function makeDeck(p, spec) {
  const g = G();
  const d = deckFor(spec);
  const pz = g.p[p];
  const lead = newCard(d.leader, p); g.c[lead].z = 'lead'; pz.lead = lead; pz.ldr = lead;
  const base = newCard(d.base, p); g.c[base].z = 'base'; pz.base = base;
  for (const [id, n] of Object.entries(d.deck)) for (let k = 0; k < n; k++) { const u = newCard(id, p); g.c[u].z = 'deck'; pz.deck.push(u); }
  shuffleDeck(p);
}
function setup(st, rng) {
  const options = st.options || {};
  const pick = (v, n) => v === 'random' ? SAMPLE_KEYS[Math.floor(rng() * SAMPLE_KEYS.length)] : v;
  st.g = {
    n: 1, c: {}, p: [0, 1].map(() => ({ deck: [], hand: [], disc: [], res: [], ground: [], space: [] })), fx: [], ph: newPh(), round: 0, phase: 'setup', step: 'first',
    act: null, init: 0, passed: [0, 0], prevPass: 0, claimed: 0, pend: null, snap: null, ask: null, mull: 0, winner: -1, peek: [[], []], evRound: [0, 0], lastAttacker: -1, force: [0, 0],
  };
  const g = st.g;
  enter(st, rng);
  makeDeck(0, pick(options.deck0, 0));
  makeDeck(1, pick(options.deck1, 1));
  begin({ t: '_start' });
}

const snapshot = () => { const { pend, snap, ask, ...rest } = G(); return JSON.stringify({ g: rest, rng: currentSt().rng, log: currentSt().log.length }); };
const currentSt = () => curSt;
let curSt = null;
function begin(a) {
  const g = G();
  g.snap = snapshot();
  g.pend = { a, ans: [] };
  run();
}
function restore() {
  const st = curSt, { pend, snap } = st.g;
  const o = JSON.parse(snap);
  st.g = { ...o.g, pend, snap, ask: null };
  st.rng = o.rng; st.log.length = o.log;
}
function run() {
  const st = curSt;
  resetAnswers();
  const g = G();
  g.ask = null;
  try {
    exec(g.pend.a);
    settle();
    G().pend = null; G().snap = null;
  } catch (e) {
    if (e instanceof Need) { G().ask = e.q; return; }
    if (e instanceof End) { G().pend = null; G().snap = null; finishGame(); return; }
    throw e;
  }
}
function finishGame() {
  const g = G();
  const dead = g.lost !== undefined ? [g.lost] : [0, 1].filter(p => baseLeft(p) <= 0);
  g.phase = 'over'; g.step = 'over'; g.ask = null;
  g.winner = dead.length === 2 ? -1 : other(dead[0]);
  g.draw = dead.length === 2;
}

function exec(a) {
  const g = G();
  const p = a.seat;
  // "its controller's next action must be an attack with that unit" (Give In to Your Anger) lasts one action
  if (['play', 'attack', 'ability', 'init', 'pass'].includes(a.t)) g.fx = g.fx.filter(f => !(f.k === 'mustAttack' && f.p === p));
  // the action in progress (Secrets of Power): "your first action" (Confidence in Victory) counts ph.acts; "an opponent
  // attacked your base during their previous action" (Fully Armed and Operational) reads ph.lastAct[q].base
  const counted = g.step === 'act' && ['play', 'attack', 'ability', 'init', 'pass'].includes(a.t);
  if (counted) g.cur = { p, base: false };
  execAction(a, p);
  if (counted && G().ph) { const h = G().ph; h.acts = h.acts || [0, 0]; h.lastAct = h.lastAct || [null, null]; h.acts[p]++; h.lastAct[p] = G().cur; }
  G().cur = null;
}
function execAction(a, p) {
  const g = G();
  switch (a.t) {
    case '_start': {
      const w = Math.floor(rnd() * 2);
      const who = choose(w, 'You won the flip. Who takes the initiative?', [['me', 'I do'], ['opp', 'My opponent']]);
      g.init = who === 'sme' ? w : other(w);
      say(`${seatName(w)} wins the flip; ${seatName(g.init)} takes the initiative`);
      for (const q of [g.init, other(g.init)]) draw(q, startHand(q));
      g.step = 'mull'; g.mull = g.init;
      break;
    }
    case 'mull': {
      if (a.yes) {
        const z = P(p);
        for (const u of z.hand.slice()) moveTo(u, 'deck');
        shuffleDeck(p); draw(p, startHand(p));
        say(`${seatName(p)} takes a mulligan`);
      }
      if (p === g.init) g.mull = other(p); else { g.step = 'res'; g.mull = -1; }
      break;
    }
    case 'res': {
      if (g.step === 'res') {
        addResource(p, a.card, { ready: true });
        if (P(0).res.length >= 2 && P(1).res.length >= 2) startRound();
      } else {   // regroup: 0 or 1
        if (a.card !== undefined) { addResource(p, a.card); say(`${seatName(p)} resources a card`); } else say(`${seatName(p)} does not resource a card`);
        if (p === g.init) g.rseat = other(p); else endRegroup();
      }
      break;
    }
    case 'play': { g.prevPass = 0; const f = discPlay(p, a.card); playCard(p, a.card, { to: a.to, alt: a.alt, smug: a.smug, ...(a.pilot ? { pilot: 1 } : {}), ...(f || {}) }); rotate(); break; }
    case 'attack': g.prevPass = 0; doAttack(a.unit, a.target === 'base' ? 'base' : Number(a.target), {}); rotate(); break;
    case 'ability': g.prevPass = 0; useAbility(p, a.id); rotate(); break;
    case 'init': {
      const after = g.prevPass;   // right after the opponent passed: the phase ends (CR 1.15.5c)
      g.init = p; g.claimed = 1; g.passed[p] = 1; g.prevPass = 0;
      say(`${seatName(p)} takes the initiative`);
      emit('takeInit', { p });
      sweep();
      if (g.passed[other(p)] || after) endAction(); else g.act = other(p);
      break;
    }
    case 'pass': {
      say(`${seatName(p)} passes`);
      if (g.prevPass) { g.passed = [1, 1]; endAction(); } else if (g.passed[other(p)]) { g.passed[p] = 1; endAction(); } else { g.prevPass = 1; g.act = other(p); }
      break;
    }
    default: throw new Error(`unknown action ${a.t}`);
  }
}
/** The starting hand: 6, more or less as the base or the leader says ("Draw 1 less card in your starting hand": REG startHand; a leader's lead.startHand). */
const startHand = p => 6 + ((REG.abil[card(P(p).base).id] || {}).startHand || 0) + ((((REG.abil[card(P(p).ldr).id] || {}).lead) || {}).startHand || 0);   // a leader too (Luke Skywalker, Icons 2027)
/** A base that says "You can't take a mulligan" (Nabat Village). */
export const noMulligan = p => !!(REG.abil[card(P(p).base).id] || {}).noMull;
/** "Take an extra action after this one" (Kazuda Xiono): p acts again once the action in progress ends. */
export const extraAction = p => { G().extra = p + 1; };
function rotate() {
  const g = G(), me = g.act, opp = other(me);
  sweep();
  if (g.step !== 'act') return;
  if (g.extra === me + 1) { g.extra = 0; say(`${seatName(me)} takes an extra action`); return; }
  if (!g.passed[opp]) g.act = opp; else if (g.passed[me]) endAction();
}
function settle() {
  const g = G();
  sweep();
  checkOver();
}
function startRound() {
  const g = G();
  g.round++; g.phase = 'action'; g.step = 'act';
  g.passed = [0, 0]; g.prevPass = 0; g.claimed = 0; g.act = g.init; g.ph = newPh(); g.peek = [[], []];
  say(`— Round ${g.round}: action phase —`);
  for (const q of [g.init, other(g.init)]) {   // delayed: "at the start of the next action phase, defeat a resource"
    const fs = g.fx.filter(f => f.k === 'defeatRes' && f.p === q);
    g.fx = g.fx.filter(f => !(f.k === 'defeatRes' && f.p === q));
    for (const f of fs) { const r = P(q).res; if (r.length) { const u = pickUnit(q, 'Defeat a resource', r, { hint: 'res' }); moveTo(u, 'disc'); say(`${seatName(q)} defeats a resource`); } }
  }
  // delayed: "at the start of the next action phase" (The Eye of Aldhani): { k: 'atAction', p, name } → REG.delayed[name](f)
  const now = g.fx.filter(f => f.k === 'atAction'); g.fx = g.fx.filter(f => f.k !== 'atAction');
  for (const f of now) if (REG.delayed[f.name]) asActor(f.p, () => REG.delayed[f.name](f));
  emit('phaseStart', { round: g.round });
}
function endAction() {
  const g = G();
  // end of the action phase: "this phase" effects expire, delayed ones fire
  defeatAll(g.fx.filter(f => f.k === 'defeatAtRegroup').map(f => f.u).filter(isUnit));
  for (const f of g.fx.filter(f => f.k === 'bounceAtEnd')) if (isUnit(f.u)) bounce(f.u);   // Triple Dark Raid
  for (const f of g.fx.filter(f => f.k === 'controlBack')) if (isUnit(f.u)) { card(f.u).ctrl !== f.p && returnControl(f.u, f.p); }
  g.fx = g.fx.filter(f => f.k !== 'defeatAtRegroup' && f.k !== 'controlBack' && f.k !== 'bounceAtEnd');
  expireFx('phase');
  startRegroup();
}
/** The regroup phase: its start (delayed effects, "when the regroup phase starts"), then draw 2 each and resource. */
function startRegroup() {
  const g = G();
  g.step = 'regroupStart';
  g.phase = 'regroup';
  say('— Regroup phase —');
  // "At the start of the regroup phase": a player who played Final Showdown loses; then delayed effects (fx k 'atRegroup',
  // REG.delayed[name](f)) and triggered abilities (when ev 'regroupStart')
  const lose = g.fx.find(f => f.k === 'loseAtRegroup');
  if (lose) { g.lost = lose.p; say(`${seatName(lose.p)} loses the game (Final Showdown)`); throw new End(); }
  // Confidence in Victory: "At the start of the regroup phase, if you are the only player who controls units in that arena, you win the game"
  for (const f of g.fx.filter(f => f.k === 'winAtRegroup')) {
    const z = f.arena;
    if (P(f.p)[z].length && !P(other(f.p))[z].length) { g.lost = other(f.p); g.wonBy = 'Confidence in Victory'; say(`${seatName(f.p)} is the only player with units in the ${z} arena and wins the game (Confidence in Victory)`); throw new End(); }
  }
  g.fx = g.fx.filter(f => f.k !== 'winAtRegroup');
  const later = g.fx.filter(f => f.k === 'atRegroup');
  g.fx = g.fx.filter(f => f.k !== 'atRegroup');
  for (const f of later) if (REG.delayed[f.name]) asActor(f.p, () => REG.delayed[f.name](f));
  // "at the start of the next regroup phase, return that unit to its owner's hand" (Commandeer)
  const back = g.fx.filter(f => f.k === 'bounceAtRegroup'); g.fx = g.fx.filter(f => f.k !== 'bounceAtRegroup');
  for (const f of back) if (isUnit(f.u)) as(undefined, f.p, () => bounce(f.u));
  sweep();
  emit('regroupStart', { round: g.round });   // "when the regroup phase starts (before drawing cards)": Vergence Temple, Dume
  sweep();
  // "Draw 1 more card during the regroup phase" (Admiral Holdo, Icons 2027): regroupDraw on a friendly unit
  for (const q of [g.init, other(g.init)]) draw(q, 2 + units(q).filter(u => !abilLost(u)).reduce((n, u) => n + (abilOf(u).regroupDraw || 0), 0));
  g.step = 'res'; g.step = 'rres'; g.rseat = g.init;
}
function returnControl(u, p) {
  const g = G(), c = g.c[u];
  const arena = c.z, ups = c.ups.slice(), x = c.x, d = c.d, sh = c.sh, ex = c.ex;
  for (const q of [0, 1]) for (const k of ['ground', 'space']) { const i = g.p[q][k].indexOf(u); if (i >= 0) g.p[q][k].splice(i, 1); }
  c.ctrl = p; g.p[p][arena].push(u); c.x = x; c.d = d; c.sh = sh; c.ex = ex; c.ups = ups;
}
/**
 * "Each opponent can't ready more than 1 ground unit and 1 space unit during the regroup phase" (Count Dooku, Silver-Tongued,
 * Icons 2027: limitReady on an enemy unit): q picks which exhausted unit of each arena readies; returns the ones that stay.
 */
function limitedReady(q) {
  if (!units(other(q)).some(s => !abilLost(s) && abilOf(s).limitReady)) return [];
  const held = [];
  for (const z of ['ground', 'space']) {
    const ex = P(q)[z].filter(u => card(u).x && !cantReady(u) && !(!abilLost(u) && abilOf(u).noReadyIf && abilOf(u).noReadyIf(u)) && !G().fx.some(f => f.k === 'noRegroupReady' && f.u === u));
    if (ex.length < 2) continue;
    const keep = pickUnit(q, `Count Dooku: you can ready only 1 ${z} unit. Which one?`, ex, { hint: 'ally' });
    held.push(...ex.filter(u => u !== keep));
  }
  if (held.length) say(`${seatName(q)} readies only 1 ground and 1 space unit (Count Dooku)`);
  return held;
}
function endRegroup() {
  const g = G();
  g.step = 'readying';
  // "when you ready cards in the regroup phase" (Millennium Falcon) resolves as the step begins, before anything readies
  for (const q of [g.init, other(g.init)]) emit('regroupReady', { p: q });
  // ready everything: cards that do not ready are kept
  const readied = [];
  for (const q of [g.init, other(g.init)]) {
    const held = limitedReady(q);
    for (const u of [...P(q).res, ...units(q), ...(P(q).lead !== undefined ? [P(q).lead] : [])]) {
      if (cantReady(u) || held.includes(u)) continue;
      if (isUnit(u) && !abilLost(u) && abilOf(u).noReadyIf && abilOf(u).noReadyIf(u)) continue;   // Rampart
      if (g.fx.some(f => f.k === 'noRegroupReady' && f.u === u)) continue;   // "doesn't ready during the next regroup phase" (Dryden Vos)
      if (isUnit(u) && card(u).x) readied.push(u);
      card(u).x = 0;
    }
  }
  for (const u of readied) if (isUnit(u)) emit('readied', { u, regroup: true });   // "when attached unit readies" (In Debt to Crimson Dawn)
  expireFx('round');
  sweep();
  // "There is an additional regroup phase after the first regroup phase each round" (Max Rebo): once a round, however many
  if (g.extraRegroup !== g.round && sources().some(s => isUnit(s) && !abilLost(s) && abilOf(s).extraRegroup)) {
    g.extraRegroup = g.round; g.ph = newPh();
    say('— An additional regroup phase (Max Rebo) —');
    startRegroup();
    return;
  }
  startRound();
}

// ---------------------------------------------------------------------------------------------
// The table's hooks
// ---------------------------------------------------------------------------------------------
function toMove(st) {
  const g = st.g;
  if (!g || g.phase === 'over') return null;
  if (g.ask) return g.ask.seat;
  if (g.step === 'mull') return g.mull;
  if (g.step === 'res') return [0, 1].filter(p => g.p[p].res.length < 2);
  if (g.step === 'rres') return g.rseat;
  if (g.step === 'act') return g.act;
  return null;
}
function legalActions(st, seat) {
  const g = st.g;
  enter(st);
  const mv = toMove(st);
  const who = Array.isArray(mv) ? mv : mv == null ? [] : [mv];
  if (!who.includes(seat)) return [];
  if (g.ask) return g.ask.opts.map(o => ({ t: 'ans', seat, v: o.v }));
  const out = [];
  if (g.step === 'mull') return noMulligan(seat) ? [{ t: 'mull', seat, yes: false }] : [{ t: 'mull', seat, yes: false }, { t: 'mull', seat, yes: true }];
  if (g.step === 'res') return P(seat).hand.map(u => ({ t: 'res', seat, card: u }));
  if (g.step === 'rres') return [{ t: 'res', seat }, ...P(seat).hand.map(u => ({ t: 'res', seat, card: u }))];
  if (g.step !== 'act') return [];
  const p = seat;
  // Give In to Your Anger: this action must be an attack with that unit (on a unit if it can), if able
  const must = g.fx.find(f => f.k === 'mustAttack' && f.p === p && isUnit(f.u) && ctrlOf(f.u) === p && canAttack(f.u));
  if (must) { const ts = attackTargets(must.u), us = ts.filter(t => t !== 'base'); return (us.length ? us : ts).map(t => ({ t: 'attack', seat, unit: must.u, target: t === 'base' ? 'base' : String(t) })); }
  // Smuggle: a resource played for its smuggle cost
  for (const u of P(p).res) smuggleOpts(p, u).forEach((sm, i) => {
    const o = { smug: i + 1 };
    if (data(u).t === 'upgrade') { for (const h of upgradeHosts(p, u)) if (canPlay(p, u, { ...o, to: h })) out.push({ t: 'play', seat, card: u, ...o, to: h }); } else if (canPlay(p, u, o)) out.push({ t: 'play', seat, card: u, ...o });
  });
  for (const u of P(p).hand) {
    const d = data(u);
    if (d.t === 'upgrade') { for (const h of upgradeHosts(p, u)) if (canPlay(p, u, { to: h })) out.push({ t: 'play', seat, card: u, to: h }); } else if (canPlay(p, u)) out.push({ t: 'play', seat, card: u });
    const alt = abilOf(u).altCost;
    if (alt && (d.t === 'event' || d.t === 'unit')) for (const a of P(p).hand.filter(x => x !== u && alt(x))) out.push({ t: 'play', seat, card: u, alt: a });
    // Piloting (Jump to Lightspeed): the unit as an upgrade on a friendly Vehicle without a Pilot, for its Piloting cost
    if (d.t === 'unit' && pilotingCost(u) !== null) for (const h of units(p).filter(x => canPilot(u, x))) if (canPlay(p, u, { pilot: 1, to: h })) out.push({ t: 'play', seat, card: u, to: h, pilot: 1 });
  }
  // cards an ability lets you play from your discard pile (Aid from the Innocent, Second Chance) or that say so (Brutal Traditions);
  // the opponent's discard pile only through a lasting effect naming p (Stolen AT-Hauler, Obi-Wan Kenobi)
  for (const u of [...P(p).disc, ...P(other(p)).disc]) {
    const o = discPlay(p, u); if (!o) continue;
    if (data(u).t === 'upgrade') { for (const h of upgradeHosts(p, u)) if (canPlay(p, u, { ...o, to: h })) out.push({ t: 'play', seat, card: u, to: h }); } else if (canPlay(p, u, o)) out.push({ t: 'play', seat, card: u });
  }
  for (const u of units(p)) if (canAttack(u)) for (const t of attackTargets(u)) out.push({ t: 'attack', seat, unit: u, target: t === 'base' ? 'base' : String(t) });
  for (const a of listAbilities(p)) out.push({ t: 'ability', seat, id: a.id });
  if (!g.claimed) out.push({ t: 'init', seat });
  out.push({ t: 'pass', seat });
  return out;
}
const key = a => JSON.stringify(Object.keys(a).sort().map(k => [k, String(a[k])]));
function isLegal(st, a) {
  const g = st.g;
  if (g.ask && a.t !== 'ans') return 'Answer the question first';
  if (!g.ask && a.t === 'ans') return 'Nothing to answer';
  const legal = legalActions(st, a.seat);
  const k = key(a);
  return legal.some(x => key(x) === k) || 'Not a legal move';
}
/**
 * Everything hidden from `seat`: both decks in order, the other seat's hand and face-down resources, the cards it knows
 * (common/lib/known.js) and the cards it has looked at. A move that changes any of it showed that seat something, so it
 * cannot be taken back (canUndo). Random draws and shuffles are already blocked by the engine.
 */
const hiddenSig = (g, seat) => JSON.stringify([g.p.map(z => z.deck), g.p[other(seat)].hand, g.p[other(seat)].res, g.known && g.known[seat], g.peek[seat]]);
const whereOf = g => u => (g.c[u] && g.c[u].z === 'hand' ? `hand:${g.c[u].own}` : '');
function apply(st, a, rng) {
  const before = st.g && st.g.p && a.seat !== undefined && a.seat >= 0 ? hiddenSig(st.g, a.seat) : null;
  applyMove(st, a, rng);
  if (st.g.known) refresh(st.g, whereOf(st.g));
  st.showed = before === null || hiddenSig(st.g, a.seat) !== before;
}
function applyMove(st, a, rng) {
  curSt = st;
  enter(st, rng);
  const g = st.g;
  if (g.ask && a.t === 'ans') {
    g.pend.ans.push(a.v);
    restore();
    enter(st, rng);
    run();
  } else {
    begin(a);
  }
}
const rules = {
  id: 'starWarsUnlimited',
  name: 'Star Wars: Unlimited',
  minPlayers: 2,
  maxPlayers: 2,
  options: [
    ...[0, 1].map(n => ({ key: `deck${n}`, default: n ? 'vader' : 'luke', choices: [...DECK_TILES.map(t => ({ ...t, title: `Seat ${n + 1}: ${t.title}` })), { value: 'random', title: `Seat ${n + 1}: a random sample deck`, detail: 'One of the sample decks, drawn when the game starts.', icon: '🎲', hint: 'A sample deck chosen at random.' }] })),
  ],
  speed: { penalties: {}, actions: { ans: 'Answer', play: 'Play a card', attack: 'Attack', ability: 'Use an ability', init: 'Take the initiative', pass: 'Pass', res: 'Resource a card', mull: 'Mulligan' }, maxTurns: 400, note: 'Every choice is one move.' },
  setup: (st, rng) => { curSt = st; setup(st, rng); },
  toMove,
  legalActions,
  isLegal,
  apply,
  isOver: st => st.g.phase === 'over',
  // takebacks (../common/board/engine.js): your own last move, if it drew nothing and showed you nothing hidden
  canUndo: st => !st.showed,
  bot: (st, seat, rng, level) => botMove(st, seat, rng, level),
  score: st => [0, 1].map(p => { enter(st); return baseLeft(p); }),
  outcome(st) {
    const g = st.g; enter(st);
    if (g.draw || g.winner < 0) return { winners: [0, 1], title: 'A draw', detail: 'Both bases fell together' };
    const w = g.winner;
    return { winners: [w], ranking: [w, other(w)], title: `${st.seats[w].name} wins`, detail: g.wonBy ? `${st.seats[w].name} won at the start of the regroup phase (${g.wonBy})` : g.lost !== undefined ? `${st.seats[other(w)].name} lost at the start of the regroup phase (Final Showdown)` : `${st.seats[other(w)].name}'s base was destroyed in round ${g.round}` };
  },
};
export const secrets = (st, seat) => {
  const g = st.g; if (!g || !g.p || !g.p[seat]) return null; enter(st);
  const peek = (g.peek[seat] || []).filter(u => g.c[u]).map(u => nameOf(u));
  // "You may look at the top card of your deck at any time" (Hondo Ohnaka: abilOf(u).seeTop)
  const top = g.p[seat].deck[g.p[seat].deck.length - 1];
  const seeTop = top !== undefined && units(seat).some(u => !abilLost(u) && abilOf(u).seeTop);
  return { Hand: g.p[seat].hand.map(u => nameOf(u)), ...(peek.length ? { 'You looked at': peek } : {}), ...(seeTop ? { 'Top of your deck': [nameOf(top)] } : {}) };
};
export { toMove as moverOf, legalActions as legalOf, isLegal as legalCheck, CARDS, enter };
export default rules;
