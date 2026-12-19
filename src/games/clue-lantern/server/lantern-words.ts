import type { WordPair } from '../shared/lantern.js';
import { wordRows } from './word-deck.js';

export interface LanternWord extends WordPair {
  id: string;
  category: string;
  difficulty: 'easy' | 'hard';
  accepted: readonly string[];
}

export function normalizeWord(value: string) {
  return value.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ +/g, ' ');
}

export const lanternWords: readonly LanternWord[] = wordRows.flatMap(([category, difficulty, rows]) =>
  rows.trim().split('\n').map(line => {
    const [en, lt, ...variants] = line.trim().split('|');
    return { id: normalizeWord(en).replace(/[^a-z0-9]+/g, '-'), en, lt, category, difficulty, accepted: [en, lt, ...variants] };
  }));
