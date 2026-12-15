import { Capacitor } from '@capacitor/core'
import { StatusBar, Style } from '@capacitor/status-bar'

export type AppTheme = 'light' | 'dark'

const THEME_STORAGE_KEY = 'doctoid_theme'

export function getStoredTheme(): AppTheme {
  if (typeof window === 'undefined') return 'light'
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY)
    if (saved === 'dark' || saved === 'light') return saved
  } catch {}
  return 'light'
}

export function applyTheme(theme: AppTheme, persist = true): void {
  if (typeof document !== 'undefined') {
    const isDark = theme === 'dark'
    document.documentElement.classList.toggle('dark', isDark)
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light'
  }
  if (persist && typeof window !== 'undefined') {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme)
    } catch {}
  }
  if (Capacitor.isNativePlatform()) {
    StatusBar.setStyle({ style: theme === 'dark' ? Style.Dark : Style.Light }).catch(() => {})
  }
}

export function initTheme(): AppTheme {
  const theme = getStoredTheme()
  applyTheme(theme, false)
  return theme
}
