/**
 * starWarsUnlimited.js — the page: both players' leader, base and resources, the space and ground arenas with every
 * unit (power, HP, damage, Shield and Experience tokens, upgrades, exhausted), your hand, and the question the game
 * is asking you now. Rules live in rules.js (with core.js and cards.js); the table (lobby, seats, log, undo, bots,
 * rooms) is ../common/board/table.js.
 *
 * Your turn: tap a lit card in your hand to play it (an upgrade: then the unit it goes on), tap one of your ready
 * units and then what it attacks, or use a button under the board (abilities, take the initiative, pass). A question
 * (a target, "you may…") lights the cards that answer it, or gives buttons. Every card explains itself on hover or tap.
 */
import rules, { legalCheck, secrets, newPh, listAbilities } from './rules.js';
import { card, data, power, maxHp, kwOf, baseLeft, baseHp, readyRes, isUnit, nameOf, CARDS, bountiesOf, capturedBy, idOf, zoneOf, ownerOf, ctrlOf, isOut } from './core.js';
import { GUESSES, deckProblems, decodeDeck, deckName } from './data.js';
import { REAL_ART } from './art-list.js';
import { cardNames, createPlayback } from '../common/cards/playback.js?v=20261208';
import { knownAt } from '../common/lib/known.js?v=20261208';
import { adapter } from './deck-adapter.js';
import { openBuilder } from '../common/cards/lcg/deck-builder.js?v=20261230';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ASPECT = { Vigilance: ['#3f7fd0', 'V'], Command: ['#3d9a4e', 'C'], Aggression: ['#c8413a', 'A'], Cunning: ['#d8b43a', 'Cu'], Heroism: ['#e8e4d8', 'H'], Villainy: ['#2a2a2a', 'Vi'] };
const KW_HELP = {
  ambush: 'Ambush: after you play this unit, it may ready and attack an enemy unit.',
  grit: 'Grit: +1 power for each damage on it.',
  overwhelm: 'Overwhelm: attacking a unit, excess damage goes to that player\'s base.',
  raid: 'Raid N: +N power while attacking.',
  restore: 'Restore N: when it attacks, heal N damage from your base.',
  saboteur: 'Saboteur: when it attacks, it ignores Sentinel and defeats the defender\'s Shield tokens.',
  sentinel: 'Sentinel: units in its arena can\'t attack your non-Sentinel units or your base.',
  shielded: 'Shielded: enters play with a Shield token.',
  support: 'Support: when it is played (a leader: deployed), you may attack with another unit, which gains its other abilities for that attack.',
  hidden: 'Hidden: can\'t be attacked the phase it was played (a leader: deployed), unless it has Sentinel.',
  untargetable: 'Can\'t be attacked now (unless it has Sentinel).',
  exploit: 'Exploit N: as you play it, you may defeat up to N of your units; it costs 2 less for each.',
};

// ---------- page state ----------
let sel = -1;          // your unit chosen to attack, or the upgrade in hand to attach
let acts = [];         // click handlers by data-a index
const on = fn => { acts.push(fn); return `data-a="${acts.length - 1}"`; };

// ---------- hover / tap help ----------
const helpData = html => `data-help="${esc(html)}" tabindex="0"`;
let helpEl = null, helpFor = null;
function showHelp(el) {
  if (!helpEl) { helpEl = document.createElement('div'); helpEl.className = 'sw-help'; helpEl.setAttribute('role', 'tooltip'); helpEl.hidden = true; document.body.appendChild(helpEl); }
  helpEl.innerHTML = el.dataset.help;
  helpEl.hidden = false; helpFor = el;
  const r = el.getBoundingClientRect(), w = helpEl.offsetWidth, h = helpEl.offsetHeight;
  const x = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
  const y = r.bottom + 6 + h > window.innerHeight - 8 && r.top - h - 6 > 8 ? r.top - h - 6 : r.bottom + 6;
  helpEl.style.left = `${x}px`; helpEl.style.top = `${y}px`;
}
function hideHelp() { if (helpEl) helpEl.hidden = true; helpFor = null; }
if (typeof document !== 'undefined') {
  let pointer = 'mouse';
  document.addEventListener('pointerdown', e => { pointer = e.pointerType || 'mouse'; }, true);
  document.addEventListener('pointerover', e => {
    if (e.pointerType !== 'mouse') return;
    const el = e.target.closest && e.target.closest('[data-help]');
    if (el) { if (el !== helpFor) showHelp(el); } else if (helpFor) hideHelp();
  });
  document.addEventListener('click', e => {
    const el = e.target.closest && e.target.closest('[data-help]');
    if (!el) { if (helpFor) hideHelp(); return; }
    if (pointer === 'mouse' && e.detail) return;
    if (el.closest('[data-a]')) return;   // a lit card: the tap plays; the text shows on hover / long press
    if (helpFor === el) hideHelp(); else showHelp(el);
  }, true);
  document.addEventListener('focusin', e => { const el = e.target.closest && e.target.closest('[data-help]'); if (el) showHelp(el); });
  document.addEventListener('focusout', () => hideHelp());
  window.addEventListener('scroll', hideHelp, { passive: true });
}

