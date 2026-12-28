import { useEffect, useState } from 'react'
import { ArrowLeft, Heart, Play } from 'lucide-react'
import {
  getCobephimDetail,
  getCombinedBrowsePaged,
  getMephimDetail,
  getMotphimDetail,
  getNguoncDetail,
  getPhimApiDetail,
  getVsmovDetail,
  searchCobephim,
  searchMephim,
  searchMotphim,
  searchNguonc,
  searchPhimApi,
  searchVsmov,
} from '../api/movieSources'
import { isFavorite, loadHistory, toggleFavorite } from '../store/localStore'
import { MovieCard } from '../components/MovieCard'
import type { EpisodeServer, MovieDetail, MovieItem } from '../types/movie'
import { dedupeMovies, updatePageMeta } from '../utils/movieUtils'

interface Props {
  movie: MovieItem
  onBack: () => void
  onSelectMovie?: (movie: MovieItem) => void
  onPlay: (detail: MovieDetail, servers: EpisodeServer[], serverIdx: number, epIdx: number, posSec: number) => void
}

export interface CachedSources {
  vsmov: EpisodeServer[]
  phimapi: EpisodeServer[]
  nguonc: EpisodeServer[]
  motphim: EpisodeServer[]
  cobephim: EpisodeServer[]
  mephim: EpisodeServer[]
}

const sourceCache = new Map<string, CachedSources>()
let lastPlayedSources: { slug: string; sources: CachedSources } | null = null

export function getCachedMovieSources(slug: string): CachedSources | undefined {
  return sourceCache.get(slug) || (lastPlayedSources && lastPlayedSources.slug === slug ? lastPlayedSources.sources : lastPlayedSources?.sources)
}

