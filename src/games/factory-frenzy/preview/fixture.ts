// Display fixtures only. Grid positions, commands and phases are not game rules.
export const facing = {
  N: { angle: 0, label: 'North', arrow: '↑' },
  E: { angle: 90, label: 'East', arrow: '→' },
  S: { angle: 180, label: 'South', arrow: '↓' },
  W: { angle: 270, label: 'West', arrow: '←' },
} as const;

export const roster = [
  { id: '01', name: 'Bolt', color: '#91dafc', x: 4, y: 3, front: 'E', next: 2, ready: true },
  { id: '02', name: 'Weld', color: '#f99ba5', x: 5, y: 3, front: 'N', next: 1, ready: false },
  { id: '03', name: 'Sprocket', color: '#9ae0b0', x: 5, y: 4, front: 'W', next: 3, ready: true },
  { id: '04', name: 'Pip', color: '#ffd566', x: 4, y: 4, front: 'S', next: 2, ready: true },
  { id: '05', name: 'Rivet', color: '#d8b5ff', x: 9, y: 6, front: 'E', next: 1, ready: false },
  { id: '06', name: 'Crank', color: '#f4ae75', x: 2, y: 7, front: 'N', next: 3, ready: true },
] as const;
export type Robot = typeof roster[number];
export const player = roster[3];

export const board = {
  width: 12, height: 10,
  belts: [[1,2,90], [2,2,90], [3,2,90], [7,3,180], [7,4,180], [7,5,90], [8,5,90], [9,5,90], [4,8,270], [5,8,270]],
  pits: [[2,5], [8,2], [8,3], [8,7], [9,7]],
  turntables: [[3,5], [7,6], [10,4]],
  objectives: [[2,1], [4,5], [10,8]],
  // Wall edges in grid intersection coordinates.
  walls: [[1,4,3,4], [3,4,3,5], [6,2,6,4], [9,2,11,2], [1,8,3,8], [6,6,6,8], [10,6,10,7]],
} as const;

export const execution = { robot: player, action: 'Back up', step: 2, total: 5 } as const;
