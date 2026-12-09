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
 *              A unit card or a leader can be an upgrade too (Jump to Lightspeed: Piloting, a leader deployed as a Pilot):
 *              then z is 'up', on is its host, and its abilities are its `pilot` entry (abilOf).
 *   g.p[p]     { deck (top = end), hand, disc, res, ground, space, lead (leader uid), base (base uid) }
 *   g.fx       lasting effects { k, u?, p?, until: 'attack' | 'phase' | 'round', … }
 *   g.ph       per-phase facts the cards ask about (what was defeated, played, attacked, …)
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
/** A leader card, or a unit with a leader Pilot attached ("Attached unit is a leader unit", Jump to Lightspeed). */
export const isLeader = u => data(u).t === 'leader' || leaderPiloted(u);
const leaderPiloted = u => { const c = S.g.c[u]; return !!(c && c.ups && c.ups.some(up => CARDS[S.g.c[up].id].t === 'leader' && !((REG.abil[S.g.c[up].id] || EMPTY).pilot || EMPTY).notLeader)); };
/** A token unit (X-Wing, TIE Fighter, …): created by abilities, removed from the game when it leaves play. */
export const isToken = u => data(u).t === 'tokenUnit';
export const isUnit = u => !!S.g.c[u] && (S.g.c[u].z === 'ground' || S.g.c[u].z === 'space') && !S.g.c[u].on;
export const inPlay = u => isUnit(u);
export const arenaOf = u => S.g.c[u].z;
export const units = p => [...S.g.p[p].ground, ...S.g.p[p].space];
export const allUnits = () => [...units(S.g.act ?? 0), ...units(other(S.g.act ?? 0))];
export const traitsOf = u => data(u).tr || [];
export const hasTrait = (u, t) => traitsOf(u).some(x => x.toUpperCase() === t.toUpperCase());
export const isUnique = u => !!data(u).u;
export const costOfCard = u => data(u).cost || 0;
export const aspectsOf = u => data(u).asp || [];
export const hasAspect = (u, a) => aspectsOf(u).includes(a);
export const isNonLeader = u => !isLeader(u);
export const isVehicle = u => hasTrait(u, 'Vehicle');
/** A unit card or leader attached as an upgrade (a Pilot played with Piloting, a leader deployed as a Pilot, Phantom II). */
export const isUnitUpgrade = u => { const c = S.g.c[u]; return !!c && c.on !== undefined && (CARDS[c.id].t === 'unit' || CARDS[c.id].t === 'leader'); };
/** The upgrade power and HP an attached card gives: an upgrade's printed stats, a Pilot's upgrade box (data `up`). */
export const upStats = up => { const d = CARDS[S.g.c[up].id]; if (d.up) return d.up; return d.t === 'upgrade' ? [d.p || 0, d.hp || 0] : [0, 0]; };
/** The Pilot upgrades on a unit. */
export const pilotsOn = u => S.g.c[u].ups.filter(up => (CARDS[S.g.c[up].id].tr || []).includes('Pilot'));
/** How many Pilots a Vehicle can carry: 1, plus "you may play or deploy 1 additional Pilot on this unit" (Millennium Falcon, R2-D2). */
export function pilotLimit(u) {
  let n = 1;
  if (!abilLost(u) && abilOf(u).extraPilot) n++;
  for (const up of S.g.c[u].ups) if (abilOf(up).extraPilot) n++;
  return n;
}
/** Can the card `pilot` be attached as a Pilot to unit `host` (a Vehicle with room for one more Pilot; R2-D2 ignores the limit)? */
export function canPilot(pilot, host) {
  if (!isUnit(host) || !isVehicle(host) || pilot === host) return false;
  if ((REG.abil[S.g.c[pilot].id] || EMPTY).pilotAnyway) return true;
  return pilotsOn(host).length < pilotLimit(host);
}
export const ph = () => S.g.ph;

