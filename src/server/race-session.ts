import { createHash, timingSafeEqual } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import { type ClientEvents, type ServerEvents } from '../shared/lobby.js';
import { MAX_DRIVERS, type HostReply } from '../shared/racing.js';
import type { SocketData } from './lobby.js';
import { MicroRace, parseDriveInput, STEP_MS, type Driver } from './racing.js';

type LobbyIO = Server<ClientEvents, ServerEvents, never, SocketData>;
type LobbySocket = Socket<ClientEvents, ServerEvents, never, SocketData>;
type OnlineDriver = Driver & { sockets: Set<string> };
const hash = (key: string) => createHash('sha256').update(key).digest();

export function attachRaceSession(io: LobbyIO, watchers: string, roster: () => OnlineDriver[], hostKey?: string) {
  if (hostKey && (hostKey.length < 12 || Buffer.byteLength(hostKey) > 128)) {
    throw new Error('PARTYHUB_HOST_KEY must be at least 12 characters and at most 128 UTF-8 bytes.');
  }
  const expected = hostKey ? hash(hostKey) : undefined;
  const race = new MicroRace();
  const lastSent = new Map<string, string>();
  let nextTick = 0;
  let nextSnapshot = 0;
  const sendDriver = (socket: LobbySocket, id: string) => socket.emit('race:driver', race.player(id, performance.now()));
  const snapshot = (now: number, players: OnlineDriver[]) => {
    const ids = new Set(players.map(player => player.id));
    return race.snapshot(now, id => ids.has(id));
  };

  function publish(now: number, reliable = true) {
    const players = roster();
    const target = io.to(watchers);
    (reliable ? target : target.volatile).emit('race:state', snapshot(now, players));
    for (const player of players) {
      const state = race.player(player.id, now);
      const signature = JSON.stringify(state);
      if (lastSent.get(player.id) !== signature) {
        lastSent.set(player.id, signature);
        io.to([...player.sockets]).emit('race:driver', state);
      }
    }
  }

  const clock = setInterval(() => {
    if (race.currentPhase !== 'countdown' && race.currentPhase !== 'racing') return;
    const now = performance.now();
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
  io.httpServer.once('close', () => clearInterval(clock));

  return {
    watch(socket: LobbySocket) {
      socket.emit('race:state', snapshot(performance.now(), roster()));
    },
    joined(socket: LobbySocket, player: OnlineDriver) {
      sendDriver(socket, player.id);
      if (race.currentPhase !== 'lobby') publish(performance.now());
    },
    disconnected(socket: LobbySocket, player: OnlineDriver) {
      race.disconnect(player.id, socket.id);
      if (race.currentPhase !== 'lobby') publish(performance.now());
    },
    attach(socket: LobbySocket, driver: () => OnlineDriver | undefined) {
      let authorized = false;
      let nextUnlock = 0;
      let driveWindow = 0;
      let drivePackets = 0;
      const fail = (message: string): HostReply => ({ ok: false, message });
      socket.on('host:unlock', (payload, reply) => {
        if (typeof reply !== 'function') return;
        const now = performance.now();
        if (now < nextUnlock) return reply(fail('Wait a moment before trying again.'));
        nextUnlock = now + 1000;
        if (!expected) return reply(fail('Race hosting is disabled. Configure PARTYHUB_HOST_KEY on the server.'));
        const key = payload?.key;
        if (typeof key !== 'string' || Buffer.byteLength(key) > 128 || !timingSafeEqual(hash(key), expected)) {
          return reply(fail('Incorrect host key.'));
        }
        authorized = true;
        reply({ ok: true });
      });

      socket.on('host:start', reply => {
        if (typeof reply !== 'function') return;
        if (!authorized) return reply(fail('Unlock host controls first.'));
        if (race.currentPhase !== 'lobby') return reply(fail('Return to the lobby before starting a new race.'));
        const players = roster();
        const now = performance.now();
        if (!race.start(players, now)) return reply(fail(`Connect 1–${MAX_DRIVERS} drivers to start.`));
        nextTick = now;
        nextSnapshot = now;
        publish(now);
        reply({ ok: true });
      });

      socket.on('host:lobby', reply => {
        if (typeof reply !== 'function') return;
        if (!authorized) return reply(fail('Unlock host controls first.'));
        if (!race.returnToLobby()) return reply(fail('Wait until the race ends.'));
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
