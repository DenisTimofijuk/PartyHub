import { existsSync, readFileSync } from 'node:fs';
import type { Bilingual, ScenarioChoice } from '../shared/sabotage.js';

export interface SoundScenario extends ScenarioChoice {
  easyAlternatives: string[]; // IDs of contrasting playable locations
  hardAlternatives: (ScenarioChoice & { soundIds: string[] })[];
  soundIds: string[];
}
export interface SoundContent {
  scenarios: SoundScenario[];
  sounds: Record<string, { file: string; label: Bilingual }>;
  available: boolean;
}

// A hard round needs actual contrasting audio, not just different venue names.
export function distinctSounds(choice: { soundIds: string[] }, others: { soundIds: string[] }[]) {
  return choice.soundIds.filter(id => !others.some(other => other !== choice && other.soundIds.includes(id)));
}

export function hardAnswerSets(target: SoundScenario) {
  const pool = target.hardAlternatives;
  const sets: typeof pool[] = [];
  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) {
      for (let k = j + 1; k < pool.length; k++) {
        const alternatives = [pool[i], pool[j], pool[k]];
        const choices = [target, ...alternatives];
        // At least two distinctive cues for every answer, with a compact board.
        if (choices.every(choice => distinctSounds(choice, choices).length >= 2)
          && new Set(choices.flatMap(choice => choice.soundIds)).size <= 15) sets.push(alternatives);
      }
    }
  }
  return sets;
}

export function loadSoundContent(): SoundContent {
  const { scenarios, sounds } = JSON.parse(readFileSync(new URL('./content/scenarios.json', import.meta.url), 'utf8')) as Omit<SoundContent, 'available'>;
  const audioDir = new URL('../../../../client/sound-sabotage/sounds/', import.meta.url);
  // Validate the mapped local files. A missing pack must not break other games.
  const available = scenarios.length >= 8 && scenarios.every(s =>
    s.easyAlternatives.length >= 3
    && new Set(s.easyAlternatives).size === s.easyAlternatives.length
    && s.easyAlternatives.every(id => id !== s.id && scenarios.some(other => other.id === id
      && other.soundIds.every(sound => !s.soundIds.includes(sound))))
    && s.hardAlternatives.length >= 3 && new Set([s.id, ...s.hardAlternatives.map(a => a.id)]).size === s.hardAlternatives.length + 1
    && s.hardAlternatives.every(a => a.name.en && a.name.lt && a.soundIds.length >= 3
      && new Set(a.soundIds).size === a.soundIds.length
      && a.soundIds.some(id => s.soundIds.includes(id)))
    && hardAnswerSets(s).length >= 2
    && s.soundIds.length >= 4 && new Set([...s.soundIds, ...s.hardAlternatives.flatMap(a => a.soundIds)]).size >= 9
    && [...s.soundIds, ...s.hardAlternatives.flatMap(a => a.soundIds)].every(id => {
      const file = sounds[id]?.file;
      return Boolean(file && /^[a-zA-Z0-9_-]+\.mp3$/.test(file) && existsSync(new URL(file, audioDir)));
    }));
  return { scenarios, sounds, available };
}
