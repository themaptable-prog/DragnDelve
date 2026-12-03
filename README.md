# Drag’nDelve v0.1.6

A four-hero, torchlit dungeon crawl. Play with three CPU companions or bring up to three friends. The campaign runs through five dungeons and 25 seeded levels, with three named stages per level. Defeat Veyr, the Gold-Eater, and claim the hoard to finish the expedition.

## Play

Open `index.html` in a modern browser, pick **New expedition**, and choose your hero and difficulty. The bundled HTML contains the game, PlayLink, cover, overworld, music, and sound effects. Solo play works offline. You can also upload `index.html` to any static HTTPS host and share that URL with your co-op party.

Use the **Full screen** controls on the title, overworld, or in-game menu. The game also requests full screen on supported browsers when you enter from a menu. You can turn off automatic requests in Settings. If a phone browser offers Add to Home Screen, that may give the game more of the display. Game progress and settings are stored in the browser profile that opened the game. Keep using the same file location or hosted address to continue.

## Touch controls

Start movement gestures on the left edge and attack gestures on the right edge. Open **Settings → Edit touch zones** to drag either box into position, resize it using the corner grips, or draw a replacement in empty space on that side. Save the layout and rotate the device to edit the other orientation. **Movement side** swaps the two roles and **Show touch zones in play** displays their outlines. Touches keep their role until lifted.

| Gesture | Movement zone | Attack zone |
| --- | --- | --- |
| Drag | Walk. Drag farther to increase speed. Keep your thumb offset to keep walking. | Aim the frequent attack and lift to use it. A short flick aims and fires quickly. |
| Tap | Use the nearby interaction shown at the bottom of the screen. | Use the frequent attack in your last aim direction or facing. |
| Double-tap | Cycle to the next available CPU hero. | Ready the third ability, then place it, aim it or activate it with the next action touch. |
| Hold still | Stand still and steady your followers. | Defend. Drag the Ranger’s preview to place Barrier. |

Tap the movement zone, then hold the second tap to open the hero picker. Aim **up** for Warrior, **right** for Ranger, **down** for Wizard, or **left** for Priest. Release to take control of an available hero. You can also tap a CPU portrait.

Double-tap a CPU character and hold the second tap to drag them. Release inside the ring to set their position relative to your facing. The formation turns with you. Pull a companion beyond the ring and deliberately keep dragging to take over mid-gesture. The Ranger sustains Quick Shot by aiming and keeping the action thumb down. Hold and steer the Wizard’s Force Stream with the action thumb after arming it. The other thumb can keep the party moving.

Plant both thumbs briefly, then swipe up to rally followers or down to have them hold their ground. Followers can hold while you go elsewhere or switch to a different hero. Tap both to see party status. Double-tap both to cycle the mini-map and full map. The map shows branches off explored rooms and carries the dungeon, level, and stage names. Optional skill shortcuts and corner hints are in Settings.

On a keyboard, move with **WASD** or the **arrow keys**, aim with the pointer, and use **1–3** for skills. Hold the key to sustain a channel. A mouse click aims the frequent attack. **E** interacts, **Q** cycles available CPU heroes, **R** rallies, **M** cycles map views, **P** sends a rally ping in co-op, **F** requests full screen, and **Esc** opens or closes the menu.

## HUD and gesture settings

Use **Settings → HUD background opacity** to make HUD panels transparent while keeping their labels and icons. **HUD content opacity** fades the labels and icons as well. Open **Move HUD elements** to reposition the menu buttons, map, party, action rows, prompts, or meters. The two action rows move together. Drag each group in the preview and select **Save layout**. The orientation selector lets you save different portrait and landscape layouts. The group selector makes overlapping items easier to pick.

Open **Settings → Edit controls** to assign attack-side gestures for each hero. Choose the hero and assign an ability to each gesture you want to use. Every ability needs at least one binding. Only one of the two double-tap actions can be assigned at a time. The practice pad runs the same recognizer as combat so you can try the draft before saving.

To try Warrior Smash with a quicker sequence, choose **Warrior → Use tap, then hold for Smash**. Tap once on the attack side, press and hold the second touch, drag to aim, then release. The first tap waits for the follow-up so it doesn’t cast Thrust. Other attack presets and the movement-side gestures remain available.

## Progress

Visit a **Waystone** to save the party’s XP, loot, upgrades, and changes in the dungeon. Defeated monsters stay gone as you backtrack. If you reload or wipe, the game restores the last saved Waystone and places the party there. On Easy a downed hero recovers in ten seconds. On Medium, another hero can revive them by standing on them for ten seconds without attacking. On Hard, a fallen hero returns at the next Waystone.

