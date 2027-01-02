export type Point = [x: number, y: number];
export type Bounds = [x: number, y: number, width: number, height: number];
export type Strokes = Point[][];

export const ART_WIDTH = 320;
export const ART_HEIGHT = 240;
export const INK = '#555555';
export const INK_WIDTH = 4;
export const MIN_SKETCH_PLAYERS = 2;
export const MAX_SKETCH_PLAYERS = 8;
export const MAX_STROKES = 64;
export const MAX_POINTS = 1000;
export const MAX_SKETCH_ANSWER = 80;

export interface SketchAssignment {
  role: 'drawer';
  roundId: string;
  remainingMs: number;
  target: string;
  targetLt: string;
  component: string;
  componentLt: string;
  bounds: Bounds;
  anchors: Point[];
  submitted: boolean;
  draft?: Strokes;
}

export type CompositeLayer = { paths: string[] } | { strokes: Strokes };
export type SketchOutcome = 'correct' | 'guessing-timeout';
export type GameProgress = { gameId: string; number: number; totalRounds: number; score: number };
type RoundProgress = GameProgress & { roundId: string; guesser: string; roster?: BattleMember[] };
type Result = GameProgress & { outcome: SketchOutcome; answer: string; answerLt: string };

export const sketchOutcomeText: Record<SketchOutcome, string> = {
  correct: 'Correct! +1 point',
  'guessing-timeout': 'Guessing time ran out',
};

export type SketchRole = SketchAssignment
  | { role: 'guesser'; roundId: string; phase: 'drawing' | 'guessing'; remainingMs: number; paused?: boolean }
  | { role: 'drawer-waiting'; roundId: string; paused?: boolean }
  | (Omit<Result, 'totalRounds'> & { totalRounds?: number; role: 'result'; roundId: string });

export type SketchState =
  | { phase: 'lobby'; resume?: GameProgress }
  | (RoundProgress & { phase: 'drawing'; remainingMs: number; total: number; submitted: number; offline: number })
  | (RoundProgress & { phase: 'guessing'; remainingMs: number; paused?: boolean; usedDrafts: boolean; layers: CompositeLayer[] })
  | (RoundProgress & Result & { phase: 'result'; layers: CompositeLayer[] });

export const SKETCH_TEAMS = ['red', 'blue'] as const;
export const MIN_SKETCH_TEAM_PLAYERS = 2;
export const MIN_SKETCH_BATTLE_PLAYERS = SKETCH_TEAMS.length * MIN_SKETCH_TEAM_PLAYERS;
export type SketchTeam = typeof SKETCH_TEAMS[number];
export const SKETCH_MINUTES = [5, 7, 10] as const;
export type SketchMinutes = typeof SKETCH_MINUTES[number];
export type SketchMode = 'cooperative' | 'battle';
export type BattleScore = Record<SketchTeam, number>;
export type BattleMember = { nickname: string; connected: boolean };
// Distribute over the round phase variants to retain their phase-specific fields.
type TeamView<S> = S extends { roundId: string } ? Omit<S, 'gameId' | 'totalRounds'> & { remainingMs?: number } : never;
export type BattleTeamView = { phase: 'waiting'; number: number; score: number } | TeamView<SketchState>;
export type BattleState =
  | { phase: 'lobby'; mode: SketchMode; minutes: SketchMinutes; roster: { nickname: string; team: SketchTeam | null }[] }
  | { phase: 'playing'; gameId: string; remainingMs: number; teams: Record<SketchTeam, BattleTeamView>; roster: Record<SketchTeam, BattleMember[]> }
  | { phase: 'finished'; gameId: string; scores: BattleScore; members: Record<SketchTeam, string[]> };
export type SketchTeamStatus =
  | { phase: 'lobby'; mode: SketchMode; team: SketchTeam | null }
  | { phase: 'playing'; team: SketchTeam | null }
  | { phase: 'finished'; team: SketchTeam | null; scores: BattleScore };

export type SketchReply = { ok: true } | { ok: false; message: string };
export type SketchAnswerReply = { ok: true; correct: boolean } | Extract<SketchReply, { ok: false }>;

export interface SketchClientEvents {
  'sketch:settings': (settings: { mode: SketchMode; minutes: SketchMinutes }, reply: (result: SketchReply) => void) => void;
  'sketch:team': (team: SketchTeam, reply: (result: SketchReply) => void) => void;
  'sketch:shuffle': (reply: (result: SketchReply) => void) => void;
  'sketch:start': (reply: (result: SketchReply) => void) => void;
  'sketch:next': (roundId: string, reply: (result: SketchReply) => void) => void;
  'sketch:reset': (roundId: string, reply: (result: SketchReply) => void) => void;
  'sketch:lobby': (gameId: string, reply: (result: SketchReply) => void) => void;
  'sketch:draft': (payload: { roundId: string; strokes: Strokes }) => void;
  'sketch:submit': (payload: { roundId: string; strokes: Strokes }, reply: (result: SketchReply) => void) => void;
  'sketch:answer': (payload: { roundId: string; text: string }, reply: (result: SketchAnswerReply) => void) => void;
}

export interface SketchServerEvents {
  'sketch:battle': (state: BattleState) => void;
  'sketch:team-status': (status: SketchTeamStatus) => void;
  'sketch:state': (state: SketchState) => void;
  'sketch:role': (role: SketchRole | null) => void;
}
