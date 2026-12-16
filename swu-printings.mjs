/**
 * swu-printings.mjs — writes printings.js: every other printing SWU-DB lists (Hyperspace, Showcase and foil variants of
 * the main sets, and every promo set: OP, prerelease, judge, convention, Store Showdown, gift box…) mapped to the card
 * this version keeps. A deck exported from SWU-DB may cite any printing (SOROP_007, SOR_270); the import reads it as
 * the card it reprints. Run it with `npm run printings` after `npm run data`. Sets come from https://api.swu-db.com/sets,
 * cards from https://api.swu-db.com/cards/<set>.
 */
import { writeFileSync } from 'node:fs';
import { CARDS } from './cards-data.js';

const UA = 'starWarsUnlimited/0.1 (https://gmc14.com/games/starWarsUnlimited/)';
const getJson = async (url, tries = 4) => {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    await new Promise(r => setTimeout(r, 250));
    return await res.json();
  } catch (e) {
    if (tries <= 1) throw e;
    await new Promise(r => setTimeout(r, 3000));
    return getJson(url, tries - 1);
  }
};
// a card is the same card when its name, subtitle and type match (case and punctuation aside, and a trailing
// plural s: the 2025 promo lists Darth Revan's Lightsabers as "Darth Revan's Lightsaber")
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const key = (n, sub, t) => `${norm(n).replace(/s$/, '')}|${norm(sub)}|${norm(t)}`;
const pad = id => String(id || '').toUpperCase().replace(/^([A-Z0-9]+?)_0*(\d+)([A-Z]?)$/, (m, s, n, f) => `${s}_${n.padStart(3, '0')}${f}`);

const kept = new Map(), byName = new Map();
for (const [id, c] of Object.entries(CARDS)) {
  const k = key(c.n, c.sub, c.t); if (!kept.has(k)) kept.set(k, id);
  const n = key(c.n, c.sub, ''); if (!byName.has(n)) byName.set(n, id);
}

const sets = await getJson('https://api.swu-db.com/sets');
const out = {}; const unmatched = [];
for (const s of sets) {
  const j = await getJson(`https://api.swu-db.com/cards/${s.setId.toLowerCase()}`);
  for (const c of j.data || []) {
    const id = pad(`${c.Set}_${c.Number}`);
    // a foil is its number with an F (SOR_059F): the import drops the F, so foils need no entry; tokens are not in decks
    if (CARDS[id] || /F$/.test(id) || /Token/.test(c.Type)) continue;
    // by name and subtitle when the type differs (SWU-DB lists SOR_477, Snapshot Reflexes, an upgrade, as an Event)
    const to = kept.get(key(c.Name, c.Subtitle, c.Type)) || byName.get(key(c.Name, c.Subtitle, ''));
    if (to) out[id] = to; else unmatched.push(`${id} ${c.Name}${c.Subtitle ? ' — ' + c.Subtitle : ''} (${c.Type})`);
  }
}
const ids = Object.keys(out).sort();
writeFileSync(new URL('./printings.js', import.meta.url),
  `/** printings.js — written by swu-printings.mjs (npm run printings); do not edit by hand. Every other printing SWU-DB lists → the card this version keeps. */\nexport const PRINTINGS = {\n${ids.map(i => `${JSON.stringify(i)}:${JSON.stringify(out[i])}`).join(',\n')}\n};\n`);
console.log(`${ids.length} printings from ${sets.length} sets`);
if (unmatched.length) { console.log(`${unmatched.length} not matched:\n  ${unmatched.join('\n  ')}`); process.exitCode = 1; }
