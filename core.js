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
 *   g is a state of ../common/cards/lcg/state.js: code, owner, cs, P, nextUid, fx.
 *   g.code[uid], g.owner[uid]   the card's id in cards-data.js (idOf: a Clone's copy), the seat that owns it (ownerOf)
 *   g.cs[uid]  the record of a card on the table (card(st, u); a card in a hand, a deck or a discard pile has none):
 *              { ctrl, att: [uid] (its upgrades), on (host of an upgrade, -1 for none), copy (the id a Clone copies),
 *              z (its place: 'ground', 'space', 'up' an upgrade, 'res', 'lead', 'base', 'cap' captured; zoneOf(st, u) also
 *              answers for cards without a record), x (exhausted), d (damage), sh, ex, adv, wk (Shield, Experience,
 *              Advantage, Weakness tokens), dep (leader deployed as a unit), eu (epic action used), ent (round it entered),
 *              cap: [uid] (the cards this unit guards), guard (the unit guarding a captured card) }
 *              A unit card or a leader can be an upgrade too (Jump to Lightspeed: Piloting, a leader deployed as a Pilot):
 *              then z is 'up', on is its host, and its abilities are its `pilot` entry (abilOf).
 *   g.P[p]     { deck (top = end), hand, disc, res, ground, space, lead (leader uid), base (base uid), elim (out) }
 *   g.fx       lasting effects of effects.js: { k, target, u?, p?, until: 'attack' | 'phase' | 'round', … } (addFx below)
 *   g.ph       per-phase facts the cards ask about (what was defeated, played, attacked, …)
 *   g.force    [p0, p1]: 1 while the Force is with that player (their Force token, Legends of the Force)
 *   g.cr       [p0, p1]: how many Credit tokens each player has (A Lawless Time)
 * No module globals: every function takes `st` (the match) first, and so does every card ability hook. Random numbers come
 * from st.rng.
 */
import { CARDS } from './cards-data.js';
import { orderTriggers } from '../common/lib/triggers.js?v=20261208';
import { pick, rand } from '../common/cards/lcg/decide.js?v=20261227';
import { windows } from '../common/cards/lcg/windows.js?v=20261228c';
import * as FX from '../common/cards/lcg/effects.js?v=20261228c';
import { cardValues, addKw } from '../common/cards/lcg/values.js?v=20261228c';
import * as S from '../common/cards/lcg/state.js?v=20261228c';
import { see } from '../common/lib/known.js?v=20261208';
import { safeMove, runStep } from '../common/cards/lcg/safety.js?v=20261228';
export { CARDS };

/** Ability registry filled by cards.js: REG.abil[cardId] (see cards.js for the shape); REG.delayed[name](st, f) runs a delayed "at the start of the regroup phase" effect. */
export const REG = { abil: {}, delayed: {} };
export const G = st => st.g;
export const rnd = st => rand(st);
/**
 * The match in the shape the LCG library (../common/cards/lcg/) reads. What it lists is what a move's snapshot holds: the
 * game, the random numbers and the question; txn (the move under way) and log are the library's to handle. The parts of g
 * (g is itself a state.js state) are there too, not listed. faults, faultsOff (safety.js: the cards that failed) are the
 * match's own, null here while there are none.
 */
const FAULTS = ['faults', 'faultsOff'];
const views = new WeakMap();
export const lcg = st => {
  let v = views.get(st);
  if (!v) views.set(st, v = Object.defineProperties({
    get g() { return st.g; }, set g(x) { st.g = x; },
    get rng() { return st.rng; }, set rng(x) { st.rng = x; },
    get ask() { return st.g.ask; }, set ask(x) { st.g.ask = x; },
    get txn() { return st.g.pend; }, set txn(x) { st.g.pend = x; },
    get log() { return st.log; },
    get faults() { return st.faults ?? null; }, set faults(x) { if (x) st.faults = x; else delete st.faults; },
    get faultsOff() { return st.faultsOff ?? null; }, set faultsOff(x) { if (x) st.faultsOff = x; else delete st.faultsOff; },
  }, { ...Object.fromEntries(['code', 'owner', 'cs', 'P', 'nextUid', 'fx'].map(k => [k, { get: () => st.g && st.g[k], set: x => { st.g[k] = x; } }])), match: { value: st }, ply: { get: () => st.ply } }));
  return v;
};
/** Thrown when a base has no HP left: the move stops and the game is over. */
export class End { flow = true; }   // flow: not a failure (safety.js)
/**
 * A base with no HP left. Two players: the game is over at once. More (CR 11.3, 12.7): that player is eliminated and the
 * game ends when the current phase does; it ends at once when one player or none is left.
 */
export const checkOver = st => {
  if (st.g.P.length === 2) { if ([0, 1].some(p => card(st, st.g.P[p].base).d >= CARDS[idOf(st, st.g.P[p].base)].hp)) throw new End(); return; }
  const dead = players(st).filter(p => card(st, st.g.P[p].base).d >= CARDS[idOf(st, st.g.P[p].base)].hp);
  if (!dead.length) return;
  for (const p of dead) eliminate(st, p);
  if (players(st).length <= 1) throw new End();
};

// ---------------------------------------------------------------------------------------------
// Seats: two players, or three or four (CR 11, Twin Suns CR 12). Seats go clockwise in seat order.
// ---------------------------------------------------------------------------------------------
/** How many seats the game has (2 when there is no match yet: newPh in the test kit). */
export const nSeats = st => (st && st.g && st.g.P ? st.g.P.length : 2);
/** A per-player count, all 0. */
export const zeros = st => Array(nSeats(st)).fill(0);
/** Has p been eliminated (CR 11.3)? */
export const isOut = (st, p) => S.isOut(st.g, p);
/** The players still in the game, in seat order. */
export const players = st => S.inGame(st.g);
/** The seats clockwise from p (p first), eliminated players left out. */
export const clockwise = (st, p) => S.clockwise(st.g, p);
/** p's opponents still in the game, clockwise from p (CR 11.4.2: every other player). */
export const opponents = (st, p) => S.opponents(st.g, p);
/** Is the game in the Twin Suns format (CR 12)? */
export const twinSuns = st => !!st.g.ts;

const TOKENS = { d: 0, sh: 0, ex: 0, adv: 0, wk: 0 };   // damage and token upgrades
/** A card's record. One without a record reads as nothing on it, attached to nothing; what is written there is dropped. */
export const card = (st, u) => st.g.cs[u] || { x: 0, ...TOKENS, att: [], on: -1 };
/** The card's id in cards-data.js: the one it copies, for a Clone that entered play as a copy. */
export const idOf = (st, u) => { const c = st.g.cs[u]; return (c && c.copy) || st.g.code[u]; };
const ARENAS = ['ground', 'space'], PILES = ['hand', 'disc', 'deck'], LISTED = [...ARENAS, 'res', ...PILES];
/** Where a card is: 'ground', 'space', 'up', 'res', 'lead', 'base', 'cap', 'hand', 'disc', 'deck', or 'out' of the game. */
export function zoneOf(st, u) {
  const c = st.g.cs[u]; if (c) return c.z;
  const at = S.zoneOf(st.g, u); return at ? at.zone : 'out';
}
/** A card's printed data: a double-sided leader's face-up side (REG.abil[id].sides, Chancellor Palpatine). */
export const data = (st, u) => { const id = idOf(st, u), a = REG.abil[id]; return a && a.sides ? a.sides[card(st, u).flip ? 1 : 0] : CARDS[id]; };
export const nameOf = (st, u) => data(st, u).n;
export const ctrlOf = (st, u) => S.ctrlOf(st.g, u);
export const ownerOf = (st, u) => S.ownerOf(st.g, u);
/**
 * "The opponent": with two players, the other one. With more, the next opponent clockwise (Twin Suns part 1: cards that
 * say "an opponent" resolve against them until they ask which).
 */
export const other = (st, p) => (st.g.P.length === 2 ? 1 - p : (opponents(st, p)[0] ?? (p + 1) % st.g.P.length));
export const P = (st, p) => st.g.P[p];
export const say = S.say;
export const seatName = S.nm;
/** A leader card, or a unit with a leader Pilot attached ("Attached unit is a leader unit", Jump to Lightspeed). */
export const isLeader = (st, u) => data(st, u).t === 'leader' || leaderPiloted(st, u) || leaderByUpgrade(st, u);
/** "Attached unit is a leader unit" (The Darksaber, Ashes of the Empire): an attached upgrade with makesLeader. */
const leaderByUpgrade = (st, u) => card(st, u).att.some(up => (REG.abil[idOf(st, up)] || EMPTY).makesLeader);
const leaderPiloted = (st, u) => card(st, u).att.some(up => CARDS[idOf(st, up)].t === 'leader' && !((REG.abil[idOf(st, up)] || EMPTY).pilot || EMPTY).notLeader);
/** A token unit (Battle Droid, Clone Trooper, …): created by abilities, removed from the game when it leaves play. */
export const isToken = (st, u) => data(st, u).t === 'tokenUnit';
export const isUnit = (st, u) => { const c = st.g.cs[u]; return !!c && (c.z === 'ground' || c.z === 'space') && c.on < 0; };
export const inPlay = (st, u) => isUnit(st, u);
export const arenaOf = (st, u) => zoneOf(st, u);
export const units = (st, p) => [...st.g.P[p].ground, ...st.g.P[p].space];
export const allUnits = st => (st.g.P.length === 2 ? [...units(st, st.g.act ?? 0), ...units(st, other(st, st.g.act ?? 0))] : clockwise(st, st.g.act ?? 0).flatMap(x => units(st, x)));
/** p's leaders still in their base zone (not deployed): one, or two in Twin Suns (CR 12.3). */
export const leadersHome = (st, p) => [st.g.P[p].lead, st.g.P[p].lead2].filter(u => u !== undefined);
/** p's leader cards, deployed or not (the aspects they give: CR 12.3.2). */
export const leaderCards = (st, p) => [st.g.P[p].ldr, st.g.P[p].ldr2].filter(u => u !== undefined);
/** Is leader u in its base zone, leader side up (not deployed, not a Pilot)? */
export const atHome = (st, u) => !!st.g.cs[u] && card(st, u).z === 'lead';
/**
 * A card's traits now: printed ('Clone' too for a Clone's copy), traits an attached upgrade gives (Foundling:
 * abilOf(up).trait), and what lasting effects ({ k: 'mod', v: { traits?, loseTraits? } }) and constant abilities
 * (`traits(st, src, u)`, a unit in play or a leader; `traitsOut`, the others) give or take away (values.js).
 */
export const traitsOf = (st, u) => V.traits(st, u);
function printedTraits(st, u) {
  const c = card(st, u), out = [...(data(st, u).tr || [])];
  if (c.copy) out.push('Clone');
  for (const up of c.att) { const t = (REG.abil[idOf(st, up)] || EMPTY).trait; if (t) out.push(t); }
  // a card's own traits from elsewhere, in or out of play (Zam Wesell, Homeworlds: ownTraits(st, u) → [traits])
  const own = (REG.abil[idOf(st, u)] || EMPTY).ownTraits;
  return own ? out.concat(own(st, u)) : out;
}
export const hasTrait = (st, u, t) => V.hasTrait(st, u, t);
export const isUnique = (st, u) => !card(st, u).copy && !!data(st, u).u;
export const costOfCard = (st, u) => data(st, u).cost || 0;
export const aspectsOf = (st, u) => data(st, u).asp || [];
/** Coordinate (TWI): its abilities are in force while the controller has 3 or more units in play. */
export const coordinated = (st, p) => [...st.g.P[p].ground, ...st.g.P[p].space].length >= 3;
export const hasAspect = (st, u, a) => aspectsOf(st, u).includes(a);
export const isNonLeader = (st, u) => !isLeader(st, u);
export const isVehicle = (st, u) => hasTrait(st, u, 'Vehicle');
/** A unit card or leader attached as an upgrade (a Pilot played with Piloting, a leader deployed as a Pilot, Phantom II). */
export const isUnitUpgrade = (st, u) => card(st, u).on >= 0 && (CARDS[idOf(st, u)].t === 'unit' || CARDS[idOf(st, u)].t === 'leader');
/** The upgrade power and HP an attached card gives: an upgrade's printed stats, a Pilot's upgrade box (data `up`). */
export const upStats = (st, up) => { const d = CARDS[idOf(st, up)]; if (d.up) return d.up; return d.t === 'upgrade' || d.t === 'token' ? [d.p || 0, d.hp || 0] : [0, 0]; };
/** The Pilot upgrades on a unit. */
export const pilotsOn = (st, u) => card(st, u).att.filter(up => (CARDS[idOf(st, up)].tr || []).includes('Pilot'));
/** How many Pilots a Vehicle can carry: 1, plus "you may play or deploy 1 additional Pilot on this unit" (Millennium Falcon, R2-D2). */
export function pilotLimit(st, u) {
  let n = 1;
  if (!abilLost(st, u) && abilOf(st, u).extraPilot) n++;
  for (const up of card(st, u).att) if (abilOf(st, up).extraPilot) n++;
  return n;
}
/** Can the card `pilot` be attached as a Pilot to unit `host` (a Vehicle with room for one more Pilot; R2-D2 ignores the limit)? */
export function canPilot(st, pilot, host) {
  if (!isUnit(st, host) || !isVehicle(st, host) || pilot === host) return false;
  if ((REG.abil[idOf(st, pilot)] || EMPTY).pilotAnyway) return true;
  return pilotsOn(st, host).length < pilotLimit(st, host);
}
export const ph = st => st.g.ph;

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

