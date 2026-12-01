# Drag’nDelve

A four-hero, torchlit dungeon crawl. Play with three CPU companions or bring up to three friends. The campaign runs through five dungeons and 25 fixed levels, with three named stages per level. Defeat Veyr, the Gold-Eater, and claim the hoard to finish the expedition.

## Play

Open `index.html` in a modern browser, pick **New expedition**, and choose your hero and difficulty. The bundled HTML contains the game, PlayLink, cover, overworld, music, and sound effects. Solo play works offline. You can also upload `index.html` to any static HTTPS host and share that URL with your co-op party.

Use the **Full screen** controls on the title, overworld, or in-game menu. The game also requests full screen on supported browsers when you enter from a menu. You can turn off automatic requests in Settings. If a phone browser offers Add to Home Screen, that may give the game more of the display. Game progress and settings are stored in the browser profile that opened the game. Keep using the same file location or hosted address to continue.

## Touch controls

Start movement gestures in the lower left and actions in the lower right. Settings lets you swap sides and change the corner depth. Touches keep their role when they cross to the other side.

| Gesture | Movement corner | Action corner |
| --- | --- | --- |
| Drag | Walk. Drag farther to increase speed. Keep your thumb offset to keep walking. | Aim the frequent attack and lift to use it. A short flick aims and fires quickly. |
| Tap | Use the nearby interaction shown at the bottom of the screen. | Use the frequent attack in your last aim direction or facing. |
| Double-tap | Take over the nearest available CPU companion in sight. | Ready the third ability, then place it, aim it or activate it with the next action touch. |
| Hold still | Stand still and steady your followers. | Defend. Drag the Ranger’s preview to place Barrier. |

Double-tap a CPU character and hold the second tap to drag them. Release inside the ring to set their position in formation. Pull them through the ring and deliberately keep dragging to take control mid-gesture. You can also tap an available CPU portrait. The Ranger sustains Quick Shot by aiming and keeping the action thumb down. Hold and steer the Wizard’s Force Stream with the action thumb after arming it. The other thumb can keep the party moving.

Plant both thumbs briefly, then swipe up to rally your followers or down to hold them in place. Tap both to see party status. Double-tap both to open the local map. Optional skill shortcuts and corner hints are in Settings.

On a keyboard, move with **WASD** or the **arrow keys**, aim with the pointer, and use **1–3** for skills. Hold the key to sustain a channel. A mouse click aims the frequent attack. **E** interacts, **Q** takes over a CPU companion, **R** rallies, **M** opens the local map, **F** requests full screen, and **Esc** opens or closes the menu.

## Progress

Visit a **Waystone** to save the party’s XP, loot, upgrades, and changes in the dungeon. Defeated monsters stay gone as you backtrack. If you reload or wipe, the game restores the last saved Waystone and places the party there. On Easy a downed hero recovers in ten seconds. On Medium, another hero can revive them by standing on them for ten seconds without attacking. On Hard, a fallen hero returns at the next Waystone.

Monsters and treasure drop coins and materials. Walk over the drops to collect them for the party. The **Runeforge** exchanges coins for materials and upgrades all four heroes’ abilities using shared XP and scraps. Every third rank unlocks an ability tier. A damaging hit restarts the 30-second XP chain timer. Defeats during the chain raise its XP multiplier.

Follow the main route and explore the side branches for caches and larger packs. Complete the guardians to unlock the next passage. The fifth level in each dungeon has a mid-level mini-boss and a dungeon boss at the end. After you clear a dungeon, the overworld helmet travels to the newly unlocked one.

## Co-op with PlayLink

1. Open the same game version on each device. Choose **Co-op**, set a preferred hero, and select **Open PlayLink**.
2. On the host, choose **Create lobby** and **Direct QR**, then select **Invite by QR**. Put the devices on the same local network for this method.
3. On the guest, choose **Join lobby** and scan the host’s invite. The guest shows a reply for the host to scan. The pairing panel also accepts saved QR photos or pasted codes.
4. Repeat for the other guests. Everyone selects **Ready**, then the host selects **Start game**. The host resolves overlapping hero preferences and CPU companions fill open character slots.
5. The host’s **Co-op → Host settings** can continue a saved co-op expedition or start a fresh one. Close the PlayLink panel to reach the game’s Co-op menu and reopen it without breaking the lobby.

The host runs the shared world and owns its checkpoint save. A temporary guest disconnect leaves their seat available for recovery, with the CPU covering the character in the meantime. PlayLink supports planned host handoff. For QR camera access, HTTPS usually works best. PlayLink also offers relay and opt-in PeerJS methods. See `PlayLink-README.md` for their connection requirements.

## Files

- `index.html` is the standalone release.
- `src` and `assets` contain the editable game and artwork.
- Run `python3 build.py` in this folder to rebuild `index.html`. The script uses the Python standard library.
