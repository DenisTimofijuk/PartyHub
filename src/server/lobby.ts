import { randomBytes, randomUUID } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import { MAX_NICKNAME, type ClientEvents, type JoinRequest, type ServerEvents } from '../shared/lobby.js';

const MAX_IDENTITIES = 128;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export interface SocketData { token?: string; roomId: string; host: boolean }

type LobbySocket = Socket<ClientEvents, ServerEvents, never, SocketData>;
export interface LobbyPlayer { id: string; nickname: string; sockets: Set<string> }

// Optional game hooks use room membership without owning it.
export interface LobbyGame {
  attach(socket: LobbySocket, player: () => LobbyPlayer | undefined): void;
  watch(socket: LobbySocket): void;
  admit?(player?: LobbyPlayer): string | undefined;
  register?(player: LobbyPlayer, payload: JoinRequest): string | undefined;
  joined(socket: LobbySocket, player: LobbyPlayer, wasOffline: boolean): void;
  disconnected(socket: LobbySocket, player: LobbyPlayer): void;
  canForgetPlayers(): boolean;
  forgetPlayer(id: string): void;
  dispose(): void;
}

export function createLobby(io: Server<ClientEvents, ServerEvents, never, SocketData>, watchers: string,
  setupGame?: (roster: () => LobbyPlayer[], remove: (id: string) => void) => LobbyGame) {
  const identities = new Map<string, LobbyPlayer>();
  const roster = () => [...identities.values()].filter(player => player.sockets.size > 0);
  const game = setupGame?.(roster, remove);
  const snapshot = () => {
    const players = roster().map(p => p.nickname);
    return { count: players.length, players };
  };
  const publish = () => io.to(watchers).emit('lobby:state', snapshot());

  // Only game-authorized explicit departures use this hook; ordinary disconnects retain identity.
  function remove(id: string) {
    const entry = [...identities].find(([, player]) => player.id === id);
    if (!entry) return;
    const [token, player] = entry;
    identities.delete(token);
    for (const socketId of player.sockets) {
      const socket = io.sockets.sockets.get(socketId);
      if (socket?.data.token === token) delete socket.data.token;
    }
    player.sockets.clear();
    publish();
  }

  function attach(socket: LobbySocket) {
    const member = () => socket.data.token ? identities.get(socket.data.token) : undefined;
    game?.attach(socket, member);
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
      game?.watch(socket);
    };
    socket.once('lobby:watch', subscribe);

    const connect = (token: string) => {
      const player = identities.get(token)!;
      const wasOffline = player.sockets.size === 0;
      player.sockets.add(socket.id);
      socket.data.token = token;
      if (wasOffline) publish();
      game?.joined(socket, player, wasOffline);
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
      const admission = game?.admit?.();
      if (admission) return reply({ ok: false, message: admission });
      const atCapacity = identities.size >= MAX_IDENTITIES;
      const old = atCapacity ? [...identities].find(([, player]) => player.sockets.size === 0) : undefined;
      // Do not reclaim an identity during a round in which that driver might still resume.
      if (atCapacity && (!old || (game && !game.canForgetPlayers()))) {
        return reply({ ok: false, message: 'This room is full.' });
      }
      const player: LobbyPlayer = { id: randomUUID(), nickname, sockets: new Set() };
      const rejection = game?.register?.(player, payload);
      if (rejection) return reply({ ok: false, message: rejection });
      if (old) {
        identities.delete(old[0]);
        game?.forgetPlayer(old[1].id);
      }
      const token = randomBytes(32).toString('base64url');
      identities.set(token, player);
      reply(connect(token));
    });

    socket.on('player:resume', (payload, reply) => {
      if (typeof reply !== 'function') return;
      if (socket.data.token) return reply(connect(socket.data.token));
      if (!canAttempt()) return reply({ ok: false, message: 'Please wait a moment and try again.' });
      const value = payload?.token;
      const token = typeof value === 'string' && TOKEN_PATTERN.test(value) ? value : '';
      const player = identities.get(token);
      if (!player) return reply({ ok: false, message: 'Your previous spot is gone. Join again with your nickname.' });
      if (!player.sockets.size) {
        const admission = game?.admit?.(player);
        if (admission) return reply({ ok: false, message: admission, retryable: true });
      }
      reply(connect(token));
    });

    socket.on('disconnect', () => {
      const player = member();
      if (!player) return;
      player.sockets.delete(socket.id);
      if (player.sockets.size === 0) publish();
      game?.disconnected(socket, player);
    });
  }

  return {
    attach,
    count: () => roster().length,
    dispose() {
      game?.dispose();
      identities.clear();
    },
  };
}