// ---------------------------------------------------------------------------------------------
// Keywords, power and HP
// ---------------------------------------------------------------------------------------------
const KW_START = /^((?:(?:sentinel|saboteur|overwhelm|ambush|grit|shielded|raid \d+|restore \d+)\s*)+)/i;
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
  if (isUnitUpgrade(u)) return a.pilot || EMPTY;   // a unit card or a leader attached as an upgrade: its Piloting side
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
  const kw = abilLost(u) ? {} : { ...printedKw(c.id, c.dep) };
  p += c.ex; h += c.ex;
  for (const up of c.ups) { const [up0, up1] = upStats(up); p += up0; h += up1; }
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
  if (atk && atk.u === u) { p += (atk.o.p || 0) + (kw.raid || 0); if (atk.o.kw) mergeKw(kw, atk.o.kw); }
  if (atk && atk.t === u && atk.o.dp) p += atk.o.dp;
  return { p: Math.max(0, p), h, kw };
}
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
  if (CARDS[c.id].t === 'tokenUnit' && zone !== 'ground' && zone !== 'space') zone = 'out';   // a token unit that leaves play is removed from the game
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
    if (!d.length) { say(`${S.seats[p].name} cannot draw: 3 damage to their base`); damageBase(p, 3, { src: null, by: null }); continue; }
    const u = d.pop(); S.g.c[u].z = 'hand'; S.g.p[p].hand.push(u); out.push(u);
  }
  if (out.length) say(`${S.seats[p].name} draws ${out.length === 1 ? 'a card' : out.length + ' cards'}`);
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
  const shut = S.g.fx.find(f => f.k === 'baseShield' && f.p === p);   // Close the Shield Gate: the next damage to it this phase
  if (shut) { S.g.fx = S.g.fx.filter(f => f !== shut); say(`The damage to ${S.seats[p].name}'s base is prevented`); return 0; }
  b.d += n;
  ph().baseDmg[p] += n;
  say(`${S.seats[p].name}'s base takes ${n} damage (${baseLeft(p)} left)`);
  if (o.by !== undefined) emit('baseDamaged', { p, by: o.by, n, src: o.src, combat: !!o.combat });
  if (!o.combat) dealtNonCombat('by' in o ? o.by : WHO, n);
  checkOver();
  return n;
}
export function healBase(p, n) {
  if (S.g.fx.some(f => f.k === 'noHeal')) return 0;
  const b = S.g.c[S.g.p[p].base];
  const h = Math.min(n, b.d); b.d -= h;
  if (h) say(`${S.seats[p].name}'s base heals ${h}`);
  return h;
}
/**
 * Deal n damage to a unit; a Shield token prevents it (not unpreventable damage: o.unprev, indirect damage). o.defer: do not
 * sweep for defeats yet. o.combat: combat damage. Non-combat damage remembers who dealt it (the player whose ability is
 * resolving: actor()) for "when you deal non-combat damage" (Jump to Lightspeed). Returns damage dealt.
 */
