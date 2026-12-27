import type { ApiSourceConfig, MovieItem, WatchHistoryItem } from '../types/movie'

const KEY_HISTORY = 'lumiplay_history'
const KEY_FAVS = 'lumiplay_favorites'
const KEY_SOURCES = 'lumiplay_sources'
const KEY_AUTONEXT = 'lumiplay_autonext_'

export const DEFAULT_SOURCES: ApiSourceConfig[] = [
  { id: 'vsmov', name: 'VSMOV (Chính)', url: 'https://vsmov.com/', type: 'vsmov', enabled: true },
  { id: 'phimapi', name: 'CineStream (KKPhim)', url: 'https://phimapi.com/', type: 'phimapi', enabled: true },
  { id: 'nguonc', name: 'NguonC', url: 'https://phim.nguonc.com/', type: 'nguonc', enabled: true },
  { id: 'motphim', name: 'MotPhim', url: 'https://motphime.com/', type: 'motphim', enabled: true },
  { id: 'cobephim', name: 'Cobephim', url: 'https://cobephim.help/', type: 'cobephim', enabled: true },
  { id: 'mephim', name: 'MePhim', url: 'https://mephim.cc/', type: 'mephim', enabled: true },
]

export function loadSources(): ApiSourceConfig[] {
  try {
    const raw = localStorage.getItem(KEY_SOURCES)
    if (!raw) return DEFAULT_SOURCES
    const parsed = JSON.parse(raw) as ApiSourceConfig[]
    return parsed.length > 0 ? parsed : DEFAULT_SOURCES
  } catch {
    return DEFAULT_SOURCES
  }
}

export function saveSources(sources: ApiSourceConfig[]) {
  localStorage.setItem(KEY_SOURCES, JSON.stringify(sources))
}

export function loadHistory(): WatchHistoryItem[] {
  try {
    const raw = localStorage.getItem(KEY_HISTORY)
    return raw ? (JSON.parse(raw) as WatchHistoryItem[]) : []
  } catch {
    return []
  }
}

export function saveWatchProgress(item: WatchHistoryItem) {
  const list = loadHistory().filter((h) => h.slug !== item.slug)
  list.unshift(item)
  localStorage.setItem(KEY_HISTORY, JSON.stringify(list.slice(0, 60)))
}

export function clearHistory() {
  localStorage.removeItem(KEY_HISTORY)
}

export function loadFavorites(): MovieItem[] {
  try {
    const raw = localStorage.getItem(KEY_FAVS)
    return raw ? (JSON.parse(raw) as MovieItem[]) : []
  } catch {
    return []
  }
}

export function isFavorite(slug: string): boolean {
  return loadFavorites().some((f) => f.slug === slug)
}

export function toggleFavorite(movie: MovieItem): boolean {
  const list = loadFavorites()
  const exists = list.some((f) => f.slug === movie.slug)
  const next = exists ? list.filter((f) => f.slug !== movie.slug) : [movie, ...list]
  localStorage.setItem(KEY_FAVS, JSON.stringify(next))
  return !exists
}

export function isAutoNextEnabled(slug: string): boolean {
  const val = localStorage.getItem(KEY_AUTONEXT + slug)
  return val === null ? true : val === '1'
}

export function setAutoNextEnabled(slug: string, enabled: boolean) {
  localStorage.setItem(KEY_AUTONEXT + slug, enabled ? '1' : '0')
}
