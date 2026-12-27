export const timelineHandSize = (players: number) => players <= 3 ? 6 : players <= 5 ? 5 : 4;
export const TIMELINE_SECONDS = 90;
export const TIMELINE_MAX_PLAYERS = 8;
export type TimelineSong = { id: string; artist: string; title: string; year: number; cover?: string };
export type TimelineState = {
  key: number;
  phase: 'lobby' | 'turn' | 'result' | 'waiting' | 'finished';
  serverNow: number;
  deadline: number | null;
  available: number;
  issue: string | null;
  roster: { id: string; nickname: string; online: boolean; remaining: number }[];
  cards: TimelineSong[];
  active: string | null;
  selected: boolean;
  playback: number;
  result: { outcome: 'correct' | 'wrong' | 'timeout'; song: TimelineSong; nickname: string } | null;
  winners: string[];
  finalists: string[];
};
export type TimelinePrivate = { key: number; active: boolean; hand: string[]; selected: string | null };
export type TimelineReply = { ok: true } | { ok: false; message: string };
export interface TimelineClientEvents {
  'timeline:start': (reply: (value: TimelineReply) => void) => void;
  'timeline:lobby': (reply: (value: TimelineReply) => void) => void;
  'timeline:select': (request: { key: number; card: string }, reply: (value: TimelineReply) => void) => void;
  'timeline:replay': (request: { key: number }, reply: (value: TimelineReply) => void) => void;
  'timeline:place': (request: { key: number; gap: number }, reply: (value: TimelineReply) => void) => void;
}
export interface TimelineServerEvents {
  'timeline:state': (value: TimelineState) => void;
  'timeline:private': (value: TimelinePrivate | null) => void;
  'timeline:audio': (value: { key: number; playback: number; url: string } | null) => void;
}
