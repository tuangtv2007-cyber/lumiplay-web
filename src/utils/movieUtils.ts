import type { MovieItem } from '../types/movie'

export function normalizeVi(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function normalizeCompactKey(s: string): string {
  return normalizeVi(s).replace(/\s+/g, '')
}

const SOURCE_PRIORITY: Record<MovieItem['source'], number> = {
  vsmov: 6,
  phimapi: 5,
  nguonc: 4,
  motphim: 3,
  cobephim: 2,
  mephim: 1,
}

function scoreMovie(m: MovieItem): number {
  let score = SOURCE_PRIORITY[m.source] || 0
  if (m.posterUrl && !m.posterUrl.includes('undefined')) score += 10
  if (m.thumbUrl && !m.thumbUrl.includes('undefined')) score += 4
  if (m.originName && m.originName.trim()) score += 3
  if (m.year && m.year > 1900) score += 2
  if (m.episodeCurrent && m.episodeCurrent.trim() && !/trailer|sắp chiếu/i.test(m.episodeCurrent)) score += 4
  return score
}

/**
 * Returns true if a movie appears to be unreleased / future-only with no playable episodes.
 */
export function isUnreleasedMovie(m: MovieItem): boolean {
  const currentYear = new Date().getFullYear()
  const ep = (m.episodeCurrent || '').trim()
  if (/trailer|sắp chiếu|sap chieu|upcoming/i.test(ep)) return true
  if (m.year && m.year > currentYear && !/full|tập\s*\d+|hoàn tất/i.test(ep)) return true
  return false
}

/**
 * Deduplicate movies by (originName + year), (name + year), or (source + slug).
 * Keeps the highest-quality entry (with poster, metadata, and preferred source).
 */
export function dedupeMovies(items: MovieItem[]): MovieItem[] {
  const byKey = new Map<string, MovieItem>()
  const order: string[] = []

  for (const m of items) {
    const nameKey = normalizeCompactKey(m.name || '')
    if (!nameKey) continue
    const originKey = normalizeCompactKey(m.originName || '')
    const yearPart = m.year ? String(m.year) : ''

    // Primary canonical key: prefer originName+year if available, else name+year
    const primaryKey = originKey
      ? `o:${originKey}:${yearPart}`
      : `n:${nameKey}:${yearPart}`
    const fallbackKey = `n:${nameKey}:${yearPart}`

    const existingKey = byKey.has(primaryKey)
      ? primaryKey
      : byKey.has(fallbackKey)
        ? fallbackKey
        : null

    if (!existingKey) {
      byKey.set(primaryKey, m)
      if (fallbackKey !== primaryKey) {
        // Also index by Vietnamese name+year so different sources with/without originName merge
        byKey.set(fallbackKey, m)
      }
      order.push(primaryKey)
    } else {
      const prev = byKey.get(existingKey)!
      if (scoreMovie(m) > scoreMovie(prev)) {
        byKey.set(existingKey, m)
        byKey.set(primaryKey, m)
        byKey.set(fallbackKey, m)
      }
    }
  }

  const seenObj = new Set<MovieItem>()
  const result: MovieItem[] = []
  for (const k of order) {
    const item = byKey.get(k)
    if (item && !seenObj.has(item)) {
      seenObj.add(item)
      result.push(item)
    }
  }
  return result
}

/**
 * Update document title and standard/OG meta tags on the client side.
 */
export function updatePageMeta(opts: {
  title: string
  description?: string
  image?: string
  url?: string
}) {
  document.title = opts.title

  const setMeta = (selector: string, attrName: 'name' | 'property', key: string, content: string) => {
    if (!content) return
    let el = document.querySelector<HTMLMetaElement>(selector)
    if (!el) {
      el = document.createElement('meta')
      el.setAttribute(attrName, key)
      document.head.appendChild(el)
    }
    el.setAttribute('content', content)
  }

  const desc =
    opts.description ||
    'LumiPlay — Xem phim lẻ, phim bộ, hoạt hình & anime Vietsub, Thuyết minh chất lượng cao đa nguồn miễn phí.'
  setMeta('meta[name="description"]', 'name', 'description', desc)
  setMeta('meta[property="og:title"]', 'property', 'og:title', opts.title)
  setMeta('meta[property="og:description"]', 'property', 'og:description', desc)
  setMeta('meta[property="og:type"]', 'property', 'og:type', 'website')
  if (opts.image) {
    setMeta('meta[property="og:image"]', 'property', 'og:image', opts.image)
  }
  if (opts.url) {
    setMeta('meta[property="og:url"]', 'property', 'og:url', opts.url)
  }
}
