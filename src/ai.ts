import type { Jaminan, KategoriTerapi, RegexField, PoliLogItem } from './db'
import { getNeuroLockPrompt, getAnalisisInstruksi, RAPIKAN_INSTRUKSI, DIRECT_EDIT_INSTRUKSI } from './prompts'
import { db } from './db'
import { sanitizePiiForAi, restorePiiFromAi } from './utils/privacySanitizer'
import { normalizePenunjangText } from './utils/penunjangNormalizer'
import { cleanDuplicateMedicalPrefixes } from './utils/visitePemfis'
import { GEMINI_MODEL_CHAINS, callGeminiSmart, classifyAiError, humanizeAiError } from './lib/aiCore'

class APIError extends Error {
  status: number
  code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
    this.name = 'APIError'
  }
}

function isGoogleKey(key: string): boolean {
  return key.startsWith('AIza') || key.startsWith('AQ.')
}

function getSplitKeys() {
  const geminiLocal = (localStorage.getItem('doctoid_gemini_key') || '').trim()
  const aiLocal = (localStorage.getItem('doctoid_ai_key') || '').trim()
  const openaiLocal = (localStorage.getItem('doctoid_openai_key') || '').trim()
  const envKeys = (import.meta.env.AI_SHARED_KEYS?.split(',') || []).map((k: string) => k.trim()).filter(Boolean)
  const viteGemini = String((import.meta.env as any).VITE_GEMINI_API_KEY || '').trim()

  const priorityGoogleKeys = Array.from(new Set([geminiLocal, aiLocal].filter((k) => k && isGoogleKey(k))))
  const sharedGoogleKeys = Array.from(new Set([viteGemini, ...envKeys].filter((k) => k && isGoogleKey(k))))
  const openaiKeys = Array.from(new Set([openaiLocal, ...envKeys].filter((k) => k.startsWith('sk-') && !k.startsWith('sk-ant'))))

  return { priorityGoogleKeys, sharedGoogleKeys, openaiKeys }
}

export function hasAvailableAiKey(): boolean {
  const { priorityGoogleKeys, sharedGoogleKeys, openaiKeys } = getSplitKeys()
  return priorityGoogleKeys.length + sharedGoogleKeys.length + openaiKeys.length > 0
}

function getPplxKeys(): string[] {
  const local = localStorage.getItem('doctoid_pplx_key')
  const envKeys = import.meta.env.AI_SHARED_KEYS?.split(',') || []
  const shared = envKeys.filter((k: string) => k.startsWith('pplx-'))
  const allKeys = []
  allKeys.push(...shared)
  if (local) allKeys.push(local)
  return allKeys.filter(k => !!k.trim())
}

function formatError(status: number, rawMessage: string, context: 'photo' | 'text' = 'text') {
  const info = classifyAiError(status, rawMessage)
  return humanizeAiError(info.code, { context })
}

function extractJsonSlice(rawText: string): string {
  const cleaned = String(rawText || '{}')
    .replace(/```json\n?/gi, '')
    .replace(/```\n?/g, '')
    .trim()
  const match = cleaned.match(/\{[\s\S]*\}|\[[\s\S]*\]/)
  return match ? match[0] : cleaned
}

export interface RapikanResult {
  title: string
  nama_depan: string
  usia: string
  no_rm: string
  jaminan: Jaminan | ''
  tgl_mrs: string
  tgl_onset: string
  S: string
  O_pemfis: string
  O_penunjang: string
  A: { kategori: 'Utama' | 'Sekunder'; nama_diagnosis: string; icd10: string }[]
  P: { nama_item: string; dosis_keterangan: string; kategori: KategoriTerapi; icd9?: string }[]
  regex_baru?: { field: RegexField; pattern: string; flags: string }[]
}

export interface AnalisisResult {
  A: { kategori: 'Utama' | 'Sekunder'; nama_diagnosis: string; icd10: string }[]
  P: { nama_item: string; dosis_keterangan: string; kategori: KategoriTerapi; status: 'aktif' | 'stop'; icd9?: string }[]
  komentar: string
}


