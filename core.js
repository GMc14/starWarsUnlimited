/**
 * core.js — the engine under Star Wars: Unlimited: card instances, zones, computed power / HP / keywords, damage,
 * defeat, triggers, and the way a decision stops the game and resumes it.
 *
 * ONE ACTION AT A TIME, REPLAYED WITH ITS ANSWERS. A move (a played card, an attack, an ability) runs as plain
 * imperative code. When that code needs a decision (a target, "you may…", an order) it asks (ask1, yn, num, …); if the
 * player has not answered yet the question is kept in g.ask and the match waits. With the player's answer the state is
 * put back to how it was when the move began and the whole move runs again from the start, this time with one more
 * answer, until it needs the next decision or finishes. Card abilities therefore never keep state between questions,
 * and the game stays plain JSON. That is ../common/cards/lcg/decide.js (runMove below; the transaction is g.pend);
 * triggers run on its windows.js, lasting effects on effects.js.
 *
 * State (st = the table's match state): everything of the game is st.g (the table's own fields — seats, log, rng,
 * options — stay outside it).
 *   g.c[uid]   a card: { id, own, ctrl, z, x (exhausted), d (damage), sh, ex (Shield, Experience tokens), ups: [uid],
 *              on (host of an upgrade), dep (leader deployed as a unit), eu (epic action used), ent (round it entered),
 *              cap: [uid] (the cards this unit guards), guard (the unit guarding a captured card: z 'cap') }
 *              A unit card or a leader can be an upgrade too (Jump to Lightspeed: Piloting, a leader deployed as a Pilot):
 *              then z is 'up', on is its host, and its abilities are its `pilot` entry (abilOf).
 *   g.p[p]     { deck (top = end), hand, disc, res, ground, space, lead (leader uid), base (base uid) }
 *   g.fx       lasting effects { k, u?, p?, until: 'attack' | 'phase' | 'round', … }
 *   g.ph       per-phase facts the cards ask about (what was defeated, played, attacked, …)
 *   g.force    [p0, p1]: 1 while the Force is with that player (their Force token, Legends of the Force)
 *   g.cr       [p0, p1]: how many Credit tokens each player has (A Lawless Time)
 * Module state: S (the match state) is set by enter(); every function here reads it. Random numbers come from S.rng.
 */
import { CARDS } from './cards-data.js';
import { orderTriggers } from '../common/lib/triggers.js?v=20261208';
import { move, pick, rand } from '../common/cards/lcg/decide.js?v=20261227';
import { windows } from '../common/cards/lcg/windows.js?v=20261227';
import { addFx as addLasting, expireFx as expireLasting } from '../common/cards/lcg/effects.js?v=20261226';
import { see } from '../common/lib/known.js?v=20261208';
export { CARDS };

/** Ability registry filled by cards.js: REG.abil[cardId] (see cards.js for the shape); REG.delayed[name](f) runs a delayed "at the start of the regroup phase" effect. */
export const REG = { abil: {}, delayed: {} };
let S = null;
export const enter = st => { S = st; return st.g; };
export const G = () => S.g;
export const rnd = () => rand(S);
/**
 * The match in the shape the LCG library (../common/cards/lcg/) reads. What it lists is what a move's snapshot holds: the
 * game, the random numbers and the question; txn (the move under way) and log are the library's to handle. cs and P are
 * other names for parts of g, so not listed.
 */
export const LCG = Object.defineProperties({
  get g() { return S.g; }, set g(v) { S.g = v; },
  get rng() { return S.rng; }, set rng(v) { S.rng = v; },
  get ask() { return S.g.ask; }, set ask(v) { S.g.ask = v; },
  get txn() { return S.g.pend; }, set txn(v) { S.g.pend = v; },
  get log() { return S.log; },
}, { cs: { get: () => S.g.c }, P: { get: () => S.g && S.g.p } });
/** Thrown when a base has no HP left: the move stops and the game is over. */
export class End { }
/**
 * A base with no HP left. Two players: the game is over at once. More (CR 11.3, 12.7): that player is eliminated and the
 * game ends when the current phase does; it ends at once when one player or none is left.
 */
export const checkOver = () => {
  if (S.g.p.length === 2) { if ([0, 1].some(p => S.g.c[S.g.p[p].base].d >= CARDS[S.g.c[S.g.p[p].base].id].hp)) throw new End(); return; }
  const dead = players().filter(p => S.g.c[S.g.p[p].base].d >= CARDS[S.g.c[S.g.p[p].base].id].hp);
  if (!dead.length) return;
  for (const p of dead) eliminate(p);
  if (players().length <= 1) throw new End();
};

// ---------------------------------------------------------------------------------------------
// Seats: two players, or three or four (CR 11, Twin Suns CR 12). Seats go clockwise in seat order.
// ---------------------------------------------------------------------------------------------
/** How many seats the game has (2 when no match is entered: newPh in the test kit). */
export const nSeats = () => (S && S.g && S.g.p ? S.g.p.length : 2);
/** A per-player count, all 0. */
export const zeros = () => Array(nSeats()).fill(0);
/** Has p been eliminated (CR 11.3)? */
export const isOut = p => !!(S.g.out && S.g.out[p]);
/** The players still in the game, in seat order. */
export const players = () => [...Array(S.g.p.length).keys()].filter(p => !isOut(p));
/** The seats clockwise from p (p first), eliminated players left out. */
export const clockwise = p => { const n = S.g.p.length, out = []; for (let k = 0; k < n; k++) { const q = (p + k) % n; if (!isOut(q)) out.push(q); } return out; };
/** p's opponents still in the game, clockwise from p (CR 11.4.2: every other player). */
export const opponents = p => clockwise(p).filter(q => q !== p);
/** Is the game in the Twin Suns format (CR 12)? */
export const twinSuns = () => !!S.g.ts;

export const card = u => S.g.c[u];
/** A card's printed data: a double-sided leader's face-up side (REG.abil[id].sides, Chancellor Palpatine). */
export const data = u => { const c = S.g.c[u], a = REG.abil[c.id]; return a && a.sides ? a.sides[c.flip ? 1 : 0] : CARDS[c.id]; };
export const nameOf = u => data(u).n;
export const ctrlOf = u => S.g.c[u].ctrl;
export const ownerOf = u => S.g.c[u].own;
/**
 * "The opponent": with two players, the other one. With more, the next opponent clockwise (Twin Suns part 1: cards that
 * say "an opponent" resolve against them until they ask which).
 */
export const other = p => (S.g.p.length === 2 ? 1 - p : (opponents(p)[0] ?? (p + 1) % S.g.p.length));
export const P = p => S.g.p[p];
export const say = text => S.log.push(text);
export const seatName = p => S.seats[p].name;
/** A leader card, or a unit with a leader Pilot attached ("Attached unit is a leader unit", Jump to Lightspeed). */
export const isLeader = u => data(u).t === 'leader' || leaderPiloted(u) || leaderByUpgrade(u);
/** "Attached unit is a leader unit" (The Darksaber, Ashes of the Empire): an attached upgrade with makesLeader. */
const leaderByUpgrade = u => { const c = S.g.c[u]; return !!(c && c.ups && c.ups.length && c.ups.some(up => (REG.abil[S.g.c[up].id] || EMPTY).makesLeader)); };
const leaderPiloted = u => { const c = S.g.c[u]; return !!(c && c.ups && c.ups.some(up => CARDS[S.g.c[up].id].t === 'leader' && !((REG.abil[S.g.c[up].id] || EMPTY).pilot || EMPTY).notLeader)); };
/** A token unit (Battle Droid, Clone Trooper, …): created by abilities, removed from the game when it leaves play. */
export const isToken = u => data(u).t === 'tokenUnit';
export const isUnit = u => !!S.g.c[u] && (S.g.c[u].z === 'ground' || S.g.c[u].z === 'space') && !S.g.c[u].on;
export const inPlay = u => isUnit(u);
export const arenaOf = u => S.g.c[u].z;
export const units = p => [...S.g.p[p].ground, ...S.g.p[p].space];
export const allUnits = () => (S.g.p.length === 2 ? [...units(S.g.act ?? 0), ...units(other(S.g.act ?? 0))] : clockwise(S.g.act ?? 0).flatMap(units));
/** p's leaders still in their base zone (not deployed): one, or two in Twin Suns (CR 12.3). */
export const leadersHome = p => [S.g.p[p].lead, S.g.p[p].lead2].filter(u => u !== undefined);
/** p's leader cards, deployed or not (the aspects they give: CR 12.3.2). */
export const leaderCards = p => [S.g.p[p].ldr, S.g.p[p].ldr2].filter(u => u !== undefined);
/** Is leader u in its base zone, leader side up (not deployed, not a Pilot)? */
export const atHome = u => !!S.g.c[u] && S.g.c[u].z === 'lead';
/**
 * A card's traits now: printed ('Clone' too for a Clone's copy), traits an attached upgrade gives (Foundling:
 * abilOf(up).trait), and, for a unit in play or a leader, what lasting effects ({ k: 'trait', u, add?, del? }) and
 * constant abilities (`traits(src, u)` → { add?: [...], del?: [...] }) give or take away.
 */
export function traitsOf(u) {
  const c = S.g.c[u];
  let out = c.orig ? [...(data(u).tr || []), 'Clone'] : (data(u).tr || []).slice();
  for (const up of c.ups || []) { const t = (REG.abil[S.g.c[up].id] || EMPTY).trait; if (t) out.push(t); }
  // a card's own traits from elsewhere, in or out of play (Zam Wesell, Homeworlds: ownTraits(u) → [traits])
  const ot = (REG.abil[c.id] || EMPTY).ownTraits; if (ot) for (const t of ot(u)) if (!out.some(x => x.toUpperCase() === t.toUpperCase())) out.push(t);
  // "Enemy cards, including those not in play, lose that Trait for this phase" (The First Legion): { k: 'loseTrait', q, t }
  for (const f of S.g.fx) if (f.k === 'loseTrait' && (c.ctrl ?? c.own) === f.q) out = out.filter(x => x.toUpperCase() !== f.t.toUpperCase());
  if (tdepth > 2) return out;
  if (!isUnit(u) && c.z !== 'lead') {
    // "each Creature unit you own that isn't in play gains the Underworld trait" (Malakili): traitsOut(src, u) → { add }
    if (c.z === 'out' || c.z === 'up') return out;
    tdepth++;
    try { for (const s of sources()) { const fn = abilOf(s).traitsOut; const r = fn && !(isUnit(s) && abilLost(s)) ? fn(s, u) : null; if (r) for (const t of r.add || []) if (!out.some(x => x.toUpperCase() === t.toUpperCase())) out.push(t); } } finally { tdepth--; }
    return out;
  }
  const apply = r => { if (!r) return; for (const t of r.add || []) if (!out.some(x => x.toUpperCase() === t.toUpperCase())) out.push(t); for (const t of r.del || []) out = out.filter(x => x.toUpperCase() !== t.toUpperCase()); };
  tdepth++;
  try { for (const s of sources()) { const fn = abilOf(s).traits; if (fn) apply(fn(s, u)); } } finally { tdepth--; }
  for (const f of S.g.fx) if (f.k === 'trait' && f.u === u) apply(f);
  return out;
}
let tdepth = 0;
export const hasTrait = (u, t) => traitsOf(u).some(x => x.toUpperCase() === t.toUpperCase());
export const isUnique = u => !S.g.c[u].orig && !!data(u).u;
export const costOfCard = u => data(u).cost || 0;
export const aspectsOf = u => data(u).asp || [];
/** Coordinate (TWI): its abilities are in force while the controller has 3 or more units in play. */
export const coordinated = p => [...S.g.p[p].ground, ...S.g.p[p].space].length >= 3;
export const hasAspect = (u, a) => aspectsOf(u).includes(a);
export const isNonLeader = u => !isLeader(u);
export const isVehicle = u => hasTrait(u, 'Vehicle');
/** A unit card or leader attached as an upgrade (a Pilot played with Piloting, a leader deployed as a Pilot, Phantom II). */
export const isUnitUpgrade = u => { const c = S.g.c[u]; return !!c && c.on !== undefined && (CARDS[c.id].t === 'unit' || CARDS[c.id].t === 'leader'); };
/** The upgrade power and HP an attached card gives: an upgrade's printed stats, a Pilot's upgrade box (data `up`). */
export const upStats = up => { const d = CARDS[S.g.c[up].id]; if (d.up) return d.up; return d.t === 'upgrade' || d.t === 'token' ? [d.p || 0, d.hp || 0] : [0, 0]; };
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
const KW_START = /^((?:(?:sentinel|saboteur|overwhelm|ambush|grit|shielded|hidden|plot|support|fortify|raid \d+|restore \d+|exploit \d+)\s*)+)/i;
/** A card text with nothing but keywords this engine reads from the data (cards like that need no entry in cards*.js). */
export const KW_ONLY = /^((sentinel|saboteur|overwhelm|ambush|grit|shielded|hidden|plot|support|raid \d+|restore \d+|exploit \d+|smuggle\s*\[[^\]]*\])\s*(\([^)]*\))?\s*)+$/i;
/** Plot (Secrets of Power) is printed last, after the card's other abilities: "… Plot (When you deploy a leader, …)" or a bare "Plot" at the end. */
const PLOT_RE = /(^|\s)Plot(?= \(When you deploy|\s*$)/;
export const printedPlot = id => PLOT_RE.test((CARDS[id] && CARDS[id].text) || '');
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
  if (d.t !== 'leader' && printedPlot(id)) kw.plot = true;
  kwCache.set(key, kw);
  return kw;
}
const mergeKw = (a, b) => { for (const [k, v] of Object.entries(b || {})) a[k] = typeof v === 'number' ? (a[k] || 0) + v : (a[k] || v); };

