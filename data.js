/**
 * data.js — the decks: the two-player starter decks, sample built decks, decks imported in SWU-DB's JSON format
 * (https://swudb.com: Export → JSON), their lobby tiles, and the checks a deck must pass. Also GUESSES, the rulings
 * this version had to guess (the page's <!?> tag and GUESSES.md, written by guesses.mjs).
 */
import { CARDS, REG, KW_ONLY } from './core.js';

/** The two-player starter decks, as printed: Spark of Rebellion (Luke Skywalker vs Darth Vader) and Intro Battle: Hoth (Leia Organa vs Darth Vader). */
export const STARTERS = {
    luke: { leader: 'SOR_005', base: 'SOR_029', deck: {'SOR_218': 2, 'SOR_195': 1, 'SOR_059': 1, 'SOR_194': 1, 'SOR_046': 3, 'SOR_239': 1, 'SOR_066': 1, 'SOR_198': 1, 'SOR_063': 1, 'SOR_240': 3, 'SOR_220': 2, 'SOR_196': 1, 'SOR_045': 1, 'SOR_222': 2, 'SOR_078': 3, 'SOR_242': 1, 'SOR_069': 1, 'SOR_237': 3, 'SOR_217': 1, 'SOR_049': 1, 'SOR_189': 3, 'SOR_241': 1, 'SOR_053': 3, 'SOR_244': 1, 'SOR_044': 2, 'SOR_236': 3, 'SOR_238': 3, 'SOR_048': 1, 'SOR_074': 2} },
    vader: { leader: 'SOR_010', base: 'SOR_023', deck: {'SOR_128': 3, 'SOR_226': 3, 'SOR_129': 1, 'SOR_079': 1, 'SOR_130': 2, 'SOR_227': 2, 'SOR_228': 2, 'SOR_229': 3, 'SOR_230': 1, 'SOR_083': 3, 'SOR_084': 3, 'SOR_232': 2, 'SOR_088': 1, 'SOR_135': 1, 'SOR_225': 2, 'SOR_132': 3, 'SOR_231': 1, 'SOR_086': 1, 'SOR_089': 1, 'SOR_123': 1, 'SOR_139': 1, 'SOR_233': 3, 'SOR_172': 3, 'SOR_126': 1, 'SOR_234': 1, 'SOR_092': 1, 'SOR_136': 3} },
    // Intro Battle: Hoth's two fixed decks: every card of the set once, IBH_001–052 for Leia Organa, IBH_053–104 for Darth Vader
    hothLeia: { leader: 'IBH_001', base: 'IBH_002', deck: {'IBH_003': 1, 'IBH_004': 1, 'IBH_005': 1, 'IBH_006': 1, 'IBH_007': 1, 'IBH_008': 1, 'IBH_009': 1, 'IBH_010': 1, 'IBH_011': 1, 'IBH_012': 1, 'IBH_013': 1, 'IBH_014': 1, 'IBH_015': 1, 'IBH_016': 1, 'IBH_017': 1, 'IBH_018': 1, 'IBH_019': 1, 'IBH_020': 1, 'IBH_021': 1, 'IBH_022': 1, 'IBH_023': 1, 'IBH_024': 1, 'IBH_025': 1, 'IBH_026': 1, 'IBH_027': 1, 'IBH_028': 1, 'IBH_029': 1, 'IBH_030': 1, 'IBH_031': 1, 'IBH_032': 1, 'IBH_033': 1, 'IBH_034': 1, 'IBH_035': 1, 'IBH_036': 1, 'IBH_037': 1, 'IBH_038': 1, 'IBH_039': 1, 'IBH_040': 1, 'IBH_041': 1, 'IBH_042': 1, 'IBH_043': 1, 'IBH_044': 1, 'IBH_045': 1, 'IBH_046': 1, 'IBH_047': 1, 'IBH_048': 1, 'IBH_049': 1, 'IBH_050': 1, 'IBH_051': 1, 'IBH_052': 1} },
    hothVader: { leader: 'IBH_053', base: 'IBH_054', deck: {'IBH_055': 1, 'IBH_056': 1, 'IBH_057': 1, 'IBH_058': 1, 'IBH_059': 1, 'IBH_060': 1, 'IBH_061': 1, 'IBH_062': 1, 'IBH_063': 1, 'IBH_064': 1, 'IBH_065': 1, 'IBH_066': 1, 'IBH_067': 1, 'IBH_068': 1, 'IBH_069': 1, 'IBH_070': 1, 'IBH_071': 1, 'IBH_072': 1, 'IBH_073': 1, 'IBH_074': 1, 'IBH_075': 1, 'IBH_076': 1, 'IBH_077': 1, 'IBH_078': 1, 'IBH_079': 1, 'IBH_080': 1, 'IBH_081': 1, 'IBH_082': 1, 'IBH_083': 1, 'IBH_084': 1, 'IBH_085': 1, 'IBH_086': 1, 'IBH_087': 1, 'IBH_088': 1, 'IBH_089': 1, 'IBH_090': 1, 'IBH_091': 1, 'IBH_092': 1, 'IBH_093': 1, 'IBH_094': 1, 'IBH_095': 1, 'IBH_096': 1, 'IBH_097': 1, 'IBH_098': 1, 'IBH_099': 1, 'IBH_100': 1, 'IBH_101': 1, 'IBH_102': 1, 'IBH_103': 1, 'IBH_104': 1} },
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
  hothLeia: ['Intro Battle: Hoth: Leia Organa', 'The Intro Battle: Hoth deck: Leia Organa and Echo Caverns, Command, Cunning and Heroism. Rebels defending Echo Base, the Millennium Falcon and an Ion Cannon.', '🟦'],
  hothVader: ['Intro Battle: Hoth: Darth Vader', 'The Intro Battle: Hoth deck: Darth Vader and Forward Command Post, Aggression, Vigilance and Villainy. Snowtroopers, AT-ATs and the Avenger.', '🟥'],
  sabine: ['Sample: Sabine Wren aggro', 'A built deck: Sabine Wren and Kestro City, cheap Aggression and Heroism units that hit the base early and often.', '🟧'],
  boba: ['Sample: Boba Fett cunning', 'A built deck: Boba Fett and Jedha City, bounty hunters, tricks and exhausting the opponent\'s units.', '🟨'],
  tarkin: ['Sample: Grand Moff Tarkin command', 'A built deck: Grand Moff Tarkin and Echo Base, Imperial troopers that grow with Experience tokens and resources.', '🟩'],
};
export const SAMPLE_KEYS = Object.keys(DECKS);
export const DECK_TILES = SAMPLE_KEYS.map(k => ({ value: k, title: NAMES[k][0], detail: NAMES[k][1], icon: NAMES[k][2], hint: NAMES[k][1] }));
export const deckName = v => (DECKS[v] ? NAMES[v][0] : TS_SPECS[v] ? TS_SPECS[v].title : (decodeDeck(v) || {}).name || 'A deck');

