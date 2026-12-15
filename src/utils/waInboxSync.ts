import { useEffect } from 'react'
import { Capacitor, CapacitorHttp } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { PushNotifications } from '@capacitor/push-notifications'
import { db } from '../db'
import { triggerCloudSync, autoRepairMissingAttachmentMedia } from '../sync'
import { extractDemografi } from '../parser'
import { getFirebaseAuth, ensureFirebaseAuthSession, getSavedUserProfile } from '../auth'
import { clearParserNotifications, PARSER_CHANNEL_ID } from './nativeNotify'
import { isValidImageDataUrl, normalizeMediaUrl } from '../components/ClinicalMediaCard'

function sanitizeInboxAttachments(incomingAtts: any[] = [], existingAtts: any[] = []): any[] {
  return incomingAtts.map((att: any, idx: number) => {
    const oldAtt = existingAtts[idx]
    const cleanDataUrl = isValidImageDataUrl(att?.dataUrl)
      ? att.dataUrl
      : isValidImageDataUrl(oldAtt?.dataUrl)
      ? oldAtt.dataUrl
      : ''
    const rawUrl = att?.url || oldAtt?.url || ''
    const name = att?.name || oldAtt?.name
    return {
      ...att,
      dataUrl: cleanDataUrl,
      url: normalizeMediaUrl(rawUrl, name),
    }
  })
}

function getActiveUserUid(): string | null {
  try {
    const authUid = getFirebaseAuth().currentUser?.uid
    if (authUid && authUid !== 'local') return authUid
  } catch {}
  const savedUid = getSavedUserProfile()?.uid
  return savedUid && savedUid !== 'local' ? savedUid : null
}
const DEFAULT_GATEWAY_URL = 'http://35.255.95.161:3001'

function getGatewayUrl(): string {
  return localStorage.getItem('doctoid_wa_gateway_url') || DEFAULT_GATEWAY_URL
}

function canUseDirectGatewayHttp(): boolean {
  return (
    Capacitor.isNativePlatform() ||
    (typeof window !== 'undefined' && window.location.protocol === 'http:') ||
    (localStorage.getItem('doctoid_wa_gateway_url') || '').startsWith('https://')
  )
}

const DISMISS_TOMBSTONE_TTL_MS = 5 * 60 * 1000
const localDismissedUntil = new Map<string, number>()
let localClearGraceUntil = 0
let localClearGraceAtMs = 0
let consecutiveEmptyReads = 0
let isSyncRunning = false

function recordLocalDismissal(idOrCreatedAt: number | string, createdAt?: string) {
  const expiresAt = Date.now() + DISMISS_TOMBSTONE_TTL_MS
  const k = String(idOrCreatedAt || '')
  if (k) {
    localDismissedUntil.set(k, expiresAt)
  } else if (createdAt) {
    localDismissedUntil.set(String(createdAt), expiresAt)
  }
}

function isLocallyDismissed(item: { id?: number | string; created_at?: string }): boolean {
  const now = Date.now()
  if (now < localClearGraceUntil && item.created_at) {
    const ts = new Date(item.created_at).getTime()
    if (Number.isFinite(ts) && ts <= localClearGraceAtMs) return true
  }
  const hasId = item.id !== undefined && item.id !== null && String(item.id) !== ''
  if (hasId) {
    return (localDismissedUntil.get(String(item.id)) || 0) > now
  }
  const k2 = item.created_at ? String(item.created_at) : ''
  return Boolean(k2 && (localDismissedUntil.get(k2) || 0) > now)
}

async function sendRelayCommand(action: string, extraFields: Record<string, any> = {}): Promise<void> {
  try {
    const authHeaders = await getFirestoreAuthHeaders()
    if (!authHeaders.Authorization) return
    const requestId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    const cmdUrl = `https://firestore.googleapis.com/v1/projects/docto-id/databases/(default)/documents/doctoid/bot_command`
    await fetch(cmdUrl, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({
        fields: {
          requestId: { stringValue: requestId },
          action: { stringValue: action },
          status: { stringValue: 'pending' },
          requestedAt: { integerValue: String(Date.now()) },
          ...extraFields,
        },
      }),
    })
  } catch {}
}

export async function getFirestoreAuthHeaders(): Promise<Record<string, string>> {
  try {
    const auth = getFirebaseAuth()
    let user = auth.currentUser
    if (!user) {
      user = await ensureFirebaseAuthSession()
    }
    if (user) {
      const token = await user.getIdToken()
      if (token) return { Authorization: `Bearer ${token}` }
    }
  } catch {}
  return {}
}

