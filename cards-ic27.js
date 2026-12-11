/**
 * cards-ic27.js — Icons 2027 (IC27): every card's abilities, registered in REG.abil like cards.js (see its header for an
 * entry's shape). Forceteki (server/game/cards/09_IC27) was read for each new card.
 *
 * Most of the set reprints earlier cards ("Icons"): a reprint whose name, subtitle and text match reuses the earlier
 * entry (A.IC27_nnn = A.<first printing>); SWU-DB's newer reminder wording ("resource the top card", "Enemy units in this
 * arena must attack a Sentinel") is the same ability. Kanan Jarrus has no text, and Kaydel Connix, Captain Rex, General
 * Veers (Prepared), Darth Maul (Mindful Apprentice), Red Leader, Defenders of the Forest, Commander Pyre, Cassian Andor
 * (Blending In) and Greef Karga are keywords only: they need no entry.
 *
 * Engine pieces this set needed (core.js / rules.js), each the only card that prints it:
 *   lead.startHand        a leader that changes the starting hand (Luke Skywalker, I Have to Face Him)
 *   regroupDraw: n        "Draw n more cards during the regroup phase" (Admiral Holdo)
 *   limitReady            "Each opponent can't ready more than 1 ground unit and 1 space unit during the regroup
 *                         phase" (Count Dooku, Silver-Tongued): that player picks which (rules.js endRegroup)
 *   noWD                  "Each unit loses all When Defeated abilities" (Razor Crest, Stay Off the Ice: core.js defeat)
 *   dmgLast               "deals combat damage after the other attacking or defending unit" (Greedo, Big-Timer)
 *   dfa                   reveal from hand and pay to replace a friendly attacker damaging a base (Asajj Ventress,
 *                         Death From Above: rules.js deathFromAbove)
 *   discNoPenalty         an ability that works from the discard pile: ignore the aspect penalties on some cards you
 *                         play (Anakin Skywalker, Destined for Darkness: rules.js aspectPenalty)
 *   the 'resourced' event "When you resource a card (including during the regroup phase)" (Maz Kanata: core.js addResource)
 *   the 'baseHealed' event "When you heal damage from your base" (Darth Sidious: core.js healBase, c.ev.by the healer)
 *   'baseDamage' c.ev.hu  the unit that dealt damage to a base (The Ghost)
 *   lki.ex / lki.sh       the tokens a defeated unit had (Qi'ra)
 */
import {
  G, card, data, nameOf, ctrlOf, ownerOf, other, P, say, isLeader, isUnit, units, hasTrait, hasAspect, costOfCard, power, remaining,
  isDamaged, hasKw, pickUnit, pickMany, yn, choose, pickPlayer, moveTo, draw, topCards, discardTop, discardFromHand, addResource, addFx,
  damage, damageBase, healBase, heal, giveExp, giveShield, exhaust, ready, defeat, bounce, sweep, arenaOf, ph, rnd, seatName, baseLeft,
  leavePlay, emit, reveal, shuffleDeck, isUpgraded, CARDS, players,
} from './core.js';
import { attackWith, playCard, canPlay, canAttack, canPayN, pay } from './rules.js';
import { A, E, opp, foes, mine, all, stFx, kwFx, pick, nonLeader, ground, atkNow, peek, pickUnitOrBase, bottomRandom, playFromHand, rearrangeTop, opps, pickOpp } from './cards.js';

const others = c => mine(c).filter(u => u !== c.me);
const unitCard = u => data(u).t === 'unit';
/** Ready one exhausted resource of player q. */
const readyOneRes = q => { const r = P(q).res.find(u => card(u).x); if (r === undefined) return false; ready(r); say(`${seatName(q)} readies a resource`); return true; };
/** "Ready a resource": Forceteki lets the player choose whose (TargetMode.Player). */
const readyAResource = (c, may) => {
  if (!players().some(q => P(q).res.some(u => card(u).x))) return;
  if (may && !yn(c.p, 'Ready a resource?', { src: c.me })) return;
  const q = players().filter(x => P(x).res.some(u => card(u).x));
  const who = q.length === 1 ? q[0] : pickPlayer(c.p, 'Ready a resource of which player?');
  if (who !== null) readyOneRes(who);
};
/** "Resource the top card of your deck". */
const resourceTop = p => { const top = topCards(p, 1)[0]; if (top === undefined) return; addResource(p, top); say(`${seatName(p)} resources the top card of their deck`); };
/** Return a resource p controls to its owner's hand. */
const resToHand = (p, prompt, may) => {
  const r = pickUnit(p, prompt, P(p).res, { may, hint: 'res' });
  if (r === null) return null;
  moveTo(r, 'hand'); say(`${seatName(p)} returns a resource to ${seatName(ownerOf(r))}'s hand`);
  return r;
};
/** Draw a card, then put a card from your hand on the top or bottom of your deck (Princess Leia). */
function drawThenStack(c) {
  draw(c.p, 1);
  const t = pick(c, 'Put a card from your hand on the top or bottom of your deck', P(c.p).hand, { hint: 'worst' });
  if (t === null) return;
  const v = choose(c.p, `Put ${nameOf(t)} on`, [['top', 'The top of your deck'], ['bottom', 'The bottom of your deck']]);
  moveTo(t, v === 'sbottom' ? 'deckBottom' : 'deck');
  say(`${seatName(c.p)} puts a card from their hand on the ${v === 'sbottom' ? 'bottom' : 'top'} of their deck`);
}
/** Put a unit in play on the bottom of its owner's deck (a leader is defeated). */
function toDeckBottom(u) {
  if (!isUnit(u)) return false;
  if (isLeader(u)) return defeat(u);
  const lki = leavePlay(u, 'deckBottom');
  say(`${lki.n} goes to the bottom of ${seatName(lki.own)}'s deck`);
  ph().left.push({ u, ctrl: lki.ctrl });
  emit('leavesPlay', { u, ...lki });
  return true;
}
/** Up to n units (cands) whose combined cost is at most max, chosen one at a time (o.same: all in one arena). */
function upToCost(c, prompt, cands, n, max, o = {}) {
  const got = [];
  while (got.length < n) {
    const used = got.reduce((s, u) => s + costOfCard(u), 0);
    const cs = cands.filter(u => !got.includes(u) && used + costOfCard(u) <= max && (!o.same || !got.length || arenaOf(u) === arenaOf(got[0])));
    const u = pick(c, `${prompt} (${got.length + 1} of up to ${n}; combined cost ${max} or less)`, cs, { may: true, hint: o.hint || 'any' });
    if (u === null) break;
    got.push(u);
  }
  return got;
}
/** A unit with the most power among p's units (tied: p chooses). */
function strongest(c) {
  const us = mine(c); if (!us.length) return null;
  const top = Math.max(...us.map(power));
  return pick(c, 'Give an Experience token to the friendly unit with the most power', us.filter(u => power(u) === top), { hint: 'ally' });
}
/** "Give an Experience token to another friendly unit. It gains Sentinel for this phase" (Grand Admiral Thrawn). */
const thrawn = c => {
  const t = pick(c, 'You may give an Experience token to another friendly unit (it gains Sentinel for this phase)', others(c), { may: true, hint: 'ally' });
  if (t === null) return;
  giveExp(t); kwFx(t, { sentinel: true }); say(`${nameOf(t)} gains Sentinel for this phase`);
};
/** "The next card you play this phase costs n less." */
const nextCardLess = (c, n) => { addFx({ k: 'cost', p: c.p, n: -n, once: 1, until: 'phase' }); say(`The next card ${seatName(c.p)} plays this phase costs ${n} less`); };
/** Exhaust up to 2 units in the same arena with combined cost 4 or less (Princess Leia, Calculated Distraction). */
const leiaExhaust = c => { for (const u of upToCost(c, 'Exhaust a unit', all(), 2, 4, { same: true, hint: 'foe' })) exhaust(u); };
/** Resource the top card of your deck. Then, you may return a friendly resource to its owner's hand (Negotiator). */
const negotiator = c => { resourceTop(c.p); resToHand(c.p, 'You may return a friendly resource to its owner\'s hand', true); };
/** The Invisible Hand */
const invisibleHand = c => nextCardLess(c, 9);
/** Black One */
const drawOne = c => draw(c.p, 1);

