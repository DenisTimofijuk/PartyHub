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
  'lobby:state': (snapshot: LobbySnapshot) => void;
}

export interface ClientEvents {
  'lobby:watch': () => void;
  'player:join': (payload: { nickname: string }, reply: (result: JoinReply) => void) => void;
  'player:resume': (payload: { token: string }, reply: (result: JoinReply) => void) => void;
}
