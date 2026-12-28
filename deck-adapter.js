/**
 * deck-adapter.js — Star Wars: Unlimited for the shared deck builder (../common/cards/lcg/deck-builder.js, which lists
 * what each entry means). The rules are data.js's deckProblems. The page's "Build a deck" button and DeckDefiner's Build
 * page both use it. A deck is data.js's { name, leader, base, deck: { id: copies }, leader2? (Twin Suns) }.
 */
import './rules.js';   // the card abilities register themselves, and deckProblems asks for them
import { CARDS } from './core.js';
import { SETS } from './cards-data.js';
import { DECK_TILES, INTRO, TS_TILES, copyLimit, deckFor, deckProblems, decodeDeck, encodeDeck, implemented, legalityProblems, parseSwuDb } from './data.js';
import { REAL_ART } from './art-list.js';
import { savedDecks } from '../common/cards/lcg/saved-decks.js?v=20261227';

export const MAX_SAVED = 30;
const saved = savedDecks('starWarsUnlimited', { valid: v => !!decodeDeck(v), max: MAX_SAVED });
const base = new URL('./', import.meta.url).href;

export const ASPECTS = { Vigilance: '#3f7fd0', Command: '#3d9a4e', Aggression: '#c8413a', Cunning: '#d8b43a', Heroism: '#e8e4d8', Villainy: '#2a2a2e' };
const TYPES = { leader: 'Leader', base: 'Base', unit: 'Unit', event: 'Event', upgrade: 'Upgrade' };
const full = d => d.n + (d.sub ? `, ${d.sub}` : '');

// A card printed again in a later set is the same card: the builder offers the first printing only, and reads the others as it.
const same = d => [d.t, full(d), d.cost, d.p, d.hp, d.asp.join('.'), d.text].join('|');
const first = new Map(), aliases = {};
const setAt = new Map(SETS.map(([k], i) => [k, i]));
const setOf = id => id.slice(0, id.indexOf('_'));
const all = Object.keys(CARDS).filter(id => TYPES[CARDS[id].t]).sort((a, b) => setAt.get(setOf(a)) - setAt.get(setOf(b)) || a.localeCompare(b));
for (const id of all) { const k = same(CARDS[id]); if (first.has(k)) aliases[id] = first.get(k); else first.set(k, id); }
const ids = all.filter(id => !aliases[id] && implemented(id));
const LEADERS = ids.filter(id => CARDS[id].t === 'leader'), BASES = ids.filter(id => CARDS[id].t === 'base');
const MAIN = ids.filter(id => ['unit', 'event', 'upgrade'].includes(CARDS[id].t));
const printed = new Map();   // the first printing → every set it is in
for (const id of all) { const k = aliases[id] || id; printed.set(k, [...(printed.get(k) || []), setOf(id)]); }
const TRAITS = [...new Set(MAIN.flatMap(id => CARDS[id].tr || []))].sort();

const kept = id => aliases[id] || id;
/** A deck with every card as its first printing. */
export function tidy(dk) {
  const deck = {};
  for (const [id, k] of Object.entries(dk.deck)) deck[kept(id)] = (deck[kept(id)] || 0) + k;
  return { ...dk, leader: kept(dk.leader), base: kept(dk.base), deck, ...(dk.leader2 ? { leader2: kept(dk.leader2) } : {}) };
}
const rulesOf = (dk, view) => ({ format: view ? view.format : dk.leader2 ? 'twinSuns' : 'eternal' });

/** Resources a card costs beyond its price: 2 for each aspect icon the deck's leaders and base do not cover. */
export function extraCost(dk, id) {
  const have = [dk.leader, dk.leader2, dk.base].flatMap(x => (CARDS[x] ? CARDS[x].asp || [] : []));
  let n = 0;
  for (const a of CARDS[id].asp || []) { const i = have.indexOf(a); if (i >= 0) have.splice(i, 1); else n += 2; }
  return n;
}