Monsters and treasure drop coins and materials. Walk over the drops to collect them for the party. The **Runeforge** exchanges coins for materials in adjustable quantities and shows the party’s stock beside each upgrade requirement. Each ability has 30 tiers, with additional effects at milestone tiers. Open **Preview tiers** in Character, or **Tiers** at the Runeforge, to see power, range, cooldown, unlock effects, and the price of every tier. A damaging hit restarts the 30-second XP chain timer. Defeats during the chain raise its XP multiplier.

Follow the main route and explore the side branches for caches and larger packs. Patrols move while they’re within view of a player. Iron doors open with keys dropped by nearby keykeepers. Bump or hit furniture to move it. Strong hits can smash chairs, tables, and urns. Complete the guardians to unlock the next passage. The fifth level in each dungeon has a mid-level mini-boss and a dungeon boss at the end. After you clear a dungeon, the overworld helmet travels to the newly unlocked one.

Select a cleared dungeon on the **Overworld** to start a boss rematch. You can also open **Boss rematches** from the expedition menu. A rematch uses a separate arena and returns the party to its expedition afterward. Attempts are counted separately for each boss as soon as you enter their arena. Winning either of the first two attempts earns party XP, coins, materials, and an item. Attempt three and later give the boss twice its normal health and damage and grant no loot or XP.

The game reads earlier checkpoints from the same browser save location. It retains defeated enemies and opens any new iron doors already behind a v1.0 checkpoint.

## Dev menu

Turn on **Dev tools** in Settings, then open **Dev menu** from Settings or the expedition menu. The three quick sliders control monster count, health, and damage. Their maxima are **10×**, **15×**, and **15×** respectively. Their defaults are **10×**, **2.5×**, and **2.5×** relative to v1.1. Hit **Apply** to use your settings. Health changes preserve the remaining health fraction. Count is fixed when a floor is first entered, so returning to a floor preserves its population and defeated enemies.

**Advanced Dev menu** includes encounter behavior, party and recovery, combat, loot and prices, boss anchors, lighting, furniture, touch gestures, and stats for each hero, ability, monster type, and enemy attack. All Dev slider maxima are five times their v1.2 values. **Reset to defaults** prepares a reset. Select **Apply** to confirm it. Turning off Dev tools restores the default values and keeps your custom settings for later.

In co-op, the host applies world settings for the expedition. Touch layouts and gesture settings for each device stay local.

## Inventory, character stats and actions

Open **Inventory** from the HUD or press **I**. Everyone shares the same item list. The **+** beside an item equips it for the selected hero. A border matching a hero’s colour identifies who is wearing it. Select an item to compare its effects against your current kit, choose a hand, unequip it, or manage a rune. Mark an item as a favourite to include it in the favourites filter and protect it from sale or scrapping. All pixel item-group filters start enabled. Press a group once to toggle it and press the same group again to show only that group. **All** restores every group.

The Warrior can use a sword in each hand. The Priest can use two shields or a great hammer with a shield. The Wizard can equip two wands or two books. To take an equipped item from another hero in multiplayer, the host must turn off **Lock equipped items in co-op** in the expedition menu. The lock starts enabled.

Double-press a hero portrait in the HUD or Inventory to open the **Character** tab. It lists worn equipment and shows current stats before the bracketed equipment-free values. Green marks gains and red marks losses. The three primary actions stay on the bottom row. Equipment actions automatically appear above them in equipment-slot order. Tap an equipment action to use it instantly or to get ready to aim. You can keep moving while you aim. **Edit attack gestures** accepts primary and equipment actions.

Drops of the same material pool together. Chests usually contain several gear items, with occasional gear from monsters. At the Runeforge, use **Equipment** to enhance or sell gear. Broken items sell for scraps. The **Exchange** supports several materials in one basket, +1, +10 and +50 buttons, and one **Coins** total.

## Dungeon discoveries and hazards

A wall map can reveal the full floor in both map views. Solid lines mark explored routes and dashed lines indicate routes revealed by the wall map. Tap a room or branch on the full map to set a personal waypoint. It stays visible on both maps and gives you a bearing and distance in the HUD. Co-op players can select a rally, danger, loot, or help ping and tap the map to share it. Secret chambers remain concealed on the map until you stand beside the seam and tap the wall. Watch for floor seams at trapped rooms. These rooms pull the first hero inside behind barriers. Clear the trapped enemies to drop the barriers. If the captive falls on Medium or Hard, the barriers open briefly for recovery.

