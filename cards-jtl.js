/**
 * cards-jtl.js — Jump to Lightspeed (JTL): every card's abilities, registered in REG.abil['JTL_nnn'] (see cards.js for an
 * entry's shape). Jump to Lightspeed adds to an entry:
 *   pilot: { … }   the card's abilities while it is attached as an upgrade (a unit played with Piloting, a leader deployed as
 *                  a Pilot, L3-37, Phantom II): played (When played as an upgrade, c.ev.host), deployed (a leader's "When
 *                  deployed as an upgrade"), stat (s = the upgrade: host(s) is the attached unit), grant (abilities the attached
 *                  unit gains; c.me is the attached unit), onAttach, onDetach, action, when, wouldDefeat, immune (the attached
 *                  unit can't be defeated or returned to hand by enemy abilities), upImmune (this upgrade can't be defeated by
 *                  enemy abilities), extraPilot (one more Pilot may be played or deployed on the attached unit).
 *   pilotAnyway (R2-D2), extraPilot (Millennium Falcon), wouldDefeat (L3-37), immune (Chewbacca), againWD (Grand Admiral
 *   Thrawn), indirectPlus (Hunting Aggressor), assignIndirect (Devastator), assignIndirectBy (Targeting Computer),
 *   halfCosts (The Starhawk), noReadyIf (Rampart), cantAttack (Corporate Defense Shuttle), epicCost (Admiral Trench).
 *   Bases: startHand (Colossus, Nabat Village), noMull (Nabat Village), minDeck (Data Vault, Thermal Oscillator). copies:
 *   how many copies a deck may hold (Swarming Vulture Droid).
 * Indirect damage, the X-Wing and TIE Fighter tokens and the Piloting rules are in core.js / rules.js.
 * Forceteki (server/game/cards/04_JTL) was the reference for each ruling.
 */
import {
  G, card, data, nameOf, ctrlOf, ownerOf, other, P, say, isLeader, isUnit, units, hasTrait, isUnique, costOfCard, power, remaining,
  isDamaged, kwOf, resources, readyRes, hasInitiative, pickUnit, pickMany, yn, choose, num, ask1, pickPlayer, moveTo, shuffleDeck, draw,
  topCards, discardFromHand, discardTop, putOnBottom, addResource, addFx, damage, damageBase, healBase, heal, giveExp, giveShield,
  exhaust, ready, defeat, defeatAll, bounce, takeControl, upgradesOn, defeatUpgrade, detach, sweep, arenaOf, ph, CARDS, GRANTS, seatName,
  isVehicle, pilotsOn, pilotLimit, canPilot, isUpgraded, indirect, xWings, tieFighters, useWhenDefeated, selfItems, gainedDefeated,
  abilOf, abilLost, isToken, traitsOf, REG,
  atHome, leadersHome, opponents, players,
} from './core.js';
import { attackWith, playCard, canPlay, upgradeHosts, attach, pilotToArena, deployPilot, extraAction, pilotingCost, canAttack, pay, canPay, removeLists } from './rules.js';
import {
  A, E, opp, foes, mine, all, stFx, kwFx, pick, nonLeader, ground, atkNow, peek, pickUnitOrBase, hitAny, searchTop, playFromHand,
  pickUpgrade, host, opps, pickOpp, defender,
} from './cards.js';
/** The most space units any opponent of p controls ("an opponent controls more space units"). */
const mostFoeSpace = (st, p) => Math.max(0, ...opponents(st, p).map(q => spaceOf(st, q).length));

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------
const space = (st, u) => arenaOf(st, u) === 'space';
const spaceOf = (st, p) => units(st, p).filter(x => space(st, x));
const odd = n => n % 2 === 1;
const vehicleNoPilot = (st, h) => isUnit(st, h) && isVehicle(st, h) && pilotsOn(st, h).length === 0;
/** Keywords (and stats) the attached unit gets: a Pilot's "Attached unit gains Sentinel". */
const onHost = (r, cond) => (st, s, u) => (host(st, s) === u && (!cond || cond(st, s, u)) ? (typeof r === 'function' ? r(st, s, u) : r) : null);
/** Controls a card with this name as a unit, an upgrade or a leader ("If you control Boba Fett (as a unit, upgrade, or leader)"). */
const controlsAny = (st, p, name) => units(st, p).some(u => nameOf(st, u) === name) || leadersHome(st, p).some(l => nameOf(st, l) === name)
  || all(st).some(u => card(st, u).ups.some(up => ctrlOf(st, up) === p && nameOf(st, up) === name));
