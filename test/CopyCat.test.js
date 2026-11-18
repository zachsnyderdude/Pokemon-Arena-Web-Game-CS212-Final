/**
 * Unit Tests for the Copy Cat defense card
 * Implements Section 6 (Opponent Defends) of SPECS.md.
 * Copy Cat uses the same defense card the opponent last used, and costs
 * 1 extra AP on top of that card's own AP cost.
 */

const CombatEngine = require('../src/CombatEngine');
const Player = require('../src/Player');
const Pokemon = require('../src/Pokemon');
const Card = require('../src/Card');
const {
  PokemonNames,
  Elements,
  CardTypes,
  MoveSubTypes,
  Rules,
  StatusEffects
} = require('../src/Constants');

describe('Copy Cat (defense card)', () => {
  let attacker;
  let defender;
  let attackCard;
  let copyCat;
  let wall;

  beforeEach(() => {
    attacker = new Player({
      id: 'p1',
      name: 'Red',
      pokemon: new Pokemon({ name: PokemonNames.CHARIZARD, type: Elements.FIRE }),
      startingAp: 10
    });
    defender = new Player({
      id: 'p2',
      name: 'Blue',
      pokemon: new Pokemon({ name: PokemonNames.PIKACHU, type: Elements.ELECTRIC }),
      startingAp: 10
    });

    attackCard = new Card({
      id: 'atk', name: 'Scratch', type: CardTypes.ATTACK_MOVE,
      subType: MoveSubTypes.ATTACK, element: Elements.NORMAL, baseDamage: 6, apCost: 1
    });
    attacker.mat.attackMoves.push(attackCard);

    wall = new Card({
      id: 'wall', name: 'Wall', type: CardTypes.DEFENSE_MOVE,
      subType: MoveSubTypes.DEFENSE, element: Elements.NORMAL, baseBlock: 3, apCost: 2
    });
    attacker.mat.defenseMoves.push(wall);

    copyCat = new Card({
      id: 'copyCat', name: 'Copycat', type: CardTypes.DEFENSE_MOVE,
      subType: MoveSubTypes.SPECIAL_DEFENSE, element: Elements.NORMAL,
      baseBlock: 0, apCost: 0, effects: { copyLastDefense: true }
    });
    defender.mat.defenseMoves.push(copyCat);
  });

  test('copies the block value of the defense card the opponent last used', () => {
    attacker.pokemon.lastDefenseCard = wall;

    const result = CombatEngine.executeAttack({
      attackerPlayer: attacker, defenderPlayer: defender, attackCard, defenseCard: copyCat
    });

    expect(result.blockValue).toBe(3);
    expect(result.cardDamage).toBe(3); // 6 base - 3 blocked
  });

  test('costs the copied card\'s AP plus 1 extra AP', () => {
    attacker.pokemon.lastDefenseCard = wall;

    const result = CombatEngine.executeAttack({
      attackerPlayer: attacker, defenderPlayer: defender, attackCard, defenseCard: copyCat
    });

    expect(result.defenderApSpent).toBe(wall.apCost + Rules.COPY_CAT_EXTRA_AP); // 2 + 1
    expect(defender.ap).toBe(10 - 3);
  });

  test('Paralysis adds its 1 AP on top of the Copy Cat cost', () => {
    attacker.pokemon.lastDefenseCard = wall;
    defender.pokemon.addStatusEffect(StatusEffects.PARALYSIS);

    const result = CombatEngine.executeAttack({
      attackerPlayer: attacker, defenderPlayer: defender, attackCard, defenseCard: copyCat
    });

    expect(result.defenderApSpent).toBe(4);
  });

  test('cannot be used if the opponent has not used a defense card yet', () => {
    expect(() =>
      CombatEngine.executeAttack({
        attackerPlayer: attacker, defenderPlayer: defender, attackCard, defenseCard: copyCat
      })
    ).toThrow(/no defense card to copy/i);
  });

  test('a normal defense card is remembered as the last defense used', () => {
    defender.mat.defenseMoves.push(wall);

    CombatEngine.executeAttack({
      attackerPlayer: attacker, defenderPlayer: defender, attackCard, defenseCard: wall
    });

    expect(defender.pokemon.lastDefenseCard).toBe(wall);
  });
});
