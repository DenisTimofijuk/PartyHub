import assert from 'node:assert/strict';
import test from 'node:test';
import { STEP_MS, STALE_MS, MicroRace, parseDriveInput } from '../../dist/server/games/micro-racing/server/racing.js';
import { TRACK } from '../../dist/server/games/micro-racing/shared/racing.js';

const turbo = { id: 'one', nickname: 'Turbo' };
const nova = { id: 'two', nickname: 'Nova' };
const live = () => true;
const roundOne = { round: 1, steer: 0, pedal: 1 };
const carAt = (race, now, id = turbo.id) => race.snapshot(now, live).cars.find(car => car.id === id);
const point = car => [car.x, car.y];

function started(drivers = [turbo]) {
  const race = new MicroRace();
  assert.equal(race.start(drivers, 0), true);
  race.step(3000);
  assert.equal(race.currentPhase, 'racing');
  return race;
}

function guide(car, direction, radius) {
  const { cx, cy, rx, ry } = TRACK;
  const angle = Math.atan2((car.y - cy) / ry, (car.x - cx) / rx);
  const ahead = angle + 0.18 * direction;
  const target = Math.atan2(cy + Math.sin(ahead) * ry * radius - car.y,
    cx + Math.cos(ahead) * rx * radius - car.x);
  const diff = target - car.heading;
  const turn = Math.atan2(Math.sin(diff), Math.cos(diff));
  return Math.abs(turn) < 0.04 ? 0 : Math.sign(turn);
}

test('countdown locks driving; two drivers finish one clockwise lap in order; replay clears the field', () => {
  const race = new MicroRace();
  assert.equal(race.start([], 0), false);
  assert.equal(race.start(Array.from({ length: 9 }, (_, i) => ({ id: String(i), nickname: String(i) })), 0), false);
  assert.equal(race.start([turbo, nova], 0), true);
  assert.equal(race.start([turbo], 0), false);
  assert.equal(race.returnToLobby(), false);
  race.drive(turbo.id, 'tab', roundOne, 1000);
  race.step(1000);
  assert.equal(race.currentPhase, 'countdown');
  assert.equal(race.player(turbo.id, 1000).status, 'ready');
  assert.equal(race.player('late', 1000).status, 'waiting');
  const grid = point(carAt(race, 1000));
  race.step(3000);
  assert.deepEqual(point(carAt(race, 3000)), grid);
  let sawQuarter = false;
  let now = 3000;
  while (race.currentPhase === 'racing' && now < 32000) {
    now += STEP_MS;
    for (const [driver, delay, lane] of [[turbo, 0, 0.98], [nova, 2500, 1.04]]) {
      const car = carAt(race, now, driver.id);
      if (now >= 3000 + delay) {
        race.drive(driver.id, driver.id, { ...roundOne, steer: guide(car, 1, lane) }, now);
      }
    }
    race.step(now);
    const first = carAt(race, now);
    if (first.progress > 0.24 && first.progress < 0.35) {
      sawQuarter = true;
      assert.equal(first.place, null);
    }
  }
  assert.ok(sawQuarter);
  assert.equal(race.currentPhase, 'results');
  assert.equal(carAt(race, now, turbo.id).place, 1);
  assert.equal(carAt(race, now, nova.id).place, 2);
  assert.ok(carAt(race, now, turbo.id).finishMs < carAt(race, now, nova.id).finishMs);
  assert.equal(race.player(turbo.id, now).status, 'finished');
  assert.equal(race.returnToLobby(), true);
  assert.deepEqual(race.snapshot(now, live).cars, []);
  assert.equal(race.start([turbo], now), true);
  assert.equal(race.snapshot(now, live).round, 2);
  race.step(now + 3000);
  const position = point(carAt(race, now + 3000));
  race.drive(turbo.id, 'tab', roundOne, now + 3025); // Previous round.
  race.step(now + 3025);
  assert.deepEqual(point(carAt(race, now + 3025)), position);
});

test('a reverse lap cannot count and a timed-out disconnected driver gets DNF', () => {
  const race = started();
  let winding = 0;
  let previous = -Math.PI / 2;
  for (let now = 3025; now < 24000; now += STEP_MS) {
    const car = carAt(race, now);
    const angle = Math.atan2((car.y - TRACK.cy) / TRACK.ry, (car.x - TRACK.cx) / TRACK.rx);
    winding += Math.atan2(Math.sin(angle - previous), Math.cos(angle - previous));
    previous = angle;
    race.drive(turbo.id, 'tab', { ...roundOne, steer: guide(car, -1, 1) }, now);
    race.step(now);
  }
  assert.ok(winding < -2 * Math.PI, `expected a full reverse lap, got ${winding}`);
  assert.equal(carAt(race, 24000).place, null);
  race.disconnect(turbo.id, 'tab');
  race.step(93000);
  assert.equal(race.currentPhase, 'results');
  assert.equal(race.player(turbo.id, 93000).status, 'dnf');
  assert.equal(race.snapshot(93000, () => false).cars[0].connected, false);
});

