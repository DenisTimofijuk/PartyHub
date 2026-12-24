import { existsSync, readFileSync } from 'node:fs';
import type { Bilingual, ScenarioChoice } from '../shared/sabotage.js';

export interface SoundScenario extends ScenarioChoice {
  soundIds: string[];
  sabotageSoundIds: string[];
  easyModeBilingualWrongAnswers: string[];
  hardModeBilingualWrongAnswers: string[];
}
export interface SoundContent {
  scenarios: SoundScenario[];
  sounds: Record<string, { file: string; label: Bilingual }>;
  available: boolean;
}

// One editable string per wrong answer; the two labels still render separately.
export function guessingOptionName(option: string): Bilingual {
  const [en, lt] = option.split(' / ').map(part => part.trim());
  return { en, lt };
}

function validGuessingOptions(options: string[], target: Bilingual) {
  if (!Array.isArray(options) || options.length < 3 || options.some(option =>
    typeof option !== 'string' || option.split(' / ').length !== 2)) return false;
  const names = [target, ...options.map(guessingOptionName)];
  return (['en', 'lt'] as const).every(lang => names.every(name => name[lang]?.trim())
    && new Set(names.map(name => name[lang].trim().toLocaleLowerCase())).size === names.length);
}

export function loadSoundContent(): SoundContent {
  const { scenarios, sounds } = JSON.parse(readFileSync(new URL('./content/scenarios.json', import.meta.url), 'utf8')) as Omit<SoundContent, 'available'>;
  const audioDir = new URL('../../../../client/sound-sabotage/sounds/', import.meta.url);
  // Validate the mapped local files. A missing pack must not break other games.
  const available = scenarios.length >= 8 && scenarios.every(s =>
    validGuessingOptions(s.easyModeBilingualWrongAnswers, s.name)
    && validGuessingOptions(s.hardModeBilingualWrongAnswers, s.name)
    && Array.isArray(s.soundIds) && s.soundIds.length >= 4 && s.soundIds.length <= 12
    && Array.isArray(s.sabotageSoundIds) && s.sabotageSoundIds.length >= 3
    && s.soundIds.length + s.sabotageSoundIds.length >= 9
    && new Set([...s.soundIds, ...s.sabotageSoundIds]).size === s.soundIds.length + s.sabotageSoundIds.length
    && [...s.soundIds, ...s.sabotageSoundIds].every(id => {
      const file = sounds[id]?.file;
      return Boolean(file && /^[a-zA-Z0-9_-]+\.mp3$/.test(file) && existsSync(new URL(file, audioDir)));
    }));
  return { scenarios, sounds, available };
}
