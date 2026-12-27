import { useEffect, useState } from 'react'
import { ArrowLeft, Heart, Play } from 'lucide-react'
import {
  getCobephimDetail,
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
import type { EpisodeServer, MovieDetail, MovieItem } from '../types/movie'

interface Props {
  movie: MovieItem
  onBack: () => void
  onPlay: (detail: MovieDetail, servers: EpisodeServer[], serverIdx: number, epIdx: number, posSec: number) => void
}

export function DetailView({ movie, onBack, onPlay }: Props) {
  const [detail, setDetail] = useState<MovieDetail | null>(null)
  const [activeSource, setActiveSource] = useState<MovieItem['source']>(movie.source)
  const [vsmovServers, setVsmovServers] = useState<EpisodeServer[]>([])
  const [phimapiServers, setPhimapiServers] = useState<EpisodeServer[]>([])
  const [nguoncServers, setNguoncServers] = useState<EpisodeServer[]>([])
  const [motphimServers, setMotphimServers] = useState<EpisodeServer[]>([])
  const [cobephimServers, setCobephimServers] = useState<EpisodeServer[]>([])
  const [mephimServers, setMephimServers] = useState<EpisodeServer[]>([])
  const [selectedServer, setSelectedServer] = useState(0)
  const [loading, setLoading] = useState(true)
  const [fav, setFav] = useState(() => isFavorite(movie.slug))

  const saved = loadHistory().find((h) => h.slug === movie.slug)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setVsmovServers([])
    setPhimapiServers([])
    setNguoncServers([])
    setMotphimServers([])
    setCobephimServers([])
    setMephimServers([])
    setSelectedServer(0)

    ;(async () => {
      let primaryDetail: MovieDetail | null = null
      let vs: EpisodeServer[] = []
      let pa: EpisodeServer[] = []
      let mp: EpisodeServer[] = []

      if (movie.source === 'phimapi') {
        const res = await getPhimApiDetail(movie.slug)
        primaryDetail = res.detail
        pa = res.servers
      } else if (movie.source === 'motphim') {
        const res = await getMotphimDetail(movie.slug)
        primaryDetail = res.detail
        mp = res.servers
      } else {
        const res = await getVsmovDetail(movie.slug)
        primaryDetail = res.detail
        vs = res.servers
      }

      if (cancelled) return
      setDetail(primaryDetail)
      setVsmovServers(vs)
      setPhimapiServers(pa)
      setMotphimServers(mp)
      setActiveSource(movie.source)
      setLoading(false)

      // Cross-source matching in background (try direct slug FIRST, then fallback to title/originName search)
      const key = (primaryDetail?.name || movie.name).split('(')[0].replace(/:/g, ' ').replace(/\s+/g, ' ').trim()
      const originKey = (primaryDetail?.originName || '').split('(')[0].replace(/:/g, ' ').replace(/\s+/g, ' ').trim()
      const targetSlug = primaryDetail?.slug || movie.slug
      if (!key && !targetSlug) return

      const tasks: Promise<void>[] = []
      if (vs.length === 0) {
        tasks.push(
          (async () => {
            const direct = await getVsmovDetail(targetSlug)
            if (!cancelled && direct.servers.length > 0) {
              setVsmovServers(direct.servers)
              return
            }
            const list = await searchVsmov(key)
            if (list[0]) {
              const r = await getVsmovDetail(list[0].slug)
              if (!cancelled && r.servers.length > 0) setVsmovServers(r.servers)
            }
          })()
        )
      }
      if (pa.length === 0) {
        tasks.push(
          (async () => {
            const direct = await getPhimApiDetail(targetSlug)
            if (!cancelled && direct.servers.length > 0) {
              setPhimapiServers(direct.servers)
              return
            }
            const list = (await searchPhimApi(key)).length > 0 ? await searchPhimApi(key) : originKey ? await searchPhimApi(originKey) : []
            if (list[0]) {
              const r = await getPhimApiDetail(list[0].slug)
              if (!cancelled && r.servers.length > 0) setPhimapiServers(r.servers)
            }
          })()
        )
      }
      if (mp.length === 0) {
        tasks.push(
          (async () => {
            const direct = await getMotphimDetail(targetSlug)
            if (!cancelled && direct.servers.length > 0) {
              setMotphimServers(direct.servers)
              return
            }
            const list = await searchMotphim(key)
            if (list[0]) {
              const r = await getMotphimDetail(list[0].slug)
              if (!cancelled && r.servers.length > 0) setMotphimServers(r.servers)
            }
          })()
        )
      }
      tasks.push(
        (async () => {
          const direct = await getNguoncDetail(targetSlug)
          if (!cancelled && direct.servers.length > 0) {
            setNguoncServers(direct.servers)
            return
          }
          let list = await searchNguonc(key)
          if (list.length === 0 && originKey) list = await searchNguonc(originKey)
          if (list[0]) {
            const r = await getNguoncDetail(list[0].slug)
            if (!cancelled && r.servers.length > 0) setNguoncServers(r.servers)
          }
        })()
      )
      tasks.push(
        searchCobephim(key).then(async (list) => {
          if (list[0]) {
            const r = await getCobephimDetail(list[0].slug)
            if (!cancelled && r.servers.length > 0) setCobephimServers(r.servers)
          }
        })
      )
      tasks.push(
        searchMephim(originKey || key).then(async (list) => {
          if (list[0]) {
            const r = await getMephimDetail(list[0].slug)
            if (!cancelled && r.servers.length > 0) setMephimServers(r.servers)
          }
        })
      )
      await Promise.allSettled(tasks)
    })()

    return () => {
      cancelled = true
    }
  }, [movie.slug, movie.source])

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
          src={d.posterUrl || d.thumbUrl}
          alt={d.name}
          className="mx-auto aspect-[2/3] w-48 shrink-0 rounded-2xl object-cover shadow-2xl ring-1 ring-white/15 md:mx-0 md:w-56"
        />
        <div className="flex-1 space-y-4">
          <div>
            <h1 className="text-2xl font-extrabold text-white sm:text-3xl">{d.name}</h1>
            {d.originName && <p className="mt-1 text-sm text-[#F5C451]">{d.originName}</p>}
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            {d.year && <span className="rounded-lg bg-white/10 px-2.5 py-1">{d.year}</span>}
            {d.quality && <span className="rounded-lg bg-white/10 px-2.5 py-1">{d.quality}</span>}
            {d.lang && <span className="rounded-lg bg-white/10 px-2.5 py-1">{d.lang}</span>}
            {d.episodeCurrent && <span className="rounded-lg bg-white/10 px-2.5 py-1">{d.episodeCurrent}</span>}
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              disabled={currentEps.length === 0}
              onClick={() => {
                const epIdx = saved ? Math.max(0, currentEps.findIndex((e) => e.slug === saved.episodeSlug)) : 0
                onPlay({ ...d, source: activeSource }, servers, selectedServer, epIdx, saved?.positionSec || 0)
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-[#F5C451] px-6 py-3 text-sm font-bold text-[#0A0A14] shadow-lg transition hover:brightness-110 disabled:opacity-40"
            >
              <Play size={18} fill="currentColor" />
              {saved ? `Tiếp tục Tập ${saved.episodeName}` : 'Xem Ngay'}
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

          {d.content && <p className="text-sm leading-relaxed text-white/75">{d.content}</p>}

          {/* Multi-source switcher */}
          <div className="space-y-2 pt-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white/60">Nguồn Phim</h3>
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
                  VSMOV ({vsmovServers.length})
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
                  CineStream ({phimapiServers.length})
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
                  NguonC ({nguoncServers.length})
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
                  MotPhim ({motphimServers.length})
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
                  Cobephim ({cobephimServers.length})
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
                  MePhim ({mephimServers.length})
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

          {/* Episodes Grid */}
          {currentEps.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-white/60">
                Danh Sách Tập ({currentEps.length})
              </h3>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-8">
                {currentEps.map((ep, idx) => (
                  <button
                    key={ep.slug + idx}
                    onClick={() => onPlay({ ...d, source: activeSource }, servers, selectedServer, idx, 0)}
                    className="rounded-xl bg-[#141724] py-2 text-xs font-semibold text-white ring-1 ring-white/10 transition hover:bg-[#F5C451] hover:text-[#0A0A14]"
                  >
                    {ep.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