/** The upgrade cards p controls in play. */
const upsOf = (st, p) => all(st).flatMap(u => card(st, u).ups).filter(up => ctrlOf(st, up) === p);
/** Friendly Pilot units and upgrades other than `except` (Nien Nunb, Red Leader). */
const pilotCount = (st, p, except) => units(st, p).filter(u => u !== except && hasTrait(st, u, 'Pilot')).length + upsOf(st, p).filter(up => up !== except && hasTrait(st, up, 'Pilot')).length;
/** "Deal n indirect damage to a player": the controller chooses the player. */
function indirectTo(st, c, n, o = {}) {
  const q = o.q !== undefined ? o.q : pickPlayer(st, c.p, `Deal ${n} indirect damage to which player?`, { hint: 'opp' });
  return q === null ? { n: 0, base: 0, units: [] } : indirect(st, c.p, q, n, o);
}
/** "You may attack with …": nothing happens if no such unit can attack, or the player declines. */
function mayAttack(st, c, prompt, o = {}) {
  if (!units(st, c.p).some(u => (!o.filter || o.filter(u)) && canAttack(st, u, o))) return false;
  if (!yn(st, c.p, `${prompt}?`)) return false;
  return attackWith(st, c.p, { ...o, prompt });
}
/** Move a unit to the other arena, keeping everything on it (Blue Leader). */
function moveArena(st, u, arena) {
  const c = card(st, u), was = c.z;
  if (was === arena) return;
  const z = P(st, c.ctrl)[was]; z.splice(z.indexOf(u), 1);
  c.z = arena; P(st, c.ctrl)[arena].push(u);
  say(st, `${nameOf(st, u)} moves to the ${arena} arena`);
}
/** Can upgrade it (from upgradesOn) go onto unit h for controller p (Hondo Ohnaka, U-Wing Lander, Shuttle ST-149)? */
function canMoveTo(st, p, it, h) {
  if (h === it.u || !isUnit(st, h)) return false;
  if (it.k !== 'up') return true;
  const up = it.up;
  if (hasTrait(st, up, 'Pilot') && (CARDS[card(st, up).id].t === 'unit' || CARDS[card(st, up).id].t === 'leader')) return isVehicle(st, h) && pilotsOn(st, h).filter(x => x !== up).length < pilotLimit(st, h);
  if (CARDS[card(st, up).id].t !== 'upgrade') return false;
  return upgradeHosts(st, p, up).includes(h);
}
/** Move an upgrade (a card, or an Experience or Shield token) onto unit h under p's control. */
function moveUpgrade(st, p, it, h) {
  if (it.k === 'up') { attach(st, it.up, h, p, { moved: true }); return; }
  if (it.k === 'ex') { card(st, it.u).ex--; card(st, h).ex++; say(st, `An Experience token moves to ${nameOf(st, h)}`); } else { card(st, it.u).sh--; card(st, h).sh++; say(st, `A Shield token moves to ${nameOf(st, h)}`); }
  sweep(st);
}
/** Choose an upgrade among `items` (from upgradesOn) and a unit it may move to, then move it; returns true if it moved. */
function pickAndMove(st, p, prompt, items, units0, o = {}) {
  const ok = items.filter(it => units0.some(h => canMoveTo(st, p, it, h)));
  const opts = ok.map((it, i) => ({ v: `m${i}`, u: it.u, label: `${nameOf(st, it.u)}: ${it.label}` }));
  const v = ask1(st, p, prompt, opts, { may: !!o.may, hint: 'foe' });
  if (v === null) return false;
  const it = ok[Number(v.slice(1))];
  const h = pickUnit(st, p, `Attach ${it.label} to`, units0.filter(x => canMoveTo(st, p, it, x)), { hint: 'ally' });
  if (h === null) return false;
  moveUpgrade(st, p, it, h);
  return true;
}
/** Deal up to n damage divided as p chooses among any number of units (Boba Fett, Any Methods Necessary). */
function divideUpTo(st, p, n, prompt) {
  let left = n;
  while (left > 0) {
    const u = pickUnit(st, p, `${prompt} (${left} left)`, all(st), { may: true, hint: 'foe' });
    if (u === null) break;
    const k = num(st, p, `How much of it to ${nameOf(st, u)}?`, 1, left);
    damage(st, u, k); left -= k;
  }
}
/** Heal up to n damage in total, divided among any number of units (Trace Martez). */
function healUpTo(st, p, n) {
  let left = n;
  while (left > 0) {
    const u = pickUnit(st, p, `Heal damage from a unit (${left} left)`, all(st).filter(x => isDamaged(st, x)), { may: true, hint: 'heal' });
    if (u === null) break;
    const k = num(st, p, `Heal how much from ${nameOf(st, u)}?`, 1, Math.min(left, card(st, u).d));
    heal(st, u, k); left -= k;
  }
}
/** Play a card from p's hand, as its own type or with Piloting (Lando Calrissian; Wedge Antilles: o.pilotOnly). */
function playAny(st, p, o = {}) {
  const modes = u => {
    const d = data(st, u), out = [];
    if (!o.pilotOnly) {
      if (d.t === 'upgrade') { if (upgradeHosts(st, p, u).some(h => canPlay(st, p, u, { ...o, to: h }))) out.push('normal'); } else if (canPlay(st, p, u, o)) out.push('normal');
    }
    if (d.t === 'unit' && pilotingCost(st, u) !== null && units(st, p).some(h => canPilot(st, u, h) && canPlay(st, p, u, { ...o, pilot: 1, to: h }))) out.push('pilot');
    return out;
  };
  const cands = P(st, p).hand.filter(u => modes(u).length);
  const u = pickUnit(st, p, o.prompt || 'Play a card from your hand', cands, { hint: 'play' });
  if (u === null) return null;
  const m = modes(u);
  const asPilot = m.length === 1 ? m[0] === 'pilot' : choose(st, p, `Play ${nameOf(st, u)}`, [['unit', 'As a unit'], ['pilot', 'As a Pilot upgrade']]) === 'spilot';
  const { prompt, pilotOnly, ...rest } = o;
  playCard(st, p, u, asPilot ? { ...rest, pilot: 1 } : rest);
  return u;
}
/** The When Defeated abilities a unit in play has now: printed and gained (Chimaera). */
const wdOf = (st, u) => [...(abilOf(st, u).defeated && !abilLost(st, u) ? [abilOf(st, u).defeated] : []), ...gainedDefeated(st, u)];
const lkiOf = (st, u) => ({ u, ctrl: ctrlOf(st, u), own: ownerOf(st, u), id: card(st, u).id, n: nameOf(st, u), p: power(st, u), tr: traitsOf(st, u), cost: costOfCard(st, u), arena: arenaOf(st, u) });
const playedPilot = (st, x) => (ph(st).pilots || []).includes(x);
const playedUnits = (st, p) => ph(st).played[p].filter(x => data(st, x).t === 'unit' && !playedPilot(st, x));
const hasWD = (st, u) => !!(REG.abil[card(st, u).id] || {}).defeated;
const firstOf = (st, c, label, trait) => pick(st, c, label, all(st).filter(u => hasTrait(st, u, trait)), { hint: 'ally' });

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
const asajj = (st, c, may) => {
  const f = pick(st, c, 'Deal 1 damage to a friendly unit', mine(st, c), { may, hint: 'sac' }); if (f === null) return;
  const a = arenaOf(st, f);
  if (!damage(st, f, 1)) return;
  const e = pick(st, c, `Deal 1 damage to an enemy unit in the ${a} arena`, foes(st, c).filter(u => arenaOf(st, u) === a), { hint: 'foe' }); if (e !== null) damage(st, e, 1);
};
A.JTL_001 = {
  lead: { action: [{ label: 'Deal 1 damage to a friendly unit; if you do, 1 damage to an enemy unit in its arena', cost: { exh: 1 }, run: (st, c) => asajj(st, c, false) }] },
  unit: {},
  pilot: { stat: onHost({ kw: { grit: true } }), grant: { attack: (st, c) => asajj(st, c, true) } },
};
A.JTL_002 = {
  lead: { againWD: (st, s, p) => { if (card(st, s).x || !atHome(st, s)) return false; if (!yn(st, p, 'Grand Admiral Thrawn: exhaust him to use that When Defeated ability again?')) return false; exhaust(st, s); return true; } },
  unit: { againWD: (st, s, p) => { if (card(st, s).tw === G(st).round) return false; if (!yn(st, p, 'Grand Admiral Thrawn: use that When Defeated ability again?')) return false; card(st, s).tw = G(st).round; return true; } },
};
A.JTL_003 = {
  lead: { action: [{ label: 'Play a card from your hand; then, with a ground and a space unit, give a Shield token to a unit', cost: { res: 1, exh: 1 }, run: (st, c) => {
    if (playAny(st, c.p) === null) return;
    if (!(mine(st, c).some(x => ground(st, x)) && mine(st, c).some(x => space(st, x)))) return;
    const t = pick(st, c, 'Give a Shield token to a unit', all(st), { hint: 'ally' }); if (t !== null) giveShield(st, t);
  } }] },
  unit: {},
  pilot: {
    stat: onHost({ kw: { sentinel: true } }),
    deployed: (st, c) => { const t = pick(st, c, 'You may give a Shield token to a unit in a different arena', all(st).filter(u => arenaOf(st, u) !== arenaOf(st, c.ev.host)), { may: true, hint: 'ally' }); if (t !== null) giveShield(st, t); },
  },
};
A.JTL_004 = {
  lead: { action: [{ label: 'Heal 2 damage from a Vehicle unit that attacked this phase', cost: { exh: 1 }, run: (st, c) => { const t = pick(st, c, 'Heal 2 damage from a Vehicle unit that attacked this phase', all(st).filter(u => isVehicle(st, u) && ph(st).attacked.includes(u)), { hint: 'heal' }); if (t !== null) heal(st, t, 2); } }] },
  unit: { attack: (st, c) => { const t = pick(st, c, 'You may heal 2 damage from a Vehicle unit', all(st).filter(x => isVehicle(st, x)), { may: true, hint: 'heal' }); if (t !== null) heal(st, t, 2); } },
};
A.JTL_005 = {
  lead: { action: [{ label: 'Play a Capital Ship unit from your hand (it costs 1 less)', cost: { exh: 1 }, run: (st, c) => playFromHand(st, c.p, { filter: u => data(st, u).t === 'unit' && hasTrait(st, u, 'Capital Ship'), reduce: 1, prompt: 'Play a Capital Ship unit (it costs 1 less)' }) }] },
  unit: { costMod: (st, s, p, u, o) => (ctrlOf(st, s) === p && !(o && o.pilot) && data(st, u).t === 'unit' && hasTrait(st, u, 'Capital Ship') ? -2 : 0) },
};
A.JTL_006 = {
  lead: { action: [{ label: 'If you attacked with a non-token Vehicle unit this phase, create a TIE Fighter token', cost: { exh: 1 }, run: (st, c) => { if ((ph(st).atks || []).some(a => a.p === c.p && a.u !== c.me && !a.token && a.tr.includes('Vehicle'))) tieFighters(st, c.p, 1); } }] },
  unit: {},
  pilot: { deployed: (st, c) => tieFighters(st, c.p, 2) },
};
const resistanceish = (st, u) => hasTrait(st, u, 'Resistance') || card(st, u).ups.some(up => hasTrait(st, up, 'Resistance'));
A.JTL_007 = {
  lead: { action: [{ label: 'Give a Resistance unit (or one with a Resistance upgrade) +2/+2 for this phase', cost: { res: 1, exh: 1 }, run: (st, c) => { const t = pick(st, c, 'Give a Resistance unit or a unit with a Resistance upgrade +2/+2 for this phase', all(st).filter(x => resistanceish(st, x)), { hint: 'ally' }); if (t !== null) stFx(st, t, 2, 2); } }] },
  unit: { attack: (st, c) => { const t = pick(st, c, 'You may give another Resistance unit (or one with a Resistance upgrade) +2/+2 for this phase', all(st).filter(u => u !== c.me && resistanceish(st, u)), { may: true, hint: 'ally' }); if (t !== null) stFx(st, t, 2, 2); } },
};
A.JTL_008 = {
  lead: { action: [{ label: 'Play a card from your hand using Piloting (it costs 1 less)', cost: { exh: 1 }, run: (st, c) => playAny(st, c.p, { pilotOnly: true, reduce: 1, prompt: 'Play a card using Piloting (it costs 1 less)' }) }] },
  unit: {},
  pilot: { grant: { attack: (st, c) => { addFx(st, { k: 'cost', p: c.p, n: -1, req: { trait: 'Pilot' }, once: 1, until: 'phase' }); say(st, 'The next Pilot card played this phase costs 1 less'); } } },
};
A.JTL_009 = {
  lead: { when: [{ ev: 'nonCombatDamage', if: (st, c) => c.ev.by === c.p && atHome(st, c.me) && !card(st, c.me).x, may: 'exhaust Boba Fett to deal 1 indirect damage to a player', run: (st, c) => { exhaust(st, c.me); indirectTo(st, c, 1); } }] },
  unit: {},
  pilot: { deployed: (st, c) => divideUpTo(st, c.p, 4, 'Deal up to 4 damage divided among any number of units') },
};
const foPlayed = (st, c, other0) => ph(st).played[c.p].some(u => (!other0 || u !== c.me) && hasTrait(st, u, 'First Order'));
A.JTL_010 = {
  lead: { action: [{ label: 'If you played a First Order card this phase, deal 1 damage to a base', cost: { exh: 1 }, run: (st, c) => { if (!foPlayed(st, c)) return; const b = pickUnitOrBase(st, c.p, 'Deal 1 damage to a base', [], { hint: 'foe' }); if (b !== null) hitAny(st, b, 1, c.p); } }] },
  unit: { attack: (st, c) => {
    if (!foPlayed(st, c, true)) return;
    const t = pick(st, c, 'You may deal 1 damage to a unit (then 1 damage to a base)', all(st), { may: true, hint: 'foe' }); if (t === null) return;
    if (!damage(st, t, 1)) return;
    const b = pickUnitOrBase(st, c.p, 'Deal 1 damage to a base', [], { hint: 'foe' }); if (b !== null) hitAny(st, b, 1, c.p);
  } },
};
A.JTL_011 = {
  lead: { action: [{ label: 'Play a Vehicle unit from your hand; then give another unit +1/+0 for this phase', cost: { exh: 1 }, run: (st, c) => {
    const u = playFromHand(st, c.p, { filter: x => data(st, x).t === 'unit' && hasTrait(st, x, 'Vehicle'), prompt: 'Play a Vehicle unit' }); if (u === null) return;
    const t = pick(st, c, 'Give another unit +1/+0 for this phase', all(st).filter(x => x !== u), { hint: 'ally' }); if (t !== null) stFx(st, t, 1, 0);
  } }] },
  unit: {},
  pilot: { grant: { attack: (st, c) => { const t = pick(st, c, 'You may give another unit in this arena +1/+0 for this phase', all(st).filter(u => u !== c.me && arenaOf(st, u) === arenaOf(st, c.me)), { may: true, hint: 'ally' }); if (t !== null) stFx(st, t, 1, 0); } } },
};
A.JTL_012 = {
  lead: { action: [{ label: 'If you attacked with a Fighter unit this phase, deal 1 damage to a unit', cost: { exh: 1 }, run: (st, c) => { if (!(ph(st).atks || []).some(a => a.p === c.p && a.u !== c.me && a.tr.includes('Fighter'))) return; const t = pick(st, c, 'Deal 1 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 1); } }] },
  unit: {},
  pilot: { upImmune: true, grant: { attack: (st, c) => { if (!hasTrait(st, c.me, 'Fighter')) return; const t = pick(st, c, 'You may deal 3 damage to a unit', all(st), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 3); } } },
};
A.JTL_013 = {
  lead: { action: [{ label: 'Flip Poe Dameron and attach him as a Pilot to a friendly Vehicle without a Pilot', cost: { res: 1, exh: 1 }, can: (st, c) => mine(st, c).some(x => vehicleNoPilot(st, x)), run: (st, c) => { const h = pick(st, c, 'Attach Poe Dameron to', mine(st, c).filter(x => vehicleNoPilot(st, x)), { hint: 'ally' }); if (h !== null) deployPilot(st, c.me, h, c.p); } }] },
  unit: {},
  pilot: { action: [{ label: 'Attach Poe Dameron to another friendly Vehicle without a Pilot', cost: { res: 1, round: 1 }, can: (st, c) => mine(st, c).some(h => h !== host(st, c.me) && vehicleNoPilot(st, h)), run: (st, c) => { const h = pick(st, c, 'Attach Poe Dameron to', mine(st, c).filter(x => x !== host(st, c.me) && vehicleNoPilot(st, x)), { hint: 'ally' }); if (h !== null) attach(st, c.me, h, c.p, { moved: true }); } }] },
};
A.JTL_014 = {
  lead: {
    epicCost: { res: 3, exh: 1 },
    action: [{ label: 'Discard a card that costs 3 or more from your hand, then draw a card', cost: { exh: 1 }, run: (st, c) => { const t = pick(st, c, 'Discard a card that costs 3 or more', P(st, c.p).hand.filter(u => costOfCard(st, u) >= 3), { hint: 'worst' }); if (t === null) return; discardFromHand(st, c.p, t); draw(st, c.p, 1); } }],
  },
  unit: { deployed: (st, c) => {
    const top = topCards(st, c.p, 4); if (!top.length) return;
    say(st, `${seatName(st, c.p)} reveals ${top.map(x => nameOf(st, x)).join(', ')}`);
    const q = pickOpp(st, c, 'Admiral Trench: which opponent chooses 2 of these cards to discard?');
    const gone = top.length <= 2 ? top.slice() : pickMany(st, q, 'Admiral Trench: discard 2 of these cards', top, 2, { min: 2, hint: 'best' });
    for (const u of gone) moveTo(st, u, 'disc');
    const left = top.filter(u => !gone.includes(u));
    if (!left.length) return;
    const d = left.length === 1 ? left[0] : pickUnit(st, c.p, 'Draw one of these (the other is discarded)', left, { hint: 'best' });
    moveTo(st, d, 'hand'); say(st, `${seatName(st, c.p)} draws ${nameOf(st, d)}`);
    for (const u of left.filter(x => x !== d)) moveTo(st, u, 'disc');
  } },
};
A.JTL_015 = {
  lead: { action: [{ label: 'Attack with a space unit (+1/+0 and Saboteur)', cost: { res: 1, exh: 1 }, run: (st, c) => attackWith(st, c.p, { filter: x => space(st, x), p: 1, kw: { saboteur: true }, sab: true, prompt: 'Attack with a space unit (+1/+0, Saboteur)' }) }] },
  unit: {},
  pilot: { stat: onHost((st, s, u) => ({ p: hasTrait(st, u, 'Transport') ? 1 : 0, kw: { saboteur: true } })) },
};
const ackbar = (st, c, cands, may) => { const t = pick(st, c, 'Exhaust a unit: its controller creates an X-Wing token', cands, { may, hint: 'foe' }); if (t === null || card(st, t).x) return; exhaust(st, t); xWings(st, ctrlOf(st, t), 1); };
A.JTL_016 = {
  lead: { action: [{ label: 'Exhaust a non-leader unit; its controller creates an X-Wing token', cost: { res: 1, exh: 1 }, run: (st, c) => ackbar(st, c, all(st).filter(x => nonLeader(st, x)), false) }] },
  unit: { attack: (st, c) => ackbar(st, c, all(st), true) },
};
A.JTL_017 = {
  lead: { action: [{ label: 'Reveal the top card of your deck, then attack with a unit', cost: { exh: 1 }, run: (st, c) => {
    const top = topCards(st, c.p, 1)[0];
    if (top !== undefined) say(st, `${seatName(st, c.p)} reveals ${nameOf(st, top)} (cost ${costOfCard(st, top)})`);
    attackWith(st, c.p, { bonusFn: u => (top !== undefined && odd(costOfCard(st, top)) && odd(costOfCard(st, u)) && costOfCard(st, top) !== costOfCard(st, u) ? 1 : 0), prompt: 'Attack with a unit (+1/+0 if it and the revealed card have different odd costs)' });
  } }] },
  unit: {},
  pilot: { deployed: (st, c) => {
    const n = [...mine(st, c), ...upsOf(st, c.p)].filter(u => odd(costOfCard(st, u))).length;
    let k = 0; for (const r of P(st, c.p).res) if (k < n && card(st, r).x) { ready(st, r); k++; }
    if (k) say(st, `${seatName(st, c.p)} readies ${k} resource${k > 1 ? 's' : ''}`);
  } },
};
const blankMany = (st, c) => { for (const u of pickMany(st, c.p, 'Choose a friendly unit: it loses all abilities for this round', mine(st, c), 99, { hint: 'ally' })) { addFx(st, { k: 'noAbil', u, until: 'round' }); say(st, `${nameOf(st, u)} loses all abilities for this round`); } };
A.JTL_018 = {
  lead: { action: [{ label: 'A friendly unit loses all abilities for this round; take an extra action', cost: { exh: 1 }, run: (st, c) => {
    const t = pick(st, c, 'A friendly unit loses all abilities for this round', mine(st, c), { hint: 'ally' });
    if (t !== null) { addFx(st, { k: 'noAbil', u: t, until: 'round' }); say(st, `${nameOf(st, t)} loses all abilities for this round`); }
    extraAction(st, c.p);
  } }] },
  unit: { attack: blankMany },
  pilot: { grant: { attack: blankMany } },
};

// ---------------------------------------------------------------------------------------------
// Bases (the ones without text need no entry)
// ---------------------------------------------------------------------------------------------
A.JTL_021 = { startHand: -1 };
A.JTL_024 = { minDeck: 10 };
A.JTL_025 = { minDeck: -5 };
A.JTL_028 = { startHand: 3, noMull: true, when: [{ ev: 'phaseStart', if: st => G(st).round === 1, run: (st, c) => {
  for (let k = 0; k < 3 && P(st, c.p).hand.length; k++) {
    const u = pickUnit(st, c.p, `Nabat Village: put a card from your hand on the bottom of your deck (${k + 1} of 3; each next one goes under it)`, P(st, c.p).hand, { hint: 'worst' });
    putOnBottom(st, u);
  }
  say(st, `${seatName(st, c.p)} puts 3 cards on the bottom of their deck`);
} }] };

// ---------------------------------------------------------------------------------------------
// Vigilance
// ---------------------------------------------------------------------------------------------
A.JTL_032 = { costMod: (st, s, p, u, o) => (isUnit(st, s) && ctrlOf(st, s) === p && !(o && o.pilot) && data(st, u).t === 'unit' && hasWD(st, u) && !playedUnits(st, p).some(x => hasWD(st, x)) ? -1 : 0) };
A.JTL_033 = { defeated: (st, c) => { const b = pickUnitOrBase(st, c.p, 'Heal 2 damage from a base', [], { hint: 'heal' }); if (b !== null) healBase(st, Number(b.slice(1)), 2); } };
A.JTL_034 = { pilot: { stat: onHost({ kw: { grit: true } }) } };
A.JTL_035 = { pilot: { grant: { attack: (st, c) => { const t = pick(st, c, 'Give an enemy unit in this arena -1/-1 for this phase', foes(st, c).filter(u => arenaOf(st, u) === arenaOf(st, c.me)), { hint: 'foe' }); if (t !== null) stFx(st, t, -1, -1); } } } };
A.JTL_036 = { pilot: { onAttach: (st, c) => { if (isUnit(st, c.ev.host)) giveShield(st, c.ev.host); } } };
A.JTL_037 = { attack: (st, c) => { const n = card(st, c.me).d; const t = pick(st, c, `You may deal ${n} damage to a unit`, all(st), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, n); } };
A.JTL_038 = { played: (st, c) => {
  if (!isUnit(st, c.me)) return;
  const cands = [...mine(st, c).filter(u => u !== c.me && hasTrait(st, u, 'Pilot')), ...upsOf(st, c.p).filter(up => hasTrait(st, up, 'Pilot') && host(st, up) !== c.me)].filter(x => pilotsOn(st, c.me).length < pilotLimit(st, c.me) || (REG.abil[card(st, x).id] || {}).pilotAnyway);
  const x = pick(st, c, 'You may attach a friendly Pilot unit or upgrade to Corvus', cands, { may: true, hint: 'ally' }); if (x === null) return;
  attach(st, x, c.me, c.p, { moved: true });
  if (CARDS[card(st, x).id].t === 'leader') card(st, x).dep = 0;
} };
A.JTL_039 = {
  played: (st, c) => {
    const cands = mine(st, c).filter(u => u !== c.me && wdOf(st, u).length);
    const u = pick(st, c, 'You may use a When Defeated ability of another friendly unit', cands, { may: true, hint: 'ally' }); if (u === null) return;
    const fns = wdOf(st, u);
    const i = fns.length === 1 ? 0 : Number(choose(st, c.p, `Which When Defeated ability of ${nameOf(st, u)}?`, fns.map((f, k) => [String(k), `Ability ${k + 1}`])).slice(1));
    useWhenDefeated(st, u, fns[i], c.p, lkiOf(st, u));
  },
  defeated: (st, c) => tieFighters(st, c.p, 2),
};
A.JTL_040 = { defeated: (st, c) => { const t = pick(st, c, 'You may defeat a space unit that costs 3 or less', all(st).filter(u => space(st, u) && costOfCard(st, u) <= 3), { may: true, hint: 'foe' }); if (t !== null) defeat(st, t); } };
const annihilate = (st, c) => {
  const t = pick(st, c, 'You may defeat an enemy unit (and discard every card with its name from its controller\'s hand and deck)', foes(st, c), { may: true, hint: 'foe' }); if (t === null) return;
  const name = nameOf(st, t), q = ctrlOf(st, t);
  if (!defeat(st, t)) return;
  peek(st, c.p, P(st, q).hand.slice()); say(st, `${seatName(st, c.p)} looks at ${seatName(st, q)}'s hand`);
  for (const u of P(st, q).hand.filter(x => nameOf(st, x) === name)) discardFromHand(st, q, u);
  const inDeck = P(st, q).deck.filter(x => nameOf(st, x) === name);
  for (const u of inDeck) moveTo(st, u, 'disc');
  say(st, `${inDeck.length} card${inDeck.length === 1 ? '' : 's'} named ${name} discarded from ${seatName(st, q)}'s deck`);
  shuffleDeck(st, q);
};
A.JTL_041 = { played: annihilate, defeated: annihilate };
E('JTL_042', (st, c) => { const t = pick(st, c, 'Give a unit +1/+0 for this phase for each damage on it', all(st), { hint: 'ally' }); if (t !== null) stFx(st, t, card(st, t).d, 0); });
E('JTL_043', (st, c) => { const t = pick(st, c, 'Take control of a non-leader unit, then defeat it', all(st).filter(x => nonLeader(st, x)), { hint: 'foe' }); if (t === null) return; takeControl(st, t, c.p); defeat(st, t); });
A.JTL_044 = { played: (st, c) => { const t = pick(st, c, 'You may give a Shield token to a damaged Vehicle unit', all(st).filter(u => isVehicle(st, u) && isDamaged(st, u)), { may: true, hint: 'ally' }); if (t !== null) giveShield(st, t); } };
A.JTL_045 = { pilot: { stat: onHost({ kw: { restore: 1 } }) } };
A.JTL_046 = { pilot: { grant: { attack: (st, c) => { giveExp(st, c.me); damage(st, c.me, 1); } } } };
A.JTL_047 = {
  played: (st, c) => { const v = choose(st, c.p, 'Admiral Yularen: each friendly Vehicle unit gains', [['grit', 'Grit'], ['restore', 'Restore 1'], ['sentinel', 'Sentinel'], ['shielded', 'Shielded']]).slice(1); card(st, c.me).yk = v; say(st, `Each friendly Vehicle unit gains ${v === 'restore' ? 'Restore 1' : v[0].toUpperCase() + v.slice(1)}`); },
  stat: (st, s, u) => (card(st, s).yk && ctrlOf(st, u) === ctrlOf(st, s) && isVehicle(st, u) ? { kw: { [card(st, s).yk]: card(st, s).yk === 'restore' ? 1 : true } } : null),
};
A.JTL_048 = { pilot: { grant: { attack: (st, c) => { const q = defender(st, c); const [d] = discardTop(st, q, 1); if (d === undefined) return; say(st, `${nameOf(st, d)} is discarded from ${seatName(st, q)}'s deck`); if (costOfCard(st, d) <= 3) draw(st, c.p, 1); } } } };
A.JTL_049 = {
  wouldDefeat: (st, c) => {
    const hs = mine(st, c).filter(h => h !== c.me && vehicleNoPilot(st, h));
    if (!hs.length || !yn(st, c.p, 'L3-37: attach her as a Pilot upgrade to a friendly Vehicle instead of being defeated?')) return false;
    const h = pick(st, c, 'Attach L3-37 to', hs, { hint: 'ally' });
    attach(st, c.me, h, c.p, { moved: true });
    return true;
  },
  pilot: {},
};
A.JTL_050 = {
  action: [{ label: 'Attach Phantom II as an upgrade to The Ghost', cost: { res: 1 }, can: (st, c) => isUnit(st, c.me) && all(st).some(u => nameOf(st, u) === 'The Ghost'), run: (st, c) => { const g = pick(st, c, 'Attach Phantom II to', all(st).filter(u => nameOf(st, u) === 'The Ghost'), { hint: 'ally' }); if (g !== null && isUnit(st, c.me)) attach(st, c.me, g, c.p, { moved: true }); } }],
  pilot: { stat: onHost({ p: 3, h: 3, kw: { grit: true } }) },
};
A.JTL_051 = { played: (st, c) => { if (yn(st, c.p, 'Red Squadron X-Wing: deal 2 damage to it to draw a card?') && damage(st, c.me, 2)) draw(st, c.p, 1); } };
A.JTL_052 = { stat: (st, s, u) => (u === s ? { p: -card(st, s).d } : null) };
A.JTL_053 = { stat: (st, s, u) => {
  if (u === s) return isUpgraded(st, s) ? { kw: { sentinel: true } } : null;
  return ctrlOf(st, u) === ctrlOf(st, s) && hasTrait(st, u, 'Spectre') ? { kw: { ...kwOf(st, s) } } : null;
} };
A.JTL_054 = { stat: (st, s, u) => { const a = atkNow(st); return a && a.u === u && (a.t === s || a.t2 === s) ? { p: -1 } : null; } };
E('JTL_055', (st, c) => {
  const t = pick(st, c, 'Defeat an enemy space unit with 3 or less remaining HP', foes(st, c).filter(u => space(st, u) && remaining(st, u) <= 3), { hint: 'foe' }); if (t === null) return;
  if (!defeat(st, t) || opps(st, c).every(q => spaceOf(st, q).length)) return;   // "an opponent controls no space units"
  const x = pick(st, c, 'You may give an Experience token to a unit', all(st), { may: true, hint: 'ally' }); if (x !== null) giveExp(st, x);
});
A.JTL_056 = { attack: (st, c) => pickAndMove(st, c.p, 'You may take control of a non-Pilot upgrade on a unit and attach it to a different eligible unit', all(st).flatMap(x => upgradesOn(st, x)).filter(it => it.k !== 'up' || !hasTrait(st, it.up, 'Pilot')), all(st), { may: true }) };
A.JTL_057 = { pilot: { played: (st, c) => { const t = pick(st, c, 'You may heal 2 damage from a unit', all(st).filter(x => isDamaged(st, x)), { may: true, hint: 'heal' }); if (t !== null) heal(st, t, 2); } } };
A.JTL_058 = { pilot: { stat: onHost({ kw: { sentinel: true } }) } };
A.JTL_059 = { cantAttack: (st, s, u) => u === s };
A.JTL_060 = { defeated: (st, c) => { const t = pick(st, c, 'You may give a unit -1/-1 for this phase', all(st), { may: true, hint: 'foe' }); if (t !== null) stFx(st, t, -1, -1); } };
A.JTL_062 = { when: [{ ev: 'unitHealed', if: (st, c) => c.ev.u === c.me, run: (st, c) => { const t = pick(st, c, 'Silver Angel: you may deal 1 damage to a space unit', all(st).filter(x => space(st, x)), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 1); } }] };
A.JTL_063 = { defeated: (st, c) => { if (yn(st, c.p, 'Landing Shuttle: draw a card?')) draw(st, c.p, 1); } };
A.JTL_066 = { pilot: { grant: { attack: (st, c) => healUpTo(st, c.p, 2) } } };
A.JTL_067 = { played: (st, c) => giveShield(st, c.me, 2) };
A.JTL_070 = {
  played: (st, c) => giveExp(st, c.me, 3),
  completes: (st, c) => pickAndMove(st, c.p, 'You may attach an upgrade on U-Wing Lander to another friendly Vehicle unit', upgradesOn(st, c.me), mine(st, c).filter(u => u !== c.me && isVehicle(st, u)), { may: true }),
};
A.JTL_071 = { defeated: (st, c) => {
  const t = pickUnitOrBase(st, c.p, 'You may heal up to 3 damage from a unit or base', all(st).filter(x => isDamaged(st, x)), { may: true, hint: 'heal' }); if (t === null) return;
  const have = typeof t === 'string' ? card(st, P(st, Number(t.slice(1))).base).d : card(st, t).d;
  const k = num(st, c.p, 'Heal how much?', 0, Math.min(3, have));
  if (typeof t === 'string') healBase(st, Number(t.slice(1)), k); else heal(st, t, k);
} };
A.JTL_072 = { played: (st, c) => { for (const u of pickMany(st, c.p, 'Give a Shield token to a Fringe unit', all(st).filter(u => hasTrait(st, u, 'Fringe')), 2, { hint: 'ally' })) giveShield(st, u); } };
A.JTL_073 = { grant: { defeated: (st, c) => { const t = pick(st, c, 'You may exhaust a unit', all(st), { may: true, hint: 'foe' }); if (t !== null) exhaust(st, t); } } };
E('JTL_074', (st, c) => { const b = pickUnitOrBase(st, c.p, 'Choose a base: the next damage to it this phase is prevented', [], { hint: 'heal' }); if (b === null) return; addFx(st, { k: 'baseShield', p: Number(b.slice(1)), until: 'phase' }); say(st, `The next damage to ${seatName(st, Number(b.slice(1)))}'s base this phase will be prevented`); });
A.JTL_075 = A.SOR_074;   // Repair: a reprint
E('JTL_076', (st, c) => { const [x] = xWings(st, c.p, 1); const t = pick(st, c, 'You may give a Shield token to another unit', all(st).filter(u => u !== x), { may: true, hint: 'ally' }); if (t !== null) giveShield(st, t); });
E('JTL_077', st => { for (const u of all(st)) { kwFx(st, u, { sentinel: true }); addFx(st, { k: 'noKw', u, name: 'saboteur', until: 'phase' }); } say(st, 'Each unit gains Sentinel and loses Saboteur for this phase'); });
E('JTL_078', (st, c) => { const t = pick(st, c, 'Defeat a non-leader Vehicle unit', all(st).filter(u => nonLeader(st, u) && isVehicle(st, u)), { hint: 'foe' }); if (t !== null) defeat(st, t); });
E('JTL_079', (st, c) => { const t = pick(st, c, 'Give a unit -5/-5 for this phase', all(st), { hint: 'foe' }); if (t !== null) stFx(st, t, -5, -5); });
E('JTL_080', st => defeatAll(st, all(st).filter(u => !isUpgraded(st, u))));

// ---------------------------------------------------------------------------------------------
// Command
// ---------------------------------------------------------------------------------------------
A.JTL_081 = { stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).some(x => isToken(st, x)) ? { kw: { raid: 1 } } : null) };
A.JTL_082 = { played: (st, c) => tieFighters(st, c.p, 1) };
A.JTL_083 = {
  played: (st, c) => {
    const hs = all(st).filter(h => (hasTrait(st, h, 'Fighter') || hasTrait(st, h, 'Transport')) && pilotsOn(st, h).length === 0);
    if (!isUnit(st, c.me) || !hs.length || !canPay(st, c.p, 3) || !yn(st, c.p, 'Pantoran Starship Thief: pay 3 to attach it to a Fighter or Transport without a Pilot and take control of that unit?')) return;
    pay(st, c.p, 3);
    const h = pick(st, c, 'Attach Pantoran Starship Thief to', hs, { hint: 'foe' }); if (h === null) return;
    attach(st, c.me, h, c.p, { moved: true });
    takeControl(st, h, ownerOf(st, c.me));
  },
  pilot: { onDetach: (st, c) => { const h = c.ev.host; if (isUnit(st, h) && ctrlOf(st, h) !== ownerOf(st, h)) takeControl(st, h, ownerOf(st, h)); } },
};
A.JTL_084 = { pilot: { played: (st, c) => tieFighters(st, c.p, 1) } };
A.JTL_085 = { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && space(st, u) ? { p: 1, h: 1 } : null) };
A.JTL_086 = { pilot: { played: (st, c) => { const t = pick(st, c, 'You may give an Experience token to another unit', all(st).filter(u => u !== c.ev.host), { may: true, hint: 'ally' }); if (t !== null) giveExp(st, t); } } };
const ambushTie = (st, c) => tieFighters(st, c.p, 1);
A.JTL_087 = { played: ambushTie, defeated: ambushTie };
const phasma = (st, c) => { const t = pick(st, c, 'You may give another First Order unit +2/+2 for this phase', all(st).filter(u => u !== c.me && hasTrait(st, u, 'First Order')), { may: true, hint: 'ally' }); if (t !== null) stFx(st, t, 2, 2); };
A.JTL_088 = { played: phasma, attack: phasma };
const invisibleHand = (st, c) => {
  if (!yn(st, c.p, 'The Invisible Hand: search the top 8 cards of your deck for a Droid unit?')) return;
  const [d] = searchTop(st, c.p, 8, u => data(st, u).t === 'unit' && hasTrait(st, u, 'Droid'), 1);
  if (d !== undefined && costOfCard(st, d) <= 2 && canPlay(st, c.p, d, { free: true }) && yn(st, c.p, `Play ${nameOf(st, d)} for free?`)) playCard(st, c.p, d, { free: true });
};
A.JTL_089 = { played: invisibleHand, completes: invisibleHand };
const executor = (st, c) => tieFighters(st, c.p, 3);
A.JTL_090 = { played: executor, attack: executor, defeated: executor };
E('JTL_091', (st, c) => {
  const f = pick(st, c, 'Defeat a friendly unit', mine(st, c), { hint: 'sac' }); if (f !== null) defeat(st, f);
  const t = pick(st, c, 'You may give 2 Experience tokens to a unit', all(st), { may: true, hint: 'ally' }); if (t !== null) giveExp(st, t, 2);
});
E('JTL_092', (st, c) => { for (const t of tieFighters(st, c.p, 8, { ready: true })) addFx(st, { k: 'noBaseAtk', u: t, until: 'phase' }); say(st, 'They can\'t attack bases for this phase'); });
A.JTL_093 = {
  stat: (st, s, u) => (u === s ? { p: pilotCount(st, ctrlOf(st, s), s) } : null),
  pilot: { stat: onHost((st, s) => ({ p: pilotCount(st, ctrlOf(st, s), s) })) },
};
A.JTL_094 = { pilot: { wouldDefeat: (st, c) => { if (!yn(st, c.p, 'Luke Skywalker: move him to the ground arena as a unit (exhausted) instead of being defeated?')) return false; pilotToArena(st, c.me, 'ground'); return true; } } };
A.JTL_096 = { played: (st, c) => {
  if (!isUnit(st, c.me) || !canPay(st, c.p, 2) || !yn(st, c.p, 'Blue Leader: pay 2 to move it to the ground arena and give it 2 Experience tokens?')) return;
  pay(st, c.p, 2); moveArena(st, c.me, 'ground'); giveExp(st, c.me, 2);
} };
A.JTL_097 = { played: (st, c) => mayAttack(st, c, 'Attack with a Pilot unit or a unit with a Pilot on it (+1/+0, Restore 1)', { filter: u => hasTrait(st, u, 'Pilot') || pilotsOn(st, u).length > 0, p: 1, kw: { restore: 1 } }) };
const snap = (st, c) => { addFx(st, { k: 'cost', p: c.p, n: -1, req: { trait: 'Resistance' }, once: 1, until: 'phase' }); say(st, 'The next Resistance card played this phase costs 1 less'); };
A.JTL_098 = { played: snap, attack: snap, pilot: { played: (st, c) => searchTop(st, c.p, 5, u => hasTrait(st, u, 'Resistance'), 1) } };
A.JTL_099 = { played: (st, c) => xWings(st, c.p, 1) };
A.JTL_100 = {
  played: (st, c) => {
    xWings(st, c.p, 1);
    if (!isUnit(st, c.me)) return;
    const hs = mine(st, c).filter(h => h !== c.me && vehicleNoPilot(st, h));
    const h = pick(st, c, 'You may attach Poe Dameron as an upgrade to a friendly Vehicle without a Pilot', hs, { may: true, hint: 'ally' });
    if (h !== null) attach(st, c.me, h, c.p, { moved: true });
  },
  pilot: {},
};
A.JTL_101 = {
  costSelf: (st, u, p) => -pilotCount(st, p),
  when: [{ ev: 'attached', if: (st, c) => c.ev.host === c.me && c.ev.pilot, run: (st, c) => xWings(st, c.p, 1) }],
};
A.JTL_102 = { played: (st, c) => { const n = spaceOf(st, c.p).length; const t = pick(st, c, `You may deal ${n} damage to a unit`, all(st), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, n); } };
A.JTL_103 = { immune: true, pilot: { immune: true } };
A.JTL_104 = {
  stat: (st, s, u) => {
    if (u !== s) return null;
    const p = ctrlOf(st, s);
    const res = units(st, p).some(x => x !== s && hasTrait(st, x, 'Resistance')) || upsOf(st, p).some(x => hasTrait(st, x, 'Resistance')) || leadersHome(st, p).some(l => hasTrait(st, l, 'Resistance'));
    return res ? { kw: { sentinel: true } } : null;
  },
  defeated: (st, c) => { const n = c.ev.lki ? c.ev.lki.p : 0; const t = pick(st, c, `Deal ${n} damage to an enemy unit`, foes(st, c), { hint: 'foe' }); if (t !== null) damage(st, t, n); },
};
A.JTL_105 = { halfCosts: true };
E('JTL_106', (st, c) => { const n = new Set(mine(st, c).map(x => nameOf(st, x))).size; for (const u of mine(st, c)) stFx(st, u, n, n); });
A.JTL_107 = { stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).some(x => isVehicle(st, x)) ? { kw: { sentinel: true } } : null) };
A.JTL_108 = { pilot: {} };
A.JTL_109 = { pilot: { stat: onHost({ kw: { sentinel: true } }, (st, s) => units(st, ctrlOf(st, s)).some(x => ground(st, x)) && units(st, ctrlOf(st, s)).some(x => space(st, x))) } };
A.JTL_111 = { when: [{ ev: 'drew', if: (st, c) => c.ev.p !== c.p && G(st).phase === 'action', may: 'give an Experience token to a unit', run: (st, c) => { const t = pick(st, c, 'Give an Experience token to a unit', all(st), { hint: 'ally' }); if (t !== null) giveExp(st, t); } }] };
A.JTL_113 = A.SOR_113;   // Homestead Militia: a reprint
A.JTL_115 = { stat: (st, s, u) => { if (u !== s) return null; const n = spaceOf(st, ctrlOf(st, s)).filter(x => x !== s).length; return { p: n, h: n }; } };
A.JTL_116 = { played: (st, c) => indirectTo(st, c, mine(st, c).filter(x => isVehicle(st, x)).length) };
const draven = (st, c) => xWings(st, c.p, 1);
A.JTL_117 = { played: draven, attack: draven };
A.JTL_119 = { played: (st, c) => { const top = topCards(st, c.p, 1)[0]; if (top === undefined || !yn(st, c.p, 'Resupply Carrier: put the top card of your deck into play as a resource?')) return; addResource(st, c.p, top); say(st, `${seatName(st, c.p)} puts the top card of their deck into play as a resource`); } };
A.JTL_120 = { grant: { combat: (st, c) => { if (c.ev.tUnit && c.ev.toUnit && isUnit(st, c.ev.t)) defeat(st, c.ev.t); } } };
E('JTL_121', (st, c) => {
  const t = pick(st, c, 'Play a Vehicle unit from your discard pile (paying its cost)', P(st, c.p).disc.filter(u => data(st, u).t === 'unit' && hasTrait(st, u, 'Vehicle') && canPlay(st, c.p, u)), { hint: 'best' }); if (t === null) return;
  playCard(st, c.p, t); if (isUnit(st, t)) damage(st, t, 1);
});
E('JTL_122', (st, c) => { const ch = pickMany(st, c.p, 'Exhaust a friendly space unit (an X-Wing token for each)', spaceOf(st, c.p).filter(u => !card(st, u).x), 2, { hint: 'ally' }); for (const u of ch) exhaust(st, u); if (ch.length) xWings(st, c.p, ch.length); });
E('JTL_123', (st, c) => { attackWith(st, c.p, { any: true, noBase: true, prompt: 'Attack with a unit, even if exhausted (not a base)' }); });
E('JTL_124', (st, c) => { if (attackWith(st, c.p, { filter: x => space(st, x), prompt: 'Attack with a space unit' })) attackWith(st, c.p, { filter: x => ground(st, x), p: 2, prompt: 'Attack with a ground unit (+2/+0)' }); });
E('JTL_125', (st, c) => {
  const fewer = opps(st, c).filter(q => spaceOf(st, c.p).length > spaceOf(st, q).length); if (!fewer.length) return;
  const q = pickOpp(st, c, 'Air Superiority: which opponent (you control more space units than they do)?', { hint: 'foe', filter: x => fewer.includes(x) });
  const t = pick(st, c, 'Deal 4 damage to a ground unit that opponent controls', units(st, q).filter(x => ground(st, x)), { hint: 'foe' }); if (t !== null) damage(st, t, 4); });
