export type CranialNerveId =
  | 'N. I'
  | 'N. II'
  | 'N. III'
  | 'N. IV'
  | 'N. V'
  | 'N. VI'
  | 'N. VII'
  | 'N. VIII'
  | 'N. IX'
  | 'N. X'
  | 'N. XI'
  | 'N. XII'

export interface CranialNerveEntry {
  id: string
  nerve: CranialNerveId
  lesionType: 'UMN' | 'LMN'
  side: 'D' | 'S' | 'Bilat'
}

export interface LokalisMarker {
  id: string
  view: 'anterior' | 'posterior'
  x: number // percentage 0-100
  y: number // percentage 0-100
  region: string
  jenis: 'luka' | 'nyeri' | 'fraktur' | 'benjolan' | 'ruam' | 'edema' | 'lainnya'
  catatan: string
}

export type PulmoZoneId = 'd_atas' | 'd_tengah' | 'd_bawah' | 's_atas' | 's_tengah' | 's_bawah'

export type ProvokasiPunggungId = 'lasegue' | 'bragard' | 'sicard' | 'patrick' | 'contra_patrick'

export type SpecialNeuroTestName =
  | 'Beevor Sign'
  | 'Hoover Sign'
  | 'Lhermitte Sign'
  | 'Romberg Test'
  | 'Tes Jari-Hidung'
  | 'Disdiadokokinesia'
  | 'Tes Tumit-Lutut'

export interface SpecialNeuroTestEntry {
  id: string
  name: SpecialNeuroTestName
  result: string
  side?: 'D' | 'S' | 'Bilat'
}

export type ClinicalScoreKey =
  | 'NIHSS'
  | 'EWS'
  | 'Siriraj'
  | 'ICH Score'
  | 'Graeb'
  | 'mRS'
  | 'ASPECTS'
  | 'ABCD2'
  | 'Hunt & Hess'
  | 'Fisher'
  | 'mFisher'
  | 'WFNS'
  | 'FOUR'
  | 'Gajah Mada'
  | 'CHA2DS2-VASc'
  | 'HAS-BLED'
  | 'Barthel'
  | 'MMSE'
  | 'MoCA-Ina'
  | 'Hughes'
  | 'EGRIS'
  | 'mEGOS'
  | 'MGFA'
  | 'MG-ADL'
  | 'EDSS'
  | 'Hoehn & Yahr'
  | 'ASIA'
  | 'qSOFA'
  | 'SOFA'

export interface ClinicalScoreEntry {
  key: ClinicalScoreKey
  value: string
}

export const CLINICAL_SCORE_CATALOG: {
  key: ClinicalScoreKey
  label: string
  group: 'Stroke & Neurovaskular' | 'Triase & ICU' | 'Neuromuskular, Gerak & Kognitif'
  placeholder: string
}[] = [
  { key: 'NIHSS', label: 'NIHSS (Stroke)', group: 'Stroke & Neurovaskular', placeholder: '0-42' },
  { key: 'Siriraj', label: 'Siriraj / SSS', group: 'Stroke & Neurovaskular', placeholder: 'mis. +2.5' },
  { key: 'ICH Score', label: 'ICH Score', group: 'Stroke & Neurovaskular', placeholder: '0-6' },
  { key: 'Graeb', label: 'Graeb / mGraeb (IVH)', group: 'Stroke & Neurovaskular', placeholder: '0-12' },
  { key: 'mRS', label: 'mRS (Modified Rankin)', group: 'Stroke & Neurovaskular', placeholder: '0-6' },
  { key: 'ASPECTS', label: 'ASPECTS (CT)', group: 'Stroke & Neurovaskular', placeholder: '0-10' },
  { key: 'ABCD2', label: 'ABCD2 (TIA)', group: 'Stroke & Neurovaskular', placeholder: '0-7' },
  { key: 'Hunt & Hess', label: 'Hunt & Hess (SAH)', group: 'Stroke & Neurovaskular', placeholder: 'I-V / 1-5' },
  { key: 'Fisher', label: 'Fisher Grade (SAH)', group: 'Stroke & Neurovaskular', placeholder: 'I-IV / 1-4' },
  { key: 'mFisher', label: 'Modified Fisher (SAH)', group: 'Stroke & Neurovaskular', placeholder: '0-4 / I-IV' },
  { key: 'WFNS', label: 'WFNS Grade (SAH)', group: 'Stroke & Neurovaskular', placeholder: 'I-V / 1-5' },
  { key: 'Gajah Mada', label: 'Algoritma Gajah Mada', group: 'Stroke & Neurovaskular', placeholder: 'Perdarahan/Infark' },
  { key: 'CHA2DS2-VASc', label: 'CHA2DS2-VASc', group: 'Stroke & Neurovaskular', placeholder: '0-9' },
  { key: 'HAS-BLED', label: 'HAS-BLED', group: 'Stroke & Neurovaskular', placeholder: '0-9' },

  { key: 'EWS', label: 'EWS / NEWS / MEWS', group: 'Triase & ICU', placeholder: '0-20' },
  { key: 'FOUR', label: 'FOUR Score (Koma)', group: 'Triase & ICU', placeholder: '0-16' },
  { key: 'qSOFA', label: 'qSOFA', group: 'Triase & ICU', placeholder: '0-3' },
  { key: 'SOFA', label: 'SOFA Score', group: 'Triase & ICU', placeholder: '0-24' },

  { key: 'Barthel', label: 'Barthel Index', group: 'Neuromuskular, Gerak & Kognitif', placeholder: '0-100' },
  { key: 'MMSE', label: 'MMSE', group: 'Neuromuskular, Gerak & Kognitif', placeholder: '0-30' },
  { key: 'MoCA-Ina', label: 'MoCA-Ina', group: 'Neuromuskular, Gerak & Kognitif', placeholder: '0-30' },
  { key: 'Hughes', label: 'Hughes Scale (GBS)', group: 'Neuromuskular, Gerak & Kognitif', placeholder: '0-6' },
  { key: 'EGRIS', label: 'EGRIS (GBS)', group: 'Neuromuskular, Gerak & Kognitif', placeholder: '0-7' },
  { key: 'mEGOS', label: 'mEGOS (GBS)', group: 'Neuromuskular, Gerak & Kognitif', placeholder: '0-12' },
  { key: 'MGFA', label: 'MGFA Class (MG)', group: 'Neuromuskular, Gerak & Kognitif', placeholder: 'I-V / IIb' },
  { key: 'MG-ADL', label: 'MG-ADL (MG)', group: 'Neuromuskular, Gerak & Kognitif', placeholder: '0-24' },
  { key: 'EDSS', label: 'EDSS (MS)', group: 'Neuromuskular, Gerak & Kognitif', placeholder: '0-10' },
  { key: 'Hoehn & Yahr', label: 'Hoehn & Yahr (PD)', group: 'Neuromuskular, Gerak & Kognitif', placeholder: '1-5' },
  { key: 'ASIA', label: 'ASIA Grade (SCI)', group: 'Neuromuskular, Gerak & Kognitif', placeholder: 'A-E' },
]

export interface PemfisState {
  // 1. TTV & GCS
  gcs_e: number
  gcs_v: number | string
  gcs_m: number
  td_systolic: string
  td_diastolic: string
  hr: string
  rr: string
  suhu: string
  spo2: string
  clinical_scores?: ClinicalScoreEntry[]

  // 2. Status Interna
  ca: boolean // Conjungtiva Anemis
  si: boolean // Sklera Ikterik
  sianosis: boolean
  kgb: boolean // Pembesaran KGB
  tiroid?: boolean // Pembesaran Tiroid
  jvp: string // mis. "5+2"

  cor_reguler: boolean
  cor_s1s2?: 'tunggal' | 'split'
  cor_s3?: boolean
  cor_s4?: boolean
  cor_murmur: boolean
  cor_murmur_fase?: 'sistolik' | 'diastolik'
  cor_gallop: boolean
  cor_gallop_tipe?: 'S3' | 'S4' | 'S3_S4'
  cor_kardiomegali?: boolean

  pulmo_vesikuler: boolean
  pulmo_perkusi?: 'sonor' | 'redup' | 'hipersonor'
  pulmo_suara_napas?: 'vesikuler' | 'bronkovesikuler' | 'bronkial' | 'menurun'
  pulmo_rhonki: boolean
  pulmo_wheezing: boolean
  pulmo_lokasi?: string
  pulmo_zones?: Partial<Record<PulmoZoneId, { ro?: boolean; wh?: boolean }>>

  abd_supel: boolean
  abd_meteorismus?: boolean
  abd_asites?: boolean
  abd_buli_penuh?: boolean
  abd_bu: 'normal' | 'meningkat' | 'menurun' | 'hilang' | 'metallic'
  abd_nt: boolean
  abd_nt_lokasi?: string
  abd_nt_regions?: string[]
  abd_hepar_teraba: boolean
  abd_hepar_uk?: string
  abd_lien_teraba: boolean
  abd_lien_schuffner?: string

  akral_hangat: boolean
  crt_cepat: boolean // < 2 detik
  edema_ekstremitas: boolean
  edema_lokasi?: string

  // 3. Status Lokalis
  markers: LokalisMarker[]
  region_notes?: Record<string, string>

  // 4. Status Neurologis
  kaku_kuduk: boolean
  kernig: boolean
  brudzinski1: boolean
  brudzinski2: boolean
  brudzinski3?: boolean
  brudzinski4?: boolean

  n7_wajah: 'normal' | 'parese_dextra_sentral' | 'parese_dextra_perifer' | 'parese_sinistra_sentral' | 'parese_sinistra_perifer'
  pupil_kanan_mm: number
  pupil_kiri_mm: number
  isokor: boolean
  rcl_kanan: boolean
  rcl_kiri: boolean
  rctl_kanan: boolean
  rctl_kiri: boolean
  ptosis_kanan: boolean
  ptosis_kiri: boolean
  n12_lidah: 'normal' | 'deviasi_kanan' | 'deviasi_kiri'
  cranial_nerves?: CranialNerveEntry[]

