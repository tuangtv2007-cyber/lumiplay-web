import { useEffect, useRef, useState } from 'react'
import Hls from 'hls.js'
import {
  ArrowLeft,
  ListVideo,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Settings,
  SkipBack,
  SkipForward,
  Subtitles,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { proxyUrl, resolveEpisodeStream } from '../api/movieSources'
import { isAutoNextEnabled, saveWatchProgress, setAutoNextEnabled } from '../store/localStore'
import { getCachedMovieSources, subscribeMovieSources, type CachedSources } from '../pages/DetailView'
import type { EpisodeServer, MovieDetail, SubtitleTrack } from '../types/movie'

interface Cue {
  start: number
  end: number
  text: string
}

function parseVtt(raw: string): Cue[] {
  const cues: Cue[] = []
  const blocks = raw.replace(/\r/g, '').split(/\n\n+/)
  const toSec = (t: string) => {
    const parts = t.trim().replace(',', '.').split(':').map(Number)
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2]
    if (parts.length === 2) return parts[0] * 60 + parts[1]
    return 0
  }
  for (const b of blocks) {
    const lines = b.split('\n').filter(Boolean)
    const timeIdx = lines.findIndex((l) => l.includes('-->'))
    if (timeIdx < 0) continue
    const [s, e] = lines[timeIdx].split('-->')
    const text = lines
      .slice(timeIdx + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .trim()
    if (text) cues.push({ start: toSec(s), end: toSec(e), text })
  }
  return cues
}

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

function stripFakePngHeader(buf: ArrayBuffer): ArrayBuffer {
  const bytes = new Uint8Array(buf)
  // Check PNG signature: 89 50 4E 47 (or non-0x47 prefix before MPEG-TS sync byte 0x47)
  if (bytes.length > 376 && bytes[0] !== 0x47) {
    const limit = Math.min(bytes.length - 189, 4096)
    for (let i = 1; i < limit; i++) {
      if (bytes[i] === 0x47 && bytes[i + 188] === 0x47) {
        return buf.slice(i)
      }
    }
  }
  return buf
}

// Custom hls.js loader that strips fake PNG headers on VSMOV segments
// eslint-disable-next-line @typescript-eslint/no-explicit-any
class PngStrippingLoader extends (Hls.DefaultConfig.loader as any) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  load(context: any, config: any, callbacks: any) {
    const origOnSuccess = callbacks.onSuccess
    const wrappedCallbacks = {
      ...callbacks,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      onSuccess: (response: any, stats: any, ctx: any, networkDetails: any) => {
        if (response?.data instanceof ArrayBuffer) {
          response.data = stripFakePngHeader(response.data)
        }
        origOnSuccess(response, stats, ctx, networkDetails)
      },
    }
    super.load(context, config, wrappedCallbacks)
  }
}

interface Props {
  movie: MovieDetail
  servers: EpisodeServer[]
  initialServerIndex: number
  initialEpisodeIndex: number
  initialPositionSec: number
  onEpisodeChange?: (epSlug: string, serverIdx: number) => void
  onSourceChange?: (newSource: MovieDetail['source'], newServers: EpisodeServer[]) => void
  onClose: () => void
}

