import { useState, useRef, useEffect } from 'react'
import { Loader2 } from 'lucide-react'
import { Capacitor } from '@capacitor/core'
import { CapacitorUpdater } from '@capgo/capacitor-updater'
import { useUi } from '../store'
import { Dialog } from './ui/Dialog'
import { Button } from './ui/Button'
import {
  syncUserCloud, forcePushCloud, forcePullCloud, getDeviceId, selfDestruct,
  downloadBackupJson, copyBackupJson, restoreBackupJson
} from '../sync'
import { loginWithGoogle } from '../auth'
import { verifyBiometric } from '../webauthn'

const inputCls =
  'w-full min-h-[44px] rounded-2xl border border-slate-200 bg-surface px-3.5 text-base font-semibold text-ink outline-none focus:border-primary'

export default function SecuritySection({ notify }: { notify: (m: string) => void }) {
  const { user, setUser, setIsUnlocked } = useUi()
  const [busy, setBusy] = useState(false)
  const [syncBusy, setSyncBusy] = useState(false)
  const [lastSyncTime, setLastSyncTime] = useState<number>(
    Number(localStorage.getItem('doctoid_last_push') ?? 0)
  )
  const [bioOn, setBioOn] = useState(localStorage.getItem('doctoid_bio_enabled') === 'true')
  const [pinInput, setPinInput] = useState('')
  const [hasPin, setHasPin] = useState(!!localStorage.getItem('doctoid_screen_pin'))
  const [showPinSetup, setShowPinSetup] = useState(false)
  const [otaChecking, setOtaChecking] = useState(false)
  const [otaInfo, setOtaInfo] = useState<{ current: string; remote?: string; status?: string; notes?: string } | null>(null)
  const [otaManifest, setOtaManifest] = useState<any | null>(null)
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null)
  const [otaError, setOtaError] = useState('')
  const [confirmPushOpen, setConfirmPushOpen] = useState(false)
  const [pendingRestoreText, setPendingRestoreText] = useState<string | null>(null)
  const [confirmWipeOpen, setConfirmWipeOpen] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const currentVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.1.0'
  const isNative = Capacitor.isNativePlatform()

  // Listener progres Capgo di native Android
  useEffect(() => {
    if (!isNative) return
    let listener: any
    CapacitorUpdater.addListener('download', (info: { percent: number }) => {
      setDownloadProgress(Math.round(info.percent))
    }).then((l) => { listener = l })
    return () => {
      if (listener) listener.remove()
    }
  }, [isNative])

  const handleCheckOta = async () => {
    setOtaChecking(true)
    setOtaError('')
    try {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 10000)
      const res = await fetch(`https://docto-id.web.app/ota/version.json?t=${Date.now()}`, {
        cache: 'no-store',
        signal: controller.signal,
      })
      clearTimeout(timeoutId)

      if (!res.ok) throw new Error(`HTTP ${res.status}: Gagal mengakses server hosting.`)
      const data = await res.json()
      if (data.ota_version) {
        if (data.ota_version !== currentVersion) {
          setOtaManifest(data)
          setOtaInfo({
            current: currentVersion,
            remote: data.ota_version,
            status: `Pembaruan v${data.ota_version} tersedia di Cloud.`,
            notes: data.release_notes,
          })
          localStorage.removeItem('doctoid_dismissed_ota')
          window.dispatchEvent(new CustomEvent('doctoid_trigger_ota', { detail: data }))
          notify(`Pembaruan v${data.ota_version} tersedia`)
        } else {
          setOtaManifest(null)
          setOtaInfo({
            current: currentVersion,
            remote: data.ota_version,
            status: `Aplikasi sudah versi terbaru (v${currentVersion}).`,
          })
          notify(`Aplikasi sudah versi terbaru (v${currentVersion})`)
        }
      }
    } catch (e: any) {
      const msg = e.name === 'AbortError' ? 'Koneksi timeout (server lambat merespon).' : e.message || 'Periksa koneksi internet.'
      setOtaError(msg)
      notify(`Gagal cek pembaruan: ${msg}`)
    } finally {
      setOtaChecking(false)
    }
  }

  const handleDirectInstallOta = async () => {
    if (!otaManifest) return
    setOtaError('')

    // Jika jalur APK
    if (otaManifest.is_apk || !otaManifest.ota_url.toLowerCase().endsWith('.zip')) {
      window.open(otaManifest.ota_url, '_blank')
      return
    }

    // Web / PWA: Refresh service worker
    if (!isNative) {
      setDownloadProgress(0)
      const reg = await navigator.serviceWorker?.getRegistration()
      if (reg?.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' })
      setDownloadProgress(100)
      setTimeout(() => {
        window.location.reload()
      }, 500)
      return
    }

    // Native APK
    try {
      setDownloadProgress(0)
      const bundle = await CapacitorUpdater.download({
        url: otaManifest.ota_url,
        version: otaManifest.ota_version,
      })
      setDownloadProgress(100)
      await new Promise((resolve) => setTimeout(resolve, 600))
      await CapacitorUpdater.set(bundle)
    } catch (err: any) {
      console.error('OTA Install error:', err)
      setDownloadProgress(null)
      setOtaError(err.message || 'Gagal mengunduh bundle update.')
      notify(`Gagal memasang update: ${err.message || 'Error'}`)
    }
  }

  const toggleBio = async () => {
    if (bioOn) {
      localStorage.removeItem('doctoid_bio_enabled')
      setBioOn(false)
      return notify('Kunci biometrik dimatikan.')
    }
    const ok = await verifyBiometric()
    if (!ok) return notify('Verifikasi biometrik gagal atau dibatalkan.')
    localStorage.setItem('doctoid_bio_enabled', 'true')
    setBioOn(true)
    notify('Kunci biometrik diaktifkan')
  }

  const handleSavePin = () => {
    if (pinInput.trim().length < 4) {
      return notify('PIN minimal 4 digit.')
    }
    localStorage.setItem('doctoid_screen_pin', pinInput.trim())
    setHasPin(true)
    setShowPinSetup(false)
    setPinInput('')
    notify('PIN layar disimpan')
  }

  const handleRemovePin = () => {
    localStorage.removeItem('doctoid_screen_pin')
    setHasPin(false)
    setShowPinSetup(false)
    notify('PIN layar dihapus')
  }

  const handleLoginGoogle = async () => {
    setBusy(true)
    try {
      const loggedUser = await loginWithGoogle()
      setUser(loggedUser)
      notify(`Masuk sebagai ${loggedUser.displayName || loggedUser.email}`)
      await syncUserCloud(loggedUser.uid)
    } catch (e: any) {
      if (
        e?.code === 'auth/popup-closed-by-user' ||
        e?.code === 'auth/cancelled-popup-request' ||
        e?.message?.includes('closed-by-user') ||
        e?.message?.includes('cancel') ||
        e?.message?.includes('Cancel')
      ) {
        notify('Pemilihan akun Google dibatalkan.')
      } else {
        notify(`Gagal login: ${e.message}`)
      }
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    const handleSyncEvent = () => {
      setLastSyncTime(Number(localStorage.getItem('doctoid_last_push') ?? 0))
    }
    window.addEventListener('doctoid_data_synced', handleSyncEvent)
    return () => window.removeEventListener('doctoid_data_synced', handleSyncEvent)
  }, [])

  const handleForcePull = async () => {
    if (!user) return
    setSyncBusy(true)
    try {
      const res = await forcePullCloud(user.uid)
      if (res.success) {
        setLastSyncTime(Number(localStorage.getItem('doctoid_last_push') ?? Date.now()))
        notify(res.message)
      } else {
        notify(`Gagal tarik cloud: ${res.message}`)
      }
    } catch (err: any) {
      notify(`Gagal tarik cloud: ${err.message || 'Error'}`)
    } finally {
      setSyncBusy(false)
    }
  }

  const executeForcePush = async () => {
    if (!user) return
    setConfirmPushOpen(false)
    setSyncBusy(true)
    try {
      await forcePushCloud(user.uid)
      setLastSyncTime(Number(localStorage.getItem('doctoid_last_push') ?? Date.now()))
      notify('Data lokal dikirim ke Cloud')
    } catch (err: any) {
      notify(`Gagal kirim cloud: ${err.message || 'Error'}`)
    } finally {
      setSyncBusy(false)
    }
  }

  const handleExportBackup = async () => {
    try {
      const res = await downloadBackupJson()
      if (res && res.message) {
        notify(res.message.replace(/\s*✓/g, ''))
      } else {
        notify('Cadangan data diekspor')
      }
    } catch (e: any) {
      notify(`Gagal membuat cadangan: ${e.message}`)
    }
  }

  const handleCopyBackup = async () => {
    try {
      const ok = await copyBackupJson()
      if (ok) {
        notify('JSON cadangan disalin ke clipboard')
      } else {
        notify('Gagal menyalin ke clipboard.')
      }
    } catch (e: any) {
      notify(`Gagal menyalin cadangan: ${e.message}`)
    }
  }

  const handleImportBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (evt) => {
      const text = evt.target?.result as string
      if (text) setPendingRestoreText(text)
    }
    reader.readAsText(file)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const executeRestoreBackup = async () => {
    if (!pendingRestoreText) return
    const text = pendingRestoreText
    setPendingRestoreText(null)
    const res = await restoreBackupJson(text)
    notify(res.message.replace(/\s*✓/g, ''))
  }

  const executeWipeLocal = async () => {
    setConfirmWipeOpen(false)
    await selfDestruct()
  }

  return (
    <div className="space-y-4">
      {/* 1. Sinkronisasi Cloud */}
      <section className="glass-card rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-lg font-bold text-ink">Sinkronisasi Cloud</h3>
          <span
            className={`px-3 py-1 rounded-full text-base font-bold ${
              user ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'
            }`}
          >
            {user ? 'Terhubung' : 'Offline'}
          </span>
        </div>

        {user ? (
          <>
            <div className="flex items-center gap-3">
              {user.photoURL ? (
                <img src={user.photoURL} alt="Avatar" className="size-11 rounded-2xl object-cover" />
              ) : (
                <div className="size-11 rounded-2xl bg-primary/15 flex items-center justify-center font-bold text-primary text-base">
                  {user.displayName?.[0] || 'D'}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-base font-bold text-ink truncate">{user.displayName || 'Dokter'}</p>
                <p className="text-base text-ink-muted truncate">{user.email}</p>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-base text-ink-muted">
                <span>
                  Perangkat: <span className="font-mono font-semibold text-ink">{getDeviceId().slice(0, 8)}</span>
                </span>
                <span>
                  Terakhir:{' '}
                  <span className="font-semibold text-ink">
                    {lastSyncTime
                      ? new Date(lastSyncTime).toLocaleTimeString('id-ID', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : 'Baru saja'}
                  </span>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleForcePull}
                  disabled={syncBusy}
                  className="min-h-[44px] flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-surface hover:bg-slate-200/80 text-ink px-4 text-base font-bold transition-colors disabled:opacity-50"
                >
                  {syncBusy ? <Loader2 size={16} className="animate-spin text-primary" /> : null}
                  <span>Tarik dari Cloud</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmPushOpen(true)}
                  disabled={syncBusy}
                  className="min-h-[44px] flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-primary/10 hover:bg-primary/20 text-primary-deep px-4 text-base font-bold transition-colors disabled:opacity-50"
                >
                  {syncBusy ? <Loader2 size={16} className="animate-spin text-primary" /> : null}
                  <span>Kirim ke Cloud</span>
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <p className="text-base text-ink-muted leading-relaxed">
              Masuk dengan akun Google agar data pasien dan pengaturan otomatis tersinkronisasi antar perangkat.
            </p>
            <Button onClick={handleLoginGoogle} isLoading={busy} className="w-full">
              Masuk dengan Google
            </Button>
          </div>
        )}
      </section>

      {/* 2. Kunci Layar */}
      <section className="glass-card rounded-3xl p-5 space-y-4">
        <div className="space-y-1">
          <h3 className="text-lg font-bold text-ink">Kunci Layar</h3>
          <p className="text-base text-ink-muted leading-relaxed">
            Lindungi riwayat pasien saat perangkat tidak digunakan.
          </p>
        </div>

        <div className="border-t border-slate-200 pt-4 flex items-center justify-between gap-3">
          <span className="text-base font-semibold text-ink">Sidik Jari / Face ID</span>
          <button
            type="button"
            onClick={toggleBio}
            className={`min-h-[44px] px-4 rounded-2xl text-base font-bold cursor-pointer transition-colors ${
              bioOn
                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                : 'bg-surface text-ink-muted hover:text-ink'
            }`}
          >
            {bioOn ? 'Aktif' : 'Nonaktif'}
          </button>
        </div>

        <div className="border-t border-slate-200 pt-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-base font-semibold text-ink">PIN Layar</span>
            <span className="text-base text-ink-muted">
              {hasPin ? 'Terpasang' : 'Belum ada PIN'}
            </span>
          </div>

          {showPinSetup ? (
            <div className="space-y-2.5 animate-in fade-in">
              <input
                type="password"
                inputMode="numeric"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="4-6 digit PIN baru"
                className={inputCls + ' text-center tracking-[0.3em] font-bold'}
              />
              <div className="flex gap-2">
                <Button onClick={handleSavePin} className="flex-1">
                  Simpan PIN
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setShowPinSetup(false)
                    setPinInput('')
                  }}
                >
                  Batal
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowPinSetup(true)}
                className="min-h-[44px] cursor-pointer rounded-2xl bg-surface hover:bg-slate-200/80 px-4 text-base font-bold text-ink transition-colors"
              >
                {hasPin ? 'Ganti PIN' : 'Buat PIN'}
              </button>
              {hasPin && (
                <button
                  type="button"
                  onClick={handleRemovePin}
                  className="min-h-[44px] cursor-pointer rounded-2xl bg-rose-50 hover:bg-rose-100 px-4 text-base font-bold text-rose-600 transition-colors"
                >
                  Hapus PIN
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (!bioOn && !hasPin) {
                    notify('Aktifkan biometrik atau buat PIN terlebih dahulu.')
                    setShowPinSetup(true)
                    return
                  }
                  setIsUnlocked(false)
                }}
                className="min-h-[44px] cursor-pointer rounded-2xl bg-surface hover:bg-slate-200/80 px-4 text-base font-bold text-ink-muted hover:text-ink transition-colors"
              >
                Kunci Sekarang
              </button>
            </div>
          )}
        </div>
      </section>

      {/* 3. Cadangan Data & Pembaruan Aplikasi */}
      <section className="glass-card rounded-3xl p-5 space-y-5">
        <div className="space-y-3">
          <div className="space-y-1">
            <h3 className="text-lg font-bold text-ink">Cadangan Data</h3>
            <p className="text-base text-ink-muted leading-relaxed">
              Ekspor atau pulihkan data pasien dan pengaturan dalam format JSON.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportBackup}
              className="min-h-[44px] cursor-pointer rounded-2xl bg-primary/10 hover:bg-primary/20 text-primary-deep px-4 text-base font-bold transition-colors"
            >
              Unduh JSON
            </button>
            <button
              type="button"
              onClick={handleCopyBackup}
              className="min-h-[44px] cursor-pointer rounded-2xl bg-surface hover:bg-slate-200/80 text-ink px-4 text-base font-bold transition-colors"
            >
              Salin JSON
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] cursor-pointer rounded-2xl bg-surface hover:bg-slate-200/80 text-ink px-4 text-base font-bold transition-colors"
            >
              Pulihkan File
            </button>
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleImportBackupFile}
              accept=".json,application/json"
              className="hidden"
            />
          </div>
        </div>

        <div className="border-t border-slate-200 pt-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-lg font-bold text-ink">Pembaruan Aplikasi</h3>
            <span className="text-base font-mono font-bold text-primary">
              v{currentVersion}
            </span>
          </div>

          {otaInfo && (
            <div className="space-y-2.5 text-base animate-in fade-in">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold text-ink">{otaInfo.status}</p>
                {otaInfo.remote && (
                  <span className="font-mono font-bold text-primary">v{otaInfo.remote}</span>
                )}
              </div>

              {otaInfo.notes && (
                <p className="text-ink-muted leading-relaxed">{otaInfo.notes}</p>
              )}

              {otaManifest && downloadProgress === null && (
                <Button onClick={handleDirectInstallOta} className="w-full">
                  Pasang Pembaruan v{otaManifest.ota_version}
                </Button>
              )}

              {downloadProgress !== null && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-base font-bold text-ink">
                    <span className="text-ink-muted">
                      {downloadProgress >= 100 ? 'Memuat ulang...' : 'Mengunduh pembaruan...'}
                    </span>
                    <span className="tabular-nums font-mono text-primary">{downloadProgress}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-surface">
                    <div
                      className="h-full rounded-full bg-primary transition-[width] duration-75"
                      style={{ width: `${Math.min(100, Math.max(downloadProgress, 5))}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {otaError && (
            <p className="text-base font-semibold text-rose-600">{otaError}</p>
          )}

          <button
            type="button"
            onClick={handleCheckOta}
            disabled={otaChecking || downloadProgress !== null}
            className="min-h-[44px] flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-surface hover:bg-slate-200/80 text-ink px-4 text-base font-bold transition-colors disabled:opacity-50"
          >
            {otaChecking ? <Loader2 size={16} className="animate-spin text-primary" /> : null}
            <span>Cek Pembaruan</span>
          </button>

          <div className="border-t border-slate-200 pt-4 space-y-1.5 text-xs text-ink-muted leading-relaxed">
            <p className="font-bold text-ink text-sm">Tentang &amp; Atribusi Aset Anatomi</p>
            <p>
              Peta anatomi klinis menggunakan aset vektor{' '}
              <a
                href="https://github.com/ebi-gene-expression-group/anatomogram"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline"
              >
                EMBL-EBI Anatomogram
              </a>{' '}
              (CC BY 4.0) dan{' '}
              <a
                href="https://github.com/eslamelfateh/react-native-body-parts-anatomy"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline"
              >
                Body Parts Anatomy
              </a>{' '}
              (MIT).
            </p>
          </div>
        </div>
      </section>

      {/* 4. Reset Data Perangkat */}
      <section className="glass-card rounded-3xl p-5 space-y-3">
        <div className="space-y-1">
          <h3 className="text-lg font-bold text-ink">Data Lokal Perangkat</h3>
          <p className="text-base text-ink-muted leading-relaxed">
            Hapus seluruh data yang tersimpan di perangkat ini. Data yang sudah tersinkronisasi ke Google Cloud tetap aman.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setConfirmWipeOpen(true)}
          className="min-h-[44px] cursor-pointer rounded-2xl bg-rose-50 px-4 text-base font-bold text-rose-600 hover:bg-rose-100 transition-colors"
        >
          Hapus Data Lokal
        </button>
      </section>

      <Dialog
        open={confirmPushOpen}
        onClose={() => setConfirmPushOpen(false)}
        title="Kirim data lokal ke Cloud?"
        description="Seluruh data lokal di perangkat ini akan menggantikan data cadangan di Google Cloud Anda."
        confirmLabel="Kirim ke Cloud"
        cancelLabel="Batal"
        onConfirm={executeForcePush}
      />

      <Dialog
        open={!!pendingRestoreText}
        onClose={() => setPendingRestoreText(null)}
        title="Pulihkan dari berkas cadangan?"
        description="Data pasien dan pengaturan saat ini akan diperbarui sesuai isi berkas JSON."
        confirmLabel="Pulihkan"
        cancelLabel="Batal"
        onConfirm={executeRestoreBackup}
      />

      <Dialog
        open={confirmWipeOpen}
        onClose={() => setConfirmWipeOpen(false)}
        title="Hapus semua data lokal?"
        description="Seluruh data di perangkat ini akan dihapus permanen. Data di Google Cloud tetap aman bila sudah disinkronkan."
        confirmLabel="Hapus Data Lokal"
        cancelLabel="Batal"
        danger
        onConfirm={executeWipeLocal}
      />
    </div>
  )
}
