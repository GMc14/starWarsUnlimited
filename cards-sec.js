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
 *   Erso), losing every keyword ({ k: 'noKwAll' }), damage made larger (lessDamage returning more: Vigil), "can't be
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
  leadersHome, players, opponents,
} from './core.js';
import { attackWith, playCard, canPlay, canAttack, upgradeHosts, canPlot, playWithPlot, canPayN, pay, canPay } from './rules.js';
import { A, opp, foes, mine, all, stFx, kwFx, pick, nonLeader, ground, atkNow, peek, pickUnitOrBase, hitAny, searchTop, bottomRandom, playFromHand, pickUpgrade, nameACard, controls, opps, pickOpp, defender } from './cards.js';
const enemyUnits = p => opponents(p).flatMap(units);

const space = u => arenaOf(u) === 'space';
const nonVeh = u => !hasTrait(u, 'Vehicle');
const official = u => hasTrait(u, 'Official');
const others = c => mine(c).filter(u => u !== c.me);
const unitCard = u => data(u).t === 'unit';
const FIVE = ['Vigilance', 'Command', 'Aggression', 'Cunning', 'Heroism'];
/** "You may disclose …" for card c's controller. */
const disc = (c, need, o = {}) => disclose(c.p, need, { src: c.me, ...o });
const spy = (c, n = 1, o) => spies(c.p, n, o);
const exp1 = (c, prompt, cands, o = {}) => { const t = pick(c, prompt, cands, { hint: 'ally', ...o }); if (t !== null) giveExp(t); return t; };
const sentinelPhase = (c, prompt, cands, o = {}) => { const t = pick(c, prompt, cands, { hint: 'ally', ...o }); if (t !== null) { kwFx(t, { sentinel: true }); say(`${nameOf(t)} gains Sentinel for this phase`); } return t; };
const dmg1 = (c, n, prompt, cands, o = {}) => { const t = pick(c, prompt, cands, { hint: 'foe', ...o }); if (t !== null) damage(t, n); return t; };
/** "You may attack with (another) unit": asked only when one can attack. */
function mayAttack(c, filter, o = {}) {
  const cands = units(c.p).filter(u => filter(u) && canAttack(u, o));
  if (!cands.length) return false;
  if (!o.must && !yn(c.p, o.ask || 'Attack with another unit?', { src: c.me })) return false;
  return attackWith(c.p, { ...o, filter });
}
/** Heal up to n damage divided among cands (a live list); returns the total healed. */
function healAmong(c, n, cands) {
  let left = n, total = 0;
  while (left > 0) {
    const cs = cands().filter(u => card(u).d > 0);
    const t = pick(c, `Heal damage from a unit (${left} left)`, cs, { may: true, hint: 'heal' });
    if (t === null) break;
    const k = num(c.p, `Heal how much from ${nameOf(t)}?`, 1, Math.min(left, card(t).d));
    total += heal(t, k); left -= k;
  }
  return total;
}
/** Ready up to n of p's exhausted resources. */
const readyResN = (p, n) => { let k = 0; for (const r of P(p).res) if (k < n && card(r).x) { ready(r); k++; } if (k) say(`${seatName(p)} readies ${k === 1 ? 'a resource' : `${k} resources`}`); };
/** Exhaust n of p's ready resources. */
const exhaustResN = (p, n) => { const r = readyRes(p).slice(0, n); for (const x of r) exhaust(x); if (r.length) say(`${seatName(p)}'s ${r.length === 1 ? 'resource is' : `${r.length} resources are`} exhausted`); };
const topAsResource = (p, o = {}) => { const top = P(p).deck[P(p).deck.length - 1]; if (top === undefined) return null; addResource(p, top, o); say(`${seatName(p)} puts the top card of their deck into play as a resource${o.ready ? ' (ready)' : ''}`); return top; };
/** Play an upgrade from `list` on a friendly non-Vehicle unit, with the play options o (Lama Su); returns the host or null. */
function upgradeOnFriendlyNonVeh(c, list, o, may) {
  const hosts = up => upgradeHosts(c.p, up).filter(h => ctrlOf(h) === c.p && nonVeh(h) && canPlay(c.p, up, { ...o, to: h }));
  const cands = list.filter(up => data(up).t === 'upgrade' && hosts(up).length);
  const up = pick(c, 'Play an upgrade on a friendly non-Vehicle unit (it costs 1 less)', cands, { may, hint: 'play' });
  if (up === null) return null;
  const h = pick(c, `Attach ${nameOf(up)} to`, hosts(up), { hint: 'ally' });
  playCard(c.p, up, { ...o, to: h });
  return h;
}
const defeatedWhileAttacking = p => ph().defeated.some(x => x.ctrl === p && x.attacking);
const friendlyDefeated = p => ph().defeated.some(x => x.ctrl === p);
/** Discard a card from player q's own hand, chosen by q. Returns the card or null. */
const discardOwn = (q, prompt = 'Discard a card from your hand') => { if (!P(q).hand.length) return null; const t = pickUnit(q, prompt, P(q).hand, { hint: 'worst' }); discardMany(q, [t]); return t; };

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
A.SEC_001 = {   // Chancellor Palpatine, How Liberty Dies
  lead: { action: [{ label: 'Search the top 5 cards of your deck for a card with Plot and draw it', cost: { exh: 1, res: 1 }, run: c => searchTop(c.p, 5, u => printedPlot(card(u).id), 1) }] },
  unit: { deployed: c => { addFx({ k: 'cost', p: c.p, n: -3, once: 1, req: { plot: true }, until: 'phase' }); say('The next card played using Plot this phase costs 3 less'); } },
};
A.SEC_002 = {   // Jabba the Hutt, Wonderful Human Being
  lead: { action: [{ label: 'A friendly damaged unit deals 1 damage (2 if it has 3 or more damage) to an enemy unit', cost: { exh: 1, res: 1 }, can: c => mine(c).some(isDamaged) && foes(c).length > 0, run: c => {
    const f = pick(c, 'Choose a friendly damaged unit', mine(c).filter(isDamaged), { hint: 'ally' }); if (f === null) return;
    const n = card(f).d >= 3 ? 2 : 1;
    const t = pick(c, `${nameOf(f)} deals ${n} damage to an enemy unit`, foes(c), { hint: 'foe' }); if (t !== null) damage(t, n, { src: f });
  } }] },
  unit: { when: [{ ev: 'unitDamaged', if: c => c.ev.ctrl === c.p && c.ev.u !== c.me && isUnit(c.ev.u) && remaining(c.ev.u) > 0 && card(c.me).jr !== G().round && foes(c).length > 0, run: c => {
    if (!yn(c.p, `Jabba the Hutt: have ${nameOf(c.ev.u)} deal ${c.ev.n} damage to an enemy unit (once each round)?`, { src: c.me })) return;
    card(c.me).jr = G().round;
    const t = pick(c, `${nameOf(c.ev.u)} deals ${c.ev.n} damage to`, foes(c), { hint: 'foe' }); if (t !== null) damage(t, c.ev.n, { src: c.ev.u });
  } }] },
};
A.SEC_003 = {   // Lama Su, We Modified Their Genetics
  lead: { action: [{ label: 'Play an upgrade from your hand on a friendly non-Vehicle unit (1 less); deal 1 damage to that unit', cost: { exh: 1 }, run: c => { const h = upgradeOnFriendlyNonVeh(c, P(c.p).hand, { reduce: 1 }, false); if (h !== null && isUnit(h)) damage(h, 1); } }] },
  unit: { completes: c => upgradeOnFriendlyNonVeh(c, P(c.p).disc, { reduce: 1 }, true) },
};
const leiaExp = c => {
  const d = disclose(c.p, FIVE, { any: true, may: c.ev.t !== undefined, src: c.me });
  if (!d) return;
  const t = pick(c, `Give an Experience token to a unit that doesn't share an aspect with ${nameOf(d[0])}`, all().filter(u => !aspectsOf(u).some(a => aspectsOf(d[0]).includes(a))), { hint: 'ally' });
  if (t !== null) giveExp(t);
};
A.SEC_004 = {   // Leia Organa, Of a Secret Bloodline
  lead: { action: [{ label: 'Disclose an aspect; give an Experience token to a unit that doesn\'t share an aspect with the card', cost: { exh: 1, res: 1 }, run: leiaExp }] },
  unit: { attack: leiaExp },
};
A.SEC_005 = {   // Satine Kryze, Standing on Principles (unit side: Restore 4, from the card data)
  lead: { action: [{ label: 'Heal up to 2 damage from a unit; deal that much damage to your base', cost: { exh: 1 }, run: c => {
    const t = pick(c, 'Heal up to 2 damage from a unit', all().filter(isDamaged), { may: true, hint: 'heal' }); if (t === null) return;
    const n = heal(t, num(c.p, 'Heal how much?', 1, Math.min(2, card(t).d)));
    if (n) damageBase(c.p, n);
  } }] },
  unit: {},
};
A.SEC_006 = {   // Colonel Yularen, This is Why We Plan
  lead: { action: [{ label: 'Attack with a unit; then you may attack with another unit that costs less than it', cost: { exh: 1 }, run: c => {
    if (!attackWith(c.p)) return;
    const first = G().lastAttacker;
    mayAttack(c, u => u !== first && costOfCard(u) < costOfCard(first), { ask: `Attack with another unit that costs less than ${nameOf(first)}?` });
  } }] },
  unit: { completes: c => mayAttack(c, u => u !== c.me && costOfCard(u) <= 4, { ask: 'Attack with another unit that costs 4 or less?' }) },
};
const drydenPlay = (c, max) => playFromHand(c.p, { filter: u => unitCard(u) && costOfCard(u) <= max, fx: [{ k: 'kw', kw: { ambush: true }, until: 'phase' }], prompt: 'Play a unit from your hand (it gains Ambush for this phase)' });
A.SEC_007 = {   // Dryden Vos, I Never Ask Twice
  lead: { action: [{ label: 'Discard a card that costs 6 or more: play a unit that costs 5 or less (it gains Ambush)', cost: { exh: 1 }, can: c => P(c.p).hand.some(u => costOfCard(u) >= 6), run: c => {
    const d = pick(c, 'Discard a card that costs 6 or more from your hand', P(c.p).hand.filter(u => costOfCard(u) >= 6), { hint: 'worst' }); if (d === null) return;
    discardMany(c.p, [d]);
    drydenPlay(c, 5);
  } }] },
  unit: { action: [{ label: 'Play a unit from your hand (it gains Ambush for this phase)', cost: { discard: 1 }, run: c => drydenPlay(c, 99) }] },
};
A.SEC_008 = {   // Bail Organa, Doing Everything He Can
  lead: {
    epicCost: { exh: 1, discard: 2 },
    action: [{ label: 'If a friendly unit was defeated this phase, return a friendly resource to hand and put the top card of your deck into play as a resource', cost: { exh: 1, res: 1 }, run: c => {
      if (!friendlyDefeated(c.p)) return;
      const r = pick(c, 'Return a friendly resource to its owner\'s hand', P(c.p).res, { hint: 'res' }); if (r === null) return;
      moveTo(r, 'hand'); say(`${seatName(c.p)} returns a resource to hand`);
      topAsResource(c.p);
    } }],
  },
  unit: { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.from === 'res', run: c => healBase(c.p, 1) }] },
};
const monPen = (s, p, u, o) => ctrlOf(s) === p && data(u).t === 'unit' && !(o && o.pilot) && hasTrait(u, 'Official') && !hasAspect(u, 'Villainy');
A.SEC_009 = {   // Mon Mothma, Forming a Coalition (Forceteki: the +0/+1 is on the unit side)
  lead: { noPenalty: monPen },
  unit: { noPenalty: monPen, stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) && official(u) ? { h: 1 } : null) },
};
A.SEC_010 = {   // Dedra Meero, Not Wasting Time
  lead: { action: [{ label: 'Choose an enemy unit: its controller deals 2 damage to it, or you draw a card', cost: { exh: 1, res: 1 }, can: c => foes(c).length > 0, run: c => {
    const t = pick(c, 'Choose an enemy unit', foes(c), { hint: 'foe' }); if (t === null) return;
    if (yn(ctrlOf(t), `Dedra Meero: deal 2 damage to your ${nameOf(t)}? (If you don't, ${seatName(c.p)} draws a card.)`, { yes: 'Deal 2 damage', no: 'Let them draw' })) damage(t, 2);
    else draw(c.p, 1);
  } }] },
  unit: { stat: (s, u) => (u === s && opponents(ctrlOf(s)).some(q => P(ctrlOf(s)).hand.length > P(q).hand.length) ? { kw: { raid: 2 } } : null) },
};
A.SEC_011 = {   // Governor Pryce, Tyrant of Lothal
  lead: { action: [{ label: 'Ready a token unit', cost: { exh: 1, res: 1 }, run: c => { const t = pick(c, 'Ready a token unit', all().filter(isToken), { hint: 'ally' }); if (t !== null) ready(t); } }] },
  unit: { stat: (s, u) => (u === s ? { p: units(ctrlOf(s)).filter(x => isToken(x) && !card(x).x).length } : null), attack: c => spy(c) },
};
A.SEC_012 = {   // Cassian Andor, Climb!
  lead: { stat: (s, u) => (ctrlOf(u) === ctrlOf(s) && (ph().baseHit || []).some(x => x.u === u && x.p !== ctrlOf(s)) ? { kw: { untargetable: true } } : null) },
  unit: { noHpDefeatIf: u => hasInitiative(ctrlOf(u)), noEnemyDefeat: u => hasInitiative(ctrlOf(u)) },
};
A.SEC_013 = {   // Luthen Rael, Don't You Want to Fight For Real?
  lead: { when: [{ ev: 'unitDefeated', if: c => c.ev.ctrl === c.p && c.ev.attacking && !card(c.me).x, run: c => {
    if (!yn(c.p, 'Luthen Rael: exhaust him to deal 1 damage to a unit or base?', { src: c.me })) return;
    exhaust(c.me);
    const t = pickUnitOrBase(c.p, 'Deal 1 damage to a unit or base', all(), { hint: 'foe' }); if (t !== null) hitAny(t, 1, c.p);
  } }] },
  unit: { when: [{ ev: 'unitDefeated', if: c => c.ev.ctrl === c.p && c.ev.attacking, run: c => {
    const t = pickUnitOrBase(c.p, 'You may deal 2 damage to a unit or base', all(), { may: true, hint: 'foe' }); if (t !== null) hitAny(t, 2, c.p);
  } }] },
};
A.SEC_014 = {   // Sly Moore, Cipher in the Dark
  lead: { action: [{ label: 'If there are 4 or more exhausted units in play, create a Spy token', cost: { exh: 1, res: 1 }, run: c => { if (all().filter(u => card(u).x).length >= 4) spy(c); } }] },
  unit: { attack: c => dmg1(c, 2, 'You may deal 2 damage to an exhausted unit', all().filter(u => card(u).x), { may: true }) },
};
A.SEC_015 = {   // C-3PO, Human-Cyborg Relations
  lead: { action: [{ label: 'If you control an exhausted unit, exhaust a unit', cost: { exh: 1, res: 1 }, run: c => { if (!mine(c).some(u => card(u).x)) return; const t = pick(c, 'Exhaust a unit', all(), { hint: 'foe' }); if (t !== null) exhaust(t); } }] },
  unit: { attack: c => { if (!others(c).some(u => card(u).x)) return; const t = pick(c, 'You may exhaust a unit', all(), { may: true, hint: 'foe' }); if (t !== null) exhaust(t); } },
};
const padmeEvs = run => ['handDiscards', 'revealed'].map(ev => ({ ev, if: c => c.ev.p === c.p, run }));
A.SEC_016 = {   // Padmé Amidala, What Do You Have to Hide?
  lead: { when: padmeEvs(c => {
    if (card(c.me).x || !all().length || !yn(c.p, 'Padmé Amidala: exhaust her to deal 1 damage to a unit?', { src: c.me })) return;
    exhaust(c.me); dmg1(c, 1, 'Deal 1 damage to a unit', all());
  }) },
  unit: { when: padmeEvs(c => dmg1(c, 1, 'Padmé Amidala: you may deal 1 damage to a unit', all(), { may: true })) },
};
A.SEC_017 = {   // Sabé, Queen's Shadow
  lead: { when: [{ ev: 'baseDamaged', if: c => c.ev.combat && c.ev.by === c.p && c.ev.p !== c.p && !card(c.me).x && P(c.ev.p).deck.length > 0, run: c => {
    if (!yn(c.p, 'Sabé: exhaust her to look at the top 2 cards of the defending player\'s deck and discard 1?', { src: c.me })) return;
    exhaust(c.me);
    const q = c.ev.p, top = topCards(q, 2);
    peek(c.p, top);
    const d = pick(c, 'Discard one of these (the other goes back on top)', top, { hint: 'best' });
    if (d !== null) { moveTo(d, 'disc'); (ph().discarded ||= []).push({ u: d, p: q, from: 'deck' }); say(`${seatName(c.p)} discards ${nameOf(d)} from ${seatName(q)}'s deck`); }
  } }] },
  unit: { combat: c => {
    if (!c.ev.toBase) return;
    const q = defender(c);
    peek(c.p, P(q).hand); say(`${seatName(c.p)} looks at ${seatName(q)}'s hand`);
    const d = pick(c, 'You may discard a card from their hand (they draw a card)', P(q).hand, { may: true, hint: 'best' });
    if (d !== null) { discardMany(q, [d]); draw(q, 1); }
  } },
};
A.SEC_018 = {   // DJ, Need a Lift?
  lead: { action: [{ label: 'Play a unit from your hand (1 less); a friendly unit you choose captures it', cost: { exh: 1 }, can: c => mine(c).length > 0 && P(c.p).hand.some(u => unitCard(u) && canPlay(c.p, u, { reduce: 1 })), run: c => {
    const f = pick(c, 'Choose a friendly unit (it captures the unit you play)', mine(c), { hint: 'ally' }); if (f === null) return;
    playFromHand(c.p, { filter: unitCard, reduce: 1, capturedBy: f, prompt: `Play a unit from your hand (1 less): ${nameOf(f)} captures it` });
  } }] },
  unit: { rescuedReady: true },
};

