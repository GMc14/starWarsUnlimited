/**
 * core.js — the engine under Star Wars: Unlimited: card instances, zones, computed power / HP / keywords, damage,
 * defeat, triggers, and the way a decision stops the game and resumes it.
 *
 * ONE ACTION AT A TIME, REPLAYED WITH ITS ANSWERS. A move (a played card, an attack, an ability) runs as plain
 * imperative code. When that code needs a decision (a target, "you may…", an order) it calls ask(); if the player
 * has not answered yet it throws Need, the question is kept in g.ask, and the match waits. The player's answer is
 * appended to g.pend.ans, the state is put back to how it was when the move began (g.snap) and the whole move runs
 * again from the start, this time answering from the list, until it needs the next decision or finishes. Card
 * abilities therefore never keep state between questions, and the game stays plain JSON.
 *
 * State (st = the table's match state): everything of the game is st.g (the table's own fields — seats, log, rng,
 * options — stay outside it).
 *   g.c[uid]   a card: { id, own, ctrl, z, x (exhausted), d (damage), sh, ex (Shield, Experience tokens), ups: [uid],
 *              on (host of an upgrade), dep (leader deployed as a unit), eu (epic action used), ent (round it entered) }
 *   g.p[p]     { deck (top = end), hand, disc, res, ground, space, lead (leader uid), base (base uid) }
 *   g.fx       lasting effects { k, u?, p?, until: 'attack' | 'phase' | 'round', … }
 *   g.ph       per-phase facts the cards ask about (what was defeated, played, attacked, …)
 *   g.force    [p0, p1]: 1 while the Force is with that player (their Force token, Legends of the Force)
 * Module state: S (the match state) and R (its rng) are set by enter(); every function here reads them.
 */
import { CARDS } from './cards-data.js';
import { orderTriggers } from '../common/lib/triggers.js?v=20261208';
import { see } from '../common/lib/known.js?v=20261208';
export { CARDS };

/** Ability registry filled by cards.js: REG.abil[cardId] (see cards.js for the shape). */
export const REG = { abil: {} };
let S = null, R = null, AI = 0;
export const enter = (st, rng) => { S = st; R = rng || null; return st.g; };
export const G = () => S.g;
export const rnd = () => R();
export class Need { constructor(q) { this.q = q; } }
/** Thrown when a base has no HP left: the move stops and the game is over. */
export class End { }
export const checkOver = () => { if ([0, 1].some(p => S.g.c[S.g.p[p].base].d >= CARDS[S.g.c[S.g.p[p].base].id].hp)) throw new End(); };

export const card = u => S.g.c[u];
export const data = u => CARDS[S.g.c[u].id];
export const nameOf = u => data(u).n;
export const ctrlOf = u => S.g.c[u].ctrl;
export const ownerOf = u => S.g.c[u].own;
export const other = p => 1 - p;
export const P = p => S.g.p[p];
export const say = text => S.log.push(text);
export const seatName = p => S.seats[p].name;
export const isLeader = u => data(u).t === 'leader';
export const isUnit = u => !!S.g.c[u] && (S.g.c[u].z === 'ground' || S.g.c[u].z === 'space') && !S.g.c[u].on;
export const inPlay = u => isUnit(u);
export const arenaOf = u => S.g.c[u].z;
export const units = p => [...S.g.p[p].ground, ...S.g.p[p].space];
export const allUnits = () => [...units(S.g.act ?? 0), ...units(other(S.g.act ?? 0))];
/**
 * A card's traits now: printed, plus what lasting effects ({ k: 'trait', u, add?, del? }) and constant abilities
 * (`traits(src, u)` → { add?: [...], del?: [...] }) give or take away while it is a unit in play.
 */
export function traitsOf(u) {
  const pr = data(u).tr || [];
  if (!isUnit(u) && !(S.g.c[u] && S.g.c[u].z === 'lead')) return pr;
  if (tdepth > 2) return pr;
  let out = pr.slice();
  const apply = r => { if (!r) return; for (const t of r.add || []) if (!out.some(x => x.toUpperCase() === t.toUpperCase())) out.push(t); for (const t of r.del || []) out = out.filter(x => x.toUpperCase() !== t.toUpperCase()); };
  tdepth++;
  try { for (const s of sources()) { const fn = abilOf(s).traits; if (fn) apply(fn(s, u)); } } finally { tdepth--; }
  for (const f of S.g.fx) if (f.k === 'trait' && f.u === u) apply(f);
  return out;
}
let tdepth = 0;
export const hasTrait = (u, t) => traitsOf(u).some(x => x.toUpperCase() === t.toUpperCase());
export const isUnique = u => !!data(u).u;
export const costOfCard = u => data(u).cost || 0;
export const aspectsOf = u => data(u).asp || [];
export const hasAspect = (u, a) => aspectsOf(u).includes(a);
export const isNonLeader = u => !isLeader(u);
export const ph = () => S.g.ph;

