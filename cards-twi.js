/**
 * cards-twi.js — the abilities of every Twilight of the Republic (TWI) card, registered in REG.abil like cards.js (see
 * its header for an entry's shape and the engine hooks this set added: Coordinate as `coord`, Exploit from the card
 * text, Battle Droid and Clone Trooper tokens, two defenders, copies, a double-sided leader). Reprints of Spark of
 * Rebellion and Shadows of the Galaxy cards reuse their entries. Forceteki (server/game/cards/03_TWI) was the reference
 * for each ruling.
 */
import { see } from '../common/lib/known.js?v=20261208';
import {
  REG, G, card, data, nameOf, ctrlOf, ownerOf, other, P, say, isLeader, isUnit, isToken, units, hasTrait, traitsOf, isUnique, costOfCard, aspectsOf,
  hasAspect, power, remaining, isDamaged, kwOf, hasKw, resources, readyRes, hasInitiative, pickUnit, pickMany, yn, choose, num, ask1, pickPlayer,
  moveTo, shuffleDeck, draw, topCards, discardFromHand, discardTop, putOnBottom, addResource, addFx, damage, damageBase, healBase, heal, giveExp,
  giveShield, exhaust, ready, defeat, bounce, takeControl, upgradesOn, defeatUpgrade, detach, sweep, arenaOf, ph, rnd, baseLeft, CARDS, GRANTS,
  seatName, battleDroids, cloneTroopers, coordinated, maxHp, newCard, emit, baseDmg, capture, capturedBy, rescue,
  atHome, leadersHome, opponents, players, clockwise, idOf, zoneOf,
} from './core.js';
import { attackWith, playCard, canPlay, doAttack, attackTargets, pay, canPay, funds, playCost, attach, upgradeHosts } from './rules.js';
import {
  A, E, opp, foes, mine, all, stFx, kwFx, pick, nonLeader, ground, atkNow, peek, pickUnitOrBase, hitAny, searchTop, bottomRandom, playFromHand,
  canAttackU, host, nameACard, opps, pickOpp, defender,
} from './cards.js';
const enemyUnits = (st, p) => opponents(st, p).flatMap(x => units(st, x));
/** The most units any opponent of p controls. */
const mostFoeUnits = (st, p) => Math.max(0, ...opponents(st, p).map(q => units(st, q).length));

const space = (st, u) => arenaOf(st, u) === 'space';
const leaderUnit = (st, u) => isUnit(st, u) && isLeader(st, u);
/** Units that were defeated this phase and were p's (ph().defeated: { u, ctrl, own, … }). */
const defeatedBy = (st, p) => ph(st).defeated.filter(x => x.ctrl === p);
/** Units of p's opponents defeated this phase ("an enemy unit was defeated this phase"). */
const foesDefeated = (st, p) => ph(st).defeated.filter(x => x.ctrl !== p && opponents(st, p).includes(x.ctrl));
const playedEvent = (st, p) => ph(st).played[p].some(u => data(st, u).t === 'event');
/** "Attack with a unit. It gets +n/+0 for this attack" and friends: attackWith with a prompt. */
const attackPlus = (st, c, n, o = {}) => attackWith(st, c.p, { p: n, prompt: `Attack with a unit${n ? ` (+${n}/+0 for this attack)` : ''}`, ...o });
const healUnit = (st, c, n, o = {}) => { const t = pick(st, c, `Heal ${n} damage from a unit`, all(st).filter(u => !o.not || u !== o.not), { hint: 'heal', ...o }); if (t !== null) heal(st, t, n); return t; };
const leaderOrUnitNamed = (st, p, n) => units(st, p).filter(u => nameOf(st, u) === n);

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
const nalaPen = (st, s, p, u) => ctrlOf(st, s) === p && data(st, u).t === 'unit' && hasTrait(st, u, 'Clone');
A.TWI_001 = {
  lead: { noPenalty: nalaPen },
  unit: { noPenalty: nalaPen, giveDefeated: (st, s, u) => (ctrlOf(st, u) === ctrlOf(st, s) && hasTrait(st, u, 'Clone') ? (st, c) => healBase(st, c.p, 2) : null) },
};
A.TWI_002 = {
  lead: { action: [{ label: 'If 2 or more friendly units were defeated this phase, create a Battle Droid token', cost: { exh: 1 }, run: (st, c) => { if (defeatedBy(st, c.p).length >= 2) battleDroids(st, c.p, 1); } }] },
  unit: { attack: (st, c) => battleDroids(st, c.p, 1) },
};
A.TWI_003 = {
  lead: { action: [{ label: 'Heal 1 damage from a unit', cost: { exh: 1 }, run: (st, c) => healUnit(st, c, 1) }] },
  unit: { attack: (st, c) => { const t = healUnit(st, c, 1); if (t === null || !isUnit(st, t)) return; const d = pick(st, c, 'Deal 1 damage to a different unit', all(st).filter(u => u !== t), { hint: 'foe' }); if (d !== null) damage(st, d, 1); } },
};
A.TWI_004 = {
  lead: { action: [{ label: 'If a unit left play this phase, draw a card, then put a card from your hand on the top or bottom of your deck', cost: { exh: 1 }, run: (st, c) => {
    if (!ph(st).left.length) return;
    draw(st, c.p, 1);
    const t = pick(st, c, 'Put a card from your hand on the top or bottom of your deck', P(st, c.p).hand, { hint: 'worst' }); if (t === null) return;
    const where = choose(st, c.p, `${nameOf(st, t)}: the top or the bottom of your deck?`, [['top', 'Top'], ['bottom', 'Bottom']]);
    moveTo(st, t, where === 'stop' ? 'deck' : 'deckBottom');
    say(st, `${seatName(st, c.p)} puts a card from their hand on the ${where === 'stop' ? 'top' : 'bottom'} of their deck`);
  } }] },
  unit: { deployed: (st, c) => {
    if (!P(st, c.p).deck.length || !yn(st, c.p, 'Yoda: discard the top card of your deck to defeat an enemy non-leader unit that costs the same or less?')) return;
    const [d] = discardTop(st, c.p, 1); say(st, `${seatName(st, c.p)} discards ${nameOf(st, d)} (cost ${costOfCard(st, d)}) from their deck`);
    const t = pick(st, c, `Defeat an enemy non-leader unit that costs ${costOfCard(st, d)} or less`, foes(st, c).filter(u => nonLeader(st, u) && costOfCard(st, u) <= costOfCard(st, d)), { hint: 'foe' }); if (t !== null) defeat(st, t);
  } },
};
A.TWI_005 = {
  lead: { action: [{ label: 'Play a Separatist card from your hand; it gains Exploit 1', cost: { exh: 1 }, run: (st, c) => {
    const cands = P(st, c.p).hand.filter(u => hasTrait(st, u, 'Separatist') && canPlay(st, c.p, u, { exploit: 1 }));
    const u = pick(st, c, 'Play a Separatist card from your hand (it gains Exploit 1)', cands, { hint: 'play' }); if (u !== null) playCard(st, c.p, u, { exploit: 1 });
  } }] },
  unit: { attack: (st, c) => { addFx(st, { k: 'exploit', p: c.p, n: 3, req: { trait: 'Separatist' }, once: 1, until: 'phase' }); say(st, 'The next Separatist card played this phase gains Exploit 3'); } },
};
const watTambor = (st, c, t) => { if (t !== null && defeatedBy(st, c.p).length) stFx(st, t, 2, 2); };
A.TWI_006 = {
  lead: { action: [{ label: 'If a friendly unit was defeated this phase, give a unit +2/+2 for this phase', cost: { exh: 1 }, run: (st, c) => watTambor(st, c, pick(st, c, 'Give a unit +2/+2 for this phase', all(st), { hint: 'ally' })) }] },
  unit: { attack: (st, c) => { if (defeatedBy(st, c.p).length) watTambor(st, c, pick(st, c, 'You may give another unit +2/+2 for this phase', all(st).filter(u => u !== c.me), { may: true, hint: 'ally' })); } },
};
A.TWI_007 = {
  lead: { action: [{ label: 'If a friendly unit attacked this phase, create a Clone Trooper token', cost: { res: 2, exh: 1 }, run: (st, c) => { if (attackersOf(st, c.p).length) cloneTroopers(st, c.p, 1); } }] },
  unit: { deployed: (st, c) => cloneTroopers(st, c.p, 1), stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && hasTrait(st, u, 'Trooper') ? { h: 1 } : null) },
};
/** The attacks p's units made this phase: [{ u, p, sep (a Separatist unit) }] (rules.js doAttack). */
const attackersOf = (st, p) => (ph(st).attackers || []).filter(x => x.p === p);
const padmeSearch = (st, c) => searchTop(st, c.p, 3, u => hasTrait(st, u, 'Republic'), 1);
A.TWI_008 = {
  lead: { coord: { action: [{ label: 'Search the top 3 cards of your deck for a Republic card and draw it', cost: { res: 1, exh: 1 }, run: padmeSearch }] } },
  unit: { coord: { attack: padmeSearch } },
};
A.TWI_009 = {
  lead: { action: [{ label: 'Attack with a unit; it gains Overwhelm for this attack', cost: { exh: 1 }, run: (st, c) => attackWith(st, c.p, { kw: { overwhelm: true }, prompt: 'Attack with a unit (it gains Overwhelm)' }) }] },
  unit: { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) ? { kw: { overwhelm: true } } : null) },
};
A.TWI_010 = {
  lead: { action: [{ label: 'Deal damage to a unit equal to the number of cards you\'ve drawn this phase', cost: { res: 1, exh: 1 }, run: (st, c) => { const n = (ph(st).drawn || [0, 0])[c.p]; const t = pick(st, c, `Deal ${n} damage to a unit`, all(st), { hint: 'foe' }); if (t !== null) damage(st, t, n); } }] },
  unit: { stat: (st, s, u) => { if (u !== s) return null; const h = P(st, ctrlOf(st, s)).hand.length; return { ...(h >= 3 ? { kw: { saboteur: true } } : {}), p: h >= 6 ? 2 : 0 }; } },
};
A.TWI_011 = {
  lead: { coord: { action: [{ label: 'Attack with a unit; it gets +1/+0 for this attack', cost: { exh: 1 }, run: (st, c) => attackPlus(st, c, 1) }] } },
  unit: { coord: { stat: (st, s, u) => (u === s ? { p: 2 } : null) } },
};
A.TWI_012 = {
  lead: { action: [{ label: 'Attack with a unit (+2/+0 if it attacks a unit)', cost: { exh: 1, baseDmg: 2 }, run: (st, c) => attackWith(st, c.p, { bonusT: (u, t) => (t !== 'base' ? 2 : 0), prompt: 'Attack with a unit (+2/+0 if it attacks a unit)' }) }] },
  unit: { stat: (st, s, u) => (u === s ? { p: Math.floor(baseDmg(st, ctrlOf(st, s)) / 5) } : null) },
};
A.TWI_013 = {
  lead: { action: [{ label: 'Deal 1 damage to a damaged enemy unit (then 1 more if it has 5 or more damage)', cost: { res: 1, exh: 1 }, run: (st, c) => {
    const t = pick(st, c, 'Deal 1 damage to a damaged enemy unit', foes(st, c).filter(x => isDamaged(st, x)), { hint: 'foe' }); if (t === null) return;
    if (damage(st, t, 1) && isUnit(st, t) && card(st, t).d >= 5) damage(st, t, 1);
  } }] },
  unit: { deployed: (st, c) => { for (const u of foes(st, c).filter(x => isDamaged(st, x))) damage(st, u, 2, { defer: true }); sweep(st); } },
};
A.TWI_014 = {
  lead: { action: [{ label: 'Attack with a unit (+1/+0 if you played an event this phase)', cost: { exh: 1 }, run: (st, c) => attackPlus(st, c, playedEvent(st, c.p) ? 1 : 0) }] },
  unit: { attack: (st, c) => { if (!playedEvent(st, c.p)) return; addFx(st, { k: 'mod', u: c.me, v: { p: 1, h: 0 }, until: 'attack' }); G(st).atk.o.first = true; say(st, `${nameOf(st, c.me)} gets +1/+0 and deals combat damage first`); } },
};
A.TWI_015 = {
  lead: { action: [{ label: 'Give a Droid unit Sentinel for this phase', cost: { exh: 1 }, run: (st, c) => { const t = pick(st, c, 'Give a Droid unit Sentinel for this phase', all(st).filter(u => hasTrait(st, u, 'Droid')), { hint: 'ally' }); if (t !== null) kwFx(st, t, { sentinel: true }); } }] },
  unit: { attack: (st, c) => { const t = pick(st, c, 'You may give a Droid unit +1/+0 and Sentinel for this phase', all(st).filter(u => hasTrait(st, u, 'Droid')), { may: true, hint: 'ally' }); if (t !== null) { kwFx(st, t, { sentinel: true }); stFx(st, t, 1, 0); } } },
};
/** Jango Fett: a friendly unit dealt the damage (combat, or a unit's ability) to an enemy unit still in play. */
const jangoIf = (st, c) => c.ev.ctrl !== c.p && c.ev.by === c.p && c.ev.srcUnit && isUnit(st, c.ev.u);
A.TWI_016 = {
  lead: { when: [{ ev: 'unitDamaged', if: (st, c) => jangoIf(st, c) && atHome(st, c.me) && !card(st, c.me).x, may: 'exhaust Jango Fett to exhaust the damaged enemy unit', run: (st, c) => { exhaust(st, c.me); if (isUnit(st, c.ev.u)) exhaust(st, c.ev.u); } }] },
  unit: { when: [{ ev: 'unitDamaged', if: jangoIf, may: 'exhaust the damaged enemy unit', run: (st, c) => { if (isUnit(st, c.ev.u)) exhaust(st, c.ev.u); } }] },
};
const flip = (st, u) => { card(st, u).flip = card(st, u).flip ? 0 : 1; say(st, `${nameOf(st, u)} is now face up`); };
// Chancellor Palpatine // Darth Sidious: each side's name, aspects and traits (the card data lists both sides' together;
// the split of the traits follows the card's printing order: Force, Separatist, Sith are Darth Sidious's)
A.TWI_017 = {
  sides: [
    { ...CARDS.TWI_017, n: 'Chancellor Palpatine', asp: ['Cunning', 'Heroism'], tr: ['Republic', 'Official'] },
    { ...CARDS.TWI_017, n: 'Darth Sidious', asp: ['Cunning', 'Villainy'], tr: ['Force', 'Separatist', 'Sith'], text: CARDS.TWI_017.back },
  ],
  lead: { action: [{ label: 'If a friendly Heroism unit was defeated this phase, draw a card, heal 2 damage from your base, then flip this leader', cost: { exh: 1 }, run: (st, c) => {
    if (!defeatedBy(st, c.p).some(x => (x.asp || []).includes('Heroism'))) return;
    draw(st, c.p, 1); healBase(st, c.p, 2); flip(st, c.me);
  } }] },
  back: { action: [{ label: 'If you played a Villainy card this phase, create a Clone Trooper token, deal 2 damage to each enemy base, then flip this leader', cost: { exh: 1 }, run: (st, c) => {
    if (!ph(st).played[c.p].some(u => hasAspect(st, u, 'Villainy'))) return;
    cloneTroopers(st, c.p, 1); for (const q of opps(st, c)) damageBase(st, q, 2, { by: c.p }); flip(st, c.me);
  } }] },
};
A.TWI_018 = {
  lead: { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'unit' && atHome(st, c.me) && !card(st, c.me).x, may: 'exhaust Quinlan Vos to deal 1 damage to an enemy unit that costs the same as the played unit', run: (st, c) => {
    exhaust(st, c.me);
    const n = costOfCard(st, c.ev.u);
    const t = pick(st, c, `Deal 1 damage to an enemy unit that costs ${n}`, foes(st, c).filter(u => costOfCard(st, u) === n), { hint: 'foe' }); if (t !== null) damage(st, t, 1);
  } }] },
  unit: { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'unit', run: (st, c) => {
    const n = costOfCard(st, c.ev.u);
    const t = pick(st, c, `You may deal 1 damage to an enemy unit that costs ${n} or less`, foes(st, c).filter(u => costOfCard(st, u) <= n), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 1);
  } }] },
};

