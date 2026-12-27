/**
 * cards-hmw-1.js — Homeworlds HMW_001–090 (see cards-hmw.js): the leaders, the bases (no text: no entry) and cards 035–090.
 * Keywords only: Mae, Imperial Venator, Wookiee Protector, Yanna, Territorial Mudhorn; no text: Nala Se, Coastal
 * Catamarans. The Warrior's unit side is keywords only (Ambush, Raid 1).
 */
import {
  G, card, data, nameOf, ctrlOf, P, say, isLeader, isUnit, units, hasTrait, hasAspect, costOfCard, power, remaining, isDamaged,
  isUpgraded, kwOf, yn, choose, num, moveTo, draw, topCards, addResource, damage, damageBase, healBase, heal, giveShield, giveWeak,
  hasTokenUp, tokensGivenThisPhase, beasts, baseUpgrades, exhaust, ready, defeat, takeControl, arenaOf, ph, seatName, baseLeft,
  baseHp, atHome, opponents, players, printedKw, leaderCards, putOnBottom, sweep, discardFromHand, CARDS, moveArena, upgradesOn,
  defeatUpgrade, giveExp, giveAdv, pickPlayer, pickUnit, DELAYED, addFx, baseDmg, resources,
} from './core.js';
import { attackWith, playCard, canPlay, canPayN, pay, funds } from './rules.js';
import {
  A, E, foes, mine, all, stFx, kwFx, pick, nonLeader, ground, atkNow, peek, pickUnitOrBase, hitAny, playFromHand, searchTop,
  bottomRandom, host, pickOpp, defender, canAttackU,
} from './cards.js';