E('JTL_126', (st, c) => {
  const ups = all(st).flatMap(u => card(st, u).ups).filter(up => hasTrait(st, up, 'Pilot') && ['unit', 'leader'].includes(CARDS[card(st, up).id].t));
  const up = pick(st, c, 'Detach a Pilot upgrade: it moves to the ground arena as a unit, exhausted', ups, { hint: 'foe' });
  if (up !== null) pilotToArena(st, up, 'ground');
  draw(st, c.p, 1);
});
E('JTL_127', (st, c) => {
  const f = pick(st, c, 'Defeat a friendly space unit', spaceOf(st, c.p), { hint: 'sac' }); if (f === null) return;
  const pw = power(st, f); defeat(st, f);
  const e = pick(st, c, `Deal ${pw} damage to an enemy space unit`, opps(st, c).flatMap(x => spaceOf(st, x)), { hint: 'foe' }); if (e === null) return;
  const q = ctrlOf(st, e), before = power(st, e);
  damage(st, e, pw);
  indirect(st, c.p, q, isUnit(st, e) ? power(st, e) : before);
});
A.JTL_128 = A.SOR_125;   // Prepare for Takeoff: a reprint
E('JTL_129', (st, c) => {
  const t = pick(st, c, 'Choose a unit: each friendly Vehicle unit in its arena deals damage equal to its power to it', all(st), { hint: 'foe' }); if (t === null) return;
  const hits = mine(st, c).filter(u => isVehicle(st, u) && arenaOf(st, u) === arenaOf(st, t)).map(u => [u, power(st, u)]);
  for (const [u, n] of hits) damage(st, t, n, { defer: true, src: u });
  sweep(st);
});
E('JTL_130', (st, c) => { const n = Math.floor(resources(st, pickOpp(st, c, 'Timely Reinforcements: choose an opponent (an X-Wing for every 2 resources they control)')) / 2); for (const x of xWings(st, c.p, n)) kwFx(st, x, { sentinel: true }); if (n) say(st, 'They gain Sentinel for this phase'); });
E('JTL_131', (st, c) => {
  if (!spaceOf(st, c.p).length) return;
  const a = choose(st, c.p, 'Turbolaser Salvo: choose an arena', [['ground', 'Ground'], ['space', 'Space']]).slice(1);
  const f = pick(st, c, `A friendly space unit deals damage equal to its power to each enemy unit in the ${a} arena`, spaceOf(st, c.p), { hint: 'ally' }); if (f === null) return;
  const n = power(st, f);
  for (const u of foes(st, c).filter(x => arenaOf(st, x) === a)) damage(st, u, n, { defer: true, src: f });
  sweep(st);
});

