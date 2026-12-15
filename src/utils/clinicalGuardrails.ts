import type { DiagnosisItem, KategoriTerapi, TerapiItem } from '../db'
import { getDoctorSpecialty } from '../auth'
import { resolveIcd10, STANDARD_PROCEDURES, lookupDrugFornasInfo } from './clinicalDictionary'
import { parseGcsTokens } from './pemfisParser'

export interface ClinicalNotice {
  id: string
  severity: 'critical' | 'warning' | 'info'
  category: 'duplikasi' | 'kontraindikasi' | 'pdx' | 'konsul' | 'klinis' | 'icd10' | 'mrs'
  title: string
  detail: string
  swapPrimaryIndex?: number
  suggestedItem?: {
    nama_item: string
    icd9?: string
    dosis_keterangan: string
    kategori: KategoriTerapi
  }
}

function suggestFromProcedures(
  canonicalName: string,
  dosis_keterangan: string,
  kategori: KategoriTerapi
): NonNullable<ClinicalNotice['suggestedItem']> {
  const q = canonicalName.toLowerCase()
  const found =
    STANDARD_PROCEDURES.find((p) => p.name.toLowerCase() === q) ||
    STANDARD_PROCEDURES.find((p) => p.name.toLowerCase().includes(q) || p.aliases?.some((a) => a.toLowerCase() === q))
  return {
    nama_item: found ? found.name : canonicalName,
    icd9: found?.icd9,
    dosis_keterangan,
    kategori,
  }
}

const ROUTE_PREFIX_RE =
  /^(?:(?:po|iv|im|sc|drip|bolus|inj|injeksi|infus|inf|ivfd|tab|tablet|kaps|kapsul|syr|sirup|supp|oral|topikal)\s*\.?\s*)+/i

export function normalizeTherapyName(name: string): string {
  return name
    .toLowerCase()
    .replace(ROUTE_PREFIX_RE, '')
    .replace(/\b0[.,]9\s*%\b/g, '')
    .replace(/\bnacl\b/g, 'ns')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\bondancetron\b/g, 'ondansetron')
    .replace(/\bmetoklopramid\b|\bmetoclopramid\b|\bmetochlopramid(?:e)?\b/g, 'metoclopramide')
    .replace(/\bdipenhidramin\b|\bdiphenhidramin\b/g, 'diphenhydramine')
    .replace(/\bnicardipin\b/g, 'nicardipine')
    .replace(/\bciticolin\b|\bciticholine\b/g, 'citicoline')
    .replace(/\bomeprazol\b/g, 'omeprazole')
    .replace(/\branitidin\b/g, 'ranitidine')
    .replace(/\bketorolak\b/g, 'ketorolac')
    .replace(/\bparasetamol\b/g, 'paracetamol')
    .replace(/\bkaptopril\b/g, 'captopril')
    .replace(/\bamlodipin\b/g, 'amlodipine')
    .replace(/\bflunarizin\b/g, 'flunarizine')
    .replace(/\bbetahistin\b/g, 'betahistine')
    .replace(/\s+/g, ' ')
    .trim()
}

const UPPER_ACRONYMS = new Set([
  'PO', 'IV', 'IM', 'SC', 'SL', 'PNGT', 'IVFD', 'NS', 'RL', 'D5', 'D10',
  'HOBE', 'O2', 'NC', 'NRM', 'NGT', 'DC', 'OPA', 'EKG', 'ECG', 'CT', 'MRI',
  'MSCT', 'USG', 'DL', 'GDA', 'GDS', 'GDP', 'GD2PP', 'BGA', 'AGD', 'AU',
  'SE', 'PA', 'PK', 'BTA', 'TTV', 'GCS', 'CITO', 'ICU', 'IGD', 'NPO', 'KSR', 'KCL',
])

const ROUTE_CASE_MAP: Record<string, string> = {
  'inj': 'Inj.',
  'inj.': 'Inj.',
  'injeksi': 'Inj.',
  'drip': 'Drip',
  'tab': 'Tab.',
  'tab.': 'Tab.',
  'supp': 'Supp.',
  'supp.': 'Supp.',
  'syr': 'Syr.',
  'syr.': 'Syr.',
  'po': 'PO',
  'sl': 'SL',
  'pngt': 'PNGT',
  'ivfd': 'IVFD',
  'hobe': 'HOBE',
}

export function formatClinicalItemCase(raw: string): string {
  const s = raw.trim()
  if (!s) return s

  return s
    .split(/\s+/)
    .map((word, idx) => {
      const bare = word.replace(/[.,:;()]+$/, '')
      const suffix = word.slice(bare.length)
      const lower = bare.toLowerCase()
      if (idx === 0 && ROUTE_CASE_MAP[lower]) return ROUTE_CASE_MAP[lower]
      if (lower === 'hba1c') return 'HbA1c' + suffix
      if (UPPER_ACRONYMS.has(bare.toUpperCase())) return bare.toUpperCase() + suffix
      if (/^(?:0[.,]9%|0[.,]45%|\d+°?)$/.test(bare)) return word
      const letters = bare.replace(/[^a-zA-Z]/g, '')
      if (letters.length >= 2 && (bare === bare.toUpperCase() || bare === bare.toLowerCase())) {
        return lower.charAt(0).toUpperCase() + lower.slice(1) + suffix
      }
      return word
    })
    .join(' ')
}

export function formatClinicalDoseCase(raw: string): string {
  const s = raw.trim()
  if (!s) return s
  return s
    .replace(/(\d+)\s*[xX×]\s*(\d+)/g, '$1 × $2')
    .replace(/\b(MG|Mg|MCG|Mcg|GR|Gr|ML|Ml|CC|Cc|TPM|Tpm|GTT|Gtt|LPM|Lpm|AMP|Amp|VIAL|Vial|TAB|Tab|KAPS|Kaps|FLS|Fls|KOLF|Kolf|PUFF|Puff|TETES|Tetes|JAM|Jam|HARI|Hari|KP|Kp)\b/g, (m) => m.toLowerCase())
    .replace(/\b(IV|Iv|IM|Im|SC|Sc|PO|Po|SL|Sl|PNGT|Pngt|CITO|Cito|NC|Nc|NRM|Nrm)\b/g, (m) => m.toUpperCase())
}

export function getTherapyConflictMap(items: TerapiItem[]): Map<number, string> {
  const map = new Map<number, string>()
  const addConflict = (idx: number, msg: string) => {
    const prev = map.get(idx)
    if (!prev) map.set(idx, msg)
    else if (!prev.includes(msg)) map.set(idx, `${prev} • ${msg}`)
  }

  const nameIndices = new Map<string, number[]>()
  const classIndices = new Map<string, { label: string; indices: number[]; norms: Set<string> }>()

  items.forEach((item, idx) => {
    if (item.status === 'stop' || !item.nama_item.trim() || item.kategori === 'Diagnostik') return
    const norm = normalizeTherapyName(item.nama_item)
    if (!norm) return

    const arr = nameIndices.get(norm) || []
    arr.push(idx)
    nameIndices.set(norm, arr)

    const clsInfo = findDrugClass(norm)
    if (clsInfo) {
      const existing = classIndices.get(clsInfo.cls) || { label: clsInfo.label, indices: [], norms: new Set<string>() }
      existing.indices.push(idx)
      existing.norms.add(norm)
      classIndices.set(clsInfo.cls, existing)
    }
  })

  for (const [, idxs] of nameIndices) {
    if (idxs.length > 1) {
      for (const idx of idxs) addConflict(idx, 'Obat ganda / duplikat')
    }
  }

  for (const [, info] of classIndices) {
    if (info.norms.size > 1) {
      for (const idx of info.indices) addConflict(idx, `Segolongan: ${info.label}`)
    }
  }

  // Interaksi mayor antar-obat aktif
  const findIdx = (re: RegExp) =>
    items
      .map((it, idx) => (it.status !== 'stop' && re.test(`${it.nama_item} ${it.dosis_keterangan}`) ? idx : -1))
      .filter((idx) => idx >= 0)

  const pairChecks: [RegExp, RegExp, string][] = [
    [/\bclopidogrel\b/i, /\b(?:omeprazole|esomeprazole)\b/i, 'Interaksi Clopidogrel + PPI'],
    [/\b(?:aspilet|aspirin|miniaspi|clopidogrel|ticagrelor)\b/i, /\b(?:ketorolac|ibuprofen|meloxicam|diklofenak)\b/i, 'Interaksi Antiplatelet + NSAID'],
    [/\b(?:spironolakton|spironolactone)\b/i, /\b(?:captopril|ramipril|lisinopril|candesartan|valsartan|losartan)\b/i, 'Risiko hiperkalemia'],
    [/\bsimvastatin\b/i, /\bamlodipin(?:e)?\b/i, 'Interaksi Simvastatin + Amlodipine'],
    [/\bondansetron\b/i, /\b(?:amiodaron|haloperidol|domperidon)\b/i, 'Risiko QT memanjang'],
  ]
  for (const [reA, reB, msg] of pairChecks) {
    const a = findIdx(reA)
    const b = findIdx(reB)
    if (a.length && b.length) {
      for (const idx of [...a, ...b]) addConflict(idx, msg)
    }
  }

  return map
}

