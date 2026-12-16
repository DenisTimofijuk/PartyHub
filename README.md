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
| Codenames: Pictures | 20 pictures per round from your local deck, private spymaster maps, and consensus-based guesses. |
| Spaceship Crew | One shared ship; different players operate flight, navigation, engineering and other stations. |
| Defuse Together | Cooperative fictional puzzle device; players exchange private clues and instructions under time pressure. |
| Blind Driver | A driver has incomplete information; navigators communicate the route and hazards. |
| Escape Room | Shared scene, private clues and coordinated puzzle solving. |

These are product priorities, not yet finalized game specifications. Start with Micro Racing to establish the common lobby, live controls and public display. Develop the other games incrementally based on playtesting and owner priorities.

## Run on your LAN

Micro Racing is a 1–5 lap race for 1–8 drivers. Phones are the controllers; the shared screen shows the track and standings.

From the checked-out source, with Node.js/npm and Docker installed, build and run the container:

```sh
npm run docker:build
npm run docker:run
```

The Dockerfile builds the application; no host-side `npm ci` or application build is needed for these Docker commands. The scripts use `denistimofijuk/partyhub` and the version in `package.json` as the image tag. They target `linux/amd64` by default; set `DOCKER_DEFAULT_PLATFORM` before building if your server needs another architecture.

Open `http://<server-lan-ip>:3000` on the shared display, choose **Micro Racing**, and click **Host room**. The room gets a random ID and its own QR code. Scan it on phones on the same network. Enter a nickname and confirm it appears on the shared screen. Refresh that phone and confirm it returns as one player; close the page and confirm the roster updates. Try a second phone to check the count changes independently.

### Host, watch or switch rooms

The Micro Racing directory lists existing rooms. On another TV select **Open display** for the same race, or **Host room** for a separate one. Phones can scan a room’s QR or choose **Join as player**. **Switch room** leaves the old connection before joining another.

The creating TV tab controls laps and replay. It can use **End room** to disconnect everyone in that room without affecting other races. Reloading that tab retains its host controls. If all host connections are gone for five minutes, the server closes the abandoned room and drops its timers and reconnect data.

### Start a race

On the room’s host screen, set **Laps**. There is no Start button: the dashboard shows each connected driver’s readiness. Once all drivers tap **Ready**, they have three seconds to tap **Not ready** and cancel. Then the shared screen switches to the race view and starts the 3–2–1 countdown. The lap count is locked once the countdown starts.

After the 3–2–1 countdown, slide left/right to steer and move the vertical slider up to accelerate or down to brake. Both short sliders spring back to neutral when released. A race ends when everyone finishes or the time limit of 90 seconds per selected lap expires. Guests who join after the countdown starts wait for the next race. The shared screen automatically uses the full browser window during the countdown and race, then returns to finishing times and best laps. To hide the browser chrome too, click **Enter fullscreen** on that screen where supported; PartyHub exits that mode at results. Press **Return to Lobby** to ready up for another race without rejoining. Reconnecting drivers keep their car in an active race, but must ready up again if their last connection dropped in the lobby.

By default, the QR uses the address shown in the shared display browser. Do not open the display via localhost if you need a scannable LAN link. If the browser address is not usable by phones, set `PARTYHUB_JOIN_ORIGIN` to an HTTP(S) origin they can reach (scheme, hostname or IP, optional port, no path). For example:

```sh
npm run docker:stop
PARTYHUB_HOST_PORT=8080 PARTYHUB_JOIN_ORIGIN=http://partyhub.home.arpa:8080 npm run docker:run
```

Use a hostname that resolves on your network, or substitute the server’s LAN IP. If the scan fails, try the printed URL directly on the phone and check Wi-Fi reachability and the host firewall for the published port. Use only a trusted LAN; do not expose the app directly to the internet. Restarting the container clears all rooms and reconnect identities.

Stop it with `npm run docker:stop`. To also remove the local image for the current package version, use `npm run docker:clean`. This removes the PartyHub test container and image only, preserving shared build cache and other projects.

### Codenames: Pictures rules

Select **Rules** on the room directory, shared display or any phone. The in-game guide works offline and doesn't leave the room or pause play. It summarizes the standard Red/Blue rules from Czech Games Edition's original English rulebook, as referenced in [#36](https://github.com/DenisTimofijuk/PartyHub/issues/36), and explains PartyHub's voting and countdown. Once the result is shown, the host can select **Return to Lobby** to adjust teams or spymasters and start another game in the same room. Players don't need to rejoin.

With four or more connected players, the host can select **Randomize Teams & Spymasters**. The phones update immediately; players can still change their assignments before the host selects **Start Game**.

For picture play, import artwork you have permission to use. The importer runs separately from PartyHub and needs Python 3.10+ and Pillow (`python3 -m pip install Pillow` in a virtual environment):

```sh
python3 scripts/pictures-inventory.py import /path/to/your/pictures \
  --source my-deck --reference "Where the pictures came from" --rights "License or permission"
python3 scripts/pictures-inventory.py sheet
```

Open `local-pictures-review.html` to review the accepted pictures. The importer preserves source identities and checks original and normalized SHA-256 hashes. It flags similar images rather than accepting them automatically. Compare a flagged input with the listed WebP files; re-run with `--allow-near relative/path.jpg` only if you confirmed it is a distinct picture. Leave duplicates out. Optional `concept` notes may be added to the private inventory. Images are fitted into 512×512 WebP without cropping.

At startup PartyHub loads `local-pictures/inventory.json` and its verified images. For Docker or TrueNAS, mount the completed `local-pictures` directory read-only at `/app/local-pictures`; restart after changes. To use a different absolute directory, set `PARTYHUB_PICTURES_DIR`. The app needs neither internet access nor Python. Games use 20 distinct pictures from the deck if available, or numbered placeholders if fewer than 20 pass validation. The default local deck and review sheet are excluded from Git and Docker build context.

[C07's repository lead](https://github.com/samdemaeyer/codenames-pictures/tree/a01b650ecc03fb3b9b535659dd046fcc9d4fd167/public/images/cards) contains 280 distinct, decodable card scans. The [gist](https://gist.github.com/leocaseiro/e0ab3f8bc8287d1e5203b00782e65a1c) points to the same set, not a second deck. These match the [publisher's 280-picture component count](https://www.czechgames.com/games/codenames-pictures). No artwork redistribution permission was verified, so none of those scans are supplied with PartyHub.

At the bottom of the modal, **Official rules** opens the original English Red/Blue PDF separately, leaving the game open. Without a local copy it opens the [original rulebook mirror](https://boardgamechamps.com/wp-content/uploads/2025/02/codenames-pictures-rules-en.pdf) from #36; the legacy publisher URL now redirects to the word game.

For offline use, save that PDF as `local-rules/codenames-pictures-rules-en.pdf` in your PartyHub checkout. For Docker or TrueNAS, mount the file read-only at `/app/local-rules/codenames-pictures-rules-en.pdf`. The app serves it on the LAN without extra configuration. The PDF is not tracked in Git or included in the Docker image.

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
- [Building a PartyHub game](GAME_DEVELOPMENT.md)
- [Issues](https://github.com/DenisTimofijuk/PartyHub/issues)
- [Pull requests](https://github.com/DenisTimofijuk/PartyHub/pulls)
