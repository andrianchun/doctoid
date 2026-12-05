import { db } from './db'
import { encryptJson, decryptJson, syncIdFromEntropy } from './crypto'
import { Capacitor } from '@capacitor/core'
import { getFirestore, initializeFirestore, doc, getDoc, setDoc, onSnapshot, type Firestore } from 'firebase/firestore'
import {
  getFirebaseApp, getFirebaseAuth, getSavedUserProfile, saveUserProfile,
  saveDoctorSpecialty, getDoctorSpecialty, ensureFirebaseAuthSession, type UserProfile
} from './auth'
import { cachePatients, cacheAllPatients, cacheNotes, cacheHospitals, cacheWards } from './utils/dataCache'
import { isNonTherapyText } from './parser'
import { getLocalDateString } from './utils/dateFormat'
import { getWaMediaGatewayBase, isValidImageDataUrl, normalizeMediaUrl } from './components/ClinicalMediaCard'

/* Zero-knowledge sync & Cloud sync engine dengan proteksi Wipe-Out, Auto-Trigger, & Anti-Pingpong. */

export const TABLES = [
  'patients',
  'progressNotes',
  'doctorPreferences',
  'hospitals',
  'wards',
  'templates',
  'regexRules',
  'therapyHistory',
  'penunjang',
  'poliLogs',
] as const

const DELETED_RECORDS_KEY = 'doctoid_deleted_records'

export function getDeletedRecordIds(): Record<string, number[]> {
  try {
    const raw = localStorage.getItem(DELETED_RECORDS_KEY)
    if (raw) return JSON.parse(raw)
  } catch {}
  return {}
}

export function recordDeletedId(table: string, id: number) {
  try {
    const current = getDeletedRecordIds()
    const list = current[table] || []
    if (!list.includes(id)) {
      list.push(id)
      // Simpan maksimal 100 id terhapus terakhir per tabel
      current[table] = list.slice(-100)
      localStorage.setItem(DELETED_RECORDS_KEY, JSON.stringify(current))
    }
  } catch {}
}

export const getDeviceId = () => {
  let id = localStorage.getItem('doctoid_device_id')
  if (!id) {
    id = crypto.randomUUID()
    localStorage.setItem('doctoid_device_id', id)
  }
  return id
}

let firestoreDb: Firestore | null = null
export function getFirestoreDb(): Firestore {
  if (!firestoreDb) {
    const app = getFirebaseApp()
    try {
      firestoreDb = initializeFirestore(app, {
        ignoreUndefinedProperties: true,
      })
    } catch {
      firestoreDb = getFirestore(app)
    }
  }
  return firestoreDb
}

async function fb() {
  const fs = getFirestoreDb()
  return { fs, doc, getDoc, setDoc, onSnapshot }
}

export const fbConfigured = () => true

let isImporting = false
export const getIsImporting = () => isImporting

let syncDebounceTimer: any = null

/**
 * Inisialisasi Sinkronisasi Cloud Real-Time (Two-Way Live Sync)
 * Mendengarkan snapshot Firestore secara langsung tanpa jeda
 */
export function initRealtimeCloudSync(uid: string): () => void {
  if (!uid || uid === 'local') return () => {}
  const fs = getFirestoreDb()
  const ref = doc(fs, 'users', uid)
  const currentDeviceId = getDeviceId()

  const unsubscribe = onSnapshot(
    ref,
    async (snap) => {
      // Abaikan write lokal yang belum selesai dari device ini sendiri (anti-loop)
      if (snap.metadata.hasPendingWrites) return

      if (!snap.exists()) {
        // Jika dokumen cloud belum ada tapi lokal punya data, push data awal ke cloud
        const local = await exportTables()
        let hasData = false
        for (const t of TABLES) {
          if (local[t] && local[t].length > 0) {
            hasData = true
            break
          }
        }
        if (hasData) {
          await syncUserCloud(uid, true)
        }
        return
      }

      const remote = snap.data() as {
        tables?: Record<string, unknown[]>
        deletedIds?: Record<string, number[]>
        updatedAt?: number | string
        lastModifiedBy?: string
        displayName?: string
        photoURL?: string
        specialty?: string
        email?: string
        source?: string
        isAuthoritative?: boolean
      }

      if (remote.tables && typeof remote.tables === 'object') {
        const lastPush = Number(localStorage.getItem('doctoid_last_push') ?? 0)
        const lastImportedRemote = Number(localStorage.getItem('doctoid_last_imported_remote') ?? 0)
        const remoteUpdatedAt =
          typeof remote.updatedAt === 'number'
            ? remote.updatedAt
            : remote.updatedAt
            ? new Date(remote.updatedAt).getTime()
            : 0

        const isFromOtherDevice = !!remote.lastModifiedBy && remote.lastModifiedBy !== currentDeviceId
        const isDeviceFresh = lastPush === 0 || lastImportedRemote === 0
        const isRemoteNewer = remoteUpdatedAt > lastPush
        const isNewRemoteSnapshot = remoteUpdatedAt > 0 && remoteUpdatedAt !== lastImportedRemote

        // APK adalah Single Source of Truth (SSOT). Jika remote dari APK atau client saat ini adalah Web, terapkan snapshot secara presisi (authoritative)
        const isClientWeb = !Capacitor.isNativePlatform()

        // Proteksi Otoritas Mutlak APK (Single Source of Truth):
        // Jika client saat ini adalah APK di HP, dan data di cloud berasal dari 'web' atau tidak authoritative,
        // DILARANG MENARIK (pull) data tersebut agar 130 pasien di HP dokter tidak pernah tertimpa data usang web!
        // Sebaliknya, APK menjadwalkan PUSH otoritasnya ke cloud.
        if (!isClientWeb && (remote.source === 'web' || !remote.isAuthoritative)) {
          console.log('[Sync SSOT] Cloud saat ini berasal dari Web/tidak authoritative. Menolak pull, menjadwalkan PUSH otoritas dari APK.')
          triggerCloudSync(500)
          return
        }

        const isAuthoritative = remote.source === 'apk' || remote.isAuthoritative === true || isClientWeb
        const sessionReconciled = sessionStorage.getItem('doctoid_reconciled_ts') === String(remoteUpdatedAt)

        // Tarik data (pull) jika:
        // 1. Ada snapshot remote baru yang belum diimpor oleh device ini, ATAU
        // 2. Snapshot berasal dari perangkat lain (misal APK di HP), ATAU
        // 3. Timestamp remote lebih baru, ATAU
        // 4. Perangkat lokal baru belum pernah sinkron, ATAU
        // 5. Client adalah Web dan belum rekonsiliasi authoritative di sesi ini
        if (isNewRemoteSnapshot || isFromOtherDevice || isRemoteNewer || isDeviceFresh || (isClientWeb && !sessionReconciled)) {
          const imported = await safeImportTables(remote.tables, remote.deletedIds, isAuthoritative)
          if (imported) {
            localStorage.setItem('doctoid_last_imported_remote', String(remoteUpdatedAt))
            localStorage.setItem('doctoid_last_push', String(remoteUpdatedAt || Date.now()))
            sessionStorage.setItem('doctoid_reconciled_ts', String(remoteUpdatedAt))
            window.dispatchEvent(new CustomEvent('doctoid_data_synced'))
          }
        }
        // JANGAN PERNAH memicu push balik (triggerCloudSync) dari dalam listener onSnapshot!
        // Listener snapshot hanya bertugas menerima pembaruan, bukan memantulkan data kembali ke cloud.

        // Update profil dokter jika ada pembaruan di cloud
        if (remote.displayName || remote.photoURL || remote.specialty) {
          const current = getSavedUserProfile()
          const updatedProfile: UserProfile = {
            uid,
            email: remote.email || current?.email || null,
            displayName: remote.displayName || current?.displayName || 'Dokter',
            photoURL: remote.photoURL || current?.photoURL || null,
            specialty: remote.specialty || current?.specialty || getDoctorSpecialty(),
          }
          saveUserProfile(updatedProfile)
          if (updatedProfile.specialty) {
            saveDoctorSpecialty(updatedProfile.specialty)
          }
        }
      }
    },
    (error) => {
      console.warn('Realtime cloud sync listener warning:', error)
    }
  )

  return unsubscribe
}

