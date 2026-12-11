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
// Asajj Ventress, No Time for Regret: the player picks the attacker, then which way the replacement goes (Forceteki
// asks it even when the unit has neither keyword yet); for this attack the one keyword's value moves to the other
const asajj = c => {
  let dir = null;
  attackWith(c.p, {
    before: () => { dir = choose(c.p, 'For this attack, replace', [['raid', 'Raid with Restore'], ['restore', 'Restore with Raid']]).slice(1); say(`${seatName(c.p)} replaces ${dir === 'raid' ? 'Raid with Restore' : 'Restore with Raid'} for this attack`); },
    kwFn: u => { if (dir === null) return {}; const k = kwOf(u), r = k.raid || 0, s = k.restore || 0; return dir === 'raid' ? { raid: -r, restore: r } : { restore: -s, raid: s }; },
    prompt: 'Attack with a unit (for this attack, replace its Raid with Restore, or vice versa)',
  });
};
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

// ---------------------------------------------------------------------------------------------
// Multi-aspect cards
// ---------------------------------------------------------------------------------------------
// Hunter, Everyone Get to Cover!: choose two (the same one may be chosen twice)
A.HMW_035 = { played: c => {
  for (let k = 0; k < 2; k++) {
    const v = choose(c.p, `Hunter: choose one (${k + 1} of 2)`, [['shield', 'Give a Shield token to a unit'], ['attack', 'Attack with a unit, even if it\'s exhausted (it can\'t attack bases)']]).slice(1);
    say(`${seatName(c.p)} chooses: ${v === 'shield' ? 'a Shield token' : 'an attack'}`);
    if (v === 'shield') { const t = pick(c, 'Give a Shield token to a unit', all(), { hint: 'ally' }); if (t !== null) giveShield(t); }
    else attackWith(c.p, { any: true, noBase: true, prompt: 'Attack with a unit, even if it\'s exhausted (it can\'t attack bases)' });
  }
} };
// Kelnacca, Solitary Master (Restore 2: from the card data)
A.HMW_036 = { played: c => {
  const max = canPayN(c.p);
  if (max < 3 || !foes(c).length) return;
  const n = num(c.p, 'Kelnacca: pay how many resources? (every 3 paid: damage equal to his power to an enemy unit)', 0, max);
  if (!n) return;
  pay(c.p, n); say(`${seatName(c.p)} pays ${n}`);
  for (let k = 0; k < Math.floor(n / 3); k++) { const t = pick(c, `Deal ${power(c.me)} damage to an enemy unit`, foes(c), { hint: 'foe' }); if (t !== null) damage(t, power(c.me)); }
} };
// Bacta Tank (Fortify)
A.HMW_037 = {
  played: c => {
    const t = pick(c, 'Heal up to 3 damage from a non-Vehicle unit', all().filter(u => !hasTrait(u, 'Vehicle') && isDamaged(u)), { may: true, hint: 'heal' });
    if (t === null) return;
    const n = card(t).d === 1 ? 1 : num(c.p, `Heal how much damage from ${nameOf(t)}?`, 0, Math.min(3, card(t).d));
    if (n) heal(t, n);
  },
  action: [{ label: 'Defeat Bacta Tank: put a non-Vehicle unit from your discard pile on top of your deck', cost: { defeatThis: 1 }, can: c => P(c.p).disc.some(u => unitCard(u) && !hasTrait(u, 'Vehicle')), run: c => {
    const u = pick(c, 'Put a non-Vehicle unit from your discard pile on top of your deck', P(c.p).disc.filter(x => unitCard(x) && !hasTrait(x, 'Vehicle')), { hint: 'best' });
    if (u !== null) { moveTo(u, 'deck'); say(`${seatName(c.p)} puts ${nameOf(u)} on top of their deck`); }
  } }],
};
// Bestial Bond
A.HMW_038 = { played: c => { const h = c.ev.host; if (h !== undefined && isUnit(h) && (hasTrait(h, 'Creature') || hasTrait(h, 'Force'))) beasts(c.p, 1); } };
// Mother Talzin, Pledged to the Sisterhood (Raid 1: from the card data)
A.HMW_039 = { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) ? { kw: { restore: 1 } } : null) };
// Talzin's Shuttle, Mysterious Arrival
A.HMW_040 = { played: c => { if (opponents(c.p).some(q => ph().played[q].length >= 2)) mayWeak(c, all(), 'You may give 2 Weakness tokens to a unit', 2); } };
// Keeper of Skara Nal, Awoken
A.HMW_041 = { attack: c => {
  const keepers = P(c.p).hand.filter(u => nameOf(u) === 'Keeper of Skara Nal');
  if (keepers.length < 2 || !yn(c.p, 'Discard 2 cards named Keeper of Skara Nal (+15/+0 and Overwhelm for this attack)?', { src: c.me })) return;
  for (const u of keepers.slice(0, 2)) discardFromHand(c.p, u);
  stFx(c.me, 15, 0, 'attack'); kwFx(c.me, { overwhelm: true }, 'attack');
} };
// Dooku, Corruption Must Be Eradicated (Overwhelm: from the card data)
A.HMW_042 = { played: c => {
  const t = pick(c, 'You may ready another unit (heal damage from a base equal to its cost)', all().filter(u => u !== c.me && card(u).x), { may: true, hint: 'ally' });
  if (t === null) return;
  ready(t);
  healUnitOrBase(c, costOfCard(t), [], { prompt: `Heal ${costOfCard(t)} damage from a base` });
} };
// Darth Vader, Any Methods Necessary (Saboteur: from the card data)
A.HMW_043 = { played: c => {
  const got = searchTop(c.p, 8, (u, sel) => unitCard(u) && costOfCard(u) <= 4 && canPlay(c.p, u, { free: true }), 2, 'play');
  for (const u of got) { say(`${seatName(c.p)} reveals ${nameOf(u)}`); playCard(c.p, u, { free: true }); if (isUnit(u)) damage(u, 2); }
} };
// Ima-Gun Di, Holding out for Resupply
A.HMW_044 = { defeated: c => {
  if (!opponents(c.p).some(q => resources(q) > resources(c.p))) return;
  const r = pick(c, 'You may resource a card from your hand (then resource the top card of your deck)', P(c.p).hand, { may: true, hint: 'worst' });
  if (r === null) return;
  addResource(c.p, r); say(`${seatName(c.p)} resources a card from their hand`);
  resourceTop(c.p);
} };
// Logray, Bright Tree Shaman
A.HMW_045 = { when: [{ ev: 'unitDamaged', if: c => c.ev.u !== c.me && c.ev.ctrl === c.p && c.ev.n > 0 && costOfCard(c.ev.u) <= 3 && foes(c).length > 0, run: c => { const t = pick(c, 'You may deal 1 damage to an enemy unit', foes(c), { may: true, hint: 'foe' }); if (t !== null) damage(t, 1); } }] };
// Krrsantan, Santo
A.HMW_046 = { played: c => {
  const n = resources(c.p) - 3;
  if (n <= 0) return;
  const t = pick(c, `You may deal ${n} damage to a ground unit`, all().filter(ground), { may: true, hint: 'foe' }); if (t !== null) damage(t, n);
} };
// Eravana, Hauling Rathtars
A.HMW_047 = { attack: c => { beasts(c.p, 1, { ready: true }); } };
// Vernestra Rwoh, We Should Handle This Ourselves: the additional cost is paid as she is played (here, as her When Played
// begins); the chosen units' When Played abilities then resolve as hers
A.HMW_048 = { played: c => {
  const got = [];
  for (let k = 0; k < 2; k++) {
    const u = pick(c, `You may put a unit that costs 5 or less from your discard pile on the bottom of your deck (${k + 1} of up to 2; Vernestra gains its When Played)`, P(c.p).disc.filter(x => unitCard(x) && costOfCard(x) <= 5 && !got.includes(x)), { may: true, hint: 'best' });
    if (u === null) break;
    got.push(u); putOnBottom(u); say(`${seatName(c.p)} puts ${nameOf(u)} on the bottom of their deck`);
  }
  for (const u of got) { const f = (A[card(u).id] || {}).played; if (f && isUnit(c.me)) { say(`${nameOf(c.me)} uses ${nameOf(u)}'s When Played`); f({ me: c.me, p: c.p, ev: c.ev }); } }
} };
// Greater Sarlacc (Overwhelm: from the card data): rules.js prePay; each ready resource defeated makes it cost 3 less
A.HMW_049 = { prePay: {
  max: p => 2 * P(p).res.filter(r => !card(r).x).length,
  run: (p, u, cost) => {
    const ready0 = P(p).res.filter(r => !card(r).x);
    const kmax = Math.min(ready0.length, Math.ceil(cost / 3));
    if (!kmax) return 0;
    const kmin = Math.max(0, Math.ceil((cost - funds(p)) / 2));
    const k = kmin === kmax ? kmax : num(p, 'Greater Sarlacc: defeat how many ready resources you control (each: it costs 3 less)?', kmin, kmax);
    for (let i = 0; i < k; i++) { const r = pickUnit(p, 'Defeat a ready resource you control', P(p).res.filter(x => !card(x).x), { hint: 'res' }); if (r === null) break; moveTo(r, 'disc'); }
    if (k) say(`${seatName(p)} defeats ${k === 1 ? 'a ready resource' : `${k} ready resources`} (Greater Sarlacc costs ${3 * k} less)`);
    return 3 * k;
  },
} };
// Low Altitude Combat
E('HMW_050', c => {
  const s = pick(c, 'Move a space unit to the ground arena', all().filter(u => arenaOf(u) === 'space'), { hint: 'ally' });
  if (s === null) return;
  moveArena(s, 'ground'); say(`${nameOf(s)} moves to the ground arena`);
  if (mine(c).some(u => ground(u) && canAttackU(u))) attackWith(c.p, { filter: ground, p: 2, may: true, prompt: 'You may attack with a ground unit (+2/+0 for this attack)' });
});
// Third Sister, Cycle of Vengeance (Overwhelm: from the card data); each step only if the one before dealt damage
A.HMW_051 = { played: c => {
  let who = c.p;
  for (const n of [2, 3, 4]) {
    const t = pickUnit(who, `${n === 2 ? 'You may deal' : 'Third Sister: you may deal'} ${n} damage to a unit`, all(), { may: true, hint: 'foe' });
    if (t === null) return;
    const q = ctrlOf(t);
    if (damage(t, n) === 0) return;   // "if you do": damage all prevented (a Shield token) ends the chain
    who = q;
  }
} };
// A'Koba, Restless Raider (Raid 1: from the card data)
A.HMW_052 = { played: c => { const t = pick(c, 'Give a unit +2/+0 for this phase', all(), { hint: 'ally' }); if (t !== null) stFx(t, 2, 0); } };
// Fett's Firespray, Settling the Score: rules.js ambush reads ambushBases
A.HMW_053 = { ambushBases: true };
// Seismic Detonation: a delayed effect on the next regroup phase's start
DELAYED.hmw054 = { label: 'Seismic Detonation: 3 damage to each enemy unit in the chosen arena', run: f => { for (const u of opponents(f.p).flatMap(units).filter(x => arenaOf(x) === f.arena)) damage(u, 3, { defer: true }); sweep(); } };
E('HMW_054', c => {
  const v = choose(c.p, 'Choose an arena', [['ground', 'The ground arena'], ['space', 'The space arena']]).slice(1);
  addFx({ k: 'delayed', ev: 'regroupStart', p: c.p, name: 'hmw054', arena: v });
  say(`At the start of the next regroup phase, each enemy unit in the ${v} arena is dealt 3 damage`);
});
// Yoda, Trickster in Exile (Hidden: from the card data)
A.HMW_056 = { defeated: c => {
  if (card(c.me).z !== 'disc' || !yn(c.p, 'Yoda: put him from your discard pile on top of your deck (heal 2 damage from a base)?', { src: c.me })) return;
  moveTo(c.me, 'deck'); say(`${seatName(c.p)} puts Yoda on top of their deck`);
  healUnitOrBase(c, 2, [], { prompt: 'Heal 2 damage from a base' });
} };
// Boss Lyonie, Hypnotized: another token of the same kind on that unit
const lyonie = c => {
  const opts = all().filter(u => u !== c.me).flatMap(h => upgradesOn(h).filter(it => it.k !== 'up'));
  const seen = new Set(), list = opts.filter(it => !seen.has(it.v) && seen.add(it.v));
  if (!list.length) return;
  const v = choose(c.p, 'Boss Lyonie: you may choose a token upgrade on another unit (it gets another one)', [...list.map(it => [it.v, `${nameOf(it.u)}: ${it.label}`]), ['none', 'No']]).slice(1);
  const it = list.find(x => x.v === v);
  if (!it) return;
  ({ ex: giveExp, sh: giveShield, adv: giveAdv, wk: giveWeak })[it.k](it.u, 1);
};
A.HMW_057 = { played: lyonie, attack: lyonie };
// Mysterious Disappearance: the card's player chooses the player
E('HMW_058', c => {
  const q = players().length === 1 ? c.p : pickPlayer(c.p, 'Choose a player (they choose a non-leader unit they control)');
  if (q === null || !units(q).some(nonLeader)) return;
  const t = pickUnit(q, 'Choose a non-leader unit you control', units(q).filter(nonLeader), { hint: 'sac' });
  if (t === null) return;
  say(`${seatName(q)} chooses ${nameOf(t)}`);
  if (yn(c.p, `Defeat ${nameOf(t)} (${seatName(q)} creates a Beast token)?`) && defeat(t)) beasts(q, 1);
});
// Clone X Assassin
A.HMW_059 = { defeated: c => { mayWeak(c, all()); } };
// Vice Admiral Rampart, A New Era of Safety: core.js upgradeDefeated reads saveBaseUp
A.HMW_060 = { saveBaseUp: true };
// Director Krennic, The Work has Stalled
A.HMW_061 = { attack: c => { if (baseUpgrades(c.p).length) draw(c.p, 1); } };
// Nuvo Vindi, Blue Shadow Perfected
A.HMW_062 = {
  played: c => { mayWeak(c, all()); },
  when: [{ ev: 'unitDefeated', if: c => c.ev.ctrl !== c.p && c.ev.wk > 0 && card(c.me).nv !== G().round && all().length > 0, run: c => { if (mayWeak(c, all()) !== null) card(c.me).nv = G().round; } }],
};
// Rho Medical Shuttle
const rho = c => { healUnitOrBase(c, 1, all().filter(u => u !== c.me), { may: true, prompt: 'You may heal 1 damage from another unit or a base' }); };
A.HMW_063 = { played: rho, attack: rho };
// Scorch, Imperial Commando
A.HMW_064 = { attack: c => { const t = pick(c, 'You may deal 1 damage to an upgraded unit', all().filter(isUpgraded), { may: true, hint: 'foe' }); if (t !== null) damage(t, 1); } };
// Clone of the Zillo Beast, Emperor's Experiment
A.HMW_065 = { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) ? { p: -2, h: -2 } : null), attack: c => { mayWeak(c, all()); } };
// Carrion Spike, Harbinger of Tyranny (Shielded: from the card data)
A.HMW_066 = { stat: (s, u) => { if (u !== s) return null; const n = baseUpgrades(ctrlOf(s)).length; return n ? { p: n, kw: { restore: n } } : null; } };
// The Great Progenitor, First of the Drengir
A.HMW_067 = { when: [{ ev: 'attackEnds', if: c => c.ev.u === c.me && isUnit(c.me), may: 'give a Weakness token to The Great Progenitor (a Beast token for each Weakness token on it)', run: c => {
  giveWeak(c.me);
  if (isUnit(c.me) && card(c.me).wk) beasts(c.p, card(c.me).wk);
} }] };
// Imperial Commandos
A.HMW_068 = { played: c => { const t = pick(c, 'You may defeat a non-leader unit with 4 or less power', all().filter(u => nonLeader(u) && power(u) <= 4), { may: true, hint: 'foe' }); if (t !== null) defeat(t); } };
// Dark Sanctum (Fortify): attached base gains "When the regroup phase starts: Draw a card and deal 2 damage to this base."
A.HMW_070 = { when: [{ ev: 'regroupStart', if: c => host(c.me) !== undefined, run: c => { draw(c.p, 1); damageBase(c.p, 2); } }] };
// Ravage: up to 3 Weakness tokens, one at a time, on any units (the same one again too)
E('HMW_071', c => {
  for (let k = 0; k < 3; k++) { const t = pick(c, `Give a Weakness token to a unit (${k + 1} of up to 3)`, all(), { may: true, hint: 'foe' }); if (t === null) break; giveWeak(t); }
});
// Grand Army Marine
A.HMW_072 = { played: c => { const t = pick(c, 'Give a Shield token to a friendly Gungan unit', mine(c).filter(u => hasTrait(u, 'Gungan')), { hint: 'ally' }); if (t !== null) giveShield(t); } };
// Peppi Bow, Shaak Herder (Restore 1: from the card data)
A.HMW_073 = { stat: (s, u) => (u === s && isUpgraded(s) ? { p: 1, h: 1 } : null) };
// Yord Fandar, Devoutly Disciplined
A.HMW_074 = { stat: (s, u) => (u === s && players().some(q => baseDmg(q) >= 15) ? { kw: { sentinel: true } } : null) };
// Boss Nass, Otoh Gunga Boss
const nass = c => {
  const t = pick(c, 'You may defeat a Shield token on a friendly Gungan unit (create a Beast token with a Shield token)', mine(c).filter(u => hasTrait(u, 'Gungan') && card(u).sh > 0), { may: true, hint: 'sac' });
  if (t === null) return;
  defeatUpgrade(upgradesOn(t).find(it => it.k === 'sh'));
  const [b] = beasts(c.p, 1);
  if (b !== undefined) giveShield(b);
};
A.HMW_077 = { played: nass, attack: nass };
// Qui-Gon Jinn, We'll Handle This (Grit: from the card data)
A.HMW_078 = { played: c => {
  const atk = [...new Set(ph().attacks.filter(a => a.t === 'base' && (a.q === undefined ? ctrlOf(a.u) !== c.p : a.q === c.p)).map(a => a.u))].filter(u => isUnit(u) && ctrlOf(u) !== c.p);
  const t = pick(c, 'You may defeat a unit that attacked your base this phase', atk, { may: true, hint: 'foe' });
  if (t === null) return;
  const lead = isLeader(t);
  defeat(t);
  if (lead && isUnit(c.me)) defeat(c.me);
} };
// Radiant VII, Negotiating for Naboo
A.HMW_079 = { played: c => { if (yn(c.p, 'Radiant VII: deal 3 damage to it to give it a Shield token?', { src: c.me }) && damage(c.me, 3) > 0 && isUnit(c.me)) giveShield(c.me); } };
// Fambaa Shield Team
A.HMW_080 = { played: c => { for (const u of mine(c).filter(x => ground(x) && !card(x).sh)) giveShield(u); } };
// Alliance Shield Generator (Fortify): core.js damageBase reads basePrevent
A.HMW_081 = { basePrevent: (s, p, n) => {
  if (host(s) === undefined || ctrlOf(s) !== p || n < 5) return false;
  defeatUpgrade({ k: 'up', u: host(s), up: s }); draw(p, 1);
  return true;
} };
// Batcher, Loyal Hound (Restore 1: from the card data)
A.HMW_083 = { stat: (s, u) => { const a = atkNow(); return u === s && a && (a.t === s || a.t2 === s) ? { p: 1 } : null; } };
// Gunga City Guard (Restore 1: from the card data): Shielded while you control another Gungan unit or a Naboo base
A.HMW_084 = { stat: (s, u) => (u === s && (units(ctrlOf(s)).some(x => x !== s && hasTrait(x, 'Gungan')) || hasTrait(P(ctrlOf(s)).base, 'Naboo')) ? { kw: { shielded: true } } : null) };
// Remote Scout
A.HMW_085 = { played: c => { searchTop(c.p, 8, u => data(u).t === 'upgrade', 1); } };
// N-1 Patroller
A.HMW_086 = { played: c => { const t = pick(c, 'You may defeat a non-leader unit with 1 or less remaining HP', all().filter(u => nonLeader(u) && remaining(u) <= 1), { may: true, hint: 'foe' }); if (t !== null) defeat(t); } };
// Venomous Wyyyshokk
A.HMW_087 = { defeated: c => { mayWeak(c, all().filter(isDamaged), 'You may give a Weakness token to a damaged unit'); } };
// Numa, Still Fighting (Restore 1: from the card data): core.js damage reads lessDamage
A.HMW_088 = { lessDamage: (s, u, n) => (u === s ? Math.max(0, n - 1) : n) };
// Opee Sea Killer
A.HMW_090 = { stat: (s, u) => (u === s && hasTrait(P(ctrlOf(s)).base, 'Naboo') ? { kw: { grit: true } } : null) };
