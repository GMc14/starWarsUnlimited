/**
 * guesses.mjs — writes GUESSES.md, the one list of every guess this version makes (rulings it could not settle,
 * simplifications, scope and bot decisions), from `GUESSES` in data.js, the same list the page's <!?> tag shows.
 * Each guess links to the card's SWU-DB page (official text and rulings) and to Forceteki's code for it (a second
 * opinion: github.com/SWU-Karabast/forceteki). Run `node guesses.mjs` after editing GUESSES; rules-test.js fails
 * while GUESSES.md is out of date.
 */
import { writeFileSync } from 'node:fs';
import { CARDS } from './cards-data.js';
import { GUESSES } from './data.js';

export const dbLink = id => `https://swudb.com/card/${id.replace('_', '/')}`;
export const tekiLink = path => `https://github.com/SWU-Karabast/forceteki/blob/main/server/game/${path}`;

export function guessesMd() {
  const line = (g, n) => {
    const cards = (g.cards || []).map(k => `[${CARDS[k] ? CARDS[k].n : k}](${dbLink(k)})`).join(', ');
    return `${n}. **${g.what}**: ${g.why}.\n   Look up: ${g.lookUp}.${cards ? `\n   Cards: ${cards}.` : ''}\n   Forceteki: ${g.checked ? `${g.checked} ` : ''}([${g.teki}](${tekiLink(g.teki)})).`;
  };
  const general = GUESSES.filter(g => !(g.cards || []).length), cards = GUESSES.filter(g => (g.cards || []).length);
  return [
    '# Star Wars: Unlimited — guesses',
    '',
    'Every decision this version makes where the Comprehensive Rules or an official ruling do not settle the question,',
    'with the simplifications, scope and bot decisions. Written by `node guesses.mjs` from `GUESSES` in `data.js` (the',
    'page\'s `<!?>` tag shows the same list); do not edit by hand. To settle one: check the card\'s SWU-DB page (text and',
    'rulings) and the Comprehensive Rules, change the code if needed, and take the entry out of `GUESSES`.',
    '',
    `## Rules and scope (${general.length})`,
    '',
    ...general.map((g, i) => line(g, i + 1)),
    '',
    ...(cards.length ? [`## Cards (${cards.length})`, '', ...cards.map((g, i) => line(g, i + 1)), ''] : ['Every card guess has been settled against Forceteki (2026-12-09).', '']),
  ].join('\n');
}

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  writeFileSync(new URL('./GUESSES.md', import.meta.url), guessesMd());
  console.log(`GUESSES.md: ${GUESSES.length} guesses`);
}