// ---------------------------------------------------------------------------------------------
// Keywords, power and HP
// ---------------------------------------------------------------------------------------------
const KW_START = /^((?:(?:sentinel|saboteur|overwhelm|ambush|grit|shielded|hidden|raid \d+|restore \d+)\s*)+)/i;
const kwCache = new Map();
/** The keywords printed on a card's text (the side that is in play): { sentinel: true, raid: 2, … }. */
export function printedKw(id, deployed) {
  const key = id + (deployed ? 'u' : '');
  if (kwCache.has(key)) return kwCache.get(key);
  const d = CARDS[id];
  const t = ((d.t === 'leader' ? (deployed ? d.back : d.text) : d.text) || '').replace(/\([^)]*\)/g, ' ').replace(/\{[^}]*\}/g, ' ').trim();
  const kw = {};
  const m = KW_START.exec(t);
  if (m) for (const w of m[1].trim().split(/\s+(?=[a-z])/i)) {
    const mm = /^(\w+)(?:\s+(\d+))?$/.exec(w.trim());
    if (!mm) continue;
    const k = mm[1].toLowerCase();
    if (mm[2]) kw[k] = (kw[k] || 0) + Number(mm[2]); else kw[k] = true;
  }
  kwCache.set(key, kw);
  return kw;
}
const mergeKw = (a, b) => { for (const [k, v] of Object.entries(b || {})) a[k] = typeof v === 'number' ? (a[k] || 0) + v : (a[k] || v); };

export const abilLost = u => S.g.fx.some(f => f.k === 'noAbil' && f.u === u);
const EMPTY = {};
/** The abilities in force on a card now (a leader: its leader side, or its unit side once deployed). */
export function abilOf(u) {
  const a = REG.abil[S.g.c[u].id];
  if (!a) return EMPTY;
  if (data(u).t === 'leader') return (S.g.c[u].dep ? a.unit : a.lead) || EMPTY;
  return a;
}
/** Every card whose constant abilities apply: units, a leader's face-up side, upgrades. */
export function sources() {
  const out = [];
  for (const p of [0, 1]) {
    const z = S.g.p[p];
    for (const u of [...z.ground, ...z.space]) { if (!abilLost(u)) out.push(u); for (const up of S.g.c[u].ups) out.push(up); }
    const l = z.lead;
    if (l !== undefined && !S.g.c[l].dep) out.push(l);
    if (z.base !== undefined) out.push(z.base);
  }
  return out;
}
let depth = 0;
/** { p, h, kw } for a unit in play: printed, tokens, upgrades, lasting effects and everyone's constant abilities. */
export function calc(u) {
  const c = S.g.c[u], d = CARDS[c.id];
  let p = d.p || 0, h = d.hp || 0;
  for (const up of c.ups) { const pr = (REG.abil[S.g.c[up].id] || EMPTY).printed; if (pr) { p = pr.p; h = pr.h; } }   // Size Matters Not
  const kw = abilLost(u) ? {} : { ...printedKw(c.id, c.dep) };
  p += c.ex; h += c.ex;
  for (const up of c.ups) { p += CARDS[S.g.c[up].id].p || 0; h += CARDS[S.g.c[up].id].hp || 0; }
  for (const f of S.g.fx) {
    if (f.u !== u) continue;
    if (f.k === 'st') { p += f.p || 0; h += f.h || 0; } else if (f.k === 'kw') mergeKw(kw, f.kw); else if (f.k === 'noKw') delete kw[f.name];
  }
  const atk = S.g.atk;
  if (depth < 3) {
    depth++;
    try {
      for (const s of sources()) {
        const fn = abilOf(s).stat;
        if (!fn) continue;
        const r = fn(s, u);
        if (!r) continue;
        p += r.p || 0; h += r.h || 0; if (r.kw) mergeKw(kw, r.kw);
      }
    } finally { depth--; }
  }
  for (const f of S.g.fx) if (f.k === 'noKw' && f.u === u) delete kw[f.name];
  if (kw.grit) p += c.d;
  // Hidden (Legends of the Force): can't be attacked the phase it was played or deployed, unless it has Sentinel
  if (kw.hidden && enteredThisPhase(u)) kw.untargetable = true;
  if (atk && atk.u === u) { p += (atk.o.p || 0) + (kw.raid || 0) * (kw.raidX2 ? 2 : 1); if (atk.o.kw) mergeKw(kw, atk.o.kw); }
  if (atk && atk.t === u && atk.o.dp) p += atk.o.dp;
  return { p: Math.max(0, p), h, kw };
}
/** Was u played (from anywhere) or deployed (a leader) this phase? Hidden asks this (Forceteki wasPlayedDeployedOrCreatedThisPhase). */
export const enteredThisPhase = u => S.g.ph.played.some(l => l.includes(u)) || (S.g.ph.deployed || []).includes(u);
export const power = u => calc(u).p;
export const maxHp = u => calc(u).h;
export const remaining = u => calc(u).h - S.g.c[u].d;
export const kwOf = u => calc(u).kw;
export const hasKw = (u, k) => !!calc(u).kw[k];
export const isDamaged = u => S.g.c[u].d > 0;
export const baseHp = p => CARDS[S.g.c[S.g.p[p].base].id].hp;
export const baseLeft = p => baseHp(p) - S.g.c[S.g.p[p].base].d;
/** Total damage on p's base. */
export const baseDmg = p => S.g.c[S.g.p[p].base].d;
export const resources = p => S.g.p[p].res.length;
export const readyRes = p => S.g.p[p].res.filter(u => !S.g.c[u].x);
export const hasInitiative = p => S.g.init === p;

