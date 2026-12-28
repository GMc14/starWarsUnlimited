/**
 * safety-test.js — the safety net (../common/cards/lcg/safety.js, guards.js): whole games in which one in RATE of all
 * card functions throws. Each must go on (to its end, or 500 moves), no error out, never waiting for nobody, and
 * replay to the same state. Run: node safety-test.js [kind of table …] (all, in parallel)
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TABLES = {
  duel: { n: 2, options: {}, games: 4 },
  three: { n: 3, options: { format: 'premier' }, games: 2 },
  twinSuns: { n: 4, options: { format: 'twinSuns' }, games: 2 },
};
const which = process.argv.slice(2);
if (!which.length) {
  const codes = await Promise.all(Object.keys(TABLES).map(k => new Promise(done => spawn(process.execPath, [fileURLToPath(import.meta.url), k], { stdio: 'inherit' }).on('close', done))));
  process.exit(codes.some(Boolean) ? 1 : 0);
}

// the faults go in under the guards: each card as it registers, before rules.js guards them all
const { REG, DELAYED, GRANTS } = await import('./core.js');
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h ^ (h >>> 13)) >>> 0; };
const RATE = 6;
let on = false, salt = 0;
// half of them throw at once, half after doing their work (so a half-changed state must be taken back); an ability a card
// gives (a function, or a list of { run, … }) may be broken too
const broken = (fn, key) => (...args) => {
  const bad = on && hash(`${key}/${salt}`) % RATE === 0;
  if (bad && hash(key) % 2) throw new Error(`injected: ${key}`);
  const r = fn(...args);
  if (bad) throw new Error(`injected: ${key}`);
  return !on ? r : typeof r === 'function' ? broken(r, `${key}>`) : key.endsWith('.giveAction') && r ? r.map((e, i) => breakAll({ ...e }, `${key}.${i}`)) : r;
};
const breakAll = (o, key) => { for (const [k, v] of Object.entries(o)) if (typeof v === 'function') o[k] = broken(v, `${key}.${k}`); else if (v && typeof v === 'object') breakAll(v, `${key}.${k}`); return o; };
for (const [name, table] of Object.entries({ abil: REG.abil, delayed: REG.delayed, DELAYED, GRANTS })) {
  // a new entry's assignment reaches the prototype's setter
  Object.setPrototypeOf(table, new Proxy({}, { set(_, id, v, self) { const value = breakAll({ v }, `${name}.${id}`).v; return Reflect.defineProperty(self, id, { value, writable: true, enumerable: true, configurable: true }); } }));
}
const { default: rules } = await import('./rules.js');
const { SAMPLE_KEYS, TS_SAMPLE_KEYS } = await import('./data.js');

const { safety } = await import('../common/cards/lcg/safety.js?v=20261228');
const { newMatch, apply, botAction, replay, toMove, legalActions } = await import('../common/board/engine.js');
assert.equal(safety.strict, true, 'in Node an error comes out unless a test asks otherwise');
safety.strict = false;
console.error = () => {};

for (const k of which) {
  const t = TABLES[k], how = {};
  let moves = 0;
  for (let g = 0; g < t.games; g++) {
    salt = g;
    const options = { ...t.options };
    for (let p = 0; p < t.n; p++) { options[`deck${p}`] = SAMPLE_KEYS[(g * 5 + p * 3) % SAMPLE_KEYS.length]; options[`ts${p}`] = TS_SAMPLE_KEYS[(g + p) % TS_SAMPLE_KEYS.length]; }
    const setup = { seats: Array.from({ length: t.n }, (_, i) => ({ name: 'ABCD'[i], isBot: true, level: 'easy' })), seed: 900 + g, options };
    on = true;
    const st = newMatch(rules, setup);
    while (!st.over && st.ply < 500) {
      const seat = toMove(rules, st)[0];
      assert.ok(seat !== undefined, `${k} ${g}: nobody to move at ${st.ply}`);
      const a = botAction(rules, st, seat, () => {}) || legalActions(rules, st, seat)[0];
      const r = apply(rules, st, a);
      assert.ok(r.ok, `${k} ${g}, move ${st.ply}: ${r.error}`);
    }
    assert.ok(st.over || st.g.round >= 3, `${k} ${g}: too few rounds after ${st.ply} moves`);
    moves += st.ply;
    for (const l of st.log) { const m = typeof l === 'string' && l.startsWith('⚠') && /left out|switched off|taken back/.exec(l); if (m) how[m[0]] = (how[m[0]] || 0) + 1; }
    const again = replay(rules, setup, st.history.map(h => h.a));
    assert.deepEqual(JSON.parse(JSON.stringify({ ...again, faults: 0 })), JSON.parse(JSON.stringify({ ...st, faults: 0 })), `${k} ${g}: the replay differs`);
    on = false;
  }
  assert.ok(how['left out'] && how['switched off'], `${k}: faults were injected`);
  console.log(`✓ ${k}: ${t.games} games with broken cards play on and replay (${moves} moves; ${Object.entries(how).map(([a, b]) => `${b} ${a}`).join(', ')})`);
}

if (which.includes('duel')) {
  // a move nothing can carry out: taken back, not offered again until another is made
  const st = newMatch(rules, { seats: [{ name: 'A', isBot: true, level: 'easy' }, { name: 'B', isBot: true, level: 'easy' }], seed: 5, options: { deck0: 'luke', deck1: 'vader' } });
  const events = () => (st.g.ask || st.g.step !== 'act' ? [] : legalActions(rules, st, st.g.act).filter(a => a.t === 'play' && REG.abil[st.g.code[a.card]] && REG.abil[st.g.code[a.card]].event));
  while (!events().length) apply(rules, st, botAction(rules, st, toMove(rules, st)[0], () => {}));
  const [a] = events(), id = st.g.code[a.card], real = REG.abil[id], before = legalActions(rules, st, a.seat), res = JSON.stringify(st.g.P);
  REG.abil[id] = { ...real, event: () => { throw new Error('unguarded'); } };
  const r = apply(rules, st, a);
  REG.abil[id] = real;
  assert.ok(r.ok, r.error);
  const has = l => l.some(x => x.t === 'play' && x.card === a.card);
  assert.deepEqual([st.faults.at(-1).how, st.g.act, has(before), has(legalActions(rules, st, a.seat)), JSON.stringify(st.g.P) === res], ['refused', a.seat, true, false, true]);
  assert.ok(apply(rules, st, legalActions(rules, st, a.seat).at(-1)).ok);
  assert.equal(st.g.no, undefined);
  console.log('✓ a move that cannot be carried out is taken back');
}
