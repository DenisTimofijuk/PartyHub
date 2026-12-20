export const CLUE_LIMIT = 40;
export const GUESS_LIMIT = 80;
export const lanternDefaults = { turns: 2, writing: 45, guessing: 45, difficulty: 'mixed' } as const;

export interface LanternSettings {
  turns: 1 | 2 | 3;
  writing: 30 | 45 | 60;
  guessing: 30 | 45 | 60;
  difficulty: 'easy' | 'mixed' | 'hard';
}

export type WordPair = { en: string; lt: string };
export type LanternPhase = 'lobby' | 'writing' | 'review' | 'guessing' | 'result' | 'finished';
export interface LanternCard { index: number; text?: string }
export interface LanternClue { text: string; author: string }
export interface LanternReviewGroup { id: number; words: string[]; repeated: boolean; manual: boolean }
export type LanternReviewEdit = { key: number; revision: number } &
  ({ action: 'group'; ids: number[] } | { action: 'split'; id: number });

export interface LanternState {
  phase: LanternPhase;
  serverNow: number;
  settings: LanternSettings;
  roster: { id: string; nickname: string; online: boolean; submitted: boolean; ready?: boolean }[];
  round: null | {
    key: number;
    number: number;
    guesser: string;
    deadline: number | null;
    cards: LanternCard[];
    points: number;
    nextReveal: 'one' | 'all' | null;
    result: null | {
      target: WordPair;
      guess: string | null;
      outcome: 'correct' | 'wrong' | 'pass' | 'timeout' | 'empty';
      earned: number;
      clues: { text: string; clues: LanternClue[]; manual: boolean; used: boolean }[];
    };
  };
  match: null | { key: number; rounds: number; score: number; correct: number; full: number };
}

export interface LanternPrivate {
  key: number;
  role: 'writer' | 'guesser';
  target?: WordPair;
  slots?: 1 | 2;
  submitted?: string[];
  review?: { revision: number; groups: LanternReviewGroup[]; ready: boolean };
}
export type LanternReply = { ok: true } | { ok: false; message: string };

export interface LanternClientEvents {
  'lantern:settings': (settings: LanternSettings, reply: (result: LanternReply) => void) => void;
  'lantern:start': (reply: (result: LanternReply) => void) => void;
  'lantern:lobby': (reply: (result: LanternReply) => void) => void;
  'lantern:next': (request: { key: number }, reply: (result: LanternReply) => void) => void;
  'lantern:clues': (request: { key: number; clues: string[] }, reply: (result: LanternReply) => void) => void;
  'lantern:review-edit': (request: LanternReviewEdit, reply: (result: LanternReply) => void) => void;
  'lantern:review-ready': (request: { key: number; revision: number; ready: boolean }, reply: (result: LanternReply) => void) => void;
  'lantern:review-finish': (request: { key: number }, reply: (result: LanternReply) => void) => void;
  'lantern:reveal': (request: { key: number; points: number }, reply: (result: LanternReply) => void) => void;
  'lantern:guess': (request: { key: number; guess: string | null }, reply: (result: LanternReply) => void) => void;
}

export interface LanternServerEvents {
  'lantern:state': (state: LanternState) => void;
  'lantern:private': (state: LanternPrivate | null) => void;
}