/** Leaders lose their abilities (Brain Invaders: every leader, but not its epic actions). */
const leadersBlank = () => players().some(p => [...S.g.p[p].ground, ...S.g.p[p].space].some(x => { const a = REG.abil[S.g.c[x].id]; return a && a.blankLeaders && !S.g.fx.some(f => f.k === 'noAbil' && f.u === x); }));
/** A card that has lost its abilities: a lasting effect, every leader (Brain Invaders), or an attached upgrade that blanks it (Imprisoned: abilOf(up).blank). */
export const abilLost = u => S.g.fx.some(f => f.k === 'noAbil' && f.u === u) || (S.g.c[u] && CARDS[S.g.c[u].id].t === 'leader' && leadersBlank()) || !!(S.g.c[u] && S.g.c[u].ups && S.g.c[u].ups.some(up => (REG.abil[S.g.c[up].id] || EMPTY).blank)) || blankNamed(u)
  || (!!S.g.atk && S.g.atk.u === u && !!(S.g.c[u] && S.g.c[u].ups.some(up => (REG.abil[S.g.c[up].id] || EMPTY).blankAttacking)));   // Condemn
/**
 * "Name a card. While this unit is in play, each non-leader card an opponent owns with that name, including those not in
 * play, loses all abilities" (Galen Erso, Secrets of Power): a unit in play with c.blankName, while it has its abilities.
 */
let bdepth = 0;
function blankNamed(u) {
  const c = S.g.c[u];
  if (!S.g.blank || !c || bdepth > 1 || CARDS[c.id].t === 'leader') return false;
  bdepth++;
  try { return players().some(p => p !== c.own && [...S.g.p[p].ground, ...S.g.p[p].space].some(x => S.g.c[x].blankName && S.g.c[x].blankName === CARDS[c.orig || c.id].n && !abilLost(x))); } finally { bdepth--; }
}
const EMPTY = {};
/** a's abilities with b's added (Coordinate): stat functions add up, lists join, the rest b fills in where a has none. */
function mergeAbil(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) {
    if (!(k in a)) out[k] = v;
    else if (Array.isArray(v)) out[k] = [...a[k], ...v];
    else if (k === 'stat') out[k] = (s, u) => { const r = a.stat(s, u) || {}, q = v(s, u) || {}; return { p: (r.p || 0) + (q.p || 0), h: (r.h || 0) + (q.h || 0), kw: { ...(r.kw || {}), ...(q.kw || {}) } }; };
    else if (typeof v === 'function' && typeof a[k] === 'function') out[k] = (...x) => { a[k](...x); v(...x); };
    else out[k] = v;
  }
  return out;
}
const merged = new WeakMap();
/** with its Coordinate part (entry.coord) while the controller has 3 or more units. */
function withCoord(a, u) {
  if (!a || !a.coord || !coordinated(S.g.c[u].ctrl)) return a || EMPTY;
  if (!merged.has(a)) merged.set(a, mergeAbil(a, a.coord));
  return merged.get(a);
}
/** The abilities in force on a card now (a leader: its leader side, its other side once flipped, or its unit side once deployed). */
export function abilOf(u) {
  const a = REG.abil[S.g.c[u].id];
  if (!a) return EMPTY;
  if (isUnitUpgrade(u)) return a.pilot || EMPTY;   // a unit card or a leader attached as an upgrade: its Piloting side
  if (CARDS[S.g.c[u].id].t === 'leader') {
    if (leadersBlank()) return EMPTY;
    return withCoord(S.g.c[u].dep ? a.unit : S.g.c[u].flip ? a.back : a.lead, u);
  }
  return withCoord(a, u);
}
/** Every card whose constant abilities apply: units, a leader's face-up side, upgrades. */
export function sources() {
  const out = [];
  for (const p of players()) {
    const z = S.g.p[p];
    for (const u of [...z.ground, ...z.space]) { if (!abilLost(u)) out.push(u); for (const up of S.g.c[u].ups) out.push(up); }
    for (const l of [z.lead, z.lead2]) if (l !== undefined && !S.g.c[l].dep) out.push(l);
    if (z.base !== undefined) { out.push(z.base); for (const up of S.g.c[z.base].ups || []) out.push(up); }   // Fortify upgrades (Homeworlds)
  }
  return out;
}
/** The upgrades on p's base (Fortify, Homeworlds): "if your base is upgraded". */
export const baseUpgrades = p => (S.g.p[p].base !== undefined ? (S.g.c[S.g.p[p].base].ups || []).slice() : []);
let depth = 0, pdepth = 0;
/** { p, h, kw } for a unit in play: printed, tokens, upgrades, lasting effects and everyone's constant abilities. */
export function calc(u) {
  const c = S.g.c[u], d = CARDS[c.id];
  let p = d.p || 0, h = d.hp || 0;
  for (const up of c.ups) { const pr = (REG.abil[S.g.c[up].id] || EMPTY).printed; if (pr) { p = pr.p; h = pr.h; } }   // Size Matters Not
  // "its printed power / HP is considered to be N": lasting effects { k: 'printed', u, p?, h? } (Adventurer Sniper Rifle) and
  // constant abilities printedFor(src, u) → { p?, h? } (Obi-Wan Kenobi, Protector of Felucia)
  for (const f of S.g.fx) if (f.k === 'printed' && f.u === u) { if (f.p !== undefined) p = f.p; if (f.h !== undefined) h = f.h; }
  if (pdepth < 2) { pdepth++; try { for (const s of sources()) { const fn = abilOf(s).printedFor; const r = fn && !(isUnit(s) && abilLost(s)) ? fn(s, u) : null; if (r) { if (r.p !== undefined) p = r.p; if (r.h !== undefined) h = r.h; } } } finally { pdepth--; } }
  const lost = abilLost(u);   // it lost its abilities: nothing gives it keywords either ("can't gain abilities")
  const kw = lost ? {} : { ...printedKw(c.id, c.dep) };
  p += c.ex + (c.adv || 0) - (c.wk || 0); h += c.ex - (c.wk || 0);   // Advantage tokens (Ashes of the Empire): +1/+0 each; Weakness tokens (Homeworlds): -1/-1 each
  for (const up of c.ups) { const [up0, up1] = upStats(up); p += up0; h += up1; }
  for (const f of S.g.fx) {
    if (f.u !== u) continue;
    if (f.k === 'st') { p += f.p || 0; h += f.h || 0; } else if (f.k === 'kw') { if (!lost) mergeKw(kw, f.kw); } else if (f.k === 'noKw') delete kw[f.name];
  }
  const atk = S.g.atk, lose = [];
  if (depth < 3) {
    depth++;
    try {
      for (const s of sources()) {
        const fn = abilOf(s).stat;
        if (!fn) continue;
        const r = fn(s, u);
        if (!r) continue;
        p += r.p || 0; h += r.h || 0; if (r.kw && !lost) mergeKw(kw, r.kw);
        if (r.lose) lose.push(...r.lose);   // "loses Sentinel" (Marrok, Poe Dameron: stat → { lose: ['sentinel'] })
      }
      // Support: the attacker uses the Support unit's stat(src, u) for this attack, with src = the attacker (supportAbil)
      const sf = atk && atk.o.sup !== undefined && S.g.c[atk.u] && !abilLost(atk.u) ? supportAbil(atk.o.sup).stat : null;
      const r = sf ? sf(atk.u, u) : null;
      if (r) { p += r.p || 0; h += r.h || 0; if (r.kw && !lost) mergeKw(kw, r.kw); }
    } finally { depth--; }
  }
  for (const f of S.g.fx) if (f.k === 'noKw' && f.u === u) delete kw[f.name];
  // constant abilities that take keywords away: loseKw(src, u) → [names] ("the attacker loses Overwhelm": Deadly Vulnerability, ASH)
  if (depth < 3) for (const s of sources()) { const fn = abilOf(s).loseKw; if (fn) for (const k of fn(s, u) || []) delete kw[k]; }
  // "Enemy units lose Ambush and Support" (Domesticated Loth-Cat, Ashes of the Empire): loseKw(src, u) → [keyword names]
  for (const s of sources()) { const fn = abilOf(s).loseKw; const r = fn ? fn(s, u) : null; if (r) for (const k of r) delete kw[k]; }
  for (const f of S.g.fx) if (f.k === 'loseKw' && f.u === u) lose.push(...f.kw);   // "a unit loses Sentinel for this phase" (Teeka, Homeworlds)
  for (const k of lose) delete kw[k];
  if (c.dep && abilLost(u)) for (const k of Object.keys(kw)) delete kw[k];   // a blank leader unit can't gain abilities either
  // "loses its Keywords (and can't gain keywords) for this phase" (Screeching TIE Fighter): { k: 'noKwAll', u }
  if (S.g.fx.some(f => f.k === 'noKwAll' && f.u === u)) for (const k of KEYWORD_NAMES) delete kw[k];
  // "loses all abilities except for Grit. Attached unit gains Grit." (Exiled from the Force: abilOf(up).keepKw)
  for (const up of c.ups) { const kk = (REG.abil[S.g.c[up].id] || EMPTY).keepKw; if (kk) Object.assign(kw, kk); }
  if (atk && atk.u === u && atk.o.kw) mergeKw(kw, atk.o.kw);
  if (kw.grit) p += c.d;
  // Hidden (Legends of the Force): can't be attacked the phase it was played or deployed, unless it has Sentinel
  if (kw.hidden && enteredThisPhase(u)) kw.untargetable = true;
  if (atk && atk.u === u) p += (atk.o.p || 0) + (kw.raid || 0) * (kw.raidX2 ? 2 : 1);
  if (atk && (atk.t === u || (atk.t2 === u)) && atk.o.dp) p += atk.o.dp;
  // "each enemy unit gets -4/-0 while attacking that unit" (I Have the High Ground)
  // "For this phase, each enemy unit gets -2/-0 while it's attacking a base" (Sly Moore): { k: 'atkBase', p: whose enemies, n }
  if (atk && atk.u === u && atk.t === 'base') for (const f of S.g.fx) if (f.k === 'atkBase' && c.ctrl !== f.p) p += f.n;
  if (atk && atk.u === u) for (const f of S.g.fx) if (f.k === 'vsAttacker' && (f.t === atk.t || f.t === atk.t2) && S.g.c[f.t] && S.g.c[f.t].ctrl !== c.ctrl) p += f.p || 0;
  return { p: Math.max(0, p), h, kw };
}
/** Was u played (from anywhere) or deployed (a leader) this phase? Hidden asks this (Forceteki wasPlayedDeployedOrCreatedThisPhase). */
/** The keywords a card can have (CR 7.5): what "loses its keywords" takes away. */
export const KEYWORD_NAMES = ['ambush', 'bounty', 'coordinate', 'exploit', 'fortify', 'grit', 'hidden', 'overwhelm', 'piloting', 'plot', 'raid', 'restore', 'saboteur', 'sentinel', 'shielded', 'smuggle', 'support'];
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
const F = () => S.g.force || (S.g.force = zeros());
/** "While the Force is with you": p has their Force token. */
export const forceWith = p => !!F()[p];
/** "The Force is with you (create your Force token)": nothing happens if it already is. */
export function createForce(p) { if (F()[p]) return false; F()[p] = 1; tokenMade(p); say(`The Force is with ${S.seats[p].name}`); return true; }
/** "Use the Force (lose your Force token)": false if p does not have it. "When you use the Force" abilities trigger. */
export function useForce(p) {
  if (!F()[p]) return false;
  F()[p] = 0;
  const h = S.g.ph; h.force = h.force || zeros(); h.force[p]++;
  say(`${S.seats[p].name} uses the Force`);
  afterAbility(() => emit('forceUsed', { p }));
  return true;
}
/** How many times p used the Force this phase (Avar Kriss). */
export const forceUsedThisPhase = p => (S.g.ph.force || zeros())[p];
/** "You may use the Force. If you do, …": asks p only when the Force is with them; true when they used it. */
export function mayUseForce(p, prompt, o = {}) { return forceWith(p) && yn(p, prompt || 'Use the Force (lose your Force token)?', o) && useForce(p); }