/**
 * Pemicu Sinkronisasi Cloud Otomatis (Debounced 200ms)
 * Otomatis dipanggil saat ada perubahan tabel database lokal (Faskes, Pasien, CPPT, Template, dll)
 */
export function triggerCloudSync(delayMs = 200) {
  if (isImporting) return
  if (syncDebounceTimer) clearTimeout(syncDebounceTimer)

  syncDebounceTimer = setTimeout(async () => {
    const saved = getSavedUserProfile()
    if (saved?.uid && saved.uid !== 'local') {
      try {
        await syncUserCloud(saved.uid, true)
      } catch (err) {
        console.warn('Auto cloud sync background push warning:', err)
      }
    }
  }, delayMs)
}

// Pasang hooks otomatis ke seluruh tabel Dexie agar setiap mutasi lokal otomatis ter-sync ke cloud
TABLES.forEach((tableName) => {
  const table = db.table(tableName)
  table.hook('creating', () => {
    if (!isImporting) triggerCloudSync(100)
  })
  table.hook('updating', () => {
    if (!isImporting) triggerCloudSync(100)
  })
  table.hook('deleting', function (primKey) {
    if (typeof primKey === 'number') {
      recordDeletedId(tableName, primKey)
    }
    if (!isImporting) triggerCloudSync(50)
  })
})

export async function exportTables(): Promise<Record<string, unknown[]>> {
  const out: Record<string, unknown[]> = {}
  for (const t of TABLES) {
    const list = await db.table(t).toArray()
    let cleanedList = list

    // Optimasi ukuran dokumen Firestore (Mencegah melampaui batas 1 MB Firebase):
    // 1. therapyHistory: simpan 50 record terbaru untuk sinkronisasi cloud
    if (t === 'therapyHistory' && list.length > 50) {
      cleanedList = list.slice(-50)
    }

    // 2. progressNotes: simpan 70 record catatan terbaru untuk sinkronisasi cloud
    if (t === 'progressNotes' && list.length > 70) {
      cleanedList = list.slice(-70)
    }

    // 3. progressNotes, penunjang, & poliLogs:
    // PENTING: Batasi ukuran dataUrl thumbnail (<= 8KB) agar total dokumen Firestore TIDAK PERNAH
    // melampaui batas keras 1 MB Firebase. Foto lokal di HP dokter tetap 100% utuh beresolusi tinggi di Dexie.
    if (t === 'progressNotes') {
      cleanedList = cleanedList.map((item: any) => {
        const safeItem = { ...item }
        if (Array.isArray(safeItem.attachments)) {
          safeItem.attachments = safeItem.attachments.map((att: any) => {
            if (att.dataUrl && att.dataUrl.length > 8000) {
              return { ...att, dataUrl: '' }
            }
            return att
          })
        }
        return safeItem
      })
    }

    if (t === 'penunjang') {
      cleanedList = list.map((item: any) => {
        const safeItem = { ...item }
        if (Array.isArray(safeItem.attachments)) {
          safeItem.attachments = safeItem.attachments.map((att: any) => {
            if (att.dataUrl && att.dataUrl.length > 8000) {
              return { ...att, dataUrl: '' }
            }
            return att
          })
        }
        if (safeItem.dataUrl && safeItem.dataUrl.length > 8000) {
          safeItem.dataUrl = ''
        }
        if (safeItem.foto_url && safeItem.foto_url.length > 8000) {
          safeItem.foto_url = ''
        }
        return safeItem
      })
    }

    if (t === 'poliLogs') {
      cleanedList = list.map((item: any) => {
        const safeItem = { ...item }
        if (Array.isArray(safeItem.foto_urls)) {
          safeItem.foto_urls = safeItem.foto_urls.filter(
            (url: string) => !url.startsWith('data:') || url.length <= 8000
          )
        }
        return safeItem
      })
    }

    // JSON parse/stringify cycle removes any undefined fields safely to prevent Firestore setDoc error
    out[t] = JSON.parse(JSON.stringify(cleanedList))
  }
  return out
}