  motorik_sk: number // Superior Kanan 0-5
  motorik_ski: number // Superior Kiri 0-5
  motorik_ik: number // Inferior Kanan 0-5
  motorik_iki: number // Inferior Kiri 0-5
  motorik_mod?: Partial<Record<'sk' | 'ski' | 'ik' | 'iki', '-' | '+'>>
  tonus: 'normotonus' | 'spastik' | 'hipotonus' | 'rigid'
  tonus_per_regio?: Partial<Record<
    'ekstremitas_atas_kanan' | 'ekstremitas_atas_kiri' | 'ekstremitas_bawah_kanan' | 'ekstremitas_bawah_kiri',
    'normotonus' | 'spastik' | 'hipotonus' | 'rigid'
  >>
  extremity_perf?: Partial<Record<
    'ekstremitas_atas_kanan' | 'ekstremitas_atas_kiri' | 'ekstremitas_bawah_kanan' | 'ekstremitas_bawah_kiri',
    { akralDingin?: boolean; crtLambat?: boolean; edema?: boolean; edemaType?: 'pitting' | 'non-pitting' }
  >>

  bpr_kanan: string
  bpr_kiri: string
  tpr_kanan: string
  tpr_kiri: string
  kpr_kanan: string
  kpr_kiri: string
  apr_kanan: string
  apr_kiri: string

  babinski_kanan: boolean
  babinski_kiri: boolean
  chaddock_kanan: boolean
  chaddock_kiri: boolean
  hoffman_kanan: boolean
  hoffman_kiri: boolean

  sensorik_tipe: 'normal' | 'hemi_kanan' | 'hemi_kiri' | 'parahipestesi' | 'glove_stocking'
  sensorik_level?: string
  ans_bab?: 'normal' | 'inkontinensia' | 'konstipasi'
  ans_bak?: 'normal' | 'inkontinensia' | 'retensi' | 'kateter'
  ans_perspirasi?: 'normal' | 'hipohidrosis' | 'hiperhidrosis'
  ans_tsa?: 'normal' | 'menurun'
  ans_bcr?: 'normal' | 'menurun'
  uro_cva_kanan?: boolean
  uro_cva_kiri?: boolean
  uro_ballottement?: boolean

  vert_gibbus?: boolean
  vert_skoliosis?: boolean
  vert_nyeri_spinosus?: boolean
  prov_punggung?: Partial<Record<ProvokasiPunggungId, { kanan?: boolean; kiri?: boolean }>>
  special_neuro_tests?: SpecialNeuroTestEntry[]

  tremor?: 'tidak_ada' | 'resting' | 'postural' | 'action'
  tinel_kanan?: boolean
  tinel_kiri?: boolean
  phalen_kanan?: boolean
  phalen_kiri?: boolean

  // Catatan manual tambahan
  catatan_tambahan?: string
}

export const DEFAULT_PEMFIS_STATE: PemfisState = {
  // 1. TTV
  gcs_e: 4,
  gcs_v: 5,
  gcs_m: 6,
  td_systolic: '120',
  td_diastolic: '80',
  hr: '80',
  rr: '18',
  suhu: '36.5',
  spo2: '98',

  // 2. Interna
  ca: false,
  si: false,
  sianosis: false,
  kgb: false,
  jvp: '5+2',

  cor_reguler: true,
  cor_murmur: false,
  cor_gallop: false,

  pulmo_vesikuler: true,
  pulmo_rhonki: false,
  pulmo_wheezing: false,

  abd_supel: true,
  abd_bu: 'normal',
  abd_nt: false,
  abd_hepar_teraba: false,
  abd_lien_teraba: false,

  akral_hangat: true,
  crt_cepat: true,
  edema_ekstremitas: false,

  // 3. Lokalis
  markers: [],

  // 4. Neuro
  kaku_kuduk: false,
  kernig: false,
  brudzinski1: false,
  brudzinski2: false,

  n7_wajah: 'normal',
  pupil_kanan_mm: 3,
  pupil_kiri_mm: 3,
  isokor: true,
  rcl_kanan: true,
  rcl_kiri: true,
  rctl_kanan: true,
  rctl_kiri: true,
  ptosis_kanan: false,
  ptosis_kiri: false,
  n12_lidah: 'normal',

  motorik_sk: 5,
  motorik_ski: 5,
  motorik_ik: 5,
  motorik_iki: 5,
  tonus: 'normotonus',

  bpr_kanan: '+2',
  bpr_kiri: '+2',
  tpr_kanan: '+2',
  tpr_kiri: '+2',
  kpr_kanan: '+2',
  kpr_kiri: '+2',
  apr_kanan: '+2',
  apr_kiri: '+2',

  babinski_kanan: false,
  babinski_kiri: false,
  chaddock_kanan: false,
  chaddock_kiri: false,
  hoffman_kanan: false,
  hoffman_kiri: false,

  sensorik_tipe: 'normal',
}

const TOTAL_TO_EVM: Record<number, [number, number, number]> = {
  15: [4, 5, 6],
  14: [4, 4, 6],
  13: [3, 4, 6],
  12: [3, 4, 5],
  11: [3, 3, 5],
  10: [3, 3, 4],
  9: [2, 3, 4],
  8: [2, 2, 4],
  7: [2, 2, 3],
  6: [1, 2, 3],
  5: [1, 1, 3],
  4: [1, 1, 2],
  3: [1, 1, 1],
}

export function totalGcsToEvm(tot: number): [number, number, number] {
  const clamped = Math.max(3, Math.min(15, Math.round(tot)))
  return TOTAL_TO_EVM[clamped] || [4, 5, 6]
}

function normalizeGcsVerbal(raw?: string): number | string {
  const s = (raw || '').trim()
  if (!s) return 'x'
  const n = parseInt(s, 10)
  return Number.isNaN(n) ? s.toLowerCase() : n
}

