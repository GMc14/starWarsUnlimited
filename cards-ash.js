/**
 * cards-ash.js — Ashes of the Empire (ASH): every card's abilities, registered in REG.abil like cards.js (see its header
 * for an entry's shape). Forceteki (server/game/cards/08_ASH) was read for each card. The set is long, so its entries
 * are in four files by card number, loaded here:
 *   cards-ash-1.js  ASH_001–066 (leaders, bases, Vigilance and the first multi-aspect units)
 *   cards-ash-2.js  ASH_067–140
 *   cards-ash-3.js  ASH_141–200
 *   cards-ash-4.js  ASH_201–264
 * No ASH card reprints an earlier set. Preparation is first printed here (ASH_228); Icons 2027's reprint reuses it.
 *
 * Engine pieces this set brings (core.js / rules.js), for every later set:
 *   Advantage tokens   c.adv on a unit: +1/+0 each, all defeated when that unit's attack or defense ends (giveAdv)
 *   Support            "When you play this unit, you may attack with another unit. It gains this unit's other abilities
 *                      for this attack." (a leader's: when you deploy it)
 *   Mandalorian tokens ASH_T01, a 2/2 Shielded token unit (mandalorians)
 */
import './cards-ash-1.js';
import './cards-ash-2.js';
import './cards-ash-3.js';
import './cards-ash-4.js';
