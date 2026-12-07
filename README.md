# Drag’nDelve v0.1.12

A four-hero, torchlit dungeon crawl. Play with three CPU companions or bring up to three friends. The campaign runs through five dungeons and 25 seeded levels, with three named stages per level. Defeat Veyr, the Gold-Eater, and claim the hoard to finish the expedition.

## Play

Open `index.html` in a modern browser, pick **New expedition**, and choose your hero and difficulty. The bundled HTML contains the game, PlayLink, cover, overworld, music, and sound effects. Solo play works offline. You can also upload `index.html` to any static HTTPS host and share that URL with your co-op party.

Use the **Full screen** controls on the title, overworld, or in-game menu. The game also requests full screen on supported browsers when you enter from a menu. You can turn off automatic requests in Settings. If a phone browser offers Add to Home Screen, that may give the game more of the display. Game progress and settings are stored in the browser profile that opened the game. Keep using the same file location or hosted address to continue.

## Touch controls

Start movement gestures on the left edge and attack gestures on the right edge. Open **Settings → Edit touch zones** to drag either box into position, resize it using the corner grips, or draw a replacement in empty space on that side. Save the layout and rotate the device to edit the other orientation. **Movement side** swaps the two roles and **Show touch zones in play** displays their outlines. Touches keep their role until lifted.

| Movement gesture | Result |
| --- | --- |
| Drag | Walk. Drag farther to increase speed. Keep your thumb offset to keep walking. |
| Tap | Use a nearby interaction. |
| Double-tap | Cycle to the next available CPU hero. |
| Hold still | Stand still and steady your followers. |

For combat, tap the attack zone one, two, or three times. Each tap count can be used directly or followed by a separate hold, flick, or drag. Instant powers accept taps or holds. Aim and placement powers accept flicks or drags. Charged powers use a hold. A direct tap waits briefly when it could also be the start of a longer assigned sequence.

Tap the movement zone, then hold the second tap to open the hero picker. Aim **up** for Warrior, **right** for Ranger, **down** for Wizard, or **left** for Priest. Release to take control of an available hero. You can also tap a CPU portrait.

Double-tap a CPU character and hold the second tap to drag them. Release inside the ring to set their position relative to your facing. The formation turns with you. Pull a companion beyond the ring and deliberately keep dragging to take over mid-gesture. Sustain Quick Shot or Force Stream by keeping the final aiming drag down and steering it. The other thumb can keep the party moving.

Plant both thumbs briefly, then swipe up to rally followers or down to have them hold their ground. Followers can hold while you go elsewhere or switch to a different hero. Tap both to see party status. Double-tap both to cycle the mini-map and full map. The map shows branches off explored rooms and carries the dungeon, level, and stage names. Optional skill shortcuts and corner hints are in Settings.

## Keyboard and mouse

Move with **WASD** or the **arrow keys**. Aim at the cursor and press **1–0**, then **Q, E, R, F, T, G**, for slots 1–16. Left, right, and middle click default to slots 1, 2, and 3. Each mouse button supports single, double, and triple clicks, with a separate follow-up hold, flick, or drag for each click count.

**C** opens Character, **I** opens Inventory, **Esc** opens the game menu or goes back, **M** opens the full map, and **Tab** cycles the map views. **Space** interacts, **P** pings in co-op, and **Page Up** and **Page Down** scroll menus.

Open **Settings → Keyboard and mouse**, pick an action or slot, then add a key or mouse input. An input can also follow the slot that uses a touch gesture. Enable **Show touch gestures on desktop** to see or add those routes, including routes that have no power assigned yet. Power hints on desktop show keyboard shortcuts by default.

Assign an input to **Move to cursor** to walk toward the selected point. **Once** walks toward where you clicked or pressed. **While held** follows the moving cursor until release. **Toggle** follows it until the input is used again. A wall stops movement along that line, and manual movement takes over immediately.

## Combat controls

Open **Settings → Combat controls**, or **Character → Edit loadout**. Choose a hero and assign a power, a gesture, and a HUD group on each slot card. Tap a field to open its choices. Drag a choice onto any card or tap it to assign it to the current card. The power label identifies the source, the attack shape, and whether it aims, places, charges, or takes effect immediately. Use **×** on a slot to remove it, then save. Number keys follow the visible slot order. Custom bindings to a particular slot stay with that slot when the order changes. Instant powers can also be set to ready before activation. Unslotted equipment powers go to Reserve and appear in Loadout when worn. Identical item powers share one shortcut and increase its effect.

