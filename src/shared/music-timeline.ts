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
