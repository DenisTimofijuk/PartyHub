# PartyHub architecture

## Deployment and runtime

One Node.js process serves the built browser app and Socket.IO on the same origin. Micro Racing, Codenames: Pictures, Split Sketch, Clue Lantern, Sound Sabotage, and Music Timeline run in separate rooms in the same process, deployable as one Docker container. Displays and phones need only a browser on the trusted LAN. The server keeps room state and credentials in memory: a phone can reconnect to a live room, but restarting PartyHub clears all rooms. There is no database, external auth or cloud runtime dependency.

## Approved technology baseline (frozen)

The owner has approved the following stack. It is a binding project decision, not a suggestion.

| Component | Technology |
| --- | --- |
| Server | Node.js LTS |
| Programming language | TypeScript |
| Communication | Socket.IO |
| Frontend build | Vite |
| User interface | HTML, CSS, TypeScript (vanilla, no UI framework) |
| Game graphics | Canvas 2D |
| Active game state | In-memory |
| Automated testing | Node.js native testing where practical |
| Deployment | Single Docker container |

Do not replace, bypass or expand these architectural choices without explicit owner approval. Propose a change only when a concrete requirement or measured limitation justifies it; explain the benefit, cost and alternatives before implementation. Compatible dependency updates within the approved stack are allowed; keep the lockfile current.

## Client roles and session lifecycle

- **Host:** the creating display holds a private room-scoped host token. The host can end the room, return to the lobby after results, and use game-specific controls such as laps or team shuffle. The server starts Racing on readiness; the Codenames host starts a ready room.
- **Display:** shows public state, instructions, timers, and results. Additional displays can watch the same room without gaining host powers.
- **Player:** joins by QR or URL, registers a nickname, and uses a separate resume token to recover the same identity and authorized view.

Socket.IO checks each connection every 5 seconds and allows 10 seconds for a heartbeat response. A silent network loss can therefore take up to about 15 seconds to detect under normal scheduling. Room/game pause behavior starts when the server detects disconnection; a loss just before a turn deadline can still be detected too late.

A room code, nickname, or display URL is not authentication. Keep both tokens out of QR links and public snapshots. Room teardown (by the host or after five minutes without a host) disconnects only that room's clients and frees its state and timers. Keep rooms, connections and identities bounded. Do not expose the app directly to the internet; LAN isolation is not encryption.

## State and rendering

The server owns membership, game rules, timers, simulation, scoring, and visibility. Clients send intent; validate membership, role, phase, payload, and rate on the server. Separate public snapshots from private player state. Codenames team and role labels are public roster information; the secret key is only sent to authenticated spymasters. Never send hidden state to a public client and hide it with CSS.

Use event-driven updates for turn-based puzzles. For real-time games use a fixed simulation step independent of rendering and a measured snapshot cadence; interpolate on the projector if needed. Start with simple movement and controls; tune latency, tick rate and bandwidth on actual Wi-Fi rather than inventing performance targets. Avoid trusting timing or position supplied by phones. Support touch cancel, focus loss and stale-input expiry to avoid stuck controls.

## Source layout

- `src/server/`: HTTP entry point, rooms, lobby, and connection lifecycle.
- `src/client/`: browser entry point, room navigation, join/resume UI, and shared styles.
- `src/shared/`: cross-game contracts and utilities (no secrets).
- `src/games/<game>/`: each game's client views and styles, server rules, and shared game types. Create only the subdirectories the game needs. See [Micro Racing](src/games/micro-racing/), [Codenames: Pictures](src/games/codenames-pictures/), [Split Sketch](src/games/split-sketch/), [Clue Lantern](src/games/clue-lantern/), [Sound Sabotage](src/games/sound-sabotage/), and [Music Timeline](src/games/music-timeline/).
- `tests/`: native Node tests grouped into platform and game.

Game names, room routes and host storage keys live in `src/shared/lobby.ts`. The two app entry points register games explicitly: `src/client/main.ts` selects browser views and `src/server/app.ts` supplies room factories. The room and lobby modules own authentication, membership and cleanup; factories supply the existing `LobbyGame` hooks. Game modules own their event declarations and asset handling, with Socket.IO types composed at the shared boundary and HTTP routes wired in the server entry point.

Static registration is sufficient. Keep game rules and rendering in the game modules; extend the platform only for proven shared needs. See [Building a PartyHub game](GAME_DEVELOPMENT.md) for the smallest end-to-end implementation and test flow.

## Acceptance philosophy

Test rules deterministically where possible and use a small multiplayer integration check for relevant lifecycle/input changes. The owner performs real-world acceptance on phones and projector. Validate readability, joining, disconnection/reconnection, control responsiveness, and gameplay—not documentation volume. Automated checks cannot establish whether a game is enjoyable.
