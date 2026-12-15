import type { DriveInput, DriverState, RaceReply, RaceSnapshot } from './racing.js';

export const RACING_PATH = '/micro-racing';
export const JOIN_PATH = '/micro-racing/join';
export const ROOMS_API = '/api/racing-rooms';
export const ROOM_ID = /^[a-f0-9]{8}$/;
export function roomPath(id: string, phone = false) {
  return `${RACING_PATH}/${id}${phone ? '/join' : ''}`;
}
export function readRoomPath(path: string) {
  const match = /^\/micro-racing\/([a-f0-9]{8})(\/join)?$/.exec(path);
  return match ? { id: match[1], phone: Boolean(match[2]) } : null;
}
export interface RoomInfo { id: string; players: number }
export interface CreatedRoom { id: string; hostToken: string }
export const MAX_NICKNAME = 24;

export interface LobbySnapshot {
  count: number;
  players: string[];
}

type JoinReply =
  | { ok: true; nickname: string; token: string }
  | { ok: false; message: string };

export interface ServerEvents {
  'room:role': (host: boolean) => void;
  'room:closed': () => void;
  'race:state': (snapshot: RaceSnapshot) => void;
  'race:driver': (state: DriverState) => void;
  'lobby:state': (snapshot: LobbySnapshot) => void;
}

export interface ClientEvents {
  'room:end': (reply: (result: RaceReply) => void) => void;
  'race:drive': (intent: DriveInput) => void;
  'race:ready': (ready: boolean, reply: (result: RaceReply) => void) => void;
  'race:laps': (laps: number, reply: (result: RaceReply) => void) => void;
  'race:lobby': (reply: (result: RaceReply) => void) => void;
  'lobby:watch': () => void;
  'player:join': (payload: { nickname: string }, reply: (result: JoinReply) => void) => void;
  'player:resume': (payload: { token: string }, reply: (result: JoinReply) => void) => void;
}
