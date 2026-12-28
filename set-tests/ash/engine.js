/** ash/engine.js — Ashes of the Empire: Advantage tokens, Support, Mandalorian tokens (see ../ash-test.js). */
import assert from 'node:assert/strict';
import { listAbilities, idOf } from '../../test-st.js';
import { REG, MANDALORIAN } from '../../core.js';
import { enter, card, power, maxHp, baseDmg, G, giveAdv, giveExp, giveShield, mandalorians, upgradesOn, isUpgraded, defeatUpgrade, hasKw, units } from '../../test-st.js';
import { implemented } from '../../data.js';
import { test, table, go, uid, play, attack, ans } from '../../test-kit.js';

const logHas = (st, re) => st.log.some(l => re.test(l));
const useAb = (st, re) => { enter(st); const a = listAbilities(st.g.act).find(x => re.test(x.label)); assert.ok(a, `no ability ${re}`); return go(st, { t: 'ability', seat: st.g.act, id: a.id }); };
/** Answer every remaining question with "No" / "None" (optional abilities the card writers may add). */
const declineRest = st => { for (let k = 0; k < 10 && st.g.ask; k++) ans(st, /^(No|None|No attack)$/); return st; };
/** Run fn with REG.abil[id] replaced by entry (a made-up ability, to test what the engine does with it). */
function withEntry(id, entry, fn) { const was = REG.abil[id]; REG.abil[id] = entry; try { fn(); } finally { if (was) REG.abil[id] = was; else delete REG.abil[id]; } }
const NITE_OWL = 'ASH_154';   // Honorable Nite Owl: Support, Raid 1 (2/2 ground)
const BLURRG = 'ASH_121';     // Blurrg: Support, Overwhelm (3/4 ground)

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

test('ASH engine: the defender\'s Advantage tokens go when its defense ends; defeatUpgrade and tokenUpgradeDefeated', () => {
  const st = table({ 0: { ground: [BLURRG, NITE_OWL] }, 1: { ground: ['Underworld Thug'] } });
  const a = uid(st, 'Blurrg', 0), d = uid(st, 'Underworld Thug', 1);
  giveShield(d); giveAdv(d, 1);
  const seen = [];
  withEntry(NITE_OWL, { when: [{ ev: 'tokenUpgradeDefeated', run: (_, c) => { seen.push(c.ev.k); } }] }, () => {
    attack(st, 'Blurrg', 'Underworld Thug');
    assert.equal(card(a).d, 3);   // the defender hit back with 2 + 1
    assert.equal(card(d).adv, 0);
    enter(st);
    giveAdv(a, 2);
    defeatUpgrade(upgradesOn(a).find(x => x.k === 'adv'));
  });
  assert.equal(card(a).adv, 1);
  assert.deepEqual(seen, ['adv', 'adv']);
  assert.ok(logHas(st, /Underworld Thug's Advantage token is defeated/) && logHas(st, /Blurrg's Advantage token is defeated/));
});

test('ASH engine: advStay keeps Advantage tokens on its controller\'s units only', () => {
  const st = table({ 0: { ground: [BLURRG, NITE_OWL] }, 1: { ground: ['Underworld Thug'] } });
  const a = uid(st, 'Blurrg', 0), d = uid(st, 'Underworld Thug', 1);
  withEntry(NITE_OWL, { advStay: true }, () => {
    giveShield(d); giveAdv(a, 1); giveAdv(d, 1);
    attack(st, 'Blurrg', 'Underworld Thug');
    assert.equal(card(a).adv, 1);
    assert.equal(card(d).adv, 0);
  });
});

test('ASH engine: a Mandalorian token is a 2/2 with a Shield token', () => {
  const st = table({ 0: {}, 1: {} });
  const [u] = mandalorians(0, 1);
  assert.equal(idOf(u), MANDALORIAN);
  assert.equal(power(u), 2); assert.equal(maxHp(u), 2);
  assert.equal(card(u).sh, 1);
  assert.ok(logHas(st, /Ann creates a Mandalorian token/) && logHas(st, /Mandalorian gets a Shield token/));
});

