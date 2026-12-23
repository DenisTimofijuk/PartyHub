import { existsSync, readFileSync } from 'node:fs';
import type { Bilingual, ScenarioChoice } from '../shared/sabotage.js';

export interface SoundScenario extends ScenarioChoice {
  alternatives: (ScenarioChoice & { soundIds: string[] })[];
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
    s.alternatives.length >= 3 && new Set([s.id, ...s.alternatives.map(a => a.id)]).size === s.alternatives.length + 1
    && s.alternatives.every(a => a.name.en && a.name.lt && a.soundIds.length >= 2)
    && s.soundIds.length >= 4 && new Set([...s.soundIds, ...s.alternatives.flatMap(a => a.soundIds)]).size >= 9
    && [...s.soundIds, ...s.alternatives.flatMap(a => a.soundIds)].every(id => {
      const file = sounds[id]?.file;
      return Boolean(file && /^[a-zA-Z0-9_-]+\.mp3$/.test(file) && existsSync(new URL(file, audioDir)));
    }));
  return { scenarios, sounds, available };
}
