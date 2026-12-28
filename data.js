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
    // Shadows of the Galaxy and Twilight of the Republic two-player starters: the official deck list images in
    // starwarsunlimited.com/news/heated-rivals and /news/clash-of-ideals, matching swu-competitivehub.com's lists
    shdGideon: { leader: 'SHD_007', base: 'SHD_019', deck: {'SHD_110': 2, 'SHD_028': 1, 'SHD_081': 1, 'SHD_234': 3, 'SHD_082': 3, 'SHD_113': 1, 'SHD_083': 3, 'SHD_236': 2, 'SHD_238': 2, 'SHD_030': 3, 'SHD_084': 3, 'SHD_085': 3, 'SHD_031': 1, 'SHD_118': 1, 'SHD_063': 2, 'SHD_120': 1, 'SHD_089': 2, 'SHD_242': 3, 'SHD_071': 1, 'SHD_124': 1, 'SHD_125': 2, 'SHD_128': 1, 'SHD_129': 1, 'SHD_262': 2, 'SHD_130': 1, 'SHD_039': 3, 'SHD_093': 1} },
    shdMando: { leader: 'SHD_018', base: 'SHD_020', deck: {'SHD_040': 2, 'SHD_056': 3, 'SHD_245': 3, 'SHD_196': 3, 'SHD_041': 1, 'SHD_060': 3, 'SHD_258': 1, 'SHD_247': 2, 'SHD_043': 3, 'SHD_216': 2, 'SHD_044': 3, 'SHD_064': 1, 'SHD_047': 1, 'SHD_066': 1, 'SHD_220': 1, 'SHD_068': 1, 'SHD_221': 2, 'SHD_069': 2, 'SHD_070': 2, 'SHD_261': 2, 'SHD_223': 2, 'SHD_074': 1, 'SHD_073': 1, 'SHD_251': 3, 'SHD_231': 1, 'SHD_253': 1, 'SHD_206': 1, 'SHD_078': 1} },
    twiAhsoka: { leader: 'TWI_011', base: 'TWI_024', deck: {'TWI_240': 3, 'TWI_141': 1, 'TWI_142': 1, 'TWI_158': 2, 'TWI_106': 1, 'TWI_159': 2, 'TWI_090': 1, 'TWI_107': 2, 'TWI_241': 3, 'TWI_091': 1, 'TWI_092': 1, 'TWI_109': 1, 'TWI_144': 1, 'TWI_111': 2, 'TWI_243': 2, 'TWI_251': 2, 'TWI_164': 1, 'TWI_094': 1, 'TWI_147': 3, 'TWI_114': 1, 'TWI_244': 1, 'TWI_097': 3, 'TWI_246': 1, 'TWI_248': 3, 'TWI_123': 2, 'TWI_171': 2, 'TWI_099': 1, 'TWI_126': 2, 'TWI_174': 3} },
    twiGrievous: { leader: 'TWI_015', base: 'TWI_023', deck: {'TWI_228': 2, 'TWI_206': 1, 'TWI_104': 3, 'TWI_179': 1, 'TWI_207': 1, 'TWI_079': 2, 'TWI_237': 2, 'TWI_080': 1, 'TWI_180': 3, 'TWI_229': 3, 'TWI_082': 1, 'TWI_230': 2, 'TWI_083': 3, 'TWI_190': 1, 'TWI_112': 1, 'TWI_084': 1, 'TWI_184': 1, 'TWI_086': 1, 'TWI_217': 1, 'TWI_233': 2, 'TWI_234': 1, 'TWI_087': 1, 'TWI_221': 2, 'TWI_218': 1, 'TWI_222': 1, 'TWI_124': 2, 'TWI_257': 1, 'TWI_238': 3, 'TWI_226': 2, 'TWI_236': 3} },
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
/** The Spotlight Decks (two pre-built 50-card decks a set, Jump to Lightspeed on), as printed in the official deck-list images:
 * https://www.starwarsunlimited.com/news/disintegrating-the-odds (JTL), /a-fated-duel (LOF), /disclosing-plots (SEC),
 * /aspects-and-credits (LAW), /a-fated-confrontation (ASH), /defend-and-destroy (HMW). */
