import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../dist/server/server/app.js';
import { musicDeck } from '../dist/server/server/music-decks.js';
import { createMusicDiscovery } from '../dist/server/server/music-timeline.js';
import { MUSIC_API, MUSIC_DECKS, MUSIC_DECKS_API } from '../dist/server/shared/music-timeline.js';

test('loads both tiers of all five shipped decks, including a quoted title and the film year', () => {
  for (const name of Object.keys(MUSIC_DECKS)) {
    assert.equal(musicDeck(name, 'all').length, 500);
    assert.ok(musicDeck(name, 'essentials').length >= 30);
  }
  assert.equal(musicDeck('__proto__', 'all'), null);
  const toyStory = musicDeck('movie-songs', 'essentials').find(song => song.film === 'Toy Story 5');
  assert.deepEqual(toyStory, { title: 'I Knew It, I Knew You', artist: 'Taylor Swift', year: 2026,
    yearBasis: 'film_year', film: 'Toy Story 5' });
});

test('drawn recording resolves against title and artist rather than generic genre or unrelated uploads', async () => {
  const calls = [];
  const track = { title: "Sweet Child o’ Mine", artist: "Guns N’ Roses", year: 1987, yearBasis: 'recording_or_release_year' };
  const discover = createMusicDiscovery('fake-key', async url => {
    calls.push(url);
    const candidates = [
      ['video000001', "Guns N' Roses - Sweet Child O' Mine (Live)", 'Guns N’ Roses'],
      ['video000002', "Sweet Child O' Mine", 'Other Performer'],
      ['video000003', "Guns N' Roses - November Rain", 'Guns N’ Roses'],
      ['video000004', "Sweet Child O' Mine", "Guns N' Roses - Topic"],
      ['video000005', "Guns N' Roses - Sweet Child O' Mine (Official Video)", "Guns N' Roses"],
      ['video000006', "Sweet Child O' Mine", "Guns N' Roses"],
    ];
    return Response.json({ nextPageToken: 'ignore', items: url.pathname.endsWith('/search')
      ? candidates.map(([videoId]) => ({ id: { videoId } }))
      : candidates.map(([id, title, channelTitle]) => ({ id, snippet: { title, channelTitle },
        status: { privacyStatus: 'public', embeddable: id !== 'video000006' } })) });
  });
  const result = await discover(null, null, track);
  assert.equal(result.status, 200);
  assert.equal(result.body.nextPageToken, null);
  assert.deepEqual(result.body.videos.map(video => video.id), ['video000004', 'video000005']);
  assert.deepEqual(calls.map(url => url.pathname), ['/youtube/v3/search', '/youtube/v3/videos']);
  assert.equal(calls[0].searchParams.get('q'), `${track.title} ${track.artist}`);
  assert.equal(calls[0].searchParams.get('regionCode'), 'LT');
  assert.equal(calls[0].searchParams.has('topicId'), false);
  assert.equal(calls[0].searchParams.get('maxResults'), '12');
});

test('deck endpoints validate input before lookup and preserve the picked song when discovery is unavailable', async t => {
  let picks = 0;
  const { server, io } = createApp(undefined, undefined, async (theme, page, track) => {
    assert.equal(theme, null);
    assert.equal(page, null);
    assert.equal(track.title, musicDeck('rock', 'essentials')[0].title);
    picks++;
    return { status: 503, body: { error: 'Set PARTYHUB_YOUTUBE_API_KEY.' } };
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => io.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const count = await fetch(`${base}${MUSIC_DECKS_API}?deck=rock&tier=all`);
  assert.deepEqual(await count.json(), { count: 500 });
  for (const query of ['deck=rock&tier=essentials&entry=999', 'deck=../pop&tier=all&entry=0',
    'deck=rock&tier=unknown&entry=0']) {
    assert.equal((await fetch(`${base}${MUSIC_API}?${query}`)).status, 400);
  }
  assert.equal(picks, 0);
  const response = await fetch(`${base}${MUSIC_API}?deck=rock&tier=essentials&entry=0`);
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), {
    error: 'Set PARTYHUB_YOUTUBE_API_KEY.', track: musicDeck('rock', 'essentials')[0],
  });
  assert.equal(picks, 1);
});
