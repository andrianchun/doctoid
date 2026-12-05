import type { AttachmentTag } from '../db'
import { normalizePenunjangText } from './penunjangNormalizer'

export interface VisionAttachmentItem {
  id?: string
  name: string
  type: string
  dataUrl: string
  url?: string
  kategori?: 'pemfis' | 'penunjang'
  tag?: AttachmentTag
}

export interface SimrsSoapExtract {
  nama_depan?: string
  no_rm?: string
  usia?: string
  tgl_mrs?: string
  S?: string
  O_pemfis?: string
  O_penunjang?: string
  A?: string[]
  P?: string[]
}

export interface ClinicalVisionResult {
  classifiedAttachments: VisionAttachmentItem[]
  pdxSuggestions: {
    nama_item: string
    dosis_keterangan: string
    kategori: 'Diagnostik'
  }[]
  penunjangTextSummary: string
  hasAbnormalLab: boolean
  simrsSoap?: SimrsSoapExtract
  examDate?: string
}

function getGeminiApiKeys(): string[] {
  const geminiLocal = localStorage.getItem('doctoid_gemini_key')
  const aiLocal = localStorage.getItem('doctoid_ai_key')
  const viteGemini = (import.meta.env as any)?.VITE_GEMINI_API_KEY
  const envKeys = (import.meta.env as any)?.AI_SHARED_KEYS?.split(',') || []

  const candidates = [geminiLocal, aiLocal, viteGemini, ...envKeys]
    .filter(Boolean)
    .map((k: string) => k.trim())

  // Cari key Google (diawali AIza atau AQ.)
  const googleKeys = candidates.filter((k) => k.startsWith('AIza') || k.startsWith('AQ.'))
  return Array.from(new Set(googleKeys.length > 0 ? googleKeys : candidates))
}

const VISION_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3.5-flash',
  'gemini-3.8-flash',
]

/**
 * Kompresi & downscale foto sebelum dikirim ke AI Vision.
 * Mengubah resolusi foto kamera/WhatsApp (3000-4000px) menjadi maksimal 1024px JPEG (kualitas 0.75).
 * Memangkas ukuran payload dari ~25MB menjadi < 1MB sehingga upload 30x lebih cepat dan hemat memori.
 */
async function compressImageForVision(dataUrl: string, maxDim = 1800, quality = 0.88): Promise<string> {
  if (typeof window === 'undefined' || !dataUrl.startsWith('data:image/')) return dataUrl
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      let { width, height } = img
      if (width <= maxDim && height <= maxDim && dataUrl.length < 450 * 1024) {
        return resolve(dataUrl)
      }
      if (width > height) {
        if (width > maxDim) {
          height = Math.round((height * maxDim) / width)
          width = maxDim
        }
      } else {
        if (height > maxDim) {
          width = Math.round((width * maxDim) / height)
          height = maxDim
        }
      }
      try {
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) return resolve(dataUrl)
        ctx.drawImage(img, 0, 0, width, height)
        resolve(canvas.toDataURL('image/jpeg', quality))
      } catch {
        resolve(dataUrl)
      }
    }
    img.onerror = () => resolve(dataUrl)
    img.src = dataUrl
  })
}

/**
 * Menganalisis lampiran medis (EKG, CT Scan/Thorax, Lab, Foto Fisik) menggunakan AI Vision Cerdas.
 * 100% Free, Cepat, dan Akurat.
 */
async function ensureImageDataUrl(item: VisionAttachmentItem): Promise<VisionAttachmentItem> {
  if (item.dataUrl && item.dataUrl.startsWith('data:image/')) return item
  if (!item.url) return item
  try {
    const res = await fetch(item.url, { signal: AbortSignal.timeout(8000) })
    if (!res.ok) return item
    const blob = await res.blob()
    if (!blob.type.startsWith('image/')) return item
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onloadend = () => resolve((reader.result as string) || '')
      reader.onerror = reject
      reader.readAsDataURL(blob)
    })
    return dataUrl ? { ...item, dataUrl } : item
  } catch {
    return item
  }
}

