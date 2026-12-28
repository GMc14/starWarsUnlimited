/** card-check.mjs: plays every card and every lobby choice (deck, format) and reports whatever breaks. Run: node card-check.mjs (options: ../common/cards/lcg/tools/card-check.mjs) */
import { config } from './starWarsUnlimited.js';
import { CARDS } from './cards-data.js';
import { cardCheck } from '../common/cards/lcg/tools/card-check.mjs';

const type = c => (['unit', 'event', 'upgrade'].includes(c.t) ? 'deck' : c.t === 'leader' || c.t === 'base' ? c.t : null);   // tokens are made by the rules
await cardCheck({
  url: import.meta.url, config, cards: CARDS, typeOf: type,
  slots: st => {
    const { P, code } = st.g, out = P.flatMap(z => [z.lead, z.base, ...z.hand]), decks = P.map(z => z.deck);
    for (let i = 1; decks.some(d => d.length >= i); i++) for (const d of decks) if (d.length >= i) out.push(d[d.length - i]);
    return out.map(u => [u, code[u]]);
  },
  put: (st, u, id) => { st.g.code[u] = id; },
  used: (st, u) => !!st.g.cs[u] && ['ground', 'space', 'up', 'lead', 'base'].includes(st.g.cs[u].z),
  prepare: st => { if (!st.g.ask) for (const z of st.g.P) for (const u of z.res) if (st.g.cs[u]) st.g.cs[u].x = 0; },   // resources stay ready
});
