# PartyHub

A self-hosted multiplayer party game platform for people in the same room. A shared projector displays the public game world; guests join through their phone browsers, using them as controllers or private information screens.

## Games

| Game | How it plays |
| --- | --- |
| Micro Racing | 1–8 drivers race 1–5 laps. Phones steer, accelerate and brake; the shared screen shows the track and standings. |
| Codenames: Pictures | Two teams guess pictures together. The shared screen shows the board; only spymasters see the private key. |
| Split Sketch | 2–8 players take turns guessing. Everyone else draws a separate piece, and the shared screen reveals the combined picture. |
| Clue Lantern | 3–8 players write secret clues. Duplicates are eliminated, and the guesser sees all unique clues at once. Play together or race another team. |
| Sound Sabotage | 2–8 players (bots fill up to four) choose secret sounds while hidden saboteurs try to mislead the guesser. |
| Music Timeline | 2–8 players listen to mystery songs, place them on one shared chronological timeline and earn the most correct placements in a fixed number of turns. |

No app installation or guest accounts are required. Gameplay runs on a trusted LAN without internet access.

## Run on your LAN

From the checked-out source, with Node.js/npm and Docker installed, build and run the container:

```sh
npm run docker:build
npm run docker:run
```

The Dockerfile builds the application; no host-side `npm ci` or application build is needed for these Docker commands. The scripts use `denistimofijuk/partyhub` and the version in `package.json` as the image tag. They target `linux/amd64` by default; set `DOCKER_DEFAULT_PLATFORM` before building if your server needs another architecture.

Open `http://<server-lan-ip>:3000` on your TV or projector, choose a box in the Game Library, select **Browse rooms**, then select **Host room**. Phones on the same network scan the room's QR code or choose **Join as player** from the room directory. Another TV can select **Open display** to watch the same room without host controls. Players can use **Switch room** to leave and join another.

Reloading the host tab retains its controls. **End room** disconnects only that room's clients. If every host connection is gone for five minutes, PartyHub closes the room and clears its state.

By default, the QR uses the address shown in the shared display browser. Do not open the display via localhost if you need a scannable LAN link. If the browser address is not usable by phones, set `PARTYHUB_JOIN_ORIGIN` to an HTTP(S) origin they can reach (scheme, hostname or IP, optional port, no path). For example:

```sh
npm run docker:stop
PARTYHUB_HOST_PORT=8080 PARTYHUB_JOIN_ORIGIN=http://partyhub.home.arpa:8080 npm run docker:run
```

Use a hostname that resolves on your network, or substitute the server’s LAN IP. If the scan fails, try the printed URL directly on the phone and check Wi-Fi reachability and the host firewall for the published port. Use only a trusted LAN; do not expose the app directly to the internet. Restarting the container clears all rooms and reconnect identities.

Stop it with `npm run docker:stop`. To also remove the local image for the current package version, use `npm run docker:clean`. This removes the PartyHub test container and image only, preserving shared build cache and other projects.

### Micro Racing

Set **Laps** on the host screen. When all drivers tap **Ready**, they have three seconds to cancel before the separate 3–2–1 countdown. Late joiners wait for the next race if an unreserved driver slot is available.

On a phone, steer with the horizontal slider and accelerate or brake with the vertical slider. Both spring back when released. The display uses the full viewport during the race; **Enter fullscreen** can also hide the browser chrome. Results appear when everyone finishes or the time limit expires (90 seconds per lap). Use **Return to Lobby** to race again without rejoining. An unfinished driver who disconnects during the countdown or race pauses the simulation and clock. The TV names the missing driver; reconnecting resumes the same cars and time. The host can cancel a paused race. A driver who disconnects in the lobby must ready up again.

### Codenames: Pictures rules

