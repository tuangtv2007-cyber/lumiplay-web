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
import {
  dedupeMovies,
  isStrictSameMovie,
  isUpcomingOrTrailer,
  type MovieIdentityInput,
  updatePageMeta,
} from '../utils/movieUtils'

export type SourceKey = MovieItem['source']

interface Props {
  movie: MovieItem
  onBack: () => void
  onSelectMovie?: (movie: MovieItem) => void
  onSourceChange?: (source: SourceKey) => void
  onPlay: (detail: MovieDetail, servers: EpisodeServer[], serverIdx: number, epIdx: number, posSec: number) => void
}

export interface CachedSources {
  vsmov: EpisodeServer[]
  phimapi: EpisodeServer[]
  nguonc: EpisodeServer[]
  motphim: EpisodeServer[]
  cobephim: EpisodeServer[]
  mephim: EpisodeServer[]
  details?: Partial<Record<SourceKey, MovieDetail>>
}

const sourceCache = new Map<string, CachedSources>()
let lastPlayedSources: { slug: string; sources: CachedSources } | null = null
const sourceListeners = new Map<string, Set<(sources: CachedSources) => void>>()

function notifySourceListeners(slug: string, sources: CachedSources) {
  const set = sourceListeners.get(slug)
  if (set) {
    set.forEach((cb) => cb(sources))
  }
}

export function subscribeMovieSources(slug: string, cb: (sources: CachedSources) => void): () => void {
  const set = sourceListeners.get(slug) || new Set()
  set.add(cb)
  sourceListeners.set(slug, set)
  return () => {
    const cur = sourceListeners.get(slug)
    if (cur) {
      cur.delete(cb)
      if (cur.size === 0) sourceListeners.delete(slug)
    }
  }
}

