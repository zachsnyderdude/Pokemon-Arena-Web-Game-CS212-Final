/**
 * moveAnimations.js
 *
 * Which animation each move card plays in the battle scene (see data/battleChoreography.js), and the
 * colours of each element. Every move id in public/assets/cards.json has an entry
 * (scripts/checkMoveAnimations.js checks that). [choreography, options]:
 *   count  how many projectiles / particles   shape  'orb' | 'bolt' | 'star' | 'ring' | 'flame' | 'slime'
 *   speed  < 1 is faster                      shake  shake the whole scene on impact
 */
export const ELEMENT_COLOURS = {
  fire: '#ff7a1a', electric: '#ffe033', ghost: '#8b5cf6', poison: '#b24fd6', dark: '#4b3a6b',
  flying: '#9ec5ff', normal: '#e5e7eb', psychic: '#ff6fa8', dragon: '#5b6cff', water: '#4aa8ff',
  grass: '#4ade80', fighting: '#e0523f', steel: '#b8c4d4', fairy: '#ffb3dd', ice: '#9be8ff',
  ground: '#c9a15b', rock: '#b8a06a', bug: '#a3c94a',
}

export const MOVE_ANIMATIONS = {
  // ── physical contact: rush at the target ──
  tackle: ['lunge'], takeDown: ['lunge', { shake: true }], headbutt: ['lunge'], scratch: ['slash'],
  quickAttack: ['lunge', { speed: 0.55 }], voltTackle: ['lunge', { shake: true }], wildCharge: ['lunge', { shake: true }],
  gigaImpact: ['lunge', { shake: true, speed: 1.3 }], flameCharge: ['lunge', { speed: 0.8 }],
  nuzzle: ['lunge', { speed: 1.2 }], playRough: ['lunge'], psychoShift: ['statusCast', { shape: 'ring' }],
  agility: ['lunge', { speed: 0.5 }],
  // ── slashing / biting / swinging ──
  dragonClaw: ['slash'], shadowClaw: ['slash'], ironTail: ['slash'], poisonJab: ['slash'], shadowPunch: ['lunge'],
  hex: ['slash'], lick: ['lunge', { speed: 1.2 }], bite: ['slash'], crunch: ['slash'], knockOff: ['slash'],
  throatChop: ['slash'], foulPlay: ['slash'], spark: ['lunge'],
  // ── ranged: a ball, bolt or stream travels to the target ──
  ember: ['projectile', { shape: 'flame', count: 3 }], fireBlast: ['projectile', { shape: 'flame', count: 1, big: true }],
  flamethrower: ['projectile', { shape: 'flame', count: 7 }], heatWave: ['projectile', { shape: 'flame', count: 6, big: true }],
  hurricane: ['projectile', { shape: 'ring', count: 4 }], shadowBall: ['projectile', { shape: 'orb', big: true }],
  sludgeBomb: ['projectile', { shape: 'slime', big: true }], sludgeWave: ['projectile', { shape: 'slime', count: 4 }],
  acidSpray: ['projectile', { shape: 'slime', count: 6 }], darkPulse: ['projectile', { shape: 'ring', count: 3 }],
  electroBall: ['projectile', { shape: 'orb', big: true }], chargeBeam: ['beam', { thin: true }],
  thunderbolt: ['projectile', { shape: 'bolt' }], voltSwitch: ['projectile', { shape: 'orb' }],
  round: ['projectile', { shape: 'star', count: 3 }], sonicBoom: ['projectile', { shape: 'ring', count: 2 }],
  swift: ['projectile', { shape: 'star', count: 6 }], spitUp: ['projectile', { shape: 'orb', big: true }],
  toxic: ['projectile', { shape: 'slime', count: 2 }], razorWind: ['projectile', { shape: 'ring', count: 2 }],
  snarl: ['projectile', { shape: 'ring', count: 3 }], hyperVoice: ['projectile', { shape: 'ring', count: 4 }],
  airCutter: ['projectile', { shape: 'ring', count: 2 }], airSlash: ['projectile', { shape: 'ring', count: 2 }],
  dragonPulse: ['projectile', { shape: 'orb', big: true }],
  // ── big beams ──
  hyperBeam: ['beam', { shake: true }], blastBurn: ['beam', { shake: true }], overheat: ['beam', { shake: true }],
  // ── flying / vortex ──
  fly: ['flyBy'], aerialAce: ['flyBy', { speed: 0.7 }], fireSpin: ['vortex'],
  // ── status / debuffs aimed at the target ──
  confuseRay: ['statusCast', { shape: 'orb' }], curse: ['statusCast', { shape: 'orb' }], hypnosis: ['statusCast', { shape: 'ring' }],
  spite: ['statusCast', { shape: 'orb' }], taunt: ['statusCast', { shape: 'ring' }], umbreonTaunt: ['statusCast', { shape: 'ring' }],
  torment: ['statusCast', { shape: 'orb' }], willOWisp: ['statusCast', { shape: 'flame' }], perishSong: ['statusCast', { shape: 'ring' }],
  toxicSpikes: ['statusCast', { shape: 'slime' }], thunderWave: ['statusCast', { shape: 'bolt' }], charm: ['statusCast', { shape: 'star' }],
  growl: ['statusCast', { shape: 'ring' }], leer: ['statusCast', { shape: 'orb' }], scaryFace: ['statusCast', { shape: 'orb' }],
  // ── buffs on the user ──
  nastyPlot: ['selfBuff'], calmMind: ['selfBuff'], charge: ['selfBuff'], doubleTeam: ['selfBuff', { copies: true }],
  defenseCurl: ['selfBuff'], lightScreen: ['selfBuff'], electricTerrain: ['selfBuff'], moonlight: ['selfBuff'], refresh: ['selfBuff'],
  copyCat: ['selfBuff', { copies: true }],
}

/** [choreography, options] for a move; a sensible default if the move is not listed. */
export function animationFor(moveId, card) {
  const found = MOVE_ANIMATIONS[moveId]
  if (found) return [found[0], found[1] || {}]
  const t = card?.cardType || ''
  if (t === 'attack') return ['lunge', {}]
  if (t === 'specialAttack') return ['projectile', { shape: 'orb' }]
  return ['selfBuff', {}]
}
