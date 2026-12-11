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
const others = c => mine(c).filter(u => u !== c.me);
const unitCard = u => data(u).t === 'unit';
const leaderDefeatedThisPhase = () => ph().defeated.some(x => CARDS[x.id] && CARDS[x.id].t === 'leader');
const resourceTop = p => { const top = topCards(p, 1)[0]; if (top === undefined) return; addResource(p, top); say(`${seatName(p)} resources the top card of their deck`); };

// ---------------------------------------------------------------------------------------------
// Vigilance
// ---------------------------------------------------------------------------------------------
// Get Lost
E('ASH_067', c => { const t = pick(c, 'Defeat an upgraded non-leader unit', all().filter(u => nonLeader(u) && isUpgraded(u)), { hint: 'foe' }); if (t !== null) defeat(t); });
// Domesticated Loth-Cat
A.ASH_068 = { loseKw: (s, u) => (ctrlOf(u) !== ctrlOf(s) ? ['ambush', 'support'] : null) };
// At Attin Safety Droid
A.ASH_070 = { baseCap: (s, p) => (ctrlOf(s) === p ? 4 : null) };
// Battered Haulcraft
A.ASH_071 = { played: c => {
  damage(c.me, 1);
  const t = pick(c, 'Deal 1 damage to an enemy space unit', foes(c).filter(u => arenaOf(u) === 'space'), { hint: 'foe' }); if (t !== null) damage(t, 1);
} };
// Doctor Pershing
A.ASH_072 = { attack: c => { if (isUnit(c.me) && remaining(c.me) >= 3) draw(c.p, 1); } };
// Palace Chef Droid
A.ASH_073 = { stat: (s, u) => { const a = atkNow(); return u === s && a && (a.t === s || a.t2 === s) ? { p: 2 } : null; } };
// Pit Droid Team: the first upgrade played on another friendly unit each phase (ph.pitDroid lists the Pit Droid Teams used)
A.ASH_075 = {
  costMod: (s, p, u, o) => (ctrlOf(s) === p && data(u).t === 'upgrade' && o && o.to !== undefined && o.to !== s && isUnit(o.to) && ctrlOf(o.to) === p && !(ph().pitDroid || []).includes(s) ? -1 : 0),
  when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.host !== undefined && c.ev.host !== c.me && isUnit(c.ev.host) && ctrlOf(c.ev.host) === c.p, run: c => { (ph().pitDroid ||= []).push(c.me); } }],
};
// Ryder Azadi (rules.js canPlay reads card.named, as for Regional Governor)
A.ASH_077 = { played: c => { const n = nameACard(c, 'Name a card: opponents can\'t play cards with that name while Ryder Azadi is in play'); card(c.me).named = n; say(`${seatName(c.p)} names ${n}`); } };
// B-Wing Rearguard
A.ASH_078 = { stat: (s, u) => (u === s && units(ctrlOf(s)).some(ground) ? { kw: { sentinel: true } } : null) };
// Koska Reeves
A.ASH_079 = {
  stat: (s, u) => (u === s && units(ctrlOf(s)).some(isToken) ? { kw: { sentinel: true } } : null),
  played: c => { if (ph().defeated.some(x => x.ctrl === c.p)) mandalorians(c.p, 1); },
};
// Covert Believers
A.ASH_080 = { defeated: c => mandalorians(c.p, 1) };
// Nebulon-C Frigate
A.ASH_081 = { played: c => {
  const t = pickUnitOrBase(c.p, 'You may heal 3 damage from a unit or base', all(), { may: true, hint: 'heal' }); if (t === null) return;
  if (typeof t === 'string') healBase(Number(t.slice(1)), 3); else heal(t, 3);
} };
// Trexler Armored Marauder
A.ASH_082 = { played: c => { const t = pick(c, 'You may give a Shield token to a unit that costs 3 or less', all().filter(u => costOfCard(u) <= 3), { may: true, hint: 'ally' }); if (t !== null) giveShield(t); } };
// Summa-verminoth
A.ASH_083 = { attack: c => { const list = all().filter(u => u !== c.me && arenaOf(u) === 'space'); if (list.length) { say(`${nameOf(c.me)} defeats all other space units`); defeatAll(list); } } };
// Arcana Star Map (cards.js searchCount)
A.ASH_084 = { searchTwice: true };
// Grav Charge
A.ASH_085 = { when: [{ ev: 'attackEnds', if: c => c.ev.u === host(c.me), run: c => {
  const h = host(c.me);
  damage(h, 4);
  if (isUnit(h) && card(h).ups.includes(c.me)) defeatUpgrade({ k: 'up', u: h, up: c.me, v: `up${c.me}`, label: nameOf(c.me) });
} }] };
// Durasteel Plating
A.ASH_086 = { played: c => giveShield(c.ev.host) };
// Cybernetic Enhancements
A.ASH_087 = { played: c => draw(c.p, 1) };
// The Conflict Within (its attached unit's controller decides, as In Debt to Crimson Dawn)
A.ASH_088 = { when: [{ ev: 'readied', if: c => c.ev.u === host(c.me), run: c => {
  const h = host(c.me); if (!isUnit(h)) return; const q = ctrlOf(h);
  if (canPay(q, 3) && yn(q, `The Conflict Within: pay 3 to keep ${nameOf(h)} ready (or it is exhausted)?`, { yes: 'Pay 3', no: 'Exhaust it' })) pay(q, 3);
  else { exhaust(h); say(`${nameOf(h)} is exhausted (The Conflict Within)`); }
} }] };
// Perserverance
E('ASH_089', c => { const t = pick(c, 'Heal 3 damage from a unit and give a Shield token to it', all(), { hint: 'ally' }); if (t === null) return; heal(t, 3); giveShield(t); });
// Reforge
E('ASH_090', c => {
  const it = pickUpgrade(c.p, 'Defeat an upgrade on a friendly unit', mine(c), { hint: 'sac' }); if (!it) return;
  const h = it.u; defeatUpgrade(it);
  if (!isUnit(h)) return;
  const top = topCards(c.p, searchCount(c.p, 8)); peek(c.p, top);
  const cands = top.filter(u => data(u).t === 'upgrade' && upgradeHosts(c.p, u).includes(h) && canPlay(c.p, u, { to: h, reduce: 4 }));
  const u = pick(c, `Choose an upgrade to play on ${nameOf(h)} (it costs 4 less)`, cands, { may: true, hint: 'best' });
  const rest = top.filter(x => x !== u);
  if (u !== null) { say(`${seatName(c.p)} reveals ${nameOf(u)}`); playCard(c.p, u, { to: h, reduce: 4 }); }
  bottomRandom(rest);
});
// Buy Time
E('ASH_091', c => { for (const u of mandalorians(c.p, 1)) { kwFx(u, { sentinel: true }); say(`${nameOf(u)} gains Sentinel for this phase`); } });
// Foundling Rescue
E('ASH_092', c => { const t = pick(c, 'You may defeat a unit with 2 or less remaining HP', all().filter(u => remaining(u) <= 2), { may: true, hint: 'foe' }); if (t !== null) defeat(t); mandalorians(c.p, 1); });