// ---------- cards ----------
const dbUrl = id => `https://swudb.com/card/${id.replace('_', '/')}`;
const aspHtml = asp => asp.map(a => `<i class="sw-asp" style="background:${ASPECT[a][0]}" title="${a}">${ASPECT[a][1]}</i>`).join('');
const TYPE = { unit: 'Unit', leader: 'Leader', base: 'Base', event: 'Event', upgrade: 'Upgrade', tokenUnit: 'Token unit' };
/** The full description of a card: its printed face and, in play, its state now. */
function cardInfo(st, id, u = -1) {
  const d = CARDS[id];
  let h = `<b>${esc(d.n)}</b>${d.sub ? ` — <i>${esc(d.sub)}</i>` : ''}<br><span class="sw-muted">${TYPE[d.t] || d.t}${d.cost !== undefined && d.t !== 'base' ? ` · cost ${d.cost}` : ''}${d.ar ? ` · ${d.ar[0]}` : ''}${d.tr ? ` · ${esc(d.tr.join(', '))}` : ''}</span> ${aspHtml(d.asp)}`;
  if (d.t === 'unit' || d.t === 'tokenUnit' || (d.t === 'leader' && d.epic)) h += `<br>⚔ ${d.p} · ♥ ${d.hp}`;
  if (d.t === 'base') h += `<br>♥ ${d.hp}`;
  if (d.t === 'upgrade' && (d.p || d.hp)) h += `<br>+${d.p || 0}/+${d.hp || 0}`;
  if (d.text) h += `<br>${esc(d.text)}`;
  if (d.epic) h += `<br><b>Epic action:</b> ${esc(d.epic)}`;
  if (d.back) h += `<br><b>${d.t === 'leader' && !d.epic ? 'Other side' : 'Deployed as a unit'}:</b> ${esc(d.back)}`;
  if (u >= 0 && card(st, u).flip) h += `<hr>Flipped: ${esc(nameOf(st, u))} is face up (the other side's text above).`;
  if (u >= 0 && card(st, u).copy) h += `<hr>A Clone: a copy of this unit, with the Clone trait, not unique.`;
  if (u >= 0 && isUnit(st, u)) {
    const c = card(st, u), kw = kwOf(st, u);
    h += `<hr>Now: ⚔ ${power(st, u)} · ♥ ${maxHp(st, u) - c.d} of ${maxHp(st, u)}${c.sh ? ` · 🛡 ${c.sh}` : ''}${c.ex ? ` · ✦ ${c.ex} Experience` : ''}${c.adv ? ` · ▲ ${c.adv} Advantage` : ''}${c.wk ? ` · ▼ ${c.wk} Weakness` : ''}${c.x ? ' · exhausted' : ' · ready'}`;
    const ks = Object.entries(kw).filter(([k]) => KW_HELP[k]).map(([k, v]) => KW_HELP[k].replace(' N', typeof v === 'number' ? ` ${v}` : ''));
    if (ks.length) h += `<br>${ks.map(esc).join('<br>')}`;
    if (c.att.length) h += `<br>Upgrades: ${c.att.map(x => esc(nameOf(st, x))).join(', ')}`;
    const bs = bountiesOf(st, u);
    if (bs.length) h += `<br>${bs.map(b => `Bounty: ${esc(b.label)}`).join('<br>')} (when it is defeated or captured, its opponent may collect it)`;
    const cap = capturedBy(st, u);
    if (cap.length) h += `<br>Guarding (captured): ${cap.map(x => esc(nameOf(st, x))).join(', ')}. They are rescued when this unit leaves play.`;
  }
  return h + `<br><a href="${dbUrl(id)}" target="_blank" rel="noopener">${id.replace('_', ' ')} on SWU-DB ↗</a>`;
}
const artUrl = id => (REAL_ART.has(id) ? `art/${id}.webp` : '');
/** One card: o = { u, id, cls, attrs, small }. */
function cardHtml(st, o) {
  const id = o.id || idOf(st, o.u), d = CARDS[id];
  const u = o.u ?? -1, c = u >= 0 ? card(st, u) : null;
  const inPlay = c && isUnit(st, u);
  const art = artUrl(id);
  const wide = d.t === 'leader' && !(c && c.dep) || d.t === 'base';
  const stats = inPlay ? `<span class="sw-pw">${power(st, u)}</span><span class="sw-hp">${maxHp(st, u) - c.d}</span>` : d.t === 'unit' || (d.t === 'leader' && c && c.dep) ? `<span class="sw-pw">${d.p}</span><span class="sw-hp">${d.hp}</span>` : d.t === 'base' ? `<span class="sw-hp">${c ? d.hp - c.d : d.hp}</span>` : d.t === 'upgrade' && (d.p || d.hp) ? `<span class="sw-pw">+${d.p || 0}</span><span class="sw-hp">+${d.hp || 0}</span>` : '';
  const toks = c && inPlay ? `${c.sh ? `<span class="sw-tok sw-sh" title="Shield tokens">🛡${c.sh > 1 ? c.sh : ''}</span>` : ''}${c.ex ? `<span class="sw-tok sw-xp" title="Experience tokens">✦${c.ex}</span>` : ''}${c.adv ? `<span class="sw-tok sw-xp sw-adv" title="Advantage tokens (+1/+0 each, defeated when its attack or defense ends)">▲${c.adv}</span>` : ''}${c.wk ? `<span class="sw-tok sw-xp sw-wk" title="Weakness tokens (-1/-1 each)">▼${c.wk}</span>` : ''}${c.d ? `<span class="sw-tok sw-dmg" title="Damage">${c.d}</span>` : ''}` : '';
  const capt = c && inPlay ? capturedBy(st, u) : [];
  const ups = (c && c.att && c.att.length) || capt.length ? `<div class="sw-ups">${c.att.map(x => `<span class="sw-up" ${helpData(cardInfo(st, idOf(st, x)))}>${esc(nameOf(st, x))}</span>`).join('')}${capt.map(x => `<span class="sw-up sw-cap" ${helpData(`Captured, guarded by ${esc(nameOf(st, u))}: rescued when it leaves play.<hr>${cardInfo(st, idOf(st, x))}`)}>⛓ ${esc(nameOf(st, x))}</span>`).join('')}</div>` : '';
  const cost = d.t !== 'base' && d.t !== 'leader' && d.cost !== undefined ? `<span class="sw-cost">${d.cost}</span>` : '';
  const kw = inPlay ? Object.keys(kwOf(st, u)).filter(k => KW_HELP[k]).map(k => k[0].toUpperCase() + k.slice(1, 4)).join(' ') : '';
  return `<div class="sw-card sw-t-${d.t}${wide ? ' sw-wide' : ''}${c && c.x ? ' sw-ex' : ''} ${o.cls || ''}" ${o.attrs || ''} data-card="${esc(id)}" ${helpData(cardInfo(st, id, u))}>`
    + `<div class="sw-art"${art ? ` style="background-image:url(${art})"` : ''}></div>`
    + `<div class="sw-top">${cost}<span class="sw-aspects">${aspHtml(d.asp)}</span></div>`
    + `<div class="sw-name">${esc(u >= 0 ? nameOf(st, u) : d.n)}</div>${kw ? `<div class="sw-kw">${kw}</div>` : ''}${toks}<div class="sw-stats">${stats}</div>${ups}</div>`;
}
// ---------- what just happened (../common/cards/playback.js) ----------
// Each new log line is a beat: a banner with the line, the faces of named cards no longer on the table,
// the named cards on the table lit, and base damage floating up. Bots wait while it plays.
const PB_KINDS = [
  [/^— Round \d+/, { icon: '⏳', cls: 'pb-beat-round', ms: 1300 }],
  [/ wins the flip/, { icon: '◆', cls: 'pb-beat-big', ms: 1600 }],
  [/ base takes \d+ damage/, { icon: '💥', cls: 'pb-beat-big', ms: 1700 }],
  [/ attacks /, { icon: '⚔', cls: 'pb-beat-chal', ms: 1500 }],
  [/ is defeated| are defeated| defeats a resource/, { icon: '💀', cls: 'pb-beat-kill', ms: 1500 }],
  [/ takes \d+ damage| prevents \d+ damage/, { icon: '💥', cls: 'pb-beat-chal', ms: 1100 }],
  [/ deploys /, { icon: '⭐', cls: 'pb-beat-big', ms: 1700 }],
  [/ takes the initiative/, { icon: '◆', cls: 'pb-beat-info', ms: 1300 }],
  [/ takes control of /, { icon: '🔀', cls: 'pb-beat-big', ms: 1500 }],
  [/ uses /, { icon: '✋', cls: '', ms: 1200 }],
  [/ plays /, { icon: '🃏', cls: '', ms: 1200 }],
  [/ attaches to /, { icon: '🔧', cls: '', ms: 1100 }],
  [/ gets a Shield| Shield /, { icon: '🛡', cls: '', ms: 1000 }],
  [/ gets | heals /, { icon: '✦', cls: 'pb-beat-res', ms: 1000 }],
  [/discard|returns to|bottom of its owner's deck/, { icon: '🗑', cls: 'pb-beat-out', ms: 1100 }],
  [/ reveals | looks at | names /, { icon: '👁', cls: 'pb-beat-info', ms: 1300 }],
  [/ resources | as a resource| readies /, { icon: '⬢', cls: '', ms: 800 }],
  [/ draws? /, { icon: '🂠', cls: '', ms: 700 }],
  [/ passes$/, { icon: '…', cls: '', ms: 500 }],
];
/** Base damage and healing float from the base; a unit's damage from the unit. */
function pbMoves(line) {
  let m = /^(.+?)'s base takes (\d+) damage/.exec(line);
  if (m) return [{ who: m[1], n: -Number(m[2]) }];
  m = /^(.+?)'s base heals (\d+)/.exec(line);
  if (m) return [{ who: m[1], n: Number(m[2]) }];
  m = /^(.+?) takes (\d+) damage/.exec(line);
  if (m) return [{ who: m[1], n: -Number(m[2]) }];
  return [];
}
let lastCtx = null;
const playback = createPlayback({
  names: cardNames(Object.entries(CARDS).filter(([, d]) => d.t !== 'token' || d.n).map(([id, d]) => [d.n, id])),
  kinds: PB_KINDS, moves: pbMoves, unit: ' ♥', prefix: 'pb', side: '.sw-side',
  pool: s => `.sw-side[data-seat="${s}"] .sw-base`,
  face: id => cardHtml(null, { u: -1, id }), esc,
  color: s => (lastCtx ? lastCtx.color(s) : ''),
});

/** Twin Suns counters (CR 12.5): what each one does, for the help text and the buttons. */
const COUNTER_HELP = {
  init: 'The initiative counter: its holder acts first next round and is first in the regroup phase. Taking it is your action, and you pass for the rest of the phase.',
  blast: 'The blast counter: taking it deals 1 damage to each opponent\'s base. You then pass for the rest of the phase; it goes back to the middle at the start of the regroup phase.',
  plan: 'The plan counter: taking it draws a card, then you put a card from your hand on the bottom of your deck. You then pass for the rest of the phase; it goes back to the middle at the start of the regroup phase.',
};
const COUNTER_NAME = { init: '◆ Initiative', blast: '✸ Blast', plan: '✎ Plan' };
/** The counters still in the middle this round (Twin Suns): a player takes one as their action, once a round. */
function countersHtml(g) {
  if (!g.ts) return '';
  const free = [...(g.claimed ? [] : ['init']), ...(g.blast >= 0 ? [] : ['blast']), ...(g.plan >= 0 ? [] : ['plan'])];
  return `<div class="sw-counters" ${helpData('Twin Suns counters: on your turn you may take one that is still in the middle instead of acting; you then pass for the rest of the phase. You may pass only when none is left.')}>Counters in the middle: ${free.length ? free.map(k => `<span class="sw-chip" ${helpData(COUNTER_HELP[k])}>${COUNTER_NAME[k]}</span>`).join(' ') : '<span class="sw-muted">none</span>'}</div>`;
}

const backHtml = (n, label) => `<div class="sw-card sw-back" title="${esc(label)}"><div class="sw-backn">${n}</div></div>`;

// ---------- the board ----------
/** What a tap on each card does now: Map uid → { cls, tip, fn }; and 'b0'/'b1' for the bases. */
function litMap(st, ctx) {
  const g = st.g, lit = new Map();
  if (playback.playing()) return lit;
  const send = a => () => { sel = -1; ctx.send(a); };
  const q = g.ask;
  if (q) {
    if (!ctx.canAct || q.seat !== ctx.seat) return lit;
    for (const o of q.opts) {
      const m = /^c(\d+)$/.exec(o.v);
      if (m) lit.set(Number(m[1]), { cls: 'sw-can', tip: o.label, fn: send({ t: 'ans', v: o.v }) });
      else if (o.v === 'base') lit.set(`b${1 - q.seat}`, { cls: 'sw-can sw-foe', tip: o.label, fn: send({ t: 'ans', v: o.v }) });
      else if (/^b\d$/.test(o.v)) lit.set(o.v, { cls: 'sw-can', tip: o.label, fn: send({ t: 'ans', v: o.v }) });
    }
    return lit;
  }
  if (!ctx.canAct) return lit;
  const legal = ctx.legal || [];
  if (g.step === 'res' || g.step === 'rres') {
    for (const a of legal) if (a.card !== undefined) lit.set(a.card, { cls: 'sw-can', tip: 'Put this card into play as a resource', fn: send(a) });
    return lit;
  }
  if (g.step !== 'act') return lit;
  if (sel >= 0) {
    const atk = legal.filter(a => a.t === 'attack' && a.unit === sel);
    const up = legal.filter(a => a.t === 'play' && a.card === sel && a.to !== undefined);
    for (const a of atk) lit.set(a.target === 'base' ? `b${1 - ctx.seat}` : /^b\d$/.test(a.target) ? a.target : Number(a.target), { cls: 'sw-can sw-foe', tip: `${nameOf(st, sel)} attacks this`, fn: send(a) });
    for (const a of up) lit.set(a.to, { cls: 'sw-can', tip: a.pilot ? `Play ${nameOf(st, sel)} as a Pilot on this Vehicle` : `Attach ${nameOf(st, sel)} here`, fn: send(a) });
    lit.set(sel, { cls: 'sw-sel', tip: 'Chosen: tap again to choose something else', fn: () => { sel = -1; ctx.redraw(); } });
    if (atk.length || up.length) return lit;
    sel = -1; lit.clear();
  }
  for (const a of legal) {
    if (a.t === 'play' && a.alt === undefined && !a.smug && zoneOf(st, a.card) === 'hand') {
      const pilot = data(st, a.card).t === 'unit' && legal.some(x => x.t === 'play' && x.card === a.card && x.pilot);   // Piloting: as a unit, or a Pilot on a Vehicle
      if (a.to !== undefined || pilot) lit.set(a.card, { cls: 'sw-can', tip: pilot ? `Play ${nameOf(st, a.card)}: as a unit (button) or as a Pilot (then choose the Vehicle)` : `Play ${nameOf(st, a.card)}: then choose the unit it attaches to`, fn: () => { sel = a.card; ctx.redraw(); } });
      else lit.set(a.card, { cls: 'sw-can', tip: `Play ${nameOf(st, a.card)}`, fn: send(a) });
    } else if (a.t === 'attack' && !lit.has(a.unit)) lit.set(a.unit, { cls: 'sw-can', tip: `Attack with ${nameOf(st, a.unit)}: then choose what it attacks`, fn: () => { sel = a.unit; ctx.redraw(); } });
  }
  return lit;
}
function zoneCard(st, u, lit, extra = '') {
  const l = lit.get(u);
  return cardHtml(st, { u, cls: `${l ? l.cls : ''} ${extra}`, attrs: l ? `${on(l.fn)} data-tip="${esc(l.tip)}" aria-label="${esc(`${nameOf(st, u)}: ${l.tip}`)}"` : '' });
}
/** The other seat's hand: backs, but cards you have seen there (a look at the hand, a unit returned to it) stay face up while they stay. */
function oppHand(st, g, ctx, p, z, lit) {
  const seen = ctx.seat >= 0 ? knownAt(g, ctx.seat, `hand:${p}`).filter(u => z.hand.includes(u)) : [];
  const rest = z.hand.length - seen.length;
  const backs = rest ? backHtml(rest, `${ctx.name(p)} holds ${z.hand.length} cards${seen.length ? `; you know ${seen.length} of them` : ''}`) : '';
  return `<div class="sw-row sw-hand sw-hidden">${seen.map(u => zoneCard(st, u, lit)).join('')}${backs}</div>`;
}
function side(st, ctx, p, lit, me) {
  const g = st.g, z = g.P[p];
  const name = esc(ctx.name(p));
  const base = z.base, bl = lit.get(`b${p}`);
  if (isOut(st, p)) return `<section class="sw-side sw-opp sw-out" data-seat="${p}" style="--seat:${ctx.color(p)}"><div class="sw-row sw-command"><div class="sw-who" style="--seat:${ctx.color(p)}">${name} <span class="sw-chip" ${helpData('This player\'s base was destroyed: they are out of the game, and their cards left play.')}>eliminated</span></div></div></section>`;
  const init = g.init === p ? `<span class="sw-init" ${helpData('The initiative counter: this player acts first in the action phase and chooses first in the regroup phase. Taking it is an action: you then pass for the rest of the phase.')}>◆ Initiative</span>` : '';
  // Twin Suns (CR 12.5): who took the blast and plan counters this round
  const blast = g.ts && g.blast === p ? `<span class="sw-init sw-ctr" ${helpData(COUNTER_HELP.blast)}>✸ Blast</span>` : '';
  const plan = g.ts && g.plan === p ? `<span class="sw-init sw-ctr" ${helpData(COUNTER_HELP.plan)}>✎ Plan</span>` : '';
  const passed = g.phase === 'action' && g.passed[p] ? '<span class="sw-chip">passed</span>' : '';
  const force = g.force && g.force[p] ? `<span class="sw-init sw-force" ${helpData('The Force is with this player: their Force token. Cards that say "use the Force" spend it; "the Force is with you" gives it back (one at most).')}>✦ The Force</span>` : '';
  const res = `<span class="sw-chip" ${helpData('Resources: each card in play here pays 1 when exhausted. They ready in the regroup phase.')}>⬢ ${readyRes(st, p).length}/${z.res.length} ready</span>`;
  const cr = g.cr && g.cr[p] ? `<span class="sw-chip sw-credit" ${helpData('Credit tokens: while paying resources, this player may defeat one to pay 1 less.')}>¢ ${g.cr[p]} Credit${g.cr[p] === 1 ? '' : 's'}</span>` : '';
  const counts = `<span class="sw-chip" ${helpData('Cards in hand')}>✋ ${z.hand.length}</span><span class="sw-chip" ${helpData('Cards left in the deck: drawing from an empty deck deals 3 damage to your base instead.')}>🂠 ${z.deck.length}</span><span class="sw-chip" ${helpData(`Discard pile: ${z.disc.map(u => esc(nameOf(st, u))).join(', ') || 'empty'}`)}>🗑 ${z.disc.length}</span>`;
  // one leader, or two in Twin Suns (CR 12.3): each in the base zone, or a note that it is deployed
  const leadOf = (home, ldr) => (home !== undefined ? zoneCard(st, home, lit) : `<div class="sw-card sw-wide sw-gone" ${helpData(cardInfo(st, idOf(st, ldr), ldr))}><div class="sw-name">${esc(nameOf(st, ldr))}</div><div class="sw-muted">deployed</div></div>`);
  const lead = leadOf(z.lead, z.ldr) + (z.ldr2 !== undefined ? leadOf(z.lead2, z.ldr2) : '');
  const baseCard = cardHtml(st, { u: base, cls: `sw-base ${bl ? bl.cls : ''}`, attrs: bl ? `${on(bl.fn)} data-tip="${esc(bl.tip)}"` : '' });
  const row = `<div class="sw-row sw-command"><div class="sw-who" style="--seat:${ctx.color(p)}">${name} ${init} ${blast} ${plan} ${force} ${passed}<div class="sw-chips">${res}${cr}${counts}</div><div class="sw-baseleft" ${helpData(g.P.length > 2 ? 'The base\'s HP left: at 0 its player is eliminated, and the game ends with that phase.' : 'The base\'s HP left: at 0 its player loses.')}>♥ ${baseLeft(st, p)} / ${baseHp(st, p)}</div></div>${lead}${baseCard}</div>`;
  const arena = k => `<div class="sw-arena sw-${k}"><div class="sw-arena-label">${k === 'space' ? 'Space' : 'Ground'}</div>${z[k].map(u => zoneCard(st, u, lit)).join('') || '<div class="sw-empty"></div>'}</div>`;
  const arenas = `<div class="sw-row sw-arenas">${arena('space')}${arena('ground')}</div>`;
  const hand = me ? `<div class="sw-row sw-hand">${z.hand.map(u => zoneCard(st, u, lit)).join('') || '<span class="sw-muted">No cards in hand</span>'}</div>`
    : oppHand(st, g, ctx, p, z, lit);
  return `<section class="sw-side ${me ? 'sw-me' : 'sw-opp'}" data-seat="${p}" style="--seat:${ctx.color(p)}">${me ? arenas + row + hand : hand + row + arenas}</section>`;
}
/** Cards a question offers that are not on the board (a search, a discard pile, a hand you look at). */
function offBoard(st, ctx, lit) {
  const q = st.g.ask;
  if (!q || !ctx.canAct || q.seat !== ctx.seat) return '';
  const g = st.g;
  const onBoard = u => isUnit(st, u) || ['lead', 'base'].includes(zoneOf(st, u)) || g.P[ctx.seat].hand.includes(u);
  const cs = q.opts.map(o => /^c(\d+)$/.exec(o.v)).filter(Boolean).map(m => Number(m[1])).filter(u => !onBoard(u));
  if (!cs.length) return '';
  return `<div class="sw-row sw-picks">${cs.map(u => cardHtml(st, { u: -1, id: idOf(st, u), cls: 'sw-can', attrs: `${on(lit.get(u).fn)} data-tip="${esc(lit.get(u).tip)}"` })).join('')}</div>`;
}
function lastHtml(st) {
  // What happened since the last time you could act: the latest lines of the log, on the table
  const log = st.log || [];
  const lines = log.slice(-4);
  return lines.length ? `<div class="sw-last" aria-live="polite">${lines.map(l => `<div>${esc(l)}</div>`).join('')}</div>` : '';
}
function render(st, ctx) {
  acts = [];
  const g = st.g;
  if (!g || !g.P) { ctx.el.innerHTML = '<div class="sw"></div>'; return; }
  lastCtx = ctx;
  playback.feed(st, ctx, () => ctx.redraw());
  const me = ctx.seat >= 0 ? ctx.seat : 0;
  if (g.P[me].base === undefined) {   // no decks on the table yet
    renderPre(st, ctx);
    ctx.el.onclick = e => { const el = e.target.closest('[data-a]'); if (el && ctx.el.contains(el)) { e.stopPropagation(); acts[+el.dataset.a]?.(el); } };
    return;
  }
  const lit = litMap(st, ctx);
  const q = g.ask;
  // While what just happened plays, nothing is asked: the board only shows
  const mine = q && ctx.canAct && q.seat === ctx.seat && !playback.playing();
  // the other players, clockwise from you (the next player nearest your side), then the middle, then you
  const others = [];
  for (let k = g.P.length - 1; k >= 1; k--) others.push((me + k) % g.P.length);
  let h = others.map(p => side(st, ctx, p, lit, false)).join('');
  h += `<div class="sw-mid">${countersHtml(g)}${lastHtml(st)}</div>`;
  h += side(st, ctx, me, lit, ctx.seat >= 0);
  if (mine) h += `<div class="sw-prompt">${esc(q.prompt || 'Your decision')}</div>${offBoard(st, ctx, lit)}`;
  else if (ctx.canAct && g.step === 'act' && !playback.playing()) h += `<div class="sw-prompt">${sel >= 0 ? (data(st, sel).t === 'upgrade' ? `Choose the unit ${esc(nameOf(st, sel))} attaches to` : zoneOf(st, sel) === 'hand' ? `Choose the Vehicle ${esc(nameOf(st, sel))} pilots, or play it as a unit` : `Choose what ${esc(nameOf(st, sel))} attacks`) : 'Your action: play a lit card, attack with a lit unit, or use a button'}</div>`;
  ctx.el.innerHTML = `<div class="sw">${h}</div>`;
  ctx.el.onclick = e => {
    const el = e.target.closest('[data-a]');
    if (!el || !ctx.el.contains(el)) return;
    e.stopPropagation();
    const fn = acts[+el.dataset.a];
    if (fn) fn(el);
  };
  playback.light();
}

// ---------- before a game: draft, sealed, deck building and the Trilogy's choices (formats.js) ----------
/** A grid of cards by id; o.on marks the ones in the deck. */
const grid = (st, items) => `<div class="sw-row sw-picks">${items.map(o => cardHtml(st, { u: -1, id: o.id, cls: o.cls || '', attrs: o.attrs || '' })).join('')}</div>`;
const inOrder = list => list.slice().sort((a, b) => (CARDS[a.id].asp.join() || 'z').localeCompare(CARDS[b.id].asp.join() || 'z') || (CARDS[a.id].cost || 0) - (CARDS[b.id].cost || 0) || CARDS[a.id].n.localeCompare(CARDS[b.id].n));
function renderPre(st, ctx) {
  const g = st.g, q = g.ask, seat = ctx.seat;
  const mine = q && ctx.canAct && q.seat === seat;
  let h = `<div class="sw-prompt">${esc(mine ? q.prompt : !q ? 'Getting ready' : q.seat === ctx.seat ? 'Your choice is next' : `${ctx.name(q.seat)} is choosing`)}</div>${lastHtml(st)}`;
  if (mine) {
    const offered = q.opts.filter(o => o.id && g.pre).map(o => ({ id: o.id, cls: o.on ? 'sw-sel' : 'sw-can', attrs: `${on(() => ctx.send({ t: 'ans', v: o.v }))} aria-pressed="${!!o.on}" aria-label="${esc(o.label)}"` }));
    if (offered.length) h += grid(st, q.hint === 'build' ? inOrder(offered) : offered);
  }
  const pool = g.pre && seat >= 0 && g.pre.pools && g.pre.pools[seat];
  if (pool && !(mine && q.hint === 'build') && pool.leaders.length + pool.cards.length) {
    h += `<h3>Your picks: ${pool.leaders.length} leaders, ${pool.cards.length} cards</h3>${grid(st, [...pool.leaders.map(id => ({ id })), ...inOrder(pool.cards.map(id => ({ id })))])}`;
  }
  ctx.el.innerHTML = `<div class="sw">${h}</div>`;
}

// ---------- buttons ----------
function controls(st, ctx) {
  const g = st.g;
  if (!g) return [];
  if (playback.playing()) return [{ label: 'Skip ▶▶', quiet: true, whileSettling: true, title: 'Skip the replay of what just happened', onClick: () => playback.skip() }];
  if (!ctx.canAct) return [];
  const q = g.ask;
  if (q) {
    if (q.seat !== ctx.seat) return [];
    return q.opts.filter(o => !(g.pre && o.id) && !/^c\d+$/.test(o.v) && o.v !== 'base' && !/^b\d$/.test(o.v)).map(o => ({ label: o.label, action: { t: 'ans', v: o.v }, cls: o.v === 'none' || o.v === 'n' ? undefined : 'sw-btn-go' }));
  }
  const legal = ctx.legal || [];
  if (g.step === 'between') return legal.map(a => ({ label: a.d === undefined ? 'Play the game again' : `Next game: play ${deckName(g.tri.decks[ctx.seat][a.d])}`, action: a, cls: 'sw-btn-go' }));
  if (g.step === 'mull') return [{ label: 'Keep this hand', action: { t: 'mull', yes: false } }, { label: 'Mulligan (shuffle and draw 6)', action: { t: 'mull', yes: true } }];
  if (g.step === 'rres') return [{ label: 'Resource nothing', action: { t: 'res' } }];
  if (g.step !== 'act') return [];
  const out = [];
  if (sel >= 0) {
    const asUnit = legal.find(x => x.t === 'play' && x.card === sel && x.to === undefined && x.alt === undefined && !x.smug);
    if (asUnit && legal.some(x => x.t === 'play' && x.card === sel && x.pilot)) out.push({ label: `Play ${nameOf(st, sel)} as a unit`, action: asUnit, cls: 'sw-btn-go' });
    out.push({ label: 'Cancel', onClick: c => { sel = -1; c.redraw(); } });
  }
  for (const a of legal.filter(x => x.t === 'play' && x.alt !== undefined)) out.push({ label: `Play ${nameOf(st, a.card)} by discarding ${nameOf(st, a.alt)}`, action: a });
  // Smuggle (a resource played for its smuggle cost) and cards played from the discard pile: buttons, one per host for an upgrade
  for (const a of legal.filter(x => x.t === 'play' && (x.smug || zoneOf(st, x.card) !== 'hand'))) out.push({ label: `${a.smug ? 'Smuggle' : ownerOf(st, a.card) === a.seat ? 'Play from your discard pile:' : 'Play from their discard pile:'} ${nameOf(st, a.card)}${a.to !== undefined ? ` onto ${nameOf(st, a.to)}` : ''}${a.smug > 1 ? ' (its gained Smuggle)' : ''}`, action: a, cls: 'sw-btn-act' });
  const abil = legal.filter(a => a.t === 'ability');
  if (abil.length) {
    const named = listAbilities(st, ctx.seat);
    for (const a of abil) { const n = named.find(x => x.id === a.id); out.push({ label: n ? (n.deploy ? n.label : `${nameOf(st, n.u)}: ${n.label}`) : 'Use an ability', action: a, cls: 'sw-btn-act' }); }
  }
  if (legal.some(a => a.t === 'init')) out.push({ label: 'Take the initiative (and pass)', action: { t: 'init' }, title: 'You act first next round; you pass for the rest of this phase' });
  // Twin Suns: take one of the counters left in the middle (and pass for the rest of the phase)
  const CTR_LABEL = { init: 'Take the initiative counter', blast: 'Take the blast counter (1 damage to each opponent\'s base)', plan: 'Take the plan counter (draw 1, then 1 to the bottom of your deck)' };
  for (const a of legal.filter(x => x.t === 'counter')) out.push({ label: CTR_LABEL[a.c], action: { t: 'counter', c: a.c }, title: COUNTER_HELP[a.c] });
  // Twin Suns: no pass while a counter is left (CR 12.6.1A)
  if (legal.some(a => a.t === 'pass')) out.push({ label: 'Pass', action: { t: 'pass' } });
  return out;
}

// ---------- side panel, seat lines, status ----------
/** Side-panel lines: a paragraph or list item over 160 characters breaks at its punctuation. */
function shortLines(html) {
  const len = t => t.replace(/<[^>]*>/g, '').replace(/&[^;]+;/g, '.').replace(/\s+/g, ' ').trim().length;
  const split = body => {
    if (len(body) <= 160) return body;
    const bits = body.split(/(?<=[.;:!?])\s+(?![^<>]*>)/).flatMap(b => (len(b) > 160 ? b.split(/(?<=[,)])\s+(?![^<>]*>)/) : [b]));
    const lines = [];
    for (const b of bits) {
      const last = lines.length - 1;
      if (last >= 0 && len(`${lines[last]} ${b}`) <= 160) lines[last] += ` ${b}`;
      else lines.push(b);
    }
    return lines.join('<br>');
  };
  return html.replace(/(<(?:p|li)\b[^>]*>)((?:(?!<\/?(?:p|li|ul|ol)\b)[\s\S])*)/g, (m, open, body) => open + split(body));
}

