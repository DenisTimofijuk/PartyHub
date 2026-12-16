# Starting architecture

Status: owner-approved technology baseline; other design details may evolve through focused implementation and playtesting. This is not a framework-building project.

## Deployment and runtime

One Node.js server serves a built browser application and Socket.IO connections over the local network. The projector PC and phones need only a browser. Use one process and in-memory active session state initially; no database, external auth, Redis, cloud service or internet dependency during gameplay. Deploy the initial lobby as a single Docker container for LAN acceptance before building gameplay. Restarting the process may end the active session; phone reconnects during the running session must be supported.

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

Do not replace, bypass or expand these architectural choices without explicit owner approval. Propose a change only when a concrete requirement or measured limitation justifies it; explain the benefit, cost and alternatives before implementation. This freezes technology choices, not exact dependency versions or every implementation detail: select supported versions, commit the lockfile, and maintain compatible updates normally. Small, justified supporting dependencies (e.g. QR generation) are allowed; do not introduce React, Phaser, a physics engine, database or additional runtime service without approval. No service worker, native app, motion sensors or HTTPS-only feature is required for the initial controller.

## Client roles and session lifecycle

- Host: create/manage lobby, select game, start/end/restart rounds. Host authorization is established separately from player identity; never grant it merely because a client visits the host route.
- Projector: fullscreen public game state, instructions, timers, results; audio originates here by default. A room is created by a display and gets a private host credential tied to that room. Only its host sets laps, returns from results and ends the room. Additional displays watch the same public snapshots. The server starts the countdown when all connected drivers ready up. These controls affect only the temporary round; access to the display does not grant administrative privileges.
- Player: nickname, connection/rejoin state, game-specific controls and private view.

A QR code or explicit local URL leads guests to the join screen. Use opaque session/player credentials with unpredictable identifiers, not a room code or nickname as authentication. Keep the host credential out of the public QR and public state. Reconnecting players recover the same identity and current authorized state. On disconnect, release held real-time controls immediately (also expire stale input); show status and allow rejoin. The host can return to the lobby without requiring everyone to rejoin.

The prototype runs multiple isolated, in-memory rooms on a trusted LAN; each has its own QR, roster, settings, race and timer. Ending a room (or a five-minute host absence) disconnects its clients and frees room state. There is a server-wide room limit. Do not expose the service to the public internet. Treat connected clients as untrusted. Validate input type/range, rate and phase; constrain message and nickname sizes, render user text safely, and do not accept client-computed scores or roles. Provide clear errors and bounded resource usage. Do not broadcast private roles, hidden clues or reconnect credentials. LAN isolation is not encryption; keep sensitive data out of the app and do not claim HTTP traffic is confidential.

## State and rendering

The server owns membership, game lifecycle, authoritative rules, timers, simulation, scoring and state visibility. Clients send intent; the server validates it. Use public snapshots for projector, per-player projections for phones, and separately authorized host operations. Never send complete hidden state to a client and hide it with CSS.

Use event-driven updates for turn-based puzzles. For real-time games use a fixed simulation step independent of rendering and a measured snapshot cadence; interpolate on the projector if needed. Start with simple movement and controls; tune latency, tick rate and bandwidth on actual Wi-Fi rather than inventing performance targets. Avoid trusting timing or position supplied by phones. Support touch cancel, focus loss and stale-input expiry to avoid stuck controls.

## Source layout

- `src/server/`: HTTP entry point, rooms, lobby, and connection lifecycle.
- `src/client/`: browser entry point, room navigation, join/resume UI, and shared styles.
- `src/shared/`: cross-game contracts and utilities (no secrets).
- `src/games/<game>/`: each game's client views and styles, server rules, and shared game types. Create only the subdirectories the game needs. The existing games are [Micro Racing](src/games/micro-racing/) and [Codenames: Pictures](src/games/codenames-pictures/).
- `tests/`: focused rules and integration tests.

Game names, room routes and host storage keys live in `src/shared/lobby.ts`. The two app entry points register games explicitly: `src/client/main.ts` selects browser views and `src/server/app.ts` supplies room factories. The room and lobby modules own authentication, membership and cleanup; factories supply the existing `LobbyGame` hooks. Game modules own their event declarations and asset handling, with Socket.IO types composed at the shared boundary and HTTP routes wired in the server entry point.

The platform should provide the minimum lifecycle and routing used by the implemented games. Avoid a generic engine, plugin loader, ECS, rules DSL or scenario editor before evidence shows a need. Game-specific simulations, roles, puzzles and scoring remain in their modules. Extract a reusable puzzle/scenario format only after more than one real scenario warrants it.

## Initial roadmap

1. Docker-deployable lobby: game selection, a shared Racing display, phone QR/URL join, distinct identities, live connection status and reconnect. Verify deployment with real phones. No privileged controls in this slice.
2. Micro Racing vertical slice: drivers ready up on their phones and room hosts manage settings and replay; require authorization for any future privileged host operations. Build one top-down track, touch steering and throttle/brake, authoritative movement and lap/finish rules, public race/results display, replay. Keep collision/drifting/extra tracks optional until the basic game is fun.
3. Local playtesting: test the playable slice on phones and projector. Address real network/UX problems before expanding.
4. Spaceship Crew, Defuse Together, Blind Driver and Escape Room: sequence and scope based on owner decisions and playtests. Prefer an initial small cooperative scenario per game; reuse the existing platform rather than rewriting it.

Steps are directional, not a fixed backlog. Create a dedicated issue just before working on each bounded deliverable. Do not build speculative features or a tournament system yet.

## Acceptance philosophy

Test rules deterministically where possible and use a small multiplayer integration check for relevant lifecycle/input changes. The owner performs real-world acceptance on phones and projector. Validate readability, joining, disconnection/reconnection, control responsiveness, and gameplay—not documentation volume. Automated checks cannot establish whether a game is enjoyable.
