/**
 * cards-sec.js — Secrets of Power (SEC): every card's abilities, registered in REG.abil like cards.js (see its header for
 * an entry's shape). Forceteki (server/game/cards/06_SEC) was read for each card.
 *
 * Mechanics this set brings (in core.js / rules.js, for later sets too):
 *   Plot        a keyword printed last on the card: when you deploy a leader, each Plot card in your resources may be
 *               played from there (paying its cost; the card itself pays first), then the top card of your deck
 *               replaces it as an exhausted resource (rules.js plotItems, canPlot, playWithPlot; printedPlot in core.js).
 *   Disclose    disclose(p, ['Vigilance', 'Vigilance', 'Villainy'], o): reveal cards from your hand that have these
 *               aspect icons among them (o.any: one card with any one of them; o.some: "and/or"); returns the cards or
 *               null. A "you may disclose" always asks, even when the hand can't, so the question shows nothing.
 *   Spy tokens  spies(p, n, o): 0/2 Official ground token units with Raid 2 (SEC_T01).
 *   and: reveal(p, cards) and the 'revealed' / 'handDiscards' events (Padmé Amidala), a base that captures (Arrest),
 *   units rescued ready (DJ), "name a card: … loses all abilities, including those not in play" (c.blankName, Galen
 *   Erso), losing every keyword ({ k: 'mod', v: { loseKw: KEYWORD_NAMES } }), damage made larger (lessDamage returning more: Vigil), "can't be
 *   defeated by enemy card abilities" (noEnemyDefeat), "isn't defeated by having no remaining HP" (noHpDefeatIf),
 *   upgrades a unit guards (guardsUpgrade: Willrow Hood), control returning when a unit leaves play ({ k: 'ownerBack' }),
 *   "your first action" and "their previous action" (ph.acts, ph.lastAct), winning at the start of the regroup phase
 *   ({ k: 'winAtRegroup' }), delayed effects at the start of the action phase ({ k: 'atAction' }), "doesn't ready during
 *   the next regroup phase" ({ k: 'noRegroupReady' }), "can't play events" ({ k: 'noEvents' }), playIf (play
 *   restrictions), Droid units paying costs (droidsPay: Vuutun Palaa), entersReady(u, p) conditions, who damaged which
 *   base this phase (ph.baseHit, ph.baseBy), units defeated while attacking (ph.defeated[].attacking), cardsDrawn events.
 */
import {
  G, card, data, nameOf, ctrlOf, other, P, say, isLeader, isUnit, units, hasTrait, isUnique, costOfCard, hasAspect, aspectsOf,
  power, remaining, isDamaged, hasKw, readyRes, resources, hasInitiative, pickUnit, pickMany, yn, choose, num, ask1, pickPlayer,
  moveTo, draw, topCards, discardTop, putOnBottom, addResource, addFx, damage, damageBase, healBase, heal, giveExp, exhaust, ready,
  defeat, defeatAll, bounce, takeControl, upgradesOn, defeatUpgrade, detach, sweep, arenaOf, ph, rnd, seatName, GRANTS, REG, isToken,
  actor, capture, rescue, capturedBy, disclose, reveal, spies, discardMany, printedPlot, abilLost,
  leadersHome, players, opponents, idOf, zoneOf, KEYWORD_NAMES,
} from './core.js';
import { attackWith, playCard, canPlay, canAttack, upgradeHosts, canPlot, playWithPlot, canPayN, pay, canPay } from './rules.js';
import { A, opp, foes, mine, all, stFx, kwFx, pick, nonLeader, ground, atkNow, peek, pickUnitOrBase, hitAny, searchTop, bottomRandom, playFromHand, pickUpgrade, nameACard, controls, opps, pickOpp, enemyRes, defender, defenders } from './cards.js';
const enemyUnits = (st, p) => opponents(st, p).flatMap(x => units(st, x));