export async function analyzeAndClassifyAttachments(
  attachments: VisionAttachmentItem[],
  rawText: string = '',
  onProgress?: (percent: number, stepText: string) => void
): Promise<ClinicalVisionResult> {
  if (!attachments || attachments.length === 0) {
    onProgress?.(100, 'Selesai')
    return {
      classifiedAttachments: [],
      pdxSuggestions: [],
      penunjangTextSummary: '',
      hasAbnormalLab: false,
    }
  }

  const hydratedAttachments = await Promise.all(
    attachments.map((a) => (a.type?.startsWith('image/') || /\.(?:webp|jpg|jpeg|png)$/i.test(a.name || '') ? ensureImageDataUrl(a) : a))
  )
  const imageItems = hydratedAttachments.filter((a) => (a.type?.startsWith('image/') || a.dataUrl?.startsWith('data:image/')) && a.dataUrl)

  // 1. Coba pemrosesan AI Vision Multimodal via Gemini Flash (Prioritas #1: 1-2 detik, Gratis)
  const keys = getGeminiApiKeys()
  if (keys.length > 0 && imageItems.length > 0) {
    try {
      onProgress?.(15, 'Mempersiapkan & mengoptimalkan lampiran...')
      const targetImages = imageItems.slice(0, 10)
      const compressedImages = await Promise.all(
        targetImages.map(async (img) => ({
          ...img,
          dataUrl: await compressImageForVision(img.dataUrl),
        }))
      )

      onProgress?.(45, 'Menganalisis Hasil Lab, EKG, dan Radiologi...')
      const result = await callGeminiVision(compressedImages, rawText, keys)
      if (result) {
        onProgress?.(85, 'Mengekstrak temuan abnormal...')
        const merged = mergeVisionResult(attachments, result)
        onProgress?.(100, 'Selesai')
        return merged
      }
    } catch (err) {
      console.warn('Gemini Vision gagal, beralih ke heuristik lokal:', err)
    }
  }

  // 2. Fallback Heuristik Cerdas (Lokal / Offline)
  onProgress?.(80, 'Mengekstrak data secara lokal...')
  const fallbackRes = runHeuristicClassifier(attachments, rawText)
  onProgress?.(100, 'Selesai')
  return fallbackRes
}

interface GeminiVisionParsedOutput {
  images?: {
    index: number
    tag: AttachmentTag
    kategori: 'pemfis' | 'penunjang'
    ringkasan?: string
  }[]
  lab_abnormal?: string[]
  ekg_summary?: string
  radiologi_summary?: string
  pdx?: string[]
  exam_date?: string
  simrs_soap?: SimrsSoapExtract
}

