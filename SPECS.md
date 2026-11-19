# SPECS.md - Pokémon Arena! (JavaScript/Node.js Architecture)

## 1. Game State & Initialization 
*   **Format:** The game focuses on 1v1 battles where each player selects 1 Pokémon and uses a unique deck to reduce their opponent's HP to 0[cite: 56].
*   **Starting State:** Players begin with 20 HP, 5 Energy Points (EP), and 5 Ability Points (AP)[cite: 60]. 
*   **Max HP Constraint:** The maximum HP a Pokémon can have is its Starting HP + 10 (default cap of 30)[cite: 60].
*   **Setup Phase:** At the start of the game, players draw 5 cards[cite: 60]. Before anyone takes their first turn, players may place 1 attack move and 1 defense move on their mat for free[cite: 60].

## 2. Deck & Mat Management
*   **Deck Composition:** Every deck is exactly **60 cards**: 20 Attack Moves, 12 Defense Moves and 28 Item Cards.
    *   **20 Attack Moves:** 10 Attack (Atk) = 5 General + 5 Pokémon-specific, and 10 Special Attack (Sp Atk) = 5 General + 5 Pokémon-specific.
    *   **12 Defense Moves:** 6 Defense (Def) = 3 General + 3 Pokémon-specific, and 6 Special Defense (Sp Def) = 3 General + 3 Pokémon-specific.
    *   **28 Item Cards.**
    *   **Card pools:** Each Pokémon has 16 specific cards (5 Atk, 5 Sp Atk, 3 Def, 3 Sp Def). There are currently 18 General cards (6 Atk, 5 Sp Atk, 4 Def, 3 Sp Def) and 32 Item cards. Each game, every deck randomly keeps 16 of the 18 General cards (the 2 left out are 1 random Atk and 1 random Def) and 28 of the 32 Item cards. (Planned: more General cards so players can choose their own.)
*   **Mat Limits:** A player's mat can hold up to 4 attack moves and up to 2 defense moves at a time[cite: 61].
*   **Placing Moves:** Players can place 1 new move per turn at the cost of 2 EP[cite: 61]. Placing a move grants the player 1 AP[cite: 62].
*   **Card Selling & Discarding:** Cards currently on the mat cannot be sold, they can only be discarded[cite: 61]. Cards in a player's hand can be sold for 1 EP and 1 AP each[cite: 61]. Discarded and sold cards go face up into the discard pile[cite: 61].
*   **Deck Refresh:** If a player runs out of cards, the discard pile is reshuffled to form a new deck[cite: 61].
*   **Hand Size Constraint:** Players have a maximum hand size of 5 cards[cite: 61]. When a turn is over, a player must end it with 5 or fewer cards in their hand[cite: 61].

### Held Items
*   Items marked HELD stay on the board after they are used: they sit in the **Held Item slot** (one at a time) so the active item can be seen, instead of going to the discard pile.
*   A Held item with a limited duration (Leftovers: your next 3 upkeep phases) is discarded when its last turn is up. A Held item can also be discarded by the player during the Main Phase, and is discarded when it is used up (e.g. Focus Sash after it saves you).
*   Implemented effects: Leftovers (heal 1 HP each upkeep), Lagging Tail (attacks cost 1 more AP and deal +1 damage), Safety Goggles (immune to Poison and Burn), Shell Bell (heal 1 HP after dealing 3+ damage), Focus Sash (survive a lethal hit on 1 HP). Binding Band (Bleed and Poison you applied deal +1 damage when they take effect) and Rocky Helmet (when you defend you may pay 1 AP to deal 1 damage to the attacker; the game asks after you choose your defense, before the final confirmation).
*   **Synchronize prompt:** when a status effect is inflicted on Umbreon, the game stops and asks the player who inflicted it: pay 3 EP, or receive the same status effect (the pay option is greyed out without 3 EP). The question is answered with the SYNC_PAY / SYNC_DECLINE actions; the opponent AI answers it too.
*   **Card effect text:** the Effect printed on every move card is executed by the engine (`src/CardEffects.js`). Where a card's text differs from this document, the card wins. Optional choices a card offers ("you may spend 3 additional AP", Rocky Helmet, Knock Off's 3 AP, picking a card for HM / TM / Great Ball / Poke Ball) are asked as questions before the final confirmation. Air Balloon, Repeat Ball, Escape Rope (when defending) and Scope Lens (when attacking) are implemented too.