Pick the tap count, then choose a follow-up from the compatible options. **Assignment options** controls whether used gestures or powers appear in the choices. If visible, they move to the newly assigned slot when selected. In **Practice**, try a stroke on the pad to see the gesture, distance, and duration. Adjust **Flick ↔ Drag** to set the boundary between the two. **Advanced timing** adjusts the movement threshold, tap deadline, hold threshold, and gaps between touches.

Tap **Auto** to turn autofire on or off. While it is on, power tiles toggle inclusion in the selected set. Each hero has their own selection. Use the cursor on desktop or drag in the touch attack zone to aim. Press **Auto** twice to fire each currently ready power once, using normal cooldown gaps. Then the selected set resumes. Power tiles cast or ready their powers again when Auto is off. You can also edit the selection from **Autofire powers** in the game menu.

Use **While held** or **Toggle** on a compatible touch drag or hold, or on a desktop power binding, to repeat that power after cooldown.

### HUD groups

- **Main** holds small cooldown tiles for gesture powers. Hide short cooldowns or make these tiles touchable in **HUD groups**. Use **Fill tiles** to change how cooldowns display.
- **Reserve** starts with pages for additional powers. **Major** starts with a place for the ultimate and other long-cooldown powers.
- Each group can be hidden, switched to pages or a power web, or arranged as a row, column, or grid. With the desktop power bar enabled, Main, Reserve, and Major group together at the bottom and wrap onto two rows when needed. Turn it off in Settings to place those groups individually. A group of tiles pages when it exceeds the chosen three or four visible slots.
- A **power web** holds up to five explicitly assigned powers. The first power is the centre. Tap it to activate or ready it. Drag from it to pick a spoke, then lift over the desired power. Lift in empty space to cancel. In the group list, use the arrows to reorder or tap the target icon beside a power to make it the centre. With a keyboard, focus the centre and press **Down Arrow** to reach the spokes.
- Open **Settings → Move HUD elements** to position the groups independently for portrait or landscape. HUD background and content opacity remain adjustable in Settings.

When a cooldown finishes, the character shows a ring and spark. Completions within about half a second stack rings and sparks. In Settings, adjust the minimum duration or turn the pulses off. The default threshold is 2.5 seconds.

### Ultimates

At 2,400 lifetime party XP, every hero unlocks a different ultimate. Use **three taps, then hold on a fourth touch**, or tap its Major tile and then hold on the play area. Release once the meter reaches a threshold.

| Hold time | Effect | Cooldown |
| --- | --- | --- |
| 0.6 s | First charge | Base cooldown |
| 1.8 s | Strong charge | 1.28× base |
| 4.8 s | Full charge | 1.65× base |

A local aura pulses while you hold, with a total effect up to half the first release. The full charge stays ready while you hold. The release uses the distance to the furthest viewport corner, with gameplay range limits and dungeon walls respected. At the Runeforge, save up XP, coins, and runes to buy whole tiers, up to tier 5. Hold the ultimate’s assigned number, key, or mouse button to charge it on desktop.

## Saves and progress

Give each new expedition a name. **Continue** lists the saves with their version, difficulty and location. It also has **Export .sav** on each save and **Import .sav**. Import creates a separate slot. **Export saved expedition** in the expedition menu downloads the same latest committed checkpoint. A save file is portable JSON stored with the `.sav` extension.

| When | What is saved |
| --- | --- |
| Start a new expedition | The entrance Waystone and initial party state |
| Interact with a Waystone | The current expedition, with this Waystone as the return point |
| Travel between floors, unlock or enter a dungeon, or claim the hoard | The floors’ progress, the new arrival point, and any unlocked dungeon or completion |
| Start a boss rematch | The attempt count in the existing checkpoint |
| Win a rematch that pays rewards | The earned XP, coins, material, and item in the existing checkpoint |
| Change the co-op equipment lock | The lock in the existing checkpoint |
| Complete a co-op host handoff | The incoming host receives a copy of the last committed checkpoint. The live session transfers separately. |

A full save includes party XP, coins, materials, equipment, upgrades, statistics, and the dungeon state. Dungeon state includes map discovery, defeated and damaged enemies, doors, keys, gems, changed furniture, and persistent drops. Press **E** or tap the Waystone to activate it. Reload starts the party at the saved Waystone with fresh combat state. Device settings stay with the browser. In co-op, the host writes and exports the save.