export const SPOTLIGHTS = {
    spotJtlBoba: { leader: 'JTL_009', base: 'SHD_026', deck: {'JTL_132': 3, 'JTL_133': 1, 'JTL_139': 2, 'JTL_140': 1, 'JTL_141': 1, 'JTL_144': 3, 'JTL_165': 2, 'JTL_183': 3, 'JTL_185': 3, 'JTL_187': 3, 'JTL_189': 1, 'JTL_230': 1, 'JTL_237': 3, 'JTL_240': 3, 'SHD_178': 3, 'SOR_130': 3, 'SOR_131': 2, 'SOR_132': 2, 'SOR_139': 3, 'SOR_184': 1, 'SOR_186': 3, 'TWI_171': 1, 'TWI_181': 2} },
    spotJtlHan: { leader: 'JTL_017', base: 'SOR_024', deck: {'JTL_093': 1, 'JTL_096': 2, 'JTL_097': 2, 'JTL_103': 3, 'JTL_124': 2, 'JTL_196': 3, 'JTL_200': 3, 'JTL_208': 3, 'JTL_209': 1, 'JTL_210': 1, 'JTL_215': 2, 'JTL_217': 1, 'JTL_235': 1, 'JTL_245': 2, 'JTL_249': 3, 'SHD_095': 3, 'SHD_195': 3, 'SOR_097': 1, 'SOR_192': 2, 'SOR_204': 2, 'SOR_217': 1, 'SOR_222': 3, 'TWI_110': 1, 'TWI_114': 1, 'TWI_191': 3} },
    spotLofQuiGon: { leader: 'LOF_016', base: 'LOF_023', deck: {'JTL_201': 1, 'LOF_096': 3, 'LOF_099': 2, 'LOF_100': 2, 'LOF_104': 1, 'LOF_111': 2, 'LOF_190': 3, 'LOF_193': 3, 'LOF_194': 2, 'LOF_196': 3, 'LOF_197': 3, 'LOF_198': 2, 'LOF_199': 2, 'LOF_201': 3, 'LOF_218': 2, 'LOF_227': 3, 'LOF_242': 3, 'LOF_249': 1, 'LOF_255': 3, 'SHD_096': 1, 'SOR_219': 1, 'TWI_193': 2, 'TWI_217': 2} },
    spotLofMaul: { leader: 'LOF_009', base: 'LOF_021', deck: {'LOF_031': 2, 'LOF_035': 3, 'LOF_038': 1, 'LOF_039': 3, 'LOF_041': 3, 'LOF_059': 3, 'LOF_063': 1, 'LOF_067': 2, 'LOF_129': 2, 'LOF_131': 3, 'LOF_136': 2, 'LOF_137': 2, 'LOF_138': 1, 'LOF_140': 3, 'LOF_154': 3, 'LOF_156': 2, 'LOF_160': 2, 'LOF_229': 2, 'LOF_231': 3, 'LOF_233': 3, 'SOR_137': 1, 'SOR_139': 2, 'TWI_138': 1} },
    spotSecPadme: { leader: 'SEC_016', base: 'SEC_022', deck: {'JTL_111': 1, 'JTL_123': 2, 'LOF_100': 1, 'LOF_192': 2, 'LOF_194': 3, 'LOF_198': 2, 'SEC_093': 1, 'SEC_094': 2, 'SEC_096': 3, 'SEC_098': 3, 'SEC_099': 1, 'SEC_103': 1, 'SEC_106': 1, 'SEC_111': 1, 'SEC_115': 1, 'SEC_116': 2, 'SEC_120': 2, 'SEC_127': 1, 'SEC_129': 2, 'SEC_197': 3, 'SEC_198': 2, 'SEC_199': 2, 'SEC_201': 3, 'SEC_208': 1, 'SEC_226': 3, 'SEC_234': 2, 'SEC_248': 1, 'SEC_256': 1} },
    spotSecChancellor: { leader: 'SEC_001', base: 'SEC_022', deck: {'JTL_033': 3, 'LOF_043': 1, 'LOF_082': 2, 'SEC_027': 3, 'SEC_031': 1, 'SEC_033': 2, 'SEC_034': 3, 'SEC_036': 3, 'SEC_037': 1, 'SEC_055': 2, 'SEC_070': 2, 'SEC_076': 1, 'SEC_077': 2, 'SEC_079': 3, 'SEC_081': 1, 'SEC_082': 1, 'SEC_083': 3, 'SEC_084': 2, 'SEC_085': 1, 'SEC_087': 1, 'SEC_092': 3, 'SEC_111': 1, 'SEC_123': 2, 'SEC_124': 2, 'SEC_241': 3, 'SEC_245': 1} },
    spotLawLeia: { leader: 'LAW_010', base: 'LAW_020', deck: {'JTL_095': 3, 'JTL_250': 1, 'LAW_035': 2, 'LAW_037': 3, 'LAW_038': 3, 'LAW_041': 2, 'LAW_045': 2, 'LAW_067': 1, 'LAW_104': 1, 'LAW_105': 2, 'LAW_108': 3, 'LAW_111': 3, 'LAW_119': 1, 'LAW_142': 2, 'LAW_145': 3, 'LAW_146': 3, 'LAW_147': 3, 'LAW_152': 2, 'LAW_166': 2, 'LAW_167': 3, 'SEC_093': 2, 'SEC_103': 1, 'SEC_252': 2} },
    spotLawJabba: { leader: 'LAW_015', base: 'LAW_023', deck: {'JTL_184': 3, 'JTL_216': 2, 'LAW_065': 2, 'LAW_134': 1, 'LAW_136': 2, 'LAW_152': 2, 'LAW_158': 2, 'LAW_163': 3, 'LAW_168': 3, 'LAW_170': 1, 'LAW_210': 3, 'LAW_211': 3, 'LAW_212': 3, 'LAW_214': 1, 'LAW_215': 1, 'LAW_216': 2, 'LAW_231': 3, 'LAW_244': 3, 'LAW_246': 2, 'LAW_249': 3, 'LAW_252': 1, 'SEC_186': 2, 'SEC_189': 2} },
    spotAshEmperor: { leader: 'ASH_015', base: 'ASH_021', deck: {'ASH_036': 1, 'ASH_094': 3, 'ASH_096': 3, 'ASH_097': 2, 'ASH_099': 2, 'ASH_101': 1, 'ASH_103': 2, 'ASH_116': 3, 'ASH_118': 1, 'ASH_128': 1, 'ASH_139': 2, 'ASH_189': 3, 'ASH_191': 2, 'ASH_193': 3, 'ASH_197': 3, 'ASH_198': 2, 'ASH_199': 3, 'ASH_215': 3, 'ASH_218': 2, 'ASH_221': 2, 'ASH_243': 3, 'LOF_091': 1, 'SEC_185': 2} },
    spotAshLuke: { leader: 'ASH_005', base: 'ASH_024', deck: {'ASH_031': 1, 'ASH_059': 3, 'ASH_060': 1, 'ASH_061': 3, 'ASH_065': 2, 'ASH_066': 3, 'ASH_071': 3, 'ASH_072': 2, 'ASH_078': 2, 'ASH_088': 2, 'ASH_153': 1, 'ASH_156': 2, 'ASH_158': 3, 'ASH_159': 2, 'ASH_162': 2, 'ASH_163': 1, 'ASH_166': 3, 'ASH_184': 2, 'ASH_255': 3, 'JTL_051': 3, 'JTL_062': 2, 'LAW_047': 1, 'LAW_254': 3} },
    spotHmwTarkin: { leader: 'HMW_004', base: 'SEC_022', deck: {'ASH_048': 2, 'ASH_050': 2, 'ASH_072': 2, 'ASH_097': 2, 'ASH_098': 2, 'ASH_103': 2, 'ASH_133': 2, 'HMW_037': 1, 'HMW_059': 2, 'HMW_060': 3, 'HMW_061': 3, 'HMW_063': 2, 'HMW_066': 1, 'HMW_081': 2, 'HMW_085': 2, 'HMW_095': 2, 'HMW_113': 3, 'HMW_205': 1, 'HMW_206': 3, 'JTL_033': 2, 'JTL_043': 1, 'LAW_103': 1, 'LAW_171': 2, 'LOF_091': 1, 'SEC_080': 2, 'SHD_030': 2} },
    spotHmwChewbacca: { leader: 'HMW_009', base: 'HMW_029', deck: {'ASH_034': 1, 'ASH_108': 1, 'ASH_166': 2, 'HMW_045': 1, 'HMW_115': 2, 'HMW_116': 2, 'HMW_121': 3, 'HMW_127': 3, 'HMW_162': 1, 'HMW_163': 2, 'HMW_164': 1, 'HMW_168': 1, 'HMW_170': 2, 'HMW_171': 3, 'HMW_176': 2, 'HMW_177': 2, 'HMW_255': 3, 'HMW_257': 3, 'JTL_095': 2, 'JTL_096': 2, 'JTL_151': 2, 'JTL_164': 1, 'JTL_168': 2, 'LAW_056': 1, 'LAW_062': 2, 'LAW_146': 2, 'SEC_103': 1} },
  };
