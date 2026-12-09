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
  discardFromHand, addResource, expireFx, addFx, damage, damageBase, healBase, giveShield, exhaust, ready, sweep, defeat, defeatAll, emit, fireSelf, selfItems, abilOf, abilLost,
  sources, rnd, choose, topCards, arenaOf, ph, End, checkOver, seatName, asActor, cantReady, bounce, detach,
} from './core.js';
import { refresh } from '../common/lib/known.js?v=20261208';
import { deckFor, DECK_TILES, SAMPLE_KEYS } from './data.js';
import './cards.js';
// later sets, in release order: one file each (cards-shd.js, cards-twi.js, …), registered after Spark of Rebellion

import { botMove } from './bot.js';

export const MIN_START = 6;

/** Per-phase facts. attacks: [{ u, t, p }] every attack (t: a uid or 'base'); discarded: [{ u, p, from: 'hand' | 'deck' }]. */
export const newPh = () => ({ defeated: [], left: [], played: [[], []], attacked: [], baseDmg: [0, 0], dealt: [0, 0], cards: [[], []], attacks: [], discarded: [] });

// ---------------------------------------------------------------------------------------------
// Costs and playing a card
// ---------------------------------------------------------------------------------------------
/**
 * The aspect penalty: 2 for every aspect icon on the card that the leader and base do not both... match one for one.
 * o.asp: the icons to check instead of the card's (a Smuggle cost's). The card's own ignoreAsp(u, p, o) may ignore
 * its penalty (true) or some icons ([aspect]); another card's noPenalty(s, p, u) ignores it all.
 */
