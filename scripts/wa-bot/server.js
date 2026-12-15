/**
 * docto.id - WhatsApp Clinical Gateway Controller (Port 3001)
 * Controller HTTP lokal & Service Baileys untuk mengontrol WhatsApp Bot langsung dari menu Pengaturan di docto.id.
 */

import http from 'http'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import QRCode from 'qrcode'
import qrcodeTerminal from 'qrcode-terminal'
import pino from 'pino'
import sharp from 'sharp'
import makeWASocket, {
  Browsers,
  useMultiFileAuthState,
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestWaWebVersion,
  fetchLatestBaileysVersion,
} from '@whiskeysockets/baileys'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const ROOT_DIR = fs.existsSync(path.resolve(__dirname, '../../public'))
  ? path.resolve(__dirname, '../..')
  : __dirname
const PUBLIC_DIR = path.join(ROOT_DIR, 'public')
const AUTH_DIR = path.join(__dirname, '.auth_session')
const STATUS_JSON_PATH = path.join(PUBLIC_DIR, 'wa-status.json')
const INBOX_JSON_PATH = path.join(PUBLIC_DIR, 'wa-inbox.json')
const CONFIG_JSON_PATH = path.join(PUBLIC_DIR, 'wa-config.json')
const PROCESSED_IDS_PATH = path.join(PUBLIC_DIR, 'wa-processed-ids.json')

if (!fs.existsSync(AUTH_DIR)) fs.mkdirSync(AUTH_DIR, { recursive: true })
if (!fs.existsSync(PUBLIC_DIR)) fs.mkdirSync(PUBLIC_DIR, { recursive: true })

const CLINICAL_GROUP_NAME = 'Doctobot by Doctoid'

let botConfig = {
  clinicalGroupId: null,
  clinicalGroupName: CLINICAL_GROUP_NAME,
  brandedGroupId: null,
  lastCommandId: null,
  lastGroupMsgKey: null,
  lastGroupMsgTsMs: 0,
  lastGroupSeenAtMs: 0,
  clearedAtMs: 0,
}

if (fs.existsSync(CONFIG_JSON_PATH)) {
  try {
    botConfig = { ...botConfig, ...JSON.parse(fs.readFileSync(CONFIG_JSON_PATH, 'utf-8')) }
  } catch {}
}

function saveBotConfig() {
  try {
    fs.writeFileSync(CONFIG_JSON_PATH, JSON.stringify(botConfig, null, 2), 'utf-8')
  } catch {}
}

let processedIdsList = []
const processedMsgIdSet = new Set()
if (fs.existsSync(PROCESSED_IDS_PATH)) {
  try {
    const parsedIds = JSON.parse(fs.readFileSync(PROCESSED_IDS_PATH, 'utf-8'))
    if (Array.isArray(parsedIds)) {
      processedIdsList = parsedIds.filter((x) => typeof x === 'string' && x).slice(-1000)
      for (const id of processedIdsList) processedMsgIdSet.add(id)
    }
  } catch {}
}

function markMsgIdProcessed(id) {
  if (!id || processedMsgIdSet.has(id)) return false
  processedMsgIdSet.add(id)
  processedIdsList.push(id)
  if (processedIdsList.length > 1000) {
    const overflow = processedIdsList.length - 1000
    const removed = processedIdsList.splice(0, overflow)
    for (const oldId of removed) processedMsgIdSet.delete(oldId)
  }
  return true
}

function saveProcessedIds() {
  try {
    fs.writeFileSync(PROCESSED_IDS_PATH, JSON.stringify(processedIdsList), 'utf-8')
  } catch {}
}

const msgCache = new Map()
function cacheGroupMessage(msg) {
  const id = msg?.key?.id
  if (!id || !msg?.message) return
  if (msgCache.has(id)) msgCache.delete(id)
  msgCache.set(id, msg.message)
  if (msgCache.size > 250) {
    const firstKey = msgCache.keys().next().value
    if (firstKey) msgCache.delete(firstKey)
  }
}

function toTimestampMs(rawTs) {
  if (!rawTs) return 0
  const n = typeof rawTs === 'object' && rawTs !== null && 'low' in rawTs
    ? Number(rawTs.low) + (Number(rawTs.high || 0) * 4294967296)
    : Number(rawTs)
  if (!Number.isFinite(n) || n <= 0) return 0
  return n < 1e12 ? Math.round(n * 1000) : Math.round(n)
}

const debugEvents = []
let debugStats = {
  totalRawMessages: 0,
  totalUpserts: 0,
  statusAckCount: 0,
  lastStatusAckAt: null,
  recentRaw: [],
  recentUpserts: [],
}
function recordDebugEvent(tag, detail) {
  debugEvents.push({ ts: new Date().toISOString(), tag, detail })
  if (debugEvents.length > 120) debugEvents.shift()
}

let botState = {
  active: true,
  connected: false,
  qrDataUrl: null,
  pairingCode: null,
  phone: null,
  name: null,
  whitelist: '',
  clinicalGroupId: botConfig.clinicalGroupId,
  clinicalGroupName: botConfig.clinicalGroupName,
  lastSync: null,
  error: null,
}

let sock = null
let isConnecting = false
let reconnectTimer = null
let consecutiveFailures = 0
let cachedWaVersion = null
let lastVersionCheckAt = 0
let lastFirestoreStatusSig = ''
let lastFirestoreStatusAt = 0
let lastDisconnectedAtMs = 0
let lastDisconnectInfo = null
let credsSaveChain = Promise.resolve()
let needsGapBackfillAfterOpen = false
let lastHistoryBackfillAtMs = 0
let ingestQueueChain = Promise.resolve()
let pairingReadyResolvers = []
const groupCache = new Map()

async function triggerHistoryBackfill({ newestKey = null, newestTsMs = 0, count = 50, reason = 'auto', force = false } = {}) {
  if (!sock || !botState.connected || !botConfig.clinicalGroupId) {
    return { ok: false, error: 'WhatsApp belum terhubung atau grup klinis belum dipilih.' }
  }
  if (typeof sock.fetchMessageHistory !== 'function') {
    return { ok: false, error: 'Library Baileys saat ini belum mendukung fetchMessageHistory.' }
  }

  const anchorKey = newestKey?.id ? newestKey : botConfig.lastGroupMsgKey
  const anchorTs = newestTsMs || botConfig.lastGroupMsgTsMs || Date.now()
  if (!anchorKey?.id || anchorKey.remoteJid !== botConfig.clinicalGroupId) {
    return {
      ok: false,
      needsSeedMessage: true,
      error: 'Belum ada pesan patokan terbaru di sesi ini. Kirim/teruskan 1 pesan di grup Doctobot agar bot otomatis menarik pesan sebelumnya.',
    }
  }

  const now = Date.now()
  if (!force && now - lastHistoryBackfillAtMs < 60 * 1000) {
    return { ok: true, skipped: true, reason: 'cooldown' }
  }
  lastHistoryBackfillAtMs = now

  try {
    console.log(`🕰️ Menarik riwayat grup (${reason}): hingga ${count} pesan sebelum ${new Date(anchorTs).toISOString()}...`)
    await sock.fetchMessageHistory(count, anchorKey, anchorTs)
    return { ok: true, requested: count }
  } catch (err) {
    console.warn(`⚠️ Gagal menarik riwayat grup (${reason}):`, err.message)
    return { ok: false, error: err.message }
  }
}

function notifyPairingReady() {
  if (pairingReadyResolvers.length === 0) return
  const resolvers = pairingReadyResolvers
  pairingReadyResolvers = []
  for (const resolve of resolvers) {
    try { resolve(true) } catch {}
  }
}

function waitForPairingReady(timeoutMs = 15000) {
  if (botState.qrDataUrl && sock) {
    return Promise.resolve(true)
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pairingReadyResolvers = pairingReadyResolvers.filter((r) => r !== onReady)
      resolve(false)
    }, timeoutMs)
    const onReady = (ok) => {
      clearTimeout(timer)
      resolve(ok)
    }
    pairingReadyResolvers.push(onReady)
  })
}

async function resolveLatestWaVersion(forceRefresh = false) {
  const now = Date.now()
  if (!forceRefresh && cachedWaVersion && now - lastVersionCheckAt < 30 * 60 * 1000) {
    return cachedWaVersion
  }
  try {
    const waWeb = await fetchLatestWaWebVersion({ timeout: 5000 })
    if (waWeb?.version && waWeb.isLatest) {
      cachedWaVersion = waWeb.version
      lastVersionCheckAt = now
      console.log(`🌐 Menggunakan WA Web versi terbaru: ${cachedWaVersion.join('.')}`)
      return cachedWaVersion
    }
  } catch {}
  try {
    const bVer = await fetchLatestBaileysVersion({ timeout: 5000 })
    if (bVer?.version) {
      cachedWaVersion = bVer.version
      lastVersionCheckAt = now
      console.log(`🌐 Menggunakan Baileys WA versi: ${cachedWaVersion.join('.')}`)
      return cachedWaVersion
    }
  } catch {}
  return cachedWaVersion || undefined
}

function broadcastState(forceFirestore = false) {
  try {
    fs.writeFileSync(STATUS_JSON_PATH, JSON.stringify(botState, null, 2), 'utf-8')
  } catch (err) {
    console.error('Gagal menulis status json:', err.message)
  }
  syncBotStateToFirestore(forceFirestore)
}