/** A built deck as a lobby option value (plain characters only, so it survives the Realtime Database). */
export function encodeDeck(dk) {
  const counts = Object.entries(dk.deck).map(([id, k]) => (k > 1 ? `${id}x${k}` : id)).join('.');
  // a Twin Suns deck's second leader goes last, so a one-leader deck reads as it always did
  return ['deck', encodeURIComponent(dk.name || 'My deck').replace(/[~.]/g, s => (s === '~' ? '%7E' : '%2E')), dk.leader, dk.base, counts, ...(dk.leader2 ? [dk.leader2] : [])].join('~');
}
/** The deck an option value holds, or null. */
export function decodeDeck(v) {
  if (typeof v !== 'string' || !v.startsWith('deck~')) return null;
  const [, name, leader, base, list, leader2] = v.split('~');
  const deck = {};
  for (const x of (list || '').split('.').filter(Boolean)) { const [id, k] = x.split('x'); deck[id] = (deck[id] || 0) + (Number(k) || 1); }
  try { return { name: decodeURIComponent(name), leader, base, deck, ...(leader2 ? { leader2 } : {}) }; } catch { return null; }
}
// ---------------------------------------------------------------------------------------------
// Twin Suns sample decks (CR 12.2): two leaders, one base, 80 different cards. No official Twin Suns deck list is in
// this version, so each is built from every written Spark of Rebellion card its two leaders allow (one of each, in
// card order, the opposite of Heroism / Villainy left out), when a game first asks for it.
// ---------------------------------------------------------------------------------------------
const TS_SPECS = {
  tsHeroes: { leader: 'SOR_005', leader2: 'SOR_009', base: 'SOR_029', without: 'Villainy', title: 'Twin Suns sample: Luke Skywalker and Leia Organa', detail: 'Two Heroism leaders, Luke Skywalker and Leia Organa, with Administrator\'s Tower: 80 different Spark of Rebellion cards, one of each.', icon: '🟦' },
  tsVillains: { leader: 'SOR_010', leader2: 'SOR_007', base: 'SOR_023', without: 'Heroism', title: 'Twin Suns sample: Darth Vader and Grand Moff Tarkin', detail: 'Two Villainy leaders, Darth Vader and Grand Moff Tarkin, with Command Center: 80 different Spark of Rebellion cards, one of each.', icon: '🟥' },
};
export const TS_SAMPLE_KEYS = Object.keys(TS_SPECS);
export const TS_TILES = TS_SAMPLE_KEYS.map(k => ({ value: k, title: TS_SPECS[k].title, detail: TS_SPECS[k].detail, icon: TS_SPECS[k].icon, hint: TS_SPECS[k].detail }));
const tsBuilt = {};
function tsSample(k) {
  if (tsBuilt[k]) return tsBuilt[k];
  const s = TS_SPECS[k], seen = new Set(), deck = {};
  for (const d of Object.values(CARDS).filter(x => x.id.startsWith('SOR_') && ['unit', 'event', 'upgrade'].includes(x.t) && implemented(x.id) && !(x.asp || []).includes(s.without)).sort((a, b) => a.id.localeCompare(b.id))) {
    const nm = d.n + (d.sub ? `, ${d.sub}` : '');
    if (seen.has(nm) || seen.size >= 80) continue;
    seen.add(nm); deck[d.id] = 1;
  }
  return (tsBuilt[k] = { name: s.title, leader: s.leader, leader2: s.leader2, base: s.base, deck });
}
/** { leader, base, deck: { id: count } } for a lobby value: a starter or sample key, or an encoded deck. */
export function deckFor(v, o = {}) {
  if (DECKS[v]) return DECKS[v];
  if (TS_SPECS[v]) return tsSample(v);
  const d = decodeDeck(v);
  if (d && !deckProblems(d, o).length) return d;
  return DECKS.luke;
}

