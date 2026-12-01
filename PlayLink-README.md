# PlayLink 1.0.0

PlayLink is the browser multiplayer, lobby and paired-device manager extracted from Track N Trace. Keep `playlink.js` beside your game. It bundles the QR reader, QR generator, transport code and an isolated lobby panel. You can use it with a classic script tag in a standalone HTML game.

## Quick start

Add this block to an HTML game. Use a unique, stable game ID and give each compatible build the same game version.

```html
<button id="multiplayer-button">Multiplayer</button>
<div id="multiplayer-panel"></div>
<script src="./playlink.js"></script>
<script>
  const multiplayer = PlayLink.create({
    mount: document.getElementById('multiplayer-panel'),
    gameId: 'my-game',
    gameVersion: '1.0',
    maxPlayers: 4,
    initialSettings: { target: 10 },
    validateSettings: settings =>
      Number.isInteger(settings?.target) && settings.target >= 1 && settings.target <= 100
  });

  document.getElementById('multiplayer-button').onclick = () => multiplayer.open();
  multiplayer.on('state', state => console.log(state.phase, state.players));
  multiplayer.on('game-start', ({ id, data, resuming }) => {
    console.log('Start or rejoin', id, data, resuming);
  });
  multiplayer.on('message', ({ from, data }) => {
    console.log('Game message', from, data);
  });
  multiplayer.on('game-end', ({ id, reason }) => {
    console.log('Return to game menu', id, reason);
  });
</script>
```

Open the same game on two devices. On the host, choose **Multiplayer → Create lobby → Direct QR**, then **Invite by QR**. On the guest, choose **Join lobby → Scan QR**. The guest then shows a reply for the host to scan. Each side can also read a saved QR photo or paste its pairing code. In the lobby, both players mark themselves **Ready** and the session controller presses **Start game**.

PlayLink manages connection setup and forwards game data. The game supplies its rules, simulation, rendering, validation of incoming moves and handling for paused or missing players. Use the host as the authority and validate every guest message before applying it to the game.

## Connections and requirements

| Method | How to use it | Requirements |
| --- | --- | --- |
| **Direct QR** | The host and guest exchange a QR invite and reply. The panel also accepts photos and text codes. | A modern browser with WebRTC data channels, secure random bytes, CompressionStream and DecompressionStream. Both devices need a reachable local route such as the same Wi-Fi. The browser must grant any local-network permission it requests. |
| **Local relay** | Open a relay tab, attach it to the player host, and invite guests through the relay. A relay tab on another device uses the QR exchange. A same-origin relay tab can also be found using BroadcastChannel. | Keep the relay tab open while players join. Players use their own WebRTC game links once joined. The relay can moderate its waiting list. |
| **PeerJS** | On both devices, explicitly turn on PeerJS, then exchange a join code and compare the two verification codes. Returning guests can reconnect through their saved lobby when PeerJS is enabled. | Internet, Web Crypto and a reachable peer route. By default it loads a pinned PeerJS build from jsDelivr, uses PeerJS Cloud for signaling, and uses Google STUN. This build supplies no TURN service. Restrictive networks may still require Direct QR or a local relay. |

Camera access depends on browser security context and permission. Use HTTPS or localhost where possible. Browsers that allow camera access for local files can also scan from `file://`. If camera access is unavailable, choose **Read QR photo** or **Paste pairing code**. Browser storage is local to the current browser profile and origin. Private browsing and local-file storage policies can affect whether a saved lobby survives reopening.

Direct QR and the local relay require no external requests. Disable the PeerJS option entirely for a strictly offline game by passing `peerJS: false`. PeerJS consent lasts for the current tab. Its reconnect preference is saved. To check a known device, both sides also opt in to **Share online status with paired devices**. The lookup can reveal the name of a lobby the two devices share. It reports only a general status for other lobbies. Pairing credentials remain in browser storage.

Each game has its own records and protocol address space. Keep `gameId` unchanged across updates that should retain lobbies. Change `gameVersion` when you change an incompatible game protocol. A PlayLink invite works with matching PlayLink games. Track N Trace’s built-in invites and saves use a separate protocol and storage.

A relay opens the same page by default, with `#playlink-relay=YOUR-GAME-ID` to launch its relay view. A game with custom hash routing can pass a `relayURL` for a relay-compatible page that creates the same PlayLink instance. Use the same origin for automatic tab discovery. Set `relay: false` to hide relay controls.

## Integration API

`PlayLink.create(options)` returns one instance. Use one instance per game page. Load it after its mount element is available.

| Option | Meaning |
| --- | --- |
| `mount` | Required HTMLElement for the lobby panel. |
| `gameId` | Required unique lowercase ID, up to 32 letters, digits or hyphens. Must start with a letter or digit. |
| `gameVersion` | Required compatibility string, up to 24 letters, digits, dots, underscores or hyphens. Must start with a letter or digit. |
| `maxPlayers`, `minPlayers` | Total seats including the host, from 2 to 8. Defaults are 4 seats and 2 to start. The minimum can be 1 for an empty-lobby or solo test. |
| `open`, `playerName` | Start with the panel visible, or provide a default display name. |
| `peerJS`, `relay`, `relayURL` | Enable optional transport controls. Both transports are available by default. PeerJS makes requests only after consent. |
| `initialSettings`, `validateSettings(value)` | JSON lobby settings, up to 8,000 UTF-8 bytes. Return `false` or throw to reject a value. Validate on both host and guest. The `settings` field of state exposes the accepted value. |
| `captureState({ nextHostId, state })`, `validateHandoffState(checkpoint)` | Optional synchronous functions for handing off a running game. See below. |

