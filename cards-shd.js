/**
 * cards-shd.js — Shadows of the Galaxy (SHD): the abilities of its cards, registered in REG.abil like cards.js (see its
 * header for the shape of an entry). The set's mechanics are in the engine: Bounty (entry.bounty, grant.bounty, lasting
 * grants), Capture and rescue, Smuggle (read from the card text; giveSmuggle), plays from the discard pile (fromDisc,
 * fx playDisc / playFromDisc) and units enemy abilities can't touch (enemyProof): core.js and rules.js.
 *
 * More entry keys used here: bounty: { label, if?(u), run(c) } (c.p collects it; c.ev.lki: the unit as it left play),
 * ignoreAsp(u, p, o) (aspect icons this card's penalty ignores), defeats(c) "when this unit attacks and defeats a unit",
 * captureInstead(c), anyAction: [...] (any player may use it), prevent(up, u, n), blank / noReady / trait (an upgrade).
 * Forceteki (server/game/cards/02_SHD) was the reference for each ruling.
 */
import {
  REG, G, card, data, nameOf, ctrlOf, ownerOf, other, P, say, isLeader, isUnit, units, hasTrait, isUnique, costOfCard, aspectsOf, hasAspect,
  power, remaining, maxHp, isDamaged, kwOf, hasKw, readyRes, hasInitiative, pickUnit, pickMany, yn, choose, num, ask1, pickPlayer,
  moveTo, shuffleDeck, draw, topCards, discardFromHand, discardTop, addResource, addFx, damage, damageBase, healBase, heal,
  giveExp, giveShield, exhaust, ready, defeat, defeatAll, bounce, takeControl, upgradesOn, sweep, arenaOf, ph, rnd, seatName, GRANTS, CARDS,
  capture, capturedBy, rescue, bountiesOf, hasBounty, collectBounty, isUpgraded, controlResource, abilOf, abilLost, isToken, printedKw,
  opponents, players,
} from './core.js';
import { attackWith, playCard, canPlay, attackTargets, pay, canPay, smuggleOpts, printedSmuggle, upgradeHosts } from './rules.js';
import {
  A, E, opp, foes, mine, all, stFx, kwFx, pick, nonLeader, ground, atkNow, hasForce, controls, peek, pickUnitOrBase, hitAny,
  searchTop, bottomRandom, playFromHand, divide, nameACard, canAttackU, host, readyResOf, opps, pickOpp, defender,
} from './cards.js';
const enemyUnits = (st, p) => opponents(st, p).flatMap(x => units(st, x));

// ---------------------------------------------------------------------------------------------
// Helpers of this set
// ---------------------------------------------------------------------------------------------
const space = (st, u) => arenaOf(st, u) === 'space';
const once = (st, c, k = 'kr') => card(st, c.me)[k] !== G(st).round;
const used = (st, c, k = 'kr') => { card(st, c.me)[k] = G(st).round; };
const enemyBounty = (st, p) => enemyUnits(st, p).some(x => hasBounty(st, x));
/** Every upgrade (card or token) on the units, as pickUpgrade items, filtered; one choice; returns the item or null. */
function pickUpg(st, p, prompt, filter, o = {}) {
  const seen = new Set(), opts = [];
  for (const h of all(st)) for (const it of upgradesOn(st, h)) if (!seen.has(it.v) && filter(it)) { seen.add(it.v); opts.push({ v: it.v, u: h, label: `${nameOf(st, h)}: ${it.label}`, it }); }
  const v = ask1(st, p, prompt, opts, o);
  return v === null ? null : opts.find(x => x.v === v).it;
}
const upCtrl = (st, it) => (it.k === 'up' ? ctrlOf(st, it.up) : ctrlOf(st, it.u));
const upCost = (st, it) => (it.k === 'up' ? costOfCard(st, it.up) : 0);
/** Remove an upgrade item: an upgrade card to its owner's discard pile (defeated) or hand; a token is gone. */
function removeUp(st, it, zone = 'disc') {
  const c = card(st, it.u);
  if (it.k === 'up') {
    c.ups = c.ups.filter(x => x !== it.up); card(st, it.up).on = undefined;
    const a = REG.abil[card(st, it.up).id];
    moveTo(st, it.up, zone);
    if (a && a.onDetach && isUnit(st, it.u)) a.onDetach(st, { me: it.up, p: ownerOf(st, it.up), ev: { host: it.u } });
    say(st, `${nameOf(st, it.up)} ${zone === 'hand' ? 'returns to its owner\'s hand' : 'is defeated'}`);
  } else if (it.k === 'ex') { c.ex--; say(st, `An Experience token on ${nameOf(st, it.u)} is ${zone === 'hand' ? 'removed' : 'defeated'}`); } else { c.sh--; if (c.jsh > c.sh) c.jsh = c.sh; say(st, `A Shield token on ${nameOf(st, it.u)} is ${zone === 'hand' ? 'removed' : 'defeated'}`); }
  sweep(st);
}
/** Move an upgrade item onto another unit h (a card may change controller: p); "when attached / unattached" abilities fire. */
function moveUp(st, it, h, p) {
  const c = card(st, it.u);
  if (it.k !== 'up') { if (it.k === 'ex') { c.ex--; card(st, h).ex++; } else { c.sh--; if (c.jsh > c.sh) c.jsh = c.sh; card(st, h).sh++; } say(st, `A token moves from ${nameOf(st, it.u)} to ${nameOf(st, h)}`); sweep(st); return; }
  const a = REG.abil[card(st, it.up).id] || {};
  c.ups = c.ups.filter(x => x !== it.up);
  if (a.onDetach && isUnit(st, it.u)) a.onDetach(st, { me: it.up, p: ctrlOf(st, it.up), ev: { host: it.u } });
  card(st, it.up).on = h; if (p !== undefined) card(st, it.up).ctrl = p;
  card(st, h).ups.push(it.up);
  say(st, `${nameOf(st, it.up)} moves to ${nameOf(st, h)}`);
  if (a.onAttach) a.onAttach(st, { me: it.up, p: ctrlOf(st, it.up), ev: { host: h } });
  sweep(st);
}
/** Heal up to n damage divided as p chooses among the cands (a function giving the live list). */
function healAmong(st, p, n, cands, prompt) {
  let left = n;
  while (left > 0) {
    const cs = cands().filter(u => card(st, u).d > 0);
    if (!cs.length) break;
    const t = pickUnit(st, p, `${prompt} (${left} left)`, cs, { may: true, hint: 'heal' });
    if (t === null) break;
    const k = num(st, p, `Heal how much from ${nameOf(st, t)}?`, 1, Math.min(left, card(st, t).d));
    heal(st, t, k); left -= k;
  }
}
/** Search the top n of p's deck for a card to play (filter, playCard options o); the rest go to the bottom at random. */
function searchPlay(st, p, n, filter, o = {}, prompt = 'Choose a card to play') {
  const top = topCards(st, p, n);
  peek(st, p, top);
  const u = pickUnit(st, p, prompt, top.filter(x => filter(x) && canPlay(st, p, x, o)), { may: true, hint: 'best' });
  bottomRandom(st, top.filter(x => x !== u));
  if (u !== null) playCard(st, p, u, o);
  return u;
}
/** A unit or a base, damaged or healed by n: 'b0' / 'b1' or a uid. */
const healAny = (st, t, n) => { if (typeof t === 'string') healBase(st, Number(t.slice(1)), n); else heal(st, t, n); };
/** "When this unit is attacked / defending" */
const defending = (st, u, a = atkNow(st)) => !!a && (a.t === u || a.t2 === u);
/** Does the unit have any keyword (printed or gained, Bounty and Smuggle count)? Boba Fett, Daimyo. */
let kwBusy = false;
function keyworded(st, u) {
  if (kwBusy) return false;
  kwBusy = true;
  try { return Object.keys(kwOf(st, u)).length > 0 || (data(st, u).kw || []).length > 0 || !!printedSmuggle(card(st, u).id) || hasBounty(st, u); } finally { kwBusy = false; }
}
/** A friendly unit captures an enemy non-leader unit (filter on the pair); returns whether one was captured. */
function captureWith(st, c, captor, filter = () => true, may = false) {
  if (captor === null || !isUnit(st, captor)) return false;
  const t = pick(st, c, `${nameOf(st, captor)} captures an enemy non-leader unit`, enemyUnits(st, ctrlOf(st, captor)).filter(u => nonLeader(st, u) && filter(u)), { may, hint: 'foe' });
  return t !== null && capture(st, captor, t);
}
const lkiOf = (st, u) => ({ u, id: card(st, u).id, ctrl: ctrlOf(st, u), own: ownerOf(st, u), unique: isUnique(st, u), n: nameOf(st, u) });
const enemyGround = (st, c) => foes(st, c).filter(x => ground(st, x));
const upgradesCount = (st, u) => card(st, u).ups.length + card(st, u).ex + card(st, u).sh;

