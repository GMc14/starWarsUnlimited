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

const space = u => arenaOf(u) === 'space';
/** "If you control a <aspect> unit" (the unit itself counts: Forceteki hasSomeArenaUnit). */
const controlsAspect = (p, asp) => units(p).some(u => hasAspect(u, asp));
/** Deal n damage to a base the player chooses (either one). */
const hitABase = (c, n) => { const b = pickUnitOrBase(c.p, `Deal ${n} damage to a base`, [], { hint: 'foe' }); if (b !== null) hitAny(b, n, c.p); };
/** "Attack with another <filter> unit. It gets +2/+0 for this attack." */
const attackPlus2 = (c, filter, prompt) => attackWith(c.p, { filter: u => u !== c.me && filter(u), p: 2, prompt });
/** The same card printed again in the set: the later number reuses the first one's entry. */
const same = (first, ...again) => { for (const id of again) A[id] = A[first]; };

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
A.IBH_001 = {   // Leia Organa, Get to Your Transports!
  lead: { action: [{ label: 'Heal 1 damage from a friendly unit', cost: { res: 1, exh: 1 }, run: c => { const t = pick(c, 'Heal 1 damage from a friendly unit', mine(c), { hint: 'heal' }); if (t !== null) heal(t, 1); } }] },
  // On Attack: exactly two friendly units if she has that many (Forceteki TargetMode.ExactlyVariable)
  unit: { attack: c => { const ms = mine(c); for (const t of pickMany(c.p, 'Heal 1 damage from a friendly unit', ms, 2, { min: Math.min(2, ms.length), hint: 'heal' })) heal(t, 1); } },
};
A.IBH_053 = {   // Darth Vader, Don't Fail Me Again
  lead: { action: [{ label: 'Deal 1 damage to a base', cost: { res: 1, exh: 1 }, run: c => hitABase(c, 1) }] },
  unit: { attack: c => hitABase(c, 2) },
};

// ---------------------------------------------------------------------------------------------
// Units: Leia Organa's deck (IBH_003–052)
// ---------------------------------------------------------------------------------------------
A.IBH_010 = { attack: c => { const t = c.ev.t; if (t !== 'base' && isUnit(t)) stFx(t, -2, 0, 'attack'); } };   // Han Solo: the defender gets -2/-0
same('IBH_010', 'IBH_042');
A.IBH_011 = { attack: c => {   // R2-D2, Known to Make Mistakes
  if (!controlsAspect(c.p, 'Command')) return;
  const t = pick(c, 'Exhaust an enemy ground unit that costs 4 or less', foes(c).filter(u => ground(u) && costOfCard(u) <= 4), { hint: 'foe' }); if (t !== null) exhaust(t);
} };
same('IBH_011', 'IBH_049');
A.IBH_015 = { defeated: c => healBase(c.p, 2) };   // Tauntaun Mount
same('IBH_015', 'IBH_028', 'IBH_051');
A.IBH_016 = { action: [{ label: 'Deal 3 damage to a space unit', cost: { exh: 1 }, run: c => { const t = pick(c, 'Deal 3 damage to a space unit', all().filter(space), { hint: 'foe' }); if (t !== null) damage(t, 3); } }] };   // Ion Cannon
same('IBH_016', 'IBH_027');
A.IBH_019 = { played: c => { if (controlsAspect(c.p, 'Cunning')) draw(c.p, 1); } };   // C-3PO, Oh Dear, Oh Dear
same('IBH_019', 'IBH_041');
A.IBH_020 = { played: c => { const t = pick(c, 'You may deal 3 damage to a ground unit', all().filter(ground), { may: true, hint: 'foe' }); if (t !== null) damage(t, 3); } };   // Luke Skywalker, Do You Read Me?
A.IBH_023 = { action: [{   // General Rieekan
  label: 'Attack with another Heroism unit (+2/+0)', cost: { exh: 1 },
  can: c => mine(c).some(u => u !== c.me && hasAspect(u, 'Heroism') && canAttackU(u)),
  run: c => attackPlus2(c, u => hasAspect(u, 'Heroism'), 'Attack with another Heroism unit (+2/+0)'),
}] };
same('IBH_023', 'IBH_036');
A.IBH_024 = { attack: c => hitABase(c, 1) };   // Rebellion Y-Wing
same('IBH_024', 'IBH_006', 'IBH_032');
A.IBH_031 = { played: c => { if (opps(c).some(q => card(P(c.p).base).d > card(P(q).base).d)) { ready(c.me); say(`${nameOf(c.me)} readies`); } } };   // Millennium Falcon, Bucket of Bolts

