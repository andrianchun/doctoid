import Dexie, { type EntityTable } from 'dexie'

export type Jaminan = 'BPJS' | 'Umum' | 'Asuransi'
export type StatusRawat = 'aktif' | 'krs'
export type KeteranganKrs = 'Izin Dokter' | 'APS' | 'Meninggal' | 'Alih Rawat' | 'Rujuk' | 'Lepas Rawat'
export type KategoriTerapi = 'Farmakologi' | 'Non-Farmakologi' | 'Diagnostik' | 'Monitoring' | 'Edukasi'
export type PeranRawat = 'Leader' | 'Raber' | 'Konsul'

export interface Hospital {
  id?: number
  nama: string
  kode_warna: string
  icon?: string // path to icon image e.g., '/icons/hospital.png'
  order?: number
  tarif_visite_leader?: number
  tarif_visite_raber?: number
  tarif_poli_reguler?: number
  tarif_poli_eksekutif?: number
}

export interface Ward {
  id?: number
  hospital_id: number
  nama: string
  kode_warna: string
  order?: number
}

export interface RawatEpisode {
  id: string
  tgl_mrs: string // ISO date
  tgl_krs?: string // ISO date
  hospital_id: number
  ward_id?: number
  diagnosis_utama: string
  catatan_krs?: string
  keterangan_krs?: KeteranganKrs
  detail_krs?: string // keterangan departemen alih rawat atau RS rujukan
}

export interface Patient {
  id?: number
  hospital_id: number
  title: string
  nama_depan: string
  usia: string
  no_rm: string
  tgl_mrs: string // ISO date
  tgl_onset: string // ISO date — dasar hitung "Stroke Hari ke-X"
  tgl_krs?: string // ISO date tanggal pulang
  diagnosis_utama: string
  lokasi_sekarang: number // ward id
  status_rawat: StatusRawat
  keterangan_krs?: KeteranganKrs
  detail_krs?: string // keterangan departemen alih rawat atau RS rujukan
  jaminan: Jaminan
  riwayat_rawat?: RawatEpisode[] // riwayat episode rawat inap sebelumnya
  order?: number // urutan tampilan / nomor urut bed manual
  peran_rawat?: PeranRawat // 'Leader' | 'Raber' | 'Konsul' (default: 'Leader')
  dpjp_utama?: string // default: 'Neuro' jika peran_rawat === 'Leader', atau departemen lain jika Raber/Konsul
  tim_raber?: string[] // daftar departemen yang ikut raber, mis. ['IPD', 'Kardio']
}

export interface DiagnosisItem {
  kategori: 'Utama' | 'Sekunder'
  nama_diagnosis: string
  icd10: string
}

export interface TerapiTracking {
  tipe: 'tapering' | 'durasi'
  tgl_mulai: string // YYYY-MM-DD
  target_hari?: number // durasi target, misal 7 (Ceftriaxone), 21 (Nimodipine/DAPT)
  tahap_taper?: string | string[] // urutan penurunan dosis, misal '4 x 100 cc -> 3 x 100 cc'
  catatan?: string
}

export interface TerapiItem {
  id?: string
  nama_item: string
  dosis_keterangan: string
  tgl_mulai: string
  tgl_stop: string | null
  status: 'aktif' | 'stop'
  kategori: KategoriTerapi
  icd9?: string // kode ICD-9-CM prosedur, relevan utk kategori Diagnostik (mirip icd10 pada DiagnosisItem)
  tracking?: TerapiTracking
}

export interface ClinicalMetrics {
  gcs?: {
    e?: number
    v?: number | string
    m?: number
    total?: number
    raw?: string
  }
  ttv?: {
    td_systolic?: number
    td_diastolic?: number
    td_raw?: string
    hr?: number
    rr?: number
    spo2?: number
    suhu?: number
  }
  motorik?: {
    superior_kanan?: string
    superior_kiri?: string
    inferior_kanan?: string
    inferior_kiri?: string
    raw?: string
  }
  gejala?: {
    nama: string
    status: '+' | '-'
    keterangan?: string
  }[]
  nyeri?: {
    skala: number
    metode: 'VAS' | 'NRS' | 'Skala Nyeri'
    raw?: string
  }
}

export type AttachmentTag = 'EKG' | 'Radiologi' | 'Lab' | 'Pemfis' | 'Lainnya'

export type TipeProgressNote = 'kajian_awal' | 'visite' | 'konsul' | 'catatan'

export interface ProgressNote {
  id?: number
  patient_id: number
  tanggal: string // ISO date
  waktu?: string // Jam pencatatan (mis. "06:15" atau "12:00")
  tipe_note?: TipeProgressNote
  S: string
  O_pemfis: string
  O_penunjang: string
  A: DiagnosisItem[]
  P: TerapiItem[]
  catatan?: string // Catatan bebas di luar SOAP (rencana KRS, konsul, extra, dll)
  attachments?: { name: string; type: string; dataUrl: string; url?: string; kategori: 'pemfis' | 'penunjang'; tag?: AttachmentTag }[]
  metrics?: ClinicalMetrics
}

export interface DoctorPreference {
  id?: number
  konteks: string // mis. "stroke iskemik akut"
  pola: string // deskripsi style terapi yang dipelajari
  updated_at: string
}

export interface Template {
  id?: number
  nama_template: string
  format_string: string // mendukung variabel {{inisial}}, {{diagnosis_utama}}, dst.
}

