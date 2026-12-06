import { useState, useRef, useEffect, useId } from 'react'
import {
  searchStandardDrugs,
  searchStandardProcedures,
  searchStandardDiagnoses,
  searchStandardComplaints,
  ensureFullIcd10Loaded,
  ensureFullIcd9Loaded,
  ensureFullDrugsLoaded,
  extractRoutePrefix,
  type StandardDrug,
  type StandardProcedure,
  type StandardDiagnosis,
  type StandardComplaint,
} from '../utils/clinicalDictionary'
import { ChevronRight } from 'lucide-react'
import CustomSelect from './CustomSelect'

export interface PredictiveSelection {
  name: string
  detail?: string
  code?: string
  category?: string
}

interface PredictiveInputProps {
  type: 'drug' | 'procedure' | 'diagnosis' | 'complaint'
  value: string
  onChange: (val: string) => void
  onSelect?: (item: PredictiveSelection) => void
  onCustomSubmit?: () => void
  placeholder?: string
  procedureCategory?: 'Laboratorium' | 'Radiologi' | 'Lainnya'
  jaminan?: 'BPJS' | 'Umum' | 'Asuransi'
  className?: string
  inputClassName?: string
  autoFocus?: boolean
  required?: boolean
  id?: string
  name?: string
  disabled?: boolean
}

function parseDoseAndRegimen(raw: string): { dose: string; reg: string } {
  const s = raw
    .trim()
    .replace(/\b(?:pagi|siang|malam)\s*(\(\s*[01]-[01]-[01]\s*\))/gi, '$1')
    .replace(/^(?:\d+\s*[x×]\s+)(?=.*\(\s*[01]-[01]-[01]\s*\))/i, '')
  // Cari kekuatan dosis (mis. 10 mg, 500 mg, 0.5 mg, 40 mg, 1500 cc, 1 tab)
  const doseRe = /(\d+(?:[.,]\d+)?\s*(?:mg|gr|g|mcg|ug|iu|ui|cc|ml|%|tab(?:let)?|kaps(?:ul)?|amp(?:ul)?|vial|puff|tetes))\b/i
  const m = s.match(doseRe)
  if (m && m.index !== undefined) {
    const dose = m[1].replace(/\s+/g, ' ').trim()
    const before = s.slice(0, m.index).trim()
    const after = s.slice(m.index + m[0].length).trim()
    const reg = [before, after].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()
    return { dose, reg }
  }
  const parenMatch = s.match(/^(.+?)\s+(\([^)]+\).*)$/)
  if (parenMatch) {
    return { dose: parenMatch[1].trim(), reg: parenMatch[2].trim() }
  }
  return { dose: s, reg: '' }
}

const FALLBACK_REGIMENS = ['(1-0-0)', '(0-0-1)', '(1-0-1)', '(1-1-1)', '(PO)', '(IV)', '(K/P)']

