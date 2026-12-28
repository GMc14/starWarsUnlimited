/**
 * cards-ash-3.js — Ashes of the Empire ASH_141–200 (see cards-ash.js). Keywords only (no entry): TIE Striker, Tempest
 * Lieutenant, Praetorian Elite, Honorable Nite Owl, Alamite Hunter, Ewok Warrior, Shydopp Pirate Skiff, Wookiee
 * Chieftain, Fennec Shand, Emperor's Champion; vanilla: Inspired Recruit, Peridea Bandit.
 *
 * Engine hooks these cards brought (core.js / rules.js):
 *   moreDamage(src, u, n)  "it takes twice as much damage instead" (Deadly Vulnerability: core.js damage)
 *   stat → { loseKw }       keywords a constant ability takes away (Deadly Vulnerability: the attacker loses Overwhelm)
 *   unprevBy(src, dealer)  damage that dealer deals is unpreventable (Gorian Shard's Corsair: core.js damage)
 *   ph.damaged             the units dealt damage this phase (Galvanized Leap)
 *   'attackEnds' ev.q      the defending player (Whistling Birds, Rash Action)
 *   "Attach to a damaged unit" in rules.js upgradeHosts (Mark My Words)
 */
import {
  G, REG, card, data, nameOf, ctrlOf, ownerOf, P, say, isUnit, units, hasTrait, isUnique, costOfCard, power, isDamaged, isUpgraded,
  pickUnit, pickMany, yn, choose, damage, damageBase, ready, defeatUpgrade, upgradesOn, detach, sweep, arenaOf, ph, seatName,
  baseDmg, takeControl, addFx, discardFromHand, draw, giveAdv, GRANTS, DELAYED, abilLost, other, num,
} from './core.js';
import { attackWith, canAttack } from './rules.js';
import { defUnits, E, foes, mine, all, stFx, pick, nonLeader, ground, pickUnitOrBase, hitAny, divide, pickUpgrade, host, readyResOf, pickOpp } from './cards.js';

const A = REG.abil;
const others = (st, c) => mine(st, c).filter(u => u !== c.me);
/** "(You may) give N Advantage tokens to a unit" (cands: the units it may go to). */
const advTo = (st, c, n, cands, may, prompt) => {
  const t = pick(st, c, prompt || `${may ? 'You may give' : 'Give'} ${n === 1 ? 'an Advantage token' : `${n} Advantage tokens`} to a unit`, cands, { may, hint: 'ally' });
  if (t !== null) giveAdv(st, t, n);
  return t;
};
/** "You may deal N damage to a unit" (cands); returns the unit or null. */
const mayHit = (st, c, n, cands, prompt) => {
  const t = pick(st, c, prompt || `You may deal ${n} damage to a unit`, cands, { may: true, hint: 'foe' });
  if (t !== null) damage(st, t, n);
  return t;
};
/** Player q discards a card of their choice from their hand; returns it or null. */
const discardOne = (st, q) => {
  if (!P(st, q).hand.length) return null;
  const u = pickUnit(st, q, 'Discard a card from your hand', P(st, q).hand, { hint: 'worst' });
  if (u !== null) discardFromHand(st, q, u);
  return u;
};
/** A friendly upgrade: an upgrade card you control, or a token on a unit you control. */
const friendlyUp = (st, p) => it => (it.k === 'up' ? ctrlOf(st, it.up) === p : ctrlOf(st, it.u) === p);
/** The host of an upgrade, while it still has its abilities. */
const liveHost = (st, s) => { const h = host(st, s); return h !== undefined && isUnit(st, h) && !abilLost(st, h) ? h : undefined; };

