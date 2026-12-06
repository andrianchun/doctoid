import { useState, useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Trash2 } from 'lucide-react'
import { db, type Patient, type ProgressNote, type DiagnosisItem } from '../db'
import { formatDate, hariKe } from '../utils/dateFormat'
import { formatPatientDisplayName } from '../utils/patientName'
import CustomSelect from '../components/CustomSelect'
import { Dialog } from '../components/ui/Dialog'

const inputCls =
  'w-full min-h-[44px] rounded-2xl border border-slate-200 bg-surface px-3.5 py-2.5 text-base font-semibold text-ink placeholder:text-ink-muted placeholder:font-normal outline-none focus:bg-card focus:border-primary transition-colors'

export function sortDiagnoses(diagnoses: DiagnosisItem[] | string | undefined): DiagnosisItem[] {
  if (!diagnoses || typeof diagnoses === 'string') return []
  // Autosort: Utama always index 0, followed by Sekunder
  return [...diagnoses].sort((a, b) => (a.kategori === 'Utama' ? -1 : b.kategori === 'Utama' ? 1 : 0))
}

export function renderTemplate(fmt: string, p: Patient, latest?: ProgressNote): string {
  const sortedA = sortDiagnoses(latest?.A)
  const aText = sortedA.length > 0
    ? sortedA.map((a, i) => `${i === 0 ? '[Utama] ' : '[Sekunder] '}${a.nama_diagnosis}${a.icd10 ? ` (${a.icd10})` : ''}`).join('\n')
    : (p.diagnosis_utama || '')

  const pdxItems = (latest?.P ?? [])
    .filter((t) => t.kategori === 'Diagnostik')
    .map((t) => `- ${t.nama_item}${t.icd9 ? ` [ICD-9: ${t.icd9}]` : ''} ${t.dosis_keterangan}`.trim())
    .join('\n')

  const farmakoItems = (latest?.P ?? [])
    .filter((t) => t.status === 'aktif' && t.kategori === 'Farmakologi')
    .map((t) => `- ${t.nama_item} ${t.dosis_keterangan}`.trim())
    .join('\n')

  const nonFarmakoItems = (latest?.P ?? [])
    .filter((t) => t.status === 'aktif' && t.kategori === 'Non-Farmakologi')
    .map((t) => `- ${t.nama_item} ${t.dosis_keterangan}`.trim())
    .join('\n')

  const monitoringItems = (latest?.P ?? [])
    .filter((t) => t.status === 'aktif' && t.kategori === 'Monitoring')
    .map((t) => `- ${t.nama_item} ${t.dosis_keterangan}`.trim())
    .join('\n')

  const edukasiItems = (latest?.P ?? [])
    .filter((t) => t.status === 'aktif' && t.kategori === 'Edukasi')
    .map((t) => `- ${t.nama_item} ${t.dosis_keterangan}`.trim())
    .join('\n')

  const allActiveP = (latest?.P ?? [])
    .filter((t) => t.status === 'aktif')
    .map((t) => `- [${t.kategori || 'PTx'}] ${t.nama_item}${t.icd9 ? ` (${t.icd9})` : ''} ${t.dosis_keterangan}`.trim())
    .join('\n')

  const vars: Record<string, string> = {
    title: p.title || '',
    nama_depan: p.nama_depan || (p as any).inisial || '',
    usia: p.usia ? `${p.usia} th` : '',
    no_rm: p.no_rm || '',
    diagnosis_utama: p.diagnosis_utama || (sortedA.find(d => d.kategori === 'Utama')?.nama_diagnosis ?? ''),
    jaminan: p.jaminan || 'BPJS',
    tgl_mrs: formatDate(p.tgl_mrs),
    tgl_onset: p.tgl_onset ? formatDate(p.tgl_onset) : '',
    OH: p.tgl_onset ? `OH-${hariKe(p.tgl_onset)}` : '',
    P: `PH-${hariKe(p.tgl_mrs)}`,
    hari_rawat: String(hariKe(p.tgl_mrs)),
    hari_stroke: p.tgl_onset ? String(hariKe(p.tgl_onset)) : '',
    onset_hari: p.tgl_onset ? String(hariKe(p.tgl_onset)) : '',
    perawatan_hari: String(hariKe(p.tgl_mrs)),
    S: latest?.S ?? '',
    O_pemfis: latest?.O_pemfis ?? '',
    O_penunjang: latest?.O_penunjang ?? '',
    A: aText,
    PDX: pdxItems,
    PTX: farmakoItems,
    PTX_NONFARMAKO: nonFarmakoItems,
    PMX: monitoringItems,
    PEX: edukasiItems,
    terapi_aktif: allActiveP,
    icd9_code: (latest?.P ?? []).filter((t) => t.kategori === 'Diagnostik' && t.icd9).map((t) => t.icd9).join(', '),
  }

  return fmt.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? `{{${k}}}`)
}

