/**
 * cards-hmw-3.js — Homeworlds HMW_181–272 (see cards-hmw.js). Keywords only or no text: Tusken Bantha Rider, Nightsister
 * Prodigy, Dathomiri Rancor, Treacherous Pyke, Sandtrooper Squad, Tribubble Bongo Sub, Jaxxon, Clever Trapper, Tusken
 * Raider, Gungan Battle Wagon, Horizon Chaser, Lurking Wampa, Trandoshan Collaborator, Captain Tarpals, Ryloth
 * Revolutionary Rider, Offworld Jawa, Friendly Eopie.
 */
import {
  G, card, data, nameOf, ctrlOf, P, say, isLeader, isUnit, units, hasTrait, hasAspect, costOfCard, power, remaining, isDamaged,
  kwOf, yn, choose, topCards, damage, damageBase, healBase, heal, giveShield, giveWeak, beasts, exhaust, ready, defeat, bounce,
  arenaOf, ph, seatName, opponents, players, discardFromHand, draw, discardTop, reveal, sweep, traitsOf, pickUnit, moveTo, putOnBottom,
  upgradesOn, defeatUpgrade, takeControl, resources, baseUpgrades, rnd, addFx, DELAYED, hasInitiative, leadersHome, baseDmg, detach,
} from './core.js';
import { attackWith, playCard, canPlay, canPayN, pay } from './rules.js';
import { A, E, foes, mine, all, stFx, kwFx, pick, nonLeader, ground, atkNow, peek, pickUnitOrBase, hitAny, searchTop, bottomRandom, host, pickOpp, canAttackU, opps, pickUpgrade, readyResOf } from './cards.js';

const unitCard = (st, u) => data(st, u).t === 'unit';
const others = (st, c) => mine(st, c).filter(u => u !== c.me);
const baseHas = (st, p, tr) => hasTrait(st, P(st, p).base, tr);
const mayWeak = (st, c, cands, prompt = 'You may give a Weakness token to a unit', n = 1) => { const t = pick(st, c, prompt, cands, { may: true, hint: 'foe' }); if (t !== null) giveWeak(st, t, n); return t; };
/** Return an upgrade card to its owner's hand (a token chosen this way ceases to exist). */
function upToHand(st, it) {
  if (it.k === 'up') { const n = nameOf(st, it.up); if (detach(st, it.up, 'hand') !== false) say(st, `${n} returns to its owner's hand`); return; }
  const c = card(st, it.u); c[it.k]--; say(st, `${it.label} on ${nameOf(st, it.u)} is returned to hand and ceases to exist`);
}
/** An upgrade (card or token) that costs n or less, anywhere (tokens cost 0). */
const upCostsAtMost = (st, n) => it => (it.k === 'up' ? costOfCard(st, it.up) <= n : true);