/**
 * Pemulihan otomatis jika ada lampiran di progressNotes atau penunjang yang dataUrl-nya kosong/hilang
 * dengan mencocokkan nama file ke antrean inbox yang memiliki dataUrl WebP valid.
 */
export async function autoRepairMissingAttachmentMedia(): Promise<number> {
  try {
    const notes = await db.progressNotes.toArray()
    const penunjangList = await db.penunjang.toArray()
    const inboxItems = await db.inboxQueue.toArray()

    const mediaMap = new Map<string, string>()
    for (const item of inboxItems) {
      if (Array.isArray(item.attachments)) {
        for (const att of item.attachments) {
          if (att.dataUrl && att.dataUrl.startsWith('data:image/')) {
            if (att.name) mediaMap.set(att.name, att.dataUrl)
            if (att.url) {
              mediaMap.set(att.url, att.dataUrl)
              const bName = att.url.split('/').pop()?.split('?')[0]
              if (bName) mediaMap.set(bName, att.dataUrl)
            }
            if (att.id) mediaMap.set(att.id, att.dataUrl)
          }
        }
      }
    }

    // Jika antrean lokal kosong/belum memiliki dataUrl WebP, ambil fallback dari gateway WA (HTTP/localhost proxy)
    if (mediaMap.size === 0 && typeof window !== 'undefined') {
      const isHttps = window.location.protocol === 'https:'
      const isLocalBrowser =
        window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
      const candidateUrls = isLocalBrowser
        ? ['/api/inbox', `${getWaMediaGatewayBase()}/api/inbox`]
        : !isHttps
        ? [`${getWaMediaGatewayBase()}/api/inbox`]
        : []
      for (const endpoint of candidateUrls) {
        try {
          const res = await fetch(endpoint, { signal: AbortSignal.timeout(8000) })
          if (res.ok) {
            const remoteList = await res.json()
            if (Array.isArray(remoteList)) {
              for (const item of remoteList) {
                if (Array.isArray(item.attachments)) {
                  for (const att of item.attachments) {
                    if (isValidImageDataUrl(att.dataUrl)) {
                      if (att.name) mediaMap.set(att.name, att.dataUrl)
                      if (att.url) {
                        mediaMap.set(att.url, att.dataUrl)
                        const bName = att.url.split('/').pop()?.split('?')[0]
                        if (bName) mediaMap.set(bName, att.dataUrl)
                      }
                    }
                  }
                }
              }
              break
            }
          }
        } catch {}
      }
    }

    let repairedCount = 0

    const repairAttachmentsList = (list: any[]) => {
      let changed = false
      const next = list.map((att: any) => {
        const bName = att.name || (att.url ? att.url.split('/').pop()?.split('?')[0] : '')
        const normUrl = normalizeMediaUrl(att.url, att.name)
        const updatedAtt = { ...att }

        if (normUrl && normUrl !== att.url) {
          updatedAtt.url = normUrl
          changed = true
        }

        if (!isValidImageDataUrl(att.dataUrl)) {
          const restored =
            (att.name && mediaMap.get(att.name)) ||
            (bName && mediaMap.get(bName)) ||
            (normUrl && mediaMap.get(normUrl)) ||
            (att.url && mediaMap.get(att.url))
          if (restored) {
            updatedAtt.dataUrl = restored
            changed = true
          }
        }
        return updatedAtt
      })
      return { changed, next }
    }

    // 1. Periksa progressNotes
    for (const n of notes) {
      if (Array.isArray(n.attachments)) {
        const { changed, next } = repairAttachmentsList(n.attachments)
        if (changed && n.id != null) {
          await db.progressNotes.update(n.id, { attachments: next })
          repairedCount++
        }
      }
    }

    // 2. Periksa penunjang
    for (const p of penunjangList) {
      if (Array.isArray(p.attachments)) {
        const { changed, next } = repairAttachmentsList(p.attachments)
        if (changed && p.id != null) {
          await db.penunjang.update(p.id, { attachments: next })
          repairedCount++
        }
      }
    }

    // 3. Periksa inboxQueue (pulihkan URL docto-id.web.app/media/ yang sempat tertulis)
    for (const q of inboxItems) {
      if (Array.isArray(q.attachments)) {
        const { changed, next } = repairAttachmentsList(q.attachments)
        if (changed && q.id != null) {
          await db.inboxQueue.update(q.id, { attachments: next })
          repairedCount++
        }
      }
    }

    if (repairedCount > 0) {
      console.log(`[AutoRepair] ✓ Berhasil memulihkan ${repairedCount} lampiran media klinis!`)
      cacheNotes(await db.progressNotes.toArray())
      window.dispatchEvent(new CustomEvent('doctoid_data_synced'))
    }
    return repairedCount
  } catch (err) {
    console.warn('AutoRepair attachments error:', err)
    return 0
  }
}

