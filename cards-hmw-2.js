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

const unitCard = (st, u) => data(st, u).t === 'unit';
const others = (st, c) => mine(st, c).filter(u => u !== c.me);
const baseHas = (st, p, tr) => hasTrait(st, P(st, p).base, tr);
const resourceTop = (st, p, o = {}) => { const top = topCards(st, p, 1)[0]; if (top === undefined) return null; addResource(st, p, top, o); say(st, `${seatName(st, p)} resources the top card of their deck`); return top; };

// ---------------------------------------------------------------------------------------------
// Vigilance
// ---------------------------------------------------------------------------------------------
// Pelta Relief Frigate
A.HMW_091 = { played: (st, c) => {
  if (baseDmg(st, c.p) > 0) healBase(st, c.p, 2);
  const t = pick(st, c, 'Heal 2 damage from a friendly unit', mine(st, c).filter(x => isDamaged(st, x)), { hint: 'heal' }); if (t !== null) heal(st, t, 2);
} };
// Starlit Purrgil (Restore 2: from the card data)
A.HMW_092 = { played: (st, c) => { const t = pick(st, c, 'You may exhaust a unit', all(st), { may: true, hint: 'foe' }); if (t !== null) { exhaust(st, t); say(st, `${nameOf(st, t)} is exhausted`); } } };
// Sando Aqua Monster (Grit: from the card data)
A.HMW_094 = { played: (st, c) => {
  if (!baseHas(st, c.p, 'Naboo')) return;
  const got = []; let sum = 0;
  for (;;) {
    const cs = all(st).filter(u => ground(st, u) && !got.includes(u) && sum + power(st, u) <= power(st, c.me));   // itself too (Forceteki)
    const t = pick(st, c, `You may defeat a ground unit (combined power ${sum} of up to ${power(st, c.me)})`, cs, { may: true, hint: 'foe' });
    if (t === null) break;
    got.push(t); sum += power(st, t);
  }
  for (const u of got) defeat(st, u);
  if (sum && isUnit(st, c.me)) damage(st, c.me, sum);
} };
// Carbonite Chamber (Fortify)
A.HMW_095 = { action: [{ label: 'Defeat Carbonite Chamber: a non-Vehicle unit doesn\'t ready during the next regroup phase', cost: { defeatThis: 1 }, can: st => all(st).some(u => !hasTrait(st, u, 'Vehicle')), run: (st, c) => {
  const t = pick(st, c, 'Choose a non-Vehicle unit: it doesn\'t ready during the next regroup phase', all(st).filter(u => !hasTrait(st, u, 'Vehicle')), { hint: 'foe' });
  if (t !== null) { G(st).fx.push({ k: 'noReady', u: t, until: 'regroup' }); say(st, `${nameOf(st, t)} doesn't ready during the next regroup phase`); }
} }] };
// Devotion: a reprint of SOR_070 (cards-hmw.js REPRINTS)
// Dire Prowess
A.HMW_097 = { played: (st, c) => { const t = pick(st, c, 'You may give a Weakness token to a unit', all(st), { may: true, hint: 'foe' }); if (t !== null) giveWeak(st, t); } };
// Resonate
E('HMW_098', (st, c) => {
  const lt = leaderCards(st, c.p).flatMap(x => traitsOf(st, x));
  if (!mine(st, c).some(u => nonLeader(st, u) && traitsOf(st, u).some(t => lt.includes(t)))) return;
  const t = pickUnitOrBase(st, c.p, 'Heal 4 damage from a unit or base', all(st), { hint: 'heal' });
  if (t === null) return; if (typeof t === 'string') healBase(st, Number(t.slice(1)), 4); else heal(st, t, 4);
});
// Always a Bigger Fish
E('HMW_099', (st, c) => {
  const t = pick(st, c, 'Defeat a friendly Creature unit', mine(st, c).filter(u => hasTrait(st, u, 'Creature')), { hint: 'sac' });
  if (t === null) return;
  const n = costOfCard(st, t);
  if (!defeat(st, t)) return;
  playFromHand(st, c.p, { filter: u => unitCard(st, u) && hasTrait(st, u, 'Creature') && costOfCard(st, u) <= n + 3, free: true, prompt: `Play a Creature unit that costs ${n + 3} or less for free` });
});
// Torrent
E('HMW_100', (st, c) => { const t = pick(st, c, 'Give a Weakness token to a unit', all(st), { hint: 'foe' }); if (t !== null) giveWeak(st, t, baseHas(st, c.p, 'Naboo') ? 2 : 1); });
// Trust Yourself
E('HMW_101', (st, c) => { const t = pick(st, c, 'Give a Shield token to a unit', all(st), { hint: 'ally' }); if (t !== null) giveShield(st, t); searchTop(st, c.p, 3, () => true, 1); });
// Dragon's Might
E('HMW_102', (st, c) => { const t = pick(st, c, 'Defeat a non-leader unit with 4 or less power', all(st).filter(u => nonLeader(st, u) && power(st, u) <= 4), { hint: 'foe' }); if (t !== null) defeat(st, t); });

