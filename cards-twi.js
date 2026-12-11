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
  atHome, leadersHome, opponents, players, clockwise,
} from './core.js';
import { attackWith, playCard, canPlay, doAttack, attackTargets, pay, canPay, funds, playCost, attach, upgradeHosts } from './rules.js';
import {
  A, E, opp, foes, mine, all, stFx, kwFx, pick, nonLeader, ground, atkNow, peek, pickUnitOrBase, hitAny, searchTop, bottomRandom, playFromHand,
  canAttackU, host, nameACard, opps, pickOpp, defender,
} from './cards.js';
const enemyUnits = p => opponents(p).flatMap(units);
/** The most units any opponent of p controls. */
const mostFoeUnits = p => Math.max(0, ...opponents(p).map(q => units(q).length));

const space = u => arenaOf(u) === 'space';
const leaderUnit = u => isUnit(u) && isLeader(u);
/** Units that were defeated this phase and were p's (ph().defeated: { u, ctrl, own, … }). */
const defeatedBy = p => ph().defeated.filter(x => x.ctrl === p);
/** Units of p's opponents defeated this phase ("an enemy unit was defeated this phase"). */
const foesDefeated = p => ph().defeated.filter(x => x.ctrl !== p && opponents(p).includes(x.ctrl));
const playedEvent = p => ph().played[p].some(u => data(u).t === 'event');
/** "Attack with a unit. It gets +n/+0 for this attack" and friends: attackWith with a prompt. */
const attackPlus = (c, n, o = {}) => attackWith(c.p, { p: n, prompt: `Attack with a unit${n ? ` (+${n}/+0 for this attack)` : ''}`, ...o });
const healUnit = (c, n, o = {}) => { const t = pick(c, `Heal ${n} damage from a unit`, all().filter(u => !o.not || u !== o.not), { hint: 'heal', ...o }); if (t !== null) heal(t, n); return t; };
const leaderOrUnitNamed = (p, n) => units(p).filter(u => nameOf(u) === n);

// ---------------------------------------------------------------------------------------------
// Leaders
// ---------------------------------------------------------------------------------------------
const nalaPen = (s, p, u) => ctrlOf(s) === p && data(u).t === 'unit' && hasTrait(u, 'Clone');
A.TWI_001 = {
  lead: { noPenalty: nalaPen },
  unit: { noPenalty: nalaPen, giveDefeated: (s, u) => (ctrlOf(u) === ctrlOf(s) && hasTrait(u, 'Clone') ? c => healBase(c.p, 2) : null) },
};
A.TWI_002 = {
  lead: { action: [{ label: 'If 2 or more friendly units were defeated this phase, create a Battle Droid token', cost: { exh: 1 }, run: c => { if (defeatedBy(c.p).length >= 2) battleDroids(c.p, 1); } }] },
  unit: { attack: c => battleDroids(c.p, 1) },
};
A.TWI_003 = {
  lead: { action: [{ label: 'Heal 1 damage from a unit', cost: { exh: 1 }, run: c => healUnit(c, 1) }] },
  unit: { attack: c => { const t = healUnit(c, 1); if (t === null || !isUnit(t)) return; const d = pick(c, 'Deal 1 damage to a different unit', all().filter(u => u !== t), { hint: 'foe' }); if (d !== null) damage(d, 1); } },
};
A.TWI_004 = {
  lead: { action: [{ label: 'If a unit left play this phase, draw a card, then put a card from your hand on the top or bottom of your deck', cost: { exh: 1 }, run: c => {
    if (!ph().left.length) return;
    draw(c.p, 1);
    const t = pick(c, 'Put a card from your hand on the top or bottom of your deck', P(c.p).hand, { hint: 'worst' }); if (t === null) return;
    const where = choose(c.p, `${nameOf(t)}: the top or the bottom of your deck?`, [['top', 'Top'], ['bottom', 'Bottom']]);
    moveTo(t, where === 'stop' ? 'deck' : 'deckBottom');
    say(`${seatName(c.p)} puts a card from their hand on the ${where === 'stop' ? 'top' : 'bottom'} of their deck`);
  } }] },
  unit: { deployed: c => {
    if (!P(c.p).deck.length || !yn(c.p, 'Yoda: discard the top card of your deck to defeat an enemy non-leader unit that costs the same or less?')) return;
    const [d] = discardTop(c.p, 1); say(`${seatName(c.p)} discards ${nameOf(d)} (cost ${costOfCard(d)}) from their deck`);
    const t = pick(c, `Defeat an enemy non-leader unit that costs ${costOfCard(d)} or less`, foes(c).filter(u => nonLeader(u) && costOfCard(u) <= costOfCard(d)), { hint: 'foe' }); if (t !== null) defeat(t);
  } },
};
A.TWI_005 = {
  lead: { action: [{ label: 'Play a Separatist card from your hand; it gains Exploit 1', cost: { exh: 1 }, run: c => {
    const cands = P(c.p).hand.filter(u => hasTrait(u, 'Separatist') && canPlay(c.p, u, { exploit: 1 }));
    const u = pick(c, 'Play a Separatist card from your hand (it gains Exploit 1)', cands, { hint: 'play' }); if (u !== null) playCard(c.p, u, { exploit: 1 });
  } }] },
  unit: { attack: c => { addFx({ k: 'exploit', p: c.p, n: 3, req: { trait: 'Separatist' }, once: 1, until: 'phase' }); say('The next Separatist card played this phase gains Exploit 3'); } },
};
const watTambor = (c, t) => { if (t !== null && defeatedBy(c.p).length) stFx(t, 2, 2); };
A.TWI_006 = {
  lead: { action: [{ label: 'If a friendly unit was defeated this phase, give a unit +2/+2 for this phase', cost: { exh: 1 }, run: c => watTambor(c, pick(c, 'Give a unit +2/+2 for this phase', all(), { hint: 'ally' })) }] },
  unit: { attack: c => { if (defeatedBy(c.p).length) watTambor(c, pick(c, 'You may give another unit +2/+2 for this phase', all().filter(u => u !== c.me), { may: true, hint: 'ally' })); } },
};
A.TWI_007 = {
  lead: { action: [{ label: 'If a friendly unit attacked this phase, create a Clone Trooper token', cost: { res: 2, exh: 1 }, run: c => { if (attackersOf(c.p).length) cloneTroopers(c.p, 1); } }] },
  unit: { deployed: c => cloneTroopers(c.p, 1), stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) && hasTrait(u, 'Trooper') ? { h: 1 } : null) },
};
/** The attacks p's units made this phase: [{ u, p, sep (a Separatist unit) }] (rules.js doAttack). */
const attackersOf = p => (ph().attackers || []).filter(x => x.p === p);
const padmeSearch = c => searchTop(c.p, 3, u => hasTrait(u, 'Republic'), 1);
A.TWI_008 = {
  lead: { coord: { action: [{ label: 'Search the top 3 cards of your deck for a Republic card and draw it', cost: { res: 1, exh: 1 }, run: padmeSearch }] } },
  unit: { coord: { attack: padmeSearch } },
};
A.TWI_009 = {
  lead: { action: [{ label: 'Attack with a unit; it gains Overwhelm for this attack', cost: { exh: 1 }, run: c => attackWith(c.p, { kw: { overwhelm: true }, prompt: 'Attack with a unit (it gains Overwhelm)' }) }] },
  unit: { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) ? { kw: { overwhelm: true } } : null) },
};
A.TWI_010 = {
  lead: { action: [{ label: 'Deal damage to a unit equal to the number of cards you\'ve drawn this phase', cost: { res: 1, exh: 1 }, run: c => { const n = (ph().drawn || [0, 0])[c.p]; const t = pick(c, `Deal ${n} damage to a unit`, all(), { hint: 'foe' }); if (t !== null) damage(t, n); } }] },
  unit: { stat: (s, u) => { if (u !== s) return null; const h = P(ctrlOf(s)).hand.length; return { ...(h >= 3 ? { kw: { saboteur: true } } : {}), p: h >= 6 ? 2 : 0 }; } },
};
A.TWI_011 = {
  lead: { coord: { action: [{ label: 'Attack with a unit; it gets +1/+0 for this attack', cost: { exh: 1 }, run: c => attackPlus(c, 1) }] } },
  unit: { coord: { stat: (s, u) => (u === s ? { p: 2 } : null) } },
};
A.TWI_012 = {
  lead: { action: [{ label: 'Attack with a unit (+2/+0 if it attacks a unit)', cost: { exh: 1, baseDmg: 2 }, run: c => attackWith(c.p, { bonusT: (u, t) => (t !== 'base' ? 2 : 0), prompt: 'Attack with a unit (+2/+0 if it attacks a unit)' }) }] },
  unit: { stat: (s, u) => (u === s ? { p: Math.floor(baseDmg(ctrlOf(s)) / 5) } : null) },
};
A.TWI_013 = {
  lead: { action: [{ label: 'Deal 1 damage to a damaged enemy unit (then 1 more if it has 5 or more damage)', cost: { res: 1, exh: 1 }, run: c => {
    const t = pick(c, 'Deal 1 damage to a damaged enemy unit', foes(c).filter(isDamaged), { hint: 'foe' }); if (t === null) return;
    if (damage(t, 1) && isUnit(t) && card(t).d >= 5) damage(t, 1);
  } }] },
  unit: { deployed: c => { for (const u of foes(c).filter(isDamaged)) damage(u, 2, { defer: true }); sweep(); } },
};
A.TWI_014 = {
  lead: { action: [{ label: 'Attack with a unit (+1/+0 if you played an event this phase)', cost: { exh: 1 }, run: c => attackPlus(c, playedEvent(c.p) ? 1 : 0) }] },
  unit: { attack: c => { if (!playedEvent(c.p)) return; addFx({ k: 'st', u: c.me, p: 1, h: 0, until: 'attack' }); G().atk.o.first = true; say(`${nameOf(c.me)} gets +1/+0 and deals combat damage first`); } },
};
A.TWI_015 = {
  lead: { action: [{ label: 'Give a Droid unit Sentinel for this phase', cost: { exh: 1 }, run: c => { const t = pick(c, 'Give a Droid unit Sentinel for this phase', all().filter(u => hasTrait(u, 'Droid')), { hint: 'ally' }); if (t !== null) kwFx(t, { sentinel: true }); } }] },
  unit: { attack: c => { const t = pick(c, 'You may give a Droid unit +1/+0 and Sentinel for this phase', all().filter(u => hasTrait(u, 'Droid')), { may: true, hint: 'ally' }); if (t !== null) { kwFx(t, { sentinel: true }); stFx(t, 1, 0); } } },
};
/** Jango Fett: a friendly unit dealt the damage (combat, or a unit's ability) to an enemy unit still in play. */
const jangoIf = c => c.ev.ctrl !== c.p && c.ev.by === c.p && c.ev.srcUnit && isUnit(c.ev.u);
A.TWI_016 = {
  lead: { when: [{ ev: 'unitDamaged', if: c => jangoIf(c) && atHome(c.me) && !card(c.me).x, may: 'exhaust Jango Fett to exhaust the damaged enemy unit', run: c => { exhaust(c.me); if (isUnit(c.ev.u)) exhaust(c.ev.u); } }] },
  unit: { when: [{ ev: 'unitDamaged', if: jangoIf, may: 'exhaust the damaged enemy unit', run: c => { if (isUnit(c.ev.u)) exhaust(c.ev.u); } }] },
};
const flip = u => { card(u).flip = card(u).flip ? 0 : 1; say(`${nameOf(u)} is now face up`); };
// Chancellor Palpatine // Darth Sidious: each side's name, aspects and traits (the card data lists both sides' together;
// the split of the traits follows the card's printing order: Force, Separatist, Sith are Darth Sidious's)
A.TWI_017 = {
  sides: [
    { ...CARDS.TWI_017, n: 'Chancellor Palpatine', asp: ['Cunning', 'Heroism'], tr: ['Republic', 'Official'] },
    { ...CARDS.TWI_017, n: 'Darth Sidious', asp: ['Cunning', 'Villainy'], tr: ['Force', 'Separatist', 'Sith'], text: CARDS.TWI_017.back },
  ],
  lead: { action: [{ label: 'If a friendly Heroism unit was defeated this phase, draw a card, heal 2 damage from your base, then flip this leader', cost: { exh: 1 }, run: c => {
    if (!defeatedBy(c.p).some(x => (x.asp || []).includes('Heroism'))) return;
    draw(c.p, 1); healBase(c.p, 2); flip(c.me);
  } }] },
  back: { action: [{ label: 'If you played a Villainy card this phase, create a Clone Trooper token, deal 2 damage to each enemy base, then flip this leader', cost: { exh: 1 }, run: c => {
    if (!ph().played[c.p].some(u => hasAspect(u, 'Villainy'))) return;
    cloneTroopers(c.p, 1); for (const q of opps(c)) damageBase(q, 2, { by: c.p }); flip(c.me);
  } }] },
};
A.TWI_018 = {
  lead: { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.t === 'unit' && atHome(c.me) && !card(c.me).x, may: 'exhaust Quinlan Vos to deal 1 damage to an enemy unit that costs the same as the played unit', run: c => {
    exhaust(c.me);
    const n = costOfCard(c.ev.u);
    const t = pick(c, `Deal 1 damage to an enemy unit that costs ${n}`, foes(c).filter(u => costOfCard(u) === n), { hint: 'foe' }); if (t !== null) damage(t, 1);
  } }] },
  unit: { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.t === 'unit', run: c => {
    const n = costOfCard(c.ev.u);
    const t = pick(c, `You may deal 1 damage to an enemy unit that costs ${n} or less`, foes(c).filter(u => costOfCard(u) <= n), { may: true, hint: 'foe' }); if (t !== null) damage(t, 1);
  } }] },
};

