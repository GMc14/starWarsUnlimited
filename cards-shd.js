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
const enemyUnits = p => opponents(p).flatMap(units);

// ---------------------------------------------------------------------------------------------
// Helpers of this set
// ---------------------------------------------------------------------------------------------
const space = u => arenaOf(u) === 'space';
const once = (c, k = 'kr') => card(c.me)[k] !== G().round;
const used = (c, k = 'kr') => { card(c.me)[k] = G().round; };
const enemyBounty = p => enemyUnits(p).some(hasBounty);
/** Every upgrade (card or token) on the units, as pickUpgrade items, filtered; one choice; returns the item or null. */
function pickUpg(p, prompt, filter, o = {}) {
  const seen = new Set(), opts = [];
  for (const h of all()) for (const it of upgradesOn(h)) if (!seen.has(it.v) && filter(it)) { seen.add(it.v); opts.push({ v: it.v, u: h, label: `${nameOf(h)}: ${it.label}`, it }); }
  const v = ask1(p, prompt, opts, o);
  return v === null ? null : opts.find(x => x.v === v).it;
}
const upCtrl = it => (it.k === 'up' ? ctrlOf(it.up) : ctrlOf(it.u));
const upCost = it => (it.k === 'up' ? costOfCard(it.up) : 0);
/** Remove an upgrade item: an upgrade card to its owner's discard pile (defeated) or hand; a token is gone. */
function removeUp(it, zone = 'disc') {
  const c = card(it.u);
  if (it.k === 'up') {
    c.ups = c.ups.filter(x => x !== it.up); card(it.up).on = undefined;
    const a = REG.abil[card(it.up).id];
    moveTo(it.up, zone);
    if (a && a.onDetach && isUnit(it.u)) a.onDetach({ me: it.up, p: ownerOf(it.up), ev: { host: it.u } });
    say(`${nameOf(it.up)} ${zone === 'hand' ? 'returns to its owner\'s hand' : 'is defeated'}`);
  } else if (it.k === 'ex') { c.ex--; say(`An Experience token on ${nameOf(it.u)} is ${zone === 'hand' ? 'removed' : 'defeated'}`); } else { c.sh--; if (c.jsh > c.sh) c.jsh = c.sh; say(`A Shield token on ${nameOf(it.u)} is ${zone === 'hand' ? 'removed' : 'defeated'}`); }
  sweep();
}
/** Move an upgrade item onto another unit h (a card may change controller: p); "when attached / unattached" abilities fire. */
function moveUp(it, h, p) {
  const c = card(it.u);
  if (it.k !== 'up') { if (it.k === 'ex') { c.ex--; card(h).ex++; } else { c.sh--; if (c.jsh > c.sh) c.jsh = c.sh; card(h).sh++; } say(`A token moves from ${nameOf(it.u)} to ${nameOf(h)}`); sweep(); return; }
  const a = REG.abil[card(it.up).id] || {};
  c.ups = c.ups.filter(x => x !== it.up);
  if (a.onDetach && isUnit(it.u)) a.onDetach({ me: it.up, p: ctrlOf(it.up), ev: { host: it.u } });
  card(it.up).on = h; if (p !== undefined) card(it.up).ctrl = p;
  card(h).ups.push(it.up);
  say(`${nameOf(it.up)} moves to ${nameOf(h)}`);
  if (a.onAttach) a.onAttach({ me: it.up, p: ctrlOf(it.up), ev: { host: h } });
  sweep();
}
/** Heal up to n damage divided as p chooses among the cands (a function giving the live list). */
function healAmong(p, n, cands, prompt) {
  let left = n;
  while (left > 0) {
    const cs = cands().filter(u => card(u).d > 0);
    if (!cs.length) break;
    const t = pickUnit(p, `${prompt} (${left} left)`, cs, { may: true, hint: 'heal' });
    if (t === null) break;
    const k = num(p, `Heal how much from ${nameOf(t)}?`, 1, Math.min(left, card(t).d));
    heal(t, k); left -= k;
  }
}
/** Search the top n of p's deck for a card to play (filter, playCard options o); the rest go to the bottom at random. */
function searchPlay(p, n, filter, o = {}, prompt = 'Choose a card to play') {
  const top = topCards(p, n);
  peek(p, top);
  const u = pickUnit(p, prompt, top.filter(x => filter(x) && canPlay(p, x, o)), { may: true, hint: 'best' });
  bottomRandom(top.filter(x => x !== u));
  if (u !== null) playCard(p, u, o);
  return u;
}
/** A unit or a base, damaged or healed by n: 'b0' / 'b1' or a uid. */
const healAny = (t, n) => { if (typeof t === 'string') healBase(Number(t.slice(1)), n); else heal(t, n); };
/** "When this unit is attacked / defending" */
const defending = (u, a = atkNow()) => !!a && (a.t === u || a.t2 === u);
/** Does the unit have any keyword (printed or gained, Bounty and Smuggle count)? Boba Fett, Daimyo. */
let kwBusy = false;
function keyworded(u) {
  if (kwBusy) return false;
  kwBusy = true;
  try { return Object.keys(kwOf(u)).length > 0 || (data(u).kw || []).length > 0 || !!printedSmuggle(card(u).id) || hasBounty(u); } finally { kwBusy = false; }
}
/** A friendly unit captures an enemy non-leader unit (filter on the pair); returns whether one was captured. */
function captureWith(c, captor, filter = () => true, may = false) {
  if (captor === null || !isUnit(captor)) return false;
  const t = pick(c, `${nameOf(captor)} captures an enemy non-leader unit`, enemyUnits(ctrlOf(captor)).filter(u => nonLeader(u) && filter(u)), { may, hint: 'foe' });
  return t !== null && capture(captor, t);
}
const lkiOf = u => ({ u, id: card(u).id, ctrl: ctrlOf(u), own: ownerOf(u), unique: isUnique(u), n: nameOf(u) });
const enemyGround = c => foes(c).filter(ground);
const upgradesCount = u => card(u).ups.length + card(u).ex + card(u).sh;

