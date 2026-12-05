import { useEffect, useState } from 'react'
import { Fingerprint, KeyRound, Loader2, LogOut, X } from 'lucide-react'
import { useUi } from '../store'
import { loginWithGoogle, logoutUser } from '../auth'
import { verifyBiometric } from '../webauthn'

const inputCls =
  'w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-base outline-none focus:border-primary focus:bg-white focus:ring-2 focus:ring-primary/20 transition-colors text-center'

export default function Lock() {
  const { user, setUser, setIsUnlocked } = useUi()
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [agreedTerms, setAgreedTerms] = useState(false)
  const [showTermsModal, setShowTermsModal] = useState(false)

  const bioEnabled = localStorage.getItem('doctoid_bio_enabled') === 'true'
  const storedPin = localStorage.getItem('doctoid_screen_pin')

  // Auto-prompt biometrik saat lock screen muncul jika biometrik aktif & user sudah login
  useEffect(() => {
    if (user && bioEnabled) {
      handleBioUnlock()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  // Tutup modal S&K dengan tombol Escape & kunci scroll latar (Zero Scroll-Bleed)
  useEffect(() => {
    if (!showTermsModal) return
    const prevHtmlOverflow = document.documentElement.style.overflow
    const prevBodyOverflow = document.body.style.overflow
    document.documentElement.style.overflow = 'hidden'
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowTermsModal(false)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow
      document.body.style.overflow = prevBodyOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [showTermsModal])

  const handleGoogleLogin = async () => {
    if (!agreedTerms) {
      setErr('Centang persetujuan Syarat & Ketentuan terlebih dahulu.')
      return
    }
    setErr('')
    setBusy(true)
    try {
      const loggedUser = await loginWithGoogle()
      setUser(loggedUser)
      setIsUnlocked(true)
    } catch (e: any) {
      console.error('Google login error:', e)
      if (
        e?.code === 'auth/popup-closed-by-user' ||
        e?.code === 'auth/cancelled-popup-request' ||
        e?.message?.includes('closed-by-user') ||
        e?.message?.includes('cancel') ||
        e?.message?.includes('Cancel')
      ) {
        setErr('Pemilihan akun Google dibatalkan.')
      } else {
        setErr(e.message || 'Gagal masuk dengan akun Google. Periksa koneksi internet Anda.')
      }
    } finally {
      setBusy(false)
    }
  }

  const handleBioUnlock = async () => {
    setErr('')
    setBusy(true)
    try {
      const ok = await verifyBiometric()
      if (ok) {
        setIsUnlocked(true)
      } else {
        setErr('Verifikasi biometrik dibatalkan atau tidak cocok.')
      }
    } catch (e: any) {
      setErr(e.message || 'Biometrik tidak tersedia.')
    } finally {
      setBusy(false)
    }
  }

  const handlePinUnlock = () => {
    if (!storedPin) {
      setIsUnlocked(true)
      return
    }
    if (pin.trim() === storedPin.trim()) {
      setIsUnlocked(true)
    } else {
      setErr('PIN salah.')
      setPin('')
    }
  }

  return (
    <div className="min-h-dvh w-full bg-white lg:grid lg:grid-cols-12 select-none">
      {/* Left Brand / Editorial Panel */}
      <section className="lg:col-span-6 bg-[#F4F7FC] lg:border-r lg:border-slate-200/70 flex flex-col justify-between px-6 pt-8 sm:px-10 sm:pt-10 lg:px-12 lg:pt-12 pb-0">
        <div>
          <div className="flex items-center gap-2.5">
            <img
              src="/icon-transparent.png"
              alt="Doctoid"
              className="size-8 object-contain"
            />
            <img
              src="/logo-text.png"
              alt="Doctoid"
              className="h-5 w-auto object-contain"
            />
          </div>

          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 leading-tight mt-6 lg:mt-10 max-w-md">
            Catatan visite harian, siap dibuka kapan saja.
          </h1>
          <p className="text-base text-slate-600 leading-relaxed mt-2.5 max-w-md">
            Buku log pasien pribadi dokter untuk rawat inap, poliklinik, dan evaluasi SOAP.
          </p>
        </div>

        <div className="mt-6 lg:mt-auto flex justify-center lg:justify-start">
          <img
            src="/assets/medical-team.webp"
            alt="Tim Medis Doctoid"
            className="h-44 sm:h-52 lg:h-72 w-auto object-contain object-bottom pointer-events-none"
            loading="eager"
          />
        </div>
      </section>

      {/* Right Auth Panel */}
      <section className="lg:col-span-6 bg-white flex flex-col justify-between p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-sm mx-auto my-auto space-y-6 text-left">
          {!user ? (
            <>
              <div>
                <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
                  Masuk ke Doctoid
                </h2>
                <p className="text-base text-slate-500 mt-1">
                  Masuk dengan akun Google pribadi untuk menyinkronkan catatan antar perangkat.
                </p>
              </div>

              <label className="flex items-start gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={agreedTerms}
                  onChange={(e) => {
                    setAgreedTerms(e.target.checked)
                    if (err) setErr('')
                  }}
                  className="mt-1 size-4 rounded border-slate-300 text-primary focus:ring-primary/20 shrink-0 cursor-pointer accent-primary"
                />
                <span className="text-base leading-relaxed text-slate-600">
                  Saya menyetujui{' '}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      setShowTermsModal(true)
                    }}
                    className="font-semibold text-primary hover:underline underline-offset-2 inline cursor-pointer"
                  >
                    Syarat &amp; Ketentuan
                  </button>{' '}
                  dan memahami Doctoid sebagai buku log pribadi dokter (bukan RME faskes).
                </span>
              </label>

              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={busy}
                className="bg-primary hover:bg-primary-deep text-white h-12 w-full rounded-xl font-semibold text-base flex items-center justify-center gap-3 transition-colors cursor-pointer disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 size={18} className="animate-spin text-white" />
                ) : (
                  <span className="flex size-6 items-center justify-center rounded-full bg-white shrink-0">
                    <svg className="size-4" viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                    </svg>
                  </span>
                )}
                <span>Masuk dengan Google</span>
              </button>

              {err && (
                <p className="text-xs font-medium text-rose-600" role="alert">
                  {err}
                </p>
              )}
            </>
          ) : (
            /* State: Sudah Login (Layar Terkunci / Idle Lock) */
            <>
              <div className="flex items-center gap-3.5 border-b border-slate-100 pb-4">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Avatar'}
                    className="size-12 rounded-2xl object-cover border border-slate-200"
                  />
                ) : (
                  <div className="flex size-12 items-center justify-center rounded-2xl bg-primary text-white font-semibold text-lg shrink-0">
                    {user.displayName?.[0]?.toUpperCase() || 'D'}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-base font-semibold text-slate-900 truncate">
                    {user.displayName || 'Dokter'}
                  </p>
                  <p className="text-base text-slate-500 truncate">{user.email}</p>
                </div>
              </div>

              {bioEnabled && (
                <button
                  type="button"
                  onClick={handleBioUnlock}
                  disabled={busy}
                  className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary hover:bg-primary-deep text-base font-semibold text-white transition-colors disabled:opacity-50"
                >
                  {busy ? <Loader2 size={18} className="animate-spin" /> : <Fingerprint size={18} />}
                  <span>Buka dengan Sidik Jari / Face ID</span>
                </button>
              )}

              {storedPin ? (
                <div className="space-y-3">
                  <label className="block text-base font-semibold text-slate-700">
                    PIN Layar
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handlePinUnlock()}
                    placeholder="••••••"
                    className={inputCls + ' tracking-[0.5em] text-lg font-semibold h-12'}
                    autoFocus={!bioEnabled}
                  />
                  <button
                    type="button"
                    onClick={handlePinUnlock}
                    disabled={busy || !pin}
                    className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary hover:bg-primary-deep text-base font-semibold text-white transition-colors disabled:opacity-40"
                  >
                    <KeyRound size={16} /> Buka Kunci
                  </button>
                </div>
              ) : !bioEnabled ? (
                <div className="space-y-3">
                  <p className="text-base text-amber-800 bg-amber-50 rounded-xl p-3 border border-amber-200/70 leading-relaxed">
                    Proteksi kunci layar belum aktif. Atur PIN atau biometrik di Pengaturan.
                  </p>
                  <button
                    type="button"
                    onClick={() => setIsUnlocked(true)}
                    className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary hover:bg-primary-deep text-base font-semibold text-white transition-colors"
                  >
                    Buka Aplikasi
                  </button>
                </div>
              ) : null}

              {err && (
                <p className="text-xs font-medium text-rose-600" role="alert">
                  {err}
                </p>
              )}

              <div className="border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={async () => {
                    await logoutUser()
                    setUser(null)
                    setIsUnlocked(false)
                  }}
                  className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 text-base font-medium text-slate-500 hover:text-rose-600 transition-colors"
                >
                  <LogOut size={16} /> Ganti Akun / Keluar
                </button>
              </div>
            </>
          )}
        </div>

        <p className="text-xs text-slate-600 pt-6 w-full max-w-sm mx-auto text-left">
          Doctoid · Buku Log Klinis Pribadi
        </p>
      </section>

      {/* Modal Syarat & Ketentuan (Pernyataan Buku Log Pasien Mandiri) */}
      {showTermsModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overscroll-none touch-none"
          onClick={() => setShowTermsModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="terms-modal-title"
            className="w-full max-w-md max-h-[88dvh] flex flex-col rounded-2xl bg-white shadow-2xl p-5 sm:p-6 space-y-4 select-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 shrink-0">
              <h3 id="terms-modal-title" className="text-xl font-semibold text-slate-900">Syarat, Ketentuan &amp; Privasi</h3>
              <button
                type="button"
                aria-label="Tutup Syarat dan Ketentuan"
                onClick={() => setShowTermsModal(false)}
                className="flex size-11 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain touch-pan-y space-y-4 pr-1 text-base text-slate-700 leading-relaxed min-h-0">
              <div className="border-b border-slate-100 pb-3 space-y-1">
                <p className="font-semibold text-slate-900">Buku Log Pribadi (Bukan RME Resmi)</p>
                <p className="text-slate-600 leading-relaxed">
                  Doctoid adalah sarana buku log klinis pribadi dokter dan bukan sistem Rekam Medis Elektronik (RME) resmi faskes sebagaimana diatur dalam Permenkes No. 24 Tahun 2022.
                </p>
              </div>

              <div className="space-y-1">
                <h4 className="font-semibold text-slate-900">1. Tanggung Jawab Klinis</h4>
                <p className="text-slate-600 leading-relaxed">
                  Seluruh ringkasan AI dan saran penatalaksanaan bersifat alat bantu administratif. Diagnosis dan terapi pasien sepenuhnya merupakan tanggung jawab Dokter Penanggung Jawab Pelayanan (DPJP).
                </p>
              </div>

              <div className="space-y-1">
                <h4 className="font-semibold text-slate-900">2. Kerahasiaan Data Pasien</h4>
                <p className="text-slate-600 leading-relaxed">
                  Dokter wajib mematuhi kode etik kedokteran dan perlindungan data pribadi. Fitur sensor nama dan No. RM tersedia untuk melindungi privasi pasien.
                </p>
              </div>

              <div className="space-y-1">
                <h4 className="font-semibold text-slate-900">3. Penyimpanan &amp; Sinkronisasi</h4>
                <p className="text-slate-600 leading-relaxed">
                  Data utama tersimpan di perangkat dokter dan sinkronisasi terhubung secara terisolasi ke akun Google pribadi dokter.
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setAgreedTerms(true)
                  if (err) setErr('')
                  setShowTermsModal(false)
                }}
                className="w-full h-12 rounded-xl bg-primary hover:bg-primary-deep text-white text-base font-semibold transition-colors cursor-pointer"
              >
                Saya Mengerti &amp; Setuju
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