// ---------------------------------------------------------------------------------------------
// The Force (Legends of the Force): each player has one Force token, with them or not
// ---------------------------------------------------------------------------------------------
const F = () => S.g.force || (S.g.force = [0, 0]);
/** "While the Force is with you": p has their Force token. */
export const forceWith = p => !!F()[p];
/** "The Force is with you (create your Force token)": nothing happens if it already is. */
export function createForce(p) { if (F()[p]) return false; F()[p] = 1; say(`The Force is with ${S.seats[p].name}`); return true; }
/** "Use the Force (lose your Force token)": false if p does not have it. "When you use the Force" abilities trigger. */
export function useForce(p) {
  if (!F()[p]) return false;
  F()[p] = 0;
  const h = S.g.ph; h.force = h.force || [0, 0]; h.force[p]++;
  say(`${S.seats[p].name} uses the Force`);
  emit('forceUsed', { p });
  return true;
}
/** How many times p used the Force this phase (Avar Kriss). */
export const forceUsedThisPhase = p => (S.g.ph.force || [0, 0])[p];
/** "You may use the Force. If you do, …": asks p only when the Force is with them; true when they used it. */
export function mayUseForce(p, prompt, o = {}) { return forceWith(p) && yn(p, prompt || 'Use the Force (lose your Force token)?', o) && useForce(p); }

// ---------------------------------------------------------------------------------------------
// Whose card ability is resolving: "can't be exhausted / returned to hand by enemy card abilities"
// ---------------------------------------------------------------------------------------------
let ACT;
/** Run fn as an ability controlled by p (the rules' and the engine's ability runners do this). */
export function asActor(p, fn) { const o = ACT; ACT = p; try { return fn(); } finally { ACT = o; } }
const byEnemy = u => ACT !== undefined && ACT !== S.g.c[u].ctrl;