function panel() {
  return shortLines(`<div class="bt-teach"><p><b>Goal:</b> deal damage to your opponent's <b>base</b> equal to its HP (three or four players: see below).</p>
<p><b>Your turn:</b> play a card, attack, use an action ability, take the initiative or pass.</p></div>
<h3>A round</h3><ol class="sw-rules">
<li><b>Action phase</b>: starting with the player who has the initiative, players take turns doing one thing: <b>play a card</b> (pay its cost by exhausting resources; +2 for each aspect icon your leader and base do not cover), <b>attack</b> with a ready unit (an enemy unit in the same arena, or the base), use an <b>action ability</b> (your leader's, a unit's, an epic action), <b>take the initiative</b> (then you pass for the rest of the phase), or <b>pass</b>. Two passes in a row end the phase.</li>
<li><b>Regroup phase</b>: each player draws 2 cards, may put 1 card from hand into play as a resource, and readies everything.</li></ol>
<p>Units deal and take combat damage at the same time; a unit with no HP left is defeated. Your leader deploys as a unit once you control the resources its epic action names.</p>
<h3>Three or four players</h3><ul class="sw-rules">
<li>Turns go clockwise from the player with the initiative; the action phase ends once every player has passed in a row. You may attack any opponent's units or base; a Sentinel only guards its own player. A card that says "an opponent" asks you which; "each opponent" means all of them.</li>
<li>A player whose base reaches 0 HP is <b>eliminated</b>: their cards leave play. The game ends when that phase ends, and the player with the most HP left on their base wins (tied players share the win).</li>
<li><b>Twin Suns</b> (the Format option): each deck has <b>two leaders</b> (not Heroism and Villainy together; both give their aspects; each deploys on its own) and 80 different cards. Instead of taking the initiative, take one of three <b>counters</b>, once a round: the <b>initiative</b>, the <b>blast</b> (1 damage to each opponent's base) or the <b>plan</b> (draw 1, then put 1 card from your hand on the bottom of your deck). After taking one you pass for the rest of the phase, and you may pass only when no counter is left. Blast and plan go back to the middle at the start of each regroup phase. Eliminating a player heals 5 damage from your base.</li></ul>
<h3>Other formats</h3><ul class="sw-rules">
<li><b>Booster draft</b> (the Decks option): take one leader and pass the rest right, twice; then draft three packs of 14, passing left, right, left. Build one leader, one base (one you took, or any common base of the set) and at least 30 cards, any number of copies.</li>
<li><b>Sealed</b>: the same build from six packs of your own.</li>
<li><b>Trilogy</b> (two players, the Match option): three decks each, sharing no leader or base and holding at most three of a card between them. Each bans one opposing deck, then picks in secret. A winning deck is put aside; the first to two wins takes the match.</li></ul>
<h3>Keywords</h3><ul class="sw-rules">${Object.values(KW_HELP).map(t => `<li>${esc(t)}</li>`).join('')}</ul>`);
}
const seatInfo = (st, p) => { const g = st.g; if (!g || !g.P || !g.P[p]) return ''; if (g.P[p].base === undefined) return g.pre ? 'building a deck' : 'choosing'; if (isOut(st, p)) return 'eliminated'; return `♥ <b>${baseLeft(st, p)}</b> · ⬢ ${readyRes(st, p).length}/${g.P[p].res.length}${g.cr && g.cr[p] ? ` · ¢ ${g.cr[p]}` : ''} · ✋ ${g.P[p].hand.length}${g.init === p ? ' · ◆' : ''}${g.ts && g.blast === p ? ' · ✸' : ''}${g.ts && g.plan === p ? ' · ✎' : ''}`; };
function status(st, ctx) {
  const g = st.g;
  if (!g || g.phase === 'over') return '';
  const q = g.ask;
  if (q) return ctx.canAct && q.seat === ctx.seat ? (q.prompt || 'Your decision') : `${ctx.name(q.seat)} is deciding`;
  if (g.step === 'between') return `${ctx.name(g.tri.next)} ${g.tri.drawn ? 'starts the drawn game again' : 'chooses a deck for the next game'} (${g.tri.wins[0]}–${g.tri.wins[1]})`;
  if (g.step === 'mull') return `${ctx.name(g.mull)}: keep this hand or mulligan?`;
  if (g.step === 'res') return 'Each player puts 2 cards from hand into play as resources';
  if (g.step === 'rres') return `${ctx.name(g.rseat)} may put a card into play as a resource`;
  return '';
}
const PHASES = { setup: 'Setup', action: 'Action phase', regroup: 'Regroup phase', over: 'Game over' };

