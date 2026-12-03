# Drag’nDelve v1.4 review and implementation plan

## Mazey review

I reviewed [Mazey’s index.html](https://github.com/themaptable-prog/Mazey/blob/main/index.html), especially `generateBacktracker`, `generatePrims`, `generateSelected`, `setupGates`, `regionDistances`, and `generateMaze`.

| Mazey technique | Drag’nDelve implementation |
| --- | --- |
| A seeded source of randomness makes a run reproducible. | A campaign seed drives the route, room placements, encounter mixes, branches, and objective selection on each floor. The host sends the effective floor seed and density. |
| Recursive backtracking, Prim’s, and growing-tree variants carve dense grids with different dead-end and branch profiles. | A bounded, seeded route places 16 connected rooms with horizontal bends and a few short side rooms. Most tiles are solid. The usual floor is narrow, with a low chance of a wider, near-square floor. |
| The puzzle planner reserves gate approaches and searches for reachable key placements within regions. | The floor builder finds single corridor cuts between consecutive rooms. A keykeeper or switch stays on the approach side. Iron doors consume their own key. Rune gates open with a switch. |
| Gems can be placed independently of coloured keys and gates. | Gem floors place three to ten gems on reachable floor tiles, including side rooms. The final door checks the party’s gem total and the guardian clear state. |
| Mazey includes its own lighting, fog, markers, topology controls and large-grid presets. | Drag’nDelve keeps its dungeon lighting, maps, combat, guardians, Waystones, shops, and PlayLink controls. |

Objective mixes roll by floor. One objective has a 16% chance, two have a 60% chance, and all three have a 24% chance. Here a **key** means a dropped iron key and its lock, a **gate** means a switch-operated rune gate, and **gems** means a final-door requirement. The dungeon guardian is an additional combat requirement.

## Implementation sequence

1. **Preserve saves and synchronise layouts.** Store the seed and density per visited floor. Existing checkpoints retain visited geometry, opened doors, and enemy IDs. Newly entered floors use the new generator. The four heroes retain their prior skills, control profiles, HUD layout, and upgrades.
2. **Set the balance baseline.** Use 10× monster density and 2.5× monster health and damage. Keep guardian and keykeeper counts fixed. Limit how many regular enemies wind up against one hero at once so attacks remain readable with dense packs.
3. **Update loot and the shop.** Drops stack with nearby like drops within 24 pixels, move toward heroes within 122 pixels by default, and collect at close range. Walls block both pooling and attraction. The exchange builds a multi-material basket with +1, +10 and +50 controls and a single coin total. The host checks the complete price and settles the basket once.
4. **Extend the 12 skills to 30 tiers each.** Each tier advances power, range or recovery, with additional effects at milestone tiers. These include stagger, echoes, piercing, recovery, wards, finishers and shockwaves. An unmodified damage ability reaches 4.65× its base hit at tier 30, before gear and extra hits. The tier-nine curve is shallower than the prior maximum rank. The final boss has 45,000 starting HP at the shipped modifier and retains both recharge anchors. Armour uses diminishing returns with an 86% hard cap on passive reduction.
5. **Add gear without crafting.** Each hero has a bag and five equipment slots. A one-handed weapon can be used in the off hand. Two-handed weapons clear both hands and occupy the weapon slot. Wearables use the same pixel silhouette and colours on the floor, in the inventory, and on the hero. Gear is class-neutral, and matching affinities improve its stats by 16%. Runeforges spend XP, coins and materials to enhance existing items and buy unwanted items. Broken gear sells for scraps. Rune socketing is reversible.
6. **Give equipment its own combat actions.** Armour and weapons can grant Bulwark, Mend, Renewal, Slipstep, Piercing Volley, Ground Break, Runic Burst, or Rending Arc. These have independent cooldowns and display near the character skills. Rune shapes add an arc, square, line or circular hit to skill activation.
7. **Keep the inventory usable at scale.** Filter by type or broken condition, search by name, sort by tier, recency, name, or affinity, and page through a bag without an item-count cap. Inventory pages travel separately from combat snapshots in co-op. Each player controls their own gear transactions. Items can be given to another hero.

## Verification

The automated checks exercise deterministic route generation, keykeeper and switch reachability, guardian and gem requirements, all 25 campaign transitions, armour and channel bounds, loot pooling and attraction, basket totals and duplicate checkout, item ownership, two-handed equipment, socket removal, and save recovery. Final-boss duration and full-density combat feel require real playtesting.