// ---------------------------------------------------------------------------------------------
// Credit tokens (A Lawless Time): token cards in a player's base zone, kept as a count per player (g.cr). "While paying
// resources, you may defeat this token. If you do, pay 1 less" (rules.js pay); defeated, taken control of, or blanked
// ("Enemy Credit tokens lose all abilities": Conveyex Security Captain, abilOf(s).blankEnemyCredits) as cards say.
// ---------------------------------------------------------------------------------------------
const CR = () => S.g.cr || (S.g.cr = zeros());
/** How many Credit tokens p has. */
export const credits = p => CR()[p];
/** p's Credit tokens have lost their abilities (an enemy Conveyex Security Captain): they can't pay for anything. */
export const creditsBlank = p => sources().some(s => S.g.c[s].ctrl !== p && isUnit(s) && !abilLost(s) && abilOf(s).blankEnemyCredits);
/** The Credit tokens p may defeat to pay 1 less each. */
export const usableCredits = p => (creditsBlank(p) ? 0 : CR()[p]);
/** "Create a Credit token" (n of them) for p. */
export function createCredit(p, n = 1) {
  if (n <= 0) return;
  CR()[p] += n; tokenMade(p, n);
  say(`${S.seats[p].name} creates ${n === 1 ? 'a Credit token' : `${n} Credit tokens`} (${CR()[p]})`);
  emit('creditCreated', { p, n });
}
/** Defeat up to n of p's Credit tokens; returns how many were. o.pay: to pay a cost (ph().crPaid counts them). */
export function defeatCredits(p, n = 1, o = {}) {
  const k = Math.min(n, CR()[p]);
  if (k <= 0) return 0;
  CR()[p] -= k;
  say(`${S.seats[p].name} defeats ${k === 1 ? 'a Credit token' : `${k} Credit tokens`}${o.pay ? ' to pay 1 less each' : ''}`);
  if (o.pay) { const h = S.g.ph; h.crPaid = h.crPaid || zeros(); h.crPaid[p] += k; }
  return k;
}
/** p takes control of one of q's Credit tokens (Lieutenant Gorn). */
export function takeCredit(q, p) { if (!CR()[q] || p === q) return false; CR()[q]--; CR()[p]++; say(`${S.seats[p].name} takes control of a Credit token of ${S.seats[q].name}`); return true; }
/** "If you created a token this phase" (The Client): token units, Shield, Experience, Credit and Force tokens created by p. */
export const tokensMadeThisPhase = p => ((S.g.ph && S.g.ph.tokens) || zeros())[p];
// given: a token upgrade given to a unit (ph.given: tokensGivenThisPhase)
function tokenMade(p, n = 1, given) { if (p === undefined || p === null || !S.g.ph) return; const h = S.g.ph; h.tokens = h.tokens || zeros(); h.tokens[p] += n; if (given) { h.given = h.given || zeros(); h.given[p] += n; } }

// ---------------------------------------------------------------------------------------------
// Whose card ability is resolving: "can't be exhausted / returned to hand by enemy card abilities"
// ---------------------------------------------------------------------------------------------
/** Is the ability resolving now (actor(), see as() below) an enemy's of u's controller? */
const byEnemy = u => { const a = actor(); return a.p !== undefined && a.p !== S.g.c[u].ctrl; };

// ---------------------------------------------------------------------------------------------
// Decisions
// ---------------------------------------------------------------------------------------------
/** Ask seat one of q.opts [{ v, label, … }] (k: how the page shows it, 'pick' or 'yn'); returns its v, or stops the move until there is an answer. */
function question(seat, q) {
  const t = S.g.pend;
  if (t && !t.snap) t.cur ??= 0;   // a list of answers with no move under way (the tests call an effect directly)
  return pick(LCG, seat, { ...q, kind: 'option', cands: q.opts.map(o => o.v) });
}
/** Make the move a: a new one, or the answer { t: 'ans', v } to g.ask. run(action) is the whole move, run again for each answer. Returns whether it has drawn a random number. */
export function runMove(a, run) {
  const g = S.g;
  if (g.pend && g.pend.a) {   // a question asked before December 2026's change to decide.js: g.pend { a, ans } and g.snap (JSON)
    const o = JSON.parse(g.snap);
    g.pend = { snap: { keys: { g: { ...o.g, ask: null, pend: null }, rng: o.rng, ask: null }, logLen: o.log }, ans: [g.pend.a, ...g.pend.ans] };
  }
  const from = g.pend ? g.pend.snap.keys.rng : S.rng;   // when the move began
  move(LCG, { v: a.t === 'ans' ? a.v : a }, (st, root) => { LATER = []; run(root); });
  return S.rng !== from;
}
/**
 * "Can't be captured, damaged, or defeated by enemy card abilities" (Lurking TIE Phantom: abilOf(u).enemyProof): is the
 * ability resolving now (actor(), see as()) an enemy's? Combat damage and having no HP left are not abilities.
 */
const protectedFrom = u => { const a = actor(); return a.p !== undefined && a.p !== S.g.c[u].ctrl && !abilLost(u) && !!abilOf(u).enemyProof; };
const cv = u => `c${u}`;
const label = u => nameOf(u);
/** Choose one of opts [{ v, label?, u? }]; returns its v (or null when there is nothing / "none" was chosen). */
export function ask1(p, prompt, opts, o = {}) {
  if (!opts.length) return null;
  if (opts.length === 1 && !o.may) return opts[0].v;
  const all = o.may ? [...opts, { v: 'none', label: o.mayLabel || 'None' }] : opts;
  const a = question(p, { k: 'pick', prompt, opts: all, hint: o.hint || 'any', src: o.src });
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
export function yn(p, prompt, o = {}) { return question(p, { k: 'yn', prompt, opts: [{ v: 'y', label: o.yes || 'Yes' }, { v: 'n', label: o.no || 'No' }], src: o.src }) === 'y'; }
export function choose(p, prompt, options, o = {}) { return ask1(p, prompt, options.map(([v, l]) => ({ v: `s${v}`, label: l })), o); }
export function num(p, prompt, min, max, o = {}) {
  const opts = []; for (let k = min; k <= max; k++) opts.push({ v: `n${k}`, label: String(k) });
  if (opts.length === 1) return min;
  return Number(question(p, { k: 'pick', prompt, opts, hint: 'num', src: o.src }).slice(1));
}
/** A player (seat) among the two. */
export function pickPlayer(p, prompt, o = {}) {
  const opts = S.g.p.length === 2 ? [{ v: 'p' + p, label: 'You' }, { v: 'p' + other(p), label: 'Opponent' }] : [{ v: 'p' + p, label: 'You' }, ...opponents(p).map(q => ({ v: 'p' + q, label: S.seats[q].name }))];
  const v = ask1(p, prompt, opts, o); return v === null ? null : Number(v.slice(1));
}

// ---------------------------------------------------------------------------------------------
// Moving cards
// ---------------------------------------------------------------------------------------------
let nextUid = 1;
export function newCard(id, own) {
  const u = S.g.n++;
  S.g.c[u] = { id, own, ctrl: own, z: 'out', x: 0, d: 0, sh: 0, ex: 0, adv: 0, wk: 0, ups: [] };
  return u;
}
function removeFromZone(u) {
  const c = S.g.c[u];
  if (c.z === 'cap' && c.guard !== undefined && S.g.c[c.guard]) S.g.c[c.guard].cap = (S.g.c[c.guard].cap || []).filter(x => x !== u);
  c.guard = undefined;
  const z = S.g.p[c.ctrl];
  for (const k of ['deck', 'hand', 'disc', 'res', 'ground', 'space']) { const i = z[k].indexOf(u); if (i >= 0) z[k].splice(i, 1); }
  for (const pz of S.g.p) for (const k of ['deck', 'hand', 'disc', 'res', 'ground', 'space']) { const i = pz[k].indexOf(u); if (i >= 0) pz[k].splice(i, 1); }
}
/**
 * "Units that entered play this phase (including tokens and leaders)" (Twin Suns 2026: Anakin Skywalker, Padmé Amidala):
 * ph.entered lists { u, p } for every unit that entered an arena this phase (played, created, deployed, rescued, a Pilot
 * becoming a unit), p the player it entered under (Forceteki CardsEnteredPlayThisPhaseWatcher).
 */
// A unit that enters play neither played nor created (rescued, a Pilot ejected to an arena, Death From Above) emits
// 'entered' { u, p }: "when a unit enters play" listens to 'played', 'created' and 'entered' (Trap Field, Homeworlds)
export function enteredPlay(u, p) { if (S.g.ph) (S.g.ph.entered ||= []).push({ u, p }); }
/** Put a card in a zone of its owner (or of p for arenas and resources): hand, disc, deck (top), deckBottom, res, ground, space. */
const HIDDEN_ZONES = ['deck', 'hand', 'res', 'out'];
export function moveTo(u, zone, p) {
  const c = S.g.c[u];
  if (CARDS[c.orig || c.id].t === 'tokenUnit' && zone !== 'ground' && zone !== 'space') zone = 'out';   // a token unit that leaves play is removed from the game
  // a face-up card going back to its owner's hand: the other seat saw it and keeps knowing it (common/lib/known.js)
  if (zone === 'hand' && !HIDDEN_ZONES.includes(c.z)) for (let q = 0; q < S.g.p.length; q++) if (q !== c.own) see(S.g, q, u, `hand:${c.own}`);
  const wasInPlay = c.z === 'ground' || c.z === 'space';
  removeFromZone(u);
  const owner = p === undefined ? c.own : p;
  c.x = 0; c.d = 0; c.sh = 0; c.ex = 0; c.adv = 0; c.wk = 0;
  if ((zone === 'ground' || zone === 'space') && !wasInPlay) enteredPlay(u, owner);
  if (zone === 'ground' || zone === 'space' || zone === 'res') { c.ctrl = owner; c.z = zone; S.g.p[owner][zone].push(u); if (zone === 'res' && c.orig) { c.id = c.orig; delete c.orig; } return; }
  if (c.orig) { c.id = c.orig; delete c.orig; }   // a Clone stops being a copy when it leaves play
  c.ctrl = c.own;
  if (zone === 'out') { c.z = 'out'; return; }
  if (zone === 'deckBottom') { c.z = 'deck'; S.g.p[c.own].deck.unshift(u); return; }
  c.z = zone;
  S.g.p[c.own][zone].push(u);
}
export const shuffleDeck = p => { const d = S.g.p[p].deck; for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } };
export function draw(p, n = 1) {
  const out = [];
  for (let k = 0; k < n; k++) {
    const d = S.g.p[p].deck;
    if (!d.length) { say(`${S.seats[p].name} cannot draw: 3 damage to their base`); damageBase(p, 3, { src: null, by: null }); continue; }
    const u = d.pop(); S.g.c[u].z = 'hand'; S.g.p[p].hand.push(u); out.push(u);
    if (S.g.phase === 'action' && S.g.ph) { S.g.ph.drawn = S.g.ph.drawn || zeros(); S.g.ph.drawn[p]++; }
  }
  if (out.length) say(`${S.seats[p].name} draws ${out.length === 1 ? 'a card' : out.length + ' cards'}`);
  if (out.length) emit('drew', { p, n: out.length });   // "when an opponent draws 1 or more cards" (Seasoned Fleet Admiral)
  // "When a player draws 1 or more cards during the action phase" (Chairman Papanoida): one event per draw
  if (out.length && S.g.phase === 'action') emit('cardsDrawn', { p, n: out.length });
  // "When you draw this card during the action phase" (Rey, With Palpatine's Power): onDraw on the card drawn
  if (S.g.phase === 'action') {
    const items = out.filter(u => (REG.abil[S.g.c[u].id] || EMPTY).onDraw).map(u => ({ seat: p, key: `draw:${u}`, label: `${nameOf(u)}: when drawn`, run: () => { if (S.g.c[u].z === 'hand') asActor(p, () => REG.abil[S.g.c[u].id].onDraw({ me: u, p, ev: {} })); } }));
    if (items.length) emit('drawn', { p }, items);
  }
  return out;
}
export const topCards = (p, n) => S.g.p[p].deck.slice(-n).reverse();
/** Discard a card from p's hand: ph().discarded remembers it, and "when a player discards a card from their hand" triggers. */
export function discardFromHand(p, u) { discardMany(p, [u]); }
/**
 * Discard these cards from p's hand at once: a 'discarded' event for each, then one 'handDiscards' event ("when you reveal
 * or discard 1 or more cards from your hand": Padmé Amidala).
 */
export function discardMany(p, list) {
  for (const u of list) { moveTo(u, 'disc'); say(`${S.seats[p].name} discards ${nameOf(u)}`); (ph().discarded ||= []).push({ u, p, from: 'hand' }); }
  for (const u of list) discardItems(u, p, 'hand');   // a card's own "when discarded" (That's a Rock) and 'discarded' reactions
  if (list.length) emit('handDiscards', { p, list });
}
/**
 * Reveal cards from p's hand (Secrets of Power: disclose, "reveal an event"): named in the log, kept known to the other seat
 * while they stay in that hand (common/lib/known.js), and a 'revealed' event (Padmé Amidala).
 */
