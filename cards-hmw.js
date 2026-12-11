/**
 * cards-hmw.js — Homeworlds (HMW): every card's abilities, registered in REG.abil like cards.js (see its header for an
 * entry's shape). Written from the printed text; Forceteki (server/game/cards/09_HMW) was checked for the leaders and
 * the cards whose wording leaves a choice open (Asajj Ventress, Omega, Maul, Grand Moff Tarkin, Mysterious
 * Disappearance, Breach, Greater Sarlacc, Kelnacca). The set is long, so its entries are in three files by card
 * number, loaded here:
 *   cards-hmw-1.js  HMW_001–090 (leaders, bases, the multi-aspect cards and Vigilance)
 *   cards-hmw-2.js  HMW_091–180
 *   cards-hmw-3.js  HMW_181–272
 * Reprints of earlier cards (same name, subtitle and text) reuse their first printing's entry (REPRINTS below, as
 * cards-ic27.js does): Devotion, Pounce. The bases that reprint JTL's (Shield Generator Complex, Theed Palace, Mos
 * Eisley) have no text.
 *
 * Engine pieces this set brings (core.js / rules.js), for every later set:
 *   Weakness tokens    HMW_T02, a token upgrade kept as c.wk: -1/-1 each (core.js giveWeak; upgradesOn k 'wk');
 *                      hasTokenUp(u); tokensGivenThisPhase(p) ("if you gave a token upgrade to a unit this phase")
 *   Beast tokens       HMW_T03, a 3/3 ground Creature token unit (core.js BEAST, beasts)
 *   Fortify            an upgrade with Fortify attaches to its controller's base (rules.js upgradeHosts); its entry's
 *                      stat / when / costMod work from there (core.js sources), its actions are its controller's
 *                      (listAbilities), action cost defeatThis; core.js baseUpgrades(p)
 *   prePay             { max(p, u), run(p, u, cost) }: "while playing this unit, you may …; for each, it costs N less"
 *                      (Greater Sarlacc, The Marauder: rules.js canPlay / playCard)
 *   basePrevent        (src, p, n) → true: prevent all of that damage to a base (Alliance Shield Generator)
 *   saveBaseUp         "if an upgrade on your base would be defeated, you may defeat this unit instead" (Rampart)
 *   ambushBases        friendly units can attack bases while using Ambush (Fett's Firespray: rules.js ambush)
 *   ignoreAsp          a play option: ignore the penalties of these aspects (Osha: ['Villainy'])
 *   ownTraits(u)       a card's own extra traits, in or out of play (Zam Wesell); fx { k: 'loseTrait', q, t }: the
 *                      cards q controls or owns lose a trait (The First Legion); fx { k: 'loseKw', u, kw } (Teeka)
 *   dmgPlus            "a friendly ability may deal that much damage plus 1 instead" (Ty Yorrick: core.js damage)
 *   unitsReady(s, p)   friendly units (tokens too) enter play ready (Ritual Dragon)
 */
import { A } from './cards.js';
import './cards-hmw-1.js';
import './cards-hmw-2.js';
import './cards-hmw-3.js';

const REPRINTS = { HMW_096: 'SOR_070', HMW_239: 'LOF_224' };
for (const [id, old] of Object.entries(REPRINTS)) if (A[old]) A[id] = A[old];
export { REPRINTS };
