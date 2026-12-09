/**
 * set-tests.mjs — runs set-tests/<set>-test.js, one file per later set (Shadows of the Galaxy onwards), in release
 * order. A file imports what it needs from ../test-kit.js and only calls test(...); this runner prints the counts.
 * Run one set: node set-tests.mjs shd
 */
import { readdirSync } from 'node:fs';
import { SETS } from './cards-data.js';
import { done } from './test-kit.js';

const order = SETS.map(([code]) => code.toLowerCase());
const only = process.argv[2];
const files = readdirSync(new URL('./set-tests/', import.meta.url)).filter(f => f.endsWith('-test.js'))
  .filter(f => !only || f === `${only}-test.js`)
  .sort((a, b) => order.indexOf(a.replace('-test.js', '')) - order.indexOf(b.replace('-test.js', '')));
for (const f of files) await import(`./set-tests/${f}`);
done(`set tests (${files.length} file${files.length === 1 ? '' : 's'})`);