// ---------------------------------------------------------------------------------------------
// Command
// ---------------------------------------------------------------------------------------------
// Disposable B1
A.HMW_103 = { played: (st, c) => { if ((ph(st).entered || []).some(e => e.u !== c.me && e.p === c.p) || ph(st).played[c.p].some(u => u !== c.me && unitCard(st, u)) || (ph(st).deployed || []).some(u => ctrlOf(st, u) === c.p)) draw(st, c.p, 1); } };
// Garnac, Let the Hunt Begin!
A.HMW_104 = {
  stat: (st, s, u) => (u === s && opponents(st, ctrlOf(st, s)).some(q => units(st, q).some(x => data(st, x).u)) ? { kw: { hidden: true } } : null),
  when: [{ ev: 'attackEnds', if: (st, c) => c.ev.u === c.me && others(st, c).some(u => canAttackU(st, u)), run: (st, c) => attackWith(st, c.p, { filter: u => u !== c.me, may: true, prompt: 'You may attack with another unit' }) }],
};
// Nute Gunray, Perfectly Legal: each friendly unit deals 1 damage to a different enemy unit (with fewer enemy units than
// friendly ones, the player chooses which friendly units deal it, as Forceteki has it)
A.HMW_105 = { played: (st, c) => {
  const used = [], n = foes(st, c).length;
  const dealers = mine(st, c).length > n ? pickMany(st, c.p, 'Choose a friendly unit to deal 1 damage to a different enemy unit', mine(st, c), n, { min: n, hint: 'ally' }) : mine(st, c);
  for (const f of dealers) {
    const t = pick(st, c, `${nameOf(st, f)} deals 1 damage to a different enemy unit`, foes(st, c).filter(u => !used.includes(u)), { hint: 'foe' });
    if (t === null) break;
    used.push(t); damage(st, t, 1, { src: f, defer: true });
  }
  sweep(st);
} };
// The First Legion, Vader's Fist: { k: 'loseTrait', q, t } (core.js traitsOf), for each opponent
const ALL_TRAITS = () => [...new Set(Object.values(CARDS).flatMap(d => d.tr || []))].sort();
A.HMW_108 = { attack: (st, c) => {
  const seen = [...new Set(opps(st, c).flatMap(q => [...units(st, q), ...leadersHome(st, q)]).flatMap(x => traitsOf(st, x)))].sort();
  const list = [...seen, ...ALL_TRAITS().filter(t => !seen.includes(t))];
  const v = choose(st, c.p, 'The First Legion: name a Trait (enemy cards lose it for this phase)', list.map(t => [t, t]));
  const t = v.slice(1);
  for (const q of opps(st, c)) G(st).fx.push({ k: 'loseTrait', q, t, until: 'phase' });
  say(st, `${seatName(st, c.p)} names ${t}: enemy cards lose that Trait for this phase`);
} };
// Stormtrooper Patrol (Sentinel: from the card data)
A.HMW_107 = { stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).some(x => x !== s && costOfCard(st, x) >= 3) ? { p: 2 } : null) };
// Tireless Magnaguard: it had 5 or more power as it was defeated; played from the discard pile that way (card.mgw), it
// gets 2 Weakness tokens
A.HMW_109 = {
  defeated: (st, c) => {
    if (!c.ev.lki || c.ev.lki.p < 5 || card(st, c.me).z !== 'disc' || card(st, c.me).own !== c.p) return;   // its owner only (Forceteki)
    G(st).fx.push({ k: 'playDisc', p: c.p, u: c.me, free: true, until: 'phase' }); card(st, c.me).mgw = 1;
    say(st, `${seatName(st, c.p)} may play Tireless Magnaguard from their discard pile for free this phase`);
  },
  played: (st, c) => { if (card(st, c.me).mgw && (c.ev.o || {}).from === 'disc') giveWeak(st, c.me, 2); card(st, c.me).mgw = 0; },
};
// Emperor Palpatine, Consolidating Power
A.HMW_110 = { played: (st, c) => {
  const t = pick(st, c, 'You may take control of an enemy non-leader unit that costs 3 or less (it gets 2 Weakness tokens)', foes(st, c).filter(u => nonLeader(st, u) && costOfCard(st, u) <= 3), { may: true, hint: 'foe' });
  if (t === null) return;
  takeControl(st, t, c.p);
  if (isUnit(st, t)) giveWeak(st, t, 2);
} };
// Invasion Lander
A.HMW_111 = { played: (st, c) => { for (const u of others(st, c)) stFx(st, u, 2, 2); } };
// Military Academy (Fortify): attached base gains "Friendly units gain Overwhelm."
A.HMW_112 = { stat: (st, s, u) => (ctrlOf(st, u) === ctrlOf(st, s) ? { kw: { overwhelm: true } } : null) };
// Sinister War Memorial (Fortify): "When a friendly unit is defeated: Heal 1 damage from this base."
A.HMW_113 = { when: [{ ev: 'unitDefeated', if: (st, c) => host(st, c.me) !== undefined && c.ev.ctrl === c.p && baseDmg(st, c.p) > 0, run: (st, c) => healBase(st, c.p, 1) }] };
// Breach: a friendly unit deals damage equal to its power to an enemy unit in its arena; with Overwhelm, the excess to an enemy base
E('HMW_114', (st, c) => {
  const f = pick(st, c, 'Choose a friendly unit (it deals damage equal to its power to an enemy unit in its arena)', mine(st, c), { hint: 'ally' });
  if (f === null) return;
  const t = pick(st, c, `${nameOf(st, f)} deals ${power(st, f)} damage to an enemy unit in its arena`, foes(st, c).filter(u => arenaOf(st, u) === arenaOf(st, f)), { hint: 'foe' });
  if (t === null) return;
  const shielded = card(st, t).sh > 0, left = Math.max(0, remaining(st, t)), n = power(st, f);
  damage(st, t, n, { src: f });
  if (kwOf(st, f).overwhelm && !shielded && n > left) {
    const b = pickUnitOrBase(st, c.p, `Deal ${n - left} excess damage to an enemy base`, [], { bases: opponents(st, c.p), hint: 'foe' });
    if (b !== null) hitAny(st, b, n - left, c.p);
  }
});
// Leia Organa, These are My Friends
A.HMW_115 = { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'unit' && c.ev.u !== c.me && costOfCard(st, c.ev.u) <= 3 && baseDmg(st, c.p) > 0, run: (st, c) => healBase(st, c.p, 1) }] };
// Chewbacca, Resourceful Wookiee
A.HMW_117 = { stat: (st, s, u) => {
  if (u !== s) return null;
  const res = P(st, ctrlOf(st, s)).res, ex = res.filter(r => card(st, r).x).length;
  return { kw: { raid: ex, ...(ex === res.length ? { overwhelm: true } : {}) } };   // no resources: each is exhausted (Forceteki)
} };
// Ryyk Blademaster
A.HMW_118 = { stat: (st, s, u) => (u === s && resources(st, ctrlOf(st, s)) >= 6 ? { kw: { ambush: true, overwhelm: true } } : null) };
// Saw Gerrera, Shadowlands Insurgent
A.HMW_119 = { when: [{ ev: 'played', if: (st, c) => c.ev.t === 'event' && c.ev.p !== c.p, run: (st, c) => resourceTop(st, c.p) }] };
// Hijacked AT-ST (Overwhelm: from the card data)
A.HMW_121 = { played: (st, c) => { G(st).fx.push({ k: 'noReady', u: c.me, until: 'regroup' }); say(st, `${nameOf(st, c.me)} doesn't ready during the next regroup phase`); } };
// Boga, Loyal Varactyl
const boga = (st, c) => {
  const t = pick(st, c, 'Choose a non-Vehicle unit in your discard pile not named Boga (you may play it this phase; it costs 1 less)', P(st, c.p).disc.filter(u => unitCard(st, u) && !hasTrait(st, u, 'Vehicle') && nameOf(st, u) !== 'Boga'), { hint: 'best' });
  if (t === null) return;
  G(st).fx.push({ k: 'playDisc', p: c.p, u: t, n: 1, until: 'phase' }); say(st, `${seatName(st, c.p)} may play ${nameOf(st, t)} from their discard pile this phase (it costs 1 less)`);
};
A.HMW_122 = { played: boga, defeated: boga };
// King Grakchawwaa, King of Kashyyyk
A.HMW_123 = { played: (st, c) => { const n = others(st, c).filter(u => hasTrait(st, u, 'Wookiee')).length; for (let k = 0; k < n; k++) resourceTop(st, c.p, { ready: true }); } };
// Luminara Unduli, Besieged General
A.HMW_124 = { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'unit' && mine(st, c).some(u => canAttackU(st, u)), run: (st, c) => attackWith(st, c.p, { p: 2, may: true, prompt: 'Luminara Unduli: you may attack with a unit (+2/+0 for this attack)' }) }] };
// The Marauder, A New Home: rules.js prePay; each friendly unit dealt 1 damage makes it cost 1 less
A.HMW_125 = { prePay: {
  max: (st, p) => units(st, p).length,
  run: (st, p, u, cost) => {
    const kmin = Math.max(0, cost - funds(st, p));
    const got = [];
    while (got.length < Math.min(cost, units(st, p).length)) {
      const cs = units(st, p).filter(x => !got.includes(x));
      const t = pickUnit(st, p, `The Marauder: ${got.length < kmin ? 'choose' : 'you may choose'} a friendly unit (dealt 1 damage; it costs 1 less) — ${got.length} chosen`, cs, { may: got.length >= kmin, hint: 'sac' });
      if (t === null) break;
      got.push(t);
    }
    for (const t of got) damage(st, t, 1, { defer: true });
    sweep(st);
    if (got.length) say(st, `The Marauder costs ${got.length} less`);
    return got.length;
  },
} };
// Verdant Fortress (Fortify): friendly units gain Raid 1
A.HMW_126 = { stat: (st, s, u) => (ctrlOf(st, u) === ctrlOf(st, s) ? { kw: { raid: 1 } } : null) };
// Chewbacca's Bowcaster
A.HMW_127 = { played: (st, c) => { if (c.ev.host !== undefined && nameOf(st, c.ev.host) === 'Chewbacca') resourceTop(st, c.p); } };
// Child of Dathomir
A.HMW_129 = { stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).length >= 3 ? { p: 2 } : null) };
// Emerie Karr, For Your Own Good
A.HMW_130 = { played: (st, c) => {
  const t = pick(st, c, 'You may deal 1 damage to another ground unit', all(st).filter(u => u !== c.me && ground(st, u)), { may: true, hint: 'foe' });
  if (t === null) return;
  const mineT = ctrlOf(st, t) === c.p;
  damage(st, t, 1);
  if (mineT) { G(st).fx.push({ k: 'cost', p: c.p, n: -1, once: 1, until: 'phase', req: { unit: true } }); say(st, `The next unit ${seatName(st, c.p)} plays this phase costs 1 less`); }
} };
// Soaring Can-Cell (Raid 1: from the card data)
A.HMW_131 = { stat: (st, s, u) => (u === s && baseHas(st, ctrlOf(st, s), 'Kashyyyk') ? { kw: { ambush: true } } : null) };
// Wroshyr Rebel
A.HMW_133 = { stat: (st, s, u) => (u === s ? { p: Math.floor(resources(st, ctrlOf(st, s)) / 2) } : null) };
// Lifetree Caravan
A.HMW_136 = { played: (st, c) => { if (mine(st, c).length >= 3 && yn(st, c.p, 'Lifetree Caravan: resource the top card of your deck?', { src: c.me })) resourceTop(st, c.p); } };
// Zam Wesell, Not What She Seems (Hidden: from the card data): core.js traitsOf reads ownTraits, in play or not
A.HMW_134 = { ownTraits: (st, u) => { const c = card(st, u); return leaderCards(st, c.ctrl ?? c.own).flatMap(l => CARDS[card(st, l).id].tr || []).filter(t => t !== 'Force'); } };
// V-19 Skirmisher
A.HMW_137 = { stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).length >= 3 ? { kw: { sentinel: true } } : null) };
// Commander Gree: 3 or more Command icons among friendly units and upgrades (the upgrades p controls on any unit)
A.HMW_138 = { stat: (st, s, u) => {
  if (u !== s) return null;
  const p = ctrlOf(st, s), cards = [...units(st, p), ...players(st).flatMap(x => units(st, x)).flatMap(x => card(st, x).ups).filter(x => ctrlOf(st, x) === p)];
  const n = cards.reduce((k, x) => k + (data(st, x).asp || []).filter(a => a === 'Command').length, 0);
  return n >= 3 ? { kw: { raid: 4 } } : null;
} };
// Rex, Outserved His Purpose: friendly units with no abilities, as Forceteki counts them: none printed, none gained (a
// keyword from another card, an upgrade's or a lasting effect's granted ability); a unit that lost all its abilities has none
let rexIn = false;
const noAbilities = (st, u) => {
  if (abilLost(st, u)) return true;
  if (data(st, u).text || card(st, u).ups.some(up => (A[card(st, up).id] || {}).grant) || G(st).fx.some(f => f.k === 'grant' && f.u === u)) return false;
  rexIn = true;
  try { const kw = kwOf(st, u); return !KEYWORD_NAMES.some(k => kw[k]); } finally { rexIn = false; }
};
A.HMW_141 = { stat: (st, s, u) => (!rexIn && ctrlOf(st, u) === ctrlOf(st, s) && noAbilities(st, u) ? { p: 1, h: 1 } : null) };
// Wookiee Rangers
A.HMW_142 = { stat: (st, s, u) => (u === s && (units(st, ctrlOf(st, s)).some(x => x !== s && hasTrait(st, x, 'Wookiee')) || baseHas(st, ctrlOf(st, s), 'Kashyyyk')) ? { kw: { sentinel: true } } : null) };
// Origin Tree Shyyyo (Restore 1: from the card data): the units p played this round so far (the action phase's list); a
// unit played as a Pilot upgrade neither counts nor costs less (Forceteki: played as a unit)
A.HMW_145 = { costMod: (st, s, p, u, o = {}) => {
  if (ctrlOf(st, s) !== p || data(st, u).t !== 'unit' || o.pilot || !baseHas(st, p, 'Kashyyyk')) return 0;
  const pilots = ph(st).pilots || [];
  const n = ph(st).played[p].filter(x => CARDS[card(st, x).id].t === 'unit' && !pilots.includes(x)).length;
  return n < 3 ? -(n + 1) : 0;
} };
// Howler Pack
A.HMW_144 = { played: (st, c) => beasts(st, c.p, 1), defeated: (st, c) => beasts(st, c.p, 1) };
// Beast Lair (Fortify): "When the action phase starts: You may discard a card from your hand. If you do, create a Beast token."
A.HMW_147 = { when: [{ ev: 'phaseStart', if: (st, c) => host(st, c.me) !== undefined && P(st, c.p).hand.length > 0, run: (st, c) => {
  const t = pick(st, c, 'Beast Lair: you may discard a card from your hand (create a Beast token)', P(st, c.p).hand, { may: true, hint: 'worst' });
  if (t !== null) { discardFromHand(st, c.p, t); beasts(st, c.p, 1); }
} }] };
// Local Support
A.HMW_148 = { played: (st, c) => {
  const top = topCards(st, c.p, 1)[0]; if (top === undefined) return;
  reveal(st, c.p, [top]); say(st, `${seatName(st, c.p)} reveals ${nameOf(st, top)}`);
  const tr = traitsOf(st, top);
  if (mine(st, c).some(u => traitsOf(st, u).some(t => tr.includes(t)))) { moveTo(st, top, 'hand'); say(st, `${seatName(st, c.p)} draws ${nameOf(st, top)}`); }
} };
// Log Trap
E('HMW_149', (st, c) => {
  let who = null;
  attackWith(st, c.p, { before: u => { who = u; }, prompt: 'Attack with a friendly unit (then again, even if exhausted)' });
  if (who !== null && isUnit(st, who)) attackWith(st, c.p, { filter: u => u === who, any: true, noBase: true, prompt: `Attack with ${nameOf(st, who)} again (it can't attack bases)` });
});
// Migrate
E('HMW_150', (st, c) => { const n = Math.floor(resources(st, c.p) / 3); if (n) beasts(st, c.p, n); });
// Overgrowth: then this card is resourced (from the discard pile it went to)
E('HMW_151', (st, c) => {
  if (baseHas(st, c.p, 'Kashyyyk')) {
    const f = pick(st, c, 'Choose a friendly unit (it deals damage equal to its power to an enemy unit)', mine(st, c), { hint: 'ally' });
    const t = f === null ? null : pick(st, c, `${nameOf(st, f)} deals ${power(st, f)} damage to an enemy unit`, foes(st, c), { hint: 'foe' });
    if (t !== null) damage(st, t, power(st, f), { src: f });
  }
  if (card(st, c.me).z === 'disc') { addResource(st, c.p, c.me); say(st, `${seatName(st, c.p)} resources Overgrowth`); }
});

