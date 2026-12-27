/**
 * cards-ibh.js — Intro Battle: Hoth (IBH): every card's abilities, registered in REG.abil like cards.js (see its header
 * for an entry's shape). Forceteki (server/game/cards/06_IBH) was read for each card.
 *
 * The set is two fixed decks (data.js STARTERS hothLeia, hothVader): IBH_001–052 Leia Organa's Rebels, IBH_053–104
 * Darth Vader's Imperials. Most cards are printed two or three times under different numbers; a repeat reuses the
 * first printing's entry. No card reprints an earlier set's card, and the set brings no new mechanic. Cards with only
 * keywords (Sentinel, Raid, Restore) or no text need no entry.
 */
import {
  card, data, P, say, isUnit, units, costOfCard, hasAspect, power, remaining, pickUnit, pickMany, yn,
  draw, topCards, discardFromHand, moveTo, damage, damageBase, healBase, heal, exhaust, ready, defeat, defeatAll, bounce,
  sweep, arenaOf, seatName, nameOf,
} from './core.js';
import { attackWith } from './rules.js';
import { A, E, opp, foes, mine, all, stFx, pick, nonLeader, ground, pickUnitOrBase, hitAny, canAttackU, opps, pickOpp } from './cards.js';

const space = (st, u) => arenaOf(st, u) === 'space';
/** "If you control a <aspect> unit" (the unit itself counts: Forceteki hasSomeArenaUnit). */
const controlsAspect = (st, p, asp) => units(st, p).some(u => hasAspect(st, u, asp));
/** Deal n damage to a base the player chooses (either one). */
const hitABase = (st, c, n) => { const b = pickUnitOrBase(st, c.p, `Deal ${n} damage to a base`, [], { hint: 'foe' }); if (b !== null) hitAny(st, b, n, c.p); };
/** "Attack with another <filter> unit. It gets +2/+0 for this attack." */
const attackPlus2 = (st, c, filter, prompt) => attackWith(st, c.p, { filter: u => u !== c.me && filter(u), p: 2, prompt });
/** The same card printed again in the set: the later number reuses the first one's entry. */
const same = (first, ...again) => { for (const id of again) A[id] = A[first]; };

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
A.IBH_001 = {   // Leia Organa, Get to Your Transports!
  lead: { action: [{ label: 'Heal 1 damage from a friendly unit', cost: { res: 1, exh: 1 }, run: (st, c) => { const t = pick(st, c, 'Heal 1 damage from a friendly unit', mine(st, c), { hint: 'heal' }); if (t !== null) heal(st, t, 1); } }] },
  // On Attack: exactly two friendly units if she has that many (Forceteki TargetMode.ExactlyVariable)
  unit: { attack: (st, c) => { const ms = mine(st, c); for (const t of pickMany(st, c.p, 'Heal 1 damage from a friendly unit', ms, 2, { min: Math.min(2, ms.length), hint: 'heal' })) heal(st, t, 1); } },
};
A.IBH_053 = {   // Darth Vader, Don't Fail Me Again
  lead: { action: [{ label: 'Deal 1 damage to a base', cost: { res: 1, exh: 1 }, run: (st, c) => hitABase(st, c, 1) }] },
  unit: { attack: (st, c) => hitABase(st, c, 2) },
};

