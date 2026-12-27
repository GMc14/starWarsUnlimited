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

const others = (st, c) => mine(st, c).filter(u => u !== c.me);
const unitCard = (st, u) => data(st, u).t === 'unit';
/** Ready one exhausted resource of player q. */
const readyOneRes = (st, q) => { const r = P(st, q).res.find(u => card(st, u).x); if (r === undefined) return false; ready(st, r); say(st, `${seatName(st, q)} readies a resource`); return true; };
/** "Ready a resource": Forceteki lets the player choose whose (TargetMode.Player). */
const readyAResource = (st, c, may) => {
  if (!players(st).some(q => P(st, q).res.some(u => card(st, u).x))) return;
  if (may && !yn(st, c.p, 'Ready a resource?', { src: c.me })) return;
  const q = players(st).filter(x => P(st, x).res.some(u => card(st, u).x));
  const who = q.length === 1 ? q[0] : pickPlayer(st, c.p, 'Ready a resource of which player?');
  if (who !== null) readyOneRes(st, who);
};
/** "Resource the top card of your deck". */
const resourceTop = (st, p) => { const top = topCards(st, p, 1)[0]; if (top === undefined) return; addResource(st, p, top); say(st, `${seatName(st, p)} resources the top card of their deck`); };
/** Return a resource p controls to its owner's hand. */
const resToHand = (st, p, prompt, may) => {
  const r = pickUnit(st, p, prompt, P(st, p).res, { may, hint: 'res' });
  if (r === null) return null;
  moveTo(st, r, 'hand'); say(st, `${seatName(st, p)} returns a resource to ${seatName(st, ownerOf(st, r))}'s hand`);
  return r;
};
/** Draw a card, then put a card from your hand on the top or bottom of your deck (Princess Leia). */
function drawThenStack(st, c) {
  draw(st, c.p, 1);
  const t = pick(st, c, 'Put a card from your hand on the top or bottom of your deck', P(st, c.p).hand, { hint: 'worst' });
  if (t === null) return;
  const v = choose(st, c.p, `Put ${nameOf(st, t)} on`, [['top', 'The top of your deck'], ['bottom', 'The bottom of your deck']]);
  moveTo(st, t, v === 'sbottom' ? 'deckBottom' : 'deck');
  say(st, `${seatName(st, c.p)} puts a card from their hand on the ${v === 'sbottom' ? 'bottom' : 'top'} of their deck`);
}
/** Put a unit in play on the bottom of its owner's deck (a leader is defeated). */
function toDeckBottom(st, u) {
  if (!isUnit(st, u)) return false;
  if (isLeader(st, u)) return defeat(st, u);
  const lki = leavePlay(st, u, 'deckBottom');
  say(st, `${lki.n} goes to the bottom of ${seatName(st, lki.own)}'s deck`);
  ph(st).left.push({ u, ctrl: lki.ctrl });
  emit(st, 'leavesPlay', { u, ...lki });
  return true;
}
/** Up to n units (cands) whose combined cost is at most max, chosen one at a time (o.same: all in one arena). */
function upToCost(st, c, prompt, cands, n, max, o = {}) {
  const got = [];
  while (got.length < n) {
    const used = got.reduce((s, u) => s + costOfCard(st, u), 0);
    const cs = cands.filter(u => !got.includes(u) && used + costOfCard(st, u) <= max && (!o.same || !got.length || arenaOf(st, u) === arenaOf(st, got[0])));
    const u = pick(st, c, `${prompt} (${got.length + 1} of up to ${n}; combined cost ${max} or less)`, cs, { may: true, hint: o.hint || 'any' });
    if (u === null) break;
    got.push(u);
  }
  return got;
}
/** A unit with the most power among p's units (tied: p chooses). */
function strongest(st, c) {
  const us = mine(st, c); if (!us.length) return null;
  const top = Math.max(...us.map(x => power(st, x)));
  return pick(st, c, 'Give an Experience token to the friendly unit with the most power', us.filter(u => power(st, u) === top), { hint: 'ally' });
}
/** "Give an Experience token to another friendly unit. It gains Sentinel for this phase" (Grand Admiral Thrawn). */
const thrawn = (st, c) => {
  const t = pick(st, c, 'You may give an Experience token to another friendly unit (it gains Sentinel for this phase)', others(st, c), { may: true, hint: 'ally' });
  if (t === null) return;
  giveExp(st, t); kwFx(st, t, { sentinel: true }); say(st, `${nameOf(st, t)} gains Sentinel for this phase`);
};
/** "The next card you play this phase costs n less." */
const nextCardLess = (st, c, n) => { addFx(st, { k: 'cost', p: c.p, n: -n, once: 1, until: 'phase' }); say(st, `The next card ${seatName(st, c.p)} plays this phase costs ${n} less`); };
/** Exhaust up to 2 units in the same arena with combined cost 4 or less (Princess Leia, Calculated Distraction). */
const leiaExhaust = (st, c) => { for (const u of upToCost(st, c, 'Exhaust a unit', all(st), 2, 4, { same: true, hint: 'foe' })) exhaust(st, u); };
/** Resource the top card of your deck. Then, you may return a friendly resource to its owner's hand (Negotiator). */
const negotiator = (st, c) => { resourceTop(st, c.p); resToHand(st, c.p, 'You may return a friendly resource to its owner\'s hand', true); };
/** The Invisible Hand */
const invisibleHand = (st, c) => nextCardLess(st, c, 9);
/** Black One */
const drawOne = (st, c) => draw(st, c.p, 1);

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
  IC27_141: 'LOF_181', IC27_174: 'ASH_228',IC27_150: 'SHD_193', IC27_152: 'SEC_199', IC27_154: 'SHD_196', IC27_156: 'LOF_194', IC27_161: 'IBH_010',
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
  lead: { action: [{ label: 'Draw a card and heal 2 damage from your base', cost: { res: 1, exh: 1, defeatFriendly: 1 }, run: (st, c) => { draw(st, c.p, 1); healBase(st, c.p, 2); } }] },
  unit: { attack: (st, c) => {
    const t = pick(st, c, 'You may defeat another friendly unit (then draw a card and heal 2 damage from your base)', others(st, c), { may: true, hint: 'sac' });
    if (t !== null && defeat(st, t)) { draw(st, c.p, 1); healBase(st, c.p, 2); }
  } },
};
// Rey, In Balance
const reyExp = (st, c, may) => { const t = pick(st, c, `${may ? 'You may give' : 'Give'} an Experience token to a damaged unit`, all(st).filter(x => isDamaged(st, x)), { may, hint: 'ally' }); if (t !== null) giveExp(st, t); };
A.IC27_002 = {
  lead: { action: [{ label: 'Give an Experience token to a damaged unit', cost: { res: 1, exh: 1 }, can: st => all(st).some(x => isDamaged(st, x)), run: (st, c) => reyExp(st, c, false) }] },
  unit: { attack: (st, c) => reyExp(st, c, true) },
};
// Kylo Ren, Supreme Leader
A.IC27_003 = {
  lead: { action: [{ label: 'Give an Experience token to a unit', cost: { exh: 1, discard: 1 }, can: st => all(st).length > 0, run: (st, c) => { const t = pick(st, c, 'Give an Experience token to a unit', all(st), { hint: 'ally' }); if (t !== null) giveExp(st, t); } }] },
  unit: { deployed: (st, c) => {
    const t = pick(st, c, 'You may return a unit from your discard pile to your hand', P(st, c.p).disc.filter(x => unitCard(st, x)), { may: true, hint: 'best' });
    if (t !== null) { moveTo(st, t, 'hand'); say(st, `${seatName(st, c.p)} returns ${nameOf(st, t)} from their discard pile to their hand`); }
  } },
};
// Mace Windu, Here With Backup (unit side: Restore 2, from the card data)
A.IC27_004 = {
  lead: { action: [{ label: 'Attack with a unit (it gains Restore 2 for this attack)', cost: { res: 1, exh: 1 }, can: (st, c) => mine(st, c).some(u => canAttack(st, u)), run: (st, c) => attackWith(st, c.p, { kw: { restore: 2 }, prompt: 'Attack with a unit (it gains Restore 2 for this attack)' }) }] },
  unit: { deployed: (st, c) => resourceTop(st, c.p) },
};
// Darth Maul, Mechanism of Menace
A.IC27_005 = {
  lead: { action: [{ label: 'Deal 1 damage to a unit', cost: { res: 1, exh: 1 }, can: st => all(st).length > 0, run: (st, c) => { const t = pick(st, c, 'Deal 1 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 1); } }] },
  unit: { attack: (st, c) => { const t = pick(st, c, 'You may deal 1 damage to a unit', all(st), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 1); } },
};
// Luke Skywalker, I Have to Face Him: "Draw 2 more cards in your starting hand" (rules.js startHand); unit side: Overwhelm
A.IC27_006 = {
  lead: { startHand: 2 },
  unit: { attack: (st, c) => {
    const t = pick(st, c, 'You may discard a card from your hand (Luke Skywalker gets +2/+0 for this attack)', P(st, c.p).hand, { may: true, hint: 'worst' });
    if (t === null) return;
    discardFromHand(st, c.p, t);
    addFx(st, { k: 'st', u: c.me, p: 2, h: 0, until: 'attack' }); say(st, `${nameOf(st, c.me)} gets +2/+0 for this attack`);
  } },
};
// Asajj Ventress, Bald and Beautiful
A.IC27_007 = {
  lead: { action: [{ label: 'Attack with a unit; if it survives, you may ready a resource', cost: { exh: 1 }, can: (st, c) => mine(st, c).some(u => canAttack(st, u)), run: (st, c) => {
    let who = null;
    attackWith(st, c.p, { before: u => { who = u; } });
    if (who !== null && isUnit(st, who)) readyAResource(st, c, true);
  } }] },
  unit: { attack: (st, c) => readyAResource(st, c, true) },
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
A.IC27_013 = { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && hasTrait(st, u, 'Separatist') ? { kw: { restore: 1 } } : null) };
// Dryden Vos, Thumb-Spiking the Scale
A.IC27_014 = { attack: (st, c) => {
  const t = pick(st, c, 'You may deal 1 damage to a friendly unit (if it survives, it gets an Experience token)', mine(st, c), { may: true, hint: 'sac' });
  if (t !== null && damage(st, t, 1) > 0 && isUnit(st, t)) giveExp(st, t);
} };
// Soulless One, Soulless Fun: the -3/-0 lasts while Soulless One is in play (fx src: core.js leavePlay ends it)
A.IC27_019 = { played: (st, c) => {
  const t = pick(st, c, 'Choose an enemy ground unit: it gets -3/-0 while Soulless One is in play', foes(st, c).filter(x => ground(st, x)), { hint: 'foe' });
  if (t === null) return;
  addFx(st, { k: 'st', u: t, p: -3, h: 0, src: c.me }); say(st, `${nameOf(st, t)} gets -3/-0 while Soulless One is in play`);
} };
// General Grievous, Four-Armed Menace: each choice once a phase (ph.grievous[uid])
A.IC27_021 = { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'upgrade' && c.ev.host === c.me, run: (st, c) => {
  const h = ph(st); h.grievous = h.grievous || {};
  const used = h.grievous[c.me] = h.grievous[c.me] || [];
  const modes = [['exp', `Give an Experience token to ${nameOf(st, c.me)}`], ['heal', 'Heal 3 damage from your base'], ['draw', 'Draw a card']].filter(m => !used.includes(m[0]));
  if (!modes.length) return;
  const v = choose(st, c.p, 'General Grievous: choose one that hasn\'t been chosen this phase', modes).slice(1);
  used.push(v);
  if (v === 'exp') giveExp(st, c.me); else if (v === 'heal') healBase(st, c.p, 3); else draw(st, c.p, 1);
} }] };
// Moff Gideon, Cold Calling
A.IC27_022 = { costSelf: (st, u, p) => (ph(st).defeated.some(d => d.ctrl === p) ? -2 : 0) };
// Grand Moff Tarkin, Cracking Down on Lothal
A.IC27_023 = { stat: (st, s, u) => (ctrlOf(st, u) === ctrlOf(st, s) && hasKw(st, u, 'sentinel') ? { p: 1, h: 1 } : null) };
// Grand Admiral Thrawn, Listen to Me Carefully
A.IC27_024 = { played: thrawn, attack: thrawn, defeated: thrawn };
// Darth Sidious, Move Against the Jedi
A.IC27_026 = { when: [{ ev: 'baseHealed', if: (st, c) => c.ev.p === c.p && c.ev.by === c.p && c.ev.n > 0 && foes(st, c).length > 0, run: (st, c) => {
  const t = pick(st, c, `Deal ${c.ev.n} damage to an enemy unit`, foes(st, c), { hint: 'foe' }); if (t !== null) damage(st, t, c.ev.n);
} }] };
// Chimaera, Grand Admiral's Might (Shielded: its Shield token is already on it as When Played resolves)
const upgradesCount = (st, u) => card(st, u).ups.length + card(st, u).ex + card(st, u).sh;
A.IC27_029 = { played: (st, c) => {
  for (const u of mine(st, c)) { const n = upgradesCount(st, u); if (n) giveExp(st, u, n); }
  // friendly upgrades: the tokens on friendly units and every upgrade card c.p controls
  const n = mine(st, c).reduce((s, u) => s + card(st, u).ex + card(st, u).sh, 0) + all(st).reduce((s, u) => s + card(st, u).ups.filter(x => ctrlOf(st, x) === c.p).length, 0);
  healBase(st, c.p, n);
} };
// BB-8, Frazzled Friend
A.IC27_031 = { attack: (st, c) => {
  const f = pick(st, c, 'Heal 1 damage from a friendly unit (if you do, deal 1 damage to an enemy unit)', mine(st, c), { hint: 'heal' });
  if (f === null || heal(st, f, 1) <= 0) return;
  const t = pick(st, c, 'Deal 1 damage to an enemy unit', foes(st, c), { hint: 'foe' }); if (t !== null) damage(st, t, 1);
} };
// Obi-Wan's Interceptor, Nothing Too Fancy
A.IC27_034 = { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && hasTrait(st, u, 'Republic') ? { h: 1 } : null) };
// Yoda, A Disturbing Puzzle: combat damage to it (noCombatDmg) and by it (noDealCombat) is prevented for this phase
A.IC27_035 = { attack: (st, c) => {
  const t = pick(st, c, 'You may choose an enemy unit: prevent all combat damage dealt to and by it this phase', foes(st, c), { may: true, hint: 'foe' });
  if (t === null) return;
  addFx(st, { k: 'noCombatDmg', u: t, until: 'phase' }); addFx(st, { k: 'noDealCombat', u: t, until: 'phase' });
  say(st, `All combat damage dealt to and by ${nameOf(st, t)} is prevented this phase`);
} };
// Finn, Stand and Fight
A.IC27_037 = { stat: (st, s, u) => (u === s && isUpgraded(st, s) ? { kw: { restore: 2 } } : null) };
// Admiral Holdo, We Are the Spark
A.IC27_038 = { regroupDraw: 1 };
// Ahsoka Tano, Not on My Death Watch
A.IC27_039 = { played: (st, c) => { const t = pick(st, c, 'You may defeat a unit that costs 3 or less', all(st).filter(u => costOfCard(st, u) <= 3), { may: true, hint: 'foe' }); if (t !== null) defeat(st, t); } };
// Rose Tico, In the Fight
A.IC27_040 = { attack: (st, c) => { const t = pick(st, c, 'You may give a Shield token to another Resistance unit', all(st).filter(u => u !== c.me && hasTrait(st, u, 'Resistance')), { may: true, hint: 'ally' }); if (t !== null) giveShield(st, t); } };
// Obi-Wan Kenobi, I Sense a Trap: "you may choose one"
A.IC27_042 = { played: (st, c) => {
  const back = P(st, c.p).disc.filter(u => unitCard(st, u) && ph(st).defeated.some(d => d.u === u) && canPlay(st, c.p, u, { reduce: 5 }));
  const entered = [...new Set((ph(st).entered || []).map(e => e.u))].filter(x => isUnit(st, x));
  const modes = [];
  if (back.length) modes.push(['play', 'Play a unit that was defeated this phase from your discard pile (it costs 5 less)']);
  if (entered.length) modes.push(['shrink', 'A unit that entered play this phase gets -5/-5 for this phase']);
  if (!modes.length) return;
  const v = ask1Mode(st, c, 'Obi-Wan Kenobi: you may choose one', modes);
  if (v === 'play') { const u = pick(st, c, 'Play a unit that was defeated this phase (it costs 5 less)', back, { hint: 'best' }); if (u !== null) playCard(st, c.p, u, { reduce: 5 }); }
  if (v === 'shrink') { const t = pick(st, c, 'Give a unit that entered play this phase -5/-5', entered, { hint: 'foe' }); if (t !== null) stFx(st, t, -5, -5); }
} };
/** Choose one of modes, or none ("you may"). */
const ask1Mode = (st, c, prompt, modes) => { const v = choose(st, c.p, prompt, [...modes, ['none', 'Neither']]); return v ? v.slice(1) : 'none'; };
// Raddus, Hope of the Resistance
A.IC27_043 = { costMod: (st, s, p) => (ctrlOf(st, s) !== p && card(st, s).x ? 3 : 0) };
// Qi'ra, Survivor
A.IC27_045 = {
  played: (st, c) => giveExp(st, c.me, 2),
  defeated: (st, c) => {
    const n = (c.ev.lki && c.ev.lki.ex) || 0;
    if (!n) return;
    const t = pick(st, c, `You may give ${n === 1 ? 'an Experience token' : `${n} Experience tokens`} to a unit`, all(st), { may: true, hint: 'ally' });
    if (t !== null) giveExp(st, t, n);
  },
};
// Vigilant Defense
E('IC27_046', (st, c) => {
  const f = pick(st, c, 'Give a friendly unit +0/+3 and Sentinel for this phase', mine(st, c), { hint: 'ally' });
  if (f !== null) { stFx(st, f, 0, 3); kwFx(st, f, { sentinel: true }); }
  const h = pickUnitOrBase(st, c.p, 'Heal 3 damage from a friendly unit or base', mine(st, c), { bases: [c.p] });
  if (h !== null) { if (typeof h === 'string') healBase(st, c.p, 3); else heal(st, h, 3); }
  const t = pick(st, c, 'Defeat an enemy unit with 3 or less remaining HP', foes(st, c).filter(u => remaining(st, u) <= 3), { hint: 'foe' });
  if (t !== null) defeat(st, t);
});
// Dexter Jettster, OBI-WANNNN!!!
A.IC27_049 = { attack: (st, c) => {
  if (canPayN(st, c.p) < 1 || !yn(st, c.p, 'Dexter Jettster: pay 1 resource to look at the top 3 cards of your deck (any of them to the bottom, the rest back in any order)?', { src: c.me })) return;
  pay(st, c.p, 1);
  rearrangeTop(st, c.p, 3);
} };

// ---------------------------------------------------------------------------------------------
// Command
// ---------------------------------------------------------------------------------------------
// Allegiant General Pryde, Heartless Efficiency
A.IC27_056 = { defeated: (st, c) => { const t = strongest(st, c); if (t !== null) giveExp(st, t); } };
// Director Krennic, Architect of Annihilation
const bigUnit = (st, u) => unitCard(st, u) && costOfCard(st, u) >= 7;
A.IC27_057 = { action: [{ label: 'Play a unit that costs 7 or more from your hand (it costs 2 less)', cost: { exh: 1 }, can: (st, c) => P(st, c.p).hand.some(u => bigUnit(st, u) && canPlay(st, c.p, u, { reduce: 2 })), run: (st, c) => playFromHand(st, c.p, { filter: x => bigUnit(st, x), reduce: 2, prompt: 'Play a unit that costs 7 or more (it costs 2 less)' }) }] };
// Jabba the Hutt, Bounties Left and Right: { k: 'vsAttacker' } (core.js calc)
A.IC27_060 = { action: [{ label: 'Choose an enemy unit: for this phase, while it is defending, the attacker gets +4/+0', cost: { exh: 1 }, can: (st, c) => foes(st, c).length > 0, run: (st, c) => {
  const t = pick(st, c, 'Choose an enemy unit: while it is defending this phase, the attacker gets +4/+0', foes(st, c), { hint: 'foe' });
  if (t !== null) { addFx(st, { k: 'vsAttacker', t, p: 4, until: 'phase' }); say(st, `For this phase, units attacking ${nameOf(st, t)} get +4/+0`); }
} }] };
// Admiral Motti, Conan in Command (Hidden: from the card data)
A.IC27_062 = { attack: (st, c) => { for (const u of others(st, c).filter(x => hasTrait(st, x, 'Imperial'))) giveExp(st, u); } };
// Kylo's TIE Silencer, Follow My Lead: "When this unit is discarded from your hand" (onDiscard, A Lawless Time's hook)
A.IC27_063 = { onDiscard: (st, c) => {
  if (c.ev.from !== 'hand' || card(st, c.me).z !== 'disc') return;
  addFx(st, { k: 'playDisc', p: c.p, u: c.me, until: 'phase' }); say(st, `${seatName(st, c.p)} may play Kylo's TIE Silencer from their discard pile this phase`);
} };
// Mother Talzin, The Time Has Come
A.IC27_066 = { played: (st, c) => {
  const cands = P(st, c.p).disc.filter(u => unitCard(st, u) && hasAspect(st, u, 'Villainy') && costOfCard(st, u) <= 4 && canPlay(st, c.p, u, { free: true }));
  const u = pick(st, c, 'You may play a Villainy unit that costs 4 or less from your discard pile for free', cands, { may: true, hint: 'best' });
  if (u === null) return;
  const n = costOfCard(st, u), night = hasTrait(st, u, 'Night') || hasTrait(st, u, 'Undead');
  playCard(st, c.p, u, { free: true });
  if (!night && isUnit(st, c.me)) damage(st, c.me, n);
} };
// Darth Vader, Useless to Resist (Ambush: from the card data)
A.IC27_067 = { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) ? { kw: { ambush: true } } : null) };
// Devastator, Lord Vader's Flagship (Overwhelm: from the card data)
A.IC27_068 = { played: (st, c) => {
  const top = topCards(st, c.p, 5);
  peek(st, c.p, top);
  const u = pick(st, c, 'Choose a Villainy unit that costs 12 or less to play for free', top.filter(x => unitCard(st, x) && hasAspect(st, x, 'Villainy') && costOfCard(st, x) <= 12 && canPlay(st, c.p, x, { free: true })), { may: true, hint: 'best' });
  bottomRandom(st, top.filter(x => x !== u));
  if (u !== null) playCard(st, c.p, u, { free: true });
} };
// C-3PO, Impulse Buy
A.IC27_070 = { action: [{ label: 'Give an Experience token to another unit; then, if it has 6 or more power, draw a card', cost: { exh: 1 }, can: (st, c) => all(st).some(u => u !== c.me), run: (st, c) => {
  const t = pick(st, c, 'Give an Experience token to another unit', all(st).filter(u => u !== c.me), { hint: 'ally' });
  if (t === null) return;
  giveExp(st, t);
  if (isUnit(st, t) && power(st, t) >= 6) draw(st, c.p, 1);
} }] };
// Avar Kriss, For Light and Life
A.IC27_071 = { stat: (st, s, u) => (u === s ? { kw: { raid: units(st, ctrlOf(st, s)).length - 1 } } : null) };
// Clone Commander Cody, Loyal to the Republic: "When another friendly Republic unit enters play" (played, deployed, created)
const codyIf = (st, c, u) => u !== c.me && isUnit(st, u) && ctrlOf(st, u) === c.p && hasTrait(st, u, 'Republic');
const codyRun = (st, c) => giveExp(st, c.ev.u);
A.IC27_076 = { when: [
  { ev: 'played', if: (st, c) => c.ev.t === 'unit' && codyIf(st, c, c.ev.u), run: codyRun },
  { ev: 'leaderDeployed', if: (st, c) => !c.ev.pilot && codyIf(st, c, c.ev.u), run: codyRun },
  { ev: 'created', if: (st, c) => codyIf(st, c, c.ev.u), run: codyRun },
] };
// Mon Mothma, Truth is an Abyss
A.IC27_077 = { played: (st, c) => {
  attackWith(st, c.p, { filter: u => u !== c.me, any: true, noBase: true, kw: { overwhelm: true }, may: true, prompt: 'You may attack with another unit, even if exhausted (it gains Overwhelm and can\'t attack bases)' });
} };
// Anakin Skywalker, Destined for Darkness: the penalty ignored while he is in your discard pile (rules.js aspectPenalty)
A.IC27_078 = {
  defeated: (st, c) => {
    const deck = P(st, c.p).deck, vaders = deck.filter(u => nameOf(st, u) === 'Darth Vader');
    peek(st, c.p, deck.slice());
    const u = pick(st, c, 'Search your deck for a card named Darth Vader: reveal it and draw it', vaders, { may: true, hint: 'best' });
    if (u !== null) { moveTo(st, u, 'hand'); say(st, `${seatName(st, c.p)} reveals and draws ${nameOf(st, u)}`); }
    shuffleDeck(st, c.p);
  },
  discNoPenalty: (st, s, p, u) => card(st, s).own === p && nameOf(st, u) === 'Darth Vader',
};
// Qui-Gon Jinn, Unwavering Belief
A.IC27_079 = { played: (st, c) => { const t = pick(st, c, 'Give another friendly unit +2/+2 for this phase', others(st, c), { hint: 'ally' }); if (t !== null) stFx(st, t, 2, 2); } };
// Mace Windu, Dropping By (Ambush: from the card data)
A.IC27_081 = { attack: (st, c) => giveExp(st, c.me) };
// Padmé Amidala, With Great Pleasure
A.IC27_083 = { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && hasAspect(st, u, 'Heroism') ? { p: 3, h: 3 } : null) };
// Negotiator, Prepare the Troops
A.IC27_084 = { attack: negotiator, defeated: negotiator };
// Enfys Nest, No More!
A.IC27_086 = { stat: (st, s, u) => {
  if (u !== s) return null;
  const a = atkNow(st);
  return a && a.u === s && a.t !== 'base' && isUnit(st, a.t) && costOfCard(st, a.t) <= 3 ? { p: 2, kw: { overwhelm: true } } : null;
} };
// Issue a Command
E('IC27_087', (st, c) => {
  const top = topCards(st, c.p, 1)[0];
  if (top !== undefined) {
    say(st, `${seatName(st, c.p)} reveals ${nameOf(st, top)} from the top of their deck`);
    if (unitCard(st, top)) { moveTo(st, top, 'hand'); say(st, `${seatName(st, c.p)} draws ${nameOf(st, top)}`); }
  }
  const t = pick(st, c, 'Give an Experience token to a friendly unit', mine(st, c), { hint: 'ally' }); if (t !== null) giveExp(st, t);
  if (card(st, c.me).z === 'disc') { addResource(st, c.p, c.me); say(st, `${seatName(st, c.p)} resources Issue a Command`); }
});
// Maz Kanata, It Calls to You (Hidden: from the card data)
A.IC27_089 = { when: [{ ev: 'resourced', if: (st, c) => c.ev.p === c.p, run: (st, c) => giveExp(st, c.me) }] };