// The Icons 2027 Starter Box's two first-game decks: 30 cards each (min: what deckProblems asks of them). FFG prints no
// card list; these are Into_the_Swamp's https://swudb.com/deck/hBdSrycdTReh and /wjrvLaQscfNy (read 2026-12-29), each
// card by its IC27 printing where it has one (GUESSES).
export const INTRO = {
  ic27Leia: { leader: 'IC27_008', base: 'IC27_012', min: 30, deck: {'IC27_154': 1, 'IC27_161': 1, 'IC27_164': 1, 'IC27_169': 2, 'IC27_173': 3, 'IC27_175': 1, 'IC27_186': 1, 'IC27_188': 1, 'IC27_189': 3, 'IC27_190': 2, 'IC27_191': 2, 'IC27_192': 2, 'IC27_194': 1, 'ASH_207': 1, 'LAW_241': 1, 'LAW_254': 3, 'SEC_258': 2, 'SOR_237': 2} },
  ic27Vader: { leader: 'IC27_001', base: 'IC27_009', min: 30, deck: {'IC27_015': 2, 'IC27_016': 1, 'IC27_017': 2, 'IC27_022': 1, 'IC27_025': 1, 'IC27_027': 1, 'IC27_028': 1, 'IC27_030': 2, 'IC27_178': 3, 'IC27_180': 2, 'IC27_181': 1, 'IC27_182': 1, 'IC27_185': 1, 'ASH_049': 1, 'ASH_051': 2, 'ASH_239': 2, 'ASH_242': 2, 'LAW_097': 2, 'LAW_099': 1, 'LAW_131': 1} },
};
export const DECKS = { ...STARTERS, ...SAMPLES, ...SPOTLIGHTS, ...INTRO };
const NAMES = {
  luke: ['Starter: Luke Skywalker', 'The two-player starter deck: Luke Skywalker, Administrator\'s Tower, Vigilance, Cunning and Heroism. Rebels, shields and the Millennium Falcon.', '🟦'],
  shdMando: ['Starter: The Mandalorian', 'Shadows of the Galaxy\'s starter deck: The Mandalorian, Remote Village, Vigilance, Cunning and Heroism. Upgrades, shields and Grogu.', '⛑'],
  shdGideon: ['Starter: Moff Gideon', 'Shadows of the Galaxy\'s starter deck: Moff Gideon, Remnant Science Facility, Command, Vigilance and Villainy. Cheap Imperials that hit damaged units harder, and his Light Cruiser.', '🖤'],
  twiAhsoka: ['Starter: Ahsoka Tano', 'Twilight of the Republic\'s starter deck: Ahsoka Tano, Tipoca City, Aggression, Command and Heroism. Clones, Anakin and Captain Rex.', '🤍'],
  twiGrievous: ['Starter: General Grievous', 'Twilight of the Republic\'s starter deck: General Grievous, Lair of Grievous, Cunning, Command and Villainy. A droid army with his Wheel Bike.', '🦾'],
  vader: ['Starter: Darth Vader', 'The two-player starter deck: Darth Vader, Command Center, Aggression, Command and Villainy. Stormtroopers, TIE fighters and I Am Your Father.', '🟥'],
  hothLeia: ['Intro Battle: Hoth: Leia Organa', 'The Intro Battle: Hoth deck: Leia Organa and Echo Caverns, Command, Cunning and Heroism. Rebels defending Echo Base, the Millennium Falcon and an Ion Cannon.', '🟦'],
  hothVader: ['Intro Battle: Hoth: Darth Vader', 'The Intro Battle: Hoth deck: Darth Vader and Forward Command Post, Aggression, Vigilance and Villainy. Snowtroopers, AT-ATs and the Avenger.', '🟥'],
  sabine: ['Sample: Sabine Wren aggro', 'A built deck: Sabine Wren and Kestro City, cheap Aggression and Heroism units that hit the base early and often.', '🟧'],
  boba: ['Sample: Boba Fett cunning', 'A built deck: Boba Fett and Jedha City, bounty hunters, tricks and exhausting the opponent\'s units.', '🟨'],
  tarkin: ['Sample: Grand Moff Tarkin command', 'A built deck: Grand Moff Tarkin and Echo Base, Imperial troopers that grow with Experience tokens and resources.', '🟩'],
  ic27Leia: ['Icons 2027 Starter: Leia Organa', "The Icons 2027 Starter Box's first-game deck: Princess Leia and Mos Eisley, Cunning and Heroism, 30 cards.", '📦'],
  ic27Vader: ['Icons 2027 Starter: Darth Vader', "The Icons 2027 Starter Box's first-game deck: Darth Vader and City in the Clouds, Vigilance and Villainy, 30 cards.", '📦'],
  spotJtlBoba: ['Spotlight: Boba Fett', "The Jump to Lightspeed Spotlight Deck as printed: Boba Fett and Jabba's Palace, Aggression and Villainy, 50 cards.", '🔦'],
  spotJtlHan: ['Spotlight: Han Solo', "The Jump to Lightspeed Spotlight Deck as printed: Han Solo and Echo Base, Cunning and Heroism, 50 cards.", '🔦'],
  spotLofQuiGon: ['Spotlight: Qui-Gon Jinn', "The Legends of the Force Spotlight Deck as printed: Qui-Gon Jinn and Jedi Temple, Cunning and Heroism, 50 cards.", '🔦'],
  spotLofMaul: ['Spotlight: Darth Maul', "The Legends of the Force Spotlight Deck as printed: Darth Maul and Shadowed Undercity, Aggression and Villainy, 50 cards.", '🔦'],
  spotSecPadme: ['Spotlight: Padmé Amidala', "The Secrets of Power Spotlight Deck as printed: Padmé Amidala and Senate Rotunda, Cunning and Heroism, 50 cards.", '🔦'],
  spotSecChancellor: ['Spotlight: Chancellor Palpatine', "The Secrets of Power Spotlight Deck as printed: Chancellor Palpatine and Senate Rotunda, Vigilance and Villainy, 50 cards.", '🔦'],
  spotLawLeia: ['Spotlight: Leia Organa', "The A Lawless Time Spotlight Deck as printed: Leia Organa and Daimyo's Palace, Command and Heroism, 50 cards.", '🔦'],
  spotLawJabba: ['Spotlight: Jabba the Hutt', "The A Lawless Time Spotlight Deck as printed: Jabba the Hutt and Great Pit of Carkoon, Cunning and Villainy, 50 cards.", '🔦'],
  spotAshEmperor: ['Spotlight: Emperor Palpatine', "The Ashes of the Empire Spotlight Deck as printed: Emperor Palpatine and Emperor's Throne Room, Cunning and Villainy, 50 cards.", '🔦'],
  spotAshLuke: ['Spotlight: Luke Skywalker', "The Ashes of the Empire Spotlight Deck as printed: Luke Skywalker and Dragonsnake Bog, Vigilance and Heroism, 50 cards.", '🔦'],
  spotHmwTarkin: ['Spotlight: Grand Moff Tarkin', "The Homeworlds Spotlight Deck as printed: Grand Moff Tarkin and Senate Rotunda, Vigilance and Villainy, 50 cards.", '🔦'],
  spotHmwChewbacca: ['Spotlight: Chewbacca', "The Homeworlds Spotlight Deck as printed: Chewbacca and Dendroid Wilds, Command and Heroism, 50 cards.", '🔦'],
};
export const SAMPLE_KEYS = Object.keys(DECKS);
/** The default Trilogy decks of the two seats: within each three, one of each leader and base and no card over three. */
export const TRIO = [['luke', 'spotLawLeia', 'spotAshEmperor'], ['vader', 'spotLawJabba', 'spotAshLuke']];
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
// The four 2026 Twin Suns decks as sold. Three are from a fan transcription (a spreadsheet OCR'd from photos of the box
// lists: https://docs.google.com/spreadsheets/d/19rjKzdMnQ4H8UJsKGlXsOq_-cyWfDGM0u_CxAEk1yuo). Each was checked card by
// card against this version's data; two OCR slips are corrected (Improvised Tactics' "Maul 003" is TS26_030, "c-3po" is
// TS26_015). Master and Apprentice is from https://sw-unlimited-db.com/community/twin-suns-2026-precon-lists/ (read
// 2026-12-29), by card name; a name printed in more than one set takes the earliest.
Object.assign(TS_SPECS, {
  tsMaster: { leader: 'TS26_001', leader2: 'TS26_007', base: 'TS26_010', title: "2026 Twin Suns: Master and Apprentice", detail: "Count Dooku and Asajj Ventress with Dooku's Palace: the 2026 Twin Suns deck, 80 different cards (from a fan site's copy of the box list).", icon: '🟪',
    deck: {'JTL_033': 1, 'JTL_071': 1, 'JTL_191': 1, 'JTL_229': 1, 'LAW_097': 1, 'LOF_065': 1, 'LOF_110': 1, 'LOF_120': 1, 'SEC_033': 1, 'SEC_039': 1, 'SEC_091': 1, 'SEC_118': 1, 'SEC_123': 1, 'SEC_215': 1, 'SEC_217': 1, 'SEC_263': 1, 'SHD_029': 1, 'SHD_031': 1, 'SHD_071': 1, 'SHD_085': 1, 'SHD_131': 1, 'SOR_038': 1, 'SOR_071': 1, 'SOR_092': 1, 'SOR_122': 1, 'SOR_178': 1, 'SOR_186': 1, 'TS26_013': 1, 'TS26_015': 1, 'TS26_016': 1, 'TS26_017': 1, 'TS26_027': 1, 'TS26_033': 1, 'TS26_037': 1, 'TS26_038': 1, 'TS26_042': 1, 'TS26_043': 1, 'TS26_044': 1, 'TS26_045': 1, 'TS26_047': 1, 'TS26_048': 1, 'TS26_049': 1, 'TS26_050': 1, 'TS26_051': 1, 'TS26_052': 1, 'TS26_053': 1, 'TS26_054': 1, 'TS26_056': 1, 'TS26_060': 1, 'TS26_061': 1, 'TS26_073': 1, 'TS26_074': 1, 'TS26_075': 1, 'TS26_076': 1, 'TS26_077': 1, 'TS26_078': 1, 'TS26_079': 1, 'TS26_081': 1, 'TS26_083': 1, 'TWI_031': 1, 'TWI_033': 1, 'TWI_036': 1, 'TWI_079': 1, 'TWI_080': 1, 'TWI_081': 1, 'TWI_084': 1, 'TWI_085': 1, 'TWI_113': 1, 'TWI_180': 1, 'TWI_181': 1, 'TWI_183': 1, 'TWI_185': 1, 'TWI_187': 1, 'TWI_190': 1, 'TWI_207': 1, 'TWI_210': 1, 'TWI_229': 1, 'TWI_230': 1, 'TWI_238': 1, 'TWI_252': 1} },
  tsAggressive: { leader: 'TS26_002', leader2: 'TS26_004', base: 'TS26_011', title: "2026 Twin Suns: Aggressive Negotiations", detail: "Anakin Skywalker and Padmé Amidala with Executioner's Arena: the 2026 Twin Suns deck, 80 different cards (from a fan transcription of the box list).", icon: '🟧',
    deck: {'JTL_064': 1, 'JTL_068': 1, 'JTL_160': 1, 'JTL_170': 1, 'LAW_048': 1, 'LOF_059': 1, 'LOF_095': 1, 'LOF_144': 1, 'LOF_149': 1, 'LOF_162': 1, 'LOF_254': 1, 'SEC_048': 1, 'SEC_063': 1, 'SEC_111': 1, 'SEC_146': 1, 'SEC_176': 1, 'SEC_179': 1, 'SEC_254': 1, 'SHD_055': 1, 'SHD_105': 1, 'SHD_115': 1, 'SHD_153': 1, 'SOR_044': 1, 'SOR_095': 1, 'SOR_104': 1, 'SOR_148': 1, 'SOR_160': 1, 'TS26_014': 1, 'TS26_015': 1, 'TS26_017': 1, 'TS26_018': 1, 'TS26_019': 1, 'TS26_020': 1, 'TS26_023': 1, 'TS26_024': 1, 'TS26_025': 1, 'TS26_040': 1, 'TS26_041': 1, 'TS26_042': 1, 'TS26_043': 1, 'TS26_044': 1, 'TS26_045': 1, 'TS26_046': 1, 'TS26_047': 1, 'TS26_053': 1, 'TS26_054': 1, 'TS26_055': 1, 'TS26_056': 1, 'TS26_057': 1, 'TS26_060': 1, 'TS26_061': 1, 'TS26_062': 1, 'TS26_064': 1, 'TS26_066': 1, 'TS26_067': 1, 'TS26_068': 1, 'TS26_071': 1, 'TS26_072': 1, 'TS26_084': 1, 'TWI_043': 1, 'TWI_046': 1, 'TWI_050': 1, 'TWI_056': 1, 'TWI_070': 1, 'TWI_090': 1, 'TWI_091': 1, 'TWI_092': 1, 'TWI_106': 1, 'TWI_107': 1, 'TWI_109': 1, 'TWI_114': 1, 'TWI_129': 1, 'TWI_141': 1, 'TWI_142': 1, 'TWI_144': 1, 'TWI_149': 1, 'TWI_169': 1, 'TWI_173': 1, 'TWI_240': 1, 'TWI_251': 1} },
  tsImprovised: { leader: 'TS26_008', leader2: 'TS26_006', base: 'TS26_009', title: "2026 Twin Suns: Improvised Tactics", detail: "Rex and Ahsoka Tano with First Battle Memorial: the 2026 Twin Suns deck, 80 different cards (from a fan transcription of the box list).", icon: '🟨',
    deck: {'JTL_051': 1, 'JTL_151': 1, 'JTL_180': 1, 'LAW_045': 1, 'LAW_083': 1, 'LAW_246': 1, 'LOF_044': 1, 'LOF_192': 1, 'LOF_199': 1, 'LOF_207': 1, 'LOF_226': 1, 'SEC_043': 1, 'SEC_057': 1, 'SEC_058': 1, 'SEC_070': 1, 'SEC_200': 1, 'SEC_232': 1, 'SEC_233': 1, 'SHD_043': 1, 'SHD_146': 1, 'SHD_154': 1, 'SHD_166': 1, 'SHD_231': 1, 'SOR_045': 1, 'SOR_049': 1, 'SOR_065': 1, 'SOR_067': 1, 'SOR_077': 1, 'SOR_140': 1, 'SOR_141': 1, 'SOR_145': 1, 'SOR_150': 1, 'SOR_171': 1, 'SOR_173': 1, 'SOR_189': 1, 'SOR_193': 1, 'SOR_199': 1, 'SOR_204': 1, 'SOR_217': 1, 'SOR_221': 1, 'TS26_020': 1, 'TS26_030': 1, 'TS26_031': 1, 'TS26_032': 1, 'TS26_034': 1, 'TS26_035': 1, 'TS26_036': 1, 'TS26_037': 1, 'TS26_039': 1, 'TS26_041': 1, 'TS26_042': 1, 'TS26_043': 1, 'TS26_045': 1, 'TS26_047': 1, 'TS26_048': 1, 'TS26_062': 1, 'TS26_063': 1, 'TS26_065': 1, 'TS26_066': 1, 'TS26_067': 1, 'TS26_068': 1, 'TS26_069': 1, 'TS26_071': 1, 'TS26_076': 1, 'TS26_077': 1, 'TS26_078': 1, 'TS26_079': 1, 'TS26_080': 1, 'TS26_081': 1, 'TS26_082': 1, 'TS26_083': 1, 'TS26_084': 1, 'TWI_044': 1, 'TWI_052': 1, 'TWI_064': 1, 'TWI_146': 1, 'TWI_147': 1, 'TWI_171': 1, 'TWI_172': 1, 'TWI_174': 1} },
  tsBrothers: { leader: 'TS26_003', leader2: 'TS26_005', base: 'TS26_012', title: "2026 Twin Suns: Blood Brothers", detail: "Maul and Savage Opress with Sundari Palace: the 2026 Twin Suns deck, 80 different cards (from a fan transcription of the box list).", icon: '🟥',
    deck: {'JTL_119': 1, 'JTL_123': 1, 'JTL_184': 1, 'JTL_192': 1, 'JTL_224': 1, 'JTL_225': 1, 'LAW_054': 1, 'LAW_060': 1, 'LAW_070': 1, 'LAW_075': 1, 'LAW_081': 1, 'LAW_082': 1, 'LAW_135': 1, 'LAW_159': 1, 'LAW_173': 1, 'LAW_217': 1, 'LOF_081': 1, 'LOF_085': 1, 'LOF_107': 1, 'LOF_113': 1, 'LOF_116': 1, 'LOF_131': 1, 'LOF_136': 1, 'LOF_183': 1, 'LOF_210': 1, 'LOF_228': 1, 'SEC_079': 1, 'SEC_086': 1, 'SEC_140': 1, 'SEC_166': 1, 'SEC_226': 1, 'SHD_080': 1, 'SHD_084': 1, 'SHD_124': 1, 'SHD_134': 1, 'SHD_136': 1, 'SHD_172': 1, 'SHD_185': 1, 'SHD_244': 1, 'SOR_133': 1, 'SOR_134': 1, 'SOR_137': 1, 'SOR_219': 1, 'TS26_021': 1, 'TS26_022': 1, 'TS26_024': 1, 'TS26_025': 1, 'TS26_026': 1, 'TS26_027': 1, 'TS26_028': 1, 'TS26_029': 1, 'TS26_030': 1, 'TS26_051': 1, 'TS26_052': 1, 'TS26_053': 1, 'TS26_054': 1, 'TS26_056': 1, 'TS26_057': 1, 'TS26_058': 1, 'TS26_059': 1, 'TS26_060': 1, 'TS26_065': 1, 'TS26_066': 1, 'TS26_067': 1, 'TS26_068': 1, 'TS26_070': 1, 'TS26_071': 1, 'TS26_072': 1, 'TS26_074': 1, 'TS26_076': 1, 'TS26_077': 1, 'TS26_080': 1, 'TS26_081': 1, 'TS26_082': 1, 'TS26_083': 1, 'TWI_127': 1, 'TWI_132': 1, 'TWI_137': 1, 'TWI_166': 1, 'TWI_225': 1} },
});
export const TS_SAMPLE_KEYS = Object.keys(TS_SPECS);
export const TS_TILES = TS_SAMPLE_KEYS.map(k => ({ value: k, title: TS_SPECS[k].title, detail: TS_SPECS[k].detail, icon: TS_SPECS[k].icon, hint: TS_SPECS[k].detail }));
const tsBuilt = {};
function tsSample(k) {
  if (tsBuilt[k]) return tsBuilt[k];
  const s = TS_SPECS[k], seen = new Set(), deck = {};
  if (s.deck) return (tsBuilt[k] = { name: s.title, leader: s.leader, leader2: s.leader2, base: s.base, deck: { ...s.deck } });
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
  return DECKS[o.format === 'premier' ? PREMIER_KEYS[0] : 'luke'];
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
 * How many copies of a card, by its full name ("Luke Skywalker, Faithful Friend"), a deck may hold: 3, or what the card
 * says ("A deck can have up to 15 copies of this card", Swarming Vulture Droid: REG copies); Twin Suns: 1 (CR 12.2.2).
 */
export function copyLimit(nm, o = {}) {
  if (!moreCopies) moreCopies = new Map(Object.entries(REG.abil).filter(([id, a]) => a.copies && CARDS[id]).map(([id, a]) => [CARDS[id].n + (CARDS[id].sub ? `, ${CARDS[id].sub}` : ''), a.copies]));
  return moreCopies.get(nm) || (o.format === 'twinSuns' ? 1 : 3);
}
let moreCopies = null;   // built when first asked: cards.js fills REG after this module loads
/**
 * Which cards the formats allow: an update (a rotation, a suspension) is an edit here and nowhere else. Sources in
 * RULES-AUDIT.md. A card is Premier-legal if any printing of it (the same name and subtitle) is in premierSets; a
 * suspension covers every printing. JTL, LOF and SEC rotate out with Legacy of Skywalker (February 2027).
 */
export const LEGALITY = {
  checked: '2026-12-28',
  premierSets: ['JTL', 'LOF', 'IBH', 'SEC', 'LAW', 'ASH', 'HMW', 'IC27'],
  suspended: {
    premier: ['ASH_011', 'ASH_052', 'ASH_079', 'ASH_248', 'SEC_179'],   // Cad Bane, Chimaera, Koska Reeves, Neel, Aggressive Negotiations
    eternal: ['JTL_024'],   // Data Vault; Twin Suns too
  },
};
const cardKey = d => `${d.t}|${d.n}|${d.sub || ''}`;
let premierCards = null;
const inPremier = d => {
  if (!premierCards) premierCards = new Set(Object.values(CARDS).filter(c => LEGALITY.premierSets.includes(c.id.split('_')[0])).map(cardKey));
  return premierCards.has(cardKey(d));
};
/** Why cards of a deck are not allowed in the format: 'premier' (rotation and its suspensions), else Eternal's suspensions. */
export function legalityProblems(dk, format = 'eternal') {
  const premier = format === 'premier';
  const banned = new Set(LEGALITY.suspended[premier ? 'premier' : 'eternal'].map(id => CARDS[id] && cardKey(CARDS[id])));
  const out = [], rotated = [];
  for (const id of new Set([dk.leader, dk.leader2, dk.base, ...Object.keys(dk.deck || {})])) {
    const d = CARDS[id];
    if (!d) continue;
    const nm = d.n + (d.sub ? `, ${d.sub}` : '');
    if (banned.has(cardKey(d))) out.push(`${nm} is suspended in ${premier ? 'Premier' : format === 'twinSuns' ? 'Twin Suns' : 'Eternal'}.`);
    else if (premier && !inPremier(d)) rotated.push(nm);
  }
  if (rotated.length) out.push(`Not Premier-legal (rotated out, or never in Premier): ${rotated.slice(0, 4).join('; ')}${rotated.length > 4 ? ` and ${rotated.length - 4} more` : ''}. Choose Eternal to play them.`);
  return out;
}
/** The built-in decks that are Premier-legal: what the Premier card pool's lobby rows offer. */
export const PREMIER_KEYS = SAMPLE_KEYS.filter(k => !DECKS[k].min && !legalityProblems(DECKS[k], 'premier').length);
/**
 * What is wrong with a deck for this version (an empty list: it can be played). o.format 'twinSuns' (CR 12.2): exactly 2
 * different leaders whose leader sides are not Heroism and Villainy together, 1 base, at least 80 other cards, and one
 * copy of each card. o.format 'premier' also checks rotation and the Premier suspensions; with none given the deck is
 * checked as Eternal (any set), which every built-in and saved deck is played as.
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
  const min = (ts ? 80 : dk.min || 50) + (((B && REG.abil[dk.base]) || {}).minDeck || 0);
  if (total < min) out.push(`The deck has ${total} cards; it needs at least ${min}.`);
  const most = nm => copyLimit(nm, o);
  for (const [nm, k] of byName) if (k > most(nm)) out.push(`${k} copies of ${nm}: at most ${most(nm)}.`);
  return [...out, ...legalityProblems(dk, o.format)];
}

/**
 * Decisions this version had to guess: the page's <!?> tag and GUESSES.md (guesses.mjs). cards: the card ids concerned;
 * teki: Forceteki's code for the question (github.com/SWU-Karabast/forceteki, under server/game/).
 */
export const GUESSES = [
  { what: 'Icons 2027 Starter Box decks', why: 'FFG describes the two 30-card decks but prints no card list, so both are one player\'s decks published on swudb.com (Into_the_Swamp, 2026-11-08). They fit the official description (30 cards, one aspect plus Heroism or Villainy, no upgrades, uniques once, a Vigilance and a Cunning base), but no second source was found. The box\'s deckbuilding packs for games 2 to 4 are not offered', lookUp: 'the card list printed in the Starter Box, or a second published copy', cards: ['IC27_001', 'IC27_008'], teki: 'core/Game.ts', checked: 'has no lobby decks: nothing to compare' },
  { what: 'Twin Suns lobby decks', why: 'the official site publishes no full 2026 Twin Suns list, so three of the box decks (Aggressive Negotiations, Improvised Tactics, Blood Brothers) come from a fan transcription OCR\'d from photos of the box lists, with two OCR slips corrected (Improvised Tactics\' "Maul 003" read as TS26_030 Maul, One Last Lesson; "c-3po" as TS26_015); Master and Apprentice is a fan site\'s list of card names (sw-unlimited-db, 80 different cards), so which printing a reprinted card is was not stated. The two older sample decks stay, built here: Luke Skywalker and Leia Organa, Darth Vader and Grand Moff Tarkin, each with the first 80 different written Spark of Rebellion cards their aspects allow (no Villainy card in the heroes\' deck, no Heroism card in the villains\')', lookUp: 'an official Twin Suns starter or sample list, if one is published', teki: 'core/Game.ts', checked: 'has no lobby decks: nothing to compare' },
  { what: 'Twin Suns deck import', why: 'a SWU-DB JSON export\'s second leader is read from "secondleader" (or "secondLeader" / "leader2"); a deck with two leaders is checked by the Twin Suns deck rules and offered on the Twin Suns rows only', lookUp: 'a SWU-DB Twin Suns deck exported as JSON', teki: 'core/Game.ts', checked: 'reads no deck files: nothing to compare' },
  { what: 'Twin Suns: For a Cause I Believe In\'s one enemy base', why: '"for each Heroism card revealed this way, deal 1 damage to an enemy base" deals it all to one enemy base its player chooses, not split between bases', lookUp: 'the card\'s ruling for multiplayer', cards: ['SOR_152'], teki: 'core/Game.ts', checked: 'is two-player only: nothing to compare. Searched: CR 9.0, the card database and Forceteki\'s Twin Suns rulings, none of which names the card' },
  { what: 'Twin Suns: one player left', why: 'CR 12.7.1 ends the game with the phase in which a player was eliminated; when every player but one (or every player) is eliminated, this version ends it at once instead, as the lone player\'s turns could only change the result by destroying their own base', lookUp: 'a ruling on a lone player playing the phase out, if one is published', teki: 'core/Game.ts', checked: 'is two-player only: nothing to compare' },
  { what: 'Twin Suns: an empty deck eliminates a player', why: 'the player who last damaged the eliminated player\'s base heals 5 (CR 12.6.2); damage for drawing from an empty deck has no dealer, and nobody heals, not even a player who damaged that base earlier', lookUp: 'a ruling on who eliminated a player whose own empty deck finished their base', teki: 'core/Game.ts', checked: 'is two-player only: nothing to compare. Searched: CR 9.0 12.6.2 and Forceteki\'s Twin Suns rulings' },
  { what: 'Two defenders: "the defender"', why: 'when a unit attacks 2 units (Darth Maul) and has an ability that names "the defender" or "the defending unit" (gained through Support, Improvised Identity, an upgrade or an event), the ability applies to each of them, and a cost in it is paid once (Defoliator Tank); "the defending unit was defeated" is met by either. Corner the Prey still counts the damage on the first only. CR 9.0 and the card database say nothing about a second defender', lookUp: 'a ruling on abilities that name "the defending unit" while Darth Maul attacks two', cards: ['TWI_135', 'HMW_248', 'ASH_156'], teki: 'cards/09_HMW/units/DefoliatorTank.ts', checked: 'applies the ability to every defender (getAllTargets)' },
  { what: 'Twin Suns: a unit attacking 2 units of different opponents', why: 'Darth Maul\'s two units may belong to different opponents, who are then both defending players, following Karabast\'s judge ruling (Forceteki Twin Suns R60, not from Fantasy Flight Games); CR 9.0 speaks of one defending player. Excess Overwhelm damage goes to each owner\'s base, and Thrawn\'s Restore check looks at the first defender only', lookUp: 'a Fantasy Flight Games ruling on multiplayer attacks on two units', cards: ['TWI_135'], teki: 'core/attack/Attack.ts', checked: 'follows its judge ruling' },
  { what: 'Booster odds (draft and sealed)', why: 'the slots are published (1 leader, 1 base or token, 9 commons, 3 uncommons, 1 rare or legendary, 1 foil) and legendaries at about 1 pack in 8 to Twilight of the Republic and 1 in 5 after. Guessed: a rare leader in 1 pack of 6; the foil common 70%, uncommon 20%, rare 8%, legendary 2%; a rare base (to A Lawless Time) as likely as any one rare card in the rare slot; no common or uncommon twice in a pack except through the foil; no Special cards; the base slot always a common base', lookUp: 'per-slot pull rates from Fantasy Flight Games', teki: 'core/Game.ts', checked: 'opens no packs: nothing to compare. Searched: starwarsunlimited.com product and news pages, the Comprehensive Rules 9.0 and Event Guide 1.6, which give no odds' },
  { what: 'Trilogy: who takes the initiative in games 2 and 3', why: 'each game is set up like any other, with a random player choosing who has the initiative', lookUp: 'a ruling on setup between Trilogy games (CR 9.3.3 and the Event Guide say nothing)', teki: 'core/Game.ts', checked: 'plays no match: nothing to compare' },
  { what: 'Cards you look at', why: 'a card an ability lets you look at in your own deck (Thrawn, a search) stays listed under "You looked at" in your hidden panel until the round ends; cards seen in the other hand stay face up there while they stay in it', lookUp: 'nothing: a reminder on the page, not a rule', teki: 'cards/01_SOR/units/ViperProbeDroid.ts', checked: 'shows the hand once and keeps no list: this reminder is the page\'s own' },
  { what: 'Bots', why: 'the medium bot plays by rules of thumb (keep the hand, play the most expensive card it can, deploy its leader at once, attack what it can defeat, else the base); the easy bot answers at random. No tuning', lookUp: 'nothing: bot behaviour, not a rule', teki: 'core/Game.ts', checked: 'has no bots to compare with' },
];
