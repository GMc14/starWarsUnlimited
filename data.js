/**
 * data.js — the decks: the two-player starter decks, sample built decks, decks imported in SWU-DB's JSON format
 * (https://swudb.com: Export → JSON), their lobby tiles, and the checks a deck must pass. Also GUESSES, the rulings
 * this version had to guess (the page's <!?> tag and GUESSES.md, written by guesses.mjs).
 */
import { CARDS, REG } from './core.js';

/** Spark of Rebellion two-player starter decks (Luke Skywalker vs Darth Vader), as printed. */
export const STARTERS = {
    luke: { leader: 'SOR_005', base: 'SOR_029', deck: {'SOR_218': 2, 'SOR_195': 1, 'SOR_059': 1, 'SOR_194': 1, 'SOR_046': 3, 'SOR_239': 1, 'SOR_066': 1, 'SOR_198': 1, 'SOR_063': 1, 'SOR_240': 3, 'SOR_220': 2, 'SOR_196': 1, 'SOR_045': 1, 'SOR_222': 2, 'SOR_078': 3, 'SOR_242': 1, 'SOR_069': 1, 'SOR_237': 3, 'SOR_217': 1, 'SOR_049': 1, 'SOR_189': 3, 'SOR_241': 1, 'SOR_053': 3, 'SOR_244': 1, 'SOR_044': 2, 'SOR_236': 3, 'SOR_238': 3, 'SOR_048': 1, 'SOR_074': 2} },
    vader: { leader: 'SOR_010', base: 'SOR_023', deck: {'SOR_128': 3, 'SOR_226': 3, 'SOR_129': 1, 'SOR_079': 1, 'SOR_130': 2, 'SOR_227': 2, 'SOR_228': 2, 'SOR_229': 3, 'SOR_230': 1, 'SOR_083': 3, 'SOR_084': 3, 'SOR_232': 2, 'SOR_088': 1, 'SOR_135': 1, 'SOR_225': 2, 'SOR_132': 3, 'SOR_231': 1, 'SOR_086': 1, 'SOR_089': 1, 'SOR_123': 1, 'SOR_139': 1, 'SOR_233': 3, 'SOR_172': 3, 'SOR_126': 1, 'SOR_234': 1, 'SOR_092': 1, 'SOR_136': 3} },
  };
/** Sample built decks from Spark of Rebellion alone. */
export const SAMPLES = {
    sabine: { leader: 'SOR_014', base: 'SOR_027', deck: {'SOR_140': 3, 'SOR_141': 3, 'SOR_142': 2, 'SOR_143': 3, 'SOR_144': 2, 'SOR_145': 2, 'SOR_146': 2, 'SOR_156': 2, 'SOR_157': 3, 'SOR_158': 2, 'SOR_159': 3, 'SOR_161': 2, 'SOR_163': 2, 'SOR_237': 3, 'SOR_239': 2, 'SOR_151': 3, 'SOR_172': 2, 'SOR_168': 2, 'SOR_154': 1, 'SOR_150': 2, 'SOR_162': 2, 'SOR_169': 2} },
    boba: { leader: 'SOR_015', base: 'SOR_028', deck: {'SOR_176': 3, 'SOR_177': 2, 'SOR_178': 3, 'SOR_179': 1, 'SOR_180': 2, 'SOR_181': 1, 'SOR_182': 1, 'SOR_183': 2, 'SOR_184': 1, 'SOR_204': 2, 'SOR_206': 2, 'SOR_207': 2, 'SOR_208': 2, 'SOR_211': 2, 'SOR_213': 3, 'SOR_225': 2, 'SOR_228': 2, 'SOR_186': 2, 'SOR_216': 2, 'SOR_217': 2, 'SOR_219': 2, 'SOR_222': 3, 'SOR_233': 2, 'SOR_220': 2, 'SOR_203': 2} },
    tarkin: { leader: 'SOR_007', base: 'SOR_024', deck: {'SOR_079': 2, 'SOR_080': 2, 'SOR_081': 3, 'SOR_082': 2, 'SOR_083': 3, 'SOR_084': 1, 'SOR_086': 2, 'SOR_108': 3, 'SOR_109': 1, 'SOR_111': 2, 'SOR_113': 2, 'SOR_116': 2, 'SOR_118': 1, 'SOR_226': 2, 'SOR_227': 2, 'SOR_229': 3, 'SOR_230': 1, 'SOR_232': 2, 'SOR_123': 2, 'SOR_126': 3, 'SOR_127': 2, 'SOR_234': 2, 'SOR_092': 1, 'SOR_120': 2, 'SOR_121': 2} },
  };