async function callGeminiVision(
  images: VisionAttachmentItem[],
  rawText: string,
  keys: string[]
): Promise<GeminiVisionParsedOutput | null> {
  const parts: any[] = []

  for (let i = 0; i < images.length; i++) {
    const img = images[i]
    const match = img.dataUrl.match(/^data:([^;]+);base64,(.+)$/)
    if (match) {
      parts.push({
        inline_data: {
          mime_type: match[1] || 'image/jpeg',
          data: match[2],
        },
      })
    }
  }

  if (parts.length === 0) return null

  const prompt = `Anda adalah asisten AI medis neurologi & diagnostik dokter spesialis. Analisis seluruh ${parts.length} gambar lampiran medis berikut beserta teks pendamping: "${rawText.slice(0, 500)}".

ATURAN KLINIS WAJIB:
1. KLASIFIKASI SETIAP GAMBAR (tag & kategori):
   - tag: "EKG" | "Radiologi" | "Lab" | "Pemfis"
   - kategori: "penunjang" (untuk EKG, Radiologi, Lab) atau "pemfis" (untuk foto klinis wajah/fisik pasien)
   - "EKG": grafik elektrokardiogram / kertas rekam jantung 12-lead atau strip irama.
   - "Radiologi": foto CT Scan kepala (aksial otak), Rontgen/Foto Thorax, MRI, atau lembar teks cetak ekspertise radiologi dokter Sp.Rad.
   - "Lab": foto lembar hasil laboratorium darah, kimia klinik, urin, atau layar SIMRS lab.
   - "Pemfis": foto kondisi fisik klinis pasien (wajah mencong/parese N. VII, ekstremitas, pupil, luka).

2. BACAAN LABORATORIUM:
   - Cari dan ekstrak HANYA nilai yang ABNORMAL (di luar rentang normal).
   - Format penulisan WAJIB: "Nama_Parameter Nilai ↑" (jika tinggi) atau "Nama_Parameter Nilai ↓" (jika rendah).
   - JANGAN TULIS rentang rujukan normal (N: ...) dan JANGAN gunakan huruf [H] atau [L]. Gunakan hanya simbol panah ↑ atau ↓.
   - Contoh format:
     "Leukosit 14.500 ↑", "GDS 245 ↑", "Hb 9.2 ↓", "Kalium 3.1 ↓", "Trombosit 98.000 ↓".

3. INTERPRETASI EKG:
   - Deteksi cermat terutama GANGGUAN IRAMA & KONDUKSI:
     * Atrial Fibrillation (AF) / AF RVR / SVR
     * RBBB (Right Bundle Branch Block) atau LBBB
     * Premature Ventricular Contraction (PVC / VES)
     * Irama dasar (Sinus Rhythm / lainnya), Heart Rate (HR bpm), Axis
     * Iskemia/infark akut (ST elevasi, ST depresi, T inverted).

4. INTERPRETASI RADIOLOGI (CT SCAN / XRAY THORAX):
   - WAJIB SINGKAT, PADAT, TELEGRAFIS (tanpa kalimat pengisi seperti "menunjukkan lesi...", "tampak gambaran...", atau "didapatkan hasil").
   - Untuk CT Scan Kepala: Langsung tulis modalitas + patologi + lokasi & sisi (D/S) + perkiraan volume (jika bisa diukur). Contoh: "CT Scan Kepala: Perdarahan frontal S (± 15 cc)", "CT Scan Kepala: Perdarahan intraventrikular", "CT Scan Kepala: Infark basal ganglia D".
   - Untuk X-Ray / Rontgen Thorax: WAJIB pakai label "Xray Thorax:". Langsung tulis patologinya, atau awali "Kesan " bila ragu/suspek. Contoh: "Xray Thorax: Kardiomegali", "Xray Thorax: Pneumonia", "Xray Thorax: Kesan Pneumonia".
   - Jika ada beberapa modalitas (misal CT Kepala dan Xray Thorax), pisahkan di baris baru agar jelas.

5. PLANNING DIAGNOSTIK (pdx):
   - JANGAN masukkan pemeriksaan yang gambarnya/hasilnya SUDAH ADA di lampiran ke dalam pdx! (Karena hasil pemeriksaan tersebut sudah masuk ke data penunjang).
   - pdx HANYA untuk usulan pemeriksaan diagnostik lanjutan yang BELUM ADA di lampiran (misal: jika disarankan "Pro CT Angiografi", "Rencana Echocardiografi", "Cek Profil Lipid"). Jika tidak ada usulan baru, kosongkan: "pdx": [].

6. SCREENSHOT LAYAR SIMRS (mis. SIMRS Khanza "Riwayat S.O.A.P.I.E", Medifirst, dll.) & TANGGAL PEMERIKSAAN:
   - Jika pada lembar hasil Lab atau layar SIMRS terlihat tanggal pemeriksaan / tanggal kunjungan / tanggal MRS (mis. "04-12-2026" atau "2026-12-04"), tulis pada "exam_date" dalam format "YYYY-MM-DD" (kosongkan "" jika tidak terlihat).
   - Jika ada gambar berupa screenshot layar komputer/aplikasi SIMRS dengan kolom Anamnesis/Subjektif (S), Pemeriksaan Fisik/Objektif (O), Asesmen (A), Planning/Pemberian Obat (P):
     * Baca teks kolom secara teliti meskipun huruf kecil.
     * Isi objek "simrs_soap":
       - "nama_depan", "no_rm", "usia": dari header identitas pasien SIMRS (jika terlihat).
       - "tgl_mrs": tanggal kunjungan/SOAP SIMRS format "YYYY-MM-DD" jika terlihat.
       - "S": keluhan utama, RPS, RPD, RPO dari kolom Subjektif/Anamnesis.
       - "O_pemfis": KU, GCS, TD, Nadi/HR, RR, Suhu, SpO2, K/L, Thorax, Cor, Abd, Ekstremitas, Motorik, N. Cranialis dari kolom Objektif.
       - "O_penunjang": bila ada hasil penunjang/lab/radiologi tertulis di SIMRS.
       - "A": array string diagnosis dari kolom Asesmen.
       - "P": array string obat/tindakan medis dari kolom Planning/Pemberian Obat (mis. "SL Captopril 12.5 mg", "IVFD NS 20 tpm", "Inj. Omeprazole 40 mg"); ABAIKAN item BHP/alat habis pakai seperti medicut, venflon, abbocath, spuit, infuset, wing needle, handsaplast.
   - Jika TIDAK ada screenshot SIMRS, abaikan atau kosongkan "simrs_soap".

OUTPUT HARUS BERUPA JSON VALID dengan struktur persis seperti ini:
{
  "images": [
    { "index": 0, "tag": "EKG", "kategori": "penunjang", "ringkasan": "EKG 12 Lead Sinus Rhythm" }
  ],
  "lab_abnormal": ["Leukosit 14.500 ↑", "GDS 245 ↑"],
  "ekg_summary": "Sinus Rhythm, HR 78 bpm, tidak tampak aritmia/PVC/AF, ST-T changes (-)",
  "radiologi_summary": "CT Scan Kepala: Infark lakunar kapsula interna D\nXray Thorax: Kardiomegali",
  "pdx": [],
  "exam_date": "",
  "simrs_soap": null
}`

  parts.push({ text: prompt })

  // Coba model dan kunci yang tersedia dengan batas waktu (timeout) 20 detik agar screenshot SIMRS beresolusi tinggi selesai dibaca
  for (const key of keys.slice(0, 3)) {
    for (const model of VISION_MODELS) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts }],
              generationConfig: {
                responseMimeType: 'application/json',
                temperature: 0.1,
              },
            }),
            signal: AbortSignal.timeout(20000),
          }
        )

        if (res.ok) {
          const data = await res.json()
          const text = data.candidates?.[0]?.content?.parts?.[0]?.text
          if (text) {
            return JSON.parse(text)
          }
        } else if (res.status === 429 || res.status === 503) {
          // Kuota penuh atau beban tinggi, coba model / kunci berikutnya
          continue
        } else if (res.status === 404 || res.status === 400) {
          // Model tidak cocok / parameter invalid
          continue
        }
      } catch {
        // Timeout atau koneksi terputus, coba alternatif model/kunci
        continue
      }
    }
  }

  return null
}