export type RegexField =
  | 'nama_depan' | 'usia' | 'no_rm' | 'jaminan'
  | 'label_S' | 'label_O_pemfis' | 'label_O_penunjang' | 'label_A' | 'label_P'

export interface RegexRule {
  id?: number
  field: RegexField
  pattern: string // untuk field skalar: regex dgn capture group 1 = value. untuk label_*: kata label literal.
  flags: string
  hospital_id?: number
  source: 'ai' | 'user'
  hits: number
  created_at: string
}

export interface TherapyHistoryEntry {
  id?: number
  konteks: string // teks S + nama diagnosis A, dipakai sbg basis kemiripan (TF-IDF)
  nama_item: string
  dosis_keterangan: string
  kategori: KategoriTerapi
  created_at: string
}

/* Draft Brainstorm aktif — 1 baris (id selalu 1), disimpan supaya pindah tab (Dasbor/Rekap) gak ngilangin isian */
export interface BrainstormDraft {
  id: 1
  raw: string
  form: unknown // FormState (tipe didefinisikan di Brainstorm.tsx)
  attachments: { id: string; name: string; type: string; dataUrl: string; kategori: 'pemfis' | 'penunjang'; tag?: AttachmentTag }[]
  hospitalId: number
  wardId: number
  readmissionPatientId?: number | null
  updated_at: string
}

export type KategoriPenunjang = 'Laboratorium' | 'Radiologi' | 'Lainnya'

export interface PenunjangItem {
  id?: number
  patient_id: number
  tanggal: string // ISO date YYYY-MM-DD
  kategori: KategoriPenunjang
  nama_pemeriksaan: string // mis. "Darah Lengkap", "CT Scan Kepala", "Foto Thorax AP"
  hasil: string // mis. "Hb 12.8, Leu 11.200, Plt 285.000" atau "Infark luas hemisfer kiri"
  status: 'selesai' | 'menunggu' // 'selesai' = ada hasil, 'menunggu' = menunggu hasil
  catatan?: string // indikasi / keterangan tambahan
  sumber?: 'doctoid' | 'expertise' // sumber bacaan aktif di UI
  bacaan_doctoid?: string // arsip bacaan AI Doctoid (tetap disimpan saat digantikan expertise resmi)
  expertise_text?: string // teks expertise resmi radiologi/lab
  attachments?: { id?: string; name: string; type: string; dataUrl: string; url?: string }[]
  created_at?: string
  updated_at?: string
}

export interface PoliLogItem {
  nama: string
  no_rm?: string
  jaminan?: 'BPJS' | 'Umum' | 'Asuransi'
  keterangan?: string
}

export interface PoliLog {
  id?: number
  tanggal: string // ISO date YYYY-MM-DD
  hospital_id: number
  tipe_poli: 'reguler' | 'eksekutif'
  jumlah_pasien: number
  daftar_pasien?: PoliLogItem[]
  foto_urls?: string[]
  catatan?: string
  created_at: string
}

export interface InboxItem {
  id?: number
  source: 'whatsapp' | 'telegram' | 'share'
  sender_name?: string
  sender_phone?: string
  raw_text?: string
  attachments?: { id?: string; name: string; type: string; dataUrl: string; url?: string; kategori?: 'pemfis' | 'penunjang'; tag?: AttachmentTag }[]
  parsed_data?: {
    title?: string
    nama_depan?: string
    no_rm?: string
    usia?: string
    jaminan?: Jaminan | ''
    S?: string
    O_pemfis?: string
    O_penunjang?: string
    A?: DiagnosisItem[]
    P?: TerapiItem[]
  }
  status: 'pending' | 'imported' | 'dismissed'
  created_at: string
}

export const db = new Dexie('doctoid') as Dexie & {
  patients: EntityTable<Patient, 'id'>
  progressNotes: EntityTable<ProgressNote, 'id'>
  doctorPreferences: EntityTable<DoctorPreference, 'id'>
  hospitals: EntityTable<Hospital, 'id'>
  wards: EntityTable<Ward, 'id'>
  templates: EntityTable<Template, 'id'>
  regexRules: EntityTable<RegexRule, 'id'>
  therapyHistory: EntityTable<TherapyHistoryEntry, 'id'>
  brainstormDraft: EntityTable<BrainstormDraft, 'id'>
  penunjang: EntityTable<PenunjangItem, 'id'>
  poliLogs: EntityTable<PoliLog, 'id'>
  inboxQueue: EntityTable<InboxItem, 'id'>
}

db.version(1).stores({
  patients: '++id, hospital_id, status_rawat, lokasi_sekarang, jaminan, no_rm',
  progressNotes: '++id, patient_id, tanggal, [patient_id+tanggal]',
  doctorPreferences: '++id, konteks',
  hospitals: '++id',
  wards: '++id, hospital_id',
  templates: '++id',
})

db.version(2).stores({
  regexRules: '++id, field, hospital_id',
})

db.version(3).stores({
  therapyHistory: '++id, nama_item',
})

db.version(4).stores({
  brainstormDraft: 'id',
})

db.version(5).stores({
  penunjang: '++id, patient_id, kategori, tanggal, status',
})

db.version(6).stores({
  poliLogs: '++id, hospital_id, tanggal, tipe_poli',
})

db.version(7).stores({
  inboxQueue: '++id, source, status, created_at',
})