Choose teams and roles on the phones, or use the host's shuffle button beside **Randomize Teams & Spymasters**. **Start Game** requires a connected spymaster and at least one connected operative on each team. After results, the host can use **Return to Lobby** to adjust assignments and play again without anyone rejoining. If the active spymaster is absent while a clue is needed, or no active operatives are connected while guessing, both displays and phones show who is missing. In-progress consensus is canceled when the connected electorate changes. The host can cancel a blocked game; otherwise existing votes remain limited to connected operatives. End-turn votes visibly show the waiting count and can be withdrawn before the countdown ends.

Select **Rules** on the room directory, shared display, or any phone. The offline guide explains the standard Red/Blue rules ([#36](https://github.com/DenisTimofijuk/PartyHub/issues/36)) and PartyHub's voting and countdown without pausing or leaving the game.

Artwork is supplied locally, not bundled with PartyHub. For picture play, put JPG/JPEG, PNG or WebP files you have permission to use in the Git-ignored `local-assets/codenames-pictures/cards/` directory, or set `PARTYHUB_PICTURES_DIR` to an absolute deck path outside your checkout. Restart PartyHub after changing the deck. No import or conversion is needed. The game skips exact duplicate files and deals 20 distinct pictures on the shared display and operative phones. Spymaster phones keep the numbered private key. With fewer than 20 usable files, the room uses numbered placeholders.

For local Docker testing, `npm run docker:run` mounts that directory read-only if present. To use a deck outside the checkout, set `PARTYHUB_PICTURES_DIR` to its absolute **host** path before running the command. For TrueNAS or a manual container launch, mount the host directory read-only at `/app/local-assets/codenames-pictures/cards`; if you choose a different target, set the container's `PARTYHUB_PICTURES_DIR` to that target. The Docker host must be able to access the source and allow the container user to read it. Cards stay out of the build context and image, and the server never downloads them.

Updating from a checkout that previously tracked the deck? Before switching branches or pulling the update, copy the deck outside the checkout and verify the copy (for example, with `diff -qr`). Point PartyHub at that copy or restore the files to the ignored path after updating.

At the bottom of the modal, **Official rules** opens the original English Red/Blue PDF separately, leaving the game open. Without a local copy it opens the [original rulebook mirror](https://boardgamechamps.com/wp-content/uploads/2025/02/codenames-pictures-rules-en.pdf).

For offline use, save that PDF as `local-rules/codenames-pictures-rules-en.pdf` in your PartyHub checkout. `npm run docker:run` mounts the file read-only if present. For TrueNAS or a manual launch, mount it read-only at `/app/local-rules/codenames-pictures-rules-en.pdf`. The PDF is not tracked in Git or included in the Docker image.

### Split Sketch

Host Split Sketch on the shared screen, have 2–8 players join by QR, and choose **Start game**. Each round, all but one player have **90 seconds** to draw and submit their private assignments. If everyone submits early, the TV reveals the picture immediately. Otherwise the latest drafts are submitted automatically at the drawing deadline, and any part with no drawing stays blank. The guesser then has **30 seconds** to type an answer on their phone. An offline guesser freezes that local clock and resumes the same picture on reconnect; the TV shows the missing player. The global Team Battle clock never pauses. Wrong guesses can be retried. A correct answer earns one group point; running out of guessing time earns zero.

In both modes, drawing assignments and revealed answers show English and Lithuanian together. Guess in either language; Lithuanian accents are optional.

In the default **Cooperative** mode, the host advances after each result. A game has one round per player present at the start; late arrivals wait for the next round, and disconnected players are skipped when choosing the next guesser. The host can cancel and restart an unfinished round without losing points or a turn, or end the game without closing the room. After the final score, return to the lobby and play again without rejoining. Refreshing a phone restores its role, time, submission status, and the latest draft that reached the server.

For **Team Battle**, select the mode and a 5-, 7- or 10-minute match on the shared screen. Join Red or Blue on the phones. Every connected player needs a team and each team needs at least two players, but team sizes can differ. The host can also shuffle 4–8 connected players into teams as evenly as possible. Each team draws and guesses independently on its own side of the TV. After a three-second result, the next round and guesser start automatically. Most correct guesses before the shared clock expires wins; equal scores are a draw. Reconnecting teammates keep their spots. Late arrivals wait for the lobby, and a team with fewer than two connected players waits between rounds without stopping the match clock.

Split Sketch starts with 19 animals. The game randomly picks from compatible animals not yet revealed in the current game. If those run out, it can reuse an animal, avoiding the last one when possible. A new game starts with the full pool. See the [local artwork preview](src/games/split-sketch/server/content/README.md#preview-locally) to inspect the illustrations.

### Clue Lantern

Host Clue Lantern on the shared display and scan its join QR with 3–8 phones. Set 1, 2 or 3 turns per player and separate 30-, 45- or 60-second clocks for writing and guessing. Choose Easy, Mixed or Hard. The defaults are 2 turns, 45 seconds for each phase and Mixed.

Only writers see the target in English and as a single Lithuanian word. With 3–4 players, each writer sends two different one-word clues. With 5–8, each writer sends one one-word clue. Matching clues share one envelope. If anyone submitted clues, writers privately review them together without a timer. Tap matching forms (plurals, word families, spellings or direct translations) to group them, or select a manual group to separate it. Don’t say the clues aloud. Grey **Eliminated** cards will be left out. Approve the whole grouping on your phone; every connected writer must approve and any edit resets all approvals. The host can finish review if the group gets stuck. Every clue in a duplicate group is eliminated, whether matched automatically or grouped by the writers.

When review ends, the TV and guesser’s phone show all unique clues at once. If no clues were submitted or all were eliminated, the round skips guessing and scores zero.

The guesser gets one final attempt. If the guesser disconnects, the local guessing clock pauses and the same clues and remaining time resume on reconnect; the Team Battle global deadline still applies. The host may cancel a blocked Cooperative match. The answer may be multiple words, in English or Lithuanian. Case and Lithuanian accents do not matter. A correct answer earns one point; every other outcome earns zero. Only after the round ends do results show the answer, each clue’s author, and which clues were eliminated. All connected players, including the guesser, vote **Next round** on their phones. On the last Cooperative round the button says **Final results**. A vote can be withdrawn before unanimity; the TV shows the count. In Cooperative, each player guesses once per cycle and the maximum score is the number of rounds. Play again or return to lobby from final results without rejoining. Refreshing a phone restores its role, committed clues and remaining time; unsent text is not restored.

**Team Battle** needs 4–8 players with at least two on each team. Choose the mode and a 5-, 7- or 10-minute match (default 7). Phones pick a side, or the host can shuffle everyone as evenly as possible. Uneven teams are allowed. Each team rotates guessers and plays independently. Clue limits are based on team size, not the whole room. A single contributing writer skips review; otherwise review is untimed while the global match clock keeps running. Each team votes independently from its round result. The result stays visible until all connected teammates vote or the match clock expires.

The global clock never pauses. If fewer than two teammates are connected between rounds, their side waits without interrupting the other team. Reconnecting teammates keep their votes in the same round. The most correct guesses at the deadline wins; equal scores are a draw. **Play again** keeps team assignments. **Return to lobby** lets connected players change teams or switch modes.

### Sound Sabotage

Host a room with 2–8 connected human players. Bots automatically fill up to four participants at each round boundary. Only humans guess; bots can be designers or saboteurs and automatically reserve distinct appropriate sounds after every assigned human contributor confirms. Each round a rotating guesser waits while the other phones privately receive the same bilingual location. There is one game mode. The lobby's **Extra saboteur bot** toggle (off by default) adds one participant who is always a saboteur, without changing the answer pool. At each round boundary, count connected humans and randomly select one ordinary saboteur with 2–5 humans or two with 6–8, from all contributors (including filler bots but excluding the guesser and any extra saboteur bot). The same human may sabotage consecutive rounds. The TV displays the actual number of saboteurs for the current round; identities stay secret until the reveal. All saboteurs receive the same plausible wrong location privately.

| Connected humans at round start | Filler bots | Saboteurs (extra bot off) | Saboteurs (extra bot on) |
| --- | ---: | ---: | ---: |
| 2 | 2 | 1 | 2 |
| 3 | 1 | 1 | 2 |
| 4–5 | 0 | 1 | 2 |
| 6–8 | 0 | 2 | 3 |

The extra bot is in addition to the filler bots. All other contributors are sound designers; one human is the guesser. Counts remain fixed until the next round.

The host sets separate sound-selection and guessing limits (30s, 60s, 90s, 2m, 5m, 10m, or No limit). Pick and confirm one labelled sound; taken sounds are disabled anonymously for all other contributors. Everyone assigned a sound must confirm. Five seconds before a timed selection ends, all unfinished contributors receive the same short vibration where supported. If any assigned sound is missing at expiry, discard the entire round without revealing the target, roles or sounds, award no points, and automatically advance after a three-second notice. A skipped round counts toward the match length. Players disconnected at the start wait until the next round. If an assigned contributor disconnects before confirming, the selection clock pauses until they return; connected contributors may continue choosing. If the listener disconnects during listening or guessing, the round waits and the guessing clock freezes. Interrupted sound playback can be restarted with the same clips. Missing selections at a running deadline still discard the round anonymously. Phones never play audio.

The host’s **Start game** gesture unlocks TV audio. While players select sounds, the host display plays quiet looping background music. **Music: On/Off** is available on the host screen at any time and remembers the choice in that tab through reload/replay. Music fades out when selection closes and stops before any clues play. Phones and extra displays remain silent. The music toggle never changes clue playback. The guesser uses **Play sounds**, **Stop playback** and **Replay sounds** on their phone; the TV only plays the anonymous selections in the same shuffled order, in full for clips up to twelve seconds; longer recordings play up to twelve seconds starting just before the detected audible onset. If the host reloads or the browser blocks audio, tap the host screen once to restore audio permission. The first complete playback starts the configured guessing timer. Replaying pauses that timer while the sounds play, then resumes the remaining time without resetting it. The guesser chooses one of four bilingual locations: the target plus three randomly sampled wrong answers from the single editable bilingual list for that scenario, independent of the sounds or extra bot setting. The soundboard always contains: the true target’s six core sounds plus up to nine distinct randomly sampled sounds from its sabotage pool. Saboteurs privately aim for one of the wrong answers; designer bots prefer core sounds and saboteur bots prefer sabotage sounds, without linking individual recordings to a particular wrong answer. Only the true location earns one group point; any incorrect or timed-out guess earns one sabotage point. The TV keeps the saboteur count, extra-bot status, round, timer and host controls in a compact header during play. Results reveal the actual location, saboteurs and authors of the sounds. The TV shows the complete answer list, correct and wrong locations, guessed answer and saboteurs’ aim after the reveal. Phones show only the round outcome and next-round vote. The full soundboard, selected sounds, playback order, authors and core versus other sounds are shown only on the shared display, beside the guessing options. Phones keep the round outcome and next-round vote. All connected human players vote **Next round** (or **Final results** on the last round) on their phones; votes can be withdrawn before unanimity, and the TV shows readiness. Bots do not vote. The host chooses 1–5 guessing turns per initial human player (total rounds = initial humans × turns). Connected listeners with the fewest assigned turns go first; unavailable players are skipped. Once all ten targets have been used, reshuffle the pool without an immediate repeat. The next round waits for at least two connected humans. Players who reconnect mid-round do not replace bots until the next round. At the end, group victories have a trophy and confetti, sabotage victories have a mischievous mask, smoke and sparks, and ties combine both. Human-only awards include Quick on the draw (fastest confirmed sound), One more time! (most completed replays beyond the first listen), Golden ears (most correct guesses), Master of mischief (most successful sabotage rounds), and Agent of chaos (most off-target selections made as a human designer). The final results show the total and per-player count of those accidental sabotage selections; a sound outside the target’s core collection is counted, not a judgment that it cannot fit the location. Ties share awards; skipped rounds and bots do not count. Return to the lobby to replay without rejoining.

Selection music: [Thinking and Tinkering](https://fablefly-music.itch.io/thinking-and-tinkering) by **Fablefly Music**, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The owner-supplied recording is unchanged apart from its filename; playback uses looping and volume fades.

The [content map](src/games/sound-sabotage/server/content/scenarios.json) references the 50 supplied MP3s. There is no runtime internet dependency. The owner supplied the audio and confirmed free use; individual redistributability has not been independently verified. Review the [collection notes](src/games/sound-sabotage/server/content/README.md) before publishing.

### Music Timeline

Use your own authorized MP3 and cover collection; the game runs offline and does not download audio. The catalogues contain 770 international hits from 1950–2026 and 200 Lithuanian hits. Choose the playlist in the host lobby before starting. Setup:

1. **Project repository:** keep `data/music-timeline/playlists/001-classic-pop-rock.csv` and `002-lithuanian-hits.csv` in Git. The production build copies these default catalogues into the app; do not remove them. Audio and cover files are never required for building.
2. **Local storage / TrueNAS:** put your MP3s and optional covers in their matching playlist folders under `local-assets/music-timeline/` (or the mounted music root specified by `PARTYHUB_MUSIC_DIR`). The two bundled playlists do not need a local CSV unless you want to override their audio/cover filenames. The bundled CSV remains authoritative for their recording years and metadata.
3. **New custom playlists:** create a folder such as `003-dance-hits/` containing `003-dance-hits.csv` and its MP3s/optional covers. The folder and CSV basename must match. Use the existing CSV header, UTF-8 comma-separated CSV (not XLSX), unique song IDs, and the actual local MP3 filenames in column E (`audio_file`). The new local CSV supplies metadata and filenames; no Git change is required.
4. **Restart:** after adding files or editing a local CSV, restart the PartyHub server/container to rescan. Future custom playlists do not require a Docker rebuild. A change to a bundled catalogue in Git does require rebuilding. Choose the playlist in the host lobby and check the installed/total count. Missing audio is excluded, missing covers use a record icon, and a malformed CSV affects only its own playlist. Start requires enough installed songs for one starter and all scheduled turns.

See [the catalogue setup and exact directory layout](data/music-timeline/README.md#preparing-the-local-collection).

Host the room on your TV and join with 2–8 phones. Each player gets a fixed number of turns: 6 each for 2–3 players, 5 for 4–5, and 4 for 6–8. The player with the most correct placements wins; ties share the win. A revealed starter song defines the timeline. After a three-second countdown, one new mystery song plays automatically on the host TV. Only the current guesser can tap a chronological gap; the TV shows their live tentative placement. Confirm early or keep listening: the latest server-accepted placement is confirmed automatically when the configured clock expires (30, 60, 90, 120 or 180 seconds; default 90). With no placement, the turn times out. Each song plays once; repeat playback is not allowed. The phone timeline grows naturally with the page. A correct placement adds the song to the shared timeline and earns the guesser one point, including equal years. A wrong or timed-out placement reveals and discards the song without points; every result consumes one turn. The recording continues during the reveal, until it ends naturally or the game master advances. After the final turn the recording continues through the automatic results screen until it ends naturally or the host returns to the lobby or ends the room. A live mirrored waveform on the host TV follows the audio, and a correct placement flips into its slot with golden sparks. The old recording fades out over 0.85 seconds during the next countdown; the next song never overlaps it. In the lobby the host selects a player as game master and sets the guessing time. After each non-final reveal only the game master’s phone advances to the next countdown. If the master is offline, the TV host can advance or reassign the role. After the final scheduled turn, the shared timeline remains visible for eight seconds and then automatically shows the final results, without a readiness vote, regardless of score. Players can reconnect with their existing progress and active placement. A disconnected scheduled guesser pauses the match rather than losing a turn; during guessing, the timer and TV audio pause and resume with the same placement. The room waits when fewer than two players are online at the next turn. Players can explicitly quit; the game master or host can remove a player, including an offline player. Their future turns are removed and they cannot win. If fewer than two remain the match ends. The host can return to the lobby and replay. The first player is randomized. Song draws prefer less-recently-used recordings across consecutive matches in the same room, while every available year remains eligible and no recording repeats within a match. The shared display requests screen wake lock during play where supported. Plain HTTP LAN links and some TV browsers do not support it; use system display/power settings if needed. The TV roster shows each player’s score. Both displays show the current turn out of the fixed total and how many turns remain (including the current unresolved turn). Final results show correct answers out of all attempts (including timeouts), accuracy and up to six earned awards: fastest correct confirmation (to 0.1s), biggest/closest wrong year distance from the chosen interval, accuracy (at least two attempts), fastest incorrect confirmation, comeback streak, or total time spent in guessing turns. Ties share awards; duplicate or inapplicable awards are omitted. Statistics reset on replay. The host TV alone plays audio; if the browser blocks it, use **Enable audio**.

For local Docker testing, `npm run docker:run` mounts the music root read-only when present. On TrueNAS, mount the host directory containing playlist subdirectories at `/app/local-assets/music-timeline` (read-only), or set the container's `PARTYHUB_MUSIC_DIR` to its mount target. Music and cover files are excluded from Git and published images. See [the catalogue](data/music-timeline/README.md) for recording/version notes.

## Publish to Docker Hub and install on TrueNAS

Use a clean checkout of the owner-approved main commit. Confirm the target platform and that the version tag is unused; never replace an existing release with different content. Authenticate locally using Docker Hub's login flow (prefer an access token stored through Docker's credential mechanism):

```sh
docker login -u denistimofijuk
npm run docker:publish
```

`docker:publish` builds the versioned image and runs `docker:smoke` in a temporary container without host ports or local artwork/rules mounts. The smoke check verifies room creation and page routes for all six games and a Socket.IO transport handshake. Publication proceeds only if those checks pass. The separate `docker:build`, `docker:smoke` and `docker:push` commands are also available; use them in that order. The build records the Git revision in the image label. Record the registry digest printed by the push. Tag uniqueness is the publisher's responsibility (enable immutable tags in Docker Hub if available).

After a successful push, install the matching image in TrueNAS Custom App: repository `denistimofijuk/partyhub`, tag `0.1.0` for the first release (use the actual published version thereafter), container port `3000/TCP`, and an available host port, e.g. `3000`. No privileged access or mounts are required for numbered cards. Use the optional read-only mounts above for local artwork and the rulebook. For private images configure pull credentials in TrueNAS. Open the host's LAN IP and mapped port in the browser; set `PARTYHUB_JOIN_ORIGIN` only if needed. Publication and real-device acceptance are separate steps.

## Development

Use Node.js 24 LTS. The server serves the frontend and Socket.IO from the same origin. The local build has no runtime CDN dependency.

```sh
npm ci
npm run typecheck
npm test
npm start
```

`npm test` builds the app and runs all Node.js tests, including live Socket.IO clients. After `npm run build`, run just the tests you need:

```sh
node --test tests/platform/*.test.mjs
node --test tests/micro-racing/*.test.mjs
node --test tests/codenames-pictures/*.test.mjs
```

`npm start` serves the build on port 3000 by default; set `PORT` to override it.

- [Architecture](ARCHITECTURE.md)
- [Development and agent instructions](AGENTS.md)
- [Building a PartyHub game](GAME_DEVELOPMENT.md)
- [Issues](https://github.com/DenisTimofijuk/PartyHub/issues)
- [Pull requests](https://github.com/DenisTimofijuk/PartyHub/pulls)
