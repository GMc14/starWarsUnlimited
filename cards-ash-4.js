/**
 * cards-ash-4.js — Ashes of the Empire ASH_201–264 (see cards-ash.js). Keywords only, no entry: Womp Rat, Flanking TIE
 * Interceptor, Unsanctioned Patrol, Tatooine Sand Beast, Imperial Loyalist, Remnant Trooper Corps, Covert Veteran, N5
 * Sentry Droid, Rebel Infiltrators; no text: Open Circle Ace, Death Trooper Squad, Noti Mobile Pod.
 */
import {
  REG, G, card, data, nameOf, ctrlOf, P, say, isLeader, isUnit, units, hasTrait, costOfCard, power, kwOf, isDamaged, isUpgraded,
  yn, choose, num, pickPlayer, moveTo, draw, topCards, discardFromHand, damage, healBase, giveShield, giveAdv, mandalorians, exhaust,
  defeat, bounce, defeatUpgrade, upgradesOn, detach, arenaOf, ph, seatName, CARDS, leaderCards, leadersHome, atHome, opponents, isToken,
} from './core.js';
import { attackWith, playCard, canPlay, canPayN, pay } from './rules.js';
import { E, foes, mine, all, stFx, kwFx, pick, nonLeader, ground, atkNow, peek, pickUnitOrBase, hitAny, searchTop, bottomRandom, pickUpgrade, host, pickOpp, canAttackU } from './cards.js';

const A = REG.abil;
const others = (st, c) => mine(st, c).filter(u => u !== c.me);
const unitCard = (st, u) => CARDS[card(st, u).id].t === 'unit';
/** "Distribute N Advantage tokens among <cands> (divided as you choose)"; o.upTo: fewer is allowed. Returns how many were given. */
function distributeAdv(st, c, n, cands, o = {}) {
  let left = n, given = 0;
  while (left > 0) {
    const cs = cands();
    if (!cs.length) break;
    const u = pick(st, c, `${o.upTo ? 'You may give' : 'Give'} Advantage tokens to a unit (${left} left to distribute)`, cs, { may: !!o.upTo, hint: 'ally' });
    if (u === null) break;
    const k = left === 1 ? 1 : num(st, c.p, `How many Advantage tokens to ${nameOf(st, u)}?`, 1, left);
    giveAdv(st, u, k); left -= k; given += k;
  }
  return given;
}
/** The player a target belongs to: a unit's controller, or the attacked base's owner ('base' with two players). */
const targetOwner = (st, c, t) => (t === 'base' ? opponents(st, c.p)[0] : typeof t === 'string' && /^b\d+$/.test(t) ? Number(t.slice(1)) : ctrlOf(st, t));
/** Look at an opponent's hand (Imperial Defector, Remnant Lookouts): returns that opponent. */
const lookAtHand = (st, c, prompt = 'Look at whose hand?') => {
  const q = pickOpp(st, c, prompt);
  say(st, `${seatName(st, c.p)} looks at ${seatName(st, q)}'s hand`);
  peek(st, c.p, P(st, q).hand.slice());
  return q;
};
/** A friendly upgrade: an upgrade card c.p controls, or a token on a unit c.p controls. */
const friendlyUp = (st, c) => it => (it.k === 'up' ? ctrlOf(st, it.up) === c.p : ctrlOf(st, it.u) === c.p);
/** Return an upgrade to its owner's hand: an upgrade card goes to the hand, a token ceases to exist. */
function upToHand(st, it) {
  if (it.k === 'up') { const n = nameOf(st, it.up); if (detach(st, it.up, 'hand') !== false) say(st, `${n} returns to its owner's hand`); return; }
  const c = card(st, it.u);
  if (it.k === 'ex') c.ex--; else if (it.k === 'sh') c.sh--; else c.adv--;
  say(st, `${it.label} on ${nameOf(st, it.u)} is returned to hand and ceases to exist`);
}