// ---------------------------------------------------------------------------------------------
// Aggression
// ---------------------------------------------------------------------------------------------
const fos = (st, c) => indirectTo(st, c, 1);
A.JTL_132 = { attack: fos, defeated: fos };
A.JTL_133 = {
  when: [{ ev: 'indirectToUnit', if: (st, c) => isUnit(st, c.ev.u) && upgradesOn(st, c.ev.u).some(it => it.k !== 'up' || !isUnique(st, it.up)), may: 'defeat a non-unique upgrade on the unit dealt indirect damage', run: (st, c) => {
    const items = upgradesOn(st, c.ev.u).filter(it => it.k !== 'up' || !isUnique(st, it.up));
    const v = ask1(st, c.p, `Defeat a non-unique upgrade on ${nameOf(st, c.ev.u)}`, items.map((it, i) => ({ v: `d${i}`, u: c.ev.u, label: it.label })), { hint: 'foe' });
    if (v !== null) defeatUpgrade(st, items[Number(v.slice(1))]);
  } }],
  attack: (st, c) => { if (hasInitiative(st, c.p)) indirectTo(st, c, 2); },
};
A.JTL_134 = {
  stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && hasTrait(st, u, 'First Order') ? { kw: { raid: 1 } } : null),
  action: [{ label: 'If you played a First Order card this phase, draw a card', cost: { exh: 1 }, run: (st, c) => { if (foPlayed(st, c)) draw(st, c.p, 1); } }],
};
A.JTL_135 = { played: (st, c) => { if (mostFoeSpace(st, c.p) > spaceOf(st, c.p).length) ready(st, c.me); } };
const vonregBusy = new Set();
A.JTL_137 = { stat: (st, s, u) => {
  if (u !== s || vonregBusy.has(s)) return null;
  vonregBusy.add(s); let pw; try { pw = power(st, s); } finally { vonregBusy.delete(s); }
  const kw = {}; if (pw >= 4) kw.overwhelm = true; if (pw >= 6) kw.raid = 1;
  return { kw };
} };
A.JTL_138 = { costSelf: (st, u, p) => (ph(st).indirect && ph(st).indirect[p] > 0 ? -1 : 0) };
A.JTL_139 = { pilot: { grant: { attack: (st, c) => indirectTo(st, c, hasTrait(st, c.me, 'Underworld') ? 3 : 2) } } };
A.JTL_140 = { played: (st, c) => { for (const u of pickMany(st, c.p, 'Deal 1 damage to a unit', all(st), 3, { hint: 'foe' })) damage(st, u, 1, { defer: true }); sweep(st); } };
const ig88 = (st, p) => opponents(st, p).some(q => units(st, q).some(x => isDamaged(st, x)));
A.JTL_141 = { stat: (st, s, u) => (u === s && ig88(st, ctrlOf(st, s)) ? { p: 3 } : null), pilot: { stat: onHost({ p: 3 }, (st, s) => ig88(st, ctrlOf(st, s))) } };
A.JTL_142 = { pilot: { grant: { attack: (st, c) => {
  const t = pick(st, c, 'You may deal 1 damage to a unit', all(st), { may: true, hint: 'foe' }); if (t === null) return;
  if (!damage(st, t, 1) || isUnit(st, t)) return;
  const x = pickUnitOrBase(st, c.p, 'You may deal 1 damage to a unit or base', all(st), { may: true, hint: 'foe' }); if (x !== null) hitAny(st, x, 1, c.p);
} } } };
A.JTL_143 = { assignIndirect: true, played: (st, c) => { for (const q of opps(st, c)) indirect(st, c.p, q, 4); } };
E('JTL_144', (st, c) => { const t = pick(st, c, 'Deal damage equal to 1 less than its remaining HP to a non-leader unit', all(st).filter(x => nonLeader(st, x)), { hint: 'foe' }); if (t !== null) damage(st, t, remaining(st, t) - 1); });
A.JTL_145 = { pilot: { played: (st, c) => {
  if (!canPay(st, c.p, 2) || !all(st).some(u => hasTrait(st, u, 'Resistance')) || !yn(st, c.p, 'BB-8: pay 2 to ready a Resistance unit?')) return;
  pay(st, c.p, 2);
  const t = pick(st, c, 'Ready a Resistance unit', all(st).filter(u => hasTrait(st, u, 'Resistance')), { hint: 'ally' }); if (t !== null) ready(st, t);
} } };
A.JTL_146 = { action: [{ label: 'Attack with a Fighter unit (+2/+0)', cost: { exh: 1 }, run: (st, c) => attackWith(st, c.p, { filter: u => hasTrait(st, u, 'Fighter'), p: 2, prompt: 'Attack with a Fighter unit (+2/+0)' }) }] };
A.JTL_147 = {
  stat: (st, s, u) => (u === s && isUpgraded(st, s) ? { p: 1 } : null),
  attack: (st, c) => { if (!controlsAny(st, c.p, 'Poe Dameron')) return; const t = pick(st, c, 'You may deal 1 damage to a unit', all(st), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 1); },
};
A.JTL_148 = { pilot: { played: (st, c) => {
  const items = all(st).flatMap(x => upgradesOn(st, x)).filter(it => it.k === 'up' && costOfCard(st, it.up) <= 2);
  const v = ask1(st, c.p, 'You may defeat an upgrade that costs 2 or less', items.map((it, i) => ({ v: `d${i}`, u: it.u, label: `${nameOf(st, it.u)}: ${it.label}` })), { may: true, hint: 'foe' });
  if (v !== null) defeatUpgrade(st, items[Number(v.slice(1))]);
} } };
A.JTL_149 = { attack: (st, c) => indirect(st, c.p, defender(st, c), 3) };
A.JTL_150 = { pilot: { stat: onHost((st, s, u) => ({ h: hasTrait(st, u, 'Transport') ? 1 : 0, kw: { ...(hasTrait(st, u, 'Fighter') ? { overwhelm: true } : {}), ...(hasTrait(st, u, 'Speeder') ? { grit: true } : {}) } })) } };
A.JTL_151 = { attack: (st, c) => { const t = pick(st, c, 'You may deal 2 damage to a damaged unit', all(st).filter(x => isDamaged(st, x)), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 2); } };
A.JTL_152 = { attack: (st, c) => { const r = indirect(st, c.p, defender(st, c), power(st, c.me)); if (r.base > 0) draw(st, c.p, 1); } };
A.JTL_153 = { played: (st, c) => { const n = P(st, c.p).hand.length; const t = pick(st, c, `You may deal ${n} damage to a unit`, all(st), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, n); } };
const profundity = (st, c) => {
  const q = pickPlayer(st, c.p, 'Choose a player: they discard a card from their hand', { hint: 'opp' }); if (q === null) return;
  const d1 = pickUnit(st, q, 'Discard a card from your hand', P(st, q).hand, { hint: 'worst' }); if (d1 !== null) discardFromHand(st, q, d1);
  if (P(st, q).hand.length > P(st, c.p).hand.length) { const d2 = pickUnit(st, q, 'Discard another card from your hand', P(st, q).hand, { hint: 'worst' }); if (d2 !== null) discardFromHand(st, q, d2); }
};
A.JTL_154 = { played: profundity, defeated: profundity };
E('JTL_155', (st, c) => { tieFighters(st, pickOpp(st, c, 'They Hate That Ship: which opponent creates 2 TIE Fighter tokens?'), 2, { ready: true }); playFromHand(st, c.p, { filter: u => data(st, u).t === 'unit' && hasTrait(st, u, 'Vehicle'), reduce: 3, prompt: 'Play a Vehicle unit (it costs 3 less)' }); });
GRANTS.jtlTrenchRun = (st, c) => {
  const q = defender(st, c), d = discardTop(st, q, 2);
  say(st, `Trench Run discards ${d.map(x => nameOf(st, x)).join(', ') || 'nothing'} from ${seatName(st, q)}'s deck`);
  if (d.length === 2) damage(st, c.me, Math.abs(costOfCard(st, d[0]) - costOfCard(st, d[1])), { unprev: true });
};
E('JTL_156', (st, c) => { attackWith(st, c.p, { filter: u => hasTrait(st, u, 'Fighter'), p: 4, grant: { attack: 'jtlTrenchRun' }, prompt: 'Attack with a Fighter unit (+4/+0)' }); });
A.JTL_157 = { attack: (st, c) => { if (card(st, c.me).rf === G(st).round) return; card(st, c.me).rf = G(st).round; ready(st, c.me); say(st, 'Relentless Firespray readies'); } };
A.JTL_158 = { played: (st, c) => { if (!mine(st, c).some(u => u !== c.me && hasTrait(st, u, 'Fighter'))) damage(st, c.me, 1); } };
A.JTL_159 = { pilot: {} };
A.JTL_160 = { attack: (st, c) => { const t = pick(st, c, 'You may give a ground unit +2/+0 for this phase', all(st).filter(x => ground(st, x)), { may: true, hint: 'ally' }); if (t !== null) stFx(st, t, 2, 0); } };
A.JTL_161 = { stat: (st, s, u) => (ctrlOf(st, u) === ctrlOf(st, s) && isVehicle(st, u) ? { p: 1, kw: { overwhelm: true } } : null) };
A.JTL_162 = { defeated: (st, c) => indirectTo(st, c, 3) };
A.JTL_163 = { costSelf: st => -all(st).filter(u => ground(st, u) && isDamaged(st, u)).length };
A.JTL_164 = { played: (st, c) => { const top = topCards(st, c.p, 1)[0]; if (top === undefined || !opps(st, c).some(q => resources(st, q) > resources(st, c.p)) || !yn(st, c.p, 'Cham Syndulla: put the top card of your deck into play as a resource?')) return; addResource(st, c.p, top); say(st, `${seatName(st, c.p)} puts the top card of their deck into play as a resource`); } };
A.JTL_165 = { indirectPlus: 1 };
A.JTL_168 = { attack: (st, c) => { const it = pickUpgrade(st, c.p, 'You may defeat an upgrade', all(st), { may: true, hint: 'foe' }); if (it) defeatUpgrade(st, it); } };
A.JTL_169 = { when: [{ ev: 'unitDefeated', if: (st, c) => c.ev.ctrl === c.p && c.ev.wd && c.ev.wd.length > 0, run: (st, c) => { for (const w of c.ev.wd) if (yn(st, c.p, `Shadow Caster: use ${CARDS[c.ev.id] ? CARDS[c.ev.id].n : 'its'}'s When Defeated ability again?`, { src: c.me })) useWhenDefeated(st, c.ev.u, w.fn, c.p, c.ev); } }] };   // each When Defeated is its own optional use (Forceteki ShadowCaster)
A.JTL_170 = {
  stat: (st, s, u) => (u === s ? { p: all(st).filter(x => isDamaged(st, x)).length } : null),
  played: (st, c) => { for (const u of pickMany(st, c.p, 'Deal 1 damage to a unit', all(st), 99, { hint: 'foe' })) damage(st, u, 1, { defer: true }); sweep(st); },
};
A.JTL_171 = { assignIndirectBy: true };
A.JTL_172 = { grant: { attack: (st, c) => { for (const u of pickMany(st, c.p, 'Deal 1 damage to a unit in this arena', all(st).filter(x => arenaOf(st, x) === arenaOf(st, c.me)), 2, { hint: 'foe' })) damage(st, u, 1, { defer: true }); sweep(st); } } };
E('JTL_173', (st, c) => {
  const f = pick(st, c, 'Choose a friendly unit', mine(st, c).filter(u => foes(st, c).some(e => arenaOf(st, e) === arenaOf(st, u))), { hint: 'sac' }); if (f === null) return;
  const e = pick(st, c, 'Choose an enemy unit in the same arena', foes(st, c).filter(x => arenaOf(st, x) === arenaOf(st, f)), { hint: 'foe' }); if (e === null) return;
  damage(st, f, 3, { defer: true }); damage(st, e, 3, { defer: true }); sweep(st);
});
E('JTL_174', (st, c) => {
  const f = pick(st, c, 'Choose a friendly unit', mine(st, c), { hint: 'ally' }); if (f === null) return;
  const n = Math.min(selfItems(st, f, 'attack', {}).length, foes(st, c).length);
  if (n) for (const u of pickMany(st, c.p, 'Deal 2 damage to a different enemy unit', foes(st, c), n, { min: n, hint: 'foe' })) damage(st, u, 2, { defer: true });
  sweep(st);
  if (isUnit(st, f) && canAttack(st, f)) attackWith(st, c.p, { filter: u => u === f, prompt: `Attack with ${nameOf(st, f)}` });
});
E('JTL_175', (st, c) => {
  const items = all(st).flatMap(x => upgradesOn(st, x)).filter(it => it.k !== 'up' || CARDS[card(st, it.up).id].t !== 'leader');
  const v = ask1(st, c.p, 'Defeat a non-leader upgrade', items.map((it, i) => ({ v: `d${i}`, u: it.u, label: `${nameOf(st, it.u)}: ${it.label}` })), { hint: 'foe' });
  if (v === null) return;
  const it = items[Number(v.slice(1))];
  const before = upgradesOn(st, it.u).length;
  defeatUpgrade(st, it);
  if (isUnit(st, it.u) && upgradesOn(st, it.u).length < before) damage(st, it.u, 1);
});
E('JTL_176', (st, c) => {
  const t = pick(st, c, 'Deal 3 damage to a space unit', all(st).filter(x => space(st, x)), { hint: 'foe' }); if (t === null) return;
  damage(st, t, 3);
  if (isUnit(st, t)) return;
  const b = pickUnitOrBase(st, c.p, 'You may deal 2 damage to a base', [], { may: true, hint: 'foe' }); if (b !== null) hitAny(st, b, 2, c.p);
});
GRANTS.jtlStayOnTarget = (st, c) => { if (c.ev.toBase) draw(st, c.p, 1); };
E('JTL_177', (st, c) => { attackWith(st, c.p, { filter: x => isVehicle(st, x), p: 2, grant: { combat: 'jtlStayOnTarget' }, prompt: 'Attack with a Vehicle unit (+2/+0; draw a card when it damages a base)' }); });
E('JTL_178', (st, c) => {
  if (G(st).claimed) { say(st, 'The initiative has been taken this phase'); return; }
  const e = pick(st, c, 'You may ready an enemy unit (then ready a friendly unit in its arena)', foes(st, c).filter(u => card(st, u).x), { may: true, hint: 'foe' }); if (e === null) return;
  ready(st, e);
  const f = pick(st, c, 'Ready a friendly unit in the same arena', mine(st, c).filter(u => arenaOf(st, u) === arenaOf(st, e)), { hint: 'ally' }); if (f !== null) ready(st, f);
});
E('JTL_179', (st, c) => { const t = pick(st, c, 'Ready a Fighter or Transport unit with 6 or less power', all(st).filter(u => (hasTrait(st, u, 'Fighter') || hasTrait(st, u, 'Transport')) && power(st, u) <= 6), { hint: 'ally' }); if (t !== null) ready(st, t); });
E('JTL_180', (st, c) => { const t = pick(st, c, 'Defeat all Shield tokens on a unit and deal 3 damage to it', all(st), { hint: 'foe' }); if (t === null) return; if (card(st, t).sh) { card(st, t).sh = 0; card(st, t).jsh = 0; say(st, `${nameOf(st, t)}'s Shield tokens are defeated`); } damage(st, t, 3); });
E('JTL_181', (st, c) => indirectTo(st, c, mine(st, c).some(u => hasTrait(st, u, 'Capital Ship')) ? 12 : 8));