test('controls reject invalid shape; stale input expires; disconnect releases the last controller', () => {
  assert.deepEqual(parseDriveInput(roundOne), roundOne);
  for (const invalid of [null, [], { ...roundOne, round: 0 }, { ...roundOne, steer: 2 },
    { ...roundOne, pedal: Infinity }, { ...roundOne, pedal: 'yes' }, { ...roundOne, pedal: -1.1 }, { ...roundOne, x: 999 }]) {
    assert.equal(parseDriveInput(invalid), null);
  }

  const expired = started();
  const released = started();
  const renewed = started();
  for (const race of [expired, released, renewed]) {
    race.drive(turbo.id, 'old', roundOne, 3000);
  }
  for (let now = 3025; now <= 4100; now += STEP_MS) {
    if (now === 3000 + STALE_MS) {
      released.disconnect(turbo.id, 'old');
      renewed.disconnect(turbo.id, 'different-tab');
    }
    renewed.drive(turbo.id, 'old', roundOne, now);
    for (const race of [expired, released, renewed]) race.step(now);
  }
  assert.deepEqual(point(carAt(expired, 4100)), point(carAt(released, 4100)));
  assert.ok(carAt(renewed, 4100).x > carAt(expired, 4100).x + 25);

  // Release before expiry, then resume with a different socket on the same identity.
  const resumed = started();
  resumed.drive(turbo.id, 'old', roundOne, 3000);
  resumed.disconnect(turbo.id, 'old');
  resumed.step(3025);
  assert.deepEqual(point(carAt(resumed, 3025)), point(carAt(started(), 3000)));
  resumed.drive(turbo.id, 'new', { ...roundOne, steer: 1 }, 3050);
  resumed.step(3050);
  assert.notDeepEqual(point(carAt(resumed, 3050)), point(carAt(started(), 3000)));
});

test('two laps must cross every gate twice and record a best lap', () => {
  const race = new MicroRace();
  for (const bad of [0, 6, 2.5, '2']) assert.equal(race.setLaps(bad), false);
  assert.equal(race.setLaps(2), true);
  assert.equal(race.start([turbo], 0), true);
  assert.equal(race.setLaps(1), false);
  race.step(3000);
  assert.equal(race.seconds(3000), 180);
  let sawFirstLap = false;
  let now = 3000;
  while (race.currentPhase === 'racing' && now < 32000) {
    now += STEP_MS;
    const car = carAt(race, now);
    race.drive(turbo.id, 'tab', { ...roundOne, steer: guide(car, 1, 0.99) }, now);
    race.step(now);
    const updated = carAt(race, now);
    if (updated.lapsCompleted === 1) {
      sawFirstLap = true;
      assert.equal(updated.place, null);
      assert.ok(updated.bestLapMs > 0);
    }
  }
  assert.ok(sawFirstLap);
  assert.equal(race.currentPhase, 'results');
  const result = carAt(race, now);
  assert.equal(result.lapsCompleted, 2);
  assert.equal(result.place, 1);
  assert.ok(result.bestLapMs < result.finishMs);
  assert.equal(race.returnToLobby(), true);
  assert.equal(race.snapshot(now, live).laps, 2);
});

test('analog sliders produce proportional steering, acceleration and braking', () => {
  assert.deepEqual(parseDriveInput({ round: 1, steer: 0.45, pedal: -0.75 }), { round: 1, steer: 0.45, pedal: -0.75 });
  const half = started();
  const full = started();
  const straight = started();
  for (let now = 3025; now <= 3375; now += STEP_MS) {
    half.drive(turbo.id, 'tab', { ...roundOne, steer: 0.4, pedal: 0.5 }, now);
    full.drive(turbo.id, 'tab', { ...roundOne, steer: 0.7, pedal: 1 }, now);
    straight.drive(turbo.id, 'tab', roundOne, now);
    for (const race of [half, full, straight]) race.step(now);
  }
  assert.ok(carAt(half, 3375).x < carAt(straight, 3375).x);
  assert.ok(carAt(straight, 3375).heading < carAt(half, 3375).heading);
  assert.ok(carAt(half, 3375).heading < carAt(full, 3375).heading);
  const coast = started();
  const brake = started();
  for (let now = 3025; now <= 3700; now += STEP_MS) {
    coast.drive(turbo.id, 'tab', { ...roundOne, pedal: now <= 3375 ? 1 : 0 }, now);
    brake.drive(turbo.id, 'tab', { ...roundOne, pedal: now <= 3375 ? 1 : -0.8 }, now);
    coast.step(now);
    brake.step(now);
  }
  assert.ok(carAt(brake, 3700).x < carAt(coast, 3700).x - 3);
});

test('presence pause freezes physics and race time, clears input and permits host cancellation', () => {
  const race = started([turbo,nova]);
  race.drive(turbo.id,'tab',roundOne,3000);
  race.step(3025);
  race.updatePresence(id=>id!==nova.id,3025);
  const held = race.snapshot(3025,id=>id!==nova.id);
  assert.equal(held.paused,true);
  assert.deepEqual(held.waitingFor,['Nova']);
  race.drive(turbo.id,'tab',roundOne,5000);
  race.step(100_000);
  const frozen = race.snapshot(100_000,id=>id!==nova.id);
  assert.equal(frozen.seconds,held.seconds);
  assert.deepEqual(frozen.cars,held.cars);
  race.updatePresence(live,100_000);
  assert.equal(race.snapshot(100_000,live).paused,false);
  assert.equal(race.seconds(100_000),held.seconds);
  race.updatePresence(id=>id!==nova.id,100_025);
  assert.equal(race.returnToLobby(),true);
  assert.equal(race.currentPhase,'lobby');
  assert.equal(race.paused,false);
  assert.equal(race.snapshot(100_025,live).cars.length,0);
});