// ---------------------------------------------------------------------------------------------
// Command Villainy / Heroism
// ---------------------------------------------------------------------------------------------
// Captain Pellaeon
A.ASH_093 = { stat: (s, u) => (u === s && leaderDefeatedThisPhase() ? { kw: { raid: 3 } } : null) };
// Moff Jerjerrod (core.js createToken)
A.ASH_094 = { tokenDouble: true };
// Moff Gideon
A.ASH_097 = { defeated: c => { const t = pick(c, 'You may return a non-unique IMPERIAL unit from your discard pile to your hand', P(c.p).disc.filter(u => unitCard(u) && !data(u).u && hasTrait(u, 'Imperial')), { may: true, hint: 'best' }); if (t !== null) { moveTo(t, 'hand'); say(`${nameOf(t)} returns to ${seatName(c.p)}'s hand`); } } };
// AT-ST Raider
A.ASH_098 = { stat: (s, u) => (u === s && units(ctrlOf(s)).some(x => x !== s && !isUnique(x)) ? { kw: { ambush: true } } : null) };
// Gozanti Assault Carrier
A.ASH_099 = { attack: c => { kwFx(c.me, { sentinel: true }); say(`${nameOf(c.me)} gains Sentinel for this phase`); } };
// Gallius Rax: keywordsOf asks the unit's keywords, so his own bonus is not asked again meanwhile (raxBusy)
let raxBusy = 0;
A.ASH_100 = { stat: (s, u) => {
  if (raxBusy || u === s || ctrlOf(u) !== ctrlOf(s)) return null;
  raxBusy++;
  try { return keywordsOf(u).length >= 2 ? { p: 2, h: 2 } : null; } finally { raxBusy--; }
} };
// The Great Mothers: "When Attack Ends" — the units it dealt combat damage to are defeated as that damage is dealt (the
// combat key, which a Support attack borrows)
A.ASH_101 = { combat: c => { const t = c.ev.t; if (c.ev.tUnit && t !== 'base' && isUnit(t) && !isLeader(t)) defeat(t); } };
// Ravager
A.ASH_102 = { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.t === 'unit' && isUnit(c.ev.u), run: c => {
  const u = c.ev.u; if (!isUnit(u)) return;
  const t = pick(c, `Ravager: you may have ${nameOf(u)} deal ${power(u)} damage to a unit in its arena`, all().filter(x => x !== u && arenaOf(x) === arenaOf(u)), { may: true, hint: 'foe' });
  if (t !== null) { say(`${nameOf(u)} deals ${power(u)} damage to ${nameOf(t)}`); damage(t, power(u), { src: u }); }
} }] };
// Long Live the Empire
E('ASH_103', c => { const t = pick(c, 'Defeat a friendly IMPERIAL unit', mine(c).filter(u => hasTrait(u, 'Imperial')), { hint: 'sac' }); if (t !== null && defeat(t)) resourceTop(c.p); });
// Dathomiri Magicks
A.ASH_104 = {
  costSelf: (u, p) => (units(p).some(x => hasTrait(x, 'Force')) ? -1 : 0),
  event: c => {
    for (let k = 0; k < 3; k++) {
      const t = pick(c, `Play a non-VEHICLE unit that costs 2 or less from your discard pile for free (${k + 1} of up to 3)`, P(c.p).disc.filter(u => unitCard(u) && !hasTrait(u, 'Vehicle') && costOfCard(u) <= 2 && canPlay(c.p, u, { free: true })), { may: true, hint: 'best' });
      if (t === null) break;
      playCard(c.p, t, { free: true });
    }
  },
};
// Bo-Katan Kryze
A.ASH_105 = { stat: (s, u) => (u === s && units(ctrlOf(s)).some(x => x !== s && hasTrait(x, 'Mandalorian')) ? { kw: { raid: 2 } } : null) };
// Clan Wren Loyalist
A.ASH_107 = { played: c => searchTop(c.p, 5, u => (data(u).tr || []).some(t => units(c.p).some(x => hasTrait(x, t))), 1) };
// Crix Madine
A.ASH_108 = { played: c => {
  const most = ['ground', 'space'].filter(a => { const n = units(c.p).filter(u => arenaOf(u) === a).length; return n > 0 && opponents(c.p).every(q => units(q).filter(u => arenaOf(u) === a).length < n); }).length;
  const o = { filter: u => unitCard(u) && hasAspect(u, 'Heroism'), reduce: 2 * most, may: true, prompt: `You may play a Heroism unit from your hand (it costs ${2 * most} less)` };
  if (P(c.p).hand.some(u => o.filter(u) && canPlay(c.p, u, o))) playFromHand(c.p, o);
} };
// T-6 Shuttle 1974
A.ASH_109 = { action: [{ label: 'Give another unit +2/+2 for this phase; you may attack with it', cost: { exh: 1 }, run: c => {
  const t = pick(c, 'Give another unit +2/+2 for this phase', all().filter(u => u !== c.me), { hint: 'ally' }); if (t === null) return;
  stFx(t, 2, 2);
  if (isUnit(t) && ctrlOf(t) === c.p && canAttack(t) && yn(c.p, `Attack with ${nameOf(t)}?`)) attackWith(c.p, { filter: u => u === t });
} }] };
// Admiral Ackbar
A.ASH_110 = { played: c => {
  if (!yn(c.p, 'Admiral Ackbar: defeat him to play space units from the top 10 cards of your deck for free?') || !defeat(c.me)) return;
  const top = topCards(c.p, searchCount(c.p, 10)); peek(c.p, top);
  let left = 5, pool = top.slice();
  for (;;) {
    const u = pick(c, `Play a space unit for free (combined cost ${5 - left} of 5)`, pool.filter(x => unitCard(x) && (data(x).ar || []).includes('space') && costOfCard(x) <= left), { may: true, hint: 'best' });
    if (u === null) break;
    left -= costOfCard(u); pool = pool.filter(x => x !== u);
    playCard(c.p, u, { free: true });
  }
  bottomRandom(pool);
} };
// Children of the Watch
A.ASH_111 = { played: c => mandalorians(c.p, 2) };
// Luke Skywalker (Answering the Call)
A.ASH_112 = { played: c => { if (mine(c).length < 4) return; for (const u of foes(c)) damage(u, 3, { defer: true }); sweep(); } };
// Mandalorian Flagship
A.ASH_113 = { stat: (s, u) => {
  if (u !== s) return null;
  const p = ctrlOf(s);
  return { p: units(p).filter(x => x !== s && hasTrait(x, 'Mandalorian')).length, ...(units(p).some(isLeader) ? { kw: { ambush: true } } : {}) };
} };
// Sabine's Lightsaber
A.ASH_114 = { stat: (s, u) => (host(s) === u && (nameOf(u) === 'Sabine Wren' || hasTrait(u, 'Force')) ? { kw: { restore: 2 } } : null) };
// The Student Guides the Master
E('ASH_115', c => { const t = pick(c, 'Give a friendly unit +1/+0 for each other friendly unit with less power', mine(c), { hint: 'ally' }); if (t === null) return; const n = mine(c).filter(u => u !== t && power(u) < power(t)).length; stFx(t, n, 0); });