On Easy a downed hero recovers in ten seconds. On Medium, another hero can revive them by standing on them for ten seconds without attacking. On Hard, a fallen hero returns at the next Waystone.

Monsters and treasure drop coins and materials. Walk over the drops to collect them for the party. The **Runeforge** exchanges coins for materials in adjustable quantities and shows the party’s stock beside each upgrade requirement. Each ability has 30 tiers, with additional effects at milestone tiers. Open **Preview tiers** in Character, or **Tiers** at the Runeforge, to see power, range, cooldown, unlock effects, and the price of every tier. The Runeforge keeps the selected power after an upgrade so you can buy its next tier with the same button. A damaging hit restarts the 30-second XP chain timer. Defeats during the chain raise its XP multiplier.

Follow the main route and explore the side branches for caches and larger packs. Patrols move while they’re within view of a player. Iron doors open with keys dropped by nearby keykeepers. Hover over lit characters, enemies, objects, or loot to see their labels. Approach a fountain and select **Offer 1 coin** to toss in a coin. Each fountain accepts one offering from the party. The coin remains visible in the basin and the offering counts toward the floor total. Offerings and spent coins are committed at Waystones. Bump or hit movable furniture to move it. Strong hits can smash chairs, tables, and urns. Complete the guardians to unlock the next passage. The fifth level in each dungeon has a mid-level mini-boss and a dungeon boss at the end. After you clear a dungeon, the overworld helmet travels to the newly unlocked one.

Select a cleared dungeon on the **Overworld** to start a boss rematch. You can also open **Boss rematches** from the expedition menu. A rematch uses a separate arena and returns the party to its expedition afterward. Attempts are counted separately for each boss as soon as you enter their arena. Winning either of the first two attempts earns party XP, coins, materials, and an item. Attempt three and later give the boss twice its normal health and damage and grant no loot or XP.

The game reads earlier checkpoints from the same browser save location. It retains defeated enemies and opens any new iron doors already behind a v1.0 checkpoint.

## Dev menu

Turn on **Dev tools** in Settings, then open **Dev menu** from Settings or the expedition menu. The three quick sliders control monster count, health, and damage. Their maxima are **10×**, **15×**, and **15×** respectively. Their defaults are **10×**, **2.5×**, and **2.5×** relative to v1.1. Hit **Apply** to use your settings. Health changes preserve the remaining health fraction. Count is fixed when a floor is first entered, so returning to a floor preserves its population and defeated enemies.

**Advanced Dev menu** includes encounter behavior, party and recovery, combat, loot and prices, boss anchors, lighting, furniture, touch gestures, and stats for each hero, ability, monster type, and enemy attack. All Dev slider maxima are five times their v1.2 values. **Reset to defaults** prepares a reset. Select **Apply** to confirm it. Turning off Dev tools restores the default values and keeps your custom settings for later.

In co-op, the host applies world settings for the expedition. Touch layouts and gesture settings for each device stay local.

## Inventory, character stats and actions

Open **Inventory** from the HUD or press **I**. Everyone shares the same item list. The **+** beside an item equips it for the selected hero. A border matching a hero’s colour identifies who is wearing it. Select an item to compare its effects against your current kit, choose a hand, unequip it, or manage a rune. Mark an item as a favourite to include it in the favourites filter and protect it from sale or scrapping. All pixel item-group filters start enabled. Press a group once to toggle it and press the same group again to show only that group. **All** restores every group.

The Warrior can use a sword in each hand. The Priest can use two shields or a great hammer with a shield. The Wizard can equip two wands or two books. To take an equipped item from another hero in multiplayer, the host must turn off **Lock equipped items in co-op** in the expedition menu. The lock starts enabled.

Double-press a hero portrait in the HUD or Inventory to open the **Character** tab. It lists worn equipment and shows current stats before the bracketed equipment-free values. Green marks gains and red marks losses. The character tab shows the current powers and gesture bindings. **Edit loadout** lets you assign powers from the hero, worn equipment, and their ultimate to gestures and HUD slots. You can keep moving while you use the action side or a HUD shortcut.

Drops of the same material pool together. Chests usually contain several gear items, with occasional gear from monsters. At the Runeforge, use **Equipment** to enhance or sell gear. Broken items sell for scraps. The **Exchange** supports several materials in one basket, +1, +10 and +50 buttons, and one **Coins** total.

## Dungeon discoveries and hazards

