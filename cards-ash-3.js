/**
 * cards-ash-3.js — Ashes of the Empire ASH_141–200 (see cards-ash.js). Keywords only (no entry): TIE Striker, Tempest
 * Lieutenant, Praetorian Elite, Honorable Nite Owl, Alamite Hunter, Ewok Warrior, Shydopp Pirate Skiff, Wookiee
 * Chieftain, Fennec Shand, Emperor's Champion; vanilla: Inspired Recruit, Peridea Bandit.
 *
 * Engine hooks these cards brought (core.js / rules.js):
 *   moreDamage(src, u, n)  "it takes twice as much damage instead" (Deadly Vulnerability: core.js damage)
 *   loseKw(src, u)         keywords a constant ability takes away (Deadly Vulnerability: the attacker loses Overwhelm)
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
import { E, foes, mine, all, stFx, pick, nonLeader, ground, pickUnitOrBase, hitAny, divide, pickUpgrade, host, readyResOf, pickOpp } from './cards.js';

const A = REG.abil;
const others = c => mine(c).filter(u => u !== c.me);
/** "(You may) give N Advantage tokens to a unit" (cands: the units it may go to). */
const advTo = (c, n, cands, may, prompt) => {
  const t = pick(c, prompt || `${may ? 'You may give' : 'Give'} ${n === 1 ? 'an Advantage token' : `${n} Advantage tokens`} to a unit`, cands, { may, hint: 'ally' });
  if (t !== null) giveAdv(t, n);
  return t;
};
/** "You may deal N damage to a unit" (cands); returns the unit or null. */
const mayHit = (c, n, cands, prompt) => {
  const t = pick(c, prompt || `You may deal ${n} damage to a unit`, cands, { may: true, hint: 'foe' });
  if (t !== null) damage(t, n);
  return t;
};
/** Player q discards a card of their choice from their hand; returns it or null. */
const discardOne = q => {
  if (!P(q).hand.length) return null;
  const u = pickUnit(q, 'Discard a card from your hand', P(q).hand, { hint: 'worst' });
  if (u !== null) discardFromHand(q, u);
  return u;
};
/** A friendly upgrade: an upgrade card you control, or a token on a unit you control. */
const friendlyUp = p => it => (it.k === 'up' ? card(it.up).ctrl === p : ctrlOf(it.u) === p);
/** The host of an upgrade, while it still has its abilities. */
const liveHost = s => { const h = host(s); return h !== undefined && isUnit(h) && !abilLost(h) ? h : undefined; };

