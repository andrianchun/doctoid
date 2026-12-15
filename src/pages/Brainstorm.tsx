import { useEffect, useRef, useState, useMemo, useCallback, type TextareaHTMLAttributes } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { Capacitor, registerPlugin } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import { useLiveQuery } from 'dexie-react-hooks'

interface ShareDataPayload {
  text?: string
  images?: { name: string; type: string; dataUrl: string }[]
}

interface ShareReceiverPlugin {
  getPendingShare(): Promise<{ hasShare: boolean; data?: ShareDataPayload }>
  clearPendingShare(): Promise<void>
  addListener(eventName: 'shareReceived', listenerFunc: (data: ShareDataPayload) => void): Promise<any>
}

const ShareReceiver: ShareReceiverPlugin | null = Capacitor.isNativePlatform()
  ? registerPlugin<ShareReceiverPlugin>('ShareReceiver')
  : null
import {
  Mic,
  Loader2, X, ChevronDown, Send,
  Search, Paperclip, MessageSquare, RotateCw, Play, Check
} from 'lucide-react'
import { db, type Jaminan, type TerapiItem, type DiagnosisItem, type RegexField, type Patient, type RawatEpisode, type PeranRawat, type InboxItem, type AttachmentTag } from '../db'
import { DEPT_ALIH_RAWAT } from './PatientProfile'
import Masked from '../components/Masked'
import { PageHeader, HeaderIconButton } from '../components/ui/PageHeader'
import ResizableTextarea from '../components/ResizableTextarea'
import AttachmentMenu from '../components/AttachmentMenu'
import CustomSelect from '../components/CustomSelect'
import { PemfisVisualizer } from '../components/PemfisVisualizer'
import { ClinicalMediaCard, getMediaCandidateUrls, handleMediaImgError, normalizeMediaUrl } from '../components/ClinicalMediaCard'
import { ImageViewerModal, type ViewerImage } from '../components/ImageViewerModal'
import PredictiveInput from '../components/PredictiveInput'
import { lineToTerapi, localParse, splitConsultAndAdvis, classifyFragment, synthesizeRegexRule, isGenderToken, isNonTherapyText, extractDemografi, type LocalParseResult } from '../parser'
import { rapikan, analisisKasus, hasAvailableAiKey } from '../ai'
import { buatKonteks, catatTerapi } from '../styleLearning'
import { formatDate, hariKe, getLocalDateString } from '../utils/dateFormat'
import DateInput from '../components/DateInput'
import { useBodyScrollLock } from '../utils/useBodyScrollLock'

const EMPTY_INBOX: InboxItem[] = []
import { extractClinicalMetrics } from '../utils/clinicalExtractor'
import { analyzeAndClassifyAttachments } from '../utils/clinicalVision'
import { clearParserNotifications, notifyParserFinished } from '../utils/nativeNotify'
import { triggerCloudSync } from '../sync'
import {
  clearAllDeliveredNotifications,
  dismissInboxItem,
  markInboxItemImported,
  dismissAllInboxItems,
  syncWaInboxToDexie,
  requestBotHistorySync,
} from '../utils/waInboxSync'
import { splitTitleAndName, cleanNamaDepan, isValidPatientName, isLikelyDoctorMentionInRaw } from '../utils/patientName'
import { convertToWebP } from '../utils/mediaCompress'
import { normalizePenunjangText, resolvePenunjangModalityName, splitStrayScoresFromPenunjang } from '../utils/penunjangNormalizer'
import {
  evaluateClinicalGuardrails,
  formatClinicalDoseCase,
  formatClinicalItemCase,
  getTherapyConflictMap,
  normalizeTherapyName,
  sortDiagnosisItems,
  sortTherapyItems,
} from '../utils/clinicalGuardrails'
import { resolveIcd10, resolveIcd9 } from '../utils/clinicalDictionary'
import { DOCTOID_D_ICON } from '../assets/doctoidIconD'

const today = () => getLocalDateString()

function AutoWrapTextarea({
  value,
  className = '',
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [value])

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      className={className}
      {...props}
    />
  )
}

function formatWaConsultReply(A: DiagnosisItem[], P: TerapiItem[]): string {
  const validA = sortDiagnosisItems(A.filter((d) => d.nama_diagnosis.trim()))
  const activeP = sortTherapyItems(P.filter((p) => p.status !== 'stop' && p.nama_item.trim()))
  const pdx = activeP.filter((p) => p.kategori === 'Diagnostik')
  const ptx = activeP.filter((p) => p.kategori !== 'Diagnostik')

  const blocks: string[] = []
  if (validA.length > 0) {
    blocks.push(
      `A:\n${validA
        .map((d) => {
          const cleanName = d.nama_diagnosis.replace(/\s*\[[A-Z]\d{2}(?:\.\d+)?\]\s*$/i, '').trim()
          const code = d.icd10 || resolveIcd10(cleanName)
          return `- ${cleanName}${code ? ` [${code}]` : ''}`
        })
        .join('\n')}`
    )
  }
  if (pdx.length > 0) {
    blocks.push(
      `PDx:\n${pdx
        .map((p) => `- ${p.nama_item.trim()}${p.dosis_keterangan?.trim() ? ` (${p.dosis_keterangan.trim()})` : ''}`)
        .join('\n')}`
    )
  }
  if (ptx.length > 0) {
    blocks.push(
      `PTx:\n${ptx
        .map((p) => `- ${p.nama_item.trim()}${p.dosis_keterangan?.trim() ? ` ${p.dosis_keterangan.trim()}` : ''}`)
        .join('\n')}`
    )
  }
  return blocks.join('\n\n')
}

interface StagedAnalysis {
  A: DiagnosisItem[]
  P: TerapiItem[]
  komentar: string
}

interface FormState {
  title: string
  nama_depan: string
  usia: string
  no_rm: string
  jaminan: Jaminan
  tgl_mrs: string
  tgl_onset: string
  peran_rawat: PeranRawat
  dpjp_utama: string
  tim_raber: string[]
  S: string
  O_pemfis: string
  O_penunjang: string
  A: DiagnosisItem[]
  P: TerapiItem[]
}

const emptyForm = (): FormState => ({
  title: '', nama_depan: '', usia: '', no_rm: '', jaminan: 'BPJS', tgl_mrs: today(), tgl_onset: '',
  peran_rawat: 'Leader', dpjp_utama: 'Neuro', tim_raber: [],
  S: '', O_pemfis: '', O_penunjang: '',
  A: [{ kategori: 'Utama', nama_diagnosis: '', icd10: '' }],
  P: [],
})

const inputCls =
  'w-full rounded-2xl border border-slate-300 bg-slate-100/90 px-4 py-3 text-xs font-semibold text-slate-900 placeholder:text-slate-400 placeholder:font-normal outline-none focus:bg-white focus:border-primary focus:ring-4 focus:ring-primary/20 transition-colors'

const textareaCls =
  'w-full min-h-[140px] rounded-2xl border border-slate-300 bg-slate-100/90 p-4 text-xs font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-normal outline-none focus:bg-white focus:border-primary focus:ring-4 focus:ring-primary/20 transition-colors resize-none leading-relaxed'

const compressImage = async (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.readAsDataURL(file)
    reader.onload = (e) => {
      const img = new globalThis.Image()
      img.src = e.target?.result as string
      img.onload = () => {
        const canvas = document.createElement('canvas')
        let { width, height } = img
        const MAX = 1200
        if (width > height && width > MAX) {
          height *= MAX / width
          width = MAX
        } else if (height > MAX) {
          width *= MAX / height
          height = MAX
        }
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        ctx?.drawImage(img, 0, 0, width, height)
        resolve(canvas.toDataURL('image/webp', 0.8))
      }
      img.onerror = reject
    }
    reader.onerror = reject
  })
}

const fileToBase64 = async (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.readAsDataURL(file)
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
  })
}

