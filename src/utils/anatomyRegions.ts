import type { PemfisState, LokalisMarker, ProvokasiPunggungId, ClinicalScoreKey } from './pemfisParser'

export type AnatomyRegionId =
  | 'kepala_neuro'
  | 'leher'
  | 'paru'
  | 'jantung'
  | 'abdomen'
  | 'ekstremitas_atas_kanan'
  | 'ekstremitas_atas_kiri'
  | 'ekstremitas_bawah_kanan'
  | 'ekstremitas_bawah_kiri'
  | 'punggung'

export interface AnatomyRegionMeta {
  id: AnatomyRegionId
  label: string
  shortLabel: string
  view: 'anterior' | 'posterior' | 'both'
  xPct: number
  yPct: number
  backXPct?: number
  backYPct?: number
  zoomScale: number
  organIds?: string[]
  backGroups?: { group: string; side?: 'left' | 'right' | null }[]
}

export const ANATOMY_REGIONS: AnatomyRegionMeta[] = [
  {
    id: 'kepala_neuro',
    label: 'Kepala, Mata & N. Cranialis',
    shortLabel: 'Kepala',
    view: 'both',
    xPct: 50,
    yPct: 7,
    backXPct: 50,
    backYPct: 7,
    zoomScale: 2.3,
    organIds: ['UBERON_0000955'],
    backGroups: [{ group: 'head' }, { group: 'hair' }],
  },
  {
    id: 'leher',
    label: 'Leher & Meningeal',
    shortLabel: 'Leher',
    view: 'both',
    xPct: 50,
    yPct: 16,
    backXPct: 50,
    backYPct: 15,
    zoomScale: 2.3,
    backGroups: [{ group: 'neck' }],
  },
  {
    id: 'paru',
    label: 'Toraks & Paru (Pulmo)',
    shortLabel: 'Paru',
    view: 'both',
    xPct: 41,
    yPct: 26,
    backXPct: 42,
    backYPct: 26,
    zoomScale: 2.1,
    organIds: ['UBERON_0002048'],
    backGroups: [{ group: 'upper-back' }],
  },
  {
    id: 'jantung',
    label: 'Jantung (Cor)',
    shortLabel: 'Jantung',
    view: 'anterior',
    xPct: 54,
    yPct: 29,
    zoomScale: 2.3,
    organIds: ['UBERON_0000948'],
  },
  {
    id: 'abdomen',
    label: 'Abdomen & Visera',
    shortLabel: 'Abdomen',
    view: 'anterior',
    xPct: 50,
    yPct: 40,
    zoomScale: 2.1,
    organIds: ['UBERON_0002107', 'UBERON_0000945', 'UBERON_0001155', 'UBERON_0002108'],
  },
  {
    id: 'punggung',
    label: 'Punggung, Vertebra & Ginjal',
    shortLabel: 'Punggung',
    view: 'posterior',
    xPct: 50,
    yPct: 38,
    backXPct: 50,
    backYPct: 38,
    zoomScale: 2.0,
    organIds: ['UBERON_0002113', 'UBERON_0002240'],
    backGroups: [{ group: 'lower-back' }, { group: 'gluteal' }],
  },
  {
    id: 'ekstremitas_atas_kanan',
    label: 'Ekstremitas Atas Dextra',
    shortLabel: 'Lengan D',
    view: 'both',
    xPct: 28,
    yPct: 36,
    backXPct: 72,
    backYPct: 36,
    zoomScale: 2.0,
    backGroups: [
      { group: 'deltoids', side: 'right' },
      { group: 'triceps', side: 'right' },
      { group: 'forearm', side: 'right' },
      { group: 'hands', side: 'right' },
    ],
  },
  {
    id: 'ekstremitas_atas_kiri',
    label: 'Ekstremitas Atas Sinistra',
    shortLabel: 'Lengan S',
    view: 'both',
    xPct: 72,
    yPct: 36,
    backXPct: 28,
    backYPct: 36,
    zoomScale: 2.0,
    backGroups: [
      { group: 'deltoids', side: 'left' },
      { group: 'triceps', side: 'left' },
      { group: 'forearm', side: 'left' },
      { group: 'hands', side: 'left' },
    ],
  },
  {
    id: 'ekstremitas_bawah_kanan',
    label: 'Ekstremitas Bawah Dextra',
    shortLabel: 'Tungkai D',
    view: 'both',
    xPct: 40,
    yPct: 68,
    backXPct: 61,
    backYPct: 68,
    zoomScale: 1.85,
    backGroups: [
      { group: 'hamstring', side: 'right' },
      { group: 'calves', side: 'right' },
      { group: 'feet', side: 'right' },
    ],
  },
  {
    id: 'ekstremitas_bawah_kiri',
    label: 'Ekstremitas Bawah Sinistra',
    shortLabel: 'Tungkai S',
    view: 'both',
    xPct: 60,
    yPct: 68,
    backXPct: 39,
    backYPct: 68,
    zoomScale: 1.85,
    backGroups: [
      { group: 'hamstring', side: 'left' },
      { group: 'calves', side: 'left' },
      { group: 'feet', side: 'left' },
    ],
  },
]