// ---------------------------------------------------------------------------------------------
// Aggression
// ---------------------------------------------------------------------------------------------
// Eighth Brother, Ill-Fated Escape
A.IC27_099 = { defeated: (st, c) => { const t = pick(st, c, 'You may ready an Imperial unit', all(st).filter(u => hasTrait(st, u, 'Imperial')), { may: true, hint: 'ally' }); if (t !== null) ready(st, t); } };
// General Hux, Fire Ventral Cannons! (Overwhelm: from the card data)
A.IC27_101 = { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && hasTrait(st, u, 'First Order') ? { p: 1, kw: { overwhelm: true } } : null) };
// Third Sister, Reckless
A.IC27_102 = { attack: (st, c) => {
  const f = pick(st, c, 'Deal 1 damage to a friendly ground unit', mine(st, c).filter(x => ground(st, x)), { hint: 'sac' });
  const e = pick(st, c, 'Deal 1 damage to an enemy ground unit', foes(st, c).filter(x => ground(st, x)), { hint: 'foe' });
  if (f !== null) damage(st, f, 1, { defer: true });
  if (e !== null) damage(st, e, 1, { defer: true });
  sweep(st);
} };
// Grand Inquisitor, How the Mighty Will Fall
A.IC27_103 = { stat: (st, s, u) => (u === s && isDamaged(st, s) ? { kw: { raid: 3, saboteur: true } } : null) };
// The Inquisitor's TIE, Would Rather Win: each player with 4 or more cards discards one (their choice)
A.IC27_104 = { attack: (st, c) => {
  const who = [c.p, ...opps(st, c)].filter(q => P(st, q).hand.length >= 4);
  const picks = who.map(q => [q, pickUnit(st, q, 'Discard a card from your hand (The Inquisitor\'s TIE)', P(st, q).hand, { hint: 'worst' })]);
  for (const [q, u] of picks) if (u !== null) discardFromHand(st, q, u);
} };
// Kylo Ren, Relentless (Hidden: from the card data)
A.IC27_106 = { attack: (st, c) => { if (ph(st).attacked.filter(u => u === c.me).length === 1) { ready(st, c.me); say(st, `${nameOf(st, c.me)} readies (his first attack this phase)`); } } };
// Aurra Sing, Getting Even (Hidden: from the card data)
A.IC27_107 = { action: [{ label: 'Deal 4 damage to a unit', cost: { exh: 1 }, can: st => all(st).length > 0, run: (st, c) => { const t = pick(st, c, 'Deal 4 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 4); } }] };
// Supreme Leader Snoke, Darkness Rising (Overwhelm: from the card data)
A.IC27_109 = { played: (st, c) => {
  const hit = all(st).filter(u => u !== c.me);
  for (const u of hit) damage(st, u, 4, { defer: true });
  const dying = hit.filter(u => isUnit(st, u) && ctrlOf(st, u) === c.p && remaining(st, u) <= 0).length;
  sweep(st);
  if (dying) draw(st, c.p, dying);
} };
// Supremacy, Destroy the Resistance
A.IC27_110 = { played: (st, c) => {
  const b = pickUnitOrBase(st, c.p, 'Deal damage to a base equal to half its remaining HP, rounded down', []);
  if (b === null) return;
  const q = Number(b.slice(1));
  damageBase(st, q, Math.floor(baseLeft(st, q) / 2));
} };
// Ezra Bridger, Down With the Freedom
A.IC27_113 = { attack: (st, c) => {
  const t = pick(st, c, 'Give another friendly Heroism unit Raid 2 for this phase', others(st, c).filter(u => hasAspect(st, u, 'Heroism')), { hint: 'ally' });
  if (t !== null) { kwFx(st, t, { raid: 2 }); say(st, `${nameOf(st, t)} gains Raid 2 for this phase`); }
} };
// Poe Dameron, Hero of the Resistance
A.IC27_115 = { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.u !== c.me && hasTrait(st, c.ev.u, 'Resistance'), run: (st, c) => stFx(st, c.me, 1, 0) }] };
// Black One, Draw Fire, Twice
A.IC27_116 = { played: drawOne, defeated: drawOne };
// Hera Syndulla, Against the Odds
A.IC27_117 = { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.u !== c.me && hasTrait(st, c.ev.u, 'Rebel'), run: (st, c) => {
  const b = pickUnitOrBase(st, c.p, 'Hera Syndulla: deal 1 damage to a base', []);
  if (b !== null) damageBase(st, Number(b.slice(1)), 1, { by: c.p, src: c.me });
} }] };
// Sabine Wren, Liberator of Krownest (Saboteur: from the card data)
A.IC27_119 = { played: (st, c) => {
  const v = choose(st, c.p, 'Sabine Wren: discard 2 cards from which deck?', opps(st, c).length === 1 ? [['me', 'Your deck'], ['opp', 'Your opponent\'s deck']] : [['me', 'Your deck'], ...opps(st, c).map(x => [`p${x}`, `${seatName(st, x)}'s deck`])]);
  const q = v === 'sopp' ? opp(st, c) : v === 'sme' ? c.p : Number(v.slice(2));
  const out = discardTop(st, q, 2);
  if (out.length) say(st, `${seatName(st, q)} discards ${out.map(u => nameOf(st, u)).join(' and ')} from their deck`);
  if (out.length < 2) return;
  const n = Math.abs(costOfCard(st, out[0]) - costOfCard(st, out[1]));
  if (!n) return;
  const t = pick(st, c, `You may deal ${n} damage to a unit`, all(st), { may: true, hint: 'foe' });
  if (t !== null) damage(st, t, n);
} };
// Rey, Embracing Destiny
A.IC27_120 = { action: [{ label: 'Attack with a unit (+2/+0 for this attack)', cost: { res: 1, discard: 1 }, can: (st, c) => mine(st, c).some(u => canAttack(st, u)), run: (st, c) => attackWith(st, c.p, { p: 2, prompt: 'Attack with a unit (+2/+0 for this attack)' }) }] };
// The Ghost, Whale Watching (Overwhelm: from the card data): c.ev.hu, the unit that damaged the base (core.js damageBase)
A.IC27_122 = { when: [{ ev: 'baseDamage', if: (st, c) => c.ev.p !== c.p && c.ev.hu !== undefined && isUnit(st, c.ev.hu) && ctrlOf(st, c.ev.hu) === c.p && P(st, c.p).hand.length <= 7, may: 'draw a card (7 or fewer cards in hand)', run: (st, c) => draw(st, c.p, 1) }] };
// Jyn Erso, Her Father's Revenge (Saboteur: from the card data)
A.IC27_123 = { played: (st, c) => {
  for (const u of upToCost(st, c, 'Ready a unit (it gains Saboteur for this phase)', all(st), 3, 7, { hint: 'ally' })) { ready(st, u); kwFx(st, u, { saboteur: true }); say(st, `${nameOf(st, u)} gains Saboteur for this phase`); }
} };
// K-2SO, Evacuate the Vault Door
A.IC27_124 = { defeated: (st, c) => {
  for (const u of foes(st, c)) damage(st, u, 5, { defer: true });
  for (const q of opps(st, c)) damageBase(st, q, 5, { by: c.p });
  sweep(st);
} };
// Saw Gerrera, For the Cause
A.IC27_126 = { attack: (st, c) => {
  const t = pick(st, c, 'You may double another friendly unit\'s power for this phase', others(st, c), { may: true, hint: 'ally' });
  if (t !== null) stFx(st, t, power(st, t), 0);
} };
// Act of Aggression
E('IC27_127', (st, c) => {
  draw(st, c.p, 1);
  const t = pick(st, c, 'You may deal 3 damage to a unit', all(st), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 3);
  const f = pick(st, c, 'Give a friendly unit +3/+0 and Overwhelm for this phase', mine(st, c), { hint: 'ally' });
  if (f !== null) { stFx(st, f, 3, 0); kwFx(st, f, { overwhelm: true }); }
});

// ---------------------------------------------------------------------------------------------
// Cunning
// ---------------------------------------------------------------------------------------------
// Banshee, Scream Machine
A.IC27_138 = { attack: (st, c) => {
  if (!yn(st, c.p, 'Banshee: search the top 5 cards of your deck for a non-unit card and put it on top?', { src: c.me })) return;
  const top = topCards(st, c.p, 5);
  peek(st, c.p, top);
  const u = pick(st, c, 'Choose a non-unit card to reveal and put on top of your deck', top.filter(x => !unitCard(st, x)), { may: true, hint: 'best' });
  bottomRandom(st, top.filter(x => x !== u));
  if (u !== null) { moveTo(st, u, 'deck'); say(st, `${seatName(st, c.p)} reveals ${nameOf(st, u)} and puts it on top of their deck`); }
} };
// Greedo, Big-Timer (Ambush: from the card data): rules.js doAttack reads dmgLast
A.IC27_142 = { dmgLast: true };
// Wat Tambor, Warped Warbling (Sentinel: from the card data)
A.IC27_143 = { played: (st, c) => { attackWith(st, c.p, { may: true, prompt: 'You may attack with a unit' }); } };
// Jango Fett, Straight Shooter (Ambush: from the card data)
A.IC27_144 = { defeated: (st, c) => {
  const d = pick(st, c, 'You may discard a card from your hand (then return an event from your discard pile to your hand)', P(st, c.p).hand, { may: true, hint: 'worst' });
  if (d === null) return;
  discardFromHand(st, c.p, d);
  const e = pick(st, c, 'Return an event from your discard pile to your hand', P(st, c.p).disc.filter(u => data(st, u).t === 'event'), { hint: 'best' });
  if (e !== null) { moveTo(st, e, 'hand'); say(st, `${seatName(st, c.p)} returns ${nameOf(st, e)} to their hand`); }
} };
// Poggle the Lesser, Secret Designs
A.IC27_145 = { attack: (st, c) => {
  if (canPayN(st, c.p) < 1 || !P(st, c.p).hand.length || !yn(st, c.p, 'Poggle the Lesser: pay 1 resource and discard a card from your hand (the next card you play this phase costs 3 less)?', { src: c.me })) return;
  pay(st, c.p, 1);
  const d = pick(st, c, 'Discard a card from your hand', P(st, c.p).hand, { hint: 'worst' }); if (d !== null) discardFromHand(st, c.p, d);
  nextCardLess(st, c, 3);
} };
// Boba Fett, Compensated if He Dies: "When Attack Ends: if the defending unit was defeated, you may ready 2 resources"
A.IC27_146 = { completes: (st, c) => {
  if (!c.ev.defeated || !P(st, c.p).res.some(u => card(st, u).x) || !yn(st, c.p, 'Boba Fett: ready 2 resources?', { src: c.me })) return;
  readyOneRes(st, c.p); readyOneRes(st, c.p);
} };
// Asajj Ventress, Death From Above: from the hand (rules.js deathFromAbove)
A.IC27_147 = { dfa: { cost: 5, asp: ['Cunning', 'Villainy'] } };
// Count Dooku, Silver-Tongued: limitReady (rules.js endRegroup)
A.IC27_148 = { limitReady: true, played: (st, c) => { const t = pick(st, c, 'You may exhaust a unit', all(st), { may: true, hint: 'foe' }); if (t !== null) exhaust(st, t); } };
// The Invisible Hand, Confederate Might
A.IC27_149 = { played: invisibleHand, defeated: invisibleHand };
// R2-D2, The First Protagonist: choose one
A.IC27_151 = { attack: (st, c) => {
  const v = choose(st, c.p, 'R2-D2: choose one', [['res', 'Ready a resource'], ['dmg', 'Deal 1 damage to a ground unit'], ['look', 'Look at the top card of your deck (you may discard it)']]).slice(1);
  if (v === 'res') readyAResource(st, c, false);
  else if (v === 'dmg') { const t = pick(st, c, 'Deal 1 damage to a ground unit', all(st).filter(x => ground(st, x)), { hint: 'foe' }); if (t !== null) damage(st, t, 1); }
  else {
    const top = topCards(st, c.p, 1)[0]; if (top === undefined) return;
    peek(st, c.p, [top]);
    if (yn(st, c.p, `The top card of your deck is ${nameOf(st, top)}: discard it?`, { yes: 'Discard it', no: 'Leave it on top' })) { discardTop(st, c.p, 1); say(st, `${seatName(st, c.p)} discards ${nameOf(st, top)} from their deck`); }
  }
} };
// Han Solo, Gamblin' Man (Saboteur: from the card data)
A.IC27_155 = { played: (st, c) => {
  const top = topCards(st, c.p, 10);
  peek(st, c.p, top);
  const u = pick(st, c, 'Choose a card to draw', top, { hint: 'best' });
  if (u !== null) { moveTo(st, u, 'hand'); say(st, `${seatName(st, c.p)} draws a card from the top 10 of their deck`); }
  bottomRandom(st, top.filter(x => x !== u));
  const h = P(st, c.p).hand;
  if (h.length) discardFromHand(st, c.p, h[Math.floor(rnd(st) * h.length)]);
} };
// The Mandalorian, From the Shadows (Shielded: from the card data)
A.IC27_157 = { attack: (st, c) => { const t = c.ev.t; if (t !== 'base' && isUnit(st, t) && card(st, t).x) { addFx(st, { k: 'st', u: t, p: -4, h: 0, until: 'attack' }); say(st, `${nameOf(st, t)} gets -4/-0 for this attack`); } } };
// Millennium Falcon, Ya-Hoo!: "When Attack Ends"
const smallFriend = (st, c) => mine(st, c).filter(u => costOfCard(st, u) <= 3);
A.IC27_158 = { completes: (st, c) => {
  if (!smallFriend(st, c).length || canPayN(st, c.p) < 1 || !yn(st, c.p, 'Millennium Falcon: pay 1 resource to return a friendly unit that costs 3 or less to its owner\'s hand (and maybe play it for free)?', { src: c.me })) return;
  pay(st, c.p, 1);
  const t = pick(st, c, 'Return a friendly unit that costs 3 or less to its owner\'s hand', smallFriend(st, c), { hint: 'ally' });
  if (t === null || !bounce(st, t)) return;
  if (card(st, t).z === 'hand' && ownerOf(st, t) === c.p && canPlay(st, c.p, t, { free: true }) && yn(st, c.p, `Play ${nameOf(st, t)} for free?`, { yes: 'Play it for free', no: 'Keep it in hand' })) playCard(st, c.p, t, { free: true });
} };
// Princess Leia, Calculated Distraction
A.IC27_159 = { played: leiaExhaust, attack: leiaExhaust };
// Tantive IV, For Alderaan
A.IC27_160 = { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && hasTrait(st, u, 'Rebel') ? { kw: { raid: 2, saboteur: true } } : null) };
// Chewbacca, Cool Backpack (Sentinel: from the card data)
A.IC27_162 = { stat: (st, s, u) => (u === s && isDamaged(st, s) ? { p: 4 } : null) };
// Bo-Katan Kryze, Right Place, Right Time (Shielded: from the card data)
A.IC27_163 = { played: (st, c) => { for (const u of foes(st, c)) stFx(st, u, -7, 0); } };
// Luke Skywalker, Overplaying His Hand
A.IC27_165 = { played: (st, c) => {
  const t = pick(st, c, 'You may put an enemy non-leader unit on the bottom of its owner\'s deck (its owner draws 2 cards)', foes(st, c).filter(x => nonLeader(st, x)), { may: true, hint: 'foe' });
  if (t === null) return;
  const q = ownerOf(st, t);
  if (toDeckBottom(st, t)) draw(st, q, 2);
} };
// I've Got A Bad Feeling
E('IC27_166', (st, c) => {
  const t = pick(st, c, 'Return a non-leader unit to its owner\'s hand', all(st).filter(x => nonLeader(st, x)), { hint: 'foe' }); if (t !== null) bounce(st, t);
  const f = pick(st, c, 'Give a Shield token to a friendly unit', mine(st, c), { hint: 'ally' }); if (f !== null) giveShield(st, f);
});
// Lando Calrissian, Check This Out
A.IC27_167 = { played: (st, c) => {
  const n = Math.min(3, P(st, c.p).res.length);
  const back = pickMany(st, c.p, 'Return a friendly resource to its owner\'s hand', P(st, c.p).res, n, { min: n, hint: 'res' });
  for (const r of back) moveTo(st, r, 'hand');
  if (back.length) say(st, `${seatName(st, c.p)} returns ${back.length} resource${back.length === 1 ? '' : 's'} to hand`);
  const add = pickMany(st, c.p, 'You may resource a card from your hand', P(st, c.p).hand, 3, { hint: 'worst' });
  for (const u of add) addResource(st, c.p, u);
  if (add.length) say(st, `${seatName(st, c.p)} resources ${add.length} card${add.length === 1 ? '' : 's'} from their hand`);
} };
// Cunning Ploy
E('IC27_168', (st, c) => {
  const q = pickOpp(st, c, 'Cunning Ploy: look at which opponent\'s hand?');
  const h = P(st, q).hand.slice(); peek(st, c.p, h);
  const d = pick(st, c, 'You may discard a card from your opponent\'s hand (they draw a card)', h, { may: true, hint: 'best' });
  if (d !== null) { discardFromHand(st, q, d); draw(st, q, 1); }
  const t = pick(st, c, 'Exhaust an enemy unit', foes(st, c), { hint: 'foe' }); if (t !== null) exhaust(st, t);
  attackWith(st, c.p, { p: 3, may: true, prompt: 'You may attack with a unit (+3/+0 for this attack)' });
});
// Razor Crest, Stay Off the Ice: noWD (core.js defeat)
A.IC27_172 = { noWD: true };

// ---------------------------------------------------------------------------------------------
// Villainy and Heroism
// ---------------------------------------------------------------------------------------------
// Morgan Elsbeth, Tales Based on Truths
A.IC27_179 = { attack: (st, c) => {
  const top = topCards(st, c.p, 1)[0]; if (top === undefined) return;
  say(st, `${seatName(st, c.p)} reveals ${nameOf(st, top)} from the top of their deck`);
  if (costOfCard(st, top) >= 6) { moveTo(st, top, 'hand'); say(st, `${seatName(st, c.p)} draws ${nameOf(st, top)}`); } else { discardTop(st, c.p, 1); say(st, `${seatName(st, c.p)} discards ${nameOf(st, top)}`); }
} };
// Jar Jar Binks, Bumbling Representative
A.IC27_187 = { attack: (st, c) => {
  const [u] = discardTop(st, c.p, 1); if (u === undefined) return;
  say(st, `${seatName(st, c.p)} discards ${nameOf(st, u)} from their deck`);
  if (costOfCard(st, u) >= 6) { addFx(st, { k: 'st', u: c.me, p: 4, h: 0, until: 'attack' }); say(st, `${nameOf(st, c.me)} gets +4/+0 for this attack`); }
} };

