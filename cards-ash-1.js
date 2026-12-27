/**
 * cards-ash-1.js — Ashes of the Empire ASH_001–066 (see cards-ash.js): the leaders, the bases (no text: no entry) and the
 * Vigilance / multi-aspect cards 027–066. Strike Team Vanguard is vanilla; Scorpenek Annihilator Droid and Imperial
 * Armored Commando are keywords only.
 *
 * Engine pieces added for these cards:
 *   stat → { lose: [keyword] }   a constant ability that makes a unit lose a keyword (Marrok, Poe Dameron: core.js calc)
 *   playCard o.fromRes           play a card from your resources, paying with them like Plot (The Armorer: rules.js)
 *   upDefThisPhase(p)            "if a friendly upgrade was defeated this phase" (Baylan Skoll: core.js ph.upDef)
 *   ph.defeated[].combat         "if this unit wasn't defeated by combat damage" (Paz Vizsla: core.js defeat)
 *   Grogu's deploy               a lead-side 'played' trigger that deploys him (deployIf: () => false keeps the Epic Action off)
 */
import {
  G, card, data, nameOf, ctrlOf, ownerOf, P, say, isLeader, isUnit, isToken, units, hasTrait, isUnique, costOfCard, power, remaining,
  isUpgraded, hasKw, pickUnit, pickMany, yn, choose, num, pickPlayer, moveTo, topCards, discardTop, addResource, addFx, damage,
  damageBase, healBase, heal, giveShield, exhaust, ready, defeat, defeatAll, bounce, detach, upgradesOn, defeatUpgrade, arenaOf, ph,
  seatName, atHome, printedKw, enteredThisPhase, players, opponents, resources, hasInitiative, abilLost,
  giveAdv, mandalorians, upDefThisPhase, draw,
} from './core.js';
const drawOne = (st, p) => draw(st, p, 1);
import { attackWith, playCard, canPlay, canPay, pay, deployLeader, upgradeHosts } from './rules.js';
import {
  A, foes, mine, all, stFx, kwFx, pick, nonLeader, ground, atkNow, peek, pickUnitOrBase, hitAny, playFromHand, pickUpgrade, canAttackU,
  host, opps, pickOpp, defender,
} from './cards.js';

