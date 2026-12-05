import React, { useState, useEffect, useRef } from 'react'
import { Capacitor, CapacitorHttp } from '@capacitor/core'
import { ChevronDown, Loader2 } from 'lucide-react'
import { Dialog } from './ui/Dialog'
import { getFirestoreAuthHeaders } from '../utils/waInboxSync'

interface BotState {
  active: boolean
  connected: boolean
  qrDataUrl: string | null
  pairingCode?: string | null
  phone: string | null
  name: string | null
  clinicalGroupId?: string | null
  clinicalGroupName?: string | null
  lastSync?: string | null
  error?: string | null
}

interface WhatsAppIntegrationCardProps {
  notify: (msg: string) => void
}

const FIRESTORE_BASE = 'https://firestore.googleapis.com/v1/projects/docto-id/databases/(default)/documents/doctoid'

export const WhatsAppIntegrationCard: React.FC<WhatsAppIntegrationCardProps> = ({ notify }) => {
  const [waNumber, setWaNumber] = useState('')
  const [isSaved, setIsSaved] = useState(false)
  const [botState, setBotState] = useState<BotState | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [serverOnline, setServerOnline] = useState(false)
  const [pairMode, setPairMode] = useState<'qr' | 'code'>('code')
  const [pairingPhone, setPairingPhone] = useState('')
  const [pairingLoading, setPairingLoading] = useState(false)
  const [isCreatingGroup, setIsCreatingGroup] = useState(false)
  const [isSyncingBranding, setIsSyncingBranding] = useState(false)
  const [isSyncingHistory, setIsSyncingHistory] = useState(false)
  const [codeCopied, setCodeCopied] = useState(false)
  const [confirmDisconnect, setConfirmDisconnect] = useState(false)
  const [showReconnectGuide, setShowReconnectGuide] = useState(() => {
    if (typeof window === 'undefined') return false
    return new URLSearchParams(window.location.search).get('waGuide') === '1'
  })
  const guideRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    if (params.get('waGuide') === '1') {
      setShowReconnectGuide(true)
      const t = setTimeout(() => {
        guideRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }, 200)
      return () => clearTimeout(t)
    }
  }, [])

  // Ambil nomor whitelist dari local storage & pre-fill input pairing
  useEffect(() => {
    const saved = localStorage.getItem('doctoid_wa_whitelist') || ''
    setWaNumber(saved)
    if (saved) setPairingPhone((prev) => prev || saved)
  }, [])

  // Helper untuk menentukan alamat server bot gateway
  const getGatewayBase = () => {
    const custom = localStorage.getItem('doctoid_wa_gateway_url')
    if (custom) return custom
    return 'http://35.255.95.161:3001'
  }

  const canUseDirectGatewayHttp = () => {
    if (Capacitor.isNativePlatform()) return true
    if (typeof window !== 'undefined' && window.location.protocol === 'http:') return true
    const custom = localStorage.getItem('doctoid_wa_gateway_url') || ''
    return custom.startsWith('https://')
  }

  const readFirestoreStatus = async (): Promise<BotState | null> => {
    try {
      const headers = await getFirestoreAuthHeaders()
      if (!headers.Authorization) return null
      const fRes = await fetch(`${FIRESTORE_BASE}/bot_status?t=${Date.now()}`, {
        headers,
        signal: AbortSignal.timeout(5000),
      })
      if (!fRes.ok) return null
      const fData = await fRes.json()
      const fields = fData.fields || {}
      if (fields.active === undefined) return null
      return {
        active: fields.active?.booleanValue ?? true,
        connected: fields.connected?.booleanValue ?? false,
        phone: fields.phone?.stringValue || null,
        name: fields.name?.stringValue || null,
        clinicalGroupId: fields.clinicalGroupId?.stringValue || null,
        clinicalGroupName: fields.clinicalGroupName?.stringValue || 'Doctobot by Doctoid',
        qrDataUrl: fields.qrDataUrl?.stringValue || null,
        pairingCode: fields.pairingCode?.stringValue || null,
        error: fields.error?.stringValue || null,
      }
    } catch {
      return null
    }
  }

  // Polling status bot dari Gateway VM (CapacitorHttp / HTTP) & Cloud Firestore HTTPS
  const fetchStatus = async () => {
    try {
      if (canUseDirectGatewayHttp()) {
        try {
          if (Capacitor.isNativePlatform()) {
            const res = await CapacitorHttp.get({
              url: `${getGatewayBase()}/api/status?t=${Date.now()}`,
              connectTimeout: 3000,
              readTimeout: 3000,
            })
            if (res.status >= 200 && res.status < 300) {
              const data = typeof res.data === 'string' ? JSON.parse(res.data) : res.data
              setBotState(data)
              setServerOnline(true)
              return
            }
          } else {
            const res = await fetch(`${getGatewayBase()}/api/status?t=${Date.now()}`, {
              signal: AbortSignal.timeout(3000),
            })
            if (res.ok) {
              const data = await res.json()
              setBotState(data)
              setServerOnline(true)
              return
            }
          }
        } catch {}
      }

      const fsState = await readFirestoreStatus()
      if (fsState) {
        setBotState(fsState)
        setServerOnline(true)
        return
      }
    } catch {}
    setServerOnline(false)
  }

  const sendGatewayAction = async (
    apiPath: string,
    commandAction: string,
    payload: Record<string, any> = {},
    timeoutMs = 20000
  ): Promise<{ ok: boolean; data?: any; error?: string }> => {
    // 1. Jalur langsung ke Gateway VM (APK Native via CapacitorHttp atau localhost HTTP)
    if (canUseDirectGatewayHttp()) {
      try {
        const url = `${getGatewayBase()}${apiPath}`
        if (Capacitor.isNativePlatform()) {
          const res = await CapacitorHttp.post({
            url,
            headers: { 'Content-Type': 'application/json' },
            data: payload,
            connectTimeout: timeoutMs,
            readTimeout: timeoutMs,
          })
          const parsed = typeof res.data === 'string' ? JSON.parse(res.data || '{}') : (res.data || {})
          if (res.status >= 200 && res.status < 300) return { ok: true, data: parsed }
          return { ok: false, error: parsed.error || `Gagal (${res.status})` }
        }
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(timeoutMs),
        })
        const parsed = await res.json().catch(() => ({}))
        if (res.ok) return { ok: true, data: parsed }
        return { ok: false, error: parsed.error || `Gagal (${res.status})` }
      } catch {
        // Fallback ke Firestore command relay jika port 3001 terblokir firewall operator/RS
      }
    }

    // 2. Jalur Firestore HTTPS Command Relay (Port 443, tembus di Web HTTPS & firewall RS)
    const headers = await getFirestoreAuthHeaders()
    if (!headers.Authorization) {
      return { ok: false, error: 'Silakan login Google terlebih dahulu.' }
    }

    const requestId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    const fields: Record<string, any> = {
      requestId: { stringValue: requestId },
      action: { stringValue: commandAction },
      status: { stringValue: 'pending' },
      requestedAt: { integerValue: String(Date.now()) },
    }
    if (typeof payload.phone === 'string') fields.phone = { stringValue: payload.phone }
    if (typeof payload.active === 'boolean') fields.active = { booleanValue: payload.active }

    const cmdUrl = `${FIRESTORE_BASE}/bot_command`
    const patchRes = await fetch(cmdUrl, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ fields }),
    })
    if (!patchRes.ok) {
      return { ok: false, error: 'Gagal mengirim perintah ke Cloud Gateway.' }
    }

    const deadline = Date.now() + Math.min(timeoutMs, 18000)
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1200))
      try {
        const checkRes = await fetch(`${cmdUrl}?t=${Date.now()}`, { headers })
        if (!checkRes.ok) continue
        const docData = await checkRes.json()
        const f = docData.fields || {}
        if (f.requestId?.stringValue === requestId) {
          const st = f.status?.stringValue
          const msg = f.message?.stringValue || ''
          if (st === 'done') {
            return { ok: true, data: { pairingCode: msg } }
          }
          if (st === 'error') {
            return { ok: false, error: msg || 'Perintah gagal diproses bot.' }
          }
        }
      } catch {}
    }

    return { ok: false, error: 'Server gateway bot belum merespons. Coba beberapa detik lagi.' }
  }

  useEffect(() => {
    fetchStatus()
    const interval = setInterval(fetchStatus, 3000)
    return () => clearInterval(interval)
  }, [])

  // Toggle Aktif / Nonaktifkan Bot
  const handleToggleBot = async () => {
    if (!botState) return
    setIsLoading(true)
    try {
      const targetActive = !botState.active
      const result = await sendGatewayAction('/api/toggle', 'toggle', { active: targetActive }, 12000)
      if (result.ok) {
        if (result.data?.botState) setBotState(result.data.botState)
        notify(targetActive ? 'Doctobot diaktifkan' : 'Doctobot dinonaktifkan')
      } else {
        notify(result.error || 'Gagal mengubah status bot.')
      }
    } catch {
      notify('Server gateway bot tidak merespons.')
    } finally {
      setIsLoading(false)
      fetchStatus()
    }
  }

  // Putuskan Sesi WhatsApp (Logout)
  const executeDisconnect = async () => {
    setConfirmDisconnect(false)
    setIsLoading(true)
    try {
      const result = await sendGatewayAction('/api/disconnect', 'disconnect', {}, 12000)
      if (result.ok) {
        notify('Sesi WhatsApp diputuskan. Silakan tautkan ulang.')
        fetchStatus()
      } else {
        notify(result.error || 'Gagal memutuskan sesi.')
      }
    } catch {
      notify('Server gateway bot tidak merespons.')
    } finally {
      setIsLoading(false)
    }
  }

  // Minta Kode Pairing 8 Digit (Tanpa Perangkat Kedua / Scan QR)
  const handleRequestPairCode = async () => {
    if (!pairingPhone.trim()) {
      notify('Masukkan nomor WhatsApp Anda terlebih dahulu.')
      return
    }
    setPairingLoading(true)
    try {
      const result = await sendGatewayAction('/api/pair-code', 'pair_code', { phone: pairingPhone }, 20000)
      if (result.ok) {
        if (result.data?.pairingCode) {
          setBotState((prev) => (prev ? { ...prev, pairingCode: result.data.pairingCode, error: null } : prev))
        }
        notify('Kode pairing 8 digit siap. Masukkan di WhatsApp HP Anda.')
        fetchStatus()
      } else {
        notify(result.error || 'Gagal meminta kode pairing.')
      }
    } catch {
      notify('Server gateway bot tidak merespons.')
    } finally {
      setPairingLoading(false)
    }
  }

  // Terapkan Logo & Deskripsi Resmi ke Grup Konsul
  const handleSyncBranding = async () => {
    setIsSyncingBranding(true)
    try {
      const result = await sendGatewayAction('/api/sync-group-branding', 'sync_branding', {}, 15000)
      if (result.ok) {
        notify('Logo resmi & panduan konsul berhasil diterapkan ke grup WhatsApp.')
        fetchStatus()
      } else {
        notify(result.error || 'Gagal menerapkan branding ke grup.')
      }
    } catch {
      notify('Server gateway bot tidak merespons.')
    } finally {
      setIsSyncingBranding(false)
    }
  }

  // Buat Grup WhatsApp "Doctobot by Doctoid" Otomatis
  const handleCreateGroup = async () => {
    setIsCreatingGroup(true)
    try {
      const result = await sendGatewayAction('/api/create-group', 'create_group', {}, 15000)
      if (result.ok) {
        notify('Grup WhatsApp "Doctobot by Doctoid" berhasil dibuat di HP Anda.')
        fetchStatus()
      } else {
        notify(result.error || 'Gagal membuat grup otomatis.')
      }
    } catch {
      notify('Server gateway bot tidak merespons.')
    } finally {
      setIsCreatingGroup(false)
    }
  }

  // Tarik antrean pesan grup Doctobot yang sempat terlewat (maks. 50 pesan terakhir)
  const handleSyncHistory = async () => {
    setIsSyncingHistory(true)
    try {
      const result = await sendGatewayAction('/api/sync-history', 'sync_history', { count: 50, force: true }, 15000)
      if (result.ok) {
        notify('Meminta WhatsApp mengirim ulang pesan grup yang terlewat ke Inbox.')
      } else {
        notify(result.error || 'Gagal menarik antrean grup.')
      }
    } catch {
      notify('Server gateway bot tidak merespons.')
    } finally {
      setIsSyncingHistory(false)
    }
  }

  // Simpan Whitelist Nomor
  const handleSaveNumber = async () => {
    const clean = waNumber.trim().replace(/[^0-9+]/g, '')
    localStorage.setItem('doctoid_wa_whitelist', clean)
    setWaNumber(clean)
    if (!pairingPhone) setPairingPhone(clean)
    setIsSaved(true)

    try {
      await sendGatewayAction('/api/whitelist', 'whitelist', { whitelist: clean }, 5000)
    } catch {}

    notify('Nomor WhatsApp resmi berhasil disimpan')
    setTimeout(() => setIsSaved(false), 2000)
  }

  const handleCopyPairCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code)
      setCodeCopied(true)
      notify('Kode pairing disalin')
      setTimeout(() => setCodeCopied(false), 2000)
    } catch {
      notify('Gagal menyalin kode')
    }
  }

  const groupName = botState?.clinicalGroupName || 'Doctobot by Doctoid'

  return (
    <section className="glass-card rounded-3xl p-5 space-y-5">
      {/* Header & Saklar Utama */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h3 className="text-lg font-bold text-ink leading-snug">Doctobot WhatsApp</h3>
          <div className="flex items-center gap-2 text-base text-ink-muted">
            <span
              className={`size-2.5 shrink-0 rounded-full ${
                !serverOnline
                  ? 'bg-amber-500'
                  : botState?.connected
                  ? 'bg-emerald-500'
                  : botState?.active
                  ? 'bg-amber-500'
                  : 'bg-slate-400'
              }`}
            />
            <span className="leading-snug">
              {!serverOnline
                ? 'Menghubungkan ke gateway bot...'
                : botState?.connected
                ? `Terhubung ke ${botState.phone || 'WhatsApp'}`
                : botState?.active
                ? botState?.error || 'Menunggu tautan WhatsApp'
                : 'Bot dinonaktifkan'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleToggleBot}
          disabled={isLoading || !serverOnline}
          className={`min-h-[44px] shrink-0 cursor-pointer rounded-2xl px-4 text-base font-bold transition-colors disabled:opacity-50 flex items-center gap-2 ${
            botState?.active
              ? 'bg-surface text-ink hover:bg-slate-200/80'
              : 'bg-primary text-white hover:bg-primary-deep'
          }`}
        >
          {isLoading ? <Loader2 size={16} className="animate-spin" /> : null}
          <span>{botState?.active ? 'Matikan' : 'Aktifkan'}</span>
        </button>
      </div>

      {/* Kondisi 1: Terputus / Menunggu Tautan */}
      {serverOnline && botState?.active && !botState?.connected && (
        <div className="border-t border-slate-200 pt-5 space-y-4 animate-in fade-in">
          <p className="text-base text-ink-muted leading-relaxed">
            Bot hanya membaca pesan dari grup <strong className="font-semibold text-ink">&quot;{groupName}&quot;</strong>. Chat pribadi dan grup lain diabaikan.
          </p>

          <div className="flex p-1 bg-surface rounded-2xl gap-1">
            <button
              type="button"
              onClick={() => setPairMode('code')}
              className={`flex-1 min-h-[44px] rounded-xl px-3 text-base font-semibold transition-colors cursor-pointer ${
                pairMode === 'code' ? 'bg-card text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Kode 8 Digit (1 HP)
            </button>
            <button
              type="button"
              onClick={() => setPairMode('qr')}
              className={`flex-1 min-h-[44px] rounded-xl px-3 text-base font-semibold transition-colors cursor-pointer ${
                pairMode === 'qr' ? 'bg-card text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Scan QR
            </button>
          </div>

          {pairMode === 'code' && (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="tel"
                  value={pairingPhone}
                  onChange={(e) => setPairingPhone(e.target.value)}
                  placeholder="Nomor WA, mis. 08123456789"
                  className="flex-1 min-w-0 min-h-[44px] rounded-2xl border border-slate-200 bg-surface px-3.5 text-base font-semibold text-ink outline-none focus:border-primary"
                />
                <button
                  type="button"
                  onClick={handleRequestPairCode}
                  disabled={pairingLoading}
                  className="min-h-[44px] px-5 rounded-2xl bg-primary text-white font-bold hover:bg-primary-deep text-base transition-colors cursor-pointer disabled:opacity-50 shrink-0 flex items-center justify-center gap-2"
                >
                  {pairingLoading ? <Loader2 size={16} className="animate-spin" /> : null}
                  <span>Minta Kode</span>
                </button>
              </div>

              {botState?.pairingCode && (
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 space-y-3 text-center animate-in fade-in">
                  <p className="text-base font-bold text-emerald-900">
                    Masukkan kode ini di WhatsApp HP Anda
                  </p>
                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    <span className="text-2xl font-semibold font-mono tracking-widest text-emerald-700 bg-white py-2 px-4 rounded-2xl border border-emerald-200 tabular-nums">
                      {botState.pairingCode.length === 8
                        ? `${botState.pairingCode.slice(0, 4)}-${botState.pairingCode.slice(4)}`
                        : botState.pairingCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyPairCode(botState.pairingCode!)}
                      className="min-h-[44px] px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-base font-bold cursor-pointer transition-colors"
                    >
                      {codeCopied ? 'Disalin' : 'Salin'}
                    </button>
                  </div>
                  <p className="text-base text-emerald-900 text-left leading-relaxed">
                    Buka WhatsApp &gt; Perangkat Tertaut &gt; Tautkan Perangkat &gt; pilih <b>Tautkan dengan nomor telepon saja</b>, lalu tempel kode di atas.
                  </p>
                </div>
              )}
            </div>
          )}

          {pairMode === 'qr' && (
            <div className="flex flex-col items-center space-y-3 pt-1">
              {botState?.qrDataUrl ? (
                <div className="p-3 rounded-2xl bg-white border border-slate-200">
                  <img
                    src={botState.qrDataUrl}
                    alt="Scan WhatsApp QR"
                    className="size-56 sm:size-64 object-contain"
                  />
                </div>
              ) : (
                <div className="h-44 flex items-center justify-center text-base text-ink-muted gap-2">
                  <Loader2 size={16} className="animate-spin" />
                  <span>Memuat QR...</span>
                </div>
              )}
              <p className="text-base text-ink-muted text-center">
                Buka WhatsApp &gt; Perangkat Tertaut &gt; Tautkan Perangkat.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Kondisi 2: Sudah Terhubung */}
      {serverOnline && botState?.connected && (
        <div className="border-t border-slate-200 pt-5 space-y-4">
          <div className="space-y-1">
            <p className="text-base font-bold text-ink">Grup &quot;{groupName}&quot;</p>
            <p className="text-base text-ink-muted leading-relaxed">
              Teruskan pesan, foto, atau video dari grup RS ke grup ini untuk masuk ke kotak masuk pasien.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleSyncHistory}
              disabled={isSyncingHistory}
              className="min-h-[44px] px-4 rounded-2xl bg-surface hover:bg-slate-200/80 text-ink font-bold text-base transition-colors cursor-pointer flex items-center gap-2 disabled:opacity-50"
            >
              {isSyncingHistory ? <Loader2 size={16} className="animate-spin" /> : null}
              <span>Tarik Antrean</span>
            </button>

            <button
              type="button"
              onClick={handleSyncBranding}
              disabled={isSyncingBranding}
              className="min-h-[44px] px-4 rounded-2xl bg-surface hover:bg-slate-200/80 text-ink font-bold text-base transition-colors cursor-pointer flex items-center gap-2 disabled:opacity-50"
            >
              {isSyncingBranding ? <Loader2 size={16} className="animate-spin" /> : null}
              <span>Perbarui Info Grup</span>
            </button>

            <button
              type="button"
              onClick={handleCreateGroup}
              disabled={isCreatingGroup}
              className="min-h-[44px] px-4 rounded-2xl bg-surface hover:bg-slate-200/80 text-ink font-bold text-base transition-colors cursor-pointer flex items-center gap-2 disabled:opacity-50"
            >
              {isCreatingGroup ? <Loader2 size={16} className="animate-spin" /> : null}
              <span>Buat Ulang Grup</span>
            </button>

            <button
              type="button"
              onClick={() => setConfirmDisconnect(true)}
              disabled={isLoading}
              className="min-h-[44px] px-4 rounded-2xl bg-rose-50 text-rose-600 font-bold hover:bg-rose-100 transition-colors cursor-pointer text-base disabled:opacity-50"
            >
              Putuskan Tautan
            </button>
          </div>
        </div>
      )}

      {/* Kondisi 3: Gateway Sedang Offline / Menghubungkan */}
      {!serverOnline && (
        <div className="border-t border-slate-200 pt-5 flex items-center justify-between gap-3">
          <p className="text-base text-ink-muted leading-relaxed">
            Server Doctobot Cloud sedang dihubungkan.
          </p>
          <button
            type="button"
            onClick={fetchStatus}
            className="min-h-[44px] shrink-0 rounded-2xl bg-surface px-4 text-base font-bold text-ink hover:bg-slate-200/80 cursor-pointer"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* Panduan Sambung Ulang (Cukup 1 HP) */}
      <div ref={guideRef} className="border-t border-slate-200 pt-4">
        <button
          type="button"
          onClick={() => setShowReconnectGuide((prev) => !prev)}
          aria-expanded={showReconnectGuide}
          className="w-full min-h-[44px] flex items-center justify-between gap-3 text-left cursor-pointer text-base font-bold text-ink"
        >
          <span>Cara Sambung Ulang (1 HP)</span>
          <ChevronDown
            size={18}
            className={`text-ink-muted shrink-0 transition-transform duration-200 ${
              showReconnectGuide ? 'rotate-180' : ''
            }`}
          />
        </button>

        {showReconnectGuide && (
          <div className="pt-3 space-y-3 text-base text-ink-muted leading-relaxed">
            <ol className="list-decimal pl-5 space-y-2">
              <li>
                Saat status terputus, pilih <b className="text-ink">Kode 8 Digit (1 HP)</b>, masukkan nomor WhatsApp Anda, lalu ketuk <b className="text-ink">Minta Kode</b>.
              </li>
              <li>
                Ketuk <b className="text-ink">Salin</b> pada kode 8 digit yang muncul.
              </li>
              <li>
                Buka <b className="text-ink">WhatsApp</b> di HP yang sama, pilih <b className="text-ink">Perangkat Tertaut</b> &gt; <b className="text-ink">Tautkan Perangkat</b>.
              </li>
              <li>
                Di layar kamera QR, ketuk <b className="text-ink">Tautkan dengan nomor telepon saja</b> lalu tempel kode tadi.
              </li>
              <li>
                Kembali ke aplikasi ini. Status akan berubah menjadi terhubung ke grup <b className="text-ink">&quot;{groupName}&quot;</b>.
              </li>
            </ol>
            <p className="text-base text-ink-muted">
              Jika kode belum muncul karena jaringan RS, buka <span className="font-mono text-ink">http://35.255.95.161:3001</span> di browser HP atau gunakan menu <b className="text-ink">Share ke Doctoid</b>.
            </p>
          </div>
        )}
      </div>

      {/* Whitelist Nomor Pengirim */}
      <div className="border-t border-slate-200 pt-5 space-y-3">
        <div className="space-y-1">
          <label htmlFor="wa-whitelist-input" className="block text-base font-bold text-ink">
            Nomor WA Pengirim
          </label>
          <p className="text-base text-ink-muted leading-relaxed">
            Bot hanya memproses pesan yang diteruskan dari nomor ini. Alternatif saat bot mati: bagikan chat lewat menu Share ke Doctoid.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            id="wa-whitelist-input"
            type="text"
            value={waNumber}
            onChange={(e) => setWaNumber(e.target.value)}
            placeholder="mis. 08123456789"
            className="flex-1 min-w-0 min-h-[44px] rounded-2xl border border-slate-200 bg-surface px-3.5 text-base font-semibold text-ink outline-none focus:border-primary"
          />
          <button
            type="button"
            onClick={handleSaveNumber}
            className="min-h-[44px] px-5 rounded-2xl bg-primary text-white text-base font-bold hover:bg-primary-deep transition-colors cursor-pointer shrink-0"
          >
            {isSaved ? 'Tersimpan' : 'Simpan'}
          </button>
        </div>
      </div>

      <Dialog
        open={confirmDisconnect}
        onClose={() => setConfirmDisconnect(false)}
        title="Putuskan tautan WhatsApp?"
        description="Anda perlu menautkan ulang lewat kode 8 digit atau scan QR untuk memakai Doctobot kembali."
        confirmLabel="Putuskan"
        cancelLabel="Batal"
        danger
        onConfirm={executeDisconnect}
      />
    </section>
  )
}