function normStr(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function pickBestMatch(list: MovieItem[], targetName: string, targetOrigin: string, targetYear?: number): MovieItem | null {
  if (!list.length) return null
  const nName = normStr(targetName)
  const nOrigin = normStr(targetOrigin)
  let best: MovieItem | null = null
  let bestScore = -1
  for (const item of list.slice(0, 8)) {
    const iName = normStr(item.name || '')
    const iOrigin = normStr(item.originName || '')
    const iSlug = normStr((item.slug || '').replace(/-/g, ' '))
    let score = 0
    if (nName && (iName === nName || iSlug === nName)) score += 100
    else if (nName && (iName.includes(nName) || nName.includes(iName))) score += 60
    if (nOrigin && (iOrigin === nOrigin || iSlug === nOrigin)) score += 100
    else if (nOrigin && (iOrigin.includes(nOrigin) || nOrigin.includes(iOrigin))) score += 60
    if (targetYear && item.year && item.year === targetYear) score += 20
    if (score > bestScore) {
      bestScore = score
      best = item
    }
  }
  return bestScore >= 40 ? best : list[0]
}

export function DetailView({ movie, onBack, onSelectMovie, onPlay }: Props) {
  const cached = sourceCache.get(movie.slug)
  const [detail, setDetail] = useState<MovieDetail | null>(null)
  const [relatedMovies, setRelatedMovies] = useState<MovieItem[]>([])
  const [relatedHeading, setRelatedHeading] = useState<'Phim Liên Quan' | 'Có Thể Bạn Thích'>('Phim Liên Quan')
  const [expandDesc, setExpandDesc] = useState(false)
  const [epRangeIdx, setEpRangeIdx] = useState(0)
  const [epSearch, setEpSearch] = useState('')
  const [activeSource, setActiveSource] = useState<MovieItem['source']>(movie.source)
  const [vsmovServers, setVsmovServers] = useState<EpisodeServer[]>(cached?.vsmov || [])
  const [phimapiServers, setPhimapiServers] = useState<EpisodeServer[]>(cached?.phimapi || [])
  const [nguoncServers, setNguoncServers] = useState<EpisodeServer[]>(cached?.nguonc || [])
  const [motphimServers, setMotphimServers] = useState<EpisodeServer[]>(cached?.motphim || [])
  const [cobephimServers, setCobephimServers] = useState<EpisodeServer[]>(cached?.cobephim || [])
  const [mephimServers, setMephimServers] = useState<EpisodeServer[]>(cached?.mephim || [])
  const [selectedServer, setSelectedServer] = useState(0)
  const [loading, setLoading] = useState(true)
  const [matchingMore, setMatchingMore] = useState(false)
  const [fav, setFav] = useState(() => isFavorite(movie.slug))

  const saved = loadHistory().find((h) => h.slug === movie.slug)

  useEffect(() => {
    const titleName = detail?.name || movie.name
    const yearStr = detail?.year || movie.year ? ` (${detail?.year || movie.year})` : ''
    const title = `${titleName}${yearStr} — Xem phim Vietsub/Thuyết minh | LumiPlay`
    const desc =
      detail?.content?.slice(0, 160) ||
      `Xem phim ${titleName}${yearStr} Vietsub, Thuyết minh chất lượng cao miễn phí trên LumiPlay.`
    updatePageMeta({
      title,
      description: desc,
      image: detail?.posterUrl || detail?.thumbUrl || movie.posterUrl || movie.thumbUrl,
      url: window.location.href,
    })
  }, [detail, movie])

  useEffect(() => {
    let cancelled = false
    const hit = sourceCache.get(movie.slug)
    setLoading(true)
    setVsmovServers(hit?.vsmov || [])
    setPhimapiServers(hit?.phimapi || [])
    setNguoncServers(hit?.nguonc || [])
    setMotphimServers(hit?.motphim || [])
    setCobephimServers(hit?.cobephim || [])
    setMephimServers(hit?.mephim || [])
    setSelectedServer(0)

    ;(async () => {
      const targetSlug = movie.slug
      const baseSlug = targetSlug.replace(/-(?:19|20)\d{2}$/, '')
      const yearSlug = movie.year && !targetSlug.endsWith(`-${movie.year}`) ? `${targetSlug}-${movie.year}` : ''

      // Fire ALL 6 sources in PARALLEL immediately (use baseSlug for secondary sources to strip wrong -2026 suffixes!)
      const primaryPromise =
        movie.source === 'phimapi'
          ? getPhimApiDetail(targetSlug)
          : movie.source === 'nguonc'
            ? getNguoncDetail(targetSlug)
            : movie.source === 'motphim'
              ? getMotphimDetail(targetSlug)
              : getVsmovDetail(targetSlug)

      const parallelDirect = {
        vsmov: movie.source === 'vsmov' ? primaryPromise : getVsmovDetail(baseSlug),
        phimapi: movie.source === 'phimapi' ? primaryPromise : getPhimApiDetail(baseSlug),
        nguonc: movie.source === 'nguonc' ? primaryPromise : getNguoncDetail(baseSlug),
        motphim: movie.source === 'motphim' ? primaryPromise : getMotphimDetail(baseSlug),
        cobephim: getCobephimDetail(baseSlug),
        mephim: getMephimDetail(baseSlug),
      }

      // Show page as soon as primary source responds
      const primaryRes = await primaryPromise
      if (cancelled) return
      const primaryDetail = primaryRes.detail
      setDetail(primaryDetail)
      setActiveSource(movie.source)
      const acc: CachedSources = {
        vsmov: hit?.vsmov || [],
        phimapi: hit?.phimapi || [],
        nguonc: hit?.nguonc || [],
        motphim: hit?.motphim || [],
        cobephim: hit?.cobephim || [],
        mephim: hit?.mephim || [],
      }
      if (movie.source === 'vsmov') { acc.vsmov = primaryRes.servers; setVsmovServers(primaryRes.servers) }
      else if (movie.source === 'phimapi') { acc.phimapi = primaryRes.servers; setPhimapiServers(primaryRes.servers) }
      else if (movie.source === 'nguonc') { acc.nguonc = primaryRes.servers; setNguoncServers(primaryRes.servers) }
      else if (movie.source === 'motphim') { acc.motphim = primaryRes.servers; setMotphimServers(primaryRes.servers) }
      setLoading(false)
      setMatchingMore(true)

      const key = (primaryDetail?.name || movie.name)
        .split('(')[0]
        .replace(/[–—-]\s*phần\s*\d+/gi, ' ')
        .replace(/:/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
      const originKey = (primaryDetail?.originName || movie.originName || '')
        .split('(')[0]
        .replace(/:/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
      const year = primaryDetail?.year || movie.year

      const enrichFromSecondary = (secDetail: MovieDetail | null) => {
        if (!secDetail || cancelled) return
        setDetail((prev) => {
          if (!prev) return secDetail
          const curYr = new Date().getFullYear()
          const nextYear =
            secDetail.year &&
            secDetail.year >= 1900 &&
            secDetail.year < curYr &&
            (!prev.year || prev.year >= curYr)
              ? secDetail.year
              : prev.year
          const hasViDiacritics = (s: string) => /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(s)
          const nextContent =
            secDetail.content &&
            hasViDiacritics(secDetail.content) &&
            (!prev.content || !hasViDiacritics(prev.content))
              ? secDetail.content
              : prev.content
          // Prefer clean TMDB-synced phimimg poster when primary vsmov poster is generic/storage or empty
          const nextPoster =
            secDetail.posterUrl &&
            secDetail.posterUrl.includes('phimimg.com') &&
            (!prev.posterUrl || prev.posterUrl.includes('vsmov.com/storage'))
              ? secDetail.posterUrl
              : prev.posterUrl
          const nextEpCurrent =
            /full/i.test(secDetail.episodeCurrent || '') && !/tập\s*\d{2,}/i.test(prev.episodeCurrent || '')
              ? 'Full'
              : prev.episodeCurrent
          const nextCats = prev.categories?.length ? prev.categories : secDetail.categories
          if (
            nextYear === prev.year &&
            nextContent === prev.content &&
            nextPoster === prev.posterUrl &&
            nextEpCurrent === prev.episodeCurrent &&
            nextCats === prev.categories
          )
            return prev
          return {
            ...prev,
            year: nextYear,
            content: nextContent,
            posterUrl: nextPoster,
            episodeCurrent: nextEpCurrent,
            categories: nextCats,
          }
        })
      }

      const resolveWithFallback = async (
        directPromise: Promise<{ detail: MovieDetail | null; servers: EpisodeServer[] }>,
        getDetail: (s: string) => Promise<{ detail: MovieDetail | null; servers: EpisodeServer[] }>,
        searchFn: (q: string) => Promise<MovieItem[]>,
        onFound: (svs: EpisodeServer[], d: MovieDetail | null) => void
      ) => {
        const r = await directPromise
        if (cancelled) return
        if (r.servers.length > 0) {
          onFound(r.servers, r.detail)
          return
        }
        // Try slug-year variant + parallel name/originName search
        const tries: Promise<MovieItem[]>[] = []
        if (key) tries.push(searchFn(key))
        if (originKey && normStr(originKey) !== normStr(key)) tries.push(searchFn(originKey))

        const [yearRes, ...searchLists] = await Promise.all([
          yearSlug ? getDetail(yearSlug).catch(() => ({ detail: null, servers: [] as EpisodeServer[] })) : Promise.resolve({ detail: null, servers: [] as EpisodeServer[] }),
          ...tries.map((p) => p.catch(() => [] as MovieItem[])),
        ])
        if (cancelled) return
        if (yearRes.servers.length > 0) {
          onFound(yearRes.servers, yearRes.detail)
          return
        }
        const merged = searchLists.flat()
        const best = pickBestMatch(merged, key, originKey, year)
        if (best && best.slug !== targetSlug) {
          const d2 = await getDetail(best.slug)
          if (!cancelled && d2.servers.length > 0) onFound(d2.servers, d2.detail)
        }
      }

      const syncCache = () => {
        const snap = { ...acc }
        sourceCache.set(movie.slug, snap)
        if (primaryDetail?.slug && primaryDetail.slug !== movie.slug) {
          sourceCache.set(primaryDetail.slug, snap)
        }
      }
      syncCache()

      const tasks: Promise<void>[] = [
        resolveWithFallback(parallelDirect.vsmov, getVsmovDetail, searchVsmov, (s) => { acc.vsmov = s; setVsmovServers(s); syncCache() }),
        resolveWithFallback(parallelDirect.phimapi, getPhimApiDetail, searchPhimApi, (s, d2) => {
          acc.phimapi = s
          setPhimapiServers(s)
          syncCache()
          enrichFromSecondary(d2)
        }),
        resolveWithFallback(parallelDirect.nguonc, getNguoncDetail, searchNguonc, (s, d2) => {
          acc.nguonc = s
          setNguoncServers(s)
          syncCache()
          enrichFromSecondary(d2)
        }),
        resolveWithFallback(parallelDirect.motphim, getMotphimDetail, searchMotphim, (s) => { acc.motphim = s; setMotphimServers(s); syncCache() }),
        resolveWithFallback(parallelDirect.cobephim, getCobephimDetail, searchCobephim, (s) => { acc.cobephim = s; setCobephimServers(s); syncCache() }),
        resolveWithFallback(parallelDirect.mephim, getMephimDetail, searchMephim, (s) => { acc.mephim = s; setMephimServers(s); syncCache() }),
      ]
      await Promise.allSettled(tasks)
      if (!cancelled) {
        sourceCache.set(movie.slug, acc)
        setMatchingMore(false)
      }
    })()

    const launchPlay = (epIndex: number, startSec: number) => {
    const snap: CachedSources = {
      vsmov: vsmovServers,
      phimapi: phimapiServers,
      nguonc: nguoncServers,
      motphim: motphimServers,
      cobephim: cobephimServers,
      mephim: mephimServers,
    }
    sourceCache.set(movie.slug, snap)
    if (d.slug) sourceCache.set(d.slug, snap)
    lastPlayedSources = { slug: d.slug || movie.slug, sources: snap }
    onPlay({ ...d, source: activeSource }, servers, selectedServer, epIndex, startSec)
  }

  return () => {
      cancelled = true
    }
  }, [movie.slug, movie.source])

  // Load truly related movies: ONLY same franchise/series or verified same genre (NEVER unrelated trending!)
  useEffect(() => {
    let cancelled = false
    const VALID_GENRES = new Set([
      'hanh-dong', 'tinh-cam', 'hai-huoc', 'co-trang', 'tam-ly', 'hinh-su',
      'chien-tranh', 'the-thao', 'vo-thuat', 'vien-tuong', 'phieu-luu',
      'khoa-hoc', 'kinh-di', 'am-nhac', 'than-thoai', 'tai-lieu', 'gia-dinh',
      'chinh-kich', 'bi-an', 'hoc-duong', 'kinh-dien', 'hoat-hinh',
    ])
    const baseName = (detail?.name || movie.name)
      .split(':')[0]
      .split('–')[0]
      .split('(')[0]
      .replace(/\b(?:phần|season|tập|cuốn|bản)\s*\d+.*$/i, '')
      .trim()
    const normBase = normStr(baseName)
    const rawCat = detail?.categories?.find((c) => !/chiếu rạp|phim lẻ|phim bộ/i.test(c)) || detail?.categories?.[0] || ''
    const catSlug = rawCat
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
    const validCat = VALID_GENRES.has(catSlug) ? catSlug : ''
    const isCurrentAnime =
      validCat === 'hoat-hinh' ||
      (detail?.categories || []).some((c) => /hoạt hình|anime/i.test(c))

    ;(async () => {
      const [seriesVs, seriesPa, genreRes] = await Promise.all([
        normBase.length >= 4 ? searchVsmov(baseName).catch(() => [] as MovieItem[]) : Promise.resolve([] as MovieItem[]),
        normBase.length >= 4 ? searchPhimApi(baseName).catch(() => [] as MovieItem[]) : Promise.resolve([] as MovieItem[]),
        validCat ? getCombinedBrowsePaged({ genre: validCat, page: 1 }).then((r) => r.items).catch(() => [] as MovieItem[]) : Promise.resolve([] as MovieItem[]),
      ])
      if (cancelled) return
      const curNameNorm = normStr(detail?.name || movie.name)
      const curOriginNorm = normStr(detail?.originName || movie.originName || '')
      const parodyRx = /\b(?:grimm|farce wars|parody|spoof)\b|chiến binh cổ đại|chiến tranh hài hước/i

      // 1. Strict franchise/series matches: title or originName MUST contain full baseName, exclude self & parodies
      const franchiseMatches = [...seriesPa, ...seriesVs].filter((m) => {
        if (!m.slug || m.slug === movie.slug || m.slug === detail?.slug) return false
        const nk = normStr(m.name)
        const ok = normStr(m.originName || '')
        if (nk === curNameNorm || (curOriginNorm && ok && ok === curOriginNorm)) return false
        if (parodyRx.test(`${m.name} ${m.originName || ''}`)) return false
        return normBase.length >= 4 && (nk.includes(normBase) || ok.includes(normBase))
      })

      // 2. Same-genre matches (filter out anime/tokusatsu/kids fantasy when current movie is live-action)
      const animeNoiseRx =
        /haikyu|solo leveling|conan|patlabor|one piece|naruto|doraemon|pokemon|frieren|pháp sư|viên ngọc của thần|hiệp sĩ mặt nạ|kamen rider|percy jackson|anime|hoạt hình/i
      const genreMatches = genreRes.filter((m) => {
        if (!m.slug || m.slug === movie.slug || m.slug === detail?.slug) return false
        const nk = normStr(m.name)
        const ok = normStr(m.originName || '')
        if (nk === curNameNorm || (curOriginNorm && ok && ok === curOriginNorm)) return false
        if (parodyRx.test(`${m.name} ${m.originName || ''}`)) return false
        if (!isCurrentAnime && animeNoiseRx.test(`${m.name} ${m.originName || ''}`)) return false
        return true
      })

      const deduped = dedupeMovies([...franchiseMatches, ...genreMatches]).slice(0, 12)
      setRelatedHeading('Phim Liên Quan')
      setRelatedMovies(deduped)
    })()

    const launchPlay = (epIndex: number, startSec: number) => {
    const snap: CachedSources = {
      vsmov: vsmovServers,
      phimapi: phimapiServers,
      nguonc: nguoncServers,
      motphim: motphimServers,
      cobephim: cobephimServers,
      mephim: mephimServers,
    }
    sourceCache.set(movie.slug, snap)
    if (d.slug) sourceCache.set(d.slug, snap)
    lastPlayedSources = { slug: d.slug || movie.slug, sources: snap }
    onPlay({ ...d, source: activeSource }, servers, selectedServer, epIndex, startSec)
  }

  return () => {
      cancelled = true
    }
  }, [movie.slug, detail?.name, detail?.categories?.[0]])

  const servers =
    activeSource === 'phimapi'
      ? phimapiServers
      : activeSource === 'nguonc'
        ? nguoncServers
        : activeSource === 'motphim'
          ? motphimServers
          : activeSource === 'cobephim'
            ? cobephimServers
            : activeSource === 'mephim'
              ? mephimServers
              : vsmovServers

  const currentEps = servers[selectedServer]?.serverData || []

  if (loading) {
    const launchPlay = (epIndex: number, startSec: number) => {
    const snap: CachedSources = {
      vsmov: vsmovServers,
      phimapi: phimapiServers,
      nguonc: nguoncServers,
      motphim: motphimServers,
      cobephim: cobephimServers,
      mephim: mephimServers,
    }
    sourceCache.set(movie.slug, snap)
    if (d.slug) sourceCache.set(d.slug, snap)
    lastPlayedSources = { slug: d.slug || movie.slug, sources: snap }
    onPlay({ ...d, source: activeSource }, servers, selectedServer, epIndex, startSec)
  }

  return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-9 w-9 animate-spin rounded-full border-4 border-[#F5C451] border-t-transparent" />
      </div>
    )
  }

  const d = detail || {
    name: movie.name,
    originName: movie.originName,
    slug: movie.slug,
    content: '',
    posterUrl: movie.posterUrl,
    thumbUrl: movie.thumbUrl,
    categories: [],
    source: movie.source,
  }

  const launchPlay = (epIndex: number, startSec: number) => {
    const snap: CachedSources = {
      vsmov: vsmovServers,
      phimapi: phimapiServers,
      nguonc: nguoncServers,
      motphim: motphimServers,
      cobephim: cobephimServers,
      mephim: mephimServers,
    }
    sourceCache.set(movie.slug, snap)
    if (d.slug) sourceCache.set(d.slug, snap)
    lastPlayedSources = { slug: d.slug || movie.slug, sources: snap }
    onPlay({ ...d, source: activeSource }, servers, selectedServer, epIndex, startSec)
  }

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-4">
      <button
        onClick={onBack}
        className="mb-4 inline-flex items-center gap-2 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20"
      >
        <ArrowLeft size={16} /> Quay lại
      </button>

      <div className="flex flex-col gap-6 md:flex-row">
        <img
          src={
            d.posterUrl && d.posterUrl.includes('phimimg.com')
              ? d.posterUrl
              : movie.posterUrl || d.posterUrl || d.thumbUrl
          }
          alt={d.name}
          onError={(e) => {
            const img = e.currentTarget
            if (d.posterUrl && img.src !== d.posterUrl) img.src = d.posterUrl
            else if (d.thumbUrl && img.src !== d.thumbUrl) img.src = d.thumbUrl
          }}
          className="mx-auto aspect-[2/3] w-48 shrink-0 rounded-2xl object-cover shadow-2xl ring-1 ring-white/15 md:mx-0 md:w-56"
        />
        <div className="flex-1 space-y-4">
          <div>
            <h1 className="text-2xl font-extrabold text-white sm:text-3xl">{d.name}</h1>
            {d.originName && <p className="mt-1 text-sm text-[#F5C451]">{d.originName}</p>}
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            {d.year && d.year >= 1900 && d.year <= new Date().getFullYear() + 1 && (
              <span className="rounded-lg bg-white/10 px-2.5 py-1">{d.year}</span>
            )}
            {d.quality && <span className="rounded-lg bg-white/10 px-2.5 py-1">{d.quality}</span>}
            {d.lang && <span className="rounded-lg bg-white/10 px-2.5 py-1">{d.lang}</span>}
            {(() => {
              const isSingleMovie =
                /full/i.test(d.episodeCurrent || '') ||
                (currentEps.length <= 2 && currentEps.some((e) => /full|cam|hd/i.test(e.name)))
              if (isSingleMovie) return null
              if (currentEps.length > 1) {
                return <span className="rounded-lg bg-white/10 px-2.5 py-1">Hiện có {currentEps.length} tập</span>
              }
              if (d.episodeCurrent && !/tập\s*0/i.test(d.episodeCurrent)) {
                return <span className="rounded-lg bg-white/10 px-2.5 py-1">{d.episodeCurrent}</span>
              }
              return null
            })()}
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              disabled={currentEps.length === 0}
              onClick={() => {
                const epIdx = saved ? Math.max(0, currentEps.findIndex((e) => e.slug === saved.episodeSlug)) : 0
                launchPlay(epIdx, saved?.positionSec || 0)
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-[#F5C451] px-6 py-3 text-sm font-bold text-[#0A0A14] shadow-lg transition hover:brightness-110 disabled:opacity-40"
            >
              <Play size={18} fill="currentColor" />
              {saved
                ? `Tiếp tục ${/^tập\s+/i.test(saved.episodeName || '') ? saved.episodeName : `Tập ${saved.episodeName}`}`
                : 'Xem Ngay'}
            </button>
            <button
              onClick={() => setFav(toggleFavorite(movie))}
              className={`inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold ring-1 transition ${
                fav
                  ? 'bg-red-500/20 text-red-400 ring-red-400/50'
                  : 'bg-white/10 text-white ring-white/15 hover:bg-white/20'
              }`}
            >
              <Heart size={18} fill={fav ? 'currentColor' : 'none'} />
              {fav ? 'Đã thích' : 'Yêu thích'}
            </button>
          </div>

          {d.content && (() => {
            const cleanText = d.content.replace(/vũ trũ/gi, 'vũ trụ').trim()
            const isVi = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(cleanText)
            const launchPlay = (epIndex: number, startSec: number) => {
    const snap: CachedSources = {
      vsmov: vsmovServers,
      phimapi: phimapiServers,
      nguonc: nguoncServers,
      motphim: motphimServers,
      cobephim: cobephimServers,
      mephim: mephimServers,
    }
    sourceCache.set(movie.slug, snap)
    if (d.slug) sourceCache.set(d.slug, snap)
    lastPlayedSources = { slug: d.slug || movie.slug, sources: snap }
    onPlay({ ...d, source: activeSource }, servers, selectedServer, epIndex, startSec)
  }

  return (
              <div className="space-y-1">
                {!isVi && (
                  <p className="text-[11px] font-medium text-amber-300/80">
                    Chưa có tóm tắt tiếng Việt (mô tả gốc từ nguồn):
                  </p>
                )}
                <p className={`text-sm leading-relaxed text-white/75 ${expandDesc ? '' : 'line-clamp-4'}`}>
                  {cleanText}
                </p>
                {cleanText.length > 220 && (
                  <button
                    onClick={() => setExpandDesc((v) => !v)}
                    className="text-xs font-semibold text-[#F5C451] hover:underline"
                  >
                    {expandDesc ? 'Thu gọn' : 'Xem thêm...'}
                  </button>
                )}
              </div>
            )
          })()}

          {/* Multi-source switcher */}
          <div className="space-y-2 pt-2">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-white/60">Nguồn Phim</h3>
              {matchingMore && (
                <span className="text-[11px] text-[#F5C451]/80 animate-pulse">Đang tải thêm nguồn...</span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {vsmovServers.length > 0 && (
                <button
                  onClick={() => {
                    setActiveSource('vsmov')
                    setSelectedServer(0)
                  }}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                    activeSource === 'vsmov'
                      ? 'bg-[#F5C451] text-[#0A0A14]'
                      : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  N1 ({vsmovServers.length})
                </button>
              )}
              {phimapiServers.length > 0 && (
                <button
                  onClick={() => {
                    setActiveSource('phimapi')
                    setSelectedServer(0)
                  }}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                    activeSource === 'phimapi'
                      ? 'bg-[#F5C451] text-[#0A0A14]'
                      : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  N2 ({phimapiServers.length})
                </button>
              )}
              {nguoncServers.length > 0 && (
                <button
                  onClick={() => {
                    setActiveSource('nguonc')
                    setSelectedServer(0)
                  }}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                    activeSource === 'nguonc'
                      ? 'bg-[#F5C451] text-[#0A0A14]'
                      : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  N3 ({nguoncServers.length})
                </button>
              )}
              {motphimServers.length > 0 && (
                <button
                  onClick={() => {
                    setActiveSource('motphim')
                    setSelectedServer(0)
                  }}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                    activeSource === 'motphim'
                      ? 'bg-[#F5C451] text-[#0A0A14]'
                      : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  N4 ({motphimServers.length})
                </button>
              )}
              {cobephimServers.length > 0 && (
                <button
                  onClick={() => {
                    setActiveSource('cobephim')
                    setSelectedServer(0)
                  }}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                    activeSource === 'cobephim'
                      ? 'bg-[#F5C451] text-[#0A0A14]'
                      : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  N5 ({cobephimServers.length})
                </button>
              )}
              {mephimServers.length > 0 && (
                <button
                  onClick={() => {
                    setActiveSource('mephim')
                    setSelectedServer(0)
                  }}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                    activeSource === 'mephim'
                      ? 'bg-[#F5C451] text-[#0A0A14]'
                      : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  N6 ({mephimServers.length})
                </button>
              )}
            </div>
          </div>

          {/* Server switcher */}
          {servers.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-white/60">Chọn Server</h3>
              <div className="flex flex-wrap gap-2">
                {servers.map((sv, idx) => (
                  <button
                    key={sv.serverName + idx}
                    onClick={() => setSelectedServer(idx)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                      idx === selectedServer
                        ? 'bg-[#F5C451]/20 text-[#F5C451] ring-1 ring-[#F5C451]'
                        : 'bg-white/5 text-white/80 hover:bg-white/15'
                    }`}
                  >
                    {sv.serverName}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Episodes Grid — hidden for single Full movies; grouped by 50 + search box for long series >50 eps */}
          {(() => {
            const isSingleFull =
              /full/i.test(d.episodeCurrent || '') ||
              (currentEps.length <= 2 && currentEps.some((e) => /full/i.test(e.name)))
            if (currentEps.length === 0 || isSingleFull) return null
            const CHUNK = 50
            const q = epSearch.trim().toLowerCase()
            const epNumOf = (name: string) => {
              const m = (name || '').match(/\d+/)
              return m ? Number(m[0]) : Number.MAX_SAFE_INTEGER
            }
            // Sort episodes ascending by numeric episode number so 1-50 ALWAYS contains Ep 1..50!
            const sortedWithIdx = currentEps
              .map((ep, idx) => ({ ep, idx, num: epNumOf(ep.name) }))
              .sort((a, b) => a.num - b.num)
            const filteredWithIdx = sortedWithIdx.filter(({ ep }) => !q || ep.name.toLowerCase().includes(q))
            const totalChunks = Math.ceil(sortedWithIdx.length / CHUNK)
            const safeRange = Math.min(epRangeIdx, Math.max(0, totalChunks - 1))
            const visibleEps = q
              ? filteredWithIdx.slice(0, 60)
              : filteredWithIdx.slice(safeRange * CHUNK, (safeRange + 1) * CHUNK)

            const launchPlay = (epIndex: number, startSec: number) => {
    const snap: CachedSources = {
      vsmov: vsmovServers,
      phimapi: phimapiServers,
      nguonc: nguoncServers,
      motphim: motphimServers,
      cobephim: cobephimServers,
      mephim: mephimServers,
    }
    sourceCache.set(movie.slug, snap)
    if (d.slug) sourceCache.set(d.slug, snap)
    lastPlayedSources = { slug: d.slug || movie.slug, sources: snap }
    onPlay({ ...d, source: activeSource }, servers, selectedServer, epIndex, startSec)
  }

  return (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-white/60">
                    Danh Sách Tập ({currentEps.length})
                  </h3>
                  {currentEps.length > 30 && (
                    <input
                      type="text"
                      value={epSearch}
                      onChange={(e) => setEpSearch(e.target.value)}
                      placeholder="Tìm tập..."
                      className="w-28 rounded-lg border border-white/15 bg-[#0A0A14] px-2.5 py-1 text-xs text-white placeholder-white/40 focus:border-[#F5C451] focus:outline-none"
                    />
                  )}
                </div>
                {totalChunks > 1 && !q && (
                  <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
                    {Array.from({ length: totalChunks }).map((_, ci) => {
                      const start = ci * CHUNK + 1
                      const end = Math.min((ci + 1) * CHUNK, currentEps.length)
                      const launchPlay = (epIndex: number, startSec: number) => {
    const snap: CachedSources = {
      vsmov: vsmovServers,
      phimapi: phimapiServers,
      nguonc: nguoncServers,
      motphim: motphimServers,
      cobephim: cobephimServers,
      mephim: mephimServers,
    }
    sourceCache.set(movie.slug, snap)
    if (d.slug) sourceCache.set(d.slug, snap)
    lastPlayedSources = { slug: d.slug || movie.slug, sources: snap }
    onPlay({ ...d, source: activeSource }, servers, selectedServer, epIndex, startSec)
  }

  return (
                        <button
                          key={ci}
                          onClick={() => setEpRangeIdx(ci)}
                          className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                            safeRange === ci
                              ? 'bg-[#F5C451] text-[#0A0A14]'
                              : 'bg-white/10 text-white/75 hover:bg-white/20'
                          }`}
                        >
                          {start}–{end}
                        </button>
                      )
                    })}
                  </div>
                )}
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-8">
                  {visibleEps.map(({ ep, idx }) => (
                    <button
                      key={ep.slug + idx}
                      onClick={() => launchPlay(idx, 0)}
                      className="rounded-xl bg-[#141724] py-2 text-xs font-semibold text-white ring-1 ring-white/10 transition hover:bg-[#F5C451] hover:text-[#0A0A14]"
                    >
                      {ep.name}
                    </button>
                  ))}
                </div>
              </div>
            )
          })()}
        </div>
      </div>

      {/* Related Movies Section */}
      {relatedMovies.length > 0 && onSelectMovie && (
        <div className="mt-10 space-y-4 border-t border-white/10 pt-8">
          <h2 className="border-l-4 border-[#F5C451] pl-3 text-base font-bold text-white sm:text-lg">
            {relatedHeading}
          </h2>
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {relatedMovies.map((rm) => (
              <MovieCard key={rm.source + rm.slug} movie={rm} onClick={onSelectMovie} />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