const unitCard = (st, u) => data(st, u).t === 'unit';
const inEachArena = (st, p) => units(st, p).some(u => arenaOf(st, u) === 'ground') && units(st, p).some(u => arenaOf(st, u) === 'space');
const exhausted = (st, p) => units(st, p).filter(u => card(st, u).x);
/** "Resource the top card of your deck". */
const resourceTop = (st, p) => { const top = topCards(st, p, 1)[0]; if (top === undefined) return; addResource(st, p, top); say(st, `${seatName(st, p)} resources the top card of their deck`); };
/** The player defending against an attack on t ('base', 'b<seat>' or a unit) by p. */
const defOf = (st, p, t) => (t === 'base' ? opponents(st, p)[0] : typeof t === 'string' ? Number(t.slice(1)) : ctrlOf(st, t));
/** Did a unit enter play this phase (played, created, deployed: ph.entered)? */
const enteredNow = (st, u) => (ph(st).entered || []).some(e => e.u === u) || enteredThisPhase(st, u);
/** Upgrades p controls (cards and tokens), on any unit. */
const friendlyUps = (st, p) => all(st).flatMap(h => upgradesOn(st, h)).filter(it => (it.k === 'up' ? ctrlOf(st, it.up) === p : ctrlOf(st, it.u) === p));
/** p defeats a friendly upgrade (o.may); true if one was. */
function defeatFriendlyUp(st, c, prompt, may) {
  const hosts = [...new Set(friendlyUps(st, c.p).map(it => it.u))];
  const it = pickUpgrade(st, c.p, prompt, hosts, { may, hint: 'sac', filter: x => (x.k === 'up' ? ctrlOf(st, x.up) === c.p : ctrlOf(st, x.u) === c.p) });
  if (!it) return false;
  defeatUpgrade(st, it);
  return true;
}

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
// The Armorer, Steel Shapes Us: play an upgrade from your resources (paying its cost with them), then resource the top card
const resUpgrades = (st, p, hostOk) => P(st, p).res.filter(r => data(st, r).t === 'upgrade' && upgradeHosts(st, p, r).some(h => hostOk(h) && canPlay(st, p, r, { to: h, fromRes: 1 })));
function armorer(st, c, hostOk, may) {
  const r = pick(st, c, 'Play an upgrade from your resources', resUpgrades(st, c.p, hostOk), { may, hint: 'best' });
  if (r === null) return;
  const h = pick(st, c, `Attach ${nameOf(st, r)} to`, upgradeHosts(st, c.p, r).filter(x => hostOk(x) && canPlay(st, c.p, r, { to: x, fromRes: 1 })), { hint: 'ally' });
  if (h === null) return;
  say(st, `${seatName(st, c.p)} plays ${nameOf(st, r)} from their resources`);
  playCard(st, c.p, r, { to: h, fromRes: 1 });
  resourceTop(st, c.p);
}
A.ASH_001 = {
  lead: { action: [{ label: 'Play an upgrade from your resources on a unit that entered play this phase', cost: { exh: 1 }, can: (st, c) => resUpgrades(st, c.p, x => enteredNow(st, x)).length > 0, run: (st, c) => armorer(st, c, x => enteredNow(st, x), false) }] },
  unit: { when: [{ ev: 'attackEnds', if: (st, c) => c.ev.u === c.me && resUpgrades(st, c.p, h => ctrlOf(st, h) === c.p).length > 0, run: (st, c) => armorer(st, c, h => ctrlOf(st, h) === c.p, true) }] },
};
// Fennec Shand, Ready for War
const fennec = (st, c) => playFromHand(st, c.p, { filter: x => unitCard(st, x), ready: true, prompt: 'Play a unit from your hand (it enters play ready)' });
const fennecCan = (st, c) => P(st, c.p).hand.some(u => unitCard(st, u) && canPlay(st, c.p, u, { reduce: -1 }));
A.ASH_002 = {
  lead: { action: [{ label: 'Play a unit from your hand; it enters play ready', cost: { res: 1, exh: 1, exhFriendly: 1 }, can: fennecCan, run: fennec }] },
  unit: { action: [{ label: 'Play a unit from your hand; it enters play ready', cost: { res: 1, exhFriendly: 1 }, can: fennecCan, run: fennec }] },
};
// Baylan Skoll, Power Beyond Dream
const aloneIn = (st, u, f = () => true) => units(st, ctrlOf(st, u)).filter(x => f(x) && arenaOf(st, x) === arenaOf(st, u)).length === 1;
A.ASH_003 = {
  lead: { action: [{ label: 'Give a friendly unit +2/+2 for this phase if it\'s the only unit you control in its arena', cost: { res: 1, exh: 1 }, can: (st, c) => mine(st, c).some(u => aloneIn(st, u)), run: (st, c) => {
    const t = pick(st, c, 'Give a friendly unit +2/+2 for this phase (the only unit you control in its arena)', mine(st, c).filter(u => aloneIn(st, u)), { hint: 'ally' }); if (t !== null) stFx(st, t, 2, 2);
  } }] },
  unit: { attack: (st, c) => {
    const t = pick(st, c, 'You may give a friendly unit +2/+2 and Sentinel for this phase (the only non-leader unit you control in its arena)', mine(st, c).filter(u => nonLeader(st, u) && aloneIn(st, u, x => nonLeader(st, x))), { may: true, hint: 'ally' });
    if (t !== null) { stFx(st, t, 2, 2); kwFx(st, t, { sentinel: true }); say(st, `${nameOf(st, t)} gains Sentinel for this phase`); }
  } },
};
// Grand Admiral Thrawn, Victory is Mine (unit side: Restore 2, from the card data)
A.ASH_004 = {
  lead: { action: [{ label: 'Attack with a unit (Restore 2 if you control as many units as the defending player)', cost: { exh: 1 }, can: (st, c) => mine(st, c).some(u => canAttackU(st, u)), run: (st, c) => attackWith(st, c.p, {
    kwFn: (u, t) => (units(st, c.p).length === units(st, defOf(st, c.p, t)).length ? { restore: 2 } : {}), prompt: 'Attack with a unit (Restore 2 if you control as many units as the defending player)',
  }) }] },
  unit: { attack: (st, c) => {
    const q = defender(st, c);
    if (units(st, c.p).length <= units(st, q).length) return;
    const t = pick(st, c, `You may defeat a non-leader unit ${seatName(st, q)} controls`, units(st, q).filter(x => nonLeader(st, x)), { may: true, hint: 'foe' }); if (t !== null) defeat(st, t);
  } },
};
// Luke Skywalker, I Can Save Him
A.ASH_005 = {
  lead: { when: [{ ev: 'attackEnds', if: (st, c) => c.ev.p === c.p && atHome(st, c.me) && !card(st, c.me).x && isUnit(st, c.ev.u) && card(st, c.ev.u).d > 0, may: 'exhaust Luke Skywalker to heal 1 damage from the attacker', run: (st, c) => { exhaust(st, c.me); heal(st, c.ev.u, 1); } }] },
  unit: { when: [{ ev: 'attackEnds', if: (st, c) => c.ev.p === c.p, run: (st, c) => {
    const t = pickUnitOrBase(st, c.p, 'Heal 2 damage from that unit or from your base', isUnit(st, c.ev.u) ? [c.ev.u] : [], { bases: [c.p], hint: 'heal' });
    if (t === null) return; if (typeof t === 'string') healBase(st, c.p, 2); else heal(st, t, 2);
  } }] },
};
// Sabine Wren, Bargaining on Belief: "the next unit you play this phase gains Shielded" (fx nextUnit, rules.js playCard)
const nextShielded = (st, c) => { addFx(st, { k: 'nextUnit', p: c.p, kw: { shielded: true }, until: 'phase' }); say(st, `The next unit ${seatName(st, c.p)} plays this phase gains Shielded`); };
A.ASH_006 = {
  lead: { action: [{ label: 'An opponent gives 2 Advantage tokens to a unit they control; your next unit gains Shielded', cost: { exh: 1 }, run: (st, c) => {
    const q = pickOpp(st, c, 'Sabine Wren: which opponent gives 2 Advantage tokens to a unit they control?', { filter: x => units(st, x).length > 0 });
    const t = pickUnit(st, q, 'Give 2 Advantage tokens to a unit you control', units(st, q), { hint: 'ally' });
    if (t === null) return;
    giveAdv(st, t, 2); nextShielded(st, c);
  } }] },
  unit: { attack: nextShielded },
};
// Grand Admiral Sloane, Holding the Empire Together (unit side: Overwhelm, Sentinel from the card data)
A.ASH_007 = {
  lead: { action: [{ label: 'Give each unit in an arena Sentinel and Overwhelm for this phase', cost: { exh: 1 }, run: (st, c) => {
    const a = choose(st, c.p, 'Grand Admiral Sloane: choose one', [['ground', 'Each ground unit gains Sentinel and Overwhelm'], ['space', 'Each space unit gains Sentinel and Overwhelm']]).slice(1);
    for (const u of all(st).filter(x => arenaOf(st, x) === a)) kwFx(st, u, { sentinel: true, overwhelm: true });
    say(st, `Each ${a} unit gains Sentinel and Overwhelm for this phase`);
  } }] },
  unit: { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) ? { kw: { overwhelm: true, sentinel: true } } : null) },
};
// Moff Gideon, Indomitable Warlord
const GIDEON_KW = ['ambush', 'grit', 'hidden', 'overwhelm', 'saboteur', 'sentinel', 'shielded', 'support'];
A.ASH_008 = {
  lead: { action: [{ label: 'If a friendly Imperial unit was defeated this phase, play a unit from your hand (it costs 1 less)', cost: { exh: 1 }, run: (st, c) => {
    if (!ph(st).defeated.some(x => x.ctrl === c.p && (x.tr || []).some(t => /^imperial$/i.test(t)))) { say(st, 'No friendly Imperial unit was defeated this phase'); return; }
    playFromHand(st, c.p, { filter: x => unitCard(st, x), reduce: 1, prompt: 'Play a unit from your hand (it costs 1 less)' });
  } }] },
  unit: { stat: (st, s, u) => {
    if (u !== s) return null;
    const kw = {};
    for (const x of P(st, ctrlOf(st, s)).disc) if (unitCard(st, x) && hasTrait(st, x, 'Imperial')) for (const k of Object.keys(printedKw(card(st, x).id))) if (GIDEON_KW.includes(k)) kw[k] = true;
    return Object.keys(kw).length ? { kw } : null;
  } },
};
// Ahsoka Tano, Trust in the Force (unit side: Support, from the card data)
A.ASH_009 = {
  lead: { action: [{ label: 'Give a unit with less power than a friendly unit +2/+0 for this phase', cost: { exh: 1 }, run: (st, c) => {
    const t = pick(st, c, 'Give a unit with less power than a friendly unit +2/+0 for this phase', all(st).filter(u => mine(st, c).some(f => f !== u && power(st, f) > power(st, u))), { hint: 'ally' }); if (t !== null) stFx(st, t, 2, 0);
  } }] },
  unit: { attack: (st, c) => { const t = pick(st, c, `You may give a unit with less power than ${nameOf(st, c.me)} +2/+0 for this phase`, all(st).filter(u => power(st, u) < power(st, c.me)), { may: true, hint: 'ally' }); if (t !== null) stFx(st, t, 2, 0); } },
};
// Bo-Katan Kryze, Reclaiming Mandalore: her Epic Action counts friendly Mandalorian units with the resources
const boMando = (st, c) => { if (inEachArena(st, c.p)) mandalorians(st, c.p, 1); else say(st, `${seatName(st, c.p)} doesn't control a unit in each arena`); };
A.ASH_010 = {
  lead: {
    deployIf: (st, p) => resources(st, p) + units(st, p).filter(u => hasTrait(st, u, 'Mandalorian')).length >= 10,
    action: [{ label: 'If you control a unit in each arena, create a Mandalorian token', cost: { res: 2, exh: 1 }, run: boMando }],
  },
  unit: { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && hasTrait(st, u, 'Mandalorian') ? { p: 1 } : null), attack: boMando },
};
// Cad Bane, Still Faster Than You (unit side: Overwhelm)
const cadCands = st => all(st).filter(u => remaining(st, u) >= 2);
A.ASH_011 = {
  lead: { action: [{ label: 'Deal 1 damage to a unit with 2 or more remaining HP', cost: { exh: 1 }, can: st => cadCands(st).length > 0, run: (st, c) => { const t = pick(st, c, 'Deal 1 damage to a unit with 2 or more remaining HP', cadCands(st), { hint: 'foe' }); if (t !== null) damage(st, t, 1); } }] },
  unit: { attack: (st, c) => { const t = pick(st, c, 'You may deal 1 damage to a unit with 2 or more remaining HP', cadCands(st), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 1); } },
};
// Vane, Quarrelsome Pirate
A.ASH_012 = {
  lead: { action: [{ label: 'Defeat a friendly upgrade: deal 2 damage to a base', cost: { exh: 1 }, can: (st, c) => friendlyUps(st, c.p).length > 0, run: (st, c) => {
    if (!defeatFriendlyUp(st, c, 'Defeat a friendly upgrade', false)) return;
    const b = pickUnitOrBase(st, c.p, 'Deal 2 damage to a base', [], { hint: 'foe' }); if (b !== null) hitAny(st, b, 2, c.p);
  } }] },
  unit: { attack: (st, c) => {
    if (!friendlyUps(st, c.p).length || !defeatFriendlyUp(st, c, 'You may defeat a friendly upgrade (then deal 2 damage to the defending unit or a base)', true)) return;
    const t = pickUnitOrBase(st, c.p, 'Deal 2 damage to the defending unit or a base', c.ev.t !== 'base' && isUnit(st, c.ev.t) ? [c.ev.t] : [], { hint: 'foe' }); if (t !== null) hitAny(st, t, 2, c.p);
  } },
};
// Ezra Bridger, It's Now or Never (unit side: Saboteur)
const ezraIf = (st, c) => c.ev.p === c.p && c.ev.toBase >= 3 && all(st).some(u => u !== c.ev.u);
const ezraAdv = (st, c) => { const t = pick(st, c, 'Give an Advantage token to a different unit', all(st).filter(u => u !== c.ev.u), { hint: 'ally' }); if (t !== null) giveAdv(st, t); };
A.ASH_013 = {
  lead: { when: [{ ev: 'attackEnds', if: (st, c) => ezraIf(st, c) && atHome(st, c.me) && !card(st, c.me).x, may: 'exhaust Ezra Bridger to give an Advantage token to a different unit', run: (st, c) => { exhaust(st, c.me); ezraAdv(st, c); } }] },
  unit: { when: [{ ev: 'attackEnds', if: ezraIf, may: 'give an Advantage token to a different unit', run: ezraAdv }] },
};
// The Mandalorian, We Can't Keep Running (unit side: Support)
A.ASH_014 = {
  lead: { when: [{ ev: 'takeInit', if: (st, c) => c.ev.p === c.p && atHome(st, c.me) && canPay(st, c.p, 1), may: 'pay 1 to draw a card', run: (st, c) => { pay(st, c.p, 1, { what: 'The Mandalorian' }); drawOne(st, c.p); } }] },
  unit: { attack: (st, c) => { if (hasInitiative(st, c.p) && yn(st, c.p, 'The Mandalorian: draw a card?', { src: c.me })) drawOne(st, c.p); } },
};
// Emperor Palpatine, According to My Design
const palpAdv = (st, c, t) => { const n = mine(st, c).filter(u => u !== t).length; if (n) giveAdv(st, t, n); else say(st, `${nameOf(st, t)} gets no Advantage token`); };
A.ASH_015 = {
  lead: { action: [{ label: 'Give an exhausted friendly unit an Advantage token for each other friendly unit', cost: { exh: 1 }, can: (st, c) => exhausted(st, c.p).length > 0, run: (st, c) => {
    const t = pick(st, c, 'Choose an exhausted friendly unit (an Advantage token for each other friendly unit)', exhausted(st, c.p), { hint: 'ally' }); if (t !== null) palpAdv(st, c, t);
  } }] },
  unit: { attack: (st, c) => {
    const t = pick(st, c, 'You may choose another exhausted friendly unit (an Advantage token for each other friendly unit)', exhausted(st, c.p).filter(u => u !== c.me), { may: true, hint: 'ally' }); if (t !== null) palpAdv(st, c, t);
  } },
};
// Shin Hati, Eager Adversary
const shinCands = (st, c) => all(st).filter(u => costOfCard(st, u) < c.ev.toBase);
const shinIf = (st, c) => c.ev.p === c.p && c.ev.toBase > 0 && shinCands(st, c).length > 0;
A.ASH_016 = {
  lead: { when: [{ ev: 'attackEnds', if: (st, c) => shinIf(st, c) && atHome(st, c.me) && !card(st, c.me).x, may: 'exhaust Shin Hati to exhaust a unit that costs less than the combat damage dealt to a base', run: (st, c) => {
    exhaust(st, c.me); const t = pick(st, c, `Exhaust a unit that costs less than ${c.ev.toBase}`, shinCands(st, c), { hint: 'foe' }); if (t !== null) exhaust(st, t);
  } }] },
  unit: { when: [{ ev: 'attackEnds', if: (st, c) => shinIf(st, c) && card(st, c.me).shr !== G(st).round, run: (st, c) => {
    const t = pick(st, c, `You may exhaust a unit that costs less than ${c.ev.toBase} (once each round)`, shinCands(st, c), { may: true, hint: 'foe' });
    if (t !== null) { card(st, c.me).shr = G(st).round; exhaust(st, t); }
  } }] },
};
// Greef Karga, Gracious Magistrate: "when you play or create a unit"
const greefEvs = (extra, may, run) => [
  { ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'unit' && isUnit(st, c.ev.u) && extra(st, c), may, run },
  { ev: 'created', if: (st, c) => c.ev.p === c.p && isUnit(st, c.ev.u) && extra(st, c), may, run },
];
A.ASH_017 = {
  lead: { when: greefEvs((st, c) => atHome(st, c.me) && !card(st, c.me).x, 'exhaust Greef Karga to give an Advantage token to that unit', (st, c) => { exhaust(st, c.me); giveAdv(st, c.ev.u); }) },
  unit: { when: greefEvs(st => true, undefined, (st, c) => giveAdv(st, c.ev.u)) },
};
// Grogu, Charming Companion: no Epic Action deploy (Forceteki suppresses it); he deploys only through his trigger, once a game
A.ASH_018 = {
  lead: {
    deployIf: st => false,
    when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'unit' && isUnique(st, c.ev.u) && (data(st, c.ev.u).cost || 0) >= 4 && atHome(st, c.me) && !card(st, c.me).x && !card(st, c.me).eu,
      may: 'deploy Grogu', run: (st, c) => { if (!atHome(st, c.me) || card(st, c.me).x) return; card(st, c.me).eu = 1; deployLeader(st, c.me, c.p); } }],
  },
  unit: { stat: (st, s, u) => {
    const a = atkNow(st); if (!a || u === s) return null;
    if ((a.t === u || a.t2 === u) && ctrlOf(st, u) === ctrlOf(st, s)) return { p: 1 };
    if (a.u !== s && isUnit(st, a.u) && ctrlOf(st, a.u) === ctrlOf(st, s) && (a.t === u || a.t2 === u)) return { p: -1 };
    return null;
  } },
};