// ---------------------------------------------------------------------------------------------
// Units: Leia Organa's deck (IBH_003–052)
// ---------------------------------------------------------------------------------------------
A.IBH_010 = { attack: (st, c) => { const t = c.ev.t; if (t !== 'base' && isUnit(st, t)) stFx(st, t, -2, 0, 'attack'); } };   // Han Solo: the defender gets -2/-0
same('IBH_010', 'IBH_042');
A.IBH_011 = { attack: (st, c) => {   // R2-D2, Known to Make Mistakes
  if (!controlsAspect(st, c.p, 'Command')) return;
  const t = pick(st, c, 'Exhaust an enemy ground unit that costs 4 or less', foes(st, c).filter(u => ground(st, u) && costOfCard(st, u) <= 4), { hint: 'foe' }); if (t !== null) exhaust(st, t);
} };
same('IBH_011', 'IBH_049');
A.IBH_015 = { defeated: (st, c) => healBase(st, c.p, 2) };   // Tauntaun Mount
same('IBH_015', 'IBH_028', 'IBH_051');
A.IBH_016 = { action: [{ label: 'Deal 3 damage to a space unit', cost: { exh: 1 }, run: (st, c) => { const t = pick(st, c, 'Deal 3 damage to a space unit', all(st).filter(x => space(st, x)), { hint: 'foe' }); if (t !== null) damage(st, t, 3); } }] };   // Ion Cannon
same('IBH_016', 'IBH_027');
A.IBH_019 = { played: (st, c) => { if (controlsAspect(st, c.p, 'Cunning')) draw(st, c.p, 1); } };   // C-3PO, Oh Dear, Oh Dear
same('IBH_019', 'IBH_041');
A.IBH_020 = { played: (st, c) => { const t = pick(st, c, 'You may deal 3 damage to a ground unit', all(st).filter(x => ground(st, x)), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 3); } };   // Luke Skywalker, Do You Read Me?
A.IBH_023 = { action: [{   // General Rieekan
  label: 'Attack with another Heroism unit (+2/+0)', cost: { exh: 1 },
  can: (st, c) => mine(st, c).some(u => u !== c.me && hasAspect(st, u, 'Heroism') && canAttackU(st, u)),
  run: (st, c) => attackPlus2(st, c, u => hasAspect(st, u, 'Heroism'), 'Attack with another Heroism unit (+2/+0)'),
}] };
same('IBH_023', 'IBH_036');
A.IBH_024 = { attack: (st, c) => hitABase(st, c, 1) };   // Rebellion Y-Wing
same('IBH_024', 'IBH_006', 'IBH_032');
A.IBH_031 = { played: (st, c) => { if (opps(st, c).some(q => card(st, P(st, c.p).base).d > card(st, P(st, q).base).d)) { ready(st, c.me); say(st, `${nameOf(st, c.me)} readies`); } } };   // Millennium Falcon, Bucket of Bolts

// ---------------------------------------------------------------------------------------------
// Units: Darth Vader's deck (IBH_055–104)
// ---------------------------------------------------------------------------------------------
A.IBH_060 = { attack: (st, c) => { if (controlsAspect(st, c.p, 'Aggression')) draw(st, c.p, 1); } };   // Admiral Piett, In Command Now
same('IBH_060', 'IBH_065');
A.IBH_062 = { action: [{ label: 'Heal 2 damage from a Villainy unit', cost: { exh: 1 }, run: (st, c) => { const t = pick(st, c, 'Heal 2 damage from a Villainy unit', all(st).filter(u => hasAspect(st, u, 'Villainy')), { hint: 'heal' }); if (t !== null) heal(st, t, 2); } }] };   // Imperial Deck Officer
same('IBH_062', 'IBH_100');
A.IBH_064 = { played: (st, c) => {   // Hoth Lieutenant: you may attack with another unit (+2/+0)
  if (mine(st, c).some(u => u !== c.me && canAttackU(st, u)) && yn(st, c.p, 'Attack with another unit (+2/+0)?')) attackPlus2(st, c, () => true, 'Attack with another unit (+2/+0)');
} };
same('IBH_064', 'IBH_092');
A.IBH_068 = { played: (st, c) => { if (!controlsAspect(st, c.p, 'Vigilance')) return; damageBase(st, pickOpp(st, c, 'General Veers: deal 2 damage to which enemy base?', { hint: 'foe' }), 2, { by: c.p }); healBase(st, c.p, 2); } };   // General Veers, Leading the Assault
same('IBH_068', 'IBH_088');
A.IBH_072 = { played: (st, c) => { for (const u of all(st).filter(x => x !== c.me)) damage(st, u, 1, { defer: true }); sweep(st); } };   // Avenger, Hunting the Rebels
A.IBH_082 = { defeated: (st, c) => { for (const q of opps(st, c)) { const t = pickUnit(st, q, 'Discard a card from your hand', P(st, q).hand, { hint: 'worst' }); if (t !== null) discardFromHand(st, q, t); } } };   // Admiral Ozzel
same('IBH_082', 'IBH_085');
A.IBH_099 = { played: (st, c) => { const t = pick(st, c, 'You may defeat a non-leader ground unit with 3 or less remaining HP', all(st).filter(u => nonLeader(st, u) && ground(st, u) && remaining(st, u) <= 3), { may: true, hint: 'foe' }); if (t !== null) defeat(st, t); } };   // Blizzard One