// ---------------------------------------------------------------------------------------------
// Aggression
// ---------------------------------------------------------------------------------------------
// Babwa Venomor, Burning Kashyyyk (Overwhelm: from the card data)
A.HMW_152 = { played: (st, c) => { const q = pickOpp(st, c, 'Which opponent creates a Beast token?'); beasts(st, q, 1); } };
// Poacher's Starfighter
A.HMW_153 = { played: (st, c) => { if (yn(st, c.p, 'Defeat Poacher\'s Starfighter to create a Beast token (dealt 1 damage)?', { src: c.me }) && defeat(st, c.me)) { const [b] = beasts(st, c.p, 1); if (b !== undefined) damage(st, b, 1); } } };
// Dooku's Solar Sailer
A.HMW_154 = { played: (st, c) => {
  if (!mine(st, c).some(u => costOfCard(st, u) <= 1)) return;
  for (const q of opps(st, c)) { if (!P(st, q).hand.length) continue; const t = pickUnit(st, q, 'Discard a card from your hand', P(st, q).hand, { hint: 'worst' }); if (t !== null) discardFromHand(st, q, t); }
} };
// Arena Acklay: "When this unit is dealt damage and survives" (unitDamaged comes before the defeat check)
A.HMW_156 = { when: [{ ev: 'unitDamaged', if: (st, c) => c.ev.u === c.me && c.ev.n > 0 && isUnit(st, c.me) && remaining(st, c.me) > 0, run: (st, c) => { for (const q of opps(st, c)) damageBase(st, q, 2, { by: c.p }); } }] };
// Battle-Scarred Destroyer
A.HMW_158 = { played: (st, c) => { const t = pick(st, c, 'Deal 4 damage to a friendly unit', mine(st, c), { hint: 'sac' }); if (t !== null) damage(st, t, 4); } };
// General Grievous, Scourge of Dathomir: bases can't be healed (noBaseHeal, Twilight of the Republic)
A.HMW_159 = { noBaseHeal: true, played: (st, c) => { const b = pickUnitOrBase(st, c.p, 'Deal 4 damage to a base', [], { hint: 'foe' }); if (b !== null) hitAny(st, b, 4, c.p); } };
// Noxious Refinery (Fortify)
A.HMW_160 = { when: [{ ev: 'regroupStart', if: (st, c) => host(st, c.me) !== undefined, run: (st, c) => {
  const top = topCards(st, c.p, 1)[0]; if (top === undefined) return;
  reveal(st, c.p, [top]); say(st, `${seatName(st, c.p)} reveals ${nameOf(st, top)}`);
  if (hasAspect(st, top, 'Aggression')) { const t = pick(st, c, 'Deal 1 damage to an enemy unit', foes(st, c), { hint: 'foe' }); if (t !== null) damage(st, t, 1); }
} }] };
// Raze to Ruin
E('HMW_161', (st, c) => {
  for (const q of players(st)) {
    while (P(st, q).hand.length > 3) { const t = pickUnit(st, q, `Discard down to 3 cards (${P(st, q).hand.length - 3} more)`, P(st, q).hand, { hint: 'worst' }); if (t === null) break; discardFromHand(st, q, t); }
  }
});
// Teebo, Striped Hunter (Hidden: from the card data)
A.HMW_162 = { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && hasTrait(st, u, 'Ewok') ? { kw: { hidden: true } } : null) };
// Chief Chirpa, Defiant Elder
A.HMW_164 = { stat: (st, s, u) => (u === s ? { p: units(st, ctrlOf(st, s)).filter(x => x !== s && hasTrait(st, x, 'Ewok')).length } : null) };
// Commandeered Tour Shuttle
A.HMW_165 = { played: (st, c) => { const t = pick(st, c, 'You may ready another unit with 3 or less power', all(st).filter(u => u !== c.me && power(st, u) <= 3 && card(st, u).x), { may: true, hint: 'ally' }); if (t !== null) ready(st, t); } };
// Gungi, Fighting for Kashyyyk (Grit: from the card data)
A.HMW_166 = { when: [{ ev: 'unitDamaged', if: (st, c) => c.ev.u === c.me && c.ev.n > 0 && isUnit(st, c.me) && remaining(st, c.me) > 0 && P(st, c.p).hand.length > 0, run: (st, c) => {   // "and survives"
  const t = pick(st, c, 'Gungi: you may discard a card from your hand to ready him', P(st, c.p).hand, { may: true, hint: 'worst' });
  if (t !== null) { discardFromHand(st, c.p, t); ready(st, c.me); }
} }] };
// Ezra Bridger, What are you Afraid Of? ('takeInit', Ashes of the Empire)
A.HMW_168 = { when: [{ ev: 'takeInit', if: (st, c) => c.ev.p === c.p, may: 'deal 3 damage to your base to create a Beast token', run: (st, c) => { damageBase(st, c.p, 3); beasts(st, c.p, 1); } }] };
// Crosshair, I've Changed
A.HMW_169 = { when: [
  { ev: 'unitDamaged', if: (st, c) => c.ev.u === c.me && c.ev.n > 0 && isUnit(st, c.me), run: st => { for (const q of players(st)) draw(st, q, 1); } },
  { ev: 'cardsDrawn', if: (st, c) => c.ev.p !== c.p && opponents(st, c.p).includes(c.ev.p), run: (st, c) => damageBase(st, c.ev.p, 2, { by: c.p }) },
] };
// Han Solo, My Team's Ready
A.HMW_170 = { action: [{ label: 'Ready another unit', cost: { exh: 1 }, can: (st, c) => all(st).some(u => u !== c.me && card(st, u).x), run: (st, c) => { const t = pick(st, c, 'Ready another unit', all(st).filter(u => u !== c.me && card(st, u).x), { hint: 'ally' }); if (t !== null) ready(st, t); } }] };
// Trap Field (Fortify): a non-leader ground unit enters play (played, created, or otherwise: core.js 'entered')
const trap = (st, c) => { if (host(st, c.me) === undefined || !isUnit(st, c.ev.u)) return; const u = c.ev.u; defeatUpgrade(st, { k: 'up', u: host(st, c.me), up: c.me }); damage(st, u, 3); };
const trapIf = (st, c) => host(st, c.me) !== undefined && isUnit(st, c.ev.u) && !isLeader(st, c.ev.u) && ground(st, c.ev.u);
A.HMW_171 = { when: [
  { ev: 'played', if: (st, c) => c.ev.t === 'unit' && trapIf(st, c), may: 'defeat Trap Field to deal 3 damage to that unit', run: trap },
  { ev: 'created', if: trapIf, may: 'defeat Trap Field to deal 3 damage to that unit', run: trap },
  { ev: 'entered', if: trapIf, may: 'defeat Trap Field to deal 3 damage to that unit', run: trap },
] };
// Heavy Ion Cannon (Fortify)
A.HMW_172 = {
  played: (st, c) => draw(st, c.p, 1),
  action: [{ label: 'Heavy Ion Cannon: discard a card to deal 2 damage to a unit (once each phase)', cost: { discard: 1 }, can: (st, c) => card(st, c.me).hic !== `${G(st).round}${G(st).phase}` && all(st).length > 0, run: (st, c) => {
    card(st, c.me).hic = `${G(st).round}${G(st).phase}`;
    const t = pick(st, c, 'Deal 2 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 2);
  } }],
};
// Rebel Operation: Rebel units and leaders, a leader deployed as a Pilot upgrade too
const rebelLeaders = (st, p) => [...leadersHome(st, p), ...leaderCards(st, p).filter(l => card(st, l).z === 'up')].filter(l => hasTrait(st, l, 'Rebel'));
A.HMW_173 = { costSelf: (st, u, p) => -(units(st, p).filter(x => hasTrait(st, x, 'Rebel')).length + rebelLeaders(st, p).length), event: (st, c) => draw(st, c.p, 2) };
// Village Troublemaker
A.HMW_176 = { stat: (st, s, u) => (u === s && baseHas(st, ctrlOf(st, s), 'Endor') ? { kw: { hidden: true, saboteur: true } } : null) };
// Adamant Ewoks
A.HMW_177 = { played: (st, c) => {
  if (!(others(st, c).some(u => hasTrait(st, u, 'Ewok')) || baseHas(st, c.p, 'Endor'))) return;
  if (!yn(st, c.p, 'Adamant Ewoks: deal 1 damage to a base and 1 damage to an enemy unit?', { src: c.me })) return;
  const b = pickUnitOrBase(st, c.p, 'Deal 1 damage to a base', [], { hint: 'foe' }); if (b !== null) hitAny(st, b, 1, c.p);
  const t = pick(st, c, 'Deal 1 damage to an enemy unit', foes(st, c), { hint: 'foe' }); if (t !== null) damage(st, t, 1);
} };
// Stormchaser
A.HMW_180 = { played: (st, c) => {
  const dis = u => hasTrait(st, u, 'Disaster');
  let ok = P(st, c.p).disc.some(dis);
  if (!ok) { const t = pick(st, c, 'You may reveal a Disaster card from your hand (draw a card)', P(st, c.p).hand.filter(dis), { may: true, hint: 'best' }); if (t !== null) { reveal(st, c.p, [t]); say(st, `${seatName(st, c.p)} reveals ${nameOf(st, t)}`); ok = true; } }
  if (ok) draw(st, c.p, 1);
} };
