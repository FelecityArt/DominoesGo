/* Loads the browser game engine and AI into Node, so the tests and the
 * evaluation run exactly the code the web page runs.
 *
 * seed(n) swaps Math.random for a seeded generator (mulberry32), which makes
 * every deal and every AI decision reproducible.
 */
'use strict';
const path = require('path');

globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'engine.js'));
require(path.join(__dirname, '..', 'js', 'ai.js'));

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seed(n) { Math.random = mulberry32(n); }

module.exports = { DG: globalThis.DG, seed };