async function fetchHttpJson(url: string, timeoutMs = 10000, headers?: Record<string, string>): Promise<any> {
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await CapacitorHttp.get({
        url,
        headers,
        connectTimeout: timeoutMs,
        readTimeout: timeoutMs,
      })
      if (res.status >= 200 && res.status < 300) {
        return typeof res.data === 'string' ? JSON.parse(res.data) : res.data
      }
      throw new Error(`CapacitorHttp returned ${res.status}`)
    } catch (nativeErr) {
      console.warn('[waInboxSync] Native CapacitorHttp get failed, falling back to fetch:', nativeErr)
    }
  }

  const fRes = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) })
  if (!fRes.ok) throw new Error(`Fetch error: ${fRes.status}`)
  return await fRes.json()
}

async function postToGateway(path: string, data: unknown, timeoutMs = 8000): Promise<void> {
  const url = `${getGatewayUrl()}${path}`
  if (Capacitor.isNativePlatform()) {
    await CapacitorHttp.post({
      url,
      headers: { 'Content-Type': 'application/json' },
      data,
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
    })
    return
  }
  await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(timeoutMs),
  })
}

export async function requestBotHistorySync(force = false): Promise<{
  ok: boolean
  requested?: number
  skipped?: boolean
  needsSeedMessage?: boolean
  error?: string
}> {
  const canUseDirectGateway = canUseDirectGatewayHttp()

  if (canUseDirectGateway) {
    try {
      const url = `${getGatewayUrl()}/api/sync-history`
      if (Capacitor.isNativePlatform()) {
        const res = await CapacitorHttp.post({
          url,
          headers: { 'Content-Type': 'application/json' },
          data: { count: 50, force },
          connectTimeout: 8000,
          readTimeout: 8000,
        })
        const parsed = typeof res.data === 'string' ? JSON.parse(res.data || '{}') : (res.data || {})
        return parsed
      }
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ count: 50, force }),
        signal: AbortSignal.timeout(8000),
      })
      const parsed = await res.json().catch(() => ({}))
      return parsed
    } catch {
      // Fallback ke Firestore command relay jika HTTP port 3001 diblokir
    }
  }

  try {
    const authHeaders = await getFirestoreAuthHeaders()
    if (!authHeaders.Authorization) {
      return { ok: false, error: 'Silakan login terlebih dahulu.' }
    }
    const requestId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    const cmdUrl = `https://firestore.googleapis.com/v1/projects/docto-id/databases/(default)/documents/doctoid/bot_command`
    const patchRes = await fetch(cmdUrl, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({
        fields: {
          requestId: { stringValue: requestId },
          action: { stringValue: 'sync_history' },
          status: { stringValue: 'pending' },
          requestedAt: { integerValue: String(Date.now()) },
        },
      }),
    })
    if (!patchRes.ok) {
      return { ok: false, error: 'Gagal mengirim perintah sinkronisasi.' }
    }
    const deadline = Date.now() + 8000
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1200))
      const checkRes = await fetch(`${cmdUrl}?t=${Date.now()}`, { headers: authHeaders }).catch(() => null)
      if (!checkRes?.ok) continue
      const docData = await checkRes.json().catch(() => ({}))
      const f = docData.fields || {}
      if (f.requestId?.stringValue === requestId) {
        const st = f.status?.stringValue
        const msg = f.message?.stringValue || ''
        if (st === 'done') return { ok: true, requested: 50 }
        if (st === 'error') {
          return {
            ok: false,
            needsSeedMessage: /patokan|kirim\/teruskan 1 pesan/i.test(msg),
            error: msg,
          }
        }
      }
    }
    return { ok: false, error: 'Gateway belum merespons permintaan riwayat.' }
  } catch {
    return { ok: false, error: 'Gagal menghubungi server Doctobot.' }
  }
}

async function removeInboxItemFromFirestore(idOrCreatedAt: number | string): Promise<void> {
  const uid = getActiveUserUid()
  if (!uid) return
  const headers = await getFirestoreAuthHeaders()
  if (!headers.Authorization) return
  const firestoreUrl = `https://firestore.googleapis.com/v1/projects/docto-id/databases/(default)/documents/doctoid/inbox_${uid}`
  const fRes = await fetch(`${firestoreUrl}?t=${Date.now()}`, { headers })
  if (!fRes.ok) return
  const fData = await fRes.json()
  const vals = fData.fields?.items?.arrayValue?.values || []
  const filtered = vals.filter((v: any) => {
    const item = fromFirestoreMap(v.mapValue?.fields || {})
    return String(item.id) !== String(idOrCreatedAt) && item.created_at !== String(idOrCreatedAt)
  })
  await fetch(firestoreUrl, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({
      fields: {
        items: { arrayValue: { values: filtered } },
        updatedAt: { integerValue: String(Date.now()) },
      },
    }),
  }).catch(() => {})
}

