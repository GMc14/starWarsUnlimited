/**
 * render-test.js — draws the page (starWarsUnlimited.js render, controls, status, panel, seat lines) for every position
 * of bot games, for each seat and a spectator, with no browser: it must never throw, every button it offers must be a
 * legal action, every lit card must send a legal action, and a seat never sees the other's hand. Run: node render-test.js
 */
import game from './rules.js';
import { newMatch, apply, botAction, toMove, legalActions, check } from '../common/board/engine.js';
import { config, addSavedDecks } from './starWarsUnlimited.js';
import { encodeDeck, STARTERS, SAMPLE_KEYS, deckFor } from './data.js';
import { enter, nameOf } from './core.js';
import { see } from '../common/lib/known.js?v=20261208';

let failed = 0, positions = 0, taps = 0;
const fail = msg => { failed++; if (failed < 12) console.log('✗', msg); };

// A saved (imported) deck that can be played becomes a lobby tile for each seat, before "random"; a broken one does not
const built = encodeDeck({ name: 'Imported Luke', ...STARTERS.luke });
const builtTs = encodeDeck({ ...deckFor('tsHeroes'), name: 'Imported Twin Suns' });
globalThis.localStorage = { getItem: () => JSON.stringify([built, builtTs, 'deck~broken~SOR_005~SOR_029~SOR_046x3']), setItem: () => {} };
addSavedDecks(config.rules);
const tiles = config.rules.options.filter(o => /^deck\d$/.test(o.key)).map(o => o.choices.map(c => c.value));
const tsTiles = config.rules.options.filter(o => /^ts\d$/.test(o.key)).map(o => o.choices.map(c => c.value));
if (!tiles.every(t => t.includes(built) && !t.includes(builtTs) && t.indexOf(built) === t.indexOf('random') - 1 && !t.some(v => v.startsWith('deck~broken')))) fail('a saved deck that is ready is a lobby tile for each seat');
else if (tsTiles.length !== 4 || !tsTiles.every(t => t.includes(builtTs) && !t.includes(built))) fail('a saved two-leader deck is a Twin Suns tile for each seat, and only there');
else console.log('✓ an imported deck is a lobby tile for each seat, before the random deck (a two-leader one on the Twin Suns rows)');
for (const o of config.rules.options) for (const c of o.choices || []) if (!c.hint) fail(`lobby tile ${c.value} has no hint`);

// two-player games, then a 3-player and a 4-player Twin Suns game and a 3-player Premier game
const pairs = [['luke', 'vader'], ['sabine', 'tarkin'], ['boba', built], ['vader', 'sabine'],
  { n: 3, options: { format: 'twinSuns', ts0: 'tsHeroes', ts1: 'tsVillains', ts2: builtTs } },
  { n: 4, options: { format: 'twinSuns', ts0: 'tsBrothers', ts1: 'tsAggressive', ts2: 'random', ts3: 'tsImprovised' } },
  { n: 3, options: { format: 'premier', deck0: 'luke', deck1: 'vader', deck2: 'boba' } }];
