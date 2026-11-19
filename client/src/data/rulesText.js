/**
 * rulesText.js
 *
 * Rule wording shared by the mat tooltips and the card overlay tooltips.
 * Text is copied from SPECS.md (sections 5, 6, 8, 9).
 */
import { StatCalculator } from '../engine'


export const STATUS_DETAILS = {
  bleed:     { label: 'Bleed',     desc: 'Take 1 damage during upkeep. If already bleeding, take 1 additional damage (stacks up to 3).' },
  burn:      { label: 'Burn',      desc: 'Take 1 damage during upkeep, and cannot use bonuses from Stats.' },
  paralysis: { label: 'Paralysis', desc: 'Must spend 1 additional AP to use attack and defense moves.' },
  frozen:    { label: 'Frozen',    desc: 'Does not receive effects from Boost Tokens and gains 1 less EP.' },
  poison:    { label: 'Poison',    desc: 'Take 1 damage during upkeep, and cannot gain HP.' },
  confusion: { label: 'Confusion', desc: 'Cannot use the same move twice in a row.' },
  sleep:     { label: 'Sleep',     desc: 'Attacks cannot benefit from Typing advantages.' },
}

export const TOKEN_DETAILS = {
  attackBoost:  { label: 'Attack Boost',  desc: 'Next attack deals 1 additional damage, then discard.' },
  attackDrain:  { label: 'Attack Drain',  desc: 'Next attack deals 1 less damage, then discard.' },
  defenseBoost: { label: 'Defense Boost', desc: 'Next defense blocks 1 additional damage, then discard.' },
  defenseDrain: { label: 'Defense Drain', desc: 'Next defense blocks 1 less damage, then discard.' },
  epBoost:      { label: 'EP Boost',      desc: 'Gain 2 additional EP during next upkeep, then discard.' },
  epDrain:      { label: 'EP Drain',      desc: 'Gain 1 less EP during next upkeep, then discard.' },
  apBoost:      { label: 'AP Boost',      desc: 'Gain 2 additional AP during next upkeep, then discard.' },
  apDrain:      { label: 'AP Drain',      desc: 'Gain 1 less AP during next upkeep, then discard.' },
}

export const STAT_LABEL = {
  attack:         'Attack',
  specialAttack:  'Sp Atk',
  defense:        'Defense',
  specialDefense: 'Sp Def',
}

export const STAT_INFO = {
  attack:         'Adds bonus damage to Attack moves. Checked against the opponent’s Defense stat.',
  specialAttack:  'Adds bonus damage to Special Attack moves. Checked against the opponent’s Special Defense stat.',
  defense:        'Adds to the damage blocked from incoming Attack moves, even if the opponent has no Attack stat.',
  specialDefense: 'Adds to the damage blocked from incoming Special Attack moves.',
}

// The stat threshold rule lives in the engine (StatCalculator); the UI only asks it.
export const thresholdBonus = (v) => StatCalculator.getThresholdBonus(v)

export const THRESHOLD_TEXT = '0–1: +0 · 2–3: +1 · 4–5: +2 · 6: +4 (max)'

const alnum = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

const TYPE_RULE = 'Attacks are compared with the defender’s type: Enhanced +2 damage, Weakened -2, Neutral 0.'

/* Words that appear in colour on the cards, described from SPECS.md.
 * Key = normalised term (letters/numbers only). A "term|kind" key wins over "term". */
