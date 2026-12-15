import type { DriveInput, DriverState, HostReply, RaceSnapshot } from './racing.js';

export const RACING_PATH = '/micro-racing';
export const JOIN_PATH = '/micro-racing/join';
export const MAX_NICKNAME = 24;

export interface LobbySnapshot {
  count: number;
  players: string[];
}

type JoinReply =
  | { ok: true; nickname: string; token: string }
  | { ok: false; message: string };

export interface ServerEvents {
  'race:state': (snapshot: RaceSnapshot) => void;
  'race:driver': (state: DriverState) => void;
  'lobby:state': (snapshot: LobbySnapshot) => void;
}

export interface ClientEvents {
  'race:drive': (intent: DriveInput) => void;
  'host:unlock': (payload: { key: string }, reply: (result: HostReply) => void) => void;
  'host:start': (reply: (result: HostReply) => void) => void;
  'host:lobby': (reply: (result: HostReply) => void) => void;
  'lobby:watch': () => void;
  'player:join': (payload: { nickname: string }, reply: (result: JoinReply) => void) => void;
  'player:resume': (payload: { token: string }, reply: (result: JoinReply) => void) => void;
}
