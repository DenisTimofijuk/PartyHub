import { createHash, randomInt } from 'node:crypto';
import { readdirSync, readFileSync, statSync, type Dirent } from 'node:fs';
import { extname, join } from 'node:path';
import { PICTURE_CARD_COUNT } from '../shared/codenames-pictures.js';

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_DECK_BYTES = 64 * 1024 * 1024;
const MAX_PICTURES = 1000;
const pngSignature = Buffer.from('89504e470d0a1a0a', 'hex');

function pictureType(extension: string, bytes: Buffer) {
  if ((extension === '.jpg' || extension === '.jpeg') && bytes.length >= 5
    && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (extension === '.png' && bytes.length >= 24
    && bytes.subarray(0, 8).equals(pngSignature) && bytes.toString('ascii', 12, 16) === 'IHDR') return 'image/png';
  if (extension === '.webp' && bytes.length >= 20
    && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
}

export function loadPicturesDeck(directory: string) {
  // Cache a bounded, content-addressed deck so files changed on disk cannot break an active round.
  const assets = new Map<string, { bytes: Buffer; type: string }>();
  let total = 0;
  let entries: Dirent[];
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch {
    entries = []; // A local deck is optional.
  }
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (assets.size >= MAX_PICTURES) break;
    const extension = extname(entry.name).toLowerCase();
    if (!entry.isFile() || !['.jpg', '.jpeg', '.png', '.webp'].includes(extension)) continue;
    const file = join(directory, entry.name);
    try {
      if (statSync(file).size > MAX_IMAGE_BYTES) continue;
      const bytes = readFileSync(file);
      if (bytes.length > MAX_IMAGE_BYTES || total + bytes.length > MAX_DECK_BYTES) continue;
      const type = pictureType(extension, bytes);
      if (!type) continue;
      const hash = createHash('sha256').update(bytes).digest('hex');
      const id = `p-${hash}`;
      if (assets.has(id)) continue;
      assets.set(id, { bytes, type });
      total += bytes.length;
    } catch { /* Missing or unreadable files are not dealt. */ }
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
