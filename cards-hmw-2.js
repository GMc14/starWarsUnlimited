/**
 * cards-hmw-2.js — Homeworlds HMW_091–180 (see cards-hmw.js). Keywords only or no text: Secessionist Convert, Ewok
 * Brigade, Auzituck Avenger, Mace Windu, Arena Reek, Tibidee Mate, Flock of Mynocks, Assault Frigate, Banking Clan
 * Warship, Outer Rim Garrison, Filthy Dianoga, Corpo Thugs, Champions of Endor, Dune Sea Nomads, Maul, Fennec Shand,
 * Desperate Nantex, Feisty Blurrg.
 */
import {
  G, card, data, nameOf, ctrlOf, P, say, isLeader, isUnit, units, hasTrait, hasAspect, costOfCard, power, isDamaged, kwOf, yn,
  choose, topCards, addResource, damage, damageBase, healBase, heal, giveShield, giveWeak, beasts, exhaust, ready, defeat, arenaOf,
  ph, seatName, opponents, players, discardFromHand, draw, resources, hasInitiative, reveal, sweep, traitsOf, pickUnit, moveTo,
  upgradesOn, readyRes, leadersHome, leaderCards, baseHp, baseDmg, takeControl, remaining, defeatUpgrade, CARDS, pickMany, abilLost,
  KEYWORD_NAMES,
} from './core.js';
import { attackWith, playCard, canPlay, canPayN, pay, funds } from './rules.js';
import { A, E, foes, mine, all, stFx, kwFx, pick, nonLeader, ground, atkNow, peek, pickUnitOrBase, hitAny, playFromHand, searchTop, host, pickOpp, canAttackU, opps } from './cards.js';

const unitCard = u => data(u).t === 'unit';
const others = c => mine(c).filter(u => u !== c.me);
const baseHas = (p, tr) => hasTrait(P(p).base, tr);
const resourceTop = (p, o = {}) => { const top = topCards(p, 1)[0]; if (top === undefined) return null; addResource(p, top, o); say(`${seatName(p)} resources the top card of their deck`); return top; };

