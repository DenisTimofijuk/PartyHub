import { MUSIC_API, MUSIC_THEMES, VIDEO_ID, type MusicPage, type MusicVideo } from '../shared/music-timeline.js';

const MAX_PAGES = 5;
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
    <article id="music-result" class="panel music-result" aria-label="Current video" hidden></article>`;

  const theme = app.querySelector<HTMLSelectElement>('#music-theme')!;
  const next = app.querySelector<HTMLButtonElement>('#music-next')!;
  const reset = app.querySelector<HTMLButtonElement>('#music-reset')!;
  const status = app.querySelector<HTMLElement>('#music-status')!;
  const filters = app.querySelector<HTMLDetailsElement>('#music-filters')!;
  const result = app.querySelector<HTMLElement>('#music-result')!;
  let pageToken: string | null = null;
  let queue: MusicVideo[] = [];
  let pages = 0;
  let busy = false;
  const seen = new Set<string>();

  function resetSearch() {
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
    const load = document.createElement('button');
    load.type = 'button';
    load.textContent = 'Load YouTube player';
    const playback = document.createElement('div');
    playback.className = 'music-actions';
    playback.append(load, watch);
    const player = document.createElement('div');
    load.addEventListener('click', () => {
      const iframe = document.createElement('iframe');
      iframe.src = `https://www.youtube.com/embed/${video.id}`;
      iframe.title = 'YouTube video player';
      iframe.referrerPolicy = 'strict-origin-when-cross-origin';
      iframe.allow = 'encrypted-media; picture-in-picture; fullscreen';
      iframe.allowFullscreen = true;
      player.append(iframe);
      load.remove();
    }, { once: true });
    const hint = document.createElement('p');
    hint.className = 'muted';
    hint.textContent = 'Use the player’s own controls. If it reports that playback is unavailable, or Brave blocks the frame, try Watch on YouTube.';

    const raw = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'Returned YouTube video metadata';
    const json = document.createElement('pre');
    json.textContent = JSON.stringify(video, null, 2);
    raw.append(summary, json);
    result.replaceChildren(title, playback, player, hint, metadata, note, raw);
    result.hidden = false;
  }

  theme.addEventListener('change', resetSearch);
  reset.addEventListener('click', resetSearch);
  next.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    next.disabled = reset.disabled = theme.disabled = true;
    try {
      if (!queue.length && (!pages || (pageToken && pages < MAX_PAGES))) {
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
      const video = queue.shift();
      if (video) {
        seen.add(video.id);
        showVideo(video);
      }
      const more = queue.length > 0 || (pageToken && pages < MAX_PAGES);
      const ended = pageToken ? 'Prototype reached its five-page limit.' : 'No more results for this search.';
      status.textContent = video
        ? `Result ${seen.size}.${more ? '' : ' ' + ended}`
        : more ? 'No new playable candidates on this page. Fetch again to try the next page.'
          : seen.size ? ended : 'No matching videos found. Try a different theme.';
    } catch {
      status.textContent = 'Could not load music discovery. Check the PartyHub server and try again.';
    } finally {
      next.disabled = !!pages && !queue.length && (!pageToken || pages >= MAX_PAGES);
      reset.disabled = theme.disabled = busy = false;
    }
  });
}