// ---------------------------------------------------------------------------------------------
// Command
// ---------------------------------------------------------------------------------------------
// Ant Droid
A.ASH_116 = { defeated: c => draw(c.p, 1) };
// 8D8
A.ASH_118 = { action: [{ label: 'Deal 1 damage to another friendly unit; if you do, search the top 5 for a unit', cost: { exh: 1 }, can: c => others(c).length > 0, run: c => {
  const t = pick(c, 'Deal 1 damage to another friendly unit', others(c), { hint: 'sac' }); if (t === null) return;
  if (damage(t, 1) > 0) searchTop(c.p, 5, unitCard, 1);
} }] };
// Greef Karga
A.ASH_119 = { action: [{ label: 'If your base was attacked this phase, create a Mandalorian token', cost: { res: 1, exh: 1 }, run: c => {
  if (ph().attacks.some(a => a.t === 'base' && a.p !== c.p && (a.q === undefined || a.q === c.p))) mandalorians(c.p, 1);
} }] };
// Warrior of Clan Kryze
A.ASH_120 = { stat: (s, u) => (u === s && units(ctrlOf(s)).some(x => x !== s && card(x).x) ? { kw: { sentinel: true } } : null) };
// Consortium StarViper
A.ASH_122 = { stat: (s, u) => (u === s && hasInitiative(ctrlOf(s)) ? { kw: { restore: 2 } } : null) };
// Lang
A.ASH_123 = { action: [{ label: 'Deal damage equal to his power to a ground unit', cost: { exh: 1 }, run: c => {
  const t = pick(c, `Lang deals ${power(c.me)} damage to a ground unit`, all().filter(ground), { hint: 'foe' }); if (t !== null) damage(t, power(c.me));
} }] };
// Protectorate Fighter
A.ASH_124 = { played: c => { if (mine(c).some(isUnique)) mandalorians(c.p, 1); } };
// Stolen Eta Shuttle
A.ASH_125 = { stat: (s, u) => (u === s && hasInitiative(ctrlOf(s)) ? { p: 2 } : null) };
// The Twins
const twins = c => { const t = pick(c, 'You may give another friendly unit Sentinel for this phase', others(c), { may: true, hint: 'ally' }); if (t !== null) { kwFx(t, { sentinel: true }); say(`${nameOf(t)} gains Sentinel for this phase`); } };
A.ASH_127 = { played: twins, attack: twins, when: [{ ev: 'unitDefeated', if: c => c.ev.ctrl === c.p && c.ev.u !== c.me, run: c => healBase(c.p, 1) }] };
// Bothan-5: the defeated unit goes from the discard pile under Bothan-5 as a captured card (as core.js capture)
A.ASH_128 = { when: [{ ev: 'unitDefeated', if: c => c.ev.ctrl === c.p && c.ev.u !== c.me && !(c.ev.tr || []).includes('Vehicle') && card(c.ev.u).z === 'disc' && card(c.me).b5 !== G().round, may: 'capture that unit from your discard pile', run: c => {
  const t = c.ev.u;
  if (card(t).z !== 'disc' || !isUnit(c.me) || !yn(c.p, `Bothan-5: capture ${nameOf(t)} from your discard pile?`)) return;
  card(c.me).b5 = G().round;
  moveTo(t, 'out');
  const x = card(t); x.z = 'cap'; x.guard = c.me;
  (card(c.me).cap ||= []).push(t);
  say(`Bothan-5 captures ${nameOf(t)} from ${seatName(c.p)}'s discard pile`);
} }] };
// Queen Soruna
const soruna = c => {
  const r = pick(c, 'You may reveal a unit from your hand', P(c.p).hand.filter(unitCard), { may: true, hint: 'best' }); if (r === null) return;
  const k = costOfCard(r); say(`${seatName(c.p)} reveals ${nameOf(r)} (cost ${k})`);
  const t = pick(c, `Deal 3 damage to a unit that costs ${k}`, all().filter(u => costOfCard(u) === k), { hint: 'foe' }); if (t !== null) damage(t, 3);
};
A.ASH_132 = { played: soruna, attack: soruna };
// Trask Walker
const trask = c => {
  const t = pick(c, 'Choose a unit in your discard pile that costs 7 or less', P(c.p).disc.filter(u => unitCard(u) && costOfCard(u) <= 7), { hint: 'best' }); if (t === null) return;
  const v = choose(c.p, `${nameOf(t)}`, [['bottom', 'Put it on the bottom of your deck and heal 3 damage from your base'], ['hand', 'Return it to your hand']]);
  if (v === 'sbottom') { moveTo(t, 'deckBottom'); say(`${seatName(c.p)} puts ${nameOf(t)} on the bottom of their deck`); healBase(c.p, 3); } else { moveTo(t, 'hand'); say(`${nameOf(t)} returns to ${seatName(c.p)}'s hand`); }
};
A.ASH_133 = { played: trask, attack: trask };
// Warrior's Legacy
A.ASH_134 = { grant: { defeated: c => mandalorians(c.p, 1) } };
// The Darksaber (core.js isLeader, traitsOf; rules.js aspectPenalty)
A.ASH_135 = { trait: 'Mandalorian', makesLeader: true, provideAsp: true };
// Display of Strength
E('ASH_136', c => { const t = pick(c, 'Give a unit +3/+3 for this phase', all(), { hint: 'ally' }); if (t !== null) stFx(t, 3, 3); });
// Wipe Them Out (Forceteki: when the attacker defeats the defender, its excess may go to an enemy unit in that arena)
GRANTS.ASH_137 = c => {
  if (!c.ev.defeated || !(c.ev.excess > 0)) return;
  const a = card(c.me).wipeArena || arenaOf(c.me);
  const t = pick(c, `You may deal ${c.ev.excess} excess damage to another enemy unit in the same arena`, foes(c).filter(u => arenaOf(u) === a), { may: true, hint: 'foe' }); if (t !== null) damage(t, c.ev.excess);
};
E('ASH_137', c => attackWith(c.p, { grant: { completes: 'ASH_137' }, before: (u, t) => { card(u).wipeArena = t !== 'base' && isUnit(t) ? arenaOf(t) : arenaOf(u); }, prompt: 'Attack with a unit (its excess damage may go to another unit)' }));
// Turning the Tide
E('ASH_138', c => { const t = pick(c, 'Choose a unit: deal 1 damage to it for each friendly unit', all(), { hint: 'foe' }); if (t !== null) damage(t, mine(c).length); });
// Hold Them Off
E('ASH_139', c => { const f = pick(c, 'Choose a friendly unit', mine(c), { hint: 'ally' }); if (f === null) return; const a = arenaOf(f); divide(c.p, power(f), () => all().filter(u => arenaOf(u) === a), `${nameOf(f)} deals ${power(f)} damage divided among units in its arena`); });
// Stronger Together
E('ASH_140', c => mandalorians(c.p, 2));
