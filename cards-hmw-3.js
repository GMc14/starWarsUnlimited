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

const unitCard = u => data(u).t === 'unit';
const others = c => mine(c).filter(u => u !== c.me);
const baseHas = (p, tr) => hasTrait(P(p).base, tr);
const mayWeak = (c, cands, prompt = 'You may give a Weakness token to a unit', n = 1) => { const t = pick(c, prompt, cands, { may: true, hint: 'foe' }); if (t !== null) giveWeak(t, n); return t; };
/** Return an upgrade card to its owner's hand (a token chosen this way ceases to exist). */
function upToHand(it) {
  if (it.k === 'up') { const n = nameOf(it.up); if (detach(it.up, 'hand') !== false) say(`${n} returns to its owner's hand`); return; }
  const c = card(it.u); c[it.k]--; say(`${it.label} on ${nameOf(it.u)} is returned to hand and ceases to exist`);
}
/** An upgrade (card or token) that costs n or less, anywhere (tokens cost 0). */
const upCostsAtMost = n => it => (it.k === 'up' ? costOfCard(it.up) <= n : true);

// Arena Nexu, Starved for Prey (Grit: from the card data)
A.HMW_182 = { attack: c => {
  if (card(c.me).nx === G().round) return;
  const t = pick(c, 'You may deal 3 damage to a friendly Creature unit (and ready Arena Nexu)', mine(c).filter(u => hasTrait(u, 'Creature')), { may: true, hint: 'sac' });
  if (t === null) return;
  card(c.me).nx = G().round;
  damage(t, 3);
  if (isUnit(c.me)) ready(c.me);
} };
// Aggrocrab
A.HMW_184 = { costSelf: (u, p) => (hasInitiative(p) ? -1 : 0) };
// Ty Yorrick, Monster Hunter: core.js damage / damageBase read dmgPlus (asked each time)
A.HMW_185 = { dmgPlus: true, attack: c => { const t = pick(c, 'You may deal 1 damage to a Creature unit', all().filter(u => hasTrait(u, 'Creature')), { may: true, hint: 'foe' }); if (t !== null) damage(t, 1); } };
// Mining Guild Trespasser
A.HMW_186 = { played: c => {
  if (!yn(c.p, 'Mining Guild Trespasser: deal 2 damage to a base and 2 damage to an enemy unit?', { src: c.me })) return;
  const b = pickUnitOrBase(c.p, 'Deal 2 damage to a base', [], { hint: 'foe' }); if (b !== null) hitAny(b, 2, c.p);
  const t = pick(c, 'Deal 2 damage to an enemy unit', foes(c), { hint: 'foe' }); if (t !== null) damage(t, 2);
} };
// Giant Gorax (Overwhelm: from the card data): each opponent chooses one
const gorax = c => {
  if (!baseHas(c.p, 'Endor')) return;
  for (const q of opps(c)) {
    const v = choose(q, 'Giant Gorax: choose one', [['dmg', `${seatName(c.p)} deals 3 damage to a unit or base you control`], ['lose', 'Discard a card from your hand and defeat a resource you control']]).slice(1);
    say(`${seatName(q)} chooses: ${v === 'dmg' ? '3 damage to a unit or base they control' : 'discard a card and defeat a resource'}`);
    if (v === 'dmg') { const t = pickUnitOrBase(c.p, `Deal 3 damage to a unit or base ${seatName(q)} controls`, units(q), { bases: [q], hint: 'foe' }); if (t !== null) hitAny(t, 3, c.p); continue; }
    if (P(q).hand.length) { const d = pickUnit(q, 'Discard a card from your hand', P(q).hand, { hint: 'worst' }); if (d !== null) discardFromHand(q, d); }
    if (P(q).res.length) { const r = pickUnit(q, 'Defeat a resource you control', P(q).res, { hint: 'res' }); if (r !== null) { moveTo(r, 'disc'); say(`${seatName(q)} defeats a resource`); } }
  }
};
A.HMW_188 = { attack: gorax, defeated: gorax };
// Neebray Manta
A.HMW_189 = { played: c => draw(c.p, 3) };
// Enraged (Raid 2 for the attached unit)
A.HMW_190 = { stat: (s, u) => (host(s) === u ? { kw: { raid: 2 } } : null) };
// Hunter's Instinct
A.HMW_191 = { stat: (s, u) => (host(s) === u && hasTrait(u, 'Creature') ? { kw: { grit: true } } : null) };
// Volley Fire: a friendly unit deals damage equal to its Raid
E('HMW_192', c => {
  const f = pick(c, 'Choose a friendly unit (it deals damage equal to its Raid to an enemy unit)', mine(c).filter(u => (kwOf(u).raid || 0) > 0), { hint: 'ally' });
  if (f === null) return;
  const t = pick(c, `${nameOf(f)} deals ${kwOf(f).raid} damage to an enemy unit`, foes(c), { hint: 'foe' }); if (t !== null) damage(t, kwOf(f).raid, { src: f });
});
// Nightfall
E('HMW_193', c => {
  const t = pick(c, 'Deal 1 damage to an enemy unit', foes(c), { hint: 'foe' }); if (t !== null) damage(t, 1);
  if (baseHas(c.p, 'Endor') && mine(c).some(u => canAttackU(u))) attackWith(c.p, { p: 2, may: true, prompt: 'You may attack with a unit (+2/+0 for this attack)' });
});
// Run Amok
E('HMW_194', c => {
  beasts(c.p, 1);
  const f = pick(c, 'Deal 1 damage to a friendly ground unit', mine(c).filter(ground), { hint: 'sac' }); if (f !== null) damage(f, 1);
  const t = pick(c, 'Deal 1 damage to an enemy ground unit', foes(c).filter(ground), { hint: 'foe' }); if (t !== null) damage(t, 1);
});
// Catch the Scent
E('HMW_195', c => { const bs = beasts(c.p, 2); const t = pick(c, 'Ready 1 of the Beast tokens', bs.filter(isUnit), { hint: 'ally' }); if (t !== null) ready(t); });