## 3. Economy (EP & AP)
*   **Energy Points (EP):** Used for placing moves (2 EP), drawing extra cards (3 EP), refining cards (5 EP), and leveling up[cite: 62, 64].
*   **Ability Points (AP):** Used for performing attacks, using defense moves, activating move abilities, and leveling up[cite: 62]. 
*   **Resource Exchange:** Players can exchange up to 5 points per turn, converting AP to EP, or EP to AP[cite: 63].
*   **Passive Gains:** Dealing damage grants 1 EP[cite: 62]. Placing a move grants 1 AP[cite: 62].

## 4. Turn Structure State Machine
Each turn must strictly execute the following phases in order:
1.  **Upkeep Phase:** Resolve active status effects, gain 3 EP and 2 AP, and draw 1 card[cite: 64].
2.  **Main Phase:** Players may perform any of the following actions: place a move (2 EP), draw an extra card (3 EP), refine (5 EP), sell a card (gain 1 EP and 1 AP), or use an item[cite: 64]. 
    *   **Refining Logic:** Look at the top 3 cards of the deck, keep 1, and place the other 2 on the bottom[cite: 63].
    *   **Item Logic:** Only 1 item can be used each turn[cite: 69]. Most items are played during the Main Phase, though some specify other points of the turn[cite: 69].
3.  **Attacking Phase:** The player may perform one attack[cite: 64, 67].
4.  **Defensive Phase:** Occurs during the opponent's attack[cite: 64].

## 5. Stat System & Thresholds
There are four stats (Attack, Special Attack, Defense, Special Defense), each ranging from 0 to 6[cite: 65]. Stats do not add flat points; they apply bonus damage/defense based on exact thresholds:
*   **Threshold 0-1:** +0 damage / +0 blocked[cite: 65].
*   **Threshold 2-3:** +1 damage / +1 blocked[cite: 65].
*   **Threshold 4-5:** +2 damage / +2 blocked[cite: 65].
*   **Threshold 6:** +4 damage / +4 blocked (maximum)[cite: 65].
*   **Stat Matchups:** Attack (Atk) increases bonus damage for Attack moves and is checked against the opponent's Defense (Def) stat[cite: 65]. Special Attack (Sp Atk) increases bonus damage for Special Attack moves and is checked against the opponent's Special Defense (Sp Def)[cite: 65].
*   **Stat Limits:** Stats never reduce base damage, and the maximum bonus applied by stats is +4 or -4[cite: 66]. The defense stat bonus applies to the incoming card and helps block damage even if the opponent has nothing in their attack stat[cite: 66].

## 6. Combat & Damage Calculation
The combat state must evaluate exactly one attack per turn through the following ordered steps[cite: 67, 68]:
1.  **Declare Attack:** Attacker chooses 1 active move and pays the listed AP cost[cite: 67, 68].
2.  **Opponent Defends:** Defender chooses 1 active defense card and pays its AP cost[cite: 68, 69].
3.  **Base Damage:** Start with the attack card's listed base damage[cite: 68].
4.  **Apply Typing:** Compare the attack type to the defense type. Apply +2 damage for Enhanced (advantage), -2 damage for Weakened (disadvantage), or 0 for Neutral[cite: 67, 68].
5.  **Apply Stat Bonuses:** Calculate the attacker's bonus and subtract the defender's bonus using the threshold rules[cite: 68]. 
6.  **Apply Defense Card:** Subtract the exact block value listed on the defense card[cite: 68]. Defense cards block card damage only and do not affect stat damage[cite: 68].
7.  **Final Damage:** Add the calculated stat damage to the card's total damage, then deduct that total from the defender's HP[cite: 68].
8.  **Resolve Effects:** Apply any resulting status effects or tokens[cite: 68]. Tokens are also applied before damage is calculated[cite: 67]. 