// Carson Teva, There's Something Going On: "While attacking, this unit deals combat damage before the defender"
A.ASH_202 = { stat: (st, s, u) => { const a = atkNow(st); return u === s && a && a.u === s ? { kw: { first: true } } : null; } };
// Mando's N-1 Starfighter, Faster than a Fathier: a friendly leader still at home, or a deployed leader unit (not a Pilot upgrade)
A.ASH_203 = { attack: (st, c) => {
  const ls = [...leadersHome(st, c.p).filter(l => atHome(st, l) && !card(st, l).x), ...mine(st, c).filter(u => isLeader(st, u) && !card(st, u).x)];
  const l = pick(st, c, 'You may exhaust a friendly leader (Mando\'s N-1 Starfighter gets +2/+0 for this attack)', ls, { may: true, hint: 'sac' });
  if (l === null) return;
  exhaust(st, l); say(st, `${seatName(st, c.p)} exhausts ${nameOf(st, l)}`);
  stFx(st, c.me, 2, 0, 'attack');
} };
// Blade Three, Bane of the Devastator
A.ASH_204 = { when: [{ ev: 'baseDamage', if: (st, c) => c.ev.p === c.p && c.ev.n > 0, run: (st, c) => giveAdv(st, c.me) }] };
// Inspiring Veteran
A.ASH_205 = { played: (st, c) => {
  const got = [];
  for (let k = 0; k < 3; k++) {
    const t = pick(st, c, `Give an Advantage token to an exhausted unit (${k + 1} of up to 3)`, all(st).filter(u => card(st, u).x && !got.includes(u)), { may: true, hint: 'ally' });
    if (t === null) break;
    got.push(t); giveAdv(st, t);
  }
} };
// Kelleran Beq, Where are the Others? (Ambush: from the card data)
A.ASH_206 = { stat: (st, s, u) => (u === s ? { p: all(st).filter(x => x !== s && power(st, x) === 0).length } : null) };
// Heroic Purrgil: "While attacking using Ambush" (g.atk.o.ambush, rules.js ambush)
A.ASH_207 = { stat: (st, s, u) => { const a = atkNow(st); return u === s && a && a.u === s && a.o && a.o.ambush ? { p: 2 } : null; } };
// Sabine Wren, I Learned the Hard Way: an upgrade card played on her, or a token given to her (Shielded's too)
const sabine = (st, c) => { const t = pick(st, c, 'You may exhaust a ground unit', all(st).filter(x => ground(st, x)), { may: true, hint: 'foe' }); if (t !== null) { exhaust(st, t); say(st, `${nameOf(st, t)} is exhausted`); } };
A.ASH_208 = { when: [
  { ev: 'played', if: (st, c) => c.ev.t === 'upgrade' && c.ev.host === c.me, run: sabine },
  { ev: 'tokenGiven', if: (st, c) => c.ev.u === c.me, run: sabine },
] };
// Ezra Bridger, The Force is All I Need
A.ASH_209 = { attack: (st, c) => {
  if (!isUpgraded(st, c.me)) return;
  const t = pick(st, c, 'You may give a unit -3/-0 for this phase', all(st), { may: true, hint: 'foe' });
  if (t !== null) stFx(st, t, -3, 0);
} };
// DDC Defender: attached unit gains "On Defense: You may deal 1 damage to a unit in this unit's arena and exhaust it."
A.ASH_210 = { grant: { defend: (st, c) => {
  const t = pick(st, c, 'You may deal 1 damage to a unit in this arena and exhaust it', all(st).filter(u => arenaOf(st, u) === arenaOf(st, c.me)), { may: true, hint: 'foe' });
  if (t === null) return;
  damage(st, t, 1);
  if (isUnit(st, t)) { exhaust(st, t); say(st, `${nameOf(st, t)} is exhausted`); }
} } };
// Fateful Goodbye
E('ASH_211', (st, c) => {
  const left = ph(st).left.filter(x => x.ctrl === c.p);
  if (!left.length) return;
  const n = left.some(x => CARDS[card(st, x.u).id].t === 'leader') ? 5 : 3;
  distributeAdv(st, c, n, () => mine(st, c));
});
// Peli Motto, You Bring the Cash? (Shielded: from the card data): the first non-unit card c.p plays each phase
A.ASH_212 = { noPenalty: (st, s, p, u) => ctrlOf(st, s) === p && data(st, u).t !== 'unit' && !ph(st).played[p].some(x => data(st, x).t !== 'unit') };
// Amnesty Officer: "a unit with one or more Keywords"
const hasAnyKw = (st, u) => Object.entries(kwOf(st, u)).some(([k, v]) => v && ['ambush', 'bounty', 'coordinate', 'exploit', 'grit', 'hidden', 'overwhelm', 'piloting', 'plot', 'raid', 'restore', 'saboteur', 'sentinel', 'shielded', 'smuggle', 'support'].includes(k));
A.ASH_214 = { played: (st, c) => { const t = pick(st, c, 'You may exhaust a unit with one or more Keywords', all(st).filter(x => hasAnyKw(st, x)), { may: true, hint: 'foe' }); if (t !== null) { exhaust(st, t); say(st, `${nameOf(st, t)} is exhausted`); } } };
// Mandalorian Scout
A.ASH_216 = { defeated: (st, c) => {
  const r = P(st, c.p).res.find(u => !card(st, u).x);
  if (r === undefined) return;
  exhaust(st, r); say(st, `${seatName(st, c.p)} exhausts a ready resource`);
} };
// Mayor's Majordomo, No Problem Groveling
A.ASH_217 = { action: [{ label: 'Exhaust a unit', cost: { exh: 1, discard: 1 }, can: st => all(st).length > 0, run: (st, c) => { const t = pick(st, c, 'Exhaust a unit', all(st), { hint: 'foe' }); if (t !== null) { exhaust(st, t); say(st, `${nameOf(st, t)} is exhausted`); } } }] };
// Ferry Droid
A.ASH_218 = { played: (st, c) => giveAdv(st, c.me, 4) };
// Jod Na Nawood, We Don't Want War (Sentinel: from the card data)
A.ASH_219 = { played: (st, c) => {
  if (canPayN(st, c.p) < 4 || !yn(st, c.p, 'Jod Na Nawood: pay 4 to exhaust each unit in an arena?', { src: c.me })) return;
  pay(st, c.p, 4);
  const v = choose(st, c.p, 'Exhaust each unit in which arena?', [['ground', 'The ground arena'], ['space', 'The space arena']]).slice(1);
  for (const u of all(st).filter(x => arenaOf(st, x) === v)) exhaust(st, u);
  say(st, `Each unit in the ${v} arena is exhausted`);
} };
// Remnant Lookouts
A.ASH_220 = { played: (st, c) => {
  const q = lookAtHand(st, c);
  const t = pick(st, c, `You may discard a card from ${seatName(st, q)}'s hand (they draw a card)`, P(st, q).hand, { may: true, hint: 'best' });
  if (t === null) return;
  discardFromHand(st, q, t); say(st, `${seatName(st, c.p)} discards ${nameOf(st, t)} from ${seatName(st, q)}'s hand`);
  draw(st, q, 1);
} };
// Helix Starfighter
A.ASH_221 = { played: (st, c) => { if (opponents(st, c.p).some(q => P(st, q).space.length > 0)) giveShield(st, c.me); else giveAdv(st, c.me, 2); } };
// Halo, Not According to Plan
A.ASH_223 = { when: [{ ev: 'attackEnds', if: (st, c) => c.ev.u === c.me && c.ev.defeated && isUnit(st, c.me), run: (st, c) => giveShield(st, c.me) }] };
// Elzar Mann, Haunted by a Vision: enters play ready while you control a Force leader (at home or deployed)
A.ASH_224 = {
  entersReady: (st, u, p) => leaderCards(st, p).some(l => hasTrait(st, l, 'Force')),
  played: (st, c) => {
    const n = distributeAdv(st, c, 5, () => others(st, c), { upTo: true });
    if (!n) return;
    const q = pickOpp(st, c, 'Which opponent searches their deck for an event?');
    say(st, `${seatName(st, q)} searches the top ${2 * n} cards of their deck for an event`);
    searchTop(st, q, 2 * n, u => data(st, u).t === 'event', 1);
  },
};
// Qi'ra, Master of Teräs Käsi
A.ASH_226 = {
  stat: (st, s, u) => (u === s ? { p: -P(st, ctrlOf(st, s)).hand.length } : null),
  played: (st, c) => {
    const d = pick(st, c, 'You may discard a card from your hand (deal 3 damage to a unit)', P(st, c.p).hand, { may: true, hint: 'worst' });
    if (d === null) return;
    discardFromHand(st, c.p, d);
    const t = pick(st, c, 'Deal 3 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 3);
  },
};
// Heightened Awareness: attached unit gains "When the regroup phase starts: Give an Advantage token to this unit."
A.ASH_227 = { when: [{ ev: 'regroupStart', if: (st, c) => host(st, c.me) !== undefined && isUnit(st, host(st, c.me)), run: (st, c) => giveAdv(st, host(st, c.me)) }] };
// Preparation (Icons 2027 reprints it: IC27_174)
A.ASH_228 = { played: (st, c) => { const h = c.ev.host; if (h !== undefined && isUnit(st, h)) { exhaust(st, h); say(st, `${nameOf(st, h)} is exhausted`); } } };
// Camtono: attached unit gains "When Attack Ends: Look at the top card of your deck. If it costs 2 or less, you may play it for free."
A.ASH_229 = { when: [{ ev: 'attackEnds', if: (st, c) => host(st, c.me) !== undefined && c.ev.u === host(st, c.me), run: (st, c) => {
  const top = topCards(st, c.p, 1)[0];
  if (top === undefined) return;
  peek(st, c.p, [top]); say(st, `${seatName(st, c.p)} looks at the top card of their deck`);
  if (costOfCard(st, top) <= 2 && data(st, top).t !== 'base' && canPlay(st, c.p, top, { free: true }) && yn(st, c.p, `Play ${nameOf(st, top)} for free?`)) playCard(st, c.p, top, { free: true });
} }] };
// Improvised Identity: attached unit gains an Action (once each round, card(up).ir): discard a ground unit from the top 3,
// then it may attack borrowing that unit's abilities (attackWith { sup }, as Support does)
A.ASH_230 = {
  host: (st, h) => arenaOf(st, h) === 'ground',
  giveAction: (st, s, u) => (host(st, s) === u ? [{ label: 'Improvised Identity: discard a ground unit from the top 3 of your deck, then you may attack with this unit using its abilities', cost: {}, can: st => card(st, s).ir !== G(st).round, run: (st, c) => {
    card(st, s).ir = G(st).round;
    const top = topCards(st, c.p, 3);
    peek(st, c.p, top);
    const d = pick(st, c, 'Search the top 3 cards of your deck for a ground unit and discard it', top.filter(x => unitCard(st, x) && (data(st, x).ar || []).includes('ground')), { hint: 'best' });
    bottomRandom(st, top.filter(x => x !== d));
    if (d !== null) { moveTo(st, d, 'disc'); say(st, `${seatName(st, c.p)} discards ${nameOf(st, d)} from their deck`); }
    if (!isUnit(st, u) || !canAttackU(st, u) || !yn(st, c.p, `Attack with ${nameOf(st, u)}${d !== null ? ` (it gains ${nameOf(st, d)}'s abilities)` : ''}?`)) return;
    attackWith(st, c.p, { filter: x => x === u, ...(d !== null ? { sup: d } : {}) });
  } }] : []),
};
// Diplomatic Pageantry
E('ASH_231', (st, c) => {
  const f = pick(st, c, 'Exhaust a friendly unit', mine(st, c), { hint: 'sac' });
  const e = pick(st, c, 'Exhaust an enemy unit', foes(st, c), { hint: 'foe' });
  if (f !== null) { exhaust(st, f); say(st, `${nameOf(st, f)} is exhausted`); }
  if (e !== null) { exhaust(st, e); say(st, `${nameOf(st, e)} is exhausted`); }
  if (f === null || e === null || !card(st, f).x || !card(st, e).x) return;
  const t = pick(st, c, 'Give 2 Advantage tokens to a friendly unit', mine(st, c), { hint: 'ally' }); if (t !== null) giveAdv(st, t, 2);
});
// Full of Surprises: an upgrade card that costs 2 or less, or a token (cost 0)
E('ASH_232', (st, c) => {
  const it = pickUpgrade(st, c.p, 'Return an upgrade that costs 2 or less to its owner\'s hand', all(st), { filter: x => x.k !== 'up' || costOfCard(st, x.up) <= 2, hint: 'foe' });
  if (it) upToHand(st, it);
  const t = pick(st, c, 'Give a Shield token to a unit', all(st), { hint: 'ally' }); if (t !== null) giveShield(st, t);
});
// Keep Them Talking
E('ASH_233', (st, c) => {
  const got = [];
  for (let k = 0; k < 2; k++) {
    const t = pick(st, c, `Exhaust a unit that costs 3 or less (${k + 1} of up to 2)`, all(st).filter(u => costOfCard(st, u) <= 3 && !got.includes(u)), { may: true, hint: 'foe' });
    if (t === null) break;
    got.push(t); exhaust(st, t); say(st, `${nameOf(st, t)} is exhausted`);
  }
});
// Masterstroke: +1/+0 for each unit the defending player controls in the attacker's arena
E('ASH_234', (st, c) => { attackWith(st, c.p, { bonusT: (u, t) => units(st, targetOwner(st, c, t)).filter(x => arenaOf(st, x) === arenaOf(st, u)).length, prompt: 'Attack with a unit (+1/+0 for each unit the defending player controls in its arena)' }); });
// Sense Through the Force
E('ASH_235', (st, c) => {
  const n = num(st, c.p, 'Choose a number', 0, 20);
  say(st, `${seatName(st, c.p)} chooses ${n}`);
  const [got] = searchTop(st, c.p, 5, () => true, 1);
  if (got === undefined || costOfCard(st, got) !== n) return;
  const t = pick(st, c, 'You may give 3 Advantage tokens to a Force unit', all(st).filter(u => hasTrait(st, u, 'Force')), { may: true, hint: 'ally' });
  if (t !== null) giveAdv(st, t, 3);
});
// Far Far Away
E('ASH_236', (st, c) => {
  const f = pick(st, c, 'Return a friendly non-leader unit to its owner\'s hand', mine(st, c).filter(x => nonLeader(st, x)), { hint: 'sac' });
  if (f === null || !bounce(st, f)) return;
  const t = pick(st, c, 'Return an enemy non-leader unit to its owner\'s hand', foes(st, c).filter(x => nonLeader(st, x)), { hint: 'foe' });
  if (t !== null) bounce(st, t);
});
// Mouse Droid (Raid 1: from the card data)
A.ASH_237 = { played: (st, c) => { G(st).fx.push({ k: 'cost', p: c.p, n: -1, once: 1, until: 'phase', req: { unit: true, trait: 'Imperial' } }); say(st, `The next Imperial unit ${seatName(st, c.p)} plays this phase costs 1 less`); } };
// Attendant Navigator
A.ASH_238 = { played: (st, c) => { const t = pick(st, c, 'You may give 2 Advantage tokens to a space unit', all(st).filter(u => arenaOf(st, u) === 'space'), { may: true, hint: 'ally' }); if (t !== null) giveAdv(st, t, 2); } };
// Mandalorian Super Commandos
A.ASH_240 = { stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).some(x => isLeader(st, x)) ? { p: 2 } : null) };
// Marrok's Fiend Fighter, Formidable Pursuer (Support, Overwhelm: from the card data)
A.ASH_241 = { stat: (st, s, u) => { const a = atkNow(st); return u === s && a && a.u === s && a.t !== 'base' && isUnit(st, a.t) && isDamaged(st, a.t) ? { p: 2 } : null; } };
// Darth Vader, Meet Your Destiny (Shielded: from the card data)
A.ASH_243 = { stat: (st, s, u) => (u === s && !card(st, s).x ? { kw: { sentinel: true } } : null) };
// Eye of Sion, Delivered from Exile
A.ASH_245 = { action: [{ label: 'Search the top 8 cards of your deck for a unit that costs this unit\'s power or less; play it for free, ready', cost: { exh: 1 }, run: (st, c) => {
  const top = topCards(st, c.p, 8);
  peek(st, c.p, top);
  const max = power(st, c.me);
  const u = pick(st, c, `Choose a unit that costs ${max} or less to play for free (it enters play ready)`, top.filter(x => unitCard(st, x) && costOfCard(st, x) <= max && canPlay(st, c.p, x, { free: true })), { may: true, hint: 'best' });
  bottomRandom(st, top.filter(x => x !== u));
  if (u !== null) { say(st, `${seatName(st, c.p)} reveals ${nameOf(st, u)}`); playCard(st, c.p, u, { free: true, ready: true }); }
} }] };
// Exploit Advantage
E('ASH_246', (st, c) => {
  const it = pickUpgrade(st, c.p, 'Defeat a friendly upgrade (then draw 2 cards)', all(st), { filter: friendlyUp(st, c), hint: 'sac' });
  if (!it) return;
  defeatUpgrade(st, it); say(st, `${seatName(st, c.p)} defeats ${it.label}`);
  draw(st, c.p, 2);
});
// One Must Destroy to Create
E('ASH_247', (st, c) => {
  const t = pick(st, c, 'Defeat a friendly non-leader unit', mine(st, c).filter(x => nonLeader(st, x)), { hint: 'sac' });
  if (t === null || !defeat(st, t)) return;
  if (card(st, t) && card(st, t).z === 'disc' && card(st, t).own === c.p && canPlay(st, c.p, t, { free: true }) && yn(st, c.p, `Play ${nameOf(st, t)} from your discard pile for free?`)) playCard(st, c.p, t, { free: true });
});
// Neel, The Cutest Boy: { k: 'nextReady' } (rules.js playCard)
const neel = (st, c) => { G(st).fx.push({ k: 'nextReady', p: c.p, maxP: 1, until: 'phase' }); say(st, `The next unit ${seatName(st, c.p)} plays this phase with 1 or less power enters play ready`); };
A.ASH_248 = { played: neel, attack: neel };
// Imperial Defector
A.ASH_250 = { played: (st, c) => { lookAtHand(st, c); } };
// Zealous Soldier
A.ASH_251 = { played: (st, c) => giveAdv(st, c.me) };
// Yellow Aces Bomber
A.ASH_253 = { attack: (st, c) => {
  if (!isUpgraded(st, c.me)) return;
  const b = pickUnitOrBase(st, c.p, 'Deal 2 damage to a base', [], { hint: 'foe' }); if (b !== null) hitAny(st, b, 2, c.p);
} };
// Gallofree Transport
A.ASH_254 = { defeated: (st, c) => { const t = pick(st, c, 'Give 2 Advantage tokens to a friendly unit', mine(st, c), { hint: 'ally' }); if (t !== null) giveAdv(st, t, 2); } };
// Anakin Skywalker, You Were Right About Me (Hidden, Saboteur: from the card data)
A.ASH_255 = { played: (st, c) => { const t = pick(st, c, 'Give a Shield token to another friendly unit', others(st, c), { hint: 'ally' }); if (t !== null) giveShield(st, t); } };
// Choose Your Path: "Choose one" (a mode does nothing if you don't control the unit it names)
E('ASH_257', (st, c) => {
  const v = choose(st, c.p, 'Choose one', [['force', 'If you control a Force unit, heal 5 damage from your base'], ['mando', 'If you control a Mandalorian unit, create a Mandalorian token and give an Advantage token to it']]).slice(1);
  say(st, `${seatName(st, c.p)} chooses: ${v === 'force' ? 'heal 5 damage from their base' : 'a Mandalorian token with an Advantage token'}`);
  if (v === 'force') { if (mine(st, c).some(u => hasTrait(st, u, 'Force'))) healBase(st, c.p, 5); return; }
  if (!mine(st, c).some(u => hasTrait(st, u, 'Mandalorian'))) return;
  const [m] = mandalorians(st, c.p, 1);
  if (m !== undefined) giveAdv(st, m);
});
// Grassroots Resistance
E('ASH_258', (st, c) => { const t = pick(st, c, 'Deal 3 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 3); healBase(st, c.p, 3); });
// LEP Ratcatcher
A.ASH_259 = { played: (st, c) => { const t = pick(st, c, 'You may deal 1 damage to a ground unit', all(st).filter(x => ground(st, x)), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 1); } };
// Mos Espa Watermonger
A.ASH_260 = { played: (st, c) => {
  if (!P(st, c.p).deck.length || !yn(st, c.p, 'Mos Espa Watermonger: draw a card (then discard a card)?', { src: c.me })) return;
  draw(st, c.p, 1);
  const t = pick(st, c, 'Discard a card from your hand', P(st, c.p).hand, { hint: 'worst' }); if (t !== null) discardFromHand(st, c.p, t);
} };
// Faith in the Empire / The Way of the Mand'alor: "This upgrade costs 1 less to play on a <trait> unit" (o.to: the host)
A.ASH_262 = { costSelf: (st, u, p, o) => (o.to !== undefined && isUnit(st, o.to) && hasTrait(st, o.to, 'Imperial') ? -1 : 0) };
A.ASH_263 = { costSelf: (st, u, p, o) => (o.to !== undefined && isUnit(st, o.to) && hasTrait(st, o.to, 'Mandalorian') ? -1 : 0) };
// A New Order
E('ASH_264', (st, c) => {
  const got = [];
  for (let k = 0; k < 2; k++) {
    const t = pick(st, c, `Give an Advantage token to a unit (${k + 1} of up to 2)`, all(st).filter(u => !got.includes(u)), { may: true, hint: 'ally' });
    if (t === null) break;
    got.push(t); giveAdv(st, t);
  }
});
