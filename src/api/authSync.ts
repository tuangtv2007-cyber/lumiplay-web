import type { ApiSourceConfig, MovieItem, WatchHistoryItem } from '../types/movie'

export interface AuthUser {
  id: string
  username: string
  displayName: string
  role: 'admin' | 'user'
  quickCode: string
}

const TOKEN_KEY = 'lumiplay_auth_token_v1'
const USER_KEY = 'lumiplay_auth_user_v1'

export function getAuthToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) || ''
  } catch {
    return ''
  }
}

export function getSavedUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY)
    return raw ? (JSON.parse(raw) as AuthUser) : null
  } catch {
    return null
  }
}

export function saveAuthSession(token: string, user: AuthUser) {
  try {
    localStorage.setItem(TOKEN_KEY, token)
    localStorage.setItem(USER_KEY, JSON.stringify(user))
  } catch {
    // ignore
  }
}

export function clearAuthSession() {
  try {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(USER_KEY)
    localStorage.removeItem('lumiplay_favorites')
  } catch {
    // ignore
  }
}

async function authFetch<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const token = getAuthToken()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((opts.headers as Record<string, string>) || {}),
  }
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(path, { ...opts, headers })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data?.error || `Lỗi ${res.status}`)
  }
  return data as T
}

export async function registerAccount(username: string, password: string, displayName: string) {
  const data = await authFetch<{ token: string; user: AuthUser }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username, password, displayName }),
  })
  saveAuthSession(data.token, data.user)
  return data.user
}

export async function loginAccount(username: string, password: string) {
  const data = await authFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  })
  saveAuthSession(data.token, data.user)
  return data.user
}

export async function quickLoginWithCode(code: string) {
  const data = await authFetch<{ token: string; user: AuthUser }>('/api/auth/quick-login', {
    method: 'POST',
    body: JSON.stringify({ code }),
  })
  saveAuthSession(data.token, data.user)
  return data.user
}

export async function fetchCurrentUser(): Promise<AuthUser | null> {
  if (!getAuthToken()) return null
  try {
    const data = await authFetch<{ user: AuthUser }>('/api/auth/me')
    localStorage.setItem(USER_KEY, JSON.stringify(data.user))
    return data.user
  } catch {
    clearAuthSession()
    return null
  }
}

export async function rotateQuickCode(): Promise<string> {
  const data = await authFetch<{ quickCode: string }>('/api/auth/rotate-code', { method: 'POST' })
  const u = getSavedUser()
  if (u) localStorage.setItem(USER_KEY, JSON.stringify({ ...u, quickCode: data.quickCode }))
  return data.quickCode
}

export async function logoutAccount() {
  try {
    if (getAuthToken()) await authFetch('/api/auth/logout', { method: 'POST' })
  } catch {
    // ignore
  }
  clearAuthSession()
}

export async function pullCloudUserData(): Promise<{ history: WatchHistoryItem[]; favorites: MovieItem[] } | null> {
  if (!getAuthToken()) return null
  try {
    return await authFetch<{ history: WatchHistoryItem[]; favorites: MovieItem[] }>('/api/sync/data')
  } catch {
    return null
  }
}

export function pushCloudHistory(items: WatchHistoryItem[]) {
  if (!getAuthToken() || items.length === 0) return
  authFetch('/api/sync/history', { method: 'POST', body: JSON.stringify({ items }) }).catch(() => {})
}

export function clearCloudHistory() {
  if (!getAuthToken()) return
  authFetch('/api/sync/history', { method: 'DELETE' }).catch(() => {})
}

export function removeCloudHistoryItem(slug: string) {
  if (!getAuthToken() || !slug) return
  authFetch(`/api/sync/history?slug=${encodeURIComponent(slug)}`, { method: 'DELETE' }).catch(() => {})
}

export function pushCloudFavorite(action: 'add' | 'remove', movie: MovieItem) {
  if (!getAuthToken()) return
  authFetch('/api/sync/favorite', {
    method: 'POST',
    body: JSON.stringify(action === 'remove' ? { action: 'remove', slug: movie.slug } : { action: 'add', movie }),
  }).catch(() => {})
}

export function pushCloudFavoritesBatch(items: MovieItem[]) {
  if (!getAuthToken() || items.length === 0) return
  authFetch('/api/sync/favorite', { method: 'POST', body: JSON.stringify({ items }) }).catch(() => {})
}

export async function fetchCloudAdminSources(): Promise<ApiSourceConfig[] | null> {
  try {
    const data = await authFetch<{ sources: ApiSourceConfig[] | null }>('/api/config/sources')
    return Array.isArray(data.sources) && data.sources.length > 0 ? data.sources : null
  } catch {
    return null
  }
}

export async function saveCloudAdminSources(sources: ApiSourceConfig[]): Promise<boolean> {
  if (!getAuthToken()) return false
  try {
    await authFetch('/api/admin/sources', { method: 'POST', body: JSON.stringify({ sources }) })
    return true
  } catch {
    return false
  }
}
