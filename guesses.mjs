/**
 * guesses.mjs — writes GUESSES.md, the one list of every guess this version makes (rulings it could not settle,
 * simplifications, scope and bot decisions), from `GUESSES` in data.js, the same list the page's <!?> tag shows.
 * Each guess links to the card's SWU-DB page (official text and rulings) and to Forceteki's code for it (a second
 * opinion: github.com/SWU-Karabast/forceteki). Run `node guesses.mjs` after editing GUESSES; rules-test.js fails
 * while GUESSES.md is out of date. The writing is common/cards/lcg/tools/guesses.mjs.
 */
import { guessesMd as lcgGuessesMd, writeGuesses } from '../common/cards/lcg/tools/guesses.mjs';
import { CARDS } from './cards-data.js';
import { GUESSES } from './data.js';

export const dbLink = id => `https://swudb.com/card/${id.replace('_', '/')}`;
export const tekiLink = path => `https://github.com/SWU-Karabast/forceteki/blob/main/server/game/${path}`;

export const guessesMd = () => lcgGuessesMd({
  title: 'Star Wars: Unlimited',
  guesses: GUESSES,
  name: k => CARDS[k] && CARDS[k].n,
  cardPage: dbLink,
  after: g => `\n   Forceteki: ${g.checked ? `${g.checked} ` : ''}([${g.teki}](${tekiLink(g.teki)})).`,
  noCards: ['Every card guess has been settled against Forceteki (2026-12-09).'],
  intro: [
    'Every decision this version makes where the Comprehensive Rules or an official ruling do not settle the question,',
    'with the simplifications, scope and bot decisions. Written by `node guesses.mjs` from `GUESSES` in `data.js` (the',
    'page\'s `<!?>` tag shows the same list); do not edit by hand. To settle one: check the card\'s SWU-DB page (text and',
    'rulings) and the Comprehensive Rules, change the code if needed, and take the entry out of `GUESSES`.',
  ],
});

writeGuesses(import.meta.url, guessesMd, GUESSES.length);
