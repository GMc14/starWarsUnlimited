/**
 * formats.js — the formats that start before the game does: booster draft and sealed (Comprehensive Rules 10) and
 * the Trilogy match (CR 9.3). Both run inside the game's first move, one question at a time (core.js ask1), so every
 * pick is a saved move like any other. What a booster holds beyond the published slots is a guess (data.js GUESSES).
 */
import { CARDS, ask1, say, rnd } from './core.js';
import { DECKS, SAMPLE_KEYS, PREMIER_KEYS, deckName, decodeDeck } from './data.js';
import { newDraft, draftDone, draftSeats, draftChoices, draftChoose, draftHands } from '../common/cards/draft/rules.js';

/** The sets sold in draftable boosters, newest first (not Intro Battle: Hoth, Twin Suns 2026 or Icons 2027). */
export const LIMITED_SETS = ['HMW', 'ASH', 'LAW', 'SEC', 'LOF', 'JTL', 'TWI', 'SHD', 'SOR'];
export const SEALED_PACKS = 6, DECK_MIN = 30;
/** Booster odds. Legendary: the published "about 1 in 8" (to Twilight) and "1 in 5" (after); the rest are guesses. */
export const ODDS = { legendary: set => (['SOR', 'SHD', 'TWI'].includes(set) ? 1 / 8 : 1 / 5), rareLeader: 1 / 6, foil: { Common: 0.7, Uncommon: 0.2, Rare: 0.08, Legendary: 0.02 } };

const pools = {};
/** A set's cards by slot and rarity (Special cards come from fixed products, not boosters). */
export function setPool(set) {
  if (pools[set]) return pools[set];
  const out = { leader: {}, base: {}, card: {} };
  for (const d of Object.values(CARDS)) {
    if (!d.id.startsWith(`${set}_`) || d.rar === 'Special') continue;
    const slot = d.t === 'leader' ? 'leader' : d.t === 'base' ? 'base' : ['unit', 'event', 'upgrade'].includes(d.t) ? 'card' : null;
    if (slot) (out[slot][d.rar] ||= []).push(d.id);
  }
  return (pools[set] = out);
}
export const commonBases = set => setPool(set).base.Common || [];

/** One booster: { leader, base, cards: 14 } (9 commons, 3 uncommons, 1 rare or legendary, 1 foil). r: () => [0, 1). */
export function openBooster(set, r) {
  const P = setPool(set);
  const one = list => list[Math.floor(r() * list.length)];
  const some = (list, n) => { const left = list.slice(), out = []; while (out.length < n && left.length) out.push(left.splice(Math.floor(r() * left.length), 1)[0]); return out; };
  const leader = one(r() < ODDS.rareLeader ? P.leader.Rare : P.leader.Common);
  // to A Lawless Time a rare base can take the rare slot
  const rare = r() < ODDS.legendary(set) && P.card.Legendary ? one(P.card.Legendary) : one([...P.card.Rare, ...(P.base.Rare || [])]);
  let x = r(), kind = 'Common';
  for (const [k, w] of Object.entries(ODDS.foil)) { if (x < w) { kind = k; break; } x -= w; }
  const foil = one(P.card[kind] || P.card.Common);
  return { leader, base: one(P.base.Common), cards: [...some(P.card.Common, 9), ...some(P.card.Uncommon, 3), rare, foil] };
}

const nameOfId = id => CARDS[id].n + (CARDS[id].sub ? `, ${CARDS[id].sub}` : '');
const idOpts = ids => ids.map((id, i) => ({ v: `k${i}`, id, label: nameOfId(id) }));
const at = v => Number(v.slice(1));
const who = (st, p) => st.seats[p].name;

