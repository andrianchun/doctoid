import { useState, useRef, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  ChevronLeft, Trash2, Building2, ChevronDown, GripVertical,
  Stethoscope, Brain, HeartPulse, Activity, ShieldPlus, Cross,
  Pill, Ambulance, FlaskConical, UserCheck, BriefcaseMedical,
  X
} from 'lucide-react'
import { db } from '../db'
import { PALETTE } from '../store'
import SecuritySection from '../components/SecuritySection'
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors, DragOverlay } from '@dnd-kit/core'
import type { DragEndEvent } from '@dnd-kit/core'
import { restrictToVerticalAxis } from '@dnd-kit/modifiers'
import { SortableContext, verticalListSortingStrategy, useSortable, arrayMove } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { getStoredDateFormat, getStoredTimeFormat, saveDateFormat, saveTimeFormat, type DateFormat, type TimeFormat } from '../utils/dateFormat'
import { convertToWebP } from '../utils/mediaCompress'
import { useBodyScrollLock } from '../utils/useBodyScrollLock'
import TemplateTab from './TemplateTab'
import { WhatsAppIntegrationCard } from '../components/WhatsAppIntegrationCard'
import { Dialog } from '../components/ui/Dialog'
import { applyTheme, getStoredTheme, type AppTheme } from '../utils/theme'
import { centerScrollItem } from '../utils/scrollCenter'

export const PRESET_ICONS = [
  { id: 'hospital-building', icon: Building2 },
  { id: 'stethoscope', icon: Stethoscope },
  { id: 'brain', icon: Brain },
  { id: 'heart-pulse', icon: HeartPulse },
  { id: 'activity', icon: Activity },
  { id: 'shield-plus', icon: ShieldPlus },
  { id: 'cross', icon: Cross },
  { id: 'pill', icon: Pill },
  { id: 'ambulance', icon: Ambulance },
  { id: 'flask', icon: FlaskConical },
  { id: 'user-check', icon: UserCheck },
  { id: 'briefcase', icon: BriefcaseMedical },
]

export function RenderFaskesIcon({
  icon,
  color = '#3B82F6',
  size = 20,
  className = '',
}: {
  icon?: string
  color?: string
  size?: number
  className?: string
}) {
  if (icon?.startsWith('data:') || icon?.startsWith('http')) {
    return (
      <img
        src={icon}
        alt="Faskes"
        className={`object-contain rounded-lg ${className}`}
        style={{ width: size, height: size }}
      />
    )
  }
  const match = PRESET_ICONS.find((p) => p.id === icon)
  if (match) {
    const IconComp = match.icon
    return <IconComp size={size} style={{ color }} className={className} />
  }
  return <Building2 size={size} style={{ color }} className={className} />
}