export function reveal(p, list) {
  if (!list.length) return;
  say(`${S.seats[p].name} reveals ${list.map(u => nameOf(u)).join(', ')}`);
  for (const q of S.g.p.length === 2 ? [other(p)] : opponents(p)) see(S.g, q, list, `hand:${p}`);
  emit('revealed', { p, list });
}
const ASPECT_NAMES = ['Vigilance', 'Command', 'Aggression', 'Cunning', 'Heroism', 'Villainy'];
/** Can the cards `chosen` plus some of `rest` cover every icon in `need` (a list with repeats)? */
function coverable(need, rest) {
  if (!need.length) return true;
  const a = need[0];
  return rest.some((u, i) => { if (!aspectsOf(u).includes(a)) return false; const left = need.slice(); for (const x of aspectsOf(u)) { const j = left.indexOf(x); if (j >= 0) left.splice(j, 1); } return coverable(left, rest.filter((_, k) => k !== i)); });
}
const missing = (need, chosen) => { const left = need.slice(); for (const u of chosen) for (const x of aspectsOf(u)) { const j = left.indexOf(x); if (j >= 0) left.splice(j, 1); } return left; };
/**
 * Disclose (Secrets of Power, CR 8.39): reveal cards from your hand that have these aspect icons among them. need: the
 * icons, repeats counted ('Vigilance', 'Vigilance', 'Villainy'). o.may (default): "you may disclose" — the player is asked
 * whether to, even when their hand can't do it, so the question shows the opponent nothing (Forceteki masks it too).
 * o.any: one card with any one of the icons (Leia Organa); o.some: any of the icons, one card each at most (Ebon Hawk:
 * "Heroism and/or Villainy"). Returns the revealed cards, or null when nothing was disclosed.
 */
export function disclose(p, need, o = {}) {
  const hand = S.g.p[p].hand;
  const may = o.may !== false;
  const what = o.any ? need.join(' or ') : o.some ? need.join(' and/or ') : need.join(' ');
  const can = o.any || o.some ? hand.some(u => aspectsOf(u).some(a => need.includes(a))) : coverable(need, hand);
  if (may && !yn(p, o.prompt || `Disclose ${what} (reveal cards from your hand with these aspect icons among them)?`, { yes: 'Disclose', no: 'No', src: o.src })) return null;
  if (!can) { if (may) say(`${S.seats[p].name} cannot disclose ${what}`); return null; }
  const chosen = [];
  if (o.any) {
    const u = pickUnit(p, `Disclose ${what}: reveal a card from your hand`, hand.filter(x => aspectsOf(x).some(a => need.includes(a))), { hint: 'any' });
    chosen.push(u);
  } else if (o.some) {
    while (true) {
      const left = need.filter(a => !chosen.some(u => aspectsOf(u).includes(a)));
      const cands = hand.filter(x => !chosen.includes(x) && aspectsOf(x).some(a => left.includes(a)));
      if (!left.length || !cands.length) break;
      const u = pickUnit(p, `Disclose ${what}: reveal a card (${left.join(', ')} not shown yet)`, cands, { may: chosen.length > 0, hint: 'any' });
      if (u === null) break;
      chosen.push(u);
    }
  } else {
    while (missing(need, chosen).length) {
      const left = missing(need, chosen);
      const cands = hand.filter(x => !chosen.includes(x) && aspectsOf(x).some(a => left.includes(a)) && coverable(missing(left, [x]), hand.filter(y => y !== x && !chosen.includes(y))));
      chosen.push(pickUnit(p, `Disclose ${what}: reveal a card (still to show: ${left.join(', ')})`, cands, { hint: 'any' }));
    }
  }
  say(`${S.seats[p].name} discloses ${what}`);
  reveal(p, chosen);
  return chosen;
}
export { ASPECT_NAMES };
/** Discard the top n of p's deck; returns the uids. */
export function discardTop(p, n) {
  const out = [];
  for (let k = 0; k < n && S.g.p[p].deck.length; k++) { const u = S.g.p[p].deck.pop(); moveTo(u, 'disc'); out.push(u); (ph().discarded ||= []).push({ u, p, from: 'deck' }); }
  // "When you discard a card from your deck" (Sebulba's Podracer), "when this event is discarded" (That's a Rock): after the whole discard
  for (const u of out) discardItems(u, p, 'deck');
  return out;
}
/** A card's own "when this card is discarded from your hand or deck" (abilOf: onDiscard(c), c.ev.from) and everyone's 'discarded' reactions. */
function discardItems(u, p, from) {
  const own = (REG.abil[S.g.c[u].id] || EMPTY).onDiscard;
  const items = own && S.g.c[u].z === 'disc' ? [{ seat: p, src: u, key: `disc:${u}`, label: `${nameOf(u)}: when discarded`, run: () => runAbility(u, own, { from }, p) }] : [];
  emit('discarded', { u, p, from }, items);
}
/** Take control of a resource (it keeps its ready / exhausted state). */
export function controlResource(u, p) { const c = S.g.c[u]; if (c.z !== 'res' || c.ctrl === p) return; const x = c.x; removeFromZone(u); c.ctrl = p; c.z = 'res'; S.g.p[p].res.push(u); c.x = x; say(`${S.seats[p].name} takes control of a resource`); }
export function putOnBottom(u) { moveTo(u, 'deckBottom'); }
/** Resource card u for p (exhausted unless o.ready). "When you resource a card" (Maz Kanata, Icons 2027) reacts to the 'resourced' event. */
export function addResource(p, u, o = {}) { moveTo(u, 'res', p); S.g.c[u].x = o.ready ? 0 : 1; emit('resourced', { p, u }); }

// ---------------------------------------------------------------------------------------------
// Lasting effects
// ---------------------------------------------------------------------------------------------
export const addFx = f => { addLasting(S.g, f); };
export function expireFx(until) { for (const w of until === 'phase' ? ['phase', 'attack'] : [until]) expireLasting(S.g, w); }
export const fxFor = (k, u) => S.g.fx.filter(f => f.k === k && f.u === u);

// ---------------------------------------------------------------------------------------------
// Damage, healing, tokens
// ---------------------------------------------------------------------------------------------
/**
 * "If a friendly ability would deal damage, you may have that ability deal that much damage plus 1 instead" (Ty Yorrick,
 * Homeworlds): a source with dmgPlus whose controller is the one whose ability deals it; asked each time.
 */
function abilityDmgPlus(n, what) {
  const p = actor().p;
  if (n <= 0 || p === undefined || p === null) return n;
  for (const s of sources()) if (isUnit(s) && !abilLost(s) && abilOf(s).dmgPlus && S.g.c[s].ctrl === p && yn(p, `${nameOf(s)}: deal ${n + 1} damage to ${what} instead of ${n}?`, { src: s })) { say(`${nameOf(s)}: the ability deals ${n + 1} damage instead`); return n + 1; }
  return n;
}
export function damageBase(p, n, o = {}) {
  if (n <= 0 || isOut(p)) return 0;
  if (!o.combat) n = abilityDmgPlus(n, `${S.seats[p].name}'s base`);
  const b = S.g.c[S.g.p[p].base];
  const shut = S.g.fx.find(f => f.k === 'baseShield' && f.p === p);   // Close the Shield Gate: the next damage to it this phase
  if (shut) { S.g.fx = S.g.fx.filter(f => f !== shut); say(`The damage to ${S.seats[p].name}'s base is prevented`); return 0; }
  // "If your base would be dealt more than 4 damage, prevent all but 4 of that damage" (At Attin Safety Droid, Ashes of
  // the Empire): baseCap(src, p) → the most p's base can be dealt at once
  for (const s of sources()) { const fn = abilOf(s).baseCap; const m = fn && !(isUnit(s) && abilLost(s)) ? fn(s, p) : null; if (m !== null && m !== undefined && n > m) { say(`${nameOf(s)} prevents ${n - m} damage to ${S.seats[p].name}'s base`); n = m; } }
  // "If attached base would be dealt 5 or more damage, prevent that damage" (Alliance Shield Generator, Homeworlds):
  // basePrevent(src, p, n) → true when it prevents all of it (it does its own "if you do")
  if (!o.unprev) for (const s of sources()) { const fn = abilOf(s).basePrevent; if (fn && n > 0 && fn(s, p, n)) { say(`${nameOf(s)} prevents the damage to ${S.seats[p].name}'s base`); return 0; } }
  if (n <= 0) return 0;
  b.d += n;
  ph().baseDmg[p] += n;
  // who damaged which base this phase (Secrets of Power: Retaliation, Tempest Assault, Cassian Andor): ph.baseBy[by][p], ph.baseHit [{ u, p }]
  const who = 'by' in o ? o.by : actor().p;
  if (who !== undefined && who !== null) { const h = ph(); h.baseBy = h.baseBy || S.g.p.map(() => zeros()); h.baseBy[who][p] += n; }
  // who damaged p's base last (Twin Suns, CR 12.6.2: the player who eliminates p heals 5)
  if (S.g.p.length > 2 && who !== undefined && who !== null) (S.g.lastHit ||= zeros().map(() => -1))[p] = who;
  const hitter = o.src !== undefined ? o.src : actor().src;
  const hu = hitter !== undefined && hitter !== null && S.g.c[hitter] && (isUnit(hitter) || S.g.c[hitter].z === 'up') ? (isUnit(hitter) ? hitter : S.g.c[hitter].on) : undefined;
  if (hu !== undefined) (ph().baseHit ||= []).push({ u: hu, p });
  say(`${S.seats[p].name}'s base takes ${n} damage (${baseLeft(p)} left)`);
  if (o.by !== undefined) emit('baseDamaged', { p, by: o.by, n, src: o.src, combat: !!o.combat });
  if (!o.combat) dealtNonCombat('by' in o ? o.by : actor().p, n);
  checkOver();
  emit('baseDamage', { p, n, by: o.by, src: o.src, hu, combat: !!o.combat });   // any damage to a base (The Daughter); hu: the unit that dealt it (The Ghost)
  return n;
}
/** Heal n damage from p's base; o.by: the player healing it (default: the resolving ability's controller, else p). */
export function healBase(p, n, o = {}) {
  if (S.g.fx.some(f => f.k === 'noHeal') || sources().some(x => abilOf(x).noBaseHeal)) return 0;   // Wolffe; Confederate Tri-Fighter
  if (isOut(p)) return 0;   // an eliminated player's base can't be healed (CR 11.3.2)
  const b = S.g.c[S.g.p[p].base];
  const h = Math.min(n, b.d); b.d -= h;
  if (h) { say(`${S.seats[p].name}'s base heals ${h}`); if (S.g.ph) (S.g.ph.baseHealed ||= []).push(p); }   // "if a base was healed this phase" (Dooku's Solar Sailer)
  // "When you heal damage from your base" (Darth Sidious, Icons 2027)
  if (h) emit('baseHealed', { p, n: h, by: 'by' in o ? o.by : (actor().p ?? p) });
  return h;
}
/**
 * Deal n damage to a unit; prevention effects (fx 'noCombatDmg' for combat damage, 'reduceDmg' by f.n, an attack's noDmg:
 * I Have You Now; constant abilities `lessDamage(src, u, n, o)` → the damage left: Malakili; a one-time { k: 'prevent',
 * u, n }: "the next time it would be dealt damage, prevent N of it", Shien Flurry) and then a Shield token prevent it (not
 * unpreventable damage, o.unprev: indirect damage, Jump to Lightspeed). o.defer: do not sweep for defeats yet. o.combat:
 * combat damage. o.src: the unit dealing it (default: the unit whose ability is resolving); o.by: the player dealing it
 * (default: the resolving ability's controller), for "when you deal non-combat damage". Returns damage dealt; a
 * 'unitDamaged' event follows.
 */