// ---------------------------------------------------------------------------------------------
// Decisions
// ---------------------------------------------------------------------------------------------
/** Ask seat q.seat; returns the recorded answer, or stops the move until there is one. */
export function askRaw(q) {
  const ans = S.g.pend.ans;
  if (AI < ans.length) return ans[AI++];
  throw new Need(q);
}
export const resetAnswers = () => { AI = 0; };
const cv = u => `c${u}`;
const label = u => nameOf(u);
/** Choose one of opts [{ v, label?, u? }]; returns its v (or null when there is nothing / "none" was chosen). */
export function ask1(p, prompt, opts, o = {}) {
  if (!opts.length) return null;
  if (opts.length === 1 && !o.may) return opts[0].v;
  const all = o.may ? [...opts, { v: 'none', label: o.mayLabel || 'None' }] : opts;
  const a = askRaw({ seat: p, k: 'pick', prompt, opts: all, hint: o.hint || 'any', src: o.src });
  return a === 'none' ? null : a;
}
/** Choose a unit (or any card uid) from cands; returns the uid, or null. */
export function pickUnit(p, prompt, cands, o = {}) {
  const v = ask1(p, prompt, cands.map(u => ({ v: cv(u), u, label: label(u) })), o);
  return v === null ? null : Number(v.slice(1));
}
/** Choose up to max cards one at a time (min is forced); returns the list. */
export function pickMany(p, prompt, cands, max, o = {}) {
  const out = [];
  let left = cands.slice();
  const min = o.min || 0;
  while (out.length < max && left.length) {
    const u = pickUnit(p, `${prompt} (${out.length + 1} of up to ${max})`, left, { ...o, may: out.length >= min });
    if (u === null) break;
    out.push(u); left = left.filter(x => x !== u);
  }
  return out;
}
export function yn(p, prompt, o = {}) { return askRaw({ seat: p, k: 'yn', prompt, opts: [{ v: 'y', label: o.yes || 'Yes' }, { v: 'n', label: o.no || 'No' }], src: o.src }) === 'y'; }
export function choose(p, prompt, options, o = {}) { return ask1(p, prompt, options.map(([v, l]) => ({ v: `s${v}`, label: l })), o); }
export function num(p, prompt, min, max, o = {}) {
  const opts = []; for (let k = min; k <= max; k++) opts.push({ v: `n${k}`, label: String(k) });
  if (opts.length === 1) return min;
  return Number(askRaw({ seat: p, k: 'pick', prompt, opts, hint: 'num', src: o.src }).slice(1));
}
/** A player (seat) among the two. */
export function pickPlayer(p, prompt, o = {}) { const v = ask1(p, prompt, [{ v: 'p' + p, label: 'You' }, { v: 'p' + other(p), label: 'Opponent' }], o); return v === null ? null : Number(v.slice(1)); }

// ---------------------------------------------------------------------------------------------
// Moving cards
// ---------------------------------------------------------------------------------------------
let nextUid = 1;
export function newCard(id, own) {
  const u = S.g.n++;
  S.g.c[u] = { id, own, ctrl: own, z: 'out', x: 0, d: 0, sh: 0, ex: 0, ups: [] };
  return u;
}
function removeFromZone(u) {
  const c = S.g.c[u];
  const z = S.g.p[c.ctrl];
  for (const k of ['deck', 'hand', 'disc', 'res', 'ground', 'space']) { const i = z[k].indexOf(u); if (i >= 0) z[k].splice(i, 1); }
  for (const p of [0, 1]) for (const k of ['deck', 'hand', 'disc', 'res', 'ground', 'space']) { const i = S.g.p[p][k].indexOf(u); if (i >= 0) S.g.p[p][k].splice(i, 1); }
}
/** Put a card in a zone of its owner (or ctrl for arenas): hand, disc, deck (top), deckBottom, res, ground, space. */
const HIDDEN_ZONES = ['deck', 'hand', 'res', 'out'];
export function moveTo(u, zone, p) {
  const c = S.g.c[u];
  // a face-up card going back to its owner's hand: the other seat saw it and keeps knowing it (common/lib/known.js)
  if (zone === 'hand' && !HIDDEN_ZONES.includes(c.z)) see(S.g, c.own ? 0 : 1, u, `hand:${c.own}`);
  removeFromZone(u);
  const owner = p === undefined ? c.own : p;
  c.x = 0; c.d = 0; c.sh = 0; c.ex = 0;
  if (zone === 'ground' || zone === 'space') { c.ctrl = owner; c.z = zone; S.g.p[owner][zone].push(u); return; }
  c.ctrl = c.own;
  if (zone === 'out') { c.z = 'out'; return; }
  if (zone === 'deckBottom') { c.z = 'deck'; S.g.p[c.own].deck.unshift(u); return; }
  c.z = zone;
  S.g.p[c.own][zone].push(u);
}
export const shuffleDeck = p => { const d = S.g.p[p].deck; for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } };
export function draw(p, n = 1) {
  const out = [];
  for (let k = 0; k < n; k++) {
    const d = S.g.p[p].deck;
    if (!d.length) { say(`${S.seats[p].name} cannot draw: 3 damage to their base`); damageBase(p, 3, { src: null }); continue; }
    const u = d.pop(); S.g.c[u].z = 'hand'; S.g.p[p].hand.push(u); out.push(u);
  }
  if (out.length) say(`${S.seats[p].name} draws ${out.length === 1 ? 'a card' : out.length + ' cards'}`);
  // "When you draw this card during the action phase" (Rey, With Palpatine's Power): onDraw on the card drawn
  if (S.g.phase === 'action') {
    const items = out.filter(u => (REG.abil[S.g.c[u].id] || EMPTY).onDraw).map(u => ({ seat: p, key: `draw:${u}`, label: `${nameOf(u)}: when drawn`, run: () => { if (S.g.c[u].z === 'hand') asActor(p, () => REG.abil[S.g.c[u].id].onDraw({ me: u, p, ev: {} })); } }));
    if (items.length) emit('drawn', { p }, items);
  }
  return out;
}
export const topCards = (p, n) => S.g.p[p].deck.slice(-n).reverse();
export function discardFromHand(p, u) { moveTo(u, 'disc'); say(`${S.seats[p].name} discards ${nameOf(u)}`); }
/** Discard the top n of p's deck; returns the uids. */
export function discardTop(p, n) { const out = []; for (let k = 0; k < n && S.g.p[p].deck.length; k++) { const u = S.g.p[p].deck.pop(); moveTo(u, 'disc'); out.push(u); } return out; }
export function putOnBottom(u) { moveTo(u, 'deckBottom'); }
export function addResource(p, u, o = {}) { moveTo(u, 'res', p); S.g.c[u].x = o.ready ? 0 : 1; }

