import { useState, useEffect, useCallback } from 'react'
import { X } from 'lucide-react'
import { Capacitor, registerPlugin } from '@capacitor/core'
import { CapacitorUpdater } from '@capgo/capacitor-updater'
import { useBodyScrollLock } from '../utils/useBodyScrollLock'

interface OtaManifest {
  ota_version: string
  ota_url: string
  is_forced?: boolean
  is_apk?: boolean
  release_notes?: string
}

// Plugin lokal native Android: mengalirkan byte APK langsung ke PackageInstaller.Session
// Tanpa menyimpan file fisik di Downloads (zero disk residue).
const ApkInstaller = registerPlugin<any>('ApkInstaller')

function DownloadProgress({ progress, isApk }: { progress: number; isApk?: boolean }) {
  const isInstalling = progress >= 100
  return (
    <div className="w-full space-y-1.5 pt-1 text-left">
      <div className="flex items-center justify-between text-xs font-bold text-ink">
        <span className="text-ink-muted">
          {isInstalling
            ? isApk
              ? 'Mempersiapkan pemasangan APK…'
              : 'Memasang berkas & memuat ulang…'
            : isApk
              ? 'Mengunduh paket pembaruan APK…'
              : 'Mengunduh pembaruan OTA…'}
        </span>
        <span className="tabular-nums font-mono text-primary">{progress}%</span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface relative">
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-150 ease-out"
          style={{ width: `${Math.max(progress, 3)}%` }}
        />
      </div>
      {!isInstalling && (
        <p className="caption text-ink-muted text-center text-xs">
          Jangan tutup aplikasi saat proses berlangsung.
        </p>
      )}
      {isInstalling && !isApk && (
        <p className="caption text-ink-muted text-center text-xs">
          Doctoid akan otomatis dimuat ulang setelah selesai.
        </p>
      )}
    </div>
  )
}

import { DOCTOID_D_ICON } from '../assets/doctoidIconD'

function DoctoidBrandIcon({ className = 'size-14' }: { className?: string }) {
  return (
    <img
      src={DOCTOID_D_ICON}
      alt="Doctoid"
      className={`${className} object-contain shrink-0 scale-125`}
    />
  )
}

