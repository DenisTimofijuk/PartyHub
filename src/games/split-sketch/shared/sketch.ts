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

export interface SketchAssignment {
  role: 'drawer';
  roundId: string;
  target: string;
  component: string;
  instruction: string;
  bounds: Bounds;
  anchors: Point[];
  submitted: boolean;
}

export type SketchRole = SketchAssignment | { role: 'guesser'; roundId: string; revealed: boolean };

export type CompositeLayer = { paths: string[] } | { strokes: Strokes };
export type SketchState =
  | { phase: 'lobby' }
  | { phase: 'drawing'; roundId: string; guesser: string; total: number; submitted: number; offline: number }
  | { phase: 'revealed'; roundId: string; guesser: string; layers: CompositeLayer[] };
export type SketchReply = { ok: true } | { ok: false; message: string };

export interface SketchClientEvents {
  'sketch:start': (reply: (result: SketchReply) => void) => void;
  'sketch:next': (roundId: string, reply: (result: SketchReply) => void) => void;
  'sketch:reset': (roundId: string, reply: (result: SketchReply) => void) => void;
  'sketch:submit': (payload: { roundId: string; strokes: Strokes }, reply: (result: SketchReply) => void) => void;
}

export interface SketchServerEvents {
  'sketch:state': (state: SketchState) => void;
  'sketch:role': (role: SketchRole | null) => void;
}