/** Leaders lose their abilities (Brain Invaders: every leader, but not its epic actions). */
const leadersBlank = st => players(st).some(p => [...st.g.P[p].ground, ...st.g.P[p].space].some(x => { const a = REG.abil[idOf(st, x)]; return a && a.blankLeaders && !hasFx(st, x, 'noAbil'); }));
/** A card that has lost its abilities: a lasting effect, every leader (Brain Invaders), or an attached upgrade that blanks it (Imprisoned: abilOf(up).blank). */
export const abilLost = (st, u) => hasFx(st, u, 'noAbil') || (!!st.g.cs[u] && CARDS[idOf(st, u)].t === 'leader' && leadersBlank(st)) || card(st, u).att.some(up => (REG.abil[idOf(st, up)] || EMPTY).blank) || blankNamed(st, u)
  || (!!st.g.atk && st.g.atk.u === u && card(st, u).att.some(up => (REG.abil[idOf(st, up)] || EMPTY).blankAttacking));   // Condemn
/**
 * "Name a card. While this unit is in play, each non-leader card an opponent owns with that name, including those not in
 * play, loses all abilities" (Galen Erso, Secrets of Power): a unit in play with c.blankName, while it has its abilities.
 */
let bdepth = 0;
function blankNamed(st, u) {
  if (!st.g.blank || bdepth > 1 || CARDS[idOf(st, u)].t === 'leader') return false;
  bdepth++;
  try { return players(st).some(p => p !== ownerOf(st, u) && [...st.g.P[p].ground, ...st.g.P[p].space].some(x => card(st, x).blankName && card(st, x).blankName === CARDS[st.g.code[u]].n && !abilLost(st, x))); } finally { bdepth--; }
}
const EMPTY = {};
/** a's abilities with b's added (Coordinate): stat functions add up, lists join, the rest b fills in where a has none. */
function mergeAbil(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) {
    if (!(k in a)) out[k] = v;
    else if (Array.isArray(v)) out[k] = [...a[k], ...v];
    else if (k === 'stat') out[k] = (st, s, u) => { const x = a.stat(st, s, u) || {}, y = v(st, s, u) || {}; return { p: (x.p || 0) + (y.p || 0), h: (x.h || 0) + (y.h || 0), kw: addKw(addKw({}, x.kw), y.kw), loseKw: [...(x.loseKw || []), ...(y.loseKw || [])] }; };
    else if (typeof v === 'function' && typeof a[k] === 'function') out[k] = (...x) => { a[k](...x); v(...x); };
    else out[k] = v;
  }
  return out;
}
const merged = new WeakMap();
/** with its Coordinate part (entry.coord) while the controller has 3 or more units. */
function withCoord(st, a, u) {
  if (!a || !a.coord || !coordinated(st, ctrlOf(st, u))) return a || EMPTY;
  if (!merged.has(a)) merged.set(a, mergeAbil(a, a.coord));
  return merged.get(a);
}
/** The abilities in force on a card now (a leader: its leader side, its other side once flipped, or its unit side once deployed). */
export function abilOf(st, u) {
  const a = REG.abil[idOf(st, u)];
  if (!a) return EMPTY;
  if (isUnitUpgrade(st, u)) return a.pilot || EMPTY;   // a unit card or a leader attached as an upgrade: its Piloting side
  if (CARDS[idOf(st, u)].t === 'leader') {
    if (leadersBlank(st)) return EMPTY;
    return withCoord(st, card(st, u).dep ? a.unit : card(st, u).flip ? a.back : a.lead, u);
  }
  return withCoord(st, a, u);
}
/** Every card whose constant abilities apply: units, a leader's face-up side, upgrades. */
export function sources(st) {
  const out = [];
  for (const p of players(st)) {
    const z = st.g.P[p];
    for (const u of [...z.ground, ...z.space]) { if (!abilLost(st, u)) out.push(u); for (const up of card(st, u).att) out.push(up); }
    for (const l of [z.lead, z.lead2]) if (l !== undefined && !card(st, l).dep) out.push(l);
    if (z.base !== undefined) { out.push(z.base); for (const up of card(st, z.base).att) out.push(up); }   // Fortify upgrades (Homeworlds)
  }
  return out;
}
/** The upgrades on p's base (Fortify, Homeworlds): "if your base is upgraded". */
export const baseUpgrades = (st, p) => (st.g.P[p].base !== undefined ? card(st, st.g.P[p].base).att.slice() : []);
/**
 * Power, HP, keywords and traits (../common/cards/lcg/values.js). An ability's `stat(st, src, u)` is a constant effect on
 * every unit u: { p?, h?, kw?, loseKw?, printed?: { p?, h? } }; a lasting one is { k: 'mod', u, v: the same }.
 */
const constants = new WeakMap();   // an ability entry → its value effects and its trait effects
const NONE = { values: [], traits: [] };
function constantsOf(a) {
  if (a === EMPTY) return NONE;
  let r = constants.get(a);
  if (!r) {
    const { stat, traits, traitsOut } = a;
    constants.set(a, r = { values: stat ? [stat] : [], traits: traits || traitsOut ? [(st, s, u) => {
      if (isUnit(st, u) || zoneOf(st, u) === 'lead') return traits ? traits(st, s, u) : null;
      // "each Creature unit you own that isn't in play gains the Underworld trait" (Malakili): traitsOut
      return traitsOut && !['out', 'up'].includes(zoneOf(st, u)) ? traitsOut(st, s, u) : null;
    }] : [] });
  }
  return r;
}
/** What the match adds to a unit's power or HP: tokens, upgrades, Grit, and the attack under way. */
function modifiers(st, u, name, kws) {
  const c = card(st, u);
  let n = c.ex - (c.wk || 0);   // Weakness tokens (Homeworlds): -1/-1 each
  for (const up of c.att) n += upStats(st, up)[name === 'p' ? 0 : 1];
  if (name === 'h') return n;
  n += c.adv || 0;   // Advantage tokens (Ashes of the Empire): +1/+0 each
  const kw = kws(), atk = st.g.atk;
  if (kw.grit) n += c.d;
  if (!atk) return n;
  if ((atk.t === u || atk.t2 === u) && atk.o.dp) n += atk.o.dp;
  if (atk.u !== u) return n;
  n += (atk.o.p || 0) + (kw.raid || 0) * (kw.raidX2 ? 2 : 1);
  // "For this phase, each enemy unit gets -2/-0 while it's attacking a base" (Sly Moore): { k: 'atkBase', p: whose enemies, n }
  if (atk.t === 'base') for (const f of fxAll(st, 'atkBase')) if (ctrlOf(st, u) !== f.p) n += f.n;
  // "each enemy unit gets -4/-0 while attacking that unit" (I Have the High Ground)
  for (const f of fxAll(st, 'vsAttacker')) if ((f.t === atk.t || f.t === atk.t2) && st.g.cs[f.t] && ctrlOf(st, f.t) !== ctrlOf(st, u)) n += f.p || 0;
  return n;
}
const V = cardValues({ def: data }, {
  lib: st => st.g,
  depth: 3,
  min: { p: 0, h: null },
  sources,
  blanked: (st, u) => abilLost(st, u),
  gainBlanked: false,   // it lost its abilities: nothing gives it keywords either ("can't gain abilities")
  printed(st, u, name) {
    let d = CARDS[idOf(st, u)], n = (name === 'p' ? d.p : d.hp) || 0;
    for (const up of card(st, u).att) { const pr = (REG.abil[idOf(st, up)] || EMPTY).printed; if (pr) n = pr[name]; }   // Size Matters Not
    return n;
  },
  constant(d, st, s) {
    const list = constantsOf(abilOf(st, s)).values, atk = st.g.atk;
    // Support: the attacker uses the Support unit's stat for this attack, with src = the attacker (supportAbil)
    const sup = atk && atk.u === s && atk.o.sup !== undefined ? supportAbil(st, atk.o.sup).stat : null;
    return sup ? [...list, sup] : list;
  },
  traitConstant: (d, st, s) => constantsOf(abilOf(st, s)).traits,
  mod: modifiers,
  kw: (d, st, u) => printedKw(idOf(st, u), card(st, u).dep),
  // "loses all abilities except for Grit. Attached unit gains Grit." (Exiled from the Force: keepKw); this attack's own keywords
  keptKw(st, u) {
    const kw = {}, atk = st.g.atk;
    for (const up of card(st, u).att) addKw(kw, (REG.abil[idOf(st, up)] || EMPTY).keepKw);
    return atk && atk.u === u ? addKw(kw, atk.o.kw) : kw;
  },
  traits: (d, st, u) => printedTraits(st, u),
  sameTrait: t => t.toUpperCase(),
});
/** { p, h, kw } for a unit in play. */
export function calc(st, u) {
  const r = V.read(st, u, ['p', 'h']);
  // Hidden (Legends of the Force): can't be attacked the phase it was played or deployed, unless it has Sentinel
  if (r.kw.hidden && enteredThisPhase(st, u)) r.kw.untargetable = true;
  return r;
}
/** Was u played (from anywhere) or deployed (a leader) this phase? Hidden asks this (Forceteki wasPlayedDeployedOrCreatedThisPhase). */
/** The keywords a card can have (CR 7.5): what "loses its keywords" takes away. */
export const KEYWORD_NAMES = ['ambush', 'bounty', 'coordinate', 'exploit', 'fortify', 'grit', 'hidden', 'overwhelm', 'piloting', 'plot', 'raid', 'restore', 'saboteur', 'sentinel', 'shielded', 'smuggle', 'support'];
export const enteredThisPhase = (st, u) => st.g.ph.played.some(l => l.includes(u)) || (st.g.ph.deployed || []).includes(u);
export const power = (st, u) => calc(st, u).p;
export const maxHp = (st, u) => calc(st, u).h;
export const remaining = (st, u) => calc(st, u).h - card(st, u).d;
export const kwOf = (st, u) => calc(st, u).kw;
export const hasKw = (st, u, k) => !!calc(st, u).kw[k];
export const isDamaged = (st, u) => card(st, u).d > 0;
export const baseHp = (st, p) => CARDS[idOf(st, st.g.P[p].base)].hp;
export const baseLeft = (st, p) => baseHp(st, p) - card(st, st.g.P[p].base).d;
/** Total damage on p's base. */
export const baseDmg = (st, p) => card(st, st.g.P[p].base).d;
export const resources = (st, p) => st.g.P[p].res.length;
export const readyRes = (st, p) => st.g.P[p].res.filter(u => !card(st, u).x);
export const hasInitiative = (st, p) => st.g.init === p;

// ---------------------------------------------------------------------------------------------
// The Force (Legends of the Force): each player has one Force token, with them or not
// ---------------------------------------------------------------------------------------------
const F = st => st.g.force || (st.g.force = zeros(st));
/** "While the Force is with you": p has their Force token. */
export const forceWith = (st, p) => !!F(st)[p];
/** "The Force is with you (create your Force token)": nothing happens if it already is. */
export function createForce(st, p) { if (F(st)[p]) return false; F(st)[p] = 1; tokenMade(st, p); say(st, `The Force is with ${st.seats[p].name}`); return true; }
/** "Use the Force (lose your Force token)": false if p does not have it. "When you use the Force" abilities trigger. */
export function useForce(st, p) {
  if (!F(st)[p]) return false;
  F(st)[p] = 0;
  const h = st.g.ph; h.force = h.force || zeros(st); h.force[p]++;
  say(st, `${st.seats[p].name} uses the Force`);
  afterAbility(st, () => emit(st, 'forceUsed', { p }));
  return true;
}
/** How many times p used the Force this phase (Avar Kriss). */
export const forceUsedThisPhase = (st, p) => (st.g.ph.force || zeros(st))[p];
/** "You may use the Force. If you do, …": asks p only when the Force is with them; true when they used it. */
export function mayUseForce(st, p, prompt, o = {}) { return forceWith(st, p) && yn(st, p, prompt || 'Use the Force (lose your Force token)?', o) && useForce(st, p); }

// ---------------------------------------------------------------------------------------------
// Credit tokens (A Lawless Time): token cards in a player's base zone, kept as a count per player (g.cr). "While paying
// resources, you may defeat this token. If you do, pay 1 less" (rules.js pay); defeated, taken control of, or blanked
// ("Enemy Credit tokens lose all abilities": Conveyex Security Captain, abilOf(s).blankEnemyCredits) as cards say.
// ---------------------------------------------------------------------------------------------
const CR = st => st.g.cr || (st.g.cr = zeros(st));
/** How many Credit tokens p has. */
export const credits = (st, p) => CR(st)[p];
/** p's Credit tokens have lost their abilities (an enemy Conveyex Security Captain): they can't pay for anything. */
export const creditsBlank = (st, p) => sources(st).some(s => ctrlOf(st, s) !== p && isUnit(st, s) && !abilLost(st, s) && abilOf(st, s).blankEnemyCredits);
/** The Credit tokens p may defeat to pay 1 less each. */
export const usableCredits = (st, p) => (creditsBlank(st, p) ? 0 : CR(st)[p]);
/** "Create a Credit token" (n of them) for p. */
export function createCredit(st, p, n = 1) {
  if (n <= 0) return;
  CR(st)[p] += n; tokenMade(st, p, n);
  say(st, `${st.seats[p].name} creates ${n === 1 ? 'a Credit token' : `${n} Credit tokens`} (${CR(st)[p]})`);
  emit(st, 'creditCreated', { p, n });
}
/** Defeat up to n of p's Credit tokens; returns how many were. o.pay: to pay a cost (ph().crPaid counts them). */
export function defeatCredits(st, p, n = 1, o = {}) {
  const k = Math.min(n, CR(st)[p]);
  if (k <= 0) return 0;
  CR(st)[p] -= k;
  say(st, `${st.seats[p].name} defeats ${k === 1 ? 'a Credit token' : `${k} Credit tokens`}${o.pay ? ' to pay 1 less each' : ''}`);
  if (o.pay) { const h = st.g.ph; h.crPaid = h.crPaid || zeros(st); h.crPaid[p] += k; }
  return k;
}
/** p takes control of one of q's Credit tokens (Lieutenant Gorn). */
export function takeCredit(st, q, p) { if (!CR(st)[q] || p === q) return false; CR(st)[q]--; CR(st)[p]++; say(st, `${st.seats[p].name} takes control of a Credit token of ${st.seats[q].name}`); return true; }
/** "If you created a token this phase" (The Client): token units, Shield, Experience, Credit and Force tokens created by p. */
export const tokensMadeThisPhase = (st, p) => ((st.g.ph && st.g.ph.tokens) || zeros(st))[p];
// given: a token upgrade given to a unit (ph.given: tokensGivenThisPhase)
function tokenMade(st, p, n = 1, given) { if (p === undefined || p === null || !st.g.ph) return; const h = st.g.ph; h.tokens = h.tokens || zeros(st); h.tokens[p] += n; if (given) { h.given = h.given || zeros(st); h.given[p] += n; } }

