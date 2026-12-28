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

function cleanTitleForDedupe(s: string): string {
  return normalizeVi(
    s
      .replace(/\(\s*(?:19|20)\d{2}\s*\)/g, ' ')
      .replace(/\b(?:full|hd|4k|cam|vietsub|thuyet minh|long tieng|phien ban dac biet|special edition|extended|director s cut)\b/gi, ' ')
  ).replace(/\s+/g, '')
}

/**
 * Deduplicate movies strongly across sources so the same movie (e.g. Full vs HD, or with/without year)
 * only appears ONCE, keeping the highest-quality entry (valid poster, metadata, and preferred source).
 */
export function dedupeMovies(items: MovieItem[]): MovieItem[] {
  const byKey = new Map<string, MovieItem>()
  const order: string[] = []

  for (const m of items) {
    const nameKey = cleanTitleForDedupe(m.name || '')
    if (!nameKey) continue
    const originKey = cleanTitleForDedupe(m.originName || '')
    const slugKey = normalizeCompactKey((m.slug || '').replace(/-(?:19|20)\d{2}$/, ''))

    const keys = [
      originKey ? `o:${originKey}` : '',
      `n:${nameKey}`,
      slugKey ? `s:${slugKey}` : '',
    ].filter(Boolean)

    const existingKey = keys.find((k) => byKey.has(k)) || null

    if (!existingKey) {
      const canonical = keys[0]
      for (const k of keys) byKey.set(k, m)
      order.push(canonical)
    } else {
      const prev = byKey.get(existingKey)!
      if (scoreMovie(m) > scoreMovie(prev)) {
        for (const k of keys) byKey.set(k, m)
        byKey.set(existingKey, m)
      } else {
        for (const k of keys) {
          if (!byKey.has(k)) byKey.set(k, prev)
        }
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
