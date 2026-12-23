import { existsSync, readFileSync } from 'node:fs';
import type { Bilingual, ScenarioChoice } from '../shared/sabotage.js';

export interface SoundScenario extends ScenarioChoice {
  relatedScenarioId: string;
  soundIds: string[];
}
export interface SoundContent {
  scenarios: SoundScenario[];
  sounds: Record<string, { file: string; label: Bilingual }>;
  available: boolean;
}

export function loadSoundContent(): SoundContent {
  const { scenarios, sounds } = JSON.parse(readFileSync(new URL('./content/scenarios.json', import.meta.url), 'utf8')) as Omit<SoundContent, 'available'>;
  const audioDir = new URL('../../../../client/sound-sabotage/sounds/', import.meta.url);
  // Validate the mapped local files. A missing pack must not break other games.
  const available = scenarios.length >= 8 && scenarios.every(s =>
    scenarios.some(other => other.id === s.relatedScenarioId && other.id !== s.id)
    && s.soundIds.length >= 4 && s.soundIds.every(id => {
      const file = sounds[id]?.file;
      return Boolean(file && /^[a-zA-Z0-9_-]+\.mp3$/.test(file) && existsSync(new URL(file, audioDir)));
    }));
  return { scenarios, sounds, available };
}