export function damage(u, n, o = {}) {
  if (n <= 0 || !isUnit(u)) return 0;
  const c = S.g.c[u];
  if (!o.combat && protectedFrom(u)) { say(`${nameOf(u)} cannot be damaged by enemy card abilities`); return 0; }
  // Maul: damage that would be dealt to the attacker during this attack is dealt to the chosen unit instead
  const atk = S.g.atk;
  if (o.combat && atk && atk.redirect !== undefined && atk.u === u && atk.redirect !== u && isUnit(atk.redirect) && !o.redirected) { say(`${nameOf(atk.redirect)} takes the damage for ${nameOf(u)}`); return damage(atk.redirect, n, { ...o, redirected: true }); }
  if (o.combat && S.g.fx.some(f => f.k === 'noCombatDmg' && f.u === u)) { say(`${nameOf(u)} takes no combat damage`); return 0; }
  if (o.combat && o.src !== undefined && S.g.fx.some(f => f.k === 'noDealCombat' && f.u === o.src)) return 0;   // Betrayed Trust
  if (S.g.atk && S.g.atk.o.noDmg && S.g.atk.u === u) { say(`The damage to ${nameOf(u)} is prevented`); return 0; }
  // "Damage dealt by friendly Underworld cards is unpreventable" (Gorian Shard's Corsair, ASH): a source's unprevBy(src, dealer)
  const dealer = o.src !== undefined ? o.src : actor().src;
  if (!o.unprev && dealer !== undefined && dealer !== null && S.g.c[dealer] && sources().some(s => !(isUnit(s) && abilLost(s)) && abilOf(s).unprevBy && abilOf(s).unprevBy(s, dealer))) o = { ...o, unprev: true };
  // "If attached unit would take damage, it takes twice as much damage instead" (Deadly Vulnerability, ASH): moreDamage(src, u, n) → the damage
  for (const s of sources()) { const fn = abilOf(s).moreDamage; if (fn) { const m = fn(s, u, n); if (m > n) { say(`${nameOf(s)}: ${nameOf(u)} takes ${m} damage instead of ${n}`); n = m; } } }
  if (!o.combat) n = abilityDmgPlus(n, nameOf(u));
  if (!o.unprev) for (const f of S.g.fx) if (f.k === 'reduceDmg' && f.u === u) n -= f.n;
  // upgrades that prevent part of the damage (Boba Fett's Armor: abilOf(up).prevent(up, u, n) → how much)
  if (!o.unprev) for (const up of c.ups) { const pv = (REG.abil[S.g.c[up].id] || EMPTY).prevent; if (pv && n > 0) { const k = Math.min(n, pv(up, u, n) || 0); if (k) { n -= k; say(`${nameOf(up)} prevents ${k} damage`); } } }
  // constant abilities that prevent damage (Malakili): lessDamage(src, u, n, { src: the unit dealing it }) → what is left
  const dsrc = o.src !== undefined ? o.src : actor().src;
  if (!o.unprev) for (const s of sources()) { const fn = abilOf(s).lessDamage; if (fn && n > 0) { const m = fn(s, u, n, { ...o, src: dsrc }); if (m < n) { say(`${nameOf(s)} prevents ${n - Math.max(0, m)} damage to ${nameOf(u)}`); n = Math.max(0, m); } else if (m > n) { say(`${nameOf(s)}: ${nameOf(u)} is dealt ${m - n} more damage`); n = m; } } }
  if (n <= 0) { say(`The damage to ${nameOf(u)} is prevented`); return 0; }
  // a Shield token prevents it (not unpreventable damage); one that is defeated later (Jetpack: c.jsh of them) is used first (Forceteki highPriorityRemoval)
  if (!o.unprev && c.sh > 0) { if (c.jsh) c.jsh--; c.sh--; say(`${nameOf(u)}'s Shield prevents ${n} damage`); return 0; }
  const pf = !o.unprev && S.g.fx.find(f => f.k === 'prevent' && f.u === u);
  if (pf) { S.g.fx = S.g.fx.filter(f => f !== pf); const k = Math.min(n, pf.n); n -= k; say(`${k} damage to ${nameOf(u)} is prevented`); if (n <= 0) return 0; }
  c.d += n;
  if (S.g.ph) (S.g.ph.damaged ||= []).push(u);   // "a unit that was damaged this phase" (Galvanized Leap, ASH)
  say(`${nameOf(u)} takes ${n} damage`);
  if (!o.combat) dealtNonCombat('by' in o ? o.by : actor().p, n);
  const src = o.src !== undefined ? o.src : actor().src;
  emit('unitDamaged', { u, n, ctrl: c.ctrl, src, by: src !== undefined && src !== null && S.g.c[src] ? S.g.c[src].ctrl : undefined, srcUnit: src !== undefined && src !== null && isUnit(src), combat: !!o.combat });
  if (!o.defer) sweep();
  return n;
}
export function heal(u, n) {
  if (!isUnit(u)) return 0;
  const c = S.g.c[u]; const h = Math.min(n, c.d); c.d -= h;
  if (h) { say(`${nameOf(u)} heals ${h}`); if (S.g.ph) (S.g.ph.healed = S.g.ph.healed || []).push(u); emit('unitHealed', { u, n: h }); }   // Silver Angel
  return h;
}
/** Create n token units (TWI_T01 Battle Droid, TWI_T02 Clone Trooper, …) for p; exhausted unless o.ready or a "tokens enter ready" ability. */
export function createToken(p, id, n = 1, o = {}) {
  const out = [];
  // "If you would create a number of tokens, you may defeat this unit. If you do, create twice that number of tokens
  // instead" (Moff Jerjerrod, Ashes of the Empire): a friendly source with tokenDouble, asked of p
  for (const s of sources()) if (n > 0 && isUnit(s) && S.g.c[s].ctrl === p && !abilLost(s) && abilOf(s).tokenDouble
    && yn(p, `${nameOf(s)}: defeat it to create ${2 * n} ${CARDS[id].n} tokens instead of ${n}?`) && defeat(s)) n *= 2;
  for (let k = 0; k < n; k++) {
    const u = newCard(id, p);
    moveTo(u, CARDS[id].ar ? CARDS[id].ar[0] : 'ground', p);
    S.g.c[u].ent = S.g.round;
    const ready = o.ready || sources().some(s => S.g.c[s].ctrl === p && (abilOf(s).tokensReady || (abilOf(s).unitsReady && abilOf(s).unitsReady(s, p))));
    S.g.c[u].x = ready ? 0 : 1;
    out.push(u);
  }
  if (n > 0) { tokenMade(p, n); say(`${S.seats[p].name} creates ${n === 1 ? `a ${CARDS[id].n} token` : `${n} ${CARDS[id].n} tokens`}`); }
  for (const u of out) if (hasKw(u, 'shielded')) giveShield(u);   // "Shielded (When you create this token, give a Shield token to it.)" (Mandalorian)
  for (const u of out) emit('created', { u, p });   // "when a unit enters play" for tokens (Clone Commander Cody, Icons 2027)
  return out;
}
export const BATTLE_DROID = 'TWI_T01', CLONE_TROOPER = 'TWI_T02', TIE_FIGHTER = 'JTL_T01', X_WING = 'JTL_T02', SPY = 'SEC_T01';
/** "Create a Spy token" (Secrets of Power): a 0/2 Official ground token unit with Raid 2. */
export const spies = (p, n = 1, o) => createToken(p, SPY, n, o);
export const tieFighters = (p, n = 1, o) => createToken(p, TIE_FIGHTER, n, o);
export const xWings = (p, n = 1, o) => createToken(p, X_WING, n, o);
/** "When you deal non-combat damage" (Jump to Lightspeed): ph.ncDmg counts it per player, and an event follows. */
function dealtNonCombat(by, n) {
  if (by === undefined || by === null || n <= 0 || !S.g.ph) return;
  const h = S.g.ph; h.ncDmg = h.ncDmg || zeros(); h.ncDmg[by] += n;
  emit('nonCombatDamage', { by, n });
}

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
  const h = S.g.ph; h.indirect = h.indirect || zeros(); h.indirect[by] += n;
  const src = o.src !== undefined ? o.src : actor().src;
  const byAssigns = q !== by && (sources().some(s => ctrlOf(s) === by && !(isUnit(s) && abilLost(s)) && abilOf(s).assignIndirect)
    || (src !== undefined && src !== null && isUnit(src) && S.g.c[src].ups.some(up => abilOf(up).assignIndirectBy)));
  const chooser = byAssigns ? by : q;
  say(`${S.seats[by].name} deals ${n} indirect damage to ${S.seats[q].name}`);
  const put = new Map(); let toBase = 0, left = n;
  while (left > 0) {
    const us = units(q);
    let v;
    if (!us.length) v = 'base';
    else {
      const opts = [...us.map(u => ({ v: `c${u}`, u, label: `${nameOf(u)} (${remaining(u) - (put.get(u) || 0)} HP left)` })), { v: `b${q}`, label: q === chooser ? 'Your base' : `${S.seats[q].name}'s base`, base: q }];
      const a = question(chooser, { k: 'pick', prompt: `Assign ${left} indirect damage${byAssigns ? ` dealt to ${S.seats[q].name}` : ''}: where does the next go?`, opts, hint: chooser === q ? 'sac' : 'foe' });
      v = a[0] === 'b' ? 'base' : Number(a.slice(1));
    }
    const k = !us.length || left === 1 ? left : num(chooser, `How much of the ${left} goes there?`, 1, left);
    if (v === 'base') toBase += k; else put.set(v, (put.get(v) || 0) + k);
    left -= k;
  }
  for (const [u, k] of put) if (isUnit(u)) { damage(u, k, { defer: true, unprev: true, by, src }); res.units.push(u); }
  for (const u of res.units) emit('indirectToUnit', { u, by, q });
  if (toBase) res.base = damageBase(q, toBase, { by });
  sweep();
  return res;
}
export const battleDroids = (p, n = 1, o) => createToken(p, BATTLE_DROID, n, o);
export const cloneTroopers = (p, n = 1, o) => createToken(p, CLONE_TROOPER, n, o);
/** "Create a Mandalorian token" (Ashes of the Empire): a 2/2 Mandalorian ground token unit with Shielded. */
export const MANDALORIAN = 'ASH_T01';
export const mandalorians = (p, n = 1, o) => createToken(p, MANDALORIAN, n, o);
/** "Create a Beast token" (Homeworlds): a 3/3 ground Creature token unit. */
export const BEAST = 'HMW_T03';
export const beasts = (p, n = 1, o) => createToken(p, BEAST, n, o);
/**
 * Support (Ashes of the Empire): the entry whose attack abilities a Support attack borrows (g.atk.o.sup is the Support
 * unit): a deployed leader's unit side, else the card's entry. See rules.js support().
 */
export function supportAbil(sup) { const c = S.g.c[sup]; if (!c) return EMPTY; const a = REG.abil[c.id] || EMPTY; return CARDS[c.id].t === 'leader' ? (a.unit || EMPTY) : a; }

// ---------------------------------------------------------------------------------------------
// Who is acting: the card whose ability resolves now and its controller (Jango Fett, Shadowed Intentions)
// ---------------------------------------------------------------------------------------------
const ACT = [];
export const actor = () => ACT[ACT.length - 1] || {};
/**
 * Triggers that wait for the ability resolving now (CR 7.6.8: a trigger during a non-attack action resolves once that
 * action has fully resolved): "when you use the Force". Run when the outermost ability ends, after a sweep (CR 1.16.5).
 */
let LATER = [];
const afterAbility = fn => { if (ACT.length) LATER.push(fn); else fn(); };
/** Run fn as card src's ability controlled by p. */
export function as(src, p, fn) {
  ACT.push({ src, p });
  let r;
  try { r = fn(); } catch (e) { if (ACT.length === 1) LATER = []; throw e; } finally { ACT.pop(); }
  if (!ACT.length && LATER.length) { sweep(); const l = LATER; LATER = []; l.forEach(f => f()); }
  return r;
}
/** Run fn as an ability controlled by p (no source card). */
export const asActor = (p, fn) => as(undefined, p, fn);
/**
 * "Can't be defeated or returned to hand by enemy card abilities" (Shadowed Intentions on u; Chewbacca, Faithful First Mate
 * himself or as a Pilot: abilOf(…).immune): is the resolving ability an enemy's?
 */
export const immuneNow = u => { const a = actor(); return a.p !== undefined && a.p !== S.g.c[u].ctrl && ((!abilLost(u) && !!abilOf(u).immune) || [...S.g.c[u].ups].some(x => abilOf(x).immune)); };
// 'tokenGiven' { u, k: 'ex' | 'sh' | 'adv' | 'wk', n }: a token upgrade attached to u ("When 1 or more upgrades attach to this unit": Sabine Wren, ASH)
export function giveExp(u, n = 1) { if (isUnit(u)) { S.g.c[u].ex += n; tokenMade(actor().p ?? S.g.c[u].ctrl, n, true); say(`${nameOf(u)} gets ${n === 1 ? 'an Experience token' : n + ' Experience tokens'}`); emit('tokenGiven', { u, k: 'ex', n }); } }
export function giveShield(u, n = 1) { if (isUnit(u)) { S.g.c[u].sh += n; tokenMade(actor().p ?? S.g.c[u].ctrl, n, true); say(`${nameOf(u)} gets a Shield token`); emit('tokenGiven', { u, k: 'sh', n }); } }
export const exhaust = u => {
  if (!S.g.c[u]) return;
  if (isUnit(u) && byEnemy(u) && kwOf(u).noEnemyExhaust) { say(`${nameOf(u)} can't be exhausted by enemy card abilities`); return; }
  S.g.c[u].x = 1;
};
/** A card that can't ready: a lasting effect (k 'noReady'), an attached upgrade (Frozen in Carbonite: abilOf(up).noReady) or kw.noReady (Leia Organa in space). */
export const cantReady = u => S.g.fx.some(f => f.k === 'noReady' && f.u === u) || (S.g.c[u].ups || []).some(up => (REG.abil[S.g.c[up].id] || EMPTY).noReady) || (isUnit(u) && !!kwOf(u).noReady);
export function ready(u) { if (S.g.c[u] && S.g.c[u].x && !cantReady(u)) { S.g.c[u].x = 0; if (isUnit(u)) emit('readied', { u }); } }
/** Has the unit any upgrade (an upgrade card or a token)? */
export const isUpgraded = u => isUnit(u) && (S.g.c[u].ups.length > 0 || S.g.c[u].ex > 0 || S.g.c[u].sh > 0 || S.g.c[u].adv > 0 || S.g.c[u].wk > 0);
/** Every upgrade-like thing on a unit: { k: 'up' | 'ex' | 'sh' | 'adv' | 'wk', u: host, up?: uid }. */
export function upgradesOn(u) {
  const c = S.g.c[u]; const out = [];
  for (const up of c.ups) out.push({ k: 'up', u, up, v: `up${up}`, label: nameOf(up) });
  for (let i = 0; i < c.ex; i++) out.push({ k: 'ex', u, v: `ex${u}`, label: 'Experience token' });
  for (let i = 0; i < c.sh; i++) out.push({ k: 'sh', u, v: `sh${u}`, label: 'Shield token' });
  for (let i = 0; i < (c.adv || 0); i++) out.push({ k: 'adv', u, v: `adv${u}`, label: 'Advantage token' });
  for (let i = 0; i < (c.wk || 0); i++) out.push({ k: 'wk', u, v: `wk${u}`, label: 'Weakness token' });
  return out;
}