// ---------------------------------------------------------------------------------------------
// Reprints: the same card as an earlier printing (name, subtitle and text)
// ---------------------------------------------------------------------------------------------
const REPRINTS = {
  IC27_009: 'JTL_019', IC27_010: 'SOR_024', IC27_011: 'TWI_026', IC27_012: 'JTL_030', IC27_015: 'JTL_033', IC27_016: 'TWI_031',
  IC27_017: 'SOR_033', IC27_018: 'LOF_032', IC27_020: 'IBH_060', IC27_025: 'IBH_099', IC27_027: 'SOR_039', IC27_028: 'IBH_072',
  IC27_030: 'TWI_041', IC27_033: 'SHD_040', IC27_036: 'SHD_042', IC27_044: 'TWI_052', IC27_047: 'SHD_055', IC27_048: 'JTL_060',
  IC27_050: 'SEC_063', IC27_055: 'LAW_130', IC27_051: 'JTL_069', IC27_052: 'SOR_069', IC27_053: 'SEC_071', IC27_054: 'SOR_073', IC27_059: 'LOF_080',
  IC27_061: 'LOF_084', IC27_064: 'JTL_088', IC27_069: 'JTL_091', IC27_072: 'LOF_095', IC27_073: 'JTL_095', IC27_074: 'TWI_093',
  IC27_080: 'IBH_014', IC27_082: 'IBH_020', IC27_085: 'SHD_104', IC27_088: 'SEC_108', IC27_090: 'SOR_113', IC27_092: 'JTL_119',
  IC27_093: 'SOR_120', IC27_094: 'JTL_123', IC27_095: 'JTL_124', IC27_096: 'SHD_130', IC27_097: 'SOR_128', IC27_100: 'JTL_135',
  IC27_105: 'IBH_068', IC27_108: 'TWI_137', IC27_111: 'LOF_139', IC27_112: 'SEC_146', IC27_118: 'LOF_145', IC27_125: 'TWI_153',
  IC27_128: 'SEC_160', IC27_129: 'LOF_155', IC27_130: 'LOF_157', IC27_131: 'JTL_164', IC27_132: 'JTL_168', IC27_133: 'SOR_166',
  IC27_134: 'SHD_179', IC27_135: 'SOR_170', IC27_136: 'SOR_172', IC27_137: 'SHD_183', IC27_139: 'SOR_177', IC27_140: 'TWI_180',
  IC27_141: 'LOF_181', IC27_150: 'SHD_193', IC27_152: 'SEC_199', IC27_154: 'SHD_196', IC27_156: 'LOF_194', IC27_161: 'IBH_010',
  IC27_164: 'IBH_031', IC27_169: 'SEC_213', IC27_170: 'TWI_207', IC27_171: 'SOR_210', IC27_173: 'TWI_214', IC27_175: 'SOR_217',
  IC27_176: 'TWI_224', IC27_177: 'LOF_223', IC27_178: 'SOR_225', IC27_180: 'TWI_230', IC27_181: 'JTL_241', IC27_182: 'LOF_235',
  IC27_183: 'SOR_232', IC27_184: 'LOF_239', IC27_185: 'SOR_233', IC27_186: 'SOR_236', IC27_188: 'SOR_238', IC27_189: 'TWI_241',
  IC27_190: 'JTL_248', IC27_191: 'LOF_250', IC27_192: 'TWI_244', IC27_193: 'JTL_253', IC27_194: 'SOR_246',
};
for (const [id, old] of Object.entries(REPRINTS)) if (A[old]) A[id] = A[old];
export { REPRINTS };

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
// Darth Vader, No One to Stop Us
A.IC27_001 = {
  lead: { action: [{ label: 'Draw a card and heal 2 damage from your base', cost: { res: 1, exh: 1, defeatFriendly: 1 }, run: c => { draw(c.p, 1); healBase(c.p, 2); } }] },
  unit: { attack: c => {
    const t = pick(c, 'You may defeat another friendly unit (then draw a card and heal 2 damage from your base)', others(c), { may: true, hint: 'sac' });
    if (t !== null && defeat(t)) { draw(c.p, 1); healBase(c.p, 2); }
  } },
};
// Rey, In Balance
const reyExp = (c, may) => { const t = pick(c, `${may ? 'You may give' : 'Give'} an Experience token to a damaged unit`, all().filter(isDamaged), { may, hint: 'ally' }); if (t !== null) giveExp(t); };
A.IC27_002 = {
  lead: { action: [{ label: 'Give an Experience token to a damaged unit', cost: { res: 1, exh: 1 }, can: () => all().some(isDamaged), run: c => reyExp(c, false) }] },
  unit: { attack: c => reyExp(c, true) },
};
// Kylo Ren, Supreme Leader
A.IC27_003 = {
  lead: { action: [{ label: 'Give an Experience token to a unit', cost: { exh: 1, discard: 1 }, can: () => all().length > 0, run: c => { const t = pick(c, 'Give an Experience token to a unit', all(), { hint: 'ally' }); if (t !== null) giveExp(t); } }] },
  unit: { deployed: c => {
    const t = pick(c, 'You may return a unit from your discard pile to your hand', P(c.p).disc.filter(unitCard), { may: true, hint: 'best' });
    if (t !== null) { moveTo(t, 'hand'); say(`${seatName(c.p)} returns ${nameOf(t)} from their discard pile to their hand`); }
  } },
};
// Mace Windu, Here With Backup (unit side: Restore 2, from the card data)
A.IC27_004 = {
  lead: { action: [{ label: 'Attack with a unit (it gains Restore 2 for this attack)', cost: { res: 1, exh: 1 }, can: c => mine(c).some(u => canAttack(u)), run: c => attackWith(c.p, { kw: { restore: 2 }, prompt: 'Attack with a unit (it gains Restore 2 for this attack)' }) }] },
  unit: { deployed: c => resourceTop(c.p) },
};
// Darth Maul, Mechanism of Menace
A.IC27_005 = {
  lead: { action: [{ label: 'Deal 1 damage to a unit', cost: { res: 1, exh: 1 }, can: () => all().length > 0, run: c => { const t = pick(c, 'Deal 1 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 1); } }] },
  unit: { attack: c => { const t = pick(c, 'You may deal 1 damage to a unit', all(), { may: true, hint: 'foe' }); if (t !== null) damage(t, 1); } },
};
// Luke Skywalker, I Have to Face Him: "Draw 2 more cards in your starting hand" (rules.js startHand); unit side: Overwhelm
A.IC27_006 = {
  lead: { startHand: 2 },
  unit: { attack: c => {
    const t = pick(c, 'You may discard a card from your hand (Luke Skywalker gets +2/+0 for this attack)', P(c.p).hand, { may: true, hint: 'worst' });
    if (t === null) return;
    discardFromHand(c.p, t);
    addFx({ k: 'st', u: c.me, p: 2, h: 0, until: 'attack' }); say(`${nameOf(c.me)} gets +2/+0 for this attack`);
  } },
};
// Asajj Ventress, Bald and Beautiful
A.IC27_007 = {
  lead: { action: [{ label: 'Attack with a unit; if it survives, you may ready a resource', cost: { exh: 1 }, can: c => mine(c).some(u => canAttack(u)), run: c => {
    let who = null;
    attackWith(c.p, { before: u => { who = u; } });
    if (who !== null && isUnit(who)) readyAResource(c, true);
  } }] },
  unit: { attack: c => readyAResource(c, true) },
};
// Princess Leia, On a Diplomatic Mission
A.IC27_008 = {
  lead: { action: [{ label: 'Draw a card, then put a card from your hand on the top or bottom of your deck', cost: { res: 1, exh: 1 }, run: drawThenStack }] },
  unit: { attack: drawThenStack },
};

// ---------------------------------------------------------------------------------------------
// Vigilance
// ---------------------------------------------------------------------------------------------
// Nute Gunray, Ring Ring, Space Calling
A.IC27_013 = { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) && hasTrait(u, 'Separatist') ? { kw: { restore: 1 } } : null) };
// Dryden Vos, Thumb-Spiking the Scale
A.IC27_014 = { attack: c => {
  const t = pick(c, 'You may deal 1 damage to a friendly unit (if it survives, it gets an Experience token)', mine(c), { may: true, hint: 'sac' });
  if (t !== null && damage(t, 1) > 0 && isUnit(t)) giveExp(t);
} };
// Soulless One, Soulless Fun: the -3/-0 lasts while Soulless One is in play (fx src: core.js leavePlay ends it)
A.IC27_019 = { played: c => {
  const t = pick(c, 'Choose an enemy ground unit: it gets -3/-0 while Soulless One is in play', foes(c).filter(ground), { hint: 'foe' });
  if (t === null) return;
  addFx({ k: 'st', u: t, p: -3, h: 0, src: c.me }); say(`${nameOf(t)} gets -3/-0 while Soulless One is in play`);
} };
// General Grievous, Four-Armed Menace: each choice once a phase (ph.grievous[uid])
A.IC27_021 = { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.t === 'upgrade' && c.ev.host === c.me, run: c => {
  const h = ph(); h.grievous = h.grievous || {};
  const used = h.grievous[c.me] = h.grievous[c.me] || [];
  const modes = [['exp', `Give an Experience token to ${nameOf(c.me)}`], ['heal', 'Heal 3 damage from your base'], ['draw', 'Draw a card']].filter(m => !used.includes(m[0]));
  if (!modes.length) return;
  const v = choose(c.p, 'General Grievous: choose one that hasn\'t been chosen this phase', modes).slice(1);
  used.push(v);
  if (v === 'exp') giveExp(c.me); else if (v === 'heal') healBase(c.p, 3); else draw(c.p, 1);
} }] };
// Moff Gideon, Cold Calling
A.IC27_022 = { costSelf: (u, p) => (ph().defeated.some(d => d.ctrl === p) ? -2 : 0) };
// Grand Moff Tarkin, Cracking Down on Lothal
A.IC27_023 = { stat: (s, u) => (ctrlOf(u) === ctrlOf(s) && hasKw(u, 'sentinel') ? { p: 1, h: 1 } : null) };
// Grand Admiral Thrawn, Listen to Me Carefully
A.IC27_024 = { played: thrawn, attack: thrawn, defeated: thrawn };
// Darth Sidious, Move Against the Jedi
A.IC27_026 = { when: [{ ev: 'baseHealed', if: c => c.ev.p === c.p && c.ev.by === c.p && c.ev.n > 0 && foes(c).length > 0, run: c => {
  const t = pick(c, `Deal ${c.ev.n} damage to an enemy unit`, foes(c), { hint: 'foe' }); if (t !== null) damage(t, c.ev.n);
} }] };
// Chimaera, Grand Admiral's Might (Shielded: its Shield token is already on it as When Played resolves)
const upgradesCount = u => card(u).ups.length + card(u).ex + card(u).sh;
A.IC27_029 = { played: c => {
  for (const u of mine(c)) { const n = upgradesCount(u); if (n) giveExp(u, n); }
  // friendly upgrades: the tokens on friendly units and every upgrade card c.p controls
  const n = mine(c).reduce((s, u) => s + card(u).ex + card(u).sh, 0) + all().reduce((s, u) => s + card(u).ups.filter(x => ctrlOf(x) === c.p).length, 0);
  healBase(c.p, n);
} };
// BB-8, Frazzled Friend
A.IC27_031 = { attack: c => {
  const f = pick(c, 'Heal 1 damage from a friendly unit (if you do, deal 1 damage to an enemy unit)', mine(c), { hint: 'heal' });
  if (f === null || heal(f, 1) <= 0) return;
  const t = pick(c, 'Deal 1 damage to an enemy unit', foes(c), { hint: 'foe' }); if (t !== null) damage(t, 1);
} };
// Obi-Wan's Interceptor, Nothing Too Fancy
A.IC27_034 = { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) && hasTrait(u, 'Republic') ? { h: 1 } : null) };
// Yoda, A Disturbing Puzzle: combat damage to it (noCombatDmg) and by it (noDealCombat) is prevented for this phase
A.IC27_035 = { attack: c => {
  const t = pick(c, 'You may choose an enemy unit: prevent all combat damage dealt to and by it this phase', foes(c), { may: true, hint: 'foe' });
  if (t === null) return;
  addFx({ k: 'noCombatDmg', u: t, until: 'phase' }); addFx({ k: 'noDealCombat', u: t, until: 'phase' });
  say(`All combat damage dealt to and by ${nameOf(t)} is prevented this phase`);
} };
// Finn, Stand and Fight
A.IC27_037 = { stat: (s, u) => (u === s && isUpgraded(s) ? { kw: { restore: 2 } } : null) };
// Admiral Holdo, We Are the Spark
A.IC27_038 = { regroupDraw: 1 };
// Ahsoka Tano, Not on My Death Watch
A.IC27_039 = { played: c => { const t = pick(c, 'You may defeat a unit that costs 3 or less', all().filter(u => costOfCard(u) <= 3), { may: true, hint: 'foe' }); if (t !== null) defeat(t); } };
// Rose Tico, In the Fight
A.IC27_040 = { attack: c => { const t = pick(c, 'You may give a Shield token to another Resistance unit', all().filter(u => u !== c.me && hasTrait(u, 'Resistance')), { may: true, hint: 'ally' }); if (t !== null) giveShield(t); } };
// Obi-Wan Kenobi, I Sense a Trap: "you may choose one"
A.IC27_042 = { played: c => {
  const back = P(c.p).disc.filter(u => unitCard(u) && ph().defeated.some(d => d.u === u) && canPlay(c.p, u, { reduce: 5 }));
  const entered = [...new Set((ph().entered || []).map(e => e.u))].filter(isUnit);
  const modes = [];
  if (back.length) modes.push(['play', 'Play a unit that was defeated this phase from your discard pile (it costs 5 less)']);
  if (entered.length) modes.push(['shrink', 'A unit that entered play this phase gets -5/-5 for this phase']);
  if (!modes.length) return;
  const v = ask1Mode(c, 'Obi-Wan Kenobi: you may choose one', modes);
  if (v === 'play') { const u = pick(c, 'Play a unit that was defeated this phase (it costs 5 less)', back, { hint: 'best' }); if (u !== null) playCard(c.p, u, { reduce: 5 }); }
  if (v === 'shrink') { const t = pick(c, 'Give a unit that entered play this phase -5/-5', entered, { hint: 'foe' }); if (t !== null) stFx(t, -5, -5); }
} };
/** Choose one of modes, or none ("you may"). */
const ask1Mode = (c, prompt, modes) => { const v = choose(c.p, prompt, [...modes, ['none', 'Neither']]); return v ? v.slice(1) : 'none'; };
// Raddus, Hope of the Resistance
A.IC27_043 = { costMod: (s, p) => (ctrlOf(s) !== p && card(s).x ? 3 : 0) };
// Qi'ra, Survivor
A.IC27_045 = {
  played: c => giveExp(c.me, 2),
  defeated: c => {
    const n = (c.ev.lki && c.ev.lki.ex) || 0;
    if (!n) return;
    const t = pick(c, `You may give ${n === 1 ? 'an Experience token' : `${n} Experience tokens`} to a unit`, all(), { may: true, hint: 'ally' });
    if (t !== null) giveExp(t, n);
  },
};
// Vigilant Defense
E('IC27_046', c => {
  const f = pick(c, 'Give a friendly unit +0/+3 and Sentinel for this phase', mine(c), { hint: 'ally' });
  if (f !== null) { stFx(f, 0, 3); kwFx(f, { sentinel: true }); }
  const h = pickUnitOrBase(c.p, 'Heal 3 damage from a friendly unit or base', mine(c), { bases: [c.p] });
  if (h !== null) { if (typeof h === 'string') healBase(c.p, 3); else heal(h, 3); }
  const t = pick(c, 'Defeat an enemy unit with 3 or less remaining HP', foes(c).filter(u => remaining(u) <= 3), { hint: 'foe' });
  if (t !== null) defeat(t);
});
// Dexter Jettster, OBI-WANNNN!!!
A.IC27_049 = { attack: c => {
  if (canPayN(c.p) < 1 || !yn(c.p, 'Dexter Jettster: pay 1 resource to look at the top 3 cards of your deck (any of them to the bottom, the rest back in any order)?', { src: c.me })) return;
  pay(c.p, 1);
  rearrangeTop(c.p, 3);
} };

