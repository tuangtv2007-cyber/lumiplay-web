import { useEffect, useState } from 'react'
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Compass,
  Home,
  Play,
  Search,
  Settings,
  Trash2,
} from 'lucide-react'
import {
  getPhimApiLatest,
  getVsmovCategory,
  getVsmovList,
  searchMotphim,
  searchPhimApi,
  searchVsmov,
} from './api/movieSources'
import { MovieCard } from './components/MovieCard'
import { PlayerModal } from './components/PlayerModal'
import { DetailView } from './pages/DetailView'
import { clearHistory, loadFavorites, loadHistory, loadSources, saveSources } from './store/localStore'
import type { ApiSourceConfig, EpisodeServer, MovieDetail, MovieItem } from './types/movie'

type Tab = 'home' | 'browse' | 'search' | 'library' | 'settings'

const BROWSE_TABS = [
  { id: 'phim-le', label: 'Phim lẻ' },
  { id: 'phim-bo', label: 'Phim bộ' },
  { id: 'thinh-hanh', label: 'Thịnh hành' },
  { id: 'hoat-hinh', label: 'Hoạt hình' },
  { id: 'phim-moi-cap-nhhat', label: 'Tất cả' },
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
          setBrowseCat(p.get('cat') || 'phim-le')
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
  const [homeSections, setHomeSections] = useState<{ title: string; items: MovieItem[] }[]>([])
  const [homeLoading, setHomeLoading] = useState(true)

  // Browse state (synced with ?cat=...&page=...)
  const initialParams = new URLSearchParams(window.location.search)
  const [browseCat, setBrowseCat] = useState(initialParams.get('cat') || 'phim-le')
  const [browsePage, setBrowsePage] = useState(Number(initialParams.get('page')) || 1)
  const [browseMovies, setBrowseMovies] = useState<MovieItem[]>([])
  const [browseLoading, setBrowseLoading] = useState(false)

  // Search state (synced with ?q=...)
  const [query, setQuery] = useState(initialParams.get('q') || '')
  const [searchResults, setSearchResults] = useState<MovieItem[]>([])
  const [searching, setSearching] = useState(false)

  // Library & Settings
  const [historyFilter, setHistoryFilter] = useState('')
  const [sources, setSources] = useState<ApiSourceConfig[]>(() => loadSources())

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
        { title: 'Mới Cập Nhật', items: mergedLatest.slice(0, 14) },
        { title: 'Đang Thịnh Hành', items: trending.slice(0, 14) },
        { title: 'Phim Bộ Tuyển Chọn', items: series.slice(0, 14) },
        { title: 'Phim Lẻ Đặc Sắc', items: movies.slice(0, 14) },
        { title: 'Hoạt Hình & Anime', items: anime.slice(0, 14) },
      ])
      setHomeLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [])

  // Auto-slide Hero
  useEffect(() => {
    if (heroMovies.length <= 1) return
    const t = setInterval(() => setHeroIdx((i) => (i + 1) % heroMovies.length), 6000)
    return () => clearInterval(t)
  }, [heroMovies.length])

  // Load Browse
  useEffect(() => {
    if (tab !== 'browse') return
    let cancelled = false
    setBrowseLoading(true)
    const loader =
      browseCat === 'hoat-hinh'
        ? getVsmovCategory('hoat-hinh', browsePage)
        : getVsmovList(browseCat === 'phim-moi-cap-nhhat' ? 'phim-moi-cap-nhat' : browseCat, browsePage)
    loader.then((list) => {
      if (!cancelled) {
        setBrowseMovies(list)
        setBrowseLoading(false)
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    })
    return () => {
      cancelled = true
    }
  }, [tab, browseCat, browsePage])

  // Debounced Search
  useEffect(() => {
    const q = query.trim()
    if (!q) {
      setSearchResults([])
      return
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
      setSearchResults(merged)
      setSearching(false)
    }, 350)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query])

  const hero = heroMovies[heroIdx]

  return (
    <div className="min-h-screen bg-[#0A0A14] text-[#F4F6FA]">
      {/* Desktop Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0A0A14]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
          <button
            onClick={() => goTab('home')}
            className="flex items-center gap-2.5"
          >
            <img src="/icon-512.png" alt="LumiPlay" className="h-8 w-8 rounded-lg" />
            <span className="text-lg font-extrabold tracking-tight text-white">
              Lumi<span className="text-[#F5C451]">Play</span>
            </span>
          </button>

          <nav className="hidden items-center gap-1 md:flex">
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
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  tab === id && !selectedMovie
                    ? 'bg-[#F5C451] text-[#0A0A14]'
                    : 'text-white/75 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon size={15} />
                {label}
              </button>
            ))}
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
          <div className="mx-auto max-w-7xl space-y-8 px-4 pt-4">
            {/* Hero Banner */}
            {hero && (
              <div className="relative h-64 overflow-hidden rounded-2xl bg-[#141724] ring-1 ring-white/10 sm:h-80 md:h-96">
                <img
                  src={hero.thumbUrl || hero.posterUrl}
                  alt={hero.name}
                  className="h-full w-full object-cover object-top"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A14] via-[#0A0A14]/45 to-transparent" />
                <div className="absolute bottom-5 left-5 right-16 space-y-2">
                  <span className="inline-block rounded-md bg-[#F5C451] px-2 py-0.5 text-[10px] font-extrabold uppercase text-[#0A0A14]">
                    Nổi bật
                  </span>
                  <h1 className="line-clamp-2 text-xl font-extrabold text-white sm:text-3xl">{hero.name}</h1>
                  <button
                    onClick={() => openMovie(hero)}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#F5C451] px-5 py-2.5 text-xs font-bold text-[#0A0A14] shadow-lg hover:brightness-110"
                  >
                    <Play size={15} fill="currentColor" /> Xem Ngay
                  </button>
                </div>
                <div className="absolute bottom-5 right-5 flex gap-2">
                  <button
                    onClick={() => setHeroIdx((i) => (i - 1 + heroMovies.length) % heroMovies.length)}
                    className="rounded-full bg-black/60 p-2 text-white hover:bg-[#F5C451] hover:text-[#0A0A14]"
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <button
                    onClick={() => setHeroIdx((i) => (i + 1) % heroMovies.length)}
                    className="rounded-full bg-black/60 p-2 text-white hover:bg-[#F5C451] hover:text-[#0A0A14]"
                  >
                    <ChevronRight size={18} />
                  </button>
                </div>
              </div>
            )}

            {homeLoading ? (
              <div className="flex py-20 justify-center">
                <div className="h-9 w-9 animate-spin rounded-full border-4 border-[#F5C451] border-t-transparent" />
              </div>
            ) : (
              homeSections.map((sec) => (
                <section key={sec.title} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-white sm:text-lg">{sec.title}</h2>
                    <button
                      onClick={() => goTab('browse')}
                      className="text-xs font-semibold text-[#F5C451] hover:underline"
                    >
                      Xem tất cả ›
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-7">
                    {sec.items.map((m) => (
                      <MovieCard key={m.source + m.slug} movie={m} onClick={openMovie} />
                    ))}
                  </div>
                </section>
              ))
            )}
          </div>
        ) : tab === 'browse' ? (
          <div className="mx-auto max-w-7xl space-y-5 px-4 pt-4">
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
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
                {browseMovies.map((m) => (
                  <MovieCard key={m.source + m.slug} movie={m} onClick={openMovie} />
                ))}
              </div>
            )}
            <div className="flex items-center justify-center gap-2 pt-4">
              <button
                disabled={browsePage <= 1}
                onClick={() => {
                  const next = Math.max(1, browsePage - 1)
                  setBrowsePage(next)
                  navigateUrl(`/kham-pha?cat=${browseCat}&page=${next}`)
                }}
                className="rounded-xl bg-white/10 px-4 py-2 text-xs font-bold disabled:opacity-30"
              >
                Trang trước
              </button>
              <span className="rounded-xl bg-[#F5C451] px-4 py-2 text-xs font-bold text-[#0A0A14]">
                Trang {browsePage}
              </span>
              <button
                onClick={() => {
                  const next = browsePage + 1
                  setBrowsePage(next)
                  navigateUrl(`/kham-pha?cat=${browseCat}&page=${next}`)
                }}
                className="rounded-xl bg-white/10 px-4 py-2 text-xs font-bold hover:bg-white/20"
              >
                Trang sau
              </button>
            </div>
          </div>
        ) : tab === 'search' ? (
          <div className="mx-auto max-w-6xl space-y-5 px-4 pt-4">
            <div className="relative">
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
          <div className="mx-auto max-w-2xl space-y-5 px-4 pt-4">
            <h2 className="text-lg font-bold">Cài đặt nguồn phim</h2>
            <p className="text-xs text-white/60">
              Mọi yêu cầu đều tự động đi qua Cloudflare Edge Proxy giúp vượt chặn nhà mạng VN trên cả PC & iOS.
            </p>
            <div className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-[#141724]">
              {sources.map((src) => (
                <div key={src.id} className="flex items-center justify-between p-4">
                  <div>
                    <p className="text-sm font-bold text-white">{src.name}</p>
                    <p className="text-xs text-white/50">{src.url}</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={src.enabled}
                    onChange={() => {
                      const next = sources.map((s) => (s.id === src.id ? { ...s, enabled: !s.enabled } : s))
                      setSources(next)
                      saveSources(next)
                    }}
                    className="h-5 w-5 accent-[#F5C451]"
                  />
                </div>
              ))}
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