async function preferensiDokter(): Promise<string> {
  const prefs = await db.doctorPreferences.toArray()
  if (!prefs.length) return ''
  return `\n\n[PREFERENSI DOKTER]\n${prefs.map((p) => `- ${p.konteks}: ${p.pola}`).join('\n')}`
}

/* Mode Rapikan — Memparse teks berantakan + audio VN + foto/video/PDF + sugesti ICD */
export async function rapikan(text: string, attachments: { type: string; dataUrl: string }[] = [], isRingkas: boolean = true): Promise<RapikanResult> {
  const { priorityGoogleKeys, sharedGoogleKeys, openaiKeys } = getSplitKeys()
  if (priorityGoogleKeys.length + sharedGoogleKeys.length + openaiKeys.length === 0) {
    throw new Error('Isi API Key di Pengaturan terlebih dahulu.')
  }

  // De-identifikasi PII sebelum payload meninggalkan perangkat (Kepatuhan UU PDP No. 27/2022)
  const { sanitizedText, originalTokens } = sanitizePiiForAi(text)

  const prefs = await preferensiDokter()
  const modeInstruction = isRingkas
    ? '\n\nATURAN MODE RINGKAS: PADA BAGIAN O_pemfis dan O_penunjang, HANYA cantumkan baris/kategori yang memiliki kelainan (abnormal/positif). Jika suatu sub-sistem (misal Meningeal Sign, Abdomen) sepenuhnya normal, BUANG baris tersebut sepenuhnya dari hasil teks untuk menghemat tempat.'
    : '\n\nATURAN MODE LENGKAP: PADA BAGIAN O_pemfis dan O_penunjang, cantumkan SELURUH struktur secara utuh (head-to-toe), termasuk yang normal/negatif sebagai bukti medis bahwa pemeriksaan telah dilakukan.'
  const systemPrompt = getNeuroLockPrompt() + prefs + modeInstruction + '\n\n' + RAPIKAN_INSTRUKSI

  const finalizeRapikan = (rawText: string): RapikanResult => {
    let resultText = extractJsonSlice(rawText)
    // Pulihkan kembali PII asli secara lokal pada perangkat
    if (originalTokens.size > 0) {
      resultText = restorePiiFromAi(resultText, originalTokens)
    }
    const parsed = JSON.parse(resultText) as RapikanResult
    if (parsed.O_pemfis) {
      parsed.O_pemfis = cleanDuplicateMedicalPrefixes(parsed.O_pemfis)
    }
    if (parsed.O_penunjang) {
      parsed.O_penunjang = normalizePenunjangText(parsed.O_penunjang)
    }
    return parsed
  }

  let lastError: unknown = new Error('Gagal menghubungi server pemrosesan')

  if (priorityGoogleKeys.length + sharedGoogleKeys.length > 0) {
    try {
      const parts: any[] = [{ text: systemPrompt + '\n\n[INPUT KASUS]\n' + (sanitizedText || 'Tolong rapikan media/data klinis ini sesuai schema JSON.') }]
      for (const att of attachments) {
        if (
          att.type.startsWith('image/') ||
          att.type.startsWith('audio/') ||
          att.type.startsWith('video/') ||
          att.type === 'application/pdf'
        ) {
          const b64 = att.dataUrl.includes(',') ? att.dataUrl.split(',')[1] : att.dataUrl
          if (b64) {
            parts.push({ inline_data: { mime_type: att.type, data: b64 } })
          }
        }
      }

      const smartRes = await callGeminiSmart({
        priorityKeys: priorityGoogleKeys,
        keys: sharedGoogleKeys,
        contents: [{ parts }],
        chain: GEMINI_MODEL_CHAINS.fast,
        responseMimeType: 'application/json',
        perAttemptTimeoutMs: 16000,
        totalBudgetMs: 42000,
      })
      return finalizeRapikan(smartRes.text || '{}')
    } catch (err: any) {
      lastError = err
    }
  }

  for (const key of openaiKeys) {
    try {
      const contentParts: any[] = [{ type: 'text', text: sanitizedText || 'Tolong rapikan data ini sesuai instruksi.' }]
      for (const att of attachments) {
        if (att.type.startsWith('image/')) {
          contentParts.push({ type: 'image_url', image_url: { url: att.dataUrl } })
        }
      }
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: contentParts },
          ],
        }),
        signal: AbortSignal.timeout(25000),
      })

      if (!res.ok) {
        const txt = await res.text()
        let errMsg = txt
        try { errMsg = JSON.parse(txt).error?.message || txt } catch {}
        const info = classifyAiError(res.status, errMsg)
        throw new APIError(res.status, info.code, formatError(res.status, errMsg, 'photo'))
      }

      const data = await res.json()
      return finalizeRapikan(data.choices?.[0]?.message?.content || '{}')
    } catch (err: any) {
      lastError = err
      if (err.name === 'APIError' && [400, 401, 403, 404, 429, 500, 502, 503, 504].includes(err.status)) {
        continue
      }
      if (err.name === 'TimeoutError' || err.name === 'AbortError') continue
      throw new Error(humanizeAiError(err, { context: 'photo' }))
    }
  }

  throw new Error(humanizeAiError(lastError, { context: 'photo' }))
}

