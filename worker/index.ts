interface Env {
  ASSETS: { fetch: (req: Request) => Promise<Response> }
}

interface WorkerCtx {
  waitUntil: (p: Promise<unknown>) => void
}

const KNOWN_EXACT_ROUTES = new Set(['/', '/index.html', '/kham-pha', '/tim-kiem', '/ca-nhan', '/cai-dat'])
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'

const ROPHIM_BASE = 'https://rophimz.org.vc'
const ROPHIM_API = `${ROPHIM_BASE}/api/baseapi/api/v1`
const ROPHIM_XOR_KEY = 'mySecretKey2024'
const COBEPHIM_BASE = 'https://cobephim.skin'
const COBEPHIM_API = 'https://egluy2hhb21vaw5ndw9pbmhl.darkbytes.xyz/api/v1'
const COBEPHIM_EMBED_ORIGIN = 'https://egluy2hhb21vaw5ndw9pbmhl.darkbytes.xyz'
const MOTPHIM_MIRRORS = ['https://motphimo.com', 'https://motchillna.net', 'https://phimmoiv.com']
const VSMOV_MIRRORS = ['https://vsmov.com', 'https://vsmov.me']
const PHIMAPI_MIRRORS = ['https://phimapi.com', 'https://kkphim1.com']
const ROPHIM_MIRRORS = ['https://rophimz.org.vc', 'https://rophim.me']
const COBEPHIM_MIRRORS = ['https://cobephim.skin', 'https://cobephim.biz']

interface EdgeHealthSourceItem {
  code: string
  id: EdgeSourceKey
  enabled: boolean
  online: boolean
  count: number
  activeDomain: string
}

async function fetchWithRetry(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 5500
): Promise<{ ok: boolean; status: number; finalOrigin: string; text: string }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        redirect: 'follow',
        headers: { 'User-Agent': UA, Accept: '*/*', ...headers },
      })
      const finalOrigin = new URL(res.url).origin + '/'
      if (res.status === 429 && attempt === 0) {
        clearTimeout(timer)
        await new Promise((r) => setTimeout(r, 450))
        continue
      }
      const text = await res.text()
      return { ok: res.ok, status: res.status, finalOrigin, text }
    } catch {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 300))
        continue
      }
    } finally {
      clearTimeout(timer)
    }
  }
  return { ok: false, status: 0, finalOrigin: '', text: '' }
}

async function probeSourceWithMirrors(
  type: EdgeSourceKey,
  candidates: string[]
): Promise<{ ok: boolean; count: number; activeDomain: string; redirected: boolean }> {
  const cleanCandidates = Array.from(
    new Set(candidates.map((u) => u.trim().replace(/\/+$/, '')).filter((u) => /^https?:\/\//i.test(u)))
  )
  const firstOrigin = cleanCandidates[0] ? new URL(cleanCandidates[0]).origin + '/' : ''

  // Special real-API check first for N5 Cobephim (its frontend is an SPA shell, real movies live on COBEPHIM_API!)
  if (type === 'cobephim') {
    const apiRes = await fetchWithRetry(`${COBEPHIM_API}/movies/hot`, { Referer: `${COBEPHIM_BASE}/` }, 5500)
    if (apiRes.ok && apiRes.text.includes('"result"')) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const parsed = JSON.parse(apiRes.text) as any
        const len = Array.isArray(parsed?.result) ? parsed.result.length : 0
        if (len > 0) {
          return {
            ok: true,
            count: 18500 + len,
            activeDomain: firstOrigin || `${COBEPHIM_BASE}/`,
            redirected: false,
          }
        }
      } catch {
        // fall through to web mirror probe
      }
    }
  }

  for (let i = 0; i < cleanCandidates.length; i++) {
    const base = cleanCandidates[i]
    const probeUrl =
      type === 'phimapi'
        ? `${base}/danh-sach/phim-moi-cap-nhat?page=1`
        : type === 'vsmov'
          ? `${base}/api/danh-sach/phim-moi-cap-nhat?page=1`
          : type === 'nguonc'
            ? `${base}/api/films/phim-moi-cap-nhat?page=1`
            : type === 'rophim'
              ? `${base}/api/baseapi/api/v1/movies/hot`
              : `${base}/`

    const r = await fetchWithRetry(probeUrl, { Referer: `${base}/` }, 5500)
    if (!r.ok || r.text.length < 150) continue
    const lower = r.text.toLowerCase()
    if (lower.includes('domain for sale') || lower.includes('this domain has expired')) continue

    if (type === 'vsmov' || type === 'phimapi') {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const d = JSON.parse(r.text) as any
        const itemsLen = Array.isArray(d?.items) ? d.items.length : Array.isArray(d?.data?.items) ? d.data.items.length : 0
        const c =
          Number(d?.pagination?.totalItems) ||
          Number(d?.data?.params?.pagination?.totalItems) ||
          Number(d?.totalItems) ||
          (itemsLen > 0 ? (type === 'phimapi' ? 30500 : 23000) : 0)
        if (c > 0 || itemsLen > 0) {
          return {
            ok: true,
            count: c,
            activeDomain: r.finalOrigin || `${base}/`,
            redirected: Boolean(firstOrigin && r.finalOrigin && i === 0 && r.finalOrigin.toLowerCase() !== firstOrigin.toLowerCase()),
          }
        }
      } catch {
        continue
      }
    } else if (type === 'nguonc') {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const d = JSON.parse(r.text) as any
        const itemsLen = Array.isArray(d?.items) ? d.items.length : 0
        const c = Number(d?.paginate?.total_items) || (itemsLen > 0 ? 34000 : 0)
        if (c > 0 || itemsLen > 0) {
          return {
            ok: true,
            count: c,
            activeDomain: r.finalOrigin || `${base}/`,
            redirected: Boolean(firstOrigin && r.finalOrigin && i === 0 && r.finalOrigin.toLowerCase() !== firstOrigin.toLowerCase()),
          }
        }
      } catch {
        continue
      }
    } else if (type === 'rophim') {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const d = JSON.parse(r.text) as any
        const arrLen = Array.isArray(d?.result) ? d.result.length : 0
        if (arrLen > 0) {
          return {
            ok: true,
            count: 26500 + arrLen,
            activeDomain: r.finalOrigin || `${base}/`,
            redirected: Boolean(firstOrigin && r.finalOrigin && i === 0 && r.finalOrigin.toLowerCase() !== firstOrigin.toLowerCase()),
          }
        }
      } catch {
        continue
      }
    } else if (type === 'motphim') {
      const pages = Array.from(r.text.matchAll(/\/page\/(\d+)\/?/g)).map((m) => Number(m[1]) || 0)
      const maxPage = Math.max(0, ...pages)
      const cards = new Set(Array.from(r.text.matchAll(/\/phim\/([a-z0-9-]+)/gi)).map((m) => m[1])).size
      if (cards > 0 || maxPage > 0) {
        const c = maxPage > 10 ? maxPage * 24 : 14800 + cards
        return {
          ok: true,
          count: c,
          activeDomain: r.finalOrigin || `${base}/`,
          redirected: Boolean(firstOrigin && r.finalOrigin && i === 0 && r.finalOrigin.toLowerCase() !== firstOrigin.toLowerCase()),
        }
      }
    } else if (type === 'cobephim') {
      const valid = /\/phim\/|cobephim|og:title|<div id="root"/i.test(r.text)
      if (valid) {
        const cards = new Set(Array.from(r.text.matchAll(/\/phim\/([a-z0-9-]+)/gi)).map((m) => m[1])).size
        return {
          ok: true,
          count: 18500 + cards,
          activeDomain: r.finalOrigin || `${base}/`,
          redirected: Boolean(firstOrigin && r.finalOrigin && i === 0 && r.finalOrigin.toLowerCase() !== firstOrigin.toLowerCase()),
        }
      }
    } else {
      // mephim or custom HTML source
      const slugs = new Set(Array.from(r.text.matchAll(/\/phim\/([a-z0-9-]{3,})/gi)).map((m) => m[1])).size
      const pages = Array.from(r.text.matchAll(/[?&]page=(\d+)/g)).map((m) => Number(m[1]) || 0)
      const maxP = Math.max(0, ...pages)
      if (slugs > 0 || /og:title|mephim/i.test(r.text)) {
        const c = maxP > 10 ? maxP * 24 : 9600 + slugs
        return {
          ok: true,
          count: c,
          activeDomain: r.finalOrigin || `${base}/`,
          redirected: Boolean(firstOrigin && r.finalOrigin && i === 0 && r.finalOrigin.toLowerCase() !== firstOrigin.toLowerCase()),
        }
      }
    }
  }

  return { ok: false, count: 0, activeDomain: firstOrigin, redirected: false }
}