export function PlayerModal({
  movie,
  servers,
  initialServerIndex,
  initialEpisodeIndex,
  initialPositionSec,
  onEpisodeChange,
  onSourceChange,
  onClose,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const hlsRef = useRef<Hls | null>(null)
  const lastSavedSecRef = useRef<number>(-1)
  const hideTimerRef = useRef<number | null>(null)
  const lastTapRef = useRef<{ time: number; side: 'left' | 'right' } | null>(null)
  const [activeSource, setActiveSource] = useState(movie.source)
  const [activeServers, setActiveServers] = useState<EpisodeServer[]>(servers)
  const [serverIdx, setServerIdx] = useState(initialServerIndex)
  const [epIdx, setEpIdx] = useState(initialEpisodeIndex)
  const resumeAtSecRef = useRef<number>(initialPositionSec)
  const triedSourcesRef = useRef<Set<string>>(new Set())
  const [retryNonce, setRetryNonce] = useState(0)
  const [volume, setVolume] = useState(1)
  const [loading, setLoading] = useState(true)
  const [isBuffering, setIsBuffering] = useState(false)
  const [seekingTargetSec, setSeekingTargetSec] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fallbackEmbed, setFallbackEmbed] = useState<string | null>(null)
  const [hudToast, setHudToast] = useState<string | null>(null)
  const [playing, setPlaying] = useState(true)
  const [muted, setMuted] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [scrubTime, setScrubTime] = useState<number | null>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [showControls, setShowControls] = useState(true)
  const [showSettings, setShowSettings] = useState(false)
  const [showEpisodes, setShowEpisodes] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [cinemaMode, setCinemaMode] = useState(false)
  const [subtitles, setSubtitles] = useState<SubtitleTrack[]>([])
  const [subEnabled, setSubEnabled] = useState(true)
  const [subBg, setSubBg] = useState(true)
  const [subColor, setSubColor] = useState<'#FFFFFF' | '#F5C451' | '#67E8F9'>('#FFFFFF')
  const [subSize, setSubSize] = useState(18)
  const [cues, setCues] = useState<Cue[]>([])
  const [hlsLevels, setHlsLevels] = useState<{ index: number; label: string; height: number }[]>([])
  const [selectedLevel, setSelectedLevel] = useState<number>(-1)
  const [autoNext, setAutoNext] = useState(() => isAutoNextEnabled(movie.slug))
  const [nextCountdown, setNextCountdown] = useState<number | null>(null)

  const episodes = activeServers[serverIdx]?.serverData || []
  const currentEp = episodes[epIdx]
  const [liveCached, setLiveCached] = useState<CachedSources | undefined>(() => getCachedMovieSources(movie.slug))

  useEffect(() => {
    setLiveCached(getCachedMovieSources(movie.slug))
    return subscribeMovieSources(movie.slug, (next) => {
      setLiveCached({ ...next })
    })
  }, [movie.slug])

  const sourceCodeOf = (id: MovieDetail['source']) =>
    id === 'vsmov'
      ? 'N1'
      : id === 'phimapi'
        ? 'N2'
        : id === 'nguonc'
          ? 'N3'
          : id === 'motphim'
            ? 'N4'
            : id === 'cobephim'
              ? 'N5'
              : id === 'mephim'
                ? 'N6'
                : 'N7'

  const cachedSources = liveCached
  const sourceList: { id: MovieDetail['source']; label: string; svs: EpisodeServer[] }[] = (
    [
      { id: 'vsmov' as const, label: 'N1', svs: activeSource === 'vsmov' ? activeServers : cachedSources?.vsmov || [] },
      { id: 'phimapi' as const, label: 'N2', svs: activeSource === 'phimapi' ? activeServers : cachedSources?.phimapi || [] },
      { id: 'nguonc' as const, label: 'N3', svs: activeSource === 'nguonc' ? activeServers : cachedSources?.nguonc || [] },
      { id: 'motphim' as const, label: 'N4', svs: activeSource === 'motphim' ? activeServers : cachedSources?.motphim || [] },
      { id: 'cobephim' as const, label: 'N5', svs: activeSource === 'cobephim' ? activeServers : cachedSources?.cobephim || [] },
      { id: 'mephim' as const, label: 'N6', svs: activeSource === 'mephim' ? activeServers : cachedSources?.mephim || [] },
      { id: 'rophim' as const, label: 'N7', svs: activeSource === 'rophim' ? activeServers : cachedSources?.rophim || [] },
    ]
  ).filter((s) => s.svs.length > 0)

  const extractEpNum = (name: string): string => {
    const m = (name || '').match(/\d+/)
    return m ? String(Number(m[0])) : (name || '').trim().toLowerCase()
  }

  const handleQuickSwitchSource = (srcId: MovieDetail['source'], svs: EpisodeServer[], customToast?: string) => {
    if (srcId === activeSource || svs.length === 0) return
    const curSec = videoRef.current?.currentTime || currentTime || 0
    if (curSec > 2) {
      resumeAtSecRef.current = curSec
    }
    // Explicitly tear down old HLS / video / iframe stream BEFORE loading new source!
    if (hlsRef.current) {
      hlsRef.current.destroy()
      hlsRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.pause()
      videoRef.current.removeAttribute('src')
      videoRef.current.load()
    }
    setFallbackEmbed(null)
    setError(null)
    setLoading(true)

    const targetEps = svs[0]?.serverData || []
    const curEpNum = extractEpNum(currentEp?.name || '')
    const matchedIdx = targetEps.findIndex((e) => extractEpNum(e.name) === curEpNum)
    const nextEp = matchedIdx >= 0 ? matchedIdx : Math.min(epIdx, Math.max(0, targetEps.length - 1))
    setActiveSource(srcId)
    setActiveServers(svs)
    setServerIdx(0)
    setEpIdx(nextEp)
    onSourceChange?.(srcId, svs)
    const label = sourceCodeOf(srcId)
    setHudToast(customToast || `Đang tải phim từ nguồn ${label}...`)
    window.setTimeout(() => setHudToast(null), customToast ? 3200 : 2200)
  }

  // Load stream
  useEffect(() => {
    if (!currentEp) return
    onEpisodeChange?.(currentEp.slug || String(epIdx + 1), serverIdx)
    let hls: Hls | null = null
    let cancelled = false
    setLoading(true)
    setIsBuffering(false)
    setSeekingTargetSec(null)
    setError(null)
    setFallbackEmbed(null)
    setNextCountdown(null)
    setCues([])
    setHlsLevels([])
    setSelectedLevel(-1)

    ;(async () => {
      try {
        // Optional ?slowTest=1 flag to verify 9s timeout watchdog deterministically on initial source
        const isSlowTest = new URLSearchParams(window.location.search).get('slowTest') === '1'
        if (isSlowTest && triedSourcesRef.current.size === 0) {
          setHudToast('Đang kiểm thử nguồn chậm (watchdog 9s)...')
          return
        }
        const resolved = await resolveEpisodeStream(currentEp)
        if (cancelled) return
        setSubtitles(resolved.subtitles)
        if (resolved.subtitles[0]?.url) {
          fetch(proxyUrl(resolved.subtitles[0].url, resolved.referer))
            .then((r) => r.text())
            .then((txt) => {
              if (!cancelled) setCues(parseVtt(txt))
            })
            .catch(() => {})
        }

        const video = videoRef.current
        if (!video) return
        if (!resolved.m3u8Url) {
          const emb = resolved.embedUrl || ''
          const isAdEmbed = /streamc\.|embedc\.|nguonc\./i.test(emb)
          if (emb && !isAdEmbed) {
            setFallbackEmbed(emb)
            setLoading(false)
            return
          }
          // Block ad-bearing embed iframes (e.g. VSbet gambling ads in NguonC) and auto-fallback to clean source if available
          const cleanAlt = sourceList.find((s) => s.id !== activeSource && s.id !== 'nguonc' && s.svs.length > 0)
          if (isAdEmbed && cleanAlt) {
            handleQuickSwitchSource(cleanAlt.id, cleanAlt.svs, `Đã bỏ qua quảng cáo nguồn ngoài → chuyển sang ${cleanAlt.label} sạch`)
            return
          }
          setError(
            isAdEmbed
              ? 'Nguồn này chứa quảng cáo cá cược nên đã bị chặn. Vui lòng chọn nguồn sạch (N1, N2, N4) ở góc trên.'
              : 'Không tìm thấy luồng video cho tập này. Hãy thử đổi nguồn phim khác.'
          )
          setLoading(false)
          return
        }

        const streamUrl = resolved.m3u8Url
        const targetSec = resumeAtSecRef.current > 3 ? resumeAtSecRef.current : 0
        if (Hls.isSupported()) {
          hls = new Hls({
            loader: PngStrippingLoader as unknown as typeof Hls.DefaultConfig.loader,
            startPosition: targetSec > 0 ? targetSec : -1,
            maxBufferLength: 60,
            maxMaxBufferLength: 120,
            backBufferLength: 30,
            maxBufferHole: 0.5,
            lowLatencyMode: false,
            enableWorker: true,
            startFragPrefetch: true,
            fragLoadingMaxRetry: 6,
            levelLoadingMaxRetry: 4,
          })
          hlsRef.current = hls
          hls.loadSource(streamUrl)
          hls.attachMedia(video)
          const applySeek = () => {
            if (resumeAtSecRef.current > 2) {
              const t = resumeAtSecRef.current
              video.currentTime = t
              if (Math.abs(video.currentTime - t) < 3) {
                resumeAtSecRef.current = 0
              }
            }
          }
          hls.on(Hls.Events.MANIFEST_PARSED, (_ev, data) => {
            if (Array.isArray(data?.levels) && data.levels.length > 1) {
              const seen = new Set<number>()
              const lvls = data.levels
                .map((lv, idx) => ({
                  index: idx,
                  height: lv.height || 0,
                  label: lv.height ? `${lv.height}p` : `${Math.round((lv.bitrate || 0) / 1000)}kbps`,
                }))
                .filter((lv) => {
                  if (lv.height > 0) {
                    if (seen.has(lv.height)) return false
                    seen.add(lv.height)
                  }
                  return true
                })
                .sort((a, b) => b.height - a.height)
              setHlsLevels(lvls)
            }
            applySeek()
            video.volume = volume
            video.muted = muted
            video.play().catch(() => {})
            setLoading(false)
          })
          video.addEventListener('loadedmetadata', applySeek, { once: true })
          video.addEventListener('canplay', applySeek, { once: true })
          video.addEventListener('playing', applySeek, { once: true })
          hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, (_e, data) => {
            if (data.subtitleTracks.length > 0 && hls) {
              hls.subtitleTrack = 0
              hls.subtitleDisplay = true
            }
          })
          hls.on(Hls.Events.ERROR, (_e, data) => {
            if (data.fatal) {
              // Retry through full HLS Edge Rewriter (/api/hls) if direct stream fails on 4G/5G or CORS!
              if (!streamUrl.startsWith('/api/hls') && !streamUrl.startsWith('/api/proxy')) {
                const p = new URLSearchParams({ url: streamUrl })
                if (resolved.referer) p.set('referer', resolved.referer)
                hls?.loadSource(`/api/hls?${p.toString()}`)
              } else {
                setError('Lỗi phát video. Hãy thử đổi nguồn hoặc tải lại.')
                setLoading(false)
              }
            }
          })
        } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
          // iOS Safari native HLS
          video.src = streamUrl
          video.addEventListener(
            'loadedmetadata',
            () => {
              if (resumeAtSecRef.current > 3) {
                video.currentTime = resumeAtSecRef.current
                resumeAtSecRef.current = 0
              }
              video.play().catch(() => {})
              setLoading(false)
            },
            { once: true }
          )
        }
      } catch {
        if (!cancelled) {
          setError('Không thể tải luồng phát.')
          setLoading(false)
        }
      }
    })()

    return () => {
      cancelled = true
      hls?.destroy()
      hlsRef.current = null
    }
  }, [currentEp?.slug, currentEp?.linkM3u8, currentEp?.linkEmbed, serverIdx, activeSource, activeServers, retryNonce])

  // Keyboard shortcuts for PC (Space/K Play, ←/J -10s, →/L +10s, ↑/↓ Volume, M Mute, F Fullscreen, N Next Ep)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase()
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      const v = videoRef.current
      if (!v) return
      if (e.code === 'Space' || e.code === 'KeyK') {
        e.preventDefault()
        if (v.paused) {
          v.play().catch(() => {})
          showToast('▶ Tiếp tục phát')
        } else {
          v.pause()
          showToast('⏸ Tạm dừng')
        }
      } else if (e.code === 'ArrowRight' || e.code === 'KeyL') {
        e.preventDefault()
        const target = Math.min(v.duration || 0, v.currentTime + 10)
        setSeekingTargetSec(target)
        v.currentTime = target
        showToast('⏩ +10 giây')
      } else if (e.code === 'ArrowLeft' || e.code === 'KeyJ') {
        e.preventDefault()
        const target = Math.max(0, v.currentTime - 10)
        setSeekingTargetSec(target)
        v.currentTime = target
        showToast('⏪ -10 giây')
      } else if (e.code === 'ArrowUp') {
        e.preventDefault()
        const nextV = Math.min(1, Math.round((v.volume + 0.1) * 100) / 100)
        v.volume = nextV
        v.muted = false
        setVolume(nextV)
        setMuted(false)
        showToast(`🔊 Âm lượng ${Math.round(nextV * 100)}%`)
      } else if (e.code === 'ArrowDown') {
        e.preventDefault()
        const nextV = Math.max(0, Math.round((v.volume - 0.1) * 100) / 100)
        v.volume = nextV
        v.muted = nextV === 0
        setVolume(nextV)
        setMuted(nextV === 0)
        showToast(`🔉 Âm lượng ${Math.round(nextV * 100)}%`)
      } else if (e.code === 'KeyF') {
        toggleFullscreen()
      } else if (e.code === 'KeyM') {
        v.muted = !v.muted
        setMuted(v.muted)
        showToast(v.muted ? '🔇 Đã tắt tiếng' : '🔊 Đã bật tiếng')
      } else if (e.code === 'KeyP' && epIdx > 0) {
        setNextCountdown(null)
        setEpIdx((i) => Math.max(0, i - 1))
        showToast(`⏮ Chuyển về Tập ${episodes[epIdx - 1]?.name || ''}`)
      } else if (e.code === 'KeyN' && epIdx + 1 < episodes.length) {
        setNextCountdown(null)
        setEpIdx((i) => i + 1)
        showToast(`⏭ Chuyển sang Tập ${episodes[epIdx + 1]?.name || ''}`)
      } else if (e.code === 'Escape' && !document.fullscreenElement) {
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, epIdx, episodes])

  // Auto-next countdown
  useEffect(() => {
    if (nextCountdown === null) return
    if (nextCountdown <= 0) {
      if (epIdx + 1 < episodes.length) setEpIdx((i) => i + 1)
      setNextCountdown(null)
      return
    }
    const t = setTimeout(() => setNextCountdown((c) => (c !== null ? c - 1 : null)), 1000)
    return () => clearTimeout(t)
  }, [nextCountdown, epIdx, episodes.length])

  const togglePlay = () => {
    const v = videoRef.current
    if (!v) return
    if (v.paused) v.play()
    else v.pause()
  }

  const toggleFullscreen = () => {
    const el = containerRef.current
    if (!el) return
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {})
      setIsFullscreen(true)
    } else {
      document.exitFullscreen?.().catch(() => {})
      setIsFullscreen(false)
    }
  }

  const showToast = (msg: string) => {
    setHudToast(msg)
    window.setTimeout(() => setHudToast((cur) => (cur === msg ? null : cur)), 2200)
  }

  const pokeControls = () => {
    setShowControls(true)
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current)
    if (playing && !showSettings && !showEpisodes) {
      hideTimerRef.current = window.setTimeout(() => setShowControls(false), 3200)
    }
  }

  const activeCue = subEnabled
    ? cues.find((c) => currentTime >= c.start && currentTime <= c.end)?.text || ''
    : ''

  return (
    <div
      ref={containerRef}
      onMouseMove={pokeControls}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black select-none"
    >
      {fallbackEmbed ? (
        <div className="relative h-full w-full">
          <iframe
            src={fallbackEmbed}
            allowFullScreen
            allow="autoplay; fullscreen; picture-in-picture"
            className="h-full w-full border-0"
          />
          <div className="pointer-events-auto absolute inset-x-0 top-0 z-40 flex items-center justify-between gap-3 bg-gradient-to-b from-black/80 to-transparent p-4">
            <div className="flex min-w-0 items-center gap-3">
              <button
                onClick={onClose}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black/70 text-white hover:bg-[#F5C451] hover:text-[#0A0A14]"
              >
                <ArrowLeft size={20} />
              </button>
              <div className="min-w-0">
                <h2 className="truncate text-sm font-bold text-white sm:text-base">{movie.name}</h2>
                <p className="text-xs text-[#F5C451]">
                  {/^tập\s+/i.test(currentEp?.name || '') ? currentEp?.name : `Tập ${currentEp?.name}`} •{' '}
                  {activeServers[serverIdx]?.serverName} • {sourceCodeOf(activeSource)}
                </p>
              </div>
            </div>
            {sourceList.length > 1 && (
              <div className="flex shrink-0 items-center gap-1 rounded-full bg-black/70 p-1 ring-1 ring-white/15 backdrop-blur-md">
                {sourceList.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => handleQuickSwitchSource(s.id, s.svs)}
                    className={`rounded-full px-2.5 py-1 text-xs font-bold transition ${
                      activeSource === s.id
                        ? 'bg-[#F5C451] text-[#0A0A14]'
                        : 'text-white/80 hover:bg-white/15 hover:text-white'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <video
        ref={videoRef}
        playsInline
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          const relX = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5
          const side: 'left' | 'right' | null = relX < 0.35 ? 'left' : relX > 0.65 ? 'right' : null
          const now = Date.now()
          if (side && lastTapRef.current && lastTapRef.current.side === side && now - lastTapRef.current.time < 320) {
            lastTapRef.current = null
            const v = videoRef.current
            if (v) {
              if (side === 'left') {
                const target = Math.max(0, v.currentTime - 10)
                setSeekingTargetSec(target)
                v.currentTime = target
                showToast('⏪ -10 giây')
              } else {
                const target = Math.min(v.duration || 0, v.currentTime + 10)
                setSeekingTargetSec(target)
                v.currentTime = target
                showToast('⏩ +10 giây')
              }
            }
            return
          }
          if (side) lastTapRef.current = { time: now, side }
          togglePlay()
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onWaiting={() => setIsBuffering(true)}
        onSeeking={() => {
          setIsBuffering(true)
          if (videoRef.current) setSeekingTargetSec(videoRef.current.currentTime)
        }}
        onSeeked={() => {
          setIsBuffering(false)
          setSeekingTargetSec(null)
        }}
        onPlaying={() => {
          setIsBuffering(false)
          setSeekingTargetSec(null)
        }}
        onCanPlay={() => {
          setIsBuffering(false)
          setSeekingTargetSec(null)
        }}
        onTimeUpdate={(e) => {
          const v = e.currentTarget
          setCurrentTime(v.currentTime)
          setDuration(v.duration || 0)
          const sec = Math.floor(v.currentTime)
          if (sec > 0 && sec % 10 === 0 && sec !== lastSavedSecRef.current && currentEp && v.duration > 0) {
            lastSavedSecRef.current = sec
            saveWatchProgress({
              slug: movie.slug,
              source: activeSource,
              name: movie.name,
              originName: movie.originName,
              posterUrl: movie.posterUrl,
              episodeSlug: currentEp.slug,
              episodeName: currentEp.name,
              serverIndex: serverIdx,
              positionSec: v.currentTime,
              durationSec: v.duration,
              updatedAt: Date.now(),
            })
          }
        }}
        onEnded={() => {
          if (epIdx + 1 < episodes.length) {
            setNextCountdown(autoNext ? 5 : null)
          }
        }}
        className="h-full w-full object-contain"
      />
      )}

      {cinemaMode && <div className="pointer-events-none fixed inset-0 bg-black/25" />}

      {hudToast && (
        <div className="pointer-events-none absolute top-16 left-1/2 z-40 -translate-x-1/2 rounded-xl bg-black/80 px-4 py-2 text-xs font-bold text-[#F5C451] ring-1 ring-white/15 backdrop-blur-md">
          {hudToast}
        </div>
      )}

      {/* Custom Subtitle Overlay — lifted above bottom bar when controls visible */}
      {activeCue && (
        <div
          className={`pointer-events-none absolute left-1/2 z-20 max-w-[85%] -translate-x-1/2 text-center transition-all duration-200 ${
            showControls ? 'bottom-28 sm:bottom-32' : 'bottom-8 sm:bottom-10'
          }`}
        >
          <span
            style={{
              color: subColor,
              fontSize: `${subSize}px`,
              backgroundColor: subBg ? 'rgba(0,0,0,0.72)' : 'transparent',
              textShadow: '0 2px 6px rgba(0,0,0,0.95)',
            }}
            className="whitespace-pre-line rounded-lg px-3 py-1 font-medium leading-snug"
          >
            {activeCue}
          </span>
        </div>
      )}

      {loading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#F5C451] border-t-transparent" />
          <p className="mt-3 text-sm text-white/80">Đang tải luồng phát...</p>
        </div>
      )}

      {/* BapPhim-style Sleek Centered Seeking / Buffering Pill ("Đang tải khúc 1:40:32...") */}
      {!loading && !error && !fallbackEmbed && (isBuffering || seekingTargetSec !== null) && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
          <div className="animate-pop-in flex items-center gap-2.5 rounded-full bg-[#0D1322]/85 px-4 py-2 text-xs font-semibold text-white shadow-[0_10px_30px_rgba(0,0,0,0.65)] ring-1 ring-white/20 backdrop-blur-md sm:text-sm">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/25 border-t-[#38BDF8]" />
            <span className="tabular-nums">
              Đang tải khúc {fmtTime(seekingTargetSec ?? scrubTime ?? currentTime)}...
            </span>
          </div>
        </div>
      )}

      {error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/85 p-6 text-center">
          <p className="max-w-md text-sm font-semibold text-red-400">{error}</p>
          {sourceList.filter((s) => s.id !== activeSource).length > 0 && (
            <div className="mt-4 space-y-2">
              <p className="text-xs text-white/65">Đổi nhanh sang nguồn khác (giữ nguyên tập đang xem):</p>
              <div className="flex flex-wrap justify-center gap-2">
                {sourceList
                  .filter((s) => s.id !== activeSource)
                  .map((s) => (
                    <button
                      key={s.id}
                      onClick={() => handleQuickSwitchSource(s.id, s.svs)}
                      className="rounded-xl bg-[#F5C451] px-4 py-2 text-xs font-extrabold text-[#0A0A14] shadow transition hover:brightness-110 active:scale-95"
                    >
                      Xem trên {s.label}
                    </button>
                  ))}
              </div>
            </div>
          )}
          <div className="mt-4 flex items-center gap-3">
            <button
              onClick={() => {
                triedSourcesRef.current.clear()
                setError(null)
                setLoading(true)
                setRetryNonce((n) => n + 1)
              }}
              className="rounded-xl bg-white/15 px-5 py-2 text-xs font-bold text-white hover:bg-white/25"
            >
              Thử lại nguồn này
            </button>
            <button
              onClick={onClose}
              className="rounded-xl bg-white/10 px-5 py-2 text-xs font-semibold text-white/80 hover:bg-white/20"
            >
              Quay lại
            </button>
          </div>
        </div>
      )}

      {/* Auto-next episode prompt */}
      {nextCountdown !== null && epIdx + 1 < episodes.length && (
        <div className="absolute bottom-24 right-6 z-30 rounded-2xl border border-white/15 bg-[#141724]/95 p-4 shadow-2xl">
          <p className="text-xs text-white/60">Tập tiếp theo sau {nextCountdown}s</p>
          <p className="mt-1 text-sm font-bold text-white">Tập {episodes[epIdx + 1].name}</p>
          <div className="mt-3 flex gap-2">
            <button
              onClick={() => {
                setNextCountdown(null)
                setEpIdx(epIdx + 1)
              }}
              className="rounded-lg bg-[#F5C451] px-3 py-1.5 text-xs font-bold text-[#0A0A14]"
            >
              Chuyển ngay
            </button>
            <button
              onClick={() => setNextCountdown(null)}
              className="rounded-lg bg-white/10 px-3 py-1.5 text-xs text-white"
            >
              Hủy
            </button>
          </div>
        </div>
      )}

      {/* Top & Bottom Controls */}
      {showControls && !error && !fallbackEmbed && (
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between bg-gradient-to-b from-black/75 via-transparent to-black/85 p-4">
          {/* Top Bar */}
          <div className="pointer-events-auto flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <button
                onClick={onClose}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black/50 text-white hover:bg-[#F5C451] hover:text-[#0A0A14]"
              >
                <ArrowLeft size={20} />
              </button>
              <div className="min-w-0">
                <h2 className="truncate text-sm font-bold text-white sm:text-base">{movie.name}</h2>
                <p className="text-xs text-[#F5C451]">
                  {/^tập\s+/i.test(currentEp?.name || '') ? currentEp?.name : `Tập ${currentEp?.name}`} •{' '}
                  {activeServers[serverIdx]?.serverName} • {sourceCodeOf(activeSource)}
                </p>
              </div>
            </div>
            {sourceList.length > 1 && (
              <div className="flex shrink-0 items-center gap-1 rounded-full bg-black/60 p-1 backdrop-blur-md ring-1 ring-white/15">
                <span className="hidden px-2 text-[11px] font-medium text-white/60 sm:inline">Đổi nguồn:</span>
                {sourceList.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => handleQuickSwitchSource(s.id, s.svs)}
                    className={`rounded-full px-2.5 py-1 text-xs font-bold transition ${
                      activeSource === s.id
                        ? 'bg-[#F5C451] text-[#0A0A14]'
                        : 'text-white/80 hover:bg-white/15 hover:text-white'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Center Transport */}
          <div className="pointer-events-auto flex items-center justify-center gap-8">
            <button
              onClick={() => {
                if (videoRef.current) {
                  const target = Math.max(0, videoRef.current.currentTime - 10)
                  setSeekingTargetSec(target)
                  videoRef.current.currentTime = target
                }
              }}
              className="flex h-12 w-12 items-center justify-center rounded-full bg-black/55 text-white hover:bg-white/20"
            >
              <RotateCcw size={22} />
            </button>
            <button
              onClick={togglePlay}
              className="flex h-16 w-16 items-center justify-center rounded-full bg-[#F5C451] text-[#0A0A14] shadow-lg transition hover:scale-105"
            >
              {playing ? <Pause size={30} /> : <Play size={30} />}
            </button>
            <button
              onClick={() => {
                if (videoRef.current) {
                  const target = Math.min(duration, videoRef.current.currentTime + 10)
                  setSeekingTargetSec(target)
                  videoRef.current.currentTime = target
                }
              }}
              className="flex h-12 w-12 items-center justify-center rounded-full bg-black/55 text-white hover:bg-white/20"
            >
              <RotateCw size={22} />
            </button>
          </div>

          {/* Bottom Bar */}
          <div className="pointer-events-auto space-y-2">
            <div className="flex items-center gap-3">
              <span className="text-xs text-white/90">{fmtTime(scrubTime ?? currentTime)}</span>
              <input
                type="range"
                min={0}
                max={duration || 1}
                value={scrubTime ?? currentTime}
                onChange={(e) => setScrubTime(Number(e.target.value))}
                onMouseUp={() => {
                  if (scrubTime !== null && videoRef.current) {
                    setSeekingTargetSec(scrubTime)
                    videoRef.current.currentTime = scrubTime
                    setCurrentTime(scrubTime)
                  }
                  setScrubTime(null)
                }}
                onTouchEnd={() => {
                  if (scrubTime !== null && videoRef.current) {
                    setSeekingTargetSec(scrubTime)
                    videoRef.current.currentTime = scrubTime
                    setCurrentTime(scrubTime)
                  }
                  setScrubTime(null)
                }}
                className="h-1.5 flex-1 cursor-pointer accent-[#F5C451]"
              />
              <span className="text-xs text-white/60">{fmtTime(duration)}</span>
            </div>

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    if (!videoRef.current) return
                    const nextMuted = !muted
                    videoRef.current.muted = nextMuted
                    setMuted(nextMuted)
                  }}
                  className="rounded-lg p-2 text-white hover:bg-white/10"
                  title={muted ? 'Bật tiếng' : 'Tắt tiếng'}
                >
                  {muted || volume === 0 ? <VolumeX size={19} /> : <Volume2 size={19} />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={muted ? 0 : volume}
                  onChange={(e) => {
                    const v = Number(e.target.value)
                    setVolume(v)
                    const isM = v === 0
                    setMuted(isM)
                    if (videoRef.current) {
                      videoRef.current.volume = v
                      videoRef.current.muted = isM
                    }
                  }}
                  aria-label="Âm lượng"
                  className="h-1.5 w-20 cursor-pointer accent-[#F5C451] sm:w-28"
                />
                <span className="w-8 text-[11px] font-medium text-white/75">{Math.round((muted ? 0 : volume) * 100)}%</span>
              </div>

              <div className="flex items-center gap-1.5">
                {epIdx > 0 && (
                  <button
                    onClick={() => {
                      setNextCountdown(null)
                      setEpIdx(epIdx - 1)
                      showToast(`⏮ Tập ${episodes[epIdx - 1]?.name || ''}`)
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-bold text-white/90 transition hover:bg-[#F5C451] hover:text-[#0A0A14]"
                    title="Tập trước (Phím P)"
                  >
                    <SkipBack size={15} />
                    <span className="hidden sm:inline">Tập trước</span>
                  </button>
                )}
                {epIdx + 1 < episodes.length && (
                  <button
                    onClick={() => {
                      setNextCountdown(null)
                      setEpIdx(epIdx + 1)
                      showToast(`⏭ Tập ${episodes[epIdx + 1]?.name || ''}`)
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-bold text-[#F5C451] transition hover:bg-[#F5C451] hover:text-[#0A0A14]"
                    title="Chuyển tập tiếp theo (Phím N)"
                  >
                    <SkipForward size={15} />
                    <span className="hidden sm:inline">Tập tiếp</span>
                  </button>
                )}
                {episodes.length > 1 && (
                  <button
                    onClick={() => {
                      setShowEpisodes(!showEpisodes)
                      setShowSettings(false)
                    }}
                    className={`rounded-lg p-2 ${showEpisodes ? 'bg-[#F5C451] text-[#0A0A14]' : 'text-white hover:bg-white/10'}`}
                    title="Chọn tập"
                  >
                    <ListVideo size={19} />
                  </button>
                )}
                <button
                  onClick={() => {
                    const next = !subEnabled
                    setSubEnabled(next)
                    if (hlsRef.current) {
                      hlsRef.current.subtitleDisplay = next
                      if (next && hlsRef.current.subtitleTracks.length > 0 && hlsRef.current.subtitleTrack < 0) {
                        hlsRef.current.subtitleTrack = 0
                      }
                    }
                    const hasTracks = cues.length > 0 || subtitles.length > 0 || (hlsRef.current?.subtitleTracks.length || 0) > 0
                    showToast(
                      !hasTracks
                        ? 'Nguồn này dùng phụ đề cứng (hardsub) trong video'
                        : next
                          ? 'Phụ đề: Bật'
                          : 'Phụ đề: Tắt'
                    )
                  }}
                  className={`rounded-lg p-2 ${subEnabled ? 'text-[#F5C451]' : 'text-white/60'} hover:bg-white/10`}
                  title="Phụ đề"
                >
                  <Subtitles size={19} />
                </button>
                <button
                  onClick={() => {
                    setShowSettings(!showSettings)
                    setShowEpisodes(false)
                  }}
                  className={`rounded-lg p-2 ${showSettings ? 'bg-[#F5C451] text-[#0A0A14]' : 'text-white hover:bg-white/10'}`}
                  title="Cài đặt"
                >
                  <Settings size={19} />
                </button>
                <button
                  onClick={toggleFullscreen}
                  className="rounded-lg p-2 text-white hover:bg-white/10"
                  title="Toàn màn hình"
                >
                  {isFullscreen ? <Minimize size={19} /> : <Maximize size={19} />}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Compact Settings Popup */}
      {showSettings && (
        <div className="animate-pop-in absolute bottom-20 right-4 z-30 w-64 space-y-2 rounded-2xl border border-white/15 bg-[#141724]/95 p-3 text-xs shadow-2xl backdrop-blur-xl">
          {hlsLevels.length > 1 && (
            <button
              onClick={() => {
                const opts = [-1, ...hlsLevels.map((l) => l.index)]
                const curPos = opts.indexOf(selectedLevel)
                const nextLvl = opts[(curPos + 1) % opts.length]
                setSelectedLevel(nextLvl)
                if (hlsRef.current) {
                  hlsRef.current.currentLevel = nextLvl
                }
                const label =
                  nextLvl === -1 ? 'Tự động' : hlsLevels.find((l) => l.index === nextLvl)?.label || 'HD'
                showToast(`Chất lượng: ${label}`)
              }}
              className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-white/10"
            >
              <span>Chất lượng video</span>
              <span className="font-bold text-[#F5C451]">
                {selectedLevel === -1
                  ? 'Tự động'
                  : hlsLevels.find((l) => l.index === selectedLevel)?.label || 'HD'}
              </span>
            </button>
          )}
          <button
            onClick={() => setSubBg(!subBg)}
            className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-white/10"
          >
            <span>Nền đen phụ đề</span>
            <span className="font-bold text-[#F5C451]">{subBg ? 'Bật' : 'Chỉ chữ'}</span>
          </button>
          <button
            onClick={() =>
              setSubColor((c) => (c === '#FFFFFF' ? '#F5C451' : c === '#F5C451' ? '#67E8F9' : '#FFFFFF'))
            }
            className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-white/10"
          >
            <span>Màu phụ đề</span>
            <span className="font-bold text-[#F5C451]">
              {subColor === '#FFFFFF' ? 'Trắng' : subColor === '#F5C451' ? 'Vàng' : 'Xanh'}
            </span>
          </button>
          <button
            onClick={() => setSubSize((s) => (s >= 26 ? 14 : s + 4))}
            className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-white/10"
          >
            <span>Cỡ chữ phụ đề</span>
            <span className="font-bold text-[#F5C451]">{subSize}px</span>
          </button>
          <button
            onClick={() => {
              const next = speed >= 2 ? 0.75 : speed + 0.25
              setSpeed(next)
              if (videoRef.current) videoRef.current.playbackRate = next
            }}
            className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-white/10"
          >
            <span>Tốc độ phát</span>
            <span className="font-bold text-[#F5C451]">{speed}x</span>
          </button>
          <button
            onClick={() => {
              const next = !autoNext
              setAutoNext(next)
              setAutoNextEnabled(movie.slug, next)
            }}
            className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-white/10"
          >
            <span>Tự chuyển tập</span>
            <span className="font-bold text-[#F5C451]">{autoNext ? 'Bật' : 'Tắt'}</span>
          </button>
          <button
            onClick={() => setCinemaMode(!cinemaMode)}
            className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-white/10"
          >
            <span>Chế độ Rạp phim</span>
            <span className="font-bold text-[#F5C451]">{cinemaMode ? 'Bật' : 'Tắt'}</span>
          </button>
        </div>
      )}

      {/* Episode Picker Drawer */}
      {showEpisodes && (
        <div className="absolute bottom-20 right-4 z-30 max-h-72 w-72 overflow-y-auto rounded-2xl border border-white/15 bg-[#141724]/95 p-3 shadow-2xl">
          <p className="mb-2 text-xs font-bold text-white/70">Danh sách tập ({episodes.length})</p>
          <div className="grid grid-cols-4 gap-1.5">
            {episodes.map((ep, idx) => (
              <button
                key={ep.slug + idx}
                onClick={() => {
                  setEpIdx(idx)
                  setShowEpisodes(false)
                }}
                className={`rounded-lg py-1.5 text-xs font-semibold ${
                  idx === epIdx
                    ? 'bg-[#F5C451] text-[#0A0A14]'
                    : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                {ep.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
