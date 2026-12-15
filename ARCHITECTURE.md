# Starting architecture

Status: initial working design, subject to focused revision when implementation or playtesting supplies evidence. This is not a framework-building project.

## Deployment and runtime

One Node.js server serves a built browser application and Socket.IO connections over the local network. The projector PC and phones need only a browser. Use one process and in-memory active session state initially; no database, external auth, Redis, cloud service or internet dependency during gameplay. Deploy as a single Docker container once the first playable game is ready. Restarting the process may end the active session; phone reconnects during the running session must be supported.

Initial stack: Node.js LTS, TypeScript, Socket.IO, Vite with vanilla TypeScript/HTML/CSS, and Canvas 2D for games that need a rendered world. Use built-in Node testing where practical. Pin dependencies with a lockfile; choose exact versions at implementation time. Do not introduce React, Phaser, a physics engine or persistence until actual requirements justify them. A small QR-generation dependency is acceptable if needed. No service worker, native app, motion sensors or HTTPS-only feature is required for the initial controller.

## Client roles and session lifecycle

- Host: create/manage lobby, select game, start/end/restart rounds. Host authorization is established separately from player identity; never grant it merely because a client visits the host route.
- Projector: fullscreen, read-only public game state, instructions, timers, results; audio originates here by default.
- Player: nickname, connection/rejoin state, game-specific controls and private view.

A QR code or explicit local URL leads guests to the join screen. Use opaque session/player credentials with unpredictable identifiers, not a room code or nickname as authentication. Keep the host credential out of the public QR and public state. Reconnecting players recover the same identity and current authorized state. On disconnect, release held real-time controls immediately (also expire stale input); show status and allow rejoin. The host can return to the lobby without requiring everyone to rejoin.

Start with one active room on a trusted LAN; do not expose the service to the public internet. Treat connected clients as untrusted. Validate input type/range, rate and phase; constrain message and nickname sizes, render user text safely, and do not accept client-computed scores or roles. Provide clear errors and bounded resource usage. Do not broadcast private roles, hidden clues or reconnect credentials. LAN isolation is not encryption; keep sensitive data out of the app and do not claim HTTP traffic is confidential.

## State and rendering

The server owns membership, game lifecycle, authoritative rules, timers, simulation, scoring and state visibility. Clients send intent; the server validates it. Use public snapshots for projector, per-player projections for phones, and separately authorized host operations. Never send complete hidden state to a client and hide it with CSS.

Use event-driven updates for turn-based puzzles. For real-time games use a fixed simulation step independent of rendering and a measured snapshot cadence; interpolate on the projector if needed. Start with simple movement and controls; tune latency, tick rate and bandwidth on actual Wi-Fi rather than inventing performance targets. Avoid trusting timing or position supplied by phones. Support touch cancel, focus loss and stale-input expiry to avoid stuck controls.

## Suggested layout (create only when needed)

- src/server/: lobby, connection handling, game lifecycle, server-side game modules.
- src/client/: host, projector, player interfaces and game-specific rendering/controls.
- src/shared/: message/state types and genuinely shared utilities (no secrets).
- tests/: focused rules and integration tests as needed.

The platform should provide the minimum lifecycle and routing used by the implemented games. Avoid a generic engine, plugin loader, ECS, rules DSL or scenario editor before evidence shows a need. Game-specific simulations, roles, puzzles and scoring remain in their modules. Extract a reusable puzzle/scenario format only after more than one real scenario warrants it.

## Initial roadmap

1. Runnable lobby: server, host/display/player routes, QR/URL join, distinct identities, connection status and reconnect, minimal host authorization and basic multiplayer acceptance.
2. Micro Racing vertical slice: one top-down track, touch steering and throttle/brake, authoritative movement and lap/finish rules, public race/results display, replay. Keep collision/drifting/extra tracks optional until the basic game is fun.
3. Local deployment: Docker, simple actual run instructions, playtest on phones and projector. Address real network/UX problems before expanding.
4. Spaceship Crew, Defuse Together, Blind Driver and Escape Room: sequence and scope based on owner decisions and playtests. Prefer an initial small cooperative scenario per game; reuse the existing platform rather than rewriting it.

Steps are directional, not a fixed backlog. Create a dedicated issue just before working on each bounded deliverable. Do not build speculative features or a tournament system yet.

## Acceptance philosophy

Test rules deterministically where possible and use a small multiplayer integration check for relevant lifecycle/input changes. The owner performs real-world acceptance on phones and projector. Validate readability, joining, disconnection/reconnection, control responsiveness, and gameplay—not documentation volume. Automated checks cannot establish whether a game is enjoyable.