// Granted Bounties for this phase (Jabba the Hutt, The Client): GRANTS[name] = { label, run }
GRANTS.jabba1 = { label: 'The next unit you play this phase costs 1 less', run: (st, c) => addFx(st, { k: 'cost', p: c.p, n: -1, req: { unit: true }, once: 1, until: 'phase' }) };
GRANTS.jabba2 = { label: 'The next unit you play this phase costs 2 less', run: (st, c) => addFx(st, { k: 'cost', p: c.p, n: -2, req: { unit: true }, once: 1, until: 'phase' }) };
GRANTS.client = { label: 'Heal 5 damage from a base', run: (st, c) => { const b = pickUnitOrBase(st, c.p, 'Heal 5 damage from a base', [], { hint: 'heal' }); if (b !== null) healAny(st, b, 5); } };
const grantBounty = (st, t, name) => { if (isUnit(st, t)) { addFx(st, { k: 'grant', u: t, key: 'bounty', name, until: 'phase' }); say(st, `${nameOf(st, t)} gains a Bounty for this phase`); } };
// Delayed "at the start of the regroup phase" effects (fx k 'atRegroup', name)
REG.delayed.zorii = (st, f) => { const t = pickUnit(st, f.p, 'Zorii Bliss: discard a card from your hand', P(st, f.p).hand, { hint: 'worst' }); if (t !== null) discardFromHand(st, f.p, t); };
REG.delayed.jetpack = (st, f) => { const c = card(st, f.u); if (isUnit(st, f.u) && c.jsh > 0) { c.jsh--; c.sh--; say(st, `The Jetpack's Shield token on ${nameOf(st, f.u)} is defeated`); } };

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
const garStat = (st, s, u) => (ctrlOf(st, u) === ctrlOf(st, s) && isUpgraded(st, u) ? { p: 1 } : null);
A.SHD_001 = {
  lead: { stat: garStat },
  unit: {
    stat: garStat,
    giveDefeatedSelf: true,
    giveDefeated: (st, s, u) => (ctrlOf(st, u) === ctrlOf(st, s) && isUpgraded(st, u) ? (st, c) => {
      const t = pick(st, c, 'You may return an upgrade that was attached to this unit to its owner\'s hand', (c.ev.lki.ups || []).filter(x => card(st, x).z === 'disc'), { may: true, hint: 'best' });
      if (t !== null) { moveTo(st, t, 'hand'); say(st, `${nameOf(st, t)} returns to its owner's hand`); }
    } : null),
  },
};
A.SHD_002 = {
  lead: { action: [{ label: 'Deal 2 damage to a friendly unit, then give a Shield token to it', cost: { res: 1, exh: 1 }, can: (st, c) => mine(st, c).length > 0, run: (st, c) => { const t = pick(st, c, 'Deal 2 damage to a friendly unit (then it gets a Shield token)', mine(st, c), { hint: 'sac' }); if (t === null) return; damage(st, t, 2); if (isUnit(st, t)) giveShield(st, t); } }] },
  unit: { deployed: st => {
    for (const u of all(st)) heal(st, u, card(st, u).d);
    for (const u of all(st)) damage(st, u, Math.floor(remaining(st, u) / 2), { defer: true });
    sweep(st);
  } },
};
const finn = (st, c, may) => {
  const it = pickUpg(st, c.p, 'Defeat a friendly upgrade on a unit (that unit gets a Shield token)', x => upCtrl(st, x) === c.p, { may, hint: 'sac' });
  if (!it) return;
  const h = it.u; removeUp(st, it);
  if (isUnit(st, h)) giveShield(st, h);
};
A.SHD_003 = {
  lead: { action: [{ label: 'Defeat a friendly upgrade on a unit; give a Shield token to that unit', cost: { exh: 1 }, can: (st, c) => all(st).some(h => upgradesOn(st, h).some(x => upCtrl(st, x) === c.p)), run: (st, c) => finn(st, c, false) }] },
  unit: { attack: (st, c) => finn(st, c, true) },
};
const reyExp = (st, c, may) => { const t = pick(st, c, 'Give an Experience token to a unit with 2 or less power', all(st).filter(u => power(st, u) <= 2), { may, hint: 'ally' }); if (t !== null) giveExp(st, t); };
A.SHD_004 = {
  lead: { action: [{ label: 'Give an Experience token to a unit with 2 or less power', cost: { res: 1, exh: 1 }, run: (st, c) => reyExp(st, c, false) }] },
  unit: { attack: (st, c) => reyExp(st, c, true) },
};
const hondoExp = (st, c) => { const t = pick(st, c, 'Give an Experience token to a unit', all(st), { hint: 'ally' }); if (t !== null) giveExp(st, t); };
A.SHD_005 = {
  lead: { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.smug && !card(st, c.me).x, may: 'exhaust Hondo Ohnaka to give an Experience token to a unit', run: (st, c) => { exhaust(st, c.me); hondoExp(st, c); } }] },
  unit: { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.smug, may: 'give an Experience token to a unit', run: hondoExp }] },
};
const jabbaAct = (n) => ({ label: `Choose a unit: for this phase it gains "Bounty — The next unit you play this phase costs ${n} less"`, cost: { exh: 1 }, run: (st, c) => { const t = pick(st, c, `Choose a unit: it gains a Bounty (the next unit its collector plays costs ${n} less)`, all(st), { hint: 'foe' }); if (t !== null) grantBounty(st, t, `jabba${n}`); } });
A.SHD_006 = {
  lead: { action: [jabbaAct(1)] },
  unit: {
    deployed: (st, c) => { const f = pick(st, c, 'Another friendly unit captures an enemy non-leader unit', mine(st, c).filter(u => u !== c.me), { hint: 'ally' }); captureWith(st, c, f); },
    action: [jabbaAct(2)],
  },
};
A.SHD_007 = {
  lead: { action: [{ label: 'Attack with a unit that costs 3 or less (+1/+0 if it attacks a unit)', cost: { exh: 1 }, run: (st, c) => attackWith(st, c.p, { filter: u => costOfCard(st, u) <= 3, bonusT: (u, t) => (t !== 'base' ? 1 : 0), prompt: 'Attack with a unit that costs 3 or less' }) }] },
  unit: { stat: (st, s, u) => { const a = atkNow(st); return ctrlOf(st, u) === ctrlOf(st, s) && costOfCard(st, u) <= 3 && a && a.u === u && a.t !== 'base' ? { p: 1, kw: { overwhelm: true } } : null; } },
};
const bobaGive = (st, c) => { const t = pick(st, c, 'Give a friendly unit +1/+0 for this phase', mine(st, c), { hint: 'ally' }); if (t !== null) stFx(st, t, 1, 0); };
A.SHD_008 = {
  lead: { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'unit' && isUnit(st, c.ev.u) && keyworded(st, c.ev.u) && !card(st, c.me).x, may: 'exhaust Boba Fett to give a friendly unit +1/+0 for this phase', run: (st, c) => { exhaust(st, c.me); bobaGive(st, c); } }] },
  unit: { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && keyworded(st, u) ? { p: 1 } : null) },
};
const hunter = (st, c, may) => {
  const r = pick(st, c, 'Reveal a resource you control', P(st, c.p).res, { may, hint: 'res' });
  if (r === null) return;
  say(st, `${seatName(st, c.p)} reveals ${nameOf(st, r)}`);
  if (!mine(st, c).some(u => isUnique(st, u) && nameOf(st, u) === nameOf(st, r))) return;
  moveTo(st, r, 'hand'); say(st, `${nameOf(st, r)} returns to its owner's hand`);
  const top = topCards(st, c.p, 1)[0];
  if (top !== undefined) { addResource(st, c.p, top); say(st, `${seatName(st, c.p)} puts the top card of their deck into play as a resource`); }
};
A.SHD_009 = {
  lead: { action: [{ label: 'Reveal a resource; if it shares a name with a friendly unique unit, swap it for the top card of your deck', cost: { res: 1, exh: 1 }, run: (st, c) => hunter(st, c, false) }] },
  unit: { attack: (st, c) => hunter(st, c, true) },
};
A.SHD_010 = {
  lead: { action: [{ label: 'Deal 1 damage to a unit with a Bounty (you may give it +1/+0 for this phase)', cost: { exh: 1 }, run: (st, c) => {
    const t = pick(st, c, 'Deal 1 damage to a unit with a Bounty', all(st).filter(x => hasBounty(st, x)), { hint: 'foe' }); if (t === null) return;
    damage(st, t, 1);
    if (isUnit(st, t) && yn(st, c.p, `Give ${nameOf(st, t)} +1/+0 for this phase?`)) stFx(st, t, 1, 0);
  } }] },
  unit: { when: [{ ev: 'bountyCollected', if: (st, c) => c.ev.p === c.p && once(st, c), may: 'collect that Bounty again', run: (st, c) => { used(st, c); collectBounty(st, c.p, c.ev.lki, c.ev.b, { must: true }); } }] },
};
A.SHD_011 = {
  lead: { action: [{ label: 'Give a unit +2/+0 for this phase', cost: { exh: 1, discard: 1 }, run: (st, c) => { const t = pick(st, c, 'Give a unit +2/+0 for this phase', all(st), { hint: 'ally' }); if (t !== null) stFx(st, t, 2, 0); } }] },
  unit: { stat: (st, s, u) => (u === s ? { p: -P(st, ctrlOf(st, s)).hand.length } : null) },
};
const mandoAttacked = (st, p, not) => ph(st).attacks.some(a => a.p === p && a.u !== not && (a.tr || []).some(t => t.toUpperCase() === 'MANDALORIAN'));
A.SHD_012 = {
  lead: { action: [{ label: 'If you attacked with a Mandalorian unit this phase, deal 1 damage to a unit', cost: { exh: 1 }, run: (st, c) => { if (!mandoAttacked(st, c.p)) return; const t = pick(st, c, 'Deal 1 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 1); } }] },
  unit: { attack: (st, c) => {
    const t = pick(st, c, 'You may deal 1 damage to a unit', all(st), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 1);
    if (!mandoAttacked(st, c.p, c.me)) return;
    const t2 = pick(st, c, 'You may deal 1 more damage to a unit (you attacked with another Mandalorian this phase)', all(st), { may: true, hint: 'foe' }); if (t2 !== null) damage(st, t2, 1);
  } },
};
const hanPlay = (st, c) => { const u = playFromHand(st, c.p, { filter: x => data(st, x).t === 'unit', reduce: 1, prompt: 'Play a unit from your hand (it costs 1 less; then 2 damage to it)' }); if (u !== null && isUnit(st, u)) damage(st, u, 2); };
A.SHD_013 = {
  lead: { action: [{ label: 'Play a unit from your hand (it costs 1 less); deal 2 damage to it', cost: { exh: 1 }, can: (st, c) => P(st, c.p).hand.some(u => data(st, u).t === 'unit' && canPlay(st, c.p, u, { reduce: 1 })), run: hanPlay }] },
  unit: { action: [{ label: 'Play a unit from your hand (it costs 1 less); deal 2 damage to it', can: (st, c) => P(st, c.p).hand.some(u => data(st, u).t === 'unit' && canPlay(st, c.p, u, { reduce: 1 })), run: hanPlay }] },
};
const cadHit = (st, c, n) => { const q = pickOpp(st, c, 'Cad Bane: which opponent chooses a unit they control?'); const t = pickUnit(st, q, `Cad Bane: choose a unit you control to take ${n} damage`, units(st, q), { hint: 'sac' }); if (t !== null) damage(st, t, n); };
A.SHD_014 = {
  lead: { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && hasTrait(st, c.ev.u, 'Underworld') && !card(st, c.me).x, may: 'exhaust Cad Bane: an opponent chooses a unit they control to take 1 damage', run: (st, c) => { exhaust(st, c.me); cadHit(st, c, 1); } }] },
  unit: { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && hasTrait(st, c.ev.u, 'Underworld') && once(st, c), may: 'an opponent chooses a unit they control to take 2 damage', run: (st, c) => { used(st, c); cadHit(st, c, 2); } }] },
};
A.SHD_015 = {
  lead: { when: [{ ev: 'regroupStart', run: (st, c) => { const [d] = discardTop(st, c.p, 1); if (d !== undefined) say(st, `${seatName(st, c.p)} discards ${nameOf(st, d)} from their deck (Doctor Aphra)`); } }] },
  unit: {
    stat: (st, s, u) => (u === s && new Set(P(st, ctrlOf(st, s)).disc.map(x => costOfCard(st, x))).size >= 5 ? { p: 3 } : null),
    deployed: (st, c) => {
      const names = new Set(P(st, c.p).disc.map(x => nameOf(st, x)));
      if (names.size < 3) return;
      const got = [];
      for (let k = 0; k < 3; k++) { const t = pick(st, c, `Choose a card in your discard pile with a different name (${k + 1} of 3)`, P(st, c.p).disc.filter(u => !got.some(g => nameOf(st, g) === nameOf(st, u))), { hint: 'best' }); if (t === null) return; got.push(t); }
      const r = got[Math.floor(rnd(st) * got.length)];
      moveTo(st, r, 'hand'); say(st, `${nameOf(st, r)} returns to ${seatName(st, c.p)}'s hand at random`);
    },
  },
};
const fennecPlay = (st, c) => playFromHand(st, c.p, { filter: x => data(st, x).t === 'unit' && costOfCard(st, x) <= 4, fx: [{ k: 'kw', kw: { ambush: true }, until: 'phase' }], prompt: 'Play a unit that costs 4 or less (it gains Ambush for this phase)' });
const fennecCan = (st, c) => P(st, c.p).hand.some(u => data(st, u).t === 'unit' && costOfCard(st, u) <= 4 && canPlay(st, c.p, u));
A.SHD_016 = {
  lead: { action: [{ label: 'Play a unit that costs 4 or less from your hand; it gains Ambush for this phase', cost: { res: 1, exh: 1 }, can: (st, c) => P(st, c.p).hand.some(u => data(st, u).t === 'unit' && costOfCard(st, u) <= 4 && canPay(st, c.p, 1) && canPlay(st, c.p, u)), run: fennecPlay }] },
  unit: { action: [{ label: 'Play a unit that costs 4 or less from your hand; it gains Ambush for this phase', can: fennecCan, run: fennecPlay }] },
};
/** Lando Calrissian: the smuggle plays p could make now with a 2 discount: [{ r, i }]. */
const landoPlays = (st, p) => P(st, p).res.flatMap(r => smuggleOpts(st, p, r).map((sm, i) => ({ r, i: i + 1 }))).filter(x => canPlay(st, p, x.r, { smug: x.i, reduce: 2 }));
const lando = (st, c) => {
  const plays = landoPlays(st, c.p);
  const r = pick(st, c, 'Play a card using Smuggle (it costs 2 less)', [...new Set(plays.map(x => x.r))], { hint: 'best' });
  if (r === null) return;
  const ways = plays.filter(x => x.r === r);
  const i = ways.length === 1 ? ways[0].i : Number(choose(st, c.p, `Smuggle ${nameOf(st, r)}: which Smuggle?`, ways.map(x => [String(x.i), `Smuggle for ${smuggleOpts(st, c.p, r)[x.i - 1].cost}`])).slice(1));
  playCard(st, c.p, r, { smug: i, reduce: 2 });
  const d = pick(st, c, 'Defeat a resource you own and control', P(st, c.p).res.filter(u => ownerOf(st, u) === c.p), { hint: 'res' });
  if (d !== null) { moveTo(st, d, 'disc'); say(st, `${seatName(st, c.p)} defeats a resource`); }
};
A.SHD_017 = {
  lead: { action: [{ label: 'Play a card using Smuggle (it costs 2 less), then defeat a resource you own', cost: { exh: 1 }, can: (st, c) => landoPlays(st, c.p).length > 0, run: lando }] },
  unit: { action: [{ label: 'Play a card using Smuggle (it costs 2 less), then defeat a resource you own (once each round)', cost: { round: 1 }, can: (st, c) => landoPlays(st, c.p).length > 0, run: lando }] },
};
const mandoEx = n => (st, c) => { const t = pick(st, c, `Exhaust an enemy unit with ${n} or less remaining HP`, foes(st, c).filter(u => remaining(st, u) <= n), { hint: 'foe' }); if (t !== null) exhaust(st, t); };
A.SHD_018 = {
  lead: { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'upgrade' && !card(st, c.me).x, may: 'exhaust The Mandalorian to exhaust an enemy unit with 4 or less remaining HP', run: (st, c) => { exhaust(st, c.me); mandoEx(4)(c); } }] },
  unit: { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'upgrade', may: 'exhaust an enemy unit with 6 or less remaining HP', run: mandoEx(6) }] },
};