/* Mode Analisis Klinis - Membaca data terstruktur dan merevisi A & P */
export async function analisisKasus(formStateStr: string): Promise<AnalisisResult> {
  const { priorityGoogleKeys, sharedGoogleKeys, openaiKeys } = getSplitKeys()
  if (priorityGoogleKeys.length + sharedGoogleKeys.length + openaiKeys.length === 0) {
    throw new Error('Isi API Key di Pengaturan terlebih dahulu.')
  }

  const prefs = await preferensiDokter()
  const systemPrompt = getNeuroLockPrompt() + prefs + '\n\n' + getAnalisisInstruksi()
  const userContent = `Data Buku Log Pasien saat ini:\n\n${formStateStr}\n\nLakukan analisis klinis, tambahkan terapi/diagnosis yang tertinggal atau koreksi bila ada kontraindikasi.`

  let lastError: unknown = new Error('Gagal menghubungi server pemrosesan')

  if (priorityGoogleKeys.length + sharedGoogleKeys.length > 0) {
    try {
      const smartRes = await callGeminiSmart({
        priorityKeys: priorityGoogleKeys,
        keys: sharedGoogleKeys,
        systemInstruction: systemPrompt,
        contents: [{ parts: [{ text: userContent }] }],
        chain: GEMINI_MODEL_CHAINS.chat,
        responseMimeType: 'application/json',
        generationConfig: { temperature: 0.1 },
        perAttemptTimeoutMs: 16000,
        totalBudgetMs: 42000,
      })
      return JSON.parse(extractJsonSlice(smartRes.text || '{}'))
    } catch (err: any) {
      lastError = err
    }
  }

  for (const key of openaiKeys) {
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userContent }
          ],
          response_format: { type: 'json_object' },
          temperature: 0.1,
        }),
        signal: AbortSignal.timeout(25000),
      })

      if (!res.ok) {
        const txt = await res.text()
        let errMsg = txt
        try { errMsg = JSON.parse(txt).error?.message || txt } catch {}
        const info = classifyAiError(res.status, errMsg)
        throw new APIError(res.status, info.code, formatError(res.status, errMsg, 'text'))
      }

      const data = await res.json()
      return JSON.parse(extractJsonSlice(data.choices?.[0]?.message?.content || '{}'))
    } catch (err: any) {
      lastError = err
      if (err.name === 'APIError' && [400, 401, 403, 404, 429, 500, 502, 503, 504].includes(err.status)) {
        continue
      }
      if (err.name === 'TimeoutError' || err.name === 'AbortError') continue
      throw new Error(humanizeAiError(err, { context: 'text' }))
    }
  }

  throw new Error(humanizeAiError(lastError, { context: 'text' }))
}

/* Contextual Patient Chat — Membaca jaminan + seluruh CPPT + terapi */
export interface ChatMsg {
  role: 'user' | 'assistant'
  content: string
}

