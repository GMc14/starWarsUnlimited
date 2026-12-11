/** ash/engine.js — Ashes of the Empire: Advantage tokens, Support, Mandalorian tokens (see ../ash-test.js). */
import assert from 'node:assert/strict';
import { listAbilities } from '../../rules.js';
import { enter, card, power, maxHp, baseDmg, REG, G, giveAdv, giveExp, giveShield, mandalorians, upgradesOn, isUpgraded, defeatUpgrade, hasKw, MANDALORIAN } from '../../core.js';
import { implemented } from '../../data.js';
import { test, table, go, uid, play, attack, ans } from '../../test-kit.js';

const logHas = (st, re) => st.log.some(l => re.test(l));
const useAb = (st, re) => { enter(st); const a = listAbilities(st.g.act).find(x => re.test(x.label)); assert.ok(a, `no ability ${re}`); return go(st, { t: 'ability', seat: st.g.act, id: a.id }); };
/** Run fn with REG.abil[id] replaced by entry (a made-up ability to test what the engine does with it). */
function withEntry(id, entry, fn) { const was = REG.abil[id]; REG.abil[id] = entry; try { fn(); } finally { if (was) REG.abil[id] = was; else delete REG.abil[id]; } }

test('ASH engine: an Advantage token gives +1/+0, is an upgrade, and is defeated when the attack ends', () => {
  const st = table({ 0: { ground: ['Underworld Thug'] }, 1: {} });
  const u = uid(st, 'Underworld Thug', 0);
  const p0 = power(u), h0 = maxHp(u);
  giveAdv(u, 2);
  assert.equal(power(u), p0 + 2); assert.equal(maxHp(u), h0);
  assert.ok(isUpgraded(u));
  assert.deepEqual(upgradesOn(u).map(x => x.k), ['adv', 'adv']);
  assert.ok(logHas(st, /Underworld Thug gets 2 Advantage tokens/));
  attack(st, 'Underworld Thug', 'base');
  assert.equal(baseDmg(1), p0 + 2);
  assert.equal(card(u).adv, 0);
  assert.equal(power(u), p0);
  assert.ok(logHas(st, /Underworld Thug's 2 Advantage tokens are defeated/));
});

test('ASH engine: the defender\'s Advantage tokens are defeated when its defense ends; defeatUpgrade takes one', () => {
  const st = table({ 0: { ground: ['Underworld Thug'] }, 1: { ground: ['Underworld Thug'] } });
  const a = uid(st, 'Underworld Thug', 0), d = uid(st, 'Underworld Thug', 1);
  giveShield(d); giveAdv(d, 1);
  let seen = null;
  withEntry('ASH_154', { when: [{ ev: 'tokenUpgradeDefeated', run: c => { seen = c.ev; } }] }, () => {
    G().p[0].ground.push(G().c[G().n] ? -1 : -1); G().p[0].ground.pop();
    attack(st, 'Underworld Thug', 'Underworld Thug');
  });
  assert.equal(card(d).adv, 0);
  assert.equal(card(d).sh, 0);   // the Shield took the damage
  assert.equal(card(d).d, 2);    // 2 back from a 2-power Thug... the attacker took the defender's 3 power: check the defender's
  enter(st);
  giveAdv(a, 2);
  defeatUpgrade(upgradesOn(a).find(x => x.k === 'adv'));
  assert.equal(card(a).adv, 1);
  assert.ok(logHas(st, /Underworld Thug's Advantage token is defeated/));
  void seen;
});
