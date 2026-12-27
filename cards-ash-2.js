/**
 * cards-ash-2.js — Ashes of the Empire ASH_067–140 (see cards-ash.js). Keyword-only cards (Noti Nomad, Mos Eisley
 * Modifier, Remnant Official, Remnant Interceptor, Forest Patroller, Pathfinder Sergeant, Outland Protector, Blurrg,
 * Survivors' Langskib, Defenders of the Forest, Fang Fighter Squadron) and the vanilla Dinosaur Turtle need no entry.
 *
 * Engine hooks these cards brought (each documented where it lives):
 *   loseKw(src, u)        core.js calc: "Enemy units lose Ambush and Support" (Domesticated Loth-Cat)
 *   baseCap(src, p)       core.js damageBase: "prevent all but 4 of that damage" (At Attin Safety Droid)
 *   tokenDouble           core.js createToken: defeat it to create twice the tokens (Moff Jerjerrod)
 *   makesLeader           core.js isLeader: "Attached unit is a leader unit" (The Darksaber)
 *   provideAsp            rules.js aspectPenalty: the attached unit provides its aspect icons (The Darksaber)
 *   searchTwice           cards.js searchCount: search twice that number of cards (Arcana Star Map)
 *   ph.attacks[].q        rules.js doAttack: the defending player ("if your base was attacked this phase", Greef Karga)
 */
import {
  REG, G, card, data, nameOf, ctrlOf, P, say, isLeader, isUnit, isToken, isUnique, units, hasTrait, hasAspect, costOfCard, power,
  remaining, isUpgraded, pickUnit, yn, choose, moveTo, draw, topCards, addResource, damage, healBase, heal, giveShield, exhaust,
  defeat, defeatAll, defeatUpgrade, sweep, arenaOf, ph, seatName, hasInitiative, CARDS, GRANTS, mandalorians, opponents,
} from './core.js';
import { attackWith, playCard, canPlay, canAttack, canPay, pay, keywordsOf, upgradeHosts } from './rules.js';
import {
  E, foes, mine, all, stFx, kwFx, pick, nonLeader, ground, atkNow, hasForce, pickUnitOrBase, searchTop, bottomRandom, playFromHand,
  divide, pickUpgrade, nameACard, host, peek, searchCount,
} from './cards.js';

const A = REG.abil;
const others = (st, c) => mine(st, c).filter(u => u !== c.me);
const unitCard = (st, u) => data(st, u).t === 'unit';
const leaderDefeatedThisPhase = st => ph(st).defeated.some(x => CARDS[x.id] && CARDS[x.id].t === 'leader');
const resourceTop = (st, p) => { const top = topCards(st, p, 1)[0]; if (top === undefined) return; addResource(st, p, top); say(st, `${seatName(st, p)} resources the top card of their deck`); };

