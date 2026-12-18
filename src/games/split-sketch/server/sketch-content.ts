import { readdirSync, readFileSync } from 'node:fs';
import type { Bounds, Point } from '../shared/sketch.js';

type Part = {
  id: string;
  weight: number;
  label: string;
  labelLt: string;
  bounds: Bounds;
  anchors: Point[];
};
type TargetMetadata = { name: string; nameLt: string; acceptedAnswers: string[]; acceptedAnswersLt?: string[]; parts: Part[] };

export const normalizeSketchAnswer = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase().replace(/\s+/g, ' ');

// These authored SVGs use one top-level group per part and path outlines only.
// Read that small subset, not arbitrary SVG markup or player-provided artwork.
export function loadSketchTargets() {
  const directory = new URL('./content/', import.meta.url);
  const ids = readdirSync(directory).filter(file => file.endsWith('.json')).sort().map(file => file.slice(0, -5));
  return ids.map(id => {
    const read = (extension: string) => readFileSync(new URL(`${id}.${extension}`, directory), 'utf8');
    const { name, nameLt, acceptedAnswers, acceptedAnswersLt = [], parts } = JSON.parse(read('json')) as TargetMetadata;
    const groups = new Map([...read('svg').matchAll(/<g id="([^"]+)">([\s\S]*?)<\/g>/g)].map(([, group, markup]) =>
      [group, [...markup.matchAll(/<path d="([^"]+)"\s*\/>/g)].map(match => match[1])]));
    return {
      name,
      nameLt,
      answers: new Set([name, nameLt, ...acceptedAnswers, ...acceptedAnswersLt].map(normalizeSketchAnswer)),
      parts: parts.map(({ id: partId, label, labelLt, weight, bounds, anchors }) => {
        const paths = groups.get(partId);
        if (!paths?.length) throw new Error(`Missing sketch paths: ${id}/${partId}`);
        return { id: partId, label, labelLt, weight, bounds, anchors, paths };
      }),
    };
  });
}