// ---------------------------------------------------------------------------------------------
// Bases
// ---------------------------------------------------------------------------------------------
A.TWI_019 = { stat: (st, s, u) => (leaderUnit(st, u) && ctrlOf(st, u) === ctrlOf(st, s) ? { h: 1 } : null) };
A.TWI_022 = { when: [{ ev: 'leaderDeployed', if: (st, c) => c.ev.p === c.p, run: (st, c) => battleDroids(st, c.p, 2) }] };
A.TWI_025 = { when: [{ ev: 'leaderDeployed', if: (st, c) => c.ev.p === c.p, run: (st, c) => draw(st, c.p, 1) }] };
A.TWI_028 = { stat: (st, s, u) => (leaderUnit(st, u) && ctrlOf(st, u) === ctrlOf(st, s) ? { p: 1 } : null) };

// ---------------------------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------------------------
const self = (n, h = 0) => (st, s, u) => (u === s ? { p: n, h } : null);
const selfKw = kw => (st, s, u) => (u === s ? { kw } : null);
const otherFriendly = (st, s, f) => units(st, ctrlOf(st, s)).some(x => x !== s && f(x));
const droid = (st, c) => battleDroids(st, c.p, 1);
const clone = (st, c) => cloneTroopers(st, c.p, 1);
const mayDamage = (st, c, n, cands, what = 'a unit') => { const t = pick(st, c, `You may deal ${n} damage to ${what}`, cands, { may: true, hint: 'foe' }); if (t !== null) damage(st, t, n); return t; };
const upTo = (st, c, prompt, cands, n, hint = 'ally') => pickMany(st, c.p, prompt, cands, n, { hint });
/** "Search the top n of your deck for …, reveal it, and draw it" */
const search = (st, c, n, f) => searchTop(st, c.p, n, f, 1);

