/**
 * cards-lof.js — Legends of the Force (LOF): every card's abilities, registered in REG.abil like cards.js (see its
 * header for an entry's shape). Forceteki (server/game/cards/05_LOF) was read for each card.
 *
 * Mechanics this set brings (in core.js / rules.js, for later sets too):
 *   The Force   each player's Force token: createForce(p) "the Force is with you", useForce(p) "use the Force",
 *               mayUseForce(p) "you may use the Force. If you do", forceWith(p) "while the Force is with you", the
 *               'forceUsed' event ("when you use the Force"), cost { force: 1 } on action abilities.
 *   Hidden      a keyword: the unit can't be attacked the phase it was played (a leader: deployed), unless it has
 *               Sentinel (core.js calc).
 *   and: changing traits (traits(src, u), { k: 'trait' } effects), "can't be exhausted / returned to hand by enemy
 *   card abilities" (kw.noEnemyExhaust / noEnemyBounce, asActor), damage prevention (lessDamage(src, u, n, o),
 *   { k: 'prevent' }), "can't be defeated by having no remaining HP" ({ k: 'noHpDefeat' }), printed power and HP
 *   overridden (printed), Raid doubled (kw.raidX2), "can't ready" (kw.noReady), base action abilities, delayed effects
 *   (DELAYED), the next unit played gaining keywords ({ k: 'nextUnit' }), cards played from the discard pile
 *   ({ k: 'playFromDisc' }), using a When Played ability again ({ k: 'againWP' }), onDraw, moveArena, moveUpgrade.
 */
import {
  G, card, data, nameOf, ctrlOf, ownerOf, other, P, say, isLeader, isUnit, units, hasTrait, isUnique, costOfCard, hasAspect,
  power, remaining, isDamaged, kwOf, hasKw, readyRes, hasInitiative, pickUnit, pickMany, yn, choose, num, ask1,
  moveTo, draw, topCards, discardFromHand, discardTop, putOnBottom, addResource, addFx, damage, damageBase, healBase, heal,
  giveExp, giveShield, exhaust, ready, defeat, defeatAll, bounce, takeControl, upgradesOn, defeatUpgrade, detach, sweep, arenaOf, ph,
  rnd, seatName, GRANTS, DELAYED, createForce, useForce, forceWith, mayUseForce, forceUsedThisPhase, moveArena, aspectsOf, resources, CARDS,
  atHome, leaderCards, opponents, players,
} from './core.js';
import { attackWith, playCard, canPlay, upgradeHosts, moveUpgrade, keywordsOf, pay, playCost, canPay, funds } from './rules.js';
import {
  A, E, opp, foes, mine, all, stFx, kwFx, pick, nonLeader, ground, atkNow, peek, pickUnitOrBase, searchTop, bottomRandom,
  playFromHand, divide, pickUpgrade, nameACard, canAttackU, host, opps, pickOpp, defender,
} from './cards.js';

const space = u => arenaOf(u) === 'space';
const force = u => hasTrait(u, 'Force');
const forceUnit = p => units(p).some(force);
const other1 = (c, list) => list.filter(u => u !== c.me);
const unitCard = u => data(u).t === 'unit';
/** Heal n from a base the player chooses. */
const healABase = (c, n) => { const t = pickUnitOrBase(c.p, `Heal ${n} damage from a base`, [], { hint: 'heal' }); if (t !== null) healBase(Number(t.slice(1)), n); };
/** "Search the top n of your deck for a Force unit, reveal it, and draw it." */
const forceSearch = (c, n) => searchTop(c.p, n, u => unitCard(u) && force(u), 1);
/** Return each upgrade (and token) on a unit that passes the filter: cards to their owner's hand, tokens are removed. */
const stripUpgrade = it => { if (it.k === 'up') { detach(it.up, 'hand'); say(`${nameOf(it.up)} returns to its owner's hand`); } else { const h = card(it.u); if (it.k === 'ex') h.ex--; else h.sh--; } };
const nonUniqueUp = it => it.k !== 'up' || !isUnique(it.up);

// ---------------------------------------------------------------------------------------------
// Bases
// ---------------------------------------------------------------------------------------------
/** "When a friendly Force unit attacks: The Force is with you." (Forceteki LofCommonForceBase) */
const forceBase = { when: [{ ev: 'attackBegins', if: c => ctrlOf(c.ev.u) === c.p && force(c.ev.u), run: c => createForce(c.p) }] };
for (const id of ['LOF_020', 'LOF_021', 'LOF_023', 'LOF_024', 'LOF_026', 'LOF_027', 'LOF_029', 'LOF_030']) A[id] = forceBase;
A.LOF_019 = { when: [{ ev: 'regroupStart', if: c => units(c.p).some(u => remaining(u) >= 4), run: c => createForce(c.p) }] };
A.LOF_022 = { action: [{ label: 'The Force is with you (no more than 3 times each game)', cost: {}, can: c => (card(c.me).uses || 0) < 3 && !forceWith(c.p), run: c => { card(c.me).uses = (card(c.me).uses || 0) + 1; createForce(c.p); } }] };
A.LOF_025 = { when: [{ ev: 'baseDamage', if: c => c.ev.combat && c.ev.by === c.p && c.ev.p !== c.p && c.ev.n >= 3, run: c => createForce(c.p) }] };
A.LOF_028 = { action: [{ label: 'Exhaust a friendly unit: the Force is with you', cost: { exhFriendly: 1 }, can: c => !forceWith(c.p), run: c => createForce(c.p) }] };

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
const exhForce = { exh: 1, force: 1 };
const sentinelFriendly = (c, may) => { const t = pick(c, 'Give a friendly unit Sentinel for this phase', mine(c), { may, hint: 'ally' }); if (t !== null) kwFx(t, { sentinel: true }); };
const talzin = (c, may) => { const t = pick(c, 'Give a unit -1/-1 for this phase', all(), { may, hint: 'foe' }); if (t !== null) stFx(t, -1, -1); };
const snoke = c => {
  const vil = mine(c).filter(u => hasAspect(u, 'Villainy'));
  if (!vil.length) return;
  const top = Math.max(...vil.map(power));
  const t = pick(c, 'Give an Experience token to the most powerful friendly Villainy unit', vil.filter(u => power(u) === top), { hint: 'ally' });
  if (t !== null) giveExp(t);
};
const maul = c => {
  const a = pick(c, 'Deal 1 damage to a unit', all(), { hint: 'foe' }); if (a === null) return;
  const b = pick(c, 'Deal 1 damage to a different unit', all().filter(u => u !== a), { hint: 'foe' });
  damage(a, 1, { defer: true }); if (b !== null) damage(b, 1, { defer: true }); sweep();
};
const calKestis = c => { const q = pickOpp(c, 'Cal Kestis: which opponent chooses a ready unit to exhaust?'); const t = pickUnit(q, 'Choose a ready unit you control: it is exhausted', units(q).filter(u => !card(u).x), { hint: 'sac' }); if (t !== null) exhaust(t); };
const quiGon = (c, may) => {
  const back = pick(c, 'Return a friendly non-leader unit to its owner\'s hand', mine(c).filter(nonLeader), { may, hint: 'sac' });
  if (back === null) return;
  const cost = costOfCard(back);
  bounce(back);
  playFromHand(c.p, { filter: u => unitCard(u) && !hasAspect(u, 'Villainy') && costOfCard(u) < cost, free: true, may: true, prompt: `Play a non-Villainy unit that costs less than ${cost} for free` });
};
const playVillainyNonUnit = c => playFromHand(c.p, { upgrades: true, noPenalty: true, filter: u => !unitCard(u) && hasAspect(u, 'Villainy'), prompt: 'Play a Villainy non-unit card (no aspect penalty)' });
const playEvent1 = c => playFromHand(c.p, { reduce: 1, filter: u => data(u).t === 'event', prompt: 'Play an event (it costs 1 less)' });
/** Darth Revan: "When a friendly unit attacks and defeats a unit". */
const revanIf = c => ctrlOf(c.ev.u) === c.p && isUnit(c.ev.u);

