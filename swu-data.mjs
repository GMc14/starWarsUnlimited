/**
 * swu-data.mjs — writes the card data from SWU-DB's public API (https://api.swu-db.com), the Node counterpart of
 * agot-data.mjs. Run it with `npm run data`. It reads every set in PLAYABLE (https://api.swu-db.com/cards/search?q=set:<code>)
 * and writes:
 *   cards-data.js   SETS (every set, in release order), PLAYABLE and CARDS keyed 'SOR_059' (set code, card number)
 *   art-list.js     the cards that have a picture in art/
 * Card text is never typed by hand: the fields come from the API (FrontText, BackText, EpicAction, Keywords).
 * Upgrade stats (a Pilot unit played with Piloting, a leader deployed as an upgrade: `up: [power, HP]`) are not in SWU-DB's
 * data, and its arenas are sometimes wrong: both come from the official card database
 * (https://admin.starwarsunlimited.com/api/cards: upgradePower/upgradeHp, arenas).
 * Later sets: add the set's code to SETS and, once cards.js implements it, to PLAYABLE, then `npm run data`.
 *
 * Card art: each card's scan (the API's FrontArt) is fetched once, the picture cut out by card type (CROP) and saved as
 * art/<key>.webp with cwebp (Homebrew's webp). `npm run data -- --no-art` skips the pictures; delete an art/<key>.webp
 * to fetch it again.
 */
import { writeFileSync, existsSync, mkdirSync, unlinkSync, statSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Every set the data keeps, in release order: [code, name]. */
export const SETS = [
  ['SOR', 'Spark of Rebellion'], ['SHD', 'Shadows of the Galaxy'], ['TWI', 'Twilight of the Republic'], ['JTL', 'Jump to Lightspeed'],
  ['LOF', 'Legends of the Force'], ['IBH', 'Intro Battle: Hoth'], ['SEC', 'Secrets of Power'], ['LAW', 'A Lawless Time'], ['TS26', 'Twin Suns 2026'],
  ['ASH', 'Ashes of the Empire'], ['HMW', 'Homeworlds'], ['IC27', 'Icons 2027'],
];
/** Sets whose abilities are written in cards.js. */
export const PLAYABLE = ['SOR', 'SHD', 'TWI', 'JTL', 'LOF', 'IBH', 'SEC', 'LAW', 'TS26', 'ASH', 'HMW', 'IC27'];
const UA = 'starWarsUnlimited/0.1 (https://gmc14.com/games/starWarsUnlimited/)';
const TYPES = { Unit: 'unit', Leader: 'leader', Base: 'base', Event: 'event', Upgrade: 'upgrade', 'Token Upgrade': 'token', 'Token Unit': 'tokenUnit', 'Force Token': 'token', 'Credit Token': 'token' };

/** The text as plain text: no markup, one line. */
export const plain = t => (t || '').replace(/<[^>]+>/g, '').replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();

/** A card number as the ids keep it: three digits (SWU-DB lists Intro Battle: Hoth's as 1, 2, … 104). */
export const num = n => String(n).padStart(3, '0');

/** One SWU-DB card as the record cards-data.js keeps. */
export function record(c) {
  const r = { id: `${c.Set}_${num(c.Number)}`, n: c.Name, t: TYPES[c.Type] || c.Type.toLowerCase() };
  if (c.Subtitle) r.sub = c.Subtitle;
  if (c.Unique) r.u = 1;
  // SWU-DB files Snapshot Reflexes (an upgrade, as Forceteki has it) under Event; Encouraging Leadership (TWI) and
  // Legends of the Force's Learned events (Niman Strike, Three Lessons, …) are real events: their text never names an attached unit
  if (r.t === 'event' && (c.Traits || []).some(x => /^learned$/i.test(x)) && /attached unit/i.test(plain(c.FrontText))) r.t = 'upgrade';
  r.asp = c.Aspects || [];
  if (c.Traits && c.Traits.length) r.tr = c.Traits.map(s => s.toLowerCase().replace(/(^|\s)\w/g, m => m.toUpperCase()));
  if (c.Arenas && c.Arenas.length) r.ar = c.Arenas.map(a => a.toLowerCase());
  if (c.Cost !== undefined && c.Cost !== '') r.cost = Number(c.Cost);
  if (c.Power !== undefined && c.Power !== '') r.p = Number(c.Power);
  if (c.HP !== undefined && c.HP !== '') r.hp = Number(c.HP);
  r.text = plain(c.FrontText);
  if (c.EpicAction) r.epic = plain(c.EpicAction);
  if (c.BackText) r.back = plain(c.BackText);
  if (c.Keywords && c.Keywords.length) r.kw = c.Keywords;
  if (c.Rarity) r.rar = c.Rarity;
  r.img = c.FrontArt || '';
  return r;
}

/** Where the picture is on each type's scan, as fractions: [left, top, right, bottom]. */
export const CROP = {
  unit: [0.08, 0.12, 0.94, 0.63],
  upgrade: [0.08, 0.12, 0.94, 0.63],
  event: [0.08, 0.52, 0.94, 0.92],
  leader: [0.07, 0.08, 0.45, 0.80],
  base: [0.06, 0.17, 0.95, 0.82],
  tokenUnit: [0.08, 0.12, 0.94, 0.63],
};
const ART_WIDTH = 360;

export function imageSize(file) {
  const out = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file], { encoding: 'utf8' });
  const w = /pixelWidth: (\d+)/.exec(out), h = /pixelHeight: (\d+)/.exec(out);
  return w && h ? { w: Number(w[1]), h: Number(h[1]) } : null;
}