export function parseGcsTokens(
  rawText: string,
  allowQualitative = true
): { e: number; v: number | string; m: number; total: number } | null {
  if (!rawText || !rawText.trim()) return null

  const build = (e: number, vRaw: string | number, m: number) => {
    const v = typeof vRaw === 'number' ? vRaw : normalizeGcsVerbal(vRaw)
    const total = e + (typeof v === 'number' ? v : 1) + m
    return { e, v, m, total }
  }

  // 1. Format EVM fleksibel: GCS E4V5M6, E 4 V 5 M 6, E2VettM4, E4, V5, M6
  const evmMatch = rawText.match(
    /\b(?:GCS\s*[:=-]?\s*)?E\s*[:=-]?\s*([1-4])\s*[,/-]?\s*V\s*[:=-]?\s*([1-5xX]|ett|afasia)?\s*[,/-]?\s*M\s*[:=-]?\s*([1-6])\b/i
  )
  if (evmMatch) {
    return build(parseInt(evmMatch[1], 10), evmMatch[2] || 'x', parseInt(evmMatch[3], 10))
  }

  // 2. Format total dengan rincian 3 digit dalam kurung: GCS 12 (345), GCS: 15 (4-5-6)
  const totalWithDigitsMatch = rawText.match(
    /\bGCS\s*[:=-]?\s*(?:1[0-5]|[3-9])\s*\(\s*([1-4])\s*[-/.\s]?\s*([1-5xX]|ett|afasia)\s*[-/.\s]?\s*([1-6])\s*\)/i
  )
  if (totalWithDigitsMatch) {
    return build(
      parseInt(totalWithDigitsMatch[1], 10),
      totalWithDigitsMatch[2],
      parseInt(totalWithDigitsMatch[3], 10)
    )
  }

  // 3. Format 3 digit berlabel GCS: GCS 345, GCS: 3-4-5, GCS 2x4, GCS: Somnolen (345)
  const labeledThreeDigitMatch = rawText.match(
    /\bGCS\s*[:=-]?\s*(?:(?:cm|compos\s*mentis|apatis|somnolen|letargi|stupor|sopor|soporokoma|delirium|koma)\s*[,/(:-]?\s*)?([1-4])(?:\s*[-/.]\s*([1-5xX]|ett|afasia)\s*[-/.]\s*([1-6])|([1-5xX])([1-6])|\s+([1-5xX]|ett|afasia)\s+([1-6]))(?![0-9a-zA-Z]|[.,/]\d)/i
  )
  if (labeledThreeDigitMatch) {
    const e = parseInt(labeledThreeDigitMatch[1], 10)
    const vRaw = labeledThreeDigitMatch[2] || labeledThreeDigitMatch[4] || labeledThreeDigitMatch[6]
    const mRaw = labeledThreeDigitMatch[3] || labeledThreeDigitMatch[5] || labeledThreeDigitMatch[7]
    return build(e, vRaw, parseInt(mRaw, 10))
  }

  // 4. Format 3 digit setelah label Kesadaran/Sensorium atau kata kesadaran: Kesadaran: Somnolen (345), CM 456
  const kesadaranThreeDigitMatch = rawText.match(
    /\b(?:(?:kesadaran|sensorium)\s*[:=-]?\s*(?:(?:cm|compos\s*mentis|apatis|somnolen|letargi|stupor|sopor|soporokoma|delirium|koma)\s*[,/(:-]?\s*)?|(?:cm|compos\s*mentis|apatis|somnolen|stupor|sopor|soporokoma|delirium|koma)\s+)\(?\s*([1-4])(?:\s*[-/]\s*([1-5xX]|ett|afasia)\s*[-/]\s*([1-6])|([1-5xX])([1-6]))\s*\)?(?![0-9a-zA-Z]|[.,/]\d)/i
  )
  if (kesadaranThreeDigitMatch) {
    const e = parseInt(kesadaranThreeDigitMatch[1], 10)
    const vRaw = kesadaranThreeDigitMatch[2] || kesadaranThreeDigitMatch[4]
    const mRaw = kesadaranThreeDigitMatch[3] || kesadaranThreeDigitMatch[5]
    return build(e, vRaw, parseInt(mRaw, 10))
  }

  // 5. Format skor total saja: GCS 12, GCS: 8, GCS 15
  const totalMatch = rawText.match(/\bGCS\s*[:=-]?\s*(1[0-5]|[3-9])(?![0-9]|[.,]\d)\b/i)
  if (totalMatch) {
    const tot = parseInt(totalMatch[1], 10)
    const [e, v, m] = totalGcsToEvm(tot)
    return build(e, v, m)
  }

  // 6. Fallback kesadaran kualitatif bila tidak ada angka GCS sama sekali
  if (allowQualitative) {
    const scrubbed = rawText
      .replace(/\b(?:tidak\s+(?:ada\s+)?|tanpa\s+|bukan\s+|disangkal\s+|riwayat\s+)(?:soporokoma|semi\s*koma|koma|sopor|stupor|somnolen|letargi|delirium|apatis)\b/gi, '')
      .replace(/\b(?:soporokoma|semi\s*koma|koma|sopor|stupor|somnolen|letargi|delirium|apatis)\s*(?::\s*)?(?:\(\s*-\s*\)|-(?!\w)|negatif|disangkal)/gi, '')
    if (/\b(?:soporokoma|semi\s*koma|koma)\b/i.test(scrubbed)) return build(1, 1, 1)
    if (/\b(?:sopor|stupor)\b/i.test(scrubbed)) return build(2, 2, 3)
    if (/\b(?:somnolen|letargi|delirium)\b/i.test(scrubbed)) return build(3, 4, 5)
    if (/\bapatis\b/i.test(scrubbed)) return build(3, 4, 6)
  }

  return null
}

interface ClinicalScorePattern {
  key: ClinicalScoreKey
  regex: RegExp
  normalize?: (val: string) => string
  validate?: (rawText: string, match: RegExpExecArray) => boolean
}

const CLINICAL_SCORE_PATTERNS: ClinicalScorePattern[] = [
  { key: 'NIHSS', regex: /\b(?:skor\s+)?NIHSS(?:\s*score)?\s*[:=-]?\s*(\d{1,2}(?:\s*\/\s*42)?)\b/gi, normalize: (v) => v.replace(/\s+/g, '') },
  { key: 'EWS', regex: /\b(?:skor\s+)?(?:EWS|NEWS2?|MEWS|PEWS|Early\s*Warning\s*Score)\s*[:=-]?\s*(\d{1,2})\b/gi },
  { key: 'Siriraj', regex: /\b(?:(?:skor\s+)?siriraj(?:\s*stroke\s*score)?|(?:skor\s+)?SSS)\s*[:=]?\s*([+-]?\d{1,2}(?:[.,]\d+)?)\b/gi, normalize: (v) => v.replace(',', '.') },
  { key: 'ICH Score', regex: /\b(?:(?:skor\s+ICH|ICH\s+score)\s*[:=-]?\s*([0-6](?:\s*\/\s*6)?)|ICH\s*[:=]\s*([0-6](?:\s*\/\s*6)?))\b(?!\s*(?:cc|ml|mm|cm))/gi, normalize: (v) => v.replace(/\s+/g, '') },
  { key: 'Graeb', regex: /\b(?:skor\s+)?m?Graeb(?:\s*score)?\s*[:=-]?\s*(\d{1,2}(?:\s*\/\s*12)?)\b/gi, normalize: (v) => v.replace(/\s+/g, '') },
  { key: 'mRS', regex: /\b(?:skor\s+mRS|modified\s*rankin(?:\s*scale)?)\s*[:=-]?\s*([0-6])\b/gi },
  {
    key: 'mRS',
    regex: /\bmRS\s*[:=-]?\s*([0-6])\b(?![/.-]\d)/g,
    validate: (text, match) => {
      const before = text.slice(Math.max(0, match.index - 24), match.index)
      return !/\b(?:tgl|tanggal|sebelum|saat|hari|awal|jam|via|indikasi|layak|rencana)\s*$/i.test(before)
    },
  },
  { key: 'ASPECTS', regex: /\b(?:skor\s+)?ASPECTS?(?:\s*score)?\s*[:=-]?\s*(\d{1,2}(?:\s*\/\s*10)?)\b/gi, normalize: (v) => v.replace(/\s+/g, '') },
  { key: 'ABCD2', regex: /\b(?:skor\s+)?ABCD2(?:\s*score)?\s*[:=-]?\s*([0-7](?:\s*\/\s*7)?)\b/gi, normalize: (v) => v.replace(/\s+/g, '') },
  { key: 'Hunt & Hess', regex: /\b(?:skor\s+)?(?:Hunt\s*(?:&|and|-|\s)\s*Hess|H\s*&\s*H)(?:\s*(?:grade|score))?\s*[:=-]?\s*(IV|V|III|II|I|[1-5])\b/gi, normalize: (v) => v.toUpperCase() },
  { key: 'mFisher', regex: /\b(?:skor\s+)?(?:mFisher|modified\s*Fisher)(?:\s*(?:grade|scale|score))?\s*[:=-]?\s*(IV|III|II|I|[0-4])\b/gi, normalize: (v) => v.toUpperCase() },
  {
    key: 'Fisher',
    regex: /\b(?:skor\s+)?Fisher(?:\s*(?:grade|scale|score))?\s*[:=-]?\s*(IV|III|II|I|[1-4])\b/gi,
    normalize: (v) => v.toUpperCase(),
    validate: (text, match) => {
      const before = text.slice(Math.max(0, match.index - 12), match.index)
      return !/\bmodified\s*$/i.test(before)
    },
  },
  { key: 'WFNS', regex: /\b(?:skor\s+)?WFNS(?:\s*(?:grade|score))?\s*[:=-]?\s*(IV|V|III|II|I|[1-5])\b/gi, normalize: (v) => v.toUpperCase() },
  { key: 'FOUR', regex: /\b(?:skor\s+FOUR|FOUR\s+score)\s*[:=-]?\s*(\d{1,2}(?:\s*\/\s*16)?)\b/gi, normalize: (v) => v.replace(/\s+/g, '') },
  { key: 'FOUR', regex: /\bFOUR\s*[:=-]?\s*(\d{1,2}(?:\s*\/\s*16)?)\b/g, normalize: (v) => v.replace(/\s+/g, '') },
  { key: 'Gajah Mada', regex: /\b(?:skor|algoritma)\s+Gajah\s*Mada\s*[:=-]?\s*(perdarahan|hemoragik|infark|iskemik|positif|negatif|\+|-)/gi },
  { key: 'CHA2DS2-VASc', regex: /\b(?:skor\s+)?CHA2?DS2?[\s-]*VASc\s*[:=-]?\s*([0-9])\b/gi },
  { key: 'HAS-BLED', regex: /\b(?:skor\s+)?HAS[\s-]*BLED\s*[:=-]?\s*([0-9])\b/gi },
  { key: 'Barthel', regex: /\b(?:skor\s+|indeks\s+)?Barthel(?:\s*index)?\s*[:=-]?\s*(\d{1,3}(?:\s*\/\s*(?:100|20))?)\b/gi, normalize: (v) => v.replace(/\s+/g, '') },
  { key: 'MMSE', regex: /\b(?:skor\s+)?MMSE\s*[:=-]?\s*(\d{1,2}(?:\s*\/\s*30)?)\b/gi, normalize: (v) => v.replace(/\s+/g, '') },
  { key: 'MoCA-Ina', regex: /\b(?:skor\s+)?MoCA(?:[\s-]*Ina)?\s*[:=-]?\s*(\d{1,2}(?:\s*\/\s*30)?)\b/gi, normalize: (v) => v.replace(/\s+/g, '') },
  { key: 'Hughes', regex: /\b(?:(?:skor\s+)?Hughes(?:\s*scale|\s*score)?|GBS\s*disability\s*score)\s*[:=-]?\s*([0-6])\b/gi },
  { key: 'EGRIS', regex: /\b(?:skor\s+)?EGRIS\s*[:=-]?\s*([0-7])\b/gi },
  { key: 'mEGOS', regex: /\b(?:skor\s+)?mEGOS\s*[:=-]?\s*(\d{1,2})\b/gi },
  { key: 'MGFA', regex: /\b(?:kelas\s+|skor\s+)?MGFA\s*[:=-]?\s*(V|IV[ab]?|III[ab]?|II[ab]?|I)\b/gi },
  { key: 'MG-ADL', regex: /\b(?:skor\s+)?MG[\s-]*ADL\s*[:=-]?\s*(\d{1,2})\b/gi },
  { key: 'EDSS', regex: /\b(?:skor\s+)?EDSS\s*[:=-]?\s*(\d{1,2}(?:[.,]\d)?)\b/gi, normalize: (v) => v.replace(',', '.') },
  { key: 'Hoehn & Yahr', regex: /\b(?:skor\s+|stadium\s+)?(?:Hoehn\s*(?:&|and|-|\s)\s*Yahr|H\s*&\s*Y)\s*[:=-]?\s*([1-5](?:[.,]5)?)\b/gi, normalize: (v) => v.replace(',', '.') },
  { key: 'ASIA', regex: /\b(?:(?:skor|grade)\s+ASIA|ASIA\s*(?:impairment\s*scale|grade|score)|AIS\s*grade)\s*[:=-]?\s*([A-E])\b/gi, normalize: (v) => v.toUpperCase() },
  { key: 'qSOFA', regex: /\b(?:skor\s+)?qSOFA\s*[:=-]?\s*([0-3](?:\s*\/\s*3)?)\b/gi, normalize: (v) => v.replace(/\s+/g, '') },
  {
    key: 'SOFA',
    regex: /\b(?:skor\s+)?SOFA(?:\s*score)?\s*[:=-]?\s*(\d{1,2})\b/gi,
    validate: (text, match) => {
      const charBefore = match.index > 0 ? text[match.index - 1] : ''
      return charBefore.toLowerCase() !== 'q'
    },
  },
]

export function extractClinicalScoresFromText(rawText: string): ClinicalScoreEntry[] {
  if (!rawText || !rawText.trim()) return []
  const found: { key: ClinicalScoreKey; value: string; index: number }[] = []
  const seenKeys = new Set<ClinicalScoreKey>()

  for (const pat of CLINICAL_SCORE_PATTERNS) {
    pat.regex.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = pat.regex.exec(rawText)) !== null) {
      if (pat.validate && !pat.validate(rawText, m)) continue
      const rawVal = (m[1] || m[2] || '').trim()
      if (!rawVal) continue
      const value = pat.normalize ? pat.normalize(rawVal) : rawVal
      if (!seenKeys.has(pat.key)) {
        seenKeys.add(pat.key)
        found.push({ key: pat.key, value, index: m.index })
      }
    }
  }

  found.sort((a, b) => a.index - b.index)
  return found.map(({ key, value }) => ({ key, value }))
}