// ---------------------------------------------------------------------------------------------
// Multi-aspect units 027–043
// ---------------------------------------------------------------------------------------------
// Enoch, Solemn Servant
A.ASH_027 = { defeated: (st, c) => {
  const k = num(st, c.p, 'Enoch: deal how much damage to your base (the next unit you play this phase costs 1 less for every 2)?', 0, 6);
  if (!k) return;
  const n = Math.floor(damageBase(st, c.p, k, { by: c.p }) / 2);
  if (n) { addFx(st, { k: 'cost', p: c.p, n: -n, req: { unit: true }, once: 1, until: 'phase' }); say(st, `The next unit ${seatName(st, c.p)} plays this phase costs ${n} less`); }
} };
// Paz Vizsla, For a Brighter Future
A.ASH_028 = { defeated: (st, c) => { const e = [...ph(st).defeated].reverse().find(x => x.u === c.me); if (!e || !e.combat) mandalorians(st, c.p, 2); } };
// Marrok, Mysterious Warrior
A.ASH_030 = { stat: (st, s, u) => (u === s && isUpgraded(st, s) ? { kw: { saboteur: true }, lose: ['sentinel'] } : null) };
// Hera Syndulla, Renegade General
A.ASH_031 = { when: [{ ev: 'attackEnds', if: (st, c) => c.ev.u === c.me && c.ev.toBase > 0, run: (st, c) => healBase(st, c.p, c.ev.toBase) }] };
// Rancor Keeper
A.ASH_032 = { when: [{ ev: 'unitDamaged', if: (st, c) => c.ev.ctrl === c.p && isUnit(st, c.ev.u) && remaining(st, c.ev.u) > 0 && card(st, c.me).rk !== G(st).round, run: (st, c) => {
  card(st, c.me).rk = G(st).round;
  const bases = players(st).map(q => P(st, q).base);
  for (const b of pickMany(st, c.p, 'Rancor Keeper: deal 1 damage to any number of bases', bases, bases.length, { hint: 'foe' })) damageBase(st, players(st).find(q => P(st, q).base === b), 1, { by: c.p });
} }] };
// Grand Admiral Thrawn, Orchestrating His Return (Support)
A.ASH_033 = { when: [{ ev: 'attackEnds', if: (st, c) => c.ev.u === c.me && c.ev.defeated && isUnit(st, c.me), run: (st, c) => { ready(st, c.me); say(st, `${nameOf(st, c.me)} readies`); } }] };
// Wicket, Yub Nub!
A.ASH_034 = { stat: (st, s, u) => (u === s ? { kw: { noBase: true } } : null) };
// Tatooine Repulsor Train: one ground unit takes 2 damage for each friendly exhausted unit (Forceteki: one amount)
A.ASH_035 = {
  stat: (st, s, u) => (u === s && exhausted(st, ctrlOf(st, s)).length >= 2 ? { kw: { untargetable: true } } : null),
  attack: (st, c) => { const n = exhausted(st, c.p).length; if (!n) return; const t = pick(st, c, `Deal ${2 * n} damage to a ground unit`, all(st).filter(x => ground(st, x)), { hint: 'foe' }); if (t !== null) damage(st, t, 2 * n); },
};
// Rukh, From the Shadows (Support)
A.ASH_036 = { when: [{ ev: 'attackEnds', if: (st, c) => c.ev.u === c.me && c.ev.defeated, run: (st, c) => { const t = pick(st, c, 'You may give 3 Advantage tokens to a unit', all(st), { may: true, hint: 'ally' }); if (t !== null) giveAdv(st, t, 3); } }] };
// Red Leader, Strike the Reactor (Support)
A.ASH_037 = { stat: (st, s, u) => (u === s ? { kw: { groundTargets: true, spaceTargets: true } } : null) };
// Purrgil Ultra
const purrgil = (st, c) => {
  const t = pick(st, c, 'You may return another friendly non-leader unit to its owner\'s hand (then deal damage equal to its cost to a unit)', mine(st, c).filter(u => u !== c.me && nonLeader(st, u)), { may: true, hint: 'sac' });
  if (t === null) return;
  const n = costOfCard(st, t);
  if (!bounce(st, t)) return;
  const x = pick(st, c, `Deal ${n} damage to a unit`, all(st), { hint: 'foe' }); if (x !== null) damage(st, x, n);
};
A.ASH_038 = { played: purrgil, defeated: purrgil };
// Baylan Skoll, Fallen Jedi
const baylan = (st, c) => {
  if (opps(st, c).some(q => ph(st).baseDmg[q] > 0)) { const t = pick(st, c, 'Give an Advantage token to a unit', all(st), { hint: 'ally' }); if (t !== null) giveAdv(st, t); }
  if (upDefThisPhase(st, c.p)) { const t = pick(st, c, 'You may exhaust a unit', all(st), { may: true, hint: 'foe' }); if (t !== null) exhaust(st, t); }
};
A.ASH_039 = { played: baylan, when: [{ ev: 'attackEnds', if: (st, c) => c.ev.u === c.me, run: baylan }] };
// Poe Dameron, I'll Come Back For You
A.ASH_040 = { stat: st => ({ lose: ['sentinel'] }) };
// Outcast, Mercenary Starship: a friendly unit entering play (played, created, deployed), this one too
const outcast = (st, c) => { if (isUnit(st, c.ev.u)) stFx(st, c.ev.u, 1, 0); };
A.ASH_041 = { when: [
  { ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'unit', run: outcast },
  { ev: 'created', if: (st, c) => c.ev.p === c.p, run: outcast },
  { ev: 'leaderDeployed', if: (st, c) => c.ev.p === c.p && !c.ev.pilot, run: outcast },
] };
// Jabba the Hutt, Eminence of Tatooine (Restore 2)
A.ASH_042 = { played: (st, c) => {
  const it = pickUpgrade(st, c.p, 'You may return an upgrade to its owner\'s hand', all(st), { may: true, hint: 'foe', filter: x => x.k === 'up' && data(st, x.up).t !== 'leader' });
  if (!it) return;
  const up = it.up;
  if (!detach(st, up, 'hand')) return;
  say(st, `${nameOf(st, up)} returns to ${seatName(st, ownerOf(st, up))}'s hand`);
  if (ownerOf(st, up) === c.p && card(st, up).z === 'hand' && canPlay(st, c.p, up, { free: true }) && yn(st, c.p, `Play ${nameOf(st, up)} for free?`, { src: c.me })) playCard(st, c.p, up, { free: true });
} };
// Corona Four, Justice for Alderaan
A.ASH_043 = {
  attack: (st, c) => { const t = pick(st, c, 'You may give a unit -2/-0 for this phase', all(st), { may: true, hint: 'foe' }); if (t !== null) stFx(st, t, -2, 0); },
  defeated: (st, c) => { const t = pick(st, c, 'You may defeat a non-leader unit with 0 power', all(st).filter(u => nonLeader(st, u) && power(st, u) === 0), { may: true, hint: 'foe' }); if (t !== null) defeat(st, t); },
};