export default function Brainstorm() {
  const navigate = useNavigate()
  const location = useLocation()
  const [raw, setRaw] = useState('')
  const [form, setForm] = useState<FormState>(emptyForm())
  const [busy, setBusy] = useState<'' | 'ocr' | 'ai' | 'analisis'>('')
  const [listening, setListening] = useState(false)
  const [isTextFocused, setIsTextFocused] = useState(false)
  const [toast, setToast] = useState('')
  const [komentarAnalisis, setKomentarAnalisis] = useState('')
  const [newPdxInput, setNewPdxInput] = useState('')
  const [newPtxInput, setNewPtxInput] = useState('')

  type Kategori = 'pemfis' | 'penunjang'
  const [attachments, setAttachments] = useState<{ id: string, name: string, type: string, dataUrl: string, url?: string, kategori: Kategori, tag?: AttachmentTag }[]>([])
  const [viewerState, setViewerState] = useState<{
    isOpen: boolean
    images: ViewerImage[]
    initialIndex: number
  }>({
    isOpen: false,
    images: [],
    initialIndex: 0,
  })

  const pemfisAttachRef = useRef<HTMLInputElement>(null)
  const penunjangAttachRef = useRef<HTMLInputElement>(null)

  const ocrCameraRef = useRef<HTMLInputElement>(null)
  const ocrGalleryRef = useRef<HTMLInputElement>(null)

  const textRef = useRef<HTMLTextAreaElement>(null)
  const recRef = useRef<SpeechRecognition | null>(null)
  const namaRef = useRef<HTMLInputElement>(null)
  const faskesRef = useRef<HTMLButtonElement>(null)
  const sRef = useRef<HTMLTextAreaElement>(null)

  const hospitals = useLiveQuery(() => db.hospitals.toArray(), [], [])
  const [hospitalId, setHospitalId] = useState<number>(0)
  const allWards = useLiveQuery(() => db.wards.toArray(), [], [])
  const [wardId, setWardId] = useState<number>(0)
  const regexRules = useLiveQuery(() => db.regexRules.toArray(), [], [])
  const allPatients = useLiveQuery(() => db.patients.toArray(), [], [])
  const pendingInboxItems = useLiveQuery(() => db.inboxQueue?.where('status').equals('pending').toArray(), [], EMPTY_INBOX) || EMPTY_INBOX
  const sortedPendingInboxItems = useMemo(() => {
    return pendingInboxItems.toSorted((a, b) => {
      const timeA = new Date(a.created_at || a.id || 0).getTime()
      const timeB = new Date(b.created_at || b.id || 0).getTime()
      return timeB - timeA
    })
  }, [pendingInboxItems])
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null)
  const [detectedPatient, setDetectedPatient] = useState<Patient | null>(null)
  const [dismissedPatientId, setDismissedPatientId] = useState<number | null>(null)
  const [showSearchModal, setShowSearchModal] = useState(false)
  useBodyScrollLock(showSearchModal)
  const [showInboxModal, setShowInboxModal] = useState(false)
  useBodyScrollLock(showInboxModal)
  const [showClearConfirmModal, setShowClearConfirmModal] = useState(false)
  useBodyScrollLock(showClearConfirmModal)

  useEffect(() => {
    const handler = () => setShowInboxModal(true)
    window.addEventListener('doctoid_open_wa_inbox', handler)

    // Buka otomatis jika navigasi dipicu dari notifikasi status bar
    const shouldOpen =
      localStorage.getItem('doctoid_auto_open_inbox') === 'true' ||
      sessionStorage.getItem('doctoid_auto_open_inbox') === 'true'

    if (shouldOpen) {
      localStorage.removeItem('doctoid_auto_open_inbox')
      sessionStorage.removeItem('doctoid_auto_open_inbox')
      setShowInboxModal(true)
    }

    return () => window.removeEventListener('doctoid_open_wa_inbox', handler)
  }, [])

  // Jika tidak ada konsulan WhatsApp baru yang pending, pastikan status bar HP Android bersih dari notifikasi
  useEffect(() => {
    if (pendingInboxItems.length === 0) {
      clearAllDeliveredNotifications()
    }
  }, [pendingInboxItems.length])
  const [patientSearchQ, setPatientSearchQ] = useState('')
  const [stagedAnalysis, setStagedAnalysis] = useState<StagedAnalysis | null>(null)

  const [importingInboxId, setImportingInboxId] = useState<string | number | null>(null)
  const [importProgress, setImportProgress] = useState<number>(0)
  const [importStepText, setImportStepText] = useState<string>('')
  const [isSyncingInbox, setIsSyncingInbox] = useState(false)
  const importingInboxIdRef = useRef<string | number | null>(null)

  const pendingInboxCountRef = useRef(0)
  pendingInboxCountRef.current = pendingInboxItems.length

  const handleManualSyncInbox = useCallback(async (triggerBackfill = false, isExplicitClick = false) => {
    if (isSyncingInbox || importingInboxId) return
    setIsSyncingInbox(true)
    try {
      await syncWaInboxToDexie()
      if (triggerBackfill) {
        const backfillRes = await requestBotHistorySync(isExplicitClick)
        if (backfillRes?.ok && backfillRes.requested) {
          await new Promise((r) => setTimeout(r, 1800))
          await syncWaInboxToDexie()
        } else if (backfillRes?.needsSeedMessage && isExplicitClick) {
          notify('Kirim titik (.) atau 1 pesan ke grup Doctobot di WhatsApp untuk menarik antrean lama.')
        }
      }
    } finally {
      setTimeout(() => setIsSyncingInbox(false), 500)
    }
  }, [isSyncingInbox, importingInboxId])

  // Segarkan antrean dari cloud saat modal inbox dibuka
  useEffect(() => {
    if (showInboxModal) {
      void handleManualSyncInbox(pendingInboxCountRef.current === 0, false)
    }
  }, [showInboxModal, handleManualSyncInbox])
  const showInboxModalRef = useRef(showInboxModal)
  const showSearchModalRef = useRef(showSearchModal)
  const showClearConfirmModalRef = useRef(showClearConfirmModal)
  const viewerStateRef = useRef(viewerState)

  useEffect(() => {
    importingInboxIdRef.current = importingInboxId
  }, [importingInboxId])

  useEffect(() => {
    showInboxModalRef.current = showInboxModal
  }, [showInboxModal])

  useEffect(() => {
    showSearchModalRef.current = showSearchModal
  }, [showSearchModal])

  useEffect(() => {
    showClearConfirmModalRef.current = showClearConfirmModal
  }, [showClearConfirmModal])

  useEffect(() => {
    viewerStateRef.current = viewerState
  }, [viewerState])

  // Tangani tombol Back fisik Android: cegah keluar/gagal jika sedang proses import konsulan
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    let backHandle: any = null
    const setupBack = async () => {
      backHandle = await CapApp.addListener('backButton', () => {
        // Jika sedang memproses import AI, jangan tutup modal atau kembali agar tidak gagal
        if (importingInboxIdRef.current) {
          return
        }
        if (showClearConfirmModalRef.current) {
          setShowClearConfirmModal(false)
          return
        }
        if (showInboxModalRef.current) {
          setShowInboxModal(false)
          return
        }
        if (showSearchModalRef.current) {
          setShowSearchModal(false)
          return
        }
        if (viewerStateRef.current.isOpen) {
          setViewerState((prev) => ({ ...prev, isOpen: false }))
          return
        }
        if (window.history.length > 1) {
          window.history.back()
        } else {
          CapApp.exitApp()
        }
      })
    }
    setupBack()
    return () => {
      if (backHandle && typeof backHandle.remove === 'function') {
        backHandle.remove()
      }
    }
  }, [])

  const handleImportInboxItem = async (item: InboxItem) => {
    const itemId = item.id || item.created_at
    setImportingInboxId(itemId)
    setImportProgress(10)
    setImportStepText('Mempersiapkan data...')

    // Interval progres simulasi halus ala Darka
    const progressInterval = setInterval(() => {
      setImportProgress((prev) => {
        if (prev < 40) return prev + 3
        if (prev < 75) return prev + 1.5
        if (prev < 90) return prev + 0.5
        return prev
      })
    }, 150)

    try {
      // 1. Ekstrak otomatis struktur SOAP dari teks mentah jika ada
      let parsedSoapData: Partial<FormState> = {}
      if (item.raw_text) {
        try {
          const { data, success } = localParse(item.raw_text, regexRules, item.created_at)

          const candidateName = (data.nama_depan && isValidPatientName(data.nama_depan))
            ? data.nama_depan
            : (item.parsed_data?.nama_depan && isValidPatientName(item.parsed_data.nama_depan) && !/atas nama|igd/i.test(item.parsed_data.nama_depan))
            ? item.parsed_data.nama_depan
            : form.nama_depan

          const { title: resolvedTitle, nama_depan: resolvedNama } = splitTitleAndName(
            candidateName,
            (data.title || form.title) as any
          )

          parsedSoapData = {
            title: resolvedTitle as any,
            nama_depan: resolvedNama,
            usia: data.usia || item.parsed_data?.usia || form.usia,
            no_rm: data.no_rm || item.parsed_data?.no_rm || form.no_rm,
            jaminan: (data.jaminan || item.parsed_data?.jaminan || form.jaminan) as any,
            tgl_mrs: data.tgl_mrs || form.tgl_mrs,
            tgl_onset: data.tgl_onset || data.tgl_mrs || form.tgl_onset,
            S: data.S || (success ? '' : item.raw_text) || form.S,
            O_pemfis: data.O_pemfis || form.O_pemfis,
            O_penunjang: data.O_penunjang || form.O_penunjang,
            A: data.A && data.A.length > 0 ? data.A : form.A,
            P: data.P && data.P.length > 0 ? data.P : form.P,
          }
        } catch (err) {
          console.warn('Auto parse inbox failed, falling back:', err)
          if (!item.parsed_data) {
            parsedSoapData = { S: item.raw_text }
          }
        }
      }

      // 2. Analisis AI Vision untuk lampiran (Klasifikasi 4 Badge & Temuan Abnormal Lab ↑ / ↓)
      let processedAttachments: { id: string; name: string; type: string; dataUrl: string; url?: string; kategori: Kategori; tag?: AttachmentTag }[] = []
      let visionPenunjangText = ''

      if (item.attachments && item.attachments.length > 0) {
        setImportStepText('Menganalisis lampiran medis, lab, & SIMRS...')
        try {
          const hydratedInputAtts = item.attachments.map((att: any) => ({
            ...att,
            url: normalizeMediaUrl(att.url, att.name),
          }))
          const visionRes = await analyzeAndClassifyAttachments(
            hydratedInputAtts as any,
            item.raw_text || '',
            (pct, stepText) => {
              setImportProgress((prev) => Math.max(prev, pct))
              if (stepText) setImportStepText(stepText)
            }
          )
          if (visionRes.classifiedAttachments?.length > 0) {
            processedAttachments = visionRes.classifiedAttachments.map((ca, idx) => {
              const rawAtt = item.attachments?.[idx]
              const rawUrl = (ca as any).url || rawAtt?.url
              const attName = ca.name || rawAtt?.name || 'Lampiran'
              return {
                id: ca.id || `att-${Date.now()}-${idx}`,
                name: attName,
                type: ca.type || 'image/jpeg',
                dataUrl: ca.dataUrl || rawAtt?.dataUrl || '',
                url: normalizeMediaUrl(rawUrl, attName),
                kategori: (ca.kategori as Kategori) || 'penunjang',
                tag: ca.tag,
              }
            })
          }
          if (visionRes.penunjangTextSummary) {
            visionPenunjangText = visionRes.penunjangTextSummary
          }
          const simrsDate = visionRes.simrsSoap?.tgl_mrs
          const labExamDate = visionRes.examDate
          const hasExplicitMrsInText = /(?:tgl\s*mrs|mrs|tgl\s*masuk|masuk\s*rs)\s*[:-]/i.test(item.raw_text || '')
          const msgRefDate = parsedSoapData.tgl_mrs || today()

          // Gunakan tanggal SIMRS jika valid, atau examDate Lab HANYA jika selisih <= 2 hari dari waktu pesan WA
          // (mencegah lab/CT lama dari RS perujuk menggeser tgl_mrs!)
          let detectedPhotoDate = ''
          if (simrsDate && /^\d{4}-\d{2}-\d{2}$/.test(simrsDate)) {
            detectedPhotoDate = simrsDate
          } else if (labExamDate && /^\d{4}-\d{2}-\d{2}$/.test(labExamDate)) {
            const diffDays = Math.round(
              (new Date(msgRefDate).getTime() - new Date(labExamDate).getTime()) / (1000 * 60 * 60 * 24)
            )
            if (diffDays >= 0 && diffDays <= 2) {
              detectedPhotoDate = labExamDate
            }
          }

          if (detectedPhotoDate && !hasExplicitMrsInText) {
            const oldMrs = parsedSoapData.tgl_mrs
            parsedSoapData.tgl_mrs = detectedPhotoDate
            if (!parsedSoapData.tgl_onset || parsedSoapData.tgl_onset === oldMrs) {
              parsedSoapData.tgl_onset = detectedPhotoDate
            }
          }
          if (visionRes.simrsSoap) {
            const ss = visionRes.simrsSoap
            if (!parsedSoapData.nama_depan && ss.nama_depan && isValidPatientName(ss.nama_depan)) {
              parsedSoapData.nama_depan = ss.nama_depan
            }
            if (!parsedSoapData.no_rm && ss.no_rm) parsedSoapData.no_rm = ss.no_rm
            if (!parsedSoapData.usia && ss.usia) parsedSoapData.usia = ss.usia
            if (ss.S && !parsedSoapData.S) parsedSoapData.S = ss.S
            if (ss.O_pemfis && !parsedSoapData.O_pemfis) parsedSoapData.O_pemfis = ss.O_pemfis
            if (ss.O_penunjang) {
              visionPenunjangText = [visionPenunjangText, ss.O_penunjang].filter(Boolean).join('\n\n')
            }
            if (Array.isArray(ss.A) && ss.A.length > 0) {
              const existingA = parsedSoapData.A || []
              const seenA = new Set(existingA.map((a) => a.nama_diagnosis.trim().toLowerCase()))
              const extraA: DiagnosisItem[] = ss.A
                .map((d) => d.trim())
                .filter((d) => d && !seenA.has(d.toLowerCase()))
                .map((d, idx) => ({
                  kategori: existingA.length === 0 && idx === 0 ? 'Utama' : 'Sekunder',
                  nama_diagnosis: d,
                  icd10: '',
                }))
              parsedSoapData.A = sortDiagnosisItems([...existingA, ...extraA])
            }
            if (Array.isArray(ss.P) && ss.P.length > 0) {
              const existingP = parsedSoapData.P || []
              const seenP = new Set(existingP.map((p) => normalizeTherapyName(p.nama_item) || p.nama_item.trim().toLowerCase()))
              const extraP = ss.P
                .map((line) => lineToTerapi(line, today()))
                .filter((it) => {
                  const key = normalizeTherapyName(it.nama_item) || it.nama_item.trim().toLowerCase()
                  return it.nama_item && !isNonTherapyText(it.nama_item) && !seenP.has(key)
                })
              parsedSoapData.P = sortTherapyItems([...existingP, ...extraP])
            }
          }
        } catch (err) {
          console.warn('Vision analysis error:', err)
          processedAttachments = item.attachments.map((att, idx) => ({
            id: att.id || `att-${Date.now()}-${idx}`,
            name: att.name || 'Lampiran',
            type: att.type || 'image/jpeg',
            dataUrl: att.dataUrl || '',
            url: normalizeMediaUrl(att.url, att.name),
            kategori: (att.kategori as Kategori) || 'penunjang',
            tag: att.tag,
          }))
        }
      }

      // 3. Gabungkan data parsed_data & vision ke form
      // JIKA ada Planning definitif dari advis dokter (parsedSoapData.P), prioritaskan itu!
      const currentP = (parsedSoapData.P && parsedSoapData.P.length > 0)
        ? parsedSoapData.P
        : (item.parsed_data?.P && item.parsed_data.P.length > 0 ? item.parsed_data.P : form.P)

      // Gabungkan teks penunjang dengan ringkasan temuan abnormal lab/EKG/radiologi
      const currentO_penunjang = parsedSoapData.O_penunjang || item.parsed_data?.O_penunjang || form.O_penunjang
      const rawPenunjangCombined = visionPenunjangText
        ? (currentO_penunjang.trim() ? `${currentO_penunjang.trim()}\n\n${visionPenunjangText}` : visionPenunjangText)
        : currentO_penunjang
      const rawPemfis = parsedSoapData.O_pemfis || item.parsed_data?.O_pemfis || form.O_pemfis
      const splitO = splitStrayScoresFromPenunjang(rawPemfis, rawPenunjangCombined)
      const finalO_pemfis = splitO.O_pemfis
      const finalO_penunjang = normalizePenunjangText(splitO.O_penunjang)

      // JANGAN masukkan ke PDx jika pemeriksaan tersebut sudah ada fotonya / sudah ada hasilnya di O_penunjang
      const hasAttachmentTag = (tag: string) => processedAttachments.some((a) => a.tag?.toLowerCase() === tag.toLowerCase())
      const isAlreadyInPenunjang = (name: string) => {
        const nLower = name.toLowerCase()
        if (nLower.includes('ekg') && (hasAttachmentTag('EKG') || /(?:\[ekg\]|\bekg\s*:)/i.test(finalO_penunjang))) return true
        if ((nLower.includes('ct') || nLower.includes('scan') || nLower.includes('radiologi')) && (hasAttachmentTag('Radiologi') || /(?:\[radiologi\]|\bradiologi\b)/i.test(finalO_penunjang))) return true
        if ((nLower.includes('darah') || nLower.includes('lab') || nLower.includes('kimia') || nLower.includes('gds')) && (hasAttachmentTag('Lab') || /(?:\[laboratorium\]|\b(?:lab|laboratorium)\s*:)/i.test(finalO_penunjang))) return true
        if (nLower.includes('thorax') && (hasAttachmentTag('Radiologi') || /thorax/i.test(finalO_penunjang))) return true
        return false
      }

      // Filter seluruh finalP dari item non-terapi & urutkan sesuai tier PDx/PTx
      const finalP = sortTherapyItems(
        currentP
          .filter((p) => !isNonTherapyText(p.nama_item))
          .filter((p) => !(p.kategori === 'Diagnostik' && isAlreadyInPenunjang(p.nama_item)))
      )

      const rawName = parsedSoapData.nama_depan || form.nama_depan
      const { title: resolvedTitle, nama_depan: resolvedNama } = splitTitleAndName(
        rawName,
        (parsedSoapData.title as any) || form.title
      )

      const formPatch: Partial<FormState> = {
        ...parsedSoapData,
        title: resolvedTitle,
        nama_depan: resolvedNama,
        usia: parsedSoapData.usia || item.parsed_data?.usia || form.usia,
        no_rm: parsedSoapData.no_rm || item.parsed_data?.no_rm || form.no_rm,
        jaminan: (parsedSoapData.jaminan as any) || (item.parsed_data?.jaminan as any) || form.jaminan,
        S: parsedSoapData.S || item.parsed_data?.S || form.S,
        O_pemfis: finalO_pemfis,
        O_penunjang: finalO_penunjang,
        A: (parsedSoapData.A && parsedSoapData.A.length > 0 ? parsedSoapData.A : item.parsed_data?.A) || form.A,
        P: finalP,
      }

      set(formPatch)

      // Kosongkan kotak prompt bawah agar user langsung fokus ke form SOAP tanpa merasa harus klik parse ulang
      setRaw('')

      if (processedAttachments.length > 0) {
        setAttachments((prev) => {
          const existingKeys = new Set(prev.map((a) => a.url || a.dataUrl || a.id))
          const unique = processedAttachments.filter((pa) => {
            const key = pa.url || pa.dataUrl || pa.id
            if (!key) return true
            return !existingKeys.has(key)
          })
          return [...prev, ...unique]
        })
      }

      await markInboxItemImported(item.id || item.created_at)

      clearInterval(progressInterval)
      setImportProgress(100)
      setImportStepText('Selesai!')
      await new Promise((resolve) => setTimeout(resolve, 350))

      setShowInboxModal(false)
      const pDisp = (parsedSoapData.nama_depan || (form.nama_depan as string) || 'Pasien').trim()
      notifyParserFinished(pDisp, 'Konsul WhatsApp berhasil diproses ke Catat Pasien', {
        type: 'brainstorm',
        route: '/brainstorm',
        patientName: pDisp,
      })
      notify('Data konsul WhatsApp & temuan lampiran berhasil dimuat ke formulir')
    } catch (err) {
      console.error('Import inbox error:', err)
      notify('Gagal memproses data konsulan.')
    } finally {
      clearInterval(progressInterval)
      setImportingInboxId(null)
      setImportProgress(0)
      setImportStepText('')
    }
  }

  const [isScanningSingle, setIsScanningSingle] = useState(false)

  const handleScanSingleAttachment = async (viewerImg: ViewerImage) => {
    const targetIdx = attachments.findIndex(
      (a) =>
        (a.url && viewerImg.url && a.url === viewerImg.url) ||
        (a.dataUrl && viewerImg.dataUrl && a.dataUrl === viewerImg.dataUrl) ||
        (a.name && viewerImg.name && a.name === viewerImg.name)
    )
    const targetAtt = targetIdx >= 0 ? attachments[targetIdx] : {
      id: `view-${Date.now()}`,
      name: viewerImg.name || 'Lampiran',
      type: viewerImg.type || 'image/jpeg',
      dataUrl: viewerImg.dataUrl || '',
      url: viewerImg.url || '',
    }
    setIsScanningSingle(true)
    notify('Memindai lampiran ini...')
    try {
      const visionRes = await analyzeAndClassifyAttachments([targetAtt] as any, `${form.S}\n${form.O_pemfis}`)
      if (targetIdx >= 0 && visionRes.classifiedAttachments?.[0]) {
        const updated = [...attachments]
        updated[targetIdx] = { ...updated[targetIdx], ...visionRes.classifiedAttachments[0] } as any
        setAttachments(updated)
      }
      if (visionRes.penunjangTextSummary) {
        const cur = form.O_penunjang.trim()
        if (!cur.includes(visionRes.penunjangTextSummary)) {
          set({ O_penunjang: cur ? `${cur}\n\n${visionRes.penunjangTextSummary}` : visionRes.penunjangTextSummary })
        }
      }
      if (visionRes.simrsSoap) {
        const ss = visionRes.simrsSoap
        set({
          S: form.S || ss.S || '',
          O_pemfis: form.O_pemfis || ss.O_pemfis || '',
        })
      }
      notify('Lampiran selesai dipindai')
    } catch {
      notify('Gagal memindai lampiran.')
    } finally {
      setIsScanningSingle(false)
    }
  }

  const handleDismissAllInbox = async () => {
    await dismissAllInboxItems()
    setShowInboxModal(false)
    notify('Seluruh antrean konsul berhasil dibersihkan')
  }

  const [showFaskesModal, setShowFaskesModal] = useState(false)
  useBodyScrollLock(showFaskesModal)
  const [faskesSearchQ, setFaskesSearchQ] = useState('')
  const [highlight, setHighlight] = useState<{ fields: Set<string>; variant: 'amber' | 'red' }>({ fields: new Set(), variant: 'amber' })
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const draftLoaded = useRef(false)
  const lastParsedRef = useRef<{
    raw: string
    hospitalId?: number
    fields: {
      nama_depan: string
      no_rm: string
      usia: string
    }
  } | null>(null)
  const [dockSlot, setDockSlot] = useState<HTMLElement | null>(() =>
    typeof document !== 'undefined' ? document.getElementById('bottom-dock-addon') : null
  )

  useEffect(() => {
    if (!dockSlot) {
      setDockSlot(document.getElementById('bottom-dock-addon'))
    }
  }, [dockSlot])

  // Menyesuaikan tinggi textarea otomatis sesuai konten (minimum 86px sejajar 2 tombol di kanan, maksimal 145px)
  const adjustTextHeight = useCallback(() => {
    const el = textRef.current
    if (!el) return
    el.style.height = 'auto'
    const minH = 86 // Sejajar dengan tinggi 2 tombol tumpuk di kanan (40px + 6px + 40px)
    const maxH = 145 // Maksimal 6 baris agar ergonomis di layar ponsel
    const nextH = Math.min(Math.max(el.scrollHeight, minH), maxH)
    el.style.height = `${nextH}px`
  }, [isTextFocused, raw])

  useEffect(() => {
    adjustTextHeight()
  }, [adjustTextHeight])

  const isFormFilled = useMemo(() => {
    return Boolean(
      raw.trim() ||
      form.nama_depan.trim() ||
      form.title.trim() ||
      form.usia.trim() ||
      form.no_rm.trim() ||
      form.tgl_onset.trim() ||
      form.S.trim() ||
      form.O_pemfis.trim() ||
      form.O_penunjang.trim() ||
      form.A.some(a => a.nama_diagnosis.trim()) ||
      form.P.some(p => p.nama_item.trim()) ||
      attachments.length > 0 ||
      selectedPatient !== null ||
      hospitalId > 0 ||
      wardId > 0 ||
      stagedAnalysis !== null
    )
  }, [raw, form, attachments, selectedPatient, hospitalId, wardId, stagedAnalysis])

  const notify = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 2500)
  }
  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }))

  // variant 'amber' = data baru ditambahkan/di-merge; 'red' = field wajib belum diisi
  const flashHighlight = (fields: string[], variant: 'amber' | 'red' = 'amber') => {
    if (!fields.length) return
    if (highlightTimer.current) clearTimeout(highlightTimer.current)
    setHighlight({ fields: new Set(fields), variant })
    highlightTimer.current = setTimeout(() => setHighlight({ fields: new Set(), variant }), 1500)
  }
  const hl = (field: string) => {
    if (!highlight.fields.has(field)) return ' transition-shadow duration-700'
    return highlight.variant === 'red' ? ' ring-2 ring-red-500 transition-shadow duration-700' : ' ring-2 ring-amber-400 transition-shadow duration-700'
  }


  // Draft aktif dipertahankan lintas tab (Dasbor/Rekap/Brainstorm) — dimuat sekali saat mount
  useEffect(() => {
    db.brainstormDraft.get(1).then((d) => {
      if (d) {
        setRaw(d.raw)
        const loadedForm = d.form as FormState
        const splitDraft = splitStrayScoresFromPenunjang(loadedForm.O_pemfis, loadedForm.O_penunjang)
        setForm({
          ...loadedForm,
          O_pemfis: splitDraft.O_pemfis,
          O_penunjang: normalizePenunjangText(splitDraft.O_penunjang),
        })
        setAttachments(d.attachments)
        setHospitalId(d.hospitalId)
        setWardId(d.wardId)
        if (d.readmissionPatientId) {
          db.patients.get(d.readmissionPatientId).then(p => {
            if (p) setSelectedPatient(p)
          })
        }
      }
      draftLoaded.current = true
    })
  }, [])

  const applyIncomingShare = useCallback(
    (data: ShareDataPayload) => {
      if (data.text && data.text.trim()) {
        const text = data.text.trim()
        try {
          const { data: parsed, success } = localParse(text, regexRules)
          if (success) {
            setForm((prev) => {
              const { title: resolvedTitle, nama_depan: resolvedNama } = splitTitleAndName(
                parsed.nama_depan || prev.nama_depan,
                (parsed.title as any) || prev.title
              )
              return {
                ...prev,
                title: resolvedTitle,
                nama_depan: resolvedNama,
                usia: parsed.usia || prev.usia,
                no_rm: parsed.no_rm || prev.no_rm,
                jaminan: (parsed.jaminan as any) || prev.jaminan,
                S: parsed.S || prev.S,
                O_pemfis: parsed.O_pemfis || prev.O_pemfis,
                O_penunjang: parsed.O_penunjang || prev.O_penunjang,
                A: parsed.A && parsed.A.length > 0 ? parsed.A : prev.A,
                P: parsed.P && parsed.P.length > 0 ? parsed.P : prev.P,
              }
            })
          } else {
            setForm((prev) => ({ ...prev, S: prev.S ? `${prev.S}\n\n${text}` : text }))
          }
        } catch {
          setForm((prev) => ({ ...prev, S: prev.S ? `${prev.S}\n\n${text}` : text }))
        }
        setRaw('')
      }
      if (data.images && data.images.length > 0) {
        setAttachments((prev) => [
          ...prev,
          ...data.images!.map((img) => {
            const isVideo = img.type?.startsWith('video/')
            const isAudio = img.type?.startsWith('audio/')
            const isPdf = img.type === 'application/pdf'
            const defaultName = isVideo ? 'Video Kejang / Klinis' : isAudio ? 'Voice Note WA' : isPdf ? 'Dokumen Lab.pdf' : 'Foto Lampiran'
            return {
              id: Math.random().toString(36).substring(7),
              name: img.name || defaultName,
              type: img.type || 'image/jpeg',
              dataUrl: img.dataUrl,
              kategori: isVideo ? ('pemfis' as const) : ('penunjang' as const),
            }
          }),
        ])
      }
      notify('Berkas dari WhatsApp berhasil diterima')
    },
    [regexRules]
  )

  useEffect(() => {
    // 1. Cek incoming share dari Android Capacitor Intent (WhatsApp/Galeri)
    if (!ShareReceiver) return
    try {
      ShareReceiver.getPendingShare()
        .then((res) => {
          if (res?.hasShare && res.data) {
            applyIncomingShare(res.data)
          }
        })
        .catch(() => {})

      const handle = ShareReceiver.addListener('shareReceived', (data) => {
        if (data) {
          applyIncomingShare(data)
        }
      })

      return () => {
        handle?.then?.((h: any) => h?.remove?.())
      }
    } catch {}
  }, [applyIncomingShare])

  useEffect(() => {
    // 2. Cek incoming share dari PWA Web Share Target URL parameters
    const urlParams = new URLSearchParams(window.location.search)
    const sharedText = urlParams.get('text') || urlParams.get('title')
    if (sharedText) {
      const text = sharedText.trim()
      try {
        const { data: parsed, success } = localParse(text, regexRules)
        if (success) {
          setForm((prev) => {
            const { title: resolvedTitle, nama_depan: resolvedNama } = splitTitleAndName(
              parsed.nama_depan || prev.nama_depan,
              (parsed.title as any) || prev.title
            )
            return {
              ...prev,
              title: resolvedTitle,
              nama_depan: resolvedNama,
              usia: parsed.usia || prev.usia,
              no_rm: parsed.no_rm || prev.no_rm,
              jaminan: (parsed.jaminan as any) || prev.jaminan,
              S: parsed.S || prev.S,
              O_pemfis: parsed.O_pemfis || prev.O_pemfis,
              O_penunjang: parsed.O_penunjang || prev.O_penunjang,
              A: parsed.A && parsed.A.length > 0 ? parsed.A : prev.A,
              P: parsed.P && parsed.P.length > 0 ? parsed.P : prev.P,
            }
          })
        } else {
          setForm((prev) => ({ ...prev, S: prev.S ? `${prev.S}\n\n${text}` : text }))
        }
      } catch {
        setForm((prev) => ({ ...prev, S: prev.S ? `${prev.S}\n\n${text}` : text }))
      }
      setRaw('')
      notify('Menerima teks konsul dari kiriman luar')
      window.history.replaceState({}, document.title, window.location.pathname + window.location.hash)
    }
  }, [regexRules])

  // Handle navigasi masuk dari Poli (Rawat Jalan) untuk pasien yang diputuskan MRS
  useEffect(() => {
    const state = location.state as any
    if (state?.fromPoli && state?.poliPatient) {
      const p = state.poliPatient
      const { title: resolvedTitle, nama_depan: resolvedNama } = splitTitleAndName(p.nama)

      setForm((prev) => ({
        ...prev,
        title: resolvedTitle || prev.title,
        nama_depan: resolvedNama || prev.nama_depan,
        no_rm: p.no_rm || prev.no_rm,
        jaminan: (p.jaminan as any) || prev.jaminan || 'BPJS',
        tgl_mrs: p.tgl_mrs || prev.tgl_mrs,
        tgl_onset: p.tgl_mrs || prev.tgl_onset,
        S: p.keterangan ? (prev.S && prev.S !== '-' ? `${prev.S}\n\nKeluhan Poli: ${p.keterangan}` : `Keluhan Poli: ${p.keterangan}`) : prev.S,
      }))

      if (p.hospital_id) {
        setHospitalId(p.hospital_id)
      }

      if (state.poliPhotoUrl) {
        setAttachments((prev) => {
          const exists = prev.some((a) => a.dataUrl === state.poliPhotoUrl)
          if (exists) return prev
          return [
            ...prev,
            {
              id: Math.random().toString(36).substring(7),
              name: `Berkas_Poli_${p.nama}`,
              type: 'image/jpeg',
              dataUrl: state.poliPhotoUrl,
              kategori: 'penunjang',
              tag: 'Lab',
            },
          ]
        })
      }

      flashHighlight(['nama_depan', 'no_rm', 'jaminan', 'S'], 'amber')
      notify(`Pasien ${p.nama} dari Poli disiapkan untuk MRS. Silakan lengkapi atau foto layar SIMRS.`)
      window.history.replaceState({}, document.title, window.location.pathname)
    }
  }, [location.state])

  // Autosave draft (debounced) tiap ada perubahan, supaya pindah tab gak ngilangin isian
  useEffect(() => {
    if (!draftLoaded.current) return
    const t = setTimeout(() => {
      db.brainstormDraft.put({
        id: 1, raw, form, attachments, hospitalId, wardId, readmissionPatientId: selectedPatient?.id ?? null, updated_at: new Date().toISOString(),
      })
    }, 400)
    return () => clearTimeout(t)
  }, [raw, form, attachments, hospitalId, wardId, selectedPatient])

  // Deteksi Pasien Lama Real-time (berdasarkan No. RM atau Nama)
  useEffect(() => {
    if (selectedPatient) {
      setDetectedPatient(null)
      return
    }
    const rm = (form.no_rm || '').trim().toLowerCase()
    const nama = (form.nama_depan || '').trim().toLowerCase()
    if (!rm && (!nama || nama.length < 3)) {
      setDetectedPatient(null)
      return
    }
    if (!allPatients?.length) {
      setDetectedPatient(null)
      return
    }

    const cleanRm = rm.replace(/[^a-z0-9]/gi, '')
    let match: Patient | undefined

    if (cleanRm.length >= 3) {
      match = allPatients.find(p => {
        const pCleanRm = (p.no_rm || '').toLowerCase().replace(/[^a-z0-9]/gi, '')
        return pCleanRm && (pCleanRm === cleanRm || pCleanRm.includes(cleanRm) || cleanRm.includes(pCleanRm))
      })
    }

    if (!match && nama.length >= 3) {
      match = allPatients.find(p => {
        const pNama = (p.nama_depan || '').toLowerCase()
        return pNama && (pNama === nama || pNama.startsWith(nama) || nama.startsWith(pNama))
      })
    }

    if (match && match.id !== dismissedPatientId) {
      setDetectedPatient(match)
    } else {
      setDetectedPatient(null)
    }
  }, [form.no_rm, form.nama_depan, allPatients, selectedPatient, dismissedPatientId])

  const handleSelectExistingPatient = (p: Patient, forceReadmisi = false) => {
    if (p.status_rawat === 'aktif' && !forceReadmisi) {
      setShowSearchModal(false)
      setDetectedPatient(p)
      notify(`Pasien ${p.nama_depan} sedang dirawat aktif. Anda dapat langsung Update CPPT Hari Ini.`)
      return
    }
    setSelectedPatient(p)
    set({
      title: p.title || form.title,
      nama_depan: p.nama_depan || form.nama_depan,
      usia: p.usia || form.usia,
      no_rm: p.no_rm || form.no_rm,
      jaminan: p.jaminan || form.jaminan,
      tgl_mrs: today(),
    })
    if (p.hospital_id && (!hospitalId || hospitalId === 0)) {
      setHospitalId(p.hospital_id)
    }
    setDetectedPatient(null)
    setShowSearchModal(false)
    notify(`Mode Readmisi: ${p.title ? p.title + ' ' : ''}${p.nama_depan} (RM ${p.no_rm})`)
  }

  const handleUpdateActivePatientSoap = async (p: Patient) => {
    if (!p.id) return

    try {
      const todayStr = today()
      const existingTodayNote = await db.progressNotes
        .where('patient_id')
        .equals(p.id)
        .filter((n) => n.tanggal === todayStr)
        .first()

      if (existingTodayNote && existingTodayNote.id) {
        // Gabungkan S (dengan jeda baris jika sudah ada catatan sebelumnya)
        let mergedS = existingTodayNote.S || ''
        if (form.S.trim()) {
          mergedS = mergedS ? `${mergedS}\n\n${form.S.trim()}` : form.S.trim()
        }

        // Gabungkan O Pemfis
        let mergedPemfis = existingTodayNote.O_pemfis || ''
        if (form.O_pemfis.trim()) {
          mergedPemfis = mergedPemfis ? `${mergedPemfis}\n${form.O_pemfis.trim()}` : form.O_pemfis.trim()
        }

        // Gabungkan O Penunjang
        let mergedPenunjang = existingTodayNote.O_penunjang || ''
        if (form.O_penunjang.trim()) {
          mergedPenunjang = mergedPenunjang ? `${mergedPenunjang}\n${form.O_penunjang.trim()}` : form.O_penunjang.trim()
        }
        mergedPenunjang = normalizePenunjangText(mergedPenunjang)

        // Gabungkan A (Diagnosis) tanpa duplikasi nama
        const existingDxNames = new Set(existingTodayNote.A.map((d) => d.nama_diagnosis.trim().toLowerCase()))
        const newDx = form.A.filter((d) => d.nama_diagnosis.trim() && !existingDxNames.has(d.nama_diagnosis.trim().toLowerCase()))
        const mergedA = [...existingTodayNote.A, ...newDx]

        // Gabungkan P (Terapi & Advis) tanpa duplikasi nama
        const existingPNames = new Set(existingTodayNote.P.map((item) => item.nama_item.trim().toLowerCase()))
        const newP = form.P.filter((item) => item.nama_item.trim() && !existingPNames.has(item.nama_item.trim().toLowerCase()))
        const mergedP = [...existingTodayNote.P, ...newP]

        // Gabungkan Lampiran
        const existingAtts = existingTodayNote.attachments || []
        const newAtts = attachments.map((a) => ({ name: a.name, type: a.type, dataUrl: a.dataUrl, url: a.url, kategori: a.kategori, tag: a.tag }))
        const mergedAtts = [...existingAtts, ...newAtts]

        const metrics = extractClinicalMetrics({
          S: mergedS,
          O_pemfis: mergedPemfis,
          O_penunjang: mergedPenunjang,
        })

        await db.progressNotes.update(existingTodayNote.id, {
          S: mergedS,
          O_pemfis: mergedPemfis,
          O_penunjang: mergedPenunjang,
          A: mergedA,
          P: mergedP,
          attachments: mergedAtts,
          metrics,
        })
      } else {
        // Catatan pertama untuk hari ini
        const cleanPenunjang = normalizePenunjangText(form.O_penunjang.trim())
        const metrics = extractClinicalMetrics({
          S: form.S.trim(),
          O_pemfis: form.O_pemfis.trim(),
          O_penunjang: cleanPenunjang,
        })

        const isNewPatientAdmission = !selectedPatient
        const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':')

        await db.progressNotes.add({
          patient_id: p.id,
          tanggal: todayStr,
          waktu: nowTime,
          tipe_note: isNewPatientAdmission ? 'kajian_awal' : 'visite',
          S: form.S.trim(),
          O_pemfis: form.O_pemfis.trim(),
          O_penunjang: cleanPenunjang,
          A: form.A.filter((d) => d.nama_diagnosis.trim()),
          P: form.P,
          attachments: attachments.map((a) => ({ name: a.name, type: a.type, dataUrl: a.dataUrl, url: a.url, kategori: a.kategori, tag: a.tag })),
          metrics,
        })
      }

      // Simpan lampiran penunjang (EKG, Lab, Radiologi) terkonsolidasi per modalitas medis baku
      const penunjangAtts = attachments.filter((a) => a.kategori === 'penunjang')
      if (penunjangAtts.length > 0) {
        const groups: Record<'Radiologi' | 'Laboratorium' | 'Lainnya', typeof penunjangAtts> = {
          Radiologi: [],
          Laboratorium: [],
          Lainnya: [],
        }

        for (const att of penunjangAtts) {
          const lower = (att.name + ' ' + (att.tag || '')).toLowerCase()
          if (/ct|mri|rontgen|foto|thorax|xray|radiologi/i.test(lower)) {
            groups.Radiologi.push(att)
          } else if (/lab|darah|urine|urin|gda|gds|gdp|gd2pp|gd\s*stick|gd\s*stik|gula\s*darah|hba1c|elektrolit|se/i.test(lower)) {
            groups.Laboratorium.push(att)
          } else {
            if (/ct|msct|mri|rontgen|thorax/i.test(form.O_penunjang.toLowerCase())) {
              groups.Radiologi.push(att)
            } else if (/lab|darah|gda|gds|gdp|gd2pp|gd\s*stick|gd\s*stik|gula\s*darah|hba1c|leuko|hb/i.test(form.O_penunjang.toLowerCase())) {
              groups.Laboratorium.push(att)
            } else {
              groups.Lainnya.push(att)
            }
          }
        }

        const cleanHasil = normalizePenunjangText(form.O_penunjang)
        for (const [katKey, atts] of Object.entries(groups) as ['Radiologi' | 'Laboratorium' | 'Lainnya', typeof penunjangAtts][]) {
          if (atts.length === 0) continue
          const namaBaku = resolvePenunjangModalityName(katKey, form.O_penunjang)

          await db.penunjang.add({
            patient_id: p.id,
            tanggal: todayStr,
            kategori: katKey,
            nama_pemeriksaan: namaBaku,
            hasil: cleanHasil || 'Dokumen hasil pemeriksaan terlampir',
            status: 'selesai',
            sumber: 'doctoid',
            bacaan_doctoid: cleanHasil || '',
            attachments: atts.map((att) => ({ id: att.id, name: att.name, type: att.type, dataUrl: att.dataUrl, url: att.url })),
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
        }
      }

      if (form.P.length > 0) {
        await catatTerapi(
          buatKonteks(form.S, form.A.map((d) => d.nama_diagnosis)),
          form.P.map(({ nama_item, dosis_keterangan, kategori }) => ({ nama_item, dosis_keterangan, kategori })),
        )
      }

      // Pelajari revisi regex bila ada teks mentah
      if (lastParsedRef.current?.raw) {
        const origRaw = lastParsedRef.current.raw
        const origFields = lastParsedRef.current.fields
        const currentNama = form.nama_depan.trim()

        if (
          currentNama &&
          currentNama.length >= 2 &&
          !isGenderToken(currentNama) &&
          currentNama.toLowerCase() !== origFields.nama_depan.toLowerCase()
        ) {
          const rule = synthesizeRegexRule(origRaw, 'nama_depan', currentNama)
          if (rule) {
            await db.regexRules.add({
              field: rule.field,
              pattern: rule.pattern,
              flags: rule.flags,
              hospital_id: p.hospital_id || undefined,
              source: 'user',
              hits: 1,
              created_at: new Date().toISOString(),
            })
          }
        }
        lastParsedRef.current = null
      }

      await db.brainstormDraft.delete(1)
      clearParserNotifications({ type: 'brainstorm' }).catch(() => {})
      setRaw('')
      setAttachments([])
      setKomentarAnalisis('')
      setForm(emptyForm())
      setSelectedPatient(null)
      setDetectedPatient(null)
      setHospitalId(0)
      setWardId(0)
      notify(`CPPT hari ini untuk ${p.nama_depan} berhasil diperbarui`)
      navigate(`/pasien/${p.id}`)
    } catch (err: any) {
      alert(err?.message || 'Gagal memperbarui CPPT pasien.')
    }
  }

  // Pemeriksaan klinis lokal (100% offline tanpa AI): duplikasi, segolongan, kontraindikasi, PDx, & konsul kompetensi
  const clinicalNotices = useMemo(
    () =>
      evaluateClinicalGuardrails({
        S: form.S,
        O_pemfis: form.O_pemfis,
        O_penunjang: form.O_penunjang,
        A: form.A,
        P: form.P,
        jaminan: form.jaminan,
      }),
    [form.S, form.O_pemfis, form.O_penunjang, form.A, form.P, form.jaminan]
  )

  const therapyConflictMap = useMemo(() => getTherapyConflictMap(form.P), [form.P])

  const isPtxOutOfOrder = useMemo(() => {
    const ptxOnly = form.P.filter((it) => it.kategori !== 'Diagnostik' && it.nama_item.trim())
    if (ptxOnly.length < 2) return false
    const sorted = sortTherapyItems(ptxOnly)
    return ptxOnly.some((item, idx) => item !== sorted[idx])
  }, [form.P])

  // Diff ringkas untuk Usulan Analisis AI (hanya tampilkan yang benar-benar ditambah, diubah dosis bermakna, atau dihapus)
  const analysisDiff = useMemo(() => {
    if (!stagedAnalysis) return null

    const normDx = (s: string) =>
      s
        .toLowerCase()
        .replace(/\s*\[[a-z]\d{2}(?:\.\d+)?\]\s*/gi, ' ')
        .replace(/\([^)]*\)/g, ' ')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()

    const isSameDx = (a: string, b: string) => {
      const na = normDx(a)
      const nb = normDx(b)
      if (!na || !nb) return false
      return na === nb || (na.length >= 5 && nb.length >= 5 && (na.includes(nb) || nb.includes(na)))
    }

    const normTherapySemantic = (s: string) =>
      normalizeTherapyName(s)
        .replace(/\bhead of bed\b|\bhob\b/g, 'hobe')
        .replace(/\boksigenasi\b|\boksigen\b|\bnasal kanul\b|\bnc\b/g, 'o2')
        .replace(/\bnacl\b/g, 'ns')
        .replace(/\baspirin\b|\bminiaspi\b/g, 'aspilet')
        .replace(/\bbetahistine mesylate\b/g, 'betahistine')
        .replace(/\btanpa kontras\b/g, 'non kontras')
        .replace(/\s+/g, ' ')
        .trim()

    const isSameTherapy = (a: string, b: string) => {
      const na = normTherapySemantic(a)
      const nb = normTherapySemantic(b)
      if (!na || !nb) return false
      return na === nb || (na.length >= 4 && nb.length >= 4 && (na.includes(nb) || nb.includes(na)))
    }

    const normDoseCore = (d: string) =>
      d
        .toLowerCase()
        .replace(/\([^)]*(?:statin|gastroprotektor|neuroprotektan|maintanance|maintenance|sintomatis|evaluasi|antiplatelet|lipid)[^)]*\)/gi, '')
        .replace(/\btetes per menit\b/g, 'tpm')
        .replace(/×/g, 'x')
        .replace(/\s+/g, '')
        .trim()

    const addedA = stagedAnalysis.A
      .map((dx, idx) => ({ dx, idx }))
      .filter(({ dx }) => dx.nama_diagnosis.trim() && !form.A.some((fa) => isSameDx(fa.nama_diagnosis, dx.nama_diagnosis)))

    const removedA = form.A.filter(
      (dx) => dx.nama_diagnosis.trim() && !stagedAnalysis.A.some((sa) => isSameDx(sa.nama_diagnosis, dx.nama_diagnosis))
    )

    const addedP: { item: TerapiItem; idx: number }[] = []
    const changedP: { item: TerapiItem; oldDose: string; idx: number }[] = []

    stagedAnalysis.P.forEach((item, idx) => {
      if (!item.nama_item.trim()) return
      const existing = form.P.find((fp) => isSameTherapy(fp.nama_item, item.nama_item))
      if (!existing) {
        addedP.push({ item, idx })
      } else {
        const oldDose = (existing.dosis_keterangan || '').trim()
        const newDose = (item.dosis_keterangan || '').trim()
        if (newDose && normDoseCore(oldDose) !== normDoseCore(newDose)) {
          changedP.push({ item, oldDose, idx })
        }
      }
    })

    const removedP = form.P.filter(
      (p) => p.nama_item.trim() && !stagedAnalysis.P.some((sp) => isSameTherapy(sp.nama_item, p.nama_item))
    )

    return { addedA, removedA, addedP, changedP, removedP }
  }, [stagedAnalysis, form.A, form.P])

  /* ---- Handlers ---- */
  const handleAttachFile = async (file: File, kategori: Kategori) => {
    try {
      let dataUrl: string
      if (file.type.startsWith('image/')) {
        dataUrl = await compressImage(file)
      } else {
        dataUrl = await fileToBase64(file)
      }
      setAttachments(prev => [...prev, {
        id: Math.random().toString(36).substring(7),
        name: file.name,
        type: file.type || 'application/octet-stream',
        dataUrl,
        kategori,
      }])
    } catch {
      notify('Gagal memproses file.')
    }
  }

  const handlePaste = useCallback(async (e: React.ClipboardEvent | ClipboardEvent) => {
    const clipData = 'clipboardData' in e ? e.clipboardData : null
    if (!clipData) return

    const items = clipData.items
    const files = clipData.files
    const imageFiles: File[] = []

    if (items && items.length > 0) {
      for (let i = 0; i < items.length; i++) {
        const item = items[i]
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile()
          if (file) imageFiles.push(file)
        }
      }
    } else if (files && files.length > 0) {
      for (let i = 0; i < files.length; i++) {
        if (files[i].type.startsWith('image/')) {
          imageFiles.push(files[i])
        }
      }
    }

    if (imageFiles.length > 0) {
      e.preventDefault()
      for (const file of imageFiles) {
        await handleAttachFile(file, 'penunjang')
      }
      notify(`${imageFiles.length} foto disematkan ke Lampiran Penunjang (EKG/Lab/Radiologi)`)
    }
  }, [])

  useEffect(() => {
    const onWindowPaste = (e: ClipboardEvent) => {
      handlePaste(e)
    }
    window.addEventListener('paste', onWindowPaste)
    return () => window.removeEventListener('paste', onWindowPaste)
  }, [handlePaste])

  const runProcessSimrsImage = async (file: File) => {
    setBusy('ai')
    try {
      notify('Menganalisis foto layar SIMRS / berkas SPRI...')
      // 1. Kompresi gambar menjadi WebP max 1600px untuk kecepatan transmisi & ketajaman teks SIMRS
      const webp = await convertToWebP(file, 1600, 0.85)

      // 2. Langsung lampirkan foto ke Lampiran Penunjang (Optimistic & Safe — ala LogMeal)
      // Sekalipun proses AI lambat atau dokter langsung simpan, foto asli tidak hilang!
      const simrsAttId = Math.random().toString(36).substring(7)
      setAttachments((prev) => [
        ...prev,
        {
          id: simrsAttId,
          name: `SIMRS_${getLocalDateString()}`,
          type: 'image/webp',
          dataUrl: webp,
          kategori: 'penunjang',
          tag: 'Lab',
        },
      ])

      // 3. Siapkan prompt konteks spesifik untuk layar monitor komputer SIMRS / SPRI admisi MRS
      const selectedHosp = hospitals.find((h) => h.id === hospitalId)
      const contextPrompt = selectedHosp
        ? `Faskes RS: ${selectedHosp.nama}\nFoto Layar Monitor Komputer SIMRS / Lembar SPRI Admisi Masuk Rumah Sakit (MRS)`
        : `Foto Layar Monitor Komputer SIMRS / Lembar SPRI Admisi Masuk Rumah Sakit (MRS)`

      // 4. Panggil rapikan multimodal AI
      const r = await rapikan(contextPrompt, [{ type: 'image/webp', dataUrl: webp }], false)

      const tglMrs = r.tgl_mrs || today()
      const tglOnset = r.tgl_onset || tglMrs

      // 5. Update form state dengan data hasil parse
      const { title: resolvedTitle, nama_depan: resolvedNama } = splitTitleAndName(
        r.nama_depan || form.nama_depan,
        (r.title as any) || form.title
      )

      lastParsedRef.current = {
        raw: '[Foto Layar SIMRS]',
        hospitalId: hospitalId || undefined,
        fields: {
          nama_depan: resolvedNama,
          no_rm: r.no_rm || '',
          usia: r.usia || '',
        },
      }

      setForm((prev) => {
        const mergedPemfis = r.O_pemfis ? (prev.O_pemfis ? prev.O_pemfis + '\n\n' + r.O_pemfis : r.O_pemfis) : prev.O_pemfis
        const mergedPenunjang = r.O_penunjang ? (prev.O_penunjang ? prev.O_penunjang + '\n\n' + r.O_penunjang : r.O_penunjang) : prev.O_penunjang
        const splitO = splitStrayScoresFromPenunjang(mergedPemfis, mergedPenunjang)
        return {
          ...prev,
          title: resolvedTitle,
          nama_depan: resolvedNama,
          usia: r.usia || prev.usia,
          no_rm: r.no_rm || prev.no_rm,
          jaminan: (r.jaminan as any) || prev.jaminan || 'BPJS',
          tgl_mrs: tglMrs,
          tgl_onset: tglOnset,
          S: r.S ? (prev.S && prev.S.trim() !== '-' && prev.S.trim() !== '' ? prev.S + '\n\n' + r.S : r.S) : prev.S,
          O_pemfis: splitO.O_pemfis,
          O_penunjang: normalizePenunjangText(splitO.O_penunjang),
          A: r.A && r.A.length > 0 ? r.A : prev.A,
          P: r.P && r.P.length > 0
            ? r.P.map((it) => ({
                ...it,
                tgl_mulai: tglMrs,
                tgl_stop: null,
                status: 'aktif' as const,
              }))
            : prev.P,
        }
      })

      // Simpan regex baru jika AI menemukan pola pengenalan baru
      if (r.regex_baru) {
        await simpanRegexBaru(r.regex_baru)
      }

      flashHighlight(['nama_depan', 'usia', 'no_rm', 'S', 'O_pemfis', 'O_penunjang', 'A', 'P'], 'amber')
      const pName = resolvedNama ? `${resolvedTitle ? resolvedTitle + ' ' : ''}${resolvedNama}` : 'Pasien'
      notifyParserFinished(pName, 'Layar SIMRS berhasil dimasukkan ke form', {
        type: 'brainstorm',
        route: '/brainstorm',
        patientName: pName,
      })
      notify(`Data ${pName} siap diterapkan ke form`)
    } catch (e: any) {
      console.warn('Gagal memproses gambar SIMRS via AI multimodal:', e)
      notify('AI Vision terkendala. Foto SIMRS aman tersimpan di Lampiran Penunjang; Anda bisa klik "Pindai Lampiran" untuk mengulangi.')
    } finally {
      setBusy('')
    }
  }

  const runOcr = runProcessSimrsImage

  const handleClearConfirmed = async () => {
    setShowClearConfirmModal(false)
    setForm(emptyForm())
    setRaw('')
    setAttachments([])
    setKomentarAnalisis('')
    setStagedAnalysis(null)
    setSelectedPatient(null)
    setDetectedPatient(null)
    setHospitalId(0)
    setWardId(0)
    await db.brainstormDraft.delete(1)
    clearParserNotifications({ type: 'brainstorm' }).catch(() => {})
    notify('Formulir berhasil dikosongkan')
  }

  const runAnalisis = async () => {
    setBusy('analisis')
    setStagedAnalysis(null)
    setKomentarAnalisis('')
    try {
      const dataToAnalyze = JSON.stringify({
        S: form.S,
        O_pemfis: form.O_pemfis,
        O_penunjang: form.O_penunjang,
        A: form.A,
        P: form.P
      }, null, 2)
      
      const r = await analisisKasus(dataToAnalyze)
      setStagedAnalysis({
        A: sortDiagnosisItems(r.A),
        P: sortTherapyItems(r.P.map(p => ({
          ...p,
          nama_item: formatClinicalItemCase(p.nama_item),
          dosis_keterangan: formatClinicalDoseCase(p.dosis_keterangan),
          tgl_mulai: today(),
          tgl_stop: null,
          status: 'aktif' as const
        }))),
        komentar: r.komentar || ''
      })
      notify('Analisis klinis selesai. Silakan periksa usulan di bawah tombol Analisis.')
    } catch (e: any) {
      alert(e.message)
    } finally {
      setBusy('')
    }
  }

  const handleAnalisisClick = () => {
    if (!form.S.trim() && !form.O_pemfis.trim()) {
      sRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      flashHighlight(['S', 'O_pemfis'], 'red')
      return notify('Isi S atau O Pemeriksaan Fisik dulu sebelum Analisis.')
    }
    runAnalisis()
  }

  const toggleMic = () => {
    if (listening) {
      recRef.current?.stop()
      return
    }
    const SR = window.SpeechRecognition ?? window.webkitSpeechRecognition
    if (!SR) return notify('Browser ini tidak mendukung dikte suara.')
    const rec = new SR()
    rec.lang = 'id-ID'
    rec.continuous = true
    rec.interimResults = false
    rec.onresult = (e: SpeechRecognitionEvent) => {
      const t = Array.from(e.results).slice(e.resultIndex).map((r) => r[0].transcript).join(' ')
      setRaw((r) => (r ? r + ' ' : '') + t.trim())
    }
    rec.onend = () => setListening(false)
    rec.onerror = () => setListening(false)
    recRef.current = rec
    rec.start()
    setListening(true)
  }

  /* ---- parsing ---- */

  // Draft sudah ada isinya → mode "tambah", bukan kasus baru: jangan pernah timpa field yang sudah terisi
  const applyMerge = (data: LocalParseResult) => {
    const changed: string[] = []
    const patch: Partial<FormState> = {}

    ;(['title', 'nama_depan', 'usia', 'no_rm', 'tgl_mrs', 'tgl_onset'] as const).forEach((k) => {
      if (data[k] && !form[k]) { patch[k] = data[k]; changed.push(k) }
    })
    if (data.jaminan && !form.jaminan) { patch.jaminan = data.jaminan; changed.push('jaminan') }

    ;(['S', 'O_pemfis', 'O_penunjang'] as const).forEach((k) => {
      const incoming = data[k].trim()
      if (!incoming) return
      const existing = form[k].trim()
      if (!existing) { patch[k] = incoming; changed.push(k) }
      else if (!existing.includes(incoming)) { patch[k] = existing + '\n' + incoming; changed.push(k) }
    })
    if (patch.O_pemfis !== undefined || patch.O_penunjang !== undefined) {
      const splitO = splitStrayScoresFromPenunjang(patch.O_pemfis ?? form.O_pemfis, patch.O_penunjang ?? form.O_penunjang)
      patch.O_pemfis = splitO.O_pemfis
      patch.O_penunjang = normalizePenunjangText(splitO.O_penunjang)
    }

    if (data.A.length) {
      const existingNames = new Set(form.A.map((d) => d.nama_diagnosis.toLowerCase().trim()))
      const baru = data.A.filter((d) => d.nama_diagnosis.trim() && !existingNames.has(d.nama_diagnosis.toLowerCase().trim()))
      if (baru.length) { patch.A = sortDiagnosisItems([...form.A, ...baru]); changed.push('A') }
    }

    if (data.P.length) {
      const existingItems = new Set(form.P.map((p) => p.nama_item.toLowerCase().trim()))
      const baru = data.P.filter((p) => p.nama_item.trim() && !existingItems.has(p.nama_item.toLowerCase().trim()))
      if (baru.length) { patch.P = sortTherapyItems([...form.P, ...baru]); changed.push('P') }
    }

    if (Object.keys(patch).length) set(patch)
    flashHighlight(changed)
  }

  // Fragmen tanpa struktur SOAP (mis. "Ureum 100") — tetap tanpa AI, diarahkan ke field yang paling masuk akal
  const applyFragment = (text: string) => {
    const cls = classifyFragment(text)
    if (cls === 'terapi') {
      set({ P: [...form.P, lineToTerapi(text, today())] })
      flashHighlight(['P'])
    } else if (cls === 'penunjang') {
      const combined = form.O_penunjang.trim() ? form.O_penunjang + '\n' + text.trim() : text.trim()
      set({ O_penunjang: normalizePenunjangText(combined) })
      flashHighlight(['O_penunjang'])
    } else {
      set({ S: form.S.trim() ? form.S + '\n' + text.trim() : text.trim() })
      flashHighlight(['S'])
    }
  }

  const applyLocalParsedResult = (data: LocalParseResult, isDraftAktif: boolean) => {
    const isNamaBeda = !!data.nama_depan && (!form.nama_depan || data.nama_depan.toLowerCase() !== form.nama_depan.toLowerCase())
    const isKasusPenuh = !!data.nama_depan && (!!data.S || !!data.O_pemfis) && (data.A.length > 0 || data.P.length > 0)

    lastParsedRef.current = {
      raw,
      hospitalId: hospitalId || undefined,
      fields: {
        nama_depan: data.nama_depan || '',
        no_rm: data.no_rm || '',
        usia: data.usia || '',
      },
    }

    if (isDraftAktif && !isNamaBeda && !isKasusPenuh) {
      applyMerge(data)
      notify('Data ditambahkan ke form\nSilakan dicek sebelum disimpan')
    } else {
      set({
        title: data.title || (isNamaBeda ? '' : form.title),
        nama_depan: data.nama_depan || form.nama_depan,
        usia: data.usia || (isNamaBeda ? '' : form.usia),
        no_rm: data.no_rm || (isNamaBeda ? '' : form.no_rm),
        jaminan: data.jaminan || form.jaminan || 'BPJS',
        tgl_mrs: data.tgl_mrs || today(),
        tgl_onset: data.tgl_onset || data.tgl_mrs || today(),
        S: data.S,
        O_pemfis: data.O_pemfis,
        O_penunjang: data.O_penunjang,
        A: data.A,
        P: data.P.map((it) => ({ ...it, tgl_mulai: data.tgl_mrs || today(), tgl_stop: null, status: 'aktif' as const })),
      })
      notify('Data dimasukkan ke form\nSilakan dicek sebelum disimpan')
    }
    setRaw('')
  }

  const parseAi = async () => {
    const isDraftAktif = !!form.nama_depan.trim()
    const hasImageAttachment = attachments.some((a) => a.type.startsWith('image/'))
    const trimmedRaw = raw.trim()
    const isSmallFragment =
      isDraftAktif && !hasImageAttachment && trimmedRaw.length > 0 && !trimmedRaw.includes('\n') && trimmedRaw.length < 60

    // Fragmen singkat 1 baris pada draf aktif tetap diproses lokal seketika tanpa boros panggilan AI
    if (isSmallFragment) {
      const { data, success } = localParse(raw, regexRules)
      if (success) {
        applyLocalParsedResult(data, true)
        return
      }
      applyFragment(raw)
      notify('Data ditambahkan ke form\nSilakan dicek sebelum disimpan')
      setRaw('')
      return
    }

    // Jika offline atau belum ada API key, gunakan parser lokal (localParse)
    const canUseAi = (typeof navigator === 'undefined' || navigator.onLine !== false) && hasAvailableAiKey()
    if (!canUseAi && !hasImageAttachment) {
      const { data, success } = localParse(raw, regexRules)
      if (success) {
        applyLocalParsedResult(data, isDraftAktif)
        return
      }
      if (isDraftAktif && trimmedRaw) {
        applyFragment(raw)
        notify('Data ditambahkan ke form\nSilakan dicek sebelum disimpan')
        setRaw('')
        return
      }
    }

    // AI-First saat online (Gemini 3.5 Flash-Lite): tangguh untuk format chat IGD yang berubah-ubah
    setBusy('ai')
    try {
      const r = await rapikan(raw, attachments, false)
      const tglMrs = r.tgl_mrs || today()
      const tglOnset = r.tgl_onset || tglMrs
      const safeName = r.nama_depan && isLikelyDoctorMentionInRaw(raw, r.nama_depan) ? '' : (r.nama_depan || '')
      const { title: resolvedTitle, nama_depan: resolvedNama } = splitTitleAndName(
        safeName,
        safeName ? (r.title || '') : ''
      )
      lastParsedRef.current = {
        raw,
        hospitalId: hospitalId || undefined,
        fields: {
          nama_depan: resolvedNama,
          no_rm: r.no_rm || '',
          usia: r.usia || '',
        },
      }
      const splitAiO = splitStrayScoresFromPenunjang(r.O_pemfis, r.O_penunjang)
      set({
        ...r,
        title: resolvedTitle,
        nama_depan: resolvedNama,
        O_pemfis: splitAiO.O_pemfis,
        O_penunjang: normalizePenunjangText(splitAiO.O_penunjang),
        A: sortDiagnosisItems(r.A),
        jaminan: r.jaminan || 'BPJS',
        tgl_mrs: tglMrs,
        tgl_onset: tglOnset,
        P: sortTherapyItems(
          r.P.map((it) => ({
            ...it,
            nama_item: formatClinicalItemCase(it.nama_item),
            dosis_keterangan: formatClinicalDoseCase(it.dosis_keterangan),
            tgl_mulai: tglMrs,
            tgl_stop: null,
            status: 'aktif' as const,
          }))
        ),
      })
      await simpanRegexBaru(r.regex_baru)
      setRaw('')
      const pName = resolvedNama ? `${resolvedTitle ? resolvedTitle + ' ' : ''}${resolvedNama}` : 'Pasien'
      notifyParserFinished(pName, 'Catatan medis berhasil dimasukkan ke form', {
        type: 'brainstorm',
        route: '/brainstorm',
        patientName: pName,
      })
      notify(`Catatan medis ${pName} berhasil dimasukkan ke form`)
    } catch (e) {
      if (!hasImageAttachment && trimmedRaw) {
        const { data, success } = localParse(raw, regexRules)
        if (success) {
          applyLocalParsedResult(data, isDraftAktif)
          return
        }
        if (isDraftAktif) {
          applyFragment(raw)
          notify('Data ditambahkan ke form\nSilakan dicek sebelum disimpan')
          setRaw('')
          return
        }
      }
      notify((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  /* Kamus Regex Lokal: simpan pola baru yang diajarkan AI agar teks serupa berikutnya diparsing gratis */
  const simpanRegexBaru = async (rules?: { field: RegexField; pattern: string; flags: string }[]) => {
    if (!rules?.length) return
    const existing = regexRules ?? []
    for (const r of rules) {
      if (!r.field || !r.pattern) continue
      let reg: RegExp
      try {
        reg = new RegExp(r.pattern, r.flags) // validasi sintaks
      } catch {
        continue
      }
      if (r.field === 'nama_depan') {
        const m = raw.match(reg)
        const matchedVal = m?.[1]?.trim() || ''
        if (!matchedVal || !isValidPatientName(matchedVal) || isLikelyDoctorMentionInRaw(raw, matchedVal)) {
          continue
        }
      }
      const dup = existing.some((e) => e.field === r.field && e.pattern === r.pattern)
      if (dup) continue
      await db.regexRules.add({ ...r, hospital_id: hospitalId || undefined, source: 'ai', hits: 0, created_at: new Date().toISOString() })
    }
  }

  /* ---- simpan ---- */
  const scrollToInvalid = (el: HTMLElement | null, field: string) => {
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    flashHighlight([field], 'red')
  }

  const filteredPatients = useMemo(() => {
    if (!allPatients) return []
    const q = patientSearchQ.trim().toLowerCase()
    if (!q) return allPatients
    return allPatients.filter((p) =>
      [p.nama_depan, (p as any).inisial, p.no_rm, p.diagnosis_utama, p.jaminan].some(
        (v) => v && v.toLowerCase().includes(q)
      )
    )
  }, [allPatients, patientSearchQ])

  const filteredFaskesList = useMemo(() => {
    if (!hospitals) return []
    const q = faskesSearchQ.trim().toLowerCase()
    return hospitals.map((h) => {
      const hWards = (allWards || [])
        .filter((w) => w.hospital_id === h.id)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))

      if (!q) {
        return { hospital: h, wards: hWards }
      }

      const hospMatch = h.nama.toLowerCase().includes(q)
      const matchedWards = hospMatch
        ? hWards
        : hWards.filter((w) => w.nama.toLowerCase().includes(q))

      return { hospital: h, wards: matchedWards }
    }).filter((group) => group.wards.length > 0)
  }, [hospitals, allWards, faskesSearchQ])

  const simpan = async () => {
    if (!form.nama_depan.trim()) {
      scrollToInvalid(namaRef.current, 'nama_depan')
      return notify('Nama depan pasien wajib diisi.')
    }
    if (!hospitalId || !wardId) {
      scrollToInvalid(faskesRef.current, 'faskes')
      return notify('Pilih RS dan ruangan dulu (tambah di Pengaturan bila kosong).')
    }

    // Cari diagnosis utama dari A
    const dxUtama = form.A.find(d => d.kategori === 'Utama')?.nama_diagnosis || form.A[0]?.nama_diagnosis || ''
    
    let targetPatientId: number
    let patientToUse = selectedPatient

    if (!patientToUse && detectedPatient && detectedPatient.status_rawat === 'krs') {
      const keluarLabel = detectedPatient.keterangan_krs === 'Meninggal'
        ? 'MD'
        : detectedPatient.keterangan_krs === 'APS'
        ? 'APS'
        : detectedPatient.keterangan_krs === 'Alih Rawat'
        ? 'Alih Rawat'
        : detectedPatient.keterangan_krs === 'Rujuk'
        ? 'Rujuk'
        : detectedPatient.keterangan_krs === 'Lepas Rawat'
        ? 'Lepas Rawat'
        : 'KRS'
      const confirmReadmission = window.confirm(
        `Pasien ${detectedPatient.title || ''} ${detectedPatient.nama_depan} (No. RM: ${detectedPatient.no_rm}) sudah ada di Buku Log Pasien (Status: ${keluarLabel}).\n\nApakah ini episode RAWAT INAP BARU (Readmisi)?\n\n• Klik OK untuk menghubungkan riwayat buku log dan arsipkan riwayat rawat sebelumnya.\n• Klik Batal untuk membuat data pasien baru terpisah.`
      )
      if (confirmReadmission) {
        patientToUse = detectedPatient
        setSelectedPatient(detectedPatient)
      }
    }

    if (patientToUse && patientToUse.id) {
      targetPatientId = patientToUse.id
      // Arsipkan episode rawat sebelumnya jika ada data tgl_mrs lama
      const previousEpisode: RawatEpisode = {
        id: crypto.randomUUID(),
        tgl_mrs: patientToUse.tgl_mrs,
        tgl_krs: patientToUse.tgl_krs || (patientToUse.status_rawat === 'krs' ? today() : undefined),
        hospital_id: patientToUse.hospital_id,
        ward_id: patientToUse.lokasi_sekarang,
        diagnosis_utama: patientToUse.diagnosis_utama,
        keterangan_krs: patientToUse.keterangan_krs,
        detail_krs: patientToUse.detail_krs,
      }
      const existingHistory = patientToUse.riwayat_rawat || []
      const isAlreadyArchived = existingHistory.some(
        e => e.tgl_mrs === patientToUse.tgl_mrs && e.diagnosis_utama === patientToUse.diagnosis_utama
      )
      const updatedHistory = isAlreadyArchived ? existingHistory : [...existingHistory, previousEpisode]

      const wardCount = await db.patients
        .where('lokasi_sekarang')
        .equals(wardId)
        .filter((p) => p.status_rawat === 'aktif')
        .count()

      const cleanName = cleanNamaDepan(form.nama_depan, form.title)

      await db.patients.update(patientToUse.id, {
        hospital_id: hospitalId,
        title: form.title,
        nama_depan: cleanName,
        usia: form.usia.trim(),
        no_rm: form.no_rm.trim(),
        tgl_mrs: form.tgl_mrs,
        tgl_onset: form.tgl_onset,
        tgl_krs: undefined,
        keterangan_krs: undefined,
        detail_krs: undefined,
        diagnosis_utama: dxUtama.trim(),
        lokasi_sekarang: wardId,
        status_rawat: 'aktif',
        jaminan: form.jaminan,
        peran_rawat: form.peran_rawat || 'Leader',
        dpjp_utama: form.dpjp_utama || 'Neuro',
        tim_raber: form.tim_raber || [],
        riwayat_rawat: updatedHistory,
        order: wardCount + 1,
      })
    } else {
      const wardCount = await db.patients
        .where('lokasi_sekarang')
        .equals(wardId)
        .filter((p) => p.status_rawat === 'aktif')
        .count()

      const cleanName = cleanNamaDepan(form.nama_depan, form.title)

      targetPatientId = await db.patients.add({
        hospital_id: hospitalId,
        title: form.title,
        nama_depan: cleanName,
        usia: form.usia.trim(),
        no_rm: form.no_rm.trim(),
        tgl_mrs: form.tgl_mrs,
        tgl_onset: form.tgl_onset,
        diagnosis_utama: dxUtama.trim(),
        lokasi_sekarang: wardId,
        status_rawat: 'aktif',
        jaminan: form.jaminan,
        peran_rawat: form.peran_rawat || 'Leader',
        dpjp_utama: form.dpjp_utama || 'Neuro',
        tim_raber: form.tim_raber || [],
        order: wardCount + 1,
      }) as number
    }

    const cleanPenunjang = normalizePenunjangText(form.O_penunjang)
    const metrics = extractClinicalMetrics({
      S: form.S,
      O_pemfis: form.O_pemfis,
      O_penunjang: cleanPenunjang,
    })

    const noteDate = form.tgl_mrs || today()

    const isNewAdmission = !selectedPatient
    const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':')

    await db.progressNotes.add({
      patient_id: targetPatientId,
      tanggal: noteDate,
      waktu: nowTime,
      tipe_note: isNewAdmission ? 'kajian_awal' : 'visite',
      S: form.S, O_pemfis: form.O_pemfis, O_penunjang: cleanPenunjang, A: form.A, P: form.P,
      attachments: attachments.map(a => ({ name: a.name, type: a.type, dataUrl: a.dataUrl, url: a.url, kategori: a.kategori, tag: a.tag })),
      metrics,
    })

    // Simpan lampiran penunjang (EKG, Lab, Radiologi) terkonsolidasi per modalitas medis baku
    const penunjangAtts = attachments.filter((a) => a.kategori === 'penunjang')
    if (penunjangAtts.length > 0) {
      const groups: Record<'Radiologi' | 'Laboratorium' | 'Lainnya', typeof penunjangAtts> = {
        Radiologi: [],
        Laboratorium: [],
        Lainnya: [],
      }

      for (const att of penunjangAtts) {
        const lower = (att.name + ' ' + (att.tag || '')).toLowerCase()
        if (/ct|mri|rontgen|foto|thorax|xray|radiologi/i.test(lower)) {
          groups.Radiologi.push(att)
        } else if (/lab|darah|urine|urin|gda|gds|gdp|gd2pp|gd\s*stick|gd\s*stik|gula\s*darah|hba1c|elektrolit|se/i.test(lower)) {
          groups.Laboratorium.push(att)
        } else {
          if (/ct|msct|mri|rontgen|thorax/i.test(form.O_penunjang.toLowerCase())) {
            groups.Radiologi.push(att)
          } else if (/lab|darah|gda|gds|gdp|gd2pp|gd\s*stick|gd\s*stik|gula\s*darah|hba1c|leuko|hb/i.test(form.O_penunjang.toLowerCase())) {
            groups.Laboratorium.push(att)
          } else {
            groups.Lainnya.push(att)
          }
        }
      }

      for (const [katKey, atts] of Object.entries(groups) as ['Radiologi' | 'Laboratorium' | 'Lainnya', typeof penunjangAtts][]) {
        if (atts.length === 0) continue
        const namaBaku = resolvePenunjangModalityName(katKey, form.O_penunjang)

        await db.penunjang.add({
          patient_id: targetPatientId,
          tanggal: noteDate,
          kategori: katKey,
          nama_pemeriksaan: namaBaku,
          hasil: cleanPenunjang || 'Dokumen hasil pemeriksaan terlampir',
          status: 'selesai',
          sumber: 'doctoid',
          bacaan_doctoid: cleanPenunjang || '',
          attachments: atts.map((att) => ({ id: att.id, name: att.name, type: att.type, dataUrl: att.dataUrl, url: att.url })),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
      }
    }

    await catatTerapi(
      buatKonteks(form.S, form.A.map((d) => d.nama_diagnosis)),
      form.P.map(({ nama_item, dosis_keterangan, kategori }) => ({ nama_item, dosis_keterangan, kategori })),
    )

    // Cek dan pelajari pola ketikan IGD jika dokter merevisi isian form manual
    let learnedNewRule = false
    if (lastParsedRef.current?.raw) {
      const origRaw = lastParsedRef.current.raw
      const origFields = lastParsedRef.current.fields
      const currentNama = form.nama_depan.trim()
      const currentRm = form.no_rm.trim()
      const currentUsia = form.usia.trim()

      const learnedRulesToSave: { field: RegexField; pattern: string; flags: string }[] = []

      // A. Cek revisi nama
      if (
        currentNama &&
        currentNama.length >= 2 &&
        !isGenderToken(currentNama) &&
        currentNama.toLowerCase() !== origFields.nama_depan.toLowerCase()
      ) {
        const rule = synthesizeRegexRule(origRaw, 'nama_depan', currentNama)
        if (rule) learnedRulesToSave.push(rule)
      }

      // B. Cek revisi No. RM
      if (currentRm && currentRm.length >= 4 && currentRm !== origFields.no_rm) {
        const rule = synthesizeRegexRule(origRaw, 'no_rm', currentRm)
        if (rule) learnedRulesToSave.push(rule)
      }

      // C. Cek revisi Usia
      if (currentUsia && currentUsia !== origFields.usia) {
        const numOnly = currentUsia.match(/\d+/)
        if (numOnly) {
          const rule = synthesizeRegexRule(origRaw, 'usia', numOnly[0])
          if (rule) learnedRulesToSave.push(rule)
        }
      }

      if (learnedRulesToSave.length > 0) {
        for (const r of learnedRulesToSave) {
          const dup = (regexRules ?? []).some(
            (e) => e.field === r.field && e.pattern === r.pattern
          )
          if (!dup) {
            await db.regexRules.add({
              field: r.field,
              pattern: r.pattern,
              flags: r.flags,
              hospital_id: hospitalId || undefined,
              source: 'user',
              hits: 1,
              created_at: new Date().toISOString(),
            })
            learnedNewRule = true
          }
        }
      }
    }
    lastParsedRef.current = null

    await db.brainstormDraft.delete(1)
    clearParserNotifications({ type: 'brainstorm' }).catch(() => {})
    setRaw('')
    setAttachments([])
    setKomentarAnalisis('')
    setForm(emptyForm())
    setSelectedPatient(null)
    setDetectedPatient(null)
    // Faskes & ruangan sengaja dikosongkan lagi tiap pasien baru — cegah salah kamar kalau lupa ganti
    setHospitalId(0)
    setWardId(0)
    triggerCloudSync(50)
    const learnTag = learnedNewRule ? ' (Pola IGD dipelajari)' : ''
    notify(selectedPatient ? `Readmisi pasien tersimpan & riwayat tersambung${learnTag}` : `Pasien baru tersimpan${learnTag}`)
  }

  return (
    <>
    <main className="space-y-4 sm:space-y-5 p-4 sm:p-5 pb-44 sm:pb-40">

      {/* Banner Utama — Seragam */}
      <PageHeader
        title="Catat Pasien"
        rightSlot={
          <>
            <HeaderIconButton
              onClick={() => setShowInboxModal(true)}
              label="Pesan Konsulan Masuk"
              title="Pesan Konsulan Masuk"
            >
              <MessageSquare size={18} />
              {pendingInboxItems.length > 0 && (
                <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-xs font-semibold tabular-nums text-white shadow-sm">
                  {pendingInboxItems.length}
                </span>
              )}
            </HeaderIconButton>

            {isFormFilled && (
              <HeaderIconButton
                onClick={() => setShowClearConfirmModal(true)}
                variant="danger"
                label="Kosongkan formulir"
                title="Kosongkan formulir"
              >
                <X size={18} />
              </HeaderIconButton>
            )}
          </>
        }
      />

      {/* Indikator Latar Belakang jika Import Konsulan Sedang Berjalan */}
      {importingInboxId && !showInboxModal && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-primary/10 border border-primary/20 text-slate-800 animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" />
            <span className="text-xs font-semibold truncate">
              {importStepText || 'Memproses konsulan di latar belakang...'} ({Math.floor(importProgress)}%)
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowInboxModal(true)}
            className="text-xs font-bold text-primary hover:underline shrink-0 cursor-pointer"
          >
            Lihat Status
          </button>
        </div>
      )}

      {/* Banner Deteksi Pasien Lama / Aktif Realtime */}
      {detectedPatient && !selectedPatient && (
        <div className={`glass-card rounded-3xl border p-4 shadow-lg animate-in fade-in slide-in-from-top-2 ${
          detectedPatient.status_rawat === 'aktif'
            ? 'border-emerald-500/40 bg-emerald-500/10'
            : 'border-primary-soft/40'
        }`}>
          <div className="min-w-0 flex-1">
            {detectedPatient.status_rawat === 'aktif' ? (
              <>
                <div className="flex items-center gap-2">
                  <span className="inline-block size-2 rounded-full bg-emerald-500" />
                  <p className="text-xs font-semibold text-ink">Pasien sedang dirawat</p>
                </div>
                <p className="text-sm font-bold text-ink mt-1">
                  {detectedPatient.title ? `${detectedPatient.title} ` : ''}
                  <Masked value={detectedPatient.nama_depan} type="name" />
                  {detectedPatient.no_rm?.trim() ? (
                    <span className="text-xs font-normal text-ink-muted ml-1.5">
                      (RM: <Masked value={detectedPatient.no_rm} type="rm" />)
                    </span>
                  ) : null}
                </p>
                <div className="caption text-ink-muted mt-0.5 space-y-0.5">
                  <p>MRS: {formatDate(detectedPatient.tgl_mrs)}</p>
                  {detectedPatient.diagnosis_utama ? (
                    <p>{detectedPatient.diagnosis_utama}</p>
                  ) : null}
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleUpdateActivePatientSoap(detectedPatient)}
                    className="rounded-xl bg-primary hover:bg-primary-deep px-3.5 py-1.5 text-xs font-semibold text-white active:scale-95 transition-colors cursor-pointer"
                  >
                    Update CPPT
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectExistingPatient(detectedPatient, true)}
                    className="rounded-xl bg-surface px-3 py-1.5 text-xs font-semibold text-ink-muted hover:bg-surface/80 active:scale-95 transition-colors cursor-pointer"
                  >
                    Readmisi
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDismissedPatientId(detectedPatient.id!)
                      setDetectedPatient(null)
                    }}
                    className="rounded-xl bg-surface px-3.5 py-1.5 text-xs font-semibold text-ink-muted hover:bg-surface/80 active:scale-95 transition-colors cursor-pointer"
                  >
                    Pasien Berbeda
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <span className="inline-block size-2 rounded-full bg-amber-500" />
                  <p className="text-xs font-bold text-ink">
                    Pasien Lama Terdeteksi ({detectedPatient.keterangan_krs === 'Meninggal' ? 'MD' : detectedPatient.keterangan_krs === 'APS' ? 'APS' : detectedPatient.keterangan_krs === 'Alih Rawat' ? 'Alih Rawat' : detectedPatient.keterangan_krs === 'Rujuk' ? 'Rujuk' : 'KRS'})
                  </p>
                </div>
                <p className="text-sm font-bold text-ink mt-1">
                  {detectedPatient.title ? `${detectedPatient.title} ` : ''}
                  <Masked value={detectedPatient.nama_depan} type="name" />
                  {detectedPatient.no_rm?.trim() ? (
                    <span className="text-xs font-normal text-ink-muted ml-1.5">
                      (RM: <Masked value={detectedPatient.no_rm} type="rm" />)
                    </span>
                  ) : null}
                </p>
                <div className="caption text-ink-muted mt-0.5 space-y-0.5">
                  <p>
                    Status: {detectedPatient.keterangan_krs === 'Meninggal' ? 'MD' : detectedPatient.keterangan_krs === 'APS' ? 'APS' : detectedPatient.keterangan_krs === 'Alih Rawat' ? 'Alih Rawat' : detectedPatient.keterangan_krs === 'Rujuk' ? 'Rujuk' : 'KRS'}{detectedPatient.tgl_krs ? ` pada ${formatDate(detectedPatient.tgl_krs)}` : ''}{detectedPatient.detail_krs ? ` (${detectedPatient.detail_krs})` : ''} · MRS Sebelumnya: {formatDate(detectedPatient.tgl_mrs)}
                  </p>
                  {detectedPatient.diagnosis_utama ? (
                    <p>Dx Lalu: {detectedPatient.diagnosis_utama}</p>
                  ) : null}
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectExistingPatient(detectedPatient)}
                    className="rounded-xl bg-primary hover:bg-primary-deep px-3.5 py-1.5 text-xs font-semibold text-white active:scale-95 transition-colors cursor-pointer"
                  >
                    Readmisi
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDismissedPatientId(detectedPatient.id!)
                      setDetectedPatient(null)
                    }}
                    className="rounded-xl bg-surface px-3.5 py-1.5 text-xs font-semibold text-ink-muted hover:bg-surface/80 active:scale-95 transition-colors cursor-pointer"
                  >
                    Pasien Berbeda
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Indikator Mode Readmisi */}
      {selectedPatient && (
        <div className="rounded-3xl border border-amber-200 bg-amber-50 p-4 text-slate-900 animate-in fade-in slide-in-from-top-1 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-amber-800">
                Mode Readmisi · Rawat Inap Baru
              </p>
              <p className="mt-0.5 text-xs text-slate-800 truncate">
                Menyambung riwayat <b className="text-slate-900">{selectedPatient.title} {selectedPatient.nama_depan}</b> · RM <Masked value={selectedPatient.no_rm} type="rm" />
              </p>
              <p className="caption text-slate-600 mt-0.5">
                Rawat sebelumnya: {formatDate(selectedPatient.tgl_mrs)} {selectedPatient.diagnosis_utama ? `(${selectedPatient.diagnosis_utama})` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedPatient(null)
                notify('Beralih ke mode Pasien Baru')
              }}
              className="caption font-bold rounded-xl bg-white/20 hover:bg-white/30 px-3 py-1.5 text-white shrink-0 border border-white/20 transition-colors cursor-pointer"
            >
              Lepas
            </button>
          </div>
        </div>
      )}

      {/* KARTU 1: IDENTITAS & LOKASI PASIEN */}
      <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2 relative z-10">
        <div className="flex items-center justify-between pb-2 border-b border-slate-200">
          <h2 className="text-xs font-semibold text-slate-800">
            {selectedPatient ? 'Identitas Pasien (Readmisi)' : 'Identitas Pasien'}
          </h2>
          <div className="w-28 shrink-0">
            <CustomSelect
              value={selectedPatient ? 'Lama' : 'Baru'}
              onChange={(val) => {
                if (val === 'Lama') {
                  setPatientSearchQ('')
                  setShowSearchModal(true)
                } else {
                  setSelectedPatient(null)
                  notify('Beralih ke mode Pasien Baru')
                }
              }}
              options={['Baru', 'Lama']}
              buttonClassName="rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800"
            />
          </div>
        </div>

        {/* Baris 1: Gelar, Nama, Usia */}
        <div className="flex gap-2">
          <CustomSelect
            value={form.title}
            onChange={(val) => set({ title: val })}
            options={['dr.', 'Tn.', 'Ny.', 'Sdr.', 'Sdri.', 'An.', 'By.']}
            placeholder="Gelar"
            className="w-24 shrink-0"
          />
          <input
            ref={namaRef}
            value={form.nama_depan}
            onChange={(e) => {
              const val = e.target.value
              if (/^(?:dr\.|Tn\.|Ny\.|Sdr\.|Sdri\.|An\.|By\.)\s*/i.test(val)) {
                const { title: newTitle, nama_depan: newName } = splitTitleAndName(val, form.title)
                set({ title: newTitle, nama_depan: newName })
              } else {
                set({ nama_depan: val })
              }
            }}
            placeholder="Nama"
            className={inputCls + ' flex-1 min-w-0' + hl('nama_depan')}
          />
          <div className="relative w-20 shrink-0">
            <input
              value={form.usia.replace(/\s*thn?|\s*tahun/gi, '')}
              onChange={(e) => {
                const val = e.target.value.replace(/\s*thn?|\s*tahun/gi, '').trim()
                set({ usia: val ? `${val} th` : '' })
              }}
              placeholder="Usia"
              className={inputCls + ' text-center' + (form.usia ? ' pr-6' : '')}
            />
            {form.usia && (
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-ink-muted pointer-events-none">
                th
              </span>
            )}
          </div>
        </div>

        {/* Baris 2: No. RM & Jaminan */}
        <div className="grid grid-cols-2 gap-2">
          <input
            value={form.no_rm}
            onChange={(e) => set({ no_rm: e.target.value })}
            placeholder="No. RM"
            className={inputCls}
          />
          <CustomSelect
            value={form.jaminan}
            onChange={(val) => set({ jaminan: val as Jaminan })}
            options={['BPJS', 'Umum', 'Asuransi']}
            placeholder="Pilih Jaminan"
          />
        </div>

        {/* Baris Peran Rawat: Leader, Raber, Konsul */}
        <div className="space-y-2">
          <div className="grid grid-cols-3 gap-1.5">
            {(['Leader', 'Raber', 'Konsul'] as PeranRawat[]).map((role) => (
              <button
                key={role}
                type="button"
                onClick={() => {
                  set({
                    peran_rawat: role,
                    dpjp_utama: role === 'Leader' ? 'Neuro' : form.dpjp_utama === 'Neuro' ? 'IPD' : form.dpjp_utama,
                  })
                }}
                className={`min-h-[44px] py-2.5 rounded-2xl text-xs font-semibold border transition-colors cursor-pointer ${
                  form.peran_rawat === role
                    ? role === 'Leader'
                      ? 'bg-primary text-white border-primary shadow-xs'
                      : role === 'Raber'
                      ? 'bg-slate-800 text-white border-slate-800 shadow-xs'
                      : 'bg-sky-700 text-white border-sky-700 shadow-xs'
                    : 'bg-slate-100/90 text-slate-700 border-slate-300 hover:bg-white'
                }`}
              >
                {role}
              </button>
            ))}
          </div>

          {/* Jika Raber atau Konsul, pilih DPJP Utama langsung tanpa teks dobel */}
          {form.peran_rawat !== 'Leader' && (
            <CustomSelect
              value={form.dpjp_utama}
              onChange={(val) => set({ dpjp_utama: val })}
              options={[...DEPT_ALIH_RAWAT]}
              ariaLabel="KSM / Departemen"
            />
          )}
        </div>

        {/* Baris 3: Tgl Onset & Tgl MRS */}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <div className="h-5 flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-slate-700">Tgl Onset</label>
              {form.tgl_onset && (
                <span className="text-xs font-semibold text-slate-500 italic tabular-nums">
                  OH-{hariKe(form.tgl_onset)}
                </span>
              )}
            </div>
            <DateInput
              value={form.tgl_onset}
              onChange={(val) => set({ tgl_onset: val })}
              className={inputCls}
            />
          </div>
          <div>
            <div className="h-5 flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-slate-700">Tgl MRS</label>
              {form.tgl_mrs && (
                <span className="text-xs font-semibold text-slate-500 italic tabular-nums">
                  PH-{hariKe(form.tgl_mrs)}
                </span>
              )}
            </div>
            <DateInput
              value={form.tgl_mrs}
              onChange={(val) => set({ tgl_mrs: val })}
              className={inputCls}
            />
          </div>
        </div>

        {/* Baris 4: Faskes & Ruangan */}
        <div>
          <button
            ref={faskesRef}
            type="button"
            onClick={() => setShowFaskesModal(true)}
            className={inputCls + ' flex items-center justify-between text-left cursor-pointer' + hl('faskes')}
          >
            {hospitalId && wardId && hospitals && allWards ? (() => {
               const h = hospitals.find(x => x.id === hospitalId)
               const w = allWards.find(x => x.id === wardId)
               if (!h || !w) return <span className="text-slate-500 font-normal">Pilih Faskes & Ruangan</span>
               return (
                 <div className="flex items-center gap-2 truncate">
                   <span className="font-bold text-primary">{h.nama}</span>
                   <span className="text-ink-muted">›</span>
                   <span className="size-2.5 rounded-full shrink-0 shadow-xs" style={{ backgroundColor: w.kode_warna }} />
                   <span className="font-bold text-primary-deep">{w.nama}</span>
                 </div>
               )
            })() : (
              <span className="text-slate-500 font-normal">Pilih Faskes & Ruangan</span>
            )}
            <ChevronDown size={16} className="text-ink-muted shrink-0 ml-2" />
          </button>
        </div>
      </div>

      {/* S (SUBJEKTIF) */}
      <div className="pt-5 border-t border-slate-200 space-y-3 animate-in fade-in slide-in-from-bottom-2 relative z-0">
        <div className="pb-2 border-b border-slate-200">
          <h2 className="text-xs font-semibold text-slate-800">
            S (Subjektif)
          </h2>
        </div>
        <ResizableTextarea
          textareaRef={sRef}
          value={form.S}
          onChange={(e) => set({ S: e.target.value })}
          placeholder="Keluhan utama, RPS, RPD, RPO, RPK/Sosial, Alergi..."
          rows={5}
          className={textareaCls}
          highlightClass={hl('S')}
        />
      </div>

      {/* O (OBJEKTIF) */}
      <div className="pt-5 border-t border-slate-200 space-y-5 animate-in fade-in slide-in-from-bottom-2 relative z-0">
        <div className="pb-2 border-b border-slate-200">
          <h2 className="text-xs font-semibold text-slate-800">
            O (Objektif)
          </h2>
        </div>

        {/* Sub 1: Pemeriksaan Fisik */}
        <div className="space-y-2">
          <PemfisVisualizer
            value={form.O_pemfis}
            onChange={(val) => set({ O_pemfis: val })}
            label="Pemeriksaan Fisik"
            placeholder="TTV, status generalis, status neurologis..."
            rows={6}
            className={textareaCls}
            highlightClass={hl('O_pemfis')}
            gender={/^(?:ny|sdri)\b/i.test((form.title || '').trim()) ? 'P' : 'L'}
            headerRight={
              <button
                type="button"
                onClick={() => pemfisAttachRef.current?.click()}
                title="Lampirkan Foto Pemeriksaan Fisik"
                aria-label="Lampirkan Foto Pemeriksaan Fisik"
                className="p-1.5 rounded-xl text-slate-500 hover:text-primary hover:bg-primary/10 transition-colors cursor-pointer"
              >
                <Paperclip size={16} />
              </button>
            }
          />
          {attachments.filter((a) => a.kategori === 'pemfis').length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {attachments
                .filter((a) => a.kategori === 'pemfis')
                .map((a) => (
                  <ClinicalMediaCard
                    key={a.id}
                    item={a}
                    onDelete={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))}
                  />
                ))}
            </div>
          )}
        </div>

        {/* Sub 2: Penunjang */}
        <div className="space-y-2 pt-3 border-t border-slate-200">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-slate-700">
              Penunjang
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => penunjangAttachRef.current?.click()}
                title="Lampirkan CT/Lab/EKG"
                aria-label="Lampirkan CT/Lab/EKG"
                className="p-1.5 rounded-xl text-slate-500 hover:text-primary hover:bg-primary/10 transition-colors cursor-pointer"
              >
                <Paperclip size={16} />
              </button>
            </div>
          </div>
          <ResizableTextarea
            value={form.O_penunjang}
            onChange={(e) => set({ O_penunjang: e.target.value })}
            placeholder="Hasil laboratorium, rontgen, CT Scan, MRI, EKG..."
            rows={4}
            className={textareaCls}
            highlightClass={hl('O_penunjang')}
          />
          {attachments.filter((a) => a.kategori === 'penunjang').length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {attachments
                .filter((a) => a.kategori === 'penunjang')
                .map((a) => (
                  <ClinicalMediaCard
                    key={a.id}
                    item={a}
                    onDelete={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))}
                  />
                ))}
            </div>
          )}
        </div>
      </div>

      {/* KARTU 3: A (ASSESSMENT) */}
      <div className={'pt-5 border-t border-slate-200 space-y-4 animate-in fade-in slide-in-from-bottom-2 relative focus-within:z-30 ' + hl('A')}>
        <div className="pb-2 border-b border-slate-200">
          <h2 className="text-xs font-semibold text-slate-800">A (Assessment)</h2>
        </div>

        {/* Subjudul 1: Diagnosis Utama (1 item) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="block text-xs font-semibold text-primary">
              Diagnosis Utama
            </label>
            {(() => {
              const rawDx0 = form.A[0]?.nama_diagnosis || ''
              const emb0 = rawDx0.match(/\s*\[([A-Z]\d{2}(?:\.\d+)?)\]\s*$/i)?.[1] || ''
              const cleanDx0 = rawDx0.replace(/\s*\[[A-Z]\d{2}(?:\.\d+)?\]\s*$/i, '').trim()
              const code0 = form.A[0]?.icd10 || emb0 || resolveIcd10(cleanDx0)
              return code0 ? (
                <span className="text-xs font-mono font-semibold text-blue-700 bg-blue-50 border border-blue-200/80 px-2 py-0.5 rounded-md tabular-nums">
                  {code0}
                </span>
              ) : null
            })()}
          </div>
          <PredictiveInput
            type="diagnosis"
            value={(form.A[0]?.nama_diagnosis || '').replace(/\s*\[[A-Z]\d{2}(?:\.\d+)?\]\s*$/i, '').trim()}
            onChange={(val) => {
              const cleanVal = val.replace(/\s*\[[A-Z]\d{2}(?:\.\d+)?\]\s*$/i, '')
              const autoCode = resolveIcd10(cleanVal)
              const newA = [...form.A]
              if (newA.length === 0) {
                newA.push({ kategori: 'Utama', nama_diagnosis: cleanVal, icd10: autoCode })
              } else {
                newA[0] = { ...newA[0], kategori: 'Utama', nama_diagnosis: cleanVal, icd10: autoCode }
              }
              set({ A: newA })
            }}
            onSelect={(item) => {
              const emb = item.name.match(/\s*\[([A-Z]\d{2}(?:\.\d+)?)\]\s*$/i)?.[1] || ''
              const cleanName = item.name.replace(/\s*\[[A-Z]\d{2}(?:\.\d+)?\]\s*$/i, '').trim()
              const newA = [...form.A]
              if (newA.length === 0) {
                newA.push({ kategori: 'Utama', nama_diagnosis: cleanName, icd10: item.code || emb || resolveIcd10(cleanName) })
              } else {
                newA[0] = { ...newA[0], kategori: 'Utama', nama_diagnosis: cleanName, icd10: item.code || emb || resolveIcd10(cleanName) }
              }
              set({ A: newA })
            }}
            placeholder="Diagnosis utama pasien (mis. Stroke Iskemik Akut, ICH)..."
            className="w-full"
            inputClassName="w-full rounded-xl bg-slate-100/90 border border-slate-300 px-3.5 py-2.5 outline-none font-semibold text-slate-900 text-xs placeholder:text-slate-400 placeholder:font-normal focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
          />
        </div>

        {/* Subjudul 2: Diagnosis Sekunder */}
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <label className="block text-xs font-semibold text-slate-600">
            Diagnosis Sekunder
          </label>

          {form.A.slice(1).map((dx, idx) => {
            const actualIndex = idx + 1
            const embCode = dx.nama_diagnosis.match(/\s*\[([A-Z]\d{2}(?:\.\d+)?)\]\s*$/i)?.[1] || ''
            const cleanDxName = dx.nama_diagnosis.replace(/\s*\[[A-Z]\d{2}(?:\.\d+)?\]\s*$/i, '').trim()
            const displayIcd10 = dx.icd10 || embCode || resolveIcd10(cleanDxName)
            return (
              <div key={actualIndex} className="flex gap-2 items-center">
                <div className="flex-1 min-w-0">
                  <PredictiveInput
                    type="diagnosis"
                    value={cleanDxName}
                    onChange={(val) => {
                      const cleanVal = val.replace(/\s*\[[A-Z]\d{2}(?:\.\d+)?\]\s*$/i, '')
                      const newA = [...form.A]
                      newA[actualIndex] = { ...newA[actualIndex], nama_diagnosis: cleanVal, icd10: resolveIcd10(cleanVal) }
                      set({ A: newA })
                    }}
                    onSelect={(item) => {
                      const emb = item.name.match(/\s*\[([A-Z]\d{2}(?:\.\d+)?)\]\s*$/i)?.[1] || ''
                      const cleanName = item.name.replace(/\s*\[[A-Z]\d{2}(?:\.\d+)?\]\s*$/i, '').trim()
                      const newA = [...form.A]
                      newA[actualIndex] = { ...newA[actualIndex], nama_diagnosis: cleanName, icd10: item.code || emb || resolveIcd10(cleanName) }
                      set({ A: newA })
                    }}
                    placeholder={`Diagnosis sekunder ${actualIndex} (mis. Hipertensi, DM)...`}
                    className="w-full"
                    inputClassName="w-full rounded-xl bg-slate-100/90 border border-slate-300 px-3.5 py-2.5 outline-none font-semibold text-slate-900 text-xs placeholder:text-slate-400 placeholder:font-normal focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
                  />
                </div>
                {displayIcd10 && (
                  <span className="text-xs font-mono font-semibold text-blue-700 bg-blue-50 border border-blue-200/80 px-2 py-1 rounded-md shrink-0 tabular-nums">
                    {displayIcd10}
                  </span>
                )}
                <button
                  type="button"
                  aria-label="Hapus diagnosis sekunder"
                  className="p-1.5 cursor-pointer text-rose-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl shrink-0 transition-colors"
                  onClick={() => {
                    const newA = form.A.filter((_, j) => j !== actualIndex)
                    set({ A: newA })
                  }}
                >
                  <X size={16} strokeWidth={2.5} />
                </button>
              </div>
            )
          })}

          <button
            type="button"
            onClick={() => {
              const newA = form.A.length === 0
                ? [{ kategori: 'Utama' as const, nama_diagnosis: '', icd10: '' }, { kategori: 'Sekunder' as const, nama_diagnosis: '', icd10: '' }]
                : [...form.A, { kategori: 'Sekunder' as const, nama_diagnosis: '', icd10: '' }]
              set({ A: newA })
            }}
            className="text-xs font-bold text-primary hover:underline px-1 pt-1 cursor-pointer inline-flex items-center"
          >
            + Tambah Diagnosis
          </button>
        </div>
      </div>

      {/* KARTU 4: PLANNING DIAGNOSTIK */}
      <div className="pt-5 border-t border-slate-200 space-y-3 animate-in fade-in slide-in-from-bottom-2 relative focus-within:z-30">
        <div className="pb-2 border-b border-slate-200">
          <h2 className="text-xs font-semibold text-slate-800">Planning Diagnostik</h2>
        </div>

        <div className="space-y-2">
          {form.P.filter(it => it.kategori === 'Diagnostik').map((it) => {
            const originalIndex = form.P.indexOf(it)
            const embeddedIcdMatch = it.nama_item.match(/\s*\[(\d+(?:\.\d+)?)\]\s*$/)
            const displayProcName = embeddedIcdMatch ? it.nama_item.replace(/\s*\[\d+(?:\.\d+)?\]\s*$/, '').trim() : it.nama_item
            const displayIcd9 = it.icd9 || embeddedIcdMatch?.[1] || ''
            return (
              <div key={originalIndex} className="flex items-center gap-1.5">
                <input
                  value={displayProcName}
                  onChange={(e) => {
                    const val = e.target.value
                    const newP = [...form.P]
                    newP[originalIndex] = { ...newP[originalIndex], nama_item: val, icd9: resolveIcd9(val) || newP[originalIndex].icd9 }
                    set({ P: newP })
                  }}
                  placeholder="Nama Prosedur / Lab"
                  className="flex-1 min-w-0 rounded-xl bg-slate-100/90 border border-slate-300 px-3 py-2.5 outline-none font-semibold text-slate-900 text-xs placeholder:text-slate-400 placeholder:font-normal focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
                />

                {displayIcd9 && (
                  <span className="text-xs font-mono font-semibold text-primary bg-primary/10 border border-primary/20 px-1.5 py-1 rounded-md shrink-0 tabular-nums">
                    {displayIcd9}
                  </span>
                )}

                <input
                  value={it.dosis_keterangan}
                  onChange={(e) => {
                    const newP = [...form.P]
                    newP[originalIndex] = { ...newP[originalIndex], dosis_keterangan: e.target.value }
                    set({ P: newP })
                  }}
                  placeholder="Ket."
                  className="w-16 sm:w-24 rounded-xl bg-slate-100/90 border border-slate-300 px-2.5 py-2.5 outline-none text-xs text-slate-800 font-semibold placeholder:text-slate-400 placeholder:font-normal focus:bg-white focus:border-primary transition-colors shrink-0"
                />

                <button
                  type="button"
                  aria-label="Hapus planning diagnostik"
                  className="text-rose-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl cursor-pointer p-1.5 shrink-0 transition-colors"
                  onClick={() => set({ P: form.P.filter((_, j) => j !== originalIndex) })}
                >
                  <X size={16} strokeWidth={2.5} />
                </button>
              </div>
            )
          })}
        </div>

        <PredictiveInput
          type="procedure"
          value={newPdxInput}
          onChange={(val) => setNewPdxInput(val)}
          onSelect={(item) => {
            const embeddedCode = item.name.match(/\s*\[(\d+(?:\.\d+)?)\]\s*$/)?.[1] || ''
            const cleanName = item.name.replace(/\s*\[\d+(?:\.\d+)?\]\s*$/, '').trim()
            set({
              P: [
                ...form.P,
                {
                  ...lineToTerapi(cleanName, today()),
                  kategori: 'Diagnostik',
                  icd9: item.code || embeddedCode || '',
                },
              ],
            })
            setNewPdxInput('')
          }}
          onCustomSubmit={() => {
            if (!newPdxInput.trim()) return
            const cleanName = newPdxInput.trim()
            set({
              P: [
                ...form.P,
                {
                  ...lineToTerapi(cleanName, today()),
                  kategori: 'Diagnostik',
                  icd9: resolveIcd9(cleanName),
                },
              ],
            })
            setNewPdxInput('')
          }}
          placeholder="Tambah rencana diagnostik / ICD-9 (mis. CT-Scan, EKG, DL, Thorax)..."
          className="w-full"
          inputClassName={inputCls}
        />
      </div>

      {/* KARTU 5: PLANNING TERAPI */}
      <div className={'pt-5 border-t border-slate-200 space-y-3 animate-in fade-in slide-in-from-bottom-2 relative focus-within:z-30 ' + hl('P')}>
        <div className="pb-2 border-b border-slate-200 flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold text-slate-800">Planning Terapi</h2>
          {isPtxOutOfOrder && (
            <button
              type="button"
              onClick={() => set({ P: sortTherapyItems(form.P) })}
              className="text-xs font-semibold text-primary hover:text-primary-deep cursor-pointer transition-colors"
            >
              Rapikan Urutan
            </button>
          )}
        </div>

        <div className="space-y-2">
          {form.P
            .filter(it => it.kategori !== 'Diagnostik')
            .map((it) => {
              const originalIndex = form.P.indexOf(it)
              const conflictMsg = therapyConflictMap.get(originalIndex)
              const rowToneCls = conflictMsg
                ? 'bg-rose-50/80 border-rose-400 focus:bg-white focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15'
                : 'bg-slate-100/90 border-slate-300 focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10'
              return (
                <div key={originalIndex} className="space-y-1">
                  <div className="flex items-stretch gap-1.5 sm:gap-2">
                    <AutoWrapTextarea
                      value={it.nama_item}
                      onChange={(e) => {
                        const val = e.target.value
                        const isNonFarmako = /head\s*up|posisi|tirah\s*baring|diet|o2|oksigen|fisioterapi|mobilisasi|edukasi|ngt|kateter/i.test(val)
                        const newP = [...form.P]
                        newP[originalIndex] = {
                          ...newP[originalIndex],
                          nama_item: val,
                          kategori: isNonFarmako ? 'Non-Farmakologi' : 'Farmakologi',
                        }
                        set({ P: newP })
                      }}
                      placeholder="Nama Obat / Terapi"
                      className={`flex-1 min-w-0 rounded-xl border px-3 py-2.5 outline-none font-semibold text-slate-900 text-xs leading-snug placeholder:text-slate-400 placeholder:font-normal transition-colors resize-none overflow-hidden ${rowToneCls}`}
                    />

                    <AutoWrapTextarea
                      value={it.dosis_keterangan}
                      onChange={(e) => {
                        const newP = [...form.P]
                        newP[originalIndex] = { ...newP[originalIndex], dosis_keterangan: e.target.value }
                        set({ P: newP })
                      }}
                      placeholder="Dosis / Ket."
                      className={`flex-1 min-w-0 rounded-xl border px-3 py-2.5 outline-none text-xs leading-snug text-slate-800 font-semibold placeholder:text-slate-400 placeholder:font-normal transition-colors resize-none overflow-hidden ${rowToneCls}`}
                    />

                    <button
                      type="button"
                      aria-label="Hapus planning terapi"
                      className="text-rose-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl cursor-pointer p-1.5 shrink-0 self-center transition-colors"
                      onClick={() => set({ P: form.P.filter((_, j) => j !== originalIndex) })}
                    >
                      <X size={16} strokeWidth={2.5} />
                    </button>
                  </div>
                  {conflictMsg && (
                    <p className="text-xs font-medium text-rose-600 pl-1">{conflictMsg}</p>
                  )}
                </div>
              )
            })}
        </div>

        <PredictiveInput
          type="drug"
          value={newPtxInput}
          jaminan={form.jaminan}
          onChange={(val) => setNewPtxInput(val)}
          onSelect={(item) => {
            const isNonFarmako =
              item.category === 'Non-Farmakologi' ||
              /head\s*up|posisi|tirah\s*baring|diet|o2|oksigen|fisioterapi|mobilisasi|edukasi|ngt|kateter/i.test(item.name)
            set({
              P: [
                ...form.P,
                {
                  id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  nama_item: item.name,
                  dosis_keterangan: item.detail || '',
                  tgl_mulai: today(),
                  tgl_stop: null,
                  status: 'aktif',
                  kategori: isNonFarmako ? 'Non-Farmakologi' : 'Farmakologi',
                },
              ],
            })
            setNewPtxInput('')
          }}
          onCustomSubmit={() => {
            if (!newPtxInput.trim()) return
            const isNonFarmako = /head\s*up|posisi|tirah\s*baring|diet|o2|oksigen|fisioterapi|mobilisasi|edukasi|ngt|kateter/i.test(newPtxInput)
            set({
              P: [
                ...form.P,
                {
                  ...lineToTerapi(newPtxInput.trim(), today()),
                  kategori: isNonFarmako ? 'Non-Farmakologi' : 'Farmakologi',
                },
              ],
            })
            setNewPtxInput('')
          }}
          placeholder="Ketik obat / terapi Fornas (mis. Inj. Citicoline, Head up 30°)..."
          className="w-full"
          inputClassName={inputCls}
        />
      </div>

      {/* Peringatan & Saran Klinis Otomatis (Offline, Tanpa AI) — di luar kartu agar lebar & jelas */}
      {clinicalNotices.length > 0 && (
        <div className="rounded-3xl bg-rose-500/10 p-4 space-y-2.5">
          <div className="flex items-center">
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-rose-500 text-white text-xs font-black">
              !
            </span>
          </div>
          <div className="divide-y divide-rose-200/60">
            {clinicalNotices.map((n) => {
              const titleCls =
                n.severity === 'critical'
                  ? 'text-rose-700'
                  : n.severity === 'warning'
                  ? 'text-amber-800'
                  : 'text-slate-900'
              return (
                <div key={n.id} className="py-2 first:pt-0 last:pb-0 space-y-1.5 text-xs">
                  <div>
                    <span className={`font-bold ${titleCls}`}>{n.title}</span>
                    {n.detail && <p className="text-slate-700 leading-snug mt-0.5">{n.detail}</p>}
                  </div>
                  {(n.swapPrimaryIndex !== undefined || n.suggestedItem) && (
                    <div className="flex flex-wrap gap-2">
                      {n.swapPrimaryIndex !== undefined && (
                        <button
                          type="button"
                          onClick={() => {
                            const idx = n.swapPrimaryIndex!
                            const targetDx = form.A[idx]
                            if (!targetDx) return
                            const rest = form.A.filter((_, i) => i !== idx).map((d) => ({ ...d, kategori: 'Sekunder' as const }))
                            set({
                              A: [{ ...targetDx, kategori: 'Utama' as const }, ...rest],
                            })
                          }}
                          className="cursor-pointer rounded-xl bg-white/90 hover:bg-white px-3 py-1.5 text-xs font-bold text-primary transition-colors"
                        >
                          Jadikan Diagnosis Utama
                        </button>
                      )}
                      {n.suggestedItem && (
                        <button
                          type="button"
                          onClick={() => {
                            const sug = n.suggestedItem!
                            set({
                              P: [
                                ...form.P,
                                {
                                  nama_item: sug.nama_item,
                                  icd9: sug.icd9,
                                  dosis_keterangan: sug.dosis_keterangan,
                                  kategori: sug.kategori,
                                  tgl_mulai: today(),
                                  tgl_stop: null,
                                  status: 'aktif',
                                },
                              ],
                            })
                          }}
                          className="cursor-pointer rounded-xl bg-white/90 hover:bg-white px-3 py-1.5 text-xs font-bold text-primary transition-colors"
                        >
                          + Tambah
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Tombol Aksi Form + Chat Bubble Analisis Menyambung */}
      <div className="pt-2">
      <div className="flex items-stretch gap-2 w-full">
        <button
          type="button"
          onClick={handleAnalisisClick}
          disabled={busy === 'analisis'}
          className={`flex-1 flex cursor-pointer items-center justify-center gap-1.5 bg-blue-100 px-3 py-3 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-200 active:scale-95 disabled:active:scale-100 ${
            stagedAnalysis || komentarAnalisis
              ? 'rounded-t-2xl rounded-b-none pb-4 -mb-2 relative z-10'
              : 'rounded-2xl'
          } ${busy === 'analisis' || (!form.S.trim() && !form.O_pemfis.trim()) ? 'opacity-50' : ''}`}
        >
          {busy === 'analisis' && <Loader2 size={16} className="animate-spin" />}
          <span>Analisis</span>
        </button>
        <button
          type="button"
          disabled={form.A.length === 0 && form.P.length === 0}
          onClick={async () => {
            const txt = formatWaConsultReply(form.A, form.P)
            if (!txt) return notify('Isi Diagnosis atau Terapi dulu sebelum menyalin.')
            try {
              await navigator.clipboard.writeText(txt)
              notify('Format A & P disalin ke clipboard')
            } catch {
              notify('Gagal menyalin teks')
            }
          }}
          className={`flex-1 flex cursor-pointer items-center justify-center rounded-2xl border border-slate-300 bg-white px-3 py-3 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 active:scale-95 ${form.A.length === 0 && form.P.length === 0 ? 'opacity-50' : ''}`}
        >
          Salin AP
        </button>
        <button
          type="button"
          onClick={simpan}
          disabled={busy === 'analisis'}
          className={`flex-[1.3] flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl bg-primary hover:bg-primary-deep px-4 py-3 text-xs font-semibold text-white transition-colors active:scale-95 disabled:active:scale-100 ${busy === 'analisis' || !form.nama_depan.trim() ? 'opacity-50' : ''}`}
        >
          <span>Simpan</span>
        </button>
      </div>

      {/* Komentar Analisis Tersimpan — Menyambung sebagai chat bubble dari tombol Analisis */}
      {komentarAnalisis && !stagedAnalysis && (
        <div className="rounded-3xl rounded-tl-none bg-blue-100 p-4 text-xs text-blue-950 leading-relaxed animate-in fade-in">
          <p>{komentarAnalisis}</p>
        </div>
      )}

      {/* Review Usulan Analisis — Menyambung sebagai chat bubble dari tombol Analisis (tanpa kotak di dalam kotak) */}
      {stagedAnalysis && analysisDiff && (
        <div className="rounded-3xl rounded-tl-none bg-blue-100 p-4 sm:p-5 space-y-3.5 animate-in fade-in">
          {stagedAnalysis.komentar && (
            <p className="text-xs text-blue-950 leading-relaxed">
              {stagedAnalysis.komentar}
            </p>
          )}

          {/* Diff Diagnosis */}
          {(analysisDiff.addedA.length > 0 || analysisDiff.removedA.length > 0) && (
            <div className="space-y-1 pt-2 border-t border-blue-200/80 divide-y divide-blue-200/60">
              <div className="text-xs font-bold text-blue-900 pb-1">Perubahan Diagnosis (A)</div>
              {analysisDiff.addedA.map(({ dx, idx }) => (
                <div key={`add-a-${idx}`} className="flex items-center justify-between gap-2 py-2 text-xs">
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="shrink-0 rounded-full bg-emerald-600 text-white px-2 py-0.5 text-xs font-bold">Tambah</span>
                    <span className="font-semibold text-slate-900 truncate">{dx.nama_diagnosis}</span>
                  </div>
                  <button
                    type="button"
                    aria-label="Abaikan tambahan diagnosis"
                    onClick={() => {
                      const newA = stagedAnalysis.A.filter((_, j) => j !== idx)
                      setStagedAnalysis({ ...stagedAnalysis, A: newA })
                    }}
                    className="p-1 cursor-pointer text-rose-600 hover:bg-blue-200/60 rounded-xl shrink-0"
                  >
                    <X size={16} />
                  </button>
                </div>
              ))}
              {analysisDiff.removedA.map((dx, rIdx) => (
                <div key={`rem-a-${rIdx}`} className="flex items-center justify-between gap-2 py-2 text-xs">
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="shrink-0 rounded-full bg-rose-600 text-white px-2 py-0.5 text-xs font-bold">Hapus</span>
                    <span className="font-semibold text-slate-700 line-through truncate">{dx.nama_diagnosis}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStagedAnalysis({ ...stagedAnalysis, A: [...stagedAnalysis.A, dx] })}
                    className="shrink-0 cursor-pointer rounded-xl bg-white/80 px-2.5 py-1 font-bold text-slate-700 hover:bg-white"
                  >
                    Pertahankan
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Diff Terapi & Prosedur */}
          {(analysisDiff.addedP.length > 0 || analysisDiff.changedP.length > 0 || analysisDiff.removedP.length > 0) && (
            <div className="space-y-1 pt-2 border-t border-blue-200/80 divide-y divide-blue-200/60">
              <div className="text-xs font-bold text-blue-900 pb-1">Perubahan Terapi &amp; PDx (P)</div>

              {analysisDiff.changedP.map(({ item, oldDose, idx }) => (
                <div key={`chg-p-${idx}`} className="flex items-center justify-between gap-2 py-2 text-xs">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="shrink-0 rounded-full bg-amber-600 text-white px-2 py-0.5 text-xs font-bold">Ubah</span>
                      <span className="font-bold text-slate-900">{item.nama_item}</span>
                    </div>
                    <div className="text-slate-700">
                      <span className="line-through text-slate-500">{oldDose || '-'}</span> → <span className="font-bold text-slate-900">{item.dosis_keterangan}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Kembalikan dosis awal"
                    onClick={() => {
                      const newP = [...stagedAnalysis.P]
                      newP[idx] = { ...newP[idx], dosis_keterangan: oldDose }
                      setStagedAnalysis({ ...stagedAnalysis, P: newP })
                    }}
                    className="p-1 cursor-pointer text-rose-600 hover:bg-blue-200/60 rounded-xl shrink-0"
                  >
                    <X size={16} />
                  </button>
                </div>
              ))}

              {analysisDiff.addedP.map(({ item, idx }) => (
                <div key={`add-p-${idx}`} className="flex items-center justify-between gap-2 py-2 text-xs">
                  <div className="min-w-0 flex items-center gap-2 flex-wrap">
                    <span className="shrink-0 rounded-full bg-emerald-600 text-white px-2 py-0.5 text-xs font-bold">Tambah</span>
                    <span className="font-bold text-slate-900">{item.nama_item}</span>
                    {item.dosis_keterangan && <span className="text-slate-700 font-medium">{item.dosis_keterangan}</span>}
                  </div>
                  <button
                    type="button"
                    aria-label="Abaikan tambahan terapi"
                    onClick={() => {
                      const newP = stagedAnalysis.P.filter((_, j) => j !== idx)
                      setStagedAnalysis({ ...stagedAnalysis, P: newP })
                    }}
                    className="p-1 cursor-pointer text-rose-600 hover:bg-blue-200/60 rounded-xl shrink-0"
                  >
                    <X size={16} />
                  </button>
                </div>
              ))}

              {analysisDiff.removedP.map((item, rIdx) => (
                <div key={`rem-p-${rIdx}`} className="flex items-center justify-between gap-2 py-2 text-xs">
                  <div className="min-w-0 flex items-center gap-2 flex-wrap">
                    <span className="shrink-0 rounded-full bg-rose-600 text-white px-2 py-0.5 text-xs font-bold">Hapus</span>
                    <span className="font-semibold text-slate-700 line-through">{item.nama_item}</span>
                    {item.dosis_keterangan && <span className="text-slate-500 line-through">{item.dosis_keterangan}</span>}
                  </div>
                  <button
                    type="button"
                    onClick={() => setStagedAnalysis({ ...stagedAnalysis, P: [...stagedAnalysis.P, item] })}
                    className="shrink-0 cursor-pointer rounded-xl bg-white/80 px-2.5 py-1 font-bold text-slate-700 hover:bg-white"
                  >
                    Pertahankan
                  </button>
                </div>
              ))}
            </div>
          )}

          {analysisDiff.addedA.length === 0 &&
            analysisDiff.removedA.length === 0 &&
            analysisDiff.addedP.length === 0 &&
            analysisDiff.changedP.length === 0 &&
            analysisDiff.removedP.length === 0 && (
              <p className="text-xs text-blue-900">Tidak ada perubahan diagnosis maupun terapi dari form saat ini.</p>
            )}

          {/* Preview Usulan AP — Langsung tanpa kotak dalam kotak */}
          {formatWaConsultReply(stagedAnalysis.A, stagedAnalysis.P) && (
            <div className="space-y-1.5 pt-2 border-t border-blue-200/80">
              <div className="text-xs font-bold text-blue-900">Usulan AP</div>
              <pre className="text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed max-h-48 overflow-y-auto select-text">
                {formatWaConsultReply(stagedAnalysis.A, stagedAnalysis.P)}
              </pre>
            </div>
          )}

          {/* Action Buttons Staging: Batal, Salin AP, & Terapkan */}
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => setStagedAnalysis(null)}
              className="py-3 px-3.5 rounded-2xl bg-white/85 hover:bg-white text-slate-700 font-bold text-xs cursor-pointer transition-colors"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={async () => {
                const txt = formatWaConsultReply(stagedAnalysis.A, stagedAnalysis.P)
                if (!txt) return
                try {
                  await navigator.clipboard.writeText(txt)
                  notify('Usulan AP disalin')
                } catch {
                  notify('Gagal menyalin teks')
                }
              }}
              className="flex-1 py-3 px-3.5 rounded-2xl bg-white/85 hover:bg-white text-blue-700 font-bold text-xs cursor-pointer transition-colors"
            >
              Salin AP
            </button>
            <button
              type="button"
              onClick={() => {
                set({
                  A: sortDiagnosisItems(stagedAnalysis.A.filter((a) => a.nama_diagnosis.trim())),
                  P: sortTherapyItems(stagedAnalysis.P.filter((p) => p.nama_item.trim())),
                })
                setKomentarAnalisis(stagedAnalysis.komentar)
                setStagedAnalysis(null)
                notify('Perubahan analisis diterapkan ke formulir')
              }}
              className="flex-1 py-3 px-4 rounded-2xl bg-primary hover:bg-primary-deep text-white font-semibold text-xs cursor-pointer transition-colors active:scale-95"
            >
              Terapkan
            </button>
          </div>
        </div>
      )}
      </div>

      {/* hidden inputs */}
      <input ref={pemfisAttachRef} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && handleAttachFile(e.target.files[0], 'pemfis')} />
      <input ref={penunjangAttachRef} type="file" accept="image/*,.pdf" hidden onChange={(e) => e.target.files?.[0] && handleAttachFile(e.target.files[0], 'penunjang')} />

      <input ref={ocrCameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => e.target.files?.[0] && runOcr(e.target.files[0])} />
      <input ref={ocrGalleryRef} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && runOcr(e.target.files[0])} />

      {/* Floating AI Input Bar — Tetap Putih Bersih, Menyambung dengan Highlight Tab Nav Bar */}
      {(() => {
        const inputBarJsx = (
          <div className="w-full flex flex-col items-center pointer-events-auto">
            {/* Helper status text — Mengambang elegan di atas kotak input */}
            {(busy === 'ocr' || listening || busy === 'ai') && (
              <div className="mb-2 flex items-center justify-center gap-2 caption font-medium text-ink bg-white/95 backdrop-blur-md px-3.5 py-1.5 rounded-full shadow-lg border border-primary/25 w-max mx-auto animate-in fade-in duration-150">
                {busy === 'ocr' && <><Loader2 size={13} className="animate-spin text-primary" /> <span className="text-primary font-bold">Mengekstrak teks...</span></>}
                {busy === 'ai' && <><Loader2 size={13} className="animate-spin text-primary" /> <span className="text-primary font-bold">Memproses dengan AI...</span></>}
                {listening && <><Mic size={13} className="animate-pulse text-rose-500" /> <span className="text-rose-500 font-bold">Mendengarkan...</span></>}
              </div>
            )}

            {/* Kotak Input Putih Bersih — dengan Fade Shadow Lembut ke Atas agar Terpisah Tegas dari Objek Belakang */}
            <div className="flex flex-col rounded-t-3xl rounded-b-none bg-white border-t border-x border-slate-300/80 border-b-0 p-2.5 transition-shadow w-full relative z-20 shadow-[0_-12px_36px_-6px_rgba(15,23,42,0.18),0_-4px_14px_-2px_rgba(15,23,42,0.08)]">
              <div className="flex items-end gap-2 w-full">
                {/* Textarea Auto-Expand tanpa resize handle — Melebar dari tepi kiri */}
                <textarea
                  ref={textRef}
                  value={raw}
                  onChange={(e) => {
                    setRaw(e.target.value)
                    adjustTextHeight()
                  }}
                  onPaste={handlePaste}
                  onFocus={() => setIsTextFocused(true)}
                  onBlur={() => setIsTextFocused(false)}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      e.preventDefault()
                      if ((raw.trim() || attachments.length > 0) && busy !== 'ai') {
                        parseAi()
                      }
                    }
                  }}
                  placeholder="Ketik/tempel laporan medis atau paste foto EKG/Lab/Radiologi..."
                  rows={2}
                  maxLength={10000}
                  style={{
                    height: '86px',
                    minHeight: '86px',
                    maxHeight: '145px',
                  }}
                  className="flex-1 resize-none bg-slate-50 border border-slate-200 rounded-2xl p-2.5 px-3 text-xs outline-none text-slate-900 font-medium placeholder:text-slate-400 placeholder:font-normal focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors leading-relaxed overflow-y-auto hide-scrollbar"
                />

                {/* Kolom Tombol Aksi di Sebelah Kanan: Tombol + (AttachmentMenu) di atas, Tombol Send di bawah */}
                <div className="flex flex-col items-center justify-end gap-1.5 shrink-0 self-end">
                  {/* Radial Fan Attachment Menu (Kamera, Galeri, Dikte ala Lomeal) */}
                  <AttachmentMenu
                    align="right"
                    disabled={busy === 'ai'}
                    isListening={listening}
                    onSelectCamera={() => ocrCameraRef.current?.click()}
                    onSelectGallery={() => ocrGalleryRef.current?.click()}
                    onSelectMic={toggleMic}
                  />

                  {/* Tombol Send */}
                  <button
                    type="button"
                    onClick={parseAi}
                    disabled={busy === 'ai' || (!raw.trim() && attachments.length === 0)}
                    aria-label="Proses Catatan"
                    className={`flex size-10 shrink-0 items-center justify-center rounded-full transition-colors ${
                      raw.trim() || attachments.length > 0
                        ? 'bg-primary hover:bg-primary-deep text-white active:scale-95 cursor-pointer'
                        : 'bg-slate-100 border border-slate-200 text-slate-300 cursor-not-allowed'
                    } ${busy === 'ai' ? 'opacity-70 cursor-wait' : ''}`}
                  >
                    {busy === 'ai' ? (
                      <Loader2 size={18} className="animate-spin text-white" />
                    ) : (
                      <Send size={18} className="text-current" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )

        return dockSlot ? (
          createPortal(inputBarJsx, dockSlot)
        ) : (
          <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] left-0 right-0 z-40 px-4 pointer-events-none flex flex-col items-center">
            <div className="w-full max-w-sm pointer-events-auto">
              {inputBarJsx}
            </div>
          </div>
        )
      })()}

      {/* Modal Dedicated Popup Pilih Faskes & Ruangan */}
      {showFaskesModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in overscroll-contain touch-none select-none"
          onClick={() => {
            setShowFaskesModal(false)
            setFaskesSearchQ('')
          }}
        >
          <div
            className="flex h-[80dvh] max-h-[580px] w-full max-w-lg flex-col rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl border border-slate-200 overscroll-contain touch-auto select-auto overflow-hidden animate-in slide-in-from-bottom sm:zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Modal */}
            <div className="flex items-center justify-between border-b border-slate-200 p-4">
              <p className="text-sm font-bold text-ink">Pilih Faskes & Ruangan</p>
              <button
                type="button"
                onClick={() => {
                  setShowFaskesModal(false)
                  setFaskesSearchQ('')
                }}
                aria-label="Tutup"
                className="cursor-pointer rounded-full p-1.5 text-ink-muted hover:bg-slate-100 transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            {/* Pencarian Cepat */}
            <div className="p-3 border-b border-slate-100 bg-slate-50/50">
              <div className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
                <input
                  value={faskesSearchQ}
                  onChange={(e) => setFaskesSearchQ(e.target.value)}
                  placeholder="Cari faskes atau ruangan…"
                  className={inputCls + ' pl-9 pr-8 text-xs'}
                />
                {faskesSearchQ && (
                  <button
                    type="button"
                    onClick={() => setFaskesSearchQ('')}
                    aria-label="Hapus pencarian"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>

            {/* Daftar Faskes & Ruangan */}
            <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-4">
              {filteredFaskesList.length > 0 ? (
                filteredFaskesList.map(({ hospital: h, wards: hWards }) => (
                  <div key={h.id} className="space-y-1.5">
                    <div className="flex items-center justify-between px-3 py-1.5 bg-slate-100/80 rounded-xl">
                      <span className="text-xs font-semibold text-slate-700">{h.nama}</span>
                      <span className="text-xs font-semibold text-slate-400 tabular-nums">{hWards.length} ruangan</span>
                    </div>
                    <div className="space-y-1">
                      {hWards.map((w) => {
                        const isSelected = hospitalId === h.id && wardId === w.id
                        return (
                          <button
                            key={w.id}
                            type="button"
                            onClick={() => {
                              setHospitalId(h.id!)
                              setWardId(w.id!)
                              setShowFaskesModal(false)
                              setFaskesSearchQ('')
                            }}
                            className={`w-full flex items-center justify-between px-3.5 py-3 rounded-2xl transition-colors cursor-pointer text-left ${
                              isSelected
                                ? 'bg-primary/10 border border-primary/30 text-primary-deep font-bold shadow-xs'
                                : 'hover:bg-slate-50 active:bg-slate-100 text-slate-800 border border-transparent font-medium'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span
                                className="size-3 rounded-full shrink-0 shadow-xs"
                                style={{ backgroundColor: w.kode_warna || '#0d9488' }}
                              />
                              <span className="text-xs truncate">{w.nama}</span>
                            </div>
                            {isSelected && (
                              <Check size={16} className="text-primary font-bold shrink-0 ml-2" />
                            )}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))
              ) : (
                <div className="py-12 text-center space-y-1">
                  <p className="text-xs font-semibold text-slate-600">
                    {!hospitals?.length
                      ? 'Belum ada fasilitas kesehatan terdaftar'
                      : 'Ruangan atau faskes tidak ditemukan'}
                  </p>
                  <p className="caption text-slate-400">
                    {!hospitals?.length
                      ? 'Silakan tambahkan rumah sakit dan ruangan di menu Pengaturan.'
                      : `Tidak ada hasil yang cocok dengan "${faskesSearchQ}".`}
                  </p>
                </div>
              )}
            </div>

            {/* Footer jika ada faskes terpilih */}
            {hospitalId > 0 && (
              <div className="border-t border-slate-100 p-3 bg-slate-50/50">
                <button
                  type="button"
                  onClick={() => {
                    setHospitalId(0)
                    setWardId(0)
                    setShowFaskesModal(false)
                    setFaskesSearchQ('')
                  }}
                  className="w-full text-center py-2 text-xs font-semibold text-rose-500 hover:text-rose-600 transition-colors cursor-pointer"
                >
                  Kosongkan Pilihan Ruangan
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Pilih Pasien Lama / Readmisi */}
      {showSearchModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/50 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in overscroll-contain touch-none select-none"
          onClick={() => setShowSearchModal(false)}
        >
          <div
            className="flex h-[80dvh] max-h-[600px] w-full max-w-lg flex-col rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl border border-slate-300 overscroll-contain touch-auto select-auto overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 p-4">
              <div>
                <p className="text-xs font-bold text-ink">Pilih Pasien Lama (Readmisi)</p>
                <p className="caption text-ink-muted">Pilih pasien untuk menyambungkan riwayat rawat inap & buku log pasien</p>
              </div>
              <button onClick={() => setShowSearchModal(false)} aria-label="Tutup" className="cursor-pointer rounded-full p-1.5 text-ink-muted hover:bg-slate-100">
                <X size={20} />
              </button>
            </div>

            <div className="p-3 border-b border-slate-200">
              <div className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
                <input
                  autoFocus
                  value={patientSearchQ}
                  onChange={(e) => setPatientSearchQ(e.target.value)}
                  placeholder="Cari nama, RM, atau diagnosis…"
                  className={inputCls + ' pl-9 text-xs'}
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-2">
              {filteredPatients.map((p) => {
                const h = hospitals?.find(x => x.id === p.hospital_id)
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectExistingPatient(p)}
                    className="w-full text-left rounded-2xl bg-slate-50 hover:bg-primary/10 border border-slate-200 hover:border-primary/40 p-3 transition-colors group cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-ink flex items-center gap-1.5 flex-wrap">
                          <span>{p.title}</span>
                          <Masked value={p.nama_depan || (p as any).inisial} type="name" />
                          {p.usia && <span className="caption font-normal text-ink-muted">({p.usia})</span>}
                          <span className="caption font-normal text-ink-muted">· RM <Masked value={p.no_rm} type="rm" /></span>
                        </p>
                        <p className="text-xs text-primary-deep font-medium mt-0.5 truncate">
                          {p.diagnosis_utama || '—'}
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5 caption font-semibold">
                          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-primary-deep">{p.jaminan}</span>
                          {h && <span className="rounded-full bg-surface px-2 py-0.5 text-ink-muted">{h.nama}</span>}
                          <span className={`rounded-full px-2 py-0.5 ${p.status_rawat === 'aktif' ? 'bg-emerald-100 text-emerald-700' : 'bg-surface text-ink-muted'}`}>
                            {p.status_rawat === 'aktif'
                              ? 'Sedang Dirawat'
                              : p.keterangan_krs === 'Meninggal'
                              ? 'MD'
                              : p.keterangan_krs === 'APS'
                              ? 'APS'
                              : p.keterangan_krs === 'Alih Rawat'
                              ? `Alih Rawat${p.detail_krs ? `: ${p.detail_krs}` : ''}`
                              : p.keterangan_krs === 'Rujuk'
                              ? `Rujuk${p.detail_krs ? `: ${p.detail_krs}` : ''}`
                              : 'KRS'}
                          </span>
                          <span className="rounded-full bg-surface px-2 py-0.5 text-ink-muted">
                            MRS: {formatDate(p.tgl_mrs)}
                          </span>
                        </div>
                      </div>
                      <div className="shrink-0 pt-1">
                        <span className="caption font-bold text-primary group-hover:underline">Pilih</span>
                      </div>
                    </div>
                  </button>
                )
              })}
              {!filteredPatients.length && (
                <div className="py-8 text-center text-xs text-ink-muted">
                  <p>Tidak ditemukan pasien yang cocok.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Inbox Konsulan WhatsApp */}
      {showInboxModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in overscroll-contain touch-none select-none"
          onClick={() => setShowInboxModal(false)}
        >
          <div
            className="relative flex h-[85dvh] max-h-[680px] w-full max-w-lg flex-col rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl border border-slate-200 overscroll-contain touch-auto select-auto overflow-hidden animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Centered Loading Overlay saat Import Konsulan */}
            {importingInboxId && (
              <div className="absolute inset-0 z-30 flex items-center justify-center bg-white/90 backdrop-blur-xs p-6 animate-in fade-in duration-200">
                <div className="w-full max-w-xs p-6 space-y-4 text-center animate-in zoom-in-95 duration-200">
                  <img
                    src={DOCTOID_D_ICON}
                    alt="Doctoid"
                    className="w-16 h-16 mx-auto object-contain animate-doctoid-wipe scale-125"
                  />

                  <div className="space-y-1">
                    <h4 className="text-sm font-semibold text-slate-900">Memproses Buku Log Pasien</h4>
                    <p className="text-xs text-slate-500 leading-relaxed px-1">
                      {importStepText || 'Sedang memproses lampiran & data konsul...'}
                    </p>
                  </div>

                  <div className="space-y-1.5 pt-1">
                    <div className="flex justify-end items-center text-xs font-semibold">
                      <span className="font-mono text-primary font-semibold tabular-nums">{Math.floor(importProgress)}%</span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-primary transition-[width] duration-200 ease-out rounded-full"
                        style={{ width: `${Math.max(importProgress, 5)}%` }}
                      />
                    </div>
                  </div>

                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => setShowInboxModal(false)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                    >
                      Lanjutkan di Latar Belakang
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Header Modal */}
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-900">Inbox</h3>
                {pendingInboxItems.length > 0 && (
                  <span className="text-xs font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded-full tabular-nums">
                    {pendingInboxItems.length}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={Boolean(importingInboxId) || isSyncingInbox}
                  onClick={() => handleManualSyncInbox(true, true)}
                  title="Segarkan antrean konsul"
                  aria-label="Segarkan antrean konsul"
                  className={`rounded-full p-1.5 text-slate-400 transition-colors ${
                    importingInboxId
                      ? 'opacity-40 pointer-events-none'
                      : 'cursor-pointer hover:text-slate-700 hover:bg-slate-100 active:scale-95'
                  }`}
                >
                  <RotateCw size={16} className={isSyncingInbox ? 'animate-spin text-primary' : ''} />
                </button>
                {pendingInboxItems.length > 0 && (
                  <button
                    type="button"
                    disabled={Boolean(importingInboxId)}
                    onClick={handleDismissAllInbox}
                    className={`text-xs font-semibold transition-colors cursor-pointer px-2 py-1 rounded-md ${
                      importingInboxId ? 'opacity-40 pointer-events-none text-slate-300' : 'text-slate-400 hover:text-red-600 hover:bg-red-50'
                    }`}
                  >
                    Hapus Semua
                  </button>
                )}
              </div>
            </div>

            {/* Daftar Konsulan */}
            <div className="flex-1 overflow-y-auto p-5 pb-24 divide-y divide-slate-100 space-y-5">
              {pendingInboxItems.length === 0 ? (
                <div className="py-16 text-center space-y-2">
                  {isSyncingInbox ? (
                    <div className="flex flex-col items-center justify-center space-y-2">
                      <RotateCw size={22} className="animate-spin text-primary" />
                      <p className="text-xs font-semibold text-slate-600">Memuat konsulan...</p>
                    </div>
                  ) : (
                    <>
                      <p className="text-sm font-semibold text-slate-700">Tidak ada konsulan baru dari Doctobot</p>
                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            setShowInboxModal(false)
                            navigate('/pengaturan?tab=lanjutan&waGuide=1')
                          }}
                          className="min-h-[44px] px-4 py-2 rounded-2xl bg-slate-100 hover:bg-slate-200 text-primary font-bold text-xs transition-colors cursor-pointer"
                        >
                          Sambungkan Doctobot
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                sortedPendingInboxItems.map((item) => {
                  const { consult, advis } = splitConsultAndAdvis(item.raw_text || '')
                  const hasSuspiciousParsedName =
                    !item.parsed_data?.nama_depan ||
                    /atas nama|igd|bade\s*lapor|ass?l?m|dokter|izin|ijin|konsul/i.test(item.parsed_data.nama_depan) ||
                    item.parsed_data?.title === 'dr.'
                  const fallbackDemo = hasSuspiciousParsedName
                    ? extractDemografi(item.raw_text || '', regexRules)
                    : null

                  const displayName = fallbackDemo?.nama_depan
                    ? `${fallbackDemo.title ? fallbackDemo.title + ' ' : ''}${fallbackDemo.nama_depan}`
                    : item.parsed_data?.nama_depan
                    ? `${item.parsed_data.title ? item.parsed_data.title + ' ' : ''}${item.parsed_data.nama_depan}`
                    : item.sender_name || 'Konsul Pasien'

                  const displayAge = fallbackDemo?.usia || item.parsed_data?.usia

                  return (
                    <div key={item.id} className="pt-5 first:pt-0 space-y-3">
                      {/* Header item: Pengirim & Waktu */}
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-sm font-bold text-slate-900">
                            {displayName}
                          </span>
                          {displayAge && (
                            <span className="ml-1.5 text-xs text-slate-500 font-medium">
                              ({displayAge.replace(/\s*tahun/i, ' th')})
                            </span>
                          )}
                        </div>
                        {item.created_at && (
                          <span className="text-xs text-slate-400 shrink-0 tabular-nums">
                            {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        )}
                      </div>

                      {/* Teks Konsulan Awal */}
                      {consult && (
                        <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80 text-xs text-slate-800 leading-relaxed whitespace-pre-wrap select-text max-h-56 overflow-y-auto font-sans">
                          {consult}
                        </div>
                      )}

                      {/* Lampiran Gambar/Dokumen */}
                      {item.attachments && item.attachments.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-xs font-semibold text-slate-600 tabular-nums">
                            Lampiran ({item.attachments.length})
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            {item.attachments.map((att: any, idx: number) => {
                              const isVid = att.type?.startsWith('video/') || /\.(?:mp4|webm|mov|m4v|mkv|avi|3gp)(?:$|\?)/i.test(att.url || '') || att.is_video
                              const isAud = att.type?.startsWith('audio/') || /\.(?:ogg|opus|mp3|wav|m4a|aac|flac)(?:$|\?)/i.test(att.url || '')
                              const isPdf = att.type === 'application/pdf' || /\.pdf(?:$|\?)/i.test(att.url || '')
                              const isImg = !isVid && !isAud && !isPdf && (att.type?.startsWith('image/') || att.dataUrl?.startsWith('data:image/') || Boolean(att.url) || /\.(?:webp|jpg|jpeg|png)(?:$|\?)/i.test(att.name || ''))
                              const imgCandidates = isImg ? getMediaCandidateUrls(att.dataUrl, att.url, att.name) : []
                              return (
                                <div
                                  key={att.id || idx}
                                  onClick={() => {
                                    if (att.dataUrl || att.url) {
                                      const allAtts = (item.attachments || [])
                                        .map((x: any) => ({
                                          url: normalizeMediaUrl(x.url, x.name) || x.dataUrl || '',
                                          dataUrl: x.dataUrl,
                                          name: x.name,
                                          type: x.type
                                        }))
                                      const currentNorm = normalizeMediaUrl(att.url, att.name)
                                      const cIdx = allAtts.findIndex((x: any) => (x.url === currentNorm || (x.dataUrl && x.dataUrl === att.dataUrl)))
                                      setViewerState({
                                        isOpen: true,
                                        images: allAtts,
                                        initialIndex: Math.max(0, cIdx),
                                      })
                                    }
                                  }}
                                  className={`relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100 aspect-video flex items-center justify-center text-xs text-slate-500 p-1 ${
                                    isImg || isVid ? 'cursor-pointer hover:border-primary group transition-colors' : ''
                                  }`}
                                >
                                  {isVid ? (
                                    <div className="w-full h-full flex flex-col items-center justify-center bg-slate-900 text-white p-2">
                                      <div className="size-7 rounded-full bg-white/20 flex items-center justify-center">
                                        <Play size={14} className="text-white fill-white ml-0.5" />
                                      </div>
                                      <span className="text-xs font-semibold mt-1 truncate max-w-full text-slate-200">
                                        {att.name || 'Video Klinis'}
                                      </span>
                                    </div>
                                  ) : isImg && imgCandidates.length > 0 ? (
                                    <>
                                      <img
                                        key={imgCandidates[0]}
                                        src={imgCandidates[0]}
                                        alt={att.name || 'Lampiran'}
                                        onError={(e) => {
                                          handleMediaImgError(e.currentTarget, imgCandidates, () => {
                                            const fb = e.currentTarget.parentElement?.querySelector('[data-media-fallback]')
                                            if (fb) fb.classList.remove('hidden')
                                            e.currentTarget.style.display = 'none'
                                          })
                                        }}
                                        className="w-full h-full object-cover"
                                      />
                                      <span
                                        data-media-fallback
                                        className="hidden text-xs font-medium text-slate-400 px-2 text-center"
                                      >
                                        Foto gagal dimuat
                                      </span>
                                      <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                        <span className="text-xs font-semibold text-white bg-slate-900/70 px-2 py-0.5 rounded-md">
                                          Zoom
                                        </span>
                                      </div>
                                    </>
                                  ) : (
                                    <span className="truncate px-1 text-center font-medium">
                                      {att.name || 'Dokumen'}
                                    </span>
                                  )}
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      )}

                      {/* Jawaban / Advis Dokter (ditempatkan tepat di bawah lampiran!) */}
                      {advis && (
                        <div className="space-y-1 pt-1">
                          <div className="text-xs font-semibold text-primary-deep">
                            Advis Dokter
                          </div>
                          <div className="p-3 bg-primary/5 rounded-2xl border border-primary/20 text-xs text-slate-800 leading-relaxed whitespace-pre-wrap select-text max-h-52 overflow-y-auto font-sans">
                            {advis}
                          </div>
                        </div>
                      )}

                      {/* Tombol Aksi */}
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          disabled={Boolean(importingInboxId)}
                          onClick={() => {
                            dismissInboxItem(item.id || item.created_at)
                          }}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-colors cursor-pointer ${
                            importingInboxId ? 'opacity-40 pointer-events-none text-slate-400' : 'text-slate-500 hover:text-red-600 hover:bg-red-50'
                          }`}
                        >
                          Abaikan
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(importingInboxId)}
                          onClick={() => handleImportInboxItem(item)}
                          className={`px-4 py-1.5 bg-primary text-white text-xs font-semibold rounded-xl active:scale-95 transition-colors cursor-pointer ${
                            importingInboxId ? 'opacity-40 pointer-events-none' : 'hover:bg-primary-deep'
                          }`}
                        >
                          Gunakan di Buku Log Pasien
                        </button>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Kosongkan Formulir */}
      {showClearConfirmModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in select-none"
          onClick={() => setShowClearConfirmModal(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl border border-slate-200 animate-in zoom-in-95 duration-150 select-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900">
              Kosongkan Formulir?
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Apakah Anda yakin ingin menghapus seluruh isi form input? Seluruh isian identitas, SOAP, dan lampiran yang belum disimpan akan dikosongkan.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowClearConfirmModal(false)}
                className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 active:scale-95 transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleClearConfirmed}
                className="rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-95 px-4 py-2 text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                Kosongkan
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <aside aria-label="Notifikasi" className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[9999] pointer-events-none w-max max-w-[90vw] rounded-2xl bg-primary-deep px-5 py-3 text-center shadow-xl animate-in fade-in zoom-in-95">
          {toast.split('\n').map((line, i) => (
            <p key={i} className={i === 0 ? 'text-xs font-semibold text-white' : 'mt-0.5 caption font-medium text-white/85'}>
              {line}
            </p>
          ))}
        </aside>
      )}
      <ImageViewerModal
        isOpen={viewerState.isOpen}
        onClose={() => setViewerState((prev) => ({ ...prev, isOpen: false }))}
        images={viewerState.images}
        initialIndex={viewerState.initialIndex}
        onScanImage={(_, img) => handleScanSingleAttachment(img)}
        isScanning={isScanningSingle}
      />
    </main>
    </>
  )
}
