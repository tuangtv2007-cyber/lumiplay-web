import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

function localApiProxyPlugin(): Plugin {
  return {
    name: 'lumiplay-local-proxy',
    configureServer(server) {
      server.middlewares.use('/api/proxy', async (req, res) => {
        try {
          const urlObj = new URL(req.url || '', 'http://localhost')
          const target = urlObj.searchParams.get('url')
          const referer = urlObj.searchParams.get('referer') || ''
          if (!target || (!target.startsWith('http://') && !target.startsWith('https://'))) {
            res.statusCode = 400
            res.end(JSON.stringify({ error: 'Invalid url parameter' }))
            return
          }
          const headers: Record<string, string> = {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            Accept: '*/*',
          }
          if (referer) headers['Referer'] = referer
          const upstream = await fetch(target, { headers, redirect: 'follow' })
          res.statusCode = upstream.status
          const ct = upstream.headers.get('content-type') || 'application/octet-stream'
          res.setHeader('Content-Type', ct)
          res.setHeader('Access-Control-Allow-Origin', '*')
          const buf = Buffer.from(await upstream.arrayBuffer())
          res.end(buf)
        } catch (err: unknown) {
          res.statusCode = 502
          res.end(JSON.stringify({ error: String(err) }))
        }
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localApiProxyPlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/hls.js')) return 'hls-vendor'
          if (id.includes('node_modules/lucide-react')) return 'icons-vendor'
          if (id.includes('node_modules/react-dom') || id.includes('node_modules/react/')) return 'react-vendor'
        },
      },
    },
  },
  server: {
    host: true,
    port: 5173,
  },
})