// ---------------------------------------------------------------------------------------------
// Vigilance
// ---------------------------------------------------------------------------------------------
// Get Lost
E('ASH_067', (st, c) => { const t = pick(st, c, 'Defeat an upgraded non-leader unit', all(st).filter(u => nonLeader(st, u) && isUpgraded(st, u)), { hint: 'foe' }); if (t !== null) defeat(st, t); });
// Domesticated Loth-Cat
A.ASH_068 = { loseKw: (st, s, u) => (ctrlOf(st, u) !== ctrlOf(st, s) ? ['ambush', 'support'] : null) };
// At Attin Safety Droid
A.ASH_070 = { baseCap: (st, s, p) => (ctrlOf(st, s) === p ? 4 : null) };
// Battered Haulcraft
A.ASH_071 = { played: (st, c) => {
  damage(st, c.me, 1);
  const t = pick(st, c, 'Deal 1 damage to an enemy space unit', foes(st, c).filter(u => arenaOf(st, u) === 'space'), { hint: 'foe' }); if (t !== null) damage(st, t, 1);
} };
// Doctor Pershing
A.ASH_072 = { attack: (st, c) => { if (isUnit(st, c.me) && remaining(st, c.me) >= 3) draw(st, c.p, 1); } };
// Palace Chef Droid
A.ASH_073 = { stat: (st, s, u) => { const a = atkNow(st); return u === s && a && (a.t === s || a.t2 === s) ? { p: 2 } : null; } };
// Pit Droid Team: the first upgrade played on another friendly unit each phase (ph.pitDroid lists the Pit Droid Teams used)
A.ASH_075 = {
  costMod: (st, s, p, u, o) => (ctrlOf(st, s) === p && data(st, u).t === 'upgrade' && o && o.to !== undefined && o.to !== s && isUnit(st, o.to) && ctrlOf(st, o.to) === p && !(ph(st).pitDroid || []).includes(s) ? -1 : 0),
  when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.host !== undefined && c.ev.host !== c.me && isUnit(st, c.ev.host) && ctrlOf(st, c.ev.host) === c.p, run: (st, c) => { (ph(st).pitDroid ||= []).push(c.me); } }],
};
// Ryder Azadi (rules.js canPlay reads card.named, as for Regional Governor)
A.ASH_077 = { played: (st, c) => { const n = nameACard(st, c, 'Name a card: opponents can\'t play cards with that name while Ryder Azadi is in play'); card(st, c.me).named = n; say(st, `${seatName(st, c.p)} names ${n}`); } };
// B-Wing Rearguard
A.ASH_078 = { stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).some(x => ground(st, x)) ? { kw: { sentinel: true } } : null) };
// Koska Reeves
A.ASH_079 = {
  stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).some(x => isToken(st, x)) ? { kw: { sentinel: true } } : null),
  played: (st, c) => { if (ph(st).defeated.some(x => x.ctrl === c.p)) mandalorians(st, c.p, 1); },
};
// Covert Believers
A.ASH_080 = { defeated: (st, c) => mandalorians(st, c.p, 1) };
// Nebulon-C Frigate
A.ASH_081 = { played: (st, c) => {
  const t = pickUnitOrBase(st, c.p, 'You may heal 3 damage from a unit or base', all(st), { may: true, hint: 'heal' }); if (t === null) return;
  if (typeof t === 'string') healBase(st, Number(t.slice(1)), 3); else heal(st, t, 3);
} };
// Trexler Armored Marauder
A.ASH_082 = { played: (st, c) => { const t = pick(st, c, 'You may give a Shield token to a unit that costs 3 or less', all(st).filter(u => costOfCard(st, u) <= 3), { may: true, hint: 'ally' }); if (t !== null) giveShield(st, t); } };
// Summa-verminoth
A.ASH_083 = { attack: (st, c) => { const list = all(st).filter(u => u !== c.me && arenaOf(st, u) === 'space'); if (list.length) { say(st, `${nameOf(st, c.me)} defeats all other space units`); defeatAll(st, list); } } };
// Arcana Star Map (cards.js searchCount)
A.ASH_084 = { searchTwice: true };
// Grav Charge
A.ASH_085 = { when: [{ ev: 'attackEnds', if: (st, c) => c.ev.u === host(st, c.me), run: (st, c) => {
  const h = host(st, c.me);
  damage(st, h, 4);
  if (isUnit(st, h) && card(st, h).ups.includes(c.me)) defeatUpgrade(st, { k: 'up', u: h, up: c.me, v: `up${c.me}`, label: nameOf(st, c.me) });
} }] };
// Durasteel Plating
A.ASH_086 = { played: (st, c) => giveShield(st, c.ev.host) };
// Cybernetic Enhancements
A.ASH_087 = { played: (st, c) => draw(st, c.p, 1) };
// The Conflict Within (its attached unit's controller decides, as In Debt to Crimson Dawn)
A.ASH_088 = { when: [{ ev: 'readied', if: (st, c) => c.ev.u === host(st, c.me), run: (st, c) => {
  const h = host(st, c.me); if (!isUnit(st, h)) return; const q = ctrlOf(st, h);
  if (canPay(st, q, 3) && yn(st, q, `The Conflict Within: pay 3 to keep ${nameOf(st, h)} ready (or it is exhausted)?`, { yes: 'Pay 3', no: 'Exhaust it' })) pay(st, q, 3);
  else { exhaust(st, h); say(st, `${nameOf(st, h)} is exhausted (The Conflict Within)`); }
} }] };
// Perserverance
E('ASH_089', (st, c) => { const t = pick(st, c, 'Heal 3 damage from a unit and give a Shield token to it', all(st), { hint: 'ally' }); if (t === null) return; heal(st, t, 3); giveShield(st, t); });
// Reforge
E('ASH_090', (st, c) => {
  const it = pickUpgrade(st, c.p, 'Defeat an upgrade on a friendly unit', mine(st, c), { hint: 'sac' }); if (!it) return;
  const h = it.u; defeatUpgrade(st, it);
  if (!isUnit(st, h)) return;
  const top = topCards(st, c.p, searchCount(st, c.p, 8)); peek(st, c.p, top);
  const cands = top.filter(u => data(st, u).t === 'upgrade' && upgradeHosts(st, c.p, u).includes(h) && canPlay(st, c.p, u, { to: h, reduce: 4 }));
  const u = pick(st, c, `Choose an upgrade to play on ${nameOf(st, h)} (it costs 4 less)`, cands, { may: true, hint: 'best' });
  const rest = top.filter(x => x !== u);
  if (u !== null) { say(st, `${seatName(st, c.p)} reveals ${nameOf(st, u)}`); playCard(st, c.p, u, { to: h, reduce: 4 }); }
  bottomRandom(st, rest);
});
// Buy Time
E('ASH_091', (st, c) => { for (const u of mandalorians(st, c.p, 1)) { kwFx(st, u, { sentinel: true }); say(st, `${nameOf(st, u)} gains Sentinel for this phase`); } });
// Foundling Rescue
E('ASH_092', (st, c) => { const t = pick(st, c, 'You may defeat a unit with 2 or less remaining HP', all(st).filter(u => remaining(st, u) <= 2), { may: true, hint: 'foe' }); if (t !== null) defeat(st, t); mandalorians(st, c.p, 1); });

