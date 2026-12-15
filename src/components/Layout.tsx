import { useRef, useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { LayoutDashboard, PenLine, BedDouble, Stethoscope, FolderOpen } from 'lucide-react'

const TABS = [
  { to: '/dasbor', label: 'Dasbor', Icon: LayoutDashboard },
  { to: '/brainstorm', label: 'Catat Pasien', Icon: PenLine },
  { to: '/rawatinap', label: 'Rawat Inap', Icon: BedDouble },
  { to: '/rawatjalan', label: 'Rawat Jalan', Icon: Stethoscope },
  { to: '/rekammedis', label: 'Riwayat Pasien', Icon: FolderOpen },
]

export default function Layout() {
  const location = useLocation()
  const navigate = useNavigate()

  const isDasbor = location.pathname === '/dasbor' || location.pathname === '/'
  const isBrainstorm = location.pathname === '/brainstorm'
  const isRawatInap = location.pathname === '/rawatinap'
  const isRawatJalan = location.pathname === '/rawatjalan' || location.pathname === '/poli'
  const isRekamMedis =
    location.pathname === '/rekammedis' ||
    location.pathname.startsWith('/rekammedis/') ||
    location.pathname === '/rekap' ||
    location.pathname.startsWith('/pasien/')
  const isMainTab = isDasbor || isBrainstorm || isRawatInap || isRawatJalan || isRekamMedis
  const activeIndex = isDasbor
    ? 0
    : isBrainstorm
    ? 1
    : isRawatInap
    ? 2
    : isRawatJalan
    ? 3
    : isRekamMedis
    ? 4
    : -1

  // Navigasi otomatis saat notifikasi status bar diklik
  useEffect(() => {
    const handleNavInbox = () => {
      localStorage.setItem('doctoid_auto_open_inbox', 'true')
      sessionStorage.setItem('doctoid_auto_open_inbox', 'true')
      if (location.pathname !== '/brainstorm') {
        navigate('/brainstorm')
      }
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('doctoid_open_wa_inbox'))
      }, 100)
    }

    const handleNavRoute = (e: any) => {
      const route = e.detail?.route
      if (route && location.pathname !== route) {
        navigate(route)
      }
    }

    const handleNavVisite = (e: any) => {
      const patientId = e.detail?.patientId
      if (patientId) {
        sessionStorage.setItem('doctoid_open_visite_patient_id', String(patientId))
        if (location.pathname !== '/rawatinap') {
          navigate('/rawatinap')
        }
        setTimeout(() => {
          window.dispatchEvent(new CustomEvent('doctoid_trigger_open_visite', { detail: e.detail }))
        }, 150)
      }
    }

    window.addEventListener('doctoid_nav_inbox', handleNavInbox)
    window.addEventListener('doctoid_nav_route', handleNavRoute as EventListener)
    window.addEventListener('doctoid_nav_visite', handleNavVisite as EventListener)

    return () => {
      window.removeEventListener('doctoid_nav_inbox', handleNavInbox)
      window.removeEventListener('doctoid_nav_route', handleNavRoute as EventListener)
      window.removeEventListener('doctoid_nav_visite', handleNavVisite as EventListener)
    }
  }, [navigate, location.pathname])

  const [keyboardOffset, setKeyboardOffset] = useState(0)
  const [isDockInputFocused, setIsDockInputFocused] = useState(false)

  // Penyesuaian viewport & auto-scroll saat keyboard HP muncul agar input tidak tertutup keyboard
  useEffect(() => {
    const isEditableElement = (el: EventTarget | null): el is HTMLElement => {
      if (!(el instanceof HTMLElement)) return false
      if (el.isContentEditable) return true
      const tag = el.tagName
      if (tag === 'TEXTAREA' || tag === 'SELECT') return true
      if (tag === 'INPUT') {
        const type = (el as HTMLInputElement).type?.toLowerCase()
        return !['button', 'submit', 'reset', 'checkbox', 'radio', 'file', 'hidden'].includes(type)
      }
      return false
    }

    const scrollFocusedFieldIntoView = () => {
      const active = document.activeElement
      if (!isEditableElement(active)) return
      if (active.closest('#bottom-dock-container')) return

      const vv = window.visualViewport
      const visibleHeight = vv ? vv.height : window.innerHeight
      const rect = active.getBoundingClientRect()
      const topSafe = 56
      const bottomSafe = visibleHeight - 28

      if (rect.bottom > bottomSafe || rect.top < topSafe) {
        active.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' })
      }
    }

    const updateViewportMetrics = () => {
      const vv = window.visualViewport
      if (!vv) return
      const diff = Math.round(window.innerHeight - (vv.height + vv.offsetTop))
      // Abaikan selisih kecil (< 120px) dari address bar browser
      const kbHeight = diff > 120 ? diff : 0
      setKeyboardOffset(kbHeight)
      if (kbHeight > 0) {
        scrollFocusedFieldIntoView()
      }
    }

    let t1: number | undefined
    let t2: number | undefined

    const handleFocusIn = (e: FocusEvent) => {
      const target = e.target
      if (!isEditableElement(target)) return
      const inDock = Boolean(target.closest('#bottom-dock-container'))
      setIsDockInputFocused(inDock)
      if (inDock) return

      window.clearTimeout(t1)
      window.clearTimeout(t2)
      t1 = window.setTimeout(scrollFocusedFieldIntoView, 120)
      t2 = window.setTimeout(scrollFocusedFieldIntoView, 350)
    }

    const handleFocusOut = () => {
      window.setTimeout(() => {
        const active = document.activeElement
        if (!isEditableElement(active)) {
          setIsDockInputFocused(false)
        } else {
          setIsDockInputFocused(Boolean(active.closest('#bottom-dock-container')))
        }
      }, 60)
    }

    document.addEventListener('focusin', handleFocusIn, true)
    document.addEventListener('focusout', handleFocusOut, true)
    window.visualViewport?.addEventListener('resize', updateViewportMetrics)
    window.visualViewport?.addEventListener('scroll', updateViewportMetrics)

    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
      document.removeEventListener('focusin', handleFocusIn, true)
      document.removeEventListener('focusout', handleFocusOut, true)
      window.visualViewport?.removeEventListener('resize', updateViewportMetrics)
      window.visualViewport?.removeEventListener('scroll', updateViewportMetrics)
    }
  }, [])

  // Gestur Swipe Horizontal antar Tab Utama
  const touchStartX = useRef<number | null>(null)
  const touchStartY = useRef<number | null>(null)

  const handlePointerDown = (e: React.PointerEvent) => {
    const target = e.target as HTMLElement
    if (
      target.closest('input, textarea, select, button, [role="button"], [data-no-swipe="true"]') ||
      target.closest('.cursor-grab') ||
      !isMainTab
    ) {
      touchStartX.current = null
      touchStartY.current = null
      return
    }

    touchStartX.current = e.clientX
    touchStartY.current = e.clientY
  }

  const handlePointerUp = (e: React.PointerEvent) => {
    if (touchStartX.current === null || touchStartY.current === null) return

    const deltaX = e.clientX - touchStartX.current
    const deltaY = e.clientY - touchStartY.current

    touchStartX.current = null
    touchStartY.current = null

    if (Math.abs(deltaX) > 55 && Math.abs(deltaX) > Math.abs(deltaY) * 1.5) {
      const currentIndex = TABS.findIndex((t) => t.to === location.pathname)
      if (currentIndex === -1) return

      if (deltaX < 0 && currentIndex < TABS.length - 1) {
        navigate(TABS[currentIndex + 1].to)
      } else if (deltaX > 0 && currentIndex > 0) {
        navigate(TABS[currentIndex - 1].to)
      }
    }
  }

  return (
    <div
      className="mx-auto flex min-h-dvh max-w-lg md:max-w-3xl lg:max-w-5xl flex-col touch-pan-y pt-safe"
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      {/* Konten Utama */}
      <div
        className={`flex-1 ${
          isBrainstorm
            ? 'pb-[calc(12rem+env(safe-area-inset-bottom,0px))]'
            : 'pb-[calc(7rem+env(safe-area-inset-bottom,0px))]'
        }`}
        style={
          keyboardOffset > 0
            ? { paddingBottom: `calc(${isBrainstorm ? '12rem' : '7rem'} + ${keyboardOffset}px)` }
            : undefined
        }
      >
        <div key={location.pathname} className="animate-in fade-in duration-100">
          <Outlet />
        </div>
      </div>

      {/* Floating Unified Dock Container */}
      <div
        id="bottom-dock-container"
        className={`fixed inset-x-2 bottom-[max(1rem,env(safe-area-inset-bottom,0px))] z-40 mx-auto max-w-sm sm:max-w-md pointer-events-none flex flex-col items-center transition-[opacity,transform] duration-150 ${
          keyboardOffset > 0 && !isDockInputFocused ? 'opacity-0 translate-y-6' : 'opacity-100 translate-y-0'
        }`}
        style={keyboardOffset > 0 && isDockInputFocused ? { bottom: `${keyboardOffset + 12}px` } : undefined}
      >
        {/* Slot Input AI di bagian atas (hanya saat di Brainstorm) */}
        <div id="bottom-dock-addon" className="w-full pointer-events-auto" />

        {/* Floating Blue Navigation Bar (Konsisten di Semua Tab) */}
        <nav
          aria-label="Navigasi Utama"
          className="w-full pointer-events-auto"
        >
          <div
            className={`bg-primary-deep text-white p-1.5 shadow-[0_8px_24px_rgba(15,23,42,0.14)] transition-colors duration-150 ${
              isBrainstorm
                ? 'rounded-b-3xl rounded-t-none border-b border-x border-slate-200/80'
                : 'rounded-3xl border border-white/15'
            }`}
          >
            <div className="relative flex h-12 items-center justify-around">
              {/* Sliding White Indicator Pill (GPU Accelerated 60-120fps) */}
              {activeIndex >= 0 && (
                <div
                  aria-hidden="true"
                  className="absolute inset-y-0 left-0 w-1/5 flex items-center justify-center pointer-events-none z-10 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  style={{
                    transform: `translate3d(${activeIndex * 100}%, 0, 0)`,
                  }}
                >
                  <div
                    className={`w-[54px] sm:w-[60px] h-9 rounded-2xl bg-white shadow-sm shadow-black/10 transition-opacity duration-200 ${
                      isBrainstorm ? 'opacity-0' : 'opacity-100'
                    }`}
                  />
                </div>
              )}

              {TABS.map(({ to, label, Icon }) => {
                const isActive =
                  to === '/dasbor'
                    ? isDasbor
                    : to === '/brainstorm'
                    ? isBrainstorm
                    : to === '/rawatinap'
                    ? isRawatInap
                    : to === '/rawatjalan'
                    ? isRawatJalan
                    : to === '/rekammedis'
                    ? isRekamMedis
                    : false

                const isBrainstormActive = isActive && isBrainstorm && to === '/brainstorm'

                return (
                  <NavLink
                    key={to}
                    to={to}
                    title={label}
                    aria-label={label}
                    className="relative flex h-12 flex-1 items-center justify-center select-none group focus:outline-none"
                  >
                    {isBrainstormActive && (
                      <span
                        aria-hidden="true"
                        className="absolute -top-3 inset-x-0 mx-auto w-[54px] sm:w-[60px] bottom-0 bg-white rounded-b-2xl pointer-events-none z-10"
                      >
                        {/* Lengkungan sudut kiri (inverted concave fillet) */}
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 14 14"
                          className="absolute right-full top-1.5 w-3.5 h-3.5 fill-white pointer-events-none -mr-[0.5px]"
                          aria-hidden="true"
                        >
                          <path d="M 0 0 L 14 0 L 14 14 A 14 14 0 0 0 0 0 Z" />
                        </svg>

                        {/* Lengkungan sudut kanan (inverted concave fillet) */}
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 14 14"
                          className="absolute left-full top-1.5 w-3.5 h-3.5 fill-white pointer-events-none -ml-[0.5px]"
                          aria-hidden="true"
                        >
                          <path d="M 14 0 L 0 0 L 0 14 A 14 14 0 0 1 14 0 Z" />
                        </svg>
                      </span>
                    )}

                    <div
                      className={`relative z-20 flex items-center justify-center transition-colors duration-200 w-[54px] sm:w-[60px] h-9 rounded-2xl ${
                        isActive
                          ? 'text-primary'
                          : 'text-white/70 group-hover:text-white group-hover:bg-white/10 group-active:bg-white/15'
                      }`}
                    >
                      <Icon size={21} strokeWidth={2.2} />
                    </div>
                  </NavLink>
                )
              })}
            </div>
          </div>
        </nav>
      </div>
    </div>
  )
}