let notifPermissionRequested = false
let pushInitialized = false

// Inisialisasi Channel Notifikasi Android (High Priority agar muncul pop-up heads-up)
export async function setupNotificationChannel() {
  if (Capacitor.isNativePlatform()) {
    try {
      await LocalNotifications.createChannel({
        id: 'wa_inbox_channel',
        name: 'Konsultasi WhatsApp',
        description: 'Notifikasi konsulan pasien baru dari WhatsApp',
        importance: 5, // High / Heads-up
        visibility: 1,
        sound: 'default',
        vibration: true,
      })
    } catch (e) {
      console.warn('Failed to create notification channel:', e)
    }
  }
}

// Inisialisasi Real-time Firebase Cloud Messaging (Push Notifications)
/**
 * Alihkan navigasi ke tab Catat Pasien (/brainstorm) dan buka modal Inbox WhatsApp
 * Aman dipanggil dari PushNotification, LocalNotification, maupun PWA Notification onClick.
 */
export function openWaInboxInApp() {
  try {
    localStorage.setItem('doctoid_auto_open_inbox', 'true')
    sessionStorage.setItem('doctoid_auto_open_inbox', 'true')

    // Sinkronisasi data lokal seketika
    syncWaInboxToDexie()

    // 1. Beri tahu Layout agar navigate('/brainstorm')
    window.dispatchEvent(new CustomEvent('doctoid_nav_inbox'))

    // 2. Direct browser navigation fallback jika Layout belum mendengarkan
    if (window.location.pathname !== '/brainstorm') {
      window.history.pushState({}, '', '/brainstorm')
      window.dispatchEvent(new PopStateEvent('popstate'))
    }

    // 3. Picu buka modal seketika dan dengan jeda bertingkat
    window.dispatchEvent(new CustomEvent('doctoid_open_wa_inbox'))
    setTimeout(() => window.dispatchEvent(new CustomEvent('doctoid_open_wa_inbox')), 100)
    setTimeout(() => window.dispatchEvent(new CustomEvent('doctoid_open_wa_inbox')), 300)
    setTimeout(() => window.dispatchEvent(new CustomEvent('doctoid_open_wa_inbox')), 600)
    setTimeout(() => window.dispatchEvent(new CustomEvent('doctoid_open_wa_inbox')), 1000)
  } catch {}
}

export async function setupPushNotifications() {
  if (!Capacitor.isNativePlatform()) return

  try {
    if (!pushInitialized) {
      pushInitialized = true

      PushNotifications.addListener('registration', async (token) => {
        console.log('📱 FCM Device Token terdaftar:', token.value)
        await registerFcmTokenToServer(token.value)
      })

      PushNotifications.addListener('registrationError', (error) => {
        console.warn('⚠️ FCM Registration Error:', error)
      })

      PushNotifications.addListener('pushNotificationReceived', async (notification) => {
        console.log('📩 Push notification masuk saat app terbuka:', notification)
        const d = notification?.data
        if (d?.inboxId && d?.body) {
          const numId = Number(d.inboxId) || Date.now()
          const exists = await db.inboxQueue.get(numId)
          if (!exists) {
            await db.inboxQueue.put({
              id: numId,
              source: 'whatsapp',
              sender_name: d.title || 'Konsulan WhatsApp',
              sender_phone: '',
              raw_text: d.body,
              status: 'pending',
              created_at: new Date().toISOString(),
            })
            LocalNotifications.schedule({
              notifications: [
                {
                  id: getNotificationIdForItem({ id: numId }),
                  title: d.title || notification.title || 'Konsul Pasien Baru',
                  body: String(d.body).replace(/\n+/g, ' ').slice(0, 120),
                  channelId: 'wa_inbox_channel',
                  sound: 'default',
                  smallIcon: 'ic_stat_doctoid',
                  iconColor: '#2563EB',
                  extra: { type: 'wa_inbox', inboxId: numId },
                },
              ],
            }).catch(() => {})
          }
        }
        syncWaInboxToDexie()
      })

      PushNotifications.addListener('pushNotificationActionPerformed', async (notification) => {
        console.log('👆 Push notification ditekan di status bar / lockscreen:', notification)
        const d = notification?.notification?.data
        if (d?.inboxId && d?.body) {
          const numId = Number(d.inboxId) || Date.now()
          const exists = await db.inboxQueue.get(numId)
          if (!exists) {
            await db.inboxQueue.put({
              id: numId,
              source: 'whatsapp',
              sender_name: d.title || 'Konsulan WhatsApp',
              sender_phone: '',
              raw_text: d.body,
              status: 'pending',
              created_at: new Date().toISOString(),
            })
          }
        }
        openWaInboxInApp()
        syncWaInboxToDexie()
        await clearAllDeliveredNotifications()
      })
    }

    await PushNotifications.createChannel({
      id: 'wa_inbox_channel',
      name: 'Konsultasi WhatsApp',
      description: 'Notifikasi konsulan pasien baru dari WhatsApp',
      importance: 5,
      visibility: 1,
      sound: 'default',
      vibration: true,
    })

    let perm = await PushNotifications.checkPermissions()
    if (perm.receive !== 'granted') {
      perm = await PushNotifications.requestPermissions()
    }

    if (perm.receive === 'granted') {
      await PushNotifications.register()
    }

    // Jika sudah ada token tersimpan di cache lokal HP, pastikan tersinkron ke Firestore
    const cachedToken = localStorage.getItem('doctoid_fcm_token')
    if (cachedToken) {
      registerFcmTokenToServer(cachedToken).catch(() => {})
    }
  } catch (err) {
    console.warn('setupPushNotifications error:', err)
  }
}