export default function UpdaterAlert() {
  const [updateAvailable, setUpdateAvailable] = useState(false)
  const [isDismissedPill, setIsDismissedPill] = useState(false)
  const [manifest, setManifest] = useState<OtaManifest | null>(null)
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null)
  const [errorMsg, setErrorMsg] = useState('')

  useBodyScrollLock(Boolean(updateAvailable && manifest))

  // Versi bundle JS yang sedang aktif berjalan di aplikasi
  const currentVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.1.0'
  const isNative = Capacitor.isNativePlatform()

  const checkUpdate = useCallback(async () => {
    try {
      // Jalur pengecekan tunggal: Native membaca URL absolut, Web membaca relatif dengan fallback
      const primaryUrl = isNative ? 'https://docto-id.web.app/ota/version.json' : '/ota/version.json'
      let res: Response | null = null

      try {
        res = await fetch(`${primaryUrl}?t=${Date.now()}`, {
          cache: 'no-store',
          signal: AbortSignal.timeout(8000),
        })
      } catch {
        if (!isNative) {
          try {
            res = await fetch(`https://docto-id.web.app/ota/version.json?t=${Date.now()}`, {
              cache: 'no-store',
              signal: AbortSignal.timeout(8000),
            })
          } catch {
            return
          }
        }
      }

      if (!res || !res.ok) return
      const contentType = res.headers.get('content-type')
      if (!contentType || !contentType.includes('application/json')) return

      const data = (await res.json()) as OtaManifest

      // Jika rilis khusus APK tapi dibuka di Web/PWA, abaikan
      if (data.is_apk && !isNative) {
        setUpdateAvailable(false)
        return
      }

      // Deteksi versi berbeda berdasarkan bundle aktif (__APP_VERSION__)
      // Standar teruji Logym, Lomeal, dan Darka: jika bundle sama persis, jangan tampilkan prompt
      if (data.ota_version && data.ota_version !== currentVersion) {
        const storedDismiss = localStorage.getItem('doctoid_dismissed_ota')
        if (storedDismiss === data.ota_version && !data.is_forced) {
          setManifest(data)
          setUpdateAvailable(false)
          setIsDismissedPill(true)
          return
        }
        setManifest(data)
        setIsDismissedPill(false)
        setUpdateAvailable(true)
      } else {
        setUpdateAvailable(false)
        setIsDismissedPill(false)
      }
    } catch {
      // Abaikan jika offline
    }
  }, [currentVersion, isNative])

  useEffect(() => {
    checkUpdate()

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') checkUpdate()
    }
    const onOnline = () => checkUpdate()
    const onTrigger = (e: any) => {
      if (e.detail) {
        setManifest(e.detail)
        setUpdateAvailable(true)
      } else {
        checkUpdate()
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('online', onOnline)
    window.addEventListener('doctoid_trigger_ota', onTrigger)
    const interval = setInterval(checkUpdate, 15 * 1000)

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('doctoid_trigger_ota', onTrigger)
      clearInterval(interval)
    }
  }, [checkUpdate])

  // Listener progres Capgo (khusus bundle ZIP OTA)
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

  // Listener progres ApkInstaller (khusus unduhan streaming in-app APK)
  useEffect(() => {
    if (!isNative || Capacitor.getPlatform() !== 'android') return
    let listener: any
    ApkInstaller.addListener('apkInstall', (info: any) => {
      if (info?.state === 'downloading') {
        setDownloadProgress(Math.round(info.percent || 0))
      } else if (info?.state === 'installing' || info?.state === 'prompt') {
        // Tampilkan 100% saat dialog instalasi Android muncul agar tombol tidak mental
        setDownloadProgress(100)
      } else if (info?.state === 'failed') {
        setDownloadProgress(null)
        setErrorMsg(info?.message || 'Pemasangan APK dibatalkan atau gagal.')
      }
    }).then((l: any) => {
      listener = l
    })

    return () => {
      if (listener) listener.remove()
    }
  }, [isNative])

  const handleUpdate = async () => {
    if (!manifest) return
    setErrorMsg('')
    localStorage.removeItem('doctoid_dismissed_ota')

    const isApkRelease = manifest.is_apk || !manifest.ota_url.toLowerCase().endsWith('.zip')

    // Jalur APK Mandiri: Pasang langsung dari dalam aplikasi (PackageInstaller Session)
    if (isApkRelease) {
      if (isNative && Capacitor.getPlatform() === 'android') {
        setDownloadProgress(0)
        try {
          const res = await ApkInstaller.install({ url: manifest.ota_url })
          if (res?.needsPermission) {
            setDownloadProgress(null)
            setErrorMsg('Android butuh izin untuk memasang pembaruan langsung. Silakan aktifkan "Izinkan dari sumber ini" pada layar setelan yang terbuka, lalu tekan Update lagi.')
            await ApkInstaller.openInstallSettings()
            return
          }
          return
        } catch (err: any) {
          console.warn('ApkInstaller belum terpasang di biner APK lama, mengunduh APK lewat browser...', err)
          setDownloadProgress(null)
          window.open(manifest.ota_url, '_system')
          return
        }
      }

      // Web / Browser biasa: buka unduhan file APK
      window.open(manifest.ota_url, '_blank')
      return
    }

    // Web / PWA: Refresh service worker dan reload
    if (!isNative) {
      setDownloadProgress(0)
      const reg = await navigator.serviceWorker?.getRegistration()
      if (reg?.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' })
      setDownloadProgress(100)
      setTimeout(() => {
        window.location.reload()
      }, 400)
      return
    }

    // Native APK: Unduh bundle ZIP OTA via Capgo dan pasang
    try {
      setDownloadProgress(0)
      const bundle = await CapacitorUpdater.download({
        url: manifest.ota_url,
        version: manifest.ota_version,
      })
      setDownloadProgress(100)
      await new Promise((resolve) => setTimeout(resolve, 500))
      await CapacitorUpdater.set(bundle)
    } catch (err: any) {
      console.error('OTA Update failed:', err)
      setDownloadProgress(null)
      setErrorMsg(err.message || 'Gagal mengunduh pembaruan. Periksa koneksi internet Anda.')
    }
  }

  const handleDismiss = useCallback(() => {
    if (manifest?.ota_version) {
      localStorage.setItem('doctoid_dismissed_ota', manifest.ota_version)
    }
    setUpdateAvailable(false)
    setIsDismissedPill(true)
  }, [manifest?.ota_version])

  useEffect(() => {
    if (!updateAvailable || !manifest || manifest.is_forced || downloadProgress !== null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleDismiss()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [updateAvailable, manifest, downloadProgress, handleDismiss])

  if (!manifest) {
    return null
  }

  if (!updateAvailable) {
    if (!isDismissedPill) return null
    return (
      <button
        type="button"
        onClick={() => {
          setIsDismissedPill(false)
          setUpdateAvailable(true)
        }}
        className="fixed top-[max(0.75rem,env(safe-area-inset-top,0px))] right-4 z-[9990] min-h-[42px] rounded-full border border-primary/30 bg-card/95 px-4 py-2 text-xs font-bold text-primary shadow-md backdrop-blur-md hover:bg-primary hover:text-white transition-colors cursor-pointer"
      >
        Update v{manifest.ota_version}
      </button>
    )
  }

  const isDownloading = downloadProgress !== null
  const isApkRelease = manifest.is_apk || !manifest.ota_url.toLowerCase().endsWith('.zip')
  const versionLine = currentVersion && manifest.ota_version
    ? `v${currentVersion} → v${manifest.ota_version}`
    : `v${manifest.ota_version}`

  // Mode 1: FORCED UPDATE (Modal memblokir jika is_forced == true, tidak bisa ditutup)
  if (manifest.is_forced) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md animate-in fade-in duration-300 overscroll-none touch-none select-none"
      >
        <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-card p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-300 text-center overscroll-contain touch-auto select-auto">
          <div className="flex flex-col items-center gap-2 pt-2">
            <DoctoidBrandIcon className="size-20" />
            <h2 className="text-xl font-semibold text-ink tracking-tight mt-1">Pembaruan Wajib</h2>
            <p className="caption text-xs text-ink-muted px-2">
              Versi terbaru Doctoid telah tersedia. Dokter perlu memperbarui aplikasi untuk melanjutkan akses buku log pasien.
            </p>
            <p className="text-xs font-bold text-primary tabular-nums mt-1">{versionLine}</p>
          </div>

          {manifest.release_notes && (
            <div className="rounded-2xl bg-surface/80 p-3.5 text-left border border-primary-soft/20 space-y-1">
              <p className="text-xs font-semibold text-primary">
                Yang Baru
              </p>
              <p className="text-xs text-ink whitespace-pre-wrap leading-relaxed">
                {manifest.release_notes}
              </p>
            </div>
          )}

          {errorMsg && (
            <p className="text-center text-xs font-semibold text-rose-500 bg-rose-50 p-2.5 rounded-xl border border-rose-200">
              {errorMsg}
            </p>
          )}

          <div className="pt-2">
            {isDownloading ? (
              <DownloadProgress progress={downloadProgress ?? 0} isApk={isApkRelease} />
            ) : (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleUpdate}
                  className="min-h-[48px] flex w-full cursor-pointer items-center justify-center rounded-2xl bg-primary hover:bg-primary-deep py-3.5 text-base font-semibold text-white active:scale-[0.98] transition-colors"
                >
                  Update Sekarang
                </button>
                {isApkRelease && (
                  <a
                    href={manifest.ota_url}
                    target="_blank"
                    rel="noreferrer"
                    className="block text-xs font-medium text-ink-muted hover:text-primary underline underline-offset-2 transition-colors pt-1"
                  >
                    Atau unduh berkas APK langsung di sini
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }

  // Mode 2: NON-FORCED UPDATE (Solid Bottom Sheet Adaptif standar logym.app)
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Notifikasi Pembaruan"
      onClick={() => { if (!isDownloading) handleDismiss() }}
      className="fixed inset-0 z-[99999] flex items-end justify-center bg-black/60 backdrop-blur-sm animate-in fade-in duration-200 overscroll-none touch-none select-none sm:p-4"
    >
      <div
        className="w-full rounded-t-3xl rounded-b-none border-t border-slate-200 bg-card p-5 pb-[max(env(safe-area-inset-bottom,0px),1.25rem)] shadow-2xl flex flex-col gap-3.5 relative overflow-hidden select-auto touch-auto overscroll-contain sm:max-w-sm sm:mb-6 sm:rounded-2xl sm:border"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <DoctoidBrandIcon className="size-12" />
            <div className="min-w-0 flex-1">
              <h3 className="text-base font-bold text-ink leading-tight truncate">Update Tersedia</h3>
              <p className="caption text-xs text-ink-muted mt-0.5 tabular-nums truncate">
                {versionLine}
              </p>
            </div>
          </div>

          {!isDownloading && (
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Tutup notifikasi update"
              className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink-muted hover:bg-surface hover:text-ink transition-colors"
            >
              <X size={18} />
            </button>
          )}
        </div>

        {manifest.release_notes && !isDownloading && (
          <p className="text-xs text-ink-muted leading-relaxed whitespace-pre-wrap bg-surface/70 p-3 rounded-2xl border border-slate-200/70">
            {manifest.release_notes}
          </p>
        )}

        {errorMsg && (
          <p className="text-xs font-semibold text-rose-500 bg-rose-50 p-2.5 rounded-xl border border-rose-200">{errorMsg}</p>
        )}

        {isDownloading ? (
          <DownloadProgress progress={downloadProgress ?? 0} isApk={isApkRelease} />
        ) : (
          <button
            type="button"
            onClick={handleUpdate}
            className="min-h-[44px] flex w-full cursor-pointer items-center justify-center rounded-2xl bg-primary hover:bg-primary-deep py-3 text-base font-semibold text-white active:scale-[0.98] transition-colors"
          >
            Update Sekarang
          </button>
        )}
      </div>
    </div>
  )
}