async function getJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  return res.json();
}

/** All the cards of a set, Normal printings only (the API also lists Hyperspace and showcase variants for later sets). */
export async function fetchSet(code) {
  const all = [];
  let url = `https://api.swu-db.com/cards/search?q=${encodeURIComponent(`set:${code.toLowerCase()}`)}`;
  while (url) {
    const j = await getJson(url);
    all.push(...j.data);
    url = j.has_more ? j.next_page : null;
  }
  return all.filter(c => (c.VariantType || 'Normal') === 'Normal');
}

/**
 * What the official card database (https://admin.starwarsunlimited.com/api/cards) says that SWU-DB lacks or has wrong, by card
 * number: { '034': { up: [2, 3], ar: ['ground'] }, … }. up: the upgrade power and HP of a unit or leader that can be an
 * upgrade (Piloting, a pilot leader). ar: the arenas (SWU-DB lists Retrofitted Airspeeder, a ground unit, in space).
 */
export async function fetchOfficial(code) {
  const out = {};
  for (let page = 1, pages = 1; page <= pages; page++) {
    const q = `filters[expansion][code][$eq]=${code}&filters[variantOf][id][$null]=true&populate[0]=type&populate[1]=arenas&pagination[pageSize]=100&pagination[page]=${page}`;
    const j = await getJson(`https://admin.starwarsunlimited.com/api/cards?${q.replace(/[[\]$]/g, encodeURIComponent)}`);
    pages = j.meta.pagination.pageCount;
    for (const c of j.data) {
      const a = c.attributes, type = a.type && a.type.data && a.type.data.attributes.name;
      const r = out[String(a.cardNumber).padStart(3, '0')] = {};
      if ((type === 'Unit' || type === 'Leader') && a.upgradePower !== null && a.upgradePower !== undefined) r.up = [Number(a.upgradePower), Number(a.upgradeHp)];
      const ar = ((a.arenas && a.arenas.data) || []).map(x => x.attributes.name.toLowerCase());
      if (ar.length) r.ar = ar;
    }
  }
  return out;
}

