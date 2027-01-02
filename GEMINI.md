---
description: Core architectural constraints for lumiplay-web (Cloudflare Worker + React PWA) multi-source failover, poster/badge hygiene, and 1:1 Android/TV sync.
---

# LumiPlay Web & Cloudflare Edge — Architecture Rules

## 1. Zero Single-Point-of-Failure (Multi-Source Catalog & Bundle Failover)
- Never bind any Home recommendation section, Browse (`Khám phá`) tab/filter, or Cloudflare Worker `/api/movie-bundle` primary lookup exclusively to a single upstream source (`vsmov.com` / `N1`).
- Every Home recommendation row (`Hero`, `Mới Cập Nhật`, `Đang Thịnh Hành`, `Phim Bộ`, `Phim Lẻ`, `Hoạt Hình`) and unfiltered `Khám phá` listing MUST interleave and deduplicate across multiple active sources (`N1–N7`) simultaneously, never relying on a single source's response size.
- Source health checks (`/api/catalog-health` and `/api/detect-domain`) MUST probe each source's real movie API endpoint (not empty SPA HTML shells), automatically fail over to configured `subSources` mirrors before marking a source offline, and coalesce requests at the Edge (60s TTL) to avoid upstream `HTTP 429` rate-limit stampedes.
- Never overwrite Cloudflare D1 Admin source configurations (`/api/config/sources`) with static `/sources.json` defaults.
- Every catalog query MUST automatically fail over to healthy secondary sources (`PhimAPI` `N2`, `RoPhim` `N7`, `Cobephim` `N5`, `NguonC` `N3`) whenever `N1` returns `5xx`, times out, or returns empty results, and automatically resume using `N1` when it recovers.
- In `/api/movie-bundle`, if the requested `src` fails (`null` / 0 servers), immediately promote the first succeeding parallel lookup (`N2` / `N3` / `N4`) as primary metadata so Vietnamese titles, years, and cross-source `N5`/`N7` matching remain 100% accurate.
- If an upstream CORS-enabled source (`vsmov.com` / `N1`) rate-limits Cloudflare Worker egress IPs (`HTTP 429`), `DetailView` must automatically recover `N1` via direct browser-IP fetch (`getVsmovDetailDirect`).

## 2. Poster Integrity & Episode Badge Hygiene
- HTML movie-card regexes (`MotPhim`, `MePhim`) MUST strictly stay within the same `<a ...>...</a>` element (`(?:(?!<\/a>|<\/li>)[\s\S])`) so title-only anchors never cross card boundaries and steal the next movie's poster.
- Rewrite TMDB-hashed `vsmov.(com|me)/storage/images/...` URLs directly to `https://image.tmdb.org/t/p/w342/<hash>` (~16KB, zero 404/429), and cache `/api/proxy` image/JSON `200 OK` responses via Cloudflare `caches.default` + `ctx.waitUntil` (never cache `4xx`/`5xx`).
- Route ISP-blocked poster/backdrop domains through `/api/proxy?url=...` so 4G/5G carriers never block images.
- Never emit `MovieItem` entries with blank `posterUrl` or dead image CDNs (such as `cdn.phimsrv.com` 404s) into Home/Browse pools when valid-poster sources exist; `dedupeMovies` must score valid live posters highest.
- Always format episode badges via `formatEpisodeBadge()` so values already starting with `Tập` or equal to `Full` never render as `Tập Tập X` or `Tập Full`.
- Never display `Trailer / Bản xem trước` button labels — always show `Xem Ngay`.

## 3. 4G/5G Playback & Native Controls
- Tunnel ISP-blocked HLS CDNs (`*.streamvsmov.com`) through `/api/hls` (rewriting nested `.m3u8` and segments + stripping fake PNG `0x47` headers at the Edge), while keeping Vietnam-GeoIP-locked CDNs (`*.phim1280.tv`) direct from the user's Vietnam IP.
- Do not auto-switch the user's selected source on a short watchdog timer; stay on the user's chosen source unless they switch manually.

## 4. Strict 3-Platform Sync
- Keep all features, source codes (`N1–N7`), admin-only source management, login-required Favorites (no local guest favorites), 5h guest watch history, clean actor-free Detail layout (`Phim Liên Quan`), and `TV_DOWNLOADER_CODE` synced 1:1 with `vsmov-android-tv`.