// ---------------------------------------------------------------------------------------------
// Vigilance
// ---------------------------------------------------------------------------------------------
A.SEC_027 = { defeated: c => { if (controls(c.p, 'Chancellor Palpatine')) exp1(c, 'You may give an Experience token to a unit', all(), { may: true }); } };
A.SEC_029 = { stat: (s, u) => (u === s && (card(s).ups.length || card(s).ex || card(s).sh) ? { kw: { grit: true } } : null) };
A.SEC_030 = A.SOR_033;   // Death Trooper (reprint)
const nute = c => sentinelPhase(c, 'You may give another friendly Official unit Sentinel for this phase', others(c).filter(official), { may: true });
A.SEC_031 = { played: nute, attack: nute };
A.SEC_032 = { stat: (s, u) => (ctrlOf(u) === ctrlOf(s) && ground(u) && hasKw(u, 'sentinel') ? { h: 2 } : null) };
A.SEC_033 = { played: c => { addFx({ k: 'atkBase', p: c.p, n: -2, until: 'phase' }); say('For this phase, each enemy unit gets -2/-0 while attacking a base'); } };
A.SEC_034 = { played: c => { const t = pick(c, 'You may defeat a unit with 2 or less remaining HP', all().filter(u => remaining(u) <= 2), { may: true, hint: 'foe' }); if (t !== null) defeat(t); } };
A.SEC_035 = {
  played: c => { const n = ph().defeated.filter(x => x.ctrl !== c.p && opps(c).includes(x.ctrl)).length; if (n) giveExp(c.me, n); },
  defeated: c => { if (c.ev.lki && c.ev.lki.p >= 7 && card(c.me).z === 'disc') { moveTo(c.me, 'hand'); say(`${nameOf(c.me)} returns to his owner's hand`); } },
};
A.SEC_037 = { played: c => {
  if (!disc(c, ['Vigilance', 'Vigilance', 'Villainy'])) return;
  const t = pick(c, 'Exhaust an enemy unit (it can\'t ready while Cantwell Arrestor Cruiser is in play)', foes(c), { hint: 'foe' }); if (t === null) return;
  exhaust(t); if (isUnit(c.me)) addFx({ k: 'noReady', u: t, src: c.me });
} };
A.SEC_038 = {   // Condemn
  blankAttacking: true,
  grant: { keep: true, attack: c => { const q = defender(c); if (disclose(q, ['Vigilance', 'Villainy'], { prompt: `Condemn: disclose Vigilance Villainy to give ${nameOf(c.me)} -6/-0 for this attack?` })) stFx(c.me, -6, 0, 'attack'); } },
};
A.SEC_039 = { grant: { defeated: c => { const t = pick(c, 'You may defeat a unit with 3 or less remaining HP', all().filter(u => remaining(u) <= 3), { may: true, hint: 'foe' }); if (t !== null) defeat(t); } } };
E2('SEC_040', c => {
  const t = pick(c, 'Choose a non-leader unit', all().filter(nonLeader), { hint: 'ally' }); if (t === null) return;
  const r = readyRes(c.p); if (!r.length) return;
  const n = num(c.p, `Pay how many resources (an Experience token on ${nameOf(t)} for each)?`, 0, r.length);
  for (const x of r.slice(0, n)) exhaust(x);
  if (n) giveExp(t, n);
});
A.SEC_041 = { when: [{ ev: 'baseDamaged', if: c => c.ev.combat && c.ev.p === c.p && c.ev.by !== c.p, run: c => { kwFx(c.me, { sentinel: true }); say(`${nameOf(c.me)} gains Sentinel for this phase`); } }] };
A.SEC_042 = {
  stat: (s, u) => { const a = atkNow(); return a && a.u === u && (a.t === s || a.t2 === s) && ctrlOf(u) !== ctrlOf(s) ? { p: -2 } : null; },
  lessDamage: (s, u, n, o) => (u === s && !o.combat && actor().p !== undefined && actor().p !== ctrlOf(s) ? n - 2 : n),
};
A.SEC_045 = { attack: c => { const t = pick(c, 'Give another friendly Official unit Restore 2 for this phase', others(c).filter(official), { hint: 'ally' }); if (t !== null) kwFx(t, { restore: 2 }); } };
A.SEC_046 = { played: c => { const n = nameACard(c, 'Name a card: while Galen Erso is in play, your opponent\'s non-leader cards with that name lose all abilities'); card(c.me).blankName = n; G().blank = 1; say(`${seatName(c.p)} names ${n}`); } };
A.SEC_047 = { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) ? { kw: { restore: 1 } } : null) };
const rex = c => { kwFx(c.me, { sentinel: true }); say(`${nameOf(c.me)} gains Sentinel for this phase`); sentinelPhase(c, 'Give an enemy unit Sentinel for this phase', foes(c), { hint: 'foe' }); };
A.SEC_048 = { played: rex, completes: rex };
A.SEC_050 = { lessDamage: (s, u, n, o) => {   // Vigil
  if (u === s) return o.src !== s ? n + 1 : n;
  return isUnit(u) && ctrlOf(u) === ctrlOf(s) ? n - 1 : n;
} };
A.SEC_051 = {
  played: c => { for (const u of foes(c)) addFx({ k: 'st', u, p: -3, h: -3, until: 'phase' }); say('Each enemy unit gets -3/-3 for this phase'); sweep(); },
  when: [{ ev: 'unitDefeated', if: c => c.ev.ctrl !== c.p, run: c => exp1(c, 'Give an Experience token to a friendly unit', mine(c)) }],
};
A.SEC_052 = { grant: { defend: c => { if (disc(c, ['Vigilance', 'Vigilance', 'Heroism', 'Heroism']) && isUnit(c.ev.by)) stFx(c.ev.by, -2, 0, 'attack'); } } };
E2('SEC_053', c => { const n = readyRes(c.p).length; const t = pick(c, `Defeat a unit with power and remaining HP both ${n}`, all().filter(u => power(u) === n && remaining(u) === n), { hint: 'foe' }); if (t !== null) defeat(t); });
A.SEC_053.playIf = u => card(u).z !== 'hand';   // "This card can't be played from your hand"
A.SEC_054 = { blank: true, keepKw: { grit: true }, traits: (s, u) => (u === card(s).on ? { del: ['Force'] } : null) };   // Exiled from the Force
const dhani = c => healBase(c.p, 1);
A.SEC_055 = { played: dhani, defeated: dhani };
A.SEC_056 = { played: c => { const t = pick(c, 'You may have Escape Pod capture a friendly non-Vehicle, non-leader unit', others(c).filter(u => nonLeader(u) && nonVeh(u)), { may: true, hint: 'ally' }); if (t !== null && isUnit(c.me)) capture(c.me, t); } };
A.SEC_059 = { defeated: c => { if (disc(c, ['Vigilance'])) exp1(c, 'Give an Experience token to a unit', all()); } };
A.SEC_061 = { guardsUpgrade: true };
A.SEC_062 = { played: c => { if (disc(c, ['Vigilance'])) draw(c.p, 1); } };
A.SEC_063 = { stat: (s, u) => (u === s && card(s).d === 0 ? { kw: { sentinel: true } } : null) };
A.SEC_064 = { costMod: (s, p, u, o) => (ctrlOf(s) === p && (data(u).t === 'upgrade' || (o && o.pilot)) && !ph().played[p].some(x => x !== u && (data(x).t === 'upgrade' || card(x).z === 'up')) ? -1 : 0) };
A.SEC_065 = { attack: c => { if (disc(c, ['Vigilance', 'Vigilance'])) healAmong(c, 4, () => all().filter(u => u !== c.me)); } };
A.SEC_067 = { lessDamage: (s, u, n) => {   // Umbaran Mobile Cannon: the first time each phase
  if (u !== s) return n;
  const key = `${G().round}:${G().phase}`;
  if (card(s).um === key) return n;
  card(s).um = key; return 0;
} };
A.SEC_068 = { played: c => {
  const f = others(c).filter(nonLeader);
  if (!foes(c).length || !f.length || !yn(c.p, 'Lando Calrissian: an enemy unit captures another friendly non-leader unit, and you heal 6 damage from your base?', { src: c.me })) return;
  const e = pick(c, 'Choose an enemy unit (it captures)', foes(c), { hint: 'foe' });
  const t = pick(c, 'Choose another friendly non-leader unit (it is captured)', f, { hint: 'sac' });
  healBase(c.p, 6); capture(e, t);
} };
A.SEC_069 = { played: c => { const h = c.ev.host; if (h === undefined || !isUnit(h)) return; const t = pick(c, 'You may exhaust a unit in the attached unit\'s arena', all().filter(u => arenaOf(u) === arenaOf(h)), { may: true, hint: 'foe' }); if (t !== null) exhaust(t); } };
A.SEC_071 = { stat: (s, u) => (u === card(s).on && card(u).x ? { kw: { sentinel: true } } : null) };
E2('SEC_072', c => searchTop(c.p, 8, u => data(u).t === 'upgrade', 1));
E2('SEC_073', c => { addFx({ k: 'atAction', p: c.p, name: 'eyeOfAldhani' }); say('At the start of the next action phase, each enemy unit\'s controller must pay 1 or exhaust it'); });
REG.delayed.eyeOfAldhani = f => { for (const q of opponents(f.p)) eyeOfAldhani(q); };
function eyeOfAldhani(q) {
  const us = units(q);
  const n = Math.min(readyRes(q).length, us.length);
  const keep = n ? pickMany(q, 'The Eye of Aldhani: pay 1 for each unit to keep it ready', us, n, { hint: 'ally' }) : [];
  exhaustResN(q, keep.length);
  for (const u of us) if (!keep.includes(u)) exhaust(u);
  say(`${seatName(q)} keeps ${keep.length} unit${keep.length === 1 ? '' : 's'} ready`);
}
E2('SEC_074', c => {
  const t = pick(c, 'Heal 3 damage from a unit', all(), { hint: 'heal' }); if (t === null) return;
  heal(t, 3);
  if (disc(c, ['Vigilance'])) { const u = pick(c, 'Heal 3 damage from another unit', all().filter(x => x !== t), { hint: 'heal' }); if (u !== null) heal(u, 3); }
});
E2('SEC_075', c => { const t = pick(c, 'Give a unit -2/-2 for this phase', all(), { hint: 'foe' }); if (t !== null) stFx(t, -2, -2); draw(c.p, 1); });
E2('SEC_076', c => { if (!disc(c, ['Vigilance', 'Vigilance'])) return; const t = pick(c, 'Defeat a damaged non-leader unit', all().filter(u => nonLeader(u) && isDamaged(u)), { hint: 'foe' }); if (t !== null) defeat(t); });
E2('SEC_077', c => { const t = pick(c, 'Defeat a unit that dealt damage to a base this phase', all().filter(u => (ph().baseHit || []).some(x => x.u === u)), { hint: 'foe' }); if (t !== null) defeat(t); });
E2('SEC_078', () => { defeatAll(all().filter(space)); });