const unitCard = (st, u) => data(st, u).t === 'unit';
const others = (st, c) => mine(st, c).filter(u => u !== c.me);
const resourceTop = (st, p, o = {}) => { const top = topCards(st, p, 1)[0]; if (top === undefined) return null; addResource(st, p, top, o); say(st, `${seatName(st, p)} resources the top card of their deck`); return top; };
/** Heal n from a unit or base the player chooses (cands: units; bases: every base). */
const healUnitOrBase = (st, c, n, cands, o = {}) => {
  const t = pickUnitOrBase(st, c.p, o.prompt || `${o.may ? 'You may heal' : 'Heal'} ${n} damage from a unit or base`, cands, { may: !!o.may, hint: 'heal', ...(o.bases ? { bases: o.bases } : {}) });
  if (t === null) return null;
  if (typeof t === 'string') healBase(st, Number(t.slice(1)), n); else heal(st, t, n);
  return t;
};
const mayWeak = (st, c, cands, prompt = 'You may give a Weakness token to a unit', n = 1) => { const t = pick(st, c, prompt, cands, { may: true, hint: 'foe' }); if (t !== null) giveWeak(st, t, n); return t; };

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
// Asajj Ventress, No Time for Regret: the player picks the attacker, then which way the replacement goes (Forceteki
// asks it even when the unit has neither keyword yet); for this attack the one keyword's value moves to the other
const asajj = (st, c) => {
  let dir = null;
  attackWith(st, c.p, {
    before: () => { dir = choose(st, c.p, 'For this attack, replace', [['raid', 'Raid with Restore'], ['restore', 'Restore with Raid']]).slice(1); say(st, `${seatName(st, c.p)} replaces ${dir === 'raid' ? 'Raid with Restore' : 'Restore with Raid'} for this attack`); },
    kwFn: u => { if (dir === null) return {}; const k = kwOf(st, u), r = k.raid || 0, s = k.restore || 0; return dir === 'raid' ? { raid: -r, restore: r } : { restore: -s, raid: s }; },
    prompt: 'Attack with a unit (for this attack, replace its Raid with Restore, or vice versa)',
  });
};
A.HMW_001 = {
  lead: { action: [{ label: 'Attack with a unit; for this attack, replace its Raid with Restore, or vice versa', cost: { exh: 1 }, can: (st, c) => mine(st, c).some(u => canAttackU(st, u)), run: asajj }] },
  unit: { action: [{ label: 'Attack with a unit; for this attack, replace its Raid with Restore, or vice versa', cost: {}, can: (st, c) => mine(st, c).some(u => canAttackU(st, u)), run: asajj }] },
};
// Maz Kanata, Eclectic Pirate Queen
const fringeOrUW = (st, u) => unitCard(st, u) && (hasTrait(st, u, 'Fringe') || hasTrait(st, u, 'Underworld'));
const maz = (st, c) => { const u = playFromHand(st, c.p, { filter: x => fringeOrUW(st, x), reduce: 1, prompt: 'Play a Fringe or Underworld unit (it costs 1 less; it gets a Weakness token)' }); if (u !== null && isUnit(st, u)) giveWeak(st, u); };
const mazCan = (st, c) => P(st, c.p).hand.some(u => fringeOrUW(st, u) && canPlay(st, c.p, u, { reduce: 1 }));
A.HMW_002 = {
  lead: { action: [{ label: 'Play a Fringe or Underworld unit from your hand (it costs 1 less); give it a Weakness token', cost: { exh: 1 }, can: mazCan, run: maz }] },
  unit: { action: [{ label: 'Play a Fringe or Underworld unit from your hand (it costs 1 less); give it a Weakness token', cost: {}, can: mazCan, run: maz }] },
};
// Doctor Hemlock, Emotion Has No Place Here
A.HMW_003 = {
  lead: { action: [{ label: 'Give a Weakness token to a unit without one', cost: { res: 1, exh: 1 }, can: st => all(st).some(u => !card(st, u).wk), run: (st, c) => { const t = pick(st, c, 'Give a Weakness token to a unit without a Weakness token on it', all(st).filter(u => !card(st, u).wk), { hint: 'foe' }); if (t !== null) giveWeak(st, t); } }] },
  unit: { attack: (st, c) => { mayWeak(st, c, all(st)); } },
};
// Grand Moff Tarkin // The Death Star: ignore the aspect penalties of Fortify upgrades; deployed (a space unit), may defeat a
// base with 10 or less remaining HP when the regroup phase starts (that player loses, as a base with no HP left)
const tarkinNoPen = (st, s, p, u) => ctrlOf(st, s) === p && data(st, u).t === 'upgrade' && !!printedKw(card(st, u).id).fortify;
A.HMW_004 = {
  lead: { noPenalty: tarkinNoPen },
  unit: {
    noPenalty: tarkinNoPen,
    when: [{ ev: 'regroupStart', if: st => players(st).some(q => baseLeft(st, q) <= 10), run: (st, c) => {
      const qs = players(st).filter(q => baseLeft(st, q) <= 10);
      const v = choose(st, c.p, 'The Death Star: you may defeat a base with 10 or less remaining HP', [...qs.map(q => [String(q), q === c.p ? 'Your base' : `${seatName(st, q)}'s base`]), ['none', 'No']]).slice(1);
      if (v === 'none') return;
      const q = Number(v);
      say(st, `The Death Star defeats ${seatName(st, q)}'s base`);
      card(st, P(st, q).base).d = baseHp(st, q); sweep(st);
    } }],
  },
};
// Jar Jar Binks, Bombad General
const jarjar = (st, c) => {
  const t = pick(st, c, 'Deal 1 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 1);
  healUnitOrBase(st, c, 1, [], { prompt: 'Heal 1 damage from a base' });
};
A.HMW_005 = {
  lead: { action: [{ label: 'If you gave a token upgrade to a unit this phase, deal 1 damage to a unit and heal 1 damage from a base', cost: { res: 1, exh: 1 }, run: (st, c) => { if (tokensGivenThisPhase(st, c.p) > 0) jarjar(st, c); } }] },
  unit: { attack: (st, c) => { if (tokensGivenThisPhase(st, c.p) > 0 && yn(st, c.p, 'Jar Jar Binks: deal 1 damage to a unit and heal 1 damage from a base?', { src: c.me })) jarjar(st, c); } },
};
// Omega, Close Your Eyes and Focus: "Heroic" units are Heroism units (as Forceteki reads it)
const heroic = (st, u) => hasAspect(st, u, 'Heroism');
A.HMW_006 = {
  lead: { action: [{ label: 'Attack with a Heroism unit; it gains Grit for this attack', cost: { res: 1, exh: 1 }, can: (st, c) => mine(st, c).some(u => heroic(st, u) && canAttackU(st, u)), run: (st, c) => attackWith(st, c.p, { filter: x => heroic(st, x), kw: { grit: true }, prompt: 'Attack with a Heroism unit (it gains Grit for this attack)' }) }] },
  unit: { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && heroic(st, u) ? { kw: { grit: true } } : null) },
};
// Darth Vader, Might of the Empire
A.HMW_007 = {
  lead: { stat: (st, s, u) => (ctrlOf(st, u) === ctrlOf(st, s) && costOfCard(st, u) >= 3 ? { kw: { raid: 1 } } : null) },
  unit: { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && costOfCard(st, u) >= 3 ? { kw: { raid: 1 } } : null) },
};
// General Grievous, Separatist Warlord
A.HMW_008 = {
  lead: { action: [{ label: 'Play 2 units from your hand, one at a time', cost: { exh: 1 }, can: (st, c) => P(st, c.p).hand.some(u => unitCard(st, u) && canPlay(st, c.p, u)), run: (st, c) => {
    for (let k = 0; k < 2; k++) if (playFromHand(st, c.p, { filter: x => unitCard(st, x), may: k > 0, prompt: `Play a unit from your hand (${k + 1} of 2)` }) === null) break;
  } }] },
  unit: { stat: (st, s, u) => (u === s && opponents(st, ctrlOf(st, s)).some(q => units(st, ctrlOf(st, s)).length > units(st, q).length) ? { p: 3 } : null) },
};
// Chewbacca, Relentless Rebel
const chewie = (st, c) => attackWith(st, c.p, { any: true, noBase: true, prompt: 'Attack with a unit, even if it\'s exhausted (it can\'t attack bases)' });
A.HMW_009 = {
  lead: { action: [{ label: 'Attack with a unit, even if it\'s exhausted; it can\'t attack bases', cost: { res: 2, exh: 1 }, can: (st, c) => mine(st, c).length > 0, run: chewie }] },
  unit: { action: [{ label: 'Attack with a unit, even if it\'s exhausted; it can\'t attack bases', cost: { round: 1 }, can: (st, c) => mine(st, c).length > 0, run: chewie }] },
};
// Tarfful, Fighting From the Shadowlands (unit side: Sentinel from the card data)
A.HMW_010 = {
  lead: { action: [{ label: 'Create a Beast token', cost: { res: 2, exh: 1, discard: 1 }, run: (st, c) => beasts(st, c.p, 1) }] },
  unit: { attack: (st, c) => { if (canPayN(st, c.p) >= 1 && yn(st, c.p, 'Tarfful: pay 1 to create a Beast token?', { src: c.me })) { pay(st, c.p, 1); beasts(st, c.p, 1); } } },
};
// Darth Sidious, There is no Mercy: 4 or more damage dealt by c.p to one unit or base
const sidiousHit = (st, c, avoid) => { const t = pickUnitOrBase(st, c.p, 'Deal 1 damage to a different unit or base', all(st).filter(u => u !== avoid), { hint: 'foe' }); if (t !== null && t !== `b${avoid}`) hitAny(st, t, 1, c.p); };
const sidiousWhen = (lead) => [
  { ev: 'unitDamaged', if: (st, c) => c.ev.by === c.p && c.ev.n >= 4 && (!lead || (atHome(st, c.me) && !card(st, c.me).x)), may: lead ? 'exhaust Darth Sidious to deal 1 damage to a different unit or base' : 'deal 1 damage to a different unit or base', run: (st, c) => { if (lead) exhaust(st, c.me); sidiousHit(st, c, c.ev.u); } },
  { ev: 'baseDamage', if: (st, c) => c.ev.by === c.p && c.ev.n >= 4 && (!lead || (atHome(st, c.me) && !card(st, c.me).x)), may: lead ? 'exhaust Darth Sidious to deal 1 damage to a different unit or base' : 'deal 1 damage to a different unit or base', run: (st, c) => {
    if (lead) exhaust(st, c.me);
    const t = pickUnitOrBase(st, c.p, 'Deal 1 damage to a different unit or base', all(st), { hint: 'foe', bases: players(st).filter(q => q !== c.ev.p) });
    if (t !== null) hitAny(st, t, 1, c.p);
  } },
];
A.HMW_011 = { lead: { when: sidiousWhen(true) }, unit: { when: sidiousWhen(false) } };
// Poggle the Lesser, Let the Executions Begin
const poggle = (st, c, may) => { const t = pick(st, c, `${may ? 'You may ready' : 'Ready'} a friendly Creature unit (and deal 1 damage to it)`, mine(st, c).filter(u => hasTrait(st, u, 'Creature')), { may, hint: 'ally' }); if (t === null) return; ready(st, t); damage(st, t, 1); };
A.HMW_012 = {
  lead: { action: [{ label: 'Ready a friendly Creature unit and deal 1 damage to it', cost: { res: 1, exh: 1 }, can: (st, c) => mine(st, c).some(u => hasTrait(st, u, 'Creature')), run: (st, c) => poggle(st, c, false) }] },
  unit: { deployed: (st, c) => beasts(st, c.p, 1), attack: (st, c) => poggle(st, c, true) },
};
// Cham Syndulla, Hammer of Ryloth: non-combat damage to a friendly unit or base
const chamHit = (st, c) => { const t = pickUnitOrBase(st, c.p, 'Deal 1 damage to an enemy unit or base', foes(st, c), { hint: 'foe', bases: opponents(st, c.p) }); if (t !== null) hitAny(st, t, 1, c.p); };
const chamWhen = lead => {
  const ok = (st, c) => !lead || (atHome(st, c.me) && !card(st, c.me).x);
  const may = lead ? 'exhaust Cham Syndulla to deal 1 damage to an enemy unit or base' : 'deal 1 damage to an enemy unit or base';
  const run = (st, c) => { if (lead) exhaust(st, c.me); chamHit(st, c); };
  return [
    { ev: 'unitDamaged', if: (st, c) => !c.ev.combat && c.ev.ctrl === c.p && c.ev.n > 0 && ok(st, c), may, run },
    { ev: 'baseDamage', if: (st, c) => !c.ev.combat && c.ev.p === c.p && c.ev.n > 0 && ok(st, c), may, run },
  ];
};
A.HMW_013 = { lead: { when: chamWhen(true) }, unit: { when: chamWhen(false) } };
// Wicket, Few Greater Battles to Fight
A.HMW_014 = {
  lead: { when: [{ ev: 'attackBegins', if: (st, c) => ctrlOf(st, c.ev.u) === c.p && c.ev.t !== 'base' && isUnit(st, c.ev.t) && costOfCard(st, c.ev.t) > costOfCard(st, c.ev.u) && atHome(st, c.me) && !card(st, c.me).x, may: 'exhaust Wicket to draw a card', run: (st, c) => { exhaust(st, c.me); draw(st, c.p, 1); } }] },
  unit: { attack: (st, c) => { if (mine(st, c).some(u => costOfCard(st, u) <= 3)) draw(st, c.p, 1); } },
};
// Bossk, Cruel Hunter
A.HMW_015 = {
  lead: { action: [{ label: 'Heal 1 damage from a damaged enemy unit and give a Weakness token to it', cost: { exh: 1 }, can: (st, c) => foes(st, c).some(x => isDamaged(st, x)), run: (st, c) => { const t = pick(st, c, 'Heal 1 damage from a damaged enemy unit and give a Weakness token to it', foes(st, c).filter(x => isDamaged(st, x)), { hint: 'foe' }); if (t === null) return; heal(st, t, 1); giveWeak(st, t); } }] },
  unit: { attack: (st, c) => { const t = pick(st, c, 'You may deal 2 damage to a unit with a token upgrade on it', all(st).filter(x => hasTokenUp(st, x)), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 2); } },
};
// Maul, Old Master: the unit is defeated right after it is played (its When Played abilities resolve after that, as it
// is out of play: here they resolve as it enters, then it is defeated)
A.HMW_016 = {
  lead: { action: [{ label: 'Play a unit from your hand (it costs 1 less), then defeat it', cost: { exh: 1 }, can: (st, c) => P(st, c.p).hand.some(u => unitCard(st, u) && canPlay(st, c.p, u, { reduce: 1 })), run: (st, c) => {
    const u = playFromHand(st, c.p, { filter: x => unitCard(st, x), reduce: 1, prompt: 'Play a unit from your hand (it costs 1 less; then it is defeated)' });
    if (u !== null && isUnit(st, u)) defeat(st, u);
  } }] },
  unit: { deployed: (st, c) => {
    const back = P(st, c.p).disc.filter(u => unitCard(st, u) && ph(st).defeated.some(d => d.u === u) && canPlay(st, c.p, u, { reduce: 5 }));
    const u = pick(st, c, 'You may play a unit that was defeated this phase from your discard pile (it costs 5 less)', back, { may: true, hint: 'best' });
    if (u !== null) playCard(st, c.p, u, { reduce: 5 });
  } },
};
// Osha, Haunted by Her Past: a Villainy unit from your resources (paid with them, as Plot), ignoring its Villainy penalty
const villRes = (st, p) => P(st, p).res.filter(u => unitCard(st, u) && hasAspect(st, u, 'Villainy') && canPlay(st, p, u, { fromRes: 1, ignoreAsp: ['Villainy'] }));
const osha = (st, c) => {
  const u = pick(st, c, 'Play a Villainy unit from your resources (ignoring its Villainy aspect penalties)', villRes(st, c.p), { hint: 'best' });
  if (u === null) return;
  playCard(st, c.p, u, { fromRes: 1, ignoreAsp: ['Villainy'] });
  const r = pick(st, c, 'You may resource a card from your hand', P(st, c.p).hand, { may: true, hint: 'worst' });
  if (r !== null) { addResource(st, c.p, r); say(st, `${seatName(st, c.p)} resources a card from their hand`); }
};
A.HMW_017 = {
  lead: { action: [{ label: 'If a friendly Heroism unit was defeated this phase, play a Villainy unit from your resources', cost: { exh: 1 }, can: (st, c) => villRes(st, c.p).length > 0, run: (st, c) => { if (ph(st).defeated.some(d => d.ctrl === c.p && ((CARDS[d.id] || {}).asp || []).includes('Heroism'))) osha(st, c); } }] },
  unit: { action: [{ label: 'Play a Villainy unit from your resources (ignoring its Villainy aspect penalties)', cost: {}, can: (st, c) => villRes(st, c.p).length > 0, run: osha }] },
};
// The Warrior, Deft Duelist (unit side: Ambush, Raid 1 from the card data)
const pow3 = (st, u) => unitCard(st, u) && (data(st, u).p || 0) <= 3;
A.HMW_018 = { lead: { action: [{ label: 'Play a unit with 3 or less power from your hand; it gains Ambush for this phase', cost: { res: 1, exh: 1 }, can: (st, c) => P(st, c.p).hand.some(u => pow3(st, u) && canPlay(st, c.p, u)), run: (st, c) => playFromHand(st, c.p, { filter: x => pow3(st, x), fx: [{ k: 'kw', kw: { ambush: true }, until: 'phase' }], prompt: 'Play a unit with 3 or less power (it gains Ambush for this phase)' }) }] }, unit: {} };