A.LOF_001 = {
  lead: { action: [{ label: 'Discard a card from your hand; if it is an upgrade, draw a card', cost: { exh: 1 }, can: c => P(c.p).hand.length > 0, run: c => { const t = pick(c, 'Discard a card from your hand', P(c.p).hand, { hint: 'worst' }); if (t === null) return; discardFromHand(c.p, t); if (data(t).t === 'upgrade') draw(c.p, 1); } }] },
  unit: { deployed: c => {
    for (;;) {
      const cands = P(c.p).disc.filter(u => data(u).t === 'upgrade' && upgradeHosts(c.p, u).includes(c.me) && canPay(c.p, playCost(c.p, u, { to: c.me })));
      const u = pick(c, 'Play an upgrade from your discard pile on Kylo Ren (paying its cost)', cands, { may: true, hint: 'best' });
      if (u === null || !isUnit(c.me)) break;
      playCard(c.p, u, { to: c.me });
    }
  } },
};
A.LOF_002 = { lead: { action: [{ label: 'Give a unit -1/-1 for this phase', cost: exhForce, run: c => talzin(c, false) }] }, unit: { attack: c => talzin(c, true) } };
A.LOF_003 = { lead: { action: [{ label: 'Give a friendly unit Sentinel for this phase', cost: exhForce, run: c => sentinelFriendly(c, false) }] }, unit: { attack: c => sentinelFriendly(c, true) } };
A.LOF_004 = {
  lead: { action: [{ label: 'Give a Shield token to a Creature or Spectre unit', cost: { res: 1, exh: 1 }, run: c => { const t = pick(c, 'Give a Shield token to a Creature or Spectre unit', all().filter(u => hasTrait(u, 'Creature') || hasTrait(u, 'Spectre')), { hint: 'ally' }); if (t !== null) giveShield(t); } }] },
  unit: { stat: (s, u) => (u === s && units(ctrlOf(s)).some(x => x !== s && (hasTrait(x, 'Creature') || hasTrait(x, 'Spectre'))) ? { p: 2, h: 2 } : null) },
};
A.LOF_005 = {
  lead: { action: [{ label: 'Play a unit sharing a keyword with a friendly unit that attacked this phase (1 less)', cost: { exh: 1 }, can: c => ph().attacked.some(u => isUnit(u) && ctrlOf(u) === c.p), run: c => {
    const f = pick(c, 'Choose a friendly unit that attacked this phase', [...new Set(ph().attacked)].filter(u => isUnit(u) && ctrlOf(u) === c.p), { hint: 'ally' });
    if (f === null) return;
    const ks = keywordsOf(f);
    playFromHand(c.p, { reduce: 1, filter: u => unitCard(u) && keywordsOf(u).some(k => ks.includes(k)), prompt: `Play a unit that shares a keyword with ${nameOf(f)} (it costs 1 less)` });
  } }] },
  unit: { attack: c => addFx({ k: 'cost', p: c.p, n: -1, req: { unit: true, sharesKw: true }, once: 1, until: 'phase' }) },
};
A.LOF_006 = { lead: { action: [{ label: 'Give an Experience token to your most powerful Villainy unit', cost: { res: 1, exh: 1 }, run: snoke }] }, unit: { attack: snoke } };
A.LOF_007 = {
  lead: { deployIf: p => resources(p) + forceUsedThisPhase(p) >= 9, action: [{ label: 'The Force is with you', cost: { exh: 1 }, run: c => createForce(c.p) }] },
  unit: { stat: (s, u) => (u === s && forceWith(ctrlOf(s)) ? { p: 4, kw: { overwhelm: true } } : null) },
};
A.LOF_008 = {
  lead: { action: [{ label: 'Give an Experience token to a unit without one', cost: exhForce, run: c => { const t = pick(c, 'Give an Experience token to a unit without an Experience token', all().filter(u => !card(u).ex), { hint: 'ally' }); if (t !== null) giveExp(t); } }] },
  unit: { attack: c => { const t = pick(c, 'You may give an Experience token to another unit without one', all().filter(u => u !== c.me && !card(u).ex), { may: true, hint: 'ally' }); if (t !== null) giveExp(t); } },
};
A.LOF_009 = { lead: { action: [{ label: 'Deal 1 damage to a unit and 1 damage to a different unit', cost: exhForce, run: maul }] }, unit: { attack: maul } };
A.LOF_010 = {
  lead: { action: [{ label: 'Play a unit from your hand; it gains Hidden for this phase', cost: { exh: 1 }, run: c => playFromHand(c.p, { filter: unitCard, fx: [{ k: 'kw', kw: { hidden: true }, until: 'phase' }], prompt: 'Play a unit (it gains Hidden for this phase)' }) }] },
  unit: { attack: c => addFx({ k: 'nextUnit', p: c.p, kw: { hidden: true }, until: 'phase' }) },
};
A.LOF_011 = {
  lead: { action: [{ label: 'If you attacked with a Jedi unit this phase, deal 2 damage to a unit', cost: { res: 1, exh: 1 }, run: c => { const t = pick(c, 'Deal 2 damage to a unit (if you attacked with a Jedi unit this phase)', all(), { hint: 'foe' }); if (t !== null && ph().attacked.some(u => ctrlOf(u) === c.p && hasTrait(u, 'Jedi'))) damage(t, 2); } }] },
  unit: { stat: (s, u) => (u === s ? { p: units(ctrlOf(s)).filter(x => x !== s && hasTrait(x, 'Jedi')).length } : null) },
};
A.LOF_012 = {
  lead: { action: [{ label: 'If you played a non-unit Force card this phase, deal 1 damage to a unit', cost: { exh: 1 }, run: c => { const t = pick(c, 'Deal 1 damage to a unit (if you played a non-unit Force card this phase)', all(), { hint: 'foe' }); if (t !== null && ph().played[c.p].some(u => !unitCard(u) && force(u))) damage(t, 1); } }] },
  unit: { deployed: c => { if (P(c.p).hand.length && yn(c.p, 'Discard your hand to draw 2 cards?')) { for (const u of P(c.p).hand.slice()) discardFromHand(c.p, u); draw(c.p, 2); } } },
};
A.LOF_013 = { lead: { action: [{ label: 'Play an event from your hand (1 less)', cost: exhForce, run: playEvent1 }] }, unit: { action: [{ label: 'Play an event from your hand (1 less)', cost: { force: 1 }, run: playEvent1 }] } };
A.LOF_014 = {
  lead: { action: [{ label: 'Attack with a friendly unit; the defender gets -2/-0', cost: exhForce, run: c => attackWith(c.p, { dp: -2 }) }] },
  unit: { attack: c => { const t = c.ev.t; if (t !== 'base' && isUnit(t)) stFx(t, -2, 0, 'attack'); } },
};
A.LOF_015 = { lead: { action: [{ label: 'An opponent exhausts a ready unit they control', cost: exhForce, run: calKestis }] }, unit: { attack: calKestis } };
A.LOF_016 = {
  lead: { action: [{ label: 'Return a friendly unit to hand and play a cheaper non-Villainy unit for free', cost: exhForce, run: c => quiGon(c, false) }] },
  unit: { completes: c => quiGon(c, true) },
};
A.LOF_017 = {
  lead: { when: [{ ev: 'attackDefeats', if: c => revanIf(c) && !card(c.me).x && atHome(c.me), may: 'exhaust Darth Revan to give an Experience token to the attacker', run: c => { exhaust(c.me); giveExp(c.ev.u); } }] },
  unit: { when: [{ ev: 'attackDefeats', if: revanIf, may: 'give an Experience token to the attacker', run: c => giveExp(c.ev.u) }] },
};
A.LOF_018 = { lead: { action: [{ label: 'Play a Villainy non-unit card (no aspect penalty)', cost: exhForce, run: playVillainyNonUnit }] }, unit: { action: [{ label: 'Play a Villainy non-unit card (no aspect penalty)', cost: { force: 1 }, run: playVillainyNonUnit }] } };

