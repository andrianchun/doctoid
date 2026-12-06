import { useMemo, useState, useRef, useEffect, useLayoutEffect } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronRight } from 'lucide-react'
import { db, type Patient } from '../db'
import Masked from '../components/Masked'
import CustomSelect from '../components/CustomSelect'
import { PageHeader } from '../components/ui/PageHeader'
import { formatDate, hariKe } from '../utils/dateFormat'
import { cleanNamaDepan } from '../utils/patientName'
import { appCache, cacheHospitals, cacheWards, cacheAllPatients, cacheNotes } from '../utils/dataCache'

type StatusGroup = 'semua' | 'aktif' | 'keluar'

const inputCls =
  'w-full min-h-[44px] rounded-2xl border border-slate-300 bg-white px-4 py-2.5 text-base font-medium text-ink placeholder:text-slate-400 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 shadow-xs transition-colors'

function getKrsBadge(p: Patient): { label: string; cls: string } {
  const detail = p.detail_krs ? ` → ${p.detail_krs}` : ''
  switch (p.keterangan_krs) {
    case 'Meninggal':
      return {
        label: 'MD',
        cls: 'bg-rose-50 text-rose-700 border-rose-200',
      }
    case 'APS':
      return {
        label: 'APS',
        cls: 'bg-amber-50 text-amber-800 border-amber-200',
      }
    case 'Alih Rawat':
      return {
        label: `Alih Rawat${detail}`,
        cls: 'bg-primary/10 text-primary-deep border-primary/20',
      }
    case 'Rujuk':
      return {
        label: `Rujuk${detail}`,
        cls: 'bg-primary/10 text-primary border-primary/20',
      }
    case 'Lepas Rawat':
      return {
        label: 'Lepas Rawat',
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      }
    default:
      return {
        label: 'KRS',
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      }
  }
}

function getPeranSummary(p: Patient): string | null {
  if (p.peran_rawat === 'Raber' || (p.dpjp_utama && p.dpjp_utama !== 'Neuro' && p.peran_rawat !== 'Konsul')) {
    return p.dpjp_utama && p.dpjp_utama !== 'Neuro' ? `DPJP ${p.dpjp_utama}` : 'Raber'
  }
  if (p.peran_rawat === 'Konsul') {
    return p.dpjp_utama && p.dpjp_utama !== 'Neuro' ? `${p.dpjp_utama} (Konsul)` : 'Konsul'
  }
  if (p.tim_raber && p.tim_raber.length > 0) {
    return `Raber ${p.tim_raber.join(', ')}`
  }
  return null
}