// Vigilance / Villainy
A.TWI_031 = { played: (st, c) => { if (!defeatedBy(st, c.p).length) return; const t = pick(st, c, 'You may give a unit -1/-1 for this phase', all(st), { may: true, hint: 'foe' }); if (t !== null) stFx(st, t, -1, -1); } };
A.TWI_032 = { defeated: droid };
A.TWI_033 = { played: (st, c) => kwFx(st, c.me, { sentinel: true }), when: [{ ev: 'unitDefeated', if: (st, c) => c.ev.ctrl === c.p && c.ev.u !== c.me, run: (st, c) => { kwFx(st, c.me, { sentinel: true }); say(st, `${nameOf(st, c.me)} gains Sentinel for this phase`); } }] };
A.TWI_034 = {
  noPenalty: (st, s, p, u, o) => ctrlOf(st, s) === p && o.to === s && data(st, u).t === 'upgrade' && hasTrait(st, u, 'Lightsaber'),
  attack: (st, c) => {
    if (card(st, c.me).att.filter(x => hasTrait(st, x, 'Lightsaber')).length < 4) return;
    const n = Math.min(4, foes(st, c).length);
    for (const t of pickMany(st, c.p, 'Defeat an enemy unit', foes(st, c), n, { min: n, hint: 'foe' })) defeat(st, t);
  },
};
A.TWI_035 = { attack: (st, c) => { const t = pick(st, c, 'You may defeat another friendly unit (then draw a card)', mine(st, c).filter(u => u !== c.me), { may: true, hint: 'sac' }); if (t !== null && defeat(st, t)) draw(st, c.p, 1); } };
A.TWI_036 = { played: (st, c) => { const t = pick(st, c, 'Defeat an enemy unit with 2 or less remaining HP', foes(st, c).filter(u => remaining(st, u) <= 2), { hint: 'foe' }); if (t !== null) defeat(st, t); } };
A.TWI_038 = { attack: (st, c) => { const t = pick(st, c, 'Give an enemy space unit -2/-2 for this phase', foes(st, c).filter(x => space(st, x)), { hint: 'foe' }); if (t !== null) stFx(st, t, -2, -2); } };
A.TWI_039 = { played: (st, c) => { const t = pick(st, c, 'Give an enemy unit -4/-0 for this phase; it can\'t attack this phase', foes(st, c), { hint: 'foe' }); if (t === null) return; stFx(st, t, -4, 0); addFx(st, { k: 'noAttack', u: t, until: 'phase' }); } };
A.TWI_042 = { stat: (st, s, u) => (ctrlOf(st, u) === ctrlOf(st, s) && (ph(st).healed || []).includes(u) ? { p: 1 } : null) };
A.TWI_043 = { stat: (st, s, u) => (u === s && otherFriendly(st, s, x => hasTrait(st, x, 'Republic')) ? { kw: { sentinel: true } } : null), defeated: clone };
A.TWI_044 = { played: (st, c) => {
  const t = pick(st, c, 'You may heal up to 2 damage from another unit (this unit takes that much)', all(st).filter(u => u !== c.me && isDamaged(st, u)), { may: true, hint: 'heal' }); if (t === null) return;
  const n = num(st, c.p, `Heal how much from ${nameOf(st, t)}?`, 1, Math.min(2, card(st, t).d));
  const h = heal(st, t, n); if (h && isUnit(st, c.me)) damage(st, c.me, h);
} };
A.TWI_045 = { coord: { stat: self(0, 3) } };
const typho = (st, c) => { const t = pick(st, c, 'Give a unit Sentinel for this phase', all(st), { hint: 'ally' }); if (t !== null) kwFx(st, t, { sentinel: true }); };
A.TWI_046 = { played: typho, attack: typho };
A.TWI_047 = { giveAction: (st, s, u) => [{ label: 'Discard cards from an opponent\'s deck equal to half this unit\'s remaining HP, rounded up (Satine Kryze)', cost: { exh: 1 }, run: (st, c) => { const n = Math.ceil(Math.max(0, remaining(st, c.me)) / 2); const q = pickOpp(st, c, 'Satine Kryze: discard from which opponent\'s deck?'); const gone = discardTop(st, q, n); say(st, `${seatName(st, q)} discards ${gone.length} card${gone.length === 1 ? '' : 's'} from their deck`); } }] };
const aethersprite = (st, c) => {
  if (!yn(st, c.p, 'Deal 1 damage to Obi-Wan\'s Aethersprite and 2 damage to another space unit?')) return;
  const t = pick(st, c, 'Deal 2 damage to another space unit', all(st).filter(u => space(st, u) && u !== c.me), { hint: 'foe' });
  damage(st, c.me, 1, { defer: true }); if (t !== null) damage(st, t, 2, { defer: true }); sweep(st);
};
A.TWI_048 = { played: aethersprite, attack: aethersprite };
A.TWI_049 = { defend: clone };
A.TWI_050 = { coord: { stat: selfKw({ grit: true }) }, played: (st, c) => { const b = pickUnitOrBase(st, c.p, `Choose a base: heal ${units(st, c.p).length} damage from it`, [], { hint: 'heal' }); if (b !== null) healBase(st, Number(b.slice(1)), units(st, c.p).length); } };
A.TWI_053 = { completes: (st, c) => { const t = pick(st, c, 'Choose a unique unit: this phase, prevent 1 of any damage dealt to it', all(st).filter(x => isUnique(st, x)), { hint: 'ally' }); if (t !== null) { addFx(st, { k: 'reduceDmg', u: t, n: 1, until: 'phase' }); say(st, `Damage to ${nameOf(st, t)} is reduced by 1 this phase`); } } };
A.TWI_054 = { stat: (st, s, u) => (u === s && mostFoeUnits(st, ctrlOf(st, s)) >= 3 ? { kw: { sentinel: true } } : null) };
A.TWI_056 = { action: [{ label: 'Heal 2 damage from a unit or base', cost: { res: 2, exh: 1 }, run: (st, c) => { const t = pickUnitOrBase(st, c.p, 'Heal 2 damage from a unit or base', all(st), { hint: 'heal' }); if (t === null) return; if (typeof t === 'string') healBase(st, Number(t.slice(1)), 2); else heal(st, t, 2); } }] };
const forceUpgrade = (st, p) => all(st).some(h => card(st, h).att.some(x => ctrlOf(st, x) === p && hasTrait(st, x, 'Force')));
A.TWI_058 = { stat: (st, s, u) => (u === s && (units(st, ctrlOf(st, s)).some(x => hasTrait(st, x, 'Force')) || forceUpgrade(st, ctrlOf(st, s))) ? { p: 1, h: 1 } : null) };
A.TWI_059 = { played: (st, c) => damage(st, c.me, 2) };
A.TWI_060 = { played: (st, c) => { if (mine(st, c).some(x => isDamaged(st, x))) droid(st, c); } };
A.TWI_061 = { coord: { stat: selfKw({ sentinel: true }) } };
A.TWI_062 = { stat: (st, s, u) => (u === s && card(st, s).d === 0 ? { kw: { restore: 2 } } : null) };
A.TWI_063 = { attack: (st, c) => { const t = pick(st, c, 'Give an enemy unit -1/-1 for this phase', foes(st, c), { hint: 'foe' }); if (t !== null) stFx(st, t, -1, -1); } };
A.TWI_064 = { coord: { when: [{ ev: 'played', if: (st, c) => c.ev.p !== c.p && ph(st).played[c.ev.p].length === 2, may: 'draw 2 cards (your opponent played their second card this phase)', run: (st, c) => draw(st, c.p, 2) }] } };
A.TWI_066 = { attack: droid };
A.TWI_067 = {
  played: (st, c) => { for (const u of foes(st, c).filter(x => ground(st, x))) addFx(st, { k: 'mod', u, v: { p: -5, h: 0 }, until: 'phase' }); say(st, 'Each enemy ground unit gets -5/-0 for this phase'); },
  when: [{ ev: 'regroupStart', run: (st, c) => heal(st, c.me, 5) }],
};
// Command / Villainy
A.TWI_079 = { defeated: droid };
A.TWI_080 = { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'unit' && c.ev.u !== c.me && !card(st, c.me).x, may: 'exhaust Poggle the Lesser to create a Battle Droid token', run: (st, c) => { exhaust(st, c.me); droid(st, c); } }] };
A.TWI_081 = { stat: (st, s, u) => (u === s && otherFriendly(st, s, x => hasTrait(st, x, 'Separatist')) ? { kw: { ambush: true } } : null) };
A.TWI_082 = { action: [{ label: 'Attack with a Droid unit, then with another Droid unit (once each round)', cost: { round: 1 }, run: (st, c) => {
  if (!attackWith(st, c.p, { filter: u => hasTrait(st, u, 'Droid'), prompt: 'Attack with a Droid unit' })) return;
  const first = G(st).lastAttacker;
  attackWith(st, c.p, { filter: u => u !== first && hasTrait(st, u, 'Droid'), prompt: 'Attack with another Droid unit' });
} }] };
A.TWI_083 = { defend: droid };
A.TWI_084 = { played: (st, c) => battleDroids(st, c.p, 2), attack: (st, c) => { for (const u of mine(st, c).filter(x => isToken(st, x))) addFx(st, { k: 'mod', u, v: { p: 1, h: 1 }, until: 'phase' }); say(st, 'Each friendly token unit gets +1/+1 for this phase'); } };
A.TWI_085 = { attack: (st, c) => { const n = hasInitiative(st, c.p) ? 2 : 1; for (const t of upTo(st, c, `You may give another unit +2/+2 for this phase`, all(st).filter(u => u !== c.me), n)) stFx(st, t, 2, 2); } };
const defeatedThisPhase = (st, u) => ph(st).defeated.some(x => x.u === u);
A.TWI_086 = { played: (st, c) => { for (const t of upTo(st, c, 'Return a unit that was defeated this phase from your discard pile to your hand', P(st, c.p).disc.filter(u => data(st, u).t === 'unit' && defeatedThisPhase(st, u)), 3, 'best')) { moveTo(st, t, 'hand'); say(st, `${seatName(st, c.p)} returns ${nameOf(st, t)} to their hand`); } } };
A.TWI_090 = { coord: { stat: self(2, 2) } };
A.TWI_091 = { played: (st, c) => { if (mine(st, c).some(u => hasTrait(st, u, 'Republic') && canAttackU(st, u)) && yn(st, c.p, 'Attack with a Republic unit (+2/+0 for this attack)?')) attackWith(st, c.p, { p: 2, filter: u => hasTrait(st, u, 'Republic'), prompt: 'Attack with a Republic unit (+2/+0)' }); } };
A.TWI_092 = { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) && hasAspect(st, u, 'Heroism') ? { h: 1 } : null) };
A.TWI_094 = { stat: (st, s, u) => (ctrlOf(st, u) === ctrlOf(st, s) && isToken(st, u) ? { p: 1 } : null), attack: clone };
A.TWI_095 = { coord: { played: clone } };
A.TWI_096 = { coord: { attack: (st, c) => { addFx(st, { k: 'noCombatDmg', u: c.me, until: 'attack' }); say(st, `All combat damage to ${nameOf(st, c.me)} is prevented for this attack`); } } };
A.TWI_097 = { played: (st, c) => cloneTroopers(st, c.p, 2) };
A.TWI_098 = { costSelf: (st, u, p) => -mostFoeUnits(st, p) };
A.TWI_101 = { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'unit' && c.ev.u !== c.me && !card(st, c.me).x, may: 'exhaust Mas Amedda to search the top 4 cards of your deck for a unit', run: (st, c) => { exhaust(st, c.me); search(st, c, 4, u => data(st, u).t === 'unit'); } }] };
A.TWI_104 = { defeated: (st, c) => { const t = pick(st, c, 'You may give a Trooper unit +2/+2 for this phase', all(st).filter(u => hasTrait(st, u, 'Trooper')), { may: true, hint: 'ally' }); if (t !== null) stFx(st, t, 2, 2); } };
A.TWI_105 = { action: [{ label: 'Attack with a unit; it gets +2/+0 for this attack', cost: { res: 2, exh: 1 }, run: (st, c) => attackPlus(st, c, 2) }] };
A.TWI_109 = { played: (st, c) => { if (!otherFriendly(st, c.me, x => hasTrait(st, x, 'Republic'))) return; const b = pickUnitOrBase(st, c.p, 'You may heal 3 damage from a base', [], { may: true, hint: 'heal' }); if (b !== null) healBase(st, Number(b.slice(1)), 3); } };
A.TWI_110 = {
  played: (st, c) => { card(st, c.me).huy = undefined; const t = pick(st, c, 'Choose another friendly unit: it gets +2/+2 while Huyang is in play', mine(st, c).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) { card(st, c.me).huy = t; say(st, `${nameOf(st, t)} gets +2/+2 while Huyang is in play`); } },
  stat: (st, s, u) => (card(st, s).huy === u ? { p: 2, h: 2 } : null),
};
A.TWI_112 = { played: (st, c) => { if (hasInitiative(st, c.p)) droid(st, c); } };
A.TWI_114 = { coord: { stat: (st, s, u) => (u !== s && ctrlOf(st, u) === ctrlOf(st, s) ? { p: 1, h: 1, kw: { overwhelm: true } } : null) } };
A.TWI_116 = { preEnter: (st, c) => {
  const t = pick(st, c, 'You may have Clone enter play as a copy of a non-leader, non-Vehicle unit', all(st).filter(u => nonLeader(st, u) && !hasTrait(st, u, 'Vehicle')), { may: true, hint: 'best' });
  if (t === null) return null;
  say(st, `Clone enters play as a copy of ${nameOf(st, t)}`);
  return { copy: idOf(st, t) };   // a copy of a copy copies what it copies
} };
// Aggression / Villainy and Heroism
A.TWI_130 = { stat: (st, s, u) => { if (u !== s) return null; const r = {}; if (otherFriendly(st, s, x => hasTrait(st, x, 'Mandalorian'))) r.kw = { overwhelm: true, saboteur: true }; if (otherFriendly(st, s, x => hasTrait(st, x, 'Trooper'))) r.p = 1; return r; } };
A.TWI_131 = { defeated: (st, c) => { const b = pickUnitOrBase(st, c.p, 'Deal 2 damage to a base', [], { hint: 'foe' }); if (b !== null) hitAny(st, b, 2, c.p); } };
A.TWI_132 = { noBaseHeal: true };
A.TWI_134 = { attack: (st, c) => { if ((ph(st).attackers || []).some(x => x.p === c.p && x.sep && x.u !== c.me)) stFx(st, c.me, 3, 0); } };
A.TWI_135 = { twoDefenders: true };
A.TWI_137 = { played: (st, c) => { if (units(st, c.p).length < mostFoeUnits(st, c.p)) { ready(st, c.me); say(st, `${nameOf(st, c.me)} readies`); } } };
A.TWI_138 = { played: (st, c) => { for (const x of (c.ev.o && c.ev.o.exploited) || []) { const t = pick(st, c, `You may deal ${x.p} damage to an enemy unit (for exploiting ${CARDS[x.id].n})`, foes(st, c), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, x.p); } } };
A.TWI_142 = { stat: (st, s, u) => (u === s && baseDmg(st, ctrlOf(st, s)) >= 15 ? { p: 2 } : null) };
A.TWI_143 = { stat: (st, s, u) => (u === s && foesDefeated(st, ctrlOf(st, s)).length ? { p: 1, kw: { saboteur: true } } : null) };
A.TWI_144 = { played: clone };
A.TWI_145 = { played: (st, c) => battleDroids(st, pickOpp(st, c, 'Jesse: which opponent creates 2 Battle Droid tokens?'), 2) };
const steela = (st, c) => { if (yn(st, c.p, 'Deal 2 damage to your base to search the top 8 cards of your deck for a Tactic card?')) { damageBase(st, c.p, 2); search(st, c, 8, u => hasTrait(st, u, 'Tactic')); } };
A.TWI_146 = { played: steela, defeated: steela };
A.TWI_147 = { coord: { attack: (st, c) => draw(st, c.p, 1) } };
A.TWI_148 = { defeated: (st, c) => { for (const q of opps(st, c)) { const t = pickUnit(st, q, 'Discard a card from your hand', P(st, q).hand, { hint: 'worst' }); if (t !== null) discardFromHand(st, q, t); } } };
A.TWI_149 = { played: (st, c) => { const n = mine(st, c).filter(u => hasTrait(st, u, 'Republic')).length; const t = pick(st, c, `Deal ${n} damage to an enemy unit`, foes(st, c), { hint: 'foe' }); if (t !== null) damage(st, t, n); } };
A.TWI_150 = { attack: (st, c) => { if (baseDmg(st, c.p) < 15) return; for (const u of foes(st, c).filter(x => ground(st, x))) damage(st, u, 1, { defer: true }); sweep(st); } };
const resolute = (st, c) => { const t = pick(st, c, 'Deal 2 damage to an enemy unit and each other enemy unit with the same name', foes(st, c), { hint: 'foe' }); if (t === null) return; const n = nameOf(st, t); for (const u of foes(st, c).filter(x => nameOf(st, x) === n)) damage(st, u, 2, { defer: true }); sweep(st); };
A.TWI_151 = { costSelf: (st, u, p) => -Math.floor(baseDmg(st, p) / 5), played: resolute, attack: resolute };
A.TWI_154 = { attack: (st, c) => { if (P(st, c.p).hand.length) return; mayDamage(st, c, 3, all(st).filter(x => ground(st, x)), 'a ground unit'); } };
A.TWI_157 = { action: [{ label: 'Deal 2 damage to a base', cost: { res: 2, exh: 1 }, run: (st, c) => { const b = pickUnitOrBase(st, c.p, 'Deal 2 damage to a base', [], { hint: 'foe' }); if (b !== null) hitAny(st, b, 2, c.p); } }] };
A.TWI_158 = { coord: { stat: self(2) } };
A.TWI_160 = { played: (st, c) => { if (otherFriendly(st, c.me, x => hasTrait(st, x, 'Separatist'))) damageBase(st, pickOpp(st, c, 'Vanguard Droid Bomber: deal 2 damage to which enemy base?', { hint: 'foe' }), 2, { by: c.p }); } };
A.TWI_162 = { coord: { played: (st, c) => {
  if (!mine(st, c).length || !foes(st, c).length || !yn(st, c.p, 'Deal 2 damage to a friendly unit and 2 damage to an enemy unit in the same arena?')) return;
  const f = pick(st, c, 'Deal 2 damage to a friendly unit', mine(st, c), { hint: 'sac' });
  const e = pick(st, c, 'Deal 2 damage to an enemy unit in the same arena', foes(st, c).filter(u => f === null || arenaOf(st, u) === arenaOf(st, f)), { hint: 'foe' });
  if (f !== null) damage(st, f, 2, { defer: true }); if (e !== null) damage(st, e, 2, { defer: true }); sweep(st);
} } };
A.TWI_163 = { stat: (st, s, u) => (u === s && otherFriendly(st, s, x => hasTrait(st, x, 'Trooper')) ? { p: 2 } : null) };
A.TWI_164 = { coord: { stat: selfKw({ raid: 2 }) }, defeated: (st, c) => { for (const u of foes(st, c).filter(x => ground(st, x))) damage(st, u, 1, { defer: true }); sweep(st); } };
A.TWI_165 = { coord: { attack: (st, c) => mayDamage(st, c, 3, all(st).filter(x => ground(st, x)), 'a ground unit') } };
A.TWI_166 = { when: [{ ev: 'attackBegins', if: (st, c) => ctrlOf(st, c.ev.u) !== c.p && arenaOf(st, c.ev.u) === 'ground' && c.ev.t === 'base', run: (st, c) => { ready(st, c.me); say(st, `${nameOf(st, c.me)} readies`); } }] };
A.TWI_167 = { played: (st, c) => mayDamage(st, c, 2, all(st).filter(x => ground(st, x)), 'a ground unit') };
// Cunning / Villainy and Heroism
A.TWI_179 = { attack: (st, c) => {
  const cands = [...mine(st, c).filter(u => !card(st, u).x && (hasTrait(st, u, 'Droid') || nameOf(st, u) === 'General Grievous')), ...leadersHome(st, c.p).filter(l => nameOf(st, l) === 'General Grievous' && !card(st, l).x)];
  const t = pick(st, c, 'You may exhaust a friendly Droid unit or General Grievous (this unit gets +2/+0 for this attack)', cands, { may: true, hint: 'worst' });
  if (t === null) return; exhaust(st, t); addFx(st, { k: 'mod', u: c.me, v: { p: 2, h: 0 }, until: 'attack' }); say(st, `${nameOf(st, c.me)} gets +2/+0 for this attack`);
} };
A.TWI_180 = { stat: (st, s, u) => (u === s && otherFriendly(st, s, x => hasTrait(st, x, 'Separatist')) ? { kw: { raid: 2 } } : null) };
const p38 = (st, c) => mayDamage(st, c, 1, all(st));
A.TWI_181 = { played: p38, defeated: p38 };
A.TWI_183 = { attack: (st, c) => { if (!readyRes(st, defender(st, c)).length) droid(st, c); } };
A.TWI_184 = { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'unit' && c.ev.u !== c.me && hasTrait(st, c.ev.u, 'Separatist'), run: (st, c) => { const n = costOfCard(st, c.ev.u); const t = pick(st, c, `You may exhaust a unit that costs ${n} or less`, all(st).filter(u => costOfCard(st, u) <= n), { may: true, hint: 'foe' }); if (t !== null) exhaust(st, t); } }] };
A.TWI_185 = {
  // "For each opponent, you may exhaust a unit / a resource that player controls"
  played: (st, c) => { for (const q of opps(st, c)) { const t = pick(st, c, `You may exhaust a unit ${seatName(st, q)} controls`, units(st, q), { may: true, hint: 'foe' }); if (t !== null) exhaust(st, t); } },
  attack: (st, c) => { for (const q of opps(st, c)) { const r = readyRes(st, q); if (r.length && yn(st, c.p, `Exhaust a resource ${opps(st, c).length === 1 ? 'your opponent' : seatName(st, q)} controls?`)) { exhaust(st, r[0]); say(st, `${seatName(st, c.p)} exhausts a resource of ${seatName(st, q)}`); } } },
};
A.TWI_186 = { attack: (st, c) => { const n = defeatedBy(st, c.p).length; let k = 0; for (const r of P(st, c.p).res) if (k < n && card(st, r).x) { ready(st, r); k++; } if (k) say(st, `${seatName(st, c.p)} readies ${k} resource${k === 1 ? '' : 's'}`); } };
A.TWI_191 = { played: (st, c) => { const t = pick(st, c, 'You may return a friendly non-leader, non-Vehicle unit to its owner\'s hand', mine(st, c).filter(u => nonLeader(st, u) && !hasTrait(st, u, 'Vehicle')), { may: true, hint: 'best' }); if (t !== null) bounce(st, t); } };
A.TWI_192 = { coord: { attack: (st, c) => { const t = pick(st, c, 'Give an enemy unit -3/-0 for this phase', foes(st, c), { hint: 'foe' }); if (t !== null) stFx(st, t, -3, 0); } } };
A.TWI_193 = { played: (st, c) => { const t = pick(st, c, 'You may discard a card from your hand (then search the top 3 cards of your deck for a card and draw it)', P(st, c.p).hand, { may: true, hint: 'worst' }); if (t === null) return; discardFromHand(st, c.p, t); searchTop(st, c.p, 3, () => true, 1); } };
A.TWI_194 = {
  stat: (st, s, u) => (u === s && units(st, ctrlOf(st, s)).length < mostFoeUnits(st, ctrlOf(st, s)) ? { kw: { ambush: true } } : null),
  action: [{ label: 'Return this unit and each upgrade on her to their owners\' hands', cost: { res: 2 }, run: (st, c) => { for (const up of card(st, c.me).att.slice()) detach(st, up, 'hand'); bounce(st, c.me); } }],
};
// the printed text: "a ground unit" (Forceteki limits it to enemy ground units)
A.TWI_195 = {
  stat: (st, s, u) => (u === s && card(st, s).x ? { kw: { untargetable: true } } : null),
  attack: (st, c) => {
    if (!P(st, c.p).deck.length || !yn(st, c.p, 'Discard the top card of your deck (2 damage to a ground unit if it shares no aspect with your base)?')) return;
    const [d] = discardTop(st, c.p, 1); say(st, `${seatName(st, c.p)} discards ${nameOf(st, d)} from their deck`);
    const baseAsp = aspectsOf(st, P(st, c.p).base);
    if (aspectsOf(st, d).some(a => baseAsp.includes(a))) return;
    const t = pick(st, c, 'Deal 2 damage to a ground unit', all(st).filter(x => ground(st, x)), { hint: 'foe' }); if (t !== null) damage(st, t, 2);
  },
};
A.TWI_196 = { coord: { stat: selfKw({ raid: 3 }) } };
A.TWI_197 = { costSelf: (st, u, p) => (units(st, p).length >= 3 ? -1 : 0) };
const enfys = (st, c) => { const t = pick(st, c, 'You may return an enemy non-leader unit with less power than this unit to its owner\'s hand', foes(st, c).filter(u => nonLeader(st, u) && isUnit(st, c.me) && power(st, u) < power(st, c.me)), { may: true, hint: 'foe' }); if (t !== null) bounce(st, t); };
A.TWI_198 = { played: enfys, attack: enfys };
A.TWI_202 = { attack: (st, c) => {
  const opts = [...all(st).map(u => `c${u}`), `b${c.p}`, ...opps(st, c).map(q => `b${q}`)];
  const v = opts[Math.floor(rnd(st) * opts.length)];
  if (v[0] === 'b') { say(st, 'Jar Jar Binks hits a base at random'); hitAny(st, v, 2, c.p); } else { say(st, `Jar Jar Binks hits ${nameOf(st, Number(v.slice(1)))} at random`); damage(st, Number(v.slice(1)), 2); }
} };
A.TWI_203 = { tokensReady: true, attack: (st, c) => { if (ph(st).left.length) clone(st, c); } };
A.TWI_205 = { coord: { stat: (st, s, u) => { const a = atkNow(st); return a && a.u === s && (a.t === u || a.t2 === u) ? { p: -2 } : null; } } };
A.TWI_206 = { action: [{ label: 'Exhaust a unit with 4 or less power', cost: { res: 2, exh: 1 }, run: (st, c) => { const t = pick(st, c, 'Exhaust a unit with 4 or less power', all(st).filter(u => power(st, u) <= 4), { hint: 'foe' }); if (t !== null) exhaust(st, t); } }] };
A.TWI_208 = { played: (st, c) => draw(st, c.p, 1), defeated: (st, c) => { const t = pick(st, c, 'Discard a card from your hand', P(st, c.p).hand, { hint: 'worst' }); if (t !== null) discardFromHand(st, c.p, t); } };
A.TWI_210 = { when: [{ ev: 'played', if: (st, c) => c.ev.p !== c.p && c.ev.paid < c.ev.printed, run: (st, c) => {
  const t = pick(st, c, 'Ready or exhaust a unit', all(st), { hint: 'any' }); if (t === null) return;
  if (choose(st, c.p, `${nameOf(st, t)}: ready or exhaust it?`, [['r', 'Ready'], ['x', 'Exhaust']]) === 'sr') ready(st, t); else exhaust(st, t);
} }] };
A.TWI_211 = { played: (st, c) => {
  const t = pick(st, c, 'Take control of an enemy token unit and ready it', foes(st, c).filter(x => isToken(st, x)), { hint: 'foe' }); if (t === null) return;
  const was = ownerOf(st, t); takeControl(st, t, c.p); ready(st, t); addFx(st, { k: 'controlBack', u: t, p: was });
} };
A.TWI_212 = { played: (st, c) => { if (!canPay(st, c.p, 2) || !yn(st, c.p, 'Pay 2 resources to deal 2 damage to a unit?')) return; pay(st, c.p, 2); const t = pick(st, c, 'Deal 2 damage to a unit', all(st), { hint: 'foe' }); if (t !== null) damage(st, t, 2); } };
A.TWI_215 = { played: (st, c) => { const t = pick(st, c, 'You may return a non-leader unit that costs 3 or less to its owner\'s hand', all(st).filter(u => nonLeader(st, u) && costOfCard(st, u) <= 3), { may: true, hint: 'foe' }); if (t !== null) bounce(st, t); } };
A.TWI_216 = { when: [{ ev: 'played', if: (st, c) => c.ev.p === c.p && c.ev.t === 'event' && P(st, c.p).disc.some(u => data(st, u).t === 'unit' && hasTrait(st, u, 'Clone')), run: (st, c) => {
  const t = pick(st, c, 'You may put a Clone unit from your discard pile on the bottom of your deck (then draw a card)', P(st, c.p).disc.filter(u => data(st, u).t === 'unit' && hasTrait(st, u, 'Clone')), { may: true, hint: 'worst' });
  if (t === null) return; putOnBottom(st, t); say(st, `${seatName(st, c.p)} puts ${nameOf(st, t)} on the bottom of their deck`); draw(st, c.p, 1);
} }] };
A.TWI_217 = { played: (st, c) => { const t = pick(st, c, 'Exhaust an enemy ground unit', foes(st, c).filter(x => ground(st, x)), { hint: 'foe' }); if (t !== null) exhaust(st, t); } };
// Villainy, Heroism, neutral
const escort = (st, c) => droid(st, c);
A.TWI_229 = { played: escort, defeated: escort };
A.TWI_234 = {
  played: (st, c) => battleDroids(st, c.p, 4),
  attack: (st, c) => { const ts = upTo(st, c, 'You may exhaust a friendly Separatist unit (1 damage to the defending player\'s base each)', mine(st, c).filter(u => u !== c.me && !card(st, u).x && hasTrait(st, u, 'Separatist')), 99, 'worst'); for (const u of ts) exhaust(st, u); if (ts.length) damageBase(st, defender(st, c), ts.length, { by: c.p }); },
};
A.TWI_235 = { defeated: (st, c) => battleDroids(st, c.p, 3) };
A.TWI_240 = { coord: { stat: self(1, 1) } };
A.TWI_243 = { coord: { stat: selfKw({ saboteur: true }) } };
A.TWI_246 = {
  played: (st, c) => { const t = pick(st, c, 'You may return a Republic unit from your discard pile to your hand', P(st, c.p).disc.filter(u => data(st, u).t === 'unit' && hasTrait(st, u, 'Republic')), { may: true, hint: 'best' }); if (t !== null) { moveTo(st, t, 'hand'); say(st, `${seatName(st, c.p)} returns ${nameOf(st, t)} to their hand`); } },
  attack: (st, c) => { addFx(st, { k: 'cost', p: c.p, n: -1, req: { trait: 'Republic' }, left: 3, until: 'phase' }); say(st, 'Each of the next 3 Republic cards played this phase costs 1 less'); },
};
A.TWI_247 = { defeated: (st, c) => cloneTroopers(st, c.p, 2) };
A.TWI_252 = { played: (st, c) => { const q = pickOpp(st, c, 'Aggrieved Parliamentarian: choose an opponent'); const d = P(st, q).disc.slice(); for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rnd(st) * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } for (const u of d) putOnBottom(st, u); say(st, `${seatName(st, q)} shuffles their discard pile onto the bottom of their deck`); } };
A.TWI_255 = { blankLeaders: true };