function FaskesIconColorModal({
  open,
  onClose,
  color,
  onColorChange,
  icon,
  onIconChange,
  notify,
}: {
  open: boolean
  onClose: () => void
  color: string
  onColorChange: (c: string) => void
  icon: string
  onIconChange: (i: string) => void
  notify?: (m: string) => void
}) {
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const webp = await convertToWebP(file, 256, 0.85)
      onIconChange(webp)
      if (fileInputRef.current) fileInputRef.current.value = ''
    } catch {
      notify?.('Gagal memproses gambar. Coba gambar lain.')
    }
  }

  useBodyScrollLock(open)

  useEffect(() => {
    if (!open) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in overscroll-contain touch-none select-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="w-full max-w-md rounded-3xl bg-card border border-slate-200 p-5 shadow-2xl space-y-4 animate-in slide-in-from-bottom-6 overscroll-contain touch-auto select-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <h4 className="text-lg font-bold text-ink">Ikon &amp; Warna Faskes</h4>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-surface transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {PALETTE.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => onColorChange(c)}
              aria-label={`Warna ${c}`}
              className={`size-8 cursor-pointer rounded-full transition-colors ${
                color === c ? 'ring-2 ring-primary ring-offset-2' : 'hover:ring-2 hover:ring-slate-300'
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>

        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between">
            <span className="text-base font-bold text-ink">Ikon</span>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[42px] px-2 text-base font-bold text-primary hover:underline cursor-pointer"
            >
              Unggah Gambar
            </button>
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              accept="image/*"
              className="hidden"
            />
          </div>

          <div className="grid grid-cols-6 gap-2 max-h-48 overflow-y-auto p-1">
            {icon?.startsWith('data:') && (
              <button
                type="button"
                className="flex items-center justify-center p-2.5 rounded-2xl border-2 border-primary bg-primary/10"
                title="Foto Unggahan"
              >
                <img src={icon} alt="Foto" className="size-6 object-contain rounded-md" />
              </button>
            )}
            {PRESET_ICONS.map((p) => {
              const isSelected = icon === p.id
              const IconComp = p.icon
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onIconChange(p.id)}
                  className={`flex items-center justify-center p-3 rounded-2xl border transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-primary bg-primary/10 ring-2 ring-primary/30'
                      : 'border-slate-200 bg-surface/60 hover:bg-surface'
                  }`}
                >
                  <IconComp size={20} style={{ color: isSelected ? color : '#64748B' }} />
                </button>
              )
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[44px] rounded-2xl bg-primary hover:bg-primary-deep text-white font-bold text-base transition-colors cursor-pointer"
        >
          Selesai
        </button>
      </div>
    </div>
  )
}

function ApiKeyCard({ notify }: { notify: (m: string) => void }) {
  const [geminiKey, setGeminiKey] = useState(localStorage.getItem('doctoid_gemini_key') ?? '')
  const [showKey, setShowKey] = useState(false)
  const [saved, setSaved] = useState(false)

  const handleSave = () => {
    localStorage.setItem('doctoid_gemini_key', geminiKey.trim())
    setSaved(true)
    notify('Kunci API Gemini disimpan')
    setTimeout(() => setSaved(false), 3000)
  }

  return (
    <section className="glass-card rounded-3xl p-5 space-y-4">
      <div className="space-y-1">
        <h3 className="text-lg font-bold text-ink">Kunci API Google Gemini</h3>
        <p className="text-base text-ink-muted leading-relaxed">
          Disimpan lokal di perangkat Anda untuk ringkasan dan asisten klinis.
        </p>
      </div>

      <div className="space-y-2">
        <label htmlFor="gemini-api-key-input" className="block text-base font-bold text-ink">
          API Key
        </label>
        <div className="relative">
          <input
            id="gemini-api-key-input"
            type={showKey ? 'text' : 'password'}
            value={geminiKey}
            onChange={(e) => setGeminiKey(e.target.value)}
            placeholder="AIzaSy..."
            className="w-full min-h-[44px] rounded-2xl border border-slate-200 bg-surface pl-4 pr-28 text-base outline-none focus:border-primary font-mono text-ink"
          />
          <button
            type="button"
            onClick={() => setShowKey(!showKey)}
            className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[38px] px-2.5 rounded-xl text-base font-semibold text-ink-muted hover:text-ink cursor-pointer"
          >
            {showKey ? 'Sembunyi' : 'Lihat'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <a
          href="https://aistudio.google.com/app/apikey"
          target="_blank"
          rel="noopener noreferrer"
          className="text-base font-semibold text-primary hover:underline"
        >
          Dapatkan kunci di AI Studio
        </a>

        <button
          type="button"
          onClick={handleSave}
          className="min-h-[44px] rounded-2xl bg-primary hover:bg-primary-deep px-5 text-base font-bold text-white transition-colors cursor-pointer"
        >
          {saved ? 'Tersimpan' : 'Simpan Kunci'}
        </button>
      </div>
    </section>
  )
}

function WardItem({
  ward,
  notify,
  isOverlay = false,
}: {
  ward: any
  notify?: (m: string) => void
  isOverlay?: boolean
}) {
  const [isEditing, setIsEditing] = useState(false)
  const [name, setName] = useState(ward.nama)
  const [color, setColor] = useState(ward.kode_warna || PALETTE[0])
  const [showColorPicker, setShowColorPicker] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: ward.id })
  const style = {
    transform: CSS.Translate.toString(transform),
    transition: isDragging ? undefined : transition,
    opacity: isDragging ? 0.25 : 1,
  }

  const handleSave = async () => {
    if (!name.trim()) return
    await db.wards.update(ward.id, {
      nama: name.trim(),
      kode_warna: color,
    })
    setIsEditing(false)
    setShowColorPicker(false)
    notify?.('Ruangan diperbarui')
  }

  const handleConfirmDelete = async () => {
    setConfirmDeleteOpen(false)
    await db.wards.delete(ward.id)
    notify?.('Ruangan dihapus')
  }

  return (
    <>
      <div
        ref={isOverlay ? undefined : setNodeRef}
        style={isOverlay ? undefined : style}
        className={`flex items-center justify-between gap-2.5 py-2.5 ${
          isOverlay
            ? 'rounded-2xl bg-card border border-primary/40 px-3.5 shadow-xl'
            : 'border-b border-slate-200/70 last:border-b-0'
        }`}
      >
        {isEditing ? (
          <div className="flex flex-wrap items-center gap-2 w-full min-w-0 relative">
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setShowColorPicker(!showColorPicker)}
                aria-label="Ganti warna ruangan"
                title="Ganti warna ruangan"
                className="min-h-[42px] min-w-[42px] rounded-2xl flex items-center justify-center border border-slate-200 bg-surface hover:bg-slate-200/80 cursor-pointer"
              >
                <span
                  className="size-4 rounded-full ring-1 ring-black/10"
                  style={{ backgroundColor: color }}
                />
              </button>
              {showColorPicker && (
                <div className="absolute left-0 bottom-full mb-2 z-50 p-2.5 rounded-2xl bg-card border border-slate-200 shadow-xl flex items-center gap-2 animate-in fade-in zoom-in-95">
                  {PALETTE.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => {
                        setColor(c)
                        setShowColorPicker(false)
                      }}
                      aria-label={`Pilih warna ${c}`}
                      className={`size-6 rounded-full transition-colors cursor-pointer ${
                        color === c ? 'ring-2 ring-primary ring-offset-1' : 'hover:ring-2 hover:ring-slate-300'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              )}
            </div>

            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSave()}
              placeholder="Nama ruangan..."
              className="flex-1 min-w-[140px] min-h-[42px] rounded-2xl border border-primary/40 bg-surface px-3.5 text-base font-semibold outline-none focus:border-primary text-ink"
            />
            <button
              type="button"
              onClick={() => {
                setIsEditing(false)
                setName(ward.nama)
                setColor(ward.kode_warna || PALETTE[0])
                setShowColorPicker(false)
              }}
              className="min-h-[42px] px-3 rounded-2xl text-base font-semibold text-ink-muted hover:bg-surface cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="min-h-[42px] px-4 rounded-2xl bg-primary text-white text-base font-bold hover:bg-primary-deep cursor-pointer"
            >
              Simpan
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                {...attributes}
                {...listeners}
                aria-label="Geser urutan ruangan"
                className="cursor-grab text-slate-300 hover:text-slate-600 p-1.5 touch-none select-none shrink-0"
              >
                <GripVertical size={16} />
              </button>

              <span
                className="size-3 rounded-full shrink-0 ring-1 ring-black/10"
                style={{ backgroundColor: ward.kode_warna || '#3B82F6' }}
              />

              <span className="text-base font-semibold text-ink truncate">{ward.nama}</span>
            </div>

            {!isOverlay && (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsEditing(true)}
                  className="min-h-[42px] px-3 text-base font-semibold text-ink-muted hover:text-primary hover:bg-surface rounded-xl transition-colors cursor-pointer"
                >
                  Ubah
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(true)}
                  aria-label="Hapus ruangan"
                  title="Hapus"
                  className="min-h-[42px] min-w-[42px] flex items-center justify-center text-ink-muted hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <Dialog
        open={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        title="Hapus ruangan ini?"
        description={`Ruangan "${ward.nama}" akan dihapus dari daftar faskes.`}
        confirmLabel="Hapus"
        cancelLabel="Batal"
        danger
        onConfirm={handleConfirmDelete}
      />
    </>
  )
}