// ---------------------------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------------------------
// Vigilance
A.LOF_031 = { defeated: c => { if (mayUseForce(c.p, 'Karis: use the Force to give a unit -2/-2?')) { const t = pick(c, 'Give a unit -2/-2 for this phase', all(), { hint: 'foe' }); if (t !== null) stFx(t, -2, -2); } } };
A.LOF_033 = {
  played: c => { const t = pick(c, 'You may exhaust a Force unit', all().filter(force), { may: true, hint: 'foe' }); if (t !== null) exhaust(t); },
  attack: c => { for (const u of foes(c)) addFx({ k: 'trait', u, del: ['Force'], until: 'phase' }); say('Each enemy unit loses the Force trait for this phase'); },
};
A.LOF_035 = { played: c => { if (mayUseForce(c.p, 'Use the Force to give a unit -3/-3?')) { const t = pick(c, 'Give a unit -3/-3 for this phase', all(), { hint: 'foe' }); if (t !== null) stFx(t, -3, -3); } } };
A.LOF_036 = { played: c => {
  const t = pick(c, 'You may defeat a friendly Night unit not named Old Daka', mine(c).filter(u => hasTrait(u, 'Night') && nameOf(u) !== 'Old Daka'), { may: true, hint: 'sac' });
  if (t === null) return;
  defeat(t);
  if (card(t).z === 'disc' && unitCard(t) && canPlay(c.p, t, { free: true }) && yn(c.p, `Play ${nameOf(t)} from your discard pile for free?`)) playCard(c.p, t, { free: true });
} };
A.LOF_037 = {
  played: c => {
    const f = pick(c, 'Give a Shield token to a friendly unit', mine(c), { hint: 'ally' }); if (f !== null) giveShield(f);
    const e = pick(c, 'Give a Shield token to an enemy unit', foes(c), { hint: 'foe' }); if (e !== null) giveShield(e);
  },
  attack: c => { const t = pick(c, 'Defeat an enemy unit with a Shield token on it', foes(c).filter(u => card(u).sh > 0), { hint: 'foe' }); if (t !== null) defeat(t); },
};
A.LOF_038 = { completes: c => { const t = pick(c, 'You may defeat a unit with less remaining HP than Pong Krell\'s power', all().filter(u => remaining(u) < power(c.me)), { may: true, hint: 'foe' }); if (t !== null) defeat(t); } };
A.LOF_039 = { played: c => { if (mayUseForce(c.p, 'Use the Force to defeat each non-Sith unit with 3 or less remaining HP?')) defeatAll(all().filter(u => !hasTrait(u, 'Sith') && remaining(u) <= 3)); } };
A.LOF_044 = { cantAttack: (s, u) => u === s };
A.LOF_045 = { attack: c => { for (const u of other1(c, mine(c)).filter(x => hasTrait(x, 'Jedi'))) kwFx(u, { restore: 1 }); } };
A.LOF_046 = { attack: c => { const t = pick(c, 'You may give an Experience token to another Creature or Spectre unit', all().filter(u => u !== c.me && (hasTrait(u, 'Creature') || hasTrait(u, 'Spectre'))), { may: true, hint: 'ally' }); if (t !== null) giveExp(t); } };
A.LOF_047 = { defend: c => { if (yn(c.p, 'T-6 Shuttle 1974: give it an Experience token?')) giveExp(c.me); } };
A.LOF_048 = { played: c => { if (mayUseForce(c.p, 'Use the Force to heal 3 damage from a base?')) healABase(c, 3); } };
A.LOF_049 = { stat: (s, u) => { const a = atkNow(); return u === s && a && a.t === s ? { p: 2 } : null; } };
A.LOF_050 = { stat: (s, u) => (u === s && forceWith(ctrlOf(s)) ? { kw: { grit: true } } : null) };
A.LOF_055 = { when: [{ ev: 'regroupStart', run: c => { for (const u of other1(c, mine(c)).filter(x => !hasTrait(x, 'Vehicle'))) giveExp(u); } }] };
A.LOF_057 = { defeated: c => forceSearch(c, 5) };
A.LOF_058 = A.SOR_061;   // Guardian of the Whills (a Spark of Rebellion reprint)
A.LOF_059 = { defeated: c => draw(c.p, 1) };
A.LOF_060 = { stat: (s, u) => { if (u !== s) return null; const p = ctrlOf(s); return forceUnit(p) || all().some(h => card(h).ups.some(up => ctrlOf(up) === p && hasTrait(up, 'Force'))) ? { p: 1, h: 1 } : null; } };
A.LOF_062 = { stat: (s, u) => { if (u !== s) return null; const n = upgradesOn(s).length; return { p: n, h: n }; } };
A.LOF_063 = {
  cantAttack: (s, u) => u === s && card(s).d === 0,
  when: [{ ev: 'attackDefeats', if: c => c.ev.u === c.me && isUnit(c.me), run: c => heal(c.me, 2) }],
};
A.LOF_064 = { defeated: c => { const t = pick(c, 'You may give a Shield token to a damaged non-Vehicle unit', all().filter(u => isDamaged(u) && !hasTrait(u, 'Vehicle')), { may: true, hint: 'ally' }); if (t !== null) giveShield(t); } };
A.LOF_065 = { attack: c => {
  const v = choose(pickOpp(c, 'Watto: which opponent chooses?'), `Watto: choose what ${seatName(c.p)} does`, [['exp', `${seatName(c.p)} gives an Experience token to a friendly unit`], ['draw', `${seatName(c.p)} draws a card`]], { hint: 'opp' });
  if (v === 'sexp') { const t = pick(c, 'Give an Experience token to a friendly unit', mine(c), { hint: 'ally' }); if (t !== null) giveExp(t); } else draw(c.p, 1);
} };
A.LOF_067 = { defend: c => { if (mayUseForce(c.p, 'Chirrut Îmwe: use the Force to give the attacker -2/-0 for this attack?')) { const a = atkNow(); if (a && isUnit(a.u)) stFx(a.u, -2, 0, 'attack'); } } };
A.LOF_068 = { attack: c => searchTop(c.p, 5, u => data(u).t === 'upgrade' && hasTrait(u, 'Item'), 1) };
const anakinMortis = asp => c => {
  if (!P(c.p).disc.some(u => hasAspect(u, asp))) return;
  const t = pick(c, `You may give a unit -3/-3 for this phase (a ${asp} card is in your discard pile)`, all(), { may: true, hint: 'foe' });
  if (t !== null) stFx(t, -3, -3);
};
A.LOF_070 = { played: c => { anakinMortis('Heroism')(c); sweep(); anakinMortis('Villainy')(c); } };
A.LOF_071 = { played: c => { const t = pick(c, 'You may defeat a space unit with 6 or less remaining HP', all().filter(u => space(u) && remaining(u) <= 6), { may: true, hint: 'foe' }); if (t !== null) defeat(t); } };
A.LOF_072 = { played: c => { if (mayUseForce(c.p, 'Use the Force to give a Shield token to each of up to 5 units?')) for (const u of pickMany(c.p, 'Give a Shield token to a unit', all(), 5, { hint: 'ally' })) giveShield(u); } };
A.LOF_073 = {
  stat: (s, u) => (ctrlOf(u) === ctrlOf(s) && upgradesOn(u).length ? { kw: { noEnemyExhaust: true, noEnemyBounce: true } } : null),
  traits: (s, u) => (isLeader(u) && ctrlOf(u) === ctrlOf(s) ? { add: ['Mandalorian'] } : null),
};

