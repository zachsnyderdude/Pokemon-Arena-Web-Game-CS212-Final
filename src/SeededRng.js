/**
 * Small seeded random generator (mulberry32). The same seed always gives the same sequence, so two
 * copies of a game that start from the same seed deal the same decks (online play, the tutorial).
 */
function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

module.exports = { seededRng };