// Granted Bounties for this phase (Jabba the Hutt, The Client): GRANTS[name] = { label, run }
GRANTS.jabba1 = { label: 'The next unit you play this phase costs 1 less', run: c => addFx({ k: 'cost', p: c.p, n: -1, req: { unit: true }, once: 1, until: 'phase' }) };
GRANTS.jabba2 = { label: 'The next unit you play this phase costs 2 less', run: c => addFx({ k: 'cost', p: c.p, n: -2, req: { unit: true }, once: 1, until: 'phase' }) };
GRANTS.client = { label: 'Heal 5 damage from a base', run: c => { const b = pickUnitOrBase(c.p, 'Heal 5 damage from a base', [], { hint: 'heal' }); if (b !== null) healAny(b, 5); } };
const grantBounty = (t, name) => { if (isUnit(t)) { addFx({ k: 'grant', u: t, key: 'bounty', name, until: 'phase' }); say(`${nameOf(t)} gains a Bounty for this phase`); } };
// Delayed "at the start of the regroup phase" effects (fx k 'atRegroup', name)
REG.delayed.zorii = f => { const t = pickUnit(f.p, 'Zorii Bliss: discard a card from your hand', P(f.p).hand, { hint: 'worst' }); if (t !== null) discardFromHand(f.p, t); };
REG.delayed.jetpack = f => { const c = card(f.u); if (isUnit(f.u) && c.jsh > 0) { c.jsh--; c.sh--; say(`The Jetpack's Shield token on ${nameOf(f.u)} is defeated`); } };

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
const garStat = (s, u) => (ctrlOf(u) === ctrlOf(s) && isUpgraded(u) ? { p: 1 } : null);
A.SHD_001 = {
  lead: { stat: garStat },
  unit: {
    stat: garStat,
    giveDefeatedSelf: true,
    giveDefeated: (s, u) => (ctrlOf(u) === ctrlOf(s) && isUpgraded(u) ? c => {
      const t = pick(c, 'You may return an upgrade that was attached to this unit to its owner\'s hand', (c.ev.lki.ups || []).filter(x => card(x).z === 'disc'), { may: true, hint: 'best' });
      if (t !== null) { moveTo(t, 'hand'); say(`${nameOf(t)} returns to its owner's hand`); }
    } : null),
  },
};
A.SHD_002 = {
  lead: { action: [{ label: 'Deal 2 damage to a friendly unit, then give a Shield token to it', cost: { res: 1, exh: 1 }, can: c => mine(c).length > 0, run: c => { const t = pick(c, 'Deal 2 damage to a friendly unit (then it gets a Shield token)', mine(c), { hint: 'sac' }); if (t === null) return; damage(t, 2); if (isUnit(t)) giveShield(t); } }] },
  unit: { deployed: () => {
    for (const u of all()) heal(u, card(u).d);
    for (const u of all()) damage(u, Math.floor(remaining(u) / 2), { defer: true });
    sweep();
  } },
};
const finn = (c, may) => {
  const it = pickUpg(c.p, 'Defeat a friendly upgrade on a unit (that unit gets a Shield token)', x => upCtrl(x) === c.p, { may, hint: 'sac' });
  if (!it) return;
  const h = it.u; removeUp(it);
  if (isUnit(h)) giveShield(h);
};
A.SHD_003 = {
  lead: { action: [{ label: 'Defeat a friendly upgrade on a unit; give a Shield token to that unit', cost: { exh: 1 }, can: c => all().some(h => upgradesOn(h).some(x => upCtrl(x) === c.p)), run: c => finn(c, false) }] },
  unit: { attack: c => finn(c, true) },
};
const reyExp = (c, may) => { const t = pick(c, 'Give an Experience token to a unit with 2 or less power', all().filter(u => power(u) <= 2), { may, hint: 'ally' }); if (t !== null) giveExp(t); };
A.SHD_004 = {
  lead: { action: [{ label: 'Give an Experience token to a unit with 2 or less power', cost: { res: 1, exh: 1 }, run: c => reyExp(c, false) }] },
  unit: { attack: c => reyExp(c, true) },
};
const hondoExp = c => { const t = pick(c, 'Give an Experience token to a unit', all(), { hint: 'ally' }); if (t !== null) giveExp(t); };
A.SHD_005 = {
  lead: { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.smug && !card(c.me).x, may: 'exhaust Hondo Ohnaka to give an Experience token to a unit', run: c => { exhaust(c.me); hondoExp(c); } }] },
  unit: { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.smug, may: 'give an Experience token to a unit', run: hondoExp }] },
};
const jabbaAct = (n) => ({ label: `Choose a unit: for this phase it gains "Bounty — The next unit you play this phase costs ${n} less"`, cost: { exh: 1 }, run: c => { const t = pick(c, `Choose a unit: it gains a Bounty (the next unit its collector plays costs ${n} less)`, all(), { hint: 'foe' }); if (t !== null) grantBounty(t, `jabba${n}`); } });
A.SHD_006 = {
  lead: { action: [jabbaAct(1)] },
  unit: {
    deployed: c => { const f = pick(c, 'Another friendly unit captures an enemy non-leader unit', mine(c).filter(u => u !== c.me), { hint: 'ally' }); captureWith(c, f); },
    action: [jabbaAct(2)],
  },
};
A.SHD_007 = {
  lead: { action: [{ label: 'Attack with a unit that costs 3 or less (+1/+0 if it attacks a unit)', cost: { exh: 1 }, run: c => attackWith(c.p, { filter: u => costOfCard(u) <= 3, bonusT: (u, t) => (t !== 'base' ? 1 : 0), prompt: 'Attack with a unit that costs 3 or less' }) }] },
  unit: { stat: (s, u) => { const a = atkNow(); return ctrlOf(u) === ctrlOf(s) && costOfCard(u) <= 3 && a && a.u === u && a.t !== 'base' ? { p: 1, kw: { overwhelm: true } } : null; } },
};
const bobaGive = c => { const t = pick(c, 'Give a friendly unit +1/+0 for this phase', mine(c), { hint: 'ally' }); if (t !== null) stFx(t, 1, 0); };
A.SHD_008 = {
  lead: { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.t === 'unit' && isUnit(c.ev.u) && keyworded(c.ev.u) && !card(c.me).x, may: 'exhaust Boba Fett to give a friendly unit +1/+0 for this phase', run: c => { exhaust(c.me); bobaGive(c); } }] },
  unit: { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) && keyworded(u) ? { p: 1 } : null) },
};
const hunter = (c, may) => {
  const r = pick(c, 'Reveal a resource you control', P(c.p).res, { may, hint: 'res' });
  if (r === null) return;
  say(`${seatName(c.p)} reveals ${nameOf(r)}`);
  if (!mine(c).some(u => isUnique(u) && nameOf(u) === nameOf(r))) return;
  moveTo(r, 'hand'); say(`${nameOf(r)} returns to its owner's hand`);
  const top = topCards(c.p, 1)[0];
  if (top !== undefined) { addResource(c.p, top); say(`${seatName(c.p)} puts the top card of their deck into play as a resource`); }
};
A.SHD_009 = {
  lead: { action: [{ label: 'Reveal a resource; if it shares a name with a friendly unique unit, swap it for the top card of your deck', cost: { res: 1, exh: 1 }, run: c => hunter(c, false) }] },
  unit: { attack: c => hunter(c, true) },
};
A.SHD_010 = {
  lead: { action: [{ label: 'Deal 1 damage to a unit with a Bounty (you may give it +1/+0 for this phase)', cost: { exh: 1 }, run: c => {
    const t = pick(c, 'Deal 1 damage to a unit with a Bounty', all().filter(hasBounty), { hint: 'foe' }); if (t === null) return;
    damage(t, 1);
    if (isUnit(t) && yn(c.p, `Give ${nameOf(t)} +1/+0 for this phase?`)) stFx(t, 1, 0);
  } }] },
  unit: { when: [{ ev: 'bountyCollected', if: c => c.ev.p === c.p && once(c), may: 'collect that Bounty again', run: c => { used(c); collectBounty(c.p, c.ev.lki, c.ev.b, { must: true }); } }] },
};
A.SHD_011 = {
  lead: { action: [{ label: 'Give a unit +2/+0 for this phase', cost: { exh: 1, discard: 1 }, run: c => { const t = pick(c, 'Give a unit +2/+0 for this phase', all(), { hint: 'ally' }); if (t !== null) stFx(t, 2, 0); } }] },
  unit: { stat: (s, u) => (u === s ? { p: -P(ctrlOf(s)).hand.length } : null) },
};
const mandoAttacked = (p, not) => ph().attacks.some(a => a.p === p && a.u !== not && (a.tr || []).some(t => t.toUpperCase() === 'MANDALORIAN'));
A.SHD_012 = {
  lead: { action: [{ label: 'If you attacked with a Mandalorian unit this phase, deal 1 damage to a unit', cost: { exh: 1 }, run: c => { if (!mandoAttacked(c.p)) return; const t = pick(c, 'Deal 1 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 1); } }] },
  unit: { attack: c => {
    const t = pick(c, 'You may deal 1 damage to a unit', all(), { may: true, hint: 'foe' }); if (t !== null) damage(t, 1);
    if (!mandoAttacked(c.p, c.me)) return;
    const t2 = pick(c, 'You may deal 1 more damage to a unit (you attacked with another Mandalorian this phase)', all(), { may: true, hint: 'foe' }); if (t2 !== null) damage(t2, 1);
  } },
};
const hanPlay = c => { const u = playFromHand(c.p, { filter: x => data(x).t === 'unit', reduce: 1, prompt: 'Play a unit from your hand (it costs 1 less; then 2 damage to it)' }); if (u !== null && isUnit(u)) damage(u, 2); };
A.SHD_013 = {
  lead: { action: [{ label: 'Play a unit from your hand (it costs 1 less); deal 2 damage to it', cost: { exh: 1 }, can: c => P(c.p).hand.some(u => data(u).t === 'unit' && canPlay(c.p, u, { reduce: 1 })), run: hanPlay }] },
  unit: { action: [{ label: 'Play a unit from your hand (it costs 1 less); deal 2 damage to it', can: c => P(c.p).hand.some(u => data(u).t === 'unit' && canPlay(c.p, u, { reduce: 1 })), run: hanPlay }] },
};
const cadHit = (c, n) => { const q = pickOpp(c, 'Cad Bane: which opponent chooses a unit they control?'); const t = pickUnit(q, `Cad Bane: choose a unit you control to take ${n} damage`, units(q), { hint: 'sac' }); if (t !== null) damage(t, n); };
A.SHD_014 = {
  lead: { when: [{ ev: 'played', if: c => c.ev.p === c.p && hasTrait(c.ev.u, 'Underworld') && !card(c.me).x, may: 'exhaust Cad Bane: an opponent chooses a unit they control to take 1 damage', run: c => { exhaust(c.me); cadHit(c, 1); } }] },
  unit: { when: [{ ev: 'played', if: c => c.ev.p === c.p && hasTrait(c.ev.u, 'Underworld') && once(c), may: 'an opponent chooses a unit they control to take 2 damage', run: c => { used(c); cadHit(c, 2); } }] },
};
A.SHD_015 = {
  lead: { when: [{ ev: 'regroupStart', run: c => { const [d] = discardTop(c.p, 1); if (d !== undefined) say(`${seatName(c.p)} discards ${nameOf(d)} from their deck (Doctor Aphra)`); } }] },
  unit: {
    stat: (s, u) => (u === s && new Set(P(ctrlOf(s)).disc.map(costOfCard)).size >= 5 ? { p: 3 } : null),
    deployed: c => {
      const names = new Set(P(c.p).disc.map(nameOf));
      if (names.size < 3) return;
      const got = [];
      for (let k = 0; k < 3; k++) { const t = pick(c, `Choose a card in your discard pile with a different name (${k + 1} of 3)`, P(c.p).disc.filter(u => !got.some(g => nameOf(g) === nameOf(u))), { hint: 'best' }); if (t === null) return; got.push(t); }
      const r = got[Math.floor(rnd() * got.length)];
      moveTo(r, 'hand'); say(`${nameOf(r)} returns to ${seatName(c.p)}'s hand at random`);
    },
  },
};
const fennecPlay = c => playFromHand(c.p, { filter: x => data(x).t === 'unit' && costOfCard(x) <= 4, fx: [{ k: 'kw', kw: { ambush: true }, until: 'phase' }], prompt: 'Play a unit that costs 4 or less (it gains Ambush for this phase)' });
const fennecCan = c => P(c.p).hand.some(u => data(u).t === 'unit' && costOfCard(u) <= 4 && canPlay(c.p, u));
A.SHD_016 = {
  lead: { action: [{ label: 'Play a unit that costs 4 or less from your hand; it gains Ambush for this phase', cost: { res: 1, exh: 1 }, can: c => P(c.p).hand.some(u => data(u).t === 'unit' && costOfCard(u) <= 4 && canPay(c.p, 1) && canPlay(c.p, u)), run: fennecPlay }] },
  unit: { action: [{ label: 'Play a unit that costs 4 or less from your hand; it gains Ambush for this phase', can: fennecCan, run: fennecPlay }] },
};
/** Lando Calrissian: the smuggle plays p could make now with a 2 discount: [{ r, i }]. */
const landoPlays = p => P(p).res.flatMap(r => smuggleOpts(p, r).map((sm, i) => ({ r, i: i + 1 }))).filter(x => canPlay(p, x.r, { smug: x.i, reduce: 2 }));
const lando = c => {
  const plays = landoPlays(c.p);
  const r = pick(c, 'Play a card using Smuggle (it costs 2 less)', [...new Set(plays.map(x => x.r))], { hint: 'best' });
  if (r === null) return;
  const ways = plays.filter(x => x.r === r);
  const i = ways.length === 1 ? ways[0].i : Number(choose(c.p, `Smuggle ${nameOf(r)}: which Smuggle?`, ways.map(x => [String(x.i), `Smuggle for ${smuggleOpts(c.p, r)[x.i - 1].cost}`])).slice(1));
  playCard(c.p, r, { smug: i, reduce: 2 });
  const d = pick(c, 'Defeat a resource you own and control', P(c.p).res.filter(u => ownerOf(u) === c.p), { hint: 'res' });
  if (d !== null) { moveTo(d, 'disc'); say(`${seatName(c.p)} defeats a resource`); }
};
A.SHD_017 = {
  lead: { action: [{ label: 'Play a card using Smuggle (it costs 2 less), then defeat a resource you own', cost: { exh: 1 }, can: c => landoPlays(c.p).length > 0, run: lando }] },
  unit: { action: [{ label: 'Play a card using Smuggle (it costs 2 less), then defeat a resource you own (once each round)', cost: { round: 1 }, can: c => landoPlays(c.p).length > 0, run: lando }] },
};
const mandoEx = n => c => { const t = pick(c, `Exhaust an enemy unit with ${n} or less remaining HP`, foes(c).filter(u => remaining(u) <= n), { hint: 'foe' }); if (t !== null) exhaust(t); };
A.SHD_018 = {
  lead: { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.t === 'upgrade' && !card(c.me).x, may: 'exhaust The Mandalorian to exhaust an enemy unit with 4 or less remaining HP', run: c => { exhaust(c.me); mandoEx(4)(c); } }] },
  unit: { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.t === 'upgrade', may: 'exhaust an enemy unit with 6 or less remaining HP', run: mandoEx(6) }] },
};

// ---------------------------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------------------------
const drawBounty = { label: 'Draw a card', run: c => draw(c.p, 1) };
const upgradedKw = kw => (s, u) => (u === s && isUpgraded(s) ? { kw } : null);
const otherAspect = (asp, kw) => (s, u) => (u === s && units(ctrlOf(s)).some(x => x !== s && hasAspect(x, asp)) ? { kw } : null);

A.SHD_027 = { bounty: drawBounty };
A.SHD_028 = { action: [{ label: 'Draw a card', cost: { exh: 1, dmgFriendly: 1 }, run: c => draw(c.p, 1) }] };
A.SHD_031 = { action: [{ label: 'Choose a unit: for this phase it gains "Bounty — Heal 5 damage from a base"', cost: { exh: 1 }, run: c => { const t = pick(c, 'Choose a unit: it gains "Bounty — Heal 5 damage from a base" for this phase', all(), { hint: 'foe' }); if (t !== null) grantBounty(t, 'client'); } }] };
A.SHD_032 = { attack: c => { const e = pick(c, 'You may give a Shield token to an enemy unit (then to a friendly unit)', foes(c), { may: true, hint: 'foe' }); if (e === null) return; giveShield(e); const f = pick(c, 'Give a Shield token to a friendly unit', mine(c), { hint: 'ally' }); if (f !== null) giveShield(f); } };
A.SHD_033 = { bounty: { label: 'Deal 5 damage to a base', if: u => !!card(u).x, run: c => { const b = pickUnitOrBase(c.p, 'Deal 5 damage to a base', [], { hint: 'foe' }); if (b !== null) hitAny(b, 5, c.p); } } };
A.SHD_034 = { stat: upgradedKw({ sentinel: true }) };
A.SHD_035 = { defend: c => { const t = pick(c, 'You may give an Experience token to a unit', all(), { may: true, hint: 'ally' }); if (t !== null) giveExp(t); } };
A.SHD_036 = { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) && nonLeader(u) ? { kw: { grit: true } } : null) };
A.SHD_037 = { stat: (s, u) => (ctrlOf(u) !== ctrlOf(s) && nonLeader(u) ? { p: -2, h: -2 } : null) };
A.SHD_038 = { fromDisc: (u, p) => (ph().defeated.some(x => x.ctrl !== p) ? {} : null) };
A.SHD_040 = { played: c => { const t = pick(c, 'Give an Experience token to a unit', all(), { hint: 'ally' }); if (t !== null) giveExp(t); } };
A.SHD_041 = { attack: c => {
  const [d] = discardTop(c.p, 1); if (d === undefined) return;
  say(`${seatName(c.p)} discards ${nameOf(d)} from their deck`);
  if (aspectsOf(d).some(a => aspectsOf(P(c.p).base).includes(a))) { moveTo(d, 'hand'); say(`${nameOf(d)} returns to ${seatName(c.p)}'s hand`); }
} };
A.SHD_042 = { stat: (s, u) => (u === s && defending(s) ? { p: 2 } : null) };
A.SHD_044 = { played: c => { const t = pick(c, 'You may return an upgrade from your discard pile to your hand', P(c.p).disc.filter(u => data(u).t === 'upgrade'), { may: true, hint: 'best' }); if (t !== null) { moveTo(t, 'hand'); say(`${nameOf(t)} returns to ${seatName(c.p)}'s hand`); } } };
A.SHD_045 = { attack: c => { const it = pickUpg(c.p, 'You may defeat a Shield token on a friendly unit (that unit gets 2 Experience tokens)', x => x.k === 'sh' && ctrlOf(x.u) === c.p, { may: true, hint: 'ally' }); if (!it) return; removeUp(it); if (isUnit(it.u)) giveExp(it.u, 2); } };
A.SHD_046 = {
  ignoreAsp: (u, p) => (controls(p, 'Kylo Ren') ? ['Heroism'] : null),
  attack: c => { const t = pick(c, 'You may heal 2 damage from a unit (a non-Heroism unit also gets a Shield token)', all(), { may: true, hint: 'heal' }); if (t === null) return; heal(t, 2); if (!hasAspect(t, 'Heroism')) giveShield(t); },
};
A.SHD_047 = { played: c => { for (const u of pickMany(c.p, 'Give a Shield token to a Mandalorian unit', all().filter(x => hasTrait(x, 'Mandalorian')), 3, { hint: 'ally' })) giveShield(u); } };
A.SHD_048 = { attack: c => { const n = card(c.me).d; const t = pick(c, `You may heal ${n} damage from another unit`, all().filter(u => u !== c.me), { may: true, hint: 'heal' }); if (t !== null) heal(t, n); } };
A.SHD_049 = { played: c => { const t = pick(c, 'You may heal all damage from a unit that costs 2 or less and give 2 Shield tokens to it', all().filter(u => costOfCard(u) <= 2), { may: true, hint: 'ally' }); if (t === null) return; heal(t, card(t).d); giveShield(t, 2); } };
A.SHD_050 = { played: c => { const t = pick(c, 'You may defeat a unit with 5 or less remaining HP', all().filter(u => remaining(u) <= 5), { may: true, hint: 'foe' }); if (t !== null) defeat(t); } };
A.SHD_052 = { stat: (s, u) => (u === s && enemyUnits(ctrlOf(s)).some(isUpgraded) ? { kw: { sentinel: true } } : null) };
A.SHD_056 = { stat: (s, u) => (u === s && isUpgraded(s) ? { p: 1, h: 1 } : null) };
A.SHD_057 = { attack: c => {
  const top = topCards(c.p, 1)[0]; if (top === undefined || !yn(c.p, 'Reveal the top card of your deck?')) return;
  say(`${seatName(c.p)} reveals ${nameOf(top)}`);
  if (data(top).t === 'unit') return;
  const t = pick(c, 'Give an Experience token to another unit', all().filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) giveExp(t);
} };
A.SHD_058 = {
  bounty: { label: 'Deal 3 damage to a unit', run: c => { const t = pick(c, 'Deal 3 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 3); } },
  defeated: c => { const t = pick(c, 'Give 2 Experience tokens to a friendly unit', mine(c), { hint: 'ally' }); if (t !== null) giveExp(t, 2); },
};
A.SHD_059 = { completes: c => { if (!c.ev.defeated) return; const t = pick(c, 'Heal up to 2 damage from a unit', all().filter(isDamaged), { may: true, hint: 'heal' }); if (t !== null) heal(t, num(c.p, 'Heal how much?', 1, Math.min(2, card(t).d))); } };
const gauntlet = c => {
  const it = pickUpg(c.p, 'You may attach an upgrade on a unit to another eligible unit controlled by the same player', x => movable(x).length > 0, { may: true, hint: 'any' });
  if (!it) return;
  const h = pick(c, 'Attach it to', movable(it), { hint: 'ally' });
  if (h !== null) moveUp(it, h);
};
const movable = it => units(ctrlOf(it.u)).filter(h => h !== it.u && (it.k !== 'up' || upgradeHosts(ctrlOf(it.up), it.up).includes(h)));
A.SHD_064 = { played: gauntlet, attack: gauntlet };
A.SHD_067 = {
  played: c => { const cands = P(c.p).hand.filter(u => data(u).t === 'upgrade' && canPlay(c.p, u, { reduce: 2 })); const u = pick(c, 'You may play an upgrade from your hand (it costs 2 less)', cands, { may: true, hint: 'best' }); if (u !== null) playCard(c.p, u, { reduce: 2 }); },
  when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.t === 'upgrade' && c.ev.host === c.me, run: c => { const t = pick(c, 'Give an enemy unit -2/-2 for this phase', foes(c), { hint: 'foe' }); if (t !== null) stFx(t, -2, -2); } }],
};
A.SHD_080 = {
  played: c => healBase(c.p, 1),
  action: [{ label: 'Deal 1 damage to a ground unit', cost: { exh: 1, bounceSelf: 1 }, run: c => { const t = pick(c, 'Deal 1 damage to a ground unit', all().filter(ground), { hint: 'foe' }); if (t !== null) damage(t, 1); } }],
};
A.SHD_082 = { played: c => { const t = pick(c, 'You may give an Experience token to another unit that costs 3 or less', all().filter(u => u !== c.me && costOfCard(u) <= 3), { may: true, hint: 'ally' }); if (t !== null) giveExp(t); } };
A.SHD_084 = { when: [{ ev: 'combatDamaged', if: c => c.ev.u === c.me, run: c => giveExp(c.me) }] };
A.SHD_086 = { stat: (s, u) => (u === s && hasInitiative(ctrlOf(s)) ? { p: 2 } : null) };
A.SHD_087 = { action: [
  { label: 'This unit gets +1/+0 for this phase', cost: { res: 2 }, run: c => stFx(c.me, 1, 0) },
  { label: 'Deal damage equal to his power to an enemy ground unit', cost: { exh: 1 }, run: c => { const t = pick(c, `Deal ${power(c.me)} damage to an enemy ground unit`, enemyGround(c), { hint: 'foe' }); if (t !== null) damage(t, power(c.me)); } },
] };
/** Enemy non-leader units in play that attacked p's base this phase. */
const raiders = p => [...new Set(ph().attacks.filter(a => a.t === 'base' && a.p !== p).map(a => a.u))].filter(u => isUnit(u) && ctrlOf(u) !== p && nonLeader(u));
A.SHD_088 = { attack: c => {
  const t = pick(c, 'Choose an enemy non-leader unit that attacked your base this phase', raiders(c.p), { hint: 'foe' }); if (t === null) return;
  const f = pick(c, `A friendly unit in the same arena captures ${nameOf(t)}`, mine(c).filter(u => arenaOf(u) === arenaOf(t)), { hint: 'ally' });
  if (f !== null) capture(f, t);
} };
A.SHD_090 = { attack: c => {
  const t = pick(c, 'You may choose another friendly UNDERWORLD unit: the damage dealt to Maul in this attack is dealt to it instead', mine(c).filter(u => u !== c.me && hasTrait(u, 'Underworld')), { may: true, hint: 'sac' });
  if (t !== null && G().atk && G().atk.t !== 'base') { G().atk.redirect = t; say(`${nameOf(t)} will take the damage for Maul`); }
} };
const rancor = c => {
  const f = pick(c, 'Deal 3 damage to another friendly ground unit', mine(c).filter(u => u !== c.me && ground(u)), { hint: 'sac' });
  const e = pick(c, 'Deal 3 damage to an enemy ground unit', enemyGround(c), { hint: 'foe' });
  if (f !== null) damage(f, 3, { defer: true }); if (e !== null) damage(e, 3, { defer: true }); sweep();
};
A.SHD_091 = { costSelf: (u, p) => (controls(p, 'Jabba the Hutt') ? -1 : 0), played: rancor, attack: rancor };
A.SHD_092 = { played: c => {
  const enemies = a => foes(c).filter(u => nonLeader(u) && arenaOf(u) === a);
  const chosen = [];
  for (;;) {
    const cands = mine(c).filter(u => !chosen.includes(u) && enemies(arenaOf(u)).length > chosen.filter(x => arenaOf(x) === arenaOf(u)).length);
    const f = pick(c, 'Choose a friendly unit: it captures an enemy non-leader unit in its arena', cands, { may: true, hint: 'ally' });
    if (f === null) break;
    chosen.push(f);
  }
  for (const f of chosen) captureWith(c, f, u => arenaOf(u) === arenaOf(f));
} };
A.SHD_095 = { bounty: drawBounty };
A.SHD_096 = { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.t === 'unit' && c.ev.u !== c.me, run: c => giveExp(c.me) }] };
A.SHD_097 = { attack: c => { const t = pick(c, 'Give another friendly unit +2/+2 for this phase', mine(c).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) stFx(t, 2, 2); } };
A.SHD_099 = { played: c => {
  const d = pick(c, 'You may discard a card from your hand (a unit in play with its name gets 2 Experience tokens)', P(c.p).hand, { may: true, hint: 'worst' }); if (d === null) return;
  discardFromHand(c.p, d);
  const t = pick(c, `Give 2 Experience tokens to a unit named ${nameOf(d)}`, all().filter(u => nameOf(u) === nameOf(d)), { hint: 'ally' }); if (t !== null) giveExp(t, 2);
} };
A.SHD_101 = { played: c => { attackWith(c.p, { may: true, p: hasInitiative(c.p) ? 2 : 0, prompt: `You may attack with a unit${hasInitiative(c.p) ? ' (+2/+0: you have the initiative)' : ''}` }); } };
A.SHD_102 = { played: c => { const t = pick(c, 'Choose a card in your discard pile that shares a name with a unit you control: it becomes a resource', P(c.p).disc.filter(u => mine(c).some(x => nameOf(x) === nameOf(u))), { may: true, hint: 'best' }); if (t !== null) { addResource(c.p, t); say(`${seatName(c.p)} puts ${nameOf(t)} into play as a resource`); } } };
const rieekan = c => { const t = pick(c, 'Choose a friendly unit: an Experience token if it has Sentinel, else it gains Sentinel for this phase', mine(c), { hint: 'ally' }); if (t === null) return; if (hasKw(t, 'sentinel')) giveExp(t); else { kwFx(t, { sentinel: true }); say(`${nameOf(t)} gains Sentinel for this phase`); } };
A.SHD_103 = { played: rieekan, attack: rieekan };
A.SHD_107 = { defeated: c => {
  const r = pick(c, 'You may defeat a friendly resource (then Enterprising Lackeys becomes a resource)', P(c.p).res, { may: true, hint: 'res' }); if (r === null) return;
  moveTo(r, 'disc'); say(`${seatName(c.p)} defeats a resource`);
  if (card(c.me).z === 'disc') { addResource(c.p, c.me); say('Enterprising Lackeys goes into play as a resource'); }
} };
A.SHD_112 = { stat: otherAspect('Command', { sentinel: true }) };
A.SHD_113 = { played: c => { if (c.ev.o && c.ev.o.smug) giveExp(c.me, 3); } };
A.SHD_114 = { played: c => {
  const q = pickOpp(c, 'Scanning Officer: reveal 3 resources of which opponent?', { hint: 'foe' });   // one opponent's (GUESSES)
  const pool = P(q).res.slice();
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const shown = pool.slice(0, 3);
  if (!shown.length) return;
  say(`${seatName(c.p)} reveals ${shown.map(nameOf).join(', ')} among ${seatName(q)}'s resources`);
  const hit = shown.filter(r => smuggleOpts(q, r).length > 0);
  for (const r of hit) { moveTo(r, 'disc'); say(`${nameOf(r)} is defeated`); }
  for (let k = 0; k < hit.length; k++) { const top = topCards(q, 1)[0]; if (top === undefined) break; addResource(q, top); say(`${seatName(q)} puts the top card of their deck into play as a resource`); }
} };
A.SHD_115 = { defeated: c => {
  const got = searchTop(c.p, 10, u => data(u).t === 'unit' && costOfCard(u) <= 2, 1, 'discard');
  for (const u of got) { moveTo(u, 'disc'); say(`${seatName(c.p)} discards ${nameOf(u)}: they may play it from their discard pile for free this phase`); addFx({ k: 'playDisc', p: c.p, u, free: true, until: 'phase' }); }
} };
A.SHD_116 = { bounty: { label: 'Put the top card of your deck into play as a resource', run: c => { const top = topCards(c.p, 1)[0]; if (top !== undefined) { addResource(c.p, top); say(`${seatName(c.p)} puts the top card of their deck into play as a resource`); } } } };
A.SHD_117 = { costSelf: (u, p) => (enemyBounty(p) ? -1 : 0) };
A.SHD_118 = { attack: c => { const t = pick(c, 'You may exhaust another friendly unit (this unit gets +3/+0 for this attack)', mine(c).filter(u => u !== c.me && !card(u).x), { may: true, hint: 'sac' }); if (t === null) return; exhaust(t); stFx(c.me, 3, 0, 'attack'); } };
A.SHD_120 = { played: c => captureWith(c, c.me, ground) };
A.SHD_122 = { defeats: c => { const t = c.ev.t; if (!c.ev.leader && card(t).z === 'disc') { addResource(c.p, t); say(`${seatName(c.p)} puts ${nameOf(t)} into play as a resource`); } } };
A.SHD_133 = { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.t === 'upgrade' && c.ev.host !== undefined && isUnit(c.ev.host), may: 'deal 1 damage to the upgraded unit', run: c => damage(c.ev.host, 1) }] };
A.SHD_134 = { bounty: drawBounty };
A.SHD_135 = { fromDisc: (u, p) => (ph().discarded.some(x => x.u === u && x.p === p) && !ph().played[p].includes(u) ? {} : null) };
A.SHD_137 = { when: [{ ev: 'unitDefeated', if: c => c.ev.ctrl !== c.p && c.ev.upgraded && once(c), may: 'ready Punishing One', run: c => { used(c); ready(c.me); } }] };
A.SHD_138 = {
  stat: (s, u) => { const a = atkNow(); return u === s && a && a.u === s && a.t !== 'base' && isUnit(a.t) && hasBounty(a.t) ? { p: 3, kw: { overwhelm: true } } : null; },
  defeats: c => draw(c.p, 1),
};
A.SHD_139 = {
  played: c => { if (enemyBounty(c.p) && yn(c.p, 'Ready Krrsantan?')) ready(c.me); },
  attack: c => { const n = card(c.me).d; const t = pick(c, 'Choose a ground unit', all().filter(ground), { hint: 'foe' }); if (t !== null && n && yn(c.p, `Deal ${n} damage to ${nameOf(t)}?`)) damage(t, n); },
};
A.SHD_140 = { played: c => { if (enemyBounty(c.p)) giveExp(c.me); } };
A.SHD_141 = {
  ignoreAsp: (u, p) => (controls(p, 'Rey') ? ['Villainy'] : null),
  attack: c => { const t = pick(c, 'Give a unit +2/+0 for this phase (a non-Villainy unit also gets an Experience token)', all(), { hint: 'ally' }); if (t === null) return; stFx(t, 2, 0); if (!hasAspect(t, 'Villainy')) giveExp(t); },
};
const preVizsla = c => {
  const it = pickUpg(c.p, 'You may pay the cost of an upgrade on another non-VEHICLE unit (take control of it and attach it to Pre Vizsla)', x => x.k === 'up' && x.u !== c.me && !hasTrait(x.u, 'Vehicle') && canPay(c.p, costOfCard(x.up)), { may: true, hint: 'foe' });
  if (!it) return;
  pay(c.p, costOfCard(it.up)); say(`${seatName(c.p)} pays ${costOfCard(it.up)} for ${nameOf(it.up)}`);
  if (isUnit(c.me) && upgradeHosts(c.p, it.up).includes(c.me)) moveUp(it, c.me, c.p); else removeUp(it);
};
A.SHD_142 = { played: preVizsla, attack: preVizsla };
A.SHD_147 = { combat: c => { if (!c.ev.toBase) return; const it = pickUpg(c.p, 'You may defeat an upgrade that costs 2 or less', x => x.k === 'up' && costOfCard(x.up) <= 2, { may: true, hint: 'foe' }); if (it) removeUp(it); } };
A.SHD_148 = { played: c => { if (c.ev.o && c.ev.o.smug) ready(c.me); } };
A.SHD_150 = { attack: c => { if (!isUpgraded(c.me)) return; const t = pick(c, 'You may deal 2 damage to a ground unit', all().filter(ground), { may: true, hint: 'foe' }); if (t !== null) damage(t, 2); } };
A.SHD_151 = { attack: c => { if (P(defender(c)).res.length > P(c.p).res.length) stFx(c.me, 2, 0, 'attack'); } };
A.SHD_153 = { attack: c => {
  const ds = pickMany(c.p, 'Discard a card from your hand (for each, choose a different option)', P(c.p).hand, 3, { hint: 'worst' });
  if (!ds.length) return;
  for (const d of ds) discardFromHand(c.p, d);
  const modes = [
    ['dmg', 'Deal 2 damage to a unit or base', () => { const t = pickUnitOrBase(c.p, 'Deal 2 damage to a unit or base', all(), { hint: 'foe' }); if (t !== null) hitAny(t, 2, c.p); }],
    ['up', 'Defeat an upgrade', () => { const it = pickUpg(c.p, 'Defeat an upgrade', () => true, { hint: 'foe' }); if (it) removeUp(it); }],
    ['disc', 'An opponent discards a card from their hand', () => { const q = pickOpp(c, 'Poe Dameron: which opponent discards a card?'); const t = pickUnit(q, 'Discard a card from your hand', P(q).hand, { hint: 'worst' }); if (t !== null) discardFromHand(q, t); }],
  ];
  let left = modes.slice();
  for (let k = 0; k < ds.length && left.length; k++) {
    const v = left.length === 1 ? `s${left[0][0]}` : choose(c.p, `Poe Dameron: choose an option (${k + 1} of ${ds.length})`, left.map(m => [m[0], m[1]]));
    const m = left.find(x => `s${x[0]}` === v); left = left.filter(x => x !== m);
    say(`${seatName(c.p)} chooses: ${m[1]}`); m[2](); sweep();
  }
} };
A.SHD_154 = { played: c => {
  const r = pick(c, 'You may defeat a friendly resource (then deal 5 damage to a ground unit)', P(c.p).res, { may: true, hint: 'res' }); if (r === null) return;
  moveTo(r, 'disc'); say(`${seatName(c.p)} defeats a resource`);
  const t = pick(c, 'Deal 5 damage to a ground unit', all().filter(ground), { hint: 'foe' }); if (t !== null) damage(t, 5);
} };
A.SHD_157 = { defeated: c => { const n = players().filter(q => card(P(q).base).d >= 15).length; if (n) draw(c.p, n); } };
A.SHD_158 = { played: c => { for (const u of all().filter(x => x !== c.me && ground(x))) damage(u, 2, { defer: true }); sweep(); } };
A.SHD_160 = { played: c => { for (const q of opps(c)) damageBase(q, 1, { by: c.p }); damageBase(c.p, 1); } };
A.SHD_161 = {
  played: c => { if (c.ev.o && c.ev.o.from === 'hand' && isUnit(c.me)) takeControl(c.me, pickOpp(c, 'Stolen Landspeeder: which opponent takes control of it?')); },
  bounty: { label: 'If you own this unit, play it from your discard pile for free and give it an Experience token', run: c => {
    if (ownerOf(c.me) !== c.p || card(c.me).z !== 'disc') return;
    playCard(c.p, c.me, { free: true });
    if (isUnit(c.me)) giveExp(c.me);
  } },
};
A.SHD_163 = { when: [{ ev: 'discarded', if: c => c.ev.from === 'hand' && once(c), may: 'deal 2 damage to a unit or base', run: c => { used(c); const t = pickUnitOrBase(c.p, 'Deal 2 damage to a unit or base', all(), { hint: 'foe' }); if (t !== null) hitAny(t, 2, c.p); } }] };
A.SHD_164 = { defeated: c => { const t = pickUnitOrBase(c.p, 'Deal 1 damage to a unit or base', all(), { hint: 'foe' }); if (t !== null) hitAny(t, 1, c.p); } };
A.SHD_165 = { bounty: { label: 'Heal 5 damage from your base', if: u => !!card(u).x, run: c => healBase(c.p, 5) } };
A.SHD_167 = { bounty: { label: 'Deal 2 damage to a unit', run: c => { const t = pick(c, 'Deal 2 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 2); } } };
A.SHD_168 = { stat: otherAspect('Aggression', { raid: 2 }) };
A.SHD_169 = { stat: upgradedKw({ overwhelm: true }) };
A.SHD_170 = {
  captureInstead: c => { say('IG-11 cannot be captured: he is defeated and deals 3 damage to each enemy ground unit'); defeat(c.me); for (const u of enemyUnits(c.p).filter(ground)) damage(u, 3, { defer: true }); sweep(); },
  attack: c => { const t = pick(c, 'You may deal 3 damage to a damaged ground unit', all().filter(u => ground(u) && isDamaged(u)), { may: true, hint: 'foe' }); if (t !== null) damage(t, 3); },
};
const rivals = c => { const t = pick(c, 'You may deal 2 damage to a unit with a Bounty', all().filter(hasBounty), { may: true, hint: 'foe' }); if (t !== null) damage(t, 2); };
A.SHD_171 = { played: rivals, attack: rivals };
A.SHD_172 = { when: [{ ev: 'played', if: c => c.ev.p !== c.p, may: 'deal damage equal to that card\'s cost to their base or a ground unit they control', run: c => {
  const q = c.ev.p, n = c.ev.printed;
  const t = pickUnitOrBase(c.p, `Deal ${n} damage to ${seatName(q)}'s base or a ground unit they control`, units(q).filter(ground), { bases: [q], hint: 'foe' });
  if (t !== null) hitAny(t, n, c.p);
} }] };
A.SHD_183 = { attack: c => { for (const t of [c.ev.t, c.ev.t2]) if (t !== undefined && t !== 'base' && isUnit(t)) exhaust(t); } };
A.SHD_184 = { played: c => {
  const q = pickOpp(c, 'Bazine Netal: look at which opponent\'s hand?'); peek(c.p, P(q).hand); say(`${seatName(c.p)} looks at ${seatName(q)}'s hand`);
  const t = pickUnit(c.p, `${seatName(q)}'s hand: you may discard a card (they draw a card)`, P(q).hand, { may: true, hint: 'foe' });
  if (t !== null) { discardFromHand(q, t); draw(q, 1); }
} };
A.SHD_185 = { bounty: { label: 'Ready up to 12 resources', run: c => { let k = 0; for (const r of P(c.p).res) if (card(r).x && k < 12) { card(r).x = 0; k++; } if (k) say(`${seatName(c.p)} readies ${k} resources`); } } };
A.SHD_186 = { stat: (s, u) => (u === s && enemyBounty(ctrlOf(s)) ? { kw: { shielded: true } } : null) };
A.SHD_187 = { enemyProof: true };
A.SHD_188 = { stat: (s, u) => (ctrlOf(u) === ctrlOf(s) && nameOf(u) === 'Zuckuss' ? { p: 1, h: 1, kw: { ambush: true } } : null) };
A.SHD_189 = { played: c => { const n = foes(c).reduce((k, u) => k + upgradesCount(u), 0); const t = pick(c, `You may ready another unit with ${n} or less power`, all().filter(u => u !== c.me && power(u) <= n), { may: true, hint: 'ally' }); if (t !== null) ready(t); } };
A.SHD_190 = { stat: (s, u) => (ctrlOf(u) === ctrlOf(s) && nameOf(u) === '4-LOM' ? { p: 1, h: 1, kw: { saboteur: true } } : null) };
const xanadu = c => {
  const t = pick(c, 'You may return another friendly non-leader UNDERWORLD unit to its owner\'s hand (then exhaust an enemy unit or resource)', mine(c).filter(u => u !== c.me && nonLeader(u) && hasTrait(u, 'Underworld')), { may: true, hint: 'sac' });
  if (t === null || !bounce(t)) return;
  const q = pickOpp(c, 'Xanadu Blood: exhaust a unit or resource of which opponent?', { hint: 'foe', filter: x => P(x).res.some(r => !card(r).x) || units(x).length > 0 });
  const opts = [];
  if (P(q).res.some(r => !card(r).x)) opts.push(['res', 'Exhaust an enemy resource']);
  if (units(q).length) opts.push(['unit', 'Exhaust an enemy unit']);
  if (!opts.length) return;
  const v = opts.length === 1 ? `s${opts[0][0]}` : choose(c.p, 'Xanadu Blood', opts);
  if (v === 'sres') { const r = P(q).res.find(x => !card(x).x); exhaust(r); say(`${seatName(c.p)} exhausts an enemy resource`); } else { const u = pick(c, 'Exhaust an enemy unit', units(q), { hint: 'foe' }); if (u !== null) exhaust(u); }
};
A.SHD_191 = { played: xanadu, attack: xanadu };
A.SHD_192 = { played: c => {
  const t = pick(c, 'Choose a captured card guarded by a unit you control: you may play it for free under your control', mine(c).flatMap(capturedBy).filter(u => canPlay(c.p, u, { free: true })), { may: true, hint: 'best' });
  if (t !== null) playCard(c.p, t, { free: true });
} };
A.SHD_195 = { bounty: drawBounty };
A.SHD_196 = { action: [{ label: 'Exhaust an enemy unit', cost: { exh: 1 }, run: c => { const t = pick(c, 'Exhaust an enemy unit', foes(c), { hint: 'foe' }); if (t !== null) exhaust(t); } }] };
A.SHD_197 = { played: c => {
  const caps = all().flatMap(capturedBy);
  const t = pick(c, 'You may rescue a captured card (if you don\'t, L3-37 gets a Shield token)', caps, { may: true, hint: 'best' });
  if (t !== null) rescue(t); else giveShield(c.me);
} };
A.SHD_198 = {
  noPenalty: (s, p, u) => ctrlOf(s) === p && data(u).t === 'unit' && hasTrait(u, 'Clone') && !ph().played[p].some(x => x !== u && hasTrait(x, 'Clone')),
  played: c => searchTop(c.p, 5, u => hasTrait(u, 'Clone'), 1),
};
A.SHD_199 = { attack: c => { const q = pickPlayer(c.p, 'You may ready a resource: whose?', { may: true, hint: 'me' }); if (q === null) return; const r = P(q).res.find(u => card(u).x); if (r !== undefined) { ready(r); say(`${seatName(q)} readies a resource`); } } };
A.SHD_201 = { attack: c => { const t = pick(c, 'You may exhaust a ground unit', all().filter(ground), { may: true, hint: 'foe' }); if (t !== null) exhaust(t); } };
A.SHD_202 = {
  played: c => { const q = pickOpp(c, 'Qi\'ra: look at which opponent\'s hand?'); peek(c.p, P(q).hand); say(`${seatName(c.p)} looks at ${seatName(q)}'s hand`); const n = nameACard(c, 'Name a card: it costs 3 more for your opponents to play while Qi\'ra is in play'); card(c.me).qname = n; say(`${seatName(c.p)} names ${n}`); },
  costMod: (s, p, u) => (ctrlOf(s) !== p && card(s).qname === nameOf(u) ? 3 : 0),
};
A.SHD_203 = { attack: c => { draw(c.p, 1); addFx({ k: 'atRegroup', name: 'zorii', p: c.p }); } };
A.SHD_204 = { stat: (s, u) => (u === s && card(s).pf === 'hand' ? { kw: { ambush: true } } : null) };
A.SHD_209 = { played: c => { const it = pickUpg(c.p, 'You may return a non-unique upgrade to its owner\'s hand', x => x.k !== 'up' || !isUnique(x.up), { may: true, hint: 'foe' }); if (it) removeUp(it, 'hand'); } };
A.SHD_211 = { bounty: { label: 'Exhaust a unit', run: c => { const t = pick(c, 'Exhaust a unit', all(), { hint: 'foe' }); if (t !== null) exhaust(t); } } };
A.SHD_212 = { stat: otherAspect('Cunning', { shielded: true }) };
A.SHD_213 = { played: c => {
  if (!(c.ev.o && c.ev.o.smug) || !isUnit(c.me)) return;
  const q = pickOpp(c, 'DJ: take control of a resource of which opponent?', { hint: 'foe', filter: x => P(x).res.length > 0 }); const rs = P(q).res; if (!rs.length) return;
  const rdy = rs.filter(r => !card(r).x), from = rdy.length ? rdy : rs;
  const r = from[Math.floor(rnd() * from.length)];
  controlResource(r, c.p);
  addFx({ k: 'returnRes', src: c.me, r });
} };
A.SHD_214 = { played: c => {
  const r = pick(c, 'You may return a resource you control to its owner\'s hand', P(c.p).res, { may: true, hint: 'res' }); if (r === null) return;
  moveTo(r, 'hand'); say(`A resource returns to ${seatName(ownerOf(r))}'s hand`);
  const top = topCards(c.p, 1)[0];
  if (top !== undefined && yn(c.p, 'Put the top card of your deck into play as a resource?')) { addResource(c.p, top); say(`${seatName(c.p)} puts the top card of their deck into play as a resource`); }
} };
A.SHD_215 = { played: c => { if (!mine(c).some(u => u !== c.me && hasTrait(u, 'Underworld'))) return; const t = pick(c, 'Give an enemy unit -3/-0 for this phase', foes(c), { hint: 'foe' }); if (t !== null) stFx(t, -3, 0); } };
A.SHD_216 = { attack: c => { const t = c.ev.t; if (t !== 'base' && isUnit(t) && hasBounty(t)) stFx(t, -4, 0, 'attack'); } };
A.SHD_217 = { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.t !== 'unit' && once(c), run: c => {
  const t = pick(c, `You may exhaust a unit that costs ${c.ev.printed} or less`, all().filter(u => costOfCard(u) <= c.ev.printed), { may: true, hint: 'foe' });
  if (t !== null) { used(c); exhaust(t); }
} }] };
A.SHD_219 = { stat: (s, u) => { const a = atkNow(); return a && defending(u, a) && a.o.ambush && ctrlOf(a.u) === ctrlOf(s) && ctrlOf(u) !== ctrlOf(s) ? { p: -3 } : null; } };
A.SHD_220 = { attack: c => { const t = c.ev.t; if (t === 'base' || !isUnit(t)) return; const n = new Set(P(c.p).disc.map(costOfCard)).size; if (n) damage(t, n); } };
A.SHD_234 = { stat: (s, u) => { const a = atkNow(); return u === s && a && a.u === s ? { kw: { first: true } } : null; } };
A.SHD_235 = { played: c => { const t = pick(c, 'Deal 2 damage to a friendly unit', mine(c), { hint: 'sac' }); if (t !== null) damage(t, 2); } };
A.SHD_239 = { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.t === 'unit' && c.ev.u !== c.me && hasTrait(c.ev.u, 'Bounty Hunter') && isUnit(c.ev.u) && once(c), may: 'deal 1 damage to that Bounty Hunter to ready Toro Calican', run: c => { used(c); damage(c.ev.u, 1); ready(c.me); } }] };
A.SHD_241 = { when: [{ ev: 'attackBegins', if: c => c.ev.t === 'base' && isUnit(c.ev.u) && ctrlOf(c.ev.u) !== c.p, run: c => { const a = arenaOf(c.ev.u); const t = pick(c, 'Give a Shield token to a friendly unit in the same arena as the attacker', mine(c).filter(u => arenaOf(u) === a), { hint: 'ally' }); if (t !== null) giveShield(t); } }] };
A.SHD_242 = { played: c => {
  if (!controls(c.p, 'Moff Gideon')) return;
  const t = pick(c, 'Play a Villainy unit that costs 3 or less from your hand or discard pile for free', [...P(c.p).hand, ...P(c.p).disc].filter(u => data(u).t === 'unit' && hasAspect(u, 'Villainy') && costOfCard(u) <= 3 && canPlay(c.p, u, { free: true })), { hint: 'best' });
  if (t !== null) playCard(c.p, t, { free: true });
} };
A.SHD_245 = { played: c => searchTop(c.p, 5, u => data(u).t === 'upgrade', 1) };
A.SHD_246 = { attack: c => {
  const q = pickOpp(c, 'Grey Squadron Y-Wing: which opponent chooses a unit or base they control?');
  const t = pickUnitOrBase(q, 'Grey Squadron Y-Wing: choose a unit or base you control (it may take 2 damage)', units(q), { bases: [q], hint: 'sac' });
  if (t !== null && yn(c.p, `Deal 2 damage to ${typeof t === 'string' ? `${seatName(q)}'s base` : nameOf(t)}?`)) hitAny(t, 2, c.p);
} };
A.SHD_247 = { stat: upgradedKw({ sentinel: true }) };
A.SHD_248 = { giveSmuggle: (s, u, p) => (ctrlOf(u) === p ? { cost: costOfCard(u) + 2, asp: aspectsOf(u).slice(), gained: true } : null) };
A.SHD_249 = { played: c => { if (mine(c).some(u => u !== c.me && hasTrait(u, 'Wookiee'))) draw(c.p, 1); } };
A.SHD_250 = { when: [{ ev: 'combatDamaged', if: c => c.ev.alive && isUnit(c.ev.u) && ctrlOf(c.ev.u) === c.p && hasTrait(c.ev.u, 'Wookiee'), run: c => { const t = pick(c, `${nameOf(c.ev.u)} deals ${c.ev.n} damage to an enemy ground unit`, enemyGround(c), { hint: 'foe' }); if (t !== null) damage(t, c.ev.n, { src: c.ev.u }); } }] };
A.SHD_254 = { played: c => { if (!mine(c).some(u => u !== c.me && hasTrait(u, 'Bounty Hunter'))) return; const t = pick(c, 'You may deal 2 damage to a ground unit', all().filter(ground), { may: true, hint: 'foe' }); if (t !== null) damage(t, 2); } };
A.SHD_255 = { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.u !== c.me && hasTrait(c.ev.u, 'Underworld'), may: 'deal 1 damage to a base', run: c => { const b = pickUnitOrBase(c.p, 'Deal 1 damage to a base', [], { hint: 'foe' }); if (b !== null) hitAny(b, 1, c.p); } }] };
A.SHD_256 = { anyAction: [{ label: 'Take control of this unit', cost: { res: 4 }, run: c => takeControl(c.me, c.p) }] };
A.SHD_258 = { played: c => { const t = pick(c, 'You may give an Experience token to another Mandalorian unit', all().filter(u => u !== c.me && hasTrait(u, 'Mandalorian')), { may: true, hint: 'ally' }); if (t !== null) giveExp(t); } };
A.SHD_260 = { played: c => { const t = pick(c, 'You may return an UNDERWORLD card from your discard pile to your hand', P(c.p).disc.filter(u => hasTrait(u, 'Underworld')), { may: true, hint: 'best' }); if (t !== null) { moveTo(t, 'hand'); say(`${nameOf(t)} returns to ${seatName(c.p)}'s hand`); } } };