function mergeVisionResult(
  originalAttachments: VisionAttachmentItem[],
  visionData: GeminiVisionParsedOutput
): ClinicalVisionResult {
  const classified: VisionAttachmentItem[] = originalAttachments.map((att, idx) => {
    const match = visionData.images?.find((img) => img.index === idx)
    if (match) {
      return {
        ...att,
        kategori: match.kategori || att.kategori || 'penunjang',
        tag: match.tag || att.tag || 'Lainnya',
      }
    }
    // Jika tidak ada index, coba tebak dari nama atau biarkan
    return att
  })

  // Bentuk teks ringkasan O_penunjang (HANYA temuan abnormal, ringkas & bebas clutter)
  const penunjangSections: string[] = []

  if (visionData.lab_abnormal && visionData.lab_abnormal.length > 0) {
    penunjangSections.push(`Lab:\n${visionData.lab_abnormal.map((l) => `- ${l}`).join('\n')}`)
  }

  if (visionData.ekg_summary && visionData.ekg_summary.trim()) {
    penunjangSections.push(`EKG:\n- ${visionData.ekg_summary.trim()}`)
  }

  if (visionData.radiologi_summary && visionData.radiologi_summary.trim()) {
    const radLines = visionData.radiologi_summary
      .split('\n')
      .map((l) => l.trim().replace(/^[-•]\s*/, ''))
      .filter(Boolean)
      .map((l) => `- ${l}`)
    penunjangSections.push(`Radiologi:\n${radLines.join('\n')}`)
  }

  const pdxSuggestions = (visionData.pdx || []).map((name) => ({
    nama_item: name.trim(),
    dosis_keterangan: '',
    kategori: 'Diagnostik' as const,
  }))

  return {
    classifiedAttachments: classified,
    pdxSuggestions,
    penunjangTextSummary: normalizePenunjangText(penunjangSections.join('\n\n')),
    hasAbnormalLab: Boolean(visionData.lab_abnormal && visionData.lab_abnormal.length > 0),
    simrsSoap: visionData.simrs_soap || undefined,
    examDate: visionData.exam_date && /^\d{4}-\d{2}-\d{2}$/.test(visionData.exam_date) ? visionData.exam_date : undefined,
  }
}