export const adapter = {
  game: 'starWarsUnlimited',
  title: 'Star Wars: Unlimited',
  base,
  saved,
  max: MAX_SAVED,
  aliases,
  encode: encodeDeck,
  decode: v => { const d = decodeDeck(v); return d && tidy(d); },
  blank: () => ({ name: 'My deck', leader: '', base: '', deck: {} }),
  problems(dk, view) {
    const out = [];
    if (!dk.leader) out.push('Choose a leader.');
    if (!dk.base) out.push('Choose a base.');
    return [...out, ...deckProblems(dk, rulesOf(dk, view)).filter(p => !/^The (leader|base) \(\)/.test(p))];
  },
  ready: dk => !deckProblems(dk, rulesOf(dk)).length,
  card(id) {
    const d = CARDS[id];
    if (!d) return null;
    const stats = d.t === 'base' ? `♥ ${d.hp}` : d.t === 'upgrade' ? `+${d.p || 0}/+${d.hp || 0}` : d.t === 'event' ? '' : `⚔ ${d.p} ♥ ${d.hp}`;
    return {
      name: d.n, sub: d.sub, type: TYPES[d.t] || d.t, unique: !!d.u && d.t !== 'leader', cost: d.t === 'base' || d.t === 'leader' ? undefined : d.cost,
      line: [stats, d.t === 'unit' && d.ar ? d.ar[0] : '', (d.tr || []).join(', ')].filter(Boolean).join(' · '),
      text: [d.text, d.epic && (d.epic.startsWith('Epic') ? d.epic : `Epic action: ${d.epic}`), d.back && `${d.epic ? 'Deployed as a unit' : 'Other side'}: ${d.back}`].filter(Boolean).join('\n'),
      art: REAL_ART.has(id) ? `${base}art/${id}.webp` : '', colors: (d.asp || []).map(a => ASPECTS[a]),
      link: `https://swudb.com/card/${id.replace('_', '/')}`,
    };
  },
  view: { format: 'premier' },
  viewOf: dk => ({ format: dk.leader2 ? 'twinSuns' : legalityProblems(dk, 'premier').length ? 'eternal' : 'premier' }),
  heads: (dk, view) => [{ name: 'format', label: 'Format', title: 'Premier: one leader, 50 or more cards, current sets only. Eternal: the same from any set. Twin Suns (three or four players): two leaders and 80 or more different cards.', options: [['premier', 'Premier'], ['eternal', 'Eternal (any set)'], ['twinSuns', 'Twin Suns']], value: view.format }],
  set(dk, view, name, value) {
    if (name !== 'format') return { dk, view };
    const { leader2, ...one } = dk;
    return { dk: value === 'twinSuns' || !leader2 ? dk : one, view: { ...view, format: value } };
  },
  tabs: (dk, view) => [
    { key: 'leader', title: 'Leader', pick: true, chosen: dk.leader, ids: LEADERS },
    ...(view.format === 'twinSuns' ? [{ key: 'leader2', title: 'Second leader', pick: true, chosen: dk.leader2, ids: LEADERS.filter(id => id !== dk.leader) }] : []),
    { key: 'base', title: 'Base', pick: true, chosen: dk.base, ids: BASES },
    { key: 'cards', title: 'Cards', ids: MAIN },
  ],
  pick: (dk, key, id) => ({ ...dk, [key]: id }),
  entries: dk => Object.entries(dk.deck),
  why(dk, id, view) {
    const d = CARDS[id];
    if (!d) return 'Not in this version';
    const most = copyLimit(full(d), rulesOf(dk, view));
    let have = 0;
    for (const [x, k] of Object.entries(dk.deck)) if (CARDS[x] && full(CARDS[x]) === full(d)) have += k;
    return have >= most ? `At most ${most} cop${most === 1 ? 'y' : 'ies'} of ${full(d)}` : '';
  },
  add: (dk, id) => ({ ...dk, deck: { ...dk.deck, [id]: (dk.deck[id] || 0) + 1 } }),
  sub(dk, id) {
    if (!dk.deck[id]) return dk;
    const { [id]: k, ...rest } = dk.deck;
    return { ...dk, deck: k > 1 ? { ...rest, [id]: k - 1 } : rest };
  },
  orderOf: ['Ground units', 'Space units', 'Upgrades', 'Events'],
  order(id) { const d = CARDS[id]; return d.t === 'unit' ? (d.ar && d.ar[0] === 'space' ? 'Space units' : 'Ground units') : d.t === 'upgrade' ? 'Upgrades' : d.t === 'event' ? 'Events' : 'Cannot go in the deck'; },
  filters: dk => [
    { key: 'asp', label: 'Aspect', title: 'Your leader and base: cards with no aspect penalty (+2 for each icon they do not cover)', value: 'mine', options: [['mine', 'My leader and base'], ...Object.keys(ASPECTS).map(a => [a, a]), ['none', 'No aspect']],
      test: (id, v) => (v === 'mine' ? !dk.leader || !dk.base || !extraCost(dk, id) : v === 'none' ? !CARDS[id].asp.length : CARDS[id].asp.includes(v)) },
    { key: 'type', label: 'Type', title: 'What kind of card', options: [['ground', 'Ground units'], ['space', 'Space units'], ['upgrade', 'Upgrades'], ['event', 'Events']], test: (id, v) => { const d = CARDS[id]; return v === d.t || (d.t === 'unit' && !!d.ar && d.ar.includes(v)); } },
    { key: 'cost', label: 'Cost', title: 'The printed cost', options: [0, 1, 2, 3, 4, 5, 6].map(n => [String(n), String(n)]).concat([['7', '7 or more']]), test: (id, v) => (v === '7' ? CARDS[id].cost >= 7 : CARDS[id].cost === Number(v)) },
    { key: 'trait', label: 'Trait', title: 'Cards with this trait', options: TRAITS.map(t => [t, t]), test: (id, v) => (CARDS[id].tr || []).includes(v) },
    { key: 'set', label: 'Set', title: 'Cards printed in this set', options: SETS.map(([k, n]) => [k, n]), test: (id, v) => printed.get(id).includes(v) },
  ],
  summary: dk => [dk.leader, dk.leader2, dk.base].filter(x => CARDS[x]).map(x => CARDS[x].n).join(' · '),
  rules: (dk, view) => (view.format === 'twinSuns'
    ? 'Twin Suns: two different leaders (not Heroism with Villainy), one base, at least 80 cards, one copy of each.'
    : `${view.format === 'eternal' ? 'Eternal (cards from any set)' : 'Premier (current sets, no suspended cards)'}: one leader, one base, at least 50 cards, at most 3 copies of each. A card costs 2 more for each aspect icon your leader and base do not cover.`),
  starts: [...DECK_TILES, ...TS_TILES].filter(t => !INTRO[t.value]).map(t => [t.value, t.title]),   // a 30-card intro deck is no start for a built one
  start: v => { const d = deckFor(v), t = [...DECK_TILES, ...TS_TILES].find(x => x.value === v); return tidy({ name: t.title.replace(/^[^:]*: /, '').slice(0, 40), leader: d.leader, base: d.base, deck: { ...d.deck }, ...(d.leader2 ? { leader2: d.leader2 } : {}) }); },
  importHelp: 'Paste a list like the one below, or the JSON a deck on swudb.com gives (Export → JSON).',
  async parse(text) {
    if (!/^\s*\{/.test(text)) return null;
    // every other printing (promos, Hyperspace, Showcase) is 140 KB, so it loads only when a deck is imported
    let printings = {};
    try { ({ PRINTINGS: printings } = await import('./printings.js')); } catch { /* ids are read as written */ }
    const d = parseSwuDb(text, printings);
    return d.error ? d : { deck: tidy({ ...d, name: d.name.slice(0, 40) }) };
  },
  playUrl: (v, dk) => `${base}?${dk.leader2 ? `format=twinSuns&ts0=${encodeURIComponent(v)}&bots=medium,medium` : `deck0=${encodeURIComponent(v)}&bots=medium`}`,
};
export default adapter;
