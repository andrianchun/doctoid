import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'

export const PARSER_CHANNEL_ID = 'ai_parser_channel'

let channelCreated = false

export interface NotificationExtraPayload {
  type?: 'brainstorm' | 'visite' | 'patient_profile' | 'wa_inbox'
  route?: string
  patientId?: number
  date?: string
  patientName?: string
  [key: string]: any
}

interface TrackedParserNotif {
  id: number
  type: NonNullable<NotificationExtraPayload['type']>
  patientId?: number
  patientName?: string
}

const STORAGE_KEY = 'doctoid_active_parser_notifs'
const activeWebNotifications = new Map<number, Notification>()

function readTrackedNotifs(): TrackedParserNotif[] {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY) || localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeTrackedNotifs(list: TrackedParserNotif[]) {
  try {
    const serialized = JSON.stringify(list)
    sessionStorage.setItem(STORAGE_KEY, serialized)
    localStorage.setItem(STORAGE_KEY, serialized)
  } catch {}
}

function computeDeterministicNotifId(key: string): number {
  let hash = 0
  for (let i = 0; i < key.length; i++) {
    hash = (hash << 5) - hash + key.charCodeAt(i)
    hash |= 0
  }
  // Rentang aman positif Android notification IDs (hindari bentrok dengan wa_inbox_channel)
  return (Math.abs(hash) % 900000) + 100000
}

function matchesFilter(
  entry: { type?: string; patientId?: number; patientName?: string },
  filter?: { type?: NotificationExtraPayload['type']; patientId?: number; patientName?: string }
): boolean {
  if (!filter) return true
  if (filter.type && entry.type && entry.type !== filter.type) return false
  if (filter.patientId !== undefined && entry.patientId !== undefined && entry.patientId !== filter.patientId) {
    return false
  }
  if (
    filter.patientName &&
    entry.patientName &&
    entry.patientName.trim().toLowerCase() !== filter.patientName.trim().toLowerCase()
  ) {
    return false
  }
  return true
}

/**
 * Hapus notifikasi "SIMRS / WA Selesai Diparsing" dari status bar HP & Web
 * saat dokter sudah menyimpan pasien, menerapkan visite, atau mengosongkan form.
 */
export async function clearParserNotifications(filter?: {
  type?: NotificationExtraPayload['type']
  patientId?: number
  patientName?: string
}): Promise<void> {
  const tracked = readTrackedNotifs()
  const toRemove = tracked.filter((t) => matchesFilter(t, filter))
  const remaining = tracked.filter((t) => !matchesFilter(t, filter))
  writeTrackedNotifs(remaining)

  // Tutup Web Notification yang masih aktif bila cocok filter
  for (const item of toRemove) {
    const webNotif = activeWebNotifications.get(item.id)
    if (webNotif) {
      try {
        webNotif.close()
      } catch {}
      activeWebNotifications.delete(item.id)
    }
  }
  if (!filter) {
    for (const [id, webNotif] of activeWebNotifications.entries()) {
      try {
        webNotif.close()
      } catch {}
      activeWebNotifications.delete(id)
    }
  }

  if (!Capacitor.isNativePlatform()) return

  try {
    const cancelList = toRemove.map((t) => ({ id: t.id }))
    if (cancelList.length > 0) {
      await LocalNotifications.cancel({ notifications: cancelList }).catch(() => {})
    }

    const delivered = await LocalNotifications.getDeliveredNotifications().catch(() => ({ notifications: [] }))
    const deliveredItems = delivered.notifications || []
    const trackedIds = new Set(toRemove.map((t) => t.id))

    const matchingDelivered = deliveredItems.filter((n: any) => {
      const extra = n?.extra || {}
      const isParserChannel = n?.channelId === PARSER_CHANNEL_ID || Boolean(extra.isParserNotif)
      const isParserTitle =
        typeof n?.title === 'string' &&
        (n.title.includes('Selesai Diparsing') || n.title.includes('Berhasil Memasukkan Data'))
      if (!isParserChannel && !isParserTitle && !trackedIds.has(n?.id)) {
        return false
      }
      if (!filter) return true
      if (trackedIds.has(n?.id)) return true
      return matchesFilter(
        { type: extra.type, patientId: extra.patientId, patientName: extra.patientName },
        filter
      )
    })

    if (matchingDelivered.length > 0) {
      await LocalNotifications.cancel({
        notifications: matchingDelivered.map((n: any) => ({ id: n.id })),
      }).catch(() => {})
      await LocalNotifications.removeDeliveredNotifications({
        notifications: matchingDelivered,
      }).catch(() => {})
    }
  } catch (err) {
    console.warn('clearParserNotifications error:', err)
  }
}

