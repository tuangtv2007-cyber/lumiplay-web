import type { ApiSourceConfig, MovieItem, WatchHistoryItem } from '../types/movie'
import {
  clearCloudHistory,
  getAuthToken,
  pushCloudFavorite,
  pushCloudHistory,
  removeCloudHistoryItem,
} from '../api/authSync'

const KEY_HISTORY = 'lumiplay_history'
const KEY_FAVS = 'lumiplay_favorites'
const KEY_SOURCES = 'lumiplay_sources'
const KEY_AUTONEXT = 'lumiplay_autonext_'
const GUEST_HISTORY_TTL_MS = 5 * 60 * 60 * 1000 // 5 hours for guests without account

export const DEFAULT_SOURCES: ApiSourceConfig[] = [
  {
    id: 'vsmov',
    name: 'VSMOV (Chính)',
    url: 'https://vsmov.com/',
    backupUrls: ['https://vsmov.me/', 'https://phimapi.com/'],
    subSources: [
      { id: 'sub_vsmov_me', name: 'VSMOV Me', url: 'https://vsmov.me/' },
      { id: 'sub_vsmov_1', name: 'PhimAPI (Dự phòng)', url: 'https://phimapi.com/' },
    ],
    type: 'vsmov',
    enabled: true,
  },
  {
    id: 'phimapi',
    name: 'CineStream (KKPhim)',
    url: 'https://phimapi.com/',
    backupUrls: ['https://kkphim1.com/'],
    subSources: [{ id: 'sub_phimapi_1', name: 'KKPhim Mirror', url: 'https://kkphim1.com/' }],
    type: 'phimapi',
    enabled: true,
  },
  {
    id: 'nguonc',
    name: 'NguonC',
    url: 'https://phim.nguonc.com/',
    backupUrls: [],
    subSources: [],
    type: 'nguonc',
    enabled: true,
  },
  {
    id: 'motphim',
    name: 'MotPhim',
    url: 'https://motphimo.com/',
    backupUrls: ['https://motchillna.net/', 'https://phimmoiv.com/'],
    subSources: [
      { id: 'sub_motphim_1', name: 'Motchill', url: 'https://motchillna.net/' },
      { id: 'sub_motphim_2', name: 'PhimMoiV', url: 'https://phimmoiv.com/' },
    ],
    type: 'motphim',
    enabled: true,
  },
  {
    id: 'cobephim',
    name: 'Cobephim',
    url: 'https://cobephim.skin/',
    backupUrls: ['https://cobephim.biz/'],
    subSources: [{ id: 'sub_cobephim_1', name: 'Cobephim Biz', url: 'https://cobephim.biz/' }],
    type: 'cobephim',
    enabled: true,
  },
  {
    id: 'mephim',
    name: 'MePhim',
    url: 'https://mephim.cc/',
    backupUrls: [],
    subSources: [],
    type: 'mephim',
    enabled: true,
  },
  {
    id: 'rophim',
    name: 'RoPhim',
    url: 'https://rophimz.org.vc/',
    backupUrls: ['https://rophim.me/'],
    subSources: [{ id: 'sub_rophim_1', name: 'RoPhim Me', url: 'https://rophim.me/' }],
    type: 'rophim',
    enabled: true,
  },
]

function hostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

export function withDefaultBackupUrls(list: ApiSourceConfig[]): ApiSourceConfig[] {
  return list.map((s) => {
    // Only match built-in root sources by exact id (never attach N1 default subSources to custom_* sources!)
    const def = DEFAULT_SOURCES.find((d) => d.id === s.id)
    let subSources = Array.isArray(s.subSources) ? s.subSources : undefined
    if (!subSources) {
      if (Array.isArray(s.backupUrls) && s.backupUrls.length > 0) {
        subSources = s.backupUrls.map((u, i) => {
          const defMatch = def?.subSources?.find((ds) => ds.url.replace(/\/+$/, '') === u.replace(/\/+$/, ''))
          return {
            id: defMatch?.id || `sub_${s.id}_${i + 1}`,
            name: defMatch?.name || hostLabel(u),
            url: u,
          }
        })
      } else {
        subSources = def?.subSources ? def.subSources.map((x) => ({ ...x })) : []
      }
    } else if (def?.subSources?.length) {
      // Auto-enrich built-in N1 (vsmov.me) & N4 (phimmoiv.com) mirrors if missing from older saved configs
      const existingUrls = new Set(subSources.map((x) => x.url.replace(/\/+$/, '').toLowerCase()))
      const extras = def.subSources.filter((ds) => !existingUrls.has(ds.url.replace(/\/+$/, '').toLowerCase()))
      if (extras.length > 0 && subSources.length === 1) {
        subSources = [...subSources, ...extras.map((x) => ({ ...x }))]
      }
    }
    const backupUrls = subSources.map((x) => x.url).filter(Boolean)
    return { ...s, subSources, backupUrls }
  })
}