const space = (st, u) => arenaOf(st, u) === 'space';
const nonVeh = (st, u) => !hasTrait(st, u, 'Vehicle');
const official = (st, u) => hasTrait(st, u, 'Official');
const others = (st, c) => mine(st, c).filter(u => u !== c.me);
const unitCard = (st, u) => data(st, u).t === 'unit';
const FIVE = ['Vigilance', 'Command', 'Aggression', 'Cunning', 'Heroism'];
/** "You may disclose …" for card c's controller. */
const disc = (st, c, need, o = {}) => disclose(st, c.p, need, { src: c.me, ...o });
const spy = (st, c, n = 1, o) => spies(st, c.p, n, o);
const exp1 = (st, c, prompt, cands, o = {}) => { const t = pick(st, c, prompt, cands, { hint: 'ally', ...o }); if (t !== null) giveExp(st, t); return t; };
const sentinelPhase = (st, c, prompt, cands, o = {}) => { const t = pick(st, c, prompt, cands, { hint: 'ally', ...o }); if (t !== null) { kwFx(st, t, { sentinel: true }); say(st, `${nameOf(st, t)} gains Sentinel for this phase`); } return t; };
const dmg1 = (st, c, n, prompt, cands, o = {}) => { const t = pick(st, c, prompt, cands, { hint: 'foe', ...o }); if (t !== null) damage(st, t, n); return t; };
/** "You may attack with (another) unit": asked only when one can attack. */
function mayAttack(st, c, filter, o = {}) {
  const cands = units(st, c.p).filter(u => filter(u) && canAttack(st, u, o));
  if (!cands.length) return false;
  if (!o.must && !yn(st, c.p, o.ask || 'Attack with another unit?', { src: c.me })) return false;
  return attackWith(st, c.p, { ...o, filter });
}
/** Heal up to n damage divided among cands (a live list); returns the total healed. */
function healAmong(st, c, n, cands) {
  let left = n, total = 0;
  while (left > 0) {
    const cs = cands().filter(u => card(st, u).d > 0);
    const t = pick(st, c, `Heal damage from a unit (${left} left)`, cs, { may: true, hint: 'heal' });
    if (t === null) break;
    const k = num(st, c.p, `Heal how much from ${nameOf(st, t)}?`, 1, Math.min(left, card(st, t).d));
    total += heal(st, t, k); left -= k;
  }
  return total;
}
/** Ready up to n of p's exhausted resources. */
const readyResN = (st, p, n) => { let k = 0; for (const r of P(st, p).res) if (k < n && card(st, r).x) { ready(st, r); k++; } if (k) say(st, `${seatName(st, p)} readies ${k === 1 ? 'a resource' : `${k} resources`}`); };
/** Exhaust n of p's ready resources. */
const exhaustResN = (st, p, n) => { const r = readyRes(st, p).slice(0, n); for (const x of r) exhaust(st, x); if (r.length) say(st, `${seatName(st, p)}'s ${r.length === 1 ? 'resource is' : `${r.length} resources are`} exhausted`); };
const topAsResource = (st, p, o = {}) => { const top = P(st, p).deck[P(st, p).deck.length - 1]; if (top === undefined) return null; addResource(st, p, top, o); say(st, `${seatName(st, p)} puts the top card of their deck into play as a resource${o.ready ? ' (ready)' : ''}`); return top; };
/** Play an upgrade from `list` on a friendly non-Vehicle unit, with the play options o (Lama Su); returns the host or null. */
function upgradeOnFriendlyNonVeh(st, c, list, o, may) {
  const hosts = up => upgradeHosts(st, c.p, up).filter(h => ctrlOf(st, h) === c.p && nonVeh(st, h) && canPlay(st, c.p, up, { ...o, to: h }));
  const cands = list.filter(up => data(st, up).t === 'upgrade' && hosts(up).length);
  const up = pick(st, c, 'Play an upgrade on a friendly non-Vehicle unit (it costs 1 less)', cands, { may, hint: 'play' });
  if (up === null) return null;
  const h = pick(st, c, `Attach ${nameOf(st, up)} to`, hosts(up), { hint: 'ally' });
  playCard(st, c.p, up, { ...o, to: h });
  return h;
}
const defeatedWhileAttacking = (st, p) => ph(st).defeated.some(x => x.ctrl === p && x.attacking);
const friendlyDefeated = (st, p) => ph(st).defeated.some(x => x.ctrl === p);
/** Discard a card from player q's own hand, chosen by q. Returns the card or null. */
const discardOwn = (st, q, prompt = 'Discard a card from your hand') => { if (!P(st, q).hand.length) return null; const t = pickUnit(st, q, prompt, P(st, q).hand, { hint: 'worst' }); discardMany(st, q, [t]); return t; };

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
A.SEC_001 = {   // Chancellor Palpatine, How Liberty Dies
  lead: { action: [{ label: 'Search the top 5 cards of your deck for a card with Plot and draw it', cost: { exh: 1, res: 1 }, run: (st, c) => searchTop(st, c.p, 5, u => printedPlot(idOf(st, u)), 1) }] },
  unit: { deployed: (st, c) => { addFx(st, { k: 'cost', p: c.p, n: -3, once: 1, req: { plot: true }, until: 'phase' }); say(st, 'The next card played using Plot this phase costs 3 less'); } },
};
A.SEC_002 = {   // Jabba the Hutt, Wonderful Human Being
  lead: { action: [{ label: 'A friendly damaged unit deals 1 damage (2 if it has 3 or more damage) to an enemy unit', cost: { exh: 1, res: 1 }, can: (st, c) => mine(st, c).some(x => isDamaged(st, x)) && foes(st, c).length > 0, run: (st, c) => {
    const f = pick(st, c, 'Choose a friendly damaged unit', mine(st, c).filter(x => isDamaged(st, x)), { hint: 'ally' }); if (f === null) return;
    const n = card(st, f).d >= 3 ? 2 : 1;
    const t = pick(st, c, `${nameOf(st, f)} deals ${n} damage to an enemy unit`, foes(st, c), { hint: 'foe' }); if (t !== null) damage(st, t, n, { src: f });
  } }] },
  unit: { when: [{ ev: 'unitDamaged', if: (st, c) => c.ev.ctrl === c.p && c.ev.u !== c.me && isUnit(st, c.ev.u) && remaining(st, c.ev.u) > 0 && card(st, c.me).jr !== G(st).round && foes(st, c).length > 0, run: (st, c) => {
    if (!yn(st, c.p, `Jabba the Hutt: have ${nameOf(st, c.ev.u)} deal ${c.ev.n} damage to an enemy unit (once each round)?`, { src: c.me })) return;
    card(st, c.me).jr = G(st).round;
    const t = pick(st, c, `${nameOf(st, c.ev.u)} deals ${c.ev.n} damage to`, foes(st, c), { hint: 'foe' }); if (t !== null) damage(st, t, c.ev.n, { src: c.ev.u });
  } }] },
};
A.SEC_003 = {   // Lama Su, We Modified Their Genetics
  lead: { action: [{ label: 'Play an upgrade from your hand on a friendly non-Vehicle unit (1 less); deal 1 damage to that unit', cost: { exh: 1 }, run: (st, c) => { const h = upgradeOnFriendlyNonVeh(st, c, P(st, c.p).hand, { reduce: 1 }, false); if (h !== null && isUnit(st, h)) damage(st, h, 1); } }] },
  unit: { completes: (st, c) => upgradeOnFriendlyNonVeh(st, c, P(st, c.p).disc, { reduce: 1 }, true) },
};
const leiaExp = (st, c) => {
  const d = disclose(st, c.p, FIVE, { any: true, may: c.ev.t !== undefined, src: c.me });
  if (!d) return;
  const t = pick(st, c, `Give an Experience token to a unit that doesn't share an aspect with ${nameOf(st, d[0])}`, all(st).filter(u => !aspectsOf(st, u).some(a => aspectsOf(st, d[0]).includes(a))), { hint: 'ally' });
  if (t !== null) giveExp(st, t);
};
A.SEC_004 = {   // Leia Organa, Of a Secret Bloodline
  lead: { action: [{ label: 'Disclose an aspect; give an Experience token to a unit that doesn\'t share an aspect with the card', cost: { exh: 1, res: 1 }, run: leiaExp }] },
  unit: { attack: leiaExp },
};
A.SEC_005 = {   // Satine Kryze, Standing on Principles (unit side: Restore 4, from the card data)
  lead: { action: [{ label: 'Heal up to 2 damage from a unit; deal that much damage to your base', cost: { exh: 1 }, run: (st, c) => {
    const t = pick(st, c, 'Heal up to 2 damage from a unit', all(st).filter(x => isDamaged(st, x)), { may: true, hint: 'heal' }); if (t === null) return;
    const n = heal(st, t, num(st, c.p, 'Heal how much?', 1, Math.min(2, card(st, t).d)));
    if (n) damageBase(st, c.p, n);
  } }] },
  unit: {},
};
A.SEC_006 = {   // Colonel Yularen, This is Why We Plan
  lead: { action: [{ label: 'Attack with a unit; then you may attack with another unit that costs less than it', cost: { exh: 1 }, run: (st, c) => {
    if (!attackWith(st, c.p)) return;
    const first = G(st).lastAttacker;
    mayAttack(st, c, u => u !== first && costOfCard(st, u) < costOfCard(st, first), { ask: `Attack with another unit that costs less than ${nameOf(st, first)}?` });
  } }] },
  unit: { completes: (st, c) => mayAttack(st, c, u => u !== c.me && costOfCard(st, u) <= 4, { ask: 'Attack with another unit that costs 4 or less?' }) },
};
const drydenPlay = (st, c, max) => playFromHand(st, c.p, { filter: u => unitCard(st, u) && costOfCard(st, u) <= max, fx: [{ k: 'mod', v: { kw: { ambush: true } }, until: 'phase' }], prompt: 'Play a unit from your hand (it gains Ambush for this phase)' });
A.SEC_007 = {   // Dryden Vos, I Never Ask Twice
  lead: { action: [{ label: 'Discard a card that costs 6 or more: play a unit that costs 5 or less (it gains Ambush)', cost: { exh: 1 }, can: (st, c) => P(st, c.p).hand.some(u => costOfCard(st, u) >= 6), run: (st, c) => {
    const d = pick(st, c, 'Discard a card that costs 6 or more from your hand', P(st, c.p).hand.filter(u => costOfCard(st, u) >= 6), { hint: 'worst' }); if (d === null) return;
    discardMany(st, c.p, [d]);
    drydenPlay(st, c, 5);
  } }] },
  unit: { action: [{ label: 'Play a unit from your hand (it gains Ambush for this phase)', cost: { discard: 1 }, run: (st, c) => drydenPlay(st, c, 99) }] },
};
A.SEC_008 = {   // Bail Organa, Doing Everything He Can
  lead: {
    epicCost: { exh: 1, discard: 2 },
    action: [{ label: 'If a friendly unit was defeated this phase, return a friendly resource to hand and put the top card of your deck into play as a resource', cost: { exh: 1, res: 1 }, run: (st, c) => {
      if (!friendlyDefeated(st, c.p)) return;
      const r = pick(st, c, 'Return a friendly resource to its owner\'s hand', P(st, c.p).res, { hint: 'res' }); if (r === null) return;
      moveTo(st, r, 'hand'); say(st, `${seatName(st, c.p)} returns a resource to hand`);
      topAsResource(st, c.p);
    } }],
  },
  unit: { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.from === 'res', run: (st, c) => healBase(st, c.p, 1) }] },
};
const monPen = (st, s, p, u, o) => ctrlOf(st, s) === p && data(st, u).t === 'unit' && !(o && o.pilot) && hasTrait(st, u, 'Official') && !hasAspect(st, u, 'Villainy');
A.SEC_009 = {   // Mon Mothma, Forming a Coalition (Forceteki: the +0/+1 is on the unit side)
  lead: { noPenalty: monPen },
  unit: { noPenalty: monPen, stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && official(st, u) ? { h: 1 } : null) },
};
A.SEC_010 = {   // Dedra Meero, Not Wasting Time
  lead: { action: [{ label: 'Choose an enemy unit: its controller deals 2 damage to it, or you draw a card', cost: { exh: 1, res: 1 }, can: (st, c) => foes(st, c).length > 0, run: (st, c) => {
    const t = pick(st, c, 'Choose an enemy unit', foes(st, c), { hint: 'foe' }); if (t === null) return;
    if (yn(st, ctrlOf(st, t), `Dedra Meero: deal 2 damage to your ${nameOf(st, t)}? (If you don't, ${seatName(st, c.p)} draws a card.)`, { yes: 'Deal 2 damage', no: 'Let them draw' })) damage(st, t, 2);
    else draw(st, c.p, 1);
  } }] },
  unit: { stat: (st, s, u) => (u === s && opponents(st, ctrlOf(st, s)).some(q => P(st, ctrlOf(st, s)).hand.length > P(st, q).hand.length) ? { kw: { raid: 2 } } : null) },
};
A.SEC_011 = {   // Governor Pryce, Tyrant of Lothal
  lead: { action: [{ label: 'Ready a token unit', cost: { exh: 1, res: 1 }, run: (st, c) => { const t = pick(st, c, 'Ready a token unit', all(st).filter(x => isToken(st, x)), { hint: 'ally' }); if (t !== null) ready(st, t); } }] },
  unit: { stat: (st, s, u) => (u === s ? { p: units(st, ctrlOf(st, s)).filter(x => isToken(st, x) && !card(st, x).x).length } : null), attack: (st, c) => spy(st, c) },
};
A.SEC_012 = {   // Cassian Andor, Climb!
  lead: { stat: (st, s, u) => (ctrlOf(st, u) === ctrlOf(st, s) && (ph(st).baseHit || []).some(x => x.u === u && x.p !== ctrlOf(st, s)) ? { kw: { untargetable: true } } : null) },
  unit: { noHpDefeatIf: (st, u) => hasInitiative(st, ctrlOf(st, u)), noEnemyDefeat: (st, u) => hasInitiative(st, ctrlOf(st, u)) },
};
A.SEC_013 = {   // Luthen Rael, Don't You Want to Fight For Real?
  lead: { when: [{ ev: 'unitDefeated', if: (st, c) => c.ev.ctrl === c.p && c.ev.attacking && !card(st, c.me).x, run: (st, c) => {
    if (!yn(st, c.p, 'Luthen Rael: exhaust him to deal 1 damage to a unit or base?', { src: c.me })) return;
    exhaust(st, c.me);
    const t = pickUnitOrBase(st, c.p, 'Deal 1 damage to a unit or base', all(st), { hint: 'foe' }); if (t !== null) hitAny(st, t, 1, c.p);
  } }] },
  unit: { when: [{ ev: 'unitDefeated', if: (st, c) => c.ev.ctrl === c.p && c.ev.attacking, run: (st, c) => {
    const t = pickUnitOrBase(st, c.p, 'You may deal 2 damage to a unit or base', all(st), { may: true, hint: 'foe' }); if (t !== null) hitAny(st, t, 2, c.p);
  } }] },
};
A.SEC_014 = {   // Sly Moore, Cipher in the Dark
  lead: { action: [{ label: 'If there are 4 or more exhausted units in play, create a Spy token', cost: { exh: 1, res: 1 }, run: (st, c) => { if (all(st).filter(u => card(st, u).x).length >= 4) spy(st, c); } }] },
  unit: { attack: (st, c) => dmg1(st, c, 2, 'You may deal 2 damage to an exhausted unit', all(st).filter(u => card(st, u).x), { may: true }) },
};
A.SEC_015 = {   // C-3PO, Human-Cyborg Relations
  lead: { action: [{ label: 'If you control an exhausted unit, exhaust a unit', cost: { exh: 1, res: 1 }, run: (st, c) => { if (!mine(st, c).some(u => card(st, u).x)) return; const t = pick(st, c, 'Exhaust a unit', all(st), { hint: 'foe' }); if (t !== null) exhaust(st, t); } }] },
  unit: { attack: (st, c) => { if (!others(st, c).some(u => card(st, u).x)) return; const t = pick(st, c, 'You may exhaust a unit', all(st), { may: true, hint: 'foe' }); if (t !== null) exhaust(st, t); } },
};
const padmeEvs = run => ['handDiscards', 'revealed'].map(ev => ({ ev, if: (st, c) => c.ev.p === c.p, run }));
A.SEC_016 = {   // Padmé Amidala, What Do You Have to Hide?
  lead: { when: padmeEvs((st, c) => {
    if (card(st, c.me).x || !all(st).length || !yn(st, c.p, 'Padmé Amidala: exhaust her to deal 1 damage to a unit?', { src: c.me })) return;
    exhaust(st, c.me); dmg1(st, c, 1, 'Deal 1 damage to a unit', all(st));
  }) },
  unit: { when: padmeEvs((st, c) => dmg1(st, c, 1, 'Padmé Amidala: you may deal 1 damage to a unit', all(st), { may: true })) },
};
A.SEC_017 = {   // Sabé, Queen's Shadow
  lead: { when: [{ ev: 'baseDamaged', if: (st, c) => c.ev.combat && c.ev.by === c.p && c.ev.p !== c.p && !card(st, c.me).x && P(st, c.ev.p).deck.length > 0, run: (st, c) => {
    if (!yn(st, c.p, 'Sabé: exhaust her to look at the top 2 cards of the defending player\'s deck and discard 1?', { src: c.me })) return;
    exhaust(st, c.me);
    const q = c.ev.p, top = topCards(st, q, 2);
    peek(st, c.p, top);
    const d = pick(st, c, 'Discard one of these (the other goes back on top)', top, { hint: 'best' });
    if (d !== null) { moveTo(st, d, 'disc'); (ph(st).discarded ||= []).push({ u: d, p: q, from: 'deck' }); say(st, `${seatName(st, c.p)} discards ${nameOf(st, d)} from ${seatName(st, q)}'s deck`); }
  } }] },
  unit: { combat: (st, c) => {
    if (!c.ev.toBase) return;
    const q = defender(st, c);
    peek(st, c.p, P(st, q).hand); say(st, `${seatName(st, c.p)} looks at ${seatName(st, q)}'s hand`);
    const d = pick(st, c, 'You may discard a card from their hand (they draw a card)', P(st, q).hand, { may: true, hint: 'best' });
    if (d !== null) { discardMany(st, q, [d]); draw(st, q, 1); }
  } },
};
A.SEC_018 = {   // DJ, Need a Lift?
  lead: { action: [{ label: 'Play a unit from your hand (1 less); a friendly unit you choose captures it', cost: { exh: 1 }, can: (st, c) => mine(st, c).length > 0 && P(st, c.p).hand.some(u => unitCard(st, u) && canPlay(st, c.p, u, { reduce: 1 })), run: (st, c) => {
    const f = pick(st, c, 'Choose a friendly unit (it captures the unit you play)', mine(st, c), { hint: 'ally' }); if (f === null) return;
    playFromHand(st, c.p, { filter: x => unitCard(st, x), reduce: 1, capturedBy: f, prompt: `Play a unit from your hand (1 less): ${nameOf(st, f)} captures it` });
  } }] },
  unit: { rescuedReady: true },
};