// ---------------------------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------------------------
GRANTS.twiPyrrhic = (st, c) => { const t = pick(st, c, 'Deal 2 damage to an enemy unit', foes(st, c), { hint: 'foe' }); if (t !== null) damage(st, t, 2); };
GRANTS.twiKamino = (st, c) => cloneTroopers(st, c.p, 1);
const forPhase = (st, list, p, h, what) => { for (const u of list) addFx(st, { k: 'mod', u, v: { p, h }, until: 'phase' }); if (list.length) say(st, what); sweep(st); };
const lookDraw1 = (st, c, n) => {
  const top = topCards(st, c.p, n); if (!top.length) return;
  peek(st, c.p, top);
  const t = pick(st, c, 'Draw one of these cards (the others go to the bottom of your deck)', top, { hint: 'best' });
  moveTo(st, t, 'hand'); say(st, `${seatName(st, c.p)} draws a card`);
  bottomRandom(st, top.filter(u => u !== t));
};
/** Units sharing at least one trait with every unit in `chosen`. */
const sharesTrait = (st, u, chosen) => chosen.every(x => traitsOf(st, u).some(t => hasTrait(st, x, t)));

E('TWI_040', (st, c) => {
  if (!foesDefeated(st, c.p).length) return;
  const cands = [...P(st, c.p).hand, ...players(st).flatMap(q => P(st, q).disc)].filter(u => data(st, u).t === 'upgrade' && upgradeHosts(st, c.p, u).length && canPlay(st, c.p, u, { noPenalty: true }));
  const u = pick(st, c, 'Play an upgrade from your hand or any discard pile, ignoring its aspect penalty', cands, { hint: 'play' }); if (u !== null) playCard(st, c.p, u, { noPenalty: true });
});
E('TWI_041', (st, c) => { const t = pick(st, c, 'Defeat a non-leader unit (your base takes damage equal to its power)', all(st).filter(x => nonLeader(st, x)), { hint: 'foe' }); if (t === null) return; const n = power(st, t); if (defeat(st, t)) damageBase(st, c.p, n); });
E('TWI_052', (st, c) => { const t = pick(st, c, 'Give a unit that entered play this phase -4/-4 for this phase', all(st).filter(u => card(st, u).ent === G(st).round && G(st).phase === 'action'), { hint: 'foe' }); if (t !== null) stFx(st, t, -4, -4); });
E('TWI_055', (st, c) => {
  const t = pick(st, c, 'Give a unit -2/-2 for this phase', all(st), { hint: 'foe' }); if (t === null) return;
  const q = ctrlOf(st, t); stFx(st, t, -2, -2);
  if (units(st, c.p).length < units(st, q).length) { const t2 = pick(st, c, 'Give another unit -2/-2 for this phase', all(st).filter(u => u !== t), { hint: 'foe' }); if (t2 !== null) stFx(st, t2, -2, -2); }
});
E('TWI_072', (st, c) => { const t = pick(st, c, 'Choose a friendly unit: each enemy unit gets -4/-0 while attacking it this phase', mine(st, c), { hint: 'ally' }); if (t !== null) { addFx(st, { k: 'vsAttacker', t, p: -4, until: 'phase' }); say(st, `Enemy units get -4/-0 while attacking ${nameOf(st, t)} this phase`); } });
E('TWI_073', (st, c) => { healUnit(st, c, 3); droid(st, c); });
E('TWI_074', (st, c) => { const t = pick(st, c, 'Give a unit Sentinel for this phase', all(st), { hint: 'ally' }); if (t === null) return; kwFx(st, t, { sentinel: true }); if (hasInitiative(st, c.p)) stFx(st, t, 2, 2); });
E('TWI_075', (st, c) => forPhase(st, foes(st, c), -1, -1, 'Each enemy unit gets -1/-1 for this phase'));
E('TWI_076', (st, c) => { const t = pick(st, c, 'Defeat a unit that costs 3 or less', all(st).filter(u => costOfCard(st, u) <= 3), { hint: 'foe' }); if (t !== null) defeat(st, t); battleDroids(st, c.p, 2); });
E('TWI_078', (st, c) => { const q = pickOpp(st, c, 'The Invasion of Christophsis: choose an opponent (each unit they control is defeated)', { hint: 'foe' }); for (const u of units(st, q)) defeat(st, u); });
E('TWI_088', (st, c) => { const ts = upTo(st, c, 'Put a unit from your discard pile on the bottom of your deck (a Battle Droid token each)', P(st, c.p).disc.filter(u => data(st, u).t === 'unit'), 4, 'worst'); bottomRandom(st, ts.map(u => { moveTo(st, u, 'deck'); return u; })); if (ts.length) battleDroids(st, c.p, ts.length); });
E('TWI_089', (st, c) => {
  const ch = upTo(st, c, 'Choose a friendly unit (they are defeated afterwards)', mine(st, c), mine(st, c).length, 'sac');
  const sum = ch.reduce((n, u) => n + power(st, u), 0);
  const u = pick(st, c, `You may play a unit that costs ${sum} or less from your hand for free`, P(st, c.p).hand.filter(x => data(st, x).t === 'unit' && costOfCard(st, x) <= sum), { may: true, hint: 'play' });
  if (u !== null) playCard(st, c.p, u, { free: true });
  for (const x of ch) if (isUnit(st, x)) defeat(st, x);
});
E('TWI_099', (st, c) => { const t = pick(st, c, 'Deal damage to an enemy unit equal to the number of units you control in its arena', foes(st, c), { hint: 'foe' }); if (t !== null) damage(st, t, mine(st, c).filter(u => arenaOf(st, u) === arenaOf(st, t)).length); });
E('TWI_100', (st, c) => { if (mine(st, c).filter(u => hasTrait(st, u, 'Official')).length >= 3) draw(st, c.p, 3); });
E('TWI_102', (st, c) => { if (choose(st, c.p, 'Manufactured Soldiers: choose one', [['c', 'Create 2 Clone Trooper tokens'], ['d', 'Create 3 Battle Droid tokens']]) === 'sc') cloneTroopers(st, c.p, 2); else battleDroids(st, c.p, 3); });
E('TWI_103', (st, c) => { for (const u of mine(st, c)) addFx(st, { k: 'grant', u, key: 'defeated', name: 'twiPyrrhic', until: 'phase' }); say(st, 'For this phase, each friendly unit gains "When Defeated: Deal 2 damage to an enemy unit."'); });
E('TWI_125', (st, c) => { const n = num(st, c.p, 'Pay how many resources? (that many Clone Troopers for you, Battle Droids for your opponent)', 0, funds(st, c.p)); if (!n) return; pay(st, c.p, n); cloneTroopers(st, c.p, n); for (const q of opps(st, c)) battleDroids(st, q, n); });
E('TWI_126', (st, c) => forPhase(st, mine(st, c), 1, 1, 'Each friendly unit gets +1/+1 for this phase'));
E('TWI_129', (st, c) => { for (const u of mine(st, c).filter(x => hasTrait(st, x, 'Republic'))) { addFx(st, { k: 'mod', u, v: { kw: { restore: 2 } }, until: 'phase' }); addFx(st, { k: 'grant', u, key: 'defeated', name: 'twiKamino', until: 'phase' }); } say(st, 'For this phase, each friendly Republic unit gains Restore 2 and "When Defeated: Create a Clone Trooper token."'); });
E('TWI_139', (st, c) => { attackWith(st, c.p, { bonusT: (u, t) => (t !== 'base' && isUnit(st, t) ? card(st, t).d : 0), prompt: 'Attack with a unit (+1/+0 for each damage on the defender)' }); });
E('TWI_140', (st, c) => { const t = pick(st, c, 'Defeat a friendly unit (then deal 4 damage to a unit)', mine(st, c), { hint: 'sac' }); if (t === null || !defeat(st, t)) return; const d = pick(st, c, 'Deal 4 damage to a unit', all(st), { hint: 'foe' }); if (d !== null) damage(st, d, 4); });
E('TWI_153', (st, c) => {
  const ch = [];
  while (ch.length < 3) {
    const cands = all(st).filter(u => !ch.includes(u) && traitsOf(st, u).length && sharesTrait(st, u, ch) && (ch.length === 0 || traitsOf(st, u).some(t => ch.every(x => hasTrait(st, x, t)))));
    const u = pick(st, c, `Choose a unit (they must share a Trait; ${ch.length + 1} of up to 3)`, cands, { may: true, hint: 'ally' }); if (u === null) break; ch.push(u);
  }
  for (const u of ch) stFx(st, u, 2, 0);
});
E('TWI_156', (st, c) => {
  const ch = [];
  for (const n of [4, 3, 2, 1]) { const t = pick(st, c, `Deal ${n} damage to a unit`, all(st).filter(u => !ch.includes(u)), { hint: 'foe' }); if (t === null) break; ch.push(t); }
  ch.forEach((t, i) => damage(st, t, 4 - i, { defer: true })); sweep(st);
});
E('TWI_171', (st, c) => { const t = pick(st, c, 'Deal 2 damage to a unit', all(st), { hint: 'foe' }); if (t === null) return; const ar = arenaOf(st, t); const t2 = pick(st, c, 'You may deal 1 damage to another unit in the same arena', all(st).filter(u => u !== t && arenaOf(st, u) === ar), { may: true, hint: 'foe' }); damage(st, t, 2, { defer: true }); if (t2 !== null) damage(st, t2, 1, { defer: true }); sweep(st); });
E('TWI_172', (st, c) => { attackWith(st, c.p, { filter: x => nonLeader(st, x), kw: { grit: true }, prompt: 'Attack with a non-leader unit (it gains Grit for this attack)' }); });
E('TWI_173', st => { for (const u of all(st).filter(x => ground(st, x))) damage(st, u, 2, { defer: true }); sweep(st); });
E('TWI_175', (st, c) => draw(st, c.p, 3));
E('TWI_176', (st, c) => {
  const a = pick(st, c, 'Choose an enemy unit (it and another enemy unit in the same arena deal damage to each other)', foes(st, c).filter(u => foes(st, c).some(x => x !== u && arenaOf(st, x) === arenaOf(st, u))), { hint: 'foe' }); if (a === null) return;
  const b = pick(st, c, 'Choose another enemy unit in the same arena', foes(st, c).filter(u => u !== a && arenaOf(st, u) === arenaOf(st, a)), { hint: 'foe' }); if (b === null) return;
  const pa = power(st, a), pb = power(st, b);
  damage(st, b, pa, { defer: true, src: a }); damage(st, a, pb, { defer: true, src: b }); sweep(st);
});
E('TWI_177', (st, c) => {
  for (const q of [c.p, ...opps(st, c)]) { const r = P(st, q).res; if (r.length) { const u = pickUnit(st, q, 'Defeat a resource you control', r, { hint: 'res' }); moveTo(st, u, 'disc'); say(st, `${seatName(st, q)} defeats a resource`); } }
  for (const q of [c.p, ...opps(st, c)]) for (const u of pickMany(st, q, 'Discard a card from your hand', P(st, q).hand, 2, { min: Math.min(2, P(st, q).hand.length), hint: 'worst' })) discardFromHand(st, q, u);
  for (const u of all(st).filter(x => ground(st, x))) damage(st, u, 4, { defer: true }); sweep(st);
});
E('TWI_178', (st, c) => { for (const u of upTo(st, c, 'Ready a unit (it gets +1/+0 and gains Overwhelm for this phase)', all(st), 3)) { ready(st, u); stFx(st, u, 1, 0); kwFx(st, u, { overwhelm: true }); } });
E('TWI_188', (st, c) => lookDraw1(st, c, ph(st).defeated.length));
E('TWI_189', (st, c) => {
  const cands = P(st, c.p).disc.filter(u => data(st, u).t === 'unit' && defeatedThisPhase(st, u) && canPlay(st, c.p, u, { reduce: 2 }));
  const u = pick(st, c, 'Play a unit that was defeated this phase from your discard pile (2 less; it enters play ready and is defeated as the regroup phase starts)', cands, { hint: 'play' }); if (u === null) return;
  playCard(st, c.p, u, { reduce: 2, ready: true });
  if (isUnit(st, u)) addFx(st, { k: 'defeatAtRegroup', u });
});
E('TWI_190', (st, c) => battleDroids(st, c.p, 3, { ready: true }));
E('TWI_199', (st, c) => {
  const t = pick(st, c, 'Return a non-leader unit that costs 3 or less (and each enemy non-leader unit with the same name) to its owner\'s hand', all(st).filter(u => nonLeader(st, u) && costOfCard(st, u) <= 3), { hint: 'foe' }); if (t === null) return;
  const n = nameOf(st, t);
  for (const u of [...new Set([t, ...foes(st, c).filter(x => nonLeader(st, x) && nameOf(st, x) === n)])]) bounce(st, u);
});
E('TWI_200', (st, c) => { const t = pick(st, c, 'Exhaust a non-unique unit', all(st).filter(u => !isUnique(st, u)), { hint: 'foe' }); if (t !== null) exhaust(st, t); clone(st, c); });
E('TWI_201', (st, c) => {
  const got = searchTop(st, c.p, 10, u => data(st, u).t !== 'unit' && hasAspect(st, u, 'Heroism'), 2, 'discard');
  for (const u of got) { moveTo(st, u, 'disc'); addFx(st, { k: 'playFromDisc', p: c.p, u, n: 2, until: 'phase' }); say(st, `${seatName(st, c.p)} discards ${nameOf(st, u)}; they may play it this phase for 2 less`); }
});
E('TWI_204', (st, c) => {
  const f = pick(st, c, 'Choose a ready non-leader unit you control', mine(st, c).filter(u => nonLeader(st, u) && !card(st, u).x), { hint: 'worst' });
  if (G(st).P.length === 2) {
    const e = pick(st, c, 'Choose a ready non-leader enemy unit', foes(st, c).filter(u => nonLeader(st, u) && !card(st, u).x), { hint: 'foe' });
    if (f === null || e === null) return;
    takeControl(st, f, opp(st, c)); takeControl(st, e, c.p);
    addFx(st, { k: 'controlBack', u: f, p: ownerOf(st, f) }); addFx(st, { k: 'controlBack', u: e, p: ownerOf(st, e) });
    return;
  }
  // three or more players: a ready non-leader unit of each player; each player takes the one of the player to their right
  // (the previous seat clockwise: GUESSES)
  const ring = clockwise(st, c.p);
  const chosen = ring.map(q => (q === c.p ? f : pick(st, c, `Choose a ready non-leader unit ${seatName(st, q)} controls`, units(st, q).filter(u => nonLeader(st, u) && !card(st, u).x), { hint: 'foe' })));
  if (chosen.some(u => u === null)) return;
  const back = [];
  ring.forEach((q, i) => { const u = chosen[(i - 1 + ring.length) % ring.length]; back.push([u, ctrlOf(st, u)]); });
  ring.forEach((q, i) => { const u = chosen[(i - 1 + ring.length) % ring.length]; takeControl(st, u, q); });
  for (const [u, p0] of back) addFx(st, { k: 'controlBack', u, p: p0 });
});
E('TWI_221', (st, c) => { const f = pick(st, c, 'Exhaust a friendly unit (then exhaust an enemy unit)', mine(st, c).filter(u => !card(st, u).x), { hint: 'worst' }); if (f === null) return; exhaust(st, f); const e = pick(st, c, 'Exhaust an enemy unit', foes(st, c), { hint: 'foe' }); if (e !== null) exhaust(st, e); });
E('TWI_222', (st, c) => {
  const q = pickOpp(st, c, 'Political Pressure: choose an opponent'), h = P(st, q).hand;
  if (h.length && yn(st, q, `Political Pressure: discard a random card from your hand? If you don't, ${seatName(st, c.p)} creates 2 Battle Droid tokens`, { yes: 'Discard a random card', no: 'They create 2 Battle Droids' })) discardFromHand(st, q, h[Math.floor(rnd(st) * h.length)]);
  else battleDroids(st, c.p, 2);
});
E('TWI_223', (st, c) => {
  const t = pick(st, c, 'Discard a card from your hand (then look at your opponent\'s hand and discard a card from it)', P(st, c.p).hand, { hint: 'worst' }); if (t === null) return;
  discardFromHand(st, c.p, t);
  const q = pickOpp(st, c, 'Unmasking the Conspiracy: look at which opponent\'s hand?');
  const h = P(st, q).hand; peek(st, c.p, h);
  const d = pick(st, c, 'Discard a card from your opponent\'s hand', h, { hint: 'best' }); if (d !== null) discardFromHand(st, q, d);
});
E('TWI_224', (st, c) => { attackWith(st, c.p, { p: 2, kw: { saboteur: true }, prompt: 'Attack with a unit (+2/+0 and Saboteur for this attack)' }); });
E('TWI_225', (st, c) => {
  if (mine(st, c).length !== 1) return;
  const [only] = mine(st, c);
  playFromHand(st, c.p, { filter: u => data(st, u).t === 'unit' && !hasTrait(st, u, 'Vehicle') && traitsOf(st, u).some(t => hasTrait(st, only, t)), reduce: 5, prompt: 'Play a non-Vehicle unit that shares a Trait with your unit (it costs 5 less)' });
});
E('TWI_237', (st, c) => battleDroids(st, c.p, 2));
E('TWI_238', (st, c) => {
  // each player chooses (opponents first, as before), then those units are defeated
  const es = opps(st, c).map(q => pickUnit(st, q, 'Merciless Contest: choose a non-leader unit you control (it is defeated)', units(st, q).filter(x => nonLeader(st, x)), { hint: 'sac' }));
  const f = pick(st, c, 'Merciless Contest: choose a non-leader unit you control (it is defeated)', mine(st, c).filter(x => nonLeader(st, x)), { hint: 'sac' });
  for (const u of [...es, f]) if (u !== null && isUnit(st, u)) defeat(st, u);
});
E('TWI_239', (st, c) => {
  const jedi = all(st).filter(u => hasTrait(st, u, 'Jedi')).map(u => ({ u, p: ctrlOf(st, u) }));
  for (const { u } of jedi) damage(st, u, 6, { defer: true });
  sweep(st);
  for (const q of [c.p, ...opps(st, c)]) { const n = jedi.filter(x => x.p === q && !isUnit(st, x.u)).length; if (n) cloneTroopers(st, q, n); }
});
E('TWI_249', (st, c) => {
  for (const tr of ['Republic', 'Separatist']) { const t = pick(st, c, `You may choose a ${tr} unit (+2/+2 and Saboteur for this phase)`, all(st).filter(u => hasTrait(st, u, tr)), { may: true, hint: 'ally' }); if (t !== null) { stFx(st, t, 2, 2); kwFx(st, t, { saboteur: true }); } }
});
E('TWI_250', (st, c) => { for (const u of mine(st, c).filter(x => hasTrait(st, x, 'Trooper'))) kwFx(st, u, { raid: 1 }); for (const u of mine(st, c).filter(x => hasTrait(st, x, 'Jedi'))) kwFx(st, u, { sentinel: true }); say(st, 'Friendly Troopers gain Raid 1 and friendly Jedi gain Sentinel for this phase'); });
E('TWI_251', (st, c) => cloneTroopers(st, c.p, 2));
E('TWI_257', (st, c) => {
  draw(st, c.p, 2);
  if (mine(st, c).some(x => isToken(st, x))) return;
  const n = Math.min(2, P(st, c.p).hand.length);
  for (const u of pickMany(st, c.p, 'Put a card from your hand on the bottom of your deck (the first chosen goes deepest)', P(st, c.p).hand, n, { min: n, hint: 'worst' })) putOnBottom(st, u);
  if (n) say(st, `${seatName(st, c.p)} puts ${n} card${n === 1 ? '' : 's'} from their hand on the bottom of their deck`);
});