export function loadSources(): ApiSourceConfig[] {
  try {
    const raw = localStorage.getItem(KEY_SOURCES)
    if (!raw) return DEFAULT_SOURCES
    const parsed = JSON.parse(raw) as ApiSourceConfig[]
    if (!parsed.length) return DEFAULT_SOURCES
    // Auto-migrate known redirected legacy domains & auto-append N7 RoPhim if missing
    const migrated = parsed.map((s) => {
      if (s.url.includes('cobephim.help')) return { ...s, url: 'https://cobephim.skin/' }
      if (s.url.includes('motphime.com')) return { ...s, url: 'https://motphimo.com/' }
      return s
    })
    if (!migrated.some((s) => s.type === 'rophim' || s.id === 'rophim')) {
      migrated.push({ id: 'rophim', name: 'RoPhim', url: 'https://rophimz.org.vc/', backupUrls: ['https://rophim.me/'], type: 'rophim', enabled: true })
    }
    return withDefaultBackupUrls(migrated)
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
    const list = raw ? (JSON.parse(raw) as WatchHistoryItem[]) : []
    // Guests without account expire local history after 5 hours of inactivity
    if (!getAuthToken()) {
      const now = Date.now()
      const fresh = list.filter((h) => now - (h.updatedAt || 0) <= GUEST_HISTORY_TTL_MS)
      if (fresh.length !== list.length) {
        localStorage.setItem(KEY_HISTORY, JSON.stringify(fresh))
      }
      return fresh
    }
    return list
  } catch {
    return []
  }
}

export function saveWatchProgress(item: WatchHistoryItem) {
  const list = loadHistory().filter((h) => h.slug !== item.slug)
  list.unshift(item)
  localStorage.setItem(KEY_HISTORY, JSON.stringify(list.slice(0, 60)))
  pushCloudHistory([item])
}

export function removeHistoryItem(slug: string) {
  const list = loadHistory().filter((h) => h.slug !== slug)
  localStorage.setItem(KEY_HISTORY, JSON.stringify(list))
  removeCloudHistoryItem(slug)
}

export function clearHistory() {
  localStorage.removeItem(KEY_HISTORY)
  clearCloudHistory()
}

export function loadFavorites(): MovieItem[] {
  if (!getAuthToken()) return []
  try {
    const raw = localStorage.getItem(KEY_FAVS)
    return raw ? (JSON.parse(raw) as MovieItem[]) : []
  } catch {
    return []
  }
}

export function isFavorite(slug: string): boolean {
  if (!getAuthToken()) return false
  return loadFavorites().some((f) => f.slug === slug)
}

export function toggleFavorite(movie: MovieItem): boolean {
  if (!getAuthToken()) return false
  const list = loadFavorites()
  const exists = list.some((f) => f.slug === movie.slug)
  const next = exists ? list.filter((f) => f.slug !== movie.slug) : [movie, ...list]
  localStorage.setItem(KEY_FAVS, JSON.stringify(next))
  pushCloudFavorite(exists ? 'remove' : 'add', movie)
  return !exists
}

export function mergeCloudDataIntoLocal(cloudHistory: WatchHistoryItem[], cloudFavorites: MovieItem[]) {
  // Merge history keeping newest updatedAt per slug
  const hMap = new Map<string, WatchHistoryItem>()
  for (const h of [...loadHistory(), ...cloudHistory]) {
    const prev = hMap.get(h.slug)
    if (!prev || (h.updatedAt || 0) > (prev.updatedAt || 0)) {
      hMap.set(h.slug, h)
    }
  }
  const mergedH = Array.from(hMap.values())
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .slice(0, 60)
  localStorage.setItem(KEY_HISTORY, JSON.stringify(mergedH))

  // Merge favorites preserving unique slugs
  const fMap = new Map<string, MovieItem>()
  for (const f of [...cloudFavorites, ...loadFavorites()]) {
    if (f?.slug && !fMap.has(f.slug)) fMap.set(f.slug, f)
  }
  localStorage.setItem(KEY_FAVS, JSON.stringify(Array.from(fMap.values())))
}

export function isAutoNextEnabled(slug: string): boolean {
  const val = localStorage.getItem(KEY_AUTONEXT + slug)
  return val === null ? true : val === '1'
}

export function setAutoNextEnabled(slug: string, enabled: boolean) {
  localStorage.setItem(KEY_AUTONEXT + slug, enabled ? '1' : '0')
}