let multi = 0;
for (const pr of pairs) {
  const [d0, d1] = Array.isArray(pr) ? pr : ['', ''];
  const n = Array.isArray(pr) ? 2 : pr.n;
  const seats = Array.from({ length: n }, (_, i) => ({ name: `B${i}`, isBot: true, level: i % 2 ? 'easy' : 'medium' }));
  const s = newMatch(game, { seats, seed: 40 + (Array.isArray(pr) ? d0.length : 7 * n), options: Array.isArray(pr) ? { deck0: d0, deck1: d1 } : pr.options });
  if (n > 2) multi++;
  let k = 0;
  while (k++ < (n > 2 ? 6000 : 3000)) {
    const movers = s.over ? [] : toMove(game, s);
    for (let seat = -1; seat < n; seat++) {
      const canAct = movers.includes(seat);
      const sent = [];
      const el = { innerHTML: '', onclick: null, contains: () => true };
      const ctx = { el, seat, canAct, legal: canAct ? legalActions(game, s, seat) : [], send: a => sent.push(a), redraw: () => {}, name: x => `B${x}`, color: () => '#888', flash: () => {} };
      try {
        config.render(s, ctx);
        if (!el.innerHTML.includes('sw-side')) fail(`no board drawn (ply ${s.ply})`);
        enter(s);
        // a seat sees its own hand by name, never the others'
        if (seat >= 0 && s.g.p.some((z, q) => q !== seat && !(s.g.out && s.g.out[q]) && z.hand.length) && !el.innerHTML.includes('sw-hand sw-hidden')) fail('the opponent\'s hand shows');
        if (seat >= 0 && n > 2) for (let q = 0; q < n; q++) if (q !== seat && !(s.g.out && s.g.out[q]) && !el.innerHTML.includes(`data-seat="${q}"`)) fail(`seat ${q} is not drawn for seat ${seat}`);
        if (s.g.ts && s.g.phase === 'action' && !el.innerHTML.includes('sw-counters')) fail('the Twin Suns counters are not shown');
        const ctrls = config.controls(s, ctx) || [];
        for (const c of ctrls) if (c.action && !c.disabled) { const e = check(game, s, { ...c.action, seat }); if (e !== null) fail(`button "${c.label}" is not legal at ply ${s.ply}: ${e}`); }
        // every lit card sends a legal action (or chooses a card first, which lights legal ones)
        const lit = [...el.innerHTML.matchAll(/data-a="(\d+)"/g)].length;
        if (canAct && lit && seat >= 0) {
          const before = sent.length;
          const fake = { target: { closest: () => ({ dataset: { a: '0' } }) }, stopPropagation: () => {} };
          el.onclick(fake);
          for (const a of sent.slice(before)) { taps++; const e = check(game, s, { ...a, seat }); if (e !== null) fail(`a lit card sends an illegal action at ply ${s.ply}: ${JSON.stringify(a)} ${e}`); }
          config.render(s, ctx);   // a choice made by the tap (an attacker) draws again
        }
        config.status(s, ctx); config.panel(s, ctx); config.seatInfo(s, 0); config.turnLabel(s);
        positions++;
      } catch (e) { fail(`render threw at ply ${s.ply} seat ${seat}: ${e.stack.split('\n').slice(0, 3).join(' | ')}`); }
    }
    if (s.over) break;
    apply(game, s, botAction(game, s, movers[0]));
  }
  if (!s.over) fail(`${n > 2 ? `${n}-player ${pr.options.format}` : `${d0} vs ${d1}`} did not finish`);
}
// Lasting peeks (common/lib/known.js): a card seat 0 has seen in seat 1's hand shows face up to seat 0 only, while it stays there
{
  const s = newMatch(game, { seats: [{ name: 'A' }, { name: 'B' }], seed: 9, options: { deck0: 'luke', deck1: 'vader' } });
  apply(game, s, { t: 'ans', seat: s.g.ask.seat, v: 'sme' });
  enter(s);
  const u = s.g.p[1].hand[0], name = nameOf(u);
  see(s.g, 0, u, 'hand:1');
  const draw = seat => { const el = { innerHTML: '', onclick: null, contains: () => true }; config.render(s, { el, seat, canAct: false, legal: [], send: () => {}, redraw: () => {}, name: x => `B${x}`, color: () => '#888', flash: () => {} }); return el.innerHTML; };
  const handRow = html => { const a = html.indexOf('sw-hand sw-hidden'); return a < 0 ? '' : html.slice(a, html.indexOf('sw-row sw-command', a)); };
  const shown = seat => handRow(draw(seat)).includes(`data-card="${s.g.c[u].id}"`);
  if (!shown(0)) fail('a peeked card does not show in the opponent\'s hand');
  else if (shown(-1)) fail('a spectator sees a card only seat 0 peeked at');
  else console.log(`✓ a card seen in the opponent's hand (${name}) shows face up to the seat that saw it, until it leaves`);
  s.g.p[1].hand.shift(); s.g.p[1].disc.push(u); s.g.c[u].z = 'disc';
  if (shown(0)) fail('a peeked card that left the hand still shows there');
}
// Hand secrets: each seat's secret panel lists its own hand only
{
  const { secrets } = await import('./rules.js');
  const s = newMatch(game, { seats: [{ name: 'A' }, { name: 'B' }], seed: 9, options: { deck0: 'luke', deck1: 'vader' } });
  apply(game, s, { t: 'ans', seat: s.g.ask.seat, v: 'sme' });
  enter(s);
  const mine = secrets(s, 0).Hand, theirs = s.g.p[1].hand.map(nameOf);
  if (mine.length !== 6 || JSON.stringify(mine) === JSON.stringify(theirs) && theirs.length) fail('secrets: a seat sees its own hand');
}
console.log(`${failed ? '✗' : '✓'} ${positions} positions drawn for every seat and a spectator (${multi} games of 3 or 4 players), ${taps} lit-card taps checked, ${SAMPLE_KEYS.length} decks`);
if (failed) process.exit(1);