// ---------------------------------------------------------------------------------------------
// Vigilance
// ---------------------------------------------------------------------------------------------
// Pelta Relief Frigate
A.HMW_091 = { played: c => {
  if (baseDmg(c.p) > 0) healBase(c.p, 2);
  const t = pick(c, 'Heal 2 damage from a friendly unit', mine(c).filter(isDamaged), { hint: 'heal' }); if (t !== null) heal(t, 2);
} };
// Starlit Purrgil (Restore 2: from the card data)
A.HMW_092 = { played: c => { const t = pick(c, 'You may exhaust a unit', all(), { may: true, hint: 'foe' }); if (t !== null) { exhaust(t); say(`${nameOf(t)} is exhausted`); } } };
// Sando Aqua Monster (Grit: from the card data)
A.HMW_094 = { played: c => {
  if (!baseHas(c.p, 'Naboo')) return;
  const got = []; let sum = 0;
  for (;;) {
    const cs = all().filter(u => ground(u) && !got.includes(u) && sum + power(u) <= power(c.me));   // itself too (Forceteki)
    const t = pick(c, `You may defeat a ground unit (combined power ${sum} of up to ${power(c.me)})`, cs, { may: true, hint: 'foe' });
    if (t === null) break;
    got.push(t); sum += power(t);
  }
  for (const u of got) defeat(u);
  if (sum && isUnit(c.me)) damage(c.me, sum);
} };
// Carbonite Chamber (Fortify)
A.HMW_095 = { action: [{ label: 'Defeat Carbonite Chamber: a non-Vehicle unit doesn\'t ready during the next regroup phase', cost: { defeatThis: 1 }, can: () => all().some(u => !hasTrait(u, 'Vehicle')), run: c => {
  const t = pick(c, 'Choose a non-Vehicle unit: it doesn\'t ready during the next regroup phase', all().filter(u => !hasTrait(u, 'Vehicle')), { hint: 'foe' });
  if (t !== null) { G().fx.push({ k: 'noReady', u: t, until: 'regroup' }); say(`${nameOf(t)} doesn't ready during the next regroup phase`); }
} }] };
// Devotion: a reprint of SOR_070 (cards-hmw.js REPRINTS)
// Dire Prowess
A.HMW_097 = { played: c => { const t = pick(c, 'You may give a Weakness token to a unit', all(), { may: true, hint: 'foe' }); if (t !== null) giveWeak(t); } };
// Resonate
E('HMW_098', c => {
  const lt = leaderCards(c.p).flatMap(traitsOf);
  if (!mine(c).some(u => nonLeader(u) && traitsOf(u).some(t => lt.includes(t)))) return;
  const t = pickUnitOrBase(c.p, 'Heal 4 damage from a unit or base', all(), { hint: 'heal' });
  if (t === null) return; if (typeof t === 'string') healBase(Number(t.slice(1)), 4); else heal(t, 4);
});
// Always a Bigger Fish
E('HMW_099', c => {
  const t = pick(c, 'Defeat a friendly Creature unit', mine(c).filter(u => hasTrait(u, 'Creature')), { hint: 'sac' });
  if (t === null) return;
  const n = costOfCard(t);
  if (!defeat(t)) return;
  playFromHand(c.p, { filter: u => unitCard(u) && hasTrait(u, 'Creature') && costOfCard(u) <= n + 3, free: true, prompt: `Play a Creature unit that costs ${n + 3} or less for free` });
});
// Torrent
E('HMW_100', c => { const t = pick(c, 'Give a Weakness token to a unit', all(), { hint: 'foe' }); if (t !== null) giveWeak(t, baseHas(c.p, 'Naboo') ? 2 : 1); });
// Trust Yourself
E('HMW_101', c => { const t = pick(c, 'Give a Shield token to a unit', all(), { hint: 'ally' }); if (t !== null) giveShield(t); searchTop(c.p, 3, () => true, 1); });
// Dragon's Might
E('HMW_102', c => { const t = pick(c, 'Defeat a non-leader unit with 4 or less power', all().filter(u => nonLeader(u) && power(u) <= 4), { hint: 'foe' }); if (t !== null) defeat(t); });