// ---------------------------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------------------------
E('SHD_039', c => {
  const t = pick(c, 'Defeat a non-leader unit that costs 3 or less', all().filter(u => nonLeader(u) && costOfCard(u) <= 3), { hint: 'foe' }); if (t === null) return;
  const n = upgradesCount(t);
  if (defeat(t) === false && isUnit(t)) return void giveExps(c, upgradesCount(t));
  giveExps(c, n);
});
const giveExps = (c, n) => { for (let k = 0; k < n; k++) { const t = pick(c, `Give an Experience token to a friendly unit (${k + 1} of ${n})`, mine(c), { hint: 'ally' }); if (t === null) break; giveExp(t); } };
E('SHD_051', c => { const t = pick(c, 'Give an enemy unit -2/-0 (-2/-2 if you control a Force unit) for this phase', foes(c), { hint: 'foe' }); if (t === null) return; if (hasForce(c.p)) stFx(t, -2, -2); else stFx(t, -2, 0); });
E('SHD_054', c => healAmong(c.p, 8, all, 'Heal up to 8 total damage from units'));
E('SHD_075', c => { const t = pick(c, 'Heal 2 damage from a unit and give an Experience token to it', all(), { hint: 'ally' }); if (t === null) return; heal(t, 2); giveExp(t); });
E('SHD_076', c => {
  const t = pick(c, 'Exhaust a unit (you may rescue a captured card it guards)', all(), { hint: 'foe' }); if (t === null) return;
  exhaust(t);
  const r = pick(c, 'You may rescue a captured card guarded by that unit', capturedBy(t), { may: true, hint: 'best' }); if (r !== null) rescue(r);
});
E('SHD_077', c => {
  const it = pickUpg(c.p, 'Take control of an upgrade that costs 3 or less', x => x.k === 'up' && costOfCard(x.up) <= 3 && upgradeHosts(c.p, x.up).length > 0, { hint: 'foe' }); if (!it) return;
  const h = pick(c, `Attach ${nameOf(it.up)} to`, upgradeHosts(c.p, it.up), { hint: 'ally' });
  if (h !== null) { card(it.up).ctrl = c.p; say(`${seatName(c.p)} takes control of ${nameOf(it.up)}`); if (h !== it.u) moveUp(it, h, c.p); }
});
E('SHD_078', c => { const t = pick(c, 'Defeat a non-leader unit with 5 or more power', all().filter(u => nonLeader(u) && power(u) >= 5), { hint: 'foe' }); if (t !== null) defeat(t); });
E('SHD_079', c => { const t = pick(c, 'Defeat a unit', all(), { hint: 'foe' }); if (t !== null) defeat(t); });
E('SHD_093', c => searchTop(c.p, 5, u => data(u).t === 'unit', 3));
E('SHD_094', c => {
  const off = u => (hasTrait(u, 'Force') ? 8 : 6);
  const t = pick(c, 'Play a unit from your discard pile (6 less; a Force unit 8 less)', P(c.p).disc.filter(u => data(u).t === 'unit' && canPlay(c.p, u, { reduce: off(u) })), { hint: 'best' });
  if (t !== null) playCard(c.p, t, { reduce: off(t) });
});
E('SHD_105', c => {
  const t = pick(c, 'Choose a unit in your discard pile that was defeated this phase: it becomes a resource', P(c.p).disc.filter(u => data(u).t === 'unit' && ph().defeated.some(x => x.u === u)), { hint: 'best' });
  if (t !== null) { addResource(c.p, t); say(`${seatName(c.p)} puts ${nameOf(t)} into play as a resource`); }
});
E('SHD_106', c => {
  const f = pick(c, 'A friendly unit captures each enemy non-leader unit that attacked your base this phase', mine(c), { hint: 'ally' }); if (f === null) return;
  for (const t of raiders(c.p)) if (isUnit(f)) capture(f, t);
});
E('SHD_108', c => { const t = pick(c, 'Defeat a friendly unit (then draw 2 cards)', mine(c), { hint: 'sac' }); if (t !== null && defeat(t)) draw(c.p, 2); });
E('SHD_109', c => {
  const shown = pickMany(c.p, 'Reveal a resource you control (each unit revealed is played for free)', P(c.p).res, P(c.p).res.length, { hint: 'res' });
  if (!shown.length) return;
  say(`${seatName(c.p)} reveals ${shown.map(nameOf).join(', ')}`);
  let left = shown.filter(u => data(u).t === 'unit');
  while (left.length) {
    const u = left.length === 1 ? left[0] : pick(c, 'Play a revealed unit for free', left, { hint: 'best' });
    left = left.filter(x => x !== u);
    if (card(u).z === 'res' && canPlay(c.p, u, { free: true })) playCard(c.p, u, { free: true });
  }
});
E('SHD_127', c => searchTop(c.p, 10, u => ['Bounty Hunter', 'Item', 'Transport'].some(t => hasTrait(u, t)), 1));
E('SHD_128', c => { if (!attackWith(c.p, { prompt: 'Attack with a unit (the first of two)' })) return; const first = G().lastAttacker; attackWith(c.p, { filter: u => u !== first, prompt: 'Attack with another unit' }); });
E('SHD_129', c => { playFromHand(c.p, { filter: x => data(x).t === 'unit', fx: [{ k: 'kw', kw: { ambush: true }, until: 'phase' }], prompt: 'Play a unit from your hand (it gains Ambush for this phase)' }); });
E('SHD_130', c => { const t = pick(c, 'Give a unit +4/+4 for this phase', all(), { hint: 'ally' }); if (t !== null) stFx(t, 4, 4); });
E('SHD_131', c => {
  const f = pick(c, 'A friendly unit captures an enemy non-leader unit in the same arena', mine(c).filter(u => foes(c).some(t => nonLeader(t) && arenaOf(t) === arenaOf(u))), { hint: 'ally' });
  captureWith(c, f, t => arenaOf(t) === arenaOf(f));
});
E('SHD_132', c => {
  const f = pick(c, 'Choose a friendly non-leader unit', mine(c).filter(nonLeader), { hint: 'sac' });
  const e = pick(c, 'Choose an enemy non-leader unit', foes(c).filter(nonLeader), { hint: 'foe' });
  if (f === null || e === null) return;
  takeControl(f, ctrlOf(e)); takeControl(e, c.p);   // exchange control: the friendly unit goes to the enemy unit's controller
});
E('SHD_144', c => {
  const t = pick(c, 'Deal 1 damage to an enemy unit (its controller\'s next action must be an attack with it)', foes(c), { hint: 'foe' }); if (t === null) return;
  damage(t, 1);
  if (isUnit(t)) { addFx({ k: 'mustAttack', u: t, p: ctrlOf(t), until: 'phase' }); say(`${seatName(ctrlOf(t))}'s next action must be an attack with ${nameOf(t)}, on a unit if able`); }
});
E('SHD_145', c => { for (let k = 0; k < 3; k++) if (!attackWith(c.p, { may: true, noBase: true, bonusFn: u => (hasTrait(u, 'Bounty Hunter') ? 2 : 0), prompt: `You may attack with a unit, not a base (${k + 1} of up to 3; a Bounty Hunter gets +2/+0)` })) break; });
E('SHD_156', c => { draw(c.p, 1); for (const q of opps(c)) if (P(q).res.length > P(c.p).res.length) { const t = pickUnit(q, 'Discard a card from your hand', P(q).hand, { hint: 'worst' }); if (t !== null) discardFromHand(q, t); } });
E('SHD_159', () => { const a = G().act, n = G().p.map(z => z.hand.length); for (const q of [...opponents(a), a]) damageBase(q, n[q]); });
E('SHD_178', c => { const t = pickUnitOrBase(c.p, 'Deal 2 damage to a unit or base', all(), { hint: 'foe' }); if (t !== null) hitAny(t, 2, c.p); });
E('SHD_179', c => { attackWith(c.p, { filter: isDamaged, p: 2, prompt: 'Attack with a damaged unit (+2/+0)' }); });
E('SHD_180', c => { const t = pick(c, 'Deal 3 damage to a unit (6 if it guards a captured card)', all(), { hint: 'foe' }); if (t !== null) damage(t, capturedBy(t).length ? 6 : 3); });
E('SHD_181', c => { const q = pickPlayer(c.p, 'Choose a player: they discard 2 cards from their hand', { hint: 'opp' }); if (q === null) return; for (const t of pickMany(q, 'Discard a card from your hand', P(q).hand, 2, { min: Math.min(2, P(q).hand.length), hint: 'worst' })) discardFromHand(q, t); });
A.SHD_182 = { costSelf: (u, p) => (ph().defeated.some(x => x.ctrl !== p && x.by === p) ? -2 : 0), event: c => { const t = pick(c, 'Ready a unit', all(), { hint: 'ally' }); if (t !== null) ready(t); } };
E('SHD_194', c => {
  const u = searchPlay(c.p, 7, x => hasTrait(x, 'Vehicle') && data(x).t !== 'upgrade', { reduce: 5, ready: true }, 'Play a VEHICLE (it costs 5 less and enters play ready)');
  if (u !== null && isUnit(u)) addFx({ k: 'bounceAtEnd', u });
});
E('SHD_205', c => {
  const q = pickOpp(c, 'Let the Wookiee Win: which opponent chooses?');
  const v = choose(q, `Let the Wookiee Win: choose for ${seatName(c.p)}`, [['res', 'They ready up to 6 resources'], ['unit', 'They ready a friendly unit (a Wookiee attacks, +2/+0)']]);
  say(`${seatName(q)} chooses: ${v === 'sres' ? 'ready up to 6 resources' : 'ready a friendly unit'}`);
  if (v === 'sres') { let k = 0; for (const r of P(c.p).res) if (card(r).x && k < 6) { card(r).x = 0; k++; } return; }
  const t = pick(c, 'Ready a friendly unit (if it is a Wookiee, it attacks with +2/+0)', mine(c), { hint: 'ally' }); if (t === null) return;
  ready(t);
  if (hasTrait(t, 'Wookiee') && canAttackU(t)) attackWith(c.p, { filter: u => u === t, p: 2 });
});
E('SHD_206', c => {
  const t = pick(c, 'Return an enemy non-leader unit to its owner\'s hand and collect its Bounties', foes(c).filter(nonLeader), { hint: 'foe' }); if (t === null) return;
  const bs = bountiesOf(t), lki = lkiOf(t);
  if (!bounce(t)) return;
  for (const b of bs) collectBounty(c.p, lki, b, { must: true });
});
E('SHD_207', c => {
  const t = pick(c, 'Return a non-leader unit that costs 6 or less to its owner\'s hand (its owner may play it for free)', all().filter(u => nonLeader(u) && costOfCard(u) <= 6), { hint: 'foe' }); if (t === null) return;
  const q = ownerOf(t);
  if (!bounce(t) || card(t).z !== 'hand') return;
  if (canPlay(q, t, { free: true }) && yn(q, `A New Adventure: play ${nameOf(t)} for free?`)) playCard(q, t, { free: true });
});
E('SHD_208', c => { for (const u of mine(c)) ready(u); addFx({ k: 'loseAtRegroup', p: c.p }); say(`${seatName(c.p)} will lose the game at the start of the regroup phase`); });
E('SHD_227', c => {
  const t = pick(c, 'Exhaust a unit unless its controller pays 2', all(), { hint: 'foe' }); if (t === null) return;
  const q = ctrlOf(t);
  if (canPay(q, 2) && yn(q, `Look the Other Way: pay 2, or ${nameOf(t)} is exhausted?`, { yes: 'Pay 2', no: 'Exhaust it' })) { pay(q, 2); say(`${seatName(q)} pays 2`); } else exhaust(t);
});
E('SHD_228', c => {
  const t = pick(c, 'Search your deck for a Bounty upgrade, reveal it and draw it', P(c.p).deck.filter(u => data(u).t === 'upgrade' && hasTrait(u, 'Bounty')).reverse(), { hint: 'best' });
  if (t !== null) { moveTo(t, 'hand'); say(`${seatName(c.p)} reveals and draws ${nameOf(t)}`); }
  shuffleDeck(c.p);
  if (t !== null && canPlay(c.p, t) && yn(c.p, `Play ${nameOf(t)} (paying its cost)?`)) playCard(c.p, t);
});
E('SHD_229', c => { const t = pick(c, 'Return a friendly non-leader UNDERWORLD unit to its owner\'s hand (then deal 3 damage to a unit)', mine(c).filter(u => nonLeader(u) && hasTrait(u, 'Underworld')), { hint: 'sac' }); if (t === null || !bounce(t)) return; const d = pick(c, 'Deal 3 damage to a unit', all(), { hint: 'foe' }); if (d !== null) damage(d, 3); });
E('SHD_230', c => {
  const vsGround = (u, t) => t !== 'base' && isUnit(t) && ground(t);
  attackWith(c.p, { filter: space, kw: { saboteur: true, groundTargets: true }, sab: true, bonusT: (u, t) => (vsGround(u, t) ? 2 : 0), dpT: (u, t) => (vsGround(u, t) ? -2 : 0), prompt: 'Attack with a space unit (Saboteur; it can attack ground units)' });
});
E('SHD_232', c => {
  const f = pick(c, 'Choose a friendly unit: it captures an enemy non-leader unit that costs the same or less', mine(c), { hint: 'ally' }); if (f === null) return;
  if (hasTrait(f, 'Bounty Hunter')) giveShield(f);
  captureWith(c, f, t => costOfCard(t) <= costOfCard(f));
});
E('SHD_233', () => { for (const u of all().filter(nonLeader)) bounce(u); });
E('SHD_243', c => { const t = pick(c, 'Discard a captured card guarded by a friendly unit', mine(c).flatMap(capturedBy), { hint: 'foe' }); if (t !== null) { moveTo(t, 'disc'); say(`${nameOf(t)} is discarded`); } });
E('SHD_244', c => { for (const q of opps(c)) { const t = pickUnit(q, 'Discard a card from your hand', P(q).hand, { hint: 'worst' }); if (t !== null) discardFromHand(q, t); } draw(c.p, 1); });
E('SHD_252', c => healBase(c.p, 3));
E('SHD_253', c => searchTop(c.p, 8, u => hasTrait(u, 'Mandalorian') || data(u).t === 'upgrade', 2));

