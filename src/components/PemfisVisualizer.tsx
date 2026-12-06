import React, { useEffect, useRef, useState } from 'react'
import { AlignLeft, PersonStanding } from 'lucide-react'
import {
  type PemfisState,
  generatePemfisText,
  parsePemfisFromText,
} from '../utils/pemfisParser'
import { ClinicalAnatomyMap } from './ClinicalAnatomyMap'

interface PemfisVisualizerProps {
  value: string
  onChange: (newValue: string) => void
  label?: string
  placeholder?: string
  rows?: number
  className?: string
  highlightClass?: string
  headerRight?: React.ReactNode
  gender?: 'L' | 'P'
  readOnly?: boolean
}

export const PemfisVisualizer: React.FC<PemfisVisualizerProps> = ({
  value,
  onChange,
  label = 'O - Pemeriksaan Fisik',
  placeholder = 'TTV, status generalis, status neurologis...',
  rows = 6,
  className = '',
  highlightClass = '',
  headerRight,
  gender = 'L',
  readOnly = false,
}) => {
  const [mode, setMode] = useState<'text' | 'visual'>('visual')
  const [state, setState] = useState<PemfisState>(() => parsePemfisFromText(value))
  const lastEmittedRef = useRef<string | null>(null)

  useEffect(() => {
    if (lastEmittedRef.current === value) {
      lastEmittedRef.current = null
      return
    }
    setState(parsePemfisFromText(value))
  }, [value])

  const handleSwitchToVisual = () => {
    setState(parsePemfisFromText(value))
    setMode('visual')
  }

  const updateState = (updater: (prev: PemfisState) => PemfisState) => {
    const next = updater(state)
    const generated = generatePemfisText(next)
    lastEmittedRef.current = generated
    setState(next)
    onChange(generated)
  }

  return (
    <div className="w-full flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 mb-1">
        <label className="font-bold text-xs text-slate-800 truncate">
          {label}
        </label>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center p-0.5 bg-slate-100 rounded-xl border border-slate-200/70">
            <button
              type="button"
              onClick={handleSwitchToVisual}
              title="Mode Visual Anatomi"
              aria-label="Mode Visual Anatomi"
              className={`size-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                mode === 'visual'
                  ? 'bg-primary text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <PersonStanding size={16} />
            </button>
            <button
              type="button"
              onClick={() => setMode('text')}
              title="Mode Teks Narasi"
              aria-label="Mode Teks Narasi"
              className={`size-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                mode === 'text'
                  ? 'bg-white text-primary shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <AlignLeft size={15} />
            </button>
          </div>

          {headerRight}
        </div>
      </div>

      {mode === 'text' &&
        (readOnly ? (
          <p className={`body-md text-xs leading-relaxed whitespace-pre-wrap ${className}`}>
            {value}
          </p>
        ) : (
          <textarea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            rows={rows}
            className={`w-full rounded-xl border border-slate-200 bg-slate-50/40 p-2.5 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-primary focus:ring-1 focus:ring-primary/20 outline-none resize-none transition-colors ${highlightClass} ${className}`}
          />
        ))}

      {mode === 'visual' && (
        <ClinicalAnatomyMap
          state={state}
          gender={gender}
          editable={!readOnly}
          onUpdateState={readOnly ? undefined : updateState}
        />
      )}
    </div>
  )
}