export default function RekamMedis() {
  const [q, setQ] = useState('')
  const [isRingkas, setIsRingkas] = useState(false)
  const [statusGroup, setStatusGroup] = useState<StatusGroup>('semua')
  const [subStatusKrs, setSubStatusKrs] = useState<string>('semua')
  const [filterJaminan, setFilterJaminan] = useState<string>('semua')
  const [filterPeran, setFilterPeran] = useState<string>('semua')

  const patients = useLiveQuery(() => db.patients.toArray(), [], appCache.allPatients || appCache.aktifPatients)
  const wards = useLiveQuery(() => db.wards.toArray(), [], appCache.wards)
  const hospitals = useLiveQuery(() => db.hospitals.toArray(), [], appCache.hospitals)
  const allNotes = useLiveQuery(() => db.progressNotes.toArray(), [], appCache.allNotes)

  useEffect(() => {
    if (hospitals) cacheHospitals(hospitals)
  }, [hospitals])
  useEffect(() => {
    if (wards) cacheWards(wards)
  }, [wards])
  useEffect(() => {
    if (patients) cacheAllPatients(patients)
  }, [patients])
  useEffect(() => {
    if (allNotes) cacheNotes(allNotes)
  }, [allNotes])

  const hasRestoredScroll = useRef(false)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const onScroll = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        sessionStorage.setItem('doctoid_rm_scroll_y', String(window.scrollY))
      }, 100)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      if (timer) clearTimeout(timer)
      window.removeEventListener('scroll', onScroll)
      if (window.scrollY > 0) {
        sessionStorage.setItem('doctoid_rm_scroll_y', String(window.scrollY))
      }
    }
  }, [])

  useLayoutEffect(() => {
    if (hasRestoredScroll.current) return
    if (patients && patients.length > 0) {
      const savedYStr = sessionStorage.getItem('doctoid_rm_scroll_y')
      const savedY = savedYStr ? parseInt(savedYStr, 10) : 0
      if (savedY > 0) {
        window.scrollTo(0, savedY)
      }
      hasRestoredScroll.current = true
    }
  }, [patients])

  const wardMap = useMemo(() => {
    const map = new Map<number, { nama: string; warna: string }>()
    wards?.forEach((w) => {
      if (w.id) map.set(w.id, { nama: w.nama, warna: w.kode_warna })
    })
    return map
  }, [wards])

  const hospitalMap = useMemo(() => {
    const map = new Map<number, string>()
    hospitals?.forEach((h) => {
      if (h.id) map.set(h.id, h.nama)
    })
    return map
  }, [hospitals])

  const latestNoteMap = useMemo(() => {
    const map = new Map<number, any>()
    allNotes?.forEach((n) => {
      const existing = map.get(n.patient_id)
      if (!existing || new Date(n.tanggal) > new Date(existing.tanggal)) {
        map.set(n.patient_id, n)
      }
    })
    return map
  }, [allNotes])

  const hasil = useMemo(() => {
    const s = q.trim().toLowerCase()
    const filtered = (patients ?? []).filter((p) => {
      const pastDx = p.riwayat_rawat?.map((r) => r.diagnosis_utama).join(' ') || ''
      const matchesSearch =
        !s ||
        [p.nama_depan, (p as any).inisial, p.no_rm, p.diagnosis_utama, p.jaminan, pastDx].some(
          (v) => v && v.toLowerCase().includes(s)
        )
      if (!matchesSearch) return false

      if (filterJaminan !== 'semua' && p.jaminan !== filterJaminan) return false

      if (statusGroup === 'aktif' && p.status_rawat !== 'aktif') return false
      if (statusGroup === 'keluar') {
        if (p.status_rawat !== 'krs') return false
        if (subStatusKrs === 'krs_izin' && p.keterangan_krs && p.keterangan_krs !== 'Izin Dokter') return false
        if (subStatusKrs === 'krs_aps' && p.keterangan_krs !== 'APS') return false
        if (subStatusKrs === 'krs_meninggal' && p.keterangan_krs !== 'Meninggal') return false
        if (subStatusKrs === 'krs_alih' && p.keterangan_krs !== 'Alih Rawat') return false
        if (subStatusKrs === 'krs_rujuk' && p.keterangan_krs !== 'Rujuk') return false
        if (subStatusKrs === 'krs_lepas' && p.keterangan_krs !== 'Lepas Rawat') return false
      }

      if (filterPeran === 'Leader' && p.peran_rawat && p.peran_rawat !== 'Leader') return false
      if (filterPeran === 'Raber' && p.peran_rawat !== 'Raber') return false
      if (filterPeran === 'Konsul' && p.peran_rawat !== 'Konsul') return false

      return true
    })

    // Pasien aktif di atas, lalu urutkan dari tanggal MRS terbaru
    return [...filtered].sort((a, b) => {
      if (a.status_rawat === 'aktif' && b.status_rawat !== 'aktif') return -1
      if (a.status_rawat !== 'aktif' && b.status_rawat === 'aktif') return 1
      return (b.tgl_mrs || '').localeCompare(a.tgl_mrs || '')
    })
  }, [q, patients, filterJaminan, statusGroup, subStatusKrs, filterPeran])

  const hasActiveFilter =
    q.trim().length > 0 ||
    statusGroup !== 'semua' ||
    subStatusKrs !== 'semua' ||
    filterJaminan !== 'semua' ||
    filterPeran !== 'semua'

  const resetFilters = () => {
    setQ('')
    setStatusGroup('semua')
    setSubStatusKrs('semua')
    setFilterJaminan('semua')
    setFilterPeran('semua')
  }

  return (
    <main className="space-y-4 sm:space-y-5 p-4 sm:p-5 pb-8">
      <PageHeader title="Buku Log Pasien" />

      {/* Kontrol Search-First & Filter Terstruktur */}
      <section className="space-y-2.5" aria-label="Pencarian dan filter pasien">
        {/* Baris 1: Pencarian */}
        <div className="relative flex items-center gap-2">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari nama, No. RM, atau diagnosis"
            aria-label="Cari pasien"
            className={inputCls}
          />
          {hasActiveFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="min-h-[44px] shrink-0 rounded-2xl border border-slate-300 bg-white px-4 text-base font-semibold text-ink-muted hover:text-ink hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>

        {/* Baris 2: Segmen Status Utama + Mode Tampilan */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div
            role="group"
            aria-label="Status rawat"
            className="inline-flex min-h-[44px] items-center rounded-2xl border border-slate-200 bg-white p-1 shadow-xs"
          >
            {(
              [
                { key: 'semua', label: 'Semua' },
                { key: 'aktif', label: 'Aktif' },
                { key: 'keluar', label: 'Keluar' },
              ] as const
            ).map((tab) => {
              const active = statusGroup === tab.key
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setStatusGroup(tab.key)
                    if (tab.key !== 'keluar') setSubStatusKrs('semua')
                  }}
                  className={`min-h-[36px] rounded-xl px-3.5 text-base font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-primary text-white shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>

          <div
            role="group"
            aria-label="Kepadatan daftar"
            className="inline-flex min-h-[44px] items-center rounded-2xl border border-slate-200 bg-white p-1 shadow-xs"
          >
            <button
              type="button"
              onClick={() => setIsRingkas(true)}
              className={`min-h-[36px] rounded-xl px-3.5 text-base font-semibold transition-colors cursor-pointer ${
                isRingkas ? 'bg-primary text-white shadow-xs' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Ringkas
            </button>
            <button
              type="button"
              onClick={() => setIsRingkas(false)}
              className={`min-h-[36px] rounded-xl px-3.5 text-base font-semibold transition-colors cursor-pointer ${
                !isRingkas ? 'bg-primary text-white shadow-xs' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Detail
            </button>
          </div>
        </div>

        {/* Baris 3: Filter Sekunder */}
        <div
          className={`grid gap-2 ${
            statusGroup === 'keluar' ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2'
          }`}
        >
          <CustomSelect
            value={filterPeran}
            onChange={setFilterPeran}
            ariaLabel="Filter peran rawat"
            options={[
              { value: 'semua', label: 'Semua Peran' },
              { value: 'Leader', label: 'Leader' },
              { value: 'Raber', label: 'Raber' },
              { value: 'Konsul', label: 'Konsul' },
            ]}
          />

          <CustomSelect
            value={filterJaminan}
            onChange={setFilterJaminan}
            ariaLabel="Filter jaminan"
            options={[
              { value: 'semua', label: 'Semua Jaminan' },
              { value: 'BPJS', label: 'BPJS' },
              { value: 'Umum', label: 'Umum' },
              { value: 'Asuransi', label: 'Asuransi' },
            ]}
          />

          {statusGroup === 'keluar' && (
            <CustomSelect
              value={subStatusKrs}
              onChange={setSubStatusKrs}
              ariaLabel="Filter keterangan keluar"
              className="col-span-2 sm:col-span-1"
              options={[
                { value: 'semua', label: 'Semua Keluar' },
                { value: 'krs_izin', label: 'KRS (Izin Dokter)' },
                { value: 'krs_aps', label: 'APS' },
                { value: 'krs_meninggal', label: 'MD (Meninggal)' },
                { value: 'krs_alih', label: 'Alih Rawat' },
                { value: 'krs_rujuk', label: 'Rujuk' },
                { value: 'krs_lepas', label: 'Lepas Rawat' },
              ]}
            />
          )}
        </div>
      </section>

      {/* Daftar Pasien */}
      <div className="space-y-3">
        {hasil.map((p) => {
          const wardInfo = p.lokasi_sekarang ? wardMap.get(p.lokasi_sekarang) : undefined
          const hospitalNama = p.hospital_id ? hospitalMap.get(p.hospital_id) : undefined
          const warna = wardInfo?.warna || '#2563EB'
          const latestNote = p.id ? latestNoteMap.get(p.id) : undefined
          const activeMeds = (latestNote?.P ?? []).filter(
            (it: any) => it.status === 'aktif' && it.kategori === 'Farmakologi'
          )

          const lokasiLabel = [hospitalNama, wardInfo?.nama].filter(Boolean).join(' · ')
          const peranLabel = getPeranSummary(p)
          const metaItems = [
            p.jaminan,
            lokasiLabel,
            peranLabel,
            p.riwayat_rawat && p.riwayat_rawat.length > 0 ? `Rawat #${p.riwayat_rawat.length + 1}` : null,
          ].filter(Boolean)

          const krsBadge = p.status_rawat !== 'aktif' ? getKrsBadge(p) : null

          return (
            <Link
              key={p.id}
              to={`/rekammedis/${p.id}`}
              state={{
                patient: p,
                latestNote,
                ward: p.lokasi_sekarang ? appCache.wardsMap.get(p.lokasi_sekarang) : undefined,
                hospital: p.hospital_id ? appCache.hospitalsMap.get(p.hospital_id) : undefined,
              }}
              onClick={() => {
                sessionStorage.setItem('doctoid_rm_scroll_y', String(window.scrollY))
              }}
              className="glass-card glass-card-hover relative overflow-hidden block rounded-2xl p-4 pl-5"
            >
              {/* Garis Aksen Ruangan di Tepi Kiri */}
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-0 w-1.5"
                style={{ backgroundColor: warna }}
              />

              {/* Baris 1: Identitas Pasien & 1 Penanda Status Tunggal */}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-x-2 gap-y-0.5 flex-wrap">
                    <span className="text-lg font-bold text-ink leading-snug">
                      {p.title ? `${p.title} ` : ''}
                      <Masked value={cleanNamaDepan(p.nama_depan || (p as any).inisial, p.title)} type="name" />
                    </span>
                    <span className="text-base font-normal text-ink-muted tabular-nums">
                      {p.usia ? `${p.usia} th · ` : ''}RM <Masked value={p.no_rm} type="rm" />
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {krsBadge ? (
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-base font-semibold whitespace-nowrap ${krsBadge.cls}`}
                    >
                      {krsBadge.label}
                    </span>
                  ) : (
                    <span className="rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-base font-semibold text-ink tabular-nums whitespace-nowrap">
                      {p.tgl_onset ? `OH-${hariKe(p.tgl_onset)} · ` : ''}PH-{hariKe(p.tgl_mrs)}
                    </span>
                  )}
                  <ChevronRight size={18} className="text-ink-muted/70 shrink-0" />
                </div>
              </div>

              {/* Baris 2: Diagnosis Utama */}
              <p
                className={`mt-1 text-base font-semibold text-primary ${
                  isRingkas ? 'truncate' : 'leading-snug'
                }`}
              >
                {p.diagnosis_utama || '—'}
              </p>

              {/* Baris 3: Metadata Administratif Inline */}
              {metaItems.length > 0 && (
                <p className="mt-1.5 text-base font-normal text-ink-muted leading-snug">
                  {metaItems.join(' · ')}
                </p>
              )}

              {/* Area Detail: Garis Pemisah Tipis, Zero Nested Card, Zero Duplikasi Tanggal */}
              {!isRingkas && (
                <div className="mt-3 pt-3 border-t border-slate-200 space-y-1.5 text-base">
                  <p className="text-ink-muted tabular-nums">
                    MRS <span className="font-semibold text-ink">{formatDate(p.tgl_mrs)}</span>
                    {p.status_rawat !== 'aktif' && p.tgl_krs ? (
                      <>
                        {' · '}Keluar <span className="font-semibold text-ink">{formatDate(p.tgl_krs)}</span>
                      </>
                    ) : p.tgl_onset ? (
                      <>
                        {' · '}Onset <span className="font-semibold text-ink">{formatDate(p.tgl_onset)}</span>
                      </>
                    ) : null}
                  </p>

                  {activeMeds.length > 0 && (
                    <p className="text-ink leading-snug">
                      <span className="font-semibold text-ink-muted">Terapi berjalan: </span>
                      {activeMeds
                        .slice(0, 3)
                        .map((m: any) => `${m.nama_item} ${m.dosis_keterangan}`.trim())
                        .join(' · ')}
                      {activeMeds.length > 3 ? ` (+${activeMeds.length - 3} lainnya)` : ''}
                    </p>
                  )}
                </div>
              )}
            </Link>
          )
        })}

        {!hasil.length && (
          <div className="glass-card rounded-2xl p-8 text-center space-y-3">
            <p className="text-base font-medium text-ink-muted">
              Tidak ada pasien yang cocok dengan pencarian atau filter.
            </p>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className="min-h-[44px] rounded-2xl border border-slate-300 bg-white px-4 text-base font-semibold text-primary hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Tampilkan semua pasien
              </button>
            )}
          </div>
        )}
      </div>
    </main>
  )
}