export function getSecondaryDxTier(dx: DiagnosisItem): number {
  const n = dx.nama_diagnosis.toLowerCase()
  if (/\?|\bsusp\b|\bdd\b/i.test(n)) return 3 // Diagnosis tentatif / DD paling bawah
  if (
    /\b(?:hemiparese|hemiparesis|hemiplegi|disfagia|afasia|disartria|pneumonia|aspirasi|aki\b|hipokalemia|hiponatremia|hiperkalemia|hiperglikemia|hipoglikemia|sepsis|edema\s*serebri|herniasi|kejang|status\s*konvulsivus|ul[ck]us|hematemesis|melena)\b/i.test(
      n
    )
  ) {
    return 1 // Komplikasi & defisit akut
  }
  return 2 // Komorbid kronis / faktor risiko / lainnya
}

export function sortDiagnosisItems(items: DiagnosisItem[]): DiagnosisItem[] {
  if (items.length <= 2) return items
  const primary = { ...items[0], kategori: 'Utama' as const }
  const secondary = items
    .slice(1)
    .map((d) => ({ ...d, kategori: 'Sekunder' as const }))
    .sort((a, b) => getSecondaryDxTier(a) - getSecondaryDxTier(b))
  return [primary, ...secondary]
}

export function getPdxTier(item: TerapiItem): number {
  const n = item.nama_item.toLowerCase()
  if (/\b(?:ekg|ecg)\b/i.test(n)) return 1
  if (/\b(?:ct[\s-]?scan|msct|mri|xray|x-ray|rontgen|ro\b|foto\s*thorax|thorax|usg|echo|radiologi)\b/i.test(n)) return 2
  if (/\b(?:eeg|tcd|emg|ncv|lumbal\s*pungsi|funduskopi)\b/i.test(n)) return 3
  if (/\b(?:dl\b|darah\s*lengkap|gda|gds|ur\/cr|ureum|kreatinin|elektrolit|se\b|na\/k|bga|agd|troponin|d-?dimer|fh\b|faal\s*hemostasis|pt\/?aptt|inr)\b/i.test(n)) return 4
  if (/\b(?:gdp|gd2pp|hba1c|lipid|kolesterol|au\b|asam\s*urat|albumin|sgot|sgpt|lab)\b/i.test(n)) return 5
  if (/\b(?:kultur|mikro|bta|pa\b|biopsi)\b/i.test(n)) return 6
  if (/\b(?:konsul|raber|alih\s*rawat|sp\.)\b/i.test(n)) return 7
  return 8
}

function getPharmaSubTier(n: string): number {
  if (/\b(?:phenytoin|fenitoin|diazepam|levetiracetam|valproat|furosemide|dexamethasone|deksametason|methylprednisolone|metilprednisolon)\b/i.test(n)) return 1 // Antikejang / Diuretik IV / Steroid IV
  if (/\b(?:omeprazole|pantoprazole|lansoprazole|esomeprazole|rabeprazole|ranitidine|famotidine|sukralfat|sucralfate|antasida)\b/i.test(n)) return 2 // Gastroprotektan
  if (/\b(?:ondansetron|ondancetron|metoclopramide|metochlopramide|domperidone|granisetron)\b/i.test(n)) return 3 // Antimual
  if (/\b(?:paracetamol|ketorolac|metamizole|santagesik|antrain|ibuprofen|meloxicam|diklofenak|tramadol)\b/i.test(n)) return 4 // Antinyeri / Antipiretik
  if (/\b(?:diphenhydramine|dipenhidramin|betahistine|flunarizine|dimenhydrinate)\b/i.test(n)) return 5 // Antipusing / Antihistamin
  if (/\b(?:citicoline|citicholine|piracetam|mecobalamin|vit\s*b|neurobion|beneuron|b\s*complex|asam\s*folat)\b/i.test(n)) return 6 // Neuroprotektan / Vitamin
  if (/\b(?:ceftriaxone|cefotaxime|cefixime|levofloxacin|ciprofloxacin|azithromycin|meropenem|metronidazole|amoxicillin)\b/i.test(n)) return 7 // Antibiotik
  if (/\b(?:aspilet|aspirin|clopidogrel|ticagrelor|simvastatin|atorvastatin|rosuvastatin)\b/i.test(n)) return 8 // Antiplatelet & Statin
  if (/\b(?:candesartan|valsartan|losartan|amlodipine|captopril|ramipril|bisoprolol|spironolakton|nicardipine)\b/i.test(n)) return 9 // AntiHT
  return 10
}

export function getPtxTier(item: TerapiItem): number {
  const n = `${item.nama_item} ${item.dosis_keterangan}`.toLowerCase()
  if (item.kategori === 'Diagnostik') return getPdxTier(item)
  if (item.kategori === 'Monitoring' || /\b(?:observasi|monitoring|balance\s*cairan|cek\s*gda|ttv\b)\b/i.test(n)) return 95
  if (item.kategori === 'Edukasi' || /\b(?:edukasi|kie)\b/i.test(n)) return 98
  if (/\b(?:hobe|head\s*(?:trunk\s*)?up|posisi|semifowler|fowler)\b/i.test(n)) return 20
  if (/\b(?:o2|oksigen|nasal\s*c|nc\b|nrm\b|masker)\b/i.test(n)) return 30
  if (/\b(?:nebul|inhalasi|combivent|pulmicort|ventolin|budesonide)\b/i.test(n)) return 35
  if (item.kategori === 'Non-Farmakologi' || /\b(?:fisioterapi|puasa|gc\b|spooling|ngt|kateter|dc\b|mayo|opa|tirah\s*baring|bed\s*rest|rawat\s*luka|suction)\b/i.test(n)) {
    return 10
  }
  if (/\b(?:ivfd|infus\s*(?:ns|rl|asering|d5|d10|ka-?en)|^ns\b|^rl\b|^asering\b)\b/i.test(item.nama_item)) return 40
  if (/\b(?:drip|loading|nicardipine|nicardipin|manitol|mannitol|norepinephrine|dopamine|dobutamine)\b/i.test(n)) return 50
  if (/\b(?:insulin|apidra|novorapid|lantus|levemir|humalog)\b/i.test(n) || /\bsc\b/i.test(item.dosis_keterangan)) return 75
  if (/\b(?:supp|suppositoria|salep|krim|topikal|tetes)\b/i.test(n)) return 88
  const sub = getPharmaSubTier(n)
  const isOral = /^(?:po|oral|sl|pngt|tab|kaps)\b/i.test(item.nama_item.trim()) || /\b(?:po|oral|sl|pngt)\b/i.test(item.dosis_keterangan)
  if (!isOral && /^(?:inj|injeksi)\b/i.test(item.nama_item.trim())) {
    return 60 + sub
  }
  if (isOral) {
    return 80 + sub
  }
  return 70 + sub
}