// ---------------------------------------------------------------------------------------------
// Upgrades
// ---------------------------------------------------------------------------------------------
const onHost = (kw) => (st, s, u) => (host(st, s) === u ? { kw } : null);
A.TWI_051 = { costSelf: (st, u, p) => (units(st, p).filter(x => hasTrait(st, x, 'Republic')).length >= 3 ? -2 : 0), stat: (st, s, u) => (host(st, s) === u && coordinated(st, ctrlOf(st, u)) ? { kw: { restore: 2 } } : null) };
A.TWI_068 = { when: [{ ev: 'regroupStart', run: (st, c) => {
  const h = host(st, c.me); if (h === undefined || !isUnit(st, h)) return;
  const p = ctrlOf(st, h), cc = { ...c, p };
  const named = nameACard(st, cc, 'Foresight: name a card, then look at the top card of your deck');
  const top = topCards(st, p, 1)[0]; if (top === undefined) return;
  peek(st, p, [top]); say(st, `${seatName(st, p)} names ${named} and looks at the top card of their deck`);
  if (nameOf(st, top) === named && yn(st, p, `It is ${named}: reveal and draw it?`)) { moveTo(st, top, 'hand'); say(st, `${seatName(st, p)} reveals and draws ${named}`); }
} }] };
A.TWI_069 = { upDefeated: (st, c) => {
  const t = pick(st, c, 'Roger Roger: attach it to a friendly Battle Droid token', mine(st, c).filter(u => isToken(st, u) && nameOf(st, u) === 'Battle Droid'), { hint: 'ally' });
  if (t !== null && zoneOf(st, c.me) === 'disc') attach(st, c.me, t, c.p);
} };
A.TWI_070 = { played: (st, c) => { if (isUnit(st, c.ev.host)) exhaust(st, c.ev.host); } };
A.TWI_071 = { stat: onHost({ sentinel: true }) };
A.TWI_119 = { stat: onHost({ overwhelm: true }) };
A.TWI_120 = { giveAction: (st, s, u) => (host(st, s) === u ? [{ label: 'Play a unit from your hand; it costs 1 less (Strategic Acumen)', cost: { exh: 1 }, run: (st, c) => playFromHand(st, c.p, { filter: x => data(st, x).t === 'unit', reduce: 1, prompt: 'Play a unit from your hand (it costs 1 less)' }) }] : null) };
A.TWI_121 = { grant: { attack: (st, c) => { if (!hasTrait(st, c.me, 'Jedi')) return; addFx(st, { k: 'cost', p: c.p, n: -2, req: { unit: true }, once: 1, until: 'phase' }); say(st, 'The next unit played this phase costs 2 less'); } } };
A.TWI_122 = { stat: (st, s, u) => { if (host(st, s) !== u) return null; const n = units(st, ctrlOf(st, u)).filter(x => hasTrait(st, x, 'Trooper')).length; return { p: n, h: n }; } };
A.TWI_152 = { played: (st, c) => { if (nameOf(st, c.ev.host) === 'Mace Windu') draw(st, c.p, 2); } };
A.TWI_155 = { played: (st, c) => damage(st, c.ev.host, 2) };
A.TWI_168 = { played: (st, c) => { if (mostFoeUnits(st, c.p) > units(st, c.p).length) draw(st, c.p, 1); } };
A.TWI_169 = { stat: onHost({ raid: 2 }), grant: { defeated: (st, c) => cloneTroopers(st, c.p, 1) } };
A.TWI_218 = { grant: { defeated: (st, c) => battleDroids(st, c.p, 1) } };
A.TWI_219 = { played: (st, c) => { if (isUnit(st, c.ev.host)) { kwFx(st, c.ev.host, { untargetable: true }); say(st, `${nameOf(st, c.ev.host)} can't be attacked this phase (unless it has Sentinel)`); } } };
A.TWI_220 = { immune: true };
A.TWI_236 = { stat: onHost({ overwhelm: true }), costSelf: (st, u, p, o) => (o && o.to !== undefined && nameOf(st, o.to) === 'General Grievous' ? -2 : 0) };
A.TWI_248 = { played: (st, c) => { if (nameOf(st, c.ev.host) === 'Ahsoka Tano' && mine(st, c).some(x => canAttackU(st, x)) && yn(st, c.p, 'Attack with a unit?')) attackWith(st, c.p, {}); } };
A.TWI_256 = { played: (st, c) => { const h = c.ev.host; if (!isUnit(st, h)) return; const t = pick(st, c, `You may have ${nameOf(st, h)} deal 1 damage to a ground unit`, all(st).filter(x => ground(st, x)), { may: true, hint: 'foe' }); if (t !== null) damage(st, t, 1, { src: h }); } };