// ---------------------------------------------------------------------------------------------
// Cunning
// ---------------------------------------------------------------------------------------------
// Qimir, Everyone Has a Weakness
A.HMW_196 = { defeated: c => {
  if (!P(c.p).deck.length || !yn(c.p, 'Qimir: discard the top card of your deck (if it isn\'t Villainy, give a Weakness token to an enemy unit)?', { src: c.me })) return;
  const [d] = discardTop(c.p, 1);
  if (d === undefined) return;
  say(`${seatName(c.p)} discards ${nameOf(d)} from their deck`);
  if (!hasAspect(d, 'Villainy')) { const t = pick(c, 'Give a Weakness token to an enemy unit', foes(c), { hint: 'foe' }); if (t !== null) giveWeak(t); }
} };
// Cid Scaleback, Can't Be Trusted
A.HMW_197 = { played: c => {
  const q = pickOpp(c, 'Which opponent chooses a unit they control?', { filter: x => units(x).length > 0 });
  if (!units(q).length) return;
  const t = pickUnit(q, 'Choose a unit you control (it gets a Weakness token)', units(q), { hint: 'sac' });
  if (t !== null) giveWeak(t);
} };
// Geonosian Picador
A.HMW_199 = { played: c => { beasts(c.p, 1); const t = pick(c, 'Give a Weakness token to a friendly unit', mine(c), { hint: 'sac' }); if (t !== null) giveWeak(t); } };
// Rish Loo, Traitorous Minister (Hidden: from the card data): control goes back at the start of the next regroup phase
DELAYED.hmw200 = { label: 'Rish Loo: its owner takes control of the unit again', run: f => { if (isUnit(f.u) && ctrlOf(f.u) !== card(f.u).own) takeControl(f.u, card(f.u).own); } };
A.HMW_200 = { played: c => {
  const t = pick(c, 'Take control of an enemy non-leader unit with a Weakness token on it', foes(c).filter(u => nonLeader(u) && card(u).wk > 0), { hint: 'foe' });
  if (t === null) return;
  takeControl(t, c.p);
  addFx({ k: 'delayed', ev: 'regroupStart', p: c.p, name: 'hmw200', u: t });
} };
// Inferno Squad, We can Grieve Later
const inferno = c => { const t = pick(c, 'You may deal 1 damage to a unit and give a Weakness token to it', all(), { may: true, hint: 'foe' }); if (t === null) return; damage(t, 1); if (isUnit(t)) giveWeak(t); };
A.HMW_202 = { played: inferno, defeated: inferno };
// Victor Squadron, In Attack Formation
A.HMW_203 = { entersReady: true };
// Nightbrother, Maul's Gauntlet: the unit played from the discard pile is defeated at the start of the next regroup phase
DELAYED.hmw204 = { label: 'Nightbrother: defeat the unit played from the discard pile', run: f => { if (isUnit(f.u)) defeat(f.u); } };
A.HMW_204 = { played: c => {
  const u = pick(c, 'You may play a unit from your discard pile (it costs 3 less and enters play ready; defeated at the next regroup phase)', P(c.p).disc.filter(x => unitCard(x) && canPlay(c.p, x, { reduce: 3 })), { may: true, hint: 'best' });
  if (u === null) return;
  playCard(c.p, u, { reduce: 3, ready: true });
  if (isUnit(u)) addFx({ k: 'delayed', ev: 'regroupStart', p: c.p, name: 'hmw204', u });
} };
// Intelligence Agency (Fortify): "You may look at the top card of your deck at any time" — its controller is shown the top
// card whenever the action or regroup phase starts and after they draw (peek); When Played: look at an opponent's hand
const agencyLook = c => { const top = topCards(c.p, 1)[0]; if (top !== undefined) peek(c.p, [top]); };
A.HMW_205 = {
  played: c => {
    agencyLook(c);
    const q = pickOpp(c, 'Look at whose hand?');
    say(`${seatName(c.p)} looks at ${seatName(q)}'s hand`); peek(c.p, P(q).hand.slice());
    const t = pick(c, `You may discard a card from ${seatName(q)}'s hand (they draw a card)`, P(q).hand, { may: true, hint: 'best' });
    if (t !== null) { discardFromHand(q, t); draw(q, 1); }
  },
  when: [
    { ev: 'phaseStart', if: c => host(c.me) !== undefined, run: agencyLook },
    { ev: 'regroupStart', if: c => host(c.me) !== undefined, run: agencyLook },
    { ev: 'drew', if: c => host(c.me) !== undefined && c.ev.p === c.p, run: agencyLook },
  ],
};
// The Tarkin Doctrine (Fortify)
A.HMW_206 = {
  played: c => {
    if (!units(c.p).concat(leadersHome(c.p)).some(u => nameOf(u) === 'Grand Moff Tarkin' || nameOf(u).startsWith('Grand Moff Tarkin'))) return;
    const t = pick(c, 'Give an enemy unit -3/-0 for this phase', foes(c), { hint: 'foe' }); if (t !== null) stFx(t, -3, 0);
  },
  when: [{ ev: 'played', if: c => host(c.me) !== undefined && c.ev.p === c.p && c.ev.u !== c.me && hasTrait(c.ev.u, 'Fortification') && foes(c).length > 0, run: c => {
    const t = pick(c, 'Exhaust an enemy unit', foes(c), { hint: 'foe' }); if (t !== null) { exhaust(t); say(`${nameOf(t)} is exhausted`); }
  } }],
};
// Maim
E('HMW_207', c => { const t = pick(c, 'Deal 1 damage to a unit and exhaust it', all(), { hint: 'foe' }); if (t === null) return; damage(t, 1); if (isUnit(t)) { exhaust(t); say(`${nameOf(t)} is exhausted`); } });
// Luke Skywalker, Dreaming Farmboy (Raid 1: from the card data)
A.HMW_208 = { entersReady: () => G().round === 1 };
// Corona Squadron X-Wing
A.HMW_209 = { attack: c => { if (P(c.p).res.some(r => card(r).x) && yn(c.p, 'Corona Squadron X-Wing: ready a resource?', { src: c.me })) readyResOf(c, 1); } };
// Sol, Compassionate Guardian (Shielded: from the card data)
A.HMW_210 = { attack: c => { kwFx(c.me, { sentinel: true }); say(`${nameOf(c.me)} gains Sentinel for this phase`); } };
// Tech, I Thought it Was Obvious: "dealt damage and survives" (unitDamaged comes before the defeat check)
A.HMW_211 = { when: [{ ev: 'unitDamaged', if: c => c.ev.u === c.me && c.ev.n > 0 && isUnit(c.me) && remaining(c.me) > 0, run: c => { const t = pick(c, 'You may exhaust a unit', all(), { may: true, hint: 'foe' }); if (t !== null) { exhaust(t); say(`${nameOf(t)} is exhausted`); } } }] };
// The Chieftain, Here Since the Oceans Dried: a defending Tusken unit's whole Raid, gained too (itself included, as
// Forceteki counts it); chiefIn keeps the defender's own bonus out while its Raid is read
let chiefIn = false;
A.HMW_212 = { stat: (s, u) => {
  const p = ctrlOf(s);
  const own = u === s ? units(p).filter(x => x !== s && hasTrait(x, 'Tusken')).length : 0;
  const a = atkNow();
  let n = 0;
  if (!chiefIn && a && ctrlOf(u) === p && hasTrait(u, 'Tusken') && (a.t === u || a.t2 === u)) {
    chiefIn = true;
    try { n = kwOf(u).raid || 0; } finally { chiefIn = false; }
  }
  return own || n ? { ...(own ? { kw: { raid: own } } : {}), ...(n ? { p: n } : {}) } : null;
} };
// Phee Genoa, Liberator of Ancient Wonders (Hidden: from the card data)
A.HMW_214 = { when: [{ ev: 'leaderDeployed', if: c => ctrlOf(c.ev.u) !== c.p && !c.ev.pilot && isUnit(c.ev.u), run: c => {
  const q = ctrlOf(c.ev.u);
  if (canPayN(q) >= 2 && yn(q, `Phee Genoa: pay 2 (or ${nameOf(c.ev.u)} is exhausted)?`, { yes: 'Pay 2', no: 'Exhaust it' })) pay(q, 2);
  else { exhaust(c.ev.u); say(`${nameOf(c.ev.u)} is exhausted`); }
} }] };
// L3-37, We're Programmed to Learn: once each phase (ph.l337)
A.HMW_215 = { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.t === 'event' && (c.ev.printed ?? costOfCard(c.ev.u)) <= 3 && !(ph().l337 || []).includes(c.me) && card(c.ev.u).z === 'disc' && canPlay(c.p, c.ev.u, { free: true }), may: 'play that event again from your discard pile for free', run: c => {
  (ph().l337 ||= []).push(c.me);
  playCard(c.p, c.ev.u, { free: true });
} }] };
// Insurgent Camp (Fortify)
A.HMW_216 = { when: [{ ev: 'played', if: c => host(c.me) !== undefined && c.ev.p === c.p && c.ev.t === 'unit' && isUnit(c.ev.u) && power(c.ev.u) <= 3, may: 'defeat Insurgent Camp to ready that unit', run: c => { defeatUpgrade({ k: 'up', u: host(c.me), up: c.me }); ready(c.ev.u); } }] };
// Don't Touch Anything
E('HMW_217', c => { const fs = foes(c); if (!fs.length) return; const t = fs[Math.floor(rnd() * fs.length)]; say(`${nameOf(t)} is chosen at random`); damage(t, 3); });
// New Tactics
E('HMW_218', c => {
  const t = pick(c, 'Choose a non-leader unit (its owner puts it on the top or bottom of their deck)', all().filter(nonLeader), { hint: 'foe' });
  if (t === null) return;
  const own = card(t).own;
  const v = choose(own, `Put ${nameOf(t)} on`, [['top', 'The top of your deck'], ['bottom', 'The bottom of your deck']]).slice(1);
  if (isToken(t)) { defeat(t); return; }
  moveTo(t, v === 'bottom' ? 'deckBottom' : 'deck'); say(`${nameOf(t)} goes to the ${v} of ${seatName(own)}'s deck`);
  ph().left.push({ u: t, ctrl: ctrlOf(t) });
});
const isToken = u => data(u).t === 'tokenUnit';
// Teeka, You're in Luck
A.HMW_221 = { played: c => {
  const v = choose(c.p, 'Teeka: choose one', [['give', 'Give a unit Sentinel for this phase'], ['lose', 'A unit loses Sentinel for this phase']]).slice(1);
  const t = pick(c, v === 'give' ? 'Give a unit Sentinel for this phase' : 'A unit loses Sentinel for this phase', all(), { hint: v === 'give' ? 'ally' : 'foe' });
  if (t === null) return;
  if (v === 'give') { kwFx(t, { sentinel: true }); say(`${nameOf(t)} gains Sentinel for this phase`); }
  else { addFx({ k: 'loseKw', u: t, kw: ['sentinel'], until: 'phase' }); say(`${nameOf(t)} loses Sentinel for this phase`); }
} };
// Sandcrawler Sales Team (Saboteur: from the card data)
A.HMW_222 = { played: c => {
  if (!baseHas(c.p, 'Tatooine')) return;
  const it = pickUpgrade(c.p, 'You may return an upgrade that costs 3 or less to its owner\'s hand', all(), { may: true, filter: upCostsAtMost(3), hint: 'foe' });
  if (it) upToHand(it);
} };
// Therm Scissorpunch, Boastful Gambler
A.HMW_223 = { when: [{ ev: 'phaseStart', run: c => {
  const q = pickOpp(c, 'Reveal the top card of which opponent\'s deck?');
  const tops = [topCards(c.p, 1)[0], topCards(q, 1)[0]].filter(u => u !== undefined);
  reveal(c.p, tops); say(`${seatName(c.p)} reveals ${tops.map(nameOf).join(' and ')}`);
  const n = tops.filter(u => costOfCard(u) >= 3).length;
  if (n && isUnit(c.me)) stFx(c.me, -2 * n, -2 * n);
} }] };
// Boba Fett, Family Found (Ambush: from the card data): a friendly unit with Ambush enters play
const bobaGive = c => { kwFx(c.ev.u, { raid: 1, saboteur: true }); say(`${nameOf(c.ev.u)} gains Raid 1 and Saboteur for this phase`); };
A.HMW_225 = { when: [
  { ev: 'played', if: c => c.ev.p === c.p && c.ev.t === 'unit' && isUnit(c.ev.u) && kwOf(c.ev.u).ambush, run: bobaGive },
  { ev: 'created', if: c => c.ev.p === c.p && isUnit(c.ev.u) && kwOf(c.ev.u).ambush, run: bobaGive },
  { ev: 'entered', if: c => c.ev.p === c.p && isUnit(c.ev.u) && kwOf(c.ev.u).ambush, run: bobaGive },   // rescued, ejected (core.js)
] };
// Lakeside Shaaks
A.HMW_228 = { played: c => { if (P(c.p).res.some(r => card(r).x)) readyResOf(c, 1); } };
// Raiding Party (Raid 6: from the card data)
A.HMW_230 = { played: c => {
  if (!(others(c).some(u => hasTrait(u, 'Tusken')) || baseHas(c.p, 'Tatooine'))) return;
  const t = pick(c, 'You may exhaust a ground unit', all().filter(ground), { may: true, hint: 'foe' }); if (t !== null) { exhaust(t); say(`${nameOf(t)} is exhausted`); }
} };
// Dragonboat Freighter
A.HMW_231 = { played: c => { const t = mayWeak(c, all()); if (t !== null && isUnit(t) && data(t).u) { exhaust(t); say(`${nameOf(t)} is exhausted`); } } };
// Mon Cal Cruiser: choose one
A.HMW_232 = { played: c => {
  const v = choose(c.p, 'Mon Cal Cruiser: choose one', [['attack', 'Attack with a unit (+2/+0 for this attack)'], ['hand', 'Look at an opponent\'s hand; you may discard a card from it (they draw)']]).slice(1);
  if (v === 'attack') { attackWith(c.p, { p: 2, prompt: 'Attack with a unit (+2/+0 for this attack)' }); return; }
  const q = pickOpp(c, 'Look at whose hand?');
  say(`${seatName(c.p)} looks at ${seatName(q)}'s hand`); peek(c.p, P(q).hand.slice());
  const t = pick(c, `You may discard a card from ${seatName(q)}'s hand (they draw a card)`, P(q).hand, { may: true, hint: 'best' });
  if (t !== null) { discardFromHand(q, t); draw(q, 1); }
} };
// Awakened Exogorth (Hidden: from the card data)
A.HMW_233 = { stat: (s, u) => { const a = atkNow(); return a && a.u === s && (a.t === u || a.t2 === u) ? { p: -3 } : null; } };
// Ritual Dragon (Saboteur: from the card data): rules.js playCard / core.js createToken read unitsReady
A.HMW_234 = { unitsReady: (s, p) => baseHas(p, 'Tatooine') };
// Gaderffii Stick: "Attach to a non-Vehicle unit with 3 or less power" (rules.js upgradeHosts reads non-Vehicle; host: the power)
A.HMW_235 = { host: h => power(h) <= 3 };
// Booma Ball
A.HMW_236 = { played: c => { const it = pickUpgrade(c.p, 'You may return an upgrade that costs 3 or less to its owner\'s hand', all(), { may: true, filter: upCostsAtMost(3), hint: 'foe' }); if (it) upToHand(it); } };
// Easy Prey
E('HMW_237', c => { beasts(c.p, 1); const q = pickOpp(c, 'Which opponent creates a Beast token?'); const [b] = beasts(q, 1); if (b !== undefined) giveWeak(b); });
// Exploit Confidence
E('HMW_238', c => { const t = pick(c, 'Return a non-leader unit with 6 or more power to its owner\'s hand', all().filter(u => nonLeader(u) && power(u) >= 6), { hint: 'foe' }); if (t !== null) bounce(t); });
// Pounce: a reprint of LOF_224 (cards-hmw.js REPRINTS)
// Sandstorm
A.HMW_240 = { costSelf: (u, p) => (baseHas(p, 'Tatooine') ? -1 : 0), event: c => {
  const v = choose(c.p, 'Choose an arena', [['ground', 'The ground arena'], ['space', 'The space arena']]).slice(1);
  for (const u of foes(c).filter(x => arenaOf(x) === v && card(x).x)) giveWeak(u);
} };
// Howl
E('HMW_241', c => { beasts(c.p, 1); const t = pick(c, 'You may return a non-leader unit to its owner\'s hand', all().filter(nonLeader), { may: true, hint: 'foe' }); if (t !== null) bounce(t); });