// ---------------------------------------------------------------------------------------------
// Lasting effects
// ---------------------------------------------------------------------------------------------
export const addFx = f => { S.g.fx.push(f); };
export function expireFx(until) { S.g.fx = S.g.fx.filter(f => !(f.until === until || (until === 'phase' && f.until === 'attack'))); }
export const fxFor = (k, u) => S.g.fx.filter(f => f.k === k && f.u === u);

// ---------------------------------------------------------------------------------------------
// Damage, healing, tokens
// ---------------------------------------------------------------------------------------------
export function damageBase(p, n, o = {}) {
  if (n <= 0) return 0;
  const b = S.g.c[S.g.p[p].base];
  b.d += n;
  ph().baseDmg[p] += n;
  say(`${S.seats[p].name}'s base takes ${n} damage (${baseLeft(p)} left)`);
  if (o.by !== undefined) emit('baseDamaged', { p, by: o.by, n, src: o.src, combat: !!o.combat });
  checkOver();
  emit('baseDamage', { p, n, by: o.by, src: o.src, combat: !!o.combat });   // any damage to a base (The Daughter)
  return n;
}
export function healBase(p, n) {
  if (S.g.fx.some(f => f.k === 'noHeal')) return 0;
  const b = S.g.c[S.g.p[p].base];
  const h = Math.min(n, b.d); b.d -= h;
  if (h) say(`${S.seats[p].name}'s base heals ${h}`);
  return h;
}
/** Deal n damage to a unit; Shield tokens prevent it. o.defer: do not sweep for defeats yet. Returns damage dealt. */
/**
 * Deal n damage to a unit; Shield tokens prevent it. o.defer: do not sweep for defeats yet. o.by: the unit dealing it
 * (combat damage and abilities that name a source), for prevention (`prevent(src, u, n, o)` → n, and { k: 'prevent', u, n }
 * lasting effects: "the next time it would be dealt damage, prevent N of it"). Returns damage dealt.
 */