// Command
A.LOF_081 = { stat: (s, u) => (u === s && units(ctrlOf(s)).some(x => x !== s && hasAspect(x, 'Villainy')) ? { p: 2 } : null) };
const vanee = c => {
  const it = pickUpgrade(c.p, 'You may defeat an Experience token on a friendly unit', mine(c).filter(u => card(u).ex > 0), { may: true, hint: 'ally' });
  if (!it || it.k !== 'ex') return;
  defeatUpgrade(it);
  const t = pick(c, 'Give an Experience token to a friendly unit', mine(c), { hint: 'ally' }); if (t !== null) giveExp(t);
};
A.LOF_082 = { played: vanee, attack: vanee };
A.LOF_083 = { stat: (s, u) => (u === s ? { p: P(ctrlOf(s)).disc.filter(x => unitCard(x) && hasTrait(x, 'Trooper')).length } : null) };
A.LOF_085 = { stat: (s, u) => (u === s && units(ctrlOf(s)).some(x => power(x) >= 4) ? { kw: { sentinel: true } } : null) };
A.LOF_086 = { when: [{ ev: 'attackDefeats', if: c => c.ev.u === c.me && isUnit(c.me), run: c => { if (c.ev.cost > 0) giveExp(c.me, c.ev.cost); } }] };
A.LOF_087 = { when: [{ ev: 'played', if: c => c.ev.t === 'unit' && c.ev.p === c.p && c.ev.u !== c.me && forceWith(c.p), may: 'use the Force to give a unit +2/+2', run: c => { if (!useForce(c.p)) return; const t = pick(c, 'Give a unit +2/+2 for this phase', all(), { hint: 'ally' }); if (t !== null) stFx(t, 2, 2); } }] };
A.LOF_089 = { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) && hasTrait(u, 'Vehicle') ? { p: 6, h: 6 } : null) };
A.LOF_092 = { played: c => { if (units(c.p).some(u => hasTrait(u, 'Jedi')) && yn(c.p, 'Give Point Rain Reclaimer an Experience token?')) giveExp(c.me); } };
A.LOF_094 = { action: [{ label: 'Play a unit from your hand (2 less)', cost: exhForce, run: c => playFromHand(c.p, { filter: unitCard, reduce: 2, prompt: 'Play a unit (it costs 2 less)' }) }] };
A.LOF_095 = { defeated: c => { const t = pick(c, 'You may give an Experience token to a unique unit', all().filter(isUnique), { may: true, hint: 'ally' }); if (t !== null) giveExp(t); } };
A.LOF_096 = { when: [{ ev: 'played', if: c => c.ev.t === 'unit' && c.ev.p === c.p && force(c.ev.u), run: c => kwFx(c.me, { sentinel: true }) }] };
A.LOF_097 = { defeated: c => { if (card(c.me).z === 'disc' && mayUseForce(c.p, 'Use the Force to put Eeth Koth into play as a resource?')) { addResource(c.p, c.me); say(`${seatName(c.p)} puts Eeth Koth into play as a resource`); } } };
A.LOF_098 = {
  stat: (s, u) => (u === s && space(s) ? { kw: { noReady: true } } : null),
  action: [{ label: 'Move to the ground arena; each friendly Heroism unit gets +2/+2 for this phase', cost: { force: 1 }, can: c => space(c.me), run: c => {
    for (const u of mine(c).filter(x => hasAspect(x, 'Heroism'))) addFx({ k: 'st', u, p: 2, h: 2, until: 'phase' });
    moveArena(c.me, 'ground'); say('Each friendly Heroism unit gets +2/+2 for this phase');
  } }],
};
A.LOF_099 = { played: c => { for (const u of pickMany(c.p, 'Give an Experience token to a Force unit', all().filter(force), 3, { hint: 'ally' })) giveExp(u); } };
A.LOF_100 = { played: c => {
  const top = topCards(c.p, 7); peek(c.p, top);
  const u = pick(c, 'Play a unit from the top 7 (it costs 3 less)', top.filter(x => unitCard(x) && canPlay(c.p, x, { reduce: 3 })), { may: true, hint: 'best' });
  if (u !== null) { say(`${seatName(c.p)} reveals ${nameOf(u)}`); playCard(c.p, u, { reduce: 3 }); }
  bottomRandom(top.filter(x => x !== u));
} };
A.LOF_101 = {
  played: c => { if (mayUseForce(c.p, 'Use the Force to heal 5 damage from a base?')) healABase(c, 5); },
  when: [{ ev: 'forceUsed', if: c => c.ev.p === c.p, may: 'deal damage to a unit equal to twice the number of units you control', run: c => { const n = 2 * units(c.p).length; const t = pick(c, `Deal ${n} damage to a unit`, all(), { hint: 'foe' }); if (t !== null) damage(t, n); } }],
};
A.LOF_105 = { stat: (s, u) => {
  if (u !== s) return null;
  const others = units(ctrlOf(s)).filter(x => x !== s).map(kwOf);
  const kw = {};
  for (const k of ['ambush', 'grit', 'hidden', 'overwhelm', 'saboteur', 'sentinel', 'shielded']) if (others.some(o => o[k])) kw[k] = true;
  if (others.some(o => o.raid)) kw.raid = 2;
  if (others.some(o => o.restore)) kw.restore = 2;
  return { kw };
} };
A.LOF_106 = { attack: c => { const t = pick(c, 'You may give another unit +5/+5 for this phase', all().filter(u => u !== c.me), { may: true, hint: 'ally' }); if (t !== null) stFx(t, 5, 5); } };
A.LOF_108 = {
  costMod: (s, p, u) => (ctrlOf(s) === p && unitCard(u) && hasTrait(u, 'Creature') && !ph().played[p].some(x => x !== u && unitCard(x) && hasTrait(x, 'Creature')) ? -1 : 0),
  lessDamage: (s, u, n, o) => (o.src !== undefined && o.src !== null && card(o.src) && isUnit(o.src) && ctrlOf(u) === ctrlOf(s) && ctrlOf(o.src) === ctrlOf(s) && hasTrait(o.src, 'Creature') ? 0 : n),
};
A.LOF_111 = { played: c => { if (mine(c).some(u => force(u) && canAttackU(u)) && yn(c.p, 'Attack with a Force unit (+2/+0)?')) attackWith(c.p, { filter: force, p: 2, prompt: 'Attack with a Force unit (+2/+0)' }); } };
A.LOF_114 = { played: c => { const t = pick(c, 'You may give another friendly unit Overwhelm for this phase', other1(c, mine(c)), { may: true, hint: 'ally' }); if (t !== null) kwFx(t, { overwhelm: true }); } };
const dagoyan = c => { if (mayUseForce(c.p, 'Use the Force to search the top 5 cards for a Force unit?')) forceSearch(c, 5); };
A.LOF_115 = { played: dagoyan, defeated: dagoyan };
A.LOF_117 = { defeated: c => {
  const top = topCards(c.p, 8); peek(c.p, top);
  const got = []; let left = 4;
  for (;;) {
    const u = pick(c, `Discard a Clone unit (combined cost ${4 - left} of 4)`, top.filter(x => !got.includes(x) && unitCard(x) && hasTrait(x, 'Clone') && costOfCard(x) <= left), { may: true, hint: 'best' });
    if (u === null) break;
    got.push(u); left -= costOfCard(u);
  }
  for (const u of got) { moveTo(u, 'disc'); addFx({ k: 'playFromDisc', p: c.p, u, free: 1, until: 'phase' }); say(`${seatName(c.p)} discards ${nameOf(u)}: they may play it for free this phase`); }
  bottomRandom(top.filter(x => !got.includes(x)));
} };
A.LOF_118 = { stat: (s, u) => (u === s && opponents(ctrlOf(s)).some(forceUnit) ? { kw: { ambush: true } } : null) };
A.LOF_121 = { played: c => { const n = mine(c).filter(u => remaining(u) >= 7).length; if (n) draw(c.p, n); } };

