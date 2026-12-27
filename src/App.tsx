import { useEffect, useRef, useState } from 'react'
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Compass,
  Download,
  Home,
  Play,
  Search,
  Settings,
  Smartphone,
  Trash2,
  Tv,
} from 'lucide-react'
import {
  getPhimApiLatest,
  getTotalMovieCount,
  getVsmovCategory,
  getVsmovCategoryPaged,
  getVsmovCountryPaged,
  getVsmovList,
  getVsmovListPaged,
  getVsmovYearPaged,
  searchMotphim,
  searchPhimApi,
  searchVsmov,
} from './api/movieSources'
import { MovieCard } from './components/MovieCard'
import { MovieRow } from './components/MovieRow'
import { PlayerModal } from './components/PlayerModal'
import { DetailView } from './pages/DetailView'
import { clearHistory, loadFavorites, loadHistory, loadSources, saveSources } from './store/localStore'
import type { ApiSourceConfig, EpisodeServer, MovieDetail, MovieItem } from './types/movie'

type Tab = 'home' | 'browse' | 'search' | 'library' | 'settings'

const BROWSE_TABS = [
  { id: 'phim-moi-cap-nhhat', label: 'Tất cả' },
  { id: 'thinh-hanh', label: 'Thịnh hành' },
  { id: 'phim-le', label: 'Phim lẻ' },
  { id: 'phim-bo', label: 'Phim bộ' },
  { id: 'hoat-hinh', label: 'Hoạt hình' },
]

const TOPIC_CARDS = [
  { id: 'hanh-dong', label: 'Hành Động', sub: 'Kịch tính & mãn nhãn', from: '#4C1D95', to: '#1E1B4B' },
  { id: 'tinh-cam', label: 'Tình Cảm', sub: 'Lãng mạn & sâu lắng', from: '#9D174D', to: '#3B0764' },
  { id: 'hoat-hinh', label: 'Hoạt Hình', sub: 'Anime & 3D đặc sắc', from: '#0F766E', to: '#134E4A' },
  { id: 'vien-tuong', label: 'Viễn Tưởng', sub: 'Vũ trụ & siêu anh hùng', from: '#1D4ED8', to: '#1E3A8A' },
  { id: 'kinh-di', label: 'Kinh Dị', sub: 'Rùng rợn & bí ẩn', from: '#991B1B', to: '#450A0A' },
  { id: 'co-trang', label: 'Cổ Trang', sub: 'Kiếm hiệp & cung đấu', from: '#B45309', to: '#451A03' },
]

const GENRE_OPTIONS = [
  { id: '', label: 'Tất cả thể loại' },
  { id: 'bi-an', label: 'Bí Ẩn' },
  { id: 'chien-tranh', label: 'Chiến Tranh' },
  { id: 'chinh-kich', label: 'Chính Kịch' },
  { id: 'co-trang', label: 'Cổ Trang' },
  { id: 'gia-dinh', label: 'Gia Đình' },
  { id: 'gia-tuong', label: 'Giả Tưởng' },
  { id: 'giat-gan', label: 'Giật Gân' },
  { id: 'hai-huoc', label: 'Hài Hước' },
  { id: 'hanh-dong', label: 'Hành Động' },
  { id: 'hinh-su', label: 'Hình Sự' },
  { id: 'hoat-hinh', label: 'Hoạt Hình' },
  { id: 'hoc-duong', label: 'Học Đường' },
  { id: 'khoa-hoc', label: 'Khoa Học Viễn Tưởng' },
  { id: 'kiem-hiep', label: 'Kiếm Hiệp' },
  { id: 'kinh-di', label: 'Kinh Dị' },
  { id: 'lang-man', label: 'Lãng Mạn' },
  { id: 'lgbt', label: 'LGBT' },
  { id: 'lich-su', label: 'Lịch Sử' },
  { id: 'phieu-luu', label: 'Phiêu Lưu' },
  { id: 'am-nhac', label: 'Phim Nhạc' },
  { id: 'tai-lieu', label: 'Tài Liệu' },
  { id: 'tam-ly', label: 'Tâm Lý' },
  { id: 'thanh-xuan', label: 'Thanh Xuân' },
  { id: 'than-thoai', label: 'Thần Thoại' },
  { id: 'the-thao', label: 'Thể Thao' },
  { id: 'thieu-nhi', label: 'Thiếu Nhi' },
  { id: 'tien-hiep', label: 'Tiên Hiệp' },
  { id: 'tinh-cam', label: 'Tình Cảm' },
  { id: 'toi-pham', label: 'Tội Phạm' },
  { id: 'truyen-hinh-thuc-te', label: 'Truyền Hình Thực Tế' },
  { id: 'vien-tuong', label: 'Viễn Tưởng' },
  { id: 'vo-thuat', label: 'Võ Thuật' },
  { id: 'xa-hoi-den', label: 'Xã Hội Đen' },
]

const COUNTRY_OPTIONS = [
  { id: '', label: 'Tất cả quốc gia' },
  { id: 'han-quoc', label: 'Hàn Quốc' },
  { id: 'trung-quoc', label: 'Trung Quốc' },
  { id: 'au-my', label: 'Âu Mỹ' },
  { id: 'nhat-ban', label: 'Nhật Bản' },
  { id: 'thai-lan', label: 'Thái Lan' },
  { id: 'viet-nam', label: 'Việt Nam' },
  { id: 'hong-kong', label: 'Hồng Kông' },
  { id: 'dai-loan', label: 'Đài Loan' },
  { id: 'an-do', label: 'Ấn Độ' },
  { id: 'anh', label: 'Anh' },
  { id: 'phap', label: 'Pháp' },
  { id: 'duc', label: 'Đức' },
  { id: 'canada', label: 'Canada' },
  { id: 'uc', label: 'Úc' },
  { id: 'tay-ban-nha', label: 'Tây Ban Nha' },
  { id: 'y', label: 'Ý' },
  { id: 'nga', label: 'Nga' },
  { id: 'philippines', label: 'Philippines' },
  { id: 'indonesia', label: 'Indonesia' },
  { id: 'malaysia', label: 'Malaysia' },
  { id: 'singapore', label: 'Singapore' },
  { id: 'mexico', label: 'Mexico' },
  { id: 'brazil', label: 'Brazil' },
  { id: 'tho-nhi-ky', label: 'Thổ Nhĩ Kỳ' },
  { id: 'thuy-dien', label: 'Thụy Điển' },
  { id: 'dan-mach', label: 'Đan Mạch' },
  { id: 'na-uy', label: 'Na Uy' },
  { id: 'ha-lan', label: 'Hà Lan' },
  { id: 'ba-lan', label: 'Ba Lan' },
  { id: 'quoc-gia-khac', label: 'Quốc Gia Khác' },
]

const YEAR_OPTIONS = ['', ...Array.from({ length: 2026 - 1900 + 1 }, (_, i) => String(2026 - i))]

const STATUS_OPTIONS = [
  { id: '', label: 'Tất cả trạng thái' },
  { id: 'ongoing', label: 'Đang chiếu' },
  { id: 'completed', label: 'Đã hoàn tất' },
  { id: 'upcoming', label: 'Sắp chiếu' },
]