// Arena Nexu, Starved for Prey (Grit: from the card data)
A.HMW_182 = { attack: (st, c) => {
  if (card(st, c.me).nx === G(st).round) return;
  const t = pick(st, c, 'You may deal 3 damage to a friendly Creature unit (and ready Arena Nexu)', mine(st, c).filter(u => hasTrait(st, u, 'Creature')), { may: true, hint: 'sac' });
  if (t === null) return;
  card(st, c.me).nx = G(st).round;
  damage(st, t, 3);
  if (isUnit(st, c.me)) ready(st, c.me);
} };
// Aggrocrab
A.HMW_184 = { costSelf: (st, u, p) => (hasInitiative(st, p) ? -1 : 0) };
// Ty Yorrick, Monster Hunter: core.js damage / damageBase read dmgPlus (asked each time)
A.HMW_185 = { dmgPlus: true, attack: (st, c) => { const t = pick(st, c, 'You may deal 1 damage to a Creature unit', all(st).filter(u => hasTrait(st, u, 'Creature')), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 1); } };
// Mining Guild Trespasser
A.HMW_186 = { played: (st, c) => {
  if (!yn(st, c.p, 'Mining Guild Trespasser: deal 2 damage to a base and 2 damage to an enemy unit?', { src: c.me })) return;
  const b = pickUnitOrBase(st, c.p, 'Deal 2 damage to a base', [], { hint: 'foe' }); if (b !== null) hitAny(st, b, 2, c.p);
  const t = pick(st, c, 'Deal 2 damage to an enemy unit', foes(st, c), { hint: 'foe' }); if (t !== null) damage(st, t, 2);
} };
// Giant Gorax (Overwhelm: from the card data): each opponent chooses one
const gorax = (st, c) => {
  if (!baseHas(st, c.p, 'Endor')) return;
  for (const q of opps(st, c)) {
    const v = choose(st, q, 'Giant Gorax: choose one', [['dmg', `${seatName(st, c.p)} deals 3 damage to a unit or base you control`], ['lose', 'Discard a card from your hand and defeat a resource you control']]).slice(1);
    say(st, `${seatName(st, q)} chooses: ${v === 'dmg' ? '3 damage to a unit or base they control' : 'discard a card and defeat a resource'}`);
    if (v === 'dmg') { const t = pickUnitOrBase(st, c.p, `Deal 3 damage to a unit or base ${seatName(st, q)} controls`, units(st, q), { bases: [q], hint: 'foe' }); if (t !== null) hitAny(st, t, 3, c.p); continue; }
    if (P(st, q).hand.length) { const d = pickUnit(st, q, 'Discard a card from your hand', P(st, q).hand, { hint: 'worst' }); if (d !== null) discardFromHand(st, q, d); }
    if (P(st, q).res.length) { const r = pickUnit(st, q, 'Defeat a resource you control', P(st, q).res, { hint: 'res' }); if (r !== null) { moveTo(st, r, 'disc'); say(st, `${seatName(st, q)} defeats a resource`); } }
  }
};
A.HMW_188 = { attack: gorax, defeated: gorax };
// Neebray Manta
A.HMW_189 = { played: (st, c) => draw(st, c.p, 3) };
// Enraged (Raid 2 for the attached unit)
A.HMW_190 = { stat: (st, s, u) => (host(st, s) === u ? { kw: { raid: 2 } } : null) };
// Hunter's Instinct
A.HMW_191 = { stat: (st, s, u) => (host(st, s) === u && hasTrait(st, u, 'Creature') ? { kw: { grit: true } } : null) };
// Volley Fire: a friendly unit deals damage equal to its Raid
E('HMW_192', (st, c) => {
  const f = pick(st, c, 'Choose a friendly unit (it deals damage equal to its Raid to an enemy unit)', mine(st, c).filter(u => (kwOf(st, u).raid || 0) > 0), { hint: 'ally' });
  if (f === null) return;
  const t = pick(st, c, `${nameOf(st, f)} deals ${kwOf(st, f).raid} damage to an enemy unit`, foes(st, c), { hint: 'foe' }); if (t !== null) damage(st, t, kwOf(st, f).raid, { src: f });
});
// Nightfall
E('HMW_193', (st, c) => {
  const t = pick(st, c, 'Deal 1 damage to an enemy unit', foes(st, c), { hint: 'foe' }); if (t !== null) damage(st, t, 1);
  if (baseHas(st, c.p, 'Endor') && mine(st, c).some(u => canAttackU(st, u))) attackWith(st, c.p, { p: 2, may: true, prompt: 'You may attack with a unit (+2/+0 for this attack)' });
});
// Run Amok
E('HMW_194', (st, c) => {
  beasts(st, c.p, 1);
  const f = pick(st, c, 'Deal 1 damage to a friendly ground unit', mine(st, c).filter(x => ground(st, x)), { hint: 'sac' }); if (f !== null) damage(st, f, 1);
  const t = pick(st, c, 'Deal 1 damage to an enemy ground unit', foes(st, c).filter(x => ground(st, x)), { hint: 'foe' }); if (t !== null) damage(st, t, 1);
});
// Catch the Scent
E('HMW_195', (st, c) => { const bs = beasts(st, c.p, 2); const t = pick(st, c, 'Ready 1 of the Beast tokens', bs.filter(x => isUnit(st, x)), { hint: 'ally' }); if (t !== null) ready(st, t); });