// ---------------------------------------------------------------------------------------------
// Vigilance
// ---------------------------------------------------------------------------------------------
A.SEC_027 = { defeated: (st, c) => { if (controls(st, c.p, 'Chancellor Palpatine')) exp1(st, c, 'You may give an Experience token to a unit', all(st), { may: true }); } };
A.SEC_029 = { stat: (st, s, u) => (u === s && (card(st, s).att.length || card(st, s).ex || card(st, s).sh) ? { kw: { grit: true } } : null) };
A.SEC_030 = A.SOR_033;   // Death Trooper (reprint)
const nute = (st, c) => sentinelPhase(st, c, 'You may give another friendly Official unit Sentinel for this phase', others(st, c).filter(x => official(st, x)), { may: true });
A.SEC_031 = { played: nute, attack: nute };
A.SEC_032 = { stat: (st, s, u) => (ctrlOf(st, u) === ctrlOf(st, s) && ground(st, u) && hasKw(st, u, 'sentinel') ? { h: 2 } : null) };
A.SEC_033 = { played: (st, c) => { addFx(st, { k: 'atkBase', p: c.p, n: -2, until: 'phase' }); say(st, 'For this phase, each enemy unit gets -2/-0 while attacking a base'); } };
A.SEC_034 = { played: (st, c) => { const t = pick(st, c, 'You may defeat a unit with 2 or less remaining HP', all(st).filter(u => remaining(st, u) <= 2), { may: true, hint: 'foe' }); if (t !== null) defeat(st, t); } };
A.SEC_035 = {
  played: (st, c) => { const n = ph(st).defeated.filter(x => x.ctrl !== c.p && opps(st, c).includes(x.ctrl)).length; if (n) giveExp(st, c.me, n); },
  defeated: (st, c) => { if (c.ev.lki && c.ev.lki.p >= 7 && zoneOf(st, c.me) === 'disc') { moveTo(st, c.me, 'hand'); say(st, `${nameOf(st, c.me)} returns to his owner's hand`); } },
};
A.SEC_037 = { played: (st, c) => {
  if (!disc(st, c, ['Vigilance', 'Vigilance', 'Villainy'])) return;
  const t = pick(st, c, 'Exhaust an enemy unit (it can\'t ready while Cantwell Arrestor Cruiser is in play)', foes(st, c), { hint: 'foe' }); if (t === null) return;
  exhaust(st, t); if (isUnit(st, c.me)) addFx(st, { k: 'noReady', u: t, src: c.me });
} };
A.SEC_038 = {   // Condemn
  blankAttacking: true,
  grant: { keep: true, attack: (st, c) => { for (const q of defenders(st, c)) if (disclose(st, q, ['Vigilance', 'Villainy'], { prompt: `Condemn: disclose Vigilance Villainy to give ${nameOf(st, c.me)} -6/-0 for this attack?` })) stFx(st, c.me, -6, 0, 'attack'); } },
};
A.SEC_039 = { grant: { defeated: (st, c) => { const t = pick(st, c, 'You may defeat a unit with 3 or less remaining HP', all(st).filter(u => remaining(st, u) <= 3), { may: true, hint: 'foe' }); if (t !== null) defeat(st, t); } } };
E2('SEC_040', (st, c) => {
  const t = pick(st, c, 'Choose a non-leader unit', all(st).filter(x => nonLeader(st, x)), { hint: 'ally' }); if (t === null) return;
  const r = readyRes(st, c.p); if (!r.length) return;
  const n = num(st, c.p, `Pay how many resources (an Experience token on ${nameOf(st, t)} for each)?`, 0, r.length);
  for (const x of r.slice(0, n)) exhaust(st, x);
  if (n) giveExp(st, t, n);
});
A.SEC_041 = { when: [{ ev: 'baseDamaged', if: (st, c) => c.ev.combat && c.ev.p === c.p && c.ev.by !== c.p, run: (st, c) => { kwFx(st, c.me, { sentinel: true }); say(st, `${nameOf(st, c.me)} gains Sentinel for this phase`); } }] };
A.SEC_042 = {
  stat: (st, s, u) => { const a = atkNow(st); return a && a.u === u && (a.t === s || a.t2 === s) && ctrlOf(st, u) !== ctrlOf(st, s) ? { p: -2 } : null; },
  lessDamage: (st, s, u, n, o) => (u === s && !o.combat && actor(st).p !== undefined && actor(st).p !== ctrlOf(st, s) ? n - 2 : n),
};
A.SEC_045 = { attack: (st, c) => { const t = pick(st, c, 'Give another friendly Official unit Restore 2 for this phase', others(st, c).filter(x => official(st, x)), { hint: 'ally' }); if (t !== null) kwFx(st, t, { restore: 2 }); } };
A.SEC_046 = { played: (st, c) => { const n = nameACard(st, c, 'Name a card: while Galen Erso is in play, your opponent\'s non-leader cards with that name lose all abilities'); card(st, c.me).blankName = n; G(st).blank = 1; say(st, `${seatName(st, c.p)} names ${n}`); } };
A.SEC_047 = { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) ? { kw: { restore: 1 } } : null) };
const rex = (st, c) => { kwFx(st, c.me, { sentinel: true }); say(st, `${nameOf(st, c.me)} gains Sentinel for this phase`); sentinelPhase(st, c, 'Give an enemy unit Sentinel for this phase', foes(st, c), { hint: 'foe' }); };
A.SEC_048 = { played: rex, completes: rex };
A.SEC_050 = { lessDamage: (st, s, u, n, o) => {   // Vigil
  if (u === s) return o.src !== s ? n + 1 : n;
  return isUnit(st, u) && ctrlOf(st, u) === ctrlOf(st, s) ? n - 1 : n;
} };
A.SEC_051 = {
  played: (st, c) => { for (const u of foes(st, c)) addFx(st, { k: 'mod', u, v: { p: -3, h: -3 }, until: 'phase' }); say(st, 'Each enemy unit gets -3/-3 for this phase'); sweep(st); },
  when: [{ ev: 'unitDefeated', if: (st, c) => c.ev.ctrl !== c.p, run: (st, c) => exp1(st, c, 'Give an Experience token to a friendly unit', mine(st, c)) }],
};
A.SEC_052 = { grant: { defend: (st, c) => { if (disc(st, c, ['Vigilance', 'Vigilance', 'Heroism', 'Heroism']) && isUnit(st, c.ev.by)) stFx(st, c.ev.by, -2, 0, 'attack'); } } };
E2('SEC_053', (st, c) => { const n = readyRes(st, c.p).length; const t = pick(st, c, `Defeat a unit with power and remaining HP both ${n}`, all(st).filter(u => power(st, u) === n && remaining(st, u) === n), { hint: 'foe' }); if (t !== null) defeat(st, t); });
A.SEC_053.playIf = (st, u) => zoneOf(st, u) !== 'hand';   // "This card can't be played from your hand"
A.SEC_054 = { blank: true, keepKw: { grit: true }, traits: (st, s, u) => (u === card(st, s).on ? { loseTraits: ['Force'] } : null) };   // Exiled from the Force
const dhani = (st, c) => healBase(st, c.p, 1);
A.SEC_055 = { played: dhani, defeated: dhani };
A.SEC_056 = { played: (st, c) => { const t = pick(st, c, 'You may have Escape Pod capture a friendly non-Vehicle, non-leader unit', others(st, c).filter(u => nonLeader(st, u) && nonVeh(st, u)), { may: true, hint: 'ally' }); if (t !== null && isUnit(st, c.me)) capture(st, c.me, t); } };
A.SEC_059 = { defeated: (st, c) => { if (disc(st, c, ['Vigilance'])) exp1(st, c, 'Give an Experience token to a unit', all(st)); } };
A.SEC_061 = { guardsUpgrade: true };
A.SEC_062 = { played: (st, c) => { if (disc(st, c, ['Vigilance'])) draw(st, c.p, 1); } };
A.SEC_063 = { stat: (st, s, u) => (u === s && card(st, s).d === 0 ? { kw: { sentinel: true } } : null) };
A.SEC_064 = { costMod: (st, s, p, u, o) => (ctrlOf(st, s) === p && (data(st, u).t === 'upgrade' || (o && o.pilot)) && !ph(st).played[p].some(x => x !== u && (data(st, x).t === 'upgrade' || zoneOf(st, x) === 'up')) ? -1 : 0) };
A.SEC_065 = { attack: (st, c) => { if (disc(st, c, ['Vigilance', 'Vigilance'])) healAmong(st, c, 4, () => all(st).filter(u => u !== c.me)); } };
A.SEC_067 = { lessDamage: (st, s, u, n) => {   // Umbaran Mobile Cannon: the first time each phase
  if (u !== s) return n;
  const key = `${G(st).round}:${G(st).phase}`;
  if (card(st, s).um === key) return n;
  card(st, s).um = key; return 0;
} };
A.SEC_068 = { played: (st, c) => {
  const f = others(st, c).filter(x => nonLeader(st, x));
  if (!foes(st, c).length || !f.length || !yn(st, c.p, 'Lando Calrissian: an enemy unit captures another friendly non-leader unit, and you heal 6 damage from your base?', { src: c.me })) return;
  const e = pick(st, c, 'Choose an enemy unit (it captures)', foes(st, c), { hint: 'foe' });
  const t = pick(st, c, 'Choose another friendly non-leader unit (it is captured)', f, { hint: 'sac' });
  healBase(st, c.p, 6); capture(st, e, t);
} };
A.SEC_069 = { played: (st, c) => { const h = c.ev.host; if (h === undefined || !isUnit(st, h)) return; const t = pick(st, c, 'You may exhaust a unit in the attached unit\'s arena', all(st).filter(u => arenaOf(st, u) === arenaOf(st, h)), { may: true, hint: 'foe' }); if (t !== null) exhaust(st, t); } };
A.SEC_071 = { stat: (st, s, u) => (u === card(st, s).on && card(st, u).x ? { kw: { sentinel: true } } : null) };
E2('SEC_072', (st, c) => searchTop(st, c.p, 8, u => data(st, u).t === 'upgrade', 1));
E2('SEC_073', (st, c) => { addFx(st, { k: 'atAction', p: c.p, name: 'eyeOfAldhani' }); say(st, 'At the start of the next action phase, each enemy unit\'s controller must pay 1 or exhaust it'); });
REG.delayed.eyeOfAldhani = (st, f) => { for (const q of opponents(st, f.p)) eyeOfAldhani(st, q); };
function eyeOfAldhani(st, q) {
  const us = units(st, q);
  const n = Math.min(readyRes(st, q).length, us.length);
  const keep = n ? pickMany(st, q, 'The Eye of Aldhani: pay 1 for each unit to keep it ready', us, n, { hint: 'ally' }) : [];
  exhaustResN(st, q, keep.length);
  for (const u of us) if (!keep.includes(u)) exhaust(st, u);
  say(st, `${seatName(st, q)} keeps ${keep.length} unit${keep.length === 1 ? '' : 's'} ready`);
}
E2('SEC_074', (st, c) => {
  const t = pick(st, c, 'Heal 3 damage from a unit', all(st), { hint: 'heal' }); if (t === null) return;
  heal(st, t, 3);
  if (disc(st, c, ['Vigilance'])) { const u = pick(st, c, 'Heal 3 damage from another unit', all(st).filter(x => x !== t), { hint: 'heal' }); if (u !== null) heal(st, u, 3); }
});
E2('SEC_075', (st, c) => { const t = pick(st, c, 'Give a unit -2/-2 for this phase', all(st), { hint: 'foe' }); if (t !== null) stFx(st, t, -2, -2); draw(st, c.p, 1); });
E2('SEC_076', (st, c) => { if (!disc(st, c, ['Vigilance', 'Vigilance'])) return; const t = pick(st, c, 'Defeat a damaged non-leader unit', all(st).filter(u => nonLeader(st, u) && isDamaged(st, u)), { hint: 'foe' }); if (t !== null) defeat(st, t); });
E2('SEC_077', (st, c) => { const t = pick(st, c, 'Defeat a unit that dealt damage to a base this phase', all(st).filter(u => (ph(st).baseHit || []).some(x => x.u === u)), { hint: 'foe' }); if (t !== null) defeat(st, t); });
E2('SEC_078', st => { defeatAll(st, all(st).filter(x => space(st, x))); });

