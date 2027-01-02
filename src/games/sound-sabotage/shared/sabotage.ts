export type Bilingual = { en: string; lt: string };
export type SoundChoice = { id: string; label: Bilingual };
export type ScenarioChoice = { id: string; name: Bilingual };
export const SOUND_EXCERPT_SECONDS = 12;
export const SOUND_DURATIONS = [0, 30, 60, 90, 120, 300, 600] as const;
export type SoundDuration = typeof SOUND_DURATIONS[number]; // 0 = no time limit
export const SOUND_TURNS = [1, 2, 3, 4, 5] as const;
export type SoundTurns = typeof SOUND_TURNS[number];
export interface SoundSettings { choosing: SoundDuration; guessing: SoundDuration; extraSaboteurBot: boolean; turns: SoundTurns }
export const soundDefaults: SoundSettings = { choosing: 30, guessing: 30, extraSaboteurBot: false, turns: 1 };
// Counts are based on connected humans at the start of each round.
export function soundRoundCounts(humans: number, extraSaboteurBot: boolean) {
  const extra = Number(extraSaboteurBot);
  return { bots: Math.max(0, 4 - humans) + extra, saboteurs: (humans >= 6 ? 2 : 1) + extra };
}
export type SoundRole = 'designer' | 'saboteur' | 'guesser';
export type SoundPhase = 'lobby' | 'choosing' | 'listening' | 'guessing' | 'result' | 'skipped' | 'waiting' | 'finished';
export interface SoundResult {
  target: Bilingual;
  guess: Bilingual | null;
  saboteurs: string[];
  outcome: 'correct' | 'wrong' | 'timeout';
  clips: { soundId: string; author: string; label: Bilingual; sabotage: boolean; onTarget: boolean; accidental: boolean }[];
  answerOptions: (ScenarioChoice & { correct: boolean; chosen: boolean; decoy: boolean })[];
  soundOptions: (SoundChoice & { onTarget: boolean; used: boolean })[];
}
export type SoundAward = { kind: 'speed' | 'replays' | 'listener' | 'sabotage' | 'confusion'; names: string[]; value: number };
export interface SoundState {
  final: { key: number; awards: SoundAward[]; accidental: { total: number; players: { nickname: string; count: number }[] } } | null;
  phase: SoundPhase;
  serverNow: number;
  settings: SoundSettings;
  roster: { id: string; nickname: string; online: boolean; bot: boolean }[];
  match: { rounds: number; completed: number; group: number; sabotage: number } | null;
  round: { key: number; number: number; guesser: string; deadline: number | null; waitingFor?: string[]; pausedMs?: number | null;
    saboteurCount: number; selectedCount: number; requiredCount: number; clipCount: number; playing: boolean; playbackId: number | null; nextReady: number; nextRequired: number; result: SoundResult | null } | null;
  available: boolean;
  audioReady: boolean;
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
  answers?: ScenarioChoice[];
  nextReady?: boolean;
}
export type SoundReply = { ok: true } | { ok: false; message: string };
export type SoundPlayback = { key: number; playbackId: number; clips: string[] };
export type RoundRequest = { key: number };
export interface SoundClientEvents {
  'sabotage:settings': (settings: SoundSettings, reply: (value: SoundReply) => void) => void;
  'sabotage:start': (reply: (value: SoundReply) => void) => void;
  'sabotage:lobby': (reply: (value: SoundReply) => void) => void;
  'sabotage:next': (request: RoundRequest & { ready: boolean }, reply: (value: SoundReply) => void) => void;
  'sabotage:select': (request: RoundRequest & { sound: string }, reply: (value: SoundReply) => void) => void;
  'sabotage:audio-ready': (ready: boolean, reply: (value: SoundReply) => void) => void;
  'sabotage:play': (request: RoundRequest, reply: (value: SoundReply) => void) => void;
  'sabotage:stop': (request: RoundRequest, reply: (value: SoundReply) => void) => void;
  'sabotage:played': (request: RoundRequest & { playbackId: number }, reply: (value: SoundReply) => void) => void;
  'sabotage:playback-failed': (request: RoundRequest & { playbackId: number }, reply: (value: SoundReply) => void) => void;
  'sabotage:guess': (request: RoundRequest & { answer: string }, reply: (value: SoundReply) => void) => void;
}
export interface SoundServerEvents {
  'sabotage:playback': (value: SoundPlayback) => void;
  'sabotage:state': (value: SoundState) => void;
  'sabotage:private': (value: SoundPrivate | null) => void;
}