/**
 * Pemulihan otomatis jika ada data lokal (status KRS, progress note)
 * yang sempat tertimpa oleh snapshot lama sebelum perbaikan Two-Way Merge.
 */
export async function autoRecoverPreSyncBackup(): Promise<number> {
  try {
    const raw = sessionStorage.getItem('doctoid_pre_sync_backup') || localStorage.getItem('doctoid_pre_sync_backup')
    // Bersihkan cadangan sementara ini segera agar tidak berulang kali memulihkan snapshot usang pada setiap load/reload
    localStorage.removeItem('doctoid_pre_sync_backup')
    sessionStorage.removeItem('doctoid_pre_sync_backup')

    if (!raw) return 0
    const backup = JSON.parse(raw) as Record<string, any[]>
    if (!backup || typeof backup !== 'object') return 0

    let restoredCount = 0

    // 1. Amankan status KRS jika di data lokal aktif padahal di backup sudah KRS
    if (Array.isArray(backup.patients)) {
      const currentPatients = await db.patients.toArray()
      const currentMap = new Map(currentPatients.map((p) => [p.id, p]))

      for (const bp of backup.patients) {
        if (!bp || bp.id == null) continue
        const cur = currentMap.get(bp.id)

        // JANGAN hidupkan kembali pasien yang tidak ada di DB (!cur) karena mungkin sengaja dihapus.
        // Hanya sinkronkan status KRS jika data lokal saat ini aktif padahal seharusnya KRS:
        if (cur && cur.status_rawat === 'aktif' && bp.status_rawat === 'krs') {
          await db.patients.update(cur.id!, {
            status_rawat: 'krs',
            tgl_krs: bp.tgl_krs || getLocalDateString(),
            keterangan_krs: bp.keterangan_krs,
            detail_krs: bp.detail_krs,
          })
          restoredCount++
          console.log(`[Auto-Recovery] Mengamankan status KRS pasien: ${cur.nama_depan}`)
        }
      }
    }

    if (restoredCount > 0) {
      console.log(`✓ Auto-Recovery: Berhasil mengamankan ${restoredCount} status KRS.`)
      const aktifList = await db.patients.where('status_rawat').equals('aktif').toArray()
      cachePatients(aktifList)
      cacheAllPatients(await db.patients.toArray())
      cacheNotes(await db.progressNotes.toArray())
    }

    return restoredCount
  } catch (err) {
    console.warn('Gagal memulihkan cadangan pra-sinkronisasi:', err)
    return 0
  }
}

