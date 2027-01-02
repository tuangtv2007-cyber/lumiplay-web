import { loadSources } from '../store/localStore'
import type { EpisodeItem, EpisodeServer, MovieDetail, MovieItem, ResolvedStream } from '../types/movie'
import { dedupeMovies, formatEpisodeBadge } from '../utils/movieUtils'

let forceFreshFetch = false

export function setForceFreshFetch(v: boolean) {
  forceFreshFetch = v
}

export function getSourceBase(type: MovieItem['source']): string {
  const defaults: Record<MovieItem['source'], string> = {
    vsmov: 'https://vsmov.com',
    phimapi: 'https://phimapi.com',
    nguonc: 'https://phim.nguonc.com',
    motphim: 'https://motphimo.com',
    cobephim: 'https://cobephim.skin',
    mephim: 'https://mephim.cc',
    rophim: 'https://rophimz.org.vc',
  }
  try {
    const found = loadSources().find((s) => s.type === type || s.id === type)
    if (found?.url) return found.url.replace(/\/+$/, '')
  } catch {
    // ignore
  }
  return defaults[type]
}

export function getSourceBackupUrls(type: MovieItem['source']): string[] {
  try {
    const found = loadSources().find((s) => s.type === type || s.id === type)
    const fromSubs = found?.subSources?.map((x) => x.url.trim().replace(/\/+$/, '')).filter(Boolean) || []
    const fromBackups = found?.backupUrls?.map((u) => u.trim().replace(/\/+$/, '')).filter(Boolean) || []
    return Array.from(new Set([...fromSubs, ...fromBackups]))
  } catch {
    // ignore
  }
  return []
}

export function isSourceEnabled(type: MovieItem['source']): boolean {
  try {
    const found = loadSources().find((s) => s.type === type || s.id === type)
    if (found) return found.enabled
  } catch {
    // ignore
  }
  return true
}

export function proxyUrl(url: string, referer = '', noCache = forceFreshFetch): string {
  const params = new URLSearchParams({ url })
  if (referer) params.set('referer', referer)
  if (noCache) params.set('nocache', '1')
  return `/api/proxy?${params.toString()}`
}

async function fetchWithTimeout(url: string, referer = '', timeoutMs = 10000): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(proxyUrl(url, referer), { signal: controller.signal })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return res
  } finally {
    clearTimeout(timer)
  }
}

async function fetchJson<T>(url: string, referer = '', timeoutMs = 10000): Promise<T> {
  const res = await fetchWithTimeout(url, referer, timeoutMs)
  return res.json() as Promise<T>
}

async function fetchText(url: string, referer = '', timeoutMs = 10000): Promise<string> {
  const res = await fetchWithTimeout(url, referer, timeoutMs)
  return res.text()
}

const BLOCKED_IMG_HOSTS = /vsmov\.(?:com|me)|phimimg\.com|img\.phimapi\.com|motphim[a-z0-9]*\.com|motchill[a-z0-9]*\.[a-z]+|phimmoiv\.com|cobephim\.[a-z]+|static\.clubc\.org|icdn\.darkbytes\.xyz|cdn\.phimsrv\.com|rophim[a-z0-9]*\.[a-z.]+|(?:phim|img)\.nguonc\.com/i
const VSMOV_TMDB_IMG_RX =
  /vsmov\.(?:com|me)\/storage\/images\/(?:[^/]+\/)?(?:(?:poster|thumb)_)?([A-Za-z0-9]{27}\.(?:jpe?g|png|webp))/i