// ---------------------------------------------------------------------------------------------
// Advantage tokens (Ashes of the Empire, ASH_T02): a token upgrade kept as a count on the unit (c.adv), +1/+0 each.
// "When attached unit's attack or defense ends: Defeat this upgrade" (advAttackEnds, called by rules.js doAttack), unless
// a source in play with advStay in its entry is controlled by the unit's controller (Eviscerator: "Advantage tokens on
// friendly units lose all abilities"). Token upgrades defeated (Experience, Shield, Advantage, by defeatUpgrade or here)
// emit 'tokenUpgradeDefeated' { u: host, k: 'ex' | 'sh' | 'adv', n, ctrl: the host's controller } ("when a friendly
// upgrade is defeated"; upgrade cards keep emitting 'upgradeDefeated').
// ---------------------------------------------------------------------------------------------
/** "Give N Advantage tokens to a unit". */
export function giveAdv(u, n = 1) {
  if (!isUnit(u) || n <= 0) return;
  const c = S.g.c[u]; c.adv = (c.adv || 0) + n;
  tokenMade(actor().p ?? c.ctrl, n, true);
  say(`${nameOf(u)} gets ${n === 1 ? 'an Advantage token' : n + ' Advantage tokens'}`);
  emit('tokenGiven', { u, k: 'adv', n });
}
/**
 * Weakness tokens (Homeworlds, HMW_T02): a token upgrade kept as a count on the unit (c.wk), -1/-1 each (calc). A unit
 * left with no HP is defeated by the state check (sweep).
 */
export function giveWeak(u, n = 1) {
  if (!isUnit(u) || n <= 0) return;
  const c = S.g.c[u]; c.wk = (c.wk || 0) + n;
  tokenMade(actor().p ?? c.ctrl, n, true);
  say(`${nameOf(u)} gets ${n === 1 ? 'a Weakness token' : n + ' Weakness tokens'}`);
  emit('tokenGiven', { u, k: 'wk', n });
  sweep();
}
/** Has u a token upgrade on it (Experience, Shield, Advantage or Weakness)? */
export const hasTokenUp = u => isUnit(u) && (S.g.c[u].ex > 0 || S.g.c[u].sh > 0 || (S.g.c[u].adv || 0) > 0 || (S.g.c[u].wk || 0) > 0);
/** How many token upgrades p gave to units this phase ("If you gave a token upgrade to a unit this phase": Jar Jar Binks). */
export const tokensGivenThisPhase = p => ((S.g.ph && S.g.ph.given) || [])[p] || 0;
/** Do the Advantage tokens on u keep their abilities lost (a friendly advStay source: Eviscerator)? */
export const advStays = u => sources().some(s => S.g.c[s].ctrl === S.g.c[u].ctrl && !(isUnit(s) && abilLost(s)) && abilOf(s).advStay);
/** An attack ended: the Advantage tokens on these units (n: how many were there when it ended) are defeated. */
export function advAttackEnds(list) {
  for (const [u, n0] of list) {
    if (!isUnit(u)) continue;
    const c = S.g.c[u], n = Math.min(n0, c.adv || 0);
    if (n <= 0 || advStays(u)) continue;
    c.adv -= n; upDefNote(c.ctrl);
    say(`${nameOf(u)}'s ${n === 1 ? 'Advantage token is' : n + ' Advantage tokens are'} defeated`);
    emit('tokenUpgradeDefeated', { u, k: 'adv', n, ctrl: c.ctrl });
  }
}
/**
 * "While this unit has exactly 1 friendly upgrade on it, that upgrade can't be defeated or returned to hand by enemy card
 * abilities" (Willrow Hood: abilOf(host).guardsUpgrade).
 */
export function upShielded(up) {
  const c = S.g.c[up], h = c && c.on;
  if (h === undefined || !isUnit(h) || abilLost(h) || !abilOf(h).guardsUpgrade) return false;
  const friendly = S.g.c[h].ups.filter(x => S.g.c[x].ctrl === S.g.c[h].ctrl);
  return friendly.length === 1 && friendly[0] === up;
}
/** Take an upgrade card off its host into a zone of its owner (disc or hand); "when unattached" abilities fire. Returns false if it could not be (Willrow Hood). */
export function detach(up, zone) {
  const host = S.g.c[up].on;
  if (zone === 'hand' && upShielded(up) && actor().p !== undefined && actor().p !== S.g.c[up].ctrl) { say(`${nameOf(up)} can't be returned to hand by enemy card abilities`); return false; }
  const a = abilOf(up);
  if (host !== undefined && S.g.c[host]) S.g.c[host].ups = S.g.c[host].ups.filter(x => x !== up);
  S.g.c[up].on = undefined;
  if (CARDS[S.g.c[up].id].t === 'leader') leaderHome(up);   // a leader upgrade (Jump to Lightspeed) goes back to its base zone
  else moveTo(up, zone);
  if (a && a.onDetach && host !== undefined && isUnit(host)) as(up, S.g.c[up].own, () => a.onDetach({ me: up, p: S.g.c[up].own, ev: { host } }));
  return true;
}
/** A leader leaving play (as a unit or as a Pilot upgrade): back to its owner's base zone, exhausted, its leader side up. */
export function leaderHome(u) {
  const c = S.g.c[u];
  removeFromZone(u);
  c.dep = 0; c.z = 'lead'; c.x = 1; c.d = 0; c.sh = 0; c.ex = 0; c.adv = 0; c.wk = 0; c.ctrl = c.own; c.on = undefined; c.ups = [];
  S.g.p[c.own][S.g.p[c.own].ldr2 === u ? 'lead2' : 'lead'] = u;   // a Twin Suns player's second leader has a slot of its own
}

// ---------------------------------------------------------------------------------------------
// Player elimination (CR 11.3; Twin Suns CR 12.6.2)
// ---------------------------------------------------------------------------------------------
/**
 * p's base has no HP left in a game of three or more: p is out. Every card p owns leaves play (not defeated: nothing
 * triggers), other players' cards in p's play area go to their owners' discard piles, cards p's units guarded return to
 * their owners' control, and the initiative goes back to the middle. In Twin Suns the player who dealt the last damage
 * to p's base heals 5 from their own (not when p eliminated themself).
 */
export function eliminate(p) {
  if (isOut(p)) return;
  (S.g.out ||= zeros())[p] = 1;
  say(`${S.seats[p].name}'s base is destroyed: ${S.seats[p].name} is eliminated`);
  const z = S.g.p[p];
  // units in p's play area (theirs and ones they took control of) and everything attached to them
  for (const u of [...z.ground, ...z.space]) {
    const c = S.g.c[u];
    for (const up of c.ups) { const k = S.g.c[up]; k.on = undefined; if (CARDS[k.id].t === 'leader') { k.z = 'out'; } else if (k.own === p || CARDS[k.id].t === 'token') k.z = 'out'; else { k.ctrl = k.own; k.z = 'disc'; S.g.p[k.own].disc.push(up); } }
    c.ups = [];
    for (const r of (c.cap || []).slice()) rescue(r);
    c.cap = [];
    if (c.own === p || isToken(u)) c.z = 'out'; else { c.ctrl = c.own; c.z = 'disc'; S.g.p[c.own].disc.push(u); }
  }
  z.ground = []; z.space = [];
  // p's units in other players' play areas, and upgrades p owns on other players' units
  for (const q of players()) for (const u of units(q)) {
    const c = S.g.c[u];
    for (const up of c.ups.slice()) if (S.g.c[up].own === p) { c.ups = c.ups.filter(x => x !== up); S.g.c[up].on = undefined; S.g.c[up].z = 'out'; }
    if (c.own === p) { for (const up of c.ups) { const k = S.g.c[up]; k.on = undefined; if (k.own !== p && CARDS[k.id].t !== 'token' && CARDS[k.id].t !== 'leader') { k.ctrl = k.own; k.z = 'disc'; S.g.p[k.own].disc.push(up); } else k.z = 'out'; } c.ups = []; removeFromZone(u); c.z = 'out'; c.ctrl = p; }
  }
  // resources p controls that others own go to their owners' discard piles; p's own leave play
  for (const r of z.res) { const c = S.g.c[r]; if (c.own !== p) { c.ctrl = c.own; c.z = 'disc'; S.g.p[c.own].disc.push(r); } else c.z = 'out'; }
  for (const q of players()) for (const r of S.g.p[q].res.slice()) if (S.g.c[r].own === p) { removeFromZone(r); S.g.c[r].z = 'out'; }
  z.res = [];
  for (const l of [z.lead, z.lead2]) if (l !== undefined) S.g.c[l].z = 'out';
  z.lead = undefined; z.lead2 = undefined;
  if (S.g.init === p) { S.g.init = -1; S.g.initWas = p; S.g.claimed = 0; say('The initiative counter goes back to the middle'); }
  S.g.fx = S.g.fx.filter(f => !(f.u !== undefined && S.g.c[f.u] && S.g.c[f.u].z === 'out' && S.g.c[f.u].own === p));
  S.g.endAfterPhase = 1;
  const by = (S.g.lastHit || [])[p];
  if (S.g.ts && by !== undefined && by >= 0 && by !== p && !isOut(by)) {
    const b = S.g.c[S.g.p[by].base], h = Math.min(5, b.d);
    b.d -= h;
    say(`${S.seats[by].name} eliminated ${S.seats[p].name} and heals ${h} damage from their base`);
  }
}
/**
 * An upgrade card would be defeated: "this upgrade can't be defeated by enemy card abilities" (Luke Skywalker's leader
 * upgrade: abilOf(up).upImmune; abilOf(up).immune protects the attached unit instead), its own replacement ("if this upgrade would be defeated, you may instead…": abilOf(up).wouldDefeat
 * returns true when it did that), else to the discard pile (a leader: home). Returns true if it was defeated.
 */
/**
 * "If a friendly upgrade was defeated this phase" (Baylan Skoll, Fallen Jedi, Ashes of the Empire): ph.upDef lists the
 * controller of each upgrade defeated this phase (upgrade cards, with their unit too, and token upgrades: Forceteki
 * CardsDefeatedThisPhaseWatcher). upDefThisPhase(p) asks it.
 */
const upDefNote = p => { if (S.g.ph && p !== undefined) (S.g.ph.upDef ||= []).push(p); };
export const upDefThisPhase = p => !!(S.g.ph && (S.g.ph.upDef || []).includes(p));
export function upgradeDefeated(up) {
  const a = abilOf(up), act = actor();
  if ((a.upImmune || upShielded(up)) && act.p !== undefined && act.p !== S.g.c[up].ctrl) { say(`${nameOf(up)} can't be defeated by enemy card abilities`); return false; }
  if (a.wouldDefeat && a.wouldDefeat({ me: up, p: S.g.c[up].ctrl, ev: {} })) return false;
  // "If an upgrade on your base would be defeated, you may defeat this unit instead" (Vice Admiral Rampart, Homeworlds): saveBaseUp
  const on = S.g.c[up].on, bp = on !== undefined ? players().find(q => S.g.p[q].base === on) : undefined;
  if (bp !== undefined) for (const s of units(bp)) if (!abilLost(s) && abilOf(s).saveBaseUp && yn(bp, `${nameOf(s)}: defeat it instead of ${nameOf(up)}?`, { src: s })) { defeat(s); return false; }
  upDefNote(S.g.c[up].ctrl);
  detach(up, 'disc');
  say(`${nameOf(up)} is defeated`);
  return true;
}
export function defeatUpgrade(it) {
  const c = S.g.c[it.u];
  if (it.k === 'up') { if (upgradeDefeated(it.up)) { const items = upgradeDefeatedItems([it.up]); if (items.length) emit('upgradeDefeated', { up: it.up }, items); } } else {
    if (it.k === 'ex') c.ex--; else if (it.k === 'adv') c.adv--; else if (it.k === 'wk') c.wk--; else { c.sh--; if (c.jsh > c.sh) c.jsh = c.sh; }
    upDefNote(c.ctrl);
    say(`${nameOf(it.u)}'s ${{ ex: 'Experience', adv: 'Advantage', wk: 'Weakness' }[it.k] || 'Shield'} token is defeated`);
    emit('tokenUpgradeDefeated', { u: it.u, k: it.k, n: 1, ctrl: c.ctrl });
  }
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
    defeatAll(dead, { rule: true });
  }
}
const spared = u => (S.g.phase === 'action' && !abilLost(u) && abilOf(u).noHpDefeat) || S.g.fx.some(f => f.k === 'noHpDefeat' && f.u === u)
  || (!abilLost(u) && !!abilOf(u).noHpDefeatIf && abilOf(u).noHpDefeatIf(u));   // Cassian Andor, Climb!: while you have the initiative
