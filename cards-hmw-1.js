/**
 * cards-hmw-1.js — Homeworlds HMW_001–090 (see cards-hmw.js): the leaders, the bases (no text: no entry) and cards 035–090.
 * Keywords only: Mae, Imperial Venator, Wookiee Protector, Yanna, Territorial Mudhorn; no text: Nala Se, Coastal
 * Catamarans. The Warrior's unit side is keywords only (Ambush, Raid 1).
 */
import {
  G, card, data, nameOf, ctrlOf, P, say, isLeader, isUnit, units, hasTrait, hasAspect, costOfCard, power, remaining, isDamaged,
  isUpgraded, kwOf, yn, choose, num, moveTo, draw, topCards, addResource, damage, damageBase, healBase, heal, giveShield, giveWeak,
  hasTokenUp, tokensGivenThisPhase, beasts, baseUpgrades, exhaust, ready, defeat, takeControl, arenaOf, ph, seatName, baseLeft,
  baseHp, atHome, opponents, players, printedKw, leaderCards, putOnBottom, sweep, discardFromHand, CARDS,
} from './core.js';
import { attackWith, playCard, canPlay, canPayN, pay } from './rules.js';
import {
  A, E, foes, mine, all, stFx, kwFx, pick, nonLeader, ground, atkNow, peek, pickUnitOrBase, hitAny, playFromHand, searchTop,
  bottomRandom, host, pickOpp, defender, canAttackU,
} from './cards.js';

