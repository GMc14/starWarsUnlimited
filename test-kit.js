/**
 * test-kit.js — the helpers every rules test file shares: rules-test.js (the core rules and Spark of Rebellion) and one
 * set-tests/<set>-test.js per later set. A table set up by hand (table), moves (go, play, attack, ans), lookups (uid, id).
 * A test file: import { test, done, ... } from '../test-kit.js', write test(...) cases, and end with done().
 */
import assert from 'node:assert/strict';
import game from './rules.js';
import { newPh } from './test-st.js';
import { newMatch, apply } from '../common/board/engine.js';
import { CARDS } from './core.js';
import { enter, card, newCard, nameOf } from './test-st.js';

export const stats = { passed: 0, failed: 0 }; let lastSt = null;
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY, 'i') : null;
function test(name, fn) {
  if (ONLY && !ONLY.test(name)) return;
  try { fn(); stats.passed++; } catch (e) {
    stats.failed++; console.error(`✗ ${name}\n  ${e.stack.split('\n').slice(0, 4).join('\n  ')}`);
    if (process.env.LOG && lastSt) console.error('  log: ' + lastSt.log.slice(-25).join('\n       '));
  }
}
const seats = [{ name: 'Ann' }, { name: 'Ben' }];
const id = (n, t) => { const d = Object.values(CARDS).find(c => c.n === n && (!t || c.t === t)); if (!d) throw new Error(`no card ${n}`); return d.id; };
const FILLER = id('Underworld Thug');

/**
 * A table set up by hand, in round 1 of the action phase with Ann (seat 0) to act and holding the initiative.
 * spec: { 0: { leader, base, ground, space, hand, deck, res (number of ready resources), resCards (more resources, by
 * name, ready), disc }, 1: { … } }; cards by name (or [name, type], or a card id like 'SHD_010'); units come in ready.
 */
function table(spec = {}) {
  const st = newMatch(game, { seats, seed: 5, options: { deck0: 'luke', deck1: 'vader' } });
  lastSt = st;
  enter(st);
  const g = st.g;
  Object.assign(g, { ask: null, pend: null, snap: null, phase: 'action', step: 'act', round: 1, act: 0, init: 0, passed: [0, 0], prevPass: 0, claimed: 0, ph: newPh(), fx: [], mull: -1 });
  for (const p of [0, 1]) {
    const s = spec[p] || {}, z = g.p[p];
    for (const k of ['hand', 'ground', 'space', 'res', 'disc']) z[k] = [];
    const mk = (nm, zone) => { const u = newCard(Array.isArray(nm) ? id(...nm) : /^[A-Z]+[0-9]*_[0-9T]/.test(nm) && CARDS[nm] ? nm : id(nm), p); g.c[u].z = zone; g.c[u].ent = 0; return u; };
    if (s.leader) { const u = mk(CARDS[s.leader] ? s.leader : [s.leader, 'leader'], 'lead'); z.lead = u; z.ldr = u; }
    if (s.base) { const u = mk(CARDS[s.base] ? s.base : [s.base, 'base'], 'base'); z.base = u; }
    for (const nm of s.ground || []) { const u = mk(nm, 'ground'); z.ground.push(u); }
    for (const nm of s.space || []) { const u = mk(nm, 'space'); z.space.push(u); }
    for (const nm of s.hand || []) z.hand.push(mk(nm, 'hand'));
    for (const nm of s.disc || []) z.disc.push(mk(nm, 'disc'));
    z.deck = []; for (const nm of s.deck || Array(10).fill(FILLER)) z.deck.unshift(mk(nm, 'deck'));   // listed top first; 10 Underworld Thugs by default
    for (let k = 0; k < (s.res ?? 10); k++) { const u = mk(FILLER, 'res'); z.res.push(u); }
    for (const nm of s.resCards || []) z.res.push(mk(nm, 'res'));
  }
  return st;
}
const go = (st, a) => { const r = apply(game, st, a); assert.ok(r.ok, `${JSON.stringify(a)}: ${r.error}`); enter(st); return st; };
const uid = (st, name, p) => { enter(st); const g = st.g; const zs = p === undefined ? [0, 1] : [p]; for (const q of zs) for (const k of ['ground', 'space', 'hand', 'disc', 'res', 'deck']) { const u = g.p[q][k].find(x => nameOf(x) === name); if (u !== undefined) return u; } const l = zs.map(q => g.p[q].lead).find(x => x !== undefined && nameOf(x) === name); if (l !== undefined) return l; throw new Error(`${name} not found`); };
const play = (st, name, extra = {}) => go(st, { t: 'play', seat: st.g.act, card: uid(st, name, st.g.act), ...extra });
const attack = (st, name, target) => go(st, { t: 'attack', seat: st.g.act, unit: uid(st, name, st.g.act), target: target === 'base' ? 'base' : String(uid(st, target, 1 - st.g.act)) });
/** Answer the question: by an option's label (regex or string), or its value. */
function ans(st, which) {
  const q = st.g.ask; assert.ok(q, `no question (wanted ${which})`);
  const o = q.opts.find(x => (which instanceof RegExp ? which.test(x.label) : x.v === which || x.label === which));
  assert.ok(o, `no option ${which} in "${q.prompt}": ${q.opts.map(x => x.label).join(' / ')}`);
  return go(st, { t: 'ans', seat: q.seat, v: o.v });
}
const ask = st => st.g.ask && st.g.ask.prompt;
const dmg = (st, name, p) => card(uid(st, name, p)).d;
/** End a test file: print the counts; a failure fails the run. */
export function done(label = '') {
  console.log(`${label ? label + ': ' : ''}${stats.passed} passed, ${stats.failed} failed`);
  if (stats.failed) process.exitCode = 1;
}
export { test, seats, id, FILLER, table, go, uid, play, attack, ans, ask, dmg };