// ---------------------------------------------------------------------------------------------
// Reprints: the same card as one written already
// ---------------------------------------------------------------------------------------------
A.TWI_077 = A.SOR_078;   // Vanquish
A.TWI_107 = A.SOR_111;   // Patrolling V-Wing
A.TWI_124 = A.SOR_124;   // Tactical Advantage
A.TWI_127 = A.SOR_126;   // Resupply
A.TWI_174 = A.SOR_172;   // Open Fire
A.TWI_226 = A.SOR_222;   // Waylay
A.TWI_254 = A.SOR_248;   // Volunteer Soldier
A.TWI_106 = { coord: { stat: selfKw({ ambush: true }) } };

// ---------------------------------------------------------------------------------------------
// Capture (the engine's capture and rescue: Shadows of the Galaxy)
// ---------------------------------------------------------------------------------------------
A.TWI_115 = { played: (st, c) => {
  const n = (c.ev.o && c.ev.o.paid) || 0;
  const t = pick(st, c, `Osi Sobeck captures an enemy non-leader ground unit that costs ${n} or less`, foes(st, c).filter(u => nonLeader(st, u) && ground(st, u) && costOfCard(st, u) <= n), { hint: 'foe' });
  if (t !== null && isUnit(st, c.me)) capture(st, c.me, t);
} };
A.TWI_187 = {
  played: (st, c) => {
    const got = [];
    for (;;) {
      const used = got.reduce((k, u) => k + remaining(st, u), 0);
      if (got.length >= 3) break;
      const t = pick(st, c, `Cad Bane may capture an enemy non-leader unit (total remaining HP 8 or less; ${8 - used} left; ${got.length + 1} of up to 3)`, foes(st, c).filter(u => nonLeader(st, u) && !got.includes(u) && used + remaining(st, u) <= 8), { may: true, hint: 'foe' });
      if (t === null) break;
      got.push(t);
    }
    for (const t of got) if (isUnit(st, c.me) && isUnit(st, t)) capture(st, c.me, t);
  },
  attack: (st, c) => {
    const q = defender(st, c);
    const mineHeld = capturedBy(st, c.me).filter(u => ownerOf(st, u) === q);
    if (!mineHeld.length) return;
    const r = pickUnit(st, q, 'You may rescue a card you own guarded by Cad Bane (then draw 2 cards)', mineHeld, { may: true, hint: 'best' });
    if (r === null) return;
    rescue(st, r); draw(st, q, 2);
  },
};
A.TWI_213 = { coord: { played: (st, c) => {
  const t = pick(st, c, "Sanctioner's Shuttle captures an enemy non-leader unit that costs 3 or less", foes(st, c).filter(u => nonLeader(st, u) && costOfCard(st, u) <= 3), { hint: 'foe' });
  if (t !== null && isUnit(st, c.me)) capture(st, c.me, t);
} } };
A.TWI_128 = A.SHD_131;   // Take Captive (a Shadows of the Galaxy reprint)
E('TWI_227', (st, c) => {
  const f = pick(st, c, 'Choose a friendly unit to capture an enemy non-leader, non-Vehicle unit', mine(st, c), { hint: 'ally' });
  if (f === null) return;
  const t = pick(st, c, `${nameOf(st, f)} captures an enemy non-leader, non-Vehicle unit`, foes(st, c).filter(u => nonLeader(st, u) && !hasTrait(st, u, 'Vehicle')), { hint: 'foe' });
  if (t === null) return;
  const cheaper = costOfCard(st, t) < costOfCard(st, f);
  if (capture(st, f, t) && cheaper) battleDroids(st, ctrlOf(st, f), 2);
});
A.TWI_123 = A.SHD_128;   // Outflank (a Shadows of the Galaxy reprint)
A.TWI_170 = A.SHD_178;   // Daring Raid (a Shadows of the Galaxy reprint)
