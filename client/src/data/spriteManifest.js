/**
 * spriteManifest.js
 *
 * The Gen 5 animated sprites (public/assets/optimized/pokemonSprites/<id>Front.gif / <id>Back.gif).
 * w / h are the file's own pixel size; the scene scales them with its width.
 */
export const SPRITES = {
  charizard: { name: 'Charizard', boost: 1.0, front: { w: 89, h: 91 }, back: { w: 98, h: 83 } },
  gengar:    { name: 'Gengar',    boost: 1.1, front: { w: 79, h: 65 }, back: { w: 73, h: 64 } },
  pikachu:   { name: 'Pikachu',   boost: 1.45, front: { w: 51, h: 46 }, back: { w: 41, h: 47 } },
  umbreon:   { name: 'Umbreon',   boost: 1.4, front: { w: 44, h: 51 }, back: { w: 50, h: 51 } },
}

export const spriteUrl = (id, facing) => `/assets/optimized/pokemonSprites/${id}${facing === 'back' ? 'Back' : 'Front'}.gif`

/* Where each Pokémon's feet stand in the scene picture (fractions of its width / height), and how much its sprite
 * is enlarged relative to the scene width (256 px = the original game screen). `boost` (above) makes small Pokémon bigger. */
export const STANDS = {
  opponent: { x: 0.76, y: 0.62, scale: 0.72, facing: 'front' },
  player:   { x: 0.25, y: 0.955, scale: 1.2, facing: 'back' },
}