The mini-map follows the controlled hero. Both maps reveal short stretches of corridor and branches as any hero ventures into them. The selected hero’s trail uses their colour and the rest of the party’s explored trail is pale. The full map can show any hero’s trail. Dashed lines mark routes shown by wall maps, and Runeforges and Waystones use their actual dungeon positions. Tap a route on the full map to set a personal waypoint. It stays visible on both maps and gives you a bearing and distance in the HUD. Co-op players can select a rally, danger, loot, or help ping and tap the map to share it. Secret chambers remain concealed on the map until you stand beside the seam and tap the wall. Watch for floor seams at trapped rooms. These rooms pull the first hero inside behind barriers. Clear the trapped enemies to drop the barriers. If the captive falls on Medium or Hard, the barriers open briefly for recovery.

Each companion has a colour-matched edge chevron while off-screen. It nudges twice when the companion first drops out of view. Farther companions have smaller chevrons. Hero light reach and attack light intensity can be raised in Settings. Socketed runes extend the wearer’s torchlight, and spells cast more light than physical attacks. Unlit dungeon geometry is black. Glowing eyes, runes, and other light sources can still be visible. Elite enemies can inflict life drain, slow movement and attacks, prolong cooldowns, or reduce damage. Their attack warnings take the colour of the curse. Curse-resistant equipment reduces its duration. The Sun symbol’s **Cleansing Light** removes active curses from nearby allies. Healing orbs bob in place and expire. They only heal injured heroes in pickup range. Stronger enemies can drop larger orbs that heal more and last longer.

Optional branch encounters include escorting a lantern, deactivating ward pillars, racing a resealing cache, and hunting a marked elite. They reward equipment and supplies.

New floors are seeded per campaign. Depending on the floor, find an iron key, operate a rune gate switch, collect gems for the final door, or do a combination of these. Earlier checkpoints retain their geometry and progress. The prior per-hero bags merge into the shared inventory. [Read the v1.4 generator review and implementation plan](REVIEW-AND-PLAN.md).

## Co-op with PlayLink

1. Open the same game version on each device. Choose **Co-op → Open lobby**. The host chooses **Host by QR**. A guest chooses **Join by QR**.
2. The guest scans the invite, then the host scans the guest’s reply. Both can paste a pairing code or use a QR photo. Use the same local network for direct pairing.
3. Everyone selects **Ready**. The host selects **Start game**, then chooses a new expedition or a named Waystone save.
4. To bring friends into an ongoing solo game, open **Invite players into this expedition** from the expedition menu. Connect in the lobby and choose **Continue current expedition together** after pressing Start game.
5. In a live co-op expedition, the host opens **Lobby and invites** from the game menu. Send a fresh invite. Once connected, the new player takes an available companion and joins the live expedition. The party can have up to four players.

In an open host lobby, choose **Invite via PeerJS** to create a join code, or **New PeerJS invite** to rotate it. When enabled from a Quick QR lobby, PlayLink saves that lobby for PeerJS pairing. Connected players keep their seats. On a guest device, enable PeerJS and open **Saved lobbies and connection options → Join lobby** to enter the code.

Solo menus pause the dungeon. In co-op the dungeon stays active under menus, with a red flash at the screen edge when your hero takes damage. The HUD and map point to fallen, stunned, or trapped allies. On Medium they also show revive progress.

The host runs the shared world and owns its checkpoint save. A temporary guest disconnect leaves their seat available for recovery, with the CPU covering the character in the meantime. PlayLink supports planned host handoff. For QR camera access, HTTPS usually works best. PlayLink also offers relay and opt-in PeerJS methods. See `PlayLink-README.md` for their connection requirements.

## Optional gameplay modules

The host can switch **Fountain offerings** off under **Dev menu → Gameplay modules → Apply**. With offerings off, fountains behave as furniture and no coins are taken. Installed modules are discovered from the JavaScript files in `src/mechanics/` when you build the game. Remove `src/mechanics/fountain.js` and rebuild to omit the feature entirely. The layout and standard interactions still load, and the module’s control is absent from Dev settings.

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

The v0.1.12 update ZIP is a patch for the v0.1.11 game source folder and includes the rebuilt standalone game. The prior Level Lab update can be applied independently. Extract it over that folder, preserving the **src/** paths. GitHub Pages needs the rebuilt **index.html** at the same path as your previous game so browser saves remain available. Upload **level-lab.html** separately if you want to host the tester on the same site.
