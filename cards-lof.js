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

const space = (st, u) => arenaOf(st, u) === 'space';
const force = (st, u) => hasTrait(st, u, 'Force');
const forceUnit = (st, p) => units(st, p).some(x => force(st, x));
const other1 = (c, list) => list.filter(u => u !== c.me);
const unitCard = (st, u) => data(st, u).t === 'unit';
/** Heal n from a base the player chooses. */
const healABase = (st, c, n) => { const t = pickUnitOrBase(st, c.p, `Heal ${n} damage from a base`, [], { hint: 'heal' }); if (t !== null) healBase(st, Number(t.slice(1)), n); };
/** "Search the top n of your deck for a Force unit, reveal it, and draw it." */
const forceSearch = (st, c, n) => searchTop(st, c.p, n, u => unitCard(st, u) && force(st, u), 1);
/** Return each upgrade (and token) on a unit that passes the filter: cards to their owner's hand, tokens are removed. */
const stripUpgrade = (st, it) => { if (it.k === 'up') { detach(st, it.up, 'hand'); say(st, `${nameOf(st, it.up)} returns to its owner's hand`); } else { const h = card(st, it.u); if (it.k === 'ex') h.ex--; else h.sh--; } };
const nonUniqueUp = (st, it) => it.k !== 'up' || !isUnique(st, it.up);

// ---------------------------------------------------------------------------------------------
// Bases
// ---------------------------------------------------------------------------------------------
/** "When a friendly Force unit attacks: The Force is with you." (Forceteki LofCommonForceBase) */
const forceBase = { when: [{ ev: 'attackBegins', if: (st, c) => ctrlOf(st, c.ev.u) === c.p && force(st, c.ev.u), run: (st, c) => createForce(st, c.p) }] };
for (const id of ['LOF_020', 'LOF_021', 'LOF_023', 'LOF_024', 'LOF_026', 'LOF_027', 'LOF_029', 'LOF_030']) A[id] = forceBase;
A.LOF_019 = { when: [{ ev: 'regroupStart', if: (st, c) => units(st, c.p).some(u => remaining(st, u) >= 4), run: (st, c) => createForce(st, c.p) }] };
A.LOF_022 = { action: [{ label: 'The Force is with you (no more than 3 times each game)', cost: {}, can: (st, c) => (card(st, c.me).uses || 0) < 3 && !forceWith(st, c.p), run: (st, c) => { card(st, c.me).uses = (card(st, c.me).uses || 0) + 1; createForce(st, c.p); } }] };
A.LOF_025 = { when: [{ ev: 'baseDamage', if: (st, c) => c.ev.combat && c.ev.by === c.p && c.ev.p !== c.p && c.ev.n >= 3, run: (st, c) => createForce(st, c.p) }] };
A.LOF_028 = { action: [{ label: 'Exhaust a friendly unit: the Force is with you', cost: { exhFriendly: 1 }, can: (st, c) => !forceWith(st, c.p), run: (st, c) => createForce(st, c.p) }] };

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
const exhForce = { exh: 1, force: 1 };
const sentinelFriendly = (st, c, may) => { const t = pick(st, c, 'Give a friendly unit Sentinel for this phase', mine(st, c), { may, hint: 'ally' }); if (t !== null) kwFx(st, t, { sentinel: true }); };
const talzin = (st, c, may) => { const t = pick(st, c, 'Give a unit -1/-1 for this phase', all(st), { may, hint: 'foe' }); if (t !== null) stFx(st, t, -1, -1); };
const snoke = (st, c) => {
  const vil = mine(st, c).filter(u => hasAspect(st, u, 'Villainy'));
  if (!vil.length) return;
  const top = Math.max(...vil.map(x => power(st, x)));
  const t = pick(st, c, 'Give an Experience token to the most powerful friendly Villainy unit', vil.filter(u => power(st, u) === top), { hint: 'ally' });
  if (t !== null) giveExp(st, t);
};
const maul = (st, c) => {
  const a = pick(st, c, 'Deal 1 damage to a unit', all(st), { hint: 'foe' }); if (a === null) return;
  const b = pick(st, c, 'Deal 1 damage to a different unit', all(st).filter(u => u !== a), { hint: 'foe' });
  damage(st, a, 1, { defer: true }); if (b !== null) damage(st, b, 1, { defer: true }); sweep(st);
};
const calKestis = (st, c) => { const q = pickOpp(st, c, 'Cal Kestis: which opponent chooses a ready unit to exhaust?'); const t = pickUnit(st, q, 'Choose a ready unit you control: it is exhausted', units(st, q).filter(u => !card(st, u).x), { hint: 'sac' }); if (t !== null) exhaust(st, t); };
const quiGon = (st, c, may) => {
  const back = pick(st, c, 'Return a friendly non-leader unit to its owner\'s hand', mine(st, c).filter(x => nonLeader(st, x)), { may, hint: 'sac' });
  if (back === null) return;
  const cost = costOfCard(st, back);
  bounce(st, back);
  playFromHand(st, c.p, { filter: u => unitCard(st, u) && !hasAspect(st, u, 'Villainy') && costOfCard(st, u) < cost, free: true, may: true, prompt: `Play a non-Villainy unit that costs less than ${cost} for free` });
};
const playVillainyNonUnit = (st, c) => playFromHand(st, c.p, { upgrades: true, noPenalty: true, filter: u => !unitCard(st, u) && hasAspect(st, u, 'Villainy'), prompt: 'Play a Villainy non-unit card (no aspect penalty)' });
const playEvent1 = (st, c) => playFromHand(st, c.p, { reduce: 1, filter: u => data(st, u).t === 'event', prompt: 'Play an event (it costs 1 less)' });
/** Darth Revan: "When a friendly unit attacks and defeats a unit". */
const revanIf = (st, c) => ctrlOf(st, c.ev.u) === c.p && isUnit(st, c.ev.u);