export function sortTherapyItems(items: TerapiItem[]): TerapiItem[] {
  return [...items].sort((a, b) => {
    if (a.kategori === 'Diagnostik' && b.kategori !== 'Diagnostik') return -1
    if (a.kategori !== 'Diagnostik' && b.kategori === 'Diagnostik') return 1
    if (a.kategori === 'Diagnostik' && b.kategori === 'Diagnostik') {
      return getPdxTier(a) - getPdxTier(b)
    }
    return getPtxTier(a) - getPtxTier(b)
  })
}

const DRUG_CLASS_MAP: { token: string; cls: string; label: string }[] = [
  { token: 'ondansetron', cls: 'antiemetik', label: 'Antiemetik' },
  { token: 'metoclopramide', cls: 'antiemetik', label: 'Antiemetik' },
  { token: 'domperidone', cls: 'antiemetik', label: 'Antiemetik' },
  { token: 'domperidon', cls: 'antiemetik', label: 'Antiemetik' },
  { token: 'granisetron', cls: 'antiemetik', label: 'Antiemetik' },
  { token: 'simvastatin', cls: 'statin', label: 'Statin' },
  { token: 'atorvastatin', cls: 'statin', label: 'Statin' },
  { token: 'rosuvastatin', cls: 'statin', label: 'Statin' },
  { token: 'pravastatin', cls: 'statin', label: 'Statin' },
  { token: 'omeprazole', cls: 'gastroprotektor', label: 'Gastroprotektor (PPI/H2RA)' },
  { token: 'pantoprazole', cls: 'gastroprotektor', label: 'Gastroprotektor (PPI/H2RA)' },
  { token: 'lansoprazole', cls: 'gastroprotektor', label: 'Gastroprotektor (PPI/H2RA)' },
  { token: 'esomeprazole', cls: 'gastroprotektor', label: 'Gastroprotektor (PPI/H2RA)' },
  { token: 'rabeprazole', cls: 'gastroprotektor', label: 'Gastroprotektor (PPI/H2RA)' },
  { token: 'ranitidine', cls: 'gastroprotektor', label: 'Gastroprotektor (PPI/H2RA)' },
  { token: 'famotidine', cls: 'gastroprotektor', label: 'Gastroprotektor (PPI/H2RA)' },
  { token: 'candesartan', cls: 'arb', label: 'ARB' },
  { token: 'valsartan', cls: 'arb', label: 'ARB' },
  { token: 'losartan', cls: 'arb', label: 'ARB' },
  { token: 'telmisartan', cls: 'arb', label: 'ARB' },
  { token: 'irbesartan', cls: 'arb', label: 'ARB' },
  { token: 'captopril', cls: 'acei', label: 'ACE-Inhibitor' },
  { token: 'ramipril', cls: 'acei', label: 'ACE-Inhibitor' },
  { token: 'lisinopril', cls: 'acei', label: 'ACE-Inhibitor' },
  { token: 'enalapril', cls: 'acei', label: 'ACE-Inhibitor' },
  { token: 'amlodipine', cls: 'ccb', label: 'CCB' },
  { token: 'amlodipin', cls: 'ccb', label: 'CCB' },
  { token: 'nifedipine', cls: 'ccb', label: 'CCB' },
  { token: 'nicardipine', cls: 'ccb', label: 'CCB' },
  { token: 'diltiazem', cls: 'ccb', label: 'CCB' },
  { token: 'bisoprolol', cls: 'betablocker', label: 'Beta-Blocker' },
  { token: 'propranolol', cls: 'betablocker', label: 'Beta-Blocker' },
  { token: 'carvedilol', cls: 'betablocker', label: 'Beta-Blocker' },
  { token: 'metoprolol', cls: 'betablocker', label: 'Beta-Blocker' },
  { token: 'ketorolac', cls: 'nsaid', label: 'NSAID' },
  { token: 'ibuprofen', cls: 'nsaid', label: 'NSAID' },
  { token: 'meloxicam', cls: 'nsaid', label: 'NSAID' },
  { token: 'diklofenak', cls: 'nsaid', label: 'NSAID' },
  { token: 'ceftriaxone', cls: 'sefalosporin3', label: 'Sefalosporin Gen-3' },
  { token: 'cefotaxime', cls: 'sefalosporin3', label: 'Sefalosporin Gen-3' },
  { token: 'cefixime', cls: 'sefalosporin3', label: 'Sefalosporin Gen-3' },
]

function findDrugClass(normName: string): { cls: string; label: string } | null {
  for (const entry of DRUG_CLASS_MAP) {
    if (normName === entry.token || normName.includes(entry.token)) {
      return { cls: entry.cls, label: entry.label }
    }
  }
  return null
}

function extractMaxNumber(text: string, regex: RegExp): number | null {
  const m = text.match(regex)
  if (!m?.[1]) return null
  const val = parseFloat(m[1].replace(',', '.'))
  return Number.isFinite(val) ? val : null
}