// ---------------------------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------------------------
const drawBounty = { label: 'Draw a card', run: (st, c) => draw(st, c.p, 1) };
const upgradedKw = kw => (st, s, u) => (u === s && isUpgraded(st, s) ? { kw } : null);
const otherAspect = (asp, kw) => (st, s, u) => (u === s && units(st, ctrlOf(st, s)).some(x => x !== s && hasAspect(st, x, asp)) ? { kw } : null);

A.SHD_027 = { bounty: drawBounty };
A.SHD_028 = { action: [{ label: 'Draw a card', cost: { exh: 1, dmgFriendly: 1 }, run: (st, c) => draw(st, c.p, 1) }] };
A.SHD_031 = { action: [{ label: 'Choose a unit: for this phase it gains "Bounty — Heal 5 damage from a base"', cost: { exh: 1 }, run: (st, c) => { const t = pick(st, c, 'Choose a unit: it gains "Bounty — Heal 5 damage from a base" for this phase', all(st), { hint: 'foe' }); if (t !== null) grantBounty(st, t, 'client'); } }] };
A.SHD_032 = { attack: (st, c) => { const e = pick(st, c, 'You may give a Shield token to an enemy unit (then to a friendly unit)', foes(st, c), { may: true, hint: 'foe' }); if (e === null) return; giveShield(st, e); const f = pick(st, c, 'Give a Shield token to a friendly unit', mine(st, c), { hint: 'ally' }); if (f !== null) giveShield(st, f); } };
A.SHD_033 = { bounty: { label: 'Deal 5 damage to a base', if: (st, u) => !!card(st, u).x, run: (st, c) => { const b = pickUnitOrBase(st, c.p, 'Deal 5 damage to a base', [], { hint: 'foe' }); if (b !== null) hitAny(st, b, 5, c.p); } } };
A.SHD_034 = { stat: upgradedKw({ sentinel: true }) };
A.SHD_035 = { defend: (st, c) => { const t = pick(st, c, 'You may give an Experience token to a unit', all(st), { may: true, hint: 'ally' }); if (t !== null) giveExp(st, t); } };
A.SHD_036 = { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && nonLeader(st, u) ? { kw: { grit: true } } : null) };
A.SHD_037 = { stat: (st, s, u) => (ctrlOf(st, u) !== ctrlOf(st, s) && nonLeader(st, u) ? { p: -2, h: -2 } : null) };
A.SHD_038 = { fromDisc: (st, u, p) => (ph(st).defeated.some(x => x.ctrl !== p) ? {} : null) };
A.SHD_040 = { played: (st, c) => { const t = pick(st, c, 'Give an Experience token to a unit', all(st), { hint: 'ally' }); if (t !== null) giveExp(st, t); } };
A.SHD_041 = { attack: (st, c) => {
  const [d] = discardTop(st, c.p, 1); if (d === undefined) return;
  say(st, `${seatName(st, c.p)} discards ${nameOf(st, d)} from their deck`);
  if (aspectsOf(st, d).some(a => aspectsOf(st, P(st, c.p).base).includes(a))) { moveTo(st, d, 'hand'); say(st, `${nameOf(st, d)} returns to ${seatName(st, c.p)}'s hand`); }
} };
A.SHD_042 = { stat: (st, s, u) => (u === s && defending(st, s) ? { p: 2 } : null) };
A.SHD_044 = { played: (st, c) => { const t = pick(st, c, 'You may return an upgrade from your discard pile to your hand', P(st, c.p).disc.filter(u => data(st, u).t === 'upgrade'), { may: true, hint: 'best' }); if (t !== null) { moveTo(st, t, 'hand'); say(st, `${nameOf(st, t)} returns to ${seatName(st, c.p)}'s hand`); } } };
A.SHD_045 = { attack: (st, c) => { const it = pickUpg(st, c.p, 'You may defeat a Shield token on a friendly unit (that unit gets 2 Experience tokens)', x => x.k === 'sh' && ctrlOf(st, x.u) === c.p, { may: true, hint: 'ally' }); if (!it) return; removeUp(st, it); if (isUnit(st, it.u)) giveExp(st, it.u, 2); } };
A.SHD_046 = {
  ignoreAsp: (st, u, p) => (controls(st, p, 'Kylo Ren') ? ['Heroism'] : null),
  attack: (st, c) => { const t = pick(st, c, 'You may heal 2 damage from a unit (a non-Heroism unit also gets a Shield token)', all(st), { may: true, hint: 'heal' }); if (t === null) return; heal(st, t, 2); if (!hasAspect(st, t, 'Heroism')) giveShield(st, t); },
};
A.SHD_047 = { played: (st, c) => { for (const u of pickMany(st, c.p, 'Give a Shield token to a Mandalorian unit', all(st).filter(x => hasTrait(st, x, 'Mandalorian')), 3, { hint: 'ally' })) giveShield(st, u); } };
A.SHD_048 = { attack: (st, c) => { const n = card(st, c.me).d; const t = pick(st, c, `You may heal ${n} damage from another unit`, all(st).filter(u => u !== c.me), { may: true, hint: 'heal' }); if (t !== null) heal(st, t, n); } };
A.SHD_049 = { played: (st, c) => { const t = pick(st, c, 'You may heal all damage from a unit that costs 2 or less and give 2 Shield tokens to it', all(st).filter(u => costOfCard(st, u) <= 2), { may: true, hint: 'ally' }); if (t === null) return; heal(st, t, card(st, t).d); giveShield(st, t, 2); } };
A.SHD_050 = { played: (st, c) => { const t = pick(st, c, 'You may defeat a unit with 5 or less remaining HP', all(st).filter(u => remaining(st, u) <= 5), { may: true, hint: 'foe' }); if (t !== null) defeat(st, t); } };
A.SHD_052 = { stat: (st, s, u) => (u === s && enemyUnits(st, ctrlOf(st, s)).some(x => isUpgraded(st, x)) ? { kw: { sentinel: true } } : null) };
A.SHD_056 = { stat: (st, s, u) => (u === s && isUpgraded(st, s) ? { p: 1, h: 1 } : null) };
A.SHD_057 = { attack: (st, c) => {
  const top = topCards(st, c.p, 1)[0]; if (top === undefined || !yn(st, c.p, 'Reveal the top card of your deck?')) return;
  say(st, `${seatName(st, c.p)} reveals ${nameOf(st, top)}`);
  if (data(st, top).t === 'unit') return;
  const t = pick(st, c, 'Give an Experience token to another unit', all(st).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) giveExp(st, t);
} };
A.SHD_058 = {
  bounty: { label: 'Deal 3 damage to a unit', run: (st, c) => { const t = pick(st, c, 'Deal 3 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 3); } },
  defeated: (st, c) => { const t = pick(st, c, 'Give 2 Experience tokens to a friendly unit', mine(st, c), { hint: 'ally' }); if (t !== null) giveExp(st, t, 2); },
};
A.SHD_059 = { completes: (st, c) => { if (!c.ev.defeated) return; const t = pick(st, c, 'Heal up to 2 damage from a unit', all(st).filter(x => isDamaged(st, x)), { may: true, hint: 'heal' }); if (t !== null) heal(st, t, num(st, c.p, 'Heal how much?', 1, Math.min(2, card(st, t).d))); } };
const gauntlet = (st, c) => {
  const it = pickUpg(st, c.p, 'You may attach an upgrade on a unit to another eligible unit controlled by the same player', x => movable(st, x).length > 0, { may: true, hint: 'any' });
  if (!it) return;
  const h = pick(st, c, 'Attach it to', movable(st, it), { hint: 'ally' });
  if (h !== null) moveUp(st, it, h);
};
const movable = (st, it) => units(st, ctrlOf(st, it.u)).filter(h => h !== it.u && (it.k !== 'up' || upgradeHosts(st, ctrlOf(st, it.up), it.up).includes(h)));
A.SHD_064 = { played: gauntlet, attack: gauntlet };
A.SHD_067 = {
  played: (st, c) => { const cands = P(st, c.p).hand.filter(u => data(st, u).t === 'upgrade' && canPlay(st, c.p, u, { reduce: 2 })); const u = pick(st, c, 'You may play an upgrade from your hand (it costs 2 less)', cands, { may: true, hint: 'best' }); if (u !== null) playCard(st, c.p, u, { reduce: 2 }); },
  when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'upgrade' && c.ev.host === c.me, run: (st, c) => { const t = pick(st, c, 'Give an enemy unit -2/-2 for this phase', foes(st, c), { hint: 'foe' }); if (t !== null) stFx(st, t, -2, -2); } }],
};
A.SHD_080 = {
  played: (st, c) => healBase(st, c.p, 1),
  action: [{ label: 'Deal 1 damage to a ground unit', cost: { exh: 1, bounceSelf: 1 }, run: (st, c) => { const t = pick(st, c, 'Deal 1 damage to a ground unit', all(st).filter(x => ground(st, x)), { hint: 'foe' }); if (t !== null) damage(st, t, 1); } }],
};
A.SHD_082 = { played: (st, c) => { const t = pick(st, c, 'You may give an Experience token to another unit that costs 3 or less', all(st).filter(u => u !== c.me && costOfCard(st, u) <= 3), { may: true, hint: 'ally' }); if (t !== null) giveExp(st, t); } };
A.SHD_084 = { when: [{ ev: 'combatDamaged', if: (st, c) => c.ev.u === c.me, run: (st, c) => giveExp(st, c.me) }] };
A.SHD_086 = { stat: (st, s, u) => (u === s && hasInitiative(st, ctrlOf(st, s)) ? { p: 2 } : null) };
A.SHD_087 = { action: [
  { label: 'This unit gets +1/+0 for this phase', cost: { res: 2 }, run: (st, c) => stFx(st, c.me, 1, 0) },
  { label: 'Deal damage equal to his power to an enemy ground unit', cost: { exh: 1 }, run: (st, c) => { const t = pick(st, c, `Deal ${power(st, c.me)} damage to an enemy ground unit`, enemyGround(st, c), { hint: 'foe' }); if (t !== null) damage(st, t, power(st, c.me)); } },
] };
/** Enemy non-leader units in play that attacked p's base this phase. */
const raiders = (st, p) => [...new Set(ph(st).attacks.filter(a => a.t === 'base' && a.p !== p).map(a => a.u))].filter(u => isUnit(st, u) && ctrlOf(st, u) !== p && nonLeader(st, u));
A.SHD_088 = { attack: (st, c) => {
  const t = pick(st, c, 'Choose an enemy non-leader unit that attacked your base this phase', raiders(st, c.p), { hint: 'foe' }); if (t === null) return;
  const f = pick(st, c, `A friendly unit in the same arena captures ${nameOf(st, t)}`, mine(st, c).filter(u => arenaOf(st, u) === arenaOf(st, t)), { hint: 'ally' });
  if (f !== null) capture(st, f, t);
} };
A.SHD_090 = { attack: (st, c) => {
  const t = pick(st, c, 'You may choose another friendly UNDERWORLD unit: the damage dealt to Maul in this attack is dealt to it instead', mine(st, c).filter(u => u !== c.me && hasTrait(st, u, 'Underworld')), { may: true, hint: 'sac' });
  if (t !== null && G(st).atk && G(st).atk.t !== 'base') { G(st).atk.redirect = t; say(st, `${nameOf(st, t)} will take the damage for Maul`); }
} };
const rancor = (st, c) => {
  const f = pick(st, c, 'Deal 3 damage to another friendly ground unit', mine(st, c).filter(u => u !== c.me && ground(st, u)), { hint: 'sac' });
  const e = pick(st, c, 'Deal 3 damage to an enemy ground unit', enemyGround(st, c), { hint: 'foe' });
  if (f !== null) damage(st, f, 3, { defer: true }); if (e !== null) damage(st, e, 3, { defer: true }); sweep(st);
};
A.SHD_091 = { costSelf: (st, u, p) => (controls(st, p, 'Jabba the Hutt') ? -1 : 0), played: rancor, attack: rancor };
A.SHD_092 = { played: (st, c) => {
  const enemies = a => foes(st, c).filter(u => nonLeader(st, u) && arenaOf(st, u) === a);
  const chosen = [];
  for (;;) {
    const cands = mine(st, c).filter(u => !chosen.includes(u) && enemies(arenaOf(st, u)).length > chosen.filter(x => arenaOf(st, x) === arenaOf(st, u)).length);
    const f = pick(st, c, 'Choose a friendly unit: it captures an enemy non-leader unit in its arena', cands, { may: true, hint: 'ally' });
    if (f === null) break;
    chosen.push(f);
  }
  for (const f of chosen) captureWith(st, c, f, u => arenaOf(st, u) === arenaOf(st, f));
} };
A.SHD_095 = { bounty: drawBounty };
A.SHD_096 = { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'unit' && c.ev.u !== c.me, run: (st, c) => giveExp(st, c.me) }] };
A.SHD_097 = { attack: (st, c) => { const t = pick(st, c, 'Give another friendly unit +2/+2 for this phase', mine(st, c).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) stFx(st, t, 2, 2); } };
A.SHD_099 = { played: (st, c) => {
  const d = pick(st, c, 'You may discard a card from your hand (a unit in play with its name gets 2 Experience tokens)', P(st, c.p).hand, { may: true, hint: 'worst' }); if (d === null) return;
  discardFromHand(st, c.p, d);
  const t = pick(st, c, `Give 2 Experience tokens to a unit named ${nameOf(st, d)}`, all(st).filter(u => nameOf(st, u) === nameOf(st, d)), { hint: 'ally' }); if (t !== null) giveExp(st, t, 2);
} };
A.SHD_101 = { played: (st, c) => { attackWith(st, c.p, { may: true, p: hasInitiative(st, c.p) ? 2 : 0, prompt: `You may attack with a unit${hasInitiative(st, c.p) ? ' (+2/+0: you have the initiative)' : ''}` }); } };
A.SHD_102 = { played: (st, c) => { const t = pick(st, c, 'Choose a card in your discard pile that shares a name with a unit you control: it becomes a resource', P(st, c.p).disc.filter(u => mine(st, c).some(x => nameOf(st, x) === nameOf(st, u))), { may: true, hint: 'best' }); if (t !== null) { addResource(st, c.p, t); say(st, `${seatName(st, c.p)} puts ${nameOf(st, t)} into play as a resource`); } } };
const rieekan = (st, c) => { const t = pick(st, c, 'Choose a friendly unit: an Experience token if it has Sentinel, else it gains Sentinel for this phase', mine(st, c), { hint: 'ally' }); if (t === null) return; if (hasKw(st, t, 'sentinel')) giveExp(st, t); else { kwFx(st, t, { sentinel: true }); say(st, `${nameOf(st, t)} gains Sentinel for this phase`); } };
A.SHD_103 = { played: rieekan, attack: rieekan };
A.SHD_107 = { defeated: (st, c) => {
  const r = pick(st, c, 'You may defeat a friendly resource (then Enterprising Lackeys becomes a resource)', P(st, c.p).res, { may: true, hint: 'res' }); if (r === null) return;
  moveTo(st, r, 'disc'); say(st, `${seatName(st, c.p)} defeats a resource`);
  if (card(st, c.me).z === 'disc') { addResource(st, c.p, c.me); say(st, 'Enterprising Lackeys goes into play as a resource'); }
} };
A.SHD_112 = { stat: otherAspect('Command', { sentinel: true }) };
A.SHD_113 = { played: (st, c) => { if (c.ev.o && c.ev.o.smug) giveExp(st, c.me, 3); } };
A.SHD_114 = { played: (st, c) => {
  const q = pickOpp(st, c, 'Scanning Officer: reveal 3 resources of which opponent?', { hint: 'foe' });   // one opponent's (GUESSES)
  const pool = P(st, q).res.slice();
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd(st) * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const shown = pool.slice(0, 3);
  if (!shown.length) return;
  say(st, `${seatName(st, c.p)} reveals ${shown.map(x => nameOf(st, x)).join(', ')} among ${seatName(st, q)}'s resources`);
  const hit = shown.filter(r => smuggleOpts(st, q, r).length > 0);
  for (const r of hit) { moveTo(st, r, 'disc'); say(st, `${nameOf(st, r)} is defeated`); }
  for (let k = 0; k < hit.length; k++) { const top = topCards(st, q, 1)[0]; if (top === undefined) break; addResource(st, q, top); say(st, `${seatName(st, q)} puts the top card of their deck into play as a resource`); }
} };
A.SHD_115 = { defeated: (st, c) => {
  const got = searchTop(st, c.p, 10, u => data(st, u).t === 'unit' && costOfCard(st, u) <= 2, 1, 'discard');
  for (const u of got) { moveTo(st, u, 'disc'); say(st, `${seatName(st, c.p)} discards ${nameOf(st, u)}: they may play it from their discard pile for free this phase`); addFx(st, { k: 'playDisc', p: c.p, u, free: true, until: 'phase' }); }
} };
A.SHD_116 = { bounty: { label: 'Put the top card of your deck into play as a resource', run: (st, c) => { const top = topCards(st, c.p, 1)[0]; if (top !== undefined) { addResource(st, c.p, top); say(st, `${seatName(st, c.p)} puts the top card of their deck into play as a resource`); } } } };
A.SHD_117 = { costSelf: (st, u, p) => (enemyBounty(st, p) ? -1 : 0) };
A.SHD_118 = { attack: (st, c) => { const t = pick(st, c, 'You may exhaust another friendly unit (this unit gets +3/+0 for this attack)', mine(st, c).filter(u => u !== c.me && !card(st, u).x), { may: true, hint: 'sac' }); if (t === null) return; exhaust(st, t); stFx(st, c.me, 3, 0, 'attack'); } };
A.SHD_120 = { played: (st, c) => captureWith(st, c, c.me, x => ground(st, x)) };
A.SHD_122 = { defeats: (st, c) => { const t = c.ev.t; if (!c.ev.leader && card(st, t).z === 'disc') { addResource(st, c.p, t); say(st, `${seatName(st, c.p)} puts ${nameOf(st, t)} into play as a resource`); } } };
A.SHD_133 = { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'upgrade' && c.ev.host !== undefined && isUnit(st, c.ev.host), may: 'deal 1 damage to the upgraded unit', run: (st, c) => damage(st, c.ev.host, 1) }] };
A.SHD_134 = { bounty: drawBounty };
A.SHD_135 = { fromDisc: (st, u, p) => (ph(st).discarded.some(x => x.u === u && x.p === p) && !ph(st).played[p].includes(u) ? {} : null) };
A.SHD_137 = { when: [{ ev: 'unitDefeated', if: (st, c) => c.ev.ctrl !== c.p && c.ev.upgraded && once(st, c), may: 'ready Punishing One', run: (st, c) => { used(st, c); ready(st, c.me); } }] };
A.SHD_138 = {
  stat: (st, s, u) => { const a = atkNow(st); return u === s && a && a.u === s && a.t !== 'base' && isUnit(st, a.t) && hasBounty(st, a.t) ? { p: 3, kw: { overwhelm: true } } : null; },
  defeats: (st, c) => draw(st, c.p, 1),
};
A.SHD_139 = {
  played: (st, c) => { if (enemyBounty(st, c.p) && yn(st, c.p, 'Ready Krrsantan?')) ready(st, c.me); },
  attack: (st, c) => { const n = card(st, c.me).d; const t = pick(st, c, 'Choose a ground unit', all(st).filter(x => ground(st, x)), { hint: 'foe' }); if (t !== null && n && yn(st, c.p, `Deal ${n} damage to ${nameOf(st, t)}?`)) damage(st, t, n); },
};
A.SHD_140 = { played: (st, c) => { if (enemyBounty(st, c.p)) giveExp(st, c.me); } };
A.SHD_141 = {
  ignoreAsp: (st, u, p) => (controls(st, p, 'Rey') ? ['Villainy'] : null),
  attack: (st, c) => { const t = pick(st, c, 'Give a unit +2/+0 for this phase (a non-Villainy unit also gets an Experience token)', all(st), { hint: 'ally' }); if (t === null) return; stFx(st, t, 2, 0); if (!hasAspect(st, t, 'Villainy')) giveExp(st, t); },
};
const preVizsla = (st, c) => {
  const it = pickUpg(st, c.p, 'You may pay the cost of an upgrade on another non-VEHICLE unit (take control of it and attach it to Pre Vizsla)', x => x.k === 'up' && x.u !== c.me && !hasTrait(st, x.u, 'Vehicle') && canPay(st, c.p, costOfCard(st, x.up)), { may: true, hint: 'foe' });
  if (!it) return;
  pay(st, c.p, costOfCard(st, it.up)); say(st, `${seatName(st, c.p)} pays ${costOfCard(st, it.up)} for ${nameOf(st, it.up)}`);
  if (isUnit(st, c.me) && upgradeHosts(st, c.p, it.up).includes(c.me)) moveUp(st, it, c.me, c.p); else removeUp(st, it);
};
A.SHD_142 = { played: preVizsla, attack: preVizsla };
A.SHD_147 = { combat: (st, c) => { if (!c.ev.toBase) return; const it = pickUpg(st, c.p, 'You may defeat an upgrade that costs 2 or less', x => x.k === 'up' && costOfCard(st, x.up) <= 2, { may: true, hint: 'foe' }); if (it) removeUp(st, it); } };
A.SHD_148 = { played: (st, c) => { if (c.ev.o && c.ev.o.smug) ready(st, c.me); } };
A.SHD_150 = { attack: (st, c) => { if (!isUpgraded(st, c.me)) return; const t = pick(st, c, 'You may deal 2 damage to a ground unit', all(st).filter(x => ground(st, x)), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 2); } };
A.SHD_151 = { attack: (st, c) => { if (P(st, defender(st, c)).res.length > P(st, c.p).res.length) stFx(st, c.me, 2, 0, 'attack'); } };
A.SHD_153 = { attack: (st, c) => {
  const ds = pickMany(st, c.p, 'Discard a card from your hand (for each, choose a different option)', P(st, c.p).hand, 3, { hint: 'worst' });
  if (!ds.length) return;
  for (const d of ds) discardFromHand(st, c.p, d);
  const modes = [
    ['dmg', 'Deal 2 damage to a unit or base', () => { const t = pickUnitOrBase(st, c.p, 'Deal 2 damage to a unit or base', all(st), { hint: 'foe' }); if (t !== null) hitAny(st, t, 2, c.p); }],
    ['up', 'Defeat an upgrade', () => { const it = pickUpg(st, c.p, 'Defeat an upgrade', () => true, { hint: 'foe' }); if (it) removeUp(st, it); }],
    ['disc', 'An opponent discards a card from their hand', () => { const q = pickOpp(st, c, 'Poe Dameron: which opponent discards a card?'); const t = pickUnit(st, q, 'Discard a card from your hand', P(st, q).hand, { hint: 'worst' }); if (t !== null) discardFromHand(st, q, t); }],
  ];
  let left = modes.slice();
  for (let k = 0; k < ds.length && left.length; k++) {
    const v = left.length === 1 ? `s${left[0][0]}` : choose(st, c.p, `Poe Dameron: choose an option (${k + 1} of ${ds.length})`, left.map(m => [m[0], m[1]]));
    const m = left.find(x => `s${x[0]}` === v); left = left.filter(x => x !== m);
    say(st, `${seatName(st, c.p)} chooses: ${m[1]}`); m[2](); sweep(st);
  }
} };
A.SHD_154 = { played: (st, c) => {
  const r = pick(st, c, 'You may defeat a friendly resource (then deal 5 damage to a ground unit)', P(st, c.p).res, { may: true, hint: 'res' }); if (r === null) return;
  moveTo(st, r, 'disc'); say(st, `${seatName(st, c.p)} defeats a resource`);
  const t = pick(st, c, 'Deal 5 damage to a ground unit', all(st).filter(x => ground(st, x)), { hint: 'foe' }); if (t !== null) damage(st, t, 5);
} };
A.SHD_157 = { defeated: (st, c) => { const n = players(st).filter(q => card(st, P(st, q).base).d >= 15).length; if (n) draw(st, c.p, n); } };
A.SHD_158 = { played: (st, c) => { for (const u of all(st).filter(x => x !== c.me && ground(st, x))) damage(st, u, 2, { defer: true }); sweep(st); } };
A.SHD_160 = { played: (st, c) => { for (const q of opps(st, c)) damageBase(st, q, 1, { by: c.p }); damageBase(st, c.p, 1); } };
A.SHD_161 = {
  played: (st, c) => { if (c.ev.o && c.ev.o.from === 'hand' && isUnit(st, c.me)) takeControl(st, c.me, pickOpp(st, c, 'Stolen Landspeeder: which opponent takes control of it?')); },
  bounty: { label: 'If you own this unit, play it from your discard pile for free and give it an Experience token', run: (st, c) => {
    if (ownerOf(st, c.me) !== c.p || card(st, c.me).z !== 'disc') return;
    playCard(st, c.p, c.me, { free: true });
    if (isUnit(st, c.me)) giveExp(st, c.me);
  } },
};
A.SHD_163 = { when: [{ ev: 'discarded', if: (st, c) => c.ev.from === 'hand' && once(st, c), may: 'deal 2 damage to a unit or base', run: (st, c) => { used(st, c); const t = pickUnitOrBase(st, c.p, 'Deal 2 damage to a unit or base', all(st), { hint: 'foe' }); if (t !== null) hitAny(st, t, 2, c.p); } }] };
A.SHD_164 = { defeated: (st, c) => { const t = pickUnitOrBase(st, c.p, 'Deal 1 damage to a unit or base', all(st), { hint: 'foe' }); if (t !== null) hitAny(st, t, 1, c.p); } };
A.SHD_165 = { bounty: { label: 'Heal 5 damage from your base', if: (st, u) => !!card(st, u).x, run: (st, c) => healBase(st, c.p, 5) } };
A.SHD_167 = { bounty: { label: 'Deal 2 damage to a unit', run: (st, c) => { const t = pick(st, c, 'Deal 2 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 2); } } };
A.SHD_168 = { stat: otherAspect('Aggression', { raid: 2 }) };
A.SHD_169 = { stat: upgradedKw({ overwhelm: true }) };
A.SHD_170 = {
  captureInstead: (st, c) => { say(st, 'IG-11 cannot be captured: he is defeated and deals 3 damage to each enemy ground unit'); defeat(st, c.me); for (const u of enemyUnits(st, c.p).filter(x => ground(st, x))) damage(st, u, 3, { defer: true }); sweep(st); },
  attack: (st, c) => { const t = pick(st, c, 'You may deal 3 damage to a damaged ground unit', all(st).filter(u => ground(st, u) && isDamaged(st, u)), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 3); },
};
const rivals = (st, c) => { const t = pick(st, c, 'You may deal 2 damage to a unit with a Bounty', all(st).filter(x => hasBounty(st, x)), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 2); };
A.SHD_171 = { played: rivals, attack: rivals };
A.SHD_172 = { when: [{ ev: 'played', if: (st, c) => c.ev.p !== c.p, may: 'deal damage equal to that card\'s cost to their base or a ground unit they control', run: (st, c) => {
  const q = c.ev.p, n = c.ev.printed;
  const t = pickUnitOrBase(st, c.p, `Deal ${n} damage to ${seatName(st, q)}'s base or a ground unit they control`, units(st, q).filter(x => ground(st, x)), { bases: [q], hint: 'foe' });
  if (t !== null) hitAny(st, t, n, c.p);
} }] };
A.SHD_183 = { attack: (st, c) => { for (const t of [c.ev.t, c.ev.t2]) if (t !== undefined && t !== 'base' && isUnit(st, t)) exhaust(st, t); } };
A.SHD_184 = { played: (st, c) => {
  const q = pickOpp(st, c, 'Bazine Netal: look at which opponent\'s hand?'); peek(st, c.p, P(st, q).hand); say(st, `${seatName(st, c.p)} looks at ${seatName(st, q)}'s hand`);
  const t = pickUnit(st, c.p, `${seatName(st, q)}'s hand: you may discard a card (they draw a card)`, P(st, q).hand, { may: true, hint: 'foe' });
  if (t !== null) { discardFromHand(st, q, t); draw(st, q, 1); }
} };
A.SHD_185 = { bounty: { label: 'Ready up to 12 resources', run: (st, c) => { let k = 0; for (const r of P(st, c.p).res) if (card(st, r).x && k < 12) { card(st, r).x = 0; k++; } if (k) say(st, `${seatName(st, c.p)} readies ${k} resources`); } } };
A.SHD_186 = { stat: (st, s, u) => (u === s && enemyBounty(st, ctrlOf(st, s)) ? { kw: { shielded: true } } : null) };
A.SHD_187 = { enemyProof: true };
A.SHD_188 = { stat: (st, s, u) => (ctrlOf(st, u) === ctrlOf(st, s) && nameOf(st, u) === 'Zuckuss' ? { p: 1, h: 1, kw: { ambush: true } } : null) };
A.SHD_189 = { played: (st, c) => { const n = foes(st, c).reduce((k, u) => k + upgradesCount(st, u), 0); const t = pick(st, c, `You may ready another unit with ${n} or less power`, all(st).filter(u => u !== c.me && power(st, u) <= n), { may: true, hint: 'ally' }); if (t !== null) ready(st, t); } };
A.SHD_190 = { stat: (st, s, u) => (ctrlOf(st, u) === ctrlOf(st, s) && nameOf(st, u) === '4-LOM' ? { p: 1, h: 1, kw: { saboteur: true } } : null) };
const xanadu = (st, c) => {
  const t = pick(st, c, 'You may return another friendly non-leader UNDERWORLD unit to its owner\'s hand (then exhaust an enemy unit or resource)', mine(st, c).filter(u => u !== c.me && nonLeader(st, u) && hasTrait(st, u, 'Underworld')), { may: true, hint: 'sac' });
  if (t === null || !bounce(st, t)) return;
  const q = pickOpp(st, c, 'Xanadu Blood: exhaust a unit or resource of which opponent?', { hint: 'foe', filter: x => P(st, x).res.some(r => !card(st, r).x) || units(st, x).length > 0 });
  const opts = [];
  if (P(st, q).res.some(r => !card(st, r).x)) opts.push(['res', 'Exhaust an enemy resource']);
  if (units(st, q).length) opts.push(['unit', 'Exhaust an enemy unit']);
  if (!opts.length) return;
  const v = opts.length === 1 ? `s${opts[0][0]}` : choose(st, c.p, 'Xanadu Blood', opts);
  if (v === 'sres') { const r = P(st, q).res.find(x => !card(st, x).x); exhaust(st, r); say(st, `${seatName(st, c.p)} exhausts an enemy resource`); } else { const u = pick(st, c, 'Exhaust an enemy unit', units(st, q), { hint: 'foe' }); if (u !== null) exhaust(st, u); }
};
A.SHD_191 = { played: xanadu, attack: xanadu };
A.SHD_192 = { played: (st, c) => {
  const t = pick(st, c, 'Choose a captured card guarded by a unit you control: you may play it for free under your control', mine(st, c).flatMap(x => capturedBy(st, x)).filter(u => canPlay(st, c.p, u, { free: true })), { may: true, hint: 'best' });
  if (t !== null) playCard(st, c.p, t, { free: true });
} };
A.SHD_195 = { bounty: drawBounty };
A.SHD_196 = { action: [{ label: 'Exhaust an enemy unit', cost: { exh: 1 }, run: (st, c) => { const t = pick(st, c, 'Exhaust an enemy unit', foes(st, c), { hint: 'foe' }); if (t !== null) exhaust(st, t); } }] };
A.SHD_197 = { played: (st, c) => {
  const caps = all(st).flatMap(x => capturedBy(st, x));
  const t = pick(st, c, 'You may rescue a captured card (if you don\'t, L3-37 gets a Shield token)', caps, { may: true, hint: 'best' });
  if (t !== null) rescue(st, t); else giveShield(st, c.me);
} };
A.SHD_198 = {
  noPenalty: (st, s, p, u) => ctrlOf(st, s) === p && data(st, u).t === 'unit' && hasTrait(st, u, 'Clone') && !ph(st).played[p].some(x => x !== u && hasTrait(st, x, 'Clone')),
  played: (st, c) => searchTop(st, c.p, 5, u => hasTrait(st, u, 'Clone'), 1),
};
A.SHD_199 = { attack: (st, c) => { const q = pickPlayer(st, c.p, 'You may ready a resource: whose?', { may: true, hint: 'me' }); if (q === null) return; const r = P(st, q).res.find(u => card(st, u).x); if (r !== undefined) { ready(st, r); say(st, `${seatName(st, q)} readies a resource`); } } };
A.SHD_201 = { attack: (st, c) => { const t = pick(st, c, 'You may exhaust a ground unit', all(st).filter(x => ground(st, x)), { may: true, hint: 'foe' }); if (t !== null) exhaust(st, t); } };
A.SHD_202 = {
  played: (st, c) => { const q = pickOpp(st, c, 'Qi\'ra: look at which opponent\'s hand?'); peek(st, c.p, P(st, q).hand); say(st, `${seatName(st, c.p)} looks at ${seatName(st, q)}'s hand`); const n = nameACard(st, c, 'Name a card: it costs 3 more for your opponents to play while Qi\'ra is in play'); card(st, c.me).qname = n; say(st, `${seatName(st, c.p)} names ${n}`); },
  costMod: (st, s, p, u) => (ctrlOf(st, s) !== p && card(st, s).qname === nameOf(st, u) ? 3 : 0),
};
A.SHD_203 = { attack: (st, c) => { draw(st, c.p, 1); addFx(st, { k: 'atRegroup', name: 'zorii', p: c.p }); } };
A.SHD_204 = { stat: (st, s, u) => (u === s && card(st, s).pf === 'hand' ? { kw: { ambush: true } } : null) };
A.SHD_209 = { played: (st, c) => { const it = pickUpg(st, c.p, 'You may return a non-unique upgrade to its owner\'s hand', x => x.k !== 'up' || !isUnique(st, x.up), { may: true, hint: 'foe' }); if (it) removeUp(st, it, 'hand'); } };
A.SHD_211 = { bounty: { label: 'Exhaust a unit', run: (st, c) => { const t = pick(st, c, 'Exhaust a unit', all(st), { hint: 'foe' }); if (t !== null) exhaust(st, t); } } };
A.SHD_212 = { stat: otherAspect('Cunning', { shielded: true }) };
A.SHD_213 = { played: (st, c) => {
  if (!(c.ev.o && c.ev.o.smug) || !isUnit(st, c.me)) return;
  const q = pickOpp(st, c, 'DJ: take control of a resource of which opponent?', { hint: 'foe', filter: x => P(st, x).res.length > 0 }); const rs = P(st, q).res; if (!rs.length) return;
  const rdy = rs.filter(r => !card(st, r).x), from = rdy.length ? rdy : rs;
  const r = from[Math.floor(rnd(st) * from.length)];
  controlResource(st, r, c.p);
  addFx(st, { k: 'returnRes', src: c.me, r });
} };
A.SHD_214 = { played: (st, c) => {
  const r = pick(st, c, 'You may return a resource you control to its owner\'s hand', P(st, c.p).res, { may: true, hint: 'res' }); if (r === null) return;
  moveTo(st, r, 'hand'); say(st, `A resource returns to ${seatName(st, ownerOf(st, r))}'s hand`);
  const top = topCards(st, c.p, 1)[0];
  if (top !== undefined && yn(st, c.p, 'Put the top card of your deck into play as a resource?')) { addResource(st, c.p, top); say(st, `${seatName(st, c.p)} puts the top card of their deck into play as a resource`); }
} };
A.SHD_215 = { played: (st, c) => { if (!mine(st, c).some(u => u !== c.me && hasTrait(st, u, 'Underworld'))) return; const t = pick(st, c, 'Give an enemy unit -3/-0 for this phase', foes(st, c), { hint: 'foe' }); if (t !== null) stFx(st, t, -3, 0); } };
A.SHD_216 = { attack: (st, c) => { const t = c.ev.t; if (t !== 'base' && isUnit(st, t) && hasBounty(st, t)) stFx(st, t, -4, 0, 'attack'); } };
A.SHD_217 = { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t !== 'unit' && once(st, c), run: (st, c) => {
  const t = pick(st, c, `You may exhaust a unit that costs ${c.ev.printed} or less`, all(st).filter(u => costOfCard(st, u) <= c.ev.printed), { may: true, hint: 'foe' });
  if (t !== null) { used(st, c); exhaust(st, t); }
} }] };
A.SHD_219 = { stat: (st, s, u) => { const a = atkNow(st); return a && defending(st, u, a) && a.o.ambush && ctrlOf(st, a.u) === ctrlOf(st, s) && ctrlOf(st, u) !== ctrlOf(st, s) ? { p: -3 } : null; } };
A.SHD_220 = { attack: (st, c) => { const t = c.ev.t; if (t === 'base' || !isUnit(st, t)) return; const n = new Set(P(st, c.p).disc.map(x => costOfCard(st, x))).size; if (n) damage(st, t, n); } };
A.SHD_234 = { stat: (st, s, u) => { const a = atkNow(st); return u === s && a && a.u === s ? { kw: { first: true } } : null; } };
A.SHD_235 = { played: (st, c) => { const t = pick(st, c, 'Deal 2 damage to a friendly unit', mine(st, c), { hint: 'sac' }); if (t !== null) damage(st, t, 2); } };
A.SHD_239 = { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'unit' && c.ev.u !== c.me && hasTrait(st, c.ev.u, 'Bounty Hunter') && isUnit(st, c.ev.u) && once(st, c), may: 'deal 1 damage to that Bounty Hunter to ready Toro Calican', run: (st, c) => { used(st, c); damage(st, c.ev.u, 1); ready(st, c.me); } }] };
A.SHD_241 = { when: [{ ev: 'attackBegins', if: (st, c) => c.ev.t === 'base' && isUnit(st, c.ev.u) && ctrlOf(st, c.ev.u) !== c.p, run: (st, c) => { const a = arenaOf(st, c.ev.u); const t = pick(st, c, 'Give a Shield token to a friendly unit in the same arena as the attacker', mine(st, c).filter(u => arenaOf(st, u) === a), { hint: 'ally' }); if (t !== null) giveShield(st, t); } }] };
A.SHD_242 = { played: (st, c) => {
  if (!controls(st, c.p, 'Moff Gideon')) return;
  const t = pick(st, c, 'Play a Villainy unit that costs 3 or less from your hand or discard pile for free', [...P(st, c.p).hand, ...P(st, c.p).disc].filter(u => data(st, u).t === 'unit' && hasAspect(st, u, 'Villainy') && costOfCard(st, u) <= 3 && canPlay(st, c.p, u, { free: true })), { hint: 'best' });
  if (t !== null) playCard(st, c.p, t, { free: true });
} };
A.SHD_245 = { played: (st, c) => searchTop(st, c.p, 5, u => data(st, u).t === 'upgrade', 1) };
A.SHD_246 = { attack: (st, c) => {
  const q = pickOpp(st, c, 'Grey Squadron Y-Wing: which opponent chooses a unit or base they control?');
  const t = pickUnitOrBase(st, q, 'Grey Squadron Y-Wing: choose a unit or base you control (it may take 2 damage)', units(st, q), { bases: [q], hint: 'sac' });
  if (t !== null && yn(st, c.p, `Deal 2 damage to ${typeof t === 'string' ? `${seatName(st, q)}'s base` : nameOf(st, t)}?`)) hitAny(st, t, 2, c.p);
} };
A.SHD_247 = { stat: upgradedKw({ sentinel: true }) };
A.SHD_248 = { giveSmuggle: (st, s, u, p) => (ctrlOf(st, u) === p ? { cost: costOfCard(st, u) + 2, asp: aspectsOf(st, u).slice(), gained: true } : null) };
A.SHD_249 = { played: (st, c) => { if (mine(st, c).some(u => u !== c.me && hasTrait(st, u, 'Wookiee'))) draw(st, c.p, 1); } };
A.SHD_250 = { when: [{ ev: 'combatDamaged', if: (st, c) => c.ev.alive && isUnit(st, c.ev.u) && ctrlOf(st, c.ev.u) === c.p && hasTrait(st, c.ev.u, 'Wookiee'), run: (st, c) => { const t = pick(st, c, `${nameOf(st, c.ev.u)} deals ${c.ev.n} damage to an enemy ground unit`, enemyGround(st, c), { hint: 'foe' }); if (t !== null) damage(st, t, c.ev.n, { src: c.ev.u }); } }] };
A.SHD_254 = { played: (st, c) => { if (!mine(st, c).some(u => u !== c.me && hasTrait(st, u, 'Bounty Hunter'))) return; const t = pick(st, c, 'You may deal 2 damage to a ground unit', all(st).filter(x => ground(st, x)), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 2); } };
A.SHD_255 = { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.u !== c.me && hasTrait(st, c.ev.u, 'Underworld'), may: 'deal 1 damage to a base', run: (st, c) => { const b = pickUnitOrBase(st, c.p, 'Deal 1 damage to a base', [], { hint: 'foe' }); if (b !== null) hitAny(st, b, 1, c.p); } }] };
A.SHD_256 = { anyAction: [{ label: 'Take control of this unit', cost: { res: 4 }, run: (st, c) => takeControl(st, c.me, c.p) }] };
A.SHD_258 = { played: (st, c) => { const t = pick(st, c, 'You may give an Experience token to another Mandalorian unit', all(st).filter(u => u !== c.me && hasTrait(st, u, 'Mandalorian')), { may: true, hint: 'ally' }); if (t !== null) giveExp(st, t); } };
A.SHD_260 = { played: (st, c) => { const t = pick(st, c, 'You may return an UNDERWORLD card from your discard pile to your hand', P(st, c.p).disc.filter(u => hasTrait(st, u, 'Underworld')), { may: true, hint: 'best' }); if (t !== null) { moveTo(st, t, 'hand'); say(st, `${nameOf(st, t)} returns to ${seatName(st, c.p)}'s hand`); } } };