async function syncBotStateToFirestore(force = false) {
  try {
    const sig = JSON.stringify({
      active: Boolean(botState.active),
      connected: Boolean(botState.connected),
      phone: botState.phone || '',
      name: botState.name || '',
      clinicalGroupId: botState.clinicalGroupId || '',
      clinicalGroupName: botState.clinicalGroupName || '',
      qrDataUrl: botState.qrDataUrl || '',
      pairingCode: botState.pairingCode || '',
      error: botState.error || '',
    })
    const now = Date.now()
    if (!force && sig === lastFirestoreStatusSig && now - lastFirestoreStatusAt < 60000) {
      return
    }
    const accessToken = await getAccessToken()
    if (!accessToken) return
    const payload = {
      fields: {
        active: { booleanValue: Boolean(botState.active) },
        connected: { booleanValue: Boolean(botState.connected) },
        phone: { stringValue: botState.phone || '' },
        name: { stringValue: botState.name || '' },
        clinicalGroupId: { stringValue: botState.clinicalGroupId || '' },
        clinicalGroupName: { stringValue: botState.clinicalGroupName || '' },
        qrDataUrl: { stringValue: botState.qrDataUrl || '' },
        pairingCode: { stringValue: botState.pairingCode || '' },
        error: { stringValue: botState.error || '' },
        updatedAt: { integerValue: String(now) },
      },
    }
    const res = await fetch('https://firestore.googleapis.com/v1/projects/docto-id/databases/(default)/documents/doctoid/bot_status', {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer ' + accessToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })
    if (res.ok) {
      lastFirestoreStatusSig = sig
      lastFirestoreStatusAt = now
    }
  } catch {}
}

const GROUP_DESCRIPTION_TEXT = `🩺 DOCTOBOT by DOCTO.ID — Gateway Konsul & Rekam Medis Klinis

Grup resmi integrasi asisten AI Docto.id untuk pencatatan dan ekstraksi otomatis konsulan medis.

📋 Panduan Penggunaan:
1. Teruskan (forward) pesan rujukan pasien, anamnesis, atau catatan SOAP ke grup ini.
2. Kirim foto penunjang medis (Hasil Lab, EKG, Rontgen/CT-Scan, atau foto klinis lesi).
3. Kirim rekaman suara (Voice Note) konsulan lisan (otomatis ditranskrip & dianalisis AI).
4. Kirim video klinis singkat (pemeriksaan fisik/neurologis/kejang).

⚡ Alur Kerja Otomatis:
• Sistem AI menyaring & merangkum data pasien secara terstruktur.
• Notifikasi berdering seketika di HP & langsung masuk antrean Catat Pasien Docto.id.
• Siap dimasukkan ke Rekam Medis (CPPT) hanya dengan 1 klik.

🔒 Privasi & Keamanan:
Grup ini bekerja dalam mode pasif (silent listener) & terenkripsi end-to-end. Data hanya disinkronkan ke akun dokter yang terhubung.

Platform: https://docto-id.web.app`

async function setupDoctoGroupBranding(groupId, currentSubject = '', customIconBuffer = null, force = false) {
  if (!sock || !groupId) return

  // Cegah spam: jika grup ini sudah pernah dipasang logo dan deskripsi, lewati kecuali dipaksa manual
  if (!force && botConfig.brandedGroupId === groupId && !customIconBuffer) {
    console.log(`✓ Grup ${groupId} sudah memiliki branding resmi Doctobot. Melewati pembaruan ikon/nama.`)
    return
  }

  console.log(`🎨 Memeriksa branding resmi Doctobot pada grup ${groupId}...`)

  // 1. Rename nama grup menjadi "Doctobot by Doctoid" jika belum sesuai
  if (currentSubject && currentSubject !== CLINICAL_GROUP_NAME) {
    try {
      await sock.groupUpdateSubject(groupId, CLINICAL_GROUP_NAME)
      console.log(`✓ Nama grup WhatsApp berhasil diubah menjadi: "${CLINICAL_GROUP_NAME}"`)
      botConfig.clinicalGroupName = CLINICAL_GROUP_NAME
      saveBotConfig()
    } catch (err) {
      console.warn('⚠️ Gagal mengubah nama grup:', err.message)
    }
  }

  // 2. Pasang Foto Profil Logo Resmi Docto.id (hanya jika belum dibranding atau dipaksa)
  if (force || botConfig.brandedGroupId !== groupId || customIconBuffer) {
    try {
      let iconBuffer = customIconBuffer
      if (!iconBuffer) {
        const iconLocalPath = path.join(__dirname, 'icon.jpg')
        const iconPublicPath = path.join(PUBLIC_DIR, 'icon.jpg')
        const iconB64Path = path.join(__dirname, 'icon_b64.txt')
        if (fs.existsSync(iconLocalPath)) {
          iconBuffer = fs.readFileSync(iconLocalPath)
        } else if (fs.existsSync(iconPublicPath)) {
          iconBuffer = fs.readFileSync(iconPublicPath)
        } else if (fs.existsSync(iconB64Path)) {
          iconBuffer = Buffer.from(fs.readFileSync(iconB64Path, 'utf8').trim(), 'base64')
        }
      }

      if (iconBuffer) {
        await sock.updateProfilePicture(groupId, iconBuffer)
        console.log(`✓ Foto profil logo resmi Docto.id berhasil dipasang pada grup!`)
      }
    } catch (err) {
      console.warn('⚠️ Gagal memasang foto profil grup:', err.message)
    }
  }

  // 3. Pasang Deskripsi Resmi Panduan Konsul
  try {
    await sock.groupUpdateDescription(groupId, GROUP_DESCRIPTION_TEXT)
    console.log(`✓ Deskripsi resmi panduan konsul berhasil dipasang pada grup!`)
  } catch (err) {
    console.warn('⚠️ Gagal memasang deskripsi grup:', err.message)
  }

  botConfig.brandedGroupId = groupId
  saveBotConfig()
}

function isValidWaName(candidate) {
  if (!candidate || candidate.length < 2 || candidate.length > 40) return false
  const lower = candidate.toLowerCase().trim()

  // Karakter non-nama terlarang & gelar dokter / spesialis
  if (/[:()[\]{}=<>+*#_~0-9\/\\@$%^&|;?]/.test(candidate)) return false
  if (/\b(?:drg?|prof)\.?(?:\s|$)/i.test(lower) || /\bsp\.?\s*[a-z]{1,4}\b/i.test(lower)) return false

  const BAD_TERMS = [
    // Struktur & Peran
    'igd', 'atas nama', 'atas', 'nama', 'pasien', 'konsul', 'konsulan', 'konsulen', 'raber', 'yth', 'ts', 'sejawat',
    'pengirim', 'pemeriksa', 'ttd', 'tertanda', 'mohon', 'izin', 'ijin', 'dokter', 'dr', 'drg', 'prof',
    'sp', 'spn', 'sppd', 'spjp', 'spbs', 'span', 'sprad', 'dpjp', 'perawat',
    'jawaban', 'balasan', 'advis', 'advice', 'instruksi', 'laporan', 'melaporkan',
    'bidan', 'jaga', 'ruangan', 'bangsal', 'suhu', 'temp', 'temperature', 'tensi', 'td', 'nadi',
    'hr', 'rr', 'respirasi', 'spo2', 'gcs', 'ku', 'gda', 'gds', 'subjektif', 'objektif',
    'assessment', 'planning', 'terapi', 'ttv', 'bpjs', 'umum', 'asuransi', 'inhealth', 'rujukan',
    'pulang', 'rujuk', 'kanan', 'kiri', 'ap', 'pa', 'pemeriksaan', 'hasil', 'pagi', 'siang', 'sore', 'malam',
    // Gejala & Keluhan
    'muntah', 'mual', 'nyeri', 'batuk', 'pilek', 'sesak', 'demam', 'panas', 'lemas', 'pusing', 'kejang',
    'mencret', 'diare', 'pendarahan', 'perdarahan', 'luka', 'bengkak', 'sadar', 'penurunan', 'koma',
    // Organ & Penunjang
    'thorax', 'foto thorax', 'cor', 'paru', 'pulmo', 'rontgen', 'ekg', 'ecg', 'lab', 'ct', 'ct scan',
    'darah', 'infus', 'injeksi', 'infark', 'cva', 'stroke', 'uap', 'kardio', 'jantung',
    // Obat & Terapi
    'drip', 'inj', 'po', 'iv', 'im', 'sc', 'ivfd', 'bolus', 'hobe', 'head up', 'nc', 'nrbm', 'o2',
    'ranitidine', 'metochlopramide', 'nicardipin', 'citicholine', 'citicoline', 'aspilet', 'aspirin',
    'clopidogrel', 'simvastatin', 'atorvastatin', 'ceftriaxone', 'cefotaxime', 'meropenem', 'paracetamol',
    'furosemide', 'ketorolac', 'omeprazole', 'pantoprazole', 'novorapid', 'lantus', 'levemir', 'aspart',
    'glargine', 'nacl', 'rl', 'ns', 'ondansetron', 'vitamin', 'vit', 'b complex', 'asam traneksamat',
    // Dosis & Frekuensi
    'tpm', 'gtt', 'mg', 'mcg', 'gr', 'gram', 'ml', 'cc', 'iu', 'amp', 'ampul', 'vial', 'fls', 'kolf',
    'kp', 'prn', 'bila', 'target', 'turun', 'naik', 'jam', 'hari', 'kali'
  ]

  const words = lower.split(/[\s'.-]+/).filter(Boolean)
  if (words.length === 0) return false

  for (const w of words) {
    if (BAD_TERMS.includes(w)) return false
  }

  if (BAD_TERMS.some((term) => lower === term || lower.startsWith(term + ' ') || lower.endsWith(' ' + term) || lower.includes(' atas nama') || lower.includes('igd '))) {
    return false
  }

  if (!/[a-zA-Z]/.test(candidate)) return false

  return true
}

function isLikelyDoctorMentionWa(raw, candidate) {
  if (!raw || !candidate) return false
  const cand = candidate.trim()
  if (cand.length < 2) return false
  const esc = cand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')
  const doctorCtxRe = new RegExp(
    `(?:dpjp|dokter(?:\\s+(?:jaga|penanggung\\s*jawab|konsulen|spesialis|ruangan|igd))?|konsulen|raber|yth\\.?|pasien(?:\\s+milik)?|drg?\\.)[^\\n]{0,25}\\b${esc}\\b`,
    'i'
  )
  if (!doctorCtxRe.test(raw)) return false
  const patientCtxRe = new RegExp(
    `(?:(?:tn|ny|sdr|sdri|an|by)\\.?\\s+|(?:nama(?:\\s*pasien)?|atas\\s*nama|a\\s*[/.]\\s*n)\\s*[:=–-]\\s*)\\b${esc}\\b`,
    'i'
  )
  return !patientCtxRe.test(raw)
}

function extractWaPatientInfo(text) {
  if (!text || typeof text !== 'string') return { title: '', nama_depan: '', usia: '', no_rm: '', jaminan: '' }

  let title = ''
  let nama_depan = ''
  let usia = ''
  let no_rm = ''
  let jaminan = ''

  const cleanText = text.replace(/[*_~#]/g, '').trim()

  // Jika pesan jelas merupakan balasan advis dokter / instruksi terapi / soap lanjutan tanpa identitas konsul:
  const isPureAdvisOrTherapy =
    /^\s*(?:[•\-+]|\d+\.|\b(?:a|p|ptx|pdx|tx|dx|terapi|instruksi|advis)\b\s*[:\.\-=])/i.test(cleanText) &&
    !/(?:mohon\s*izin\s*konsul|izin\s*konsul|konsul\s*pasien|pasien\s*baru|identitas\s*pasien|atas\s*nama|a\s*[\/.]\s*n)\b/i.test(cleanText)

  if (isPureAdvisOrTherapy) {
    return { title: '', nama_depan: '', usia: '', no_rm: '', jaminan: '' }
  }

  const identityText = text
    .split(/\r?\n/)
    .filter((l) => !/^\s*(?:[*_~#]*\s*)?(?:dpjp|dokter(?:\s+(?:jaga|konsulen|spesialis|penanggung\s*jawab))?|konsulen|raber|yth\.?|pengirim|pemeriksa)\b/i.test(l))
    .join('\n')
    .replace(/\b(?:dpjp|dokter(?:\s+(?:jaga|konsulen|spesialis|penanggung\s*jawab))?|konsulen|raber|yth\.?|pasien(?:\s+milik)?)\s*[:=–-]?\s*(?:drg?\.?\s*)?[A-Za-z][A-Za-z'.,\s]{1,40}(?=[,\n/]|$)/gi, ' ')
    .replace(/\bdrg?\.\s+[A-Za-z][A-Za-z'.-]*(?:[ \t]+[A-Za-z'.-]+){0,3}(?:\s*,\s*Sp\.?\s*[A-Za-z]+)?/gi, ' ')

  const lines = identityText.split(/\r?\n/)

  // 1. Cek baris bergaris miring (format standar konsul medis: "*Tn Suyanto / 69 th / BPJS*")
  for (const line of lines) {
    const rawClean = line.replace(/[*_~#]/g, '').trim()
    if (!rawClean.includes('/')) continue
    if (/(?:^|\s)\[\d{1,2}[/-]\d{1,2}/.test(line) || /https?:\/\//i.test(line)) continue
    if (/\b(?:dpjp|dokter|drg?\.|konsulen|raber|pengirim|pemeriksa|yth\.?|sejawat)\b/i.test(rawClean)) continue

    // Abaikan baris terapi, advis, instruksi, dan baris bertanda bullet/dosis
    if (
      /^\s*(?:[•\-+]|\d+\.|\b(?:a|p|ptx|pdx|tx|dx|s|o|th|terapi|instruksi|advis|rencana|hobe|ivfd|inj|inf|po|drip|bolus|tab|syr|pulv|lab|thorax|cor|pulmo|ct|ekg|gda|gds)\b\s*[:\.\-=])/i.test(rawClean) ||
      /\b(?:mg|mcg|tpm|gtt|iu|lpm|kolf|amp|vial|kp|prn)\b/i.test(rawClean)
    ) {
      continue
    }

    // Abaikan baris TTV misal "TD 120/80" atau temuan fisik
    if (/^\s*(?:td|tensi|ttv|vital|suhu|temp|nadi|hr|rr|spo2)\b/i.test(rawClean) || /^\s*\d{2,3}\/\d{2,3}\b/i.test(rawClean)) continue

    // Baris bergaris miring HANYA valid sebagai identitas pasien jika memiliki usia, jaminan, gelar, atau No RM
    const hasDemographicMarker = /\b\d{1,3}\s*(?:th|thn|tahun|yo|bln|bulan)\b/i.test(rawClean) ||
      /\b(bpjs|umum|jkn|kis|asuransi|inhealth|pbi)\b/i.test(rawClean) ||
      /\b(tn|ny|sdri|sdr|an|by)\b/i.test(rawClean) ||
      /\b(?:no\.?\s*rm|rm)\b/i.test(rawClean)
    if (!hasDemographicMarker) continue

    const cleanLine = rawClean.replace(/^(?:(?:pasien\s+(?:igd|bangsal|ruangan|[A-Za-z0-9\s]+?)\s+)?(?:atas\s*nama|a\s*[\/.]\s*n|an\.)\s*[:=–-]?\s*)/i, '').trim()
    const segs = cleanLine
      .split('/')
      .map((s) => s.trim().replace(/^(?:(?:atas\s*nama|a\s*[\/.]\s*n|an\.|n)\s+)/i, '').trim())
      .filter(Boolean)
    if (segs.length < 2) continue

    for (const seg of segs) {
      // Usia
      const ageM = seg.match(/\b(\d{1,3})\s*(?:th|thn|tahun|bln|bulan|hari|yo)\b/i)
      if (ageM && !usia) {
        const n = parseInt(ageM[1], 10)
        if (n > 0 && n <= 125) {
          usia = `${n} th`
          continue
        }
      }

      // Jaminan
      const jmM = seg.match(/\b(BPJS(?:[\s\w]*)|JKN|KIS|PBI|Non-PBI|Umum|Asuransi|Inhealth)\b/i)
      if (jmM && !jaminan) {
        const jm = jmM[1].toUpperCase()
        if (jm.includes('BPJS') || jm.includes('JKN') || jm.includes('KIS') || jm.includes('PBI')) jaminan = 'BPJS'
        else if (jm.includes('UMUM')) jaminan = 'Umum'
        else if (jm.includes('ASURANSI') || jm.includes('INHEALTH')) jaminan = 'Asuransi'
        continue
      }

      // No RM
      const rmM = seg.match(/\b(?:no\.?\s*rm|rm)?\s*([0-9]{2}[-./][0-9]{2}[-./][0-9]{2}|[0-9]{4,10})\b/i)
      if (rmM && !no_rm && /[-./]|\d{5,}/.test(rmM[1])) {
        no_rm = rmM[1].trim()
        continue
      }

      // Gender token (L/P)
      if (/^(?:l|p|laki-laki|perempuan|pria|wanita)$/i.test(seg)) continue

      // Nama pasien
      if (!nama_depan) {
        const cleanSeg = seg.replace(/^(?:pasien\s+baru|pasien|px|identitas)\s*[:-]?\s*/i, '').trim()
        const embeddedTitle = cleanSeg.match(/\b(Tn|Ny|Sdri|Sdr|An|By)(?:\.\s*|\s+)([A-Za-z][A-Za-z'.-]*(?:[ \t]+[A-Za-z'.-]+){0,3})/i)
        const titleM = embeddedTitle || cleanSeg.match(/^(Tn|Ny|Sdri|Sdr|An|By)(?:\.\s*|\s+)(.+)$/i)
        let cGelar = ''
        let cNama = cleanSeg
        if (titleM) {
          cGelar = titleM[1].toLowerCase()
          cNama = titleM[2].trim()
        } else {
          if (/\b(?:ass?alam|ass?lm|selamat\s*(?:pagi|siang|sore|malam)|bade\s*lapor|izin\s*lapor|ijin\s*lapor|mohon\s*(?:advis|advice|konsul)|dokter\s+bade)\b/i.test(cleanSeg)) {
            continue
          }
          cNama = cNama.replace(/^(?:nama(?:\s*pasien)?|pasien|px|identitas)\s*[:-]?\s*/i, '').trim()
        }
        cNama = cNama.replace(/\b(?:usia|umur|th|thn|tahun|rm|no\.?\s*rm)\b.*$/i, '').trim()
        if (isValidWaName(cNama)) {
          if (cGelar) {
            title = cGelar.charAt(0).toUpperCase() + cGelar.slice(1) + '.'
          }
          nama_depan = cNama.replace(/[/,*_–—|]/g, '').trim()
        }
      }
    }
  }

  // 2. Cek label "atas nama", "a.n.", "a/n", "nama:", "pasien:"
  if (!nama_depan) {
    const anMatch =
      identityText.match(/(?:(?:pasien\s+(?:igd|bangsal|ruangan|[A-Za-z0-9\s]+?)\s+)?(?:atas\s*nama|a\s*[\/.]\s*n|an\.)\s*[:=–-]?\s*[*_~#]*\s*)(?:(Tn|Ny|Sdri|Sdr|An|By)\b(?:\.|\s)\s*)?([A-Za-z][A-Za-z'.-]+(?:[ \t]+[A-Za-z'.-]+){0,3})/i) ||
      identityText.match(/(?:(?:nama(?:\s*pasien)?|identitas|pasien|px)\s*[:=–-]\s*[*_~#]*\s*)(?:(Tn|Ny|Sdri|Sdr|An|By)\b(?:\.|\s)\s*)?([A-Za-z][A-Za-z'.-]+(?:[ \t]+[A-Za-z'.-]+){0,3})/i)
    if (anMatch) {
      const cGelar = anMatch[1]
      let cNama = anMatch[2].trim()
      cNama = cNama.replace(/\b(?:usia|umur|th|thn|tahun|rm|no\.?\s*rm)\b.*$/i, '').trim()
      if (isValidWaName(cNama) && !isLikelyDoctorMentionWa(text, cNama)) {
        if (cGelar) {
          const lowerGelar = cGelar.toLowerCase()
          title = lowerGelar.charAt(0).toUpperCase() + lowerGelar.slice(1) + (cGelar.endsWith('.') ? '' : '.')
        }
        nama_depan = cNama
      }
    }
  }

  // 3. Fallback gelar mandiri di teks (mis. "*Tn Suyanto*", "Ny. Siti")
  if (!nama_depan) {
    for (const line of lines) {
      if (/dokter\s*(?:jaga|spesialis|ruangan|igd|konsulen|dpjp)|pemeriksa\s*:|asal\s*rujukan|mohon\s*ijin|mohon\s*izin/i.test(line)) continue
      // Abaikan baris terapi, advis, instruksi, dan baris bertanda bullet/dosis
      if (
        /^\s*(?:[•\-+]|\d+\.|\b(?:a|p|ptx|pdx|tx|dx|s|o|th|terapi|instruksi|advis|rencana|hobe|ivfd|inj|inf|po|drip|bolus|tab|syr|pulv|lab|thorax|cor|pulmo|ct|ekg|gda|gds)\b\s*[:\.\-=])/i.test(line) ||
        /\b(?:mg|mcg|tpm|gtt|iu|lpm|kolf|amp|vial|kp|prn)\b/i.test(line)
      ) {
        continue
      }
      const titleM = line.match(/[*_~#]*\s*\b(Tn|Ny|Sdri|Sdr|An|By)(?:\.\s*|\s+)([A-Za-z'.-]+(?:[ \t]+[A-Za-z'.-]+){0,3})/i)
      if (titleM) {
        const cGelar = titleM[1].toLowerCase()
        let cNama = titleM[2].replace(/[/,*_–—|]/g, '').trim()
        cNama = cNama.replace(/\b(?:usia|umur|th|thn|tahun|rm|no\.?\s*rm)\b.*$/i, '').trim()
        if (isValidWaName(cNama) && !/^(?:bade|lapor|izin|ijin|konsul|dokter)/i.test(cNama)) {
          title = cGelar.charAt(0).toUpperCase() + cGelar.slice(1) + '.'
          nama_depan = cNama
          break
        }
      }
    }
  }

  // 4. Fallback usia & RM jika belum terdeteksi dari baris slash
  if (!usia) {
    const uM = text.match(/\b(\d{1,3})\s*(?:th|thn|tahun|yo|bulan)\b/i)
    if (uM) {
      const n = parseInt(uM[1], 10)
      if (n > 0 && n <= 125) usia = `${n} th`
    }
  }
  if (!no_rm) {
    const rM = text.match(/(?:RM|No\.?\s*RM|Rekam\s*Medis)\s*[:\.]?\s*([0-9\-\.\/]{4,15})/i)
    if (rM) no_rm = rM[1].trim()
  }

  if (nama_depan && (!isValidWaName(nama_depan) || isLikelyDoctorMentionWa(text, nama_depan))) {
    nama_depan = ''
    title = ''
  }

  return { title, nama_depan, usia, no_rm, jaminan }
}

const MAX_BACKFILL_AGE_MS = 48 * 60 * 60 * 1000

async function ingestClinicalMessages(rawMessages, { currentSock, source = 'live', notifyPush = true } = {}) {
  if (!Array.isArray(rawMessages) || rawMessages.length === 0) return { added: 0, merged: 0 }
  if (!botConfig.clinicalGroupId) return { added: 0, merged: 0 }

  const myJid = currentSock?.user?.id || ''
  const myPhone = myJid.split(':')[0].split('@')[0].replace(/[^0-9]/g, '')

  const targetMessages = []
  for (const msg of rawMessages) {
    const senderJid = msg?.key?.remoteJid || ''
    if (!senderJid || senderJid === 'status@broadcast' || senderJid.endsWith('@broadcast') || senderJid.endsWith('@newsletter') || senderJid.endsWith('@s.whatsapp.net')) {
      continue
    }
    if (senderJid !== botConfig.clinicalGroupId) {
      if (source !== 'history' && senderJid.endsWith('@g.us')) {
        try {
          const allG = groupCache.get(senderJid)
          const gName = allG?.subject || ''
          if (/docto/i.test(gName)) {
            console.log(`ℹ️ [SKIP] Pesan masuk ke grup non-target "${gName}" (${senderJid}); grup aktif saat ini: ${botConfig.clinicalGroupId}`)
          }
        } catch {}
      }
      continue
    }

    if (!msg.message) {
      if (msg.messageStubType && source !== 'history') {
        console.log(`ℹ️ Pesan sistem/stub di grup Doctobot (id=${msg.key?.id || '-'}, stubType=${msg.messageStubType})`)
      }
      continue
    }

    targetMessages.push(msg)
  }

  if (targetMessages.length === 0) return { added: 0, merged: 0 }

  // Urutkan kronologis (paling lama -> terbaru) agar header pasien & foto/advis kluster akurat
  targetMessages.sort((a, b) => toTimestampMs(a.messageTimestamp) - toTimestampMs(b.messageTimestamp))

  let inboxList = []
  if (fs.existsSync(INBOX_JSON_PATH)) {
    try {
      inboxList = JSON.parse(fs.readFileSync(INBOX_JSON_PATH, 'utf-8'))
    } catch {}
  }

  const existingIdsInInbox = new Set(
    inboxList.flatMap((it) => (Array.isArray(it.wa_msg_ids) ? it.wa_msg_ids : it.wa_msg_id ? [it.wa_msg_id] : []))
  )

  let added = 0
  let merged = 0
  let configChanged = false
  let processedIdsChanged = false
  const pushCandidatesById = new Map()
  let latestAnchorForGap = null
  let manualSyncAnchor = null
  const nowMs = Date.now()

  for (let seq = 0; seq < targetMessages.length; seq++) {
    const msg = targetMessages[seq]
    const msgId = msg.key?.id || ''
    const rawTsMs = toTimestampMs(msg.messageTimestamp)
    const msgTsMs = rawTsMs || Date.now()

    cacheGroupMessage(msg)

    if (msg.key?.id && msgTsMs >= (botConfig.lastGroupMsgTsMs || 0)) {
      botConfig.lastGroupMsgKey = {
        remoteJid: msg.key.remoteJid,
        fromMe: Boolean(msg.key.fromMe),
        id: msg.key.id,
        ...(msg.key.participant ? { participant: msg.key.participant } : {}),
      }
      botConfig.lastGroupMsgTsMs = msgTsMs
      botConfig.lastGroupSeenAtMs = Date.now()
      configChanged = true
      latestAnchorForGap = { key: botConfig.lastGroupMsgKey, tsMs: msgTsMs }
    }

    if (msgId && (processedMsgIdSet.has(msgId) || existingIdsInInbox.has(msgId))) {
      continue
    }

    if (
      source === 'history' &&
      (nowMs - msgTsMs > MAX_BACKFILL_AGE_MS || (botConfig.clearedAtMs && msgTsMs <= botConfig.clearedAtMs))
    ) {
      if (msgId && markMsgIdProcessed(msgId)) processedIdsChanged = true
      continue
    }

    const m = msg.message
    const unwrap =
      m?.ephemeralMessage?.message ||
      m?.viewOnceMessage?.message ||
      m?.viewOnceMessageV2?.message ||
      m?.documentWithCaptionMessage?.message ||
      m

    // Lewati pesan protokol internal (hapus/edit metadata/senderKey) tanpa isi klinis
    const isOnlySystemMsg = Boolean(
      (unwrap?.protocolMessage || unwrap?.senderKeyDistributionMessage) &&
      !unwrap?.conversation &&
      !unwrap?.extendedTextMessage &&
      !unwrap?.imageMessage &&
      !unwrap?.videoMessage &&
      !unwrap?.audioMessage &&
      !unwrap?.documentMessage
    )
    if (isOnlySystemMsg) {
      if (msgId && markMsgIdProcessed(msgId)) processedIdsChanged = true
      continue
    }

    const participantJid = msg.key?.participant || msg.participant || ''
    const participantPhone = participantJid.split(':')[0].split('@')[0].replace(/[^0-9]/g, '')
    const remotePhone = (msg.key?.remoteJid || '').split(':')[0].split('@')[0].replace(/[^0-9]/g, '')
    const groupName = botConfig.clinicalGroupName || 'Doctobot by Doctoid'
    const senderName = `${groupName}${msg.pushName ? ` (${msg.pushName})` : ''}`

    const textContent =
      unwrap?.conversation ||
      unwrap?.extendedTextMessage?.text ||
      unwrap?.imageMessage?.caption ||
      unwrap?.videoMessage?.caption ||
      unwrap?.documentMessage?.caption ||
      ''

    const isImage = !!unwrap?.imageMessage
    const isVideo = !!unwrap?.videoMessage
    const isAudio = !!unwrap?.audioMessage
    const isDoc = !!unwrap?.documentMessage

    if (!textContent.trim() && !isImage && !isVideo && !isAudio && !isDoc) {
      if (msgId && markMsgIdProcessed(msgId)) processedIdsChanged = true
      continue
    }

    if (!isImage && !isVideo && !isAudio && !isDoc && /^(\.|\/?sync|tarik)$/i.test(textContent.trim())) {
      if (msgId && markMsgIdProcessed(msgId)) processedIdsChanged = true
      if (botConfig.lastGroupMsgKey?.id) {
        manualSyncAnchor = { key: botConfig.lastGroupMsgKey, tsMs: msgTsMs }
      }
      console.log(`🔄 Perintah tarik riwayat via pesan grup diterima (${textContent.trim()})`)
      continue
    }

    console.log(`\n📥 [${source}] Menerima konsulan via [${senderName}] (id=${msgId || 'none'})`)

    let mediaDataUrl = ''
    let mediaUrl = ''
    let mediaType = ''
    let mediaName = 'lampiran'

    try {
      if (isImage || isVideo || isAudio || isDoc) {
        const buffer = await downloadMediaMessage(msg, 'buffer', {})

        if (isImage) {
          const origMime = unwrap.imageMessage?.mimetype || 'image/jpeg'
          const ext = origMime.includes('png') ? 'png' : origMime.includes('webp') ? 'webp' : 'jpg'
          const fileId = `${msgTsMs}_${Math.random().toString(36).substring(7)}`
          const fileName = `Foto_${fileId}.${ext}`
          mediaName = fileName
          mediaType = origMime

          const mediaDir = path.join(PUBLIC_DIR, 'media')
          if (!fs.existsSync(mediaDir)) fs.mkdirSync(mediaDir, { recursive: true })
          const filePath = path.join(mediaDir, fileName)

          try {
            // Simpan file asli dari WhatsApp tanpa resize/kompresi lossy agar screenshot SIMRS tetap tajam
            fs.writeFileSync(filePath, buffer)
            mediaUrl = `http://35.255.95.161:3001/media/${fileName}`
            console.log(`✓ Foto asli disimpan tanpa kompresi: ${fileName} (${(buffer.length / 1024).toFixed(0)} KB)`)

            // Preview ringan hanya untuk payload Inbox JSON agar sync tetap cepat
            const previewWebp = await sharp(buffer)
              .resize(720, 720, { fit: 'inside', withoutEnlargement: true })
              .webp({ quality: 65 })
              .toBuffer()
            mediaDataUrl = `data:image/webp;base64,${previewWebp.toString('base64')}`
          } catch (e) {
            console.warn('Pembuatan preview gagal, fallback ke buffer asli:', e.message)
            mediaDataUrl = `data:${origMime};base64,${buffer.toString('base64')}`
          }
        } else if (isVideo) {
          mediaType = unwrap.videoMessage.mimetype || 'video/mp4'
          const vFile = `video_${msgTsMs}_${seq}.mp4`
          mediaName = 'Video_Pemeriksaan.mp4'
          const mediaDir = path.join(PUBLIC_DIR, 'media')
          if (!fs.existsSync(mediaDir)) fs.mkdirSync(mediaDir, { recursive: true })
          try {
            fs.writeFileSync(path.join(mediaDir, vFile), buffer)
            console.log(`✓ Video disimpan: ${vFile} (${(buffer.length / 1024 / 1024).toFixed(1)} MB)`)
            mediaUrl = `http://35.255.95.161:3001/media/${vFile}`
          } catch (err) {
            console.error('Gagal menulis berkas video ke disk:', err.message)
          }
          mediaDataUrl = ''
        } else if (isAudio) {
          mediaType = unwrap.audioMessage.mimetype || 'audio/ogg'
          mediaName = 'Voice_Note.opus'
          mediaDataUrl = `data:${mediaType};base64,${buffer.toString('base64')}`
        } else if (isDoc) {
          mediaType = unwrap.documentMessage.mimetype || 'application/pdf'
          mediaName = unwrap.documentMessage.fileName || 'Dokumen_Lab.pdf'
          mediaDataUrl = `data:${mediaType};base64,${buffer.toString('base64')}`
        }
      }
    } catch (e) {
      console.error('Gagal mengunduh berkas:', e.message)
    }

    const isFromDoctor = Boolean(msg.key?.fromMe || (participantPhone && participantPhone === myPhone))
    const parsedInfo = extractWaPatientInfo(textContent)
    const extractedName = parsedInfo.nama_depan

    const hasNewPatientHeader = Boolean(
      (extractedName && (parsedInfo.usia || parsedInfo.jaminan || parsedInfo.no_rm || /(?:tn|ny|an|by|sdr|sdri)\./i.test(parsedInfo.title))) ||
      /(?:mohon izin konsul|izin konsul|konsul pasien|pasien baru|identitas pasien)\b/i.test(textContent) ||
      /(?:subjektif|keluhan utama|rps)\s*[:\.]/i.test(textContent)
    )

    const parsedData = {
      title: parsedInfo.title || '',
      nama_depan: extractedName,
      no_rm: parsedInfo.no_rm || '',
      usia: parsedInfo.usia || '',
      jaminan: parsedInfo.jaminan || '',
    }

    const itemId = msgTsMs + seq
    const inboxItem = {
      id: itemId,
      wa_msg_id: msgId || undefined,
      wa_msg_ids: msgId ? [msgId] : [],
      source: 'whatsapp',
      sender_name: senderName,
      sender_phone: participantPhone || myPhone || remotePhone,
      raw_text: textContent,
      parsed_data: parsedData,
      attachments: (mediaDataUrl || mediaUrl)
        ? [
            {
              id: Math.random().toString(36).substring(7),
              name: mediaName,
              type: mediaType,
              dataUrl: mediaDataUrl,
              url: mediaUrl,
              kategori: isVideo ? 'pemfis' : 'penunjang',
            },
          ]
        : [],
      status: 'pending',
      created_at: new Date(itemId).toISOString(),
    }

    const recentItem = inboxList.find((it) => {
      if (it.status !== 'pending') return false
      const itemTsMs = new Date(it.updated_at || it.created_at).getTime()
      if (!Number.isFinite(itemTsMs)) return false
      const diffMs = Math.abs(msgTsMs - itemTsMs)
      if (diffMs > 20 * 60 * 1000) return false

      if (hasNewPatientHeader && extractedName) {
        if (!it.parsed_data?.nama_depan && (!it.raw_text || it.raw_text.length < 50 || /foto|rontgen|thorax|ct|ekg|lab/i.test(it.raw_text))) {
          return true
        }
        if (it.parsed_data?.nama_depan) {
          const normNew = extractedName.toLowerCase().replace(/[^a-z]/g, '')
          const normOld = it.parsed_data.nama_depan.toLowerCase().replace(/[^a-z]/g, '')
          if (normNew === normOld) return true
        }
        return false
      }

      if (isFromDoctor) return true
      if (mediaDataUrl || mediaUrl) return true
      return true
    })

    if (recentItem) {
      if (!Array.isArray(recentItem.wa_msg_ids)) {
        recentItem.wa_msg_ids = recentItem.wa_msg_id ? [recentItem.wa_msg_id] : []
      }
      if (msgId && !recentItem.wa_msg_ids.includes(msgId)) {
        recentItem.wa_msg_ids.push(msgId)
      }

      if (!recentItem.raw_text && inboxItem.raw_text) {
        recentItem.raw_text = inboxItem.raw_text
        if (inboxItem.parsed_data?.nama_depan) recentItem.parsed_data = inboxItem.parsed_data
      } else if (inboxItem.raw_text) {
        const isAdvis = isFromDoctor || /^\s*(?:[•\-+]|\d+\.|\b(?:a|p|ptx|pdx|tx|dx|terapi|instruksi|advis)\b\s*[:\.\-=])/i.test(inboxItem.raw_text.trim())
        if (isAdvis && !recentItem.raw_text.includes('*Jawaban / Advis Dokter:*')) {
          recentItem.raw_text += '\n\n---\n*Jawaban / Advis Dokter:*\n' + inboxItem.raw_text
        } else {
          recentItem.raw_text += '\n\n' + inboxItem.raw_text
        }

        if (!recentItem.parsed_data) recentItem.parsed_data = {}
        if (inboxItem.parsed_data?.title && !recentItem.parsed_data.title) recentItem.parsed_data.title = inboxItem.parsed_data.title
        if (inboxItem.parsed_data?.nama_depan && (!recentItem.parsed_data.nama_depan || /atas nama|igd/i.test(recentItem.parsed_data.nama_depan))) {
          recentItem.parsed_data.nama_depan = inboxItem.parsed_data.nama_depan
        }
        if (inboxItem.parsed_data?.usia && !recentItem.parsed_data.usia) recentItem.parsed_data.usia = inboxItem.parsed_data.usia
        if (inboxItem.parsed_data?.no_rm && !recentItem.parsed_data.no_rm) recentItem.parsed_data.no_rm = inboxItem.parsed_data.no_rm
        if (inboxItem.parsed_data?.jaminan && !recentItem.parsed_data.jaminan) recentItem.parsed_data.jaminan = inboxItem.parsed_data.jaminan
      }

      if (inboxItem.attachments && inboxItem.attachments.length > 0) {
        const curAtts = recentItem.attachments || []
        for (const newAtt of inboxItem.attachments) {
          const isDup = curAtts.some((a) => {
            if (a.id && newAtt.id && a.id === newAtt.id) return true
            if (a.url && newAtt.url && a.url === newAtt.url) return true
            if (a.name && newAtt.name && a.name === newAtt.name) return true
            if (!a.dataUrl || !newAtt.dataUrl) return false
            if (a.dataUrl === newAtt.dataUrl) return true
            return a.dataUrl.length === newAtt.dataUrl.length && a.dataUrl.slice(-120) === newAtt.dataUrl.slice(-120)
          })
          if (!isDup && curAtts.length < 25) curAtts.push(newAtt)
        }
        recentItem.attachments = curAtts
      }
      recentItem.updated_at = new Date(Math.max(msgTsMs, new Date(recentItem.updated_at || recentItem.created_at).getTime())).toISOString()
      merged++
      const rKey = String(recentItem.id || '')
      if (rKey && !recentItem.fcm_notified && !notifiedFcmInboxIds.has(rKey)) {
        pushCandidatesById.set(rKey, recentItem)
      }
      console.log(`✓ Pesan digabungkan ke konsulan [${recentItem.parsed_data?.nama_depan || 'Aktif'}] (${recentItem.attachments?.length || 0} lampiran)`)
    } else {
      inboxList.unshift(inboxItem)
      added++
      pushCandidatesById.set(String(inboxItem.id), inboxItem)
      console.log(`✓ Konsulan baru [${inboxItem.parsed_data?.nama_depan || 'Pasien'}] ditambahkan ke inbox`)
    }

    if (msgId) {
      existingIdsInInbox.add(msgId)
      if (markMsgIdProcessed(msgId)) processedIdsChanged = true
    }
  }

  if (configChanged) saveBotConfig()
  if (processedIdsChanged) saveProcessedIds()

  if (added > 0 || merged > 0) {
    inboxList.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
    const trimmedList = inboxList.slice(0, 20)
    try {
      fs.writeFileSync(INBOX_JSON_PATH, JSON.stringify(trimmedList, null, 2), 'utf-8')
      const distInbox = path.join(ROOT_DIR, 'dist', 'wa-inbox.json')
      if (fs.existsSync(path.dirname(distInbox))) {
        fs.writeFileSync(distInbox, JSON.stringify(trimmedList, null, 2), 'utf-8')
      }
    } catch (err) {
      console.error('Gagal menulis inbox json:', err.message)
    }

    botState.lastSync = new Date().toISOString()
    broadcastState()
    syncInboxToFirestoreDebounced(trimmedList, 600)

    if (notifyPush && pushCandidatesById.size > 0) {
      for (const candidate of pushCandidatesById.values()) {
        scheduleFcmNotificationOncePerPatient(candidate, 1500)
      }
    }
  }

  // Jika barusan melewati periode offline/putus koneksi atau menerima pemicu manual ('.' / 'sync'), tarik pesan terlewat sebelumnya
  if (source === 'notify' || source === 'append' || source === 'update') {
    const chosenAnchor = manualSyncAnchor || (needsGapBackfillAfterOpen ? latestAnchorForGap : null)
    if (chosenAnchor?.key?.id) {
      needsGapBackfillAfterOpen = false
      triggerHistoryBackfill({
        newestKey: chosenAnchor.key,
        newestTsMs: chosenAnchor.tsMs,
        count: 50,
        reason: manualSyncAnchor ? 'group-trigger' : 'reconnect-gap',
        force: true,
      }).catch(() => {})
    }
  }

  return { added, merged }
}

async function initBaileys({ forceVersionRefresh = false } = {}) {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer)
    reconnectTimer = null
  }

  if (!botState.active) {
    console.log('Bot dalam mode NONAKTIF (OFF). Menunda inisialisasi.')
    botState.connected = false
    botState.qrDataUrl = null
    botState.pairingCode = null
    broadcastState(true)
    return
  }

  if (isConnecting) return
  isConnecting = true

  try {
    if (sock) {
      try { sock.ev.removeAllListeners() } catch {}
      try { sock.end(undefined) } catch {}
      sock = null
    }

    if (!fs.existsSync(AUTH_DIR)) fs.mkdirSync(AUTH_DIR, { recursive: true })
    const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR)
    const version = await resolveLatestWaVersion(forceVersionRefresh)

    const currentSock = makeWASocket({
      auth: state,
      ...(version ? { version } : {}),
      logger: pino({ level: 'error' }),
      printQRInTerminal: false,
      browser: Browsers.ubuntu('Chrome'),
      markOnlineOnConnect: false,
      keepAliveIntervalMs: 25000,
      connectTimeoutMs: 60000,
      defaultQueryTimeoutMs: 60000,
      retryRequestDelayMs: 2000,
      syncFullHistory: false,
      shouldIgnoreJid: (jid) => !jid || jid === 'status@broadcast' || jid.endsWith('@broadcast') || jid.endsWith('@newsletter'),
      shouldSyncHistoryMessage: (msg) => msg?.syncType === 0 || msg?.syncType === 6,
      getMessage: async (key) => msgCache.get(key?.id),
    })
    sock = currentSock

    currentSock.ev.on('creds.update', () => {
      credsSaveChain = credsSaveChain
        .then(() => saveCreds())
        .catch((err) => console.warn('Gagal menyimpan creds WhatsApp:', err?.message || err))
    })

    currentSock.ev.on('connection.update', async (update) => {
      if (sock !== currentSock) return
      const { connection, lastDisconnect, qr } = update

      if (qr && botState.active) {
        consecutiveFailures = 0
        if (lastDisconnectInfo?.statusCode !== DisconnectReason.loggedOut) {
          botState.error = null
        }
        console.log('\n📲 QR Code baru diterima dari WhatsApp Web...')
        try {
          const qrDataUrl = await QRCode.toDataURL(qr, { width: 320, margin: 2 })
          botState.qrDataUrl = qrDataUrl
          botState.connected = false
          broadcastState(true)
          notifyPairingReady()
          console.log('✓ QR Code berhasil dikirim ke antarmuka Pengaturan docto.id')
          qrcodeTerminal.generate(qr, { small: true })
        } catch (e) {
          console.error('Gagal generate QR DataURL:', e.message)
          notifyPairingReady()
        }
      }

      if (connection === 'close') {
        isConnecting = false
        lastDisconnectedAtMs = Date.now()
        needsGapBackfillAfterOpen = true
        const statusCode = lastDisconnect?.error?.output?.statusCode
        const disconnectMsg = lastDisconnect?.error?.message || ''
        const isLoggedOut = statusCode === DisconnectReason.loggedOut
        const isRestartRequired = statusCode === DisconnectReason.restartRequired
        const isConnectionReplaced = statusCode === DisconnectReason.connectionReplaced
        const shouldReconnect = !isLoggedOut && botState.active
        const hasRegistered = hasRegisteredSessionCreds()
        lastDisconnectInfo = {
          at: new Date().toISOString(),
          statusCode: statusCode || null,
          reason: disconnectMsg || null,
          isLoggedOut,
          hasRegistered,
        }
        recordDebugEvent(
          'CONN_CLOSE',
          `code=${statusCode || 'Unknown'} loggedOut=${isLoggedOut} registered=${hasRegistered} msg=${disconnectMsg || '-'}`
        )
        console.log(`⚠️ Koneksi terputus (${statusCode || 'Unknown'}${disconnectMsg ? `: ${disconnectMsg}` : ''}). Reconnect: ${shouldReconnect}`)

        botState.connected = false
        botState.qrDataUrl = null
        botState.pairingCode = null
        botState.error = isLoggedOut
          ? 'Sesi WhatsApp terputus atau logout dari HP (401). Silakan tautkan ulang.'
          : isConnectionReplaced
          ? 'Sesi WhatsApp tergantikan oleh koneksi lain (440). Mencoba sambungkan ulang...'
          : statusCode && hasRegistered
          ? `Koneksi WhatsApp terputus (kode ${statusCode}). Mencoba sambungkan ulang...`
          : null

        if (isLoggedOut) {
          console.log('Sesi logout oleh pengguna atau dicabut WhatsApp (401).')
          botState.phone = null
          botState.name = null
          consecutiveFailures = 0
          fs.rmSync(AUTH_DIR, { recursive: true, force: true })
          broadcastState(true)
          if (botState.active) {
            reconnectTimer = setTimeout(() => initBaileys({ forceVersionRefresh: true }), 2000)
          }
        } else if (shouldReconnect) {
          if (!hasRegistered && isClearlyUnregisteredSession() && (statusCode === 408 || statusCode === 401 || statusCode === 405)) {
            // Hanya bersihkan jika sesi memang belum pernah terdaftar (bukan gagal baca creds sesaat)
            recordDebugEvent('AUTH_WIPED', `unregistered_on_code=${statusCode}`)
            fs.rmSync(AUTH_DIR, { recursive: true, force: true })
            fs.mkdirSync(AUTH_DIR, { recursive: true })
          }
          if (isRestartRequired) {
            broadcastState()
            reconnectTimer = setTimeout(() => initBaileys({ forceVersionRefresh: false }), 1000)
          } else {
            consecutiveFailures += 1
            const baseDelay = isConnectionReplaced
              ? 15000
              : Math.min(60000, 3000 * Math.pow(2, Math.min(consecutiveFailures - 1, 4)))
            broadcastState()
            const needVerRefresh = statusCode === 405 || consecutiveFailures >= 2
            reconnectTimer = setTimeout(() => initBaileys({ forceVersionRefresh: needVerRefresh }), baseDelay)
          }
        } else {
          broadcastState(true)
        }
      } else if (connection === 'open') {
        isConnecting = false
        consecutiveFailures = 0
        lastDisconnectInfo = null
        botState.error = null
        botState.connected = true
        botState.qrDataUrl = null
        botState.pairingCode = null
        botState.phone = currentSock.user?.id?.split(':')[0]?.replace(/[^0-9]/g, '') || 'Nomor Terdaftar'
        botState.name = currentSock.user?.name || 'Dokter'
        recordDebugEvent('CONN_OPEN', `phone=${botState.phone}`)
        broadcastState(true)
        console.log(`\n=====================================================`)
        console.log(`✅ WHATSAPP TERHUBUNG! Pengguna: ${botState.name} (${botState.phone})`)
        console.log(`🔒 Mode Khusus: HANYA Grup "${CLINICAL_GROUP_NAME}" Aktif!`)
        console.log(`=====================================================`)

        // Inisialisasi & sinkronisasi grup klinis resmi "Doctobot by Doctoid"
        try {
          const allGroups = await sock.groupFetchAllParticipating()
          groupCache.clear()
          for (const [id, meta] of Object.entries(allGroups)) {
            groupCache.set(id, meta)
          }
          console.log(`📋 Membaca total ${Object.keys(allGroups).length} grup WhatsApp yang diikuti dokter...`)

          let targetGroupId = null
          let currentSubject = ''

          // 1. Cek apakah clinicalGroupId yang tersimpan masih ada di daftar grup
          if (botConfig.clinicalGroupId && allGroups[botConfig.clinicalGroupId]) {
            targetGroupId = botConfig.clinicalGroupId
            currentSubject = allGroups[targetGroupId].subject || ''
            console.log(`🎯 Menggunakan grup konsulan terdaftar: "${currentSubject}" (${targetGroupId})`)
          } else {
            // 2. Jika belum tersimpan, cari grup yang sudah dibuat sebelumnya (Doctobot by Doctoid, Doctobot, atau Doctoid)
            for (const [id, meta] of Object.entries(allGroups)) {
              const subj = (meta.subject || '').trim().toLowerCase()
              if (subj === 'doctobot by doctoid' || subj === 'doctobot' || subj === 'doctoid') {
                targetGroupId = id
                currentSubject = meta.subject || ''
                console.log(`🎯 Menemukan grup yang sudah ada: "${meta.subject}" (${id}) -> Ditetapkan sebagai grup resmi!`)
                break
              }
            }
          }

          // 3. Jika belum ada sama sekali, buatkan grup baru
          if (!targetGroupId) {
            console.log(`\n✨ Belum ada grup Doctobot di WhatsApp dokter. Membuat grup "${CLINICAL_GROUP_NAME}" otomatis...`)
            try {
              const myCleanJid = sock.user?.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : ''
              const participants = myCleanJid ? [myCleanJid] : []
              const newGroup = await sock.groupCreate(CLINICAL_GROUP_NAME, participants)
              targetGroupId = newGroup.id
              currentSubject = CLINICAL_GROUP_NAME
              console.log(`🎉 Grup "${CLINICAL_GROUP_NAME}" baru berhasil dibuat! (ID: ${newGroup.id})`)

              await sock.sendMessage(newGroup.id, {
                text: `🩺 *Grup Konsul Medis Doctobot by Docto.id Aktif!*\n\nSelamat datang dokter! Teruskan (forward) pesan konsulan pasien, foto penunjang/lab/EKG, atau video ke grup ini.\n\nSemua pesan di grup ini akan otomatis disaring dan disinkronkan ke rekam medis aplikasi Docto.id.`,
              })
            } catch (err) {
              console.warn('Gagal membuat grup otomatis saat login:', err.message)
            }
          }

          // 4. Kunci ID grup ini ke config & pasang branding resmi (Logo, Deskripsi, Nama)
          if (targetGroupId) {
            botConfig.clinicalGroupId = targetGroupId
            botConfig.clinicalGroupName = CLINICAL_GROUP_NAME
            saveBotConfig()
            botState.clinicalGroupId = targetGroupId
            botState.clinicalGroupName = CLINICAL_GROUP_NAME
            broadcastState()

            // Modifikasi grup HANYA jika target grup belum pernah dibranding sama sekali
            if (botConfig.brandedGroupId !== targetGroupId) {
              await setupDoctoGroupBranding(targetGroupId, currentSubject)
            }

            // Jika bot belum punya patokan pesan atau sempat offline > 2 menit, siapkan backfill riwayat grup
            const offlineGapMs = Math.max(
              lastDisconnectedAtMs ? Date.now() - lastDisconnectedAtMs : 0,
              botConfig.lastGroupSeenAtMs ? Date.now() - botConfig.lastGroupSeenAtMs : 0
            )
            if (!botConfig.lastGroupMsgKey?.id || !botConfig.lastGroupSeenAtMs || offlineGapMs > 2 * 60 * 1000) {
              needsGapBackfillAfterOpen = true
            }
            if (needsGapBackfillAfterOpen && botConfig.lastGroupMsgKey?.id) {
              setTimeout(() => {
                if (sock === currentSock && botState.connected && needsGapBackfillAfterOpen) {
                  needsGapBackfillAfterOpen = false
                  triggerHistoryBackfill({ count: 50, reason: 'conn-open-gap', force: true }).catch(() => {})
                }
              }, 3000)
            }
          }
        } catch (err) {
          console.warn('Gagal membaca/mengatur grup klinis:', err.message)
        }
      }
    })

    const enqueueGroupMessages = (rawMessages, { source = 'live', notifyPush = true } = {}) => {
      ingestQueueChain = ingestQueueChain
        .then(() => ingestClinicalMessages(rawMessages, { currentSock, source, notifyPush }))
        .catch((err) => console.error(`Ingest queue (${source}) error:`, err?.message || err))
      return ingestQueueChain
    }

    // Listener Pesan Masuk Real-Time & Append Offline (STRICT: EKSKLUSIF HANYA Grup Doctobot!)
    currentSock.ev.on('messages.upsert', async ({ messages, type }) => {
      debugStats.totalUpserts += 1
      debugStats.recentUpserts.push({
        ts: new Date().toISOString(),
        type,
        count: (messages || []).length,
        jids: (messages || []).slice(0, 5).map((m) => m?.key?.remoteJid || '-'),
      })
      if (debugStats.recentUpserts.length > 15) debugStats.recentUpserts.shift()
      if (sock !== currentSock) return
      if (!botState.active) return
      if (type !== 'notify' && type !== 'append') return
      for (const m of messages || []) {
        if (m?.key?.remoteJid === botConfig.clinicalGroupId) {
          const info = `id=${m.key.id} fromMe=${Boolean(m.key.fromMe)} hasMessage=${Boolean(m.message)} stub=${m.messageStubType || '-'} ${m.messageStubParameters?.[0] ? `param=${m.messageStubParameters[0]}` : ''}`
          console.log(`📨 [UPSERT:${type}] ${info}`)
          recordDebugEvent(`UPSERT:${type}`, info)
        }
      }
      await enqueueGroupMessages(messages, { source: type, notifyPush: type === 'notify' })
    })

    // Fix Baileys #2858: WA mengirim <status> stanza top-level yang tidak di-ack oleh Baileys v7 RC,
    // menyebabkan antrean pesan membeku lalu stream diputus 500 (Stream Errored ack) setiap 50 menit.
    try {
      currentSock.ws.on('CB:status', async (node) => {
        try {
          const attrs = node?.attrs || {}
          if (!attrs.id) return
          await currentSock.sendNode({
            tag: 'ack',
            attrs: {
              to: attrs.from || '@s.whatsapp.net',
              class: 'status',
              id: attrs.id,
              ...(attrs.type ? { type: attrs.type } : {}),
              ...(attrs.participant ? { participant: attrs.participant } : {}),
            },
          })
          debugStats.statusAckCount += 1
          debugStats.lastStatusAckAt = new Date().toISOString()
          recordDebugEvent('STATUS_ACK', `id=${attrs.id} from=${attrs.from || '-'} type=${attrs.type || '-'}`)
        } catch (err) {
          recordDebugEvent('STATUS_ACK_ERR', err?.message || String(err))
        }
      })
    } catch {}

    // Diagnostik metadata-only: pastikan stanza grup Doctobot benar-benar sampai ke socket (tanpa isi pesan)
    try {
      currentSock.ws.on('CB:message', (node) => {
        const a = node?.attrs || {}
        debugStats.totalRawMessages += 1
        debugStats.recentRaw.push({
          ts: new Date().toISOString(),
          id: a.id || '-',
          from: a.from || '-',
          recipient: a.recipient || '-',
          type: a.type || '-',
        })
        if (debugStats.recentRaw.length > 15) debugStats.recentRaw.shift()
        if ((a.from && a.from === botConfig.clinicalGroupId) || (a.recipient && a.recipient === botConfig.clinicalGroupId)) {
          const encTypes = (Array.isArray(node.content) ? node.content : [])
            .filter((c) => c?.tag === 'enc')
            .map((c) => c.attrs?.type)
            .join(',')
          const rawInfo = `id=${a.id} from=${a.from || '-'} recipient=${a.recipient || '-'} participant=${a.participant || '-'} type=${a.type || '-'} enc=${encTypes || '-'}`
          console.log(`🛰️ [RAW] Stanza grup Doctobot diterima ${rawInfo}`)
          recordDebugEvent('RAW', rawInfo)
        } else if (a.from && a.from.endsWith('@g.us')) {
          const gName = groupCache.get(a.from)?.subject || ''
          if (/docto/i.test(gName)) {
            const nonTargetInfo = `group="${gName}" (${a.from}) id=${a.id} active=${botConfig.clinicalGroupId}`
            console.log(`ℹ️ [RAW-NON-TARGET] Stanza masuk ke grup "${gName}" (${a.from}) id=${a.id}; target aktif=${botConfig.clinicalGroupId}`)
            recordDebugEvent('RAW-NON-TARGET', nonTargetInfo)
          }
        }
      })
    } catch {}

    // Listener Retry / Decryption Update (saat Baileys berhasil membuka enkripsi setelah retry)
    currentSock.ev.on('messages.update', async (updates) => {
      if (sock !== currentSock || !botState.active) return
      const resolved = []
      for (const u of updates || []) {
        if (u?.key?.remoteJid === botConfig.clinicalGroupId && u?.update?.message) {
          resolved.push({ key: u.key, message: u.update.message, messageTimestamp: u.update.messageTimestamp || Math.floor(Date.now() / 1000) })
        }
      }
      if (resolved.length > 0) {
        await enqueueGroupMessages(resolved, { source: 'update', notifyPush: true })
      }
    })

    // Listener History Sync (RECENT / INITIAL_BOOTSTRAP / ON_DEMAND dari fetchMessageHistory)
    currentSock.ev.on('messaging-history.set', async ({ messages, isLatest, syncType }) => {
      if (sock !== currentSock || !botState.active || !botConfig.clinicalGroupId) return
      const totalMsgs = Array.isArray(messages) ? messages.length : 0
      const groupMsgs = (messages || []).filter((m) => m?.key?.remoteJid === botConfig.clinicalGroupId)
      console.log(`📚 [HISTORY] syncType=${syncType ?? 'unknown'} total=${totalMsgs} doctobot=${groupMsgs.length} isLatest=${isLatest}`)
      recordDebugEvent('HISTORY', `syncType=${syncType ?? 'unknown'} total=${totalMsgs} doctobot=${groupMsgs.length} isLatest=${isLatest}`)
      if (groupMsgs.length === 0) return
      await enqueueGroupMessages(groupMsgs, { source: 'history', notifyPush: false })
    })
  } catch (err) {
    isConnecting = false
    console.error('Gagal inisialisasi Baileys:', err)
    consecutiveFailures += 1
    const delayMs = Math.min(60000, 3000 * Math.pow(2, Math.min(consecutiveFailures - 1, 4)))
    if (botState.active) {
      reconnectTimer = setTimeout(() => initBaileys({ forceVersionRefresh: true }), delayMs)
    }
  }
}

function hasRegisteredSessionCreds() {
  try {
    const credsPath = path.join(AUTH_DIR, 'creds.json')
    if (!fs.existsSync(credsPath)) return false
    const c = JSON.parse(fs.readFileSync(credsPath, 'utf-8'))
    return Boolean(c?.registered && c?.me?.id)
  } catch {
    return false
  }
}

function isClearlyUnregisteredSession() {
  try {
    const credsPath = path.join(AUTH_DIR, 'creds.json')
    if (!fs.existsSync(credsPath)) return true
    const c = JSON.parse(fs.readFileSync(credsPath, 'utf-8'))
    return !c?.registered && !c?.me?.id
  } catch {
    return false
  }
}

let activePairingPromise = null

async function requestPairingCodeFlow(rawPhone) {
  let phone = String(rawPhone || '').replace(/[^0-9]/g, '')
  if (phone.startsWith('0')) phone = '62' + phone.substring(1)

  if (!phone || phone.length < 10) {
    return { ok: false, status: 400, error: 'Nomor telepon tidak valid (minimal 10 digit).' }
  }

  if (botState.connected) {
    return { ok: false, status: 400, error: 'WhatsApp sudah terhubung.' }
  }

  if (activePairingPromise) {
    return activePairingPromise
  }

  activePairingPromise = (async () => {
    botState.active = true
    botState.error = null
    botState.pairingCode = null

    if (reconnectTimer) {
      clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
    if (sock) {
      try { sock.ev.removeAllListeners() } catch {}
      try { sock.end(undefined) } catch {}
      sock = null
    }
    isConnecting = false
    botState.qrDataUrl = null
    botState.phone = null
    botState.name = null
    fs.rmSync(AUTH_DIR, { recursive: true, force: true })
    fs.mkdirSync(AUTH_DIR, { recursive: true })
    broadcastState(true)

    initBaileys({ forceVersionRefresh: true })
    const ready = await waitForPairingReady(15000)
    if (!ready || !sock) {
      return { ok: false, status: 503, error: 'Koneksi ke server WhatsApp belum siap. Coba lagi sebentar.' }
    }
    await new Promise((r) => setTimeout(r, 900))
    if (!sock || botState.connected) {
      return { ok: false, status: botState.connected ? 400 : 503, error: botState.connected ? 'WhatsApp sudah terhubung.' : 'Socket WhatsApp tertutup sebelum pairing siap.' }
    }

    const activeSock = sock
    let iqError = null
    const onIqError = (node) => {
      if (node?.attrs?.type === 'error') {
        const errNode = (Array.isArray(node.content) ? node.content : []).find((c) => c?.tag === 'error')
        const code = errNode?.attrs?.code || node?.attrs?.code || ''
        const text = errNode?.attrs?.text || ''
        if (code || text) {
          iqError = { code, text }
          console.warn(`⚠️ Respon error IQ pairing WhatsApp: code=${code} text=${text}`)
        }
      }
    }
    try { activeSock.ws?.on('CB:iq', onIqError) } catch {}

    const code = await activeSock.requestPairingCode(phone)
    await new Promise((r) => setTimeout(r, 1200))
    try { activeSock.ws?.off?.('CB:iq', onIqError) } catch {}

    if (iqError && String(iqError.code) === '429') {
      const msg = 'WhatsApp membatasi permintaan kode pairing sementara (429). Tunggu beberapa menit atau tautkan lewat QR Code.'
      botState.error = msg
      botState.pairingCode = null
      broadcastState(true)
      return { ok: false, status: 429, error: msg }
    }

    botState.pairingCode = code
    broadcastState(true)
    console.log(`\n🔑 KODE PAIRING WHATSAPP: ${code} (Untuk nomor: ${phone})`)
    return { ok: true, status: 200, pairingCode: code }
  })()

  try {
    return await activePairingPromise
  } finally {
    activePairingPromise = null
  }
}

async function resetWhatsappSession({ reconnect = true } = {}) {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer)
    reconnectTimer = null
  }
  isConnecting = false
  if (sock) {
    try { sock.logout().catch(() => {}) } catch {}
    try { sock.ev.removeAllListeners() } catch {}
    try { sock.end(undefined) } catch {}
    sock = null
  }
  fs.rmSync(AUTH_DIR, { recursive: true, force: true })
  fs.mkdirSync(AUTH_DIR, { recursive: true })
  botState.connected = false
  botState.qrDataUrl = null
  botState.pairingCode = null
  botState.phone = null
  botState.name = null
  botState.error = null
  consecutiveFailures = 0
  broadcastState(true)

  if (reconnect && botState.active) {
    reconnectTimer = setTimeout(() => initBaileys({ forceVersionRefresh: true }), 1000)
  }
}

const USER_UID = 'fOGcJmF0vGR5EKzlN2l9ZR7WPZu1'

async function getAccessToken() {
  // 1. Coba ambil dari GCP Compute Metadata Server (jika jalan di GCP VM Always-Free / Cloud Run)
  try {
    const res = await fetch(
      'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
      {
        headers: { 'Metadata-Flavor': 'Google' },
        signal: AbortSignal.timeout(1500),
      }
    )
    if (res.ok) {
      const data = await res.json()
      if (data.access_token) return data.access_token
    }
  } catch {}

  // 2. Fallback: Ambil dari config firebase-tools lokal (laptop developer)
  try {
    const os = await import('os')
    const cfgPath = path.join(os.homedir(), '.config', 'configstore', 'firebase-tools.json')
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'))
      const tokens = cfg.tokens || {}
      let accessToken = tokens.access_token
      if (tokens.expires_at && tokens.expires_at < Date.now() + 60000 && tokens.refresh_token) {
        const refreshRes = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: '563584335869-fgrhgmd47bqnekij5i8b5pr03ho85qd6.apps.googleusercontent.com',
            grant_type: 'refresh_token',
            refresh_token: tokens.refresh_token,
          }),
        })
        const refreshData = await refreshRes.json()
        if (refreshData.access_token) {
          accessToken = refreshData.access_token
          tokens.access_token = accessToken
          tokens.expires_at = Date.now() + (refreshData.expires_in || 3600) * 1000
          fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2), 'utf8')
        }
      }
      return accessToken
    }
  } catch {}

  return null
}

async function syncInboxToFirestore(inboxList) {
  try {
    const accessToken = await getAccessToken()
    if (!accessToken) return

    function toFirestoreValue(val) {
      if (val === null || val === undefined) return { nullValue: null }
      if (typeof val === 'string') return { stringValue: val }
      if (typeof val === 'boolean') return { booleanValue: val }
      if (typeof val === 'number') {
        if (Number.isInteger(val)) return { integerValue: String(val) }
        return { doubleValue: val }
      }
      if (Array.isArray(val)) {
        return { arrayValue: { values: val.map(toFirestoreValue) } }
      }
      if (typeof val === 'object') {
        const fields = {}
        for (const [k, v] of Object.entries(val)) {
          if (v !== undefined) fields[k] = toFirestoreValue(v)
        }
        return { mapValue: { fields } }
      }
      return { stringValue: String(val) }
    }

    // Ambil maksimal 20 item pending agar identik 1:1 dengan /public/wa-inbox.json
    let pendingItems = inboxList
      .filter((i) => i.status === 'pending')
      .slice(0, 20)
      .map((it) => structuredClone(it))

    function buildPayload(items) {
      return {
        fields: {
          items: {
            arrayValue: {
              values: items.map(toFirestoreValue),
            },
          },
          updatedAt: {
            integerValue: String(Date.now()),
          },
        },
      }
    }

    // Jaminan Lampiran Anti-Rusak & Batas Dokumen Firestore 1MB:
    // Kompres dataUrl preview bila belum ada atau masih > 45KB (media full-HD tetap tersedia via a.url)
    for (const it of pendingItems) {
      if (it.attachments) {
        for (const a of it.attachments) {
          if (!a.dataUrl && a.url) {
            try {
              const fName = path.basename(a.url)
              const localPath = path.join(PUBLIC_DIR, 'media', fName)
              if (fs.existsSync(localPath)) {
                const fBuf = fs.readFileSync(localPath)
                const comp = await sharp(fBuf)
                  .resize(720, 720, { fit: 'inside', withoutEnlargement: true })
                  .webp({ quality: 58 })
                  .toBuffer()
                a.dataUrl = `data:image/webp;base64,${comp.toString('base64')}`
              }
            } catch {}
          } else if (a.dataUrl && a.dataUrl.length > 45000) {
            try {
              const b64 = a.dataUrl.split(',')[1]
              if (b64) {
                const buf = Buffer.from(b64, 'base64')
                const comp = await sharp(buf)
                  .resize(720, 720, { fit: 'inside', withoutEnlargement: true })
                  .webp({ quality: 58 })
                  .toBuffer()
                a.dataUrl = `data:image/webp;base64,${comp.toString('base64')}`
              }
            } catch {}
          }
        }
      }
    }
    let payload = buildPayload(pendingItems)
    let payloadStr = JSON.stringify(payload)

    // Jika payload > 850KB, JANGAN pangkas item (agar ID item VM & Firestore tetap 100% identik):
    // lepas inline dataUrl mulai dari item paling lama sementara URL media full-HD tetap dipertahankan
    if (payloadStr.length > 850000) {
      for (let i = pendingItems.length - 1; i >= 0 && payloadStr.length > 850000; i--) {
        const atts = pendingItems[i].attachments
        if (!Array.isArray(atts) || atts.length === 0) continue
        let changed = false
        for (const a of atts) {
          if (a.dataUrl) {
            a.dataUrl = ''
            changed = true
          }
        }
        if (changed) {
          payload = buildPayload(pendingItems)
          payloadStr = JSON.stringify(payload)
        }
      }
    }
    while (payloadStr.length > 900000 && pendingItems.length > 1) {
      pendingItems.pop()
      payload = buildPayload(pendingItems)
      payloadStr = JSON.stringify(payload)
    }

    // Tulis ke dokumen terisolasi khusus inbox WhatsApp: doctoid/inbox_{USER_UID} (Jaminan aman < 1MB)
    const firestoreUrl = `https://firestore.googleapis.com/v1/projects/docto-id/databases/(default)/documents/doctoid/inbox_${USER_UID}`

    let res = await fetch(firestoreUrl, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer ' + accessToken,
        'Content-Type': 'application/json',
      },
      body: payloadStr,
    })

    // Fallback darurat jika ukuran masih mendekati limit
    if (!res.ok) {
      console.warn('⚠️ Firestore menolak payload utama, mencoba fallback terkompresi...')
      for (const it of pendingItems) {
        for (const a of it.attachments || []) a.dataUrl = ''
      }
      const fallbackPayload = buildPayload(pendingItems)
      payloadStr = JSON.stringify(fallbackPayload)
      res = await fetch(firestoreUrl, {
        method: 'PATCH',
        headers: {
          Authorization: 'Bearer ' + accessToken,
          'Content-Type': 'application/json',
        },
        body: payloadStr,
      })
    }

    if (res.ok) {
      console.log(`☁️ Konsulan tersinkron ke Cloud Firestore (${pendingItems.length} item, ${Math.round(payloadStr.length / 1024)} KB)`)
    } else {
      const err = await res.json().catch(() => ({}))
      console.warn('Gagal sync ke Cloud Firestore:', err.error?.message || res.statusText)
    }
  } catch (err) {
    console.warn('Gagal sync ke Cloud Firestore:', err.message)
  }
}

let firestoreSyncTimer = null
let isFirestoreSyncing = false
let pendingFirestoreList = null

function syncInboxToFirestoreDebounced(inboxList, delayMs = 600) {
  pendingFirestoreList = inboxList
  if (firestoreSyncTimer) clearTimeout(firestoreSyncTimer)
  firestoreSyncTimer = setTimeout(async () => {
    if (isFirestoreSyncing) {
      syncInboxToFirestoreDebounced(pendingFirestoreList, 300)
      return
    }
    isFirestoreSyncing = true
    try {
      await syncInboxToFirestore(pendingFirestoreList)
    } catch (err) {
      console.warn('Sync firestore debounced error:', err.message)
    } finally {
      isFirestoreSyncing = false
    }
  }, delayMs)
}

function fromFirestoreVal(val) {
  if (!val) return null
  if ('stringValue' in val) return val.stringValue
  if ('integerValue' in val) return Number(val.integerValue)
  if ('doubleValue' in val) return val.doubleValue
  if ('booleanValue' in val) return val.booleanValue
  if ('nullValue' in val) return null
  if ('arrayValue' in val) return (val.arrayValue.values || []).map(fromFirestoreVal)
  if ('mapValue' in val) {
    const res = {}
    for (const [k, v] of Object.entries(val.mapValue.fields || {})) {
      res[k] = fromFirestoreVal(v)
    }
    return res
  }
  return val
}

async function repairCloudNotes() {
  const accessToken = await getAccessToken()
  if (!accessToken) return { error: 'No access token' }

  const firestoreUrl = `https://firestore.googleapis.com/v1/projects/docto-id/databases/(default)/documents/users/${USER_UID}`
  const snapRes = await fetch(firestoreUrl, {
    headers: { Authorization: 'Bearer ' + accessToken },
  })
  if (!snapRes.ok) return { error: 'Failed to fetch user doc: ' + snapRes.statusText }

  const docData = await snapRes.json()
  const rawTables = docData.fields?.tables?.mapValue?.fields
  if (!rawTables) return { error: 'No tables found in user doc' }

  const tables = {}
  for (const [k, v] of Object.entries(rawTables)) {
    tables[k] = fromFirestoreVal(v) || []
  }

  let inboxList = []
  if (fs.existsSync(INBOX_JSON_PATH)) {
    try {
      inboxList = JSON.parse(fs.readFileSync(INBOX_JSON_PATH, 'utf-8'))
    } catch {}
  }

  // Bangun media cache dari memory inboxList dan disk
  const mediaMap = new Map()
  for (const it of inboxList) {
    for (const att of it.attachments || []) {
      if (att.dataUrl && att.dataUrl.startsWith('data:image/')) {
        if (att.name) mediaMap.set(att.name, att.dataUrl)
        if (att.url) mediaMap.set(att.url, att.dataUrl)
      }
    }
  }

  const mediaDir = path.join(PUBLIC_DIR, 'media')
  async function resolveDataUrl(att) {
    if (att.name && mediaMap.has(att.name)) return mediaMap.get(att.name)
    if (att.url && mediaMap.has(att.url)) return mediaMap.get(att.url)

    // Coba baca dari disk server
    const candidateName = att.name || (att.url ? path.basename(att.url) : null)
    if (candidateName) {
      const diskPath = path.join(mediaDir, candidateName)
      if (fs.existsSync(diskPath)) {
        try {
          const buf = fs.readFileSync(diskPath)
          const comp = await sharp(buf)
            .resize(800, 800, { fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 65 })
            .toBuffer()
          const dUrl = `data:image/webp;base64,${comp.toString('base64')}`
          mediaMap.set(candidateName, dUrl)
          return dUrl
        } catch {}
      }
    }
    return null
  }

  let repairedCount = 0

  // 1. Periksa progressNotes
  if (Array.isArray(tables.progressNotes)) {
    for (const note of tables.progressNotes) {
      if (Array.isArray(note.attachments)) {
        for (const att of note.attachments) {
          if (!att.dataUrl || att.dataUrl.length === 0) {
            const found = await resolveDataUrl(att)
            if (found) {
              att.dataUrl = found
              repairedCount++
            }
          }
        }
      }
    }
  }

  // 2. Periksa penunjang
  if (Array.isArray(tables.penunjang)) {
    for (const pen of tables.penunjang) {
      if (Array.isArray(pen.attachments)) {
        for (const att of pen.attachments) {
          if (!att.dataUrl || att.dataUrl.length === 0) {
            const found = await resolveDataUrl(att)
            if (found) {
              att.dataUrl = found
              repairedCount++
            }
          }
        }
      }
    }
  }

  if (repairedCount > 0) {
    console.log(`[CloudRepair] Memperbaiki ${repairedCount} lampiran di Cloud Firestore users/${USER_UID}...`)
    function toFirestoreValue(val) {
      if (val === null || val === undefined) return { nullValue: null }
      if (typeof val === 'string') return { stringValue: val }
      if (typeof val === 'boolean') return { booleanValue: val }
      if (typeof val === 'number') {
        if (Number.isInteger(val)) return { integerValue: String(val) }
        return { doubleValue: val }
      }
      if (Array.isArray(val)) {
        return { arrayValue: { values: val.map(toFirestoreValue) } }
      }
      if (typeof val === 'object') {
        const fields = {}
        for (const [k, v] of Object.entries(val)) {
          if (v !== undefined) fields[k] = toFirestoreValue(v)
        }
        return { mapValue: { fields } }
      }
      return { stringValue: String(val) }
    }

    const payload = {
      fields: {
        tables: toFirestoreValue(tables),
        updatedAt: { integerValue: String(Date.now()) },
      },
    }

    const patchUrl = `https://firestore.googleapis.com/v1/projects/docto-id/databases/(default)/documents/users/${USER_UID}?updateMask.fieldPaths=tables&updateMask.fieldPaths=updatedAt`
    const patchRes = await fetch(patchUrl, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer ' + accessToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })

    if (!patchRes.ok) {
      const errJson = await patchRes.json().catch(() => ({}))
      console.error('[CloudRepair] Gagal patch:', errJson)
      return { error: 'Patch failed: ' + (errJson.error?.message || patchRes.statusText), repairedCount }
    }

    console.log(`[CloudRepair] ✓ Berhasil memperbarui dokumen Firestore! Realtime sync akan memuat gambar di semua perangkat.`)
    return { success: true, repairedCount }
  }

  return { success: true, repairedCount: 0, message: 'Tidak ada lampiran rusak yang perlu diperbaiki' }
}

// ============================================================================
// Firebase Cloud Messaging (FCM) Real-time Push Notification Handler
// ============================================================================
const FCM_TOKENS_PATH = path.join(PUBLIC_DIR, 'wa-fcm-tokens.json')

function getLocalFcmTokens() {
  if (fs.existsSync(FCM_TOKENS_PATH)) {
    try {
      return JSON.parse(fs.readFileSync(FCM_TOKENS_PATH, 'utf-8'))
    } catch {}
  }
  return []
}

function saveLocalFcmTokens(tokens) {
  try {
    fs.writeFileSync(FCM_TOKENS_PATH, JSON.stringify(tokens, null, 2), 'utf-8')
  } catch {}
}

async function getAllFcmTokens(accessToken) {
  const tokenSet = new Set(getLocalFcmTokens())
  try {
    const firestoreUrl = `https://firestore.googleapis.com/v1/projects/docto-id/databases/(default)/documents/doctoid/fcm_tokens`
    const res = await fetch(firestoreUrl, accessToken ? { headers: { Authorization: 'Bearer ' + accessToken } } : undefined)
    if (res.ok) {
      const data = await res.json()
      const vals = data.fields?.tokens?.arrayValue?.values || []
      for (const v of vals) {
        if (v.stringValue) tokenSet.add(v.stringValue)
      }
    }
  } catch {}
  return Array.from(tokenSet)
}

async function sendFcmPushNotification(item) {
  try {
    const accessToken = await getAccessToken()
    if (!accessToken) {
      console.warn('⚠️ FCM: Akses token tidak tersedia, lewati push notification.')
      return
    }

    const tokens = await getAllFcmTokens(accessToken)
    if (!tokens || tokens.length === 0) {
      console.log('ℹ️ FCM: Belum ada device token yang terdaftar.')
      return
    }

    const titlePrefix = item.parsed_data?.title ? `${item.parsed_data.title} ` : ''
    const patientName = item.parsed_data?.nama_depan
      ? `${titlePrefix}${item.parsed_data.nama_depan}`.trim()
      : item.sender_name || 'Konsul Pasien Baru'
    const rawAge = item.parsed_data?.usia || ''
    const formattedAge = rawAge ? ` (${rawAge.replace(/\s*tahun/i, ' th').trim()})` : ''
    const title = `${patientName}${formattedAge}`.trim()
    const snippet = item.raw_text
      ? item.raw_text.replace(/\n+/g, ' ').slice(0, 140)
      : 'Pesan konsulan baru masuk dari WhatsApp.'

    console.log(`📡 Menembakkan FCM Real-time Push ke ${tokens.length} perangkat HP dokter...`)

    const validTokens = []
    for (const token of tokens) {
      try {
        const payload = {
          message: {
            token: token,
            notification: {
              title: title,
              body: snippet,
            },
            data: {
              inboxId: String(item.id || Date.now()),
              action: 'open_wa_inbox',
              title: title,
              body: snippet,
            },
            android: {
              priority: 'HIGH',
              ttl: '300s',
              notification: {
                tag: 'wa_inbox_' + (item.id || 'active'),
                icon: 'ic_stat_doctoid',
                color: '#0D9488',
                channel_id: 'wa_inbox_channel',
                sound: 'default',
                default_vibrate_timings: true,
                default_sound: true,
                notification_priority: 'PRIORITY_MAX',
                visibility: 'PUBLIC',
              },
            },
          },
        }

        const res = await fetch('https://fcm.googleapis.com/v1/projects/docto-id/messages:send', {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + accessToken,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        })

        if (res.ok) {
          const resData = await res.json()
          console.log(`✓ FCM sukses terkirim ke HP:`, resData.name)
          validTokens.push(token)
        } else {
          const errData = await res.json().catch(() => ({}))
          console.warn(`⚠️ FCM gagal ke token ${token.slice(0, 12)}...:`, errData.error?.message || res.statusText)
          if (errData.error?.status !== 'NOT_FOUND' && errData.error?.details?.[0]?.errorCode !== 'UNREGISTERED' && errData.error?.details?.[0]?.errorCode !== 'INVALID_ARGUMENT') {
            validTokens.push(token)
          }
        }
      } catch (tokenErr) {
        console.warn('⚠️ FCM network error:', tokenErr.message)
        validTokens.push(token)
      }
    }

    saveLocalFcmTokens(validTokens)
  } catch (err) {
    console.warn('⚠️ sendFcmPushNotification gagal:', err.message)
  }
}

const notifiedFcmInboxIds = new Set()
const pendingFcmTimers = new Map()

function markFcmInboxNotified(key) {
  if (!key) return
  notifiedFcmInboxIds.add(key)
  if (notifiedFcmInboxIds.size > 500) {
    const first = notifiedFcmInboxIds.values().next().value
    if (first) notifiedFcmInboxIds.delete(first)
  }
}

function scheduleFcmNotificationOncePerPatient(item, delayMs = 1500) {
  const key = String(item?.id || '')
  if (!key || item?.fcm_notified || notifiedFcmInboxIds.has(key)) return

  const existing = pendingFcmTimers.get(key)
  if (existing) {
    // Perbarui data pasien/snippet dalam jendela 1.5 detik pertama tanpa mereset timer atau menambah bunyi
    existing.item = item
    return
  }

  const entry = { item, timer: null }
  entry.timer = setTimeout(() => {
    pendingFcmTimers.delete(key)
    const latest = entry.item
    latest.fcm_notified = true
    markFcmInboxNotified(key)
    sendFcmPushNotification(latest)
  }, delayMs)
  pendingFcmTimers.set(key, entry)
}

async function mutateInboxItems({ dismissId = '', clearAll = false } = {}) {
  let inboxList = []
  if (fs.existsSync(INBOX_JSON_PATH)) {
    try {
      inboxList = JSON.parse(fs.readFileSync(INBOX_JSON_PATH, 'utf-8'))
    } catch {}
  }

  if (clearAll) {
    for (const it of inboxList) {
      for (const idItem of it.wa_msg_ids || []) markMsgIdProcessed(idItem)
      if (it.wa_msg_id) markMsgIdProcessed(it.wa_msg_id)
    }
    saveProcessedIds()
    inboxList = []
    botConfig.clearedAtMs = Date.now()
    saveBotConfig()
  } else if (dismissId) {
    const removedItems = inboxList.filter(
      (it) => String(it.id) === String(dismissId) || it.created_at === String(dismissId)
    )
    for (const it of removedItems) {
      for (const idItem of it.wa_msg_ids || []) markMsgIdProcessed(idItem)
      if (it.wa_msg_id) markMsgIdProcessed(it.wa_msg_id)
    }
    if (removedItems.length > 0) saveProcessedIds()
    inboxList = inboxList.filter(
      (it) => String(it.id) !== String(dismissId) && it.created_at !== String(dismissId)
    )
  }

  fs.writeFileSync(INBOX_JSON_PATH, JSON.stringify(inboxList, null, 2), 'utf-8')
  const distInbox = path.join(ROOT_DIR, 'dist', 'wa-inbox.json')
  try {
    if (fs.existsSync(path.dirname(distInbox))) {
      fs.writeFileSync(distInbox, JSON.stringify(inboxList, null, 2), 'utf-8')
    }
  } catch {}

  try {
    await syncInboxToFirestore(inboxList)
  } catch {}

  return inboxList.length
}

// HTTP API Server (Port 3001)
const ALLOWED_CORS_ORIGINS = new Set([
  'https://docto-id.web.app',
  'https://docto-id.firebaseapp.com',
  'capacitor://localhost',
  'http://localhost',
  'https://localhost',
])

function resolveCorsOrigin(originHeader) {
  if (!originHeader) return 'https://docto-id.web.app'
  if (ALLOWED_CORS_ORIGINS.has(originHeader)) return originHeader
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(originHeader)) return originHeader
  return ''
}

const apiRateMap = new Map()
function checkApiRateLimit(req) {
  const ip = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress || 'unknown'
  const now = Date.now()
  const entry = apiRateMap.get(ip)
  if (!entry || now - entry.start > 60000) {
    apiRateMap.set(ip, { start: now, count: 1 })
    if (apiRateMap.size > 500) apiRateMap.clear()
    return true
  }
  entry.count += 1
  return entry.count <= 120
}

function isApiAuthorized(req) {
  const requiredKey = process.env.WA_BOT_API_KEY
  if (!requiredKey) return true
  const authHeader = req.headers['authorization'] || ''
  const keyHeader = req.headers['x-doctoid-key'] || ''
  return authHeader === `Bearer ${requiredKey}` || keyHeader === requiredKey
}

const server = http.createServer(async (req, res) => {
  // CORS Headers (Allowlist Origin)
  const corsOrigin = resolveCorsOrigin(req.headers.origin)
  if (corsOrigin) {
    res.setHeader('Access-Control-Allow-Origin', corsOrigin)
    res.setHeader('Vary', 'Origin')
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Doctoid-Key')

  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  const url = new URL(req.url, `http://${req.headers.host}`)

  if (url.pathname.startsWith('/api/')) {
    if (!checkApiRateLimit(req)) {
      res.writeHead(429, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'Terlalu banyak permintaan. Coba lagi sebentar.' }))
      return
    }
    if (!isApiAuthorized(req)) {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'Unauthorized' }))
      return
    }
  }

  // GET/HEAD /media/:file (Streaming video & berkas foto/media klinis)
  if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname.startsWith('/media/')) {
    const fileName = path.basename(url.pathname)
    const filePath = path.join(PUBLIC_DIR, 'media', fileName)

    if (!fs.existsSync(filePath)) {
      // Rekonstruksi otomatis jika berkas belum ada di disk tapi tersimpan di inbox dataUrl
      let curInbox = []
      if (fs.existsSync(INBOX_JSON_PATH)) {
        try { curInbox = JSON.parse(fs.readFileSync(INBOX_JSON_PATH, 'utf-8')) } catch {}
      }
      const matchedAtt = curInbox.flatMap((it) => it.attachments || []).find((a) => {
        return (a.url && a.url.endsWith(fileName)) || a.name === fileName || (a.id && fileName.includes(a.id))
      })
      if (matchedAtt && matchedAtt.dataUrl && matchedAtt.dataUrl.includes('base64,')) {
        try {
          const b64 = matchedAtt.dataUrl.split('base64,')[1]
          if (!fs.existsSync(path.dirname(filePath))) fs.mkdirSync(path.dirname(filePath), { recursive: true })
          fs.writeFileSync(filePath, Buffer.from(b64, 'base64'))
          console.log(`✓ Berhasil merekonstruksi media file dari cache dataUrl: ${fileName}`)
        } catch (e) {
          console.warn('Gagal rekonstruksi media:', e.message)
        }
      }
    }

    if (fs.existsSync(filePath)) {
      const stat = fs.statSync(filePath)
      const ext = path.extname(fileName).toLowerCase()
      const mimeTypes = {
        '.webp': 'image/webp',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.png': 'image/png',
        '.mp4': 'video/mp4',
        '.webm': 'video/webm',
        '.opus': 'audio/ogg',
        '.ogg': 'audio/ogg',
        '.pdf': 'application/pdf',
      }
      const contentType = mimeTypes[ext] || 'text/plain; charset=x-user-defined'

      const commonHeaders = {
        'Content-Length': stat.size,
        'Content-Type': contentType,
        'Accept-Ranges': 'none',
        'Content-Disposition': 'inline',
        'X-Content-Type-Options': 'nosniff',
        ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        'Cache-Control': 'public, max-age=86400',
      }

      if (req.method === 'HEAD') {
        res.writeHead(200, commonHeaders)
        res.end()
        return
      }

      res.writeHead(200, commonHeaders)
      fs.createReadStream(filePath).pipe(res)
      return
    }
    res.writeHead(404, { ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}), 'Content-Type': 'text/plain' })
    res.end('Media Not Found')
    return
  }

  // GET /api/repair-cloud-notes
  if (req.method === 'GET' && url.pathname === '/api/repair-cloud-notes') {
    try {
      const result = await repairCloudNotes()
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(result))
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: err.message }))
    }
    return
  }

  // GET /api/status
  if (req.method === 'GET' && url.pathname === '/api/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(botState))
    return
  }

  // GET /api/debug (Diagnostik metadata-only untuk melacak masuknya pesan & dekripsi)
  if (req.method === 'GET' && url.pathname === '/api/debug') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      uptimeSec: Math.round(process.uptime()),
      active: botState.active,
      connected: botState.connected,
      wsIsOpen: Boolean(sock?.ws?.isOpen),
      lastDisconnect: lastDisconnectInfo,
      clinicalGroupId: botConfig.clinicalGroupId,
      lastGroupMsgTsMs: botConfig.lastGroupMsgTsMs || 0,
      clearedAtMs: botConfig.clearedAtMs || 0,
      processedIdsCount: processedMsgIdSet.size,
      ...debugStats,
      events: debugEvents,
    }))
    return
  }

  // GET /api/inbox
  if (req.method === 'GET' && url.pathname === '/api/inbox') {
    let inboxList = []
    if (fs.existsSync(INBOX_JSON_PATH)) {
      try {
        inboxList = JSON.parse(fs.readFileSync(INBOX_JSON_PATH, 'utf-8'))
      } catch {}
    }
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(inboxList))
    return
  }

  // POST /api/inbox/set (Perbarui seluruh antrean inbox)
  if (req.method === 'POST' && url.pathname === '/api/inbox/set') {
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', async () => {
      try {
        const { items } = JSON.parse(body || '{}')
        if (Array.isArray(items)) {
          fs.writeFileSync(INBOX_JSON_PATH, JSON.stringify(items, null, 2), 'utf-8')
          const distInbox = path.join(ROOT_DIR, 'dist', 'wa-inbox.json')
          try {
            if (fs.existsSync(path.dirname(distInbox))) {
              fs.writeFileSync(distInbox, JSON.stringify(items, null, 2), 'utf-8')
            }
          } catch {}
          await syncInboxToFirestore(items)
        }
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ success: true, count: items?.length || 0 }))
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: err.message }))
      }
    })
    return
  }

  // POST /api/inbox/dismiss (Abaikan item spesifik atau semua)
  if (req.method === 'POST' && (url.pathname === '/api/inbox/dismiss' || url.pathname === '/api/inbox/clear')) {
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', async () => {
      try {
        const { id, all } = JSON.parse(body || '{}')
        const count = await mutateInboxItems({
          dismissId: id || '',
          clearAll: Boolean(all || url.pathname === '/api/inbox/clear'),
        })
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ success: true, count }))
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: err.message }))
      }
    })
    return
  }

  // POST /api/register-fcm-token (Pendaftaran Device Push Token dari APK Dokter)
  if (req.method === 'POST' && url.pathname === '/api/register-fcm-token') {
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', () => {
      try {
        const { token } = JSON.parse(body || '{}')
        if (token && typeof token === 'string') {
          const currentTokens = new Set(getLocalFcmTokens())
          currentTokens.add(token)
          saveLocalFcmTokens(Array.from(currentTokens))
          console.log(`📱 FCM Device Token terdaftar di gateway: ${token.slice(0, 16)}... (Total: ${currentTokens.size})`)
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ success: true, count: currentTokens.size }))
          return
        }
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: 'Token is required' }))
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: e.message }))
      }
    })
    return
  }

  // POST /api/test-push (Trigger uji coba Push Notification ke seluruh perangkat)
  if (req.method === 'POST' && url.pathname === '/api/test-push') {
    const dummyItem = {
      id: Date.now(),
      sender_name: 'Tes Dokter Jaga',
      raw_text: 'Tes notifikasi darurat konsul real-time Docto.id',
      parsed_data: { nama_depan: 'Pasien Uji Coba', usia: '35 th' },
    }
    await sendFcmPushNotification(dummyItem)
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ success: true, message: 'Push notification triggered' }))
    return
  }

  // POST /api/toggle
  if (req.method === 'POST' && url.pathname === '/api/toggle') {
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', async () => {
      try {
        const payload = JSON.parse(body || '{}')
        const newActive = typeof payload.active === 'boolean' ? payload.active : !botState.active

        botState.active = newActive
        console.log(`\n🎛️ Pengguna mengubah status bot menjadi: ${newActive ? 'AKTIF (ON)' : 'NONAKTIF (OFF)'}`)

        if (!newActive) {
          if (reconnectTimer) {
            clearTimeout(reconnectTimer)
            reconnectTimer = null
          }
          isConnecting = false
          if (sock) {
            try { sock.ev.removeAllListeners() } catch {}
            try { sock.end(undefined) } catch {}
            sock = null
          }
          botState.connected = false
          botState.qrDataUrl = null
          botState.pairingCode = null
          broadcastState(true)
        } else {
          consecutiveFailures = 0
          botState.error = null
          broadcastState(true)
          initBaileys({ forceVersionRefresh: true })
        }

        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ success: true, botState }))
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: err.message }))
      }
    })
    return
  }

  // POST /api/disconnect
  if (req.method === 'POST' && url.pathname === '/api/disconnect') {
    console.log('\n🔌 Memutuskan sesi WhatsApp Web & menghapus kredensial...')
    try {
      await resetWhatsappSession({ reconnect: botState.active })
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ success: true, message: 'Berhasil diputuskan' }))
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: err.message }))
    }
    return
  }

  // POST /api/pair-code (Tautkan via Nomor HP & Kode 8 Digit - Tanpa Scan QR)
  if (req.method === 'POST' && url.pathname === '/api/pair-code') {
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', async () => {
      try {
        const payload = JSON.parse(body || '{}')
        const result = await requestPairingCodeFlow(payload.phone)
        if (!result.ok) {
          res.writeHead(result.status || 400, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ error: result.error }))
          return
        }
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ success: true, pairingCode: result.pairingCode }))
      } catch (err) {
        console.error('Gagal meminta kode pairing:', err.message)
        res.writeHead(500, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: err.message }))
      }
    })
    return
  }

  // GET /api/groups (Daftar semua grup yang diikuti dokter)
  if (req.method === 'GET' && url.pathname === '/api/groups') {
    try {
      if (!sock || !botState.connected) {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ groups: [], clinicalGroupId: botConfig.clinicalGroupId }))
        return
      }
      const allGroups = await sock.groupFetchAllParticipating()
      const list = Object.entries(allGroups).map(([id, meta]) => ({
        id,
        name: meta.subject,
        isClinical: id === botConfig.clinicalGroupId,
        participantsCount: meta.participants?.length || 0,
      }))
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ groups: list, clinicalGroupId: botConfig.clinicalGroupId }))
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: e.message }))
    }
    return
  }

  // POST /api/sync-group-branding (Terapkan ulang Logo & Deskripsi Resmi ke grup aktif)
  if (req.method === 'POST' && url.pathname === '/api/sync-group-branding') {
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', async () => {
      try {
        if (!sock || !botState.connected || !botConfig.clinicalGroupId) {
          res.writeHead(400, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ error: 'WhatsApp belum terhubung atau belum ada grup klinis terdaftar.' }))
          return
        }
        let customBuffer = null
        if (body) {
          try {
            const parsed = JSON.parse(body)
            if (parsed.iconBase64) {
              customBuffer = Buffer.from(parsed.iconBase64, 'base64')
            }
          } catch {}
        }
        await setupDoctoGroupBranding(botConfig.clinicalGroupId, '', customBuffer, true)
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ success: true, message: 'Logo dan deskripsi grup berhasil diperbarui.' }))
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: err.message }))
      }
    })
    return
  }

  // POST /api/set-clinical-group (Kunci grup tertentu sebagai saluran konsulan)
  if (req.method === 'POST' && url.pathname === '/api/set-clinical-group') {
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', async () => {
      try {
        const { groupId } = JSON.parse(body || '{}')
        if (!groupId) {
          res.writeHead(400, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ error: 'groupId diperlukan.' }))
          return
        }
        botConfig.clinicalGroupId = groupId
        saveBotConfig()
        botState.clinicalGroupId = groupId
        broadcastState()
        await setupDoctoGroupBranding(groupId, '')
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ success: true, clinicalGroupId: groupId }))
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: err.message }))
      }
    })
    return
  }

  // POST /api/create-group (Buat grup Doctobot baru otomatis via tombol antarmuka)
  if (req.method === 'POST' && url.pathname === '/api/create-group') {
    if (!sock || !botState.connected) {
      res.writeHead(400, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'WhatsApp belum terhubung.' }))
      return
    }

    try {
      const myCleanJid = sock.user?.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : ''
      const participants = myCleanJid ? [myCleanJid] : []
      const newGroup = await sock.groupCreate(CLINICAL_GROUP_NAME, participants)

      botConfig.clinicalGroupId = newGroup.id
      botConfig.clinicalGroupName = CLINICAL_GROUP_NAME
      saveBotConfig()
      botState.clinicalGroupId = newGroup.id
      botState.clinicalGroupName = CLINICAL_GROUP_NAME
      broadcastState()

      // Terapkan logo & deskripsi resmi langsung
      await setupDoctoGroupBranding(newGroup.id, CLINICAL_GROUP_NAME)

      await sock.sendMessage(newGroup.id, {
        text: `🩺 *Grup Konsul Medis Doctobot by Docto.id Aktif!*\n\nSelamat datang dokter! Teruskan (forward) pesan konsulan pasien, foto penunjang/lab/EKG, atau video ke grup ini.\n\nSemua pesan di grup ini akan otomatis disaring dan disinkronkan ke rekam medis aplikasi Docto.id.`,
      })

      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ success: true, groupId: newGroup.id, name: CLINICAL_GROUP_NAME }))
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: err.message }))
    }
    return
  }

  // POST /api/whitelist
  if (req.method === 'POST' && url.pathname === '/api/whitelist') {
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', () => {
      try {
        const payload = JSON.parse(body || '{}')
        botState.whitelist = payload.whitelist || ''
        broadcastState()
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ success: true, whitelist: botState.whitelist }))
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: err.message }))
      }
    })
    return
  }

  // POST /api/sync-history (Tarik manual riwayat grup Doctobot yang terlewat)
  if (req.method === 'POST' && url.pathname === '/api/sync-history') {
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', async () => {
      try {
        const payload = JSON.parse(body || '{}')
        const count = Math.min(100, Math.max(10, Number(payload.count) || 50))
        const force = payload.force !== false
        const result = await triggerHistoryBackfill({ count, reason: 'manual-api', force })
        res.writeHead(result.ok ? 200 : 400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(result))
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: err.message }))
      }
    })
    return
  }

  // GET / atau /connect — Halaman fallback ringkas dari HP untuk menyambungkan ulang Doctobot
  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/connect')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(`<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Doctobot Gateway - Hubungkan WhatsApp</title>
  <style>
    body{font-family:Inter,-apple-system,sans-serif;background:#F8FAFC;color:#0F172A;margin:0;padding:20px;font-size:16px}
    .wrap{max-width:440px;margin:0 auto;display:flex;flex-direction:column;gap:16px}
    .card{background:#fff;border:1px solid #E2E8F0;border-radius:16px;padding:20px;box-shadow:0 2px 8px rgba(15,23,42,.06)}
    h1{margin:0 0 6px;font-size:21px;font-weight:800;color:#1D4ED8}
    p{margin:0 0 12px;color:#475569;line-height:1.5;font-size:16px}
    .status{padding:12px 14px;border-radius:12px;font-weight:700;margin-bottom:12px}
    .ok{background:#ECFDF5;color:#065F46;border:1px solid #A7F3D0}
    .warn{background:#FFFBEB;color:#92400E;border:1px solid #FDE68A}
    input{width:100%;box-sizing:border-box;padding:12px 14px;border-radius:12px;border:1px solid #CBD5E1;font-size:16px;font-weight:700;margin-bottom:10px}
    button{width:100%;min-height:44px;padding:12px 16px;border:0;border-radius:12px;background:#2563EB;color:#fff;font-size:16px;font-weight:700;cursor:pointer}
    button.sec{background:#F1F5F9;color:#0F172A;margin-top:8px}
    .code{font-family:monospace;font-size:28px;letter-spacing:4px;font-weight:900;text-align:center;padding:14px;background:#ECFDF5;border:2px solid #6EE7B7;border-radius:12px;color:#047857;margin:12px 0}
    ol{padding-left:20px;margin:8px 0 0;color:#334155;line-height:1.6}
    img{max-width:240px;display:block;margin:12px auto;border-radius:12px;border:1px solid #E2E8F0}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h1>Doctobot Gateway</h1>
      <p>Sambungkan ulang WhatsApp dari HP tanpa perangkat kedua.</p>
      <div id="status" class="status warn">Memuat status...</div>
      <div id="pairBox" style="display:none">
        <input id="phone" type="tel" placeholder="Nomor WA Anda, mis. 085649911015" />
        <button id="btnCode" onclick="reqCode()">Minta Kode 8 Digit</button>
        <div id="codeOut" style="display:none">
          <div id="codeText" class="code"></div>
          <button class="sec" onclick="copyCode()">Salin Kode</button>
          <ol>
            <li>Buka WhatsApp di HP ini, masuk ke <b>Perangkat Tertaut</b>.</li>
            <li>Ketuk <b>Tautkan Perangkat</b>.</li>
            <li>Pilih <b>Tautkan dengan nomor telepon saja</b> di bagian bawah.</li>
            <li>Tempel kode 8 digit di atas.</li>
          </ol>
        </div>
        <div id="qrWrap" style="display:none;margin-top:14px;text-align:center">
          <p style="font-size:14px;margin-bottom:6px">Atau pindai QR dari HP lain:</p>
          <img id="qrImg" alt="QR WhatsApp" />
        </div>
      </div>
      <div id="connBox" style="display:none">
        <button id="btnSyncHist" onclick="syncHistory()">Tarik Riwayat Grup (50 Pesan Terakhir)</button>
        <div id="histMsg" style="font-size:15px;color:#475569;margin-top:8px"></div>
        <button class="sec" onclick="disconnectBot()">Putuskan Tautan WhatsApp</button>
      </div>
    </div>
  </div>
  <script>
    let lastCode = '';
    async function refresh() {
      try {
        const r = await fetch('/api/status?t=' + Date.now());
        const d = await r.json();
        const st = document.getElementById('status');
        const pairBox = document.getElementById('pairBox');
        const connBox = document.getElementById('connBox');
        if (d.connected) {
          st.className = 'status ok';
          st.textContent = 'Terhubung: ' + (d.name || 'Dokter') + ' (' + (d.phone || '') + ')';
          pairBox.style.display = 'none';
          connBox.style.display = 'block';
        } else {
          st.className = 'status warn';
          st.textContent = d.error || 'Menunggu tautan WhatsApp';
          pairBox.style.display = 'block';
          connBox.style.display = 'none';
          if (d.pairingCode) {
            lastCode = d.pairingCode;
            document.getElementById('codeText').textContent = d.pairingCode;
            document.getElementById('codeOut').style.display = 'block';
          }
          if (d.qrDataUrl) {
            document.getElementById('qrImg').src = d.qrDataUrl;
            document.getElementById('qrWrap').style.display = 'block';
          } else {
            document.getElementById('qrWrap').style.display = 'none';
          }
        }
      } catch {}
    }
    async function reqCode() {
      const btn = document.getElementById('btnCode');
      const phone = document.getElementById('phone').value.trim();
      if (!phone) return alert('Masukkan nomor WhatsApp terlebih dahulu.');
      btn.disabled = true; btn.textContent = 'Meminta kode...';
      try {
        const r = await fetch('/api/pair-code', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ phone }) });
        const d = await r.json();
        if (!r.ok) alert(d.error || 'Gagal meminta kode');
        await refresh();
      } catch (e) { alert('Gagal menghubungi server'); }
      finally { btn.disabled = false; btn.textContent = 'Minta Kode 8 Digit'; }
    }
    function copyCode() {
      if (!lastCode) return;
      navigator.clipboard?.writeText(lastCode);
    }
    async function syncHistory() {
      const btn = document.getElementById('btnSyncHist');
      const msg = document.getElementById('histMsg');
      btn.disabled = true; btn.textContent = 'Menarik riwayat...';
      try {
        const r = await fetch('/api/sync-history', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ count: 50 }) });
        const d = await r.json();
        msg.textContent = d.ok
          ? 'Permintaan tarik riwayat dikirim ke HP utama. Tunggu beberapa detik lalu cek Inbox.'
          : (d.error || 'Belum bisa menarik riwayat.');
      } catch {
        msg.textContent = 'Gagal menghubungi gateway.';
      } finally {
        btn.disabled = false; btn.textContent = 'Tarik Riwayat Grup (50 Pesan Terakhir)';
      }
    }
    async function disconnectBot() {
      if (!confirm('Putuskan sesi WhatsApp dan buat tautan baru?')) return;
      await fetch('/api/disconnect', { method: 'POST' });
      await refresh();
    }
    refresh();
    setInterval(refresh, 3000);
  </script>
</body>
</html>`)
    return
  }

  res.writeHead(404)
  res.end('Not Found')
})

async function sanitizeAndMigrateInbox() {
  const mediaDir = path.join(PUBLIC_DIR, 'media')
  if (!fs.existsSync(mediaDir)) fs.mkdirSync(mediaDir, { recursive: true })
  if (!fs.existsSync(INBOX_JSON_PATH)) return
  try {
    let inboxList = JSON.parse(fs.readFileSync(INBOX_JSON_PATH, 'utf-8'))
    for (const it of inboxList) {
      if (it?.id !== undefined && it?.id !== null) markFcmInboxNotified(String(it.id))
    }
    let modified = false
    for (const it of inboxList) {
      // 1. Sanitasi identitas pasien (perbaiki jika sebelumnya keliru "IGD atas nama", "dr. bade lapor", "muntah", dll)
      if (
        !it.parsed_data?.nama_depan ||
        /atas nama|igd|bade\s*lapor|ass?l?m|dokter|izin|ijin|konsul/i.test(it.parsed_data.nama_depan) ||
        it.parsed_data?.title === 'dr.' ||
        !isValidWaName(it.parsed_data.nama_depan)
      ) {
        const info = extractWaPatientInfo(it.raw_text)
        it.parsed_data = {
          ...(it.parsed_data || {}),
          title: info.title || '',
          nama_depan: info.nama_depan || '',
          usia: info.usia || it.parsed_data?.usia || '',
          no_rm: info.no_rm || it.parsed_data?.no_rm || '',
          jaminan: info.jaminan || it.parsed_data?.jaminan || '',
        }
        modified = true
        if (info.nama_depan) {
          console.log(`✓ Koreksi otomatis nama konsulan: "${info.nama_depan}" (${info.usia})`)
        }
      }

      // 2. Pastikan seluruh berkas lampiran tersimpan di disk media dan dataUrl selalu valid
      if (it.attachments) {
        for (const a of it.attachments) {
          const targetFileName = a.name || (a.url ? path.basename(a.url) : `Foto_${Date.now()}.webp`)
          const targetFilePath = path.join(mediaDir, targetFileName)

          // Jika berkas belum ada di disk tapi punya dataUrl base64, tulis ke disk sekarang
          if (!fs.existsSync(targetFilePath) && a.dataUrl && a.dataUrl.includes('base64,')) {
            try {
              const b64 = a.dataUrl.split('base64,')[1]
              if (!fs.existsSync(mediaDir)) fs.mkdirSync(mediaDir, { recursive: true })
              fs.writeFileSync(targetFilePath, Buffer.from(b64, 'base64'))
              a.url = `http://35.255.95.161:3001/media/${targetFileName}`
              modified = true
              console.log(`✓ Media direkonstruksi & ditulis ke disk server: ${targetFileName}`)
            } catch (err) {
              console.warn('Gagal menulis media ke disk:', err.message)
            }
          }

          // Jika a.url ada tetapi a.dataUrl kosong, buatkan preview dataUrl dari file lokal
          if (a.url && (!a.dataUrl || a.dataUrl.length === 0)) {
            try {
              const fName = path.basename(a.url)
              const filePath = path.join(mediaDir, fName)
              if (fs.existsSync(filePath)) {
                const fBuf = fs.readFileSync(filePath)
                const comp = await sharp(fBuf)
                  .resize(800, 800, { fit: 'inside', withoutEnlargement: true })
                  .webp({ quality: 65 })
                  .toBuffer()
                a.dataUrl = `data:image/webp;base64,${comp.toString('base64')}`
                modified = true
              }
            } catch {}
          }
        }
      }
    }
    if (modified) {
      fs.writeFileSync(INBOX_JSON_PATH, JSON.stringify(inboxList, null, 2), 'utf-8')
      const distInbox = path.join(ROOT_DIR, 'dist', 'wa-inbox.json')
      try {
        if (fs.existsSync(path.dirname(distInbox))) {
          fs.writeFileSync(distInbox, JSON.stringify(inboxList, null, 2), 'utf-8')
        }
      } catch {}
      console.log('✓ Seluruh data antrean konsulan WA & lampiran berhasil disanitasi & diperbaiki!')
    }
    // Sinkronkan antrean ke Cloud Firestore agar langsung terbaca di APK & Web
    await syncInboxToFirestore(inboxList).catch((err) => console.warn('Sync firestore inbox startup warning:', err.message))
  } catch (e) {
    console.warn('Sanitasi inbox error:', e.message)
  }
}

