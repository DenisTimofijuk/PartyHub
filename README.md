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

## Music Timeline experiment

On the home page choose **Music Timeline**, pick a theme and click **Fetch next song**. The default **Essentials deck** draws familiar picks from the checked-in [Rock, Pop, Hip-Hop, Rap, and Movie Songs catalogues](data/music-timeline/README.md). Select **Full deck** for all 500 entries per theme, or **YouTube discovery** for the original generic genre search. Deck mode shuffles without repeats until reset or changing the selection. You do not need to import the CSVs.

The selected song, recording credit, and year basis are shown separately from the YouTube upload. A chart, film, award or YouTube publication year is not necessarily the original release year. PartyHub searches YouTube for the selected song and attempts up to three matching embeds, without silently substituting another song. Playback is not guaranteed. If Brave blocks autoplay, press Play inside the frame. If playback fails, open **Playback diagnostics (this tab)** and copy the log before reloading. The last 30 reports contain only time, theme, video ID, outcome and any YouTube error code. Nothing is sent to the server. **Watch on YouTube** remains available.

1. In a Google Cloud project, enable [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com). Under **APIs & Services → Credentials**, create an API key and restrict it to **YouTube Data API v3**. If the PartyHub server has a stable public outgoing IP, restrict the key to that IP as well. Do not use a website/referrer restriction for a server-side key. Public search needs neither OAuth nor YouTube Premium.
2. In the checked-out project, with Node.js 24 and a Bash shell, run:

   ```sh
   npm ci
   npm run build
   read -rs -p 'YouTube API key: ' PARTYHUB_YOUTUBE_API_KEY; printf '\n'
   export PARTYHUB_YOUTUBE_API_KEY
   npm start
   ```

3. Open `http://localhost:3000/music-timeline` in Brave. Try several themes and compare the title/artist, publication date, and actual playback for a few recognizable results. After stopping the server, run `unset PARTYHUB_YOUTUBE_API_KEY`.

For Docker, set/export the key using the same prompt, then use `npm run docker:build` and `npm run docker:run` instead of the local build/start. The run command forwards the value at container startup, not build time. For a manually managed container, set the runtime environment variable `PARTYHUB_YOUTUBE_API_KEY` in the container settings. Keep the key out of chat, Git, build arguments and screenshots; users with Docker administrative access can inspect runtime environment variables.

Search needs internet on the server; playback needs internet in Brave. Without a key, discovery is disabled and Micro Racing still works offline. Run on a trusted LAN only: the prototype has no user accounts and LAN visitors can spend the shared search quota. Deck mode makes one search for up to 12 video candidates per song. Generic discovery fetches up to 25 candidates per page, with at most five pages per theme selection.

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
