/** hmw/engine.js — Homeworlds: Weakness tokens, Beast tokens, Fortify (see ../hmw-test.js). */
import assert from 'node:assert/strict';
import { REG, CARDS } from '../../core.js';
import { enter, card, P, power, maxHp, isUnit, isUpgraded, upgradesOn, defeatUpgrade, giveWeak, giveShield, beasts, hasKw, arenaOf, baseUpgrades, tokensGivenThisPhase, hasTokenUp, nameOf } from '../../test-st.js';
import { REPRINTS } from '../../cards-hmw.js';
import { test, table, uid, play } from '../../test-kit.js';

const logHas = (st, re) => st.log.some(l => re.test(l));

test('HMW engine: a Weakness token gives -1/-1, is a token upgrade, and a unit left with no HP is defeated', () => {
  const st = table({ 0: { ground: ['Wampa', 'Underworld Thug'] }, 1: {} });
  const w = uid(st, 'Wampa', 0), t = uid(st, 'Underworld Thug', 0);
  const p0 = power(w), h0 = maxHp(w);
  giveWeak(w, 2);
  assert.equal(power(w), p0 - 2); assert.equal(maxHp(w), h0 - 2);
  assert.ok(isUpgraded(w) && hasTokenUp(w));
  assert.deepEqual(upgradesOn(w).map(x => x.k), ['wk', 'wk']);
  assert.ok(logHas(st, /Wampa gets 2 Weakness tokens/));
  defeatUpgrade(upgradesOn(w)[0]);
  assert.equal(card(w).wk, 1);
  assert.equal(tokensGivenThisPhase(0), 2);
  giveShield(w);
  assert.equal(tokensGivenThisPhase(0), 3);
  giveWeak(t, maxHp(t));
  assert.ok(!isUnit(t));
});
test('HMW engine: a Beast token is a 3/3 ground Creature unit', () => {
  const st = table({ 0: {}, 1: {} });
  enter(st);
  const [b] = beasts(0, 1);
  assert.equal(nameOf(b), 'Beast'); assert.equal(arenaOf(b), 'ground');
  assert.equal(power(b), 3); assert.equal(maxHp(b), 3);
});
test('HMW engine: a Fortify upgrade is played onto its controller\'s base; its constant ability applies (Military Academy)', () => {
  const st = table({ 0: { ground: ['Battlefield Marine'], hand: ['HMW_112'] }, 1: {} });
  play(st, 'Military Academy', { to: P(0).base });
  enter(st);
  assert.deepEqual(baseUpgrades(0).map(nameOf), ['Military Academy']);
  assert.equal(card(baseUpgrades(0)[0]).on, P(0).base);
  assert.ok(hasKw(uid(st, 'Battlefield Marine', 0), 'overwhelm'));
});
test('HMW reprints (Devotion, Pounce) reuse their first printing\'s entry', () => {
  assert.ok(Object.keys(REPRINTS).length >= 2);
  for (const [id, old] of Object.entries(REPRINTS)) {
    assert.equal(CARDS[id].n, CARDS[old].n, id); assert.equal(CARDS[id].sub || '', CARDS[old].sub || '', id);
    assert.equal(CARDS[id].text, CARDS[old].text, id);
    assert.ok(REG.abil[old], old); assert.equal(REG.abil[id], REG.abil[old], id);
  }
});
