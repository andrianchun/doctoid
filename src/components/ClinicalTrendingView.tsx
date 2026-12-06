import { useState, useMemo } from 'react'
import {
  type ProgressNote,
  type ClinicalMetrics,
  type PenunjangItem,
} from '../db'
import { extractClinicalMetrics, extractLabEntriesFromText, type LabTrendEntry } from '../utils/clinicalExtractor'
import { formatDate } from '../utils/dateFormat'
import {
  Activity,
  TrendingUp,
  TrendingDown,
  Minus,
  CheckCircle2,
  Info,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { ClinicalAnatomyMap } from './ClinicalAnatomyMap'
import { parsePemfisFromText } from '../utils/pemfisParser'
import { ANATOMY_REGIONS, compareRegionWithPrevious } from '../utils/anatomyRegions'

interface ClinicalTrendingViewProps {
  notes: ProgressNote[]
  penunjang?: PenunjangItem[]
  patientTitle?: string
}

interface TrendPoint {
  date: string
  noteId?: number
  metrics: ClinicalMetrics
}

export default function ClinicalTrendingView({ notes, penunjang = [], patientTitle = '' }: ClinicalTrendingViewProps) {
  const [activeMetricTab, setActiveMetricTab] = useState<'ttv' | 'anatomi' | 'lab' | 'nyeri' | 'gcs' | 'motorik' | 'gejala'>('ttv')

  const sortedNotes = useMemo(
    () => notes.toSorted((a, b) => new Date(a.tanggal).getTime() - new Date(b.tanggal).getTime()),
    [notes]
  )
  const [anatomyIdx, setAnatomyIdx] = useState<number>(-1)
  const effectiveAnatomyIdx =
    sortedNotes.length === 0
      ? 0
      : anatomyIdx < 0 || anatomyIdx >= sortedNotes.length
      ? sortedNotes.length - 1
      : anatomyIdx

  const inferredGender: 'L' | 'P' = /^(?:ny|sdri)\b/i.test(patientTitle.trim()) ? 'P' : 'L'

  const activeAnatomyNote = sortedNotes[effectiveAnatomyIdx]
  const prevAnatomyNote = effectiveAnatomyIdx > 0 ? sortedNotes[effectiveAnatomyIdx - 1] : null

  const activePemfisState = useMemo(
    () => parsePemfisFromText(activeAnatomyNote?.O_pemfis || ''),
    [activeAnatomyNote?.O_pemfis]
  )
  const prevPemfisState = useMemo(
    () => (prevAnatomyNote ? parsePemfisFromText(prevAnatomyNote.O_pemfis || '') : null),
    [prevAnatomyNote]
  )
  const regionDeltas = useMemo(
    () => compareRegionWithPrevious(prevPemfisState, activePemfisState),
    [prevPemfisState, activePemfisState]
  )
  const anatomyHistoryEntries = useMemo(
    () => sortedNotes.map((n) => ({ date: n.tanggal, O_pemfis: n.O_pemfis || '' })),
    [sortedNotes]
  )

  // Sort notes chronologically (oldest to newest for trend analysis)
  const timelineData: TrendPoint[] = useMemo(() => {
    const sorted = notes.toSorted((a, b) => new Date(a.tanggal).getTime() - new Date(b.tanggal).getTime())
    return sorted.map((n) => ({
      date: n.tanggal,
      noteId: n.id,
      metrics: n.metrics || extractClinicalMetrics(n),
    }))
  }, [notes])

  // Valid points for TTV
  const ttvPoints = useMemo(() => {
    return timelineData.filter((p) => p.metrics.ttv?.td_systolic || p.metrics.ttv?.spo2 || p.metrics.ttv?.hr)
  }, [timelineData])

  // Valid points for GCS
  const gcsPoints = useMemo(() => {
    return timelineData.filter((p) => p.metrics.gcs?.total !== undefined)
  }, [timelineData])

  // Valid points for Motorik
  const motorikPoints = useMemo(() => {
    return timelineData.filter((p) => p.metrics.motorik?.raw)
  }, [timelineData])

  // Valid points for Nyeri (VAS / NRS)
  const nyeriPoints = useMemo(() => {
    return timelineData.filter((p) => p.metrics.nyeri !== undefined)
  }, [timelineData])

  const baselineNyeri = nyeriPoints[0]?.metrics.nyeri
  const latestNyeri = nyeriPoints[nyeriPoints.length - 1]?.metrics.nyeri
  const painReductionPct = useMemo(() => {
    if (!baselineNyeri || !latestNyeri) return null
    if (baselineNyeri.skala <= 0) return latestNyeri.skala === 0 ? 100 : 0
    return Math.round(((baselineNyeri.skala - latestNyeri.skala) / baselineNyeri.skala) * 100)
  }, [baselineNyeri, latestNyeri])

  // Lab & GDA matrix (gabungan O_penunjang dari CPPT & tabel db.penunjang kategori Laboratorium)
  const labMatrix = useMemo(() => {
    const map = new Map<string, LabTrendEntry>()
    const sortedNotes = notes.toSorted((a, b) => new Date(a.tanggal).getTime() - new Date(b.tanggal).getTime())
    for (const n of sortedNotes) {
      if (!n.O_penunjang) continue
      const fallbackDate = (n.tanggal || '').slice(0, 10)
      for (const entry of extractLabEntriesFromText(n.O_penunjang, fallbackDate)) {
        map.set(`${entry.date}__${entry.key}`, entry)
      }
    }
    for (const pj of penunjang) {
      if (pj.kategori !== 'Laboratorium' && !/\b(?:gda|gds|gdp|gd\s*stick|lab|darah)\b/i.test(pj.nama_pemeriksaan || '')) continue
      const text = [pj.nama_pemeriksaan, pj.hasil, pj.bacaan_doctoid].filter(Boolean).join('\n')
      const fallbackDate = (pj.tanggal || '').slice(0, 10)
      for (const entry of extractLabEntriesFromText(text, fallbackDate)) {
        map.set(`${entry.date}__${entry.key}`, entry)
      }
    }
    const entries = Array.from(map.values())
    const dates = Array.from(new Set(entries.map((e) => e.date))).sort()
    const paramsMap = new Map<string, { key: string; label: string; unit: string }>()
    for (const e of entries) {
      if (!paramsMap.has(e.key)) paramsMap.set(e.key, { key: e.key, label: e.label, unit: e.unit })
    }
    return {
      dates,
      params: Array.from(paramsMap.values()),
      lookup: map,
    }
  }, [notes, penunjang])

  // Unique symptoms tracked across all notes
  const symptomList = useMemo(() => {
    const names = new Set<string>()
    for (const p of timelineData) {
      if (p.metrics.gejala) {
        for (const g of p.metrics.gejala) {
          names.add(g.nama)
        }
      }
    }
    return Array.from(names)
  }, [timelineData])

  // Latest vs previous for delta computation
  const latestTtv = ttvPoints[ttvPoints.length - 1]?.metrics.ttv
  const prevTtv = ttvPoints.length >= 2 ? ttvPoints[ttvPoints.length - 2]?.metrics.ttv : undefined

  const latestGcs = gcsPoints[gcsPoints.length - 1]?.metrics.gcs
  const prevGcs = gcsPoints.length >= 2 ? gcsPoints[gcsPoints.length - 2]?.metrics.gcs : undefined

  const latestMotorik = motorikPoints[motorikPoints.length - 1]?.metrics.motorik

  if (timelineData.length === 0) {
    return (
      <div className="glass-card rounded-3xl p-6 text-center space-y-2">
        <Activity size={32} className="mx-auto text-ink-muted/50" />
        <p className="text-sm font-bold text-ink">Belum Ada Riwayat Klinis</p>
        <p className="text-xs text-ink-muted max-w-sm mx-auto">
          Catatan perkembangan CPPT atau visite harian belum tersedia untuk pasien ini.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Kartu Ringkasan Tanda Vital & Status Terakhir */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {/* GCS Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-medium">
              Kesadaran
            </span>
            {latestGcs && prevGcs && (
              <span className={`text-xs font-semibold flex items-center gap-0.5 tabular-nums ${
                (latestGcs.total || 0) > (prevGcs.total || 0)
                  ? 'text-emerald-600'
                  : (latestGcs.total || 0) < (prevGcs.total || 0)
                  ? 'text-rose-600'
                  : 'text-slate-500'
              }`}>
                {(latestGcs.total || 0) > (prevGcs.total || 0) ? (
                  <TrendingUp size={13} />
                ) : (latestGcs.total || 0) < (prevGcs.total || 0) ? (
                  <TrendingDown size={13} />
                ) : (
                  <Minus size={13} />
                )}
                {Math.abs((latestGcs.total || 0) - (prevGcs.total || 0))}
              </span>
            )}
          </div>
          <div className="flex items-baseline gap-1.5">
            <p className="text-lg font-semibold text-ink tabular-nums">
              {latestGcs?.total ? `GCS ${latestGcs.total}` : '—'}
            </p>
            {latestGcs?.raw && (
              <span className="text-xs font-mono text-ink-muted tabular-nums">({latestGcs.raw})</span>
            )}
          </div>
          <p className="text-xs font-normal text-slate-500">
            {latestGcs?.total === 15 ? 'Compos Mentis' : latestGcs?.total ? 'Penurunan Kesadaran' : 'Belum diukur'}
          </p>
        </div>

        {/* Tekanan Darah (TD) Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-medium">
              Tensi (TD)
            </span>
            {latestTtv?.td_systolic && prevTtv?.td_systolic && (
              <span className={`text-xs font-semibold flex items-center gap-0.5 ${
                latestTtv.td_systolic < prevTtv.td_systolic
                  ? 'text-emerald-600'
                  : latestTtv.td_systolic > prevTtv.td_systolic
                  ? 'text-rose-600'
                  : 'text-slate-500'
              }`}>
                {latestTtv.td_systolic < prevTtv.td_systolic ? 'Turun' : latestTtv.td_systolic > prevTtv.td_systolic ? 'Naik' : 'Tetap'}
              </span>
            )}
          </div>
          <div className="flex items-baseline gap-1">
            <p className="text-lg font-semibold text-ink tabular-nums">
              {latestTtv?.td_raw || (latestTtv?.td_systolic ? `${latestTtv.td_systolic}/${latestTtv.td_diastolic}` : '—')}
            </p>
            <span className="text-xs text-ink-muted">mmHg</span>
          </div>
          <p className="text-xs font-normal text-slate-500">
            {latestTtv?.td_systolic
              ? latestTtv.td_systolic >= 180 || (latestTtv.td_diastolic && latestTtv.td_diastolic >= 110)
                ? 'Krisis Hipertensi'
                : latestTtv.td_systolic >= 140
                ? 'Hipertensi'
                : 'Terkontrol'
              : 'Belum diukur'}
          </p>
        </div>

        {/* SpO2 Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-medium">
              SpO2 &amp; Nadi
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <p className="text-lg font-semibold text-ink tabular-nums">
              {latestTtv?.spo2 ? `${latestTtv.spo2}%` : '—'}
            </p>
            {latestTtv?.hr && (
              <span className="text-xs font-medium text-slate-500 tabular-nums">
                · {latestTtv.hr} x/m
              </span>
            )}
          </div>
          <p className="text-xs font-normal text-slate-500">
            {latestTtv?.spo2 ? (latestTtv.spo2 >= 95 ? 'Normal (>=95%)' : 'Desaturasi (<95%)') : 'Belum diukur'}
          </p>
        </div>

        {/* Motorik Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-medium">
              Kekuatan Motorik
            </span>
          </div>
          <p className="text-base font-semibold font-mono text-ink truncate tabular-nums">
            {latestMotorik?.raw || '—'}
          </p>
          <p className="text-xs font-normal text-slate-500">
            {latestMotorik?.raw ? (latestMotorik.raw.includes('5555/5555') || latestMotorik.raw === '5/5' ? 'Penuh (5555)' : 'Defisit Paresis') : 'Belum dievaluasi'}
          </p>
        </div>
      </div>

      {/* Tab Navigasi Tren */}
      <div className="glass-card rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2 border-b border-slate-100 pb-3">
          <h3 className="text-sm font-semibold text-ink">Visualisasi Progresi Klinis</h3>

          <div className="flex items-center gap-1 bg-surface p-1 rounded-xl text-xs flex-wrap">
            <button
              type="button"
              onClick={() => setActiveMetricTab('ttv')}
              className={`px-3 py-1 rounded-lg font-semibold text-xs transition-colors cursor-pointer ${
                activeMetricTab === 'ttv'
                  ? 'bg-white text-primary shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              TTV (Tensi/Nadi)
            </button>
            <button
              type="button"
              onClick={() => setActiveMetricTab('anatomi')}
              className={`px-3 py-1 rounded-lg font-semibold text-xs transition-colors cursor-pointer ${
                activeMetricTab === 'anatomi'
                  ? 'bg-white text-primary shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Peta Anatomi
            </button>
            <button
              type="button"
              onClick={() => setActiveMetricTab('lab')}
              className={`px-3 py-1 rounded-lg font-semibold text-xs transition-colors cursor-pointer ${
                activeMetricTab === 'lab'
                  ? 'bg-white text-primary shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Lab & GDA
            </button>
            <button
              type="button"
              onClick={() => setActiveMetricTab('nyeri')}
              className={`px-3 py-1 rounded-lg font-semibold text-xs transition-colors cursor-pointer ${
                activeMetricTab === 'nyeri'
                  ? 'bg-white text-rose-700 shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Nyeri (VAS/NRS)
            </button>
            <button
              type="button"
              onClick={() => setActiveMetricTab('gcs')}
              className={`px-3 py-1 rounded-lg font-semibold text-xs transition-colors cursor-pointer ${
                activeMetricTab === 'gcs'
                  ? 'bg-white text-primary-deep shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              GCS
            </button>
            <button
              type="button"
              onClick={() => setActiveMetricTab('motorik')}
              className={`px-3 py-1 rounded-lg font-semibold text-xs transition-colors cursor-pointer ${
                activeMetricTab === 'motorik'
                  ? 'bg-white text-amber-700 shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Motorik
            </button>
            <button
              type="button"
              onClick={() => setActiveMetricTab('gejala')}
              className={`px-3 py-1 rounded-lg font-semibold text-xs transition-colors cursor-pointer ${
                activeMetricTab === 'gejala'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Gejala (+/-)
            </button>
          </div>
        </div>

        {/* Content 1: TTV Chart (Tekanan Darah & HR) */}
        {activeMetricTab === 'ttv' && (
          <div className="space-y-4">
            {ttvPoints.length >= 2 ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <span className="font-semibold text-ink">Grafik Tekanan Darah (Sistolik & Diastolik)</span>
                  <div className="flex items-center gap-3">
                    <span className="flex items-center gap-1 text-xs">
                      <span className="size-2 rounded-full bg-primary" /> Sistolik
                    </span>
                    <span className="flex items-center gap-1 text-xs">
                      <span className="size-2 rounded-full bg-sky-400" /> Diastolik
                    </span>
                    <span className="flex items-center gap-1 text-xs text-slate-400">
                      <span className="w-3 border-t border-dashed border-rose-400" /> Target &lt;140/90
                    </span>
                  </div>
                </div>

                {/* Inline SVG Chart */}
                <div className="relative w-full h-48 bg-slate-50/70 rounded-2xl p-4 border border-slate-100 overflow-hidden">
                  <svg className="w-full h-full overflow-visible" viewBox="0 0 500 140" preserveAspectRatio="none">
                    {/* Grid lines */}
                    <line x1="0" y1="20" x2="500" y2="20" stroke="#e2e8f0" strokeDasharray="3 3" />
                    <line x1="0" y1="55" x2="500" y2="55" stroke="#fca5a5" strokeDasharray="4 4" strokeWidth="1" />
                    <line x1="0" y1="90" x2="500" y2="90" stroke="#e2e8f0" strokeDasharray="3 3" />
                    <line x1="0" y1="125" x2="500" y2="125" stroke="#cbd5e1" strokeWidth="1" />

                    {/* Left Axis Labels */}
                    <text x="5" y="24" fontSize="9" fill="#94a3b8" fontFamily="monospace">180</text>
                    <text x="5" y="58" fontSize="9" fill="#f87171" fontFamily="monospace">140</text>
                    <text x="5" y="93" fontSize="9" fill="#94a3b8" fontFamily="monospace">90</text>
                    <text x="5" y="128" fontSize="9" fill="#94a3b8" fontFamily="monospace">60</text>

                    {/* Target line label */}
                    <text x="440" y="52" fontSize="8" fill="#f87171" fontWeight="bold">HT: 140</text>

                    {/* Compute points for Sistolik & Diastolik */}
                    {(() => {
                      const count = ttvPoints.length
                      const step = count > 1 ? 440 / (count - 1) : 440
                      const minVal = 50
                      const maxVal = 200
                      const range = maxVal - minVal

                      const getY = (val?: number) => {
                        if (!val) return 125
                        const clamped = Math.max(minVal, Math.min(maxVal, val))
                        return 130 - ((clamped - minVal) / range) * 115
                      }

                      const sysCoords = ttvPoints.map((p, i) => ({
                        x: 40 + i * step,
                        y: getY(p.metrics.ttv?.td_systolic),
                        val: p.metrics.ttv?.td_systolic,
                        date: p.date,
                      }))

                      const diaCoords = ttvPoints.map((p, i) => ({
                        x: 40 + i * step,
                        y: getY(p.metrics.ttv?.td_diastolic),
                        val: p.metrics.ttv?.td_diastolic,
                        date: p.date,
                      }))

                      const sysPath = sysCoords.reduce(
                        (acc, pt, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${pt.x},${pt.y}`,
                        ''
                      )
                      const diaPath = diaCoords.reduce(
                        (acc, pt, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${pt.x},${pt.y}`,
                        ''
                      )

                      return (
                        <>
                          {/* Lines */}
                          <path d={diaPath} fill="none" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" />
                          <path d={sysPath} fill="none" stroke="#105891" strokeWidth="3" strokeLinecap="round" />

                          {/* Data points */}
                          {sysCoords.map((pt, i) => (
                            <g key={`sys-${i}`}>
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r="4"
                                fill="#105891"
                                stroke="#ffffff"
                                strokeWidth="2"
                              />
                              <text
                                x={pt.x}
                                y={pt.y - 8}
                                textAnchor="middle"
                                fontSize="9"
                                fontWeight="bold"
                                fill="#105891"
                              >
                                {pt.val}
                              </text>
                            </g>
                          ))}

                          {diaCoords.map((pt, i) => (
                            <g key={`dia-${i}`}>
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r="3.5"
                                fill="#38bdf8"
                                stroke="#ffffff"
                                strokeWidth="2"
                              />
                              <text
                                x={pt.x}
                                y={pt.y + 12}
                                textAnchor="middle"
                                fontSize="8"
                                fontWeight="bold"
                                fill="#0284c7"
                              >
                                {pt.val}
                              </text>
                            </g>
                          ))}

                          {/* Bottom Date labels */}
                          {sysCoords.map((pt, i) => (
                            <text
                              key={`lbl-${i}`}
                              x={pt.x}
                              y="138"
                              textAnchor="middle"
                              fontSize="8"
                              fill="#64748b"
                            >
                              {formatDate(pt.date).slice(0, 5)}
                            </text>
                          ))}
                        </>
                      )
                    })()}
                  </svg>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-slate-50 p-4 text-center text-xs text-ink-muted border border-slate-100 space-y-1">
                <Info size={18} className="mx-auto text-primary" />
                <p className="font-semibold text-ink">Grafik membutuhkan minimal 2 catatan visite</p>
                <p className="text-xs">
                  Catat visite hari ini atau impor foto CPPT untuk melihat garis grafik fluktuasi tensi.
                </p>
              </div>
            )}

            {/* Riwayat TTV Tabel Ringkas */}
            <div className="overflow-x-auto rounded-2xl border border-slate-100">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50/80 text-xs font-semibold text-ink-muted border-b border-slate-100">
                  <tr>
                    <th className="py-2 px-3">Tanggal</th>
                    <th className="py-2 px-3">Tensi (TD)</th>
                    <th className="py-2 px-3">Nadi (HR)</th>
                    <th className="py-2 px-3">Nafas (RR)</th>
                    <th className="py-2 px-3">SpO2</th>
                    <th className="py-2 px-3">Suhu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ttvPoints.toReversed().map((p, idx) => {
                    const t = p.metrics.ttv
                    return (
                      <tr key={idx} className="hover:bg-slate-50/50">
                        <td className="py-2 px-3 font-semibold text-ink">
                          {formatDate(p.date)}
                        </td>
                        <td className="py-2 px-3 font-mono font-bold text-primary">
                          {t?.td_raw || (t?.td_systolic ? `${t.td_systolic}/${t.td_diastolic}` : '—')}
                        </td>
                        <td className="py-2 px-3">
                          {t?.hr ? `${t.hr} x/m` : '—'}
                        </td>
                        <td className="py-2 px-3">
                          {t?.rr ? `${t.rr} x/m` : '—'}
                        </td>
                        <td className="py-2 px-3">
                          {t?.spo2 ? (
                            <span className={`font-semibold ${t.spo2 < 95 ? 'text-rose-600' : 'text-emerald-600'}`}>
                              {t.spo2}%
                            </span>
                          ) : '—'}
                        </td>
                        <td className="py-2 px-3">
                          {t?.suhu ? `${t.suhu} °C` : '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Content 2: GCS Progression */}
        {activeMetricTab === 'gcs' && (
          <div className="space-y-4">
            {gcsPoints.length >= 2 ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <span className="font-semibold text-ink">Trajektori Skor GCS (Glasgow Coma Scale)</span>
                  <span className="text-xs text-slate-400 tabular-nums">Target Normal: 15 (E4V5M6)</span>
                </div>

                <div className="relative w-full h-44 bg-primary/5 rounded-2xl p-4 border border-primary/15 overflow-hidden">
                  <svg className="w-full h-full overflow-visible" viewBox="0 0 500 130" preserveAspectRatio="none">
                    {/* Horizontal reference bands */}
                    <line x1="0" y1="20" x2="500" y2="20" stroke="#cbd5e1" strokeDasharray="3 3" />
                    <line x1="0" y1="65" x2="500" y2="65" stroke="#cbd5e1" strokeDasharray="3 3" />
                    <line x1="0" y1="110" x2="500" y2="110" stroke="#cbd5e1" strokeDasharray="3 3" />

                    <text x="5" y="24" fontSize="9" fill="#64748b" fontFamily="monospace">15</text>
                    <text x="5" y="69" fontSize="9" fill="#64748b" fontFamily="monospace">9</text>
                    <text x="5" y="114" fontSize="9" fill="#64748b" fontFamily="monospace">3</text>

                    {(() => {
                      const count = gcsPoints.length
                      const step = count > 1 ? 440 / (count - 1) : 440
                      const minVal = 3
                      const maxVal = 15
                      const range = maxVal - minVal

                      const getY = (val = 15) => {
                        const clamped = Math.max(minVal, Math.min(maxVal, val))
                        return 115 - ((clamped - minVal) / range) * 95
                      }

                      const pts = gcsPoints.map((p, i) => ({
                        x: 40 + i * step,
                        y: getY(p.metrics.gcs?.total),
                        val: p.metrics.gcs?.total || 15,
                        raw: p.metrics.gcs?.raw || '',
                        date: p.date,
                      }))

                      const pathStr = pts.reduce(
                        (acc, pt, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${pt.x},${pt.y}`,
                        ''
                      )

                      return (
                        <>
                          <path d={pathStr} fill="none" stroke="#7c3aed" strokeWidth="3" strokeLinecap="round" />

                          {pts.map((pt, i) => (
                            <g key={`gcs-${i}`}>
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r="4.5"
                                fill="#7c3aed"
                                stroke="#ffffff"
                                strokeWidth="2"
                              />
                              <text
                                x={pt.x}
                                y={pt.y - 8}
                                textAnchor="middle"
                                fontSize="10"
                                fontWeight="bold"
                                fill="#6d28d9"
                              >
                                {pt.val}
                              </text>
                              <text
                                x={pt.x}
                                y="126"
                                textAnchor="middle"
                                fontSize="8"
                                fill="#64748b"
                              >
                                {formatDate(pt.date).slice(0, 5)}
                              </text>
                            </g>
                          ))}
                        </>
                      )
                    })()}
                  </svg>
                </div>
              </div>
            ) : null}

            {/* Riwayat Detail GCS */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-ink">Riwayat Pemeriksaan Kesadaran Harian</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {gcsPoints.toReversed().map((p, idx) => {
                  const g = p.metrics.gcs
                  return (
                    <div key={idx} className="flex items-center justify-between p-3 rounded-2xl border border-slate-100 bg-white/70">
                      <div>
                        <p className="text-xs font-bold text-ink">{formatDate(p.date)}</p>
                        <p className="text-xs text-ink-muted tabular-nums">
                          {g?.e ? `E${g.e} V${g.v} M${g.m}` : g?.raw || 'Kesadaran compos mentis'}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className={`px-2.5 py-1 rounded-xl text-xs font-bold ${
                          (g?.total || 15) >= 14
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : (g?.total || 15) >= 9
                            ? 'bg-amber-50 text-amber-700 border border-amber-200'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}>
                          GCS {g?.total || 15}
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        {/* Content 3: Matriks Progresi Motorik */}
        {activeMetricTab === 'motorik' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-ink">Matriks Evaluasi Kekuatan Otot (4 Ekstremitas)</span>
              <span className="text-xs text-ink-muted">Skala 0 s/d 5 (Plegia &rarr; Normal)</span>
            </div>

            {motorikPoints.length > 0 ? (
              <div className="space-y-2.5">
                {motorikPoints.toReversed().map((p, idx) => {
                  const m = p.metrics.motorik
                  return (
                    <div key={idx} className="rounded-2xl border border-slate-100 bg-surface/40 p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-ink">{formatDate(p.date)}</span>
                        <span className="text-xs font-mono font-bold text-primary px-2 py-0.5 rounded-lg bg-white border border-slate-200">
                          {m?.raw}
                        </span>
                      </div>

                      {/* 4 Quadrants Visual representation */}
                      <div className="grid grid-cols-2 gap-2 text-center text-xs tabular-nums">
                        <div className="p-2 rounded-xl bg-white border border-slate-100 space-y-0.5">
                          <p className="text-xs text-slate-400 font-semibold">Tangan Kanan (Sup Ka)</p>
                          <p className="text-sm font-semibold font-mono text-ink">
                            {m?.superior_kanan || '5'}
                          </p>
                        </div>
                        <div className="p-2 rounded-xl bg-white border border-slate-100 space-y-0.5">
                          <p className="text-xs text-slate-400 font-semibold">Tangan Kiri (Sup Ki)</p>
                          <p className="text-sm font-semibold font-mono text-ink">
                            {m?.superior_kiri || '5'}
                          </p>
                        </div>
                        <div className="p-2 rounded-xl bg-white border border-slate-100 space-y-0.5">
                          <p className="text-xs text-slate-400 font-semibold">Kaki Kanan (Inf Ka)</p>
                          <p className="text-sm font-semibold font-mono text-ink">
                            {m?.inferior_kanan || '5'}
                          </p>
                        </div>
                        <div className="p-2 rounded-xl bg-white border border-slate-100 space-y-0.5">
                          <p className="text-xs text-slate-400 font-semibold">Kaki Kiri (Inf Ki)</p>
                          <p className="text-sm font-semibold font-mono text-ink">
                            {m?.inferior_kiri || '5'}
                          </p>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="rounded-2xl bg-slate-50 p-4 text-center text-xs text-ink-muted border border-slate-100">
                Pemeriksaan fisik motorik belum tercatat pada catatan CPPT pasien.
              </div>
            )}
          </div>
        )}

        {/* Content 4: Matriks Evaluasi Keluhan & Gejala (+ / -) */}
        {activeMetricTab === 'gejala' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs flex-wrap gap-1.5">
              <span className="font-semibold text-ink">Matriks Evaluasi Keluhan Subjektif Pasien</span>
              <div className="flex items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1 font-semibold text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded">
                  (+) Ada
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                  (-) Nihil
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">
                  Membaik
                </span>
              </div>
            </div>

            {symptomList.length > 0 ? (
              <div className="overflow-x-auto rounded-2xl border border-slate-100">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50/80 text-xs font-semibold text-ink-muted border-b border-slate-100">
                    <tr>
                      <th className="py-2.5 px-3 whitespace-nowrap">Keluhan / Gejala</th>
                      {timelineData.map((tp, idx) => (
                        <th key={idx} className="py-2.5 px-2.5 text-center whitespace-nowrap tabular-nums">
                          {formatDate(tp.date).slice(0, 5)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {symptomList.map((symName, sIdx) => (
                      <tr key={sIdx} className="hover:bg-slate-50/50">
                        <td className="py-2.5 px-3 font-semibold text-ink whitespace-nowrap">
                          {symName}
                        </td>
                        {timelineData.map((tp, tIdx) => {
                          const item = tp.metrics.gejala?.find((g) => g.nama === symName)
                          if (!item) {
                            return (
                              <td key={tIdx} className="py-2 px-2 text-center text-slate-300 font-mono">
                                —
                              </td>
                            )
                          }
                          const isPos = item.status === '+'
                          const isMembaik = item.keterangan?.includes('Membaik')
                          return (
                            <td key={tIdx} className="py-2 px-2 text-center whitespace-nowrap">
                              <span className={`inline-block px-2 py-0.5 rounded-lg text-xs font-semibold ${
                                isMembaik
                                  ? 'bg-amber-100 text-amber-800'
                                  : isPos
                                  ? 'bg-rose-100 text-rose-700'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}>
                                {isMembaik ? 'Membaik' : isPos ? '(+) Ada' : '(-) Nihil'}
                              </span>
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="rounded-2xl bg-slate-50 p-4 text-center text-xs text-ink-muted border border-slate-100 space-y-1">
                <CheckCircle2 size={18} className="mx-auto text-emerald-500" />
                <p className="font-semibold text-ink">Belum ada evaluasi keluhan khusus (+/-)</p>
                <p className="text-xs">
                  Evaluasi keluhan visite (misal: "mual -", "pusing (+)", "lemah tangan kiri membaik") akan otomatis tercatat di sini.
                </p>
              </div>
            )}
          </div>
        )}

        {/* Content 5: Tabel Tren Lab & GDA */}
        {activeMetricTab === 'lab' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs flex-wrap gap-1.5">
              <span className="font-semibold text-ink">Tabel Tren Hasil Lab & GDA / GDS</span>
              <span className="text-ink-muted">Otomatis dari Penunjang & Lab bertanggal</span>
            </div>

            {labMatrix.params.length > 0 && labMatrix.dates.length > 0 ? (
              <div className="overflow-x-auto rounded-2xl border border-slate-100">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50/80 text-xs font-semibold text-ink-muted border-b border-slate-100">
                    <tr>
                      <th className="py-2.5 px-3 whitespace-nowrap">Parameter</th>
                      {labMatrix.dates.map((d) => (
                        <th key={d} className="py-2.5 px-2.5 text-center whitespace-nowrap tabular-nums">
                          {formatDate(d).slice(0, 5)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {labMatrix.params.map((param) => (
                      <tr key={param.key} className="hover:bg-slate-50/50">
                        <td className="py-2.5 px-3 font-semibold text-ink whitespace-nowrap">
                          {param.label} <span className="font-normal text-ink-muted">({param.unit})</span>
                        </td>
                        {labMatrix.dates.map((d) => {
                          const entry = labMatrix.lookup.get(`${d}__${param.key}`)
                          return (
                            <td key={d} className="py-2 px-2.5 text-center font-mono font-semibold text-ink whitespace-nowrap tabular-nums">
                              {entry ? entry.value : '—'}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="rounded-2xl bg-slate-50 p-4 text-center text-xs text-ink-muted border border-slate-100">
                Belum ada angka Lab/GDA yang tercatat. Tulis nilai seperti "GDA 180", "GD stick 150", atau "Lab (06/12/26): Hb 11.2, Leu 12400" di Penunjang.
              </div>
            )}
          </div>
        )}

        {/* Content 6: Tren Nyeri (VAS / NRS) & Target Penurunan >= 30% */}
        {activeMetricTab === 'nyeri' && (
          <div className="space-y-4">
            {nyeriPoints.length > 0 && baselineNyeri && latestNyeri ? (
              <>
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-2xl bg-slate-50 p-3 border border-slate-100">
                    <p className="text-xs text-ink-muted">Skor Awal</p>
                    <p className="text-base font-semibold text-ink tabular-nums">
                      {baselineNyeri.metode} {baselineNyeri.skala}/10
                    </p>
                  </div>
                  <div className="rounded-2xl bg-slate-50 p-3 border border-slate-100">
                    <p className="text-xs text-ink-muted">Skor Terbaru</p>
                    <p className="text-base font-semibold text-ink tabular-nums">
                      {latestNyeri.metode} {latestNyeri.skala}/10
                    </p>
                  </div>
                  <div className="rounded-2xl bg-slate-50 p-3 border border-slate-100">
                    <p className="text-xs text-ink-muted">Penurunan</p>
                    <p className={`text-base font-semibold tabular-nums ${
                      painReductionPct !== null && (painReductionPct >= 30 || latestNyeri.skala === 0)
                        ? 'text-emerald-700'
                        : 'text-amber-700'
                    }`}>
                      {painReductionPct !== null ? `${painReductionPct}%` : '—'}
                    </p>
                    <p className="text-xs text-ink-muted">
                      {painReductionPct !== null && (painReductionPct >= 30 || latestNyeri.skala === 0)
                        ? 'Target ≥30% tercapai'
                        : 'Target minimal ≥30%'}
                    </p>
                  </div>
                </div>

                {nyeriPoints.length >= 2 && (
                  <div className="relative w-full h-40 bg-slate-50/70 rounded-2xl p-4 border border-slate-100 overflow-hidden">
                    <svg className="w-full h-full overflow-visible" viewBox="0 0 500 120" preserveAspectRatio="none">
                      <line x1="0" y1="15" x2="500" y2="15" stroke="#e2e8f0" strokeDasharray="3 3" />
                      <line x1="0" y1="60" x2="500" y2="60" stroke="#e2e8f0" strokeDasharray="3 3" />
                      <line x1="0" y1="105" x2="500" y2="105" stroke="#cbd5e1" strokeWidth="1" />
                      {(() => {
                        const targetSkala = Math.max(0, baselineNyeri.skala * 0.7)
                        const getY = (v: number) => 105 - (Math.max(0, Math.min(10, v)) / 10) * 90
                        const targetY = getY(targetSkala)
                        const step = 440 / (nyeriPoints.length - 1)
                        const coords = nyeriPoints.map((p, i) => ({
                          x: 40 + i * step,
                          y: getY(p.metrics.nyeri?.skala ?? 0),
                          val: p.metrics.nyeri?.skala ?? 0,
                        }))
                        const pathD = coords.reduce((acc, pt, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${pt.x},${pt.y}`, '')
                        return (
                          <>
                            <line x1="0" y1={targetY} x2="500" y2={targetY} stroke="#10b981" strokeDasharray="4 4" strokeWidth="1.2" />
                            <text x="5" y={Math.max(10, targetY - 4)} fontSize="9" fill="#059669" fontFamily="monospace">
                              Target -30% ({targetSkala.toFixed(1)})
                            </text>
                            <path d={pathD} fill="none" stroke="#e11d48" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                            {coords.map((pt, idx) => (
                              <g key={idx}>
                                <circle cx={pt.x} cy={pt.y} r="4" fill="#e11d48" />
                                <text x={pt.x} y={Math.max(10, pt.y - 8)} textAnchor="middle" fontSize="10" fontWeight="bold" fill="#881337">
                                  {pt.val}
                                </text>
                              </g>
                            ))}
                          </>
                        )
                      })()}
                    </svg>
                  </div>
                )}

                <div className="overflow-x-auto rounded-2xl border border-slate-100">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50/80 text-xs font-semibold text-ink-muted border-b border-slate-100">
                      <tr>
                        <th className="py-2 px-3">Tanggal</th>
                        <th className="py-2 px-3">Metode</th>
                        <th className="py-2 px-3 text-right">Skor</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {nyeriPoints.map((p, idx) => (
                        <tr key={idx}>
                          <td className="py-2 px-3 tabular-nums">{formatDate(p.date)}</td>
                          <td className="py-2 px-3">{p.metrics.nyeri?.metode}</td>
                          <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums">
                            {p.metrics.nyeri?.skala}/10
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <div className="rounded-2xl bg-slate-50 p-4 text-center text-xs text-ink-muted border border-slate-100">
                Belum ada skor nyeri (VAS / NRS) yang tercatat di Subjektif (S). Contoh: "VAS 7/10" atau "NRS 5".
              </div>
            )}
          </div>
        )}
        {/* Content 7: Peta Anatomi Kronologis (MRS -> Terbaru/KRS) */}
        {activeMetricTab === 'anatomi' && (
          <div className="space-y-3">
            {sortedNotes.length > 0 && activeAnatomyNote ? (
              <>
                {/* Slider Tanggal MRS -> Terbaru/KRS */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-ink">Linimasa Pemfis:</span>
                      <span className="px-2 py-0.5 rounded-lg bg-primary/10 text-primary text-xs font-semibold tabular-nums">
                        {formatDate(activeAnatomyNote.tanggal)}
                        {effectiveAnatomyIdx === 0
                          ? ' (Awal / MRS)'
                          : effectiveAnatomyIdx === sortedNotes.length - 1
                          ? ' (Terbaru)'
                          : ''}
                      </span>
                    </div>

                    {sortedNotes.length > 1 && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={effectiveAnatomyIdx <= 0}
                          onClick={() => setAnatomyIdx(Math.max(0, effectiveAnatomyIdx - 1))}
                          aria-label="Hari sebelumnya"
                          className="size-8 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-600 hover:text-primary disabled:opacity-40 cursor-pointer"
                        >
                          <ChevronLeft size={15} />
                        </button>
                        <span className="text-xs font-semibold text-slate-600 tabular-nums px-1.5">
                          {effectiveAnatomyIdx + 1} / {sortedNotes.length}
                        </span>
                        <button
                          type="button"
                          disabled={effectiveAnatomyIdx >= sortedNotes.length - 1}
                          onClick={() => setAnatomyIdx(Math.min(sortedNotes.length - 1, effectiveAnatomyIdx + 1))}
                          aria-label="Hari berikutnya"
                          className="size-8 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-600 hover:text-primary disabled:opacity-40 cursor-pointer"
                        >
                          <ChevronRight size={15} />
                        </button>
                      </div>
                    )}
                  </div>

                  {sortedNotes.length > 1 && (
                    <input
                      type="range"
                      min={0}
                      max={sortedNotes.length - 1}
                      value={effectiveAnatomyIdx}
                      onChange={(e) => setAnatomyIdx(parseInt(e.target.value, 10))}
                      aria-label="Geser tanggal riwayat pemfis"
                      className="w-full accent-primary cursor-pointer"
                    />
                  )}

                  {prevAnatomyNote && (
                    <div className="flex flex-wrap gap-1.5 text-xs pt-0.5">
                      {ANATOMY_REGIONS.filter((r) => regionDeltas[r.id] === 'improved').map((r) => (
                        <span key={r.id} className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                          Membaik: {r.shortLabel}
                        </span>
                      ))}
                      {ANATOMY_REGIONS.filter((r) => regionDeltas[r.id] === 'worsened').map((r) => (
                        <span key={r.id} className="px-2 py-0.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-semibold">
                          Perburukan: {r.shortLabel}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <ClinicalAnatomyMap
                  state={activePemfisState}
                  gender={inferredGender}
                  historyEntries={anatomyHistoryEntries}
                  regionDeltas={regionDeltas}
                  activeDateLabel={formatDate(activeAnatomyNote.tanggal)}
                />
              </>
            ) : (
              <div className="rounded-2xl bg-slate-50 p-4 text-center text-xs text-ink-muted border border-slate-100">
                Belum ada catatan pemeriksaan fisik di buku log pasien.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