const unitCard = u => data(u).t === 'unit';
const others = c => mine(c).filter(u => u !== c.me);
const resourceTop = (p, o = {}) => { const top = topCards(p, 1)[0]; if (top === undefined) return null; addResource(p, top, o); say(`${seatName(p)} resources the top card of their deck`); return top; };
/** Heal n from a unit or base the player chooses (cands: units; bases: every base). */
const healUnitOrBase = (c, n, cands, o = {}) => {
  const t = pickUnitOrBase(c.p, o.prompt || `${o.may ? 'You may heal' : 'Heal'} ${n} damage from a unit or base`, cands, { may: !!o.may, hint: 'heal', ...(o.bases ? { bases: o.bases } : {}) });
  if (t === null) return null;
  if (typeof t === 'string') healBase(Number(t.slice(1)), n); else heal(t, n);
  return t;
};
const mayWeak = (c, cands, prompt = 'You may give a Weakness token to a unit', n = 1) => { const t = pick(c, prompt, cands, { may: true, hint: 'foe' }); if (t !== null) giveWeak(t, n); return t; };

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
// Asajj Ventress, No Time for Regret: for this attack Raid and Restore trade places (their values swap)
const swapRaid = u => { const k = kwOf(u), r = k.raid || 0, s = k.restore || 0; return { raid: s - r, restore: r - s }; };
const asajj = c => attackWith(c.p, { kwFn: u => swapRaid(u), prompt: 'Attack with a unit (for this attack its Raid becomes Restore and its Restore becomes Raid)' });
A.HMW_001 = {
  lead: { action: [{ label: 'Attack with a unit; for this attack, replace its Raid with Restore, or vice versa', cost: { exh: 1 }, can: c => mine(c).some(u => canAttackU(u)), run: asajj }] },
  unit: { action: [{ label: 'Attack with a unit; for this attack, replace its Raid with Restore, or vice versa', cost: {}, can: c => mine(c).some(u => canAttackU(u)), run: asajj }] },
};
// Maz Kanata, Eclectic Pirate Queen
const fringeOrUW = u => unitCard(u) && (hasTrait(u, 'Fringe') || hasTrait(u, 'Underworld'));
const maz = c => { const u = playFromHand(c.p, { filter: fringeOrUW, reduce: 1, prompt: 'Play a Fringe or Underworld unit (it costs 1 less; it gets a Weakness token)' }); if (u !== null && isUnit(u)) giveWeak(u); };
const mazCan = c => P(c.p).hand.some(u => fringeOrUW(u) && canPlay(c.p, u, { reduce: 1 }));
A.HMW_002 = {
  lead: { action: [{ label: 'Play a Fringe or Underworld unit from your hand (it costs 1 less); give it a Weakness token', cost: { exh: 1 }, can: mazCan, run: maz }] },
  unit: { action: [{ label: 'Play a Fringe or Underworld unit from your hand (it costs 1 less); give it a Weakness token', cost: {}, can: mazCan, run: maz }] },
};
// Doctor Hemlock, Emotion Has No Place Here
A.HMW_003 = {
  lead: { action: [{ label: 'Give a Weakness token to a unit without one', cost: { res: 1, exh: 1 }, can: () => all().some(u => !card(u).wk), run: c => { const t = pick(c, 'Give a Weakness token to a unit without a Weakness token on it', all().filter(u => !card(u).wk), { hint: 'foe' }); if (t !== null) giveWeak(t); } }] },
  unit: { attack: c => { mayWeak(c, all()); } },
};
// Grand Moff Tarkin // The Death Star: ignore the aspect penalties of Fortify upgrades; deployed (a space unit), may defeat a
// base with 10 or less remaining HP when the regroup phase starts (that player loses, as a base with no HP left)
const tarkinNoPen = (s, p, u) => ctrlOf(s) === p && data(u).t === 'upgrade' && !!printedKw(card(u).id).fortify;
A.HMW_004 = {
  lead: { noPenalty: tarkinNoPen },
  unit: {
    noPenalty: tarkinNoPen,
    when: [{ ev: 'regroupStart', if: () => players().some(q => baseLeft(q) <= 10), run: c => {
      const qs = players().filter(q => baseLeft(q) <= 10);
      const v = choose(c.p, 'The Death Star: you may defeat a base with 10 or less remaining HP', [...qs.map(q => [String(q), q === c.p ? 'Your base' : `${seatName(q)}'s base`]), ['none', 'No']]).slice(1);
      if (v === 'none') return;
      const q = Number(v);
      say(`The Death Star defeats ${seatName(q)}'s base`);
      card(P(q).base).d = baseHp(q); sweep();
    } }],
  },
};
// Jar Jar Binks, Bombad General
const jarjar = c => {
  const t = pick(c, 'Deal 1 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 1);
  healUnitOrBase(c, 1, [], { prompt: 'Heal 1 damage from a base' });
};
A.HMW_005 = {
  lead: { action: [{ label: 'If you gave a token upgrade to a unit this phase, deal 1 damage to a unit and heal 1 damage from a base', cost: { res: 1, exh: 1 }, run: c => { if (tokensGivenThisPhase(c.p) > 0) jarjar(c); } }] },
  unit: { attack: c => { if (tokensGivenThisPhase(c.p) > 0 && yn(c.p, 'Jar Jar Binks: deal 1 damage to a unit and heal 1 damage from a base?', { src: c.me })) jarjar(c); } },
};
// Omega, Close Your Eyes and Focus: "Heroic" units are Heroism units (as Forceteki reads it)
const heroic = u => hasAspect(u, 'Heroism');
A.HMW_006 = {
  lead: { action: [{ label: 'Attack with a Heroism unit; it gains Grit for this attack', cost: { res: 1, exh: 1 }, can: c => mine(c).some(u => heroic(u) && canAttackU(u)), run: c => attackWith(c.p, { filter: heroic, kw: { grit: true }, prompt: 'Attack with a Heroism unit (it gains Grit for this attack)' }) }] },
  unit: { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) && heroic(u) ? { kw: { grit: true } } : null) },
};
// Darth Vader, Might of the Empire
A.HMW_007 = {
  lead: { stat: (s, u) => (ctrlOf(u) === ctrlOf(s) && costOfCard(u) >= 3 ? { kw: { raid: 1 } } : null) },
  unit: { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) && costOfCard(u) >= 3 ? { kw: { raid: 1 } } : null) },
};
// General Grievous, Separatist Warlord
A.HMW_008 = {
  lead: { action: [{ label: 'Play 2 units from your hand, one at a time', cost: { exh: 1 }, can: c => P(c.p).hand.some(u => unitCard(u) && canPlay(c.p, u)), run: c => {
    for (let k = 0; k < 2; k++) if (playFromHand(c.p, { filter: unitCard, may: k > 0, prompt: `Play a unit from your hand (${k + 1} of 2)` }) === null) break;
  } }] },
  unit: { stat: (s, u) => (u === s && opponents(ctrlOf(s)).some(q => units(ctrlOf(s)).length > units(q).length) ? { p: 3 } : null) },
};
// Chewbacca, Relentless Rebel
const chewie = c => attackWith(c.p, { any: true, noBase: true, prompt: 'Attack with a unit, even if it\'s exhausted (it can\'t attack bases)' });
A.HMW_009 = {
  lead: { action: [{ label: 'Attack with a unit, even if it\'s exhausted; it can\'t attack bases', cost: { res: 2, exh: 1 }, can: c => mine(c).length > 0, run: chewie }] },
  unit: { action: [{ label: 'Attack with a unit, even if it\'s exhausted; it can\'t attack bases', cost: { round: 1 }, can: c => mine(c).length > 0, run: chewie }] },
};
// Tarfful, Fighting From the Shadowlands (unit side: Sentinel from the card data)
A.HMW_010 = {
  lead: { action: [{ label: 'Create a Beast token', cost: { res: 2, exh: 1, discard: 1 }, run: c => beasts(c.p, 1) }] },
  unit: { attack: c => { if (canPayN(c.p) >= 1 && yn(c.p, 'Tarfful: pay 1 to create a Beast token?', { src: c.me })) { pay(c.p, 1); beasts(c.p, 1); } } },
};
// Darth Sidious, There is no Mercy: 4 or more damage dealt by c.p to one unit or base
const sidiousHit = (c, avoid) => { const t = pickUnitOrBase(c.p, 'Deal 1 damage to a different unit or base', all().filter(u => u !== avoid), { hint: 'foe' }); if (t !== null && t !== `b${avoid}`) hitAny(t, 1, c.p); };
const sidiousWhen = (lead) => [
  { ev: 'unitDamaged', if: c => c.ev.by === c.p && c.ev.n >= 4 && (!lead || (atHome(c.me) && !card(c.me).x)), may: lead ? 'exhaust Darth Sidious to deal 1 damage to a different unit or base' : 'deal 1 damage to a different unit or base', run: c => { if (lead) exhaust(c.me); sidiousHit(c, c.ev.u); } },
  { ev: 'baseDamage', if: c => c.ev.by === c.p && c.ev.n >= 4 && (!lead || (atHome(c.me) && !card(c.me).x)), may: lead ? 'exhaust Darth Sidious to deal 1 damage to a different unit or base' : 'deal 1 damage to a different unit or base', run: c => {
    if (lead) exhaust(c.me);
    const t = pickUnitOrBase(c.p, 'Deal 1 damage to a different unit or base', all(), { hint: 'foe', bases: players().filter(q => q !== c.ev.p) });
    if (t !== null) hitAny(t, 1, c.p);
  } },
];
A.HMW_011 = { lead: { when: sidiousWhen(true) }, unit: { when: sidiousWhen(false) } };
// Poggle the Lesser, Let the Executions Begin
const poggle = (c, may) => { const t = pick(c, `${may ? 'You may ready' : 'Ready'} a friendly Creature unit (and deal 1 damage to it)`, mine(c).filter(u => hasTrait(u, 'Creature')), { may, hint: 'ally' }); if (t === null) return; ready(t); damage(t, 1); };
A.HMW_012 = {
  lead: { action: [{ label: 'Ready a friendly Creature unit and deal 1 damage to it', cost: { res: 1, exh: 1 }, can: c => mine(c).some(u => hasTrait(u, 'Creature')), run: c => poggle(c, false) }] },
  unit: { deployed: c => beasts(c.p, 1), attack: c => poggle(c, true) },
};
// Cham Syndulla, Hammer of Ryloth: non-combat damage to a friendly unit or base
const chamHit = c => { const t = pickUnitOrBase(c.p, 'Deal 1 damage to an enemy unit or base', foes(c), { hint: 'foe', bases: opponents(c.p) }); if (t !== null) hitAny(t, 1, c.p); };
const chamWhen = lead => {
  const ok = c => !lead || (atHome(c.me) && !card(c.me).x);
  const may = lead ? 'exhaust Cham Syndulla to deal 1 damage to an enemy unit or base' : 'deal 1 damage to an enemy unit or base';
  const run = c => { if (lead) exhaust(c.me); chamHit(c); };
  return [
    { ev: 'unitDamaged', if: c => !c.ev.combat && c.ev.ctrl === c.p && c.ev.n > 0 && ok(c), may, run },
    { ev: 'baseDamage', if: c => !c.ev.combat && c.ev.p === c.p && c.ev.n > 0 && ok(c), may, run },
  ];
};
A.HMW_013 = { lead: { when: chamWhen(true) }, unit: { when: chamWhen(false) } };
// Wicket, Few Greater Battles to Fight
A.HMW_014 = {
  lead: { when: [{ ev: 'attackBegins', if: c => ctrlOf(c.ev.u) === c.p && c.ev.t !== 'base' && isUnit(c.ev.t) && costOfCard(c.ev.t) > costOfCard(c.ev.u) && atHome(c.me) && !card(c.me).x, may: 'exhaust Wicket to draw a card', run: c => { exhaust(c.me); draw(c.p, 1); } }] },
  unit: { attack: c => { if (mine(c).some(u => costOfCard(u) <= 3)) draw(c.p, 1); } },
};
// Bossk, Cruel Hunter
A.HMW_015 = {
  lead: { action: [{ label: 'Heal 1 damage from a damaged enemy unit and give a Weakness token to it', cost: { exh: 1 }, can: c => foes(c).some(isDamaged), run: c => { const t = pick(c, 'Heal 1 damage from a damaged enemy unit and give a Weakness token to it', foes(c).filter(isDamaged), { hint: 'foe' }); if (t === null) return; heal(t, 1); giveWeak(t); } }] },
  unit: { attack: c => { const t = pick(c, 'You may deal 2 damage to a unit with a token upgrade on it', all().filter(hasTokenUp), { may: true, hint: 'foe' }); if (t !== null) damage(t, 2); } },
};
// Maul, Old Master: the unit is defeated right after it is played (its When Played abilities resolve after that, as it
// is out of play: here they resolve as it enters, then it is defeated)
A.HMW_016 = {
  lead: { action: [{ label: 'Play a unit from your hand (it costs 1 less), then defeat it', cost: { exh: 1 }, can: c => P(c.p).hand.some(u => unitCard(u) && canPlay(c.p, u, { reduce: 1 })), run: c => {
    const u = playFromHand(c.p, { filter: unitCard, reduce: 1, prompt: 'Play a unit from your hand (it costs 1 less; then it is defeated)' });
    if (u !== null && isUnit(u)) defeat(u);
  } }] },
  unit: { deployed: c => {
    const back = P(c.p).disc.filter(u => unitCard(u) && ph().defeated.some(d => d.u === u) && canPlay(c.p, u, { reduce: 5 }));
    const u = pick(c, 'You may play a unit that was defeated this phase from your discard pile (it costs 5 less)', back, { may: true, hint: 'best' });
    if (u !== null) playCard(c.p, u, { reduce: 5 });
  } },
};
// Osha, Haunted by Her Past: a Villainy unit from your resources (paid with them, as Plot), ignoring its Villainy penalty
const villRes = p => P(p).res.filter(u => unitCard(u) && hasAspect(u, 'Villainy') && canPlay(p, u, { fromRes: 1, ignoreAsp: ['Villainy'] }));
const osha = c => {
  const u = pick(c, 'Play a Villainy unit from your resources (ignoring its Villainy aspect penalties)', villRes(c.p), { hint: 'best' });
  if (u === null) return;
  playCard(c.p, u, { fromRes: 1, ignoreAsp: ['Villainy'] });
  const r = pick(c, 'You may resource a card from your hand', P(c.p).hand, { may: true, hint: 'worst' });
  if (r !== null) { addResource(c.p, r); say(`${seatName(c.p)} resources a card from their hand`); }
};
A.HMW_017 = {
  lead: { action: [{ label: 'If a friendly Heroism unit was defeated this phase, play a Villainy unit from your resources', cost: { exh: 1 }, can: c => villRes(c.p).length > 0, run: c => { if (ph().defeated.some(d => d.ctrl === c.p && ((CARDS[d.id] || {}).asp || []).includes('Heroism'))) osha(c); } }] },
  unit: { action: [{ label: 'Play a Villainy unit from your resources (ignoring its Villainy aspect penalties)', cost: {}, can: c => villRes(c.p).length > 0, run: osha }] },
};
// The Warrior, Deft Duelist (unit side: Ambush, Raid 1 from the card data)
const pow3 = u => unitCard(u) && (data(u).p || 0) <= 3;
A.HMW_018 = { lead: { action: [{ label: 'Play a unit with 3 or less power from your hand; it gains Ambush for this phase', cost: { res: 1, exh: 1 }, can: c => P(c.p).hand.some(u => pow3(u) && canPlay(c.p, u)), run: c => playFromHand(c.p, { filter: pow3, fx: [{ k: 'kw', kw: { ambush: true }, until: 'phase' }], prompt: 'Play a unit with 3 or less power (it gains Ambush for this phase)' }) }] }, unit: {} };