// ---------------------------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------------------------
// I'll Cover For You: exactly two enemy units if there are two (Forceteki TargetMode.ExactlyVariable)
E('IBH_005', (st, c) => { const fs = foes(st, c); const ts = pickMany(st, c.p, 'Deal 1 damage to an enemy unit', fs, 2, { min: Math.min(2, fs.length), hint: 'foe' }); for (const t of ts) damage(st, t, 1, { defer: true }); sweep(st); });
same('IBH_005', 'IBH_039');
// I've Found Them: reveal the top 3, draw a unit among them (if any), discard the rest
E('IBH_009', (st, c) => {
  const top = topCards(st, c.p, 3); if (!top.length) return;
  say(st, `${seatName(st, c.p)} reveals ${top.map(x => nameOf(st, x)).join(', ')}`);
  const us = top.filter(u => data(st, u).t === 'unit');
  const t = us.length ? pickUnit(st, c.p, 'Draw a unit revealed this way', us, { hint: 'best' }) : null;
  if (t !== null) { moveTo(st, t, 'hand'); say(st, `${seatName(st, c.p)} draws ${nameOf(st, t)}`); }
  for (const u of top.filter(x => x !== t)) moveTo(st, u, 'disc');
});
same('IBH_009', 'IBH_025');
E('IBH_013', (st, c) => { const t = pick(st, c, 'Heal 5 damage from a unit', all(st), { hint: 'heal' }); if (t !== null) heal(st, t, 5); });   // Recovery
E('IBH_018', (st, c) => { const t = pick(st, c, 'Exhaust an enemy ground unit', foes(st, c).filter(x => ground(st, x)), { hint: 'foe' }); if (t !== null) exhaust(st, t); });   // Go for the Legs
same('IBH_018', 'IBH_045');
E('IBH_021', (st, c) => { attackWith(st, c.p, { p: 2, prompt: 'Attack with a unit (+2/+0)' }); });   // Improvised Detonation
same('IBH_021', 'IBH_030');
// Watch This: the unit returns and each other enemy unit in its arena is exhausted at the same time
E('IBH_052', (st, c) => {
  const t = pick(st, c, 'Return a non-leader unit that costs 6 or less to its owner\'s hand', all(st).filter(u => nonLeader(st, u) && costOfCard(st, u) <= 6), { hint: 'foe' }); if (t === null) return;
  const a = arenaOf(st, t), others = foes(st, c).filter(u => u !== t && arenaOf(st, u) === a);
  bounce(st, t);
  for (const u of others) if (isUnit(st, u)) exhaust(st, u);
  if (others.length) say(st, `Each other enemy unit in the ${a} arena is exhausted`);
});
E('IBH_059', (st, c) => hitABase(st, c, 2));   // Target the Main Generator
same('IBH_059', 'IBH_071');
E('IBH_061', (st, c) => { const t = pick(st, c, 'Deal 3 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 3); });   // We're In Trouble
same('IBH_061', 'IBH_086');
E('IBH_066', (st, c) => { const t = pick(st, c, 'Heal 2 damage from a unit', all(st), { hint: 'heal' }); if (t !== null) heal(st, t, 2); });   // Too Strong for Blasters
same('IBH_066', 'IBH_091');
E('IBH_074', (st, c) => { draw(st, c.p, 2); const t = pickUnit(st, c.p, 'Discard a card from your hand', P(st, c.p).hand, { hint: 'worst' }); if (t !== null) discardFromHand(st, c.p, t); });   // I Want Proof, Not Leads
same('IBH_074', 'IBH_102');
// You Have Failed Me: defeat a friendly unit; if it was, ready a friendly unit with 5 or less power
E('IBH_095', (st, c) => {
  const f = pick(st, c, 'Defeat a friendly unit', mine(st, c), { hint: 'sac' }); if (f === null || !defeat(st, f)) return;
  const t = pick(st, c, 'Ready a friendly unit with 5 or less power', mine(st, c).filter(u => power(st, u) <= 5), { hint: 'ally' }); if (t !== null) ready(st, t);
});
// The Desolation of Hoth: up to 2 enemy units that each cost 3 or less, defeated together
E('IBH_104', (st, c) => defeatAll(st, pickMany(st, c.p, 'Defeat an enemy unit that costs 3 or less', foes(st, c).filter(u => costOfCard(st, u) <= 3), 2, { hint: 'foe' })));