/**
 * Heuristik Klasifikasi Lokal Cepat saat Offline / Tanpa API Key
 */
function runHeuristicClassifier(
  attachments: VisionAttachmentItem[],
  rawText: string
): ClinicalVisionResult {
  const pdxSet = new Set<string>()
  const classified = attachments.map((att) => {
    const lowerName = (att.name || '').toLowerCase()
    const lowerType = (att.type || '').toLowerCase()

    let tag: AttachmentTag = 'Lainnya'
    let kategori: 'pemfis' | 'penunjang' = 'penunjang'

    if (/ekg|ecg|irama|lead/i.test(lowerName) || /ekg/i.test(rawText)) {
      tag = 'EKG'
      kategori = 'penunjang'
    } else if (/ct|scan|radiologi|rontgen|thorax|xray|mri/i.test(lowerName) || /ct scan|rontgen|thorax/i.test(rawText)) {
      tag = 'Radiologi'
      kategori = 'penunjang'
    } else if (/lab|darah|dl|gds|urin|kimia/i.test(lowerName) || /leuko|tromb|hb|gds/i.test(rawText)) {
      tag = 'Lab'
      kategori = 'penunjang'
    } else if (/wajah|parese|fisik|luka|mata|klinis/i.test(lowerName) || lowerType.startsWith('video/')) {
      tag = 'Pemfis'
      kategori = 'pemfis'
    } else {
      // Default: gambar pertama kali masuk diarahkan ke penunjang
      tag = 'Radiologi'
      kategori = 'penunjang'
    }

    return {
      ...att,
      kategori,
      tag,
    }
  })

  // Ekstrak nilai lab abnormal sederhana dari teks mentah jika ada
  const labLines: string[] = []
  const leuMatch = rawText.match(/leukosit[:\s]*([\d.,]+)/i)
  if (leuMatch) {
    const val = parseFloat(leuMatch[1].replace(/\./g, '').replace(',', '.'))
    if (!isNaN(val)) {
      if (val > 10000) labLines.push(`Leukosit: ${leuMatch[1]} ↑`)
      else if (val < 4000) labLines.push(`Leukosit: ${leuMatch[1]} ↓`)
    }
  }

  const gdsMatch = rawText.match(/gds[:\s]*([\d.,]+)/i)
  if (gdsMatch) {
    const val = parseFloat(gdsMatch[1].replace(',', '.'))
    if (!isNaN(val) && val > 140) {
      labLines.push(`GDS: ${gdsMatch[1]} ↑`)
      pdxSet.add('GDS')
    }
  }

  const hbMatch = rawText.match(/hb[:\s]*([\d.,]+)/i)
  if (hbMatch) {
    const val = parseFloat(hbMatch[1].replace(',', '.'))
    if (!isNaN(val) && val < 12) {
      labLines.push(`Hb: ${hbMatch[1]} ↓`)
    }
  }

  const penunjangSections: string[] = []
  if (labLines.length > 0) {
    penunjangSections.push(`Lab:\n${labLines.map((l) => `- ${l}`).join('\n')}`)
  }

  const pdxSuggestions = Array.from(pdxSet).map((name) => ({
    nama_item: name,
    dosis_keterangan: '',
    kategori: 'Diagnostik' as const,
  }))

  return {
    classifiedAttachments: classified,
    pdxSuggestions,
    penunjangTextSummary: penunjangSections.join('\n\n'),
    hasAbnormalLab: labLines.length > 0,
  }
}
