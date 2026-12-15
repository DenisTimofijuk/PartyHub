# PartyHub

A self-hosted multiplayer party game platform for people in the same room. A shared projector displays the public game world; guests join through their phone browsers, using them as controllers or private information screens.

## Product direction

- No app installation, guest accounts or internet service required during play.
- Fast joining by QR code or local URL; simple host controls.
- Short, accessible games designed around communication, teamwork and competition.
- Target 2–8 players initially, with game-specific limits; validate on real phones and a projector.
- Deploy on a trusted local network in a single container.

## Selected games

| Game | Concept |
| --- | --- |
| Micro Racing | Top-down multiplayer racing, with steering and acceleration on phones. |
| Spaceship Crew | One shared ship; different players operate flight, navigation, engineering and other stations. |
| Defuse Together | Cooperative fictional puzzle device; players exchange private clues and instructions under time pressure. |
| Blind Driver | A driver has incomplete information; navigators communicate the route and hazards. |
| Escape Room | Shared scene, private clues and coordinated puzzle solving. |

These are product priorities, not yet finalized game specifications. Start with Micro Racing to establish the common lobby, live controls and public display. Develop the other games incrementally based on playtesting and owner priorities.

## Run on your LAN

This milestone provides the Micro Racing lobby only. It has no driving controls or race gameplay.

From the checked-out source, build and run the container:

```sh
docker build -t partyhub .
docker run --rm -d --name partyhub -p 3000:3000 partyhub
```

Open `http://<server-lan-ip>:3000` on the shared display, choose **Micro Racing**, and scan the QR code on a phone on the same network. Enter a nickname and confirm it appears on the shared screen. Refresh that phone and confirm it returns as one player; close the page and confirm the roster updates. Try a second phone to check the count changes independently.

By default, the QR uses the address shown in the shared display browser. Do not open the display via localhost if you need a scannable LAN link. If the browser address is not usable by phones, set `PARTYHUB_JOIN_ORIGIN` to an HTTP(S) origin they can reach (scheme, hostname or IP, optional port, no path). For example:

```sh
docker stop partyhub
docker run --rm -d --name partyhub -p 8080:3000 \
  -e PARTYHUB_JOIN_ORIGIN=http://partyhub.home.arpa:8080 partyhub
```

Use a hostname that resolves on your network, or substitute the server’s LAN IP. If the scan fails, try the printed URL directly on the phone and check Wi-Fi reachability and the host firewall for the published port. Use only a trusted LAN; do not expose the app directly to the internet. Restarting the container clears the lobby and saved reconnect identities.

Stop it with `docker stop partyhub`.

## Development

Use Node.js 24 LTS. The server serves the frontend and Socket.IO from the same origin. The local build has no runtime CDN dependency.

```sh
npm ci
npm run typecheck
npm test
npm start
```

`npm test` builds the app and runs focused Node.js tests, including live Socket.IO clients. `npm start` serves the build on port 3000 by default; set `PORT` to override it.

- [Architecture and initial roadmap](ARCHITECTURE.md)
- [Development and agent instructions](AGENTS.md)
- [Issues](https://github.com/DenisTimofijuk/PartyHub/issues)
- [Pull requests](https://github.com/DenisTimofijuk/PartyHub/pulls)
