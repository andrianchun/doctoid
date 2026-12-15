import React, { useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowLeft, Check, Pencil, Trash2, X } from 'lucide-react'
import { EBI_MALE, EBI_FEMALE } from '../assets/anatomy/ebiAnatomogram'
import { BODY_BACK_MALE, BODY_BACK_FEMALE } from '../assets/anatomy/bodyOutlineBack'
import {
  type PemfisState,
  type LokalisMarker,
  type CranialNerveEntry,
  type CranialNerveId,
  type PulmoZoneId,
  type ProvokasiPunggungId,
  type SpecialNeuroTestEntry,
  type SpecialNeuroTestName,
  type ClinicalScoreEntry,
  type ClinicalScoreKey,
  CLINICAL_SCORE_CATALOG,
  parsePemfisFromText,
} from '../utils/pemfisParser'
import {
  ANATOMY_REGIONS,
  type AnatomyRegionId,
  type RegionTrendDelta,
  evaluateAnatomyRegions,
  extractOverviewSummary,
  mapMarkerToRegion,
} from '../utils/anatomyRegions'
import { formatDate } from '../utils/dateFormat'
import CustomSelect, { type SelectOption } from './CustomSelect'

export interface AnatomyHistoryEntry {
  date: string
  O_pemfis: string
}

interface ClinicalAnatomyMapProps {
  state: PemfisState
  gender?: 'L' | 'P'
  editable?: boolean
  onUpdateState?: (updater: (prev: PemfisState) => PemfisState) => void
  historyEntries?: AnatomyHistoryEntry[]
  regionDeltas?: Record<AnatomyRegionId, RegionTrendDelta>
  activeDateLabel?: string
}