export async function registerFcmTokenToServer(token: string) {
  if (!token) return

  try {
    localStorage.setItem('doctoid_fcm_token', token)
  } catch {}

  // 1. Kirim langsung ke Gateway VM Port 3001
  try {
    await postToGateway('/api/register-fcm-token', { token, registered_at: new Date().toISOString() })
  } catch {}

  // 2. Simpan juga ke Cloud Firestore doctoid/fcm_tokens (Port 443 HTTPS, selalu tembus seluler)
  try {
    const authHeaders = await getFirestoreAuthHeaders()
    if (!authHeaders.Authorization) return
    const firestoreUrl = `https://firestore.googleapis.com/v1/projects/docto-id/databases/(default)/documents/doctoid/fcm_tokens`
    let existingTokens: string[] = []
    const getRes = await fetch(`${firestoreUrl}?t=${Date.now()}`, { headers: authHeaders })
    if (getRes.ok) {
      const gData = await getRes.json()
      const vals = gData.fields?.tokens?.arrayValue?.values || []
      existingTokens = vals.map((v: any) => v.stringValue).filter(Boolean)
    }

    if (!existingTokens.includes(token)) {
      existingTokens.push(token)
      if (existingTokens.length > 25) existingTokens = existingTokens.slice(-25)

      const payload = {
        fields: {
          tokens: {
            arrayValue: {
              values: existingTokens.map((t) => ({ stringValue: t })),
            },
          },
          updatedAt: {
            integerValue: String(Date.now()),
          },
        },
      }

      await fetch(firestoreUrl, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify(payload),
      })
    }
  } catch {}
}

// Hitung ID integer konsisten (deterministik) untuk notifikasi agar dapat dibatalkan spesifik per item
export function getNotificationIdForItem(item: any): number {
  const str = String(item?.id || item?.timestamp || item?.created_at || 'inbox')
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i)
    hash |= 0
  }
  return Math.abs(hash) % 2147483647
}

// Bersihkan notifikasi konsulan dari tray status bar HP Android
export async function clearDeliveredNotifications(itemId?: number | string) {
  if (!Capacitor.isNativePlatform()) return

  try {
    const delivered = await LocalNotifications.getDeliveredNotifications().catch(() => ({ notifications: [] }))
    const deliveredList = delivered.notifications || []

    if (itemId !== undefined) {
      const hashedId = getNotificationIdForItem({ id: itemId })
      const numId = Number(itemId)
      const candidateIds = new Set<number>([hashedId])
      if (Number.isFinite(numId) && numId > 0 && numId < 2147483647) {
        candidateIds.add(numId)
      }

      await LocalNotifications.cancel({
        notifications: Array.from(candidateIds).map((id) => ({ id })),
      }).catch(() => {})

      const keyStr = String(itemId)
      const matching = deliveredList.filter((n: any) => {
        if (candidateIds.has(n?.id)) return true
        const ex = n?.extra || {}
        return String(ex.inboxId || '') === keyStr || String(ex.created_at || '') === keyStr
      })
      if (matching.length > 0) {
        await LocalNotifications.removeDeliveredNotifications({
          notifications: matching,
        }).catch(() => {})
      }
    }
  } catch {}

  try {
    const pendingCount = await db.inboxQueue.where('status').equals('pending').count()
    if (pendingCount === 0) {
      await LocalNotifications.removeAllDeliveredNotifications().catch(() => {})
      await PushNotifications.removeAllDeliveredNotifications().catch(() => {})
    }
  } catch {}
}

