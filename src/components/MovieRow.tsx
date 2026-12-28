import { useRef } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { MovieItem } from '../types/movie'
import { MovieCard } from './MovieCard'

interface Props {
  title: string
  items: MovieItem[]
  onSelect: (movie: MovieItem) => void
  onSeeAll?: () => void
  priorityFirstRow?: boolean
}

export function MovieRow({ title, items, onSelect, onSeeAll, priorityFirstRow = false }: Props) {
  const scrollerRef = useRef<HTMLDivElement>(null)

  const scrollBy = (dir: number) => {
    const el = scrollerRef.current
    if (!el) return
    el.scrollBy({ left: dir * el.clientWidth * 0.78, behavior: 'smooth' })
  }

  return (
    <section className="group/row relative space-y-3">
      <div className="flex items-center justify-between px-4 sm:px-6 lg:px-10">
        <div className="flex items-center gap-2.5">
          <span className="h-5 w-1 rounded-full bg-[#F5C451]" />
          <h2 className="text-base font-bold tracking-tight text-white sm:text-lg">{title}</h2>
        </div>
        {onSeeAll && (
          <button
            onClick={onSeeAll}
            className="text-xs font-semibold text-[#F5C451] transition hover:brightness-125"
          >
            Xem tất cả ›
          </button>
        )}
      </div>

      <div className="relative">
        <button
          onClick={() => scrollBy(-1)}
          aria-label="Cuộn trái"
          className="absolute left-2 top-[38%] z-20 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/75 text-white opacity-0 shadow-xl ring-1 ring-white/15 backdrop-blur-md transition-all hover:bg-[#F5C451] hover:text-[#0A0A14] group-hover/row:opacity-100 md:flex"
        >
          <ChevronLeft size={20} />
        </button>

        <div
          ref={scrollerRef}
          className="no-scrollbar flex gap-3.5 overflow-x-auto scroll-smooth px-4 pb-2 pt-1 sm:px-6 lg:px-10"
        >
          {items.map((m, idx) => (
            <MovieCard
              key={m.source + m.slug}
              movie={m}
              onClick={onSelect}
              compact
              priority={priorityFirstRow && idx < 6}
            />
          ))}
        </div>

        <button
          onClick={() => scrollBy(1)}
          aria-label="Cuộn phải"
          className="absolute right-2 top-[38%] z-20 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/75 text-white opacity-0 shadow-xl ring-1 ring-white/15 backdrop-blur-md transition-all hover:bg-[#F5C451] hover:text-[#0A0A14] group-hover/row:opacity-100 md:flex"
        >
          <ChevronRight size={20} />
        </button>
      </div>
    </section>
  )
}