export function getCachedMovieSources(slug: string): CachedSources | undefined {
  return sourceCache.get(slug) || (lastPlayedSources && lastPlayedSources.slug === slug ? lastPlayedSources.sources : undefined)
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

function detectIsSeries(detail: MovieDetail | null | undefined, servers: EpisodeServer[]): boolean | undefined {
  const maxEps = servers.reduce((mx, sv) => Math.max(mx, sv.serverData?.length || 0), 0)
  if (maxEps >= 3) return true
  const epCur = (detail?.episodeCurrent || '').trim()
  if (/tập\s*[3-9]|tập\s*\d{2,}|\/\s*[3-9]|\/\s*\d{2,}/i.test(epCur)) return true
  if (maxEps === 1) {
    const firstName = servers[0]?.serverData?.[0]?.name || ''
    if (/^full$/i.test(firstName) || /^full$/i.test(epCur)) return false
  }
  return undefined
}

function pickStrictBestMatch(list: MovieItem[], target: MovieIdentityInput): MovieItem | null {
  if (!list.length) return null
  for (const item of list.slice(0, 10)) {
    if (
      isStrictSameMovie(target, {
        name: item.name,
        originName: item.originName,
        slug: item.slug,
        year: item.year,
      })
    ) {
      return item
    }
  }
  return null
}

const SOURCE_CODE_MAP: Record<SourceKey, string> = {
  vsmov: 'N1',
  phimapi: 'N2',
  nguonc: 'N3',
  motphim: 'N4',
  cobephim: 'N5',
  mephim: 'N6',
}

export function DetailView({ movie, onBack, onSelectMovie, onSourceChange, onPlay }: Props) {
  const cached = sourceCache.get(movie.slug)
  const [baseDetail, setBaseDetail] = useState<MovieDetail | null>(cached?.details?.[movie.source] || null)
  const [sourceDetails, setSourceDetails] = useState<Partial<Record<SourceKey, MovieDetail>>>(cached?.details || {})
  const [relatedMovies, setRelatedMovies] = useState<MovieItem[]>([])
  const [relatedHeading, setRelatedHeading] = useState<'Phim Liên Quan' | 'Có Thể Bạn Thích'>('Phim Liên Quan')
  const [expandDesc, setExpandDesc] = useState(false)
  const [epRangeIdx, setEpRangeIdx] = useState(0)
  const [epSearch, setEpSearch] = useState('')
  const [activeSource, setActiveSource] = useState<SourceKey>(movie.source)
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

  // Sync activeSource if changed from parent (e.g. switched inside PlayerModal)
  useEffect(() => {
    setActiveSource(movie.source)
  }, [movie.slug, movie.source])

  const saved = loadHistory().find((h) => h.slug === movie.slug)

  // Compute merged active detail: uses activeSource's own detail first, borrowing clean Vietnamese synopsis & poster only when missing!
  const hasViDiacritics = (s: string) =>
    /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(s)

  const activeRaw = sourceDetails[activeSource]
  const bestPoster =
    (activeRaw?.posterUrl && !activeRaw.posterUrl.includes('vsmov.com/storage') ? activeRaw.posterUrl : '') ||
    sourceDetails.phimapi?.posterUrl ||
    baseDetail?.posterUrl ||
    movie.posterUrl ||
    activeRaw?.posterUrl ||
    ''
  const bestThumb =
    activeRaw?.thumbUrl || sourceDetails.phimapi?.thumbUrl || baseDetail?.thumbUrl || movie.thumbUrl || bestPoster
  const bestContent =
    activeRaw?.content && hasViDiacritics(activeRaw.content)
      ? activeRaw.content
      : (baseDetail?.content && hasViDiacritics(baseDetail.content) ? baseDetail.content : '') ||
        (sourceDetails.phimapi?.content && hasViDiacritics(sourceDetails.phimapi.content)
          ? sourceDetails.phimapi.content
          : '') ||
        activeRaw?.content ||
        baseDetail?.content ||
        ''
  const curYr = new Date().getFullYear()
  const bestYear =
    (activeRaw?.year && activeRaw.year >= 1900 && activeRaw.year <= curYr + 1 ? activeRaw.year : undefined) ||
    (sourceDetails.phimapi?.year && sourceDetails.phimapi.year >= 1900 && sourceDetails.phimapi.year < curYr
      ? sourceDetails.phimapi.year
      : undefined) ||
    baseDetail?.year ||
    movie.year

  const d: MovieDetail = {
    name: (activeRaw?.name && activeRaw.name !== activeRaw.slug ? activeRaw.name : '') || baseDetail?.name || movie.name,
    originName:
      (activeRaw?.originName && !/^nguồn:/i.test(activeRaw.originName) ? activeRaw.originName : '') ||
      baseDetail?.originName ||
      sourceDetails.phimapi?.originName ||
      movie.originName,
    slug: movie.slug,
    content: bestContent,
    posterUrl: bestPoster,
    thumbUrl: bestThumb,
    year: bestYear,
    quality: activeRaw?.quality || baseDetail?.quality || movie.quality || 'HD',
    lang: activeRaw?.lang || baseDetail?.lang || movie.lang || 'Vietsub',
    time: activeRaw?.time || baseDetail?.time,
    episodeCurrent: activeRaw?.episodeCurrent || baseDetail?.episodeCurrent || movie.episodeCurrent,
    categories: activeRaw?.categories?.length ? activeRaw.categories : baseDetail?.categories || [],
    source: activeSource,
  }

  useEffect(() => {
    const titleName = d.name || movie.name
    const yearStr = d.year ? ` (${d.year})` : ''
    const title = `${titleName}${yearStr} — Xem phim Vietsub/Thuyết minh | LumiPlay`
    const desc =
      d.content?.slice(0, 160) ||
      `Xem phim ${titleName}${yearStr} Vietsub, Thuyết minh chất lượng cao miễn phí trên LumiPlay.`
    updatePageMeta({
      title,
      description: desc,
      image: d.posterUrl || d.thumbUrl || movie.posterUrl || movie.thumbUrl,
      url: window.location.href,
    })
  }, [d.name, d.year, d.content, d.posterUrl, d.thumbUrl, movie])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setVsmovServers([])
    setPhimapiServers([])
    setNguoncServers([])
    setMotphimServers([])
    setCobephimServers([])
    setMephimServers([])
    setSourceDetails({})
    setSelectedServer(0)
    setEpRangeIdx(0)

    ;(async () => {
      const targetSlug = movie.slug
      const baseSlug = targetSlug.replace(/-(?:19|20)\d{2}$/, '')

      const fetchBySource = (src: SourceKey, s: string) =>
        src === 'phimapi'
          ? getPhimApiDetail(s)
          : src === 'nguonc'
            ? getNguoncDetail(s)
            : src === 'motphim'
              ? getMotphimDetail(s)
              : src === 'cobephim'
                ? getCobephimDetail(s)
                : src === 'mephim'
                  ? getMephimDetail(s)
                  : getVsmovDetail(s)

      const primaryRes = await fetchBySource(movie.source, targetSlug)
      if (cancelled) return
      const primaryDetail = primaryRes.detail || {
        name: movie.name,
        originName: movie.originName,
        slug: movie.slug,
        content: '',
        posterUrl: movie.posterUrl,
        thumbUrl: movie.thumbUrl,
        year: movie.year,
        quality: movie.quality,
        lang: movie.lang,
        episodeCurrent: movie.episodeCurrent,
        categories: [],
        source: movie.source,
      }
      setBaseDetail(primaryDetail)
      setActiveSource(movie.source)

      const detailsAcc: Partial<Record<SourceKey, MovieDetail>> = {
        [movie.source]: primaryDetail,
      }
      setSourceDetails({ ...detailsAcc })

      const acc: CachedSources = {
        vsmov: [],
        phimapi: [],
        nguonc: [],
        motphim: [],
        cobephim: [],
        mephim: [],
        details: detailsAcc,
      }

      const setSourceData = (src: SourceKey, svs: EpisodeServer[], det: MovieDetail | null) => {
        if (det) {
          detailsAcc[src] = { ...det, source: src }
          setSourceDetails({ ...detailsAcc })
        }
        if (src === 'vsmov') {
          acc.vsmov = svs
          setVsmovServers(svs)
        } else if (src === 'phimapi') {
          acc.phimapi = svs
          setPhimapiServers(svs)
        } else if (src === 'nguonc') {
          acc.nguonc = svs
          setNguoncServers(svs)
        } else if (src === 'motphim') {
          acc.motphim = svs
          setMotphimServers(svs)
        } else if (src === 'cobephim') {
          acc.cobephim = svs
          setCobephimServers(svs)
        } else if (src === 'mephim') {
          acc.mephim = svs
          setMephimServers(svs)
        }
        const snap: CachedSources = { ...acc, details: { ...detailsAcc } }
        sourceCache.set(movie.slug, snap)
        if (primaryDetail.slug && primaryDetail.slug !== movie.slug) {
          sourceCache.set(primaryDetail.slug, snap)
        }
        notifySourceListeners(movie.slug, snap)
      }

      setSourceData(movie.source, primaryRes.servers, primaryDetail)
      setLoading(false)

      // If this movie is an upcoming/trailer placeholder, DO NOT attach cross-source streams that could be fake!
      if (isUpcomingOrTrailer(primaryDetail)) {
        setMatchingMore(false)
        return
      }

      setMatchingMore(true)

      const key = (primaryDetail.name || movie.name)
        .split('(')[0]
        .replace(/:/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
      const originKey = (primaryDetail.originName || movie.originName || '')
        .replace(/^Nguồn:.*$/i, '')
        .split('(')[0]
        .replace(/:/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
      const year = primaryDetail.year || movie.year
      const yearSlug = year && !baseSlug.endsWith(`-${year}`) ? `${baseSlug}-${year}` : ''
      const primaryIsSeries = detectIsSeries(primaryDetail, primaryRes.servers)

      const targetIdentity: MovieIdentityInput = {
        name: primaryDetail.name || movie.name,
        originName: originKey,
        slug: baseSlug,
        year,
        isSeries: primaryIsSeries,
      }

      const resolveSecondarySource = async (
        src: SourceKey,
        getDetail: (s: string) => Promise<{ detail: MovieDetail | null; servers: EpisodeServer[] }>,
        searchFn: (q: string) => Promise<MovieItem[]>
      ) => {
        if (src === movie.source) return

        const verifyFetched = (res: { detail: MovieDetail | null; servers: EpisodeServer[] }, candidateSlug: string) => {
          if (!res.detail || res.servers.length === 0) return false
          // MePhim detail only sets name=slug, so pass slug as well
          const candIsSeries = detectIsSeries(res.detail, res.servers)
          return isStrictSameMovie(targetIdentity, {
            name: res.detail.name !== candidateSlug ? res.detail.name : '',
            originName: res.detail.originName,
            slug: candidateSlug,
            year: res.detail.year,
            isSeries: candIsSeries,
          })
        }

        // 1. Direct baseSlug lookup (MUST pass strict identity check!)
        const directRes = await getDetail(baseSlug).catch(() => ({ detail: null, servers: [] as EpisodeServer[] }))
        if (cancelled) return
        if (verifyFetched(directRes, baseSlug)) {
          setSourceData(src, directRes.servers, directRes.detail)
          return
        }

        // 2. Parallel year-slug + strict search by name & originName
        const tries: Promise<MovieItem[]>[] = []
        if (key) tries.push(searchFn(key))
        if (originKey && normStr(originKey) !== normStr(key)) tries.push(searchFn(originKey))

        const [yearRes, ...searchLists] = await Promise.all([
          yearSlug
            ? getDetail(yearSlug).catch(() => ({ detail: null, servers: [] as EpisodeServer[] }))
            : Promise.resolve({ detail: null, servers: [] as EpisodeServer[] }),
          ...tries.map((p) => p.catch(() => [] as MovieItem[])),
        ])
        if (cancelled) return
        if (yearSlug && verifyFetched(yearRes, yearSlug)) {
          setSourceData(src, yearRes.servers, yearRes.detail)
          return
        }

        const merged = searchLists.flat()
        const best = pickStrictBestMatch(merged, targetIdentity)
        if (best) {
          const d2 = await getDetail(best.slug).catch(() => ({ detail: null, servers: [] as EpisodeServer[] }))
          if (!cancelled && d2.servers.length > 0) {
            const enrichedCand: MovieDetail = {
              ...(d2.detail || {
                name: best.name,
                slug: best.slug,
                content: '',
                posterUrl: best.posterUrl,
                thumbUrl: best.thumbUrl,
                categories: [],
                source: src,
              }),
              name: d2.detail?.name && d2.detail.name !== best.slug ? d2.detail.name : best.name,
              originName: d2.detail?.originName || best.originName,
              year: d2.detail?.year || best.year,
            }
            if (verifyFetched({ detail: enrichedCand, servers: d2.servers }, best.slug)) {
              setSourceData(src, d2.servers, enrichedCand)
            }
          }
        }
      }

      await Promise.allSettled([
        resolveSecondarySource('vsmov', getVsmovDetail, searchVsmov),
        resolveSecondarySource('phimapi', getPhimApiDetail, searchPhimApi),
        resolveSecondarySource('nguonc', getNguoncDetail, searchNguonc),
        resolveSecondarySource('motphim', getMotphimDetail, searchMotphim),
        resolveSecondarySource('cobephim', getCobephimDetail, searchCobephim),
        resolveSecondarySource('mephim', getMephimDetail, searchMephim),
      ])

      if (!cancelled) {
        // Fallback auto-select first available source if initial source had 0 servers
        setSelectedServer(0)
        if (primaryRes.servers.length === 0) {
          const order: SourceKey[] = ['vsmov', 'phimapi', 'motphim', 'nguonc', 'cobephim', 'mephim']
          const firstAvail = order.find((k) => acc[k].length > 0)
          if (firstAvail) {
            setActiveSource(firstAvail)
            onSourceChange?.(firstAvail)
          }
        }
        setMatchingMore(false)
      }
    })()

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [movie.slug])

  // Load truly related movies
  useEffect(() => {
    let cancelled = false
    const VALID_GENRES = new Set([
      'hanh-dong', 'tinh-cam', 'hai-huoc', 'co-trang', 'tam-ly', 'hinh-su',
      'chien-tranh', 'the-thao', 'vo-thuat', 'vien-tuong', 'phieu-luu',
      'khoa-hoc', 'kinh-di', 'am-nhac', 'than-thoai', 'tai-lieu', 'gia-dinh',
      'chinh-kich', 'bi-an', 'hoc-duong', 'kinh-dien', 'hoat-hinh',
    ])
    const baseName = (baseDetail?.name || movie.name)
      .split(':')[0]
      .split('–')[0]
      .split('(')[0]
      .replace(/\b(?:phần|season|tập|cuốn|bản)\s*\d+.*$/i, '')
      .trim()
    const normBase = normStr(baseName)
    const rawCat = baseDetail?.categories?.find((c) => !/chiếu rạp|phim lẻ|phim bộ/i.test(c)) || baseDetail?.categories?.[0] || ''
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
      (baseDetail?.categories || []).some((c) => /hoạt hình|anime/i.test(c))

    ;(async () => {
      const [seriesVs, seriesPa, genreRes] = await Promise.all([
        normBase.length >= 4 ? searchVsmov(baseName).catch(() => [] as MovieItem[]) : Promise.resolve([] as MovieItem[]),
        normBase.length >= 4 ? searchPhimApi(baseName).catch(() => [] as MovieItem[]) : Promise.resolve([] as MovieItem[]),
        validCat ? getCombinedBrowsePaged({ genre: validCat, page: 1 }).then((r) => r.items).catch(() => [] as MovieItem[]) : Promise.resolve([] as MovieItem[]),
      ])
      if (cancelled) return
      const curNameNorm = normStr(baseDetail?.name || movie.name)
      const curOriginNorm = normStr(baseDetail?.originName || movie.originName || '')
      const parodyRx = /\b(?:grimm|farce wars|parody|spoof)\b|chiến binh cổ đại|chiến tranh hài hước/i

      const franchiseMatches = [...seriesPa, ...seriesVs].filter((m) => {
        if (!m.slug || m.slug === movie.slug || m.slug === baseDetail?.slug) return false
        const nk = normStr(m.name)
        const ok = normStr(m.originName || '')
        if (nk === curNameNorm || (curOriginNorm && ok && ok === curOriginNorm)) return false
        if (parodyRx.test(`${m.name} ${m.originName || ''}`)) return false
        return normBase.length >= 4 && (nk.includes(normBase) || ok.includes(normBase))
      })

      const animeNoiseRx =
        /haikyu|solo leveling|conan|patlabor|one piece|naruto|doraemon|pokemon|frieren|pháp sư|viên ngọc của thần|hiệp sĩ mặt nạ|kamen rider|percy jackson|anime|hoạt hình/i
      const genreMatches = genreRes.filter((m) => {
        if (!m.slug || m.slug === movie.slug || m.slug === baseDetail?.slug) return false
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

    return () => {
      cancelled = true
    }
  }, [movie.slug, baseDetail?.name, baseDetail?.categories?.[0]])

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
  const upcoming = isUpcomingOrTrailer(d)

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-9 w-9 animate-spin rounded-full border-4 border-[#F5C451] border-t-transparent" />
      </div>
    )
  }

  const selectSourceTab = (src: SourceKey) => {
    if (src === activeSource) return
    setActiveSource(src)
    setSelectedServer(0)
    setEpRangeIdx(0)
    onSourceChange?.(src)
  }

  const launchPlay = (epIndex: number, startSec: number) => {
    const snap: CachedSources = {
      vsmov: vsmovServers,
      phimapi: phimapiServers,
      nguonc: nguoncServers,
      motphim: motphimServers,
      cobephim: cobephimServers,
      mephim: mephimServers,
      details: sourceDetails,
    }
    sourceCache.set(movie.slug, snap)
    lastPlayedSources = { slug: movie.slug, sources: snap }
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
        <div className="relative mx-auto w-48 shrink-0 md:mx-0 md:w-56">
          <img
            src={
              d.posterUrl && d.posterUrl.includes('phimimg.com')
                ? d.posterUrl
                : d.posterUrl || movie.posterUrl || d.thumbUrl
            }
            alt={d.name}
            onError={(e) => {
              const img = e.currentTarget
              if (movie.posterUrl && img.src !== movie.posterUrl) img.src = movie.posterUrl
              else if (d.thumbUrl && img.src !== d.thumbUrl) img.src = d.thumbUrl
            }}
            className="aspect-[2/3] w-full rounded-2xl object-cover shadow-2xl ring-1 ring-white/15"
          />
          {upcoming && (
            <span className="absolute left-3 top-3 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-extrabold text-[#0A0A14] shadow-lg">
              Sắp chiếu / Trailer
            </span>
          )}
        </div>

        <div className="flex-1 space-y-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-extrabold text-white sm:text-3xl">{d.name}</h1>
              <span className="rounded-md bg-[#F5C451]/15 px-2 py-0.5 text-xs font-extrabold text-[#F5C451] ring-1 ring-[#F5C451]/40">
                Nguồn {SOURCE_CODE_MAP[activeSource]}
              </span>
            </div>
            {d.originName && <p className="mt-1 text-sm text-[#F5C451]">{d.originName}</p>}
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            {upcoming && (
              <span className="rounded-lg bg-amber-500/20 px-2.5 py-1 font-bold text-amber-300 ring-1 ring-amber-400/40">
                Sắp chiếu / Trailer
              </span>
            )}
            {d.year && d.year >= 1900 && d.year <= new Date().getFullYear() + 1 && (
              <span className="rounded-lg bg-white/10 px-2.5 py-1">{d.year}</span>
            )}
            {d.quality && <span className="rounded-lg bg-white/10 px-2.5 py-1">{d.quality}</span>}
            {d.lang && <span className="rounded-lg bg-white/10 px-2.5 py-1">{d.lang}</span>}
            {(() => {
              const isSingleMovie =
                /full/i.test(d.episodeCurrent || '') ||
                (currentEps.length <= 2 && currentEps.some((e) => /full|cam|hd/i.test(e.name)))
              if (isSingleMovie) return <span className="rounded-lg bg-white/10 px-2.5 py-1">Bản Full ({SOURCE_CODE_MAP[activeSource]})</span>
              if (currentEps.length > 1) {
                return <span className="rounded-lg bg-white/10 px-2.5 py-1">Hiện có {currentEps.length} tập ({SOURCE_CODE_MAP[activeSource]})</span>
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
                const foundIdx = saved ? currentEps.findIndex((e) => e.slug === saved.episodeSlug) : -1
                const epIdx = foundIdx >= 0 ? foundIdx : 0
                const resumeSec = foundIdx >= 0 ? saved?.positionSec || 0 : 0
                launchPlay(epIdx, resumeSec)
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-[#F5C451] px-6 py-3 text-sm font-bold text-[#0A0A14] shadow-lg transition hover:brightness-110 active:scale-95 disabled:opacity-40"
            >
              <Play size={18} fill="currentColor" />
              {saved && currentEps.some((e) => e.slug === saved.episodeSlug)
                ? `Tiếp tục ${/^tập\s+/i.test(saved.episodeName || '') ? saved.episodeName : `Tập ${saved.episodeName}`}`
                : upcoming
                  ? 'Xem Trailer / Bản xem trước'
                  : `Xem Ngay (${SOURCE_CODE_MAP[activeSource]})`}
            </button>
            <button
              onClick={() => setFav(toggleFavorite({ ...movie, source: activeSource }))}
              className={`inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold ring-1 transition active:scale-95 ${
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
            const isVi = hasViDiacritics(cleanText)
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

          {/* Multi-source switcher (strictly matched sources only!) */}
          <div className="space-y-2 pt-2">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-white/60">
                Nguồn Phim (Đã xác minh khớp phim)
              </h3>
              {matchingMore && (
                <span className="animate-pulse text-[11px] text-[#F5C451]/80">Đang dò thêm nguồn...</span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ['vsmov', 'N1', vsmovServers],
                  ['phimapi', 'N2', phimapiServers],
                  ['nguonc', 'N3', nguoncServers],
                  ['motphim', 'N4', motphimServers],
                  ['cobephim', 'N5', cobephimServers],
                  ['mephim', 'N6', mephimServers],
                ] as const
              )
                .filter(([, , svs]) => svs.length > 0)
                .map(([srcKey, code, svs]) => {
                  const epTotal = svs[0]?.serverData?.length || 0
                  return (
                    <button
                      key={srcKey}
                      onClick={() => selectSourceTab(srcKey)}
                      className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all duration-150 active:scale-95 ${
                        activeSource === srcKey
                          ? 'bg-[#F5C451] text-[#0A0A14] shadow-md ring-1 ring-[#F5C451]'
                          : 'bg-white/10 text-white hover:bg-white/20'
                      }`}
                    >
                      {code} ({epTotal > 1 ? `${epTotal} tập` : `${svs.length} sv`})
                    </button>
                  )
                })}
            </div>
          </div>

          {/* Server switcher */}
          {servers.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-white/60">
                Chọn Server ({SOURCE_CODE_MAP[activeSource]})
              </h3>
              <div className="flex flex-wrap gap-2">
                {servers.map((sv, idx) => (
                  <button
                    key={`${activeSource}-${sv.serverName}-${idx}`}
                    onClick={() => setSelectedServer(idx)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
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

          {/* Episodes Grid */}
          {(() => {
            const isSingleFull =
              /full/i.test(d.episodeCurrent || '') ||
              (currentEps.length <= 1 && currentEps.some((e) => /full/i.test(e.name)))
            if (currentEps.length === 0 || isSingleFull) return null
            const CHUNK = 50
            const q = epSearch.trim().toLowerCase()
            const epNumOf = (name: string) => {
              const m = (name || '').match(/\d+/)
              return m ? Number(m[0]) : Number.MAX_SAFE_INTEGER
            }
            const sortedWithIdx = currentEps
              .map((ep, idx) => ({ ep, idx, num: epNumOf(ep.name) }))
              .sort((a, b) => a.num - b.num)
            const filteredWithIdx = sortedWithIdx.filter(({ ep }) => !q || ep.name.toLowerCase().includes(q))
            const totalChunks = Math.ceil(sortedWithIdx.length / CHUNK)
            const safeRange = Math.min(epRangeIdx, Math.max(0, totalChunks - 1))
            const visibleEps = q
              ? filteredWithIdx.slice(0, 60)
              : filteredWithIdx.slice(safeRange * CHUNK, (safeRange + 1) * CHUNK)

            return (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-white/60">
                    Danh Sách Tập — {SOURCE_CODE_MAP[activeSource]} ({currentEps.length} tập)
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
                      key={`${activeSource}-${ep.slug}-${idx}`}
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
