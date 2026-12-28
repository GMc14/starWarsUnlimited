/**
 * bot.js — the bots: rules of thumb, no search. Keep the opening hand, resource the cards the deck can spare, play
 * the most expensive card it can afford, deploy the leader as soon as it can, attack a unit it can defeat (or one
 * that would trade well), else the base, use action abilities, and aim every "deal damage" at the opponent's best
 * unit and every "give" at its own. Easy answers at random. No tuning yet: win rates are reported as information.
 */
import { card, data, ctrlOf, other, P, units, power, remaining, costOfCard, isLeader, isUnit, hasKw, readyRes, resources, leadersHome, CARDS } from './core.js';
import { legalOf } from './rules.js';
import { uncovered, DECK_MIN } from './formats.js';

const RARITY = { Legendary: 5, Rare: 3.5, Uncommon: 2.2, Common: 1, Special: 2 };
/** Draft, sealed and deck building: rarity, units and the aspects already chosen. */
function limitedAnswer(st, seat, q) {
  const CARD = id => CARDS[id];
  const pool = st.g.pre.pools[seat], b = st.g.pre.build[seat];
  const icons = b && b.base ? [...CARD(b.leader).asp, ...CARD(b.base).asp] : pool.leaders.length ? [...CARD(pool.leaders[0]).asp, ...CARD(pool.leaders[0]).asp.slice(0, 1)] : null;
  const worth = id => RARITY[CARD(id).rar] + (CARD(id).t === 'unit' ? 1.5 : 0) - (icons ? 3 * uncovered(CARD(id).asp, icons) : 0) - (CARD(id).t === 'base' ? 10 : 0) - Math.max(0, (CARD(id).cost || 0) - 5) * 0.4;
  const best = (list, f) => list.slice().sort((x, y) => f(y) - f(x))[0];
  const covered = asp => pool.cards.filter(id => uncovered(CARD(id).asp, asp) === 0).length;
  if (q.hint === 'draft') return best(q.opts, o => worth(o.id)).v;
  if (q.hint === 'leader') return best(q.opts, o => covered([...CARD(o.id).asp, 'Vigilance', 'Command', 'Aggression', 'Cunning'])).v;
  if (q.hint === 'base') return best(q.opts, o => covered([...CARD(b.leader).asp, ...CARD(o.id).asp])).v;
  const cards = q.opts.filter(o => o.id);
  const want = new Set(cards.slice().sort((x, y) => worth(y.id) - worth(x.id)).slice(0, DECK_MIN).map(o => o.v));
  const off = cards.find(o => !o.on === want.has(o.v));
  return off ? off.v : 'done';
}

const pickR = (list, rng) => list[Math.floor(rng() * list.length)];
const uidOf = v => (typeof v === 'string' && /^c\d+$/.test(v) ? Number(v.slice(1)) : typeof v === 'string' && /^up\d+$/.test(v) ? Number(v.slice(2)) : -1);
const value = (st, u) => (u < 0 ? 0 : costOfCard(st, u) * 2 + (isUnit(st, u) ? power(st, u) + Math.max(0, remaining(st, u)) : 0) + (isLeader(st, u) ? 6 : 0));

/** The bot's answer to the question g.ask. */
function answer(st, seat, rng, level) {
  const q = st.g.ask;
  if (st.g.pre) return limitedAnswer(st, seat, q);
  const opts = q.opts.filter(o => o.v !== 'none');
  const hasNone = q.opts.some(o => o.v === 'none');
  if (level === 'easy') return pickR(q.opts, rng).v;
  if (q.k === 'yn') {
    if (/Put .* on the bottom/.test(q.prompt)) return 'n';
    if (/Discard your hand and draw 3/.test(q.prompt)) return P(st, seat).hand.length <= 2 ? 'y' : 'n';
    if (/I Am Your Father/.test(q.prompt)) { return 'y'; }
    return 'y';
  }
  const mine = o => { if (o.base !== undefined) return o.base === seat; if (/^b\d$/.test(o.v)) return Number(o.v.slice(1)) === seat; const u = uidOf(o.v); return u >= 0 ? ctrlOf(st, u) === seat : o.v === `p${seat}`; };
  const by = f => opts.slice().sort((a, b) => f(b) - f(a));
  const h = q.hint || 'any';
  let best;
  if (h === 'foe') {
    best = by(o => (mine(o) ? -1000 : 1000) + (/^b\d$/.test(o.v) ? 5 : value(st, uidOf(o.v))))[0];
    if (best && mine(best) && hasNone) return 'none';
  } else if (h === 'ally' || h === 'heal') {
    best = by(o => (mine(o) ? 1000 : -1000) + (h === 'heal' && uidOf(o.v) >= 0 && card(st, uidOf(o.v)) ? card(st, uidOf(o.v)).d * 3 : 0) + value(st, uidOf(o.v)) + (/^b\d$/.test(o.v) ? 20 : 0))[0];
    if (best && !mine(best) && hasNone) return 'none';
  } else if (h === 'sac' || h === 'worst' || h === 'res') {
    best = by(o => (mine(o) || h !== 'sac' ? 0 : -1000) - value(st, uidOf(o.v)))[0];
  } else if (h === 'best' || h === 'play' || h === 'own') {
    best = by(o => value(st, uidOf(o.v)))[0];
  } else if (h === 'num') {
    best = by(o => Number(o.v.slice(1)))[0];
  } else if (h === 'opp') best = opts.find(o => o.v === `p${other(st, seat)}`);
  else if (h === 'me') best = opts.find(o => o.v === `p${seat}`);
  else if (h === 'order') best = opts[0];   // triggers that fired together: the order they were listed in
  return (best || pickR(opts.length ? opts : q.opts, rng)).v;
}

