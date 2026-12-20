import { GUESS_LIMIT, type WordPair } from '../shared/lantern.js';
import { wordRows } from './word-deck.js';

export interface LanternWord extends WordPair {
  id: string;
  category: string;
  difficulty: 'easy' | 'hard';
  accepted: readonly string[];
}

export function normalizeWord(value: string) {
  return value.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/’/g, "'").replace(/\p{Zs}+/gu, ' ');
}

const answerPattern = /^\p{L}[\p{L}\p{M}]*(?:[\p{Zs}'’-]+\p{L}[\p{L}\p{M}]*)*$/u;

export function cleanGuess(value: unknown) {
  if (typeof value !== 'string' || value.length > GUESS_LIMIT || /[\p{Cc}\p{Cf}]/u.test(value)) return null;
  const text = value.trim().normalize('NFC');
  return answerPattern.test(text) ? text : null;
}

export function matchesAnswer(word: LanternWord, text: string) {
  const key = normalizeWord(text);
  return word.accepted.some(answer => normalizeWord(answer) === key);
}

// Keep existing IDs when only the English display label changes.
const priorIds: Readonly<Record<string, string>> = { spring: 'spring-coil', pine: 'pine-tree', 'ice-hockey': 'hockey' };

export const lanternWords: readonly LanternWord[] = wordRows.flatMap(([category, difficulty, rows]) =>
  rows.trim().split('\n').map(line => {
    const [en, lt, ...variants] = line.trim().split('|');
    const slug = normalizeWord(en).replace(/[^a-z0-9]+/g, '-');
    const labels = normalizeWord(en) === normalizeWord(lt) ? [en] : [en, lt];
    return { id: priorIds[slug] ?? slug, en, lt, category, difficulty, accepted: [...labels, ...variants] };
  }));
