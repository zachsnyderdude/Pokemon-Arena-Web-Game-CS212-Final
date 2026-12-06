/**
 * Checks that every attack / defense move in public/assets/cards.json has an entry in
 * client/src/data/moveAnimations.js (the battle-scene animation table).  Run: node scripts/checkMoveAnimations.js
 */
const fs = require('fs');
const path = require('path');

const cards = require('../public/assets/cards.json');
const src = fs.readFileSync(path.join(__dirname, '..', 'client', 'src', 'data', 'moveAnimations.js'), 'utf8');

const ids = [];
for (const [section, cardsById] of Object.entries(cards)) {
  if (!section.endsWith('Cards') || section === 'itemCards') continue;
  for (const [id, card] of Object.entries(cardsById)) {
    if (/ttack|efense/.test(card.cardType)) ids.push(id);
  }
}
const missing = ids.filter((id) => !src.includes(' ' + id + ':'));
console.log(`${ids.length} moves checked, ${missing.length} without an animation${missing.length ? ': ' + missing.join(', ') : ''}`);
process.exit(missing.length ? 1 : 0);