/** Run a pick-and-pass draft, asking each seat in turn; kept(seat, id) records each pick. */
function runDraft(st, d, title, kept) {
  while (!draftDone(d)) {
    for (const s of draftSeats(d)) {
      const cands = draftChoices(d, s);
      const v = ask1(st, s, `${title}, pick ${d.step + 1}: take one card`, idOpts(cands), { hint: 'draft' });
      const id = cands[at(v)];
      kept(s, id);
      draftChoose(d, s, [id]);
    }
  }
}

/** Seat s builds a deck from its pool: its leader, its base, then 30 or more cards, one tap each. */
function build(st, s) {
  const g = st.g, pre = g.pre, pool = pre.pools[s];
  const leader = pool.leaders[at(ask1(st, s, 'Build your deck: choose your leader', idOpts(pool.leaders), { hint: 'leader' }))];
  const b = pre.build[s] = { leader };
  const bases = [...new Set([...pool.cards.filter(id => CARDS[id].t === 'base'), ...commonBases(pre.set)])];
  b.base = bases[at(ask1(st, s, 'Build your deck: choose your base', idOpts(bases), { hint: 'base' }))];
  b.cards = pool.cards.filter(id => CARDS[id].t !== 'base');
  b.on = b.cards.map(() => 0);
  const icons = [...CARDS[b.leader].asp, ...CARDS[b.base].asp];
  for (;;) {
    const n = b.on.reduce((a, x) => a + x, 0);
    const opts = [...idOpts(b.cards).map((o, i) => ({ ...o, on: b.on[i] })),
      { v: 'mine', label: 'Add every card of my aspects' }, { v: 'clear', label: 'Empty the deck' },
      ...(n >= DECK_MIN ? [{ v: 'done', label: `Play with these ${n} cards` }] : [])];
    const v = ask1(st, s, `Build your deck: tap cards to add or remove them (${n} chosen, at least ${DECK_MIN})`, opts, { hint: 'build' });
    if (v === 'done') break;
    if (v === 'clear') b.on.fill(0);
    else if (v === 'mine') b.cards.forEach((id, i) => { if (uncovered(CARDS[id].asp, icons) === 0) b.on[i] = 1; });
    else b.on[at(v)] ^= 1;
  }
  const deck = {};
  b.cards.forEach((id, i) => { if (b.on[i]) deck[id] = (deck[id] || 0) + 1; });
  return { leader: b.leader, base: b.base, deck };
}
/** How many of a card's aspect icons these icons do not cover (+2 cost each). */
export function uncovered(asp, icons) {
  const left = icons.slice();
  let n = 0;
  for (const a of asp) { const i = left.indexOf(a); if (i < 0) n++; else left.splice(i, 1); }
  return n;
}

/** Draft or sealed (g.pre: { mode, set }): open the packs, draft if drafting, then every seat builds. Returns a deck per seat. */
export function limited(st) {
  const g = st.g, pre = g.pre, n = g.P.length, seats = [...Array(n).keys()], r = () => rnd(st);
  pre.pools = seats.map(() => ({ leaders: [], cards: [] }));
  pre.build = seats.map(() => null);
  if (pre.mode === 'sealed') {
    for (const s of seats) for (let k = 0; k < SEALED_PACKS; k++) {
      const b = openBooster(pre.set, r);
      pre.pools[s].leaders.push(b.leader);
      pre.pools[s].cards.push(...b.cards, b.base);
    }
    say(st, `Each player opens ${SEALED_PACKS} ${pre.set} booster packs`);
  } else {
    const packs = [0, 1, 2].map(() => seats.map(() => openBooster(pre.set, r)));
    // the leader draft (CR 10.3): one leader from each of your packs, take one and pass right, twice; keep the last
    const lead = newDraft(seats.map(s => packs.map(round => round[s].leader)), { dir: -1, picks: [1, 1] });
    runDraft(st, lead, 'Leader draft', (s, id) => pre.pools[s].leaders.push(id));
    draftHands(lead).forEach((h, s) => { pre.pools[s].leaders = h; say(st, `${who(st, s)} drafted ${h.map(id => CARDS[id].n).join(', ')}`); });
    // three packs of 14: pass left, right, left
    packs.forEach((round, k) => runDraft(st, newDraft(round.map(b => b.cards), { dir: k === 1 ? -1 : 1 }), `Pack ${k + 1} of 3 (passing ${k === 1 ? 'right' : 'left'})`, (s, id) => pre.pools[s].cards.push(id)));
  }
  return seats.map(s => { const d = build(st, s); say(st, `${who(st, s)} has built a deck of ${Object.values(d.deck).reduce((a, x) => a + x, 0)} cards`); return d; });
}

