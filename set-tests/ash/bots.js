/**
 * ash/bots.js — bot games with random Ashes of the Empire decks (see ../ash-test.js). GAMES is the number `npm test`
 * plays; the stress run raised it to play a few hundred.
 */
import assert from 'node:assert/strict';
import game from '../../rules.js';
import { newMatch, botAction } from '../../../common/board/engine.js';
import { CARDS } from '../../core.js';
import { implemented, encodeDeck } from '../../data.js';
import { test, go } from '../../test-kit.js';

const GAMES = 10;
const ASH = Object.values(CARDS).filter(d => /^ASH_\d+$/.test(d.id));
/** A 50-card deck of random ASH cards (up to 3 copies each), a random ASH leader and base. */
function randomDeck(seed) {
  let s = seed;
  const r = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const pool = ASH.filter(d => ['unit', 'event', 'upgrade'].includes(d.t) && implemented(d.id));
  const leaders = ASH.filter(d => d.t === 'leader'), bases = ASH.filter(d => d.t === 'base');
  const deck = {};
  let n = 0;
  while (n < 50) { const d = pool[Math.floor(r() * pool.length)]; if ((deck[d.id] || 0) < 3) { deck[d.id] = (deck[d.id] || 0) + 1; n++; } }
  return encodeDeck({ name: 'ASH', leader: leaders[Math.floor(r() * leaders.length)].id, base: bases[Math.floor(r() * bases.length)].id, deck });
}

test(`bot games with random Ashes of the Empire decks finish without errors (${GAMES})`, () => {
  for (let s = 0; s < GAMES; s++) {
    const seed = 8100 + s;
    const st = newMatch(game, { seats: [{ name: 'A', isBot: true, level: s % 3 ? 'medium' : 'easy' }, { name: 'B', isBot: true, level: 'medium' }], seed, options: { deck0: randomDeck(17 * s + 3), deck1: randomDeck(17 * s + 9) } });
    let k = 0;
    try {
      while (!st.over && k < 6000) {
        const mv = game.toMove(st); const seat = Array.isArray(mv) ? mv[0] : mv;
        const a = botAction(game, st, seat, (...m) => { throw new Error(m.join(' ')); });
        assert.ok(a, `no move at ply ${st.ply}`);
        go(st, a); k++;
      }
    } catch (e) { e.message = `seed ${seed}: ${e.message}\n  log: ${st.log.slice(-12).join('\n       ')}`; throw e; }
    assert.ok(st.over, `seed ${seed} did not finish`);
  }
});
