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
 *   Advantage tokens   c.adv on a unit: +1/+0 each, all defeated when that unit's attack or defense ends (core.js giveAdv(u,
 *                      n = 1); advAttackEnds, called by rules.js doAttack after the 'attackEnds' window). An upgrade:
 *                      isUpgraded, upgradesOn ({ k: 'adv', v: `adv${u}` }), defeatUpgrade. Entry key advStay: true
 *                      ("Advantage tokens on friendly units lose all abilities", Eviscerator): they stay on its
 *                      controller's units. Event 'tokenUpgradeDefeated' { u: host, k: 'ex' | 'sh' | 'adv', n, ctrl }:
 *                      token upgrades defeated (defeatUpgrade, Advantage at attack end); upgrade cards: 'upgradeDefeated'.
 *                      Event 'tokenGiven' { u, k, n } after giveExp / giveShield / giveAdv.
 *   Support            "When you play this unit, you may attack with another unit. It gains this unit's other abilities
 *                      for this attack." (a leader's: when you deploy it). rules.js support(s): a trigger in the When
 *                      Played / When Deployed window like Ambush. The attack has g.atk.o.sup = the Support unit and borrows
 *                      its printed keywords but Support, its attack / combat / completes / defeats functions, its `when`
 *                      entries on 'attackEnds' (run with c.me = the attacker) and its stat(src, u) with src = the attacker
 *                      (so write "while attacking" stats as `(s, u) => G().atk && G().atk.u === s && …`).
 *                      Any attack can borrow a card's abilities the same way: attackWith(p, { sup: uid }) (the card may be
 *                      out of play: Improvised Identity); rules.js supportKw(uid) gives the keywords borrowed.
 *   Mandalorian tokens ASH_T01 = core.js MANDALORIAN, a 2/2 Shielded token unit: mandalorians(p, n = 1, o); createToken
 *                      gives any Shielded token its Shield.
 */
import './cards-ash-1.js';
import './cards-ash-2.js';
import './cards-ash-3.js';
import './cards-ash-4.js';
