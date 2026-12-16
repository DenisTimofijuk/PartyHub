import { createHash, randomInt } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PICTURE_CARD_COUNT } from '../shared/codenames-pictures.js';

const MAX_IMAGE_BYTES = 128 * 1024;
const MAX_INVENTORY_BYTES = 1024 * 1024;
const MAX_PICTURES = 1000;

function readLocalFile(file: string, maxBytes: number) {
  try {
    const stat = statSync(file);
    if (stat.isFile() && stat.size <= maxBytes) return readFileSync(file);
  } catch { /* Optional local files may be absent or unreadable. */ }
}

export function loadPicturesDeck(directory: string) {
  // Treat the inventory as the allowlist. Cache verified bytes so a round cannot lose
  // its artwork mid-game if the operator edits local files before restarting.
  const assets = new Map<string, Buffer>();
  let rows: unknown;
  const inventory = readLocalFile(join(directory, 'inventory.json'), MAX_INVENTORY_BYTES);
  if (inventory) {
    try {
      const parsed = JSON.parse(inventory.toString());
      if (parsed?.version === 1) rows = parsed.pictures;
    } catch { /* An invalid inventory leaves the game in placeholder mode. */ }
  }
  if (Array.isArray(rows) && rows.length <= MAX_PICTURES) {
    for (const row of rows) {
      const id: unknown = row?.id;
      const hash: unknown = row?.sha256;
      if (typeof id !== 'string' || typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)
        || id !== `p-${hash.slice(0, 24)}` || assets.has(id)) continue;
      const bytes = readLocalFile(join(directory, `${id}.webp`), MAX_IMAGE_BYTES);
      if (!bytes || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP'
        || createHash('sha256').update(bytes).digest('hex') !== hash) continue;
      assets.set(id, bytes);
    }
  }

  return {
    count: assets.size,
    get: (id: string) => assets.get(id),
    draw(): string[] | null {
      if (assets.size < PICTURE_CARD_COUNT) return null;
      const cards = [...assets.keys()];
      // Partial Fisher–Yates: sample without replacement, separately from the private key.
      for (let i = 0; i < PICTURE_CARD_COUNT; i++) {
        const j = randomInt(i, cards.length);
        [cards[i], cards[j]] = [cards[j], cards[i]];
      }
      return cards.slice(0, PICTURE_CARD_COUNT);
    },
  };
}

export type PicturesDeck = ReturnType<typeof loadPicturesDeck>;