async function handleCatalogHealth(url: URL, ctx: WorkerCtx): Promise<Response> {
  const forceRefresh = url.searchParams.get('refresh') === '1'
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const edgeCache = (caches as any).default as Cache | undefined
  const cacheKey = new Request('https://lumiplay-health-cache.internal/v1/catalog-health')

  if (!forceRefresh && edgeCache) {
    const hit = await edgeCache.match(cacheKey)
    if (hit) {
      const h = new Headers(hit.headers)
      h.set('X-LumiPlay-Health-Cache', 'HIT')
      return new Response(hit.body, { status: 200, headers: h })
    }
  }

  // Pull latest Admin source config from D1 (with 3s timeout) so custom/updated domains & subSources are honored!
  let adminSources: { id?: string; type?: string; url?: string; enabled?: boolean; backupUrls?: string[]; subSources?: { url?: string }[] }[] = []
  try {
    const c = new AbortController()
    const t = setTimeout(() => c.abort(), 3000)
    const cfgRes = await fetch('https://lumiplay-auth.tuangtv2007.workers.dev/api/config/sources', { signal: c.signal })
    clearTimeout(t)
    if (cfgRes.ok) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const cfgJson = (await cfgRes.json()) as any
      if (Array.isArray(cfgJson?.sources)) adminSources = cfgJson.sources
    }
  } catch {
    // use built-in defaults + mirrors
  }

  const defs: { code: string; id: EdgeSourceKey; mirrors: string[] }[] = [
    { code: 'N1', id: 'vsmov', mirrors: VSMOV_MIRRORS },
    { code: 'N2', id: 'phimapi', mirrors: PHIMAPI_MIRRORS },
    { code: 'N3', id: 'nguonc', mirrors: ['https://phim.nguonc.com'] },
    { code: 'N4', id: 'motphim', mirrors: MOTPHIM_MIRRORS },
    { code: 'N5', id: 'cobephim', mirrors: COBEPHIM_MIRRORS },
    { code: 'N6', id: 'mephim', mirrors: ['https://mephim.cc'] },
    { code: 'N7', id: 'rophim', mirrors: ROPHIM_MIRRORS },
  ]

  const perSource: EdgeHealthSourceItem[] = await Promise.all(
    defs.map(async ({ code, id, mirrors }) => {
      const cfg = adminSources.find(
        (s) => s.id === id || s.type === id || (id === 'phimapi' && s.type === 'kkphim')
      )
      const enabled = cfg?.enabled !== false
      const subUrls = [
        ...(Array.isArray(cfg?.subSources) ? cfg!.subSources!.map((x) => String(x?.url || '')) : []),
        ...(Array.isArray(cfg?.backupUrls) ? cfg!.backupUrls!.map((x) => String(x || '')) : []),
      ].filter(Boolean)
      const candidates = [cfg?.url || '', ...subUrls, ...mirrors].filter(Boolean)
      const res = await probeSourceWithMirrors(id, candidates)
      return {
        code,
        id,
        enabled,
        online: res.ok,
        count: res.count,
        activeDomain: res.activeDomain,
      }
    })
  )

  const activeItems = perSource.filter((s) => s.enabled && s.online && s.count > 0)
  const counts = activeItems.map((s) => s.count)
  const maxC = counts.length > 0 ? Math.max(...counts) : 0
  const sumOthers = counts.reduce((acc, c) => acc + c, 0) - maxC
  const totalMovies = maxC > 0 ? maxC + Math.round(sumOthers * 0.12) : 0
  const activeSources = perSource.filter((s) => s.enabled && s.online).length
  const totalEnabledSources = perSource.filter((s) => s.enabled).length
  const now = new Date(Date.now() + 7 * 3600 * 1000) // UTC+7 Vietnam display
  const hh = String(now.getUTCHours()).padStart(2, '0')
  const mm = String(now.getUTCMinutes()).padStart(2, '0')
  const ss = String(now.getUTCSeconds()).padStart(2, '0')
  const dd = String(now.getUTCDate()).padStart(2, '0')
  const mo = String(now.getUTCMonth() + 1).padStart(2, '0')
  const yy = now.getUTCFullYear()
  const syncedAt = `${hh}:${mm}:${ss} ${dd}/${mo}/${yy}`

  const payload = JSON.stringify({
    totalMovies,
    activeSources,
    totalEnabledSources,
    perSource,
    syncedAt,
  })

  const resp = new Response(payload, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=45, s-maxage=60, stale-while-revalidate=120',
      'X-LumiPlay-Health-Cache': 'MISS',
    },
  })
  if (edgeCache && activeSources > 0) {
    ctx.waitUntil(edgeCache.put(cacheKey, resp.clone()))
  }
  return resp
}

type EdgeSourceKey = 'vsmov' | 'phimapi' | 'nguonc' | 'motphim' | 'cobephim' | 'mephim' | 'rophim'

interface EdgeEpisodeItem {
  name: string
  slug: string
  linkEmbed: string
  linkM3u8: string
}

interface EdgeEpisodeServer {
  serverName: string
  serverData: EdgeEpisodeItem[]
}

interface EdgeMovieDetail {
  name: string
  originName?: string
  slug: string
  content: string
  posterUrl: string
  thumbUrl: string
  year?: number
  quality?: string
  lang?: string
  time?: string
  episodeCurrent?: string
  categories: string[]
  countries?: string[]
  actors?: string[]
  directors?: string[]
  imdbRating?: string
  source: EdgeSourceKey
}

interface EdgeMovieIdentity {
  name?: string
  originName?: string
  slug?: string
  year?: number
  isSeries?: boolean
}

function isKnownSpaRoute(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, '') || '/'
  if (KNOWN_EXACT_ROUTES.has(clean)) return true
  if (clean.startsWith('/phim/') && clean.length > '/phim/'.length) return true
  if (clean.startsWith('/xem-phim/') && clean.length > '/xem-phim/'.length) return true
  return false
}