/** Take a unit out of play without triggers; returns what it was: { u, ctrl, own, id }. Upgrades go to the discard pile. */
export function leavePlay(u, dest) {
  const c = S.g.c[u];
  const lki = { u, ctrl: c.ctrl, own: c.own, id: c.id, leader: isLeader(u), unique: isUnique(u), lost: abilLost(u), token: isToken(u), p: power(u), cost: costOfCard(u), tr: traitsOf(u), asp: aspectsOf(u), n: nameOf(u), ups: [], upgraded: isUpgraded(u), arena: c.z, x: c.x, ex: c.ex, sh: c.sh, adv: c.adv || 0, wk: c.wk || 0 };
  // its upgrades are defeated (a Pilot may replace that: Luke Skywalker, You Still With Me?); a leader upgrade goes home
  for (const up of c.ups.slice()) {
    const a = abilOf(up);
    if (a.wouldDefeat && a.wouldDefeat({ me: up, p: S.g.c[up].ctrl, ev: { hostLeaving: u } })) continue;
    c.ups = c.ups.filter(x => x !== up); S.g.c[up].on = undefined;
    if (CARDS[S.g.c[up].id].t === 'leader') leaderHome(up); else { upDefNote(S.g.c[up].ctrl); moveTo(up, 'disc'); lki.ups.push(up); }
  }
  c.ups = [];
  const captives = (c.cap || []).slice();
  c.cap = [];
  // "When this unit leaves play, that unit's owner takes control of that unit" (Grand Moff Tarkin): { k: 'ownerBack', src, u }
  const back = S.g.fx.filter(f => f.k === 'ownerBack' && f.src === u).map(f => f.u);
  // "when this unit leaves play, that resource's owner takes control of it" (DJ: fx k 'returnRes', src: the unit, r: the resource)
  for (const f of S.g.fx.filter(f => f.k === 'returnRes' && f.src === u)) if (S.g.c[f.r].z === 'res') controlResource(f.r, S.g.c[f.r].own);
  S.g.fx = S.g.fx.filter(f => f.u !== u && f.src !== u);   // f.src: "while this unit is in play" effects (BD-1)
  if (CARDS[c.id].t === 'leader' && c.dep) leaderHome(u);
  else moveTo(u, dest || 'disc');
  for (const r of captives) rescue(r);   // the cards it guarded are rescued
  for (const t of back) if (isUnit(t) && S.g.c[t].ctrl !== S.g.c[t].own) takeControl(t, S.g.c[t].own);
  return lki;
}
/**
 * General Krell gives each other friendly unit "When Defeated: you may draw a card" (Forceteki: a gained ability), so a
 * unit defeated at the same moment as Krell keeps it (last known information). How many Krells u gains it from, now.
 */
const krellsFor = u => (abilLost(u) ? 0 : units(ctrlOf(u)).filter(k => k !== u && abilOf(k).krell && !abilLost(k)).length);
/**
 * When Defeated abilities u has gained, read while it is still in play (last known information): from its upgrades
 * (grant.defeated: Clone Cohort), lasting effects (fx 'grant' key 'defeated': Pyrrhic Assault) and other cards
 * (giveDefeated(src, u): Nala Se). Each is fn(c) with c.me = u.
 */
export function gainedDefeated(u) {
  if (abilLost(u)) return [];
  const out = [];
  for (const up of S.g.c[u].ups) { const g = abilOf(up).grant; if (g && g.defeated) out.push(g.defeated); }
  for (const f of S.g.fx) if (f.k === 'grant' && f.u === u && f.key === 'defeated' && GRANTS[f.name]) out.push(GRANTS[f.name]);
  for (const s of sources()) { const g = abilOf(s).giveDefeated; if (g && (s !== u || abilOf(s).giveDefeatedSelf)) { const fn = g(s, u); if (fn) out.push(fn); } }
  return out;
}
/** Units defeated at the same time: what they have gained is read before any of them leaves play. o.rule: by the rules (no HP left), not an ability. */
export function defeatAll(list, o = {}) {
  const k = list.map(u => (isUnit(u) ? krellsFor(u) : 0));
  const gd = list.map(u => (isUnit(u) ? gainedDefeated(u) : []));
  const bs = list.map(u => (isUnit(u) ? bountiesOf(u) : []));
  list.forEach((u, i) => { if (isUnit(u)) defeat(u, { ...o, krells: k[i], gained: gd[i], bounties: bs[i] }); });
}
/**
 * Which player defeated a unit (Bravado: "if you've defeated an enemy unit this phase"): in combat, the other side of the
 * attack; otherwise the controller of the ability resolving now.
 */
function defeatedBy(u, ctrl, o) {
  const a = S.g.atk;
  if (a && a.combat && (u === a.u || u === a.t || u === a.t2)) return u === a.u ? (a.q ?? other(ctrl)) : S.g.c[a.u].ctrl;
  return actor().p;
}
/** Defeat a unit (o.rule: by the rules, not an ability). Returns false if it could not be (Shadowed Intentions). */
export function defeat(u, o = {}) {
  if (!isUnit(u)) return false;
  if (!o.rule && (immuneNow(u) || protectedFrom(u) || (byEnemy(u) && !abilLost(u) && abilOf(u).noEnemyDefeat && abilOf(u).noEnemyDefeat(u)))) { say(`${nameOf(u)} can't be defeated by an enemy ability`); return false; }
  // "If this unit would be defeated, you may instead …" (L3-37: abilOf(u).wouldDefeat returns true when it did that)
  const rep = !abilLost(u) && abilOf(u).wouldDefeat;
  if (rep && rep({ me: u, p: ctrlOf(u), ev: {} })) return false;
  const krells = o.krells ?? krellsFor(u);
  const gained = o.gained ?? gainedDefeated(u);
  const bounties = o.bounties ?? bountiesOf(u);
  const pre = CARDS[S.g.c[u].id].t === 'leader' ? (REG.abil[S.g.c[u].id] || EMPTY).unit : REG.abil[S.g.c[u].id];
  // "if this unit wasn't defeated by combat damage" (Paz Vizsla, Ashes of the Empire): no HP left after the attack's combat damage
  const byCombat = !!o.rule && !!S.g.atk && !!S.g.atk.combat && [S.g.atk.u, S.g.atk.t, S.g.atk.t2].includes(u);
  const attacking = !!S.g.atk && S.g.atk.u === u;   // "defeated while attacking" (Luthen Rael, Oppression Breeds Rebellion)
  // "Each unit (including friendly units) loses all When Defeated abilities" (Razor Crest, Stay Off the Ice, Icons 2027)
  const noWD = sources().some(s => isUnit(s) && !abilLost(s) && abilOf(s).noWD);
  const lki = leavePlay(u);
  lki.attacking = attacking;
  say(`${lki.n} is defeated`);
  ph().defeated.push({ u, ctrl: lki.ctrl, own: lki.own, id: lki.id, token: lki.token, asp: lki.asp, tr: lki.tr, by: defeatedBy(u, lki.ctrl, o), upgraded: lki.upgraded, attacking, combat: byCombat });
  ph().left.push({ u, ctrl: lki.ctrl });
  const a = pre;
  // its own When Defeated (printed and gained) and other cards' reactions: one window. wd: the abilities as functions, for
  // "use all of its When Defeated abilities again" (Shadow Caster) and "use that ability again" (Grand Admiral Thrawn)
  const wd = [];
  if (a && a.defeated && !lki.lost && !noWD) wd.push({ label: 'When Defeated', fn: a.defeated });
  if (!noWD) gained.forEach(fn => wd.push({ label: 'When Defeated (gained)', fn }));
  for (let i = 0; i < (noWD ? 0 : krells); i++) wd.push({ label: 'draw a card (General Krell)', fn: c2 => { if (yn(c2.p, `${lki.n} (General Krell): draw a card?`)) draw(c2.p, 1); } });
  const own = wd.map((w, i) => ({ seat: lki.ctrl, src: u, key: `def:${u}:${i}`, label: `${lki.n}: ${w.label}`, run: () => useWhenDefeated(u, w.fn, lki.ctrl, lki) }));
  own.push(...upgradeDefeatedItems(lki.ups));
  own.push(...bountyItems(lki, bounties, ph().defeated[ph().defeated.length - 1].by));
  emit('unitDefeated', { u, ...lki, wd }, own);
  emit('leavesPlay', { u, ...lki });
  return true;
}
/**
 * Use a When Defeated ability (fn) of card u for player p (also from another card: Chimaera, Shadow Caster), then "when you
 * use a When Defeated ability: … use that ability again" (Grand Admiral Thrawn: abilOf(s).againWD(s, p) true runs it once more).
 */
export function useWhenDefeated(u, fn, p, lki) {
  runAbility(u, fn, { lki }, p);
  for (const s of sources()) {
    const f = abilOf(s).againWD;
    if (f && ctrlOf(s) === p && !(isUnit(s) && abilLost(s)) && as(s, p, () => f(s, p, u))) { say(`${nameOf(s)}: the When Defeated ability is used again`); runAbility(u, fn, { lki, again: true }, p); }
  }
}
/** Upgrades that went to the discard pile with their unit: their own When Defeated (upDefeated: Roger Roger). */
function upgradeDefeatedItems(ups) {
  return ups.filter(up => S.g.c[up].z === 'disc' && (REG.abil[S.g.c[up].id] || EMPTY).upDefeated)
    .map(up => ({ seat: S.g.c[up].own, src: up, key: `updef:${up}`, label: `${nameOf(up)}: When Defeated`, run: () => runAbility(up, REG.abil[S.g.c[up].id].upDefeated, {}, S.g.c[up].own) }));
}
/** Return a non-leader unit to its owner's hand (a leader unit is defeated instead). Returns false if it could not be. */
export function bounce(u) {
  if (!isUnit(u)) return false;
  if (immuneNow(u)) { say(`${nameOf(u)} can't be returned to hand by an enemy ability`); return false; }
  if (byEnemy(u) && kwOf(u).noEnemyBounce) { say(`${nameOf(u)} can't be returned to hand by enemy card abilities`); return false; }
  if (CARDS[S.g.c[u].id].t === 'leader') return defeat(u);
  const lki = leavePlay(u, 'hand');
  say(`${lki.n} returns to hand`);
  ph().left.push({ u, ctrl: lki.ctrl });
  emit('leavesPlay', { u, ...lki }, upgradeDefeatedItems(lki.ups));
  return true;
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
  if (!isUnit(u) || ctrlOf(u) === p) return false;
  // "Opponents can't take control of this unit" (Rey, Skywalker)
  if (!abilLost(u) && abilOf(u).noSteal && p !== ctrlOf(u)) { say(`${nameOf(u)} can't be taken control of`); return false; }
  if (isLeader(u)) { defeat(u); return false; }
  const c = S.g.c[u];
  const ups = c.ups.slice();
  const arena = c.z;
  const x = c.x, d = c.d, sh = c.sh, ex = c.ex, adv = c.adv || 0, wk = c.wk || 0;
  removeFromZone(u);
  c.ctrl = p; c.z = arena; S.g.p[p][arena].push(u);
  c.x = x; c.d = d; c.sh = sh; c.ex = ex; c.adv = adv; c.wk = wk; c.ups = ups;
  say(`${S.seats[p].name} takes control of ${nameOf(u)}`);
  return true;
}

// ---------------------------------------------------------------------------------------------
// Bounty (Shadows of the Galaxy): "Bounty — …": when this unit is defeated or captured, the opponent of its controller
// may collect it (CR 7.5.13; Forceteki BountyAbility: optional, and a "bounty collected" event for Bossk).
// ---------------------------------------------------------------------------------------------
/**
 * The Bounties a unit has now: [{ label, run(c) }] from its own entry (abilOf(u).bounty, with an optional if(u): Synara
 * San while exhausted), its upgrades (grant.bounty) and lasting effects (k 'grant', key 'bounty': GRANTS[name] is the
 * { label, run }). A unit that lost its abilities has none. run gets c = { me: the unit's uid, p: the collector, ev: { lki } }.
 */