// ---------------------------------------------------------------------------------------------
// Bases
// ---------------------------------------------------------------------------------------------
A.TWI_019 = { stat: (s, u) => (leaderUnit(u) && ctrlOf(u) === ctrlOf(s) ? { h: 1 } : null) };
A.TWI_022 = { when: [{ ev: 'leaderDeployed', if: c => c.ev.p === c.p, run: c => battleDroids(c.p, 2) }] };
A.TWI_025 = { when: [{ ev: 'leaderDeployed', if: c => c.ev.p === c.p, run: c => draw(c.p, 1) }] };
A.TWI_028 = { stat: (s, u) => (leaderUnit(u) && ctrlOf(u) === ctrlOf(s) ? { p: 1 } : null) };

// ---------------------------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------------------------
const self = (n, h = 0) => (s, u) => (u === s ? { p: n, h } : null);
const selfKw = kw => (s, u) => (u === s ? { kw } : null);
const otherFriendly = (s, f) => units(ctrlOf(s)).some(x => x !== s && f(x));
const droid = c => battleDroids(c.p, 1);
const clone = c => cloneTroopers(c.p, 1);
const mayDamage = (c, n, cands, what = 'a unit') => { const t = pick(c, `You may deal ${n} damage to ${what}`, cands, { may: true, hint: 'foe' }); if (t !== null) damage(t, n); return t; };
const upTo = (c, prompt, cands, n, hint = 'ally') => pickMany(c.p, prompt, cands, n, { hint });
/** "Search the top n of your deck for …, reveal it, and draw it" */
const search = (c, n, f) => searchTop(c.p, n, f, 1);