export function damage(u, n, o = {}) {
  if (n <= 0 || !isUnit(u)) return 0;
  const c = S.g.c[u];
  for (const s of sources()) { const fn = abilOf(s).prevent; if (fn && n > 0) { const m = fn(s, u, n, o); if (m < n) { say(`${nameOf(s)} prevents ${n - Math.max(0, m)} damage to ${nameOf(u)}`); n = Math.max(0, m); } } }
  if (n <= 0) return 0;
  if (c.sh > 0) { c.sh--; say(`${nameOf(u)}'s Shield prevents ${n} damage`); return 0; }
  const pf = S.g.fx.find(f => f.k === 'prevent' && f.u === u);
  if (pf) { S.g.fx = S.g.fx.filter(f => f !== pf); const k = Math.min(n, pf.n); n -= k; say(`${k} damage to ${nameOf(u)} is prevented`); if (n <= 0) return 0; }
  c.d += n;
  say(`${nameOf(u)} takes ${n} damage`);
  if (!o.defer) sweep();
  return n;
}
export function heal(u, n) {
  if (!isUnit(u)) return 0;
  const c = S.g.c[u]; const h = Math.min(n, c.d); c.d -= h;
  if (h) say(`${nameOf(u)} heals ${h}`);
  return h;
}
export function giveExp(u, n = 1) { if (isUnit(u)) { S.g.c[u].ex += n; say(`${nameOf(u)} gets ${n === 1 ? 'an Experience token' : n + ' Experience tokens'}`); } }
export function giveShield(u, n = 1) { if (isUnit(u)) { S.g.c[u].sh += n; say(`${nameOf(u)} gets a Shield token`); } }
export const exhaust = u => {
  if (!S.g.c[u]) return;
  if (isUnit(u) && byEnemy(u) && kwOf(u).noEnemyExhaust) { say(`${nameOf(u)} can't be exhausted by enemy card abilities`); return; }
  S.g.c[u].x = 1;
};
/** A unit with kw.noReady ("can't ready") stays exhausted. */
export function ready(u) { if (S.g.c[u] && S.g.c[u].x) { if (isUnit(u) && kwOf(u).noReady) return; S.g.c[u].x = 0; } }
/** Every upgrade-like thing on a unit: { k: 'up' | 'ex' | 'sh', u: host, up?: uid }. */
export function upgradesOn(u) {
  const c = S.g.c[u]; const out = [];
  for (const up of c.ups) out.push({ k: 'up', u, up, v: `up${up}`, label: nameOf(up) });
  for (let i = 0; i < c.ex; i++) out.push({ k: 'ex', u, v: `ex${u}`, label: 'Experience token' });
  for (let i = 0; i < c.sh; i++) out.push({ k: 'sh', u, v: `sh${u}`, label: 'Shield token' });
  return out;
}
/** Take an upgrade card off its host into a zone of its owner (disc or hand); "when unattached" abilities fire. */
export function detach(up, zone) {
  const host = S.g.c[up].on;
  if (host !== undefined && S.g.c[host]) S.g.c[host].ups = S.g.c[host].ups.filter(x => x !== up);
  S.g.c[up].on = undefined;
  const a = REG.abil[S.g.c[up].id];
  moveTo(up, zone);
  if (a && a.onDetach && host !== undefined && isUnit(host)) asActor(S.g.c[up].own, () => a.onDetach({ me: up, p: S.g.c[up].own, ev: { host } }));
}
export function defeatUpgrade(it) {
  const c = S.g.c[it.u];
  if (it.k === 'up') { detach(it.up, 'disc'); say(`${nameOf(it.up)} is defeated`); } else if (it.k === 'ex') c.ex--; else c.sh--;
  sweep();
}

// ---------------------------------------------------------------------------------------------
// Defeat and leaving play
// ---------------------------------------------------------------------------------------------
/** Defeat every unit with no HP left (a deployed Chirrut is spared in the action phase). */
export function sweep() {
  for (let guard = 0; guard < 40; guard++) {
    checkOver();
  const dead = allUnits().filter(u => isUnit(u) && remaining(u) <= 0 && !spared(u));
    if (!dead.length) break;
    defeatAll(dead);
  }
}
const spared = u => (S.g.phase === 'action' && !abilLost(u) && abilOf(u).noHpDefeat) || S.g.fx.some(f => f.k === 'noHpDefeat' && f.u === u);
/** Take a unit out of play without triggers; returns what it was: { u, ctrl, own, id }. Upgrades go to the discard pile. */
export function leavePlay(u, dest) {
  const c = S.g.c[u];
  const lki = { u, ctrl: c.ctrl, own: c.own, id: c.id, leader: isLeader(u), unique: isUnique(u), lost: abilLost(u) };
  for (const up of c.ups.slice()) { S.g.c[up].on = undefined; moveTo(up, 'disc'); }
  c.ups = [];
  S.g.fx = S.g.fx.filter(f => f.u !== u && f.src !== u);   // f.src: "while this unit is in play" effects (BD-1)
  if (isLeader(u) && c.dep) {
    removeFromZone(u); c.dep = 0; c.z = 'lead'; c.x = 1; c.d = 0; c.sh = 0; c.ex = 0; c.ctrl = c.own;
    S.g.p[c.own].lead = u;
  } else moveTo(u, dest || 'disc');
  return lki;
}
/**
 * General Krell gives each other friendly unit "When Defeated: you may draw a card" (Forceteki: a gained ability), so a
 * unit defeated at the same moment as Krell keeps it (last known information). How many Krells u gains it from, now.
 */
