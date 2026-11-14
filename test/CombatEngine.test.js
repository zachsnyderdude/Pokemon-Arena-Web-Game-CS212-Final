/**
 * Unit Tests for Combat & Damage Calculation
 * Implements Section 6 of SPECS.md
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
  StatTypes,
  Rules,
  Tokens,
  StatusEffects
} = require('../src/Constants');

describe('Section 6: Combat & Damage Calculation', () => {
  let attacker;
  let defender;
  let attackCard;
  let defenseCard;

  beforeEach(() => {
    attacker = new Player({
      id: 'p1',
      name: 'Red',
      pokemon: new Pokemon({
        name: PokemonNames.CHARIZARD,
        type: Elements.FIRE,
        startingHp: 20
      }),
      startingAp: 10,
      startingEp: 5
    });

    defender = new Player({
      id: 'p2',
      name: 'Blue',
      pokemon: new Pokemon({
        name: PokemonNames.GENGAR,
        type: Elements.GHOST,
        startingHp: 20
      }),
      startingAp: 10,
      startingEp: 5
    });

    attackCard = new Card({
      id: 'atk_card',
      name: 'Fire Fang',
      type: CardTypes.ATTACK_MOVE,
      subType: MoveSubTypes.ATTACK,
      element: Elements.FIRE,
      baseDamage: 6,
      apCost: 2
    });
    attacker.mat.attackMoves.push(attackCard);

    defenseCard = new Card({
      id: 'def_card',
      name: 'Spite Shield',
      type: CardTypes.DEFENSE_MOVE,
      subType: MoveSubTypes.DEFENSE,
      element: Elements.GHOST,
      baseBlock: 3,
      apCost: 1
    });
    defender.mat.defenseMoves.push(defenseCard);
  });

  describe('Step 1 & 2: Attack Declaration and Defense Execution', () => {
    test('Attacker pays listed AP cost for attack', () => {
      const apBefore = attacker.ap;
      CombatEngine.executeAttack({
        attackerPlayer: attacker,
        defenderPlayer: defender,
        attackCard
      });
      expect(attacker.ap).toBe(apBefore - attackCard.apCost);
    });

    test('Fails if attack card is not on attacker mat', () => {
      const offMatCard = new Card({
        id: 'off_mat',
        name: 'Secret',
        type: CardTypes.ATTACK_MOVE
      });
      expect(() =>
        CombatEngine.executeAttack({
          attackerPlayer: attacker,
          defenderPlayer: defender,
          attackCard: offMatCard
        })
      ).toThrow(/not on attacker's active mat/i);
    });

    test('Defender pays listed AP cost for defense move', () => {
      const apBefore = defender.ap;
      CombatEngine.executeAttack({
        attackerPlayer: attacker,
        defenderPlayer: defender,
        attackCard,
        defenseCard
      });
      expect(defender.ap).toBe(apBefore - defenseCard.apCost);
    });

    test('Defender can choose not to play a defense card (costs 0 AP)', () => {
      const apBefore = defender.ap;
      const result = CombatEngine.executeAttack({
        attackerPlayer: attacker,
        defenderPlayer: defender,
        attackCard,
        defenseCard: null
      });
      expect(defender.ap).toBe(apBefore);
      expect(result.blockValue).toBe(0);
    });
  });

  describe('Step 3 & 4: Base Damage & Typing Advantage/Disadvantage', () => {
    test('Typing applies +2 damage for Enhanced (advantage)', () => {
      // Fire against Grass defender
      defender.pokemon.type = Elements.GRASS;

      const result = CombatEngine.executeAttack({
        attackerPlayer: attacker,
        defenderPlayer: defender,
        attackCard
      });

      expect(result.typingModifier).toBe(2);
      // Base 6 + 2 (Advantage) = 8
      expect(result.cardDamage).toBe(8);
      expect(result.finalDamage).toBe(8);
    });

    test('Typing applies -2 damage for Weakened (disadvantage)', () => {
      // Fire against Water defender
      defender.pokemon.type = Elements.WATER;

      const result = CombatEngine.executeAttack({
        attackerPlayer: attacker,
        defenderPlayer: defender,
        attackCard
      });

      expect(result.typingModifier).toBe(-2);
      // Base 6 - 2 (Disadvantage) = 4
      expect(result.cardDamage).toBe(4);
      expect(result.finalDamage).toBe(4);
    });

    test('Typing applies 0 for Neutral matchup', () => {
      // Fire against Ghost defender
      defender.pokemon.type = Elements.GHOST;

      const result = CombatEngine.executeAttack({
        attackerPlayer: attacker,
        defenderPlayer: defender,
        attackCard
      });

      expect(result.typingModifier).toBe(0);
      expect(result.finalDamage).toBe(6);
    });
  });

  describe('Step 5 & 6: Stat Bonuses and Defense Card Blocking', () => {
    test('Stat damage is calculated independently from defense card block', () => {
      // Attacker has Atk 4 (bonus +2)
      attacker.pokemon.stats[StatTypes.ATTACK] = 4;
      // Defender has Def 0 (bonus +0)
      defender.pokemon.stats[StatTypes.DEFENSE] = 0;

      // Base 6, defense card blocks 3
      // Card damage = 6 - 3 = 3
      // Stat damage = +2
      // Final damage = 3 + 2 = 5
      const result = CombatEngine.executeAttack({
        attackerPlayer: attacker,
        defenderPlayer: defender,
        attackCard,
        defenseCard
      });

      expect(result.cardDamage).toBe(3);
      expect(result.statModifier).toBe(2);
      expect(result.finalDamage).toBe(5);
    });

    test('Defense cards block card damage only and do NOT reduce stat damage', () => {
      // Attacker has Atk 6 (bonus +4)
      attacker.pokemon.stats[StatTypes.ATTACK] = 6;
      defender.pokemon.stats[StatTypes.DEFENSE] = 0;

      // Defense card blocks 10 (exceeds base damage of 6)
      defenseCard.baseBlock = 10;

      // Card damage is clamped to 0: max(0, 6 - 10) = 0
      // Stat damage is +4
      // Final damage is 0 + 4 = 4 (Defense card cannot block stat damage!)
      const result = CombatEngine.executeAttack({
        attackerPlayer: attacker,
        defenderPlayer: defender,
        attackCard,
        defenseCard
      });

      expect(result.cardDamage).toBe(0);
      expect(result.statModifier).toBe(4);
      expect(result.finalDamage).toBe(4);
    });
  });

  describe('Step 7 & 8: Tokens, Final Damage, and Defender HP', () => {
    test('Tokens are applied before damage calculation and consumed', () => {
      attacker.pokemon.addToken(Tokens.ATTACK_BOOST); // +1 dmg
      defender.pokemon.addToken(Tokens.DEFENSE_BOOST); // +1 block

      // Base 6 + 1 (Atk Boost) = 7 card damage before block
      // Block is 3 (card) + 1 (Def Boost) = 4
      // Effective card damage = 7 - 4 = 3
      const result = CombatEngine.executeAttack({
        attackerPlayer: attacker,
        defenderPlayer: defender,
        attackCard,
        defenseCard
      });

      expect(result.attackTokenModifier).toBe(1);
      expect(result.defenseTokenModifier).toBe(1);
      expect(result.finalDamage).toBe(3);
      expect(attacker.pokemon.hasToken(Tokens.ATTACK_BOOST)).toBe(false);
      expect(defender.pokemon.hasToken(Tokens.DEFENSE_BOOST)).toBe(false);
    });

    test('Final damage deducts from defender HP', () => {
      expect(defender.pokemon.hp).toBe(20);

      const result = CombatEngine.executeAttack({
        attackerPlayer: attacker,
        defenderPlayer: defender,
        attackCard,
        defenseCard
      });

      expect(defender.pokemon.hp).toBe(20 - result.finalDamage);
    });

    test('Attacker gains 1 EP when dealing damage', () => {
      const epBefore = attacker.ep;
      CombatEngine.executeAttack({
        attackerPlayer: attacker,
        defenderPlayer: defender,
        attackCard
      });
      expect(attacker.ep).toBe(epBefore + 1);
    });

    test('Damage cannot be negative', () => {
      // Extremely high defense
      defender.pokemon.stats[StatTypes.DEFENSE] = 6; // -4 stat modifier
      defenseCard.baseBlock = 20;

      const result = CombatEngine.executeAttack({
        attackerPlayer: attacker,
        defenderPlayer: defender,
        attackCard,
        defenseCard
      });

      expect(result.finalDamage).toBe(0);
      expect(defender.pokemon.hp).toBe(20);
    });
  });
});