export function damage(u, n, o = {}) {
  if (n <= 0 || !isUnit(u)) return 0;
  const c = S.g.c[u];
  if (S.g.atk && S.g.atk.o.noDmg && S.g.atk.u === u) { say(`Damage to ${nameOf(u)} is prevented`); return 0; }
  if (!o.unprev && c.sh > 0) { c.sh--; say(`${nameOf(u)}'s Shield prevents ${n} damage`); return 0; }
  c.d += n;
  say(`${nameOf(u)} takes ${n} damage`);
  if (!o.combat) dealtNonCombat('by' in o ? o.by : WHO, n);
  if (!o.defer) sweep();
  return n;
}
/** Who is resolving an ability now (set by the places abilities run: as(p, fn)); undefined outside one. */
let WHO;
export const actor = () => WHO;
/** Run fn as player p's ability: damage and defeats it causes are p's. */
export function as(p, fn) { const was = WHO; WHO = p; try { return fn(); } finally { WHO = was; } }
export const resetActor = () => { WHO = undefined; };
function dealtNonCombat(by, n) {
  if (by === undefined || by === null || n <= 0) return;
  const h = S.g.ph; h.ncDmg = h.ncDmg || [0, 0]; h.ncDmg[by] += n;
  emit('nonCombatDamage', { by, n });
}
export function heal(u, n) {
  if (!isUnit(u)) return 0;
  const c = S.g.c[u]; const h = Math.min(n, c.d); c.d -= h;
  if (h) say(`${nameOf(u)} heals ${h}`);
  return h;
}
export function giveExp(u, n = 1) { if (isUnit(u)) { S.g.c[u].ex += n; say(`${nameOf(u)} gets ${n === 1 ? 'an Experience token' : n + ' Experience tokens'}`); } }
export function giveShield(u, n = 1) { if (isUnit(u)) { S.g.c[u].sh += n; say(`${nameOf(u)} gets a Shield token`); } }
export const exhaust = u => { if (S.g.c[u]) S.g.c[u].x = 1; };
export function ready(u) { if (S.g.c[u] && S.g.c[u].x) { S.g.c[u].x = 0; if (isUnit(u)) emit('readied', { u }); } }
/** Every upgrade-like thing on a unit: { k: 'up' | 'ex' | 'sh', u: host, up?: uid }. */
export function upgradesOn(u) {
  const c = S.g.c[u]; const out = [];
  for (const up of c.ups) out.push({ k: 'up', u, up, v: `up${up}`, label: nameOf(up) });
  for (let i = 0; i < c.ex; i++) out.push({ k: 'ex', u, v: `ex${u}`, label: 'Experience token' });
  for (let i = 0; i < c.sh; i++) out.push({ k: 'sh', u, v: `sh${u}`, label: 'Shield token' });
  return out;
}
/**
 * Take an upgrade card off its host into a zone of its owner (disc or hand; a leader goes back to its base zone
 * exhausted, a unit card can go to an arena: 'ground'); "when unattached" abilities fire. o.keep: leave it attached-less
 * where it is (the caller moves it).
 */
export function detach(up, zone) {
  const host = S.g.c[up].on;
  const a = abilOf(up);
  if (host !== undefined && S.g.c[host]) S.g.c[host].ups = S.g.c[host].ups.filter(x => x !== up);
  S.g.c[up].on = undefined;
  if (CARDS[S.g.c[up].id].t === 'leader') leaderHome(up);
  else if (zone === 'ground' || zone === 'space') { moveTo(up, zone, S.g.c[up].ctrl); }
  else moveTo(up, zone);
  if (a && a.onDetach && host !== undefined && isUnit(host)) a.onDetach({ me: up, p: S.g.c[up].own, ev: { host } });
}
/** A leader leaving play (as a unit or as an upgrade): back to its owner's base zone, exhausted, its leader side up. */
export function leaderHome(u) {
  const c = S.g.c[u];
  removeFromZone(u);
  c.dep = 0; c.z = 'lead'; c.x = 1; c.d = 0; c.sh = 0; c.ex = 0; c.ctrl = c.own; c.on = undefined; c.ups = [];
  S.g.p[c.own].lead = u;
}
/**
 * An upgrade card would be defeated: its own replacement ("if this upgrade would be defeated, you may instead…",
 * abilOf(up).wouldDefeat returns true when it did that instead), else to the discard pile (a leader: home).
 */
export function upgradeDefeated(up) {
  const a = abilOf(up);
  if (a.wouldDefeat && a.wouldDefeat({ me: up, p: S.g.c[up].ctrl, ev: {} })) return;
  if (a.cantDefeatByFoe && WHO !== undefined && WHO !== S.g.c[up].ctrl && S.g.c[up].on !== undefined && isUnit(S.g.c[up].on)) { say(`${nameOf(up)} can't be defeated by enemy card abilities`); return; }
  detach(up, 'disc');
  say(`${nameOf(up)} is defeated`);
}
export function defeatUpgrade(it) {
  const c = S.g.c[it.u];
  if (it.k === 'up') upgradeDefeated(it.up); else if (it.k === 'ex') c.ex--; else c.sh--;
  sweep();
}