export function evaluateClinicalGuardrails(params: {
  S: string
  O_pemfis: string
  O_penunjang: string
  A: DiagnosisItem[]
  P: TerapiItem[]
  specialty?: string
  jaminan?: string
}): ClinicalNotice[] {
  const { S, O_pemfis, O_penunjang, A, P, jaminan } = params
  const specialty = (params.specialty || getDoctorSpecialty()).toLowerCase()
  const notices: ClinicalNotice[] = []

  const activeP = P.filter((p) => p.status !== 'stop' && p.nama_item.trim())
  const allPText = activeP.map((p) => `${p.nama_item} ${p.dosis_keterangan}`).join('\n').toLowerCase()
  const dxText = A.map((d) => d.nama_diagnosis).join(' | ').toLowerCase()
  const clinicalText = `${S}\n${O_pemfis}\n${O_penunjang}\n${dxText}`.toLowerCase()
  const penunjangAndP = `${O_penunjang}\n${allPText}`.toLowerCase()

  // 1. Cek Duplikasi Obat & Duplikasi Segolongan di P
  const seenNames = new Map<string, string>()
  const seenClasses = new Map<string, { label: string; firstDrug: string }>()

  for (const item of activeP) {
    const norm = normalizeTherapyName(item.nama_item)
    if (!norm) continue

    const prevName = seenNames.get(norm)
    if (prevName) {
      notices.push({
        id: `dup-${norm}`,
        severity: 'warning',
        category: 'duplikasi',
        title: `Duplikasi: ${item.nama_item}`,
        detail: `"${item.nama_item}" tercatat lebih dari sekali di daftar terapi.`,
      })
    } else {
      seenNames.set(norm, item.nama_item)
    }

    const clsInfo = findDrugClass(norm)
    if (clsInfo) {
      const prevCls = seenClasses.get(clsInfo.cls)
      if (prevCls && normalizeTherapyName(prevCls.firstDrug) !== norm) {
        notices.push({
          id: `cls-${clsInfo.cls}`,
          severity: 'warning',
          category: 'duplikasi',
          title: `Obat Segolongan (${clsInfo.label})`,
          detail: `${prevCls.firstDrug} & ${item.nama_item} sama-sama golongan ${clsInfo.label}.`,
        })
      } else if (!prevCls) {
        seenClasses.set(clsInfo.cls, { label: clsInfo.label, firstDrug: item.nama_item })
      }
    }
  }

  // 2. Kontraindikasi & Keamanan Klinis (Offline Rule Engine)
  const hasHemorrhage = /\b(?:hemoragik|ich|sah|sdh|edh|perdarahan\s*(?:otak|intraserebral|intraventrikular|gi|saluran\s*cerna)|hematemesis|melena)\b/i.test(
    `${dxText}\n${O_penunjang}`
  )
  const hasAntiplateletOrAnticoag = /\b(?:aspilet|aspirin|miniaspi|clopidogrel|ticagrelor|warfarin|heparin|enoxaparin|rivaroxaban|apixaban)\b/i.test(
    allPText
  )
  if (hasHemorrhage && hasAntiplateletOrAnticoag) {
    notices.push({
      id: 'ci-bleeding-antiplatelet',
      severity: 'critical',
      category: 'kontraindikasi',
      title: 'Risiko Perdarahan',
      detail: 'Terdapat perdarahan/hemoragik, namun antiplatelet/antikoagulan masih aktif.',
    })
  }

  const hasGiBleed = /\b(?:hematemesis|melena|ulkus\s*peptik|perdarahan\s*gi)\b/i.test(clinicalText)
  const hasNsaid = /\b(?:ketorolac|ibuprofen|meloxicam|diklofenak|natrium\s*diklofenak)\b/i.test(allPText)
  if (hasGiBleed && hasNsaid) {
    notices.push({
      id: 'ci-gibleed-nsaid',
      severity: 'critical',
      category: 'kontraindikasi',
      title: 'Kontraindikasi NSAID',
      detail: 'Riwayat perdarahan saluran cerna aktif dengan NSAID.',
    })
  }

  const gcsParsed = parseGcsTokens(clinicalText, false)
  const hasDysphagiaOrLowGcs =
    /\b(?:disfagia|sulit\s*menelan|tersedak|sopor|koma|somnolen)\b/i.test(clinicalText) ||
    (gcsParsed ? gcsParsed.total <= 12 : false)
  const hasOralDrug = activeP.some((p) => p.kategori === 'Farmakologi' && /\bpo\b/i.test(`${p.nama_item} ${p.dosis_keterangan}`))
  const hasNgtOrPuasa = /\b(?:ngt|puasa|npo)\b/i.test(allPText)
  if (hasDysphagiaOrLowGcs && hasOralDrug && !hasNgtOrPuasa) {
    notices.push({
      id: 'warn-disfagia-po',
      severity: 'warning',
      category: 'kontraindikasi',
      title: 'Risiko Aspirasi Obat Oral',
      detail: 'Ada disfagia / penurunan kesadaran dengan terapi PO, namun belum ada NGT/Puasa di P.',
      suggestedItem: suggestFromProcedures('Pemasangan NGT', '1x', 'Non-Farmakologi'),
    })
  }

  // Suhu tinggi tanpa antipiretik
  const temp = extractMaxNumber(`${O_pemfis}\n${S}`, /\b(?:suhu|s|temp)\s*[:=]?\s*(\d{2}(?:[.,]\d+)?)\s*(?:°?c)?\b/i)
  const hasFebris = (temp !== null && temp >= 38.0) || /\bfebris\b/i.test(`${dxText} ${S}`)
  const hasAntipyretic = /\b(?:paracetamol|pct|sanmol|pamol|metamizole|santagesik|antrain)\b/i.test(allPText)
  if (hasFebris && !hasAntipyretic) {
    notices.push({
      id: 'warn-febris-pct',
      severity: 'warning',
      category: 'klinis',
      title: temp ? `Febris (${temp}°C) Tanpa Antipiretik` : 'Febris Tanpa Antipiretik',
      detail: 'Belum ada Paracetamol / antipiretik di daftar terapi.',
      suggestedItem: { nama_item: 'Inj. Paracetamol', dosis_keterangan: '3 x 1000 mg (IV)', kategori: 'Farmakologi' },
    })
  }

  // Elektrolit & Gula Darah & Ginjal dari O_penunjang / O_pemfis
  const kVal = extractMaxNumber(O_penunjang, /\b(?:kalium|k)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\b/i)
  if (kVal !== null && kVal >= 5.2 && /\b(?:spironolakton|spironolactone|candesartan|valsartan|captopril|ramipril)\b/i.test(allPText)) {
    notices.push({
      id: 'ci-hiperkalemia',
      severity: 'critical',
      category: 'kontraindikasi',
      title: `Hiperkalemia (K ${kVal})`,
      detail: 'Kalium tinggi dengan obat penahan kalium (Spironolakton/ARB/ACEi).',
    })
  } else if (kVal !== null && kVal < 3.5 && /\bfurosemide\b/i.test(allPText) && !/\b(?:ksr|kcl|kalium)\b/i.test(allPText)) {
    notices.push({
      id: 'warn-hipokalemia-furo',
      severity: 'warning',
      category: 'kontraindikasi',
      title: `Hipokalemia (K ${kVal})`,
      detail: 'Furosemide aktif saat Kalium rendah; pertimbangkan koreksi KSR/KCl.',
    })
  }

  const gda = extractMaxNumber(`${O_penunjang}\n${O_pemfis}`, /\b(?:gda|gds|gdp)\s*[:=]?\s*(\d{2,3})\b/i)
  if (gda !== null && gda < 70 && /\b(?:insulin|apidra|novorapid|lantus|levemir|glimepiride|glibenclamide|metformin)\b/i.test(allPText)) {
    notices.push({
      id: 'ci-hipoglikemia',
      severity: 'critical',
      category: 'kontraindikasi',
      title: `Hipoglikemia (GDA ${gda})`,
      detail: 'Gula darah < 70 mg/dL dengan terapi penurun gula darah aktif.',
    })
  } else if (gda !== null && gda >= 250 && !/\b(?:insulin|apidra|novorapid|lantus|levemir|metformin|glimepiride)\b/i.test(allPText)) {
    notices.push({
      id: 'warn-hiperglikemia',
      severity: 'warning',
      category: 'klinis',
      title: `Hiperglikemia (GDA ${gda})`,
      detail: 'GDA >= 250 mg/dL, belum tercantum terapi atau protokol kontrol gula darah.',
    })
  }

  const crVal = extractMaxNumber(O_penunjang, /\b(?:kreatinin|cr)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\b/i)
  if ((crVal !== null && crVal >= 2.0) || /\b(?:ckd|aki|gagal\s*ginjal)\b/i.test(dxText)) {
    if (/\b(?:metformin|ketorolac|ibuprofen|meloxicam|diklofenak)\b/i.test(allPText)) {
      notices.push({
        id: 'ci-renal-nsaid',
        severity: 'critical',
        category: 'kontraindikasi',
        title: 'Perhatian Fungsi Ginjal',
        detail: 'Ada gangguan ginjal (CKD/AKI/Cr tinggi) dengan Metformin atau NSAID.',
      })
    }
  }

  const tdMatch = `${O_pemfis}\n${S}`.match(/\b(?:td|tensi)\s*[:=]?\s*(\d{2,3})\s*\/\s*(\d{2,3})\b/i)
  if (tdMatch) {
    const sys = parseInt(tdMatch[1], 10)
    if (sys < 90 && /\b(?:nicardipine|candesartan|valsartan|amlodipine|captopril|ramipril|furosemide|bisoprolol)\b/i.test(allPText)) {
      notices.push({
        id: 'ci-hipotensi',
        severity: 'critical',
        category: 'kontraindikasi',
        title: `Hipotensi (TD ${tdMatch[1]}/${tdMatch[2]})`,
        detail: 'Tekanan darah sistolik < 90 mmHg dengan antihipertensi/diuretik aktif.',
      })
    }
  }

  if (/\b(?:asma|ppok)\b/i.test(clinicalText) && /\bpropranolol\b/i.test(allPText)) {
    notices.push({
      id: 'ci-asma-bb',
      severity: 'critical',
      category: 'kontraindikasi',
      title: 'Asma/PPOK + Propranolol',
      detail: 'Beta-blocker non-selektif berisiko memicu bronkospasme.',
    })
  }

  // 2B. Interaksi Obat-ke-Obat (High-Signal Advisory)
  const hasClopidogrel = /\bclopidogrel\b/i.test(allPText)
  const hasOmeprazole = /\b(?:omeprazole|esomeprazole)\b/i.test(allPText)
  if (hasClopidogrel && hasOmeprazole) {
    notices.push({
      id: 'ddi-clopi-omep',
      severity: 'warning',
      category: 'kontraindikasi',
      title: 'Interaksi Clopidogrel + Omeprazole',
      detail: 'Omeprazole menurunkan aktivasi Clopidogrel; pertimbangkan Pantoprazole atau Lansoprazole.',
    })
  }

  const hasAntiplatelet = /\b(?:aspilet|aspirin|miniaspi|clopidogrel|ticagrelor|warfarin)\b/i.test(allPText)
  if (hasAntiplatelet && hasNsaid) {
    notices.push({
      id: 'ddi-antiplatelet-nsaid',
      severity: 'warning',
      category: 'kontraindikasi',
      title: 'Interaksi Antiplatelet + NSAID',
      detail: 'Kombinasi meningkatkan risiko perdarahan saluran cerna; evaluasi kebutuhan NSAID.',
    })
  }

  const hasSpiro = /\b(?:spironolakton|spironolactone)\b/i.test(allPText)
  const hasAceArb = /\b(?:candesartan|valsartan|losartan|telmisartan|irbesartan|captopril|ramipril|lisinopril)\b/i.test(allPText)
  if (hasSpiro && hasAceArb) {
    notices.push({
      id: 'ddi-spiro-acearb',
      severity: 'warning',
      category: 'kontraindikasi',
      title: 'Interaksi Spironolakton + ACEi/ARB',
      detail: 'Risiko hiperkalemia meningkat; pantau kadar Kalium berkala.',
    })
  }

  if (/\bsimvastatin\b/i.test(allPText) && /\b(?:amlodipine|diltiazem)\b/i.test(allPText)) {
    const simvaItem = activeP.find((p) => /\bsimvastatin\b/i.test(p.nama_item))
    const simvaDose = extractMaxNumber(simvaItem?.dosis_keterangan || '', /(\d+)\s*mg/i)
    if (simvaDose !== null && simvaDose > 20) {
      notices.push({
        id: 'ddi-simva-amlo',
        severity: 'warning',
        category: 'kontraindikasi',
        title: 'Interaksi Simvastatin + Amlodipine/Diltiazem',
        detail: `Dosis Simvastatin ${simvaDose} mg melebihi batas aman (maks 20 mg/hari) bersama Amlodipine/Diltiazem.`,
      })
    }
  }

  if (/\bondansetron\b/i.test(allPText) && /\b(?:domperidone|haloperidol|amiodaron)\b/i.test(allPText)) {
    notices.push({
      id: 'ddi-qt',
      severity: 'warning',
      category: 'kontraindikasi',
      title: 'Risiko Pemanjangan QT',
      detail: 'Kombinasi Ondansetron + Domperidone/Haloperidol/Amiodaron berisiko memanjangkan QT.',
    })
  }

  if (/\b(?:ciprofloxacin|levofloxacin)\b/i.test(allPText) && /\b(?:antasida|sucralfate|sukralfat)\b/i.test(allPText)) {
    notices.push({
      id: 'ddi-fq-antacid',
      severity: 'info',
      category: 'klinis',
      title: 'Jeda Fluorokuinolon & Antasida/Sukralfat',
      detail: 'Beri jeda minimal 2-4 jam agar absorpsi antibiotik tidak menurun.',
    })
  }

  if (/\b(?:valproat|valproic|depakote)\b/i.test(allPText) && /\bmeropenem\b/i.test(allPText)) {
    notices.push({
      id: 'ddi-valproat-meropenem',
      severity: 'critical',
      category: 'kontraindikasi',
      title: 'Interaksi Asam Valproat + Meropenem',
      detail: 'Meropenem menurunkan kadar Asam Valproat drastis; risiko kejang berulang (pertimbangkan ganti antiepilepsi/antibiotik).',
    })
  }

  const hasEnzymeInducer = /\b(?:phenytoin|fenitoin|dilantin|kutoin|carbamazepine|tegretol|phenobarbital|luminal)\b/i.test(allPText)
  if (hasEnzymeInducer && /\b(?:warfarin|rivaroxaban|dabigatran|nimodipine|amlodipine)\b/i.test(allPText)) {
    notices.push({
      id: 'ddi-cyp-inducer',
      severity: 'warning',
      category: 'kontraindikasi',
      title: 'Induksi Enzim CYP450 (OAE)',
      detail: 'Phenytoin/Carbamazepine/Phenobarbital dapat menurunkan kadar Warfarin/DOAC/CCB; pantau respons klinis & INR.',
    })
  }

  const isPregnant = /\b(?:hamil|kehamilan|gravida|ibu\s*hamil)\b|\bG\d+P\d+/i.test(clinicalText)
  if (
    isPregnant &&
    /\b(?:valproat|valproic|depakote|phenytoin|fenitoin|carbamazepine|warfarin|simvastatin|atorvastatin|rosuvastatin|captopril|ramipril|lisinopril|candesartan|valsartan|losartan|methotrexate|mtx|ciprofloxacin|levofloxacin)\b/i.test(allPText)
  ) {
    notices.push({
      id: 'ci-pregnancy',
      severity: 'critical',
      category: 'kontraindikasi',
      title: 'Perhatian Keamanan Kehamilan',
      detail: 'Tercatat indikasi kehamilan dengan obat berisiko teratogenik/kontraindikasi (OAE tertentu/Warfarin/Statin/ACEi-ARB/Kuinolon).',
    })
  }

  const hasBetaLactamAllergy = /\balergi\s*(?:obat\s*)?(?:penisilin|penicillin|amoxicillin|ampicillin|beta[\s-]?laktam|sefalosporin|ceftriaxone)\b/i.test(clinicalText)
  if (hasBetaLactamAllergy && /\b(?:amoxicillin|ampicillin|cefadroxil|cefixime|cefotaxime|ceftriaxone|ceftazidime|cefepime|meropenem)\b/i.test(allPText)) {
    notices.push({
      id: 'ci-allergy-betalactam',
      severity: 'critical',
      category: 'kontraindikasi',
      title: 'Riwayat Alergi Beta-Laktam',
      detail: 'Tercatat alergi penisilin/beta-laktam dengan antibiotik golongan beta-laktam aktif.',
    })
  }

  if (
    /\balergi\s*(?:obat\s*)?(?:nsaid|aspirin|aspilet|ketorolac|ibuprofen|asam\s*mefenamat)\b/i.test(clinicalText) &&
    /\b(?:aspilet|aspirin|ketorolac|ibuprofen|meloxicam|diklofenak|diclofenac|asam\s*mefenamat|etoricoxib|celecoxib)\b/i.test(allPText)
  ) {
    notices.push({
      id: 'ci-allergy-nsaid',
      severity: 'critical',
      category: 'kontraindikasi',
      title: 'Riwayat Alergi NSAID / Aspirin',
      detail: 'Tercatat riwayat alergi NSAID/Aspirin dengan preparat terkait yang aktif.',
    })
  }

  if (
    /\balergi\s*(?:obat\s*)?(?:sulfa|kotrimoksazol|cotrimoxazole)\b/i.test(clinicalText) &&
    /\b(?:kotrimoksazol|cotrimoxazole|tmp-smx|sulfasalazine|furosemide)\b/i.test(allPText)
  ) {
    notices.push({
      id: 'ci-allergy-sulfa',
      severity: 'warning',
      category: 'kontraindikasi',
      title: 'Riwayat Alergi Sulfa',
      detail: 'Tercatat alergi sulfa; evaluasi penggunaan Kotrimoksazol/Sulfasalazine/Furosemide.',
    })
  }

  if (/\balergi\s*(?:zat\s*)?kontras\b/i.test(clinicalText) && /\b(?:kontras|cta)\b/i.test(penunjangAndP)) {
    notices.push({
      id: 'ci-allergy-contrast',
      severity: 'critical',
      category: 'kontraindikasi',
      title: 'Riwayat Alergi Kontras',
      detail: 'Tercatat alergi zat kontras dengan rencana pemeriksaan berkontras.',
    })
  }

  if (/\bmetoclopramide\b/i.test(allPText) && /\b(?:haloperidol|risperidone|chlorpromazine|cpz)\b/i.test(allPText)) {
    notices.push({
      id: 'ddi-eps',
      severity: 'warning',
      category: 'kontraindikasi',
      title: 'Risiko Sindrom Ekstrapiramidal (EPS)',
      detail: 'Kombinasi Metoclopramide + Antipsikotik meningkatkan risiko distonia/parkinsonisme.',
    })
  }

  if (/\bdigoxin\b/i.test(allPText) && /\bfurosemide\b/i.test(allPText) && kVal !== null && kVal < 3.5) {
    notices.push({
      id: 'ddi-digoxin-hypok',
      severity: 'critical',
      category: 'kontraindikasi',
      title: `Risiko Toksisitas Digoxin (K ${kVal})`,
      detail: 'Hipokalemia akibat Furosemide meningkatkan risiko aritmia toksisitas Digoxin.',
    })
  }

  if (/\btramadol\b/i.test(allPText) && (/\b(?:fluoxetine|sertraline|escitalopram|duloxetine)\b/i.test(allPText) || /\b(?:kejang|epilepsi)\b/i.test(clinicalText))) {
    notices.push({
      id: 'ddi-tramadol-seizure',
      severity: 'warning',
      category: 'kontraindikasi',
      title: 'Perhatian Tramadol (Kejang / Serotonin)',
      detail: 'Tramadol menurunkan ambang kejang dan berinteraksi serotonergik dengan SSRI/SNRI.',
    })
  }

  // 2C. Cek Kesesuaian Sediaan & Rute
  const ORAL_ONLY_RE = /\b(?:simvastatin|atorvastatin|rosuvastatin|aspilet|clopidogrel|candesartan|valsartan|amlodipine|bisoprolol|captopril|betahistine|flunarizine|allopurinol|metformin|glimepiride|levodopa|carbamazepine|donepezil|trihexyphenidyl|tamsulosin)\b/i
  const IV_ONLY_RE = /\b(?:ceftriaxone|meropenem|nicardipine|manitol|mannitol|norepinephrine|dopamine|dobutamine)\b/i

  for (const item of activeP) {
    const full = `${item.nama_item} ${item.dosis_keterangan}`
    if (ORAL_ONLY_RE.test(item.nama_item) && /\b(?:iv|im|sc|drip|inj|injeksi)\b/i.test(full)) {
      notices.push({
        id: `route-oral-${normalizeTherapyName(item.nama_item)}`,
        severity: 'warning',
        category: 'klinis',
        title: `Cek Rute/Sediaan: ${item.nama_item}`,
        detail: 'Sediaan umumnya oral (PO), tetapi tertulis rute parenteral/injeksi.',
      })
    } else if (IV_ONLY_RE.test(item.nama_item) && /\b(?:po|oral|tab|tablet|kaps)\b/i.test(full)) {
      notices.push({
        id: `route-iv-${normalizeTherapyName(item.nama_item)}`,
        severity: 'warning',
        category: 'klinis',
        title: `Cek Rute/Sediaan: ${item.nama_item}`,
        detail: 'Sediaan umumnya injeksi/infus (IV), tetapi tertulis rute oral (PO).',
      })
    }

    // 2D. Cek Batas Dosis Maksimum Harian
    const freqDoseMatch = full.match(/(\d+)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*mg/i)
    if (freqDoseMatch) {
      const dailyMg = parseFloat(freqDoseMatch[1]) * parseFloat(freqDoseMatch[2].replace(',', '.'))
      if (/\bparacetamol\b/i.test(item.nama_item) && dailyMg > 4000) {
        notices.push({
          id: 'dose-pct-max',
          severity: 'critical',
          category: 'klinis',
          title: `Dosis Paracetamol Tinggi (${dailyMg} mg/hari)`,
          detail: 'Melebihi batas maksimal 4000 mg/hari; cek ulang frekuensi/dosis.',
        })
      }
      if (/\bketorolac\b/i.test(item.nama_item) && dailyMg > 120) {
        notices.push({
          id: 'dose-ketorolac-max',
          severity: 'warning',
          category: 'klinis',
          title: `Dosis Ketorolac Tinggi (${dailyMg} mg/hari)`,
          detail: 'Melebihi batas lazim 120 mg/hari (maksimal pemakaian 5 hari).',
        })
      }
    }
  }

  // 2E. Pengingat Penyesuaian Dosis Ginjal & Hati
  const hasRenalImpairment = (crVal !== null && crVal >= 1.5) || /\b(?:ckd|aki|gagal\s*ginjal)\b/i.test(dxText)
  if (hasRenalImpairment) {
    const renalDrugs = activeP
      .filter((p) => /\b(?:levofloxacin|ceftazidime|ranitidine|gabapentin|allopurinol|enoxaparin|spironolakton)\b/i.test(p.nama_item))
      .map((p) => p.nama_item)
    if (renalDrugs.length > 0) {
      notices.push({
        id: 'renal-adjust',
        severity: 'info',
        category: 'klinis',
        title: 'Pertimbangkan Penyesuaian Dosis Ginjal',
        detail: `Terdapat ${renalDrugs.join(', ')} pada gangguan fungsi ginjal; cek eGFR/Cr.`,
      })
    }
  }

  const sgot = extractMaxNumber(O_penunjang, /\bsgot\s*[:=]?\s*(\d+)/i)
  const sgpt = extractMaxNumber(O_penunjang, /\bsgpt\s*[:=]?\s*(\d+)/i)
  if ((sgot !== null && sgot >= 120) || (sgpt !== null && sgpt >= 120) || /\b(?:sirosis|hepatitis|gagal\s*hati)\b/i.test(dxText)) {
    if (/\b(?:paracetamol|simvastatin|atorvastatin|rosuvastatin)\b/i.test(allPText)) {
      notices.push({
        id: 'hepatic-adjust',
        severity: 'info',
        category: 'klinis',
        title: 'Perhatian Fungsi Hati',
        detail: 'Transaminase meningkat / gangguan hati dengan Paracetamol atau Statin.',
      })
    }
  }

  // 2F. Cek Indikasi Dasar (Antibiotik tanpa tanda/diagnosis infeksi)
  const abxItems = activeP
    .filter((p) => /\b(?:ceftriaxone|cefotaxime|cefixime|levofloxacin|ciprofloxacin|azithromycin|meropenem|metronidazole|amoxicillin)\b/i.test(p.nama_item))
    .map((p) => p.nama_item)
  if (
    abxItems.length > 0 &&
    !/\b(?:infeksi|febris|demam|pneumonia|isk|sepsis|leuko|wbc|abses|ulkus|luka|diare|tifoid|meningitis|bakteri|pus|nanah)\b/i.test(clinicalText)
  ) {
    notices.push({
      id: 'indication-abx',
      severity: 'info',
      category: 'klinis',
      title: 'Cek Indikasi Antibiotik',
      detail: `Terdapat ${abxItems.join(', ')} tanpa catatan tanda/diagnosis infeksi di S/O/A.`,
    })
  }

  // 2G. Pengingat Terapi dengan Durasi Hari / Tap-Down
  const trackedLabels: string[] = []
  if (/\b(?:manitol|mannitol)\b/i.test(allPText)) trackedLabels.push('Manitol (tap-down harian)')
  if (/\b(?:dexamethasone|deksametason|methylprednisolone|metilprednisolon)\b/i.test(allPText)) trackedLabels.push('Steroid (perlu tap-down)')
  if (/\bnimodipine?\b/i.test(allPText)) trackedLabels.push('Nimodipine (durasi 21 hari)')
  if (/\b(?:aspilet|aspirin|miniaspi)\b/i.test(allPText) && /\bclopidogrel\b/i.test(allPText)) trackedLabels.push('DAPT (pantau durasi 21 hari)')
  if (abxItems.length > 0) trackedLabels.push(`${abxItems[0]} (hitung hari ke-N)`)
  if (trackedLabels.length > 0) {
    notices.push({
      id: 'tracked-duration-tapdown',
      severity: 'info',
      category: 'klinis',
      title: 'Terapi Berbatas Hari / Tap-Down',
      detail: trackedLabels.join(', '),
    })
  }

  // 2H. Info Ringan Fornas (khusus pasien BPJS, tidak memblokir peresepan)
  if ((jaminan || '').toUpperCase() === 'BPJS') {
    const FORNAS_ALT_MAP: Record<string, string> = {
      Esomeprazole: 'Omeprazole / Pantoprazole',
      Ambroxol: 'N-Acetylcysteine (NAC)',
      Etoricoxib: 'Meloxicam',
      Celecoxib: 'Meloxicam',
      Valaciclovir: 'Acyclovir',
      Neurobion: 'Vitamin B1/B6/B12 atau B Kompleks',
    }
    const nonFornasDetails: string[] = []
    const seenNf = new Set<string>()
    for (const item of activeP) {
      if (item.kategori !== 'Farmakologi') continue
      const info = lookupDrugFornasInfo(item.nama_item)
      if (info && info.fornas === 'non' && !seenNf.has(info.name)) {
        seenNf.add(info.name)
        const alt = FORNAS_ALT_MAP[info.name]
        nonFornasDetails.push(alt ? `${info.name} (alt: ${alt})` : info.name)
      }
    }
    if (nonFornasDetails.length > 0) {
      notices.push({
        id: 'bpjs-non-fornas',
        severity: 'info',
        category: 'klinis',
        title: 'Info Fornas BPJS',
        detail: `${nonFornasDetails.join(', ')} termasuk Non-Fornas BPJS (tetap bisa diresepkan; pastikan persetujuan pasien atau pakai alternatif Fornas).`,
      })
    }
  }

  // 3. Saran PDx Otomatis (tanpa AI) jika belum ada di O_penunjang maupun P
  const isStrokeSuspect = /\b(?:stroke|cva|hemiparese|hemiplegi|pelo|disartria|defisit\s*neurologis)\b/i.test(clinicalText)
  if (isStrokeSuspect && !/\b(?:ct[\s-]?scan|msct|mri\s*kepala|ct\s*kepala)\b/i.test(penunjangAndP)) {
    notices.push({
      id: 'pdx-ct-kepala',
      severity: 'info',
      category: 'pdx',
      title: 'Saran PDx: CT Scan Kepala',
      detail: 'Kecurigaan stroke/defisit fokal tanpa hasil atau rencana CT Scan Kepala.',
      suggestedItem: suggestFromProcedures('CT-Scan Kepala Non-Kontras', 'CITO', 'Diagnostik'),
    })
  }

  const positiveRespText = clinicalText.replace(/\b(?:ronkhi|rhonki|wheezing)\s*\(\s*-\s*(?:\/\s*-\s*)?\)/gi, '')
  const hasRespSign =
    /\b(?:sesak|batuk|ronkhi|rhonki|wheezing|pneumonia|aspirasi)\b/i.test(positiveRespText) ||
    (hasFebris && hasDysphagiaOrLowGcs)
  if (hasRespSign && !/\b(?:thorax|thoraks|toraks|xray|x-ray|rontgen|cxr)\b/i.test(penunjangAndP)) {
    notices.push({
      id: 'pdx-thorax',
      severity: 'info',
      category: 'pdx',
      title: 'Saran PDx: Foto Thorax',
      detail: 'Ada keluhan respirasi/risiko aspirasi tanpa hasil atau rencana Foto Thorax.',
      suggestedItem: suggestFromProcedures('Foto Thorax AP/PA', '1x', 'Diagnostik'),
    })
  }

  const hrVal = extractMaxNumber(`${O_pemfis}\n${S}`, /\b(?:hr|nadi)\s*[:=]?\s*(\d{2,3})\b/i)
  const positiveCardiacText = clinicalText
    .replace(
      /\b(?:tidak\s+(?:ada|tampak|didapatkan|ditemukan)|tak\s+tampak|tanpa|bebas|no|without|disangkal)\s+(?:tanda(?:2|-tanda)?\s+|gambaran\s+|perubahan\s+|kelainan\s+)?(?:nyeri\s*dada|chest\s*pain|angina(?:\s*pektoris)?|(?:perubahan\s+)?st[\s-]*t(?:\s*changes?)?|st\s*(?:elevasi|elevation|depresi|depression)|t\s*invert(?:ed|si)|iskemi[ak](?:\s*miokard)?|aritmia|pvc|ves|af|atrial\s*fibrilasi)(?:\s*[/,&]\s*(?:pvc|ves|af|svt|vt|vf|aritmia|iskemi[ak]|st[\s-]*t(?:\s*changes?)?))*/gi,
      ''
    )
    .replace(
      /\b(?:nyeri\s*dada|chest\s*pain|angina(?:\s*pektoris)?|(?:perubahan\s+)?st[\s-]*t(?:\s*changes?)?|st\s*(?:elevasi|elevation|depresi|depression)|t\s*invert(?:ed|si)|iskemi[ak](?:\s*miokard)?|aritmia|pvc|ves|af|atrial\s*fibrilasi|troponin(?:\s*[it])?)\s*(?:[:=]\s*)?(?:\(\s*-\s*\)|-(?!\w)|(?:negatif|normal|dbn|dalam\s*batas\s*normal|isoelektrik|tidak\s*ada(?:\s*perubahan)?|tak\s*tampak|disangkal)\b)/gi,
      ''
    )

  const ACUTE_ISCHEMIA_RE =
    /\b(?:acs|ska|sindrom\s*koroner\s*akut|stemi|nstemi|uap|unstable\s*angina|angina(?:\s*pektoris)?|iskemi[ak]\s+(?:miokard|jantung|anterior|anteroseptal|anterolateral|inferior|lateral|posterior|subendokard(?:ial)?)|infark\s*miokard(?:\s*akut)?|st\s*(?:elevasi|elevation|depresi|depression)|elevasi\s*(?:segmen\s*)?st|depresi\s*(?:segmen\s*)?st|t\s*(?:inverted|inversi|hiperakut)|inversi\s*(?:gelombang\s*)?t|(?:perubahan\s+)?st[\s-]*t\s*(?:changes?\s*)?\(\s*\+\s*\)|perubahan\s+st[\s-]*t\s+(?:iskemi[ak]|patologis|abnormal))\b/i
  const CHEST_PAIN_RE = /\b(?:nyeri\s*dada|chest\s*pain)\b/i
  const PATHOLOGIC_ARRHYTHMIA_RE = /\b(?:vf|vt|svt|atrial\s*fibrilasi|atrial\s*fibrillation|af\s*rvr|\baf\b|aritmia)\b/i

  const hasCardiacCue =
    ACUTE_ISCHEMIA_RE.test(positiveCardiacText) ||
    CHEST_PAIN_RE.test(positiveCardiacText) ||
    PATHOLOGIC_ARRHYTHMIA_RE.test(positiveCardiacText) ||
    (hrVal !== null && (hrVal > 110 || hrVal < 50))
  if (hasCardiacCue && !/\b(?:ekg|ecg)\b/i.test(penunjangAndP)) {
    notices.push({
      id: 'pdx-ekg',
      severity: 'info',
      category: 'pdx',
      title: 'Saran PDx: EKG 12 Lead',
      detail: 'Terdapat tanda kardiovaskular/takikardia tanpa hasil atau rencana EKG.',
      suggestedItem: suggestFromProcedures('EKG 12 Lead', '1x', 'Diagnostik'),
    })
  }

  if ((ACUTE_ISCHEMIA_RE.test(positiveCardiacText) || CHEST_PAIN_RE.test(positiveCardiacText)) && !/\btroponin\b/i.test(penunjangAndP)) {
    notices.push({
      id: 'pdx-troponin',
      severity: 'info',
      category: 'pdx',
      title: 'Saran PDx: Troponin I',
      detail: 'Perubahan ST-T / kecurigaan iskemia tanpa rencana pemeriksaan Troponin.',
      suggestedItem: suggestFromProcedures('Troponin I / T Kuantitatif', 'CITO', 'Diagnostik'),
    })
  }

  // 4. Saran Konsul / Rujuk Berbasis Kompetensi
  const isCardioSpec = /jantung|kardio|sp\.?\s*jp/i.test(specialty)
  const isPdSpec = /\b(?:ipd|interna|internis|penyakit\s*dalam|sp\.?\s*pd)\b/i.test(specialty)
  const isBsSpec = /bedah\s*saraf|sp\.?\s*bs/i.test(specialty)
  const isAnesSpec = /anestesi|icu|sp\.?\s*an/i.test(specialty)

  const hasTropPositive = /\btroponin(?:\s*[it])?\s*[:=]?\s*(?:positif|\(\s*\+\s*\)|\d+(?:[.,]\d+)?\s*↑)/i.test(positiveCardiacText)
  if (
    !isCardioSpec &&
    (ACUTE_ISCHEMIA_RE.test(positiveCardiacText) ||
      /\b(?:vf|vt|svt|atrial\s*fibrilasi|atrial\s*fibrillation|af\s*rvr|\baf\b)\b/i.test(positiveCardiacText) ||
      hasTropPositive) &&
    !/\b(?:sp\.?\s*jp|kardio(?:logi)?|(?:konsul|raber)\s+jantung)\b/i.test(allPText)
  ) {
    notices.push({
      id: 'konsul-spjp',
      severity: 'info',
      category: 'konsul',
      title: 'Pertimbangkan Konsul Sp.JP',
      detail: 'Ditemukan perubahan ST-T / aritmia / kecurigaan ACS.',
      suggestedItem: { nama_item: 'Konsul Sp.JP', dosis_keterangan: '1x', kategori: 'Diagnostik' },
    })
  }

  if (
    !isPdSpec &&
    ((gda !== null && gda >= 300) || /\b(?:kad|honk|sepsis|aki|ckd)\b/i.test(dxText)) &&
    !/\b(?:sp\.?\s*pd|ipd|interna|internis|penyakit\s*dalam)\b/i.test(allPText)
  ) {
    notices.push({
      id: 'konsul-sppd',
      severity: 'info',
      category: 'konsul',
      title: 'Pertimbangkan Konsul Sp.PD',
      detail: 'Terdapat krisis metabolik / hiperglikemia berat / gangguan ginjal / sepsis.',
      suggestedItem: { nama_item: 'Konsul Sp.PD', dosis_keterangan: '1x', kategori: 'Diagnostik' },
    })
  }

  if (
    !isBsSpec &&
    /\b(?:edh|sdh|hidrosefalus|midline\s*shift|herniasi)\b/i.test(clinicalText) &&
    !/\b(?:sp\.?\s*bs|bedah\s*saraf|neurosurg(?:ery)?|(?:konsul|raber)\s+bs)\b/i.test(allPText)
  ) {
    notices.push({
      id: 'konsul-spbs',
      severity: 'info',
      category: 'konsul',
      title: 'Pertimbangkan Konsul Sp.BS',
      detail: 'Terdapat indikasi evaluasi bedah saraf (EDH/SDH/midline shift/hidrosefalus).',
      suggestedItem: { nama_item: 'Konsul Sp.BS', dosis_keterangan: 'CITO', kategori: 'Diagnostik' },
    })
  }

  const spo2 = extractMaxNumber(`${O_pemfis}\n${S}`, /\bspo2\s*[:=]?\s*(\d{2,3})\b/i)
  if (
    !isAnesSpec &&
    ((spo2 !== null && spo2 < 90) || /\b(?:gagal\s*napas|syok|intubasi)\b/i.test(clinicalText)) &&
    !/\b(?:icu|hcu|iccu|sp\.?\s*an|anestesi)\b/i.test(allPText)
  ) {
    notices.push({
      id: 'konsul-icu',
      severity: 'critical',
      category: 'konsul',
      title: 'Evaluasi Jalan Napas / ICU',
      detail: 'SpO2 < 90% atau tanda gagal napas/syok; pertimbangkan konsul Sp.An / ICU.',
    })
  }

  // 5. Cek Hierarki / Tier ICD-10 (Klaim BPJS / INA-CBG)
  const validA = A.filter((d) => d.nama_diagnosis.trim())
  if (validA.length > 0) {
    const primary = validA[0]
    const primaryCode = (primary.icd10 || resolveIcd10(primary.nama_diagnosis)).toUpperCase()
    const isPrimarySymptomCode = /^R\d{2}/.test(primaryCode)
    const isPrimaryTentative = /\?|\bsusp\b/i.test(primary.nama_diagnosis)
    const isPrimarySecondaryType = /\b(?:ht|hipertensi|hemiparese|hemiplegi|febris|disfagia|mual|muntah)\b/i.test(primary.nama_diagnosis)

    const betterPrimaryIdx = validA.findIndex((d, idx) => {
      if (idx === 0) return false
      const c = (d.icd10 || resolveIcd10(d.nama_diagnosis)).toUpperCase()
      const isSpecificDisease = /^(?:I6[0-4]|G4[05]|J1[2-8]|J69|A41|N17|E1[01]\.1)/.test(c)
      const isTentative = /\?|\bsusp\b/i.test(d.nama_diagnosis)
      return isSpecificDisease && !isTentative
    })

    if (betterPrimaryIdx > 0 && (isPrimarySymptomCode || isPrimarySecondaryType || isPrimaryTentative)) {
      const betterDx = validA[betterPrimaryIdx]
      notices.push({
        id: 'icd10-swap-primary',
        severity: 'warning',
        category: 'icd10',
        title: 'Diagnosis Utama Tertukar',
        detail: `Sebaiknya "${betterDx.nama_diagnosis}" menjadi Diagnosis Utama.`,
        swapPrimaryIndex: betterPrimaryIdx,
      })
    } else if (isPrimarySymptomCode) {
      notices.push({
        id: 'icd10-r-code',
        severity: 'warning',
        category: 'icd10',
        title: `Diagnosis Utama Kode Gejala (${primaryCode})`,
        detail: 'Kode R (gejala) sering pending klaim BPJS jika jadi Dx Utama; utamakan diagnosis etiologi spesifik.',
      })
    } else if (isPrimaryTentative) {
      notices.push({
        id: 'icd10-tentative',
        severity: 'info',
        category: 'icd10',
        title: 'Diagnosis Utama Masih Bertanda ? / Susp.',
        detail: 'Pastikan diagnosis kerja definitif sebelum pengajuan klaim.',
      })
    }
  }

  // 6. Penilaian Indikasi MRS Otomatis (Offline Red-Flag Check)
  const gcsVal = extractMaxNumber(`${O_pemfis}\n${S}`, /\bgcs\s*[:=]?\s*(\d{1,2})\b/i)
  const tdSys = tdMatch ? parseInt(tdMatch[1], 10) : null
  const tdDia = tdMatch ? parseInt(tdMatch[2], 10) : null
  const mrsReasons: string[] = []

  if (isStrokeSuspect || hasHemorrhage) mrsReasons.push('defisit neurologis akut / suspek stroke')
  if (gcsVal !== null && gcsVal < 15) mrsReasons.push(`penurunan kesadaran (GCS ${gcsVal})`)
  if (/\b(?:kejang|konvulsi|status\s*konvulsivus)\b/i.test(clinicalText)) mrsReasons.push('kejang')
  if (hasDysphagiaOrLowGcs) mrsReasons.push('disfagia / risiko aspirasi')
  if (spo2 !== null && spo2 < 92) mrsReasons.push(`desaturasi (SpO2 ${spo2}%)`)
  if (tdSys !== null && tdDia !== null && (tdSys >= 180 || tdDia >= 120) && (isStrokeSuspect || /\b(?:nyeri\s*dada|sesak|st-t|acs|edema\s*paru)\b/i.test(clinicalText))) {
    mrsReasons.push(`HT emergensi (${tdSys}/${tdDia})`)
  }
  if (gda !== null && (gda < 70 || gda >= 300)) mrsReasons.push(`disglikemia berat (GDA ${gda})`)
  if (kVal !== null && (kVal < 3.0 || kVal >= 5.5)) mrsReasons.push(`gangguan kalium berat (K ${kVal})`)
  if (hasGiBleed) mrsReasons.push('perdarahan saluran cerna aktif')

  if (mrsReasons.length > 0) {
    notices.push({
      id: 'mrs-indication',
      severity: 'info',
      category: 'mrs',
      title: 'Indikasi Rawat Inap:',
      detail: mrsReasons.slice(0, 3).join(', '),
    })
  } else if (validA.length > 0 && (S.trim() || O_pemfis.trim())) {
    notices.push({
      id: 'mrs-rajal',
      severity: 'info',
      category: 'mrs',
      title: 'Indikasi Rawat Jalan:',
      detail: 'tidak ditemukan red flag rawat inap',
    })
  }

  return notices
}