export function aspectPenalty(p, u, o = {}) {
  if (sourcesAny(s => abilOf(s).noPenalty && abilOf(s).noPenalty(s, p, u))) return 0;
  const ign = abilOf(u).ignoreAsp ? abilOf(u).ignoreAsp(u, p, o) : null;
  if (ign === true) return 0;
  const have = [...aspectsOf(P(p).ldr), ...aspectsOf(P(p).base)];
  const list = (o.asp || aspectsOf(u)).slice();
  if (Array.isArray(ign)) for (const a of ign) { const i = list.indexOf(a); if (i >= 0) list.splice(i, 1); }
  let pen = 0;
  for (const a of list) { const i = have.indexOf(a); if (i >= 0) have.splice(i, 1); else pen += 2; }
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
  const n = P(p).res.length, r = readyRes(p).length;
  const target = Math.max(0, Math.min(n - 1, r - cost));
  moveTo(u, 'out');
  const rest = P(p).res, rdy = rest.filter(x => !card(x).x);
  while (rdy.length > target) exhaust(rdy.pop());
  for (const x of rest) if (rdy.length < target && card(x).x) { card(x).x = 0; rdy.push(x); }
  const top = P(p).deck[P(p).deck.length - 1];
  if (top !== undefined) { addResource(p, top); say(`${seatName(p)} puts the top card of their deck into play as a resource`); }
  if (sm.dmgFriendly) { const t = pickUnit(p, `Smuggle cost: deal ${sm.dmgFriendly} damage to a friendly unit`, units(p), { hint: 'sac' }); if (t !== null) damage(t, sm.dmgFriendly); }
}
/** Cards p may play from the discard pile now, with the play's options (a lasting effect k 'playDisc', or the card's own fromDisc(u, p)). */
export function discPlay(p, u) {
  if (card(u).z !== 'disc' || card(u).own !== p) return null;
  const f = G().fx.find(x => x.k === 'playDisc' && x.u === u && x.p === p);
  if (f) return { free: !!f.free };
  const own = abilOf(u).fromDisc;
  return own ? own(u, p) : null;
}
const sourcesAny = fn => sources().some(s => ctrlOf(s) !== undefined && fn(s));
/** What p pays to play u now: printed cost and the aspect penalty, then increases, then reductions (never below 0). */
export function playCost(p, u, o = {}) {
  if (o.free) return 0;
  let inc = 0, dec = o.reduce || 0;
  const sm = o.smug ? smuggleOpts(p, u)[o.smug - 1] : null;
  const base = sm ? sm.cost + aspectPenalty(p, u, { ...o, asp: sm.asp }) : (data(u).cost || 0) + (o.noPenalty ? 0 : aspectPenalty(p, u, o));
  const self = abilOf(u).costSelf; if (self) { const d = self(u, p); if (d > 0) inc += d; else dec -= d; }
  for (const s of sources()) { const f = abilOf(s).costMod; if (!f) continue; const d = f(s, p, u, o) || 0; if (d > 0) inc += d; else dec -= d; }
  for (const f of G().fx) if (f.k === 'cost' && f.p === p && costReq(f.req, u)) dec += -f.n;
  return Math.max(0, base + inc - dec);
}
function costReq(req, u) {
  if (!req) return true;
  if (req.notAsp && req.notAsp.some(a => aspectsOf(u).includes(a))) return false;
  if (req.type && data(u).t !== req.type) return false;
  if (req.unit && data(u).t !== 'unit') return false;
  return true;
}
export function pay(p, n) {
  const r = readyRes(p);
  for (let k = 0; k < n; k++) exhaust(r[k]);
}
/** Is a card of the hand ok to play (cost, bans and a host for an upgrade)? */
export function canPlay(p, u, o = {}) {
  const d = data(u);
  if (d.t === 'leader' || d.t === 'base' || d.t === 'token') return false;
  if (units(other(p)).some(x => card(x).named === d.n && !abilLost(x))) return false;
  if (o.smug) { const sm = smuggleOpts(p, u)[o.smug - 1]; if (!sm || (sm.dmgFriendly && !units(p).length)) return false; }
  if (d.t === 'upgrade' && o.to === undefined) return upgradeHosts(p, u).some(h => readyRes(p).length >= playCost(p, u, { ...o, to: h }));
  if (readyRes(p).length < playCost(p, u, o)) return false;
  return true;
}
/** Units an upgrade may attach to ("Attach to a non-VEHICLE unit", "a friendly unit", "a non-leader unit", …). */
export function upgradeHosts(p, u) {
  const m = /^Attach to an? (friendly )?(non-)?(\w+ )?unit/i.exec(data(u).text || '');
  return [...units(p), ...units(other(p))].filter(h => {
    if (!m) return true;
    if (m[1] && ctrlOf(h) !== p) return false;
    if (!m[3]) return true;
    const w = m[3].trim(), has = /^leader$/i.test(w) ? isLeader(h) : hasTrait(h, w);
    return m[2] ? !has : has;
  });
}
/** Play card u from p's hand (or elsewhere with o.from): o = { free, reduce, ready, to, alt, noPenalty }. */
export function playCard(p, u, o = {}) {
  const d = data(u);
  const cost = playCost(p, u, o);
  o = { ...o, from: o.from || card(u).z };
  if (o.smug) paySmuggle(p, u, cost, smuggleOpts(p, u)[o.smug - 1]);
  else if (o.alt !== undefined) { discardFromHand(p, o.alt); } else pay(p, cost);
  G().fx = G().fx.filter(f => !(f.k === 'playDisc' && f.u === u));
  const extra = sources().filter(s => abilOf(s).extraCost && ctrlOf(s) !== p).map(s => abilOf(s).extraCost(s, p, u)).filter(Boolean);
  for (const e of extra) if (e.baseDmg) damageBase(p, e.baseDmg);
  consumeCostFx(p, u);
  say(`${seatName(p)} plays ${d.n}${cost ? ` (${cost})` : ''}`);
  ph().played[p].push(u);
  const g = G();
  if (d.t === 'event') {
    moveTo(u, 'disc'); g.c[u].z = 'disc';
    const ev = abilOf(u).event;
    const blocked = g.evRound[p] !== g.round && sources().some(s => abilOf(s).eventBlock && abilOf(s).eventBlock(s, p));   // Relentless
    g.evRound[p] = g.round;
    if (blocked) say(`${d.n} loses all abilities (Relentless)`);
    else if (ev) asActor(p, () => ev({ me: u, p, ev: o }));
    emit('played', { u, p, t: 'event', smug: !!o.smug, from: o.from });
    sweep();
  } else if (d.t === 'unit') {
    moveTo(u, d.ar[0], p);
    const c = g.c[u]; c.ent = g.round; c.pf = o.from;
    if (!(o.ready || abilOf(u).entersReady)) c.x = 1;
    if (o.fx) for (const f of o.fx) addFx({ ...f, u });
    if (hasKw(u, 'shielded')) giveShield(u);
    // When Played, Ambush and other cards' "when a unit is played" reactions: one window (CR 7.6.10; Forceteki AmbushAbility)
    const own = selfItems(u, 'played', { o });
    if (hasKw(u, 'ambush')) own.push({ seat: p, key: `ambush:${u}`, label: `${d.n}: Ambush`, last: true, run: () => { if (isUnit(u) && hasKw(u, 'ambush')) ambush(u); } });
    emit('played', { u, p, t: 'unit', smug: !!o.smug, from: o.from }, own);
    sweep();
  } else if (d.t === 'upgrade') {
    const hosts = upgradeHosts(p, u);
    const host0 = hosts;
    let host = o.to !== undefined ? o.to : pickUnit(p, `Attach ${d.n} to`, hosts, { hint: 'ally' });
    attach(u, host, p, o);
    emit('played', { u, p, t: 'upgrade', host, smug: !!o.smug, from: o.from });
    sweep();
  }
}
function consumeCostFx(p, u) {
  const g = G();
  g.fx = g.fx.filter(f => !(f.k === 'cost' && f.p === p && f.once && costReq(f.req, u)));
}
export function attach(u, host, p, o = {}) {
  const g = G();
  moveTo(u, 'out'); g.c[u].z = 'up'; g.c[u].on = host; g.c[u].ctrl = p;
  removeLists(u);
  g.c[host].ups.push(u);
  say(`${nameOf(u)} attaches to ${nameOf(host)}`);
  const a = abilOf(u);
  asActor(p, () => {
    if (a.played && !o.noPlay) a.played({ me: u, p, ev: { host, smug: !!o.smug, from: o.from } });
    if (a.onAttach) a.onAttach({ me: u, p, ev: { host } });
  });
  g.c[host].upPlayed = g.round;
  sweep();
}
const removeLists = u => { for (const q of [0, 1]) for (const k of ['deck', 'hand', 'disc', 'res', 'ground', 'space']) { const i = G().p[q][k].indexOf(u); if (i >= 0) G().p[q][k].splice(i, 1); } };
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
  let cands = units(q).filter(t => (arenaOf(t) === arena || (ground && arenaOf(t) === 'ground')) && !(kwOf(t).untargetable && !kwOf(t).sentinel));
  const sab = k.saboteur || (o.kw && o.kw.saboteur) || o.sab;
  const sents = units(q).filter(t => arenaOf(t) === arena && hasKw(t, 'sentinel'));
  if (sents.length && !sab) return cands.filter(t => sents.includes(t));
  if (!o.noBase && !k.noBase) cands = [...cands, 'base'];
  return cands;
}
const pickTarget = (p, u, ts) => {
  const v = ask1(p, `${nameOf(u)} attacks:`, ts.map(t => t === 'base' ? { v: 'base', label: `${seatName(other(p))}'s base` } : { v: `c${t}`, u: t, label: nameOf(t) }), { hint: 'foe' });
  return v === 'base' ? 'base' : Number(v.slice(1));
};
export const canAttack = (u, o = {}) => isUnit(u) && (o.any || !card(u).x) && !abilBlocksAttack(u) && attackTargets(u, o).length > 0;
const abilBlocksAttack = u => sources().some(s => abilOf(s).cantAttack && abilOf(s).cantAttack(s, u));
/** "Attack with a unit": the player picks the attacker and its target; returns false when nothing can attack. */
export function attackWith(p, o = {}) {
  const cands = units(p).filter(u => (!o.filter || o.filter(u)) && canAttack(u, o));
  if (!cands.length) return false;
  const u = pickUnit(p, o.prompt || 'Attack with', cands, { hint: 'ally' });
  if (u === null) return false;
  const ts = attackTargets(u, o);
  const t = pickTarget(p, u, ts);
  doAttack(u, t, { ...o, p: (o.p || 0) + (o.bonusFn ? o.bonusFn(u) : 0) + (o.bonusT ? o.bonusT(u, t) : 0), dp: (o.dp || 0) + (o.dpT ? o.dpT(u, t) : 0) || undefined });
  return true;
}
/** Resolve one attack (rules 6.3): exhaust, begin, combat damage, end. o: { p, kw, first, defeatSelf, sab, noBase }. */
export function doAttack(u, t, o = {}) {
  const g = G(), p = ctrlOf(u), q = other(p);
  g.atk = { u, t, o: Object.fromEntries(Object.entries(o).filter(([k, v]) => ['p', 'kw', 'first', 'defeatSelf', 'sab', 'noBase', 'dp', 'ambush'].includes(k) && v !== undefined)) };
  g.lastAttacker = u;
  ph().attacked.push(u);
  ph().attacks.push({ u, t, p });
  exhaust(u);
  say(`${nameOf(u)} attacks ${t === 'base' ? `${seatName(q)}'s base` : nameOf(t)}`);
  const k = kwOf(u);
  if (k.first) g.atk.o.first = true;
  if (k.restore) healBase(p, k.restore);
  if (t !== 'base' && (k.saboteur) && isUnit(t) && card(t).sh) { card(t).sh = 0; say(`${nameOf(t)}'s Shield tokens are defeated`); }
  // On Attack, the defender's When Attacked and reactions to the attack: one window
  emit('attackBegins', { u, t }, [...selfItems(u, 'attack', { t }), ...(t !== 'base' && isUnit(t) ? selfItems(t, 'defend', { by: u }) : [])]);
  sweep();
  const aliveA = isUnit(u);
  const tUnit = t !== 'base' && isUnit(t);
  let dealtToUnit = 0, dealtToBase = 0, excess0 = 0, dealtToAtk = 0;
  if (aliveA) {
    const aP = power(u);
    if (t === 'base') { if (aP > 0) { damageBase(q, aP, { by: p, src: u }); dealtToBase = aP; } } else if (tUnit) {
      const exc = () => Math.max(0, aP - remaining(t));
      excess0 = exc();
      const shielded = card(t).sh > 0;
      if (g.atk.o.first) {
        const before = exc();
        dealtToUnit = damage(t, aP, { defer: true, combat: true });
        if (hasKw(u, 'overwhelm') && !shielded && before > 0) { damageBase(q, before, { by: p, src: u }); dealtToBase = before; }
        sweep();
        if (isUnit(t) && isUnit(u)) dealtToAtk = damage(u, power(t), { defer: true, combat: true });
      } else {
        const dP = power(t);
        const excess = exc();
        dealtToUnit = damage(t, aP, { defer: true, combat: true });
        dealtToAtk = damage(u, dP, { defer: true, combat: true });
        if (hasKw(u, 'overwhelm') && !shielded && excess > 0) { damageBase(q, excess, { by: p, src: u }); dealtToBase = excess; }
      }
    } else if (hasKw(u, 'overwhelm') && aP > 0) { damageBase(q, aP, { by: p, src: u }); dealtToBase = aP; }
  }
  if (dealtToUnit || dealtToBase) {
    if (g.atk.o.defeatSelf && isUnit(u)) { sweep(); defeat(u); }
    if (isUnit(u)) fireSelf(u, 'combat', { t, toBase: !!dealtToBase, toUnit: dealtToUnit, tUnit });
  }
  sweep();
  // "when a unit is dealt combat damage" (Phase-III Dark Trooper, Tarfful): the unit, how much, and whether it survived
  for (const [x, n] of [[t, dealtToUnit], [u, dealtToAtk]]) if (x !== 'base' && n > 0) emit('combatDamaged', { u: x, n, alive: isUnit(x), atk: u });
  const defeatedT = t !== 'base' && !isUnit(t);
  if (isUnit(u)) fireSelf(u, 'completes', { t, defeated: defeatedT, excess: excess0 });
  emit('attackEnds', { u, t });
  g.atk = null;
  expireFx('attack');
  sweep();
}

// ---------------------------------------------------------------------------------------------
// Leaders and action abilities
// ---------------------------------------------------------------------------------------------
const epicNeed = u => { const m = /(\d+) or more resources/.exec(data(u).epic || ''); return m ? Number(m[1]) : 99; };
/** Flip a leader into play as a unit (ready, in the ground arena). */
export function deployLeader(u, p) {
  const g = G(), c = g.c[u];
  removeLists(u);
  c.dep = 1; c.z = 'ground'; c.x = 0; c.ent = g.round; c.ctrl = p;
  g.p[p].ground.push(u); g.p[p].lead = undefined;
  say(`${seatName(p)} deploys ${nameOf(u)}`);
  if (hasKw(u, 'shielded')) giveShield(u);
  const a = abilOf(u);
  if (a.deployed) asActor(p, () => a.deployed({ me: u, p, ev: {} }));
  sweep();
}
/** The action abilities p can use now: [{ id, u, label, cost, run, can }]. */
export function listAbilities(p) {
  const g = G(), out = [];
  const add = (u, entry, i) => out.push({ id: `${u}:${i}`, u, ...entry });
  const lead = P(p).lead;
  if (lead !== undefined) {
    const c = card(lead);
    if (!c.eu && resources(p) >= epicNeed(lead)) add(lead, { label: `Deploy ${nameOf(lead)}`, deploy: true, epic: true, cost: {}, run: () => { c.eu = 1; deployLeader(lead, p); } }, 'e');
    (abilOf(lead).action || []).forEach((e, i) => add(lead, e, i));
  }
  for (const u of units(p)) {
    if (abilLost(u)) continue;
    (abilOf(u).action || []).forEach((e, i) => add(u, e, i));
    // an upgrade's "Attached unit gains: Action …" (Heroic Resolve): the unit's ability, with ev.up the upgrade
    for (const up of card(u).ups) { const g = abilOf(up).grant; if (g && g.action) g.action.forEach((e, i) => add(u, { ...e, up }, `g${up}.${i}`)); }
  }
  // "Any player may use this ability" (Mercenary Gunship)
  for (const u of units(other(p))) if (!abilLost(u)) (abilOf(u).anyAction || []).forEach((e, i) => add(u, { ...e, any: true }, `a${i}`));
  const b = P(p).base, bc = card(b);
  const be = (REG.abil[bc.id] || {}).epic;
  if (be && !bc.eu) add(b, { label: `${nameOf(b)}: epic action`, epic: true, cost: {}, run: be.run || be }, 'e');
  return out.filter(a => abilityUsable(p, a));
}
function abilityUsable(p, a) {
  const c = a.cost || {};
  const cc = card(a.u);
  if (c.exh && cc.x) return false;
  if (c.res && readyRes(p).length < c.res) return false;
  if (c.defeatFriendly && units(p).filter(x => x !== a.u).length === 0) return false;
  if (c.discard && !P(p).hand.length) return false;
  if (c.dmgFriendly && !units(p).length) return false;
  if (a.can && !a.can({ me: a.u, p, ev: {} })) return false;
  return true;
}
function useAbility(p, id) {
  const a = listAbilities(p).find(x => x.id === id);
  if (!a) throw new Error('ability not usable');
  const c = a.cost || {};
  if (a.epic && a.u !== undefined && !a.deploy) card(a.u).eu = 1;
  if (c.exh) exhaust(a.u);
  if (c.res) pay(p, c.res);
  if (c.defeatSelf) defeat(a.u);
  if (c.defeatFriendly) { const t = pickUnit(p, 'Defeat a friendly unit', units(p).filter(x => x !== a.u), { hint: 'sac' }); defeat(t); }
  if (c.discard) { const t = pickUnit(p, 'Discard a card from your hand', P(p).hand, { hint: 'worst' }); discardFromHand(p, t); }
  if (c.dmgFriendly) { const t = pickUnit(p, `Deal ${c.dmgFriendly} damage to a friendly unit`, units(p), { hint: 'sac' }); damage(t, c.dmgFriendly); }
  if (c.defeatUp && a.up !== undefined) { detach(a.up, 'disc'); say(`${nameOf(a.up)} is defeated`); }
  if (c.bounceSelf) bounce(a.u);
  say(`${seatName(p)} uses ${nameOf(a.u)}: ${a.label}`);
  asActor(p, () => a.run({ me: a.u, p, ev: { up: a.up } }));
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
    act: null, init: 0, passed: [0, 0], prevPass: 0, claimed: 0, pend: null, snap: null, ask: null, mull: 0, winner: -1, peek: [[], []], evRound: [0, 0], lastAttacker: -1,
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
  switch (a.t) {
    case '_start': {
      const w = Math.floor(rnd() * 2);
      const who = choose(w, 'You won the flip. Who takes the initiative?', [['me', 'I do'], ['opp', 'My opponent']]);
      g.init = who === 'sme' ? w : other(w);
      say(`${seatName(w)} wins the flip; ${seatName(g.init)} takes the initiative`);
      for (const q of [g.init, other(g.init)]) draw(q, 6);
      g.step = 'mull'; g.mull = g.init;
      break;
    }
    case 'mull': {
      if (a.yes) {
        const z = P(p);
        for (const u of z.hand.slice()) moveTo(u, 'deck');
        shuffleDeck(p); draw(p, 6);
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
    case 'play': g.prevPass = 0; playCard(p, a.card, { to: a.to, alt: a.alt, smug: a.smug, ...(a.disc ? discPlay(p, a.card) : {}) }); rotate(); break;
    case 'attack': g.prevPass = 0; doAttack(a.unit, a.target === 'base' ? 'base' : Number(a.target), {}); rotate(); break;
    case 'ability': g.prevPass = 0; useAbility(p, a.id); rotate(); break;
    case 'init': {
      const after = g.prevPass;   // right after the opponent passed: the phase ends (CR 1.15.5c)
      g.init = p; g.claimed = 1; g.passed[p] = 1; g.prevPass = 0;
      say(`${seatName(p)} takes the initiative`);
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
function rotate() {
  const g = G(), me = g.act, opp = other(me);
  sweep();
  if (g.step !== 'act') return;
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
  emit('phaseStart', { round: g.round });
}
function endAction() {
  const g = G();
  g.step = 'regroupStart';
  // end of the action phase: "this phase" effects expire, delayed ones fire
  defeatAll(g.fx.filter(f => f.k === 'defeatAtRegroup').map(f => f.u).filter(isUnit));
  for (const f of g.fx.filter(f => f.k === 'bounceAtEnd')) if (isUnit(f.u)) bounce(f.u);   // Triple Dark Raid
  for (const f of g.fx.filter(f => f.k === 'controlBack')) if (isUnit(f.u)) { card(f.u).ctrl !== f.p && returnControl(f.u, f.p); }
  g.fx = g.fx.filter(f => f.k !== 'defeatAtRegroup' && f.k !== 'controlBack' && f.k !== 'bounceAtEnd');
  expireFx('phase');
  g.phase = 'regroup';
  say('— Regroup phase —');
  // "At the start of the regroup phase": a player who played Final Showdown loses; then delayed effects (fx k 'atRegroup',
  // REG.delayed[name](f)) and triggered abilities (when ev 'regroupStart')
  const lose = g.fx.find(f => f.k === 'loseAtRegroup');
  if (lose) { g.lost = lose.p; say(`${seatName(lose.p)} loses the game (Final Showdown)`); throw new End(); }
  const later = g.fx.filter(f => f.k === 'atRegroup');
  g.fx = g.fx.filter(f => f.k !== 'atRegroup');
  for (const f of later) if (REG.delayed[f.name]) asActor(f.p, () => REG.delayed[f.name](f));
  emit('regroupStart', {});
  sweep();
  for (const q of [g.init, other(g.init)]) draw(q, 2);
  g.step = 'res'; g.step = 'rres'; g.rseat = g.init;
}
function returnControl(u, p) {
  const g = G(), c = g.c[u];
  const arena = c.z, ups = c.ups.slice(), x = c.x, d = c.d, sh = c.sh, ex = c.ex;
  for (const q of [0, 1]) for (const k of ['ground', 'space']) { const i = g.p[q][k].indexOf(u); if (i >= 0) g.p[q][k].splice(i, 1); }
  c.ctrl = p; g.p[p][arena].push(u); c.x = x; c.d = d; c.sh = sh; c.ex = ex; c.ups = ups;
}
function endRegroup() {
  const g = G();
  g.step = 'readying';
  // "when you ready cards in the regroup phase" (Millennium Falcon) resolves as the step begins, before anything readies
  for (const q of [g.init, other(g.init)]) emit('regroupReady', { p: q });
  // ready everything: cards that do not ready are kept
  for (const q of [g.init, other(g.init)]) {
    for (const u of [...P(q).res, ...units(q), ...(P(q).lead !== undefined ? [P(q).lead] : [])]) {
      if (cantReady(u)) continue;
      card(u).x = 0;
    }
  }
  expireFx('round');
  sweep();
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
  if (g.step === 'mull') return [{ t: 'mull', seat, yes: false }, { t: 'mull', seat, yes: true }];
  if (g.step === 'res') return P(seat).hand.map(u => ({ t: 'res', seat, card: u }));
  if (g.step === 'rres') return [{ t: 'res', seat }, ...P(seat).hand.map(u => ({ t: 'res', seat, card: u }))];
  if (g.step !== 'act') return [];
  const p = seat;
  // Give In to Your Anger: this action must be an attack with that unit (on a unit if it can), if able
  const must = g.fx.find(f => f.k === 'mustAttack' && f.p === p && isUnit(f.u) && ctrlOf(f.u) === p && canAttack(f.u));
  if (must) { const ts = attackTargets(must.u), us = ts.filter(t => t !== 'base'); return (us.length ? us : ts).map(t => ({ t: 'attack', seat, unit: must.u, target: t === 'base' ? 'base' : String(t) })); }
  // Smuggle from the resources, and cards that may be played from the discard pile
  const extra = [...P(p).res.flatMap(u => smuggleOpts(p, u).map((sm, i) => [u, { smug: i + 1 }])), ...P(p).disc.map(u => [u, discPlay(p, u)]).filter(x => x[1]).map(([u]) => [u, { disc: 1 }])];
  for (const [u, k] of extra) {
    const o = k.disc ? discPlay(p, u) : k;
    if (data(u).t === 'upgrade') { for (const h of upgradeHosts(p, u)) if (canPlay(p, u, { ...o, to: h })) out.push({ t: 'play', seat, card: u, ...k, to: h }); } else if (canPlay(p, u, o)) out.push({ t: 'play', seat, card: u, ...k });
  }
  for (const u of P(p).hand) {
    const d = data(u);
    if (d.t === 'upgrade') { for (const h of upgradeHosts(p, u)) if (canPlay(p, u, { to: h })) out.push({ t: 'play', seat, card: u, to: h }); } else if (canPlay(p, u)) out.push({ t: 'play', seat, card: u });
    const alt = abilOf(u).altCost;
    if (alt && (d.t === 'event' || d.t === 'unit')) for (const a of P(p).hand.filter(x => x !== u && alt(x))) out.push({ t: 'play', seat, card: u, alt: a });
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
    return { winners: [w], ranking: [w, other(w)], title: `${st.seats[w].name} wins`, detail: g.lost !== undefined ? `${st.seats[other(w)].name} lost at the start of the regroup phase (Final Showdown)` : `${st.seats[other(w)].name}'s base was destroyed in round ${g.round}` };
  },
};
export const secrets = (st, seat) => { const g = st.g; if (!g || !g.p || !g.p[seat]) return null; enter(st); const peek = (g.peek[seat] || []).filter(u => g.c[u]).map(u => nameOf(u)); return { Hand: g.p[seat].hand.map(u => nameOf(u)), ...(peek.length ? { 'You looked at': peek } : {}) }; };
export { toMove as moverOf, legalActions as legalOf, isLegal as legalCheck, CARDS, enter };
export default rules;