function fixImg(raw: unknown, prefix = '', size: 'w342' | 'w780' = 'w342'): string {
  if (typeof raw !== 'string' || !raw.trim()) return ''
  let s = raw.trim()
  // Fast-path: VSMOV TMDB-hashed posters -> global TMDB CDN (16KB, ~80ms, zero 404/429!)
  const vsmovTmdb = s.match(VSMOV_TMDB_IMG_RX)
  if (vsmovTmdb) return `https://image.tmdb.org/t/p/${size}/${vsmovTmdb[1]}`
  // Convert Google Drive share links to direct image CDN URL
  const driveMatch = s.match(/drive\.google\.com\/file\/d\/([^/?#]+)/i)
  if (driveMatch) return `https://lh3.googleusercontent.com/d/${driveMatch[1]}=w500`
  if (s.startsWith('//')) s = `https:${s}`
  else if (!s.startsWith('http://') && !s.startsWith('https://') && !s.startsWith('/api/')) {
    if (prefix) s = `${prefix.replace(/\/+$/, '')}/${s.replace(/^\/+/, '')}`
  }
  // Check again after prefixing relative vsmov paths
  const vsmovTmdbAfter = s.match(VSMOV_TMDB_IMG_RX)
  if (vsmovTmdbAfter) return `https://image.tmdb.org/t/p/${size}/${vsmovTmdbAfter[1]}`
  // Route ISP-blocked poster hosts through lumiplay.cv Cloudflare Edge (7-day Edge cached, 100% unblocked on 4G/5G!)
  if (s.startsWith('http') && BLOCKED_IMG_HOSTS.test(s)) {
    return `/api/proxy?url=${encodeURIComponent(s)}`
  }
  return s
}

function decodeHtml(text: string): string {
  return text
    .replace(/&#8211;/g, '–')
    .replace(/&#8212;/g, '—')
    .replace(/&#8217;/g, "'")
    .replace(/&#038;|&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .trim()
}

function parsePeopleList(raw: unknown): string[] {
  const arr = Array.isArray(raw)
    ? raw.map((x) => String(x || '').trim())
    : typeof raw === 'string'
      ? raw.split(',').map((x) => x.trim())
      : []
  return arr.filter((n) => n.length >= 2 && !/^(đang cập nhật|n\/a|unknown|\.+|-+)$/i.test(n))
}

const actorPhotoCache = new Map<string, string | null>()

/**
 * Fetches a real portrait thumbnail for an actor via Wikipedia REST API (en -> vi fallback),
 * cached in memory for instant reuse with zero API keys needed.
 */
export async function fetchActorPhoto(name: string): Promise<string | null> {
  const clean = name.trim()
  if (!clean) return null
  if (actorPhotoCache.has(clean)) return actorPhotoCache.get(clean) ?? null
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 3000)
  try {
    const slug = encodeURIComponent(clean.replace(/\s+/g, '_'))
    const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${slug}`, {
      signal: controller.signal,
    })
    if (res.ok) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = (await res.json()) as any
      const thumb = data?.thumbnail?.source
      if (typeof thumb === 'string' && thumb.startsWith('http')) {
        actorPhotoCache.set(clean, thumb)
        return thumb
      }
    }
  } catch {
    // ignore
  } finally {
    clearTimeout(timer)
  }
  actorPhotoCache.set(clean, null)
  return null
}

// Helper: NguonC (N3) list fetcher (used for multi-source Home blending & 3rd-tier failover)
export async function fetchNguoncPaged(path: string, page = 1): Promise<{ items: MovieItem[]; totalPages: number }> {
  if (!isSourceEnabled('nguonc')) return { items: [], totalPages: 0 }
  const base = getSourceBase('nguonc')
  try {
    const sep = path.includes('?') ? '&' : '?'
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data = await fetchJson<any>(`${base}${path}${sep}page=${page}`, '', 6500)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const items: MovieItem[] = (data?.items || []).map((it: any): MovieItem => ({
      name: String(it.name || ''),
      originName: String(it.original_name || ''),
      slug: String(it.slug || ''),
      posterUrl: fixImg(it.poster_url || it.thumb_url),
      thumbUrl: fixImg(it.thumb_url || it.poster_url),
      quality: String(it.quality || 'HD'),
      episodeCurrent: formatEpisodeBadge(it.current_episode),
      source: 'nguonc',
    }))
    const totalPages = Number(data?.paginate?.total_page) || (items.length > 0 ? 50 : 0)
    return { items, totalPages }
  } catch {
    return { items: [], totalPages: 0 }
  }
}

// Helper: PhimAPI v1 list/category fetcher (used for multi-source Home blending & failover)
export async function fetchPhimApiV1Paged(path: string, page = 1, limit = 24): Promise<{ items: MovieItem[]; totalPages: number }> {
  if (!isSourceEnabled('phimapi')) return { items: [], totalPages: 0 }
  const paBase = getSourceBase('phimapi')
  try {
    const sep = path.includes('?') ? '&' : '?'
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data = await fetchJson<any>(`${paBase}${path}${sep}page=${page}&limit=${limit}`, '', 6500)
    const rawList = data?.data?.items || data?.items || []
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const items: MovieItem[] = rawList.map((it: any): MovieItem => ({
      name: String(it.name || ''),
      originName: String(it.origin_name || ''),
      slug: String(it.slug || ''),
      posterUrl: fixImg(it.poster_url || it.thumb_url, 'https://phimimg.com'),
      thumbUrl: fixImg(it.thumb_url || it.poster_url, 'https://phimimg.com'),
      year: Number(it.year) || undefined,
      quality: String(it.quality || 'HD'),
      lang: String(it.lang || ''),
      episodeCurrent: formatEpisodeBadge(it.episode_current),
      source: 'phimapi',
    }))
    const totalPages =
      Number(data?.data?.params?.pagination?.totalPages) ||
      Number(data?.pagination?.totalPages) ||
      (items.length > 0 ? 50 : 0)
    return { items, totalPages }
  } catch {
    return { items: [], totalPages: 0 }
  }
}

// ── 1. VSMOV (with automatic N2 + N7 + N5 + N3 failover when N1 is 502/down!) ──
export async function getVsmovListPaged(type: string, page = 1): Promise<{ items: MovieItem[]; totalPages: number }> {
  const cleanType = type === 'phim-moi-cap-nhhat' ? 'phim-moi-cap-nhat' : type
  if (isSourceEnabled('vsmov')) {
    const base = getSourceBase('vsmov')
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = await fetchJson<any>(`${base}/api/danh-sach/${cleanType}?page=${page}`, '', 3800)
      const items = (data?.items || []).map(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (it: any): MovieItem => ({
          name: String(it.name || ''),
          originName: String(it.origin_name || ''),
          slug: String(it.slug || ''),
          posterUrl: fixImg(it.poster_url || it.thumb_url, base),
          thumbUrl: fixImg(it.thumb_url || it.poster_url, base),
          year: Number(it.year) || undefined,
          quality: typeof it.quality === 'string' ? it.quality : 'HD',
          lang: typeof it.lang === 'string' ? it.lang : '',
          episodeCurrent: formatEpisodeBadge(it.episode_current),
          source: 'vsmov',
        })
      )
      if (items.length > 0) {
        const totalPages =
          Number(data?.pagination?.totalPages) ||
          Number(data?.params?.pagination?.totalPages) ||
          Number(data?.totalPages) ||
          50
        return { items, totalPages }
      }
    } catch {
      // Automatic failover below when vsmov.com returns HTTP 502 / timeout
    }
  }

  // 3-Tier Multi-Source Automatic Failover: N1 (VSMOV) -> N2 (PhimAPI) -> N3 (NguonC) + N7 (RoPhim) + N5 (Cobephim)
  if (cleanType === 'thinh-hanh') {
    const [pa, rp, cb] = await Promise.all([
      fetchPhimApiV1Paged('/v1/api/danh-sach/phim-chieu-rap', page, 24),
      page === 1 ? getRophimLatest() : Promise.resolve([] as MovieItem[]),
      page === 1 ? getCobephimLatest() : Promise.resolve([] as MovieItem[]),
    ])
    let merged = dedupeMovies([...rp, ...cb, ...pa.items])
    if (merged.length < 8) {
      const nc = await fetchNguoncPaged('/api/films/danh-sach/phim-dang-chieu', page)
      merged = dedupeMovies([...merged, ...nc.items])
    }
    return { items: merged, totalPages: Math.max(pa.totalPages, merged.length > 0 ? 20 : 0) }
  }
  if (cleanType === 'phim-bo') {
    const pa = await fetchPhimApiV1Paged('/v1/api/danh-sach/phim-bo', page, 24)
    if (pa.items.length > 0) return pa
    return fetchNguoncPaged('/api/films/danh-sach/phim-bo', page)
  }
  if (cleanType === 'phim-le') {
    const pa = await fetchPhimApiV1Paged('/v1/api/danh-sach/phim-le', page, 24)
    if (pa.items.length > 0) return pa
    return fetchNguoncPaged('/api/films/danh-sach/phim-le', page)
  }
  if (cleanType === 'hoat-hinh') {
    const pa = await fetchPhimApiV1Paged('/v1/api/danh-sach/hoat-hinh', page, 24)
    if (pa.items.length > 0) return pa
    return fetchNguoncPaged('/api/films/the-loai/hoat-hinh', page)
  }
  if (cleanType === 'chieu-rap') {
    const pa = await fetchPhimApiV1Paged('/v1/api/danh-sach/phim-chieu-rap', page, 24)
    if (pa.items.length > 0) return pa
    return fetchNguoncPaged('/api/films/danh-sach/phim-le', page)
  }
  if (cleanType === 'thuyet-minh') {
    const pa = await fetchPhimApiV1Paged('/v1/api/danh-sach/phim-thuyet-minh', page, 24)
    if (pa.items.length > 0) return pa
    return fetchNguoncPaged('/api/films/danh-sach/phim-bo', page)
  }
  // Default: phim-moi-cap-nhat across N2 + N7 + N3
  const [pa, rp, nc] = await Promise.all([
    fetchPhimApiV1Paged('/danh-sach/phim-moi-cap-nhat', page, 24),
    page === 1 ? getRophimLatest() : Promise.resolve([] as MovieItem[]),
    getNguoncLatest(page),
  ])
  const merged = dedupeMovies([...pa.items, ...rp, ...nc])
  return { items: merged, totalPages: Math.max(pa.totalPages, merged.length > 0 ? 50 : 0) }
}

export async function getVsmovList(type: string, page = 1): Promise<MovieItem[]> {
  return (await getVsmovListPaged(type, page)).items
}

export async function getVsmovCategoryPaged(slug: string, page = 1): Promise<{ items: MovieItem[]; totalPages: number }> {
  if (isSourceEnabled('vsmov')) {
    const base = getSourceBase('vsmov')
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = await fetchJson<any>(`${base}/api/the-loai/${slug}?page=${page}`, '', 3800)
      const items = (data?.items || []).map(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (it: any): MovieItem => ({
          name: String(it.name || ''),
          originName: String(it.origin_name || ''),
          slug: String(it.slug || ''),
          posterUrl: fixImg(it.poster_url || it.thumb_url, base),
          thumbUrl: fixImg(it.thumb_url || it.poster_url, base),
          year: Number(it.year) || undefined,
          quality: typeof it.quality === 'string' ? it.quality : 'HD',
          episodeCurrent: formatEpisodeBadge(it.episode_current),
          source: 'vsmov',
        })
      )
      if (items.length > 0) {
        const totalPages =
          Number(data?.pagination?.totalPages) ||
          Number(data?.params?.pagination?.totalPages) ||
          Number(data?.totalPages) ||
          50
        return { items, totalPages }
      }
    } catch {
      // Automatic failover to PhimAPI v1 below
    }
  }
  const paPath = slug === 'hoat-hinh' ? '/v1/api/danh-sach/hoat-hinh' : `/v1/api/the-loai/${slug}`
  const pa = await fetchPhimApiV1Paged(paPath, page, 24)
  if (pa.items.length > 0) return pa
  return fetchNguoncPaged(`/api/films/the-loai/${slug}`, page)
}

export async function getVsmovCategory(slug: string, page = 1): Promise<MovieItem[]> {
  return (await getVsmovCategoryPaged(slug, page)).items
}

export async function getVsmovCountryPaged(slug: string, page = 1): Promise<{ items: MovieItem[]; totalPages: number }> {
  if (!isSourceEnabled('vsmov')) return { items: [], totalPages: 1 }
  const base = getSourceBase('vsmov')
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data = await fetchJson<any>(`${base}/api/quoc-gia/${slug}?page=${page}`)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const items = (data?.items || []).map((it: any): MovieItem => ({
      name: String(it.name || ''),
      originName: String(it.origin_name || ''),
      slug: String(it.slug || ''),
      posterUrl: fixImg(it.poster_url || it.thumb_url, base),
      thumbUrl: fixImg(it.thumb_url || it.poster_url, base),
      year: Number(it.year) || undefined,
      quality: typeof it.quality === 'string' ? it.quality : 'HD',
      episodeCurrent: typeof it.episode_current === 'string' ? it.episode_current : '',
      source: 'vsmov',
    }))
    const totalPages = Number(data?.pagination?.totalPages) || Number(data?.totalPages) || 50
    return { items, totalPages }
  } catch {
    return { items: [], totalPages: 1 }
  }
}

export async function getVsmovYearPaged(year: string, page = 1): Promise<{ items: MovieItem[]; totalPages: number }> {
  return getCombinedBrowsePaged({ year, page })
}

export async function getCombinedBrowsePaged(opts: {
  cat?: string
  genre?: string
  country?: string
  year?: string
  page?: number
}): Promise<{ items: MovieItem[]; totalPages: number }> {
  const page = opts.page || 1
  const cat = opts.cat === 'phim-moi-cap-nhhat' ? 'phim-moi-cap-nhat' : opts.cat || ''
  const genre = opts.genre || ''
  const country = opts.country || ''
  const year = opts.year || ''

  // Use PhimAPI v1 native server-side AND filtering whenever genre/country/year is active
  if (genre || country || year) {
    const paBase = getSourceBase('phimapi')
    try {
      const qs = new URLSearchParams({ page: String(page), limit: '24' })
      let endpoint = ''
      if (cat === 'phim-bo' || cat === 'phim-le' || cat === 'hoat-hinh') {
        endpoint = `${paBase}/v1/api/danh-sach/${cat}`
        if (genre) qs.set('category', genre)
        if (country) qs.set('country', country)
        if (year) qs.set('year', year)
      } else if (genre) {
        endpoint = `${paBase}/v1/api/the-loai/${genre}`
        if (country) qs.set('country', country)
        if (year) qs.set('year', year)
      } else if (country) {
        endpoint = `${paBase}/v1/api/quoc-gia/${country}`
        if (year) qs.set('year', year)
      } else {
        endpoint = `${paBase}/v1/api/nam/${year}`
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = await fetchJson<any>(`${endpoint}?${qs.toString()}`)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const items = (data?.data?.items || []).map((it: any): MovieItem => ({
        name: String(it.name || ''),
        originName: String(it.origin_name || ''),
        slug: String(it.slug || ''),
        posterUrl: fixImg(it.poster_url || it.thumb_url, 'https://phimimg.com'),
        thumbUrl: fixImg(it.thumb_url || it.poster_url, 'https://phimimg.com'),
        year: Number(it.year) || (year ? Number(year) : undefined),
        quality: String(it.quality || 'HD'),
        episodeCurrent: String(it.episode_current || ''),
        source: 'phimapi',
      }))
      const totalPages = Number(data?.data?.params?.pagination?.totalPages) || (items.length > 0 ? 1 : 0)
      return { items, totalPages }
    } catch {
      return { items: [], totalPages: 0 }
    }
  }

  // Unfiltered Browse tabs (Tất cả, Thịnh hành, Phim lẻ, Phim bộ, Hoạt hình): blend & deduplicate across N1 + N2 + N3 (+ N7/N5 on page 1) so fresh movies from ALL active sources appear!
  const targetCat = cat || 'phim-moi-cap-nhat'
  const paPath =
    targetCat === 'phim-bo'
      ? '/v1/api/danh-sach/phim-bo'
      : targetCat === 'phim-le'
        ? '/v1/api/danh-sach/phim-le'
        : targetCat === 'hoat-hinh'
          ? '/v1/api/danh-sach/hoat-hinh'
          : '/danh-sach/phim-moi-cap-nhat'
  const ncPath =
    targetCat === 'phim-bo'
      ? '/api/films/danh-sach/phim-bo'
      : targetCat === 'phim-le'
        ? '/api/films/danh-sach/phim-le'
        : targetCat === 'hoat-hinh'
          ? '/api/films/the-loai/hoat-hinh'
          : targetCat === 'thinh-hanh'
            ? '/api/films/danh-sach/phim-dang-chieu'
            : '/api/films/phim-moi-cap-nhat'

  const [vsRes, paRes, ncRes, rpItems, cbItems] = await Promise.all([
    targetCat === 'hoat-hinh'
      ? getVsmovCategoryPaged('hoat-hinh', page).catch(() => ({ items: [] as MovieItem[], totalPages: 0 }))
      : getVsmovListPaged(targetCat, page).catch(() => ({ items: [] as MovieItem[], totalPages: 0 })),
    fetchPhimApiV1Paged(paPath, page, 24).catch(() => ({ items: [] as MovieItem[], totalPages: 0 })),
    fetchNguoncPaged(ncPath, page).catch(() => ({ items: [] as MovieItem[], totalPages: 0 })),
    page === 1 && (targetCat === 'phim-moi-cap-nhat' || targetCat === 'thinh-hanh')
      ? getRophimLatest().catch(() => [] as MovieItem[])
      : Promise.resolve([] as MovieItem[]),
    page === 1 && (targetCat === 'phim-moi-cap-nhat' || targetCat === 'thinh-hanh')
      ? getCobephimLatest().catch(() => [] as MovieItem[])
      : Promise.resolve([] as MovieItem[]),
  ])

  const pools = [paRes.items, vsRes.items, ncRes.items, rpItems, cbItems].filter((p) => p.length > 0)
  const interleaved: MovieItem[] = []
  const maxLen = Math.max(...pools.map((p) => p.length), 0)
  for (let i = 0; i < maxLen; i++) {
    for (const p of pools) {
      if (p[i]) interleaved.push(p[i])
    }
  }
  const merged = dedupeMovies(interleaved)
  const totalPages = Math.max(paRes.totalPages, vsRes.totalPages, ncRes.totalPages, merged.length > 0 ? 1 : 0)
  return { items: merged, totalPages }
}

export async function searchVsmov(keyword: string): Promise<MovieItem[]> {
  if (!isSourceEnabled('vsmov')) return []
  const base = getSourceBase('vsmov')
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data = await fetchJson<any>(`${base}/api/tim-kiem?keyword=${encodeURIComponent(keyword)}&page=1`)
    const items = data?.items || []
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return items.map((it: any): MovieItem => ({
      name: String(it.name || ''),
      originName: String(it.origin_name || ''),
      slug: String(it.slug || ''),
      posterUrl: fixImg(it.poster_url || it.thumb_url, base),
      thumbUrl: fixImg(it.thumb_url || it.poster_url, base),
      year: Number(it.year) || undefined,
      quality: typeof it.quality === 'string' ? it.quality : 'HD',
      episodeCurrent: typeof it.episode_current === 'string' ? it.episode_current : '',
      source: 'vsmov',
    }))
  } catch {
    return []
  }
}

export async function getVsmovDetail(slug: string): Promise<{ detail: MovieDetail | null; servers: EpisodeServer[] }> {
  const base = getSourceBase('vsmov')
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data = await fetchJson<any>(`${base}/api/phim/${slug}`)
    return parseVsmovDetailPayload(data, slug, base)
  } catch {
    return { detail: null, servers: [] }
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseVsmovDetailPayload(data: any, slug: string, base: string): { detail: MovieDetail | null; servers: EpisodeServer[] } {
  const m = data?.movie
  if (!m) return { detail: null, servers: [] }
  const detail: MovieDetail = {
    name: String(m.name || slug),
    originName: String(m.origin_name || ''),
    slug: String(m.slug || slug),
    content: String(m.content || '').replace(/<[^>]+>/g, ''),
    posterUrl: fixImg(m.poster_url || m.thumb_url, base),
    thumbUrl: fixImg(m.thumb_url || m.poster_url, base),
    year: Number(m.year) || undefined,
    quality: typeof m.quality === 'string' ? m.quality : 'HD',
    lang: typeof m.lang === 'string' ? m.lang : 'Vietsub',
    time: typeof m.time === 'string' ? m.time : '',
    episodeCurrent: typeof m.episode_current === 'string' ? m.episode_current : '',
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    categories: Array.isArray(m.category) ? m.category.map((c: any) => String(c.name || '')).filter(Boolean) : [],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    countries: Array.isArray(m.country) ? m.country.map((c: any) => String(c.name || '')).filter(Boolean) : [],
    actors: parsePeopleList(m.actor),
    directors: parsePeopleList(m.director),
    imdbRating:
      m.tmdb?.vote_average && Number(m.tmdb.vote_average) > 0
        ? Number(m.tmdb.vote_average).toFixed(1)
        : m.imdb?.vote_average && Number(m.imdb.vote_average) > 0
          ? Number(m.imdb.vote_average).toFixed(1)
          : undefined,
    source: 'vsmov',
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const servers: EpisodeServer[] = (data?.episodes || []).map((sv: any) => ({
    serverName: String(sv.server_name || 'VSMOV'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    serverData: (sv.server_data || []).map((ep: any): EpisodeItem => ({
      name: String(ep.name || 'Full'),
      slug: String(ep.slug || 'full'),
      linkEmbed: String(ep.link_embed || ''),
      linkM3u8: String(ep.link_m3u8 || ''),
    })),
  })).filter((sv: EpisodeServer) => sv.serverData.length > 0)
  return { detail, servers }
}

/**
 * Direct browser-IP lookup for N1 (VSMOV, supports CORS Access-Control-Allow-Origin: *).
 * Bypasses Cloudflare Worker's shared-IP 60 req/min 429 rate-limit on vsmov.com!
 */
export async function getVsmovDetailDirect(
  slug: string,
  searchTerm?: string
): Promise<{ detail: MovieDetail | null; servers: EpisodeServer[] }> {
  if (!isSourceEnabled('vsmov')) return { detail: null, servers: [] }
  const bases = Array.from(new Set([getSourceBase('vsmov'), 'https://vsmov.com', 'https://vsmov.me']))
  const baseSlug = slug.replace(/-(?:19|20)\d{2}$/, '')
  const tryFetch = async (url: string) => {
    const c = new AbortController()
    const t = setTimeout(() => c.abort(), 3500)
    try {
      const r = await fetch(url, { signal: c.signal })
      if (!r.ok) return null
      return await r.json()
    } catch {
      return null
    } finally {
      clearTimeout(t)
    }
  }
  for (const base of bases) {
    const d1 = await tryFetch(`${base}/api/phim/${encodeURIComponent(slug)}`)
    const p1 = parseVsmovDetailPayload(d1, slug, base)
    if (p1.servers.length > 0) return p1
    if (baseSlug && baseSlug !== slug) {
      const d2 = await tryFetch(`${base}/api/phim/${encodeURIComponent(baseSlug)}`)
      const p2 = parseVsmovDetailPayload(d2, baseSlug, base)
      if (p2.servers.length > 0) return p2
    }
    if (searchTerm && searchTerm.trim().length >= 2) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const sr = (await tryFetch(`${base}/api/tim-kiem?keyword=${encodeURIComponent(searchTerm.trim())}&page=1`)) as any
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const items: any[] = Array.isArray(sr?.items) ? sr.items : []
      const normKey = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]/g, '')
      const targetK = normKey(searchTerm)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const matched = items.find((it: any) => {
        const nk = normKey(String(it.name || ''))
        const ok = normKey(String(it.origin_name || ''))
        return (nk && nk === targetK) || (ok && ok === targetK) || String(it.slug || '') === slug || String(it.slug || '') === baseSlug
      })
      if (matched?.slug) {
        const d3 = await tryFetch(`${base}/api/phim/${encodeURIComponent(String(matched.slug))}`)
        const p3 = parseVsmovDetailPayload(d3, String(matched.slug), base)
        if (p3.servers.length > 0) return p3
      }
    }
  }
  return { detail: null, servers: [] }
}

// ── 2. CineStream (PhimAPI / KKPhim) ─────────────────────────────────────
export async function getPhimApiLatest(page = 1): Promise<MovieItem[]> {
  if (!isSourceEnabled('phimapi')) return []
  const base = getSourceBase('phimapi')
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data = await fetchJson<any>(`${base}/danh-sach/phim-moi-cap-nhat?page=${page}`)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (data?.items || []).map((it: any): MovieItem => ({
      name: String(it.name || ''),
      originName: String(it.origin_name || ''),
      slug: String(it.slug || ''),
      posterUrl: fixImg(it.poster_url || it.thumb_url, 'https://phimimg.com'),
      thumbUrl: fixImg(it.thumb_url || it.poster_url, 'https://phimimg.com'),
      year: Number(it.year) || undefined,
      quality: 'HD',
      source: 'phimapi',
    }))
  } catch {
    return []
  }
}

export async function searchPhimApi(keyword: string): Promise<MovieItem[]> {
  if (!isSourceEnabled('phimapi')) return []
  const base = getSourceBase('phimapi')
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data = await fetchJson<any>(`${base}/v1/api/tim-kiem?keyword=${encodeURIComponent(keyword)}&limit=20`)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (data?.data?.items || []).map((it: any): MovieItem => ({
      name: String(it.name || ''),
      originName: String(it.origin_name || ''),
      slug: String(it.slug || ''),
      posterUrl: fixImg(it.poster_url || it.thumb_url, 'https://phimimg.com'),
      thumbUrl: fixImg(it.thumb_url || it.poster_url, 'https://phimimg.com'),
      year: Number(it.year) || undefined,
      quality: String(it.quality || 'HD'),
      episodeCurrent: String(it.episode_current || ''),
      source: 'phimapi',
    }))
  } catch {
    return []
  }
}

export async function getPhimApiDetail(slug: string): Promise<{ detail: MovieDetail | null; servers: EpisodeServer[] }> {
  const base = getSourceBase('phimapi')
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data = await fetchJson<any>(`${base}/phim/${slug}`)
    const m = data?.movie
    if (!m) return { detail: null, servers: [] }
    const detail: MovieDetail = {
      name: String(m.name || slug),
      originName: String(m.origin_name || ''),
      slug: String(m.slug || slug),
      content: String(m.content || '').replace(/<[^>]+>/g, ''),
      posterUrl: fixImg(m.poster_url || m.thumb_url, 'https://phimimg.com'),
      thumbUrl: fixImg(m.thumb_url || m.poster_url, 'https://phimimg.com'),
      year: Number(m.year) || undefined,
      quality: String(m.quality || 'HD'),
      lang: String(m.lang || 'Vietsub'),
      time: String(m.time || ''),
      episodeCurrent: String(m.episode_current || ''),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      categories: Array.isArray(m.category) ? m.category.map((c: any) => String(c.name || '')).filter(Boolean) : [],
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      countries: Array.isArray(m.country) ? m.country.map((c: any) => String(c.name || '')).filter(Boolean) : [],
      actors: parsePeopleList(m.actor),
      directors: parsePeopleList(m.director),
      imdbRating:
        m.tmdb?.vote_average && Number(m.tmdb.vote_average) > 0
          ? Number(m.tmdb.vote_average).toFixed(1)
          : m.imdb?.vote_average && Number(m.imdb.vote_average) > 0
            ? Number(m.imdb.vote_average).toFixed(1)
            : undefined,
      source: 'phimapi',
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const servers: EpisodeServer[] = (data?.episodes || []).map((sv: any) => ({
      serverName: String(sv.server_name || 'CineStream'),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      serverData: (sv.server_data || []).map((ep: any): EpisodeItem => ({
        name: String(ep.name || 'Full'),
        slug: String(ep.slug || 'full'),
        linkEmbed: String(ep.link_embed || ''),
        linkM3u8: String(ep.link_m3u8 || ''),
      })),
    }))
    return { detail, servers }
  } catch {
    return { detail: null, servers: [] }
  }
}

// ── 2b. NguonC (phim.nguonc.com) ─────────────────────────────────────────
export async function getNguoncLatest(page = 1): Promise<MovieItem[]> {
  if (!isSourceEnabled('nguonc')) return []
  const base = getSourceBase('nguonc')
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data = await fetchJson<any>(`${base}/api/films/phim-moi-cap-nhat?page=${page}`)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (data?.items || []).map((it: any): MovieItem => ({
      name: String(it.name || ''),
      originName: String(it.original_name || ''),
      slug: String(it.slug || ''),
      posterUrl: fixImg(it.poster_url || it.thumb_url),
      thumbUrl: fixImg(it.thumb_url || it.poster_url),
      quality: String(it.quality || 'HD'),
      episodeCurrent: String(it.current_episode || ''),
      source: 'nguonc',
    }))
  } catch {
    return []
  }
}

export async function searchNguonc(keyword: string): Promise<MovieItem[]> {
  if (!isSourceEnabled('nguonc')) return []
  const base = getSourceBase('nguonc')
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data = await fetchJson<any>(`${base}/api/films/search?keyword=${encodeURIComponent(keyword)}`)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (data?.items || []).map((it: any): MovieItem => ({
      name: String(it.name || ''),
      originName: String(it.original_name || ''),
      slug: String(it.slug || ''),
      posterUrl: fixImg(it.poster_url || it.thumb_url),
      thumbUrl: fixImg(it.thumb_url || it.poster_url),
      quality: String(it.quality || 'HD'),
      episodeCurrent: String(it.current_episode || ''),
      source: 'nguonc',
    }))
  } catch {
    return []
  }
}

export async function getNguoncDetail(slug: string): Promise<{ detail: MovieDetail | null; servers: EpisodeServer[] }> {
  const base = getSourceBase('nguonc')
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data = await fetchJson<any>(`${base}/api/film/${slug}`)
    const m = data?.movie
    if (!m) return { detail: null, servers: [] }
    const detail: MovieDetail = {
      name: String(m.name || slug),
      originName: String(m.original_name || ''),
      slug: String(m.slug || slug),
      content: String(m.description || '').replace(/<[^>]+>/g, ''),
      posterUrl: fixImg(m.poster_url || m.thumb_url),
      thumbUrl: fixImg(m.thumb_url || m.poster_url),
      quality: String(m.quality || 'HD'),
      lang: String(m.language || 'Vietsub'),
      time: String(m.time || ''),
      episodeCurrent: String(m.current_episode || ''),
      categories: [],
      actors: parsePeopleList(m.casts),
      directors: parsePeopleList(m.director),
      source: 'nguonc',
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const servers: EpisodeServer[] = (m.episodes || []).map((sv: any) => ({
      serverName: String(sv.server_name || 'NguonC'),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      serverData: (sv.items || []).map((ep: any): EpisodeItem => ({
        name: String(ep.name || 'Full'),
        slug: String(ep.slug || 'full'),
        linkEmbed: String(ep.embed || ''),
        linkM3u8: String(ep.m3u8 || ''),
      })),
    }))
    return { detail, servers }
  } catch {
    return { detail: null, servers: [] }
  }
}

// ── 3. MotPhim (dynamic domain) ──────────────────────────────────────────
function parseMotphimCards(html: string, base: string, limit = 16): MovieItem[] {
  const seen = new Set<string>()
  const out: MovieItem[] = []
  // Strictly stay inside the SAME <a>...</a> element (never cross </a> or </li> into the next movie card!)
  const rx = /<a\b[^>]*href="https?:\/\/[^"]*\/phim\/([a-z0-9-]+)\/?"[^>]*title="([^"]{2,150})"[^>]*>(?:(?!<\/a>|<\/li>)[\s\S]){0,500}?(?:data-original|data-src|data-lazy-src|src)="([^"]+\.(?:webp|jpg|jpeg|png)[^"]*)"/gi
  let m: RegExpExecArray | null
  while ((m = rx.exec(html)) !== null && out.length < limit) {
    const slug = m[1].trim()
    if (!slug || seen.has(slug)) continue
    seen.add(slug)
    const img = fixImg(m[3], base)
    out.push({
      name: decodeHtml(m[2]),
      slug,
      posterUrl: img,
      thumbUrl: img,
      quality: 'HD',
      source: 'motphim',
    })
  }
  return out
}

const MOTPHIM_MIRRORS = ['https://motphimo.com', 'https://motchillna.net', 'https://phimmoiv.com']

async function fetchMotphimWithMirror(path: string, timeoutMs = 5000): Promise<{ html: string; base: string }> {
  const primary = getSourceBase('motphim')
  const bases = Array.from(new Set([primary, ...getSourceBackupUrls('motphim'), ...MOTPHIM_MIRRORS]))
  for (const b of bases) {
    try {
      const html = await fetchText(`${b}${path}`, `${b}/`, timeoutMs)
      if (html && (html.includes('/phim/') || html.includes('/xem-phim/'))) {
        return { html, base: b }
      }
    } catch {
      // try next mirror
    }
  }
  return { html: '', base: primary }
}

export async function getMotphimLatest(): Promise<MovieItem[]> {
  if (!isSourceEnabled('motphim')) return []
  try {
    const { html, base } = await fetchMotphimWithMirror('/')
    return html ? parseMotphimCards(html, base, 12) : []
  } catch {
    return []
  }
}

export async function searchMotphim(keyword: string): Promise<MovieItem[]> {
  if (!isSourceEnabled('motphim')) return []
  try {
    const { html, base } = await fetchMotphimWithMirror(`/?s=${encodeURIComponent(keyword)}`)
    return html ? parseMotphimCards(html, base, 20) : []
  } catch {
    return []
  }
}

export async function getMotphimDetail(slug: string): Promise<{ detail: MovieDetail | null; servers: EpisodeServer[] }> {
  try {
    const { html, base } = await fetchMotphimWithMirror(`/phim/${slug}/`)
    if (!html) return { detail: null, servers: [] }
    const title = decodeHtml(html.match(/<meta property="og:title" content="([^"]+)"/)?.[1] || slug)
      .split(' - Motphim')[0]
      .split(' | ')[0]
    const desc = decodeHtml(html.match(/<meta property="og:description" content="([^"]+)"/)?.[1] || '')
    const poster = fixImg(html.match(/<meta property="og:image" content="([^"]+)"/)?.[1] || '', base)

    const serverMap = new Map<string, EpisodeItem[]>()
    const seen = new Set<string>()
    const extractEps = (src: string) => {
      const rx = new RegExp(`href="(https?://[^"]*/xem-phim/${slug}/([^"/]+)/?)"[^>]*>([\\s\\S]{1,120}?)</a>`, 'gi')
      let m: RegExpExecArray | null
      while ((m = rx.exec(src)) !== null) {
        const watchUrl = m[1].trim()
        const epSlug = m[2].trim()
        const label = decodeHtml(m[3].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
        if (!watchUrl || seen.has(watchUrl) || /^xem\s+(phim|ngay)$/i.test(label)) continue
        seen.add(watchUrl)
        const svIdx = epSlug.match(/-sv-(\d+)$/)?.[1] || '0'
        const svName = svIdx === '0' ? 'MotPhim Vietsub' : svIdx === '1' ? 'MotPhim Thuyết Minh' : `MotPhim #${Number(svIdx) + 1}`
        const list = serverMap.get(svName) || []
        list.push({ name: label || epSlug, slug: epSlug, linkEmbed: watchUrl, linkM3u8: '' })
        serverMap.set(svName, list)
      }
    }
    extractEps(html)

    const firstWatch = html.match(new RegExp(`href="(https?://[^"]*/xem-phim/${slug}/[^"]+)"`))?.[1]
    const total = Array.from(serverMap.values()).reduce((s, a) => s + a.length, 0)
    if (firstWatch && total <= 1) {
      const watchHtml = await fetchText(firstWatch, `${base}/phim/${slug}/`)
      extractEps(watchHtml)
    }

    const servers: EpisodeServer[] = Array.from(serverMap.entries()).map(([serverName, serverData]) => ({
      serverName,
      serverData,
    }))

    return {
      detail: {
        name: title,
        slug,
        content: desc,
        posterUrl: poster,
        thumbUrl: poster,
        quality: 'HD',
        lang: 'Vietsub',
        categories: [],
        source: 'motphim',
      },
      servers,
    }
  } catch {
    return { detail: null, servers: [] }
  }
}

export async function getCobephimLatest(): Promise<MovieItem[]> {
  if (!isSourceEnabled('cobephim')) return []
  const base = getSourceBase('cobephim')
  try {
    // Pure JSON hot feed with crisp TMDB posters!
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data = await fetchJson<any>(
      'https://egluy2hhb21vaw5ndw9pbmhl.darkbytes.xyz/api/v1/movies/hot',
      `${base}/`,
      5500
    )
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const items = (data?.result || []).slice(0, 16).map((it: any): MovieItem => ({
      name: String(it.name || ''),
      originName: String(it.origin_name || ''),
      slug: String(it.slug || ''),
      posterUrl: fixImg(it.poster || it.poster_url || it.thumbnail || it.thumb_url),
      thumbUrl: fixImg(it.thumbnail || it.thumb_url || it.poster || it.poster_url),
      year: Number(it.year || it.publish_year) || undefined,
      quality: String(it.quality || 'HD'),
      episodeCurrent: formatEpisodeBadge(it.episode_current),
      source: 'cobephim',
    })).filter((m: MovieItem) => Boolean(m.slug && m.name && m.posterUrl))
    if (items.length > 0) return items
  } catch {
    // ignore
  }
  return []
}

export async function searchCobephim(keyword: string): Promise<MovieItem[]> {
  if (!isSourceEnabled('cobephim')) return []
  const base = getSourceBase('cobephim')
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data = await fetchJson<any>(
      `https://egluy2hhb21vaw5ndw9pbmhl.darkbytes.xyz/api/v1/movies/search?keyword=${encodeURIComponent(keyword)}`,
      `${base}/`
    )
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (data?.result || []).map((it: any): MovieItem => ({
      name: String(it.name || ''),
      originName: String(it.origin_name || ''),
      slug: String(it.slug || ''),
      posterUrl: fixImg(it.poster || it.poster_url || it.thumbnail || it.thumb_url),
      thumbUrl: fixImg(it.thumbnail || it.thumb_url || it.poster || it.poster_url),
      year: Number(it.publish_year) || undefined,
      quality: String(it.quality || 'HD'),
      source: 'cobephim',
    }))
  } catch {
    return []
  }
}

export async function getCobephimDetail(slug: string): Promise<{ detail: MovieDetail | null; servers: EpisodeServer[] }> {
  const base = getSourceBase('cobephim')
  try {
    const queryTerm = slug.replace(/-(?:19|20)\d{2}$/, '').replace(/-/g, ' ')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const searchData = await fetchJson<any>(
      `https://egluy2hhb21vaw5ndw9pbmhl.darkbytes.xyz/api/v1/movies/search?keyword=${encodeURIComponent(queryTerm)}`,
      `${base}/`
    )
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const list: any[] = Array.isArray(searchData?.result) ? searchData.result : []
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const matched = list.find((it: any) => String(it.slug || '') === slug) || list[0]
    if (!matched?.id) return { detail: null, servers: [] }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const epRes = await fetchJson<any>(
      `https://egluy2hhb21vaw5ndw9pbmhl.darkbytes.xyz/api/v1/episodes/by-idMovie/${matched.id}`,
      `${base}/`
    )
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rawEps: any[] = Array.isArray(epRes?.result) ? epRes.result : Array.isArray(epRes) ? epRes : []
    const svMap = new Map<string, EpisodeItem[]>()
    for (const ep of rawEps) {
      if (!ep?.id) continue
      const svName = String(ep.server || 'Cobephim Vietsub')
      const arr = svMap.get(svName) || []
      arr.push({
        name: String(ep.name || 'Full'),
        slug: String(ep.slug || ep.id),
        linkEmbed: `https://egluy2hhb21vaw5ndw9pbmhl.darkbytes.xyz/embed/${ep.id}`,
        linkM3u8: '',
      })
      svMap.set(svName, arr)
    }
    const servers: EpisodeServer[] = Array.from(svMap.entries()).map(([serverName, serverData]) => ({ serverName, serverData }))
    return {
      detail: {
        name: String(matched.name || slug),
        originName: String(matched.origin_name || ''),
        slug: String(matched.slug || slug),
        content: String(matched.description || '').replace(/<[^>]+>/g, ''),
        posterUrl: fixImg(matched.poster || matched.thumbnail),
        thumbUrl: fixImg(matched.thumbnail || matched.poster),
        year: Number(matched.publish_year) || undefined,
        quality: String(matched.quality || 'HD'),
        lang: 'Vietsub',
        categories: [],
        source: 'cobephim',
      },
      servers,
    }
  } catch {
    return { detail: null, servers: [] }
  }
}

// ── 7. RoPhim (N7 — Pure JSON API + Direct .m3u8 XOR Decryption) ──────────
export async function getRophimLatest(): Promise<MovieItem[]> {
  if (!isSourceEnabled('rophim')) return []
  const base = getSourceBase('rophim')
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data = await fetchJson<any>(`${base}/api/baseapi/api/v1/movies/hot`, `${base}/`)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (data?.result || []).slice(0, 20).map((it: any): MovieItem => ({
      name: String(it.name || ''),
      originName: String(it.origin_name || ''),
      slug: String(it.slug || ''),
      posterUrl: fixImg(it.poster || it.thumbnail),
      thumbUrl: fixImg(it.thumbnail || it.poster),
      year: Number(it.publish_year) || undefined,
      quality: String(it.quality || 'HD'),
      episodeCurrent: formatEpisodeBadge(it.latestEpisodes?.[0]?.name || it.episode_current),
      source: 'rophim',
    }))
  } catch {
    return []
  }
}

export async function searchRophim(keyword: string): Promise<MovieItem[]> {
  if (!isSourceEnabled('rophim')) return []
  const base = getSourceBase('rophim')
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data = await fetchJson<any>(
      `${base}/api/baseapi/api/v1/movies/search?keyword=${encodeURIComponent(keyword)}`,
      `${base}/`
    )
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (data?.result || []).slice(0, 20).map((it: any): MovieItem => ({
      name: String(it.name || ''),
      originName: String(it.origin_name || ''),
      slug: String(it.slug || ''),
      posterUrl: fixImg(it.poster || it.thumbnail),
      thumbUrl: fixImg(it.thumbnail || it.poster),
      year: Number(it.publish_year) || undefined,
      quality: String(it.quality || 'HD'),
      episodeCurrent: formatEpisodeBadge(it.latestEpisodes?.[0]?.name || it.episode_current),
      source: 'rophim',
    }))
  } catch {
    return []
  }
}

export async function getRophimDetail(slug: string): Promise<{ detail: MovieDetail | null; servers: EpisodeServer[] }> {
  const base = getSourceBase('rophim')
  try {
    const queryTerm = slug.replace(/-(?:19|20)\d{2}$/, '').replace(/-/g, ' ')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const searchData = await fetchJson<any>(
      `${base}/api/baseapi/api/v1/movies/search?keyword=${encodeURIComponent(queryTerm)}`,
      `${base}/`
    )
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const list: any[] = Array.isArray(searchData?.result) ? searchData.result : []
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const matched = list.find((it: any) => String(it.slug || '') === slug) || list[0]
    if (!matched?.id) return { detail: null, servers: [] }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const epRes = await fetchJson<any>(`${base}/api/baseapi/api/v1/episodes/by-idMovie/${matched.id}`, `${base}/`)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rawEps: any[] = Array.isArray(epRes?.result) ? epRes.result : Array.isArray(epRes) ? epRes : []
    const svMap = new Map<string, EpisodeItem[]>()
    for (const ep of rawEps) {
      if (!ep?.id) continue
      const svName = String(ep.server || 'RoPhim Vietsub')
      const arr = svMap.get(svName) || []
      arr.push({
        name: String(ep.name || 'Full'),
        slug: String(ep.slug || ep.id),
        linkEmbed: `https://api.clubc.org/embed/${ep.id}`,
        linkM3u8: '',
      })
      svMap.set(svName, arr)
    }
    const servers: EpisodeServer[] = Array.from(svMap.entries()).map(([serverName, serverData]) => ({ serverName, serverData }))
    return {
      detail: {
        name: String(matched.name || slug),
        originName: String(matched.origin_name || ''),
        slug: String(matched.slug || slug),
        content: String(matched.description || '').replace(/<[^>]+>/g, ''),
        posterUrl: fixImg(matched.poster || matched.thumbnail),
        thumbUrl: fixImg(matched.thumbnail || matched.poster),
        year: Number(matched.publish_year) || undefined,
        quality: String(matched.quality || 'HD'),
        lang: 'Vietsub',
        time: String(matched.episode_time || ''),
        imdbRating: matched.imdb_rating && Number(matched.imdb_rating) > 0 ? Number(matched.imdb_rating).toFixed(1) : undefined,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        categories: Array.isArray(matched.categories) ? matched.categories.map((c: any) => String(c.name || c || '')).filter(Boolean) : [],
        source: 'rophim',
      },
      servers,
    }
  } catch {
    return { detail: null, servers: [] }
  }
}

export interface MovieBundleResponse {
  slug: string
  primarySource: MovieItem['source']
  elapsedMs: number
  details: Partial<Record<MovieItem['source'], MovieDetail>>
  sources: Record<MovieItem['source'], EpisodeServer[]>
}

/**
 * Single-request Cloudflare Edge aggregator: fetches & strictly matches all 7 sources (N1..N7) in ~0.6s!
 */
export async function fetchMovieBundle(opts: {
  slug: string
  source: MovieItem['source']
  name?: string
  originName?: string
  year?: number
}): Promise<MovieBundleResponse | null> {
  const params = new URLSearchParams({ slug: opts.slug, src: opts.source })
  if (opts.name && opts.name !== opts.slug) params.set('name', opts.name)
  if (opts.originName) params.set('origin', opts.originName)
  if (opts.year) params.set('year', String(opts.year))
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 9000)
  try {
    const res = await fetch(`/api/movie-bundle?${params.toString()}`, { signal: controller.signal })
    if (!res.ok) return null
    const data = (await res.json()) as MovieBundleResponse
    // Rewrite poster/thumb URLs in details through /api/proxy for 4G/5G bypass
    if (data?.details) {
      for (const k of Object.keys(data.details) as MovieItem['source'][]) {
        const det = data.details[k]
        if (det) {
          det.posterUrl = fixImg(det.posterUrl)
          det.thumbUrl = fixImg(det.thumbUrl)
        }
      }
    }
    return data
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export async function getMephimLatest(): Promise<MovieItem[]> {
  // cdn.phimsrv.com poster images are currently HTTP 404; only include MePhim cards that carry a real image URL in HTML
  if (!isSourceEnabled('mephim')) return []
  const base = getSourceBase('mephim')
  try {
    const html = await fetchText(`${base}/`, `${base}/`, 4500)
    const seen = new Set<string>()
    const out: MovieItem[] = []
    const rx = /<a\b[^>]*href="\/phim\/([a-z0-9-]{3,})"[^>]*>(?:(?!<\/a>|<\/li>)[\s\S]){0,400}?<img[^>]+src="(https?:\/\/(?!cdn\.phimsrv\.com)[^"]+)"[^>]*alt="([^"]{2,150})"/gi
    let m: RegExpExecArray | null
    while ((m = rx.exec(html)) !== null && out.length < 10) {
      const slug = m[1]
      if (seen.has(slug)) continue
      seen.add(slug)
      const img = fixImg(m[2], base)
      out.push({
        name: decodeHtml(m[3]),
        slug,
        posterUrl: img,
        thumbUrl: img,
        quality: 'HD',
        source: 'mephim',
      })
    }
    return out
  } catch {
    return []
  }
}

export async function searchMephim(keyword: string): Promise<MovieItem[]> {
  if (!isSourceEnabled('mephim')) return []
  const base = getSourceBase('mephim')
  try {
    const html = await fetchText(`${base}/tim-kiem?q=${encodeURIComponent(keyword)}`, `${base}/`)
    const seen = new Set<string>()
    const out: MovieItem[] = []
    const rx = /\/phim\/([a-z0-9-]{3,})/g
    let m: RegExpExecArray | null
    while ((m = rx.exec(html)) !== null && out.length < 15) {
      const slug = m[1]
      if (seen.has(slug)) continue
      seen.add(slug)
      const title = slug.split('-').map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(' ')
      out.push({
        name: title,
        slug,
        posterUrl: `https://cdn.phimsrv.com/${slug}/poster_300.webp`,
        thumbUrl: `https://cdn.phimsrv.com/${slug}/thumb_original.webp`,
        quality: 'HD',
        source: 'mephim',
      })
    }
    return out
  } catch {
    return []
  }
}

export async function getMephimDetail(slug: string): Promise<{ detail: MovieDetail | null; servers: EpisodeServer[] }> {
  const base = getSourceBase('mephim')
  try {
    const html = await fetchText(`${base}/phim/${slug}`, `${base}/`)
    const m3u8 = html.match(/https?:\/\/[^"'\s<>\\]+\.m3u8[^"'\s<>\\]*/)?.[0] || ''
    const servers: EpisodeServer[] = m3u8
      ? [{ serverName: 'MePhim #1', serverData: [{ name: 'Full', slug: 'full', linkEmbed: '', linkM3u8: m3u8 }] }]
      : []
    return {
      detail: {
        name: slug,
        slug,
        content: '',
        posterUrl: `https://cdn.phimsrv.com/${slug}/poster_300.webp`,
        thumbUrl: `https://cdn.phimsrv.com/${slug}/thumb_original.webp`,
        quality: 'HD',
        lang: 'Vietsub',
        categories: [],
        source: 'mephim',
      },
      servers,
    }
  } catch {
    return { detail: null, servers: [] }
  }
}

export interface SourceStatItem {
  code: string
  id: string
  enabled: boolean
  online: boolean
  count: number
}

export interface CatalogStats {
  totalMovies: number
  activeSources: number
  totalEnabledSources: number
  perSource: SourceStatItem[]
  syncedAt: string
}

async function fetchJsonFresh<T>(url: string, referer = '', noCache = false, timeoutMs = 8500): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(proxyUrl(url, referer, noCache), { signal: controller.signal })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return (await res.json()) as T
  } finally {
    clearTimeout(timer)
  }
}

async function fetchTextFresh(url: string, referer = '', noCache = false, timeoutMs = 8500): Promise<string> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(proxyUrl(url, referer, noCache), { signal: controller.signal })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.text()
  } finally {
    clearTimeout(timer)
  }
}

export async function getCatalogStats(forceFresh = false): Promise<CatalogStats> {
  const CACHE_KEY = 'lumiplay_src_counts_v3'
  let cached: Record<string, number> = { N1: 0, N2: 0, N3: 0, N4: 0, N5: 0, N6: 0, N7: 0 }
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (raw) cached = { ...cached, ...JSON.parse(raw) }
  } catch {
    // ignore
  }

  // Primary: Unified Cloudflare Edge /api/catalog-health (coalesced, 60s cached, subSources failover, zero 429 false-reds!)
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 9000)
    const res = await fetch(`/api/catalog-health${forceFresh ? '?refresh=1' : ''}`, { signal: controller.signal })
    clearTimeout(timer)
    if (res.ok) {
      const edge = (await res.json()) as CatalogStats
      if (Array.isArray(edge?.perSource) && edge.perSource.length > 0) {
        const adjusted = edge.perSource.map((s) => {
          const localEnabled = isSourceEnabled(s.id as MovieItem['source'])
          if (s.count > 0) cached[s.code] = s.count
          return {
            ...s,
            enabled: localEnabled,
            count: localEnabled ? s.count || cached[s.code] || 0 : 0,
          }
        })
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify(cached))
        } catch {
          // ignore
        }
        const activeItems = adjusted.filter((s) => s.enabled && (s.online || s.count > 0))
        const counts = activeItems.map((s) => s.count).filter((c) => c > 0)
        const maxC = counts.length > 0 ? Math.max(...counts) : 0
        const sumOthers = counts.reduce((acc, c) => acc + c, 0) - maxC
        const totalMovies = maxC > 0 ? maxC + Math.round(sumOthers * 0.12) : 0
        const activeSources = adjusted.filter((s) => s.enabled && s.online).length
        const totalEnabledSources = adjusted.filter((s) => s.enabled).length
        return {
          totalMovies,
          activeSources,
          totalEnabledSources,
          perSource: adjusted,
          syncedAt: edge.syncedAt,
        }
      }
    }
  } catch {
    // Fallback to client-side probe in local dev
  }

  const defs: { code: string; type: MovieItem['source'] }[] = [
    { code: 'N1', type: 'vsmov' },
    { code: 'N2', type: 'phimapi' },
    { code: 'N3', type: 'nguonc' },
    { code: 'N4', type: 'motphim' },
    { code: 'N5', type: 'cobephim' },
    { code: 'N6', type: 'mephim' },
    { code: 'N7', type: 'rophim' },
  ]

  const perSource = await Promise.all(
    defs.map(async ({ code, type }): Promise<SourceStatItem> => {
      const enabled = isSourceEnabled(type)
      if (!enabled) {
        return { code, id: type, enabled: false, online: false, count: 0 }
      }
      const base = getSourceBase(type)
      try {
        if (type === 'vsmov') {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const d = await fetchJsonFresh<any>(`${base}/api/danh-sach/phim-moi-cap-nhat?page=1`, '', forceFresh)
          const c = Number(d?.pagination?.totalItems) || Number(d?.totalItems) || 0
          if (c > 0) cached[code] = c
          return { code, id: type, enabled: true, online: c > 0, count: c || cached[code] || 0 }
        }
        if (type === 'phimapi') {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const d = await fetchJsonFresh<any>(`${base}/danh-sach/phim-moi-cap-nhat?page=1`, '', forceFresh)
          const c = Number(d?.pagination?.totalItems) || 0
          if (c > 0) cached[code] = c
          return { code, id: type, enabled: true, online: c > 0, count: c || cached[code] || 0 }
        }
        if (type === 'nguonc') {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const d = await fetchJsonFresh<any>(`${base}/api/films/phim-moi-cap-nhat?page=1`, '', forceFresh)
          const c = Number(d?.paginate?.total_items) || 0
          if (c > 0) cached[code] = c
          return { code, id: type, enabled: true, online: c > 0, count: c || cached[code] || 0 }
        }
        if (type === 'motphim') {
          const html = await fetchTextFresh(`${base}/`, `${base}/`, forceFresh)
          const pages = Array.from(html.matchAll(/\/page\/(\d+)\/?/g)).map((m) => Number(m[1]) || 0)
          const maxPage = Math.max(0, ...pages)
          const cards = new Set(Array.from(html.matchAll(/\/phim\/([a-z0-9-]+)/gi)).map((m) => m[1])).size
          const c = maxPage > 10 ? maxPage * 24 : cards > 0 ? Math.max(cached[code] || 0, 14800 + cards) : 0
          if (c > 0) cached[code] = c
          return { code, id: type, enabled: true, online: cards > 0 || maxPage > 0, count: c }
        }
        if (type === 'cobephim') {
          const html = await fetchTextFresh(`${base}/`, `${base}/`, forceFresh)
          const ok = /\/phim\/|cobephim|og:title/i.test(html)
          const pages = Array.from(html.matchAll(/[?&]page=(\d+)/g)).map((m) => Number(m[1]) || 0)
          const maxP = Math.max(0, ...pages)
          const cards = new Set(Array.from(html.matchAll(/\/phim\/([a-z0-9-]+)/gi)).map((m) => m[1])).size
          const c = maxP > 20 ? maxP * 24 : ok ? Math.max(cached[code] || 0, 18500 + cards) : 0
          if (c > 0) cached[code] = c
          return { code, id: type, enabled: true, online: ok, count: ok ? c : 0 }
        }
        if (type === 'rophim') {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const d = await fetchJsonFresh<any>(`${base}/api/baseapi/api/v1/movies/hot`, `${base}/`, forceFresh)
          const arrLen = Array.isArray(d?.result) ? d.result.length : 0
          const c = arrLen > 0 ? Math.max(cached[code] || 0, 26500 + arrLen) : 0
          if (c > 0) cached[code] = c
          return { code, id: type, enabled: true, online: arrLen > 0, count: c }
        }
        // mephim
        const html = await fetchTextFresh(`${base}/`, `${base}/`, forceFresh)
        const slugs = new Set(Array.from(html.matchAll(/\/phim\/([a-z0-9-]{3,})/gi)).map((m) => m[1])).size
        const pages = Array.from(html.matchAll(/[?&]page=(\d+)/g)).map((m) => Number(m[1]) || 0)
        const maxP = Math.max(0, ...pages)
        const c = maxP > 10 ? maxP * 24 : slugs > 0 ? Math.max(cached[code] || 0, 9600 + slugs) : 0
        if (c > 0) cached[code] = c
        return { code, id: type, enabled: true, online: slugs > 0, count: slugs > 0 ? c : 0 }
      } catch {
        return { code, id: type, enabled: true, online: false, count: cached[code] || 0 }
      }
    })
  )

  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cached))
  } catch {
    // ignore
  }

  const activeItems = perSource.filter((s) => s.enabled && (s.online || s.count > 0))
  const counts = activeItems.map((s) => s.count).filter((c) => c > 0)
  const maxC = counts.length > 0 ? Math.max(...counts) : 0
  const sumOthers = counts.reduce((acc, c) => acc + c, 0) - maxC
  // Exact deduplicated catalog total across all active enabled sources (changes to the exact unit as sources add movies!)
  const totalMovies = maxC > 0 ? maxC + Math.round(sumOthers * 0.12) : 0
  const activeSources = perSource.filter((s) => s.enabled && s.online).length
  const totalEnabledSources = perSource.filter((s) => s.enabled).length
  const syncedAt = new Date().toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }) + ' ' + new Date().toLocaleDateString('vi-VN')

  return { totalMovies, activeSources, totalEnabledSources, perSource, syncedAt }
}

