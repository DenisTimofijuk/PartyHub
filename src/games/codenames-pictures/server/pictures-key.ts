import { randomInt } from 'node:crypto';
import { PICTURE_TEAMS, type PictureCell, type PictureKey } from '../shared/codenames-pictures.js';

export function generatePictureKey(randomBelow: (exclusiveMax: number) => number = randomInt): PictureKey {
  const first = randomBelow(2);
  const startingTeam = PICTURE_TEAMS[first];
  const cells: PictureCell[] = [
    ...Array<PictureCell>(8).fill(startingTeam),
    ...Array<PictureCell>(7).fill(PICTURE_TEAMS[1 - first]),
    ...Array<PictureCell>(4).fill('neutral'),
    'assassin',
  ];
  // Fisher–Yates: each cell swaps with a uniformly chosen position in the remaining range.
  for (let i = cells.length - 1; i > 0; i--) {
    const j = randomBelow(i + 1);
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  return { startingTeam, cells };
}