// ---------------------------------------------------------------------------------------------
// Whose card ability is resolving: "can't be exhausted / returned to hand by enemy card abilities"
// ---------------------------------------------------------------------------------------------
/** Is the ability resolving now (actor(), see as() below) an enemy's of u's controller? */
const byEnemy = (st, u) => { const a = actor(st); return a.p !== undefined && a.p !== ctrlOf(st, u); };

// ---------------------------------------------------------------------------------------------
// Decisions
// ---------------------------------------------------------------------------------------------
/** Ask seat one of q.opts [{ v, label, … }] (k: how the page shows it, 'pick' or 'yn'); returns its v, or stops the move until there is an answer. */
function question(st, seat, q) {
  const t = st.g.pend;
  if (t && !t.snap) t.cur ??= 0;   // a list of answers with no move under way (the tests call an effect directly)
  return pick(lcg(st), seat, { ...q, kind: 'option', cands: q.opts.map(o => o.v) });
}
/** Make the move a: a new one, or the answer { t: 'ans', v } to g.ask. run(action) is the whole move, run again for each answer; a card that throws is left out (safety.js; opts: rules.js). Returns whether it has drawn a random number. */
export function runMove(st, a, run, opts = {}) {
  const g = st.g;
  if (g.pend && g.pend.a) {   // a question asked before December 2026's change to decide.js: g.pend { a, ans } and g.snap (JSON)
    const o = JSON.parse(g.snap);
    g.pend = { snap: { keys: { g: { ...o.g, ask: null, pend: null }, rng: o.rng, ask: null }, logLen: o.log }, ans: [g.pend.a, ...g.pend.ans] };
  }
  if (g.pend) for (const k of FAULTS) g.pend.snap.keys[k] ??= null;   // a move begun before safety.js
  const from = g.pend ? g.pend.snap.keys.rng : st.rng;   // when the move began
  safeMove(lcg(st), { seat: a.seat, v: a.t === 'ans' ? a.v : a }, (_, root) => { running(st).later = []; run(root); }, { name: id => (CARDS[id] ? CARDS[id].n : id), ...opts });
  return st.rng !== from;
}
/**
 * "Can't be captured, damaged, or defeated by enemy card abilities" (Lurking TIE Phantom: abilOf(u).enemyProof): is the
 * ability resolving now (actor(), see as()) an enemy's? Combat damage and having no HP left are not abilities.
 */
const protectedFrom = (st, u) => { const a = actor(st); return a.p !== undefined && a.p !== ctrlOf(st, u) && !abilLost(st, u) && !!abilOf(st, u).enemyProof; };
const cv = u => `c${u}`;
const label = (st, u) => nameOf(st, u);
/** Choose one of opts [{ v, label?, u? }]; returns its v (or null when there is nothing / "none" was chosen). */
export function ask1(st, p, prompt, opts, o = {}) {
  if (!opts.length) return null;
  if (opts.length === 1 && !o.may) return opts[0].v;
  const all = o.may ? [...opts, { v: 'none', label: o.mayLabel || 'None' }] : opts;
  const a = question(st, p, { k: 'pick', prompt, opts: all, hint: o.hint || 'any', src: o.src });
  return a === 'none' ? null : a;
}
/** Choose a unit (or any card uid) from cands; returns the uid, or null. */
export function pickUnit(st, p, prompt, cands, o = {}) {
  const v = ask1(st, p, prompt, cands.map(u => ({ v: cv(u), u, label: label(st, u) })), o);
  return v === null ? null : Number(v.slice(1));
}
/** Choose up to max cards one at a time (min is forced); returns the list. */
export function pickMany(st, p, prompt, cands, max, o = {}) {
  const out = [];
  let left = cands.slice();
  const min = o.min || 0;
  while (out.length < max && left.length) {
    const u = pickUnit(st, p, `${prompt} (${out.length + 1} of up to ${max})`, left, { ...o, may: out.length >= min });
    if (u === null) break;
    out.push(u); left = left.filter(x => x !== u);
  }
  return out;
}
export function yn(st, p, prompt, o = {}) { return question(st, p, { k: 'yn', prompt, opts: [{ v: 'y', label: o.yes || 'Yes' }, { v: 'n', label: o.no || 'No' }], src: o.src }) === 'y'; }
export function choose(st, p, prompt, options, o = {}) { return ask1(st, p, prompt, options.map(([v, l]) => ({ v: `s${v}`, label: l })), o); }
export function num(st, p, prompt, min, max, o = {}) {
  const opts = []; for (let k = min; k <= max; k++) opts.push({ v: `n${k}`, label: String(k) });
  if (opts.length === 1) return min;
  return Number(question(st, p, { k: 'pick', prompt, opts, hint: 'num', src: o.src }).slice(1));
}
/** A player (seat) among the two. */
export function pickPlayer(st, p, prompt, o = {}) {
  const opts = st.g.P.length === 2 ? [{ v: 'p' + p, label: 'You' }, { v: 'p' + other(st, p), label: 'Opponent' }] : [{ v: 'p' + p, label: 'You' }, ...opponents(st, p).map(q => ({ v: 'p' + q, label: st.seats[q].name }))];
  const v = ask1(st, p, prompt, opts, o); return v === null ? null : Number(v.slice(1));
}

// ---------------------------------------------------------------------------------------------
// Moving cards
// ---------------------------------------------------------------------------------------------
export const newCard = (st, id, own) => S.newCard(st.g, id, own);
/** Give card u its record at z (an arena, 'res', 'lead', 'base', 'cap'), controlled by p. */
export function setDown(st, u, p, z, rec = {}) { return S.enterPlay(st.g, u, p, { zone: LISTED.includes(z) ? z : null, rec: { z, x: 0, ...TOKENS, ...rec } }); }
/** Move a card on the table to another place there or to another controller, keeping everything on it. */
export function shift(st, u, z, p = ctrlOf(st, u)) {
  const c = st.g.cs[u];
  S.take(st.g, u); c.z = z; c.ctrl = p;
  if (LISTED.includes(z)) st.g.P[p][z].push(u);
  return c;
}
/** Take u out of the list of the unit that guards it. */
function unguard(st, u) { const g = (st.g.cs[u] || EMPTY).guard, k = g !== undefined && st.g.cs[g]; if (k) k.cap = (k.cap || []).filter(x => x !== u); }
/**
 * "Units that entered play this phase (including tokens and leaders)" (Twin Suns 2026: Anakin Skywalker, Padmé Amidala):
 * ph.entered lists { u, p } for every unit that entered an arena this phase (played, created, deployed, rescued, a Pilot
 * becoming a unit), p the player it entered under (Forceteki CardsEnteredPlayThisPhaseWatcher).
 */
// A unit that enters play neither played nor created (rescued, a Pilot ejected to an arena, Death From Above) emits
// 'entered' { u, p }: "when a unit enters play" listens to 'played', 'created' and 'entered' (Trap Field, Homeworlds)
export function enteredPlay(st, u, p) { if (st.g.ph) (st.g.ph.entered ||= []).push({ u, p }); }
const HIDDEN_ZONES = ['deck', 'hand', 'res', 'out'];
/**
 * Put a card in a zone of its owner (or of p for arenas and resources): hand, disc, deck (top), deckBottom, res, ground,
 * space, or 'out' of the game. A card moved this way is a new card there: nothing on its record stays, except when a unit
 * goes from arena to arena. rec: what the new record starts with (Clone: { copy }).
 */
export function moveTo(st, u, zone, p, rec) {
  const g = st.g, own = ownerOf(st, u), was = zoneOf(st, u), arena = ARENAS.includes(zone);
  if (CARDS[g.code[u]].t === 'tokenUnit' && !arena) zone = 'out';   // a token unit that leaves play is removed from the game
  // a face-up card going back to its owner's hand: the other seat saw it and keeps knowing it (common/lib/known.js)
  if (zone === 'hand' && !HIDDEN_ZONES.includes(was)) for (let q = 0; q < g.P.length; q++) if (q !== own) see(g, q, u, `hand:${own}`);
  if (arena && ARENAS.includes(was)) { Object.assign(shift(st, u, zone, p ?? own), { x: 0, ...TOKENS }, rec); return; }
  unguard(st, u);
  if (g.cs[u]) S.leavePlay(g, u, null, { attDest: 'disc' }); else S.take(g, u);
  if (arena) enteredPlay(st, u, p ?? own);
  if (arena || zone === 'res') setDown(st, u, p ?? own, zone, rec);
  else if (zone === 'deckBottom') S.toDeck(g, u);
  else if (zone !== 'out') g.P[own][zone].push(u);
}
export const shuffleDeck = (st, p) => { const d = st.g.P[p].deck; for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rnd(st) * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } };
export function draw(st, p, n = 1) {
  const out = [];
  for (let k = 0; k < n; k++) {
    if (!S.draw(st.g, p, 1, { discard: 'disc' })) { say(st, `${st.seats[p].name} cannot draw: 3 damage to their base`); damageBase(st, p, 3, { src: null, by: null }); continue; }
    out.push(st.g.P[p].hand.at(-1));
    if (st.g.phase === 'action' && st.g.ph) { st.g.ph.drawn = st.g.ph.drawn || zeros(st); st.g.ph.drawn[p]++; }
  }
  if (out.length) say(st, `${st.seats[p].name} draws ${out.length === 1 ? 'a card' : out.length + ' cards'}`);
  if (out.length) emit(st, 'drew', { p, n: out.length });   // "when an opponent draws 1 or more cards" (Seasoned Fleet Admiral)
  // "When a player draws 1 or more cards during the action phase" (Chairman Papanoida): one event per draw
  if (out.length && st.g.phase === 'action') emit(st, 'cardsDrawn', { p, n: out.length });
  // "When you draw this card during the action phase" (Rey, With Palpatine's Power): onDraw on the card drawn
  if (st.g.phase === 'action') {
    const items = out.filter(u => (REG.abil[idOf(st, u)] || EMPTY).onDraw).map(u => ({ seat: p, key: `draw:${u}`, label: `${nameOf(st, u)}: when drawn`, run: () => { if (zoneOf(st, u) === 'hand') asActor(st, p, () => REG.abil[idOf(st, u)].onDraw(st, { me: u, p, ev: {} })); } }));
    if (items.length) emit(st, 'drawn', { p }, items);
  }
  return out;
}
export const topCards = (st, p, n) => st.g.P[p].deck.slice(-n).reverse();
/** Discard a card from p's hand: ph().discarded remembers it, and "when a player discards a card from their hand" triggers. */
export function discardFromHand(st, p, u) { discardMany(st, p, [u]); }
/**
 * Discard these cards from p's hand at once: a 'discarded' event for each, then one 'handDiscards' event ("when you reveal
 * or discard 1 or more cards from your hand": Padmé Amidala).
 */
export function discardMany(st, p, list) {
  for (const u of list) { moveTo(st, u, 'disc'); say(st, `${st.seats[p].name} discards ${nameOf(st, u)}`); (ph(st).discarded ||= []).push({ u, p, from: 'hand' }); }
  for (const u of list) discardItems(st, u, p, 'hand');   // a card's own "when discarded" (That's a Rock) and 'discarded' reactions
  if (list.length) emit(st, 'handDiscards', { p, list });
}
/**
 * Reveal cards from p's hand (Secrets of Power: disclose, "reveal an event"): named in the log, kept known to the other seat
 * while they stay in that hand (common/lib/known.js), and a 'revealed' event (Padmé Amidala).
 */