const krellsFor = u => (abilLost(u) ? 0 : units(ctrlOf(u)).filter(k => k !== u && abilOf(k).krell && !abilLost(k)).length);
/** Units defeated at the same time: what they have gained is read before any of them leaves play. */
export function defeatAll(list) {
  const k = list.map(u => (isUnit(u) ? krellsFor(u) : 0));
  list.forEach((u, i) => { if (isUnit(u)) defeat(u, { krells: k[i] }); });
}
export function defeat(u, o = {}) {
  if (!isUnit(u)) return;
  const krells = o.krells ?? krellsFor(u);
  const lki = leavePlay(u);
  say(`${CARDS[lki.id].n} is defeated`);
  ph().defeated.push({ u, ctrl: lki.ctrl, own: lki.own });
  if (lki.ctrl !== S.g.act) { /* by anyone */ }
  ph().left.push({ u, ctrl: lki.ctrl });
  const a = lki.leader ? (REG.abil[lki.id] || EMPTY).unit : REG.abil[lki.id];
  // its own When Defeated (printed and gained) and other cards' reactions: one window
  const own = [];
  if (a && a.defeated && !lki.lost) own.push({ seat: lki.ctrl, key: `def:${u}`, label: `${CARDS[lki.id].n}: When Defeated`, run: () => runAbility(u, a.defeated, { lki }, lki.ctrl) });
  for (let i = 0; i < krells; i++) own.push({ seat: lki.ctrl, key: `krell:${u}`, label: `${CARDS[lki.id].n}: draw a card (General Krell)`, run: () => { if (yn(lki.ctrl, `${CARDS[lki.id].n} (General Krell): draw a card?`)) draw(lki.ctrl, 1); } });
  emit('unitDefeated', { u, ...lki }, own);
  emit('leavesPlay', { u, ...lki });
}
/** Return a non-leader unit to its owner's hand (a leader unit is defeated instead). */
export function bounce(u) {
  if (!isUnit(u)) return;
  if (byEnemy(u) && kwOf(u).noEnemyBounce) { say(`${nameOf(u)} can't be returned to hand by enemy card abilities`); return; }
  if (isLeader(u)) { defeat(u); return; }
  const lki = leavePlay(u, 'hand');
  say(`${CARDS[lki.id].n} returns to hand`);
  ph().left.push({ u, ctrl: lki.ctrl });
  emit('leavesPlay', { u, ...lki });
}
/** Move a unit to the other arena, keeping everything on it. */
export function moveArena(u, z) {
  const c = S.g.c[u];
  if (!isUnit(u) || c.z === z) return;
  const l = S.g.p[c.ctrl][c.z]; l.splice(l.indexOf(u), 1);
  c.z = z; S.g.p[c.ctrl][z].push(u);
  say(`${nameOf(u)} moves to the ${z} arena`);
}
export function takeControl(u, p) {
  if (!isUnit(u) || ctrlOf(u) === p) return;
  if (isLeader(u)) { defeat(u); return; }
  const c = S.g.c[u];
  const ups = c.ups.slice();
  const arena = c.z;
  const x = c.x, d = c.d, sh = c.sh, ex = c.ex;
  removeFromZone(u);
  c.ctrl = p; c.z = arena; S.g.p[p][arena].push(u);
  c.x = x; c.d = d; c.sh = sh; c.ex = ex; c.ups = ups;
  say(`${S.seats[p].name} takes control of ${nameOf(u)}`);
}

// ---------------------------------------------------------------------------------------------
// Triggers
// ---------------------------------------------------------------------------------------------
/** Run one ability function for the card u as controller p; data goes to the function as c.ev. */
export function runAbility(u, fn, evData, p) {
  const q = p !== undefined ? p : ctrlOf(u);
  asActor(q, () => fn({ me: u, p: q, ev: evData || {} }));
}
/**
 * The `when` triggers of every source for ev. When several trigger together the players choose the order
 * (CR 7.6.10, ../common/lib/triggers.js): the active player chooses whose resolve first if both players have
 * some, then each player picks which of theirs resolves next. Two triggers of the same ability on the same
 * card are never asked about between themselves.
 */
/**
 * One trigger window (CR 7.6.9–10, as Forceteki's TriggerWindowBase): every ability that triggers on this event — the
 * unit's own (When Played, On Attack, When Attacked, Ambush: `own`, from selfItems) and other cards' reactions — is put
 * together; the active player chooses whose resolve first and each player orders their own (common/lib/triggers.js).
 * own: [{ seat, key, label, run }], listed first so the bots keep the printed order.
 */
