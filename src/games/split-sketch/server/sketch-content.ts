import { readFileSync } from 'node:fs';
import type { Bounds, Point } from '../shared/sketch.js';

type Part = {
  id: string;
  weight: number;
  instruction: string;
  bounds: Bounds;
  anchors: Point[];
};
type TargetMetadata = { name: string; parts: Part[] };

// These authored SVGs use one top-level group per part and path outlines only.
// Read that small subset, not arbitrary SVG markup or player-provided artwork.
export function loadSketchTargets() {
  return ['horse', 'elephant'].map(id => {
    const read = (extension: string) => readFileSync(new URL(`./content/${id}.${extension}`, import.meta.url), 'utf8');
    const { name, parts } = JSON.parse(read('json')) as TargetMetadata;
    const groups = new Map([...read('svg').matchAll(/<g id="([^"]+)">([\s\S]*?)<\/g>/g)].map(([, group, markup]) =>
      [group, [...markup.matchAll(/<path d="([^"]+)"\s*\/>/g)].map(match => match[1])]));
    return {
      name,
      parts: parts.map(part => {
        const paths = groups.get(part.id);
        if (!paths?.length) throw new Error(`Missing sketch paths: ${id}/${part.id}`);
        return { ...part, paths };
      }),
    };
  });
}