/* Two-Way Smart Merge: Menggabungkan data cloud ke database lokal dengan propagasi penghapusan aman */
export async function safeImportTables(
  tables: Record<string, unknown[]>,
  remoteDeletedIds?: Record<string, number[]>,
  isAuthoritative = false
): Promise<boolean> {
  if (!tables || typeof tables !== 'object') {
    throw new Error('Data tabel tidak valid untuk diimpor.')
  }

  // Backup data lokal terakhir sebelum penggabungan hanya di sessionStorage (bukan persistent di localStorage)
  try {
    const currentLocal = await exportTables()
    sessionStorage.setItem('doctoid_pre_sync_backup', JSON.stringify(currentLocal))
  } catch {
    // abaikan jika storage penuh
  }

  // Set flag agar Dexie hooks tidak memicu sync looping saat memproses import
  isImporting = true

  try {
    await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
      // 1. Eksekusi penghapusan record jika ada instruksi deletion dari remote
      if (remoteDeletedIds && typeof remoteDeletedIds === 'object') {
        for (const [table, ids] of Object.entries(remoteDeletedIds)) {
          if (!Array.isArray(ids)) continue
          for (const id of ids) {
            if (typeof id === 'number') {
              recordDeletedId(table, id)
              try {
                await db.table(table).delete(id)
                if (table === 'patients') {
                  await db.progressNotes.where('patient_id').equals(id).delete()
                  await db.penunjang.where('patient_id').equals(id).delete()
                }
              } catch {}
            }
          }
        }
      }

      for (const t of TABLES) {
        if (!Array.isArray(tables[t])) continue
        const remoteList = tables[t] as any[]
        const localItems = await db.table(t).toArray()
        const localMap = new Map(localItems.map((item: any) => [item.id, item]))
        const locallyDeleted = new Set(getDeletedRecordIds()[t] || [])

        // Jika sinkronisasi mode Authoritative (misal remote berasal dari APK Android sebagai Single Source of Truth):
        // Bersihkan data lokal pada Web/Localhost yang tidak ada di snapshot APK agar data tidak bertumpuk/usang
        if (isAuthoritative) {
          const remoteIdSet = new Set(remoteList.map((item: any) => item?.id).filter((id) => id != null))
          for (const localItem of localItems) {
            if (localItem?.id != null && !remoteIdSet.has(localItem.id)) {
              try {
                await db.table(t).delete(localItem.id)
                if (t === 'patients') {
                  await db.progressNotes.where('patient_id').equals(localItem.id).delete()
                  await db.penunjang.where('patient_id').equals(localItem.id).delete()
                }
              } catch {}
            }
          }
        }

        // Lakukan penggabungan cerdas untuk setiap item dari remote
        for (const remoteItem of remoteList) {
          if (!remoteItem || remoteItem.id == null) continue
          // Abaikan jika item ini sudah dihapus di perangkat ini (kecuali mode authoritative dari APK SSOT)
          if (!isAuthoritative && locallyDeleted.has(remoteItem.id)) continue
          const existingLocal = localMap.get(remoteItem.id)

          if (existingLocal) {
            // Khusus tabel pasien: Proteksi absolut status KRS (Terminal State Invariant)
            if (t === 'patients') {
              const isReadmission =
                remoteItem.tgl_mrs &&
                existingLocal.tgl_krs &&
                new Date(remoteItem.tgl_mrs).getTime() > new Date(existingLocal.tgl_krs).getTime()

              if (!isReadmission) {
                // Jika SALAH SATU (lokal atau remote) sudah KRS, pasien TETAP KRS!
                if (existingLocal.status_rawat === 'krs' || remoteItem.status_rawat === 'krs') {
                  remoteItem.status_rawat = 'krs'
                  remoteItem.tgl_krs = remoteItem.tgl_krs || existingLocal.tgl_krs || getLocalDateString()
                  remoteItem.keterangan_krs = remoteItem.keterangan_krs || existingLocal.keterangan_krs
                  remoteItem.detail_krs = remoteItem.detail_krs || existingLocal.detail_krs
                }
              }
            }

            // Khusus progressNotes & penunjang: Jangan hilangkan foto/dataUrl lokal jika remote berukuran kosong
            if (t === 'progressNotes') {
              if (Array.isArray(remoteItem.P)) {
                remoteItem.P = remoteItem.P.filter((p: any) => !isNonTherapyText(p.nama_item))
              }
              if (Array.isArray(remoteItem.attachments) && Array.isArray(existingLocal.attachments)) {
                remoteItem.attachments = remoteItem.attachments.map((rAtt: any, idx: number) => {
                  const lAtt = existingLocal.attachments[idx] || existingLocal.attachments.find((a: any) => a.name === rAtt.name)
                  if (!rAtt.dataUrl && lAtt?.dataUrl) {
                    return { ...rAtt, dataUrl: lAtt.dataUrl }
                  }
                  return rAtt
                })
              }
            }

            if (t === 'penunjang') {
              if (Array.isArray(remoteItem.attachments) && Array.isArray(existingLocal.attachments)) {
                remoteItem.attachments = remoteItem.attachments.map((rAtt: any, idx: number) => {
                  const lAtt = existingLocal.attachments[idx] || existingLocal.attachments.find((a: any) => a.name === rAtt.name || a.id === rAtt.id)
                  if (!rAtt.dataUrl && lAtt?.dataUrl) {
                    return { ...rAtt, dataUrl: lAtt.dataUrl }
                  }
                  return rAtt
                })
              }
              if (!remoteItem.dataUrl && existingLocal.dataUrl) remoteItem.dataUrl = existingLocal.dataUrl
              if (!remoteItem.foto_url && existingLocal.foto_url) remoteItem.foto_url = existingLocal.foto_url
            }

            if (t === 'poliLogs') {
              if (Array.isArray(existingLocal.foto_urls) && (!Array.isArray(remoteItem.foto_urls) || remoteItem.foto_urls.length === 0)) {
                remoteItem.foto_urls = existingLocal.foto_urls
              }
            }

            await db.table(t).put(remoteItem)
          } else {
            // Record baru dari remote yang belum ada di lokal
            if (t === 'progressNotes' && Array.isArray(remoteItem.P)) {
              remoteItem.P = remoteItem.P.filter((p: any) => !isNonTherapyText(p.nama_item))
            }
            await db.table(t).put(remoteItem)
          }
        }
      }
    })

    // Segarkan in-memory appCache agar Dasbor, Rekam Medis, dsb langsung up-to-date
    try {
      const aktifList = await db.patients.where('status_rawat').equals('aktif').toArray()
      aktifList.sort((a, b) => {
        const orderA = a.order ?? Number.MAX_SAFE_INTEGER
        const orderB = b.order ?? Number.MAX_SAFE_INTEGER
        if (orderA !== orderB) return orderA - orderB
        return (a.id ?? 0) - (b.id ?? 0)
      })
      cachePatients(aktifList)
      const allPatientsList = await db.patients.toArray()
      cacheAllPatients(allPatientsList)
      const notesList = await db.progressNotes.toArray()
      cacheNotes(notesList)
      const hospitalsList = (await db.hospitals.toArray()).sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      cacheHospitals(hospitalsList)
      const wardsList = (await db.wards.toArray()).sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      cacheWards(wardsList)
    } catch {
      // ignore
    }
  } finally {
    isImporting = false
  }

  // JANGAN memicu triggerCloudSync dari dalam safeImportTables untuk mencegah looping & zombie records

  return true
}

export async function selfDestruct(): Promise<never> {
  await db.delete()
  localStorage.clear()
  location.reload()
  throw new Error('destroyed')
}

/* Cek revoke pra-unlock: syncId & deviceId plaintext di localStorage */
export async function checkRevoked(): Promise<void> {
  const syncId = localStorage.getItem('doctoid_sync_id')
  if (!syncId || !fbConfigured()) return
  try {
    const { fs, doc, getDoc } = await fb()
    const snap = await getDoc(doc(fs, 'doctoid', syncId))
    if (snap.exists() && snap.data().revoked?.[getDeviceId()]) {
      await selfDestruct()
    }
  } catch {
    /* offline / belum ada doc — abaikan, cek lagi sync berikutnya */
  }
}

export interface DeviceInfo {
  nama: string
  lastSeen: string
}

export interface SyncMeta {
  devices: Record<string, DeviceInfo>
  revoked: Record<string, boolean>
}

/* Sync Cloud Bebas Ping-Pong & Full Profil:
   - Jika remote lebih baru atau dari perangkat lain: PULL data & profil dokter, set last_push = remote.updatedAt.
   - Jika lokal lebih baru atau forcePush: PUSH tables & profil dokter terbaru ke cloud. */
