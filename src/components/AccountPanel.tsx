import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Copy, LogIn, LogOut, RefreshCw, Shield, Smartphone, User, UserPlus, X } from 'lucide-react'

function sanitizeUsername(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9_.-]/g, '')
    .slice(0, 32)
}
import {
  type AuthUser,
  loginAccount,
  logoutAccount,
  pullCloudUserData,
  pushCloudFavoritesBatch,
  pushCloudHistory,
  quickLoginWithCode,
  registerAccount,
  rotateQuickCode,
} from '../api/authSync'
import { loadFavorites, loadHistory, mergeCloudDataIntoLocal } from '../store/localStore'

interface Props {
  user: AuthUser | null
  onUserChange: (u: AuthUser | null) => void
  onSynced?: () => void
  compact?: boolean
}

export function AccountPanel({ user, onUserChange, onSynced, compact }: Props) {
  const [showModal, setShowModal] = useState(false)
  const [mode, setMode] = useState<'login' | 'code' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [quickCodeInput, setQuickCodeInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [copiedCode, setCopiedCode] = useState(false)
  const [rotating, setRotating] = useState(false)
  const [syncingCloud, setSyncingCloud] = useState(false)
  const [cloudMsg, setCloudMsg] = useState('')

  const syncAfterAuth = async () => {
    const localHist = loadHistory()
    const localFavs = loadFavorites()
    pushCloudHistory(localHist)
    pushCloudFavoritesBatch(localFavs)
    const cloud = await pullCloudUserData()
    if (cloud) {
      mergeCloudDataIntoLocal(cloud.history, cloud.favorites)
    }
    onSynced?.()
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      const u =
        mode === 'register'
          ? await registerAccount(username, password, displayName || username)
          : mode === 'code'
            ? await quickLoginWithCode(quickCodeInput)
            : await loginAccount(username, password)
      onUserChange(u)
      setShowModal(false)
      setPassword('')
      setQuickCodeInput('')
      await syncAfterAuth()
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Đăng nhập thất bại')
    } finally {
      setBusy(false)
    }
  }

  const handleManualCloudSync = async () => {
    if (syncingCloud) return
    setSyncingCloud(true)
    setCloudMsg('')
    try {
      await syncAfterAuth()
      setCloudMsg('Đã đồng bộ lịch sử & yêu thích lên đám mây!')
    } catch {
      setCloudMsg('Không thể đồng bộ lúc này.')
    } finally {
      setSyncingCloud(false)
    }
  }

  const handleRotateCode = async () => {
    if (rotating || !user) return
    setRotating(true)
    try {
      const newCode = await rotateQuickCode()
      onUserChange({ ...user, quickCode: newCode })
    } finally {
      setRotating(false)
    }
  }

  const handleLogout = async () => {
    await logoutAccount()
    onUserChange(null)
    onSynced?.()
  }

  return (
    <>
      {user ? (
        <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-[#161A2B] to-[#111422] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#F5C451]/15 text-[#F5C451] ring-1 ring-[#F5C451]/40">
                {user.role === 'admin' ? <Shield size={20} /> : <User size={20} />}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-white sm:text-base">{user.displayName}</span>
                  {user.role === 'admin' && (
                    <span className="rounded-md bg-[#F5C451] px-1.5 py-0.5 text-[10px] font-extrabold text-[#0A0A14]">
                      ADMIN
                    </span>
                  )}
                </div>
                <p className="flex items-center gap-1.5 text-xs text-white/55">
                  <span>@{user.username}</span>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1 text-emerald-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Tự động đồng bộ
                  </span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-500/15 px-3 py-2 text-xs font-semibold text-red-300 transition hover:bg-red-500/25"
              >
                <LogOut size={14} />
                Đăng xuất
              </button>
            </div>
          </div>

          {!compact && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0A0A14]/70 px-3.5 py-3">
              <div className="flex items-center gap-2.5">
                <Smartphone size={18} className="text-[#F5C451]" />
                <div>
                  <p className="text-[11px] font-semibold text-white/80">Mã đăng nhập nhanh trên App / Android TV</p>
                  <p className="text-[11px] text-white/45">Nhập mã 4 số này trong App để liên kết ngay tài khoản</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-lg bg-[#F5C451]/15 px-3 py-1.5 font-mono text-lg font-extrabold tracking-[0.25em] text-[#F5C451] ring-1 ring-[#F5C451]/40">
                  {user.quickCode}
                </span>
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(user.quickCode)
                    setCopiedCode(true)
                    window.setTimeout(() => setCopiedCode(false), 1800)
                  }}
                  className="rounded-lg bg-white/10 p-2 text-white hover:bg-white/20"
                  title="Sao chép mã"
                >
                  {copiedCode ? <Check size={15} className="text-emerald-400" /> : <Copy size={15} />}
                </button>
                <button
                  onClick={handleRotateCode}
                  disabled={rotating}
                  className="rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-white/80 hover:bg-white/20"
                >
                  Đổi mã
                </button>
              </div>
            </div>
          )}

          {cloudMsg && <p className="mt-2 text-xs text-emerald-400">{cloudMsg}</p>}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#121524] p-4">
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-xs font-semibold text-white/90">
              Khuyến nghị đăng nhập tài khoản (không bắt buộc)
            </p>
            <p className="text-[11px] leading-relaxed text-white/55">
              Bạn vẫn xem phim bình thường không cần tài khoản (lịch sử xem tạm lưu 5 giờ). Đăng nhập để lưu vĩnh viễn lịch sử, phim yêu thích và đồng bộ qua mã 4 số lên App Điện thoại & Android TV.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              onClick={() => {
                setMode('login')
                setErr('')
                setShowModal(true)
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#F5C451] px-4 py-2 text-xs font-extrabold text-[#0A0A14] transition hover:brightness-110"
            >
              <LogIn size={14} /> Đăng nhập
            </button>
            <button
              onClick={() => {
                setMode('register')
                setErr('')
                setShowModal(true)
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              <UserPlus size={14} /> Tạo tài khoản
            </button>
          </div>
        </div>
      )}

      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setShowModal(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#121524] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">
                {mode === 'login' ? 'Đăng nhập LumiPlay' : mode === 'code' ? 'Đăng nhập bằng Mã 4 số' : 'Tạo tài khoản LumiPlay'}
              </h3>
              <button onClick={() => setShowModal(false)} className="rounded-lg p-1 text-white/60 hover:bg-white/10 hover:text-white">
                <X size={18} />
              </button>
            </div>
            <p className="mt-1 text-[11px] text-white/50">
              {mode === 'register'
                ? 'Bạn có thể tạo tài khoản để lưu yêu thích và lịch sử xem của bạn. Nếu không muốn tạo tài khoản cũng vẫn có thể vào xem bình thường được.'
                : 'Đăng nhập để đồng bộ lịch sử xem & phim yêu thích trên mọi thiết bị.'}
            </p>

            {mode !== 'register' && (
            <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl bg-[#0A0A14] p-1">
              <button
                type="button"
                onClick={() => { setMode('login'); setErr('') }}
                className={`rounded-lg py-1.5 text-xs font-bold transition ${
                  mode === 'login' ? 'bg-[#F5C451] text-[#0A0A14]' : 'text-white/65 hover:text-white'
                }`}
              >
                Tài khoản & MK
              </button>
              <button
                type="button"
                onClick={() => { setMode('code'); setErr('') }}
                className={`rounded-lg py-1.5 text-xs font-bold transition ${
                  mode === 'code' ? 'bg-[#F5C451] text-[#0A0A14]' : 'text-white/65 hover:text-white'
                }`}
              >
                Mã 4 số
              </button>
            </div>
            )}

            <form onSubmit={handleSubmit} className="mt-3 space-y-3">
              {mode === 'code' ? (
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-white/70">Mã đăng nhập nhanh 4 số</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    required
                    value={quickCodeInput}
                    onChange={(e) => setQuickCodeInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="VD: 4829"
                    className="w-full rounded-xl border border-white/15 bg-[#0A0A14] px-3 py-2.5 text-center font-mono text-lg font-extrabold tracking-[0.35em] text-[#F5C451] placeholder-white/25 focus:border-[#F5C451] focus:outline-none"
                  />
                </div>
              ) : (
                <>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-white/70">Tên đăng nhập (không dấu, không cách)</label>
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(sanitizeUsername(e.target.value))}
                      placeholder="vd: tuan2007"
                      className="w-full rounded-xl border border-white/15 bg-[#0A0A14] px-3 py-2.5 text-sm text-white placeholder-white/35 focus:border-[#F5C451] focus:outline-none"
                    />
                  </div>
                  {mode === 'register' && (
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-white/70">Tên hiển thị</label>
                      <input
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="vd: Anh Tuấn"
                        className="w-full rounded-xl border border-white/15 bg-[#0A0A14] px-3 py-2.5 text-sm text-white placeholder-white/35 focus:border-[#F5C451] focus:outline-none"
                      />
                    </div>
                  )}
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-white/70">Mật khẩu</label>
                    <input
                      type="password"
                      required
                      minLength={4}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Tối thiểu 4 ký tự"
                      className="w-full rounded-xl border border-white/15 bg-[#0A0A14] px-3 py-2.5 text-sm text-white placeholder-white/35 focus:border-[#F5C451] focus:outline-none"
                    />
                  </div>
                </>
              )}
              {err && <p className="text-xs font-medium text-red-400">{err}</p>}
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-[#F5C451] py-2.5 text-sm font-extrabold text-[#0A0A14] transition hover:brightness-110 disabled:opacity-50"
              >
                {busy ? 'Đang xử lý...' : mode === 'register' ? 'Tạo tài khoản' : 'Đăng nhập'}
              </button>
            </form>

            <div className="mt-4 text-center text-xs text-white/60">
              {mode === 'login' || mode === 'code' ? (
                <>
                  Chưa có tài khoản?{' '}
                  <button onClick={() => { setMode('register'); setErr('') }} className="font-bold text-[#F5C451] hover:underline">
                    Tạo ngay
                  </button>
                </>
              ) : (
                <>
                  Đã có tài khoản?{' '}
                  <button onClick={() => { setMode('login'); setErr('') }} className="font-bold text-[#F5C451] hover:underline">
                    Đăng nhập
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

interface HeaderBtnProps {
  user: AuthUser | null
  onUserChange: (u: AuthUser | null) => void
  onSynced?: () => void
  onOpenProfile: () => void
  onOpenSettings: () => void
}

export function HeaderAccountButton({ user, onUserChange, onSynced, onOpenProfile, onOpenSettings }: HeaderBtnProps) {
  const [openMenu, setOpenMenu] = useState(false)
  const [showModal, setShowModal] = useState(false)
  const [mode, setMode] = useState<'login' | 'code' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [quickCodeInput, setQuickCodeInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!openMenu) return
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpenMenu(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [openMenu])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      const u =
        mode === 'register'
          ? await registerAccount(username, password, displayName || username)
          : mode === 'code'
            ? await quickLoginWithCode(quickCodeInput)
            : await loginAccount(username, password)
      onUserChange(u)
      setShowModal(false)
      setPassword('')
      setQuickCodeInput('')
      pushCloudHistory(loadHistory())
      pushCloudFavoritesBatch(loadFavorites())
      const cloud = await pullCloudUserData()
      if (cloud) mergeCloudDataIntoLocal(cloud.history, cloud.favorites)
      onSynced?.()
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Đăng nhập thất bại')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div ref={menuRef} className="relative">
      {user ? (
        <button
          onClick={() => setOpenMenu((v) => !v)}
          className="flex items-center gap-2 rounded-xl bg-white/10 px-3 py-1.5 text-left ring-1 ring-[#F5C451]/45 transition hover:bg-white/15"
        >
          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F5C451] text-[#0A0A14]">
            {user.role === 'admin' ? <Shield size={14} /> : <User size={14} />}
          </div>
          <div className="hidden leading-tight sm:block">
            <span className="block max-w-[96px] truncate text-xs font-bold text-white">{user.displayName}</span>
            <span className="block text-[10px] font-semibold text-[#F5C451]">
              {user.role === 'admin' ? 'ADMIN' : `Mã ${user.quickCode}`}
            </span>
          </div>
        </button>
      ) : (
        <button
          onClick={() => {
            setMode('login')
            setErr('')
            setShowModal(true)
          }}
          className="flex items-center gap-1.5 rounded-xl bg-[#F5C451] px-3.5 py-2 text-xs font-extrabold text-[#0A0A14] shadow-md transition hover:brightness-110"
        >
          <User size={15} />
          <span>Đăng nhập</span>
        </button>
      )}

      {openMenu && user && (
        <div className="animate-pop-in absolute right-0 mt-2 w-64 rounded-2xl border border-white/15 bg-[#141826]/95 p-3.5 shadow-2xl backdrop-blur-xl">
          <div className="border-b border-white/10 pb-2.5">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-bold text-white">{user.displayName}</span>
              {user.role === 'admin' && (
                <span className="rounded bg-[#F5C451] px-1.5 py-0.5 text-[9px] font-extrabold text-[#0A0A14]">
                  ADMIN
                </span>
              )}
            </div>
            <p className="text-[11px] text-white/50">@{user.username}</p>
          </div>

          <div className="mt-2.5 flex items-center justify-between rounded-xl bg-[#0A0A14]/80 px-3 py-2 ring-1 ring-white/10">
            <div>
              <span className="block text-[10px] text-white/50">Mã 4 số cho App / TV</span>
              <span className="font-mono text-sm font-extrabold tracking-[0.2em] text-[#F5C451]">{user.quickCode}</span>
            </div>
            <button
              onClick={() => {
                navigator.clipboard?.writeText(user.quickCode)
                setCopied(true)
                window.setTimeout(() => setCopied(false), 1600)
              }}
              className="rounded-lg bg-white/10 p-1.5 text-white hover:bg-white/20"
              title="Sao chép mã"
            >
              {copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
            </button>
          </div>

          <div className="mt-2.5 space-y-1">
            <button
              onClick={() => {
                setOpenMenu(false)
                onOpenProfile()
              }}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-white/85 hover:bg-white/10"
            >
              <User size={14} /> Trang cá nhân & Lịch sử
            </button>
            <button
              onClick={() => {
                setOpenMenu(false)
                onOpenSettings()
              }}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-white/85 hover:bg-white/10"
            >
              <Shield size={14} /> {user.role === 'admin' ? 'Quản lý nguồn (Admin)' : 'Cài đặt'}
            </button>
            <button
              onClick={async () => {
                setOpenMenu(false)
                await logoutAccount()
                onUserChange(null)
                onSynced?.()
              }}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-red-400 hover:bg-red-500/15"
            >
              <LogOut size={14} /> Đăng xuất
            </button>
          </div>
        </div>
      )}

      {showModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
            onClick={() => setShowModal(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#121524] p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-white">
                  {mode === 'login' ? 'Đăng nhập LumiPlay' : mode === 'code' ? 'Đăng nhập bằng Mã 4 số' : 'Tạo tài khoản LumiPlay'}
                </h3>
                <button onClick={() => setShowModal(false)} className="rounded-lg p-1 text-white/60 hover:bg-white/10 hover:text-white">
                  <X size={18} />
                </button>
              </div>
              <p className="mt-1 text-[11px] text-white/50">
                {mode === 'register'
                  ? 'Bạn có thể tạo tài khoản để lưu yêu thích và lịch sử xem của bạn. Nếu không muốn tạo tài khoản cũng vẫn có thể vào xem bình thường được.'
                  : 'Đăng nhập để đồng bộ lịch sử xem & phim yêu thích trên mọi thiết bị.'}
              </p>

              {mode !== 'register' && (
              <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl bg-[#0A0A14] p-1">
                <button
                  type="button"
                  onClick={() => { setMode('login'); setErr('') }}
                  className={`rounded-lg py-1.5 text-xs font-bold transition ${
                    mode === 'login' ? 'bg-[#F5C451] text-[#0A0A14]' : 'text-white/65 hover:text-white'
                  }`}
                >
                  Tài khoản & MK
                </button>
                <button
                  type="button"
                  onClick={() => { setMode('code'); setErr('') }}
                  className={`rounded-lg py-1.5 text-xs font-bold transition ${
                    mode === 'code' ? 'bg-[#F5C451] text-[#0A0A14]' : 'text-white/65 hover:text-white'
                  }`}
                >
                  Mã 4 số
                </button>
              </div>
              )}

              <form onSubmit={handleSubmit} className="mt-3 space-y-3">
                {mode === 'code' ? (
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-white/70">Mã đăng nhập nhanh 4 số</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      required
                      value={quickCodeInput}
                      onChange={(e) => setQuickCodeInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="VD: 4829"
                      className="w-full rounded-xl border border-white/15 bg-[#0A0A14] px-3 py-2.5 text-center font-mono text-lg font-extrabold tracking-[0.35em] text-[#F5C451] placeholder-white/25 focus:border-[#F5C451] focus:outline-none"
                    />
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-white/70">Tên đăng nhập (không dấu, không cách)</label>
                      <input
                        type="text"
                        required
                        value={username}
                        onChange={(e) => setUsername(sanitizeUsername(e.target.value))}
                        placeholder="vd: tuan2007"
                        className="w-full rounded-xl border border-white/15 bg-[#0A0A14] px-3 py-2.5 text-sm text-white placeholder-white/35 focus:border-[#F5C451] focus:outline-none"
                      />
                    </div>
                    {mode === 'register' && (
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-white/70">Tên hiển thị</label>
                        <input
                          type="text"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="vd: Anh Tuấn"
                          className="w-full rounded-xl border border-white/15 bg-[#0A0A14] px-3 py-2.5 text-sm text-white placeholder-white/35 focus:border-[#F5C451] focus:outline-none"
                        />
                      </div>
                    )}
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-white/70">Mật khẩu</label>
                      <input
                        type="password"
                        required
                        minLength={4}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Tối thiểu 4 ký tự"
                        className="w-full rounded-xl border border-white/15 bg-[#0A0A14] px-3 py-2.5 text-sm text-white placeholder-white/35 focus:border-[#F5C451] focus:outline-none"
                      />
                    </div>
                  </>
                )}
                {err && <p className="text-xs font-medium text-red-400">{err}</p>}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-xl bg-[#F5C451] py-2.5 text-sm font-extrabold text-[#0A0A14] transition hover:brightness-110 disabled:opacity-50"
                >
                  {busy ? 'Đang xử lý...' : mode === 'register' ? 'Tạo tài khoản' : 'Đăng nhập'}
                </button>
              </form>
              <div className="mt-4 text-center text-xs text-white/60">
                {mode === 'login' || mode === 'code' ? (
                  <>
                    Chưa có tài khoản?{' '}
                    <button onClick={() => { setMode('register'); setErr('') }} className="font-bold text-[#F5C451] hover:underline">
                      Tạo ngay
                    </button>
                  </>
                ) : (
                  <>
                    Đã có tài khoản?{' '}
                    <button onClick={() => { setMode('login'); setErr('') }} className="font-bold text-[#F5C451] hover:underline">
                      Đăng nhập
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  )
}