export function App() {
  // URL-synced route state
  const parseRoute = () => {
    const path = window.location.pathname.replace(/\/+$/, '') || '/'
    const params = new URLSearchParams(window.location.search)
    if (path.startsWith('/phim/')) {
      const slug = decodeURIComponent(path.slice('/phim/'.length))
      const src = (params.get('src') as MovieItem['source']) || 'vsmov'
      return { tab: 'home' as Tab, movieSlug: slug, movieSource: src, watchTap: null as string | null }
    }
    if (path.startsWith('/xem-phim/')) {
      const slug = decodeURIComponent(path.slice('/xem-phim/'.length))
      const src = (params.get('src') as MovieItem['source']) || 'vsmov'
      const tap = params.get('tap') || '1'
      return { tab: 'home' as Tab, movieSlug: slug, movieSource: src, watchTap: tap }
    }
    if (path === '/kham-pha') return { tab: 'browse' as Tab, movieSlug: null, movieSource: 'vsmov' as const, watchTap: null }
    if (path === '/tim-kiem') return { tab: 'search' as Tab, movieSlug: null, movieSource: 'vsmov' as const, watchTap: null }
    if (path === '/ca-nhan') return { tab: 'library' as Tab, movieSlug: null, movieSource: 'vsmov' as const, watchTap: null }
    if (path === '/cai-dat') return { tab: 'settings' as Tab, movieSlug: null, movieSource: 'vsmov' as const, watchTap: null }
    return { tab: 'home' as Tab, movieSlug: null, movieSource: 'vsmov' as const, watchTap: null }
  }

  const initialRoute = parseRoute()
  const [tab, setTab] = useState<Tab>(initialRoute.tab)
  const [selectedMovie, setSelectedMovie] = useState<MovieItem | null>(() =>
    initialRoute.movieSlug
      ? {
          name: initialRoute.movieSlug,
          slug: initialRoute.movieSlug,
          posterUrl: '',
          thumbUrl: '',
          source: initialRoute.movieSource,
        }
      : null
  )
  const [playerState, setPlayerState] = useState<{
    detail: MovieDetail
    servers: EpisodeServer[]
    serverIdx: number
    epIdx: number
    posSec: number
  } | null>(null)

  const navigateUrl = (url: string) => {
    if (window.location.pathname + window.location.search !== url) {
      window.history.pushState({}, '', url)
    }
  }

  const goTab = (nextTab: Tab) => {
    setPlayerState(null)
    setSelectedMovie(null)
    setTab(nextTab)
    if (nextTab !== 'search') {
      setQuery('')
    }
    const map: Record<Tab, string> = {
      home: '/',
      browse: '/kham-pha',
      search: '/tim-kiem',
      library: '/ca-nhan',
      settings: '/cai-dat',
    }
    navigateUrl(map[nextTab])
  }

  const openMovie = (movie: MovieItem) => {
    setPlayerState(null)
    setSelectedMovie(movie)
    const srcParam = movie.source !== 'vsmov' ? `?src=${movie.source}` : ''
    navigateUrl(`/phim/${encodeURIComponent(movie.slug)}${srcParam}`)
  }

  const openPlayer = (
    detail: MovieDetail,
    servers: EpisodeServer[],
    serverIdx: number,
    epIdx: number,
    posSec: number
  ) => {
    setPlayerState({ detail, servers, serverIdx, epIdx, posSec })
    const ep = servers[serverIdx]?.serverData[epIdx]
    const tapParam = encodeURIComponent(ep?.slug || String(epIdx + 1))
    const srcParam = detail.source !== 'vsmov' ? `&src=${detail.source}` : ''
    navigateUrl(`/xem-phim/${encodeURIComponent(detail.slug)}?tap=${tapParam}${srcParam}`)
  }

  const goBackStep = () => {
    if (window.history.length > 1) {
      window.history.back()
    } else if (playerState) {
      setPlayerState(null)
    } else if (selectedMovie) {
      goTab('home')
    }
  }

  // Sync browser Back / Forward buttons step-by-step
  useEffect(() => {
    const onPopState = () => {
      const r = parseRoute()
      if (!r.watchTap) setPlayerState(null)
      if (r.movieSlug) {
        setSelectedMovie((prev) =>
          prev?.slug === r.movieSlug
            ? prev
            : { name: r.movieSlug, slug: r.movieSlug, posterUrl: '', thumbUrl: '', source: r.movieSource }
        )
      } else {
        setSelectedMovie(null)
        setTab(r.tab)
        const p = new URLSearchParams(window.location.search)
        if (r.tab === 'browse') {
          setBrowseCat(p.get('cat') || 'phim-moi-cap-nhhat')
          setBrowsePage(Number(p.get('page')) || 1)
        } else if (r.tab === 'search') {
          setQuery(p.get('q') || '')
        }
      }
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  // Home state
  const [heroMovies, setHeroMovies] = useState<MovieItem[]>([])
  const [heroIdx, setHeroIdx] = useState(0)
  const [homeSections, setHomeSections] = useState<{ title: string; cat: string; items: MovieItem[] }[]>([])
  const [homeLoading, setHomeLoading] = useState(true)

  // Browse state (synced with ?cat=...&genre=...&country=...&year=...&page=...)
  const initialParams = new URLSearchParams(window.location.search)
  const [browseCat, setBrowseCat] = useState(initialParams.get('cat') || 'phim-moi-cap-nhhat')
  const [browseGenre, setBrowseGenre] = useState(initialParams.get('genre') || '')
  const [browseCountry, setBrowseCountry] = useState(initialParams.get('country') || '')
  const [browseYear, setBrowseYear] = useState(initialParams.get('year') || '')
  const [browseStatus, setBrowseStatus] = useState(initialParams.get('status') || '')
  const [browseSort, setBrowseSort] = useState<'latest' | 'year' | 'name'>('latest')
  const [draftGenre, setDraftGenre] = useState(initialParams.get('genre') || '')
  const [draftCountry, setDraftCountry] = useState(initialParams.get('country') || '')
  const [draftYear, setDraftYear] = useState(initialParams.get('year') || '')
  const [draftStatus, setDraftStatus] = useState(initialParams.get('status') || '')
  const [draftSort, setDraftSort] = useState<'latest' | 'year' | 'name'>('latest')
  const [browsePage, setBrowsePage] = useState(Number(initialParams.get('page')) || 1)
  const [browseTotalPages, setBrowseTotalPages] = useState(1)
  const [browseMovies, setBrowseMovies] = useState<MovieItem[]>([])
  const [browseLoading, setBrowseLoading] = useState(false)

  // Search state (synced with ?q=...)
  const [query, setQuery] = useState(initialParams.get('q') || '')
  const [searchResults, setSearchResults] = useState<MovieItem[]>([])
  const [searching, setSearching] = useState(false)

  // Library & Settings
  const [historyFilter, setHistoryFilter] = useState('')
  const [sources, setSources] = useState<ApiSourceConfig[]>(() => loadSources())
  const [showDownloadMenu, setShowDownloadMenu] = useState(false)
  const downloadMenuRef = useRef<HTMLDivElement>(null)
  const [showTvGuide, setShowTvGuide] = useState(false)
  const [copiedTvCode, setCopiedTvCode] = useState(false)
  const TV_DOWNLOADER_CODE = 'tinyurl.com/2yt5eb6p'

  // Close download dropdown when clicking outside or pressing Escape
  useEffect(() => {
    if (!showDownloadMenu) return
    const onDown = (e: MouseEvent) => {
      if (downloadMenuRef.current && !downloadMenuRef.current.contains(e.target as Node)) {
        setShowDownloadMenu(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowDownloadMenu(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [showDownloadMenu])
  const [latestApkUrl, setLatestApkUrl] = useState(
    'https://github.com/tuangtv2007-cyber/LumiPlay/releases/latest'
  )
  const [latestApkVer, setLatestApkVer] = useState('Mới nhất')
  const [totalMovies, setTotalMovies] = useState<number>(0)

  // Auto-sync latest Android APK release from GitHub + remote sources.json domains
  useEffect(() => {
    fetch('https://api.github.com/repos/tuangtv2007-cyber/LumiPlay/releases/latest')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return
        if (data.tag_name) setLatestApkVer(String(data.tag_name))
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const apk = Array.isArray(data.assets) ? data.assets.find((a: any) => String(a.name || '').endsWith('.apk')) : null
        if (apk?.browser_download_url) setLatestApkUrl(String(apk.browser_download_url))
      })
      .catch(() => {})

    fetch(`/sources.json?t=${Math.floor(Date.now() / 60000)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => {
        if (!cfg?.sources || !Array.isArray(cfg.sources)) return
        setSources((prev) => {
          let changed = false
          const next = prev.map((s) => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const remote = cfg.sources.find((r: any) => r.webId === s.id || r.id === s.id)
            if (remote?.url && remote.url !== s.url) {
              changed = true
              return { ...s, url: String(remote.url) }
            }
            return s
          })
          if (changed) saveSources(next)
          return changed ? next : prev
        })
      })
    getTotalMovieCount()
      .then((n) => {
        if (n > 0) setTotalMovies(n)
      })
      .catch(() => {})
  }, [])
  const [syncNonce, setSyncNonce] = useState(0)
  const [isSyncing, setIsSyncing] = useState(false)
  const [syncMsg, setSyncMsg] = useState('')
  const [lastSync, setLastSync] = useState(() => localStorage.getItem('lumiplay_last_sync') || '')
  const [statusMap, setStatusMap] = useState<Record<string, boolean | null>>({})
  const [expandedSrc, setExpandedSrc] = useState<string | null>(null)
  const [editUrl, setEditUrl] = useState('')
  const [showAddSrc, setShowAddSrc] = useState(false)
  const [newSrcName, setNewSrcName] = useState('')
  const [newSrcUrl, setNewSrcUrl] = useState('')

  const pingOneSource = async (src: ApiSourceConfig): Promise<boolean> => {
    try {
      const testUrl =
        src.type === 'phimapi'
          ? `${src.url.replace(/\/+$/, '')}/danh-sach/phim-moi-cap-nhat?page=1`
          : src.type === 'vsmov'
            ? `${src.url.replace(/\/+$/, '')}/api/danh-sach/phim-moi-cap-nhat?page=1`
            : src.url
      const res = await fetch(`/api/proxy?url=${encodeURIComponent(testUrl)}`)
      return res.ok
    } catch {
      return false
    }
  }

  const syncAllSources = async () => {
    if (isSyncing) return
    setIsSyncing(true)
    setSyncMsg('Đang đồng bộ & cập nhật phim mới từ tất cả nguồn...')
    const nextStatus: Record<string, boolean | null> = {}
    await Promise.all(
      sources.map(async (s) => {
        nextStatus[s.id] = s.enabled ? await pingOneSource(s) : null
      })
    )
    setStatusMap(nextStatus)
    const nowStr = new Date().toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
    setLastSync(nowStr)
    localStorage.setItem('lumiplay_last_sync', nowStr)
    setSyncNonce((n) => n + 1)
    setSyncMsg('Đã đồng bộ & cập nhật phim mới từ tất cả nguồn!')
    setIsSyncing(false)
  }

  // Load Home
  useEffect(() => {
    let cancelled = false
    setHomeLoading(true)
    Promise.all([
      getVsmovList('phim-moi-cap-nhat', 1),
      getPhimApiLatest(1),
      getVsmovList('thinh-hanh', 1),
      getVsmovList('phim-bo', 1),
      getVsmovList('phim-le', 1),
      getVsmovCategory('hoat-hinh', 1),
    ]).then(([latest, phimapi, trending, series, movies, anime]) => {
      if (cancelled) return
      const seen = new Set<string>()
      const mergedLatest = [...latest, ...phimapi].filter((m) => {
        const k = m.name.toLowerCase().replace(/[^a-z0-9]/g, '')
        if (!k || seen.has(k)) return false
        seen.add(k)
        return true
      })
      setHeroMovies(mergedLatest.slice(0, 6))
      setHomeSections([
        { title: 'Mới Cập Nhật', cat: 'phim-moi-cap-nhhat', items: mergedLatest.slice(0, 14) },
        { title: 'Đang Thịnh Hành', cat: 'thinh-hanh', items: trending.slice(0, 14) },
        { title: 'Phim Bộ Tuyển Chọn', cat: 'phim-bo', items: series.slice(0, 14) },
        { title: 'Phim Lẻ Đặc Sắc', cat: 'phim-le', items: movies.slice(0, 14) },
        { title: 'Hoạt Hình & Anime', cat: 'hoat-hinh', items: anime.slice(0, 14) },
      ])
      setHomeLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [syncNonce])

  // Auto-slide Hero
  useEffect(() => {
    if (heroMovies.length <= 1) return
    const t = setInterval(() => setHeroIdx((i) => (i + 1) % heroMovies.length), 6000)
    return () => clearInterval(t)
  }, [heroMovies.length])

  // Load Browse (supports Category, Genre, Country, Year, and Sort)
  useEffect(() => {
    if (tab !== 'browse') return
    let cancelled = false
    setBrowseLoading(true)
    const loader = browseGenre
      ? getVsmovCategoryPaged(browseGenre, browsePage)
      : browseCountry
        ? getVsmovCountryPaged(browseCountry, browsePage)
        : browseYear
          ? getVsmovYearPaged(browseYear, browsePage)
          : ['hanh-dong', 'tinh-cam', 'hoat-hinh', 'vien-tuong', 'kinh-di', 'co-trang'].includes(browseCat)
            ? getVsmovCategoryPaged(browseCat, browsePage)
            : getVsmovListPaged(browseCat === 'phim-moi-cap-nhhat' ? 'phim-moi-cap-nhat' : browseCat, browsePage)
    loader.then(({ items, totalPages }) => {
      if (!cancelled) {
        let finalItems = [...items]
        if (browseYear && !(!browseGenre && !browseCountry)) {
          finalItems = finalItems.filter((m) => String(m.year || '') === browseYear)
        }
        if (browseStatus === 'completed') {
          finalItems = finalItems.filter((m) => /full|hoàn tất/i.test(m.episodeCurrent || ''))
        } else if (browseStatus === 'ongoing') {
          finalItems = finalItems.filter((m) => /tập\s*\d+/i.test(m.episodeCurrent || '') && !/hoàn tất/i.test(m.episodeCurrent || ''))
        } else if (browseStatus === 'upcoming') {
          finalItems = finalItems.filter((m) => /trailer|sắp chiếu/i.test(m.episodeCurrent || ''))
        }
        if (browseSort === 'year') {
          finalItems.sort((a, b) => (b.year || 0) - (a.year || 0))
        } else if (browseSort === 'name') {
          finalItems.sort((a, b) => a.name.localeCompare(b.name, 'vi'))
        }
        setBrowseMovies(finalItems)
        setBrowseTotalPages(Math.max(1, totalPages))
        setBrowseLoading(false)
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    })
    return () => {
      cancelled = true
    }
  }, [tab, browseCat, browseGenre, browseCountry, browseYear, browseStatus, browseSort, browsePage])

  // Debounced Search with smart title-prefix ranking (starts-with > word-starts-with > contains)
  useEffect(() => {
    const q = query.trim()
    if (!q) {
      setSearchResults([])
      return
    }
    const normalizeVi = (s: string) =>
      s
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()

    const normQ = normalizeVi(q)
    const rankMovie = (m: MovieItem): number => {
      const n1 = normalizeVi(m.name)
      const n2 = normalizeVi(m.originName || '')
      if (n1.startsWith(normQ) || n2.startsWith(normQ)) return 0
      const words = `${n1} ${n2}`.split(' ')
      if (words.some((w) => w.startsWith(normQ))) return 1
      if (n1.includes(normQ) || n2.includes(normQ)) return 2
      return 3
    }

    let cancelled = false
    const timer = setTimeout(async () => {
      setSearching(true)
      const [vs, pa, mp] = await Promise.all([searchVsmov(q), searchPhimApi(q), searchMotphim(q)])
      if (cancelled) return
      const seen = new Set<string>()
      const merged = [...vs, ...pa, ...mp].filter((m) => {
        const k = m.name.toLowerCase().replace(/[^a-z0-9]/g, '')
        if (!k || seen.has(k)) return false
        seen.add(k)
        return true
      })
      const ranked = merged
        .map((m) => ({ m, r: rankMovie(m) }))
        .filter((x) => x.r < 3)
        .sort((a, b) => a.r - b.r)
        .map((x) => x.m)
      setSearchResults(ranked.length > 0 ? ranked : merged)
      setSearching(false)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }, 350)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query])

  const hero = heroMovies[heroIdx]

  return (
    <div className="min-h-screen bg-[#0A0A14] text-[#F4F6FA]">
      {/* Cobephim-style Glass Header with Inline Search */}
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#0B0D17]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1440px] items-center gap-4 px-4 py-3 sm:px-6 lg:px-10">
          <button onClick={() => goTab('home')} className="flex shrink-0 items-center gap-2.5">
            <img src="/icon-512.png" alt="LumiPlay" className="h-8 w-8 rounded-lg shadow-md" />
            <div className="text-left leading-none">
              <span className="block text-base font-black tracking-tight text-white">
                Lumi<span className="text-[#F5C451]">Play</span>
              </span>
              <span className="hidden text-[10px] font-medium text-white/45 sm:block">Phim hay cả rổ</span>
            </div>
          </button>

          {/* Inline Search Bar (Desktop) */}
          <div className="relative hidden max-w-sm flex-1 md:block">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/45" />
            <input
              value={query}
              onFocus={() => {
                if (tab !== 'search') goTab('search')
              }}
              onChange={(e) => {
                const val = e.target.value
                setQuery(val)
                if (tab !== 'search') setTab('search')
                const nextUrl = val.trim() ? `/tim-kiem?q=${encodeURIComponent(val.trim())}` : '/tim-kiem'
                window.history.replaceState({}, '', nextUrl)
              }}
              placeholder="Tìm kiếm phim, diễn viên..."
              className="w-full rounded-xl border border-white/10 bg-white/[0.06] py-2 pl-10 pr-4 text-xs text-white placeholder:text-white/45 transition focus:border-[#F5C451]/70 focus:bg-[#121626] focus:outline-none"
            />
          </div>

          {/* Live Total Movies Counter Pill (auto-updated from live source APIs) */}
          {totalMovies > 0 && (
            <div
              title="Tổng số phim đang có trên các nguồn LumiPlay (tự cập nhật hàng ngày)"
              className="hidden items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1.5 text-[11px] font-bold text-white/85 xl:inline-flex"
            >
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
              </span>
              <span className="text-[#F5C451]">{totalMovies.toLocaleString('vi-VN')}</span>
              <span className="text-white/60">phim</span>
            </div>
          )}

          <nav className="ml-auto hidden items-center gap-1 md:flex">
            {(
              [
                ['home', 'Trang chủ', Home],
                ['browse', 'Khám phá', Compass],
                ['library', 'Cá nhân', Bookmark],
                ['settings', 'Cài đặt', Settings],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                onClick={() => goTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  tab === id && !selectedMovie
                    ? 'text-[#F5C451] bg-white/[0.08]'
                    : 'text-white/75 hover:bg-white/[0.05] hover:text-white'
                }`}
              >
                <Icon size={15} />
                {label}
              </button>
            ))}

            {/* Cobephim-style "Tải ứng dụng LumiPlay" dropdown (auto-synced with GitHub Releases) */}
            <div ref={downloadMenuRef} className="relative ml-2">
              <button
                onClick={() => setShowDownloadMenu((v) => !v)}
                className="flex items-center gap-2 rounded-xl bg-white/[0.08] px-3 py-1.5 text-left ring-1 ring-white/10 transition-all duration-200 hover:bg-white/15 hover:ring-[#F5C451]/60 active:scale-95"
              >
                <Download size={16} className="text-[#F5C451]" />
                <div className="leading-tight">
                  <span className="block text-[10px] text-white/65">Tải ứng dụng</span>
                  <span className="block text-xs font-extrabold text-white">LumiPlay</span>
                </div>
              </button>

              {showDownloadMenu && (
                <div className="animate-pop-in absolute right-0 mt-2 w-72 rounded-2xl border border-white/15 bg-[#141826]/95 p-4 shadow-2xl backdrop-blur-xl">
                  <div className="flex items-center gap-3">
                    <img src="/icon-512.png" alt="LumiPlay" className="h-12 w-12 rounded-xl shadow-md" />
                    <div>
                      <p className="text-xs font-bold text-white">Chọn thiết bị để tải & cài đặt</p>
                      <p className="mt-0.5 text-[11px] text-[#F5C451]">Phiên bản {latestApkVer} (GitHub)</p>
                    </div>
                  </div>
                  <div className="mt-3.5 grid grid-cols-2 gap-2">
                    <button
                      onClick={() => {
                        setShowDownloadMenu(false)
                        setShowTvGuide(true)
                      }}
                      className="flex items-center justify-center gap-1.5 rounded-xl bg-white/10 py-2.5 text-xs font-bold text-white ring-1 ring-white/15 transition hover:bg-[#F5C451] hover:text-[#0A0A14]"
                    >
                      <Tv size={15} /> Android TV
                    </button>
                    <a
                      href={latestApkUrl}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => setShowDownloadMenu(false)}
                      className="flex items-center justify-center gap-1.5 rounded-xl bg-white/10 py-2.5 text-xs font-bold text-white ring-1 ring-white/15 transition hover:bg-[#F5C451] hover:text-[#0A0A14]"
                    >
                      <Smartphone size={15} /> Điện thoại
                    </a>
                  </div>
                  <p className="mt-2.5 text-center text-[10px] text-white/45">
                    iPhone/iPad: Mở Safari → Chia sẻ → Thêm vào MH chính
                  </p>
                </div>
              )}
            </div>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="pb-20 md:pb-8">
        {selectedMovie ? (
          <DetailView
            movie={selectedMovie}
            onBack={goBackStep}
            onPlay={openPlayer}
          />
        ) : tab === 'home' ? (
          <div className="space-y-8 pb-6">
            {/* Compact VSMOV-Style Cinematic Hero Banner */}
            {hero ? (
              <div className="group/hero relative h-[52vh] min-h-[340px] max-h-[440px] w-full overflow-hidden bg-[#0A0A14]">
                {/* Stacked crossfading backdrops (zero black flash) */}
                {heroMovies.map((hm, idx) => (
                  <img
                    key={hm.slug + idx}
                    src={hm.thumbUrl || hm.posterUrl}
                    alt={hm.name}
                    decoding="async"
                    className={`absolute inset-0 h-full w-full object-cover object-center transition-all duration-700 ease-out ${
                      idx === heroIdx ? 'scale-[1.02] opacity-100' : 'scale-100 opacity-0'
                    }`}
                  />
                ))}

                {/* Deep cinematic vignettes */}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0A0A14] via-[#0A0A14]/35 to-black/40" />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0A0A14]/95 via-[#0A0A14]/45 to-transparent" />

                {/* Left / Right edge circular arrows */}
                <button
                  onClick={() => setHeroIdx((i) => (i - 1 + heroMovies.length) % heroMovies.length)}
                  aria-label="Phim trước"
                  className="absolute left-4 top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white ring-1 ring-white/20 backdrop-blur-md transition-all duration-200 hover:scale-110 hover:bg-[#F5C451] hover:text-[#0A0A14] sm:flex"
                >
                  <ChevronLeft size={22} />
                </button>
                <button
                  onClick={() => setHeroIdx((i) => (i + 1) % heroMovies.length)}
                  aria-label="Phim tiếp theo"
                  className="absolute right-4 top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white ring-1 ring-white/20 backdrop-blur-md transition-all duration-200 hover:scale-110 hover:bg-[#F5C451] hover:text-[#0A0A14] sm:flex"
                >
                  <ChevronRight size={22} />
                </button>

                {/* Hero Content + Thumbnail Strip */}
                <div className="absolute inset-x-0 bottom-0 mx-auto flex max-w-[1440px] items-end justify-between px-4 pb-6 sm:px-8 lg:px-14">
                  <div key={hero.slug} className="animate-hero-text max-w-xl space-y-2.5">
                    <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#F5C451]">
                      ★ PHIM ĐỀ CỬ LUMIPLAY
                    </p>

                    <h1 className="line-clamp-2 py-0.5 text-2xl font-black uppercase leading-snug tracking-tight text-white drop-shadow-xl sm:text-3xl lg:text-4xl">
                      {hero.name}
                    </h1>

                    {hero.originName && (
                      <p className="line-clamp-1 text-xs font-medium text-white/75 sm:text-sm">
                        {hero.originName}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                      {(hero.episodeCurrent || hero.quality) && (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600/90 px-3 py-1 text-white shadow">
                          <span className="h-1.5 w-1.5 rounded-full bg-white" />
                          {hero.episodeCurrent || hero.quality}
                        </span>
                      )}
                      {hero.year && (
                        <span className="rounded-full bg-white/15 px-3 py-1 text-white backdrop-blur-md">
                          {hero.year}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 pt-2">
                      <button
                        onClick={() => openMovie(hero)}
                        className="inline-flex items-center gap-2 rounded-full bg-[#F5C451] px-6 py-3 text-xs font-extrabold uppercase tracking-wide text-[#0A0A14] shadow-[0_10px_28px_rgba(245,196,81,0.4)] transition-all duration-200 hover:scale-105 hover:brightness-110 active:scale-95 sm:text-sm"
                      >
                        <Play size={16} fill="currentColor" /> Xem Ngay
                      </button>
                      <button
                        onClick={() => openMovie(hero)}
                        className="inline-flex items-center gap-2 rounded-full bg-white/10 px-5 py-3 text-xs font-bold uppercase tracking-wide text-white ring-1 ring-white/25 backdrop-blur-md transition-all duration-200 hover:bg-white/20 active:scale-95 sm:text-sm"
                      >
                        Chi tiết phim →
                      </button>
                    </div>
                  </div>

                  {/* Interactive thumbnail strip with 6s animated gold progress bar */}
                  <div className="hidden items-center gap-2.5 lg:flex">
                    {heroMovies.map((hm, idx) => (
                      <button
                        key={hm.slug + idx}
                        onClick={() => setHeroIdx(idx)}
                        className={`relative h-14 w-24 overflow-hidden rounded-lg transition-all duration-300 ${
                          idx === heroIdx
                            ? 'scale-110 ring-2 ring-[#F5C451] shadow-[0_8px_20px_rgba(0,0,0,0.6)]'
                            : 'opacity-55 ring-1 ring-white/20 hover:scale-105 hover:opacity-95'
                        }`}
                      >
                        <img
                          src={hm.thumbUrl || hm.posterUrl}
                          alt={hm.name}
                          className="h-full w-full object-cover"
                        />
                        {idx === heroIdx && (
                          <span
                            key={`prog-${heroIdx}`}
                            className="animate-hero-progress absolute bottom-0 left-0 right-0 h-1 bg-[#F5C451]"
                          />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="h-[72vh] min-h-[440px] w-full animate-pulse bg-gradient-to-b from-[#161A2C] to-[#0A0A14]" />
            )}

            {/* Cobephim-style Topic Gradient Cards ("Bạn đang quan tâm gì?") */}
            <section className="mx-auto max-w-[1440px] space-y-3 px-4 sm:px-6 lg:px-10">
              <h2 className="text-base font-bold text-white sm:text-lg">Bạn đang quan tâm gì?</h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {TOPIC_CARDS.map((tp) => (
                  <button
                    key={tp.id}
                    onClick={() => {
                      setBrowseCat(tp.id)
                      setBrowsePage(1)
                      setTab('browse')
                      navigateUrl(`/kham-pha?cat=${tp.id}&page=1`)
                    }}
                    style={{ background: `linear-gradient(135deg, ${tp.from}, ${tp.to})` }}
                    className="group relative overflow-hidden rounded-2xl p-4 text-left ring-1 ring-white/10 transition-all duration-300 hover:-translate-y-1 hover:ring-[#F5C451]/60"
                  >
                    <p className="text-sm font-extrabold text-white">{tp.label}</p>
                    <p className="mt-1 text-[11px] text-white/70">{tp.sub}</p>
                    <span className="mt-3 inline-block text-[11px] font-semibold text-[#F5C451] opacity-85 group-hover:translate-x-1 transition-transform">
                      Xem chủ đề ›
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {/* Horizontal Cinema Carousels */}
            {homeLoading ? (
              <div className="space-y-8 px-4 sm:px-6 lg:px-10">
                {[0, 1].map((row) => (
                  <div key={row} className="space-y-3">
                    <div className="h-5 w-40 animate-pulse rounded-md bg-white/10" />
                    <div className="flex gap-3.5 overflow-hidden">
                      {[0, 1, 2, 3, 4, 5, 6].map((c) => (
                        <div
                          key={c}
                          className="aspect-[2/3] w-32 shrink-0 animate-pulse rounded-xl bg-[#141826] sm:w-40 md:w-44"
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mx-auto max-w-[1440px] space-y-8">
                {homeSections.map((sec) => (
                  <MovieRow
                    key={sec.title}
                    title={sec.title}
                    items={sec.items}
                    onSelect={openMovie}
                    onSeeAll={() => {
                      setBrowseCat(sec.cat)
                      setBrowsePage(1)
                      setTab('browse')
                      navigateUrl(`/kham-pha?cat=${sec.cat}&page=1`)
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        ) : tab === 'browse' ? (
          <div className="mx-auto max-w-7xl space-y-5 px-4 pt-4">
            {/* Bộ lọc phim (Thể loại, Quốc gia, Năm phát hành, Sắp xếp) */}
            <div className="rounded-2xl border border-white/10 bg-[#121521] p-4 shadow-xl">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F5C451]/15 text-[#F5C451]">
                    <Compass size={19} />
                  </div>
                  <div>
                    <h2 className="text-sm font-extrabold text-white sm:text-base">Bộ lọc phim</h2>
                    <p className="text-[11px] text-white/55">
                      Lọc phim theo thể loại, quốc gia, năm phát hành và sắp xếp.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      setDraftGenre('')
                      setDraftCountry('')
                      setDraftYear('')
                      setDraftStatus('')
                      setDraftSort('latest')
                      setBrowseGenre('')
                      setBrowseCountry('')
                      setBrowseYear('')
                      setBrowseStatus('')
                      setBrowseSort('latest')
                      setBrowsePage(1)
                      navigateUrl(`/kham-pha?cat=${browseCat}&page=1`)
                    }}
                    className="rounded-xl bg-white/10 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-white/20"
                  >
                    ↺ Xóa lọc
                  </button>
                  <button
                    onClick={() => {
                      setBrowseGenre(draftGenre)
                      setBrowseCountry(draftCountry)
                      setBrowseYear(draftYear)
                      setBrowseStatus(draftStatus)
                      setBrowseSort(draftSort)
                      setBrowsePage(1)
                      const p = new URLSearchParams({ cat: browseCat, page: '1' })
                      if (draftGenre) p.set('genre', draftGenre)
                      if (draftCountry) p.set('country', draftCountry)
                      if (draftYear) p.set('year', draftYear)
                      if (draftStatus) p.set('status', draftStatus)
                      navigateUrl(`/kham-pha?${p.toString()}`)
                    }}
                    className="rounded-xl bg-[#F5C451] px-4 py-2 text-xs font-extrabold text-[#0A0A14] shadow-md transition hover:brightness-110"
                  >
                    ✓ Áp dụng
                  </button>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-white/50">
                    Thể loại
                  </label>
                  <select
                    value={draftGenre}
                    onChange={(e) => setDraftGenre(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-[#0A0A14] px-3 py-2 text-xs text-white focus:border-[#F5C451] focus:outline-none"
                  >
                    {GENRE_OPTIONS.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-white/50">
                    Quốc gia
                  </label>
                  <select
                    value={draftCountry}
                    onChange={(e) => setDraftCountry(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-[#0A0A14] px-3 py-2 text-xs text-white focus:border-[#F5C451] focus:outline-none"
                  >
                    {COUNTRY_OPTIONS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-white/50">
                    Năm phát hành
                  </label>
                  <select
                    value={draftYear}
                    onChange={(e) => setDraftYear(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-[#0A0A14] px-3 py-2 text-xs text-white focus:border-[#F5C451] focus:outline-none"
                  >
                    {YEAR_OPTIONS.map((y) => (
                      <option key={y || 'all'} value={y}>
                        {y ? `Năm ${y}` : 'Tất cả năm'}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-white/50">
                    Trạng thái
                  </label>
                  <select
                    value={draftStatus}
                    onChange={(e) => setDraftStatus(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-[#0A0A14] px-3 py-2 text-xs text-white focus:border-[#F5C451] focus:outline-none"
                  >
                    {STATUS_OPTIONS.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-white/50">
                    Sắp xếp
                  </label>
                  <select
                    value={draftSort}
                    onChange={(e) => setDraftSort(e.target.value as 'latest' | 'year' | 'name')}
                    className="w-full rounded-xl border border-white/15 bg-[#0A0A14] px-3 py-2 text-xs text-white focus:border-[#F5C451] focus:outline-none"
                  >
                    <option value="latest">Mới cập nhật</option>
                    <option value="year">Năm sản xuất</option>
                    <option value="name">Tên A → Z</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
              {BROWSE_TABS.map((t) => (
                <button
                  key={t.id}
                  onClick={() => {
                    setBrowseCat(t.id)
                    setBrowsePage(1)
                    navigateUrl(`/kham-pha?cat=${t.id}&page=1`)
                  }}
                  className={`shrink-0 rounded-xl px-4 py-2 text-xs font-bold ${
                    browseCat === t.id ? 'bg-[#F5C451] text-[#0A0A14]' : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            {browseLoading ? (
              <div className="flex py-20 justify-center">
                <div className="h-9 w-9 animate-spin rounded-full border-4 border-[#F5C451] border-t-transparent" />
              </div>
            ) : (
              <div
                className={`grid grid-cols-2 gap-4 sm:grid-cols-4 ${
                  browseMovies.length > 0 && browseMovies.length % 6 === 0 ? 'md:grid-cols-6' : 'md:grid-cols-5'
                }`}
              >
                {browseMovies.map((m) => (
                  <MovieCard key={m.source + m.slug} movie={m} onClick={openMovie} />
                ))}
              </div>
            )}
            {/* Numbered Pagination Bar (< 1 2 3 ... Total >) */}
            <div className="flex flex-wrap items-center justify-center gap-1.5 pt-4">
              <button
                disabled={browsePage <= 1}
                onClick={() => {
                  const next = Math.max(1, browsePage - 1)
                  setBrowsePage(next)
                  navigateUrl(`/kham-pha?cat=${browseCat}&page=${next}`)
                }}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white transition hover:bg-white/20 disabled:opacity-30"
              >
                <ChevronLeft size={16} />
              </button>

              {(() => {
                const pages: (number | '...')[] = []
                const total = Math.max(1, browseTotalPages)
                const cur = browsePage
                if (total <= 7) {
                  for (let i = 1; i <= total; i++) pages.push(i)
                } else {
                  pages.push(1)
                  if (cur > 3) pages.push('...')
                  const start = Math.max(2, cur - 1)
                  const end = Math.min(total - 1, cur + 1)
                  for (let i = start; i <= end; i++) pages.push(i)
                  if (cur < total - 2) pages.push('...')
                  pages.push(total)
                }
                return pages.map((p, idx) =>
                  p === '...' ? (
                    <span key={`dots-${idx}`} className="px-2 text-xs text-white/40">
                      ...
                    </span>
                  ) : (
                    <button
                      key={p}
                      onClick={() => {
                        setBrowsePage(p)
                        navigateUrl(`/kham-pha?cat=${browseCat}&page=${p}`)
                      }}
                      className={`h-9 min-w-9 rounded-xl px-2.5 text-xs font-bold transition ${
                        p === cur
                          ? 'bg-[#F5C451] text-[#0A0A14] shadow-md'
                          : 'bg-white/10 text-white hover:bg-white/20'
                      }`}
                    >
                      {p}
                    </button>
                  )
                )
              })()}

              <button
                disabled={browsePage >= browseTotalPages}
                onClick={() => {
                  const next = Math.min(browseTotalPages, browsePage + 1)
                  setBrowsePage(next)
                  navigateUrl(`/kham-pha?cat=${browseCat}&page=${next}`)
                }}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white transition hover:bg-white/20 disabled:opacity-30"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        ) : tab === 'search' ? (
          <div className="mx-auto max-w-6xl space-y-5 px-4 pt-4">
            <div className="relative md:hidden">
              <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/40" />
              <input
                value={query}
                onChange={(e) => {
                  const val = e.target.value
                  setQuery(val)
                  const nextUrl = val.trim() ? `/tim-kiem?q=${encodeURIComponent(val.trim())}` : '/tim-kiem'
                  window.history.replaceState({}, '', nextUrl)
                }}
                placeholder="Nhập tên phim cần tìm (VSMOV + CineStream + MotPhim)..."
                className="w-full rounded-2xl border border-white/15 bg-[#141724] py-3 pl-11 pr-4 text-sm text-white placeholder:text-white/40 focus:border-[#F5C451] focus:outline-none"
              />
            </div>
            {searching ? (
              <div className="flex py-16 justify-center">
                <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#F5C451] border-t-transparent" />
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
                {searchResults.map((m) => (
                  <MovieCard key={m.source + m.slug} movie={m} onClick={openMovie} />
                ))}
              </div>
            )}
          </div>
        ) : tab === 'library' ? (
          <div className="mx-auto max-w-4xl space-y-6 px-4 pt-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Lịch sử xem</h2>
              <button
                onClick={() => {
                  clearHistory()
                  setHistoryFilter('')
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs text-red-400 hover:bg-red-500/20"
              >
                <Trash2 size={14} /> Xóa lịch sử
              </button>
            </div>
            <input
              value={historyFilter}
              onChange={(e) => setHistoryFilter(e.target.value)}
              placeholder="Tìm trong lịch sử xem..."
              className="w-full rounded-xl border border-white/10 bg-[#141724] px-3.5 py-2 text-xs text-white focus:border-[#F5C451] focus:outline-none"
            />
            <div className="space-y-2.5">
              {loadHistory()
                .filter((h) => h.name.toLowerCase().includes(historyFilter.toLowerCase()))
                .map((h) => (
                  <button
                    key={h.slug}
                    onClick={() =>
                      openMovie({
                        name: h.name,
                        originName: h.originName,
                        slug: h.slug,
                        posterUrl: h.posterUrl,
                        thumbUrl: h.posterUrl,
                        source: h.source,
                      })
                    }
                    className="flex w-full items-center gap-3 rounded-xl bg-[#141724] p-2.5 text-left ring-1 ring-white/10 hover:ring-[#F5C451]"
                  >
                    <img src={h.posterUrl} alt={h.name} className="h-16 w-12 rounded-lg object-cover" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-white">{h.name}</p>
                      <p className="text-xs text-[#F5C451]">Tập {h.episodeName}</p>
                    </div>
                  </button>
                ))}
            </div>
            <h2 className="pt-2 text-lg font-bold">Phim yêu thích</h2>
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
              {loadFavorites().map((m) => (
                <MovieCard key={m.slug} movie={m} onClick={openMovie} />
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-2xl space-y-5 px-4 pt-6">
            <h2 className="text-xl font-extrabold text-white">Cài Đặt</h2>

            <div className="grid grid-cols-2 gap-3">
              <button
                disabled={isSyncing}
                onClick={syncAllSources}
                className="rounded-xl bg-[#F5C451] py-2.5 text-xs font-extrabold text-[#0A0A14] shadow-lg transition hover:brightness-110 disabled:opacity-50 sm:text-sm"
              >
                {isSyncing ? 'Đang đồng bộ...' : 'Đồng bộ tất cả'}
              </button>
              <button
                onClick={() => setShowAddSrc((v) => !v)}
                className="rounded-xl bg-[#141826] py-2.5 text-xs font-bold text-white ring-1 ring-white/15 transition hover:bg-white/10 sm:text-sm"
              >
                + Thêm API
              </button>
            </div>

            {lastSync && (
              <p className="text-xs text-white/50">
                Tự động đồng bộ mỗi khi mở web • Lần cập nhật gần nhất: {lastSync}
              </p>
            )}
            {syncMsg && <p className="text-xs font-semibold text-emerald-400">{syncMsg}</p>}

            {showAddSrc && (
              <div className="space-y-2.5 rounded-2xl border border-white/10 bg-[#141826] p-4">
                <input
                  value={newSrcName}
                  onChange={(e) => setNewSrcName(e.target.value)}
                  placeholder="Tên nguồn (VD: OPhim, NguonC...)"
                  className="w-full rounded-xl border border-white/10 bg-[#0A0A14] px-3 py-2 text-xs text-white focus:border-[#F5C451] focus:outline-none"
                />
                <input
                  value={newSrcUrl}
                  onChange={(e) => setNewSrcUrl(e.target.value)}
                  placeholder="Tên miền (VD: https://ophim1.com/)"
                  className="w-full rounded-xl border border-white/10 bg-[#0A0A14] px-3 py-2 text-xs text-white focus:border-[#F5C451] focus:outline-none"
                />
                <button
                  onClick={() => {
                    if (!newSrcUrl.trim()) return
                    const cleanUrl = newSrcUrl.trim().endsWith('/') ? newSrcUrl.trim() : `${newSrcUrl.trim()}/`
                    const next: ApiSourceConfig[] = [
                      ...sources,
                      {
                        id: `custom_${Date.now()}`,
                        name: newSrcName.trim() || 'Nguồn tùy chỉnh',
                        url: cleanUrl,
                        type: 'vsmov',
                        enabled: true,
                      },
                    ]
                    setSources(next)
                    saveSources(next)
                    setNewSrcName('')
                    setNewSrcUrl('')
                    setShowAddSrc(false)
                    setSyncMsg('Đã lưu nguồn mới vào danh sách!')
                  }}
                  className="w-full rounded-xl bg-[#F5C451] py-2 text-xs font-bold text-[#0A0A14]"
                >
                  Lưu nguồn mới
                </button>
              </div>
            )}

            <p className="text-xs font-medium text-white/55">
              Danh sách nguồn ({sources.length}) — bấm để chỉnh sửa & cập nhật
            </p>

            <div className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-[#141826]">
              {sources.map((src) => {
                const isExp = expandedSrc === src.id
                const st = statusMap[src.id]
                return (
                  <div key={src.id} className="p-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <button
                        onClick={() => {
                          if (isExp) {
                            setExpandedSrc(null)
                          } else {
                            setExpandedSrc(src.id)
                            setEditUrl(src.url)
                          }
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-2">
                          <span className="rounded-md bg-[#F5C451]/15 px-1.5 py-0.5 text-[11px] font-extrabold text-[#F5C451] ring-1 ring-[#F5C451]/35">
                            {src.type === 'vsmov'
                              ? 'N1'
                              : src.type === 'phimapi'
                                ? 'N2'
                                : src.type === 'nguonc'
                                  ? 'N3'
                                  : src.type === 'motphim'
                                    ? 'N4'
                                    : src.type === 'cobephim'
                                      ? 'N5'
                                      : 'N6'}
                          </span>
                          <span className="text-sm font-bold text-white">{src.name}</span>
                          {st !== undefined && st !== null && (
                            <span
                              className={`h-2 w-2 rounded-full ${st ? 'bg-emerald-400' : 'bg-red-400'}`}
                            />
                          )}
                        </div>
                        <p className="truncate text-xs text-white/50">{src.url}</p>
                      </button>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={src.enabled}
                        onClick={() => {
                          const next = sources.map((s) => (s.id === src.id ? { ...s, enabled: !s.enabled } : s))
                          setSources(next)
                          saveSources(next)
                        }}
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 ${
                          src.enabled ? 'bg-[#F5C451]' : 'bg-white/15'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full transition-transform duration-200 ${
                            src.enabled ? 'translate-x-6 bg-[#0A0A14]' : 'translate-x-1 bg-white/70'
                          }`}
                        />
                      </button>
                    </div>

                    {isExp && (
                      <div className="mt-3 space-y-2 border-t border-white/10 pt-3">
                        <input
                          value={editUrl}
                          onChange={(e) => setEditUrl(e.target.value)}
                          className="w-full rounded-xl border border-white/15 bg-[#0A0A14] px-3 py-2 text-xs text-white focus:border-[#F5C451] focus:outline-none"
                        />
                        <div className="flex gap-2">
                          <button
                            onClick={() => {
                              const clean = editUrl.trim().endsWith('/') ? editUrl.trim() : `${editUrl.trim()}/`
                              const next = sources.map((s) => (s.id === src.id ? { ...s, url: clean } : s))
                              setSources(next)
                              saveSources(next)
                              setSyncMsg(`Đã lưu tên miền cho ${src.name}`)
                            }}
                            className="flex-1 rounded-xl bg-[#F5C451] py-2 text-xs font-bold text-[#0A0A14]"
                          >
                            Lưu
                          </button>
                          <button
                            onClick={async () => {
                              setSyncMsg(`Đang kiểm tra ${src.name}...`)
                              const ok = await pingOneSource(src)
                              setStatusMap((prev) => ({ ...prev, [src.id]: ok }))
                              setSyncMsg(ok ? `${src.name}: Đã kết nối & cập nhật!` : `${src.name}: Không kết nối được.`)
                              if (ok) setSyncNonce((n) => n + 1)
                            }}
                            className="flex-1 rounded-xl bg-white/10 py-2 text-xs font-bold text-white hover:bg-white/20"
                          >
                            Cập nhật
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                onClick={() => {
                  localStorage.removeItem('lumiplay_sources')
                  const defs = loadSources()
                  setSources(defs)
                  setSyncMsg('Đã khôi phục danh sách nguồn mặc định!')
                }}
                className="rounded-xl bg-[#141826] py-2.5 text-xs font-bold text-white ring-1 ring-white/10 hover:bg-white/10"
              >
                Mặc định
              </button>
              <button
                onClick={() => {
                  clearHistory()
                  setSyncMsg('Đã xóa toàn bộ lịch sử xem!')
                }}
                className="rounded-xl bg-[#141826] py-2.5 text-xs font-bold text-red-400 ring-1 ring-white/10 hover:bg-red-500/15"
              >
                Xóa lịch sử
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Mobile / iOS PWA Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-white/10 bg-[#0A0A14]/95 py-2 backdrop-blur-md md:hidden">
        {(
          [
            ['home', 'Trang chủ', Home],
            ['browse', 'Khám phá', Compass],
            ['search', 'Tìm kiếm', Search],
            ['library', 'Cá nhân', Bookmark],
            ['settings', 'Cài đặt', Settings],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            onClick={() => goTab(id)}
            className={`flex flex-col items-center gap-0.5 px-2 py-1 text-[10px] font-semibold ${
              tab === id && !selectedMovie ? 'text-[#F5C451]' : 'text-white/60'
            }`}
          >
            <Icon size={19} />
            {label}
          </button>
        ))}
      </nav>

      {/* Android TV Downloader Guide Modal */}
      {showTvGuide && (
        <div
          onClick={() => setShowTvGuide(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-2xl border border-white/15 bg-[#141826] p-6 shadow-2xl"
          >
            <div className="flex items-center gap-3">
              <img src="/icon-512.png" alt="LumiPlay" className="h-12 w-12 rounded-xl" />
              <div>
                <h3 className="text-base font-extrabold text-white">Cài LumiPlay lên Android TV</h3>
                <p className="text-xs text-[#F5C451]">Phiên bản mới nhất: {latestApkVer}</p>
              </div>
            </div>

            <div className="rounded-xl border border-[#F5C451]/40 bg-[#0A0A14] p-4 text-center">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-white/55">
                Mã / Link nhập vào Downloader (mục Home)
              </p>
              <p className="mt-1.5 select-all text-xl font-black tracking-wide text-[#F5C451]">
                {TV_DOWNLOADER_CODE}
              </p>
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(TV_DOWNLOADER_CODE)
                  setCopiedTvCode(true)
                  setTimeout(() => setCopiedTvCode(false), 2000)
                }}
                className="mt-2.5 rounded-lg bg-white/10 px-3 py-1 text-[11px] font-bold text-white hover:bg-[#F5C451] hover:text-[#0A0A14]"
              >
                {copiedTvCode ? 'Đã sao chép!' : 'Sao chép mã'}
              </button>
            </div>

            <ol className="space-y-2 text-xs leading-relaxed text-white/80">
              <li>
                <strong className="text-white">Bước 1:</strong> Trên Android TV, mở <strong>CH Play</strong> tải app{' '}
                <strong>Downloader by AFTVnews</strong> (nhớ cấp quyền <em>Cài đặt ứng dụng không xác định</em>).
              </li>
              <li>
                <strong className="text-white">Bước 2:</strong> Mở <strong>Downloader → mục Home</strong> → nhập{' '}
                <code className="rounded bg-white/10 px-1.5 py-0.5 text-[#F5C451]">{TV_DOWNLOADER_CODE}</code> → bấm{' '}
                <strong>Go</strong>.
              </li>
              <li>
                <strong className="text-white">Bước 3:</strong> Tải xong bấm <strong>Cài đặt (Install)</strong> →{' '}
                <strong>Mở</strong> là xem ngay bằng remote!
              </li>
            </ol>

            <div className="flex gap-2 pt-1">
              <a
                href={latestApkUrl}
                target="_blank"
                rel="noreferrer"
                className="flex-1 rounded-xl bg-white/10 py-2.5 text-center text-xs font-bold text-white hover:bg-white/20"
              >
                Tải file APK (USB)
              </a>
              <button
                onClick={() => setShowTvGuide(false)}
                className="flex-1 rounded-xl bg-[#F5C451] py-2.5 text-xs font-extrabold text-[#0A0A14]"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Video Player Modal */}
      {playerState && (
        <PlayerModal
          movie={playerState.detail}
          servers={playerState.servers}
          initialServerIndex={playerState.serverIdx}
          initialEpisodeIndex={playerState.epIdx}
          initialPositionSec={playerState.posSec}
          onEpisodeChange={(epSlug, svIdx) => {
            const srcParam = playerState.detail.source !== 'vsmov' ? `&src=${playerState.detail.source}` : ''
            const nextUrl = `/xem-phim/${encodeURIComponent(playerState.detail.slug)}?tap=${encodeURIComponent(epSlug)}&sv=${svIdx}${srcParam}`
            window.history.replaceState({}, '', nextUrl)
          }}
          onClose={goBackStep}
        />
      )}
    </div>
  )
}

export default App
