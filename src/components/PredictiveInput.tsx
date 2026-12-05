import { useState, useRef, useEffect, useId } from 'react'
import {
  searchStandardDrugs,
  searchStandardProcedures,
  searchStandardDiagnoses,
  searchStandardComplaints,
  ensureFullIcd10Loaded,
  ensureFullIcd9Loaded,
  extractRoutePrefix,
  type StandardDrug,
  type StandardProcedure,
  type StandardDiagnosis,
  type StandardComplaint,
} from '../utils/clinicalDictionary'
import { Check, ChevronRight } from 'lucide-react'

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
  className?: string
  inputClassName?: string
  autoFocus?: boolean
  required?: boolean
  id?: string
  name?: string
  disabled?: boolean
}

export default function PredictiveInput({
  type,
  value,
  onChange,
  onSelect,
  onCustomSubmit,
  placeholder,
  procedureCategory,
  className = '',
  inputClassName = '',
  autoFocus = false,
  required = false,
  id,
  name,
  disabled = false,
}: PredictiveInputProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [selectedIndex, setSelectedIndex] = useState<number>(-1)
  const [activeDrugForDosage, setActiveDrugForDosage] = useState<StandardDrug | null>(null)
  const [, setFullDictTick] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const generatedId = useId()
  const inputId = id || generatedId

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

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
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
        <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-72 overflow-y-auto rounded-2xl border border-slate-200/90 bg-white p-1.5 shadow-xl backdrop-blur-md animate-in fade-in duration-100 divide-y divide-slate-100">
          {type !== 'complaint' && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-500">
              <span>
                {type === 'drug' ? 'Rekomendasi Fornas' : 'Rekomendasi'}
              </span>
            </div>
          )}

          <div className="py-1 space-y-0.5">
            {suggestions.map((item, idx) => {
              const isSelected = idx === selectedIndex
              const isDrug = type === 'drug'
              const drug = item as StandardDrug
              const proc = item as StandardProcedure
              const diag = item as StandardDiagnosis

              return (
                <div key={idx} className="rounded-xl overflow-hidden transition-colors">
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

                  {/* Expanded Common Dosages for Drug */}
                  {isDrug && activeDrugForDosage?.name === drug.name && (
                    <div className="bg-slate-50 rounded-xl p-2 my-1 border border-slate-200 space-y-1">
                      <p className="text-xs font-semibold text-slate-600 mb-1">
                        Pilih Dosis Lazim {drug.name}:
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {drug.commonDosages.map((dos, dIdx) => (
                          <button
                            key={dIdx}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              handlePickDosage(drug, dos)
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-primary hover:text-white border border-slate-200 text-ink text-xs font-medium transition-colors cursor-pointer"
                          >
                            <Check size={12} className="text-primary group-hover:text-white" />
                            <span>{dos}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