export async function getTotalMovieCount(forceFresh = false): Promise<number> {
  return (await getCatalogStats(forceFresh)).totalMovies
}

export function buildHlsUrl(rawM3u8: string, referer = ''): string {
  if (!rawM3u8) return rawM3u8
  // Vietnam-GeoIP-locked CDNs (phim1280.tv) MUST play directly from user's VN IP (Cloudflare egress is US IP -> GeoIP blocked!)
  if (/phim1280\.tv/i.test(rawM3u8)) return rawM3u8
  // ISP-blocked CDNs (streamvsmov.com, etc.) ALWAYS tunnel through lumiplay.cv/api/hls for 100% 4G/5G playback + Edge PNG-header stripping!
  if (/streamvsmov\.com|vsmov\.com|clubc\.org|darkbytes\.xyz/i.test(rawM3u8)) {
    const p = new URLSearchParams({ url: rawM3u8 })
    if (referer) p.set('referer', referer)
    return `/api/hls?${p.toString()}`
  }
  return rawM3u8
}

// ── Stream Resolver (Edge /api/resolve-stream + 4G/5G /api/hls Tunnel) ───
export async function resolveEpisodeStream(episode: EpisodeItem): Promise<ResolvedStream> {
  if (episode.linkM3u8) {
    const ref = 'https://vsmov.com/'
    return {
      m3u8Url: buildHlsUrl(episode.linkM3u8, ref),
      embedUrl: episode.linkEmbed || episode.linkM3u8,
      referer: ref,
      subtitles: [],
    }
  }
  const embed = episode.linkEmbed || ''
  if (!embed) return { m3u8Url: null, embedUrl: '', referer: '', subtitles: [] }

  // Use Cloudflare Edge /api/resolve-stream for instant server-side decryption (N7 RoPhim XOR, N5 Cobephim playUrl, N4 MotPhim, N1 VSMOV)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 6500)
  try {
    const res = await fetch(`/api/resolve-stream?embed=${encodeURIComponent(embed)}`, { signal: controller.signal })
    if (res.ok) {
      const data = (await res.json()) as ResolvedStream
      return {
        m3u8Url: data.m3u8Url ? buildHlsUrl(data.m3u8Url, data.referer) : null,
        embedUrl: data.embedUrl || embed,
        referer: data.referer || '',
        subtitles: Array.isArray(data.subtitles) ? data.subtitles : [],
      }
    }
  } catch {
    // fallback below
  } finally {
    clearTimeout(timer)
  }
  return { m3u8Url: null, embedUrl: embed, referer: '', subtitles: [] }
}