export interface RegionFindingItem {
  label: string
  value: string
  abnormal: boolean
}

export interface RegionEvaluation {
  meta: AnatomyRegionMeta
  abnormal: boolean
  positiveFindings: string[]
  items: RegionFindingItem[]
  markers: LokalisMarker[]
}

export function mapMarkerToRegion(m: LokalisMarker): AnatomyRegionId {
  const r = (m.region || '').toLowerCase()
  if (r.includes('kepala') || r.includes('wajah')) return 'kepala_neuro'
  if (r.includes('leher')) return 'leher'
  if (r.includes('thorax') || r.includes('dada')) return 'paru'
  if (r.includes('abdomen') || r.includes('perut')) return 'abdomen'
  if (r.includes('punggung') || r.includes('pelvis') || r.includes('gluteal')) return 'punggung'
  if (r.includes('superior') && r.includes('dextra')) return 'ekstremitas_atas_kanan'
  if (r.includes('superior') && r.includes('sinistra')) return 'ekstremitas_atas_kiri'
  if (r.includes('inferior') && r.includes('dextra')) return 'ekstremitas_bawah_kanan'
  if (r.includes('inferior') && r.includes('sinistra')) return 'ekstremitas_bawah_kiri'
  if (m.y < 16) return 'kepala_neuro'
  if (m.y < 23) return 'leher'
  if (m.y < 40 && m.x >= 32 && m.x <= 68) return m.view === 'posterior' ? 'punggung' : 'paru'
  if (m.y < 55 && m.x >= 32 && m.x <= 68) return m.view === 'posterior' ? 'punggung' : 'abdomen'
  return m.x < 50
    ? (m.view === 'anterior' ? 'ekstremitas_bawah_kanan' : 'ekstremitas_bawah_kiri')
    : (m.view === 'anterior' ? 'ekstremitas_bawah_kiri' : 'ekstremitas_bawah_kanan')
}

