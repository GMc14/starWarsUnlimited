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
 *   (printedFor, { k: 'printed' }), cards discarded from a deck triggering ('discarded' with from 'deck', onDiscard),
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
  leadersHome, opponents, players,
} from './core.js';
import { attackWith, canAttack, playCard, canPlay, canPay, pay, playedAs } from './rules.js';
import {
  A, E, opp, foes, mine, all, stFx, kwFx, pick, nonLeader, ground, atkNow, peek, pickUnitOrBase, hitAny, searchTop, bottomRandom,
  playFromHand, pickUpgrade, rearrangeTop, nameACard, canAttackU, host, opps, pickOpp, defender,
} from './cards.js';
/** "Choose 2 players": both with two; with more, the card's player picks two different players. */
function twoPlayers(c) {
  if (G().p.length === 2) return [c.p, opp(c)];
  const out = [];
  for (let k = 0; k < 2; k++) out.push(Number(choose(c.p, `Choose a player (${k + 1} of 2)`, players().filter(q => !out.includes(q)).map(q => [`p${q}`, q === c.p ? 'You' : seatName(q)])).slice(2)));
  return out;
}

const space = u => arenaOf(u) === 'space';
const unitCard = u => data(u).t === 'unit';
const BH = 'Bounty Hunter';
const VCAC = ['Vigilance', 'Command', 'Aggression', 'Cunning'];
const ASPECTS = ['Vigilance', 'Command', 'Aggression', 'Cunning', 'Villainy', 'Heroism'];
/** "You may pay N. If you do, …": asks only when p can pay (resources or Credit tokens). */
const mayPay = (c, n, what) => { if (!canPay(c.p, n) || !yn(c.p, `${nameOf(c.me)}: pay ${n} to ${what}?`, { src: c.me })) return false; pay(c.p, n, { what: nameOf(c.me) }); return true; };
/** How many different aspects among the units p controls. */
const aspectCount = p => new Set(units(p).flatMap(aspectsOf)).size;
/** "If you control a [one of these aspects] unit" (not counting `not`). */
const aspectInPlay = (p, list, not) => units(p).some(u => u !== not && list.some(a => hasAspect(u, a)));
/** "If no other units have attacked this phase" (u is attacking now). */
const firstAttack = u => ph().attacks.every(a => a.u === u);
const friendlyRebelDefeated = p => ph().defeated.some(x => x.ctrl === p && (x.tr || []).some(t => /^rebel$/i.test(t)));
const friendlyDefeated = p => ph().defeated.some(x => x.ctrl === p);
/** p's leaders: the one in their base zone and any deployed as units. */
const friendlyLeaders = p => [...leadersHome(p),...units(p).filter(isLeader)];
const isBH = tr => (tr || []).some(t => /^bounty hunter$/i.test(t));
/** One of a player's Credit tokens: whose (either player's, or o.whose only); returns the seat or null. */
function pickCredit(c, prompt, o = {}) {
  const opts = (o.whose !== undefined ? [o.whose] : [c.p, ...opps(c)]).filter(q => credits(q) > 0)
    .map(q => [String(q), q === c.p ? `One of your Credit tokens (you have ${credits(q)})` : `One of ${seatName(q)}'s Credit tokens (${credits(q)})`]);
  if (!opts.length) return null;
  const v = choose(c.p, prompt, opts, { may: !!o.may });
  return v === null ? null : Number(v.slice(1));
}
/**
 * The tokens p controls (Forceteki WildcardCardType.Token: token units, Shield and Experience tokens on p's units, Credit
 * tokens, the Force token), as options whose go() defeats that token.
 */