// Bersihkan seluruh notifikasi konsulan WhatsApp dari status bar
export async function clearAllDeliveredNotifications() {
  if (!Capacitor.isNativePlatform()) return
  try {
    await LocalNotifications.removeAllDeliveredNotifications().catch(() => {})
  } catch {}
  try {
    await PushNotifications.removeAllDeliveredNotifications().catch(() => {})
  } catch {}
}

async function updateInboxItemStatus(idOrCreatedAt: number | string, targetStatus: 'dismissed' | 'imported') {
  let matchedId: number | string | undefined
  let matchedCreatedAt: string | undefined
  try {
    const keyStr = String(idOrCreatedAt)
    const numKey = Number(idOrCreatedAt)
    let match = Number.isFinite(numKey) && numKey > 0 ? await db.inboxQueue.get(numKey) : undefined
    if (!match) {
      match = await db.inboxQueue
        .filter((q) => String(q.id) === keyStr)
        .first()
    }
    if (!match) {
      match = await db.inboxQueue
        .filter((q) => q.created_at === keyStr)
        .first()
    }
    if (match) {
      matchedId = match.id
      matchedCreatedAt = match.created_at
      if (match.id !== undefined) {
        await db.inboxQueue.update(match.id, { status: targetStatus })
      }
    }
  } catch {}

  recordLocalDismissal(matchedId ?? idOrCreatedAt, matchedCreatedAt)
  clearDeliveredNotifications(idOrCreatedAt)
  triggerCloudSync(100)

  const remoteOps: Promise<any>[] = [removeInboxItemFromFirestore(idOrCreatedAt)]
  if (canUseDirectGatewayHttp()) {
    remoteOps.push(postToGateway('/api/inbox/dismiss', { id: idOrCreatedAt }, 8000))
  } else {
    remoteOps.push(sendRelayCommand('dismiss_inbox', { itemId: { stringValue: String(idOrCreatedAt) } }))
  }
  await Promise.allSettled(remoteOps)
}

/**
 * Abaikan satu item konsulan WA dan sinkronkan ke server & cloud
 */
export async function dismissInboxItem(idOrCreatedAt: number | string) {
  await updateInboxItemStatus(idOrCreatedAt, 'dismissed')
}

/**
 * Tandai satu item konsulan WA sebagai 'imported' (sudah dicatat ke rekam medis) dan hapus dari antrean server
 */
export async function markInboxItemImported(idOrCreatedAt: number | string) {
  await updateInboxItemStatus(idOrCreatedAt, 'imported')
}

/**
 * Bersihkan seluruh antrean konsulan WA (Abaikan Semua) baik lokal maupun cloud server
 */
export async function dismissAllInboxItems() {
  const now = Date.now()
  localClearGraceAtMs = now
  localClearGraceUntil = now + 30000

  try {
    const pendingList = await db.inboxQueue.where('status').equals('pending').toArray()
    for (const loc of pendingList) {
      recordLocalDismissal(loc.id || '', loc.created_at)
    }
    await db.inboxQueue.where('status').equals('pending').modify({ status: 'dismissed' })
  } catch {}

  clearAllDeliveredNotifications()
  triggerCloudSync(100)

  const firestoreClear = (async () => {
    const uid = getActiveUserUid()
    if (!uid) return
    const authHeaders = await getFirestoreAuthHeaders()
    if (!authHeaders.Authorization) return
    const firestoreUrl = `https://firestore.googleapis.com/v1/projects/docto-id/databases/(default)/documents/doctoid/inbox_${uid}`
    await fetch(firestoreUrl, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({
        fields: {
          items: { arrayValue: { values: [] } },
          updatedAt: { integerValue: String(Date.now()) },
        },
      }),
    })
  })()

  const remoteOps: Promise<any>[] = [firestoreClear]
  if (canUseDirectGatewayHttp()) {
    remoteOps.push(postToGateway('/api/inbox/clear', { all: true }, 8000))
  } else {
    remoteOps.push(sendRelayCommand('clear_inbox'))
  }
  await Promise.allSettled(remoteOps)
}

