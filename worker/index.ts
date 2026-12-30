interface Env {
  ASSETS: { fetch: (req: Request) => Promise<Response> }
}

const KNOWN_EXACT_ROUTES = new Set(['/', '/index.html', '/kham-pha', '/tim-kiem', '/ca-nhan', '/cai-dat'])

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

async function fetchMovieMeta(slug: string, src: string): Promise<{ title: string; desc: string; image: string } | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 2200)
  try {
    const apiUrl =
      src === 'phimapi'
        ? `https://phimapi.com/phim/${encodeURIComponent(slug)}`
        : `https://vsmov.com/api/phim/${encodeURIComponent(slug)}`
    const res = await fetch(apiUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 LumiPlayBot/1.0' },
      cf: { cacheTtl: 600, cacheEverything: true },
    } as RequestInit)
    if (!res.ok) return null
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
      const prefix = src === 'phimapi' ? 'https://phimimg.com' : 'https://vsmov.com'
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
  async fetch(request: Request, env: Env): Promise<Response> {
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

    // Real Domain Redirect & Health Detector for N1-N6 + custom sources
    if (url.pathname === '/api/detect-domain') {
      const target = url.searchParams.get('url') || ''
      const type = url.searchParams.get('type') || 'vsmov'
      if (!target.startsWith('http://') && !target.startsWith('https://')) {
        return new Response(JSON.stringify({ ok: false, error: 'Invalid url' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
        })
      }
      const base = target.replace(/\/+$/, '')
      const probeUrl =
        type === 'phimapi' || type === 'kkphim'
          ? `${base}/danh-sach/phim-moi-cap-nhat?page=1`
          : type === 'vsmov'
            ? `${base}/api/danh-sach/phim-moi-cap-nhat?page=1`
            : type === 'nguonc'
              ? `${base}/api/films/phim-moi-cap-nhat?page=1`
              : `${base}/`
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 7000)
      try {
        const res = await fetch(probeUrl, {
          signal: controller.signal,
          redirect: 'follow',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          },
        })
        const finalOrigin = new URL(res.url).origin + '/'
        const origOrigin = new URL(target).origin + '/'
        const redirected = finalOrigin.toLowerCase() !== origOrigin.toLowerCase()
        const text = await res.text()
        const hasValidContent =
          res.ok &&
          text.length > 200 &&
          (type === 'phimapi' || type === 'kkphim' || type === 'vsmov' || type === 'nguonc'
            ? text.includes('"items"') || text.includes('"slug"')
            : text.includes('/phim/') || text.includes('og:title') || text.includes('movie'))
        return new Response(
          JSON.stringify({
            ok: hasValidContent,
            status: res.status,
            originalUrl: origOrigin,
            finalUrl: finalOrigin,
            redirected,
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
      } finally {
        clearTimeout(timer)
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
      try {
        const headers = new Headers({
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: '*/*',
        })
        if (referer) headers.set('Referer', referer)
        const isStream = target.includes('.m3u8') || target.includes('.ts')
        const isImage = /\.(?:webp|jpe?g|png|gif|avif|ico)(?:\?|$)/i.test(target)
        const noCache = url.searchParams.get('nocache') === '1'
        const cacheTtl = noCache ? 0 : isImage ? 86400 : 120
        const upstream = await fetch(target, {
          headers,
          redirect: 'follow',
          cf: isStream || noCache ? undefined : { cacheTtl, cacheEverything: true },
        } as RequestInit)
        const outHeaders = new Headers(upstream.headers)
        outHeaders.set('Access-Control-Allow-Origin', '*')
        if (!isStream) {
          outHeaders.set('Cache-Control', `public, max-age=${cacheTtl}, s-maxage=${cacheTtl}`)
        }
        outHeaders.delete('content-security-policy')
        outHeaders.delete('x-frame-options')
        return new Response(upstream.body, { status: upstream.status, headers: outHeaders })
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
        // Real HTTP 404 for unknown routes (prevents soft-404)
        const html = await assetRes.text()
        const headers = new Headers(assetRes.headers)
        return new Response(html, { status: 404, headers })
      }

      // Inject dynamic OG / title tags for movie detail & watch pages (Facebook/Zalo previews)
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