// ---------------------------------------------------------------------------------------------
// Command (with Villainy, Heroism, or alone)
// ---------------------------------------------------------------------------------------------
A.SEC_079 = { stat: (s, u) => (u === s && opponents(ctrlOf(s)).some(q => units(ctrlOf(s)).length > units(q).length) ? { kw: { sentinel: true } } : null) };
A.SEC_081 = { when: [{ ev: 'attackBegins', if: c => c.ev.u !== c.me && isUnit(c.ev.u) && ctrlOf(c.ev.u) === c.p && official(c.ev.u), run: c => stFx(c.me, 2, 2) }] };
A.SEC_082 = { played: c => {
  if (!mine(c).some(isLeader)) return;
  for (const t of spy(c, 2)) kwFx(t, { sentinel: true });
  say('The Spy tokens gain Sentinel for this phase');
} };
A.SEC_083 = { played: c => { if (friendlyDefeated(c.p)) spy(c); } };
A.SEC_084 = { played: c => { for (const t of pickMany(c.p, 'Give an Experience token to another Official unit', all().filter(u => u !== c.me && official(u)), 2, { hint: 'ally' })) giveExp(t); } };
A.SEC_085 = { attack: c => { if (disc(c, ['Command', 'Command', 'Villainy'])) for (const t of pickMany(c.p, 'Give an Experience token to another unit', all().filter(u => u !== c.me), 2, { hint: 'ally' })) giveExp(t); } };
A.SEC_087 = { attack: c => spy(c) };
A.SEC_088 = { when: [{ ev: 'attackDefeats', if: c => c.ev.u === c.me, may: 'draw a card', run: c => draw(c.p, 1) }] };
A.SEC_089 = { played: c => { const n = mine(c).filter(ground).length; if (n) giveExp(c.me, n); } };
A.SEC_090 = { defend: c => {
  const [d] = discardTop(c.p, 1); if (d === undefined) return;
  say(`${seatName(c.p)} discards ${nameOf(d)} from their deck`);
  if (unitCard(d) && yn(c.p, `Return ${nameOf(d)} to your hand?`, { src: c.me })) { moveTo(d, 'hand'); say(`${nameOf(d)} returns to hand`); }
} };
E2('SEC_091', c => { const t = pick(c, 'Give a friendly unit +3/+3 for this phase', mine(c), { hint: 'ally' }); if (t === null) return; stFx(t, 3, 3); for (const u of mine(c).filter(x => x !== t)) stFx(u, 1, 1); });
E2('SEC_092', c => spy(c, 5));
A.SEC_093 = { action: [{ label: 'Return C-3PO to hand: give a unit +2/+2 for this phase', cost: { exh: 1, bounceSelf: 1 }, run: c => { const t = pick(c, 'Give a unit +2/+2 for this phase', all(), { hint: 'ally' }); if (t !== null) stFx(t, 2, 2); } }] };
A.SEC_094 = { defeated: c => { if (disc(c, ['Command', 'Command', 'Heroism'])) draw(c.p, 1); } };
A.SEC_095 = { played: c => { if (opps(c).some(q => all().some(u => (card(u).ups.some(up => ctrlOf(up) === q)) || (ctrlOf(u) === q && (card(u).ex || card(u).sh))))) exp1(c, 'Give an Experience token to a unit', all()); } };
A.SEC_096 = { completes: c => { if (disc(c, ['Command', 'Heroism'])) mayAttack(c, u => u !== c.me, { must: true, prompt: 'Attack with another unit' }); } };
A.SEC_097 = { played: c => spy(c) };
A.SEC_098 = { defend: c => { if (disc(c, ['Command', 'Heroism'])) healBase(c.p, 1); } };
A.SEC_099 = { stat: (s, u) => (ctrlOf(u) === ctrlOf(s) && isLeader(u) ? { kw: { raid: 2, overwhelm: true } } : null) };
A.SEC_101 = {   // Queen Amidala, Championing Her People
  played: c => spy(c, 2),
  lessDamage: (s, u, n) => {
    if (u !== s) return n;
    const p = ctrlOf(s), tr = data(s).tr || [];
    const cands = units(p).filter(x => x !== s && tr.some(t => hasTrait(x, t)));
    if (!cands.length || !yn(p, `Queen Amidala: defeat another friendly unit that shares a trait with her to prevent ${n} damage to her?`, { src: s })) return n;
    const t = pickUnit(p, 'Defeat a friendly unit that shares a trait with Queen Amidala', cands, { hint: 'sac' });
    return defeat(t) ? 0 : n;
  },
};
A.SEC_102 = { played: c => healBase(c.p, 2 * mine(c).filter(official).length) };
A.SEC_103 = { played: c => {   // Mon Mothma, Clinging to Hope
  const done = [];
  while (true) {
    const ok = mayAttack(c, u => u !== c.me && !done.includes(u), { any: true, noBase: true, ask: 'Mon Mothma: attack with another unit (even if exhausted; not a base)?' });
    if (!ok) break;
    done.push(G().lastAttacker);
  }
} };
A.SEC_104 = { stat: (s, u) => { const h = card(s).on; return h !== undefined && isUnit(h) && !card(h).x && !abilLost(h) && u !== h && ctrlOf(u) === ctrlOf(h) ? { kw: { overwhelm: true, raid: 1, restore: 1 } } : null; } };
E2('SEC_105', c => { const t = pick(c, 'Return a unit from your discard pile to your hand', P(c.p).disc.filter(unitCard), { hint: 'best' }); if (t !== null) { moveTo(t, 'hand'); say(`${nameOf(t)} returns to ${seatName(c.p)}'s hand`); } spy(c, 2); });
E2('SEC_106', c => {
  const f = pick(c, 'Choose a friendly unit (it captures)', mine(c), { hint: 'ally' }); if (f === null) return;
  const got = []; let hp = 0;
  while (true) {
    const cands = foes(c).filter(u => nonLeader(u) && !got.includes(u) && hp + remaining(u) <= 7);
    const t = pick(c, `Capture an enemy non-leader unit (total remaining HP ${hp} of 7)`, cands, { may: true, hint: 'foe' });
    if (t === null) break;
    got.push(t); hp += remaining(t);
  }
  for (const t of got) if (isUnit(f)) capture(f, t);
});
A.SEC_107 = { completes: c => { if (disc(c, ['Command', 'Command', 'Command'])) topAsResource(c.p); } };
A.SEC_108 = { stat: (s, u) => (u === s && hasInitiative(ctrlOf(s)) ? { p: 2 } : null) };
A.SEC_109 = { played: c => { if (disc(c, ['Command'])) { addFx({ k: 'nextUnit', p: c.p, kw: { ambush: true }, until: 'phase' }); say('The next unit played this phase gains Ambush'); } } };
A.SEC_110 = { attack: c => { addFx({ k: 'cost', p: c.p, n: -1, req: { unit: true }, once: 1, until: 'phase' }); say('The next unit played this phase costs 1 less'); } };
A.SEC_111 = { played: c => { const t = pick(c, 'You may give another friendly unit +2/+2 for this phase', others(c), { may: true, hint: 'ally' }); if (t !== null) stFx(t, 2, 2); } };
A.SEC_112 = { stat: (s, u) => (u === s ? { p: P(ctrlOf(s)).disc.filter(x => hasTrait(x, 'Law')).length } : null), played: c => searchTop(c.p, 10, u => hasTrait(u, 'Law'), 1) };
A.SEC_114 = { stat: (s, u) => (u === s ? { p: units(ctrlOf(s)).filter(x => x !== s && card(x).x).length } : null) };
A.SEC_115 = { attack: c => { if (hasInitiative(c.p)) spy(c); } };
A.SEC_116 = { stat: (s, u) => (u === s && units(ctrlOf(s)).some(official) ? { kw: { restore: 2 } } : null) };
const crucible = c => { for (const u of others(c)) giveExp(u); };
A.SEC_119 = { played: crucible, defeated: crucible };
const nabooSec = c => { if (disc(c, ['Command'])) sentinelPhase(c, 'Give a friendly unit Sentinel for this phase', mine(c)); };
A.SEC_120 = { played: nabooSec, defeated: nabooSec };
A.SEC_122 = { costSelf: (u, p) => -units(p).filter(x => hasTrait(x, 'Droid')).length, droidsPay: true };   // Vuutun Palaa
E2('SEC_124', c => { for (const t of pickMany(c.p, 'Give an Experience token to an Official unit', all().filter(official), 3, { hint: 'ally' })) giveExp(t); });
E2('SEC_125', c => { if (mine(c).some(ground) && mine(c).some(space)) draw(c.p, 2); });
E2('SEC_126', c => { const q = pickOpp(c, 'Trade Route Taxation: choose an opponent', { hint: 'foe' }); if (units(c.p).length > units(q).length) { addFx({ k: 'noEvents', p: q, until: 'phase' }); say(`${seatName(q)} can't play events for this phase`); } });
E2('SEC_127', c => {
  if (!disc(c, ['Command', 'Command'])) return;
  const f = pick(c, 'Choose a friendly unit (it captures)', mine(c), { hint: 'ally' }); if (f === null) return;
  const t = pick(c, 'Capture an enemy non-leader unit', foes(c).filter(nonLeader), { hint: 'foe' }); if (t !== null) capture(f, t);
});
E2('SEC_128', c => { spy(c); searchTop(c.p, 8, u => unitCard(u) && hasTrait(u, 'Official'), 2); });
E2('SEC_129', c => {
  const t = pick(c, 'Give a unit +2/+2 for this phase', all(), { hint: 'ally' }); if (t === null) return;
  stFx(t, 2, 2);
  if (disc(c, ['Command'])) { const u = pick(c, 'Give another unit +2/+2 for this phase', all().filter(x => x !== t), { hint: 'ally' }); if (u !== null) stFx(u, 2, 2); }
});
E2('SEC_130', c => { const t = pick(c, 'Deal damage equal to twice the number of units you control in its arena', all(), { hint: 'foe' }); if (t !== null) damage(t, 2 * mine(c).filter(u => arenaOf(u) === arenaOf(t)).length); });
E2('SEC_131', c => {   // Let's Talk: each friendly unit captures a different enemy non-leader unit in its arena
  for (const z of ['ground', 'space']) {
    const used = [], taken = [];
    while (true) {
      const fs = mine(c).filter(u => arenaOf(u) === z && !used.includes(u));
      const es = foes(c).filter(u => arenaOf(u) === z && nonLeader(u) && !taken.includes(u));
      if (!fs.length || !es.length) break;
      const f = pick(c, `Choose a friendly ${z} unit to capture`, fs, { hint: 'ally' });
      const t = pick(c, `${nameOf(f)} captures an enemy non-leader unit`, es, { hint: 'foe' });
      used.push(f); taken.push(t);
      capture(f, t);
    }
  }
});
A.SEC_131.costSelf = (u, p) => (ph().left.some(x => x.ctrl === p) ? -3 : 0);

