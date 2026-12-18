# Building a PartyHub game

Start with one playable round: host a room, join by QR, play, show results, and replay without rejoining. Follow the [approved architecture](ARCHITECTURE.md). Use Micro Racing for real-time controls and Codenames: Pictures for turn-based play and private roles. Split Sketch is an example of private assignments and rotating roles.

## Add and register the game

1. Put views and styles, server rules, and game types under `src/games/<game>/{client,server,shared}`; create only what the game needs.
2. Add the game name, public routes, and host storage prefix to [shared room metadata](src/shared/lobby.ts). Declare game events alongside game types and compose them into the shared Socket.IO contract.
3. Register the game's display and player views in [client main](src/client/main.ts), and its factory in [server app](src/server/app.ts). Reuse [room navigation and QR links](src/client/rooms.ts), [join/resume UI](src/client/player-join.ts), and the [LobbyGame hooks](src/server/lobby.ts). Do not build a second room system or a plugin loader.

## Keep state and permissions on the server

- Keep phase, scores, and deadlines inside the room's game instance. Validate intent against membership, role, and phase. A public display is not a host, and a nickname is not a credential. Send secrets only to the authorized player connections, as Codenames does with the spymaster key.
- Choose game-specific readiness and timers. [Racing](src/games/micro-racing/server/race-session.ts) rechecks readiness after a cancellable grace period, then starts its countdown and fixed-step simulation. [Codenames](src/games/codenames-pictures/server/pictures-round.ts) uses event-driven turns and rechecks consensus when the selection countdown expires. A game need not inherit either timing model.
- Design the shared screen for viewing and the phone for touch or private information. For held controls, reset on release, cancellation, or focus loss, and expire stale input on the server. Keep optional local assets out of the image; use the [existing read-only mount pattern](README.md#codenames-pictures-rules) when needed.
- Clear only round state on replay. Reconnects recover the same identity and current authorized view. Release input on disconnect and stop game-owned timers when the shared room is ended or expires.

## Reuse optional turn cues

- Use `createTurnHaptics()` from [the shared client helper](src/client/turn-haptics.ts) on a player's phone. Call `update(phaseKey, canAct)` with a stable server-derived key for each phase, including non-actionable phases, and call `reset()` on disconnect. The first state is a baseline; only a new actionable phase can buzz. A visible tab, prior interaction and browser support are needed, so keep a visual cue.
- For the gold border, add `class="edge-glow"` to the target and a direct child `<span class="edge-glow-sweep" aria-hidden="true"></span>`. Toggle `data-edge-glow` on the target. [The shared CSS](src/client/edge-glow.css) includes a static reduced-motion outline; keep labels or other readable turn cues in place.

## Verify the playable slice

Use deterministic rules tests and focused Socket.IO checks. Follow the [local test commands](README.md#development) and existing tests for [platform](tests/platform/), [Racing](tests/micro-racing/), and [Codenames](tests/codenames-pictures/). Check parallel rooms, host/display/player permissions, reconnect without duplicates, start through replay, and ending one room without affecting another. On a real TV and phones, check QR joining, legibility, and touch response over Wi-Fi.
