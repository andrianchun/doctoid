import type { DiagnosisItem, KategoriTerapi, TerapiItem } from '../db'
import { getDoctorSpecialty } from '../auth'
import { resolveIcd10 } from './clinicalDictionary'

export interface ClinicalNotice {
  id: string
  severity: 'critical' | 'warning' | 'info'
  category: 'duplikasi' | 'kontraindikasi' | 'pdx' | 'konsul' | 'klinis' | 'icd10' | 'mrs'
  title: string
  detail: string
  swapPrimaryIndex?: number
  suggestedItem?: {
    nama_item: string
    dosis_keterangan: string
    kategori: KategoriTerapi
  }
}

const ROUTE_PREFIX_RE =
  /^(?:(?:po|iv|im|sc|drip|bolus|inj|injeksi|infus|inf|ivfd|tab|tablet|kaps|kapsul|syr|sirup|supp|oral|topikal)\s*\.?\s*)+/i

export function normalizeTherapyName(name: string): string {
  return name
    .toLowerCase()
    .replace(ROUTE_PREFIX_RE, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const DRUG_CLASS_MAP: { token: string; cls: string; label: string }[] = [
  { token: 'simvastatin', cls: 'statin', label: 'Statin' },
  { token: 'atorvastatin', cls: 'statin', label: 'Statin' },
  { token: 'rosuvastatin', cls: 'statin', label: 'Statin' },
  { token: 'pravastatin', cls: 'statin', label: 'Statin' },
  { token: 'omeprazole', cls: 'ppi', label: 'PPI' },
  { token: 'pantoprazole', cls: 'ppi', label: 'PPI' },
  { token: 'lansoprazole', cls: 'ppi', label: 'PPI' },
  { token: 'esomeprazole', cls: 'ppi', label: 'PPI' },
  { token: 'rabeprazole', cls: 'ppi', label: 'PPI' },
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
}): ClinicalNotice[] {
  const { S, O_pemfis, O_penunjang, A, P } = params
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

  const hasDysphagiaOrLowGcs =
    /\b(?:disfagia|sulit\s*menelan|tersedak|sopor|koma|somnolen)\b/i.test(clinicalText) ||
    (() => {
      const gcs = clinicalText.match(/\bgcs\s*[:=]?\s*(\d{1,2})\b/i)
      return gcs ? parseInt(gcs[1], 10) <= 12 : false
    })()
  const hasOralDrug = activeP.some((p) => p.kategori === 'Farmakologi' && /\bpo\b/i.test(`${p.nama_item} ${p.dosis_keterangan}`))
  const hasNgtOrPuasa = /\b(?:ngt|puasa|npo)\b/i.test(allPText)
  if (hasDysphagiaOrLowGcs && hasOralDrug && !hasNgtOrPuasa) {
    notices.push({
      id: 'warn-disfagia-po',
      severity: 'warning',
      category: 'kontraindikasi',
      title: 'Risiko Aspirasi Obat Oral',
      detail: 'Ada disfagia / penurunan kesadaran dengan terapi PO, namun belum ada NGT/Puasa di P.',
      suggestedItem: { nama_item: 'Pasang NGT', dosis_keterangan: '1x', kategori: 'Non-Farmakologi' },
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

  // 3. Saran PDx Otomatis (tanpa AI) jika belum ada di O_penunjang maupun P
  const isStrokeSuspect = /\b(?:stroke|cva|hemiparese|hemiplegi|pelo|disartria|defisit\s*neurologis)\b/i.test(clinicalText)
  if (isStrokeSuspect && !/\b(?:ct[\s-]?scan|msct|mri\s*kepala|ct\s*kepala)\b/i.test(penunjangAndP)) {
    notices.push({
      id: 'pdx-ct-kepala',
      severity: 'info',
      category: 'pdx',
      title: 'Saran PDx: CT Scan Kepala',
      detail: 'Kecurigaan stroke/defisit fokal tanpa hasil atau rencana CT Scan Kepala.',
      suggestedItem: { nama_item: 'CT Scan Kepala Non-Kontras', dosis_keterangan: 'CITO', kategori: 'Diagnostik' },
    })
  }

  const hasRespSign = /\b(?:sesak|batuk|ronkhi|rhonki|wheezing|pneumonia|aspirasi)\b/i.test(clinicalText) || (hasFebris && hasDysphagiaOrLowGcs)
  if (hasRespSign && !/\b(?:thorax|thoraks|toraks|xray|x-ray|rontgen|cxr)\b/i.test(penunjangAndP)) {
    notices.push({
      id: 'pdx-thorax',
      severity: 'info',
      category: 'pdx',
      title: 'Saran PDx: Foto Thorax',
      detail: 'Ada keluhan respirasi/risiko aspirasi tanpa hasil atau rencana Foto Thorax.',
      suggestedItem: { nama_item: 'Foto Thorax PA/AP', dosis_keterangan: '1x', kategori: 'Diagnostik' },
    })
  }

  const hrVal = extractMaxNumber(`${O_pemfis}\n${S}`, /\b(?:hr|nadi)\s*[:=]?\s*(\d{2,3})\b/i)
  const hasCardiacCue =
    /\b(?:nyeri\s*dada|angina|acs|stemi|nstemi|aritmia|af\b|atrial\s*fibrilasi|st-t|iskemik)\b/i.test(clinicalText) ||
    (hrVal !== null && (hrVal > 110 || hrVal < 50))
  if (hasCardiacCue && !/\b(?:ekg|ecg)\b/i.test(penunjangAndP)) {
    notices.push({
      id: 'pdx-ekg',
      severity: 'info',
      category: 'pdx',
      title: 'Saran PDx: EKG 12 Lead',
      detail: 'Terdapat tanda kardiovaskular/takikardia tanpa hasil atau rencana EKG.',
      suggestedItem: { nama_item: 'EKG 12 Lead', dosis_keterangan: '1x', kategori: 'Diagnostik' },
    })
  }

  if (/\b(?:nyeri\s*dada|st-t|acs|stemi|nstemi|iskemik\s*miokard)\b/i.test(clinicalText) && !/\btroponin\b/i.test(penunjangAndP)) {
    notices.push({
      id: 'pdx-troponin',
      severity: 'info',
      category: 'pdx',
      title: 'Saran PDx: Troponin I',
      detail: 'Perubahan ST-T / kecurigaan iskemia tanpa rencana pemeriksaan Troponin.',
      suggestedItem: { nama_item: 'Cek Troponin I', dosis_keterangan: 'CITO', kategori: 'Diagnostik' },
    })
  }

  // 4. Saran Konsul / Rujuk Berbasis Kompetensi
  const isCardioSpec = /jantung|kardio|sp\.?jp/i.test(specialty)
  const isPdSpec = /penyakit\s*dalam|interna|sp\.?pd/i.test(specialty)
  const isBsSpec = /bedah\s*saraf|sp\.?bs/i.test(specialty)
  const isAnesSpec = /anestesi|icu|sp\.?an/i.test(specialty)

  if (!isCardioSpec && /\b(?:st-t|stemi|nstemi|acs|troponin|vf|vt|svt|atrial\s*fibrilasi|af\s*rvr)\b/i.test(clinicalText) && !/\bsp\.?jp\b/i.test(allPText)) {
    notices.push({
      id: 'konsul-spjp',
      severity: 'info',
      category: 'konsul',
      title: 'Pertimbangkan Konsul Sp.JP',
      detail: 'Ditemukan perubahan ST-T / aritmia / kecurigaan ACS.',
      suggestedItem: { nama_item: 'Konsul Sp.JP', dosis_keterangan: '1x', kategori: 'Diagnostik' },
    })
  }

  if (!isPdSpec && ((gda !== null && gda >= 300) || /\b(?:kad|honk|sepsis|aki|ckd)\b/i.test(dxText)) && !/\bsp\.?pd\b/i.test(allPText)) {
    notices.push({
      id: 'konsul-sppd',
      severity: 'info',
      category: 'konsul',
      title: 'Pertimbangkan Konsul Sp.PD',
      detail: 'Terdapat krisis metabolik / hiperglikemia berat / gangguan ginjal / sepsis.',
      suggestedItem: { nama_item: 'Konsul Sp.PD', dosis_keterangan: '1x', kategori: 'Diagnostik' },
    })
  }

  if (!isBsSpec && /\b(?:edh|sdh|hidrosefalus|midline\s*shift|herniasi)\b/i.test(clinicalText) && !/\bsp\.?bs\b/i.test(allPText)) {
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
  if (!isAnesSpec && ((spo2 !== null && spo2 < 90) || /\b(?:gagal\s*napas|syok|intubasi)\b/i.test(clinicalText)) && !/\b(?:icu|sp\.?an)\b/i.test(allPText)) {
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