// ---------------------------------------------------------------------------------------------
// Command
// ---------------------------------------------------------------------------------------------
// Allegiant General Pryde, Heartless Efficiency
A.IC27_056 = { defeated: c => { const t = strongest(c); if (t !== null) giveExp(t); } };
// Director Krennic, Architect of Annihilation
const bigUnit = u => unitCard(u) && costOfCard(u) >= 7;
A.IC27_057 = { action: [{ label: 'Play a unit that costs 7 or more from your hand (it costs 2 less)', cost: { exh: 1 }, can: c => P(c.p).hand.some(u => bigUnit(u) && canPlay(c.p, u, { reduce: 2 })), run: c => playFromHand(c.p, { filter: bigUnit, reduce: 2, prompt: 'Play a unit that costs 7 or more (it costs 2 less)' }) }] };
// Jabba the Hutt, Bounties Left and Right: { k: 'vsAttacker' } (core.js calc)
A.IC27_060 = { action: [{ label: 'Choose an enemy unit: for this phase, while it is defending, the attacker gets +4/+0', cost: { exh: 1 }, can: c => foes(c).length > 0, run: c => {
  const t = pick(c, 'Choose an enemy unit: while it is defending this phase, the attacker gets +4/+0', foes(c), { hint: 'foe' });
  if (t !== null) { addFx({ k: 'vsAttacker', t, p: 4, until: 'phase' }); say(`For this phase, units attacking ${nameOf(t)} get +4/+0`); }
} }] };
// Admiral Motti, Conan in Command (Hidden: from the card data)
A.IC27_062 = { attack: c => { for (const u of others(c).filter(x => hasTrait(x, 'Imperial'))) giveExp(u); } };
// Kylo's TIE Silencer, Follow My Lead: "When this unit is discarded from your hand" (onDiscard, A Lawless Time's hook)
A.IC27_063 = { onDiscard: c => {
  if (c.ev.from !== 'hand' || card(c.me).z !== 'disc') return;
  addFx({ k: 'playDisc', p: c.p, u: c.me, until: 'phase' }); say(`${seatName(c.p)} may play Kylo's TIE Silencer from their discard pile this phase`);
} };
// Mother Talzin, The Time Has Come
A.IC27_066 = { played: c => {
  const cands = P(c.p).disc.filter(u => unitCard(u) && hasAspect(u, 'Villainy') && costOfCard(u) <= 4 && canPlay(c.p, u, { free: true }));
  const u = pick(c, 'You may play a Villainy unit that costs 4 or less from your discard pile for free', cands, { may: true, hint: 'best' });
  if (u === null) return;
  const n = costOfCard(u), night = hasTrait(u, 'Night') || hasTrait(u, 'Undead');
  playCard(c.p, u, { free: true });
  if (!night && isUnit(c.me)) damage(c.me, n);
} };
// Darth Vader, Useless to Resist (Ambush: from the card data)
A.IC27_067 = { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) ? { kw: { ambush: true } } : null) };
// Devastator, Lord Vader's Flagship (Overwhelm: from the card data)
A.IC27_068 = { played: c => {
  const top = topCards(c.p, 5);
  peek(c.p, top);
  const u = pick(c, 'Choose a Villainy unit that costs 12 or less to play for free', top.filter(x => unitCard(x) && hasAspect(x, 'Villainy') && costOfCard(x) <= 12 && canPlay(c.p, x, { free: true })), { may: true, hint: 'best' });
  bottomRandom(top.filter(x => x !== u));
  if (u !== null) playCard(c.p, u, { free: true });
} };
// C-3PO, Impulse Buy
A.IC27_070 = { action: [{ label: 'Give an Experience token to another unit; then, if it has 6 or more power, draw a card', cost: { exh: 1 }, can: c => all().some(u => u !== c.me), run: c => {
  const t = pick(c, 'Give an Experience token to another unit', all().filter(u => u !== c.me), { hint: 'ally' });
  if (t === null) return;
  giveExp(t);
  if (isUnit(t) && power(t) >= 6) draw(c.p, 1);
} }] };
// Avar Kriss, For Light and Life
A.IC27_071 = { stat: (s, u) => (u === s ? { kw: { raid: units(ctrlOf(s)).length - 1 } } : null) };
// Clone Commander Cody, Loyal to the Republic: "When another friendly Republic unit enters play" (played, deployed, created)
const codyIf = (c, u) => u !== c.me && isUnit(u) && ctrlOf(u) === c.p && hasTrait(u, 'Republic');
const codyRun = c => giveExp(c.ev.u);
A.IC27_076 = { when: [
  { ev: 'played', if: c => c.ev.t === 'unit' && codyIf(c, c.ev.u), run: codyRun },
  { ev: 'leaderDeployed', if: c => !c.ev.pilot && codyIf(c, c.ev.u), run: codyRun },
  { ev: 'created', if: c => codyIf(c, c.ev.u), run: codyRun },
] };
// Preparation (first printed in Ashes of the Empire, not in this engine yet): "When Played: Exhaust attached unit."
A.IC27_174 = { played: c => { const h = c.ev.host; if (h !== undefined && isUnit(h)) { exhaust(h); say(`${nameOf(h)} is exhausted`); } } };
// Mon Mothma, Truth is an Abyss
A.IC27_077 = { played: c => {
  attackWith(c.p, { filter: u => u !== c.me, any: true, noBase: true, kw: { overwhelm: true }, may: true, prompt: 'You may attack with another unit, even if exhausted (it gains Overwhelm and can\'t attack bases)' });
} };
// Anakin Skywalker, Destined for Darkness: the penalty ignored while he is in your discard pile (rules.js aspectPenalty)
A.IC27_078 = {
  defeated: c => {
    const deck = P(c.p).deck, vaders = deck.filter(u => nameOf(u) === 'Darth Vader');
    peek(c.p, deck.slice());
    const u = pick(c, 'Search your deck for a card named Darth Vader: reveal it and draw it', vaders, { may: true, hint: 'best' });
    if (u !== null) { moveTo(u, 'hand'); say(`${seatName(c.p)} reveals and draws ${nameOf(u)}`); }
    shuffleDeck(c.p);
  },
  discNoPenalty: (s, p, u) => card(s).own === p && nameOf(u) === 'Darth Vader',
};
// Qui-Gon Jinn, Unwavering Belief
A.IC27_079 = { played: c => { const t = pick(c, 'Give another friendly unit +2/+2 for this phase', others(c), { hint: 'ally' }); if (t !== null) stFx(t, 2, 2); } };
// Mace Windu, Dropping By (Ambush: from the card data)
A.IC27_081 = { attack: c => giveExp(c.me) };
// Padmé Amidala, With Great Pleasure
A.IC27_083 = { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) && hasAspect(u, 'Heroism') ? { p: 3, h: 3 } : null) };
// Negotiator, Prepare the Troops
A.IC27_084 = { attack: negotiator, defeated: negotiator };
// Enfys Nest, No More!
A.IC27_086 = { stat: (s, u) => {
  if (u !== s) return null;
  const a = atkNow();
  return a && a.u === s && a.t !== 'base' && isUnit(a.t) && costOfCard(a.t) <= 3 ? { p: 2, kw: { overwhelm: true } } : null;
} };
// Issue a Command
E('IC27_087', c => {
  const top = topCards(c.p, 1)[0];
  if (top !== undefined) {
    say(`${seatName(c.p)} reveals ${nameOf(top)} from the top of their deck`);
    if (unitCard(top)) { moveTo(top, 'hand'); say(`${seatName(c.p)} draws ${nameOf(top)}`); }
  }
  const t = pick(c, 'Give an Experience token to a friendly unit', mine(c), { hint: 'ally' }); if (t !== null) giveExp(t);
  if (card(c.me).z === 'disc') { addResource(c.p, c.me); say(`${seatName(c.p)} resources Issue a Command`); }
});
// Maz Kanata, It Calls to You (Hidden: from the card data)
A.IC27_089 = { when: [{ ev: 'resourced', if: c => c.ev.p === c.p, run: c => giveExp(c.me) }] };