function friendlyTokens(p) {
  const out = [];
  for (const u of units(p)) {
    if (isToken(u)) out.push({ v: `c${u}`, u, label: nameOf(u), go: () => defeat(u) });
    if (card(u).sh) out.push({ v: `sh${u}`, u, label: `A Shield token on ${nameOf(u)}`, go: () => defeatUpgrade({ k: 'sh', u }) });
    if (card(u).ex) out.push({ v: `ex${u}`, u, label: `An Experience token on ${nameOf(u)}`, go: () => defeatUpgrade({ k: 'ex', u }) });
  }
  if (credits(p)) out.push({ v: 'cr', label: `A Credit token (you have ${credits(p)})`, go: () => defeatCredits(p, 1) });
  if (forceWith(p)) out.push({ v: 'force', label: 'Your Force token', go: () => { G().force[p] = 0; say(`${seatName(p)}'s Force token is defeated`); } });
  return out;
}
/** p defeats one friendly token of their choice (o.may: or none); returns whether one was. */
function defeatToken(p, prompt, o = {}) {
  const opts = friendlyTokens(p);
  const v = ask1(p, prompt, opts.map(({ v, u, label }) => ({ v, u, label })), { may: !!o.may, hint: 'sac' });
  if (v === null) return false;
  opts.find(x => x.v === v).go();
  sweep();
  return true;
}
/** Choose an aspect (of the six). */
const pickAspect = (p, prompt) => choose(p, prompt, ASPECTS.map(a => [a, a])).slice(1);
/** Deal damage equal to unit f's power to t (f deals it). */
const powerHit = (f, t) => { if (isUnit(f) && isUnit(t)) damage(t, power(f), { src: f }); };
/** An opponent takes control of u (a friendly unit); true if they did. */
const giveAway = (c, u) => isUnit(u) && takeControl(u, pickOpp(c, `Which opponent takes control of ${nameOf(u)}?`));

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
/** Saw Gerrera: attack with a unit, +2/+0 and Overwhelm for the attack; after completing it, defeat it. */
const sawAttack = (c, filter) => attackWith(c.p, { filter, p: 2, kw: { overwhelm: true }, defeatAfter: true, prompt: 'Attack with a unit (+2/+0 and Overwhelm; it is defeated after the attack)' });
A.LAW_001 = {
  lead: { action: [{ label: 'Attack with a unit (+2/+0, Overwhelm), then defeat it', cost: { exh: 1 }, can: c => mine(c).some(u => canAttackU(u)), run: c => sawAttack(c) }] },
  unit: { when: [{ ev: 'attackEnds', if: c => c.ev.u === c.me && c.ev.survived && mine(c).some(u => u !== c.me && canAttackU(u)), may: 'attack with another unit (+2/+0, Overwhelm; it is defeated after the attack)', run: c => sawAttack(c, u => u !== c.me) }] },
};
A.LAW_002 = {
  lead: { action: [{ label: 'An opponent takes control of a friendly unit: create a Credit token', cost: { exh: 1 }, can: c => mine(c).length > 0, run: c => {
    const t = pick(c, 'Choose a friendly unit: your opponent takes control of it', mine(c), { hint: 'sac' });
    if (t !== null && giveAway(c, t)) createCredit(c.p);
  } }] },
  unit: { deployed: c => {
    const list = pickMany(c.p, 'Defeat a unit you own but don\'t control (a Credit token and a card for each)', foes(c).filter(u => ownerOf(u) === c.p), 99, { hint: 'own' });
    let k = 0; for (const u of list) if (defeat(u)) k++;
    if (k) { createCredit(c.p, k); draw(c.p, k); }
  } },
};
const kallusPlay = c => playFromHand(c.p, { upgrades: true, noPenalty: true, may: true, prompt: 'Play a card from your hand, ignoring its aspect penalties' });
A.LAW_003 = {
  lead: { action: [{ label: 'Play a card from your hand, ignoring its aspect penalties', cost: { res: 1, exh: 1 }, can: c => P(c.p).hand.length > 0, run: kallusPlay }] },
  unit: {
    action: [{ label: 'Play a card from your hand, ignoring its aspect penalties', cost: { res: 1 }, can: c => P(c.p).hand.length > 0, run: kallusPlay }],
    when: [{ ev: 'played', if: c => c.ev.p === c.p && hasAspect(c.ev.u, 'Heroism'), run: c => healBase(c.p, 2) }],
  },
};
A.LAW_004 = {
  lead: { action: [{ label: 'Defeat a non-leader unit with 1 or less remaining HP', cost: { exh: 1 }, can: () => all().some(u => nonLeader(u) && remaining(u) <= 1), run: c => { const t = pick(c, 'Defeat a non-leader unit with 1 or less remaining HP', all().filter(u => nonLeader(u) && remaining(u) <= 1), { hint: 'foe' }); if (t !== null) defeat(t); } }] },
  unit: { deployed: c => { const t = pick(c, 'You may defeat a non-leader unit with 5 or less remaining HP', all().filter(u => nonLeader(u) && remaining(u) <= 5), { may: true, hint: 'foe' }); if (t !== null) defeat(t); } },
};
const jynSearch = c => { if (friendlyRebelDefeated(c.p)) searchTop(c.p, 3, () => true, 1); else say('No friendly Rebel unit was defeated this phase'); };
A.LAW_005 = {
  lead: { action: [{ label: 'If a friendly Rebel unit was defeated this phase, search the top 3 cards of your deck for a card', cost: { res: 1, exh: 1 }, run: jynSearch }] },
  unit: { attack: jynSearch },
};
A.LAW_006 = {
  lead: { action: [{ label: 'Give an Experience token to a unit; an opponent creates a Credit token', cost: { exh: 1 }, run: c => { const t = pick(c, 'Give an Experience token to a unit', all(), { hint: 'ally' }); if (t !== null) giveExp(t); createCredit(pickOpp(c, 'Vel Sartha: which opponent creates a Credit token?')); } }] },
  unit: { attack: c => { const t = pick(c, 'You may give an Experience token to a unit (an opponent then creates a Credit token)', all(), { may: true, hint: 'ally' }); if (t === null) return; giveExp(t); createCredit(pickOpp(c, 'Vel Sartha: which opponent creates a Credit token?')); } },
};
const bobaIf = c => c.ev.p === c.p && isBH(c.ev.tr) && c.ev.defeated;
A.LAW_007 = {
  lead: { when: [{ ev: 'attackEnds', if: c => bobaIf(c) && !card(c.me).x, may: 'exhaust Boba Fett to create a Credit token', run: c => { exhaust(c.me); createCredit(c.p); } }] },
  unit: { when: [{ ev: 'attackEnds', if: bobaIf, run: c => createCredit(c.p) }] },
};
A.LAW_008 = {
  lead: { action: [{ label: 'Create a Credit token', cost: { exh: 1, defeatFriendly: 1 }, run: c => createCredit(c.p) }] },
  unit: { deployed: c => {
    const f = pick(c, 'Choose another friendly unit: it deals damage equal to its power to an enemy unit', mine(c).filter(u => u !== c.me), { hint: 'ally' });
    if (f === null) return;
    const t = pick(c, `${nameOf(f)} deals ${power(f)} damage to an enemy unit`, foes(c), { hint: 'foe' });
    if (t !== null) powerHit(f, t);
  } },
};
const heraLaw = (s, p, u, o) => ctrlOf(s) === p && units(p).length >= 2 && playedAs(u, o) === 'unit' && hasAspect(u, 'Heroism');
A.LAW_009 = { lead: { noPenalty: heraLaw }, unit: { noPenalty: heraLaw } };
A.LAW_010 = {
  lead: { action: [{ label: 'For this phase, give a unit +1/+1 for each different aspect it has', cost: { res: 2, exh: 1 }, run: c => { const t = pick(c, 'Give a unit +1/+1 for each different aspect it has', all(), { hint: 'ally' }); if (t !== null) { const n = new Set(aspectsOf(t)).size; if (n) stFx(t, n, n); } } }] },
  unit: { deployed: c => { const n = aspectCount(c.p); const t = pick(c, `Give ${n} Experience token${n === 1 ? '' : 's'} to a unit`, all(), { hint: 'ally' }); if (t !== null && n) giveExp(t, n); } },
};
const vaderHit = (c, n) => { const t = pickUnitOrBase(c.p, `Deal ${n} damage to a unit or base`, all(), { hint: 'foe' }); if (t !== null) hitAny(t, n, c.p); };
A.LAW_011 = {
  lead: { action: [{ label: 'Deal 1 damage to a unit or base', cost: { exh: 1, discard: 1 }, run: c => vaderHit(c, 1) }] },
  unit: { attack: c => {
    const list = pickMany(c.p, 'Discard any number of cards from your hand (that much damage to a unit or base)', P(c.p).hand, 99, { hint: 'worst' });
    for (const u of list) discardFromHand(c.p, u);
    if (list.length) vaderHit(c, list.length);
  } },
};
const deckDiscard1 = p => { const [d] = discardTop(p, 1); if (d !== undefined) say(`${seatName(p)} discards ${nameOf(d)} from their deck`); return d; };
A.LAW_012 = {
  lead: { action: [{ label: 'Discard a card from your deck: a friendly unit gains Raid 1 for this phase', cost: { exh: 1 }, can: c => P(c.p).deck.length > 0, run: c => {
    deckDiscard1(c.p);
    const t = pick(c, 'A friendly unit gains Raid 1 for this phase', mine(c), { hint: 'ally' }); if (t !== null) kwFx(t, { raid: 1 });
  } }] },
  unit: { attack: c => { deckDiscard1(c.p); } },
};
/** Defeat one of p's resources (their choice); true if one was. */
const defeatResource = (p, may) => { const r = pickUnit(p, 'Defeat a friendly resource', P(p).res, { may, hint: 'res' }); if (r === null) return false; moveTo(r, 'disc'); say(`${seatName(p)} defeats a resource (${nameOf(r)})`); return true; };
const chewie = c => { createCredit(c.p); const t = pick(c, 'Deal 2 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 2); };
A.LAW_013 = {
  lead: {
    deployIf: () => true, epicCost: { res: 4 },
    action: [{ label: 'Defeat a friendly resource: deal 2 damage to a unit and create a Credit token', cost: { res: 1, exh: 1 }, can: c => P(c.p).res.length > 0, run: c => { if (defeatResource(c.p, false)) chewie(c); } }],
  },
  unit: { attack: c => { if (P(c.p).res.length && defeatResource(c.p, true)) chewie(c); } },
};
A.LAW_014 = {
  lead: { againOA: (s, p, u) => !card(s).x && canPay(p, 2) && yn(p, `Enfys Nest: pay 2 and exhaust her to use ${nameOf(u)}'s On Attack ability again?`, { src: s }) && (exhaust(s), pay(p, 2, { what: 'Enfys Nest' }), true) },
  unit: { againOA: (s, p, u) => card(s).oa !== G().round && yn(p, `Enfys Nest: use ${nameOf(u)}'s On Attack ability again (once each round)?`, { src: s }) && (card(s).oa = G().round, true) },
};
A.LAW_015 = {
  lead: { action: [{ label: 'Return a friendly Underworld unit to its owner\'s hand: create a Credit token', cost: { res: 1, exh: 1 }, can: c => mine(c).some(u => nonLeader(u) && hasTrait(u, 'Underworld')), run: c => {
    const t = pick(c, 'Return a friendly Underworld unit to its owner\'s hand', mine(c).filter(u => nonLeader(u) && hasTrait(u, 'Underworld')), { hint: 'sac' });
    if (t !== null && bounce(t)) createCredit(c.p);
  } }] },
  unit: { action: [{ label: 'Play an Underworld unit from your hand (Ambush for this phase if you used a Credit token)', cost: {}, can: c => P(c.p).hand.some(u => unitCard(u) && hasTrait(u, 'Underworld') && canPlay(c.p, u)), run: c => playFromHand(c.p, { filter: u => unitCard(u) && hasTrait(u, 'Underworld'), creditFx: [{ k: 'kw', kw: { ambush: true }, until: 'phase' }], prompt: 'Play an Underworld unit from your hand' }) }] },
};
const client = c => { if (!tokensMadeThisPhase(c.p)) { say('You created no token this phase'); return; } const t = pick(c, 'Exhaust an enemy unit', foes(c), { hint: 'foe' }); if (t !== null) exhaust(t); };
A.LAW_016 = {
  lead: { action: [{ label: 'If you created a token this phase, exhaust an enemy unit', cost: { exh: 1 }, run: client }] },
  unit: { attack: client },
};
A.LAW_017 = {
  lead: { action: [{ label: 'Defeat a friendly token: deal 1 damage to a unit', cost: { exh: 1 }, can: c => friendlyTokens(c.p).length > 0, run: c => {
    if (!defeatToken(c.p, 'Defeat a friendly token')) return;
    const t = pick(c, 'Deal 1 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 1);
  } }] },
  unit: { attack: c => {
    let k = 0;
    while (friendlyTokens(c.p).length && defeatToken(c.p, `Defeat any number of friendly tokens (${k} so far)`, { may: true })) k++;
    if (!k) return;
    const t = pick(c, `Deal ${k} damage to a unit`, all(), { hint: 'foe' }); if (t !== null) damage(t, k);
  } },
};
A.LAW_018 = {
  lead: { action: [{ label: 'Choose an aspect, then discard a card from a deck: a Credit token if it has that aspect', cost: { res: 1, exh: 1 }, run: c => {
    const a = pickAspect(c.p, 'Choose an aspect');
    say(`${seatName(c.p)} chooses ${a}`);
    const q = pickPlayer(c.p, 'Discard the top card of whose deck?', { hint: 'any' });
    const [d] = discardTop(q, 1);
    if (d === undefined) return;
    say(`${nameOf(d)} is discarded from ${seatName(q)}'s deck`);
    if (hasAspect(d, a)) createCredit(c.p);
  } }] },
  unit: { deployed: c => { if (credits(c.p) && yn(c.p, 'Defeat a friendly Credit token to create 3 Credit tokens?')) { defeatCredits(c.p, 1); createCredit(c.p, 3); } } },
};

// ---------------------------------------------------------------------------------------------
// Bases
// ---------------------------------------------------------------------------------------------
A.LAW_019 = { epic: { can: c => friendlyTokens(c.p).length > 0, run: c => {
  if (!defeatToken(c.p, 'Defeat a friendly token')) return;
  const v = choose(c.p, 'Choose one', [['exp', 'Give an Experience token to a unit'], ['sh', 'Give a Shield token to a unit'], ['cr', 'Create a Credit token']]);
  if (v === 'scr') { createCredit(c.p); return; }
  const t = pick(c, v === 'sexp' ? 'Give an Experience token to a unit' : 'Give a Shield token to a unit', all(), { hint: 'ally' });
  if (t !== null) { if (v === 'sexp') giveExp(t); else giveShield(t); }
} } };
/** "Play a card from your hand, ignoring 1 of its Vigilance, Command, Aggression, or Cunning aspect penalties" (Forceteki LAWCommonBase). */
const lawBase = { epic: {
  can: c => P(c.p).hand.some(u => canPlay(c.p, u, { ignoreOne: VCAC })),
  run: c => playFromHand(c.p, { upgrades: true, ignoreOne: VCAC, prompt: 'Play a card from your hand, ignoring 1 of its Vigilance, Command, Aggression or Cunning aspect penalties' }),
} };
for (const id of ['LAW_020', 'LAW_021', 'LAW_022', 'LAW_024', 'LAW_025', 'LAW_027', 'LAW_028', 'LAW_030']) A[id] = lawBase;
A.LAW_023 = { epic: { can: c => P(c.p).hand.some(unitCard), run: c => {
  const u = pickUnit(c.p, 'Discard a unit from your hand', P(c.p).hand.filter(unitCard), { hint: 'worst' });
  if (u === null) return;
  discardFromHand(c.p, u);
  const got = searchTop(c.p, P(c.p).deck.length, x => nameOf(x) === 'The Sarlacc of Carkoon', 1);
  if (!got.length) say('No The Sarlacc of Carkoon in the deck');
} } };
A.LAW_026 = { epic: c => {
  const d = discardTop(c.p, 3); say(`${seatName(c.p)} discards ${d.map(nameOf).join(', ') || 'nothing'} from their deck`);
  const back = pickUnit(c.p, 'You may return a card discarded this way to the top of your deck', d.filter(u => card(u).z === 'disc'), { may: true, hint: 'best' });
  if (back !== null) { moveTo(back, 'deck'); say(`${nameOf(back)} goes back on top of the deck`); }
} };
A.LAW_029 = { epic: { cost: { res: 1 }, can: c => P(c.p).res.length > 0, run: c => {
  const r = pickUnit(c.p, 'Return a friendly resource to its owner\'s hand', P(c.p).res, { hint: 'res' });
  if (r === null) return;
  moveTo(r, 'hand'); say(`${seatName(c.p)} returns a resource to its owner's hand`);
  const top = P(c.p).deck[P(c.p).deck.length - 1];
  if (top !== undefined) { addResource(c.p, top); say(`${seatName(c.p)} resources the top card of their deck`); }
} } };

// ---------------------------------------------------------------------------------------------
// Units, upgrades and events, in card-number order
// ---------------------------------------------------------------------------------------------
A.LAW_031 = { attack: c => {
  const t = pick(c, 'Give a unit +1/+1 for this phase', all(), { hint: 'ally' }); if (t !== null) stFx(t, 1, 1);
  const d = pick(c, 'You may give a unit -1/-1 for this phase', all(), { may: true, hint: 'foe' }); if (d !== null) stFx(d, -1, -1);
} };
A.LAW_032 = { attack: c => { if (!credits(c.p)) return; const k = num(c.p, 'Defeat how many friendly Credit tokens (an Experience token each)?', 0, credits(c.p)); if (k) { defeatCredits(c.p, k); giveExp(c.me, k); } } };
A.LAW_033 = { when: [{ ev: 'attackEnds', if: c => c.ev.u === c.me && c.ev.survived && all().some(u => power(u) < power(c.me)), run: c => { const t = pick(c, `You may defeat a unit with less than ${power(c.me)} power`, all().filter(u => power(u) < power(c.me)), { may: true, hint: 'foe' }); if (t !== null) defeat(t); } }] };
A.LAW_034 = { when: [{ ev: 'attackEnds', if: c => c.ev.u === c.me && c.ev.defeated, run: c => { giveExp(c.me); heal(c.me, 3); } }] };
A.LAW_035 = { played: c => { const n = aspectInPlay(c.p, ['Aggression', 'Cunning']) ? 4 : 2; const t = pick(c, `You may heal ${n} damage from a unit`, all(), { may: true, hint: 'heal' }); if (t !== null) heal(t, n); } };
A.LAW_036 = { printedFor: (s, u) => (u !== s && isUnit(u) && ctrlOf(u) === ctrlOf(s) && units(ctrlOf(s)).length >= 7 ? { p: 7, h: 7 } : null) };
A.LAW_037 = { attack: c => giveExp(c.me) };
A.LAW_039 = { played: c => {
  const v = choose(c.p, 'Give this unit a Shield token or an Experience token', [['sh', 'A Shield token'], ['ex', 'An Experience token']]);
  if (v === 'ssh') giveShield(c.me); else giveExp(c.me);
  const n = isUnit(c.me) ? power(c.me) : (data(c.me).p || 0);
  const t = pick(c, `Latts Razzi deals ${n} damage to an enemy ground unit`, foes(c).filter(ground), { hint: 'foe' });
  if (t !== null) damage(t, n, { src: c.me });
} };
A.LAW_040 = { played: c => {
  const q = pickCredit(c, 'You may defeat a Credit token (an Experience token to this unit and another friendly unit)', { may: true });
  if (q === null) return;
  defeatCredits(q, 1); giveExp(c.me);
  const t = pick(c, 'Give an Experience token to another friendly unit', mine(c).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) giveExp(t);
} };
E('LAW_041', c => {
  const t = pick(c, 'Choose a friendly unit: +2/+2 for this phase', mine(c), { hint: 'ally' });
  if (t === null) return;
  stFx(t, 2, 2);
  if (!isUnit(t)) return;
  const d = pick(c, `You may defeat a non-leader unit with ${power(t)} or less power`, all().filter(u => nonLeader(u) && power(u) <= power(t)), { may: true, hint: 'foe' });
  if (d !== null) defeat(d);
});
E('LAW_043', c => { const t = pick(c, 'Ready a unit and give a Shield token to it', all(), { hint: 'ally' }); if (t !== null) { ready(t); giveShield(t); } });
E('LAW_044', c => {
  const before = ph().defeated.length;
  defeatAll(all());
  for (const q of opps(c)) { const n = ph().defeated.slice(before).filter(x => x.ctrl === q).length; if (n) damageBase(q, n, { by: c.p }); }
});
A.LAW_045 = { played: c => { const n = aspectInPlay(c.p, ['Command', 'Cunning']) ? 5 : 3; const t = pick(c, `You may deal ${n} damage to a ground unit`, all().filter(ground), { may: true, hint: 'foe' }); if (t !== null) damage(t, n); } };
A.LAW_046 = { when: [{ ev: 'attackEnds', if: c => c.ev.u === c.me && c.ev.toBase > 0, run: c => { const t = pick(c, 'You may heal 4 damage from another unit', all().filter(u => u !== c.me), { may: true, hint: 'heal' }); if (t !== null) heal(t, 4); } }] };
A.LAW_047 = { when: [{ ev: 'unitHealed', if: c => c.ev.u === c.me, run: c => { const t = pick(c, `You may deal ${c.ev.n} damage to a unit`, all(), { may: true, hint: 'foe' }); if (t !== null) damage(t, c.ev.n); } }] };
A.LAW_048 = { attack: c => { if (yn(c.p, G().p.length === 2 ? 'Chio Fain: both players draw a card?' : 'Chio Fain: choose 2 players to draw a card each?')) for (const q of twoPlayers(c)) draw(q, 1); } };
A.LAW_051 = { attack: c => {
  draw(c.p, 1);
  const n = (ph().drawn || [0, 0])[c.p];
  const t = pick(c, `You may deal ${n} damage to a ground unit`, all().filter(ground), { may: true, hint: 'foe' }); if (t !== null && n) damage(t, n);
} };
A.LAW_052 = { played: c => draw(c.p, 1), when: [{ ev: 'cardsDrawn', if: c => c.ev.p === c.p, run: c => giveShield(c.me) }] };
A.LAW_053 = { when: [{ ev: 'unitDefeated', if: c => c.ev.ctrl !== c.p && card(c.me).ur !== G().round && (c.ev.cost || 0) >= Math.max(0, ...opponents(c.p).flatMap(units).map(costOfCard)), run: c => { card(c.me).ur = G().round; createCredit(c.p); } }] };
/** Maul: a stolen unit goes back to its owner when he leaves play (a delayed effect on his 'leavesPlay'). */
DELAYED.lawMaul = { label: 'Maul left play: the unit he took returns to its owner', if: (f, d) => d.u === f.m, run: f => { if (isUnit(f.t) && ctrlOf(f.t) !== ownerOf(f.t)) takeControl(f.t, ownerOf(f.t)); } };
A.LAW_054 = { when: [{ ev: 'attackEnds', if: c => c.ev.u === c.me && c.ev.survived && c.ev.toBase > 0, run: c => {
  const t = pick(c, 'You may take control of a non-leader unit that player controls (until Maul leaves play)', units(defender(c)).filter(nonLeader), { may: true, hint: 'foe' });
  if (t !== null && takeControl(t, c.p)) addFx({ k: 'delayed', ev: 'leavesPlay', p: c.p, name: 'lawMaul', m: c.me, t });
} }] };
A.LAW_055 = { played: c => giveExp(c.me, aspectInPlay(c.p, ['Cunning', 'Vigilance'], c.me) ? 2 : 1) };
const baseHit = (c, n) => { const t = pickUnitOrBase(c.p, `Deal ${n} damage to a base`, [], { hint: 'foe' }); if (t !== null) hitAny(t, n, c.p); };
A.LAW_056 = { when: [{ ev: 'attackEnds', if: c => c.ev.p === c.p && c.ev.defeated, run: c => baseHit(c, 2) }] };
A.LAW_057 = { attack: c => { const t = pick(c, 'Deal 1 damage to an enemy ground unit', foes(c).filter(ground), { hint: 'foe' }); if (t !== null) damage(t, 1); }, defeated: c => baseHit(c, 1) };
A.LAW_058 = { played: c => baseHit(c, 1), defeated: c => { addFx({ k: 'cost', p: c.p, n: -1, req: { unit: true }, once: 1, until: 'phase' }); say('The next unit played this phase costs 1 less'); } };
A.LAW_059 = {
  played: c => { const t = pick(c, 'Give an Experience token to another friendly Command unit', mine(c).filter(u => u !== c.me && hasAspect(u, 'Command')), { hint: 'ally' }); if (t !== null) giveExp(t); },
  defeated: c => { const t = pick(c, 'Give an Experience token to a friendly Aggression unit', mine(c).filter(u => hasAspect(u, 'Aggression')), { hint: 'ally' }); if (t !== null) giveExp(t); },
};
A.LAW_061 = { played: c => { const t = pick(c, 'You may ready another Bounty Hunter unit', all().filter(u => u !== c.me && hasTrait(u, BH)), { may: true, hint: 'ally' }); if (t !== null) ready(t); } };
A.LAW_062 = { attack: c => {
  const a = atkNow();
  if (!a || a.t === 'base' || !yn(c.p, 'Defiant Hammerhead: +4/+0 for this attack (it is defeated after completing the attack)?')) return;
  addFx({ k: 'st', u: c.me, p: 4, h: 0, until: 'attack' }); a.o.defeatAfter = true;
} };
A.LAW_063 = { played: c => {
  const top = topCards(c.p, 10); peek(c.p, top);
  const got = []; let left = 5;
  for (;;) {
    const cands = top.filter(u => !got.includes(u) && unitCard(u) && hasTrait(u, 'Droid') && costOfCard(u) <= left);
    const u = pickUnit(c.p, `Choose a Droid unit to play for free (combined cost 5 or less; ${left} left)`, cands, { may: true, hint: 'best' });
    if (u === null) break;
    got.push(u); left -= costOfCard(u);
  }
  bottomRandom(top.filter(u => !got.includes(u)));
  for (const u of got) if (card(u).z === 'deck') { say(`${seatName(c.p)} reveals ${nameOf(u)}`); playCard(c.p, u, { free: true }); }
} };
A.LAW_064 = { attack: c => { if (!mine(c).some(u => u !== c.me && hasTrait(u, BH))) return; const t = pick(c, `You may deal ${power(c.me)} damage to a ground unit`, all().filter(ground), { may: true, hint: 'foe' }); if (t !== null) damage(t, power(c.me)); } };
A.LAW_065 = { played: c => { const o = { filter: u => hasTrait(u, BH), any: true, noBase: true }; if (mine(c).some(u => hasTrait(u, BH) && canAttack(u, o)) && yn(c.p, 'Attack with a friendly Bounty Hunter unit, even if it\'s exhausted (not a base)?')) attackWith(c.p, { ...o, prompt: 'Attack with a Bounty Hunter unit' }); } };
E('LAW_066', c => {
  const q = pickOpp(c, 'Tear This Ship Apart: look at which opponent\'s resources?', { hint: 'foe' }), res = P(q).res.slice();
  peek(c.p, res);
  say(`${seatName(c.p)} looks at ${seatName(q)}'s resources`);
  const u = pickUnit(c.p, 'You may play one of those cards for free', res.filter(x => canPlay(c.p, x, { free: true })), { may: true, hint: 'best' });
  if (u === null) return;
  playCard(c.p, u, { free: true });
  const top = P(q).deck[P(q).deck.length - 1];
  if (top !== undefined) { addResource(q, top); say(`${seatName(q)} resources the top card of their deck`); }
});
A.LAW_067 = { played: c => {
  const v = choose(c.p, 'Choose one', [['ex', 'Give an Experience token to a unit'], ['x', 'Exhaust a unit']]);
  if (v === 'sex') { const t = pick(c, 'Give an Experience token to a unit', all(), { hint: 'ally' }); if (t !== null) giveExp(t); } else { const t = pick(c, 'Exhaust a unit', all(), { hint: 'foe' }); if (t !== null) exhaust(t); }
} };
A.LAW_068 = { attack: c => {
  const s = pick(c, 'You may give a space unit -2/-0 for this phase', all().filter(space), { may: true, hint: 'foe' }); if (s !== null) stFx(s, -2, 0);
  const g = pick(c, 'You may give a ground unit +2/+0 for this phase', all().filter(ground), { may: true, hint: 'ally' }); if (g !== null) stFx(g, 2, 0);
} };
A.LAW_069 = { played: c => {
  const two = aspectInPlay(c.p, ['Vigilance', 'Aggression']);
  const list = two ? pickMany(c.p, 'Give an Experience token and a Shield token to a unit', all(), 2, { hint: 'ally' }) : [pick(c, 'You may give an Experience token and a Shield token to a unit', all(), { may: true, hint: 'ally' })].filter(x => x !== null);
  for (const t of list) { giveExp(t); giveShield(t); }
} };
A.LAW_071 = { when: [{ ev: 'regroupStart', run: c => createCredit(c.p) }] };
A.LAW_072 = { extraRegroup: true };
A.LAW_073 = { when: [{ ev: 'regroupStart', run: c => {
  const t = pick(c, 'You may give an Experience token to a non-leader unit (it can\'t ready during this regroup phase)', all().filter(nonLeader), { may: true, hint: 'ally' });
  if (t === null) return;
  giveExp(t); addFx({ k: 'noReady', u: t, until: 'round' }); say(`${nameOf(t)} can't ready during this regroup phase`);
} }] };
REG.delayed.lawMaz = f => { if (isUnit(f.u)) { leavePlay(f.u, 'deckBottom'); say(`${nameOf(f.u)} goes to the bottom of its owner's deck (Maz Kanata)`); } };
A.LAW_074 = { when: [{ ev: 'attackEnds', if: c => c.ev.u === c.me && c.ev.survived, run: c => {
  const top = topCards(c.p, 5); peek(c.p, top);
  const u = pickUnit(c.p, 'Play an Underworld unit (it costs 4 less and enters play ready; it goes to the bottom of your deck at the start of the regroup phase)', top.filter(x => unitCard(x) && hasTrait(x, 'Underworld') && canPlay(c.p, x, { reduce: 4 })), { may: true, hint: 'best' });
  bottomRandom(top.filter(x => x !== u));
  if (u === null) return;
  playCard(c.p, u, { reduce: 4, ready: true });
  if (isUnit(u)) addFx({ k: 'atRegroup', name: 'lawMaz', p: c.p, u });
} }] };
A.LAW_075 = { played: c => {
  const t = pick(c, 'Exhaust an enemy unit (its controller discards a card if it costs 3 or less)', foes(c).filter(u => !card(u).x), { hint: 'foe' });
  if (t === null) return;
  exhaust(t);
  if (costOfCard(t) <= 3) { const q = ctrlOf(t); const d = pickUnit(q, 'Discard a card from your hand', P(q).hand, { hint: 'worst' }); if (d !== null) discardFromHand(q, d); }
} };
A.LAW_076 = {
  played: c => { if ((ph().discarded || []).some(x => x.p === c.p && (x.from === 'hand' || x.from === 'deck'))) giveShield(c.me); },
  attack: c => { const t = pick(c, 'You may deal 1 damage to a space unit and exhaust it', all().filter(space), { may: true, hint: 'foe' }); if (t !== null) { damage(t, 1); if (isUnit(t)) exhaust(t); } },
};
A.LAW_077 = { noReady: true, when: [{ ev: 'regroupStart', if: c => host(c.me) !== undefined && isUnit(host(c.me)) && !abilLost(host(c.me)), run: c => damageBase(ctrlOf(host(c.me)), 2, { by: ctrlOf(host(c.me)) }) }] };
A.LAW_078 = { played: c => {
  const any = aspectInPlay(c.p, ['Vigilance', 'Command']);
  const it = pickUpgrade(c.p, any ? 'You may defeat an upgrade' : 'You may defeat a non-unique upgrade', all(), { may: true, hint: 'foe', filter: x => any || x.k !== 'up' || !isUnique(x.up) });
  if (it) defeatUpgrade(it);
} };
A.LAW_079 = { attack: c => { const t = pick(c, 'You may deal 3 damage to a damaged ground unit', all().filter(u => ground(u) && isDamaged(u)), { may: true, hint: 'foe' }); if (t !== null) damage(t, 3); } };
A.LAW_080 = { played: c => {
  const q = pickOpp(c, 'Luke Skywalker: which opponent chooses?');
  const v = choose(q, 'Luke Skywalker: choose one', [['cr', 'You create a Credit token and Luke Skywalker readies'], ['d', `${seatName(c.p)} may deal 5 damage to a unit`]]);
  say(`${seatName(q)} chooses: ${v === 'scr' ? 'a Credit token, and Luke readies' : '5 damage'}`);
  if (v === 'scr') { createCredit(q); ready(c.me); return; }
  const t = pick(c, 'You may deal 5 damage to a unit', all(), { may: true, hint: 'foe' }); if (t !== null) damage(t, 5);
} };
A.LAW_083 = { played: c => {
  if (opps(c).some(q => P(c.p).hand.length < P(q).hand.length)) draw(c.p, 1);
  if (opps(c).some(q => P(c.p).res.length < P(q).res.length)) { const top = P(c.p).deck[P(c.p).deck.length - 1]; if (top !== undefined) { addResource(c.p, top); say(`${seatName(c.p)} resources the top card of their deck`); } }
} };
A.LAW_084 = { action: [{ label: 'Discard 2 cards from your hand: return this unit to your hand', cost: {}, can: c => P(c.p).hand.length >= 2, run: c => {
  for (let k = 0; k < 2; k++) { const d = pickUnit(c.p, `Discard a card from your hand (${k + 1} of 2)`, P(c.p).hand, { hint: 'worst' }); if (d !== null) discardFromHand(c.p, d); }
  bounce(c.me);
} }] };
E('LAW_085', c => {
  const t = pick(c, 'Choose a friendly non-leader unit: an opponent takes control of it', mine(c).filter(nonLeader), { hint: 'sac' });
  if (t === null) return;
  const ar = arenaOf(t);
  if (!giveAway(c, t)) return;
  const d = pick(c, 'Deal 4 damage to another unit in the same arena', all().filter(u => u !== t && arenaOf(u) === ar), { hint: 'foe' }); if (d !== null) damage(d, 4);
});
A.LAW_086 = { when: [{ ev: 'attackBegins', if: c => c.ev.u === c.me && c.ev.t !== 'base' && isUnit(c.ev.t) && atkNow() && !atkNow().o.first, run: c => {
  if (choose(c.p, 'The Stranger: how is combat damage dealt?', [['d', 'The defending unit deals combat damage first'], ['n', 'Deal damage normally']]) === 'sd') { atkNow().o.defFirst = true; say('The defender deals its combat damage first'); }
} }] };
A.LAW_087 = { attack: c => { if (!isUpgraded(c.me)) return; const t = pick(c, 'Exhaust an enemy unit', foes(c), { hint: 'foe' }); if (t !== null) exhaust(t); } };
A.LAW_088 = { when: [{ ev: 'attackEnds', if: c => c.ev.p === c.p && c.ev.survived && firstAttack(c.ev.u) && isUnit(c.ev.u), may: 'return the attacker to its owner\'s hand (heal 2 damage from your base)', run: c => { if (bounce(c.ev.u)) healBase(c.p, 2); } }] };
A.LAW_089 = { played: c => { const n = aspectInPlay(c.p, ['Command', 'Aggression']) ? 4 : 2; const t = pick(c, `You may return a non-leader unit that costs ${n} or less to its owner's hand`, all().filter(u => nonLeader(u) && costOfCard(u) <= n), { may: true, hint: 'foe' }); if (t !== null) bounce(t); } };
A.LAW_091 = {
  played: c => { const t = pick(c, 'Give a Shield token to another friendly unit', mine(c).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) giveShield(t); },
  defeated: c => { const t = pick(c, 'Give a Shield token to an enemy unit', foes(c), { hint: 'foe' }); if (t !== null) giveShield(t); },
};
A.LAW_092 = { played: c => { if (isUnit(c.me) && yn(c.p, 'Two-Faced Troig: have your opponent take control of it to create 2 Credit tokens?') && giveAway(c, c.me)) createCredit(c.p, 2); } };
A.LAW_093 = { played: c => {
  const t = pick(c, 'You may return a non-leader unit that costs 3 or less to its owner\'s hand', all().filter(u => nonLeader(u) && costOfCard(u) <= 3), { may: true, hint: 'foe' });
  if (t === null) return;
  const q = ownerOf(t);
  if (!bounce(t) || card(t).z !== 'hand') return;
  if (canPlay(q, t, { free: true }) && yn(q, `Play ${nameOf(t)} for free (it gains Shielded for this phase)?`)) playCard(q, t, { free: true, fx: [{ k: 'kw', kw: { shielded: true }, until: 'phase' }] });
} };
A.LAW_094 = { seeTop: true, action: [{ label: 'Play the top card of your deck', cost: { round: 1 }, can: c => { const top = P(c.p).deck[P(c.p).deck.length - 1]; return top !== undefined && canPlay(c.p, top); }, run: c => { const top = P(c.p).deck[P(c.p).deck.length - 1]; if (top !== undefined) { say(`${seatName(c.p)} plays ${nameOf(top)} from the top of their deck`); playCard(c.p, top); } } }] };
A.LAW_095 = { attack: c => { const t = pick(c, 'You may give a Shield token to a non-unique unit', all().filter(u => !isUnique(u)), { may: true, hint: 'ally' }); if (t !== null) giveShield(t); } };
E('LAW_096', c => {
  for (const q of [c.p, ...opps(c)]) { const t = pickUnit(q, 'You may return a non-leader unit to its owner\'s hand', all().filter(nonLeader), { may: true, hint: 'ally' }); if (t !== null) bounce(t); }
  defeatAll(all().filter(nonLeader));
});
A.LAW_097 = { defeated: c => healBase(c.p, 2) };
A.LAW_099 = { played: c => {
  const as = opps(c).map(q => pickUnit(q, 'Choose a unit you control: it is defeated', units(q), { hint: 'sac' }));
  const b = pick(c, 'Choose a unit you control: it is defeated', mine(c), { hint: 'sac' });
  defeatAll([...as, b].filter(x => x !== null));
} };
const lawbringer = c => { const a = pickAspect(c.p, 'Choose an aspect: each enemy unit with it gets -2/-2 for this phase'); say(`${seatName(c.p)} chooses ${a}`); for (const u of foes(c).filter(x => hasAspect(x, a))) addFx({ k: 'st', u, p: -2, h: -2, until: 'phase' }); sweep(); };
A.LAW_101 = { played: lawbringer, attack: lawbringer };
E('LAW_102', c => {
  const t = pick(c, 'Deal up to 5 damage to a friendly non-Vehicle unit', mine(c).filter(u => !hasTrait(u, 'Vehicle')), { may: true, hint: 'sac' });
  if (t === null) return;
  const n = num(c.p, 'How much damage (up to 5)?', 1, 5);
  const dealt = damage(t, n, { defer: true }) || 0;
  if (isUnit(t) && remaining(t) > 0 && dealt) healBase(c.p, dealt);
  sweep();
});
E('LAW_103', c => {
  const t = pick(c, 'Defeat an enemy non-leader unit (its controller resources it)', foes(c).filter(nonLeader), { hint: 'foe' });
  if (t === null) return;
  const q = ctrlOf(t);
  if (defeat(t) && card(t).z === 'disc') { addResource(q, t); say(`${seatName(q)} resources ${nameOf(t)}`); }
});
A.LAW_104 = { attack: c => { const t = pick(c, 'You may give a friendly Rebel unit Sentinel for this phase', mine(c).filter(u => hasTrait(u, 'Rebel')), { may: true, hint: 'ally' }); if (t !== null) kwFx(t, { sentinel: true }); } };
A.LAW_105 = { stat: (s, u) => (u === s && isUpgraded(s) ? { kw: { sentinel: true } } : null) };
A.LAW_106 = { played: c => { if (opps(c).some(q => credits(q)) && yn(c.p, 'Defeat an enemy Credit token?')) defeatCredits(pickOpp(c, 'Defiant Scrapper: defeat a Credit token of which opponent?', { hint: 'foe', filter: q => credits(q) > 0 }), 1); } };
A.LAW_107 = { attack: c => draw(c.p, 1) };
A.LAW_108 = { stat: (s, u) => { const a = atkNow(); return a && a.u === u && (a.t === s || a.t2 === s) && ctrlOf(u) !== ctrlOf(s) ? { p: -1 } : null; } };
A.LAW_109 = { played: c => { if (friendlyDefeated(c.p)) healBase(c.p, 4); } };
A.LAW_110 = { costSelf: (u, p) => -units(p).filter(isDamaged).length };
A.LAW_111 = { trait: 'Underworld', played: c => { const h = host(c.me); if (h !== undefined && isUnit(h) && nameOf(h) === 'Leia Organa') { const t = pick(c, 'Give a Shield token to a friendly unit', mine(c), { hint: 'ally' }); if (t !== null) giveShield(t); } } };
A.LAW_112 = { when: [{ ev: 'attackBegins', if: c => isUnit(c.ev.u) && ctrlOf(c.ev.u) === c.p && ph().attacks.length === 1, run: c => healBase(c.p, 2) }] };
A.LAW_113 = { played: c => { if (mayPay(c, 1, 'give a Shield token to a unit')) { const t = pick(c, 'Give a Shield token to a unit', all(), { hint: 'ally' }); if (t !== null) giveShield(t); } } };
// Rickety Quadjumper reprints Shadows of the Galaxy's
A.LAW_115 = A.SHD_057;
A.LAW_116 = { defeated: c => { createCredit(c.p); for (const q of opps(c)) createCredit(q); } };
A.LAW_117 = { blankEnemyCredits: true };
A.LAW_119 = { when: [{ ev: 'unitDefeated', if: c => c.ev.ctrl === c.p, run: c => rearrangeTop(c.p, 2) }] };
A.LAW_121 = { defend: c => createCredit(c.p) };
A.LAW_124 = { played: c => { const t = pick(c, 'You may defeat a non-leader unit with 4 or less remaining HP', all().filter(u => nonLeader(u) && remaining(u) <= 4), { may: true, hint: 'foe' }); if (t !== null) defeat(t); } };
A.LAW_125 = { grant: { attack: c => {
  const q = pickPlayer(c.p, 'Look at the top card of whose deck?', { hint: 'opp' });
  const top = P(q).deck[P(q).deck.length - 1];
  if (top === undefined) return;
  peek(c.p, [top]);
  if (yn(c.p, `${nameOf(top)} is on top of ${q === c.p ? 'your' : `${seatName(q)}'s`} deck: put it on the bottom?`)) { putOnBottom(top); say(`${seatName(c.p)} puts the top card of ${seatName(q)}'s deck on the bottom`); }
} } };
A.LAW_126 = { giveAction: (s, u) => (host(s) === u ? [{ label: 'An undamaged non-leader ground unit\'s printed HP is considered to be 1 for this phase (Adventurer Sniper Rifle)', cost: { exh: 1 }, can: () => all().some(x => nonLeader(x) && ground(x) && !isDamaged(x)), run: c => {
  const t = pick(c, 'Choose an undamaged non-leader ground unit: its printed HP is 1 for this phase', all().filter(x => nonLeader(x) && ground(x) && !isDamaged(x)), { hint: 'foe' });
  if (t !== null) { addFx({ k: 'printed', u: t, h: 1, until: 'phase' }); say(`${nameOf(t)}'s printed HP is 1 for this phase`); sweep(); }
} }] : null) };
A.LAW_127 = { played: c => { const h = host(c.me); if (h !== undefined && isUnit(h)) exhaust(h); } };
A.LAW_128 = { stat: (s, u) => (host(s) === u ? { kw: { grit: true } } : null) };
A.LAW_129 = { costSelf: (u, p, o) => (o.to !== undefined && isUnit(o.to) && isUnique(o.to) ? -1 : 0) };
E('LAW_130', c => { const t = pick(c, 'An enemy unit can\'t deal combat damage this phase', foes(c), { hint: 'foe' }); if (t !== null) { addFx({ k: 'noDealCombat', u: t, until: 'phase' }); say(`${nameOf(t)} can't deal combat damage this phase`); } });
E('LAW_131', c => { const t = pick(c, 'Give a unit -2/-2 for this phase', all(), { hint: 'foe' }); if (t !== null) stFx(t, -2, -2); });
E('LAW_132', c => {
  const t = pick(c, 'An enemy unit loses all abilities for this phase (defeated if it costs 3 or less)', foes(c), { hint: 'foe' });
  if (t === null) return;
  addFx({ k: 'noAbil', u: t, until: 'phase' }); say(`${nameOf(t)} loses all abilities for this phase`);
  if (costOfCard(t) <= 3) defeat(t);
});
E('LAW_133', c => { const t = pick(c, 'Defeat a non-leader unit', all().filter(nonLeader), { hint: 'foe' }); if (t !== null && defeat(t)) healBase(c.p, 3); });
A.LAW_134 = { played: c => { if (mine(c).some(u => u !== c.me && hasTrait(u, 'Underworld'))) createCredit(c.p); } };
A.LAW_136 = { played: c => searchTop(c.p, 3, u => unitCard(u) && hasTrait(u, 'Underworld'), 1) };
A.LAW_137 = { played: c => { if (!mine(c).some(u => u !== c.me && hasAspect(u, 'Villainy'))) return; const t = pick(c, 'You may deal 2 damage to a ground unit', all().filter(ground), { may: true, hint: 'foe' }); if (t !== null) damage(t, 2); } };
A.LAW_138 = { played: c => searchTop(c.p, 5, u => unitCard(u) && hasTrait(u, BH), 1) };
A.LAW_139 = { stat: (s, u) => (isUnit(u) && ctrlOf(u) === ctrlOf(s) && isLeader(u) ? { p: 2, h: 2 } : null) };
A.LAW_140 = { played: c => {
  const list = pickMany(c.p, 'Return a friendly resource to its owner\'s hand (a Credit token each)', P(c.p).res, 99, { hint: 'res' });
  for (const r of list) moveTo(r, 'hand');
  if (list.length) { say(`${seatName(c.p)} returns ${list.length} resource${list.length === 1 ? '' : 's'} to hand`); createCredit(c.p, list.length); }
} };
A.LAW_141 = { grant: { defeated: c => { const n = (c.ev.lki && c.ev.lki.cost) || 0; if (n) createCredit(pickOpp(c, `Targeted For Removal: which opponent creates ${n} Credit tokens?`), n); } } };
A.LAW_142 = { defeated: c => { const t = pick(c, 'Give an Experience token to a friendly Rebel unit', mine(c).filter(u => hasTrait(u, 'Rebel')), { hint: 'ally' }); if (t !== null) giveExp(t); } };
A.LAW_144 = { played: c => playFromHand(c.p, { filter: u => unitCard(u) && hasAspect(u, 'Heroism'), ex: 1, may: true, prompt: 'You may play a Heroism unit from your hand (it gets an Experience token)' }) };
A.LAW_145 = { played: c => searchTop(c.p, 5, u => unitCard(u) && aspectsOf(u).some(a => aspectInPlay(c.p, [a])), 1) };
A.LAW_147 = { played: c => { const n = aspectCount(c.p); if (n) giveExp(c.me, n); } };
A.LAW_148 = { played: c => { if (mayPay(c, 1, 'give it +1/+1 for this phase')) stFx(c.me, 1, 1); } };
A.LAW_149 = { noSteal: true, noEnemyDefeat: () => true };
A.LAW_150 = { trait: 'Rebel', stat: (s, u) => { const h = host(s); return h !== undefined && isUnit(h) && !abilLost(h) && u !== h && ctrlOf(u) === ctrlOf(h) && hasTrait(u, 'Rebel') ? { p: 2, h: 2 } : null; } };
A.LAW_151 = { played: c => { const t = pick(c, 'Another friendly unit gets +1/+1 for this phase', mine(c).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) stFx(t, 1, 1); } };
A.LAW_152 = { attack: c => {
  const lt = friendlyLeaders(c.p).flatMap(traitsOf);
  const t = pick(c, 'You may give an Experience token to another non-leader unit that shares a Trait with a friendly leader', all().filter(u => u !== c.me && nonLeader(u) && lt.some(tr => hasTrait(u, tr))), { may: true, hint: 'ally' });
  if (t !== null) giveExp(t);
} };
A.LAW_155 = { attack: c => { if (mine(c).some(ground)) createCredit(c.p); } };
A.LAW_156 = { anyAction: [{ label: 'Defeat a friendly Credit token: take control of this unit', cost: {}, can: c => credits(c.p) > 0 && ctrlOf(c.me) !== c.p, run: c => { defeatCredits(c.p, 1); takeControl(c.me, c.p); } }] };
A.LAW_157 = { played: c => { if (mine(c).some(u => canAttackU(u)) && yn(c.p, 'Target Tagger: attack with a unit (a Bounty Hunter gets +2/+0)?')) attackWith(c.p, { bonusFn: u => (hasTrait(u, BH) ? 2 : 0) }); } };
const khetanna = c => { addFx({ k: 'cost', p: c.p, n: -1, req: { unit: true, trait: 'Underworld' }, once: 1, until: 'phase' }); say('The next Underworld unit played this phase costs 1 less'); };
A.LAW_158 = { played: khetanna, attack: khetanna };
A.LAW_159 = { defeated: c => { if (card(c.me).z === 'disc' && yn(c.p, 'Expendable Mercenary: resource it from the discard pile?')) { addResource(c.p, c.me); say(`${seatName(c.p)} resources Expendable Mercenary`); } } };
A.LAW_161 = { played: c => { if (friendlyDefeated(c.p)) createCredit(c.p); } };
A.LAW_163 = { attack: c => {
  const u = pickUnit(c.p, 'Put a unit from your discard pile on the bottom of your deck', P(c.p).disc.filter(unitCard), { hint: 'best' });
  if (u === null) return;
  const n = data(u).p || 0;
  putOnBottom(u); say(`${nameOf(u)} goes to the bottom of ${seatName(c.p)}'s deck`);
  const t = pick(c, `Deal ${n} damage to an enemy ground unit`, foes(c).filter(ground), { hint: 'foe' }); if (t !== null) damage(t, n);
} };
E('LAW_165', c => { const t = pick(c, 'Exhaust a friendly unit (it gets 2 Experience tokens)', mine(c).filter(u => !card(u).x), { hint: 'ally' }); if (t !== null) { exhaust(t); giveExp(t, 2); } });
E('LAW_166', c => searchTop(c.p, 8, u => unitCard(u) && ['Vigilance', 'Aggression', 'Cunning'].some(a => hasAspect(u, a)), 1));
E('LAW_167', c => { const n = aspectCount(c.p); const t = pick(c, `Give a unit +${n}/+${n} for this phase`, all(), { hint: 'ally' }); if (t !== null && n) stFx(t, n, n); });
E('LAW_168', c => {
  const f = pick(c, 'Give an Experience token to a friendly unit (it then deals damage equal to its power to an enemy unit in the same arena)', mine(c), { hint: 'ally' });
  if (f === null) return;
  giveExp(f);
  if (!isUnit(f)) return;
  const t = pick(c, `${nameOf(f)} deals ${power(f)} damage to an enemy unit in its arena`, foes(c).filter(u => arenaOf(u) === arenaOf(f)), { hint: 'foe' });
  if (t !== null) powerHit(f, t);
});
GRANTS.lawPayroll = c => createCredit(c.p);
E('LAW_169', c => { for (const u of mine(c)) addFx({ k: 'grant', u, key: 'attack', name: 'lawPayroll', until: 'phase' }); say('For this phase, each friendly unit gains "On Attack: Create a Credit token"'); });
E('LAW_170', c => {
  const f = pick(c, 'Choose a friendly non-leader unit to exchange', mine(c).filter(nonLeader), { hint: 'sac' });
  const e = pick(c, 'Choose an enemy non-leader unit to exchange', foes(c).filter(nonLeader), { hint: 'foe' });
  if (f === null || e === null) return;
  const cf = costOfCard(f), ce = costOfCard(e), q = ctrlOf(e);
  const gotF = takeControl(f, q), gotE = takeControl(e, c.p);
  if (cf === ce) return;
  // the player who takes control of the lower-cost unit creates Credit tokens equal to the difference
  if (cf < ce && gotF) createCredit(q, ce - cf); else if (ce < cf && gotE) createCredit(c.p, cf - ce);
});
E('LAW_171', c => {
  if (card(c.me).z === 'disc') addResource(c.p, c.me);
  const top = P(c.p).deck[P(c.p).deck.length - 1];
  if (top !== undefined) addResource(c.p, top);
  say(`${seatName(c.p)} resources Stockpile and the top card of their deck`);
});
A.LAW_173 = { attack: c => {
  const d = deckDiscard1(c.p);
  if (d === undefined || !hasAspect(d, 'Aggression')) return;
  const t = pick(c, 'You may deal 1 damage to a ground unit', all().filter(ground), { may: true, hint: 'foe' }); if (t !== null) damage(t, 1);
} };
A.LAW_174 = { attack: c => {
  const u = pickUnit(c.p, 'You may put an Aggression card from your discard pile on the bottom of your deck (1 damage to each enemy base)', P(c.p).disc.filter(x => hasAspect(x, 'Aggression')), { may: true, hint: 'worst' });
  if (u === null) return;
  putOnBottom(u); say(`${nameOf(u)} goes to the bottom of ${seatName(c.p)}'s deck`);
  for (const q of opps(c)) damageBase(q, 1, { by: c.p });
} };
A.LAW_176 = { when: [{ ev: 'discarded', if: c => c.ev.from === 'deck' && c.ev.p === c.p && card(c.me).ur !== G().round && card(c.me).x, may: 'ready Sebulba\'s Podracer (once each round)', run: c => { card(c.me).ur = G().round; ready(c.me); } }] };
const persecutor = c => {
  const v = choose(c.p, 'Choose an arena: deal 3 damage to each unit in it', [['space', 'Space'], ['ground', 'Ground'], ['pass', 'Pass']]);
  if (v === 'spass') return;
  const ar = v.slice(1);
  for (const u of all().filter(x => arenaOf(x) === ar)) damage(u, 3, { defer: true });
  sweep();
};
A.LAW_178 = { played: persecutor, attack: persecutor };
E('LAW_179', c => { for (const u of foes(c).filter(ground)) damage(u, 4, { defer: true }); sweep(); });
A.LAW_179.costSelf = (u, p) => -(ph().discarded || []).filter(x => x.p === p && x.from === 'hand').length;
A.LAW_181 = { attack: c => baseHit(c, 2) };
A.LAW_182 = { attack: c => { const t = pick(c, 'Another friendly unit gains Raid 2 for this phase', mine(c).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) kwFx(t, { raid: 2 }); } };
A.LAW_183 = { played: c => { for (const t of pickMany(c.p, 'Deal 1 damage to a space unit', all().filter(space), 2, { hint: 'foe' })) damage(t, 1, { defer: true }); sweep(); } };
A.LAW_184 = { attack: c => { const t = pick(c, 'Deal 2 damage to an enemy ground unit', foes(c).filter(ground), { hint: 'foe' }); if (t !== null) damage(t, 2); baseHit(c, 2); } };
const benSolo = c => { const t = pick(c, 'Ready another friendly unit (it can\'t be attacked this phase)', mine(c).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) { ready(t); kwFx(t, { untargetable: true }); say(`${nameOf(t)} can't be attacked this phase`); } };
A.LAW_185 = { played: benSolo, defeated: benSolo };
A.LAW_186 = { grant: { attack: c => { const t = pick(c, 'You may give another unit +3/+0 for this phase', all().filter(u => u !== c.me), { may: true, hint: 'ally' }); if (t !== null) stFx(t, 3, 0); } } };
A.LAW_187 = { played: c => { for (const t of pickMany(c.p, 'Deal 1 damage to a ground unit', all().filter(ground), 3, { hint: 'foe' })) damage(t, 1, { defer: true }); sweep(); } };
A.LAW_189 = { defeated: c => baseHit(c, 2) };
const arvel = c => {
  const q = pickCredit(c, 'You may defeat a Credit token (1 damage to a unit or base)', { may: true });
  if (q === null) return;
  defeatCredits(q, 1);
  const t = pickUnitOrBase(c.p, 'Deal 1 damage to a unit or base', all(), { hint: 'foe' }); if (t !== null) hitAny(t, 1, c.p);
};
A.LAW_191 = { played: arvel, attack: arvel };
A.LAW_192 = { attack: c => { deckDiscard1(c.p); } };
A.LAW_193 = { played: c => { if (mayPay(c, 1, 'make an opponent discard a card from their hand')) { const q = pickOpp(c, 'Mid Rim Sharpshooter: which opponent discards a card?'); const d = pickUnit(q, 'Discard a card from your hand', P(q).hand, { hint: 'worst' }); if (d !== null) discardFromHand(q, d); } } };
A.LAW_194 = { attack: c => {
  const d = discardTop(c.p, 3); say(`${seatName(c.p)} discards ${d.map(nameOf).join(', ') || 'nothing'} from their deck`);
  const u = pickUnit(c.p, 'You may return an Underworld card discarded this way to your hand', d.filter(x => card(x).z === 'disc' && hasTrait(x, 'Underworld')), { may: true, hint: 'best' });
  if (u !== null) { moveTo(u, 'hand'); say(`${seatName(c.p)} returns ${nameOf(u)} to their hand`); }
} };
const overcharged = c => { const it = pickUpgrade(c.p, 'You may defeat an upgrade attached to a space unit', all().filter(space), { may: true, hint: 'foe' }); if (it) defeatUpgrade(it); };
A.LAW_195 = { played: overcharged, defeated: overcharged };
A.LAW_197 = { attack: () => { addFx({ k: 'noHeal', until: 'phase' }); say('Bases can\'t be healed this phase'); } };
A.LAW_198 = { played: c => { if (mayPay(c, 1, 'deal 2 damage to a ground unit')) { const t = pick(c, 'Deal 2 damage to a ground unit', all().filter(ground), { hint: 'foe' }); if (t !== null) damage(t, 2); } } };
A.LAW_200 = { fromDisc: (u, p) => ((ph().discarded || []).some(x => x.u === u && x.p === p && (x.from === 'hand' || x.from === 'deck')) ? {} : null) };
A.LAW_201 = { grant: { defeated: c => { if (c.ev.lki && !c.ev.lki.x) { for (const u of foes(c).filter(ground)) damage(u, 2, { defer: true }); sweep(); } } } };
E('LAW_202', c => attackWith(c.p, { kw: { saboteur: true }, p: opps(c).some(q => P(c.p).res.length < P(q).res.length) ? 2 : 0, prompt: 'Attack with a unit (it gains Saboteur)' }));
E('LAW_203', c => {
  const d = discardTop(c.p, 2); say(`${seatName(c.p)} discards ${d.map(nameOf).join(', ') || 'nothing'} from their deck`);
  const u = pickUnit(c.p, 'You may return an Aggression card discarded this way to your hand', d.filter(x => card(x).z === 'disc' && hasAspect(x, 'Aggression')), { may: true, hint: 'best' });
  if (u !== null) { moveTo(u, 'hand'); say(`${seatName(c.p)} returns ${nameOf(u)} to their hand`); }
});
E('LAW_204', c => { for (const q of [c.p, ...opps(c)]) { const d = pickUnit(q, 'Discard a card from your hand', P(q).hand, { hint: 'worst' }); if (d !== null) discardFromHand(q, d); } });
E('LAW_205', c => attackWith(c.p, { p: 2, kw: { overwhelm: true }, defeatAfter: 'base', prompt: 'Attack with a unit (+2/+0 and Overwhelm; defeated after the attack if it damaged a base)' }));
const rock = c => { const t = pick(c, 'Deal 1 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 1); };
E('LAW_206', rock);
A.LAW_206.onDiscard = c => { const t = pick(c, 'That\'s a Rock: you may deal 1 damage to a unit', all(), { may: true, hint: 'foe' }); if (t !== null) damage(t, 1); };
E('LAW_207', c => {
  const t = pick(c, 'Deal 3 damage to a unit (5 if there are 4 or more aspects among friendly units)', all(), { hint: 'foe' });
  if (t === null) return;
  const five = aspectCount(c.p) >= 4 && choose(c.p, 'How much damage?', [['5', 'Deal 5 damage'], ['3', 'Deal 3 damage']]) === 's5';
  damage(t, five ? 5 : 3);
});
E('LAW_208', c => {
  const t = pick(c, 'Deal 2 damage to a unit', all(), { hint: 'foe' });
  if (t === null) return;
  const ar = arenaOf(t);
  damage(t, 2);
  const d = pickUnitOrBase(c.p, `Deal 2 damage to a base or another ${ar} unit`, all().filter(u => u !== t && arenaOf(u) === ar), { hint: 'foe' });
  if (d !== null) hitAny(d, 2, c.p);
});
A.LAW_210 = { entersReady: (u, p) => friendlyLeaders(p).concat(units(p)).some(x => x !== u && nameOf(x) === 'Jabba the Hutt') };
const printedCreature = u => (data(u).tr || []).includes('Creature');
A.LAW_212 = {
  traits: (s, u) => (isUnit(u) && ctrlOf(u) === ctrlOf(s) && printedCreature(u) ? { add: ['Underworld'] } : null),
  traitsOut: (s, u) => (ownerOf(u) === ctrlOf(s) && data(u).t === 'unit' && printedCreature(u) ? { add: ['Underworld'] } : null),
};
A.LAW_213 = { played: c => { const t = pick(c, 'You may deal 2 damage to an exhausted ground unit', all().filter(u => ground(u) && card(u).x), { may: true, hint: 'foe' }); if (t !== null) damage(t, 2); } };
const bobaPrice = c => { if (mayPay(c, 1, 'deal 3 damage to a ground unit')) { const t = pick(c, 'Deal 3 damage to a ground unit', all().filter(ground), { hint: 'foe' }); if (t !== null) damage(t, 3); } };
A.LAW_214 = { played: bobaPrice, attack: bobaPrice };
A.LAW_215 = { when: [{ ev: 'attackEnds', if: c => c.ev.u === c.me && c.ev.survived, run: c => {
  const decks = [c.p, ...opps(c)].filter(q => P(q).deck.length);
  if (!decks.length) return;
  const q = decks.length === 1 ? decks[0] : pickPlayer(c.p, 'Reveal the top card of whose deck?', { hint: 'any' });
  const top = P(q).deck[P(q).deck.length - 1];
  say(`${seatName(c.p)} reveals ${nameOf(top)} from the top of ${seatName(q)}'s deck`);
  const r = pickPlayer(c.p, `Choose a player: they may play ${nameOf(top)} for free (the other player then creates ${costOfCard(top)} Credit tokens)`, { hint: 'any' });
  // "a different player creates Credit tokens": with two, the other one; with more, the card's player chooses which
  const diff = () => (G().p.length === 2 ? other(r) : Number(choose(c.p, 'Vermillion: which other player creates the Credit tokens?', players().filter(x => x !== r).map(x => [`p${x}`, x === c.p ? 'You' : seatName(x)])).slice(2)));
  if (!canPlay(r, top, { free: true }) || !yn(r, `Play ${nameOf(top)} for free (${G().p.length === 2 ? seatName(other(r)) : 'a different player'} then creates ${costOfCard(top)} Credit tokens)?`)) return;
  const n = costOfCard(top);
  playCard(r, top, { free: true });
  if (n) createCredit(diff(), n);
} }] };
A.LAW_216 = { attack: c => {
  const q = pickOpp(c, 'Jabba\'s Rancor: which opponent chooses a ground unit they control?');
  const t = pickUnit(q, 'Choose a ground unit you control (your opponent may deal 7 damage to it)', units(q).filter(ground), { hint: 'sac' });
  if (t !== null && yn(c.p, `Deal 7 damage to ${nameOf(t)}?`)) damage(t, 7);
} };
E('LAW_217', c => {
  const t = pick(c, 'Exhaust an enemy unit (then look at its controller\'s hand and discard a card sharing an aspect with it)', foes(c).filter(u => !card(u).x), { hint: 'foe' });
  if (t === null) return;
  exhaust(t);
  const q = ctrlOf(t), asp = aspectsOf(t);
  peek(c.p, P(q).hand);
  const d = pickUnit(c.p, 'Discard a card from that hand that shares an aspect with that unit', P(q).hand.filter(x => aspectsOf(x).some(a => asp.includes(a))), { hint: 'best' });
  if (d !== null) discardFromHand(q, d);
});
A.LAW_219 = { stat: (s, u) => { const a = atkNow(); return u === s && a && a.u === s && firstAttack(s) ? { kw: { first: true } } : null; } };
A.LAW_221 = { attack: c => { takeCredit(pickOpp(c, 'Lieutenant Gorn: take a Credit token of which opponent?', { hint: 'foe', filter: q => credits(q) > 0 }), c.p); } };
A.LAW_223 = { entersReady: (u, p) => units(p).some(x => !isUnique(x)) };
const liberty = c => {
  const t = pick(c, 'Exhaust an enemy unit and return its upgrades that cost 4 or less to their owners\' hands', foes(c), { hint: 'foe' });
  if (t === null) return;
  exhaust(t);
  for (const up of card(t).ups.slice()) if (costOfCard(up) <= 4) { detach(up, 'hand'); say(`${nameOf(up)} returns to its owner's hand`); }
  if (card(t).sh || card(t).ex) { card(t).sh = 0; card(t).ex = 0; say(`The tokens on ${nameOf(t)} are removed`); }
  sweep();
};
A.LAW_224 = { played: liberty, attack: liberty };
A.LAW_225 = { grant: { attack: c => { const d = deckDiscard1(c.p); if (d !== undefined && costOfCard(d) % 2 === 1) createCredit(c.p); } } };
E('LAW_226', c => {
  const f = pick(c, 'Exhaust a friendly unit (then an enemy unit in its arena for each different aspect it has)', mine(c).filter(u => !card(u).x), { hint: 'ally' });
  if (f === null) return;
  exhaust(f);
  const n = new Set(aspectsOf(f)).size, cands = foes(c).filter(u => arenaOf(u) === arenaOf(f));
  for (const t of pickMany(c.p, 'Exhaust an enemy unit in the same arena', cands, Math.min(n, cands.length), { min: Math.min(n, cands.length), hint: 'foe' })) exhaust(t);
});
A.LAW_227 = { played: c => { if (mayPay(c, 1, 'give it a Shield token')) giveShield(c.me); } };
A.LAW_228 = { attack: c => { if (!firstAttack(c.me)) return; const t = pick(c, 'You may give a unit -2/-0 for this phase', all(), { may: true, hint: 'foe' }); if (t !== null) stFx(t, -2, 0); } };
A.LAW_229 = {
  costMod: (s, p, u) => (ctrlOf(s) === p && hasTrait(u, 'Gambit') && !ph().played[p].some(x => x !== u && hasTrait(x, 'Gambit')) ? -1 : 0),
  played: c => searchTop(c.p, 8, u => hasTrait(u, 'Gambit'), 1),
};
A.LAW_231 = { played: c => { const o = (c.ev && c.ev.o) || {}; if (!o.resPaid) giveExp(c.me); } };
A.LAW_232 = { played: c => createCredit(c.p) };
A.LAW_233 = {
  played: c => { if (isUnit(c.me) && yn(c.p, 'Galen Erso: have your opponent take control of him?')) giveAway(c, c.me); },
  stat: (s, u) => (isUnit(u) && ctrlOf(u) !== ctrlOf(s) ? { kw: { raid: 1, saboteur: true } } : null),
};
A.LAW_235 = { action: [{ label: 'Create a Credit token', cost: { exh: 1 }, run: c => createCredit(c.p) }] };
const bix = c => { const d = pickUnit(c.p, 'You may discard a card from your hand (create a Credit token)', P(c.p).hand, { may: true, hint: 'worst' }); if (d !== null) { discardFromHand(c.p, d); createCredit(c.p); } };
A.LAW_236 = { played: bix, attack: bix };
const quiGon = c => {
  const top = topCards(c.p, 3);
  if (!top.length) return;
  peek(c.p, top);
  const d = pickUnit(c.p, 'You may discard 1 of the top 3 cards of your deck', top, { may: true, hint: 'worst' });
  if (d !== null) { const deck = P(c.p).deck; deck.splice(deck.indexOf(d), 1); deck.push(d); discardTop(c.p, 1); say(`${seatName(c.p)} discards ${nameOf(d)} from their deck`); }
  let rest = top.filter(u => u !== d && card(u).z === 'deck');
  // put the rest back on top in any order: the first chosen ends up on top
  const order = [];
  while (rest.length > 1) { const u = pickUnit(c.p, `Which card goes on top next (${order.length + 1} of ${order.length + rest.length})?`, rest, { hint: 'best' }); order.push(u); rest = rest.filter(x => x !== u); }
  order.push(...rest);
  for (const u of order.slice().reverse()) moveTo(u, 'deck');
};
A.LAW_237 = { played: quiGon, attack: quiGon };
A.LAW_238 = { attack: c => { const u = pickUnit(c.p, 'You may put a card from your discard pile on the bottom of your deck (create a Credit token)', P(c.p).disc, { may: true, hint: 'worst' }); if (u !== null) { putOnBottom(u); createCredit(c.p); } } };
A.LAW_240 = { played: c => { const t = pick(c, 'You may return another friendly non-leader unit to its owner\'s hand', mine(c).filter(u => u !== c.me && nonLeader(u)), { may: true, hint: 'ally' }); if (t !== null) bounce(t); } };
A.LAW_241 = { played: c => { const t = pick(c, 'You may return a non-leader unit to its owner\'s hand', all().filter(nonLeader), { may: true, hint: 'foe' }); if (t !== null) bounce(t); } };
E('LAW_242', c => {
  const top = P(c.p).deck[P(c.p).deck.length - 1];
  if (top === undefined) return;
  peek(c.p, [top]);
  const opts = [['leave', 'Leave it on top of your deck'], ['disc', 'Discard it']];
  if (canPlay(c.p, top, { reduce: 1 })) opts.unshift(['play', 'Play it (it costs 1 less)']);
  const v = choose(c.p, `Improvise: the top card of your deck is ${nameOf(top)}`, opts);
  if (v === 'splay') playCard(c.p, top, { reduce: 1 });
  else if (v === 'sdisc') { discardTop(c.p, 1); say(`${seatName(c.p)} discards ${nameOf(top)} from their deck`); }
});
E('LAW_243', c => { const n = nameACard(c, 'Name a card: cards with that name can\'t be played this phase'); addFx({ k: 'noPlayName', name: n, until: 'phase' }); say(`${seatName(c.p)} names ${n}: it can't be played this phase`); });
E('LAW_244', c => createCredit(c.p));
REG.delayed.lawSalvaged = f => { if (card(f.u).on !== undefined) upgradeDefeated(f.u); };
E('LAW_245', c => {
  const u = pickUnit(c.p, 'Play an Item upgrade from your discard pile (it costs 3 less; defeated at the start of the next regroup phase)', P(c.p).disc.filter(x => data(x).t === 'upgrade' && hasTrait(x, 'Item') && canPlay(c.p, x, { reduce: 3 })), { hint: 'best' });
  if (u === null) return;
  playCard(c.p, u, { reduce: 3 });
  if (card(u).on !== undefined) addFx({ k: 'atRegroup', name: 'lawSalvaged', p: c.p, u });
});
E('LAW_246', c => { const t = pick(c, 'Return a non-leader unit that costs 3 or less to its owner\'s hand', all().filter(u => nonLeader(u) && costOfCard(u) <= 3), { hint: 'foe' }); if (t !== null) bounce(t); });
E('LAW_247', c => { createCredit(c.p); const n = credits(c.p); const t = pick(c, `You may deal ${n} damage to a unit`, all(), { may: true, hint: 'foe' }); if (t !== null) damage(t, n); });
E('LAW_248', c => createCredit(c.p, 3));
A.LAW_249 = { played: c => { const t = pick(c, 'Give an Experience token to another friendly Underworld unit', mine(c).filter(u => u !== c.me && hasTrait(u, 'Underworld')), { hint: 'ally' }); if (t !== null) giveExp(t); } };
A.LAW_252 = { when: [{ ev: 'attackEnds', if: c => c.ev.u === c.me && c.ev.defeated, run: c => createCredit(c.p) }] };
E('LAW_256', c => {
  const list = pickMany(c.p, 'Use the When Played abilities of a friendly Spectre unit', mine(c).filter(u => hasTrait(u, 'Spectre') && selfItems(u, 'played', {}).length), 99, { hint: 'ally' });
  for (const u of list) for (const it of selfItems(u, 'played', {})) if (isUnit(u)) as(it.src, it.seat, it.run);
});
A.LAW_257 = { played: c => { if (mayPay(c, 1, 'give an Experience token to another unit')) { const t = pick(c, 'Give an Experience token to another unit', all().filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) giveExp(t); } } };
A.LAW_258 = { attack: c => { if (mayPay(c, 2, 'create a Credit token')) createCredit(c.p); } };
// Street Gang Recruiter reprints Shadows of the Galaxy's
A.LAW_261 = A.SHD_260;
A.LAW_262 = { played: c => createCredit(c.p) };
E('LAW_264', c => playFromHand(c.p, { upgrades: true, noPenalty: true, prompt: 'Play a card from your hand, ignoring its aspect penalties' }));