// ---------- Trilogy (CR 9.3) ----------
const deckOf = v => DECKS[v] || decodeDeck(v);
const cardKey = id => `${CARDS[id].t}|${CARDS[id].n}|${CARDS[id].sub || ''}`;
/** Three decks may not hold, all together, more than one copy of a leader or base or three of any other card. */
export function trioProblems(specs) {
  const n = new Map();
  for (const v of specs) {
    const d = deckOf(v);
    if (!d) continue;
    for (const [id, k] of [[d.leader, 1], [d.base, 1], ...Object.entries(d.deck)]) {
      const c = n.get(cardKey(id)) || { id, n: 0 };
      c.n += k;
      n.set(cardKey(id), c);
    }
  }
  return [...n.values()].filter(c => c.n > (['leader', 'base'].includes(CARDS[c.id].t) ? 1 : 3)).map(c => `${c.n} copies of ${nameOfId(c.id)}`);
}
const deckLabel = v => { const d = deckOf(v); return `${deckName(v)} (${CARDS[d.leader].n}, ${CARDS[d.base].n})`; };
const deckOpts = (specs, list) => list.map(i => ({ v: `d${i}`, id: deckOf(specs[i]).leader, label: deckLabel(specs[i]) }));
/** The decks of seat p not banned and not already used to win. */
export const deckLeft = (tri, p) => [0, 1, 2].filter(i => i !== tri.banned[p] && !tri.out[p].includes(i));

/** Before game 1: clashing decks are replaced, each player bans one opposing deck, then both pick. Secrets stay local until both are in. */
export function trilogyStart(st) {
  const g = st.g, tri = g.tri, all = g.premier ? PREMIER_KEYS : SAMPLE_KEYS.filter(k => !DECKS[k].min);   // Trilogy is constructed: no 30-card intro deck
  for (const p of [0, 1]) for (let i = 1; i < 3; i++) {
    const before = tri.decks[p].slice(0, i);
    const clash = trioProblems([...before, tri.decks[p][i]]);
    if (!clash.length) continue;
    const free = all.filter(k => !trioProblems([...before, k]).length);
    const v = ask1(st, p, `Your deck ${i + 1} cannot go with the others (${clash[0]}${clash.length > 1 ? ', …' : ''}): choose another`, free.map(k => ({ v: k, id: DECKS[k].leader, label: deckLabel(k) })), { hint: 'any' });
    tri.decks[p][i] = v;
  }
  const ban = [0, 1].map(p => at(ask1(st, p, `Trilogy: ban one of ${who(st, 1 - p)}'s decks (secret until both have chosen)`, deckOpts(tri.decks[1 - p], [0, 1, 2]), { hint: 'any' })));
  tri.banned = [ban[1], ban[0]];
  for (const p of [0, 1]) say(st, `${who(st, p)} bans ${deckLabel(tri.decks[1 - p][ban[p]])}`);
  const cur = [0, 1].map(p => at(ask1(st, p, 'Trilogy: choose your deck for game 1 (secret until both have chosen)', deckOpts(tri.decks[p], deckLeft(tri, p)), { hint: 'any' })));
  tri.cur = cur;
  tri.game = 1;
  for (const p of [0, 1]) say(st, `${who(st, p)} plays ${deckLabel(tri.decks[p][cur[p]])}`);
}