// ---------------------------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------------------------
E('SHD_039', (st, c) => {
  const t = pick(st, c, 'Defeat a non-leader unit that costs 3 or less', all(st).filter(u => nonLeader(st, u) && costOfCard(st, u) <= 3), { hint: 'foe' }); if (t === null) return;
  const n = upgradesCount(st, t);
  if (defeat(st, t) === false && isUnit(st, t)) return void giveExps(st, c, upgradesCount(st, t));
  giveExps(st, c, n);
});
const giveExps = (st, c, n) => { for (let k = 0; k < n; k++) { const t = pick(st, c, `Give an Experience token to a friendly unit (${k + 1} of ${n})`, mine(st, c), { hint: 'ally' }); if (t === null) break; giveExp(st, t); } };
E('SHD_051', (st, c) => { const t = pick(st, c, 'Give an enemy unit -2/-0 (-2/-2 if you control a Force unit) for this phase', foes(st, c), { hint: 'foe' }); if (t === null) return; if (hasForce(st, c.p)) stFx(st, t, -2, -2); else stFx(st, t, -2, 0); });
E('SHD_054', (st, c) => healAmong(st, c.p, 8, (...a) => all(st, ...a), 'Heal up to 8 total damage from units'));
E('SHD_075', (st, c) => { const t = pick(st, c, 'Heal 2 damage from a unit and give an Experience token to it', all(st), { hint: 'ally' }); if (t === null) return; heal(st, t, 2); giveExp(st, t); });
E('SHD_076', (st, c) => {
  const t = pick(st, c, 'Exhaust a unit (you may rescue a captured card it guards)', all(st), { hint: 'foe' }); if (t === null) return;
  exhaust(st, t);
  const r = pick(st, c, 'You may rescue a captured card guarded by that unit', capturedBy(st, t), { may: true, hint: 'best' }); if (r !== null) rescue(st, r);
});
E('SHD_077', (st, c) => {
  const it = pickUpg(st, c.p, 'Take control of an upgrade that costs 3 or less', x => x.k === 'up' && costOfCard(st, x.up) <= 3 && upgradeHosts(st, c.p, x.up).length > 0, { hint: 'foe' }); if (!it) return;
  const h = pick(st, c, `Attach ${nameOf(st, it.up)} to`, upgradeHosts(st, c.p, it.up), { hint: 'ally' });
  if (h !== null) { card(st, it.up).ctrl = c.p; say(st, `${seatName(st, c.p)} takes control of ${nameOf(st, it.up)}`); if (h !== it.u) moveUp(st, it, h, c.p); }
});
E('SHD_078', (st, c) => { const t = pick(st, c, 'Defeat a non-leader unit with 5 or more power', all(st).filter(u => nonLeader(st, u) && power(st, u) >= 5), { hint: 'foe' }); if (t !== null) defeat(st, t); });
E('SHD_079', (st, c) => { const t = pick(st, c, 'Defeat a unit', all(st), { hint: 'foe' }); if (t !== null) defeat(st, t); });
E('SHD_093', (st, c) => searchTop(st, c.p, 5, u => data(st, u).t === 'unit', 3));
E('SHD_094', (st, c) => {
  const off = u => (hasTrait(st, u, 'Force') ? 8 : 6);
  const t = pick(st, c, 'Play a unit from your discard pile (6 less; a Force unit 8 less)', P(st, c.p).disc.filter(u => data(st, u).t === 'unit' && canPlay(st, c.p, u, { reduce: off(u) })), { hint: 'best' });
  if (t !== null) playCard(st, c.p, t, { reduce: off(t) });
});
E('SHD_105', (st, c) => {
  const t = pick(st, c, 'Choose a unit in your discard pile that was defeated this phase: it becomes a resource', P(st, c.p).disc.filter(u => data(st, u).t === 'unit' && ph(st).defeated.some(x => x.u === u)), { hint: 'best' });
  if (t !== null) { addResource(st, c.p, t); say(st, `${seatName(st, c.p)} puts ${nameOf(st, t)} into play as a resource`); }
});
E('SHD_106', (st, c) => {
  const f = pick(st, c, 'A friendly unit captures each enemy non-leader unit that attacked your base this phase', mine(st, c), { hint: 'ally' }); if (f === null) return;
  for (const t of raiders(st, c.p)) if (isUnit(st, f)) capture(st, f, t);
});
E('SHD_108', (st, c) => { const t = pick(st, c, 'Defeat a friendly unit (then draw 2 cards)', mine(st, c), { hint: 'sac' }); if (t !== null && defeat(st, t)) draw(st, c.p, 2); });
E('SHD_109', (st, c) => {
  const shown = pickMany(st, c.p, 'Reveal a resource you control (each unit revealed is played for free)', P(st, c.p).res, P(st, c.p).res.length, { hint: 'res' });
  if (!shown.length) return;
  say(st, `${seatName(st, c.p)} reveals ${shown.map(x => nameOf(st, x)).join(', ')}`);
  let left = shown.filter(u => data(st, u).t === 'unit');
  while (left.length) {
    const u = left.length === 1 ? left[0] : pick(st, c, 'Play a revealed unit for free', left, { hint: 'best' });
    left = left.filter(x => x !== u);
    if (card(st, u).z === 'res' && canPlay(st, c.p, u, { free: true })) playCard(st, c.p, u, { free: true });
  }
});
E('SHD_127', (st, c) => searchTop(st, c.p, 10, u => ['Bounty Hunter', 'Item', 'Transport'].some(t => hasTrait(st, u, t)), 1));
E('SHD_128', (st, c) => { if (!attackWith(st, c.p, { prompt: 'Attack with a unit (the first of two)' })) return; const first = G(st).lastAttacker; attackWith(st, c.p, { filter: u => u !== first, prompt: 'Attack with another unit' }); });
E('SHD_129', (st, c) => { playFromHand(st, c.p, { filter: x => data(st, x).t === 'unit', fx: [{ k: 'kw', kw: { ambush: true }, until: 'phase' }], prompt: 'Play a unit from your hand (it gains Ambush for this phase)' }); });
E('SHD_130', (st, c) => { const t = pick(st, c, 'Give a unit +4/+4 for this phase', all(st), { hint: 'ally' }); if (t !== null) stFx(st, t, 4, 4); });
E('SHD_131', (st, c) => {
  const f = pick(st, c, 'A friendly unit captures an enemy non-leader unit in the same arena', mine(st, c).filter(u => foes(st, c).some(t => nonLeader(st, t) && arenaOf(st, t) === arenaOf(st, u))), { hint: 'ally' });
  captureWith(st, c, f, t => arenaOf(st, t) === arenaOf(st, f));
});
E('SHD_132', (st, c) => {
  const f = pick(st, c, 'Choose a friendly non-leader unit', mine(st, c).filter(x => nonLeader(st, x)), { hint: 'sac' });
  const e = pick(st, c, 'Choose an enemy non-leader unit', foes(st, c).filter(x => nonLeader(st, x)), { hint: 'foe' });
  if (f === null || e === null) return;
  takeControl(st, f, ctrlOf(st, e)); takeControl(st, e, c.p);   // exchange control: the friendly unit goes to the enemy unit's controller
});
E('SHD_144', (st, c) => {
  const t = pick(st, c, 'Deal 1 damage to an enemy unit (its controller\'s next action must be an attack with it)', foes(st, c), { hint: 'foe' }); if (t === null) return;
  damage(st, t, 1);
  if (isUnit(st, t)) { addFx(st, { k: 'mustAttack', u: t, p: ctrlOf(st, t), until: 'phase' }); say(st, `${seatName(st, ctrlOf(st, t))}'s next action must be an attack with ${nameOf(st, t)}, on a unit if able`); }
});
E('SHD_145', (st, c) => { for (let k = 0; k < 3; k++) if (!attackWith(st, c.p, { may: true, noBase: true, bonusFn: u => (hasTrait(st, u, 'Bounty Hunter') ? 2 : 0), prompt: `You may attack with a unit, not a base (${k + 1} of up to 3; a Bounty Hunter gets +2/+0)` })) break; });
E('SHD_156', (st, c) => { draw(st, c.p, 1); for (const q of opps(st, c)) if (P(st, q).res.length > P(st, c.p).res.length) { const t = pickUnit(st, q, 'Discard a card from your hand', P(st, q).hand, { hint: 'worst' }); if (t !== null) discardFromHand(st, q, t); } });
E('SHD_159', st => { const a = G(st).act, n = G(st).p.map(z => z.hand.length); for (const q of [...opponents(st, a), a]) damageBase(st, q, n[q]); });
E('SHD_178', (st, c) => { const t = pickUnitOrBase(st, c.p, 'Deal 2 damage to a unit or base', all(st), { hint: 'foe' }); if (t !== null) hitAny(st, t, 2, c.p); });
E('SHD_179', (st, c) => { attackWith(st, c.p, { filter: x => isDamaged(st, x), p: 2, prompt: 'Attack with a damaged unit (+2/+0)' }); });
E('SHD_180', (st, c) => { const t = pick(st, c, 'Deal 3 damage to a unit (6 if it guards a captured card)', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, capturedBy(st, t).length ? 6 : 3); });
E('SHD_181', (st, c) => { const q = pickPlayer(st, c.p, 'Choose a player: they discard 2 cards from their hand', { hint: 'opp' }); if (q === null) return; for (const t of pickMany(st, q, 'Discard a card from your hand', P(st, q).hand, 2, { min: Math.min(2, P(st, q).hand.length), hint: 'worst' })) discardFromHand(st, q, t); });
A.SHD_182 = { costSelf: (st, u, p) => (ph(st).defeated.some(x => x.ctrl !== p && x.by === p) ? -2 : 0), event: (st, c) => { const t = pick(st, c, 'Ready a unit', all(st), { hint: 'ally' }); if (t !== null) ready(st, t); } };
E('SHD_194', (st, c) => {
  const u = searchPlay(st, c.p, 7, x => hasTrait(st, x, 'Vehicle') && data(st, x).t !== 'upgrade', { reduce: 5, ready: true }, 'Play a VEHICLE (it costs 5 less and enters play ready)');
  if (u !== null && isUnit(st, u)) addFx(st, { k: 'bounceAtEnd', u });
});
E('SHD_205', (st, c) => {
  const q = pickOpp(st, c, 'Let the Wookiee Win: which opponent chooses?');
  const v = choose(st, q, `Let the Wookiee Win: choose for ${seatName(st, c.p)}`, [['res', 'They ready up to 6 resources'], ['unit', 'They ready a friendly unit (a Wookiee attacks, +2/+0)']]);
  say(st, `${seatName(st, q)} chooses: ${v === 'sres' ? 'ready up to 6 resources' : 'ready a friendly unit'}`);
  if (v === 'sres') { let k = 0; for (const r of P(st, c.p).res) if (card(st, r).x && k < 6) { card(st, r).x = 0; k++; } return; }
  const t = pick(st, c, 'Ready a friendly unit (if it is a Wookiee, it attacks with +2/+0)', mine(st, c), { hint: 'ally' }); if (t === null) return;
  ready(st, t);
  if (hasTrait(st, t, 'Wookiee') && canAttackU(st, t)) attackWith(st, c.p, { filter: u => u === t, p: 2 });
});
E('SHD_206', (st, c) => {
  const t = pick(st, c, 'Return an enemy non-leader unit to its owner\'s hand and collect its Bounties', foes(st, c).filter(x => nonLeader(st, x)), { hint: 'foe' }); if (t === null) return;
  const bs = bountiesOf(st, t), lki = lkiOf(st, t);
  if (!bounce(st, t)) return;
  for (const b of bs) collectBounty(st, c.p, lki, b, { must: true });
});
E('SHD_207', (st, c) => {
  const t = pick(st, c, 'Return a non-leader unit that costs 6 or less to its owner\'s hand (its owner may play it for free)', all(st).filter(u => nonLeader(st, u) && costOfCard(st, u) <= 6), { hint: 'foe' }); if (t === null) return;
  const q = ownerOf(st, t);
  if (!bounce(st, t) || card(st, t).z !== 'hand') return;
  if (canPlay(st, q, t, { free: true }) && yn(st, q, `A New Adventure: play ${nameOf(st, t)} for free?`)) playCard(st, q, t, { free: true });
});
E('SHD_208', (st, c) => { for (const u of mine(st, c)) ready(st, u); addFx(st, { k: 'loseAtRegroup', p: c.p }); say(st, `${seatName(st, c.p)} will lose the game at the start of the regroup phase`); });
E('SHD_227', (st, c) => {
  const t = pick(st, c, 'Exhaust a unit unless its controller pays 2', all(st), { hint: 'foe' }); if (t === null) return;
  const q = ctrlOf(st, t);
  if (canPay(st, q, 2) && yn(st, q, `Look the Other Way: pay 2, or ${nameOf(st, t)} is exhausted?`, { yes: 'Pay 2', no: 'Exhaust it' })) { pay(st, q, 2); say(st, `${seatName(st, q)} pays 2`); } else exhaust(st, t);
});
E('SHD_228', (st, c) => {
  const t = pick(st, c, 'Search your deck for a Bounty upgrade, reveal it and draw it', P(st, c.p).deck.filter(u => data(st, u).t === 'upgrade' && hasTrait(st, u, 'Bounty')).reverse(), { hint: 'best' });
  if (t !== null) { moveTo(st, t, 'hand'); say(st, `${seatName(st, c.p)} reveals and draws ${nameOf(st, t)}`); }
  shuffleDeck(st, c.p);
  if (t !== null && canPlay(st, c.p, t) && yn(st, c.p, `Play ${nameOf(st, t)} (paying its cost)?`)) playCard(st, c.p, t);
});
E('SHD_229', (st, c) => { const t = pick(st, c, 'Return a friendly non-leader UNDERWORLD unit to its owner\'s hand (then deal 3 damage to a unit)', mine(st, c).filter(u => nonLeader(st, u) && hasTrait(st, u, 'Underworld')), { hint: 'sac' }); if (t === null || !bounce(st, t)) return; const d = pick(st, c, 'Deal 3 damage to a unit', all(st), { hint: 'foe' }); if (d !== null) damage(st, d, 3); });
E('SHD_230', (st, c) => {
  const vsGround = (u, t) => t !== 'base' && isUnit(st, t) && ground(st, t);
  attackWith(st, c.p, { filter: x => space(st, x), kw: { saboteur: true, groundTargets: true }, sab: true, bonusT: (u, t) => (vsGround(u, t) ? 2 : 0), dpT: (u, t) => (vsGround(u, t) ? -2 : 0), prompt: 'Attack with a space unit (Saboteur; it can attack ground units)' });
});
E('SHD_232', (st, c) => {
  const f = pick(st, c, 'Choose a friendly unit: it captures an enemy non-leader unit that costs the same or less', mine(st, c), { hint: 'ally' }); if (f === null) return;
  if (hasTrait(st, f, 'Bounty Hunter')) giveShield(st, f);
  captureWith(st, c, f, t => costOfCard(st, t) <= costOfCard(st, f));
});
E('SHD_233', st => { for (const u of all(st).filter(x => nonLeader(st, x))) bounce(st, u); });
E('SHD_243', (st, c) => { const t = pick(st, c, 'Discard a captured card guarded by a friendly unit', mine(st, c).flatMap(x => capturedBy(st, x)), { hint: 'foe' }); if (t !== null) { moveTo(st, t, 'disc'); say(st, `${nameOf(st, t)} is discarded`); } });
E('SHD_244', (st, c) => { for (const q of opps(st, c)) { const t = pickUnit(st, q, 'Discard a card from your hand', P(st, q).hand, { hint: 'worst' }); if (t !== null) discardFromHand(st, q, t); } draw(st, c.p, 1); });
E('SHD_252', (st, c) => healBase(st, c.p, 3));
E('SHD_253', (st, c) => searchTop(st, c.p, 8, u => hasTrait(st, u, 'Mandalorian') || data(st, u).t === 'upgrade', 2));