/** SWU-DB's JSON export ({ metadata: { name }, leader: { id }, base: { id }, deck: [{ id, count }], sideboard }) as a deck. */
/** printings (printings.js, loaded on import): any other printing's id (SOROP_007, SOR_270) → the card this version keeps. */
export function parseSwuDb(text, printings = {}) {
  let j;
  try { j = typeof text === 'string' ? JSON.parse(text) : text; } catch { return { error: 'That is not JSON: paste the deck as SWU-DB exports it (Export → JSON).' }; }
  if (!j || !j.leader || !j.base || !Array.isArray(j.deck)) return { error: 'This JSON has no leader, base and deck: use SWU-DB\'s JSON export.' };
  // a foil keeps its number with an F (SOR_059F); a promo or Hyperspace printing maps to its card (printings.js)
  const fix = id => { const v = String(id || '').toUpperCase().replace(/^([A-Z0-9]+?)_0*(\d+)F?$/, (m, s, n) => `${s}_${n.padStart(3, '0')}`); return printings[v] || v; };
  const deck = {};
  for (const e of j.deck) { const id = fix(e.id); deck[id] = (deck[id] || 0) + (Number(e.count) || 1); }
  // a Twin Suns deck's second leader (SWU-DB: secondleader; GUESSES)
  const l2 = j.secondleader || j.secondLeader || j.leader2;
  return { name: (j.metadata && j.metadata.name) || 'Imported deck', leader: fix(j.leader.id), base: fix(j.base.id), deck, ...(l2 && l2.id ? { leader2: fix(l2.id) } : {}) };
}

/** Is a card's ability written in cards.js (or has it none but keywords)? */
export const implemented = id => { const d = CARDS[id]; return !!d && (!!REG.abil[id] || !d.text || KW_ONLY.test(d.text.trim())); };
/**
 * What is wrong with a deck for this version (an empty list: it can be played). o.format 'twinSuns' (CR 12.2): exactly 2
 * different leaders whose leader sides are not Heroism and Villainy together, 1 base, at least 80 other cards, and one
 * copy of each card.
 */