// ---------------------------------------------------------------------------------------------
// Upgrades (power and HP bonuses come from the card data)
// ---------------------------------------------------------------------------------------------
A.SHD_053 = { grant: { defeated: c => { if (card(c.me).z === 'disc') { addFx({ k: 'playDisc', p: ownerOf(c.me), u: c.me, free: true, until: 'phase' }); say(`${seatName(ownerOf(c.me))} may play ${nameOf(c.me)} from their discard pile for free this phase`); } } } };
A.SHD_068 = { grant: { bounty: { label: 'Give a Shield token to a unit', run: c => { const t = pick(c, 'Give a Shield token to a unit', all(), { hint: 'ally' }); if (t !== null) giveShield(t); } } } };
A.SHD_069 = { trait: 'Mandalorian' };
A.SHD_071 = { grant: { bounty: { label: 'Heal 4 damage from a unit or base (6 if this unit is unique)', run: c => { const n = c.ev.lki.unique ? 6 : 4; const t = pickUnitOrBase(c.p, `Heal ${n} damage from a unit or base`, all(), { hint: 'heal' }); if (t !== null) healAny(t, n); } } } };
A.SHD_072 = { blank: true };
A.SHD_073 = { played: c => { const h = c.ev.host; if (isUnit(h) && hasTrait(h, 'Mandalorian')) giveShield(h); } };
A.SHD_074 = { grant: { attack: c => { for (const t of [c.ev.t, c.ev.t2]) if (t !== undefined && t !== 'base' && isUnit(t)) exhaust(t); } } };
A.SHD_104 = { grant: {
  attack: c => { const t = pick(c, 'Give an Experience token to another friendly unit', mine(c).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) giveExp(t); },
  defeated: c => { const t = pick(c, 'Give an Experience token to another friendly unit', mine(c).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) giveExp(t); },
} };
A.SHD_123 = { grant: { bounty: { label: 'Search the top 5 cards (10 if this unit is unique) for a unit that costs 3 or less and play it for free', run: c => { searchPlay(c.p, c.ev.lki.unique ? 10 : 5, u => data(u).t === 'unit' && costOfCard(u) <= 3, { free: true }, 'Play a unit that costs 3 or less for free'); } } } };
A.SHD_124 = { played: c => { const h = c.ev.host; if (isUnit(h)) captureWith(c, h, t => power(t) < power(h)); } };
A.SHD_125 = { grant: { bounty: A.SHD_116.bounty } };
A.SHD_126 = {
  ignoreAsp: (u, p, o) => (o.to !== undefined && hasTrait(o.to, 'Mandalorian') ? true : null),
  grant: { attack: c => { for (const u of mine(c).filter(x => x !== c.me && hasTrait(x, 'Mandalorian'))) giveExp(u); } },
};
A.SHD_143 = { grant: { defeats: c => damageBase(defender(c), 2, { by: c.p }) } };
A.SHD_155 = { giveAction: (s, u) => (host(s) === u && !abilLost(u) ? [{
  label: 'Attack with this unit (+4/+0 and Overwhelm); defeat Heroic Resolve', cost: { res: 2, defeatUp: 1 }, up: s,
  can: c => canAttackU(c.me),
  run: c => { if (canAttackU(c.me)) attackWith(c.p, { filter: x => x === c.me, p: 4, kw: { overwhelm: true } }); },
}] : null) };
A.SHD_173 = { grant: { bounty: { label: 'Deal 2 damage to a base (3 if this unit is unique)', run: c => { const n = c.ev.lki.unique ? 3 : 2; const b = pickUnitOrBase(c.p, `Deal ${n} damage to a base`, [], { hint: 'foe' }); if (b !== null) hitAny(b, n, c.p); } } } };
A.SHD_174 = { played: c => { const h = c.ev.host; if (c.ev.smug && isUnit(h) && canAttackU(h)) attackWith(ctrlOf(h), { filter: u => u === h }); } };
A.SHD_175 = { grant: { attack: c => { const t = pick(c, 'Give another friendly unit +2/+0 for this phase', mine(c).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) stFx(t, 2, 0); } } };
A.SHD_176 = { grant: { bounty: { label: 'Draw 2 cards', run: c => draw(c.p, 2) } } };
A.SHD_177 = { grant: { attack: c => { const es = () => enemyUnits(c.p).filter(ground); if (es().length && yn(c.p, 'Deal 3 damage divided as you choose among enemy ground units?')) divide(c.p, 3, es, 'Deal 3 damage divided among enemy ground units'); } } };
A.SHD_193 = { noReady: true, played: c => { if (isUnit(c.ev.host)) exhaust(c.ev.host); } };
A.SHD_221 = { grant: { bounty: { label: 'Ready 2 friendly resources', run: c => { let k = 0; for (const r of P(c.p).res) if (card(r).x && k < 2) { card(r).x = 0; k++; } if (k) say(`${seatName(c.p)} readies ${k === 1 ? 'a resource' : '2 resources'}`); } } } };
A.SHD_222 = { grant: { bounty: { label: 'Search the top 10 cards for 2 non-unit cards and draw them (then discard a card if this unit isn\'t unique)', run: c => {
  searchTop(c.p, 10, u => data(u).t !== 'unit', 2);
  if (!c.ev.lki.unique) { const t = pickUnit(c.p, 'Discard a card from your hand', P(c.p).hand, { hint: 'worst' }); if (t !== null) discardFromHand(c.p, t); }
} } } };
A.SHD_224 = { prevent: (up, u) => (nameOf(u) === 'Boba Fett' ? 2 : 0) };
A.SHD_225 = { played: c => { const h = c.ev.host; if (!isUnit(h)) return; giveShield(h); card(h).jsh = (card(h).jsh || 0) + 1; addFx({ k: 'atRegroup', name: 'jetpack', u: h, p: c.p }); } };
A.SHD_226 = { grant: { bounty: { label: 'Play this unit for free under your control; it enters play ready and is defeated at the start of the regroup phase', run: c => {
  const u = c.me;
  if (!['disc', 'cap'].includes(card(u).z) || !canPlay(c.p, u, { free: true })) return;
  playCard(c.p, u, { free: true, ready: true });
  if (isUnit(u)) addFx({ k: 'atRegroup', name: 'defeatIt', u, p: c.p });
} } } };
REG.delayed.defeatIt = f => { if (isUnit(f.u)) defeat(f.u); };
A.SHD_251 = { played: c => { const h = c.ev.host; if (isUnit(h) && nameOf(h) === 'The Mandalorian') captureWith(c, h, t => !!card(t).x); } };
A.SHD_261 = { grant: { bounty: { label: 'Give an Experience token to each of up to 2 units', run: c => { for (const u of pickMany(c.p, 'Give an Experience token to a unit', all(), 2, { hint: 'ally' })) giveExp(u); } } } };

// ---------------------------------------------------------------------------------------------
// Reprints of Spark of Rebellion cards (same name, subtitle and text)
// ---------------------------------------------------------------------------------------------
for (const [shd, sor] of [['030', '033'], ['063', '066'], ['066', '068'], ['070', '069'], ['081', '080'], ['083', '081'], ['085', '083'], ['121', '117'],
  ['166', '162'], ['223', '215'], ['231', '220'], ['236', '227'], ['238', '229'], ['257', '247'], ['262', '251']]) if (A[`SOR_${sor}`]) A[`SHD_${shd}`] = A[`SOR_${sor}`];
