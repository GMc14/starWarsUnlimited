/** status-test.js: status.json (the lobby's admin Status tab) against the card data. Run: node status-test.js (--write to recount) */
import { checkStatus } from '../common/party/status-check.js';
import './rules.js';
import { CARDS, SETS, PLAYABLE } from './cards-data.js';
import { implemented } from './data.js';

checkStatus(new URL('./status.json', import.meta.url), SETS.map(([code, name]) => {
  // tokens (_T…) are played by the rules, not as cards with abilities
  const ids = Object.keys(CARDS).filter(id => id.startsWith(`${code}_`) && !/_T\d+$/.test(id));
  return { group: 'Sets', name, total: ids.length, done: PLAYABLE.includes(code) ? ids.filter(implemented).length : 0 };
}));