// Mortar Trooper
A.ASH_142 = { action: [{ label: 'Deal 1 damage to each of up to 3 ground units', cost: { exh: 1 }, run: c => {
  const ts = pickMany(c.p, 'Deal 1 damage to a ground unit', all().filter(ground), 3, { hint: 'foe' });
  for (const t of ts) damage(t, 1, { defer: true });
  sweep();
} }] };
// Vane's Snub Fighter, Brash and Proud
A.ASH_144 = { when: [{ ev: 'attackEnds', if: c => c.ev.p === c.p && c.ev.toBase > 0 && isUnit(c.me), run: c => giveAdv(c.me) }] };
// Justifier, Relentless
const justifier = c => {
  const t = mayHit(c, 1, all());
  if (t !== null && !isUnit(t)) advTo(c, 1, all(), false);
};
A.ASH_146 = { played: justifier, attack: justifier };
// The Cyborg Mech, Mysterious Threat: the unit chosen decides the mode (2 to an undamaged, 5 to a damaged ground unit)
A.ASH_147 = { played: c => {
  const t = pick(c, 'Deal 2 damage to an undamaged ground unit or 5 damage to a damaged one', all().filter(ground), { hint: 'foe' });
  if (t !== null) damage(t, isDamaged(t) ? 5 : 2);
} };
// Ninth Sister, Hulking Inquisitor
A.ASH_148 = { played: c => {
  const q = pickOpp(c, 'Which opponent discards a card from their hand?', { filter: x => P(x).hand.length > 0 });
  const d = discardOne(q);
  const n = d === null ? 0 : costOfCard(d);
  if (n > 0 && all().length && yn(c.p, `Deal ${n} damage divided as you choose among any number of units?`, { src: c.me })) divide(c.p, n, () => all(), 'Deal damage to a unit');
} };
// Eviscerator, Burn Them Away: advStay keeps the Advantage tokens on friendly units (core.js advAttackEnds)
const eviscerate = c => { for (const u of others(c)) giveAdv(u, 2); };
A.ASH_149 = { advStay: true, played: eviscerate, attack: eviscerate };
// Deadly Vulnerability
A.ASH_150 = {
  moreDamage: (s, u, n) => (host(s) === u ? 2 * n : n),
  loseKw: (s, u) => { const a = G().atk; return a && a.u === u && host(s) !== undefined && (a.t === host(s) || a.t2 === host(s)) ? ['overwhelm'] : null; },
};
// Operation Cinder
E('ASH_151', c => { damageBase(c.p, 5, { by: c.p }); for (const u of all()) damage(u, 5, { defer: true }); sweep(); });
// Green Leader, Crynyd's Sacrifice
A.ASH_153 = { defeated: c => { mayHit(c, 2, all()); } };
// Grogu, Yes. Yes. Yes.
A.ASH_155 = { when: [{ ev: 'takeInit', if: c => c.ev.p === c.p && mine(c).some(u => canAttack(u)), run: c => attackWith(c.p, { may: true, prompt: 'Grogu: you may attack with a unit' }) }] };
// R5-D4, Built for Adventure
A.ASH_156 = { attack: c => {
  const t = c.ev.t;
  if (t === 'base' || t === undefined || !isUnit(t)) return;
  for (const it of upgradesOn(t)) if (isUnit(t)) defeatUpgrade(it);
} };
// Danger Squadron Wingmen
A.ASH_157 = { attack: c => { advTo(c, 1, all().filter(u => u !== c.me), true, 'You may give an Advantage token to another unit'); } };
// Han Solo, It'll Work
A.ASH_158 = { played: c => { damage(c.me, 3); advTo(c, 3, all(), false); } };
// Alphabet Squadron U-Wing, Quiet Devotion
A.ASH_159 = { when: [{ ev: 'regroupStart', if: () => all().length > 0, run: c => { advTo(c, 1, all(), false); } }] };
// Kachirho Militia: Forceteki readies it when the attack is declared (once each round, used up even if it was ready)
A.ASH_160 = { when: [{ ev: 'attackBegins', if: c => {
  const a = G().atk; if (!a || c.ev.t !== 'base' || ctrlOf(c.ev.u) === c.p || arenaOf(c.ev.u) !== 'ground') return false;
  return (a.q ?? other(ctrlOf(c.ev.u))) === c.p && card(c.me).ashKach !== G().round;
}, run: c => { card(c.me).ashKach = G().round; ready(c.me); say(`${nameOf(c.me)} readies`); } }] };
// Zeb Orrelios, Fists Work Every Time: a friendly upgrade card or token upgrade defeated (also with its unit), one trigger each
const zebHit = c => { const t = pickUnitOrBase(c.p, 'Deal 1 damage to a base', [], { hint: 'foe' }); if (t !== null) hitAny(t, 1, c.p); };
A.ASH_161 = {
  played: c => { advTo(c, 3, all().filter(u => u !== c.me), false, 'Give 3 Advantage tokens to another unit'); },
  when: [
    { ev: 'upgradeDefeated', if: c => card(c.ev.up).ctrl === c.p, run: zebHit },
    { ev: 'tokenUpgradeDefeated', if: c => c.ev.ctrl === c.p, run: c => { for (let i = 0; i < (c.ev.n || 1); i++) zebHit(c); } },
    { ev: 'unitDefeated', if: c => c.ev.u !== c.me && (c.ev.ups.some(up => card(up).ctrl === c.p) || (c.ev.ctrl === c.p && (c.ev.ex + c.ev.sh + (c.ev.adv || 0)) > 0)), run: c => {
      const n = c.ev.ups.filter(up => card(up).ctrl === c.p).length + (c.ev.ctrl === c.p ? c.ev.ex + c.ev.sh + (c.ev.adv || 0) : 0);
      for (let i = 0; i < n; i++) zebHit(c);
    } },
  ],
};
// Rash Action: the gained When Attack Ends is a delayed effect on this attack's end
DELAYED.ash162 = { label: 'Rash Action: the opponent whose base was damaged discards a card', if: (f, d) => d.u === f.u, run: (f, d) => { if (d.toBase > 0 && d.q !== undefined && d.q !== f.p) discardOne(d.q); } };
E('ASH_162', c => attackWith(c.p, { p: 1, before: u => addFx({ k: 'delayed', ev: 'attackEnds', p: c.p, name: 'ash162', u, until: 'attack' }) }));
// Reckless Sacrifice
E('ASH_163', c => {
  const us = P(c.p).hand.filter(u => data(u).t === 'unit');
  if (!us.length) { say(`${seatName(c.p)} has no unit to discard`); return; }
  const d = pickUnit(c.p, 'Discard a unit from your hand', us, { hint: 'worst' });
  if (d === null) return;
  discardFromHand(c.p, d);
  const t = pick(c, `Deal 5 damage to a unit that costs more than ${costOfCard(d)}`, all().filter(u => costOfCard(u) > costOfCard(d)), { hint: 'foe' });
  if (t !== null) damage(t, 5);
});
// Clan Vizsla Soldier
A.ASH_165 = { defeated: c => {
  if (!all().some(u => upgradesOn(u).length)) return;
  const it = pickUpgrade(c.p, 'You may defeat an upgrade', all(), { may: true, hint: 'foe' });
  if (it) defeatUpgrade(it);
} };
// Flarestar Attack Shuttle
const flarestar = c => { advTo(c, 1, all(), true); };
A.ASH_167 = { played: flarestar, defeated: flarestar };
// Migs Mayfeld, How About a Toast?
A.ASH_168 = { attack: c => { const t = c.ev.t; if (t !== 'base' && t !== undefined && isUnit(t)) damage(t, isUpgraded(c.me) ? 2 : 1); } };
// Axe Woves, Undaunted
A.ASH_169 = { when: [{ ev: 'drew', if: c => c.ev.p === c.p, run: c => giveAdv(c.me) }] };
// Desert Sharpshooter
A.ASH_170 = { played: c => { mayHit(c, 2, all().filter(u => ground(u) && isUpgraded(u)), 'You may deal 2 damage to an upgraded ground unit'); } };
// Pegasus Tri-Wing
A.ASH_171 = { played: c => {
  if (!all().some(u => upgradesOn(u).some(friendlyUp(c.p)))) return;
  const it = pickUpgrade(c.p, 'You may defeat a friendly upgrade (then ready Pegasus Tri-Wing)', all(), { may: true, hint: 'ally', filter: friendlyUp(c.p) });
  if (!it) return;
  const before = upgradesOn(it.u).length;
  defeatUpgrade(it);
  if (upgradesOn(it.u).length < before || !isUnit(it.u)) ready(c.me);
} };
// Razor Crest, Outfitted Armament
A.ASH_172 = { attack: c => {
  if (!P(c.p).hand.length) return;
  const d = pickUnit(c.p, 'You may discard a card from your hand (Razor Crest gets +2/+0 for this attack)', P(c.p).hand, { may: true, hint: 'worst' });
  if (d === null) return;
  discardFromHand(c.p, d);
  stFx(c.me, 2, 0, 'attack');
} };
// StarFortress Heavy Bomber
A.ASH_174 = { played: c => { mayHit(c, 6, all().filter(u => ground(u) && !isUnique(u)), 'You may deal 6 damage to a non-unique ground unit'); } };
// Imposing Scout Walker
A.ASH_176 = { played: c => {
  const t = mayHit(c, 3, all().filter(ground), 'You may deal 3 damage to a ground unit');
  if (t !== null && !isUnit(t)) giveAdv(c.me, 3);
} };
// Onyx Cinder
A.ASH_177 = { stat: (s, u) => (u !== s && isUnit(u) && ctrlOf(u) === ctrlOf(s) ? { kw: { hidden: true } } : null) };
// Knobby White Ice Spider
A.ASH_178 = { played: c => { const n = foes(c).length; if (n) giveAdv(c.me, n); } };
// Boba Fett's Rancor, Emotionally Complex Creature
A.ASH_179 = {
  played: c => {
    damageBase(c.p, 5, { by: c.p });
    const t = pick(c, 'Deal 5 damage to an enemy ground unit, then 5 more to it', foes(c).filter(ground), { hint: 'foe' });
    if (t === null) return;
    damage(t, 5);
    if (isUnit(t)) damage(t, 5);
  },
  attack: c => {
    const n = Math.floor(baseDmg(c.p) / 5);
    if (n <= 0 || !yn(c.p, `Deal ${n} damage to a base?`, { src: c.me })) return;
    const t = pickUnitOrBase(c.p, `Deal ${n} damage to a base`, [], { hint: 'foe' });
    if (t !== null) hitAny(t, n, c.p);
  },
};
// Bokken Saber
A.ASH_180 = { when: [{ ev: 'attackEnds', if: c => liveHost(c.me) !== undefined && c.ev.u === host(c.me), run: c => giveAdv(host(c.me)) }] };
// Mark My Words ("Attach to a damaged unit": rules.js upgradeHosts)
A.ASH_181 = { stat: (s, u) => (host(s) === u ? { kw: { overwhelm: true } } : null) };
// Unfettered Ambition
A.ASH_182 = { played: c => { const h = c.ev.host; if (h === undefined || !isUnit(h)) return; const n = upgradesOn(h).filter(it => it.k !== 'adv').length; if (n) giveAdv(h, n); } };
// Whistling Birds
A.ASH_183 = { when: [{ ev: 'attackEnds', if: c => liveHost(c.me) !== undefined && c.ev.u === host(c.me) && c.ev.toBase > 0 && c.ev.q !== undefined && c.ev.q !== c.p, run: c => {
  const z = arenaOf(host(c.me));
  for (const u of units(c.ev.q).filter(x => arenaOf(x) === z)) damage(u, 2, { defer: true });
  sweep();
} }] };
// Follow Me
E('ASH_184', c => { attackWith(c.p); if (all().length) advTo(c, 3, all(), false); });
// Intimidation
E('ASH_185', c => { if (mine(c).some(u => power(u) >= 4)) draw(c.p, 2); else say(`${seatName(c.p)} controls no unit with 4 or more power`); });
// Treacherous Minefield: the units in that arena now (Forceteki getArenaUnits when it resolves)
GRANTS.ash186 = c => damage(c.me, 2);
E('ASH_186', c => {
  const v = choose(c.p, 'Choose an arena', [['ground', 'The ground arena'], ['space', 'The space arena']]);
  const z = v === 'sspace' ? 'space' : 'ground';
  for (const u of all().filter(x => arenaOf(x) === z)) addFx({ k: 'grant', u, key: 'attack', name: 'ash186', until: 'phase' });
  say(`For this phase, each unit in the ${z} arena gains "On Attack: Deal 2 damage to this unit"`);
});
// Reckoning
E('ASH_187', c => {
  const n = mine(c).reduce((s, u) => s + card(u).d, 0);
  const t = pick(c, `Deal ${n} damage to a unit`, all(), { hint: 'foe' });
  if (t !== null) damage(t, n);
});
// Galvanized Leap
E('ASH_188', c => {
  const t = pick(c, 'Ready a unit that was damaged this phase', all().filter(u => (ph().damaged || []).includes(u)), { hint: 'ally' });
  if (t !== null) { ready(t); say(`${nameOf(t)} readies`); }
});
// Emperor's Messenger
A.ASH_189 = { attack: c => readyResOf(c, 1) };
// Shin Hati's Fiend Fighter, Compact and Agile: 2 if it was defeated in combat (Forceteki DefeatSourceType.Attack), else 3
A.ASH_191 = { defeated: c => {
  const a = G().atk, combat = !!(a && a.combat && [a.u, a.t, a.t2].includes(c.me));
  if (!all().length) return;
  const t = pick(c, `You may give ${combat ? 2 : 3} Advantage tokens to a unit`, all(), { may: true, hint: 'ally' });
  if (t === null) return;
  const n = combat ? 2 : num(c.p, 'How many Advantage tokens (2, or 3 instead)?', 2, 3);
  giveAdv(t, n);
} };
// Snub Fighter Squadron
A.ASH_194 = { played: c => { const t = pick(c, 'Deal 1 damage to a space unit', all().filter(u => arenaOf(u) === 'space'), { hint: 'foe' }); if (t !== null) damage(t, 1); } };
// Helgait, Dooku was a Visionary: its power as it last was in play
A.ASH_195 = { defeated: c => {
  let left = (c.ev.lki && c.ev.lki.p) || 0;
  if (left <= 0 || !mine(c).length || !yn(c.p, `Distribute ${left} Advantage tokens among friendly units?`, { src: c.me })) return;
  while (left > 0 && mine(c).length) {
    const t = pick(c, `Give Advantage tokens to a friendly unit (${left} left)`, mine(c), { hint: 'ally' });
    if (t === null) break;
    const k = left === 1 ? 1 : num(c.p, `How many to ${nameOf(t)}?`, 1, left);
    giveAdv(t, k); left -= k;
  }
} };
// Gorian Shard's Corsair, Pirate Warship
const corsair = c => { mayHit(c, 2, all()); };
A.ASH_196 = { unprevBy: (s, d) => card(d).ctrl === ctrlOf(s) && hasTrait(d, 'Underworld'), played: corsair, attack: corsair };
// Executor, Final Destruction of the Alliance: upgrades include token upgrades (Forceteki: a unit's upgrades)
A.ASH_197 = {
  stat: (s, u) => (u === s ? { p: units(ctrlOf(s)).filter(x => x !== s).reduce((n, x) => n + upgradesOn(x).length, 0) } : null),
  played: c => { for (const u of others(c)) giveAdv(u); },
};
// Nowhere to Hide
A.ASH_198 = { stat: (s, u) => (host(s) === u ? { kw: { sentinel: true } } : null) };
// There Is No Conflict
A.ASH_199 = { played: c => {
  const h = c.ev.host; if (h === undefined || !isUnit(h)) return;
  const ups = card(h).ups.filter(x => x !== c.me);
  for (const up of pickMany(c.p, 'Return an upgrade to its owner\'s hand', ups, ups.length, { hint: 'foe' })) if (card(up).on === h && detach(up, 'hand')) say(`${nameOf(up)} returns to ${seatName(ownerOf(up))}'s hand`);
} };
// Rehabilitation
REG.delayed.ash200 = f => { if (isUnit(f.u) && ctrlOf(f.u) !== ownerOf(f.u)) takeControl(f.u, ownerOf(f.u)); };
E('ASH_200', c => {
  const t = pick(c, 'Choose a non-leader unit (-3/-0 for this phase, then take control of it)', all().filter(nonLeader), { hint: 'foe' });
  if (t === null) return;
  stFx(t, -3, 0);
  if (isUnit(t) && takeControl(t, c.p)) addFx({ k: 'atRegroup', name: 'ash200', u: t, p: c.p });
});