// Mortar Trooper
A.ASH_142 = { action: [{ label: 'Deal 1 damage to each of up to 3 ground units', cost: { exh: 1 }, run: (st, c) => {
  const ts = pickMany(st, c.p, 'Deal 1 damage to a ground unit', all(st).filter(x => ground(st, x)), 3, { hint: 'foe' });
  for (const t of ts) damage(st, t, 1, { defer: true });
  sweep(st);
} }] };
// Vane's Snub Fighter, Brash and Proud
A.ASH_144 = { when: [{ ev: 'attackEnds', if: (st, c) => c.ev.p === c.p && c.ev.toBase > 0 && isUnit(st, c.me), run: (st, c) => giveAdv(st, c.me) }] };
// Justifier, Relentless
const justifier = (st, c) => {
  const t = mayHit(st, c, 1, all(st));
  if (t !== null && !isUnit(st, t)) advTo(st, c, 1, all(st), false);
};
A.ASH_146 = { played: justifier, attack: justifier };
// The Cyborg Mech, Mysterious Threat: the unit chosen decides the mode (2 to an undamaged, 5 to a damaged ground unit)
A.ASH_147 = { played: (st, c) => {
  const t = pick(st, c, 'Deal 2 damage to an undamaged ground unit or 5 damage to a damaged one', all(st).filter(x => ground(st, x)), { hint: 'foe' });
  if (t !== null) damage(st, t, isDamaged(st, t) ? 5 : 2);
} };
// Ninth Sister, Hulking Inquisitor
A.ASH_148 = { played: (st, c) => {
  const q = pickOpp(st, c, 'Which opponent discards a card from their hand?', { filter: x => P(st, x).hand.length > 0 });
  const d = discardOne(st, q);
  const n = d === null ? 0 : costOfCard(st, d);
  if (n > 0 && all(st).length && yn(st, c.p, `Deal ${n} damage divided as you choose among any number of units?`, { src: c.me })) divide(st, c.p, n, () => all(st), 'Deal damage to a unit');
} };
// Eviscerator, Burn Them Away: advStay keeps the Advantage tokens on friendly units (core.js advAttackEnds)
const eviscerate = (st, c) => { for (const u of others(st, c)) giveAdv(st, u, 2); };
A.ASH_149 = { advStay: true, played: eviscerate, attack: eviscerate };
// Deadly Vulnerability
A.ASH_150 = {
  moreDamage: (st, s, u, n) => (host(st, s) === u ? 2 * n : n),
  stat: (st, s, u) => { const a = G(st).atk; return a && a.u === u && host(st, s) >= 0 && (a.t === host(st, s) || a.t2 === host(st, s)) ? { loseKw: ['overwhelm'] } : null; },
};
// Operation Cinder
E('ASH_151', (st, c) => { damageBase(st, c.p, 5, { by: c.p }); for (const u of all(st)) damage(st, u, 5, { defer: true }); sweep(st); });
// Green Leader, Crynyd's Sacrifice
A.ASH_153 = { defeated: (st, c) => { mayHit(st, c, 2, all(st)); } };
// Grogu, Yes. Yes. Yes.
A.ASH_155 = { when: [{ ev: 'takeInit', if: (st, c) => c.ev.p === c.p && mine(st, c).some(u => canAttack(st, u)), run: (st, c) => attackWith(st, c.p, { may: true, prompt: 'Grogu: you may attack with a unit' }) }] };
// R5-D4, Built for Adventure
A.ASH_156 = { attack: (st, c) => {
  for (const t of defUnits(st, c)) for (const it of upgradesOn(st, t)) if (isUnit(st, t)) defeatUpgrade(st, it);
} };
// Danger Squadron Wingmen
A.ASH_157 = { attack: (st, c) => { advTo(st, c, 1, all(st).filter(u => u !== c.me), true, 'You may give an Advantage token to another unit'); } };
// Han Solo, It'll Work
A.ASH_158 = { played: (st, c) => { damage(st, c.me, 3); advTo(st, c, 3, all(st), false); } };
// Alphabet Squadron U-Wing, Quiet Devotion
A.ASH_159 = { when: [{ ev: 'regroupStart', if: st => all(st).length > 0, run: (st, c) => { advTo(st, c, 1, all(st), false); } }] };
// Kachirho Militia: Forceteki readies it when the attack is declared (once each round, used up even if it was ready)
A.ASH_160 = { when: [{ ev: 'attackBegins', if: (st, c) => {
  const a = G(st).atk; if (!a || c.ev.t !== 'base' || ctrlOf(st, c.ev.u) === c.p || arenaOf(st, c.ev.u) !== 'ground') return false;
  return (a.q ?? other(st, ctrlOf(st, c.ev.u))) === c.p && card(st, c.me).ashKach !== G(st).round;
}, run: (st, c) => { card(st, c.me).ashKach = G(st).round; ready(st, c.me); say(st, `${nameOf(st, c.me)} readies`); } }] };
// Zeb Orrelios, Fists Work Every Time: a friendly upgrade card or token upgrade defeated (also with its unit), one trigger each
const zebHit = (st, c) => { const t = pickUnitOrBase(st, c.p, 'Deal 1 damage to a base', [], { hint: 'foe' }); if (t !== null) hitAny(st, t, 1, c.p); };
A.ASH_161 = {
  played: (st, c) => { advTo(st, c, 3, all(st).filter(u => u !== c.me), false, 'Give 3 Advantage tokens to another unit'); },
  when: [
    { ev: 'upgradeDefeated', if: (st, c) => ctrlOf(st, c.ev.up) === c.p, run: zebHit },
    { ev: 'tokenUpgradeDefeated', if: (st, c) => c.ev.ctrl === c.p, run: (st, c) => { for (let i = 0; i < (c.ev.n || 1); i++) zebHit(st, c); } },
    { ev: 'unitDefeated', if: (st, c) => c.ev.u !== c.me && (c.ev.att.some(up => ctrlOf(st, up) === c.p) || (c.ev.ctrl === c.p && (c.ev.ex + c.ev.sh + (c.ev.adv || 0)) > 0)), run: (st, c) => {
      const n = c.ev.att.filter(up => ctrlOf(st, up) === c.p).length + (c.ev.ctrl === c.p ? c.ev.ex + c.ev.sh + (c.ev.adv || 0) : 0);
      for (let i = 0; i < n; i++) zebHit(st, c);
    } },
  ],
};
// Rash Action: the gained When Attack Ends is a delayed effect on this attack's end
DELAYED.ash162 = { label: 'Rash Action: the opponent whose base was damaged discards a card', if: (st, f, d) => d.u === f.u, run: (st, f, d) => { if (d.toBase > 0 && d.q !== undefined) for (const q of d.hit || [d.q]) if (q !== f.p) discardOne(st, q); } };
E('ASH_162', (st, c) => attackWith(st, c.p, { p: 1, before: u => addFx(st, { k: 'delayed', ev: 'attackEnds', p: c.p, name: 'ash162', u, until: 'attack' }) }));
// Reckless Sacrifice
E('ASH_163', (st, c) => {
  const us = P(st, c.p).hand.filter(u => data(st, u).t === 'unit');
  if (!us.length) { say(st, `${seatName(st, c.p)} has no unit to discard`); return; }
  const d = pickUnit(st, c.p, 'Discard a unit from your hand', us, { hint: 'worst' });
  if (d === null) return;
  discardFromHand(st, c.p, d);
  const t = pick(st, c, `Deal 5 damage to a unit that costs more than ${costOfCard(st, d)}`, all(st).filter(u => costOfCard(st, u) > costOfCard(st, d)), { hint: 'foe' });
  if (t !== null) damage(st, t, 5);
});
// Clan Vizsla Soldier
A.ASH_165 = { defeated: (st, c) => {
  if (!all(st).some(u => upgradesOn(st, u).length)) return;
  const it = pickUpgrade(st, c.p, 'You may defeat an upgrade', all(st), { may: true, hint: 'foe' });
  if (it) defeatUpgrade(st, it);
} };
// Flarestar Attack Shuttle
const flarestar = (st, c) => { advTo(st, c, 1, all(st), true); };
A.ASH_167 = { played: flarestar, defeated: flarestar };
// Migs Mayfeld, How About a Toast?
A.ASH_168 = { attack: (st, c) => { for (const t of defUnits(st, c)) damage(st, t, isUpgraded(st, c.me) ? 2 : 1); } };
// Axe Woves, Undaunted
A.ASH_169 = { when: [{ ev: 'drew', if: (st, c) => c.ev.p === c.p, run: (st, c) => giveAdv(st, c.me) }] };
// Desert Sharpshooter
A.ASH_170 = { played: (st, c) => { mayHit(st, c, 2, all(st).filter(u => ground(st, u) && isUpgraded(st, u)), 'You may deal 2 damage to an upgraded ground unit'); } };
// Pegasus Tri-Wing
A.ASH_171 = { played: (st, c) => {
  if (!all(st).some(u => upgradesOn(st, u).some(friendlyUp(st, c.p)))) return;
  const it = pickUpgrade(st, c.p, 'You may defeat a friendly upgrade (then ready Pegasus Tri-Wing)', all(st), { may: true, hint: 'ally', filter: friendlyUp(st, c.p) });
  if (!it) return;
  const before = upgradesOn(st, it.u).length;
  defeatUpgrade(st, it);
  if (upgradesOn(st, it.u).length < before || !isUnit(st, it.u)) ready(st, c.me);
} };
// Razor Crest, Outfitted Armament
A.ASH_172 = { attack: (st, c) => {
  if (!P(st, c.p).hand.length) return;
  const d = pickUnit(st, c.p, 'You may discard a card from your hand (Razor Crest gets +2/+0 for this attack)', P(st, c.p).hand, { may: true, hint: 'worst' });
  if (d === null) return;
  discardFromHand(st, c.p, d);
  stFx(st, c.me, 2, 0, 'attack');
} };
// StarFortress Heavy Bomber
A.ASH_174 = { played: (st, c) => { mayHit(st, c, 6, all(st).filter(u => ground(st, u) && !isUnique(st, u)), 'You may deal 6 damage to a non-unique ground unit'); } };
// Imposing Scout Walker
A.ASH_176 = { played: (st, c) => {
  const t = mayHit(st, c, 3, all(st).filter(x => ground(st, x)), 'You may deal 3 damage to a ground unit');
  if (t !== null && !isUnit(st, t)) giveAdv(st, c.me, 3);
} };
// Onyx Cinder
A.ASH_177 = { stat: (st, s, u) => (u !== s && isUnit(st, u) && ctrlOf(st, u) === ctrlOf(st, s) ? { kw: { hidden: true } } : null) };
// Knobby White Ice Spider
A.ASH_178 = { played: (st, c) => { const n = foes(st, c).length; if (n) giveAdv(st, c.me, n); } };
// Boba Fett's Rancor, Emotionally Complex Creature
A.ASH_179 = {
  played: (st, c) => {
    damageBase(st, c.p, 5, { by: c.p });
    const t = pick(st, c, 'Deal 5 damage to an enemy ground unit, then 5 more to it', foes(st, c).filter(x => ground(st, x)), { hint: 'foe' });
    if (t === null) return;
    damage(st, t, 5);
    if (isUnit(st, t)) damage(st, t, 5);
  },
  attack: (st, c) => {
    const n = Math.floor(baseDmg(st, c.p) / 5);
    if (n <= 0 || !yn(st, c.p, `Deal ${n} damage to a base?`, { src: c.me })) return;
    const t = pickUnitOrBase(st, c.p, `Deal ${n} damage to a base`, [], { hint: 'foe' });
    if (t !== null) hitAny(st, t, n, c.p);
  },
};
// Bokken Saber
A.ASH_180 = { when: [{ ev: 'attackEnds', if: (st, c) => liveHost(st, c.me) !== undefined && c.ev.u === host(st, c.me), run: (st, c) => giveAdv(st, host(st, c.me)) }] };
// Mark My Words ("Attach to a damaged unit": rules.js upgradeHosts)
A.ASH_181 = { stat: (st, s, u) => (host(st, s) === u ? { kw: { overwhelm: true } } : null) };
// Unfettered Ambition
A.ASH_182 = { played: (st, c) => { const h = c.ev.host; if (h === undefined || !isUnit(st, h)) return; const n = upgradesOn(st, h).filter(it => it.k !== 'adv').length; if (n) giveAdv(st, h, n); } };
// Whistling Birds
A.ASH_183 = { when: [{ ev: 'attackEnds', if: (st, c) => liveHost(st, c.me) !== undefined && c.ev.u === host(st, c.me) && c.ev.toBase > 0 && c.ev.q !== undefined && (c.ev.hit || [c.ev.q]).some(q => q !== c.p), run: (st, c) => {
  const z = arenaOf(st, host(st, c.me));
  for (const u of (c.ev.hit || [c.ev.q]).filter(q => q !== c.p).flatMap(q => units(st, q)).filter(x => arenaOf(st, x) === z)) damage(st, u, 2, { defer: true });
  sweep(st);
} }] };
// Follow Me
E('ASH_184', (st, c) => { attackWith(st, c.p); if (all(st).length) advTo(st, c, 3, all(st), false); });
// Intimidation
E('ASH_185', (st, c) => { if (mine(st, c).some(u => power(st, u) >= 4)) draw(st, c.p, 2); else say(st, `${seatName(st, c.p)} controls no unit with 4 or more power`); });
// Treacherous Minefield: the units in that arena now (Forceteki getArenaUnits when it resolves)
GRANTS.ash186 = (st, c) => damage(st, c.me, 2);
E('ASH_186', (st, c) => {
  const v = choose(st, c.p, 'Choose an arena', [['ground', 'The ground arena'], ['space', 'The space arena']]);
  const z = v === 'sspace' ? 'space' : 'ground';
  for (const u of all(st).filter(x => arenaOf(st, x) === z)) addFx(st, { k: 'grant', u, key: 'attack', name: 'ash186', until: 'phase' });
  say(st, `For this phase, each unit in the ${z} arena gains "On Attack: Deal 2 damage to this unit"`);
});
// Reckoning
E('ASH_187', (st, c) => {
  const n = mine(st, c).reduce((s, u) => s + card(st, u).d, 0);
  const t = pick(st, c, `Deal ${n} damage to a unit`, all(st), { hint: 'foe' });
  if (t !== null) damage(st, t, n);
});
// Galvanized Leap
E('ASH_188', (st, c) => {
  const t = pick(st, c, 'Ready a unit that was damaged this phase', all(st).filter(u => (ph(st).damaged || []).includes(u)), { hint: 'ally' });
  if (t !== null) { ready(st, t); say(st, `${nameOf(st, t)} readies`); }
});
// Emperor's Messenger
A.ASH_189 = { attack: (st, c) => readyResOf(st, c, 1) };
// Shin Hati's Fiend Fighter, Compact and Agile: 2 if it was defeated in combat (Forceteki DefeatSourceType.Attack), else 3
A.ASH_191 = { defeated: (st, c) => {
  const a = G(st).atk, combat = !!(a && a.combat && [a.u, a.t, a.t2].includes(c.me));
  if (!all(st).length) return;
  const t = pick(st, c, `You may give ${combat ? 2 : 3} Advantage tokens to a unit`, all(st), { may: true, hint: 'ally' });
  if (t === null) return;
  const n = combat ? 2 : num(st, c.p, 'How many Advantage tokens (2, or 3 instead)?', 2, 3);
  giveAdv(st, t, n);
} };
// Snub Fighter Squadron
A.ASH_194 = { played: (st, c) => { const t = pick(st, c, 'Deal 1 damage to a space unit', all(st).filter(u => arenaOf(st, u) === 'space'), { hint: 'foe' }); if (t !== null) damage(st, t, 1); } };
// Helgait, Dooku was a Visionary: its power as it last was in play
A.ASH_195 = { defeated: (st, c) => {
  let left = (c.ev.lki && c.ev.lki.p) || 0;
  if (left <= 0 || !mine(st, c).length || !yn(st, c.p, `Distribute ${left} Advantage tokens among friendly units?`, { src: c.me })) return;
  while (left > 0 && mine(st, c).length) {
    const t = pick(st, c, `Give Advantage tokens to a friendly unit (${left} left)`, mine(st, c), { hint: 'ally' });
    if (t === null) break;
    const k = left === 1 ? 1 : num(st, c.p, `How many to ${nameOf(st, t)}?`, 1, left);
    giveAdv(st, t, k); left -= k;
  }
} };
// Gorian Shard's Corsair, Pirate Warship
const corsair = (st, c) => { mayHit(st, c, 2, all(st)); };
A.ASH_196 = { unprevBy: (st, s, d) => ctrlOf(st, d) === ctrlOf(st, s) && hasTrait(st, d, 'Underworld'), played: corsair, attack: corsair };
// Executor, Final Destruction of the Alliance: upgrades include token upgrades (Forceteki: a unit's upgrades)
A.ASH_197 = {
  stat: (st, s, u) => (u === s ? { p: units(st, ctrlOf(st, s)).filter(x => x !== s).reduce((n, x) => n + upgradesOn(st, x).length, 0) } : null),
  played: (st, c) => { for (const u of others(st, c)) giveAdv(st, u); },
};
// Nowhere to Hide
A.ASH_198 = { stat: (st, s, u) => (host(st, s) === u ? { kw: { sentinel: true } } : null) };
// There Is No Conflict
A.ASH_199 = { played: (st, c) => {
  const h = c.ev.host; if (h === undefined || !isUnit(st, h)) return;
  const ups = card(st, h).att.filter(x => x !== c.me);
  for (const up of pickMany(st, c.p, 'Return an upgrade to its owner\'s hand', ups, ups.length, { hint: 'foe' })) if (card(st, up).on === h && detach(st, up, 'hand')) say(st, `${nameOf(st, up)} returns to ${seatName(st, ownerOf(st, up))}'s hand`);
} };
// Rehabilitation
REG.delayed.ash200 = (st, f) => { if (isUnit(st, f.u) && ctrlOf(st, f.u) !== ownerOf(st, f.u)) takeControl(st, f.u, ownerOf(st, f.u)); };
E('ASH_200', (st, c) => {
  const t = pick(st, c, 'Choose a non-leader unit (-3/-0 for this phase, then take control of it)', all(st).filter(x => nonLeader(st, x)), { hint: 'foe' });
  if (t === null) return;
  stFx(st, t, -3, 0);
  if (isUnit(st, t) && takeControl(st, t, c.p)) addFx(st, { k: 'atRegroup', name: 'ash200', u: t, p: c.p });
});
