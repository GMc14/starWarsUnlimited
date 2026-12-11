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
const others = c => mine(c).filter(u => u !== c.me);
const unitCard = u => CARDS[card(u).id].t === 'unit';
/** "Distribute N Advantage tokens among <cands> (divided as you choose)"; o.upTo: fewer is allowed. Returns how many were given. */
function distributeAdv(c, n, cands, o = {}) {
  let left = n, given = 0;
  while (left > 0) {
    const cs = cands();
    if (!cs.length) break;
    const u = pick(c, `${o.upTo ? 'You may give' : 'Give'} Advantage tokens to a unit (${left} left to distribute)`, cs, { may: !!o.upTo, hint: 'ally' });
    if (u === null) break;
    const k = left === 1 ? 1 : num(c.p, `How many Advantage tokens to ${nameOf(u)}?`, 1, left);
    giveAdv(u, k); left -= k; given += k;
  }
  return given;
}
/** The player a target belongs to: a unit's controller, or the attacked base's owner ('base' with two players). */
const targetOwner = (c, t) => (t === 'base' ? opponents(c.p)[0] : typeof t === 'string' && /^b\d+$/.test(t) ? Number(t.slice(1)) : ctrlOf(t));
/** Look at an opponent's hand (Imperial Defector, Remnant Lookouts): returns that opponent. */
const lookAtHand = (c, prompt = 'Look at whose hand?') => {
  const q = pickOpp(c, prompt);
  say(`${seatName(c.p)} looks at ${seatName(q)}'s hand`);
  peek(c.p, P(q).hand.slice());
  return q;
};
/** A friendly upgrade: an upgrade card c.p controls, or a token on a unit c.p controls. */
const friendlyUp = c => it => (it.k === 'up' ? ctrlOf(it.up) === c.p : ctrlOf(it.u) === c.p);
/** Return an upgrade to its owner's hand: an upgrade card goes to the hand, a token ceases to exist. */
function upToHand(it) {
  if (it.k === 'up') { const n = nameOf(it.up); if (detach(it.up, 'hand') !== false) say(`${n} returns to its owner's hand`); return; }
  const c = card(it.u);
  if (it.k === 'ex') c.ex--; else if (it.k === 'sh') c.sh--; else c.adv--;
  say(`${it.label} on ${nameOf(it.u)} is returned to hand and ceases to exist`);
}

