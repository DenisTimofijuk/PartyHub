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
  component: string;
  instruction: string;
  bounds: Bounds;
  anchors: Point[];
  submitted: boolean;
  draft?: Strokes;
}

export type CompositeLayer = { paths: string[] } | { strokes: Strokes };
export type SketchOutcome = 'correct' | 'guessing-timeout';
type GameProgress = { gameId: string; number: number; totalRounds: number; score: number };
type RoundProgress = GameProgress & { roundId: string; guesser: string };
type Result = GameProgress & { outcome: SketchOutcome; answer: string };

export const sketchOutcomeText: Record<SketchOutcome, string> = {
  correct: 'Correct! +1 point',
  'guessing-timeout': 'Guessing time ran out',
};

export type SketchRole = SketchAssignment
  | { role: 'guesser'; roundId: string; phase: 'drawing' | 'guessing'; remainingMs: number }
  | { role: 'drawer-waiting'; roundId: string }
  | (Result & { role: 'result'; roundId: string });

export type SketchState =
  | { phase: 'lobby'; resume?: GameProgress }
  | (RoundProgress & { phase: 'drawing'; remainingMs: number; total: number; submitted: number; offline: number })
  | (RoundProgress & { phase: 'guessing'; remainingMs: number; usedDrafts: boolean; layers: CompositeLayer[] })
  | (RoundProgress & Result & { phase: 'result'; layers: CompositeLayer[] });

export type SketchReply = { ok: true } | { ok: false; message: string };
export type SketchAnswerReply = { ok: true; correct: boolean } | Extract<SketchReply, { ok: false }>;

export interface SketchClientEvents {
  'sketch:start': (reply: (result: SketchReply) => void) => void;
  'sketch:next': (roundId: string, reply: (result: SketchReply) => void) => void;
  'sketch:reset': (roundId: string, reply: (result: SketchReply) => void) => void;
  'sketch:lobby': (gameId: string, reply: (result: SketchReply) => void) => void;
  'sketch:draft': (payload: { roundId: string; strokes: Strokes }) => void;
  'sketch:submit': (payload: { roundId: string; strokes: Strokes }, reply: (result: SketchReply) => void) => void;
  'sketch:answer': (payload: { roundId: string; text: string }, reply: (result: SketchAnswerReply) => void) => void;
}

export interface SketchServerEvents {
  'sketch:state': (state: SketchState) => void;
  'sketch:role': (role: SketchRole | null) => void;
}
