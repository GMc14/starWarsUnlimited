// Premier rotation and suspensions, Eternal, and the Premier card pool's lobby rows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import rules from './rules.js';
import { CARDS, idOf } from './core.js';
import { DECK_TILES, LEGALITY, PREMIER_KEYS, deckFor, deckProblems, encodeDeck, legalityProblems } from './data.js';
import { apply, botAction, newMatch } from '../common/board/engine.js';

const uses = (leader, base, id, more = {}) => ({ name: 't', leader, base, deck: { [id]: 1, ...more } });
const legal = deckFor('spotLawLeia');

test('the table names real sets and cards', () => {
  for (const id of [...LEGALITY.suspended.premier, ...LEGALITY.suspended.eternal]) assert.ok(CARDS[id], id);
  for (const s of LEGALITY.premierSets) assert.ok(Object.keys(CARDS).some(id => id.startsWith(s + '_')), s);
});
test('rotated cards are Eternal only', () => {
  const luke = deckFor('luke');
  assert.match(legalityProblems(luke, 'premier').join(), /Not Premier-legal/);
  assert.deepEqual(deckProblems(luke), []);
  assert.deepEqual(deckProblems(legal, { format: 'premier' }), []);
});
test('a reprint in a current set makes the older printing legal', () => {
  assert.deepEqual(legalityProblems(uses(legal.leader, legal.base, 'SOR_033'), 'premier'), []);   // Death Trooper, again in SEC
});
test('suspensions: Premier\'s and Eternal\'s are separate', () => {
  const chimaera = uses(legal.leader, legal.base, 'ASH_052');
  assert.match(legalityProblems(chimaera, 'premier').join(), /suspended in Premier/);
  assert.deepEqual(legalityProblems(chimaera), []);
  const vault = uses(legal.leader, 'JTL_024', 'ASH_052');
  assert.match(legalityProblems(vault).join(), /Data Vault, Scarif is suspended in Eternal/);
  assert.match(legalityProblems(vault, 'twinSuns').join(), /suspended in Twin Suns/);
});
test('the Premier pool deals only legal decks, and replaces an illegal one', () => {
  assert.ok(PREMIER_KEYS.length >= 8 && !PREMIER_KEYS.includes('luke'));
  const st = newMatch(rules, { seats: [{ name: 'A' }, { name: 'B' }], seed: 2, options: { pool: 'premier', pdeck0: encodeDeck(deckFor('luke')), pdeck1: 'spotAshLuke' } });
  const ids = st.g.P.map(z => z.deck.map(u => idOf(st, u)));
  for (const list of ids) assert.deepEqual(legalityProblems({ leader: legal.leader, base: legal.base, deck: Object.fromEntries(list.map(i => [i, 1])) }, 'premier'), []);
});
test('the Shadows and Twilight starter decks: 50 cards, no problems, a lobby tile, and the bots play them', () => {
  for (const k of ['shdMando', 'shdGideon', 'twiAhsoka', 'twiGrievous']) {
    const dk = deckFor(k);
    assert.equal(Object.values(dk.deck).reduce((a, b) => a + b, 0), 50, k);
    assert.deepEqual(deckProblems(dk), [], k);
    assert.ok(DECK_TILES.some(t => t.value === k && t.hint), k);
    let st = newMatch(rules, { seats: [{ name: 'A' }, { name: 'B' }], seed: 7, options: { deck0: k, deck1: 'luke' } });
    for (let i = 0; i < 300 && !rules.isOver(st); i++) {
      const seat = [].concat(rules.toMove(st))[0];
      const r = apply(rules, st, botAction(rules, st, seat, (...m) => { throw new Error(m.join(" ")); }));
      assert.ok(r.ok, r.error);
    }
  }
});