// Aggression
A.LOF_129 = { attack: c => createForce(c.p), defeated: c => createForce(c.p) };
A.LOF_130 = { when: [{ ev: 'unitDefeated', if: c => c.ev.ctrl !== c.p, run: c => damageBase(c.ev.ctrl, 1, { by: c.p }) }] };
A.LOF_132 = { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) && hasTrait(u, 'Inquisitor') ? { kw: { hidden: true } } : null) };
A.LOF_133 = { played: c => { const t = pick(c, 'You may deal 2 damage to a Force unit', all().filter(force), { may: true, hint: 'foe' }); if (t !== null) damage(t, 2); } };
A.LOF_134 = { action: [{ label: 'Deal 2 damage to a ground unit', cost: { exh: 1 }, run: c => { const t = pick(c, 'Deal 2 damage to a ground unit', all().filter(ground), { hint: 'foe' }); if (t !== null) damage(t, 2); } }] };
A.LOF_135 = { attack: c => { const t = pick(c, 'You may give another friendly Inquisitor unit +2/+0 for this phase', other1(c, mine(c)).filter(u => hasTrait(u, 'Inquisitor')), { may: true, hint: 'ally' }); if (t !== null) stFx(t, 2, 0); } };
const savage = c => { if (!mayUseForce(c.p, 'Use the Force (if you don\'t, 9 damage to your base)?')) damageBase(c.p, 9); };
A.LOF_137 = { played: savage, defeated: savage };
A.LOF_142 = { when: [{ ev: 'played', if: c => c.ev.t === 'event' && c.ev.p !== c.p, run: c => damageBase(c.ev.p, 1, { by: c.p }) }] };
A.LOF_144 = { attack: c => { const t = pick(c, 'You may deal 1 damage to a space unit', all().filter(space), { may: true, hint: 'foe' }); if (t !== null) damage(t, 1); } };
A.LOF_145 = { played: c => { if (!hasInitiative(c.p)) return; const t = pick(c, 'Deal 2 damage to an enemy ground unit', foes(c).filter(ground), { hint: 'foe' }); if (t !== null) damage(t, 2); } };
A.LOF_146 = { played: c => { if (mayUseForce(c.p, 'Use the Force to draw 2 cards?')) draw(c.p, 2); } };
A.LOF_147 = { played: c => {
  const h = pick(c, 'You may defeat any number of upgrades on a unit', all().filter(u => upgradesOn(u).length), { may: true, hint: 'foe' });
  if (h === null) return;
  for (;;) { const it = pickUpgrade(c.p, 'Defeat an upgrade', [h], { may: true, hint: 'foe' }); if (!it) break; defeatUpgrade(it); if (!isUnit(h)) break; }
} };
A.LOF_148 = { onDraw: c => {
  if (![...leaderCards(c.p), P(c.p).base].some(u => hasAspect(u, 'Aggression'))) return;
  if (!yn(c.p, 'Rey, With Palpatine\'s Power: reveal her to deal 2 damage to a unit and 2 damage to a base?')) return;
  say(`${seatName(c.p)} reveals Rey, With Palpatine's Power`);
  const t = pick(c, 'Deal 2 damage to a unit', all(), { hint: 'foe' });
  const b = pickUnitOrBase(c.p, 'Deal 2 damage to a base', [], { hint: 'foe' });
  if (t !== null) damage(t, 2, { defer: true });
  if (b !== null) damageBase(Number(b.slice(1)), 2, { by: c.p });
  sweep();
} };
A.LOF_149 = { played: c => { if (mayUseForce(c.p, 'Use the Force to deal 4 damage to a unit?')) { const t = pick(c, 'Deal 4 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 4); } } };
A.LOF_150 = { played: c => {
  const cands = P(c.p).hand.filter(u => data(u).t === 'upgrade' && hasTrait(u, 'Lightsaber') && upgradeHosts(c.p, u).includes(c.me));
  const u = pick(c, 'You may play a Lightsaber upgrade from your hand for free on Cin Drallig', cands, { may: true, hint: 'best' });
  if (u === null) return;
  playCard(c.p, u, { free: true, to: c.me });
  if (isUnit(c.me)) ready(c.me);
} };
A.LOF_153 = { stat: (s, u) => (u === s ? { p: 2 * card(s).d } : null) };
A.LOF_155 = { played: c => { const it = pickUpgrade(c.p, 'You may defeat a non-unique upgrade', all(), { may: true, hint: 'foe', filter: nonUniqueUp }); if (it) defeatUpgrade(it); } };
A.LOF_156 = {
  played: c => { if (mayUseForce(c.p, 'Use the Force to give Infused Brawler 2 Experience tokens?')) giveExp(c.me, 2); },
  completes: c => { if (card(c.me).ex > 0) { card(c.me).ex--; say('An Experience token on Infused Brawler is defeated'); sweep(); } },
};
A.LOF_158 = { played: c => { if (!other1(c, mine(c)).some(u => hasAspect(u, 'Aggression'))) return; const t = pick(c, 'You may deal 2 damage to a ground unit', all().filter(ground), { may: true, hint: 'foe' }); if (t !== null) damage(t, 2); } };
A.LOF_159 = { defeated: c => { if (mayUseForce(c.p, 'Use the Force to make your opponent discard a card?')) { for (const q of opps(c)) { const t = pickUnit(q, 'Discard a card from your hand', P(q).hand, { hint: 'worst' }); if (t !== null) discardFromHand(q, t); } } } };
A.LOF_160 = { attack: c => { const d = pick(c, 'You may discard a card from your hand to deal 2 damage to a unit', P(c.p).hand, { may: true, hint: 'worst' }); if (d === null) return; discardFromHand(c.p, d); const t = pick(c, 'Deal 2 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 2); } };
A.LOF_162 = { stat: (s, u) => (u === s && units(ctrlOf(s)).some(x => x !== s && hasAspect(x, 'Aggression')) ? { kw: { raid: 2 } } : null) };
A.LOF_163 = { attack: c => { if (power(c.me) >= 6 && yn(c.p, 'Quinlan Vos: deal 2 damage to an enemy base?')) damageBase(pickOpp(c, 'Quinlan Vos: deal 2 damage to which enemy base?', { hint: 'foe' }), 2, { by: c.p }); } };
const asajj = c => { const t = pick(c, 'Give another friendly Force unit +2/+0 for this phase', other1(c, mine(c)).filter(force), { hint: 'ally' }); if (t !== null) stFx(t, 2, 0); };
A.LOF_165 = { played: asajj, attack: asajj };
A.LOF_166 = { combat: c => { if (c.ev.toBase && yn(c.p, 'Blockade Runner: give it an Experience token?')) giveExp(c.me); } };
A.LOF_167 = { played: c => { if (!hasInitiative(c.p)) return; const ts = pickMany(c.p, 'Deal 1 damage to a unit', all(), 3, { hint: 'foe' }); for (const u of ts) damage(u, 1, { defer: true }); sweep(); } };
A.LOF_169 = { stat: (s, u) => (ctrlOf(u) === ctrlOf(s) && hasTrait(u, 'Droid') ? { kw: { raid: 2 } } : null) };
A.LOF_170 = { attack: c => { for (const u of all().filter(x => x !== c.me)) damage(u, 3, { defer: true, src: c.me }); sweep(); } };

// Cunning
A.LOF_178 = { action: [{ label: 'Exhaust a unit', cost: exhForce, run: c => { const t = pick(c, 'Exhaust a unit', all(), { hint: 'foe' }); if (t !== null) exhaust(t); } }] };
A.LOF_180 = { defeated: c => addFx({ k: 'nextUnit', p: c.p, kw: { ambush: true }, until: 'phase' }) };
A.LOF_184 = { attack: c => {
  if (!P(c.p).deck.length || !yn(c.p, 'Second Sister: discard the top 2 cards of your deck?')) return;
  const d = discardTop(c.p, 2); say(`${seatName(c.p)} discards ${d.map(nameOf).join(', ')}`);
  const n = d.filter(force).length;
  for (let k = 0; k < n; k++) { const r = P(c.p).res.find(u => card(u).x); if (r !== undefined) ready(r); }
  if (n) say(`${seatName(c.p)} readies ${n === 1 ? 'a resource' : `${n} resources`}`);
} };
A.LOF_185 = { played: c => {
  if (!mayUseForce(c.p, 'Use the Force to return a non-leader unit that costs 4 or less to its owner\'s hand?')) return;
  const t = pick(c, 'Return a non-leader unit that costs 4 or less to its owner\'s hand', all().filter(u => nonLeader(u) && costOfCard(u) <= 4), { hint: 'foe' });
  if (t === null) return;
  bounce(t);
  const q = ownerOf(t);
  if (card(t).z === 'hand' && canPlay(q, t, { free: true }) && yn(q, `Play ${nameOf(t)} for free?`)) playCard(q, t, { free: true });
} };
A.LOF_186 = { stat: (s, u) => (ctrlOf(u) === ctrlOf(s) ? { kw: { raidX2: true } } : null) };
A.LOF_191 = { played: c => { const t = pick(c, 'Choose another friendly unit: +1/+0 and Saboteur while BD-1 is in play', other1(c, mine(c)), { hint: 'ally' }); if (t === null) return; addFx({ k: 'st', u: t, p: 1, h: 0, src: c.me }); addFx({ k: 'kw', u: t, kw: { saboteur: true }, src: c.me }); say(`${nameOf(t)} gets +1/+0 and Saboteur while BD-1 is in play`); } };
A.LOF_193 = { played: c => createForce(c.p) };
A.LOF_194 = { played: c => draw(c.p, 1), defeated: c => { const t = pickUnit(c.p, 'Discard a card from your hand', P(c.p).hand, { hint: 'worst' }); if (t !== null) discardFromHand(c.p, t); } };
A.LOF_195 = { played: c => { if (mayUseForce(c.p, 'Use the Force to ready Vernestra Rwoh?')) ready(c.me); } };
A.LOF_196 = { stat: (s, u) => (u === s && forceWith(ctrlOf(s)) ? { kw: { sentinel: true } } : null) };
A.LOF_197 = { attack: c => { addFx({ k: 'againWP', p: c.p, until: 'phase' }); say(`${seatName(c.p)} may use their next When Played ability this phase twice`); } };
A.LOF_198 = { played: c => { const t = pick(c, 'You may deal 2 damage to an exhausted unit', all().filter(u => card(u).x), { may: true, hint: 'foe' }); if (t !== null) damage(t, 2); } };
A.LOF_200 = { defeated: c => {
  const t = pick(c, 'You may choose a non-leader ground unit: its owner puts it on the top or bottom of their deck', all().filter(u => nonLeader(u) && ground(u)), { may: true, hint: 'foe' });
  if (t === null) return;
  const q = ownerOf(t);
  const top = choose(q, `Put ${nameOf(t)} on the top or the bottom of your deck?`, [['top', 'Top'], ['bot', 'Bottom']], { hint: 'own' }) === 'stop';
  leaveToDeck(t, top);
} };
/** A unit leaves play to the top or bottom of its owner's deck (When Defeated does not trigger). */
function leaveToDeck(u, top) {
  if (!isUnit(u)) return;
  if (isLeader(u)) { defeat(u); return; }
  const g = G(), c = g.c[u];
  for (const up of c.ups.slice()) detach(up, 'disc');
  g.fx = g.fx.filter(f => f.u !== u && f.src !== u);
  const ctrl = c.ctrl;
  moveTo(u, top ? 'deck' : 'deckBottom');
  ph().left.push({ u, ctrl });
  say(`${nameOf(u)} goes to the ${top ? 'top' : 'bottom'} of its owner's deck`);
}
A.LOF_204 = { attack: c => {
  const q = defender(c);
  if (!P(q).deck.length) return;
  const n = nameACard(c, 'Zuckuss: name a card');
  say(`${seatName(c.p)} names ${n}`);
  const [d] = discardTop(q, 1);
  if (d === undefined) return;
  say(`${seatName(q)} discards ${nameOf(d)} from their deck`);
  if (nameOf(d) === n) stFx(c.me, 4, 0, 'attack');
} };
A.LOF_206 = { action: [{ label: 'Attack with a friendly Droid unit (it deals damage equal to its remaining HP)', cost: { exh: 1 }, run: c => attackWith(c.p, { filter: u => hasTrait(u, 'Droid'), hpDmg: true, prompt: 'You may attack with a Droid unit (damage equal to its remaining HP)' }) }] };
const lothCat = c => { const t = pick(c, 'You may exhaust a ground unit', all().filter(ground), { may: true, hint: 'foe' }); if (t !== null) exhaust(t); };
A.LOF_207 = { played: lothCat, defeated: lothCat };
A.LOF_209 = { played: c => { for (const u of foes(c)) addFx({ k: 'noKw', u, name: 'hidden', until: 'phase' }); say('Each enemy unit loses Hidden for this phase'); } };
A.LOF_211 = { played: c => { for (const u of mine(c).filter(x => hasKw(x, 'hidden'))) kwFx(u, { untargetable: true }); say('Each friendly unit with Hidden can\'t be attacked this phase'); } };
A.LOF_212 = { stat: (s, u) => (u === s && opponents(ctrlOf(s)).some(q => units(q).some(x => card(x).x)) ? { kw: { raid: 2 } } : null) };
A.LOF_213 = { defeated: c => divide(c.p, 6, () => foes(c), 'Deal 6 damage divided among enemy units') };

// Villainy / Heroism / neutral
A.LOF_229 = { when: [{ ev: 'played', if: c => c.ev.t === 'upgrade' && c.ev.p === c.p && c.ev.host === c.me && forceWith(c.p), may: 'use the Force to draw a card', run: c => { if (useForce(c.p)) draw(c.p, 1); } }] };
A.LOF_231 = { stat: (s, u) => (u === s && forceWith(ctrlOf(s)) ? { kw: { ambush: true } } : null) };
A.LOF_233 = { stat: (s, u) => (u === s && isDamaged(s) ? { p: 3 } : null) };
A.LOF_234 = { played: c => { if (units(c.p).some(u => isLeader(u) && hasTrait(u, 'Sith')) && yn(c.p, 'Ready Darth Malak?')) ready(c.me); } };
A.LOF_235 = { defeated: () => { for (const u of all().filter(ground)) damage(u, 2, { defer: true }); sweep(); } };
A.LOF_237 = { stat: (s, u) => (ctrlOf(u) === ctrlOf(s) && forceWith(ctrlOf(s)) ? { p: 2 } : null) };
A.LOF_242 = { played: c => { const t = pick(c, 'You may give a Shield token to a unit with Sentinel', all().filter(u => hasKw(u, 'sentinel')), { may: true, hint: 'ally' }); if (t !== null) giveShield(t); } };
A.LOF_243 = { action: [{ label: 'If you played a Force card this phase, draw a card', cost: { exh: 1 }, run: c => { if (ph().played[c.p].some(force)) draw(c.p, 1); } }] };
A.LOF_244 = { stat: (s, u) => {
  if (u !== s) return null;
  const p = ctrlOf(s);
  const n = (units(p).some(x => x !== s && hasTrait(x, 'Jedi')) ? 1 : 0) + (all().some(h => card(h).ups.some(up => ctrlOf(up) === p && hasTrait(up, 'Lightsaber'))) ? 1 : 0);
  return n ? { p: n } : null;
} };
A.LOF_246 = { action: [{ label: 'Heal up to 2 damage from a unit, then deal that much damage to a unit', cost: { exh: 1 }, run: c => {
  const t = pick(c, 'Heal up to 2 damage from a unit', all().filter(isDamaged), { may: true, hint: 'heal' });
  if (t === null) return;
  const k = num(c.p, 'Heal how much?', 1, Math.min(2, card(t).d));
  const h = heal(t, k);
  if (!h) return;
  const o = pick(c, `Deal ${h} damage to a unit`, all(), { hint: 'foe' }); if (o !== null) damage(o, h);
} }] };
A.LOF_248 = { played: c => {
  const ups = mine(c).flatMap(h => card(h).ups.filter(up => ctrlOf(up) === c.p));
  const up = pick(c, 'You may move a friendly upgrade on a friendly unit to a different unit', ups.filter(up => upgradeHosts(c.p, up).some(h => h !== card(up).on)), { may: true, hint: 'ally' });
  if (up === null) return;
  const h = pick(c, `Attach ${nameOf(up)} to`, upgradeHosts(c.p, up).filter(x => x !== card(up).on), { hint: 'ally' });
  if (h !== null) moveUpgrade(up, h);
} };
A.LOF_249 = { when: [{ ev: 'played', if: c => c.ev.t === 'unit' && c.ev.p === c.p && c.ev.u !== c.me && isUnique(c.ev.u) && forceWith(c.p), may: 'use the Force to give Luke an Experience token and a Shield token', run: c => { if (useForce(c.p)) { giveExp(c.me); giveShield(c.me); } } }] };
A.LOF_250 = { attack: c => { const t = pick(c, 'You may heal 2 damage from another unit', all().filter(u => u !== c.me && isDamaged(u)), { may: true, hint: 'heal' }); if (t !== null) heal(t, 2); } };
A.LOF_252 = { when: [{ ev: 'baseDamage', if: c => c.ev.p === c.p && forceWith(c.p), may: 'use the Force to heal 2 damage from your base', run: c => { if (useForce(c.p)) healBase(c.p, 2); } }] };
A.LOF_255 = { played: c => { const k = num(c.p, 'Curious Flock: pay how many resources (an Experience token each)?', 0, Math.min(6, funds(c.p))); if (k) { pay(c.p, k); giveExp(c.me, k); } } };
A.LOF_258 = { attack: c => { const t = pick(c, 'Give an Experience token to a friendly Vehicle or Droid unit', mine(c).filter(u => hasTrait(u, 'Vehicle') || hasTrait(u, 'Droid')), { hint: 'ally' }); if (t !== null) giveExp(t); } };
A.LOF_259 = { played: c => { const t = pick(c, 'Deal 1 damage to a ground unit', all().filter(ground), { hint: 'foe' }); if (t !== null) damage(t, 1); } };
A.LOF_260 = { when: [{ ev: 'forceUsed', if: c => c.ev.p === c.p, may: 'deal 1 damage to The Father: the Force is with you', run: c => { if (damage(c.me, 1)) createForce(c.p); } }] };

// ---------------------------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------------------------
E('LOF_041', c => { const t = pick(c, 'Deal 2 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 2); createForce(c.p); });
E('LOF_042', c => {
  const sith = mine(c).filter(u => isUnique(u) && hasTrait(u, 'Sith'));
  const ch = sith.length >= 2 ? pickMany(c.p, 'Choose a friendly unique Sith unit', sith, 2, { min: 2, hint: 'ally' }) : [];
  for (const u of ch) { giveShield(u, 2); giveExp(u, 2); }
  defeatAll(mine(c).filter(u => !ch.includes(u)));
});
E('LOF_043', c => {
  const f = pick(c, 'Choose a friendly unit: it can\'t be defeated by having no remaining HP this phase', mine(c), { hint: 'ally' });
  if (f !== null) { addFx({ k: 'noHpDefeat', u: f, until: 'phase' }); say(`${nameOf(f)} can't be defeated by having no remaining HP this phase`); }
  const q = pickOpp(c, 'The Tragedy of Plagueis: which opponent chooses a unit they control to defeat?');
  const t = pickUnit(q, 'Choose a unit you control: it is defeated', units(q), { hint: 'sac' }); if (t !== null) defeat(t);
});
E('LOF_054', c => { const t = pick(c, 'Exhaust a friendly unit (it gets a Shield token and 2 Experience tokens)', mine(c).filter(u => !card(u).x), { hint: 'ally' }); if (t === null) return; exhaust(t); if (card(t).x) { giveExp(t, 2); giveShield(t); } });
E('LOF_075', c => { if (useForce(c.p)) { const t = pick(c, 'Heal 6 damage from a unit', all(), { hint: 'heal' }); if (t !== null) heal(t, 6); } });
E('LOF_076', c => { const u = playFromHand(c.p, { filter: x => unitCard(x) && force(x), prompt: 'Play a Force unit (it gets a Shield token)' }); if (u !== null && isUnit(u)) giveShield(u); });
E('LOF_077', c => { const t = pick(c, 'Defeat a non-leader unit that costs 2 or less', all().filter(u => nonLeader(u) && costOfCard(u) <= 2), { hint: 'foe' }); if (t !== null) defeat(t); });
E('LOF_078', c => { const n = forceUnit(c.p) ? 3 : 2; const t = pick(c, `Give a unit -${n}/-${n} for this phase`, all(), { hint: 'foe' }); if (t !== null) stFx(t, -n, -n); });
E('LOF_079', c => {
  const v = choose(c.p, 'Shatterpoint: choose one', [['hp', 'Defeat a non-leader unit with 3 or less remaining HP'], ['force', 'Use the Force: defeat a non-leader unit']]);
  if (v === 'shp') { const t = pick(c, 'Defeat a non-leader unit with 3 or less remaining HP', all().filter(u => nonLeader(u) && remaining(u) <= 3), { hint: 'foe' }); if (t !== null) defeat(t); } else if (useForce(c.p)) { const t = pick(c, 'Defeat a non-leader unit', all().filter(nonLeader), { hint: 'foe' }); if (t !== null) defeat(t); }
});
E('LOF_103', c => {
  const top = topCards(c.p, 8); peek(c.p, top);
  const got = pickMany(c.p, 'Choose a Force unit to put on top of your deck', top.filter(u => unitCard(u) && force(u)), 2, { hint: 'best' });
  if (got.length) say(`${seatName(c.p)} reveals ${got.map(nameOf).join(', ')}`);
  bottomRandom(top.filter(u => !got.includes(u)));
  const first = got.length === 2 ? pickUnit(c.p, 'Which goes on top?', got) : got[0];
  for (const u of [...got.filter(x => x !== first), ...(first === undefined ? [] : [first])]) moveTo(u, 'deck');
});
E('LOF_104', c => {
  const back = pickMany(c.p, 'Put a Force unit from your discard pile on the bottom of your deck', P(c.p).disc.filter(u => unitCard(u) && force(u)), 3, { hint: 'best' });
  bottomRandom(back.map(u => { moveTo(u, 'deck'); return u; }));
  if (!back.length) return;
  say(`${seatName(c.p)} puts ${back.length === 1 ? 'a Force unit' : `${back.length} Force units`} on the bottom of their deck`);
  for (const u of pickMany(c.p, 'Give a unit +4/+4 for this phase', all(), back.length, { hint: 'ally' })) stFx(u, 4, 4);
});
E('LOF_123', c => { createForce(c.p); playFromHand(c.p, { filter: unitCard, may: true, prompt: 'You may play a unit from your hand' }); });
E('LOF_124', c => { attackWith(c.p, { filter: force, any: true, p: 1, noBase: true, prompt: 'Attack with a Force unit, even if exhausted (+1/+0, not a base)' }); });
E('LOF_125', c => {
  const t = pick(c, 'Put a Force unit from your discard pile on the bottom of your deck', P(c.p).disc.filter(u => unitCard(u) && force(u)), { hint: 'worst' });
  if (t === null) return;
  putOnBottom(t);
  const u = playFromHand(c.p, { filter: unitCard, prompt: 'Play a unit from your hand (it gets 2 Experience tokens)' });
  if (u !== null && isUnit(u)) giveExp(u, 2);
});
E('LOF_126', c => { const t = pick(c, 'Give a unit +3/+3 and Overwhelm for this phase', all(), { hint: 'ally' }); if (t === null) return; kwFx(t, { overwhelm: true }); stFx(t, 3, 3); });
E('LOF_127', c => { for (const u of mine(c).filter(x => hasTrait(x, 'Creature'))) addFx({ k: 'st', u, p: 2, h: 2, until: 'phase' }); say('Each friendly Creature unit gets +2/+2 for this phase'); });
E('LOF_128', c => {
  const f = pick(c, 'Choose a friendly non-Vehicle unit', mine(c).filter(u => !hasTrait(u, 'Vehicle')), { hint: 'ally' }); if (f === null) return;
  const n = remaining(f);
  const t = pick(c, `${nameOf(f)} deals ${n} damage to an enemy unit`, foes(c), { hint: 'foe' }); if (t !== null) damage(t, n, { src: f });
});
E('LOF_141', c => { for (const u of foes(c).filter(x => !hasTrait(x, 'Vehicle'))) damage(u, 2, { defer: true }); sweep(); if (forceUnit(c.p)) draw(c.p, 1); });
E('LOF_152', c => { for (const u of mine(c).filter(force)) kwFx(u, { raid: 1, saboteur: true }); say('Each friendly Force unit gains Raid 1 and Saboteur for this phase'); });
E('LOF_172', c => { if (useForce(c.p)) { const t = pick(c, 'Deal 3 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 3); } });
E('LOF_173', c => { if (useForce(c.p)) { const t = pick(c, 'Give a friendly unit +3/+0 for this phase', mine(c), { hint: 'ally' }); if (t !== null) stFx(t, 3, 0); } });
E('LOF_174', c => { const t = pick(c, 'Ready a Force unit with 4 or less power', all().filter(u => force(u) && power(u) <= 4), { hint: 'ally' }); if (t !== null) ready(t); });
E('LOF_175', c => { if (mayUseForce(c.p, 'Use the Force to draw 2 cards (otherwise draw 1)?')) draw(c.p, 2); else draw(c.p, 1); });
E('LOF_176', c => {
  const d = pick(c, 'Discard a Lightsaber card from your hand', P(c.p).hand.filter(u => hasTrait(u, 'Lightsaber')), { hint: 'worst' });
  if (d === null) return;
  discardFromHand(c.p, d);
  const t = pick(c, 'Deal 4 damage to a ground unit', all().filter(ground), { hint: 'foe' }); if (t !== null) damage(t, 4);
  draw(c.p, 1);
});
E('LOF_177', c => {
  const keep = (G().p.length === 2 ? [G().act, other(G().act)] : [G().act, ...opponents(G().act)]).map(q => pickUnit(q, 'Time of Crisis: choose a unit you control (the others take 3 damage)', units(q), { hint: 'own' }));
  for (const u of all().filter(x => !keep.includes(x))) damage(u, 3, { defer: true });
  sweep();
});
E('LOF_188', c => {
  const top = topCards(c.p, 1)[0]; if (top === undefined) return;
  peek(c.p, [top]);
  if (!forceWith(c.p) || data(top).t === 'leader' || data(top).t === 'base' || !canPlay(c.p, top, { reduce: 4 })) { say(`${seatName(c.p)} looks at the top card of their deck`); return; }
  if (yn(c.p, `Top of your deck: ${nameOf(top)}. Use the Force to play it (it costs 4 less)?`) && useForce(c.p)) playCard(c.p, top, { reduce: 4 });
});
E('LOF_189', c => {
  if (!useForce(c.p)) return;
  const t = pick(c, 'Take control of a non-leader unit (until the regroup phase)', all().filter(nonLeader), { hint: 'foe' });
  if (t === null) return;
  const owner = ownerOf(t);
  takeControl(t, c.p);
  addFx({ k: 'controlBack', u: t, p: owner });
});
E('LOF_202', c => {
  let left = 4; const got = [];
  for (;;) {
    const u = pick(c, `Exhaust a unit (combined power ${4 - left} of 4)`, all().filter(x => !got.includes(x) && power(x) <= left), { may: true, hint: 'foe' });
    if (u === null) break;
    got.push(u); left -= power(u);
  }
  const lose = forceUnit(c.p);
  for (const u of got) { exhaust(u); if (lose) addFx({ k: 'noAbil', u, until: 'phase' }); }
  if (got.length) say(`${got.map(nameOf).join(', ')} ${got.length === 1 ? 'is' : 'are'} exhausted${lose ? ' and lose all abilities for this phase' : ''}`);
});
E('LOF_203', c => { addFx({ k: 'delayed', ev: 'takeInit', p: c.p, name: 'premonition', until: 'phase' }); say(`The next time ${seatName(c.p)} takes the initiative this phase, all units are exhausted`); });
DELAYED.premonition = { label: 'Premonition of Doom: exhaust all units', if: (f, d) => d.p === f.p, run: () => { for (const u of all()) exhaust(u); say('All units are exhausted'); } };
GRANTS.forceSpeed = c => {
  const t = c.ev.t;
  if (t === 'base' || !isUnit(t)) return;
  for (;;) { const it = pickUpgrade(c.p, 'Return a non-unique upgrade on the defender to its owner\'s hand', [t], { may: true, hint: 'foe', filter: nonUniqueUp }); if (!it) break; stripUpgrade(it); sweep(); if (!isUnit(t)) break; }
};
E('LOF_205', c => { attackWith(c.p, { grant: 'forceSpeed', prompt: 'Attack with a unit (On Attack: return non-unique upgrades on the defender)' }); });
E('LOF_216', c => { if (!ph().left.some(x => x.ctrl === c.p)) return; createForce(c.p); const t = pick(c, 'You may give a Shield token to a unit', all(), { may: true, hint: 'ally' }); if (t !== null) giveShield(t); });
E('LOF_217', c => { const t = pick(c, 'Give an exhausted unit -8/-0 for this phase', all().filter(u => card(u).x), { hint: 'foe' }); if (t !== null) stFx(t, -8, 0); });
E('LOF_218', c => {
  const opts = [];
  if (mine(c).some(u => !card(u).x)) opts.push(['exh', 'Exhaust a friendly unit']);
  if (forceWith(c.p)) opts.push(['force', 'Use the Force']);
  if (!opts.length) return;
  const v = choose(c.p, 'Impossible Escape: exhaust a friendly unit or use the Force (then exhaust an enemy unit and draw a card)', opts, { may: true });
  if (v === null) return;
  if (v === 'sexh') { const f = pick(c, 'Exhaust a friendly unit', mine(c).filter(u => !card(u).x), { hint: 'sac' }); if (f === null) return; exhaust(f); } else if (!useForce(c.p)) return;
  const t = pick(c, 'Exhaust an enemy unit', foes(c), { hint: 'foe' }); if (t !== null) exhaust(t);
  draw(c.p, 1);
});
E('LOF_219', c => {
  const ch = pick(c, 'Choose another card in your discard pile', P(c.p).disc.filter(u => u !== c.me), { hint: 'best' });
  if (ch === null) return;
  const trs = (data(ch).tr || []).filter(Boolean);
  searchTop(c.p, 5, u => trs.some(t => hasTrait(u, t)), 1);
});
E('LOF_220', c => playFromHand(c.p, { filter: x => unitCard(x) && force(x), fx: [{ k: 'kw', kw: { ambush: true }, until: 'phase' }, { k: 'prevent', n: 2, until: 'phase' }], prompt: 'Play a Force unit (Ambush; the next damage to it this phase is 2 less)' }));
E('LOF_221', c => { if (useForce(c.p)) attackWith(c.p, { p: 2, first: true, prompt: 'Attack with a unit (+2/+0; it deals its combat damage first)' }); });
E('LOF_222', c => {
  const t = pick(c, 'Return an enemy non-leader unit to its owner\'s hand (unless its controller says "It could be worse")', foes(c).filter(nonLeader), { hint: 'foe' });
  if (t === null) return;
  const q = ctrlOf(t);
  if (!yn(q, `A Precarious Predicament: say "It could be worse" (${seatName(c.p)} may play It's Worse for free) or return ${nameOf(t)} to its owner's hand?`, { yes: '"It could be worse"', no: 'Return it' })) { bounce(t); return; }
  say(`${seatName(q)} says "It could be worse"`);
  const worse = [...P(c.p).hand, ...P(c.p).res].filter(u => nameOf(u) === 'It\'s Worse');
  const w = pick(c, 'You may play It\'s Worse from your hand or resources for free', worse, { may: true, hint: 'best' });
  if (w !== null) playCard(c.p, w, { free: true });
});
E('LOF_223', c => { const t = pick(c, 'Exhaust an enemy unit', foes(c), { hint: 'foe' }); if (t !== null) exhaust(t); const f = pick(c, 'A friendly unit gains Sentinel for this phase', mine(c), { hint: 'ally' }); if (f !== null) kwFx(f, { sentinel: true }); });
E('LOF_224', c => { attackWith(c.p, { filter: u => hasTrait(u, 'Creature'), p: 4, prompt: 'Attack with a Creature unit (+4/+0)' }); });
// Three Lessons: the tokens come as the unit enters play (Forceteki enterPlayEffect)
E('LOF_225', c => { playFromHand(c.p, { filter: unitCard, fx: [{ k: 'kw', kw: { hidden: true }, until: 'phase' }], ex: 1, sh: 1, prompt: 'Play a unit (Hidden for this phase, an Experience token and a Shield token)' }); });
E('LOF_226', c => { const q = pickOpp(c, 'Tip the Scale: look at which opponent\'s hand?'); peek(c.p, P(q).hand); const t = pickUnit(c.p, `${seatName(q)}'s hand: discard a non-unit card`, P(q).hand.filter(u => !unitCard(u)), { hint: 'foe' }); if (t !== null) discardFromHand(q, t); });
E('LOF_227', c => {
  const t = pick(c, 'Return a non-leader unit to its owner\'s hand', all().filter(nonLeader), { hint: 'foe' });
  if (t === null) return;
  bounce(t);
  if (mayUseForce(c.p, 'Use the Force: that player discards a random card?')) { const q = ownerOf(t); const h = P(q).hand; if (h.length) discardFromHand(q, h[Math.floor(rnd() * h.length)]); }
});
E('LOF_239', c => { const t = pick(c, 'Give 2 Experience tokens to a unit, then deal 2 damage to it', all(), { hint: 'ally' }); if (t === null) return; giveExp(t, 2); damage(t, 2); });
E('LOF_240', c => {
  const u = pick(c, 'You may return a Force unit from your discard pile to your hand', P(c.p).disc.filter(x => unitCard(x) && force(x)), { may: true, hint: 'best' });
  const s = pick(c, 'You may return a Lightsaber upgrade from your discard pile to your hand', P(c.p).disc.filter(x => data(x).t === 'upgrade' && hasTrait(x, 'Lightsaber')), { may: true, hint: 'best' });
  for (const x of [u, s]) if (x !== null) { moveTo(x, 'hand'); say(`${nameOf(x)} returns to ${seatName(c.p)}'s hand`); }
});
E('LOF_241', c => { for (const u of pickMany(c.p, 'Give an Experience token to a friendly unit with Hidden', mine(c).filter(x => hasKw(x, 'hidden')), 3, { hint: 'ally' })) giveExp(u); });
E('LOF_262', c => { const t = pick(c, 'Choose a unit: it can\'t be attacked this phase (unless it has Sentinel)', all(), { hint: 'ally' }); if (t !== null) { kwFx(t, { untargetable: true }); say(`${nameOf(t)} can't be attacked this phase`); } });
E('LOF_263', c => { const t = pick(c, 'Give 2 Experience tokens to a unit (if a friendly unit was defeated this phase)', all(), { hint: 'ally' }); if (t !== null && ph().defeated.some(x => x.ctrl === c.p)) giveExp(t, 2); });
E('LOF_264', c => { const t = pick(c, 'Defeat a non-leader unit', all().filter(nonLeader), { hint: 'foe' }); if (t !== null) defeat(t); });

// ---------------------------------------------------------------------------------------------
// Upgrades (power and HP bonuses come from the card data; hosts from "Attach to a …" in rules.js upgradeHosts)
// ---------------------------------------------------------------------------------------------
A.LOF_040 = { stat: (s, u) => (host(s) === u && force(u) ? { kw: { noEnemyExhaust: true } } : null) };
A.LOF_051 = { grant: { attack: c => { const t = pick(c, 'You may heal 3 damage from another unit', all().filter(u => u !== c.me && isDamaged(u)), { may: true, hint: 'heal' }); if (t !== null) heal(t, 3); } } };
A.LOF_052 = { grant: { attack: c => giveExp(c.me) }, traits: (s, u) => (host(s) === u && upgradesOn(u).length >= 4 ? { add: ['Jedi'] } : null) };
A.LOF_053 = { stat: (s, u) => (host(s) === u && force(u) ? { kw: { restore: 1 } } : null) };
A.LOF_056 = { costSelf: (u, p) => (forceUnit(p) ? -1 : 0), printed: { p: 5, h: 5 } };
A.LOF_074 = {};   // Bolstered Endurance: "Attach to a Force unit." and +1/+3
A.LOF_090 = { stat: (s, u) => { const a = atkNow(); return host(s) === u && a && a.u === u && a.t !== 'base' && isUnit(a.t) && force(a.t) ? { p: 2 } : null; } };
A.LOF_091 = { played: c => { const n = power(c.ev.host); const t = pick(c, `Deal ${n} damage to an enemy unit`, all().filter(u => ctrlOf(u) !== c.p), { hint: 'foe' }); if (t !== null) damage(t, n); } };
A.LOF_102 = { played: c => { if (mayUseForce(c.p, 'Use the Force to heal 3 damage from a base?')) healABase(c, 3); } };
A.LOF_122 = { played: c => searchTop(c.p, 3, unitCard, 1) };
A.LOF_138 = { grant: { attack: c => { const t = pick(c, 'You may deal 2 damage to a friendly unit (this unit gets +2/+0 for this attack)', mine(c), { may: true, hint: 'sac' }); if (t === null) return; damage(t, 2); if (isUnit(c.me)) stFx(c.me, 2, 0, 'attack'); } } };
A.LOF_139 = { grant: { attack: c => { const t = pickUnit(c.p, 'Battle Fury: discard a card from your hand', P(c.p).hand, { hint: 'worst' }); if (t !== null) discardFromHand(c.p, t); } } };
A.LOF_140 = { played: c => { const h = c.ev.host; if (nameOf(h) === 'Darth Maul' && ctrlOf(h) === c.p && canAttackU(h) && yn(c.p, 'Attack with Darth Maul (Overwhelm, not a base)?')) attackWith(c.p, { filter: u => u === h, kw: { overwhelm: true }, noBase: true }); } };
A.LOF_151 = {};   // Knight's Saber: "Attach to a Jedi non-Vehicle unit." and +3/+2
A.LOF_171 = { played: c => { const t = pick(c, 'You may deal 1 damage to a ground unit, three times', all().filter(ground), { may: true, hint: 'foe' }); if (t === null) return; for (let k = 0; k < 3 && isUnit(t); k++) damage(t, 1); } };
A.LOF_187 = { grant: { attack: c => { const t = c.ev.t; if (force(c.me) && t !== 'base' && isUnit(t)) stFx(t, -2, 0, 'attack'); } } };
A.LOF_201 = { played: c => {
  if (nameOf(c.ev.host) !== 'Qui-Gon Jinn') return;
  let left = 6; const got = [];
  for (;;) {
    const u = pick(c, `You may exhaust a unit (combined cost ${6 - left} of 6)`, all().filter(x => !got.includes(x) && costOfCard(x) <= left), { may: true, hint: 'foe' });
    if (u === null) break;
    got.push(u); left -= costOfCard(u); exhaust(u);
  }
} };
A.LOF_215 = { stat: (s, u) => (host(s) === u ? { kw: { saboteur: true } } : null) };
A.LOF_238 = { stat: (s, u) => (host(s) === u && hasTrait(u, 'Sith') ? { kw: { grit: true } } : null) };
A.LOF_261 = { stat: (s, u) => {
  if (host(s) !== u) return null;
  const h = hasAspect(u, 'Heroism'), v = hasAspect(u, 'Villainy');
  const kw = {};
  if (h) kw.restore = 2;
  if (v) kw.raid = 2;
  if (!h && !v) kw.sentinel = true;
  return { kw };
} };
