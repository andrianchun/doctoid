import { db, type DiagnosisItem, type TerapiItem } from '../db'
import { lineToTerapi } from '../parser'
import { resolveIcd10, resolveIcd9 } from './clinicalDictionary'
import {
  formatClinicalDoseCase,
  formatClinicalItemCase,
  normalizeTherapyName,
  sortDiagnosisItems,
  sortTherapyItems,
} from './clinicalGuardrails'
import { normalizePenunjangText, splitStrayScoresFromPenunjang } from './penunjangNormalizer'
import { triggerCloudSync } from '../sync'

const ACTIVE_NORM_FLAG = 'doctoid_active_norm_v4'

const PDX_NOUN_RE =
  /\b(?:ct[\s-]?scan|msct|mri|usg|ekg|ecg|xray|x-ray|rontgen|ro\s+thorax|foto\s+thorax|bga|agd|kultur|darah\s*lengkap|dl|elektrolit|se(?:\s+darah|\s+urin(?:e)?)?|hba1c|gda|gds|gdp|gd2pp|profil\s*lipid|lipid\s*profile|kolesterol|cholesterol|ldl|hdl|trigliserida|triglyceride|au|asam\s*urat|uric\s*acid|ur\/cr|ureum|kreatinin|sgot|sgpt|albumin|fh|faal\s*(?:hemostasis|ginjal|hati)|pt\/?aptt|inr|d-?dimer|tcm|genexpert|procalcitonin|laktat|tsh|ft4|ck-?mb|bnp|nt-?probnp|lp|lumbal\s*pungsi|lcs|csf|tcd|eeg|emg|echo|holter|treadmill|cag|spirometri|funduskopi|konsul|raber|alih\s*rawat)\b/i

const DRUG_HINT_RE =
  /^(?:inj|injeksi|po|ivfd|drip|tab|tablet|kaps|kapsul|syr|sirup|supp|sl|pngt)\b|\b(?:mg|mcg|gr|ml|cc|tpm|gtt|amp|vial|fls)\b/i

function normalizeDiagnosisList(list: DiagnosisItem[]): DiagnosisItem[] {
  const mapped = list.map((dx) => {
    const cleanName = dx.nama_diagnosis.trim()
    if (!cleanName) return dx
    const icd10 = dx.icd10?.trim() || resolveIcd10(cleanName)
    return { ...dx, nama_diagnosis: cleanName, icd10 }
  })
  return sortDiagnosisItems(mapped)
}

function normalizeTherapyList(list: TerapiItem[]): TerapiItem[] {
  const mapped = list.map((it) => {
    const rawName = it.nama_item.trim()
    if (!rawName) return it
    const nama_item = formatClinicalItemCase(rawName)
    const dosis_keterangan = formatClinicalDoseCase(it.dosis_keterangan || '')
    const shouldBeDiag =
      it.kategori === 'Diagnostik' ||
      (PDX_NOUN_RE.test(nama_item) && !DRUG_HINT_RE.test(`${nama_item} ${dosis_keterangan}`))
    const kategori = shouldBeDiag ? ('Diagnostik' as const) : it.kategori
    const icd9 = kategori === 'Diagnostik' ? it.icd9?.trim() || resolveIcd9(nama_item) : it.icd9
    return {
      ...it,
      nama_item,
      dosis_keterangan,
      kategori,
      ...(icd9 !== undefined ? { icd9 } : {}),
    }
  })
  return sortTherapyItems(mapped)
}

const THERAPY_OR_DX_HINT_RE =
  /^(?:hobe|o2|oksigen|puasa|pasang|bed\s*rest|tirah\s*baring|fisioterapi|ivfd|drip|inj|injeksi|po|sl|pngt|tab|tablet|kaps|syr|supp)\b|\b(?:tpm|mg|mcg|gr|ml|cc|amp|vial|lpm)\b/i

const STRAY_DX_IN_P_RE =
  /^(?:susp\.?\s+|dd\.?\s+)?(?:edema\s*cerebri|stroke\b|snh\b|sh\b|ich\b|sah\b|tumor\b|hipertensi\b|ht\s*(?:emergensi|urgensi)|vertigo\b|cephalgia\b|hemiparese\b|epilepsi\b|kejang\b|meningitis\b|ensefalitis\b)/i

function extractStrayDxFromP(
  listA: DiagnosisItem[],
  listP: TerapiItem[]
): { A: DiagnosisItem[]; P: TerapiItem[] } {
  const nextA = [...listA]
  const seenDx = new Set(nextA.map((d) => d.nama_diagnosis.toLowerCase().trim()))
  const nextP: TerapiItem[] = []

  for (const it of listP) {
    const name = it.nama_item.trim()
    const hasDose = Boolean(it.dosis_keterangan?.trim())
    if (
      !hasDose &&
      STRAY_DX_IN_P_RE.test(name) &&
      !DRUG_HINT_RE.test(name) &&
      !PDX_NOUN_RE.test(name)
    ) {
      if (!seenDx.has(name.toLowerCase())) {
        seenDx.add(name.toLowerCase())
        nextA.push({
          kategori: nextA.length === 0 ? 'Utama' : 'Sekunder',
          nama_diagnosis: name,
          icd10: resolveIcd10(name),
        })
      }
      continue
    }
    nextP.push(it)
  }

  return { A: nextA, P: nextP }
}

