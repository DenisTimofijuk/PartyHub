import { randomBytes, randomUUID } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import { MAX_NICKNAME, type ClientEvents, type ServerEvents } from '../shared/lobby.js';

import { attachRaceSession } from './race-session.js';

const MAX_IDENTITIES = 128;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export interface SocketData { token?: string; roomId: string; host: boolean }

export function createLobby(io: Server<ClientEvents, ServerEvents, never, SocketData>, watchers: string) {
  const identities = new Map<string, { id: string; nickname: string; sockets: Set<string> }>();
  const roster = () => [...identities.values()].filter(player => player.sockets.size > 0);
  const race = attachRaceSession(io, watchers, roster);
  const snapshot = () => {
    const players = roster().map(p => p.nickname);
    return { count: players.length, players };
  };
  const publish = () => io.to(watchers).emit('lobby:state', snapshot());

  function attach(socket: Socket<ClientEvents, ServerEvents, never, SocketData>) {
    const driver = () => socket.data.token ? identities.get(socket.data.token) : undefined;
    race.attach(socket, driver);
    let lastAttempt = -Infinity;
    const canAttempt = () => {
      const now = performance.now();
      if (now - lastAttempt < 250) return false;
      lastAttempt = now;
      return true;
    };
    const subscribe = () => {
      socket.join(watchers);
      socket.emit('lobby:state', snapshot());
      race.watch(socket);
    };
    socket.once('lobby:watch', subscribe);

    const connect = (token: string) => {
      const player = identities.get(token)!;
      const wasOffline = player.sockets.size === 0;
      player.sockets.add(socket.id);
      socket.data.token = token;
      if (wasOffline) publish();
      race.joined(socket, player);
      return { ok: true as const, nickname: player.nickname, token };
    };

    socket.on('player:join', (payload, reply) => {
      if (typeof reply !== 'function') return;
      if (socket.data.token) return reply(connect(socket.data.token));
      if (!canAttempt()) return reply({ ok: false, message: 'Please wait a moment and try again.' });
      const value = payload?.nickname;
      const nickname = typeof value === 'string' && value.length <= MAX_NICKNAME ? value.trim() : '';
      if (!nickname || /[\p{Cc}\p{Cf}]/u.test(nickname)) {
        return reply({ ok: false, message: 'Enter a nickname of 1–24 characters without control characters.' });
      }
      if (identities.size >= MAX_IDENTITIES) {
        const old = [...identities].find(([, player]) => player.sockets.size === 0);
        // Keep reconnect tokens when practical, but never let historic guests fill a room forever.
        // Do not reclaim an identity during a round in which that driver might still resume.
        if (!old || !race.canForgetPlayers()) return reply({ ok: false, message: 'This room is full.' });
        identities.delete(old[0]);
        race.forgetPlayer(old[1].id);
      }
      const token = randomBytes(32).toString('base64url');
      identities.set(token, { id: randomUUID(), nickname, sockets: new Set() });
      reply(connect(token));
    });

    socket.on('player:resume', (payload, reply) => {
      if (typeof reply !== 'function') return;
      if (socket.data.token) return reply(connect(socket.data.token));
      if (!canAttempt()) return reply({ ok: false, message: 'Please wait a moment and try again.' });
      const token = payload?.token;
      if (typeof token !== 'string' || !TOKEN_PATTERN.test(token) || !identities.has(token)) {
        return reply({ ok: false, message: 'Your previous spot is gone. Join again with your nickname.' });
      }
      reply(connect(token));
    });

    socket.on('disconnect', () => {
      const player = driver();
      if (!player) return;
      player.sockets.delete(socket.id);
      if (player.sockets.size === 0) publish();
      race.disconnected(socket, player);
    });
  }

  return {
    attach,
    count: () => roster().length,
    dispose() {
      race.dispose();
      identities.clear();
    },
  };
}