// ---------------------------------------------------------------------------------------------
// Villainy, Heroism, neutral
// ---------------------------------------------------------------------------------------------
// Occupation Officer
A.HMW_242 = { played: c => { if (resources(c.p) >= 6) mayWeak(c, all()); } };
// Sun Fac, Poggle's Second
A.HMW_243 = { played: c => { const t = pick(c, 'Give a unit Grit for this phase', all(), { hint: 'ally' }); if (t !== null) { kwFx(t, { grit: true }); say(`${nameOf(t)} gains Grit for this phase`); } } };
// Separatist Harbinger: the opponent chooses
const harbinger = c => {
  const q = pickOpp(c, 'Which opponent chooses a unit or base they control?');
  const t = pickUnitOrBase(q, 'Choose a unit or base you control', units(q), { bases: [q], hint: 'sac' });
  if (t === null) return;
  const label = typeof t === 'string' ? `${seatName(q)}'s base` : nameOf(t);
  say(`${seatName(q)} chooses ${label}`);
  if (yn(c.p, `Deal 2 damage to ${label}?`)) hitAny(t, 2, c.p);
};
A.HMW_244 = { played: harbinger, attack: harbinger };
// Pyke Sarisa
A.HMW_246 = { played: c => { const t = pick(c, 'Give a unit Sentinel for this phase', all(), { hint: 'ally' }); if (t !== null) { kwFx(t, { sentinel: true }); say(`${nameOf(t)} gains Sentinel for this phase`); } } };
// Surveillance Cruiser
A.HMW_247 = { played: c => { if (opponents(c.p).some(q => ['Endor', 'Kashyyyk', 'Naboo', 'Tatooine'].some(t => baseHas(q, t)))) draw(c.p, 1); } };
// Defoliator Tank (Overwhelm: from the card data)
A.HMW_248 = { attack: c => {
  const t = c.ev.t;
  if (t === 'base' || t === undefined || !isUnit(t) || hasTrait(t, 'Droid') || hasTrait(t, 'Vehicle')) return;
  if (canPayN(c.p) >= 2 && yn(c.p, `Defoliator Tank: pay 2 to give 2 Weakness tokens to ${nameOf(t)}?`, { src: c.me })) { pay(c.p, 2); giveWeak(t, 2); }
} };
// Frenzied Tri-Fighters
A.HMW_249 = { played: c => { const it = pickUpgrade(c.p, 'You may defeat an upgrade that costs 3 or less', all(), { may: true, filter: upCostsAtMost(3), hint: 'foe' }); if (it) defeatUpgrade(it); } };
// Imperial Cavalry
A.HMW_250 = { played: c => { beasts(c.p, 1); const t = pick(c, 'Deal 1 damage to an enemy unit', foes(c), { hint: 'foe' }); if (t !== null) damage(t, 1); } };
// Blockade Ship (Sentinel: from the card data)
A.HMW_251 = { stat: (s, u) => { const a = atkNow(); return a && a.u === u && ctrlOf(u) !== ctrlOf(s) && ground(u) ? { p: -1 } : null; } };
// Villainous Ambition
A.HMW_252 = { played: c => { const h = c.ev.host; if (h === undefined || !hasAspect(h, 'Villainy')) return; const t = pick(c, 'You may deal 2 damage to a unit', all(), { may: true, hint: 'foe' }); if (t !== null) damage(t, 2); } };
// Forced Pacification
E('HMW_253', c => {
  let n = 0;
  for (;;) { const t = pick(c, 'You may defeat a friendly unit (exhaust 2 enemy units for each)', mine(c), { may: true, hint: 'sac' }); if (t === null) break; if (defeat(t)) n++; }
  const got = [];
  for (let k = 0; k < 2 * n; k++) { const t = pick(c, `Exhaust an enemy unit (${k + 1} of ${2 * n})`, foes(c).filter(u => !got.includes(u)), { hint: 'foe' }); if (t === null) break; got.push(t); exhaust(t); say(`${nameOf(t)} is exhausted`); }
});
// C-3P0, Captivating Storyteller
A.HMW_255 = { played: c => {
  const e = pick(c, 'You may give an Ewok unit +2/+2 for this phase', all().filter(u => hasTrait(u, 'Ewok')), { may: true, hint: 'ally' }); if (e !== null) stFx(e, 2, 2);
  const r = pick(c, 'You may give a Rebel unit +2/+2 for this phase', all().filter(u => hasTrait(u, 'Rebel')), { may: true, hint: 'ally' }); if (r !== null) stFx(r, 2, 2);
} };
// Jedi Interceptor
A.HMW_256 = { stat: (s, u) => (u === s && resources(ctrlOf(s)) >= 6 ? { p: 2 } : null) };
// Ewok Archers
A.HMW_257 = { stat: (s, u) => (u === s && units(ctrlOf(s)).some(x => x !== s && costOfCard(x) <= 3) ? { kw: { ambush: true } } : null) };
// Pack Guardian
A.HMW_259 = { stat: (s, u) => (u === s && !card(s).x ? { kw: { sentinel: true } } : null) };
// Queen Amidala, Retaking Theed (Restore 2: from the card data)
A.HMW_260 = { costSelf: (u, p) => (baseUpgrades(p).length ? -2 : 0) };
// Ben Kenobi, Don't Be Afraid
A.HMW_261 = {
  played: c => { const t = pick(c, 'You may exhaust a unit with 3 or less power', all().filter(u => power(u) <= 3), { may: true, hint: 'foe' }); if (t !== null) { exhaust(t); say(`${nameOf(t)} is exhausted`); } },
  attack: c => { const t = pick(c, 'You may heal 3 damage from another unit', all().filter(u => u !== c.me && isDamaged(u)), { may: true, hint: 'heal' }); if (t !== null) heal(t, 3); },
};
// Mylaya Rider
A.HMW_262 = { played: c => { beasts(c.p, 1); healBase(c.p, 2); } };
// Wrecker, Wrecking the Empire: each player chooses, then 3 damage to each chosen unit
A.HMW_263 = { played: c => {
  const got = [];
  for (const q of players()) { if (!units(q).length) continue; const t = pickUnit(q, 'Choose a unit you control (it is dealt 3 damage)', units(q), { hint: 'sac' }); if (t !== null) got.push(t); }
  for (const t of got) damage(t, 3, { defer: true });
  sweep();
} };
// Heroic Bravery
A.HMW_264 = { played: c => { const h = c.ev.host; if (h !== undefined && isUnit(h) && hasAspect(h, 'Heroism')) giveShield(h); } };
// Twi'lek Kalikori: Twi'lek units with combined cost 5 or less from the top 8, each played for free
A.HMW_265 = { played: c => {
  const h = c.ev.host;
  if (h === undefined || !hasTrait(h, 'Twi\'lek')) return;
  const top = topCards(c.p, 8); peek(c.p, top);
  const got = []; let sum = 0;
  for (;;) {
    const cs = top.filter(u => !got.includes(u) && unitCard(u) && hasTrait(u, 'Twi\'lek') && sum + costOfCard(u) <= 5);
    const u = pick(c, `You may choose a Twi'lek unit to play for free (combined cost ${sum} of up to 5)`, cs, { may: true, hint: 'best' });
    if (u === null) break;
    got.push(u); sum += costOfCard(u);
  }
  bottomRandom(top.filter(u => !got.includes(u)));
  for (const u of got) if (canPlay(c.p, u, { free: true })) playCard(c.p, u, { free: true });
} };
// Familiar Strategem
E('HMW_266', c => { attackWith(c.p, { bonusFn: u => (units(ctrlOf(u)).some(x => x !== u && traitsOf(x).some(t => traitsOf(u).includes(t))) ? 2 : 0), prompt: 'Attack with a unit (+2/+0 if it shares a Trait with another friendly unit)' }); });
// Renew
E('HMW_267', c => {
  const it = pickUpgrade(c.p, 'You may defeat a Condition upgrade', all(), { may: true, filter: x => (x.k === 'up' ? hasTrait(x.up, 'Condition') : x.k === 'wk'), hint: 'foe' });
  if (it) defeatUpgrade(it);
  healBase(c.p, 3);
});
// Wild Space Wanderer
A.HMW_270 = { played: c => {
  const ups = players().flatMap(q => baseUpgrades(q).map(up => ({ q, up })));
  if (!ups.length) return;
  const v = choose(c.p, 'You may defeat an upgrade on a base', [...ups.map(x => [String(x.up), `${seatName(x.q)}'s base: ${nameOf(x.up)}`]), ['none', 'No']]).slice(1);
  if (v === 'none') return;
  const up = Number(v);
  defeatUpgrade({ k: 'up', u: card(up).on, up });
} };
// Landing Pad (Fortify): friendly space units get +1/+0
A.HMW_271 = { stat: (s, u) => (ctrlOf(u) === ctrlOf(s) && arenaOf(u) === 'space' ? { p: 1 } : null) };
// Growth
E('HMW_272', c => { beasts(c.p, 1); healBase(c.p, 3); draw(c.p, 1); });
