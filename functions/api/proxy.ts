/**
 * Cloudflare Pages Function: /api/proxy?url=...&referer=...
 * Solves browser CORS and automatically bypasses VN ISP DNS blocks via Cloudflare edge.
 */
export const onRequest: PagesFunction = async (context) => {
  const reqUrl = new URL(context.request.url)
  const target = reqUrl.searchParams.get('url')
  const referer = reqUrl.searchParams.get('referer') || ''

  if (context.request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': '*',
      },
    })
  }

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

    const upstream = await fetch(target, { headers, redirect: 'follow' })
    const outHeaders = new Headers(upstream.headers)
    outHeaders.set('Access-Control-Allow-Origin', '*')
    outHeaders.delete('content-security-policy')
    outHeaders.delete('x-frame-options')

    return new Response(upstream.body, {
      status: upstream.status,
      headers: outHeaders,
    })
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 502,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    })
  }
}