// Vigilance / Villainy
A.TWI_031 = { played: c => { if (!defeatedBy(c.p).length) return; const t = pick(c, 'You may give a unit -1/-1 for this phase', all(), { may: true, hint: 'foe' }); if (t !== null) stFx(t, -1, -1); } };
A.TWI_032 = { defeated: droid };
A.TWI_033 = { played: c => kwFx(c.me, { sentinel: true }), when: [{ ev: 'unitDefeated', if: c => c.ev.ctrl === c.p && c.ev.u !== c.me, run: c => { kwFx(c.me, { sentinel: true }); say(`${nameOf(c.me)} gains Sentinel for this phase`); } }] };
A.TWI_034 = {
  noPenalty: (s, p, u, o) => ctrlOf(s) === p && o.to === s && data(u).t === 'upgrade' && hasTrait(u, 'Lightsaber'),
  attack: c => {
    if (card(c.me).ups.filter(x => hasTrait(x, 'Lightsaber')).length < 4) return;
    const n = Math.min(4, foes(c).length);
    for (const t of pickMany(c.p, 'Defeat an enemy unit', foes(c), n, { min: n, hint: 'foe' })) defeat(t);
  },
};
A.TWI_035 = { attack: c => { const t = pick(c, 'You may defeat another friendly unit (then draw a card)', mine(c).filter(u => u !== c.me), { may: true, hint: 'sac' }); if (t !== null && defeat(t)) draw(c.p, 1); } };
A.TWI_036 = { played: c => { const t = pick(c, 'Defeat an enemy unit with 2 or less remaining HP', foes(c).filter(u => remaining(u) <= 2), { hint: 'foe' }); if (t !== null) defeat(t); } };
A.TWI_038 = { attack: c => { const t = pick(c, 'Give an enemy space unit -2/-2 for this phase', foes(c).filter(space), { hint: 'foe' }); if (t !== null) stFx(t, -2, -2); } };
A.TWI_039 = { played: c => { const t = pick(c, 'Give an enemy unit -4/-0 for this phase; it can\'t attack this phase', foes(c), { hint: 'foe' }); if (t === null) return; stFx(t, -4, 0); addFx({ k: 'noAttack', u: t, until: 'phase' }); } };
A.TWI_042 = { stat: (s, u) => (ctrlOf(u) === ctrlOf(s) && (ph().healed || []).includes(u) ? { p: 1 } : null) };
A.TWI_043 = { stat: (s, u) => (u === s && otherFriendly(s, x => hasTrait(x, 'Republic')) ? { kw: { sentinel: true } } : null), defeated: clone };
A.TWI_044 = { played: c => {
  const t = pick(c, 'You may heal up to 2 damage from another unit (this unit takes that much)', all().filter(u => u !== c.me && isDamaged(u)), { may: true, hint: 'heal' }); if (t === null) return;
  const n = num(c.p, `Heal how much from ${nameOf(t)}?`, 1, Math.min(2, card(t).d));
  const h = heal(t, n); if (h && isUnit(c.me)) damage(c.me, h);
} };
A.TWI_045 = { coord: { stat: self(0, 3) } };
const typho = c => { const t = pick(c, 'Give a unit Sentinel for this phase', all(), { hint: 'ally' }); if (t !== null) kwFx(t, { sentinel: true }); };
A.TWI_046 = { played: typho, attack: typho };
A.TWI_047 = { giveAction: (s, u) => [{ label: 'Discard cards from an opponent\'s deck equal to half this unit\'s remaining HP, rounded up (Satine Kryze)', cost: { exh: 1 }, run: c => { const n = Math.ceil(Math.max(0, remaining(c.me)) / 2); const q = pickOpp(c, 'Satine Kryze: discard from which opponent\'s deck?'); const gone = discardTop(q, n); say(`${seatName(q)} discards ${gone.length} card${gone.length === 1 ? '' : 's'} from their deck`); } }] };
const aethersprite = c => {
  if (!yn(c.p, 'Deal 1 damage to Obi-Wan\'s Aethersprite and 2 damage to another space unit?')) return;
  const t = pick(c, 'Deal 2 damage to another space unit', all().filter(u => space(u) && u !== c.me), { hint: 'foe' });
  damage(c.me, 1, { defer: true }); if (t !== null) damage(t, 2, { defer: true }); sweep();
};
A.TWI_048 = { played: aethersprite, attack: aethersprite };
A.TWI_049 = { defend: clone };
A.TWI_050 = { coord: { stat: selfKw({ grit: true }) }, played: c => { const b = pickUnitOrBase(c.p, `Choose a base: heal ${units(c.p).length} damage from it`, [], { hint: 'heal' }); if (b !== null) healBase(Number(b.slice(1)), units(c.p).length); } };
A.TWI_053 = { completes: c => { const t = pick(c, 'Choose a unique unit: this phase, prevent 1 of any damage dealt to it', all().filter(isUnique), { hint: 'ally' }); if (t !== null) { addFx({ k: 'reduceDmg', u: t, n: 1, until: 'phase' }); say(`Damage to ${nameOf(t)} is reduced by 1 this phase`); } } };
A.TWI_054 = { stat: (s, u) => (u === s && mostFoeUnits(ctrlOf(s)) >= 3 ? { kw: { sentinel: true } } : null) };
A.TWI_056 = { action: [{ label: 'Heal 2 damage from a unit or base', cost: { res: 2, exh: 1 }, run: c => { const t = pickUnitOrBase(c.p, 'Heal 2 damage from a unit or base', all(), { hint: 'heal' }); if (t === null) return; if (typeof t === 'string') healBase(Number(t.slice(1)), 2); else heal(t, 2); } }] };
const forceUpgrade = p => all().some(h => card(h).ups.some(x => card(x).ctrl === p && hasTrait(x, 'Force')));
A.TWI_058 = { stat: (s, u) => (u === s && (units(ctrlOf(s)).some(x => hasTrait(x, 'Force')) || forceUpgrade(ctrlOf(s))) ? { p: 1, h: 1 } : null) };
A.TWI_059 = { played: c => damage(c.me, 2) };
A.TWI_060 = { played: c => { if (mine(c).some(isDamaged)) droid(c); } };
A.TWI_061 = { coord: { stat: selfKw({ sentinel: true }) } };
A.TWI_062 = { stat: (s, u) => (u === s && card(s).d === 0 ? { kw: { restore: 2 } } : null) };
A.TWI_063 = { attack: c => { const t = pick(c, 'Give an enemy unit -1/-1 for this phase', foes(c), { hint: 'foe' }); if (t !== null) stFx(t, -1, -1); } };
A.TWI_064 = { coord: { when: [{ ev: 'played', if: c => c.ev.p !== c.p && ph().played[c.ev.p].length === 2, may: 'draw 2 cards (your opponent played their second card this phase)', run: c => draw(c.p, 2) }] } };
A.TWI_066 = { attack: droid };
A.TWI_067 = {
  played: c => { for (const u of foes(c).filter(ground)) addFx({ k: 'st', u, p: -5, h: 0, until: 'phase' }); say('Each enemy ground unit gets -5/-0 for this phase'); },
  when: [{ ev: 'regroupStart', run: c => heal(c.me, 5) }],
};
// Command / Villainy
A.TWI_079 = { defeated: droid };
A.TWI_080 = { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.t === 'unit' && c.ev.u !== c.me && !card(c.me).x, may: 'exhaust Poggle the Lesser to create a Battle Droid token', run: c => { exhaust(c.me); droid(c); } }] };
A.TWI_081 = { stat: (s, u) => (u === s && otherFriendly(s, x => hasTrait(x, 'Separatist')) ? { kw: { ambush: true } } : null) };
A.TWI_082 = { action: [{ label: 'Attack with a Droid unit, then with another Droid unit (once each round)', cost: { round: 1 }, run: c => {
  if (!attackWith(c.p, { filter: u => hasTrait(u, 'Droid'), prompt: 'Attack with a Droid unit' })) return;
  const first = G().lastAttacker;
  attackWith(c.p, { filter: u => u !== first && hasTrait(u, 'Droid'), prompt: 'Attack with another Droid unit' });
} }] };
A.TWI_083 = { defend: droid };
A.TWI_084 = { played: c => battleDroids(c.p, 2), attack: c => { for (const u of mine(c).filter(isToken)) addFx({ k: 'st', u, p: 1, h: 1, until: 'phase' }); say('Each friendly token unit gets +1/+1 for this phase'); } };
A.TWI_085 = { attack: c => { const n = hasInitiative(c.p) ? 2 : 1; for (const t of upTo(c, `You may give another unit +2/+2 for this phase`, all().filter(u => u !== c.me), n)) stFx(t, 2, 2); } };
const defeatedThisPhase = u => ph().defeated.some(x => x.u === u);
A.TWI_086 = { played: c => { for (const t of upTo(c, 'Return a unit that was defeated this phase from your discard pile to your hand', P(c.p).disc.filter(u => data(u).t === 'unit' && defeatedThisPhase(u)), 3, 'best')) { moveTo(t, 'hand'); say(`${seatName(c.p)} returns ${nameOf(t)} to their hand`); } } };
A.TWI_090 = { coord: { stat: self(2, 2) } };
A.TWI_091 = { played: c => { if (mine(c).some(u => hasTrait(u, 'Republic') && canAttackU(u)) && yn(c.p, 'Attack with a Republic unit (+2/+0 for this attack)?')) attackWith(c.p, { p: 2, filter: u => hasTrait(u, 'Republic'), prompt: 'Attack with a Republic unit (+2/+0)' }); } };
A.TWI_092 = { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) && hasAspect(u, 'Heroism') ? { h: 1 } : null) };
A.TWI_094 = { stat: (s, u) => (ctrlOf(u) === ctrlOf(s) && isToken(u) ? { p: 1 } : null), attack: clone };
A.TWI_095 = { coord: { played: clone } };
A.TWI_096 = { coord: { attack: c => { addFx({ k: 'noCombatDmg', u: c.me, until: 'attack' }); say(`All combat damage to ${nameOf(c.me)} is prevented for this attack`); } } };
A.TWI_097 = { played: c => cloneTroopers(c.p, 2) };
A.TWI_098 = { costSelf: (u, p) => -mostFoeUnits(p) };
A.TWI_101 = { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.t === 'unit' && c.ev.u !== c.me && !card(c.me).x, may: 'exhaust Mas Amedda to search the top 4 cards of your deck for a unit', run: c => { exhaust(c.me); search(c, 4, u => data(u).t === 'unit'); } }] };
A.TWI_104 = { defeated: c => { const t = pick(c, 'You may give a Trooper unit +2/+2 for this phase', all().filter(u => hasTrait(u, 'Trooper')), { may: true, hint: 'ally' }); if (t !== null) stFx(t, 2, 2); } };
A.TWI_105 = { action: [{ label: 'Attack with a unit; it gets +2/+0 for this attack', cost: { res: 2, exh: 1 }, run: c => attackPlus(c, 2) }] };
A.TWI_109 = { played: c => { if (!otherFriendly(c.me, x => hasTrait(x, 'Republic'))) return; const b = pickUnitOrBase(c.p, 'You may heal 3 damage from a base', [], { may: true, hint: 'heal' }); if (b !== null) healBase(Number(b.slice(1)), 3); } };
A.TWI_110 = {
  played: c => { card(c.me).huy = undefined; const t = pick(c, 'Choose another friendly unit: it gets +2/+2 while Huyang is in play', mine(c).filter(u => u !== c.me), { hint: 'ally' }); if (t !== null) { card(c.me).huy = t; say(`${nameOf(t)} gets +2/+2 while Huyang is in play`); } },
  stat: (s, u) => (card(s).huy === u ? { p: 2, h: 2 } : null),
};
A.TWI_112 = { played: c => { if (hasInitiative(c.p)) droid(c); } };
A.TWI_114 = { coord: { stat: (s, u) => (u !== s && ctrlOf(u) === ctrlOf(s) ? { p: 1, h: 1, kw: { overwhelm: true } } : null) } };
A.TWI_116 = { preEnter: c => {
  const t = pick(c, 'You may have Clone enter play as a copy of a non-leader, non-Vehicle unit', all().filter(u => nonLeader(u) && !hasTrait(u, 'Vehicle')), { may: true, hint: 'best' });
  if (t === null) return;
  const me = card(c.me); me.orig = me.id; me.id = card(t).id;   // a copy of a copy copies what it copies
  say(`Clone enters play as a copy of ${nameOf(t)}`);
} };
// Aggression / Villainy and Heroism
A.TWI_130 = { stat: (s, u) => { if (u !== s) return null; const r = {}; if (otherFriendly(s, x => hasTrait(x, 'Mandalorian'))) r.kw = { overwhelm: true, saboteur: true }; if (otherFriendly(s, x => hasTrait(x, 'Trooper'))) r.p = 1; return r; } };
A.TWI_131 = { defeated: c => { const b = pickUnitOrBase(c.p, 'Deal 2 damage to a base', [], { hint: 'foe' }); if (b !== null) hitAny(b, 2, c.p); } };
A.TWI_132 = { noBaseHeal: true };
A.TWI_134 = { attack: c => { if ((ph().attackers || []).some(x => x.p === c.p && x.sep && x.u !== c.me)) stFx(c.me, 3, 0); } };
A.TWI_135 = { twoDefenders: true };
A.TWI_137 = { played: c => { if (units(c.p).length < mostFoeUnits(c.p)) { ready(c.me); say(`${nameOf(c.me)} readies`); } } };
A.TWI_138 = { played: c => { for (const x of (c.ev.o && c.ev.o.exploited) || []) { const t = pick(c, `You may deal ${x.p} damage to an enemy unit (for exploiting ${CARDS[x.id].n})`, foes(c), { may: true, hint: 'foe' }); if (t !== null) damage(t, x.p); } } };
A.TWI_142 = { stat: (s, u) => (u === s && baseDmg(ctrlOf(s)) >= 15 ? { p: 2 } : null) };
A.TWI_143 = { stat: (s, u) => (u === s && foesDefeated(ctrlOf(s)).length ? { p: 1, kw: { saboteur: true } } : null) };
A.TWI_144 = { played: clone };
A.TWI_145 = { played: c => battleDroids(pickOpp(c, 'Jesse: which opponent creates 2 Battle Droid tokens?'), 2) };
const steela = c => { if (yn(c.p, 'Deal 2 damage to your base to search the top 8 cards of your deck for a Tactic card?')) { damageBase(c.p, 2); search(c, 8, u => hasTrait(u, 'Tactic')); } };
A.TWI_146 = { played: steela, defeated: steela };
A.TWI_147 = { coord: { attack: c => draw(c.p, 1) } };
A.TWI_148 = { defeated: c => { for (const q of opps(c)) { const t = pickUnit(q, 'Discard a card from your hand', P(q).hand, { hint: 'worst' }); if (t !== null) discardFromHand(q, t); } } };
A.TWI_149 = { played: c => { const n = mine(c).filter(u => hasTrait(u, 'Republic')).length; const t = pick(c, `Deal ${n} damage to an enemy unit`, foes(c), { hint: 'foe' }); if (t !== null) damage(t, n); } };
A.TWI_150 = { attack: c => { if (baseDmg(c.p) < 15) return; for (const u of foes(c).filter(ground)) damage(u, 1, { defer: true }); sweep(); } };
const resolute = c => { const t = pick(c, 'Deal 2 damage to an enemy unit and each other enemy unit with the same name', foes(c), { hint: 'foe' }); if (t === null) return; const n = nameOf(t); for (const u of foes(c).filter(x => nameOf(x) === n)) damage(u, 2, { defer: true }); sweep(); };
A.TWI_151 = { costSelf: (u, p) => -Math.floor(baseDmg(p) / 5), played: resolute, attack: resolute };
A.TWI_154 = { attack: c => { if (P(c.p).hand.length) return; mayDamage(c, 3, all().filter(ground), 'a ground unit'); } };
A.TWI_157 = { action: [{ label: 'Deal 2 damage to a base', cost: { res: 2, exh: 1 }, run: c => { const b = pickUnitOrBase(c.p, 'Deal 2 damage to a base', [], { hint: 'foe' }); if (b !== null) hitAny(b, 2, c.p); } }] };
A.TWI_158 = { coord: { stat: self(2) } };
A.TWI_160 = { played: c => { if (otherFriendly(c.me, x => hasTrait(x, 'Separatist'))) damageBase(pickOpp(c, 'Vanguard Droid Bomber: deal 2 damage to which enemy base?', { hint: 'foe' }), 2, { by: c.p }); } };
A.TWI_162 = { coord: { played: c => {
  if (!mine(c).length || !foes(c).length || !yn(c.p, 'Deal 2 damage to a friendly unit and 2 damage to an enemy unit in the same arena?')) return;
  const f = pick(c, 'Deal 2 damage to a friendly unit', mine(c), { hint: 'sac' });
  const e = pick(c, 'Deal 2 damage to an enemy unit in the same arena', foes(c).filter(u => f === null || arenaOf(u) === arenaOf(f)), { hint: 'foe' });
  if (f !== null) damage(f, 2, { defer: true }); if (e !== null) damage(e, 2, { defer: true }); sweep();
} } };
A.TWI_163 = { stat: (s, u) => (u === s && otherFriendly(s, x => hasTrait(x, 'Trooper')) ? { p: 2 } : null) };
A.TWI_164 = { coord: { stat: selfKw({ raid: 2 }) }, defeated: c => { for (const u of foes(c).filter(ground)) damage(u, 1, { defer: true }); sweep(); } };
A.TWI_165 = { coord: { attack: c => mayDamage(c, 3, all().filter(ground), 'a ground unit') } };
A.TWI_166 = { when: [{ ev: 'attackBegins', if: c => ctrlOf(c.ev.u) !== c.p && arenaOf(c.ev.u) === 'ground' && c.ev.t === 'base', run: c => { ready(c.me); say(`${nameOf(c.me)} readies`); } }] };
A.TWI_167 = { played: c => mayDamage(c, 2, all().filter(ground), 'a ground unit') };
// Cunning / Villainy and Heroism
A.TWI_179 = { attack: c => {
  const cands = [...mine(c).filter(u => !card(u).x && (hasTrait(u, 'Droid') || nameOf(u) === 'General Grievous')), ...leadersHome(c.p).filter(l => nameOf(l) === 'General Grievous' && !card(l).x)];
  const t = pick(c, 'You may exhaust a friendly Droid unit or General Grievous (this unit gets +2/+0 for this attack)', cands, { may: true, hint: 'worst' });
  if (t === null) return; exhaust(t); addFx({ k: 'st', u: c.me, p: 2, h: 0, until: 'attack' }); say(`${nameOf(c.me)} gets +2/+0 for this attack`);
} };
A.TWI_180 = { stat: (s, u) => (u === s && otherFriendly(s, x => hasTrait(x, 'Separatist')) ? { kw: { raid: 2 } } : null) };
const p38 = c => mayDamage(c, 1, all());
A.TWI_181 = { played: p38, defeated: p38 };
A.TWI_183 = { attack: c => { if (!readyRes(defender(c)).length) droid(c); } };
A.TWI_184 = { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.t === 'unit' && c.ev.u !== c.me && hasTrait(c.ev.u, 'Separatist'), run: c => { const n = costOfCard(c.ev.u); const t = pick(c, `You may exhaust a unit that costs ${n} or less`, all().filter(u => costOfCard(u) <= n), { may: true, hint: 'foe' }); if (t !== null) exhaust(t); } }] };
A.TWI_185 = {
  // "For each opponent, you may exhaust a unit / a resource that player controls"
  played: c => { for (const q of opps(c)) { const t = pick(c, `You may exhaust a unit ${seatName(q)} controls`, units(q), { may: true, hint: 'foe' }); if (t !== null) exhaust(t); } },
  attack: c => { for (const q of opps(c)) { const r = readyRes(q); if (r.length && yn(c.p, `Exhaust a resource ${opps(c).length === 1 ? 'your opponent' : seatName(q)} controls?`)) { exhaust(r[0]); say(`${seatName(c.p)} exhausts a resource of ${seatName(q)}`); } } },
};
A.TWI_186 = { attack: c => { const n = defeatedBy(c.p).length; let k = 0; for (const r of P(c.p).res) if (k < n && card(r).x) { ready(r); k++; } if (k) say(`${seatName(c.p)} readies ${k} resource${k === 1 ? '' : 's'}`); } };
A.TWI_191 = { played: c => { const t = pick(c, 'You may return a friendly non-leader, non-Vehicle unit to its owner\'s hand', mine(c).filter(u => nonLeader(u) && !hasTrait(u, 'Vehicle')), { may: true, hint: 'best' }); if (t !== null) bounce(t); } };
A.TWI_192 = { coord: { attack: c => { const t = pick(c, 'Give an enemy unit -3/-0 for this phase', foes(c), { hint: 'foe' }); if (t !== null) stFx(t, -3, 0); } } };
A.TWI_193 = { played: c => { const t = pick(c, 'You may discard a card from your hand (then search the top 3 cards of your deck for a card and draw it)', P(c.p).hand, { may: true, hint: 'worst' }); if (t === null) return; discardFromHand(c.p, t); searchTop(c.p, 3, () => true, 1); } };
A.TWI_194 = {
  stat: (s, u) => (u === s && units(ctrlOf(s)).length < mostFoeUnits(ctrlOf(s)) ? { kw: { ambush: true } } : null),
  action: [{ label: 'Return this unit and each upgrade on her to their owners\' hands', cost: { res: 2 }, run: c => { for (const up of card(c.me).ups.slice()) detach(up, 'hand'); bounce(c.me); } }],
};
// the printed text: "a ground unit" (Forceteki limits it to enemy ground units)
A.TWI_195 = {
  stat: (s, u) => (u === s && card(s).x ? { kw: { untargetable: true } } : null),
  attack: c => {
    if (!P(c.p).deck.length || !yn(c.p, 'Discard the top card of your deck (2 damage to a ground unit if it shares no aspect with your base)?')) return;
    const [d] = discardTop(c.p, 1); say(`${seatName(c.p)} discards ${nameOf(d)} from their deck`);
    const baseAsp = aspectsOf(P(c.p).base);
    if (aspectsOf(d).some(a => baseAsp.includes(a))) return;
    const t = pick(c, 'Deal 2 damage to a ground unit', all().filter(ground), { hint: 'foe' }); if (t !== null) damage(t, 2);
  },
};
A.TWI_196 = { coord: { stat: selfKw({ raid: 3 }) } };
A.TWI_197 = { costSelf: (u, p) => (units(p).length >= 3 ? -1 : 0) };
const enfys = c => { const t = pick(c, 'You may return an enemy non-leader unit with less power than this unit to its owner\'s hand', foes(c).filter(u => nonLeader(u) && isUnit(c.me) && power(u) < power(c.me)), { may: true, hint: 'foe' }); if (t !== null) bounce(t); };
A.TWI_198 = { played: enfys, attack: enfys };
A.TWI_202 = { attack: c => {
  const opts = [...all().map(u => `c${u}`), `b${c.p}`, ...opps(c).map(q => `b${q}`)];
  const v = opts[Math.floor(rnd() * opts.length)];
  if (v[0] === 'b') { say('Jar Jar Binks hits a base at random'); hitAny(v, 2, c.p); } else { say(`Jar Jar Binks hits ${nameOf(Number(v.slice(1)))} at random`); damage(Number(v.slice(1)), 2); }
} };
A.TWI_203 = { tokensReady: true, attack: c => { if (ph().left.length) clone(c); } };
A.TWI_205 = { coord: { stat: (s, u) => { const a = atkNow(); return a && a.u === s && (a.t === u || a.t2 === u) ? { p: -2 } : null; } } };
A.TWI_206 = { action: [{ label: 'Exhaust a unit with 4 or less power', cost: { res: 2, exh: 1 }, run: c => { const t = pick(c, 'Exhaust a unit with 4 or less power', all().filter(u => power(u) <= 4), { hint: 'foe' }); if (t !== null) exhaust(t); } }] };
A.TWI_208 = { played: c => draw(c.p, 1), defeated: c => { const t = pick(c, 'Discard a card from your hand', P(c.p).hand, { hint: 'worst' }); if (t !== null) discardFromHand(c.p, t); } };
A.TWI_210 = { when: [{ ev: 'played', if: c => c.ev.p !== c.p && c.ev.paid < c.ev.printed, run: c => {
  const t = pick(c, 'Ready or exhaust a unit', all(), { hint: 'any' }); if (t === null) return;
  if (choose(c.p, `${nameOf(t)}: ready or exhaust it?`, [['r', 'Ready'], ['x', 'Exhaust']]) === 'sr') ready(t); else exhaust(t);
} }] };
A.TWI_211 = { played: c => {
  const t = pick(c, 'Take control of an enemy token unit and ready it', foes(c).filter(isToken), { hint: 'foe' }); if (t === null) return;
  const was = ownerOf(t); takeControl(t, c.p); ready(t); addFx({ k: 'controlBack', u: t, p: was });
} };
A.TWI_212 = { played: c => { if (!canPay(c.p, 2) || !yn(c.p, 'Pay 2 resources to deal 2 damage to a unit?')) return; pay(c.p, 2); const t = pick(c, 'Deal 2 damage to a unit', all(), { hint: 'foe' }); if (t !== null) damage(t, 2); } };
A.TWI_215 = { played: c => { const t = pick(c, 'You may return a non-leader unit that costs 3 or less to its owner\'s hand', all().filter(u => nonLeader(u) && costOfCard(u) <= 3), { may: true, hint: 'foe' }); if (t !== null) bounce(t); } };
A.TWI_216 = { when: [{ ev: 'played', if: c => c.ev.p === c.p && c.ev.t === 'event' && P(c.p).disc.some(u => data(u).t === 'unit' && hasTrait(u, 'Clone')), run: c => {
  const t = pick(c, 'You may put a Clone unit from your discard pile on the bottom of your deck (then draw a card)', P(c.p).disc.filter(u => data(u).t === 'unit' && hasTrait(u, 'Clone')), { may: true, hint: 'worst' });
  if (t === null) return; putOnBottom(t); say(`${seatName(c.p)} puts ${nameOf(t)} on the bottom of their deck`); draw(c.p, 1);
} }] };
A.TWI_217 = { played: c => { const t = pick(c, 'Exhaust an enemy ground unit', foes(c).filter(ground), { hint: 'foe' }); if (t !== null) exhaust(t); } };
// Villainy, Heroism, neutral
const escort = droid;
A.TWI_229 = { played: escort, defeated: escort };
A.TWI_234 = {
  played: c => battleDroids(c.p, 4),
  attack: c => { const ts = upTo(c, 'You may exhaust a friendly Separatist unit (1 damage to the defending player\'s base each)', mine(c).filter(u => u !== c.me && !card(u).x && hasTrait(u, 'Separatist')), 99, 'worst'); for (const u of ts) exhaust(u); if (ts.length) damageBase(defender(c), ts.length, { by: c.p }); },
};
A.TWI_235 = { defeated: c => battleDroids(c.p, 3) };
A.TWI_240 = { coord: { stat: self(1, 1) } };
A.TWI_243 = { coord: { stat: selfKw({ saboteur: true }) } };
A.TWI_246 = {
  played: c => { const t = pick(c, 'You may return a Republic unit from your discard pile to your hand', P(c.p).disc.filter(u => data(u).t === 'unit' && hasTrait(u, 'Republic')), { may: true, hint: 'best' }); if (t !== null) { moveTo(t, 'hand'); say(`${seatName(c.p)} returns ${nameOf(t)} to their hand`); } },
  attack: c => { addFx({ k: 'cost', p: c.p, n: -1, req: { trait: 'Republic' }, left: 3, until: 'phase' }); say('Each of the next 3 Republic cards played this phase costs 1 less'); },
};
A.TWI_247 = { defeated: c => cloneTroopers(c.p, 2) };
A.TWI_252 = { played: c => { const q = pickOpp(c, 'Aggrieved Parliamentarian: choose an opponent'); const d = P(q).disc.slice(); for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } for (const u of d) putOnBottom(u); say(`${seatName(q)} shuffles their discard pile onto the bottom of their deck`); } };
A.TWI_255 = { blankLeaders: true };

