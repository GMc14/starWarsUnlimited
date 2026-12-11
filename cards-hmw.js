/**
 * cards-hmw.js — Homeworlds (HMW): every card's abilities, registered in REG.abil like cards.js (see its header for an
 * entry's shape). Forceteki (server/game/cards/09_HMW) was read for each card. The set is long, so its entries are in
 * three files by card number, loaded here:
 *   cards-hmw-1.js  HMW_001–090 (leaders, bases, the multi-aspect cards and Vigilance)
 *   cards-hmw-2.js  HMW_091–180
 *   cards-hmw-3.js  HMW_181 onwards
 * A reprint of an earlier card (same name, subtitle and text) reuses its entry (REPRINTS in each file).
 *
 * Engine pieces this set brings (core.js / rules.js), for every later set:
 *   Weakness tokens    HMW_T02, a token upgrade: -1/-1 each (core.js giveWeak)
 *   Beast tokens       HMW_T03, a 3/3 ground Creature token unit (core.js beasts)
 *   Fortify            an upgrade with Fortify attaches to its controller's base, not a unit
 */
import './cards-hmw-1.js';
import './cards-hmw-2.js';
import './cards-hmw-3.js';