A.LOF_001 = {
  lead: { action: [{ label: 'Discard a card from your hand; if it is an upgrade, draw a card', cost: { exh: 1 }, can: (st, c) => P(st, c.p).hand.length > 0, run: (st, c) => { const t = pick(st, c, 'Discard a card from your hand', P(st, c.p).hand, { hint: 'worst' }); if (t === null) return; discardFromHand(st, c.p, t); if (data(st, t).t === 'upgrade') draw(st, c.p, 1); } }] },
  unit: { deployed: (st, c) => {
    for (;;) {
      const cands = P(st, c.p).disc.filter(u => data(st, u).t === 'upgrade' && upgradeHosts(st, c.p, u).includes(c.me) && canPay(st, c.p, playCost(st, c.p, u, { to: c.me })));
      const u = pick(st, c, 'Play an upgrade from your discard pile on Kylo Ren (paying its cost)', cands, { may: true, hint: 'best' });
      if (u === null || !isUnit(st, c.me)) break;
      playCard(st, c.p, u, { to: c.me });
    }
  } },
};
A.LOF_002 = { lead: { action: [{ label: 'Give a unit -1/-1 for this phase', cost: exhForce, run: (st, c) => talzin(st, c, false) }] }, unit: { attack: (st, c) => talzin(st, c, true) } };
A.LOF_003 = { lead: { action: [{ label: 'Give a friendly unit Sentinel for this phase', cost: exhForce, run: (st, c) => sentinelFriendly(st, c, false) }] }, unit: { attack: (st, c) => sentinelFriendly(st, c, true) } };
A.LOF_004 = {
  lead: { action: [{ label: 'Give a Shield token to a Creature or Spectre unit', cost: { res: 1, exh: 1 }, run: (st, c) => { const t = pick(st, c, 'Give a Shield token to a Creature or Spectre unit', all(st).filter(u => hasTrait(st, u, 'Creature') || hasTrait(st, u, 'Spectre')), { hint: 'ally' }); if (t !== null) giveShield(st, t); } }] },
  unit: { stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).some(x => x !== s && (hasTrait(st, x, 'Creature') || hasTrait(st, x, 'Spectre'))) ? { p: 2, h: 2 } : null) },
};
A.LOF_005 = {
  lead: { action: [{ label: 'Play a unit sharing a keyword with a friendly unit that attacked this phase (1 less)', cost: { exh: 1 }, can: (st, c) => ph(st).attacked.some(u => isUnit(st, u) && ctrlOf(st, u) === c.p), run: (st, c) => {
    const f = pick(st, c, 'Choose a friendly unit that attacked this phase', [...new Set(ph(st).attacked)].filter(u => isUnit(st, u) && ctrlOf(st, u) === c.p), { hint: 'ally' });
    if (f === null) return;
    const ks = keywordsOf(st, f);
    playFromHand(st, c.p, { reduce: 1, filter: u => unitCard(st, u) && keywordsOf(st, u).some(k => ks.includes(k)), prompt: `Play a unit that shares a keyword with ${nameOf(st, f)} (it costs 1 less)` });
  } }] },
  unit: { attack: (st, c) => addFx(st, { k: 'cost', p: c.p, n: -1, req: { unit: true, sharesKw: true }, once: 1, until: 'phase' }) },
};
A.LOF_006 = { lead: { action: [{ label: 'Give an Experience token to your most powerful Villainy unit', cost: { res: 1, exh: 1 }, run: snoke }] }, unit: { attack: snoke } };
A.LOF_007 = {
  lead: { deployIf: (st, p) => resources(st, p) + forceUsedThisPhase(st, p) >= 9, action: [{ label: 'The Force is with you', cost: { exh: 1 }, run: (st, c) => createForce(st, c.p) }] },
  unit: { stat: (st, s, u) => (u === s && forceWith(st, ctrlOf(st, s)) ? { p: 4, kw: { overwhelm: true } } : null) },
};
A.LOF_008 = {
  lead: { action: [{ label: 'Give an Experience token to a unit without one', cost: exhForce, run: (st, c) => { const t = pick(st, c, 'Give an Experience token to a unit without an Experience token', all(st).filter(u => !card(st, u).ex), { hint: 'ally' }); if (t !== null) giveExp(st, t); } }] },
  unit: { attack: (st, c) => { const t = pick(st, c, 'You may give an Experience token to another unit without one', all(st).filter(u => u !== c.me && !card(st, u).ex), { may: true, hint: 'ally' }); if (t !== null) giveExp(st, t); } },
};
A.LOF_009 = { lead: { action: [{ label: 'Deal 1 damage to a unit and 1 damage to a different unit', cost: exhForce, run: maul }] }, unit: { attack: maul } };
A.LOF_010 = {
  lead: { action: [{ label: 'Play a unit from your hand; it gains Hidden for this phase', cost: { exh: 1 }, run: (st, c) => playFromHand(st, c.p, { filter: x => unitCard(st, x), fx: [{ k: 'kw', kw: { hidden: true }, until: 'phase' }], prompt: 'Play a unit (it gains Hidden for this phase)' }) }] },
  unit: { attack: (st, c) => addFx(st, { k: 'nextUnit', p: c.p, kw: { hidden: true }, until: 'phase' }) },
};
A.LOF_011 = {
  lead: { action: [{ label: 'If you attacked with a Jedi unit this phase, deal 2 damage to a unit', cost: { res: 1, exh: 1 }, run: (st, c) => { const t = pick(st, c, 'Deal 2 damage to a unit (if you attacked with a Jedi unit this phase)', all(st), { hint: 'foe' }); if (t !== null && ph(st).attacked.some(u => ctrlOf(st, u) === c.p && hasTrait(st, u, 'Jedi'))) damage(st, t, 2); } }] },
  unit: { stat: (st, s, u) => (u === s ? { p: units(st, ctrlOf(st, s)).filter(x => x !== s && hasTrait(st, x, 'Jedi')).length } : null) },
};
A.LOF_012 = {
  lead: { action: [{ label: 'If you played a non-unit Force card this phase, deal 1 damage to a unit', cost: { exh: 1 }, run: (st, c) => { const t = pick(st, c, 'Deal 1 damage to a unit (if you played a non-unit Force card this phase)', all(st), { hint: 'foe' }); if (t !== null && ph(st).played[c.p].some(u => !unitCard(st, u) && force(st, u))) damage(st, t, 1); } }] },
  unit: { deployed: (st, c) => { if (P(st, c.p).hand.length && yn(st, c.p, 'Discard your hand to draw 2 cards?')) { for (const u of P(st, c.p).hand.slice()) discardFromHand(st, c.p, u); draw(st, c.p, 2); } } },
};
A.LOF_013 = { lead: { action: [{ label: 'Play an event from your hand (1 less)', cost: exhForce, run: playEvent1 }] }, unit: { action: [{ label: 'Play an event from your hand (1 less)', cost: { force: 1 }, run: playEvent1 }] } };
A.LOF_014 = {
  lead: { action: [{ label: 'Attack with a friendly unit; the defender gets -2/-0', cost: exhForce, run: (st, c) => attackWith(st, c.p, { dp: -2 }) }] },
  unit: { attack: (st, c) => { const t = c.ev.t; if (t !== 'base' && isUnit(st, t)) stFx(st, t, -2, 0, 'attack'); } },
};
A.LOF_015 = { lead: { action: [{ label: 'An opponent exhausts a ready unit they control', cost: exhForce, run: calKestis }] }, unit: { attack: calKestis } };
A.LOF_016 = {
  lead: { action: [{ label: 'Return a friendly unit to hand and play a cheaper non-Villainy unit for free', cost: exhForce, run: (st, c) => quiGon(st, c, false) }] },
  unit: { completes: (st, c) => quiGon(st, c, true) },
};
A.LOF_017 = {
  lead: { when: [{ ev: 'attackDefeats', if: (st, c) => revanIf(st, c) && !card(st, c.me).x && atHome(st, c.me), may: 'exhaust Darth Revan to give an Experience token to the attacker', run: (st, c) => { exhaust(st, c.me); giveExp(st, c.ev.u); } }] },
  unit: { when: [{ ev: 'attackDefeats', if: revanIf, may: 'give an Experience token to the attacker', run: (st, c) => giveExp(st, c.ev.u) }] },
};
A.LOF_018 = { lead: { action: [{ label: 'Play a Villainy non-unit card (no aspect penalty)', cost: exhForce, run: playVillainyNonUnit }] }, unit: { action: [{ label: 'Play a Villainy non-unit card (no aspect penalty)', cost: { force: 1 }, run: playVillainyNonUnit }] } };

// ---------------------------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------------------------
// Vigilance
A.LOF_031 = { defeated: (st, c) => { if (mayUseForce(st, c.p, 'Karis: use the Force to give a unit -2/-2?')) { const t = pick(st, c, 'Give a unit -2/-2 for this phase', all(st), { hint: 'foe' }); if (t !== null) stFx(st, t, -2, -2); } } };
A.LOF_033 = {
  played: (st, c) => { const t = pick(st, c, 'You may exhaust a Force unit', all(st).filter(x => force(st, x)), { may: true, hint: 'foe' }); if (t !== null) exhaust(st, t); },
  attack: (st, c) => { for (const u of foes(st, c)) addFx(st, { k: 'trait', u, del: ['Force'], until: 'phase' }); say(st, 'Each enemy unit loses the Force trait for this phase'); },
};
A.LOF_035 = { played: (st, c) => { if (mayUseForce(st, c.p, 'Use the Force to give a unit -3/-3?')) { const t = pick(st, c, 'Give a unit -3/-3 for this phase', all(st), { hint: 'foe' }); if (t !== null) stFx(st, t, -3, -3); } } };
A.LOF_036 = { played: (st, c) => {
  const t = pick(st, c, 'You may defeat a friendly Night unit not named Old Daka', mine(st, c).filter(u => hasTrait(st, u, 'Night') && nameOf(st, u) !== 'Old Daka'), { may: true, hint: 'sac' });
  if (t === null) return;
  defeat(st, t);
  if (card(st, t).z === 'disc' && unitCard(st, t) && canPlay(st, c.p, t, { free: true }) && yn(st, c.p, `Play ${nameOf(st, t)} from your discard pile for free?`)) playCard(st, c.p, t, { free: true });
} };
A.LOF_037 = {
  played: (st, c) => {
    const f = pick(st, c, 'Give a Shield token to a friendly unit', mine(st, c), { hint: 'ally' }); if (f !== null) giveShield(st, f);
    const e = pick(st, c, 'Give a Shield token to an enemy unit', foes(st, c), { hint: 'foe' }); if (e !== null) giveShield(st, e);
  },
  attack: (st, c) => { const t = pick(st, c, 'Defeat an enemy unit with a Shield token on it', foes(st, c).filter(u => card(st, u).sh > 0), { hint: 'foe' }); if (t !== null) defeat(st, t); },
};
A.LOF_038 = { completes: (st, c) => { const t = pick(st, c, 'You may defeat a unit with less remaining HP than Pong Krell\'s power', all(st).filter(u => remaining(st, u) < power(st, c.me)), { may: true, hint: 'foe' }); if (t !== null) defeat(st, t); } };
A.LOF_039 = { played: (st, c) => { if (mayUseForce(st, c.p, 'Use the Force to defeat each non-Sith unit with 3 or less remaining HP?')) defeatAll(st, all(st).filter(u => !hasTrait(st, u, 'Sith') && remaining(st, u) <= 3)); } };
A.LOF_044 = { cantAttack: (st, s, u) => u === s };
A.LOF_045 = { attack: (st, c) => { for (const u of other1(c, mine(st, c)).filter(x => hasTrait(st, x, 'Jedi'))) kwFx(st, u, { restore: 1 }); } };
A.LOF_046 = { attack: (st, c) => { const t = pick(st, c, 'You may give an Experience token to another Creature or Spectre unit', all(st).filter(u => u !== c.me && (hasTrait(st, u, 'Creature') || hasTrait(st, u, 'Spectre'))), { may: true, hint: 'ally' }); if (t !== null) giveExp(st, t); } };
A.LOF_047 = { defend: (st, c) => { if (yn(st, c.p, 'T-6 Shuttle 1974: give it an Experience token?')) giveExp(st, c.me); } };
A.LOF_048 = { played: (st, c) => { if (mayUseForce(st, c.p, 'Use the Force to heal 3 damage from a base?')) healABase(st, c, 3); } };
A.LOF_049 = { stat: (st, s, u) => { const a = atkNow(st); return u === s && a && a.t === s ? { p: 2 } : null; } };
A.LOF_050 = { stat: (st, s, u) => (u === s && forceWith(st, ctrlOf(st, s)) ? { kw: { grit: true } } : null) };
A.LOF_055 = { when: [{ ev: 'regroupStart', run: (st, c) => { for (const u of other1(c, mine(st, c)).filter(x => !hasTrait(st, x, 'Vehicle'))) giveExp(st, u); } }] };
A.LOF_057 = { defeated: (st, c) => forceSearch(st, c, 5) };
A.LOF_058 = A.SOR_061;   // Guardian of the Whills (a Spark of Rebellion reprint)
A.LOF_059 = { defeated: (st, c) => draw(st, c.p, 1) };
A.LOF_060 = { stat: (st, s, u) => { if (u !== s) return null; const p = ctrlOf(st, s); return forceUnit(st, p) || all(st).some(h => card(st, h).ups.some(up => ctrlOf(st, up) === p && hasTrait(st, up, 'Force'))) ? { p: 1, h: 1 } : null; } };
A.LOF_062 = { stat: (st, s, u) => { if (u !== s) return null; const n = upgradesOn(st, s).length; return { p: n, h: n }; } };
A.LOF_063 = {
  cantAttack: (st, s, u) => u === s && card(st, s).d === 0,
  when: [{ ev: 'attackDefeats', if: (st, c) => c.ev.u === c.me && isUnit(st, c.me), run: (st, c) => heal(st, c.me, 2) }],
};
A.LOF_064 = { defeated: (st, c) => { const t = pick(st, c, 'You may give a Shield token to a damaged non-Vehicle unit', all(st).filter(u => isDamaged(st, u) && !hasTrait(st, u, 'Vehicle')), { may: true, hint: 'ally' }); if (t !== null) giveShield(st, t); } };
A.LOF_065 = { attack: (st, c) => {
  const v = choose(st, pickOpp(st, c, 'Watto: which opponent chooses?'), `Watto: choose what ${seatName(st, c.p)} does`, [['exp', `${seatName(st, c.p)} gives an Experience token to a friendly unit`], ['draw', `${seatName(st, c.p)} draws a card`]], { hint: 'opp' });
  if (v === 'sexp') { const t = pick(st, c, 'Give an Experience token to a friendly unit', mine(st, c), { hint: 'ally' }); if (t !== null) giveExp(st, t); } else draw(st, c.p, 1);
} };
A.LOF_067 = { defend: (st, c) => { if (mayUseForce(st, c.p, 'Chirrut Îmwe: use the Force to give the attacker -2/-0 for this attack?')) { const a = atkNow(st); if (a && isUnit(st, a.u)) stFx(st, a.u, -2, 0, 'attack'); } } };
A.LOF_068 = { attack: (st, c) => searchTop(st, c.p, 5, u => data(st, u).t === 'upgrade' && hasTrait(st, u, 'Item'), 1) };
const anakinMortis = asp => (st, c) => {
  if (!P(st, c.p).disc.some(u => hasAspect(st, u, asp))) return;
  const t = pick(st, c, `You may give a unit -3/-3 for this phase (a ${asp} card is in your discard pile)`, all(st), { may: true, hint: 'foe' });
  if (t !== null) stFx(st, t, -3, -3);
};
A.LOF_070 = { played: (st, c) => { anakinMortis('Heroism')(st, c); sweep(st); anakinMortis('Villainy')(st, c); } };
A.LOF_071 = { played: (st, c) => { const t = pick(st, c, 'You may defeat a space unit with 6 or less remaining HP', all(st).filter(u => space(st, u) && remaining(st, u) <= 6), { may: true, hint: 'foe' }); if (t !== null) defeat(st, t); } };
A.LOF_072 = { played: (st, c) => { if (mayUseForce(st, c.p, 'Use the Force to give a Shield token to each of up to 5 units?')) for (const u of pickMany(st, c.p, 'Give a Shield token to a unit', all(st), 5, { hint: 'ally' })) giveShield(st, u); } };
A.LOF_073 = {
  stat: (st, s, u) => (ctrlOf(st, u) === ctrlOf(st, s) && upgradesOn(st, u).length ? { kw: { noEnemyExhaust: true, noEnemyBounce: true } } : null),
  traits: (st, s, u) => (isLeader(st, u) && ctrlOf(st, u) === ctrlOf(st, s) ? { add: ['Mandalorian'] } : null),
};

