import { db, type TerapiItem, type DiagnosisItem, type Jaminan, type RegexRule, type RegexField } from './db'
import { getLocalDateString } from './utils/dateFormat'
import { isValidPatientName, isGenderToken as checkGenderToken, isLikelyDoctorMentionInRaw } from './utils/patientName'
import { normalizePenunjangText, splitStrayScoresFromPenunjang } from './utils/penunjangNormalizer'
import { isStandaloneClinicalScoreLine } from './utils/pemfisParser'
import { cleanDuplicateMedicalPrefixes } from './utils/visitePemfis'
import { resolveIcd10, resolveIcd9 } from './utils/clinicalDictionary'
import {
  formatClinicalDoseCase,
  formatClinicalItemCase,
  normalizeTherapyName,
  sortDiagnosisItems,
  sortTherapyItems,
} from './utils/clinicalGuardrails'

/* Deteksi token jenis kelamin (L/P/Laki-laki/Perempuan) agar tidak pernah salah dibaca sebagai nama pasien */
export function isGenderToken(str: string): boolean {
  return checkGenderToken(str)
}

export function parseGender(str: string): 'L' | 'P' | '' {
  if (!str) return ''
  const clean = str.trim().toLowerCase().replace(/^[*_~#/:,.\s]+|[*_~#/:,.\s]+$/g, '')
  if (/^(?:l|lk|laki|laki-laki|laki2|laki\s*-\s*laki|pria|male)$/i.test(clean)) return 'L'
  if (/^(?:p|pr|perempuan|wanita|female)$/i.test(clean)) return 'P'
  return ''
}

/* Parser lokal non-AI (hemat token): mendeteksi format konsultasi medis Indonesia secara komprehensif */

const NON_FARMAKO_REGEX =
  /\b(?:head\s*(?:trunk\s*)?up|posisi|semifowler|fowler|tirah\s*baring|bed\s*rest|bedrest|diet|o2|oksigen|nasal\s*c(?:anul|anula)?|masker|nrm|fisioterapi|mobilisasi|edukasi|rehabilitasi|infus\s*stop|puasa|pasang\s*ngt|pasang\s*kateter|rawat\s*luka|alih\s*baring|suction)\b/i

export const WA_HEADER_REGEX =
  /(?:^|\r?\n)(?:\[\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?,?\s*\d{1,2}[:.]\d{2}(?::\d{2})?(?:\s*[AP]M)?\]|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?,?\s*\d{1,2}[:.]\d{2}(?::\d{2})?(?:\s*[AP]M)?\s*[-–—])\s*([^:\n]+):\s*/gi

const IS_TEMPERATURE_LINE =
  /^\s*(?:[*_~#]*\s*)?S\s*[:=\t\-–—]\s*(?:\d{1,2}(?:[.,]\d+)?\s*(?:°?C|c|celcius)?\b|febris|afebris)/i

const DRUG_INDICATORS =
  /\b(?:ivfd|infus|injeksi|inj|drip|bolus|tab|tablet|kapsul|caps|kaplet|amp|ampul|vial|syrup|sirup|supp|suppositoria|mg|mcg|gr|gram|ml|cc|tpm|gtt|iu|ui|po|iv|im|sc|prn|flash|paracetamol|citicolin|citicoline|piracetam|mecobalamin|santagesik|ketorolac|ondansetron|omeprazole|ranitidine|ceftriaxone|ceftri|cefixime|asering|rl|ns|nacl|d5|d10|manitol|mannitol|aspilet|clopidogrel|atorvastatin|amlodipine|candesartan|furosemide|phenytoin|valproat|diazepam|asam\s*folat|beneuron|neurobion|b\s*complex)\b/i

const NOISE_PHRASES =
  /^(?:selamat\s*(?:pagi|siang|sore|malam)|assalamu['a-z]*|halo|mohon\s*(?:izin|advis|advice|arahan|bimbingan|tatalaksana|petunjuk)|terima\s*kasih|matur\s*nuwun|ts\s*dr|dokter\s*jaga|ttd|asal\s*pasien)/i

/* Baris basa-basi / pengantar lampiran foto di chat WA yang tidak mengandung data klinis */
const CHAT_FILLER_LINE_RE =
  /^(?:(?:ini|berikut|untuk)\s+(?:hasil\s+)?(?:foto|lab(?:oratorium)?|ekg|ecg|thorax|rontgen|ro|ct[\s-]?scan|usg|bacaan)(?:\s*nya)?(?:\s+(?:nggih|ya))?\s*(?:dok(?:ter)?)?[.,!?\s]*$|(?:hasil\s+)?(?:foto|lab(?:oratorium)?|ekg|ecg|thorax|rontgen)(?:\s*nya)?(?:\s+(?:nggih|ya))?\s+dok(?:ter)?[.,!?\s]*$|.*(?:bacaannya\s+(?:masih\s+)?belum\s+ada|belum\s+ada\s+bacaan|hasilnya\s+nyusul|nyusul\s+(?:ya\s+)?dok)[.,!?\s]*$|(?:nggih|inggih|siap|baik|oke|ok|terima\s*kasih|makasih|matur\s*nuwun)\s*(?:dok(?:ter)?)?[.,!?\s]*$|mohon\s*(?:izin\s+)?(?:advis|advice|arahan|bimbingan|petunjuk|tatalaksana)\b.*$)/i

const GREETING_INTRO_PREFIX_RE =
  /^(?:(?:ass?al?a?mu'?alaikum|ass?lm(?:ualaikum)?|selamat\s*(?:pagi|siang|sore|malam)|halo|yth\.?)\b[^/\n]*?)?(?:\b(?:dok(?:ter)?|ts)\b[.,\s]*)?(?:\b(?:bade|izin|ijin|mau|ingin|mohon)\s+(?:lapor|konsul|melaporkan|konsultasi)(?:\s+(?:pasien|px|ob|igd|baru))?\b[.,:\s]*)+/i

/**
 * Filter ketat teks yang BUKAN terapi (header chat WhatsApp, nama dokter/pengirim "Raseno", sapaan, dsb.)
 */
export function isNonTherapyText(text: string): boolean {
  if (!text) return true
  const clean = text
    .replace(/^[-•*•–—\d.)\]]+\s*/, '')
    .replace(/^[*_~#]+|[*_~#]+$/g, '')
    .trim()
  if (!clean || clean.length < 2) return true

  // 1. WhatsApp / SIMRS Chat Header & Template Boilerplate
  if (/^(?:jawaban|advis|balasan|instruksi|konsul|laporan|catatan|perawat|dpjp|dr\.?)\s*[:/\-–—*]/i.test(clean)) return true
  if (/^(?:jawaban|advis|instruksi)\s*[/\\&]\s*(?:advis|jawaban|konsul|instruksi)/i.test(clean)) return true
  if (/\b(?:jawaban\s*\/\s*advis\s*dokter|advis\s*dokter|jawaban\s*dokter|advis\s*dpjp|instruksi\s*dpjp|laporan\s*jaga|advis\s*ruangan)\b/i.test(clean)) return true
  if (/^(?:p\s*[:\-–—]|ptx\s*[:\-–—]|pdx\s*[:\-–—]|pmx\s*[:\-–—]|pex\s*[:\-–—]|terapi\s*[:\-–—]|planning\s*[:\-–—])/i.test(clean)) return true

  // 2. Baris yang berakhiran tanda titik dua atau bintang tanpa nama obat / dosis
  if (/[:*]+$/.test(clean) && !/\d+\s*(?:mg|g|mcg|ml|cc|tpm|tab|amp|vial|kaps)/i.test(clean)) return true

  // 3. Nama dokter, gelar spesialis, sapaan, penutup, signature
  if (/^(?:dr\.?|dokter)\s+[a-z]+/i.test(clean)) return true
  if (/\b(?:Sp\.[A-Z]+|Sp[A-Z]{1,3})\b/i.test(clean)) return true
  if (/^(?:yth\.?|kepada\s*ts|ts|teman\s*sejawat|salam|wassalam|terima\s*kasih|trims|thx|matur\s*nuwun|hormat\s*kami|dpjp|ttd)\b/i.test(clean)) return true

  // 4. Nama pengirim / dokter mandiri (misal "Raseno", "Adiz", "dr Raseno") tanpa dosis atau indikator obat
  if (/^[A-Za-z\s.'-]{2,30}$/.test(clean)) {
    const lower = clean.toLowerCase().trim()
    const nonTherapyNames = new Set([
      'raseno', 'dr raseno', 'adiz', 'perawat', 'bidan', 'dokter', 'dpjp', 'pasien',
      'jawaban', 'advis', 'konsul', 'terapi', 'planning', 'instruksi', 'selesai', 'lanjut'
    ])
    if (nonTherapyNames.has(lower)) return true

    // Jika berupa 1-2 kata nama orang tanpa ada indikator obat/rute/dosis dan tanpa non-farmako
    const words = lower.split(/\s+/)
    if (words.length <= 2 && !DRUG_INDICATORS.test(clean) && !NON_FARMAKO_REGEX.test(clean)) {
      if (/^[A-Z][a-z]+$/.test(clean) && !/^(?:paracetamol|citicolin|asering|omeprazole|ranitidin|metamizol|ketorolac|antrain|nicardipin|manitol|aspilet|simvastatin)$/i.test(clean)) {
        return true
      }
    }
  }

  // 5. Nama berkas lampiran & BHP / alat habis pakai SIMRS (bukan terapi klinis)
  if (/\b(?:Foto_\d+|image_\d+|\d{12,}\.(?:webp|jpg|jpeg|png))\b/i.test(clean)) return true
  if (/\.(?:webp|jpg|jpeg|png|pdf)$/i.test(clean)) return true
  if (/\b(?:medicut|venflon|abbocath|iv\s*cath|spuit|syringe|infuset|infus\s*set|blood\s*set|hansaplast|handsaplast|plester|kasa|alkohol\s*swab|three\s*way|wing\s*needle)\b/i.test(clean)) return true

  // 6. Status KRS / instruksi alih rawat yang bukan terapi
  if (/^(?:acc\s*krs|boleh\s*pulang|alih\s*rawat|rawat\s*bersama|rujuk\s*ke)\b/i.test(clean)) return true

  return false
}

export interface ParsedSoap {
  S: string
  O: string
  A: string
  P: TerapiItem[]
}

export function lineToTerapi(line: string, today: string, defaultKategori?: TerapiItem['kategori']): TerapiItem {
  const clean = line.replace(/^[-•*•–—\d.)\]]+\s*/, '').trim()

  // Strip prefiks verb diagnostik: "Cek BGA" → "BGA", "Periksa DL" → "DL", "Ambil kultur" → "Kultur"
  const cleanDx = clean.replace(/^(?:cek|periksa|ambil|pro|rencana|lakukan|kirim|usul|order|request)\s+/i, '').trim()
  const isDiagVerb = /^(?:cek|periksa|ambil|pro|rencana|usul|order|request)\s+/i.test(clean)
  const isDiagNoun =
    /\b(?:ct[\s-]?scan|msct|mri|usg|ekg|ecg|xray|x-ray|rontgen|ro\s+thorax|foto\s+thorax|bga|agd|kultur|darah\s*lengkap|dl|elektrolit|se(?:\s+darah|\s+urin(?:e)?)?|hba1c|gda|gds|gdp|gd2pp|profil\s*lipid|lipid\s*profile|kolesterol|cholesterol|ldl|hdl|trigliserida|triglyceride|au|asam\s*urat|uric\s*acid|ur\/cr|ureum|kreatinin|sgot|sgpt|albumin|fh|faal\s*(?:hemostasis|ginjal|hati)|pt\/?aptt|inr|d-?dimer|tcm|genexpert|procalcitonin|laktat|tsh|ft4|ck-?mb|bnp|nt-?probnp|lp|lumbal\s*pungsi|lcs|csf|tcd|eeg|emg|echo|holter|treadmill|cag|spirometri|funduskopi|konsul|raber|alih\s*rawat)\b/i.test(
      clean
    ) && !DRUG_INDICATORS.test(clean)
  const usedClean = defaultKategori === 'Diagnostik' || isDiagVerb ? cleanDx : clean

  let nama_item = usedClean
  let dosis_keterangan = ''

  // Pola 1: Dosis di depan (mis. "2x500mg Paracetamol", "3x1 tab Neurodex", "1x80 mg Aspilet")
  const doseFirstMatch = usedClean.match(
    /^(\d+\s*x\s*\d+(?:[.,]\d+)?\s*(?:mg|mcg|gr|g|ml|cc|iu|ui|tab|kaps|kap|amp|vial|fls|puff|tetes)?|\d+(?:[.,]\d+)?\s*(?:mg|mcg|gr|g|ml|cc|tpm|gtt|iu|ui)\b(?:\s*\/\s*\d+\s*(?:jam|hari))?)\s+([A-Za-z].*)$/i
  )
  if (doseFirstMatch) {
    dosis_keterangan = doseFirstMatch[1].trim()
    nama_item = doseFirstMatch[2].trim()
  } else {
    // Pola 2: Nama obat dulu, baru dosis/frekuensi/rute.
    // Hindari memotong angka persentase/konsentrasi di tengah nama cairan infus (mis. "NaCl 0.9% 20 tpm", "D5 1/2 NS 15 tpm")
    const matchFreqOrDose = usedClean.match(
      /^(.+?)\s+((?:\d+\s*x\s*\d+|\d+(?:[.,]\d+)?(?:\s*[-–]\s*\d+(?:[.,]\d+)?)*\s*(?:mg|mcg|gr|g|ml|cc|tpm|gtt|iu|ui|lpm|kolf|amp|vial|tab|kaps|kap|fls|puff|tetes)\b|(?:\b(?:satu|dua|tiga|cito|prn|k\/p)\b)|(?:\b(?:iv|im|sc|po|drip|bolus)\b)).*)$/i
    )
    if (matchFreqOrDose && matchFreqOrDose[1].length >= 2) {
      nama_item = matchFreqOrDose[1].trim()
      dosis_keterangan = matchFreqOrDose[2].trim()
    } else {
      const matchGenericNum = usedClean.match(/^(.+?)\s+(\d+(?:[.,]\d+)?(?:\s*[-/]\s*\d+)*(?:\s+.*)?)$/)
      if (matchGenericNum && matchGenericNum[1].length >= 2 && !/%$/.test(matchGenericNum[2])) {
        nama_item = matchGenericNum[1].trim()
        dosis_keterangan = matchGenericNum[2].trim()
      }
    }
  }

  let kategori: TerapiItem['kategori'] = defaultKategori || 'Farmakologi'
  if (!defaultKategori) {
    if (isDiagVerb || isDiagNoun) {
      kategori = 'Diagnostik'
    } else if (NON_FARMAKO_REGEX.test(clean) && !DRUG_INDICATORS.test(clean)) {
      kategori = 'Non-Farmakologi'
    } else {
      kategori = 'Farmakologi'
    }
  }

  const formattedName = formatClinicalItemCase(nama_item)
  const formattedDose = formatClinicalDoseCase(dosis_keterangan)

  return {
    nama_item: formattedName,
    dosis_keterangan: formattedDose,
    tgl_mulai: today,
    tgl_stop: null,
    status: 'aktif',
    kategori,
    ...(kategori === 'Diagnostik' ? { icd9: resolveIcd9(formattedName) } : {}),
  }
}

export function parseSoap(raw: string): ParsedSoap {
  const parsed = localParse(raw)
  return {
    S: parsed.data.S,
    O: [parsed.data.O_pemfis, parsed.data.O_penunjang].filter(Boolean).join('\n\n'),
    A: parsed.data.A.map((d) => d.nama_diagnosis).join('\n'),
    P: parsed.data.P,
  }
}

/* Klasifikasi fragmen pendek tanpa label (mis. "Ureum 100" saat menambah ke draft yang sudah ada) */
export function classifyFragment(text: string): 'terapi' | 'penunjang' | 'catatan' {
  const t = text.trim()
  if (!t) return 'catatan'
  if (DRUG_INDICATORS.test(t)) return 'terapi'
  if (/\b(?:hb|leuko|tromb|eritro|gda|gds|gdp|hba1c|ureum|ur|kreatinin|cr|sgot|sgpt|ot|pt|elektrolit|se|na|k|cl|ct|rontgen|ekg)\b/i.test(t) || /\d/.test(t)) {
    return 'penunjang'
  }
  return 'catatan'
}

/* Terapkan aturan regex yang dipelajari AI/User untuk satu field skalar; group 1 = value */
function applyLearnedScalar(raw: string, field: RegexRule['field'], rules: RegexRule[]): string {
  for (const r of rules) {
    if (r.field !== field) continue
    try {
      const m = raw.match(new RegExp(r.pattern, r.flags))
      if (m?.[1]) {
        const val = m[1].trim()
        if (val) {
          if (field === 'nama_depan' && isGenderToken(val)) continue
          if (r.id) {
            db.regexRules.update(r.id, { hits: (r.hits || 0) + 1 }).catch(() => {})
          }
          return val
        }
      }
    } catch {
      // pattern rusak, abaikan
    }
  }
  return ''
}

function parseIndoDate(str: string): string | null {
  if (!str) return null
  const isoMatch = str.match(/\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b/)
  if (isoMatch) {
    const [, y, m, d] = isoMatch
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  }
  const dmyMatch = str.match(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{4})\b/)
  if (dmyMatch) {
    const [, d, m, y] = dmyMatch
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  }
  const dmy2Match = str.match(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{2})\b/)
  if (dmy2Match) {
    const [, d, m, yy] = dmy2Match
    const fullYear = parseInt(yy, 10) < 50 ? `20${yy}` : `19${yy}`
    return `${fullYear}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  }

  // Format DD/MM tanpa tahun (misal: "11/10", "12/10") -> default tahun berjalan
  const dmMatch = str.match(/\b(\d{1,2})[-/](\d{1,2})\b/)
  if (dmMatch) {
    const [, d, m] = dmMatch
    const currentYear = new Date().getFullYear()
    const dayNum = parseInt(d, 10)
    const monthNum = parseInt(m, 10)
    if (monthNum >= 1 && monthNum <= 12 && dayNum >= 1 && dayNum <= 31) {
      return `${currentYear}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
    }
  }

  const BULAN: Record<string, string> = {
    jan: '01', januari: '01', feb: '02', februari: '02', mar: '03', maret: '03',
    apr: '04', april: '04', mei: '05', jun: '06', juni: '06', jul: '07', juli: '07',
    agu: '08', agt: '08', agustus: '08', sep: '09', september: '09', okt: '10', oktober: '10',
    nov: '11', november: '11', des: '12', desember: '12'
  }
  const textDateMatch = str.match(/\b(\d{1,2})\s+([A-Za-z]{3,10})(?:\s+(\d{2,4}))?\b/)
  if (textDateMatch) {
    const d = textDateMatch[1].padStart(2, '0')
    const b = BULAN[textDateMatch[2].toLowerCase()]
    let y = textDateMatch[3]
    if (!y) {
      y = String(new Date().getFullYear())
    } else if (y.length === 2) {
      y = parseInt(y, 10) < 50 ? `20${y}` : `19${y}`
    }
    if (b) return `${y}-${b}-${d}`
  }

  return null
}

function parseIsoDateToLocal(isoStr: string): Date {
  const [y, m, d] = isoStr.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

function formatDateToIso(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function addDaysToIso(isoStr: string, days: number): string {
  const d = parseIsoDateToLocal(isoStr)
  d.setDate(d.getDate() + days)
  return formatDateToIso(d)
}

function normalizeYearIfStale(isoDate: string, currentYear: number): string {
  if (!isoDate) return isoDate
  const parts = isoDate.split('-')
  if (parts.length === 3) {
    const parsedYear = parseInt(parts[0], 10)
    // Jika tahun dari teks terpaut >= 2 tahun ke masa lalu (misal template bekas 2023 di tahun 2026),
    // sesuaikan ke tahun sekarang agar tidak tercatat ribuan hari rawat.
    if (currentYear - parsedYear >= 2) {
      return `${currentYear}-${parts[1]}-${parts[2]}`
    }
  }
  return isoDate
}

function extractWaHeaderDate(raw: string): string | null {
  const m = raw.match(/(?:^|\r?\n)(?:\[|)(\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?),?\s*\d{1,2}[:.]\d{2}/)
  if (!m?.[1]) return null
  return parseIndoDate(m[1])
}

function extractDates(raw: string, referenceDate?: string): { tgl_mrs: string; tgl_onset: string } {
  const now = new Date()
  const todayIso = formatDateToIso(now)
  const currentYear = now.getFullYear()

  let fallbackIso = todayIso
  if (referenceDate) {
    const refParsed = new Date(referenceDate)
    if (!Number.isNaN(refParsed.getTime())) {
      fallbackIso = formatDateToIso(refParsed)
    }
  } else {
    const waDate = extractWaHeaderDate(raw)
    if (waDate) fallbackIso = normalizeYearIfStale(waDate, currentYear)
  }

  let tgl_mrs = fallbackIso
  let tgl_onset = ''

  // A. Cari Tgl MRS eksplisit
  const mrsMatch = raw.match(/(?:tgl\s*mrs|mrs|tgl\s*masuk|masuk\s*rs)\s*[:-]?\s*([^\n,]+)/i) ||
                   raw.match(/masuk\s*(?:rs|rumah\s*sakit)?\s*(?:pada\s*tanggal|tgl)?\s*[:-]?\s*([^\n,]+)/i)
  if (mrsMatch) {
    const parsed = parseIndoDate(mrsMatch[1])
    if (parsed) {
      tgl_mrs = normalizeYearIfStale(parsed, currentYear)
    } else if (/kemarin/i.test(mrsMatch[1])) {
      tgl_mrs = addDaysToIso(todayIso, -1)
    }
  }

  // B. Cari Tgl Onset eksplisit
  const onsetExplicit = raw.match(/(?:tgl\s*onset|onset|awitan|kejadian)\s*[:-]?\s*([^\n,]+)/i)
  if (onsetExplicit) {
    const content = onsetExplicit[1].trim()
    const parsed = parseIndoDate(content)
    if (parsed) {
      tgl_onset = normalizeYearIfStale(parsed, currentYear)
    } else if (/kemarin/i.test(content)) {
      tgl_onset = addDaysToIso(tgl_mrs, -1)
    } else {
      // 1. Cek jam / menit / waktu akut di onset eksplisit (misal: "3 jam SMRS", "3 jam sebelum MRS", "tadi pagi")
      const hoursMatch = content.match(/(\d+(?:[.,]\d+)?)\s*(?:jam|jm)\s*(?:yang\s*lalu|yll|smrs|lalu|sebelum(?:\s*mrs|\s*masuk\s*rs)?)?/i) ||
                         content.match(/^(\d+(?:[.,]\d+)?)\s*(?:jam|jm)$/i)
      const minutesMatch = content.match(/(\d+)\s*(?:menit|mnt)\s*(?:yang\s*lalu|yll|smrs|lalu|sebelum(?:\s*mrs|\s*masuk\s*rs)?)?/i) ||
                           content.match(/^(\d+)\s*(?:menit|mnt)$/i)
      const tadiMatch = /hari\s*ini|tadi\s*pagi|tadi\s*malam|tadi\s*siang|tadi\s*sore|beberapa\s*jam/i.test(content)

      if (hoursMatch) {
        const hours = parseFloat(hoursMatch[1].replace(',', '.'))
        tgl_onset = hours >= 24 ? addDaysToIso(tgl_mrs, -Math.round(hours / 24)) : tgl_mrs
      } else if (minutesMatch || tadiMatch) {
        tgl_onset = tgl_mrs
      } else {
        // 2. Cek hari (misal: "3 hari yang lalu", "3 hari SMRS", "3 hari sebelum MRS")
        const daysMatch = content.match(/(\d+)\s*(?:hari|hr)\s*(?:yang\s*lalu|yll|smrs|lalu|sebelum(?:\s*mrs|\s*masuk\s*rs)?)?/i) ||
                          content.match(/^(\d+)\s*(?:hari|hr)$/i)
        // 3. Cek minggu
        const weeksMatch = content.match(/(\d+)\s*(?:minggu|mgg)\s*(?:yang\s*lalu|yll|smrs|lalu|sebelum(?:\s*mrs|\s*masuk\s*rs)?)?/i)
        // 4. Cek bulan
        const monthsMatch = content.match(/(\d+)\s*(?:bulan|bln)\s*(?:yang\s*lalu|yll|smrs|lalu|sebelum(?:\s*mrs|\s*masuk\s*rs)?)?/i)

        if (daysMatch) {
          tgl_onset = addDaysToIso(tgl_mrs, -parseInt(daysMatch[1], 10))
        } else if (weeksMatch) {
          tgl_onset = addDaysToIso(tgl_mrs, -parseInt(weeksMatch[1], 10) * 7)
        } else if (monthsMatch) {
          tgl_onset = addDaysToIso(tgl_mrs, -parseInt(monthsMatch[1], 10) * 30)
        }
      }
    }
  }

  // C. Jika belum ketemu onset eksplisit, deteksi dari narasi di Subjektif / RPS
  if (!tgl_onset) {
    // 1. Durasi jam atau menit (misal: "3 jam sebelum MRS", "3 jam SMRS", "bicara pelo sejak 2 jam yll", "onset 4.5 jam")
    const narrativeHours = raw.match(/(?:sejak|\b)(\d+(?:[.,]\d+)?)\s*(?:jam|jm)\s*(?:yang\s*lalu|yll|smrs|lalu|sebelum(?:\s*mrs|\s*masuk\s*rs)?)/i) ||
                           raw.match(/\bonset\s*[:<>=~]?\s*(\d+(?:[.,]\d+)?)\s*(?:jam|jm)\b/i) ||
                           raw.match(/(?:tiba-tiba|mendadak).*?(\d+(?:[.,]\d+)?)\s*(?:jam|jm)\s*(?:yang\s*lalu|yll|smrs|lalu|sebelum(?:\s*mrs|\s*masuk\s*rs)?)/i)

    const narrativeMinutes = raw.match(/(?:sejak|\b)(\d+)\s*(?:menit|mnt)\s*(?:yang\s*lalu|yll|smrs|lalu|sebelum(?:\s*mrs|\s*masuk\s*rs)?)/i)

    const narrativeTadi = /\b(?:sejak\s*tadi\s*(?:pagi|siang|sore|malam)|tadi\s*pagi|tadi\s*siang|tadi\s*sore|tadi\s*malam|beberapa\s*jam\s*(?:yang\s*lalu|yll|smrs|lalu|sebelum(?:\s*mrs|\s*masuk\s*rs)?))\b/i.test(raw)

    if (narrativeHours) {
      const hours = parseFloat(narrativeHours[1].replace(',', '.'))
      tgl_onset = hours >= 24 ? addDaysToIso(tgl_mrs, -Math.round(hours / 24)) : tgl_mrs
    } else if (narrativeMinutes || narrativeTadi) {
      tgl_onset = tgl_mrs
    } else {
      // 2. Durasi hari (misal: "sejak 3 hari yang lalu", "3 hari SMRS", "3 hari sebelum MRS", "H-3 SMRS")
      const daysNarrative = raw.match(/(?:sejak|\b)(\d+)\s*(?:hari|hr)\s*(?:yang\s*lalu|yll|smrs|lalu|sebelum(?:\s*mrs|\s*masuk\s*rs)?)/i) ||
                            raw.match(/sejak\s*(\d+)\s*(?:hari|hr)\b/i) ||
                            raw.match(/\bH[-+]?(\d+)\s*(?:smrs|mrs|sebelum\s*mrs)\b/i)

      // 3. Durasi minggu
      const weeksNarrative = raw.match(/(?:sejak|\b)(\d+)\s*(?:minggu|mgg)\s*(?:yang\s*lalu|yll|smrs|lalu|sebelum(?:\s*mrs|\s*masuk\s*rs)?)/i) ||
                             raw.match(/sejak\s*(\d+)\s*(?:minggu|mgg)\b/i)

      // 4. Kemarin
      const kemarinNarrative = /\b(?:sejak\s*kemarin|kemarin\s*(?:pagi|siang|sore|malam|jam|\d|sekitar|smrs)|1\s*hari\s*(?:smrs|sebelum\s*mrs))\b/i.test(raw)

      if (daysNarrative) {
        tgl_onset = addDaysToIso(tgl_mrs, -parseInt(daysNarrative[1], 10))
      } else if (weeksNarrative) {
        tgl_onset = addDaysToIso(tgl_mrs, -parseInt(weeksNarrative[1], 10) * 7)
      } else if (kemarinNarrative) {
        tgl_onset = addDaysToIso(tgl_mrs, -1)
      }
    }
  }

  // D. Fallback: jika terpaksa tidak ada keterangan onset sama sekali -> tgl_onset = tgl_mrs
  if (!tgl_onset) {
    tgl_onset = tgl_mrs
  }

  return { tgl_mrs, tgl_onset }
}

export function extractDemografi(
  raw: string,
  learnedRules: RegexRule[] = [],
  referenceDate?: string,
): {
  title: string
  nama_depan: string
  usia: string
  no_rm: string
  jaminan: Jaminan | ''
  tgl_mrs: string
  tgl_onset: string
} {
  let title = ''
  let nama_depan = ''
  let usia = ''
  let no_rm = ''
  let jaminan: Jaminan | '' = ''
  let detectedGender: 'L' | 'P' | '' = ''

  // 0. Prioritaskan urutan aturan belajar untuk fallback (Step 4), JANGAN timpa ekstraksi struktur baku di awal
  const userRules = learnedRules.filter((r) => (r as any).source === 'user')
  const otherRules = learnedRules.filter((r) => (r as any).source !== 'user')
  const prioritizedRules = [...userRules, ...otherRules]

  // Bersihkan konteks dokter/DPJP pada teks sementara khusus untuk ekstraksi nama pasien
  const identityRaw = raw
    .split(/\r?\n/)
    .filter((l) => !/^\s*(?:[*_~#]*\s*)?(?:dpjp|dokter(?:\s+(?:jaga|konsulen|spesialis|penanggung\s*jawab))?|konsulen|raber|yth\.?|pengirim|pemeriksa)\b/i.test(l))
    .join('\n')
    .replace(/\b(?:dpjp|dokter(?:\s+(?:jaga|konsulen|spesialis|penanggung\s*jawab))?|konsulen|raber|yth\.?|pasien(?:\s+milik)?)\s*[:=–-]?\s*(?:drg?\.?\s*)?[A-Za-z][A-Za-z'.,\s]{1,40}(?=[,\n/]|$)/gi, ' ')
    .replace(/\bdrg?\.\s+[A-Za-z][A-Za-z'.-]*(?:[ \t]+[A-Za-z'.-]+){0,3}(?:\s*,\s*Sp\.?\s*[A-Za-z]+)?/gi, ' ')

  // 1. Analisis Baris Berisi Garis Miring (Format Konsul Pasien Indonesia):
  // Menangani semua variasi:
  // - "*A/n Tn. Sukani / 75 tahun / BPJS Kelas 3 Aktif*"
  // - "A/n Tn. Suroso / 67 tahun / BPJS PBI"
  // - "Tn. Budi / 47 th / L / BPJS"
  // - "Tn. Budi / L / 47 th / BPJS"
  // - "Ny. Siti / 50 th / BPJS"
  // - "L / 62 th / BPJS" (baris ini hanya gender & usia & jaminan, BUKAN nama)
  // - "62 th / L / BPJS"
  // - "By. Ny. Siti / 3 hari / P / Umum"
  const lines = identityRaw.split(/\r?\n/)
  for (const line of lines) {
    const rawClean = line.replace(/[*_~#]/g, '').trim()
    if (!rawClean.includes('/')) continue
    // Abaikan baris url atau header chat WhatsApp ber-timestamp
    if (/(?:^|\s)\[\d{1,2}[/-]\d{1,2}/.test(line) || /https?:\/\//i.test(line)) continue
    if (/\b(?:dpjp|dokter|drg?\.|konsulen|raber|pengirim|pemeriksa|yth\.?|sejawat)\b/i.test(rawClean)) continue
    // Abaikan baris terapi, advis, instruksi, jawaban konsul, SOAP header dengan slash (S/, O/, A/, P/ kecuali A/n), pemfis (+/+ atau -/-), dan baris bertanda bullet/dosis
    if (
      /^\s*(?:[•\-+]|\d+\.|\b(?:a(?!\s*\/\s*n\b)|p|ptx|pdx|tx|dx|s|o|th|terapi|instruksi|advis|advice|jawaban|balasan|rencana|hobe|ivfd|inj|inf|po|drip|bolus|tab|syr|pulv|lab|thorax|cor|pulmo|ct|ekg|gda|gds)\b\s*[:.\-=])/i.test(rawClean) ||
      /^\s*(?:[*_~#]*\s*)?(?:s|o|a(?!\s*\/\s*n\b)|p|ptx|pdx|pmx|pex|dx|tx|rx)\s*\//i.test(rawClean) ||
      /^\s*(?:jawaban|balasan|advis|instruksi|laporan)\s*(?:[\/\-]\s*(?:advis|jawaban|konsul|instruksi|dokter)|\s+dokter|\s+dpjp)/i.test(rawClean) ||
      /[+\-]\s*\/\s*[+\-]/.test(rawClean) ||
      /\b(?:mg|mcg|tpm|gtt|iu|lpm|kolf|amp|vial|kp|prn)\b/i.test(rawClean)
    ) {
      continue
    }
    // Abaikan baris tanda vital / TTV misal "TD 120/80", "Suhu(C) : 36.5", "TTV: ...", "Nadi: 80"
    if (
      /^\s*(?:td|tensi|vital\s*sign|ttv|suhu|temp|nadi|hr|rr|spo2)\b/i.test(rawClean) ||
      /\b(?:suhu|temp|nadi|hr|heart\s*rate|rr|respirasi|spo2|gcs)\s*[:=]/i.test(rawClean) ||
      /^\s*(?:td|tensi|vital\s*sign)?\s*[:=]?\s*\d{2,3}\/\d{2,3}\b/i.test(rawClean)
    ) {
      continue
    }

    // Bersihkan prefiks pengantar seperti "A/n", "a.n.", "atas nama", "pasien igd a/n", dll.
    const cleanLine = rawClean.replace(/^(?:(?:pasien\s+(?:igd|bangsal|ruangan|[A-Za-z0-9\s]+?)\s+)?(?:atas\s*nama|a\s*[\/.]\s*n|an\.)\s*[:=–-]?\s*)/i, '').trim()

    // Normalisasi segmen: bersihkan sisa "n " jika ada "a/" yang terpisah slash, atau prefiks "a/n" di dalam segmen
    const segments = cleanLine
      .split('/')
      .map((s) => s.trim().replace(/^(?:(?:atas\s*nama|a\s*[\/.]\s*n|an\.|n)\s+)/i, '').trim())
      .filter(Boolean)
    if (segments.length < 2) continue

    for (const seg of segments) {
      // A. Cek apakah segmen ini Jenis Kelamin
      if (isGenderToken(seg)) {
        if (!detectedGender) detectedGender = parseGender(seg)
        continue // PASTI BUKAN NAMA
      }

      // B. Cek apakah segmen ini Usia (dengan satuan eksplisit atau konteks identitas kuat)
      const ageMatch = seg.match(/\b(\d{1,3})\s*(?:th|thn|tahun|bln|bulan|hari|yo)\b/i)
      if (ageMatch && !usia) {
        const num = parseInt(ageMatch[1], 10)
        if (num > 0 && num <= 125) {
          usia = `${num} th`
          continue // PASTI BUKAN NAMA
        }
      }

      // Angka polos tanpa unit hanya boleh diakui usia jika baris memiliki indikator identitas jelas
      const hasStrongIdentityContext =
        /^(?:Tn|Ny|Sdri|Sdr|An|By)\b/i.test(cleanLine) ||
        /\b(?:bpjs|jkn|kis|umum|asuransi|inhealth)\b/i.test(cleanLine) ||
        /\b(?:laki-laki|perempuan|pria|wanita|\b[LP]\b)/i.test(cleanLine)
      if (hasStrongIdentityContext && !usia) {
        const bareNumberMatch = seg.match(/^(\d{1,3})$/)
        if (bareNumberMatch) {
          const num = parseInt(bareNumberMatch[1], 10)
          if (num > 0 && num <= 125) {
            usia = `${num} th`
            continue
          }
        }
      }

      // C. Cek apakah segmen ini Jaminan / Asuransi
      const jmMatch = seg.match(/\b(BPJS(?:[\s\w]*)|JKN|KIS|PBI|Non-PBI|Umum|Asuransi|Inhealth)\b/i)
      if (jmMatch && !jaminan) {
        const jm = jmMatch[1].toUpperCase()
        if (jm.includes('BPJS') || jm.includes('JKN') || jm.includes('KIS') || jm.includes('PBI')) jaminan = 'BPJS'
        else if (jm.includes('UMUM')) jaminan = 'Umum'
        else if (jm.includes('ASURANSI') || jm.includes('INHEALTH')) jaminan = 'Asuransi'
        continue // PASTI BUKAN NAMA
      }

      // D. Cek apakah segmen ini No RM
      const rmSegMatch = seg.match(/\b(?:no\.?\s*rm|rm)?\s*([0-9]{2}[-./][0-9]{2}[-./][0-9]{2}|[0-9]{4,10})\b/i)
      if (rmSegMatch && !no_rm && /[-./]|\d{5,}/.test(rmSegMatch[1])) {
        no_rm = rmSegMatch[1].trim()
        continue // PASTI BUKAN NAMA
      }

      // E. Jika belum ada nama, uji apakah segmen ini adalah Nama Pasien
      if (!nama_depan) {
        // Prioritaskan gelar pasien eksplisit di dalam segmen (mis. "Asslmualaikum dokter bade lapor OB Tn.Meseni" -> "Tn." + "Meseni")
        const embeddedPatientTitle = seg.match(/\b(Tn|Ny|Sdri|Sdr|An|By)(?:\.\s*|\s+)([A-Za-z][A-Za-z'.-]*(?:[ \t]+[A-Za-z'.-]+){0,3})/i)
        const titleCheck = embeddedPatientTitle || seg.match(/^(Tn|Ny|Sdri|Sdr|An|By)(?:\.\s*|\s+)(.+)$/i)
        let candidateGelar = ''
        let candidateNama = seg

        if (titleCheck) {
          candidateGelar = titleCheck[1].toLowerCase()
          candidateNama = titleCheck[2].trim()
        } else {
          // Abaikan segmen yang jelas merupakan salam / pengantar konsul ke dokter
          if (/\b(?:ass?alam|ass?lm|selamat\s*(?:pagi|siang|sore|malam)|bade\s*lapor|izin\s*lapor|ijin\s*lapor|mohon\s*(?:advis|advice|konsul)|dokter\s+bade)\b/i.test(seg)) {
            continue
          }
          // Bersihkan prefix label seperti "Nama:", "Pasien:", "Px:"
          candidateNama = candidateNama.replace(/^(?:nama(?:\s*pasien)?|pasien|px|identitas)\s*[:-]?\s*/i, '').trim()
        }

        // Jika segmen masih mengandung info umur / jaminan di belakang (misal "Sukani 75 th"), rapikan
        candidateNama = candidateNama.replace(/\b(?:\d{1,3}\s*(?:th|thn|tahun|yo)|bpjs|jkn|kis|umum|asuransi)\b.*$/i, '').trim()

        // Validasi kelayakan nama: bukan gender token, bukan keyword medis/header/vital sign
        if (
          isValidPatientName(candidateNama) &&
          !isGenderToken(candidateNama)
        ) {
          if (candidateGelar) {
            title = candidateGelar.charAt(0).toUpperCase() + candidateGelar.slice(1) + '.'
          }
          nama_depan = candidateNama.replace(/[/,*_–—|]/g, '').trim()
        }
      }
    }
  }

  // 2. Coba cari label nama eksplisit: "Nama: ...", "Pasien: ...", "Identitas: ...", "Px: ...", "A/n ...", "Atas Nama ..."
  // Wajib memakai tanda pemisah (:=–-) setelah nama/pasien/px/identitas agar kalimat "izin lapor pasien dr. Andrian" tidak tertangkap
  if (!nama_depan) {
    const labelMatch =
      identityRaw.match(/(?:(?:pasien\s+(?:igd|bangsal|ruangan|[A-Za-z0-9\s]+?)\s+)?(?:atas\s*nama|a\s*[/.]\s*n|an\.))\s*[:=–-]?\s*([A-Za-z][A-Za-z'.\s]{1,40}?)(?=\s*(?:,|\n|usia|umur|rm|\/|$))/i) ||
      identityRaw.match(/(?:nama(?:\s*pasien)?|identitas|pasien|px)\s*[:=–-]\s*([A-Za-z][A-Za-z'.\s]{1,40}?)(?=\s*(?:,|\n|usia|umur|rm|\/|$))/i)
    if (labelMatch) {
      const candidate = labelMatch[1].trim()
      const titleCheck = candidate.match(/^(Tn|Ny|Sdri|Sdr|An|By)\.?\s+(.+)$/i)
      const pureCandidate = titleCheck ? titleCheck[2].trim() : candidate
      if (isValidPatientName(pureCandidate) && !isGenderToken(pureCandidate) && !isLikelyDoctorMentionInRaw(raw, pureCandidate)) {
        if (titleCheck) {
          const lower = titleCheck[1].toLowerCase()
          title = lower.charAt(0).toUpperCase() + lower.slice(1) + '.'
          nama_depan = pureCandidate
        } else {
          nama_depan = pureCandidate
        }
      }
    }
  }

  // 3. Fallback nama dengan gelar di baris mandiri (mis. "Tn. Budi", "Ny. Siti")
  if (!nama_depan) {
    for (const line of lines) {
      if (/dokter\s*(?:jaga|spesialis|ruangan|igd|konsulen|dpjp)|pemeriksa\s*:|asal\s*rujukan|mohon\s*ijin|mohon\s*izin/i.test(line)) continue
      if (/(?:^|\s)\[\d{1,2}[/-]\d{1,2}/.test(line)) continue // skip timestamp lines
      // Abaikan baris terapi, advis, instruksi, dan baris bertanda bullet/dosis
      if (
        /^\s*(?:[•\-+]|\d+\.|\b(?:a|p|ptx|pdx|tx|dx|s|o|th|terapi|instruksi|advis|rencana|hobe|ivfd|inj|inf|po|drip|bolus|tab|syr|pulv|lab|thorax|cor|pulmo|ct|ekg|gda|gds)\b\s*[:\.\-=])/i.test(line) ||
        /\b(?:mg|mcg|tpm|gtt|iu|lpm|kolf|amp|vial|kp|prn)\b/i.test(line)
      ) {
        continue
      }

      const titleMatch = line.match(/[*_~#]*\s*\b(Tn|Ny|Sdri|Sdr|An|By)(?:\.\s*|\s+)([A-Za-z'.-]+(?:[ \t]+[A-Za-z'.-]+){0,3})/i)
      if (titleMatch) {
        const rawGelar = titleMatch[1].toLowerCase()
        const candidateName = titleMatch[2].replace(/[/,*_–—|]/g, '').trim()
        if (
          isValidPatientName(candidateName) &&
          !isGenderToken(candidateName) &&
          !/^(?:jaga|spesialis|ruangan|pemeriksa|bella|konsul|igd|rawat|bangsal|dokter|bade|lapor)/i.test(candidateName)
        ) {
          title = rawGelar.charAt(0).toUpperCase() + rawGelar.slice(1) + '.'
          nama_depan = candidateName
          break
        }
      }
    }
  }

  // 3b. Fallback nama mandiri (2-4 kata tanpa gelar/label) di bagian atas sebelum SOAP S/O/A/P
  if (!nama_depan) {
    for (const line of lines) {
      const cleanStandalone = line.replace(/[*_~#]/g, '').trim()
      if (!cleanStandalone) continue
      if (/^(?:s|o|a|p|ptx|pdx|dx|tx)\s*[:/]/i.test(cleanStandalone)) break
      if (/(?:^|\s)\[\d{1,2}[/-]\d{1,2}/.test(cleanStandalone)) continue
      if (/^(?:selamat|ass?alam|halo|yth|mohon|terima\s*kasih|jawaban|advis|balasan|dokter|dr\.?)/i.test(cleanStandalone)) continue
      if (/\b(?:datang|mengeluh|keluhan|nyeri|sesak|demam|lemas|pusing|mual|muntah|kejang|batuk|diare|sejak|riwayat|bpjs|umum|\d+\s*(?:th|thn|tahun|mg|tpm))\b/i.test(cleanStandalone)) continue
      const words = cleanStandalone.split(/\s+/).filter(Boolean)
      if (words.length >= 2 && words.length <= 4 && isValidPatientName(cleanStandalone) && !isGenderToken(cleanStandalone)) {
        nama_depan = cleanStandalone
        break
      }
    }
  }

  // 4. Fallback aturan regex belajar jika belum ditemukan
  if (!nama_depan) {
    const fallbackLearned = applyLearnedScalar(identityRaw, 'nama_depan', prioritizedRules)
    if (fallbackLearned && isValidPatientName(fallbackLearned) && !isGenderToken(fallbackLearned) && !isLikelyDoctorMentionInRaw(raw, fallbackLearned)) {
      nama_depan = fallbackLearned
    }
  }

  // 5. Gender eksplisit fallback jika belum terdeteksi dari slash
  if (!detectedGender) {
    const genderMatch = raw.match(/\b(?:jk|jenis\s*kelamin|sex)\s*[:-]?\s*([A-Za-z-]+)\b/i) ||
                        raw.match(/\b(laki(?:-laki)?|pria|perempuan|wanita)\b/i)
    if (genderMatch) {
      detectedGender = parseGender(genderMatch[1])
    }
  }

  // 6. Usia fallback
  if (!usia) {
    const usiaMatch = raw.match(/\b(?:usia|umur)?\s*(\d{1,3})\s*(?:th|thn|tahun|yo)\b/i) || raw.match(/\b(?:usia|umur)\s*[:-]?\s*(\d{1,3})\b/i)
    usia = usiaMatch && usiaMatch[1] ? `${usiaMatch[1]} th` : applyLearnedScalar(raw, 'usia', prioritizedRules)
  }

  // 7. No RM fallback
  if (!no_rm) {
    const rmMatch = raw.match(/(?:no\.?\s*rm|no\.?\s*rekam\s*medis|rm)\s*[:-]?\s*([\d-/]{4,20})/i)
    if (rmMatch) {
      no_rm = rmMatch[1].trim()
    } else {
      no_rm = applyLearnedScalar(raw, 'no_rm', prioritizedRules)
    }
  }

  // 8. Jaminan fallback
  if (!jaminan) {
    const jaminanMatch = raw.match(/\b(BPJS(?:[\s\w]*)|JKN|KIS|Umum|Asuransi)\b/i)
    if (jaminanMatch) {
      const jm = jaminanMatch[1].toUpperCase()
      if (jm.includes('BPJS') || jm.includes('JKN') || jm.includes('KIS')) jaminan = 'BPJS'
      else if (jm.includes('UMUM')) jaminan = 'Umum'
      else if (jm.includes('ASURANSI')) jaminan = 'Asuransi'
    }
    if (!jaminan) {
      jaminan = (applyLearnedScalar(raw, 'jaminan', prioritizedRules) as Jaminan | '') || ''
    }
  }

  // 9. Tanggal MRS & Tanggal Onset
  const { tgl_mrs, tgl_onset } = extractDates(raw, referenceDate)

  // 10. PROTEKSI MUTLAK: Nama Depan TIDAK BOLEH Gender Token, Tanda Vital, Nama Dokter/DPJP, atau Karakter Non-Nama!
  if (!isValidPatientName(nama_depan) || isLikelyDoctorMentionInRaw(raw, nama_depan)) {
    if (isGenderToken(nama_depan) && !detectedGender) {
      detectedGender = parseGender(nama_depan)
    }
    nama_depan = ''
  }

  // 11. Infer Title jika belum ada dan gender diketahui
  if (!title && detectedGender) {
    const numUsia = usia ? parseInt(usia, 10) : 0
    const isAnak = numUsia > 0 && numUsia < 15
    if (detectedGender === 'L') {
      title = isAnak ? 'An.' : 'Tn.'
    } else if (detectedGender === 'P') {
      title = isAnak ? 'An.' : 'Ny.'
    }
  }

  return { title, nama_depan, usia, no_rm, jaminan, tgl_mrs, tgl_onset }
}

/* Sintesis pola regex otomatis saat dokter merevisi isian form secara manual */
export function synthesizeRegexRule(
  raw: string,
  field: RegexField,
  targetValue: string
): { field: RegexField; pattern: string; flags: string } | null {
  if (!raw || !targetValue || !targetValue.trim()) return null
  const cleanTarget = targetValue.trim()
  if (field === 'nama_depan' && (isGenderToken(cleanTarget) || !isValidPatientName(cleanTarget) || isLikelyDoctorMentionInRaw(raw, cleanTarget))) {
    return null
  }

  const rawLower = raw.toLowerCase()
  const targetLower = cleanTarget.toLowerCase()
  const idx = rawLower.indexOf(targetLower)
  if (idx === -1) return null

  // Temukan awal dan akhir baris tempat targetValue ditemukan
  const lineStart = raw.lastIndexOf('\n', idx) + 1
  const lineEndIdx = raw.indexOf('\n', idx + cleanTarget.length)
  const lineEnd = lineEndIdx === -1 ? raw.length : lineEndIdx

  const lineBefore = raw.slice(lineStart, idx)
  const lineAfter = raw.slice(idx + cleanTarget.length, lineEnd)

  // Pola 1: Konteks prefix di depan targetValue pada baris yang sama
  // Misal "Px : Suwandi" atau "Nama Pasien: Suwandi" atau "*Identitas:* Suwandi"
  const cleanPrefix = lineBefore
    .replace(/^[-*•~#\s]+/, '') // buang bullet / markdown di awal
    .replace(/[:=–—\s]+$/, '') // buang titik dua / strip / spasi di ujung
    .trim()

  if (cleanPrefix.length >= 2) {
    const escapedPrefix = cleanPrefix
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\s+/g, '\\s+')

    let pattern = ''
    if (field === 'nama_depan') {
      pattern = `(?:^|[\\r\\n])[ *_~#]*(?:${escapedPrefix})\\s*[:=–—]?\\s*([A-Za-z][A-Za-z'.,\\s]{1,40}?)(?=[/\\r\\n,]|$)`
    } else if (field === 'no_rm') {
      pattern = `(?:^|[\\r\\n])[ *_~#]*(?:${escapedPrefix})\\s*[:=–—]?\\s*([\\d\\-/]{4,20})`
    } else if (field === 'usia') {
      pattern = `(?:^|[\\r\\n])[ *_~#]*(?:${escapedPrefix})\\s*[:=–—]?\\s*(\\d{1,3}(?:\\s*(?:th|thn|tahun|bln|bulan|hari|yo))?)`
    }

    if (pattern) {
      try {
        const reg = new RegExp(pattern, 'i')
        const m = raw.match(reg)
        if (m?.[1] && m[1].trim().toLowerCase() === targetLower) {
          return { field, pattern, flags: 'i' }
        }
      } catch {
        // pattern invalid, lewati
      }
    }
  }

  // Pola 2: Target berada di awal baris bergaris miring
  // Misal "Suwandi / L / 62 th"
  if (lineAfter.trim().startsWith('/')) {
    let pattern = ''
    if (field === 'nama_depan') {
      pattern = `(?:^|[\\r\\n])[ *_~#]*([A-Za-z][A-Za-z'.,\\s]{1,40}?)(?=\\s*\\/\\s*(?:[LP]|Laki|Perempuan|\\d{1,3}))`
    }
    if (pattern) {
      try {
        const reg = new RegExp(pattern, 'i')
        const m = raw.match(reg)
        if (m?.[1] && m[1].trim().toLowerCase() === targetLower) {
          return { field, pattern, flags: 'i' }
        }
      } catch {
        // pattern invalid, lewati
      }
    }
  }

  return null
}

interface RawSections {
  S: string[]
  O_pemfis: string[]
  O_penunjang: string[]
  A: string[]
  P: string[]
}

const SECTION_HEADER_PATTERNS: { regex: RegExp; section: keyof RawSections }[] = [
  // S (Subjektif) - mendukung Subjektif, Subjektive, Subyektif, Subyektive, Subjective, Subjectif, RPS, Anamnesis, S/, S:, *S/*, *S:*
  {
    regex: /^\s*(?:[*_~#]*\s*)?(?:S(?=\s*[:/\-–—*]|\s*$)|Subjektif|Subjektive|Subyektif|Subyektive|Subjective|Subjectif|Anamnesis|Keluhan\s*Utama|Keluhan(?=\s*[:/\-–—*]|\s*$)|RPS(?=\s*[:/\-–—*]|\s*$))\b[*_~#:\s\-–—/]*\s*(.*)$/i,
    section: 'S',
  },
  // O - Penunjang Khusus (Lab, Radiologi, Ro Thorax, EKG, CT-Scan, dll.)
  {
    regex: /^\s*(?:[*_~#]*\s*)?(?:(?:Yth[.,\s]+(?:dr\.?\s*)?TS[.,\s]+)?(?:Hasil\s*)?(?:Pemeriksaan\s*|Bacaan\s*)?(?:Penunjang|Pemeriksaan\s*Penunjang|Hasil\s*Penunjang|Hasil\s*Lab|Laboratorium|Lab|GDA|GDS|GDP|GD2PP|GD\s*stick|GD\s*stik|Gula\s*Darah(?:\s*(?:Stick|Stik|Sewaktu|Acak|Puasa))?|Radiologi|CT[\s-]?Scan|MSCT|MRI|USG|Echo(?:cardiografi)?|EKG|ECG|BGA|AGD|Foto\s*Rontgen|Foto\s*(?:Thorax|Thoraks|Toraks|Torax)|Ro\s*(?:Thorax|Thoraks|Toraks|Torax)|Rontgen\s*(?:Thorax|Thoraks|Toraks|Torax)|(?:Thorax|Thoraks|Toraks|Torax)\s*Foto|X[\s-]?Ray(?:\s*(?:Thorax|Thoraks|Toraks|Torax))?|Darah\s*Lengkap|Urinalisis))\b[*_~#:\s\-–—/]*\s*(.*)$/i,
    section: 'O_penunjang',
  },
  // O - Pemfis / Objektif Umum - mendukung O/, O:, *O/*, *O:*
  {
    regex: /^\s*(?:[*_~#]*\s*)?(?:O(?=\s*[:/\-–—*]|\s*$)|Objektif|Objektive|Obyektif|Obyektive|Objective|Pemeriksaan\s*Fisik|Pemfis|Status\s*Generalis|Status\s*Neurologi|Status\s*Neurologis|Pemeriksaan(?=\s*[:/\-–—*]|\s*$))\b[*_~#:\s\-–—/]*\s*(.*)$/i,
    section: 'O_pemfis',
  },
  // A (Assessment) - mendukung A/, A:, *A/*, *A:*, Dx, WD/, DD/ dan cegah kecocokan terhadap "A/n" (Atas Nama) atau "a.n"
  {
    regex: /^\s*(?:[*_~#]*\s*)?(?:Assessment|Assesment|Asesmen|Diagnosis|Diagnosa|Dx|WD\/?|DD\/?|Impresi\s*Klinis|A(?!\s*[\/.]\s*n\b)(?=\s*[:/\-–—*]|\s*$))\b[*_~#:\s\-–—/]*\s*(.*)$/i,
    section: 'A',
  },
  // P (Planning / Advis) - mendukung P/, P:, *P/*, *P:*, PDx, PTx, PMx, PEx, Advis, Rekomendasi
  {
    regex: /^\s*(?:[*_~#]*\s*)?(?:P(?=\s*[:/\-–—*]|\s*$)|Plan|Planning|PDx|PTx|PMx|PEx|Tatalaksana|Penatalaksanaan|Terapi|Tx|Rencana|Advis|Rekomendasi)\b[*_~#:\s\-–—/]*\s*(.*)$/i,
    section: 'P',
  },
]

const UNHEADED_TTV_RE =
  /^\s*(?:[*_~#]*\s*)?(?:(?:TD|Tensi|HR|Nadi|RR|SpO2|GCS|KU|Keadaan\s*Umum|Kesadaran)\s*[:=]|(?:TD|Tensi)\s+\d{2,3}\/\d{2,3}\b|GCS\s+(?:E\s*[:=-]?\s*[1-4]|[1-4]\s*[-/.\s]?\s*(?:[1-5xX]|ett|afasia)\s*[-/.\s]?\s*[1-6]|1[0-5]|[3-9])\b|(?:HR|Nadi|RR|Resp|SpO2|Saturasi)\s+\d{1,3}\b|(?:KU|Keadaan\s*Umum)\s+(?:baik|cukup|sedang|lemah|tampak\s+sakit|buruk|jelek|berat|kritis)\b|Kesadaran\s+(?:cm|compos\s*mentis|apatis|somnolen|stupor|sopor|soporokoma|delirium|koma)\b)/i

const ANAMNESIS_TEMPORAL_RE = /\b(?:sejak|smrs|yll|riwayat|jam\s+lalu|hari\s+lalu|keluhan)\b/i

const UNHEADED_PEMFIS_DETAIL_RE =
  /^\s*(?:[*_~#]*\s*)?(?:K\/L|Kepala|Leher|Cor|Jantung|Thorax|Pulmo|Paru|Abdomen|Abd|Ekstremitas|Ext|Akral|Motorik|Kekuatan|MMT|Tonus|Pupil|PBI|RCL|RCTL|Meningeal|TRM|Kaku\s*kuduk|Babinski|Chaddock|Hoffman|Refleks|R\.?\s*Fisio|R\.?\s*Pato|N\.?\s*Cranialis|Sensorik|Otonom|Autonom|Lateralisasi)\b\s*[:=]/i

const UNHEADED_LAB_RE =
  /^\s*(?:[*_~#]*\s*)?(?:Hb|Hemoglobin|Hct|Ht|Leuko(?:sit)?|WBC|Trombosit|Plt|Eritrosit|RBC|GDA|GDS|GDP|HbA1c|Ureum|Ur|Kreatinin|Cr|Ur\/Cr|SGOT|SGPT|OT\/PT|Elektrolit|Na|K|Cl|Na\/K\/Cl|Albumin|CRP|PCT|Troponin|D-?dimer|BGA|AGD|pH|pCO2|pO2|HCO3)\s*[:=]/i

const DEMOGRAPHIC_SLASH_LINE_RE =
  /(?:a\s*[\/.]\s*n|atas\s*nama|bpjs|jkn|kis|umum|asuransi|\b\d{1,3}\s*(?:th|thn|tahun|yo)\b)/i

export function splitConsultAndAdvis(rawText: string): { consult: string; advis: string } {
  if (!rawText) return { consult: '', advis: '' }

  const stripFillerLines = (text: string) =>
    text
      .split(/\r?\n/)
      .map((line) => line.replace(GREETING_INTRO_PREFIX_RE, '').trim())
      .filter((line) => line && !CHAT_FILLER_LINE_RE.test(line))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()

  const cleanAdvis = (text: string) => {
    let cleaned = text.trim()
    cleaned = cleaned.replace(/^[*_~#\s-]*(?:Jawaban\s*\/?\s*)?Advis\s*(?:Dokter)?[*_~#:\s-]*(?:\r?\n|$)/i, '').trim()
    cleaned = cleaned.replace(/^(?:[\s*_~#:-]*\r?\n)+/, '').trim()
    cleaned = cleaned.replace(/^[*\s]+|[*\s]+$/g, '').trim()
    return stripFillerLines(cleaned)
  }

  // 1. Tag pemisah eksplisit dari gateway / server: "---" atau "*Jawaban / Advis Dokter:*"
  const explicitMarker = rawText.match(/\n\s*---\s*\n\s*(?:[*_~#]*\s*(?:Jawaban\s*\/?\s*)?Advis\s*(?:Dokter)?[*_~#:\s-]*)/i)
  if (explicitMarker && explicitMarker.index !== undefined) {
    return {
      consult: stripFillerLines(rawText.slice(0, explicitMarker.index)),
      advis: cleanAdvis(rawText.slice(explicitMarker.index + explicitMarker[0].length)),
    }
  }

  // 2. Pemisah "Mohon advis..." diikuti oleh jawaban dokter "A:" atau "PTx:"
  const mohonAdvisMatch = rawText.match(/\n(Mohon\s*(?:advis|advice|tatalaksana|petunjuk|arahan)[^\n]*)\n+([\s\S]*)/i)
  if (mohonAdvisMatch && mohonAdvisMatch.index !== undefined) {
    const afterMohon = mohonAdvisMatch[2].trim()
    if (afterMohon.length > 0) {
      const doctorReplyMatch = afterMohon.match(/(?:^|\n)\s*(\*?(?:A|Assessment|Asesmen|Dx|Diagnosis|PTx|PDx|Planning|Plan|Terapi|Tx|Advis|Instruksi)\s*[:/][\s\S]*)/i)
      if (doctorReplyMatch && doctorReplyMatch.index !== undefined) {
        const offset = doctorReplyMatch[0].startsWith('\n') ? 1 : 0
        const replyStart = doctorReplyMatch.index + offset
        const preDoctorText = afterMohon.slice(0, replyStart).trim()
        const actualAdvis = afterMohon.slice(replyStart).trim()

        const consultEnd = mohonAdvisMatch.index + mohonAdvisMatch[1].length + 1
        const fullConsult = preDoctorText
          ? `${rawText.slice(0, consultEnd).trim()}\n\n${preDoctorText}`
          : rawText.slice(0, consultEnd).trim()

        return {
          consult: stripFillerLines(fullConsult),
          advis: cleanAdvis(actualAdvis),
        }
      }

      const consultEnd = mohonAdvisMatch.index + mohonAdvisMatch[1].length + 1
      return {
        consult: stripFillerLines(rawText.slice(0, consultEnd)),
        advis: cleanAdvis(afterMohon),
      }
    }
  }

  // 3. Deteksi balasan sekunder "A:" / "PTx:" / "P:" / "Advis:" setelah seksi Planning pertama
  const secondReply = rawText.match(/(?:^|\n)\s*(?:P|Plan|Planning|PTx|Terapi|Tx)\s*[:/][\s\S]*?\n\s*\n\s*((?:\*?(?:A|Assessment|Asesmen|PTx|P|Plan|Planning|Advis)\s*[:/])[\s\S]+)/i)
  if (secondReply && secondReply.index !== undefined) {
    const splitIdx = rawText.lastIndexOf(secondReply[1])
    if (splitIdx > 0) {
      return {
        consult: stripFillerLines(rawText.slice(0, splitIdx)),
        advis: cleanAdvis(rawText.slice(splitIdx)),
      }
    }
  }

  return { consult: stripFillerLines(rawText), advis: '' }
}

function sectionize(raw: string): RawSections {
  // Bersihkan header chat WhatsApp (misal "[9/23, 15:03] Andrian: A:" -> "\nA:")
  const cleanRaw = raw.replace(WA_HEADER_REGEX, '\n')

  const sections: RawSections = { S: [], O_pemfis: [], O_penunjang: [], A: [], P: [] }
  let current: keyof RawSections | null = null
  let hasEncounteredPlanning = false

  const lines = cleanRaw.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line) continue

    // Abaikan baris tanda baca liar atau garis pemisah (*, ---, ***, ///)
    if (/^[*_~#:\s\-–—/]+$/.test(line)) continue

    // Abaikan kalimat basa-basi konsultasi & pengantar lampiran foto
    if (CHAT_FILLER_LINE_RE.test(line)) continue
    if (NOISE_PHRASES.test(line) && !current) continue
    if (/^mohon\s*(?:advis|tatalaksana|petunjuk|arahan)/i.test(line)) continue
    if (/^---\s*$/i.test(line)) continue
    if (/^\*?(?:Jawaban|Advis|Balasan)\s*(?:\/?\s*Advis)?\s*(?:Dokter)?\*?[:\s]*$/i.test(line)) continue

    // Cek apakah baris ini adalah Suhu (Temperatur) di tanda vital, bukan seksi S
    const isTemp = IS_TEMPERATURE_LINE.test(line)

    // Skor klinis & neurologi (EWS, NIHSS, Siriraj/SSS, ICH Score, Graeb, dll.) masuk O_pemfis, bukan penunjang
    if (!isTemp && isStandaloneClinicalScoreLine(line) && current !== 'P' && current !== 'A') {
      if (!current || current === 'S' || current === 'O_penunjang') current = 'O_pemfis'
      sections.O_pemfis.push(line)
      continue
    }

    // Cek apakah baris ini adalah header seksi SOAP
    let matchedSection: keyof RawSections | null = null
    let inlineContent = ''
    let headerLabel = ''

    if (!isTemp) {
      for (const { regex, section } of SECTION_HEADER_PATTERNS) {
        if (section === 'O_penunjang' && (current === 'P' || current === 'A')) {
          continue
        }
        const match = line.match(regex)
        if (match) {
          // Guard ekstra: huruf tunggal "S" tidak boleh mencocokkan temperatur
          if (section === 'S') {
            const afterHeader = match[1]?.trim() || ''
            if (/^\d{1,2}(?:[.,]\d+)?\s*(?:°?C|c|celcius)?\b/i.test(afterHeader) || /^(?:febris|afebris)\b/i.test(afterHeader)) {
              continue
            }
          }
          matchedSection = section
          inlineContent = match[1] ? match[1].replace(/^[*_~#:\s\-–—/]+|[*_~#:\s\-–—/]+$/g, '').trim() : ''
          headerLabel = line.replace(/[:\-–—/].*$/, '').trim()
          break
        }
      }
    }

    if (matchedSection) {
      // PRIORITAS REVISI / ADVIS DOKTER SPESIALIS:
      // Jika seksi Planning (P) sudah pernah terisi sebelumnya, dan kemudian muncul
      // Assessment (A) atau Planning (P) baru: ini adalah balasan/advis konsultan spesialis.
      // Kosongkan draft awal IGD dan prioritaskan advis definitif spesialis!
      if (hasEncounteredPlanning && (matchedSection === 'A' || matchedSection === 'P')) {
        if (matchedSection === 'A') {
          sections.A = []
          sections.P = []
        }
      }

      const isSingleInlineLabParam =
        matchedSection === 'O_penunjang' &&
        Boolean(inlineContent) &&
        /^(?:GDA|GDS|GDP|GD2PP|GD\s*stick|GD\s*stik|Gula\s*Darah.*|HbA1c)$/i.test(headerLabel)

      if (!isSingleInlineLabParam) {
        current = matchedSection
      }
      if (current === 'P') {
        hasEncounteredPlanning = true
        // Jika header berupa sub-header khusus (misal "PDx:" atau "PTx:"), masukkan barisnya
        // ke sections.P agar dikenali oleh parsePlanningLines
        if (/^(?:PDx|PTx|PMx|PEx)/i.test(headerLabel)) {
          sections.P.push(line)
          continue
        }
      }

      if (matchedSection === 'O_penunjang') {
        // Bersihkan sapaan WhatsApp ("Yth, TS.") dan simpan baris penunjang dengan nama pemeriksaan utuh
        const cleanPenunjang = line.replace(/^\s*(?:[*_~#]*\s*)?(?:Yth[.,\s]+(?:dr\.?\s*)?TS[.,\s]+)/i, '').trim()
        if (cleanPenunjang) {
          sections.O_penunjang.push(cleanPenunjang)
        }
      } else if (inlineContent && !/^[*_~#:\s\-–—/]+$/.test(inlineContent)) {
        sections[current!].push(inlineContent)
      }
    } else {
      // Jika baris temperatur atau TTV muncul sebelum ada header O: (atau di akhir S), arahkan ke O_pemfis
      if (isTemp || (UNHEADED_TTV_RE.test(line) && !ANAMNESIS_TEMPORAL_RE.test(line) && current !== 'P' && current !== 'A')) {
        if (!current || current === 'S') current = 'O_pemfis'
        sections.O_pemfis.push(line)
        continue
      }

      if (UNHEADED_PEMFIS_DETAIL_RE.test(line) && current !== 'P' && current !== 'A') {
        current = 'O_pemfis'
        sections.O_pemfis.push(line)
        continue
      }

      // PENTING: Di dalam seksi P / PDx, baris seperti "CT Scan Kepala", "EKG", "GDA", "Lab:" adalah rencana pemeriksaan,
      // BUKAN hasil penunjang objektif (O_penunjang)! Hanya alihkan ke O_penunjang jika sedang di O atau belum masuk A/P.
      const isPenunjangLine =
        /^(?:(?:Yth[.,\s]+(?:dr\.?\s*)?TS[.,\s]+)?(?:Hasil\s*)?(?:Pemeriksaan\s*|Bacaan\s*)?(?:Foto\s*(?:Thorax|Thoraks|Toraks|Torax)|Ro\s*(?:Thorax|Thoraks|Toraks|Torax)|Rontgen\s*(?:Thorax|Thoraks|Toraks|Torax)|(?:Thorax|Thoraks|Toraks|Torax)\s*Foto|Radiologi|CT[\s-]?Scan|MSCT|MRI|USG|Echo|EKG|GDA|GDS|GDP|GD2PP|GD\s*stick|GD\s*stik|Gula\s*Darah|HbA1c|Hasil\s*Lab|Lab:))\b/i.test(
          line
        ) || (current === 'O_pemfis' && UNHEADED_LAB_RE.test(line))

      if (isPenunjangLine && current !== 'P' && current !== 'A') {
        const isSingleLabOnly = /^(?:GDA|GDS|GDP|GD2PP|GD\s*stick|GD\s*stik|Gula\s*Darah|HbA1c)\b/i.test(line) || UNHEADED_LAB_RE.test(line)
        if (!isSingleLabOnly) {
          current = 'O_penunjang'
        }
        const cleanPenunjang = line.replace(/^\s*(?:[*_~#]*\s*)?(?:Yth[.,\s]+(?:dr\.?\s*)?TS[.,\s]+)/i, '').trim()
        sections.O_penunjang.push(cleanPenunjang)
      } else if (current) {
        sections[current].push(line)
      } else if (!DEMOGRAPHIC_SLASH_LINE_RE.test(line) && !/^(?:no\.?\s*rm|rm|usia|umur|nama|pasien)\s*[:=]/i.test(line) && line.length >= 12) {
        const hasComplaintSignal = /\b(?:datang|mengeluh|keluhan|nyeri|sesak|demam|lemas|pusing|mual|muntah|kejang|batuk|diare|bab|bak|sejak|riwayat|penurunan|sadar|bengkak|luka)\b/i.test(line)
        const isStandaloneIdentityLine =
          !hasComplaintSignal &&
          (
            /^(?:Tn|Ny|Sdr|Sdri|An|By)\.?\s+[A-Za-z][A-Za-z'.\s]{1,40}$/i.test(line) ||
            (line.split(/\s+/).length <= 4 && isValidPatientName(line))
          )
        if (!isStandaloneIdentityLine) {
          // Narasi keluhan awal sebelum header S: (mis. langsung menulis keluhan pasien)
          current = 'S'
          sections.S.push(line)
        }
      }
    }
  }

  return sections
}

function splitOutsideParens(text: string): string[] {
  const parts: string[] = []
  let buf = ''
  let depth = 0
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '(') depth++
    else if (ch === ')' && depth > 0) depth--

    const next = text[i + 1] || ''
    const isDecimalComma = ch === ',' && /\d/.test(next) && /\d/.test(text[i - 1] || '')
    if (depth === 0 && !isDecimalComma && (ch === ',' || ch === ';')) {
      const trimmed = buf.trim()
      if (trimmed) parts.push(trimmed)
      buf = ''
    } else {
      buf += ch
    }
  }
  const last = buf.trim()
  if (last) parts.push(last)
  return parts
}

function parseDiagnosisLines(lines: string[]): DiagnosisItem[] {
  const results: DiagnosisItem[] = []
  for (const line of lines) {
    const clean = line
      .replace(/^[-•*•–—\d.)\]]+\s*/, '')
      .replace(/^[*_~#]+|[*_~#]+$/g, '')
      .trim()
    if (!clean) continue
    if (NOISE_PHRASES.test(clean)) continue
    if (/^---\s*$/i.test(clean)) continue
    if (/^\*?(?:Jawaban|Advis|Balasan)\s*(?:\/?\s*Advis)?\s*(?:Dokter)?\*?[:\s]*$/i.test(clean)) continue

    // Abaikan jika baris ternyata baris identitas pasien / demografi (misal: "A/n Tn. Sukani / 75 tahun / BPJS")
    if (
      /\b(?:a\s*[\/.]\s*n|an\.|atas\s*nama|\/n)\b/i.test(clean) ||
      /\b(?:bpjs|jkn|kis|pbi|non-pbi)\b/i.test(clean) ||
      (/\b\d{1,3}\s*(?:th|thn|tahun|yo)\b/i.test(clean) && /\b(?:tn|ny|sdr|sdri|an|by)\b/i.test(clean))
    ) {
      continue
    }

    // Pisahkan diagnosis berdasarkan koma/titik koma di luar tanda kurung dan bukan desimal
    const parts = splitOutsideParens(clean)
    for (const part of parts) {
      if (part.length >= 2) {
        results.push({
          kategori: results.length === 0 ? 'Utama' : 'Sekunder',
          nama_diagnosis: part,
          icd10: resolveIcd10(part),
        })
      }
    }
  }
  return results
}

export function parsePlanningLines(lines: string[], today: string): TerapiItem[] {
  const items: TerapiItem[] = []
  let currentSubCat: 'Diagnostik' | 'Farmakologi' | 'Non-Farmakologi' | 'Monitoring' | 'Edukasi' = 'Farmakologi'
  let activeRoute = '' // e.g. 'PO', 'IV'

  for (const line of lines) {
    const rawLine = line.replace(/^[*_~#]+|[*_~#]+$/g, '').trim()
    if (!rawLine) continue
    if (NOISE_PHRASES.test(rawLine)) continue
    if (isNonTherapyText(rawLine)) continue
    if (/^mohon\s*(?:arahan|advis|petunjuk|tatalaksana)/i.test(rawLine)) continue
    if (/^---\s*$/i.test(rawLine)) continue
    if (/^[/\\*_\-~#.,;:\s]+$/.test(rawLine)) continue
    if (/\b(?:Foto_\d+|image_\d+|\d{12,}\.(?:webp|jpg|jpeg|png))\b/i.test(rawLine)) continue
    if (/\.(?:webp|jpg|jpeg|png)$/i.test(rawLine)) continue

    // 1. Deteksi Sub-Header PDX (Plan Diagnostik)
    const pdxMatch = rawLine.match(/^(?:[*_~#]*\s*)?(?:Pdx|Plan\s*Diagnostik|Diagnostik|Usulan\s*Lab|Pemeriksaan\s*Penunjang)\b\s*[:\-–—]?\s*(.*)$/i)
    if (pdxMatch) {
      currentSubCat = 'Diagnostik'
      activeRoute = ''
      const rest = pdxMatch[1].trim()
      if (rest && !isNonTherapyText(rest)) {
        const pdxParts = rest.split(/[,;]\s*/).map((p) => p.trim()).filter(p => p && !isNonTherapyText(p))
        for (const p of pdxParts) {
          items.push({
            nama_item: p,
            dosis_keterangan: '',
            tgl_mulai: today,
            tgl_stop: null,
            status: 'aktif',
            kategori: 'Diagnostik',
          })
        }
      }
      continue
    }

    // 2. Deteksi Sub-Header PTX (Plan Terapi)
    const ptxMatch = rawLine.match(/^(?:[*_~#]*\s*)?(?:Ptx|Plan\s*Terapi|Terapi|Tx|Medikamentosa)\b\s*[:\-–—]?\s*(.*)$/i)
    if (ptxMatch) {
      currentSubCat = 'Farmakologi'
      activeRoute = ''
      const rest = ptxMatch[1].trim()
      if (rest && !isNonTherapyText(rest)) {
        items.push(lineToTerapi(rest, today, undefined))
      }
      continue
    }

    // 3. Deteksi Sub-Header PMX (Plan Monitoring)
    const pmxMatch = rawLine.match(/^(?:[*_~#]*\s*)?(?:Pmx|Plan\s*Monitoring|Monitoring|Observasi)\b\s*[:\-–—]?\s*(.*)$/i)
    if (pmxMatch) {
      currentSubCat = 'Monitoring'
      activeRoute = ''
      const rest = pmxMatch[1].trim()
      if (rest && !isNonTherapyText(rest)) {
        items.push({
          nama_item: rest,
          dosis_keterangan: '',
          tgl_mulai: today,
          tgl_stop: null,
          status: 'aktif',
          kategori: 'Monitoring',
        })
      }
      continue
    }

    // 4. Deteksi Sub-Header PEX (Plan Edukasi)
    const pexMatch = rawLine.match(/^(?:[*_~#]*\s*)?(?:Pex|Plan\s*Edukasi|Edukasi)\b\s*[:\-–—]?\s*(.*)$/i)
    if (pexMatch) {
      currentSubCat = 'Edukasi'
      activeRoute = ''
      const rest = pexMatch[1].trim()
      if (rest && !isNonTherapyText(rest)) {
        items.push({
          nama_item: rest,
          dosis_keterangan: '',
          tgl_mulai: today,
          tgl_stop: null,
          status: 'aktif',
          kategori: 'Edukasi',
        })
      }
      continue
    }

    // 5. Deteksi Baris Rute Mandiri (mis. "PO", "IV", "Injeksi:", "Oral:") atau Inline ("PO: Aspilet 1x80mg")
    const routeOnlyMatch = rawLine.match(/^(?:[*_~#]*\s*)?(PO|IV|IM|SC|Oral|Injeksi|Drip|Topikal|Inhalasi)\s*[:\-–—]?\s*$/i)
    if (routeOnlyMatch) {
      activeRoute = routeOnlyMatch[1].toUpperCase()
      currentSubCat = 'Farmakologi'
      continue
    }

    let lineRouteOverride = ''
    let bodyLine = rawLine
    const inlineRouteMatch = rawLine.match(/^(?:[*_~#]*\s*)?(PO|IV|IM|SC|Oral|Injeksi|Drip|Topikal|Inhalasi)\s*[:\-–—]\s*(.+)$/i)
    if (inlineRouteMatch) {
      lineRouteOverride = inlineRouteMatch[1].toUpperCase()
      bodyLine = inlineRouteMatch[2].trim()
    }

    // 6. Parsing Item Terapi Biasa
    const cleanItem = bodyLine.replace(/^[-•*•–—\d.)\]]+\s*/, '').trim()
    if (!cleanItem || /^[/\\*_\-~#.,;:\s]+$/.test(cleanItem)) continue
    if (isNonTherapyText(cleanItem)) continue
    if (/\b(?:Foto_\d+|image_\d+|\d{12,}\.(?:webp|jpg|jpeg|png))\b/i.test(cleanItem)) continue
    if (/\.(?:webp|jpg|jpeg|png)$/i.test(cleanItem)) continue

    const parts = splitOutsideParens(cleanItem)

    if (currentSubCat === 'Diagnostik') {
      for (const p of parts) {
        if (!p || isNonTherapyText(p)) continue
        items.push({
          nama_item: p,
          dosis_keterangan: '',
          tgl_mulai: today,
          tgl_stop: null,
          status: 'aktif',
          kategori: 'Diagnostik',
        })
      }
    } else if (currentSubCat === 'Monitoring') {
      for (const p of parts) {
        if (!p || isNonTherapyText(p)) continue
        items.push({
          nama_item: p,
          dosis_keterangan: '',
          tgl_mulai: today,
          tgl_stop: null,
          status: 'aktif',
          kategori: 'Monitoring',
        })
      }
    } else if (currentSubCat === 'Edukasi') {
      for (const p of parts) {
        if (!p || isNonTherapyText(p)) continue
        items.push({
          nama_item: p,
          dosis_keterangan: '',
          tgl_mulai: today,
          tgl_stop: null,
          status: 'aktif',
          kategori: 'Edukasi',
        })
      }
    } else {
      // Terapi (Farmakologi / Non-Farmakologi)
      const effectiveRoute = lineRouteOverride || activeRoute
      for (const p of parts) {
        if (!p || isNonTherapyText(p)) continue
        const parsed = lineToTerapi(p, today)
        if (parsed.nama_item.trim().length >= 2) {
          if (
            parsed.kategori === 'Farmakologi' &&
            effectiveRoute &&
            !new RegExp(`\\b${effectiveRoute}\\b`, 'i').test(parsed.nama_item) &&
            !new RegExp(`\\b${effectiveRoute}\\b`, 'i').test(parsed.dosis_keterangan)
          ) {
            parsed.dosis_keterangan = parsed.dosis_keterangan ? `${parsed.dosis_keterangan} ${effectiveRoute}` : effectiveRoute
          }
          items.push(parsed)
        }
      }
    }
  }

  return items.filter((it) => !isNonTherapyText(it.nama_item))
}

export interface LocalParseResult {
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
  A: DiagnosisItem[]
  P: TerapiItem[]
}

function parseSingleBlock(raw: string, today: string) {
  const sec = sectionize(raw)
  const rawPemfis = cleanDuplicateMedicalPrefixes(sec.O_pemfis.join('\n').trim())
  const split = splitStrayScoresFromPenunjang(rawPemfis, sec.O_penunjang.join('\n').trim())
  return {
    S: sec.S.join('\n').trim(),
    O_pemfis: split.O_pemfis,
    O_penunjang: normalizePenunjangText(split.O_penunjang),
    A: parseDiagnosisLines(sec.A),
    P: parsePlanningLines(sec.P, today),
  }
}

export function localParse(raw: string, learnedRules: RegexRule[] = [], referenceDate?: string): { data: LocalParseResult; success: boolean } {
  const demo = extractDemografi(raw, learnedRules, referenceDate)
  const today = demo.tgl_mrs || getLocalDateString()
  const { consult, advis } = splitConsultAndAdvis(raw)

  const consultBlock = parseSingleBlock(consult || raw, today)
  let S = consultBlock.S
  let O_pemfis = consultBlock.O_pemfis
  let O_penunjang = consultBlock.O_penunjang
  let A = consultBlock.A
  let P = consultBlock.P

  if (advis) {
    const advisBlock = parseSingleBlock(advis, today)
    let advisA = advisBlock.A
    let advisP = advisBlock.P
    if (advisP.length === 0) {
      const directP = parsePlanningLines(advis.split(/\r?\n/), today)
      if (directP.length > 0) advisP = directP
    }

    if (advisBlock.S && !S) S = advisBlock.S
    if (advisBlock.O_pemfis && !O_pemfis) O_pemfis = advisBlock.O_pemfis
    if (advisBlock.O_penunjang) {
      O_penunjang = [O_penunjang, advisBlock.O_penunjang].filter(Boolean).join('\n\n')
    }

    // Gabungkan A: Jawaban Dokter jadi prioritas utama (index 0 = Utama), sisanya dari IGD diturunkan ke Sekunder
    if (advisA.length > 0) {
      const seenA = new Set(advisA.map((d) => d.nama_diagnosis.trim().toLowerCase()))
      const extraConsultA = A.filter((d) => !seenA.has(d.nama_diagnosis.trim().toLowerCase())).map((d) => ({
        ...d,
        kategori: 'Sekunder' as const,
      }))
      A = [...advisA.map((d, idx) => ({ ...d, kategori: (idx === 0 ? 'Utama' : 'Sekunder') as 'Utama' | 'Sekunder' })), ...extraConsultA]
    }

    // Gabungkan P: Jawaban Dokter di atas (menggantikan obat yang sama dari IGD, mis. Ondancetron 1 amp -> Ondansetron 3 x 4 mg)
    if (advisP.length > 0) {
      const seenP = new Set(advisP.map((p) => normalizeTherapyName(p.nama_item) || p.nama_item.trim().toLowerCase()))
      const extraConsultP = P.filter((p) => {
        const key = normalizeTherapyName(p.nama_item) || p.nama_item.trim().toLowerCase()
        return !seenP.has(key)
      })
      P = [...advisP, ...extraConsultP]
    }
  }

  // Deduplikasi akhir P & urutkan sesuai tier PDx/PTx
  const finalSeenP = new Set<string>()
  P = sortTherapyItems(
    P.filter((p) => {
      const key = normalizeTherapyName(p.nama_item) || p.nama_item.trim().toLowerCase()
      if (!key || finalSeenP.has(key)) return false
      finalSeenP.add(key)
      return true
    })
  )

  A = sortDiagnosisItems(A)

  // Pastikan nama pasien yang sudah diekstrak tidak pernah bocor sebagai isi S (Subjektif)
  if (S && demo.nama_depan) {
    const sNorm = S.trim().toLowerCase().replace(/^(?:tn|ny|sdr|sdri|an|by)\.?\s+/i, '').trim()
    const nameNorm = demo.nama_depan.trim().toLowerCase()
    if (sNorm === nameNorm) {
      S = ''
    }
  }

  const data: LocalParseResult = {
    ...demo,
    S,
    O_pemfis,
    O_penunjang,
    A,
    P,
  }

  // Sukses jika minimal nama atau (S/O) dan A/P terdeteksi
  const success = (!!data.nama_depan || !!data.S || !!data.O_pemfis) && (data.A.length > 0 || data.P.length > 0)
  return { data, success }
}
