import { attachTimelineRoom, type TimelineOptions } from '../games/music-timeline/server/timeline-room.js';
import { createTimelineMedia, loadTimelineContent } from '../games/music-timeline/server/timeline-content.js';
import { attachSoundRoom, type SoundTestOptions } from '../games/sound-sabotage/server/sound-room.js';
import { loadSoundContent } from '../games/sound-sabotage/server/sound-content.js';
import { attachLanternRoom, type LanternTestOptions } from '../games/clue-lantern/server/lantern-room.js';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createPicturesAssets } from '../games/codenames-pictures/server/pictures-assets.js';
import { attachPicturesSetup } from '../games/codenames-pictures/server/pictures-setup.js';
import { attachRaceSession } from '../games/micro-racing/server/race-session.js';
import { attachSketchRounds, type SketchDurations } from '../games/split-sketch/server/sketch-rounds.js';
import { loadSketchTargets } from '../games/split-sketch/server/sketch-content.js';
import { Server } from 'socket.io';
import type { SocketData } from './lobby.js';
import { createRooms } from './rooms.js';
import { ROOM_GAMES, roomGames, readDirectoryPath, readRoomPath, type ClientEvents, type ServerEvents } from '../shared/lobby.js';
import { isPhoneOrigin } from '../shared/join-origin.js';

const clientDir = new URL('../../client/', import.meta.url);
const assetTypes: Record<string, string> = {
  gif: 'image/gif', mp3: 'audio/mpeg',
  js: 'text/javascript', css: 'text/css', webp: 'image/webp', svg: 'image/svg+xml', woff: 'font/woff',
};

export function createApp(
  joinOrigin = process.env.PARTYHUB_JOIN_ORIGIN,
  hostAbsentMs?: number,
  rulebookFile?: URL,
  picturesDirectory?: string,
  sketchDurations?: SketchDurations,
  lanternOptions?: LanternTestOptions,
  soundOptions?: SoundTestOptions,
  timelineOptions?: TimelineOptions,
) {
  const timelineContent = timelineOptions?.content ?? loadTimelineContent();
  const timelineMedia = createTimelineMedia();
  const sketchTargets = loadSketchTargets();
  const soundContent = loadSoundContent();
  const pictures = createPicturesAssets(rulebookFile, picturesDirectory);
  if (joinOrigin && !isPhoneOrigin(joinOrigin)) {
    throw new Error('PARTYHUB_JOIN_ORIGIN must be an HTTP(S) origin reachable by phones (no path or localhost).');
  }
  const override = joinOrigin ? new URL(joinOrigin).origin : null;
  const allowedOrigin = (origin: string | undefined, host: string | undefined) => origin === undefined
    || origin === override || origin === `http://${host}` || origin === `https://${host}`;
  const server = createServer(async (req, res) => {
    const path = req.url?.split('?')[0];
    const send = (status: number, type: string, body: string | Buffer) => {
      res.writeHead(status, {
        'Content-Type': type,
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    const game = roomGames.find(candidate => path === ROOM_GAMES[candidate].api);
    if (game) {
      res.setHeader('Cache-Control', 'no-store');
      if (req.method === 'GET') return send(200, 'application/json', JSON.stringify(rooms.list(game)));
      if (req.method === 'POST') {
        if (!allowedOrigin(req.headers.origin, req.headers.host)) return send(403, 'text/plain', 'Forbidden');
        const room = rooms.create(game);
        return room ? send(201, 'application/json', JSON.stringify(room))
          : send(503, 'text/plain', 'Too many active rooms. End one before creating another.');
      }
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'text/plain', 'Method not allowed');
    if (path?.startsWith(ROOM_GAMES['codenames-pictures'].path + '/') && await pictures.serve(path, res, send)) return;
    if (path && timelineMedia.serve(path, req, res)) return;
    if (path === '/config.json') {
      res.setHeader('Cache-Control', 'no-store');
      return send(200, 'application/json', JSON.stringify({ joinOrigin: override }));
    }
    const page = path === '/' || Boolean(readDirectoryPath(path) || (path && readRoomPath(path)));
    const asset = path?.match(/^\/assets\/[\w-]+\.(js|css|webp)$/)
      ?? path?.match(/^\/game-covers\/[a-z0-9-]+\.(webp)$/)
      ?? path?.match(/^\/game-library\/[a-z0-9-]+\.(svg|woff|webp)$/)
      ?? path?.match(/^\/clue-lantern\/lantern-stars\.(webp|gif)$/)
      ?? path?.match(/^\/sound-sabotage\/sounds\/[a-zA-Z0-9_-]+\.(mp3)$/)
      ?? path?.match(/^\/sound-sabotage\/music\/thinking-and-tinkering\.(mp3)$/);
    if (!page && !asset) return send(404, 'text/plain', 'Not found');
    try {
      const body = await readFile(new URL(page ? 'index.html' : path!.slice(1), clientDir));
      send(200, page ? 'text/html; charset=utf-8' : assetTypes[asset![1]], body);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return send(404, 'text/plain', 'Not found');
      send(500, 'text/plain', 'Could not serve the application');
    }
  });
  const io = new Server<ClientEvents, ServerEvents, never, SocketData>(server, {
    serveClient: false,
    // Party games have turns as short as 30 seconds; detect silent LAN loss sooner.
    pingInterval: 5_000,
    pingTimeout: 10_000,
    // A completed Split Sketch drawing can contain up to 1,000 point pairs.
    maxHttpBufferSize: 16 * 1024,
    // Honor the browser's same-origin boundary, including WebSocket upgrades.
    allowRequest: (req, done) => done(null, allowedOrigin(req.headers.origin, req.headers.host)),
  });
  const rooms = createRooms(io, {
    'music-timeline': (watchers, roster, remove) => attachTimelineRoom(io, watchers, roster, timelineContent, timelineMedia, remove, timelineOptions),
    'micro-racing': (watchers, roster) => attachRaceSession(io, watchers, roster),
    'codenames-pictures': watchers => attachPicturesSetup(io, watchers, pictures.deck),
    'split-sketch': (watchers, roster) => attachSketchRounds(io, watchers, roster, sketchTargets, sketchDurations),
    'sound-sabotage': (watchers, roster) => attachSoundRoom(io, watchers, roster, soundContent, soundOptions),
    'clue-lantern': (watchers, roster) => attachLanternRoom(io, watchers, roster, lanternOptions),
  }, hostAbsentMs);
  return { server, io };
}
