import { MUSIC_API, MUSIC_THEMES, VIDEO_ID, type MusicPage, type MusicVideo } from '../shared/music-timeline.js';

import { mountYouTubePlayer, type PlaybackReport } from './youtube-player.js';

const MAX_PAGES = 5;
const MAX_ATTEMPTS = 3;
const MAX_REPORTS = 30;
const unavailable = 'Unavailable';

function durationLabel(value?: string) {
  const match = value?.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!match) return unavailable;
  const hours = Number(match[1] ?? 0) * 24 + Number(match[2] ?? 0);
  const minutes = Number(match[3] ?? 0);
  const seconds = (match[4] ?? '0').padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`;
}

export function mountMusicTimeline(app: HTMLElement) {
  document.title = 'Music Timeline · PartyHub';
  app.innerHTML = `
    <a class="back" href="/">← All games</a>
    <p class="eyebrow">Host experiment · YouTube</p>
    <h1>Music Timeline</h1>
    <p class="lead">Try a theme, inspect one result at a time and see what actually plays.</p>
    <section class="panel music-search" aria-label="Music discovery">
      <div class="music-actions">
        <label for="music-theme">Theme</label>
        <select id="music-theme">${Object.entries(MUSIC_THEMES).map(([id, label]) =>
          `<option value="${id}">${label}</option>`).join('')}</select>
        <button id="music-next" type="button">Fetch next song</button>
        <button id="music-reset" class="music-secondary" type="button" disabled>Reset search</button>
      </div>
      <p id="music-status" class="status" role="status">Choose a theme and fetch a song. Results are ranked by relevance, not random or genre-verified.</p>
      <details id="music-filters" hidden><summary>Effective YouTube search filters</summary><pre></pre></details>
    </section>
    <article id="music-result" class="panel music-result" aria-label="Current video" hidden></article>
    <details id="music-diagnostics" class="panel music-result" hidden>
      <summary>Playback diagnostics (this tab)</summary>
      <p class="muted">Share these results if playback fails. The log stays in this tab and is not sent anywhere.</p>
      <button id="music-copy" class="room-button" type="button">Copy playback diagnostics</button>
      <span id="music-copy-status" class="status" role="status"></span>
      <textarea aria-label="Playback diagnostic log" readonly rows="6"></textarea>
    </details>`;

  const theme = app.querySelector<HTMLSelectElement>('#music-theme')!;
  const next = app.querySelector<HTMLButtonElement>('#music-next')!;
  const reset = app.querySelector<HTMLButtonElement>('#music-reset')!;
  const status = app.querySelector<HTMLElement>('#music-status')!;
  const filters = app.querySelector<HTMLDetailsElement>('#music-filters')!;
  const result = app.querySelector<HTMLElement>('#music-result')!;
  const diagnostics = app.querySelector<HTMLDetailsElement>('#music-diagnostics')!;
  const log = diagnostics.querySelector('textarea')!;
  const copy = app.querySelector<HTMLButtonElement>('#music-copy')!;
  const copyStatus = app.querySelector<HTMLElement>('#music-copy-status')!;
  const records: string[] = [];
  let active: ReturnType<typeof mountYouTubePlayer> | undefined;
  let pageToken: string | null = null;
  let queue: MusicVideo[] = [];
  let pages = 0;
  let busy = false;
  const seen = new Set<string>();

  function record(themeId: string, id: string, event: PlaybackReport) {
    records.push([new Date().toISOString(), themeId, id, event.status, event.code ?? ''].filter(value => value !== '').join(' | '));
    if (records.length > MAX_REPORTS) records.shift();
    log.value = records.join('\n');
    copyStatus.textContent = '';
    diagnostics.hidden = false;
  }

  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(log.value);
      copyStatus.textContent = 'Copied.';
    } catch {
      log.focus();
      log.select();
      copyStatus.textContent = 'Log selected. Press Ctrl+C (or Copy on your device).';
    }
  });

  function resetSearch() {
    active?.close();
    active = undefined;
    pageToken = null;
    queue = [];
    pages = 0;
    seen.clear();
    filters.hidden = true;
    filters.open = false;
    result.replaceChildren();
    result.hidden = true;
    next.disabled = false;
    reset.disabled = true;
    status.textContent = 'Ready to fetch the first song.';
  }

  function showVideo(video: MusicVideo) {
    const title = document.createElement('h2');
    title.textContent = video.snippet?.title || 'Untitled YouTube video';

    const metadata = document.createElement('dl');
    metadata.className = 'music-metadata';
    const views = video.statistics?.viewCount;
    const values: [string, string][] = [
      ['Channel', video.snippet?.channelTitle || unavailable],
      ['YouTube publication date', video.snippet?.publishedAt?.slice(0, 10) || unavailable],
      ['Original song release year', 'Unavailable (not independently verified)'],
      ['Duration', durationLabel(video.contentDetails?.duration)],
      ['Views', views && /^\d+$/.test(views) ? BigInt(views).toLocaleString() : unavailable],
      ['Video ID', video.id],
      ['Embeddable according to YouTube', video.status?.embeddable ? 'Yes (playback may still be restricted)' : 'No'],
      ['Tags', video.snippet?.tags?.join(', ') || unavailable],
      ['Topics', video.topicDetails?.topicCategories?.join(', ') || unavailable],
      ['Description', video.snippet?.description || unavailable],
    ];
    for (const [label, value] of values) {
      const term = document.createElement('dt');
      const detail = document.createElement('dd');
      term.textContent = label;
      detail.textContent = value;
      metadata.append(term, detail);
    }
    const note = document.createElement('p');
    note.className = 'muted';
    note.textContent = 'Video titles and channel names are not verified song titles or artist credits.';

    const watch = document.createElement('a');
    watch.href = `https://www.youtube.com/watch?v=${video.id}`;
    watch.target = '_blank';
    watch.rel = 'noopener';
    watch.textContent = 'Watch on YouTube ↗';
    const player = document.createElement('div');
    const hint = document.createElement('p');
    hint.className = 'status';
    hint.setAttribute('role', 'status');
    hint.textContent = 'Starting playback in the YouTube player…';

    const raw = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'Returned YouTube video metadata';
    const json = document.createElement('pre');
    json.textContent = JSON.stringify(video, null, 2);
    raw.append(summary, json);
    active?.close();
    result.replaceChildren(title, watch, player, hint, metadata, note, raw);
    result.hidden = false;
    const themeId = theme.value;
    active = mountYouTubePlayer(player, video.id, report => {
      hint.textContent = report.message;
      record(themeId, video.id, report);
    });
    return active.outcome;
  }

  theme.addEventListener('change', resetSearch);
  reset.addEventListener('click', resetSearch);
  next.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    next.disabled = reset.disabled = theme.disabled = true;
    try {
      let fetched = false;
      let unavailableCount = 0;
      const canFetch = () => !pages || (pageToken && pages < MAX_PAGES);
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        if (!queue.length && !fetched && canFetch()) {
          fetched = true;
          status.textContent = 'Fetching videos from YouTube…';
          const params = new URLSearchParams({ theme: theme.value });
          if (pageToken) params.set('pageToken', pageToken);
          const response = await fetch(`${MUSIC_API}?${params}`, { signal: AbortSignal.timeout(18000) });
          const data = await response.json() as MusicPage | { error: string };
          if ('error' in data) {
            status.textContent = data.error;
            return;
          }
          if (!response.ok) throw new Error();
          pages++;
          pageToken = data.nextPageToken;
          filters.querySelector('pre')!.textContent = JSON.stringify(data.filters, null, 2);
          filters.hidden = false;
          queue = data.videos.filter(video => VIDEO_ID.test(video.id) && !seen.has(video.id));
        }
        let video = queue.shift();
        while (video && seen.has(video.id)) video = queue.shift();
        if (!video) break;
        seen.add(video.id);
        status.textContent = unavailableCount ? 'Trying the next video…' : 'Checking playback…';
        const outcome = await showVideo(video);
        if (outcome !== 'unavailable') {
          const ended = pageToken ? 'Prototype reached its five-page limit.' : 'No more results for this search.';
          const skipped = unavailableCount ? ` Skipped ${unavailableCount} unavailable.` : '';
          status.textContent = `Result ${seen.size}.${skipped}${queue.length || canFetch() ? '' : ' ' + ended}`;
          return;
        }
        unavailableCount++;
      }
      const more = queue.length || canFetch();
      status.textContent = unavailableCount
        ? `YouTube rejected ${unavailableCount} video(s) for embedded playback.${more ? ' Fetch again to try more.' : ' Try another theme.'}`
        : more ? 'No new candidates on this page. Fetch again to try the next page.'
          : 'No more results for this search. Try another theme.';
    } catch {
      status.textContent = 'Could not load music discovery. Check the PartyHub server and try again.';
    } finally {
      next.disabled = !!pages && !queue.length && (!pageToken || pages >= MAX_PAGES);
      reset.disabled = theme.disabled = busy = false;
    }
  });
}
