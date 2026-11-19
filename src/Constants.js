/**
 * Game constants for Pokémon Arena!
 * Derived strictly from SPECS.md / SPECS_RULES.md
 */

const Phases = Object.freeze({
  SETUP: 'SETUP',
  UPKEEP: 'UPKEEP',
  MAIN: 'MAIN',
  ATTACK: 'ATTACK',
  DEFENSE: 'DEFENSE',
  TURN_END: 'TURN_END',
  GAME_OVER: 'GAME_OVER'
});

const CardTypes = Object.freeze({
  ATTACK_MOVE: 'ATTACK_MOVE',
  DEFENSE_MOVE: 'DEFENSE_MOVE',
  ITEM: 'ITEM'
});

const MoveSubTypes = Object.freeze({
  ATTACK: 'ATTACK',
  SPECIAL_ATTACK: 'SPECIAL_ATTACK',
  DEFENSE: 'DEFENSE',
  SPECIAL_DEFENSE: 'SPECIAL_DEFENSE'
});

const Elements = Object.freeze({
  FIRE: 'FIRE',
  WATER: 'WATER',
  GRASS: 'GRASS',
  ELECTRIC: 'ELECTRIC',
  FLYING: 'FLYING',
  DRAGON: 'DRAGON',
  GHOST: 'GHOST',
  POISON: 'POISON',
  DARK: 'DARK',
  STEEL: 'STEEL',
  FAIRY: 'FAIRY',
  PSYCHIC: 'PSYCHIC',
  NORMAL: 'NORMAL'
});

const StatusEffects = Object.freeze({
  BLEED: 'BLEED',
  BURN: 'BURN',
  PARALYSIS: 'PARALYSIS',
  FROZEN: 'FROZEN',
  POISON: 'POISON',
  CONFUSION: 'CONFUSION',
  SLEEP: 'SLEEP'
});

const Tokens = Object.freeze({
  ATTACK_BOOST: 'ATTACK_BOOST',
  ATTACK_DRAIN: 'ATTACK_DRAIN',
  DEFENSE_BOOST: 'DEFENSE_BOOST',
  DEFENSE_DRAIN: 'DEFENSE_DRAIN',
  EP_BOOST: 'EP_BOOST',
  EP_DRAIN: 'EP_DRAIN',
  AP_BOOST: 'AP_BOOST',
  AP_DRAIN: 'AP_DRAIN'
});

const PokemonNames = Object.freeze({
  CHARIZARD: 'Charizard',
  GENGAR: 'Gengar',
  PIKACHU: 'Pikachu',
  UMBREON: 'Umbreon'
});

const StatTypes = Object.freeze({
  ATTACK: 'attack',
  SPECIAL_ATTACK: 'specialAttack',
  DEFENSE: 'defense',
  SPECIAL_DEFENSE: 'specialDefense'
});

const Rules = Object.freeze({
  STARTING_HP: 20,
  MAX_HP_CAP: 30, // Starting HP (20) + 10
  STARTING_EP: 5,
  STARTING_AP: 5,
  STARTING_HAND_SIZE: 5,
  MAX_HAND_SIZE: 5,
  
  // Deck composition
  DECK_TOTAL_CARDS: 60,
  DECK_ATTACK_MOVES: 20, // 10 Attack, 10 Sp Attack
  DECK_PHYSICAL_ATTACK_MOVES: 10,
  DECK_SPECIAL_ATTACK_MOVES: 10,
  DECK_DEFENSE_MOVES: 12, // 6 Defense, 6 Sp Defense
  DECK_PHYSICAL_DEFENSE_MOVES: 6,
  DECK_SPECIAL_DEFENSE_MOVES: 6,
  DECK_ITEM_CARDS: 28,

  // Card pools the deck is drawn from. Each Pokémon has 16 specific cards
  // (5 Atk, 5 Sp Atk, 3 Def, 3 Sp Def). The shared General pool has 18 cards
  // and the Item pool has 32; every deck randomly keeps 16 General and 28 Item
  // cards so it is always 60 cards.
  DECK_GENERAL_CARDS: 16,
  // How many General cards of each card type a deck keeps (5 + 5 + 3 + 3 = 16)
  DECK_GENERAL_BY_TYPE: Object.freeze({ attack: 5, specialAttack: 5, defense: 3, specialDefense: 3 }),
  GENERAL_POOL_SIZE: 18,
  ITEM_POOL_SIZE: 32,
  // Per type: how many Pokémon-specific + how many General cards go in a deck
  DECK_PER_TYPE_SPECIFIC: 5,   // Atk and Sp Atk (Def and Sp Def use 3)
  DECK_PER_TYPE_GENERAL: 5,    // Atk and Sp Atk (Def and Sp Def use 3)

  // Standard level-up cost
  LEVEL_UP_EP_COST: 5,
  LEVEL_UP_AP_COST: 5,

  // Rare Candy overrides the level-up cost
  RARE_CANDY_EP_COST: 3,
  RARE_CANDY_AP_COST: 3,

  // Copy Cat: copies the opponent's last-used defense card, at +1 AP
  COPY_CAT_EXTRA_AP: 1,

  // Mat Limits
  MAT_MAX_ATTACK_MOVES: 4,
  MAT_MAX_DEFENSE_MOVES: 2,

  // Economy & Costs
  MOVE_PLACE_EP_COST: 2,
  MOVE_PLACE_AP_GAIN: 1,
  CARD_SELL_EP_GAIN: 1,
  CARD_SELL_AP_GAIN: 1,
  EXTRA_CARD_EP_COST: 3,
  REFINE_EP_COST: 5,
  MAX_RESOURCE_EXCHANGE_PER_TURN: 5,
  DAMAGE_DEALT_EP_GAIN: 1,

  // Upkeep Gains
  UPKEEP_EP_GAIN: 3,
  UPKEEP_AP_GAIN: 2,

  // Stat limits
  MIN_STAT_VALUE: 0,
  MAX_STAT_VALUE: 6,
  MAX_LEVEL: 8,
  LEVEL_UP_HEAL_HP: 3,
  MAX_TOTAL_STAT_POINTS: 12,

  // Type matchup modifiers
  TYPE_ADVANTAGE_MODIFIER: 2,
  TYPE_DISADVANTAGE_MODIFIER: -2,
  TYPE_NEUTRAL_MODIFIER: 0
});

module.exports = {
  Phases,
  CardTypes,
  MoveSubTypes,
  Elements,
  StatusEffects,
  Tokens,
  PokemonNames,
  StatTypes,
  Rules
};