export const ClinicalAnatomyMap: React.FC<ClinicalAnatomyMapProps> = ({
  state,
  gender = 'L',
  editable = false,
  onUpdateState,
  historyEntries,
  regionDeltas,
}) => {
  const [view, setView] = useState<'anterior' | 'posterior'>('anterior')
  const [selectedRegion, setSelectedRegion] = useState<AnatomyRegionId | null>(null)
  const [pinMode, setPinMode] = useState(false)
  const [activePinId, setActivePinId] = useState<string | null>(null)
  const [editingGcs, setEditingGcs] = useState(false)
  const gcsSnapshotRef = useRef<{ gcs_e: number; gcs_v: number | string; gcs_m: number } | null>(null)
  const [editingTtv, setEditingTtv] = useState(false)
  const ttvSnapshotRef = useRef<Partial<PemfisState> | null>(null)
  const [editingScores, setEditingScores] = useState(false)
  const scoresSnapshotRef = useRef<ClinicalScoreEntry[] | null>(null)

  const evals = useMemo(() => evaluateAnatomyRegions(state), [state])
  const overview = useMemo(() => extractOverviewSummary(state), [state])

  const ebiAsset = gender === 'P' ? EBI_FEMALE : EBI_MALE
  const backAsset = gender === 'P' ? BODY_BACK_FEMALE : BODY_BACK_MALE

  const selectedMeta = selectedRegion
    ? ANATOMY_REGIONS.find((r) => r.id === selectedRegion) || null
    : null
  const selectedEval = selectedRegion ? evals[selectedRegion] : null

  // Hitung transformasi zoom GPU-composited ke regio terpilih
  const zoomStyle = useMemo<React.CSSProperties>(() => {
    if (!selectedMeta) {
      return {
        transform: 'translate3d(0%, 0%, 0) scale(1)',
        transformOrigin: '50% 50%',
      }
    }
    const targetX = view === 'posterior' && selectedMeta.backXPct !== undefined ? selectedMeta.backXPct : selectedMeta.xPct
    const targetY = view === 'posterior' && selectedMeta.backYPct !== undefined ? selectedMeta.backYPct : selectedMeta.yPct
    const s = selectedMeta.zoomScale
    const maxOffset = ((s - 1) / (2 * s)) * 100
    const rawTx = 50 - targetX
    const rawTy = 50 - targetY
    const tx = Math.max(-maxOffset, Math.min(maxOffset, rawTx))
    const ty = Math.max(-maxOffset, Math.min(maxOffset, rawTy))
    return {
      transform: `scale(${s}) translate3d(${tx}%, ${ty}%, 0)`,
      transformOrigin: '50% 50%',
    }
  }, [selectedMeta, view])

  // Riwayat kronologis regio terpilih untuk mode Buku Log Pasien
  const selectedRegionHistory = useMemo(() => {
    if (!selectedRegion || !historyEntries || historyEntries.length === 0) return []
    return historyEntries.map((entry) => {
      const parsed = parsePemfisFromText(entry.O_pemfis)
      const ev = evaluateAnatomyRegions(parsed)[selectedRegion]
      return {
        date: entry.date,
        abnormal: ev.abnormal,
        summary:
          ev.positiveFindings.length > 0
            ? ev.positiveFindings.join(' · ')
            : ev.items
                .slice(0, 2)
                .map((i) => `${i.label}: ${i.value}`)
                .join(' · ') || 'Dalam batas normal',
      }
    })
  }, [selectedRegion, historyEntries])

  // Bangun CSS pewarnaan dinamis organ UBERON di dalam EBI Anatomogram
  const organCss = useMemo(() => {
    const rules: string[] = []
    // Default outline tubuh: abu-abu klinis halus
    rules.push(`
      .ebi-body-wrap #LAYER_OUTLINE path,
      .ebi-body-wrap #LAYER_OUTLINE polygon,
      .ebi-body-wrap #LAYER_OUTLINE rect {
        fill: #F1F5F9 !important;
        stroke: #94A3B8 !important;
        stroke-width: 0.6px !important;
      }
    `)

    const colorOrgan = (id: string, isAbnormal: boolean, isSelected: boolean) => {
      const fill = isAbnormal
        ? 'rgba(225, 29, 72, 0.42)'
        : isSelected
        ? 'rgba(37, 99, 235, 0.32)'
        : 'rgba(59, 130, 246, 0.16)'
      const stroke = isAbnormal ? '#E11D48' : isSelected ? '#1D4ED8' : '#64748B'
      return `
        .ebi-body-wrap #${id},
        .ebi-body-wrap #${id} path,
        .ebi-body-wrap #${id} polygon,
        .ebi-body-wrap #${id} ellipse {
          fill: ${fill} !important;
          stroke: ${stroke} !important;
          stroke-width: ${isAbnormal || isSelected ? '0.9px' : '0.5px'} !important;
          transition: fill 200ms ease, stroke 200ms ease;
        }
      `
    }

    for (const r of ANATOMY_REGIONS) {
      if (!r.organIds?.length) continue
      const isAbn = evals[r.id].abnormal
      const isSel = selectedRegion === r.id
      for (const oid of r.organIds) {
        rules.push(colorOrgan(oid, isAbn, isSel))
      }
    }
    return rules.join('\n')
  }, [evals, selectedRegion])

  const handleCanvasClick = (figView: 'anterior' | 'posterior', e: React.MouseEvent<HTMLDivElement>) => {
    if (!pinMode || !editable || !onUpdateState) return
    const rect = e.currentTarget.getBoundingClientRect()
    const xPct = Math.max(5, Math.min(95, Math.round(((e.clientX - rect.left) / rect.width) * 100)))
    const yPct = Math.max(4, Math.min(96, Math.round(((e.clientY - rect.top) / rect.height) * 100)))
    const isLeftOnScreenDextra = figView === 'anterior'
    const isDextraSide = isLeftOnScreenDextra ? xPct < 50 : xPct >= 50

    let region = 'Badan'
    if (yPct < 15) region = 'Kepala / Wajah'
    else if (yPct < 21) region = 'Leher'
    else if (yPct < 36 && xPct >= 34 && xPct <= 66) region = figView === 'anterior' ? 'Thorax' : 'Punggung Atas'
    else if (yPct < 44 && xPct >= 34 && xPct <= 66) region = figView === 'anterior' ? 'Abdomen' : 'Punggung Bawah'
    else if (yPct < 54 && xPct >= 34 && xPct <= 66) region = figView === 'anterior' ? 'Abdomen Bawah' : 'Gluteal'
    else if (yPct < 55 && (xPct < 34 || xPct > 66)) region = isDextraSide ? 'Ekstremitas Superior Dextra' : 'Ekstremitas Superior Sinistra'
    else if (yPct >= 55) region = isDextraSide ? 'Ekstremitas Inferior Dextra' : 'Ekstremitas Inferior Sinistra'

    const newMarker: LokalisMarker = {
      id: crypto.randomUUID(),
      view: figView,
      x: xPct,
      y: yPct,
      region,
      jenis: 'luka',
      catatan: '',
    }
    onUpdateState((prev) => ({
      ...prev,
      markers: [...prev.markers, newMarker],
    }))
    setPinMode(false)
    setView(figView)
    setSelectedRegion(mapMarkerToRegion(newMarker))
  }

  const renderOrganLayersHtml = () => {
    const keys = ['UBERON_0000955', 'UBERON_0002048', 'UBERON_0000948', 'UBERON_0002107', 'UBERON_0000945', 'UBERON_0001155', 'UBERON_0002108']
    return keys.map((k) => ebiAsset.organs[k] || '').join('\n')
  }

  const getBackFragmentTone = (group: string, side: 'left' | 'right' | null) => {
    for (const r of ANATOMY_REGIONS) {
      if (!r.backGroups) continue
      const match = r.backGroups.some((bg) => bg.group === group && (!bg.side || bg.side === side))
      if (match) {
        const ev = evals[r.id]
        const isSel = selectedRegion === r.id
        if (ev.abnormal) return { fill: 'rgba(225, 29, 72, 0.38)', stroke: '#E11D48' }
        if (isSel) return { fill: 'rgba(37, 99, 235, 0.25)', stroke: '#1D4ED8' }
      }
    }
    return null
  }

  const renderFigure = (figView: 'anterior' | 'posterior', isZoomed: boolean) => {
    const figRegions = ANATOMY_REGIONS.filter((r) => r.view === 'both' || r.view === figView)
    return (
      <div
        className={`relative w-full ${
          isZoomed ? 'h-[240px] md:h-[360px]' : 'h-[250px] md:h-[320px]'
        } rounded-xl bg-slate-50/60 overflow-hidden select-none transition-[height] duration-200 ${
          pinMode ? 'ring-2 ring-rose-400/50' : ''
        }`}
      >
        {!isZoomed && (
          <span className="absolute top-1.5 left-2 z-10 text-xs font-bold text-slate-400 pointer-events-none">
            {figView === 'anterior' ? 'Ant' : 'Pos'}
          </span>
        )}
        {/* Wrapper yang di-zoom: rasio aspek dikunci ke siluet tubuh agar pin tidak melayang */}
        <div
          onClick={(e) => handleCanvasClick(figView, e)}
          className={`relative h-full aspect-[106/195] max-w-full mx-auto transition-transform duration-300 ease-out ${
            pinMode ? 'cursor-crosshair' : ''
          }`}
          style={isZoomed ? zoomStyle : undefined}
        >
          {figView === 'anterior' ? (
            <>
              <style>{organCss}</style>
              <svg
                viewBox={ebiAsset.viewBox}
                className="ebi-body-wrap w-full h-full"
                preserveAspectRatio="xMidYMid meet"
                dangerouslySetInnerHTML={{
                  __html: `${ebiAsset.outline}\n${renderOrganLayersHtml()}`,
                }}
              />
            </>
          ) : (
            <svg
              viewBox={backAsset.viewBox}
              className="w-full h-full"
              preserveAspectRatio="xMidYMid meet"
            >
              <path d={backAsset.outlineD} fill="#F1F5F9" stroke="#94A3B8" strokeWidth="4" />
              {backAsset.fragments
                .filter((f) => f.group === 'hair')
                .map((frag) => (
                  <path
                    key={frag.slug}
                    d={frag.d}
                    fill="#E2E8F0"
                    stroke="#94A3B8"
                    strokeWidth="3.5"
                  />
                ))}
              {backAsset.fragments.map((frag) => {
                const tone = getBackFragmentTone(frag.group, frag.side)
                if (!tone) return null
                return (
                  <path
                    key={frag.slug}
                    d={frag.d}
                    fill={tone.fill}
                    stroke={tone.stroke}
                    strokeWidth="2.5"
                  />
                )
              })}
            </svg>
          )}

          {/* Pin Marker Lokalis bernomor */}
          {state.markers
            .filter((m) => m.view === figView)
            .map((m) => {
              const pinNum = state.markers.findIndex((x) => x.id === m.id) + 1
              const isActivePin = activePinId === m.id
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setActivePinId(m.id)
                    if (!pinMode) {
                      setView(figView)
                      setSelectedRegion(mapMarkerToRegion(m))
                    }
                  }}
                  style={{
                    left: `${m.x}%`,
                    top: `${m.y}%`,
                    transform: `translate(-50%, -50%) scale(${isZoomed && selectedMeta ? 1 / selectedMeta.zoomScale : 1})`,
                  }}
                  title={`#${pinNum} ${m.jenis}: ${m.catatan || m.region}`}
                  className={`absolute size-6 rounded-full bg-rose-600 text-white text-xs font-bold leading-none flex items-center justify-center cursor-pointer z-20 shadow-xs transition-[background-color,transform,opacity] ${
                    isActivePin ? 'ring-3 ring-amber-400 scale-115' : 'ring-2 ring-white/90'
                  }`}
                >
                  {pinNum}
                </button>
              )
            })}

          {/* Hotspot Interaktif per Regio */}
          {!pinMode &&
            figRegions.map((r) => {
              const ev = evals[r.id]
              const isSelected = selectedRegion === r.id
              const hx = figView === 'posterior' && r.backXPct !== undefined ? r.backXPct : r.xPct
              const hy = figView === 'posterior' && r.backYPct !== undefined ? r.backYPct : r.yPct
              const delta = regionDeltas?.[r.id]
              const invScale = isZoomed && selectedMeta ? 1 / selectedMeta.zoomScale : 1

              return (
                <button
                  key={`${figView}-${r.id}`}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    if (isSelected) {
                      setSelectedRegion(null)
                    } else {
                      setView(figView)
                      setSelectedRegion(r.id)
                    }
                  }}
                  style={{
                    left: `${hx}%`,
                    top: `${hy}%`,
                    transform: `translate(-50%, -50%) scale(${invScale})`,
                  }}
                  title={`${r.shortLabel}${ev.abnormal ? ' — Ada temuan abnormal' : ' — Normal'}`}
                  aria-label={`Pilih regio ${r.label} (${figView})`}
                  className={`absolute z-10 flex items-center justify-center rounded-full transition-colors cursor-pointer ${
                    isSelected
                      ? 'size-5 bg-primary text-white ring-4 ring-primary/25'
                      : ev.abnormal
                      ? 'size-3.5 bg-rose-600 text-white ring-3 ring-rose-500/25'
                      : delta === 'improved'
                      ? 'size-3 bg-emerald-500 text-white ring-2 ring-emerald-400/30'
                      : 'size-2.5 bg-white border-2 border-slate-400 hover:border-primary'
                  }`}
                >
                  <span className="sr-only">{r.shortLabel}</span>
                </button>
              )
            })}
        </div>
      </div>
    )
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-3 shadow-2xs">
      {/* Header Peta Anatomi (1 baris ringkas) */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {selectedRegion && (
            <button
              type="button"
              onClick={() => setSelectedRegion(null)}
              aria-label="Kembali ke seluruh tubuh"
              title="Kembali ke seluruh tubuh"
              className="size-8 shrink-0 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center transition-colors cursor-pointer"
            >
              <ArrowLeft size={15} />
            </button>
          )}
          {pinMode && (
            <span className="text-xs font-semibold text-rose-600 truncate">
              Ketuk area status lokalis
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0 ml-auto">
          {editable && (
            <button
              type="button"
              onClick={() => {
                setSelectedRegion(null)
                setPinMode((p) => !p)
              }}
              aria-label={pinMode ? 'Batal status lokalis' : 'Tambah status lokalis'}
              title={pinMode ? 'Batal' : 'Tambah Status Lokalis'}
              className={`rounded-xl text-xs font-semibold border transition-colors cursor-pointer flex items-center justify-center ${
                pinMode
                  ? 'size-7 bg-rose-600 text-white border-rose-600'
                  : 'px-2.5 py-1 bg-white text-slate-700 border-slate-200 hover:border-slate-300'
              }`}
            >
              {pinMode ? <X size={14} /> : '+ Status Lokalis'}
            </button>
          )}
        </div>
      </div>

      {/* Grid responsif: mobile/form sempit menumpuk vertikal agar lega; layar lebar lg+ berdampingan */}
      <div className={`grid grid-cols-1 ${selectedRegion ? 'lg:grid-cols-[220px_1fr]' : 'lg:grid-cols-[290px_1fr]'} gap-3 items-start`}>
        {/* Kolom Kiri: Judul Regio (bila ter-zoom) + Kanvas Tubuh Manusia (Ant & Pos sejajar saat overview) */}
        <div className={`w-full ${selectedRegion ? 'max-w-[240px]' : 'max-w-[320px]'} mx-auto space-y-1.5`}>
          {selectedMeta && selectedEval && (
            <div className="text-center">
              <p
                className={`text-xs font-bold leading-snug inline-block px-2.5 py-0.5 rounded-full border ${
                  selectedEval.abnormal
                    ? 'text-rose-700 bg-rose-50 border-rose-200'
                    : 'text-primary bg-blue-50 border-blue-200'
                }`}
              >
                {selectedMeta.label}
              </p>
            </div>
          )}
          {selectedMeta ? (
            renderFigure(view, true)
          ) : (
            <div className="grid grid-cols-2 gap-1.5">
              {renderFigure('anterior', false)}
              {renderFigure('posterior', false)}
            </div>
          )}
        </div>

        {/* Kolom Kanan: Overview (KU, TTV, Temuan Positif) ATAU Detail Regio Terzoom — Flat tanpa kotak bersarang */}
        <div className="min-w-0 divide-y divide-slate-100">
          {!selectedMeta || !selectedEval ? (
            <>
              {/* Baris 1: GCS dulu baru kesadaran (tanpa judul seksi) */}
              <div className="pb-2.5">
                {editingGcs && editable && onUpdateState ? (
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0 space-y-2 text-xs">
                      <p className="font-medium text-slate-700 tabular-nums">
                        <span className={overview.gcsNormal ? 'font-bold text-slate-900' : 'font-bold text-rose-600'}>
                          GCS {overview.gcsLabel}
                        </span>
                        {' · '}
                        <span>{overview.kuLabel}</span>
                      </p>
                      <div>
                        <span className="text-slate-500 block mb-1">Eye (1–4)</span>
                        <div className="grid grid-cols-4 gap-1.5">
                          {[1, 2, 3, 4].map((v) => (
                            <button
                              key={v}
                              type="button"
                              onClick={() => onUpdateState((p) => ({ ...p, gcs_e: v }))}
                              className={`min-h-[30px] rounded-lg font-bold cursor-pointer ${
                                state.gcs_e === v ? 'bg-primary text-white' : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {v}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-500 block mb-1">Verbal (1–5)</span>
                        <div className="grid grid-cols-5 gap-1.5">
                          {[1, 2, 3, 4, 5].map((v) => (
                            <button
                              key={v}
                              type="button"
                              onClick={() => onUpdateState((p) => ({ ...p, gcs_v: v }))}
                              className={`min-h-[30px] rounded-lg font-bold cursor-pointer ${
                                state.gcs_v === v ? 'bg-primary text-white' : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {v}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-500 block mb-1">Motorik (1–6)</span>
                        <div className="grid grid-cols-6 gap-1.5">
                          {[1, 2, 3, 4, 5, 6].map((v) => (
                            <button
                              key={v}
                              type="button"
                              onClick={() => onUpdateState((p) => ({ ...p, gcs_m: v }))}
                              className={`min-h-[30px] rounded-lg font-bold cursor-pointer ${
                                state.gcs_m === v ? 'bg-primary text-white' : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {v}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          gcsSnapshotRef.current = null
                          setEditingGcs(false)
                        }}
                        aria-label="Simpan GCS"
                        title="Simpan"
                        className="size-7 rounded-lg text-emerald-600 hover:bg-emerald-50 flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Check size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (gcsSnapshotRef.current) {
                            const snap = gcsSnapshotRef.current
                            onUpdateState((p) => ({ ...p, ...snap }))
                          }
                          gcsSnapshotRef.current = null
                          setEditingGcs(false)
                        }}
                        aria-label="Batal ubah GCS"
                        title="Batal"
                        className="size-7 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-slate-700 tabular-nums">
                      <span className={overview.gcsNormal ? 'font-bold text-slate-900' : 'font-bold text-rose-600'}>
                        GCS {overview.gcsLabel}
                      </span>
                      {' · '}
                      <span>{overview.kuLabel}</span>
                    </p>
                    {editable && onUpdateState && (
                      <button
                        type="button"
                        onClick={() => {
                          gcsSnapshotRef.current = {
                            gcs_e: state.gcs_e,
                            gcs_v: state.gcs_v,
                            gcs_m: state.gcs_m,
                          }
                          setEditingGcs(true)
                        }}
                        aria-label="Ubah GCS"
                        title="Ubah GCS"
                        className="size-7 rounded-lg text-slate-500 hover:text-primary hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                      >
                        <Pencil size={13} />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Baris 2: TTV langsung (tanpa judul seksi) */}
              <div className="py-2.5 space-y-2">
                {editingTtv && editable && onUpdateState ? (
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                        <div className="col-span-2 flex items-center justify-between gap-2">
                          <span className="text-slate-600 font-semibold shrink-0">TD</span>
                          <div className="flex items-center gap-1.5 w-36">
                            <input
                              type="text"
                              value={state.td_systolic}
                              onChange={(e) => onUpdateState((p) => ({ ...p, td_systolic: e.target.value }))}
                              className="w-full min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 text-center font-bold tabular-nums outline-none focus:bg-white focus:border-primary"
                              placeholder="120"
                            />
                            <span className="text-slate-400 font-bold">/</span>
                            <input
                              type="text"
                              value={state.td_diastolic}
                              onChange={(e) => onUpdateState((p) => ({ ...p, td_diastolic: e.target.value }))}
                              className="w-full min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 text-center font-bold tabular-nums outline-none focus:bg-white focus:border-primary"
                              placeholder="80"
                            />
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-600 font-semibold shrink-0">HR</span>
                          <input
                            type="text"
                            value={state.hr}
                            onChange={(e) => onUpdateState((p) => ({ ...p, hr: e.target.value }))}
                            className="w-16 rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 text-center font-bold tabular-nums outline-none focus:bg-white focus:border-primary"
                            placeholder="80"
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-600 font-semibold shrink-0">RR</span>
                          <input
                            type="text"
                            value={state.rr}
                            onChange={(e) => onUpdateState((p) => ({ ...p, rr: e.target.value }))}
                            className="w-16 rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 text-center font-bold tabular-nums outline-none focus:bg-white focus:border-primary"
                            placeholder="18"
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-600 font-semibold shrink-0">SpO2</span>
                          <input
                            type="text"
                            value={state.spo2}
                            onChange={(e) => onUpdateState((p) => ({ ...p, spo2: e.target.value }))}
                            className="w-16 rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 text-center font-bold tabular-nums outline-none focus:bg-white focus:border-primary"
                            placeholder="98"
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-600 font-semibold shrink-0">Suhu</span>
                          <input
                            type="text"
                            value={state.suhu}
                            onChange={(e) => onUpdateState((p) => ({ ...p, suhu: e.target.value }))}
                            className="w-16 rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 text-center font-bold tabular-nums outline-none focus:bg-white focus:border-primary"
                            placeholder="36.5"
                          />
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          ttvSnapshotRef.current = null
                          setEditingTtv(false)
                        }}
                        aria-label="Simpan TTV & Status Generalis"
                        title="Simpan"
                        className="size-7 rounded-lg text-emerald-600 hover:bg-emerald-50 flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Check size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (ttvSnapshotRef.current) {
                            const snap = ttvSnapshotRef.current
                            onUpdateState((p) => ({ ...p, ...snap }))
                          }
                          ttvSnapshotRef.current = null
                          setEditingTtv(false)
                        }}
                        aria-label="Batal ubah TTV & Status Generalis"
                        title="Batal"
                        className="size-7 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs leading-snug text-slate-700 tabular-nums">
                      {overview.ttv.map((t, idx) => (
                        <React.Fragment key={t.label}>
                          {idx > 0 && <span className="text-slate-400">{' · '}</span>}
                          <span className="whitespace-nowrap">
                            <span className="text-slate-500 font-medium">{t.label} </span>
                            <span className={`font-bold ${t.abnormal ? 'text-rose-600' : 'text-slate-900'}`}>
                              {t.value}
                            </span>
                          </span>
                        </React.Fragment>
                      ))}
                    </p>
                    {editable && onUpdateState && (
                      <button
                        type="button"
                        onClick={() => {
                          ttvSnapshotRef.current = {
                            td_systolic: state.td_systolic,
                            td_diastolic: state.td_diastolic,
                            hr: state.hr,
                            rr: state.rr,
                            spo2: state.spo2,
                            suhu: state.suhu,
                            ca: state.ca,
                            si: state.si,
                            sianosis: state.sianosis,
                            akral_hangat: state.akral_hangat,
                            edema_ekstremitas: state.edema_ekstremitas,
                          }
                          setEditingTtv(true)
                        }}
                        aria-label="Ubah TTV & Status Generalis"
                        title="Ubah TTV & Status Generalis"
                        className="size-7 rounded-lg text-slate-500 hover:text-primary hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                      >
                        <Pencil size={13} />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Baris 3: Skor Klinis & Neurologi (NIHSS, EWS, Siriraj/SSS, ICH Score, Graeb, dll.) */}
              {(overview.scores.length > 0 || (editable && onUpdateState)) && (
                <div className="py-2.5 space-y-2">
                  {editingScores && editable && onUpdateState ? (
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0 space-y-2 text-xs">
                        {(state.clinical_scores || []).length > 0 && (
                          <div className="space-y-1.5">
                            {(state.clinical_scores || []).map((sc) => {
                              const meta = CLINICAL_SCORE_CATALOG.find((c) => c.key === sc.key)
                              return (
                                <div key={sc.key} className="flex items-center justify-between gap-2">
                                  <span className="text-slate-700 font-semibold truncate">{sc.key}</span>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <input
                                      type="text"
                                      value={sc.value}
                                      onChange={(e) =>
                                        onUpdateState((p) => ({
                                          ...p,
                                          clinical_scores: (p.clinical_scores || []).map((item) =>
                                            item.key === sc.key ? { ...item, value: e.target.value } : item
                                          ),
                                        }))
                                      }
                                      placeholder={meta?.placeholder || 'Skor'}
                                      className="w-24 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-center font-bold tabular-nums outline-none focus:bg-white focus:border-primary"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onUpdateState((p) => ({
                                          ...p,
                                          clinical_scores: (p.clinical_scores || []).filter((item) => item.key !== sc.key),
                                        }))
                                      }
                                      aria-label={`Hapus skor ${sc.key}`}
                                      title={`Hapus ${sc.key}`}
                                      className="size-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition-colors cursor-pointer"
                                    >
                                      <X size={13} />
                                    </button>
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        )}

                        {(() => {
                          const activeKeys = new Set((state.clinical_scores || []).map((s) => s.key))
                          const quickKeys: ClinicalScoreKey[] = [
                            'NIHSS',
                            'EWS',
                            'Siriraj',
                            'ICH Score',
                            'Graeb',
                            'mRS',
                            'ASPECTS',
                            'ABCD2',
                          ]
                          const availableQuick = quickKeys.filter((k) => !activeKeys.has(k))
                          const scoreOptions: SelectOption[] = []
                          const groups = ['Stroke & Neurovaskular', 'Triase & ICU', 'Neuromuskular, Gerak & Kognitif'] as const
                          for (const grp of groups) {
                            const itemsInGrp = CLINICAL_SCORE_CATALOG.filter((c) => c.group === grp && !activeKeys.has(c.key))
                            if (itemsInGrp.length > 0) {
                              scoreOptions.push({ value: `__hdr_${grp}`, label: grp, isHeader: true })
                              for (const it of itemsInGrp) {
                                scoreOptions.push({ value: it.key, label: it.label })
                              }
                            }
                          }
                          return (
                            <>
                              {availableQuick.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {availableQuick.map((k) => (
                                    <button
                                      key={k}
                                      type="button"
                                      onClick={() =>
                                        onUpdateState((p) => ({
                                          ...p,
                                          clinical_scores: [...(p.clinical_scores || []), { key: k, value: '' }],
                                        }))
                                      }
                                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-700 hover:border-primary hover:text-primary transition-colors cursor-pointer"
                                    >
                                      + {k}
                                    </button>
                                  ))}
                                </div>
                              )}
                              {scoreOptions.length > 0 && (
                                <CustomSelect
                                  value=""
                                  onChange={(val) => {
                                    const k = val as ClinicalScoreKey
                                    if (!k || activeKeys.has(k)) return
                                    onUpdateState((p) => ({
                                      ...p,
                                      clinical_scores: [...(p.clinical_scores || []), { key: k, value: '' }],
                                    }))
                                  }}
                                  options={scoreOptions}
                                  placeholder="+ Pilih skor neuro lainnya..."
                                  ariaLabel="Pilih skor klinis atau neurologi"
                                  buttonClassName="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-700 flex items-center justify-between gap-2 cursor-pointer"
                                />
                              )}
                            </>
                          )
                        })()}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateState((p) => ({
                              ...p,
                              clinical_scores: (p.clinical_scores || []).filter((sc) => sc.value.trim().length > 0),
                            }))
                            scoresSnapshotRef.current = null
                            setEditingScores(false)
                          }}
                          aria-label="Simpan Skor Klinis"
                          title="Simpan"
                          className="size-7 rounded-lg text-emerald-600 hover:bg-emerald-50 flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Check size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (scoresSnapshotRef.current) {
                              const snap = scoresSnapshotRef.current
                              onUpdateState((p) => ({ ...p, clinical_scores: snap }))
                            }
                            scoresSnapshotRef.current = null
                            setEditingScores(false)
                          }}
                          aria-label="Batal ubah Skor Klinis"
                          title="Batal"
                          className="size-7 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </div>
                  ) : overview.scores.length > 0 ? (
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs leading-snug text-slate-700 tabular-nums">
                        {overview.scores.map((sc, idx) => (
                          <React.Fragment key={sc.key}>
                            {idx > 0 && <span className="text-slate-400">{' · '}</span>}
                            <span className="whitespace-nowrap">
                              <span className="text-slate-500 font-medium">{sc.key} </span>
                              <span className={`font-bold ${sc.abnormal ? 'text-rose-600' : 'text-slate-900'}`}>
                                {sc.value}
                              </span>
                            </span>
                          </React.Fragment>
                        ))}
                      </p>
                      {editable && onUpdateState && (
                        <button
                          type="button"
                          onClick={() => {
                            scoresSnapshotRef.current = (state.clinical_scores || []).map((s) => ({ ...s }))
                            setEditingScores(true)
                          }}
                          aria-label="Ubah Skor Klinis"
                          title="Ubah Skor Klinis"
                          className="size-7 rounded-lg text-slate-500 hover:text-primary hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                        >
                          <Pencil size={13} />
                        </button>
                      )}
                    </div>
                  ) : (
                    <div>
                      <button
                        type="button"
                        onClick={() => {
                          scoresSnapshotRef.current = (state.clinical_scores || []).map((s) => ({ ...s }))
                          setEditingScores(true)
                        }}
                        className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                      >
                        + Skor Neuro / EWS
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Baris 4: Temuan positif langsung (hanya tampil bila ada temuan abnormal) */}
              {overview.positiveRegions.length > 0 && (
                <div className="pt-2.5">
                  <div className="divide-y divide-slate-100">
                    {overview.positiveRegions.map((pr) => (
                      <button
                        key={pr.id}
                        type="button"
                        onClick={() => {
                          const meta = ANATOMY_REGIONS.find((m) => m.id === pr.id)
                          if (meta && meta.view !== 'both' && meta.view !== view) {
                            setView(meta.view)
                          }
                          setSelectedRegion(pr.id)
                        }}
                        className="group w-full flex items-start justify-between gap-2 py-1.5 text-left hover:bg-rose-50/50 rounded-lg px-1 -mx-1 transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <span className="text-xs font-bold text-rose-700 block">{pr.shortLabel}</span>
                          <span className="text-xs text-slate-700 break-words">{pr.summary}</span>
                        </div>
                        {editable && (
                          <span className="size-7 rounded-lg text-slate-400 group-hover:text-primary flex items-center justify-center shrink-0">
                            <Pencil size={13} />
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Panel Detail Regio saat Ter-zoom (Flat tanpa kotak luar tambahan) */
            <div className="space-y-3">
              {/* Ringkasan temuan (hanya mode baca; di mode edit langsung ke kontrol cepat) */}
              {(!editable || !onUpdateState) && (
                <div className="space-y-1.5">
                  {selectedEval.items.map((it, idx) => (
                    <div
                      key={idx}
                      className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs ${
                        it.abnormal ? 'bg-rose-50/70 text-rose-900' : 'bg-slate-50 text-slate-700'
                      }`}
                    >
                      <span className="font-medium text-slate-600">{it.label}</span>
                      <span className="font-bold tabular-nums">{it.value}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Editor Cepat (bila editable = true) */}
              {editable && onUpdateState && (
                <>
                  <RegionQuickEditor
                    regionId={selectedMeta.id}
                    state={state}
                    onUpdateState={onUpdateState}
                  />
                  <input
                    type="text"
                    value={state.region_notes?.[selectedMeta.id] || ''}
                    onChange={(e) => {
                      const val = e.target.value
                      onUpdateState((p) => ({
                        ...p,
                        region_notes: { ...(p.region_notes || {}), [selectedMeta.id]: val },
                      }))
                    }}
                    placeholder="Catatan..."
                    aria-label={`Catatan ${selectedMeta.label}`}
                    className="w-full h-8 text-xs bg-slate-50 focus:bg-white border border-slate-200 rounded-lg px-2.5 outline-none focus:border-primary"
                  />
                </>
              )}

              {/* Daftar Pin Lokalis di Regio Ini */}
              {selectedEval.markers.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-100">
                  <span className="text-xs font-bold text-slate-800 block">Status Lokalis Regio</span>
                  <div className="divide-y divide-slate-100">
                    {selectedEval.markers.map((m) => {
                      const pinNum = state.markers.findIndex((x) => x.id === m.id) + 1
                      return (
                        <div
                          key={m.id}
                          onMouseEnter={() => setActivePinId(m.id)}
                          onMouseLeave={() => setActivePinId((prev) => (prev === m.id ? null : prev))}
                          onFocus={() => setActivePinId(m.id)}
                          className="py-2 first:pt-0 last:pb-0 space-y-1.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="size-6 rounded-full bg-rose-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                                {pinNum}
                              </span>
                              <span className="font-semibold text-slate-800 truncate">{m.region}</span>
                            </div>
                            {editable && onUpdateState && (
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateState((p) => ({
                                    ...p,
                                    markers: p.markers.filter((x) => x.id !== m.id),
                                  }))
                                }
                                aria-label={`Hapus pin #${pinNum}`}
                                className="text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                          {editable && onUpdateState ? (
                            <div className="grid grid-cols-2 gap-1.5">
                              <CustomSelect
                                value={m.jenis}
                                onChange={(val) =>
                                  onUpdateState((p) => ({
                                    ...p,
                                    markers: p.markers.map((x) =>
                                      x.id === m.id ? { ...x, jenis: val as LokalisMarker['jenis'] } : x
                                    ),
                                  }))
                                }
                                ariaLabel="Jenis temuan"
                                buttonClassName="w-full h-8 text-xs font-semibold bg-white border border-slate-200 rounded-lg px-2"
                                options={[
                                  { value: 'luka', label: 'Luka / Vulnus' },
                                  { value: 'nyeri', label: 'Nyeri Tekan' },
                                  { value: 'fraktur', label: 'Fraktur / Deformitas' },
                                  { value: 'benjolan', label: 'Benjolan / Tumor' },
                                  { value: 'ruam', label: 'Ruam / Eritema' },
                                  { value: 'edema', label: 'Edema' },
                                  { value: 'lainnya', label: 'Lainnya' },
                                ]}
                              />
                              <input
                                type="text"
                                value={m.catatan}
                                onChange={(e) =>
                                  onUpdateState((p) => ({
                                    ...p,
                                    markers: p.markers.map((x) =>
                                      x.id === m.id ? { ...x, catatan: e.target.value } : x
                                    ),
                                  }))
                                }
                                placeholder="Catatan lesi..."
                                className="w-full h-8 text-xs bg-white border border-slate-200 rounded-lg px-2 outline-none"
                              />
                            </div>
                          ) : (
                            <p className="text-slate-700">
                              <b>{m.jenis}</b>
                              {m.catatan ? `: ${m.catatan}` : ''}
                            </p>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Riwayat Kronologis Regio (Khusus Mode Buku Log Pasien) */}
              {selectedRegionHistory.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-100">
                  <span className="text-xs font-bold text-slate-800 block">
                    Tren {selectedMeta.shortLabel} (MRS → Terbaru)
                  </span>
                  <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
                    {selectedRegionHistory.map((h, i) => (
                      <div
                        key={i}
                        className="flex items-start justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs"
                      >
                        <span className="font-semibold text-slate-500 tabular-nums shrink-0">
                          {formatDate(h.date).slice(0, 5)}
                        </span>
                        <span className={`text-right break-words ${h.abnormal ? 'text-rose-700 font-semibold' : 'text-slate-700'}`}>
                          {h.summary}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function RegionQuickEditor({
  regionId,
  state,
  onUpdateState,
}: {
  regionId: AnatomyRegionId
  state: PemfisState
  onUpdateState: (updater: (prev: PemfisState) => PemfisState) => void
}) {
  const [pulmoBrush, setPulmoBrush] = useState<'ro' | 'wh'>('ro')

  const toggleBtn = (
    label: React.ReactNode,
    active: boolean,
    onClick: () => void,
    alertWhenActive = true,
    key?: string | number,
    ariaLabel?: string
  ) => (
    <button
      key={key}
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      title={ariaLabel}
      className={`px-3 py-1.5 min-h-[38px] rounded-xl text-xs font-semibold border transition-colors cursor-pointer inline-flex items-center justify-center ${
        active
          ? alertWhenActive
            ? 'bg-rose-50 text-rose-700 border-rose-300'
            : 'bg-emerald-50 text-emerald-700 border-emerald-300'
          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
      }`}
    >
      {label}
    </button>
  )

  if (regionId === 'kepala_neuro') {
    const ALL_CN_OPTIONS: { value: CranialNerveId; label: string }[] = [
      { value: 'N. I', label: 'N. I' },
      { value: 'N. II', label: 'N. II' },
      { value: 'N. III', label: 'N. III' },
      { value: 'N. IV', label: 'N. IV' },
      { value: 'N. V', label: 'N. V' },
      { value: 'N. VI', label: 'N. VI' },
      { value: 'N. VII', label: 'N. VII' },
      { value: 'N. VIII', label: 'N. VIII' },
      { value: 'N. IX', label: 'N. IX' },
      { value: 'N. X', label: 'N. X' },
      { value: 'N. XI', label: 'N. XI' },
      { value: 'N. XII', label: 'N. XII' },
    ]

    const cnList: CranialNerveEntry[] = state.cranial_nerves
      ? state.cranial_nerves
      : [
          ...(state.n7_wajah !== 'normal'
            ? [
                {
                  id: 'legacy-n7',
                  nerve: 'N. VII' as CranialNerveId,
                  lesionType: (state.n7_wajah.includes('perifer') ? 'LMN' : 'UMN') as 'UMN' | 'LMN',
                  side: (state.n7_wajah.includes('sinistra') ? 'S' : 'D') as 'D' | 'S',
                },
              ]
            : []),
          ...(state.n12_lidah !== 'normal'
            ? [
                {
                  id: 'legacy-n12',
                  nerve: 'N. XII' as CranialNerveId,
                  lesionType: 'UMN' as const,
                  side: (state.n12_lidah === 'deviasi_kiri' ? 'S' : 'D') as 'D' | 'S',
                },
              ]
            : []),
        ]

    const syncCranialNerves = (nextList: CranialNerveEntry[]) => {
      const n7 = nextList.find((c) => c.nerve === 'N. VII')
      const n12 = nextList.find((c) => c.nerve === 'N. XII')
      const nextN7: PemfisState['n7_wajah'] = n7
        ? (`parese_${n7.side === 'S' ? 'sinistra' : 'dextra'}_${n7.lesionType === 'LMN' ? 'perifer' : 'sentral'}` as PemfisState['n7_wajah'])
        : 'normal'
      const nextN12: PemfisState['n12_lidah'] = n12
        ? n12.side === 'S'
          ? 'deviasi_kiri'
          : 'deviasi_kanan'
        : 'normal'
      onUpdateState((p) => ({
        ...p,
        cranial_nerves: nextList,
        n7_wajah: nextN7,
        n12_lidah: nextN12,
      }))
    }

    const handleAddCn = () => {
      const used = new Set(cnList.map((c) => c.nerve))
      const nextNerve = ALL_CN_OPTIONS.find((o) => !used.has(o.value))?.value || 'N. VII'
      syncCranialNerves([
        ...cnList,
        { id: crypto.randomUUID(), nerve: nextNerve, lesionType: 'UMN', side: 'D' },
      ])
    }

    const PUPIL_MM_OPTS = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ value: String(n), label: `${n} mm` }))
    const ptosisVal =
      state.ptosis_kanan && state.ptosis_kiri
        ? 'bilat'
        : state.ptosis_kanan
        ? 'd'
        : state.ptosis_kiri
        ? 's'
        : 'none'
    const rclVal = `${state.rcl_kanan ? '+' : '-'}/${state.rcl_kiri ? '+' : '-'}`
    const rctlVal = `${state.rctl_kanan ? '+' : '-'}/${state.rctl_kiri ? '+' : '-'}`

    return (
      <div className="space-y-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700">N. Cranialis</span>
            <button
              type="button"
              onClick={handleAddCn}
              className="text-xs font-semibold text-primary hover:underline cursor-pointer"
            >
              + Tambah
            </button>
          </div>
          {cnList.length === 0 ? (
            <p className="text-xs text-slate-500">Dalam batas normal</p>
          ) : (
            <div className="space-y-1.5">
              {cnList.map((cn) => (
                <div key={cn.id} className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-1.5 items-center">
                  <CustomSelect
                    value={cn.nerve}
                    onChange={(val) =>
                      syncCranialNerves(
                        cnList.map((x) => (x.id === cn.id ? { ...x, nerve: val as CranialNerveId } : x))
                      )
                    }
                    ariaLabel="Pilih N. Cranialis"
                    buttonClassName="w-full h-9 text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-300 rounded-xl px-2"
                    options={ALL_CN_OPTIONS}
                  />
                  <CustomSelect
                    value={cn.lesionType}
                    onChange={(val) =>
                      syncCranialNerves(
                        cnList.map((x) => (x.id === cn.id ? { ...x, lesionType: val as 'UMN' | 'LMN' } : x))
                      )
                    }
                    ariaLabel="Tipe lesi UMN atau LMN"
                    buttonClassName="w-full h-9 text-xs font-semibold bg-white border border-slate-200 rounded-xl px-2"
                    options={[
                      { value: 'UMN', label: 'UMN' },
                      { value: 'LMN', label: 'LMN' },
                    ]}
                  />
                  <CustomSelect
                    value={cn.side}
                    onChange={(val) =>
                      syncCranialNerves(
                        cnList.map((x) => (x.id === cn.id ? { ...x, side: val as 'D' | 'S' | 'Bilat' } : x))
                      )
                    }
                    ariaLabel="Sisi Dextra, Sinistra, atau Bilateral"
                    buttonClassName="w-full h-9 text-xs font-semibold bg-white border border-slate-200 rounded-xl px-2"
                    options={[
                      { value: 'D', label: 'D' },
                      { value: 'S', label: 'S' },
                      { value: 'Bilat', label: 'Bilat' },
                    ]}
                  />
                  <button
                    type="button"
                    onClick={() => syncCranialNerves(cnList.filter((x) => x.id !== cn.id))}
                    aria-label={`Hapus ${cn.nerve}`}
                    title="Hapus"
                    className="size-9 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-bold text-slate-700 block">Pupil &amp; Refleks Cahaya</span>
          <div className="grid grid-cols-2 gap-1.5">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-slate-600 shrink-0">D</span>
              <CustomSelect
                value={String(state.pupil_kanan_mm)}
                onChange={(val) => {
                  const mm = parseInt(val, 10)
                  onUpdateState((p) => ({
                    ...p,
                    pupil_kanan_mm: mm,
                    isokor: mm === p.pupil_kiri_mm,
                  }))
                }}
                ariaLabel="Diameter pupil kanan"
                className="flex-1 min-w-0"
                buttonClassName={`w-full h-9 text-xs font-semibold border rounded-xl px-2.5 ${
                  state.pupil_kanan_mm !== state.pupil_kiri_mm || !state.isokor
                    ? 'bg-rose-50 text-rose-700 border-rose-300'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
                options={PUPIL_MM_OPTS}
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-slate-600 shrink-0">S</span>
              <CustomSelect
                value={String(state.pupil_kiri_mm)}
                onChange={(val) => {
                  const mm = parseInt(val, 10)
                  onUpdateState((p) => ({
                    ...p,
                    pupil_kiri_mm: mm,
                    isokor: p.pupil_kanan_mm === mm,
                  }))
                }}
                ariaLabel="Diameter pupil kiri"
                className="flex-1 min-w-0"
                buttonClassName={`w-full h-9 text-xs font-semibold border rounded-xl px-2.5 ${
                  state.pupil_kanan_mm !== state.pupil_kiri_mm || !state.isokor
                    ? 'bg-rose-50 text-rose-700 border-rose-300'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
                options={PUPIL_MM_OPTS}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            <CustomSelect
              value={rclVal}
              onChange={(val) => {
                const [r, l] = val.split('/')
                onUpdateState((p) => ({ ...p, rcl_kanan: r === '+', rcl_kiri: l === '+' }))
              }}
              ariaLabel="Refleks Cahaya Langsung"
              buttonClassName={`w-full h-9 text-xs font-semibold border rounded-xl px-2.5 ${
                rclVal !== '+/+' ? 'bg-rose-50 text-rose-700 border-rose-300' : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
              options={[
                { value: '+/+', label: 'RCL: (+/+)' },
                { value: '-/+', label: 'RCL: (-/+)' },
                { value: '+/-', label: 'RCL: (+/-)' },
                { value: '-/-', label: 'RCL: (-/-)' },
              ]}
            />
            <CustomSelect
              value={rctlVal}
              onChange={(val) => {
                const [r, l] = val.split('/')
                onUpdateState((p) => ({ ...p, rctl_kanan: r === '+', rctl_kiri: l === '+' }))
              }}
              ariaLabel="Refleks Cahaya Tidak Langsung"
              buttonClassName={`w-full h-9 text-xs font-semibold border rounded-xl px-2.5 ${
                rctlVal !== '+/+' ? 'bg-rose-50 text-rose-700 border-rose-300' : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
              options={[
                { value: '+/+', label: 'RCTL: (+/+)' },
                { value: '-/+', label: 'RCTL: (-/+)' },
                { value: '+/-', label: 'RCTL: (+/-)' },
                { value: '-/-', label: 'RCTL: (-/-)' },
              ]}
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {toggleBtn(
              state.isokor ? 'Isokor' : 'Anisokor',
              !state.isokor,
              () => onUpdateState((p) => ({ ...p, isokor: !p.isokor })),
              true,
              'isokor'
            )}
            <CustomSelect
              value={ptosisVal}
              onChange={(val) =>
                onUpdateState((p) => ({
                  ...p,
                  ptosis_kanan: val === 'd' || val === 'bilat',
                  ptosis_kiri: val === 's' || val === 'bilat',
                }))
              }
              ariaLabel="Ptosis"
              buttonClassName={`h-9 text-xs font-semibold border rounded-xl px-2.5 ${
                ptosisVal !== 'none'
                  ? 'bg-rose-50 text-rose-700 border-rose-300'
                  : 'bg-slate-50 text-slate-600 border-slate-200'
              }`}
              options={[
                { value: 'none', label: 'Ptosis: (-)' },
                { value: 'd', label: 'Ptosis D (+)' },
                { value: 's', label: 'Ptosis S (+)' },
                { value: 'bilat', label: 'Ptosis Bilat (+)' },
              ]}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-bold text-slate-700 block">Status K/L</span>
          <div className="flex flex-wrap gap-1.5">
            {toggleBtn(`Anemis: ${state.ca ? '(+)' : '(-)'}`, state.ca, () =>
              onUpdateState((p) => ({ ...p, ca: !p.ca })),
              true,
              'ca'
            )}
            {toggleBtn(`Ikterik: ${state.si ? '(+)' : '(-)'}`, state.si, () =>
              onUpdateState((p) => ({ ...p, si: !p.si })),
              true,
              'si'
            )}
            {toggleBtn(`Sianosis: ${state.sianosis ? '(+)' : '(-)'}`, state.sianosis, () =>
              onUpdateState((p) => ({ ...p, sianosis: !p.sianosis })),
              true,
              'sianosis'
            )}
          </div>
        </div>
      </div>
    )
  }

  if (regionId === 'leher') {
    const JVP_OPTS = ['5-2', '5+0', '5+1', '5+2', '5+3', '5+4', '5+5'].map((v) => ({
      value: v,
      label: `JVP: ${v} cmH2O`,
    }))
    const jvpAbnormal = state.jvp !== '5+2' && state.jvp !== '5-2'

    return (
      <div className="space-y-3">
        <div className="space-y-1.5">
          <span className="text-xs font-bold text-slate-700 block">Rangsang Meningeal</span>
          <div className="flex flex-wrap gap-1.5">
            {toggleBtn(`Kaku Kuduk: ${state.kaku_kuduk ? '(+)' : '(-)'}`, state.kaku_kuduk, () =>
              onUpdateState((p) => ({ ...p, kaku_kuduk: !p.kaku_kuduk }))
            )}
            {toggleBtn(`Kernig: ${state.kernig ? '(+)' : '(-)'}`, state.kernig, () =>
              onUpdateState((p) => ({ ...p, kernig: !p.kernig }))
            )}
            {toggleBtn(`Brudzinski I: ${state.brudzinski1 ? '(+)' : '(-)'}`, state.brudzinski1, () =>
              onUpdateState((p) => ({ ...p, brudzinski1: !p.brudzinski1 }))
            )}
            {toggleBtn(`Brudzinski II: ${state.brudzinski2 ? '(+)' : '(-)'}`, state.brudzinski2, () =>
              onUpdateState((p) => ({ ...p, brudzinski2: !p.brudzinski2 })),
              true,
              'br2'
            )}
            {toggleBtn(`Brudzinski III: ${state.brudzinski3 ? '(+)' : '(-)'}`, !!state.brudzinski3, () =>
              onUpdateState((p) => ({ ...p, brudzinski3: !p.brudzinski3 })),
              true,
              'br3'
            )}
            {toggleBtn(`Brudzinski IV: ${state.brudzinski4 ? '(+)' : '(-)'}`, !!state.brudzinski4, () =>
              onUpdateState((p) => ({ ...p, brudzinski4: !p.brudzinski4 })),
              true,
              'br4'
            )}
          </div>
        </div>
        <div className="space-y-1.5">
          <span className="text-xs font-bold text-slate-700 block">KGB, Tiroid &amp; JVP</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {toggleBtn(`KGB: ${state.kgb ? '(+)' : '(-)'}`, state.kgb, () =>
              onUpdateState((p) => ({ ...p, kgb: !p.kgb }))
            )}
            {toggleBtn(`Tiroid: ${state.tiroid ? '(+)' : '(-)'}`, !!state.tiroid, () =>
              onUpdateState((p) => ({ ...p, tiroid: !p.tiroid }))
            )}
            <CustomSelect
              value={state.jvp || '5+2'}
              onChange={(val) => onUpdateState((p) => ({ ...p, jvp: val }))}
              ariaLabel="Tekanan Vena Jugularis (JVP)"
              buttonClassName={`h-9 text-xs font-semibold border rounded-xl px-2.5 ${
                jvpAbnormal ? 'bg-rose-50 text-rose-700 border-rose-300' : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
              options={JVP_OPTS}
            />
          </div>
        </div>
      </div>
    )
  }

  if (regionId === 'paru') {
    const currentPerkusi = state.pulmo_perkusi || 'sonor'
    const currentSuara = state.pulmo_suara_napas || (state.pulmo_vesikuler ? 'vesikuler' : 'menurun')
    const PULMO_ZONES: { id: PulmoZoneId; label: string; short: string; side: 'd' | 's'; x: number; y: number; h: number; cy: number }[] = [
      { id: 'd_atas', label: 'D Atas', short: 'Atas', side: 'd', x: 10, y: 14, h: 43, cy: 38 },
      { id: 's_atas', label: 'S Atas', short: 'Atas', side: 's', x: 118, y: 14, h: 43, cy: 38 },
      { id: 'd_tengah', label: 'D Tengah', short: 'Tengah', side: 'd', x: 10, y: 57, h: 38, cy: 76 },
      { id: 's_tengah', label: 'S Tengah', short: 'Tengah', side: 's', x: 118, y: 57, h: 38, cy: 76 },
      { id: 'd_bawah', label: 'D Bawah', short: 'Bawah', side: 'd', x: 10, y: 95, h: 45, cy: 114 },
      { id: 's_bawah', label: 'S Bawah', short: 'Bawah', side: 's', x: 118, y: 95, h: 45, cy: 114 },
    ]

    const toggleZone = (zid: PulmoZoneId, kind: 'ro' | 'wh') => {
      onUpdateState((p) => {
        const prevZones = p.pulmo_zones || {}
        const cur = prevZones[zid] || {}
        const nextZones = {
          ...prevZones,
          [zid]: { ...cur, [kind]: !cur[kind] },
        }
        const anyRo = PULMO_ZONES.some((z) => nextZones[z.id]?.ro)
        const anyWh = PULMO_ZONES.some((z) => nextZones[z.id]?.wh)
        return {
          ...p,
          pulmo_zones: nextZones,
          pulmo_rhonki: anyRo,
          pulmo_wheezing: anyWh,
        }
      })
    }

    const renderLungZoneSvg = (zone: typeof PULMO_ZONES[number]) => {
      const zVal = state.pulmo_zones?.[zone.id]
      const hasRo = Boolean(zVal?.ro)
      const hasWh = Boolean(zVal?.wh)
      const isPos = hasRo || hasWh
      const badge = [hasRo ? 'Ro' : '', hasWh ? 'Wh' : ''].filter(Boolean).join('·')
      const cx = zone.side === 'd' ? 60 : 160
      return (
        <g
          key={zone.id}
          onClick={() => toggleZone(zone.id, pulmoBrush)}
          className="cursor-pointer"
        >
          <rect
            x={zone.x}
            y={zone.y}
            width="92"
            height={zone.h}
            fill={isPos ? '#FFE4E6' : '#F1F5F9'}
            className="transition-colors hover:opacity-85"
          />
          <text
            x={cx}
            y={zone.cy}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={isPos ? '11' : '9'}
            fontWeight="700"
            fill={isPos ? '#BE123C' : '#64748B'}
            className="pointer-events-none select-none"
          >
            {badge || zone.short}
          </text>
        </g>
      )
    }

    return (
      <div className="space-y-3">
        <div className="space-y-1.5">
          <span className="text-xs font-bold text-slate-700 block">Perkusi</span>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'sonor', label: 'Sonor' },
                { id: 'redup', label: 'Redup' },
                { id: 'hipersonor', label: 'Hipersonor' },
              ] as const
            ).map((pk) =>
              toggleBtn(
                pk.label,
                currentPerkusi === pk.id,
                () => onUpdateState((p) => ({ ...p, pulmo_perkusi: pk.id })),
                pk.id !== 'sonor',
                pk.id
              )
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-bold text-slate-700 block">Suara Napas</span>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'vesikuler', label: 'Ves', aria: 'Vesikuler' },
                { id: 'bronkovesikuler', label: 'Brv', aria: 'Bronkovesikuler' },
                { id: 'bronkial', label: 'Br', aria: 'Bronkial' },
                { id: 'menurun', label: <ArrowDown size={14} />, aria: 'Suara napas menurun' },
              ] as const
            ).map((s) =>
              toggleBtn(
                s.label,
                currentSuara === s.id,
                () =>
                  onUpdateState((p) => ({
                    ...p,
                    pulmo_suara_napas: s.id,
                    pulmo_vesikuler: s.id === 'vesikuler',
                  })),
                s.id !== 'vesikuler',
                s.id,
                s.aria
              )
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-700">Suara Tambahan</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPulmoBrush('ro')}
                className={`px-2.5 py-1 min-h-[32px] rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                  pulmoBrush === 'ro'
                    ? 'bg-primary text-white border-primary'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                Rhonki
              </button>
              <button
                type="button"
                onClick={() => setPulmoBrush('wh')}
                className={`px-2.5 py-1 min-h-[32px] rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                  pulmoBrush === 'wh'
                    ? 'bg-primary text-white border-primary'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                Wheezing
              </button>
            </div>
          </div>
          <div className="relative w-full max-w-[240px] mx-auto aspect-[220/144] select-none">
            <svg viewBox="0 0 220 144" className="w-full h-full">
              <defs>
                <clipPath id="lung-dextra-clip">
                  <path d="M 94 24 C 78 16, 46 28, 30 62 C 18 88, 16 118, 28 128 C 44 138, 78 130, 94 122 C 98 110, 98 44, 94 24 Z" />
                </clipPath>
                <clipPath id="lung-sinistra-clip">
                  <path d="M 126 24 C 142 16, 174 28, 190 62 C 202 88, 204 118, 192 128 C 176 138, 142 130, 126 122 C 122 110, 122 44, 126 24 Z" />
                </clipPath>
              </defs>

              {/* Trakea & Bronkus */}
              <path
                d="M 106 4 L 106 28 L 92 42 M 114 4 L 114 28 L 128 42"
                fill="none"
                stroke="#94A3B8"
                strokeWidth="2"
                strokeLinecap="round"
              />

              {/* Paru Dextra (3 zona ter-klip) */}
              <g clipPath="url(#lung-dextra-clip)">
                {PULMO_ZONES.filter((z) => z.side === 'd').map(renderLungZoneSvg)}
                <line x1="12" y1="57" x2="100" y2="57" stroke="#94A3B8" strokeWidth="1" strokeDasharray="3 2" pointerEvents="none" />
                <line x1="12" y1="95" x2="100" y2="95" stroke="#94A3B8" strokeWidth="1" strokeDasharray="3 2" pointerEvents="none" />
              </g>
              <path
                d="M 94 24 C 78 16, 46 28, 30 62 C 18 88, 16 118, 28 128 C 44 138, 78 130, 94 122 C 98 110, 98 44, 94 24 Z"
                fill="none"
                stroke="#94A3B8"
                strokeWidth="1.5"
                pointerEvents="none"
              />

              {/* Paru Sinistra (3 zona ter-klip) */}
              <g clipPath="url(#lung-sinistra-clip)">
                {PULMO_ZONES.filter((z) => z.side === 's').map(renderLungZoneSvg)}
                <line x1="120" y1="57" x2="208" y2="57" stroke="#94A3B8" strokeWidth="1" strokeDasharray="3 2" pointerEvents="none" />
                <line x1="120" y1="95" x2="208" y2="95" stroke="#94A3B8" strokeWidth="1" strokeDasharray="3 2" pointerEvents="none" />
              </g>
              <path
                d="M 126 24 C 142 16, 174 28, 190 62 C 202 88, 204 118, 192 128 C 176 138, 142 130, 126 122 C 122 110, 122 44, 126 24 Z"
                fill="none"
                stroke="#94A3B8"
                strokeWidth="1.5"
                pointerEvents="none"
              />

              {/* Label sisi D / S */}
              <text x="20" y="16" fontSize="10" fontWeight="700" fill="#64748B">D</text>
              <text x="193" y="16" fontSize="10" fontWeight="700" fill="#64748B">S</text>
            </svg>
          </div>
        </div>
      </div>
    )
  }

  if (regionId === 'jantung') {
    const isSplit = state.cor_s1s2 === 'split'
    const gallopVal: 'none' | 'S3' | 'S4' | 'S3_S4' =
      state.cor_gallop_tipe ||
      (state.cor_s3 && state.cor_s4
        ? 'S3_S4'
        : state.cor_s3
        ? 'S3'
        : state.cor_s4
        ? 'S4'
        : state.cor_gallop
        ? 'S3'
        : 'none')

    return (
      <div className="space-y-2.5">
        <div className="flex flex-wrap gap-1.5">
          {toggleBtn(
            isSplit ? 'S1/S2: Split' : 'S1/S2: Tunggal',
            isSplit,
            () => onUpdateState((p) => ({ ...p, cor_s1s2: p.cor_s1s2 === 'split' ? 'tunggal' : 'split' })),
            true,
            's1s2'
          )}
          {toggleBtn(
            state.cor_reguler ? 'Reguler' : 'Ireguler',
            !state.cor_reguler,
            () => onUpdateState((p) => ({ ...p, cor_reguler: !p.cor_reguler })),
            true,
            'reguler'
          )}
          {toggleBtn(
            `Kardiomegali: ${state.cor_kardiomegali ? '(+)' : '(-)'}`,
            !!state.cor_kardiomegali,
            () => onUpdateState((p) => ({ ...p, cor_kardiomegali: !p.cor_kardiomegali })),
            true,
            'kardiomegali'
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {toggleBtn(
            `Murmur: ${state.cor_murmur ? '(+)' : '(-)'}`,
            state.cor_murmur,
            () => onUpdateState((p) => ({ ...p, cor_murmur: !p.cor_murmur })),
            true,
            'murmur'
          )}
          {state.cor_murmur && (
            <>
              {toggleBtn(
                'Sistolik',
                state.cor_murmur_fase === 'sistolik',
                () => onUpdateState((p) => ({ ...p, cor_murmur_fase: p.cor_murmur_fase === 'sistolik' ? undefined : 'sistolik' })),
                true,
                'murmur-sis'
              )}
              {toggleBtn(
                'Diastolik',
                state.cor_murmur_fase === 'diastolik',
                () => onUpdateState((p) => ({ ...p, cor_murmur_fase: p.cor_murmur_fase === 'diastolik' ? undefined : 'diastolik' })),
                true,
                'murmur-dia'
              )}
            </>
          )}
          <CustomSelect
            value={gallopVal}
            onChange={(val) => {
              const g = val as 'none' | 'S3' | 'S4' | 'S3_S4'
              onUpdateState((p) => ({
                ...p,
                cor_gallop: g !== 'none',
                cor_gallop_tipe: g === 'none' ? undefined : g,
                cor_s3: g === 'S3' || g === 'S3_S4',
                cor_s4: g === 'S4' || g === 'S3_S4',
              }))
            }}
            ariaLabel="Gallop Jantung"
            buttonClassName={`h-9 text-xs font-semibold border rounded-xl px-2.5 ${
              gallopVal !== 'none'
                ? 'bg-rose-50 text-rose-700 border-rose-300'
                : 'bg-slate-50 text-slate-700 border-slate-200'
            }`}
            options={[
              { value: 'none', label: 'Gallop: (-)' },
              { value: 'S3', label: 'Gallop: S3 (+)' },
              { value: 'S4', label: 'Gallop: S4 (+)' },
              { value: 'S3_S4', label: 'Gallop: S3 & S4 (+)' },
            ]}
          />
        </div>
      </div>
    )
  }

  if (regionId === 'abdomen') {
    const activeNt = state.abd_nt_regions || []
    const toggleAbdRegion = (reg: string) => {
      onUpdateState((p) => {
        const cur = p.abd_nt_regions || []
        const next = cur.includes(reg) ? cur.filter((r) => r !== reg) : [...cur, reg]
        return {
          ...p,
          abd_nt_regions: next,
          abd_nt: next.length > 0,
          abd_nt_lokasi: next.join(', '),
        }
      })
    }

    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {toggleBtn(
            state.abd_supel ? 'Supel' : 'Defans',
            !state.abd_supel,
            () => onUpdateState((p) => ({ ...p, abd_supel: !p.abd_supel })),
            true,
            'supel'
          )}
          {toggleBtn(
            `Meteorismus: ${state.abd_meteorismus ? '(+)' : '(-)'}`,
            !!state.abd_meteorismus,
            () => onUpdateState((p) => ({ ...p, abd_meteorismus: !p.abd_meteorismus })),
            true,
            'meteorismus'
          )}
          {toggleBtn(
            `Asites: ${state.abd_asites ? '(+)' : '(-)'}`,
            !!state.abd_asites,
            () => onUpdateState((p) => ({ ...p, abd_asites: !p.abd_asites })),
            true,
            'asites'
          )}
          {toggleBtn(
            `Buli Penuh: ${state.abd_buli_penuh ? '(+)' : '(-)'}`,
            !!state.abd_buli_penuh,
            () => onUpdateState((p) => ({ ...p, abd_buli_penuh: !p.abd_buli_penuh })),
            true,
            'buli'
          )}
          <CustomSelect
            value={state.abd_bu}
            onChange={(val) => onUpdateState((p) => ({ ...p, abd_bu: val as PemfisState['abd_bu'] }))}
            ariaLabel="Pilih Bising Usus"
            buttonClassName={`h-9 text-xs font-semibold border rounded-xl px-2.5 ${
              state.abd_bu !== 'normal'
                ? 'bg-rose-50 text-rose-700 border-rose-300'
                : 'bg-slate-50 text-slate-700 border-slate-200'
            }`}
            options={[
              { value: 'normal', label: 'BU: Normal' },
              { value: 'meningkat', label: 'BU Meningkat (↑)' },
              { value: 'menurun', label: 'BU Menurun (↓)' },
              { value: 'hilang', label: 'BU Hilang (-)' },
              { value: 'metallic', label: 'Metallic Sound' },
            ]}
          />
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-bold text-slate-700 block">Nyeri Tekan</span>
          <div className="relative w-full max-w-[230px] mx-auto aspect-[220/152] select-none">
            <svg viewBox="0 0 220 152" className="w-full h-full">
              <defs>
                <clipPath id="abdomen-torso-clip">
                  <path d="M 52 12 C 46 34, 46 58, 52 80 C 46 102, 46 126, 58 138 C 78 148, 142 148, 162 138 C 174 126, 174 102, 168 80 C 174 58, 174 34, 168 12 Z" />
                </clipPath>
              </defs>

              {/* 9 zona abdomen di dalam siluet torso */}
              <g clipPath="url(#abdomen-torso-clip)">
                {(
                  [
                    { reg: 'Hipokondrium D', x: 42, y: 12, w: 46, h: 42 },
                    { reg: 'Epigastrium', x: 88, y: 12, w: 44, h: 42 },
                    { reg: 'Hipokondrium S', x: 132, y: 12, w: 46, h: 42 },
                    { reg: 'Lumbal D', x: 42, y: 54, w: 46, h: 42 },
                    { reg: 'Umbilikus', x: 88, y: 54, w: 44, h: 42 },
                    { reg: 'Lumbal S', x: 132, y: 54, w: 46, h: 42 },
                    { reg: 'Iliaka D', x: 42, y: 96, w: 46, h: 52 },
                    { reg: 'Suprapubik', x: 88, y: 96, w: 44, h: 52 },
                    { reg: 'Iliaka S', x: 132, y: 96, w: 46, h: 52 },
                  ] as const
                ).map((cell) => {
                  const isPos = activeNt.includes(cell.reg)
                  return (
                    <rect
                      key={cell.reg}
                      x={cell.x}
                      y={cell.y}
                      width={cell.w}
                      height={cell.h}
                      fill={isPos ? '#FFE4E6' : '#F1F5F9'}
                      className="cursor-pointer transition-colors hover:opacity-85"
                      onClick={() => toggleAbdRegion(cell.reg)}
                    />
                  )
                })}
                <line x1="88" y1="12" x2="88" y2="148" stroke="#94A3B8" strokeWidth="1" strokeDasharray="3 2" pointerEvents="none" />
                <line x1="132" y1="12" x2="132" y2="148" stroke="#94A3B8" strokeWidth="1" strokeDasharray="3 2" pointerEvents="none" />
                <line x1="42" y1="54" x2="178" y2="54" stroke="#94A3B8" strokeWidth="1" strokeDasharray="3 2" pointerEvents="none" />
                <line x1="42" y1="96" x2="178" y2="96" stroke="#94A3B8" strokeWidth="1" strokeDasharray="3 2" pointerEvents="none" />
                <path d="M 52 34 Q 110 12 168 34" fill="none" stroke="#CBD5E1" strokeWidth="1.2" pointerEvents="none" />
              </g>

              <path
                d="M 52 12 C 46 34, 46 58, 52 80 C 46 102, 46 126, 58 138 C 78 148, 142 148, 162 138 C 174 126, 174 102, 168 80 C 174 58, 174 34, 168 12"
                fill="none"
                stroke="#94A3B8"
                strokeWidth="1.5"
                pointerEvents="none"
              />

              <text x="28" y="20" fontSize="10" fontWeight="700" fill="#64748B">D</text>
              <text x="184" y="20" fontSize="10" fontWeight="700" fill="#64748B">S</text>
              {(
                [
                  { reg: 'Hipokondrium D', short: 'Hip D', x: 68, y: 38 },
                  { reg: 'Epigastrium', short: 'Epi', x: 110, y: 38 },
                  { reg: 'Hipokondrium S', short: 'Hip S', x: 152, y: 38 },
                  { reg: 'Lumbal D', short: 'Lum D', x: 68, y: 78 },
                  { reg: 'Umbilikus', short: 'Umb', x: 110, y: 78 },
                  { reg: 'Lumbal S', short: 'Lum S', x: 152, y: 78 },
                  { reg: 'Iliaka D', short: 'Ili D', x: 68, y: 120 },
                  { reg: 'Suprapubik', short: 'Supra', x: 110, y: 120 },
                  { reg: 'Iliaka S', short: 'Ili S', x: 152, y: 120 },
                ] as const
              ).map((lbl) => {
                const isPos = activeNt.includes(lbl.reg)
                return (
                  <text
                    key={lbl.reg}
                    x={lbl.x}
                    y={lbl.y}
                    textAnchor="middle"
                    fontSize="8.5"
                    fontWeight="700"
                    fill={isPos ? '#BE123C' : '#475569'}
                    className="pointer-events-none"
                  >
                    {lbl.short}
                  </text>
                )
              })}
            </svg>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          <CustomSelect
            value={state.abd_hepar_teraba ? state.abd_hepar_uk || '1 jbak' : 'ttb'}
            onChange={(val) =>
              onUpdateState((p) => ({
                ...p,
                abd_hepar_teraba: val !== 'ttb',
                abd_hepar_uk: val === 'ttb' ? undefined : val,
              }))
            }
            ariaLabel="Ukuran Hepar"
            buttonClassName={`w-full h-9 text-xs font-semibold border rounded-xl px-2.5 ${
              state.abd_hepar_teraba
                ? 'bg-rose-50 text-rose-700 border-rose-300'
                : 'bg-slate-50 text-slate-700 border-slate-200'
            }`}
            options={[
              { value: 'ttb', label: 'Hepar: Tidak teraba' },
              { value: '1 jbak', label: 'Hepar: 1 jari b.a.k' },
              { value: '2 jbak', label: 'Hepar: 2 jari b.a.k' },
              { value: '3 jbak', label: 'Hepar: 3 jari b.a.k' },
              { value: '4 jbak', label: 'Hepar: 4 jari b.a.k' },
            ]}
          />
          <CustomSelect
            value={state.abd_lien_teraba ? state.abd_lien_schuffner || 'S I' : 'ttb'}
            onChange={(val) =>
              onUpdateState((p) => ({
                ...p,
                abd_lien_teraba: val !== 'ttb',
                abd_lien_schuffner: val === 'ttb' ? undefined : val,
              }))
            }
            ariaLabel="Ukuran Lien Schuffner"
            buttonClassName={`w-full h-9 text-xs font-semibold border rounded-xl px-2.5 ${
              state.abd_lien_teraba
                ? 'bg-rose-50 text-rose-700 border-rose-300'
                : 'bg-slate-50 text-slate-700 border-slate-200'
            }`}
            options={[
              { value: 'ttb', label: 'Lien: Tidak teraba' },
              { value: 'S I', label: 'Lien: Schuffner I' },
              { value: 'S II', label: 'Lien: Schuffner II' },
              { value: 'S III', label: 'Lien: Schuffner III' },
              { value: 'S IV', label: 'Lien: Schuffner IV' },
              { value: 'S V', label: 'Lien: Schuffner V' },
              { value: 'S VI', label: 'Lien: Schuffner VI' },
              { value: 'S VII', label: 'Lien: Schuffner VII' },
              { value: 'S VIII', label: 'Lien: Schuffner VIII' },
            ]}
          />
        </div>
      </div>
    )
  }

  if (regionId === 'punggung') {
    const PROV_OPTIONS: { value: ProvokasiPunggungId; label: string }[] = [
      { value: 'lasegue', label: 'Lasegue' },
      { value: 'bragard', label: 'Bragard' },
      { value: 'sicard', label: 'Sicard' },
      { value: 'patrick', label: 'Patrick' },
      { value: 'contra_patrick', label: 'Contra-Patrick' },
    ]
    const activeProvs = PROV_OPTIONS.filter((opt) => {
      const e = state.prov_punggung?.[opt.value]
      return Boolean(e && (e.kanan || e.kiri))
    })

    const addProvokasi = () => {
      const nextOpt = PROV_OPTIONS.find((opt) => {
        const e = state.prov_punggung?.[opt.value]
        return !e || (!e.kanan && !e.kiri)
      })
      if (!nextOpt) return
      onUpdateState((p) => ({
        ...p,
        prov_punggung: {
          ...(p.prov_punggung || {}),
          [nextOpt.value]: { kanan: true, kiri: false },
        },
      }))
    }

    const SPECIAL_TESTS: { value: SpecialNeuroTestName; label: string }[] = [
      { value: 'Beevor Sign', label: 'Beevor Sign' },
      { value: 'Hoover Sign', label: 'Hoover Sign' },
      { value: 'Lhermitte Sign', label: 'Lhermitte Sign' },
      { value: 'Romberg Test', label: 'Romberg Test' },
      { value: 'Tes Jari-Hidung', label: 'Tes Jari-Hidung' },
      { value: 'Disdiadokokinesia', label: 'Disdiadokokinesia' },
      { value: 'Tes Tumit-Lutut', label: 'Tes Tumit-Lutut' },
    ]
    const specialList = state.special_neuro_tests || []
    const addSpecialTest = () => {
      const used = new Set(specialList.map((t) => t.name))
      const nextName = SPECIAL_TESTS.find((o) => !used.has(o.value))?.value || 'Romberg Test'
      const nextEntry: SpecialNeuroTestEntry = {
        id: crypto.randomUUID(),
        name: nextName,
        side: 'Bilat',
        result: '+',
      }
      onUpdateState((p) => ({
        ...p,
        special_neuro_tests: [...(p.special_neuro_tests || []), nextEntry],
      }))
    }

    return (
      <div className="space-y-3">
        <div className="space-y-1.5">
          <span className="text-xs font-bold text-slate-700 block">Vertebra &amp; Ginjal</span>
          <div className="flex flex-wrap gap-1.5">
            {toggleBtn(
              `Gibbus: ${state.vert_gibbus ? '(+)' : '(-)'}`,
              !!state.vert_gibbus,
              () => onUpdateState((p) => ({ ...p, vert_gibbus: !p.vert_gibbus })),
              true,
              'gibbus'
            )}
            {toggleBtn(
              `Skoliosis: ${state.vert_skoliosis ? '(+)' : '(-)'}`,
              !!state.vert_skoliosis,
              () => onUpdateState((p) => ({ ...p, vert_skoliosis: !p.vert_skoliosis })),
              true,
              'skoliosis'
            )}
            {toggleBtn(
              `Nyeri Spinosus: ${state.vert_nyeri_spinosus ? '(+)' : '(-)'}`,
              !!state.vert_nyeri_spinosus,
              () => onUpdateState((p) => ({ ...p, vert_nyeri_spinosus: !p.vert_nyeri_spinosus })),
              true,
              'spinosus'
            )}
            {toggleBtn(
              `CVA D: ${state.uro_cva_kanan ? '(+)' : '(-)'}`,
              !!state.uro_cva_kanan,
              () => onUpdateState((p) => ({ ...p, uro_cva_kanan: !p.uro_cva_kanan })),
              true,
              'cva-d'
            )}
            {toggleBtn(
              `CVA S: ${state.uro_cva_kiri ? '(+)' : '(-)'}`,
              !!state.uro_cva_kiri,
              () => onUpdateState((p) => ({ ...p, uro_cva_kiri: !p.uro_cva_kiri })),
              true,
              'cva-s'
            )}
            {toggleBtn(
              `Ballottement: ${state.uro_ballottement ? '(+)' : '(-)'}`,
              !!state.uro_ballottement,
              () => onUpdateState((p) => ({ ...p, uro_ballottement: !p.uro_ballottement })),
              true,
              'ballot'
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700">Tes Provokasi</span>
            {activeProvs.length < PROV_OPTIONS.length && (
              <button
                type="button"
                onClick={addProvokasi}
                className="text-xs font-semibold text-primary hover:underline cursor-pointer"
              >
                + Tambah
              </button>
            )}
          </div>
          {activeProvs.length === 0 ? (
            <p className="text-xs text-slate-500">Dalam batas normal</p>
          ) : (
            <div className="space-y-1.5">
              {activeProvs.map((opt) => {
                const entry = state.prov_punggung?.[opt.value] || {}
                const sideVal = entry.kanan && entry.kiri ? 'bilat' : entry.kanan ? 'd' : 's'
                return (
                  <div key={opt.value} className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] gap-1.5 items-center">
                    <CustomSelect
                      value={opt.value}
                      onChange={(newKey) => {
                        const targetKey = newKey as ProvokasiPunggungId
                        if (targetKey === opt.value) return
                        onUpdateState((p) => {
                          const nextProv = { ...(p.prov_punggung || {}) }
                          const curVal = nextProv[opt.value] || { kanan: true, kiri: false }
                          delete nextProv[opt.value]
                          nextProv[targetKey] = curVal
                          return { ...p, prov_punggung: nextProv }
                        })
                      }}
                      ariaLabel="Pilih Tes Provokasi"
                      buttonClassName="w-full h-9 text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-300 rounded-xl px-2.5"
                      options={PROV_OPTIONS}
                    />
                    <CustomSelect
                      value={sideVal}
                      onChange={(sVal) =>
                        onUpdateState((p) => ({
                          ...p,
                          prov_punggung: {
                            ...(p.prov_punggung || {}),
                            [opt.value]: {
                              kanan: sVal === 'd' || sVal === 'bilat',
                              kiri: sVal === 's' || sVal === 'bilat',
                            },
                          },
                        }))
                      }
                      ariaLabel="Sisi Tes Provokasi"
                      buttonClassName="w-full h-9 text-xs font-semibold bg-white border border-slate-200 rounded-xl px-2.5"
                      options={[
                        { value: 'd', label: 'D (+)' },
                        { value: 's', label: 'S (+)' },
                        { value: 'bilat', label: 'Bilat (+)' },
                      ]}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateState((p) => {
                          const nextProv = { ...(p.prov_punggung || {}) }
                          delete nextProv[opt.value]
                          return { ...p, prov_punggung: nextProv }
                        })
                      }
                      aria-label={`Hapus ${opt.label}`}
                      title="Hapus"
                      className="size-9 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-bold text-slate-700 block">Sensorik</span>
          <div className="flex flex-wrap gap-1.5">
            <CustomSelect
              value={state.sensorik_tipe}
              onChange={(val) =>
                onUpdateState((p) => ({ ...p, sensorik_tipe: val as PemfisState['sensorik_tipe'] }))
              }
              ariaLabel="Status Sensorik"
              className="flex-1 min-w-[180px]"
              buttonClassName={`w-full h-9 text-xs font-semibold border rounded-xl px-2.5 ${
                state.sensorik_tipe !== 'normal'
                  ? 'bg-rose-50 text-rose-700 border-rose-300'
                  : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
              options={[
                { value: 'normal', label: 'Sensorik: Normal' },
                { value: 'hemi_kanan', label: 'Hemihipestesi Dextra' },
                { value: 'hemi_kiri', label: 'Hemihipestesi Sinistra' },
                { value: 'parahipestesi', label: 'Parahipestesi (Dermatom)' },
                { value: 'glove_stocking', label: 'Glove & Stocking' },
              ]}
            />
            {state.sensorik_tipe === 'parahipestesi' && (
              <input
                type="text"
                value={state.sensorik_level || ''}
                onChange={(e) => onUpdateState((p) => ({ ...p, sensorik_level: e.target.value }))}
                placeholder="Level (mis. T10)"
                className="w-28 h-9 text-xs bg-white border border-slate-200 rounded-xl px-2.5 outline-none focus:border-primary"
              />
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-bold text-slate-700 block">Otonom &amp; Sakral</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            <CustomSelect
              value={state.ans_bak || 'normal'}
              onChange={(val) => onUpdateState((p) => ({ ...p, ans_bak: val as PemfisState['ans_bak'] }))}
              ariaLabel="Fungsi BAK"
              buttonClassName={`w-full h-9 text-xs font-semibold border rounded-xl px-2.5 ${
                state.ans_bak && state.ans_bak !== 'normal'
                  ? 'bg-rose-50 text-rose-700 border-rose-300'
                  : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
              options={[
                { value: 'normal', label: 'BAK: Normal' },
                { value: 'retensi', label: 'BAK: Retensi' },
                { value: 'inkontinensia', label: 'BAK: Inkontinensia' },
                { value: 'kateter', label: 'BAK: Kateter' },
              ]}
            />
            <CustomSelect
              value={state.ans_bab || 'normal'}
              onChange={(val) => onUpdateState((p) => ({ ...p, ans_bab: val as PemfisState['ans_bab'] }))}
              ariaLabel="Fungsi BAB"
              buttonClassName={`w-full h-9 text-xs font-semibold border rounded-xl px-2.5 ${
                state.ans_bab && state.ans_bab !== 'normal'
                  ? 'bg-rose-50 text-rose-700 border-rose-300'
                  : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
              options={[
                { value: 'normal', label: 'BAB: Normal' },
                { value: 'inkontinensia', label: 'BAB: Inkontinensia' },
                { value: 'konstipasi', label: 'BAB: Konstipasi' },
              ]}
            />
            <CustomSelect
              value={state.ans_perspirasi || 'normal'}
              onChange={(val) => onUpdateState((p) => ({ ...p, ans_perspirasi: val as PemfisState['ans_perspirasi'] }))}
              ariaLabel="Perspirasi"
              buttonClassName={`w-full h-9 text-xs font-semibold border rounded-xl px-2.5 ${
                state.ans_perspirasi && state.ans_perspirasi !== 'normal'
                  ? 'bg-rose-50 text-rose-700 border-rose-300'
                  : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
              options={[
                { value: 'normal', label: 'Perspirasi: Normal' },
                { value: 'hipohidrosis', label: 'Hipohidrosis' },
                { value: 'hiperhidrosis', label: 'Hiperhidrosis' },
              ]}
            />
            <CustomSelect
              value={state.ans_tsa || 'normal'}
              onChange={(val) => onUpdateState((p) => ({ ...p, ans_tsa: val as PemfisState['ans_tsa'] }))}
              ariaLabel="Tonus Sfingter Ani"
              buttonClassName={`w-full h-9 text-xs font-semibold border rounded-xl px-2.5 ${
                state.ans_tsa && state.ans_tsa !== 'normal'
                  ? 'bg-rose-50 text-rose-700 border-rose-300'
                  : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
              options={[
                { value: 'normal', label: 'TSA: Normal' },
                { value: 'menurun', label: 'TSA: Menurun' },
              ]}
            />
            <CustomSelect
              value={state.ans_bcr || 'normal'}
              onChange={(val) => onUpdateState((p) => ({ ...p, ans_bcr: val as PemfisState['ans_bcr'] }))}
              ariaLabel="Refleks Bulbocavernosus"
              buttonClassName={`w-full h-9 text-xs font-semibold border rounded-xl px-2.5 ${
                state.ans_bcr && state.ans_bcr !== 'normal'
                  ? 'bg-rose-50 text-rose-700 border-rose-300'
                  : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
              options={[
                { value: 'normal', label: 'BCR: Normal' },
                { value: 'menurun', label: 'BCR: Menurun / (-)' },
              ]}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700">Tes Khusus Neurologi</span>
            <button
              type="button"
              onClick={addSpecialTest}
              className="text-xs font-semibold text-primary hover:underline cursor-pointer"
            >
              + Tambah
            </button>
          </div>
          {specialList.length === 0 ? (
            <p className="text-xs text-slate-500">Dalam batas normal</p>
          ) : (
            <div className="space-y-1.5">
              {specialList.map((st) => (
                <div key={st.id} className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_auto] gap-1.5 items-center">
                  <CustomSelect
                    value={st.name}
                    onChange={(val) =>
                      onUpdateState((p) => ({
                        ...p,
                        special_neuro_tests: (p.special_neuro_tests || []).map((x) =>
                          x.id === st.id ? { ...x, name: val as SpecialNeuroTestName } : x
                        ),
                      }))
                    }
                    ariaLabel="Pilih Tes Khusus"
                    buttonClassName="w-full h-9 text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-300 rounded-xl px-2"
                    options={SPECIAL_TESTS}
                  />
                  <CustomSelect
                    value={st.side || 'Bilat'}
                    onChange={(val) =>
                      onUpdateState((p) => ({
                        ...p,
                        special_neuro_tests: (p.special_neuro_tests || []).map((x) =>
                          x.id === st.id ? { ...x, side: val as 'D' | 'S' | 'Bilat' } : x
                        ),
                      }))
                    }
                    ariaLabel="Sisi"
                    buttonClassName="w-full h-9 text-xs font-semibold bg-white border border-slate-200 rounded-xl px-2"
                    options={[
                      { value: 'Bilat', label: 'Bilat' },
                      { value: 'D', label: 'D' },
                      { value: 'S', label: 'S' },
                    ]}
                  />
                  <CustomSelect
                    value={st.result}
                    onChange={(val) =>
                      onUpdateState((p) => ({
                        ...p,
                        special_neuro_tests: (p.special_neuro_tests || []).map((x) =>
                          x.id === st.id ? { ...x, result: val } : x
                        ),
                      }))
                    }
                    ariaLabel="Hasil Tes Khusus"
                    buttonClassName="w-full h-9 text-xs font-semibold bg-white border border-slate-200 rounded-xl px-2"
                    options={[
                      { value: '+', label: 'Pos (+)' },
                      { value: 'Terganggu', label: 'Terganggu' },
                      { value: '-', label: 'Neg (-)' },
                    ]}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateState((p) => ({
                        ...p,
                        special_neuro_tests: (p.special_neuro_tests || []).filter((x) => x.id !== st.id),
                      }))
                    }
                    aria-label={`Hapus ${st.name}`}
                    title="Hapus"
                    className="size-9 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    )
  }

  if (regionId.startsWith('ekstremitas_')) {
    const extId = regionId as
      | 'ekstremitas_atas_kanan'
      | 'ekstremitas_atas_kiri'
      | 'ekstremitas_bawah_kanan'
      | 'ekstremitas_bawah_kiri'
    const isUpper = extId.startsWith('ekstremitas_atas_')
    const isDextra = extId.endsWith('_kanan')
    const modKeyMap = {
      ekstremitas_atas_kanan: 'sk',
      ekstremitas_atas_kiri: 'ski',
      ekstremitas_bawah_kanan: 'ik',
      ekstremitas_bawah_kiri: 'iki',
    } as const
    const modKey = modKeyMap[extId]
    const motorikKey = `motorik_${modKey}` as const
    const currentScore = state[motorikKey]
    const currentMod = state.motorik_mod?.[modKey]
    const activeMotorikLabel = currentScore === 4 && currentMod ? `4${currentMod}` : String(currentScore)

    const MOTORIK_GRADES: { label: string; score: number; mod?: '-' | '+' }[] = [
      { label: '0', score: 0 },
      { label: '1', score: 1 },
      { label: '2', score: 2 },
      { label: '3', score: 3 },
      { label: '4-', score: 4, mod: '-' },
      { label: '4', score: 4 },
      { label: '4+', score: 4, mod: '+' },
      { label: '5', score: 5 },
    ]

    const REFLEX_OPTS = [
      { value: '0', label: '0' },
      { value: '+1', label: '+1' },
      { value: '+2', label: '+2' },
      { value: '+3', label: '+3' },
      { value: '+4', label: '+4' },
    ]
    const r1Key = isUpper ? (isDextra ? 'bpr_kanan' : 'bpr_kiri') : isDextra ? 'kpr_kanan' : 'kpr_kiri'
    const r2Key = isUpper ? (isDextra ? 'tpr_kanan' : 'tpr_kiri') : isDextra ? 'apr_kanan' : 'apr_kiri'
    const r1Label = isUpper ? 'Biceps' : 'Patella'
    const r2Label = isUpper ? 'Triceps' : 'Achilles'

    const pState = state.extremity_perf?.[extId]
    const akralDingin = pState?.akralDingin ?? (!isUpper && !state.akral_hangat)
    const crtLambat = pState?.crtLambat ?? (!isUpper && !state.crt_cepat)
    const hasEdema = pState?.edema ?? (!isUpper && state.edema_ekstremitas)
    const edemaVal: 'none' | 'pitting' | 'non-pitting' = hasEdema
      ? pState?.edemaType || 'pitting'
      : 'none'

    const setEdemaType = (val: 'none' | 'pitting' | 'non-pitting') => {
      onUpdateState((p) => {
        const curExt = p.extremity_perf?.[extId] || {}
        const nextPerf = {
          ...(p.extremity_perf || {}),
          [extId]: {
            ...curExt,
            edema: val !== 'none',
            edemaType: val === 'none' ? undefined : val,
          },
        }
        const anyEdema = Object.values(nextPerf).some((x) => x?.edema)
        return {
          ...p,
          extremity_perf: nextPerf,
          edema_ekstremitas: anyEdema,
        }
      })
    }

    const togglePerf = (field: 'akralDingin' | 'crtLambat') => {
      onUpdateState((p) => {
        const curExt = p.extremity_perf?.[extId] || {}
        const curVal =
          field === 'akralDingin'
            ? curExt.akralDingin ?? (!isUpper && !p.akral_hangat)
            : curExt.crtLambat ?? (!isUpper && !p.crt_cepat)
        const nextPerf = {
          ...(p.extremity_perf || {}),
          [extId]: { ...curExt, [field]: !curVal },
        }
        const anyDingin = Object.values(nextPerf).some((x) => x?.akralDingin)
        const anyLambat = Object.values(nextPerf).some((x) => x?.crtLambat)
        return {
          ...p,
          extremity_perf: nextPerf,
          akral_hangat: !anyDingin,
          crt_cepat: !anyLambat,
        }
      })
    }

    return (
      <div className="space-y-3">
        <div className="space-y-1.5">
          <span className="text-xs font-bold text-slate-700 block">Kekuatan Motorik</span>
          <div className="grid grid-cols-4 gap-1.5">
            {MOTORIK_GRADES.map((g) => (
              <button
                key={g.label}
                type="button"
                onClick={() =>
                  onUpdateState((p) => {
                    const nextMod = { ...(p.motorik_mod || {}) }
                    if (g.mod) nextMod[modKey] = g.mod
                    else delete nextMod[modKey]
                    return { ...p, [motorikKey]: g.score, motorik_mod: nextMod }
                  })
                }
                className={`py-2 min-h-[38px] rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  activeMotorikLabel === g.label
                    ? 'bg-primary text-white shadow-2xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-bold text-slate-700 block">Tonus</span>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'normotonus', label: 'Normotonus' },
                { id: 'spastik', label: 'Spastik' },
                { id: 'hipotonus', label: 'Hipotonus' },
                { id: 'rigid', label: 'Rigid' },
              ] as const
            ).map((t) => {
              const currentLimbTonus = state.tonus_per_regio?.[extId] ?? state.tonus
              return toggleBtn(
                t.label,
                currentLimbTonus === t.id,
                () =>
                  onUpdateState((p) => {
                    const nextPerRegio = {
                      ekstremitas_atas_kanan: p.tonus_per_regio?.ekstremitas_atas_kanan ?? p.tonus,
                      ekstremitas_atas_kiri: p.tonus_per_regio?.ekstremitas_atas_kiri ?? p.tonus,
                      ekstremitas_bawah_kanan: p.tonus_per_regio?.ekstremitas_bawah_kanan ?? p.tonus,
                      ekstremitas_bawah_kiri: p.tonus_per_regio?.ekstremitas_bawah_kiri ?? p.tonus,
                      [extId]: t.id,
                    }
                    const summaryTonus =
                      Object.values(nextPerRegio).find((v) => v !== 'normotonus') || 'normotonus'
                    return {
                      ...p,
                      tonus_per_regio: nextPerRegio,
                      tonus: summaryTonus,
                    }
                  }),
                t.id !== 'normotonus',
                t.id
              )
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-bold text-slate-700 block">Refleks Fisiologis</span>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-slate-600 shrink-0">{r1Label}</span>
              <CustomSelect
                value={state[r1Key]}
                onChange={(val) => onUpdateState((p) => ({ ...p, [r1Key]: val }))}
                ariaLabel={`Refleks ${r1Label}`}
                className="flex-1 min-w-0"
                buttonClassName={`w-full h-9 text-xs font-semibold border rounded-xl px-2.5 ${
                  state[r1Key] !== '+2'
                    ? 'bg-rose-50 text-rose-700 border-rose-300'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
                options={REFLEX_OPTS}
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-slate-600 shrink-0">{r2Label}</span>
              <CustomSelect
                value={state[r2Key]}
                onChange={(val) => onUpdateState((p) => ({ ...p, [r2Key]: val }))}
                ariaLabel={`Refleks ${r2Label}`}
                className="flex-1 min-w-0"
                buttonClassName={`w-full h-9 text-xs font-semibold border rounded-xl px-2.5 ${
                  state[r2Key] !== '+2'
                    ? 'bg-rose-50 text-rose-700 border-rose-300'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
                options={REFLEX_OPTS}
              />
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-bold text-slate-700 block">Refleks Patologis</span>
          <div className="flex flex-wrap gap-1.5">
            {isUpper ? (
              toggleBtn(
                `Hoffman-Tromner: ${(isDextra ? state.hoffman_kanan : state.hoffman_kiri) ? '(+)' : '(-)'}`,
                isDextra ? state.hoffman_kanan : state.hoffman_kiri,
                () =>
                  onUpdateState((p) =>
                    isDextra ? { ...p, hoffman_kanan: !p.hoffman_kanan } : { ...p, hoffman_kiri: !p.hoffman_kiri }
                  ),
                true,
                'hoffman'
              )
            ) : (
              <>
                {toggleBtn(
                  `Babinski: ${(isDextra ? state.babinski_kanan : state.babinski_kiri) ? '(+)' : '(-)'}`,
                  isDextra ? state.babinski_kanan : state.babinski_kiri,
                  () =>
                    onUpdateState((p) =>
                      isDextra ? { ...p, babinski_kanan: !p.babinski_kanan } : { ...p, babinski_kiri: !p.babinski_kiri }
                    ),
                  true,
                  'babinski'
                )}
                {toggleBtn(
                  `Chaddock: ${(isDextra ? state.chaddock_kanan : state.chaddock_kiri) ? '(+)' : '(-)'}`,
                  isDextra ? state.chaddock_kanan : state.chaddock_kiri,
                  () =>
                    onUpdateState((p) =>
                      isDextra ? { ...p, chaddock_kanan: !p.chaddock_kanan } : { ...p, chaddock_kiri: !p.chaddock_kiri }
                    ),
                  true,
                  'chaddock'
                )}
              </>
            )}
          </div>
        </div>

        {isUpper && (
          <div className="space-y-1.5">
            <span className="text-xs font-bold text-slate-700 block">Saraf Tepi &amp; Gerak</span>
            <div className="flex flex-wrap items-center gap-1.5">
              <CustomSelect
                value={state.tremor || 'tidak_ada'}
                onChange={(val) =>
                  onUpdateState((p) => ({ ...p, tremor: val as PemfisState['tremor'] }))
                }
                ariaLabel="Jenis Tremor"
                buttonClassName={`h-9 text-xs font-semibold border rounded-xl px-2.5 ${
                  state.tremor && state.tremor !== 'tidak_ada'
                    ? 'bg-rose-50 text-rose-700 border-rose-300'
                    : 'bg-slate-50 text-slate-600 border-slate-200'
                }`}
                options={[
                  { value: 'tidak_ada', label: 'Tremor: (-)' },
                  { value: 'resting', label: 'Tremor: Resting' },
                  { value: 'postural', label: 'Tremor: Postural' },
                  { value: 'action', label: 'Tremor: Action' },
                ]}
              />
              {toggleBtn(
                `Tinel: ${(isDextra ? state.tinel_kanan : state.tinel_kiri) ? '(+)' : '(-)'}`,
                Boolean(isDextra ? state.tinel_kanan : state.tinel_kiri),
                () =>
                  onUpdateState((p) =>
                    isDextra ? { ...p, tinel_kanan: !p.tinel_kanan } : { ...p, tinel_kiri: !p.tinel_kiri }
                  ),
                true,
                'tinel'
              )}
              {toggleBtn(
                `Phalen: ${(isDextra ? state.phalen_kanan : state.phalen_kiri) ? '(+)' : '(-)'}`,
                Boolean(isDextra ? state.phalen_kanan : state.phalen_kiri),
                () =>
                  onUpdateState((p) =>
                    isDextra ? { ...p, phalen_kanan: !p.phalen_kanan } : { ...p, phalen_kiri: !p.phalen_kiri }
                  ),
                true,
                'phalen'
              )}
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <span className="text-xs font-bold text-slate-700 block">Akral, CRT &amp; Edema</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {toggleBtn(
              akralDingin ? 'Akral: Dingin' : 'Akral: Hangat',
              akralDingin,
              () => togglePerf('akralDingin'),
              true,
              'akral'
            )}
            {toggleBtn(
              crtLambat ? 'CRT > 2s' : 'CRT < 2s',
              crtLambat,
              () => togglePerf('crtLambat'),
              true,
              'crt'
            )}
            <CustomSelect
              value={edemaVal}
              onChange={(val) => setEdemaType(val as 'none' | 'pitting' | 'non-pitting')}
              ariaLabel="Status Edema"
              buttonClassName={`h-9 text-xs font-semibold border rounded-xl px-2.5 ${
                edemaVal !== 'none'
                  ? 'bg-rose-50 text-rose-700 border-rose-300'
                  : 'bg-slate-50 text-slate-600 border-slate-200'
              }`}
              options={[
                { value: 'none', label: 'Edema: (-)' },
                { value: 'pitting', label: 'Edema: Pitting (+)' },
                { value: 'non-pitting', label: 'Edema: Non-pitting (+)' },
              ]}
            />
          </div>
        </div>
      </div>
    )
  }

  return null
}
