import type { PictureAssignment, PictureClueIntent, PictureKey, PicturePlay, PictureReply, PictureSelectIntent, PictureSetup, PictureTeam } from '../games/codenames-pictures/shared/codenames-pictures.js';
import type { DriveInput, DriverState, RaceReply, RaceSnapshot } from '../games/micro-racing/shared/racing.js';

export const ROOM_GAMES = {
  'micro-racing': { path: '/micro-racing', api: '/api/racing-rooms', name: 'Micro Racing' },
  'codenames-pictures': { path: '/codenames-pictures', api: '/api/codenames-rooms', name: 'Codenames: Pictures' },
} as const;
export type RoomGame = keyof typeof ROOM_GAMES;
export const roomGames = Object.keys(ROOM_GAMES) as RoomGame[];

export const ROOM_ID = /^[a-f0-9]{8}$/;
export function roomPath(game: RoomGame, id: string, phone = false) {
  return `${ROOM_GAMES[game].path}/${id}${phone ? '/join' : ''}`;
}
export function readRoomPath(path: string) {
  const match = /^\/([^/]+)\/([a-f0-9]{8})(\/join)?$/.exec(path);
  if (!match) return null;
  const [, slug, id, join] = match;
  const game = roomGames.find(candidate => candidate === slug);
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

export interface JoinRequest { nickname: string; team?: PictureTeam }

type JoinReply =
  | { ok: true; nickname: string; token: string }
  | { ok: false; message: string; retryable?: true };

export interface ServerEvents {
  'room:role': (host: boolean) => void;
  'room:closed': () => void;
  'race:state': (snapshot: RaceSnapshot) => void;
  'race:driver': (state: DriverState) => void;
  'pictures:play': (state: PicturePlay) => void;
  'pictures:key': (key: PictureKey) => void;
  'pictures:setup': (setup: PictureSetup) => void;
  'pictures:assignment': (assignment: PictureAssignment) => void;
  'lobby:state': (snapshot: LobbySnapshot) => void;
}

export interface ClientEvents {
  'room:end': (reply: (result: { ok: true } | { ok: false; message: string }) => void) => void;
  'race:drive': (intent: DriveInput) => void;
  'race:ready': (ready: boolean, reply: (result: RaceReply) => void) => void;
  'race:laps': (laps: number, reply: (result: RaceReply) => void) => void;
  'race:lobby': (reply: (result: RaceReply) => void) => void;
  'pictures:clue': (intent: PictureClueIntent, reply: (result: PictureReply) => void) => void;
  'pictures:select': (intent: PictureSelectIntent, reply: (result: PictureReply) => void) => void;
  'pictures:randomize': (roundId: number, reply: (result: PictureReply) => void) => void;
  'pictures:start': (roundId: number, reply: (result: PictureReply) => void) => void;
  'pictures:lobby': (roundId: number, reply: (result: PictureReply) => void) => void;
  'pictures:team': (intent: { team: PictureTeam; roundId: number }, reply: (result: PictureReply) => void) => void;
  'pictures:spymaster': (intent: { claim: boolean; roundId: number }, reply: (result: PictureReply) => void) => void;
  'lobby:watch': () => void;
  'player:join': (payload: JoinRequest, reply: (result: JoinReply) => void) => void;
  'player:resume': (payload: { token: string }, reply: (result: JoinReply) => void) => void;
}
