/**
 * decide-test.js — a move that stops for decisions (core.js runMove, on ../common/cards/lcg/decide.js): the same answer
 * twice gives the same state, through cards that ask several times, order triggers or draw at random; a question asked
 * before the change to decide.js can still be answered. Run with `node decide-test.js` (part of `npm test`).
 */
import assert from 'node:assert/strict';
import game from './rules.js';
import { twice } from '../common/cards/lcg/decide.js?v=20261227';
import { apply, botAction, canUndo, newMatch } from '../common/board/engine.js';
import { test, done, table, seats, uid } from './test-kit.js';

const once = (st, a) => twice(st, a, (s, x) => { const r = apply(game, s, x); assert.ok(r.ok, r.error); });
/** Make a move and answer every question it asks (the n-th option, cycling), each step twice: { st, asked } */
function through(st, a, nth = 0) {
  st = once(st, a);
  let asked = 0;
  for (; st.g.ask; asked++) { const q = st.g.ask; assert.ok(asked < 60, 'the questions end'); st = once(st, { t: 'ans', seat: q.seat, v: q.opts[(nth + asked) % q.opts.length].v }); }
  assert.equal(st.g.pend, null, 'the move is over');
  return { st, asked };
}
const enemy = { leader: 'Darth Vader', ground: ['Admiral Motti', 'Battlefield Marine', 'Wampa'], hand: ['Waylay', 'Wampa', 'Battlefield Marine'] };

test('cards with several decisions: each answer given twice gives the same state', () => {
  let most = 0;
  for (const name of ['Overwhelming Barrage', 'Vanquish', 'Mission Briefing', 'Viper Probe Droid', 'Emperor Palpatine', 'Change of Heart']) for (const nth of [0, 1]) {
    const st = table({ 0: { leader: 'Luke Skywalker', res: 20, ground: ['Battlefield Marine', 'Wampa'], hand: [name === 'Emperor Palpatine' ? [name, 'unit'] : name, 'Waylay'] }, 1: enemy });
    const a = game.legalActions(st, 0).find(x => x.t === 'play' && x.card === st.g.P[0].hand[0]);
    assert.ok(a, `${name} can be played`);
    most = Math.max(most, through(st, a, nth).asked);
  }
  assert.ok(most >= 3, `a card asked several times (${most})`);
});

test('bot games: every move twice, random draws, ordered triggers and all', () => {
  const kinds = new Set();
  for (const [seed, deck0, deck1] of [[3, 'luke', 'vader'], [4, 'sabine', 'boba']]) {
    let st = newMatch(game, { seats, seed, options: { deck0, deck1 } });
    for (let k = 0; k < 250 && !st.over; k++) {
      if (st.g.ask) kinds.add(st.g.ask.hint || st.g.ask.k);
      st = once(st, botAction(game, st, [].concat(game.toMove(st))[0]));
    }
  }
  assert.ok(kinds.size >= 3, [...kinds].join());
});

test('a move that drew at random is marked as drawn, so it cannot be taken back', () => {
  let st = newMatch(game, { seats, seed: 5, options: { deck0: 'luke', deck1: 'vader' } });
  st = once(st, { t: 'ans', seat: st.g.ask.seat, v: 'sme' });
  const seat = st.g.mull;
  st = once(st, { t: 'mull', seat, yes: true });
  assert.equal(st.history.at(-1).drew, true);
  assert.equal(canUndo(game, st, seat), false);
});

test('a question asked before the change to decide.js (g.pend { a, ans }, g.snap) can still be answered', () => {
  const start = table({ 0: { leader: 'Luke Skywalker', res: 20, hand: ['Vanquish'] }, 1: enemy });
  const a = { t: 'play', seat: 0, card: uid(start, 'Vanquish', 0) };
  const now = once(start, a);
  assert.ok(now.g.ask);
  const old = structuredClone(now), { pend, snap, ask, ...rest } = structuredClone(start.g);
  old.g.pend = { a, ans: [] };
  old.g.snap = JSON.stringify({ g: rest, rng: start.rng, log: start.log.length });
  const v = now.g.ask.opts[1].v;
  const after = st => { const { snap: s, ...g } = JSON.parse(JSON.stringify(once(st, { t: 'ans', seat: 0, v }).g)); return g; };
  assert.deepEqual(after(old), after(now));
});
done('decide-test');