// ---------------------------------------------------------------------------------------------
// Cunning
// ---------------------------------------------------------------------------------------------
A.JTL_182 = { noReadyIf: (st, u) => power(st, u) < 4 };
A.JTL_183 = { defeated: (st, c) => indirectTo(st, c, 2) };
A.JTL_185 = { stat: (st, s, u) => { const a = atkNow(st); return u === s && a && a.u === s && a.t !== 'base' && isUnit(st, a.t) && card(st, a.t).x && card(st, a.t).ent !== G(st).round ? { kw: { first: true } } : null; } };
A.JTL_186 = { attack: (st, c) => { if (ph(st).played[c.p].some(u => hasTrait(st, u, 'Bounty Hunter') || hasTrait(st, u, 'Pilot')) && yn(st, c.p, 'Mist Hunter: draw a card?')) draw(st, c.p, 1); } };
const bossk = (st, c) => { const t = c.ev.t; if (t === 'base' || !isUnit(st, t)) return; exhaust(st, t); damage(st, t, 1); };
A.JTL_187 = { attack: bossk, pilot: { grant: { attack: bossk } } };
A.JTL_188 = { combat: (st, c) => { if (!c.ev.toBase) return; const q = defender(st, c); addFx(st, { k: 'cost', p: q, n: 1, req: { unit: true }, until: 'phase' }); say(st, `Each unit ${seatName(st, q)} plays this phase costs 1 more`); } };
A.JTL_189 = { pilot: { played: (st, c) => { const n = hasTrait(st, c.ev.host, 'Transport') ? 2 : 1; const t = pick(st, c, `You may deal ${n} damage to a unit`, all(st), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, n); } } };
A.JTL_191 = {
  costSelf: (st, u, p) => (units(st, p).some(x => isUnique(st, x) && hasTrait(st, x, 'Separatist')) || upsOf(st, p).some(x => isUnique(st, x) && hasTrait(st, x, 'Separatist')) || leadersHome(st, p).some(l => isUnique(st, l) && hasTrait(st, l, 'Separatist')) ? -1 : 0),
  when: [{ ev: 'leaderDeployed', if: (st, c) => c.ev.p === c.p, may: 'return a non-leader unit that costs 3 or less to its owner\'s hand', run: (st, c) => { const t = pick(st, c, 'Return a non-leader unit that costs 3 or less to its owner\'s hand', all(st).filter(u => nonLeader(st, u) && costOfCard(st, u) <= 3), { hint: 'foe' }); if (t !== null) bounce(st, t); } }],
};
A.JTL_192 = { when: [{ ev: 'readied', if: (st, c) => c.ev.u === host(st, c.me), run: (st, c) => {
  const h = c.ev.u, q = ctrlOf(st, h);
  if (canPay(st, q, 2) && yn(st, q, `In Debt to Crimson Dawn: pay 2 to keep ${nameOf(st, h)} ready (or it is exhausted)?`, { yes: 'Pay 2', no: 'Exhaust it' })) pay(st, q, 2);
  else { exhaust(st, h); say(st, `${nameOf(st, h)} is exhausted (In Debt to Crimson Dawn)`); }
} }] };
E('JTL_193', (st, c) => { attackWith(st, c.p, { filter: x => isVehicle(st, x), noDmg: true, prompt: 'Attack with a Vehicle unit (all damage to it is prevented)' }); });
E('JTL_194', (st, c) => {
  const t = pick(st, c, 'Exhaust a unit and give it -2/-0 for this phase', all(st), { hint: 'foe' }); if (t === null) return;
  exhaust(st, t); stFx(st, t, -2, 0);
  if (isUnit(st, t) && !isLeader(st, t) && power(st, t) === 0 && yn(st, c.p, `Return ${nameOf(st, t)} to its owner's hand?`)) bounce(st, t);
});
E('JTL_195', (st, c) => {
  const t = pick(st, c, 'Exhaust an enemy unit', foes(st, c), { hint: 'foe' }); if (t === null || card(st, t).x) return;
  exhaust(st, t);
  const f = pick(st, c, 'Ready a friendly unit in the same arena with power equal to or less than it', mine(st, c).filter(u => arenaOf(st, u) === arenaOf(st, t) && power(st, u) <= power(st, t)), { hint: 'ally' }); if (f !== null) ready(st, f);
});
A.JTL_196 = { pilot: {} };
A.JTL_197 = { pilot: { when: [{ ev: 'attackEnds', if: (st, c) => c.ev.u === host(st, c.me) && isUnit(st, c.ev.u), may: 'return Anakin Skywalker to your hand', run: (st, c) => { if (host(st, c.me) !== undefined) { detach(st, c.me, 'hand'); say(st, 'Anakin Skywalker returns to hand'); } } }] } };
A.JTL_198 = { when: [{ ev: 'regroupStart', run: (st, c) => damage(st, c.me, 1) }] };
A.JTL_199 = { played: (st, c) => { if (foes(st, c).filter(u => card(st, u).x).length < 3) return; const t = pick(st, c, 'Give a Shield token to a unit', all(st), { hint: 'ally' }); if (t !== null) giveShield(st, t); } };
A.JTL_200 = { attack: (st, c) => { const [d] = discardTop(st, c.p, 1); if (d === undefined) return; say(st, `${seatName(st, c.p)} discards ${nameOf(st, d)} from their deck`); if (!odd(costOfCard(st, d))) return; const t = pick(st, c, 'You may give an Experience token to another unit', all(st).filter(u => u !== c.me), { may: true, hint: 'ally' }); if (t !== null) giveExp(st, t); } };
A.JTL_201 = { played: (st, c) => {
  const q = pickOpp(st, c, 'Ahsoka Tano: which opponent discards a card?'); const d = pickUnit(st, q, 'Ahsoka Tano: discard a card from your hand', P(st, q).hand, { hint: 'worst' }); if (d === null) return;
  discardFromHand(st, q, d);
  if (data(st, d).t !== 'unit') return;
  const t = pick(st, c, 'You may exhaust a unit', all(st), { may: true, hint: 'foe' }); if (t !== null) exhaust(st, t);
} };
A.JTL_202 = { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'upgrade' && c.ev.host === c.me && canAttack(st, c.me), may: 'attack with Black Squadron Scout Wing (+1/+0)', run: (st, c) => attackWith(st, c.p, { filter: u => u === c.me, p: 1 }) }] };
A.JTL_203 = { pilot: { played: (st, c) => { const h = c.ev.host; mayAttack(st, c, `Attack with ${nameOf(st, h)}${nameOf(st, h) === 'Millennium Falcon' ? ' (it deals its combat damage first)' : ''}`, { filter: u => u === h, first: nameOf(st, h) === 'Millennium Falcon' || undefined }); } } };
A.JTL_204 = { costSelf: (st, u, p) => (mostFoeSpace(st, p) >= 3 ? -3 : 0) };
E('JTL_205', (st, c) => {
  const t = pick(st, c, 'Put another card in a discard pile on the bottom of its owner\'s deck', players(st).flatMap(q => P(st, q).disc).filter(u => u !== c.me), { hint: 'foe' }); if (t === null) return;
  moveTo(st, t, 'deckBottom'); say(st, `${nameOf(st, t)} goes to the bottom of ${seatName(st, ownerOf(st, t))}'s deck`); xWings(st, c.p, 1);
});
E('JTL_206', (st, c) => { const t = pick(st, c, 'Ready a Vehicle unit (it can\'t attack bases this phase)', all(st).filter(x => isVehicle(st, x)), { hint: 'ally' }); if (t === null) return; ready(st, t); addFx(st, { k: 'noBaseAtk', u: t, until: 'phase' }); });
E('JTL_207', (st, c) => { const q = pickOpp(st, c, 'Jam Communications: look at which opponent\'s hand?'); peek(st, c.p, P(st, q).hand.slice()); const t = pickUnit(st, c.p, `${seatName(st, q)}'s hand: discard an event`, P(st, q).hand.filter(u => data(st, u).t === 'event'), { hint: 'foe' }); if (t !== null) discardFromHand(st, q, t); });
E('JTL_208', (st, c) => {
  const d = [...discardTop(st, pickOpp(st, c, 'Never Tell Me the Odds: discard 3 cards from which opponent\'s deck?'), 3), ...discardTop(st, c.p, 3)];
  say(st, `Discarded: ${d.map(u => `${nameOf(st, u)} (${costOfCard(st, u)})`).join(', ') || 'nothing'}`);
  const n = d.filter(u => odd(costOfCard(st, u))).length;
  const t = pick(st, c, `Deal ${n} damage to a unit`, all(st), { hint: 'foe' }); if (t !== null) damage(st, t, n);
});
E('JTL_209', (st, c) => { if (mostFoeSpace(st, c.p) <= spaceOf(st, c.p).length) return; for (const u of spaceOf(st, c.p)) ready(st, u); say(st, 'Each friendly space unit readies'); });
A.JTL_210 = {
  played: (st, c) => { for (const u of pickMany(st, c.p, 'Exhaust a ground unit', all(st).filter(x => ground(st, x)), 2, { hint: 'foe' })) exhaust(st, u); },
  pilot: { played: (st, c) => { const t = pick(st, c, 'Exhaust an enemy unit in this arena', foes(st, c).filter(u => arenaOf(st, u) === arenaOf(st, c.ev.host)), { hint: 'foe' }); if (t !== null) exhaust(st, t); } },
};
A.JTL_211 = { pilot: { stat: onHost({ kw: { raid: 1 } }) } };
A.JTL_213 = { played: (st, c) => { if (!isUnit(st, c.me)) return; const h = pick(st, c, 'You may attach Sidon Ithano as an upgrade to an enemy Vehicle without a Pilot', foes(st, c).filter(x => vehicleNoPilot(st, x)), { may: true, hint: 'foe' }); if (h !== null) attach(st, c.me, h, c.p, { moved: true }); } };
A.JTL_215 = { pilot: { played: (st, c) => { const d = discardTop(st, c.p, 2); say(st, `${seatName(st, c.p)} discards ${d.map(x => nameOf(st, x)).join(', ') || 'nothing'} from their deck`); for (const u of d.filter(x => odd(costOfCard(st, x)))) { moveTo(st, u, 'hand'); say(st, `${nameOf(st, u)} returns to ${seatName(st, c.p)}'s hand`); } } } };
A.JTL_216 = { when: [{ ev: 'regroupStart', run: (st, c) => defeat(st, c.me) }] };
A.JTL_217 = { played: (st, c) => { if (!spaceOf(st, c.p).some(u => u !== c.me)) return; const t = pick(st, c, 'You may exhaust a unit', all(st), { may: true, hint: 'foe' }); if (t !== null) exhaust(st, t); } };
A.JTL_218 = { played: (st, c) => { const r = indirectTo(st, c, 3); if (r.base > 0) ready(st, c.me); } };
const rafa = (st, c) => {
  const f = pick(st, c, 'Deal 1 damage to a friendly unit', mine(st, c), { hint: 'sac' }); if (f !== null) damage(st, f, 1);
  const r = P(st, c.p).res.find(u => card(st, u).x); if (r !== undefined) { ready(st, r); say(st, `${seatName(st, c.p)} readies a resource`); }
};
A.JTL_219 = { played: rafa, attack: rafa };
A.JTL_220 = { defeated: (st, c) => { const t = pick(st, c, 'You may return a non-leader unit with 2 or less power to its owner\'s hand', all(st).filter(u => nonLeader(st, u) && power(st, u) <= 2), { may: true, hint: 'foe' }); if (t !== null) bounce(st, t); } };
A.JTL_221 = { defeated: (st, c) => { if (card(st, c.me).z !== 'disc') return; const q = pickOpp(st, c, 'Stolen AT-Hauler: choose an opponent (they may play it from the discard pile for free this phase)'); addFx(st, { k: 'playFromDisc', p: q, u: c.me, free: true, until: 'phase' }); say(st, `${seatName(st, q)} may play Stolen AT-Hauler from the discard pile for free this phase`); } };
A.JTL_222 = { played: (st, c) => { const r = indirectTo(st, c, 3); for (const u of r.units) if (isUnit(st, u)) exhaust(st, u); } };
A.JTL_223 = { when: [{ ev: 'attached', if: (st, c) => c.ev.host === c.me && c.ev.pilot, may: 'return a non-leader unit (cost 2 or less, or exhausted and cost 4 or less) to its owner\'s hand', run: (st, c) => { const t = pick(st, c, 'Return a non-leader unit to its owner\'s hand', all(st).filter(u => nonLeader(st, u) && (costOfCard(st, u) <= 2 || (card(st, u).x && costOfCard(st, u) <= 4))), { hint: 'foe' }); if (t !== null) bounce(st, t); } }] };
A.JTL_226 = {
  stat: (st, s, u) => (ctrlOf(st, u) !== ctrlOf(st, s) && !isLeader(st, u) && card(st, u).d ? { p: -card(st, u).d } : null),
  played: (st, c) => indirectTo(st, c, 5),
};
A.JTL_227 = {
  host: (st, h) => hasTrait(st, h, 'Capital Ship') || hasTrait(st, h, 'Transport'),
  grant: { attack: (st, c) => {
    const q = defender(st, c);
    const t = pick(st, c, 'You may exhaust a non-leader unit the defending player controls (then deal indirect damage equal to its power)', units(st, q).filter(u => nonLeader(st, u) && !card(st, u).x), { may: true, hint: 'foe' }); if (t === null) return;
    exhaust(st, t); indirect(st, c.p, q, power(st, t));
  } },
};
E('JTL_228', (st, c) => { if (!attackWith(st, c.p, { filter: x => space(st, x), prompt: 'Attack with a space unit' })) return; const t = pick(st, c, 'You may exhaust a space unit', all(st).filter(x => space(st, x)), { may: true, hint: 'foe' }); if (t !== null) exhaust(st, t); });
E('JTL_229', (st, c) => { const t = pick(st, c, 'Give a unit Sentinel for this phase', all(st), { hint: 'ally' }); if (t !== null) { kwFx(st, t, { sentinel: true }); say(st, `${nameOf(st, t)} gains Sentinel for this phase`); } });
E('JTL_230', (st, c) => { const t = pick(st, c, 'Deal 2 damage to a Droid or Vehicle unit and exhaust it', all(st).filter(u => hasTrait(st, u, 'Droid') || isVehicle(st, u)), { hint: 'foe' }); if (t === null) return; damage(st, t, 2); if (isUnit(st, t)) exhaust(st, t); });
E('JTL_231', (st, c) => { attackWith(st, c.p, { filter: x => isVehicle(st, x), p: 2, prompt: 'Attack with a Vehicle unit (+2/+0)' }); });
E('JTL_232', (st, c) => {
  const t = pick(st, c, 'Return a friendly space unit to its owner\'s hand', spaceOf(st, c.p), { hint: 'ally' }); if (t === null) return;
  const ups = card(st, t).ups.filter(up => CARDS[card(st, up).id].t !== 'leader');
  for (const up of pickMany(st, c.p, 'Also return an upgrade on it to its owner\'s hand', ups, 99, { hint: 'ally' })) { detach(st, up, 'hand'); say(st, `${nameOf(st, up)} returns to hand`); }
  const d = data(st, t);
  if (!bounce(st, t)) return;
  addFx(st, { k: 'cost', p: c.p, n: -99, may: 1, req: { copyOf: [d.n, d.sub || ''], unit: true }, once: 1, until: 'phase' });
  say(st, `The next time ${seatName(st, c.p)} plays a ${d.n} this phase, they may play it for free`);
});
E('JTL_233', (st, c) => {
  const a = pick(st, c, 'Return a non-leader unit (combined cost 3 or less, same arena)', all(st).filter(u => nonLeader(st, u) && costOfCard(st, u) <= 3), { may: true, hint: 'foe' }); if (a === null) return;
  const b = pick(st, c, 'You may return another non-leader unit in the same arena', all(st).filter(u => u !== a && nonLeader(st, u) && arenaOf(st, u) === arenaOf(st, a) && costOfCard(st, u) + costOfCard(st, a) <= 3), { may: true, hint: 'foe' });
  bounce(st, a); if (b !== null) bounce(st, b);
});
E('JTL_234', (st, c) => indirectTo(st, c, 5));
E('JTL_235', (st, c) => {
  const t = pick(st, c, 'Take control of a non-leader Vehicle unit that costs 6 or less without a Pilot', all(st).filter(u => nonLeader(st, u) && isVehicle(st, u) && costOfCard(st, u) <= 6 && pilotsOn(st, u).length === 0), { hint: 'foe' }); if (t === null) return;
  takeControl(st, t, c.p); ready(st, t);
  addFx(st, { k: 'bounceAtRegroup', u: t, p: c.p });
});