function repairDottedAdvisInS(
  rawS: string,
  tanggal: string,
  existingA: DiagnosisItem[],
  existingP: TerapiItem[]
): { S: string; A: DiagnosisItem[]; P: TerapiItem[] } | null {
  const s = (rawS || '').trim()
  if (!s.includes(' · ') && !s.includes('\n')) return null
  if (/(?:Keluhan Utama|RPS|RPD|RPO)\s*:/i.test(s)) return null
  if (!/\b(?:HOBE|IVFD|Inj\.?|PO|O2|Drip)\b/i.test(s)) return null

  const parts = s.split(/\s*·\s*|\r?\n+/).map((p) => p.trim()).filter(Boolean)
  if (parts.length < 2) return null

  const nextA = [...existingA]
  const nextP = [...existingP]
  const seenDx = new Set(nextA.map((d) => d.nama_diagnosis.toLowerCase().trim()))
  const seenTx = new Set(nextP.map((p) => normalizeTherapyName(p.nama_item)))

  for (const part of parts) {
    if (THERAPY_OR_DX_HINT_RE.test(part) || PDX_NOUN_RE.test(part)) {
      const tx = lineToTerapi(part, tanggal)
      const norm = normalizeTherapyName(tx.nama_item)
      if (tx.nama_item && (!norm || !seenTx.has(norm))) {
        if (norm) seenTx.add(norm)
        nextP.push(tx)
      }
    } else if (part.length <= 80 && !/[.!?]$/.test(part)) {
      if (!seenDx.has(part.toLowerCase())) {
        seenDx.add(part.toLowerCase())
        nextA.push({
          kategori: nextA.length === 0 ? 'Utama' : 'Sekunder',
          nama_diagnosis: part,
          icd10: resolveIcd10(part),
        })
      }
    }
  }

  return { S: '', A: nextA, P: nextP }
}

/**
 * Normalisasi aman satu kali untuk catatan pasien aktif (`status_rawat === 'aktif'`) & draft aktif:
 * - Memindahkan pola S terkorupsi ("Edema cerebri · HOBE 30° · Inj...") ke A & P
 * - Menyeragamkan kapitalisasi item & dosis
 * - Memindahkan lab/PDx yang salah masuk PTx ke Diagnostik
 * - Mengisi ICD-10 / ICD-9 yang masih kosong tanpa menimpa kode manual
 * - Merapikan urutan A & P tanpa menghapus item apa pun
 */
export async function normalizeActiveRecordsOnce(): Promise<number> {
  if (localStorage.getItem(ACTIVE_NORM_FLAG) === '1') return 0

  let updatedCount = 0
  try {
    const activePatients = await db.patients.where('status_rawat').equals('aktif').toArray()
    const activeIds = activePatients.map((p) => p.id).filter((id): id is number => typeof id === 'number')

    if (activeIds.length > 0) {
      const notes = await db.progressNotes.where('patient_id').anyOf(activeIds).toArray()
      for (const n of notes) {
        if (!n.id) continue
        const repaired = repairDottedAdvisInS(n.S || '', n.tanggal, n.A || [], n.P || [])
        const nextS = repaired ? repaired.S : n.S
        const extracted = extractStrayDxFromP(repaired ? repaired.A : n.A || [], repaired ? repaired.P : n.P || [])
        const nextA = normalizeDiagnosisList(extracted.A)
        const nextP = normalizeTherapyList(extracted.P)
        const splitO = splitStrayScoresFromPenunjang(n.O_pemfis || '', n.O_penunjang || '')
        const nextPemfis = splitO.O_pemfis
        const nextPenunjang = normalizePenunjangText(splitO.O_penunjang)
        if (
          nextS !== n.S ||
          nextPemfis !== (n.O_pemfis || '') ||
          nextPenunjang !== (n.O_penunjang || '') ||
          JSON.stringify(nextA) !== JSON.stringify(n.A || []) ||
          JSON.stringify(nextP) !== JSON.stringify(n.P || [])
        ) {
          await db.progressNotes.update(n.id, {
            S: nextS,
            O_pemfis: nextPemfis,
            O_penunjang: nextPenunjang,
            A: nextA,
            P: nextP,
          })
          updatedCount++
        }
      }
    }

    const draft = await db.brainstormDraft.get(1)
    const draftForm = draft?.form as {
      O_pemfis?: string
      O_penunjang?: string
      A?: DiagnosisItem[]
      P?: TerapiItem[]
      [k: string]: unknown
    } | undefined
    if (draftForm) {
      const nextA = normalizeDiagnosisList(draftForm.A || [])
      const nextP = normalizeTherapyList(draftForm.P || [])
      const splitDraft = splitStrayScoresFromPenunjang(draftForm.O_pemfis || '', draftForm.O_penunjang || '')
      const nextPemfis = splitDraft.O_pemfis
      const nextPenunjang = normalizePenunjangText(splitDraft.O_penunjang)
      if (
        nextPemfis !== (draftForm.O_pemfis || '') ||
        nextPenunjang !== (draftForm.O_penunjang || '') ||
        JSON.stringify(nextA) !== JSON.stringify(draftForm.A || []) ||
        JSON.stringify(nextP) !== JSON.stringify(draftForm.P || [])
      ) {
        await db.brainstormDraft.update(1, {
          form: {
            ...draftForm,
            O_pemfis: nextPemfis,
            O_penunjang: nextPenunjang,
            A: nextA,
            P: nextP,
          },
        })
        updatedCount++
      }
    }

    localStorage.setItem(ACTIVE_NORM_FLAG, '1')
    if (updatedCount > 0) {
      triggerCloudSync()
    }
  } catch (err) {
    console.warn('Normalisasi pasien aktif dilewati:', err)
  }
  return updatedCount
}
