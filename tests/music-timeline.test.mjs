import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../dist/server/server/app.js';
import { createMusicDiscovery } from '../dist/server/server/music-timeline.js';
import { MUSIC_API, MUSIC_PATH } from '../dist/server/shared/music-timeline.js';

const key = 'fixture-not-a-real-key';
const track = (id, fields = {}) => ({ id, snippet: { title: '<b>Music video</b>' },
  status: { privacyStatus: 'public', embeddable: true }, ...fields });
const result = videoId => ({ id: { videoId } });

test('discovery maps themes, propagates pagination and batches playable details in search order', async () => {
  const calls = [];
  const discover = createMusicDiscovery(key, async (url, init) => {
    calls.push(url);
    assert.equal(url.origin, 'https://youtube.googleapis.com');
    assert.equal(url.searchParams.has('key'), false);
    assert.equal(init.headers['x-goog-api-key'], key);
    assert.equal(init.redirect, 'error');
    return Response.json(calls.length === 1 ? {
      items: ['alpha000001', 'beta0000002', 'gamma000003', 'delta000004', 'alpha000001', 'invalid']
        .map(result),
      nextPageToken: 'next_123',
    } : {
      items: [
        track('beta0000002', { statistics: { viewCount: '42' } }),
        track('delta000004', { status: { embeddable: false, privacyStatus: 'public' } }),
        track('alpha000001', { topicDetails: { topicCategories: ['https://en.wikipedia.org/wiki/Music'] } }),
        track('gamma000003', { contentDetails: { regionRestriction: { allowed: ['GB'] } } }),
      ],
    });
  });
  const reply = await discover('metal', 'previous-1');
  assert.equal(reply.status, 200);
  assert.equal(reply.body.nextPageToken, 'next_123');
  assert.deepEqual(reply.body.videos.map(video => video.id), ['alpha000001', 'beta0000002']);
  assert.equal(reply.body.videos[1].statistics.viewCount, '42');
  assert.equal(reply.body.videos[0].snippet.title, '<b>Music video</b>');
  assert.equal(JSON.stringify(reply).includes(key), false);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].pathname, '/youtube/v3/search');
  for (const [param, value] of Object.entries({ type: 'video', videoCategoryId: '10', videoEmbeddable: 'true',
    videoSyndicated: 'true', regionCode: 'LT', maxResults: '25', order: 'relevance',
    q: 'metal official music video', topicId: '/m/06by7', pageToken: 'previous-1' })) {
    assert.equal(calls[0].searchParams.get(param), value);
  }
  assert.equal(calls[1].pathname, '/youtube/v3/videos');
  assert.equal(calls[1].searchParams.get('id'), 'alpha000001,beta0000002,gamma000003,delta000004');
  assert.equal(calls[1].searchParams.get('part'), 'snippet,contentDetails,statistics,status,topicDetails');
});

test('missing configuration and bad input do not spend YouTube quota', async () => {
  let calls = 0;
  const discover = createMusicDiscovery('', async () => { calls++; throw Error('unexpected fetch'); });
  assert.equal((await discover('__proto__', null)).status, 400);
  assert.equal((await discover('all', 'bad/token')).status, 400);
  const missing = await discover('all', null);
  assert.equal(missing.status, 503);
  assert.match(missing.body.error, /PARTYHUB_YOUTUBE_API_KEY/);
  assert.equal(calls, 0);
});

test('quota, credential and network failures return actionable messages without upstream secrets', async () => {
  let reason = 'quotaExceeded';
  const discover = createMusicDiscovery(key, async () => {
    if (!reason) throw new Error(key);
    return Response.json({ error: { errors: [{ reason }], message: key } }, { status: 403 });
  });
  const quota = await discover('rock', null);
  assert.equal(quota.status, 429);
  assert.match(quota.body.error, /quota/);
  reason = 'accessNotConfigured';
  const credentials = await discover('pop', null);
  assert.equal(credentials.status, 503);
  assert.match(credentials.body.error, /credentials/);
  reason = '';
  const network = await discover('hiphop', null);
  assert.equal(network.status, 502);
  assert.match(network.body.error, /internet access/);
  assert.equal(JSON.stringify([quota, credentials, network]).includes(key), false);
});

test('empty pages skip videos.list, repeated page tokens stop, and overlapping or excess searches are limited', async () => {
  let calls = 0;
  const discover = createMusicDiscovery(key, async () => {
    calls++;
    return Response.json({ items: [], nextPageToken: 'repeat' });
  });
  const first = discover('electronic', 'repeat');
  const overlap = await discover('all', null);
  assert.equal(overlap.status, 429);
  const empty = await first;
  assert.deepEqual(empty.body.videos, []);
  assert.equal(empty.body.nextPageToken, null);
  for (let i = 0; i < 9; i++) assert.equal((await discover('all', null)).status, 200);
  assert.equal((await discover('all', null)).status, 429);
  assert.equal(calls, 10);
});

test('serves the experiment and leaves racing routes and room creation working without a YouTube key', async t => {
  const { server, io } = createApp(undefined, undefined, createMusicDiscovery(''));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => io.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const path of ['/', MUSIC_PATH, '/micro-racing', '/micro-racing/join']) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /id="app"/);
  }
  const missing = await fetch(`${base}${MUSIC_API}?theme=all`);
  assert.equal(missing.status, 503);
  assert.equal(missing.headers.get('cache-control'), 'no-store');
  assert.match((await missing.json()).error, /PARTYHUB_YOUTUBE_API_KEY/);
  assert.equal((await fetch(`${base}${MUSIC_API}?theme=all`, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
  const room = await fetch(base + '/api/racing-rooms', { method: 'POST' });
  assert.equal(room.status, 201);
  const { id } = await room.json();
  assert.equal((await fetch(`${base}/micro-racing/${id}/join`)).status, 200);
});