// ---------------------------------------------------------------------------------------------
// Cunning
// ---------------------------------------------------------------------------------------------
// Qimir, Everyone Has a Weakness
A.HMW_196 = { defeated: (st, c) => {
  if (!P(st, c.p).deck.length || !yn(st, c.p, 'Qimir: discard the top card of your deck (if it isn\'t Villainy, give a Weakness token to an enemy unit)?', { src: c.me })) return;
  const [d] = discardTop(st, c.p, 1);
  if (d === undefined) return;
  say(st, `${seatName(st, c.p)} discards ${nameOf(st, d)} from their deck`);
  if (!hasAspect(st, d, 'Villainy')) { const t = pick(st, c, 'Give a Weakness token to an enemy unit', foes(st, c), { hint: 'foe' }); if (t !== null) giveWeak(st, t); }
} };
// Cid Scaleback, Can't Be Trusted
A.HMW_197 = { played: (st, c) => {
  const q = pickOpp(st, c, 'Which opponent chooses a unit they control?', { filter: x => units(st, x).length > 0 });
  if (!units(st, q).length) return;
  const t = pickUnit(st, q, 'Choose a unit you control (it gets a Weakness token)', units(st, q), { hint: 'sac' });
  if (t !== null) giveWeak(st, t);
} };
// Geonosian Picador
A.HMW_199 = { played: (st, c) => { beasts(st, c.p, 1); const t = pick(st, c, 'Give a Weakness token to a friendly unit', mine(st, c), { hint: 'sac' }); if (t !== null) giveWeak(st, t); } };
// Rish Loo, Traitorous Minister (Hidden: from the card data): control goes back at the start of the next regroup phase
DELAYED.hmw200 = { label: 'Rish Loo: its owner takes control of the unit again', run: (st, f) => { if (isUnit(st, f.u) && ctrlOf(st, f.u) !== card(st, f.u).own) takeControl(st, f.u, card(st, f.u).own); } };
A.HMW_200 = { played: (st, c) => {
  const t = pick(st, c, 'Take control of an enemy non-leader unit with a Weakness token on it', foes(st, c).filter(u => nonLeader(st, u) && card(st, u).wk > 0), { hint: 'foe' });
  if (t === null) return;
  takeControl(st, t, c.p);
  addFx(st, { k: 'delayed', ev: 'regroupStart', p: c.p, name: 'hmw200', u: t });
} };
// Inferno Squad, We can Grieve Later
const inferno = (st, c) => { const t = pick(st, c, 'You may deal 1 damage to a unit and give a Weakness token to it', all(st), { may: true, hint: 'foe' }); if (t === null) return; damage(st, t, 1); if (isUnit(st, t)) giveWeak(st, t); };
A.HMW_202 = { played: inferno, defeated: inferno };
// Victor Squadron, In Attack Formation
A.HMW_203 = { entersReady: true };
// Nightbrother, Maul's Gauntlet: the unit played from the discard pile is defeated at the start of the next regroup phase
DELAYED.hmw204 = { label: 'Nightbrother: defeat the unit played from the discard pile', run: (st, f) => { if (isUnit(st, f.u)) defeat(st, f.u); } };
A.HMW_204 = { played: (st, c) => {
  const u = pick(st, c, 'You may play a unit from your discard pile (it costs 3 less and enters play ready; defeated at the next regroup phase)', P(st, c.p).disc.filter(x => unitCard(st, x) && canPlay(st, c.p, x, { reduce: 3 })), { may: true, hint: 'best' });
  if (u === null) return;
  playCard(st, c.p, u, { reduce: 3, ready: true });
  if (isUnit(st, u)) addFx(st, { k: 'delayed', ev: 'regroupStart', p: c.p, name: 'hmw204', u });
} };
// Intelligence Agency (Fortify): "You may look at the top card of your deck at any time" — its controller is shown the top
// card whenever the action or regroup phase starts and after they draw (peek); When Played: look at an opponent's hand
const agencyLook = (st, c) => { const top = topCards(st, c.p, 1)[0]; if (top !== undefined) peek(st, c.p, [top]); };
A.HMW_205 = {
  played: (st, c) => {
    agencyLook(st, c);
    const q = pickOpp(st, c, 'Look at whose hand?');
    say(st, `${seatName(st, c.p)} looks at ${seatName(st, q)}'s hand`); peek(st, c.p, P(st, q).hand.slice());
    const t = pick(st, c, `You may discard a card from ${seatName(st, q)}'s hand (they draw a card)`, P(st, q).hand, { may: true, hint: 'best' });
    if (t !== null) { discardFromHand(st, q, t); draw(st, q, 1); }
  },
  when: [
    { ev: 'phaseStart', if: (st, c) => host(st, c.me) !== undefined, run: agencyLook },
    { ev: 'regroupStart', if: (st, c) => host(st, c.me) !== undefined, run: agencyLook },
    { ev: 'drew', if: (st, c) => host(st, c.me) !== undefined && c.ev.p === c.p, run: agencyLook },
  ],
};
// The Tarkin Doctrine (Fortify)
A.HMW_206 = {
  played: (st, c) => {
    if (!units(st, c.p).concat(leadersHome(st, c.p)).some(u => nameOf(st, u) === 'Grand Moff Tarkin' || nameOf(st, u).startsWith('Grand Moff Tarkin'))) return;
    const t = pick(st, c, 'Give an enemy unit -3/-0 for this phase', foes(st, c), { hint: 'foe' }); if (t !== null) stFx(st, t, -3, 0);
  },
  when: [{ ev: 'played', if: (st, c) => host(st, c.me) !== undefined && c.ev.p === c.p && c.ev.u !== c.me && hasTrait(st, c.ev.u, 'Fortification') && foes(st, c).length > 0, run: (st, c) => {
    const t = pick(st, c, 'Exhaust an enemy unit', foes(st, c), { hint: 'foe' }); if (t !== null) { exhaust(st, t); say(st, `${nameOf(st, t)} is exhausted`); }
  } }],
};
// Maim
E('HMW_207', (st, c) => { const t = pick(st, c, 'Deal 1 damage to a unit and exhaust it', all(st), { hint: 'foe' }); if (t === null) return; damage(st, t, 1); if (isUnit(st, t)) { exhaust(st, t); say(st, `${nameOf(st, t)} is exhausted`); } });
// Luke Skywalker, Dreaming Farmboy (Raid 1: from the card data)
A.HMW_208 = { entersReady: st => G(st).round === 1 };
// Corona Squadron X-Wing
A.HMW_209 = { attack: (st, c) => { if (P(st, c.p).res.some(r => card(st, r).x) && yn(st, c.p, 'Corona Squadron X-Wing: ready a resource?', { src: c.me })) readyResOf(st, c, 1); } };
// Sol, Compassionate Guardian (Shielded: from the card data)
A.HMW_210 = { attack: (st, c) => { kwFx(st, c.me, { sentinel: true }); say(st, `${nameOf(st, c.me)} gains Sentinel for this phase`); } };
// Tech, I Thought it Was Obvious: "dealt damage and survives" (unitDamaged comes before the defeat check)
A.HMW_211 = { when: [{ ev: 'unitDamaged', if: (st, c) => c.ev.u === c.me && c.ev.n > 0 && isUnit(st, c.me) && remaining(st, c.me) > 0, run: (st, c) => { const t = pick(st, c, 'You may exhaust a unit', all(st), { may: true, hint: 'foe' }); if (t !== null) { exhaust(st, t); say(st, `${nameOf(st, t)} is exhausted`); } } }] };
// The Chieftain, Here Since the Oceans Dried: a defending Tusken unit's whole Raid, gained too (itself included, as
// Forceteki counts it); chiefIn keeps the defender's own bonus out while its Raid is read
let chiefIn = false;
A.HMW_212 = { stat: (st, s, u) => {
  const p = ctrlOf(st, s);
  const own = u === s ? units(st, p).filter(x => x !== s && hasTrait(st, x, 'Tusken')).length : 0;
  const a = atkNow(st);
  let n = 0;
  if (!chiefIn && a && ctrlOf(st, u) === p && hasTrait(st, u, 'Tusken') && (a.t === u || a.t2 === u)) {
    chiefIn = true;
    try { n = kwOf(st, u).raid || 0; } finally { chiefIn = false; }
  }
  return own || n ? { ...(own ? { kw: { raid: own } } : {}), ...(n ? { p: n } : {}) } : null;
} };
// Phee Genoa, Liberator of Ancient Wonders (Hidden: from the card data)
A.HMW_214 = { when: [{ ev: 'leaderDeployed', if: (st, c) => ctrlOf(st, c.ev.u) !== c.p && !c.ev.pilot && isUnit(st, c.ev.u), run: (st, c) => {
  const q = ctrlOf(st, c.ev.u);
  if (canPayN(st, q) >= 2 && yn(st, q, `Phee Genoa: pay 2 (or ${nameOf(st, c.ev.u)} is exhausted)?`, { yes: 'Pay 2', no: 'Exhaust it' })) pay(st, q, 2);
  else { exhaust(st, c.ev.u); say(st, `${nameOf(st, c.ev.u)} is exhausted`); }
} }] };
// L3-37, We're Programmed to Learn: once each phase (ph.l337)
A.HMW_215 = { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'event' && (c.ev.printed ?? costOfCard(st, c.ev.u)) <= 3 && !(ph(st).l337 || []).includes(c.me) && card(st, c.ev.u).z === 'disc' && canPlay(st, c.p, c.ev.u, { free: true }), may: 'play that event again from your discard pile for free', run: (st, c) => {
  (ph(st).l337 ||= []).push(c.me);
  playCard(st, c.p, c.ev.u, { free: true });
} }] };
// Insurgent Camp (Fortify)
A.HMW_216 = { when: [{ ev: 'played', if: (st, c) => host(st, c.me) !== undefined && c.ev.p === c.p && c.ev.t === 'unit' && isUnit(st, c.ev.u) && power(st, c.ev.u) <= 3, may: 'defeat Insurgent Camp to ready that unit', run: (st, c) => { defeatUpgrade(st, { k: 'up', u: host(st, c.me), up: c.me }); ready(st, c.ev.u); } }] };
// Don't Touch Anything
E('HMW_217', (st, c) => { const fs = foes(st, c); if (!fs.length) return; const t = fs[Math.floor(rnd(st) * fs.length)]; say(st, `${nameOf(st, t)} is chosen at random`); damage(st, t, 3); });
// New Tactics
E('HMW_218', (st, c) => {
  const t = pick(st, c, 'Choose a non-leader unit (its owner puts it on the top or bottom of their deck)', all(st).filter(x => nonLeader(st, x)), { hint: 'foe' });
  if (t === null) return;
  const own = card(st, t).own;
  const v = choose(st, own, `Put ${nameOf(st, t)} on`, [['top', 'The top of your deck'], ['bottom', 'The bottom of your deck']]).slice(1);
  if (isToken(st, t)) { defeat(st, t); return; }
  moveTo(st, t, v === 'bottom' ? 'deckBottom' : 'deck'); say(st, `${nameOf(st, t)} goes to the ${v} of ${seatName(st, own)}'s deck`);
  ph(st).left.push({ u: t, ctrl: ctrlOf(st, t) });
});
const isToken = (st, u) => data(st, u).t === 'tokenUnit';
// Teeka, You're in Luck
A.HMW_221 = { played: (st, c) => {
  const v = choose(st, c.p, 'Teeka: choose one', [['give', 'Give a unit Sentinel for this phase'], ['lose', 'A unit loses Sentinel for this phase']]).slice(1);
  const t = pick(st, c, v === 'give' ? 'Give a unit Sentinel for this phase' : 'A unit loses Sentinel for this phase', all(st), { hint: v === 'give' ? 'ally' : 'foe' });
  if (t === null) return;
  if (v === 'give') { kwFx(st, t, { sentinel: true }); say(st, `${nameOf(st, t)} gains Sentinel for this phase`); }
  else { addFx(st, { k: 'loseKw', u: t, kw: ['sentinel'], until: 'phase' }); say(st, `${nameOf(st, t)} loses Sentinel for this phase`); }
} };
// Sandcrawler Sales Team (Saboteur: from the card data)
A.HMW_222 = { played: (st, c) => {
  if (!baseHas(st, c.p, 'Tatooine')) return;
  const it = pickUpgrade(st, c.p, 'You may return an upgrade that costs 3 or less to its owner\'s hand', all(st), { may: true, filter: upCostsAtMost(st, 3), hint: 'foe' });
  if (it) upToHand(st, it);
} };
// Therm Scissorpunch, Boastful Gambler
A.HMW_223 = { when: [{ ev: 'phaseStart', run: (st, c) => {
  const q = pickOpp(st, c, 'Reveal the top card of which opponent\'s deck?');
  const tops = [topCards(st, c.p, 1)[0], topCards(st, q, 1)[0]].filter(u => u !== undefined);
  reveal(st, c.p, tops); say(st, `${seatName(st, c.p)} reveals ${tops.map(x => nameOf(st, x)).join(' and ')}`);
  const n = tops.filter(u => costOfCard(st, u) >= 3).length;
  if (n && isUnit(st, c.me)) stFx(st, c.me, -2 * n, -2 * n);
} }] };
// Boba Fett, Family Found (Ambush: from the card data): a friendly unit with Ambush enters play
const bobaGive = (st, c) => { kwFx(st, c.ev.u, { raid: 1, saboteur: true }); say(st, `${nameOf(st, c.ev.u)} gains Raid 1 and Saboteur for this phase`); };
A.HMW_225 = { when: [
  { ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'unit' && isUnit(st, c.ev.u) && kwOf(st, c.ev.u).ambush, run: bobaGive },
  { ev: 'created', if: (st, c) => c.ev.p === c.p && isUnit(st, c.ev.u) && kwOf(st, c.ev.u).ambush, run: bobaGive },
  { ev: 'entered', if: (st, c) => c.ev.p === c.p && isUnit(st, c.ev.u) && kwOf(st, c.ev.u).ambush, run: bobaGive },   // rescued, ejected (core.js)
] };
// Lakeside Shaaks
A.HMW_228 = { played: (st, c) => { if (P(st, c.p).res.some(r => card(st, r).x)) readyResOf(st, c, 1); } };
// Raiding Party (Raid 6: from the card data)
A.HMW_230 = { played: (st, c) => {
  if (!(others(st, c).some(u => hasTrait(st, u, 'Tusken')) || baseHas(st, c.p, 'Tatooine'))) return;
  const t = pick(st, c, 'You may exhaust a ground unit', all(st).filter(x => ground(st, x)), { may: true, hint: 'foe' }); if (t !== null) { exhaust(st, t); say(st, `${nameOf(st, t)} is exhausted`); }
} };
// Dragonboat Freighter
A.HMW_231 = { played: (st, c) => { const t = mayWeak(st, c, all(st)); if (t !== null && isUnit(st, t) && data(st, t).u) { exhaust(st, t); say(st, `${nameOf(st, t)} is exhausted`); } } };
// Mon Cal Cruiser: choose one
A.HMW_232 = { played: (st, c) => {
  const v = choose(st, c.p, 'Mon Cal Cruiser: choose one', [['attack', 'Attack with a unit (+2/+0 for this attack)'], ['hand', 'Look at an opponent\'s hand; you may discard a card from it (they draw)']]).slice(1);
  if (v === 'attack') { attackWith(st, c.p, { p: 2, prompt: 'Attack with a unit (+2/+0 for this attack)' }); return; }
  const q = pickOpp(st, c, 'Look at whose hand?');
  say(st, `${seatName(st, c.p)} looks at ${seatName(st, q)}'s hand`); peek(st, c.p, P(st, q).hand.slice());
  const t = pick(st, c, `You may discard a card from ${seatName(st, q)}'s hand (they draw a card)`, P(st, q).hand, { may: true, hint: 'best' });
  if (t !== null) { discardFromHand(st, q, t); draw(st, q, 1); }
} };
// Awakened Exogorth (Hidden: from the card data)
A.HMW_233 = { stat: (st, s, u) => { const a = atkNow(st); return a && a.u === s && (a.t === u || a.t2 === u) ? { p: -3 } : null; } };
// Ritual Dragon (Saboteur: from the card data): rules.js playCard / core.js createToken read unitsReady
A.HMW_234 = { unitsReady: (st, s, p) => baseHas(st, p, 'Tatooine') };
// Gaderffii Stick: "Attach to a non-Vehicle unit with 3 or less power" (rules.js upgradeHosts reads non-Vehicle; host: the power)
A.HMW_235 = { host: (st, h) => power(st, h) <= 3 };
// Booma Ball
A.HMW_236 = { played: (st, c) => { const it = pickUpgrade(st, c.p, 'You may return an upgrade that costs 3 or less to its owner\'s hand', all(st), { may: true, filter: upCostsAtMost(st, 3), hint: 'foe' }); if (it) upToHand(st, it); } };
// Easy Prey
E('HMW_237', (st, c) => { beasts(st, c.p, 1); const q = pickOpp(st, c, 'Which opponent creates a Beast token?'); const [b] = beasts(st, q, 1); if (b !== undefined) giveWeak(st, b); });
// Exploit Confidence
E('HMW_238', (st, c) => { const t = pick(st, c, 'Return a non-leader unit with 6 or more power to its owner\'s hand', all(st).filter(u => nonLeader(st, u) && power(st, u) >= 6), { hint: 'foe' }); if (t !== null) bounce(st, t); });
// Pounce: a reprint of LOF_224 (cards-hmw.js REPRINTS)
// Sandstorm
A.HMW_240 = { costSelf: (st, u, p) => (baseHas(st, p, 'Tatooine') ? -1 : 0), event: (st, c) => {
  const v = choose(st, c.p, 'Choose an arena', [['ground', 'The ground arena'], ['space', 'The space arena']]).slice(1);
  for (const u of foes(st, c).filter(x => arenaOf(st, x) === v && card(st, x).x)) giveWeak(st, u);
} };
// Howl
E('HMW_241', (st, c) => { beasts(st, c.p, 1); const t = pick(st, c, 'You may return a non-leader unit to its owner\'s hand', all(st).filter(x => nonLeader(st, x)), { may: true, hint: 'foe' }); if (t !== null) bounce(st, t); });

