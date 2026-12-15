import { CAR_COLORS, MAX_DRIVERS, MAX_LAPS, TRACK, type DriveInput, type DriverState, type RacePhase, type RaceSnapshot } from '../shared/racing.js';

export const STEP_MS = 25;
export const STALE_MS = 300;
const LAP = 2 * Math.PI;
const START = -Math.PI / 2;
const GATE = LAP / 4;
const MAX_SPEED = 245;
const COUNTDOWN_MS = 3000;
const RACE_MS = 90_000;

export interface Driver { id: string; nickname: string }
interface Car extends Driver {
  color: string;
  x: number;
  y: number;
  heading: number;
  speed: number;
  angle: number;
  travel: number;
  gate: number;
  lastLapAt: number;
  bestLapMs: number | null;
  place: number | null;
  finishMs: number | null;
  input?: { sender: string; value: DriveInput; at: number };
}

export function parseDriveInput(input: unknown): DriveInput | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null;
  const keys = Object.keys(input);
  const { round, steer, throttle, brake } = input as Partial<DriveInput>;
  if (keys.length !== 4 || !Number.isSafeInteger(round) || round! < 1 ||
      (steer !== -1 && steer !== 0 && steer !== 1) ||
      typeof throttle !== 'boolean' || typeof brake !== 'boolean') return null;
  return { round: round!, steer, throttle, brake };
}

const polar = (x: number, y: number) => Math.atan2((y - TRACK.cy) / TRACK.ry, (x - TRACK.cx) / TRACK.rx);
const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(x, max));
const deltaAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

function spawn(driver: Driver, index: number): Car {
  const offset = -(25 + Math.floor(index / 2) * 34) / TRACK.rx;
  const angle = START + offset;
  const lane = index % 2 ? 1.095 : 0.925;
  const x = TRACK.cx + Math.cos(angle) * TRACK.rx * lane;
  const y = TRACK.cy + Math.sin(angle) * TRACK.ry * lane;
  return {
    ...driver, color: CAR_COLORS[index], x, y, angle, travel: offset, gate: 0,
    heading: Math.atan2(TRACK.ry * Math.cos(angle), -TRACK.rx * Math.sin(angle)),
    speed: 0, place: null, finishMs: null, lastLapAt: 0, bestLapMs: null,
  };
}

function move(car: Car, now: number): number | undefined {
  if (car.input && now - car.input.at >= STALE_MS) car.input = undefined;
  const intent = car.input?.value;
  const dt = STEP_MS / 1000;
  const acceleration = intent?.brake ? -550 : intent?.throttle ? 370 : -200;
  car.speed = clamp(car.speed + acceleration * dt, 0, MAX_SPEED);
  car.heading = deltaAngle(car.heading + (intent?.steer ?? 0) * 3.05 * Math.min(1, car.speed / 65) * dt);
  const x = (car.x + Math.cos(car.heading) * car.speed * dt - TRACK.cx) / TRACK.rx;
  const y = (car.y + Math.sin(car.heading) * car.speed * dt - TRACK.cy) / TRACK.ry;
  // Guide rails keep cars on the circuit; contact slows rather than crashes.
  const radius = Math.hypot(x, y);
  const rail = clamp(radius, 1 - TRACK.halfWidth + 0.025, 1 + TRACK.halfWidth - 0.025);
  const scale = rail / radius;
  car.x = TRACK.cx + x * scale * TRACK.rx;
  car.y = TRACK.cy + y * scale * TRACK.ry;
  if (rail !== radius) car.speed *= 0.8;
  const angle = polar(car.x, car.y);
  const advance = deltaAngle(angle - car.angle);
  const previous = car.travel;
  car.travel += advance;
  car.angle = angle;
  // Use signed, unwrapped track progress: going backwards cannot skip a gate or earn a lap.
  const boundary = (car.gate + 1) * GATE;
  if (advance > 0 && previous < boundary && car.travel >= boundary) {
    car.gate++;
    if (car.gate % 4 === 0) return clamp((boundary - previous) / advance, 0, 1);
  }
}

