import { MUSIC_THEMES, VIDEO_ID, type DeckTrack, type MusicPage, type MusicTheme, type MusicVideo } from '../shared/music-timeline.js';

const TOPICS: Record<MusicTheme, string> = {
  all: '/m/04rlf', rock: '/m/06by7', pop: '/m/064t9', hiphop: '/m/0glt670', electronic: '/m/02lkt', metal: '/m/06by7',
};
const PAGE_SIZE = 25;
const PAGE_TOKEN = /^[\w=-]{1,256}$/;
const ORIGIN = 'https://youtube.googleapis.com/youtube/v3/';
const KEY_HELP = 'Set PARTYHUB_YOUTUBE_API_KEY on the PartyHub server and restart it.';
const VIDEO_FIELDS = 'items(id,snippet(title,channelTitle,publishedAt,description,tags,categoryId,liveBroadcastContent),'
  + 'contentDetails(duration,regionRestriction),statistics(viewCount),status(embeddable,privacyStatus),topicDetails(topicCategories))';
type DiscoveryResult = { status: number; body: MusicPage | { error: string } };
type SearchPage = { items?: Array<{ id?: { videoId?: string } }>; nextPageToken?: string };
type VideoPage = { items?: MusicVideo[] };

function normalize(value: string) {
  return value.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
    .replace(/[’'\p{Pd}]/gu, '').replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function hasTerms(text: string, value: string) {
  const tokens = normalize(value);
  return !!tokens && ` ${normalize(text)} `.includes(` ${tokens} `);
}

function matchesTrack(video: MusicVideo, track: DeckTrack) {
  const { title = '', channelTitle = '', description = '' } = video.snippet ?? {};
  const lead = track.artist.split(/\s+(?:featuring|feat\.?|ft\.?)\s+/i)[0];
  const credit = `${title} ${channelTitle}`;
  if (!hasTerms(title, track.title)) return false;
  if (lead ? !hasTerms(credit, lead) : !track.film || !hasTerms(`${credit} ${description}`, track.film)) return false;
  return !['live', 'cover', 'karaoke', 'reaction', 'remix', 'sped up', 'slowed', 'nightcore', 'compilation']
    .some(term => hasTerms(title, term) && !hasTerms(`${track.title} ${track.artist} ${track.film ?? ''}`, term));
}

class YouTubeError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export function createMusicDiscovery(apiKey = process.env.PARTYHUB_YOUTUBE_API_KEY, fetchYouTube = fetch) {
  // A process-wide quota guard; no per-client maps or timers to retain.
  const calls: number[] = [];
  let inFlight = false;
  const key = apiKey?.trim();

  async function get<T>(resource: 'search' | 'videos', params: Record<string, string>): Promise<T> {
    const url = new URL(resource, ORIGIN);
    url.search = new URLSearchParams(params).toString();
    const response = await fetchYouTube(url, {
      headers: { 'x-goog-api-key': key! },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) return await response.json() as T;
    // Do not return or log upstream messages: they can contain sensitive request details.
    const failure = await response.json().catch(() => null);
    const reason = failure?.error?.errors?.[0]?.reason;
    const googleReason = Array.isArray(failure?.error?.details) && failure.error.details.find(
      (detail: { '@type'?: string }) => detail?.['@type'] === 'type.googleapis.com/google.rpc.ErrorInfo',
    )?.reason;
    if (response.status === 429 || ['quotaExceeded', 'dailyLimitExceeded', 'rateLimitExceeded', 'userRateLimitExceeded'].includes(reason)
      || ['QUOTA_EXCEEDED', 'RATE_LIMIT_EXCEEDED'].includes(googleReason)) {
      throw new YouTubeError(429, 'YouTube discovery quota or rate limit reached. Check the YouTube Data API v3 quota in Google Cloud.');
    }
    if (response.status === 401 || response.status === 403 || reason === 'keyInvalid' || reason === 'keyExpired'
      || ['API_KEY_INVALID', 'API_KEY_EXPIRED', 'SERVICE_DISABLED'].includes(googleReason)) {
      throw new YouTubeError(503, 'YouTube rejected the API credentials. Check that YouTube Data API v3 is enabled and the server key is allowed.');
    }
    if (reason === 'invalidPageToken') throw new YouTubeError(400, 'YouTube rejected this page. Reset the theme to start over.');
    throw new YouTubeError(502, 'YouTube discovery failed. Try again.');
  }

  return async function discover(theme: string | null, pageToken: string | null, track?: DeckTrack): Promise<DiscoveryResult> {
    const error = (status: number, message: string): DiscoveryResult => ({ status, body: { error: message } });
    if (!track && (!theme || !Object.hasOwn(MUSIC_THEMES, theme))) return error(400, 'Choose a supported music theme.');
    if (pageToken !== null && !PAGE_TOKEN.test(pageToken)) return error(400, 'Invalid discovery page token.');
    if (!key) return error(503, 'Music discovery is disabled. ' + KEY_HELP);

    const now = performance.now();
    while (calls.length && now - calls[0] >= 60_000) calls.shift();
    if (inFlight) return error(429, 'Another music search is in progress. Try again in a moment.');
    if (calls.length >= 10) return error(429, 'PartyHub limits discovery to 10 page requests per minute. Wait a minute and try again.');
    calls.push(now);
    inFlight = true;

    const filters = {
      type: 'video', videoCategoryId: '10', videoEmbeddable: 'true', videoSyndicated: 'true',
      regionCode: 'LT', order: 'relevance', maxResults: String(track ? 12 : PAGE_SIZE),
      ...(track ? { q: `${track.title.replaceAll('|', ' ')} ${(track.artist || track.film || '').replaceAll('|', ' ')}` }
        : { topicId: TOPICS[theme as MusicTheme], q: theme === 'metal' ? 'metal official music video' : 'official music video' }),
    };
    try {
      const search = await get<SearchPage>('search', {
        ...filters, part: 'snippet', fields: 'nextPageToken,items(id/videoId)',
        ...(pageToken ? { pageToken } : {}),
      });
      const ids = [...new Set((search.items ?? []).slice(0, track ? 12 : PAGE_SIZE)
        .map(item => item.id?.videoId).filter((id): id is string => typeof id === 'string' && VIDEO_ID.test(id)))];
      const byId = new Map<string, MusicVideo>();
      if (ids.length) {
        const details = await get<VideoPage>('videos', {
          id: ids.join(','), part: 'snippet,contentDetails,statistics,status,topicDetails', fields: VIDEO_FIELDS,
        });
        for (const video of details.items ?? []) {
          const restriction = video.contentDetails?.regionRestriction;
          if (video.status?.embeddable !== true || video.status.privacyStatus !== 'public'
            || video.snippet?.liveBroadcastContent === 'live' || video.snippet?.liveBroadcastContent === 'upcoming'
            || restriction?.blocked?.includes('LT') || (restriction?.allowed && !restriction.allowed.includes('LT'))) continue;
          const { id, snippet, contentDetails, statistics, status, topicDetails } = video;
          if (track && !matchesTrack(video, track)) continue;
          byId.set(id, { id, snippet, contentDetails, statistics, status, topicDetails });
        }
      }
      const videos = ids.flatMap(id => byId.get(id) ?? []);
      const next = search.nextPageToken;
      return { status: 200, body: {
        filters, videos, nextPageToken: !track && typeof next === 'string' && PAGE_TOKEN.test(next) && next !== pageToken ? next : null,
      } };
    } catch (failure) {
      if (failure instanceof YouTubeError) return error(failure.status, failure.message);
      return error(502, 'YouTube did not respond with usable data. Check server internet access and try again.');
    } finally {
      inFlight = false;
    }
  };
}