// ---------------------------------------------------------------------------------------------
// Upgrades (power and HP bonuses come from the card data)
// ---------------------------------------------------------------------------------------------
A.SHD_053 = { grant: { defeated: (st, c) => { if (card(st, c.me).z === 'disc') { addFx(st, { k: 'playDisc', p: ownerOf(st, c.me), u: c.me, free: true, until: 'phase' }); say(st, `${seatName(st, ownerOf(st, c.me))} may play ${nameOf(st, c.me)} from their discard pile for free this phase`); } } } };
A.SHD_068 = { grant: { bounty: { label: 'Give a Shield token to a unit', run: (st, c) => { const t = pick(st, c, 'Give a Shield token to a unit', all(st), { hint: 'ally' }); if (t !== null) giveShield(st, t); } } } };
A.SHD_069 = { trait: 'Mandalorian' };
A.SHD_071 = { grant: { bounty: { label: 'Heal 4 damage from a unit or base (6 if this unit is unique)', run: (st, c) => { const n = c.ev.lki.unique ? 6 : 4; const t = pickUnitOrBase(st, c.p, `Heal ${n} damage from a unit or base`, all(st), { hint: 'heal' }); if (t !== null) healAny(st, t, n); } } } };
A.SHD_072 = { blank: true };
A.SHD_073 = { played: (st, c) => { const h = c.ev.host; if (isUnit(st, h) && hasTrait(st, h, 'Mandalorian')) giveShield(st, h); } };
A.SHD_074 = { grant: { attack: (st, c) => { for (const t of [c.ev.t, c.ev.t2]) if (t !== undefined && t !== 'base' && isUnit(st, t)) exhaust(st, t); } } };
A.SHD_104 = { grant: {
  attack: (st, c) => { const t = pick(st, c, 'Give an Experience token to another friendly unit', mine(st, c).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) giveExp(st, t); },
  defeated: (st, c) => { const t = pick(st, c, 'Give an Experience token to another friendly unit', mine(st, c).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) giveExp(st, t); },
} };
A.SHD_123 = { grant: { bounty: { label: 'Search the top 5 cards (10 if this unit is unique) for a unit that costs 3 or less and play it for free', run: (st, c) => { searchPlay(st, c.p, c.ev.lki.unique ? 10 : 5, u => data(st, u).t === 'unit' && costOfCard(st, u) <= 3, { free: true }, 'Play a unit that costs 3 or less for free'); } } } };
A.SHD_124 = { played: (st, c) => { const h = c.ev.host; if (isUnit(st, h)) captureWith(st, c, h, t => power(st, t) < power(st, h)); } };
A.SHD_125 = { grant: { bounty: A.SHD_116.bounty } };
A.SHD_126 = {
  ignoreAsp: (st, u, p, o) => (o.to !== undefined && hasTrait(st, o.to, 'Mandalorian') ? true : null),
  grant: { attack: (st, c) => { for (const u of mine(st, c).filter(x => x !== c.me && hasTrait(st, x, 'Mandalorian'))) giveExp(st, u); } },
};
A.SHD_143 = { grant: { defeats: (st, c) => damageBase(st, defender(st, c), 2, { by: c.p }) } };
A.SHD_155 = { giveAction: (st, s, u) => (host(st, s) === u && !abilLost(st, u) ? [{
  label: 'Attack with this unit (+4/+0 and Overwhelm); defeat Heroic Resolve', cost: { res: 2, defeatUp: 1 }, up: s,
  can: (st, c) => canAttackU(st, c.me),
  run: (st, c) => { if (canAttackU(st, c.me)) attackWith(st, c.p, { filter: x => x === c.me, p: 4, kw: { overwhelm: true } }); },
}] : null) };
A.SHD_173 = { grant: { bounty: { label: 'Deal 2 damage to a base (3 if this unit is unique)', run: (st, c) => { const n = c.ev.lki.unique ? 3 : 2; const b = pickUnitOrBase(st, c.p, `Deal ${n} damage to a base`, [], { hint: 'foe' }); if (b !== null) hitAny(st, b, n, c.p); } } } };
A.SHD_174 = { played: (st, c) => { const h = c.ev.host; if (c.ev.smug && isUnit(st, h) && canAttackU(st, h)) attackWith(st, ctrlOf(st, h), { filter: u => u === h }); } };
A.SHD_175 = { grant: { attack: (st, c) => { const t = pick(st, c, 'Give another friendly unit +2/+0 for this phase', mine(st, c).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) stFx(st, t, 2, 0); } } };
A.SHD_176 = { grant: { bounty: { label: 'Draw 2 cards', run: (st, c) => draw(st, c.p, 2) } } };
A.SHD_177 = { grant: { attack: (st, c) => { const es = () => enemyUnits(st, c.p).filter(x => ground(st, x)); if (es().length && yn(st, c.p, 'Deal 3 damage divided as you choose among enemy ground units?')) divide(st, c.p, 3, es, 'Deal 3 damage divided among enemy ground units'); } } };
A.SHD_193 = { noReady: true, played: (st, c) => { if (isUnit(st, c.ev.host)) exhaust(st, c.ev.host); } };
A.SHD_221 = { grant: { bounty: { label: 'Ready 2 friendly resources', run: (st, c) => { let k = 0; for (const r of P(st, c.p).res) if (card(st, r).x && k < 2) { card(st, r).x = 0; k++; } if (k) say(st, `${seatName(st, c.p)} readies ${k === 1 ? 'a resource' : '2 resources'}`); } } } };
A.SHD_222 = { grant: { bounty: { label: 'Search the top 10 cards for 2 non-unit cards and draw them (then discard a card if this unit isn\'t unique)', run: (st, c) => {
  searchTop(st, c.p, 10, u => data(st, u).t !== 'unit', 2);
  if (!c.ev.lki.unique) { const t = pickUnit(st, c.p, 'Discard a card from your hand', P(st, c.p).hand, { hint: 'worst' }); if (t !== null) discardFromHand(st, c.p, t); }
} } } };
A.SHD_224 = { prevent: (st, up, u) => (nameOf(st, u) === 'Boba Fett' ? 2 : 0) };
A.SHD_225 = { played: (st, c) => { const h = c.ev.host; if (!isUnit(st, h)) return; giveShield(st, h); card(st, h).jsh = (card(st, h).jsh || 0) + 1; addFx(st, { k: 'atRegroup', name: 'jetpack', u: h, p: c.p }); } };
A.SHD_226 = { grant: { bounty: { label: 'Play this unit for free under your control; it enters play ready and is defeated at the start of the regroup phase', run: (st, c) => {
  const u = c.me;
  if (!['disc', 'cap'].includes(card(st, u).z) || !canPlay(st, c.p, u, { free: true })) return;
  playCard(st, c.p, u, { free: true, ready: true });
  if (isUnit(st, u)) addFx(st, { k: 'atRegroup', name: 'defeatIt', u, p: c.p });
} } } };
REG.delayed.defeatIt = (st, f) => { if (isUnit(st, f.u)) defeat(st, f.u); };
A.SHD_251 = { played: (st, c) => { const h = c.ev.host; if (isUnit(st, h) && nameOf(st, h) === 'The Mandalorian') captureWith(st, c, h, t => !!card(st, t).x); } };
A.SHD_261 = { grant: { bounty: { label: 'Give an Experience token to each of up to 2 units', run: (st, c) => { for (const u of pickMany(st, c.p, 'Give an Experience token to a unit', all(st), 2, { hint: 'ally' })) giveExp(st, u); } } } };

// ---------------------------------------------------------------------------------------------
// Reprints of Spark of Rebellion cards (same name, subtitle and text)
// ---------------------------------------------------------------------------------------------
for (const [shd, sor] of [['030', '033'], ['063', '066'], ['066', '068'], ['070', '069'], ['081', '080'], ['083', '081'], ['085', '083'], ['121', '117'],
  ['166', '162'], ['223', '215'], ['231', '220'], ['236', '227'], ['238', '229'], ['257', '247'], ['262', '251']]) if (A[`SOR_${sor}`]) A[`SHD_${shd}`] = A[`SOR_${sor}`];
