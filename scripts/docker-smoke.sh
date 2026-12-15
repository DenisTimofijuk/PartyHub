#!/bin/sh
set -eu

container=$(docker run --rm -d "$1")
trap 'docker stop "$container" >/dev/null 2>&1 || true' EXIT
trap 'exit 1' HUP INT TERM

docker exec "$container" node --input-type=module -e '
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
const origin = "http://127.0.0.1:3000";
for (let attempt = 0; ; attempt++) {
  try {
    const creation = await fetch(origin + "/api/racing-rooms", { method: "POST", signal: AbortSignal.timeout(2000) });
    assert.equal(creation.status, 201);
    const room = await creation.json();
    assert.match(room.id, /^[a-f0-9]{8}$/);
    for (const path of ["/", "/micro-racing", "/micro-racing/" + room.id + "/join"]) {
      const response = await fetch(origin + path, { signal: AbortSignal.timeout(2000) });
      assert.equal(response.status, 200);
      assert.match(await response.text(), /PartyHub/);
    }
    const handshake = await fetch(origin + "/socket.io/?EIO=4&transport=polling", {
      signal: AbortSignal.timeout(2000)
    });
    assert.equal(handshake.status, 200);
    const packet = await handshake.text();
    assert.equal(packet[0], "0");
    assert.ok(JSON.parse(packet.slice(1)).sid);
    console.log("Container HTTP and Socket.IO smoke check passed.");
    break;
  } catch (error) {
    if (attempt === 9) throw error;
    await sleep(500);
  }
}'