export function evaluateAnatomyRegions(state: PemfisState): Record<AnatomyRegionId, RegionEvaluation> {
  const markersByRegion: Record<AnatomyRegionId, LokalisMarker[]> = {
    kepala_neuro: [],
    leher: [],
    paru: [],
    jantung: [],
    abdomen: [],
    punggung: [],
    ekstremitas_atas_kanan: [],
    ekstremitas_atas_kiri: [],
    ekstremitas_bawah_kanan: [],
    ekstremitas_bawah_kiri: [],
  }
  for (const m of state.markers || []) {
    markersByRegion[mapMarkerToRegion(m)].push(m)
  }

  const mkMarkerFindings = (list: LokalisMarker[]) =>
    list.map((m) => `${m.jenis}${m.catatan ? `: ${m.catatan}` : ''} (${m.region})`)

  const result = {} as Record<AnatomyRegionId, RegionEvaluation>

  for (const meta of ANATOMY_REGIONS) {
    const items: RegionFindingItem[] = []
    const pos: string[] = []
    const rMarkers = markersByRegion[meta.id]

    if (meta.id === 'kepala_neuro') {
      const cnList = state.cranial_nerves || []
      if (cnList.length > 0) {
        for (const cn of cnList) {
          const val = `${cn.lesionType} ${cn.side}`
          items.push({ label: cn.nerve, value: val, abnormal: true })
          pos.push(`${cn.nerve} (${val})`)
        }
      } else {
        const n7Abn = state.n7_wajah !== 'normal'
        const n7Map: Record<PemfisState['n7_wajah'], string> = {
          normal: 'Simetris',
          parese_dextra_sentral: 'Parese D (Sentral)',
          parese_dextra_perifer: 'Parese D (Perifer)',
          parese_sinistra_sentral: 'Parese S (Sentral)',
          parese_sinistra_perifer: 'Parese S (Perifer)',
        }
        items.push({ label: 'N. VII Wajah', value: n7Map[state.n7_wajah], abnormal: n7Abn })
        if (n7Abn) pos.push(`N.VII ${n7Map[state.n7_wajah]}`)

        const n12Abn = state.n12_lidah !== 'normal'
        const n12Label =
          state.n12_lidah === 'deviasi_kanan'
            ? 'Deviasi Dextra'
            : state.n12_lidah === 'deviasi_kiri'
            ? 'Deviasi Sinistra'
            : 'Simetris'
        items.push({ label: 'N. XII Lidah', value: n12Label, abnormal: n12Abn })
        if (n12Abn) pos.push(`Lidah ${n12Label}`)
      }

      const pupilDiff = !state.isokor || state.pupil_kanan_mm !== state.pupil_kiri_mm
      const pupilVal = `${state.pupil_kanan_mm}/${state.pupil_kiri_mm} mm (${state.isokor ? 'Isokor' : 'Anisokor'})`
      items.push({ label: 'Pupil', value: pupilVal, abnormal: pupilDiff })
      if (pupilDiff) pos.push(`Pupil ${pupilVal}`)

      const rclAbn = !state.rcl_kanan || !state.rcl_kiri
      items.push({
        label: 'RCL',
        value: `${state.rcl_kanan ? '+' : '-'}/${state.rcl_kiri ? '+' : '-'}`,
        abnormal: rclAbn,
      })
      if (rclAbn) pos.push(`RCL (${state.rcl_kanan ? '+' : '-'}/${state.rcl_kiri ? '+' : '-'})`)

      const rctlAbn = !state.rctl_kanan || !state.rctl_kiri
      items.push({
        label: 'RCTL',
        value: `${state.rctl_kanan ? '+' : '-'}/${state.rctl_kiri ? '+' : '-'}`,
        abnormal: rctlAbn,
      })
      if (rctlAbn) pos.push(`RCTL (${state.rctl_kanan ? '+' : '-'}/${state.rctl_kiri ? '+' : '-'})`)

      items.push({ label: 'Conjungtiva Anemis', value: state.ca ? '(+)' : '(-)', abnormal: state.ca })
      if (state.ca) pos.push('Anemis (+)')

      items.push({ label: 'Sklera Ikterik', value: state.si ? '(+)' : '(-)', abnormal: state.si })
      if (state.si) pos.push('Ikterik (+)')

      items.push({ label: 'Sianosis', value: state.sianosis ? '(+)' : '(-)', abnormal: state.sianosis })
      if (state.sianosis) pos.push('Sianosis (+)')

      if (state.ptosis_kanan || state.ptosis_kiri) {
        const ptVal = `${state.ptosis_kanan ? 'D(+)' : ''}${state.ptosis_kanan && state.ptosis_kiri ? ' ' : ''}${state.ptosis_kiri ? 'S(+)' : ''}`
        items.push({ label: 'Ptosis', value: ptVal, abnormal: true })
        pos.push(`Ptosis ${ptVal}`)
      }
    } else if (meta.id === 'leher') {
      items.push({ label: 'Kaku Kuduk', value: state.kaku_kuduk ? '(+)' : '(-)', abnormal: state.kaku_kuduk })
      if (state.kaku_kuduk) pos.push('Kaku kuduk (+)')

      const meningealOther = state.kernig || state.brudzinski1 || state.brudzinski2 || state.brudzinski3 || state.brudzinski4
      if (meningealOther) {
        const mList = [
          state.kernig ? 'Kernig (+)' : '',
          state.brudzinski1 ? 'Brudzinski I (+)' : '',
          state.brudzinski2 ? 'Brudzinski II (+)' : '',
          state.brudzinski3 ? 'Brudzinski III (+)' : '',
          state.brudzinski4 ? 'Brudzinski IV (+)' : '',
        ].filter(Boolean)
        items.push({ label: 'Rangsang Meningeal', value: mList.join(', '), abnormal: true })
        pos.push(...mList)
      }

      items.push({ label: 'Pembesaran KGB', value: state.kgb ? '(+)' : '(-)', abnormal: state.kgb })
      if (state.kgb) pos.push('KGB (+)')

      if (state.tiroid) {
        items.push({ label: 'Pembesaran Tiroid', value: '(+)', abnormal: true })
        pos.push('Tiroid (+)')
      }

      if (state.jvp) {
        const jvpAbn = state.jvp !== '5+2' && state.jvp !== '5-2'
        items.push({ label: 'JVP', value: `${state.jvp} cmH2O`, abnormal: jvpAbn })
        if (jvpAbn) pos.push(`JVP ${state.jvp}`)
      }
    } else if (meta.id === 'paru') {
      const perkusi = state.pulmo_perkusi || 'sonor'
      const perkusiLabel = perkusi === 'redup' ? 'Redup' : perkusi === 'hipersonor' ? 'Hipersonor' : 'Sonor'
      const perkusiAbn = perkusi !== 'sonor'
      items.push({ label: 'Perkusi', value: perkusiLabel, abnormal: perkusiAbn })
      if (perkusiAbn) pos.push(`Perkusi ${perkusiLabel}`)

      const suaraMap = {
        vesikuler: 'Vesikuler',
        bronkovesikuler: 'Bronkovesikuler',
        bronkial: 'Bronkial',
        menurun: 'Menurun',
      } as const
      const suara = state.pulmo_suara_napas
        ? suaraMap[state.pulmo_suara_napas]
        : state.pulmo_vesikuler
        ? 'Vesikuler'
        : 'Menurun'
      const suaraAbn = suara !== 'Vesikuler'
      items.push({ label: 'Suara Napas', value: suara, abnormal: suaraAbn })
      if (suaraAbn) pos.push(`Suara napas ${suara}`)

      const zMap = { d_atas: 'D Atas', d_tengah: 'D Tengah', d_bawah: 'D Bawah', s_atas: 'S Atas', s_tengah: 'S Tengah', s_bawah: 'S Bawah' } as const
      const roLocs = (Object.keys(zMap) as (keyof typeof zMap)[]).filter((z) => state.pulmo_zones?.[z]?.ro).map((z) => zMap[z])
      const whLocs = (Object.keys(zMap) as (keyof typeof zMap)[]).filter((z) => state.pulmo_zones?.[z]?.wh).map((z) => zMap[z])
      const hasRo = state.pulmo_rhonki || roLocs.length > 0
      const hasWh = state.pulmo_wheezing || whLocs.length > 0

      items.push({
        label: 'Rhonki',
        value: hasRo ? (roLocs.length ? roLocs.join(', ') : '(+)') : '(-)',
        abnormal: hasRo,
      })
      if (hasRo) pos.push(`Ro (+)${roLocs.length ? ` ${roLocs.join(', ')}` : state.pulmo_lokasi ? ` ${state.pulmo_lokasi}` : ''}`)

      items.push({
        label: 'Wheezing',
        value: hasWh ? (whLocs.length ? whLocs.join(', ') : '(+)') : '(-)',
        abnormal: hasWh,
      })
      if (hasWh) pos.push(`Wh (+)${whLocs.length ? ` ${whLocs.join(', ')}` : ''}`)

      const spo2Num = parseInt(state.spo2 || '0', 10)
      if (spo2Num > 0) {
        const spo2Abn = spo2Num < 94
        items.push({ label: 'SpO2', value: `${spo2Num}%`, abnormal: spo2Abn })
        if (spo2Abn) pos.push(`SpO2 ${spo2Num}%`)
      }
    } else if (meta.id === 'jantung') {
      const s1s2Split = state.cor_s1s2 === 'split'
      items.push({
        label: 'Bunyi Jantung',
        value: `S1/S2 ${s1s2Split ? 'Split' : 'Tunggal'} · ${state.cor_reguler ? 'Reguler' : 'Ireguler'}`,
        abnormal: !state.cor_reguler || s1s2Split,
      })
      if (!state.cor_reguler) pos.push('Cor ireguler')
      if (s1s2Split) pos.push('S1/S2 split')

      const murmurVal = state.cor_murmur
        ? `(+${state.cor_murmur_fase ? ` ${state.cor_murmur_fase}` : ''})`
        : '(-)'
      items.push({ label: 'Murmur', value: murmurVal, abnormal: state.cor_murmur })
      if (state.cor_murmur) pos.push(`Murmur ${murmurVal}`)

      const gallopTipe =
        state.cor_gallop_tipe === 'S3_S4' || (state.cor_s3 && state.cor_s4)
          ? 'S3/S4'
          : state.cor_gallop_tipe === 'S3' || state.cor_s3
          ? 'S3'
          : state.cor_gallop_tipe === 'S4' || state.cor_s4
          ? 'S4'
          : ''
      const gallopActive = state.cor_gallop || Boolean(gallopTipe)
      const gallopVal = gallopActive ? `(+${gallopTipe ? ` ${gallopTipe}` : ''})` : '(-)'
      items.push({ label: 'Gallop', value: gallopVal, abnormal: gallopActive })
      if (gallopActive) pos.push(`Gallop ${gallopVal}`)

      if (state.cor_kardiomegali) {
        items.push({ label: 'Batas Jantung', value: 'Melebar (Kardiomegali)', abnormal: true })
        pos.push('Kardiomegali')
      }

      if (state.td_systolic && state.td_diastolic) {
        const s = parseInt(state.td_systolic, 10)
        const d = parseInt(state.td_diastolic, 10)
        const tdAbn = s >= 160 || s < 90 || d >= 100
        items.push({ label: 'TD', value: `${state.td_systolic}/${state.td_diastolic} mmHg`, abnormal: tdAbn })
      }
      if (state.hr) {
        const h = parseInt(state.hr, 10)
        items.push({ label: 'Nadi (HR)', value: `${state.hr} x/m`, abnormal: h > 110 || (h > 0 && h < 55) })
      }
    } else if (meta.id === 'abdomen') {
      items.push({ label: 'Palpasi', value: state.abd_supel ? 'Supel' : 'Defans / Tegang', abnormal: !state.abd_supel })
      if (!state.abd_supel) pos.push('Abdomen defans')

      if (state.abd_meteorismus) {
        items.push({ label: 'Meteorismus', value: '(+)', abnormal: true })
        pos.push('Meteorismus (+)')
      }
      if (state.abd_asites) {
        items.push({ label: 'Asites', value: '(+)', abnormal: true })
        pos.push('Asites (+)')
      }
      if (state.abd_buli_penuh) {
        items.push({ label: 'Buli Penuh', value: '(+)', abnormal: true })
        pos.push('Buli penuh (+)')
      }

      const buLabel = state.abd_bu === 'metallic' ? 'Metallic Sound' : state.abd_bu
      items.push({ label: 'Bising Usus', value: buLabel, abnormal: state.abd_bu !== 'normal' })
      if (state.abd_bu !== 'normal') pos.push(state.abd_bu === 'metallic' ? 'Metallic sound (+)' : `BU ${state.abd_bu}`)

      const ntLocText = state.abd_nt_regions?.length
        ? state.abd_nt_regions.join(', ')
        : state.abd_nt_lokasi || ''
      items.push({
        label: 'Nyeri Tekan',
        value: state.abd_nt ? `(+)${ntLocText ? ` ${ntLocText}` : ''}` : '(-)',
        abnormal: state.abd_nt,
      })
      if (state.abd_nt) pos.push(`NT Abdomen (+)${ntLocText ? ` ${ntLocText}` : ''}`)

      if (state.abd_hepar_teraba) {
        const hVal = `Teraba${state.abd_hepar_uk ? ` (${state.abd_hepar_uk})` : ''}`
        items.push({ label: 'Hepar', value: hVal, abnormal: true })
        pos.push(`Hepar ${hVal}`)
      }
      if (state.abd_lien_teraba) {
        const lVal = `Teraba${state.abd_lien_schuffner ? ` (${state.abd_lien_schuffner})` : ''}`
        items.push({ label: 'Lien', value: lVal, abnormal: true })
        pos.push(`Lien ${lVal}`)
      }
    } else if (meta.id === 'punggung') {
      if (state.vert_gibbus) {
        items.push({ label: 'Gibbus', value: '(+)', abnormal: true })
        pos.push('Gibbus (+)')
      }
      if (state.vert_skoliosis) {
        items.push({ label: 'Skoliosis', value: '(+)', abnormal: true })
        pos.push('Skoliosis (+)')
      }
      if (state.vert_nyeri_spinosus) {
        items.push({ label: 'Nyeri Spinosus', value: '(+)', abnormal: true })
        pos.push('Nyeri tekan prosesus spinosus (+)')
      }

      const cvaAbn = !!state.uro_cva_kanan || !!state.uro_cva_kiri
      items.push({
        label: 'Nyeri Ketok CVA',
        value: `${state.uro_cva_kanan ? '+' : '-'}/${state.uro_cva_kiri ? '+' : '-'}`,
        abnormal: cvaAbn,
      })
      if (cvaAbn) pos.push(`CVA (${state.uro_cva_kanan ? '+' : '-'}/${state.uro_cva_kiri ? '+' : '-'})`)
      if (state.uro_ballottement) {
        items.push({ label: 'Ballottement Ginjal', value: '(+)', abnormal: true })
        pos.push('Ballottement (+)')
      }

      const provNames: Record<ProvokasiPunggungId, string> = {
        lasegue: 'Lasegue',
        bragard: 'Bragard',
        sicard: 'Sicard',
        patrick: 'Patrick',
        contra_patrick: 'Contra-Patrick',
      }
      for (const pk of Object.keys(provNames) as ProvokasiPunggungId[]) {
        const pEntry = state.prov_punggung?.[pk]
        if (pEntry && (pEntry.kanan || pEntry.kiri)) {
          const val = `${pEntry.kanan ? '+' : '-'}/${pEntry.kiri ? '+' : '-'}`
          items.push({ label: provNames[pk], value: val, abnormal: true })
          pos.push(`${provNames[pk]} (${val})`)
        }
      }

      const sensorikMap: Record<PemfisState['sensorik_tipe'], string> = {
        normal: 'Normal',
        hemi_kanan: 'Hemihipestesi Dextra',
        hemi_kiri: 'Hemihipestesi Sinistra',
        parahipestesi: `Parahipestesi${state.sensorik_level ? ` (${state.sensorik_level})` : ''}`,
        glove_stocking: 'Glove & Stocking',
      }
      const sensorikAbn = state.sensorik_tipe !== 'normal'
      items.push({
        label: 'Sensorik',
        value: sensorikMap[state.sensorik_tipe],
        abnormal: sensorikAbn,
      })
      if (sensorikAbn) pos.push(sensorikMap[state.sensorik_tipe])

      const bakAbn = !!state.ans_bak && state.ans_bak !== 'normal'
      const babAbn = !!state.ans_bab && state.ans_bab !== 'normal'
      const perspAbn = !!state.ans_perspirasi && state.ans_perspirasi !== 'normal'
      const tsaAbn = !!state.ans_tsa && state.ans_tsa !== 'normal'
      const bcrAbn = !!state.ans_bcr && state.ans_bcr !== 'normal'
      if (bakAbn || babAbn || perspAbn || tsaAbn || bcrAbn) {
        const ansVal = [
          bakAbn ? `BAK: ${state.ans_bak}` : '',
          babAbn ? `BAB: ${state.ans_bab}` : '',
          perspAbn ? `Perspirasi: ${state.ans_perspirasi}` : '',
          tsaAbn ? `TSA: ${state.ans_tsa}` : '',
          bcrAbn ? `BCR: ${state.ans_bcr}` : '',
        ].filter(Boolean).join(', ')
        items.push({ label: 'ANS & Sakral', value: ansVal, abnormal: true })
        pos.push(ansVal)
      }

      for (const sn of state.special_neuro_tests || []) {
        const snVal = `${sn.side ? `${sn.side}: ` : ''}${sn.result}`
        items.push({ label: sn.name, value: snVal, abnormal: true })
        pos.push(`${sn.name} (${snVal})`)
      }
    } else if (
      meta.id === 'ekstremitas_atas_kanan' ||
      meta.id === 'ekstremitas_atas_kiri' ||
      meta.id === 'ekstremitas_bawah_kanan' ||
      meta.id === 'ekstremitas_bawah_kiri'
    ) {
      const isUpper = meta.id.startsWith('ekstremitas_atas_')
      const isDextra = meta.id.endsWith('_kanan')
      const mKey = isUpper ? (isDextra ? 'sk' : 'ski') : isDextra ? 'ik' : 'iki'
      const mVal = state[`motorik_${mKey}`]
      const mMod = state.motorik_mod?.[mKey]
      const mAbn = mVal < 5 || !!mMod
      const mDisplay = mMod ? `${mVal}${mMod}/5` : `${mVal}${mVal}${mVal}${mVal}/5555`
      const sideShort = isDextra ? 'D' : 'S'
      const posLabel = `${isUpper ? 'Sup' : 'Inf'} ${sideShort}`
      items.push({ label: `Motorik ${posLabel}`, value: mDisplay, abnormal: mAbn })
      if (mAbn) pos.push(`Motorik ${posLabel} ${mVal}${mMod || ''}`)

      const limbTonus = state.tonus_per_regio?.[meta.id] ?? state.tonus
      if (limbTonus !== 'normotonus') {
        items.push({ label: 'Tonus', value: limbTonus, abnormal: true })
        pos.push(`Tonus ${limbTonus} ${posLabel}`)
      }

      if (isUpper) {
        const bpr = isDextra ? state.bpr_kanan : state.bpr_kiri
        const tpr = isDextra ? state.tpr_kanan : state.tpr_kiri
        items.push({ label: 'Biceps / Triceps', value: `${bpr}/${tpr}`, abnormal: bpr !== '+2' || tpr !== '+2' })
        const hoff = isDextra ? state.hoffman_kanan : state.hoffman_kiri
        items.push({ label: 'Hoffman-Tromner', value: hoff ? '(+)' : '(-)', abnormal: hoff })
        if (hoff) pos.push(`Hoffman ${sideShort} (+)`)

        if (state.tremor && state.tremor !== 'tidak_ada') {
          items.push({ label: 'Tremor', value: state.tremor, abnormal: true })
          pos.push(`Tremor ${state.tremor}`)
        }
        const tinel = isDextra ? state.tinel_kanan : state.tinel_kiri
        if (tinel) {
          items.push({ label: 'Tinel Sign', value: '(+)', abnormal: true })
          pos.push(`Tinel ${sideShort} (+)`)
        }
        const phalen = isDextra ? state.phalen_kanan : state.phalen_kiri
        if (phalen) {
          items.push({ label: 'Phalen Test', value: '(+)', abnormal: true })
          pos.push(`Phalen ${sideShort} (+)`)
        }
      } else {
        const kpr = isDextra ? state.kpr_kanan : state.kpr_kiri
        const apr = isDextra ? state.apr_kanan : state.apr_kiri
        items.push({ label: 'Patella / Achilles', value: `${kpr}/${apr}`, abnormal: kpr !== '+2' || apr !== '+2' })
        const bab = isDextra ? state.babinski_kanan : state.babinski_kiri
        items.push({ label: 'Babinski', value: bab ? '(+)' : '(-)', abnormal: bab })
        if (bab) pos.push(`Babinski ${sideShort} (+)`)
        const chad = isDextra ? state.chaddock_kanan : state.chaddock_kiri
        if (chad) {
          items.push({ label: 'Chaddock', value: '(+)', abnormal: true })
          pos.push(`Chaddock ${sideShort} (+)`)
        }
      }

      const pState = state.extremity_perf?.[meta.id]
      const akralDingin = pState?.akralDingin ?? (!isUpper && !state.akral_hangat)
      const crtLambat = pState?.crtLambat ?? (!isUpper && !state.crt_cepat)
      const hasEdema = pState?.edema ?? (!isUpper && state.edema_ekstremitas)
      const edemaLabel = hasEdema
        ? pState?.edemaType === 'non-pitting'
          ? 'Non-pitting (+)'
          : pState?.edemaType === 'pitting'
          ? 'Pitting (+)'
          : '(+)'
        : '(-)'

      items.push({
        label: 'Akral & CRT',
        value: `${akralDingin ? 'Dingin' : 'Hangat'} · ${crtLambat ? '>2s' : '<2s'}`,
        abnormal: akralDingin || crtLambat,
      })
      if (akralDingin) pos.push(`Akral dingin ${meta.shortLabel}`)
      if (crtLambat) pos.push(`CRT >2s ${meta.shortLabel}`)
      items.push({ label: 'Edema', value: edemaLabel, abnormal: hasEdema })
      if (hasEdema) pos.push(`Edema ${pState?.edemaType ? `${pState.edemaType} ` : ''}${meta.shortLabel} (+)`)
    }

    const regNote = state.region_notes?.[meta.id]?.trim()
    if (regNote) {
      items.push({ label: 'Catatan', value: regNote, abnormal: true })
      pos.push(regNote)
    }

    if (rMarkers.length > 0) {
      pos.push(...mkMarkerFindings(rMarkers))
    }

    const abnormal = items.some((i) => i.abnormal) || rMarkers.length > 0
    result[meta.id] = {
      meta,
      abnormal,
      positiveFindings: pos,
      items,
      markers: rMarkers,
    }
  }

  return result
}

