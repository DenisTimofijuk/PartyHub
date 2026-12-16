import { readFileSync } from 'node:fs';
import { DECK_YEAR_LABELS, MUSIC_DECKS, type DeckTrack, type MusicDeck } from '../shared/music-timeline.js';

const cache = new Map<string, { all: DeckTrack[]; essentials: DeckTrack[] }>();

// The checked-in CSV uses one record per line, including quoted commas and quotes.
function fields(line: string) {
  return Array.from(line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^",]*))(?=,|$)/g),
    match => match[1]?.replaceAll('""', '"') ?? match[2]);
}

export function musicDeck(name: string | null, tier: string | null): DeckTrack[] | null {
  if (!name || !Object.hasOwn(MUSIC_DECKS, name) || (tier !== 'essentials' && tier !== 'all')) return null;
  let deck = cache.get(name);
  if (!deck) {
    const file = new URL(`../../../data/music-timeline/${name as MusicDeck}.csv`, import.meta.url);
    const [header, ...lines] = readFileSync(file, 'utf8').trimEnd().split(/\r?\n/);
    const filmDeck = name === 'movie-songs';
    if (header !== 'title,artist,year,year_basis,tier,evidence' + (filmDeck ? ',film' : '')) throw new Error('Invalid music deck header');
    deck = { all: [], essentials: [] };
    for (const line of lines) {
      const row = fields(line);
      const [title, artist, year, basis, level, , film] = row;
      if (row.length !== (filmDeck ? 7 : 6) || !title || (!artist && !film)
        || !/^\d{4}$/.test(year) || !Object.hasOwn(DECK_YEAR_LABELS, basis)) throw new Error('Invalid music deck row');
      const track: DeckTrack = { title, artist, year: Number(year), yearBasis: basis as DeckTrack['yearBasis'], ...(film ? { film } : {}) };
      deck.all.push(track);
      if (level === 'essentials') deck.essentials.push(track);
    }
    cache.set(name, deck);
  }
  return deck[tier];
}