export default function TemplateTab({ isEmbedded = false }: { isEmbedded?: boolean }) {
  const [toast, setToast] = useState('')
  const notify = (m: string) => {
    setToast(m)
    setTimeout(() => setToast(''), 3500)
  }

  const templates = useLiveQuery(() => db.templates.toArray(), [], [])
  const patients = useLiveQuery(() => db.patients.toArray(), [], [])

  const [tplId, setTplId] = useState<number>(0)
  const [tplPasienId, setTplPasienId] = useState<number>(0)
  const [output, setOutput] = useState('')
  const [showNew, setShowNew] = useState(false)
  const [newNama, setNewNama] = useState('')
  const [newFmt, setNewFmt] = useState('')

  const templateOptions = useMemo(
    () => [
      { value: '0', label: '— Pilih Template —' },
      ...(templates?.map((t) => ({ value: String(t.id), label: t.nama_template })) || []),
    ],
    [templates]
  )

  const patientOptions = useMemo(() => {
    if (!patients || patients.length === 0) {
      return [{ value: '0', label: '— Pilih Pasien —' }]
    }
    const aktifList = patients.filter((p) => p.status_rawat === 'aktif')
    const krsList = patients.filter((p) => p.status_rawat === 'krs')

    const opts: { value: string; label: string; isHeader?: boolean }[] = [
      { value: '0', label: '— Pilih Pasien —' },
    ]

    if (aktifList.length > 0) {
      opts.push({ value: 'header_aktif', label: '── PASIEN RAWAT INAP (AKTIF) ──', isHeader: true })
      aktifList.forEach((p) => {
        opts.push({
          value: String(p.id),
          label: `${formatPatientDisplayName(p.title, p.nama_depan || (p as any).inisial || 'Pasien')} (RM: ${p.no_rm})`,
        })
      })
    }

    if (krsList.length > 0) {
      opts.push({ value: 'header_krs', label: '── PASIEN SUDAH KELUAR / KRS (ARSIP) ──', isHeader: true })
      krsList.forEach((p) => {
        const keluarLabel = p.keterangan_krs === 'Meninggal'
          ? 'MD'
          : p.keterangan_krs === 'APS'
          ? 'APS'
          : p.keterangan_krs === 'Alih Rawat'
          ? 'Alih Rawat'
          : p.keterangan_krs === 'Rujuk'
          ? 'Rujuk'
          : p.keterangan_krs === 'Lepas Rawat'
          ? 'Lepas Rawat'
          : 'KRS'
        const krsTag = p.tgl_krs ? ` [${keluarLabel}: ${formatDate(p.tgl_krs)}]` : ` [${keluarLabel}]`
        opts.push({
          value: String(p.id),
          label: `${formatPatientDisplayName(p.title, p.nama_depan || (p as any).inisial || 'Pasien')} (RM: ${p.no_rm})${krsTag}`,
        })
      })
    }

    return opts
  }, [patients])

  // Seed default clinical templates if empty
  useMemo(async () => {
    const count = await db.templates.count()
    if (count === 0) {
      await db.templates.bulkAdd([
        {
          nama_template: 'Operan Jaga Malam Neurologi',
          format_string: 'OPERAN JAGA NEUROLOGI\nPasien: {{nama_depan}} ({{usia}}) / RM: {{no_rm}} / [{{jaminan}}]\nDiagnosis Utama: {{diagnosis_utama}} (Rawat H-{{hari_rawat}})\n\n[S]:\n{{S}}\n\n[O]:\n- Pemfis: {{O_pemfis}}\n- Penunjang: {{O_penunjang}}\n\n[A]:\n{{A}}\n\n[PLANNING]:\n* Diagnostik (PDx):\n{{PDX}}\n\n* Terapi (PTx):\n{{PTX}}\n{{PTX_NONFARMAKO}}\n\n* Monitoring (PMx):\n{{PMX}}\n\n* Edukasi (PEx):\n{{PEX}}',
        },
        {
          nama_template: 'Lembar Konsul Antar Spesialis',
          format_string: 'LEMBAR KONSULTASI KLINIS\nKepada Yth. Dokter Konsulen\nMohon evaluasi dan tatalaksana bersama pada pasien:\nNama: {{nama_depan}} ({{usia}})\nNo. RM: {{no_rm}}\nMRS: {{tgl_mrs}} (H-{{hari_rawat}})\nDiagnosis: {{diagnosis_utama}}\n\nIkhtisar Klinis:\nS: {{S}}\nO: {{O_pemfis}}\nPenunjang: {{O_penunjang}}\nTerapi Berjalan:\n{{terapi_aktif}}\n\nTerima kasih atas kerjasamanya.',
        },
        {
          nama_template: 'Jawaban Konsulan Spesialis',
          format_string: 'JAWABAN KONSUL SPESIALIS\nKepada Yth. TS Pengirim Konsul\n\nMenjawab konsul pasien:\nNama: {{nama_depan}} ({{usia}}) / RM: {{no_rm}}\nDiagnosis Utama: {{diagnosis_utama}}\n\nHasil Pemeriksaan & Ikhtisar:\nS: {{S}}\nO: {{O_pemfis}}\nPenunjang: {{O_penunjang}}\n\nKesimpulan / Asesmen:\n{{A}}\n\nSaran / Rekomendasi Terapi:\n{{PTX}}\n{{PTX_NONFARMAKO}}\n{{PMX}}\n\nTerima kasih atas kerjasamanya.',
        },
        {
          nama_template: 'Resume Singkat Pulang (KRS)',
          format_string: 'RESUME RAWAT INAP (KRS)\nNama: {{nama_depan}} | No. RM: {{no_rm}}\nMRS: {{tgl_mrs}} | Hari Rawat: {{hari_rawat}} hari\nDiagnosis Utama: {{diagnosis_utama}}\n\nObat Pulang:\n{{PTX}}\n\nInstruksi Kontrol & Edukasi:\n{{PEX}}',
        },
      ])
    }
  }, [])

  const generate = async () => {
    const tpl = templates?.find((t) => t.id === tplId)
    const p = patients?.find((x) => x.id === tplPasienId)
    if (!tpl || !p) return
    const notes = await db.progressNotes.where('patient_id').equals(p.id!).sortBy('tanggal')
    const latestNote = notes[notes.length - 1]
    setOutput(renderTemplate(tpl.format_string, p, latestNote))
  }

  const handleCopy = async () => {
    if (!output) return
    try {
      await navigator.clipboard.writeText(output)
      notify('Teks template disalin ke clipboard')
    } catch {
      notify('Clipboard tidak tersedia — silakan salin manual')
    }
  }

  const [confirmDeleteTpl, setConfirmDeleteTpl] = useState(false)

  const handleDeleteTemplate = async () => {
    setConfirmDeleteTpl(false)
    if (tplId > 0) {
      await db.templates.delete(tplId)
      setTplId(0)
      notify('Template dihapus')
    }
  }

  const content = (
    <>
      {!isEmbedded && (
        <div className="glass-blue-hero rounded-3xl px-5 py-4 text-white shadow-xl">
          <h1 className="h1 text-2xl font-semibold text-white">Template Generator</h1>
        </div>
      )}

      {/* Main Generator Card */}
      <section className="glass-card rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-lg font-bold text-ink">Template &amp; Generator</h3>
          <button
            type="button"
            onClick={() => setShowNew(!showNew)}
            className="min-h-[44px] px-3 rounded-2xl text-base font-bold text-primary hover:bg-surface cursor-pointer transition-colors"
          >
            {showNew ? 'Tutup Form' : 'Buat Template'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-base font-semibold text-ink-muted mb-1.5">
              Format Template
            </label>
            <CustomSelect
              value={String(tplId)}
              onChange={(val) => setTplId(Number(val))}
              options={templateOptions}
              placeholder="Pilih Template"
            />
          </div>

          <div>
            <label className="block text-base font-semibold text-ink-muted mb-1.5">
              Pasien
            </label>
            <CustomSelect
              value={String(tplPasienId)}
              onChange={(val) => setTplPasienId(Number(val))}
              options={patientOptions}
              placeholder="Pilih Pasien"
            />
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={generate}
            disabled={!tplId || !tplPasienId}
            className="flex-1 min-h-[44px] cursor-pointer items-center justify-center rounded-2xl bg-primary hover:bg-primary-deep px-4 text-base font-bold text-white disabled:opacity-40 transition-colors"
          >
            Render Teks Operan
          </button>
          {tplId > 0 && (
            <button
              type="button"
              onClick={() => setConfirmDeleteTpl(true)}
              aria-label="Hapus template"
              title="Hapus template"
              className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-2xl bg-rose-50 text-rose-600 hover:bg-rose-100 transition-colors"
            >
              <Trash2 size={18} />
            </button>
          )}
        </div>

        {/* Form Buat Template Baru (Single-Surface Divider) */}
        {showNew && (
          <div className="border-t border-slate-200 pt-5 space-y-3 animate-in fade-in">
            <p className="text-base font-bold text-ink">Format Template Kustom</p>
            <input
              value={newNama}
              onChange={(e) => setNewNama(e.target.value)}
              placeholder="Nama template, mis. Lap. Kasus Stroke"
              className={inputCls}
            />
            <textarea
              value={newFmt}
              onChange={(e) => setNewFmt(e.target.value)}
              rows={6}
              placeholder={'Format: {{nama_depan}} / RM: {{no_rm}}\nDx: {{diagnosis_utama}}\nS: {{S}}\nO: {{O_pemfis}}\nA:\n{{A}}\nP:\n{{PTX}}'}
              className={inputCls + ' resize-y font-mono'}
            />
            <p className="text-base text-ink-muted leading-relaxed">
              Variabel: {'{{nama_depan}} {{usia}} {{no_rm}} {{jaminan}} {{diagnosis_utama}} {{hari_rawat}} {{hari_stroke}} {{S}} {{O_pemfis}} {{O_penunjang}} {{A}} {{PDX}} {{PTX}} {{PTX_NONFARMAKO}} {{PMX}} {{PEX}} {{terapi_aktif}}'}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={!newNama.trim() || !newFmt.trim()}
                onClick={async () => {
                  await db.templates.add({ nama_template: newNama.trim(), format_string: newFmt.trim() })
                  setNewNama('')
                  setNewFmt('')
                  setShowNew(false)
                  notify('Template baru disimpan')
                }}
                className="flex-1 min-h-[44px] cursor-pointer rounded-2xl bg-primary hover:bg-primary-deep px-4 text-base font-bold text-white disabled:opacity-40 transition-colors"
              >
                Simpan Format
              </button>
              <button
                type="button"
                onClick={() => setShowNew(false)}
                className="min-h-[44px] px-4 cursor-pointer rounded-2xl bg-surface hover:bg-slate-200/80 text-base font-bold text-ink-muted transition-colors"
              >
                Batal
              </button>
            </div>
          </div>
        )}

        {/* Output Area */}
        {output && (
          <div className="border-t border-slate-200 pt-5 space-y-3 animate-in fade-in">
            <span className="block text-base font-bold text-ink">Hasil Teks</span>
            <textarea
              value={output}
              readOnly
              rows={9}
              className={inputCls + ' resize-y font-mono'}
            />
            <button
              type="button"
              onClick={handleCopy}
              className="flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-2xl bg-primary hover:bg-primary-deep text-base font-bold text-white transition-colors"
            >
              Salin Teks
            </button>
          </div>
        )}
      </section>

      <Dialog
        open={confirmDeleteTpl}
        onClose={() => setConfirmDeleteTpl(false)}
        title="Hapus template ini?"
        description="Template yang dipilih akan dihapus permanen dari perangkat."
        confirmLabel="Hapus"
        cancelLabel="Batal"
        danger
        onConfirm={handleDeleteTemplate}
      />

      {toast && (
        <aside
          aria-label="Notifikasi"
          className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[9999] pointer-events-none w-max max-w-[90vw] rounded-2xl bg-primary-deep px-5 py-3 text-xs font-semibold text-white shadow-xl animate-in fade-in zoom-in-95"
        >
          {toast}
        </aside>
      )}
    </>
  )

  if (isEmbedded) {
    return <div className="space-y-4 animate-in fade-in">{content}</div>
  }

  return <main className="space-y-5 p-5">{content}</main>
}

export { TemplateTab as TemplateManager }
