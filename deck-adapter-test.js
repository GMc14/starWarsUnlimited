/** deck-adapter-test.js — Star Wars: Unlimited in the shared deck builder. Run: node --test deck-adapter-test.js */
import test from 'node:test';
import assert from 'node:assert/strict';
import { adapter as ad, tidy, extraCost } from './deck-adapter.js';
import { CARDS } from './core.js';
import { DECKS, SAMPLE_KEYS, TS_SAMPLE_KEYS, deckProblems, deckFor } from './data.js';
import { deckHtml, find, fromText, isReady, startView, tileHtml, toText } from '../common/cards/lcg/deck-builder.js';

test('every ready-made deck opens, is ready, and survives text and the saved form', async () => {
  for (const k of [...SAMPLE_KEYS.filter(k => !DECKS[k].min), ...TS_SAMPLE_KEYS]) {   // not the 30-card intro decks
    const dk = ad.start(k), before = deckProblems(deckFor(k), dk.leader2 ? { format: 'twinSuns' } : {});
    assert.deepEqual(ad.problems(dk, startView(ad, dk)), before, k);
    assert.deepEqual(ad.decode(ad.encode(dk)), dk, k);
    const back = fromText(ad, toText(ad, dk));
    assert.deepEqual(back.unknown, [], k);
    assert.deepEqual(back.deck, dk, k);
    assert.ok(deckHtml(ad, dk, startView(ad, dk)).length > 1000);
  }
});

test('every card on offer draws, has a type and can be added to an empty deck', () => {
  const dk = ad.blank(), view = startView(ad, dk);
  assert.equal(isReady(ad, dk), false);
  for (const t of ad.tabs(dk, { format: 'twinSuns' })) {
    assert.ok(t.ids.length > 50, t.key);
    for (const id of t.ids) { assert.doesNotMatch(tileHtml(ad, dk, id, view, t, 0), /undefined|NaN/, id); if (!t.pick) assert.equal(ad.why(dk, id, view), ''); }
  }
});

test('no name is on offer twice unless the cards differ; a reprint is read as its first printing', () => {
  const ids = ad.tabs(ad.blank(), { format: 'premier' }).flatMap(t => t.ids);
  assert.equal(ids.filter(id => CARDS[id].n === 'Death Trooper').length, 1);
  assert.deepEqual(tidy({ name: 'x', leader: 'SOR_005', base: 'IC27_010', deck: { SHD_030: 1, SOR_033: 2 } }), { name: 'x', leader: 'SOR_005', base: 'SOR_024', deck: { SOR_033: 3 } });
});

test('copies: 3, 15 Swarming Vulture Droids, 1 in Twin Suns', () => {
  const at = (id, k) => ({ ...ad.blank(), deck: { [id]: k } });
  assert.match(ad.why(at('SOR_046', 3), 'SOR_046', { format: 'premier' }), /At most 3 copies/);
  assert.equal(ad.why(at('JTL_256', 14), 'JTL_256', { format: 'premier' }), '');
  assert.match(ad.why(at('JTL_256', 15), 'JTL_256', { format: 'premier' }), /At most 15/);
  assert.match(ad.why(at('SOR_046', 1), 'SOR_046', { format: 'twinSuns' }), /At most 1 copy/);
});

test('the aspect filter offers what the leader and base cover', () => {
  const dk = { ...ad.blank(), leader: 'SOR_005', base: 'SOR_029' };   // Vigilance, Heroism; Cunning
  assert.equal(extraCost(dk, 'SOR_046'), 0);
  assert.equal(extraCost(dk, 'SOR_172'), 2);
  const mine = find(ad, ad.tabs(dk, { format: 'premier' }).at(-1).ids, { filters: ad.filters(dk), values: { asp: 'mine' } });
  assert.ok(mine.includes('SOR_046') && !mine.includes('SOR_172'));
});

test('SWU-DB JSON opens; Twin Suns drops its second leader when the format goes back to Premier', async () => {
  const got = await ad.parse('{"metadata":{"name":"J"},"leader":{"id":"SOR_005"},"base":{"id":"SOR_029"},"deck":[{"id":"SOR_046","count":3}]}');
  assert.deepEqual(got.deck, { name: 'J', leader: 'SOR_005', base: 'SOR_029', deck: { SOR_046: 3 } });
  assert.match((await ad.parse('{')).error, /not JSON/);
  assert.equal(await ad.parse('3 Card'), null);
  const ts = { ...got.deck, leader2: 'SOR_009' };
  assert.equal(ad.set(ts, { format: 'twinSuns' }, 'format', 'premier').dk.leader2, undefined);
  assert.match(ad.playUrl('v', ts), /format=twinSuns&ts0=v/);
});
