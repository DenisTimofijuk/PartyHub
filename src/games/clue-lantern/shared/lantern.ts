export const CLUE_LIMIT = 40;
export const GUESS_LIMIT = 80;
export const LANTERN_TEAMS = ['red', 'blue'] as const;
export const LANTERN_MINUTES = [5, 7, 10] as const;
export type LanternTeam = typeof LANTERN_TEAMS[number];
export const teamName = (team: LanternTeam) => team === 'red' ? 'Red' : 'Blue';
export const lanternDefaults = { mode: 'cooperative', minutes: 7, turns: 2, writing: 45, guessing: 45, difficulty: 'mixed' } as const;

export interface LanternSettings {
  mode: 'cooperative' | 'battle';
  minutes: typeof LANTERN_MINUTES[number];
  turns: 1 | 2 | 3;
  writing: 30 | 45 | 60;
  guessing: 30 | 45 | 60;
  difficulty: 'easy' | 'mixed' | 'hard';
}

export type WordPair = { en: string; lt: string };
export type LanternPhase = 'lobby' | 'writing' | 'review' | 'guessing' | 'result' | 'finished' | 'waiting' | 'battle';
export interface LanternClue { text: string; author: string }
export interface LanternReviewGroup { id: number; words: string[]; repeated: boolean; manual: boolean }
export type LanternReviewEdit = { key: number; revision: number } &
  ({ action: 'group'; ids: number[] } | { action: 'split'; id: number });

export interface LanternMember {
  id: string;
  nickname: string;
  online: boolean;
  submitted: boolean;
  approved?: boolean;
  team?: LanternTeam;
}

export interface LanternRoundView {
  key: number;
  number: number;
  guesser: string;
  deadline: number | null;
  pausedMs?: number;
  cards: string[];
  next?: { ready: number; total: number };
  result: null | {
    target: WordPair;
    guess: string | null;
    outcome: 'correct' | 'wrong' | 'pass' | 'timeout' | 'empty' | 'all-eliminated';
    earned: number;
    clues: { text: string; clues: LanternClue[]; manual: boolean; eliminated: boolean }[];
  };
}

export interface LanternLaneView {
  phase: 'writing' | 'review' | 'guessing' | 'result' | 'waiting';
  roster: LanternMember[];
  round: LanternRoundView | null;
}

export interface LanternBattleView {
  key: number;
  deadline: number | null;
  scores: Record<LanternTeam, number>;
  members: Record<LanternTeam, string[]>;
  teams: Partial<Record<LanternTeam, LanternLaneView>>;
}

export interface LanternState {
  phase: LanternPhase;
  serverNow: number;
  settings: LanternSettings;
  roster: LanternMember[];
  round: LanternRoundView | null;
  match: null | { key: number; rounds: number; score: number; correct: number };
  team?: LanternTeam;
  nextVoted?: boolean;
  battle?: LanternBattleView;
}

export interface LanternPrivate {
  key: number;
  role: 'writer' | 'guesser';
  target?: WordPair;
  slots?: 1 | 2;
  submitted?: string[];
  review?: { revision: number; groups: LanternReviewGroup[]; approved: boolean };
}
export type LanternReply = { ok: true } | { ok: false; message: string };

export interface LanternClientEvents {
  'lantern:settings': (settings: LanternSettings, reply: (result: LanternReply) => void) => void;
  'lantern:team': (team: LanternTeam, reply: (result: LanternReply) => void) => void;
  'lantern:shuffle': (reply: (result: LanternReply) => void) => void;
  'lantern:start': (reply: (result: LanternReply) => void) => void;
  'lantern:lobby': (reply: (result: LanternReply) => void) => void;
  'lantern:next-vote': (request: { key: number; ready: boolean }, reply: (result: LanternReply) => void) => void;
  'lantern:clues': (request: { key: number; clues: string[] }, reply: (result: LanternReply) => void) => void;
  'lantern:review-edit': (request: LanternReviewEdit, reply: (result: LanternReply) => void) => void;
  'lantern:review-approve': (request: { key: number; revision: number; approved: boolean }, reply: (result: LanternReply) => void) => void;
  'lantern:review-finish': (request: { key: number }, reply: (result: LanternReply) => void) => void;
  'lantern:guess': (request: { key: number; guess: string | null }, reply: (result: LanternReply) => void) => void;
}

export interface LanternServerEvents {
  'lantern:state': (state: LanternState) => void;
  'lantern:private': (state: LanternPrivate | null) => void;
}