// Daftarkan listener klik notifikasi agar saat notifikasi di status bar ditekan, langsung membuka modal inbox
if (typeof window !== 'undefined') {
  try {
    if (Capacitor.isNativePlatform()) {
      setupNotificationChannel()
      setupPushNotifications()

      LocalNotifications.addListener('localNotificationActionPerformed', async (notification) => {
        const extra = notification.notification?.extra || {}
        const channelId = notification.notification?.channelId
        const notifType = extra.type || (channelId === 'wa_inbox_channel' ? 'wa_inbox' : 'brainstorm')

        if (notifType === 'wa_inbox') {
          openWaInboxInApp()
          syncWaInboxToDexie()
          await clearDeliveredNotifications(extra.inboxId ?? notification.notification?.id)
        } else {
          if (notifType === 'visite') {
            if (extra.patientId) {
              sessionStorage.setItem('doctoid_open_visite_patient_id', String(extra.patientId))
              window.dispatchEvent(new CustomEvent('doctoid_nav_visite', { detail: extra }))
            }
          } else if (notifType === 'patient_profile') {
            if (extra.patientId) {
              window.dispatchEvent(new CustomEvent('doctoid_nav_route', { detail: { route: extra.route || `/pasien/${extra.patientId}` } }))
            }
          } else {
            // Default Brainstorm / Catat Pasien: buka form rekam medis, JANGAN buka modal inbox
            sessionStorage.removeItem('doctoid_auto_open_inbox')
            localStorage.removeItem('doctoid_auto_open_inbox')
            window.dispatchEvent(new CustomEvent('doctoid_nav_route', { detail: { route: '/brainstorm' } }))
          }

          if (channelId === PARSER_CHANNEL_ID || extra.isParserNotif || notifType !== 'wa_inbox') {
            await clearParserNotifications({
              type: notifType,
              patientId: extra.patientId,
              patientName: extra.patientName,
            }).catch(() => {})
          }
        }

        if (notification.notification?.id) {
          const delivered = await LocalNotifications.getDeliveredNotifications().catch(() => ({ notifications: [] }))
          const matched = (delivered.notifications || []).filter((n) => n.id === notification.notification.id)
          if (matched.length > 0) {
            await LocalNotifications.removeDeliveredNotifications({ notifications: matched }).catch(() => {})
          }
        }
      })
    }
  } catch {}
}

const notifiedLocalIds = new Set<string>()

export async function sendLocalNotification(item: any) {
  const notifKey = String(item?.id || item?.created_at || '')
  if (notifKey) {
    if (notifiedLocalIds.has(notifKey)) return
    notifiedLocalIds.add(notifKey)
    if (notifiedLocalIds.size > 500) {
      const oldest = notifiedLocalIds.values().next().value
      if (oldest) notifiedLocalIds.delete(oldest)
    }
  }
  let patientName = item.parsed_data?.nama_depan || ''
  let rawAge = item.parsed_data?.usia || ''

  const hasSuspiciousName =
    !patientName ||
    /atas nama|igd|bade\s*lapor|ass?l?m|dokter|izin|ijin|konsul/i.test(patientName) ||
    item.parsed_data?.title === 'dr.'

  if (hasSuspiciousName) {
    const demo = extractDemografi(item.raw_text || '')
    if (demo.nama_depan) {
      patientName = `${demo.title ? demo.title + ' ' : ''}${demo.nama_depan}`.trim()
      if (demo.usia && !rawAge) rawAge = demo.usia
    }
  } else if (item.parsed_data?.title) {
    patientName = `${item.parsed_data.title} ${patientName}`.trim()
  }

  if (!patientName) patientName = item.sender_name || 'Konsul Pasien Baru'
  const formattedAge = rawAge ? ` (${rawAge.replace(/\s*tahun/i, ' th').trim()})` : ''
  const title = `${patientName}${formattedAge}`.trim()
  const snippet = item.raw_text
    ? item.raw_text.replace(/\n+/g, ' ').slice(0, 120)
    : 'Pesan konsulan baru masuk dari WhatsApp.'

  // 1. Android Native Local Notifications
  try {
    if (Capacitor.isNativePlatform()) {
      // Jika push notifications (FCM) sudah aktif/terdaftar pada HP dokter,
      // FCM cloud push sudah otomatis menembakkan notifikasi status bar.
      // Hindari memicu LocalNotification agar tidak muncul 2 kartu notifikasi kembar (double) di tray HP.
      const hasFcmToken = Boolean(localStorage.getItem('doctoid_fcm_token'))
      if (hasFcmToken) {
        return
      }

      if (!notifPermissionRequested) {
        notifPermissionRequested = true
        const check = await LocalNotifications.checkPermissions()
        if (check.display !== 'granted') {
          await LocalNotifications.requestPermissions()
        }
      }

      await LocalNotifications.schedule({
        notifications: [
          {
            id: getNotificationIdForItem(item),
            title: title,
            body: snippet,
            channelId: 'wa_inbox_channel',
            sound: 'default',
            smallIcon: 'ic_stat_doctoid',
            iconColor: '#2563EB',
            extra: {
              type: 'wa_inbox',
              inboxId: item.id,
            },
          },
        ],
      })
      return
    }
  } catch (err) {
    console.warn('Native notification error:', err)
  }

  // 2. Web / PWA Notification Fallback
  try {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'granted') {
        const notif = new Notification(title, {
          body: snippet,
          icon: '/favicon.ico',
        })
        notif.onclick = () => {
          window.focus()
          openWaInboxInApp()
        }
      } else if (Notification.permission !== 'denied' && !notifPermissionRequested) {
        notifPermissionRequested = true
        Notification.requestPermission()
      }
    }
  } catch {}
}