// ---------------------------------------------------------------------------------------------
// Command (with Villainy, Heroism, or alone)
// ---------------------------------------------------------------------------------------------
A.SEC_079 = { stat: (st, s, u) => (u === s && opponents(st, ctrlOf(st, s)).some(q => units(st, ctrlOf(st, s)).length > units(st, q).length) ? { kw: { sentinel: true } } : null) };
A.SEC_081 = { when: [{ ev: 'attackBegins', if: (st, c) => c.ev.u !== c.me && isUnit(st, c.ev.u) && ctrlOf(st, c.ev.u) === c.p && official(st, c.ev.u), run: (st, c) => stFx(st, c.me, 2, 2) }] };
A.SEC_082 = { played: (st, c) => {
  if (!mine(st, c).some(x => isLeader(st, x))) return;
  for (const t of spy(st, c, 2)) kwFx(st, t, { sentinel: true });
  say(st, 'The Spy tokens gain Sentinel for this phase');
} };
A.SEC_083 = { played: (st, c) => { if (friendlyDefeated(st, c.p)) spy(st, c); } };
A.SEC_084 = { played: (st, c) => { for (const t of pickMany(st, c.p, 'Give an Experience token to another Official unit', all(st).filter(u => u !== c.me && official(st, u)), 2, { hint: 'ally' })) giveExp(st, t); } };
A.SEC_085 = { attack: (st, c) => { if (disc(st, c, ['Command', 'Command', 'Villainy'])) for (const t of pickMany(st, c.p, 'Give an Experience token to another unit', all(st).filter(u => u !== c.me), 2, { hint: 'ally' })) giveExp(st, t); } };
A.SEC_087 = { attack: (st, c) => spy(st, c) };
A.SEC_088 = { when: [{ ev: 'attackDefeats', if: (st, c) => c.ev.u === c.me, may: 'draw a card', run: (st, c) => draw(st, c.p, 1) }] };
A.SEC_089 = { played: (st, c) => { const n = mine(st, c).filter(x => ground(st, x)).length; if (n) giveExp(st, c.me, n); } };
A.SEC_090 = { defend: (st, c) => {
  const [d] = discardTop(st, c.p, 1); if (d === undefined) return;
  say(st, `${seatName(st, c.p)} discards ${nameOf(st, d)} from their deck`);
  if (unitCard(st, d) && yn(st, c.p, `Return ${nameOf(st, d)} to your hand?`, { src: c.me })) { moveTo(st, d, 'hand'); say(st, `${nameOf(st, d)} returns to hand`); }
} };
E2('SEC_091', (st, c) => { const t = pick(st, c, 'Give a friendly unit +3/+3 for this phase', mine(st, c), { hint: 'ally' }); if (t === null) return; stFx(st, t, 3, 3); for (const u of mine(st, c).filter(x => x !== t)) stFx(st, u, 1, 1); });
E2('SEC_092', (st, c) => spy(st, c, 5));
A.SEC_093 = { action: [{ label: 'Return C-3PO to hand: give a unit +2/+2 for this phase', cost: { exh: 1, bounceSelf: 1 }, run: (st, c) => { const t = pick(st, c, 'Give a unit +2/+2 for this phase', all(st), { hint: 'ally' }); if (t !== null) stFx(st, t, 2, 2); } }] };
A.SEC_094 = { defeated: (st, c) => { if (disc(st, c, ['Command', 'Command', 'Heroism'])) draw(st, c.p, 1); } };
A.SEC_095 = { played: (st, c) => { if (opps(st, c).some(q => all(st).some(u => (card(st, u).att.some(up => ctrlOf(st, up) === q)) || (ctrlOf(st, u) === q && (card(st, u).ex || card(st, u).sh))))) exp1(st, c, 'Give an Experience token to a unit', all(st)); } };
A.SEC_096 = { completes: (st, c) => { if (disc(st, c, ['Command', 'Heroism'])) mayAttack(st, c, u => u !== c.me, { must: true, prompt: 'Attack with another unit' }); } };
A.SEC_097 = { played: (st, c) => spy(st, c) };
A.SEC_098 = { defend: (st, c) => { if (disc(st, c, ['Command', 'Heroism'])) healBase(st, c.p, 1); } };
A.SEC_099 = { stat: (st, s, u) => (ctrlOf(st, u) === ctrlOf(st, s) && isLeader(st, u) ? { kw: { raid: 2, overwhelm: true } } : null) };
A.SEC_101 = {   // Queen Amidala, Championing Her People
  played: (st, c) => spy(st, c, 2),
  lessDamage: (st, s, u, n) => {
    if (u !== s) return n;
    const p = ctrlOf(st, s), tr = data(st, s).tr || [];
    const cands = units(st, p).filter(x => x !== s && tr.some(t => hasTrait(st, x, t)));
    if (!cands.length || !yn(st, p, `Queen Amidala: defeat another friendly unit that shares a trait with her to prevent ${n} damage to her?`, { src: s })) return n;
    const t = pickUnit(st, p, 'Defeat a friendly unit that shares a trait with Queen Amidala', cands, { hint: 'sac' });
    return defeat(st, t) ? 0 : n;
  },
};
A.SEC_102 = { played: (st, c) => healBase(st, c.p, 2 * mine(st, c).filter(x => official(st, x)).length) };
A.SEC_103 = { played: (st, c) => {   // Mon Mothma, Clinging to Hope
  const done = [];
  while (true) {
    const ok = mayAttack(st, c, u => u !== c.me && !done.includes(u), { any: true, noBase: true, ask: 'Mon Mothma: attack with another unit (even if exhausted; not a base)?' });
    if (!ok) break;
    done.push(G(st).lastAttacker);
  }
} };
A.SEC_104 = { stat: (st, s, u) => { const h = card(st, s).on; return h !== undefined && isUnit(st, h) && !card(st, h).x && !abilLost(st, h) && u !== h && ctrlOf(st, u) === ctrlOf(st, h) ? { kw: { overwhelm: true, raid: 1, restore: 1 } } : null; } };
E2('SEC_105', (st, c) => { const t = pick(st, c, 'Return a unit from your discard pile to your hand', P(st, c.p).disc.filter(x => unitCard(st, x)), { hint: 'best' }); if (t !== null) { moveTo(st, t, 'hand'); say(st, `${nameOf(st, t)} returns to ${seatName(st, c.p)}'s hand`); } spy(st, c, 2); });
E2('SEC_106', (st, c) => {
  const f = pick(st, c, 'Choose a friendly unit (it captures)', mine(st, c), { hint: 'ally' }); if (f === null) return;
  const got = []; let hp = 0;
  while (true) {
    const cands = foes(st, c).filter(u => nonLeader(st, u) && !got.includes(u) && hp + remaining(st, u) <= 7);
    const t = pick(st, c, `Capture an enemy non-leader unit (total remaining HP ${hp} of 7)`, cands, { may: true, hint: 'foe' });
    if (t === null) break;
    got.push(t); hp += remaining(st, t);
  }
  for (const t of got) if (isUnit(st, f)) capture(st, f, t);
});
A.SEC_107 = { completes: (st, c) => { if (disc(st, c, ['Command', 'Command', 'Command'])) topAsResource(st, c.p); } };
A.SEC_108 = { stat: (st, s, u) => (u === s && hasInitiative(st, ctrlOf(st, s)) ? { p: 2 } : null) };
A.SEC_109 = { played: (st, c) => { if (disc(st, c, ['Command'])) { addFx(st, { k: 'nextUnit', p: c.p, kw: { ambush: true }, until: 'phase' }); say(st, 'The next unit played this phase gains Ambush'); } } };
A.SEC_110 = { attack: (st, c) => { addFx(st, { k: 'cost', p: c.p, n: -1, req: { unit: true }, once: 1, until: 'phase' }); say(st, 'The next unit played this phase costs 1 less'); } };
A.SEC_111 = { played: (st, c) => { const t = pick(st, c, 'You may give another friendly unit +2/+2 for this phase', others(st, c), { may: true, hint: 'ally' }); if (t !== null) stFx(st, t, 2, 2); } };
A.SEC_112 = { stat: (st, s, u) => (u === s ? { p: P(st, ctrlOf(st, s)).disc.filter(x => hasTrait(st, x, 'Law')).length } : null), played: (st, c) => searchTop(st, c.p, 10, u => hasTrait(st, u, 'Law'), 1) };
A.SEC_114 = { stat: (st, s, u) => (u === s ? { p: units(st, ctrlOf(st, s)).filter(x => x !== s && card(st, x).x).length } : null) };
A.SEC_115 = { attack: (st, c) => { if (hasInitiative(st, c.p)) spy(st, c); } };
A.SEC_116 = { stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).some(x => official(st, x)) ? { kw: { restore: 2 } } : null) };
const crucible = (st, c) => { for (const u of others(st, c)) giveExp(st, u); };
A.SEC_119 = { played: crucible, defeated: crucible };
const nabooSec = (st, c) => { if (disc(st, c, ['Command'])) sentinelPhase(st, c, 'Give a friendly unit Sentinel for this phase', mine(st, c)); };
A.SEC_120 = { played: nabooSec, defeated: nabooSec };
A.SEC_122 = { costSelf: (st, u, p) => -units(st, p).filter(x => hasTrait(st, x, 'Droid')).length, droidsPay: true };   // Vuutun Palaa
E2('SEC_124', (st, c) => { for (const t of pickMany(st, c.p, 'Give an Experience token to an Official unit', all(st).filter(x => official(st, x)), 3, { hint: 'ally' })) giveExp(st, t); });
E2('SEC_125', (st, c) => { if (mine(st, c).some(x => ground(st, x)) && mine(st, c).some(x => space(st, x))) draw(st, c.p, 2); });
E2('SEC_126', (st, c) => { const q = pickOpp(st, c, 'Trade Route Taxation: choose an opponent', { hint: 'foe' }); if (units(st, c.p).length > units(st, q).length) { addFx(st, { k: 'noEvents', p: q, until: 'phase' }); say(st, `${seatName(st, q)} can't play events for this phase`); } });
E2('SEC_127', (st, c) => {
  if (!disc(st, c, ['Command', 'Command'])) return;
  const f = pick(st, c, 'Choose a friendly unit (it captures)', mine(st, c), { hint: 'ally' }); if (f === null) return;
  const t = pick(st, c, 'Capture an enemy non-leader unit', foes(st, c).filter(x => nonLeader(st, x)), { hint: 'foe' }); if (t !== null) capture(st, f, t);
});
E2('SEC_128', (st, c) => { spy(st, c); searchTop(st, c.p, 8, u => unitCard(st, u) && hasTrait(st, u, 'Official'), 2); });
E2('SEC_129', (st, c) => {
  const t = pick(st, c, 'Give a unit +2/+2 for this phase', all(st), { hint: 'ally' }); if (t === null) return;
  stFx(st, t, 2, 2);
  if (disc(st, c, ['Command'])) { const u = pick(st, c, 'Give another unit +2/+2 for this phase', all(st).filter(x => x !== t), { hint: 'ally' }); if (u !== null) stFx(st, u, 2, 2); }
});
E2('SEC_130', (st, c) => { const t = pick(st, c, 'Deal damage equal to twice the number of units you control in its arena', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 2 * mine(st, c).filter(u => arenaOf(st, u) === arenaOf(st, t)).length); });
E2('SEC_131', (st, c) => {   // Let's Talk: each friendly unit captures a different enemy non-leader unit in its arena
  for (const z of ['ground', 'space']) {
    const used = [], taken = [];
    while (true) {
      const fs = mine(st, c).filter(u => arenaOf(st, u) === z && !used.includes(u));
      const es = foes(st, c).filter(u => arenaOf(st, u) === z && nonLeader(st, u) && !taken.includes(u));
      if (!fs.length || !es.length) break;
      const f = pick(st, c, `Choose a friendly ${z} unit to capture`, fs, { hint: 'ally' });
      const t = pick(st, c, `${nameOf(st, f)} captures an enemy non-leader unit`, es, { hint: 'foe' });
      used.push(f); taken.push(t);
      capture(st, f, t);
    }
  }
});
A.SEC_131.costSelf = (st, u, p) => (ph(st).left.some(x => x.ctrl === p) ? -3 : 0);

