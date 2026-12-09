One file per later set, `<set code in lower case>-test.js` (shd-test.js, twi-test.js, …), run by `../set-tests.mjs`
(part of `npm test`). Import the helpers from `../test-kit.js` and write `test(...)` cases; do not call `done()`.
