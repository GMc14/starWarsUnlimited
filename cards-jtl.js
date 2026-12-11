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
const mostFoeSpace = p => Math.max(0, ...opponents(p).map(q => spaceOf(q).length));

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------
const space = u => arenaOf(u) === 'space';
const spaceOf = p => units(p).filter(space);
const odd = n => n % 2 === 1;
const vehicleNoPilot = h => isUnit(h) && isVehicle(h) && pilotsOn(h).length === 0;
/** Keywords (and stats) the attached unit gets: a Pilot's "Attached unit gains Sentinel". */
const onHost = (r, cond) => (s, u) => (host(s) === u && (!cond || cond(s, u)) ? (typeof r === 'function' ? r(s, u) : r) : null);
/** Controls a card with this name as a unit, an upgrade or a leader ("If you control Boba Fett (as a unit, upgrade, or leader)"). */
const controlsAny = (p, name) => units(p).some(u => nameOf(u) === name) || leadersHome(p).some(l => nameOf(l) === name)
  || all().some(u => card(u).ups.some(up => ctrlOf(up) === p && nameOf(up) === name));
/** The upgrade cards p controls in play. */
const upsOf = p => all().flatMap(u => card(u).ups).filter(up => ctrlOf(up) === p);
/** Friendly Pilot units and upgrades other than `except` (Nien Nunb, Red Leader). */
const pilotCount = (p, except) => units(p).filter(u => u !== except && hasTrait(u, 'Pilot')).length + upsOf(p).filter(up => up !== except && hasTrait(up, 'Pilot')).length;
/** "Deal n indirect damage to a player": the controller chooses the player. */
function indirectTo(c, n, o = {}) {
  const q = o.q !== undefined ? o.q : pickPlayer(c.p, `Deal ${n} indirect damage to which player?`, { hint: 'opp' });
  return q === null ? { n: 0, base: 0, units: [] } : indirect(c.p, q, n, o);
}
/** "You may attack with …": nothing happens if no such unit can attack, or the player declines. */
function mayAttack(c, prompt, o = {}) {
  if (!units(c.p).some(u => (!o.filter || o.filter(u)) && canAttack(u, o))) return false;
  if (!yn(c.p, `${prompt}?`)) return false;
  return attackWith(c.p, { ...o, prompt });
}
/** Move a unit to the other arena, keeping everything on it (Blue Leader). */
function moveArena(u, arena) {
  const c = card(u), was = c.z;
  if (was === arena) return;
  const z = P(c.ctrl)[was]; z.splice(z.indexOf(u), 1);
  c.z = arena; P(c.ctrl)[arena].push(u);
  say(`${nameOf(u)} moves to the ${arena} arena`);
}
/** Can upgrade it (from upgradesOn) go onto unit h for controller p (Hondo Ohnaka, U-Wing Lander, Shuttle ST-149)? */
function canMoveTo(p, it, h) {
  if (h === it.u || !isUnit(h)) return false;
  if (it.k !== 'up') return true;
  const up = it.up;
  if (hasTrait(up, 'Pilot') && (CARDS[card(up).id].t === 'unit' || CARDS[card(up).id].t === 'leader')) return isVehicle(h) && pilotsOn(h).filter(x => x !== up).length < pilotLimit(h);
  if (CARDS[card(up).id].t !== 'upgrade') return false;
  return upgradeHosts(p, up).includes(h);
}
/** Move an upgrade (a card, or an Experience or Shield token) onto unit h under p's control. */
function moveUpgrade(p, it, h) {
  if (it.k === 'up') { attach(it.up, h, p, { moved: true }); return; }
  if (it.k === 'ex') { card(it.u).ex--; card(h).ex++; say(`An Experience token moves to ${nameOf(h)}`); } else { card(it.u).sh--; card(h).sh++; say(`A Shield token moves to ${nameOf(h)}`); }
  sweep();
}
/** Choose an upgrade among `items` (from upgradesOn) and a unit it may move to, then move it; returns true if it moved. */
function pickAndMove(p, prompt, items, units0, o = {}) {
  const ok = items.filter(it => units0.some(h => canMoveTo(p, it, h)));
  const opts = ok.map((it, i) => ({ v: `m${i}`, u: it.u, label: `${nameOf(it.u)}: ${it.label}` }));
  const v = ask1(p, prompt, opts, { may: !!o.may, hint: 'foe' });
  if (v === null) return false;
  const it = ok[Number(v.slice(1))];
  const h = pickUnit(p, `Attach ${it.label} to`, units0.filter(x => canMoveTo(p, it, x)), { hint: 'ally' });
  if (h === null) return false;
  moveUpgrade(p, it, h);
  return true;
}
/** Deal up to n damage divided as p chooses among any number of units (Boba Fett, Any Methods Necessary). */
function divideUpTo(p, n, prompt) {
  let left = n;
  while (left > 0) {
    const u = pickUnit(p, `${prompt} (${left} left)`, all(), { may: true, hint: 'foe' });
    if (u === null) break;
    const k = num(p, `How much of it to ${nameOf(u)}?`, 1, left);
    damage(u, k); left -= k;
  }
}
/** Heal up to n damage in total, divided among any number of units (Trace Martez). */
function healUpTo(p, n) {
  let left = n;
  while (left > 0) {
    const u = pickUnit(p, `Heal damage from a unit (${left} left)`, all().filter(isDamaged), { may: true, hint: 'heal' });
    if (u === null) break;
    const k = num(p, `Heal how much from ${nameOf(u)}?`, 1, Math.min(left, card(u).d));
    heal(u, k); left -= k;
  }
}
/** Play a card from p's hand, as its own type or with Piloting (Lando Calrissian; Wedge Antilles: o.pilotOnly). */
function playAny(p, o = {}) {
  const modes = u => {
    const d = data(u), out = [];
    if (!o.pilotOnly) {
      if (d.t === 'upgrade') { if (upgradeHosts(p, u).some(h => canPlay(p, u, { ...o, to: h }))) out.push('normal'); } else if (canPlay(p, u, o)) out.push('normal');
    }
    if (d.t === 'unit' && pilotingCost(u) !== null && units(p).some(h => canPilot(u, h) && canPlay(p, u, { ...o, pilot: 1, to: h }))) out.push('pilot');
    return out;
  };
  const cands = P(p).hand.filter(u => modes(u).length);
  const u = pickUnit(p, o.prompt || 'Play a card from your hand', cands, { hint: 'play' });
  if (u === null) return null;
  const m = modes(u);
  const asPilot = m.length === 1 ? m[0] === 'pilot' : choose(p, `Play ${nameOf(u)}`, [['unit', 'As a unit'], ['pilot', 'As a Pilot upgrade']]) === 'spilot';
  const { prompt, pilotOnly, ...rest } = o;
  playCard(p, u, asPilot ? { ...rest, pilot: 1 } : rest);
  return u;
}
/** The When Defeated abilities a unit in play has now: printed and gained (Chimaera). */
const wdOf = u => [...(abilOf(u).defeated && !abilLost(u) ? [abilOf(u).defeated] : []), ...gainedDefeated(u)];
const lkiOf = u => ({ u, ctrl: ctrlOf(u), own: ownerOf(u), id: card(u).id, n: nameOf(u), p: power(u), tr: traitsOf(u), cost: costOfCard(u), arena: arenaOf(u) });
const playedPilot = x => (ph().pilots || []).includes(x);
const playedUnits = p => ph().played[p].filter(x => data(x).t === 'unit' && !playedPilot(x));
const hasWD = u => !!(REG.abil[card(u).id] || {}).defeated;
const firstOf = (c, label, trait) => pick(c, label, all().filter(u => hasTrait(u, trait)), { hint: 'ally' });

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
const asajj = (c, may) => {
  const f = pick(c, 'Deal 1 damage to a friendly unit', mine(c), { may, hint: 'sac' }); if (f === null) return;
  const a = arenaOf(f);
  if (!damage(f, 1)) return;
  const e = pick(c, `Deal 1 damage to an enemy unit in the ${a} arena`, foes(c).filter(u => arenaOf(u) === a), { hint: 'foe' }); if (e !== null) damage(e, 1);
};
A.JTL_001 = {
  lead: { action: [{ label: 'Deal 1 damage to a friendly unit; if you do, 1 damage to an enemy unit in its arena', cost: { exh: 1 }, run: c => asajj(c, false) }] },
  unit: {},
  pilot: { stat: onHost({ kw: { grit: true } }), grant: { attack: c => asajj(c, true) } },
};
A.JTL_002 = {
  lead: { againWD: (s, p) => { if (card(s).x || !atHome(s)) return false; if (!yn(p, 'Grand Admiral Thrawn: exhaust him to use that When Defeated ability again?')) return false; exhaust(s); return true; } },
  unit: { againWD: (s, p) => { if (card(s).tw === G().round) return false; if (!yn(p, 'Grand Admiral Thrawn: use that When Defeated ability again?')) return false; card(s).tw = G().round; return true; } },
};
A.JTL_003 = {
  lead: { action: [{ label: 'Play a card from your hand; then, with a ground and a space unit, give a Shield token to a unit', cost: { res: 1, exh: 1 }, run: c => {
    if (playAny(c.p) === null) return;
    if (!(mine(c).some(ground) && mine(c).some(space))) return;
    const t = pick(c, 'Give a Shield token to a unit', all(), { hint: 'ally' }); if (t !== null) giveShield(t);
  } }] },
  unit: {},
  pilot: {
    stat: onHost({ kw: { sentinel: true } }),
    deployed: c => { const t = pick(c, 'You may give a Shield token to a unit in a different arena', all().filter(u => arenaOf(u) !== arenaOf(c.ev.host)), { may: true, hint: 'ally' }); if (t !== null) giveShield(t); },
  },
};
A.JTL_004 = {
  lead: { action: [{ label: 'Heal 2 damage from a Vehicle unit that attacked this phase', cost: { exh: 1 }, run: c => { const t = pick(c, 'Heal 2 damage from a Vehicle unit that attacked this phase', all().filter(u => isVehicle(u) && ph().attacked.includes(u)), { hint: 'heal' }); if (t !== null) heal(t, 2); } }] },
  unit: { attack: c => { const t = pick(c, 'You may heal 2 damage from a Vehicle unit', all().filter(isVehicle), { may: true, hint: 'heal' }); if (t !== null) heal(t, 2); } },
};
A.JTL_005 = {
  lead: { action: [{ label: 'Play a Capital Ship unit from your hand (it costs 1 less)', cost: { exh: 1 }, run: c => playFromHand(c.p, { filter: u => data(u).t === 'unit' && hasTrait(u, 'Capital Ship'), reduce: 1, prompt: 'Play a Capital Ship unit (it costs 1 less)' }) }] },
  unit: { costMod: (s, p, u, o) => (ctrlOf(s) === p && !(o && o.pilot) && data(u).t === 'unit' && hasTrait(u, 'Capital Ship') ? -2 : 0) },
};
A.JTL_006 = {
  lead: { action: [{ label: 'If you attacked with a non-token Vehicle unit this phase, create a TIE Fighter token', cost: { exh: 1 }, run: c => { if ((ph().atks || []).some(a => a.p === c.p && a.u !== c.me && !a.token && a.tr.includes('Vehicle'))) tieFighters(c.p, 1); } }] },
  unit: {},
  pilot: { deployed: c => tieFighters(c.p, 2) },
};
const resistanceish = u => hasTrait(u, 'Resistance') || card(u).ups.some(up => hasTrait(up, 'Resistance'));
A.JTL_007 = {
  lead: { action: [{ label: 'Give a Resistance unit (or one with a Resistance upgrade) +2/+2 for this phase', cost: { res: 1, exh: 1 }, run: c => { const t = pick(c, 'Give a Resistance unit or a unit with a Resistance upgrade +2/+2 for this phase', all().filter(resistanceish), { hint: 'ally' }); if (t !== null) stFx(t, 2, 2); } }] },
  unit: { attack: c => { const t = pick(c, 'You may give another Resistance unit (or one with a Resistance upgrade) +2/+2 for this phase', all().filter(u => u !== c.me && resistanceish(u)), { may: true, hint: 'ally' }); if (t !== null) stFx(t, 2, 2); } },
};
A.JTL_008 = {
  lead: { action: [{ label: 'Play a card from your hand using Piloting (it costs 1 less)', cost: { exh: 1 }, run: c => playAny(c.p, { pilotOnly: true, reduce: 1, prompt: 'Play a card using Piloting (it costs 1 less)' }) }] },
  unit: {},
  pilot: { grant: { attack: c => { addFx({ k: 'cost', p: c.p, n: -1, req: { trait: 'Pilot' }, once: 1, until: 'phase' }); say('The next Pilot card played this phase costs 1 less'); } } },
};
A.JTL_009 = {
  lead: { when: [{ ev: 'nonCombatDamage', if: c => c.ev.by === c.p && atHome(c.me) && !card(c.me).x, may: 'exhaust Boba Fett to deal 1 indirect damage to a player', run: c => { exhaust(c.me); indirectTo(c, 1); } }] },
  unit: {},
  pilot: { deployed: c => divideUpTo(c.p, 4, 'Deal up to 4 damage divided among any number of units') },
};
const foPlayed = (c, other0) => ph().played[c.p].some(u => (!other0 || u !== c.me) && hasTrait(u, 'First Order'));
A.JTL_010 = {
  lead: { action: [{ label: 'If you played a First Order card this phase, deal 1 damage to a base', cost: { exh: 1 }, run: c => { if (!foPlayed(c)) return; const b = pickUnitOrBase(c.p, 'Deal 1 damage to a base', [], { hint: 'foe' }); if (b !== null) hitAny(b, 1, c.p); } }] },
  unit: { attack: c => {
    if (!foPlayed(c, true)) return;
    const t = pick(c, 'You may deal 1 damage to a unit (then 1 damage to a base)', all(), { may: true, hint: 'foe' }); if (t === null) return;
    if (!damage(t, 1)) return;
    const b = pickUnitOrBase(c.p, 'Deal 1 damage to a base', [], { hint: 'foe' }); if (b !== null) hitAny(b, 1, c.p);
  } },
};
A.JTL_011 = {
  lead: { action: [{ label: 'Play a Vehicle unit from your hand; then give another unit +1/+0 for this phase', cost: { exh: 1 }, run: c => {
    const u = playFromHand(c.p, { filter: x => data(x).t === 'unit' && hasTrait(x, 'Vehicle'), prompt: 'Play a Vehicle unit' }); if (u === null) return;
    const t = pick(c, 'Give another unit +1/+0 for this phase', all().filter(x => x !== u), { hint: 'ally' }); if (t !== null) stFx(t, 1, 0);
  } }] },
  unit: {},
  pilot: { grant: { attack: c => { const t = pick(c, 'You may give another unit in this arena +1/+0 for this phase', all().filter(u => u !== c.me && arenaOf(u) === arenaOf(c.me)), { may: true, hint: 'ally' }); if (t !== null) stFx(t, 1, 0); } } },
};
A.JTL_012 = {
  lead: { action: [{ label: 'If you attacked with a Fighter unit this phase, deal 1 damage to a unit', cost: { exh: 1 }, run: c => { if (!(ph().atks || []).some(a => a.p === c.p && a.u !== c.me && a.tr.includes('Fighter'))) return; const t = pick(c, 'Deal 1 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 1); } }] },
  unit: {},
  pilot: { upImmune: true, grant: { attack: c => { if (!hasTrait(c.me, 'Fighter')) return; const t = pick(c, 'You may deal 3 damage to a unit', all(), { may: true, hint: 'foe' }); if (t !== null) damage(t, 3); } } },
};
A.JTL_013 = {
  lead: { action: [{ label: 'Flip Poe Dameron and attach him as a Pilot to a friendly Vehicle without a Pilot', cost: { res: 1, exh: 1 }, can: c => mine(c).some(vehicleNoPilot), run: c => { const h = pick(c, 'Attach Poe Dameron to', mine(c).filter(vehicleNoPilot), { hint: 'ally' }); if (h !== null) deployPilot(c.me, h, c.p); } }] },
  unit: {},
  pilot: { action: [{ label: 'Attach Poe Dameron to another friendly Vehicle without a Pilot', cost: { res: 1, round: 1 }, can: c => mine(c).some(h => h !== host(c.me) && vehicleNoPilot(h)), run: c => { const h = pick(c, 'Attach Poe Dameron to', mine(c).filter(x => x !== host(c.me) && vehicleNoPilot(x)), { hint: 'ally' }); if (h !== null) attach(c.me, h, c.p, { moved: true }); } }] },
};
A.JTL_014 = {
  lead: {
    epicCost: { res: 3, exh: 1 },
    action: [{ label: 'Discard a card that costs 3 or more from your hand, then draw a card', cost: { exh: 1 }, run: c => { const t = pick(c, 'Discard a card that costs 3 or more', P(c.p).hand.filter(u => costOfCard(u) >= 3), { hint: 'worst' }); if (t === null) return; discardFromHand(c.p, t); draw(c.p, 1); } }],
  },
  unit: { deployed: c => {
    const top = topCards(c.p, 4); if (!top.length) return;
    say(`${seatName(c.p)} reveals ${top.map(nameOf).join(', ')}`);
    const q = pickOpp(c, 'Admiral Trench: which opponent chooses 2 of these cards to discard?');
    const gone = top.length <= 2 ? top.slice() : pickMany(q, 'Admiral Trench: discard 2 of these cards', top, 2, { min: 2, hint: 'best' });
    for (const u of gone) moveTo(u, 'disc');
    const left = top.filter(u => !gone.includes(u));
    if (!left.length) return;
    const d = left.length === 1 ? left[0] : pickUnit(c.p, 'Draw one of these (the other is discarded)', left, { hint: 'best' });
    moveTo(d, 'hand'); say(`${seatName(c.p)} draws ${nameOf(d)}`);
    for (const u of left.filter(x => x !== d)) moveTo(u, 'disc');
  } },
};
A.JTL_015 = {
  lead: { action: [{ label: 'Attack with a space unit (+1/+0 and Saboteur)', cost: { res: 1, exh: 1 }, run: c => attackWith(c.p, { filter: space, p: 1, kw: { saboteur: true }, sab: true, prompt: 'Attack with a space unit (+1/+0, Saboteur)' }) }] },
  unit: {},
  pilot: { stat: onHost((s, u) => ({ p: hasTrait(u, 'Transport') ? 1 : 0, kw: { saboteur: true } })) },
};
const ackbar = (c, cands, may) => { const t = pick(c, 'Exhaust a unit: its controller creates an X-Wing token', cands, { may, hint: 'foe' }); if (t === null || card(t).x) return; exhaust(t); xWings(ctrlOf(t), 1); };
A.JTL_016 = {
  lead: { action: [{ label: 'Exhaust a non-leader unit; its controller creates an X-Wing token', cost: { res: 1, exh: 1 }, run: c => ackbar(c, all().filter(nonLeader), false) }] },
  unit: { attack: c => ackbar(c, all(), true) },
};
A.JTL_017 = {
  lead: { action: [{ label: 'Reveal the top card of your deck, then attack with a unit', cost: { exh: 1 }, run: c => {
    const top = topCards(c.p, 1)[0];
    if (top !== undefined) say(`${seatName(c.p)} reveals ${nameOf(top)} (cost ${costOfCard(top)})`);
    attackWith(c.p, { bonusFn: u => (top !== undefined && odd(costOfCard(top)) && odd(costOfCard(u)) && costOfCard(top) !== costOfCard(u) ? 1 : 0), prompt: 'Attack with a unit (+1/+0 if it and the revealed card have different odd costs)' });
  } }] },
  unit: {},
  pilot: { deployed: c => {
    const n = [...mine(c), ...upsOf(c.p)].filter(u => odd(costOfCard(u))).length;
    let k = 0; for (const r of P(c.p).res) if (k < n && card(r).x) { ready(r); k++; }
    if (k) say(`${seatName(c.p)} readies ${k} resource${k > 1 ? 's' : ''}`);
  } },
};
const blankMany = c => { for (const u of pickMany(c.p, 'Choose a friendly unit: it loses all abilities for this round', mine(c), 99, { hint: 'ally' })) { addFx({ k: 'noAbil', u, until: 'round' }); say(`${nameOf(u)} loses all abilities for this round`); } };
A.JTL_018 = {
  lead: { action: [{ label: 'A friendly unit loses all abilities for this round; take an extra action', cost: { exh: 1 }, run: c => {
    const t = pick(c, 'A friendly unit loses all abilities for this round', mine(c), { hint: 'ally' });
    if (t !== null) { addFx({ k: 'noAbil', u: t, until: 'round' }); say(`${nameOf(t)} loses all abilities for this round`); }
    extraAction(c.p);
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
A.JTL_028 = { startHand: 3, noMull: true, when: [{ ev: 'phaseStart', if: () => G().round === 1, run: c => {
  for (let k = 0; k < 3 && P(c.p).hand.length; k++) {
    const u = pickUnit(c.p, `Nabat Village: put a card from your hand on the bottom of your deck (${k + 1} of 3; each next one goes under it)`, P(c.p).hand, { hint: 'worst' });
    putOnBottom(u);
  }
  say(`${seatName(c.p)} puts 3 cards on the bottom of their deck`);
} }] };

// ---------------------------------------------------------------------------------------------
// Vigilance
// ---------------------------------------------------------------------------------------------
A.JTL_032 = { costMod: (s, p, u, o) => (isUnit(s) && ctrlOf(s) === p && !(o && o.pilot) && data(u).t === 'unit' && hasWD(u) && !playedUnits(p).some(hasWD) ? -1 : 0) };
A.JTL_033 = { defeated: c => { const b = pickUnitOrBase(c.p, 'Heal 2 damage from a base', [], { hint: 'heal' }); if (b !== null) healBase(Number(b.slice(1)), 2); } };
A.JTL_034 = { pilot: { stat: onHost({ kw: { grit: true } }) } };
A.JTL_035 = { pilot: { grant: { attack: c => { const t = pick(c, 'Give an enemy unit in this arena -1/-1 for this phase', foes(c).filter(u => arenaOf(u) === arenaOf(c.me)), { hint: 'foe' }); if (t !== null) stFx(t, -1, -1); } } } };
A.JTL_036 = { pilot: { onAttach: c => { if (isUnit(c.ev.host)) giveShield(c.ev.host); } } };
A.JTL_037 = { attack: c => { const n = card(c.me).d; const t = pick(c, `You may deal ${n} damage to a unit`, all(), { may: true, hint: 'foe' }); if (t !== null) damage(t, n); } };
A.JTL_038 = { played: c => {
  if (!isUnit(c.me)) return;
  const cands = [...mine(c).filter(u => u !== c.me && hasTrait(u, 'Pilot')), ...upsOf(c.p).filter(up => hasTrait(up, 'Pilot') && host(up) !== c.me)].filter(x => pilotsOn(c.me).length < pilotLimit(c.me) || (REG.abil[card(x).id] || {}).pilotAnyway);
  const x = pick(c, 'You may attach a friendly Pilot unit or upgrade to Corvus', cands, { may: true, hint: 'ally' }); if (x === null) return;
  attach(x, c.me, c.p, { moved: true });
  if (CARDS[card(x).id].t === 'leader') card(x).dep = 0;
} };
A.JTL_039 = {
  played: c => {
    const cands = mine(c).filter(u => u !== c.me && wdOf(u).length);
    const u = pick(c, 'You may use a When Defeated ability of another friendly unit', cands, { may: true, hint: 'ally' }); if (u === null) return;
    const fns = wdOf(u);
    const i = fns.length === 1 ? 0 : Number(choose(c.p, `Which When Defeated ability of ${nameOf(u)}?`, fns.map((f, k) => [String(k), `Ability ${k + 1}`])).slice(1));
    useWhenDefeated(u, fns[i], c.p, lkiOf(u));
  },
  defeated: c => tieFighters(c.p, 2),
};
A.JTL_040 = { defeated: c => { const t = pick(c, 'You may defeat a space unit that costs 3 or less', all().filter(u => space(u) && costOfCard(u) <= 3), { may: true, hint: 'foe' }); if (t !== null) defeat(t); } };
const annihilate = c => {
  const t = pick(c, 'You may defeat an enemy unit (and discard every card with its name from its controller\'s hand and deck)', foes(c), { may: true, hint: 'foe' }); if (t === null) return;
  const name = nameOf(t), q = ctrlOf(t);
  if (!defeat(t)) return;
  peek(c.p, P(q).hand.slice()); say(`${seatName(c.p)} looks at ${seatName(q)}'s hand`);
  for (const u of P(q).hand.filter(x => nameOf(x) === name)) discardFromHand(q, u);
  const inDeck = P(q).deck.filter(x => nameOf(x) === name);
  for (const u of inDeck) moveTo(u, 'disc');
  say(`${inDeck.length} card${inDeck.length === 1 ? '' : 's'} named ${name} discarded from ${seatName(q)}'s deck`);
  shuffleDeck(q);
};
A.JTL_041 = { played: annihilate, defeated: annihilate };
E('JTL_042', c => { const t = pick(c, 'Give a unit +1/+0 for this phase for each damage on it', all(), { hint: 'ally' }); if (t !== null) stFx(t, card(t).d, 0); });
E('JTL_043', c => { const t = pick(c, 'Take control of a non-leader unit, then defeat it', all().filter(nonLeader), { hint: 'foe' }); if (t === null) return; takeControl(t, c.p); defeat(t); });
A.JTL_044 = { played: c => { const t = pick(c, 'You may give a Shield token to a damaged Vehicle unit', all().filter(u => isVehicle(u) && isDamaged(u)), { may: true, hint: 'ally' }); if (t !== null) giveShield(t); } };
A.JTL_045 = { pilot: { stat: onHost({ kw: { restore: 1 } }) } };
A.JTL_046 = { pilot: { grant: { attack: c => { giveExp(c.me); damage(c.me, 1); } } } };
A.JTL_047 = {
  played: c => { const v = choose(c.p, 'Admiral Yularen: each friendly Vehicle unit gains', [['grit', 'Grit'], ['restore', 'Restore 1'], ['sentinel', 'Sentinel'], ['shielded', 'Shielded']]).slice(1); card(c.me).yk = v; say(`Each friendly Vehicle unit gains ${v === 'restore' ? 'Restore 1' : v[0].toUpperCase() + v.slice(1)}`); },
  stat: (s, u) => (card(s).yk && ctrlOf(u) === ctrlOf(s) && isVehicle(u) ? { kw: { [card(s).yk]: card(s).yk === 'restore' ? 1 : true } } : null),
};
A.JTL_048 = { pilot: { grant: { attack: c => { const q = defender(c); const [d] = discardTop(q, 1); if (d === undefined) return; say(`${nameOf(d)} is discarded from ${seatName(q)}'s deck`); if (costOfCard(d) <= 3) draw(c.p, 1); } } } };
A.JTL_049 = {
  wouldDefeat: c => {
    const hs = mine(c).filter(h => h !== c.me && vehicleNoPilot(h));
    if (!hs.length || !yn(c.p, 'L3-37: attach her as a Pilot upgrade to a friendly Vehicle instead of being defeated?')) return false;
    const h = pick(c, 'Attach L3-37 to', hs, { hint: 'ally' });
    attach(c.me, h, c.p, { moved: true });
    return true;
  },
  pilot: {},
};
A.JTL_050 = {
  action: [{ label: 'Attach Phantom II as an upgrade to The Ghost', cost: { res: 1 }, can: c => isUnit(c.me) && all().some(u => nameOf(u) === 'The Ghost'), run: c => { const g = pick(c, 'Attach Phantom II to', all().filter(u => nameOf(u) === 'The Ghost'), { hint: 'ally' }); if (g !== null && isUnit(c.me)) attach(c.me, g, c.p, { moved: true }); } }],
  pilot: { stat: onHost({ p: 3, h: 3, kw: { grit: true } }) },
};
A.JTL_051 = { played: c => { if (yn(c.p, 'Red Squadron X-Wing: deal 2 damage to it to draw a card?') && damage(c.me, 2)) draw(c.p, 1); } };
A.JTL_052 = { stat: (s, u) => (u === s ? { p: -card(s).d } : null) };
A.JTL_053 = { stat: (s, u) => {
  if (u === s) return isUpgraded(s) ? { kw: { sentinel: true } } : null;
  return ctrlOf(u) === ctrlOf(s) && hasTrait(u, 'Spectre') ? { kw: { ...kwOf(s) } } : null;
} };
A.JTL_054 = { stat: (s, u) => { const a = atkNow(); return a && a.u === u && (a.t === s || a.t2 === s) ? { p: -1 } : null; } };
E('JTL_055', c => {
  const t = pick(c, 'Defeat an enemy space unit with 3 or less remaining HP', foes(c).filter(u => space(u) && remaining(u) <= 3), { hint: 'foe' }); if (t === null) return;
  if (!defeat(t) || opps(c).every(q => spaceOf(q).length)) return;   // "an opponent controls no space units"
  const x = pick(c, 'You may give an Experience token to a unit', all(), { may: true, hint: 'ally' }); if (x !== null) giveExp(x);
});
A.JTL_056 = { attack: c => pickAndMove(c.p, 'You may take control of a non-Pilot upgrade on a unit and attach it to a different eligible unit', all().flatMap(upgradesOn).filter(it => it.k !== 'up' || !hasTrait(it.up, 'Pilot')), all(), { may: true }) };
A.JTL_057 = { pilot: { played: c => { const t = pick(c, 'You may heal 2 damage from a unit', all().filter(isDamaged), { may: true, hint: 'heal' }); if (t !== null) heal(t, 2); } } };
A.JTL_058 = { pilot: { stat: onHost({ kw: { sentinel: true } }) } };
A.JTL_059 = { cantAttack: (s, u) => u === s };
A.JTL_060 = { defeated: c => { const t = pick(c, 'You may give a unit -1/-1 for this phase', all(), { may: true, hint: 'foe' }); if (t !== null) stFx(t, -1, -1); } };
A.JTL_062 = { when: [{ ev: 'unitHealed', if: c => c.ev.u === c.me, run: c => { const t = pick(c, 'Silver Angel: you may deal 1 damage to a space unit', all().filter(space), { may: true, hint: 'foe' }); if (t !== null) damage(t, 1); } }] };
A.JTL_063 = { defeated: c => { if (yn(c.p, 'Landing Shuttle: draw a card?')) draw(c.p, 1); } };
A.JTL_066 = { pilot: { grant: { attack: c => healUpTo(c.p, 2) } } };
A.JTL_067 = { played: c => giveShield(c.me, 2) };
A.JTL_070 = {
  played: c => giveExp(c.me, 3),
  completes: c => pickAndMove(c.p, 'You may attach an upgrade on U-Wing Lander to another friendly Vehicle unit', upgradesOn(c.me), mine(c).filter(u => u !== c.me && isVehicle(u)), { may: true }),
};
A.JTL_071 = { defeated: c => {
  const t = pickUnitOrBase(c.p, 'You may heal up to 3 damage from a unit or base', all().filter(isDamaged), { may: true, hint: 'heal' }); if (t === null) return;
  const have = typeof t === 'string' ? card(P(Number(t.slice(1))).base).d : card(t).d;
  const k = num(c.p, 'Heal how much?', 0, Math.min(3, have));
  if (typeof t === 'string') healBase(Number(t.slice(1)), k); else heal(t, k);
} };
A.JTL_072 = { played: c => { for (const u of pickMany(c.p, 'Give a Shield token to a Fringe unit', all().filter(u => hasTrait(u, 'Fringe')), 2, { hint: 'ally' })) giveShield(u); } };
A.JTL_073 = { grant: { defeated: c => { const t = pick(c, 'You may exhaust a unit', all(), { may: true, hint: 'foe' }); if (t !== null) exhaust(t); } } };
E('JTL_074', c => { const b = pickUnitOrBase(c.p, 'Choose a base: the next damage to it this phase is prevented', [], { hint: 'heal' }); if (b === null) return; addFx({ k: 'baseShield', p: Number(b.slice(1)), until: 'phase' }); say(`The next damage to ${seatName(Number(b.slice(1)))}'s base this phase will be prevented`); });
A.JTL_075 = A.SOR_074;   // Repair: a reprint
E('JTL_076', c => { const [x] = xWings(c.p, 1); const t = pick(c, 'You may give a Shield token to another unit', all().filter(u => u !== x), { may: true, hint: 'ally' }); if (t !== null) giveShield(t); });
E('JTL_077', () => { for (const u of all()) { kwFx(u, { sentinel: true }); addFx({ k: 'noKw', u, name: 'saboteur', until: 'phase' }); } say('Each unit gains Sentinel and loses Saboteur for this phase'); });
E('JTL_078', c => { const t = pick(c, 'Defeat a non-leader Vehicle unit', all().filter(u => nonLeader(u) && isVehicle(u)), { hint: 'foe' }); if (t !== null) defeat(t); });
E('JTL_079', c => { const t = pick(c, 'Give a unit -5/-5 for this phase', all(), { hint: 'foe' }); if (t !== null) stFx(t, -5, -5); });
E('JTL_080', () => defeatAll(all().filter(u => !isUpgraded(u))));

// ---------------------------------------------------------------------------------------------
// Command
// ---------------------------------------------------------------------------------------------
A.JTL_081 = { stat: (s, u) => (u === s && units(ctrlOf(s)).some(isToken) ? { kw: { raid: 1 } } : null) };
A.JTL_082 = { played: c => tieFighters(c.p, 1) };
A.JTL_083 = {
  played: c => {
    const hs = all().filter(h => (hasTrait(h, 'Fighter') || hasTrait(h, 'Transport')) && pilotsOn(h).length === 0);
    if (!isUnit(c.me) || !hs.length || !canPay(c.p, 3) || !yn(c.p, 'Pantoran Starship Thief: pay 3 to attach it to a Fighter or Transport without a Pilot and take control of that unit?')) return;
    pay(c.p, 3);
    const h = pick(c, 'Attach Pantoran Starship Thief to', hs, { hint: 'foe' }); if (h === null) return;
    attach(c.me, h, c.p, { moved: true });
    takeControl(h, ownerOf(c.me));
  },
  pilot: { onDetach: c => { const h = c.ev.host; if (isUnit(h) && ctrlOf(h) !== ownerOf(h)) takeControl(h, ownerOf(h)); } },
};
A.JTL_084 = { pilot: { played: c => tieFighters(c.p, 1) } };
A.JTL_085 = { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) && space(u) ? { p: 1, h: 1 } : null) };
A.JTL_086 = { pilot: { played: c => { const t = pick(c, 'You may give an Experience token to another unit', all().filter(u => u !== c.ev.host), { may: true, hint: 'ally' }); if (t !== null) giveExp(t); } } };
const ambushTie = c => tieFighters(c.p, 1);
A.JTL_087 = { played: ambushTie, defeated: ambushTie };
const phasma = c => { const t = pick(c, 'You may give another First Order unit +2/+2 for this phase', all().filter(u => u !== c.me && hasTrait(u, 'First Order')), { may: true, hint: 'ally' }); if (t !== null) stFx(t, 2, 2); };
A.JTL_088 = { played: phasma, attack: phasma };
const invisibleHand = c => {
  if (!yn(c.p, 'The Invisible Hand: search the top 8 cards of your deck for a Droid unit?')) return;
  const [d] = searchTop(c.p, 8, u => data(u).t === 'unit' && hasTrait(u, 'Droid'), 1);
  if (d !== undefined && costOfCard(d) <= 2 && canPlay(c.p, d, { free: true }) && yn(c.p, `Play ${nameOf(d)} for free?`)) playCard(c.p, d, { free: true });
};
A.JTL_089 = { played: invisibleHand, completes: invisibleHand };
const executor = c => tieFighters(c.p, 3);
A.JTL_090 = { played: executor, attack: executor, defeated: executor };
E('JTL_091', c => {
  const f = pick(c, 'Defeat a friendly unit', mine(c), { hint: 'sac' }); if (f !== null) defeat(f);
  const t = pick(c, 'You may give 2 Experience tokens to a unit', all(), { may: true, hint: 'ally' }); if (t !== null) giveExp(t, 2);
});
E('JTL_092', c => { for (const t of tieFighters(c.p, 8, { ready: true })) addFx({ k: 'noBaseAtk', u: t, until: 'phase' }); say('They can\'t attack bases for this phase'); });
A.JTL_093 = {
  stat: (s, u) => (u === s ? { p: pilotCount(ctrlOf(s), s) } : null),
  pilot: { stat: onHost((s) => ({ p: pilotCount(ctrlOf(s), s) })) },
};
A.JTL_094 = { pilot: { wouldDefeat: c => { if (!yn(c.p, 'Luke Skywalker: move him to the ground arena as a unit (exhausted) instead of being defeated?')) return false; pilotToArena(c.me, 'ground'); return true; } } };
A.JTL_096 = { played: c => {
  if (!isUnit(c.me) || !canPay(c.p, 2) || !yn(c.p, 'Blue Leader: pay 2 to move it to the ground arena and give it 2 Experience tokens?')) return;
  pay(c.p, 2); moveArena(c.me, 'ground'); giveExp(c.me, 2);
} };
A.JTL_097 = { played: c => mayAttack(c, 'Attack with a Pilot unit or a unit with a Pilot on it (+1/+0, Restore 1)', { filter: u => hasTrait(u, 'Pilot') || pilotsOn(u).length > 0, p: 1, kw: { restore: 1 } }) };
const snap = c => { addFx({ k: 'cost', p: c.p, n: -1, req: { trait: 'Resistance' }, once: 1, until: 'phase' }); say('The next Resistance card played this phase costs 1 less'); };
A.JTL_098 = { played: snap, attack: snap, pilot: { played: c => searchTop(c.p, 5, u => hasTrait(u, 'Resistance'), 1) } };
A.JTL_099 = { played: c => xWings(c.p, 1) };
A.JTL_100 = {
  played: c => {
    xWings(c.p, 1);
    if (!isUnit(c.me)) return;
    const hs = mine(c).filter(h => h !== c.me && vehicleNoPilot(h));
    const h = pick(c, 'You may attach Poe Dameron as an upgrade to a friendly Vehicle without a Pilot', hs, { may: true, hint: 'ally' });
    if (h !== null) attach(c.me, h, c.p, { moved: true });
  },
  pilot: {},
};
A.JTL_101 = {
  costSelf: (u, p) => -pilotCount(p),
  when: [{ ev: 'attached', if: c => c.ev.host === c.me && c.ev.pilot, run: c => xWings(c.p, 1) }],
};
A.JTL_102 = { played: c => { const n = spaceOf(c.p).length; const t = pick(c, `You may deal ${n} damage to a unit`, all(), { may: true, hint: 'foe' }); if (t !== null) damage(t, n); } };
A.JTL_103 = { immune: true, pilot: { immune: true } };
A.JTL_104 = {
  stat: (s, u) => {
    if (u !== s) return null;
    const p = ctrlOf(s);
    const res = units(p).some(x => x !== s && hasTrait(x, 'Resistance')) || upsOf(p).some(x => hasTrait(x, 'Resistance')) || leadersHome(p).some(l => hasTrait(l, 'Resistance'));
    return res ? { kw: { sentinel: true } } : null;
  },
  defeated: c => { const n = c.ev.lki ? c.ev.lki.p : 0; const t = pick(c, `Deal ${n} damage to an enemy unit`, foes(c), { hint: 'foe' }); if (t !== null) damage(t, n); },
};
A.JTL_105 = { halfCosts: true };
E('JTL_106', c => { const n = new Set(mine(c).map(nameOf)).size; for (const u of mine(c)) stFx(u, n, n); });
A.JTL_107 = { stat: (s, u) => (u === s && units(ctrlOf(s)).some(isVehicle) ? { kw: { sentinel: true } } : null) };
A.JTL_108 = { pilot: {} };
A.JTL_109 = { pilot: { stat: onHost({ kw: { sentinel: true } }, s => units(ctrlOf(s)).some(ground) && units(ctrlOf(s)).some(space)) } };
A.JTL_111 = { when: [{ ev: 'drew', if: c => c.ev.p !== c.p && G().phase === 'action', may: 'give an Experience token to a unit', run: c => { const t = pick(c, 'Give an Experience token to a unit', all(), { hint: 'ally' }); if (t !== null) giveExp(t); } }] };
A.JTL_113 = A.SOR_113;   // Homestead Militia: a reprint
A.JTL_115 = { stat: (s, u) => { if (u !== s) return null; const n = spaceOf(ctrlOf(s)).filter(x => x !== s).length; return { p: n, h: n }; } };
A.JTL_116 = { played: c => indirectTo(c, mine(c).filter(isVehicle).length) };
const draven = c => xWings(c.p, 1);
A.JTL_117 = { played: draven, attack: draven };
A.JTL_119 = { played: c => { const top = topCards(c.p, 1)[0]; if (top === undefined || !yn(c.p, 'Resupply Carrier: put the top card of your deck into play as a resource?')) return; addResource(c.p, top); say(`${seatName(c.p)} puts the top card of their deck into play as a resource`); } };
A.JTL_120 = { grant: { combat: c => { if (c.ev.tUnit && c.ev.toUnit && isUnit(c.ev.t)) defeat(c.ev.t); } } };
E('JTL_121', c => {
  const t = pick(c, 'Play a Vehicle unit from your discard pile (paying its cost)', P(c.p).disc.filter(u => data(u).t === 'unit' && hasTrait(u, 'Vehicle') && canPlay(c.p, u)), { hint: 'best' }); if (t === null) return;
  playCard(c.p, t); if (isUnit(t)) damage(t, 1);
});
E('JTL_122', c => { const ch = pickMany(c.p, 'Exhaust a friendly space unit (an X-Wing token for each)', spaceOf(c.p).filter(u => !card(u).x), 2, { hint: 'ally' }); for (const u of ch) exhaust(u); if (ch.length) xWings(c.p, ch.length); });
E('JTL_123', c => { attackWith(c.p, { any: true, noBase: true, prompt: 'Attack with a unit, even if exhausted (not a base)' }); });
E('JTL_124', c => { if (attackWith(c.p, { filter: space, prompt: 'Attack with a space unit' })) attackWith(c.p, { filter: ground, p: 2, prompt: 'Attack with a ground unit (+2/+0)' }); });
E('JTL_125', c => {
  const fewer = opps(c).filter(q => spaceOf(c.p).length > spaceOf(q).length); if (!fewer.length) return;
  const q = pickOpp(c, 'Air Superiority: which opponent (you control more space units than they do)?', { hint: 'foe', filter: x => fewer.includes(x) });
  const t = pick(c, 'Deal 4 damage to a ground unit that opponent controls', units(q).filter(ground), { hint: 'foe' }); if (t !== null) damage(t, 4); });
E('JTL_126', c => {
  const ups = all().flatMap(u => card(u).ups).filter(up => hasTrait(up, 'Pilot') && ['unit', 'leader'].includes(CARDS[card(up).id].t));
  const up = pick(c, 'Detach a Pilot upgrade: it moves to the ground arena as a unit, exhausted', ups, { hint: 'foe' });
  if (up !== null) pilotToArena(up, 'ground');
  draw(c.p, 1);
});
E('JTL_127', c => {
  const f = pick(c, 'Defeat a friendly space unit', spaceOf(c.p), { hint: 'sac' }); if (f === null) return;
  const pw = power(f); defeat(f);
  const e = pick(c, `Deal ${pw} damage to an enemy space unit`, opps(c).flatMap(spaceOf), { hint: 'foe' }); if (e === null) return;
  const q = ctrlOf(e), before = power(e);
  damage(e, pw);
  indirect(c.p, q, isUnit(e) ? power(e) : before);
});
A.JTL_128 = A.SOR_125;   // Prepare for Takeoff: a reprint
E('JTL_129', c => {
  const t = pick(c, 'Choose a unit: each friendly Vehicle unit in its arena deals damage equal to its power to it', all(), { hint: 'foe' }); if (t === null) return;
  const hits = mine(c).filter(u => isVehicle(u) && arenaOf(u) === arenaOf(t)).map(u => [u, power(u)]);
  for (const [u, n] of hits) damage(t, n, { defer: true, src: u });
  sweep();
});
E('JTL_130', c => { const n = Math.floor(resources(pickOpp(c, 'Timely Reinforcements: choose an opponent (an X-Wing for every 2 resources they control)')) / 2); for (const x of xWings(c.p, n)) kwFx(x, { sentinel: true }); if (n) say('They gain Sentinel for this phase'); });
E('JTL_131', c => {
  if (!spaceOf(c.p).length) return;
  const a = choose(c.p, 'Turbolaser Salvo: choose an arena', [['ground', 'Ground'], ['space', 'Space']]).slice(1);
  const f = pick(c, `A friendly space unit deals damage equal to its power to each enemy unit in the ${a} arena`, spaceOf(c.p), { hint: 'ally' }); if (f === null) return;
  const n = power(f);
  for (const u of foes(c).filter(x => arenaOf(x) === a)) damage(u, n, { defer: true, src: f });
  sweep();
});

// ---------------------------------------------------------------------------------------------
// Aggression
// ---------------------------------------------------------------------------------------------
const fos = c => indirectTo(c, 1);
A.JTL_132 = { attack: fos, defeated: fos };
A.JTL_133 = {
  when: [{ ev: 'indirectToUnit', if: c => isUnit(c.ev.u) && upgradesOn(c.ev.u).some(it => it.k !== 'up' || !isUnique(it.up)), may: 'defeat a non-unique upgrade on the unit dealt indirect damage', run: c => {
    const items = upgradesOn(c.ev.u).filter(it => it.k !== 'up' || !isUnique(it.up));
    const v = ask1(c.p, `Defeat a non-unique upgrade on ${nameOf(c.ev.u)}`, items.map((it, i) => ({ v: `d${i}`, u: c.ev.u, label: it.label })), { hint: 'foe' });
    if (v !== null) defeatUpgrade(items[Number(v.slice(1))]);
  } }],
  attack: c => { if (hasInitiative(c.p)) indirectTo(c, 2); },
};
A.JTL_134 = {
  stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) && hasTrait(u, 'First Order') ? { kw: { raid: 1 } } : null),
  action: [{ label: 'If you played a First Order card this phase, draw a card', cost: { exh: 1 }, run: c => { if (foPlayed(c)) draw(c.p, 1); } }],
};
A.JTL_135 = { played: c => { if (mostFoeSpace(c.p) > spaceOf(c.p).length) ready(c.me); } };
const vonregBusy = new Set();
A.JTL_137 = { stat: (s, u) => {
  if (u !== s || vonregBusy.has(s)) return null;
  vonregBusy.add(s); let pw; try { pw = power(s); } finally { vonregBusy.delete(s); }
  const kw = {}; if (pw >= 4) kw.overwhelm = true; if (pw >= 6) kw.raid = 1;
  return { kw };
} };
A.JTL_138 = { costSelf: (u, p) => (ph().indirect && ph().indirect[p] > 0 ? -1 : 0) };
A.JTL_139 = { pilot: { grant: { attack: c => indirectTo(c, hasTrait(c.me, 'Underworld') ? 3 : 2) } } };
A.JTL_140 = { played: c => { for (const u of pickMany(c.p, 'Deal 1 damage to a unit', all(), 3, { hint: 'foe' })) damage(u, 1, { defer: true }); sweep(); } };
const ig88 = p => opponents(p).some(q => units(q).some(isDamaged));
A.JTL_141 = { stat: (s, u) => (u === s && ig88(ctrlOf(s)) ? { p: 3 } : null), pilot: { stat: onHost({ p: 3 }, s => ig88(ctrlOf(s))) } };
A.JTL_142 = { pilot: { grant: { attack: c => {
  const t = pick(c, 'You may deal 1 damage to a unit', all(), { may: true, hint: 'foe' }); if (t === null) return;
  if (!damage(t, 1) || isUnit(t)) return;
  const x = pickUnitOrBase(c.p, 'You may deal 1 damage to a unit or base', all(), { may: true, hint: 'foe' }); if (x !== null) hitAny(x, 1, c.p);
} } } };
A.JTL_143 = { assignIndirect: true, played: c => { for (const q of opps(c)) indirect(c.p, q, 4); } };
E('JTL_144', c => { const t = pick(c, 'Deal damage equal to 1 less than its remaining HP to a non-leader unit', all().filter(nonLeader), { hint: 'foe' }); if (t !== null) damage(t, remaining(t) - 1); });
A.JTL_145 = { pilot: { played: c => {
  if (!canPay(c.p, 2) || !all().some(u => hasTrait(u, 'Resistance')) || !yn(c.p, 'BB-8: pay 2 to ready a Resistance unit?')) return;
  pay(c.p, 2);
  const t = pick(c, 'Ready a Resistance unit', all().filter(u => hasTrait(u, 'Resistance')), { hint: 'ally' }); if (t !== null) ready(t);
} } };
A.JTL_146 = { action: [{ label: 'Attack with a Fighter unit (+2/+0)', cost: { exh: 1 }, run: c => attackWith(c.p, { filter: u => hasTrait(u, 'Fighter'), p: 2, prompt: 'Attack with a Fighter unit (+2/+0)' }) }] };
A.JTL_147 = {
  stat: (s, u) => (u === s && isUpgraded(s) ? { p: 1 } : null),
  attack: c => { if (!controlsAny(c.p, 'Poe Dameron')) return; const t = pick(c, 'You may deal 1 damage to a unit', all(), { may: true, hint: 'foe' }); if (t !== null) damage(t, 1); },
};
A.JTL_148 = { pilot: { played: c => {
  const items = all().flatMap(upgradesOn).filter(it => it.k === 'up' && costOfCard(it.up) <= 2);
  const v = ask1(c.p, 'You may defeat an upgrade that costs 2 or less', items.map((it, i) => ({ v: `d${i}`, u: it.u, label: `${nameOf(it.u)}: ${it.label}` })), { may: true, hint: 'foe' });
  if (v !== null) defeatUpgrade(items[Number(v.slice(1))]);
} } };
A.JTL_149 = { attack: c => indirect(c.p, defender(c), 3) };
A.JTL_150 = { pilot: { stat: onHost((s, u) => ({ h: hasTrait(u, 'Transport') ? 1 : 0, kw: { ...(hasTrait(u, 'Fighter') ? { overwhelm: true } : {}), ...(hasTrait(u, 'Speeder') ? { grit: true } : {}) } })) } };
A.JTL_151 = { attack: c => { const t = pick(c, 'You may deal 2 damage to a damaged unit', all().filter(isDamaged), { may: true, hint: 'foe' }); if (t !== null) damage(t, 2); } };
A.JTL_152 = { attack: c => { const r = indirect(c.p, defender(c), power(c.me)); if (r.base > 0) draw(c.p, 1); } };
A.JTL_153 = { played: c => { const n = P(c.p).hand.length; const t = pick(c, `You may deal ${n} damage to a unit`, all(), { may: true, hint: 'foe' }); if (t !== null) damage(t, n); } };
const profundity = c => {
  const q = pickPlayer(c.p, 'Choose a player: they discard a card from their hand', { hint: 'opp' }); if (q === null) return;
  const d1 = pickUnit(q, 'Discard a card from your hand', P(q).hand, { hint: 'worst' }); if (d1 !== null) discardFromHand(q, d1);
  if (P(q).hand.length > P(c.p).hand.length) { const d2 = pickUnit(q, 'Discard another card from your hand', P(q).hand, { hint: 'worst' }); if (d2 !== null) discardFromHand(q, d2); }
};
A.JTL_154 = { played: profundity, defeated: profundity };
E('JTL_155', c => { tieFighters(pickOpp(c, 'They Hate That Ship: which opponent creates 2 TIE Fighter tokens?'), 2, { ready: true }); playFromHand(c.p, { filter: u => data(u).t === 'unit' && hasTrait(u, 'Vehicle'), reduce: 3, prompt: 'Play a Vehicle unit (it costs 3 less)' }); });
GRANTS.jtlTrenchRun = c => {
  const q = defender(c), d = discardTop(q, 2);
  say(`Trench Run discards ${d.map(nameOf).join(', ') || 'nothing'} from ${seatName(q)}'s deck`);
  if (d.length === 2) damage(c.me, Math.abs(costOfCard(d[0]) - costOfCard(d[1])), { unprev: true });
};
E('JTL_156', c => { attackWith(c.p, { filter: u => hasTrait(u, 'Fighter'), p: 4, grant: { attack: 'jtlTrenchRun' }, prompt: 'Attack with a Fighter unit (+4/+0)' }); });
A.JTL_157 = { attack: c => { if (card(c.me).rf === G().round) return; card(c.me).rf = G().round; ready(c.me); say('Relentless Firespray readies'); } };
A.JTL_158 = { played: c => { if (!mine(c).some(u => u !== c.me && hasTrait(u, 'Fighter'))) damage(c.me, 1); } };
A.JTL_159 = { pilot: {} };
A.JTL_160 = { attack: c => { const t = pick(c, 'You may give a ground unit +2/+0 for this phase', all().filter(ground), { may: true, hint: 'ally' }); if (t !== null) stFx(t, 2, 0); } };
A.JTL_161 = { stat: (s, u) => (ctrlOf(u) === ctrlOf(s) && isVehicle(u) ? { p: 1, kw: { overwhelm: true } } : null) };
A.JTL_162 = { defeated: c => indirectTo(c, 3) };
A.JTL_163 = { costSelf: () => -all().filter(u => ground(u) && isDamaged(u)).length };
A.JTL_164 = { played: c => { const top = topCards(c.p, 1)[0]; if (top === undefined || !opps(c).some(q => resources(q) > resources(c.p)) || !yn(c.p, 'Cham Syndulla: put the top card of your deck into play as a resource?')) return; addResource(c.p, top); say(`${seatName(c.p)} puts the top card of their deck into play as a resource`); } };
A.JTL_165 = { indirectPlus: 1 };
A.JTL_168 = { attack: c => { const it = pickUpgrade(c.p, 'You may defeat an upgrade', all(), { may: true, hint: 'foe' }); if (it) defeatUpgrade(it); } };
A.JTL_169 = { when: [{ ev: 'unitDefeated', if: c => c.ev.ctrl === c.p && c.ev.wd && c.ev.wd.length > 0, run: c => { for (const w of c.ev.wd) if (yn(c.p, `Shadow Caster: use ${CARDS[c.ev.id] ? CARDS[c.ev.id].n : 'its'}'s When Defeated ability again?`, { src: c.me })) useWhenDefeated(c.ev.u, w.fn, c.p, c.ev); } }] };   // each When Defeated is its own optional use (Forceteki ShadowCaster)
A.JTL_170 = {
  stat: (s, u) => (u === s ? { p: all().filter(isDamaged).length } : null),
  played: c => { for (const u of pickMany(c.p, 'Deal 1 damage to a unit', all(), 99, { hint: 'foe' })) damage(u, 1, { defer: true }); sweep(); },
};
A.JTL_171 = { assignIndirectBy: true };
A.JTL_172 = { grant: { attack: c => { for (const u of pickMany(c.p, 'Deal 1 damage to a unit in this arena', all().filter(x => arenaOf(x) === arenaOf(c.me)), 2, { hint: 'foe' })) damage(u, 1, { defer: true }); sweep(); } } };
E('JTL_173', c => {
  const f = pick(c, 'Choose a friendly unit', mine(c).filter(u => foes(c).some(e => arenaOf(e) === arenaOf(u))), { hint: 'sac' }); if (f === null) return;
  const e = pick(c, 'Choose an enemy unit in the same arena', foes(c).filter(x => arenaOf(x) === arenaOf(f)), { hint: 'foe' }); if (e === null) return;
  damage(f, 3, { defer: true }); damage(e, 3, { defer: true }); sweep();
});
E('JTL_174', c => {
  const f = pick(c, 'Choose a friendly unit', mine(c), { hint: 'ally' }); if (f === null) return;
  const n = Math.min(selfItems(f, 'attack', {}).length, foes(c).length);
  if (n) for (const u of pickMany(c.p, 'Deal 2 damage to a different enemy unit', foes(c), n, { min: n, hint: 'foe' })) damage(u, 2, { defer: true });
  sweep();
  if (isUnit(f) && canAttack(f)) attackWith(c.p, { filter: u => u === f, prompt: `Attack with ${nameOf(f)}` });
});
E('JTL_175', c => {
  const items = all().flatMap(upgradesOn).filter(it => it.k !== 'up' || CARDS[card(it.up).id].t !== 'leader');
  const v = ask1(c.p, 'Defeat a non-leader upgrade', items.map((it, i) => ({ v: `d${i}`, u: it.u, label: `${nameOf(it.u)}: ${it.label}` })), { hint: 'foe' });
  if (v === null) return;
  const it = items[Number(v.slice(1))];
  const before = upgradesOn(it.u).length;
  defeatUpgrade(it);
  if (isUnit(it.u) && upgradesOn(it.u).length < before) damage(it.u, 1);
});
E('JTL_176', c => {
  const t = pick(c, 'Deal 3 damage to a space unit', all().filter(space), { hint: 'foe' }); if (t === null) return;
  damage(t, 3);
  if (isUnit(t)) return;
  const b = pickUnitOrBase(c.p, 'You may deal 2 damage to a base', [], { may: true, hint: 'foe' }); if (b !== null) hitAny(b, 2, c.p);
});
GRANTS.jtlStayOnTarget = c => { if (c.ev.toBase) draw(c.p, 1); };
E('JTL_177', c => { attackWith(c.p, { filter: isVehicle, p: 2, grant: { combat: 'jtlStayOnTarget' }, prompt: 'Attack with a Vehicle unit (+2/+0; draw a card when it damages a base)' }); });
E('JTL_178', c => {
  if (G().claimed) { say('The initiative has been taken this phase'); return; }
  const e = pick(c, 'You may ready an enemy unit (then ready a friendly unit in its arena)', foes(c).filter(u => card(u).x), { may: true, hint: 'foe' }); if (e === null) return;
  ready(e);
  const f = pick(c, 'Ready a friendly unit in the same arena', mine(c).filter(u => arenaOf(u) === arenaOf(e)), { hint: 'ally' }); if (f !== null) ready(f);
});
E('JTL_179', c => { const t = pick(c, 'Ready a Fighter or Transport unit with 6 or less power', all().filter(u => (hasTrait(u, 'Fighter') || hasTrait(u, 'Transport')) && power(u) <= 6), { hint: 'ally' }); if (t !== null) ready(t); });
E('JTL_180', c => { const t = pick(c, 'Defeat all Shield tokens on a unit and deal 3 damage to it', all(), { hint: 'foe' }); if (t === null) return; if (card(t).sh) { card(t).sh = 0; card(t).jsh = 0; say(`${nameOf(t)}'s Shield tokens are defeated`); } damage(t, 3); });
E('JTL_181', c => indirectTo(c, mine(c).some(u => hasTrait(u, 'Capital Ship')) ? 12 : 8));

// ---------------------------------------------------------------------------------------------
// Cunning
// ---------------------------------------------------------------------------------------------
A.JTL_182 = { noReadyIf: u => power(u) < 4 };
A.JTL_183 = { defeated: c => indirectTo(c, 2) };
A.JTL_185 = { stat: (s, u) => { const a = atkNow(); return u === s && a && a.u === s && a.t !== 'base' && isUnit(a.t) && card(a.t).x && card(a.t).ent !== G().round ? { kw: { first: true } } : null; } };
A.JTL_186 = { attack: c => { if (ph().played[c.p].some(u => hasTrait(u, 'Bounty Hunter') || hasTrait(u, 'Pilot')) && yn(c.p, 'Mist Hunter: draw a card?')) draw(c.p, 1); } };
const bossk = c => { const t = c.ev.t; if (t === 'base' || !isUnit(t)) return; exhaust(t); damage(t, 1); };
A.JTL_187 = { attack: bossk, pilot: { grant: { attack: bossk } } };
A.JTL_188 = { combat: c => { if (!c.ev.toBase) return; const q = defender(c); addFx({ k: 'cost', p: q, n: 1, req: { unit: true }, until: 'phase' }); say(`Each unit ${seatName(q)} plays this phase costs 1 more`); } };
A.JTL_189 = { pilot: { played: c => { const n = hasTrait(c.ev.host, 'Transport') ? 2 : 1; const t = pick(c, `You may deal ${n} damage to a unit`, all(), { may: true, hint: 'foe' }); if (t !== null) damage(t, n); } } };
A.JTL_191 = {
  costSelf: (u, p) => (units(p).some(x => isUnique(x) && hasTrait(x, 'Separatist')) || upsOf(p).some(x => isUnique(x) && hasTrait(x, 'Separatist')) || leadersHome(p).some(l => isUnique(l) && hasTrait(l, 'Separatist')) ? -1 : 0),
  when: [{ ev: 'leaderDeployed', if: c => c.ev.p === c.p, may: 'return a non-leader unit that costs 3 or less to its owner\'s hand', run: c => { const t = pick(c, 'Return a non-leader unit that costs 3 or less to its owner\'s hand', all().filter(u => nonLeader(u) && costOfCard(u) <= 3), { hint: 'foe' }); if (t !== null) bounce(t); } }],
};
A.JTL_192 = { when: [{ ev: 'readied', if: c => c.ev.u === host(c.me), run: c => {
  const h = c.ev.u, q = ctrlOf(h);
  if (canPay(q, 2) && yn(q, `In Debt to Crimson Dawn: pay 2 to keep ${nameOf(h)} ready (or it is exhausted)?`, { yes: 'Pay 2', no: 'Exhaust it' })) pay(q, 2);
  else { exhaust(h); say(`${nameOf(h)} is exhausted (In Debt to Crimson Dawn)`); }
} }] };
E('JTL_193', c => { attackWith(c.p, { filter: isVehicle, noDmg: true, prompt: 'Attack with a Vehicle unit (all damage to it is prevented)' }); });
E('JTL_194', c => {
  const t = pick(c, 'Exhaust a unit and give it -2/-0 for this phase', all(), { hint: 'foe' }); if (t === null) return;
  exhaust(t); stFx(t, -2, 0);
  if (isUnit(t) && !isLeader(t) && power(t) === 0 && yn(c.p, `Return ${nameOf(t)} to its owner's hand?`)) bounce(t);
});
E('JTL_195', c => {
  const t = pick(c, 'Exhaust an enemy unit', foes(c), { hint: 'foe' }); if (t === null || card(t).x) return;
  exhaust(t);
  const f = pick(c, 'Ready a friendly unit in the same arena with power equal to or less than it', mine(c).filter(u => arenaOf(u) === arenaOf(t) && power(u) <= power(t)), { hint: 'ally' }); if (f !== null) ready(f);
});
A.JTL_196 = { pilot: {} };
A.JTL_197 = { pilot: { when: [{ ev: 'attackEnds', if: c => c.ev.u === host(c.me) && isUnit(c.ev.u), may: 'return Anakin Skywalker to your hand', run: c => { if (host(c.me) !== undefined) { detach(c.me, 'hand'); say('Anakin Skywalker returns to hand'); } } }] } };
A.JTL_198 = { when: [{ ev: 'regroupStart', run: c => damage(c.me, 1) }] };
A.JTL_199 = { played: c => { if (foes(c).filter(u => card(u).x).length < 3) return; const t = pick(c, 'Give a Shield token to a unit', all(), { hint: 'ally' }); if (t !== null) giveShield(t); } };
A.JTL_200 = { attack: c => { const [d] = discardTop(c.p, 1); if (d === undefined) return; say(`${seatName(c.p)} discards ${nameOf(d)} from their deck`); if (!odd(costOfCard(d))) return; const t = pick(c, 'You may give an Experience token to another unit', all().filter(u => u !== c.me), { may: true, hint: 'ally' }); if (t !== null) giveExp(t); } };
A.JTL_201 = { played: c => {
  const q = pickOpp(c, 'Ahsoka Tano: which opponent discards a card?'); const d = pickUnit(q, 'Ahsoka Tano: discard a card from your hand', P(q).hand, { hint: 'worst' }); if (d === null) return;
  discardFromHand(q, d);
  if (data(d).t !== 'unit') return;
  const t = pick(c, 'You may exhaust a unit', all(), { may: true, hint: 'foe' }); if (t !== null) exhaust(t);
} };
A.JTL_202 = { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.t === 'upgrade' && c.ev.host === c.me && canAttack(c.me), may: 'attack with Black Squadron Scout Wing (+1/+0)', run: c => attackWith(c.p, { filter: u => u === c.me, p: 1 }) }] };
A.JTL_203 = { pilot: { played: c => { const h = c.ev.host; mayAttack(c, `Attack with ${nameOf(h)}${nameOf(h) === 'Millennium Falcon' ? ' (it deals its combat damage first)' : ''}`, { filter: u => u === h, first: nameOf(h) === 'Millennium Falcon' || undefined }); } } };
A.JTL_204 = { costSelf: (u, p) => (mostFoeSpace(p) >= 3 ? -3 : 0) };
E('JTL_205', c => {
  const t = pick(c, 'Put another card in a discard pile on the bottom of its owner\'s deck', players().flatMap(q => P(q).disc).filter(u => u !== c.me), { hint: 'foe' }); if (t === null) return;
  moveTo(t, 'deckBottom'); say(`${nameOf(t)} goes to the bottom of ${seatName(ownerOf(t))}'s deck`); xWings(c.p, 1);
});
E('JTL_206', c => { const t = pick(c, 'Ready a Vehicle unit (it can\'t attack bases this phase)', all().filter(isVehicle), { hint: 'ally' }); if (t === null) return; ready(t); addFx({ k: 'noBaseAtk', u: t, until: 'phase' }); });
E('JTL_207', c => { const q = pickOpp(c, 'Jam Communications: look at which opponent\'s hand?'); peek(c.p, P(q).hand.slice()); const t = pickUnit(c.p, `${seatName(q)}'s hand: discard an event`, P(q).hand.filter(u => data(u).t === 'event'), { hint: 'foe' }); if (t !== null) discardFromHand(q, t); });
E('JTL_208', c => {
  const d = [...discardTop(pickOpp(c, 'Never Tell Me the Odds: discard 3 cards from which opponent\'s deck?'), 3), ...discardTop(c.p, 3)];
  say(`Discarded: ${d.map(u => `${nameOf(u)} (${costOfCard(u)})`).join(', ') || 'nothing'}`);
  const n = d.filter(u => odd(costOfCard(u))).length;
  const t = pick(c, `Deal ${n} damage to a unit`, all(), { hint: 'foe' }); if (t !== null) damage(t, n);
});
E('JTL_209', c => { if (mostFoeSpace(c.p) <= spaceOf(c.p).length) return; for (const u of spaceOf(c.p)) ready(u); say('Each friendly space unit readies'); });
A.JTL_210 = {
  played: c => { for (const u of pickMany(c.p, 'Exhaust a ground unit', all().filter(ground), 2, { hint: 'foe' })) exhaust(u); },
  pilot: { played: c => { const t = pick(c, 'Exhaust an enemy unit in this arena', foes(c).filter(u => arenaOf(u) === arenaOf(c.ev.host)), { hint: 'foe' }); if (t !== null) exhaust(t); } },
};
A.JTL_211 = { pilot: { stat: onHost({ kw: { raid: 1 } }) } };
A.JTL_213 = { played: c => { if (!isUnit(c.me)) return; const h = pick(c, 'You may attach Sidon Ithano as an upgrade to an enemy Vehicle without a Pilot', foes(c).filter(vehicleNoPilot), { may: true, hint: 'foe' }); if (h !== null) attach(c.me, h, c.p, { moved: true }); } };
A.JTL_215 = { pilot: { played: c => { const d = discardTop(c.p, 2); say(`${seatName(c.p)} discards ${d.map(nameOf).join(', ') || 'nothing'} from their deck`); for (const u of d.filter(x => odd(costOfCard(x)))) { moveTo(u, 'hand'); say(`${nameOf(u)} returns to ${seatName(c.p)}'s hand`); } } } };
A.JTL_216 = { when: [{ ev: 'regroupStart', run: c => defeat(c.me) }] };
A.JTL_217 = { played: c => { if (!spaceOf(c.p).some(u => u !== c.me)) return; const t = pick(c, 'You may exhaust a unit', all(), { may: true, hint: 'foe' }); if (t !== null) exhaust(t); } };
A.JTL_218 = { played: c => { const r = indirectTo(c, 3); if (r.base > 0) ready(c.me); } };
const rafa = c => {
  const f = pick(c, 'Deal 1 damage to a friendly unit', mine(c), { hint: 'sac' }); if (f !== null) damage(f, 1);
  const r = P(c.p).res.find(u => card(u).x); if (r !== undefined) { ready(r); say(`${seatName(c.p)} readies a resource`); }
};
A.JTL_219 = { played: rafa, attack: rafa };
A.JTL_220 = { defeated: c => { const t = pick(c, 'You may return a non-leader unit with 2 or less power to its owner\'s hand', all().filter(u => nonLeader(u) && power(u) <= 2), { may: true, hint: 'foe' }); if (t !== null) bounce(t); } };
A.JTL_221 = { defeated: c => { if (card(c.me).z !== 'disc') return; const q = pickOpp(c, 'Stolen AT-Hauler: choose an opponent (they may play it from the discard pile for free this phase)'); addFx({ k: 'playFromDisc', p: q, u: c.me, free: true, until: 'phase' }); say(`${seatName(q)} may play Stolen AT-Hauler from the discard pile for free this phase`); } };
A.JTL_222 = { played: c => { const r = indirectTo(c, 3); for (const u of r.units) if (isUnit(u)) exhaust(u); } };
A.JTL_223 = { when: [{ ev: 'attached', if: c => c.ev.host === c.me && c.ev.pilot, may: 'return a non-leader unit (cost 2 or less, or exhausted and cost 4 or less) to its owner\'s hand', run: c => { const t = pick(c, 'Return a non-leader unit to its owner\'s hand', all().filter(u => nonLeader(u) && (costOfCard(u) <= 2 || (card(u).x && costOfCard(u) <= 4))), { hint: 'foe' }); if (t !== null) bounce(t); } }] };
A.JTL_226 = {
  stat: (s, u) => (ctrlOf(u) !== ctrlOf(s) && !isLeader(u) && card(u).d ? { p: -card(u).d } : null),
  played: c => indirectTo(c, 5),
};
A.JTL_227 = {
  host: h => hasTrait(h, 'Capital Ship') || hasTrait(h, 'Transport'),
  grant: { attack: c => {
    const q = defender(c);
    const t = pick(c, 'You may exhaust a non-leader unit the defending player controls (then deal indirect damage equal to its power)', units(q).filter(u => nonLeader(u) && !card(u).x), { may: true, hint: 'foe' }); if (t === null) return;
    exhaust(t); indirect(c.p, q, power(t));
  } },
};
E('JTL_228', c => { if (!attackWith(c.p, { filter: space, prompt: 'Attack with a space unit' })) return; const t = pick(c, 'You may exhaust a space unit', all().filter(space), { may: true, hint: 'foe' }); if (t !== null) exhaust(t); });
E('JTL_229', c => { const t = pick(c, 'Give a unit Sentinel for this phase', all(), { hint: 'ally' }); if (t !== null) { kwFx(t, { sentinel: true }); say(`${nameOf(t)} gains Sentinel for this phase`); } });
E('JTL_230', c => { const t = pick(c, 'Deal 2 damage to a Droid or Vehicle unit and exhaust it', all().filter(u => hasTrait(u, 'Droid') || isVehicle(u)), { hint: 'foe' }); if (t === null) return; damage(t, 2); if (isUnit(t)) exhaust(t); });
E('JTL_231', c => { attackWith(c.p, { filter: isVehicle, p: 2, prompt: 'Attack with a Vehicle unit (+2/+0)' }); });
E('JTL_232', c => {
  const t = pick(c, 'Return a friendly space unit to its owner\'s hand', spaceOf(c.p), { hint: 'ally' }); if (t === null) return;
  const ups = card(t).ups.filter(up => CARDS[card(up).id].t !== 'leader');
  for (const up of pickMany(c.p, 'Also return an upgrade on it to its owner\'s hand', ups, 99, { hint: 'ally' })) { detach(up, 'hand'); say(`${nameOf(up)} returns to hand`); }
  const d = data(t);
  if (!bounce(t)) return;
  addFx({ k: 'cost', p: c.p, n: -99, may: 1, req: { copyOf: [d.n, d.sub || ''], unit: true }, once: 1, until: 'phase' });
  say(`The next time ${seatName(c.p)} plays a ${d.n} this phase, they may play it for free`);
});
E('JTL_233', c => {
  const a = pick(c, 'Return a non-leader unit (combined cost 3 or less, same arena)', all().filter(u => nonLeader(u) && costOfCard(u) <= 3), { may: true, hint: 'foe' }); if (a === null) return;
  const b = pick(c, 'You may return another non-leader unit in the same arena', all().filter(u => u !== a && nonLeader(u) && arenaOf(u) === arenaOf(a) && costOfCard(u) + costOfCard(a) <= 3), { may: true, hint: 'foe' });
  bounce(a); if (b !== null) bounce(b);
});
E('JTL_234', c => indirectTo(c, 5));
E('JTL_235', c => {
  const t = pick(c, 'Take control of a non-leader Vehicle unit that costs 6 or less without a Pilot', all().filter(u => nonLeader(u) && isVehicle(u) && costOfCard(u) <= 6 && pilotsOn(u).length === 0), { hint: 'foe' }); if (t === null) return;
  takeControl(t, c.p); ready(t);
  addFx({ k: 'bounceAtRegroup', u: t, p: c.p });
});

// ---------------------------------------------------------------------------------------------
// Villainy, Heroism and neutral
// ---------------------------------------------------------------------------------------------
A.JTL_236 = { pilot: {} };
A.JTL_237 = { attack: c => indirect(c.p, defender(c), 3) };
A.JTL_238 = { attack: c => { const n = foes(c).filter(isDamaged).length; if (n) { addFx({ k: 'st', u: c.me, p: n, h: 0, until: 'attack' }); say(`Sith Trooper gets +${n}/+0 for this attack`); } } };
A.JTL_239 = { played: c => { const t = pick(c, 'You may deal 2 damage to a damaged unit', all().filter(isDamaged), { may: true, hint: 'foe' }); if (t !== null) damage(t, 2); } };
const fettsFirespray = c => indirectTo(c, controlsAny(c.p, 'Boba Fett') ? 2 : 1);
A.JTL_240 = { played: fettsFirespray, attack: fettsFirespray };
const st149 = c => pickAndMove(c.p, 'You may take control of a token upgrade on a unit and attach it to a different unit', all().flatMap(upgradesOn).filter(it => it.k !== 'up'), all(), { may: true });
A.JTL_242 = { played: st149, defeated: st149 };
A.JTL_243 = { attack: c => tieFighters(c.p, 1) };
E('JTL_244', c => { for (const u of pickMany(c.p, 'Choose a unit: it loses all abilities for this round', all(), 3, { hint: 'foe' })) { addFx({ k: 'noAbil', u, until: 'round' }); say(`${nameOf(u)} loses all abilities for this round`); } });
A.JTL_245 = { pilotAnyway: true, pilot: { extraPilot: true } };
A.JTL_246 = { pilot: {} };
A.JTL_247 = { stat: (s, u) => (u === s && pilotsOn(s).length ? { p: 1, h: 1 } : null) };
A.JTL_248 = { played: c => damage(c.me, 3) };
A.JTL_249 = { extraPilot: true, stat: (s, u) => (u === s ? { p: pilotsOn(s).length } : null) };
A.JTL_250 = { attack: c => {
  const has = a => mine(c).some(u => (data(u).asp || []).includes(a));
  if (has('Vigilance')) { const b = pickUnitOrBase(c.p, 'Heal 2 damage from a base', [], { hint: 'heal' }); if (b !== null) healBase(Number(b.slice(1)), 2); }
  if (has('Command')) { const t = pick(c, 'Give an Experience token to a unit', all(), { hint: 'ally' }); if (t !== null) giveExp(t); }
  if (has('Aggression')) { const t = pickUnitOrBase(c.p, 'Deal 1 damage to a unit or base', all(), { hint: 'foe' }); if (t !== null) hitAny(t, 1, c.p); }
  if (has('Cunning')) {
    const v = choose(c.p, 'Sabine\'s Masterpiece', [['ex', 'Exhaust a resource'], ['rd', 'Ready a resource']]);
    const q = pickPlayer(c.p, v === 'sex' ? 'Whose resource is exhausted?' : 'Whose resource readies?', { hint: v === 'sex' ? 'opp' : 'me' });
    if (q !== null) { const r = P(q).res.find(u => (v === 'sex' ? !card(u).x : card(u).x)); if (r !== undefined) { if (v === 'sex') exhaust(r); else ready(r); say(`${seatName(q)} ${v === 'sex' ? 'exhausts' : 'readies'} a resource`); } }
  }
} };
A.JTL_252 = { played: c => xWings(c.p, 1) };
E('JTL_253', c => {
  const g = pick(c, 'You may give a ground unit +2/+2 for this phase', all().filter(ground), { may: true, hint: 'ally' }); if (g !== null) stFx(g, 2, 2);
  const s = pick(c, 'You may give a space unit +2/+2 for this phase', all().filter(space), { may: true, hint: 'ally' }); if (s !== null) stFx(s, 2, 2);
});
E('JTL_254', c => { xWings(c.p, 2); });
A.JTL_255 = { pilot: {} };
A.JTL_256 = { copies: 15, stat: (s, u) => (u === s ? { p: units(ctrlOf(s)).filter(x => x !== s && nameOf(x) === nameOf(s)).length } : null) };
A.JTL_257 = { stat: (s, u) => (u === s && units(ctrlOf(s)).some(x => x !== s && hasTrait(x, 'Fighter')) ? { kw: { raid: 2 } } : null) };
A.JTL_259 = { stat: (s, u) => { if (u !== s) return null; const a = atkNow(); return { p: a && a.u === s && a.t !== 'base' && isUnit(a.t) && space(a.t) ? -1 : 0, kw: { spaceTargets: true } }; } };
A.JTL_260 = {
  when: [{ ev: 'attackBegins', if: c => host(c.me) !== undefined && (c.ev.t === host(c.me) || c.ev.t2 === host(c.me)) && ctrlOf(c.ev.u) !== ctrlOf(host(c.me)), run: c => {
    const q = ctrlOf(c.ev.u);
    const h = pickUnit(q, 'Death Star Plans: attach it to a unit you control', units(q), { hint: 'ally' });
    if (h !== null) attach(c.me, h, q, { moved: true });
  } }],
  costMod: (s, p, u, o) => { const h = host(s); return h !== undefined && isUnit(h) && ctrlOf(h) === p && !(o && o.pilot) && data(u).t === 'unit' && !playedUnits(p).length ? -2 : 0; },
};
E('JTL_261', c => {
  if (!attackWith(c.p, { filter: space, prompt: 'Attack with a space unit (1 of 2)' })) return;
  const first = G().lastAttacker;
  attackWith(c.p, { filter: u => space(u) && u !== first, prompt: 'Attack with another space unit' });
});
E('JTL_262', c => { const t = pick(c, 'Exhaust a unit', all(), { hint: 'foe' }); if (t !== null) exhaust(t); });

export { indirectTo, playAny, moveUpgrade };