/**
 * Memicu notifikasi lokal ke status bar Android (Heads-up pop-up) dan Web Notification
 * ketika proses background parser SIMRS / WA selesai.
 */
export async function notifyParserFinished(
  patientName: string,
  detail: string = 'Data siap diterapkan ke buku log pasien',
  extraData?: NotificationExtraPayload
) {
  const type = extraData?.type || 'brainstorm'
  const title = 'Berhasil Memasukkan Data'
  const body = `Data ${patientName}: ${detail}`

  const resolvedExtra: NotificationExtraPayload = {
    type,
    route: extraData?.route || '/brainstorm',
    patientId: extraData?.patientId,
    date: extraData?.date,
    patientName,
    isParserNotif: true,
    ...extraData,
  }

  const dedupKey = `parser:${type}:${resolvedExtra.patientId ?? patientName.trim().toLowerCase()}`
  const notifId = computeDeterministicNotifId(dedupKey)

  const current = readTrackedNotifs().filter((t) => t.id !== notifId)
  current.push({
    id: notifId,
    type,
    patientId: resolvedExtra.patientId,
    patientName,
  })
  writeTrackedNotifs(current)

  // 1. Android Status Bar (Native Local Notification)
  if (Capacitor.isNativePlatform()) {
    try {
      if (!channelCreated) {
        await LocalNotifications.createChannel({
          id: PARSER_CHANNEL_ID,
          name: 'Proses AI SIMRS & Konsul',
          description: 'Notifikasi saat analisis AI foto SIMRS atau pesan selesai diproses',
          importance: 5, // Priority tinggi: muncul sebagai pop-up heads-up di layar
          visibility: 1,
          sound: 'default',
          vibration: true,
        }).catch(() => {})
        channelCreated = true
      }

      const perm = await LocalNotifications.checkPermissions().catch(() => ({ display: 'prompt' as const }))
      if (perm.display !== 'granted') {
        await LocalNotifications.requestPermissions().catch(() => {})
      }

      // Batalkan notifikasi lama ber-ID sama sebelum men-schedule ulang
      await LocalNotifications.cancel({ notifications: [{ id: notifId }] }).catch(() => {})

      await LocalNotifications.schedule({
        notifications: [
          {
            id: notifId,
            title,
            body,
            channelId: PARSER_CHANNEL_ID,
            sound: 'default',
            smallIcon: 'ic_stat_doctoid',
            iconColor: '#2563EB',
            autoCancel: true,
            extra: resolvedExtra,
          },
        ],
      })
      return
    } catch (err) {
      console.warn('Native LocalNotification error:', err)
    }
  }

  // 2. Web / PWA Notification Fallback
  try {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      const showWebNotif = () => {
        const prev = activeWebNotifications.get(notifId)
        if (prev) {
          try {
            prev.close()
          } catch {}
        }
        const notif = new Notification(title, {
          body,
          tag: dedupKey,
          icon: '/favicon.ico',
          data: resolvedExtra,
        })
        activeWebNotifications.set(notifId, notif)
        notif.onclose = () => {
          activeWebNotifications.delete(notifId)
        }
        notif.onclick = () => {
          window.focus()
          clearParserNotifications({
            type,
            patientId: resolvedExtra.patientId,
            patientName,
          }).catch(() => {})
          if (resolvedExtra.type === 'visite' && resolvedExtra.patientId) {
            window.dispatchEvent(new CustomEvent('doctoid_nav_visite', { detail: resolvedExtra }))
          } else if (resolvedExtra.type === 'patient_profile' && resolvedExtra.patientId) {
            window.dispatchEvent(new CustomEvent('doctoid_nav_route', { detail: { route: resolvedExtra.route || `/pasien/${resolvedExtra.patientId}` } }))
          } else if (resolvedExtra.route) {
            window.dispatchEvent(new CustomEvent('doctoid_nav_route', { detail: { route: resolvedExtra.route } }))
          }
        }
      }

      if (Notification.permission === 'granted') {
        showWebNotif()
      } else if (Notification.permission !== 'denied') {
        Notification.requestPermission().then((p) => {
          if (p === 'granted') {
            showWebNotif()
          }
        }).catch(() => {})
      }
    }
  } catch (err) {
    console.warn('Web notification error:', err)
  }
}