export async function chatPasien(messages: ChatMsg[], konteksPasien: string): Promise<string> {
  const { priorityGoogleKeys, sharedGoogleKeys, openaiKeys } = getSplitKeys()
  if (priorityGoogleKeys.length + sharedGoogleKeys.length + openaiKeys.length === 0) {
    throw new Error('Isi API Key di Pengaturan terlebih dahulu.')
  }

  const prefs = await preferensiDokter()
  const systemPrompt = getNeuroLockPrompt() + prefs + '\n\n' + DIRECT_EDIT_INSTRUKSI + '\n\n' + konteksPasien

  let lastError: unknown = new Error('Gagal menghubungi server pemrosesan')

  if (priorityGoogleKeys.length + sharedGoogleKeys.length > 0) {
    try {
      const geminiMessages = messages.map(m => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }]
      }))
      const smartRes = await callGeminiSmart({
        priorityKeys: priorityGoogleKeys,
        keys: sharedGoogleKeys,
        systemInstruction: systemPrompt,
        contents: geminiMessages,
        chain: GEMINI_MODEL_CHAINS.chat,
        perAttemptTimeoutMs: 15000,
        totalBudgetMs: 42000,
      })
      return smartRes.text || ''
    } catch (err: any) {
      lastError = err
    }
  }

  for (const key of openaiKeys) {
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [
            { role: 'system', content: systemPrompt },
            ...messages,
          ],
        }),
        signal: AbortSignal.timeout(25000),
      })

      if (!res.ok) {
        const txt = await res.text()
        let errMsg = txt
        try { errMsg = JSON.parse(txt).error?.message || txt } catch {}
        const info = classifyAiError(res.status, errMsg)
        throw new APIError(res.status, info.code, formatError(res.status, errMsg, 'text'))
      }

      const data = await res.json()
      return data.choices?.[0]?.message?.content || ''
    } catch (err: any) {
      lastError = err
      if (err.name === 'APIError' && [400, 401, 403, 404, 429, 500, 502, 503, 504].includes(err.status)) {
        continue
      }
      if (err.name === 'TimeoutError' || err.name === 'AbortError') continue
      throw new Error(humanizeAiError(err, { context: 'text' }))
    }
  }

  throw new Error(humanizeAiError(lastError, { context: 'text' }))
}

/* Mode Deep Search — EBM dengan sitasi */
export async function deepSearch(query: string, konteks = ''): Promise<{ content: string; citations: string[] }> {
  const keys = getPplxKeys()
  if (!keys.length) throw new Error('Isi Perplexity API Key di Pengaturan terlebih dahulu.')

  let lastError: unknown = new Error('Gagal menghubungi server pencarian pustaka')

  for (const key of keys) {
    try {
      const res = await fetch('https://api.perplexity.ai/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model: 'sonar',
          messages: [
            {
              role: 'system',
              content: getNeuroLockPrompt() + '\n\nJawab ringkas berbasis bukti (EBM) dan sertakan sitasi.' + konteks,
            },
            { role: 'user', content: query },
          ],
        }),
        signal: AbortSignal.timeout(25000),
      })

      if (!res.ok) {
        const txt = await res.text()
        let errMsg = txt
        try { errMsg = JSON.parse(txt).error?.message || txt } catch {}
        const info = classifyAiError(res.status, errMsg)
        throw new APIError(res.status, info.code, formatError(res.status, errMsg, 'text'))
      }

      const data = await res.json()
      return {
        content: data.choices[0].message.content,
        citations: data.citations ?? [],
      }
    } catch (err: any) {
      lastError = err
      if (err.name === 'APIError' && [401, 403, 429, 500, 502, 503, 504].includes(err.status)) {
        continue
      }
      if (err.name === 'TimeoutError' || err.name === 'AbortError') continue
      throw new Error(humanizeAiError(err, { context: 'text' }))
    }
  }

  throw new Error(humanizeAiError(lastError, { context: 'text' }))
}

export interface ExtractPoliResult {
  daftar_pasien: PoliLogItem[]
  total: number
}

