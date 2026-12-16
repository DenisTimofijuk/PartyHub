export const MUSIC_PATH = '/music-timeline';
export const MUSIC_API = '/api/music-timeline/discover';
export const VIDEO_ID = /^[\w-]{11}$/;

export const MUSIC_THEMES = {
  all: 'All music', rock: 'Rock', pop: 'Pop', hiphop: 'Hip-hop', electronic: 'Electronic', metal: 'Metal',
};
export type MusicTheme = keyof typeof MUSIC_THEMES;

export interface MusicVideo {
  id: string;
  snippet?: {
    title?: string;
    channelTitle?: string;
    publishedAt?: string;
    description?: string;
    tags?: string[];
    categoryId?: string;
    liveBroadcastContent?: string;
  };
  contentDetails?: { duration?: string; regionRestriction?: { allowed?: string[]; blocked?: string[] } };
  statistics?: { viewCount?: string };
  status?: { embeddable?: boolean; privacyStatus?: string };
  topicDetails?: { topicCategories?: string[] };
}

export interface MusicPage {
  filters: Record<string, string>;
  videos: MusicVideo[];
  nextPageToken: string | null;
}

export const MUSIC_DECKS_API = '/api/music-timeline/decks';
export const MUSIC_DECKS = { rock: 'Rock', pop: 'Pop', 'hip-hop': 'Hip-Hop', rap: 'Rap', 'movie-songs': 'Movie Songs' };
export type MusicDeck = keyof typeof MUSIC_DECKS;
export const DECK_YEAR_LABELS = {
  recording_or_release_year: 'Recording or release year',
  first_chart_year_in_sources: 'First chart year in sources',
  film_year: 'Film year',
  award_year: 'Award year',
};
export interface DeckTrack {
  title: string;
  artist: string;
  film?: string;
  year: number;
  yearBasis: keyof typeof DECK_YEAR_LABELS;
}
