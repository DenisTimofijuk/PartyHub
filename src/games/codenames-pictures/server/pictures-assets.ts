import { readFile } from 'node:fs/promises';
import type { ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import { loadPicturesDeck } from './pictures-deck.js';

const localPictures = fileURLToPath(new URL('../../../../../local-assets/codenames-pictures/cards/', import.meta.url));
const localRulebook = new URL('../../../../../local-rules/codenames-pictures-rules-en.pdf', import.meta.url);
// The legacy publisher URL redirects to the word game; use the original Red/Blue edition mirror in #36.
const originalRulebook = 'https://boardgamechamps.com/wp-content/uploads/2025/02/codenames-pictures-rules-en.pdf';

export function createPicturesAssets(
  rulebookFile = localRulebook,
  directory = process.env.PARTYHUB_PICTURES_DIR || localPictures,
) {
  const deck = loadPicturesDeck(directory);

  async function serve(path: string, res: ServerResponse, send: (status: number, type: string, body: string | Buffer) => void) {
    const picture = path.match(/^\/codenames-pictures\/art\/(p-[a-f0-9]{64})$/);
    if (picture) {
      const asset = deck.get(picture[1]);
      if (!asset) {
        send(404, 'text/plain', 'Picture not found');
        return true;
      }
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Content-Length', asset.bytes.length);
      send(200, asset.type, asset.bytes);
      return true;
    }
    if (path === '/codenames-pictures/rulebook.pdf') {
      res.setHeader('Cache-Control', 'no-store');
      // Serve only the fixed operator-supplied file, never a path from the request.
      const pdf = await readFile(rulebookFile).catch(() => undefined);
      if (pdf?.subarray(0, 5).toString() === '%PDF-') {
        res.setHeader('Content-Length', pdf.length);
        res.setHeader('Content-Disposition', 'inline; filename="codenames-pictures-rules-en.pdf"');
        send(200, 'application/pdf', pdf);
        return true;
      }
      res.setHeader('Location', originalRulebook);
      send(302, 'text/plain', 'Opening the original rulebook.');
      return true;
    }
    return false;
  }

  return { deck, serve };
}
