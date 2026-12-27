interface Env {
  ASSETS: { fetch: (req: Request) => Promise<Response> }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)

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
        const upstream = await fetch(target, {
          headers,
          redirect: 'follow',
          cf: isStream ? undefined : { cacheTtl: 180, cacheEverything: true },
        } as RequestInit)
        const outHeaders = new Headers(upstream.headers)
        outHeaders.set('Access-Control-Allow-Origin', '*')
        if (!isStream) {
          outHeaders.set('Cache-Control', 'public, max-age=180, s-maxage=180')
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

    return env.ASSETS.fetch(request)
  },
}
