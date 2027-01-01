import { useEffect, useRef, useState } from 'react'
import { Play } from 'lucide-react'
import type { MovieItem } from '../types/movie'

interface Props {
  movie: MovieItem
  onClick: (movie: MovieItem) => void
  compact?: boolean
  priority?: boolean
}

export function MovieCard({ movie, onClick, compact, priority = false }: Props) {
  const initialSrc = movie.posterUrl || movie.thumbUrl || ''
  const [imgSrc, setImgSrc] = useState(initialSrc)
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(!initialSrc)
  const retriedRef = useRef(false)
  const imgRef = useRef<HTMLImageElement>(null)

  useEffect(() => {
    const next = movie.posterUrl || movie.thumbUrl || ''
    retriedRef.current = false
    setImgSrc(next)
    setFailed(!next)
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      setLoaded(true)
    } else {
      setLoaded(false)
    }
  }, [movie.slug, movie.posterUrl, movie.thumbUrl])

  const rawEp = (movie.episodeCurrent || '').trim()
  const isSapChieu = /sắp chiếu|sap chieu/i.test(rawEp)
  const isTrailerText = /^trailer$/i.test(rawEp)
  const isMisleadingSingleEp =
    /^tập\s*[12]$/i.test(rawEp) &&
    /harry potter|avengers|hòn đá phù thủy|hồi kết|vô cực|spider-man|người nhện/i.test(`${movie.name} ${movie.originName || ''}`)
  const completedMatch = rawEp.match(/hoàn\s*tất\s*\((\d+)\/\d+\)/i)
  const badgeText = isSapChieu
    ? 'Sắp chiếu'
    : isTrailerText || isMisleadingSingleEp || /^full$/i.test(rawEp)
      ? movie.quality || 'HD'
      : completedMatch
        ? `Full ${completedMatch[1]} tập`
        : rawEp || movie.quality

  return (
    <button
      onClick={() => onClick(movie)}
      className={`group relative flex flex-col text-left focus:outline-none ${compact ? 'w-32 shrink-0 sm:w-40 md:w-44' : 'w-full'}`}
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-[#181D2E] ring-1 ring-white/10 transition-all duration-300 ease-out will-change-transform group-hover:-translate-y-1.5 group-hover:shadow-[0_14px_30px_-8px_rgba(245,196,81,0.28)] group-hover:ring-[#F5C451]/80">
        {!loaded && !failed && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#232940] via-[#181D2E] to-[#232940] p-3 text-center">
            <img src="/icon-512.png" alt="" className="h-7 w-7 rounded-lg opacity-35" />
            <span className="line-clamp-2 text-[10px] font-medium text-white/35">{movie.name}</span>
          </div>
        )}
        {imgSrc && !failed ? (
          <img
            ref={imgRef}
            src={imgSrc}
            alt={movie.name}
            loading={priority ? 'eager' : 'lazy'}
            fetchPriority={priority ? 'high' : 'auto'}
            decoding="async"
            onLoad={() => setLoaded(true)}
            onError={() => {
              if (imgSrc !== movie.thumbUrl && movie.thumbUrl && !imgSrc.startsWith('/api/proxy')) {
                setImgSrc(movie.thumbUrl)
              } else if (imgSrc && !imgSrc.startsWith('/api/proxy')) {
                setImgSrc(`/api/proxy?url=${encodeURIComponent(imgSrc)}&referer=${encodeURIComponent('https://vsmov.com/')}`)
              } else if (!retriedRef.current) {
                retriedRef.current = true
                const retrySrc = imgSrc
                window.setTimeout(() => setImgSrc(`${retrySrc}${retrySrc.includes('?') ? '&' : '?'}r=1`), 1500)
              } else {
                setFailed(true)
              }
            }}
            className="relative z-[1] h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#1C2136] to-[#0E1220] p-3 text-center">
            <img src="/icon-512.png" alt="LumiPlay" className="mb-2 h-9 w-9 rounded-lg opacity-65 shadow" />
            <span className="line-clamp-3 text-[11px] font-semibold leading-snug text-white/70">{movie.name}</span>
          </div>
        )}

        {/* Cinematic vignette + Hover Play pill */}
        <div className="pointer-events-none absolute inset-0 z-[2] bg-gradient-to-t from-black/85 via-black/15 to-transparent opacity-75 transition-opacity duration-300 group-hover:opacity-95" />
        <div className="pointer-events-none absolute inset-0 z-[3] flex items-center justify-center opacity-0 transition-all duration-300 group-hover:opacity-100">
          <div className="flex h-11 w-11 scale-90 items-center justify-center rounded-full bg-[#F5C451] text-[#0A0A14] shadow-xl transition-transform duration-300 group-hover:scale-100">
            <Play size={20} fill="currentColor" className="ml-0.5" />
          </div>
        </div>

        {badgeText && (
          <span
            className={`absolute left-2 top-2 z-[4] rounded-md px-1.5 py-0.5 text-[10px] font-bold ring-1 ring-white/10 backdrop-blur-md ${
              isSapChieu
                ? 'bg-amber-500/95 text-[#0A0A14] shadow-md'
                : 'bg-black/75 text-[#F5C451]'
            }`}
          >
            {badgeText}
          </span>
        )}
      </div>
      <h3 className="mt-2 line-clamp-1 text-xs font-semibold text-[#F4F6FA] transition-colors group-hover:text-[#F5C451] sm:text-[13px]">
        {movie.name}
      </h3>
      {movie.originName && (
        <p className="line-clamp-1 text-[11px] text-white/45">{movie.originName}</p>
      )}
    </button>
  )
}
