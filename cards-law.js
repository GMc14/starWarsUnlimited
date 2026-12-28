/**
 * cards-law.js — A Lawless Time (LAW): every card's abilities, registered in REG.abil like cards.js (see its header for an
 * entry's shape). Forceteki (server/game/cards/07_LAW) was read for each card.
 *
 * Mechanics this set brings (in core.js / rules.js, for later sets too):
 *   Credit tokens  g.cr counts each player's: createCredit(p, n), defeatCredits(p, n), takeCredit(from, to), credits(p).
 *                  "While paying resources, you may defeat this token. If you do, pay 1 less": rules.js pay() asks how
 *                  many to use for every cost (a played card, an action's [C=N], "you may pay N"); funds(p) / canPay(p, n)
 *                  count them. blankEnemyCredits: an enemy's Credit tokens lose their abilities (Conveyex Security Captain).
 *   and: "ignoring 1 of its Vigilance, Command, Aggression, or Cunning aspect penalties" (o.ignoreOne), "When Attack Ends"
 *   (the 'attackEnds' event: p, tr, defeated, survived, toBase), "after completing this attack, defeat it" (o.defeatAfter),
 *   the defender dealing combat damage first (g.atk.o.defFirst), "can't deal combat damage" ({ k: 'noDealCombat' }),
 *   "When you use an On Attack ability … use that ability again" (againOA), an additional regroup phase (extraRegroup),
 *   "you may look at the top card of your deck at any time" (seeTop), "printed power / HP is considered to be N"
 *   (stat and { k: 'mod' } effects with `printed: { p, h }`), cards discarded from a deck triggering ('discarded' with from 'deck', onDiscard),
 *   tokens created this phase (tokensMadeThisPhase), "opponents can't take control of" (noSteal), "can't be defeated by
 *   enemy card abilities" (noEnemyDefeat), a name that can't be played ({ k: 'noPlayName' }), traits of cards out of play
 *   (traitsOut), base epic actions with a cost ({ run, cost, can }).
 */
import {
  G, REG, card, data, nameOf, ctrlOf, ownerOf, other, P, say, isLeader, isUnit, isToken, units, hasTrait, isUnique, costOfCard, hasAspect,
  aspectsOf, power, remaining, isDamaged, isUpgraded, hasKw, pickUnit, pickMany, yn, choose, num, ask1, pickPlayer,
  moveTo, draw, topCards, discardFromHand, discardTop, putOnBottom, addResource, addFx, damage, damageBase, healBase, heal,
  giveExp, giveShield, exhaust, ready, defeat, defeatAll, bounce, takeControl, upgradesOn, defeatUpgrade, upgradeDefeated, detach, abilLost, traitsOf, DELAYED, GRANTS,
  sweep, arenaOf, ph, seatName, forceWith, leavePlay, selfItems, as,
  credits, createCredit, defeatCredits, takeCredit, tokensMadeThisPhase,
  leadersHome, opponents, players, zoneOf,
} from './core.js';
import { attackWith, canAttack, playCard, canPlay, canPay, pay, playedAs } from './rules.js';
import {
  A, E, opp, foes, mine, all, stFx, kwFx, pick, nonLeader, ground, atkNow, peek, pickUnitOrBase, hitAny, searchTop, bottomRandom,
  playFromHand, pickUpgrade, rearrangeTop, nameACard, canAttackU, host, opps, pickOpp, defender,
} from './cards.js';
/** "Choose 2 players": both with two; with more, the card's player picks two different players. */
function twoPlayers(st, c) {
  if (G(st).P.length === 2) return [c.p, opp(st, c)];
  const out = [];
  for (let k = 0; k < 2; k++) out.push(Number(choose(st, c.p, `Choose a player (${k + 1} of 2)`, players(st).filter(q => !out.includes(q)).map(q => [`p${q}`, q === c.p ? 'You' : seatName(st, q)])).slice(2)));
  return out;
}

const space = (st, u) => arenaOf(st, u) === 'space';
const unitCard = (st, u) => data(st, u).t === 'unit';
const BH = 'Bounty Hunter';
const VCAC = ['Vigilance', 'Command', 'Aggression', 'Cunning'];
const ASPECTS = ['Vigilance', 'Command', 'Aggression', 'Cunning', 'Villainy', 'Heroism'];
/** "You may pay N. If you do, …": asks only when p can pay (resources or Credit tokens). */
const mayPay = (st, c, n, what) => { if (!canPay(st, c.p, n) || !yn(st, c.p, `${nameOf(st, c.me)}: pay ${n} to ${what}?`, { src: c.me })) return false; pay(st, c.p, n, { what: nameOf(st, c.me) }); return true; };
/** How many different aspects among the units p controls. */
const aspectCount = (st, p) => new Set(units(st, p).flatMap(x => aspectsOf(st, x))).size;
/** "If you control a [one of these aspects] unit" (not counting `not`). */
const aspectInPlay = (st, p, list, not) => units(st, p).some(u => u !== not && list.some(a => hasAspect(st, u, a)));
/** "If no other units have attacked this phase" (u is attacking now). */
const firstAttack = (st, u) => ph(st).attacks.every(a => a.u === u);
const friendlyRebelDefeated = (st, p) => ph(st).defeated.some(x => x.ctrl === p && (x.tr || []).some(t => /^rebel$/i.test(t)));
const friendlyDefeated = (st, p) => ph(st).defeated.some(x => x.ctrl === p);
/** p's leaders: the one in their base zone and any deployed as units. */
const friendlyLeaders = (st, p) => [...leadersHome(st, p),...units(st, p).filter(x => isLeader(st, x))];
const isBH = tr => (tr || []).some(t => /^bounty hunter$/i.test(t));
/** One of a player's Credit tokens: whose (either player's, or o.whose only); returns the seat or null. */
function pickCredit(st, c, prompt, o = {}) {
  const opts = (o.whose !== undefined ? [o.whose] : [c.p, ...opps(st, c)]).filter(q => credits(st, q) > 0)
    .map(q => [String(q), q === c.p ? `One of your Credit tokens (you have ${credits(st, q)})` : `One of ${seatName(st, q)}'s Credit tokens (${credits(st, q)})`]);
  if (!opts.length) return null;
  const v = choose(st, c.p, prompt, opts, { may: !!o.may });
  return v === null ? null : Number(v.slice(1));
}
/**
 * The tokens p controls (Forceteki WildcardCardType.Token: token units, Shield and Experience tokens on p's units, Credit
 * tokens, the Force token), as options whose go() defeats that token.
 */