// ---------------------------------------------------------------------------------------------
// Multi-aspect cards
// ---------------------------------------------------------------------------------------------
// Hunter, Everyone Get to Cover!: choose two (the same one may be chosen twice)
A.HMW_035 = { played: (st, c) => {
  for (let k = 0; k < 2; k++) {
    const v = choose(st, c.p, `Hunter: choose one (${k + 1} of 2)`, [['shield', 'Give a Shield token to a unit'], ['attack', 'Attack with a unit, even if it\'s exhausted (it can\'t attack bases)']]).slice(1);
    say(st, `${seatName(st, c.p)} chooses: ${v === 'shield' ? 'a Shield token' : 'an attack'}`);
    if (v === 'shield') { const t = pick(st, c, 'Give a Shield token to a unit', all(st), { hint: 'ally' }); if (t !== null) giveShield(st, t); }
    else attackWith(st, c.p, { any: true, noBase: true, prompt: 'Attack with a unit, even if it\'s exhausted (it can\'t attack bases)' });
  }
} };
// Kelnacca, Solitary Master (Restore 2: from the card data)
A.HMW_036 = { played: (st, c) => {
  const max = canPayN(st, c.p);
  if (max < 3 || !foes(st, c).length) return;
  const n = num(st, c.p, 'Kelnacca: pay how many resources? (every 3 paid: damage equal to his power to an enemy unit)', 0, max);
  if (!n) return;
  pay(st, c.p, n); say(st, `${seatName(st, c.p)} pays ${n}`);
  for (let k = 0; k < Math.floor(n / 3); k++) { const t = pick(st, c, `Deal ${power(st, c.me)} damage to an enemy unit`, foes(st, c), { hint: 'foe' }); if (t !== null) damage(st, t, power(st, c.me)); }
} };
// Bacta Tank (Fortify)
A.HMW_037 = {
  played: (st, c) => {
    const t = pick(st, c, 'Heal up to 3 damage from a non-Vehicle unit', all(st).filter(u => !hasTrait(st, u, 'Vehicle') && isDamaged(st, u)), { may: true, hint: 'heal' });
    if (t === null) return;
    const n = card(st, t).d === 1 ? 1 : num(st, c.p, `Heal how much damage from ${nameOf(st, t)}?`, 0, Math.min(3, card(st, t).d));
    if (n) heal(st, t, n);
  },
  action: [{ label: 'Defeat Bacta Tank: put a non-Vehicle unit from your discard pile on top of your deck', cost: { defeatThis: 1 }, can: (st, c) => P(st, c.p).disc.some(u => unitCard(st, u) && !hasTrait(st, u, 'Vehicle')), run: (st, c) => {
    const u = pick(st, c, 'Put a non-Vehicle unit from your discard pile on top of your deck', P(st, c.p).disc.filter(x => unitCard(st, x) && !hasTrait(st, x, 'Vehicle')), { hint: 'best' });
    if (u !== null) { moveTo(st, u, 'deck'); say(st, `${seatName(st, c.p)} puts ${nameOf(st, u)} on top of their deck`); }
  } }],
};
// Bestial Bond
A.HMW_038 = { played: (st, c) => { const h = c.ev.host; if (h !== undefined && isUnit(st, h) && (hasTrait(st, h, 'Creature') || hasTrait(st, h, 'Force'))) beasts(st, c.p, 1); } };
// Mother Talzin, Pledged to the Sisterhood (Raid 1: from the card data)
A.HMW_039 = { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) ? { kw: { restore: 1 } } : null) };
// Talzin's Shuttle, Mysterious Arrival
A.HMW_040 = { played: (st, c) => { if (opponents(st, c.p).some(q => ph(st).played[q].length >= 2)) mayWeak(st, c, all(st), 'You may give 2 Weakness tokens to a unit', 2); } };
// Keeper of Skara Nal, Awoken
A.HMW_041 = { attack: (st, c) => {
  const keepers = P(st, c.p).hand.filter(u => nameOf(st, u) === 'Keeper of Skara Nal');
  if (keepers.length < 2 || !yn(st, c.p, 'Discard 2 cards named Keeper of Skara Nal (+15/+0 and Overwhelm for this attack)?', { src: c.me })) return;
  for (const u of keepers.slice(0, 2)) discardFromHand(st, c.p, u);
  stFx(st, c.me, 15, 0, 'attack'); kwFx(st, c.me, { overwhelm: true }, 'attack');
} };
// Dooku, Corruption Must Be Eradicated (Overwhelm: from the card data)
A.HMW_042 = { played: (st, c) => {
  const t = pick(st, c, 'You may ready another unit (heal damage from a base equal to its cost)', all(st).filter(u => u !== c.me && card(st, u).x), { may: true, hint: 'ally' });
  if (t === null) return;
  ready(st, t);
  healUnitOrBase(st, c, costOfCard(st, t), [], { prompt: `Heal ${costOfCard(st, t)} damage from a base` });
} };
// Darth Vader, Any Methods Necessary (Saboteur: from the card data)
A.HMW_043 = { played: (st, c) => {
  const got = searchTop(st, c.p, 8, (u, sel) => unitCard(st, u) && costOfCard(st, u) <= 4 && canPlay(st, c.p, u, { free: true }), 2, 'play');
  for (const u of got) { say(st, `${seatName(st, c.p)} reveals ${nameOf(st, u)}`); playCard(st, c.p, u, { free: true }); if (isUnit(st, u)) damage(st, u, 2); }
} };
// Ima-Gun Di, Holding out for Resupply
A.HMW_044 = { defeated: (st, c) => {
  if (!opponents(st, c.p).some(q => resources(st, q) > resources(st, c.p))) return;
  const r = pick(st, c, 'You may resource a card from your hand (then resource the top card of your deck)', P(st, c.p).hand, { may: true, hint: 'worst' });
  if (r === null) return;
  addResource(st, c.p, r); say(st, `${seatName(st, c.p)} resources a card from their hand`);
  resourceTop(st, c.p);
} };
// Logray, Bright Tree Shaman
A.HMW_045 = { when: [{ ev: 'unitDamaged', if: (st, c) => c.ev.u !== c.me && c.ev.ctrl === c.p && c.ev.n > 0 && costOfCard(st, c.ev.u) <= 3 && foes(st, c).length > 0, run: (st, c) => { const t = pick(st, c, 'You may deal 1 damage to an enemy unit', foes(st, c), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 1); } }] };
// Krrsantan, Santo
A.HMW_046 = { played: (st, c) => {
  const n = resources(st, c.p) - 3;
  if (n <= 0) return;
  const t = pick(st, c, `You may deal ${n} damage to a ground unit`, all(st).filter(x => ground(st, x)), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, n);
} };
// Eravana, Hauling Rathtars
A.HMW_047 = { attack: (st, c) => { beasts(st, c.p, 1, { ready: true }); } };
// Vernestra Rwoh, We Should Handle This Ourselves: the additional cost is paid as she is played (here, as her When Played
// begins); the chosen units' When Played abilities then resolve as hers
A.HMW_048 = { played: (st, c) => {
  const got = [];
  for (let k = 0; k < 2; k++) {
    const u = pick(st, c, `You may put a unit that costs 5 or less from your discard pile on the bottom of your deck (${k + 1} of up to 2; Vernestra gains its When Played)`, P(st, c.p).disc.filter(x => unitCard(st, x) && costOfCard(st, x) <= 5 && !got.includes(x)), { may: true, hint: 'best' });
    if (u === null) break;
    got.push(u); putOnBottom(st, u); say(st, `${seatName(st, c.p)} puts ${nameOf(st, u)} on the bottom of their deck`);
  }
  for (const u of got) { const f = (A[card(st, u).id] || {}).played; if (f && isUnit(st, c.me)) { say(st, `${nameOf(st, c.me)} uses ${nameOf(st, u)}'s When Played`); f(st, { me: c.me, p: c.p, ev: c.ev }); } }
} };
// Greater Sarlacc (Overwhelm: from the card data): rules.js prePay; each ready resource defeated makes it cost 3 less
A.HMW_049 = { prePay: {
  max: (st, p) => 2 * P(st, p).res.filter(r => !card(st, r).x).length,
  run: (st, p, u, cost) => {
    const ready0 = P(st, p).res.filter(r => !card(st, r).x);
    const kmax = Math.min(ready0.length, Math.ceil(cost / 3));
    if (!kmax) return 0;
    const kmin = Math.max(0, Math.ceil((cost - funds(st, p)) / 2));
    const k = kmin === kmax ? kmax : num(st, p, 'Greater Sarlacc: defeat how many ready resources you control (each: it costs 3 less)?', kmin, kmax);
    for (let i = 0; i < k; i++) { const r = pickUnit(st, p, 'Defeat a ready resource you control', P(st, p).res.filter(x => !card(st, x).x), { hint: 'res' }); if (r === null) break; moveTo(st, r, 'disc'); }
    if (k) say(st, `${seatName(st, p)} defeats ${k === 1 ? 'a ready resource' : `${k} ready resources`} (Greater Sarlacc costs ${3 * k} less)`);
    return 3 * k;
  },
} };
// Low Altitude Combat
E('HMW_050', (st, c) => {
  const s = pick(st, c, 'Move a space unit to the ground arena', all(st).filter(u => arenaOf(st, u) === 'space'), { hint: 'ally' });
  if (s === null) return;
  moveArena(st, s, 'ground'); say(st, `${nameOf(st, s)} moves to the ground arena`);
  if (mine(st, c).some(u => ground(st, u) && canAttackU(st, u))) attackWith(st, c.p, { filter: x => ground(st, x), p: 2, may: true, prompt: 'You may attack with a ground unit (+2/+0 for this attack)' });
});
// Third Sister, Cycle of Vengeance (Overwhelm: from the card data); each step only if the one before dealt damage
A.HMW_051 = { played: (st, c) => {
  let who = c.p;
  for (const n of [2, 3, 4]) {
    const t = pickUnit(st, who, `${n === 2 ? 'You may deal' : 'Third Sister: you may deal'} ${n} damage to a unit`, all(st), { may: true, hint: 'foe' });
    if (t === null) return;
    const q = ctrlOf(st, t);
    if (damage(st, t, n) === 0) return;   // "if you do": damage all prevented (a Shield token) ends the chain
    who = q;
  }
} };
// A'Koba, Restless Raider (Raid 1: from the card data)
A.HMW_052 = { played: (st, c) => { const t = pick(st, c, 'Give a unit +2/+0 for this phase', all(st), { hint: 'ally' }); if (t !== null) stFx(st, t, 2, 0); } };
// Fett's Firespray, Settling the Score: rules.js ambush reads ambushBases
A.HMW_053 = { ambushBases: true };
// Seismic Detonation: a delayed effect on the next regroup phase's start
DELAYED.hmw054 = { label: 'Seismic Detonation: 3 damage to each enemy unit in the chosen arena', run: (st, f) => { for (const u of opponents(st, f.p).flatMap(x => units(st, x)).filter(x => arenaOf(st, x) === f.arena)) damage(st, u, 3, { defer: true }); sweep(st); } };
E('HMW_054', (st, c) => {
  const v = choose(st, c.p, 'Choose an arena', [['ground', 'The ground arena'], ['space', 'The space arena']]).slice(1);
  addFx(st, { k: 'delayed', ev: 'regroupStart', p: c.p, name: 'hmw054', arena: v });
  say(st, `At the start of the next regroup phase, each enemy unit in the ${v} arena is dealt 3 damage`);
});
// Yoda, Trickster in Exile (Hidden: from the card data)
A.HMW_056 = { defeated: (st, c) => {
  if (card(st, c.me).z !== 'disc' || !yn(st, c.p, 'Yoda: put him from your discard pile on top of your deck (heal 2 damage from a base)?', { src: c.me })) return;
  moveTo(st, c.me, 'deck'); say(st, `${seatName(st, c.p)} puts Yoda on top of their deck`);
  healUnitOrBase(st, c, 2, [], { prompt: 'Heal 2 damage from a base' });
} };
// Boss Lyonie, Hypnotized: another token of the same kind on that unit
const lyonie = (st, c) => {
  const opts = all(st).filter(u => u !== c.me).flatMap(h => upgradesOn(st, h).filter(it => it.k !== 'up'));
  const seen = new Set(), list = opts.filter(it => !seen.has(it.v) && seen.add(it.v));
  if (!list.length) return;
  const v = choose(st, c.p, 'Boss Lyonie: you may choose a token upgrade on another unit (it gets another one)', [...list.map(it => [it.v, `${nameOf(st, it.u)}: ${it.label}`]), ['none', 'No']]).slice(1);
  const it = list.find(x => x.v === v);
  if (!it) return;
  ({ ex: (...a) => giveExp(st, ...a), sh: (...a) => giveShield(st, ...a), adv: (...a) => giveAdv(st, ...a), wk: (...a) => giveWeak(st, ...a) })[it.k](it.u, 1);
};
A.HMW_057 = { played: lyonie, attack: lyonie };
// Mysterious Disappearance: the card's player chooses the player
E('HMW_058', (st, c) => {
  const q = players(st).length === 1 ? c.p : pickPlayer(st, c.p, 'Choose a player (they choose a non-leader unit they control)');
  if (q === null || !units(st, q).some(x => nonLeader(st, x))) return;
  const t = pickUnit(st, q, 'Choose a non-leader unit you control', units(st, q).filter(x => nonLeader(st, x)), { hint: 'sac' });
  if (t === null) return;
  say(st, `${seatName(st, q)} chooses ${nameOf(st, t)}`);
  if (yn(st, c.p, `Defeat ${nameOf(st, t)} (${seatName(st, q)} creates a Beast token)?`) && defeat(st, t)) beasts(st, q, 1);
});
// Clone X Assassin
A.HMW_059 = { defeated: (st, c) => { mayWeak(st, c, all(st)); } };
// Vice Admiral Rampart, A New Era of Safety: core.js upgradeDefeated reads saveBaseUp
A.HMW_060 = { saveBaseUp: true };
// Director Krennic, The Work has Stalled
A.HMW_061 = { attack: (st, c) => { if (baseUpgrades(st, c.p).length) draw(st, c.p, 1); } };
// Nuvo Vindi, Blue Shadow Perfected
A.HMW_062 = {
  played: (st, c) => { mayWeak(st, c, all(st)); },
  when: [{ ev: 'unitDefeated', if: (st, c) => c.ev.ctrl !== c.p && c.ev.wk > 0 && card(st, c.me).nv !== G(st).round && all(st).length > 0, run: (st, c) => { if (mayWeak(st, c, all(st)) !== null) card(st, c.me).nv = G(st).round; } }],
};
// Rho Medical Shuttle
const rho = (st, c) => { healUnitOrBase(st, c, 1, all(st).filter(u => u !== c.me), { may: true, prompt: 'You may heal 1 damage from another unit or a base' }); };
A.HMW_063 = { played: rho, attack: rho };
// Scorch, Imperial Commando
A.HMW_064 = { attack: (st, c) => { const t = pick(st, c, 'You may deal 1 damage to an upgraded unit', all(st).filter(x => isUpgraded(st, x)), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 1); } };
// Clone of the Zillo Beast, Emperor's Experiment
A.HMW_065 = { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) ? { p: -2, h: -2 } : null), attack: (st, c) => { mayWeak(st, c, all(st)); } };
// Carrion Spike, Harbinger of Tyranny (Shielded: from the card data)
A.HMW_066 = { stat: (st, s, u) => { if (u !== s) return null; const n = baseUpgrades(st, ctrlOf(st, s)).length; return n ? { p: n, kw: { restore: n } } : null; } };
// The Great Progenitor, First of the Drengir
A.HMW_067 = { when: [{ ev: 'attackEnds', if: (st, c) => c.ev.u === c.me && isUnit(st, c.me), may: 'give a Weakness token to The Great Progenitor (a Beast token for each Weakness token on it)', run: (st, c) => {
  giveWeak(st, c.me);
  if (isUnit(st, c.me) && card(st, c.me).wk) beasts(st, c.p, card(st, c.me).wk);
} }] };
// Imperial Commandos
A.HMW_068 = { played: (st, c) => { const t = pick(st, c, 'You may defeat a non-leader unit with 4 or less power', all(st).filter(u => nonLeader(st, u) && power(st, u) <= 4), { may: true, hint: 'foe' }); if (t !== null) defeat(st, t); } };
// Dark Sanctum (Fortify): attached base gains "When the regroup phase starts: Draw a card and deal 2 damage to this base."
A.HMW_070 = { when: [{ ev: 'regroupStart', if: (st, c) => host(st, c.me) !== undefined, run: (st, c) => { draw(st, c.p, 1); damageBase(st, c.p, 2); } }] };
// Ravage: up to 3 Weakness tokens, one at a time, on any units (the same one again too)
E('HMW_071', (st, c) => {
  for (let k = 0; k < 3; k++) { const t = pick(st, c, `Give a Weakness token to a unit (${k + 1} of up to 3)`, all(st), { may: true, hint: 'foe' }); if (t === null) break; giveWeak(st, t); }
});
// Grand Army Marine
A.HMW_072 = { played: (st, c) => { const t = pick(st, c, 'Give a Shield token to a friendly Gungan unit', mine(st, c).filter(u => hasTrait(st, u, 'Gungan')), { hint: 'ally' }); if (t !== null) giveShield(st, t); } };
// Peppi Bow, Shaak Herder (Restore 1: from the card data)
A.HMW_073 = { stat: (st, s, u) => (u === s && isUpgraded(st, s) ? { p: 1, h: 1 } : null) };
// Yord Fandar, Devoutly Disciplined
A.HMW_074 = { stat: (st, s, u) => (u === s && players(st).some(q => baseDmg(st, q) >= 15) ? { kw: { sentinel: true } } : null) };
// Boss Nass, Otoh Gunga Boss
const nass = (st, c) => {
  const t = pick(st, c, 'You may defeat a Shield token on a friendly Gungan unit (create a Beast token with a Shield token)', mine(st, c).filter(u => hasTrait(st, u, 'Gungan') && card(st, u).sh > 0), { may: true, hint: 'sac' });
  if (t === null) return;
  defeatUpgrade(st, upgradesOn(st, t).find(it => it.k === 'sh'));
  const [b] = beasts(st, c.p, 1);
  if (b !== undefined) giveShield(st, b);
};
A.HMW_077 = { played: nass, attack: nass };
// Qui-Gon Jinn, We'll Handle This (Grit: from the card data)
A.HMW_078 = { played: (st, c) => {
  const atk = [...new Set(ph(st).attacks.filter(a => a.t === 'base' && (a.q === undefined ? ctrlOf(st, a.u) !== c.p : a.q === c.p)).map(a => a.u))].filter(u => isUnit(st, u) && ctrlOf(st, u) !== c.p);
  const t = pick(st, c, 'You may defeat a unit that attacked your base this phase', atk, { may: true, hint: 'foe' });
  if (t === null) return;
  const lead = isLeader(st, t);
  defeat(st, t);
  if (lead && isUnit(st, c.me)) defeat(st, c.me);
} };
// Radiant VII, Negotiating for Naboo
A.HMW_079 = { played: (st, c) => { if (yn(st, c.p, 'Radiant VII: deal 3 damage to it to give it a Shield token?', { src: c.me }) && damage(st, c.me, 3) > 0 && isUnit(st, c.me)) giveShield(st, c.me); } };
// Fambaa Shield Team
A.HMW_080 = { played: (st, c) => { for (const u of mine(st, c).filter(x => ground(st, x) && !card(st, x).sh)) giveShield(st, u); } };
// Alliance Shield Generator (Fortify): core.js damageBase reads basePrevent
A.HMW_081 = { basePrevent: (st, s, p, n) => {
  if (host(st, s) === undefined || ctrlOf(st, s) !== p || n < 5) return false;
  defeatUpgrade(st, { k: 'up', u: host(st, s), up: s }); draw(st, p, 1);
  return true;
} };
// Batcher, Loyal Hound (Restore 1: from the card data)
A.HMW_083 = { stat: (st, s, u) => { const a = atkNow(st); return u === s && a && (a.t === s || a.t2 === s) ? { p: 1 } : null; } };
// Gunga City Guard (Restore 1: from the card data): Shielded while you control another Gungan unit or a Naboo base
A.HMW_084 = { stat: (st, s, u) => (u === s && (units(st, ctrlOf(st, s)).some(x => x !== s && hasTrait(st, x, 'Gungan')) || hasTrait(st, P(st, ctrlOf(st, s)).base, 'Naboo')) ? { kw: { shielded: true } } : null) };
// Remote Scout
A.HMW_085 = { played: (st, c) => { searchTop(st, c.p, 8, u => data(st, u).t === 'upgrade', 1); } };
// N-1 Patroller
A.HMW_086 = { played: (st, c) => { const t = pick(st, c, 'You may defeat a non-leader unit with 1 or less remaining HP', all(st).filter(u => nonLeader(st, u) && remaining(st, u) <= 1), { may: true, hint: 'foe' }); if (t !== null) defeat(st, t); } };
// Venomous Wyyyshokk
A.HMW_087 = { defeated: (st, c) => { mayWeak(st, c, all(st).filter(x => isDamaged(st, x)), 'You may give a Weakness token to a damaged unit'); } };
// Numa, Still Fighting (Restore 1: from the card data): core.js damage reads lessDamage
A.HMW_088 = { lessDamage: (st, s, u, n) => (u === s ? Math.max(0, n - 1) : n) };
// Opee Sea Killer
A.HMW_090 = { stat: (st, s, u) => (u === s && hasTrait(st, P(st, ctrlOf(st, s)).base, 'Naboo') ? { kw: { grit: true } } : null) };