export default function PredictiveInput({
  type,
  value,
  onChange,
  onSelect,
  onCustomSubmit,
  placeholder,
  procedureCategory,
  jaminan,
  className = '',
  inputClassName = '',
  autoFocus = false,
  required = false,
  id,
  name,
  disabled = false,
}: PredictiveInputProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [openUpward, setOpenUpward] = useState(false)
  const [selectedIndex, setSelectedIndex] = useState<number>(-1)
  const [activeDrugForDosage, setActiveDrugForDosage] = useState<StandardDrug | null>(null)
  const [pickedDose, setPickedDose] = useState<string>('')
  const [pickedRegimen, setPickedRegimen] = useState<string>('')
  const [, setFullDictTick] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const generatedId = useId()
  const inputId = id || generatedId

  useEffect(() => {
    if (!activeDrugForDosage?.commonDosages?.length) return
    const parsed = activeDrugForDosage.commonDosages.map(parseDoseAndRegimen)
    setPickedDose(parsed[0]?.dose || '')
    setPickedRegimen(parsed.find((p) => p.reg)?.reg || FALLBACK_REGIMENS[0])
  }, [activeDrugForDosage])

  useEffect(() => {
    if (isOpen && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect()
      const spaceBelow = window.innerHeight - rect.bottom
      const spaceAbove = rect.top
      setOpenUpward(spaceBelow < 300 && spaceAbove > spaceBelow)
    }
  }, [isOpen, value, activeDrugForDosage])

  // Compute suggestions based on type
  const suggestions = (() => {
    if (type === 'complaint') {
      return searchStandardComplaints(value, 6)
    }
    if (!value || value.trim().length < 2) return []
    if (type === 'drug') {
      return searchStandardDrugs(value, 5)
    }
    if (type === 'procedure') {
      return searchStandardProcedures(value, procedureCategory, 8)
    }
    if (type === 'diagnosis') {
      return searchStandardDiagnoses(value, 8)
    }
    return []
  })()

  // Auto-scroll input ke atas agar daftar rekomendasi di bawahnya tidak tertutup keyboard/dock bawah
  useEffect(() => {
    if (!isOpen || suggestions.length === 0) return
    const el = inputRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const viewportH = window.visualViewport?.height ?? window.innerHeight
    if (rect.top > viewportH * 0.28) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [isOpen, suggestions.length])

  // Close dropdown on outside click (kecuali klik di portal CustomSelect)
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as HTMLElement | null
      if (target?.closest('[role="listbox"]')) return
      if (containerRef.current && !containerRef.current.contains(target)) {
        setIsOpen(false)
        setActiveDrugForDosage(null)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen || suggestions.length === 0) {
      if (e.key === 'Enter' && onCustomSubmit) {
        e.preventDefault()
        onCustomSubmit()
      }
      return
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIndex((prev) => (prev < suggestions.length - 1 ? prev + 1 : 0))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIndex((prev) => (prev > 0 ? prev - 1 : suggestions.length - 1))
    } else if (e.key === 'Enter') {
      if (selectedIndex >= 0 && selectedIndex < suggestions.length) {
        e.preventDefault()
        handlePick(suggestions[selectedIndex])
      } else if (onCustomSubmit) {
        e.preventDefault()
        onCustomSubmit()
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false)
      setActiveDrugForDosage(null)
    }
  }

  const handlePick = (item: StandardDrug | StandardProcedure | StandardDiagnosis | StandardComplaint) => {
    if (type === 'complaint') {
      const comp = item as StandardComplaint
      onChange(comp.name)
      if (onSelect) {
        onSelect({
          name: comp.name,
          category: 'Keluhan',
        })
      }
      setIsOpen(false)
      return
    }

    if (type === 'drug') {
      const drug = item as StandardDrug
      const { routePrefix } = extractRoutePrefix(value)
      const prefix = routePrefix ? `${routePrefix} ` : ''

      if (drug.commonDosages && drug.commonDosages.length > 0 && !activeDrugForDosage) {
        // Expand dosage sub-options if present
        setActiveDrugForDosage(drug)
        onChange(`${prefix}${drug.name}`)
        return
      }

      const fullName = `${prefix}${drug.name}`
      onChange(fullName)
      if (onSelect) {
        onSelect({
          name: fullName,
          detail: drug.commonDosages?.[0] || '',
          category: drug.category,
        })
      }
    } else if (type === 'procedure') {
      const proc = item as StandardProcedure
      const fullName = proc.icd9 ? `${proc.name} [${proc.icd9}]` : proc.name
      onChange(fullName)
      if (onSelect) {
        onSelect({
          name: fullName,
          code: proc.icd9,
          category: proc.category,
        })
      }
    } else if (type === 'diagnosis') {
      const diag = item as StandardDiagnosis
      const fullName = diag.icd10 ? `${diag.name} [${diag.icd10}]` : diag.name
      onChange(fullName)
      if (onSelect) {
        onSelect({
          name: fullName,
          code: diag.icd10,
          category: diag.category,
        })
      }
    }

    setIsOpen(false)
    setActiveDrugForDosage(null)
  }

  const handlePickDosage = (drug: StandardDrug, dosage: string) => {
    const { routePrefix } = extractRoutePrefix(value)
    const prefix = routePrefix ? `${routePrefix} ` : ''
    const fullName = `${prefix}${drug.name}`

    onChange(fullName)
    if (onSelect) {
      onSelect({
        name: fullName,
        detail: dosage,
        category: drug.category,
      })
    }
    setIsOpen(false)
    setActiveDrugForDosage(null)
  }

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      <input
        ref={inputRef}
        id={inputId}
        name={name}
        type="text"
        required={required}
        autoFocus={autoFocus}
        disabled={disabled}
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
          setIsOpen(true)
          setSelectedIndex(-1)
          setActiveDrugForDosage(null)
        }}
        onFocus={() => {
          if (type === 'diagnosis') {
            ensureFullIcd10Loaded().then((loaded) => {
              if (loaded) setFullDictTick((t) => t + 1)
            })
          } else if (type === 'procedure') {
            ensureFullIcd9Loaded().then((loaded) => {
              if (loaded) setFullDictTick((t) => t + 1)
            })
          } else if (type === 'drug') {
            ensureFullDrugsLoaded().then((loaded) => {
              if (loaded) setFullDictTick((t) => t + 1)
            })
          }
          if (type === 'complaint' || value.trim().length >= 2) setIsOpen(true)
        }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        className={`scroll-mt-20 ${inputClassName}`}
        autoComplete="off"
      />

      {/* Floating Suggestions List */}
      {isOpen && suggestions.length > 0 && (
        <div
          className={`absolute left-0 right-0 z-50 max-h-72 overflow-y-auto rounded-2xl border border-slate-200/90 bg-white p-1.5 shadow-xl backdrop-blur-md animate-in fade-in duration-100 ${
            openUpward ? 'bottom-full mb-1' : 'top-full mt-1'
          }`}
        >
          <div className="py-0.5 space-y-0.5">
            {suggestions.map((item, idx) => {
              const isSelected = idx === selectedIndex
              const isDrug = type === 'drug'
              const drug = item as StandardDrug
              const proc = item as StandardProcedure
              const diag = item as StandardDiagnosis

              return (
                <div key={idx} className="rounded-xl transition-colors">
                  <div
                    onClick={() => handlePick(item)}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 cursor-pointer text-xs rounded-xl transition-colors ${
                      isSelected
                        ? 'bg-primary text-white font-semibold'
                        : 'text-ink hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="truncate font-semibold">{item.name}</span>
                      {isDrug && drug.fornas === 'non' && (
                        <span className={`text-xs px-1.5 py-0.5 rounded-md font-semibold shrink-0 ${
                          isSelected ? 'bg-white/20 text-white' : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}>
                          Non-Fornas
                        </span>
                      )}
                      {isDrug && drug.fornas === 'restriksi' && (
                        <span className={`text-xs px-1.5 py-0.5 rounded-md font-semibold shrink-0 ${
                          isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600 border border-slate-200'
                        }`}>
                          Fornas*
                        </span>
                      )}
                      {type === 'procedure' && proc.icd9 && (
                        <span className={`text-xs px-1.5 py-0.5 rounded-md font-mono shrink-0 tabular-nums ${
                          isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600 border border-slate-200'
                        }`}>
                          {proc.icd9}
                        </span>
                      )}
                      {type === 'diagnosis' && diag.icd10 && (
                        <span className={`text-xs px-1.5 py-0.5 rounded-md font-mono shrink-0 tabular-nums ${
                          isSelected ? 'bg-white/20 text-white' : 'bg-blue-50 text-blue-700 border border-blue-200'
                        }`}>
                          {diag.icd10}
                        </span>
                      )}
                    </div>

                    {isDrug && drug.commonDosages && drug.commonDosages.length > 0 && (
                      <span className={`text-xs flex items-center gap-0.5 shrink-0 ${
                        isSelected ? 'text-white/80' : 'text-slate-400'
                      }`}>
                        Dosis <ChevronRight size={14} />
                      </span>
                    )}
                  </div>

                  {/* Dropdown Dosis & Cara Pakai untuk Obat */}
                  {isDrug && activeDrugForDosage?.name === drug.name && (() => {
                    const parsed = (drug.commonDosages || []).map(parseDoseAndRegimen)
                    const doseOpts = Array.from(new Set(parsed.map((p) => p.dose).filter(Boolean)))
                    const rawRegOpts = Array.from(new Set(parsed.map((p) => p.reg).filter(Boolean)))
                    const regOpts = rawRegOpts.length > 0 ? rawRegOpts : FALLBACK_REGIMENS
                    const effDose = doseOpts.includes(pickedDose) ? pickedDose : (doseOpts[0] || '')
                    const effReg = regOpts.includes(pickedRegimen) ? pickedRegimen : (regOpts[0] || '')
                    const combined = effReg
                      ? /^(?:\d+\s*[x×]|extra)/i.test(effReg)
                        ? effReg.replace(/^(\d+\s*[x×])\s*(.*)$/i, (_, f, rest) =>
                            rest ? `${f} ${effDose} ${rest}` : `${f} ${effDose}`
                          )
                        : `${effDose} ${effReg}`
                      : effDose

                    return (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="bg-slate-50 rounded-xl p-2 my-1 border border-slate-200 space-y-1.5"
                      >
                        <div className="flex items-center gap-1.5">
                          {doseOpts.length > 0 && (
                            <CustomSelect
                              value={effDose}
                              onChange={setPickedDose}
                              ariaLabel="Pilih Dosis"
                              className="flex-1 min-w-0"
                              buttonClassName="w-full h-9 text-xs font-semibold bg-white border border-slate-200 rounded-lg px-2"
                              options={doseOpts.map((d) => ({ value: d, label: d }))}
                            />
                          )}
                          <CustomSelect
                            value={effReg}
                            onChange={setPickedRegimen}
                            ariaLabel="Pilih Cara Pakai"
                            className="flex-1 min-w-0"
                            buttonClassName="w-full h-9 text-xs font-semibold bg-white border border-slate-200 rounded-lg px-2"
                            options={regOpts.map((r) => ({ value: r, label: r }))}
                          />
                          <button
                            type="button"
                            onClick={() => handlePickDosage(drug, combined)}
                            className="h-9 px-3 rounded-lg bg-primary text-white text-xs font-bold hover:bg-primary-deep transition-colors cursor-pointer shrink-0"
                          >
                            Pilih
                          </button>
                        </div>
                        {(drug.fornas === 'non' || drug.fornas === 'restriksi') && (
                          <p className={`text-xs leading-snug ${
                            drug.fornas === 'non' && jaminan === 'BPJS' ? 'text-amber-800 font-medium' : 'text-slate-500'
                          }`}>
                            {drug.fornas === 'non' && jaminan === 'BPJS'
                              ? 'Pasien BPJS: obat ini Non-Fornas (tetap bisa dipilih; pasien mungkin perlu biaya mandiri / alternatif Fornas).'
                              : drug.fornasNote || (drug.fornas === 'non' ? 'Non-Fornas BPJS' : 'Masuk Fornas bersyarat (ada restriksi indikasi)')}
                          </p>
                        )}
                      </div>
                    )
                  })()}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
