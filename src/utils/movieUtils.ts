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
  vsmov: 7,
  phimapi: 6,
  rophim: 5,
  nguonc: 4,
  motphim: 3,
  cobephim: 2,
  mephim: 1,
}

export function formatEpisodeBadge(raw: unknown): string {
  const s = String(raw || '').trim()
  if (!s) return ''
  if (/^(?:tập|tap|hoàn|hoan|full|sắp|sap)/i.test(s)) return s
  if (/^\d+/.test(s)) return `Tập ${s}`
  return s
}

function scoreMovie(m: MovieItem): number {
  let score = SOURCE_PRIORITY[m.source] || 0
  const hasLivePoster =
    Boolean(m.posterUrl) &&
    !m.posterUrl.includes('undefined') &&
    !m.posterUrl.includes('cdn.phimsrv.com')
  if (hasLivePoster) {
    score += 14
    // Prefer ultra-reliable image CDNs (TMDB, PhimImg, ClubC, NguonC) over vsmov storage during upstream outages
    if (/phimimg\.com|tmdb\.org|clubc\.org|nguonc\.com/i.test(m.posterUrl)) {
      score += 5
    }
  }
  if (m.thumbUrl && !m.thumbUrl.includes('undefined') && !m.thumbUrl.includes('cdn.phimsrv.com')) score += 4
  if (m.originName && m.originName.trim()) score += 3
  if (m.year && m.year > 1900) score += 2
  if (m.episodeCurrent && m.episodeCurrent.trim() && !/trailer|sắp chiếu/i.test(m.episodeCurrent)) score += 4
  return score
}

/**
 * Returns true if a movie appears to be upcoming / trailer-only / not yet theatrically released.
 * Per user preference, upcoming movies are STILL displayed with a clear "Sắp chiếu / Trailer" badge,
 * and blocked from false cross-source stream matching.
 */
export function isUpcomingOrTrailer(m: {
  name?: string
  originName?: string
  year?: number
  episodeCurrent?: string
  quality?: string
}): boolean {
  const currentYear = new Date().getFullYear()
  const ep = (m.episodeCurrent || '').trim()
  const qual = (m.quality || '').trim()
  const combinedTitle = normalizeVi(`${m.name || ''} ${m.originName || ''}`)
  if (/trailer|sắp chiếu|sap chieu|upcoming|teaser|preview|^tập\s*0$/i.test(ep)) return true
  if (/trailer|sắp chiếu|sap chieu|upcoming/i.test(qual)) return true
  // Known major upcoming theatrical titles often uploaded as fake placeholders on pirate sites
  if (
    /\bavengers\b.*\b(?:doomsday|ngay tan the|secret wars)\b/.test(combinedTitle) ||
    /\b(?:spider man|nguoi nhen)\b.*\b(?:brand new day|khoi dau moi|beyond the spider verse)\b/.test(combinedTitle)
  ) {
    return true
  }
  if (m.year && m.year > currentYear && !/full|tập\s*[1-9]\d*|hoàn tất/i.test(ep)) return true
  return false
}

export const isUnreleasedMovie = isUpcomingOrTrailer

function extractExplicitPart(raw: string): string {
  const norm = normalizeVi(raw)
  const m =
    norm.match(/\b(?:phan|mua|season|part|ss)\s*(\d{1,2})\b/) ||
    norm.match(/\b(ii|iii|iv|v|vi|vii|viii)\b/)
  if (m) {
    const mapRoman: Record<string, string> = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8' }
    return mapRoman[m[1]] || String(Number(m[1]))
  }
  return ''
}

export function cleanIdentityTitle(raw: string): string {
  if (!raw) return ''
  return normalizeVi(
    raw
      .replace(/^(?:xem\s+phim|phim)\s+/i, '')
      .replace(/\(\s*(?:19|20)\d{2}\s*\)/g, ' ')
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(
        /\b(?:full|hd|fhd|4k|cam|hdcam|sd|vietsub|thuyet minh|long tieng|phu de|tap\s*\d+|hoan tat|completed|ban dep|trailer|sap chieu)\b/gi,
        ' '
      )
  ).replace(/\s+/g, '')
}

export interface MovieIdentityInput {
  name?: string
  originName?: string
  slug?: string
  year?: number
  isSeries?: boolean
}

function extractTitleAliases(raw?: string): string[] {
  if (!raw) return []
  const out = new Set<string>()
  const add = (s: string) => {
    const c = cleanIdentityTitle(s)
    if (c.length >= 3) out.add(c)
  }
  add(raw)
  // Extract main title before parentheses and alternate title inside parentheses: "Kẻ Phản Bội Thân Mật (Nghi Phạm Cận Kề)"
  const parenMatch = raw.match(/^([^(]+)\(([^)]+)\)/)
  if (parenMatch) {
    add(parenMatch[1])
    add(parenMatch[2])
  }
  // Extract parts split by " - " or " | "
  raw.split(/\s+[-–—|]\s+/).forEach((part) => {
    if (part.trim().length >= 4) add(part)
  })
  return Array.from(out)
}

/**
 * Strict yet alias-aware cross-source movie identity verification.
 * Matches alternate titles in parentheses ("Kẻ Phản Bội Thân Mật (Nghi Phạm Cận Kề)" <-> "Nghi Phạm Cận Kề")
 * while STILL blocking unrelated movies (like Jumanji for Avengers) or wrong sequel/season/year.
 */
export function isStrictSameMovie(target: MovieIdentityInput, candidate: MovieIdentityInput): boolean {
  const curYear = new Date().getFullYear()
  const tYear = target.year && target.year >= 1900 && target.year <= curYear + 2 ? target.year : 0
  const cYear = candidate.year && candidate.year >= 1900 && candidate.year <= curYear + 2 ? candidate.year : 0
  if (tYear > 0 && cYear > 0 && Math.abs(tYear - cYear) > 1) {
    return false
  }

  if (
    target.isSeries !== undefined &&
    candidate.isSeries !== undefined &&
    target.isSeries !== candidate.isSeries
  ) {
    return false
  }

  const tPart = extractExplicitPart(`${target.name || ''} ${target.originName || ''}`)
  const cPart = extractExplicitPart(`${candidate.name || ''} ${candidate.originName || ''}`)
  if (tPart && cPart && tPart !== cPart) return false
  if ((tPart && Number(tPart) >= 2 && !cPart) || (cPart && Number(cPart) >= 2 && !tPart)) {
    const fullT = cleanIdentityTitle(target.name || '')
    const fullC = cleanIdentityTitle(candidate.name || '')
    if (!fullT || fullT !== fullC) return false
  }

  const tAliases = new Set([
    ...extractTitleAliases(target.name),
    ...extractTitleAliases(target.originName),
  ])
  const cAliases = new Set([
    ...extractTitleAliases(candidate.name),
    ...extractTitleAliases(candidate.originName),
  ])

  for (const ta of tAliases) {
    if (cAliases.has(ta)) return true
  }

  const tSlug = normalizeCompactKey((target.slug || '').replace(/-(?:19|20)\d{2}$/, ''))
  const cSlug = normalizeCompactKey((candidate.slug || '').replace(/-(?:19|20)\d{2}$/, ''))
  if (tSlug && cSlug && tSlug.length >= 5 && tSlug === cSlug) {
    // Allow matching slug unless both have completely disjoint titles
    if (tAliases.size > 0 && cAliases.size > 0) {
      const anyOverlap = Array.from(tAliases).some((ta) =>
        Array.from(cAliases).some((ca) => ta.includes(ca) || ca.includes(ta))
      )
      if (!anyOverlap) return false
    }
    return true
  }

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