export interface OverviewSummary {
  kuLabel: string
  gcsLabel: string
  gcsNormal: boolean
  ttv: { label: string; value: string; abnormal: boolean }[]
  scores: { key: ClinicalScoreKey; value: string; abnormal: boolean }[]
  positiveRegions: { id: AnatomyRegionId; shortLabel: string; summary: string }[]
}

function isClinicalScoreAbnormal(key: ClinicalScoreKey, rawValue: string): boolean {
  const v = rawValue.trim()
  if (!v) return false
  const numMatch = v.match(/^([+-]?\d+(?:[.,]\d+)?)/)
  const num = numMatch ? parseFloat(numMatch[1].replace(',', '.')) : NaN
  const upper = v.toUpperCase()

  switch (key) {
    case 'EWS':
    case 'NIHSS':
    case 'Graeb':
      return Number.isFinite(num) && num >= 5
    case 'ICH Score':
      return Number.isFinite(num) && num >= 2
    case 'mRS':
      return Number.isFinite(num) && num >= 3
    case 'ASPECTS':
      return Number.isFinite(num) && num > 0 && num <= 7
    case 'ABCD2':
      return Number.isFinite(num) && num >= 4
    case 'Hunt & Hess':
    case 'Fisher':
    case 'mFisher':
    case 'WFNS':
      return (Number.isFinite(num) && num >= 3) || /^(?:III|IV|V)$/.test(upper)
    case 'FOUR':
      return Number.isFinite(num) && num <= 12
    case 'qSOFA':
    case 'SOFA':
      return Number.isFinite(num) && num >= 2
    default:
      return false
  }
}

