import { useCallback, useEffect, useState } from 'react'
import { Dices, Play, Sparkles, X } from 'lucide-react'
import { fetchMovieBundle } from '../api/movieSources'
import type { MovieItem } from '../types/movie'
import { formatEpisodeBadge } from '../utils/movieUtils'

interface Props {
  open: boolean
  pool: MovieItem[]
  onClose: () => void
  onSelectMovie: (movie: MovieItem) => void
}

type PickFilter = 'all' | 'movie' | 'series' | 'anime'

function matchesFilter(m: MovieItem, filter: PickFilter): boolean {
  if (filter === 'all') return true
  const ep = (m.episodeCurrent || '').toLowerCase()
  const name = `${m.name} ${m.originName || ''}`.toLowerCase()
  if (filter === 'anime') {
    return /hoạt hình|anime|doraemon|conan|one piece|naruto|pokemon|đấu la|phàm nhân|tiên nghịch/.test(name)
  }
  if (filter === 'series') {
    return /tập\s*\d+|hoàn tất\s*\(\d+/.test(ep) && !/^full$/i.test(ep.trim())
  }
  // movie (phim lẻ)
  return /full|^hd$|^fhd$|^4k$/.test(ep.trim()) || !/tập\s*\d+/.test(ep)
}

export function RandomPickModal({ open, pool, onClose, onSelectMovie }: Props) {
  const [filter, setFilter] = useState<PickFilter>('all')
  const [picked, setPicked] = useState<MovieItem | null>(null)
  const [rollKey, setRollKey] = useState(0)

  const rollMovie = useCallback(
    (f: PickFilter, prevSlug?: string) => {
      const filtered = pool.filter((m) => matchesFilter(m, f))
      const sourcePool = filtered.length > 0 ? filtered : pool
      if (sourcePool.length === 0) {
        setPicked(null)
        return
      }
      const candidates =
        sourcePool.length > 1 && prevSlug ? sourcePool.filter((m) => m.slug !== prevSlug) : sourcePool
      const chosen = candidates[Math.floor(Math.random() * candidates.length)]
      setPicked(chosen)
      setRollKey((k) => k + 1)
      // Prefetch movie bundle silently in background so clicking "Xem phim này" is near-instant!
      fetchMovieBundle({
        slug: chosen.slug,
        source: chosen.source,
        name: chosen.name,
        originName: chosen.originName,
        year: chosen.year,
      }).catch(() => {})
    },
    [pool]
  )

  useEffect(() => {
    if (!open) return
    rollMovie(filter, picked?.slug)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  if (!open) return null

  const badge = formatEpisodeBadge(picked?.episodeCurrent || picked?.quality)

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-pop-in w-full max-w-lg overflow-hidden rounded-3xl border border-white/15 bg-[#121626] shadow-[0_32px_90px_rgba(0,0,0,0.85)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Sparkles size={17} className="text-[#F5C451]" />
            <h2 className="text-sm font-extrabold text-white">Hôm nay xem gì? • Gợi ý thông minh</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="rounded-lg p-1.5 text-white/60 transition hover:bg-white/10 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>

        {/* Filter Chips */}
        <div className="flex flex-wrap gap-1.5 border-b border-white/[0.06] bg-[#0D101D] px-5 py-2.5">
          {(
            [
              ['all', 'Tất cả'],
              ['movie', 'Phim lẻ'],
              ['series', 'Phim bộ'],
              ['anime', 'Hoạt hình'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setFilter(id)
                rollMovie(id, picked?.slug)
              }}
              className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                filter === id
                  ? 'bg-[#F5C451] text-[#0A0A14]'
                  : 'bg-white/[0.08] text-white/75 hover:bg-white/15 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Picked Movie Card */}
        {picked ? (
          <div key={rollKey} className="animate-pop-in relative">
            <div className="relative h-44 w-full overflow-hidden bg-[#0A0A14]">
              <img
                src={picked.thumbUrl || picked.posterUrl}
                alt={picked.name}
                onError={(e) => {
                  e.currentTarget.src = '/icon-512.png'
                }}
                className="h-full w-full object-cover opacity-55"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#121626] via-[#121626]/45 to-transparent" />
            </div>

            <div className="-mt-20 flex gap-4 px-5 pb-5">
              <img
                src={picked.posterUrl || picked.thumbUrl}
                alt={picked.name}
                onError={(e) => {
                  e.currentTarget.src = '/icon-512.png'
                }}
                className="relative z-10 aspect-[2/3] w-28 shrink-0 rounded-2xl object-cover shadow-2xl ring-2 ring-[#F5C451]/60 sm:w-32"
              />
              <div className="relative z-10 flex min-w-0 flex-1 flex-col justify-end pt-8">
                <h3 className="line-clamp-2 text-lg font-black leading-snug text-white sm:text-xl">
                  {picked.name}
                </h3>
                {picked.originName && (
                  <p className="mt-0.5 truncate text-xs font-medium text-[#F5C451]">{picked.originName}</p>
                )}
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                  {badge && (
                    <span className="rounded-md bg-[#F5C451]/20 px-2 py-0.5 text-[#F5C451] ring-1 ring-[#F5C451]/40">
                      {badge}
                    </span>
                  )}
                  {picked.year && picked.year > 1900 && (
                    <span className="rounded-md bg-white/10 px-2 py-0.5 text-white/85">{picked.year}</span>
                  )}
                  {picked.quality && (
                    <span className="rounded-md bg-white/10 px-2 py-0.5 text-white/85">{picked.quality}</span>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 border-t border-white/10 bg-[#0D101D] px-5 py-4">
              <button
                type="button"
                onClick={() => rollMovie(filter, picked.slug)}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-white/10 py-2.5 text-xs font-bold text-white ring-1 ring-white/15 transition hover:bg-white/20 active:scale-95 sm:text-sm"
              >
                <Dices size={16} className="text-[#F5C451]" />
                Đổi phim khác
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose()
                  onSelectMovie(picked)
                }}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#F5C451] py-2.5 text-xs font-extrabold text-[#0A0A14] shadow-lg transition hover:brightness-110 active:scale-95 sm:text-sm"
              >
                <Play size={16} fill="currentColor" />
                Xem phim này
              </button>
            </div>
          </div>
        ) : (
          <div className="px-6 py-12 text-center text-xs text-white/60">
            Đang nạp kho phim để gợi ý...
          </div>
        )}
      </div>
    </div>
  )
}