const KEYWORDS = {
  // Resources (SPECS sections 1 and 3)
  ap:  { label: 'Ability Points (AP)', desc: 'Used for performing attacks, using defense moves, activating move abilities, and leveling up. Gain 2 AP each Upkeep and 1 AP for placing a move.' },
  ep:  { label: 'Energy Points (EP)',  desc: 'Used for placing moves (2 EP), drawing extra cards (3 EP), refining (5 EP), and leveling up. Gain 3 EP each Upkeep and 1 EP for dealing damage.' },
  hp:  { label: 'Health Points (HP)',  desc: 'Starts at 20 and can never go above Starting HP + 10 (30). Reduce your opponent’s HP to 0 to win.' },
  'ap|token': { label: 'AP tokens', desc: 'AP Boost: gain 2 additional AP during next upkeep. AP Drain: gain 1 less AP during next upkeep. Then the token is discarded.' },

  // Tokens (SPECS section 9)
  drain:   { label: 'Drain tokens', desc: 'One-time use disadvantages: Attack Drain (next attack deals 1 less damage), Defense Drain (next defense blocks 1 less), EP Drain / AP Drain (gain 1 less EP / AP during next upkeep).' },
  'defense|token': { label: 'Defense tokens', desc: 'Defense Boost: next defense blocks 1 additional damage. Defense Drain: next defense blocks 1 less damage. Then the token is discarded.' },
  tokens:  { label: 'Tokens', desc: 'Tokens are one-time use advantages or disadvantages applied before damage calculation or during upkeep, then discarded.' },

  // Status effects (SPECS section 8)
  statuseffect:  { label: 'Status effects', desc: 'Persistent effects that resolve during the Upkeep Phase and remain until cured by a move or item: Bleed, Burn, Paralysis, Frozen, Poison, Confusion, Sleep.' },
  statuseffects: { label: 'Status effects', desc: 'Persistent effects that resolve during the Upkeep Phase and remain until cured by a move or item: Bleed, Burn, Paralysis, Frozen, Poison, Confusion, Sleep.' },
  bleeding: 'bleed', burned: 'burn', paralyzed: 'paralysis', paralyze: 'paralysis', paralyzes: 'paralysis',
  poisoned: 'poison', confused: 'confusion',

  // Stats (SPECS section 5)
  atk:      'attack',
  def:      'defense',
  spatk:    'specialAttack',
  spdef:    'specialDefense',
  attack:   { label: 'Attack (Atk) stat', desc: STAT_INFO.attack + ' Stats 0–1: +0, 2–3: +1, 4–5: +2, 6: +4.' },
  defense:  { label: 'Defense (Def) stat', desc: STAT_INFO.defense + ' Stats 0–1: +0, 2–3: +1, 4–5: +2, 6: +4.' },
  specialAttack:  { label: 'Special Attack (Sp Atk) stat', desc: STAT_INFO.specialAttack + ' Stats 0–1: +0, 2–3: +1, 4–5: +2, 6: +4.' },
  specialDefense: { label: 'Special Defense (Sp Def) stat', desc: STAT_INFO.specialDefense + ' Stats 0–1: +0, 2–3: +1, 4–5: +2, 6: +4.' },
  physical: { label: 'Physical', desc: 'The non-special moves: Attack and Defense moves (as opposed to Special Attack and Special Defense).' },

  // Typing (SPECS section 6)
  enhanced:      { label: 'Enhanced', desc: 'The attack’s type has an advantage over the defender’s type: +2 damage. (Weakened is -2, Neutral is 0.)' },
  typeadvantage: { label: 'Type advantage', desc: 'The attack’s type has an advantage over the defender’s type: Enhanced, +2 damage. (Weakened is -2, Neutral is 0.)' },
  flying:  { label: 'Flying type',  desc: TYPE_RULE },
  grass:   { label: 'Grass type',   desc: TYPE_RULE },
  normal:  { label: 'Normal type',  desc: TYPE_RULE },

  // Turn structure / actions (SPECS sections 4 and 10)
  upkeepphase:  { label: 'Upkeep Phase', desc: 'The start of each turn: resolve active status effects, gain 3 EP and 2 AP, and draw 1 card.' },
  upkeepphases: { label: 'Upkeep Phase', desc: 'The start of each turn: resolve active status effects, gain 3 EP and 2 AP, and draw 1 card.' },
  refine:       { label: 'Refine', desc: 'Costs 5 EP. Look at the top 3 cards of your deck, keep 1, and place the other 2 on the bottom.' },
  passiveability: { label: 'Passive ability', desc: 'Each Pokémon has one passive: Charizard (Blaze), Gengar (Cursed Body), Pikachu (Lightning Rod), Umbreon (Synchronize). See the passive panel on the mat.' },
  recoil: { label: 'Recoil', desc: 'The user takes damage from using this move. (The SPECS do not define Recoil further; the amount is on the card.)' },
}

/**
 * Describe a keyword printed on a card.
 * @param {string} term  e.g. "Attack Boost", "Paralyzed", "SP ATK"
 * @param {string} kind  token | status | type | resource | other
 * @returns {{label: string, desc: string} | null}
 */
export function keywordInfo(term, kind) {
  const n = alnum(term)

  // Exact tokens first ("Attack Boost", "EP Drain" …)
  for (const [id, d] of Object.entries(TOKEN_DETAILS)) {
    if (alnum(id) === n || alnum(d.label) === n) return d
  }
  // Status effects by name
  for (const [id, d] of Object.entries(STATUS_DETAILS)) {
    if (id === n || alnum(d.label) === n) return d
  }

  let hit = KEYWORDS[`${n}|${kind}`] ?? KEYWORDS[n] ?? null
  // Aliases point at another entry (a string) — status words go to STATUS_DETAILS
  for (let guard = 0; typeof hit === 'string' && guard < 3; guard++) {
    const status = STATUS_DETAILS[hit]
    if (status) return status
    hit = KEYWORDS[alnum(hit)] ?? KEYWORDS[hit] ?? null
  }
  return hit
}

/** Kept for older callers: look a keyword up by name only. */
export function lookupKeyword(term) {
  return keywordInfo(term, 'other')
}