test('ASH engine: pure-keyword Support cards count as written; Support is a keyword', () => {
  assert.ok(implemented(BLURRG) && implemented(NITE_OWL) && implemented('ASH_095') && implemented('ASH_222'));
  const st = table({ 0: { ground: [BLURRG] }, 1: {} });
  assert.ok(hasKw(uid(st, 'Blurrg', 0), 'support') && hasKw(uid(st, 'Blurrg', 0), 'overwhelm'));
});

test('ASH engine: Support: another unit attacks with the Support unit\'s keywords; it may be declined', () => {
  let st = table({ 0: { hand: [NITE_OWL], ground: ['Underworld Thug'] }, 1: {} });
  const u = uid(st, 'Underworld Thug', 0);
  const p0 = power(u);
  play(st, 'Honorable Nite Owl');
  assert.match(st.g.ask.prompt, /Support/);
  ans(st, 'Underworld Thug');
  declineRest(st);
  enter(st);
  assert.equal(baseDmg(1), p0 + 1);   // Raid 1, borrowed
  assert.equal(card(u).x, 1);
  assert.equal(power(u), p0);         // only for that attack
  assert.ok(logHas(st, /Underworld Thug gains Honorable Nite Owl's abilities for this attack \(Support\)/));

  st = table({ 0: { hand: [NITE_OWL], ground: ['Underworld Thug'] }, 1: {} });
  play(st, 'Honorable Nite Owl');
  ans(st, 'No attack');
  enter(st);
  assert.equal(baseDmg(1), 0);
  assert.equal(card(uid(st, 'Underworld Thug', 0)).x, 0);
  assert.equal(st.g.ask, null);
});

test('ASH engine: Support: the attacker uses the Support unit\'s On Attack, When Attack Ends and attack stats', () => {
  const st = table({ 0: { hand: [BLURRG], ground: ['Underworld Thug'] }, 1: { ground: ['Battlefield Marine'] } });
  const u = uid(st, 'Underworld Thug', 0), b = () => uid(st, 'Blurrg', 0);
  const p0 = power(u);
  withEntry(BLURRG, {
    attack: (_, c) => giveExp(c.me),
    when: [{ ev: 'attackEnds', if: (_, c) => c.ev.u === c.me, run: (_, c) => giveShield(c.me) }],
    stat: (_, s, x) => (G().atk && G().atk.u === s && x === s ? { p: 3 } : null),
  }, () => {
    play(st, 'Blurrg');
    ans(st, 'Underworld Thug');
    ans(st, 'Battlefield Marine');
    declineRest(st);
    enter(st);
    // Thug: 2 + 3 (borrowed stat) + 1 (Experience from the borrowed On Attack) into a 3-HP Marine: Overwhelm, borrowed
    assert.equal(baseDmg(1), p0 + 3 + 1 - 3);
    assert.equal(card(u).ex, 1);
    assert.equal(card(u).sh, 1);
    assert.equal(card(b()).ex, 0);
    assert.equal(card(b()).sh, 0);
    assert.equal(power(u), p0 + 1);
  });
});

test('ASH engine: a leader\'s Support when it is deployed (The Mandalorian)', () => {
  const st = table({ 0: { leader: 'ASH_014', ground: ['Underworld Thug'] }, 1: {} });
  const u = uid(st, 'Underworld Thug', 0);
  const p0 = power(u);
  useAb(st, /Deploy/);
  assert.match(st.g.ask.prompt, /Support/);
  ans(st, 'Underworld Thug');
  declineRest(st);
  enter(st);
  assert.equal(baseDmg(1), p0);
  assert.equal(card(u).x, 1);
  assert.equal(units(0).length, 2);
});