// ---------------------------------------------------------------------------------------------
// Command
// ---------------------------------------------------------------------------------------------
// Disposable B1
A.HMW_103 = { played: c => { if ((ph().entered || []).some(e => e.u !== c.me && e.p === c.p) || ph().played[c.p].some(u => u !== c.me && unitCard(u)) || (ph().deployed || []).some(u => ctrlOf(u) === c.p)) draw(c.p, 1); } };
// Garnac, Let the Hunt Begin!
A.HMW_104 = {
  stat: (s, u) => (u === s && opponents(ctrlOf(s)).some(q => units(q).some(x => data(x).u)) ? { kw: { hidden: true } } : null),
  when: [{ ev: 'attackEnds', if: c => c.ev.u === c.me && others(c).some(u => canAttackU(u)), run: c => attackWith(c.p, { filter: u => u !== c.me, may: true, prompt: 'You may attack with another unit' }) }],
};
// Nute Gunray, Perfectly Legal: each friendly unit deals 1 damage to a different enemy unit (with fewer enemy units than
// friendly ones, the player chooses which friendly units deal it, as Forceteki has it)
A.HMW_105 = { played: c => {
  const used = [], n = foes(c).length;
  const dealers = mine(c).length > n ? pickMany(c.p, 'Choose a friendly unit to deal 1 damage to a different enemy unit', mine(c), n, { min: n, hint: 'ally' }) : mine(c);
  for (const f of dealers) {
    const t = pick(c, `${nameOf(f)} deals 1 damage to a different enemy unit`, foes(c).filter(u => !used.includes(u)), { hint: 'foe' });
    if (t === null) break;
    used.push(t); damage(t, 1, { src: f, defer: true });
  }
  sweep();
} };
// The First Legion, Vader's Fist: { k: 'loseTrait', q, t } (core.js traitsOf), for each opponent
const ALL_TRAITS = () => [...new Set(Object.values(CARDS).flatMap(d => d.tr || []))].sort();
A.HMW_108 = { attack: c => {
  const seen = [...new Set(opps(c).flatMap(q => [...units(q), ...leadersHome(q)]).flatMap(traitsOf))].sort();
  const list = [...seen, ...ALL_TRAITS().filter(t => !seen.includes(t))];
  const v = choose(c.p, 'The First Legion: name a Trait (enemy cards lose it for this phase)', list.map(t => [t, t]));
  const t = v.slice(1);
  for (const q of opps(c)) G().fx.push({ k: 'loseTrait', q, t, until: 'phase' });
  say(`${seatName(c.p)} names ${t}: enemy cards lose that Trait for this phase`);
} };
// Stormtrooper Patrol (Sentinel: from the card data)
A.HMW_107 = { stat: (s, u) => (u === s && units(ctrlOf(s)).some(x => x !== s && costOfCard(x) >= 3) ? { p: 2 } : null) };
// Tireless Magnaguard: it had 5 or more power as it was defeated; played from the discard pile that way (card.mgw), it
// gets 2 Weakness tokens
A.HMW_109 = {
  defeated: c => {
    if (!c.ev.lki || c.ev.lki.p < 5 || card(c.me).z !== 'disc' || card(c.me).own !== c.p) return;   // its owner only (Forceteki)
    G().fx.push({ k: 'playDisc', p: c.p, u: c.me, free: true, until: 'phase' }); card(c.me).mgw = 1;
    say(`${seatName(c.p)} may play Tireless Magnaguard from their discard pile for free this phase`);
  },
  played: c => { if (card(c.me).mgw && (c.ev.o || {}).from === 'disc') giveWeak(c.me, 2); card(c.me).mgw = 0; },
};
// Emperor Palpatine, Consolidating Power
A.HMW_110 = { played: c => {
  const t = pick(c, 'You may take control of an enemy non-leader unit that costs 3 or less (it gets 2 Weakness tokens)', foes(c).filter(u => nonLeader(u) && costOfCard(u) <= 3), { may: true, hint: 'foe' });
  if (t === null) return;
  takeControl(t, c.p);
  if (isUnit(t)) giveWeak(t, 2);
} };
// Invasion Lander
A.HMW_111 = { played: c => { for (const u of others(c)) stFx(u, 2, 2); } };
// Military Academy (Fortify): attached base gains "Friendly units gain Overwhelm."
A.HMW_112 = { stat: (s, u) => (ctrlOf(u) === ctrlOf(s) ? { kw: { overwhelm: true } } : null) };
// Sinister War Memorial (Fortify): "When a friendly unit is defeated: Heal 1 damage from this base."
A.HMW_113 = { when: [{ ev: 'unitDefeated', if: c => host(c.me) !== undefined && c.ev.ctrl === c.p && baseDmg(c.p) > 0, run: c => healBase(c.p, 1) }] };
// Breach: a friendly unit deals damage equal to its power to an enemy unit in its arena; with Overwhelm, the excess to an enemy base
E('HMW_114', c => {
  const f = pick(c, 'Choose a friendly unit (it deals damage equal to its power to an enemy unit in its arena)', mine(c), { hint: 'ally' });
  if (f === null) return;
  const t = pick(c, `${nameOf(f)} deals ${power(f)} damage to an enemy unit in its arena`, foes(c).filter(u => arenaOf(u) === arenaOf(f)), { hint: 'foe' });
  if (t === null) return;
  const shielded = card(t).sh > 0, left = Math.max(0, remaining(t)), n = power(f);
  damage(t, n, { src: f });
  if (kwOf(f).overwhelm && !shielded && n > left) {
    const b = pickUnitOrBase(c.p, `Deal ${n - left} excess damage to an enemy base`, [], { bases: opponents(c.p), hint: 'foe' });
    if (b !== null) hitAny(b, n - left, c.p);
  }
});
// Leia Organa, These are My Friends
A.HMW_115 = { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.t === 'unit' && c.ev.u !== c.me && costOfCard(c.ev.u) <= 3 && baseDmg(c.p) > 0, run: c => healBase(c.p, 1) }] };
// Chewbacca, Resourceful Wookiee
A.HMW_117 = { stat: (s, u) => {
  if (u !== s) return null;
  const res = P(ctrlOf(s)).res, ex = res.filter(r => card(r).x).length;
  return { kw: { raid: ex, ...(ex === res.length ? { overwhelm: true } : {}) } };   // no resources: each is exhausted (Forceteki)
} };
// Ryyk Blademaster
A.HMW_118 = { stat: (s, u) => (u === s && resources(ctrlOf(s)) >= 6 ? { kw: { ambush: true, overwhelm: true } } : null) };
// Saw Gerrera, Shadowlands Insurgent
A.HMW_119 = { when: [{ ev: 'played', if: c => c.ev.t === 'event' && c.ev.p !== c.p, run: c => resourceTop(c.p) }] };
// Hijacked AT-ST (Overwhelm: from the card data)
A.HMW_121 = { played: c => { G().fx.push({ k: 'noReady', u: c.me, until: 'regroup' }); say(`${nameOf(c.me)} doesn't ready during the next regroup phase`); } };
// Boga, Loyal Varactyl
const boga = c => {
  const t = pick(c, 'Choose a non-Vehicle unit in your discard pile not named Boga (you may play it this phase; it costs 1 less)', P(c.p).disc.filter(u => unitCard(u) && !hasTrait(u, 'Vehicle') && nameOf(u) !== 'Boga'), { hint: 'best' });
  if (t === null) return;
  G().fx.push({ k: 'playDisc', p: c.p, u: t, n: 1, until: 'phase' }); say(`${seatName(c.p)} may play ${nameOf(t)} from their discard pile this phase (it costs 1 less)`);
};
A.HMW_122 = { played: boga, defeated: boga };
// King Grakchawwaa, King of Kashyyyk
A.HMW_123 = { played: c => { const n = others(c).filter(u => hasTrait(u, 'Wookiee')).length; for (let k = 0; k < n; k++) resourceTop(c.p, { ready: true }); } };
// Luminara Unduli, Besieged General
A.HMW_124 = { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.t === 'unit' && mine(c).some(u => canAttackU(u)), run: c => attackWith(c.p, { p: 2, may: true, prompt: 'Luminara Unduli: you may attack with a unit (+2/+0 for this attack)' }) }] };
// The Marauder, A New Home: rules.js prePay; each friendly unit dealt 1 damage makes it cost 1 less
A.HMW_125 = { prePay: {
  max: p => units(p).length,
  run: (p, u, cost) => {
    const kmin = Math.max(0, cost - funds(p));
    const got = [];
    while (got.length < Math.min(cost, units(p).length)) {
      const cs = units(p).filter(x => !got.includes(x));
      const t = pickUnit(p, `The Marauder: ${got.length < kmin ? 'choose' : 'you may choose'} a friendly unit (dealt 1 damage; it costs 1 less) — ${got.length} chosen`, cs, { may: got.length >= kmin, hint: 'sac' });
      if (t === null) break;
      got.push(t);
    }
    for (const t of got) damage(t, 1, { defer: true });
    sweep();
    if (got.length) say(`The Marauder costs ${got.length} less`);
    return got.length;
  },
} };
// Verdant Fortress (Fortify): friendly units gain Raid 1
A.HMW_126 = { stat: (s, u) => (ctrlOf(u) === ctrlOf(s) ? { kw: { raid: 1 } } : null) };
// Chewbacca's Bowcaster
A.HMW_127 = { played: c => { if (c.ev.host !== undefined && nameOf(c.ev.host) === 'Chewbacca') resourceTop(c.p); } };
// Child of Dathomir
A.HMW_129 = { stat: (s, u) => (u === s && units(ctrlOf(s)).length >= 3 ? { p: 2 } : null) };
// Emerie Karr, For Your Own Good
A.HMW_130 = { played: c => {
  const t = pick(c, 'You may deal 1 damage to another ground unit', all().filter(u => u !== c.me && ground(u)), { may: true, hint: 'foe' });
  if (t === null) return;
  const mineT = ctrlOf(t) === c.p;
  damage(t, 1);
  if (mineT) { G().fx.push({ k: 'cost', p: c.p, n: -1, once: 1, until: 'phase', req: { unit: true } }); say(`The next unit ${seatName(c.p)} plays this phase costs 1 less`); }
} };
// Soaring Can-Cell (Raid 1: from the card data)
A.HMW_131 = { stat: (s, u) => (u === s && baseHas(ctrlOf(s), 'Kashyyyk') ? { kw: { ambush: true } } : null) };
// Wroshyr Rebel
A.HMW_133 = { stat: (s, u) => (u === s ? { p: Math.floor(resources(ctrlOf(s)) / 2) } : null) };
// Lifetree Caravan
A.HMW_136 = { played: c => { if (mine(c).length >= 3 && yn(c.p, 'Lifetree Caravan: resource the top card of your deck?', { src: c.me })) resourceTop(c.p); } };
// Zam Wesell, Not What She Seems (Hidden: from the card data): core.js traitsOf reads ownTraits, in play or not
A.HMW_134 = { ownTraits: u => { const c = card(u); return leaderCards(c.ctrl ?? c.own).flatMap(l => CARDS[card(l).id].tr || []).filter(t => t !== 'Force'); } };
// V-19 Skirmisher
A.HMW_137 = { stat: (s, u) => (u === s && units(ctrlOf(s)).length >= 3 ? { kw: { sentinel: true } } : null) };
// Commander Gree: 3 or more Command icons among friendly units and upgrades (the upgrades p controls on any unit)
A.HMW_138 = { stat: (s, u) => {
  if (u !== s) return null;
  const p = ctrlOf(s), cards = [...units(p), ...players().flatMap(units).flatMap(x => card(x).ups).filter(x => ctrlOf(x) === p)];
  const n = cards.reduce((k, x) => k + (data(x).asp || []).filter(a => a === 'Command').length, 0);
  return n >= 3 ? { kw: { raid: 4 } } : null;
} };
// Rex, Outserved His Purpose: friendly units with no abilities, as Forceteki counts them: none printed, none gained (a
// keyword from another card, an upgrade's or a lasting effect's granted ability); a unit that lost all its abilities has none
let rexIn = false;
const noAbilities = u => {
  if (abilLost(u)) return true;
  if (data(u).text || card(u).ups.some(up => (A[card(up).id] || {}).grant) || G().fx.some(f => f.k === 'grant' && f.u === u)) return false;
  rexIn = true;
  try { const kw = kwOf(u); return !KEYWORD_NAMES.some(k => kw[k]); } finally { rexIn = false; }
};
A.HMW_141 = { stat: (s, u) => (!rexIn && ctrlOf(u) === ctrlOf(s) && noAbilities(u) ? { p: 1, h: 1 } : null) };
// Wookiee Rangers
A.HMW_142 = { stat: (s, u) => (u === s && (units(ctrlOf(s)).some(x => x !== s && hasTrait(x, 'Wookiee')) || baseHas(ctrlOf(s), 'Kashyyyk')) ? { kw: { sentinel: true } } : null) };
// Origin Tree Shyyyo (Restore 1: from the card data): the units p played this round so far (the action phase's list); a
// unit played as a Pilot upgrade neither counts nor costs less (Forceteki: played as a unit)
A.HMW_145 = { costMod: (s, p, u, o = {}) => {
  if (ctrlOf(s) !== p || data(u).t !== 'unit' || o.pilot || !baseHas(p, 'Kashyyyk')) return 0;
  const pilots = ph().pilots || [];
  const n = ph().played[p].filter(x => CARDS[card(x).id].t === 'unit' && !pilots.includes(x)).length;
  return n < 3 ? -(n + 1) : 0;
} };
// Howler Pack
A.HMW_144 = { played: c => beasts(c.p, 1), defeated: c => beasts(c.p, 1) };
// Beast Lair (Fortify): "When the action phase starts: You may discard a card from your hand. If you do, create a Beast token."
A.HMW_147 = { when: [{ ev: 'phaseStart', if: c => host(c.me) !== undefined && P(c.p).hand.length > 0, run: c => {
  const t = pick(c, 'Beast Lair: you may discard a card from your hand (create a Beast token)', P(c.p).hand, { may: true, hint: 'worst' });
  if (t !== null) { discardFromHand(c.p, t); beasts(c.p, 1); }
} }] };
// Local Support
A.HMW_148 = { played: c => {
  const top = topCards(c.p, 1)[0]; if (top === undefined) return;
  reveal(c.p, [top]); say(`${seatName(c.p)} reveals ${nameOf(top)}`);
  const tr = traitsOf(top);
  if (mine(c).some(u => traitsOf(u).some(t => tr.includes(t)))) { moveTo(top, 'hand'); say(`${seatName(c.p)} draws ${nameOf(top)}`); }
} };
// Log Trap
E('HMW_149', c => {
  let who = null;
  attackWith(c.p, { before: u => { who = u; }, prompt: 'Attack with a friendly unit (then again, even if exhausted)' });
  if (who !== null && isUnit(who)) attackWith(c.p, { filter: u => u === who, any: true, noBase: true, prompt: `Attack with ${nameOf(who)} again (it can't attack bases)` });
});
// Migrate
E('HMW_150', c => { const n = Math.floor(resources(c.p) / 3); if (n) beasts(c.p, n); });
// Overgrowth: then this card is resourced (from the discard pile it went to)
E('HMW_151', c => {
  if (baseHas(c.p, 'Kashyyyk')) {
    const f = pick(c, 'Choose a friendly unit (it deals damage equal to its power to an enemy unit)', mine(c), { hint: 'ally' });
    const t = f === null ? null : pick(c, `${nameOf(f)} deals ${power(f)} damage to an enemy unit`, foes(c), { hint: 'foe' });
    if (t !== null) damage(t, power(f), { src: f });
  }
  if (card(c.me).z === 'disc') { addResource(c.p, c.me); say(`${seatName(c.p)} resources Overgrowth`); }
});