function HospitalAccordion({
  hospital,
  notify,
  isOverlay = false,
}: {
  hospital: any
  notify?: (m: string) => void
  isOverlay?: boolean
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [showEditModal, setShowEditModal] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  useBodyScrollLock(showEditModal)
  useEffect(() => {
    if (!showEditModal) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowEditModal(false)
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [showEditModal])
  const [name, setName] = useState(hospital.nama)
  const [color, setColor] = useState(hospital.kode_warna)
  const [icon, setIcon] = useState(hospital.icon || 'hospital-building')
  const [tarifVisiteLeader, setTarifVisiteLeader] = useState<number | string>(hospital.tarif_visite_leader || '')
  const [tarifVisiteRaber, setTarifVisiteRaber] = useState<number | string>(hospital.tarif_visite_raber || '')
  const [tarifPoliReguler, setTarifPoliReguler] = useState<number | string>(hospital.tarif_poli_reguler || '')
  const [tarifPoliEksekutif, setTarifPoliEksekutif] = useState<number | string>(hospital.tarif_poli_eksekutif || '')

  const [newWardName, setNewWardName] = useState('')
  const [newWardColor, setNewWardColor] = useState(hospital.kode_warna || PALETTE[0])
  const [showWardColorPicker, setShowWardColorPicker] = useState(false)

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: hospital.id,
  })
  const style = {
    transform: CSS.Translate.toString(transform),
    transition: isDragging ? undefined : transition,
    opacity: isDragging ? 0.25 : 1,
  }

  const rawWards = useLiveQuery(
    async () =>
      (await db.wards.where('hospital_id').equals(hospital.id).toArray()).sort(
        (a, b) => (a.order ?? 0) - (b.order ?? 0)
      ),
    [hospital.id],
    []
  )

  const [localWards, setLocalWards] = useState<any[]>([])
  const [activeWardId, setActiveWardId] = useState<number | null>(null)

  useEffect(() => {
    if (rawWards) {
      setLocalWards(rawWards)
    }
  }, [rawWards])

  const wardSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  )

  const handleSaveHospital = async () => {
    if (!name.trim()) return
    await db.hospitals.update(hospital.id, {
      nama: name.trim(),
      kode_warna: color,
      icon: icon,
      tarif_visite_leader: tarifVisiteLeader ? Number(tarifVisiteLeader) : undefined,
      tarif_visite_raber: tarifVisiteRaber ? Number(tarifVisiteRaber) : undefined,
      tarif_poli_reguler: tarifPoliReguler ? Number(tarifPoliReguler) : undefined,
      tarif_poli_eksekutif: tarifPoliEksekutif ? Number(tarifPoliEksekutif) : undefined,
    })
    setShowEditModal(false)
    notify?.('Faskes dan tarif diperbarui')
  }

  const handleCopyRs = async () => {
    const newHId = await db.hospitals.add({
      nama: `${hospital.nama} (Salin)`,
      kode_warna: hospital.kode_warna,
      icon: hospital.icon,
      order: (hospital.order ?? 0) + 1,
    })
    if (localWards && localWards.length > 0) {
      for (const w of localWards) {
        await db.wards.add({
          hospital_id: newHId as number,
          nama: w.nama,
          kode_warna: w.kode_warna,
          order: w.order,
        })
      }
    }
    notify?.('Faskes beserta ruangan diduplikasi')
  }

  const executeDeleteRs = async () => {
    setConfirmDeleteOpen(false)
    await db.wards.where('hospital_id').equals(hospital.id).delete()
    await db.hospitals.delete(hospital.id)
    notify?.('Faskes dan seluruh ruangannya dihapus')
  }

  const handleAddWard = async () => {
    if (!newWardName.trim()) return
    await db.wards.add({
      hospital_id: hospital.id,
      nama: newWardName.trim(),
      kode_warna: newWardColor,
      order: (localWards?.length ?? 0) + 1,
    })
    setNewWardName('')
    setShowWardColorPicker(false)
    notify?.('Ruangan baru ditambahkan')
  }

  const handleDragEndWards = async (event: DragEndEvent) => {
    const { active, over } = event
    setActiveWardId(null)
    if (over && active.id !== over.id && localWards) {
      const oldIndex = localWards.findIndex((w) => w.id === active.id)
      const newIndex = localWards.findIndex((w) => w.id === over.id)
      if (oldIndex !== -1 && newIndex !== -1) {
        const newOrder = arrayMove(localWards, oldIndex, newIndex)
        setLocalWards(newOrder)

        await db.transaction('rw', db.wards, async () => {
          for (let i = 0; i < newOrder.length; i++) {
            await db.wards.update(newOrder[i].id!, { order: i + 1 })
          }
        })
      }
    }
  }

  const activeWard = activeWardId ? localWards?.find((w) => w.id === activeWardId) : null

  return (
    <>
      <div
        ref={isOverlay ? undefined : setNodeRef}
        style={isOverlay ? undefined : style}
        className={
          isOverlay
            ? 'rounded-2xl border border-primary/40 bg-card px-4 py-1 shadow-xl'
            : 'border-t border-slate-200 first:border-t-0'
        }
      >
        <div
          className="flex items-center gap-3 py-3.5 cursor-pointer"
          onClick={() => !isOverlay && setIsOpen(!isOpen)}
        >
          <button
            type="button"
            {...attributes}
            {...listeners}
            aria-label="Geser urutan faskes"
            className="cursor-grab text-slate-300 hover:text-slate-600 p-1.5 touch-none select-none shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <GripVertical size={16} />
          </button>

          <div
            className="size-10 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: `${hospital.kode_warna || '#3B82F6'}18` }}
          >
            <RenderFaskesIcon icon={hospital.icon} color={hospital.kode_warna} size={20} />
          </div>

          <div className="flex-1 min-w-0">
            <h4 className="text-base font-bold text-ink truncate leading-snug">
              {hospital.nama}
            </h4>
            <p className="text-base text-ink-muted">
              {localWards?.length ?? 0} ruangan
            </p>
          </div>

          {!isOverlay && (
            <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => {
                  setName(hospital.nama)
                  setColor(hospital.kode_warna)
                  setIcon(hospital.icon || 'hospital-building')
                  setTarifVisiteLeader(hospital.tarif_visite_leader || '')
                  setTarifVisiteRaber(hospital.tarif_visite_raber || '')
                  setTarifPoliReguler(hospital.tarif_poli_reguler || '')
                  setTarifPoliEksekutif(hospital.tarif_poli_eksekutif || '')
                  setShowEditModal(true)
                }}
                className="min-h-[42px] px-3 text-base font-semibold text-primary hover:bg-surface rounded-xl transition-colors cursor-pointer"
              >
                Ubah
              </button>
              <button
                type="button"
                aria-label={isOpen ? 'Tutup ruangan' : 'Buka ruangan'}
                className="min-h-[42px] min-w-[42px] flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer rounded-xl hover:bg-surface transition-colors"
                onClick={() => setIsOpen(!isOpen)}
              >
                <ChevronDown
                  size={18}
                  className={`transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
                />
              </button>
            </div>
          )}
        </div>

        {/* Daftar Ruangan (Flat Indented Hierarchy, Tanpa Kotak Bertumpuk) */}
        {!isOverlay && isOpen && (
          <div
            className="ml-4 pl-4 border-l-2 border-slate-200 pb-4 space-y-3 cursor-default"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-base font-semibold text-ink-muted">
              Daftar ruangan ({localWards?.length ?? 0})
            </p>

            <DndContext
              sensors={wardSensors}
              collisionDetection={closestCenter}
              modifiers={[restrictToVerticalAxis]}
              onDragStart={(event) => setActiveWardId(event.active.id as number)}
              onDragEnd={handleDragEndWards}
              onDragCancel={() => setActiveWardId(null)}
            >
              <SortableContext items={localWards?.map((w) => w.id!) ?? []} strategy={verticalListSortingStrategy}>
                <div>
                  {(!localWards || localWards.length === 0) && (
                    <p className="py-3 text-base text-ink-muted">Belum ada ruangan.</p>
                  )}
                  {localWards?.map((w) => (
                    <WardItem key={w.id} ward={w} notify={notify} />
                  ))}
                </div>
              </SortableContext>

              <DragOverlay dropAnimation={{ duration: 150, easing: 'cubic-bezier(0.18, 0.67, 0.6, 1.22)' }}>
                {activeWard ? <WardItem ward={activeWard} isOverlay /> : null}
              </DragOverlay>
            </DndContext>

            <div className="pt-2 flex items-center gap-2 relative">
              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setShowWardColorPicker(!showWardColorPicker)}
                  aria-label="Pilih warna ruangan"
                  title="Pilih warna ruangan"
                  className="size-11 rounded-2xl flex items-center justify-center border border-slate-200 bg-surface hover:bg-slate-200/80 cursor-pointer"
                >
                  <span
                    className="size-4 rounded-full ring-1 ring-black/10"
                    style={{ backgroundColor: newWardColor }}
                  />
                </button>

                {showWardColorPicker && (
                  <div className="absolute left-0 bottom-full mb-2 z-50 p-2.5 rounded-2xl bg-card border border-slate-200 shadow-xl flex items-center gap-2 animate-in fade-in zoom-in-95">
                    {PALETTE.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => {
                          setNewWardColor(c)
                          setShowWardColorPicker(false)
                        }}
                        aria-label={`Pilih warna ${c}`}
                        className={`size-6 rounded-full transition-colors cursor-pointer ${
                          newWardColor === c ? 'ring-2 ring-primary ring-offset-1' : 'hover:ring-2 hover:ring-slate-300'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                )}
              </div>

              <input
                value={newWardName}
                onChange={(e) => setNewWardName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddWard()}
                placeholder="Nama ruang baru..."
                className="flex-1 min-w-0 min-h-[44px] rounded-2xl border border-slate-200 bg-surface px-3.5 text-base font-semibold outline-none focus:bg-card focus:border-primary text-ink placeholder:text-ink-muted"
              />
              <button
                type="button"
                onClick={handleAddWard}
                disabled={!newWardName.trim()}
                className="min-h-[44px] rounded-2xl bg-primary hover:bg-primary-deep px-4 text-base font-bold text-white disabled:opacity-40 transition-colors cursor-pointer shrink-0"
              >
                Tambah
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Edit Faskes Modal */}
      {showEditModal && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in overscroll-contain touch-none select-none"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowEditModal(false)
          }}
        >
          <div
            className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-card border border-slate-200 p-5 shadow-2xl space-y-4 animate-in zoom-in-95 overscroll-contain touch-auto select-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 gap-2">
              <h4 className="text-lg font-bold text-ink">Ubah Data Faskes</h4>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                aria-label="Tutup"
                className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-ink-muted hover:text-ink hover:bg-surface transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4">
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSaveHospital()}
                placeholder="Nama Faskes..."
                className="w-full min-h-[44px] rounded-2xl border border-slate-200 bg-surface px-4 text-base font-bold outline-none focus:border-primary text-ink"
              />

              <div className="flex flex-wrap gap-2.5">
                {PALETTE.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    aria-label={`Warna ${c}`}
                    className={`size-8 cursor-pointer rounded-full transition-colors ${
                      color === c ? 'ring-2 ring-primary ring-offset-2' : 'hover:ring-2 hover:ring-slate-300'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>

              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-base font-bold text-ink">Ikon</span>
                  <label className="min-h-[42px] flex items-center text-base font-bold text-primary hover:underline cursor-pointer">
                    Unggah Gambar
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0]
                        if (file) {
                          try {
                            const webp = await convertToWebP(file, 256, 0.85)
                            setIcon(webp)
                          } catch {
                            notify?.('Gagal memproses gambar.')
                          }
                        }
                      }}
                    />
                  </label>
                </div>

                <div className="grid grid-cols-6 gap-2 max-h-40 overflow-y-auto p-1">
                  {icon?.startsWith('data:') && (
                    <button
                      type="button"
                      className="flex items-center justify-center p-2.5 rounded-2xl border-2 border-primary bg-primary/10"
                      title="Foto Unggahan"
                    >
                      <img src={icon} alt="Foto" className="size-6 object-contain rounded-md" />
                    </button>
                  )}
                  {PRESET_ICONS.map((p) => {
                    const isSelected = icon === p.id
                    const IconComp = p.icon
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setIcon(p.id)}
                        className={`flex items-center justify-center p-3 rounded-2xl border transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-primary bg-primary/10 ring-2 ring-primary/30'
                            : 'border-slate-200 bg-surface/60 hover:bg-surface'
                        }`}
                      >
                        <IconComp size={20} style={{ color: isSelected ? color : '#64748B' }} />
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-base font-bold text-ink">Tarif &amp; Jasa Medis</span>
                  <span className="text-base text-ink-muted">Opsional</span>
                </div>
                <div className="grid grid-cols-2 gap-3 text-base">
                  <div>
                    <label className="block text-base font-semibold text-ink-muted mb-1">Visite Leader</label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-base text-ink-muted font-semibold">Rp</span>
                      <input
                        type="number"
                        placeholder="0"
                        value={tarifVisiteLeader}
                        onChange={(e) => setTarifVisiteLeader(e.target.value)}
                        className="w-full min-h-[44px] rounded-2xl border border-slate-200 bg-surface pl-10 pr-3 text-base font-bold outline-none focus:border-primary text-ink"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-base font-semibold text-ink-muted mb-1">Visite Raber</label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-base text-ink-muted font-semibold">Rp</span>
                      <input
                        type="number"
                        placeholder="0"
                        value={tarifVisiteRaber}
                        onChange={(e) => setTarifVisiteRaber(e.target.value)}
                        className="w-full min-h-[44px] rounded-2xl border border-slate-200 bg-surface pl-10 pr-3 text-base font-bold outline-none focus:border-primary text-ink"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-base font-semibold text-ink-muted mb-1">Poli Reguler</label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-base text-ink-muted font-semibold">Rp</span>
                      <input
                        type="number"
                        placeholder="0"
                        value={tarifPoliReguler}
                        onChange={(e) => setTarifPoliReguler(e.target.value)}
                        className="w-full min-h-[44px] rounded-2xl border border-slate-200 bg-surface pl-10 pr-3 text-base font-bold outline-none focus:border-primary text-ink"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-base font-semibold text-ink-muted mb-1">Poli Eksekutif</label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-base text-ink-muted font-semibold">Rp</span>
                      <input
                        type="number"
                        placeholder="0"
                        value={tarifPoliEksekutif}
                        onChange={(e) => setTarifPoliEksekutif(e.target.value)}
                        className="w-full min-h-[44px] rounded-2xl border border-slate-200 bg-surface pl-10 pr-3 text-base font-bold outline-none focus:border-primary text-ink"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleCopyRs()
                    setShowEditModal(false)
                  }}
                  className="min-h-[44px] px-3.5 rounded-2xl text-base font-semibold text-ink-muted hover:text-primary hover:bg-surface cursor-pointer"
                >
                  Duplikat
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowEditModal(false)
                    setConfirmDeleteOpen(true)
                  }}
                  className="min-h-[44px] px-3.5 rounded-2xl text-base font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 cursor-pointer"
                >
                  Hapus
                </button>
              </div>
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="min-h-[44px] px-4 rounded-2xl text-base font-bold text-ink-muted hover:bg-surface cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleSaveHospital}
                  className="min-h-[44px] px-5 rounded-2xl bg-primary hover:bg-primary-deep text-white text-base font-bold transition-colors cursor-pointer"
                >
                  Simpan
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <Dialog
        open={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        title="Hapus faskes ini?"
        description={`Faskes "${hospital.nama}" beserta seluruh ruangannya akan dihapus permanen.`}
        confirmLabel="Hapus Faskes"
        cancelLabel="Batal"
        danger
        onConfirm={executeDeleteRs}
      />
    </>
  )
}

export default function Settings() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [toast, setToast] = useState('')
  const notify = (m: string) => {
    setToast(m)
    setTimeout(() => setToast(''), 2500)
  }

  const rawTab = searchParams.get('tab')
  const normalizeTab = (t: string | null): 'manajemen' | 'preferensi' | 'template' | 'lanjutan' => {
    if (t === 'template' || t === 'templates' || t === 'ai-rules') return 'template'
    if (t === 'waktu' || t === 'preferensi') return 'preferensi'
    if (t === 'keamanan' || t === 'ai' || t === 'lanjutan') return 'lanjutan'
    return 'manajemen'
  }
  const [activeTab, setActiveTab] = useState<'manajemen' | 'preferensi' | 'template' | 'lanjutan'>(
    normalizeTab(rawTab)
  )

  useEffect(() => {
    setActiveTab(normalizeTab(rawTab))
  }, [rawTab])

  const switchTab = (tab: 'manajemen' | 'preferensi' | 'template' | 'lanjutan') => {
    setActiveTab(tab)
    setSearchParams({ tab }, { replace: true })
  }

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1)
    } else {
      navigate('/dasbor')
    }
  }

  // Faskes State
  const [newRsName, setNewRsName] = useState('')
  const [newRsColor, setNewRsColor] = useState(PALETTE[0])
  const [newRsIcon, setNewRsIcon] = useState('hospital-building')
  const [showIconPicker, setShowIconPicker] = useState(false)

  // Date, Time & Theme State
  const [dateFormat, setDateFormat] = useState<DateFormat>(getStoredDateFormat())
  const [timeFormat, setTimeFormat] = useState<TimeFormat>(getStoredTimeFormat())
  const [themeMode, setThemeMode] = useState<AppTheme>(getStoredTheme())
  const tabStripRef = useRef<HTMLDivElement>(null)

  const handleSaveTheme = (nextTheme: AppTheme) => {
    applyTheme(nextTheme)
    setThemeMode(nextTheme)
    notify(`Tema diubah ke mode ${nextTheme === 'dark' ? 'Gelap' : 'Terang'}`)
  }

  const handleSaveDateFormat = (f: DateFormat) => {
    saveDateFormat(f)
    setDateFormat(f)
    notify(`Format tanggal diubah ke ${f}`)
  }

  const handleSaveTimeFormat = (f: TimeFormat) => {
    saveTimeFormat(f)
    setTimeFormat(f)
    notify(`Format jam diubah ke ${f === '24h' ? '24 Jam' : '12 Jam'}`)
  }

  const rawHospitals = useLiveQuery(
    async () => (await db.hospitals.toArray()).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [],
    []
  )

  const [localHospitals, setLocalHospitals] = useState<any[]>([])
  const [activeHospitalId, setActiveHospitalId] = useState<number | null>(null)

  useEffect(() => {
    if (rawHospitals) {
      setLocalHospitals(rawHospitals)
    }
  }, [rawHospitals])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  )

  const handleAddRs = async () => {
    if (!newRsName.trim()) return
    await db.hospitals.add({
      nama: newRsName.trim(),
      kode_warna: newRsColor,
      icon: newRsIcon,
      order: (localHospitals?.length ?? 0) + 1,
    })
    setNewRsName('')
    notify('Faskes baru ditambahkan')
  }

  const handleDragEndHospitals = async (event: DragEndEvent) => {
    const { active, over } = event
    setActiveHospitalId(null)
    if (over && active.id !== over.id && localHospitals) {
      const oldIndex = localHospitals.findIndex((h) => h.id === active.id)
      const newIndex = localHospitals.findIndex((h) => h.id === over.id)
      if (oldIndex !== -1 && newIndex !== -1) {
        const newOrder = arrayMove(localHospitals, oldIndex, newIndex)
        setLocalHospitals(newOrder)

        await db.transaction('rw', db.hospitals, async () => {
          for (let i = 0; i < newOrder.length; i++) {
            await db.hospitals.update(newOrder[i].id!, { order: i + 1 })
          }
        })
      }
    }
  }

  const activeHospital = activeHospitalId
    ? localHospitals?.find((h) => h.id === activeHospitalId)
    : null

  return (
    <main className="space-y-5 p-5 pb-36">
      {/* Header Halaman — 1 Baris dengan Tombol Kembali */}
      <div className="flex items-center gap-3">
        <button
          onClick={handleBack}
          aria-label="Kembali"
          className="flex size-11 items-center justify-center rounded-2xl glass-card text-ink-muted hover:text-ink active:scale-95 transition-colors cursor-pointer shrink-0"
        >
          <ChevronLeft size={22} />
        </button>

        <div className="glass-blue-hero rounded-3xl px-5 py-4 text-white shadow-xl flex-1">
          <h1 className="h1 text-2xl font-semibold text-white">Pengaturan</h1>
        </div>
      </div>

      {/* Navigasi 4 Tab Pengaturan */}
      <div ref={tabStripRef} className="flex gap-2 overflow-x-auto no-scrollbar sm:grid sm:grid-cols-4">
        {[
          { id: 'manajemen' as const, label: 'Manajemen' },
          { id: 'preferensi' as const, label: 'Preferensi' },
          { id: 'template' as const, label: 'Template' },
          { id: 'lanjutan' as const, label: 'Lanjutan' },
        ].map((tab) => {
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={(e) => {
                centerScrollItem(tabStripRef.current, e.currentTarget)
                switchTab(tab.id)
              }}
              className={`min-h-[44px] shrink-0 whitespace-nowrap flex items-center justify-center rounded-2xl px-4 text-base font-bold transition-colors cursor-pointer ${
                isActive
                  ? 'bg-primary text-white shadow-xs'
                  : 'glass-card text-ink-muted hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      {/* TAB 1: MANAJEMEN FASKES & RUANGAN */}
      {activeTab === 'manajemen' && (
        <div className="animate-in fade-in">
          <section className="glass-card rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
              <h3 className="text-lg font-bold text-ink">Fasilitas Kesehatan</h3>
              <span className="text-base text-ink-muted">
                {localHospitals?.length ?? 0} terdaftar
              </span>
            </div>

            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              modifiers={[restrictToVerticalAxis]}
              onDragStart={(event) => setActiveHospitalId(event.active.id as number)}
              onDragEnd={handleDragEndHospitals}
              onDragCancel={() => setActiveHospitalId(null)}
            >
              <SortableContext items={localHospitals?.map((h) => h.id!) ?? []} strategy={verticalListSortingStrategy}>
                <div>
                  {localHospitals?.map((h) => (
                    <HospitalAccordion key={h.id} hospital={h} notify={notify} />
                  ))}
                  {(!localHospitals || localHospitals.length === 0) && (
                    <p className="py-6 text-center text-base text-ink-muted">
                      Belum ada faskes terdaftar.
                    </p>
                  )}
                </div>
              </SortableContext>

              <DragOverlay dropAnimation={{ duration: 150, easing: 'cubic-bezier(0.18, 0.67, 0.6, 1.22)' }}>
                {activeHospital ? <HospitalAccordion hospital={activeHospital} isOverlay /> : null}
              </DragOverlay>
            </DndContext>

            <div className="pt-4 border-t border-slate-200 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowIconPicker(true)}
                aria-label="Pilih Ikon dan Warna Faskes"
                title="Pilih Ikon & Warna Faskes"
                className="size-11 rounded-2xl flex items-center justify-center shrink-0 border border-slate-200 bg-surface hover:bg-slate-200/80 transition-colors cursor-pointer"
                style={{ backgroundColor: `${newRsColor}18` }}
              >
                <RenderFaskesIcon icon={newRsIcon} color={newRsColor} size={20} />
              </button>

              <input
                value={newRsName}
                onChange={(e) => setNewRsName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddRs()}
                placeholder="Nama Faskes Baru..."
                className="flex-1 min-w-0 min-h-[44px] rounded-2xl border border-slate-200 bg-surface px-4 text-base font-semibold outline-none focus:bg-card focus:border-primary text-ink placeholder:text-ink-muted"
              />

              <button
                type="button"
                onClick={handleAddRs}
                disabled={!newRsName.trim()}
                className="min-h-[44px] rounded-2xl bg-primary hover:bg-primary-deep px-5 text-base font-bold text-white disabled:opacity-40 transition-colors cursor-pointer shrink-0"
              >
                Simpan
              </button>
            </div>
          </section>

          <FaskesIconColorModal
            open={showIconPicker}
            onClose={() => setShowIconPicker(false)}
            color={newRsColor}
            onColorChange={setNewRsColor}
            icon={newRsIcon}
            onIconChange={setNewRsIcon}
            notify={notify}
          />
        </div>
      )}

      {/* TAB 2: PREFERENSI (TANGGAL & JAM) */}
      {activeTab === 'preferensi' && (
        <div className="animate-in fade-in">
          <section className="glass-card rounded-3xl p-5 space-y-5">
            <div className="space-y-3">
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-ink">Format Tanggal</h3>
                <p className="text-base text-ink-muted">
                  Tampilan tanggal MRS, onset, dan CPPT di seluruh aplikasi.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {[
                  { id: 'DD/MM/YY' as DateFormat, label: 'DD/MM/YY', contoh: '27/08/26' },
                  { id: 'DD/MM/YYYY' as DateFormat, label: 'DD/MM/YYYY', contoh: '27/08/2026' },
                  { id: 'DD MMM YYYY' as DateFormat, label: 'DD MMM YYYY', contoh: '27 Agt 2026' },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSaveDateFormat(item.id)}
                    className={`min-h-[56px] p-4 rounded-2xl border text-left transition-colors cursor-pointer ${
                      dateFormat === item.id
                        ? 'border-primary bg-primary/10 text-primary-deep font-bold'
                        : 'border-slate-200 bg-surface/60 text-ink hover:bg-surface'
                    }`}
                  >
                    <p className="text-base font-bold">{item.label}</p>
                    <p className="text-base text-ink-muted">{item.contoh}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-5 border-t border-slate-200 space-y-3">
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-ink">Format Jam</h3>
                <p className="text-base text-ink-muted">
                  Format jam operan, konsultasi, dan riwayat klinis.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {[
                  { id: '24h' as TimeFormat, label: '24 Jam', contoh: '14:30' },
                  { id: '12h' as TimeFormat, label: '12 Jam (AM/PM)', contoh: '02:30 PM' },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSaveTimeFormat(item.id)}
                    className={`min-h-[56px] p-4 rounded-2xl border text-left transition-colors cursor-pointer ${
                      timeFormat === item.id
                        ? 'border-primary bg-primary/10 text-primary-deep font-bold'
                        : 'border-slate-200 bg-surface/60 text-ink hover:bg-surface'
                    }`}
                  >
                    <p className="text-base font-bold">{item.label}</p>
                    <p className="text-base text-ink-muted mt-0.5">{item.contoh}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-5 border-t border-slate-200 space-y-3">
              <h3 className="text-lg font-bold text-ink">Tema Tampilan</h3>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { id: 'light' as AppTheme, label: 'Terang' },
                  { id: 'dark' as AppTheme, label: 'Gelap' },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSaveTheme(item.id)}
                    className={`min-h-[48px] p-4 rounded-2xl border text-left transition-colors cursor-pointer ${
                      themeMode === item.id
                        ? 'border-primary bg-primary/10 text-primary-deep font-bold'
                        : 'border-slate-200 bg-surface/60 text-ink hover:bg-surface'
                    }`}
                  >
                    <p className="text-base font-bold">{item.label}</p>
                  </button>
                ))}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: TEMPLATE (OPERAN, KONSUL, RESUME PULANG) */}
      {activeTab === 'template' && (
        <TemplateTab isEmbedded />
      )}

      {/* TAB 4: LANJUTAN (API GEMINI + DOCTOBOT + CLOUD, KEAMANAN & OTA) */}
      {activeTab === 'lanjutan' && (
        <div className="space-y-4 animate-in fade-in">
          <ApiKeyCard notify={notify} />
          <WhatsAppIntegrationCard notify={notify} />
          <SecuritySection notify={notify} />
        </div>
      )}

      {/* Toast Notification (Centered per DESIGN.md) */}
      {toast && (
        <aside
          aria-label="Notifikasi"
          className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[9999] pointer-events-none w-max max-w-[90vw] rounded-2xl bg-primary-deep px-5 py-3 text-xs font-semibold text-white shadow-xl animate-in fade-in zoom-in-95"
        >
          {toast}
        </aside>
      )}
    </main>
  )
}