function friendlyTokens(st, p) {
  const out = [];
  for (const u of units(st, p)) {
    if (isToken(st, u)) out.push({ v: `c${u}`, u, label: nameOf(st, u), go: () => defeat(st, u) });
    if (card(st, u).sh) out.push({ v: `sh${u}`, u, label: `A Shield token on ${nameOf(st, u)}`, go: () => defeatUpgrade(st, { k: 'sh', u }) });
    if (card(st, u).ex) out.push({ v: `ex${u}`, u, label: `An Experience token on ${nameOf(st, u)}`, go: () => defeatUpgrade(st, { k: 'ex', u }) });
  }
  if (credits(st, p)) out.push({ v: 'cr', label: `A Credit token (you have ${credits(st, p)})`, go: () => defeatCredits(st, p, 1) });
  if (forceWith(st, p)) out.push({ v: 'force', label: 'Your Force token', go: () => { G(st).force[p] = 0; say(st, `${seatName(st, p)}'s Force token is defeated`); } });
  return out;
}
/** p defeats one friendly token of their choice (o.may: or none); returns whether one was. */
function defeatToken(st, p, prompt, o = {}) {
  const opts = friendlyTokens(st, p);
  const v = ask1(st, p, prompt, opts.map(({ v, u, label }) => ({ v, u, label })), { may: !!o.may, hint: 'sac' });
  if (v === null) return false;
  opts.find(x => x.v === v).go();
  sweep(st);
  return true;
}
/** Choose an aspect (of the six). */
const pickAspect = (st, p, prompt) => choose(st, p, prompt, ASPECTS.map(a => [a, a])).slice(1);
/** Deal damage equal to unit f's power to t (f deals it). */
const powerHit = (st, f, t) => { if (isUnit(st, f) && isUnit(st, t)) damage(st, t, power(st, f), { src: f }); };
/** An opponent takes control of u (a friendly unit); true if they did. */
const giveAway = (st, c, u) => isUnit(st, u) && takeControl(st, u, pickOpp(st, c, `Which opponent takes control of ${nameOf(st, u)}?`));

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
/** Saw Gerrera: attack with a unit, +2/+0 and Overwhelm for the attack; after completing it, defeat it. */
const sawAttack = (st, c, filter) => attackWith(st, c.p, { filter, p: 2, kw: { overwhelm: true }, defeatAfter: true, prompt: 'Attack with a unit (+2/+0 and Overwhelm; it is defeated after the attack)' });
A.LAW_001 = {
  lead: { action: [{ label: 'Attack with a unit (+2/+0, Overwhelm), then defeat it', cost: { exh: 1 }, can: (st, c) => mine(st, c).some(u => canAttackU(st, u)), run: (st, c) => sawAttack(st, c) }] },
  unit: { when: [{ ev: 'attackEnds', if: (st, c) => c.ev.u === c.me && c.ev.survived && mine(st, c).some(u => u !== c.me && canAttackU(st, u)), may: 'attack with another unit (+2/+0, Overwhelm; it is defeated after the attack)', run: (st, c) => sawAttack(st, c, u => u !== c.me) }] },
};
A.LAW_002 = {
  lead: { action: [{ label: 'An opponent takes control of a friendly unit: create a Credit token', cost: { exh: 1 }, can: (st, c) => mine(st, c).length > 0, run: (st, c) => {
    const t = pick(st, c, 'Choose a friendly unit: your opponent takes control of it', mine(st, c), { hint: 'sac' });
    if (t !== null && giveAway(st, c, t)) createCredit(st, c.p);
  } }] },
  unit: { deployed: (st, c) => {
    const list = pickMany(st, c.p, 'Defeat a unit you own but don\'t control (a Credit token and a card for each)', foes(st, c).filter(u => ownerOf(st, u) === c.p), 99, { hint: 'own' });
    let k = 0; for (const u of list) if (defeat(st, u)) k++;
    if (k) { createCredit(st, c.p, k); draw(st, c.p, k); }
  } },
};
const kallusPlay = (st, c) => playFromHand(st, c.p, { upgrades: true, noPenalty: true, may: true, prompt: 'Play a card from your hand, ignoring its aspect penalties' });
A.LAW_003 = {
  lead: { action: [{ label: 'Play a card from your hand, ignoring its aspect penalties', cost: { res: 1, exh: 1 }, can: (st, c) => P(st, c.p).hand.length > 0, run: kallusPlay }] },
  unit: {
    action: [{ label: 'Play a card from your hand, ignoring its aspect penalties', cost: { res: 1 }, can: (st, c) => P(st, c.p).hand.length > 0, run: kallusPlay }],
    when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && hasAspect(st, c.ev.u, 'Heroism'), run: (st, c) => healBase(st, c.p, 2) }],
  },
};
A.LAW_004 = {
  lead: { action: [{ label: 'Defeat a non-leader unit with 1 or less remaining HP', cost: { exh: 1 }, can: st => all(st).some(u => nonLeader(st, u) && remaining(st, u) <= 1), run: (st, c) => { const t = pick(st, c, 'Defeat a non-leader unit with 1 or less remaining HP', all(st).filter(u => nonLeader(st, u) && remaining(st, u) <= 1), { hint: 'foe' }); if (t !== null) defeat(st, t); } }] },
  unit: { deployed: (st, c) => { const t = pick(st, c, 'You may defeat a non-leader unit with 5 or less remaining HP', all(st).filter(u => nonLeader(st, u) && remaining(st, u) <= 5), { may: true, hint: 'foe' }); if (t !== null) defeat(st, t); } },
};
const jynSearch = (st, c) => { if (friendlyRebelDefeated(st, c.p)) searchTop(st, c.p, 3, () => true, 1); else say(st, 'No friendly Rebel unit was defeated this phase'); };
A.LAW_005 = {
  lead: { action: [{ label: 'If a friendly Rebel unit was defeated this phase, search the top 3 cards of your deck for a card', cost: { res: 1, exh: 1 }, run: jynSearch }] },
  unit: { attack: jynSearch },
};
A.LAW_006 = {
  lead: { action: [{ label: 'Give an Experience token to a unit; an opponent creates a Credit token', cost: { exh: 1 }, run: (st, c) => { const t = pick(st, c, 'Give an Experience token to a unit', all(st), { hint: 'ally' }); if (t !== null) giveExp(st, t); createCredit(st, pickOpp(st, c, 'Vel Sartha: which opponent creates a Credit token?')); } }] },
  unit: { attack: (st, c) => { const t = pick(st, c, 'You may give an Experience token to a unit (an opponent then creates a Credit token)', all(st), { may: true, hint: 'ally' }); if (t === null) return; giveExp(st, t); createCredit(st, pickOpp(st, c, 'Vel Sartha: which opponent creates a Credit token?')); } },
};
const bobaIf = (st, c) => c.ev.p === c.p && isBH(c.ev.tr) && c.ev.defeated;
A.LAW_007 = {
  lead: { when: [{ ev: 'attackEnds', if: (st, c) => bobaIf(st, c) && !card(st, c.me).x, may: 'exhaust Boba Fett to create a Credit token', run: (st, c) => { exhaust(st, c.me); createCredit(st, c.p); } }] },
  unit: { when: [{ ev: 'attackEnds', if: bobaIf, run: (st, c) => createCredit(st, c.p) }] },
};
A.LAW_008 = {
  lead: { action: [{ label: 'Create a Credit token', cost: { exh: 1, defeatFriendly: 1 }, run: (st, c) => createCredit(st, c.p) }] },
  unit: { deployed: (st, c) => {
    const f = pick(st, c, 'Choose another friendly unit: it deals damage equal to its power to an enemy unit', mine(st, c).filter(u => u !== c.me), { hint: 'ally' });
    if (f === null) return;
    const t = pick(st, c, `${nameOf(st, f)} deals ${power(st, f)} damage to an enemy unit`, foes(st, c), { hint: 'foe' });
    if (t !== null) powerHit(st, f, t);
  } },
};
const heraLaw = (st, s, p, u, o) => ctrlOf(st, s) === p && units(st, p).length >= 2 && playedAs(st, u, o) === 'unit' && hasAspect(st, u, 'Heroism');
A.LAW_009 = { lead: { noPenalty: heraLaw }, unit: { noPenalty: heraLaw } };
A.LAW_010 = {
  lead: { action: [{ label: 'For this phase, give a unit +1/+1 for each different aspect it has', cost: { res: 2, exh: 1 }, run: (st, c) => { const t = pick(st, c, 'Give a unit +1/+1 for each different aspect it has', all(st), { hint: 'ally' }); if (t !== null) { const n = new Set(aspectsOf(st, t)).size; if (n) stFx(st, t, n, n); } } }] },
  unit: { deployed: (st, c) => { const n = aspectCount(st, c.p); const t = pick(st, c, `Give ${n} Experience token${n === 1 ? '' : 's'} to a unit`, all(st), { hint: 'ally' }); if (t !== null && n) giveExp(st, t, n); } },
};
const vaderHit = (st, c, n) => { const t = pickUnitOrBase(st, c.p, `Deal ${n} damage to a unit or base`, all(st), { hint: 'foe' }); if (t !== null) hitAny(st, t, n, c.p); };
A.LAW_011 = {
  lead: { action: [{ label: 'Deal 1 damage to a unit or base', cost: { exh: 1, discard: 1 }, run: (st, c) => vaderHit(st, c, 1) }] },
  unit: { attack: (st, c) => {
    const list = pickMany(st, c.p, 'Discard any number of cards from your hand (that much damage to a unit or base)', P(st, c.p).hand, 99, { hint: 'worst' });
    for (const u of list) discardFromHand(st, c.p, u);
    if (list.length) vaderHit(st, c, list.length);
  } },
};
const deckDiscard1 = (st, p) => { const [d] = discardTop(st, p, 1); if (d !== undefined) say(st, `${seatName(st, p)} discards ${nameOf(st, d)} from their deck`); return d; };
A.LAW_012 = {
  lead: { action: [{ label: 'Discard a card from your deck: a friendly unit gains Raid 1 for this phase', cost: { exh: 1 }, can: (st, c) => P(st, c.p).deck.length > 0, run: (st, c) => {
    deckDiscard1(st, c.p);
    const t = pick(st, c, 'A friendly unit gains Raid 1 for this phase', mine(st, c), { hint: 'ally' }); if (t !== null) kwFx(st, t, { raid: 1 });
  } }] },
  unit: { attack: (st, c) => { deckDiscard1(st, c.p); } },
};
/** Defeat one of p's resources (their choice); true if one was. */
const defeatResource = (st, p, may) => { const r = pickUnit(st, p, 'Defeat a friendly resource', P(st, p).res, { may, hint: 'res' }); if (r === null) return false; moveTo(st, r, 'disc'); say(st, `${seatName(st, p)} defeats a resource (${nameOf(st, r)})`); return true; };
const chewie = (st, c) => { createCredit(st, c.p); const t = pick(st, c, 'Deal 2 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 2); };
A.LAW_013 = {
  lead: {
    deployIf: st => true, epicCost: { res: 4 },
    action: [{ label: 'Defeat a friendly resource: deal 2 damage to a unit and create a Credit token', cost: { res: 1, exh: 1 }, can: (st, c) => P(st, c.p).res.length > 0, run: (st, c) => { if (defeatResource(st, c.p, false)) chewie(st, c); } }],
  },
  unit: { attack: (st, c) => { if (P(st, c.p).res.length && defeatResource(st, c.p, true)) chewie(st, c); } },
};
A.LAW_014 = {
  lead: { againOA: (st, s, p, u) => !card(st, s).x && canPay(st, p, 2) && yn(st, p, `Enfys Nest: pay 2 and exhaust her to use ${nameOf(st, u)}'s On Attack ability again?`, { src: s }) && (exhaust(st, s), pay(st, p, 2, { what: 'Enfys Nest' }), true) },
  unit: { againOA: (st, s, p, u) => card(st, s).oa !== G(st).round && yn(st, p, `Enfys Nest: use ${nameOf(st, u)}'s On Attack ability again (once each round)?`, { src: s }) && (card(st, s).oa = G(st).round, true) },
};
A.LAW_015 = {
  lead: { action: [{ label: 'Return a friendly Underworld unit to its owner\'s hand: create a Credit token', cost: { res: 1, exh: 1 }, can: (st, c) => mine(st, c).some(u => nonLeader(st, u) && hasTrait(st, u, 'Underworld')), run: (st, c) => {
    const t = pick(st, c, 'Return a friendly Underworld unit to its owner\'s hand', mine(st, c).filter(u => nonLeader(st, u) && hasTrait(st, u, 'Underworld')), { hint: 'sac' });
    if (t !== null && bounce(st, t)) createCredit(st, c.p);
  } }] },
  unit: { action: [{ label: 'Play an Underworld unit from your hand (Ambush for this phase if you used a Credit token)', cost: {}, can: (st, c) => P(st, c.p).hand.some(u => unitCard(st, u) && hasTrait(st, u, 'Underworld') && canPlay(st, c.p, u)), run: (st, c) => playFromHand(st, c.p, { filter: u => unitCard(st, u) && hasTrait(st, u, 'Underworld'), creditFx: [{ k: 'mod', v: { kw: { ambush: true } }, until: 'phase' }], prompt: 'Play an Underworld unit from your hand' }) }] },
};
const client = (st, c) => { if (!tokensMadeThisPhase(st, c.p)) { say(st, 'You created no token this phase'); return; } const t = pick(st, c, 'Exhaust an enemy unit', foes(st, c), { hint: 'foe' }); if (t !== null) exhaust(st, t); };
A.LAW_016 = {
  lead: { action: [{ label: 'If you created a token this phase, exhaust an enemy unit', cost: { exh: 1 }, run: client }] },
  unit: { attack: client },
};
A.LAW_017 = {
  lead: { action: [{ label: 'Defeat a friendly token: deal 1 damage to a unit', cost: { exh: 1 }, can: (st, c) => friendlyTokens(st, c.p).length > 0, run: (st, c) => {
    if (!defeatToken(st, c.p, 'Defeat a friendly token')) return;
    const t = pick(st, c, 'Deal 1 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 1);
  } }] },
  unit: { attack: (st, c) => {
    let k = 0;
    while (friendlyTokens(st, c.p).length && defeatToken(st, c.p, `Defeat any number of friendly tokens (${k} so far)`, { may: true })) k++;
    if (!k) return;
    const t = pick(st, c, `Deal ${k} damage to a unit`, all(st), { hint: 'foe' }); if (t !== null) damage(st, t, k);
  } },
};
A.LAW_018 = {
  lead: { action: [{ label: 'Choose an aspect, then discard a card from a deck: a Credit token if it has that aspect', cost: { res: 1, exh: 1 }, run: (st, c) => {
    const a = pickAspect(st, c.p, 'Choose an aspect');
    say(st, `${seatName(st, c.p)} chooses ${a}`);
    const q = pickPlayer(st, c.p, 'Discard the top card of whose deck?', { hint: 'any' });
    const [d] = discardTop(st, q, 1);
    if (d === undefined) return;
    say(st, `${nameOf(st, d)} is discarded from ${seatName(st, q)}'s deck`);
    if (hasAspect(st, d, a)) createCredit(st, c.p);
  } }] },
  unit: { deployed: (st, c) => { if (credits(st, c.p) && yn(st, c.p, 'Defeat a friendly Credit token to create 3 Credit tokens?')) { defeatCredits(st, c.p, 1); createCredit(st, c.p, 3); } } },
};

// ---------------------------------------------------------------------------------------------
// Bases
// ---------------------------------------------------------------------------------------------
A.LAW_019 = { epic: { can: (st, c) => friendlyTokens(st, c.p).length > 0, run: (st, c) => {
  if (!defeatToken(st, c.p, 'Defeat a friendly token')) return;
  const v = choose(st, c.p, 'Choose one', [['exp', 'Give an Experience token to a unit'], ['sh', 'Give a Shield token to a unit'], ['cr', 'Create a Credit token']]);
  if (v === 'scr') { createCredit(st, c.p); return; }
  const t = pick(st, c, v === 'sexp' ? 'Give an Experience token to a unit' : 'Give a Shield token to a unit', all(st), { hint: 'ally' });
  if (t !== null) { if (v === 'sexp') giveExp(st, t); else giveShield(st, t); }
} } };
/** "Play a card from your hand, ignoring 1 of its Vigilance, Command, Aggression, or Cunning aspect penalties" (Forceteki LAWCommonBase). */
const lawBase = { epic: {
  can: (st, c) => P(st, c.p).hand.some(u => canPlay(st, c.p, u, { ignoreOne: VCAC })),
  run: (st, c) => playFromHand(st, c.p, { upgrades: true, ignoreOne: VCAC, prompt: 'Play a card from your hand, ignoring 1 of its Vigilance, Command, Aggression or Cunning aspect penalties' }),
} };
for (const id of ['LAW_020', 'LAW_021', 'LAW_022', 'LAW_024', 'LAW_025', 'LAW_027', 'LAW_028', 'LAW_030']) A[id] = lawBase;
A.LAW_023 = { epic: { can: (st, c) => P(st, c.p).hand.some(x => unitCard(st, x)), run: (st, c) => {
  const u = pickUnit(st, c.p, 'Discard a unit from your hand', P(st, c.p).hand.filter(x => unitCard(st, x)), { hint: 'worst' });
  if (u === null) return;
  discardFromHand(st, c.p, u);
  const got = searchTop(st, c.p, P(st, c.p).deck.length, x => nameOf(st, x) === 'The Sarlacc of Carkoon', 1);
  if (!got.length) say(st, 'No The Sarlacc of Carkoon in the deck');
} } };
A.LAW_026 = { epic: (st, c) => {
  const d = discardTop(st, c.p, 3); say(st, `${seatName(st, c.p)} discards ${d.map(x => nameOf(st, x)).join(', ') || 'nothing'} from their deck`);
  const back = pickUnit(st, c.p, 'You may return a card discarded this way to the top of your deck', d.filter(u => zoneOf(st, u) === 'disc'), { may: true, hint: 'best' });
  if (back !== null) { moveTo(st, back, 'deck'); say(st, `${nameOf(st, back)} goes back on top of the deck`); }
} };
A.LAW_029 = { epic: { cost: { res: 1 }, can: (st, c) => P(st, c.p).res.length > 0, run: (st, c) => {
  const r = pickUnit(st, c.p, 'Return a friendly resource to its owner\'s hand', P(st, c.p).res, { hint: 'res' });
  if (r === null) return;
  moveTo(st, r, 'hand'); say(st, `${seatName(st, c.p)} returns a resource to its owner's hand`);
  const top = P(st, c.p).deck[P(st, c.p).deck.length - 1];
  if (top !== undefined) { addResource(st, c.p, top); say(st, `${seatName(st, c.p)} resources the top card of their deck`); }
} } };

// ---------------------------------------------------------------------------------------------
// Units, upgrades and events, in card-number order
// ---------------------------------------------------------------------------------------------
A.LAW_031 = { attack: (st, c) => {
  const t = pick(st, c, 'Give a unit +1/+1 for this phase', all(st), { hint: 'ally' }); if (t !== null) stFx(st, t, 1, 1);
  const d = pick(st, c, 'You may give a unit -1/-1 for this phase', all(st), { may: true, hint: 'foe' }); if (d !== null) stFx(st, d, -1, -1);
} };
A.LAW_032 = { attack: (st, c) => { if (!credits(st, c.p)) return; const k = num(st, c.p, 'Defeat how many friendly Credit tokens (an Experience token each)?', 0, credits(st, c.p)); if (k) { defeatCredits(st, c.p, k); giveExp(st, c.me, k); } } };
A.LAW_033 = { when: [{ ev: 'attackEnds', if: (st, c) => c.ev.u === c.me && c.ev.survived && all(st).some(u => power(st, u) < power(st, c.me)), run: (st, c) => { const t = pick(st, c, `You may defeat a unit with less than ${power(st, c.me)} power`, all(st).filter(u => power(st, u) < power(st, c.me)), { may: true, hint: 'foe' }); if (t !== null) defeat(st, t); } }] };
A.LAW_034 = { when: [{ ev: 'attackEnds', if: (st, c) => c.ev.u === c.me && c.ev.defeated, run: (st, c) => { giveExp(st, c.me); heal(st, c.me, 3); } }] };
A.LAW_035 = { played: (st, c) => { const n = aspectInPlay(st, c.p, ['Aggression', 'Cunning']) ? 4 : 2; const t = pick(st, c, `You may heal ${n} damage from a unit`, all(st), { may: true, hint: 'heal' }); if (t !== null) heal(st, t, n); } };
A.LAW_036 = { stat: (st, s, u) => (u !== s && isUnit(st, u) && ctrlOf(st, u) === ctrlOf(st, s) && units(st, ctrlOf(st, s)).length >= 7 ? { printed: { p: 7, h: 7 } } : null) };
A.LAW_037 = { attack: (st, c) => giveExp(st, c.me) };
A.LAW_039 = { played: (st, c) => {
  const v = choose(st, c.p, 'Give this unit a Shield token or an Experience token', [['sh', 'A Shield token'], ['ex', 'An Experience token']]);
  if (v === 'ssh') giveShield(st, c.me); else giveExp(st, c.me);
  const n = isUnit(st, c.me) ? power(st, c.me) : (data(st, c.me).p || 0);
  const t = pick(st, c, `Latts Razzi deals ${n} damage to an enemy ground unit`, foes(st, c).filter(x => ground(st, x)), { hint: 'foe' });
  if (t !== null) damage(st, t, n, { src: c.me });
} };
A.LAW_040 = { played: (st, c) => {
  const q = pickCredit(st, c, 'You may defeat a Credit token (an Experience token to this unit and another friendly unit)', { may: true });
  if (q === null) return;
  defeatCredits(st, q, 1); giveExp(st, c.me);
  const t = pick(st, c, 'Give an Experience token to another friendly unit', mine(st, c).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) giveExp(st, t);
} };
E('LAW_041', (st, c) => {
  const t = pick(st, c, 'Choose a friendly unit: +2/+2 for this phase', mine(st, c), { hint: 'ally' });
  if (t === null) return;
  stFx(st, t, 2, 2);
  if (!isUnit(st, t)) return;
  const d = pick(st, c, `You may defeat a non-leader unit with ${power(st, t)} or less power`, all(st).filter(u => nonLeader(st, u) && power(st, u) <= power(st, t)), { may: true, hint: 'foe' });
  if (d !== null) defeat(st, d);
});
E('LAW_043', (st, c) => { const t = pick(st, c, 'Ready a unit and give a Shield token to it', all(st), { hint: 'ally' }); if (t !== null) { ready(st, t); giveShield(st, t); } });
E('LAW_044', (st, c) => {
  const before = ph(st).defeated.length;
  defeatAll(st, all(st));
  for (const q of opps(st, c)) { const n = ph(st).defeated.slice(before).filter(x => x.ctrl === q).length; if (n) damageBase(st, q, n, { by: c.p }); }
});
A.LAW_045 = { played: (st, c) => { const n = aspectInPlay(st, c.p, ['Command', 'Cunning']) ? 5 : 3; const t = pick(st, c, `You may deal ${n} damage to a ground unit`, all(st).filter(x => ground(st, x)), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, n); } };
A.LAW_046 = { when: [{ ev: 'attackEnds', if: (st, c) => c.ev.u === c.me && c.ev.toBase > 0, run: (st, c) => { const t = pick(st, c, 'You may heal 4 damage from another unit', all(st).filter(u => u !== c.me), { may: true, hint: 'heal' }); if (t !== null) heal(st, t, 4); } }] };
A.LAW_047 = { when: [{ ev: 'unitHealed', if: (st, c) => c.ev.u === c.me, run: (st, c) => { const t = pick(st, c, `You may deal ${c.ev.n} damage to a unit`, all(st), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, c.ev.n); } }] };
A.LAW_048 = { attack: (st, c) => { if (yn(st, c.p, G(st).P.length === 2 ? 'Chio Fain: both players draw a card?' : 'Chio Fain: choose 2 players to draw a card each?')) for (const q of twoPlayers(st, c)) draw(st, q, 1); } };
A.LAW_051 = { attack: (st, c) => {
  draw(st, c.p, 1);
  const n = (ph(st).drawn || [0, 0])[c.p];
  const t = pick(st, c, `You may deal ${n} damage to a ground unit`, all(st).filter(x => ground(st, x)), { may: true, hint: 'foe' }); if (t !== null && n) damage(st, t, n);
} };
A.LAW_052 = { played: (st, c) => draw(st, c.p, 1), when: [{ ev: 'cardsDrawn', if: (st, c) => c.ev.p === c.p, run: (st, c) => giveShield(st, c.me) }] };
A.LAW_053 = { when: [{ ev: 'unitDefeated', if: (st, c) => c.ev.ctrl !== c.p && card(st, c.me).ur !== G(st).round && (c.ev.cost || 0) >= Math.max(0, ...opponents(st, c.p).flatMap(x => units(st, x)).map(x => costOfCard(st, x))), run: (st, c) => { card(st, c.me).ur = G(st).round; createCredit(st, c.p); } }] };
/** Maul: a stolen unit goes back to its owner when he leaves play (a delayed effect on his 'leavesPlay'). */
DELAYED.lawMaul = { label: 'Maul left play: the unit he took returns to its owner', if: (st, f, d) => d.u === f.m, run: (st, f) => { if (isUnit(st, f.t) && ctrlOf(st, f.t) !== ownerOf(st, f.t)) takeControl(st, f.t, ownerOf(st, f.t)); } };
A.LAW_054 = { when: [{ ev: 'attackEnds', if: (st, c) => c.ev.u === c.me && c.ev.survived && c.ev.toBase > 0, run: (st, c) => {
  const t = pick(st, c, 'You may take control of a non-leader unit that player controls (until Maul leaves play)', units(st, defender(st, c)).filter(x => nonLeader(st, x)), { may: true, hint: 'foe' });
  if (t !== null && takeControl(st, t, c.p)) addFx(st, { k: 'delayed', ev: 'leavesPlay', p: c.p, name: 'lawMaul', m: c.me, t });
} }] };
A.LAW_055 = { played: (st, c) => giveExp(st, c.me, aspectInPlay(st, c.p, ['Cunning', 'Vigilance'], c.me) ? 2 : 1) };
const baseHit = (st, c, n) => { const t = pickUnitOrBase(st, c.p, `Deal ${n} damage to a base`, [], { hint: 'foe' }); if (t !== null) hitAny(st, t, n, c.p); };
A.LAW_056 = { when: [{ ev: 'attackEnds', if: (st, c) => c.ev.p === c.p && c.ev.defeated, run: (st, c) => baseHit(st, c, 2) }] };
A.LAW_057 = { attack: (st, c) => { const t = pick(st, c, 'Deal 1 damage to an enemy ground unit', foes(st, c).filter(x => ground(st, x)), { hint: 'foe' }); if (t !== null) damage(st, t, 1); }, defeated: (st, c) => baseHit(st, c, 1) };
A.LAW_058 = { played: (st, c) => baseHit(st, c, 1), defeated: (st, c) => { addFx(st, { k: 'cost', p: c.p, n: -1, req: { unit: true }, once: 1, until: 'phase' }); say(st, 'The next unit played this phase costs 1 less'); } };
A.LAW_059 = {
  played: (st, c) => { const t = pick(st, c, 'Give an Experience token to another friendly Command unit', mine(st, c).filter(u => u !== c.me && hasAspect(st, u, 'Command')), { hint: 'ally' }); if (t !== null) giveExp(st, t); },
  defeated: (st, c) => { const t = pick(st, c, 'Give an Experience token to a friendly Aggression unit', mine(st, c).filter(u => hasAspect(st, u, 'Aggression')), { hint: 'ally' }); if (t !== null) giveExp(st, t); },
};
A.LAW_061 = { played: (st, c) => { const t = pick(st, c, 'You may ready another Bounty Hunter unit', all(st).filter(u => u !== c.me && hasTrait(st, u, BH)), { may: true, hint: 'ally' }); if (t !== null) ready(st, t); } };
A.LAW_062 = { attack: (st, c) => {
  const a = atkNow(st);
  if (!a || a.t === 'base' || !yn(st, c.p, 'Defiant Hammerhead: +4/+0 for this attack (it is defeated after completing the attack)?')) return;
  addFx(st, { k: 'mod', u: c.me, v: { p: 4, h: 0 }, until: 'attack' }); a.o.defeatAfter = true;
} };
A.LAW_063 = { played: (st, c) => {
  const top = topCards(st, c.p, 10); peek(st, c.p, top);
  const got = []; let left = 5;
  for (;;) {
    const cands = top.filter(u => !got.includes(u) && unitCard(st, u) && hasTrait(st, u, 'Droid') && costOfCard(st, u) <= left);
    const u = pickUnit(st, c.p, `Choose a Droid unit to play for free (combined cost 5 or less; ${left} left)`, cands, { may: true, hint: 'best' });
    if (u === null) break;
    got.push(u); left -= costOfCard(st, u);
  }
  bottomRandom(st, top.filter(u => !got.includes(u)));
  for (const u of got) if (zoneOf(st, u) === 'deck') { say(st, `${seatName(st, c.p)} reveals ${nameOf(st, u)}`); playCard(st, c.p, u, { free: true }); }
} };
A.LAW_064 = { attack: (st, c) => { if (!mine(st, c).some(u => u !== c.me && hasTrait(st, u, BH))) return; const t = pick(st, c, `You may deal ${power(st, c.me)} damage to a ground unit`, all(st).filter(x => ground(st, x)), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, power(st, c.me)); } };
A.LAW_065 = { played: (st, c) => { const o = { filter: u => hasTrait(st, u, BH), any: true, noBase: true }; if (mine(st, c).some(u => hasTrait(st, u, BH) && canAttack(st, u, o)) && yn(st, c.p, 'Attack with a friendly Bounty Hunter unit, even if it\'s exhausted (not a base)?')) attackWith(st, c.p, { ...o, prompt: 'Attack with a Bounty Hunter unit' }); } };
E('LAW_066', (st, c) => {
  const q = pickOpp(st, c, 'Tear This Ship Apart: look at which opponent\'s resources?', { hint: 'foe' }), res = P(st, q).res.slice();
  peek(st, c.p, res);
  say(st, `${seatName(st, c.p)} looks at ${seatName(st, q)}'s resources`);
  const u = pickUnit(st, c.p, 'You may play one of those cards for free', res.filter(x => canPlay(st, c.p, x, { free: true })), { may: true, hint: 'best' });
  if (u === null) return;
  playCard(st, c.p, u, { free: true });
  const top = P(st, q).deck[P(st, q).deck.length - 1];
  if (top !== undefined) { addResource(st, q, top); say(st, `${seatName(st, q)} resources the top card of their deck`); }
});
A.LAW_067 = { played: (st, c) => {
  const v = choose(st, c.p, 'Choose one', [['ex', 'Give an Experience token to a unit'], ['x', 'Exhaust a unit']]);
  if (v === 'sex') { const t = pick(st, c, 'Give an Experience token to a unit', all(st), { hint: 'ally' }); if (t !== null) giveExp(st, t); } else { const t = pick(st, c, 'Exhaust a unit', all(st), { hint: 'foe' }); if (t !== null) exhaust(st, t); }
} };
A.LAW_068 = { attack: (st, c) => {
  const s = pick(st, c, 'You may give a space unit -2/-0 for this phase', all(st).filter(x => space(st, x)), { may: true, hint: 'foe' }); if (s !== null) stFx(st, s, -2, 0);
  const g = pick(st, c, 'You may give a ground unit +2/+0 for this phase', all(st).filter(x => ground(st, x)), { may: true, hint: 'ally' }); if (g !== null) stFx(st, g, 2, 0);
} };
A.LAW_069 = { played: (st, c) => {
  const two = aspectInPlay(st, c.p, ['Vigilance', 'Aggression']);
  const list = two ? pickMany(st, c.p, 'Give an Experience token and a Shield token to a unit', all(st), 2, { hint: 'ally' }) : [pick(st, c, 'You may give an Experience token and a Shield token to a unit', all(st), { may: true, hint: 'ally' })].filter(x => x !== null);
  for (const t of list) { giveExp(st, t); giveShield(st, t); }
} };
A.LAW_071 = { when: [{ ev: 'regroupStart', run: (st, c) => createCredit(st, c.p) }] };
A.LAW_072 = { extraRegroup: true };
A.LAW_073 = { when: [{ ev: 'regroupStart', run: (st, c) => {
  const t = pick(st, c, 'You may give an Experience token to a non-leader unit (it can\'t ready during this regroup phase)', all(st).filter(x => nonLeader(st, x)), { may: true, hint: 'ally' });
  if (t === null) return;
  giveExp(st, t); addFx(st, { k: 'noReady', u: t, until: 'round' }); say(st, `${nameOf(st, t)} can't ready during this regroup phase`);
} }] };
REG.delayed.lawMaz = (st, f) => { if (isUnit(st, f.u)) { leavePlay(st, f.u, 'deckBottom'); say(st, `${nameOf(st, f.u)} goes to the bottom of its owner's deck (Maz Kanata)`); } };
A.LAW_074 = { when: [{ ev: 'attackEnds', if: (st, c) => c.ev.u === c.me && c.ev.survived, run: (st, c) => {
  const top = topCards(st, c.p, 5); peek(st, c.p, top);
  const u = pickUnit(st, c.p, 'Play an Underworld unit (it costs 4 less and enters play ready; it goes to the bottom of your deck at the start of the regroup phase)', top.filter(x => unitCard(st, x) && hasTrait(st, x, 'Underworld') && canPlay(st, c.p, x, { reduce: 4 })), { may: true, hint: 'best' });
  bottomRandom(st, top.filter(x => x !== u));
  if (u === null) return;
  playCard(st, c.p, u, { reduce: 4, ready: true });
  if (isUnit(st, u)) addFx(st, { k: 'atRegroup', name: 'lawMaz', p: c.p, u });
} }] };
A.LAW_075 = { played: (st, c) => {
  const t = pick(st, c, 'Exhaust an enemy unit (its controller discards a card if it costs 3 or less)', foes(st, c).filter(u => !card(st, u).x), { hint: 'foe' });
  if (t === null) return;
  exhaust(st, t);
  if (costOfCard(st, t) <= 3) { const q = ctrlOf(st, t); const d = pickUnit(st, q, 'Discard a card from your hand', P(st, q).hand, { hint: 'worst' }); if (d !== null) discardFromHand(st, q, d); }
} };
A.LAW_076 = {
  played: (st, c) => { if ((ph(st).discarded || []).some(x => x.p === c.p && (x.from === 'hand' || x.from === 'deck'))) giveShield(st, c.me); },
  attack: (st, c) => { const t = pick(st, c, 'You may deal 1 damage to a space unit and exhaust it', all(st).filter(x => space(st, x)), { may: true, hint: 'foe' }); if (t !== null) { damage(st, t, 1); if (isUnit(st, t)) exhaust(st, t); } },
};
A.LAW_077 = { noReady: true, when: [{ ev: 'regroupStart', if: (st, c) => host(st, c.me) >= 0 && isUnit(st, host(st, c.me)) && !abilLost(st, host(st, c.me)), run: (st, c) => damageBase(st, ctrlOf(st, host(st, c.me)), 2, { by: ctrlOf(st, host(st, c.me)) }) }] };
A.LAW_078 = { played: (st, c) => {
  const any = aspectInPlay(st, c.p, ['Vigilance', 'Command']);
  const it = pickUpgrade(st, c.p, any ? 'You may defeat an upgrade' : 'You may defeat a non-unique upgrade', all(st), { may: true, hint: 'foe', filter: x => any || x.k !== 'up' || !isUnique(st, x.up) });
  if (it) defeatUpgrade(st, it);
} };
A.LAW_079 = { attack: (st, c) => { const t = pick(st, c, 'You may deal 3 damage to a damaged ground unit', all(st).filter(u => ground(st, u) && isDamaged(st, u)), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 3); } };
A.LAW_080 = { played: (st, c) => {
  const q = pickOpp(st, c, 'Luke Skywalker: which opponent chooses?');
  const v = choose(st, q, 'Luke Skywalker: choose one', [['cr', 'You create a Credit token and Luke Skywalker readies'], ['d', `${seatName(st, c.p)} may deal 5 damage to a unit`]]);
  say(st, `${seatName(st, q)} chooses: ${v === 'scr' ? 'a Credit token, and Luke readies' : '5 damage'}`);
  if (v === 'scr') { createCredit(st, q); ready(st, c.me); return; }
  const t = pick(st, c, 'You may deal 5 damage to a unit', all(st), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 5);
} };
A.LAW_083 = { played: (st, c) => {
  if (opps(st, c).some(q => P(st, c.p).hand.length < P(st, q).hand.length)) draw(st, c.p, 1);
  if (opps(st, c).some(q => P(st, c.p).res.length < P(st, q).res.length)) { const top = P(st, c.p).deck[P(st, c.p).deck.length - 1]; if (top !== undefined) { addResource(st, c.p, top); say(st, `${seatName(st, c.p)} resources the top card of their deck`); } }
} };
A.LAW_084 = { action: [{ label: 'Discard 2 cards from your hand: return this unit to your hand', cost: {}, can: (st, c) => P(st, c.p).hand.length >= 2, run: (st, c) => {
  for (let k = 0; k < 2; k++) { const d = pickUnit(st, c.p, `Discard a card from your hand (${k + 1} of 2)`, P(st, c.p).hand, { hint: 'worst' }); if (d !== null) discardFromHand(st, c.p, d); }
  bounce(st, c.me);
} }] };
E('LAW_085', (st, c) => {
  const t = pick(st, c, 'Choose a friendly non-leader unit: an opponent takes control of it', mine(st, c).filter(x => nonLeader(st, x)), { hint: 'sac' });
  if (t === null) return;
  const ar = arenaOf(st, t);
  if (!giveAway(st, c, t)) return;
  const d = pick(st, c, 'Deal 4 damage to another unit in the same arena', all(st).filter(u => u !== t && arenaOf(st, u) === ar), { hint: 'foe' }); if (d !== null) damage(st, d, 4);
});
A.LAW_086 = { when: [{ ev: 'attackBegins', if: (st, c) => c.ev.u === c.me && c.ev.t !== 'base' && isUnit(st, c.ev.t) && atkNow(st) && !atkNow(st).o.first, run: (st, c) => {
  if (choose(st, c.p, 'The Stranger: how is combat damage dealt?', [['d', 'The defending unit deals combat damage first'], ['n', 'Deal damage normally']]) === 'sd') { atkNow(st).o.defFirst = true; say(st, 'The defender deals its combat damage first'); }
} }] };
A.LAW_087 = { attack: (st, c) => { if (!isUpgraded(st, c.me)) return; const t = pick(st, c, 'Exhaust an enemy unit', foes(st, c), { hint: 'foe' }); if (t !== null) exhaust(st, t); } };
A.LAW_088 = { when: [{ ev: 'attackEnds', if: (st, c) => c.ev.p === c.p && c.ev.survived && firstAttack(st, c.ev.u) && isUnit(st, c.ev.u), may: 'return the attacker to its owner\'s hand (heal 2 damage from your base)', run: (st, c) => { if (bounce(st, c.ev.u)) healBase(st, c.p, 2); } }] };
A.LAW_089 = { played: (st, c) => { const n = aspectInPlay(st, c.p, ['Command', 'Aggression']) ? 4 : 2; const t = pick(st, c, `You may return a non-leader unit that costs ${n} or less to its owner's hand`, all(st).filter(u => nonLeader(st, u) && costOfCard(st, u) <= n), { may: true, hint: 'foe' }); if (t !== null) bounce(st, t); } };
A.LAW_091 = {
  played: (st, c) => { const t = pick(st, c, 'Give a Shield token to another friendly unit', mine(st, c).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) giveShield(st, t); },
  defeated: (st, c) => { const t = pick(st, c, 'Give a Shield token to an enemy unit', foes(st, c), { hint: 'foe' }); if (t !== null) giveShield(st, t); },
};
A.LAW_092 = { played: (st, c) => { if (isUnit(st, c.me) && yn(st, c.p, 'Two-Faced Troig: have your opponent take control of it to create 2 Credit tokens?') && giveAway(st, c, c.me)) createCredit(st, c.p, 2); } };
A.LAW_093 = { played: (st, c) => {
  const t = pick(st, c, 'You may return a non-leader unit that costs 3 or less to its owner\'s hand', all(st).filter(u => nonLeader(st, u) && costOfCard(st, u) <= 3), { may: true, hint: 'foe' });
  if (t === null) return;
  const q = ownerOf(st, t);
  if (!bounce(st, t) || zoneOf(st, t) !== 'hand') return;
  if (canPlay(st, q, t, { free: true }) && yn(st, q, `Play ${nameOf(st, t)} for free (it gains Shielded for this phase)?`)) playCard(st, q, t, { free: true, fx: [{ k: 'mod', v: { kw: { shielded: true } }, until: 'phase' }] });
} };
A.LAW_094 = { seeTop: true, action: [{ label: 'Play the top card of your deck', cost: { round: 1 }, can: (st, c) => { const top = P(st, c.p).deck[P(st, c.p).deck.length - 1]; return top !== undefined && canPlay(st, c.p, top); }, run: (st, c) => { const top = P(st, c.p).deck[P(st, c.p).deck.length - 1]; if (top !== undefined) { say(st, `${seatName(st, c.p)} plays ${nameOf(st, top)} from the top of their deck`); playCard(st, c.p, top); } } }] };
A.LAW_095 = { attack: (st, c) => { const t = pick(st, c, 'You may give a Shield token to a non-unique unit', all(st).filter(u => !isUnique(st, u)), { may: true, hint: 'ally' }); if (t !== null) giveShield(st, t); } };
E('LAW_096', (st, c) => {
  for (const q of [c.p, ...opps(st, c)]) { const t = pickUnit(st, q, 'You may return a non-leader unit to its owner\'s hand', all(st).filter(x => nonLeader(st, x)), { may: true, hint: 'ally' }); if (t !== null) bounce(st, t); }
  defeatAll(st, all(st).filter(x => nonLeader(st, x)));
});
A.LAW_097 = { defeated: (st, c) => healBase(st, c.p, 2) };
A.LAW_099 = { played: (st, c) => {
  const as = opps(st, c).map(q => pickUnit(st, q, 'Choose a unit you control: it is defeated', units(st, q), { hint: 'sac' }));
  const b = pick(st, c, 'Choose a unit you control: it is defeated', mine(st, c), { hint: 'sac' });
  defeatAll(st, [...as, b].filter(x => x !== null));
} };
const lawbringer = (st, c) => { const a = pickAspect(st, c.p, 'Choose an aspect: each enemy unit with it gets -2/-2 for this phase'); say(st, `${seatName(st, c.p)} chooses ${a}`); for (const u of foes(st, c).filter(x => hasAspect(st, x, a))) addFx(st, { k: 'mod', u, v: { p: -2, h: -2 }, until: 'phase' }); sweep(st); };
A.LAW_101 = { played: lawbringer, attack: lawbringer };
E('LAW_102', (st, c) => {
  const t = pick(st, c, 'Deal up to 5 damage to a friendly non-Vehicle unit', mine(st, c).filter(u => !hasTrait(st, u, 'Vehicle')), { may: true, hint: 'sac' });
  if (t === null) return;
  const n = num(st, c.p, 'How much damage (up to 5)?', 1, 5);
  const dealt = damage(st, t, n, { defer: true }) || 0;
  if (isUnit(st, t) && remaining(st, t) > 0 && dealt) healBase(st, c.p, dealt);
  sweep(st);
});
E('LAW_103', (st, c) => {
  const t = pick(st, c, 'Defeat an enemy non-leader unit (its controller resources it)', foes(st, c).filter(x => nonLeader(st, x)), { hint: 'foe' });
  if (t === null) return;
  const q = ctrlOf(st, t);
  if (defeat(st, t) && zoneOf(st, t) === 'disc') { addResource(st, q, t); say(st, `${seatName(st, q)} resources ${nameOf(st, t)}`); }
});
A.LAW_104 = { attack: (st, c) => { const t = pick(st, c, 'You may give a friendly Rebel unit Sentinel for this phase', mine(st, c).filter(u => hasTrait(st, u, 'Rebel')), { may: true, hint: 'ally' }); if (t !== null) kwFx(st, t, { sentinel: true }); } };
A.LAW_105 = { stat: (st, s, u) => (u === s && isUpgraded(st, s) ? { kw: { sentinel: true } } : null) };
A.LAW_106 = { played: (st, c) => { if (opps(st, c).some(q => credits(st, q)) && yn(st, c.p, 'Defeat an enemy Credit token?')) defeatCredits(st, pickOpp(st, c, 'Defiant Scrapper: defeat a Credit token of which opponent?', { hint: 'foe', filter: q => credits(st, q) > 0 }), 1); } };
A.LAW_107 = { attack: (st, c) => draw(st, c.p, 1) };
A.LAW_108 = { stat: (st, s, u) => { const a = atkNow(st); return a && a.u === u && (a.t === s || a.t2 === s) && ctrlOf(st, u) !== ctrlOf(st, s) ? { p: -1 } : null; } };
A.LAW_109 = { played: (st, c) => { if (friendlyDefeated(st, c.p)) healBase(st, c.p, 4); } };
A.LAW_110 = { costSelf: (st, u, p) => -units(st, p).filter(x => isDamaged(st, x)).length };
A.LAW_111 = { trait: 'Underworld', played: (st, c) => { const h = host(st, c.me); if (h !== undefined && isUnit(st, h) && nameOf(st, h) === 'Leia Organa') { const t = pick(st, c, 'Give a Shield token to a friendly unit', mine(st, c), { hint: 'ally' }); if (t !== null) giveShield(st, t); } } };
A.LAW_112 = { when: [{ ev: 'attackBegins', if: (st, c) => isUnit(st, c.ev.u) && ctrlOf(st, c.ev.u) === c.p && ph(st).attacks.length === 1, run: (st, c) => healBase(st, c.p, 2) }] };
A.LAW_113 = { played: (st, c) => { if (mayPay(st, c, 1, 'give a Shield token to a unit')) { const t = pick(st, c, 'Give a Shield token to a unit', all(st), { hint: 'ally' }); if (t !== null) giveShield(st, t); } } };
// Rickety Quadjumper reprints Shadows of the Galaxy's
A.LAW_115 = A.SHD_057;
A.LAW_116 = { defeated: (st, c) => { createCredit(st, c.p); for (const q of opps(st, c)) createCredit(st, q); } };
A.LAW_117 = { blankEnemyCredits: true };
A.LAW_119 = { when: [{ ev: 'unitDefeated', if: (st, c) => c.ev.ctrl === c.p, run: (st, c) => rearrangeTop(st, c.p, 2) }] };
A.LAW_121 = { defend: (st, c) => createCredit(st, c.p) };
A.LAW_124 = { played: (st, c) => { const t = pick(st, c, 'You may defeat a non-leader unit with 4 or less remaining HP', all(st).filter(u => nonLeader(st, u) && remaining(st, u) <= 4), { may: true, hint: 'foe' }); if (t !== null) defeat(st, t); } };
A.LAW_125 = { grant: { attack: (st, c) => {
  const q = pickPlayer(st, c.p, 'Look at the top card of whose deck?', { hint: 'opp' });
  const top = P(st, q).deck[P(st, q).deck.length - 1];
  if (top === undefined) return;
  peek(st, c.p, [top]);
  if (yn(st, c.p, `${nameOf(st, top)} is on top of ${q === c.p ? 'your' : `${seatName(st, q)}'s`} deck: put it on the bottom?`)) { putOnBottom(st, top); say(st, `${seatName(st, c.p)} puts the top card of ${seatName(st, q)}'s deck on the bottom`); }
} } };
A.LAW_126 = { giveAction: (st, s, u) => (host(st, s) === u ? [{ label: 'An undamaged non-leader ground unit\'s printed HP is considered to be 1 for this phase (Adventurer Sniper Rifle)', cost: { exh: 1 }, can: st => all(st).some(x => nonLeader(st, x) && ground(st, x) && !isDamaged(st, x)), run: (st, c) => {
  const t = pick(st, c, 'Choose an undamaged non-leader ground unit: its printed HP is 1 for this phase', all(st).filter(x => nonLeader(st, x) && ground(st, x) && !isDamaged(st, x)), { hint: 'foe' });
  if (t !== null) { addFx(st, { k: 'mod', u: t, v: { printed: { h: 1 } }, until: 'phase' }); say(st, `${nameOf(st, t)}'s printed HP is 1 for this phase`); sweep(st); }
} }] : null) };
A.LAW_127 = { played: (st, c) => { const h = host(st, c.me); if (h !== undefined && isUnit(st, h)) exhaust(st, h); } };
A.LAW_128 = { stat: (st, s, u) => (host(st, s) === u ? { kw: { grit: true } } : null) };
A.LAW_129 = { costSelf: (st, u, p, o) => (o.to !== undefined && isUnit(st, o.to) && isUnique(st, o.to) ? -1 : 0) };
E('LAW_130', (st, c) => { const t = pick(st, c, 'An enemy unit can\'t deal combat damage this phase', foes(st, c), { hint: 'foe' }); if (t !== null) { addFx(st, { k: 'noDealCombat', u: t, until: 'phase' }); say(st, `${nameOf(st, t)} can't deal combat damage this phase`); } });
E('LAW_131', (st, c) => { const t = pick(st, c, 'Give a unit -2/-2 for this phase', all(st), { hint: 'foe' }); if (t !== null) stFx(st, t, -2, -2); });
E('LAW_132', (st, c) => {
  const t = pick(st, c, 'An enemy unit loses all abilities for this phase (defeated if it costs 3 or less)', foes(st, c), { hint: 'foe' });
  if (t === null) return;
  addFx(st, { k: 'noAbil', u: t, until: 'phase' }); say(st, `${nameOf(st, t)} loses all abilities for this phase`);
  if (costOfCard(st, t) <= 3) defeat(st, t);
});
E('LAW_133', (st, c) => { const t = pick(st, c, 'Defeat a non-leader unit', all(st).filter(x => nonLeader(st, x)), { hint: 'foe' }); if (t !== null && defeat(st, t)) healBase(st, c.p, 3); });
A.LAW_134 = { played: (st, c) => { if (mine(st, c).some(u => u !== c.me && hasTrait(st, u, 'Underworld'))) createCredit(st, c.p); } };
A.LAW_136 = { played: (st, c) => searchTop(st, c.p, 3, u => unitCard(st, u) && hasTrait(st, u, 'Underworld'), 1) };
A.LAW_137 = { played: (st, c) => { if (!mine(st, c).some(u => u !== c.me && hasAspect(st, u, 'Villainy'))) return; const t = pick(st, c, 'You may deal 2 damage to a ground unit', all(st).filter(x => ground(st, x)), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 2); } };
A.LAW_138 = { played: (st, c) => searchTop(st, c.p, 5, u => unitCard(st, u) && hasTrait(st, u, BH), 1) };
A.LAW_139 = { stat: (st, s, u) => (isUnit(st, u) && ctrlOf(st, u) === ctrlOf(st, s) && isLeader(st, u) ? { p: 2, h: 2 } : null) };
A.LAW_140 = { played: (st, c) => {
  const list = pickMany(st, c.p, 'Return a friendly resource to its owner\'s hand (a Credit token each)', P(st, c.p).res, 99, { hint: 'res' });
  for (const r of list) moveTo(st, r, 'hand');
  if (list.length) { say(st, `${seatName(st, c.p)} returns ${list.length} resource${list.length === 1 ? '' : 's'} to hand`); createCredit(st, c.p, list.length); }
} };
A.LAW_141 = { grant: { defeated: (st, c) => { const n = (c.ev.lki && c.ev.lki.cost) || 0; if (n) createCredit(st, pickOpp(st, c, `Targeted For Removal: which opponent creates ${n} Credit tokens?`), n); } } };
A.LAW_142 = { defeated: (st, c) => { const t = pick(st, c, 'Give an Experience token to a friendly Rebel unit', mine(st, c).filter(u => hasTrait(st, u, 'Rebel')), { hint: 'ally' }); if (t !== null) giveExp(st, t); } };
A.LAW_144 = { played: (st, c) => playFromHand(st, c.p, { filter: u => unitCard(st, u) && hasAspect(st, u, 'Heroism'), ex: 1, may: true, prompt: 'You may play a Heroism unit from your hand (it gets an Experience token)' }) };
A.LAW_145 = { played: (st, c) => searchTop(st, c.p, 5, u => unitCard(st, u) && aspectsOf(st, u).some(a => aspectInPlay(st, c.p, [a])), 1) };
A.LAW_147 = { played: (st, c) => { const n = aspectCount(st, c.p); if (n) giveExp(st, c.me, n); } };
A.LAW_148 = { played: (st, c) => { if (mayPay(st, c, 1, 'give it +1/+1 for this phase')) stFx(st, c.me, 1, 1); } };
A.LAW_149 = { noSteal: true, noEnemyDefeat: st => true };
A.LAW_150 = { trait: 'Rebel', stat: (st, s, u) => { const h = host(st, s); return h !== undefined && isUnit(st, h) && !abilLost(st, h) && u !== h && ctrlOf(st, u) === ctrlOf(st, h) && hasTrait(st, u, 'Rebel') ? { p: 2, h: 2 } : null; } };
A.LAW_151 = { played: (st, c) => { const t = pick(st, c, 'Another friendly unit gets +1/+1 for this phase', mine(st, c).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) stFx(st, t, 1, 1); } };
A.LAW_152 = { attack: (st, c) => {
  const lt = friendlyLeaders(st, c.p).flatMap(x => traitsOf(st, x));
  const t = pick(st, c, 'You may give an Experience token to another non-leader unit that shares a Trait with a friendly leader', all(st).filter(u => u !== c.me && nonLeader(st, u) && lt.some(tr => hasTrait(st, u, tr))), { may: true, hint: 'ally' });
  if (t !== null) giveExp(st, t);
} };
A.LAW_155 = { attack: (st, c) => { if (mine(st, c).some(x => ground(st, x))) createCredit(st, c.p); } };
A.LAW_156 = { anyAction: [{ label: 'Defeat a friendly Credit token: take control of this unit', cost: {}, can: (st, c) => credits(st, c.p) > 0 && ctrlOf(st, c.me) !== c.p, run: (st, c) => { defeatCredits(st, c.p, 1); takeControl(st, c.me, c.p); } }] };
A.LAW_157 = { played: (st, c) => { if (mine(st, c).some(u => canAttackU(st, u)) && yn(st, c.p, 'Target Tagger: attack with a unit (a Bounty Hunter gets +2/+0)?')) attackWith(st, c.p, { bonusFn: u => (hasTrait(st, u, BH) ? 2 : 0) }); } };
const khetanna = (st, c) => { addFx(st, { k: 'cost', p: c.p, n: -1, req: { unit: true, trait: 'Underworld' }, once: 1, until: 'phase' }); say(st, 'The next Underworld unit played this phase costs 1 less'); };
A.LAW_158 = { played: khetanna, attack: khetanna };
A.LAW_159 = { defeated: (st, c) => { if (zoneOf(st, c.me) === 'disc' && yn(st, c.p, 'Expendable Mercenary: resource it from the discard pile?')) { addResource(st, c.p, c.me); say(st, `${seatName(st, c.p)} resources Expendable Mercenary`); } } };
A.LAW_161 = { played: (st, c) => { if (friendlyDefeated(st, c.p)) createCredit(st, c.p); } };
A.LAW_163 = { attack: (st, c) => {
  const u = pickUnit(st, c.p, 'Put a unit from your discard pile on the bottom of your deck', P(st, c.p).disc.filter(x => unitCard(st, x)), { hint: 'best' });
  if (u === null) return;
  const n = data(st, u).p || 0;
  putOnBottom(st, u); say(st, `${nameOf(st, u)} goes to the bottom of ${seatName(st, c.p)}'s deck`);
  const t = pick(st, c, `Deal ${n} damage to an enemy ground unit`, foes(st, c).filter(x => ground(st, x)), { hint: 'foe' }); if (t !== null) damage(st, t, n);
} };
E('LAW_165', (st, c) => { const t = pick(st, c, 'Exhaust a friendly unit (it gets 2 Experience tokens)', mine(st, c).filter(u => !card(st, u).x), { hint: 'ally' }); if (t !== null) { exhaust(st, t); giveExp(st, t, 2); } });
E('LAW_166', (st, c) => searchTop(st, c.p, 8, u => unitCard(st, u) && ['Vigilance', 'Aggression', 'Cunning'].some(a => hasAspect(st, u, a)), 1));
E('LAW_167', (st, c) => { const n = aspectCount(st, c.p); const t = pick(st, c, `Give a unit +${n}/+${n} for this phase`, all(st), { hint: 'ally' }); if (t !== null && n) stFx(st, t, n, n); });
E('LAW_168', (st, c) => {
  const f = pick(st, c, 'Give an Experience token to a friendly unit (it then deals damage equal to its power to an enemy unit in the same arena)', mine(st, c), { hint: 'ally' });
  if (f === null) return;
  giveExp(st, f);
  if (!isUnit(st, f)) return;
  const t = pick(st, c, `${nameOf(st, f)} deals ${power(st, f)} damage to an enemy unit in its arena`, foes(st, c).filter(u => arenaOf(st, u) === arenaOf(st, f)), { hint: 'foe' });
  if (t !== null) powerHit(st, f, t);
});
GRANTS.lawPayroll = (st, c) => createCredit(st, c.p);
E('LAW_169', (st, c) => { for (const u of mine(st, c)) addFx(st, { k: 'grant', u, key: 'attack', name: 'lawPayroll', until: 'phase' }); say(st, 'For this phase, each friendly unit gains "On Attack: Create a Credit token"'); });
E('LAW_170', (st, c) => {
  const f = pick(st, c, 'Choose a friendly non-leader unit to exchange', mine(st, c).filter(x => nonLeader(st, x)), { hint: 'sac' });
  const e = pick(st, c, 'Choose an enemy non-leader unit to exchange', foes(st, c).filter(x => nonLeader(st, x)), { hint: 'foe' });
  if (f === null || e === null) return;
  const cf = costOfCard(st, f), ce = costOfCard(st, e), q = ctrlOf(st, e);
  const gotF = takeControl(st, f, q), gotE = takeControl(st, e, c.p);
  if (cf === ce) return;
  // the player who takes control of the lower-cost unit creates Credit tokens equal to the difference
  if (cf < ce && gotF) createCredit(st, q, ce - cf); else if (ce < cf && gotE) createCredit(st, c.p, cf - ce);
});
E('LAW_171', (st, c) => {
  if (zoneOf(st, c.me) === 'disc') addResource(st, c.p, c.me);
  const top = P(st, c.p).deck[P(st, c.p).deck.length - 1];
  if (top !== undefined) addResource(st, c.p, top);
  say(st, `${seatName(st, c.p)} resources Stockpile and the top card of their deck`);
});
A.LAW_173 = { attack: (st, c) => {
  const d = deckDiscard1(st, c.p);
  if (d === undefined || !hasAspect(st, d, 'Aggression')) return;
  const t = pick(st, c, 'You may deal 1 damage to a ground unit', all(st).filter(x => ground(st, x)), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 1);
} };
A.LAW_174 = { attack: (st, c) => {
  const u = pickUnit(st, c.p, 'You may put an Aggression card from your discard pile on the bottom of your deck (1 damage to each enemy base)', P(st, c.p).disc.filter(x => hasAspect(st, x, 'Aggression')), { may: true, hint: 'worst' });
  if (u === null) return;
  putOnBottom(st, u); say(st, `${nameOf(st, u)} goes to the bottom of ${seatName(st, c.p)}'s deck`);
  for (const q of opps(st, c)) damageBase(st, q, 1, { by: c.p });
} };
A.LAW_176 = { when: [{ ev: 'discarded', if: (st, c) => c.ev.from === 'deck' && c.ev.p === c.p && card(st, c.me).ur !== G(st).round && card(st, c.me).x, may: 'ready Sebulba\'s Podracer (once each round)', run: (st, c) => { card(st, c.me).ur = G(st).round; ready(st, c.me); } }] };
const persecutor = (st, c) => {
  const v = choose(st, c.p, 'Choose an arena: deal 3 damage to each unit in it', [['space', 'Space'], ['ground', 'Ground'], ['pass', 'Pass']]);
  if (v === 'spass') return;
  const ar = v.slice(1);
  for (const u of all(st).filter(x => arenaOf(st, x) === ar)) damage(st, u, 3, { defer: true });
  sweep(st);
};
A.LAW_178 = { played: persecutor, attack: persecutor };
E('LAW_179', (st, c) => { for (const u of foes(st, c).filter(x => ground(st, x))) damage(st, u, 4, { defer: true }); sweep(st); });
A.LAW_179.costSelf = (st, u, p) => -(ph(st).discarded || []).filter(x => x.p === p && x.from === 'hand').length;
A.LAW_181 = { attack: (st, c) => baseHit(st, c, 2) };
A.LAW_182 = { attack: (st, c) => { const t = pick(st, c, 'Another friendly unit gains Raid 2 for this phase', mine(st, c).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) kwFx(st, t, { raid: 2 }); } };
A.LAW_183 = { played: (st, c) => { for (const t of pickMany(st, c.p, 'Deal 1 damage to a space unit', all(st).filter(x => space(st, x)), 2, { hint: 'foe' })) damage(st, t, 1, { defer: true }); sweep(st); } };
A.LAW_184 = { attack: (st, c) => { const t = pick(st, c, 'Deal 2 damage to an enemy ground unit', foes(st, c).filter(x => ground(st, x)), { hint: 'foe' }); if (t !== null) damage(st, t, 2); baseHit(st, c, 2); } };
const benSolo = (st, c) => { const t = pick(st, c, 'Ready another friendly unit (it can\'t be attacked this phase)', mine(st, c).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) { ready(st, t); kwFx(st, t, { untargetable: true }); say(st, `${nameOf(st, t)} can't be attacked this phase`); } };
A.LAW_185 = { played: benSolo, defeated: benSolo };
A.LAW_186 = { grant: { attack: (st, c) => { const t = pick(st, c, 'You may give another unit +3/+0 for this phase', all(st).filter(u => u !== c.me), { may: true, hint: 'ally' }); if (t !== null) stFx(st, t, 3, 0); } } };
A.LAW_187 = { played: (st, c) => { for (const t of pickMany(st, c.p, 'Deal 1 damage to a ground unit', all(st).filter(x => ground(st, x)), 3, { hint: 'foe' })) damage(st, t, 1, { defer: true }); sweep(st); } };
A.LAW_189 = { defeated: (st, c) => baseHit(st, c, 2) };
const arvel = (st, c) => {
  const q = pickCredit(st, c, 'You may defeat a Credit token (1 damage to a unit or base)', { may: true });
  if (q === null) return;
  defeatCredits(st, q, 1);
  const t = pickUnitOrBase(st, c.p, 'Deal 1 damage to a unit or base', all(st), { hint: 'foe' }); if (t !== null) hitAny(st, t, 1, c.p);
};
A.LAW_191 = { played: arvel, attack: arvel };
A.LAW_192 = { attack: (st, c) => { deckDiscard1(st, c.p); } };
A.LAW_193 = { played: (st, c) => { if (mayPay(st, c, 1, 'make an opponent discard a card from their hand')) { const q = pickOpp(st, c, 'Mid Rim Sharpshooter: which opponent discards a card?'); const d = pickUnit(st, q, 'Discard a card from your hand', P(st, q).hand, { hint: 'worst' }); if (d !== null) discardFromHand(st, q, d); } } };
A.LAW_194 = { attack: (st, c) => {
  const d = discardTop(st, c.p, 3); say(st, `${seatName(st, c.p)} discards ${d.map(x => nameOf(st, x)).join(', ') || 'nothing'} from their deck`);
  const u = pickUnit(st, c.p, 'You may return an Underworld card discarded this way to your hand', d.filter(x => zoneOf(st, x) === 'disc' && hasTrait(st, x, 'Underworld')), { may: true, hint: 'best' });
  if (u !== null) { moveTo(st, u, 'hand'); say(st, `${seatName(st, c.p)} returns ${nameOf(st, u)} to their hand`); }
} };
const overcharged = (st, c) => { const it = pickUpgrade(st, c.p, 'You may defeat an upgrade attached to a space unit', all(st).filter(x => space(st, x)), { may: true, hint: 'foe' }); if (it) defeatUpgrade(st, it); };
A.LAW_195 = { played: overcharged, defeated: overcharged };
A.LAW_197 = { attack: st => { addFx(st, { k: 'noHeal', until: 'phase' }); say(st, 'Bases can\'t be healed this phase'); } };
A.LAW_198 = { played: (st, c) => { if (mayPay(st, c, 1, 'deal 2 damage to a ground unit')) { const t = pick(st, c, 'Deal 2 damage to a ground unit', all(st).filter(x => ground(st, x)), { hint: 'foe' }); if (t !== null) damage(st, t, 2); } } };
A.LAW_200 = { fromDisc: (st, u, p) => ((ph(st).discarded || []).some(x => x.u === u && x.p === p && (x.from === 'hand' || x.from === 'deck')) ? {} : null) };
A.LAW_201 = { grant: { defeated: (st, c) => { if (c.ev.lki && !c.ev.lki.x) { for (const u of foes(st, c).filter(x => ground(st, x))) damage(st, u, 2, { defer: true }); sweep(st); } } } };
E('LAW_202', (st, c) => attackWith(st, c.p, { kw: { saboteur: true }, p: opps(st, c).some(q => P(st, c.p).res.length < P(st, q).res.length) ? 2 : 0, prompt: 'Attack with a unit (it gains Saboteur)' }));
E('LAW_203', (st, c) => {
  const d = discardTop(st, c.p, 2); say(st, `${seatName(st, c.p)} discards ${d.map(x => nameOf(st, x)).join(', ') || 'nothing'} from their deck`);
  const u = pickUnit(st, c.p, 'You may return an Aggression card discarded this way to your hand', d.filter(x => zoneOf(st, x) === 'disc' && hasAspect(st, x, 'Aggression')), { may: true, hint: 'best' });
  if (u !== null) { moveTo(st, u, 'hand'); say(st, `${seatName(st, c.p)} returns ${nameOf(st, u)} to their hand`); }
});
E('LAW_204', (st, c) => { for (const q of [c.p, ...opps(st, c)]) { const d = pickUnit(st, q, 'Discard a card from your hand', P(st, q).hand, { hint: 'worst' }); if (d !== null) discardFromHand(st, q, d); } });
E('LAW_205', (st, c) => attackWith(st, c.p, { p: 2, kw: { overwhelm: true }, defeatAfter: 'base', prompt: 'Attack with a unit (+2/+0 and Overwhelm; defeated after the attack if it damaged a base)' }));
const rock = (st, c) => { const t = pick(st, c, 'Deal 1 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 1); };
E('LAW_206', rock);
A.LAW_206.onDiscard = (st, c) => { const t = pick(st, c, 'That\'s a Rock: you may deal 1 damage to a unit', all(st), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 1); };
E('LAW_207', (st, c) => {
  const t = pick(st, c, 'Deal 3 damage to a unit (5 if there are 4 or more aspects among friendly units)', all(st), { hint: 'foe' });
  if (t === null) return;
  const five = aspectCount(st, c.p) >= 4 && choose(st, c.p, 'How much damage?', [['5', 'Deal 5 damage'], ['3', 'Deal 3 damage']]) === 's5';
  damage(st, t, five ? 5 : 3);
});
E('LAW_208', (st, c) => {
  const t = pick(st, c, 'Deal 2 damage to a unit', all(st), { hint: 'foe' });
  if (t === null) return;
  const ar = arenaOf(st, t);
  damage(st, t, 2);
  const d = pickUnitOrBase(st, c.p, `Deal 2 damage to a base or another ${ar} unit`, all(st).filter(u => u !== t && arenaOf(st, u) === ar), { hint: 'foe' });
  if (d !== null) hitAny(st, d, 2, c.p);
});
A.LAW_210 = { entersReady: (st, u, p) => friendlyLeaders(st, p).concat(units(st, p)).some(x => x !== u && nameOf(st, x) === 'Jabba the Hutt') };
const printedCreature = (st, u) => (data(st, u).tr || []).includes('Creature');
A.LAW_212 = {
  traits: (st, s, u) => (isUnit(st, u) && ctrlOf(st, u) === ctrlOf(st, s) && printedCreature(st, u) ? { traits: ['Underworld'] } : null),
  traitsOut: (st, s, u) => (ownerOf(st, u) === ctrlOf(st, s) && data(st, u).t === 'unit' && printedCreature(st, u) ? { traits: ['Underworld'] } : null),
};
A.LAW_213 = { played: (st, c) => { const t = pick(st, c, 'You may deal 2 damage to an exhausted ground unit', all(st).filter(u => ground(st, u) && card(st, u).x), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 2); } };
const bobaPrice = (st, c) => { if (mayPay(st, c, 1, 'deal 3 damage to a ground unit')) { const t = pick(st, c, 'Deal 3 damage to a ground unit', all(st).filter(x => ground(st, x)), { hint: 'foe' }); if (t !== null) damage(st, t, 3); } };
A.LAW_214 = { played: bobaPrice, attack: bobaPrice };
A.LAW_215 = { when: [{ ev: 'attackEnds', if: (st, c) => c.ev.u === c.me && c.ev.survived, run: (st, c) => {
  const decks = [c.p, ...opps(st, c)].filter(q => P(st, q).deck.length);
  if (!decks.length) return;
  const q = decks.length === 1 ? decks[0] : pickPlayer(st, c.p, 'Reveal the top card of whose deck?', { hint: 'any' });
  const top = P(st, q).deck[P(st, q).deck.length - 1];
  say(st, `${seatName(st, c.p)} reveals ${nameOf(st, top)} from the top of ${seatName(st, q)}'s deck`);
  const r = pickPlayer(st, c.p, `Choose a player: they may play ${nameOf(st, top)} for free (the other player then creates ${costOfCard(st, top)} Credit tokens)`, { hint: 'any' });
  // "a different player creates Credit tokens": with two, the other one; with more, the card's player chooses which
  const diff = () => (G(st).P.length === 2 ? other(st, r) : Number(choose(st, c.p, 'Vermillion: which other player creates the Credit tokens?', players(st).filter(x => x !== r).map(x => [`p${x}`, x === c.p ? 'You' : seatName(st, x)])).slice(2)));
  if (!canPlay(st, r, top, { free: true }) || !yn(st, r, `Play ${nameOf(st, top)} for free (${G(st).P.length === 2 ? seatName(st, other(st, r)) : 'a different player'} then creates ${costOfCard(st, top)} Credit tokens)?`)) return;
  const n = costOfCard(st, top);
  playCard(st, r, top, { free: true });
  if (n) createCredit(st, diff(), n);
} }] };
A.LAW_216 = { attack: (st, c) => {
  const q = pickOpp(st, c, 'Jabba\'s Rancor: which opponent chooses a ground unit they control?');
  const t = pickUnit(st, q, 'Choose a ground unit you control (your opponent may deal 7 damage to it)', units(st, q).filter(x => ground(st, x)), { hint: 'sac' });
  if (t !== null && yn(st, c.p, `Deal 7 damage to ${nameOf(st, t)}?`)) damage(st, t, 7);
} };
E('LAW_217', (st, c) => {
  const t = pick(st, c, 'Exhaust an enemy unit (then look at its controller\'s hand and discard a card sharing an aspect with it)', foes(st, c).filter(u => !card(st, u).x), { hint: 'foe' });
  if (t === null) return;
  exhaust(st, t);
  const q = ctrlOf(st, t), asp = aspectsOf(st, t);
  peek(st, c.p, P(st, q).hand);
  const d = pickUnit(st, c.p, 'Discard a card from that hand that shares an aspect with that unit', P(st, q).hand.filter(x => aspectsOf(st, x).some(a => asp.includes(a))), { hint: 'best' });
  if (d !== null) discardFromHand(st, q, d);
});
A.LAW_219 = { stat: (st, s, u) => { const a = atkNow(st); return u === s && a && a.u === s && firstAttack(st, s) ? { kw: { first: true } } : null; } };
A.LAW_221 = { attack: (st, c) => { takeCredit(st, pickOpp(st, c, 'Lieutenant Gorn: take a Credit token of which opponent?', { hint: 'foe', filter: q => credits(st, q) > 0 }), c.p); } };
A.LAW_223 = { entersReady: (st, u, p) => units(st, p).some(x => !isUnique(st, x)) };
const liberty = (st, c) => {
  const t = pick(st, c, 'Exhaust an enemy unit and return its upgrades that cost 4 or less to their owners\' hands', foes(st, c), { hint: 'foe' });
  if (t === null) return;
  exhaust(st, t);
  for (const up of card(st, t).att.slice()) if (costOfCard(st, up) <= 4) { detach(st, up, 'hand'); say(st, `${nameOf(st, up)} returns to its owner's hand`); }
  if (card(st, t).sh || card(st, t).ex) { card(st, t).sh = 0; card(st, t).ex = 0; say(st, `The tokens on ${nameOf(st, t)} are removed`); }
  sweep(st);
};
A.LAW_224 = { played: liberty, attack: liberty };
A.LAW_225 = { grant: { attack: (st, c) => { const d = deckDiscard1(st, c.p); if (d !== undefined && costOfCard(st, d) % 2 === 1) createCredit(st, c.p); } } };
E('LAW_226', (st, c) => {
  const f = pick(st, c, 'Exhaust a friendly unit (then an enemy unit in its arena for each different aspect it has)', mine(st, c).filter(u => !card(st, u).x), { hint: 'ally' });
  if (f === null) return;
  exhaust(st, f);
  const n = new Set(aspectsOf(st, f)).size, cands = foes(st, c).filter(u => arenaOf(st, u) === arenaOf(st, f));
  for (const t of pickMany(st, c.p, 'Exhaust an enemy unit in the same arena', cands, Math.min(n, cands.length), { min: Math.min(n, cands.length), hint: 'foe' })) exhaust(st, t);
});
A.LAW_227 = { played: (st, c) => { if (mayPay(st, c, 1, 'give it a Shield token')) giveShield(st, c.me); } };
A.LAW_228 = { attack: (st, c) => { if (!firstAttack(st, c.me)) return; const t = pick(st, c, 'You may give a unit -2/-0 for this phase', all(st), { may: true, hint: 'foe' }); if (t !== null) stFx(st, t, -2, 0); } };
A.LAW_229 = {
  costMod: (st, s, p, u) => (ctrlOf(st, s) === p && hasTrait(st, u, 'Gambit') && !ph(st).played[p].some(x => x !== u && hasTrait(st, x, 'Gambit')) ? -1 : 0),
  played: (st, c) => searchTop(st, c.p, 8, u => hasTrait(st, u, 'Gambit'), 1),
};
A.LAW_231 = { played: (st, c) => { const o = (c.ev && c.ev.o) || {}; if (!o.resPaid) giveExp(st, c.me); } };
A.LAW_232 = { played: (st, c) => createCredit(st, c.p) };
A.LAW_233 = {
  played: (st, c) => { if (isUnit(st, c.me) && yn(st, c.p, 'Galen Erso: have your opponent take control of him?')) giveAway(st, c, c.me); },
  stat: (st, s, u) => (isUnit(st, u) && ctrlOf(st, u) !== ctrlOf(st, s) ? { kw: { raid: 1, saboteur: true } } : null),
};
A.LAW_235 = { action: [{ label: 'Create a Credit token', cost: { exh: 1 }, run: (st, c) => createCredit(st, c.p) }] };
const bix = (st, c) => { const d = pickUnit(st, c.p, 'You may discard a card from your hand (create a Credit token)', P(st, c.p).hand, { may: true, hint: 'worst' }); if (d !== null) { discardFromHand(st, c.p, d); createCredit(st, c.p); } };
A.LAW_236 = { played: bix, attack: bix };
const quiGon = (st, c) => {
  const top = topCards(st, c.p, 3);
  if (!top.length) return;
  peek(st, c.p, top);
  const d = pickUnit(st, c.p, 'You may discard 1 of the top 3 cards of your deck', top, { may: true, hint: 'worst' });
  if (d !== null) { const deck = P(st, c.p).deck; deck.splice(deck.indexOf(d), 1); deck.push(d); discardTop(st, c.p, 1); say(st, `${seatName(st, c.p)} discards ${nameOf(st, d)} from their deck`); }
  let rest = top.filter(u => u !== d && zoneOf(st, u) === 'deck');
  // put the rest back on top in any order: the first chosen ends up on top
  const order = [];
  while (rest.length > 1) { const u = pickUnit(st, c.p, `Which card goes on top next (${order.length + 1} of ${order.length + rest.length})?`, rest, { hint: 'best' }); order.push(u); rest = rest.filter(x => x !== u); }
  order.push(...rest);
  for (const u of order.slice().reverse()) moveTo(st, u, 'deck');
};
A.LAW_237 = { played: quiGon, attack: quiGon };
A.LAW_238 = { attack: (st, c) => { const u = pickUnit(st, c.p, 'You may put a card from your discard pile on the bottom of your deck (create a Credit token)', P(st, c.p).disc, { may: true, hint: 'worst' }); if (u !== null) { putOnBottom(st, u); createCredit(st, c.p); } } };
A.LAW_240 = { played: (st, c) => { const t = pick(st, c, 'You may return another friendly non-leader unit to its owner\'s hand', mine(st, c).filter(u => u !== c.me && nonLeader(st, u)), { may: true, hint: 'ally' }); if (t !== null) bounce(st, t); } };
A.LAW_241 = { played: (st, c) => { const t = pick(st, c, 'You may return a non-leader unit to its owner\'s hand', all(st).filter(x => nonLeader(st, x)), { may: true, hint: 'foe' }); if (t !== null) bounce(st, t); } };
E('LAW_242', (st, c) => {
  const top = P(st, c.p).deck[P(st, c.p).deck.length - 1];
  if (top === undefined) return;
  peek(st, c.p, [top]);
  const opts = [['leave', 'Leave it on top of your deck'], ['disc', 'Discard it']];
  if (canPlay(st, c.p, top, { reduce: 1 })) opts.unshift(['play', 'Play it (it costs 1 less)']);
  const v = choose(st, c.p, `Improvise: the top card of your deck is ${nameOf(st, top)}`, opts);
  if (v === 'splay') playCard(st, c.p, top, { reduce: 1 });
  else if (v === 'sdisc') { discardTop(st, c.p, 1); say(st, `${seatName(st, c.p)} discards ${nameOf(st, top)} from their deck`); }
});
E('LAW_243', (st, c) => { const n = nameACard(st, c, 'Name a card: cards with that name can\'t be played this phase'); addFx(st, { k: 'noPlayName', name: n, until: 'phase' }); say(st, `${seatName(st, c.p)} names ${n}: it can't be played this phase`); });
E('LAW_244', (st, c) => createCredit(st, c.p));
REG.delayed.lawSalvaged = (st, f) => { if (card(st, f.u).on >= 0) upgradeDefeated(st, f.u); };
E('LAW_245', (st, c) => {
  const u = pickUnit(st, c.p, 'Play an Item upgrade from your discard pile (it costs 3 less; defeated at the start of the next regroup phase)', P(st, c.p).disc.filter(x => data(st, x).t === 'upgrade' && hasTrait(st, x, 'Item') && canPlay(st, c.p, x, { reduce: 3 })), { hint: 'best' });
  if (u === null) return;
  playCard(st, c.p, u, { reduce: 3 });
  if (card(st, u).on >= 0) addFx(st, { k: 'atRegroup', name: 'lawSalvaged', p: c.p, u });
});
E('LAW_246', (st, c) => { const t = pick(st, c, 'Return a non-leader unit that costs 3 or less to its owner\'s hand', all(st).filter(u => nonLeader(st, u) && costOfCard(st, u) <= 3), { hint: 'foe' }); if (t !== null) bounce(st, t); });
E('LAW_247', (st, c) => { createCredit(st, c.p); const n = credits(st, c.p); const t = pick(st, c, `You may deal ${n} damage to a unit`, all(st), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, n); });
E('LAW_248', (st, c) => createCredit(st, c.p, 3));
A.LAW_249 = { played: (st, c) => { const t = pick(st, c, 'Give an Experience token to another friendly Underworld unit', mine(st, c).filter(u => u !== c.me && hasTrait(st, u, 'Underworld')), { hint: 'ally' }); if (t !== null) giveExp(st, t); } };
A.LAW_252 = { when: [{ ev: 'attackEnds', if: (st, c) => c.ev.u === c.me && c.ev.defeated, run: (st, c) => createCredit(st, c.p) }] };
E('LAW_256', (st, c) => {
  const list = pickMany(st, c.p, 'Use the When Played abilities of a friendly Spectre unit', mine(st, c).filter(u => hasTrait(st, u, 'Spectre') && selfItems(st, u, 'played', {}).length), 99, { hint: 'ally' });
  for (const u of list) for (const it of selfItems(st, u, 'played', {})) if (isUnit(st, u)) as(st, it.src, it.seat, it.run);
});
A.LAW_257 = { played: (st, c) => { if (mayPay(st, c, 1, 'give an Experience token to another unit')) { const t = pick(st, c, 'Give an Experience token to another unit', all(st).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) giveExp(st, t); } } };
A.LAW_258 = { attack: (st, c) => { if (mayPay(st, c, 2, 'create a Credit token')) createCredit(st, c.p); } };
// Street Gang Recruiter reprints Shadows of the Galaxy's
A.LAW_261 = A.SHD_260;
A.LAW_262 = { played: (st, c) => createCredit(st, c.p) };
E('LAW_264', (st, c) => playFromHand(st, c.p, { upgrades: true, noPenalty: true, prompt: 'Play a card from your hand, ignoring its aspect penalties' }));