async function pollBotCommandsFromFirestore() {
  try {
    const accessToken = await getAccessToken()
    if (!accessToken) return
    const cmdUrl = 'https://firestore.googleapis.com/v1/projects/docto-id/databases/(default)/documents/doctoid/bot_command'
    const res = await fetch(`${cmdUrl}?t=${Date.now()}`, {
      headers: { Authorization: 'Bearer ' + accessToken },
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) return
    const docData = await res.json()
    const fields = docData.fields || {}
    const requestId = fields.requestId?.stringValue || ''
    const action = fields.action?.stringValue || ''
    const status = fields.status?.stringValue || ''
    const requestedAt = Number(fields.requestedAt?.integerValue || 0)

    if (!requestId || !action || status === 'done' || status === 'error') return
    if (requestId === botConfig.lastCommandId) return
    if (requestedAt && Date.now() - requestedAt > 120000) return

    botConfig.lastCommandId = requestId
    saveBotConfig()

    let cmdStatus = 'done'
    let cmdMessage = 'OK'
    try {
      if (action === 'pair_code') {
        const phone = fields.phone?.stringValue || ''
        const r = await requestPairingCodeFlow(phone)
        if (!r.ok) {
          cmdStatus = 'error'
          cmdMessage = r.error || 'Gagal membuat kode pairing'
        } else {
          cmdMessage = r.pairingCode || 'OK'
        }
      } else if (action === 'disconnect') {
        await resetWhatsappSession({ reconnect: botState.active })
      } else if (action === 'toggle') {
        const targetActive = fields.active?.booleanValue
        const newActive = typeof targetActive === 'boolean' ? targetActive : !botState.active
        botState.active = newActive
        if (!newActive) {
          if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null }
          isConnecting = false
          if (sock) {
            try { sock.ev.removeAllListeners() } catch {}
            try { sock.end(undefined) } catch {}
            sock = null
          }
          botState.connected = false
          botState.qrDataUrl = null
          botState.pairingCode = null
          broadcastState(true)
        } else {
          consecutiveFailures = 0
          botState.error = null
          broadcastState(true)
          initBaileys({ forceVersionRefresh: true })
        }
      } else if (action === 'sync_branding') {
        if (sock && botState.connected && botConfig.clinicalGroupId) {
          await setupDoctoGroupBranding(botConfig.clinicalGroupId, '', null, true)
        } else {
          cmdStatus = 'error'
          cmdMessage = 'WhatsApp belum terhubung.'
        }
      } else if (action === 'create_group') {
        if (sock && botState.connected) {
          const myCleanJid = sock.user?.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : ''
          const newGroup = await sock.groupCreate(CLINICAL_GROUP_NAME, myCleanJid ? [myCleanJid] : [])
          botConfig.clinicalGroupId = newGroup.id
          botConfig.clinicalGroupName = CLINICAL_GROUP_NAME
          saveBotConfig()
          botState.clinicalGroupId = newGroup.id
          botState.clinicalGroupName = CLINICAL_GROUP_NAME
          broadcastState(true)
          await setupDoctoGroupBranding(newGroup.id, CLINICAL_GROUP_NAME)
        } else {
          cmdStatus = 'error'
          cmdMessage = 'WhatsApp belum terhubung.'
        }
      } else if (action === 'sync_history') {
        const r = await triggerHistoryBackfill({ count: 50, reason: 'firestore-cmd', force: true })
        if (!r.ok) {
          cmdStatus = 'error'
          cmdMessage = r.error || 'Gagal menarik riwayat grup.'
        } else {
          cmdMessage = 'Permintaan tarik riwayat grup dikirim ke WhatsApp.'
        }
      } else if (action === 'dismiss_inbox') {
        const itemId = fields.itemId?.stringValue || ''
        if (itemId) {
          await mutateInboxItems({ dismissId: itemId })
        }
      } else if (action === 'clear_inbox') {
        await mutateInboxItems({ clearAll: true })
      }
    } catch (err) {
      cmdStatus = 'error'
      cmdMessage = err?.message || 'Gagal memproses perintah'
    }

    await fetch(cmdUrl, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer ' + accessToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fields: {
          requestId: { stringValue: requestId },
          action: { stringValue: action },
          status: { stringValue: cmdStatus },
          message: { stringValue: cmdMessage },
          handledAt: { integerValue: String(Date.now()) },
        },
      }),
    }).catch(() => {})
  } catch {}
}

function scheduleCommandPoll() {
  const intervalMs = botState.connected ? 30000 : 4000
  setTimeout(async () => {
    await pollBotCommandsFromFirestore()
    scheduleCommandPoll()
  }, intervalMs)
}

const PORT = 3001
server.listen(PORT, '0.0.0.0', () => {
  console.log(`=====================================================`)
  console.log(`🩺 docto.id WA Gateway Controller berjalan di:`)
  console.log(`   http://localhost:${PORT}`)
  console.log(`   http://192.168.1.45:${PORT} (Akses dari HP via Wi-Fi)`)
  console.log(`=====================================================`)
  broadcastState(true)
  sanitizeAndMigrateInbox().catch(() => {})
  initBaileys()
  scheduleCommandPoll()
  setInterval(() => {
    if (botState.active && botState.connected && !isConnecting && sock?.ws && sock.ws.isOpen === false) {
      recordDebugEvent('WS_WATCHDOG_RESET', 'ws.isOpen=false while botState.connected=true')
      botState.connected = false
      initBaileys({ forceVersionRefresh: true })
    }
  }, 45000)
})
