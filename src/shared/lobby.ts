import type { TimelineClientEvents, TimelineServerEvents } from '../games/music-timeline/shared/timeline.js';
import type { SoundClientEvents, SoundServerEvents } from '../games/sound-sabotage/shared/sabotage.js';
import type { LanternClientEvents, LanternServerEvents } from '../games/clue-lantern/shared/lantern.js';
import type { SketchClientEvents, SketchServerEvents } from '../games/split-sketch/shared/sketch.js';
import type { PicturesClientEvents, PicturesJoinOptions, PicturesServerEvents } from '../games/codenames-pictures/shared/codenames-pictures.js';
import type { RacingClientEvents, RacingServerEvents } from '../games/micro-racing/shared/racing.js';

export const ROOM_GAMES = {
  // Preserve the host storage keys used by existing browser sessions.
  'micro-racing': { path: '/micro-racing', api: '/api/racing-rooms', name: 'Micro Racing', hostPrefix: 'partyhub:room-host:' },
  'codenames-pictures': { path: '/codenames-pictures', api: '/api/codenames-rooms', name: 'Codenames: Pictures', hostPrefix: 'partyhub:codenames-pictures:room-host:' },
  'split-sketch': { path: '/split-sketch', api: '/api/split-sketch-rooms', name: 'Split Sketch', hostPrefix: 'partyhub:split-sketch:room-host:' },
  'clue-lantern': { path: '/clue-lantern', api: '/api/clue-lantern-rooms', name: 'Clue Lantern', hostPrefix: 'partyhub:clue-lantern:room-host:' },
  'music-timeline': { path: '/music-timeline', api: '/api/music-timeline-rooms', name: 'Music Timeline', hostPrefix: 'partyhub:music-timeline:room-host:' },
  'sound-sabotage': { path: '/sound-sabotage', api: '/api/sound-sabotage-rooms', name: 'Sound Sabotage', hostPrefix: 'partyhub:sound-sabotage:room-host:' },
} as const;
export type RoomGame = keyof typeof ROOM_GAMES;
export const DEFAULT_ROOM_GAME: RoomGame = 'micro-racing'; // Legacy Socket.IO clients may omit the game.
export const roomGames = Object.keys(ROOM_GAMES) as RoomGame[];

export const ROOM_ID = /^[a-f0-9]{8}$/;
export function roomPath(game: RoomGame, id: string, phone = false) {
  return `${ROOM_GAMES[game].path}/${id}${phone ? '/join' : ''}`;
}
export function readRoomPath(path: string) {
  const match = /^\/([^/]+)\/([a-f0-9]{8})(\/join)?$/.exec(path);
  if (!match) return null;
  const [, slug, id, join] = match;
  const game = roomGames.find(candidate => ROOM_GAMES[candidate].path === `/${slug}`);
  return game ? { game, id, phone: Boolean(join) } : null;
}
export function readDirectoryPath(path: string | undefined) {
  return roomGames.find(game => path === ROOM_GAMES[game].path || path === `${ROOM_GAMES[game].path}/join`);
}
export interface RoomInfo { id: string; players: number }
export interface CreatedRoom { id: string; hostToken: string }
export const MAX_NICKNAME = 24;

export interface LobbySnapshot {
  count: number;
  players: string[];
}

export interface JoinRequest extends PicturesJoinOptions { nickname: string }

type JoinReply =
  | { ok: true; nickname: string; token: string }
  | { ok: false; message: string; retryable?: true };

export interface ServerEvents extends RacingServerEvents, PicturesServerEvents, SketchServerEvents, LanternServerEvents, SoundServerEvents, TimelineServerEvents {
  'room:role': (host: boolean) => void;
  'room:closed': () => void;
  'lobby:state': (snapshot: LobbySnapshot) => void;
}

export interface ClientEvents extends RacingClientEvents, PicturesClientEvents, SketchClientEvents, LanternClientEvents, SoundClientEvents, TimelineClientEvents {
  'room:end': (reply: (result: { ok: true } | { ok: false; message: string }) => void) => void;
  'lobby:watch': () => void;
  'player:join': (payload: JoinRequest, reply: (result: JoinReply) => void) => void;
  'player:resume': (payload: { token: string }, reply: (result: JoinReply) => void) => void;
}