// ---------------------------------------------------------------------------------------------
// Command Villainy / Heroism
// ---------------------------------------------------------------------------------------------
// Captain Pellaeon
A.ASH_093 = { stat: (st, s, u) => (u === s && leaderDefeatedThisPhase(st) ? { kw: { raid: 3 } } : null) };
// Moff Jerjerrod (core.js createToken)
A.ASH_094 = { tokenDouble: true };
// Moff Gideon
A.ASH_097 = { defeated: (st, c) => { const t = pick(st, c, 'You may return a non-unique IMPERIAL unit from your discard pile to your hand', P(st, c.p).disc.filter(u => unitCard(st, u) && !data(st, u).u && hasTrait(st, u, 'Imperial')), { may: true, hint: 'best' }); if (t !== null) { moveTo(st, t, 'hand'); say(st, `${nameOf(st, t)} returns to ${seatName(st, c.p)}'s hand`); } } };
// AT-ST Raider
A.ASH_098 = { stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).some(x => x !== s && !isUnique(st, x)) ? { kw: { ambush: true } } : null) };
// Gozanti Assault Carrier
A.ASH_099 = { attack: (st, c) => { kwFx(st, c.me, { sentinel: true }); say(st, `${nameOf(st, c.me)} gains Sentinel for this phase`); } };
// Gallius Rax: keywordsOf asks the unit's keywords, so his own bonus is not asked again meanwhile (raxBusy)
let raxBusy = 0;
A.ASH_100 = { stat: (st, s, u) => {
  if (raxBusy || u === s || ctrlOf(st, u) !== ctrlOf(st, s)) return null;
  raxBusy++;
  try { return keywordsOf(st, u).length >= 2 ? { p: 2, h: 2 } : null; } finally { raxBusy--; }
} };
// The Great Mothers: "When Attack Ends" — the units it dealt combat damage to are defeated as that damage is dealt (the
// combat key, which a Support attack borrows)
A.ASH_101 = { combat: (st, c) => { const t = c.ev.t; if (c.ev.tUnit && t !== 'base' && isUnit(st, t) && !isLeader(st, t)) defeat(st, t); } };
// Ravager
A.ASH_102 = { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'unit' && isUnit(st, c.ev.u), run: (st, c) => {
  const u = c.ev.u; if (!isUnit(st, u)) return;
  const t = pick(st, c, `Ravager: you may have ${nameOf(st, u)} deal ${power(st, u)} damage to a unit in its arena`, all(st).filter(x => x !== u && arenaOf(st, x) === arenaOf(st, u)), { may: true, hint: 'foe' });
  if (t !== null) { say(st, `${nameOf(st, u)} deals ${power(st, u)} damage to ${nameOf(st, t)}`); damage(st, t, power(st, u), { src: u }); }
} }] };
// Long Live the Empire
E('ASH_103', (st, c) => { const t = pick(st, c, 'Defeat a friendly IMPERIAL unit', mine(st, c).filter(u => hasTrait(st, u, 'Imperial')), { hint: 'sac' }); if (t !== null && defeat(st, t)) resourceTop(st, c.p); });
// Dathomiri Magicks
A.ASH_104 = {
  costSelf: (st, u, p) => (units(st, p).some(x => hasTrait(st, x, 'Force')) ? -1 : 0),
  event: (st, c) => {
    for (let k = 0; k < 3; k++) {
      const t = pick(st, c, `Play a non-VEHICLE unit that costs 2 or less from your discard pile for free (${k + 1} of up to 3)`, P(st, c.p).disc.filter(u => unitCard(st, u) && !hasTrait(st, u, 'Vehicle') && costOfCard(st, u) <= 2 && canPlay(st, c.p, u, { free: true })), { may: true, hint: 'best' });
      if (t === null) break;
      playCard(st, c.p, t, { free: true });
    }
  },
};
// Bo-Katan Kryze
A.ASH_105 = { stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).some(x => x !== s && hasTrait(st, x, 'Mandalorian')) ? { kw: { raid: 2 } } : null) };
// Clan Wren Loyalist
A.ASH_107 = { played: (st, c) => searchTop(st, c.p, 5, u => (data(st, u).tr || []).some(t => units(st, c.p).some(x => hasTrait(st, x, t))), 1) };
// Crix Madine
A.ASH_108 = { played: (st, c) => {
  const most = ['ground', 'space'].filter(a => { const n = units(st, c.p).filter(u => arenaOf(st, u) === a).length; return n > 0 && opponents(st, c.p).every(q => units(st, q).filter(u => arenaOf(st, u) === a).length < n); }).length;
  const o = { filter: u => unitCard(st, u) && hasAspect(st, u, 'Heroism'), reduce: 2 * most, may: true, prompt: `You may play a Heroism unit from your hand (it costs ${2 * most} less)` };
  if (P(st, c.p).hand.some(u => o.filter(u) && canPlay(st, c.p, u, o))) playFromHand(st, c.p, o);
} };
// T-6 Shuttle 1974
A.ASH_109 = { action: [{ label: 'Give another unit +2/+2 for this phase; you may attack with it', cost: { exh: 1 }, run: (st, c) => {
  const t = pick(st, c, 'Give another unit +2/+2 for this phase', all(st).filter(u => u !== c.me), { hint: 'ally' }); if (t === null) return;
  stFx(st, t, 2, 2);
  if (isUnit(st, t) && ctrlOf(st, t) === c.p && canAttack(st, t) && yn(st, c.p, `Attack with ${nameOf(st, t)}?`)) attackWith(st, c.p, { filter: u => u === t });
} }] };
// Admiral Ackbar
A.ASH_110 = { played: (st, c) => {
  if (!yn(st, c.p, 'Admiral Ackbar: defeat him to play space units from the top 10 cards of your deck for free?') || !defeat(st, c.me)) return;
  const top = topCards(st, c.p, searchCount(st, c.p, 10)); peek(st, c.p, top);
  let left = 5, pool = top.slice();
  for (;;) {
    const u = pick(st, c, `Play a space unit for free (combined cost ${5 - left} of 5)`, pool.filter(x => unitCard(st, x) && (data(st, x).ar || []).includes('space') && costOfCard(st, x) <= left), { may: true, hint: 'best' });
    if (u === null) break;
    left -= costOfCard(st, u); pool = pool.filter(x => x !== u);
    playCard(st, c.p, u, { free: true });
  }
  bottomRandom(st, pool);
} };
// Children of the Watch
A.ASH_111 = { played: (st, c) => mandalorians(st, c.p, 2) };
// Luke Skywalker (Answering the Call)
A.ASH_112 = { played: (st, c) => { if (mine(st, c).length < 4) return; for (const u of foes(st, c)) damage(st, u, 3, { defer: true }); sweep(st); } };
// Mandalorian Flagship
A.ASH_113 = { stat: (st, s, u) => {
  if (u !== s) return null;
  const p = ctrlOf(st, s);
  return { p: units(st, p).filter(x => x !== s && hasTrait(st, x, 'Mandalorian')).length, ...(units(st, p).some(x => isLeader(st, x)) ? { kw: { ambush: true } } : {}) };
} };
// Sabine's Lightsaber
A.ASH_114 = { stat: (st, s, u) => (host(st, s) === u && (nameOf(st, u) === 'Sabine Wren' || hasTrait(st, u, 'Force')) ? { kw: { restore: 2 } } : null) };
// The Student Guides the Master
E('ASH_115', (st, c) => { const t = pick(st, c, 'Give a friendly unit +1/+0 for each other friendly unit with less power', mine(st, c), { hint: 'ally' }); if (t === null) return; const n = mine(st, c).filter(u => u !== t && power(st, u) < power(st, t)).length; stFx(st, t, n, 0); });