// ---------------------------------------------------------------------------------------------
// Villainy, Heroism, neutral
// ---------------------------------------------------------------------------------------------
// Occupation Officer
A.HMW_242 = { played: (st, c) => { if (resources(st, c.p) >= 6) mayWeak(st, c, all(st)); } };
// Sun Fac, Poggle's Second
A.HMW_243 = { played: (st, c) => { const t = pick(st, c, 'Give a unit Grit for this phase', all(st), { hint: 'ally' }); if (t !== null) { kwFx(st, t, { grit: true }); say(st, `${nameOf(st, t)} gains Grit for this phase`); } } };
// Separatist Harbinger: the opponent chooses
const harbinger = (st, c) => {
  const q = pickOpp(st, c, 'Which opponent chooses a unit or base they control?');
  const t = pickUnitOrBase(st, q, 'Choose a unit or base you control', units(st, q), { bases: [q], hint: 'sac' });
  if (t === null) return;
  const label = typeof t === 'string' ? `${seatName(st, q)}'s base` : nameOf(st, t);
  say(st, `${seatName(st, q)} chooses ${label}`);
  if (yn(st, c.p, `Deal 2 damage to ${label}?`)) hitAny(st, t, 2, c.p);
};
A.HMW_244 = { played: harbinger, attack: harbinger };
// Pyke Sarisa
A.HMW_246 = { played: (st, c) => { const t = pick(st, c, 'Give a unit Sentinel for this phase', all(st), { hint: 'ally' }); if (t !== null) { kwFx(st, t, { sentinel: true }); say(st, `${nameOf(st, t)} gains Sentinel for this phase`); } } };
// Surveillance Cruiser
A.HMW_247 = { played: (st, c) => { if (opponents(st, c.p).some(q => ['Endor', 'Kashyyyk', 'Naboo', 'Tatooine'].some(t => baseHas(st, q, t)))) draw(st, c.p, 1); } };
// Defoliator Tank (Overwhelm: from the card data)
A.HMW_248 = { attack: (st, c) => {
  const t = c.ev.t;
  if (t === 'base' || t === undefined || !isUnit(st, t) || hasTrait(st, t, 'Droid') || hasTrait(st, t, 'Vehicle')) return;
  if (canPayN(st, c.p) >= 2 && yn(st, c.p, `Defoliator Tank: pay 2 to give 2 Weakness tokens to ${nameOf(st, t)}?`, { src: c.me })) { pay(st, c.p, 2); giveWeak(st, t, 2); }
} };
// Frenzied Tri-Fighters
A.HMW_249 = { played: (st, c) => { const it = pickUpgrade(st, c.p, 'You may defeat an upgrade that costs 3 or less', all(st), { may: true, filter: upCostsAtMost(st, 3), hint: 'foe' }); if (it) defeatUpgrade(st, it); } };
// Imperial Cavalry
A.HMW_250 = { played: (st, c) => { beasts(st, c.p, 1); const t = pick(st, c, 'Deal 1 damage to an enemy unit', foes(st, c), { hint: 'foe' }); if (t !== null) damage(st, t, 1); } };
// Blockade Ship (Sentinel: from the card data)
A.HMW_251 = { stat: (st, s, u) => { const a = atkNow(st); return a && a.u === u && ctrlOf(st, u) !== ctrlOf(st, s) && ground(st, u) ? { p: -1 } : null; } };
// Villainous Ambition
A.HMW_252 = { played: (st, c) => { const h = c.ev.host; if (h === undefined || !hasAspect(st, h, 'Villainy')) return; const t = pick(st, c, 'You may deal 2 damage to a unit', all(st), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 2); } };
// Forced Pacification
E('HMW_253', (st, c) => {
  let n = 0;
  for (;;) { const t = pick(st, c, 'You may defeat a friendly unit (exhaust 2 enemy units for each)', mine(st, c), { may: true, hint: 'sac' }); if (t === null) break; if (defeat(st, t)) n++; }
  const got = [];
  for (let k = 0; k < 2 * n; k++) { const t = pick(st, c, `Exhaust an enemy unit (${k + 1} of ${2 * n})`, foes(st, c).filter(u => !got.includes(u)), { hint: 'foe' }); if (t === null) break; got.push(t); exhaust(st, t); say(st, `${nameOf(st, t)} is exhausted`); }
});
// C-3P0, Captivating Storyteller
A.HMW_255 = { played: (st, c) => {
  const e = pick(st, c, 'You may give an Ewok unit +2/+2 for this phase', all(st).filter(u => hasTrait(st, u, 'Ewok')), { may: true, hint: 'ally' }); if (e !== null) stFx(st, e, 2, 2);
  const r = pick(st, c, 'You may give a Rebel unit +2/+2 for this phase', all(st).filter(u => hasTrait(st, u, 'Rebel')), { may: true, hint: 'ally' }); if (r !== null) stFx(st, r, 2, 2);
} };
// Jedi Interceptor
A.HMW_256 = { stat: (st, s, u) => (u === s && resources(st, ctrlOf(st, s)) >= 6 ? { p: 2 } : null) };
// Ewok Archers
A.HMW_257 = { stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).some(x => x !== s && costOfCard(st, x) <= 3) ? { kw: { ambush: true } } : null) };
// Pack Guardian
A.HMW_259 = { stat: (st, s, u) => (u === s && !card(st, s).x ? { kw: { sentinel: true } } : null) };
// Queen Amidala, Retaking Theed (Restore 2: from the card data)
A.HMW_260 = { costSelf: (st, u, p) => (baseUpgrades(st, p).length ? -2 : 0) };
// Ben Kenobi, Don't Be Afraid
A.HMW_261 = {
  played: (st, c) => { const t = pick(st, c, 'You may exhaust a unit with 3 or less power', all(st).filter(u => power(st, u) <= 3), { may: true, hint: 'foe' }); if (t !== null) { exhaust(st, t); say(st, `${nameOf(st, t)} is exhausted`); } },
  attack: (st, c) => { const t = pick(st, c, 'You may heal 3 damage from another unit', all(st).filter(u => u !== c.me && isDamaged(st, u)), { may: true, hint: 'heal' }); if (t !== null) heal(st, t, 3); },
};
// Mylaya Rider
A.HMW_262 = { played: (st, c) => { beasts(st, c.p, 1); healBase(st, c.p, 2); } };
// Wrecker, Wrecking the Empire: each player chooses, then 3 damage to each chosen unit
A.HMW_263 = { played: (st, c) => {
  const got = [];
  for (const q of players(st)) { if (!units(st, q).length) continue; const t = pickUnit(st, q, 'Choose a unit you control (it is dealt 3 damage)', units(st, q), { hint: 'sac' }); if (t !== null) got.push(t); }
  for (const t of got) damage(st, t, 3, { defer: true });
  sweep(st);
} };
// Heroic Bravery
A.HMW_264 = { played: (st, c) => { const h = c.ev.host; if (h !== undefined && isUnit(st, h) && hasAspect(st, h, 'Heroism')) giveShield(st, h); } };
// Twi'lek Kalikori: Twi'lek units with combined cost 5 or less from the top 8, each played for free
A.HMW_265 = { played: (st, c) => {
  const h = c.ev.host;
  if (h === undefined || !hasTrait(st, h, 'Twi\'lek')) return;
  const top = topCards(st, c.p, 8); peek(st, c.p, top);
  const got = []; let sum = 0;
  for (;;) {
    const cs = top.filter(u => !got.includes(u) && unitCard(st, u) && hasTrait(st, u, 'Twi\'lek') && sum + costOfCard(st, u) <= 5);
    const u = pick(st, c, `You may choose a Twi'lek unit to play for free (combined cost ${sum} of up to 5)`, cs, { may: true, hint: 'best' });
    if (u === null) break;
    got.push(u); sum += costOfCard(st, u);
  }
  bottomRandom(st, top.filter(u => !got.includes(u)));
  for (const u of got) if (canPlay(st, c.p, u, { free: true })) playCard(st, c.p, u, { free: true });
} };
// Familiar Strategem
E('HMW_266', (st, c) => { attackWith(st, c.p, { bonusFn: u => (units(st, ctrlOf(st, u)).some(x => x !== u && traitsOf(st, x).some(t => traitsOf(st, u).includes(t))) ? 2 : 0), prompt: 'Attack with a unit (+2/+0 if it shares a Trait with another friendly unit)' }); });
// Renew
E('HMW_267', (st, c) => {
  const it = pickUpgrade(st, c.p, 'You may defeat a Condition upgrade', all(st), { may: true, filter: x => (x.k === 'up' ? hasTrait(st, x.up, 'Condition') : x.k === 'wk'), hint: 'foe' });
  if (it) defeatUpgrade(st, it);
  healBase(st, c.p, 3);
});
// Wild Space Wanderer
A.HMW_270 = { played: (st, c) => {
  const ups = players(st).flatMap(q => baseUpgrades(st, q).map(up => ({ q, up })));
  if (!ups.length) return;
  const v = choose(st, c.p, 'You may defeat an upgrade on a base', [...ups.map(x => [String(x.up), `${seatName(st, x.q)}'s base: ${nameOf(st, x.up)}`]), ['none', 'No']]).slice(1);
  if (v === 'none') return;
  const up = Number(v);
  defeatUpgrade(st, { k: 'up', u: card(st, up).on, up });
} };
// Landing Pad (Fortify): friendly space units get +1/+0
A.HMW_271 = { stat: (st, s, u) => (ctrlOf(st, u) === ctrlOf(st, s) && arenaOf(st, u) === 'space' ? { p: 1 } : null) };
// Growth
E('HMW_272', (st, c) => { beasts(st, c.p, 1); healBase(st, c.p, 3); draw(st, c.p, 1); });