Unlit dungeon geometry is black. Glowing eyes, runes, and other light sources can still be visible. Elite enemies can inflict life drain, slow movement and attacks, prolong cooldowns, or reduce damage. Their attack warnings take the colour of the curse. Curse-resistant equipment reduces its duration. The Sun symbol’s **Cleansing Light** removes active curses from nearby allies. Healing orbs bob in place and expire. They only heal injured heroes in pickup range. Stronger enemies can drop larger orbs that heal more and last longer.

Optional branch encounters include escorting a lantern, deactivating ward pillars, racing a resealing cache, and hunting a marked elite. They reward equipment and supplies.

New floors are seeded per campaign. Depending on the floor, find an iron key, operate a rune gate switch, collect gems for the final door, or do a combination of these. Earlier checkpoints retain their geometry and progress. The prior per-hero bags merge into the shared inventory. [Read the v1.4 generator review and implementation plan](REVIEW-AND-PLAN.md).

## Co-op with PlayLink

1. Open the same game version on each device. Choose **Co-op**, set a preferred hero, and select **Open PlayLink**.
2. On the host, choose **Create lobby** and **Direct QR**, then select **Invite by QR**. Put the devices on the same local network for this method.
3. On the guest, choose **Join lobby** and scan the host’s invite. The guest shows a reply for the host to scan. The pairing panel also accepts saved QR photos or pasted codes.
4. Repeat for the other guests. Everyone selects **Ready**, then the host selects **Start game**. The host resolves overlapping hero preferences and CPU companions fill open character slots.
5. The host’s **Co-op → Host settings** can continue a saved co-op expedition or start a fresh one. Close the PlayLink panel to reach the game’s Co-op menu and reopen it without breaking the lobby.

Solo menus pause the dungeon. In co-op the dungeon stays active under menus, with a red flash at the screen edge when your hero takes damage. The HUD and map point to fallen, stunned, or trapped allies. On Medium they also show revive progress.

The host runs the shared world and owns its checkpoint save. A temporary guest disconnect leaves their seat available for recovery, with the CPU covering the character in the meantime. PlayLink supports planned host handoff. For QR camera access, HTTPS usually works best. PlayLink also offers relay and opt-in PeerJS methods. See `PlayLink-README.md` for their connection requirements.

## Files

- `index.html` is the standalone release.
- `src` and `assets` contain the editable game and artwork.
- Run `python3 build.py` in this folder to rebuild `index.html`. The script uses the Python standard library.

## Level Lab

Open **level-lab.html** directly in a browser. It starts with the layout so you can inspect the floor before placing anything. Select a dungeon and level, then enter a seed or choose **Random**. Seed 0 uses the original floor plan. Use the zoom controls, rotate the map, and drag to pan. Tap a marker to inspect its coordinates and details.

| Stage | Main file | Generates |
| --- | --- | --- |
| Layout | src/dungeon-layout.js | Rooms, corridors, branches, entrance, exit, checkpoints, locked passages, switches, gems, and sites for keykeepers and guardians |
| Furnishings | src/dungeon-furnishings.js | Chests, shops, props, and lights |
| Monsters | src/dungeon-population.js | Enemy groups, keykeepers, guardians, and density scaling |
| Discoveries | src/dungeon-features.js | Wall maps, hidden chambers, traps, curse assignments, and side encounters |

Generate each stage in order. Rerolling a stage keeps its upstream snapshots and clears all later results. Select an earlier completed stage to review its snapshot without clearing results. The first result at each stage uses the game’s generation rules. Rerolls are deterministic variants for the same seed and upstream choices. The monster density slider takes effect when you generate or reroll **Monsters**.

The shared generator loads in the order declared in **build.py**. **src/dungeon-data.js** holds the generation tables and tile helpers. **src/dungeon-generator.js** exposes the separate stage functions and the game’s complete build. Update the relevant stage file, run **python3 build.py --lab** to rebuild the standalone tester, then run **python3 build.py** to rebuild the game. The lab runs the same generator source without loading the game, PlayLink, sound, or combat.

The update ZIP is a patch for the v1.6 source folder. Extract it over that folder, preserving the **src/** paths. GitHub Pages needs the rebuilt **index.html** at the same path as your previous game so browser saves remain available. Upload **level-lab.html** separately if you want to host the tester on the same site.