// ---------------------------------------------------------------------------------------------
// Token units and indirect damage
// ---------------------------------------------------------------------------------------------
/** Create n token units (JTL_T01 TIE Fighter, JTL_T02 X-Wing, …) for p, in their arena; exhausted unless o.ready. Returns the uids. */
export function createToken(p, id, n = 1, o = {}) {
  const out = [];
  for (let k = 0; k < n; k++) {
    const u = newCard(id, p);
    moveTo(u, CARDS[id].ar[0], p);
    S.g.c[u].ent = S.g.round; S.g.c[u].x = o.ready ? 0 : 1;
    out.push(u);
  }
  if (n > 0) say(`${S.seats[p].name} creates ${n === 1 ? `a ${CARDS[id].n} token` : `${n} ${CARDS[id].n} tokens`}`);
  for (const u of out) emit('tokenCreated', { u, p });
  return out;
}
export const TIE_FIGHTER = 'JTL_T01', X_WING = 'JTL_T02';
export const tieFighters = (p, n = 1, o) => createToken(p, TIE_FIGHTER, n, o);
export const xWings = (p, n = 1, o) => createToken(p, X_WING, n, o);

/**
 * Indirect damage (Jump to Lightspeed): player `by` deals n indirect damage to player q, who assigns it among their base
 * and units as they like (unless `by` assigns it: "You assign all indirect damage you deal to opponents", Devastator,
 * abilOf(s).assignIndirect; Targeting Computer on the unit dealing it, o.src). It is unpreventable (Shields do nothing).
 * "Indirect damage you deal to opponents is increased by 1" (abilOf(s).indirectPlus). Returns { n, base, units: [uid…] }:
 * what was dealt where ("if a base is damaged this way", "exhaust each unit damaged this way").
 */
export function indirect(by, q, n, o = {}) {
  if (q !== by) for (const s of sources()) if (ctrlOf(s) === by && !(isUnit(s) && abilLost(s)) && abilOf(s).indirectPlus) n += abilOf(s).indirectPlus;
  const res = { n, base: 0, units: [] };
  if (n <= 0) return res;
  const h = S.g.ph; h.indirect = h.indirect || [0, 0]; h.indirect[by] += n;
  const byAssigns = q !== by && (sources().some(s => ctrlOf(s) === by && !(isUnit(s) && abilLost(s)) && abilOf(s).assignIndirect)
    || (o.src !== undefined && o.src !== null && isUnit(o.src) && S.g.c[o.src].ups.some(up => abilOf(up).assignIndirectBy)));
  const chooser = byAssigns ? by : q;
  say(`${S.seats[by].name} deals ${n} indirect damage to ${S.seats[q].name}`);
  const put = new Map(); let toBase = 0, left = n;
  while (left > 0) {
    const us = units(q);
    let v;
    if (!us.length) v = 'base';
    else {
      const opts = [...us.map(u => ({ v: `c${u}`, u, label: `${nameOf(u)} (${remaining(u) - (put.get(u) || 0)} HP left)` })), { v: `b${q}`, label: q === chooser ? 'Your base' : `${S.seats[q].name}'s base`, base: q }];
      const a = askRaw({ seat: chooser, k: 'pick', prompt: `Assign ${left} indirect damage${byAssigns ? ` dealt to ${S.seats[q].name}` : ''}: where does the next go?`, opts, hint: chooser === q ? 'sac' : 'foe' });
      v = a[0] === 'b' ? 'base' : Number(a.slice(1));
    }
    const k = !us.length || left === 1 ? left : num(chooser, `How much of the ${left} goes there?`, 1, left);
    if (v === 'base') toBase += k; else put.set(v, (put.get(v) || 0) + k);
    left -= k;
  }
  for (const [u, k] of put) if (isUnit(u)) { damage(u, k, { defer: true, unprev: true, by }); res.units.push(u); }
  for (const u of res.units) emit('indirectToUnit', { u, by, q });
  if (toBase) res.base = damageBase(q, toBase, { by });
  sweep();
  return res;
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
    defeatAll(dead, { hp: true });
  }
}
const spared = u => S.g.phase === 'action' && !abilLost(u) && abilOf(u).noHpDefeat;
/** Take a unit out of play without triggers; returns what it was: { u, ctrl, own, id }. Upgrades go to the discard pile. */
export function leavePlay(u, dest) {
  const c = S.g.c[u];
  const lki = { u, ctrl: c.ctrl, own: c.own, id: c.id, leader: isLeader(u), unique: isUnique(u), lost: abilLost(u), token: isToken(u), p: power(u), arena: c.z };
  // its upgrades are defeated (a Pilot may replace that: Luke Skywalker, You Still With Me?); a leader upgrade goes home
  for (const up of c.ups.slice()) {
    const a = abilOf(up);
    if (a.wouldDefeat && a.wouldDefeat({ me: up, p: S.g.c[up].ctrl, ev: { hostLeaving: u } })) continue;
    c.ups = c.ups.filter(x => x !== up); S.g.c[up].on = undefined;
    if (CARDS[S.g.c[up].id].t === 'leader') leaderHome(up); else moveTo(up, 'disc');
  }
  c.ups = [];
  S.g.fx = S.g.fx.filter(f => f.u !== u);
  if (data(u).t === 'leader' && c.dep) leaderHome(u);
  else moveTo(u, dest || 'disc');
  return lki;
}
/**
 * General Krell gives each other friendly unit "When Defeated: you may draw a card" (Forceteki: a gained ability), so a
 * unit defeated at the same moment as Krell keeps it (last known information). How many Krells u gains it from, now.
 */
