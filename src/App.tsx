import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUp,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Compass,
  Dices,
  Download,
  Heart,
  Home,
  Play,
  RefreshCw,
  Search,
  Settings,
  Smartphone,
  Trash2,
  Tv,
  X,
} from 'lucide-react'
import {
  type CatalogStats,
  fetchNguoncPaged,
  fetchPhimApiV1Paged,
  getCatalogStats,
  getCobephimLatest,
  getCombinedBrowsePaged,
  getMephimLatest,
  getMotphimLatest,
  getNguoncLatest,
  getPhimApiLatest,
  getRophimLatest,
  getVsmovCategory,
  getVsmovList,
  searchCobephim,
  searchMephim,
  searchMotphim,
  searchNguonc,
  searchPhimApi,
  searchRophim,
  searchVsmov,
  setForceFreshFetch,
} from './api/movieSources'
import { MovieCard } from './components/MovieCard'
import { MovieRow } from './components/MovieRow'
import { AccountPanel, HeaderAccountButton } from './components/AccountPanel'

const PlayerModal = lazy(() => import('./components/PlayerModal').then((m) => ({ default: m.PlayerModal })))
const DetailView = lazy(() => import('./pages/DetailView').then((m) => ({ default: m.DetailView })))
const RandomPickModal = lazy(() =>
  import('./components/RandomPickModal').then((m) => ({ default: m.RandomPickModal }))
)
import {
  type AuthUser,
  fetchCloudAdminSources,
  fetchCurrentUser,
  getSavedUser,
  pullCloudUserData,
  saveCloudAdminSources,
} from './api/authSync'
import {
  clearHistory,
  loadFavorites,
  loadHistory,
  loadSources,
  mergeCloudDataIntoLocal,
  removeHistoryItem,
  saveSources,
  toggleFavorite,
  withDefaultBackupUrls,
} from './store/localStore'
import type { ApiSourceConfig, EpisodeServer, MovieDetail, MovieItem, SubSourceItem } from './types/movie'
import { dedupeMovies, formatEpisodeBadge, isUnreleasedMovie, normalizeCompactKey, normalizeVi, updatePageMeta } from './utils/movieUtils'