// Carson Teva, There's Something Going On: "While attacking, this unit deals combat damage before the defender"
A.ASH_202 = { stat: (s, u) => { const a = atkNow(); return u === s && a && a.u === s ? { kw: { first: true } } : null; } };
// Mando's N-1 Starfighter, Faster than a Fathier: a friendly leader still at home, or a deployed leader unit (not a Pilot upgrade)
A.ASH_203 = { attack: c => {
  const ls = [...leadersHome(c.p).filter(l => atHome(l) && !card(l).x), ...mine(c).filter(u => isLeader(u) && !card(u).x)];
  const l = pick(c, 'You may exhaust a friendly leader (Mando\'s N-1 Starfighter gets +2/+0 for this attack)', ls, { may: true, hint: 'sac' });
  if (l === null) return;
  exhaust(l); say(`${seatName(c.p)} exhausts ${nameOf(l)}`);
  stFx(c.me, 2, 0, 'attack');
} };
// Blade Three, Bane of the Devastator
A.ASH_204 = { when: [{ ev: 'baseDamage', if: c => c.ev.p === c.p && c.ev.n > 0, run: c => giveAdv(c.me) }] };
// Inspiring Veteran
A.ASH_205 = { played: c => {
  const got = [];
  for (let k = 0; k < 3; k++) {
    const t = pick(c, `Give an Advantage token to an exhausted unit (${k + 1} of up to 3)`, all().filter(u => card(u).x && !got.includes(u)), { may: true, hint: 'ally' });
    if (t === null) break;
    got.push(t); giveAdv(t);
  }
} };
// Kelleran Beq, Where are the Others? (Ambush: from the card data)
A.ASH_206 = { stat: (s, u) => (u === s ? { p: all().filter(x => x !== s && power(x) === 0).length } : null) };
// Heroic Purrgil: "While attacking using Ambush" (g.atk.o.ambush, rules.js ambush)
A.ASH_207 = { stat: (s, u) => { const a = atkNow(); return u === s && a && a.u === s && a.o && a.o.ambush ? { p: 2 } : null; } };
// Sabine Wren, I Learned the Hard Way: an upgrade card played on her, or a token given to her (Shielded's too)
const sabine = c => { const t = pick(c, 'You may exhaust a ground unit', all().filter(ground), { may: true, hint: 'foe' }); if (t !== null) { exhaust(t); say(`${nameOf(t)} is exhausted`); } };
A.ASH_208 = { when: [
  { ev: 'played', if: c => c.ev.t === 'upgrade' && c.ev.host === c.me, run: sabine },
  { ev: 'tokenGiven', if: c => c.ev.u === c.me, run: sabine },
] };
// Ezra Bridger, The Force is All I Need
A.ASH_209 = { attack: c => {
  if (!isUpgraded(c.me)) return;
  const t = pick(c, 'You may give a unit -3/-0 for this phase', all(), { may: true, hint: 'foe' });
  if (t !== null) stFx(t, -3, 0);
} };
// DDC Defender: attached unit gains "On Defense: You may deal 1 damage to a unit in this unit's arena and exhaust it."
A.ASH_210 = { grant: { defend: c => {
  const t = pick(c, 'You may deal 1 damage to a unit in this arena and exhaust it', all().filter(u => arenaOf(u) === arenaOf(c.me)), { may: true, hint: 'foe' });
  if (t === null) return;
  damage(t, 1);
  if (isUnit(t)) { exhaust(t); say(`${nameOf(t)} is exhausted`); }
} } };
// Fateful Goodbye
E('ASH_211', c => {
  const left = ph().left.filter(x => x.ctrl === c.p);
  if (!left.length) return;
  const n = left.some(x => CARDS[card(x.u).id].t === 'leader') ? 5 : 3;
  distributeAdv(c, n, () => mine(c));
});
// Peli Motto, You Bring the Cash? (Shielded: from the card data): the first non-unit card c.p plays each phase
A.ASH_212 = { noPenalty: (s, p, u) => ctrlOf(s) === p && data(u).t !== 'unit' && !ph().played[p].some(x => data(x).t !== 'unit') };
// Amnesty Officer: "a unit with one or more Keywords"
const hasAnyKw = u => Object.entries(kwOf(u)).some(([k, v]) => v && ['ambush', 'bounty', 'coordinate', 'exploit', 'grit', 'hidden', 'overwhelm', 'piloting', 'plot', 'raid', 'restore', 'saboteur', 'sentinel', 'shielded', 'smuggle', 'support'].includes(k));
A.ASH_214 = { played: c => { const t = pick(c, 'You may exhaust a unit with one or more Keywords', all().filter(hasAnyKw), { may: true, hint: 'foe' }); if (t !== null) { exhaust(t); say(`${nameOf(t)} is exhausted`); } } };
// Mandalorian Scout
A.ASH_216 = { defeated: c => {
  const r = P(c.p).res.find(u => !card(u).x);
  if (r === undefined) return;
  exhaust(r); say(`${seatName(c.p)} exhausts a ready resource`);
} };
// Mayor's Majordomo, No Problem Groveling
A.ASH_217 = { action: [{ label: 'Exhaust a unit', cost: { exh: 1, discard: 1 }, can: () => all().length > 0, run: c => { const t = pick(c, 'Exhaust a unit', all(), { hint: 'foe' }); if (t !== null) { exhaust(t); say(`${nameOf(t)} is exhausted`); } } }] };
// Ferry Droid
A.ASH_218 = { played: c => giveAdv(c.me, 4) };
// Jod Na Nawood, We Don't Want War (Sentinel: from the card data)
A.ASH_219 = { played: c => {
  if (canPayN(c.p) < 4 || !yn(c.p, 'Jod Na Nawood: pay 4 to exhaust each unit in an arena?', { src: c.me })) return;
  pay(c.p, 4);
  const v = choose(c.p, 'Exhaust each unit in which arena?', [['ground', 'The ground arena'], ['space', 'The space arena']]).slice(1);
  for (const u of all().filter(x => arenaOf(x) === v)) exhaust(u);
  say(`Each unit in the ${v} arena is exhausted`);
} };
// Remnant Lookouts
A.ASH_220 = { played: c => {
  const q = lookAtHand(c);
  const t = pick(c, `You may discard a card from ${seatName(q)}'s hand (they draw a card)`, P(q).hand, { may: true, hint: 'best' });
  if (t === null) return;
  discardFromHand(q, t); say(`${seatName(c.p)} discards ${nameOf(t)} from ${seatName(q)}'s hand`);
  draw(q, 1);
} };
// Helix Starfighter
A.ASH_221 = { played: c => { if (opponents(c.p).some(q => P(q).space.length > 0)) giveShield(c.me); else giveAdv(c.me, 2); } };
// Halo, Not According to Plan
A.ASH_223 = { when: [{ ev: 'attackEnds', if: c => c.ev.u === c.me && c.ev.defeated && isUnit(c.me), run: c => giveShield(c.me) }] };
// Elzar Mann, Haunted by a Vision: enters play ready while you control a Force leader (at home or deployed)
A.ASH_224 = {
  entersReady: (u, p) => leaderCards(p).some(l => hasTrait(l, 'Force')),
  played: c => {
    const n = distributeAdv(c, 5, () => others(c), { upTo: true });
    if (!n) return;
    const q = pickOpp(c, 'Which opponent searches their deck for an event?');
    say(`${seatName(q)} searches the top ${2 * n} cards of their deck for an event`);
    searchTop(q, 2 * n, u => data(u).t === 'event', 1);
  },
};
// Qi'ra, Master of Teräs Käsi
A.ASH_226 = {
  stat: (s, u) => (u === s ? { p: -P(ctrlOf(s)).hand.length } : null),
  played: c => {
    const d = pick(c, 'You may discard a card from your hand (deal 3 damage to a unit)', P(c.p).hand, { may: true, hint: 'worst' });
    if (d === null) return;
    discardFromHand(c.p, d);
    const t = pick(c, 'Deal 3 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 3);
  },
};
// Heightened Awareness: attached unit gains "When the regroup phase starts: Give an Advantage token to this unit."
A.ASH_227 = { when: [{ ev: 'regroupStart', if: c => host(c.me) !== undefined && isUnit(host(c.me)), run: c => giveAdv(host(c.me)) }] };
// Preparation (Icons 2027 reprints it: IC27_174)
A.ASH_228 = { played: c => { const h = c.ev.host; if (h !== undefined && isUnit(h)) { exhaust(h); say(`${nameOf(h)} is exhausted`); } } };
// Camtono: attached unit gains "When Attack Ends: Look at the top card of your deck. If it costs 2 or less, you may play it for free."
A.ASH_229 = { when: [{ ev: 'attackEnds', if: c => host(c.me) !== undefined && c.ev.u === host(c.me), run: c => {
  const top = topCards(c.p, 1)[0];
  if (top === undefined) return;
  peek(c.p, [top]); say(`${seatName(c.p)} looks at the top card of their deck`);
  if (costOfCard(top) <= 2 && data(top).t !== 'base' && canPlay(c.p, top, { free: true }) && yn(c.p, `Play ${nameOf(top)} for free?`)) playCard(c.p, top, { free: true });
} }] };
// Improvised Identity: attached unit gains an Action (once each round, card(up).ir): discard a ground unit from the top 3,
// then it may attack borrowing that unit's abilities (attackWith { sup }, as Support does)
A.ASH_230 = {
  host: h => arenaOf(h) === 'ground',
  giveAction: (s, u) => (host(s) === u ? [{ label: 'Improvised Identity: discard a ground unit from the top 3 of your deck, then you may attack with this unit using its abilities', cost: {}, can: () => card(s).ir !== G().round, run: c => {
    card(s).ir = G().round;
    const top = topCards(c.p, 3);
    peek(c.p, top);
    const d = pick(c, 'Search the top 3 cards of your deck for a ground unit and discard it', top.filter(x => unitCard(x) && (data(x).ar || []).includes('ground')), { hint: 'best' });
    bottomRandom(top.filter(x => x !== d));
    if (d !== null) { moveTo(d, 'disc'); say(`${seatName(c.p)} discards ${nameOf(d)} from their deck`); }
    if (!isUnit(u) || !canAttackU(u) || !yn(c.p, `Attack with ${nameOf(u)}${d !== null ? ` (it gains ${nameOf(d)}'s abilities)` : ''}?`)) return;
    attackWith(c.p, { filter: x => x === u, ...(d !== null ? { sup: d } : {}) });
  } }] : []),
};
// Diplomatic Pageantry
E('ASH_231', c => {
  const f = pick(c, 'Exhaust a friendly unit', mine(c), { hint: 'sac' });
  const e = pick(c, 'Exhaust an enemy unit', foes(c), { hint: 'foe' });
  if (f !== null) { exhaust(f); say(`${nameOf(f)} is exhausted`); }
  if (e !== null) { exhaust(e); say(`${nameOf(e)} is exhausted`); }
  if (f === null || e === null || !card(f).x || !card(e).x) return;
  const t = pick(c, 'Give 2 Advantage tokens to a friendly unit', mine(c), { hint: 'ally' }); if (t !== null) giveAdv(t, 2);
});
// Full of Surprises: an upgrade card that costs 2 or less, or a token (cost 0)
E('ASH_232', c => {
  const it = pickUpgrade(c.p, 'Return an upgrade that costs 2 or less to its owner\'s hand', all(), { filter: x => x.k !== 'up' || costOfCard(x.up) <= 2, hint: 'foe' });
  if (it) upToHand(it);
  const t = pick(c, 'Give a Shield token to a unit', all(), { hint: 'ally' }); if (t !== null) giveShield(t);
});
// Keep Them Talking
E('ASH_233', c => {
  const got = [];
  for (let k = 0; k < 2; k++) {
    const t = pick(c, `Exhaust a unit that costs 3 or less (${k + 1} of up to 2)`, all().filter(u => costOfCard(u) <= 3 && !got.includes(u)), { may: true, hint: 'foe' });
    if (t === null) break;
    got.push(t); exhaust(t); say(`${nameOf(t)} is exhausted`);
  }
});
// Masterstroke: +1/+0 for each unit the defending player controls in the attacker's arena
E('ASH_234', c => { attackWith(c.p, { bonusT: (u, t) => units(targetOwner(c, t)).filter(x => arenaOf(x) === arenaOf(u)).length, prompt: 'Attack with a unit (+1/+0 for each unit the defending player controls in its arena)' }); });
// Sense Through the Force
E('ASH_235', c => {
  const n = num(c.p, 'Choose a number', 0, 20);
  say(`${seatName(c.p)} chooses ${n}`);
  const [got] = searchTop(c.p, 5, () => true, 1);
  if (got === undefined || costOfCard(got) !== n) return;
  const t = pick(c, 'You may give 3 Advantage tokens to a Force unit', all().filter(u => hasTrait(u, 'Force')), { may: true, hint: 'ally' });
  if (t !== null) giveAdv(t, 3);
});
// Far Far Away
E('ASH_236', c => {
  const f = pick(c, 'Return a friendly non-leader unit to its owner\'s hand', mine(c).filter(nonLeader), { hint: 'sac' });
  if (f === null || !bounce(f)) return;
  const t = pick(c, 'Return an enemy non-leader unit to its owner\'s hand', foes(c).filter(nonLeader), { hint: 'foe' });
  if (t !== null) bounce(t);
});
// Mouse Droid (Raid 1: from the card data)
A.ASH_237 = { played: c => { G().fx.push({ k: 'cost', p: c.p, n: -1, once: 1, until: 'phase', req: { unit: true, trait: 'Imperial' } }); say(`The next Imperial unit ${seatName(c.p)} plays this phase costs 1 less`); } };
// Attendant Navigator
A.ASH_238 = { played: c => { const t = pick(c, 'You may give 2 Advantage tokens to a space unit', all().filter(u => arenaOf(u) === 'space'), { may: true, hint: 'ally' }); if (t !== null) giveAdv(t, 2); } };
// Mandalorian Super Commandos
A.ASH_240 = { stat: (s, u) => (u === s && units(ctrlOf(s)).some(isLeader) ? { p: 2 } : null) };
// Marrok's Fiend Fighter, Formidable Pursuer (Support, Overwhelm: from the card data)
A.ASH_241 = { stat: (s, u) => { const a = atkNow(); return u === s && a && a.u === s && a.t !== 'base' && isUnit(a.t) && isDamaged(a.t) ? { p: 2 } : null; } };
// Darth Vader, Meet Your Destiny (Shielded: from the card data)
A.ASH_243 = { stat: (s, u) => (u === s && !card(s).x ? { kw: { sentinel: true } } : null) };
// Eye of Sion, Delivered from Exile
A.ASH_245 = { action: [{ label: 'Search the top 8 cards of your deck for a unit that costs this unit\'s power or less; play it for free, ready', cost: { exh: 1 }, run: c => {
  const top = topCards(c.p, 8);
  peek(c.p, top);
  const max = power(c.me);
  const u = pick(c, `Choose a unit that costs ${max} or less to play for free (it enters play ready)`, top.filter(x => unitCard(x) && costOfCard(x) <= max && canPlay(c.p, x, { free: true })), { may: true, hint: 'best' });
  bottomRandom(top.filter(x => x !== u));
  if (u !== null) { say(`${seatName(c.p)} reveals ${nameOf(u)}`); playCard(c.p, u, { free: true, ready: true }); }
} }] };
// Exploit Advantage
E('ASH_246', c => {
  const it = pickUpgrade(c.p, 'Defeat a friendly upgrade (then draw 2 cards)', all(), { filter: friendlyUp(c), hint: 'sac' });
  if (!it) return;
  defeatUpgrade(it); say(`${seatName(c.p)} defeats ${it.label}`);
  draw(c.p, 2);
});
// One Must Destroy to Create
E('ASH_247', c => {
  const t = pick(c, 'Defeat a friendly non-leader unit', mine(c).filter(nonLeader), { hint: 'sac' });
  if (t === null || !defeat(t)) return;
  if (card(t) && card(t).z === 'disc' && card(t).own === c.p && canPlay(c.p, t, { free: true }) && yn(c.p, `Play ${nameOf(t)} from your discard pile for free?`)) playCard(c.p, t, { free: true });
});
// Neel, The Cutest Boy: { k: 'nextReady' } (rules.js playCard)
const neel = c => { G().fx.push({ k: 'nextReady', p: c.p, maxP: 1, until: 'phase' }); say(`The next unit ${seatName(c.p)} plays this phase with 1 or less power enters play ready`); };
A.ASH_248 = { played: neel, attack: neel };
// Imperial Defector
A.ASH_250 = { played: c => { lookAtHand(c); } };
// Zealous Soldier
A.ASH_251 = { played: c => giveAdv(c.me) };
// Yellow Aces Bomber
A.ASH_253 = { attack: c => {
  if (!isUpgraded(c.me)) return;
  const b = pickUnitOrBase(c.p, 'Deal 2 damage to a base', [], { hint: 'foe' }); if (b !== null) hitAny(b, 2, c.p);
} };
// Gallofree Transport
A.ASH_254 = { defeated: c => { const t = pick(c, 'Give 2 Advantage tokens to a friendly unit', mine(c), { hint: 'ally' }); if (t !== null) giveAdv(t, 2); } };
// Anakin Skywalker, You Were Right About Me (Hidden, Saboteur: from the card data)
A.ASH_255 = { played: c => { const t = pick(c, 'Give a Shield token to another friendly unit', others(c), { hint: 'ally' }); if (t !== null) giveShield(t); } };
// Choose Your Path: "Choose one" (a mode does nothing if you don't control the unit it names)
E('ASH_257', c => {
  const v = choose(c.p, 'Choose one', [['force', 'If you control a Force unit, heal 5 damage from your base'], ['mando', 'If you control a Mandalorian unit, create a Mandalorian token and give an Advantage token to it']]).slice(1);
  say(`${seatName(c.p)} chooses: ${v === 'force' ? 'heal 5 damage from their base' : 'a Mandalorian token with an Advantage token'}`);
  if (v === 'force') { if (mine(c).some(u => hasTrait(u, 'Force'))) healBase(c.p, 5); return; }
  if (!mine(c).some(u => hasTrait(u, 'Mandalorian'))) return;
  const [m] = mandalorians(c.p, 1);
  if (m !== undefined) giveAdv(m);
});
// Grassroots Resistance
E('ASH_258', c => { const t = pick(c, 'Deal 3 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 3); healBase(c.p, 3); });
// LEP Ratcatcher
A.ASH_259 = { played: c => { const t = pick(c, 'You may deal 1 damage to a ground unit', all().filter(ground), { may: true, hint: 'foe' }); if (t !== null) damage(t, 1); } };
// Mos Espa Watermonger
A.ASH_260 = { played: c => {
  if (!P(c.p).deck.length || !yn(c.p, 'Mos Espa Watermonger: draw a card (then discard a card)?', { src: c.me })) return;
  draw(c.p, 1);
  const t = pick(c, 'Discard a card from your hand', P(c.p).hand, { hint: 'worst' }); if (t !== null) discardFromHand(c.p, t);
} };
// Faith in the Empire / The Way of the Mand'alor: "This upgrade costs 1 less to play on a <trait> unit" (o.to: the host)
A.ASH_262 = { costSelf: (u, p, o) => (o.to !== undefined && isUnit(o.to) && hasTrait(o.to, 'Imperial') ? -1 : 0) };
A.ASH_263 = { costSelf: (u, p, o) => (o.to !== undefined && isUnit(o.to) && hasTrait(o.to, 'Mandalorian') ? -1 : 0) };
// A New Order
E('ASH_264', c => {
  const got = [];
  for (let k = 0; k < 2; k++) {
    const t = pick(c, `Give an Advantage token to a unit (${k + 1} of up to 2)`, all().filter(u => !got.includes(u)), { may: true, hint: 'ally' });
    if (t === null) break;
    got.push(t); giveAdv(t);
  }
});