// ---------------------------------------------------------------------------------------------
// Aggression
// ---------------------------------------------------------------------------------------------
A.SEC_132 = { defeated: (st, c) => spy(st, c) };
A.SEC_133 = { attack: (st, c) => {
  if (!disc(st, c, ['Aggression', 'Aggression', 'Villainy'])) return;
  const t = pick(st, c, 'Choose a unit: 2 damage to it unless its controller discards a card', all(st), { hint: 'foe' }); if (t === null) return;
  const q = ctrlOf(st, t);
  if (P(st, q).hand.length && yn(st, q, `Syril Karn: discard a card from your hand to prevent 2 damage to ${nameOf(st, t)}?`, { yes: 'Discard a card', no: 'Take 2 damage' })) discardOwn(st, q);
  else damage(st, t, 2);
} };
A.SEC_134 = { stat: (st, s, u) => (u === s && enemyUnits(st, ctrlOf(st, s)).some(x => isDamaged(st, x)) ? { kw: { raid: 2 } } : null) };
A.SEC_135 = { stat: (st, s, u) => (u === s && !card(st, s).x ? { kw: { untargetable: true } } : null) };
A.SEC_136 = { defeated: (st, c) => { const t = pick(st, c, 'You may defeat another friendly unit (4 damage to each enemy base)', mine(st, c), { may: true, hint: 'sac' }); if (t !== null && defeat(st, t)) for (const q of opps(st, c)) damageBase(st, q, 4); } };
A.SEC_137 = { attack: (st, c) => {
  const n = power(st, c.me);
  if (!n || !yn(st, c.p, `Dryden Vos: double his power (+${n}/+0) for this attack? He doesn't ready during the next regroup phase`, { src: c.me })) return;
  stFx(st, c.me, n, 0, 'attack'); addFx(st, { k: 'noRegroupReady', u: c.me, until: 'round' });
} };
A.SEC_139 = {
  stat: (st, s, u) => { const a = atkNow(st); return a && a.u === u && ctrlOf(st, u) === ctrlOf(st, s) && [a.t, a.t2].some(t => t !== undefined && t !== 'base' && isUnit(st, t) && isDamaged(st, t)) ? { kw: { overwhelm: true } } : null; },
  played: (st, c) => dmg1(st, c, 3, 'You may deal 3 damage to an undamaged unit', all(st).filter(u => !isDamaged(st, u)), { may: true }),
};
A.SEC_140 = { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) ? { kw: { raid: 1 } } : null) };
A.SEC_141 = { played: (st, c) => { if (disc(st, c, ['Aggression', 'Aggression', 'Villainy'])) spy(st, c, 3); } };
const fulminatrix = (st, c) => dmg1(st, c, 4, 'You may deal 4 damage to a ground unit', all(st).filter(x => ground(st, x)), { may: true });
A.SEC_142 = { played: fulminatrix, attack: fulminatrix };
const eliteSquad = (st, c) => dmg1(st, c, 2, 'You may deal 2 damage to another unique unit', all(st).filter(u => u !== c.me && isUnique(st, u)), { may: true });
A.SEC_143 = { played: eliteSquad, when: [{ ev: 'unitDamaged', if: (st, c) => c.ev.u === c.me, run: eliteSquad }] };
E2('SEC_144', (st, c) => { if (opps(st, c).some(q => ph(st).baseBy && ph(st).baseBy[c.p][q] > 0)) { for (const u of enemyUnits(st, c.p).filter(x => space(st, x))) damage(st, u, 2, { defer: true }); sweep(st); } });
E2('SEC_145', (st, c) => {   // Confidence in Victory
  const z = choose(st, c.p, 'Choose an arena: at the start of the regroup phase, if you are the only player with units there, you win', [['ground', 'Ground'], ['space', 'Space']]) === 'sground' ? 'ground' : 'space';
  addFx(st, { k: 'winAtRegroup', p: c.p, arena: z }); say(st, `${seatName(st, c.p)} chooses the ${z} arena`);
});
A.SEC_145.playIf = (st, u, p) => zoneOf(st, u) === 'hand' && !((ph(st).acts || [0, 0])[p]);   // "Play only as your first action in the action phase"
A.SEC_147 = { combat: (st, c) => { if (!c.ev.toBase) return; for (const q of [G(st).act ?? c.p, ...opponents(st, G(st).act ?? c.p)]) discardOwn(st, q, 'Chopper: discard a card from your hand'); } };
A.SEC_148 = { defeated: (st, c) => { if (disc(st, c, ['Aggression', 'Heroism'])) spy(st, c, 1, { ready: true }); } };
A.SEC_149 = { played: (st, c) => {
  const t = pick(st, c, 'You may defeat all non-unique upgrades on a unit', all(st).filter(u => upgradesOn(st, u).some(it => it.k !== 'up' || !isUnique(st, it.up))), { may: true, hint: 'foe' }); if (t === null) return;
  for (const it of upgradesOn(st, t).filter(x => x.k !== 'up' || !isUnique(st, x.up))) if (isUnit(st, t)) defeatUpgrade(st, it);
} };
A.SEC_150 = { combat: (st, c) => { if (!c.ev.toBase || !isUnit(st, c.me) || !yn(st, c.p, 'Valiant Commando: defeat it to deal 3 damage to that base?', { src: c.me })) return; const q = defender(st, c); if (defeat(st, c.me)) damageBase(st, q, 3); } };
A.SEC_151 = { stat: (st, s, u) => (u === s && opponents(st, ctrlOf(st, s)).some(q => resources(st, ctrlOf(st, s)) < resources(st, q)) ? { p: 2 } : null) };
A.SEC_152 = { played: (st, c) => dmg1(st, c, 2, 'You may deal 2 damage to a ready unit', all(st).filter(u => !card(st, u).x), { may: true }) };
A.SEC_153 = { defeated: (st, c) => { const q = pickOpp(st, c, 'Luthen\'s Haulcraft: choose an opponent'); if (!disc(st, c, ['Aggression', 'Aggression', 'Heroism'])) return; const n = Math.min(2, P(st, q).hand.length); if (n) discardMany(st, q, pickMany(st, q, 'Discard a card from your hand', P(st, q).hand, n, { min: n, hint: 'worst' })); } };
A.SEC_154 = { defeated: (st, c) => { const t = pick(st, c, 'You may ready a unit that costs 5 or less', all(st).filter(u => costOfCard(st, u) <= 5 && card(st, u).x), { may: true, hint: 'ally' }); if (t !== null) ready(st, t); } };
A.SEC_155 = {
  stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && isUnique(st, u) && hasInitiative(st, ctrlOf(st, s)) ? { kw: { raid: 2 } } : null),
  played: (st, c) => { for (const t of pickMany(st, c.p, 'Deal 2 damage to a ground unit', all(st).filter(x => ground(st, x)), 3, { hint: 'foe' })) damage(st, t, 2, { defer: true }); sweep(st); },
};
A.SEC_156 = { trait: 'Rebel', grant: { defeated: (st, c) => { const n = mine(st, c).filter(u => u !== c.me && hasTrait(st, u, 'Rebel')).length; if (n) for (const q of opps(st, c)) damageBase(st, q, n, { by: c.p }); } } };
E2('SEC_157', (st, c) => attackWith(st, c.p, { p: 1, kw: { overwhelm: true }, before: (u, t) => { if (t !== 'base') addFx(st, { k: 'noAbil', u: t, until: 'attack' }); } }));
E2('SEC_158', (st, c) => { if (defeatedWhileAttacking(st, c.p)) draw(st, c.p, 3); });
A.SEC_159 = { when: [{ ev: 'cardsDrawn', run: (st, c) => { if (disc(st, c, ['Aggression', 'Aggression'])) spy(st, c); } }] };
A.SEC_162 = { attack: (st, c) => { const t = pick(st, c, 'You may deal 1 damage to another friendly unit (2 damage to the defending player\'s base)', others(st, c), { may: true, hint: 'sac' }); if (t !== null && damage(st, t, 1) > 0) damageBase(st, defender(st, c), 2, { by: c.p }); } };
A.SEC_163 = { played: (st, c) => { const it = pickUpgrade(st, c.p, 'You may defeat an upgrade', all(st), { may: true, hint: 'foe' }); if (it) defeatUpgrade(st, it); } };
A.SEC_164 = { attack: (st, c) => { if (!disc(st, c, ['Aggression'])) damageBase(st, c.p, 2); } };
A.SEC_165 = { played: (st, c) => { const t = pick(st, c, 'You may deal 1 damage to a friendly unit with 2 or less power and ready it', mine(st, c).filter(u => power(st, u) <= 2), { may: true, hint: 'ally' }); if (t !== null) { damage(st, t, 1); if (isUnit(st, t)) ready(st, t); } } };
A.SEC_168 = { when: [{ ev: 'takeInit', if: (st, c) => c.ev.p === c.p, run: (st, c) => { const t = pickUnitOrBase(st, c.p, 'Deal 2 damage to a base', [], { hint: 'foe' }); if (t !== null) hitAny(st, t, 2, c.p); } }] };
A.SEC_169 = { played: (st, c) => {
  const ts = pickMany(st, c.p, 'Deal 1 damage to another ground unit', all(st).filter(u => u !== c.me && ground(st, u)), 4, { hint: 'foe' });
  let friendly = false;
  for (const t of ts) { const own = ctrlOf(st, t) === c.p; if (damage(st, t, 1, { defer: true }) > 0 && own) friendly = true; }
  sweep(st);
  if (!friendly) damageBase(st, c.p, 2);
} };
A.SEC_170 = { entersReady: (st, u, p) => opponents(st, p).some(q => !units(st, q).some(x => ground(st, x))) };
A.SEC_171 = {
  stat: (st, s, u) => (u === s ? { kw: { raid: enemyUnits(st, ctrlOf(st, s)).filter(x => isDamaged(st, x)).length } } : null),
  played: (st, c) => dmg1(st, c, 1, 'You may deal 1 damage to a unit', all(st), { may: true }),
  attack: (st, c) => dmg1(st, c, 1, 'You may deal 1 damage to a unit', all(st), { may: true }),
};
A.SEC_172 = { played: (st, c) => mayAttack(st, c, () => true, { ask: 'Cinta Kaz: attack with a unit?' }) };
A.SEC_174 = { completes: (st, c) => mayAttack(st, c, u => u !== c.me && hasAspect(st, u, 'Aggression'), { ask: 'Attack with another Aggression unit?' }) };
A.SEC_175 = { played: (st, c) => spy(st, c) };
E2('SEC_177', (st, c) => {
  const t = pick(st, c, 'You may ready a unit that didn\'t attack or enter play this phase', all(st).filter(u => card(st, u).x && !ph(st).attacked.includes(u) && card(st, u).ent !== G(st).round), { may: true, hint: 'ally' });
  if (t !== null) ready(st, t);
  spy(st, c);
});
E2('SEC_178', (st, c) => { const q = pickPlayer(st, c.p, 'Choose a player: they discard a card from their hand', { hint: 'opp' }); const d = discardOwn(st, q); if (d !== null && costOfCard(st, d) <= 3) spy(st, c); });
E2('SEC_179', (st, c) => attackWith(st, c.p, { p: P(st, c.p).hand.length }));
E2('SEC_180', (st, c) => {
  const t = pick(st, c, 'Deal 3 damage to a unit', all(st), { hint: 'foe' }); if (t === null) return;
  const z = arenaOf(st, t);
  damage(st, t, 3);
  if (hasInitiative(st, c.p)) dmg1(st, c, 2, 'You may deal 2 damage to another unit in the same arena', all(st).filter(u => u !== t && arenaOf(st, u) === z), { may: true });
});
E2('SEC_181', (st, c) => { spy(st, c); if (disc(st, c, ['Aggression'])) spy(st, c); });
E2('SEC_182', (st, c) => { if (disc(st, c, ['Aggression', 'Aggression'])) dmg1(st, c, 5, 'Deal 5 damage to a unit', all(st)); });
E2('SEC_183', st => { for (const u of all(st).filter(x => isDamaged(st, x))) damage(st, u, 3, { defer: true }); sweep(st); });