export async function extractPoliPatientsFromImage(
  attachment: { type: string; dataUrl: string },
  hospitalName?: string
): Promise<ExtractPoliResult> {
  const { priorityGoogleKeys, sharedGoogleKeys, openaiKeys } = getSplitKeys()
  if (priorityGoogleKeys.length + sharedGoogleKeys.length + openaiKeys.length === 0) {
    throw new Error('Isi API Key di Pengaturan terlebih dahulu.')
  }

  let lastError: unknown = new Error('Gagal memproses gambar register poli')

  const promptText = `Anda adalah asisten medis spesialis digitalisasi register pasien poliklinik rumah sakit.
Tugas Anda adalah membaca gambar foto layar monitor e-RM, buku register perawat, atau daftar antrean pasien poliklinik${hospitalName ? ` di ${hospitalName}` : ''}, dan mengekstrak daftar pasien yang tertera.

Format JSON yang HARUS dikembalikan:
{
  "daftar_pasien": [
    {
      "nama": "Nama lengkap pasien",
      "no_rm": "Nomor rekam medis jika terlihat (atau string kosong)",
      "jaminan": "BPJS",
      "keterangan": "Diagnosis / tindakan / poli / catatan singkat jika ada"
    }
  ],
  "total": 0
}

Aturan ekstraksi:
1. Baca setiap baris pasien yang terlihat jelas atau terbaca. Jika ada nomor urut, hitung dengan teliti.
2. Jaminan:
   - Jika ada kata BPJS / JKN / KIS / PBI / Non-PBI -> "BPJS"
   - Jika ada kata UMUM / TUNAI / SENDIRI / BAYAR -> "Umum"
   - Jika ada nama asuransi komersial -> "Asuransi"
   - Jika ragu atau tidak tertulis jelas, default ke "BPJS".
3. "total" adalah jumlah total pasien yang berhasil diekstrak dalam array "daftar_pasien".
4. Hanya kembalikan JSON valid tanpa pembungkus markdown atau komentar teks.`

  const finalizePoli = (rawText: string): ExtractPoliResult => {
    const parsed = JSON.parse(extractJsonSlice(rawText || '{}'))
    const list: PoliLogItem[] = Array.isArray(parsed.daftar_pasien) ? parsed.daftar_pasien : []
    return {
      daftar_pasien: list,
      total: typeof parsed.total === 'number' && parsed.total > 0 ? parsed.total : list.length,
    }
  }

  if (priorityGoogleKeys.length + sharedGoogleKeys.length > 0) {
    try {
      const b64 = attachment.dataUrl.includes(',') ? attachment.dataUrl.split(',')[1] : attachment.dataUrl
      const parts: any[] = [
        { text: promptText },
        { inline_data: { mime_type: attachment.type, data: b64 } }
      ]
      const smartRes = await callGeminiSmart({
        priorityKeys: priorityGoogleKeys,
        keys: sharedGoogleKeys,
        contents: [{ parts }],
        chain: GEMINI_MODEL_CHAINS.fast,
        responseMimeType: 'application/json',
        perAttemptTimeoutMs: 16000,
        totalBudgetMs: 42000,
      })
      return finalizePoli(smartRes.text || '{}')
    } catch (err: any) {
      lastError = err
    }
  }

  for (const key of openaiKeys) {
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: promptText },
                { type: 'image_url', image_url: { url: attachment.dataUrl } }
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(25000),
      })

      if (!res.ok) {
        const txt = await res.text()
        let errMsg = txt
        try { errMsg = JSON.parse(txt).error?.message || txt } catch {}
        const info = classifyAiError(res.status, errMsg)
        throw new APIError(res.status, info.code, formatError(res.status, errMsg, 'photo'))
      }

      const data = await res.json()
      return finalizePoli(data.choices?.[0]?.message?.content || '{}')
    } catch (err: any) {
      lastError = err
      if (err.name === 'APIError' && [400, 401, 403, 404, 429, 500, 502, 503, 504].includes(err.status)) {
        continue
      }
      if (err.name === 'TimeoutError' || err.name === 'AbortError') continue
      throw new Error(humanizeAiError(err, { context: 'photo' }))
    }
  }

  throw new Error(humanizeAiError(lastError, { context: 'photo' }))
}