export function deckProblems(dk, o = {}) {
  const out = [];
  const ts = o.format === 'twinSuns';
  const L = CARDS[dk.leader], B = CARDS[dk.base];
  if (!L || L.t !== 'leader') out.push(`The leader (${dk.leader}) is not a leader in this version.`);
  if (!B || B.t !== 'base') out.push(`The base (${dk.base}) is not a base in this version.`);
  if (ts) {
    const L2 = CARDS[dk.leader2];
    const full = d => d.n + (d.sub ? `, ${d.sub}` : '');
    if (!dk.leader2) out.push('A Twin Suns deck needs a second leader.');
    else if (!L2 || L2.t !== 'leader') out.push(`The second leader (${dk.leader2}) is not a leader in this version.`);
    else if (L && L.t === 'leader') {
      if (full(L) === full(L2)) out.push(`The two leaders are both ${full(L)}: they must be different cards.`);
      const asp = [...(L.asp || []), ...(L2.asp || [])];
      if (asp.includes('Heroism') && asp.includes('Villainy')) out.push('The two leaders cannot have both the Heroism and the Villainy aspect.');
    }
  } else if (dk.leader2) out.push('Only a Twin Suns deck has a second leader.');
  let total = 0; const byName = new Map(); const missing = [];
  for (const [id, k] of Object.entries(dk.deck || {})) {
    const d = CARDS[id];
    if (!d) { missing.push(id); continue; }
    if (d.t === 'leader' || d.t === 'base' || d.t === 'token' || d.t === 'tokenUnit') { out.push(`${d.n} cannot go in the deck.`); continue; }
    if (!implemented(id)) out.push(`${d.n} is not written yet in this version.`);
    total += k;
    const nm = d.n + (d.sub ? `, ${d.sub}` : '');
    byName.set(nm, (byName.get(nm) || 0) + k);
  }
  if (missing.length) out.push(`Not in this version yet (later sets come as lobby options): ${missing.join(', ')}.`);
  // "Your minimum deck size is increased by 10 cards" (Data Vault) and the like: the base's REG entry minDeck
  const min = (ts ? 80 : 50) + (((B && REG.abil[dk.base]) || {}).minDeck || 0);
  if (total < min) out.push(`The deck has ${total} cards; it needs at least ${min}.`);
  // "A deck can have up to 15 copies of this card" (Swarming Vulture Droid): REG copies; Twin Suns: one of each (CR 12.2.2)
  const most = nm => { const d = Object.values(CARDS).find(x => x.n + (x.sub ? `, ${x.sub}` : '') === nm && REG.abil[x.id] && REG.abil[x.id].copies); return d ? REG.abil[d.id].copies : ts ? 1 : 3; };
  for (const [nm, k] of byName) if (k > most(nm)) out.push(`${k} copies of ${nm}: at most ${most(nm)}.`);
  return out;
}

/**
 * Decisions this version had to guess: the page's <!?> tag and GUESSES.md (guesses.mjs). cards: the card ids concerned;
 * teki: Forceteki's code for the question (github.com/SWU-Karabast/forceteki, under server/game/).
 */
