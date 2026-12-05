import React, { useState } from 'react'
import {
  FileText,
  EyeOff,
  X,
  Volume2,
  Video as VideoIcon,
  Maximize2,
  Image as ImageIcon,
} from 'lucide-react'
import { ImageViewerModal } from './ImageViewerModal'
import { useUi } from '../store'
import { verifyBiometric } from '../webauthn'

export interface ClinicalMediaItem {
  id?: string
  name: string
  type: string
  dataUrl?: string
  url?: string
  kategori?: 'pemfis' | 'penunjang'
  tag?: 'EKG' | 'Radiologi' | 'Lab' | 'Pemfis' | 'Lainnya'
}

interface ClinicalMediaCardProps {
  item: ClinicalMediaItem
  onDelete?: () => void
  defaultBlurred?: boolean
}

const DEFAULT_WA_GATEWAY_URL = 'http://35.255.95.161:3001'

export function getWaMediaGatewayBase(): string {
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('doctoid_wa_gateway_url') : ''
    return (saved && saved.trim() ? saved.trim() : DEFAULT_WA_GATEWAY_URL).replace(/\/+$/, '')
  } catch {
    return DEFAULT_WA_GATEWAY_URL
  }
}

export function isValidImageDataUrl(value?: string): boolean {
  return typeof value === 'string' && value.startsWith('data:') && value.includes('base64,') && value.length > 64
}

