export const PICTURE_TEAMS = ['red', 'blue'] as const;
export type PictureTeam = typeof PICTURE_TEAMS[number];

export function isPictureTeam(value: unknown): value is PictureTeam {
  return value === 'red' || value === 'blue';
}

export interface PictureAssignment {
  team: PictureTeam;
  role: 'spymaster' | 'operative';
}

export interface PictureTeamSetup {
  players: Array<{ nickname: string; role: PictureAssignment['role']; connected: boolean }>;
  ready: boolean;
}

export type PicturePhase = 'setup' | 'playing';
export type PictureSetup = Record<PictureTeam, PictureTeamSetup> & { phase: PicturePhase };

export function picturesReady(setup: PictureSetup) {
  return setup.red.ready && setup.blue.ready;
}

export type PictureReply = { ok: true } | { ok: false; message: string };