export function reveal(st, p, list) {
  if (!list.length) return;
  say(st, `${st.seats[p].name} reveals ${list.map(u => nameOf(st, u)).join(', ')}`);
  for (const q of st.g.P.length === 2 ? [other(st, p)] : opponents(st, p)) see(st.g, q, list, `hand:${p}`);
  emit(st, 'revealed', { p, list });
}
const ASPECT_NAMES = ['Vigilance', 'Command', 'Aggression', 'Cunning', 'Heroism', 'Villainy'];
/** Can the cards `chosen` plus some of `rest` cover every icon in `need` (a list with repeats)? */
function coverable(st, need, rest) {
  if (!need.length) return true;
  const a = need[0];
  return rest.some((u, i) => { if (!aspectsOf(st, u).includes(a)) return false; const left = need.slice(); for (const x of aspectsOf(st, u)) { const j = left.indexOf(x); if (j >= 0) left.splice(j, 1); } return coverable(st, left, rest.filter((_, k) => k !== i)); });
}
const missing = (st, need, chosen) => { const left = need.slice(); for (const u of chosen) for (const x of aspectsOf(st, u)) { const j = left.indexOf(x); if (j >= 0) left.splice(j, 1); } return left; };
/**
 * Disclose (Secrets of Power, CR 8.39): reveal cards from your hand that have these aspect icons among them. need: the
 * icons, repeats counted ('Vigilance', 'Vigilance', 'Villainy'). o.may (default): "you may disclose" — the player is asked
 * whether to, even when their hand can't do it, so the question shows the opponent nothing (Forceteki masks it too).
 * o.any: one card with any one of the icons (Leia Organa); o.some: any of the icons, one card each at most (Ebon Hawk:
 * "Heroism and/or Villainy"). Returns the revealed cards, or null when nothing was disclosed.
 */
export function disclose(st, p, need, o = {}) {
  const hand = st.g.P[p].hand;
  const may = o.may !== false;
  const what = o.any ? need.join(' or ') : o.some ? need.join(' and/or ') : need.join(' ');
  const can = o.any || o.some ? hand.some(u => aspectsOf(st, u).some(a => need.includes(a))) : coverable(st, need, hand);
  if (may && !yn(st, p, o.prompt || `Disclose ${what} (reveal cards from your hand with these aspect icons among them)?`, { yes: 'Disclose', no: 'No', src: o.src })) return null;
  if (!can) { if (may) say(st, `${st.seats[p].name} cannot disclose ${what}`); return null; }
  const chosen = [];
  if (o.any) {
    const u = pickUnit(st, p, `Disclose ${what}: reveal a card from your hand`, hand.filter(x => aspectsOf(st, x).some(a => need.includes(a))), { hint: 'any' });
    chosen.push(u);
  } else if (o.some) {
    while (true) {
      const left = need.filter(a => !chosen.some(u => aspectsOf(st, u).includes(a)));
      const cands = hand.filter(x => !chosen.includes(x) && aspectsOf(st, x).some(a => left.includes(a)));
      if (!left.length || !cands.length) break;
      const u = pickUnit(st, p, `Disclose ${what}: reveal a card (${left.join(', ')} not shown yet)`, cands, { may: chosen.length > 0, hint: 'any' });
      if (u === null) break;
      chosen.push(u);
    }
  } else {
    while (missing(st, need, chosen).length) {
      const left = missing(st, need, chosen);
      const cands = hand.filter(x => !chosen.includes(x) && aspectsOf(st, x).some(a => left.includes(a)) && coverable(st, missing(st, left, [x]), hand.filter(y => y !== x && !chosen.includes(y))));
      chosen.push(pickUnit(st, p, `Disclose ${what}: reveal a card (still to show: ${left.join(', ')})`, cands, { hint: 'any' }));
    }
  }
  say(st, `${st.seats[p].name} discloses ${what}`);
  reveal(st, p, chosen);
  return chosen;
}
export { ASPECT_NAMES };
/** Discard the top n of p's deck; returns the uids. */
export function discardTop(st, p, n) {
  const out = [];
  for (let k = 0; k < n && st.g.P[p].deck.length; k++) { const u = st.g.P[p].deck.at(-1); moveTo(st, u, 'disc'); out.push(u); (ph(st).discarded ||= []).push({ u, p, from: 'deck' }); }
  // "When you discard a card from your deck" (Sebulba's Podracer), "when this event is discarded" (That's a Rock): after the whole discard
  for (const u of out) discardItems(st, u, p, 'deck');
  return out;
}
/** A card's own "when this card is discarded from your hand or deck" (abilOf: onDiscard(c), c.ev.from) and everyone's 'discarded' reactions. */
function discardItems(st, u, p, from) {
  const own = (REG.abil[idOf(st, u)] || EMPTY).onDiscard;
  const items = own && zoneOf(st, u) === 'disc' ? [{ seat: p, src: u, key: `disc:${u}`, label: `${nameOf(st, u)}: when discarded`, run: () => runAbility(st, u, own, { from }, p) }] : [];
  emit(st, 'discarded', { u, p, from }, items);
}
/** Take control of a resource (it keeps its ready / exhausted state). */
export function controlResource(st, u, p) { if (zoneOf(st, u) !== 'res' || ctrlOf(st, u) === p) return; shift(st, u, 'res', p); say(st, `${seatName(st, p)} takes control of a resource`); }
export function putOnBottom(st, u) { moveTo(st, u, 'deckBottom'); }
/** Resource card u for p (exhausted unless o.ready). "When you resource a card" (Maz Kanata, Icons 2027) reacts to the 'resourced' event. */
export function addResource(st, p, u, o = {}) { moveTo(st, u, 'res', p); card(st, u).x = o.ready ? 0 : 1; emit(st, 'resourced', { p, u }); }

// ---------------------------------------------------------------------------------------------
// Lasting effects
// ---------------------------------------------------------------------------------------------
/**
 * A lasting effect { k, u? (the card it is on), p? (the player it is for), until, … }, kept by effects.js with its target:
 * card u, else the cards player q controls or owns wherever they are, else player p, else everything.
 */
export const addFx = (st, f) => FX.addFx(st.g, { target: f.u ?? (f.q !== undefined ? { ctrl: f.q, any: true } : f.p !== undefined ? { seat: f.p } : 'all'), ...f });
export function expireFx(st, until) { for (const w of until === 'phase' ? ['phase', 'attack'] : [until]) FX.expireFx(st.g, w); }
/** The lasting effects of kind k on card u; for player p; of that kind anywhere. */
export const fxOn = (st, u, k) => FX.fxOn(st.g, u, k);
export const fxFor = (st, p, k) => FX.fxFor(st.g, p, k);
export const fxAll = (st, k) => st.g.fx.filter(f => f.k === k);
export const hasFx = (st, u, k) => st.g.fx.some(f => f.k === k && FX.fxHits(st.g, f, u));
/** Drop the effects `f => …` picks, or one effect. Returns them. */
export const dropFx = (st, which) => FX.dropFx(st.g, typeof which === 'function' ? which : f => f.id === which.id);

// ---------------------------------------------------------------------------------------------
// Damage, healing, tokens
// ---------------------------------------------------------------------------------------------
/**
 * "If a friendly ability would deal damage, you may have that ability deal that much damage plus 1 instead" (Ty Yorrick,
 * Homeworlds): a source with dmgPlus whose controller is the one whose ability deals it; asked each time.
 */
