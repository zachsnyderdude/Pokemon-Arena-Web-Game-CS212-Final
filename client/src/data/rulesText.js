/**
 * rulesText.js
 *
 * Rule wording shared by the mat tooltips and the card overlay tooltips.
 * Text is copied from SPECS.md (sections 5, 6, 8, 9).
 */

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

export const thresholdBonus = (v) => (v <= 1 ? 0 : v <= 3 ? 1 : v <= 5 ? 2 : 4)

export const THRESHOLD_TEXT = '0–1: +0 · 2–3: +1 · 4–5: +2 · 6: +4 (max)'

/** Look up a keyword printed on a card (e.g. "Attack Boost", "Burn") → { label, desc } or null */
export function lookupKeyword(term) {
  const norm = term.toLowerCase().replace(/[^a-z]/g, '')
  for (const [id, d] of Object.entries(STATUS_DETAILS)) {
    if (id === norm || d.label.toLowerCase().replace(/[^a-z]/g, '') === norm) return d
  }
  for (const [id, d] of Object.entries(TOKEN_DETAILS)) {
    if (id.toLowerCase() === norm || d.label.toLowerCase().replace(/[^a-z]/g, '') === norm) return d
  }
  return null
}