export function extractOverviewSummary(state: PemfisState): OverviewSummary {
  const gcsTotal = (typeof state.gcs_v === 'number' ? state.gcs_v : 1) + state.gcs_e + state.gcs_m
  const gcsNormal = gcsTotal >= 15 && typeof state.gcs_v === 'number'
  const kuLabel =
    gcsTotal >= 15
      ? 'Compos Mentis'
      : gcsTotal >= 13
      ? 'Apatis / Somnolen ringan'
      : gcsTotal >= 9
      ? 'Somnolen / Delirium'
      : gcsTotal >= 5
      ? 'Sopor'
      : 'Koma'

  const gcsLabel = `${state.gcs_e}${state.gcs_v}${state.gcs_m}`

  const tdSys = parseInt(state.td_systolic || '0', 10)
  const tdDia = parseInt(state.td_diastolic || '0', 10)
  const hrNum = parseInt(state.hr || '0', 10)
  const rrNum = parseInt(state.rr || '0', 10)
  const spo2Num = parseInt(state.spo2 || '0', 10)
  const suhuNum = parseFloat((state.suhu || '0').replace(',', '.'))

  const ttv = [
    {
      label: 'TD',
      value: state.td_systolic && state.td_diastolic ? `${state.td_systolic}/${state.td_diastolic}` : '—',
      abnormal: tdSys > 0 && (tdSys >= 160 || tdSys < 90 || tdDia >= 100),
    },
    {
      label: 'HR',
      value: state.hr ? `${state.hr}` : '—',
      abnormal: hrNum > 0 && (hrNum > 110 || hrNum < 55),
    },
    {
      label: 'RR',
      value: state.rr ? `${state.rr}` : '—',
      abnormal: rrNum > 0 && (rrNum > 24 || rrNum < 12),
    },
    {
      label: 'SpO2',
      value: state.spo2 ? `${state.spo2}%` : '—',
      abnormal: spo2Num > 0 && spo2Num < 94,
    },
    {
      label: 'Suhu',
      value: state.suhu ? `${state.suhu}°C` : '—',
      abnormal: suhuNum > 0 && (suhuNum >= 37.8 || suhuNum < 35.5),
    },
  ]

  const scores = (state.clinical_scores || [])
    .filter((sc) => sc.value.trim().length > 0)
    .map((sc) => ({
      key: sc.key,
      value: sc.value.trim(),
      abnormal: isClinicalScoreAbnormal(sc.key, sc.value),
    }))

  const evals = evaluateAnatomyRegions(state)
  const positiveRegions = ANATOMY_REGIONS.map((m) => evals[m.id])
    .filter((ev) => ev.abnormal && ev.positiveFindings.length > 0)
    .map((ev) => ({
      id: ev.meta.id,
      shortLabel: ev.meta.shortLabel,
      summary: ev.positiveFindings.slice(0, 2).join(' · '),
    }))

  return { kuLabel, gcsLabel, gcsNormal, ttv, scores, positiveRegions }
}

