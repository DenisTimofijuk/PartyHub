export type Bilingual = { en: string; lt: string };
export type SoundChoice = { id: string; label: Bilingual };
export type ScenarioChoice = { id: string; name: Bilingual };
export const SOUND_DURATIONS = [0, 30, 60, 90, 120, 300, 600] as const;
export type SoundDuration = typeof SOUND_DURATIONS[number]; // 0 = no time limit
export interface SoundSettings { choosing: SoundDuration; guessing: SoundDuration }
export const soundDefaults: SoundSettings = { choosing: 30, guessing: 30 };
export type SoundRole = 'designer' | 'saboteur' | 'guesser';
export type SoundPhase = 'lobby' | 'choosing' | 'listening' | 'guessing' | 'result' | 'waiting' | 'finished';
export interface SoundResult {
  target: Bilingual;
  guess: Bilingual | null;
  saboteur: string;
  outcome: 'correct' | 'wrong' | 'timeout';
  clips: { author: string; label: Bilingual; sabotage: boolean }[];
}
export interface SoundState {
  phase: SoundPhase;
  serverNow: number;
  settings: SoundSettings;
  roster: { id: string; nickname: string; online: boolean }[];
  match: { rounds: number; completed: number; group: number; sabotage: number } | null;
  round: { key: number; number: number; guesser: string; deadline: number | null;
    selectedCount: number; mandatoryPending: boolean; clipCount: number; playing: boolean; result: SoundResult | null } | null;
  available: boolean;
}
export interface SoundPrivate {
  key: number;
  role: SoundRole;
  target?: Bilingual;
  decoy?: Bilingual;
  sounds?: SoundChoice[];
  selected?: string;
  taken?: string[];
  canSelect?: boolean;
  mandatory?: boolean;
  answers?: ScenarioChoice[];
}
export type SoundReply = { ok: true } | { ok: false; message: string };
export type SoundPlaybackReply = { ok: true; clips: string[] } | { ok: false; message: string };
export type RoundRequest = { key: number };
export interface SoundClientEvents {
  'sabotage:settings': (settings: SoundSettings, reply: (value: SoundReply) => void) => void;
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
