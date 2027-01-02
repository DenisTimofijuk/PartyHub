export const TRACK = { width: 1000, height: 600, cx: 500, cy: 300, rx: 350, ry: 210, halfWidth: 0.19 };
export const MAX_DRIVERS = 8;
export const MAX_LAPS = 5;
export const CAR_COLORS = ['#fa6767', '#68d7ff', '#ffd869', '#cf98ff', '#6ee6a5', '#ffad72', '#f68dc9', '#cbcde2'];

export type RacePhase = 'lobby' | 'countdown' | 'racing' | 'results';
export interface DriveIntent { steer: number; pedal: number }
export interface DriveInput extends DriveIntent { round: number }
export interface RaceCar {
  id: string;
  nickname: string;
  color: string;
  x: number;
  y: number;
  heading: number;
  progress: number;
  lapsCompleted: number;
  bestLapMs: number | null;
  place: number | null;
  finishMs: number | null;
  connected: boolean;
}
export interface RaceSnapshot {
  round: number;
  phase: RacePhase;
  seconds: number;
  paused: boolean;
  waitingFor: string[];
  laps: number;
  readyCount: number;
  readyDelay: number;
  lobbyDrivers: Array<{ nickname: string; ready: boolean }>;
  cars: RaceCar[];
}
export interface DriverState {
  round: number;
  phase: RacePhase;
  seconds: number;
  paused: boolean;
  waitingFor: string[];
  isReady: boolean;
  readyCount: number;
  requiredCount: number;
  readyDelay: number;
  status: 'waiting' | 'ready' | 'driving' | 'finished' | 'dnf';
  place: number | null;
}
export type RaceReply = { ok: true } | { ok: false; message: string };

export interface RacingClientEvents {
  'race:drive': (intent: DriveInput) => void;
  'race:ready': (ready: boolean, reply: (result: RaceReply) => void) => void;
  'race:laps': (laps: number, reply: (result: RaceReply) => void) => void;
  'race:lobby': (reply: (result: RaceReply) => void) => void;
}

export interface RacingServerEvents {
  'race:state': (snapshot: RaceSnapshot) => void;
  'race:driver': (state: DriverState) => void;
}