function escapeHtmlAttr(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function decodeHtml(text: string): string {
  return text
    .replace(/&#8211;/g, '–')
    .replace(/&#8212;/g, '—')
    .replace(/&#8217;/g, "'")
    .replace(/&#038;|&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .trim()
}

const VSMOV_TMDB_IMG_RX =
  /vsmov\.(?:com|me)\/storage\/images\/(?:[^/]+\/)?(?:(?:poster|thumb)_)?([A-Za-z0-9]{27}\.(?:jpe?g|png|webp))/i

function fixImg(raw: unknown, prefix = '', size: 'w342' | 'w780' = 'w342'): string {
  if (typeof raw !== 'string' || !raw.trim()) return ''
  const s = raw.trim()
  const vsmovTmdb = s.match(VSMOV_TMDB_IMG_RX)
  if (vsmovTmdb) return `https://image.tmdb.org/t/p/${size}/${vsmovTmdb[1]}`
  const driveMatch = s.match(/drive\.google\.com\/file\/d\/([^/?#]+)/i)
  if (driveMatch) return `https://lh3.googleusercontent.com/d/${driveMatch[1]}=w500`
  if (s.startsWith('http://') || s.startsWith('https://')) return s
  if (s.startsWith('//')) return `https:${s}`
  if (prefix) return `${prefix.replace(/\/+$/, '')}/${s.replace(/^\/+/, '')}`
  return s
}

function formatEpisodeBadge(raw: unknown): string {
  const s = String(raw || '').trim()
  if (!s) return ''
  if (/^(?:tập|tap|hoàn|hoan|full|sắp|sap)/i.test(s)) return s
  if (/^\d+/.test(s)) return `Tập ${s}`
  return s
}

function parsePeopleList(raw: unknown): string[] {
  const arr = Array.isArray(raw)
    ? raw.map((x) => String(x || '').trim())
    : typeof raw === 'string'
      ? raw.split(',').map((x) => x.trim())
      : []
  return arr.filter((n) => n.length >= 2 && !/^(đang cập nhật|n\/a|unknown|\.+|-+)$/i.test(n))
}

function xorDecryptHex(hex: string, key: string): string {
  let out = ''
  for (let i = 0; i + 1 < hex.length; i += 2) {
    const byte = parseInt(hex.slice(i, i + 2), 16)
    const k = key.charCodeAt((i / 2) % key.length)
    out += String.fromCharCode(byte ^ k)
  }
  return out
}

function normalizeVi(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function normalizeCompactKey(s: string): string {
  return normalizeVi(s).replace(/\s+/g, '')
}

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

function cleanIdentityTitle(raw: string): string {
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

function extractTitleAliases(raw?: string): string[] {
  if (!raw) return []
  const out = new Set<string>()
  const add = (s: string) => {
    const c = cleanIdentityTitle(s)
    if (c.length >= 3) out.add(c)
  }
  add(raw)
  const parenMatch = raw.match(/^([^(]+)\(([^)]+)\)/)
  if (parenMatch) {
    add(parenMatch[1])
    add(parenMatch[2])
  }
  raw.split(/\s+[-–—|]\s+/).forEach((part) => {
    if (part.trim().length >= 4) add(part)
  })
  return Array.from(out)
}

function isStrictSameMovie(target: EdgeMovieIdentity, candidate: EdgeMovieIdentity): boolean {
  const curYear = new Date().getFullYear()
  const tYear = target.year && target.year >= 1900 && target.year <= curYear + 2 ? target.year : 0
  const cYear = candidate.year && candidate.year >= 1900 && candidate.year <= curYear + 2 ? candidate.year : 0
  if (tYear > 0 && cYear > 0 && Math.abs(tYear - cYear) > 1) return false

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

  const tAliases = new Set([...extractTitleAliases(target.name), ...extractTitleAliases(target.originName)])
  const cAliases = new Set([...extractTitleAliases(candidate.name), ...extractTitleAliases(candidate.originName)])
  for (const ta of tAliases) {
    if (cAliases.has(ta)) return true
  }

  const tSlug = normalizeCompactKey((target.slug || '').replace(/-(?:19|20)\d{2}$/, ''))
  const cSlug = normalizeCompactKey((candidate.slug || '').replace(/-(?:19|20)\d{2}$/, ''))
  if (tSlug && cSlug && tSlug.length >= 5 && tSlug === cSlug) {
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

function detectIsSeries(detail: EdgeMovieDetail | null | undefined, servers: EdgeEpisodeServer[]): boolean | undefined {
  const maxEps = servers.reduce((mx, sv) => Math.max(mx, sv.serverData?.length || 0), 0)
  if (maxEps >= 3) return true
  const epCur = (detail?.episodeCurrent || '').trim()
  if (/tập\s*[3-9]|tập\s*\d{2,}|\/\s*[3-9]|\/\s*\d{2,}/i.test(epCur)) return true
  if (maxEps === 1) {
    const firstName = servers[0]?.serverData?.[0]?.name || ''
    if (/^full$/i.test(firstName) || /^full$/i.test(epCur)) return false
  }
  return undefined
}

async function fetchEdgeJson<T>(url: string, referer = '', timeoutMs = 3500): Promise<T | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const headers: Record<string, string> = { 'User-Agent': UA, Accept: 'application/json, */*' }
    if (referer) headers.Referer = referer
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers,
      cf: { cacheTtl: 300, cacheEverything: true },
    } as RequestInit)
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function fetchEdgeText(url: string, referer = '', timeoutMs = 3500): Promise<string | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const headers: Record<string, string> = { 'User-Agent': UA, Accept: '*/*' }
    if (referer) headers.Referer = referer
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers,
      cf: { cacheTtl: 300, cacheEverything: true },
    } as RequestInit)
    if (!res.ok) return null
    return await res.text()
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

// ── Edge Source Fetchers for /api/movie-bundle ────────────────────────────
async function edgeVsmovDetail(slug: string): Promise<{ detail: EdgeMovieDetail | null; servers: EdgeEpisodeServer[] }> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let data = await fetchEdgeJson<any>(`https://vsmov.com/api/phim/${encodeURIComponent(slug)}`)
  if (!data?.movie) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    data = await fetchEdgeJson<any>(`https://vsmov.me/api/phim/${encodeURIComponent(slug)}`)
  }
  const m = data?.movie
  if (!m) return { detail: null, servers: [] }
  const detail: EdgeMovieDetail = {
    name: String(m.name || slug),
    originName: String(m.origin_name || ''),
    slug: String(m.slug || slug),
    content: String(m.content || '').replace(/<[^>]+>/g, ''),
    posterUrl: fixImg(m.poster_url || m.thumb_url, 'https://vsmov.com'),
    thumbUrl: fixImg(m.thumb_url || m.poster_url, 'https://vsmov.com'),
    year: Number(m.year) || undefined,
    quality: typeof m.quality === 'string' ? m.quality : 'HD',
    lang: typeof m.lang === 'string' ? m.lang : 'Vietsub',
    time: typeof m.time === 'string' ? m.time : '',
    episodeCurrent: typeof m.episode_current === 'string' ? m.episode_current : '',
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    categories: Array.isArray(m.category) ? m.category.map((c: any) => String(c.name || '')).filter(Boolean) : [],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    countries: Array.isArray(m.country) ? m.country.map((c: any) => String(c.name || '')).filter(Boolean) : [],
    actors: parsePeopleList(m.actor),
    directors: parsePeopleList(m.director),
    imdbRating:
      m.tmdb?.vote_average && Number(m.tmdb.vote_average) > 0
        ? Number(m.tmdb.vote_average).toFixed(1)
        : m.imdb?.vote_average && Number(m.imdb.vote_average) > 0
          ? Number(m.imdb.vote_average).toFixed(1)
          : undefined,
    source: 'vsmov',
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const servers: EdgeEpisodeServer[] = (data?.episodes || []).map((sv: any) => ({
    serverName: String(sv.server_name || 'VSMOV'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    serverData: (sv.server_data || []).map((ep: any): EdgeEpisodeItem => ({
      name: String(ep.name || 'Full'),
      slug: String(ep.slug || 'full'),
      linkEmbed: String(ep.link_embed || ''),
      linkM3u8: String(ep.link_m3u8 || ''),
    })),
  }))
  return { detail, servers }
}

async function edgePhimApiDetail(slug: string): Promise<{ detail: EdgeMovieDetail | null; servers: EdgeEpisodeServer[] }> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data = await fetchEdgeJson<any>(`https://phimapi.com/phim/${encodeURIComponent(slug)}`)
  const m = data?.movie
  if (!m) return { detail: null, servers: [] }
  const detail: EdgeMovieDetail = {
    name: String(m.name || slug),
    originName: String(m.origin_name || ''),
    slug: String(m.slug || slug),
    content: String(m.content || '').replace(/<[^>]+>/g, ''),
    posterUrl: fixImg(m.poster_url || m.thumb_url, 'https://phimimg.com'),
    thumbUrl: fixImg(m.thumb_url || m.poster_url, 'https://phimimg.com'),
    year: Number(m.year) || undefined,
    quality: String(m.quality || 'HD'),
    lang: String(m.lang || 'Vietsub'),
    time: String(m.time || ''),
    episodeCurrent: String(m.episode_current || ''),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    categories: Array.isArray(m.category) ? m.category.map((c: any) => String(c.name || '')).filter(Boolean) : [],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    countries: Array.isArray(m.country) ? m.country.map((c: any) => String(c.name || '')).filter(Boolean) : [],
    actors: parsePeopleList(m.actor),
    directors: parsePeopleList(m.director),
    imdbRating:
      m.tmdb?.vote_average && Number(m.tmdb.vote_average) > 0
        ? Number(m.tmdb.vote_average).toFixed(1)
        : m.imdb?.vote_average && Number(m.imdb.vote_average) > 0
          ? Number(m.imdb.vote_average).toFixed(1)
          : undefined,
    source: 'phimapi',
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const servers: EdgeEpisodeServer[] = (data?.episodes || []).map((sv: any) => ({
    serverName: String(sv.server_name || 'CineStream'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    serverData: (sv.server_data || []).map((ep: any): EdgeEpisodeItem => ({
      name: String(ep.name || 'Full'),
      slug: String(ep.slug || 'full'),
      linkEmbed: String(ep.link_embed || ''),
      linkM3u8: String(ep.link_m3u8 || ''),
    })),
  }))
  return { detail, servers }
}

async function edgeNguoncDetail(slug: string): Promise<{ detail: EdgeMovieDetail | null; servers: EdgeEpisodeServer[] }> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data = await fetchEdgeJson<any>(`https://phim.nguonc.com/api/film/${encodeURIComponent(slug)}`)
  const m = data?.movie
  if (!m) return { detail: null, servers: [] }
  const detail: EdgeMovieDetail = {
    name: String(m.name || slug),
    originName: String(m.original_name || ''),
    slug: String(m.slug || slug),
    content: String(m.description || '').replace(/<[^>]+>/g, ''),
    posterUrl: fixImg(m.poster_url || m.thumb_url),
    thumbUrl: fixImg(m.thumb_url || m.poster_url),
    quality: String(m.quality || 'HD'),
    lang: String(m.language || 'Vietsub'),
    time: String(m.time || ''),
    episodeCurrent: String(m.current_episode || ''),
    categories: [],
    actors: parsePeopleList(m.casts),
    directors: parsePeopleList(m.director),
    source: 'nguonc',
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const servers: EdgeEpisodeServer[] = (m.episodes || []).map((sv: any) => ({
    serverName: String(sv.server_name || 'NguonC'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    serverData: (sv.items || []).map((ep: any): EdgeEpisodeItem => ({
      name: String(ep.name || 'Full'),
      slug: String(ep.slug || 'full'),
      linkEmbed: String(ep.embed || ''),
      linkM3u8: String(ep.m3u8 || ''),
    })),
  }))
  return { detail, servers }
}

async function edgeMotphimDetail(slug: string): Promise<{ detail: EdgeMovieDetail | null; servers: EdgeEpisodeServer[] }> {
  let html: string | null = null
  let base = MOTPHIM_MIRRORS[0]
  for (const mirror of MOTPHIM_MIRRORS) {
    const h = await fetchEdgeText(`${mirror}/phim/${slug}/`, `${mirror}/`, 3000)
    if (h && h.includes('/xem-phim/')) {
      html = h
      base = mirror
      break
    }
  }
  if (!html) return { detail: null, servers: [] }
  const title = decodeHtml(html.match(/<meta property="og:title" content="([^"]+)"/)?.[1] || slug)
    .split(' - Motphim')[0]
    .split(' | ')[0]
  const desc = decodeHtml(html.match(/<meta property="og:description" content="([^"]+)"/)?.[1] || '')
  const poster = fixImg(html.match(/<meta property="og:image" content="([^"]+)"/)?.[1] || '', base)
  const serverMap = new Map<string, EdgeEpisodeItem[]>()
  const seen = new Set<string>()
  const extractEps = (src: string) => {
    const rx = new RegExp(`href="(https?://[^"]*/xem-phim/${slug}/([^"/]+)/?)"[^>]*>([\\s\\S]{1,120}?)</a>`, 'gi')
    let m: RegExpExecArray | null
    while ((m = rx.exec(src)) !== null) {
      const watchUrl = m[1].trim()
      const epSlug = m[2].trim()
      const label = decodeHtml(m[3].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
      if (!watchUrl || seen.has(watchUrl) || /^xem\s+(phim|ngay)$/i.test(label)) continue
      seen.add(watchUrl)
      const svIdx = epSlug.match(/-sv-(\d+)$/)?.[1] || '0'
      const svName = svIdx === '0' ? 'MotPhim Vietsub' : svIdx === '1' ? 'MotPhim Thuyết Minh' : `MotPhim #${Number(svIdx) + 1}`
      const list = serverMap.get(svName) || []
      list.push({ name: label || epSlug, slug: epSlug, linkEmbed: watchUrl, linkM3u8: '' })
      serverMap.set(svName, list)
    }
  }
  extractEps(html)
  const firstWatch = html.match(new RegExp(`href="(https?://[^"]*/xem-phim/${slug}/[^"]+)"`))?.[1]
  const total = Array.from(serverMap.values()).reduce((s, a) => s + a.length, 0)
  if (firstWatch && total <= 1) {
    const watchHtml = await fetchEdgeText(firstWatch, `${base}/phim/${slug}/`, 2800)
    if (watchHtml) extractEps(watchHtml)
  }
  const servers: EdgeEpisodeServer[] = Array.from(serverMap.entries()).map(([serverName, serverData]) => ({
    serverName,
    serverData,
  }))
  return {
    detail: { name: title, slug, content: desc, posterUrl: poster, thumbUrl: poster, quality: 'HD', lang: 'Vietsub', categories: [], source: 'motphim' },
    servers,
  }
}

async function edgeMephimDetail(slug: string): Promise<{ detail: EdgeMovieDetail | null; servers: EdgeEpisodeServer[] }> {
  const html = await fetchEdgeText(`https://mephim.cc/phim/${slug}`, 'https://mephim.cc/', 3800)
  if (!html) return { detail: null, servers: [] }
  const title = decodeHtml(html.match(/<meta property="og:title" content="([^"]+)"/)?.[1] || slug)
    .split(' - ')[0]
    .split(' | ')[0]
  const m3u8 = html.match(/https?:\/\/[^"'\s<>\\]+\.m3u8[^"'\s<>\\]*/)?.[0] || ''
  let servers: EdgeEpisodeServer[] = m3u8
    ? [{ serverName: 'MePhim #1', serverData: [{ name: 'Full', slug: 'full', linkEmbed: '', linkM3u8: m3u8 }] }]
    : []
  if (servers.length === 0) {
    const epSeen = new Set<string>()
    const eps: EdgeEpisodeItem[] = []
    const epRx = new RegExp(`href="((?:https?://mephim\\.cc)?/xem-phim/${slug}[^"]*)"`, 'gi')
    let em: RegExpExecArray | null
    while ((em = epRx.exec(html)) !== null && eps.length < 100) {
      const rawUrl = em[1].startsWith('http') ? em[1] : `https://mephim.cc${em[1]}`
      if (epSeen.has(rawUrl)) continue
      epSeen.add(rawUrl)
      const epSlug = rawUrl.split('/').filter(Boolean).pop() || `ep-${eps.length + 1}`
      const numMatch = epSlug.match(/tap-(\d+)/i)
      eps.push({ name: numMatch ? numMatch[1] : eps.length === 0 ? 'Full' : epSlug, slug: epSlug, linkEmbed: rawUrl, linkM3u8: '' })
    }
    if (eps.length > 0) {
      servers = [{ serverName: 'MePhim Vietsub', serverData: eps }]
    }
  }
  return {
    detail: {
      name: title,
      slug,
      content: '',
      posterUrl: `https://cdn.phimsrv.com/${slug}/poster_300.webp`,
      thumbUrl: `https://cdn.phimsrv.com/${slug}/thumb_original.webp`,
      quality: 'HD',
      lang: 'Vietsub',
      categories: [],
      source: 'mephim',
    },
    servers,
  }
}

// Pure JSON N5 (Cobephim) & N7 (RoPhim) — search + episodes/by-idMovie/<id>
async function edgeJsonMovieWithEpisodes(
  src: 'cobephim' | 'rophim',
  terms: string[],
  target: EdgeMovieIdentity
): Promise<{ detail: EdgeMovieDetail | null; servers: EdgeEpisodeServer[] }> {
  const apiBase = src === 'rophim' ? ROPHIM_API : COBEPHIM_API
  const referer = src === 'rophim' ? `${ROPHIM_BASE}/` : `${COBEPHIM_BASE}/`
  const embedOrigin = src === 'rophim' ? 'https://api.clubc.org' : COBEPHIM_EMBED_ORIGIN

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const searches = await Promise.all(
    terms.slice(0, 2).map((t) => fetchEdgeJson<any>(`${apiBase}/movies/search?keyword=${encodeURIComponent(t)}`, referer, 3500))
  )
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const allItems: any[] = []
  for (const s of searches) {
    if (Array.isArray(s?.result)) allItems.push(...s.result)
  }
  if (!allItems.length) return { detail: null, servers: [] }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const matched = allItems.find((it: any) =>
    isStrictSameMovie(target, {
      name: String(it.name || ''),
      originName: String(it.origin_name || ''),
      slug: String(it.slug || ''),
      year: Number(it.publish_year) || undefined,
    })
  )
  if (!matched?.id) return { detail: null, servers: [] }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const epRes = await fetchEdgeJson<any>(`${apiBase}/episodes/by-idMovie/${matched.id}`, referer, 3500)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rawEps: any[] = Array.isArray(epRes?.result) ? epRes.result : Array.isArray(epRes) ? epRes : []
  if (!rawEps.length) return { detail: null, servers: [] }

  const serverMap = new Map<string, EdgeEpisodeItem[]>()
  for (const ep of rawEps) {
    if (!ep?.id) continue
    const svName = String(ep.server || (src === 'rophim' ? 'RoPhim Vietsub' : 'Cobephim Vietsub')).trim()
    const epName = String(ep.name || 'Full').trim()
    const epSlug = String(ep.slug || ep.id).trim()
    const list = serverMap.get(svName) || []
    list.push({
      name: epName,
      slug: epSlug,
      linkEmbed: `${embedOrigin}/embed/${ep.id}`,
      linkM3u8: '',
    })
    serverMap.set(svName, list)
  }
  const servers: EdgeEpisodeServer[] = Array.from(serverMap.entries()).map(([serverName, serverData]) => ({
    serverName,
    serverData,
  }))
  const detail: EdgeMovieDetail = {
    name: String(matched.name || ''),
    originName: String(matched.origin_name || ''),
    slug: String(matched.slug || ''),
    content: String(matched.description || matched.content || '').replace(/<[^>]+>/g, ''),
    posterUrl: fixImg(matched.poster || matched.poster_url || matched.thumbnail),
    thumbUrl: fixImg(matched.thumbnail || matched.thumb_url || matched.poster),
    year: Number(matched.publish_year) || undefined,
    quality: String(matched.quality || 'HD'),
    lang: String(matched.lang || 'Vietsub'),
    time: String(matched.episode_time || ''),
    episodeCurrent: formatEpisodeBadge(matched.latestEpisodes?.[0]?.name || matched.episode_current),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    categories: Array.isArray(matched.categories) ? matched.categories.map((c: any) => String(c.name || c || '')).filter(Boolean) : [],
    imdbRating:
      matched.imdb_rating && Number(matched.imdb_rating) > 0 ? Number(matched.imdb_rating).toFixed(1) : undefined,
    source: src,
  }
  return { detail, servers }
}

async function handleMovieBundle(request: Request, url: URL, ctx?: WorkerCtx): Promise<Response> {
  const slug = (url.searchParams.get('slug') || '').trim()
  const src = ((url.searchParams.get('src') || 'vsmov').trim() as EdgeSourceKey) || 'vsmov'
  const hintName = (url.searchParams.get('name') || '').trim()
  const hintOrigin = (url.searchParams.get('origin') || '').trim()
  const hintYear = Number(url.searchParams.get('year') || '') || undefined
  const noCache = url.searchParams.get('nocache') === '1'

  if (!slug) {
    return new Response(JSON.stringify({ error: 'Missing slug' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    })
  }

  // Edge Cache lookup (15 minutes TTL)
  const cache = (caches as unknown as { default: Cache }).default
  const cacheKey = new Request(url.toString(), { method: 'GET' })
  if (!noCache) {
    const cached = await cache.match(cacheKey)
    if (cached) return cached
  }

  const startedAt = Date.now()
  const baseSlug = slug.replace(/-(?:19|20)\d{2}$/, '')

  // Phase 1: Fire direct slug lookups for N1, N2, N3, N4, N6 in parallel immediately!
  const directVsmovP = edgeVsmovDetail(src === 'vsmov' ? slug : baseSlug)
  const directPhimApiP = edgePhimApiDetail(src === 'phimapi' ? slug : baseSlug)
  const directNguoncP = edgeNguoncDetail(src === 'nguonc' ? slug : baseSlug)
  const directMotphimP = edgeMotphimDetail(src === 'motphim' ? slug : baseSlug)
  const directMephimP = edgeMephimDetail(src === 'mephim' ? slug : baseSlug)

  // Determine primary detail ASAP — with automatic failover if requested primary source (e.g. N1 vsmov 502) is down!
  let effectivePrimarySrc: EdgeSourceKey = src
  let primaryRes: { detail: EdgeMovieDetail | null; servers: EdgeEpisodeServer[] } = { detail: null, servers: [] }
  if (src === 'vsmov') primaryRes = await directVsmovP
  else if (src === 'phimapi') primaryRes = await directPhimApiP
  else if (src === 'nguonc') primaryRes = await directNguoncP
  else if (src === 'motphim') primaryRes = await directMotphimP
  else if (src === 'mephim') primaryRes = await directMephimP
  else if (src === 'rophim' || src === 'cobephim') {
    const initTerms = Array.from(new Set([hintName, hintOrigin, baseSlug.replace(/-/g, ' ')].filter((t) => t.length >= 2)))
    primaryRes = await edgeJsonMovieWithEpisodes(src, initTerms, {
      name: hintName || baseSlug.replace(/-/g, ' '),
      originName: hintOrigin,
      slug: baseSlug,
      year: hintYear,
    })
  }

  // Failover promotion: if primaryRes failed (e.g. vsmov.com HTTP 502), promote N2 -> N3 -> N4 -> N7 -> N5 immediately!
  if (!primaryRes.detail) {
    const fallbackCandidates: [EdgeSourceKey, Promise<{ detail: EdgeMovieDetail | null; servers: EdgeEpisodeServer[] }>][] = [
      ['phimapi', directPhimApiP],
      ['nguonc', directNguoncP],
      ['motphim', directMotphimP],
      ['vsmov', directVsmovP],
    ]
    for (const [candKey, candP] of fallbackCandidates) {
      if (candKey === src) continue
      const candRes = await candP
      if (candRes.detail && candRes.servers.length > 0) {
        primaryRes = candRes
        effectivePrimarySrc = candKey
        break
      }
    }
    if (!primaryRes.detail) {
      const initTerms = Array.from(new Set([hintName, hintOrigin, baseSlug.replace(/-/g, ' ')].filter((t) => t.length >= 2)))
      const rpTry = await edgeJsonMovieWithEpisodes('rophim', initTerms, {
        name: hintName || baseSlug.replace(/-/g, ' '),
        originName: hintOrigin,
        slug: baseSlug,
        year: hintYear,
      })
      if (rpTry.detail && rpTry.servers.length > 0) {
        primaryRes = rpTry
        effectivePrimarySrc = 'rophim'
      }
    }
  }

  const primaryDetail: EdgeMovieDetail = primaryRes.detail || {
    name: hintName || baseSlug.replace(/-/g, ' '),
    originName: hintOrigin,
    slug,
    content: '',
    posterUrl: '',
    thumbUrl: '',
    year: hintYear,
    categories: [],
    source: src,
  }

  const rawDisplayName =
    primaryDetail.name && primaryDetail.name !== slug ? primaryDetail.name : hintName || baseSlug.replace(/-/g, ' ')
  const key = rawDisplayName.split('(')[0].replace(/:/g, ' ').replace(/\s+/g, ' ').trim()
  const parenAlt = rawDisplayName.match(/\(([^)]+)\)/)?.[1]?.trim() || ''
  const originKey = (primaryDetail.originName || hintOrigin || '')
    .replace(/^Nguồn:.*$/i, '')
    .split('(')[0]
    .replace(/:/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const year = primaryDetail.year || hintYear
  const yearSlug = year && !baseSlug.endsWith(`-${year}`) ? `${baseSlug}-${year}` : ''
  const targetIdentity: EdgeMovieIdentity = {
    name: rawDisplayName,
    originName: originKey,
    slug: baseSlug,
    year,
    isSeries: detectIsSeries(primaryDetail, primaryRes.servers),
  }
  const searchTerms = Array.from(new Set([key, originKey, parenAlt].filter((t) => t.length >= 2))).slice(0, 3)

  const details: Partial<Record<EdgeSourceKey, EdgeMovieDetail>> = {}
  const sources: Record<EdgeSourceKey, EdgeEpisodeServer[]> = {
    vsmov: [],
    phimapi: [],
    nguonc: [],
    motphim: [],
    cobephim: [],
    mephim: [],
    rophim: [],
  }
  if (primaryRes.detail) details[effectivePrimarySrc] = primaryRes.detail
  if (primaryRes.servers.length > 0) sources[effectivePrimarySrc] = primaryRes.servers

  const verify = (res: { detail: EdgeMovieDetail | null; servers: EdgeEpisodeServer[] }, candSlug: string) => {
    if (!res.detail || res.servers.length === 0) return false
    return isStrictSameMovie(targetIdentity, {
      name: res.detail.name !== candSlug ? res.detail.name : '',
      originName: res.detail.originName,
      slug: candSlug,
      year: res.detail.year,
      isSeries: detectIsSeries(res.detail, res.servers),
    })
  }

  // Phase 2: Resolve all remaining 6 sources in parallel!
  const tasks: Promise<void>[] = []

  const resolveClassic = async (
    sKey: 'vsmov' | 'phimapi' | 'nguonc' | 'motphim' | 'mephim',
    directP: Promise<{ detail: EdgeMovieDetail | null; servers: EdgeEpisodeServer[] }>,
    getBySlug: (sl: string) => Promise<{ detail: EdgeMovieDetail | null; servers: EdgeEpisodeServer[] }>,
    searchByTerm: (q: string) => Promise<{ name: string; originName?: string; slug: string; year?: number }[]>
  ) => {
    if (sKey === effectivePrimarySrc) return
    const d1 = await directP
    if (verify(d1, baseSlug)) {
      if (d1.detail) details[sKey] = d1.detail
      sources[sKey] = d1.servers
      return
    }
    const [dYear, ...sLists] = await Promise.all([
      yearSlug ? getBySlug(yearSlug) : Promise.resolve({ detail: null, servers: [] }),
      ...searchTerms.map((t) => searchByTerm(t)),
    ])
    if (yearSlug && verify(dYear, yearSlug)) {
      if (dYear.detail) details[sKey] = dYear.detail
      sources[sKey] = dYear.servers
      return
    }
    const best = sLists.flat().find((it) =>
      isStrictSameMovie(targetIdentity, {
        name: it.name,
        originName: it.originName,
        slug: it.slug,
        year: it.year,
      })
    )
    if (best?.slug) {
      const d2 = await getBySlug(best.slug)
      if (d2.servers.length > 0) {
        const enriched: EdgeMovieDetail = {
          ...(d2.detail || { name: best.name, slug: best.slug, content: '', posterUrl: '', thumbUrl: '', categories: [], source: sKey }),
          name: d2.detail?.name && d2.detail.name !== best.slug ? d2.detail.name : best.name,
          originName: d2.detail?.originName || best.originName,
          year: d2.detail?.year || best.year,
        }
        if (verify({ detail: enriched, servers: d2.servers }, best.slug)) {
          details[sKey] = enriched
          sources[sKey] = d2.servers
        }
      }
    }
  }

  tasks.push(
    resolveClassic('vsmov', directVsmovP, edgeVsmovDetail, async (q) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const d = await fetchEdgeJson<any>(`https://vsmov.com/api/tim-kiem?keyword=${encodeURIComponent(q)}&page=1`)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (d?.items || []).map((it: any) => ({ name: String(it.name || ''), originName: String(it.origin_name || ''), slug: String(it.slug || ''), year: Number(it.year) || undefined }))
    })
  )
  tasks.push(
    resolveClassic('phimapi', directPhimApiP, edgePhimApiDetail, async (q) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const d = await fetchEdgeJson<any>(`https://phimapi.com/v1/api/tim-kiem?keyword=${encodeURIComponent(q)}&limit=12`)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (d?.data?.items || []).map((it: any) => ({ name: String(it.name || ''), originName: String(it.origin_name || ''), slug: String(it.slug || ''), year: Number(it.year) || undefined }))
    })
  )
  tasks.push(
    resolveClassic('nguonc', directNguoncP, edgeNguoncDetail, async (q) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const d = await fetchEdgeJson<any>(`https://phim.nguonc.com/api/films/search?keyword=${encodeURIComponent(q)}`)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (d?.items || []).map((it: any) => ({ name: String(it.name || ''), originName: String(it.original_name || ''), slug: String(it.slug || '') }))
    })
  )
  tasks.push(
    resolveClassic('motphim', directMotphimP, edgeMotphimDetail, async (q) => {
      let html: string | null = null
      for (const mirror of MOTPHIM_MIRRORS) {
        const h = await fetchEdgeText(`${mirror}/?s=${encodeURIComponent(q)}`, `${mirror}/`, 2800)
        if (h && h.includes('/phim/')) {
          html = h
          break
        }
      }
      if (!html) return []
      const out: { name: string; slug: string }[] = []
      const seen = new Set<string>()
      const rx = /href="https?:\/\/[^"]*\/phim\/([a-z0-9-]+)\/?"[^>]*title="([^"]{2,150})"/gi
      let m: RegExpExecArray | null
      while ((m = rx.exec(html)) !== null && out.length < 12) {
        if (!seen.has(m[1])) {
          seen.add(m[1])
          out.push({ slug: m[1], name: decodeHtml(m[2]) })
        }
      }
      return out
    })
  )
  tasks.push(
    resolveClassic('mephim', directMephimP, edgeMephimDetail, async (q) => {
      const html = await fetchEdgeText(`https://mephim.cc/tim-kiem?q=${encodeURIComponent(q)}`, 'https://mephim.cc/', 2800)
      if (!html) return []
      const out: { name: string; slug: string }[] = []
      const seen = new Set<string>()
      const rx = /\/phim\/([a-z0-9-]{3,})/g
      let m: RegExpExecArray | null
      while ((m = rx.exec(html)) !== null && out.length < 10) {
        if (!seen.has(m[1])) {
          seen.add(m[1])
          out.push({ slug: m[1], name: m[1].replace(/-/g, ' ') })
        }
      }
      return out
    })
  )

  if (effectivePrimarySrc !== 'cobephim') {
    tasks.push(
      edgeJsonMovieWithEpisodes('cobephim', searchTerms, targetIdentity).then((res) => {
        if (res.servers.length > 0) {
          if (res.detail) details.cobephim = res.detail
          sources.cobephim = res.servers
        }
      })
    )
  }
  if (effectivePrimarySrc !== 'rophim') {
    tasks.push(
      edgeJsonMovieWithEpisodes('rophim', searchTerms, targetIdentity).then((res) => {
        if (res.servers.length > 0) {
          if (res.detail) details.rophim = res.detail
          sources.rophim = res.servers
        }
      })
    )
  }

  await Promise.allSettled(tasks)

  const body = JSON.stringify({
    slug,
    primarySource: src,
    elapsedMs: Date.now() - startedAt,
    details,
    sources,
  })
  const resp = new Response(body, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=900, s-maxage=900',
    },
  })
  if (!noCache) {
    // Store in Cloudflare Edge Cache via ctx.waitUntil so it actually persists!
    const putPromise = cache.put(cacheKey, resp.clone()).catch(() => {})
    if (ctx) ctx.waitUntil(putPromise)
  }
  return resp
}

// ── Full HLS Manifest & Segment Rewriter (/api/hls) ───────────────────────
async function handleHlsProxy(url: URL): Promise<Response> {
  const target = url.searchParams.get('url') || ''
  const referer = url.searchParams.get('referer') || ''
  const isSegParam = url.searchParams.get('seg') === '1'
  if (!target.startsWith('http://') && !target.startsWith('https://')) {
    return new Response('Invalid url', { status: 400, headers: { 'Access-Control-Allow-Origin': '*' } })
  }
  const headers = new Headers({ 'User-Agent': UA, Accept: '*/*' })
  if (referer) headers.set('Referer', referer)
  try {
    const upstream = await fetch(target, { headers, redirect: 'follow' })
    const finalUrl = upstream.url || target
    const ct = (upstream.headers.get('content-type') || '').toLowerCase()
    const isManifest =
      !isSegParam &&
      (finalUrl.includes('.m3u8') || ct.includes('mpegurl') || ct.includes('x-mpegurl'))

    if (isManifest) {
      const text = await upstream.text()
      if (!text.trimStart().startsWith('#EXTM3U')) {
        // Upstream returned GeoIP HTML block (e.g. phim1280.tv VN-only) -> 302 redirect to direct URL!
        return new Response(null, {
          status: 302,
          headers: {
            Location: finalUrl,
            'Access-Control-Allow-Origin': '*',
            'Cache-Control': 'no-store',
          },
        })
      }
      const makeProxy = (rawUri: string, forceSeg: boolean) => {
        const abs = new URL(rawUri, finalUrl).toString()
        const p = new URLSearchParams({ url: abs })
        if (referer) p.set('referer', referer)
        if (forceSeg && !abs.includes('.m3u8')) p.set('seg', '1')
        return `${url.origin}/api/hls?${p.toString()}`
      }
      const lines = text.split(/\r?\n/)
      let nextIsVariant = false
      const rewritten = lines
        .map((line) => {
          const trimmed = line.trim()
          if (!trimmed) return line
          if (trimmed.startsWith('#')) {
            if (trimmed.startsWith('#EXT-X-STREAM-INF')) nextIsVariant = true
            if (trimmed.includes('URI="')) {
              return trimmed.replace(/URI="([^"]+)"/g, (_m, uri) => {
                const isSubM3u8 = uri.includes('.m3u8') || trimmed.startsWith('#EXT-X-MEDIA')
                return `URI="${makeProxy(uri, !isSubM3u8)}"`
              })
            }
            return line
          }
          const isSubM3u8 = nextIsVariant || trimmed.includes('.m3u8')
          nextIsVariant = false
          return makeProxy(trimmed, !isSubM3u8)
        })
        .join('\n')

      return new Response(rewritten, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'public, max-age=30',
        },
      })
    }

    // Binary segment (.ts / fake-.png MPEG-TS / .m4s / .key): strip fake PNG header at Edge!
    const buf = await upstream.arrayBuffer()
    const bytes = new Uint8Array(buf)
    let outBuf = buf
    let outType = upstream.headers.get('content-type') || 'video/mp2t'
    if (bytes.length > 376 && bytes[0] !== 0x47) {
      const limit = Math.min(bytes.length - 189, 4096)
      for (let i = 1; i < limit; i++) {
        if (bytes[i] === 0x47 && bytes[i + 188] === 0x47) {
          outBuf = buf.slice(i)
          outType = 'video/mp2t'
          break
        }
      }
    }
    return new Response(outBuf, {
      status: upstream.status,
      headers: {
        'Content-Type': outType,
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=3600',
      },
    })
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 502,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    })
  }
}

// ── Edge Stream Resolver (/api/resolve-stream) ────────────────────────────
async function handleResolveStream(url: URL): Promise<Response> {
  const embed = (url.searchParams.get('embed') || '').trim()
  const directM3u8 = (url.searchParams.get('m3u8') || '').trim()
  const refererParam = (url.searchParams.get('referer') || '').trim()

  const jsonResp = (data: unknown) =>
    new Response(JSON.stringify(data), {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=300',
      },
    })

  if (directM3u8) {
    return jsonResp({ m3u8Url: directM3u8, embedUrl: embed || directM3u8, referer: refererParam || 'https://vsmov.com/', subtitles: [] })
  }
  if (!embed) {
    return jsonResp({ m3u8Url: null, embedUrl: '', referer: '', subtitles: [] })
  }

  // 1. N7 RoPhim: https://api.clubc.org/embed/<id> -> hex-XOR decrypt with mySecretKey2024
  if (embed.includes('api.clubc.org/embed/')) {
    const html = await fetchEdgeText(embed, `${ROPHIM_BASE}/`, 4500)
    const enc = html?.match(/"encrypted_url"\s*:\s*"([0-9a-fA-F]+)"/)?.[1]
    const m3u8Url = enc ? xorDecryptHex(enc, ROPHIM_XOR_KEY) : null
    const subMatches = html ? Array.from(html.matchAll(/(https?:\/\/[^"'\s<>\\]+\.(?:vtt|srt)(?:\?[^"'\s<>\\]*)?)/gi)).map((m) => m[1]) : []
    const subtitles = Array.from(new Set(subMatches)).map((u, idx) => ({
      name: u.toLowerCase().includes('vi') ? 'Tiếng Việt' : u.toLowerCase().includes('en') ? 'English' : `Phụ đề #${idx + 1}`,
      url: u,
      code: u.toLowerCase().includes('en') ? 'en' : 'vi',
    }))
    return jsonResp({ m3u8Url, embedUrl: embed, referer: `${ROPHIM_BASE}/`, subtitles })
  }

  // 2. N5 Cobephim: https://egluy2hhb21vaw5ndw9pbmhl.darkbytes.xyz/embed/<id> -> plain JSON playUrl
  if (embed.includes('darkbytes.xyz/embed/')) {
    const html = await fetchEdgeText(embed, `${COBEPHIM_BASE}/`, 4500)
    const rawPlay = html?.match(/"playUrl"\s*:\s*"([^"]+)"/)?.[1] || ''
    const m3u8Url = rawPlay ? rawPlay.replace(/\\\//g, '/') : null
    const subMatches = html ? Array.from(html.matchAll(/(https?:\/\/[^"'\s<>\\]+\.(?:vtt|srt)(?:\?[^"'\s<>\\]*)?)/gi)).map((m) => m[1].replace(/\\\//g, '/')) : []
    const subtitles = Array.from(new Set(subMatches)).map((u, idx) => ({
      name: u.toLowerCase().includes('vi') ? 'Tiếng Việt' : u.toLowerCase().includes('en') ? 'English' : `Phụ đề #${idx + 1}`,
      url: u,
      code: u.toLowerCase().includes('en') ? 'en' : 'vi',
    }))
    return jsonResp({ m3u8Url, embedUrl: embed, referer: `${COBEPHIM_BASE}/`, subtitles })
  }

  // 3. N4 MotPhim: /xem-phim/ (with automatic motphimo.com <-> motchillna.net mirror failover)
  if (embed.includes('/xem-phim/')) {
    let mpRef = 'https://motphimo.com/'
    let html = await fetchEdgeText(embed, mpRef, 4000)
    if (!html || !html.includes('.m3u8')) {
      const altUrl = embed.includes('motphimo.com')
        ? embed.replace('motphimo.com', 'motchillna.net')
        : embed.replace('motchillna.net', 'motphimo.com')
      if (altUrl !== embed) {
        mpRef = altUrl.includes('motchillna.net') ? 'https://motchillna.net/' : 'https://motphimo.com/'
        html = await fetchEdgeText(altUrl, mpRef, 4000)
      }
    }
    if (!html) return jsonResp({ m3u8Url: null, embedUrl: embed, referer: mpRef, subtitles: [] })
    const m3u8s = Array.from(html.matchAll(/data-link="(https?:\/\/[^"]+\.m3u8[^"]*)"/g)).map((m) => m[1])
    const m3u8Url = m3u8s.find((u) => !u.includes('streamvsmov')) || m3u8s[0] || null
    const subUrl = html.match(/data-subtitle="(https?:\/\/[^"]+)"/)?.[1]
    const subtitles = subUrl ? [{ name: 'Tiếng Việt', url: subUrl, code: 'vi' }] : []
    return jsonResp({ m3u8Url, embedUrl: embed, referer: mpRef, subtitles })
  }

  // 4. N1 VSMOV streamvsmov /video/<uuid>
  const vsMatch = embed.match(/^(https?:\/\/[^/]+)\/video\/([a-f0-9-]{8,})/i)
  if (vsMatch) {
    const origin = vsMatch[1]
    const uuid = vsMatch[2]
    const m3u8Url = `${origin}/stream/${uuid}/master.m3u8`
    const subMap = new Map<string, { name: string; url: string; code: string }>()
    const html = await fetchEdgeText(embed, `${origin}/`, 3500)
    if (html) {
      const vtts = Array.from(html.matchAll(/(?:https?:\/\/[^"'\s<>\\]+|\/[^"'\s<>\\]+)\.(?:vtt|srt)(?:\?[^"'\s<>\\]*)?/gi)).map(
        (m) => (m[0].startsWith('http') ? m[0] : `${origin}${m[0]}`)
      )
      vtts.forEach((u, idx) => {
        const lower = u.toLowerCase()
        const isEn = lower.includes('/en') || lower.includes('_en') || lower.includes('eng')
        const isVi = lower.includes('/vi') || lower.includes('_vi') || lower.includes('vie')
        const name = isVi ? 'Tiếng Việt' : isEn ? 'English' : `Phụ đề #${idx + 1}`
        if (!subMap.has(u)) subMap.set(u, { name, url: u, code: isEn ? 'en' : 'vi' })
      })
    }
    return jsonResp({ m3u8Url, embedUrl: embed, referer: `${origin}/`, subtitles: Array.from(subMap.values()) })
  }

  // 5. Generic embed fallback
  try {
    const origin = new URL(embed).origin + '/'
    const html = await fetchEdgeText(embed, origin, 4000)
    const m3u8Url = html?.match(/https?:\/\/[^"'\s<>\\]+\.m3u8[^"'\s<>\\]*/)?.[0] || null
    const vtts = html ? Array.from(html.matchAll(/https?:\/\/[^"'\s<>\\]+\.vtt[^"'\s<>\\]*/g)).map((m) => m[0]) : []
    const subtitles = Array.from(new Set(vtts)).map((u, idx) => ({
      name: u.includes('vi') ? 'Tiếng Việt' : u.includes('en') ? 'English' : `Phụ đề #${idx + 1}`,
      url: u,
      code: u.includes('en') ? 'en' : 'vi',
    }))
    return jsonResp({ m3u8Url, embedUrl: embed, referer: origin, subtitles })
  } catch {
    return jsonResp({ m3u8Url: null, embedUrl: embed, referer: '', subtitles: [] })
  }
}

async function fetchMovieMeta(slug: string, src: string): Promise<{ title: string; desc: string; image: string } | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 2200)
  try {
    const urls =
      src === 'phimapi'
        ? [`https://phimapi.com/phim/${encodeURIComponent(slug)}`, `https://vsmov.com/api/phim/${encodeURIComponent(slug)}`]
        : [`https://vsmov.com/api/phim/${encodeURIComponent(slug)}`, `https://phimapi.com/phim/${encodeURIComponent(slug)}`]
    let res: Response | null = null
    let usedPhimApi = src === 'phimapi'
    for (let i = 0; i < urls.length; i++) {
      const r = await fetch(urls[i], {
        signal: controller.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 LumiPlayBot/1.0' },
        cf: { cacheTtl: 600, cacheEverything: true },
      } as RequestInit).catch(() => null)
      if (r && r.ok) {
        res = r
        usedPhimApi = urls[i].includes('phimapi.com')
        break
      }
    }
    if (!res) return null
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data = (await res.json()) as any
    const m = data?.movie
    if (!m?.name) return null
    const yearStr = m.year ? ` (${m.year})` : ''
    const title = `${m.name}${yearStr} — Xem phim Vietsub/Thuyết minh | LumiPlay`
    const rawDesc = String(m.content || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    const desc =
      rawDesc.slice(0, 160) ||
      `Xem phim ${m.name}${yearStr} Vietsub, Thuyết minh chất lượng cao miễn phí trên LumiPlay.`
    let img = String(m.poster_url || m.thumb_url || '').trim()
    if (img && !img.startsWith('http')) {
      const prefix = usedPhimApi ? 'https://phimimg.com' : 'https://vsmov.com'
      img = `${prefix}/${img.replace(/^\/+/, '')}`
    }
    return { title, desc, image: img }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: WorkerCtx): Promise<Response> {
    const url = new URL(request.url)

    // Dynamic /sitemap.xml including live movie detail URLs for SEO
    if (url.pathname === '/sitemap.xml') {
      const today = new Date().toISOString().slice(0, 10)
      const staticUrls = [
        'https://lumiplay.cv/',
        'https://lumiplay.cv/kham-pha',
        'https://lumiplay.cv/kham-pha?cat=thinh-hanh&page=1',
        'https://lumiplay.cv/kham-pha?cat=phim-le&page=1',
        'https://lumiplay.cv/kham-pha?cat=phim-bo&page=1',
        'https://lumiplay.cv/kham-pha?cat=hoat-hinh&genre=hoat-hinh&page=1',
        'https://lumiplay.cv/kham-pha?cat=hanh-dong&genre=hanh-dong&page=1',
        'https://lumiplay.cv/tim-kiem',
      ]
      const movieSlugs = new Set<string>()
      try {
        const pages = await Promise.allSettled([
          fetch('https://vsmov.com/api/danh-sach/phim-moi-cap-nhat?page=1', { cf: { cacheTtl: 3600, cacheEverything: true } } as RequestInit).then((r) => r.json()),
          fetch('https://vsmov.com/api/danh-sach/phim-moi-cap-nhat?page=2', { cf: { cacheTtl: 3600, cacheEverything: true } } as RequestInit).then((r) => r.json()),
          fetch('https://vsmov.com/api/danh-sach/thinh-hanh?page=1', { cf: { cacheTtl: 3600, cacheEverything: true } } as RequestInit).then((r) => r.json()),
          fetch('https://phimapi.com/danh-sach/phim-moi-cap-nhat?page=1', { cf: { cacheTtl: 3600, cacheEverything: true } } as RequestInit).then((r) => r.json()),
        ])
        for (const p of pages) {
          if (p.status === 'fulfilled') {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const items = (p.value as any)?.items || []
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            for (const it of items) {
              if (it?.slug) movieSlugs.add(String(it.slug))
            }
          }
        }
      } catch {
        // Fallback to static URLs only
      }
      const xmlItems = [
        ...staticUrls.map((u) => `  <url><loc>${escapeHtmlAttr(u)}</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq></url>`),
        ...Array.from(movieSlugs).map(
          (slug) => `  <url><loc>${escapeHtmlAttr(`https://lumiplay.cv/phim/${encodeURIComponent(slug)}`)}</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq></url>`
        ),
      ].join('\n')
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${xmlItems}\n</urlset>`
      return new Response(xml, {
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          'Cache-Control': 'public, max-age=0, must-revalidate',
        },
      })
    }

    // Unified Edge Catalog Health & Source Count Engine (/api/catalog-health)
    if (url.pathname === '/api/catalog-health') {
      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS' },
        })
      }
      return handleCatalogHealth(url, ctx)
    }

    // 1-Request 7-Source Aggregator (/api/movie-bundle)
    if (url.pathname === '/api/movie-bundle') {
      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS' },
        })
      }
      return handleMovieBundle(request, url, ctx)
    }

    // Full HLS Manifest & Segment Rewriter (/api/hls)
    if (url.pathname === '/api/hls') {
      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS' },
        })
      }
      return handleHlsProxy(url)
    }

    // Fast Server-Side Stream Extractor (/api/resolve-stream)
    if (url.pathname === '/api/resolve-stream') {
      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS' },
        })
      }
      return handleResolveStream(url)
    }

    // Transparently forward Account / Cloud Sync / Admin APIs to isolated lumiplay-auth D1 Worker
    if (
      url.pathname.startsWith('/api/auth/') ||
      url.pathname.startsWith('/api/sync/') ||
      url.pathname === '/api/config/sources' ||
      url.pathname === '/api/admin/sources'
    ) {
      const targetUrl = `https://lumiplay-auth.tuangtv2007.workers.dev${url.pathname}${url.search}`
      const fwdHeaders = new Headers()
      const auth = request.headers.get('Authorization')
      const ct = request.headers.get('Content-Type')
      if (auth) fwdHeaders.set('Authorization', auth)
      if (ct) fwdHeaders.set('Content-Type', ct)
      const res = await fetch(targetUrl, {
        method: request.method,
        headers: fwdHeaders,
        body: request.method === 'GET' || request.method === 'HEAD' || request.method === 'OPTIONS' ? undefined : request.body,
      })
      return new Response(res.body, {
        status: res.status,
        headers: {
          'Content-Type': res.headers.get('Content-Type') || 'application/json; charset=utf-8',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-store',
        },
      })
    }

    // Real Domain Redirect & Health Detector for N1-N7 + subSources mirror failover
    if (url.pathname === '/api/detect-domain') {
      const target = url.searchParams.get('url') || ''
      const rawType = url.searchParams.get('type') || 'vsmov'
      const backupsRaw = url.searchParams.get('backups') || ''
      if (!target.startsWith('http://') && !target.startsWith('https://')) {
        return new Response(JSON.stringify({ ok: false, error: 'Invalid url' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
        })
      }
      const normType: EdgeSourceKey =
        rawType === 'kkphim' || rawType === 'phimapi'
          ? 'phimapi'
          : rawType === 'nguonc'
            ? 'nguonc'
            : rawType === 'motphim'
              ? 'motphim'
              : rawType === 'cobephim'
                ? 'cobephim'
                : rawType === 'mephim'
                  ? 'mephim'
                  : rawType === 'rophim'
                    ? 'rophim'
                    : 'vsmov'

      const extraBackups = backupsRaw
        .split(',')
        .map((x) => x.trim())
        .filter((x) => /^https?:\/\//i.test(x))
      const defaultMirrors =
        normType === 'vsmov'
          ? VSMOV_MIRRORS
          : normType === 'phimapi'
            ? PHIMAPI_MIRRORS
            : normType === 'motphim'
              ? MOTPHIM_MIRRORS
              : normType === 'cobephim'
                ? COBEPHIM_MIRRORS
                : normType === 'rophim'
                  ? ROPHIM_MIRRORS
                  : []

      try {
        const origOrigin = new URL(target).origin + '/'
        const probe = await probeSourceWithMirrors(normType, [target, ...extraBackups, ...defaultMirrors])
        const finalUrl = probe.activeDomain || origOrigin
        return new Response(
          JSON.stringify({
            ok: probe.ok,
            status: probe.ok ? 200 : 502,
            originalUrl: origOrigin,
            finalUrl,
            redirected: probe.redirected,
            count: probe.count,
          }),
          {
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Access-Control-Allow-Origin': '*',
              'Cache-Control': 'no-store',
            },
          }
        )
      } catch (e) {
        return new Response(
          JSON.stringify({ ok: false, originalUrl: target, finalUrl: target, redirected: false, error: String(e) }),
          {
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Access-Control-Allow-Origin': '*',
              'Cache-Control': 'no-store',
            },
          }
        )
      }
    }

    if (url.pathname === '/api/proxy') {
      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
            'Access-Control-Allow-Headers': '*',
          },
        })
      }
      const target = url.searchParams.get('url')
      const referer = url.searchParams.get('referer') || ''
      if (!target || (!target.startsWith('http://') && !target.startsWith('https://'))) {
        return new Response(JSON.stringify({ error: 'Invalid url parameter' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
        })
      }
      // Fast-path redirect/rewrite: vsmov.(com|me) TMDB-hashed posters -> global TMDB CDN (~80ms, 16KB, zero 404/429!)
      const vsmovTmdb = target.match(VSMOV_TMDB_IMG_RX)
      const resolvedTarget = vsmovTmdb ? `https://image.tmdb.org/t/p/w342/${vsmovTmdb[1]}` : target
      try {
        const isStream = resolvedTarget.includes('.m3u8') || resolvedTarget.includes('.ts')
        const isImage = /\.(?:webp|jpe?g|png|gif|avif|ico)(?:\?|$)/i.test(resolvedTarget)
        const noCache = url.searchParams.get('nocache') === '1'
        const cacheTtl = noCache ? 0 : isImage ? 604800 : 180

        // Check Cloudflare Edge Cache first (20ms HIT for posters & API lists, prevents upstream 429 rate-limits!)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const edgeCache = (caches as any).default as Cache | undefined
        const cacheKey = new Request(`https://lumiplay-proxy-cache.internal/?u=${encodeURIComponent(resolvedTarget)}`)
        if (!isStream && !noCache && edgeCache) {
          const hit = await edgeCache.match(cacheKey)
          if (hit) {
            const hitHeaders = new Headers(hit.headers)
            hitHeaders.set('X-LumiPlay-Cache', 'HIT')
            return new Response(hit.body, { status: hit.status, headers: hitHeaders })
          }
        }

        const headers = new Headers({ 'User-Agent': UA, Accept: '*/*' })
        if (referer && !vsmovTmdb) headers.set('Referer', referer)
        const upstream = await fetch(resolvedTarget, {
          headers,
          redirect: 'follow',
          cf: isStream || noCache ? undefined : { cacheTtl, cacheEverything: true },
        } as RequestInit)
        const outHeaders = new Headers(upstream.headers)
        outHeaders.set('Access-Control-Allow-Origin', '*')
        outHeaders.set('X-LumiPlay-Cache', 'MISS')
        if (!isStream && upstream.ok) {
          outHeaders.set('Cache-Control', `public, max-age=${cacheTtl}, s-maxage=${cacheTtl}, stale-while-revalidate=86400`)
        } else if (!upstream.ok) {
          outHeaders.set('Cache-Control', 'no-store')
        }
        outHeaders.delete('content-security-policy')
        outHeaders.delete('x-frame-options')
        const finalResp = new Response(upstream.body, { status: upstream.status, headers: outHeaders })
        if (!isStream && !noCache && upstream.ok && edgeCache) {
          ctx.waitUntil(edgeCache.put(cacheKey, finalResp.clone()))
        }
        return finalResp
      } catch (err) {
        return new Response(JSON.stringify({ error: String(err) }), {
          status: 502,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
        })
      }
    }

    // Serve static assets (including /robots.txt, /sitemap.xml, /favicon.ico, /assets/*)
    const assetRes = await env.ASSETS.fetch(request)
    const contentType = assetRes.headers.get('content-type') || ''

    // If ASSETS returned an HTML fallback (index.html), handle SPA status codes and OG tags
    if (contentType.includes('text/html')) {
      const cleanPath = url.pathname.replace(/\/+$/, '') || '/'
      const isKnown = isKnownSpaRoute(cleanPath)

      if (!isKnown) {
        const html = await assetRes.text()
        const headers = new Headers(assetRes.headers)
        return new Response(html, { status: 404, headers })
      }

      const movieMatch = cleanPath.match(/^\/(?:phim|xem-phim)\/([^/]+)$/)
      if (movieMatch) {
        const slug = decodeURIComponent(movieMatch[1])
        const src = url.searchParams.get('src') || 'vsmov'
        const meta = await fetchMovieMeta(slug, src)
        if (meta) {
          let html = await assetRes.text()
          const safeTitle = escapeHtmlAttr(meta.title)
          const safeDesc = escapeHtmlAttr(meta.desc)
          const safeImg = escapeHtmlAttr(meta.image || 'https://lumiplay.cv/icon-512.png')
          html = html
            .replace(/<title>[^<]*<\/title>/i, `<title>${safeTitle}</title>`)
            .replace(
              /<meta name="description" content="[^"]*"\s*\/?>/i,
              `<meta name="description" content="${safeDesc}" />`
            )
            .replace(
              /<meta property="og:title" content="[^"]*"\s*\/?>/i,
              `<meta property="og:title" content="${safeTitle}" />`
            )
            .replace(
              /<meta property="og:description" content="[^"]*"\s*\/?>/i,
              `<meta property="og:description" content="${safeDesc}" />`
            )
            .replace(
              /<meta property="og:image" content="[^"]*"\s*\/?>/i,
              `<meta property="og:image" content="${safeImg}" />`
            )
          const headers = new Headers(assetRes.headers)
          return new Response(html, { status: 200, headers })
        }
      }
    }

    return assetRes
  },
}