export async function syncUserCloud(uid: string, forcePush = false): Promise<string> {
  if (!uid || uid === 'local') return 'idle'
  
  // Pastikan sesi Firebase Auth Web aktif (termasuk auto-bridge native Android token)
  await ensureFirebaseAuthSession()

  const auth = getFirebaseAuth()
  if (auth && typeof auth.authStateReady === 'function') {
    await auth.authStateReady()
  }
  if (!auth.currentUser) {
    console.warn('[Sync] Sesi Firebase Auth belum aktif. Sinkronisasi cloud ditunda.')
    return 'idle'
  }
  const { fs, doc, getDoc, setDoc } = await fb()
  const deviceId = getDeviceId()
  const isClientNative = Capacitor.isNativePlatform()
  const ref = doc(fs, 'users', uid)
  const snap = await getDoc(ref)

  let devices: Record<string, DeviceInfo> = {}
  let arah = 'idle'
  const lastPush = Number(localStorage.getItem('doctoid_last_push') ?? 0)
  const lastImportedRemote = Number(localStorage.getItem('doctoid_last_imported_remote') ?? 0)

  if (snap.exists()) {
    const remote = snap.data() as {
      tables?: Record<string, unknown[]>
      deletedIds?: Record<string, number[]>
      devices?: Record<string, DeviceInfo>
      updatedAt?: number | string
      lastModifiedBy?: string
      displayName?: string
      photoURL?: string
      specialty?: string
      email?: string
      source?: string
      isAuthoritative?: boolean
    }
    devices = remote.devices ?? {}
    const remoteUpdatedAt = typeof remote.updatedAt === 'number'
      ? remote.updatedAt
      : remote.updatedAt ? new Date(remote.updatedAt).getTime() : 0

    const isFromOtherDevice = !!remote.lastModifiedBy && remote.lastModifiedBy !== deviceId
    const isNewRemoteSnapshot = remoteUpdatedAt > 0 && remoteUpdatedAt !== lastImportedRemote

    const isRemoteFromWeb = remote.source === 'web' || !remote.isAuthoritative

    // APK adalah Single Source of Truth (SSOT). Jika remote berasal dari APK atau client saat ini adalah Web, sinkronkan secara authoritative
    const isAuthoritative = remote.source === 'apk' || remote.isAuthoritative === true || !isClientNative

    // Jika client saat ini adalah APK di HP, dan remote berasal dari Web (tidak authoritative):
    // DILARANG pull agar APK tidak menimpa 130 data pasien dokter dengan data web!
    // Langsung lewati blok pull ini sehingga APK mengeksekusi PUSH otoritatif ke cloud.
    const skipPullForApkMaster = isClientNative && isRemoteFromWeb

    // PULL & MERGE DATA jika ada snapshot remote baru, berasal dari perangkat lain, atau remote lebih baru
    if (!skipPullForApkMaster && !forcePush && (isNewRemoteSnapshot || isFromOtherDevice || (remoteUpdatedAt && remoteUpdatedAt > lastPush)) && remote.tables) {
      const imported = await safeImportTables(remote.tables, remote.deletedIds, isAuthoritative)
      if (imported) {
        localStorage.setItem('doctoid_last_imported_remote', String(remoteUpdatedAt))
        localStorage.setItem('doctoid_last_push', String(remoteUpdatedAt || Date.now()))
        arah = 'pull'
        window.dispatchEvent(new CustomEvent('doctoid_data_synced'))
      }

      // Sinkronisasi profil dokter dari remote ke lokal
      if (remote.displayName || remote.photoURL || remote.specialty) {
        const current = getSavedUserProfile()
        const updatedProfile: UserProfile = {
          uid,
          email: remote.email || current?.email || null,
          displayName: remote.displayName || current?.displayName || 'Dokter',
          photoURL: remote.photoURL || current?.photoURL || null,
          specialty: remote.specialty || current?.specialty || getDoctorSpecialty(),
        }
        saveUserProfile(updatedProfile)
        if (updatedProfile.specialty) {
          saveDoctorSpecialty(updatedProfile.specialty)
        }
      }

      // Update info perangkat lokal saja tanpa mengubah snapshot/updatedAt utama (Anti Ping-Pong)
      devices[deviceId] = {
        nama: localStorage.getItem('doctoid_device_name') ?? `Perangkat ${deviceId.slice(0, 4)}`,
        lastSeen: new Date().toISOString(),
      }
      await setDoc(ref, { devices }, { merge: true })
      localStorage.setItem('doctoid_devices', JSON.stringify(devices))
      return arah
    }
  }

  // Proteksi SSOT untuk Web Client:
  // Jika client adalah Web biasa dan remote berasal dari APK authoritative,
  // Web dilarang menimpa snapshot APK secara otomatis (kecuali dokter sengaja klik forcePush)
  if (!isClientNative && !forcePush && snap.exists()) {
    const remoteData = snap.data() as any
    if (remoteData?.source === 'apk' && remoteData?.isAuthoritative) {
      console.log('[Sync SSOT] Client Web menahan auto-push karena Cloud dikuasai oleh APK Android SSOT.')
      return 'idle'
    }
  }

  // PUSH DATA ke Cloud (jika data lokal dimutasi, forcePush, atau remote lebih lama/kosong)
  devices[deviceId] = {
    nama: localStorage.getItem('doctoid_device_name') ?? `Perangkat ${deviceId.slice(0, 4)}`,
    lastSeen: new Date().toISOString(),
  }
  const updatedAt = Date.now()
  const tables = await exportTables()
  const deletedIds = getDeletedRecordIds()
  const currentProfile = getSavedUserProfile()

  try {
    const isNative = Capacitor.isNativePlatform()
    await setDoc(
      ref,
      {
        tables,
        deletedIds,
        devices,
        updatedAt,
        lastModifiedBy: deviceId,
        source: isNative ? 'apk' : 'web',
        isAuthoritative: isNative,
        displayName: currentProfile?.displayName || null,
        photoURL: currentProfile?.photoURL || null,
        specialty: currentProfile?.specialty || getDoctorSpecialty(),
        email: currentProfile?.email || null,
      },
      { merge: true }
    )
    localStorage.setItem('doctoid_last_imported_remote', String(updatedAt))
    localStorage.setItem('doctoid_last_push', String(updatedAt))
    console.log(`[Sync] ✓ Sukses PUSH data ke Firestore Cloud users/${uid}! Waktu: ${new Date(updatedAt).toLocaleTimeString()}`)
  } catch (err: any) {
    console.error(`[Sync] ❌ Gagal PUSH data ke Firestore Cloud:`, err.message || err)
    throw err
  }

  localStorage.setItem('doctoid_last_imported_remote', String(updatedAt))
  localStorage.setItem('doctoid_last_push', String(updatedAt))
  localStorage.setItem('doctoid_devices', JSON.stringify(devices))
  return 'push'
}