export class MicroRace {
  private laps = 1;
  private phase: RacePhase = 'lobby';
  private round = 0;
  private startAt = 0;
  private endsAt = 0;
  private placed = 0;
  private cars = new Map<string, Car>();

  get currentPhase() { return this.phase; }

  setLaps(laps: number) {
    if (this.phase !== 'lobby' || !Number.isInteger(laps) || laps < 1 || laps > MAX_LAPS) return false;
    this.laps = laps;
    return true;
  }

  start(drivers: Driver[], now: number) {
    if (this.phase !== 'lobby' || drivers.length < 1 || drivers.length > MAX_DRIVERS) return false;
    this.cars = new Map(drivers.map((d, i) => [d.id, spawn(d, i)]));
    this.round++;
    this.placed = 0;
    this.startAt = now + COUNTDOWN_MS;
    this.endsAt = this.startAt + RACE_MS * this.laps;
    for (const car of this.cars.values()) car.lastLapAt = this.startAt;
    this.phase = 'countdown';
    return true;
  }

  returnToLobby() {
    if (this.phase !== 'results') return false;
    this.phase = 'lobby';
    this.cars.clear();
    return true;
  }

  drive(id: string, sender: string, value: DriveInput, now: number) {
    const car = this.cars.get(id);
    if (this.phase !== 'racing' || value.round !== this.round || !car || car.place !== null) return;
    car.input = { sender, value, at: now };
  }

  disconnect(id: string, sender: string) {
    const car = this.cars.get(id);
    if (car?.input?.sender === sender) car.input = undefined;
  }

  step(now: number) {
    if (this.phase === 'countdown' && now >= this.startAt) this.phase = 'racing';
    if (this.phase !== 'racing') return;
    if (now >= this.endsAt) {
      this.phase = 'results';
      return;
    }
    const finishers: Array<{ car: Car; fraction: number }> = [];
    for (const car of this.cars.values()) {
      if (car.place !== null) continue;
      const fraction = move(car, now);
      if (fraction === undefined) continue;
      const at = now - (1 - fraction) * STEP_MS;
      const lapMs = Math.max(0, Math.round(at - car.lastLapAt));
      car.bestLapMs = Math.min(car.bestLapMs ?? Infinity, lapMs);
      car.lastLapAt = at;
      if (car.gate / 4 === this.laps) finishers.push({ car, fraction });
    }
    finishers.sort((a, b) => a.fraction - b.fraction);
    for (const { car, fraction } of finishers) {
      car.place = ++this.placed;
      car.finishMs = Math.max(0, Math.round(now - this.startAt - (1 - fraction) * STEP_MS));
    }
    if (this.placed === this.cars.size) this.phase = 'results';
  }

  seconds(now: number) {
    const until = this.phase === 'countdown' ? this.startAt : this.phase === 'racing' ? this.endsAt : now;
    return Math.max(this.phase === 'countdown' ? 1 : 0, Math.ceil((until - now) / 1000));
  }

  snapshot(now: number, connected: (id: string) => boolean, readyCount = 0): RaceSnapshot {
    return {
      round: this.round, phase: this.phase, seconds: this.seconds(now), laps: this.laps, readyCount,
      cars: [...this.cars.values()].map(({ id, nickname, color, x, y, heading, travel, place, finishMs, gate, bestLapMs }) => ({
        id, nickname, color, x, y, heading, place, finishMs,
        progress: clamp(travel / (LAP * this.laps), 0, 1), lapsCompleted: Math.floor(gate / 4), bestLapMs, connected: connected(id),
      })),
    };
  }

  player(id: string, now: number, isReady = false): DriverState {
    const car = this.cars.get(id);
    const status = !car ? 'waiting' : car.place !== null ? 'finished'
      : this.phase === 'results' ? 'dnf' : this.phase === 'countdown' ? 'ready' : 'driving';
    return { round: this.round, phase: this.phase, seconds: this.seconds(now), isReady, status, place: car?.place ?? null };
  }
}
