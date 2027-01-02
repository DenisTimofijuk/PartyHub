import type { Server, Socket } from 'socket.io';
import { type ClientEvents, type ServerEvents } from '../../../shared/lobby.js';
import { MAX_DRIVERS, type RaceReply } from '../shared/racing.js';
import type { SocketData } from '../../../server/lobby.js';
import { MicroRace, parseDriveInput, STEP_MS, type Driver } from './racing.js';

type LobbyIO = Server<ClientEvents, ServerEvents, never, SocketData>;
type LobbySocket = Socket<ClientEvents, ServerEvents, never, SocketData>;
type OnlineDriver = Driver & { sockets: Set<string> };
const READY_DELAY_MS = 3000;
export function attachRaceSession(io: LobbyIO, watchers: string, roster: () => OnlineDriver[]) {
  const race = new MicroRace();
  const readiness = new Set<string>();
  const lastSent = new Map<string, string>();
  let nextTick = 0;
  let nextSnapshot = 0;
  let readyUntil: number | null = null;
  let lastReadyDelay = 0;
  const readyDelay = (now: number) => readyUntil === null ? 0 : Math.min(READY_DELAY_MS / 1000, Math.max(1, Math.ceil((readyUntil - now) / 1000)));
  const driverState = (id: string, now: number) => ({
    ...race.player(id, now), isReady: readiness.has(id), readyDelay: readyDelay(now),
    readyCount: roster().filter(player => readiness.has(player.id)).length, requiredCount: roster().length,
  });
  const sendDriver = (socket: LobbySocket, id: string) => socket.emit('race:driver', driverState(id, performance.now()));
  const snapshot = (now: number, players: OnlineDriver[]) => {
    const ids = new Set(players.map(player => player.id));
    return {
      ...race.snapshot(now, id => ids.has(id)),
      readyCount: players.filter(player => readiness.has(player.id)).length,
      readyDelay: readyDelay(now),
      lobbyDrivers: players.map(({ id, nickname }) => ({ nickname, ready: readiness.has(id) })),
    };
  };

  function publish(now: number, reliable = true) {
    const players = roster();
    lastReadyDelay = readyDelay(now);
    const target = io.to(watchers);
    (reliable ? target : target.volatile).emit('race:state', snapshot(now, players));
    for (const player of players) {
      const state = driverState(player.id, now);
      const signature = JSON.stringify(state);
      if (lastSent.get(player.id) !== signature) {
        lastSent.set(player.id, signature);
        io.to([...player.sockets]).emit('race:driver', state);
      }
    }
  }

  function updatePresence(now: number) {
    const ids = new Set(roster().map(player => player.id));
    const wasPaused = race.paused;
    race.updatePresence(id => ids.has(id), now);
    if (wasPaused && !race.paused) nextTick = nextSnapshot = now;
  }

  function allReady(players: OnlineDriver[]) {
    return players.length > 0 && players.length <= MAX_DRIVERS && players.every(player => readiness.has(player.id));
  }

  function updateReadyDelay(now: number) {
    if (race.currentPhase !== 'lobby' || !allReady(roster())) readyUntil = null;
    else if (readyUntil === null) readyUntil = now + READY_DELAY_MS;
  }

  const clock = setInterval(() => {
    const now = performance.now();
    if (race.currentPhase === 'lobby' && readyUntil !== null) {
      if (now >= readyUntil) {
        const players = roster();
        readyUntil = null;
        if (allReady(players) && race.start(players, now)) {
          readiness.clear();
          nextTick = nextSnapshot = now;
        }
        publish(now);
      } else if (readyDelay(now) !== lastReadyDelay) publish(now);
      return;
    }
    if (race.currentPhase !== 'countdown' && race.currentPhase !== 'racing') return;
    if (race.paused) return;
    const before = race.currentPhase;
    // Keep individual physics steps fixed and bound catch-up after a stall.
    nextTick = Math.max(nextTick, now - 4 * STEP_MS);
    while (nextTick <= now) {
      race.step(nextTick);
      nextTick += STEP_MS;
    }
    const changed = before !== race.currentPhase;
    if (changed || now >= nextSnapshot) {
      publish(now, changed);
      nextSnapshot = now + 65;
    }
  }, STEP_MS).unref();

  return {
    dispose() {
      clearInterval(clock);
      readiness.clear();
      lastSent.clear();
    },
    admit(player?: OnlineDriver) {
      const occupied = new Set(roster().map(driver => driver.id));
      // Drivers in an active round retain their slots even while offline.
      if (race.currentPhase === 'countdown' || race.currentPhase === 'racing') {
        for (const id of race.driverIds()) occupied.add(id);
      }
      if (occupied.size < MAX_DRIVERS || (player && occupied.has(player.id))) return;
      return `This racing room is full (${MAX_DRIVERS} drivers). ${player
        ? 'Refresh to reconnect when a spot opens' : 'Try again when a spot opens'}, or choose another room.`;
    },
    canForgetPlayers: () => race.currentPhase === 'lobby',
    forgetPlayer: (id: string) => lastSent.delete(id),
    watch(socket: LobbySocket) {
      socket.emit('race:state', snapshot(performance.now(), roster()));
    },
    joined(socket: LobbySocket, player: OnlineDriver) {
      const now = performance.now();
      updateReadyDelay(now);
      updatePresence(now);
      sendDriver(socket, player.id);
      publish(now);
    },
    disconnected(socket: LobbySocket, player: OnlineDriver) {
      race.disconnect(player.id, socket.id);
      if (!player.sockets.size) {
        readiness.delete(player.id);
        readyUntil = null;
      }
      const now = performance.now();
      updateReadyDelay(now);
      updatePresence(now);
      publish(now);
    },
    attach(socket: LobbySocket, driver: () => OnlineDriver | undefined) {
      let driveWindow = 0;
      let drivePackets = 0;
      const isHostDisplay = () => socket.data.host && socket.rooms.has(watchers) && !driver();
      const fail = (message: string): RaceReply => ({ ok: false, message });
      socket.on('race:ready', (ready, reply) => {
        if (typeof reply !== 'function') return;
        const player = driver();
        if (!player || typeof ready !== 'boolean') return reply(fail('Join as a driver to set readiness.'));
        if (race.currentPhase !== 'lobby') return reply(fail('This round has already started.'));
        if (ready === readiness.has(player.id)) return reply({ ok: true });
        if (ready) readiness.add(player.id);
        else readiness.delete(player.id);
        const now = performance.now();
        updateReadyDelay(now);
        publish(now);
        reply({ ok: true });
      });

      socket.on('race:laps', (laps, reply) => {
        if (typeof reply !== 'function') return;
        if (!isHostDisplay()) return reply(fail('Only the room host can set laps.'));
        if (!race.setLaps(laps)) return reply(fail('Set a valid lap count before the countdown.'));
        publish(performance.now());
        reply({ ok: true });
      });

      socket.on('race:lobby', reply => {
        if (typeof reply !== 'function') return;
        if (!isHostDisplay()) return reply(fail('Only the room host can manage the race.'));
        if (!race.returnToLobby()) return reply(fail('Wait until the race ends.'));
        readiness.clear();
        readyUntil = null;
        publish(performance.now());
        reply({ ok: true });
      });

      socket.on('race:drive', raw => {
        const now = performance.now();
        if (now >= driveWindow) {
          driveWindow = now + 1000;
          drivePackets = 0;
        }
        if (++drivePackets > 80) return;
        const player = driver();
        const input = parseDriveInput(raw);
        if (player && input) race.drive(player.id, socket.id, input, now);
      });
    },
  };
}
