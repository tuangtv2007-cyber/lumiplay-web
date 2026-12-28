import { useEffect, useRef, useState } from 'react'
import { Film, Play } from 'lucide-react'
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
  const imgRef = useRef<HTMLImageElement>(null)

  useEffect(() => {
    const next = movie.posterUrl || movie.thumbUrl || ''
    setImgSrc(next)
    setFailed(!next)
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      setLoaded(true)
    } else {
      setLoaded(false)
    }
  }, [movie.slug, movie.posterUrl, movie.thumbUrl])

  useEffect(() => {
    if (loaded || failed || !imgSrc) return
    const t = window.setTimeout(() => {
      if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
        setLoaded(true)
      } else {
        setFailed(true)
      }
    }, 6000)
    return () => window.clearTimeout(t)
  }, [imgSrc, loaded, failed])

  return (
    <button
      onClick={() => onClick(movie)}
      className={`group relative flex flex-col text-left focus:outline-none ${compact ? 'w-32 shrink-0 sm:w-40 md:w-44' : 'w-full'}`}
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-[#181D2E] ring-1 ring-white/10 transition-all duration-300 ease-out will-change-transform group-hover:-translate-y-1.5 group-hover:shadow-[0_14px_30px_-8px_rgba(245,196,81,0.28)] group-hover:ring-[#F5C451]/80">
        {!loaded && !failed && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 animate-pulse bg-gradient-to-br from-[#232940] via-[#181D2E] to-[#232940]">
            <Film size={24} className="text-white/25" />
            <div className="h-2 w-16 rounded-full bg-white/10" />
          </div>
        )}
        {imgSrc && !failed ? (
          <img
            ref={imgRef}
            src={imgSrc}
            alt={movie.name}
            loading="eager"
            fetchPriority={priority ? 'high' : 'auto'}
            decoding="async"
            onLoad={() => setLoaded(true)}
            onError={() => {
              if (imgSrc !== movie.thumbUrl && movie.thumbUrl && !imgSrc.startsWith('/api/proxy')) {
                setImgSrc(movie.thumbUrl)
              } else if (imgSrc && !imgSrc.startsWith('/api/proxy')) {
                setImgSrc(`/api/proxy?url=${encodeURIComponent(imgSrc)}&referer=${encodeURIComponent('https://vsmov.com/')}`)
              } else {
                setFailed(true)
              }
            }}
            className={`h-full w-full object-cover transition-all duration-500 group-hover:scale-105 ${
              loaded ? 'opacity-100' : 'opacity-0'
            }`}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#1C2136] to-[#0E1220] p-3 text-center">
            <img src="/icon-512.png" alt="LumiPlay" className="mb-2 h-9 w-9 rounded-lg opacity-65 shadow" />
            <span className="line-clamp-3 text-[11px] font-semibold leading-snug text-white/70">{movie.name}</span>
          </div>
        )}

        {/* Cinematic vignette + Hover Play pill */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent opacity-75 transition-opacity duration-300 group-hover:opacity-95" />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-all duration-300 group-hover:opacity-100">
          <div className="flex h-11 w-11 scale-90 items-center justify-center rounded-full bg-[#F5C451] text-[#0A0A14] shadow-xl transition-transform duration-300 group-hover:scale-100">
            <Play size={20} fill="currentColor" className="ml-0.5" />
          </div>
        </div>

        {(movie.episodeCurrent || movie.quality) && (
          <span className="absolute left-2 top-2 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-bold text-[#F5C451] ring-1 ring-white/10 backdrop-blur-md">
            {movie.episodeCurrent || movie.quality}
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