| Instance method | Behaviour |
| --- | --- |
| `open()`, `close()` | Show or hide the panel. Closing the panel preserves its connections and stops the camera. |
| `leave()` | Open the leave confirmation. The host may close the lobby or offer a handoff. |
| `destroy()` | Release channels, camera, listeners and UI when unmounting the plugin. Use `leave()` for the normal player-facing exit. |
| `getState()`, `on(event, listener)` | Read a detached state snapshot and subscribe to events. `on` returns an unsubscribe function. Read the initial state separately. |
| `setName(name)`, `setReady(boolean)` | Update the local display name or readiness. Readiness is rechecked by the host. |
| `setSettings(value)` | The current settings manager can propose new settings in the lobby. The host validates them and clears readiness. |
| `startGame(data)`, `endGame(reason)` | The connection host starts a ready lobby or ends the current game. Start data is optional JSON of up to 24,000 UTF-8 bytes. `startGame` and `endGame` return whether the action was accepted. |
| `send(data, { to, replaceable } = {})` | Send JSON of up to 48,000 UTF-8 bytes. A guest sends to the host. The host can broadcast or target another player by ID. Mark frequent, superseded snapshots `replaceable: true` so they can be dropped on a congested link. A successful return means PlayLink accepted the call for dispatch. Add application-level acknowledgements for important game actions. |

The panel provides **Pass settings**, **Pass controls** and **Remove**. Passing controls does not change who runs the game connection. Use **Hand off and leave** to move the active connection to another player.

### Events

| Event | Detail |
| --- | --- |
| `state` | `{ lobbyId, lobbyName, localId, hostId, isHost, controllerId, directorId, phase, players, settings, gameId, recovering, handoffPending, sessionOnly, relayAttached, peerJSEnabled }`. `phase` is `idle`, `waiting`, `lobby` or `game`. The state field `gameId` identifies the current match. Player records include ID, name, method and ready state. |
| `start-request` | `{ by }`. On the connection host, an optional listener can start the simulation and call `startGame(initialData)` when it is ready. In the absence of a listener, the lobby button calls `startGame()` automatically. |
| `game-start` | `{ id, data, resuming }`. Use this to enter gameplay. `resuming` means the guest reconnected to a match it already knows. |
| `game-end` | `{ id, reason }`. Use this to leave gameplay and release game-local input or resources. |
| `message` | `{ from, data }`. `from` is the authenticated connection’s player ID. Validate the game-specific contents of `data`. |
| `recovery` | `{ playerId, active }` on the affected connection. The host can send a fresh authoritative snapshot when `active` becomes false. Use `state.recovering` for a lobby-wide view. |
| `handoff` | `{ hostId, isHost, gameId, checkpoint }` for players who stay. The next host receives the checkpoint. Other guests receive `null`. |
| `notice` | A status string suitable for a game’s notification display. |

### Game state and handoff

Make the connection host responsible for accepting moves and producing authoritative results. For example, a guest can call `multiplayer.send({ type: 'move', x, y })`. The host checks the player's turn and legal bounds before applying it. The host then calls `multiplayer.send({ type: 'state', positions }, { replaceable: true })` to publish the current positions.

A lobby can be handed off without game-specific code. For a running game, add these hooks when creating the instance:

```js
captureState: () => ({ tick: simulation.tick, entities: simulation.entities }),
validateHandoffState: value =>
  Number.isInteger(value?.tick) && Array.isArray(value.entities)
```

The outgoing host captures a JSON checkpoint after replacement links open. The assembly limit is about 1.4 MB of UTF-8 checkpoint data. Pause game input and authoritative updates while `state.handoffPending` is true. In a `handoff` listener, the new host restores its simulation from `checkpoint` before it resumes publishing. When `handoffPending` clears, guests can send input to the new host. If a link or checkpoint fails during preparation, the original host stays in control. The game can resume under that host when the pending flag clears.

Handoff is planned and requires an accepting player. The transferred session serves its existing players. Open a new session for new invitations. The saved lobby remains with its creator. A sudden host loss still ends the session if its connection cannot recover.

## Match the game's style

The panel uses a Shadow DOM, so game selectors such as `button { ... }` do not change its controls. Set CSS custom properties on the mount element to match your theme. Keep text and background colours paired for normal, accent and danger controls.

```css
#multiplayer-panel {
  --playlink-bg: #171d28;
  --playlink-panel: #252d3c;
  --playlink-text: #f1f5ff;
  --playlink-muted: #c5cedd;
  --playlink-border: #687991;
  --playlink-button: #38465a;
  --playlink-accent: #fed18a;
  --playlink-on-accent: #22170c;
  --playlink-danger: #762d3a;
  --playlink-on-danger: #fff1f1;
  --playlink-radius: 10px;
  --playlink-font: 15px/1.45 system-ui, sans-serif;
}
```

For layout overrides, select the wrapper with `#multiplayer-panel > [part="root"]`. The wrapper exposes `::part(panel)` and `::part(dialog)`. If your Content Security Policy blocks inline styles, authorize the bundled style with a matching CSP hash, or adapt the module to use your approved stylesheet. PeerJS also needs its opt-in script and network destinations allowed by your policy.

### Browser and dependency references

- [Camera permissions and secure contexts](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)
- [BroadcastChannel and same-origin tabs](https://developer.mozilla.org/en-US/docs/Web/API/Broadcast_Channel_API)
- [PeerJS signaling and browser connections](https://peerjs.com/client/faq)
- QR Code Generator for JavaScript (MIT) and jsQR (Apache 2.0) are bundled. Their notices are in `playlink.js`.
