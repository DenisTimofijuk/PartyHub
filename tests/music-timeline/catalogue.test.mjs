import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { parseCSV } from '../../dist/server/games/music-timeline/server/timeline-content.js';

const read = name => {
  const [header, ...rows] = parseCSV(readFileSync(new URL(`../../data/music-timeline/playlists/${name}.csv`, import.meta.url), 'utf8'));
  return rows.map(row => Object.fromEntries(header.map((key, index) => [key, row[index]])));
};

test('expanded catalogues have stable IDs, source references and balanced international years', () => {
  const international = read('001-classic-pop-rock'), lithuanian = read('002-lithuanian-hits');
  assert.equal(international.length, 770); assert.equal(lithuanian.length, 200);
  for (let year = 1950; year <= 2026; year++) assert.equal(international.filter(row => Number(row.release_year) === year).length, 10, String(year));
  const all = [...international, ...lithuanian];
  assert.equal(new Set(all.map(row => row.id)).size, all.length);
  for (const [prefix, rows] of [['mt001', international], ['mt002', lithuanian]]) {
    assert.equal(new Set(rows.map(row => `${row.artist}\0${row.title}`.toLowerCase())).size, rows.length);
    rows.forEach((row, i) => {
      assert.equal(row.id, `${prefix}-${String(i + 1).padStart(3, '0')}`);
      assert.match(row.audio_file, /^[^/\\]+\.mp3$/i);
      assert.match(row.cover_file, /^[^/\\]+\.jpg$/i);
      assert.match(row.year_reference, /^https:\/\//); assert.match(row.popularity_reference, /^https:\/\//);
      assert.ok(row.cover_reference || row.recording_notes.includes('REVIEW') || row.recording_notes.includes('No matching cover'));
    });
  }
});
