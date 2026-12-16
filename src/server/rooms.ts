import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import { ROOM_ID, type ClientEvents, type CreatedRoom, type RoomInfo, type RoomGame, type ServerEvents } from '../shared/lobby.js';
import { createLobby, type SocketData } from './lobby.js';
import type { PicturesDeck } from '../games/codenames-pictures/server/pictures-deck.js';
import { attachPicturesSetup } from '../games/codenames-pictures/server/pictures-setup.js';
import { attachRaceSession } from '../games/micro-racing/server/race-session.js';

type RoomIO = Server<ClientEvents, ServerEvents, never, SocketData>;
type RoomSocket = Socket<ClientEvents, ServerEvents, never, SocketData>;
type Room = {
  id: string;
  game: RoomGame;
  hostToken: string;
  hostAbsentSince: number | null;
  sockets: Set<RoomSocket>;
  lobby: ReturnType<typeof createLobby>;
};
const MAX_ROOMS = 16;
const MAX_CONNECTIONS = 128;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const DEFAULT_IDLE_MS = 5 * 60 * 1000;

export function createRooms(io: RoomIO, pictures: PicturesDeck, idleMs = DEFAULT_IDLE_MS) {
  const rooms = new Map<string, Room>();

  function close(room: Room) {
    rooms.delete(room.id);
    room.lobby.dispose();
    for (const socket of room.sockets) {
      socket.emit('room:closed');
      socket.disconnect();
    }
    room.sockets.clear();
  }

  const reaper = setInterval(() => {
    const now = performance.now();
    for (const room of rooms.values()) {
      if (room.hostAbsentSince !== null && now - room.hostAbsentSince >= idleMs) close(room);
    }
  }, Math.min(1000, idleMs)).unref();
  io.httpServer.once('close', () => {
    clearInterval(reaper);
    for (const room of rooms.values()) close(room);
  });

  io.use((socket, next) => {
    const { roomId, hostToken, game = 'micro-racing' } = socket.handshake.auth;
    const room = typeof roomId === 'string' && ROOM_ID.test(roomId) ? rooms.get(roomId) : undefined;
    if (!room || game !== room.game) return next(new Error('ROOM_CLOSED'));
    if (io.sockets.sockets.size >= MAX_CONNECTIONS) return next(new Error('PartyHub is busy.'));
    socket.data.roomId = room.id;
    socket.data.host = typeof hostToken === 'string' && TOKEN.test(hostToken)
      && timingSafeEqual(Buffer.from(hostToken), Buffer.from(room.hostToken));
    next();
  });

  io.on('connection', socket => {
    const room = rooms.get(socket.data.roomId);
    if (!room) {
      socket.emit('room:closed');
      socket.disconnect();
      return;
    }
    room.sockets.add(socket);
    if (socket.data.host) room.hostAbsentSince = null;
    room.lobby.attach(socket);
    socket.emit('room:role', socket.data.host);
    socket.once('disconnect', () => {
      room.sockets.delete(socket);
      if (socket.data.host && ![...room.sockets].some(member => member.data.host)) {
        room.hostAbsentSince = performance.now();
      }
    });
    socket.on('room:end', reply => {
      if (typeof reply !== 'function') return;
      if (!socket.data.host) return reply({ ok: false, message: 'Only the room host can end it.' });
      reply({ ok: true });
      close(room);
    });
  });

  return {
    create(game: RoomGame): CreatedRoom | null {
      if (rooms.size >= MAX_ROOMS) return null;
      let id: string;
      do { id = randomBytes(4).toString('hex'); } while (rooms.has(id));
      const hostToken = randomBytes(32).toString('base64url');
      const watchers = `watch:${id}`;
      const lobby = createLobby(io, watchers,
        game === 'micro-racing' ? roster => attachRaceSession(io, watchers, roster) : () => attachPicturesSetup(io, watchers, pictures));
      rooms.set(id, { id, game, hostToken, hostAbsentSince: performance.now(), sockets: new Set(), lobby });
      return { id, hostToken };
    },
    list(game: RoomGame): RoomInfo[] {
      return [...rooms.values()].filter(room => room.game === game).map(({ id, lobby }) => ({ id, players: lobby.count() }));
    },
  };
}