export function emit(ev, d, own = []) {
  const list = own.slice();
  if (!(S.g.emitting > 6)) for (const s of sources()) {
    if (abilLost(s) && isUnit(s)) continue;
    const ws = abilOf(s).when;
    if (!ws) continue;
    ws.forEach((w, wi) => { if (w.ev === ev && (!w.if || w.if({ me: s, p: ctrlOf(s), ev: d }))) list.push({ s, w, seat: ctrlOf(s), key: `${s}:${wi}`, label: w.may ? `${nameOf(s)}: ${w.may}` : nameOf(s) }); });
  }
  // delayed effects: { k: 'delayed', ev, p, name } lasting effects run DELAYED[name] once, on the next such event
  for (const f of S.g.fx) {
    const dl = f.k === 'delayed' && f.ev === ev && DELAYED[f.name];
    if (dl && (!dl.if || dl.if(f, d))) list.push({ seat: f.p, key: `fx:${f.name}`, label: dl.label || f.name, run: () => { if (!S.g.fx.includes(f)) return; S.g.fx = S.g.fx.filter(x => x !== f); asActor(f.p, () => dl.run(f, d)); } });
  }
  if (!list.length) return;
  // Ambush is a triggered ability like the rest, but list it last so that the bots' default keeps it after the others
  list.sort((a, b) => (a.last ? 1 : 0) - (b.last ? 1 : 0));
  const first = S.g.act ?? 0;
  const ordered = list.length === 1 ? list : orderTriggers(list, {
    n: 2, first, chooser: first, names: S.seats.map(x => x.name),
    pick: (seat, q) => askRaw({ seat, k: 'pick', prompt: q.prompt, opts: q.opts.map(o => ({ v: o.v, label: o.label })), hint: 'order' }),
  });
  S.g.emitting = (S.g.emitting || 0) + 1;
  try {
    for (const it of ordered) {
      if (it.run) { it.run(); if (own.length) sweep(); continue; }
      const { s, w } = it;
      const p = ctrlOf(s);
      if (w.may && !yn(p, `${nameOf(s)}: ${w.may}?`, { src: s })) continue;
      asActor(p, () => w.run({ me: s, p, ev: d }));
      if (own.length) sweep();
    }
  } finally { S.g.emitting--; }
}
const SELF_NAMES = { played: 'When Played', attack: 'On Attack', defend: 'When Attacked', combat: 'When it deals combat damage', completes: 'When it completes an attack' };
/** A unit's own triggered abilities of one kind (played, attack, defend, completes, combat), with upgrade-granted ones, as trigger-window items. */
export function selfItems(u, key, d) {
  if (!isUnit(u) && key !== 'played') return [];
  const p = ctrlOf(u);
  const list = [];
  const a = abilOf(u);
  if (a[key] && !abilLost(u)) list.push(a[key]);
  for (const up of S.g.c[u].ups) { const g = abilOf(up).grant; if (g && g[key]) list.push(g[key]); }
  for (const f of S.g.fx) if (f.k === 'grant' && f.u === u && f.key === key) list.push(GRANTS[f.name]);
  return list.map((fn, i) => ({ seat: p, key: `self:${u}:${key}:${i}`, label: `${nameOf(u)}: ${SELF_NAMES[key] || key}`, run: () => {
    if (!(isUnit(u) || key === 'played')) return;
    asActor(p, () => fn({ me: u, p, ev: d || {} }));
    if (key === 'played') playedAgain(p, () => { if (isUnit(u)) asActor(p, () => fn({ me: u, p, ev: d || {} })); });
  } }));
}
/**
 * "The next time you use a When Played ability this phase, you may use that ability again" (Qui-Gon Jinn's
 * Aethersprite): a { k: 'againWP', p } lasting effect, used up by the next When Played ability p resolves.
 */
export function playedAgain(p, again) {
  const f = S.g.fx.find(x => x.k === 'againWP' && x.p === p);
  if (!f) return;
  S.g.fx = S.g.fx.filter(x => x !== f);
  sweep();
  if (yn(p, 'Use that When Played ability again?')) again();
}
/** A unit's own triggered abilities of one kind, resolved now in a window of their own (the controller orders several). */
export function fireSelf(u, key, d) {
  const items = selfItems(u, key, d);
  if (items.length > 1) emit(`self:${key}`, d, items); else if (items.length) items[0].run();
}
/** Delayed effects ({ k: 'delayed', ev, p, name } in g.fx): name → { label, if?(f, ev), run(f, ev) } (filled by the card files). */
export const DELAYED = {};
/** Granted abilities for lasting effects: name → fn (filled by cards.js). */
export const GRANTS = {};