export const GUESSES = [
  { what: 'Twin Suns sample decks', why: 'no official Twin Suns deck list is in this version, so the two Twin Suns lobby decks are built here: Luke Skywalker and Leia Organa, Darth Vader and Grand Moff Tarkin, each with the first 80 different written Spark of Rebellion cards their aspects allow (no Villainy card in the heroes\' deck, no Heroism card in the villains\')', lookUp: 'an official Twin Suns starter or sample list, if one is published', teki: 'core/Game.ts', checked: 'has no lobby decks: nothing to compare' },
  { what: 'Twin Suns deck import', why: 'a SWU-DB JSON export\'s second leader is read from "secondleader" (or "secondLeader" / "leader2"); a deck with two leaders is checked by the Twin Suns deck rules and offered on the Twin Suns rows only', lookUp: 'a SWU-DB Twin Suns deck exported as JSON', teki: 'core/Game.ts', checked: 'reads no deck files: nothing to compare' },
  { what: 'Twin Suns: "an opponent" with no choice to make', why: 'a card that names "an opponent" asks its player which, except where the wording ties it to one player: "the defending player" is the attacked unit\'s controller or the attacked base\'s owner, and a constant ability that compares you with "an opponent" (more units, more resources, more cards) is met when any opponent meets it', lookUp: 'CR 11.4.2 and each card\'s rulings', teki: 'core/Game.ts', checked: 'is two-player only: nothing to compare' },
  { what: 'Twin Suns: Bounties', why: 'with three or more players, the player who defeated or captured the unit collects its Bounty (an ability\'s controller, or the other side of the attack); when the unit\'s own controller did it, the next opponent clockwise collects', lookUp: 'CR 7.5.13 ("your opponent collects its bounty")', teki: 'abilities/keyword/BountyAbility.ts', checked: 'is two-player only: nothing to compare' },
  { what: 'Twin Suns: one enemy base or one opponent\'s resources', why: '"for each Heroism card, deal 1 damage to an enemy base" (For a Cause I Believe In) deals it all to one enemy base its player chooses; "3 enemy resources" (Scanning Officer, Elia Kane) and "2 enemy resources" (The Wrong Ride) are one opponent\'s, chosen by the card\'s player', lookUp: 'the cards\' rulings for multiplayer', cards: ['SOR_152', 'SHD_114', 'SEC_242', 'SEC_235'], teki: 'core/Game.ts', checked: 'is two-player only: nothing to compare' },
  { what: 'Twin Suns: "the player to their right"', why: 'turns go clockwise in seat order, so the player to your right is the previous seat (Impropriety Among Thieves: each player takes the chosen unit of the player to their right; Reveal Intentions: each player discards from that player\'s hand)', lookUp: 'CR 11.2.3 (play passes clockwise)', cards: ['TWI_204', 'TS26_080'], teki: 'core/Game.ts', checked: 'is two-player only: nothing to compare' },
  { what: 'Twin Suns: one player left', why: 'when every player but one (or every player) is eliminated, the game ends at once rather than at the end of the phase: nobody is left to play the phase out', lookUp: 'CR 12.7.1 (the game ends once the current phase ends)', teki: 'core/Game.ts', checked: 'is two-player only: nothing to compare' },
  { what: 'Twin Suns: "you lose the game" / "you win the game"', why: 'with three or more players, Final Showdown\'s player is eliminated at the start of the regroup phase (the rest play on), and Confidence in Victory\'s player wins the game outright', lookUp: 'CR 11.3 (player elimination); the cards\' rulings', cards: ['SHD_208', 'SEC_145'], teki: 'core/Game.ts', checked: 'is two-player only: nothing to compare' },
  { what: 'Twin Suns: who eliminated a player', why: 'the player who heals 5 is the one who last dealt damage to the eliminated player\'s base, through combat or a card ability; damage for drawing from an empty deck has no dealer, and nobody heals', lookUp: 'CR 12.6.2 ("such as by being the last player to damage the eliminated player\'s base")', teki: 'core/Game.ts', checked: 'is two-player only: nothing to compare' },
  { what: 'Twin Suns: the initiative after its holder is eliminated', why: 'the counter goes back to the middle, available; if nobody takes it before the round ends, the next player clockwise from the eliminated one starts the next round', lookUp: 'CR 11.3.4, 11.2.3', teki: 'core/Game.ts', checked: 'is two-player only: nothing to compare' },
  { what: 'Cards you look at', why: 'a card an ability lets you look at in your own deck (Thrawn, a search) stays listed under "You looked at" in your hidden panel until the round ends; cards seen in the other hand stay face up there while they stay in it', lookUp: 'nothing: a reminder on the page, not a rule', teki: 'cards/01_SOR/units/ViperProbeDroid.ts', checked: 'shows the hand once and keeps no list: this reminder is the page\'s own' },
  { what: 'Chancellor Palpatine // Darth Sidious: each side\'s traits', cards: ['TWI_017'], why: 'the card data lists both sides\' traits together (Force, Separatist, Sith, Republic, Official); here the Palpatine side is Republic, Official and the Sidious side Force, Separatist, Sith, as the printed sides show', lookUp: 'the printed card, both faces', teki: 'core/card/DoubleSidedLeaderCard.ts', checked: 'Forceteki keeps a trait list per side (getPrintedTraits: printedTraits or backsidePrintedTraits), from card data this version does not have; which trait sits on which side is read from the faces\' names' },
  { what: '"When you use the Force" triggers', why: 'they resolve at once, inside the ability that used the Force (Yoda, The Father, Avar Kriss\'s count), as this engine resolves every trigger; the rules wait until that ability has resolved', lookUp: 'CR 7.6 (when triggered abilities resolve)', teki: 'gameSystems/UseTheForceSystem.ts', checked: 'emits onForceUsed as an event of the ability\'s own window', cards: ['LOF_101', 'LOF_260'] },
  { what: 'Bots', why: 'the medium bot plays by rules of thumb (keep the hand, play the most expensive card it can, deploy its leader at once, attack what it can defeat, else the base); the easy bot answers at random. No tuning', lookUp: 'nothing: bot behaviour, not a rule', teki: 'core/Game.ts', checked: 'has no bots to compare with' },
];