function abilityDmgPlus(st, n, what) {
  const p = actor(st).p;
  if (n <= 0 || p === undefined || p === null) return n;
  for (const s of sources(st)) if (isUnit(st, s) && !abilLost(st, s) && abilOf(st, s).dmgPlus && ctrlOf(st, s) === p && yn(st, p, `${nameOf(st, s)}: deal ${n + 1} damage to ${what} instead of ${n}?`, { src: s })) { say(st, `${nameOf(st, s)}: the ability deals ${n + 1} damage instead`); return n + 1; }
  return n;
}
export function damageBase(st, p, n, o = {}) {
  if (n <= 0 || isOut(st, p)) return 0;
  if (!o.combat) n = abilityDmgPlus(st, n, `${st.seats[p].name}'s base`);
  const b = st.g.cs[st.g.P[p].base];
  const [shut] = fxFor(st, p, 'baseShield');   // Close the Shield Gate: the next damage to it this phase
  if (shut) { dropFx(st, shut); say(st, `The damage to ${st.seats[p].name}'s base is prevented`); return 0; }
  // "If your base would be dealt more than 4 damage, prevent all but 4 of that damage" (At Attin Safety Droid, Ashes of
  // the Empire): baseCap(src, p) → the most p's base can be dealt at once
  for (const s of sources(st)) { const fn = abilOf(st, s).baseCap; const m = fn && !(isUnit(st, s) && abilLost(st, s)) ? fn(st, s, p) : null; if (m !== null && m !== undefined && n > m) { say(st, `${nameOf(st, s)} prevents ${n - m} damage to ${st.seats[p].name}'s base`); n = m; } }
  // "If attached base would be dealt 5 or more damage, prevent that damage" (Alliance Shield Generator, Homeworlds):
  // basePrevent(src, p, n) → true when it prevents all of it (it does its own "if you do")
  if (!o.unprev) for (const s of sources(st)) { const fn = abilOf(st, s).basePrevent; if (fn && n > 0 && fn(st, s, p, n)) { say(st, `${nameOf(st, s)} prevents the damage to ${st.seats[p].name}'s base`); return 0; } }
  if (n <= 0) return 0;
  b.d += n;
  ph(st).baseDmg[p] += n;
  // who damaged which base this phase (Secrets of Power: Retaliation, Tempest Assault, Cassian Andor): ph.baseBy[by][p], ph.baseHit [{ u, p }]
  const who = 'by' in o ? o.by : actor(st).p;
  if (who !== undefined && who !== null) { const h = ph(st); h.baseBy = h.baseBy || st.g.P.map(() => zeros(st)); h.baseBy[who][p] += n; }
  // who damaged p's base last (Twin Suns, CR 12.6.2: the player who eliminates p heals 5)
  if (st.g.P.length > 2 && who !== undefined && who !== null) (st.g.lastHit ||= zeros(st).map(() => -1))[p] = who;
  const hitter = o.src !== undefined ? o.src : actor(st).src;
  const hu = hitter !== undefined && hitter !== null && st.g.cs[hitter] && (isUnit(st, hitter) || zoneOf(st, hitter) === 'up') ? (isUnit(st, hitter) ? hitter : card(st, hitter).on) : undefined;
  if (hu !== undefined) (ph(st).baseHit ||= []).push({ u: hu, p });
  say(st, `${st.seats[p].name}'s base takes ${n} damage (${baseLeft(st, p)} left)`);
  if (o.by !== undefined) emit(st, 'baseDamaged', { p, by: o.by, n, src: o.src, combat: !!o.combat });
  if (!o.combat) dealtNonCombat(st, 'by' in o ? o.by : actor(st).p, n);
  checkOver(st);
  emit(st, 'baseDamage', { p, n, by: o.by, src: o.src, hu, combat: !!o.combat });   // any damage to a base (The Daughter); hu: the unit that dealt it (The Ghost)
  return n;
}
/** Heal n damage from p's base; o.by: the player healing it (default: the resolving ability's controller, else p). */
export function healBase(st, p, n, o = {}) {
  if (fxAll(st, 'noHeal').length || sources(st).some(x => abilOf(st, x).noBaseHeal)) return 0;   // Wolffe; Confederate Tri-Fighter
  if (isOut(st, p)) return 0;   // an eliminated player's base can't be healed (CR 11.3.2)
  const b = st.g.cs[st.g.P[p].base];
  const h = Math.min(n, b.d); b.d -= h;
  if (h) { say(st, `${st.seats[p].name}'s base heals ${h}`); if (st.g.ph) (st.g.ph.baseHealed ||= []).push(p); }   // "if a base was healed this phase" (Dooku's Solar Sailer)
  // "When you heal damage from your base" (Darth Sidious, Icons 2027)
  if (h) emit(st, 'baseHealed', { p, n: h, by: 'by' in o ? o.by : (actor(st).p ?? p) });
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
export function damage(st, u, n, o = {}) {
  if (n <= 0 || !isUnit(st, u)) return 0;
  const c = st.g.cs[u];
  if (!o.combat && protectedFrom(st, u)) { say(st, `${nameOf(st, u)} cannot be damaged by enemy card abilities`); return 0; }
  // Maul: damage that would be dealt to the attacker during this attack is dealt to the chosen unit instead
  const atk = st.g.atk;
  if (o.combat && atk && atk.redirect !== undefined && atk.u === u && atk.redirect !== u && isUnit(st, atk.redirect) && !o.redirected) { say(st, `${nameOf(st, atk.redirect)} takes the damage for ${nameOf(st, u)}`); return damage(st, atk.redirect, n, { ...o, redirected: true }); }
  if (o.combat && hasFx(st, u, 'noCombatDmg')) { say(st, `${nameOf(st, u)} takes no combat damage`); return 0; }
  if (o.combat && o.src !== undefined && hasFx(st, o.src, 'noDealCombat')) return 0;   // Betrayed Trust
  if (st.g.atk && st.g.atk.o.noDmg && st.g.atk.u === u) { say(st, `The damage to ${nameOf(st, u)} is prevented`); return 0; }
  // "Damage dealt by friendly Underworld cards is unpreventable" (Gorian Shard's Corsair, ASH): a source's unprevBy(src, dealer)
  const dealer = o.src !== undefined ? o.src : actor(st).src;
  if (!o.unprev && st.g.code[dealer] && sources(st).some(s => !(isUnit(st, s) && abilLost(st, s)) && abilOf(st, s).unprevBy && abilOf(st, s).unprevBy(st, s, dealer))) o = { ...o, unprev: true };
  // "If attached unit would take damage, it takes twice as much damage instead" (Deadly Vulnerability, ASH): moreDamage(src, u, n) → the damage
  for (const s of sources(st)) { const fn = abilOf(st, s).moreDamage; if (fn) { const m = fn(st, s, u, n); if (m > n) { say(st, `${nameOf(st, s)}: ${nameOf(st, u)} takes ${m} damage instead of ${n}`); n = m; } } }
  if (!o.combat) n = abilityDmgPlus(st, n, nameOf(st, u));
  if (!o.unprev) for (const f of fxOn(st, u, 'reduceDmg')) n -= f.n;
  // upgrades that prevent part of the damage (Boba Fett's Armor: abilOf(up).prevent(up, u, n) → how much)
  if (!o.unprev) for (const up of c.att) { const pv = (REG.abil[idOf(st, up)] || EMPTY).prevent; if (pv && n > 0) { const k = Math.min(n, pv(st, up, u, n) || 0); if (k) { n -= k; say(st, `${nameOf(st, up)} prevents ${k} damage`); } } }
  // constant abilities that prevent damage (Malakili): lessDamage(src, u, n, { src: the unit dealing it }) → what is left
  const dsrc = o.src !== undefined ? o.src : actor(st).src;
  if (!o.unprev) for (const s of sources(st)) { const fn = abilOf(st, s).lessDamage; if (fn && n > 0) { const m = fn(st, s, u, n, { ...o, src: dsrc }); if (m < n) { say(st, `${nameOf(st, s)} prevents ${n - Math.max(0, m)} damage to ${nameOf(st, u)}`); n = Math.max(0, m); } else if (m > n) { say(st, `${nameOf(st, s)}: ${nameOf(st, u)} is dealt ${m - n} more damage`); n = m; } } }
  if (n <= 0) { say(st, `The damage to ${nameOf(st, u)} is prevented`); return 0; }
  // a Shield token prevents it (not unpreventable damage); one that is defeated later (Jetpack: c.jsh of them) is used first (Forceteki highPriorityRemoval)
  if (!o.unprev && c.sh > 0) { if (c.jsh) c.jsh--; c.sh--; say(st, `${nameOf(st, u)}'s Shield prevents ${n} damage`); return 0; }
  const pf = !o.unprev && fxOn(st, u, 'prevent')[0];
  if (pf) { dropFx(st, pf); const k = Math.min(n, pf.n); n -= k; say(st, `${k} damage to ${nameOf(st, u)} is prevented`); if (n <= 0) return 0; }
  c.d += n;
  if (st.g.ph) (st.g.ph.damaged ||= []).push(u);   // "a unit that was damaged this phase" (Galvanized Leap, ASH)
  say(st, `${nameOf(st, u)} takes ${n} damage`);
  if (!o.combat) dealtNonCombat(st, 'by' in o ? o.by : actor(st).p, n);
  const src = o.src !== undefined ? o.src : actor(st).src;
  emit(st, 'unitDamaged', { u, n, ctrl: c.ctrl, src, by: st.g.code[src] ? ctrlOf(st, src) : undefined, srcUnit: src !== undefined && src !== null && isUnit(st, src), combat: !!o.combat });
  if (!o.defer) sweep(st);
  return n;
}
export function heal(st, u, n) {
  if (!isUnit(st, u)) return 0;
  const c = st.g.cs[u]; const h = Math.min(n, c.d); c.d -= h;
  if (h) { say(st, `${nameOf(st, u)} heals ${h}`); if (st.g.ph) (st.g.ph.healed = st.g.ph.healed || []).push(u); emit(st, 'unitHealed', { u, n: h }); }   // Silver Angel
  return h;
}
/** Create n token units (TWI_T01 Battle Droid, TWI_T02 Clone Trooper, …) for p; exhausted unless o.ready or a "tokens enter ready" ability. */
export function createToken(st, p, id, n = 1, o = {}) {
  const out = [];
  // "If you would create a number of tokens, you may defeat this unit. If you do, create twice that number of tokens
  // instead" (Moff Jerjerrod, Ashes of the Empire): a friendly source with tokenDouble, asked of p
  for (const s of sources(st)) if (n > 0 && isUnit(st, s) && ctrlOf(st, s) === p && !abilLost(st, s) && abilOf(st, s).tokenDouble
    && yn(st, p, `${nameOf(st, s)}: defeat it to create ${2 * n} ${CARDS[id].n} tokens instead of ${n}?`) && defeat(st, s)) n *= 2;
  for (let k = 0; k < n; k++) {
    const u = newCard(st, id, p);
    moveTo(st, u, CARDS[id].ar ? CARDS[id].ar[0] : 'ground', p);
    card(st, u).ent = st.g.round;
    const ready = o.ready || sources(st).some(s => ctrlOf(st, s) === p && (abilOf(st, s).tokensReady || (abilOf(st, s).unitsReady && abilOf(st, s).unitsReady(st, s, p))));
    card(st, u).x = ready ? 0 : 1;
    out.push(u);
  }
  if (n > 0) { tokenMade(st, p, n); say(st, `${st.seats[p].name} creates ${n === 1 ? `a ${CARDS[id].n} token` : `${n} ${CARDS[id].n} tokens`}`); }
  for (const u of out) if (hasKw(st, u, 'shielded')) giveShield(st, u);   // "Shielded (When you create this token, give a Shield token to it.)" (Mandalorian)
  for (const u of out) emit(st, 'created', { u, p });   // "when a unit enters play" for tokens (Clone Commander Cody, Icons 2027)
  return out;
}
export const BATTLE_DROID = 'TWI_T01', CLONE_TROOPER = 'TWI_T02', TIE_FIGHTER = 'JTL_T01', X_WING = 'JTL_T02', SPY = 'SEC_T01';
/** "Create a Spy token" (Secrets of Power): a 0/2 Official ground token unit with Raid 2. */
export const spies = (st, p, n = 1, o) => createToken(st, p, SPY, n, o);
export const tieFighters = (st, p, n = 1, o) => createToken(st, p, TIE_FIGHTER, n, o);
export const xWings = (st, p, n = 1, o) => createToken(st, p, X_WING, n, o);
/** "When you deal non-combat damage" (Jump to Lightspeed): ph.ncDmg counts it per player, and an event follows. */
function dealtNonCombat(st, by, n) {
  if (by === undefined || by === null || n <= 0 || !st.g.ph) return;
  const h = st.g.ph; h.ncDmg = h.ncDmg || zeros(st); h.ncDmg[by] += n;
  emit(st, 'nonCombatDamage', { by, n });
}

/**
 * Indirect damage (Jump to Lightspeed): player `by` deals n indirect damage to player q, who assigns it among their base
 * and units as they like (unless `by` assigns it: "You assign all indirect damage you deal to opponents", Devastator,
 * abilOf(s).assignIndirect; Targeting Computer on the unit dealing it, o.src). It is unpreventable (Shields do nothing).
 * "Indirect damage you deal to opponents is increased by 1" (abilOf(s).indirectPlus). Returns { n, base, units: [uid…] }:
 * what was dealt where ("if a base is damaged this way", "exhaust each unit damaged this way").
 */
export function indirect(st, by, q, n, o = {}) {
  if (q !== by) for (const s of sources(st)) if (ctrlOf(st, s) === by && !(isUnit(st, s) && abilLost(st, s)) && abilOf(st, s).indirectPlus) n += abilOf(st, s).indirectPlus;
  const res = { n, base: 0, units: [] };
  if (n <= 0) return res;
  const h = st.g.ph; h.indirect = h.indirect || zeros(st); h.indirect[by] += n;
  const src = o.src !== undefined ? o.src : actor(st).src;
  const byAssigns = q !== by && (sources(st).some(s => ctrlOf(st, s) === by && !(isUnit(st, s) && abilLost(st, s)) && abilOf(st, s).assignIndirect)
    || (src !== undefined && src !== null && isUnit(st, src) && card(st, src).att.some(up => abilOf(st, up).assignIndirectBy)));
  const chooser = byAssigns ? by : q;
  say(st, `${st.seats[by].name} deals ${n} indirect damage to ${st.seats[q].name}`);
  const put = new Map(); let toBase = 0, left = n;
  while (left > 0) {
    const us = units(st, q);
    let v;
    if (!us.length) v = 'base';
    else {
      const opts = [...us.map(u => ({ v: `c${u}`, u, label: `${nameOf(st, u)} (${remaining(st, u) - (put.get(u) || 0)} HP left)` })), { v: `b${q}`, label: q === chooser ? 'Your base' : `${st.seats[q].name}'s base`, base: q }];
      const a = question(st, chooser, { k: 'pick', prompt: `Assign ${left} indirect damage${byAssigns ? ` dealt to ${st.seats[q].name}` : ''}: where does the next go?`, opts, hint: chooser === q ? 'sac' : 'foe' });
      v = a[0] === 'b' ? 'base' : Number(a.slice(1));
    }
    const k = !us.length || left === 1 ? left : num(st, chooser, `How much of the ${left} goes there?`, 1, left);
    if (v === 'base') toBase += k; else put.set(v, (put.get(v) || 0) + k);
    left -= k;
  }
  for (const [u, k] of put) if (isUnit(st, u)) { damage(st, u, k, { defer: true, unprev: true, by, src }); res.units.push(u); }
  for (const u of res.units) emit(st, 'indirectToUnit', { u, by, q });
  if (toBase) res.base = damageBase(st, q, toBase, { by });
  sweep(st);
  return res;
}
export const battleDroids = (st, p, n = 1, o) => createToken(st, p, BATTLE_DROID, n, o);
export const cloneTroopers = (st, p, n = 1, o) => createToken(st, p, CLONE_TROOPER, n, o);
/** "Create a Mandalorian token" (Ashes of the Empire): a 2/2 Mandalorian ground token unit with Shielded. */
export const MANDALORIAN = 'ASH_T01';
export const mandalorians = (st, p, n = 1, o) => createToken(st, p, MANDALORIAN, n, o);
/** "Create a Beast token" (Homeworlds): a 3/3 ground Creature token unit. */
export const BEAST = 'HMW_T03';
export const beasts = (st, p, n = 1, o) => createToken(st, p, BEAST, n, o);
/**
 * Support (Ashes of the Empire): the entry whose attack abilities a Support attack borrows (g.atk.o.sup is the Support
 * unit): a deployed leader's unit side, else the card's entry. See rules.js support().
 */
export function supportAbil(st, sup) { const id = idOf(st, sup); if (!id) return EMPTY; const a = REG.abil[id] || EMPTY; return CARDS[id].t === 'leader' ? (a.unit || EMPTY) : a; }

// ---------------------------------------------------------------------------------------------
// Who is acting: the card whose ability resolves now and its controller (Jango Fett, Shadowed Intentions)
// ---------------------------------------------------------------------------------------------
const RUNNING = new WeakMap();
/** What the move under way on st keeps outside the match: the abilities resolving (act), what waits for them (later), the triggers held back (hold) and whether an On Attack is being used again (again). */
const running = st => { let r = RUNNING.get(st); if (!r) RUNNING.set(st, r = { act: [], later: [], hold: null, again: 0 }); return r; };
export const actor = st => { const { act } = running(st); return act[act.length - 1] || {}; };
/**
 * Triggers that wait for the ability resolving now (CR 7.6.8: a trigger during a non-attack action resolves once that
 * action has fully resolved): "when you use the Force". Run when the outermost ability ends, after a sweep (CR 1.16.5).
 */
const afterAbility = (st, fn) => { const r = running(st); if (r.act.length) r.later.push(fn); else fn(); };
/** Run fn as card src's ability controlled by p. */
export function as(st, src, p, fn) {
  const run = running(st), { act } = run;
  act.push({ src, p });
  let r;
  try { r = fn(); } catch (e) { if (act.length === 1) run.later = []; throw e; } finally { act.pop(); }
  if (!act.length && run.later.length) { sweep(st); const l = run.later; run.later = []; l.forEach(f => f()); }
  return r;
}
/** Run fn as an ability controlled by p (no source card). */
export const asActor = (st, p, fn) => as(st, undefined, p, fn);
/**
 * "Can't be defeated or returned to hand by enemy card abilities" (Shadowed Intentions on u; Chewbacca, Faithful First Mate
 * himself or as a Pilot: abilOf(…).immune): is the resolving ability an enemy's?
 */
export const immuneNow = (st, u) => { const a = actor(st); return a.p !== undefined && a.p !== ctrlOf(st, u) && ((!abilLost(st, u) && !!abilOf(st, u).immune) || [...card(st, u).att].some(x => abilOf(st, x).immune)); };
// 'tokenGiven' { u, k: 'ex' | 'sh' | 'adv' | 'wk', n }: a token upgrade attached to u ("When 1 or more upgrades attach to this unit": Sabine Wren, ASH)
export function giveExp(st, u, n = 1) { if (isUnit(st, u)) { card(st, u).ex += n; tokenMade(st, actor(st).p ?? ctrlOf(st, u), n, true); say(st, `${nameOf(st, u)} gets ${n === 1 ? 'an Experience token' : n + ' Experience tokens'}`); emit(st, 'tokenGiven', { u, k: 'ex', n }); } }
export function giveShield(st, u, n = 1) { if (isUnit(st, u)) { card(st, u).sh += n; tokenMade(st, actor(st).p ?? ctrlOf(st, u), n, true); say(st, `${nameOf(st, u)} gets a Shield token`); emit(st, 'tokenGiven', { u, k: 'sh', n }); } }
export const exhaust = (st, u) => {
  if (!st.g.cs[u]) return;
  if (isUnit(st, u) && byEnemy(st, u) && kwOf(st, u).noEnemyExhaust) { say(st, `${nameOf(st, u)} can't be exhausted by enemy card abilities`); return; }
  card(st, u).x = 1;
};
/** A card that can't ready: a lasting effect (k 'noReady'), an attached upgrade (Frozen in Carbonite: abilOf(up).noReady) or kw.noReady (Leia Organa in space). */
export const cantReady = (st, u) => hasFx(st, u, 'noReady') || card(st, u).att.some(up => (REG.abil[idOf(st, up)] || EMPTY).noReady) || (isUnit(st, u) && !!kwOf(st, u).noReady);
export function ready(st, u) { if (st.g.cs[u] && card(st, u).x && !cantReady(st, u)) { card(st, u).x = 0; if (isUnit(st, u)) emit(st, 'readied', { u }); } }
/** Has the unit any upgrade (an upgrade card or a token)? */
export const isUpgraded = (st, u) => isUnit(st, u) && (card(st, u).att.length > 0 || card(st, u).ex > 0 || card(st, u).sh > 0 || card(st, u).adv > 0 || card(st, u).wk > 0);
/** Every upgrade-like thing on a unit: { k: 'up' | 'ex' | 'sh' | 'adv' | 'wk', u: host, up?: uid }. */
export function upgradesOn(st, u) {
  const c = st.g.cs[u]; const out = [];
  for (const up of c.att) out.push({ k: 'up', u, up, v: `up${up}`, label: nameOf(st, up) });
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
export function giveAdv(st, u, n = 1) {
  if (!isUnit(st, u) || n <= 0) return;
  const c = st.g.cs[u]; c.adv = (c.adv || 0) + n;
  tokenMade(st, actor(st).p ?? c.ctrl, n, true);
  say(st, `${nameOf(st, u)} gets ${n === 1 ? 'an Advantage token' : n + ' Advantage tokens'}`);
  emit(st, 'tokenGiven', { u, k: 'adv', n });
}
/**
 * Weakness tokens (Homeworlds, HMW_T02): a token upgrade kept as a count on the unit (c.wk), -1/-1 each (calc). A unit
 * left with no HP is defeated by the state check (sweep).
 */
export function giveWeak(st, u, n = 1) {
  if (!isUnit(st, u) || n <= 0) return;
  const c = st.g.cs[u]; c.wk = (c.wk || 0) + n;
  tokenMade(st, actor(st).p ?? c.ctrl, n, true);
  say(st, `${nameOf(st, u)} gets ${n === 1 ? 'a Weakness token' : n + ' Weakness tokens'}`);
  emit(st, 'tokenGiven', { u, k: 'wk', n });
  sweep(st);
}
/** Has u a token upgrade on it (Experience, Shield, Advantage or Weakness)? */
export const hasTokenUp = (st, u) => isUnit(st, u) && (card(st, u).ex > 0 || card(st, u).sh > 0 || (card(st, u).adv || 0) > 0 || (card(st, u).wk || 0) > 0);
/** How many token upgrades p gave to units this phase ("If you gave a token upgrade to a unit this phase": Jar Jar Binks). */
export const tokensGivenThisPhase = (st, p) => ((st.g.ph && st.g.ph.given) || [])[p] || 0;
/** Do the Advantage tokens on u keep their abilities lost (a friendly advStay source: Eviscerator)? */
export const advStays = (st, u) => sources(st).some(s => ctrlOf(st, s) === ctrlOf(st, u) && !(isUnit(st, s) && abilLost(st, s)) && abilOf(st, s).advStay);
/** An attack ended: the Advantage tokens on these units (n: how many were there when it ended) are defeated. */
export function advAttackEnds(st, list) {
  for (const [u, n0] of list) {
    if (!isUnit(st, u)) continue;
    const c = st.g.cs[u], n = Math.min(n0, c.adv || 0);
    if (n <= 0 || advStays(st, u)) continue;
    c.adv -= n; upDefNote(st, c.ctrl);
    say(st, `${nameOf(st, u)}'s ${n === 1 ? 'Advantage token is' : n + ' Advantage tokens are'} defeated`);
    emit(st, 'tokenUpgradeDefeated', { u, k: 'adv', n, ctrl: c.ctrl });
  }
}
/**
 * "While this unit has exactly 1 friendly upgrade on it, that upgrade can't be defeated or returned to hand by enemy card
 * abilities" (Willrow Hood: abilOf(host).guardsUpgrade).
 */
export function upShielded(st, up) {
  const h = card(st, up).on;
  if (!isUnit(st, h) || abilLost(st, h) || !abilOf(st, h).guardsUpgrade) return false;
  const friendly = card(st, h).att.filter(x => ctrlOf(st, x) === ctrlOf(st, h));
  return friendly.length === 1 && friendly[0] === up;
}
/** Take an upgrade card off its host into a zone of its owner (disc or hand); "when unattached" abilities fire. Returns false if it could not be (Willrow Hood). */
/** Attach card up to host for p: a new record, or the one it has (an upgrade moving, a unit becoming an upgrade) without its damage and tokens. */
export function hang(st, up, host, p) {
  if (st.g.cs[up]) { S.detach(st.g, up); Object.assign(shift(st, up, 'up', p), { x: 0, ...TOKENS }); }
  S.attach(st.g, up, host, { ctrl: p, rec: { z: 'up', x: 0, ...TOKENS } });
}
export function detach(st, up, zone) {
  const host = card(st, up).on;
  if (zone === 'hand' && upShielded(st, up) && actor(st).p !== undefined && actor(st).p !== ctrlOf(st, up)) { say(st, `${nameOf(st, up)} can't be returned to hand by enemy card abilities`); return false; }
  const a = abilOf(st, up);
  S.detach(st.g, up);
  if (CARDS[idOf(st, up)].t === 'leader') leaderHome(st, up);   // a leader upgrade (Jump to Lightspeed) goes back to its base zone
  else moveTo(st, up, zone);
  if (a && a.onDetach && isUnit(st, host)) as(st, up, ownerOf(st, up), () => a.onDetach(st, { me: up, p: ownerOf(st, up), ev: { host } }));
  return true;
}
/** A leader leaving play (as a unit or as a Pilot upgrade): back to its owner's base zone, exhausted, its leader side up. */
export function leaderHome(st, u) {
  const own = ownerOf(st, u);
  S.detach(st.g, u);
  Object.assign(shift(st, u, 'lead', own), { dep: 0, x: 1, ...TOKENS, att: [] });
  st.g.P[own][st.g.P[own].ldr2 === u ? 'lead2' : 'lead'] = u;   // a Twin Suns player's second leader has a slot of its own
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
export function eliminate(st, p) {
  if (isOut(st, p)) return;
  st.g.P[p].elim = 1;
  say(st, `${st.seats[p].name}'s base is destroyed: ${st.seats[p].name} is eliminated`);
  const z = st.g.P[p];
  // units in p's play area (theirs and ones they took control of) and everything attached to them
  const gone = u => (CARDS[st.g.code[u]].t === 'leader' && ownerOf(st, u) !== p ? leaderHome(st, u) : moveTo(st, u, ownerOf(st, u) === p ? 'out' : 'disc'));
  for (const u of [...z.ground, ...z.space]) {
    for (const up of card(st, u).att.slice()) gone(up);
    for (const r of capturedBy(st, u).slice()) rescue(st, r);
    gone(u);
  }
  // p's units in other players' play areas, and upgrades p owns on other players' units
  for (const q of players(st)) for (const u of units(st, q)) {
    const mine = ownerOf(st, u) === p;
    for (const up of card(st, u).att.slice()) if (mine || ownerOf(st, up) === p) gone(up);
    if (mine) { for (const r of capturedBy(st, u).slice()) rescue(st, r); gone(u); }
  }
  // resources p controls that others own go to their owners' discard piles; p's own leave play
  for (const r of z.res.slice()) gone(r);
  for (const q of players(st)) for (const r of st.g.P[q].res.slice()) if (ownerOf(st, r) === p) gone(r);
  for (const l of [z.lead, z.lead2]) if (l !== undefined) moveTo(st, l, 'out');
  z.lead = undefined; z.lead2 = undefined;
  if (st.g.init === p) { st.g.init = -1; st.g.initWas = p; st.g.claimed = 0; say(st, 'The initiative counter goes back to the middle'); }
  dropFx(st, f => f.u !== undefined && zoneOf(st, f.u) === 'out' && ownerOf(st, f.u) === p);
  st.g.endAfterPhase = 1;
  const by = (st.g.lastHit || [])[p];
  if (st.g.ts && by !== undefined && by >= 0 && by !== p && !isOut(st, by)) {
    const b = st.g.cs[st.g.P[by].base], h = Math.min(5, b.d);
    b.d -= h;
    say(st, `${st.seats[by].name} eliminated ${st.seats[p].name} and heals ${h} damage from their base`);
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
const upDefNote = (st, p) => { if (st.g.ph && p !== undefined) (st.g.ph.upDef ||= []).push(p); };
export const upDefThisPhase = (st, p) => !!(st.g.ph && (st.g.ph.upDef || []).includes(p));
export function upgradeDefeated(st, up) {
  const a = abilOf(st, up), act = actor(st);
  if ((a.upImmune || upShielded(st, up)) && act.p !== undefined && act.p !== ctrlOf(st, up)) { say(st, `${nameOf(st, up)} can't be defeated by enemy card abilities`); return false; }
  if (a.wouldDefeat && a.wouldDefeat(st, { me: up, p: ctrlOf(st, up), ev: {} })) return false;
  // "If an upgrade on your base would be defeated, you may defeat this unit instead" (Vice Admiral Rampart, Homeworlds): saveBaseUp
  const on = card(st, up).on, bp = players(st).find(q => st.g.P[q].base === on);
  if (bp !== undefined) for (const s of units(st, bp)) if (!abilLost(st, s) && abilOf(st, s).saveBaseUp && yn(st, bp, `${nameOf(st, s)}: defeat it instead of ${nameOf(st, up)}?`, { src: s })) { defeat(st, s); return false; }
  upDefNote(st, ctrlOf(st, up));
  detach(st, up, 'disc');
  say(st, `${nameOf(st, up)} is defeated`);
  return true;
}
export function defeatUpgrade(st, it) {
  const c = st.g.cs[it.u];
  if (it.k === 'up') { if (upgradeDefeated(st, it.up)) { const items = upgradeDefeatedItems(st, [it.up], it.u); if (items.length) emit(st, 'upgradeDefeated', { up: it.up }, items); } } else {
    if (it.k === 'ex') c.ex--; else if (it.k === 'adv') c.adv--; else if (it.k === 'wk') c.wk--; else { c.sh--; if (c.jsh > c.sh) c.jsh = c.sh; }
    upDefNote(st, c.ctrl);
    say(st, `${nameOf(st, it.u)}'s ${{ ex: 'Experience', adv: 'Advantage', wk: 'Weakness' }[it.k] || 'Shield'} token is defeated`);
    emit(st, 'tokenUpgradeDefeated', { u: it.u, k: it.k, n: 1, ctrl: c.ctrl });
  }
  sweep(st);
}

// ---------------------------------------------------------------------------------------------
// Defeat and leaving play
// ---------------------------------------------------------------------------------------------
/** Defeat every unit with no HP left (a deployed Chirrut is spared in the action phase). */
export function sweep(st) {
  for (let guard = 0; guard < 40; guard++) {
    checkOver(st);
  const dead = allUnits(st).filter(u => isUnit(st, u) && remaining(st, u) <= 0 && !spared(st, u));
    if (!dead.length) break;
    defeatAll(st, dead, { rule: true });
  }
}
const spared = (st, u) => (st.g.phase === 'action' && !abilLost(st, u) && abilOf(st, u).noHpDefeat) || hasFx(st, u, 'noHpDefeat')
  || (!abilLost(st, u) && !!abilOf(st, u).noHpDefeatIf && abilOf(st, u).noHpDefeatIf(st, u));   // Cassian Andor, Climb!: while you have the initiative
/** Take a unit out of play without triggers; returns what it was: { u, ctrl, own, id }. Upgrades go to the discard pile. */
export function leavePlay(st, u, dest) {
  const c = st.g.cs[u];
  const lki = { u, ctrl: c.ctrl, own: ownerOf(st, u), id: idOf(st, u), leader: isLeader(st, u), unique: isUnique(st, u), lost: abilLost(st, u), token: isToken(st, u), p: power(st, u), cost: costOfCard(st, u), tr: traitsOf(st, u), asp: aspectsOf(st, u), n: nameOf(st, u), att: [], upgraded: isUpgraded(st, u), arena: c.z, x: c.x, ex: c.ex, sh: c.sh, adv: c.adv || 0, wk: c.wk || 0 };
  // its upgrades are defeated (a Pilot may replace that: Luke Skywalker, You Still With Me?); a leader upgrade goes home
  for (const up of c.att.slice()) {
    const a = abilOf(st, up);
    if (a.wouldDefeat && a.wouldDefeat(st, { me: up, p: ctrlOf(st, up), ev: { hostLeaving: u } })) continue;
    S.detach(st.g, up);
    if (CARDS[idOf(st, up)].t === 'leader') leaderHome(st, up); else { upDefNote(st, ctrlOf(st, up)); moveTo(st, up, 'disc'); lki.att.push(up); }
  }
  c.att = [];
  const captives = (c.cap || []).slice();
  c.cap = [];
  // "When this unit leaves play, that unit's owner takes control of that unit" (Grand Moff Tarkin): { k: 'ownerBack', src, u }
  const back = fxAll(st, 'ownerBack').filter(f => f.src === u).map(f => f.u);
  // "when this unit leaves play, that resource's owner takes control of it" (DJ: fx k 'returnRes', src: the unit, r: the resource)
  for (const f of fxAll(st, 'returnRes').filter(f => f.src === u)) if (zoneOf(st, f.r) === 'res') controlResource(st, f.r, ownerOf(st, f.r));
  dropFx(st, f => f.u === u || f.src === u);   // f.src: "while this unit is in play" effects (BD-1)
  if (CARDS[lki.id].t === 'leader' && c.dep) leaderHome(st, u);
  else moveTo(st, u, dest || 'disc');
  for (const r of captives) rescue(st, r);   // the cards it guarded are rescued
  for (const t of back) if (isUnit(st, t) && ctrlOf(st, t) !== ownerOf(st, t)) takeControl(st, t, ownerOf(st, t));
  return lki;
}
/**
 * General Krell gives each other friendly unit "When Defeated: you may draw a card" (Forceteki: a gained ability), so a
 * unit defeated at the same moment as Krell keeps it (last known information). How many Krells u gains it from, now.
 */
const krellsFor = (st, u) => (abilLost(st, u) ? 0 : units(st, ctrlOf(st, u)).filter(k => k !== u && abilOf(st, k).krell && !abilLost(st, k)).length);
/**
 * When Defeated abilities u has gained, read while it is still in play (last known information): from its upgrades
 * (grant.defeated: Clone Cohort), lasting effects (fx 'grant' key 'defeated': Pyrrhic Assault) and other cards
 * (giveDefeated(src, u): Nala Se). Each is fn(c) with c.me = u.
 */
export function gainedDefeated(st, u) {
  if (abilLost(st, u)) return [];
  const out = [];
  for (const up of card(st, u).att) { const g = abilOf(st, up).grant; if (g && g.defeated) out.push(g.defeated); }
  for (const f of fxOn(st, u, 'grant')) if (f.key === 'defeated' && GRANTS[f.name]) out.push(GRANTS[f.name]);
  for (const s of sources(st)) { const g = abilOf(st, s).giveDefeated; if (g && (s !== u || abilOf(st, s).giveDefeatedSelf)) { const fn = g(st, s, u); if (fn) out.push(fn); } }
  return out;
}
/** Units defeated at the same time: what they have gained is read before any of them leaves play. o.rule: by the rules (no HP left), not an ability. */
export function defeatAll(st, list, o = {}) {
  const k = list.map(u => (isUnit(st, u) ? krellsFor(st, u) : 0));
  const gd = list.map(u => (isUnit(st, u) ? gainedDefeated(st, u) : []));
  const bs = list.map(u => (isUnit(st, u) ? bountiesOf(st, u) : []));
  atOnce(st, () => list.forEach((u, i) => { if (isUnit(st, u)) defeat(st, u, { ...o, krells: k[i], gained: gd[i], bounties: bs[i] }); }));
}
/**
 * Which player defeated a unit (Bravado: "if you've defeated an enemy unit this phase"): in combat, the other side of the
 * attack; otherwise the controller of the ability resolving now.
 */
function defeatedBy(st, u, ctrl, o) {
  const a = st.g.atk;
  if (a && a.combat && (u === a.u || u === a.t || u === a.t2)) return u === a.u ? (a.q ?? other(st, ctrl)) : ctrlOf(st, a.u);
  return actor(st).p;
}
/** Defeat a unit (o.rule: by the rules, not an ability). Returns false if it could not be (Shadowed Intentions). */
export function defeat(st, u, o = {}) {
  if (!isUnit(st, u)) return false;
  if (!o.rule && (immuneNow(st, u) || protectedFrom(st, u) || (byEnemy(st, u) && !abilLost(st, u) && abilOf(st, u).noEnemyDefeat && abilOf(st, u).noEnemyDefeat(st, u)))) { say(st, `${nameOf(st, u)} can't be defeated by an enemy ability`); return false; }
  // "If this unit would be defeated, you may instead …" (L3-37: abilOf(u).wouldDefeat returns true when it did that)
  const rep = !abilLost(st, u) && abilOf(st, u).wouldDefeat;
  if (rep && rep(st, { me: u, p: ctrlOf(st, u), ev: {} })) return false;
  const krells = o.krells ?? krellsFor(st, u);
  const gained = o.gained ?? gainedDefeated(st, u);
  const bounties = o.bounties ?? bountiesOf(st, u);
  const pre = CARDS[idOf(st, u)].t === 'leader' ? (REG.abil[idOf(st, u)] || EMPTY).unit : REG.abil[idOf(st, u)];
  // "if this unit wasn't defeated by combat damage" (Paz Vizsla, Ashes of the Empire): no HP left after the attack's combat damage
  const byCombat = !!o.rule && !!st.g.atk && !!st.g.atk.combat && [st.g.atk.u, st.g.atk.t, st.g.atk.t2].includes(u);
  const attacking = !!st.g.atk && st.g.atk.u === u;   // "defeated while attacking" (Luthen Rael, Oppression Breeds Rebellion)
  // "Each unit (including friendly units) loses all When Defeated abilities" (Razor Crest, Stay Off the Ice, Icons 2027)
  const noWD = sources(st).some(s => isUnit(st, s) && !abilLost(st, s) && abilOf(st, s).noWD);
  const lki = leavePlay(st, u);
  lki.attacking = attacking;
  say(st, `${lki.n} is defeated`);
  ph(st).defeated.push({ u, ctrl: lki.ctrl, own: lki.own, id: lki.id, token: lki.token, asp: lki.asp, tr: lki.tr, by: defeatedBy(st, u, lki.ctrl, o), upgraded: lki.upgraded, attacking, combat: byCombat });
  ph(st).left.push({ u, ctrl: lki.ctrl });
  const a = pre;
  // its own When Defeated (printed and gained) and other cards' reactions: one window. wd: the abilities as functions, for
  // "use all of its When Defeated abilities again" (Shadow Caster) and "use that ability again" (Grand Admiral Thrawn)
  const wd = [];
  if (a && a.defeated && !lki.lost && !noWD) wd.push({ label: 'When Defeated', fn: a.defeated });
  if (!noWD) gained.forEach(fn => wd.push({ label: 'When Defeated (gained)', fn }));
  for (let i = 0; i < (noWD ? 0 : krells); i++) wd.push({ label: 'draw a card (General Krell)', fn: (_, c2) => { if (yn(st, c2.p, `${lki.n} (General Krell): draw a card?`)) draw(st, c2.p, 1); } });
  const own = wd.map((w, i) => ({ seat: lki.ctrl, src: u, key: `def:${u}:${i}`, label: `${lki.n}: ${w.label}`, run: () => useWhenDefeated(st, u, w.fn, lki.ctrl, lki) }));
  own.push(...upgradeDefeatedItems(st, lki.att, u));
  own.push(...bountyItems(st, lki, bounties, ph(st).defeated[ph(st).defeated.length - 1].by));
  emit(st, 'unitDefeated', { u, ...lki, wd }, own);
  emit(st, 'leavesPlay', { u, ...lki });
  return true;
}
/**
 * Use a When Defeated ability (fn) of card u for player p (also from another card: Chimaera, Shadow Caster), then "when you
 * use a When Defeated ability: … use that ability again" (Grand Admiral Thrawn: abilOf(s).againWD(s, p) true runs it once more).
 */
export function useWhenDefeated(st, u, fn, p, lki) {
  runAbility(st, u, fn, { lki }, p);
  for (const s of sources(st)) {
    const f = abilOf(st, s).againWD;
    if (f && ctrlOf(st, s) === p && !(isUnit(st, s) && abilLost(st, s)) && as(st, s, p, () => f(st, s, p, u))) { say(st, `${nameOf(st, s)}: the When Defeated ability is used again`); runAbility(st, u, fn, { lki, again: true }, p); }
  }
}
/** Upgrades that went to the discard pile with their unit: their own When Defeated (upDefeated: Roger Roger). */
function upgradeDefeatedItems(st, ups, host) {
  return ups.filter(up => zoneOf(st, up) === 'disc' && (REG.abil[idOf(st, up)] || EMPTY).upDefeated)
    .map(up => ({ seat: ownerOf(st, up), src: up, key: `updef:${up}`, label: `${nameOf(st, up)}: When Defeated`, run: () => runAbility(st, up, REG.abil[idOf(st, up)].upDefeated, { host }, ownerOf(st, up)) }));
}
/** Return a non-leader unit to its owner's hand (a leader unit is defeated instead). Returns false if it could not be. */
export function bounce(st, u) {
  if (!isUnit(st, u)) return false;
  if (immuneNow(st, u)) { say(st, `${nameOf(st, u)} can't be returned to hand by an enemy ability`); return false; }
  if (byEnemy(st, u) && kwOf(st, u).noEnemyBounce) { say(st, `${nameOf(st, u)} can't be returned to hand by enemy card abilities`); return false; }
  if (CARDS[idOf(st, u)].t === 'leader') return defeat(st, u);
  const lki = leavePlay(st, u, 'hand');
  say(st, `${lki.n} returns to hand`);
  ph(st).left.push({ u, ctrl: lki.ctrl });
  emit(st, 'leavesPlay', { u, ...lki }, upgradeDefeatedItems(st, lki.att, u));
  return true;
}
/** A unit leaves play to the top or the bottom of its owner's deck; a leader is defeated instead. */
export function toDeck(st, u, top = false) {
  if (!isUnit(st, u)) return false;
  if (isLeader(st, u)) return defeat(st, u);
  const lki = leavePlay(st, u, top ? 'deck' : 'deckBottom');
  say(st, `${lki.n} goes to the ${top ? 'top' : 'bottom'} of ${seatName(st, lki.own)}'s deck`);
  ph(st).left.push({ u, ctrl: lki.ctrl });
  emit(st, 'leavesPlay', { u, ...lki }, upgradeDefeatedItems(st, lki.att, u));
  return true;
}
/** Move a unit to the other arena, keeping everything on it. */
export function moveArena(st, u, z) {
  const c = st.g.cs[u];
  if (!isUnit(st, u) || c.z === z) return;
  shift(st, u, z);
  say(st, `${nameOf(st, u)} moves to the ${z} arena`);
}
export function takeControl(st, u, p) {
  if (!isUnit(st, u) || ctrlOf(st, u) === p) return false;
  // "Opponents can't take control of this unit" (Rey, Skywalker)
  if (!abilLost(st, u) && abilOf(st, u).noSteal && p !== ctrlOf(st, u)) { say(st, `${nameOf(st, u)} can't be taken control of`); return false; }
  if (isLeader(st, u)) { defeat(st, u); return false; }
  shift(st, u, zoneOf(st, u), p);
  say(st, `${st.seats[p].name} takes control of ${nameOf(st, u)}`);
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
export function bountiesOf(st, u) {
  if (!isUnit(st, u) || abilLost(st, u)) return [];
  const out = [];
  const a = abilOf(st, u).bounty;
  if (a && (!a.if || a.if(st, u))) out.push(a);
  for (const up of card(st, u).att) { const g = (REG.abil[idOf(st, up)] || EMPTY).grant; if (g && g.bounty) out.push(g.bounty); }
  for (const f of fxOn(st, u, 'grant')) if (f.key === 'bounty' && GRANTS[f.name]) out.push(GRANTS[f.name]);
  return out;
}
export const hasBounty = (st, u) => bountiesOf(st, u).length > 0;
/** The trigger-window items for collecting the Bounties read from a unit that just left play. */
function bountyItems(st, lki, list, by) {
  if (!list.length) return [];
  // an opponent of its controller collects it (CR 7.5.13F); with three or more players, the opponent who defeated or
  // captured it (7.5.13G); when its controller did it themself (or nobody did), they choose which opponent (7.5.13F)
  const opps = opponents(st, lki.ctrl);
  const q = opps.includes(by) ? by : opps.length > 1
    ? Number(ask1(st, lki.ctrl, `Bounty on ${CARDS[lki.id].n}: choose the opponent who may collect it`, opps.map(o => ({ v: `p${o}`, label: seatName(st, o) })), { hint: 'opp' }).slice(1))
    : other(st, lki.ctrl);
  return list.map((b, i) => ({ seat: q, key: `bounty:${lki.u}:${i}`, label: `Bounty on ${CARDS[lki.id].n}: ${b.label}`, run: () => collectBounty(st, q, lki, b) }));
}
/** Player q may collect Bounty b of the unit lki describes (o.must: no "may"). Returns whether it was collected. */
export function collectBounty(st, q, lki, b, o = {}) {
  if (!o.must && !yn(st, q, `Collect the Bounty on ${CARDS[lki.id].n}: ${b.label}?`, { yes: 'Collect it', no: 'No' })) return false;
  say(st, `${st.seats[q].name} collects the Bounty on ${CARDS[lki.id].n}`);
  asActor(st, q, () => b.run(st, { me: lki.u, p: q, ev: { lki } }));
  emit(st, 'bountyCollected', { p: q, u: lki.u, lki, b });
  return true;
}

// ---------------------------------------------------------------------------------------------
// Capture (Shadows of the Galaxy): a unit captures an enemy non-leader unit, which leaves play and is guarded by it
// (z 'cap', c.guard; the guard's c.cap). When the guard leaves play its captured cards are rescued: they enter play
// exhausted under their owner's control (Forceteki CaptureSystem, RescueSystem).
// ---------------------------------------------------------------------------------------------
/** captor captures t; returns whether it did. A unit may replace being captured (IG-11: abilOf(t).captureInstead). */
export function capture(st, captor, t) {
  if (!isUnit(st, t) || isLeader(st, t) || !(isUnit(st, captor) || (st.g.cs[captor] && zoneOf(st, captor) === 'base'))) return false;   // a base can capture too (Arrest)
  const a = abilOf(st, t);
  if (!abilLost(st, t) && a.captureInstead) { asActor(st, ctrlOf(st, t), () => a.captureInstead(st, { me: t, p: ctrlOf(st, t), ev: { by: captor } })); return false; }
  if (protectedFrom(st, t) || immuneNow(st, t)) { say(st, `${nameOf(st, t)} cannot be captured by enemy card abilities`); return false; }   // Shadowed Intentions too
  const bounties = bountiesOf(st, t);
  const lki = leavePlay(st, t, 'out');
  guard(st, captor, t);
  say(st, `${zoneOf(st, captor) === 'base' ? `${st.seats[ownerOf(st, captor)].name}'s base` : nameOf(st, captor)} captures ${CARDS[lki.id].n}`);
  ph(st).left.push({ u: t, ctrl: lki.ctrl });
  emit(st, 'captured', { u: t, ...lki, by: captor }, bountyItems(st, lki, bounties, ctrlOf(st, captor)));
  emit(st, 'leavesPlay', { u: t, ...lki });
  return true;
}
/** Put card t, out of play, under the unit or base `captor` as a card it guards. */
export function guard(st, captor, t) { S.take(st.g, t); setDown(st, t, ownerOf(st, t), 'cap', { guard: captor }); (card(st, captor).cap ||= []).push(t); }
/** The cards a unit guards. */
export const capturedBy = (st, u) => card(st, u).cap || [];
/** Rescue the cards p's base guards whose owner is q (Arrest: "at the start of the regroup phase, its owner rescues it"). */
export const baseCaptives = (st, p) => capturedBy(st, st.g.P[p].base);
/** Every captured card guarded by p's units. */
export const capturedUnder = (st, p) => units(st, p).flatMap(x => capturedBy(st, x));
/** Rescue a captured card: it enters play exhausted under its owner's control. */
export function rescue(st, r) {
  if (zoneOf(st, r) !== 'cap') return;
  const own = ownerOf(st, r);
  moveTo(st, r, (CARDS[st.g.code[r]].ar || ['ground'])[0], own);
  // "Friendly units that are rescued enter play ready" (DJ, Need a Lift?: abilOf(s).rescuedReady)
  const rdy = sources(st).some(s => ctrlOf(st, s) === own && !(isUnit(st, s) && abilLost(st, s)) && abilOf(st, s).rescuedReady);
  card(st, r).x = rdy ? 0 : 1; card(st, r).ent = st.g.round;
  say(st, `${nameOf(st, r)} is rescued`);
  emit(st, 'entered', { u: r, p: own });
}

// ---------------------------------------------------------------------------------------------
// Triggers
// ---------------------------------------------------------------------------------------------
/** Run one ability function for the card u as controller p; data goes to the function as c.ev. */
export function runAbility(st, u, fn, evData, p) {
  const q = p !== undefined ? p : ctrlOf(st, u);
  as(st, u, q, () => fn(st, { me: u, p: q, ev: evData || {} }));
}
/**
 * Run fn with every trigger it causes held back (Exploit: units defeated while paying a cost); returns the held
 * trigger-window items, for the caller to put in the window of the played card (Forceteki: the same window).
 */
export function holdTriggers(st, fn) {
  const r = running(st), was = r.hold; r.hold = [];
  try { fn(); return r.hold; } finally { r.hold = was; }
}
/** A card's `when` entry { ev, if?, may?, run } as a windows.js ability. */
const TRIGGER = new WeakMap();
const trigger = w => {
  if (!TRIGGER.has(w)) TRIGGER.set(w, { on: w.ev, kind: 'forced', w, when: (v, ev, u) => { const st = v.match; return !w.if || w.if(st, { me: u, p: ctrlOf(st, u), ev: ev.d }); }, run: (v, ev, u) => { const st = v.match; return w.run(st, { me: u, p: ctrlOf(st, u), ev: ev.d }); } });
  return TRIGGER.get(w);
};
/**
 * The trigger windows (../common/cards/lcg/windows.js). When several abilities trigger together the players choose the
 * order (CR 7.6.10, ../common/lib/triggers.js): the active player chooses whose resolve first if several players have some
 * (with three or more, one player at a time: after that player's, the active player chooses again),
 * then each player picks which of theirs resolves next. Two triggers of the same ability on the same card are never
 * asked about between themselves.
 */
const WINDOWS = windows({
  book: { cname: (v, u) => { const st = v.match; return nameOf(st, u); } },
  cards: v => { const st = v.match; return sources(st).filter(s => !(isUnit(st, s) && abilLost(st, s))); },
  abilities: (v, u) => { const st = v.match; return (abilOf(st, u).when || []).map(trigger); },
  order(v, list) {
    const st = v.match;
    if (list.length === 1) return list;
    const first = st.g.act ?? 0, n = st.g.P.length;
    const pick = (seat, q) => question(st, seat, { k: 'pick', prompt: q.prompt, opts: q.opts.map(o => ({ v: o.v, label: o.label })), hint: 'order' });
    const run = (items, o) => orderTriggers(items, { n, names: st.seats.map(x => x.name), pick, ...o }).map(x => items[x.i]);
    if (n === 2) return run(list, { first, chooser: first });
    // Three or more players: the active player picks one player at a time (CR 7.6.10; Karabast's Twin Suns rulings R58)
    const out = [], round = Array.from({ length: n }, (_, k) => (first + k) % n);
    for (let rest = list.slice(); rest.length;) {
      const seats = round.filter(s => rest.some(t => t.seat === s));
      const chooser = isOut(st, first) ? round.find(s => !isOut(st, s)) : first;
      const s = seats.length === 1 ? seats[0] : Number(pick(chooser, { prompt: 'Several players have abilities that triggered at the same time: whose resolve next?', opts: seats.map(q => ({ v: `p${q}`, label: q === chooser ? 'Yours' : `${st.seats[q].name}'s` })) }).slice(1));
      out.push(...run(rest.filter(t => t.seat === s), { first: s }));
      rest = rest.filter(t => t.seat !== s);
    }
    return out;
  },
  perform(v, t, ev, run) {
    const st = v.match;
    runStep(v, () => { const u = t.u ?? t.src; return u === undefined ? null : idOf(st, u); }, () => perform(st, t, ev, run));
  },
});
/** One trigger resolves (left out when it throws: runStep above). */
function perform(st, t, ev, run) {
  if (isOut(st, t.seat)) return;   // an eliminated player's triggers still waiting are ignored (CR 11.3.1)
  if (t.w) {
    const p = ctrlOf(st, t.u);
    if (t.w.may && !yn(st, p, `${nameOf(st, t.u)}: ${t.w.may}?`, { src: t.u })) return;
    as(st, t.u, p, run);
  } else as(st, t.src, t.seat, run);
  if (ev.sweep) sweep(st);
}
/**
 * One trigger window (CR 7.6.9–10, as Forceteki's TriggerWindowBase): every ability that triggers on this event — the
 * unit's own (When Played, On Attack, When Attacked, Ambush: `own`, from selfItems) and other cards' `when` reactions — is
 * put together and resolved in the order chosen. own: [{ seat, key, label, run }], listed first so the bots keep the
 * printed order; with some, defeats are checked for after each.
 */
export function emit(st, ev, d, own = []) {
  const list = own.slice(), e = { type: ev, d, sweep: own.length > 0 };
  // each trigger keeps its own event: a held one resolves in a later event's window
  if (!(st.g.emitting > 6)) for (const t of WINDOWS.eligible(lcg(st), e, 'reaction', { forced: true })) {
    const w = t.ab.w;
    list.push({ ...t, w, label: w.may ? `${t.label}: ${w.may}` : t.label, run: () => t.ab.run(lcg(st), e, t.u) });
  }
  // delayed effects: { k: 'delayed', ev, p, name } lasting effects run DELAYED[name] once, on the next such event
  for (const f of st.g.fx) {
    const dl = f.k === 'delayed' && f.ev === ev && DELAYED[f.name];
    if (dl && (!dl.if || dl.if(st, f, d))) list.push({ seat: f.p, key: `fx:${f.name}`, label: dl.label || f.name, run: () => { if (!FX.removeFx(st.g, f.id)) return; asActor(st, f.p, () => dl.run(st, f, d)); } });
  }
  if (!list.length) return;
  const { hold } = running(st);
  if (hold) { hold.push(...list); return; }
  resolveWindow(st, e, list);
}
/** Run fn with its triggers held back, then resolve them together: things that happen at the same time (CR 7.6.10). */
export function atOnce(st, fn) {
  if (running(st).hold) return void fn();   // already part of something larger
  const held = holdTriggers(st, fn);
  if (held.length) resolveWindow(st, { type: 'together', d: {}, sweep: true }, held);
}
function resolveWindow(st, e, list) {
  // Ambush is a triggered ability like the rest, but list it last so that the bots' default keeps it after the others
  list.sort((a, b) => (a.last ? 1 : 0) - (b.last ? 1 : 0));
  st.g.emitting = (st.g.emitting || 0) + 1;
  try { WINDOWS.settle(lcg(st), e, list.map(it => ({ ...it, ab: { run: it.run } }))); } finally { st.g.emitting--; }
}
const SUPPORT_KEYS = ['attack', 'combat', 'completes', 'defeats'];
const SELF_NAMES = { played: 'When Played', attack: 'On Attack', defend: 'When Attacked', combat: 'When it deals combat damage', completes: 'When it completes an attack', defeats: 'When it attacks and defeats a unit' };
/** A unit's own triggered abilities of one kind (played, attack, defend, completes, combat), with upgrade-granted ones, as trigger-window items. */
export function selfItems(st, u, key, d) {
  if (!isUnit(st, u) && key !== 'played') return [];
  const p = ctrlOf(st, u);
  const list = [];
  const a = abilOf(st, u);
  if (a[key] && !abilLost(st, u)) list.push(a[key]);
  // Condemn: "While attached unit is attacking, it gains: On Attack … and loses all other abilities" (grant.keep)
  if (abilLost(st, u)) for (const up of card(st, u).att) { const g = abilOf(st, up).grant; if (g && g.keep && g[key]) list.push(g[key]); }
  if (!abilLost(st, u)) {   // a unit that lost its abilities can't gain any (Brain Invaders, Imprisoned)
    for (const up of card(st, u).att) { const g = abilOf(st, up).grant; if (g && g[key]) list.push(g[key]); }
    for (const f of fxOn(st, u, 'grant')) if (f.key === key) list.push(GRANTS[f.name]);
    for (const s of sources(st)) { const g = abilOf(st, s).giveSelf; if (g && g[key]) { const fn = g[key](s, u); if (fn) list.push(fn); } }
    const ga = st.g.atk;   // "for this attack, it gains: …" (Trench Run, Stay on Target): GRANTS names in the attack's options
    if (ga && ga.u === u && ga.o.grant && ga.o.grant[key]) list.push(GRANTS[ga.o.grant[key]]);
    // Support: "it gains this unit's other abilities for this attack": the Support unit's On Attack, combat, completes, defeats
    if (ga && ga.u === u && ga.o.sup !== undefined && SUPPORT_KEYS.includes(key)) { const f = supportAbil(st, ga.o.sup)[key]; if (f) list.push(f); }
  }
  return list.map((fn, i) => ({ seat: p, src: u, key: `self:${u}:${key}:${i}`, label: `${nameOf(st, u)}: ${SELF_NAMES[key] || key}`, run: () => {
    if (!(isUnit(st, u) || key === 'played')) return;
    as(st, u, p, () => fn(st, { me: u, p, ev: d || {} }));
    if (key === 'played') playedAgain(st, p, () => { if (isUnit(st, u)) as(st, u, p, () => fn(st, { me: u, p, ev: d || {} })); });
    if (key === 'attack') attackAgain(st, p, u, () => { if (isUnit(st, u)) as(st, u, p, () => fn(st, { me: u, p, ev: d || {} })); });
  } }));
}
/**
 * "The next time you use a When Played ability this phase, you may use that ability again" (Qui-Gon Jinn's
 * Aethersprite): a { k: 'againWP', p } lasting effect, used up by the next When Played ability p resolves.
 */
export function playedAgain(st, p, again) {
  const [f] = fxFor(st, p, 'againWP');
  if (!f) return;
  dropFx(st, f);
  sweep(st);
  if (yn(st, p, 'Use that When Played ability again?')) again();
}
/**
 * "When you use an On Attack ability: … use that ability again" (Enfys Nest): each source's againOA(s, p, u) is asked
 * once per On Attack ability p uses (not for the repeat itself) and returns true when it is to be used again.
 */
function attackAgain(st, p, u, again) {
  const r = running(st);
  if (r.again) return;
  for (const s of sources(st)) {
    const f = abilOf(st, s).againOA;
    if (!f || ctrlOf(st, s) !== p || (isUnit(st, s) && abilLost(st, s))) continue;
    sweep(st);
    if (as(st, s, p, () => f(st, s, p, u))) { say(st, `${nameOf(st, s)}: ${nameOf(st, u)}'s On Attack ability is used again`); r.again++; try { again(); } finally { r.again--; } }
  }
}
/** A unit's own triggered abilities of one kind, resolved now in a window of their own (the controller orders several). */
export function fireSelf(st, u, key, d) {
  const items = selfItems(st, u, key, d);
  if (items.length > 1) emit(st, `self:${key}`, d, items); else if (items.length) runStep(lcg(st), () => idOf(st, items[0].src), () => as(st, items[0].src, items[0].seat, items[0].run));
}
/** Delayed effects ({ k: 'delayed', ev, p, name } in g.fx): name → { label, if?(f, ev), run(f, ev) } (filled by the card files). */
export const DELAYED = {};
/** Granted abilities for lasting effects: name → fn (filled by cards.js). */
export const GRANTS = {};