// ---------------------------------------------------------------------------------------------
// Units: Darth Vader's deck (IBH_055–104)
// ---------------------------------------------------------------------------------------------
A.IBH_060 = { attack: c => { if (controlsAspect(c.p, 'Aggression')) draw(c.p, 1); } };   // Admiral Piett, In Command Now
same('IBH_060', 'IBH_065');
A.IBH_062 = { action: [{ label: 'Heal 2 damage from a Villainy unit', cost: { exh: 1 }, run: c => { const t = pick(c, 'Heal 2 damage from a Villainy unit', all().filter(u => hasAspect(u, 'Villainy')), { hint: 'heal' }); if (t !== null) heal(t, 2); } }] };   // Imperial Deck Officer
same('IBH_062', 'IBH_100');
A.IBH_064 = { played: c => {   // Hoth Lieutenant: you may attack with another unit (+2/+0)
  if (mine(c).some(u => u !== c.me && canAttackU(u)) && yn(c.p, 'Attack with another unit (+2/+0)?')) attackPlus2(c, () => true, 'Attack with another unit (+2/+0)');
} };
same('IBH_064', 'IBH_092');
A.IBH_068 = { played: c => { if (!controlsAspect(c.p, 'Vigilance')) return; damageBase(pickOpp(c, 'General Veers: deal 2 damage to which enemy base?', { hint: 'foe' }), 2, { by: c.p }); healBase(c.p, 2); } };   // General Veers, Leading the Assault
same('IBH_068', 'IBH_088');
A.IBH_072 = { played: c => { for (const u of all().filter(x => x !== c.me)) damage(u, 1, { defer: true }); sweep(); } };   // Avenger, Hunting the Rebels
A.IBH_082 = { defeated: c => { for (const q of opps(c)) { const t = pickUnit(q, 'Discard a card from your hand', P(q).hand, { hint: 'worst' }); if (t !== null) discardFromHand(q, t); } } };   // Admiral Ozzel
same('IBH_082', 'IBH_085');
A.IBH_099 = { played: c => { const t = pick(c, 'You may defeat a non-leader ground unit with 3 or less remaining HP', all().filter(u => nonLeader(u) && ground(u) && remaining(u) <= 3), { may: true, hint: 'foe' }); if (t !== null) defeat(t); } };   // Blizzard One

// ---------------------------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------------------------
// I'll Cover For You: exactly two enemy units if there are two (Forceteki TargetMode.ExactlyVariable)
E('IBH_005', c => { const fs = foes(c); const ts = pickMany(c.p, 'Deal 1 damage to an enemy unit', fs, 2, { min: Math.min(2, fs.length), hint: 'foe' }); for (const t of ts) damage(t, 1, { defer: true }); sweep(); });
same('IBH_005', 'IBH_039');
// I've Found Them: reveal the top 3, draw a unit among them (if any), discard the rest
E('IBH_009', c => {
  const top = topCards(c.p, 3); if (!top.length) return;
  say(`${seatName(c.p)} reveals ${top.map(nameOf).join(', ')}`);
  const us = top.filter(u => data(u).t === 'unit');
  const t = us.length ? pickUnit(c.p, 'Draw a unit revealed this way', us, { hint: 'best' }) : null;
  if (t !== null) { moveTo(t, 'hand'); say(`${seatName(c.p)} draws ${nameOf(t)}`); }
  for (const u of top.filter(x => x !== t)) moveTo(u, 'disc');
});
same('IBH_009', 'IBH_025');
E('IBH_013', c => { const t = pick(c, 'Heal 5 damage from a unit', all(), { hint: 'heal' }); if (t !== null) heal(t, 5); });   // Recovery
E('IBH_018', c => { const t = pick(c, 'Exhaust an enemy ground unit', foes(c).filter(ground), { hint: 'foe' }); if (t !== null) exhaust(t); });   // Go for the Legs
same('IBH_018', 'IBH_045');
E('IBH_021', c => { attackWith(c.p, { p: 2, prompt: 'Attack with a unit (+2/+0)' }); });   // Improvised Detonation
same('IBH_021', 'IBH_030');
// Watch This: the unit returns and each other enemy unit in its arena is exhausted at the same time
E('IBH_052', c => {
  const t = pick(c, 'Return a non-leader unit that costs 6 or less to its owner\'s hand', all().filter(u => nonLeader(u) && costOfCard(u) <= 6), { hint: 'foe' }); if (t === null) return;
  const a = arenaOf(t), others = foes(c).filter(u => u !== t && arenaOf(u) === a);
  bounce(t);
  for (const u of others) if (isUnit(u)) exhaust(u);
  if (others.length) say(`Each other enemy unit in the ${a} arena is exhausted`);
});
E('IBH_059', c => hitABase(c, 2));   // Target the Main Generator
same('IBH_059', 'IBH_071');
E('IBH_061', c => { const t = pick(c, 'Deal 3 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 3); });   // We're In Trouble
same('IBH_061', 'IBH_086');
E('IBH_066', c => { const t = pick(c, 'Heal 2 damage from a unit', all(), { hint: 'heal' }); if (t !== null) heal(t, 2); });   // Too Strong for Blasters
same('IBH_066', 'IBH_091');
E('IBH_074', c => { draw(c.p, 2); const t = pickUnit(c.p, 'Discard a card from your hand', P(c.p).hand, { hint: 'worst' }); if (t !== null) discardFromHand(c.p, t); });   // I Want Proof, Not Leads
same('IBH_074', 'IBH_102');
// You Have Failed Me: defeat a friendly unit; if it was, ready a friendly unit with 5 or less power
E('IBH_095', c => {
  const f = pick(c, 'Defeat a friendly unit', mine(c), { hint: 'sac' }); if (f === null || !defeat(f)) return;
  const t = pick(c, 'Ready a friendly unit with 5 or less power', mine(c).filter(u => power(u) <= 5), { hint: 'ally' }); if (t !== null) ready(t);
});
// The Desolation of Hoth: up to 2 enemy units that each cost 3 or less, defeated together
E('IBH_104', c => defeatAll(pickMany(c.p, 'Defeat an enemy unit that costs 3 or less', foes(c).filter(u => costOfCard(u) <= 3), 2, { hint: 'foe' })));