// ---------------------------------------------------------------------------------------------
// Villainy, Heroism and neutral
// ---------------------------------------------------------------------------------------------
A.JTL_236 = { pilot: {} };
A.JTL_237 = { attack: (st, c) => indirect(st, c.p, defender(st, c), 3) };
A.JTL_238 = { attack: (st, c) => { const n = foes(st, c).filter(x => isDamaged(st, x)).length; if (n) { addFx(st, { k: 'st', u: c.me, p: n, h: 0, until: 'attack' }); say(st, `Sith Trooper gets +${n}/+0 for this attack`); } } };
A.JTL_239 = { played: (st, c) => { const t = pick(st, c, 'You may deal 2 damage to a damaged unit', all(st).filter(x => isDamaged(st, x)), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 2); } };
const fettsFirespray = (st, c) => indirectTo(st, c, controlsAny(st, c.p, 'Boba Fett') ? 2 : 1);
A.JTL_240 = { played: fettsFirespray, attack: fettsFirespray };
const st149 = (st, c) => pickAndMove(st, c.p, 'You may take control of a token upgrade on a unit and attach it to a different unit', all(st).flatMap(x => upgradesOn(st, x)).filter(it => it.k !== 'up'), all(st), { may: true });
A.JTL_242 = { played: st149, defeated: st149 };
A.JTL_243 = { attack: (st, c) => tieFighters(st, c.p, 1) };
E('JTL_244', (st, c) => { for (const u of pickMany(st, c.p, 'Choose a unit: it loses all abilities for this round', all(st), 3, { hint: 'foe' })) { addFx(st, { k: 'noAbil', u, until: 'round' }); say(st, `${nameOf(st, u)} loses all abilities for this round`); } });
A.JTL_245 = { pilotAnyway: true, pilot: { extraPilot: true } };
A.JTL_246 = { pilot: {} };
A.JTL_247 = { stat: (st, s, u) => (u === s && pilotsOn(st, s).length ? { p: 1, h: 1 } : null) };
A.JTL_248 = { played: (st, c) => damage(st, c.me, 3) };
A.JTL_249 = { extraPilot: true, stat: (st, s, u) => (u === s ? { p: pilotsOn(st, s).length } : null) };
A.JTL_250 = { attack: (st, c) => {
  const has = a => mine(st, c).some(u => (data(st, u).asp || []).includes(a));
  if (has('Vigilance')) { const b = pickUnitOrBase(st, c.p, 'Heal 2 damage from a base', [], { hint: 'heal' }); if (b !== null) healBase(st, Number(b.slice(1)), 2); }
  if (has('Command')) { const t = pick(st, c, 'Give an Experience token to a unit', all(st), { hint: 'ally' }); if (t !== null) giveExp(st, t); }
  if (has('Aggression')) { const t = pickUnitOrBase(st, c.p, 'Deal 1 damage to a unit or base', all(st), { hint: 'foe' }); if (t !== null) hitAny(st, t, 1, c.p); }
  if (has('Cunning')) {
    const v = choose(st, c.p, 'Sabine\'s Masterpiece', [['ex', 'Exhaust a resource'], ['rd', 'Ready a resource']]);
    const q = pickPlayer(st, c.p, v === 'sex' ? 'Whose resource is exhausted?' : 'Whose resource readies?', { hint: v === 'sex' ? 'opp' : 'me' });
    if (q !== null) { const r = P(st, q).res.find(u => (v === 'sex' ? !card(st, u).x : card(st, u).x)); if (r !== undefined) { if (v === 'sex') exhaust(st, r); else ready(st, r); say(st, `${seatName(st, q)} ${v === 'sex' ? 'exhausts' : 'readies'} a resource`); } }
  }
} };
A.JTL_252 = { played: (st, c) => xWings(st, c.p, 1) };
E('JTL_253', (st, c) => {
  const g = pick(st, c, 'You may give a ground unit +2/+2 for this phase', all(st).filter(x => ground(st, x)), { may: true, hint: 'ally' }); if (g !== null) stFx(st, g, 2, 2);
  const s = pick(st, c, 'You may give a space unit +2/+2 for this phase', all(st).filter(x => space(st, x)), { may: true, hint: 'ally' }); if (s !== null) stFx(st, s, 2, 2);
});
E('JTL_254', (st, c) => { xWings(st, c.p, 2); });
A.JTL_255 = { pilot: {} };
A.JTL_256 = { copies: 15, stat: (st, s, u) => (u === s ? { p: units(st, ctrlOf(st, s)).filter(x => x !== s && nameOf(st, x) === nameOf(st, s)).length } : null) };
A.JTL_257 = { stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).some(x => x !== s && hasTrait(st, x, 'Fighter')) ? { kw: { raid: 2 } } : null) };
A.JTL_259 = { stat: (st, s, u) => { if (u !== s) return null; const a = atkNow(st); return { p: a && a.u === s && a.t !== 'base' && isUnit(st, a.t) && space(st, a.t) ? -1 : 0, kw: { spaceTargets: true } }; } };
A.JTL_260 = {
  when: [{ ev: 'attackBegins', if: (st, c) => host(st, c.me) !== undefined && (c.ev.t === host(st, c.me) || c.ev.t2 === host(st, c.me)) && ctrlOf(st, c.ev.u) !== ctrlOf(st, host(st, c.me)), run: (st, c) => {
    const q = ctrlOf(st, c.ev.u);
    const h = pickUnit(st, q, 'Death Star Plans: attach it to a unit you control', units(st, q), { hint: 'ally' });
    if (h !== null) attach(st, c.me, h, q, { moved: true });
  } }],
  costMod: (st, s, p, u, o) => { const h = host(st, s); return h !== undefined && isUnit(st, h) && ctrlOf(st, h) === p && !(o && o.pilot) && data(st, u).t === 'unit' && !playedUnits(st, p).length ? -2 : 0; },
};
E('JTL_261', (st, c) => {
  if (!attackWith(st, c.p, { filter: x => space(st, x), prompt: 'Attack with a space unit (1 of 2)' })) return;
  const first = G(st).lastAttacker;
  attackWith(st, c.p, { filter: u => space(st, u) && u !== first, prompt: 'Attack with another space unit' });
});
E('JTL_262', (st, c) => { const t = pick(st, c, 'Exhaust a unit', all(st), { hint: 'foe' }); if (t !== null) exhaust(st, t); });

export { indirectTo, playAny, moveUpgrade };