// ---------------------------------------------------------------------------------------------
// Cunning
// ---------------------------------------------------------------------------------------------
A.SEC_184 = A.SOR_176;   // ISB Agent (reprint)
A.SEC_185 = { attack: (st, c) => { const t = pick(st, c, 'You may choose a ground unit: it loses its keywords for this phase', all(st).filter(x => ground(st, x)), { may: true, hint: 'foe' }); if (t !== null) { addFx(st, { k: 'mod', u: t, v: { loseKw: KEYWORD_NAMES }, until: 'phase' }); say(st, `${nameOf(st, t)} loses its keywords for this phase`); } } };
A.SEC_186 = { played: (st, c) => {
  const q = pickOpp(st, c, 'Garindan: look at which opponent\'s hand?'); if (!P(st, q).hand.length) return;
  const n = nameACard(st, c, 'Name a card: look at your opponent\'s hand and discard a card with that name');
  say(st, `${seatName(st, c.p)} names ${n}`);
  peek(st, c.p, P(st, q).hand); say(st, `${seatName(st, c.p)} looks at ${seatName(st, q)}'s hand`);
  const d = pick(st, c, `Discard a card named ${n}`, P(st, q).hand.filter(u => nameOf(st, u) === n), { hint: 'best' });
  if (d !== null) discardMany(st, q, [d]);
} };
A.SEC_187 = { defend: (st, c) => { if (isUnit(st, c.me) && ground(st, c.me)) bounce(st, c.me); } };
A.SEC_188 = { attack: (st, c) => { const ls = players(st).flatMap(x => leadersHome(st, x)).filter(u => card(st, u).x); const t = pick(st, c, 'You may ready a non-unit leader', ls, { may: true, hint: 'ally' }); if (t !== null) { ready(st, t); say(st, `${nameOf(st, t)} readies`); } } };
A.SEC_189 = { played: (st, c) => { const t = pick(st, c, 'You may exhaust a unit', all(st), { may: true, hint: 'foe' }); if (t !== null) exhaust(st, t); } };
A.SEC_190 = { attack: (st, c) => { if (disc(st, c, ['Cunning', 'Cunning', 'Villainy'])) readyResN(st, c.p, 2); } };
A.SEC_191 = { played: (st, c) => spy(st, c, 2) };
A.SEC_192 = { played: (st, c) => {
  const t = pick(st, c, 'Take control of an enemy non-leader Vehicle unit', foes(st, c).filter(u => nonLeader(st, u) && hasTrait(st, u, 'Vehicle')), { hint: 'foe' }); if (t === null) return;
  takeControl(st, t, c.p);
  if (isUnit(st, c.me)) addFx(st, { k: 'ownerBack', src: c.me, u: t });
} };
A.SEC_193 = {   // Grand Admiral Thrawn, Grand Schemer
  played: (st, c) => {
    const q = pickOpp(st, c, 'Grand Admiral Thrawn: which opponent may choose a unit for him to capture?');
    const t = pickUnit(st, q, 'Grand Admiral Thrawn: choose a non-leader unit you control for him to capture (or none: he readies)', units(st, q).filter(x => nonLeader(st, x)), { may: true, hint: 'sac' });
    if (t !== null && isUnit(st, c.me)) capture(st, c.me, t); else ready(st, c.me);
  },
  defeated: (st, c) => {
    const f = pick(st, c, 'Choose a friendly unit (it captures an enemy non-leader unit in its arena)', mine(st, c).filter(u => foes(st, c).some(e => nonLeader(st, e) && arenaOf(st, e) === arenaOf(st, u))), { hint: 'ally' }); if (f === null) return;
    const t = pick(st, c, `${nameOf(st, f)} captures`, foes(st, c).filter(e => nonLeader(st, e) && arenaOf(st, e) === arenaOf(st, f)), { hint: 'foe' }); if (t !== null) capture(st, f, t);
  },
};
E2('SEC_194', (st, c) => {
  // an opponent whose previous action attacked your base (la.bases: whose bases, with three or more players)
  const hit = opps(st, c).some(q => { const la = (ph(st).lastAct || [])[q]; return la && la.base && (!la.bases || la.bases.includes(c.p)); });
  if (!hit) return;
  playFromHand(st, c.p, { filter: x => unitCard(st, x), fx: [{ k: 'mod', v: { kw: { ambush: true } }, until: 'phase' }], prompt: 'Play a unit from your hand (it gains Ambush for this phase)' });
});
E2('SEC_195', (st, c) => {
  const t = pick(st, c, 'Your base captures an enemy non-leader unit', foes(st, c).filter(x => nonLeader(st, x)), { hint: 'foe' }); if (t === null) return;
  if (capture(st, P(st, c.p).base, t)) addFx(st, { k: 'atRegroup', p: c.p, name: 'arrest', u: t });
});
REG.delayed.arrest = (st, f) => { if (zoneOf(st, f.u) === 'cap' && capturedBy(st, P(st, f.p).base).includes(f.u)) rescue(st, f.u); };
E2('SEC_196', (st, c) => { const n = Math.min(mine(st, c).filter(x => official(st, x)).length, foes(st, c).length); for (const t of pickMany(st, c.p, 'Exhaust an enemy unit', foes(st, c), n, { min: n, hint: 'foe' })) exhaust(st, t); });
A.SEC_197 = { attack: (st, c) => { if (!P(st, c.p).hand.length || !yn(st, c.p, 'Furtive Handmaiden: discard a card to draw a card?', { src: c.me })) return; if (discardOwn(st, c.p) !== null) draw(st, c.p, 1); } };
A.SEC_198 = { attack: (st, c) => { if (!P(st, c.p).hand.length || !yn(st, c.p, 'Bail Organa: discard a card to create a Spy token?', { src: c.me })) return; if (discardOwn(st, c.p) !== null) spy(st, c); } };
A.SEC_200 = { played: (st, c) => {
  const it = pickUpgrade(st, c.p, 'You may return an upgrade that costs 3 or less to its owner\'s hand', all(st), { may: true, hint: 'foe', filter: x => x.k !== 'up' || costOfCard(st, x.up) <= 3 });
  if (!it) return;
  if (it.k === 'up') { if (detach(st, it.up, 'hand') !== false) say(st, `${nameOf(st, it.up)} returns to its owner's hand`); } else { const h = card(st, it.u); if (it.k === 'ex') h.ex--; else h.sh--; say(st, `A token is removed from ${nameOf(st, it.u)}`); }
} };
A.SEC_201 = { stat: (st, s, u) => (u === s && controls(st, ctrlOf(st, s), 'Padmé Amidala') ? { kw: { raid: 2 } } : null) };
const propagandist = (st, c) => { const t = pick(st, c, 'Give another friendly unit +1/+0 and Saboteur for this phase', others(st, c), { hint: 'ally' }); if (t !== null) { stFx(st, t, 1, 0); kwFx(st, t, { saboteur: true }); } };
A.SEC_202 = { played: propagandist, defeated: propagandist };
A.SEC_203 = { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) ? { kw: { hidden: true } } : null) };
A.SEC_204 = { attack: (st, c) => { const t = pick(st, c, 'Ready an exhausted enemy unit', foes(st, c).filter(u => card(st, u).x), { hint: 'sac' }); if (t !== null) ready(st, t); } };
A.SEC_205 = { combat: (st, c) => {
  if (!c.ev.toBase) return;
  const q = defender(st, c), [d] = discardTop(st, q, 1); if (d === undefined) return;
  say(st, `${seatName(st, c.p)} discards ${nameOf(st, d)} from ${seatName(st, q)}'s deck: they may play it this phase, ignoring its aspect penalties`);
  addFx(st, { k: 'playDisc', p: c.p, u: d, noPenalty: true, until: 'phase' });
} };
A.SEC_206 = { played: (st, c) => { const t = pick(st, c, 'You may give a unit -3/-0 for this phase', all(st), { may: true, hint: 'foe' }); if (t !== null) stFx(st, t, -3, 0); } };
A.SEC_207 = { defeated: (st, c) => { const z = choose(st, c.p, 'Choose an arena: exhaust each enemy unit in it', [['ground', 'Ground'], ['space', 'Space']]) === 'sground' ? 'ground' : 'space'; for (const u of foes(st, c).filter(x => arenaOf(st, x) === z)) exhaust(st, u); say(st, `Each enemy ${z} unit is exhausted`); } };
A.SEC_208 = { attack: (st, c) => { for (const t of [c.ev.t, c.ev.t2]) if (t !== undefined && t !== 'base' && isUnit(st, t) && card(st, t).x) stFx(st, t, -4, 0, 'attack'); } };
A.SEC_209 = { when: [{ ev: 'attackDefeats', if: (st, c) => c.ev.u === c.me && foes(st, c).some(x => nonLeader(st, x)), run: (st, c) => { const t = pick(st, c, 'You may choose an enemy non-leader unit: The Mandalorian captures it', foes(st, c).filter(x => nonLeader(st, x)), { may: true, hint: 'foe' }); if (t !== null && isUnit(st, c.me)) capture(st, c.me, t); } }] };
A.SEC_210 = { grant: { attack: (st, c) => {
  const qs = defenders(st, c).filter(q => P(st, q).hand.length); if (!qs.length) return;
  const n = nameACard(st, c, 'Name a card: the defending player reveals their hand; a Spy token for each card with that name');
  say(st, `${seatName(st, c.p)} names ${n}`);
  for (const q of qs) reveal(st, q, P(st, q).hand.slice());
  const k = qs.flatMap(q => P(st, q).hand).filter(u => nameOf(st, u) === n).length;
  if (k) spy(st, c, k);
} } };
E2('SEC_211', (st, c) => { searchTop(st, c.p, 3, () => true, 1); if (disc(st, c, ['Cunning', 'Cunning', 'Cunning', 'Heroism', 'Heroism'])) spy(st, c, 2); });
A.SEC_212 = {
  stat: (st, s, u) => (u === s ? { p: capturedBy(st, s).length } : null),
  played: (st, c) => {
    if (!foes(st, c).length) return;
    const e = pick(st, c, 'Choose an enemy unit (it captures)', foes(st, c), { hint: 'foe' });
    const t = pick(st, c, 'Choose a friendly non-leader unit (it is captured)', mine(st, c).filter(x => nonLeader(st, x)), { hint: 'sac' });
    if (e !== null && t !== null) capture(st, e, t);
  },
};
A.SEC_215 = { defeated: (st, c) => { for (const q of opps(st, c)) if (P(st, q).res.some(u => card(st, u).x) && yn(st, q, 'Emissary\'s Sheathipede: ready a resource?')) readyResN(st, q, 1); } };
A.SEC_216 = { action: [{ label: 'Exhaust a resource', cost: { exh: 1 }, run: (st, c) => { const q = pickPlayer(st, c.p, 'Choose a player: exhaust one of their resources', { hint: 'opp' }); exhaustResN(st, q, 1); } }] };
A.SEC_218 = { attack: (st, c) => {
  const top = P(st, c.p).deck[P(st, c.p).deck.length - 1]; if (top === undefined) return;
  say(st, `${seatName(st, c.p)} reveals ${nameOf(st, top)} from the top of their deck`);
  const q = pickOpp(st, c, 'Cikatro Vizago: which opponent may pay 1?');
  if (canPay(st, q, 1) && yn(st, q, `Cikatro Vizago: pay 1 so that ${seatName(st, c.p)} doesn't draw ${nameOf(st, top)}?`, { yes: 'Pay 1', no: 'Let them draw' })) { pay(st, q, 1, { what: 'Cikatro Vizago' }); return; }
  draw(st, c.p, 1);
} };
A.SEC_219 = { attack: (st, c) => {
  const d = disc(st, c, ['Heroism', 'Villainy'], { some: true }); if (!d) return;
  if (d.some(u => hasAspect(st, u, 'Heroism'))) stFx(st, c.me, 2, 0, 'attack');
  if (d.some(u => hasAspect(st, u, 'Villainy'))) for (const t of [c.ev.t, c.ev.t2]) if (t !== undefined && t !== 'base' && isUnit(st, t)) stFx(st, t, -4, 0, 'attack');
} };
A.SEC_220 = { attack: (st, c) => {   // Hired Slicer
  const v = choose(st, c.p, 'Reveal the top 2 cards of which deck?', opps(st, c).length === 1 ? [['me', 'Your deck'], ['opp', 'Opponent\'s deck']] : [['me', 'Your deck'], ...opps(st, c).map(x => [`p${x}`, `${seatName(st, x)}'s deck`])]);
  const q = v === 'sme' ? c.p : v === 'sopp' ? opp(st, c) : Number(v.slice(2));
  const top = topCards(st, q, 2); if (!top.length) return;
  say(st, `${seatName(st, c.p)} reveals ${top.map(x => nameOf(st, x)).join(', ')} from ${seatName(st, q)}'s deck`);
  const tr = new Set(top.flatMap(u => data(st, u).tr || []));
  const t = pick(st, c, 'You may exhaust a unit that shares a trait with one of them', all(st).filter(u => (data(st, u).tr || []).some(x => tr.has(x)) || [...tr].some(x => hasTrait(st, u, x))), { may: true, hint: 'foe' });
  if (t !== null) exhaust(st, t);
  bottomRandom(st, top);
} };
A.SEC_221 = { defeated: (st, c) => { const t = pick(st, c, 'Exhaust an enemy unit', foes(st, c), { hint: 'foe' }); if (t !== null) exhaust(st, t); } };
A.SEC_223 = { played: (st, c) => { if (!disc(st, c, ['Cunning'])) return; for (const q of opps(st, c)) { const h = P(st, q).hand; if (h.length) discardMany(st, q, [h[Math.floor(rnd(st) * h.length)]]); } } };
A.SEC_224 = { stat: (st, s, u) => { const a = atkNow(st); return a && (a.t === u || a.t2 === u) && ctrlOf(st, u) !== ctrlOf(st, s) && card(st, u).x ? { p: -2 } : null; } };
A.SEC_225 = { attack: (st, c) => readyResN(st, c.p, mine(st, c).length) };
A.SEC_227 = { played: (st, c) => { const h = c.ev.host; if (h !== undefined && isUnit(st, h) && hasTrait(st, h, 'Transport') && yn(st, c.p, 'Special Modifications: create a Spy token?', { src: c.me })) spy(st, c); } };
E2('SEC_228', (st, c) => {
  const t = pick(st, c, 'Exhaust a friendly unit', mine(st, c).filter(u => !card(st, u).x), { hint: 'sac' }); if (t === null) return;
  exhaust(st, t);
  attackWith(st, c.p, { filter: u => u !== t, p: 3, prompt: 'Attack with another unit (+3/+0 for this attack)' });
});
E2('SEC_229', (st, c) => attackWith(st, c.p, { dp: -4 }));
E2('SEC_230', (st, c) => {
  if (!disc(st, c, ['Cunning', 'Cunning'])) return;
  const q = pickOpp(st, c, 'Charged with Espionage: look at which opponent\'s hand?'); peek(st, c.p, P(st, q).hand); say(st, `${seatName(st, c.p)} looks at ${seatName(st, q)}'s hand`);
  const d = pick(st, c, 'Discard a unit from their hand', P(st, q).hand.filter(x => unitCard(st, x)), { hint: 'best' }); if (d !== null) discardMany(st, q, [d]);
});
E2('SEC_231', (st, c) => { const t = pick(st, c, 'Choose a unit: for this phase it gains Sentinel and "When this unit is attacked: Create a Spy token"', all(st), { hint: 'ally' }); if (t === null) return; kwFx(st, t, { sentinel: true }); addFx(st, { k: 'grant', u: t, key: 'defend', name: 'secImplicate', until: 'phase' }); });
GRANTS.secImplicate = (st, c) => spies(st, c.p, 1);
E2('SEC_232', (st, c) => {
  draw(st, c.p, 3);
  const a = pick(st, c, 'Put a card from your hand on the top of your deck', P(st, c.p).hand, { hint: 'worst' }); if (a !== null) moveTo(st, a, 'deck');
  const b = pick(st, c, 'Put another card from your hand on the bottom of your deck', P(st, c.p).hand, { hint: 'worst' }); if (b !== null) putOnBottom(st, b);
});
E2('SEC_233', (st, c) => {
  const q = pickOpp(st, c, 'Beguile: look at which opponent\'s hand?'); peek(st, c.p, P(st, q).hand); say(st, `${seatName(st, c.p)} looks at ${seatName(st, q)}'s hand`);
  const t = pick(st, c, 'Return a non-leader unit that costs 6 or less to its owner\'s hand', units(st, q).filter(u => nonLeader(st, u) && costOfCard(st, u) <= 6), { hint: 'foe' }); if (t !== null) bounce(st, t);
});
E2('SEC_234', (st, c) => {
  const t = pick(st, c, 'Exhaust a unit', all(st), { hint: 'foe' }); if (t === null) return;
  exhaust(st, t);
  if (disc(st, c, ['Cunning'])) { const u = pick(st, c, 'Exhaust another unit', all(st).filter(x => x !== t), { hint: 'foe' }); if (u !== null) exhaust(st, u); }
});
E2('SEC_235', (st, c) => { for (const { r, q } of enemyRes(st, c, 2, 'The Wrong Ride: exhaust enemy resource', q => readyRes(st, q))) { exhaust(st, r); say(st, `${seatName(st, q)}'s resource is exhausted`); } });
E2('SEC_236', (st, c) => { const t = pick(st, c, 'Ready a unit that was played this phase', all(st).filter(u => ph(st).played.some(l => l.includes(u))), { hint: 'ally' }); if (t === null) return; ready(st, t); if (costOfCard(st, t) <= 3) spy(st, c); });