export function bountiesOf(u) {
  if (!isUnit(u) || abilLost(u)) return [];
  const out = [];
  const a = abilOf(u).bounty;
  if (a && (!a.if || a.if(u))) out.push(a);
  for (const up of S.g.c[u].ups) { const g = (REG.abil[S.g.c[up].id] || EMPTY).grant; if (g && g.bounty) out.push(g.bounty); }
  for (const f of S.g.fx) if (f.k === 'grant' && f.u === u && f.key === 'bounty' && GRANTS[f.name]) out.push(GRANTS[f.name]);
  return out;
}
export const hasBounty = u => bountiesOf(u).length > 0;
/** The trigger-window items for collecting the Bounties read from a unit that just left play. */
function bountyItems(lki, list, by) {
  if (!list.length) return [];
  // an opponent of its controller collects it (CR 7.5.13F); with three or more players, the opponent who defeated or
  // captured it (7.5.13G); when its controller did it themself (or nobody did), they choose which opponent (7.5.13F)
  const opps = opponents(lki.ctrl);
  const q = opps.includes(by) ? by : opps.length > 1
    ? Number(ask1(lki.ctrl, `Bounty on ${CARDS[lki.id].n}: choose the opponent who may collect it`, opps.map(o => ({ v: `p${o}`, label: seatName(o) })), { hint: 'opp' }).slice(1))
    : other(lki.ctrl);
  return list.map((b, i) => ({ seat: q, key: `bounty:${lki.u}:${i}`, label: `Bounty on ${CARDS[lki.id].n}: ${b.label}`, run: () => collectBounty(q, lki, b) }));
}
/** Player q may collect Bounty b of the unit lki describes (o.must: no "may"). Returns whether it was collected. */
export function collectBounty(q, lki, b, o = {}) {
  if (!o.must && !yn(q, `Collect the Bounty on ${CARDS[lki.id].n}: ${b.label}?`, { yes: 'Collect it', no: 'No' })) return false;
  say(`${S.seats[q].name} collects the Bounty on ${CARDS[lki.id].n}`);
  asActor(q, () => b.run({ me: lki.u, p: q, ev: { lki } }));
  emit('bountyCollected', { p: q, u: lki.u, lki, b });
  return true;
}

// ---------------------------------------------------------------------------------------------
// Capture (Shadows of the Galaxy): a unit captures an enemy non-leader unit, which leaves play and is guarded by it
// (z 'cap', c.guard; the guard's c.cap). When the guard leaves play its captured cards are rescued: they enter play
// exhausted under their owner's control (Forceteki CaptureSystem, RescueSystem).
// ---------------------------------------------------------------------------------------------
/** captor captures t; returns whether it did. A unit may replace being captured (IG-11: abilOf(t).captureInstead). */
export function capture(captor, t) {
  if (!isUnit(t) || isLeader(t) || !(isUnit(captor) || (S.g.c[captor] && S.g.c[captor].z === 'base'))) return false;   // a base can capture too (Arrest)
  const a = abilOf(t);
  if (!abilLost(t) && a.captureInstead) { asActor(ctrlOf(t), () => a.captureInstead({ me: t, p: ctrlOf(t), ev: { by: captor } })); return false; }
  if (protectedFrom(t) || immuneNow(t)) { say(`${nameOf(t)} cannot be captured by enemy card abilities`); return false; }   // Shadowed Intentions too
  const bounties = bountiesOf(t);
  const lki = leavePlay(t, 'out');
  const c = S.g.c[t];
  c.z = 'cap'; c.guard = captor;
  (S.g.c[captor].cap ||= []).push(t);
  say(`${S.g.c[captor].z === 'base' ? `${S.seats[S.g.c[captor].own].name}'s base` : nameOf(captor)} captures ${CARDS[lki.id].n}`);
  ph().left.push({ u: t, ctrl: lki.ctrl });
  emit('captured', { u: t, ...lki, by: captor }, bountyItems(lki, bounties, S.g.c[captor].ctrl));
  emit('leavesPlay', { u: t, ...lki });
  return true;
}
/** The cards a unit guards. */
export const capturedBy = u => (S.g.c[u] && S.g.c[u].cap) || [];
/** Rescue the cards p's base guards whose owner is q (Arrest: "at the start of the regroup phase, its owner rescues it"). */
export const baseCaptives = p => capturedBy(S.g.p[p].base);
/** Every captured card guarded by p's units. */
export const capturedUnder = p => units(p).flatMap(capturedBy);
/** Rescue a captured card: it enters play exhausted under its owner's control. */
export function rescue(r) {
  const c = S.g.c[r];
  if (!c || c.z !== 'cap') return;
  const ar = (CARDS[c.id].ar || ['ground'])[0];
  moveTo(r, ar, c.own);
  // "Friendly units that are rescued enter play ready" (DJ, Need a Lift?: abilOf(s).rescuedReady)
  const rdy = sources().some(s => S.g.c[s].ctrl === c.own && !(isUnit(s) && abilLost(s)) && abilOf(s).rescuedReady);
  c.x = rdy ? 0 : 1; c.ent = S.g.round;
  say(`${nameOf(r)} is rescued`);
  emit('entered', { u: r, p: c.own });
}

// ---------------------------------------------------------------------------------------------
// Triggers
// ---------------------------------------------------------------------------------------------
/** Run one ability function for the card u as controller p; data goes to the function as c.ev. */
export function runAbility(u, fn, evData, p) {
  const q = p !== undefined ? p : ctrlOf(u);
  as(u, q, () => fn({ me: u, p: q, ev: evData || {} }));
}
let HOLD = null;
/**
 * Run fn with every trigger it causes held back (Exploit: units defeated while paying a cost); returns the held
 * trigger-window items, for the caller to put in the window of the played card (Forceteki: the same window).
 */
export function holdTriggers(fn) {
  const was = HOLD; HOLD = [];
  try { fn(); return HOLD; } finally { HOLD = was; }
}
/** A card's `when` entry { ev, if?, may?, run } as a windows.js ability. */
const TRIGGER = new WeakMap();
const trigger = w => {
  if (!TRIGGER.has(w)) TRIGGER.set(w, { on: w.ev, kind: 'forced', w, when: (st, ev, u) => !w.if || w.if({ me: u, p: ctrlOf(u), ev: ev.d }), run: (st, ev, u) => w.run({ me: u, p: ctrlOf(u), ev: ev.d }) });
  return TRIGGER.get(w);
};
/**
 * The trigger windows (../common/cards/lcg/windows.js). When several abilities trigger together the players choose the
 * order (CR 7.6.10, ../common/lib/triggers.js): the active player chooses whose resolve first if both players have some,
 * then each player picks which of theirs resolves next. Two triggers of the same ability on the same card are never
 * asked about between themselves.
 */
const WINDOWS = windows({
  book: { cname: (st, u) => nameOf(u) },
  cards: () => sources().filter(s => !(isUnit(s) && abilLost(s))),
  abilities: (st, u) => (abilOf(u).when || []).map(trigger),
  order(st, list) {
    if (list.length === 1) return list;
    const first = S.g.act ?? 0;
    return orderTriggers(list, {
      n: S.g.p.length, first, chooser: first, names: S.seats.map(x => x.name),
      pick: (seat, q) => question(seat, { k: 'pick', prompt: q.prompt, opts: q.opts.map(o => ({ v: o.v, label: o.label })), hint: 'order' }),
    }).map(x => list[x.i]);
  },
  perform(st, t, ev, run) {
    if (isOut(t.seat)) return;   // an eliminated player's triggers still waiting are ignored (CR 11.3.1)
    if (t.w) {
      const p = ctrlOf(t.u);
      if (t.w.may && !yn(p, `${nameOf(t.u)}: ${t.w.may}?`, { src: t.u })) return;
      as(t.u, p, run);
    } else as(t.src, t.seat, run);
    if (ev.sweep) sweep();
  },
});
/**
 * One trigger window (CR 7.6.9–10, as Forceteki's TriggerWindowBase): every ability that triggers on this event — the
 * unit's own (When Played, On Attack, When Attacked, Ambush: `own`, from selfItems) and other cards' `when` reactions — is
 * put together and resolved in the order chosen. own: [{ seat, key, label, run }], listed first so the bots keep the
 * printed order; with some, defeats are checked for after each.
 */
export function emit(ev, d, own = []) {
  const list = own.slice(), e = { type: ev, d, sweep: own.length > 0 };
  // each trigger keeps its own event: a held one resolves in a later event's window
  if (!(S.g.emitting > 6)) for (const t of WINDOWS.eligible(LCG, e, 'reaction', { forced: true })) {
    const w = t.ab.w;
    list.push({ ...t, w, label: w.may ? `${t.label}: ${w.may}` : t.label, run: () => t.ab.run(LCG, e, t.u) });
  }
  // delayed effects: { k: 'delayed', ev, p, name } lasting effects run DELAYED[name] once, on the next such event
  for (const f of S.g.fx) {
    const dl = f.k === 'delayed' && f.ev === ev && DELAYED[f.name];
    if (dl && (!dl.if || dl.if(f, d))) list.push({ seat: f.p, key: `fx:${f.name}`, label: dl.label || f.name, run: () => { if (!S.g.fx.includes(f)) return; S.g.fx = S.g.fx.filter(x => x !== f); asActor(f.p, () => dl.run(f, d)); } });
  }
  if (!list.length) return;
  if (HOLD) { HOLD.push(...list); return; }
  // Ambush is a triggered ability like the rest, but list it last so that the bots' default keeps it after the others
  list.sort((a, b) => (a.last ? 1 : 0) - (b.last ? 1 : 0));
  S.g.emitting = (S.g.emitting || 0) + 1;
  try { WINDOWS.settle(LCG, e, list.map(it => ({ ...it, ab: { run: it.run } }))); } finally { S.g.emitting--; }
}
const SUPPORT_KEYS = ['attack', 'combat', 'completes', 'defeats'];
const SELF_NAMES = { played: 'When Played', attack: 'On Attack', defend: 'When Attacked', combat: 'When it deals combat damage', completes: 'When it completes an attack', defeats: 'When it attacks and defeats a unit' };
/** A unit's own triggered abilities of one kind (played, attack, defend, completes, combat), with upgrade-granted ones, as trigger-window items. */
export function selfItems(u, key, d) {
  if (!isUnit(u) && key !== 'played') return [];
  const p = ctrlOf(u);
  const list = [];
  const a = abilOf(u);
  if (a[key] && !abilLost(u)) list.push(a[key]);
  // Condemn: "While attached unit is attacking, it gains: On Attack … and loses all other abilities" (grant.keep)
  if (abilLost(u)) for (const up of S.g.c[u].ups) { const g = abilOf(up).grant; if (g && g.keep && g[key]) list.push(g[key]); }
  if (!abilLost(u)) {   // a unit that lost its abilities can't gain any (Brain Invaders, Imprisoned)
    for (const up of S.g.c[u].ups) { const g = abilOf(up).grant; if (g && g[key]) list.push(g[key]); }
    for (const f of S.g.fx) if (f.k === 'grant' && f.u === u && f.key === key) list.push(GRANTS[f.name]);
    for (const s of sources()) { const g = abilOf(s).giveSelf; if (g && g[key]) { const fn = g[key](s, u); if (fn) list.push(fn); } }
    const ga = S.g.atk;   // "for this attack, it gains: …" (Trench Run, Stay on Target): GRANTS names in the attack's options
    if (ga && ga.u === u && ga.o.grant && ga.o.grant[key]) list.push(GRANTS[ga.o.grant[key]]);
    // Support: "it gains this unit's other abilities for this attack": the Support unit's On Attack, combat, completes, defeats
    if (ga && ga.u === u && ga.o.sup !== undefined && SUPPORT_KEYS.includes(key)) { const f = supportAbil(ga.o.sup)[key]; if (f) list.push(f); }
  }
  return list.map((fn, i) => ({ seat: p, src: u, key: `self:${u}:${key}:${i}`, label: `${nameOf(u)}: ${SELF_NAMES[key] || key}`, run: () => {
    if (!(isUnit(u) || key === 'played')) return;
    as(u, p, () => fn({ me: u, p, ev: d || {} }));
    if (key === 'played') playedAgain(p, () => { if (isUnit(u)) as(u, p, () => fn({ me: u, p, ev: d || {} })); });
    if (key === 'attack') attackAgain(p, u, () => { if (isUnit(u)) as(u, p, () => fn({ me: u, p, ev: d || {} })); });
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
/**
 * "When you use an On Attack ability: … use that ability again" (Enfys Nest): each source's againOA(s, p, u) is asked
 * once per On Attack ability p uses (not for the repeat itself) and returns true when it is to be used again.
 */
let AGAIN = 0;
function attackAgain(p, u, again) {
  if (AGAIN) return;
  for (const s of sources()) {
    const f = abilOf(s).againOA;
    if (!f || S.g.c[s].ctrl !== p || (isUnit(s) && abilLost(s))) continue;
    sweep();
    if (as(s, p, () => f(s, p, u))) { say(`${nameOf(s)}: ${nameOf(u)}'s On Attack ability is used again`); AGAIN++; try { again(); } finally { AGAIN--; } }
  }
}
/** A unit's own triggered abilities of one kind, resolved now in a window of their own (the controller orders several). */
export function fireSelf(u, key, d) {
  const items = selfItems(u, key, d);
  if (items.length > 1) emit(`self:${key}`, d, items); else if (items.length) as(items[0].src, items[0].seat, items[0].run);
}
/** Delayed effects ({ k: 'delayed', ev, p, name } in g.fx): name → { label, if?(f, ev), run(f, ev) } (filled by the card files). */
export const DELAYED = {};
/** Granted abilities for lasting effects: name → fn (filled by cards.js). */
export const GRANTS = {};