// ---------- saved decks (on the account), built in the shared deck builder (deck-adapter.js) ----------
export const loadDecks = () => adapter.saved.list();
/** Saved decks that can be played become lobby tiles for each seat, before "random": Premier decks on the deck rows, Twin Suns decks (two leaders) on the ts rows. */
export function addSavedDecks(game = rules) {
  const saved = loadDecks();
  const ready = saved.filter(v => !deckProblems(decodeDeck(v)).length);
  const readyPremier = ready.filter(v => !deckProblems(decodeDeck(v), { format: 'premier' }).length);
  const readyTs = saved.filter(v => !deckProblems(decodeDeck(v), { format: 'twinSuns' }).length);
  game.options.forEach(o => {
    const m = /^(deck|pdeck|ts)(\d)$/.exec(o.key);
    if (!m || !o.choices) return;
    const seat = Number(m[2]) + 1, ts = m[1] === 'ts';
    const at = o.choices.findIndex(c => c.value === 'random');
    const tiles = (ts ? readyTs : m[1] === 'pdeck' ? readyPremier : ready).filter(v => !o.choices.some(c => c.value === v)).map(v => {
      const d = decodeDeck(v); const n = Object.values(d.deck).reduce((a, b) => a + b, 0);
      const leaders = [d.leader, d.leader2].filter(Boolean).map(x => CARDS[x].n).join(' and ');
      return { value: v, title: `Seat ${seat}: ${d.name}`, detail: `Your deck: ${leaders} and ${CARDS[d.base].n}, ${n} cards.${ts ? '' : readyPremier.includes(v) ? ' Premier-legal.' : ' Eternal only.'}`, icon: '🗂️', hint: `Your saved deck: ${leaders}, ${CARDS[d.base].n}, ${n} cards.` };
    });
    o.choices.splice(at < 0 ? o.choices.length : at, 0, ...tiles);
  });
}
/** The "Build a deck" button of the page. Closing the builder after a save or a delete loads the page again: the lobby's tiles are made once. */
function buildButton() {
  const b = document.getElementById('sw-build');
  if (!b) return;
  let stale = false;
  b.addEventListener('click', () => openBuilder(adapter, { onChange: () => { stale = true; }, onClosed: () => { if (stale) location.reload(); } }));
}