// ---------------------------------------------------------------------------------------------
// Aggression
// ---------------------------------------------------------------------------------------------
A.SEC_132 = { defeated: c => spy(c) };
A.SEC_133 = { attack: c => {
  if (!disc(c, ['Aggression', 'Aggression', 'Villainy'])) return;
  const t = pick(c, 'Choose a unit: 2 damage to it unless its controller discards a card', all(), { hint: 'foe' }); if (t === null) return;
  const q = ctrlOf(t);
  if (P(q).hand.length && yn(q, `Syril Karn: discard a card from your hand to prevent 2 damage to ${nameOf(t)}?`, { yes: 'Discard a card', no: 'Take 2 damage' })) discardOwn(q);
  else damage(t, 2);
} };
A.SEC_134 = { stat: (s, u) => (u === s && enemyUnits(ctrlOf(s)).some(isDamaged) ? { kw: { raid: 2 } } : null) };
A.SEC_135 = { stat: (s, u) => (u === s && !card(s).x ? { kw: { untargetable: true } } : null) };
A.SEC_136 = { defeated: c => { const t = pick(c, 'You may defeat another friendly unit (4 damage to each enemy base)', mine(c), { may: true, hint: 'sac' }); if (t !== null && defeat(t)) for (const q of opps(c)) damageBase(q, 4); } };
A.SEC_137 = { attack: c => {
  const n = power(c.me);
  if (!n || !yn(c.p, `Dryden Vos: double his power (+${n}/+0) for this attack? He doesn't ready during the next regroup phase`, { src: c.me })) return;
  stFx(c.me, n, 0, 'attack'); addFx({ k: 'noRegroupReady', u: c.me, until: 'round' });
} };
A.SEC_139 = {
  stat: (s, u) => { const a = atkNow(); return a && a.u === u && ctrlOf(u) === ctrlOf(s) && [a.t, a.t2].some(t => t !== undefined && t !== 'base' && isUnit(t) && isDamaged(t)) ? { kw: { overwhelm: true } } : null; },
  played: c => dmg1(c, 3, 'You may deal 3 damage to an undamaged unit', all().filter(u => !isDamaged(u)), { may: true }),
};
A.SEC_140 = { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) ? { kw: { raid: 1 } } : null) };
A.SEC_141 = { played: c => { if (disc(c, ['Aggression', 'Aggression', 'Villainy'])) spy(c, 3); } };
const fulminatrix = c => dmg1(c, 4, 'You may deal 4 damage to a ground unit', all().filter(ground), { may: true });
A.SEC_142 = { played: fulminatrix, attack: fulminatrix };
const eliteSquad = c => dmg1(c, 2, 'You may deal 2 damage to another unique unit', all().filter(u => u !== c.me && isUnique(u)), { may: true });
A.SEC_143 = { played: eliteSquad, when: [{ ev: 'unitDamaged', if: c => c.ev.u === c.me, run: eliteSquad }] };
E2('SEC_144', c => { if (opps(c).some(q => ph().baseBy && ph().baseBy[c.p][q] > 0)) { for (const u of enemyUnits(c.p).filter(space)) damage(u, 2, { defer: true }); sweep(); } });
E2('SEC_145', c => {   // Confidence in Victory
  const z = choose(c.p, 'Choose an arena: at the start of the regroup phase, if you are the only player with units there, you win', [['ground', 'Ground'], ['space', 'Space']]) === 'sground' ? 'ground' : 'space';
  addFx({ k: 'winAtRegroup', p: c.p, arena: z }); say(`${seatName(c.p)} chooses the ${z} arena`);
});
A.SEC_145.playIf = (u, p) => card(u).z === 'hand' && !((ph().acts || [0, 0])[p]);   // "Play only as your first action in the action phase"
A.SEC_147 = { combat: c => { if (!c.ev.toBase) return; for (const q of [G().act ?? c.p, ...opponents(G().act ?? c.p)]) discardOwn(q, 'Chopper: discard a card from your hand'); } };
A.SEC_148 = { defeated: c => { if (disc(c, ['Aggression', 'Heroism'])) spy(c, 1, { ready: true }); } };
A.SEC_149 = { played: c => {
  const t = pick(c, 'You may defeat all non-unique upgrades on a unit', all().filter(u => upgradesOn(u).some(it => it.k !== 'up' || !isUnique(it.up))), { may: true, hint: 'foe' }); if (t === null) return;
  for (const it of upgradesOn(t).filter(x => x.k !== 'up' || !isUnique(x.up))) if (isUnit(t)) defeatUpgrade(it);
} };
A.SEC_150 = { combat: c => { if (!c.ev.toBase || !isUnit(c.me) || !yn(c.p, 'Valiant Commando: defeat it to deal 3 damage to that base?', { src: c.me })) return; const q = defender(c); if (defeat(c.me)) damageBase(q, 3); } };
A.SEC_151 = { stat: (s, u) => (u === s && opponents(ctrlOf(s)).some(q => resources(ctrlOf(s)) < resources(q)) ? { p: 2 } : null) };
A.SEC_152 = { played: c => dmg1(c, 2, 'You may deal 2 damage to a ready unit', all().filter(u => !card(u).x), { may: true }) };
A.SEC_153 = { defeated: c => { const q = pickOpp(c, 'Luthen\'s Haulcraft: choose an opponent'); if (!disc(c, ['Aggression', 'Aggression', 'Heroism'])) return; const n = Math.min(2, P(q).hand.length); if (n) discardMany(q, pickMany(q, 'Discard a card from your hand', P(q).hand, n, { min: n, hint: 'worst' })); } };
A.SEC_154 = { defeated: c => { const t = pick(c, 'You may ready a unit that costs 5 or less', all().filter(u => costOfCard(u) <= 5 && card(u).x), { may: true, hint: 'ally' }); if (t !== null) ready(t); } };
A.SEC_155 = {
  stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) && isUnique(u) && hasInitiative(ctrlOf(s)) ? { kw: { raid: 2 } } : null),
  played: c => { for (const t of pickMany(c.p, 'Deal 2 damage to a ground unit', all().filter(ground), 3, { hint: 'foe' })) damage(t, 2, { defer: true }); sweep(); },
};
A.SEC_156 = { trait: 'Rebel', grant: { defeated: c => { const n = mine(c).filter(u => u !== c.me && hasTrait(u, 'Rebel')).length; if (n) for (const q of opps(c)) damageBase(q, n, { by: c.p }); } } };
E2('SEC_157', c => attackWith(c.p, { p: 1, kw: { overwhelm: true }, before: (u, t) => { if (t !== 'base') addFx({ k: 'noAbil', u: t, until: 'attack' }); } }));
E2('SEC_158', c => { if (defeatedWhileAttacking(c.p)) draw(c.p, 3); });
A.SEC_159 = { when: [{ ev: 'cardsDrawn', run: c => { if (disc(c, ['Aggression', 'Aggression'])) spy(c); } }] };
A.SEC_162 = { attack: c => { const t = pick(c, 'You may deal 1 damage to another friendly unit (2 damage to the defending player\'s base)', others(c), { may: true, hint: 'sac' }); if (t !== null && damage(t, 1) > 0) damageBase(defender(c), 2, { by: c.p }); } };
A.SEC_163 = { played: c => { const it = pickUpgrade(c.p, 'You may defeat an upgrade', all(), { may: true, hint: 'foe' }); if (it) defeatUpgrade(it); } };
A.SEC_164 = { attack: c => { if (!disc(c, ['Aggression'])) damageBase(c.p, 2); } };
A.SEC_165 = { played: c => { const t = pick(c, 'You may deal 1 damage to a friendly unit with 2 or less power and ready it', mine(c).filter(u => power(u) <= 2), { may: true, hint: 'ally' }); if (t !== null) { damage(t, 1); if (isUnit(t)) ready(t); } } };
A.SEC_168 = { when: [{ ev: 'takeInit', if: c => c.ev.p === c.p, run: c => { const t = pickUnitOrBase(c.p, 'Deal 2 damage to a base', [], { hint: 'foe' }); if (t !== null) hitAny(t, 2, c.p); } }] };
A.SEC_169 = { played: c => {
  const ts = pickMany(c.p, 'Deal 1 damage to another ground unit', all().filter(u => u !== c.me && ground(u)), 4, { hint: 'foe' });
  let friendly = false;
  for (const t of ts) { const own = ctrlOf(t) === c.p; if (damage(t, 1, { defer: true }) > 0 && own) friendly = true; }
  sweep();
  if (!friendly) damageBase(c.p, 2);
} };
A.SEC_170 = { entersReady: (u, p) => opponents(p).some(q => !units(q).some(ground)) };
A.SEC_171 = {
  stat: (s, u) => (u === s ? { kw: { raid: enemyUnits(ctrlOf(s)).filter(isDamaged).length } } : null),
  played: c => dmg1(c, 1, 'You may deal 1 damage to a unit', all(), { may: true }),
  attack: c => dmg1(c, 1, 'You may deal 1 damage to a unit', all(), { may: true }),
};
A.SEC_172 = { played: c => mayAttack(c, () => true, { ask: 'Cinta Kaz: attack with a unit?' }) };
A.SEC_174 = { completes: c => mayAttack(c, u => u !== c.me && hasAspect(u, 'Aggression'), { ask: 'Attack with another Aggression unit?' }) };
A.SEC_175 = { played: c => spy(c) };
E2('SEC_177', c => {
  const t = pick(c, 'You may ready a unit that didn\'t attack or enter play this phase', all().filter(u => card(u).x && !ph().attacked.includes(u) && card(u).ent !== G().round), { may: true, hint: 'ally' });
  if (t !== null) ready(t);
  spy(c);
});
E2('SEC_178', c => { const q = pickPlayer(c.p, 'Choose a player: they discard a card from their hand', { hint: 'opp' }); const d = discardOwn(q); if (d !== null && costOfCard(d) <= 3) spy(c); });
E2('SEC_179', c => attackWith(c.p, { p: P(c.p).hand.length }));
E2('SEC_180', c => {
  const t = pick(c, 'Deal 3 damage to a unit', all(), { hint: 'foe' }); if (t === null) return;
  const z = arenaOf(t);
  damage(t, 3);
  if (hasInitiative(c.p)) dmg1(c, 2, 'You may deal 2 damage to another unit in the same arena', all().filter(u => u !== t && arenaOf(u) === z), { may: true });
});
E2('SEC_181', c => { spy(c); if (disc(c, ['Aggression'])) spy(c); });
E2('SEC_182', c => { if (disc(c, ['Aggression', 'Aggression'])) dmg1(c, 5, 'Deal 5 damage to a unit', all()); });
E2('SEC_183', () => { for (const u of all().filter(isDamaged)) damage(u, 3, { defer: true }); sweep(); });