/** How good an attack looks: defeating a unit and surviving is best, the base next. */
function attackScore(st, seat, a) {
  const u = a.unit;
  if (a.target === 'base' || /^b\d$/.test(a.target)) return 10 + power(st, u) * 2;
  const t = Number(a.target);
  const kills = power(st, u) >= remaining(st, t) && !card(st, t).sh;
  const dies = power(st, t) >= remaining(st, u) && !card(st, u).sh && !hasKw(st, u, 'first');
  if (kills && !dies) return 40 + value(st, t);
  if (kills && dies) return value(st, t) > value(st, u) ? 20 + value(st, t) - value(st, u) : -1;
  if (!dies && power(st, u) > 0) return 5;
  return -1;
}

export function botMove(st, seat, rng, level = 'medium') {
  const g = st.g;
  if (g.ask) return { t: 'ans', seat, v: answer(st, seat, rng, level) };
  if (g.step === 'between') { const all = legalOf(st, seat); return all.length ? pickR(all, rng) : null; }
  const legal = legalOf(st, seat);
  if (!legal.length) return null;
  if (level === 'easy') return pickR(legal, rng);
  if (g.step === 'mull') return legal.find(a => !a.yes);
  if (g.step === 'res' || g.step === 'rres') {
    const hand = P(st, seat).hand.slice().sort((a, b) => costOfCard(st, b) - costOfCard(st, a));
    if (g.step === 'rres' && resources(st, seat) >= 8) return { t: 'res', seat };
    // resource the card hardest to afford soon, keeping cheap units to play
    const r = resources(st, seat) + 2;
    const c = hand.find(u => costOfCard(st, u) > r + 2) ?? hand[hand.length - 1];
    return c === undefined ? legal[0] : { t: 'res', seat, card: c };
  }
  const plays = legal.filter(a => a.t === 'play');
  const deploy = legal.find(a => a.t === 'ability' && /:e$/.test(a.id) && leadersHome(st, seat).includes(Number(a.id.split(':')[0])));
  if (deploy) return deploy;
  if (plays.length) {
    const ranked = plays.slice().sort((a, b) => costOfCard(st, b.card) - costOfCard(st, a.card) + (b.to !== undefined && ctrlOf(st, b.to) === seat ? 0.5 : 0) - (a.to !== undefined && ctrlOf(st, a.to) === seat ? 0.5 : 0));
    const best = ranked.find(a => data(st, a.card).t !== 'upgrade' || ctrlOf(st, a.to) === seat) || null;
    if (best && (data(st, best.card).t === 'unit' || rng() < 0.7)) return best;
  }
  const attacks = legal.filter(a => a.t === 'attack').map(a => [a, attackScore(st, seat, a)]).filter(x => x[1] >= 0).sort((a, b) => b[1] - a[1]);
  if (attacks.length) return attacks[0][0];
  const abil = legal.filter(a => a.t === 'ability' && !/:e$/.test(a.id));
  if (abil.length && rng() < 0.6) return pickR(abil, rng);
  const base = legal.find(a => a.t === 'ability' && /:e$/.test(a.id));
  if (base && rng() < 0.3) return base;
  if (plays.length) { const p = plays.find(a => data(st, a.card).t !== 'upgrade' || ctrlOf(st, a.to) === seat); if (p) return p; }
  const init = legal.find(a => a.t === 'init');
  if (init && g.init !== seat) return init;
  // Twin Suns: nothing better to do, so take a counter (the initiative if it is someone else's, then blast, then plan)
  const ctr = ['init', 'blast', 'plan'].map(c => legal.find(a => a.t === 'counter' && a.c === c)).filter(Boolean);
  if (ctr.length) return ctr.find(a => a.c !== 'init' || g.init !== seat) || ctr[0];
  return legal.find(a => a.t === 'pass');
}