// ---------- the <!?> corner tag ----------
const guess = typeof document !== 'undefined' && document.getElementById('guesses');
if (guess) guess.querySelector('ul').innerHTML = GUESSES.map(gs => `<li><b>${esc(gs.what)}</b>: ${esc(gs.why)}. <i>Look up:</i> ${esc(gs.lookUp)}${(gs.cards || []).length ? ` (${gs.cards.map(k => `<a href="${dbUrl(k)}" target="_blank" rel="noopener">${esc(CARDS[k] ? CARDS[k].n : k)}</a>`).join(', ')})` : ''}.</li>`).join('');

const config = {
  rules,
  roomRoot: 'games/starWarsUnlimited/rooms',
  render,
  controls,
  panel,
  seatInfo,
  status,
  secrets,
  hidden: true,
  botLevels: ['easy', 'medium'],
  hideWhilePlaying: '#about',
  fitCards: 0.6,
  controlsUnder: '.sw-me',
  grow: 3,
  steadyFit: true,
  turnLabel: st => (st.g?.pre ? (st.g.pre.mode === 'draft' ? 'Booster draft' : 'Sealed') : st.g?.tri && !st.g.tri.game ? 'Trilogy' : st.g ? `Round ${st.g.round} · ${PHASES[st.g.phase] || st.g.phase}` : ''),
  settling: () => playback.playing(),   // your turn is not announced until the replay of the last moves is over
  botDelay: () => Math.min(12000, Math.max(700, playback.remaining() + 300)),
  // the six aspect colours are the cards' own, so no seat takes them (../common/docs/player-colors.md)
  colors: { mode: 'reserve', reserve: ['Blue', 'Green', 'Red', 'Yellow', 'White', 'Black'] },
};

if (typeof document !== 'undefined') {
  addSavedDecks();
  buildButton();
  import('../common/board/table.js?v=20261228').then(m => m.mountTable(config));
}
export { config, newPh, legalCheck };