// ---------------------------------------------------------------------------------------------
// Cunning
// ---------------------------------------------------------------------------------------------
A.SEC_184 = A.SOR_176;   // ISB Agent (reprint)
A.SEC_185 = { attack: c => { const t = pick(c, 'You may choose a ground unit: it loses its keywords for this phase', all().filter(ground), { may: true, hint: 'foe' }); if (t !== null) { addFx({ k: 'noKwAll', u: t, until: 'phase' }); say(`${nameOf(t)} loses its keywords for this phase`); } } };
A.SEC_186 = { played: c => {
  const q = pickOpp(c, 'Garindan: look at which opponent\'s hand?'); if (!P(q).hand.length) return;
  const n = nameACard(c, 'Name a card: look at your opponent\'s hand and discard a card with that name');
  say(`${seatName(c.p)} names ${n}`);
  peek(c.p, P(q).hand); say(`${seatName(c.p)} looks at ${seatName(q)}'s hand`);
  const d = pick(c, `Discard a card named ${n}`, P(q).hand.filter(u => nameOf(u) === n), { hint: 'best' });
  if (d !== null) discardMany(q, [d]);
} };
A.SEC_187 = { defend: c => { if (isUnit(c.me) && ground(c.me)) bounce(c.me); } };
A.SEC_188 = { attack: c => { const ls = players().flatMap(leadersHome).filter(u => card(u).x); const t = pick(c, 'You may ready a non-unit leader', ls, { may: true, hint: 'ally' }); if (t !== null) { ready(t); say(`${nameOf(t)} readies`); } } };
A.SEC_189 = { played: c => { const t = pick(c, 'You may exhaust a unit', all(), { may: true, hint: 'foe' }); if (t !== null) exhaust(t); } };
A.SEC_190 = { attack: c => { if (disc(c, ['Cunning', 'Cunning', 'Villainy'])) readyResN(c.p, 2); } };
A.SEC_191 = { played: c => spy(c, 2) };
A.SEC_192 = { played: c => {
  const t = pick(c, 'Take control of an enemy non-leader Vehicle unit', foes(c).filter(u => nonLeader(u) && hasTrait(u, 'Vehicle')), { hint: 'foe' }); if (t === null) return;
  takeControl(t, c.p);
  if (isUnit(c.me)) addFx({ k: 'ownerBack', src: c.me, u: t });
} };
A.SEC_193 = {   // Grand Admiral Thrawn, Grand Schemer
  played: c => {
    const q = pickOpp(c, 'Grand Admiral Thrawn: which opponent may choose a unit for him to capture?');
    const t = pickUnit(q, 'Grand Admiral Thrawn: choose a non-leader unit you control for him to capture (or none: he readies)', units(q).filter(nonLeader), { may: true, hint: 'sac' });
    if (t !== null && isUnit(c.me)) capture(c.me, t); else ready(c.me);
  },
  defeated: c => {
    const f = pick(c, 'Choose a friendly unit (it captures an enemy non-leader unit in its arena)', mine(c).filter(u => foes(c).some(e => nonLeader(e) && arenaOf(e) === arenaOf(u))), { hint: 'ally' }); if (f === null) return;
    const t = pick(c, `${nameOf(f)} captures`, foes(c).filter(e => nonLeader(e) && arenaOf(e) === arenaOf(f)), { hint: 'foe' }); if (t !== null) capture(f, t);
  },
};
E2('SEC_194', c => {
  // an opponent whose previous action attacked your base (la.bases: whose bases, with three or more players)
  const hit = opps(c).some(q => { const la = (ph().lastAct || [])[q]; return la && la.base && (!la.bases || la.bases.includes(c.p)); });
  if (!hit) return;
  playFromHand(c.p, { filter: unitCard, fx: [{ k: 'kw', kw: { ambush: true }, until: 'phase' }], prompt: 'Play a unit from your hand (it gains Ambush for this phase)' });
});
E2('SEC_195', c => {
  const t = pick(c, 'Your base captures an enemy non-leader unit', foes(c).filter(nonLeader), { hint: 'foe' }); if (t === null) return;
  if (capture(P(c.p).base, t)) addFx({ k: 'atRegroup', p: c.p, name: 'arrest', u: t });
});
REG.delayed.arrest = f => { if (card(f.u).z === 'cap' && capturedBy(P(f.p).base).includes(f.u)) rescue(f.u); };
E2('SEC_196', c => { const n = Math.min(mine(c).filter(official).length, foes(c).length); for (const t of pickMany(c.p, 'Exhaust an enemy unit', foes(c), n, { min: n, hint: 'foe' })) exhaust(t); });
A.SEC_197 = { attack: c => { if (!P(c.p).hand.length || !yn(c.p, 'Furtive Handmaiden: discard a card to draw a card?', { src: c.me })) return; if (discardOwn(c.p) !== null) draw(c.p, 1); } };
A.SEC_198 = { attack: c => { if (!P(c.p).hand.length || !yn(c.p, 'Bail Organa: discard a card to create a Spy token?', { src: c.me })) return; if (discardOwn(c.p) !== null) spy(c); } };
A.SEC_200 = { played: c => {
  const it = pickUpgrade(c.p, 'You may return an upgrade that costs 3 or less to its owner\'s hand', all(), { may: true, hint: 'foe', filter: x => x.k !== 'up' || costOfCard(x.up) <= 3 });
  if (!it) return;
  if (it.k === 'up') { if (detach(it.up, 'hand') !== false) say(`${nameOf(it.up)} returns to its owner's hand`); } else { const h = card(it.u); if (it.k === 'ex') h.ex--; else h.sh--; say(`A token is removed from ${nameOf(it.u)}`); }
} };
A.SEC_201 = { stat: (s, u) => (u === s && controls(ctrlOf(s), 'Padmé Amidala') ? { kw: { raid: 2 } } : null) };
const propagandist = c => { const t = pick(c, 'Give another friendly unit +1/+0 and Saboteur for this phase', others(c), { hint: 'ally' }); if (t !== null) { stFx(t, 1, 0); kwFx(t, { saboteur: true }); } };
A.SEC_202 = { played: propagandist, defeated: propagandist };
A.SEC_203 = { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) ? { kw: { hidden: true } } : null) };
A.SEC_204 = { attack: c => { const t = pick(c, 'Ready an exhausted enemy unit', foes(c).filter(u => card(u).x), { hint: 'sac' }); if (t !== null) ready(t); } };
A.SEC_205 = { combat: c => {
  if (!c.ev.toBase) return;
  const q = defender(c), [d] = discardTop(q, 1); if (d === undefined) return;
  say(`${seatName(c.p)} discards ${nameOf(d)} from ${seatName(q)}'s deck: they may play it this phase, ignoring its aspect penalties`);
  addFx({ k: 'playDisc', p: c.p, u: d, noPenalty: true, until: 'phase' });
} };
A.SEC_206 = { played: c => { const t = pick(c, 'You may give a unit -3/-0 for this phase', all(), { may: true, hint: 'foe' }); if (t !== null) stFx(t, -3, 0); } };
A.SEC_207 = { defeated: c => { const z = choose(c.p, 'Choose an arena: exhaust each enemy unit in it', [['ground', 'Ground'], ['space', 'Space']]) === 'sground' ? 'ground' : 'space'; for (const u of foes(c).filter(x => arenaOf(x) === z)) exhaust(u); say(`Each enemy ${z} unit is exhausted`); } };
A.SEC_208 = { attack: c => { for (const t of [c.ev.t, c.ev.t2]) if (t !== undefined && t !== 'base' && isUnit(t) && card(t).x) stFx(t, -4, 0, 'attack'); } };
A.SEC_209 = { when: [{ ev: 'attackDefeats', if: c => c.ev.u === c.me && foes(c).some(nonLeader), run: c => { const t = pick(c, 'You may choose an enemy non-leader unit: The Mandalorian captures it', foes(c).filter(nonLeader), { may: true, hint: 'foe' }); if (t !== null && isUnit(c.me)) capture(c.me, t); } }] };
A.SEC_210 = { grant: { attack: c => {
  const q = defender(c); if (!P(q).hand.length) return;
  const n = nameACard(c, 'Name a card: the defending player reveals their hand; a Spy token for each card with that name');
  say(`${seatName(c.p)} names ${n}`);
  reveal(q, P(q).hand.slice());
  const k = P(q).hand.filter(u => nameOf(u) === n).length;
  if (k) spy(c, k);
} } };
E2('SEC_211', c => { searchTop(c.p, 3, () => true, 1); if (disc(c, ['Cunning', 'Cunning', 'Cunning', 'Heroism', 'Heroism'])) spy(c, 2); });
A.SEC_212 = {
  stat: (s, u) => (u === s ? { p: capturedBy(s).length } : null),
  played: c => {
    if (!foes(c).length) return;
    const e = pick(c, 'Choose an enemy unit (it captures)', foes(c), { hint: 'foe' });
    const t = pick(c, 'Choose a friendly non-leader unit (it is captured)', mine(c).filter(nonLeader), { hint: 'sac' });
    if (e !== null && t !== null) capture(e, t);
  },
};
A.SEC_215 = { defeated: c => { for (const q of opps(c)) if (P(q).res.some(u => card(u).x) && yn(q, 'Emissary\'s Sheathipede: ready a resource?')) readyResN(q, 1); } };
A.SEC_216 = { action: [{ label: 'Exhaust a resource', cost: { exh: 1 }, run: c => { const q = pickPlayer(c.p, 'Choose a player: exhaust one of their resources', { hint: 'opp' }); exhaustResN(q, 1); } }] };
A.SEC_218 = { attack: c => {
  const top = P(c.p).deck[P(c.p).deck.length - 1]; if (top === undefined) return;
  say(`${seatName(c.p)} reveals ${nameOf(top)} from the top of their deck`);
  const q = pickOpp(c, 'Cikatro Vizago: which opponent may pay 1?');
  if (canPay(q, 1) && yn(q, `Cikatro Vizago: pay 1 so that ${seatName(c.p)} doesn't draw ${nameOf(top)}?`, { yes: 'Pay 1', no: 'Let them draw' })) { pay(q, 1, { what: 'Cikatro Vizago' }); return; }
  draw(c.p, 1);
} };
A.SEC_219 = { attack: c => {
  const d = disc(c, ['Heroism', 'Villainy'], { some: true }); if (!d) return;
  if (d.some(u => hasAspect(u, 'Heroism'))) stFx(c.me, 2, 0, 'attack');
  if (d.some(u => hasAspect(u, 'Villainy'))) for (const t of [c.ev.t, c.ev.t2]) if (t !== undefined && t !== 'base' && isUnit(t)) stFx(t, -4, 0, 'attack');
} };
A.SEC_220 = { attack: c => {   // Hired Slicer
  const v = choose(c.p, 'Reveal the top 2 cards of which deck?', opps(c).length === 1 ? [['me', 'Your deck'], ['opp', 'Opponent\'s deck']] : [['me', 'Your deck'], ...opps(c).map(x => [`p${x}`, `${seatName(x)}'s deck`])]);
  const q = v === 'sme' ? c.p : v === 'sopp' ? opp(c) : Number(v.slice(2));
  const top = topCards(q, 2); if (!top.length) return;
  say(`${seatName(c.p)} reveals ${top.map(nameOf).join(', ')} from ${seatName(q)}'s deck`);
  const tr = new Set(top.flatMap(u => data(u).tr || []));
  const t = pick(c, 'You may exhaust a unit that shares a trait with one of them', all().filter(u => (data(u).tr || []).some(x => tr.has(x)) || [...tr].some(x => hasTrait(u, x))), { may: true, hint: 'foe' });
  if (t !== null) exhaust(t);
  bottomRandom(top);
} };
A.SEC_221 = { defeated: c => { const t = pick(c, 'Exhaust an enemy unit', foes(c), { hint: 'foe' }); if (t !== null) exhaust(t); } };
A.SEC_223 = { played: c => { if (!disc(c, ['Cunning'])) return; for (const q of opps(c)) { const h = P(q).hand; if (h.length) discardMany(q, [h[Math.floor(rnd() * h.length)]]); } } };
A.SEC_224 = { stat: (s, u) => { const a = atkNow(); return a && (a.t === u || a.t2 === u) && ctrlOf(u) !== ctrlOf(s) && card(u).x ? { p: -2 } : null; } };
A.SEC_225 = { attack: c => readyResN(c.p, mine(c).length) };
A.SEC_227 = { played: c => { const h = c.ev.host; if (h !== undefined && isUnit(h) && hasTrait(h, 'Transport') && yn(c.p, 'Special Modifications: create a Spy token?', { src: c.me })) spy(c); } };
E2('SEC_228', c => {
  const t = pick(c, 'Exhaust a friendly unit', mine(c).filter(u => !card(u).x), { hint: 'sac' }); if (t === null) return;
  exhaust(t);
  attackWith(c.p, { filter: u => u !== t, p: 3, prompt: 'Attack with another unit (+3/+0 for this attack)' });
});
E2('SEC_229', c => attackWith(c.p, { dp: -4 }));
E2('SEC_230', c => {
  if (!disc(c, ['Cunning', 'Cunning'])) return;
  const q = pickOpp(c, 'Charged with Espionage: look at which opponent\'s hand?'); peek(c.p, P(q).hand); say(`${seatName(c.p)} looks at ${seatName(q)}'s hand`);
  const d = pick(c, 'Discard a unit from their hand', P(q).hand.filter(unitCard), { hint: 'best' }); if (d !== null) discardMany(q, [d]);
});
E2('SEC_231', c => { const t = pick(c, 'Choose a unit: for this phase it gains Sentinel and "When this unit is attacked: Create a Spy token"', all(), { hint: 'ally' }); if (t === null) return; kwFx(t, { sentinel: true }); addFx({ k: 'grant', u: t, key: 'defend', name: 'secImplicate', until: 'phase' }); });
GRANTS.secImplicate = c => spies(c.p, 1);
E2('SEC_232', c => {
  draw(c.p, 3);
  const a = pick(c, 'Put a card from your hand on the top of your deck', P(c.p).hand, { hint: 'worst' }); if (a !== null) moveTo(a, 'deck');
  const b = pick(c, 'Put another card from your hand on the bottom of your deck', P(c.p).hand, { hint: 'worst' }); if (b !== null) putOnBottom(b);
});
E2('SEC_233', c => {
  const q = pickOpp(c, 'Beguile: look at which opponent\'s hand?'); peek(c.p, P(q).hand); say(`${seatName(c.p)} looks at ${seatName(q)}'s hand`);
  const t = pick(c, 'Return a non-leader unit that costs 6 or less to its owner\'s hand', units(q).filter(u => nonLeader(u) && costOfCard(u) <= 6), { hint: 'foe' }); if (t !== null) bounce(t);
});
E2('SEC_234', c => {
  const t = pick(c, 'Exhaust a unit', all(), { hint: 'foe' }); if (t === null) return;
  exhaust(t);
  if (disc(c, ['Cunning'])) { const u = pick(c, 'Exhaust another unit', all().filter(x => x !== t), { hint: 'foe' }); if (u !== null) exhaust(u); }
});
E2('SEC_235', c => exhaustResN(pickOpp(c, 'The Wrong Ride: exhaust 2 resources of which opponent?', { hint: 'foe' }), 2));   // one opponent's 2 (GUESSES)
E2('SEC_236', c => { const t = pick(c, 'Ready a unit that was played this phase', all().filter(u => ph().played.some(l => l.includes(u))), { hint: 'ally' }); if (t === null) return; ready(t); if (costOfCard(t) <= 3) spy(c); });

