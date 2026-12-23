export type Bilingual = { en: string; lt: string };
export type SoundChoice = { id: string; label: Bilingual };
export type ScenarioChoice = { id: string; name: Bilingual };
export type SoundRole = 'designer' | 'saboteur' | 'guesser';
export type SoundPhase = 'lobby' | 'choosing' | 'listening' | 'guessing' | 'result' | 'waiting' | 'finished';
export interface SoundResult {
  target: Bilingual;
  guess: Bilingual | null;
  saboteur: string;
  outcome: 'correct' | 'wrong' | 'timeout' | 'empty';
  clips: { author: string; label: Bilingual; sabotage: boolean }[];
}
export interface SoundState {
  phase: SoundPhase;
  serverNow: number;
  roster: { id: string; nickname: string; online: boolean; submitted: boolean }[];
  match: { rounds: number; completed: number; group: number; sabotage: number } | null;
  round: { key: number; number: number; guesser: string; deadline: number | null;
    clipCount: number; playing: boolean; result: SoundResult | null } | null;
  available: boolean;
}
export interface SoundPrivate {
  key: number;
  role: SoundRole;
  target?: Bilingual;
  decoy?: Bilingual;
  sounds?: SoundChoice[];
  selected?: string;
  answers?: ScenarioChoice[];
}
export type SoundReply = { ok: true } | { ok: false; message: string };
export type SoundPlaybackReply = { ok: true; clips: string[] } | { ok: false; message: string };
export type RoundRequest = { key: number };
export interface SoundClientEvents {
  'sabotage:start': (reply: (value: SoundReply) => void) => void;
  'sabotage:lobby': (reply: (value: SoundReply) => void) => void;
  'sabotage:next': (request: RoundRequest, reply: (value: SoundReply) => void) => void;
  'sabotage:select': (request: RoundRequest & { sound: string }, reply: (value: SoundReply) => void) => void;
  'sabotage:play': (request: RoundRequest, reply: (value: SoundPlaybackReply) => void) => void;
  'sabotage:stop': (request: RoundRequest, reply: (value: SoundReply) => void) => void;
  'sabotage:played': (request: RoundRequest, reply: (value: SoundReply) => void) => void;
  'sabotage:guess': (request: RoundRequest & { answer: string }, reply: (value: SoundReply) => void) => void;
}
export interface SoundServerEvents {
  'sabotage:state': (value: SoundState) => void;
  'sabotage:private': (value: SoundPrivate | null) => void;
}