async function fetchArt(cards) {
  const dir = new URL('./art/', import.meta.url).pathname;
  mkdirSync(dir, { recursive: true });
  let got = 0; const failed = [];
  for (const c of cards) {
    const out = join(dir, `${c.id}.webp`);
    const crop = CROP[c.t];
    if (!crop || !c.img || (existsSync(out) && statSync(out).size > 0)) continue;
    const tmp = join(tmpdir(), `swu-scan-${process.pid}.png`);
    try {
      const res = await fetch(c.img, { headers: { 'User-Agent': UA } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
      const size = imageSize(tmp);
      if (!size) throw new Error('not an image');
      const [l, t, r, b] = crop;
      const box = [Math.round(l * size.w), Math.round(t * size.h), Math.round((r - l) * size.w), Math.round((b - t) * size.h)];
      const resize = box[2] > ART_WIDTH ? ['-resize', String(ART_WIDTH), '0'] : [];
      execFileSync('cwebp', ['-quiet', '-q', '78', '-crop', ...box.map(String), ...resize, tmp, '-o', out]);
      got++;
      await new Promise(f => setTimeout(f, 150));   // gently: one picture at a time
    } catch (e) { failed.push(`${c.id} ${c.n}: ${e.message.split('\n')[0]}`); if (existsSync(out)) unlinkSync(out); }
    finally { if (existsSync(tmp)) unlinkSync(tmp); }
  }
  if (failed.length) console.log(`no picture for ${failed.length}:\n  ${failed.join('\n  ')}`);
  console.log(`art: ${got} new pictures`);
}

const lines = obj => Object.entries(obj).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`).join('\n');

async function main() {
  const cards = {};
  for (const [code] of SETS) {
    if (!PLAYABLE.includes(code)) continue;
    const raw = await fetchSet(code);
    raw.sort((a, b) => num(a.Number).localeCompare(num(b.Number)));
    const off = await fetchOfficial(code);
    for (const c of raw) {
      const r = record(c), o = off[num(c.Number)] || {};
      if (o.up && (r.t === 'unit' || r.t === 'leader')) r.up = o.up;
      // units only: the official database gives some leaders the wrong arena (Asajj Ventress, I Work Alone deploys to the ground)
      if (o.ar && r.ar && r.t === 'unit' && o.ar.join() !== r.ar.join()) { console.log(`${r.id} ${r.n}: arena ${r.ar} → ${o.ar} (the official database)`); r.ar = o.ar; }
      cards[r.id] = r;
    }
    console.log(`${code}: ${raw.length} cards`);
  }
  const data = Object.fromEntries(Object.entries(cards).map(([k, r]) => { const { img, ...rest } = r; return [k, rest]; }));
  writeFileSync(new URL('./cards-data.js', import.meta.url), [
    '/** cards-data.js — the cards of the sets in play, written by swu-data.mjs from SWU-DB (npm run data). Do not edit by hand. */',
    '/** Keyed `<set>_<number>`. t: unit | leader | base | event | upgrade | token. asp: aspects. tr: traits. ar: arenas. p/hp: power and HP (a leader\'s are its unit side). up: [power, HP] as an upgrade (Piloting, a pilot leader). u: unique. epic: a leader\'s epic action. back: a leader\'s unit side text. */',
    `export const SETS = ${JSON.stringify(SETS)};`,
    `export const PLAYABLE = ${JSON.stringify(PLAYABLE)};`,
    'export const CARDS = {',
    lines(data),
    '};',
    '',
  ].join('\n'));
  if (!process.argv.includes('--no-art')) await fetchArt(Object.values(cards));
  const artDir = new URL('./art/', import.meta.url);
  const have = existsSync(artDir) ? readdirSync(artDir).filter(f => f.endsWith('.webp')).map(f => f.replace('.webp', '')).sort() : [];
  writeFileSync(new URL('./art-list.js', import.meta.url), [
    '/** art-list.js — the cards with a picture at art/<key>.webp, written by swu-data.mjs (npm run data). Do not edit by hand. */',
    `export const REAL_ART = new Set(${JSON.stringify(have)});`,
    '',
  ].join('\n'));
}

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) main().catch(e => { console.error(e); process.exit(1); });