// ---------------------------------------------------------------------------------------------
// Villainy, Heroism and neutral
// ---------------------------------------------------------------------------------------------
A.SEC_239 = A.SOR_228;   // Viper Probe Droid (reprint)
A.SEC_240 = { played: c => damage(c.me, 2) };
A.SEC_241 = { played: c => { if (others(c).some(official)) dmg1(c, 2, 'You may deal 2 damage to a ground unit', all().filter(ground), { may: true }); } };
A.SEC_242 = { played: c => {   // Elia Kane: 3 enemy resources at random
  const q = pickOpp(c, 'Elia Kane: look at 3 resources of which opponent?', { hint: 'foe' }), pool = P(q).res.slice(), look = [];   // one opponent's (GUESSES)
  while (look.length < 3 && pool.length) look.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  if (!look.length) return;
  peek(c.p, look);
  const t = pick(c, `You looked at ${look.map(nameOf).join(', ')}: you may defeat 1 of them`, look, { may: true, hint: 'best' }); if (t === null) return;
  moveTo(t, 'disc'); say(`${seatName(c.p)} defeats ${seatName(q)}'s resource ${nameOf(t)}`);
  topAsResource(q, { ready: true });
} };
A.SEC_243 = { played: c => exp1(c, 'Give an Experience token to another friendly unit', others(c)) };
const nihilus = c => {
  const os = all().filter(u => u !== c.me); if (!os.length) return;
  const min = Math.min(...os.map(remaining));
  const t = pick(c, 'Deal 3 damage to the unit with the least remaining HP among other units', os.filter(u => remaining(u) === min), { hint: 'foe' }); if (t === null) return;
  const nv = nonVeh(t);
  damage(t, 3);
  if (nv && isUnit(c.me)) giveExp(c.me);
};
A.SEC_244 = { played: nihilus, attack: nihilus };
E2('SEC_245', c => { const t = pick(c, 'Play a card with Plot from your resources (paying its cost)', P(c.p).res.filter(u => canPlot(c.p, u)), { hint: 'play' }); if (t !== null) playWithPlot(c.p, t); });
E2('SEC_246', c => { spy(c); dmg1(c, 2, 'Deal 2 damage to a non-Vehicle unit', all().filter(nonVeh)); });
E2('SEC_247', c => { const n = mine(c).flatMap(aspectsOf).filter(a => a === 'Villainy').length; const t = pick(c, `Defeat a unit that costs ${n} or less`, all().filter(u => costOfCard(u) <= n), { hint: 'foe' }); if (t !== null) defeat(t); });
A.SEC_248 = { attack: c => { if (disc(c, ['Heroism', 'Heroism'])) sentinelPhase(c, 'Give a unit Sentinel for this phase', all()); } };
A.SEC_249 = { stat: (s, u) => (u === s && units(ctrlOf(s)).some(x => x !== s && official(x)) ? { kw: { raid: 2 } } : null) };
A.SEC_252 = { defeated: c => { for (const u of mine(c).filter(x => hasTrait(x, 'Rebel'))) giveExp(u); } };
A.SEC_253 = { played: c => { const t = pick(c, 'Covert Operative captures an enemy non-leader unit that costs 2 or less', foes(c).filter(u => nonLeader(u) && costOfCard(u) <= 2), { hint: 'foe' }); if (t !== null && isUnit(c.me)) capture(c.me, t); } };
A.SEC_254 = { played: c => { if (mine(c).some(isDamaged)) dmg1(c, 2, 'You may deal 2 damage to an enemy unit', foes(c), { may: true }); } };
A.SEC_255 = { played: c => sentinelPhase(c, 'Give a unit Sentinel for this phase', all()) };
A.SEC_256 = { played: c => { const h = c.ev.host; if (h === undefined || !isUnit(h)) return; const t = pick(c, `${nameOf(h)} captures an enemy non-leader unit with less remaining HP`, foes(c).filter(u => nonLeader(u) && remaining(u) < remaining(h)), { hint: 'foe' }); if (t !== null) capture(h, t); } };
E2('SEC_257', c => { const n = mine(c).flatMap(aspectsOf).filter(a => a === 'Heroism').length; playFromHand(c.p, { filter: unitCard, reduce: n, prompt: `Play a unit from your hand (${n} less)` }); });
E2('SEC_258', c => { dmg1(c, 3, 'Deal 3 damage to a unit', all()); healBase(c.p, 3); });
A.SEC_260 = { played: c => {
  const q = pickOpp(c, 'Inspector\'s Shuttle: which opponent reveals their hand?'); if (!P(q).hand.length) return;
  const n = nameACard(c, 'Name a card: your opponent reveals their hand; an Experience token for each copy');
  say(`${seatName(c.p)} names ${n}`);
  reveal(q, P(q).hand.slice());
  const k = P(q).hand.filter(u => nameOf(u) === n).length;
  if (k && isUnit(c.me)) giveExp(c.me, k);
} };
A.SEC_261 = { defeated: c => { addFx({ k: 'cost', p: c.p, n: -1, req: { unit: true, trait: 'Official' }, once: 1, until: 'phase' }); say('The next Official unit played this phase costs 1 less'); } };
A.SEC_263 = { defeated: c => { for (const u of foes(c).filter(x => ground(x) && card(x).x)) damage(u, 1, { defer: true }); sweep(); } };
A.SEC_264 = { grant: { attack: c => {
  if (!canPay(c.p, 2) || !yn(c.p, 'Clandestine Connections: pay 2 to deal 2 damage to a base?', { src: c.me })) return;
  pay(c.p, 2);
  const t = pickUnitOrBase(c.p, 'Deal 2 damage to a base', [], { hint: 'foe' }); if (t !== null) hitAny(t, 2, c.p);
} } };

/** An event's ability (E in cards.js, local here so an entry can carry more keys). */
function E2(id, fn) { A[id] = { ...(A[id] || {}), event: fn }; }
