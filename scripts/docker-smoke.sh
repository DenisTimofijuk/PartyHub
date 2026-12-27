#!/bin/sh
set -eu

container=$(docker run --rm -d "$1")
trap 'docker stop "$container" >/dev/null 2>&1 || true' EXIT
trap 'exit 1' HUP INT TERM

docker exec "$container" node --input-type=module -e '
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
const origin = "http://127.0.0.1:3000";
const request = (path, options) => fetch(origin + path, { signal: AbortSignal.timeout(2000), ...options });
async function page(path) {
  const response = await request(path);
  assert.equal(response.status, 200, path);
  assert.match(await response.text(), /PartyHub/, path);
}

// Retry startup only; a failing check must not create rooms repeatedly.
for (let attempt = 0; ; attempt++) {
  try {
    await page("/");
    break;
  } catch (error) {
    if (attempt === 9) throw error;
    await sleep(500);
  }
}

for (const [prefix, api] of [
  ["/micro-racing", "/api/racing-rooms"],
  ["/codenames-pictures", "/api/codenames-rooms"],
  ["/split-sketch", "/api/split-sketch-rooms"],
  ["/clue-lantern", "/api/clue-lantern-rooms"],
  ["/sound-sabotage", "/api/sound-sabotage-rooms"],
  ["/music-timeline", "/api/music-timeline-rooms"],
]) {
  const creation = await request(api, { method: "POST" });
  assert.equal(creation.status, 201, api);
  const { id } = await creation.json();
  assert.match(id, /^[a-f0-9]{8}$/);
  const directory = await request(api);
  assert.equal(directory.status, 200, api);
  assert.deepEqual(await directory.json(), [{ id, players: 0 }]);
  for (const path of [prefix, `${prefix}/${id}`, `${prefix}/${id}/join`]) await page(path);
}

const audio = await request("/sound-sabotage/sounds/dragon-studio-rooster-crowing-364473.mp3", { method: "HEAD" });
assert.equal(audio.status, 200);
assert.equal(audio.headers.get("content-type"), "audio/mpeg");

const handshake = await request("/socket.io/?EIO=4&transport=polling");
assert.equal(handshake.status, 200);
const packet = await handshake.text();
assert.equal(packet[0], "0");
assert.ok(JSON.parse(packet.slice(1)).sid);
console.log("Micro Racing, Codenames: Pictures, Split Sketch, Clue Lantern, Sound Sabotage, Music Timeline, and Socket.IO smoke checks passed.");'
