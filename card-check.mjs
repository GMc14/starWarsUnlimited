/** card-check.mjs: plays every card and every lobby choice (deck, format) and reports whatever breaks. Run: node card-check.mjs (options: ../common/cards/lcg/tools/card-check.mjs) */
import { config } from './starWarsUnlimited.js';
import { CARDS } from './cards-data.js';
import { cardCheck } from '../common/cards/lcg/tools/card-check.mjs';

const type = c => (['unit', 'event', 'upgrade'].includes(c.t) ? 'deck' : c.t === 'leader' || c.t === 'base' ? c.t : null);   // tokens are made by the rules
await cardCheck({
  url: import.meta.url, config, cards: CARDS, typeOf: type,
  slots: st => {
    const out = st.g.p.flatMap(z => [z.lead, z.base, ...z.hand]), decks = st.g.p.map(z => z.deck);
    for (let i = 1; decks.some(d => d.length >= i); i++) for (const d of decks) if (d.length >= i) out.push(d[d.length - i]);
    return out.map(u => [u, st.g.c[u].id]);
  },
  put: (st, u, id) => { st.g.c[u].id = id; },
  used: (st, u) => ['ground', 'space', 'up', 'lead', 'base'].includes(st.g.c[u].z),
  prepare: st => { if (!st.g.ask) for (const z of st.g.p) for (const u of z.res) st.g.c[u].x = false; },   // resources stay ready
});
