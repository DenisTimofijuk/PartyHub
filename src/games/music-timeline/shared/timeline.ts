export const timelineTurnsPerPlayer = (players: number) => players <= 3 ? 6 : players <= 5 ? 5 : 4;
export const TIMELINE_SECONDS = 90;
export const TIMELINE_DURATIONS = [30, 60, 90, 120, 180] as const;
export const TIMELINE_MAX_PLAYERS = 8;
export const TIMELINE_DEFAULT_PLAYLIST = '001-classic-pop-rock';
export type TimelinePlaylistInfo = { id: string; available: number; total: number; issue: string | null };
export type TimelineSong = { id: string; artist: string; title: string; year: number; cover?: string };
export type TimelineAwardKind = 'fastest' | 'furthest' | 'accuracy' | 'quickMiss' | 'closest' | 'comeback' | 'thinking';
export type TimelineSummary = {
  scores: { id: string; correct: number; wrong: number; timeout: number }[];
  awards: { kind: TimelineAwardKind; playerIds: string[]; value: number }[];
};
export type TimelineState = {
  key: number;
  phase: 'lobby' | 'countdown' | 'turn' | 'result' | 'waiting' | 'paused' | 'finished';
  serverNow: number;
  deadline: number | null;
  available: number;
  playlistId: string;
  playlists: TimelinePlaylistInfo[];
  round: number;
  turn: number;
  totalTurns: number;
  completedTurns: number;
  turnsPerPlayer: number;
  summary: TimelineSummary | null;
  issue: string | null;
  roster: { id: string; nickname: string; online: boolean; score: number }[];
  cards: TimelineSong[];
  active: string | null;
  draftGap: number | null;
  master: string | null;
  guessSeconds: number;
  remainingMs: number | null;
  result: { outcome: 'correct' | 'wrong' | 'timeout'; song: TimelineSong; nickname: string } | null;
  winners: string[];
};
export type TimelinePrivate = { key: number; id: string; score: number };
export type TimelineReply = { ok: true } | { ok: false; message: string };
export interface TimelineClientEvents {
  'timeline:start': (reply: (value: TimelineReply) => void) => void;
  'timeline:lobby': (reply: (value: TimelineReply) => void) => void;
  'timeline:next': (request: { key: number }, reply: (value: TimelineReply) => void) => void;
  'timeline:playlist': (request: { id: string }, reply: (value: TimelineReply) => void) => void;
  'timeline:settings': (request: { guessSeconds: number; master: string | null }, reply: (value: TimelineReply) => void) => void;
  'timeline:master': (request: { id: string }, reply: (value: TimelineReply) => void) => void;
  'timeline:quit': (reply: (value: TimelineReply) => void) => void;
  'timeline:kick': (request: { id: string }, reply: (value: TimelineReply) => void) => void;
  'timeline:replay': (request: { key: number }, reply: (value: TimelineReply) => void) => void;
  'timeline:draft': (request: { key: number; gap: number }, reply: (value: TimelineReply) => void) => void;
  'timeline:place': (request: { key: number; gap: number }, reply: (value: TimelineReply) => void) => void;
}
export interface TimelineServerEvents {
  'timeline:state': (value: TimelineState) => void;
  'timeline:removed': () => void;
  'timeline:private': (value: TimelinePrivate | null) => void;
  'timeline:audio': (value: { key: number; playback: number; url: string } | null) => void;
}