### Copy Cat (General Special Defense card)
*   Its AP cost and Defends value print as "?" because they depend on the card it copies.
*   When used, it acts as the **same Defense card the opponent last used**: it blocks that card's value.
*   It costs **that card's AP cost + 1 extra AP**. (Paralysis' extra AP still applies on top.)
*   It cannot be used if the opponent has not used a Defense card yet.

### Choosing Attack and Defense Cards (UI)
*   Left click a card to enlarge it and read its tooltips.
*   Right click a card on your mat to open a small menu. Attack cards (red glow): **Attack** / **Cancel**. Defense cards (blue glow): **Defend** / **Cancel**. Attack selects that card for your attack; Defend selects it for the defense; Cancel clears the selection.
*   Cards on the mat can be dragged to the discard pile at any time in your Main Phase (discarding from the mat gives no EP or AP).

## 7. Leveling System
*   **Cap and Cost:** All Pokémon start at Level 0 with a max cap of Level 8[cite: 70]. The requirement to level up is spending 5 EP and 5 AP. (Note: Rare Candy reduces the level up requirement to 3 EP and 3 AP.)
*   **Level Up Benefits:** Healing 3 HP (cannot exceed max HP cap)[cite: 70].
*   **Stat Allocation:** Levels 1-4 grant 2 stat points per level, while levels 5-8 grant 1 stat point per level[cite: 70]. The total stat points at max level is 12, and each individual stat is capped at a maximum of 6[cite: 70].

## 8. Status Effects
Status effects are persistent, resolve during the Upkeep Phase, and remain until cured by a move or item[cite: 71].
*   **Bleed:** Take 1 damage during upkeep[cite: 71]. If already bleeding, take 1 additional damage (stacks up to 3)[cite: 71].
*   **Burn:** Take 1 damage during upkeep, and the target cannot use bonuses from Stats[cite: 71].
*   **Paralysis:** Target must spend 1 additional AP to use attack and defense moves[cite: 71].
*   **Frozen:** Target does not receive effects from Boost Tokens and gains 1 less EP[cite: 71].
*   **Poison:** Take 1 damage during upkeep, and the target cannot gain HP[cite: 71].
*   **Confusion:** The target cannot use the same move twice in a row[cite: 71].
*   **Sleep:** Attacks from an asleep Pokémon cannot benefit from Typing advantages[cite: 71].

## 9. Tokens
Tokens are one-time use advantages applied either before damage calculation or during upkeep[cite: 67, 70].
*   **Attack Boost / Drain:** Next attack deals 1 additional damage / 1 less damage, then discard[cite: 70].
*   **Defense Boost / Drain:** Next defense blocks 1 additional damage / 1 less damage, then discard[cite: 70].
*   **EP Boost / Drain:** Gain 2 additional EP / 1 less EP during next upkeep, then discard[cite: 70].
*   **AP Boost / Drain:** Gain 2 additional AP / 1 less AP during next upkeep, then discard[cite: 70].

## 10. Playable Pokémon Passives
*   **Charizard (Blaze):** When at or below 1/4 of its starting health (5 of 20, not the 30 cap), all Fire Type moves deal an extra 2 damage[cite: 77]. Charizard's deck primarily uses Fire, Flying, and Dragon type moves[cite: 58].
*   **Gengar (Cursed Body):** When an opponent attacks Gengar, they cannot use the same attack move two turns in a row[cite: 80]. Gengar's deck primarily uses Ghost, Poison, and Dark type moves[cite: 58].
*   **Pikachu (Lightning Rod):** When Pikachu uses 3 Electric Type moves in a row, its Special Attack increases by 4 points for its 4th attack[cite: 83]. Pikachu's deck primarily uses Electric, Steel, Fairy, and Psychic type moves[cite: 59].
*   **Umbreon (Synchronize):** If Umbreon is inflicted with a status effect, the opponent who inflicted it receives the same effect unless they pay 3 EP[cite: 86]. Umbreon's deck primarily uses Dark type moves[cite: 59].