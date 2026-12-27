import type { MovieItem } from '../types/movie'

interface Props {
  movie: MovieItem
  onClick: (movie: MovieItem) => void
}

export function MovieCard({ movie, onClick }: Props) {
  return (
    <button
      onClick={() => onClick(movie)}
      className="group relative flex flex-col text-left focus:outline-none"
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-[#141724] ring-1 ring-white/10 transition-all duration-300 group-hover:scale-[1.03] group-hover:ring-[#F5C451]/70">
        {movie.posterUrl ? (
          <img
            src={movie.posterUrl}
            alt={movie.name}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-xs text-white/40">
            LumiPlay
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-80" />
        {(movie.episodeCurrent || movie.quality) && (
          <span className="absolute left-2 top-2 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-[#F5C451] backdrop-blur-sm">
            {movie.episodeCurrent || movie.quality}
          </span>
        )}
      </div>
      <h3 className="mt-2 line-clamp-1 text-xs font-semibold text-[#F4F6FA] transition-colors group-hover:text-[#F5C451] sm:text-sm">
        {movie.name}
      </h3>
      {movie.originName && (
        <p className="line-clamp-1 text-[11px] text-white/50">{movie.originName}</p>
      )}
    </button>
  )
}
