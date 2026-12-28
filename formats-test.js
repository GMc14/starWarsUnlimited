import test from 'node:test';
import assert from 'node:assert';
import { newMatch, botAction } from '../common/board/engine.js';
import rules from './rules.js';
import { CARDS } from './core.js';
import { TRIO, encodeDeck, DECKS } from './data.js';
import { LIMITED_SETS, openBooster, commonBases, trioProblems } from './formats.js';

const seats = n => Array.from({ length: n }, (_, i) => ({ name: `P${i}` }));
/** Bots play to the end, calling watch(st, action) before each move. */
function playOut(n, options, watch = () => {}, seed = 3) {
  const st = newMatch(rules, { seats: seats(n), seed, options });
  for (let k = 0; !rules.isOver(st) && k < 4000; k++) {
    const m = [].concat(rules.toMove(st))[0];
    const a = botAction(rules, st, m, e => assert.fail(e.message));
    watch(st, a);
    const r = rules.apply(st, a, Math.random);
    assert.ok(!r || r.ok !== false, r && r.error);
  }
  assert.ok(rules.isOver(st), 'the game ended');
  return st;
}

test('a booster: a leader, a common base and 14 cards, every draftable set', () => {
  let x = 0;
  const r = () => (x = (x + 0.6180339887) % 1);
  for (const set of LIMITED_SETS) {
    assert.ok(commonBases(set).length >= 4, set);
    for (let k = 0; k < 50; k++) {
      const b = openBooster(set, r);
      assert.equal(CARDS[b.leader].t, 'leader');
      assert.equal(CARDS[b.base].t, 'base');
      assert.equal(CARDS[b.base].rar, 'Common');
      assert.equal(b.cards.length, 14);
      for (const id of b.cards) { assert.ok(id.startsWith(set), id); assert.ok(['unit', 'event', 'upgrade', 'base'].includes(CARDS[id].t), id); }
    }
  }
});

test('sealed: six packs, one leader, one base, 30 or more cards', () => {
  let pre;
  const st = playOut(2, { mode: 'sealed', set: 'JTL' }, s => { if (s.g.pre) pre = structuredClone(s.g.pre); });
  assert.equal(pre.pools[0].leaders.length, 6);
  assert.equal(pre.pools[0].cards.length, 6 * 15);
  for (const p of [0, 1]) {
    const mine = Object.values(st.g.cs).filter(c => c.own === p);
    assert.ok(mine.length === 0 || mine.length >= 30);
  }
});

test('booster draft for four: three leaders and 42 cards each, then a game', () => {
  let pre;
  const st = playOut(4, { mode: 'draft', set: 'SOR' }, s => { if (s.g.pre) pre = structuredClone(s.g.pre); });
  for (const pool of pre.pools) { assert.equal(pool.leaders.length, 3); assert.equal(pool.cards.length, 42); }
  assert.equal(st.g.pre, undefined);
});

test('a draft pick cannot be taken back', () => {
  const st = newMatch(rules, { seats: seats(2), seed: 1, options: { mode: 'draft' } });
  rules.apply(st, botAction(rules, st, rules.toMove(st)), Math.random);
  assert.equal(rules.canUndo(st), false);
});

test('Trilogy: the default decks go together, clashes are found', () => {
  for (const t of TRIO) assert.deepEqual(trioProblems(t), []);
  assert.match(trioProblems(['luke', 'luke', 'vader'])[0], /copies/);
});

test('Trilogy: bans, a secret pick, first to two wins with two different decks', () => {
  const st = playOut(2, { match: 'trilogy' });
  const { tri } = st.g, w = st.g.winner;
  assert.equal(tri.wins[w], 2);
  assert.equal(new Set(tri.out[w]).size, 2);
  for (const p of [0, 1]) { assert.ok(tri.banned[p] >= 0); assert.ok(!tri.out[p].includes(tri.banned[p])); }
  assert.match(rules.outcome(st).title, /wins the match/);
});

test('Trilogy: a deck that clashes with the others is replaced by its owner', () => {
  const same = encodeDeck({ ...DECKS.luke, name: 'Copy' });
  let asked = false;
  playOut(2, { match: 'trilogy', tri01: same }, s => { if (/cannot go with/.test(s.g.ask?.prompt || '')) asked = true; });
  assert.ok(asked);
});