const krellsFor = u => (abilLost(u) ? 0 : units(ctrlOf(u)).filter(k => k !== u && abilOf(k).krell && !abilLost(k)).length);
/** Units defeated at the same time: what they have gained is read before any of them leaves play. */
export function defeatAll(list, o = {}) {
  const k = list.map(u => (isUnit(u) ? krellsFor(u) : 0));
  list.forEach((u, i) => { if (isUnit(u)) defeat(u, { ...o, krells: k[i] }); });
}
/**
 * A unit's "When Defeated" abilities now, as functions: printed (unless it lost its abilities), gained from upgrades
 * (Grim Valor: grant.defeated) and lasting effects, General Krell's draw. Read before it leaves play (last known
 * information); a "use that ability again" (Thrawn, Shadow Caster) runs them again.
 */
export function whenDefeated(u, krells = krellsFor(u)) {
  const c = S.g.c[u], d = CARDS[c.id];
  const a = d.t === 'leader' ? (REG.abil[c.id] || EMPTY).unit : REG.abil[c.id];
  const out = [];
  if (a && a.defeated && !abilLost(u)) out.push({ label: 'When Defeated', fn: a.defeated });
  for (const up of c.ups) { const g = abilOf(up).grant; if (g && g.defeated) out.push({ label: `When Defeated (${nameOf(up)})`, fn: g.defeated }); }
  for (const f of S.g.fx) if (f.k === 'grant' && f.u === u && f.key === 'defeated') out.push({ label: 'When Defeated', fn: GRANTS[f.name] });
  for (let i = 0; i < krells; i++) out.push({ label: 'draw a card (General Krell)', fn: c2 => { if (yn(c2.p, `${CARDS[c.id].n} (General Krell): draw a card?`)) draw(c2.p, 1); } });
  return out;
}
/**
 * Use a When Defeated ability (fn) of card u for player p, then "when you use a When Defeated ability: … use that ability
 * again" (Grand Admiral Thrawn: abilOf(s).againWD(s, p) returns true to run it once more).
 */
export function useWhenDefeated(u, fn, p, lki) {
  as(p, () => fn({ me: u, p, ev: { lki } }));
  for (const s of sources()) {
    const f = abilOf(s).againWD;
    if (f && ctrlOf(s) === p && f(s, p, u)) { say(`${nameOf(s)}: the When Defeated ability is used again`); as(p, () => fn({ me: u, p, ev: { lki, again: true } })); }
  }
}
/**
 * Defeat a unit. o.hp: it has no HP left (not an ability's doing). An ability of the other player cannot defeat a unit
 * that "can't be defeated by enemy card abilities" (abilOf(u).cantDefeatByFoe). "If this unit would be defeated, you may
 * instead…" (abilOf(u).wouldDefeat, L3-37) replaces it.
 */