// Command
A.LOF_081 = { stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).some(x => x !== s && hasAspect(st, x, 'Villainy')) ? { p: 2 } : null) };
const vanee = (st, c) => {
  const it = pickUpgrade(st, c.p, 'You may defeat an Experience token on a friendly unit', mine(st, c).filter(u => card(st, u).ex > 0), { may: true, hint: 'ally' });
  if (!it || it.k !== 'ex') return;
  defeatUpgrade(st, it);
  const t = pick(st, c, 'Give an Experience token to a friendly unit', mine(st, c), { hint: 'ally' }); if (t !== null) giveExp(st, t);
};
A.LOF_082 = { played: vanee, attack: vanee };
A.LOF_083 = { stat: (st, s, u) => (u === s ? { p: P(st, ctrlOf(st, s)).disc.filter(x => unitCard(st, x) && hasTrait(st, x, 'Trooper')).length } : null) };
A.LOF_085 = { stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).some(x => power(st, x) >= 4) ? { kw: { sentinel: true } } : null) };
A.LOF_086 = { when: [{ ev: 'attackDefeats', if: (st, c) => c.ev.u === c.me && isUnit(st, c.me), run: (st, c) => { if (c.ev.cost > 0) giveExp(st, c.me, c.ev.cost); } }] };
A.LOF_087 = { when: [{ ev: 'played', if: (st, c) => c.ev.t === 'unit' && c.ev.p === c.p && c.ev.u !== c.me && forceWith(st, c.p), may: 'use the Force to give a unit +2/+2', run: (st, c) => { if (!useForce(st, c.p)) return; const t = pick(st, c, 'Give a unit +2/+2 for this phase', all(st), { hint: 'ally' }); if (t !== null) stFx(st, t, 2, 2); } }] };
A.LOF_089 = { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && hasTrait(st, u, 'Vehicle') ? { p: 6, h: 6 } : null) };
A.LOF_092 = { played: (st, c) => { if (units(st, c.p).some(u => hasTrait(st, u, 'Jedi')) && yn(st, c.p, 'Give Point Rain Reclaimer an Experience token?')) giveExp(st, c.me); } };
A.LOF_094 = { action: [{ label: 'Play a unit from your hand (2 less)', cost: exhForce, run: (st, c) => playFromHand(st, c.p, { filter: x => unitCard(st, x), reduce: 2, prompt: 'Play a unit (it costs 2 less)' }) }] };
A.LOF_095 = { defeated: (st, c) => { const t = pick(st, c, 'You may give an Experience token to a unique unit', all(st).filter(x => isUnique(st, x)), { may: true, hint: 'ally' }); if (t !== null) giveExp(st, t); } };
A.LOF_096 = { when: [{ ev: 'played', if: (st, c) => c.ev.t === 'unit' && c.ev.p === c.p && force(st, c.ev.u), run: (st, c) => kwFx(st, c.me, { sentinel: true }) }] };
A.LOF_097 = { defeated: (st, c) => { if (card(st, c.me).z === 'disc' && mayUseForce(st, c.p, 'Use the Force to put Eeth Koth into play as a resource?')) { addResource(st, c.p, c.me); say(st, `${seatName(st, c.p)} puts Eeth Koth into play as a resource`); } } };
A.LOF_098 = {
  stat: (st, s, u) => (u === s && space(st, s) ? { kw: { noReady: true } } : null),
  action: [{ label: 'Move to the ground arena; each friendly Heroism unit gets +2/+2 for this phase', cost: { force: 1 }, can: (st, c) => space(st, c.me), run: (st, c) => {
    for (const u of mine(st, c).filter(x => hasAspect(st, x, 'Heroism'))) addFx(st, { k: 'st', u, p: 2, h: 2, until: 'phase' });
    moveArena(st, c.me, 'ground'); say(st, 'Each friendly Heroism unit gets +2/+2 for this phase');
  } }],
};
A.LOF_099 = { played: (st, c) => { for (const u of pickMany(st, c.p, 'Give an Experience token to a Force unit', all(st).filter(x => force(st, x)), 3, { hint: 'ally' })) giveExp(st, u); } };
A.LOF_100 = { played: (st, c) => {
  const top = topCards(st, c.p, 7); peek(st, c.p, top);
  const u = pick(st, c, 'Play a unit from the top 7 (it costs 3 less)', top.filter(x => unitCard(st, x) && canPlay(st, c.p, x, { reduce: 3 })), { may: true, hint: 'best' });
  if (u !== null) { say(st, `${seatName(st, c.p)} reveals ${nameOf(st, u)}`); playCard(st, c.p, u, { reduce: 3 }); }
  bottomRandom(st, top.filter(x => x !== u));
} };
A.LOF_101 = {
  played: (st, c) => { if (mayUseForce(st, c.p, 'Use the Force to heal 5 damage from a base?')) healABase(st, c, 5); },
  when: [{ ev: 'forceUsed', if: (st, c) => c.ev.p === c.p, may: 'deal damage to a unit equal to twice the number of units you control', run: (st, c) => { const n = 2 * units(st, c.p).length; const t = pick(st, c, `Deal ${n} damage to a unit`, all(st), { hint: 'foe' }); if (t !== null) damage(st, t, n); } }],
};
A.LOF_105 = { stat: (st, s, u) => {
  if (u !== s) return null;
  const others = units(st, ctrlOf(st, s)).filter(x => x !== s).map(x => kwOf(st, x));
  const kw = {};
  for (const k of ['ambush', 'grit', 'hidden', 'overwhelm', 'saboteur', 'sentinel', 'shielded']) if (others.some(o => o[k])) kw[k] = true;
  if (others.some(o => o.raid)) kw.raid = 2;
  if (others.some(o => o.restore)) kw.restore = 2;
  return { kw };
} };
A.LOF_106 = { attack: (st, c) => { const t = pick(st, c, 'You may give another unit +5/+5 for this phase', all(st).filter(u => u !== c.me), { may: true, hint: 'ally' }); if (t !== null) stFx(st, t, 5, 5); } };
A.LOF_108 = {
  costMod: (st, s, p, u) => (ctrlOf(st, s) === p && unitCard(st, u) && hasTrait(st, u, 'Creature') && !ph(st).played[p].some(x => x !== u && unitCard(st, x) && hasTrait(st, x, 'Creature')) ? -1 : 0),
  lessDamage: (st, s, u, n, o) => (o.src !== undefined && o.src !== null && card(st, o.src) && isUnit(st, o.src) && ctrlOf(st, u) === ctrlOf(st, s) && ctrlOf(st, o.src) === ctrlOf(st, s) && hasTrait(st, o.src, 'Creature') ? 0 : n),
};
A.LOF_111 = { played: (st, c) => { if (mine(st, c).some(u => force(st, u) && canAttackU(st, u)) && yn(st, c.p, 'Attack with a Force unit (+2/+0)?')) attackWith(st, c.p, { filter: x => force(st, x), p: 2, prompt: 'Attack with a Force unit (+2/+0)' }); } };
A.LOF_114 = { played: (st, c) => { const t = pick(st, c, 'You may give another friendly unit Overwhelm for this phase', other1(c, mine(st, c)), { may: true, hint: 'ally' }); if (t !== null) kwFx(st, t, { overwhelm: true }); } };
const dagoyan = (st, c) => { if (mayUseForce(st, c.p, 'Use the Force to search the top 5 cards for a Force unit?')) forceSearch(st, c, 5); };
A.LOF_115 = { played: dagoyan, defeated: dagoyan };
A.LOF_117 = { defeated: (st, c) => {
  const top = topCards(st, c.p, 8); peek(st, c.p, top);
  const got = []; let left = 4;
  for (;;) {
    const u = pick(st, c, `Discard a Clone unit (combined cost ${4 - left} of 4)`, top.filter(x => !got.includes(x) && unitCard(st, x) && hasTrait(st, x, 'Clone') && costOfCard(st, x) <= left), { may: true, hint: 'best' });
    if (u === null) break;
    got.push(u); left -= costOfCard(st, u);
  }
  for (const u of got) { moveTo(st, u, 'disc'); addFx(st, { k: 'playFromDisc', p: c.p, u, free: 1, until: 'phase' }); say(st, `${seatName(st, c.p)} discards ${nameOf(st, u)}: they may play it for free this phase`); }
  bottomRandom(st, top.filter(x => !got.includes(x)));
} };
A.LOF_118 = { stat: (st, s, u) => (u === s && opponents(st, ctrlOf(st, s)).some(x => forceUnit(st, x)) ? { kw: { ambush: true } } : null) };
A.LOF_121 = { played: (st, c) => { const n = mine(st, c).filter(u => remaining(st, u) >= 7).length; if (n) draw(st, c.p, n); } };