const DECKS = { ...STARTERS, ...SAMPLES };
const NAMES = {
  luke: ['Starter: Luke Skywalker', 'The two-player starter deck: Luke Skywalker, Administrator\'s Tower, Vigilance, Cunning and Heroism. Rebels, shields and the Millennium Falcon.', '🟦'],
  vader: ['Starter: Darth Vader', 'The two-player starter deck: Darth Vader, Command Center, Aggression, Command and Villainy. Stormtroopers, TIE fighters and I Am Your Father.', '🟥'],
  sabine: ['Sample: Sabine Wren aggro', 'A built deck: Sabine Wren and Kestro City, cheap Aggression and Heroism units that hit the base early and often.', '🟧'],
  boba: ['Sample: Boba Fett cunning', 'A built deck: Boba Fett and Jedha City, bounty hunters, tricks and exhausting the opponent\'s units.', '🟨'],
  tarkin: ['Sample: Grand Moff Tarkin command', 'A built deck: Grand Moff Tarkin and Echo Base, Imperial troopers that grow with Experience tokens and resources.', '🟩'],
};
export const SAMPLE_KEYS = Object.keys(DECKS);
export const DECK_TILES = SAMPLE_KEYS.map(k => ({ value: k, title: NAMES[k][0], detail: NAMES[k][1], icon: NAMES[k][2], hint: NAMES[k][1] }));
export const deckName = v => (DECKS[v] ? NAMES[v][0] : (decodeDeck(v) || {}).name || 'A deck');

/** A built deck as a lobby option value (plain characters only, so it survives the Realtime Database). */
export function encodeDeck(dk) {
  const counts = Object.entries(dk.deck).map(([id, k]) => (k > 1 ? `${id}x${k}` : id)).join('.');
  return ['deck', encodeURIComponent(dk.name || 'My deck').replace(/[~.]/g, s => (s === '~' ? '%7E' : '%2E')), dk.leader, dk.base, counts].join('~');
}
/** The deck an option value holds, or null. */
export function decodeDeck(v) {
  if (typeof v !== 'string' || !v.startsWith('deck~')) return null;
  const [, name, leader, base, list] = v.split('~');
  const deck = {};
  for (const x of (list || '').split('.').filter(Boolean)) { const [id, k] = x.split('x'); deck[id] = (deck[id] || 0) + (Number(k) || 1); }
  try { return { name: decodeURIComponent(name), leader, base, deck }; } catch { return null; }
}
/** { leader, base, deck: { id: count } } for a lobby value: a starter or sample key, or an encoded deck. */
export function deckFor(v) {
  if (DECKS[v]) return DECKS[v];
  const d = decodeDeck(v);
  if (d && !deckProblems(d).length) return d;
  return DECKS.luke;
}

/** SWU-DB's JSON export ({ metadata: { name }, leader: { id }, base: { id }, deck: [{ id, count }], sideboard }) as a deck. */
export function parseSwuDb(text) {
  let j;
  try { j = typeof text === 'string' ? JSON.parse(text) : text; } catch { return { error: 'That is not JSON: paste the deck as SWU-DB exports it (Export → JSON).' }; }
  if (!j || !j.leader || !j.base || !Array.isArray(j.deck)) return { error: 'This JSON has no leader, base and deck: use SWU-DB\'s JSON export.' };
  const fix = id => String(id || '').toUpperCase().replace(/^([A-Z]+)_0*(\d+)$/, (m, s, n) => `${s}_${n.padStart(3, '0')}`);
  const deck = {};
  for (const e of j.deck) { const id = fix(e.id); deck[id] = (deck[id] || 0) + (Number(e.count) || 1); }
  return { name: (j.metadata && j.metadata.name) || 'Imported deck', leader: fix(j.leader.id), base: fix(j.base.id), deck };
}

const KW_ONLY = /^((sentinel|saboteur|overwhelm|ambush|grit|shielded|raid \d+|restore \d+)\s*(\([^)]*\))?\s*)+$/i;
/** Is a card's ability written in cards.js (or has it none but keywords)? */
export const implemented = id => { const d = CARDS[id]; return !!d && (!!REG.abil[id] || !d.text || KW_ONLY.test(d.text.trim())); };
/** What is wrong with a deck for this version (an empty list: it can be played). */
export function deckProblems(dk) {
  const out = [];
  const L = CARDS[dk.leader], B = CARDS[dk.base];
  if (!L || L.t !== 'leader') out.push(`The leader (${dk.leader}) is not a Spark of Rebellion leader.`);
  if (!B || B.t !== 'base') out.push(`The base (${dk.base}) is not a Spark of Rebellion base.`);
  let total = 0; const byName = new Map(); const missing = [];
  for (const [id, k] of Object.entries(dk.deck || {})) {
    const d = CARDS[id];
    if (!d) { missing.push(id); continue; }
    if (d.t === 'leader' || d.t === 'base' || d.t === 'token') { out.push(`${d.n} cannot go in the deck.`); continue; }
    if (!implemented(id)) out.push(`${d.n} is not written yet in this version.`);
    total += k;
    const nm = d.n + (d.sub ? `, ${d.sub}` : '');
    byName.set(nm, (byName.get(nm) || 0) + k);
  }
  if (missing.length) out.push(`Not in this version yet (later sets come as lobby options): ${missing.join(', ')}.`);
  if (total < 50) out.push(`The deck has ${total} cards; it needs at least 50.`);
  for (const [nm, k] of byName) if (k > 3) out.push(`${k} copies of ${nm}: at most 3.`);
  return out;
}

