import type { Server, Socket } from 'socket.io';
import { type ClientEvents, type ServerEvents } from '../shared/lobby.js';
import { MAX_DRIVERS, type RaceReply } from '../shared/racing.js';
import type { SocketData } from './lobby.js';
import { MicroRace, parseDriveInput, STEP_MS, type Driver } from './racing.js';

type LobbyIO = Server<ClientEvents, ServerEvents, never, SocketData>;
type LobbySocket = Socket<ClientEvents, ServerEvents, never, SocketData>;
type OnlineDriver = Driver & { sockets: Set<string> };
export function attachRaceSession(io: LobbyIO, watchers: string, roster: () => OnlineDriver[]) {
  const race = new MicroRace();
  const readiness = new Set<string>();
  const lastSent = new Map<string, string>();
  let nextTick = 0;
  let nextSnapshot = 0;
  const sendDriver = (socket: LobbySocket, id: string) => socket.emit('race:driver', race.player(id, performance.now(), readiness.has(id)));
  const snapshot = (now: number, players: OnlineDriver[]) => {
    const ids = new Set(players.map(player => player.id));
    return race.snapshot(now, id => ids.has(id), players.filter(player => readiness.has(player.id)).length);
  };

  function publish(now: number, reliable = true) {
    const players = roster();
    const target = io.to(watchers);
    (reliable ? target : target.volatile).emit('race:state', snapshot(now, players));
    for (const player of players) {
      const state = race.player(player.id, now, readiness.has(player.id));
      const signature = JSON.stringify(state);
      if (lastSent.get(player.id) !== signature) {
        lastSent.set(player.id, signature);
        io.to([...player.sockets]).emit('race:driver', state);
      }
    }
  }

  function startWhenReady(now: number) {
    if (race.currentPhase !== 'lobby') return;
    const players = roster();
    if (players.some(player => !readiness.has(player.id)) || !race.start(players, now)) return;
    readiness.clear();
    nextTick = nextSnapshot = now;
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
      publish(performance.now());
    },
    disconnected(socket: LobbySocket, player: OnlineDriver) {
      race.disconnect(player.id, socket.id);
      if (!player.sockets.size) readiness.delete(player.id);
      const now = performance.now();
      startWhenReady(now);
      publish(now);
    },
    attach(socket: LobbySocket, driver: () => OnlineDriver | undefined) {
      let driveWindow = 0;
      let drivePackets = 0;
      // The shared display is open on the trusted LAN. This is not authentication.
      const isDisplay = () => socket.rooms.has(watchers) && !driver();
      const fail = (message: string): RaceReply => ({ ok: false, message });
      socket.on('race:ready', (ready, reply) => {
        if (typeof reply !== 'function') return;
        const player = driver();
        if (!player || typeof ready !== 'boolean') return reply(fail('Join as a driver to set readiness.'));
        if (race.currentPhase !== 'lobby') return reply(fail('This round has already started.'));
        if (ready && roster().length > MAX_DRIVERS) return reply(fail(`This race supports up to ${MAX_DRIVERS} drivers.`));
        if (ready === readiness.has(player.id)) return reply({ ok: true });
        if (ready) readiness.add(player.id);
        else readiness.delete(player.id);
        const now = performance.now();
        startWhenReady(now);
        publish(now);
        reply({ ok: true });
      });

      socket.on('race:laps', (laps, reply) => {
        if (typeof reply !== 'function') return;
        if (!isDisplay()) return reply(fail('Set laps on the shared display.'));
        if (!race.setLaps(laps)) return reply(fail('Set a valid lap count before the countdown.'));
        publish(performance.now());
        reply({ ok: true });
      });

      socket.on('race:lobby', reply => {
        if (typeof reply !== 'function') return;
        if (!isDisplay()) return reply(fail('Use the shared display to manage the race.'));
        if (!race.returnToLobby()) return reply(fail('Wait until the race ends.'));
        readiness.clear();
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