// Aggression
A.LOF_129 = { attack: (st, c) => createForce(st, c.p), defeated: (st, c) => createForce(st, c.p) };
A.LOF_130 = { when: [{ ev: 'unitDefeated', if: (st, c) => c.ev.ctrl !== c.p, run: (st, c) => damageBase(st, c.ev.ctrl, 1, { by: c.p }) }] };
A.LOF_132 = { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && hasTrait(st, u, 'Inquisitor') ? { kw: { hidden: true } } : null) };
A.LOF_133 = { played: (st, c) => { const t = pick(st, c, 'You may deal 2 damage to a Force unit', all(st).filter(x => force(st, x)), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 2); } };
A.LOF_134 = { action: [{ label: 'Deal 2 damage to a ground unit', cost: { exh: 1 }, run: (st, c) => { const t = pick(st, c, 'Deal 2 damage to a ground unit', all(st).filter(x => ground(st, x)), { hint: 'foe' }); if (t !== null) damage(st, t, 2); } }] };
A.LOF_135 = { attack: (st, c) => { const t = pick(st, c, 'You may give another friendly Inquisitor unit +2/+0 for this phase', other1(c, mine(st, c)).filter(u => hasTrait(st, u, 'Inquisitor')), { may: true, hint: 'ally' }); if (t !== null) stFx(st, t, 2, 0); } };
const savage = (st, c) => { if (!mayUseForce(st, c.p, 'Use the Force (if you don\'t, 9 damage to your base)?')) damageBase(st, c.p, 9); };
A.LOF_137 = { played: savage, defeated: savage };
A.LOF_142 = { when: [{ ev: 'played', if: (st, c) => c.ev.t === 'event' && c.ev.p !== c.p, run: (st, c) => damageBase(st, c.ev.p, 1, { by: c.p }) }] };
A.LOF_144 = { attack: (st, c) => { const t = pick(st, c, 'You may deal 1 damage to a space unit', all(st).filter(x => space(st, x)), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 1); } };
A.LOF_145 = { played: (st, c) => { if (!hasInitiative(st, c.p)) return; const t = pick(st, c, 'Deal 2 damage to an enemy ground unit', foes(st, c).filter(x => ground(st, x)), { hint: 'foe' }); if (t !== null) damage(st, t, 2); } };
A.LOF_146 = { played: (st, c) => { if (mayUseForce(st, c.p, 'Use the Force to draw 2 cards?')) draw(st, c.p, 2); } };
A.LOF_147 = { played: (st, c) => {
  const h = pick(st, c, 'You may defeat any number of upgrades on a unit', all(st).filter(u => upgradesOn(st, u).length), { may: true, hint: 'foe' });
  if (h === null) return;
  for (;;) { const it = pickUpgrade(st, c.p, 'Defeat an upgrade', [h], { may: true, hint: 'foe' }); if (!it) break; defeatUpgrade(st, it); if (!isUnit(st, h)) break; }
} };
A.LOF_148 = { onDraw: (st, c) => {
  if (![...leaderCards(st, c.p), P(st, c.p).base].some(u => hasAspect(st, u, 'Aggression'))) return;
  if (!yn(st, c.p, 'Rey, With Palpatine\'s Power: reveal her to deal 2 damage to a unit and 2 damage to a base?')) return;
  say(st, `${seatName(st, c.p)} reveals Rey, With Palpatine's Power`);
  const t = pick(st, c, 'Deal 2 damage to a unit', all(st), { hint: 'foe' });
  const b = pickUnitOrBase(st, c.p, 'Deal 2 damage to a base', [], { hint: 'foe' });
  if (t !== null) damage(st, t, 2, { defer: true });
  if (b !== null) damageBase(st, Number(b.slice(1)), 2, { by: c.p });
  sweep(st);
} };
A.LOF_149 = { played: (st, c) => { if (mayUseForce(st, c.p, 'Use the Force to deal 4 damage to a unit?')) { const t = pick(st, c, 'Deal 4 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 4); } } };
A.LOF_150 = { played: (st, c) => {
  const cands = P(st, c.p).hand.filter(u => data(st, u).t === 'upgrade' && hasTrait(st, u, 'Lightsaber') && upgradeHosts(st, c.p, u).includes(c.me));
  const u = pick(st, c, 'You may play a Lightsaber upgrade from your hand for free on Cin Drallig', cands, { may: true, hint: 'best' });
  if (u === null) return;
  playCard(st, c.p, u, { free: true, to: c.me });
  if (isUnit(st, c.me)) ready(st, c.me);
} };
A.LOF_153 = { stat: (st, s, u) => (u === s ? { p: 2 * card(st, s).d } : null) };
A.LOF_155 = { played: (st, c) => { const it = pickUpgrade(st, c.p, 'You may defeat a non-unique upgrade', all(st), { may: true, hint: 'foe', filter: x => nonUniqueUp(st, x) }); if (it) defeatUpgrade(st, it); } };
A.LOF_156 = {
  played: (st, c) => { if (mayUseForce(st, c.p, 'Use the Force to give Infused Brawler 2 Experience tokens?')) giveExp(st, c.me, 2); },
  completes: (st, c) => { if (card(st, c.me).ex > 0) { card(st, c.me).ex--; say(st, 'An Experience token on Infused Brawler is defeated'); sweep(st); } },
};
A.LOF_158 = { played: (st, c) => { if (!other1(c, mine(st, c)).some(u => hasAspect(st, u, 'Aggression'))) return; const t = pick(st, c, 'You may deal 2 damage to a ground unit', all(st).filter(x => ground(st, x)), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 2); } };
A.LOF_159 = { defeated: (st, c) => { if (mayUseForce(st, c.p, 'Use the Force to make your opponent discard a card?')) { for (const q of opps(st, c)) { const t = pickUnit(st, q, 'Discard a card from your hand', P(st, q).hand, { hint: 'worst' }); if (t !== null) discardFromHand(st, q, t); } } } };
A.LOF_160 = { attack: (st, c) => { const d = pick(st, c, 'You may discard a card from your hand to deal 2 damage to a unit', P(st, c.p).hand, { may: true, hint: 'worst' }); if (d === null) return; discardFromHand(st, c.p, d); const t = pick(st, c, 'Deal 2 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 2); } };
A.LOF_162 = { stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).some(x => x !== s && hasAspect(st, x, 'Aggression')) ? { kw: { raid: 2 } } : null) };
A.LOF_163 = { attack: (st, c) => { if (power(st, c.me) >= 6 && yn(st, c.p, 'Quinlan Vos: deal 2 damage to an enemy base?')) damageBase(st, pickOpp(st, c, 'Quinlan Vos: deal 2 damage to which enemy base?', { hint: 'foe' }), 2, { by: c.p }); } };
const asajj = (st, c) => { const t = pick(st, c, 'Give another friendly Force unit +2/+0 for this phase', other1(c, mine(st, c)).filter(x => force(st, x)), { hint: 'ally' }); if (t !== null) stFx(st, t, 2, 0); };
A.LOF_165 = { played: asajj, attack: asajj };
A.LOF_166 = { combat: (st, c) => { if (c.ev.toBase && yn(st, c.p, 'Blockade Runner: give it an Experience token?')) giveExp(st, c.me); } };
A.LOF_167 = { played: (st, c) => { if (!hasInitiative(st, c.p)) return; const ts = pickMany(st, c.p, 'Deal 1 damage to a unit', all(st), 3, { hint: 'foe' }); for (const u of ts) damage(st, u, 1, { defer: true }); sweep(st); } };
A.LOF_169 = { stat: (st, s, u) => (ctrlOf(st, u) === ctrlOf(st, s) && hasTrait(st, u, 'Droid') ? { kw: { raid: 2 } } : null) };
A.LOF_170 = { attack: (st, c) => { for (const u of all(st).filter(x => x !== c.me)) damage(st, u, 3, { defer: true, src: c.me }); sweep(st); } };

// Cunning
A.LOF_178 = { action: [{ label: 'Exhaust a unit', cost: exhForce, run: (st, c) => { const t = pick(st, c, 'Exhaust a unit', all(st), { hint: 'foe' }); if (t !== null) exhaust(st, t); } }] };
A.LOF_180 = { defeated: (st, c) => addFx(st, { k: 'nextUnit', p: c.p, kw: { ambush: true }, until: 'phase' }) };
A.LOF_184 = { attack: (st, c) => {
  if (!P(st, c.p).deck.length || !yn(st, c.p, 'Second Sister: discard the top 2 cards of your deck?')) return;
  const d = discardTop(st, c.p, 2); say(st, `${seatName(st, c.p)} discards ${d.map(x => nameOf(st, x)).join(', ')}`);
  const n = d.filter(x => force(st, x)).length;
  for (let k = 0; k < n; k++) { const r = P(st, c.p).res.find(u => card(st, u).x); if (r !== undefined) ready(st, r); }
  if (n) say(st, `${seatName(st, c.p)} readies ${n === 1 ? 'a resource' : `${n} resources`}`);
} };
A.LOF_185 = { played: (st, c) => {
  if (!mayUseForce(st, c.p, 'Use the Force to return a non-leader unit that costs 4 or less to its owner\'s hand?')) return;
  const t = pick(st, c, 'Return a non-leader unit that costs 4 or less to its owner\'s hand', all(st).filter(u => nonLeader(st, u) && costOfCard(st, u) <= 4), { hint: 'foe' });
  if (t === null) return;
  bounce(st, t);
  const q = ownerOf(st, t);
  if (card(st, t).z === 'hand' && canPlay(st, q, t, { free: true }) && yn(st, q, `Play ${nameOf(st, t)} for free?`)) playCard(st, q, t, { free: true });
} };
A.LOF_186 = { stat: (st, s, u) => (ctrlOf(st, u) === ctrlOf(st, s) ? { kw: { raidX2: true } } : null) };
A.LOF_191 = { played: (st, c) => { const t = pick(st, c, 'Choose another friendly unit: +1/+0 and Saboteur while BD-1 is in play', other1(c, mine(st, c)), { hint: 'ally' }); if (t === null) return; addFx(st, { k: 'st', u: t, p: 1, h: 0, src: c.me }); addFx(st, { k: 'kw', u: t, kw: { saboteur: true }, src: c.me }); say(st, `${nameOf(st, t)} gets +1/+0 and Saboteur while BD-1 is in play`); } };
A.LOF_193 = { played: (st, c) => createForce(st, c.p) };
A.LOF_194 = { played: (st, c) => draw(st, c.p, 1), defeated: (st, c) => { const t = pickUnit(st, c.p, 'Discard a card from your hand', P(st, c.p).hand, { hint: 'worst' }); if (t !== null) discardFromHand(st, c.p, t); } };
A.LOF_195 = { played: (st, c) => { if (mayUseForce(st, c.p, 'Use the Force to ready Vernestra Rwoh?')) ready(st, c.me); } };
A.LOF_196 = { stat: (st, s, u) => (u === s && forceWith(st, ctrlOf(st, s)) ? { kw: { sentinel: true } } : null) };
A.LOF_197 = { attack: (st, c) => { addFx(st, { k: 'againWP', p: c.p, until: 'phase' }); say(st, `${seatName(st, c.p)} may use their next When Played ability this phase twice`); } };
A.LOF_198 = { played: (st, c) => { const t = pick(st, c, 'You may deal 2 damage to an exhausted unit', all(st).filter(u => card(st, u).x), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 2); } };
A.LOF_200 = { defeated: (st, c) => {
  const t = pick(st, c, 'You may choose a non-leader ground unit: its owner puts it on the top or bottom of their deck', all(st).filter(u => nonLeader(st, u) && ground(st, u)), { may: true, hint: 'foe' });
  if (t === null) return;
  const q = ownerOf(st, t);
  const top = choose(st, q, `Put ${nameOf(st, t)} on the top or the bottom of your deck?`, [['top', 'Top'], ['bot', 'Bottom']], { hint: 'own' }) === 'stop';
  leaveToDeck(st, t, top);
} };
/** A unit leaves play to the top or bottom of its owner's deck (When Defeated does not trigger). */
function leaveToDeck(st, u, top) {
  if (!isUnit(st, u)) return;
  if (isLeader(st, u)) { defeat(st, u); return; }
  const g = G(st), c = g.c[u];
  for (const up of c.ups.slice()) detach(st, up, 'disc');
  g.fx = g.fx.filter(f => f.u !== u && f.src !== u);
  const ctrl = c.ctrl;
  moveTo(st, u, top ? 'deck' : 'deckBottom');
  ph(st).left.push({ u, ctrl });
  say(st, `${nameOf(st, u)} goes to the ${top ? 'top' : 'bottom'} of its owner's deck`);
}
A.LOF_204 = { attack: (st, c) => {
  const q = defender(st, c);
  if (!P(st, q).deck.length) return;
  const n = nameACard(st, c, 'Zuckuss: name a card');
  say(st, `${seatName(st, c.p)} names ${n}`);
  const [d] = discardTop(st, q, 1);
  if (d === undefined) return;
  say(st, `${seatName(st, q)} discards ${nameOf(st, d)} from their deck`);
  if (nameOf(st, d) === n) stFx(st, c.me, 4, 0, 'attack');
} };
A.LOF_206 = { action: [{ label: 'Attack with a friendly Droid unit (it deals damage equal to its remaining HP)', cost: { exh: 1 }, run: (st, c) => attackWith(st, c.p, { filter: u => hasTrait(st, u, 'Droid'), hpDmg: true, prompt: 'You may attack with a Droid unit (damage equal to its remaining HP)' }) }] };
const lothCat = (st, c) => { const t = pick(st, c, 'You may exhaust a ground unit', all(st).filter(x => ground(st, x)), { may: true, hint: 'foe' }); if (t !== null) exhaust(st, t); };
A.LOF_207 = { played: lothCat, defeated: lothCat };
A.LOF_209 = { played: (st, c) => { for (const u of foes(st, c)) addFx(st, { k: 'noKw', u, name: 'hidden', until: 'phase' }); say(st, 'Each enemy unit loses Hidden for this phase'); } };
A.LOF_211 = { played: (st, c) => { for (const u of mine(st, c).filter(x => hasKw(st, x, 'hidden'))) kwFx(st, u, { untargetable: true }); say(st, 'Each friendly unit with Hidden can\'t be attacked this phase'); } };
A.LOF_212 = { stat: (st, s, u) => (u === s && opponents(st, ctrlOf(st, s)).some(q => units(st, q).some(x => card(st, x).x)) ? { kw: { raid: 2 } } : null) };
A.LOF_213 = { defeated: (st, c) => divide(st, c.p, 6, () => foes(st, c), 'Deal 6 damage divided among enemy units') };

// Villainy / Heroism / neutral
A.LOF_229 = { when: [{ ev: 'played', if: (st, c) => c.ev.t === 'upgrade' && c.ev.p === c.p && c.ev.host === c.me && forceWith(st, c.p), may: 'use the Force to draw a card', run: (st, c) => { if (useForce(st, c.p)) draw(st, c.p, 1); } }] };
A.LOF_231 = { stat: (st, s, u) => (u === s && forceWith(st, ctrlOf(st, s)) ? { kw: { ambush: true } } : null) };
A.LOF_233 = { stat: (st, s, u) => (u === s && isDamaged(st, s) ? { p: 3 } : null) };
A.LOF_234 = { played: (st, c) => { if (units(st, c.p).some(u => isLeader(st, u) && hasTrait(st, u, 'Sith')) && yn(st, c.p, 'Ready Darth Malak?')) ready(st, c.me); } };
A.LOF_235 = { defeated: st => { for (const u of all(st).filter(x => ground(st, x))) damage(st, u, 2, { defer: true }); sweep(st); } };
A.LOF_237 = { stat: (st, s, u) => (ctrlOf(st, u) === ctrlOf(st, s) && forceWith(st, ctrlOf(st, s)) ? { p: 2 } : null) };
A.LOF_242 = { played: (st, c) => { const t = pick(st, c, 'You may give a Shield token to a unit with Sentinel', all(st).filter(u => hasKw(st, u, 'sentinel')), { may: true, hint: 'ally' }); if (t !== null) giveShield(st, t); } };
A.LOF_243 = { action: [{ label: 'If you played a Force card this phase, draw a card', cost: { exh: 1 }, run: (st, c) => { if (ph(st).played[c.p].some(x => force(st, x))) draw(st, c.p, 1); } }] };
A.LOF_244 = { stat: (st, s, u) => {
  if (u !== s) return null;
  const p = ctrlOf(st, s);
  const n = (units(st, p).some(x => x !== s && hasTrait(st, x, 'Jedi')) ? 1 : 0) + (all(st).some(h => card(st, h).ups.some(up => ctrlOf(st, up) === p && hasTrait(st, up, 'Lightsaber'))) ? 1 : 0);
  return n ? { p: n } : null;
} };
A.LOF_246 = { action: [{ label: 'Heal up to 2 damage from a unit, then deal that much damage to a unit', cost: { exh: 1 }, run: (st, c) => {
  const t = pick(st, c, 'Heal up to 2 damage from a unit', all(st).filter(x => isDamaged(st, x)), { may: true, hint: 'heal' });
  if (t === null) return;
  const k = num(st, c.p, 'Heal how much?', 1, Math.min(2, card(st, t).d));
  const h = heal(st, t, k);
  if (!h) return;
  const o = pick(st, c, `Deal ${h} damage to a unit`, all(st), { hint: 'foe' }); if (o !== null) damage(st, o, h);
} }] };
A.LOF_248 = { played: (st, c) => {
  const ups = mine(st, c).flatMap(h => card(st, h).ups.filter(up => ctrlOf(st, up) === c.p));
  const up = pick(st, c, 'You may move a friendly upgrade on a friendly unit to a different unit', ups.filter(up => upgradeHosts(st, c.p, up).some(h => h !== card(st, up).on)), { may: true, hint: 'ally' });
  if (up === null) return;
  const h = pick(st, c, `Attach ${nameOf(st, up)} to`, upgradeHosts(st, c.p, up).filter(x => x !== card(st, up).on), { hint: 'ally' });
  if (h !== null) moveUpgrade(st, up, h);
} };
A.LOF_249 = { when: [{ ev: 'played', if: (st, c) => c.ev.t === 'unit' && c.ev.p === c.p && c.ev.u !== c.me && isUnique(st, c.ev.u) && forceWith(st, c.p), may: 'use the Force to give Luke an Experience token and a Shield token', run: (st, c) => { if (useForce(st, c.p)) { giveExp(st, c.me); giveShield(st, c.me); } } }] };
A.LOF_250 = { attack: (st, c) => { const t = pick(st, c, 'You may heal 2 damage from another unit', all(st).filter(u => u !== c.me && isDamaged(st, u)), { may: true, hint: 'heal' }); if (t !== null) heal(st, t, 2); } };
A.LOF_252 = { when: [{ ev: 'baseDamage', if: (st, c) => c.ev.p === c.p && forceWith(st, c.p), may: 'use the Force to heal 2 damage from your base', run: (st, c) => { if (useForce(st, c.p)) healBase(st, c.p, 2); } }] };
A.LOF_255 = { played: (st, c) => { const k = num(st, c.p, 'Curious Flock: pay how many resources (an Experience token each)?', 0, Math.min(6, funds(st, c.p))); if (k) { pay(st, c.p, k); giveExp(st, c.me, k); } } };
A.LOF_258 = { attack: (st, c) => { const t = pick(st, c, 'Give an Experience token to a friendly Vehicle or Droid unit', mine(st, c).filter(u => hasTrait(st, u, 'Vehicle') || hasTrait(st, u, 'Droid')), { hint: 'ally' }); if (t !== null) giveExp(st, t); } };
A.LOF_259 = { played: (st, c) => { const t = pick(st, c, 'Deal 1 damage to a ground unit', all(st).filter(x => ground(st, x)), { hint: 'foe' }); if (t !== null) damage(st, t, 1); } };
A.LOF_260 = { when: [{ ev: 'forceUsed', if: (st, c) => c.ev.p === c.p, may: 'deal 1 damage to The Father: the Force is with you', run: (st, c) => { if (damage(st, c.me, 1)) createForce(st, c.p); } }] };

// ---------------------------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------------------------
E('LOF_041', (st, c) => { const t = pick(st, c, 'Deal 2 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 2); createForce(st, c.p); });
E('LOF_042', (st, c) => {
  const sith = mine(st, c).filter(u => isUnique(st, u) && hasTrait(st, u, 'Sith'));
  const ch = sith.length >= 2 ? pickMany(st, c.p, 'Choose a friendly unique Sith unit', sith, 2, { min: 2, hint: 'ally' }) : [];
  for (const u of ch) { giveShield(st, u, 2); giveExp(st, u, 2); }
  defeatAll(st, mine(st, c).filter(u => !ch.includes(u)));
});
E('LOF_043', (st, c) => {
  const f = pick(st, c, 'Choose a friendly unit: it can\'t be defeated by having no remaining HP this phase', mine(st, c), { hint: 'ally' });
  if (f !== null) { addFx(st, { k: 'noHpDefeat', u: f, until: 'phase' }); say(st, `${nameOf(st, f)} can't be defeated by having no remaining HP this phase`); }
  const q = pickOpp(st, c, 'The Tragedy of Plagueis: which opponent chooses a unit they control to defeat?');
  const t = pickUnit(st, q, 'Choose a unit you control: it is defeated', units(st, q), { hint: 'sac' }); if (t !== null) defeat(st, t);
});
E('LOF_054', (st, c) => { const t = pick(st, c, 'Exhaust a friendly unit (it gets a Shield token and 2 Experience tokens)', mine(st, c).filter(u => !card(st, u).x), { hint: 'ally' }); if (t === null) return; exhaust(st, t); if (card(st, t).x) { giveExp(st, t, 2); giveShield(st, t); } });
E('LOF_075', (st, c) => { if (useForce(st, c.p)) { const t = pick(st, c, 'Heal 6 damage from a unit', all(st), { hint: 'heal' }); if (t !== null) heal(st, t, 6); } });
E('LOF_076', (st, c) => { const u = playFromHand(st, c.p, { filter: x => unitCard(st, x) && force(st, x), prompt: 'Play a Force unit (it gets a Shield token)' }); if (u !== null && isUnit(st, u)) giveShield(st, u); });
E('LOF_077', (st, c) => { const t = pick(st, c, 'Defeat a non-leader unit that costs 2 or less', all(st).filter(u => nonLeader(st, u) && costOfCard(st, u) <= 2), { hint: 'foe' }); if (t !== null) defeat(st, t); });
E('LOF_078', (st, c) => { const n = forceUnit(st, c.p) ? 3 : 2; const t = pick(st, c, `Give a unit -${n}/-${n} for this phase`, all(st), { hint: 'foe' }); if (t !== null) stFx(st, t, -n, -n); });
E('LOF_079', (st, c) => {
  const v = choose(st, c.p, 'Shatterpoint: choose one', [['hp', 'Defeat a non-leader unit with 3 or less remaining HP'], ['force', 'Use the Force: defeat a non-leader unit']]);
  if (v === 'shp') { const t = pick(st, c, 'Defeat a non-leader unit with 3 or less remaining HP', all(st).filter(u => nonLeader(st, u) && remaining(st, u) <= 3), { hint: 'foe' }); if (t !== null) defeat(st, t); } else if (useForce(st, c.p)) { const t = pick(st, c, 'Defeat a non-leader unit', all(st).filter(x => nonLeader(st, x)), { hint: 'foe' }); if (t !== null) defeat(st, t); }
});
E('LOF_103', (st, c) => {
  const top = topCards(st, c.p, 8); peek(st, c.p, top);
  const got = pickMany(st, c.p, 'Choose a Force unit to put on top of your deck', top.filter(u => unitCard(st, u) && force(st, u)), 2, { hint: 'best' });
  if (got.length) say(st, `${seatName(st, c.p)} reveals ${got.map(x => nameOf(st, x)).join(', ')}`);
  bottomRandom(st, top.filter(u => !got.includes(u)));
  const first = got.length === 2 ? pickUnit(st, c.p, 'Which goes on top?', got) : got[0];
  for (const u of [...got.filter(x => x !== first), ...(first === undefined ? [] : [first])]) moveTo(st, u, 'deck');
});
E('LOF_104', (st, c) => {
  const back = pickMany(st, c.p, 'Put a Force unit from your discard pile on the bottom of your deck', P(st, c.p).disc.filter(u => unitCard(st, u) && force(st, u)), 3, { hint: 'best' });
  bottomRandom(st, back.map(u => { moveTo(st, u, 'deck'); return u; }));
  if (!back.length) return;
  say(st, `${seatName(st, c.p)} puts ${back.length === 1 ? 'a Force unit' : `${back.length} Force units`} on the bottom of their deck`);
  for (const u of pickMany(st, c.p, 'Give a unit +4/+4 for this phase', all(st), back.length, { hint: 'ally' })) stFx(st, u, 4, 4);
});
E('LOF_123', (st, c) => { createForce(st, c.p); playFromHand(st, c.p, { filter: x => unitCard(st, x), may: true, prompt: 'You may play a unit from your hand' }); });
E('LOF_124', (st, c) => { attackWith(st, c.p, { filter: x => force(st, x), any: true, p: 1, noBase: true, prompt: 'Attack with a Force unit, even if exhausted (+1/+0, not a base)' }); });
E('LOF_125', (st, c) => {
  const t = pick(st, c, 'Put a Force unit from your discard pile on the bottom of your deck', P(st, c.p).disc.filter(u => unitCard(st, u) && force(st, u)), { hint: 'worst' });
  if (t === null) return;
  putOnBottom(st, t);
  const u = playFromHand(st, c.p, { filter: x => unitCard(st, x), prompt: 'Play a unit from your hand (it gets 2 Experience tokens)' });
  if (u !== null && isUnit(st, u)) giveExp(st, u, 2);
});
E('LOF_126', (st, c) => { const t = pick(st, c, 'Give a unit +3/+3 and Overwhelm for this phase', all(st), { hint: 'ally' }); if (t === null) return; kwFx(st, t, { overwhelm: true }); stFx(st, t, 3, 3); });
E('LOF_127', (st, c) => { for (const u of mine(st, c).filter(x => hasTrait(st, x, 'Creature'))) addFx(st, { k: 'st', u, p: 2, h: 2, until: 'phase' }); say(st, 'Each friendly Creature unit gets +2/+2 for this phase'); });
E('LOF_128', (st, c) => {
  const f = pick(st, c, 'Choose a friendly non-Vehicle unit', mine(st, c).filter(u => !hasTrait(st, u, 'Vehicle')), { hint: 'ally' }); if (f === null) return;
  const n = remaining(st, f);
  const t = pick(st, c, `${nameOf(st, f)} deals ${n} damage to an enemy unit`, foes(st, c), { hint: 'foe' }); if (t !== null) damage(st, t, n, { src: f });
});
E('LOF_141', (st, c) => { for (const u of foes(st, c).filter(x => !hasTrait(st, x, 'Vehicle'))) damage(st, u, 2, { defer: true }); sweep(st); if (forceUnit(st, c.p)) draw(st, c.p, 1); });
E('LOF_152', (st, c) => { for (const u of mine(st, c).filter(x => force(st, x))) kwFx(st, u, { raid: 1, saboteur: true }); say(st, 'Each friendly Force unit gains Raid 1 and Saboteur for this phase'); });
E('LOF_172', (st, c) => { if (useForce(st, c.p)) { const t = pick(st, c, 'Deal 3 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 3); } });
E('LOF_173', (st, c) => { if (useForce(st, c.p)) { const t = pick(st, c, 'Give a friendly unit +3/+0 for this phase', mine(st, c), { hint: 'ally' }); if (t !== null) stFx(st, t, 3, 0); } });
E('LOF_174', (st, c) => { const t = pick(st, c, 'Ready a Force unit with 4 or less power', all(st).filter(u => force(st, u) && power(st, u) <= 4), { hint: 'ally' }); if (t !== null) ready(st, t); });
E('LOF_175', (st, c) => { if (mayUseForce(st, c.p, 'Use the Force to draw 2 cards (otherwise draw 1)?')) draw(st, c.p, 2); else draw(st, c.p, 1); });
E('LOF_176', (st, c) => {
  const d = pick(st, c, 'Discard a Lightsaber card from your hand', P(st, c.p).hand.filter(u => hasTrait(st, u, 'Lightsaber')), { hint: 'worst' });
  if (d === null) return;
  discardFromHand(st, c.p, d);
  const t = pick(st, c, 'Deal 4 damage to a ground unit', all(st).filter(x => ground(st, x)), { hint: 'foe' }); if (t !== null) damage(st, t, 4);
  draw(st, c.p, 1);
});
E('LOF_177', (st, c) => {
  const keep = (G(st).p.length === 2 ? [G(st).act, other(st, G(st).act)] : [G(st).act, ...opponents(st, G(st).act)]).map(q => pickUnit(st, q, 'Time of Crisis: choose a unit you control (the others take 3 damage)', units(st, q), { hint: 'own' }));
  for (const u of all(st).filter(x => !keep.includes(x))) damage(st, u, 3, { defer: true });
  sweep(st);
});
E('LOF_188', (st, c) => {
  const top = topCards(st, c.p, 1)[0]; if (top === undefined) return;
  peek(st, c.p, [top]);
  if (!forceWith(st, c.p) || data(st, top).t === 'leader' || data(st, top).t === 'base' || !canPlay(st, c.p, top, { reduce: 4 })) { say(st, `${seatName(st, c.p)} looks at the top card of their deck`); return; }
  if (yn(st, c.p, `Top of your deck: ${nameOf(st, top)}. Use the Force to play it (it costs 4 less)?`) && useForce(st, c.p)) playCard(st, c.p, top, { reduce: 4 });
});
E('LOF_189', (st, c) => {
  if (!useForce(st, c.p)) return;
  const t = pick(st, c, 'Take control of a non-leader unit (until the regroup phase)', all(st).filter(x => nonLeader(st, x)), { hint: 'foe' });
  if (t === null) return;
  const owner = ownerOf(st, t);
  takeControl(st, t, c.p);
  addFx(st, { k: 'controlBack', u: t, p: owner });
});
E('LOF_202', (st, c) => {
  let left = 4; const got = [];
  for (;;) {
    const u = pick(st, c, `Exhaust a unit (combined power ${4 - left} of 4)`, all(st).filter(x => !got.includes(x) && power(st, x) <= left), { may: true, hint: 'foe' });
    if (u === null) break;
    got.push(u); left -= power(st, u);
  }
  const lose = forceUnit(st, c.p);
  for (const u of got) { exhaust(st, u); if (lose) addFx(st, { k: 'noAbil', u, until: 'phase' }); }
  if (got.length) say(st, `${got.map(x => nameOf(st, x)).join(', ')} ${got.length === 1 ? 'is' : 'are'} exhausted${lose ? ' and lose all abilities for this phase' : ''}`);
});
E('LOF_203', (st, c) => { addFx(st, { k: 'delayed', ev: 'takeInit', p: c.p, name: 'premonition', until: 'phase' }); say(st, `The next time ${seatName(st, c.p)} takes the initiative this phase, all units are exhausted`); });
DELAYED.premonition = { label: 'Premonition of Doom: exhaust all units', if: (st, f, d) => d.p === f.p, run: st => { for (const u of all(st)) exhaust(st, u); say(st, 'All units are exhausted'); } };
GRANTS.forceSpeed = (st, c) => {
  const t = c.ev.t;
  if (t === 'base' || !isUnit(st, t)) return;
  for (;;) { const it = pickUpgrade(st, c.p, 'Return a non-unique upgrade on the defender to its owner\'s hand', [t], { may: true, hint: 'foe', filter: x => nonUniqueUp(st, x) }); if (!it) break; stripUpgrade(st, it); sweep(st); if (!isUnit(st, t)) break; }
};
E('LOF_205', (st, c) => { attackWith(st, c.p, { grant: 'forceSpeed', prompt: 'Attack with a unit (On Attack: return non-unique upgrades on the defender)' }); });
E('LOF_216', (st, c) => { if (!ph(st).left.some(x => x.ctrl === c.p)) return; createForce(st, c.p); const t = pick(st, c, 'You may give a Shield token to a unit', all(st), { may: true, hint: 'ally' }); if (t !== null) giveShield(st, t); });
E('LOF_217', (st, c) => { const t = pick(st, c, 'Give an exhausted unit -8/-0 for this phase', all(st).filter(u => card(st, u).x), { hint: 'foe' }); if (t !== null) stFx(st, t, -8, 0); });
E('LOF_218', (st, c) => {
  const opts = [];
  if (mine(st, c).some(u => !card(st, u).x)) opts.push(['exh', 'Exhaust a friendly unit']);
  if (forceWith(st, c.p)) opts.push(['force', 'Use the Force']);
  if (!opts.length) return;
  const v = choose(st, c.p, 'Impossible Escape: exhaust a friendly unit or use the Force (then exhaust an enemy unit and draw a card)', opts, { may: true });
  if (v === null) return;
  if (v === 'sexh') { const f = pick(st, c, 'Exhaust a friendly unit', mine(st, c).filter(u => !card(st, u).x), { hint: 'sac' }); if (f === null) return; exhaust(st, f); } else if (!useForce(st, c.p)) return;
  const t = pick(st, c, 'Exhaust an enemy unit', foes(st, c), { hint: 'foe' }); if (t !== null) exhaust(st, t);
  draw(st, c.p, 1);
});
E('LOF_219', (st, c) => {
  const ch = pick(st, c, 'Choose another card in your discard pile', P(st, c.p).disc.filter(u => u !== c.me), { hint: 'best' });
  if (ch === null) return;
  const trs = (data(st, ch).tr || []).filter(Boolean);
  searchTop(st, c.p, 5, u => trs.some(t => hasTrait(st, u, t)), 1);
});
E('LOF_220', (st, c) => playFromHand(st, c.p, { filter: x => unitCard(st, x) && force(st, x), fx: [{ k: 'kw', kw: { ambush: true }, until: 'phase' }, { k: 'prevent', n: 2, until: 'phase' }], prompt: 'Play a Force unit (Ambush; the next damage to it this phase is 2 less)' }));
E('LOF_221', (st, c) => { if (useForce(st, c.p)) attackWith(st, c.p, { p: 2, first: true, prompt: 'Attack with a unit (+2/+0; it deals its combat damage first)' }); });
E('LOF_222', (st, c) => {
  const t = pick(st, c, 'Return an enemy non-leader unit to its owner\'s hand (unless its controller says "It could be worse")', foes(st, c).filter(x => nonLeader(st, x)), { hint: 'foe' });
  if (t === null) return;
  const q = ctrlOf(st, t);
  if (!yn(st, q, `A Precarious Predicament: say "It could be worse" (${seatName(st, c.p)} may play It's Worse for free) or return ${nameOf(st, t)} to its owner's hand?`, { yes: '"It could be worse"', no: 'Return it' })) { bounce(st, t); return; }
  say(st, `${seatName(st, q)} says "It could be worse"`);
  const worse = [...P(st, c.p).hand, ...P(st, c.p).res].filter(u => nameOf(st, u) === 'It\'s Worse');
  const w = pick(st, c, 'You may play It\'s Worse from your hand or resources for free', worse, { may: true, hint: 'best' });
  if (w !== null) playCard(st, c.p, w, { free: true });
});
E('LOF_223', (st, c) => { const t = pick(st, c, 'Exhaust an enemy unit', foes(st, c), { hint: 'foe' }); if (t !== null) exhaust(st, t); const f = pick(st, c, 'A friendly unit gains Sentinel for this phase', mine(st, c), { hint: 'ally' }); if (f !== null) kwFx(st, f, { sentinel: true }); });
E('LOF_224', (st, c) => { attackWith(st, c.p, { filter: u => hasTrait(st, u, 'Creature'), p: 4, prompt: 'Attack with a Creature unit (+4/+0)' }); });
// Three Lessons: the tokens come as the unit enters play (Forceteki enterPlayEffect)
E('LOF_225', (st, c) => { playFromHand(st, c.p, { filter: x => unitCard(st, x), fx: [{ k: 'kw', kw: { hidden: true }, until: 'phase' }], ex: 1, sh: 1, prompt: 'Play a unit (Hidden for this phase, an Experience token and a Shield token)' }); });
E('LOF_226', (st, c) => { const q = pickOpp(st, c, 'Tip the Scale: look at which opponent\'s hand?'); peek(st, c.p, P(st, q).hand); const t = pickUnit(st, c.p, `${seatName(st, q)}'s hand: discard a non-unit card`, P(st, q).hand.filter(u => !unitCard(st, u)), { hint: 'foe' }); if (t !== null) discardFromHand(st, q, t); });
E('LOF_227', (st, c) => {
  const t = pick(st, c, 'Return a non-leader unit to its owner\'s hand', all(st).filter(x => nonLeader(st, x)), { hint: 'foe' });
  if (t === null) return;
  bounce(st, t);
  if (mayUseForce(st, c.p, 'Use the Force: that player discards a random card?')) { const q = ownerOf(st, t); const h = P(st, q).hand; if (h.length) discardFromHand(st, q, h[Math.floor(rnd(st) * h.length)]); }
});
E('LOF_239', (st, c) => { const t = pick(st, c, 'Give 2 Experience tokens to a unit, then deal 2 damage to it', all(st), { hint: 'ally' }); if (t === null) return; giveExp(st, t, 2); damage(st, t, 2); });
E('LOF_240', (st, c) => {
  const u = pick(st, c, 'You may return a Force unit from your discard pile to your hand', P(st, c.p).disc.filter(x => unitCard(st, x) && force(st, x)), { may: true, hint: 'best' });
  const s = pick(st, c, 'You may return a Lightsaber upgrade from your discard pile to your hand', P(st, c.p).disc.filter(x => data(st, x).t === 'upgrade' && hasTrait(st, x, 'Lightsaber')), { may: true, hint: 'best' });
  for (const x of [u, s]) if (x !== null) { moveTo(st, x, 'hand'); say(st, `${nameOf(st, x)} returns to ${seatName(st, c.p)}'s hand`); }
});
E('LOF_241', (st, c) => { for (const u of pickMany(st, c.p, 'Give an Experience token to a friendly unit with Hidden', mine(st, c).filter(x => hasKw(st, x, 'hidden')), 3, { hint: 'ally' })) giveExp(st, u); });
E('LOF_262', (st, c) => { const t = pick(st, c, 'Choose a unit: it can\'t be attacked this phase (unless it has Sentinel)', all(st), { hint: 'ally' }); if (t !== null) { kwFx(st, t, { untargetable: true }); say(st, `${nameOf(st, t)} can't be attacked this phase`); } });
E('LOF_263', (st, c) => { const t = pick(st, c, 'Give 2 Experience tokens to a unit (if a friendly unit was defeated this phase)', all(st), { hint: 'ally' }); if (t !== null && ph(st).defeated.some(x => x.ctrl === c.p)) giveExp(st, t, 2); });
E('LOF_264', (st, c) => { const t = pick(st, c, 'Defeat a non-leader unit', all(st).filter(x => nonLeader(st, x)), { hint: 'foe' }); if (t !== null) defeat(st, t); });

// ---------------------------------------------------------------------------------------------
// Upgrades (power and HP bonuses come from the card data; hosts from "Attach to a …" in rules.js upgradeHosts)
// ---------------------------------------------------------------------------------------------
A.LOF_040 = { stat: (st, s, u) => (host(st, s) === u && force(st, u) ? { kw: { noEnemyExhaust: true } } : null) };
A.LOF_051 = { grant: { attack: (st, c) => { const t = pick(st, c, 'You may heal 3 damage from another unit', all(st).filter(u => u !== c.me && isDamaged(st, u)), { may: true, hint: 'heal' }); if (t !== null) heal(st, t, 3); } } };
A.LOF_052 = { grant: { attack: (st, c) => giveExp(st, c.me) }, traits: (st, s, u) => (host(st, s) === u && upgradesOn(st, u).length >= 4 ? { add: ['Jedi'] } : null) };
A.LOF_053 = { stat: (st, s, u) => (host(st, s) === u && force(st, u) ? { kw: { restore: 1 } } : null) };
A.LOF_056 = { costSelf: (st, u, p) => (forceUnit(st, p) ? -1 : 0), printed: { p: 5, h: 5 } };
A.LOF_074 = {};   // Bolstered Endurance: "Attach to a Force unit." and +1/+3
A.LOF_090 = { stat: (st, s, u) => { const a = atkNow(st); return host(st, s) === u && a && a.u === u && a.t !== 'base' && isUnit(st, a.t) && force(st, a.t) ? { p: 2 } : null; } };
A.LOF_091 = { played: (st, c) => { const n = power(st, c.ev.host); const t = pick(st, c, `Deal ${n} damage to an enemy unit`, all(st).filter(u => ctrlOf(st, u) !== c.p), { hint: 'foe' }); if (t !== null) damage(st, t, n); } };
A.LOF_102 = { played: (st, c) => { if (mayUseForce(st, c.p, 'Use the Force to heal 3 damage from a base?')) healABase(st, c, 3); } };
A.LOF_122 = { played: (st, c) => searchTop(st, c.p, 3, x => unitCard(st, x), 1) };
A.LOF_138 = { grant: { attack: (st, c) => { const t = pick(st, c, 'You may deal 2 damage to a friendly unit (this unit gets +2/+0 for this attack)', mine(st, c), { may: true, hint: 'sac' }); if (t === null) return; damage(st, t, 2); if (isUnit(st, c.me)) stFx(st, c.me, 2, 0, 'attack'); } } };
A.LOF_139 = { grant: { attack: (st, c) => { const t = pickUnit(st, c.p, 'Battle Fury: discard a card from your hand', P(st, c.p).hand, { hint: 'worst' }); if (t !== null) discardFromHand(st, c.p, t); } } };
A.LOF_140 = { played: (st, c) => { const h = c.ev.host; if (nameOf(st, h) === 'Darth Maul' && ctrlOf(st, h) === c.p && canAttackU(st, h) && yn(st, c.p, 'Attack with Darth Maul (Overwhelm, not a base)?')) attackWith(st, c.p, { filter: u => u === h, kw: { overwhelm: true }, noBase: true }); } };
A.LOF_151 = {};   // Knight's Saber: "Attach to a Jedi non-Vehicle unit." and +3/+2
A.LOF_171 = { played: (st, c) => { const t = pick(st, c, 'You may deal 1 damage to a ground unit, three times', all(st).filter(x => ground(st, x)), { may: true, hint: 'foe' }); if (t === null) return; for (let k = 0; k < 3 && isUnit(st, t); k++) damage(st, t, 1); } };
A.LOF_187 = { grant: { attack: (st, c) => { const t = c.ev.t; if (force(st, c.me) && t !== 'base' && isUnit(st, t)) stFx(st, t, -2, 0, 'attack'); } } };
A.LOF_201 = { played: (st, c) => {
  if (nameOf(st, c.ev.host) !== 'Qui-Gon Jinn') return;
  let left = 6; const got = [];
  for (;;) {
    const u = pick(st, c, `You may exhaust a unit (combined cost ${6 - left} of 6)`, all(st).filter(x => !got.includes(x) && costOfCard(st, x) <= left), { may: true, hint: 'foe' });
    if (u === null) break;
    got.push(u); left -= costOfCard(st, u); exhaust(st, u);
  }
} };
A.LOF_215 = { stat: (st, s, u) => (host(st, s) === u ? { kw: { saboteur: true } } : null) };
A.LOF_238 = { stat: (st, s, u) => (host(st, s) === u && hasTrait(st, u, 'Sith') ? { kw: { grit: true } } : null) };
A.LOF_261 = { stat: (st, s, u) => {
  if (host(st, s) !== u) return null;
  const h = hasAspect(st, u, 'Heroism'), v = hasAspect(st, u, 'Villainy');
  const kw = {};
  if (h) kw.restore = 2;
  if (v) kw.raid = 2;
  if (!h && !v) kw.sentinel = true;
  return { kw };
} };