/**
 * Paksa kirim seluruh database lokal saat ini ke Firestore Cloud
 */
export async function forcePushCloud(uid: string): Promise<string> {
  const auth = getFirebaseAuth()
  if (auth && typeof auth.authStateReady === 'function') {
    await auth.authStateReady()
  }
  if (!auth.currentUser) {
    throw new Error('Sesi autentikasi Google belum aktif di browser ini. Silakan klik "Masuk dengan Google" di kartu atas.')
  }
  const res = await syncUserCloud(uid, true)
  window.dispatchEvent(new CustomEvent('doctoid_data_synced'))
  return res
}

/**
 * Paksa tarik seluruh database dari Firestore Cloud dan terapkan ke perangkat ini
 */
export async function forcePullCloud(uid: string): Promise<{ success: boolean; count: number; message: string }> {
  if (!uid || uid === 'local') return { success: false, count: 0, message: 'Belum login akun Google.' }
  const auth = getFirebaseAuth()
  if (auth && typeof auth.authStateReady === 'function') {
    await auth.authStateReady()
  }
  if (!auth.currentUser) {
    return { success: false, count: 0, message: 'Sesi autentikasi Google belum aktif di browser ini. Silakan klik "Masuk dengan Google" di kartu atas.' }
  }
  const { fs, doc, getDoc } = await fb()
  const ref = doc(fs, 'users', uid)
  const snap = await getDoc(ref)
  if (!snap.exists()) {
    return { success: false, count: 0, message: 'Belum ada data cadangan di cloud untuk akun ini.' }
  }
  const remote = snap.data()
  if (!remote.tables || typeof remote.tables !== 'object') {
    return { success: false, count: 0, message: 'Format data di cloud tidak valid atau kosong.' }
  }

  const isAuthoritative = remote.source === 'apk' || remote.isAuthoritative === true || !Capacitor.isNativePlatform()
  const imported = await safeImportTables(remote.tables, remote.deletedIds, isAuthoritative)
  if (imported) {
    const updatedAt = typeof remote.updatedAt === 'number' ? remote.updatedAt : Date.now()
    localStorage.setItem('doctoid_last_imported_remote', String(updatedAt))
    localStorage.setItem('doctoid_last_push', String(updatedAt))
    window.dispatchEvent(new CustomEvent('doctoid_data_synced'))
    
    // Sinkronisasi profil
    if (remote.displayName || remote.photoURL || remote.specialty) {
      const current = getSavedUserProfile()
      const updatedProfile: UserProfile = {
        uid,
        email: remote.email || current?.email || null,
        displayName: remote.displayName || current?.displayName || 'Dokter',
        photoURL: remote.photoURL || current?.photoURL || null,
        specialty: remote.specialty || current?.specialty || getDoctorSpecialty(),
      }
      saveUserProfile(updatedProfile)
    }

    let total = 0
    for (const t of TABLES) {
      if (Array.isArray(remote.tables[t])) total += remote.tables[t].length
    }
    return { success: true, count: total, message: `Berhasil menarik ${total} data dari Cloud!` }
  }
  return { success: false, count: 0, message: 'Gagal menarik data cloud.' }
}

export interface BackupExportResult {
  success: boolean
  method: 'native' | 'share' | 'download' | 'clipboard'
  message: string
}