// ---------------------------------------------------------------------------------------------
// Villainy, Heroism and neutral
// ---------------------------------------------------------------------------------------------
A.SEC_239 = A.SOR_228;   // Viper Probe Droid (reprint)
A.SEC_240 = { played: (st, c) => damage(st, c.me, 2) };
A.SEC_241 = { played: (st, c) => { if (others(st, c).some(x => official(st, x))) dmg1(st, c, 2, 'You may deal 2 damage to a ground unit', all(st).filter(x => ground(st, x)), { may: true }); } };
A.SEC_242 = { played: (st, c) => {   // Elia Kane: 3 enemy resources at random
  const seen = enemyRes(st, c, 3, 'Elia Kane: look at enemy resource'), look = seen.map(x => x.r);
  if (!look.length) return;
  peek(st, c.p, look);
  const t = pick(st, c, `You looked at ${look.map(x => nameOf(st, x)).join(', ')}: you may defeat 1 of them`, look, { may: true, hint: 'best' }); if (t === null) return;
  const { q } = seen.find(x => x.r === t);
  moveTo(st, t, 'disc'); say(st, `${seatName(st, c.p)} defeats ${seatName(st, q)}'s resource ${nameOf(st, t)}`);
  topAsResource(st, q, { ready: true });
} };
A.SEC_243 = { played: (st, c) => exp1(st, c, 'Give an Experience token to another friendly unit', others(st, c)) };
const nihilus = (st, c) => {
  const os = all(st).filter(u => u !== c.me); if (!os.length) return;
  const min = Math.min(...os.map(x => remaining(st, x)));
  const t = pick(st, c, 'Deal 3 damage to the unit with the least remaining HP among other units', os.filter(u => remaining(st, u) === min), { hint: 'foe' }); if (t === null) return;
  const nv = nonVeh(st, t);
  damage(st, t, 3);
  if (nv && isUnit(st, c.me)) giveExp(st, c.me);
};
A.SEC_244 = { played: nihilus, attack: nihilus };
E2('SEC_245', (st, c) => { const t = pick(st, c, 'Play a card with Plot from your resources (paying its cost)', P(st, c.p).res.filter(u => canPlot(st, c.p, u)), { hint: 'play' }); if (t !== null) playWithPlot(st, c.p, t); });
E2('SEC_246', (st, c) => { spy(st, c); dmg1(st, c, 2, 'Deal 2 damage to a non-Vehicle unit', all(st).filter(x => nonVeh(st, x))); });
E2('SEC_247', (st, c) => { const n = mine(st, c).flatMap(x => aspectsOf(st, x)).filter(a => a === 'Villainy').length; const t = pick(st, c, `Defeat a unit that costs ${n} or less`, all(st).filter(u => costOfCard(st, u) <= n), { hint: 'foe' }); if (t !== null) defeat(st, t); });
A.SEC_248 = { attack: (st, c) => { if (disc(st, c, ['Heroism', 'Heroism'])) sentinelPhase(st, c, 'Give a unit Sentinel for this phase', all(st)); } };
A.SEC_249 = { stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).some(x => x !== s && official(st, x)) ? { kw: { raid: 2 } } : null) };
A.SEC_252 = { defeated: (st, c) => { for (const u of mine(st, c).filter(x => hasTrait(st, x, 'Rebel'))) giveExp(st, u); } };
A.SEC_253 = { played: (st, c) => { const t = pick(st, c, 'Covert Operative captures an enemy non-leader unit that costs 2 or less', foes(st, c).filter(u => nonLeader(st, u) && costOfCard(st, u) <= 2), { hint: 'foe' }); if (t !== null && isUnit(st, c.me)) capture(st, c.me, t); } };
A.SEC_254 = { played: (st, c) => { if (mine(st, c).some(x => isDamaged(st, x))) dmg1(st, c, 2, 'You may deal 2 damage to an enemy unit', foes(st, c), { may: true }); } };
A.SEC_255 = { played: (st, c) => sentinelPhase(st, c, 'Give a unit Sentinel for this phase', all(st)) };
A.SEC_256 = { played: (st, c) => { const h = c.ev.host; if (h === undefined || !isUnit(st, h)) return; const t = pick(st, c, `${nameOf(st, h)} captures an enemy non-leader unit with less remaining HP`, foes(st, c).filter(u => nonLeader(st, u) && remaining(st, u) < remaining(st, h)), { hint: 'foe' }); if (t !== null) capture(st, h, t); } };
E2('SEC_257', (st, c) => { const n = mine(st, c).flatMap(x => aspectsOf(st, x)).filter(a => a === 'Heroism').length; playFromHand(st, c.p, { filter: x => unitCard(st, x), reduce: n, prompt: `Play a unit from your hand (${n} less)` }); });
E2('SEC_258', (st, c) => { dmg1(st, c, 3, 'Deal 3 damage to a unit', all(st)); healBase(st, c.p, 3); });
A.SEC_260 = { played: (st, c) => {
  const q = pickOpp(st, c, 'Inspector\'s Shuttle: which opponent reveals their hand?'); if (!P(st, q).hand.length) return;
  const n = nameACard(st, c, 'Name a card: your opponent reveals their hand; an Experience token for each copy');
  say(st, `${seatName(st, c.p)} names ${n}`);
  reveal(st, q, P(st, q).hand.slice());
  const k = P(st, q).hand.filter(u => nameOf(st, u) === n).length;
  if (k && isUnit(st, c.me)) giveExp(st, c.me, k);
} };
A.SEC_261 = { defeated: (st, c) => { addFx(st, { k: 'cost', p: c.p, n: -1, req: { unit: true, trait: 'Official' }, once: 1, until: 'phase' }); say(st, 'The next Official unit played this phase costs 1 less'); } };
A.SEC_263 = { defeated: (st, c) => { for (const u of foes(st, c).filter(x => ground(st, x) && card(st, x).x)) damage(st, u, 1, { defer: true }); sweep(st); } };
A.SEC_264 = { grant: { attack: (st, c) => {
  if (!canPay(st, c.p, 2) || !yn(st, c.p, 'Clandestine Connections: pay 2 to deal 2 damage to a base?', { src: c.me })) return;
  pay(st, c.p, 2);
  const t = pickUnitOrBase(st, c.p, 'Deal 2 damage to a base', [], { hint: 'foe' }); if (t !== null) hitAny(st, t, 2, c.p);
} } };

/** An event's ability (E in cards.js, local here so an entry can carry more keys). */
function E2(id, fn) { A[id] = { ...(A[id] || {}), event: fn }; }