// ---------------------------------------------------------------------------------------------
// Aggression
// ---------------------------------------------------------------------------------------------
// Eighth Brother, Ill-Fated Escape
A.IC27_099 = { defeated: c => { const t = pick(c, 'You may ready an Imperial unit', all().filter(u => hasTrait(u, 'Imperial')), { may: true, hint: 'ally' }); if (t !== null) ready(t); } };
// General Hux, Fire Ventral Cannons! (Overwhelm: from the card data)
A.IC27_101 = { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) && hasTrait(u, 'First Order') ? { p: 1, kw: { overwhelm: true } } : null) };
// Third Sister, Reckless
A.IC27_102 = { attack: c => {
  const f = pick(c, 'Deal 1 damage to a friendly ground unit', mine(c).filter(ground), { hint: 'sac' });
  const e = pick(c, 'Deal 1 damage to an enemy ground unit', foes(c).filter(ground), { hint: 'foe' });
  if (f !== null) damage(f, 1, { defer: true });
  if (e !== null) damage(e, 1, { defer: true });
  sweep();
} };
// Grand Inquisitor, How the Mighty Will Fall
A.IC27_103 = { stat: (s, u) => (u === s && isDamaged(s) ? { kw: { raid: 3, saboteur: true } } : null) };
// The Inquisitor's TIE, Would Rather Win: each player with 4 or more cards discards one (their choice)
A.IC27_104 = { attack: c => {
  const who = [c.p, ...opps(c)].filter(q => P(q).hand.length >= 4);
  const picks = who.map(q => [q, pickUnit(q, 'Discard a card from your hand (The Inquisitor\'s TIE)', P(q).hand, { hint: 'worst' })]);
  for (const [q, u] of picks) if (u !== null) discardFromHand(q, u);
} };
// Kylo Ren, Relentless (Hidden: from the card data)
A.IC27_106 = { attack: c => { if (ph().attacked.filter(u => u === c.me).length === 1) { ready(c.me); say(`${nameOf(c.me)} readies (his first attack this phase)`); } } };
// Aurra Sing, Getting Even (Hidden: from the card data)
A.IC27_107 = { action: [{ label: 'Deal 4 damage to a unit', cost: { exh: 1 }, can: () => all().length > 0, run: c => { const t = pick(c, 'Deal 4 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 4); } }] };
// Supreme Leader Snoke, Darkness Rising (Overwhelm: from the card data)
A.IC27_109 = { played: c => {
  const hit = all().filter(u => u !== c.me);
  for (const u of hit) damage(u, 4, { defer: true });
  const dying = hit.filter(u => isUnit(u) && ctrlOf(u) === c.p && remaining(u) <= 0).length;
  sweep();
  if (dying) draw(c.p, dying);
} };
// Supremacy, Destroy the Resistance
A.IC27_110 = { played: c => {
  const b = pickUnitOrBase(c.p, 'Deal damage to a base equal to half its remaining HP, rounded down', []);
  if (b === null) return;
  const q = Number(b.slice(1));
  damageBase(q, Math.floor(baseLeft(q) / 2));
} };
// Ezra Bridger, Down With the Freedom
A.IC27_113 = { attack: c => {
  const t = pick(c, 'Give another friendly Heroism unit Raid 2 for this phase', others(c).filter(u => hasAspect(u, 'Heroism')), { hint: 'ally' });
  if (t !== null) { kwFx(t, { raid: 2 }); say(`${nameOf(t)} gains Raid 2 for this phase`); }
} };
// Poe Dameron, Hero of the Resistance
A.IC27_115 = { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.u !== c.me && hasTrait(c.ev.u, 'Resistance'), run: c => stFx(c.me, 1, 0) }] };
// Black One, Draw Fire, Twice
A.IC27_116 = { played: drawOne, defeated: drawOne };
// Hera Syndulla, Against the Odds
A.IC27_117 = { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.u !== c.me && hasTrait(c.ev.u, 'Rebel'), run: c => {
  const b = pickUnitOrBase(c.p, 'Hera Syndulla: deal 1 damage to a base', []);
  if (b !== null) damageBase(Number(b.slice(1)), 1, { by: c.p, src: c.me });
} }] };
// Sabine Wren, Liberator of Krownest (Saboteur: from the card data)
A.IC27_119 = { played: c => {
  const v = choose(c.p, 'Sabine Wren: discard 2 cards from which deck?', opps(c).length === 1 ? [['me', 'Your deck'], ['opp', 'Your opponent\'s deck']] : [['me', 'Your deck'], ...opps(c).map(x => [`p${x}`, `${seatName(x)}'s deck`])]);
  const q = v === 'sopp' ? opp(c) : v === 'sme' ? c.p : Number(v.slice(2));
  const out = discardTop(q, 2);
  if (out.length) say(`${seatName(q)} discards ${out.map(u => nameOf(u)).join(' and ')} from their deck`);
  if (out.length < 2) return;
  const n = Math.abs(costOfCard(out[0]) - costOfCard(out[1]));
  if (!n) return;
  const t = pick(c, `You may deal ${n} damage to a unit`, all(), { may: true, hint: 'foe' });
  if (t !== null) damage(t, n);
} };
// Rey, Embracing Destiny
A.IC27_120 = { action: [{ label: 'Attack with a unit (+2/+0 for this attack)', cost: { res: 1, discard: 1 }, can: c => mine(c).some(u => canAttack(u)), run: c => attackWith(c.p, { p: 2, prompt: 'Attack with a unit (+2/+0 for this attack)' }) }] };
// The Ghost, Whale Watching (Overwhelm: from the card data): c.ev.hu, the unit that damaged the base (core.js damageBase)
A.IC27_122 = { when: [{ ev: 'baseDamage', if: c => c.ev.p !== c.p && c.ev.hu !== undefined && isUnit(c.ev.hu) && ctrlOf(c.ev.hu) === c.p && P(c.p).hand.length <= 7, may: 'draw a card (7 or fewer cards in hand)', run: c => draw(c.p, 1) }] };
// Jyn Erso, Her Father's Revenge (Saboteur: from the card data)
A.IC27_123 = { played: c => {
  for (const u of upToCost(c, 'Ready a unit (it gains Saboteur for this phase)', all(), 3, 7, { hint: 'ally' })) { ready(u); kwFx(u, { saboteur: true }); say(`${nameOf(u)} gains Saboteur for this phase`); }
} };
// K-2SO, Evacuate the Vault Door
A.IC27_124 = { defeated: c => {
  for (const u of foes(c)) damage(u, 5, { defer: true });
  for (const q of opps(c)) damageBase(q, 5, { by: c.p });
  sweep();
} };
// Saw Gerrera, For the Cause
A.IC27_126 = { attack: c => {
  const t = pick(c, 'You may double another friendly unit\'s power for this phase', others(c), { may: true, hint: 'ally' });
  if (t !== null) stFx(t, power(t), 0);
} };
// Act of Aggression
E('IC27_127', c => {
  draw(c.p, 1);
  const t = pick(c, 'You may deal 3 damage to a unit', all(), { may: true, hint: 'foe' }); if (t !== null) damage(t, 3);
  const f = pick(c, 'Give a friendly unit +3/+0 and Overwhelm for this phase', mine(c), { hint: 'ally' });
  if (f !== null) { stFx(f, 3, 0); kwFx(f, { overwhelm: true }); }
});

// ---------------------------------------------------------------------------------------------
// Cunning
// ---------------------------------------------------------------------------------------------
// Banshee, Scream Machine
A.IC27_138 = { attack: c => {
  if (!yn(c.p, 'Banshee: search the top 5 cards of your deck for a non-unit card and put it on top?', { src: c.me })) return;
  const top = topCards(c.p, 5);
  peek(c.p, top);
  const u = pick(c, 'Choose a non-unit card to reveal and put on top of your deck', top.filter(x => !unitCard(x)), { may: true, hint: 'best' });
  bottomRandom(top.filter(x => x !== u));
  if (u !== null) { moveTo(u, 'deck'); say(`${seatName(c.p)} reveals ${nameOf(u)} and puts it on top of their deck`); }
} };
// Greedo, Big-Timer (Ambush: from the card data): rules.js doAttack reads dmgLast
A.IC27_142 = { dmgLast: true };
// Wat Tambor, Warped Warbling (Sentinel: from the card data)
A.IC27_143 = { played: c => { attackWith(c.p, { may: true, prompt: 'You may attack with a unit' }); } };
// Jango Fett, Straight Shooter (Ambush: from the card data)
A.IC27_144 = { defeated: c => {
  const d = pick(c, 'You may discard a card from your hand (then return an event from your discard pile to your hand)', P(c.p).hand, { may: true, hint: 'worst' });
  if (d === null) return;
  discardFromHand(c.p, d);
  const e = pick(c, 'Return an event from your discard pile to your hand', P(c.p).disc.filter(u => data(u).t === 'event'), { hint: 'best' });
  if (e !== null) { moveTo(e, 'hand'); say(`${seatName(c.p)} returns ${nameOf(e)} to their hand`); }
} };
// Poggle the Lesser, Secret Designs
A.IC27_145 = { attack: c => {
  if (canPayN(c.p) < 1 || !P(c.p).hand.length || !yn(c.p, 'Poggle the Lesser: pay 1 resource and discard a card from your hand (the next card you play this phase costs 3 less)?', { src: c.me })) return;
  pay(c.p, 1);
  const d = pick(c, 'Discard a card from your hand', P(c.p).hand, { hint: 'worst' }); if (d !== null) discardFromHand(c.p, d);
  nextCardLess(c, 3);
} };
// Boba Fett, Compensated if He Dies: "When Attack Ends: if the defending unit was defeated, you may ready 2 resources"
A.IC27_146 = { completes: c => {
  if (!c.ev.defeated || !P(c.p).res.some(u => card(u).x) || !yn(c.p, 'Boba Fett: ready 2 resources?', { src: c.me })) return;
  readyOneRes(c.p); readyOneRes(c.p);
} };
// Asajj Ventress, Death From Above: from the hand (rules.js deathFromAbove)
A.IC27_147 = { dfa: { cost: 5, asp: ['Cunning', 'Villainy'] } };
// Count Dooku, Silver-Tongued: limitReady (rules.js endRegroup)
A.IC27_148 = { limitReady: true, played: c => { const t = pick(c, 'You may exhaust a unit', all(), { may: true, hint: 'foe' }); if (t !== null) exhaust(t); } };
// The Invisible Hand, Confederate Might
A.IC27_149 = { played: invisibleHand, defeated: invisibleHand };
// R2-D2, The First Protagonist: choose one
A.IC27_151 = { attack: c => {
  const v = choose(c.p, 'R2-D2: choose one', [['res', 'Ready a resource'], ['dmg', 'Deal 1 damage to a ground unit'], ['look', 'Look at the top card of your deck (you may discard it)']]).slice(1);
  if (v === 'res') readyAResource(c, false);
  else if (v === 'dmg') { const t = pick(c, 'Deal 1 damage to a ground unit', all().filter(ground), { hint: 'foe' }); if (t !== null) damage(t, 1); }
  else {
    const top = topCards(c.p, 1)[0]; if (top === undefined) return;
    peek(c.p, [top]);
    if (yn(c.p, `The top card of your deck is ${nameOf(top)}: discard it?`, { yes: 'Discard it', no: 'Leave it on top' })) { discardTop(c.p, 1); say(`${seatName(c.p)} discards ${nameOf(top)} from their deck`); }
  }
} };
// Han Solo, Gamblin' Man (Saboteur: from the card data)
A.IC27_155 = { played: c => {
  const top = topCards(c.p, 10);
  peek(c.p, top);
  const u = pick(c, 'Choose a card to draw', top, { hint: 'best' });
  if (u !== null) { moveTo(u, 'hand'); say(`${seatName(c.p)} draws a card from the top 10 of their deck`); }
  bottomRandom(top.filter(x => x !== u));
  const h = P(c.p).hand;
  if (h.length) discardFromHand(c.p, h[Math.floor(rnd() * h.length)]);
} };
// The Mandalorian, From the Shadows (Shielded: from the card data)
A.IC27_157 = { attack: c => { const t = c.ev.t; if (t !== 'base' && isUnit(t) && card(t).x) { addFx({ k: 'st', u: t, p: -4, h: 0, until: 'attack' }); say(`${nameOf(t)} gets -4/-0 for this attack`); } } };
// Millennium Falcon, Ya-Hoo!: "When Attack Ends"
const smallFriend = c => mine(c).filter(u => costOfCard(u) <= 3);
A.IC27_158 = { completes: c => {
  if (!smallFriend(c).length || canPayN(c.p) < 1 || !yn(c.p, 'Millennium Falcon: pay 1 resource to return a friendly unit that costs 3 or less to its owner\'s hand (and maybe play it for free)?', { src: c.me })) return;
  pay(c.p, 1);
  const t = pick(c, 'Return a friendly unit that costs 3 or less to its owner\'s hand', smallFriend(c), { hint: 'ally' });
  if (t === null || !bounce(t)) return;
  if (card(t).z === 'hand' && ownerOf(t) === c.p && canPlay(c.p, t, { free: true }) && yn(c.p, `Play ${nameOf(t)} for free?`, { yes: 'Play it for free', no: 'Keep it in hand' })) playCard(c.p, t, { free: true });
} };
// Princess Leia, Calculated Distraction
A.IC27_159 = { played: leiaExhaust, attack: leiaExhaust };
// Tantive IV, For Alderaan
A.IC27_160 = { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) && hasTrait(u, 'Rebel') ? { kw: { raid: 2, saboteur: true } } : null) };
// Chewbacca, Cool Backpack (Sentinel: from the card data)
A.IC27_162 = { stat: (s, u) => (u === s && isDamaged(s) ? { p: 4 } : null) };
// Bo-Katan Kryze, Right Place, Right Time (Shielded: from the card data)
A.IC27_163 = { played: c => { for (const u of foes(c)) stFx(u, -7, 0); } };
// Luke Skywalker, Overplaying His Hand
A.IC27_165 = { played: c => {
  const t = pick(c, 'You may put an enemy non-leader unit on the bottom of its owner\'s deck (its owner draws 2 cards)', foes(c).filter(nonLeader), { may: true, hint: 'foe' });
  if (t === null) return;
  const q = ownerOf(t);
  if (toDeckBottom(t)) draw(q, 2);
} };
// I've Got A Bad Feeling
E('IC27_166', c => {
  const t = pick(c, 'Return a non-leader unit to its owner\'s hand', all().filter(nonLeader), { hint: 'foe' }); if (t !== null) bounce(t);
  const f = pick(c, 'Give a Shield token to a friendly unit', mine(c), { hint: 'ally' }); if (f !== null) giveShield(f);
});
// Lando Calrissian, Check This Out
A.IC27_167 = { played: c => {
  const n = Math.min(3, P(c.p).res.length);
  const back = pickMany(c.p, 'Return a friendly resource to its owner\'s hand', P(c.p).res, n, { min: n, hint: 'res' });
  for (const r of back) moveTo(r, 'hand');
  if (back.length) say(`${seatName(c.p)} returns ${back.length} resource${back.length === 1 ? '' : 's'} to hand`);
  const add = pickMany(c.p, 'You may resource a card from your hand', P(c.p).hand, 3, { hint: 'worst' });
  for (const u of add) addResource(c.p, u);
  if (add.length) say(`${seatName(c.p)} resources ${add.length} card${add.length === 1 ? '' : 's'} from their hand`);
} };
// Cunning Ploy
E('IC27_168', c => {
  const q = pickOpp(c, 'Cunning Ploy: look at which opponent\'s hand?');
  const h = P(q).hand.slice(); peek(c.p, h);
  const d = pick(c, 'You may discard a card from your opponent\'s hand (they draw a card)', h, { may: true, hint: 'best' });
  if (d !== null) { discardFromHand(q, d); draw(q, 1); }
  const t = pick(c, 'Exhaust an enemy unit', foes(c), { hint: 'foe' }); if (t !== null) exhaust(t);
  attackWith(c.p, { p: 3, may: true, prompt: 'You may attack with a unit (+3/+0 for this attack)' });
});
// Razor Crest, Stay Off the Ice: noWD (core.js defeat)
A.IC27_172 = { noWD: true };

// ---------------------------------------------------------------------------------------------
// Villainy and Heroism
// ---------------------------------------------------------------------------------------------
// Morgan Elsbeth, Tales Based on Truths
A.IC27_179 = { attack: c => {
  const top = topCards(c.p, 1)[0]; if (top === undefined) return;
  say(`${seatName(c.p)} reveals ${nameOf(top)} from the top of their deck`);
  if (costOfCard(top) >= 6) { moveTo(top, 'hand'); say(`${seatName(c.p)} draws ${nameOf(top)}`); } else { discardTop(c.p, 1); say(`${seatName(c.p)} discards ${nameOf(top)}`); }
} };
// Jar Jar Binks, Bumbling Representative
A.IC27_187 = { attack: c => {
  const [u] = discardTop(c.p, 1); if (u === undefined) return;
  say(`${seatName(c.p)} discards ${nameOf(u)} from their deck`);
  if (costOfCard(u) >= 6) { addFx({ k: 'st', u: c.me, p: 4, h: 0, until: 'attack' }); say(`${nameOf(c.me)} gets +4/+0 for this attack`); }
} };