// ---------------------------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------------------------
GRANTS.twiPyrrhic = c => { const t = pick(c, 'Deal 2 damage to an enemy unit', foes(c), { hint: 'foe' }); if (t !== null) damage(t, 2); };
GRANTS.twiKamino = c => cloneTroopers(c.p, 1);
const forPhase = (list, p, h, what) => { for (const u of list) addFx({ k: 'st', u, p, h, until: 'phase' }); if (list.length) say(what); sweep(); };
const lookDraw1 = (c, n) => {
  const top = topCards(c.p, n); if (!top.length) return;
  peek(c.p, top);
  const t = pick(c, 'Draw one of these cards (the others go to the bottom of your deck)', top, { hint: 'best' });
  moveTo(t, 'hand'); say(`${seatName(c.p)} draws a card`);
  bottomRandom(top.filter(u => u !== t));
};
/** Units sharing at least one trait with every unit in `chosen`. */
const sharesTrait = (u, chosen) => chosen.every(x => traitsOf(u).some(t => hasTrait(x, t)));

E('TWI_040', c => {
  if (!foesDefeated(c.p).length) return;
  const cands = [...P(c.p).hand, ...players().flatMap(q => P(q).disc)].filter(u => data(u).t === 'upgrade' && upgradeHosts(c.p, u).length && canPlay(c.p, u, { noPenalty: true }));
  const u = pick(c, 'Play an upgrade from your hand or any discard pile, ignoring its aspect penalty', cands, { hint: 'play' }); if (u !== null) playCard(c.p, u, { noPenalty: true });
});
E('TWI_041', c => { const t = pick(c, 'Defeat a non-leader unit (your base takes damage equal to its power)', all().filter(nonLeader), { hint: 'foe' }); if (t === null) return; const n = power(t); if (defeat(t)) damageBase(c.p, n); });
E('TWI_052', c => { const t = pick(c, 'Give a unit that entered play this phase -4/-4 for this phase', all().filter(u => card(u).ent === G().round && G().phase === 'action'), { hint: 'foe' }); if (t !== null) stFx(t, -4, -4); });
E('TWI_055', c => {
  const t = pick(c, 'Give a unit -2/-2 for this phase', all(), { hint: 'foe' }); if (t === null) return;
  const q = ctrlOf(t); stFx(t, -2, -2);
  if (units(c.p).length < units(q).length) { const t2 = pick(c, 'Give another unit -2/-2 for this phase', all().filter(u => u !== t), { hint: 'foe' }); if (t2 !== null) stFx(t2, -2, -2); }
});
E('TWI_072', c => { const t = pick(c, 'Choose a friendly unit: each enemy unit gets -4/-0 while attacking it this phase', mine(c), { hint: 'ally' }); if (t !== null) { addFx({ k: 'vsAttacker', t, p: -4, until: 'phase' }); say(`Enemy units get -4/-0 while attacking ${nameOf(t)} this phase`); } });
E('TWI_073', c => { healUnit(c, 3); droid(c); });
E('TWI_074', c => { const t = pick(c, 'Give a unit Sentinel for this phase', all(), { hint: 'ally' }); if (t === null) return; kwFx(t, { sentinel: true }); if (hasInitiative(c.p)) stFx(t, 2, 2); });
E('TWI_075', c => forPhase(foes(c), -1, -1, 'Each enemy unit gets -1/-1 for this phase'));
E('TWI_076', c => { const t = pick(c, 'Defeat a unit that costs 3 or less', all().filter(u => costOfCard(u) <= 3), { hint: 'foe' }); if (t !== null) defeat(t); battleDroids(c.p, 2); });
E('TWI_078', c => { const q = pickOpp(c, 'The Invasion of Christophsis: choose an opponent (each unit they control is defeated)', { hint: 'foe' }); for (const u of units(q)) defeat(u); });
E('TWI_088', c => { const ts = upTo(c, 'Put a unit from your discard pile on the bottom of your deck (a Battle Droid token each)', P(c.p).disc.filter(u => data(u).t === 'unit'), 4, 'worst'); bottomRandom(ts.map(u => { moveTo(u, 'deck'); return u; })); if (ts.length) battleDroids(c.p, ts.length); });
E('TWI_089', c => {
  const ch = upTo(c, 'Choose a friendly unit (they are defeated afterwards)', mine(c), mine(c).length, 'sac');
  const sum = ch.reduce((n, u) => n + power(u), 0);
  const u = pick(c, `You may play a unit that costs ${sum} or less from your hand for free`, P(c.p).hand.filter(x => data(x).t === 'unit' && costOfCard(x) <= sum), { may: true, hint: 'play' });
  if (u !== null) playCard(c.p, u, { free: true });
  for (const x of ch) if (isUnit(x)) defeat(x);
});
E('TWI_099', c => { const t = pick(c, 'Deal damage to an enemy unit equal to the number of units you control in its arena', foes(c), { hint: 'foe' }); if (t !== null) damage(t, mine(c).filter(u => arenaOf(u) === arenaOf(t)).length); });
E('TWI_100', c => { if (mine(c).filter(u => hasTrait(u, 'Official')).length >= 3) draw(c.p, 3); });
E('TWI_102', c => { if (choose(c.p, 'Manufactured Soldiers: choose one', [['c', 'Create 2 Clone Trooper tokens'], ['d', 'Create 3 Battle Droid tokens']]) === 'sc') cloneTroopers(c.p, 2); else battleDroids(c.p, 3); });
E('TWI_103', c => { for (const u of mine(c)) addFx({ k: 'grant', u, key: 'defeated', name: 'twiPyrrhic', until: 'phase' }); say('For this phase, each friendly unit gains "When Defeated: Deal 2 damage to an enemy unit."'); });
E('TWI_125', c => { const n = num(c.p, 'Pay how many resources? (that many Clone Troopers for you, Battle Droids for your opponent)', 0, funds(c.p)); if (!n) return; pay(c.p, n); cloneTroopers(c.p, n); for (const q of opps(c)) battleDroids(q, n); });
E('TWI_126', c => forPhase(mine(c), 1, 1, 'Each friendly unit gets +1/+1 for this phase'));
E('TWI_129', c => { for (const u of mine(c).filter(x => hasTrait(x, 'Republic'))) { addFx({ k: 'kw', u, kw: { restore: 2 }, until: 'phase' }); addFx({ k: 'grant', u, key: 'defeated', name: 'twiKamino', until: 'phase' }); } say('For this phase, each friendly Republic unit gains Restore 2 and "When Defeated: Create a Clone Trooper token."'); });
E('TWI_139', c => { attackWith(c.p, { bonusT: (u, t) => (t !== 'base' && isUnit(t) ? card(t).d : 0), prompt: 'Attack with a unit (+1/+0 for each damage on the defender)' }); });
E('TWI_140', c => { const t = pick(c, 'Defeat a friendly unit (then deal 4 damage to a unit)', mine(c), { hint: 'sac' }); if (t === null || !defeat(t)) return; const d = pick(c, 'Deal 4 damage to a unit', all(), { hint: 'foe' }); if (d !== null) damage(d, 4); });
E('TWI_153', c => {
  const ch = [];
  while (ch.length < 3) {
    const cands = all().filter(u => !ch.includes(u) && traitsOf(u).length && sharesTrait(u, ch) && (ch.length === 0 || traitsOf(u).some(t => ch.every(x => hasTrait(x, t)))));
    const u = pick(c, `Choose a unit (they must share a Trait; ${ch.length + 1} of up to 3)`, cands, { may: true, hint: 'ally' }); if (u === null) break; ch.push(u);
  }
  for (const u of ch) stFx(u, 2, 0);
});
E('TWI_156', c => {
  const ch = [];
  for (const n of [4, 3, 2, 1]) { const t = pick(c, `Deal ${n} damage to a unit`, all().filter(u => !ch.includes(u)), { hint: 'foe' }); if (t === null) break; ch.push(t); }
  ch.forEach((t, i) => damage(t, 4 - i, { defer: true })); sweep();
});
E('TWI_171', c => { const t = pick(c, 'Deal 2 damage to a unit', all(), { hint: 'foe' }); if (t === null) return; const ar = arenaOf(t); const t2 = pick(c, 'You may deal 1 damage to another unit in the same arena', all().filter(u => u !== t && arenaOf(u) === ar), { may: true, hint: 'foe' }); damage(t, 2, { defer: true }); if (t2 !== null) damage(t2, 1, { defer: true }); sweep(); });
E('TWI_172', c => { attackWith(c.p, { filter: nonLeader, kw: { grit: true }, prompt: 'Attack with a non-leader unit (it gains Grit for this attack)' }); });
E('TWI_173', () => { for (const u of all().filter(ground)) damage(u, 2, { defer: true }); sweep(); });
E('TWI_175', c => draw(c.p, 3));
E('TWI_176', c => {
  const a = pick(c, 'Choose an enemy unit (it and another enemy unit in the same arena deal damage to each other)', foes(c).filter(u => foes(c).some(x => x !== u && arenaOf(x) === arenaOf(u))), { hint: 'foe' }); if (a === null) return;
  const b = pick(c, 'Choose another enemy unit in the same arena', foes(c).filter(u => u !== a && arenaOf(u) === arenaOf(a)), { hint: 'foe' }); if (b === null) return;
  const pa = power(a), pb = power(b);
  damage(b, pa, { defer: true, src: a }); damage(a, pb, { defer: true, src: b }); sweep();
});
E('TWI_177', c => {
  for (const q of [c.p, ...opps(c)]) { const r = P(q).res; if (r.length) { const u = pickUnit(q, 'Defeat a resource you control', r, { hint: 'res' }); moveTo(u, 'disc'); say(`${seatName(q)} defeats a resource`); } }
  for (const q of [c.p, ...opps(c)]) for (const u of pickMany(q, 'Discard a card from your hand', P(q).hand, 2, { min: Math.min(2, P(q).hand.length), hint: 'worst' })) discardFromHand(q, u);
  for (const u of all().filter(ground)) damage(u, 4, { defer: true }); sweep();
});
E('TWI_178', c => { for (const u of upTo(c, 'Ready a unit (it gets +1/+0 and gains Overwhelm for this phase)', all(), 3)) { ready(u); stFx(u, 1, 0); kwFx(u, { overwhelm: true }); } });
E('TWI_188', c => lookDraw1(c, ph().defeated.length));
E('TWI_189', c => {
  const cands = P(c.p).disc.filter(u => data(u).t === 'unit' && defeatedThisPhase(u) && canPlay(c.p, u, { reduce: 2 }));
  const u = pick(c, 'Play a unit that was defeated this phase from your discard pile (2 less; it enters play ready and is defeated as the regroup phase starts)', cands, { hint: 'play' }); if (u === null) return;
  playCard(c.p, u, { reduce: 2, ready: true });
  if (isUnit(u)) addFx({ k: 'defeatAtRegroup', u });
});
E('TWI_190', c => battleDroids(c.p, 3, { ready: true }));
E('TWI_199', c => {
  const t = pick(c, 'Return a non-leader unit that costs 3 or less (and each enemy non-leader unit with the same name) to its owner\'s hand', all().filter(u => nonLeader(u) && costOfCard(u) <= 3), { hint: 'foe' }); if (t === null) return;
  const n = nameOf(t);
  for (const u of [...new Set([t, ...foes(c).filter(x => nonLeader(x) && nameOf(x) === n)])]) bounce(u);
});
E('TWI_200', c => { const t = pick(c, 'Exhaust a non-unique unit', all().filter(u => !isUnique(u)), { hint: 'foe' }); if (t !== null) exhaust(t); clone(c); });
E('TWI_201', c => {
  const got = searchTop(c.p, 10, u => data(u).t !== 'unit' && hasAspect(u, 'Heroism'), 2, 'discard');
  for (const u of got) { moveTo(u, 'disc'); addFx({ k: 'playFromDisc', p: c.p, u, n: 2, until: 'phase' }); say(`${seatName(c.p)} discards ${nameOf(u)}; they may play it this phase for 2 less`); }
});
E('TWI_204', c => {
  const f = pick(c, 'Choose a ready non-leader unit you control', mine(c).filter(u => nonLeader(u) && !card(u).x), { hint: 'worst' });
  if (G().p.length === 2) {
    const e = pick(c, 'Choose a ready non-leader enemy unit', foes(c).filter(u => nonLeader(u) && !card(u).x), { hint: 'foe' });
    if (f === null || e === null) return;
    takeControl(f, opp(c)); takeControl(e, c.p);
    addFx({ k: 'controlBack', u: f, p: ownerOf(f) }); addFx({ k: 'controlBack', u: e, p: ownerOf(e) });
    return;
  }
  // three or more players: a ready non-leader unit of each player; each player takes the one of the player to their right
  // (the previous seat clockwise: GUESSES)
  const ring = clockwise(c.p);
  const chosen = ring.map(q => (q === c.p ? f : pick(c, `Choose a ready non-leader unit ${seatName(q)} controls`, units(q).filter(u => nonLeader(u) && !card(u).x), { hint: 'foe' })));
  if (chosen.some(u => u === null)) return;
  const back = [];
  ring.forEach((q, i) => { const u = chosen[(i - 1 + ring.length) % ring.length]; back.push([u, ctrlOf(u)]); });
  ring.forEach((q, i) => { const u = chosen[(i - 1 + ring.length) % ring.length]; takeControl(u, q); });
  for (const [u, p0] of back) addFx({ k: 'controlBack', u, p: p0 });
});
E('TWI_221', c => { const f = pick(c, 'Exhaust a friendly unit (then exhaust an enemy unit)', mine(c).filter(u => !card(u).x), { hint: 'worst' }); if (f === null) return; exhaust(f); const e = pick(c, 'Exhaust an enemy unit', foes(c), { hint: 'foe' }); if (e !== null) exhaust(e); });
E('TWI_222', c => {
  const q = pickOpp(c, 'Political Pressure: choose an opponent'), h = P(q).hand;
  if (h.length && yn(q, `Political Pressure: discard a random card from your hand? If you don't, ${seatName(c.p)} creates 2 Battle Droid tokens`, { yes: 'Discard a random card', no: 'They create 2 Battle Droids' })) discardFromHand(q, h[Math.floor(rnd() * h.length)]);
  else battleDroids(c.p, 2);
});
E('TWI_223', c => {
  const t = pick(c, 'Discard a card from your hand (then look at your opponent\'s hand and discard a card from it)', P(c.p).hand, { hint: 'worst' }); if (t === null) return;
  discardFromHand(c.p, t);
  const q = pickOpp(c, 'Unmasking the Conspiracy: look at which opponent\'s hand?');
  const h = P(q).hand; peek(c.p, h);
  const d = pick(c, 'Discard a card from your opponent\'s hand', h, { hint: 'best' }); if (d !== null) discardFromHand(q, d);
});
E('TWI_224', c => { attackWith(c.p, { p: 2, kw: { saboteur: true }, prompt: 'Attack with a unit (+2/+0 and Saboteur for this attack)' }); });
E('TWI_225', c => {
  if (mine(c).length !== 1) return;
  const [only] = mine(c);
  playFromHand(c.p, { filter: u => data(u).t === 'unit' && !hasTrait(u, 'Vehicle') && traitsOf(u).some(t => hasTrait(only, t)), reduce: 5, prompt: 'Play a non-Vehicle unit that shares a Trait with your unit (it costs 5 less)' });
});
E('TWI_237', c => battleDroids(c.p, 2));
E('TWI_238', c => {
  // each player chooses (opponents first, as before), then those units are defeated
  const es = opps(c).map(q => pickUnit(q, 'Merciless Contest: choose a non-leader unit you control (it is defeated)', units(q).filter(nonLeader), { hint: 'sac' }));
  const f = pick(c, 'Merciless Contest: choose a non-leader unit you control (it is defeated)', mine(c).filter(nonLeader), { hint: 'sac' });
  for (const u of [...es, f]) if (u !== null && isUnit(u)) defeat(u);
});
E('TWI_239', c => {
  const jedi = all().filter(u => hasTrait(u, 'Jedi')).map(u => ({ u, p: ctrlOf(u) }));
  for (const { u } of jedi) damage(u, 6, { defer: true });
  sweep();
  for (const q of [c.p, ...opps(c)]) { const n = jedi.filter(x => x.p === q && !isUnit(x.u)).length; if (n) cloneTroopers(q, n); }
});
E('TWI_249', c => {
  for (const tr of ['Republic', 'Separatist']) { const t = pick(c, `You may choose a ${tr} unit (+2/+2 and Saboteur for this phase)`, all().filter(u => hasTrait(u, tr)), { may: true, hint: 'ally' }); if (t !== null) { stFx(t, 2, 2); kwFx(t, { saboteur: true }); } }
});
E('TWI_250', c => { for (const u of mine(c).filter(x => hasTrait(x, 'Trooper'))) kwFx(u, { raid: 1 }); for (const u of mine(c).filter(x => hasTrait(x, 'Jedi'))) kwFx(u, { sentinel: true }); say('Friendly Troopers gain Raid 1 and friendly Jedi gain Sentinel for this phase'); });
E('TWI_251', c => cloneTroopers(c.p, 2));
E('TWI_257', c => {
  draw(c.p, 2);
  if (mine(c).some(isToken)) return;
  const n = Math.min(2, P(c.p).hand.length);
  for (const u of pickMany(c.p, 'Put a card from your hand on the bottom of your deck (the first chosen goes deepest)', P(c.p).hand, n, { min: n, hint: 'worst' })) putOnBottom(u);
  if (n) say(`${seatName(c.p)} puts ${n} card${n === 1 ? '' : 's'} from their hand on the bottom of their deck`);
});