/**
 * Decisions this version had to guess: the page's <!?> tag and GUESSES.md (guesses.mjs). cards: the card ids concerned;
 * teki: Forceteki's code for the question (github.com/SWU-Karabast/forceteki, under server/game/).
 */
export const GUESSES = [
  { what: 'A unit\'s own abilities before other cards\' reactions', why: 'when several abilities trigger together the players order them (the active player chooses whose resolve first, then each picks which of theirs is next: CR 7.6.10), but a unit\'s own When Played, On Attack and similar abilities resolve before other cards\' reactions to the same event, and Ambush last, without asking', lookUp: 'CR 7.6.9–10 (triggered abilities at the same time): whether a unit\'s own When Played belongs in the same window as other cards\' "when a unit is played" reactions', teki: 'core/gameSteps/abilityWindow/TriggeredAbilityWindow.ts' },
  { what: 'Premier only', why: 'two players, Premier rules; Twin Suns (three or more players) is not here yet (a ticket in the game\'s Linear project)', lookUp: 'CR 12 "Twin Suns"', teki: 'core/Game.ts' },
  { what: 'Cards you look at', why: 'a card an ability lets you look at (Thrawn, Viper Probe Droid, a search) stays listed under "You looked at" in your hidden panel until the round ends', lookUp: 'nothing: a reminder on the page, not a rule', teki: 'cards/01_SOR/units/ViperProbeDroid.ts' },
  { what: 'Naming a card', why: 'Regional Governor and Chimaera offer every Spark of Rebellion card name; a name from a later set cannot matter while only Spark of Rebellion is played', lookUp: 'the list again once later sets are lobby options', cards: ['SOR_062', 'SOR_185'], teki: 'cards/01_SOR/units/RegionalGovernor.ts' },
  { what: 'General Krell', why: 'his ability is a reaction on Krell himself ("another friendly unit is defeated: you may draw"), so a unit defeated at the same moment as Krell (Superlaser Blast, Bombing Run) does not draw; Forceteki gives each other friendly unit the When Defeated ability instead', lookUp: 'whether units defeated together with Krell keep the gained ability (CR "last known information")', cards: ['SOR_105'], teki: 'cards/01_SOR/units/GeneralKrellHeartlessTactician.ts' },
  { what: 'Relentless', why: 'the first event each opponent plays in the round loses its abilities, counting events played before Relentless entered play that round (Forceteki counts events played this phase, which is the same action phase)', lookUp: 'the card\'s rulings', cards: ['SOR_089'], teki: 'cards/01_SOR/units/RelentlessKonstantinesFolly.ts' },
  { what: 'Snapshot Reflexes', why: 'SWU-DB lists it as an event; it is played here as the upgrade it is (Learned trait, attach to a unit), as Forceteki has it', lookUp: 'the printed card', cards: ['SOR_215'], teki: 'cards/01_SOR/upgrades/SnapshotReflexes.ts' },
  { what: 'Smoke and Cinders', why: 'the player who played it keeps their 2 cards first, then the opponent, who sees what was discarded', lookUp: 'whether both players choose at the same time', cards: ['SOR_174'], teki: 'cards/01_SOR/events/SmokeAndCinders.ts' },
  { what: 'Millennium Falcon', why: 'she asks for her 1 resource as the regroup phase\'s ready step begins, before anything readies (Forceteki: onRegroupPhaseReadyCards), so with no ready resource left she goes back to hand', lookUp: 'the card\'s rulings', cards: ['SOR_193'], teki: 'cards/01_SOR/units/MillenniumFalconPieceOfJunk.ts' },
  { what: 'Bots', why: 'the medium bot plays by rules of thumb (keep the hand, play the most expensive card it can, deploy its leader at once, attack what it can defeat, else the base); the easy bot answers at random. No tuning', lookUp: 'nothing: bot behaviour, not a rule', teki: 'core/Game.ts' },
];