export function extractMediaFilename(url?: string, name?: string): string | null {
  const candidate = `${url || ''} ${name || ''}`
  const fileMatch = candidate.match(/(?:Foto_|file_|video_|audio_|Video_Pemeriksaan)[^/?#\s]+\.(?:webp|jpg|jpeg|png|mp4|webm|m4a|ogg|opus|pdf)/i)
  if (fileMatch) return fileMatch[0]

  const mediaMatch = (url || '').match(/\/media\/([^/?#\s]+)/i)
  if (mediaMatch) return mediaMatch[1]

  if (url && (url.includes(':3001') || url.includes('35.255.95.161') || url.includes('docto-id.web.app/media/'))) {
    const filename = url.split('/').pop()?.split('?')[0]
    if (filename && /\.(webp|jpg|jpeg|png|mp4|webm|m4a|ogg|opus|pdf)$/i.test(filename)) {
      return filename
    }
  }
  return null
}

export function normalizeMediaUrl(url?: string, name?: string): string {
  if (url && (url.startsWith('data:') || url.startsWith('blob:'))) return url

  const filename = extractMediaFilename(url, name)
  if (filename) {
    return `${getWaMediaGatewayBase()}/media/${filename}`
  }

  return url || ''
}

export function getMediaCandidateUrls(dataUrl?: string, url?: string, name?: string): string[] {
  const list: string[] = []
  const push = (u?: string) => {
    if (u && !list.includes(u)) list.push(u)
  }

  if (isValidImageDataUrl(dataUrl)) {
    push(dataUrl)
  }

  const filename = extractMediaFilename(url, name)
  const gatewayUrl = filename ? `${getWaMediaGatewayBase()}/media/${filename}` : ''
  const norm = normalizeMediaUrl(url, name)

  const isLocalBrowser =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
    !(window as any).Capacitor?.isNativePlatform?.()

  if (isLocalBrowser && filename) {
    push(`/media/${filename}`)
  }

  push(norm)
  push(gatewayUrl)

  if (url && !url.includes('docto-id.web.app/media/')) {
    push(url)
  }

  return list
}

export function handleMediaImgError(
  imgEl: HTMLImageElement,
  candidates: string[],
  onAllFailed?: () => void
): void {
  const currentIdx = Number(imgEl.dataset.retryIdx || '0')
  const nextIdx = currentIdx + 1
  if (nextIdx < candidates.length) {
    imgEl.dataset.retryIdx = String(nextIdx)
    imgEl.src = candidates[nextIdx]
  } else {
    onAllFailed?.()
  }
}

export const ClinicalMediaCard: React.FC<ClinicalMediaCardProps> = ({
  item,
  onDelete,
}) => {
  const { unmasked, setUnmasked } = useUi()
  // Sensor foto murni mengikuti status sensor privasi data pasien (cukup 1 tombol utama)
  const isVisualMedia = item.type.startsWith('image/')
  const isBlurred = isVisualMedia && !unmasked
  const [showViewer, setShowViewer] = useState(false)

  const mediaCandidates = getMediaCandidateUrls(item.dataUrl, item.url, item.name)
  const initialSrc = mediaCandidates[0] || ''
  const [imgError, setImgError] = useState(!initialSrc)

  const handleMasterUnlock = async () => {
    if (await verifyBiometric()) {
      setUnmasked(true)
    }
  }

  // Tipe Berkas: Video (Pratinjau Aman & Non-Aktif Demi Mencegah Ekstensi Unduhan)
  if (item.type.startsWith('video/')) {
    return (
      <div className="relative group size-20 sm:size-24 rounded-2xl bg-slate-800 border border-slate-700/80 overflow-hidden shrink-0 flex flex-col items-center justify-center p-2 text-center shadow-xs select-none">
        <div className="size-8 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center mb-1">
          <VideoIcon size={16} />
        </div>
        <span className="text-xs font-semibold text-white truncate max-w-full px-1">
          {item.name || 'Video Klinis'}
        </span>
        <span className="text-xs text-slate-400 truncate max-w-full">Terproteksi</span>

        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            className="absolute top-1 right-1 bg-rose-600 text-white rounded-full p-1 hover:bg-rose-700 transition-colors cursor-pointer shadow-xs"
            title="Hapus"
          >
            <X size={10} />
          </button>
        )}
      </div>
    )
  }

  // Tipe Berkas: Audio (Voice Note WhatsApp - Tanpa Tag Audio yang Memicu Download Manager)
  if (item.type.startsWith('audio/')) {
    return (
      <div className="relative group h-14 sm:h-16 px-3 rounded-2xl bg-amber-50 border border-amber-200 shrink-0 flex items-center gap-2.5 shadow-xs select-none">
        <div className="size-9 rounded-full bg-amber-500 text-white flex items-center justify-center shadow-xs shrink-0">
          <Volume2 size={16} />
        </div>

        <div className="flex flex-col min-w-[90px] max-w-[140px]">
          <span className="text-xs font-semibold text-amber-950 truncate">{item.name || 'Voice Note WA'}</span>
          <span className="text-xs text-amber-700 font-medium">
            Terproteksi
          </span>
        </div>

        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            className="text-amber-800 hover:text-rose-600 p-1 rounded-full cursor-pointer transition-colors"
          >
            <X size={13} />
          </button>
        )}
      </div>
    )
  }

  // Tipe Berkas: Dokumen PDF (Hasil Lab / Rujukan)
  if (item.type === 'application/pdf') {
    return (
      <div className="relative group size-20 sm:size-24 rounded-2xl bg-rose-50 border border-rose-200 shrink-0 flex flex-col items-center justify-center p-1.5 shadow-xs">
        <FileText size={22} className="text-rose-600 mb-1" />
        <span className="text-xs font-semibold text-rose-950 text-center truncate w-full px-1">
          {item.name || 'Dokumen Lab.pdf'}
        </span>
        <a
          href={item.url || item.dataUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 px-2 py-0.5 rounded-md bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 transition-colors"
        >
          Buka
        </a>

        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            className="absolute top-1 right-1 bg-ink/70 text-white rounded-full p-0.5 hover:bg-rose-600 transition-colors cursor-pointer"
          >
            <X size={10} />
          </button>
        )}
      </div>
    )
  }

  // Tipe Berkas: Foto / Gambar (Foto Lab, Rontgen, atau Foto Fisik Pasien)
  return (
    <>
      <div className="relative group size-20 sm:size-24 rounded-2xl bg-slate-100 border border-slate-300 overflow-hidden shrink-0 flex flex-col items-center justify-center shadow-xs">
        {imgError ? (
          <div
            onClick={() => {
              if (!isBlurred) setShowViewer(true)
            }}
            className="size-full flex flex-col items-center justify-center p-2 text-center bg-slate-100 hover:bg-slate-200 cursor-pointer transition-colors"
            title={item.name || 'Buka Gambar'}
          >
            <ImageIcon size={22} className="text-slate-400 mb-1" />
            <span className="text-xs font-medium text-slate-600 truncate max-w-full leading-tight px-1">
              {item.name || 'Lampiran'}
            </span>
          </div>
        ) : (
          <img
            src={initialSrc}
            alt={item.name}
            onError={(e) => {
              handleMediaImgError(e.currentTarget, mediaCandidates, () => setImgError(true))
            }}
            onClick={() => {
              if (!isBlurred) setShowViewer(true)
            }}
            className={`size-full object-cover transition-opacity duration-200 ${
              isBlurred ? 'blur-md scale-110' : 'cursor-pointer'
            }`}
          />
        )}

        {item.tag && !isBlurred && (
          <div className="absolute top-1 left-1 pointer-events-none z-10">
            <span
              className={`px-1.5 py-0.5 rounded-md text-xs font-semibold shadow-xs backdrop-blur-md ${
                item.tag === 'EKG'
                  ? 'bg-amber-500/90 text-white'
                  : item.tag === 'Radiologi'
                  ? 'bg-slate-800/90 text-white'
                  : item.tag === 'Lab'
                  ? 'bg-primary/90 text-white'
                  : 'bg-slate-700/90 text-white'
              }`}
            >
              {item.tag}
            </span>
          </div>
        )}

        {isBlurred ? (
          <button
            type="button"
            onClick={handleMasterUnlock}
            className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/55 p-1 text-center cursor-pointer hover:bg-slate-900/45 transition-colors"
            title="Buka Sensor Privasi (Biometrik)"
          >
            <EyeOff size={16} className="text-white mb-0.5" />
            <span className="text-xs font-semibold text-white">Privasi</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowViewer(true)}
            className="absolute inset-0 flex items-center justify-center bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
            title="Buka & Zoom Galeri"
          >
            <Maximize2 size={16} className="text-white drop-shadow-md" />
          </button>
        )}

        {onDelete && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onDelete()
            }}
            className="absolute top-1 right-1 bg-ink/80 text-white rounded-full p-0.5 hover:bg-rose-600 transition-colors cursor-pointer shadow-xs z-10"
            title="Hapus"
          >
            <X size={10} />
          </button>
        )}
      </div>

      {showViewer && (
        <ImageViewerModal
          isOpen={showViewer}
          onClose={() => setShowViewer(false)}
          images={[{ url: item.url || item.dataUrl || '', dataUrl: item.dataUrl, name: item.name, type: item.type }]}
        />
      )}
    </>
  )
}
