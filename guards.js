/**
 * guards.js — every card's own code, guarded (../common/cards/lcg/safety.js): a card that throws is left out of the move,
 * or switched off, and the game goes on. rules.js calls guardCards() once, after every card is registered.
 */
import { REG, DELAYED, GRANTS, lcg, idOf, zoneOf } from './core.js';
import { guard, guardSpec } from '../common/cards/lcg/safety.js?v=20261228';

/** The library reads the match through its view (core.js lcg); giveSelf's functions are given cards, not the match. */
const view = st => (st && st.g ? lcg(st) : null);
// what an ability's function answers when it is left out, by its name (cards.js has the shape). Effects fail for one
// move, the rest (values, conditions) for good, and answer undefined unless named here
const EFFECTS = ['run', 'played', 'defeated', 'attack', 'defend', 'combat', 'completes', 'defeats', 'event', 'epic', 'deployed', 'onAttach', 'onDetach', 'upDefeated', 'preEnter', 'onDraw', 'onDiscard', 'wouldDefeat', 'captureInstead', 'againWD', 'againOA', 'basePrevent'];
const SPEC = {
  ...Object.fromEntries(EFFECTS.map(k => [k, { once: true }])),
  costMod: { neutral: 0 }, costSelf: { neutral: 0 }, prevent: { neutral: 0 }, max: { neutral: 0 }, ownTraits: { neutral: [] },
  moreDamage: { neutral: (st, s, u, n) => n }, lessDamage: { neutral: (st, s, u, n) => n }, giveAction: { neutral: [] },
};

/** "Gains: Action …" (giveAction) makes its entries when asked: their functions are guarded as they come. */
const given = new Set();   // cards may share an ability's object
function guardGiven(a, key, card) {
  if (given.has(a)) return;
  given.add(a);
  for (const [k, v] of Object.entries(a)) {
    if (k === 'giveAction') a[k] = (...x) => (v(...x) || []).map((e, i) => guardSpec({ ...e }, { key: `${key}.${k}.${i}`, card, view }, SPEC));
    else if (v && typeof v === 'object') guardGiven(v, `${key}.${k}`, card);
  }
}
export function guardCards() {
  for (const [id, a] of Object.entries(REG.abil)) { guardGiven(a, `abil.${id}`, id); guardSpec(a, { key: `abil.${id}`, card: id, view }, SPEC); }
  for (const [n, d] of Object.entries(DELAYED)) guardSpec(d, { key: `DELAYED.${n}`, view }, SPEC);
  for (const [n, fn] of Object.entries(REG.delayed)) REG.delayed[n] = guard(fn, { key: `delayed.${n}`, once: true, view });
  for (const [n, g] of Object.entries(GRANTS)) { if (typeof g === 'function') GRANTS[n] = guard(g, { key: `GRANTS.${n}`, once: true, view }); else guardSpec(g, { key: `GRANTS.${n}`, view }, SPEC); }
}

/** Has every player seen a card of this id: on the table face up, or in a discard pile? */
export function faceUpSomewhere(st, id) {
  const is = u => idOf(st, Number(u)) === id;
  return Object.keys(st.g.cs).some(u => is(u) && zoneOf(st, Number(u)) !== 'res') || st.g.P.some(z => z.disc.some(is));
}