// ---------------------------------------------------------------------------------------------
// Command
// ---------------------------------------------------------------------------------------------
// Ant Droid
A.ASH_116 = { defeated: (st, c) => draw(st, c.p, 1) };
// 8D8
A.ASH_118 = { action: [{ label: 'Deal 1 damage to another friendly unit; if you do, search the top 5 for a unit', cost: { exh: 1 }, can: (st, c) => others(st, c).length > 0, run: (st, c) => {
  const t = pick(st, c, 'Deal 1 damage to another friendly unit', others(st, c), { hint: 'sac' }); if (t === null) return;
  if (damage(st, t, 1) > 0) searchTop(st, c.p, 5, x => unitCard(st, x), 1);
} }] };
// Greef Karga
A.ASH_119 = { action: [{ label: 'If your base was attacked this phase, create a Mandalorian token', cost: { res: 1, exh: 1 }, run: (st, c) => {
  if (ph(st).attacks.some(a => a.t === 'base' && a.p !== c.p && (a.q === undefined || a.q === c.p))) mandalorians(st, c.p, 1);
} }] };
// Warrior of Clan Kryze
A.ASH_120 = { stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).some(x => x !== s && card(st, x).x) ? { kw: { sentinel: true } } : null) };
// Consortium StarViper
A.ASH_122 = { stat: (st, s, u) => (u === s && hasInitiative(st, ctrlOf(st, s)) ? { kw: { restore: 2 } } : null) };
// Lang
A.ASH_123 = { action: [{ label: 'Deal damage equal to his power to a ground unit', cost: { exh: 1 }, run: (st, c) => {
  const t = pick(st, c, `Lang deals ${power(st, c.me)} damage to a ground unit`, all(st).filter(x => ground(st, x)), { hint: 'foe' }); if (t !== null) damage(st, t, power(st, c.me));
} }] };
// Protectorate Fighter
A.ASH_124 = { played: (st, c) => { if (mine(st, c).some(x => isUnique(st, x))) mandalorians(st, c.p, 1); } };
// Stolen Eta Shuttle
A.ASH_125 = { stat: (st, s, u) => (u === s && hasInitiative(st, ctrlOf(st, s)) ? { p: 2 } : null) };
// The Twins
const twins = (st, c) => { const t = pick(st, c, 'You may give another friendly unit Sentinel for this phase', others(st, c), { may: true, hint: 'ally' }); if (t !== null) { kwFx(st, t, { sentinel: true }); say(st, `${nameOf(st, t)} gains Sentinel for this phase`); } };
A.ASH_127 = { played: twins, attack: twins, when: [{ ev: 'unitDefeated', if: (st, c) => c.ev.ctrl === c.p && c.ev.u !== c.me, run: (st, c) => healBase(st, c.p, 1) }] };
// Bothan-5: the defeated unit goes from the discard pile under Bothan-5 as a captured card (as core.js capture)
A.ASH_128 = { when: [{ ev: 'unitDefeated', if: (st, c) => c.ev.ctrl === c.p && c.ev.u !== c.me && !(c.ev.tr || []).includes('Vehicle') && card(st, c.ev.u).z === 'disc' && card(st, c.me).b5 !== G(st).round, may: 'capture that unit from your discard pile', run: (st, c) => {
  const t = c.ev.u;
  if (card(st, t).z !== 'disc' || !isUnit(st, c.me) || !yn(st, c.p, `Bothan-5: capture ${nameOf(st, t)} from your discard pile?`)) return;
  card(st, c.me).b5 = G(st).round;
  moveTo(st, t, 'out');
  const x = card(st, t); x.z = 'cap'; x.guard = c.me;
  (card(st, c.me).cap ||= []).push(t);
  say(st, `Bothan-5 captures ${nameOf(st, t)} from ${seatName(st, c.p)}'s discard pile`);
} }] };
// Queen Soruna
const soruna = (st, c) => {
  const r = pick(st, c, 'You may reveal a unit from your hand', P(st, c.p).hand.filter(x => unitCard(st, x)), { may: true, hint: 'best' }); if (r === null) return;
  const k = costOfCard(st, r); say(st, `${seatName(st, c.p)} reveals ${nameOf(st, r)} (cost ${k})`);
  const t = pick(st, c, `Deal 3 damage to a unit that costs ${k}`, all(st).filter(u => costOfCard(st, u) === k), { hint: 'foe' }); if (t !== null) damage(st, t, 3);
};
A.ASH_132 = { played: soruna, attack: soruna };
// Trask Walker
const trask = (st, c) => {
  const t = pick(st, c, 'Choose a unit in your discard pile that costs 7 or less', P(st, c.p).disc.filter(u => unitCard(st, u) && costOfCard(st, u) <= 7), { hint: 'best' }); if (t === null) return;
  const v = choose(st, c.p, `${nameOf(st, t)}`, [['bottom', 'Put it on the bottom of your deck and heal 3 damage from your base'], ['hand', 'Return it to your hand']]);
  if (v === 'sbottom') { moveTo(st, t, 'deckBottom'); say(st, `${seatName(st, c.p)} puts ${nameOf(st, t)} on the bottom of their deck`); healBase(st, c.p, 3); } else { moveTo(st, t, 'hand'); say(st, `${nameOf(st, t)} returns to ${seatName(st, c.p)}'s hand`); }
};
A.ASH_133 = { played: trask, attack: trask };
// Warrior's Legacy
A.ASH_134 = { grant: { defeated: (st, c) => mandalorians(st, c.p, 1) } };
// The Darksaber (core.js isLeader, traitsOf; rules.js aspectPenalty)
A.ASH_135 = { trait: 'Mandalorian', makesLeader: true, provideAsp: true };
// Display of Strength
E('ASH_136', (st, c) => { const t = pick(st, c, 'Give a unit +3/+3 for this phase', all(st), { hint: 'ally' }); if (t !== null) stFx(st, t, 3, 3); });
// Wipe Them Out (Forceteki: when the attacker defeats the defender, its excess may go to an enemy unit in that arena)
GRANTS.ASH_137 = (st, c) => {
  if (!c.ev.defeated || !(c.ev.excess > 0)) return;
  const a = card(st, c.me).wipeArena || arenaOf(st, c.me);
  const t = pick(st, c, `You may deal ${c.ev.excess} excess damage to another enemy unit in the same arena`, foes(st, c).filter(u => arenaOf(st, u) === a), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, c.ev.excess);
};
E('ASH_137', (st, c) => attackWith(st, c.p, { grant: { completes: 'ASH_137' }, before: (u, t) => { card(st, u).wipeArena = t !== 'base' && isUnit(st, t) ? arenaOf(st, t) : arenaOf(st, u); }, prompt: 'Attack with a unit (its excess damage may go to another unit)' }));
// Turning the Tide
E('ASH_138', (st, c) => { const t = pick(st, c, 'Choose a unit: deal 1 damage to it for each friendly unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, mine(st, c).length); });
// Hold Them Off
E('ASH_139', (st, c) => { const f = pick(st, c, 'Choose a friendly unit', mine(st, c), { hint: 'ally' }); if (f === null) return; const a = arenaOf(st, f); divide(st, c.p, power(st, f), () => all(st).filter(u => arenaOf(st, u) === a), `${nameOf(st, f)} deals ${power(st, f)} damage divided among units in its arena`); });
// Stronger Together
E('ASH_140', (st, c) => mandalorians(st, c.p, 2));