// ---------------------------------------------------------------------------------------------
// Vigilance 044–066
// ---------------------------------------------------------------------------------------------
// Barriss Offee, Redeeming Herself
A.ASH_044 = { played: (st, c) => {
  const t = pick(st, c, 'Heal up to 2 damage from a unit (an Advantage token for each damage healed)', all(st), { hint: 'heal' }); if (t === null) return;
  const k = card(st, t).d ? num(st, c.p, 'Heal how much?', 0, Math.min(2, card(st, t).d)) : 0;
  const h = heal(st, t, k); if (h) giveAdv(st, t, h);
} };
// Reanimated Night Trooper
A.ASH_045 = { defeated: (st, c) => {
  const q = players(st).length === 1 ? c.p : pickPlayer(st, c.p, 'Look at the top card of whose deck?', { hint: 'opp' }); if (q === null) return;
  const top = topCards(st, q, 1)[0]; if (top === undefined) return;
  peek(st, c.p, [top]); say(st, `${seatName(st, c.p)} looks at the top card of ${seatName(st, q)}'s deck`);
  if (yn(st, c.p, `Top of ${seatName(st, q)}'s deck: ${nameOf(st, top)}. Discard it?`, { src: c.me })) { discardTop(st, q, 1); say(st, `${seatName(st, c.p)} discards ${nameOf(st, top)} from ${seatName(st, q)}'s deck`); }
} };
// Scion Shuttle, At Morgan's Bidding (Support): written for the attacker (s), so a supported attack uses it too
A.ASH_046 = { stat: (st, s, u) => { const a = atkNow(st); return a && a.u === s && (a.t === u || a.t2 === u) ? { p: -1, h: -1 } : null; } };
// Gar Saxon, Coveting Power
A.ASH_047 = { when: [{ ev: 'attached', if: (st, c) => c.ev.host === c.me && c.ev.played && c.ev.p === c.p && card(st, c.me).gs !== G(st).round, may: 'create a Mandalorian token', run: (st, c) => { card(st, c.me).gs = G(st).round; mandalorians(st, c.p, 1); } }] };
// Shin Hati, Going Somewhere?
A.ASH_049 = { stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).filter(x => ground(st, x) && nonLeader(st, x)).length === 1 && ground(st, s) ? { kw: { sentinel: true } } : null) };
// Morgan Elsbeth, Life Abandoned (Support)
A.ASH_050 = { defeated: (st, c) => { const t = pick(st, c, 'You may give a unit -2/-2 for this phase', all(st), { may: true, hint: 'foe' }); if (t !== null) stFx(st, t, -2, -2); } };
// Reinforcing Light Cruiser (Restore 1)
A.ASH_051 = { played: (st, c) => { const t = pick(st, c, 'You may exhaust a unit', all(st), { may: true, hint: 'foe' }); if (t !== null) exhaust(st, t); } };
// Chimaera, A Frightening Reality
A.ASH_052 = {
  played: (st, c) => {
    if (!foes(st, c).some(x => nonLeader(st, x))) return;
    const f = pick(st, c, 'You may choose a friendly unit (it and an enemy non-leader unit are defeated)', mine(st, c), { may: true, hint: 'sac' }); if (f === null) return;
    const e = pick(st, c, 'Choose an enemy non-leader unit to defeat', foes(st, c).filter(x => nonLeader(st, x)), { hint: 'foe' }); if (e === null) return;
    defeatAll(st, [f, e]);
  },
  when: [{ ev: 'unitDefeated', if: (st, c) => c.ev.ctrl !== c.p, run: (st, c) => healBase(st, c.p, 2) }],
};
// Pre Vizsla, Strong-Willed Ruler
A.ASH_053 = { played: (st, c) => {
  const got = [];
  for (;;) {
    const used = got.reduce((s, u) => s + remaining(st, u), 0);
    const t = pick(st, c, `Defeat a non-leader unit (total remaining HP ${used} of 6 or less)`, all(st).filter(u => nonLeader(st, u) && !got.includes(u) && used + remaining(st, u) <= 6), { may: true, hint: 'foe' });
    if (t === null) break;
    got.push(t);
  }
  if (!got.length) return;
  defeatAll(st, got);
  const n = got.filter(u => !isUnit(st, u)).length;
  if (n) mandalorians(st, c.p, n);
} };
// Pointless to Resist
A.ASH_054 = { stat: (st, s, u) => { const a = atkNow(st); return a && host(st, s) === u && a.u === u && a.t === 'base' ? { p: -3 } : null; } };
// Blade of Talzin, A Gift of Shadows: the host it was on is read from its defeat record (or the unit, if still in play)
A.ASH_055 = {
  onAttach: (st, c) => { card(st, c.me).bladeOn = c.ev.host; },
  upDefeated: (st, c) => {
    const h = card(st, c.me).bladeOn; if (h === undefined || card(st, c.me).z !== 'disc') return;
    const e = [...ph(st).defeated].reverse().find(x => x.u === h);
    const ok = e ? e.ctrl === c.p && (e.tr || []).some(t => /^night$/i.test(t)) : isUnit(st, h) && ctrlOf(st, h) === c.p && hasTrait(st, h, 'Night');
    if (ok) { moveTo(st, c.me, 'hand'); say(st, `${nameOf(st, c.me)} returns to ${seatName(st, c.p)}'s hand`); }
  },
};
// Huyang, Your Aptitude Falls Short
A.ASH_056 = { attack: (st, c) => { const t = pick(st, c, 'You may give an upgraded unit -4/-0 for this phase', all(st).filter(x => isUpgraded(st, x)), { may: true, hint: 'foe' }); if (t !== null) stFx(st, t, -4, 0); } };
// Lothal E-Wing
A.ASH_057 = { stat: (st, s, u) => (u === s && opponents(st, ctrlOf(st, s)).some(q => units(st, q).some(x => isUpgraded(st, x))) ? { kw: { restore: 2 } } : null) };
// Duchess's Protector
A.ASH_058 = { defeated: (st, c) => mandalorians(st, c.p, 1) };
// Leia Organa, Vigilant for Danger (Support): "this unit" is the attacker
A.ASH_059 = { attack: (st, c) => { if (!yn(st, c.p, `Deal 1 damage to ${nameOf(st, c.me)} to heal 2 damage from your base?`, { src: c.me })) return; if (damage(st, c.me, 1) > 0) healBase(st, c.p, 2); } };
// Cobb Vanth, Let Me Handle This (Grit)
A.ASH_060 = { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'unit' && c.ev.u !== c.me && isUnit(st, c.ev.u), may: 'deal 2 damage to Cobb Vanth to give a Shield token to that unit', run: (st, c) => { if (damage(st, c.me, 2) > 0 && isUnit(st, c.ev.u)) giveShield(st, c.ev.u); } }] };
// The Mandalorian, Devoted Rescuer: a damage replacement (core.js lessDamage): defeat one of his Shields to prevent it all
A.ASH_062 = { lessDamage: (st, s, u, n) => {
  if (u === s || n <= 0 || !isUnit(st, s) || abilLost(st, s) || ctrlOf(st, u) !== ctrlOf(st, s) || !(card(st, s).sh > 0)) return n;
  if (!yn(st, ctrlOf(st, s), `The Mandalorian: defeat a Shield token on him to prevent ${n} damage to ${nameOf(st, u)}?`, { src: s })) return n;
  const k = card(st, s); k.sh--; if (k.jsh) k.jsh--;
  say(st, `${nameOf(st, s)}'s Shield token is defeated`);
  return 0;
} };
// Bo-Katan's Gauntlet, Reinforce from Above (Restore 1)
A.ASH_063 = { giveDefeated: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && !isToken(st, u) ? (st, c) => mandalorians(st, c.p, 1) : null) };
// The Armorer, Secrecy is Our Survival (Shielded)
A.ASH_064 = { played: (st, c) => { for (const u of mine(st, c).filter(x => hasKw(st, x, 'shielded'))) giveShield(st, u); } };
// Home One, Heart of the Fleet (Sentinel)
A.ASH_065 = { played: (st, c) => { for (const u of mine(st, c)) if (card(st, u).d) heal(st, u, card(st, u).d); } };
// Luke's Jedi Lightsaber, Constructed by Hand
A.ASH_066 = { stat: (st, s, u) => (host(st, s) === u && nameOf(st, u) === 'Luke Skywalker' ? { kw: { sentinel: true } } : null) };