/* Ekspor Cadangan Data Offline (JSON File Download / Native Share / MediaStore) */
export async function downloadBackupJson(): Promise<BackupExportResult> {
  const tables = await exportTables()
  const payload = {
    app: 'Doctoid',
    version: typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.1.0',
    exported_at: new Date().toISOString(),
    tables,
  }
  const jsonStr = JSON.stringify(payload, null, 2)
  const dateStr = new Date().toISOString().slice(0, 10)
  const fileName = `doctoid_backup_${dateStr}.json`

  // 1. Jika di Android native, coba simpan via plugin ShareReceiver.saveToDownloads (masuk langsung ke folder Unduhan)
  if (Capacitor.isNativePlatform()) {
    try {
      const { registerPlugin } = await import('@capacitor/core')
      const ShareReceiver = registerPlugin<any>('ShareReceiver')
      if (ShareReceiver && typeof ShareReceiver.saveToDownloads === 'function') {
        const res = await ShareReceiver.saveToDownloads({ fileName, content: jsonStr, mimeType: 'application/json' })
        if (res?.success) {
          return {
            success: true,
            method: 'native',
            message: `Cadangan tersimpan di folder Unduhan ponsel: ${fileName} ✓`,
          }
        }
      }
    } catch (e) {
      console.warn('[Backup] Native saveToDownloads belum tersedia pada versi APK ini:', e)
    }

    // 2. Web Share API dengan Berkas File (Native Android Share Sheet -> Drive, WhatsApp, File Manager)
    try {
      const blob = new Blob([jsonStr], { type: 'application/json' })
      const file = new File([blob], fileName, { type: 'application/json' })

      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'Cadangan Database Doctoid',
          text: `Cadangan data buku log pasien Docto.id (${dateStr})`,
        })
        return {
          success: true,
          method: 'share',
          message: 'Cadangan berhasil disimpan / dibagikan ✓',
        }
      }
    } catch (err: any) {
      if (err.name === 'AbortError') {
        return { success: false, method: 'share', message: 'Penyimpanan cadangan dibatalkan.' }
      }
      console.warn('[Backup] Web Share file gagal:', err)
    }

    // 3. Web Share API teks fallback
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: fileName,
          text: jsonStr,
        })
        return {
          success: true,
          method: 'share',
          message: 'Teks cadangan berhasil dibagikan ✓',
        }
      } catch (err: any) {
        if (err.name === 'AbortError') {
          return { success: false, method: 'share', message: 'Berbagi cadangan dibatalkan.' }
        }
      }
    }
  }

  // 4. Unduhan Standar Browser (Desktop / PWA)
  try {
    const blob = new Blob([jsonStr], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = fileName
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 2000)
    return {
      success: true,
      method: 'download',
      message: `Berkas ${fileName} berhasil diunduh ✓`,
    }
  } catch (err: any) {
    // 5. Fallback Salin ke Clipboard jika browser memblokir unduhan
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(jsonStr)
      return {
        success: true,
        method: 'clipboard',
        message: 'Data JSON cadangan disalin ke Clipboard! Tempelkan ke catatan Anda.',
      }
    }
    throw new Error('Perangkat tidak mendukung pengunduhan berkas: ' + (err.message || 'Unknown'), { cause: err })
  }
}

/* Salin Cadangan JSON langsung ke Clipboard */
export async function copyBackupJson(): Promise<boolean> {
  const tables = await exportTables()
  const payload = {
    app: 'Doctoid',
    version: typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.1.0',
    exported_at: new Date().toISOString(),
    tables,
  }
  const jsonStr = JSON.stringify(payload, null, 2)
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    await navigator.clipboard.writeText(jsonStr)
    return true
  }
  return false
}

/* Pulihkan Data dari Cadangan JSON */
export async function restoreBackupJson(jsonString: string): Promise<{ success: boolean; message: string }> {
  try {
    const data = JSON.parse(jsonString)
    const tables = data.tables || data
    if (!tables || typeof tables !== 'object') {
      return { success: false, message: 'File cadangan tidak memiliki struktur data tabel yang valid.' }
    }
    const imported = await safeImportTables(tables)
    if (imported) {
      triggerCloudSync(100)
      return { success: true, message: 'Seluruh data buku log pasien berhasil dipulihkan ✓' }
    } else {
      return { success: false, message: 'Pemulihan dibatalkan oleh pelindung data.' }
    }
  } catch (e: any) {
    return { success: false, message: `Gagal membaca file cadangan: ${e.message || 'Format tidak valid'}` }
  }
}

/* Fallback syncNow untuk zero-knowledge backward compatibility */
export async function syncNow(entropy?: Uint8Array, rootKey?: CryptoKey): Promise<string> {
  const user = JSON.parse(localStorage.getItem('doctoid_user_profile') ?? 'null')
  if (user?.uid) {
    return syncUserCloud(user.uid)
  }
  if (!entropy || !rootKey) return 'none'
  const { fs, doc, getDoc, setDoc } = await fb()
  const syncId = await syncIdFromEntropy(entropy)
  localStorage.setItem('doctoid_sync_id', syncId)
  const deviceId = getDeviceId()
  const ref = doc(fs, 'doctoid', syncId)
  const snap = await getDoc(ref)

  let devices: Record<string, DeviceInfo> = {}
  let revoked: Record<string, boolean> = {}
  let arah = 'push'

  if (snap.exists()) {
    revoked = snap.data().revoked ?? {}
    if (revoked[deviceId]) await selfDestruct()
    const remote = await decryptJson<{ tables: Record<string, unknown[]>; devices: Record<string, DeviceInfo>; updatedAt: number }>(
      rootKey,
      snap.data().payload,
    )
    devices = remote.devices ?? {}
    const lastPush = Number(localStorage.getItem('doctoid_last_push') ?? 0)
    if (remote.updatedAt > lastPush && remote.tables) {
      await safeImportTables(remote.tables)
      arah = 'pull'
    }
  }

  devices[deviceId] = {
    nama: localStorage.getItem('doctoid_device_name') ?? `Perangkat ${deviceId.slice(0, 4)}`,
    lastSeen: new Date().toISOString(),
  }
  const updatedAt = Date.now()
  const payload = await encryptJson(rootKey, { tables: await exportTables(), devices, updatedAt })
  await setDoc(ref, { payload, revoked, updatedAt })
  localStorage.setItem('doctoid_last_push', String(updatedAt))
  localStorage.setItem('doctoid_devices', JSON.stringify(devices))
  return arah
}

/* Remote Kill Switch: tandai device lain revoked (plaintext) + push state terbaru */
export async function revokeDevice(entropy: Uint8Array, rootKey: CryptoKey, targetId: string): Promise<void> {
  const { fs, doc, getDoc, setDoc } = await fb()
  const syncId = await syncIdFromEntropy(entropy)
  const ref = doc(fs, 'doctoid', syncId)
  const snap = await getDoc(ref)
  const revoked = { ...(snap.exists() ? snap.data().revoked : {}), [targetId]: true }
  await setDoc(ref, { revoked }, { merge: true })
  await syncNow(entropy, rootKey)
}
