export interface MovieItem {
  name: string
  originName?: string
  slug: string
  posterUrl: string
  thumbUrl: string
  year?: number
  quality?: string
  lang?: string
  episodeCurrent?: string
  source: 'vsmov' | 'phimapi' | 'nguonc' | 'motphim' | 'cobephim' | 'mephim' | 'rophim'
}

export interface EpisodeItem {
  name: string
  slug: string
  linkEmbed: string
  linkM3u8: string
}

export interface EpisodeServer {
  serverName: string
  serverData: EpisodeItem[]
}

export interface MovieDetail {
  name: string
  originName?: string
  slug: string
  content: string
  posterUrl: string
  thumbUrl: string
  year?: number
  quality?: string
  lang?: string
  time?: string
  episodeCurrent?: string
  categories: string[]
  countries?: string[]
  actors?: string[]
  directors?: string[]
  imdbRating?: string
  source: MovieItem['source']
}

export interface SubtitleTrack {
  name: string
  url: string
  code: string
}

export interface ResolvedStream {
  m3u8Url: string | null
  embedUrl: string
  referer: string
  subtitles: SubtitleTrack[]
}

export interface WatchHistoryItem {
  slug: string
  source: MovieItem['source']
  name: string
  originName?: string
  posterUrl: string
  episodeSlug: string
  episodeName: string
  serverIndex: number
  positionSec: number
  durationSec: number
  updatedAt: number
}

export interface SubSourceItem {
  id: string
  name: string
  url: string
}

export interface ApiSourceConfig {
  id: string
  name: string
  url: string
  backupUrls?: string[]
  subSources?: SubSourceItem[]
  type: MovieItem['source']
  enabled: boolean
}
