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

Micro Racing is a one-lap race for 1–8 drivers. Phones are the controllers; the shared screen shows the track and standings.

From the checked-out source, with Node.js/npm and Docker installed, build and run the container:

```sh
npm run docker:build
npm run docker:run
```

The Dockerfile builds the application; no host-side `npm ci` or application build is needed for these Docker commands. The scripts use `denistimofijuk/partyhub` and the version in `package.json` as the image tag. They target `linux/amd64` by default; set `DOCKER_DEFAULT_PLATFORM` before building if your server needs another architecture.

Open `http://<server-lan-ip>:3000` on the shared display, choose **Micro Racing**, and scan the QR code on a phone on the same network. Enter a nickname and confirm it appears on the shared screen. Refresh that phone and confirm it returns as one player; close the page and confirm the roster updates. Try a second phone to check the count changes independently.

### Host a race

Set `PARTYHUB_HOST_KEY` at server startup (at least 12 characters, at most 128 UTF-8 bytes). With no key, guests can still join the lobby but nobody can start a race. Use a random key and enter it on the shared display under **Host key**. Do not put it in a join URL, the repository, or a chat message. Use a trusted LAN: plain HTTP does not encrypt the key.

For example, to enter a key without putting it in your shell history (Bash):

```sh
read -rsp 'PartyHub host key: ' PARTYHUB_HOST_KEY; printf '\n'
export PARTYHUB_HOST_KEY
npm run docker:run
unset PARTYHUB_HOST_KEY
```

For a local Node run, replace `npm run docker:run` with `npm start` after building. For TrueNAS, set the key under the app’s environment variables and keep it separate from registry credentials.

On the shared display, unlock host controls after drivers join and press **Start race**. After the countdown, hold **Go** and use the left/right buttons on the phone; **Brake** takes priority over **Go**. A race ends when everyone finishes or after 90 seconds. Guests who join after the countdown starts wait for the next race. At results press **Return to lobby** and start again without rejoining. Reconnecting drivers keep their cars during a race; reconnecting hosts must unlock their controls again.

By default, the QR uses the address shown in the shared display browser. Do not open the display via localhost if you need a scannable LAN link. If the browser address is not usable by phones, set `PARTYHUB_JOIN_ORIGIN` to an HTTP(S) origin they can reach (scheme, hostname or IP, optional port, no path). For example:

```sh
npm run docker:stop
PARTYHUB_HOST_PORT=8080 PARTYHUB_JOIN_ORIGIN=http://partyhub.home.arpa:8080 npm run docker:run
```

Use a hostname that resolves on your network, or substitute the server’s LAN IP. If the scan fails, try the printed URL directly on the phone and check Wi-Fi reachability and the host firewall for the published port. Use only a trusted LAN; do not expose the app directly to the internet. Restarting the container clears the lobby and saved reconnect identities.

Stop it with `npm run docker:stop`. To also remove the local image for the current package version, use `npm run docker:clean`. This removes the PartyHub test container and image only, preserving shared build cache and other projects.

## Publish to Docker Hub and install on TrueNAS

Use a clean checkout of the owner-approved main commit. Confirm the target platform and that the version tag is unused; never replace an existing release with different content. Authenticate locally using Docker Hub's login flow (prefer an access token stored through Docker's credential mechanism):

```sh
docker login -u denistimofijuk
npm run docker:publish
```

`docker:publish` builds the versioned image, starts a temporary container without publishing host ports, checks HTTP pages and the Socket.IO transport handshake, stops that container and pushes the image only if the checks pass. The separate `docker:build`, `docker:smoke` and `docker:push` commands are also available; use them in that order. The build records the Git revision in the image label. Record the registry digest printed by the push. Tag uniqueness is the publisher's responsibility (enable immutable tags in Docker Hub if available).

After a successful push, install the matching image in TrueNAS Custom App: repository `denistimofijuk/partyhub`, tag `0.1.0` for the first release (use the actual published version thereafter), container port `3000/TCP`, and an available host port, e.g. `3000`. No persistent volumes or privileged access are needed. For private images configure pull credentials in TrueNAS. Open the host's LAN IP and mapped port in the browser; set `PARTYHUB_JOIN_ORIGIN` only if needed. Publication and real-device acceptance are separate steps.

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