export function isStandaloneClinicalScoreLine(line: string): boolean {
  const cleaned = line
    .replace(/^[-•*_~#\s]+/, '')
    .replace(/^Skor(?:\s*(?:Klinis|Neurologis|Neuro))?\s*[:-]?\s*/i, '')
    .trim()
  if (!cleaned) return false

  const segments = cleaned
    .split(/\s*(?:\||;|,(?!\d))\s*/)
    .map((s) => s.replace(/^Skor(?:\s*(?:Klinis|Neurologis|Neuro))?\s*[:-]?\s*/i, '').trim())
    .filter(Boolean)

  if (segments.length === 0) return false

  return segments.every((seg) =>
    CLINICAL_SCORE_PATTERNS.some((pat) => {
      pat.regex.lastIndex = 0
      const m = pat.regex.exec(seg)
      if (!m) return false
      if (pat.validate && !pat.validate(seg, m)) return false
      return m[0].trim().length === seg.length
    })
  )
}

/**
 * Format string klinis rapi dari objek PemfisState
 * Terstruktur berurutan: TTV -> Status Interna -> Status Lokalis -> Status Neurologis
 */
export function generatePemfisText(s: PemfisState): string {
  const lines: string[] = []

  // 1. TTV & GCS
  lines.push('[Tanda-Tanda Vital & GCS]')
  lines.push(`- GCS: ${s.gcs_e}${s.gcs_v}${s.gcs_m}`)
  
  const ttvParts: string[] = []
  if (s.td_systolic && s.td_diastolic) ttvParts.push(`TD: ${s.td_systolic}/${s.td_diastolic} mmHg`)
  if (s.hr) ttvParts.push(`HR: ${s.hr} x/m`)
  if (s.rr) ttvParts.push(`RR: ${s.rr} x/m`)
  if (s.suhu) ttvParts.push(`Suhu: ${s.suhu} °C`)
  if (s.spo2) ttvParts.push(`SpO2: ${s.spo2}%`)
  if (ttvParts.length > 0) {
    lines.push(`- ${ttvParts.join(' | ')}`)
  }
  const validScores = (s.clinical_scores || []).filter((sc) => sc.value.trim())
  if (validScores.length > 0) {
    lines.push(`- Skor: ${validScores.map((sc) => `${sc.key} ${sc.value.trim()}`).join(' | ')}`)
  }

  // 2. Status Interna
  lines.push('\n[Status Interna]')
  const tiroidText = s.tiroid ? ', Pembesaran Tiroid (+)' : ''
  lines.push(`- K/L: CA (${s.ca ? '+/+' : '-/-'}), SI (${s.si ? '+/+' : '-/-'}), Sianosis (${s.sianosis ? '+' : '-'}), Pembesaran KGB (${s.kgb ? '+' : '-'})${tiroidText}, JVP ${s.jvp} cmH2O`)

  const s1s2Text = s.cor_s1s2 === 'split' ? 'split' : 'tunggal'
  const gallopTipe =
    s.cor_gallop_tipe === 'S3_S4' || (s.cor_s3 && s.cor_s4)
      ? 'S3/S4'
      : s.cor_gallop_tipe === 'S3' || s.cor_s3
      ? 'S3'
      : s.cor_gallop_tipe === 'S4' || s.cor_s4
      ? 'S4'
      : ''
  const gallopActive = s.cor_gallop || Boolean(gallopTipe)
  const gallopText = gallopActive ? `(+${gallopTipe ? ` ${gallopTipe}` : ''})` : '(-)'
  const murmurText = s.cor_murmur ? `(+${s.cor_murmur_fase ? ` ${s.cor_murmur_fase}` : ''})` : '(-)'
  const kardiomegaliText = s.cor_kardiomegali ? ', batas jantung melebar (kardiomegali)' : ''
  lines.push(
    `- Cor: S1 S2 ${s1s2Text} ${s.cor_reguler ? 'reguler' : 'irreguler'}, Murmur ${murmurText}, Gallop ${gallopText}${kardiomegaliText}`
  )

  const perkusiMap: Record<NonNullable<PemfisState['pulmo_perkusi']>, string> = {
    sonor: 'Sonor (+/+)',
    redup: 'Redup',
    hipersonor: 'Hipersonor',
  }
  const perkusiLabel = s.pulmo_perkusi ? perkusiMap[s.pulmo_perkusi] : 'Sonor (+/+)'
  const suaraMap: Record<NonNullable<PemfisState['pulmo_suara_napas']>, string> = {
    vesikuler: 'Vesikuler (+/+)',
    bronkovesikuler: 'Bronkovesikuler',
    bronkial: 'Bronkial',
    menurun: 'Menurun (-/-)',
  }
  const suaraLabel = s.pulmo_suara_napas
    ? suaraMap[s.pulmo_suara_napas]
    : s.pulmo_vesikuler
    ? 'Vesikuler (+/+)'
    : 'Menurun (-/-)'
  const zoneLabels: Record<PulmoZoneId, string> = {
    d_atas: 'D Atas',
    d_tengah: 'D Tengah',
    d_bawah: 'D Bawah',
    s_atas: 'S Atas',
    s_tengah: 'S Tengah',
    s_bawah: 'S Bawah',
  }
  const roZones = (Object.keys(zoneLabels) as PulmoZoneId[]).filter((z) => s.pulmo_zones?.[z]?.ro).map((z) => zoneLabels[z])
  const whZones = (Object.keys(zoneLabels) as PulmoZoneId[]).filter((z) => s.pulmo_zones?.[z]?.wh).map((z) => zoneLabels[z])
  const hasRo = s.pulmo_rhonki || roZones.length > 0
  const hasWh = s.pulmo_wheezing || whZones.length > 0
  const roText = hasRo ? `(+${roZones.length ? `: ${roZones.join(', ')}` : s.pulmo_lokasi ? ` di ${s.pulmo_lokasi}` : '/+'})` : '(-/-)'
  const whText = hasWh ? `(+${whZones.length ? `: ${whZones.join(', ')}` : '/+'})` : '(-/-)'
  lines.push(`- Pulmo: Perkusi ${perkusiLabel}, Suara nafas ${suaraLabel}, Rhonki ${roText}, Wheezing ${whText}`)

  const ntLocs = s.abd_nt_regions?.length ? s.abd_nt_regions.join(', ') : s.abd_nt_lokasi || 'epigastrium'
  const heparDesc = s.abd_hepar_teraba
    ? `Hepar teraba${s.abd_hepar_uk ? ` ${s.abd_hepar_uk}` : ''}`
    : 'Hepar ttb'
  const lienDesc = s.abd_lien_teraba
    ? `Lien teraba${s.abd_lien_schuffner ? ` Schuffner ${s.abd_lien_schuffner}` : ''}`
    : 'Lien ttb'
  const buDesc = s.abd_bu === 'metallic' ? 'metallic sound (+)' : `Bising usus (+) ${s.abd_bu}`
  const metDesc = s.abd_meteorismus ? ', Meteorismus (+)' : ''
  const asitesDesc = s.abd_asites ? ', Asites (+)' : ''
  const buliDesc = s.abd_buli_penuh ? ', Buli penuh (+)' : ''
  lines.push(
    `- Abdomen: ${s.abd_supel ? 'Supel' : 'Defans muskular/tegang'}${metDesc}${asitesDesc}${buliDesc}, ${buDesc}, ${heparDesc}, ${lienDesc}, Nyeri tekan (${s.abd_nt ? `+ di ${ntLocs}` : '-'})`
  )

  const limbOrder: Array<{
    key: NonNullable<keyof NonNullable<PemfisState['extremity_perf']>>
    label: string
  }> = [
    { key: 'ekstremitas_atas_kanan', label: 'Sup D' },
    { key: 'ekstremitas_atas_kiri', label: 'Sup S' },
    { key: 'ekstremitas_bawah_kanan', label: 'Inf D' },
    { key: 'ekstremitas_bawah_kiri', label: 'Inf S' },
  ]
  const limbParts: string[] = []
  for (const item of limbOrder) {
    const p = s.extremity_perf?.[item.key]
    if (!p) continue
    const tags: string[] = []
    if (p.akralDingin) tags.push('akral dingin')
    if (p.crtLambat) tags.push('CRT > 2 detik')
    if (p.edema) tags.push(`edema ${p.edemaType || 'pitting'}`)
    if (tags.length > 0) limbParts.push(`${item.label} (${tags.join(', ')})`)
  }
  const hasAnyLimbCold = limbOrder.some((l) => s.extremity_perf?.[l.key]?.akralDingin)
  const hasAnyLimbSlowCrt = limbOrder.some((l) => s.extremity_perf?.[l.key]?.crtLambat)
  const hasAnyLimbEdema = limbOrder.some((l) => s.extremity_perf?.[l.key]?.edema)
  const akralText = s.akral_hangat && !hasAnyLimbCold ? 'hangat, kering, merah' : 'dingin/basah'
  const crtText = s.crt_cepat && !hasAnyLimbSlowCrt ? '< 2 detik' : '> 2 detik'
  const edemaText = s.edema_ekstremitas || hasAnyLimbEdema
    ? `+ di ${s.edema_lokasi || limbOrder.filter((l) => s.extremity_perf?.[l.key]?.edema).map((l) => l.label).join(', ') || 'pretibial'}`
    : '-/-'
  lines.push(
    `- Ekstremitas: Akral ${akralText}, CRT ${crtText}, Edema (${edemaText})${limbParts.length ? `; Per regio: ${limbParts.join(' | ')}` : ''}`
  )

  // 3. Status Lokalis
  if (s.markers && s.markers.length > 0) {
    lines.push('\n[Status Lokalis]')
    s.markers.forEach((m) => {
      const jns = m.jenis.charAt(0).toUpperCase() + m.jenis.slice(1)
      lines.push(`- Regio ${m.region} (${m.view} [${Math.round(m.x)},${Math.round(m.y)}]): ${jns} - ${m.catatan || 'Temuan positif'}`)
    })
  }

  const noteEntries = Object.entries(s.region_notes || {}).filter(([, v]) => v && v.trim())
  if (noteEntries.length > 0) {
    lines.push('\n[Catatan Regio]')
    for (const [k, v] of noteEntries) {
      lines.push(`- ${k}: ${v.trim()}`)
    }
  }

  // 4. Status Neurologis
  lines.push('\n[Status Neurologis]')
  // Meningeal
  lines.push(
    `- Rangsang Meningeal: Kaku kuduk (${s.kaku_kuduk ? '+' : '-'}), Kernig (${s.kernig ? '+/+' : '-/-'}), Brudzinski I (${s.brudzinski1 ? '+' : '-'}), Brudzinski II (${s.brudzinski2 ? '+/+' : '-/-'}), Brudzinski III (${s.brudzinski3 ? '+' : '-'}), Brudzinski IV (${s.brudzinski4 ? '+' : '-'})`
  )

  // N. Cranialis
  const cranialisDesc: string[] = []
  if (s.n7_wajah === 'normal') {
    cranialisDesc.push('N.VII wajah simetris')
  } else if (s.n7_wajah === 'parese_dextra_sentral') {
    cranialisDesc.push('Parese N.VII Dextra (Sentral)')
  } else if (s.n7_wajah === 'parese_dextra_perifer') {
    cranialisDesc.push("Parese N.VII Dextra (Perifer / Bell's)")
  } else if (s.n7_wajah === 'parese_sinistra_sentral') {
    cranialisDesc.push('Parese N.VII Sinistra (Sentral)')
  } else if (s.n7_wajah === 'parese_sinistra_perifer') {
    cranialisDesc.push("Parese N.VII Sinistra (Perifer / Bell's)")
  }

  const pupilDesc = `Pupil ${s.isokor ? 'isokor' : 'anisokor'} (${s.pupil_kanan_mm}mm/${s.pupil_kiri_mm}mm), RCL (${s.rcl_kanan ? '+' : '-'}/${s.rcl_kiri ? '+' : '-'}), RCTL (${s.rctl_kanan ? '+' : '-'}/${s.rctl_kiri ? '+' : '-'})`
  cranialisDesc.push(pupilDesc)

  if (s.ptosis_kanan || s.ptosis_kiri) {
    cranialisDesc.push(`Ptosis (${s.ptosis_kanan ? '+' : '-'}/${s.ptosis_kiri ? '+' : '-'})`)
  }

  if (s.n12_lidah !== 'normal') {
    cranialisDesc.push(`N.XII deviasi ${s.n12_lidah === 'deviasi_kanan' ? 'ke kanan' : 'ke kiri'}`)
  } else {
    cranialisDesc.push('N.XII lidah di tengah')
  }

  for (const cn of s.cranial_nerves || []) {
    if (cn.nerve === 'N. VII' && cn.side !== 'Bilat' && s.n7_wajah !== 'normal') continue
    if (cn.nerve === 'N. XII' && cn.side !== 'Bilat' && s.n12_lidah !== 'normal') continue
    cranialisDesc.push(`Parese ${cn.nerve} (${cn.lesionType} ${cn.side})`)
  }
  lines.push(`- N. Cranialis: ${cranialisDesc.join(' | ')}`)

  const vertExtras: string[] = []
  if (s.vert_gibbus) vertExtras.push('Gibbus (+)')
  if (s.vert_skoliosis) vertExtras.push('Skoliosis (+)')
  if (s.vert_nyeri_spinosus) vertExtras.push('Nyeri tekan prosesus spinosus (+)')
  if (s.uro_cva_kanan || s.uro_cva_kiri) {
    vertExtras.push(`Nyeri ketok CVA (${s.uro_cva_kanan ? '+' : '-'}/${s.uro_cva_kiri ? '+' : '-'})`)
  }
  if (s.uro_ballottement) vertExtras.push('Ballottement (+)')
  if (vertExtras.length > 0) {
    lines.push(`- Vertebra & Ginjal: ${vertExtras.join(', ')}`)
  }

  const provLabels: Record<ProvokasiPunggungId, string> = {
    lasegue: 'Lasegue',
    bragard: 'Bragard',
    sicard: 'Sicard',
    patrick: 'Patrick',
    contra_patrick: 'Contra-Patrick',
  }
  const provParts: string[] = []
  for (const key of Object.keys(provLabels) as ProvokasiPunggungId[]) {
    const entry = s.prov_punggung?.[key]
    if (entry && (entry.kanan || entry.kiri)) {
      provParts.push(`${provLabels[key]} (${entry.kanan ? '+' : '-'}/${entry.kiri ? '+' : '-'})`)
    }
  }
  if (provParts.length > 0) {
    lines.push(`- Tes Provokasi: ${provParts.join(', ')}`)
  }

  // Motorik & Refleks
  const fmtM = (val: number, mod?: '-' | '+') => {
    const s4 = `${val}${mod || ''}`
    return mod ? s4 : `${val}${val}${val}${val}`
  }
  const tSk = s.tonus_per_regio?.ekstremitas_atas_kanan ?? s.tonus
  const tSki = s.tonus_per_regio?.ekstremitas_atas_kiri ?? s.tonus
  const tIk = s.tonus_per_regio?.ekstremitas_bawah_kanan ?? s.tonus
  const tIki = s.tonus_per_regio?.ekstremitas_bawah_kiri ?? s.tonus
  const allSameTonus = tSk === tSki && tSk === tIk && tSk === tIki
  const tonusText = allSameTonus ? tSk : `${tSk}/${tSki} // ${tIk}/${tIki}`
  lines.push(
    `- Motorik: ${fmtM(s.motorik_sk, s.motorik_mod?.sk)}/${fmtM(s.motorik_ski, s.motorik_mod?.ski)} // ${fmtM(s.motorik_ik, s.motorik_mod?.ik)}/${fmtM(s.motorik_iki, s.motorik_mod?.iki)}, Tonus ${tonusText}`
  )

  lines.push(
    `- Refleks Fisiologis: BPR (${s.bpr_kanan}/${s.bpr_kiri}), TPR (${s.tpr_kanan}/${s.tpr_kiri}), KPR (${s.kpr_kanan}/${s.kpr_kiri}), APR (${s.apr_kanan}/${s.apr_kiri})`
  )
  lines.push(
    `- Refleks Patologis: Babinski (${s.babinski_kanan ? '+' : '-'}/${s.babinski_kiri ? '+' : '-'}), Chaddock (${s.chaddock_kanan ? '+' : '-'}/${s.chaddock_kiri ? '+' : '-'}), Hoffman-Tromner (${s.hoffman_kanan ? '+' : '-'}/${s.hoffman_kiri ? '+' : '-'})`
  )

  const ansParts: string[] = []
  if (s.ans_bak && s.ans_bak !== 'normal') ansParts.push(`BAK (${s.ans_bak})`)
  if (s.ans_bab && s.ans_bab !== 'normal') ansParts.push(`BAB (${s.ans_bab})`)
  if (s.ans_perspirasi && s.ans_perspirasi !== 'normal') ansParts.push(`Perspirasi (${s.ans_perspirasi})`)
  if (s.ans_tsa && s.ans_tsa !== 'normal') ansParts.push(`TSA (${s.ans_tsa})`)
  if (s.ans_bcr && s.ans_bcr !== 'normal') ansParts.push(`BCR (${s.ans_bcr})`)
  if (ansParts.length > 0) {
    lines.push(`- ANS: ${ansParts.join(', ')}`)
  }

  // Sensorik
  if (s.sensorik_tipe === 'normal') {
    lines.push('- Sensorik: Dalam batas normal')
  } else if (s.sensorik_tipe === 'hemi_kanan') {
    lines.push('- Sensorik: Hemihipestesi dextra')
  } else if (s.sensorik_tipe === 'hemi_kiri') {
    lines.push('- Sensorik: Hemihipestesi sinistra')
  } else if (s.sensorik_tipe === 'parahipestesi') {
    lines.push(`- Sensorik: Parahipestesi (sensoric level setinggi ${s.sensorik_level || 'Th10'})`)
  } else if (s.sensorik_tipe === 'glove_stocking') {
    lines.push('- Sensorik: Hipoestesi pola glove & stocking')
  }

  const gerakParts: string[] = []
  if (s.tremor && s.tremor !== 'tidak_ada') gerakParts.push(`Tremor (${s.tremor})`)
  if (s.tinel_kanan || s.tinel_kiri) gerakParts.push(`Tinel (${s.tinel_kanan ? '+' : '-'}/${s.tinel_kiri ? '+' : '-'})`)
  if (s.phalen_kanan || s.phalen_kiri) gerakParts.push(`Phalen (${s.phalen_kanan ? '+' : '-'}/${s.phalen_kiri ? '+' : '-'})`)
  if (gerakParts.length > 0) {
    lines.push(`- Saraf Tepi & Gerak: ${gerakParts.join(', ')}`)
  }

  if (s.special_neuro_tests && s.special_neuro_tests.length > 0) {
    const testStr = s.special_neuro_tests
      .map((t) => `${t.name} (${t.side ? `${t.side}: ` : ''}${t.result})`)
      .join(', ')
    lines.push(`- Tes Khusus: ${testStr}`)
  }

  if (s.catatan_tambahan?.trim()) {
    lines.push(`\n[Catatan Tambahan]\n${s.catatan_tambahan.trim()}`)
  }

  return lines.join('\n')
}

/**
 * Parsing teks narasi yang sudah ada kembali ke objek PemfisState
 */
export function parsePemfisFromText(rawText: string): PemfisState {
  const s: PemfisState = { ...DEFAULT_PEMFIS_STATE, markers: [] }
  if (!rawText || !rawText.trim()) return s

  const text = rawText

  // 1. Ekstraksi GCS & Skor Klinis
  const gcsParsed = parseGcsTokens(text)
  if (gcsParsed) {
    s.gcs_e = gcsParsed.e
    s.gcs_v = gcsParsed.v
    s.gcs_m = gcsParsed.m
  }
  const parsedScores = extractClinicalScoresFromText(text)
  if (parsedScores.length > 0) {
    s.clinical_scores = parsedScores
  }

  // TTV
  const tdMatch = text.match(/\b(?:TD|BP|Tens[ie])\s*[:-]?\s*(\d{2,3})\s*[/x]\s*(\d{2,3})\b/i) || text.match(/\b(\d{2,3})\s*[/x]\s*(\d{2,3})\s*mmHg\b/i)
  if (tdMatch) {
    s.td_systolic = tdMatch[1]
    s.td_diastolic = tdMatch[2]
  }

  const hrMatch = text.match(/\b(?:HR|Nadi|Pulse)\s*[:-]?\s*(\d{2,3})\b/i)
  if (hrMatch) s.hr = hrMatch[1]

  const rrMatch = text.match(/\b(?:RR|Resp)\s*[:-]?\s*(\d{1,2})\b/i)
  if (rrMatch) s.rr = rrMatch[1]

  const suhuMatch = text.match(/\b(?:Suhu|Temp|T|S)\s*[:-]?\s*(\d{2}(?:[.,]\d+)?)\b/i)
  if (suhuMatch) s.suhu = suhuMatch[1].replace(',', '.')

  const spo2Match = text.match(/\b(?:SpO2|Sat(?:urasi)?)\s*[:-]?\s*(\d{2,3})\s*%?\b/i)
  if (spo2Match) s.spo2 = spo2Match[1]

  const parseBilateral = (labelPattern: string): [boolean, boolean] | null => {
    const m = text.match(new RegExp(`${labelPattern}\\s*\\(\\s*([+-])\\s*(?:/\\s*([+-]))?\\s*\\)`, 'i'))
    if (!m) return null
    const right = m[1] === '+'
    const left = m[2] ? m[2] === '+' : right
    return [right, left]
  }

  // 2. Status Interna
  if (/(?:anemis|\bca)\s*\(\s*\+\s*(?:\/\s*\+\s*)?\)/i.test(text)) s.ca = true
  if (/(?:ikterik|\bsi)\s*\(\s*\+\s*(?:\/\s*\+\s*)?\)/i.test(text)) s.si = true
  if (/sianosis\s*\(\s*\+\s*\)/i.test(text)) s.sianosis = true
  if (/pembesaran\s*kgb\s*\(\s*\+\s*\)/i.test(text)) s.kgb = true
  if (/pembesaran\s*tiroid\s*\(\s*\+\s*\)/i.test(text)) s.tiroid = true
  const jvpMatch = text.match(/\bjvp\s*[:-]?\s*([0-9]+\s*[+-]\s*[0-9]+)/i)
  if (jvpMatch) s.jvp = jvpMatch[1].replace(/\s+/g, '')

  if (/irreguler/i.test(text) && /cor|jantung/i.test(text)) s.cor_reguler = false
  if (/s1\s*s2.*split/i.test(text)) s.cor_s1s2 = 'split'
  if (/\bs3\s*\(\s*\+\s*\)/i.test(text)) s.cor_s3 = true
  if (/\bs4\s*\(\s*\+\s*\)/i.test(text)) s.cor_s4 = true
  if (/murmur\s*\(\s*\+/i.test(text)) {
    s.cor_murmur = true
    if (/diastolik/i.test(text)) s.cor_murmur_fase = 'diastolik'
    else if (/sistolik/i.test(text)) s.cor_murmur_fase = 'sistolik'
  }
  const gallopMatch = text.match(/gallop\s*\(\s*\+(?:\s*(S3\/S4|S3|S4))?\s*\)/i)
  if (gallopMatch) {
    s.cor_gallop = true
    const gType = gallopMatch[1]?.toUpperCase()
    if (gType === 'S3/S4') {
      s.cor_gallop_tipe = 'S3_S4'
      s.cor_s3 = true
      s.cor_s4 = true
    } else if (gType === 'S3') {
      s.cor_gallop_tipe = 'S3'
      s.cor_s3 = true
    } else if (gType === 'S4') {
      s.cor_gallop_tipe = 'S4'
      s.cor_s4 = true
    }
  }
  if (/kardiomegali|batas\s*jantung\s*melebar/i.test(text)) s.cor_kardiomegali = true

  if (/perkusi\s+hipersonor/i.test(text)) s.pulmo_perkusi = 'hipersonor'
  else if (/perkusi\s+redup/i.test(text)) s.pulmo_perkusi = 'redup'
  else if (/perkusi\s+sonor/i.test(text)) s.pulmo_perkusi = 'sonor'

  if (/bronkovesikuler/i.test(text)) {
    s.pulmo_suara_napas = 'bronkovesikuler'
  } else if (/\bbronkial\b/i.test(text)) {
    s.pulmo_suara_napas = 'bronkial'
  } else if (/vesikuler.*menurun|vesikuler\s*\(-\/-\)|suara\s*nafas\s*menurun/i.test(text)) {
    s.pulmo_vesikuler = false
    s.pulmo_suara_napas = 'menurun'
  }
  if (/rhonki\s*\(\s*\+/i.test(text) && !/rhonki\s*\(-\/-\)/i.test(text)) s.pulmo_rhonki = true
  if (/wheezing\s*\(\s*\+/i.test(text) && !/wheezing\s*\(-\/-\)/i.test(text)) s.pulmo_wheezing = true

  const reverseZoneMap: Record<string, PulmoZoneId> = {
    'd atas': 'd_atas',
    'd tengah': 'd_tengah',
    'd bawah': 'd_bawah',
    's atas': 's_atas',
    's tengah': 's_tengah',
    's bawah': 's_bawah',
  }
  const pulmoZones: Partial<Record<PulmoZoneId, { ro?: boolean; wh?: boolean }>> = {}
  const roZoneMatch = text.match(/rhonki\s*\(\s*\+\s*:\s*([^)]+)\)/i)
  if (roZoneMatch) {
    for (const part of roZoneMatch[1].split(',')) {
      const zId = reverseZoneMap[part.trim().toLowerCase()]
      if (zId) pulmoZones[zId] = { ...pulmoZones[zId], ro: true }
    }
  }
  const whZoneMatch = text.match(/wheezing\s*\(\s*\+\s*:\s*([^)]+)\)/i)
  if (whZoneMatch) {
    for (const part of whZoneMatch[1].split(',')) {
      const zId = reverseZoneMap[part.trim().toLowerCase()]
      if (zId) pulmoZones[zId] = { ...pulmoZones[zId], wh: true }
    }
  }
  if (Object.keys(pulmoZones).length > 0) s.pulmo_zones = pulmoZones

  if (/nyeri\s*tekan\s*\(\s*\+/i.test(text)) {
    s.abd_nt = true
    const ntMatch = text.match(/nyeri\s*tekan\s*\(\s*\+\s*di\s*([^)]+)\)/i)
    if (ntMatch) {
      s.abd_nt_lokasi = ntMatch[1].trim()
      s.abd_nt_regions = ntMatch[1].split(',').map((x) => x.trim()).filter(Boolean)
    }
  }
  if (/defans|tegang/i.test(text) && /abdomen/i.test(text)) s.abd_supel = false
  if (/meteorismus\s*\(\s*\+\s*\)|\bmeteorismus\b/i.test(text) && !/meteorismus\s*\(-\)/i.test(text)) s.abd_meteorismus = true
  if (/asites\s*\(\s*\+\s*\)/i.test(text)) s.abd_asites = true
  if (/buli\s*penuh\s*\(\s*\+\s*\)/i.test(text)) s.abd_buli_penuh = true
  if (/metallic/i.test(text)) s.abd_bu = 'metallic'
  else if (/bising\s*usus[^,\n]*meningkat/i.test(text)) s.abd_bu = 'meningkat'
  else if (/bising\s*usus[^,\n]*menurun/i.test(text)) s.abd_bu = 'menurun'
  else if (/bising\s*usus[^,\n]*hilang/i.test(text)) s.abd_bu = 'hilang'
  const heparMatch = text.match(/hepar[^,\n]*teraba(?:\s+(\d+\s*jbak))?/i)
  if (heparMatch) {
    s.abd_hepar_teraba = true
    if (heparMatch[1]) s.abd_hepar_uk = heparMatch[1]
  }
  const lienMatch = text.match(/lien[^,\n]*teraba(?:\s+schuffner\s+(S\s*[IVX]+))?/i)
  if (lienMatch) {
    s.abd_lien_teraba = true
    if (lienMatch[1]) s.abd_lien_schuffner = lienMatch[1].replace(/\s+/g, ' ').toUpperCase()
  }

  if (/dingin|basah/i.test(text) && /akral/i.test(text)) s.akral_hangat = false
  if (/crt\s*>\s*2/i.test(text)) s.crt_cepat = false
  if (/edema\s*\(\s*\+(?:\s*di\s*|\s*\/\s*\+)?/i.test(text) && !/edema\s*\(-\/-\)/i.test(text)) {
    s.edema_ekstremitas = true
    const edLocMatch = text.match(/edema\s*\(\s*\+\s*di\s*([^)]+)\)/i)
    if (edLocMatch) s.edema_lokasi = edLocMatch[1].trim()
  }

  const perRegioMatch = text.match(/Per\s+regio:\s*([^\n]+)/i)
  if (perRegioMatch) {
    const limbMap: Record<string, NonNullable<keyof NonNullable<PemfisState['extremity_perf']>>> = {
      'sup d': 'ekstremitas_atas_kanan',
      'sup s': 'ekstremitas_atas_kiri',
      'inf d': 'ekstremitas_bawah_kanan',
      'inf s': 'ekstremitas_bawah_kiri',
    }
    const perf: NonNullable<PemfisState['extremity_perf']> = {}
    for (const chunk of perRegioMatch[1].split('|')) {
      const m = chunk.trim().match(/^(Sup D|Sup S|Inf D|Inf S)\s*\(([^)]+)\)/i)
      if (!m) continue
      const key = limbMap[m[1].toLowerCase()]
      if (!key) continue
      const desc = m[2].toLowerCase()
      perf[key] = {
        akralDingin: /akral\s*dingin/.test(desc),
        crtLambat: /crt\s*>\s*2/.test(desc),
        edema: /edema/.test(desc),
        edemaType: /non-pitting/.test(desc) ? 'non-pitting' : /edema/.test(desc) ? 'pitting' : undefined,
      }
    }
    if (Object.keys(perf).length > 0) s.extremity_perf = perf
  }

  // 3. Status Lokalis
  const lokalisMatch = text.match(/\[Status Lokalis\]\s*([\s\S]*?)(?=\n\[|$)/i)
  if (lokalisMatch) {
    const validJenis = new Set<LokalisMarker['jenis']>(['luka', 'nyeri', 'fraktur', 'benjolan', 'ruam', 'edema', 'lainnya'])
    const parsedMarkers: LokalisMarker[] = []
    for (const line of lokalisMatch[1].split('\n')) {
      const m = line.match(/^-\s*Regio\s+(.+?)\s*\((anterior|posterior)(?:\s*\[(\d+)\s*,\s*(\d+)\])?\)\s*:\s*([a-zA-Z]+)\s*-\s*(.+)$/i)
      if (!m) continue
      const jenisRaw = m[5].toLowerCase() as LokalisMarker['jenis']
      parsedMarkers.push({
        id: `m-${parsedMarkers.length}-${Date.now()}`,
        region: m[1].trim(),
        view: m[2].toLowerCase() as 'anterior' | 'posterior',
        x: m[3] ? Math.min(100, Math.max(0, parseInt(m[3], 10))) : 50,
        y: m[4] ? Math.min(100, Math.max(0, parseInt(m[4], 10))) : 50,
        jenis: validJenis.has(jenisRaw) ? jenisRaw : 'lainnya',
        catatan: m[6].trim() === 'Temuan positif' ? '' : m[6].trim(),
      })
    }
    if (parsedMarkers.length > 0) s.markers = parsedMarkers
  }

  // 4. Status Neurologis
  if (/kaku\s*kuduk\s*\(\s*\+\s*\)/i.test(text)) s.kaku_kuduk = true
  if (/kernig\s*\(\s*\+\s*\/\s*\+\s*\)|\bkernig\s*\(\s*\+\s*\)/i.test(text)) s.kernig = true
  if (/brudzinski\s*i\s*\(\s*\+\s*\)/i.test(text)) s.brudzinski1 = true
  if (/brudzinski\s*ii\s*\(\s*\+/i.test(text)) s.brudzinski2 = true
  if (/brudzinski\s*iii\s*\(\s*\+/i.test(text)) s.brudzinski3 = true
  if (/brudzinski\s*iv\s*\(\s*\+/i.test(text)) s.brudzinski4 = true

  // N.VII
  if (/parese.*n\.?\s*vii.*dextra.*sentral/i.test(text)) {
    s.n7_wajah = 'parese_dextra_sentral'
  } else if (/parese.*n\.?\s*vii.*dextra.*perifer/i.test(text) || /bell'?s.*dextra/i.test(text)) {
    s.n7_wajah = 'parese_dextra_perifer'
  } else if (/parese.*n\.?\s*vii.*sinistra.*sentral/i.test(text)) {
    s.n7_wajah = 'parese_sinistra_sentral'
  } else if (/parese.*n\.?\s*vii.*sinistra.*perifer/i.test(text) || /bell'?s.*sinistra/i.test(text)) {
    s.n7_wajah = 'parese_sinistra_perifer'
  }

  // Pupil, RCL, RCTL, Ptosis
  const pupilMatch = text.match(/pupil.*(?:isokor|anisokor).*\(?(\d)\s*mm\s*[/x]\s*(\d)\s*mm\)?/i)
  if (pupilMatch) {
    s.pupil_kanan_mm = parseInt(pupilMatch[1], 10)
    s.pupil_kiri_mm = parseInt(pupilMatch[2], 10)
  }
  if (/anisokor/i.test(text)) s.isokor = false
  const rclBi = parseBilateral('\\bRCL')
  if (rclBi) {
    s.rcl_kanan = rclBi[0]
    s.rcl_kiri = rclBi[1]
  }
  const rctlBi = parseBilateral('\\bRCTL')
  if (rctlBi) {
    s.rctl_kanan = rctlBi[0]
    s.rctl_kiri = rctlBi[1]
  }
  const ptosisBi = parseBilateral('\\bPtosis')
  if (ptosisBi) {
    s.ptosis_kanan = ptosisBi[0]
    s.ptosis_kiri = ptosisBi[1]
  }

  // N.XII
  if (/deviasi\s*(?:ke\s*)?kanan/i.test(text) && /lidah|n\.?\s*xii/i.test(text)) {
    s.n12_lidah = 'deviasi_kanan'
  } else if (/deviasi\s*(?:ke\s*)?kiri/i.test(text) && /lidah|n\.?\s*xii/i.test(text)) {
    s.n12_lidah = 'deviasi_kiri'
  }

  // N. Cranialis I-XII terstruktur
  const cnEntries: CranialNerveEntry[] = []
  const cnRegex = /Parese\s+(N\.\s*(?:XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I))\s*\((UMN|LMN)\s+(D|S|Bilat)\)/gi
  let cnMatch: RegExpExecArray | null
  while ((cnMatch = cnRegex.exec(text)) !== null) {
    const normNerve = cnMatch[1].replace(/\s+/g, ' ').replace(/^N\.\s*/i, 'N. ').toUpperCase() as CranialNerveId
    cnEntries.push({
      id: `cn-${cnEntries.length}-${normNerve}`,
      nerve: normNerve,
      lesionType: cnMatch[2].toUpperCase() as 'UMN' | 'LMN',
      side: cnMatch[3].toLowerCase() === 'bilat' ? 'Bilat' : (cnMatch[3].toUpperCase() as 'D' | 'S'),
    })
  }
  if (s.n7_wajah !== 'normal' && !cnEntries.some((c) => c.nerve === 'N. VII')) {
    cnEntries.push({
      id: 'cn-n7',
      nerve: 'N. VII',
      lesionType: s.n7_wajah.includes('perifer') ? 'LMN' : 'UMN',
      side: s.n7_wajah.includes('sinistra') ? 'S' : 'D',
    })
  }
  if (s.n12_lidah !== 'normal' && !cnEntries.some((c) => c.nerve === 'N. XII')) {
    cnEntries.push({
      id: 'cn-n12',
      nerve: 'N. XII',
      lesionType: 'UMN',
      side: s.n12_lidah === 'deviasi_kiri' ? 'S' : 'D',
    })
  }
  if (cnEntries.length > 0) {
    s.cranial_nerves = cnEntries
  }

  // Motorik 4 kuadran (mendukung modifier 4- / 4+) & Tonus
  const motorikQuadMatch = text.match(
    /\b(?:motorik|kekuatan)\s*[:-]?\s*([0-5]{1,4}[+-]?)\s*[/x]\s*([0-5]{1,4}[+-]?)\s*(?:[\n//,;|-]+|\s+)\s*([0-5]{1,4}[+-]?)\s*[/x]\s*([0-5]{1,4}[+-]?)/i
  )
  if (motorikQuadMatch) {
    const parseQuad = (token: string): [number, '-' | '+' | undefined] => {
      const n = parseInt(token.charAt(0), 10)
      const val = Number.isNaN(n) ? 5 : n
      const modMatch = token.match(/([+-])$/)
      return [val, modMatch ? (modMatch[1] as '-' | '+') : undefined]
    }
    const [vSk, mSk] = parseQuad(motorikQuadMatch[1])
    const [vSki, mSki] = parseQuad(motorikQuadMatch[2])
    const [vIk, mIk] = parseQuad(motorikQuadMatch[3])
    const [vIki, mIki] = parseQuad(motorikQuadMatch[4])
    s.motorik_sk = vSk
    s.motorik_ski = vSki
    s.motorik_ik = vIk
    s.motorik_iki = vIki
    if (mSk || mSki || mIk || mIki) {
      s.motorik_mod = {
        ...(mSk ? { sk: mSk } : {}),
        ...(mSki ? { ski: mSki } : {}),
        ...(mIk ? { ik: mIk } : {}),
        ...(mIki ? { iki: mIki } : {}),
      }
    }
  }
  const tonusQuadMatch = text.match(
    /\btonus\s+(normotonus|spastik|hipotonus|rigid)\s*\/\s*(normotonus|spastik|hipotonus|rigid)\s*\/\/\s*(normotonus|spastik|hipotonus|rigid)\s*\/\s*(normotonus|spastik|hipotonus|rigid)\b/i
  )
  if (tonusQuadMatch) {
    const tSk = tonusQuadMatch[1].toLowerCase() as PemfisState['tonus']
    const tSki = tonusQuadMatch[2].toLowerCase() as PemfisState['tonus']
    const tIk = tonusQuadMatch[3].toLowerCase() as PemfisState['tonus']
    const tIki = tonusQuadMatch[4].toLowerCase() as PemfisState['tonus']
    s.tonus_per_regio = {
      ekstremitas_atas_kanan: tSk,
      ekstremitas_atas_kiri: tSki,
      ekstremitas_bawah_kanan: tIk,
      ekstremitas_bawah_kiri: tIki,
    }
    s.tonus = [tSk, tSki, tIk, tIki].find((t) => t !== 'normotonus') || 'normotonus'
  } else if (/\btonus\s+spastik\b/i.test(text)) s.tonus = 'spastik'
  else if (/\btonus\s+hipotonus\b/i.test(text)) s.tonus = 'hipotonus'
  else if (/\btonus\s+rigid\b/i.test(text)) s.tonus = 'rigid'
  else if (/\btonus\s+normotonus\b/i.test(text)) s.tonus = 'normotonus'

  // Refleks Fisiologis
  const parsePhysio = (code: string, assign: (r: string, l: string) => void) => {
    const m = text.match(new RegExp(`\\b${code}\\s*\\(\\s*([^/)]+)\\s*\\/\\s*([^)]+)\\s*\\)`, 'i'))
    if (m) assign(m[1].trim(), m[2].trim())
  }
  parsePhysio('BPR', (r, l) => { s.bpr_kanan = r; s.bpr_kiri = l })
  parsePhysio('TPR', (r, l) => { s.tpr_kanan = r; s.tpr_kiri = l })
  parsePhysio('KPR', (r, l) => { s.kpr_kanan = r; s.kpr_kiri = l })
  parsePhysio('APR', (r, l) => { s.apr_kanan = r; s.apr_kiri = l })

  // Refleks Patologis
  const babBi = parseBilateral('Babinski')
  if (babBi) {
    s.babinski_kanan = babBi[0]
    s.babinski_kiri = babBi[1]
  } else if (/babinski.*kanan\s*\(\s*\+\s*\)/i.test(text)) {
    s.babinski_kanan = true
  } else if (/babinski.*kiri\s*\(\s*\+\s*\)/i.test(text)) {
    s.babinski_kiri = true
  }
  const chadBi = parseBilateral('Chaddock')
  if (chadBi) {
    s.chaddock_kanan = chadBi[0]
    s.chaddock_kiri = chadBi[1]
  }
  const hoffBi = parseBilateral('Hoffman(?:-Tromner)?')
  if (hoffBi) {
    s.hoffman_kanan = hoffBi[0]
    s.hoffman_kiri = hoffBi[1]
  }

  // Sensorik
  if (/hemihipestesi.*dextra|hemihipestesi.*kanan/i.test(text)) {
    s.sensorik_tipe = 'hemi_kanan'
  } else if (/hemihipestesi.*sinistra|hemihipestesi.*kiri/i.test(text)) {
    s.sensorik_tipe = 'hemi_kiri'
  } else if (/parahipestesi/i.test(text)) {
    s.sensorik_tipe = 'parahipestesi'
    const lvlMatch = text.match(/sensoric?\s*level\s*(?:setinggi)?\s*([a-zA-Z0-9-]+)/i)
    if (lvlMatch) s.sensorik_level = lvlMatch[1].trim()
  } else if (/glove.*stocking/i.test(text)) {
    s.sensorik_tipe = 'glove_stocking'
  }

  // Vertebra & Ginjal
  if (/gibbus\s*\(\s*\+\s*\)/i.test(text)) s.vert_gibbus = true
  if (/skoliosis\s*\(\s*\+\s*\)/i.test(text)) s.vert_skoliosis = true
  if (/nyeri\s*tekan\s*prosesus\s*spinosus\s*\(\s*\+\s*\)/i.test(text)) s.vert_nyeri_spinosus = true
  const cvaBi = parseBilateral('(?:nyeri\\s*ketok\\s*)?CVA')
  if (cvaBi) {
    s.uro_cva_kanan = cvaBi[0]
    s.uro_cva_kiri = cvaBi[1]
  }
  if (/ballott?ement\s*\(\s*\+\s*\)/i.test(text)) s.uro_ballottement = true

  // Tes Provokasi Punggung
  const provDefs: Array<{ id: ProvokasiPunggungId; pattern: string }> = [
    { id: 'lasegue', pattern: 'Lasegue' },
    { id: 'bragard', pattern: 'Bragard' },
    { id: 'sicard', pattern: 'Sicard' },
    { id: 'patrick', pattern: '(?<!Contra-)Patrick' },
    { id: 'contra_patrick', pattern: 'Contra-?Patrick' },
  ]
  const parsedProv: Partial<Record<ProvokasiPunggungId, { kanan?: boolean; kiri?: boolean }>> = {}
  for (const pDef of provDefs) {
    const res = parseBilateral(pDef.pattern)
    if (res && (res[0] || res[1])) {
      parsedProv[pDef.id] = { kanan: res[0], kiri: res[1] }
    }
  }
  if (Object.keys(parsedProv).length > 0) s.prov_punggung = parsedProv

  // ANS & Sakral
  if (/bak\s*\(\s*retensi\s*\)|retensi\s*urin/i.test(text)) s.ans_bak = 'retensi'
  else if (/bak\s*\(\s*inkontinensia\s*\)/i.test(text)) s.ans_bak = 'inkontinensia'
  else if (/bak\s*\(\s*kateter\s*\)|terpasang\s*kateter/i.test(text)) s.ans_bak = 'kateter'
  if (/bab\s*\(\s*inkontinensia\s*\)/i.test(text)) s.ans_bab = 'inkontinensia'
  else if (/bab\s*\(\s*konstipasi\s*\)/i.test(text)) s.ans_bab = 'konstipasi'
  if (/perspirasi\s*\(\s*hipohidrosis\s*\)/i.test(text)) s.ans_perspirasi = 'hipohidrosis'
  else if (/perspirasi\s*\(\s*hiperhidrosis\s*\)/i.test(text)) s.ans_perspirasi = 'hiperhidrosis'
  if (/\btsa\s*\(\s*menurun\s*\)/i.test(text)) s.ans_tsa = 'menurun'
  if (/\bbcr\s*\(\s*menurun\s*\)/i.test(text)) s.ans_bcr = 'menurun'

  // Saraf Tepi & Gerak
  const tremorMatch = text.match(/tremor\s*\(\s*(resting|postural|action)\s*\)/i)
  if (tremorMatch) s.tremor = tremorMatch[1].toLowerCase() as 'resting' | 'postural' | 'action'
  const tinelBi = parseBilateral('\\bTinel')
  if (tinelBi) {
    s.tinel_kanan = tinelBi[0]
    s.tinel_kiri = tinelBi[1]
  }
  const phalenBi = parseBilateral('\\bPhalen')
  if (phalenBi) {
    s.phalen_kanan = phalenBi[0]
    s.phalen_kiri = phalenBi[1]
  }

  // Tes Khusus Neurologis
  const specialNames: SpecialNeuroTestName[] = [
    'Beevor Sign',
    'Hoover Sign',
    'Lhermitte Sign',
    'Romberg Test',
    'Tes Jari-Hidung',
    'Disdiadokokinesia',
    'Tes Tumit-Lutut',
  ]
  const specialEntries: SpecialNeuroTestEntry[] = []
  for (const name of specialNames) {
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(`${esc}\\s*\\((?:(D|S|Bilat)\\s*:\\s*)?([^)]+)\\)`, 'gi')
    let tm: RegExpExecArray | null
    while ((tm = re.exec(text)) !== null) {
      specialEntries.push({
        id: `sn-${specialEntries.length}-${name}`,
        name,
        side: tm[1] ? (tm[1] === 'Bilat' ? 'Bilat' : (tm[1].toUpperCase() as 'D' | 'S')) : undefined,
        result: tm[2].trim(),
      })
    }
  }
  if (specialEntries.length > 0) s.special_neuro_tests = specialEntries

  // Catatan Regio manual
  const regionSectionMatch = text.match(/\[Catatan Regio\]\s*([\s\S]*?)(?=\n\[|$)/i)
  if (regionSectionMatch) {
    const notes: Record<string, string> = {}
    for (const line of regionSectionMatch[1].split('\n')) {
      const m = line.match(/^-\s*([a-z0-9_]+)\s*:\s*(.+)$/i)
      if (m) notes[m[1]] = m[2].trim()
    }
    if (Object.keys(notes).length > 0) s.region_notes = notes
  }

  const catatanTambahanMatch = text.match(/\[Catatan Tambahan\]\s*([\s\S]*?)(?=\n\[|$)/i)
  if (catatanTambahanMatch && catatanTambahanMatch[1].trim()) {
    s.catatan_tambahan = catatanTambahanMatch[1].trim()
  }

  return s
}