type Tab = 'home' | 'browse' | 'search' | 'library' | 'settings' | 'not-found'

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
  const GENRE_ID_SET = new Set(GENRE_OPTIONS.map((g) => g.id).filter(Boolean))
  const LIST_CAT_SET = new Set(BROWSE_TABS.map((t) => t.id))

  const extractBrowseFromParams = (p: URLSearchParams) => {
    const rawCat = p.get('cat') || ''
    const rawGenre = p.get('genre') || ''
    // If URL has ?cat=hanh-dong (a genre slug) and no explicit genre, map it to genre!
    const isCatGenre = Boolean(rawCat && GENRE_ID_SET.has(rawCat) && rawCat !== 'hoat-hinh')
    const genre = rawGenre || (isCatGenre || rawCat === 'hoat-hinh' ? rawCat : '')
    const cat = LIST_CAT_SET.has(rawCat) ? rawCat : 'phim-moi-cap-nhhat'
    return {
      cat,
      genre,
      country: p.get('country') || '',
      year: p.get('year') || '',
      status: p.get('status') || '',
      sort: (p.get('sort') as 'latest' | 'year' | 'name') || 'latest',
      page: Math.max(1, Number(p.get('page')) || 1),
    }
  }

  const buildBrowseUrl = (opts: {
    cat?: string
    genre?: string
    country?: string
    year?: string
    status?: string
    sort?: string
    page?: number
  }) => {
    const p = new URLSearchParams()
    if (opts.cat) p.set('cat', opts.cat)
    if (opts.genre) p.set('genre', opts.genre)
    if (opts.country) p.set('country', opts.country)
    if (opts.year) p.set('year', opts.year)
    if (opts.status) p.set('status', opts.status)
    if (opts.sort && opts.sort !== 'latest') p.set('sort', opts.sort)
    p.set('page', String(opts.page || 1))
    return `/kham-pha?${p.toString()}`
  }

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
    if (path === '/' || path === '/index.html') {
      return { tab: 'home' as Tab, movieSlug: null, movieSource: 'vsmov' as const, watchTap: null }
    }
    if (path === '/kham-pha') return { tab: 'browse' as Tab, movieSlug: null, movieSource: 'vsmov' as const, watchTap: null }
    if (path === '/tim-kiem') return { tab: 'search' as Tab, movieSlug: null, movieSource: 'vsmov' as const, watchTap: null }
    if (path === '/ca-nhan') return { tab: 'library' as Tab, movieSlug: null, movieSource: 'vsmov' as const, watchTap: null }
    if (path === '/cai-dat') return { tab: 'settings' as Tab, movieSlug: null, movieSource: 'vsmov' as const, watchTap: null }
    return { tab: 'not-found' as Tab, movieSlug: null, movieSource: 'vsmov' as const, watchTap: null }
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
    if (nextTab === 'browse') {
      setBrowseCat('phim-moi-cap-nhhat')
      setBrowseGenre('')
      setBrowseCountry('')
      setBrowseYear('')
      setBrowseStatus('')
      setBrowseSort('latest')
      setBrowsePage(1)
    }
    const map: Record<Tab, string> = {
      home: '/',
      browse: '/kham-pha',
      search: '/tim-kiem',
      library: '/ca-nhan',
      settings: '/cai-dat',
      'not-found': '/',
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
    const slowParam = new URLSearchParams(window.location.search).get('slowTest') === '1' ? '&slowTest=1' : ''
    navigateUrl(`/xem-phim/${encodeURIComponent(detail.slug)}?tap=${tapParam}${srcParam}${slowParam}`)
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
          const parsed = extractBrowseFromParams(p)
          setBrowseCat(parsed.cat)
          setBrowseGenre(parsed.genre)
          setDraftGenre(parsed.genre)
          setBrowseCountry(parsed.country)
          setDraftCountry(parsed.country)
          setBrowseYear(parsed.year)
          setDraftYear(parsed.year)
          setBrowseStatus(parsed.status)
          setDraftStatus(parsed.status)
          setBrowseSort(parsed.sort)
          setDraftSort(parsed.sort)
          setBrowsePage(parsed.page)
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
  const initialBrowse = extractBrowseFromParams(initialParams)
  const [browseCat, setBrowseCat] = useState(initialBrowse.cat)
  const [browseGenre, setBrowseGenre] = useState(initialBrowse.genre)
  const [browseCountry, setBrowseCountry] = useState(initialBrowse.country)
  const [browseYear, setBrowseYear] = useState(initialBrowse.year)
  const [browseStatus, setBrowseStatus] = useState(initialBrowse.status)
  const [browseSort, setBrowseSort] = useState<'latest' | 'year' | 'name'>(initialBrowse.sort)
  const [draftGenre, setDraftGenre] = useState(initialBrowse.genre)
  const [draftCountry, setDraftCountry] = useState(initialBrowse.country)
  const [draftYear, setDraftYear] = useState(initialBrowse.year)
  const [draftStatus, setDraftStatus] = useState(initialBrowse.status)
  const [draftSort, setDraftSort] = useState<'latest' | 'year' | 'name'>(initialBrowse.sort)
  const [browsePage, setBrowsePage] = useState(initialBrowse.page)
  const [browseTotalPages, setBrowseTotalPages] = useState(1)
  const [browseMovies, setBrowseMovies] = useState<MovieItem[]>([])
  const [browseLoading, setBrowseLoading] = useState(false)

  // Search state (synced with ?q=...)
  const [query, setQuery] = useState(initialParams.get('q') || '')
  const [searchResults, setSearchResults] = useState<MovieItem[]>([])
  const [searching, setSearching] = useState(() => Boolean((initialParams.get('q') || '').trim()))
  const [searchError, setSearchError] = useState<string | null>(null)
  const [searchRetryNonce, setSearchRetryNonce] = useState(0)

  // Account, Library & Settings
  const [authUser, setAuthUser] = useState<AuthUser | null>(() => getSavedUser())
  const [, setLibRefresh] = useState(0)
  const [historyFilter, setHistoryFilter] = useState('')
  const [showScrollTop, setShowScrollTop] = useState(false)
  const [showRandomPick, setShowRandomPick] = useState(false)

  const randomPool = useMemo(() => {
    const all = [...heroMovies, ...homeSections.flatMap((s) => s.items)]
    return dedupeMovies(all)
  }, [heroMovies, homeSections])

  useEffect(() => {
    const onScroll = () => setShowScrollTop(window.scrollY > 480)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  const [sources, setSources] = useState<ApiSourceConfig[]>(() => loadSources())
  const hasCloudSourcesRef = useRef(false)
  const [headerSearchFocused, setHeaderSearchFocused] = useState(false)
  const headerSearchBoxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!headerSearchFocused) return
    const onDown = (e: MouseEvent) => {
      if (headerSearchBoxRef.current && !headerSearchBoxRef.current.contains(e.target as Node)) {
        setHeaderSearchFocused(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [headerSearchFocused])

  // Auto-sync user session, cloud history/favorites & Admin sources on startup
  useEffect(() => {
    fetchCurrentUser().then(async (u) => {
      setAuthUser(u)
      if (u) {
        const cloud = await pullCloudUserData()
        if (cloud) {
          mergeCloudDataIntoLocal(cloud.history, cloud.favorites)
          setLibRefresh((n) => n + 1)
        }
      }
    })
    fetchCloudAdminSources().then((remote) => {
      if (remote && remote.length > 0) {
        hasCloudSourcesRef.current = true
        // Always ensure built-in N7 (RoPhim) & default backupUrls are preserved even if cloud Admin config was saved earlier
        const merged = [...remote]
        if (!merged.some((s) => s.type === 'rophim' || s.id === 'rophim')) {
          merged.push({ id: 'rophim', name: 'RoPhim', url: 'https://rophimz.org.vc/', backupUrls: ['https://rophim.me/'], type: 'rophim', enabled: true })
        }
        const normalized = withDefaultBackupUrls(merged)
        setSources(normalized)
        saveSources(normalized)
      }
    })
  }, [])
  const [showDownloadMenu, setShowDownloadMenu] = useState(false)
  const downloadMenuRef = useRef<HTMLDivElement>(null)
  const [showTvGuide, setShowTvGuide] = useState(false)
  const [copiedTvCode, setCopiedTvCode] = useState(false)
  const TV_DOWNLOADER_CODE = 'tinyurl.com/255b8fwf'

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
  const [catalogStats, setCatalogStats] = useState<CatalogStats | null>(null)
  const [showStatsMenu, setShowStatsMenu] = useState(false)
  const statsMenuRef = useRef<HTMLDivElement>(null)

  const refreshCatalogStats = async (forceFresh = false) => {
    try {
      const st = await getCatalogStats(forceFresh)
      if (st.totalMovies > 0) {
        setTotalMovies(st.totalMovies)
        setCatalogStats(st)
      }
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    if (!showStatsMenu) return
    const onDown = (e: MouseEvent) => {
      if (statsMenuRef.current && !statsMenuRef.current.contains(e.target as Node)) {
        setShowStatsMenu(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [showStatsMenu])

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

    // Only use static /sources.json as fallback when D1 Admin config is empty (never overwrite Admin D1 edits!)
    fetch(`/sources.json?t=${Math.floor(Date.now() / 60000)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => {
        if (hasCloudSourcesRef.current) return
        if (!cfg?.sources || !Array.isArray(cfg.sources)) return
        setSources((prev) => {
          if (hasCloudSourcesRef.current) return prev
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
    refreshCatalogStats(false)
  }, [])
  const [syncNonce, setSyncNonce] = useState(0)
  const [isSyncing, setIsSyncing] = useState(false)
  const [syncMsg, setSyncMsg] = useState('')
  const [lastSync, setLastSync] = useState(() => localStorage.getItem('lumiplay_last_sync') || '')
  const [statusMap, setStatusMap] = useState<Record<string, boolean | null>>({})
  const [expandedSrc, setExpandedSrc] = useState<string | null>(null)
  const [editUrl, setEditUrl] = useState('')
  const [editSubSources, setEditSubSources] = useState<SubSourceItem[]>([])
  const [newSubName, setNewSubName] = useState('')
  const [newSubUrl, setNewSubUrl] = useState('')
  const [showAddSrc, setShowAddSrc] = useState(false)
  const [newSrcName, setNewSrcName] = useState('')
  const [newSrcUrl, setNewSrcUrl] = useState('')
  const [newSrcBackups, setNewSrcBackups] = useState('')

  const normalizeSingleUrl = (raw: string): string => {
    const t = raw.trim()
    if (!t) return ''
    const withProto = /^https?:\/\//i.test(t) ? t : `https://${t}`
    return withProto.endsWith('/') ? withProto : `${withProto}/`
  }

  const parseBackupUrlsInput = (raw: string): string[] =>
    Array.from(
      new Set(
        raw
          .split(/[,\n]+/)
          .map((u) => normalizeSingleUrl(u))
          .filter(Boolean)
      )
    )

  // Pull-to-Refresh state (mobile/tablet touch swipe down at top of page)
  const [pullDist, setPullDist] = useState(0)
  const [isPullRefreshing, setIsPullRefreshing] = useState(false)
  const pullStartYRef = useRef<number | null>(null)
  const isSyncingRef = useRef(false)

  const pingOneSource = async (
    src: ApiSourceConfig
  ): Promise<{ ok: boolean; finalUrl?: string; redirected?: boolean }> => {
    try {
      const backups = [
        ...(src.subSources || []).map((x) => x.url),
        ...(src.backupUrls || []),
      ]
        .filter(Boolean)
        .join(',')
      const qs = new URLSearchParams({ url: src.url, type: src.type })
      if (backups) qs.set('backups', backups)
      const res = await fetch(`/api/detect-domain?${qs.toString()}`)
      if (!res.ok) return { ok: false }
      const data = (await res.json()) as {
        ok?: boolean
        finalUrl?: string
        redirected?: boolean
      }
      return {
        ok: Boolean(data?.ok),
        finalUrl: typeof data?.finalUrl === 'string' ? data.finalUrl : undefined,
        redirected: Boolean(data?.redirected),
      }
    } catch {
      return { ok: false }
    }
  }

  const syncAllSources = async (silent = false, overrideSources?: ApiSourceConfig[]) => {
    if (isSyncingRef.current) return
    isSyncingRef.current = true
    setIsSyncing(true)
    if (!silent) setSyncMsg('Đang dò tên miền & cập nhật phim mới từ tất cả nguồn...')

    const currentSources = overrideSources || sources
    const nextStatus: Record<string, boolean | null> = {}
    const updatedDomains: string[] = []
    let sourcesChanged = false

    const checkedSources = await Promise.all(
      currentSources.map(async (s) => {
        if (!s.enabled) {
          nextStatus[s.id] = null
          return s
        }
        const probe = await pingOneSource(s)
        nextStatus[s.id] = probe.ok
        if (probe.ok && probe.redirected && probe.finalUrl && probe.finalUrl !== s.url) {
          sourcesChanged = true
          updatedDomains.push(`${s.name} → ${probe.finalUrl}`)
          return { ...s, url: probe.finalUrl }
        }
        return s
      })
    )

    if (sourcesChanged) {
      setSources(checkedSources)
      saveSources(checkedSources)
      if (authUser?.role === 'admin') {
        saveCloudAdminSources(checkedSources)
      }
    }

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
    localStorage.setItem('lumiplay_last_sync_ts', String(Date.now()))
    localStorage.setItem('lumiplay_last_sync_day', new Date().toDateString())

    // Refresh coalesced Edge catalog health & rotate Home recommendations WITHOUT nocache=1 33-request stampede!
    setSyncNonce((n) => n + 1)
    await refreshCatalogStats(true)

    const okCount = Object.values(nextStatus).filter((v) => v === true).length
    const enabledCount = checkedSources.filter((s) => s.enabled).length
    if (!silent) {
      if (updatedDomains.length > 0) {
        setSyncMsg(
          `Đã tự động đổi tên miền (${updatedDomains.join(', ')}) & đồng bộ ${okCount}/${enabledCount} nguồn!`
        )
      } else {
        setSyncMsg(`Đã đồng bộ & cập nhật phim mới (${okCount}/${enabledCount} nguồn hoạt động)!`)
      }
    }
    setIsSyncing(false)
    isSyncingRef.current = false
  }

  // Auto-sync on startup (if > 60 min or new day), every 60 minutes, on tab visibility return (>15 min), and on login
  useEffect(() => {
    const checkAndSyncIfStale = (thresholdMs: number) => {
      const lastTs = Number(localStorage.getItem('lumiplay_last_sync_ts') || '0')
      const lastDay = localStorage.getItem('lumiplay_last_sync_day') || ''
      if (Date.now() - lastTs > thresholdMs || lastDay !== new Date().toDateString()) {
        syncAllSources(true)
      }
    }
    checkAndSyncIfStale(60 * 60 * 1000)
    const hourlyTimer = setInterval(() => {
      syncAllSources(true)
    }, 60 * 60 * 1000)
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        checkAndSyncIfStale(15 * 60 * 1000)
      }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      clearInterval(hourlyTimer)
      document.removeEventListener('visibilitychange', onVis)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Auto-sync movies & domains whenever user logs in
  const prevUserIdRef = useRef<string | null>(authUser?.id || null)
  useEffect(() => {
    const curId = authUser?.id || null
    if (curId && curId !== prevUserIdRef.current) {
      syncAllSources(true)
    }
    prevUserIdRef.current = curId
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser?.id])

  // Dynamic document title & meta tags for non-detail routes
  useEffect(() => {
    if (selectedMovie || playerState) return
    if (tab === 'not-found') {
      updatePageMeta({ title: '404 — Không tìm thấy trang | LumiPlay' })
    } else if (tab === 'search') {
      const q = query.trim()
      updatePageMeta({
        title: q ? `Tìm kiếm "${q}" — LumiPlay` : 'Tìm kiếm phim — LumiPlay',
      })
    } else if (tab === 'browse') {
      const genreLabel = GENRE_OPTIONS.find((g) => g.id === browseGenre)?.label
      const catLabel = BROWSE_TABS.find((t) => t.id === browseCat)?.label
      const label = browseGenre && genreLabel ? `Phim ${genreLabel}` : catLabel || 'Khám phá phim'
      updatePageMeta({ title: `${label} — LumiPlay` })
    } else if (tab === 'library') {
      updatePageMeta({ title: 'Tủ phim cá nhân — LumiPlay' })
    } else if (tab === 'settings') {
      updatePageMeta({ title: 'Cài đặt nguồn phim — LumiPlay' })
    } else {
      updatePageMeta({ title: 'LumiPlay — Xem Phim Đa Nguồn Vietsub & Thuyết Minh' })
    }
  }, [tab, selectedMovie, playerState, query, browseGenre, browseCat])

  // Load Home (truly blended & deduplicated across ALL 7 enabled sources N1–N7 for EVERY section!)
  useEffect(() => {
    let cancelled = false
    setHomeLoading(true)
    const isManualRefresh = syncNonce > 0
    const pickPage = (maxPage: number) => (isManualRefresh ? 1 + Math.floor(Math.random() * maxPage) : 1)
    const shuffleList = <T,>(arr: T[]): T[] => {
      const copy = [...arr]
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[copy[i], copy[j]] = [copy[j], copy[i]]
      }
      return copy
    }
    const interleave = (lists: MovieItem[][]): MovieItem[] => {
      const pools = isManualRefresh ? shuffleList(lists) : lists
      const out: MovieItem[] = []
      const maxLen = Math.max(...pools.map((p) => p.length), 0)
      for (let i = 0; i < maxLen; i++) {
        for (const p of pools) {
          if (p[i]) out.push(p[i])
        }
      }
      return out
    }

    const pTrending = pickPage(4)
    const pSeries = pickPage(5)
    const pMovies1 = pickPage(5)
    const pAnime1 = pickPage(4)
    const pPhimApi = isManualRefresh ? pickPage(4) : 1
    const pNguonc = isManualRefresh ? pickPage(3) : 1

    Promise.all([
      getVsmovList('phim-moi-cap-nhat', 1),
      getPhimApiLatest(pPhimApi),
      getNguoncLatest(pNguonc),
      getMotphimLatest(),
      getCobephimLatest(),
      getMephimLatest(),
      getRophimLatest(),
      // Multi-source Trending (N1 + N2 page 2 + N3 page 2 + N7 + N5)
      getVsmovList('thinh-hanh', pTrending),
      getPhimApiLatest(pPhimApi + 1),
      getNguoncLatest(pNguonc + 1),
      // Multi-source Series (N2 + N3 + N1)
      fetchPhimApiV1Paged('/v1/api/danh-sach/phim-bo', pSeries, 24).then((r) => r.items).catch(() => [] as MovieItem[]),
      fetchNguoncPaged('/api/films/danh-sach/phim-bo', pSeries).then((r) => r.items).catch(() => [] as MovieItem[]),
      getVsmovList('phim-bo', pSeries),
      // Multi-source Movies (N2 + N3 + N1)
      fetchPhimApiV1Paged('/v1/api/danh-sach/phim-le', pMovies1, 24).then((r) => r.items).catch(() => [] as MovieItem[]),
      fetchNguoncPaged('/api/films/danh-sach/phim-le', pMovies1).then((r) => r.items).catch(() => [] as MovieItem[]),
      getVsmovList('phim-le', pMovies1),
      // Multi-source Anime (N2 + N3 + N1)
      fetchPhimApiV1Paged('/v1/api/danh-sach/hoat-hinh', pAnime1, 24).then((r) => r.items).catch(() => [] as MovieItem[]),
      fetchNguoncPaged('/api/films/the-loai/hoat-hinh', pAnime1).then((r) => r.items).catch(() => [] as MovieItem[]),
      getVsmovCategory('hoat-hinh', pAnime1),
    ]).then(([
      latest, phimapi, nguonc, motphim, cobephim, mephim, rophim,
      trendingVsmov, phimapiP2, nguoncP2,
      seriesPa, seriesNc, seriesVs,
      moviesPa, moviesNc, moviesVs,
      animePa, animeNc, animeVs,
    ]) => {
      if (cancelled) return

      const cleanLatestRaw = dedupeMovies(interleave([phimapi, rophim, latest, nguonc, motphim, cobephim, mephim]))
      const cleanLatest = isManualRefresh ? shuffleList(cleanLatestRaw) : cleanLatestRaw

      const cleanTrendingRaw = dedupeMovies(
        interleave([rophim, cobephim, trendingVsmov, phimapiP2, nguoncP2, motphim, mephim])
      )
      const cleanTrending = isManualRefresh ? shuffleList(cleanTrendingRaw) : cleanTrendingRaw

      const cleanSeriesRaw = dedupeMovies(interleave([seriesPa, seriesNc, seriesVs, motphim, rophim]))
      const cleanSeries = isManualRefresh ? shuffleList(cleanSeriesRaw) : cleanSeriesRaw

      const cleanAnimeRaw = dedupeMovies(interleave([animePa, animeNc, animeVs]))
      const cleanAnime = isManualRefresh ? shuffleList(cleanAnimeRaw) : cleanAnimeRaw
      const animeKeySet = new Set(cleanAnime.map((a) => normalizeCompactKey(a.originName || a.name)))

      // Keep Phim Lẻ Đặc Sắc diverse across N1 + N2 + N3 + N5 + N6 (exclude cartoons that belong in Hoạt Hình & Anime)
      const cleanMoviesRaw = dedupeMovies(interleave([moviesPa, moviesNc, moviesVs, cobephim, mephim]))
        .filter((m) => !animeKeySet.has(normalizeCompactKey(m.originName || m.name)))
      const cleanMovies = isManualRefresh ? shuffleList(cleanMoviesRaw) : cleanMoviesRaw

      // Keep Hero Banner & every Home section strictly distinct (0 cross-section duplicates)
      const usedKeys = new Set<string>()
      const pickDistinct = (list: MovieItem[], limit = 14): MovieItem[] => {
        const chosen: MovieItem[] = []
        for (const m of list) {
          const k = normalizeCompactKey(m.originName || m.name)
          if (!k || usedKeys.has(k)) continue
          usedKeys.add(k)
          chosen.push(m)
          if (chosen.length >= limit) break
        }
        return chosen
      }

      // Hero Banner: blended across N2 (PhimAPI) + N7 (RoPhim) + N5 (Cobephim) + N1 (VSMOV) + N3 (NguonC) + N4 (MotPhim)
      const heroCandidates = dedupeMovies(
        interleave([phimapi, rophim, cobephim, trendingVsmov, nguonc, motphim])
      ).filter((m) => !isUnreleasedMovie(m) && (m.thumbUrl || m.posterUrl))
      const heroPool = isManualRefresh ? shuffleList(heroCandidates) : heroCandidates
      const heroItems = pickDistinct(heroPool, 6)
      setHeroMovies(heroItems)
      setHeroIdx(0)

      const secLatest = pickDistinct(cleanLatest, 14)
      const secTrending = pickDistinct(cleanTrending, 14)
      const secSeries = pickDistinct(cleanSeries, 14)
      const secMovies = pickDistinct(cleanMovies, 14)
      const secAnime = pickDistinct(cleanAnime, 14)

      setHomeSections(
        [
          { title: 'Mới Cập Nhật', cat: 'phim-moi-cap-nhat', items: secLatest },
          { title: 'Đang Thịnh Hành', cat: 'thinh-hanh', items: secTrending },
          { title: 'Phim Bộ Tuyển Chọn', cat: 'phim-bo', items: secSeries },
          { title: 'Phim Lẻ Đặc Sắc', cat: 'phim-le', items: secMovies },
          { title: 'Hoạt Hình & Anime', cat: 'hoat-hinh', items: secAnime },
        ].filter((s) => s.items.length > 0)
      )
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

  // Load Browse (true server-side AND filtering for Loại phim + Thể loại + Quốc gia + Năm + accurate totalPages)
  useEffect(() => {
    if (tab !== 'browse') return
    let cancelled = false
    setBrowseLoading(true)
    const loader = getCombinedBrowsePaged({
      cat: browseCat,
      genre: browseGenre,
      country: browseCountry,
      year: browseYear,
      page: browsePage,
    })
    loader.then(({ items, totalPages }) => {
      if (!cancelled) {
        let finalItems = dedupeMovies(items)
        if (browseGenre === 'hanh-dong' || browseCat === 'hanh-dong') {
          finalItems = finalItems.filter(
            (m) => !/kỷ niệm|trở lại hogwarts|hậu trường|reunion|anniversary/i.test(`${m.name} ${m.originName || ''}`)
          )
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
        setBrowseTotalPages(finalItems.length === 0 ? 0 : Math.max(1, totalPages))
        setBrowseLoading(false)
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    })
    return () => {
      cancelled = true
    }
  }, [tab, browseCat, browseGenre, browseCountry, browseYear, browseStatus, browseSort, browsePage])

  // Debounced Search with 10s timeout, deduplication, unreleased filter & smart title-prefix ranking
  useEffect(() => {
    const q = query.trim()
    if (!q) {
      setSearchResults([])
      setSearchError(null)
      setSearching(false)
      return
    }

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
      setSearchError(null)
      let timeoutId: ReturnType<typeof setTimeout> | undefined
      try {
        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutId = setTimeout(() => reject(new Error('TIMEOUT')), 10000)
        })
        const [vs, pa, nc, mp, cb, me, rp] = await Promise.race([
          Promise.all([
            searchVsmov(q),
            searchPhimApi(q),
            searchNguonc(q),
            searchMotphim(q),
            searchCobephim(q),
            searchMephim(q),
            searchRophim(q),
          ]),
          timeoutPromise,
        ])
        if (cancelled) return
        const merged = dedupeMovies([...vs, ...pa, ...rp, ...nc, ...mp, ...cb, ...me])
        const ranked = merged
          .map((m) => ({ m, r: rankMovie(m) }))
          .filter((x) => x.r < 3)
          .sort((a, b) => a.r - b.r)
          .map((x) => x.m)
        setSearchResults(ranked.length > 0 ? ranked : merged)
      } catch {
        if (cancelled) return
        setSearchResults([])
        setSearchError('Tìm kiếm quá thời gian (10 giây) hoặc lỗi kết nối. Vui lòng thử lại.')
      } finally {
        if (timeoutId) clearTimeout(timeoutId)
        if (!cancelled) {
          setSearching(false)
          window.scrollTo({ top: 0, behavior: 'smooth' })
        }
      }
    }, 350)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, searchRetryNonce])

  const hero = heroMovies[heroIdx]

  const handleTouchStart = (e: React.TouchEvent) => {
    if (playerState || isPullRefreshing || window.scrollY > 2) {
      pullStartYRef.current = null
      return
    }
    pullStartYRef.current = e.touches[0]?.clientY ?? null
  }

  const handleTouchMove = (e: React.TouchEvent) => {
    if (pullStartYRef.current === null || playerState || isPullRefreshing) return
    if (window.scrollY > 2) {
      pullStartYRef.current = null
      setPullDist(0)
      return
    }
    const dy = (e.touches[0]?.clientY ?? 0) - pullStartYRef.current
    if (dy > 8) {
      setPullDist(Math.min(92, Math.round(dy * 0.48)))
    } else {
      setPullDist(0)
    }
  }

  const handleTouchEnd = async () => {
    pullStartYRef.current = null
    if (pullDist >= 56 && !isPullRefreshing) {
      setIsPullRefreshing(true)
      setPullDist(52)
      await syncAllSources(false)
      setIsPullRefreshing(false)
      setPullDist(0)
    } else {
      setPullDist(0)
    }
  }

  return (
    <div
      className="min-h-screen bg-[#0A0A14] text-[#F4F6FA]"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {/* Touch Pull-to-Refresh Indicator */}
      {(pullDist > 12 || isPullRefreshing) && (
        <div
          style={{ height: `${isPullRefreshing ? 52 : pullDist}px` }}
          className="fixed left-0 right-0 top-14 z-40 flex items-center justify-center overflow-hidden transition-all duration-150"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-[#F5C451]/40 bg-[#141826]/95 px-4 py-1.5 text-xs font-bold text-[#F5C451] shadow-xl backdrop-blur-md">
            <RefreshCw
              size={14}
              className={isPullRefreshing ? 'animate-spin' : pullDist >= 56 ? 'rotate-180 transition-transform' : 'transition-transform'}
            />
            <span>
              {isPullRefreshing
                ? 'Đang đồng bộ & cập nhật phim mới...'
                : pullDist >= 56
                  ? 'Thả tay để tải lại trang'
                  : 'Vuốt xuống để tải lại'}
            </span>
          </div>
        </div>
      )}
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

          {/* Inline Search Bar with Instant Live Preview Dropdown (Desktop/Tablet) */}
          <div ref={headerSearchBoxRef} className="relative hidden max-w-sm flex-1 md:block">
            <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-white/45" />
            <input
              value={query}
              onFocus={() => setHeaderSearchFocused(true)}
              onChange={(e) => {
                const val = e.target.value
                setQuery(val)
                setHeaderSearchFocused(true)
                if (tab === 'search') {
                  const nextUrl = val.trim() ? `/tim-kiem?q=${encodeURIComponent(val.trim())}` : '/tim-kiem'
                  window.history.replaceState({}, '', nextUrl)
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && query.trim()) {
                  setHeaderSearchFocused(false)
                  setSelectedMovie(null)
                  setTab('search')
                  navigateUrl(`/tim-kiem?q=${encodeURIComponent(query.trim())}`)
                } else if (e.key === 'Escape') {
                  setHeaderSearchFocused(false)
                }
              }}
              placeholder="Tìm kiếm phim, diễn viên..."
              className="w-full rounded-xl border border-white/10 bg-white/[0.06] py-2 pl-10 pr-8 text-xs text-white placeholder:text-white/45 transition focus:border-[#F5C451]/70 focus:bg-[#121626] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                aria-label="Xóa từ khóa"
                onClick={() => {
                  setQuery('')
                  if (tab === 'search') window.history.replaceState({}, '', '/tim-kiem')
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-white/45 transition hover:bg-white/10 hover:text-white"
              >
                <X size={13} />
              </button>
            )}

            {/* Instant Live Search Suggestions Dropdown (does not hijack current screen!) */}
            {headerSearchFocused && query.trim().length >= 2 && tab !== 'search' && (
              <div className="animate-pop-in absolute left-0 top-full z-50 mt-2 w-80 overflow-hidden rounded-2xl border border-white/15 bg-[#141826]/98 shadow-2xl backdrop-blur-xl lg:w-96">
                {searching ? (
                  <div className="flex items-center gap-2.5 px-4 py-3.5 text-xs text-white/60">
                    <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#F5C451] border-t-transparent" />
                    <span>Đang tìm &ldquo;{query.trim()}&rdquo; trên 7 nguồn...</span>
                  </div>
                ) : searchResults.length === 0 ? (
                  <div className="px-4 py-3.5 text-xs text-white/55">
                    Chưa thấy phim khớp với &ldquo;{query.trim()}&rdquo;
                  </div>
                ) : (
                  <>
                    <div className="max-h-80 divide-y divide-white/[0.06] overflow-y-auto">
                      {searchResults.slice(0, 6).map((m) => (
                        <button
                          key={m.source + m.slug}
                          type="button"
                          onClick={() => {
                            setHeaderSearchFocused(false)
                            openMovie(m)
                          }}
                          className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition hover:bg-white/[0.07]"
                        >
                          <img
                            src={m.posterUrl || m.thumbUrl || '/icon-512.png'}
                            alt={m.name}
                            onError={(e) => {
                              e.currentTarget.src = '/icon-512.png'
                            }}
                            className="h-12 w-9 shrink-0 rounded-md bg-[#1C2136] object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-bold text-white">{m.name}</p>
                            {m.originName && (
                              <p className="truncate text-[11px] text-white/50">{m.originName}</p>
                            )}
                            <div className="mt-0.5 flex items-center gap-1.5 text-[10px] font-semibold">
                              {m.year && <span className="text-white/60">{m.year}</span>}
                              {(m.episodeCurrent || m.quality) && (
                                <span className="rounded bg-[#F5C451]/15 px-1.5 py-0.5 text-[#F5C451]">
                                  {formatEpisodeBadge(m.episodeCurrent) || m.quality}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderSearchFocused(false)
                        setSelectedMovie(null)
                        setTab('search')
                        navigateUrl(`/tim-kiem?q=${encodeURIComponent(query.trim())}`)
                      }}
                      className="block w-full border-t border-white/10 bg-[#0E121F] px-4 py-2.5 text-center text-xs font-extrabold text-[#F5C451] transition hover:bg-white/[0.06]"
                    >
                      Xem tất cả {searchResults.length} kết quả cho &ldquo;{query.trim()}&rdquo; →
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Live Total Movies Counter Pill + Clickable Real-Time Per-Source Breakdown */}
          {totalMovies > 0 && (
            <div ref={statsMenuRef} className="relative ml-auto shrink-0 md:ml-0">
              <button
                type="button"
                onClick={() => setShowStatsMenu((v) => !v)}
                title="Bấm để xem thống kê chi tiết từng nguồn & đồng bộ trực tiếp"
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1.5 text-[11px] font-bold text-white/90 transition hover:border-[#F5C451]/60 hover:bg-white/10 active:scale-95 sm:px-3"
              >
                <span className="relative flex h-2 w-2 shrink-0">
                  <span
                    className={`absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 ${
                      isSyncing ? 'animate-ping' : 'animate-pulse'
                    }`}
                  />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                </span>
                <span className="text-[#F5C451]">{totalMovies.toLocaleString('vi-VN')}</span>
                <span className="text-white/65">phim</span>
                {catalogStats && (
                  <span className="hidden text-white/45 xl:inline">
                    • {catalogStats.activeSources}/{catalogStats.totalEnabledSources} nguồn
                  </span>
                )}
              </button>

              {showStatsMenu && (
                <div className="animate-pop-in absolute right-0 mt-2 w-72 rounded-2xl border border-white/15 bg-[#141826]/95 p-4 shadow-2xl backdrop-blur-xl sm:left-0 sm:right-auto">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-extrabold text-white">Thống kê kho phim LumiPlay</p>
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                      Trực tiếp
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-white/55">
                    Tổng phim đã khử trùng:{' '}
                    <strong className="text-[#F5C451]">{totalMovies.toLocaleString('vi-VN')} phim</strong>
                  </p>

                  {catalogStats && (
                    <div className="mt-3 space-y-1.5 border-y border-white/10 py-2.5">
                      {catalogStats.perSource.map((s) => (
                        <div key={s.code} className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                !s.enabled ? 'bg-white/25' : s.online ? 'bg-emerald-400' : 'bg-red-400'
                              }`}
                            />
                            <span className="rounded bg-[#F5C451]/15 px-1.5 py-0.5 text-[10px] font-extrabold text-[#F5C451]">
                              {s.code}
                            </span>
                            <span className="text-[11px] text-white/70">
                              {!s.enabled ? 'Đã tắt' : s.online ? 'Đang kết nối' : 'Mất kết nối'}
                            </span>
                          </div>
                          <span className="font-bold text-white/90">
                            {s.enabled && s.count > 0 ? `${s.count.toLocaleString('vi-VN')} phim` : '—'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <p className="mt-2.5 text-[10px] text-white/45">
                    Cập nhật lúc: {catalogStats?.syncedAt || lastSync || 'Vừa xong'}
                  </p>

                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={async () => {
                      await syncAllSources(false)
                    }}
                    className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#F5C451] py-2 text-xs font-extrabold text-[#0A0A14] shadow transition hover:brightness-110 active:scale-95 disabled:opacity-50"
                  >
                    <RefreshCw size={13} className={isSyncing ? 'animate-spin' : ''} />
                    {isSyncing ? 'Đang đồng bộ trực tiếp...' : 'Đồng bộ & Cập nhật ngay'}
                  </button>
                </div>
              )}
            </div>
          )}

          <nav className="ml-auto hidden shrink-0 items-center gap-1 whitespace-nowrap md:flex">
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
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-xs font-semibold transition lg:px-3.5 ${
                  tab === id && !selectedMovie
                    ? 'text-[#F5C451] bg-white/[0.08]'
                    : 'text-white/75 hover:bg-white/[0.05] hover:text-white'
                }`}
              >
                <Icon size={15} className="shrink-0" />
                {label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setShowRandomPick(true)}
              disabled={randomPool.length === 0}
              title="Hôm nay xem gì? — Chọn phim ngẫu nhiên"
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#F5C451]/15 px-2.5 py-2 text-xs font-bold text-[#F5C451] ring-1 ring-[#F5C451]/35 transition hover:bg-[#F5C451] hover:text-[#0A0A14] active:scale-95 disabled:opacity-40 lg:px-3"
            >
              <Dices size={15} className="shrink-0" />
              <span className="hidden xl:inline">Ngẫu nhiên</span>
            </button>

            {/* Cobephim-style "Tải ứng dụng LumiPlay" dropdown (auto-synced with GitHub Releases) */}
            <div ref={downloadMenuRef} className="relative ml-1 shrink-0 lg:ml-2">
              <button
                onClick={() => setShowDownloadMenu((v) => !v)}
                className="flex items-center gap-2 whitespace-nowrap rounded-xl bg-white/[0.08] px-2.5 py-1.5 text-left ring-1 ring-white/10 transition-all duration-200 hover:bg-white/15 hover:ring-[#F5C451]/60 active:scale-95 lg:px-3"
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

            <HeaderAccountButton
              user={authUser}
              onUserChange={(u) => {
                setAuthUser(u)
                setLibRefresh((n) => n + 1)
              }}
              onSynced={() => setLibRefresh((n) => n + 1)}
              onOpenProfile={() => goTab('library')}
              onOpenSettings={() => goTab('settings')}
            />
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="pb-20 md:pb-8">
        {selectedMovie ? (
          <Suspense
            fallback={
              <div className="flex min-h-[60vh] items-center justify-center">
                <div className="h-9 w-9 animate-spin rounded-full border-4 border-[#F5C451] border-t-transparent" />
              </div>
            }
          >
            <DetailView
              movie={selectedMovie}
              onBack={goBackStep}
              onSelectMovie={openMovie}
              onSearchActor={(actorName) => {
                setSelectedMovie(null)
                setQuery(actorName)
                setTab('search')
                navigateUrl(`/tim-kiem?q=${encodeURIComponent(actorName)}`)
              }}
              onSourceChange={(newSrc) => {
                setSelectedMovie((prev) => (prev ? { ...prev, source: newSrc } : prev))
                const srcParam = newSrc !== 'vsmov' ? `?src=${newSrc}` : ''
                window.history.replaceState({}, '', `/phim/${encodeURIComponent(selectedMovie.slug)}${srcParam}`)
              }}
              onPlay={openPlayer}
            />
          </Suspense>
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
                    loading={idx === 0 ? 'eager' : 'lazy'}
                    fetchPriority={idx === heroIdx ? 'high' : 'auto'}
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
              <div className="relative h-[52vh] min-h-[340px] max-h-[440px] w-full overflow-hidden bg-gradient-to-br from-[#1C2236] via-[#131726] to-[#0A0A14]">
                <div className="absolute inset-0 animate-pulse bg-gradient-to-r from-white/[0.03] via-white/[0.06] to-white/[0.03]" />
                <div className="absolute inset-x-0 bottom-0 mx-auto max-w-[1440px] space-y-3 px-4 pb-8 sm:px-8 lg:px-14">
                  <div className="h-3.5 w-40 animate-pulse rounded-full bg-[#F5C451]/25" />
                  <div className="h-9 w-80 max-w-full animate-pulse rounded-lg bg-white/10" />
                  <div className="h-4 w-56 max-w-full animate-pulse rounded-md bg-white/10" />
                  <div className="flex gap-3 pt-2">
                    <div className="h-11 w-36 animate-pulse rounded-full bg-[#F5C451]/30" />
                    <div className="h-11 w-36 animate-pulse rounded-full bg-white/10" />
                  </div>
                </div>
              </div>
            )}

            {/* Cobephim-style Topic Gradient Cards ("Bạn đang quan tâm gì?") + Random Pick CTA */}
            <section className="mx-auto max-w-[1440px] space-y-3 px-4 sm:px-6 lg:px-10">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-white sm:text-lg">Bạn đang quan tâm gì?</h2>
                {randomPool.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowRandomPick(true)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#F5C451]/15 px-3.5 py-1.5 text-xs font-extrabold text-[#F5C451] ring-1 ring-[#F5C451]/40 transition hover:bg-[#F5C451] hover:text-[#0A0A14] active:scale-95"
                  >
                    <Dices size={14} /> Hôm nay xem gì?
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {TOPIC_CARDS.map((tp) => (
                  <button
                    key={tp.id}
                    onClick={() => {
                      setBrowseCat(tp.id === 'hoat-hinh' ? 'hoat-hinh' : 'phim-moi-cap-nhhat')
                      setBrowseGenre(tp.id)
                      setDraftGenre(tp.id)
                      setBrowseCountry('')
                      setDraftCountry('')
                      setBrowseYear('')
                      setDraftYear('')
                      setBrowseStatus('')
                      setDraftStatus('')
                      setBrowsePage(1)
                      setTab('browse')
                      navigateUrl(buildBrowseUrl({ genre: tp.id, page: 1 }))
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

            {/* "Xem Tiếp" (Continue Watching) Shelf on Home — Synced 1:1 with Android & TV! */}
            {(() => {
              const recentHistory = loadHistory().slice(0, 12)
              if (recentHistory.length === 0) return null
              return (
                <section className="mx-auto max-w-[1440px] space-y-3 px-4 sm:px-6 lg:px-10">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <span className="h-5 w-1 rounded-full bg-[#F5C451]" />
                      <h2 className="text-base font-bold tracking-tight text-white sm:text-lg">Xem Tiếp</h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => goTab('library')}
                      className="text-xs font-semibold text-[#F5C451] transition hover:brightness-125"
                    >
                      Tủ phim ›
                    </button>
                  </div>
                  <div className="no-scrollbar flex gap-3.5 overflow-x-auto pb-2 pt-1">
                    {recentHistory.map((h) => {
                      const pct =
                        h.durationSec > 0
                          ? Math.min(98, Math.max(4, Math.round((h.positionSec / h.durationSec) * 100)))
                          : 15
                      const remMin =
                        h.durationSec > h.positionSec
                          ? Math.max(1, Math.round((h.durationSec - h.positionSec) / 60))
                          : 0
                      return (
                        <div
                          key={h.slug}
                          className="group relative w-56 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#141826] transition-all duration-200 hover:-translate-y-1 hover:border-[#F5C451]/70 sm:w-64"
                        >
                          <button
                            type="button"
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
                            className="flex w-full items-center gap-3 p-2.5 text-left"
                          >
                            <div className="relative h-20 w-14 shrink-0 overflow-hidden rounded-lg bg-[#1C2136]">
                              <img
                                src={h.posterUrl || '/icon-512.png'}
                                alt={h.name}
                                onError={(e) => {
                                  e.currentTarget.src = '/icon-512.png'
                                }}
                                className="h-full w-full object-cover"
                              />
                              <div className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 transition group-hover:opacity-100">
                                <Play size={16} fill="#F5C451" className="text-[#F5C451]" />
                              </div>
                            </div>
                            <div className="min-w-0 flex-1 pr-4">
                              <p className="line-clamp-1 text-xs font-extrabold text-white group-hover:text-[#F5C451]">
                                {h.name}
                              </p>
                              <p className="mt-0.5 text-[11px] font-semibold text-[#F5C451]">
                                {formatEpisodeBadge(h.episodeName) || 'Đang xem'}
                              </p>
                              {remMin > 0 && (
                                <p className="mt-0.5 text-[10px] text-white/45">Còn {remMin} phút</p>
                              )}
                            </div>
                          </button>
                          <button
                            type="button"
                            title="Xóa khỏi Xem Tiếp"
                            onClick={(e) => {
                              e.stopPropagation()
                              removeHistoryItem(h.slug)
                              setLibRefresh((n) => n + 1)
                            }}
                            className="absolute right-2 top-2 rounded-full bg-black/50 p-1 text-white/50 opacity-0 transition hover:bg-red-500/25 hover:text-red-300 group-hover:opacity-100"
                          >
                            <X size={12} />
                          </button>
                          <div className="h-1 w-full bg-white/10">
                            <div className="h-full bg-[#F5C451]" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </section>
              )
            })()}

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
                          className="aspect-[2/3] w-32 shrink-0 animate-pulse rounded-xl bg-[#181D2E] sm:w-40 md:w-44"
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mx-auto max-w-[1440px] space-y-8">
                {homeSections.map((sec, idx) => (
                  <MovieRow
                    key={sec.title}
                    title={sec.title}
                    items={sec.items}
                    onSelect={openMovie}
                    priorityFirstRow={idx === 0}
                    onSeeAll={() => {
                      const isGenre = GENRE_ID_SET.has(sec.cat)
                      setBrowseCat(isGenre ? 'phim-moi-cap-nhhat' : sec.cat)
                      setBrowseGenre(isGenre ? sec.cat : '')
                      setDraftGenre(isGenre ? sec.cat : '')
                      setBrowsePage(1)
                      setTab('browse')
                      navigateUrl(buildBrowseUrl({ cat: isGenre ? undefined : sec.cat, genre: isGenre ? sec.cat : '', page: 1 }))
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
                      setBrowseCat('phim-moi-cap-nhhat')
                      setBrowsePage(1)
                      navigateUrl(buildBrowseUrl({ cat: 'phim-moi-cap-nhhat', page: 1 }))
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
                      navigateUrl(
                        buildBrowseUrl({
                          cat: browseCat,
                          genre: draftGenre,
                          country: draftCountry,
                          year: draftYear,
                          status: draftStatus,
                          sort: draftSort,
                          page: 1,
                        })
                      )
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

            {/* Category & Quick Genre Chips */}
            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
              {BROWSE_TABS.map((t) => {
                const isActive = browseCat === t.id
                return (
                  <button
                    key={t.id}
                    onClick={() => {
                      setBrowseCat(t.id)
                      setBrowsePage(1)
                      navigateUrl(
                        buildBrowseUrl({
                          cat: t.id,
                          genre: browseGenre,
                          country: browseCountry,
                          year: browseYear,
                          status: browseStatus,
                          sort: browseSort,
                          page: 1,
                        })
                      )
                    }}
                    className={`shrink-0 rounded-xl px-4 py-2 text-xs font-bold transition ${
                      isActive ? 'bg-[#F5C451] text-[#0A0A14]' : 'bg-white/10 text-white hover:bg-white/20'
                    }`}
                  >
                    {t.label}
                  </button>
                )
              })}
              {TOPIC_CARDS.filter((tp) => tp.id !== 'hoat-hinh').map((tp) => {
                const isActive = browseGenre === tp.id
                return (
                  <button
                    key={tp.id}
                    onClick={() => {
                      setBrowseCat('phim-moi-cap-nhhat')
                      setBrowseGenre(tp.id)
                      setDraftGenre(tp.id)
                      setBrowsePage(1)
                      navigateUrl(
                        buildBrowseUrl({
                          genre: tp.id,
                          country: browseCountry,
                          year: browseYear,
                          status: browseStatus,
                          sort: browseSort,
                          page: 1,
                        })
                      )
                    }}
                    className={`shrink-0 rounded-xl px-4 py-2 text-xs font-bold transition ${
                      isActive ? 'bg-[#F5C451] text-[#0A0A14]' : 'bg-white/10 text-white hover:bg-white/20'
                    }`}
                  >
                    {tp.label}
                  </button>
                )
              })}
            </div>
            {/* Result count summary */}
            {!browseLoading && (
              <div className="flex items-center justify-between text-xs text-white/60">
                <span>
                  Tìm thấy <strong className="text-white">{browseMovies.length}</strong> phim
                  {browseTotalPages > 1 ? ` • Trang ${browsePage}/${browseTotalPages}` : ''}
                </span>
              </div>
            )}
            {browseLoading ? (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 md:grid-cols-5">
                {Array.from({ length: 10 }).map((_, i) => (
                  <div key={i} className="space-y-2">
                    <div className="aspect-[2/3] w-full animate-pulse rounded-xl bg-[#181D2E]" />
                    <div className="h-3.5 w-3/4 animate-pulse rounded bg-white/10" />
                  </div>
                ))}
              </div>
            ) : browseMovies.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-[#121521] py-16 text-center">
                <p className="text-base font-bold text-white">Không tìm thấy phim phù hợp bộ lọc</p>
                <p className="mt-1 text-xs text-white/55">Thử bỏ bớt điều kiện lọc hoặc chọn thể loại khác.</p>
              </div>
            ) : (
              <div
                className={`grid grid-cols-2 gap-4 sm:grid-cols-4 ${
                  browseMovies.length > 0 && browseMovies.length % 6 === 0 ? 'md:grid-cols-6' : 'md:grid-cols-5'
                }`}
              >
                {browseMovies.map((m, idx) => (
                  <MovieCard key={m.source + m.slug} movie={m} onClick={openMovie} priority={idx < 6} />
                ))}
              </div>
            )}
            {/* Numbered Pagination Bar — hidden when 0 results or only 1 page */}
            {!browseLoading && browseMovies.length > 0 && browseTotalPages > 1 && (
            <div className="flex flex-wrap items-center justify-center gap-1.5 pt-4">
              <button
                disabled={browsePage <= 1}
                onClick={() => {
                  const next = Math.max(1, browsePage - 1)
                  setBrowsePage(next)
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                  navigateUrl(
                    buildBrowseUrl({
                      cat: browseCat,
                      genre: browseGenre,
                      country: browseCountry,
                      year: browseYear,
                      status: browseStatus,
                      sort: browseSort,
                      page: next,
                    })
                  )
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
                        window.scrollTo({ top: 0, behavior: 'smooth' })
                        navigateUrl(
                          buildBrowseUrl({
                            cat: browseGenre ? undefined : browseCat,
                            genre: browseGenre,
                            country: browseCountry,
                            year: browseYear,
                            status: browseStatus,
                            sort: browseSort,
                            page: p,
                          })
                        )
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
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                  navigateUrl(
                    buildBrowseUrl({
                      cat: browseCat,
                      genre: browseGenre,
                      country: browseCountry,
                      year: browseYear,
                      status: browseStatus,
                      sort: browseSort,
                      page: next,
                    })
                  )
                }}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white transition hover:bg-white/20 disabled:opacity-30"
              >
                <ChevronRight size={16} />
              </button>
            </div>
            )}
          </div>
        ) : tab === 'search' ? (
          <div className="mx-auto max-w-6xl space-y-6 px-4 pt-4">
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
              <div className="space-y-4">
                <div className="flex items-center gap-3 text-sm text-white/70">
                  <div className="h-5 w-5 animate-spin rounded-full border-2 border-[#F5C451] border-t-transparent" />
                  <span>Đang tìm kiếm cho &ldquo;{query.trim()}&rdquo;...</span>
                </div>
                <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
                  {Array.from({ length: 12 }).map((_, i) => (
                    <div key={i} className="space-y-2">
                      <div className="aspect-[2/3] w-full animate-pulse rounded-xl bg-[#181D2E]" />
                      <div className="h-3 w-3/4 animate-pulse rounded bg-white/10" />
                    </div>
                  ))}
                </div>
              </div>
            ) : searchError ? (
              <div className="rounded-2xl border border-red-500/25 bg-[#141724] p-8 text-center">
                <p className="text-base font-bold text-white">{searchError}</p>
                <div className="mt-4 flex flex-wrap justify-center gap-3">
                  <button
                    onClick={() => setSearchRetryNonce((n) => n + 1)}
                    className="rounded-xl bg-[#F5C451] px-5 py-2.5 text-xs font-extrabold text-[#0A0A14] transition hover:brightness-110"
                  >
                    Thử lại
                  </button>
                  <button
                    onClick={() => goTab('home')}
                    className="rounded-xl bg-white/10 px-5 py-2.5 text-xs font-bold text-white transition hover:bg-white/20"
                  >
                    Về trang chủ
                  </button>
                </div>
              </div>
            ) : query.trim() && searchResults.length === 0 ? (
              <div className="space-y-8">
                <div className="rounded-2xl border border-white/10 bg-[#141724] p-8 text-center">
                  <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/[0.06] text-[#F5C451]">
                    <Search size={22} />
                  </div>
                  <h2 className="text-lg font-extrabold text-white">
                    Không tìm thấy phim cho &lsquo;{query.trim()}&rsquo;
                  </h2>
                  <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-white/60">
                    Gợi ý: Kiểm tra lại chính tả, thử nhập tên tiếng Anh (ví dụ: &ldquo;Avengers&rdquo;) hoặc gõ tên phim không dấu.
                  </p>
                  <div className="mt-5 flex flex-wrap justify-center gap-3">
                    <button
                      onClick={() => goTab('home')}
                      className="rounded-xl bg-[#F5C451] px-5 py-2.5 text-xs font-extrabold text-[#0A0A14] transition hover:brightness-110"
                    >
                      Về trang chủ
                    </button>
                    <button
                      onClick={() => {
                        setQuery('')
                        window.history.replaceState({}, '', '/tim-kiem')
                      }}
                      className="rounded-xl bg-white/10 px-5 py-2.5 text-xs font-bold text-white transition hover:bg-white/20"
                    >
                      Xóa từ khóa
                    </button>
                  </div>
                </div>

                {(() => {
                  const trending =
                    homeSections.find((s) => s.cat === 'thinh-hanh')?.items || homeSections[0]?.items || []
                  return trending.length > 0 ? (
                    <div className="-mx-4">
                      <MovieRow title="Phim Đang Thịnh Hành" items={trending} onSelect={openMovie} />
                    </div>
                  ) : null
                })()}
              </div>
            ) : query.trim() ? (
              <div className="space-y-4">
                <h1 className="text-base font-extrabold text-white sm:text-lg">
                  Kết quả cho &lsquo;{query.trim()}&rsquo;{' '}
                  <span className="text-sm font-semibold text-[#F5C451]">({searchResults.length} phim)</span>
                </h1>
                <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
                  {searchResults.map((m, idx) => (
                    <MovieCard key={m.source + m.slug} movie={m} onClick={openMovie} priority={idx < 6} />
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="rounded-2xl border border-white/10 bg-[#141724] p-6 text-center">
                  <p className="text-sm font-bold text-white">Nhập tên phim bạn muốn tìm kiếm</p>
                  <p className="mt-1 text-xs text-white/50">Hỗ trợ tìm kiếm đa nguồn từ VSMOV, CineStream và MotPhim.</p>
                </div>
                {(() => {
                  const trending =
                    homeSections.find((s) => s.cat === 'thinh-hanh')?.items || homeSections[0]?.items || []
                  return trending.length > 0 ? (
                    <div className="-mx-4">
                      <MovieRow title="Đang Thịnh Hành" items={trending} onSelect={openMovie} />
                    </div>
                  ) : null
                })()}
              </div>
            )}
          </div>
        ) : tab === 'not-found' ? (
          <div className="mx-auto flex max-w-lg flex-col items-center justify-center px-4 py-24 text-center">
            <p className="text-6xl font-black tracking-tight text-[#F5C451]">404</p>
            <h1 className="mt-3 text-xl font-extrabold text-white">Không tìm thấy trang</h1>
            <p className="mt-2 text-sm text-white/60">
              Đường dẫn bạn truy cập không tồn tại hoặc đã bị thay đổi.
            </p>
            <button
              onClick={() => goTab('home')}
              className="mt-6 rounded-full bg-[#F5C451] px-6 py-3 text-xs font-extrabold uppercase tracking-wide text-[#0A0A14] shadow-lg transition hover:brightness-110"
            >
              Về trang chủ
            </button>
          </div>
        ) : tab === 'library' ? (
          <div className="mx-auto max-w-4xl space-y-6 px-4 pt-4">
            <AccountPanel
              user={authUser}
              onUserChange={(u) => {
                setAuthUser(u)
                setLibRefresh((n) => n + 1)
              }}
              onSynced={() => setLibRefresh((n) => n + 1)}
            />
            {(() => {
              const allHist = loadHistory()
              const allFavs = loadFavorites()
              const kw = historyFilter.trim().toLowerCase()
              const filteredHist = kw
                ? allHist.filter(
                    (h) =>
                      h.name.toLowerCase().includes(kw) ||
                      (h.originName || '').toLowerCase().includes(kw)
                  )
                : allHist
              const filteredFavs = kw
                ? allFavs.filter(
                    (m) =>
                      m.name.toLowerCase().includes(kw) ||
                      (m.originName || '').toLowerCase().includes(kw)
                  )
                : allFavs

              return (
                <>
                  {(allHist.length > 0 || allFavs.length > 0) && (
                    <div className="relative">
                      <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-white/40" />
                      <input
                        value={historyFilter}
                        onChange={(e) => setHistoryFilter(e.target.value)}
                        placeholder="Tìm nhanh trong lịch sử xem & phim yêu thích..."
                        className="w-full rounded-xl border border-white/10 bg-[#141724] py-2.5 pl-10 pr-9 text-xs text-white placeholder:text-white/40 focus:border-[#F5C451] focus:outline-none"
                      />
                      {historyFilter && (
                        <button
                          type="button"
                          onClick={() => setHistoryFilter('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-white/50 hover:bg-white/10 hover:text-white"
                          aria-label="Xóa tìm kiếm"
                        >
                          <X size={13} />
                        </button>
                      )}
                    </div>
                  )}

                  {allHist.length === 0 && allFavs.length === 0 ? (
                    <div className="rounded-2xl border border-white/10 bg-[#141724] px-6 py-14 text-center">
                      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F5C451]/15 text-[#F5C451]">
                        <Bookmark size={22} />
                      </div>
                      <h3 className="text-base font-extrabold text-white">Tủ phim cá nhân của bạn đang trống</h3>
                      <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-white/55">
                        Các bộ phim bạn đang xem dở và phim đánh dấu Yêu thích sẽ tự động lưu tại đây để xem tiếp nhanh chóng.
                      </p>
                      <button
                        type="button"
                        onClick={() => goTab('browse')}
                        className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-[#F5C451] px-5 py-2.5 text-xs font-extrabold text-[#0A0A14] shadow transition hover:brightness-110"
                      >
                        <Compass size={14} /> Khám phá phim ngay
                      </button>
                    </div>
                  ) : (
                    <>
                      {/* Watch History Section */}
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <h2 className="text-base font-bold text-white sm:text-lg">
                            Lịch sử xem{' '}
                            <span className="text-xs font-semibold text-white/45">({filteredHist.length})</span>
                          </h2>
                          {allHist.length > 0 && (
                            <button
                              onClick={() => {
                                clearHistory()
                                setHistoryFilter('')
                                setLibRefresh((n) => n + 1)
                              }}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-red-400 transition hover:bg-red-500/20"
                            >
                              <Trash2 size={14} /> Xóa tất cả
                            </button>
                          )}
                        </div>

                        {filteredHist.length === 0 ? (
                          <p className="rounded-xl border border-white/10 bg-[#141724]/60 px-4 py-6 text-center text-xs text-white/50">
                            {kw ? `Không có phim nào trong lịch sử khớp với "${historyFilter}".` : 'Chưa có lịch sử xem phim.'}
                          </p>
                        ) : (
                          <div className="space-y-2.5">
                            {filteredHist.map((h) => {
                              const pct =
                                h.durationSec > 0
                                  ? Math.min(99, Math.max(4, Math.round((h.positionSec / h.durationSec) * 100)))
                                  : 0
                              const fmtMin = (sec: number) => {
                                const m = Math.floor(sec / 60)
                                const s = Math.floor(sec % 60)
                                return `${m}:${String(s).padStart(2, '0')}`
                              }
                              return (
                                <div
                                  key={h.slug}
                                  className="group relative flex items-center gap-3 rounded-xl bg-[#141724] p-2.5 ring-1 ring-white/10 transition hover:ring-[#F5C451]/70"
                                >
                                  <button
                                    type="button"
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
                                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                                  >
                                    <img
                                      src={h.posterUrl}
                                      alt={h.name}
                                      onError={(e) => {
                                        e.currentTarget.src = '/icon-512.png'
                                      }}
                                      className="h-16 w-12 shrink-0 rounded-lg bg-[#1C2136] object-cover"
                                    />
                                    <div className="min-w-0 flex-1 space-y-1">
                                      <p className="truncate text-sm font-bold text-white group-hover:text-[#F5C451]">
                                        {h.name}
                                      </p>
                                      <div className="flex flex-wrap items-center gap-2 text-xs">
                                        <span className="font-semibold text-[#F5C451]">
                                          {formatEpisodeBadge(h.episodeName) || 'Đang xem'}
                                        </span>
                                        {h.durationSec > 0 && (
                                          <span className="text-[11px] text-white/50">
                                            • {fmtMin(h.positionSec)} / {fmtMin(h.durationSec)} ({pct}%)
                                          </span>
                                        )}
                                      </div>
                                      {pct > 0 && (
                                        <div className="h-1 w-full max-w-xs overflow-hidden rounded-full bg-white/10">
                                          <div
                                            style={{ width: `${pct}%` }}
                                            className="h-full rounded-full bg-[#F5C451]"
                                          />
                                        </div>
                                      )}
                                    </div>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      removeHistoryItem(h.slug)
                                      setLibRefresh((n) => n + 1)
                                    }}
                                    title="Xóa phim này khỏi lịch sử"
                                    className="shrink-0 rounded-lg p-2 text-white/45 transition hover:bg-red-500/15 hover:text-red-400"
                                  >
                                    <X size={15} />
                                  </button>
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>

                      {/* Favorites Section (Login Required) */}
                      <div className="space-y-3 pt-2">
                        <h2 className="flex items-center gap-2 text-base font-bold text-white sm:text-lg">
                          <Heart size={16} className="text-[#F5C451]" />
                          <span>Phim yêu thích</span>
                          {authUser && (
                            <span className="text-xs font-semibold text-white/45">({filteredFavs.length})</span>
                          )}
                        </h2>
                        {!authUser ? (
                          <div className="rounded-xl border border-[#F5C451]/25 bg-[#141724]/80 px-4 py-6 text-center">
                            <p className="text-xs font-bold text-white">Tính năng Phim yêu thích yêu cầu đăng nhập</p>
                            <p className="mt-1 text-[11px] text-white/55">
                              Đăng nhập tài khoản ở khung phía trên để lưu và đồng bộ danh sách Phim yêu thích trên Web, Điện thoại & Android TV.
                            </p>
                          </div>
                        ) : filteredFavs.length === 0 ? (
                          <p className="rounded-xl border border-white/10 bg-[#141724]/60 px-4 py-6 text-center text-xs text-white/50">
                            {kw
                              ? `Không có phim yêu thích nào khớp với "${historyFilter}".`
                              : 'Chưa có phim yêu thích. Bấm nút Yêu thích trong trang phim để lưu vào đây.'}
                          </p>
                        ) : (
                          <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
                            {filteredFavs.map((m) => (
                              <div key={m.slug} className="group/fav relative">
                                <MovieCard movie={m} onClick={openMovie} />
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    toggleFavorite(m)
                                    setLibRefresh((n) => n + 1)
                                  }}
                                  title="Bỏ khỏi Yêu thích"
                                  className="absolute right-1.5 top-1.5 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-black/75 text-white/80 opacity-90 ring-1 ring-white/15 backdrop-blur-sm transition hover:bg-red-500 hover:text-white sm:opacity-0 sm:group-hover/fav:opacity-100"
                                >
                                  <X size={13} />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </>
              )
            })()}
          </div>
        ) : (
          <div className="mx-auto max-w-2xl space-y-5 px-4 pt-6">
            <h2 className="text-xl font-extrabold text-white">Cài Đặt</h2>

            <AccountPanel
              user={authUser}
              onUserChange={(u) => {
                setAuthUser(u)
                setLibRefresh((n) => n + 1)
              }}
              onSynced={() => setLibRefresh((n) => n + 1)}
            />

            <div className={`grid gap-3 ${authUser?.role === 'admin' ? 'grid-cols-2' : 'grid-cols-2'}`}>
              <button
                disabled={isSyncing}
                onClick={() => syncAllSources(false)}
                className="rounded-xl bg-[#F5C451] py-2.5 text-xs font-extrabold text-[#0A0A14] shadow-lg transition hover:brightness-110 disabled:opacity-50 sm:text-sm"
              >
                {isSyncing ? 'Đang đồng bộ...' : 'Đồng bộ & Cập nhật phim'}
              </button>
              {authUser?.role === 'admin' ? (
                <button
                  onClick={() => setShowAddSrc((v) => !v)}
                  className="rounded-xl bg-[#141826] py-2.5 text-xs font-bold text-white ring-1 ring-white/15 transition hover:bg-white/10 sm:text-sm"
                >
                  + Thêm API (Admin)
                </button>
              ) : (
                <button
                  onClick={() => {
                    clearHistory()
                    setLibRefresh((n) => n + 1)
                    setSyncMsg('Đã xóa toàn bộ lịch sử xem!')
                  }}
                  className="rounded-xl bg-[#141826] py-2.5 text-xs font-bold text-red-400 ring-1 ring-white/10 hover:bg-red-500/15 sm:text-sm"
                >
                  Xóa lịch sử xem
                </button>
              )}
            </div>

            {lastSync && (
              <p className="text-xs text-white/50">
                Tự động dò tên miền & cập nhật phim mỗi giờ, mỗi ngày & khi đăng nhập • Gần nhất: {lastSync}
              </p>
            )}
            {syncMsg && <p className="text-xs font-semibold text-emerald-400">{syncMsg}</p>}

            {authUser?.role === 'admin' && showAddSrc && (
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
                  placeholder="Tên miền chính (VD: https://ophim1.com/)"
                  className="w-full rounded-xl border border-white/10 bg-[#0A0A14] px-3 py-2 text-xs text-white focus:border-[#F5C451] focus:outline-none"
                />
                <input
                  value={newSrcBackups}
                  onChange={(e) => setNewSrcBackups(e.target.value)}
                  placeholder="Tên miền dự phòng (cách nhau dấu phẩy, không bắt buộc)"
                  className="w-full rounded-xl border border-white/10 bg-[#0A0A14] px-3 py-2 text-xs text-white focus:border-[#F5C451] focus:outline-none"
                />
                <button
                  onClick={() => {
                    if (!newSrcUrl.trim()) return
                    const rawU = /^https?:\/\//i.test(newSrcUrl.trim()) ? newSrcUrl.trim() : `https://${newSrcUrl.trim()}`
                    const cleanUrl = rawU.endsWith('/') ? rawU : `${rawU}/`
                    const next: ApiSourceConfig[] = [
                      ...sources,
                      {
                        id: `custom_${Date.now()}`,
                        name: newSrcName.trim() || 'Nguồn tùy chỉnh',
                        url: cleanUrl,
                        backupUrls: parseBackupUrlsInput(newSrcBackups),
                        type: 'vsmov',
                        enabled: true,
                      },
                    ]
                    setSources(next)
                    saveSources(next)
                    saveCloudAdminSources(next)
                    setNewSrcName('')
                    setNewSrcUrl('')
                    setNewSrcBackups('')
                    setShowAddSrc(false)
                    setSyncMsg(`Đã lưu nguồn mới (N${next.length}) và đồng bộ đám mây!`)
                  }}
                  className="w-full rounded-xl bg-[#F5C451] py-2 text-xs font-bold text-[#0A0A14]"
                >
                  Lưu nguồn mới
                </button>
              </div>
            )}

            {authUser?.role === 'admin' && (
              <>
                <p className="text-xs font-medium text-white/55">
                  Quản lý nguồn phim (Chỉ Admin) — {sources.length} nguồn
                </p>

                <div className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-[#141826]">
                  {[...sources]
                    .sort((a, b) => {
                      const order = (s: ApiSourceConfig) =>
                        s.id === 'vsmov'
                          ? 1
                          : s.id === 'phimapi'
                            ? 2
                            : s.id === 'nguonc'
                              ? 3
                              : s.id === 'motphim'
                                ? 4
                                : s.id === 'cobephim'
                                  ? 5
                                  : s.id === 'mephim'
                                    ? 6
                                    : s.id === 'rophim'
                                      ? 7
                                      : 99
                      return order(a) - order(b)
                    })
                    .map((src, srcIdx) => {
                    const isExp = expandedSrc === src.id
                    const st = statusMap[src.id]
                    const isBuiltIn = ['vsmov', 'phimapi', 'nguonc', 'motphim', 'cobephim', 'mephim', 'rophim'].includes(src.id)
                    const codeLabel =
                      src.id === 'vsmov'
                        ? 'N1'
                        : src.id === 'phimapi'
                          ? 'N2'
                          : src.id === 'nguonc'
                            ? 'N3'
                            : src.id === 'motphim'
                              ? 'N4'
                              : src.id === 'cobephim'
                                ? 'N5'
                                : src.id === 'mephim'
                                  ? 'N6'
                                  : src.id === 'rophim'
                                    ? 'N7'
                                    : `N${srcIdx + 1}`
                    const subs: SubSourceItem[] =
                      src.subSources && src.subSources.length > 0
                        ? src.subSources
                        : (src.backupUrls || []).filter(Boolean).map((u, i) => ({
                            id: `sub_${src.id}_${i + 1}`,
                            name: (() => {
                              try {
                                return new URL(u).hostname.replace(/^www\./, '')
                              } catch {
                                return u
                              }
                            })(),
                            url: u,
                          }))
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
                                setEditSubSources(subs.map((x) => ({ ...x })))
                                setNewSubName('')
                                setNewSubUrl('')
                              }
                            }}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="flex items-center gap-2">
                              <span className="rounded-md bg-[#F5C451]/15 px-1.5 py-0.5 text-[11px] font-extrabold text-[#F5C451] ring-1 ring-[#F5C451]/35">
                                {codeLabel}
                              </span>
                              <span className="text-sm font-bold text-white">{src.name}</span>
                              {st !== undefined && st !== null && (
                                <span
                                  className={`h-2 w-2 rounded-full ${st ? 'bg-emerald-400' : 'bg-red-400'}`}
                                />
                              )}
                            </div>
                            <p className="mt-0.5 truncate text-xs text-white/60">
                              <span className="text-white/40">Chính:</span> {src.url}
                            </p>
                            {subs.length > 0 ? (
                              <div className="mt-1 space-y-0.5">
                                {subs.map((sub) => (
                                  <p key={sub.id} className="truncate text-[11px] text-[#F5C451]/85">
                                    <span className="text-white/40">↳ Nguồn phụ:</span>{' '}
                                    <span className="font-semibold text-[#F5C451]">{sub.name}</span>{' '}
                                    <span className="text-white/50">({sub.url})</span>
                                  </p>
                                ))}
                              </div>
                            ) : (
                              <p className="mt-0.5 text-[11px] text-white/35">↳ Nguồn phụ: Chưa có</p>
                            )}
                          </button>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={src.enabled}
                            onClick={() => {
                              const next = sources.map((s) => (s.id === src.id ? { ...s, enabled: !s.enabled } : s))
                              setSources(next)
                              saveSources(next)
                              saveCloudAdminSources(next)
                              setSyncNonce((n) => n + 1)
                              setTimeout(() => refreshCatalogStats(true), 100)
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
                      <div className="mt-3 space-y-3 border-t border-white/10 pt-3">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-white/55">
                            Tên miền chính
                          </label>
                          <input
                            value={editUrl}
                            onChange={(e) => setEditUrl(e.target.value)}
                            placeholder="https://..."
                            className="w-full rounded-xl border border-white/15 bg-[#0A0A14] px-3 py-2 text-xs text-white focus:border-[#F5C451] focus:outline-none"
                          />
                        </div>

                        {/* Danh sách nguồn phụ của nguồn gốc này */}
                        <div className="space-y-2 rounded-xl border border-white/10 bg-[#0D101B] p-3">
                          <p className="text-[11px] font-bold text-[#F5C451]">
                            Nguồn phụ của {src.name} ({editSubSources.length})
                          </p>

                          {editSubSources.map((sub, sIdx) => (
                            <div key={sub.id} className="grid grid-cols-1 gap-1.5 sm:grid-cols-[1fr_1.4fr_auto]">
                              <input
                                value={sub.name}
                                onChange={(e) =>
                                  setEditSubSources((prev) =>
                                    prev.map((item, i) => (i === sIdx ? { ...item, name: e.target.value } : item))
                                  )
                                }
                                placeholder="Tên nguồn phụ (VD: Motchill)"
                                className="rounded-lg border border-white/15 bg-[#0A0A14] px-2.5 py-1.5 text-xs text-white focus:border-[#F5C451] focus:outline-none"
                              />
                              <input
                                value={sub.url}
                                onChange={(e) =>
                                  setEditSubSources((prev) =>
                                    prev.map((item, i) => (i === sIdx ? { ...item, url: e.target.value } : item))
                                  )
                                }
                                placeholder="https://motchillna.net/"
                                className="rounded-lg border border-white/15 bg-[#0A0A14] px-2.5 py-1.5 text-xs text-white focus:border-[#F5C451] focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => setEditSubSources((prev) => prev.filter((_, i) => i !== sIdx))}
                                className="rounded-lg bg-red-500/15 px-2.5 py-1.5 text-xs font-bold text-red-400 hover:bg-red-500/25"
                                title="Xóa nguồn phụ này"
                              >
                                Xóa
                              </button>
                            </div>
                          ))}

                          {/* Thêm nguồn phụ mới */}
                          <div className="grid grid-cols-1 gap-1.5 border-t border-white/10 pt-2 sm:grid-cols-[1fr_1.4fr_auto]">
                            <input
                              value={newSubName}
                              onChange={(e) => setNewSubName(e.target.value)}
                              placeholder="+ Tên nguồn phụ mới..."
                              className="rounded-lg border border-dashed border-white/20 bg-[#0A0A14] px-2.5 py-1.5 text-xs text-white focus:border-[#F5C451] focus:outline-none"
                            />
                            <input
                              value={newSubUrl}
                              onChange={(e) => setNewSubUrl(e.target.value)}
                              placeholder="Tên miền nguồn phụ (https://...)"
                              className="rounded-lg border border-dashed border-white/20 bg-[#0A0A14] px-2.5 py-1.5 text-xs text-white focus:border-[#F5C451] focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const cleanSubUrl = normalizeSingleUrl(newSubUrl)
                                if (!cleanSubUrl) return
                                const label =
                                  newSubName.trim() ||
                                  (() => {
                                    try {
                                      return new URL(cleanSubUrl).hostname.replace(/^www\./, '')
                                    } catch {
                                      return 'Nguồn phụ'
                                    }
                                  })()
                                setEditSubSources((prev) => [
                                  ...prev,
                                  { id: `sub_${Date.now()}`, name: label, url: cleanSubUrl },
                                ])
                                setNewSubName('')
                                setNewSubUrl('')
                              }}
                              className="rounded-lg bg-[#F5C451]/20 px-3 py-1.5 text-xs font-bold text-[#F5C451] ring-1 ring-[#F5C451]/40 hover:bg-[#F5C451] hover:text-[#0A0A14]"
                            >
                              + Thêm
                            </button>
                          </div>
                        </div>

                        <div className="flex gap-2">
                          <button
                            onClick={async () => {
                              const clean = normalizeSingleUrl(editUrl)
                              if (!clean) return
                              const pendingSubUrl = normalizeSingleUrl(newSubUrl)
                              const combinedSubs: SubSourceItem[] = [
                                ...editSubSources,
                                ...(pendingSubUrl
                                  ? [
                                      {
                                        id: `sub_${Date.now()}`,
                                        name: newSubName.trim() || pendingSubUrl.replace(/^https?:\/\/|\/+$/g, ''),
                                        url: pendingSubUrl,
                                      },
                                    ]
                                  : []),
                              ]
                                .map((item) => ({
                                  ...item,
                                  name: item.name.trim() || item.url.replace(/^https?:\/\/|\/+$/g, ''),
                                  url: normalizeSingleUrl(item.url),
                                }))
                                .filter((item) => Boolean(item.url))
                              const nextBackups = Array.from(new Set(combinedSubs.map((x) => x.url)))
                              const next = sources.map((s) =>
                                s.id === src.id
                                  ? { ...s, url: clean, subSources: combinedSubs, backupUrls: nextBackups }
                                  : s
                              )
                              setSources(next)
                              setEditSubSources(combinedSubs)
                              setNewSubName('')
                              setNewSubUrl('')
                              saveSources(next)
                              if (authUser?.role === 'admin') {
                                saveCloudAdminSources(next)
                              }
                              setSyncMsg(`Đã lưu nguồn chính & ${combinedSubs.length} nguồn phụ cho ${src.name} — đang kiểm tra...`)
                              const updated = next.find((s) => s.id === src.id) || {
                                ...src,
                                url: clean,
                                subSources: combinedSubs,
                                backupUrls: nextBackups,
                              }
                              const probe = await pingOneSource(updated)
                              setStatusMap((prev) => ({ ...prev, [src.id]: probe.ok }))
                              if (probe.ok) {
                                if (probe.redirected && probe.finalUrl && probe.finalUrl !== clean) {
                                  const autoFixed = next.map((s) =>
                                    s.id === src.id ? { ...s, url: probe.finalUrl! } : s
                                  )
                                  setSources(autoFixed)
                                  saveSources(autoFixed)
                                  setEditUrl(probe.finalUrl)
                                  if (authUser?.role === 'admin') saveCloudAdminSources(autoFixed)
                                  setSyncMsg(`${src.name}: Tự động nhận diện tên miền mới ${probe.finalUrl} & đang tải phim!`)
                                } else {
                                  setSyncMsg(`${src.name}: Đã lưu & kết nối thành công! Đang cập nhật danh sách phim...`)
                                }
                                setForceFreshFetch(true)
                                setSyncNonce((n) => n + 1)
                                setTimeout(() => setForceFreshFetch(false), 8000)
                              } else {
                                setSyncMsg(`${src.name}: Đã lưu nguồn chính & nguồn phụ (tên miền chính hiện chưa phản hồi).`)
                              }
                            }}
                            className="flex-1 rounded-xl bg-[#F5C451] py-2 text-xs font-bold text-[#0A0A14]"
                          >
                            Lưu & Cập nhật
                          </button>
                          <button
                            onClick={async () => {
                              setSyncMsg(`Đang dò tên miền & kiểm tra ${src.name}...`)
                              const probe = await pingOneSource(src)
                              setStatusMap((prev) => ({ ...prev, [src.id]: probe.ok }))
                              if (probe.ok) {
                                if (probe.redirected && probe.finalUrl && probe.finalUrl !== src.url) {
                                  const next = sources.map((s) =>
                                    s.id === src.id ? { ...s, url: probe.finalUrl! } : s
                                  )
                                  setSources(next)
                                  saveSources(next)
                                  setEditUrl(probe.finalUrl)
                                  if (authUser?.role === 'admin') saveCloudAdminSources(next)
                                  setSyncMsg(`${src.name}: Phát hiện tên miền mới ${probe.finalUrl} — đã tự cập nhật!`)
                                } else {
                                  setSyncMsg(`${src.name}: Đã kết nối & cập nhật phim mới!`)
                                }
                                setForceFreshFetch(true)
                                setSyncNonce((n) => n + 1)
                                setTimeout(() => setForceFreshFetch(false), 8000)
                              } else {
                                setSyncMsg(`${src.name}: Không kết nối được hoặc tên miền đã chết.`)
                              }
                            }}
                            className="flex-1 rounded-xl bg-white/10 py-2 text-xs font-bold text-white hover:bg-white/20"
                          >
                            Dò & Kiểm tra
                          </button>
                          {!isBuiltIn && (
                            <button
                              onClick={() => {
                                const next = sources.filter((s) => s.id !== src.id)
                                setSources(next)
                                saveSources(next)
                                if (authUser?.role === 'admin') saveCloudAdminSources(next)
                                setExpandedSrc(null)
                                setSyncMsg(`Đã xóa nguồn tùy chỉnh ${src.name}!`)
                              }}
                              className="rounded-xl bg-red-500/15 px-3 py-2 text-xs font-bold text-red-400 hover:bg-red-500/25"
                            >
                              Xóa
                            </button>
                          )}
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
                  saveCloudAdminSources(defs)
                  setSyncMsg('Đã khôi phục danh sách nguồn mặc định!')
                }}
                className="rounded-xl bg-[#141826] py-2.5 text-xs font-bold text-white ring-1 ring-white/10 hover:bg-white/10"
              >
                Mặc định
              </button>
              <button
                onClick={() => {
                  clearHistory()
                  setLibRefresh((n) => n + 1)
                  setSyncMsg('Đã xóa toàn bộ lịch sử xem!')
                }}
                className="rounded-xl bg-[#141826] py-2.5 text-xs font-bold text-red-400 ring-1 ring-white/10 hover:bg-red-500/15"
              >
                Xóa lịch sử
              </button>
            </div>
              </>
            )}
          </div>
        )}
      </main>

      {/* Floating Scroll-to-Top Button */}
      {showScrollTop && !playerState && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Lên đầu trang"
          title="Lên đầu trang"
          className="animate-pop-in fixed bottom-20 right-4 z-30 flex h-10 w-10 items-center justify-center rounded-full bg-[#161B2E]/90 text-[#F5C451] shadow-xl ring-1 ring-[#F5C451]/40 backdrop-blur-md transition hover:scale-110 hover:bg-[#F5C451] hover:text-[#0A0A14] active:scale-95 md:bottom-7 md:right-7"
        >
          <ArrowUp size={18} />
        </button>
      )}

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

      {/* Random Movie Picker Modal (Hôm nay xem gì?) */}
      {showRandomPick && (
        <Suspense fallback={null}>
          <RandomPickModal
            open={showRandomPick}
            pool={randomPool}
            onClose={() => setShowRandomPick(false)}
            onSelectMovie={openMovie}
          />
        </Suspense>
      )}

      {/* Fullscreen Video Player Modal (Lazy-loaded with hls-vendor chunk!) */}
      {playerState && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black">
              <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#F5C451] border-t-transparent" />
            </div>
          }
        >
          <PlayerModal
            movie={playerState.detail}
            servers={playerState.servers}
            initialServerIndex={playerState.serverIdx}
            initialEpisodeIndex={playerState.epIdx}
            initialPositionSec={playerState.posSec}
            onSourceChange={(newSrc, newServers) => {
              setPlayerState((prev) =>
                prev ? { ...prev, detail: { ...prev.detail, source: newSrc }, servers: newServers, serverIdx: 0 } : prev
              )
              setSelectedMovie((prev) => (prev ? { ...prev, source: newSrc } : prev))
            }}
            onEpisodeChange={(epSlug, svIdx) => {
              const srcParam = playerState.detail.source !== 'vsmov' ? `&src=${playerState.detail.source}` : ''
              const slowParam = new URLSearchParams(window.location.search).get('slowTest') === '1' ? '&slowTest=1' : ''
              const nextUrl = `/xem-phim/${encodeURIComponent(playerState.detail.slug)}?tap=${encodeURIComponent(epSlug)}&sv=${svIdx}${srcParam}${slowParam}`
              window.history.replaceState({}, '', nextUrl)
            }}
            onClose={goBackStep}
          />
        </Suspense>
      )}
    </div>
  )
}

export default App
