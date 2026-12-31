import { readFileSync, readdirSync, statSync, realpathSync, createReadStream } from 'node:fs';
import { basename, join, resolve, sep } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { randomBytes } from 'node:crypto';
import type { TimelineSong } from '../shared/timeline.js';

export type Recording = { id: string; artist: string; title: string; year: number; audio: string; cover?: string };
export type TimelinePlaylist = { id: string; recordings: Recording[]; issue: string | null; total: number };
export type TimelineContent = { recordings: Recording[]; issue: string | null; playlists?: TimelinePlaylist[] };
// RFC-style CSV, including escaped quotes, CRLF and quoted newlines.
export function parseCSV(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cell = '', quoted = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (c === ',' && !quoted) { row.push(cell); cell = ''; }
    else if ((c === '\r' || c === '\n') && !quoted) {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); if (row.some(Boolean)) rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (quoted) throw new Error('Unclosed CSV quote');
  row.push(cell); if (row.some(Boolean)) rows.push(row);
  return rows;
}
function records(text: string) {
  const [header, ...rows] = parseCSV(text);
  if (!header || !['id','artist','title','release_year','audio_file','cover_file'].every(key => header.includes(key))) throw new Error('Invalid playlist CSV');
  return rows.map(row => Object.fromEntries(header.map((key, i) => [key, row[i] ?? ''])));
}
function localFile(directory: string, name: string, extension: RegExp): string | undefined {
  if (!name || name !== basename(name) || /[\\/\x00]/.test(name) || !extension.test(name)) return;
  try {
    const file = realpathSync(join(directory, name));
    if (file.startsWith(realpathSync(directory) + sep) && statSync(file).isFile() && statSync(file).size > 0) return file;
  } catch { /* Missing files are excluded, not served. */ }
}
export function loadTimelineContent(root = process.env.PARTYHUB_MUSIC_DIR ?? resolve('local-assets/music-timeline')): TimelineContent {
  const playlists: TimelinePlaylist[] = [];
  const ids = new Set<string>();
  try {
    const catalogueDir = new URL('./content/', import.meta.url);
    const bundled = new Set(readdirSync(catalogueDir).filter(name => /^\d{3}-[a-z0-9-]+\.csv$/.test(name)).sort().map(file => file.slice(0,-4)));
    const discovered = new Set<string>();
    // The host's mounted music root is optional; only direct, named playlist folders are discovered.
    try {
      for (const entry of readdirSync(root, { withFileTypes: true })) {
        if (entry.isDirectory() && /^[\p{L}\p{N}][\p{L}\p{N} _-]{0,79}$/u.test(entry.name) && !bundled.has(entry.name)
          && localFile(join(root, entry.name), entry.name + '.csv', /\.csv$/i)) discovered.add(entry.name);
      }
    } catch { /* Missing/unreadable local root: bundled catalogues still load. */ }
    for (const id of [...bundled, ...[...discovered].sort()]) {
      const file = id + '.csv';
      const directory = join(root, id);
      const recordings: Recording[] = []; const files = new Set<string>(), songs = new Set<string>();
      let invalid = 0, missing = 0, duplicates = 0;
      let total = 0;
      try {
        const localCSV = localFile(directory, file, /\.csv$/i);
        const isBundled = bundled.has(id);
        const canonical = records(readFileSync(isBundled ? new URL(file, catalogueDir) : localCSV!, 'utf8'));
        total = canonical.length;
        // For bundled decks the supplied CSV overrides only filenames, never answer metadata.
        // For a new local deck its own CSV is the catalogue.
        let local = new Map<string, Record<string,string>>();
        if (isBundled && localCSV) local = new Map(records(readFileSync(localCSV, 'utf8')).map(row => [row.id, row]));
        for (const row of canonical) {
          const year = Number(row.release_year), key = (row.artist + '\0' + row.title).toLowerCase();
          if (!/^[\w-]+$/.test(row.id) || !row.artist || !row.title || !Number.isInteger(year) || year < 1900 || year > 2100) { invalid++; continue; }
          const overrideName = local.get(row.id)?.audio_file;
          const audio = localFile(directory, overrideName ?? row.audio_file, /\.mp3$/i)
            ?? (overrideName === undefined ? localFile(directory, row.id + '.mp3', /\.mp3$/i) : undefined);
          if (!audio) { missing++; continue; }
          if (ids.has(row.id) || files.has(audio) || songs.has(key)) { duplicates++; continue; }
          const cover = localFile(directory, local.get(row.id)?.cover_file ?? row.cover_file, /\.(jpg|jpeg|webp|png)$/i);
          ids.add(row.id); files.add(audio); songs.add(key);
          recordings.push({ id: row.id, artist: row.artist, title: row.title, year, audio, cover });
        }
        const issue = missing || invalid || duplicates ? `Trūksta / Missing: ${missing} · Netinkamos / Invalid: ${invalid + duplicates}` : null;
        playlists.push({ id, recordings, issue, total: canonical.length });
      } catch {
        playlists.push({ id, recordings: [], issue: 'Nepavyko nuskaityti grojaraščio / Invalid playlist CSV', total });
      }
    }
  } catch { return { recordings: [], issue: 'Nepavyko nuskaityti grojaraščio / Invalid playlist CSV' }; }
  // Keep the international catalogue as the default.
  const selected = playlists.find(p => p.id === '001-classic-pop-rock');
  return { recordings: selected?.recordings ?? [], issue: selected?.issue ?? (selected ? null : 'Nėra grojaraščio / Missing playlist'), playlists };
}
// Per-room callers own and revoke opaque media grants. Never expose a filesystem path.
export function createTimelineMedia() {
  const grants = new Map<string, { file: string; type: string }>();
  function grant(file: string, type: string) {
    const key = randomBytes(24).toString('hex');
    grants.set(key, { file, type });
    return '/music-timeline/media/' + key;
  }
  function revoke(url: string | undefined) { if (url) grants.delete(url.split('/').pop()!); }
  function serve(path: string, req: IncomingMessage, res: ServerResponse) {
    const match = /^\/music-timeline\/media\/([a-f0-9]{48})$/.exec(path);
    if (!match) return false;
    const asset = grants.get(match[1]);
    if (!asset) { res.writeHead(404); res.end(); return true; }
    try {
      const size = statSync(asset.file).size;
      let start = 0, end = size - 1;
      const range = req.headers.range;
      if (range) {
        const bounds = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (bounds && (bounds[1] || bounds[2])) {
          start = bounds[1] ? Number(bounds[1]) : Math.max(0, size - Number(bounds[2]));
          end = bounds[1] && bounds[2] ? Math.min(size - 1, Number(bounds[2])) : size - 1;
        } else start = size;
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= size || end < start) {
          res.writeHead(416, { 'Content-Range': `bytes */${size}` }); res.end(); return true;
        }
      }
      res.writeHead(range ? 206 : 200, { 'Content-Type': asset.type, 'Content-Length': end - start + 1,
        'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
        ...(range ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}) });
      if (req.method === 'HEAD') res.end();
      else {
        const stream = createReadStream(asset.file, { start, end });
        stream.on('error', () => res.destroy()); res.on('close', () => stream.destroy()); stream.pipe(res);
      }
    } catch { res.writeHead(404); res.end(); }
    return true;
  }
  function reveal(recording: Recording): TimelineSong {
    const ext = recording.cover?.split('.').pop()?.toLowerCase();
    const cover = recording.cover ? grant(recording.cover, ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg') : undefined;
    return { id: recording.id, artist: recording.artist, title: recording.title, year: recording.year, cover };
  }
  return { serve, grant, revoke, reveal };
}