// ---------------------------------------------------------------------------------------------
// Aggression
// ---------------------------------------------------------------------------------------------
// Babwa Venomor, Burning Kashyyyk (Overwhelm: from the card data)
A.HMW_152 = { played: c => { const q = pickOpp(c, 'Which opponent creates a Beast token?'); beasts(q, 1); } };
// Poacher's Starfighter
A.HMW_153 = { played: c => { if (yn(c.p, 'Defeat Poacher\'s Starfighter to create a Beast token (dealt 1 damage)?', { src: c.me }) && defeat(c.me)) { const [b] = beasts(c.p, 1); if (b !== undefined) damage(b, 1); } } };
// Dooku's Solar Sailer
A.HMW_154 = { played: c => {
  if (!mine(c).some(u => costOfCard(u) <= 1)) return;
  for (const q of opps(c)) { if (!P(q).hand.length) continue; const t = pickUnit(q, 'Discard a card from your hand', P(q).hand, { hint: 'worst' }); if (t !== null) discardFromHand(q, t); }
} };
// Arena Acklay: "When this unit is dealt damage and survives" (unitDamaged comes before the defeat check)
A.HMW_156 = { when: [{ ev: 'unitDamaged', if: c => c.ev.u === c.me && c.ev.n > 0 && isUnit(c.me) && remaining(c.me) > 0, run: c => { for (const q of opps(c)) damageBase(q, 2, { by: c.p }); } }] };
// Battle-Scarred Destroyer
A.HMW_158 = { played: c => { const t = pick(c, 'Deal 4 damage to a friendly unit', mine(c), { hint: 'sac' }); if (t !== null) damage(t, 4); } };
// General Grievous, Scourge of Dathomir: bases can't be healed (noBaseHeal, Twilight of the Republic)
A.HMW_159 = { noBaseHeal: true, played: c => { const b = pickUnitOrBase(c.p, 'Deal 4 damage to a base', [], { hint: 'foe' }); if (b !== null) hitAny(b, 4, c.p); } };
// Noxious Refinery (Fortify)
A.HMW_160 = { when: [{ ev: 'regroupStart', if: c => host(c.me) !== undefined, run: c => {
  const top = topCards(c.p, 1)[0]; if (top === undefined) return;
  reveal(c.p, [top]); say(`${seatName(c.p)} reveals ${nameOf(top)}`);
  if (hasAspect(top, 'Aggression')) { const t = pick(c, 'Deal 1 damage to an enemy unit', foes(c), { hint: 'foe' }); if (t !== null) damage(t, 1); }
} }] };
// Raze to Ruin
E('HMW_161', c => {
  for (const q of players()) {
    while (P(q).hand.length > 3) { const t = pickUnit(q, `Discard down to 3 cards (${P(q).hand.length - 3} more)`, P(q).hand, { hint: 'worst' }); if (t === null) break; discardFromHand(q, t); }
  }
});
// Teebo, Striped Hunter (Hidden: from the card data)
A.HMW_162 = { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) && hasTrait(u, 'Ewok') ? { kw: { hidden: true } } : null) };
// Chief Chirpa, Defiant Elder
A.HMW_164 = { stat: (s, u) => (u === s ? { p: units(ctrlOf(s)).filter(x => x !== s && hasTrait(x, 'Ewok')).length } : null) };
// Commandeered Tour Shuttle
A.HMW_165 = { played: c => { const t = pick(c, 'You may ready another unit with 3 or less power', all().filter(u => u !== c.me && power(u) <= 3 && card(u).x), { may: true, hint: 'ally' }); if (t !== null) ready(t); } };
// Gungi, Fighting for Kashyyyk (Grit: from the card data)
A.HMW_166 = { when: [{ ev: 'unitDamaged', if: c => c.ev.u === c.me && c.ev.n > 0 && isUnit(c.me) && remaining(c.me) > 0 && P(c.p).hand.length > 0, run: c => {   // "and survives"
  const t = pick(c, 'Gungi: you may discard a card from your hand to ready him', P(c.p).hand, { may: true, hint: 'worst' });
  if (t !== null) { discardFromHand(c.p, t); ready(c.me); }
} }] };
// Ezra Bridger, What are you Afraid Of? ('takeInit', Ashes of the Empire)
A.HMW_168 = { when: [{ ev: 'takeInit', if: c => c.ev.p === c.p, may: 'deal 3 damage to your base to create a Beast token', run: c => { damageBase(c.p, 3); beasts(c.p, 1); } }] };
// Crosshair, I've Changed
A.HMW_169 = { when: [
  { ev: 'unitDamaged', if: c => c.ev.u === c.me && c.ev.n > 0 && isUnit(c.me), run: () => { for (const q of players()) draw(q, 1); } },
  { ev: 'cardsDrawn', if: c => c.ev.p !== c.p && opponents(c.p).includes(c.ev.p), run: c => damageBase(c.ev.p, 2, { by: c.p }) },
] };
// Han Solo, My Team's Ready
A.HMW_170 = { action: [{ label: 'Ready another unit', cost: { exh: 1 }, can: c => all().some(u => u !== c.me && card(u).x), run: c => { const t = pick(c, 'Ready another unit', all().filter(u => u !== c.me && card(u).x), { hint: 'ally' }); if (t !== null) ready(t); } }] };
// Trap Field (Fortify): a non-leader ground unit enters play (played, created, or otherwise: core.js 'entered')
const trap = c => { if (host(c.me) === undefined || !isUnit(c.ev.u)) return; const u = c.ev.u; defeatUpgrade({ k: 'up', u: host(c.me), up: c.me }); damage(u, 3); };
const trapIf = c => host(c.me) !== undefined && isUnit(c.ev.u) && !isLeader(c.ev.u) && ground(c.ev.u);
A.HMW_171 = { when: [
  { ev: 'played', if: c => c.ev.t === 'unit' && trapIf(c), may: 'defeat Trap Field to deal 3 damage to that unit', run: trap },
  { ev: 'created', if: trapIf, may: 'defeat Trap Field to deal 3 damage to that unit', run: trap },
  { ev: 'entered', if: trapIf, may: 'defeat Trap Field to deal 3 damage to that unit', run: trap },
] };
// Heavy Ion Cannon (Fortify)
A.HMW_172 = {
  played: c => draw(c.p, 1),
  action: [{ label: 'Heavy Ion Cannon: discard a card to deal 2 damage to a unit (once each phase)', cost: { discard: 1 }, can: c => card(c.me).hic !== `${G().round}${G().phase}` && all().length > 0, run: c => {
    card(c.me).hic = `${G().round}${G().phase}`;
    const t = pick(c, 'Deal 2 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 2);
  } }],
};
// Rebel Operation: Rebel units and leaders, a leader deployed as a Pilot upgrade too
const rebelLeaders = p => [...leadersHome(p), ...leaderCards(p).filter(l => card(l).z === 'up')].filter(l => hasTrait(l, 'Rebel'));
A.HMW_173 = { costSelf: (u, p) => -(units(p).filter(x => hasTrait(x, 'Rebel')).length + rebelLeaders(p).length), event: c => draw(c.p, 2) };
// Village Troublemaker
A.HMW_176 = { stat: (s, u) => (u === s && baseHas(ctrlOf(s), 'Endor') ? { kw: { hidden: true, saboteur: true } } : null) };
// Adamant Ewoks
A.HMW_177 = { played: c => {
  if (!(others(c).some(u => hasTrait(u, 'Ewok')) || baseHas(c.p, 'Endor'))) return;
  if (!yn(c.p, 'Adamant Ewoks: deal 1 damage to a base and 1 damage to an enemy unit?', { src: c.me })) return;
  const b = pickUnitOrBase(c.p, 'Deal 1 damage to a base', [], { hint: 'foe' }); if (b !== null) hitAny(b, 1, c.p);
  const t = pick(c, 'Deal 1 damage to an enemy unit', foes(c), { hint: 'foe' }); if (t !== null) damage(t, 1);
} };
// Stormchaser
A.HMW_180 = { played: c => {
  const dis = u => hasTrait(u, 'Disaster');
  let ok = P(c.p).disc.some(dis);
  if (!ok) { const t = pick(c, 'You may reveal a Disaster card from your hand (draw a card)', P(c.p).hand.filter(dis), { may: true, hint: 'best' }); if (t !== null) { reveal(c.p, [t]); say(`${seatName(c.p)} reveals ${nameOf(t)}`); ok = true; } }
  if (ok) draw(c.p, 1);
} };