function fromFirestoreMap(fields: Record<string, any>): any {
  const result: any = {}
  for (const [key, val] of Object.entries(fields)) {
    if ('stringValue' in val) result[key] = val.stringValue
    else if ('integerValue' in val) result[key] = Number(val.integerValue)
    else if ('doubleValue' in val) result[key] = val.doubleValue
    else if ('booleanValue' in val) result[key] = val.booleanValue
    else if ('arrayValue' in val) {
      result[key] = (val.arrayValue.values || []).map((v: any) =>
        v.mapValue ? fromFirestoreMap(v.mapValue.fields || {}) : (v.stringValue ?? v.integerValue)
      )
    } else if ('mapValue' in val) {
      result[key] = fromFirestoreMap(val.mapValue.fields || {})
    }
  }
  return result
}

export async function syncWaInboxToDexie() {
  if (isSyncRunning) return
  isSyncRunning = true

  try {
    let rawItems: any[] = []
    let serverResponded = false
    let usedSource: 'gateway' | 'firestore' = 'firestore'

    const uid = getActiveUserUid()
    const firestoreUrl = uid
      ? `https://firestore.googleapis.com/v1/projects/docto-id/databases/(default)/documents/doctoid/inbox_${uid}?t=${Date.now()}`
      : ''
    const gatewayUrl = getGatewayUrl()

    const fetchFirestore = async (): Promise<any[]> => {
      if (!firestoreUrl) throw new Error('User UID not ready')
      const headers = await getFirestoreAuthHeaders()
      if (!headers.Authorization) throw new Error('No Firebase auth token')
      const fData = await fetchHttpJson(firestoreUrl, 8000, headers)
      const vals = fData?.fields?.items?.arrayValue?.values || []
      return vals.map((v: any) => fromFirestoreMap(v.mapValue?.fields || {}))
    }

    const fetchGateway = async (): Promise<any[]> => {
      const isLocalBrowser =
        typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
        !Capacitor.isNativePlatform()
      try {
        const gData = await fetchHttpJson(`${gatewayUrl}/api/inbox?t=${Date.now()}`, 15000)
        if (!Array.isArray(gData)) throw new Error('Gateway response not array')
        return gData
      } catch (err) {
        if (isLocalBrowser) {
          const proxyData = await fetchHttpJson(`/api/inbox?t=${Date.now()}`, 15000)
          if (Array.isArray(proxyData)) return proxyData
        }
        throw err
      }
    }

    // Otoritas tunggal deterministik: tidak membalap Gateway vs Firestore (cegah kartu muncul-hilang)
    const directHttp = canUseDirectGatewayHttp()
    if (directHttp) {
      try {
        rawItems = await fetchGateway()
        serverResponded = true
        usedSource = 'gateway'
      } catch {
        try {
          rawItems = await fetchFirestore()
          serverResponded = true
          usedSource = 'firestore'
        } catch {}
      }
    } else {
      try {
        rawItems = await fetchFirestore()
        serverResponded = true
        usedSource = 'firestore'
      } catch {}
    }

    if (!serverResponded || !Array.isArray(rawItems)) return

    const nowMs = Date.now()
    for (const [k, exp] of localDismissedUntil.entries()) {
      if (exp <= nowMs) localDismissedUntil.delete(k)
    }

    const items = rawItems.filter((it) => !isLocallyDismissed(it))

    // Sinkronisasi penghapusan & penulisan atomik dalam 1 transaksi Dexie agar tidak memicu re-render berulang
    const isAuthoritativeSource = usedSource === 'gateway' || !directHttp
    const inClearGrace = nowMs < localClearGraceUntil

    if (items.length === 0) {
      consecutiveEmptyReads += 1
      if ((isAuthoritativeSource && consecutiveEmptyReads >= 2) || inClearGrace) {
        await db.inboxQueue.where('status').equals('pending').modify({ status: 'dismissed' })
      }
      return
    }

    consecutiveEmptyReads = 0
    let dbChanged = false

    await db.transaction('rw', db.inboxQueue, async () => {
      if (isAuthoritativeSource) {
        const activeServerIds = new Set<string>()
        const activeServerTimes = new Set<string>()
        items.forEach((it) => {
          if (it.id !== undefined && it.id !== null) activeServerIds.add(String(it.id))
          else if (it.created_at) activeServerTimes.add(String(it.created_at))
        })

        const localPending = await db.inboxQueue.where('status').equals('pending').toArray()
        for (const loc of localPending) {
          const locIdStr = loc.id !== undefined && loc.id !== null ? String(loc.id) : ''
          const stillOnServer = locIdStr
            ? activeServerIds.has(locIdStr)
            : Boolean(loc.created_at && activeServerTimes.has(String(loc.created_at)))
          if (!stillOnServer && loc.id !== undefined) {
            await db.inboxQueue.update(loc.id, { status: 'dismissed' })
            dbChanged = true
          }
        }
      }

      for (const item of items) {
        if (!item.raw_text && (!item.attachments || item.attachments.length === 0)) continue

        const numId = typeof item.id === 'number' ? item.id : Number(item.id) || undefined
        // Cocokkan ketat memakai ID primer agar 2 konsulan di detik yang sama tidak saling menimpa
        const existing = numId
          ? await db.inboxQueue.get(numId)
          : item.id !== undefined && item.id !== null
          ? await db.inboxQueue.filter((q) => String(q.id) === String(item.id)).first()
          : item.created_at
          ? await db.inboxQueue.filter((q) => q.created_at === item.created_at).first()
          : undefined

        if (!existing) {
          await db.inboxQueue.put({
            ...(numId ? { id: numId } : {}),
            source: 'whatsapp',
            sender_name: item.sender_name || 'Konsulan WhatsApp',
            sender_phone: item.sender_phone || '',
            raw_text: item.raw_text || '',
            parsed_data: item.parsed_data || undefined,
            attachments: sanitizeInboxAttachments(item.attachments || []),
            status: 'pending',
            created_at: item.created_at || new Date().toISOString(),
          })
          dbChanged = true
          sendLocalNotification(item)
        } else if (existing.status === 'pending') {
          const incomingAtts = item.attachments || []
          const existingAtts = existing.attachments || []
          const newAttachCount = incomingAtts.length
          const oldAttachCount = existingAtts.length
          const textChanged = Boolean(item.raw_text && item.raw_text !== existing.raw_text)
          const resolvedAttachments = sanitizeInboxAttachments(incomingAtts, existingAtts)

          const anyNewDataUrl = resolvedAttachments.some(
            (resolved, idx) => isValidImageDataUrl(resolved.dataUrl) && !isValidImageDataUrl(existingAtts[idx]?.dataUrl)
          )
          const anyUrlChanged = resolvedAttachments.some(
            (resolved, idx) => resolved.url !== (existingAtts[idx]?.url || '')
          )
          const attachUpdated =
            newAttachCount !== oldAttachCount || anyNewDataUrl || anyUrlChanged

          if (attachUpdated || textChanged) {
            await db.inboxQueue.update(existing.id!, {
              raw_text: item.raw_text || existing.raw_text,
              attachments: resolvedAttachments,
              parsed_data: item.parsed_data || existing.parsed_data,
              created_at: item.created_at || existing.created_at,
            })
            dbChanged = true
          }
        }
      }
    })

    if (dbChanged) {
      await autoRepairMissingAttachmentMedia().catch(() => {})
    }
  } catch {
    // Silent catch agar tidak mengganggu UI dokter
  } finally {
    isSyncRunning = false
  }
}

export function useWaInboxSync(intervalMs = 4000) {
  useEffect(() => {
    let isCancelled = false

    // Minta izin notifikasi sejak dini agar konsulan berikutnya tidak terhambat popup sistem
    if (Capacitor.isNativePlatform()) {
      setupNotificationChannel()
      setupPushNotifications()
      LocalNotifications.checkPermissions()
        .then((status) => {
          if (status.display !== 'granted') {
            LocalNotifications.requestPermissions()
          }
        })
        .catch(() => {})
    }

    const run = async () => {
      if (isCancelled) return
      await syncWaInboxToDexie()
    }

    run()
    const timer = setInterval(run, intervalMs)

    return () => {
      isCancelled = true
      clearInterval(timer)
    }
  }, [intervalMs])
}
