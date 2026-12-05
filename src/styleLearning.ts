import { db, type KategoriTerapi } from './db'
import { isNonTherapyText } from './parser'

/* Mesin Pembelajar Preferensi Terapi (lokal, TF-IDF cosine — bukan embedding model, tanpa dependency baru).
   ponytail: TF-IDF kata-kunci, bukan embedding semantik — upgrade jika sinonim medis (mis. "SNH" vs "stroke iskemik") perlu dicocokkan. */

const STOPWORDS = new Set(['dan', 'di', 'ke', 'yang', 'dengan', 'pada', 'atau', 'ada', 'tidak', 'tanpa', 'dari', 'untuk'])

function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((t) => t.length > 2 && !STOPWORDS.has(t))
}

function tf(tokens: string[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const t of tokens) m.set(t, (m.get(t) ?? 0) + 1)
  return m
}

function cosineSim(a: Map<string, number>, b: Map<string, number>, idf: Map<string, number>): number {
  let dot = 0, na = 0, nb = 0
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    const wa = (a.get(k) ?? 0) * (idf.get(k) ?? 0)
    const wb = (b.get(k) ?? 0) * (idf.get(k) ?? 0)
    dot += wa * wb
    na += wa * wa
    nb += wb * wb
  }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0
}

export const buatKonteks = (S: string, diagnosis: string[]) => [S, ...diagnosis].filter(Boolean).join(' ')

/* Panggil saat pasien disimpan — merekam terapi yang dipilih dokter untuk konteks kasus ini */
export async function catatTerapi(
  konteks: string,
  items: { nama_item: string; dosis_keterangan: string; kategori: KategoriTerapi }[],
) {
  if (!konteks.trim()) return
  const created_at = new Date().toISOString()
  for (const it of items) {
    if (!it.nama_item.trim()) continue
    await db.therapyHistory.add({ konteks, ...it, created_at })
  }
}

export interface Suggestion {
  nama_item: string
  dosis_keterangan: string
  kategori: KategoriTerapi
  score: number
}

const MIN_HISTORY = 3 // korpus terlalu kecil → IDF tidak bermakna, skip
const MIN_OCCURRENCE = 2 // hindari saran dari satu kasus kebetulan
const MIN_SCORE = 0.12

const ROUTE_PREFIX_RE = /^(?:(?:po|iv|im|sc|drip|bolus|inj|injeksi|infus|inf|ivfd|tab|tablet|kaps|kapsul|syr|sirup|supp|oral|topikal)\s*\.?\s*)+/i

function normalizeDrugKey(name: string): string {
  return name
    .toLowerCase()
    .replace(ROUTE_PREFIX_RE, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// Kelompok kelas terapi dasar agar saran tidak menawarkan obat segolongan (mis. Simvastatin saat Atorvastatin sudah ada)
const DRUG_CLASS_GROUPS: Record<string, string> = {
  simvastatin: 'statin',
  atorvastatin: 'statin',
  rosuvastatin: 'statin',
  pravastatin: 'statin',
  omeprazole: 'ppi',
  pantoprazole: 'ppi',
  lansoprazole: 'ppi',
  esomeprazole: 'ppi',
  rabeprazole: 'ppi',
  candesartan: 'arb',
  valsartan: 'arb',
  losartan: 'arb',
  telmisartan: 'arb',
  irbesartan: 'arb',
  captopril: 'acei',
  ramipril: 'acei',
  lisinopril: 'acei',
  enalapril: 'acei',
  amlodipine: 'ccb',
  amlodipin: 'ccb',
  nifedipine: 'ccb',
  nicardipine: 'ccb',
  diltiazem: 'ccb',
  bisoprolol: 'betablocker',
  propranolol: 'betablocker',
  carvedilol: 'betablocker',
  metoprolol: 'betablocker',
  aspilet: 'antiplatelet_asa',
  aspirin: 'antiplatelet_asa',
  miniaspi: 'antiplatelet_asa',
  clopidogrel: 'antiplatelet_p2y12',
  ticagrelor: 'antiplatelet_p2y12',
  ketorolac: 'nsaid',
  ibuprofen: 'nsaid',
  meloxicam: 'nsaid',
  natrium_diklofenak: 'nsaid',
  diklofenak: 'nsaid',
  metamizole: 'nsaid',
  santagesik: 'nsaid',
  antrain: 'nsaid',
  paracetamol: 'paracetamol',
  ceftriaxone: 'sefalosporin3',
  cefotaxime: 'sefalosporin3',
  cefixime: 'sefalosporin3',
}

function getDrugClass(normalizedKey: string): string | null {
  for (const [drug, cls] of Object.entries(DRUG_CLASS_GROUPS)) {
    const token = drug.replace(/_/g, ' ')
    if (normalizedKey === token || normalizedKey.includes(token)) return cls
  }
  return null
}

/* Cari terapi yang sering dipakai dokter pada kasus dengan konteks (S + diagnosis) serupa */
export async function saranTerapi(konteks: string, sudahAda: string[]): Promise<Suggestion[]> {
  const history = await db.therapyHistory.toArray()
  if (history.length < MIN_HISTORY || !konteks.trim()) return []

  const docs = history.map((h) => tf(tokenize(h.konteks)))
  const df = new Map<string, number>()
  for (const d of docs) for (const k of d.keys()) df.set(k, (df.get(k) ?? 0) + 1)
  const N = docs.length
  const idf = new Map<string, number>()
  for (const [k, c] of df) idf.set(k, Math.log((N + 1) / (c + 1)) + 1)

  const queryVec = tf(tokenize(konteks))
  const excludeKeys = new Set(sudahAda.map((s) => normalizeDrugKey(s)).filter(Boolean))
  const excludeClasses = new Set(
    sudahAda
      .map((s) => getDrugClass(normalizeDrugKey(s)))
      .filter((c): c is string => Boolean(c))
  )

  const byItem = new Map<string, { total: number; count: number; sample: (typeof history)[0] }>()
  history.forEach((h, i) => {
    if (isNonTherapyText(h.nama_item) || /\b(?:mohon|terima\s*kasih|advis|advice|konsul)\b/i.test(h.nama_item)) return
    const normKey = normalizeDrugKey(h.nama_item)
    if (!normKey || excludeKeys.has(normKey)) return
    const cls = getDrugClass(normKey)
    if (cls && excludeClasses.has(cls)) return

    const sim = cosineSim(queryVec, docs[i], idf)
    const cur = byItem.get(normKey) ?? { total: 0, count: 0, sample: h }
    cur.total += sim
    cur.count += 1
    byItem.set(normKey, cur)
  })

  return [...byItem.values()]
    .filter((v) => v.count >= MIN_OCCURRENCE)
    .map((v) => ({
      nama_item: v.sample.nama_item,
      dosis_keterangan: v.sample.dosis_keterangan,
      kategori: v.sample.kategori,
      score: v.total / v.count,
    }))
    .filter((s) => s.score > MIN_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
}