// ---------------------------------------------------------------------------------------------
// Upgrades
// ---------------------------------------------------------------------------------------------
const onHost = (kw) => (s, u) => (host(s) === u ? { kw } : null);
A.TWI_051 = { costSelf: (u, p) => (units(p).filter(x => hasTrait(x, 'Republic')).length >= 3 ? -2 : 0), stat: (s, u) => (host(s) === u && coordinated(ctrlOf(u)) ? { kw: { restore: 2 } } : null) };
A.TWI_068 = { when: [{ ev: 'regroupStart', run: c => {
  const h = host(c.me); if (h === undefined || !isUnit(h)) return;
  const p = ctrlOf(h), cc = { ...c, p };
  const named = nameACard(cc, 'Foresight: name a card, then look at the top card of your deck');
  const top = topCards(p, 1)[0]; if (top === undefined) return;
  peek(p, [top]); say(`${seatName(p)} names ${named} and looks at the top card of their deck`);
  if (nameOf(top) === named && yn(p, `It is ${named}: reveal and draw it?`)) { moveTo(top, 'hand'); say(`${seatName(p)} reveals and draws ${named}`); }
} }] };
A.TWI_069 = { upDefeated: c => {
  const t = pick(c, 'Roger Roger: attach it to a friendly Battle Droid token', mine(c).filter(u => isToken(u) && nameOf(u) === 'Battle Droid'), { hint: 'ally' });
  if (t !== null && card(c.me).z === 'disc') attach(c.me, t, c.p);
} };
A.TWI_070 = { played: c => { if (isUnit(c.ev.host)) exhaust(c.ev.host); } };
A.TWI_071 = { stat: onHost({ sentinel: true }) };
A.TWI_119 = { stat: onHost({ overwhelm: true }) };
A.TWI_120 = { giveAction: (s, u) => (host(s) === u ? [{ label: 'Play a unit from your hand; it costs 1 less (Strategic Acumen)', cost: { exh: 1 }, run: c => playFromHand(c.p, { filter: x => data(x).t === 'unit', reduce: 1, prompt: 'Play a unit from your hand (it costs 1 less)' }) }] : null) };
A.TWI_121 = { grant: { attack: c => { if (!hasTrait(c.me, 'Jedi')) return; addFx({ k: 'cost', p: c.p, n: -2, req: { unit: true }, once: 1, until: 'phase' }); say('The next unit played this phase costs 2 less'); } } };
A.TWI_122 = { stat: (s, u) => { if (host(s) !== u) return null; const n = units(ctrlOf(u)).filter(x => hasTrait(x, 'Trooper')).length; return { p: n, h: n }; } };
A.TWI_152 = { played: c => { if (nameOf(c.ev.host) === 'Mace Windu') draw(c.p, 2); } };
A.TWI_155 = { played: c => damage(c.ev.host, 2) };
A.TWI_168 = { played: c => { if (mostFoeUnits(c.p) > units(c.p).length) draw(c.p, 1); } };
A.TWI_169 = { stat: onHost({ raid: 2 }), grant: { defeated: c => cloneTroopers(c.p, 1) } };
A.TWI_218 = { grant: { defeated: c => battleDroids(c.p, 1) } };
A.TWI_219 = { played: c => { if (isUnit(c.ev.host)) { kwFx(c.ev.host, { untargetable: true }); say(`${nameOf(c.ev.host)} can't be attacked this phase (unless it has Sentinel)`); } } };
A.TWI_220 = { immune: true };
A.TWI_236 = { stat: onHost({ overwhelm: true }), costSelf: (u, p, o) => (o && o.to !== undefined && nameOf(o.to) === 'General Grievous' ? -2 : 0) };
A.TWI_248 = { played: c => { if (nameOf(c.ev.host) === 'Ahsoka Tano' && mine(c).some(canAttackU) && yn(c.p, 'Attack with a unit?')) attackWith(c.p, {}); } };
A.TWI_256 = { played: c => { const h = c.ev.host; if (!isUnit(h)) return; const t = pick(c, `You may have ${nameOf(h)} deal 1 damage to a ground unit`, all().filter(ground), { may: true, hint: 'foe' }); if (t !== null) damage(t, 1, { src: h }); } };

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
A.TWI_115 = { played: c => {
  const n = (c.ev.o && c.ev.o.paid) || 0;
  const t = pick(c, `Osi Sobeck captures an enemy non-leader ground unit that costs ${n} or less`, foes(c).filter(u => nonLeader(u) && ground(u) && costOfCard(u) <= n), { hint: 'foe' });
  if (t !== null && isUnit(c.me)) capture(c.me, t);
} };
A.TWI_187 = {
  played: c => {
    const got = [];
    for (;;) {
      const used = got.reduce((k, u) => k + remaining(u), 0);
      if (got.length >= 3) break;
      const t = pick(c, `Cad Bane may capture an enemy non-leader unit (total remaining HP 8 or less; ${8 - used} left; ${got.length + 1} of up to 3)`, foes(c).filter(u => nonLeader(u) && !got.includes(u) && used + remaining(u) <= 8), { may: true, hint: 'foe' });
      if (t === null) break;
      got.push(t);
    }
    for (const t of got) if (isUnit(c.me) && isUnit(t)) capture(c.me, t);
  },
  attack: c => {
    const q = defender(c);
    const mineHeld = capturedBy(c.me).filter(u => card(u).own === q);
    if (!mineHeld.length) return;
    const r = pickUnit(q, 'You may rescue a card you own guarded by Cad Bane (then draw 2 cards)', mineHeld, { may: true, hint: 'best' });
    if (r === null) return;
    rescue(r); draw(q, 2);
  },
};
A.TWI_213 = { coord: { played: c => {
  const t = pick(c, "Sanctioner's Shuttle captures an enemy non-leader unit that costs 3 or less", foes(c).filter(u => nonLeader(u) && costOfCard(u) <= 3), { hint: 'foe' });
  if (t !== null && isUnit(c.me)) capture(c.me, t);
} } };
A.TWI_128 = A.SHD_131;   // Take Captive (a Shadows of the Galaxy reprint)
E('TWI_227', c => {
  const f = pick(c, 'Choose a friendly unit to capture an enemy non-leader, non-Vehicle unit', mine(c), { hint: 'ally' });
  if (f === null) return;
  const t = pick(c, `${nameOf(f)} captures an enemy non-leader, non-Vehicle unit`, foes(c).filter(u => nonLeader(u) && !hasTrait(u, 'Vehicle')), { hint: 'foe' });
  if (t === null) return;
  const cheaper = costOfCard(t) < costOfCard(f);
  if (capture(f, t) && cheaper) battleDroids(ctrlOf(f), 2);
});
A.TWI_123 = A.SHD_128;   // Outflank (a Shadows of the Galaxy reprint)
A.TWI_170 = A.SHD_178;   // Daring Raid (a Shadows of the Galaxy reprint)