export type RegionTrendDelta = 'improved' | 'worsened' | 'same'

export function compareRegionWithPrevious(
  prev: PemfisState | null,
  curr: PemfisState
): Record<AnatomyRegionId, RegionTrendDelta> {
  const deltas = {} as Record<AnatomyRegionId, RegionTrendDelta>
  const currEval = evaluateAnatomyRegions(curr)
  if (!prev) {
    for (const m of ANATOMY_REGIONS) deltas[m.id] = 'same'
    return deltas
  }
  const prevEval = evaluateAnatomyRegions(prev)

  const gcsPrev = (typeof prev.gcs_v === 'number' ? prev.gcs_v : 1) + prev.gcs_e + prev.gcs_m
  const gcsCurr = (typeof curr.gcs_v === 'number' ? curr.gcs_v : 1) + curr.gcs_e + curr.gcs_m

  for (const m of ANATOMY_REGIONS) {
    const id = m.id
    if (id === 'kepala_neuro') {
      if (gcsCurr > gcsPrev || (prevEval[id].abnormal && !currEval[id].abnormal)) deltas[id] = 'improved'
      else if (gcsCurr < gcsPrev || (!prevEval[id].abnormal && currEval[id].abnormal)) deltas[id] = 'worsened'
      else deltas[id] = 'same'
    } else if (id === 'ekstremitas_atas_kanan') {
      if (curr.motorik_sk > prev.motorik_sk) deltas[id] = 'improved'
      else if (curr.motorik_sk < prev.motorik_sk) deltas[id] = 'worsened'
      else deltas[id] = 'same'
    } else if (id === 'ekstremitas_atas_kiri') {
      if (curr.motorik_ski > prev.motorik_ski) deltas[id] = 'improved'
      else if (curr.motorik_ski < prev.motorik_ski) deltas[id] = 'worsened'
      else deltas[id] = 'same'
    } else if (id === 'ekstremitas_bawah_kanan') {
      if (curr.motorik_ik > prev.motorik_ik || (prev.babinski_kanan && !curr.babinski_kanan)) deltas[id] = 'improved'
      else if (curr.motorik_ik < prev.motorik_ik || (!prev.babinski_kanan && curr.babinski_kanan)) deltas[id] = 'worsened'
      else deltas[id] = 'same'
    } else if (id === 'ekstremitas_bawah_kiri') {
      if (curr.motorik_iki > prev.motorik_iki || (prev.babinski_kiri && !curr.babinski_kiri)) deltas[id] = 'improved'
      else if (curr.motorik_iki < prev.motorik_iki || (!prev.babinski_kiri && curr.babinski_kiri)) deltas[id] = 'worsened'
      else deltas[id] = 'same'
    } else {
      const pCount = prevEval[id].positiveFindings.length
      const cCount = currEval[id].positiveFindings.length
      if (cCount < pCount) deltas[id] = 'improved'
      else if (cCount > pCount) deltas[id] = 'worsened'
      else deltas[id] = 'same'
    }
  }
  return deltas
}
