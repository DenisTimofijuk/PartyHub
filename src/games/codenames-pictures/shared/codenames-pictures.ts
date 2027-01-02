export const PICTURE_TEAMS = ['red', 'blue'] as const;
export type PictureTeam = typeof PICTURE_TEAMS[number];
export const PICTURE_CARD_COUNT = 20;
export const PICTURE_MIN_PLAYERS = 4;
export type PictureCell = PictureTeam | 'neutral' | 'assassin';

export interface PictureKey {
  startingTeam: PictureTeam;
  /** Row-major order, from placeholder 01 to 20. */
  cells: readonly PictureCell[];
}

export function isPictureTeam(value: unknown): value is PictureTeam {
  return value === 'red' || value === 'blue';
}

export interface PictureAssignment {
  id: string;
  team: PictureTeam;
  role: 'spymaster' | 'operative';
}

export interface PictureTeamSetup {
  players: Array<{ nickname: string; role: PictureAssignment['role']; connected: boolean }>;
  ready: boolean;
}

export type PicturePhase = 'setup' | 'playing';
export type PictureSetup = Record<PictureTeam, PictureTeamSetup> & { phase: PicturePhase; roundId: number; pictureCount: number };

export function picturesReady(setup: PictureSetup) {
  return setup.red.ready && setup.blue.ready;
}

export type PictureReply = { ok: true } | { ok: false; message: string };

export interface PictureClue { word: string; count: number }
export interface PictureClueIntent extends PictureClue { roundId: number; turn: number }
export type PictureChoice = number | 'end-turn';
export interface PictureSelectIntent { roundId: number; choice: PictureChoice; step: number; revision: number }

export interface PictureVote {
  id: string;
  nickname: string;
  choice: PictureChoice | null;
  revision: number;
}
export interface PictureReveal { card: number; role: PictureCell }

export interface PictureResult { winner: PictureTeam; reason: 'agents' | 'assassin' }

export interface PicturePlay {
  waitingFor?: string[];
  /** Public artwork IDs in position order; null uses numbered placeholders. */
  pictures: readonly string[] | null;
  roundId: number;
  turn: number;
  step: number;
  activeTeam: PictureTeam;
  stage: 'clue' | 'guess' | 'finished';
  clue: PictureClue | null;
  guessesLeft: number;
  canEndTurn: boolean;
  remainingAgents: Record<PictureTeam, number>;
  votes: PictureVote[];
  countdown: { choice: PictureChoice; seconds: number } | null;
  revealed: PictureReveal[];
  result: PictureResult | null;
}

export interface PicturesJoinOptions { team?: PictureTeam }

export interface PicturesClientEvents {
  'pictures:clue': (intent: PictureClueIntent, reply: (result: PictureReply) => void) => void;
  'pictures:select': (intent: PictureSelectIntent, reply: (result: PictureReply) => void) => void;
  'pictures:randomize': (roundId: number, reply: (result: PictureReply) => void) => void;
  'pictures:start': (roundId: number, reply: (result: PictureReply) => void) => void;
  'pictures:lobby': (roundId: number, reply: (result: PictureReply) => void) => void;
  'pictures:team': (intent: { team: PictureTeam; roundId: number }, reply: (result: PictureReply) => void) => void;
  'pictures:spymaster': (intent: { claim: boolean; roundId: number }, reply: (result: PictureReply) => void) => void;
}

export interface PicturesServerEvents {
  'pictures:play': (state: PicturePlay) => void;
  'pictures:key': (key: PictureKey) => void;
  'pictures:setup': (setup: PictureSetup) => void;
  'pictures:assignment': (assignment: PictureAssignment) => void;
}
