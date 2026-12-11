/**
 * hmw/bots.js — bot games with random Homeworlds decks (see ../hmw-test.js). GAMES is the number `npm test` plays;
 * the stress run raised it to play a few hundred.
 */
import assert from 'node:assert/strict';
import game from '../../rules.js';
import { newMatch, botAction } from '../../../common/board/engine.js';
import { CARDS } from '../../core.js';
import { implemented, encodeDeck } from '../../data.js';
import { test, go } from '../../test-kit.js';

const GAMES = 10;
const HMW = Object.values(CARDS).filter(d => /^HMW_\d+$/.test(d.id));
/** A 50-card deck of random HMW cards (up to 3 copies each), a random HMW leader and base. */
function randomDeck(seed) {
  let s = seed;
  const r = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const pool = HMW.filter(d => ['unit', 'event', 'upgrade'].includes(d.t) && implemented(d.id));
  const leaders = HMW.filter(d => d.t === 'leader' && implemented(d.id)), bases = HMW.filter(d => d.t === 'base');
  const deck = {};
  let n = 0;
  while (n < 50) { const d = pool[Math.floor(r() * pool.length)]; if ((deck[d.id] || 0) < 3) { deck[d.id] = (deck[d.id] || 0) + 1; n++; } }
  return encodeDeck({ name: 'HMW', leader: leaders[Math.floor(r() * leaders.length)].id, base: bases[Math.floor(r() * bases.length)].id, deck });
}

test(`bot games with random Homeworlds decks finish without errors (${GAMES})`, () => {
  for (let s = 0; s < GAMES; s++) {
    const seed = 9300 + s;
    const st = newMatch(game, { seats: [{ name: 'A', isBot: true, level: s % 3 ? 'medium' : 'easy' }, { name: 'B', isBot: true, level: 'medium' }], seed, options: { deck0: randomDeck(19 * s + 3), deck1: randomDeck(19 * s + 11) } });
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