export function defeat(u, o = {}) {
  if (!isUnit(u)) return;
  if (!o.hp && WHO !== undefined && WHO !== ctrlOf(u) && immuneTo(u, 'defeat')) { say(`${nameOf(u)} can't be defeated by enemy card abilities`); return; }
  const rep = !abilLost(u) && abilOf(u).wouldDefeat;
  if (rep && rep({ me: u, p: ctrlOf(u), ev: {} })) return;
  const krells = o.krells ?? krellsFor(u);
  const wd = whenDefeated(u, krells);
  const lki = leavePlay(u);
  say(`${CARDS[lki.id].n} is defeated`);
  ph().defeated.push({ u, ctrl: lki.ctrl, own: lki.own, id: lki.id, token: lki.token });
  ph().left.push({ u, ctrl: lki.ctrl });
  // its own When Defeated (printed and gained) and other cards' reactions: one window
  const own = wd.map((w, i) => ({ seat: lki.ctrl, key: `def:${u}:${i}`, label: `${CARDS[lki.id].n}: ${w.label}`, run: () => useWhenDefeated(u, w.fn, lki.ctrl, lki) }));
  emit('unitDefeated', { u, ...lki, wd }, own);
  emit('leavesPlay', { u, ...lki });
}
/** "This unit can't be defeated or returned to hand by enemy card abilities" (Chewbacca, Faithful First Mate): its own or an upgrade's. */
export function immuneTo(u, what) {
  if (abilLost(u)) return false;
  const k = what === 'defeat' ? 'cantDefeatByFoe' : 'cantBounceByFoe';
  if (abilOf(u)[k]) return true;
  return S.g.c[u].ups.some(up => (abilOf(up).grantKw || EMPTY)[k]);
}
/** Return a non-leader unit to its owner's hand (a leader unit is defeated instead). */
export function bounce(u) {
  if (!isUnit(u)) return;
  if (WHO !== undefined && WHO !== ctrlOf(u) && immuneTo(u, 'bounce')) { say(`${nameOf(u)} can't be returned to hand by enemy card abilities`); return; }
  if (data(u).t === 'leader') { defeat(u); return; }
  const lki = leavePlay(u, 'hand');
  say(`${CARDS[lki.id].n} returns to hand`);
  ph().left.push({ u, ctrl: lki.ctrl });
  emit('leavesPlay', { u, ...lki });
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
  as(q, () => fn({ me: u, p: q, ev: evData || {} }));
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
      if (it.run) { as(it.seat, () => it.run()); if (own.length) sweep(); continue; }
      const { s, w } = it;
      const p = ctrlOf(s);
      if (w.may && !yn(p, `${nameOf(s)}: ${w.may}?`, { src: s })) continue;
      as(p, () => w.run({ me: s, p, ev: d }));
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
  const ga = S.g.atk;   // "for this attack, it gains: …" (Trench Run, Stay on Target): GRANTS names in the attack's options
  if (ga && ga.u === u && ga.o.grant && ga.o.grant[key]) list.push(GRANTS[ga.o.grant[key]]);
  return list.map((fn, i) => ({ seat: p, key: `self:${u}:${key}:${i}`, label: `${nameOf(u)}: ${SELF_NAMES[key] || key}`, run: () => { if (isUnit(u) || key === 'played') as(p, () => fn({ me: u, p, ev: d || {} })); } }));
}
/** A unit's own triggered abilities of one kind, resolved now in a window of their own (the controller orders several). */
export function fireSelf(u, key, d) {
  const items = selfItems(u, key, d);
  if (items.length > 1) emit(`self:${key}`, d, items); else if (items.length) items[0].run();
}
/** Granted abilities for lasting effects: name → fn (filled by cards.js). */
export const GRANTS = {};
