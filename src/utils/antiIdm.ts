/**
 * DOM Mutation Guard & IPC Shield untuk membersihkan overlay ekstensi grabber pihak ketiga (IDM, dll.)
 * sesuai standar E:\CODING\docs\standards\proteksi-media.md (Bab 12 & 13).
 */
const IDM_ATTR_RE =
  /(?:^|[_-\s])idm(?:[_-\s]|$)|__idm|idm[-_]|idm_floating|idm-panel|idm_panel|idm-extension|idm_button|idm_container|ngpampappnmepgilojfohadhhmbhlaek|download-panel/i
const IDM_TEXT_RE =
  /download\s+(?:video|audio)\s+from\s+this\s+page|download\s+this\s+(?:video|audio)|with\s+idm|\(\d+\s*ts\s*files\)/i
const EXT_SRC_RE = /^(?:chrome-extension|moz-extension|extension):\/\/|application\/x-idm/i

const HTML_SAFE_TAGS = new Set([
  'HEAD',
  'BODY',
  'SCRIPT',
  'STYLE',
  'LINK',
  'META',
  'NOSCRIPT',
  'GRAMMARLY-DESKTOP-INTEGRATION',
])

const BODY_SAFE_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'LINK',
  'META',
  'NOSCRIPT',
  'VITE-ERROR-OVERLAY',
  'GRAMMARLY-DESKTOP-INTEGRATION',
])

function isSafeBodyChild(el: Element): boolean {
  if (el.id === 'root') return true
  if (el.getAttribute('data-doctoid-portal') === 'true') return true
  const tag = (el.tagName || '').toUpperCase()
  if (BODY_SAFE_TAGS.has(tag)) return true

  const id = el.id || ''
  if (id.startsWith('Dnd') || el.hasAttribute('aria-live') || el.getAttribute('role') === 'status') {
    return true
  }

  const cls = typeof el.className === 'string' ? el.className : el.getAttribute('class') || ''
  if (/(?:firebase|grecaptcha|goog-|skiptranslate)/i.test(`${id} ${cls}`)) {
    return true
  }

  const src = el.getAttribute('src') || ''
  if (/^https:\/\/(?:[^/]+\.)?(?:google\.com|gstatic\.com|googleapis\.com|firebaseapp\.com)\//i.test(src)) {
    return true
  }

  if (el.querySelector?.('iframe[src*="google.com"], iframe[src*="gstatic.com"], iframe[src*="firebase"]')) {
    return true
  }

  return false
}

function stripIdmAttrs(el: Element): void {
  if (el.hasAttribute('__idm_id__')) el.removeAttribute('__idm_id__')
  if (el.hasAttribute('__idm_frm__')) el.removeAttribute('__idm_frm__')
  if (el.hasAttribute('data-idm')) el.removeAttribute('data-idm')
}

function isParasiteElement(el: Element, appRoot: HTMLElement | null): boolean {
  const tag = (el.tagName || '').toUpperCase()

  if (el.parentElement === document.documentElement && !HTML_SAFE_TAGS.has(tag)) {
    return true
  }

  const id = el.id || ''
  const cls = typeof el.className === 'string' ? el.className : el.getAttribute('class') || ''
  const title = el.getAttribute('title') || ''
  const ariaLabel = el.getAttribute('aria-label') || ''
  const alt = el.getAttribute('alt') || ''
  const src = el.getAttribute('src') || ''
  const type = el.getAttribute('type') || ''
  const styleAttr = el.getAttribute('style') || ''

  if (
    IDM_ATTR_RE.test(id) ||
    IDM_ATTR_RE.test(cls) ||
    IDM_ATTR_RE.test(title) ||
    IDM_TEXT_RE.test(title) ||
    IDM_TEXT_RE.test(ariaLabel) ||
    IDM_TEXT_RE.test(alt) ||
    IDM_ATTR_RE.test(styleAttr) ||
    EXT_SRC_RE.test(src) ||
    EXT_SRC_RE.test(type)
  ) {
    return true
  }

  if (appRoot && (el === appRoot || appRoot.contains(el))) {
    // Tetap bersihkan host IDM jika disisipkan ke dalam pohon React
    const shadow = (el as HTMLElement).shadowRoot
    if (shadow) {
      const shadowText = shadow.textContent || ''
      const shadowHtml = shadow.innerHTML || ''
      if (IDM_TEXT_RE.test(shadowText) || IDM_ATTR_RE.test(shadowHtml)) {
        return true
      }
    }
    return false
  }

  if (el.closest?.('[data-doctoid-portal="true"]')) return false

  const shadow = (el as HTMLElement).shadowRoot
  if (shadow) {
    const shadowText = shadow.textContent || ''
    const shadowHtml = shadow.innerHTML || ''
    if (IDM_TEXT_RE.test(shadowText) || IDM_ATTR_RE.test(shadowHtml) || IDM_TEXT_RE.test(shadowHtml)) {
      return true
    }
  }

  if (el.parentElement === document.body && !isSafeBodyChild(el) && el instanceof HTMLElement) {
    const text = (el.textContent || '').trim()
    if (text.length > 0 && text.length <= 240 && IDM_TEXT_RE.test(text)) {
      return true
    }

    // Host kosong (0 childNodes di light DOM) merupakan pola utama closed Shadow DOM ekstensi
    if (
      el.childNodes.length === 0 &&
      text.length === 0 &&
      (tag === 'DIV' || tag === 'SPAN' || tag === 'SECTION' || tag === 'ASIDE' || tag.includes('-'))
    ) {
      return true
    }

    if (styleAttr.includes('214748') || el.matches?.(':popover-open') || el.hasAttribute('popover')) {
      return true
    }

    const cs = window.getComputedStyle(el)
    const zVal = Math.max(Number(el.style?.zIndex || 0) || 0, Number.parseInt(cs.zIndex || '0', 10) || 0)
    const isOverlayPos =
      cs.position === 'fixed' ||
      cs.position === 'absolute' ||
      el.style?.position === 'fixed' ||
      el.style?.position === 'absolute'
    if (isOverlayPos && zVal >= 100000) {
      return true
    }
  }

  return false
}

function purgeParasites(root: Node, appRoot: HTMLElement | null): void {
  if (!(root instanceof Element)) return

  if (isParasiteElement(root, appRoot)) {
    try {
      root.remove()
    } catch {
      if (root instanceof HTMLElement) root.style.setProperty('display', 'none', 'important')
    }
    return
  }

  stripIdmAttrs(root)

  root
    .querySelectorAll(
      '[id*="idm" i], [class*="idm" i], [id*="__idm_" i], [class*="__idm_" i], [data-idm], [__idm_id__], [__idm_frm__], [title*="Download video" i], [title*="Download this" i], [aria-label*="Download video" i], iframe[src^="chrome-extension://"], iframe[src*="ngpampappnmepgilojfohadhhmbhlaek"], embed[type*="application/x-idm" i], div[style*="download-panel"]'
    )
    .forEach((child) => {
      if (!isSafeBodyChild(child)) {
        try {
          child.remove()
        } catch {
          if (child instanceof HTMLElement) child.style.setProperty('display', 'none', 'important')
        }
      }
    })

  root.querySelectorAll('[__idm_id__], [__idm_frm__], [data-idm]').forEach(stripIdmAttrs)
}

export function initAntiIdmGuard(): () => void {
  if (typeof window === 'undefined' || typeof MutationObserver === 'undefined' || !document.documentElement) {
    return () => {}
  }

  try {
    ;(window as Window & { __dtStopEarlyIdmObserver?: () => void }).__dtStopEarlyIdmObserver?.()
  } catch {}

  const blockIdmMessage = (e: MessageEvent) => {
    if (typeof e.origin === 'string' && e.origin.includes('ngpampappnmepgilojfohadhhmbhlaek')) {
      e.stopImmediatePropagation()
      return
    }
    if (Array.isArray(e.data)) {
      const code = e.data[0]
      if (typeof code === 'number' && code >= 1229212928 && code <= 1229213183) {
        e.stopImmediatePropagation()
      }
    }
  }
  window.addEventListener('message', blockIdmMessage, true)

  const getAppRoot = () => document.getElementById('root')
  const timers = new Set<ReturnType<typeof setTimeout>>()

  const sweepTopLevel = () => {
    const appRoot = getAppRoot()
    for (const parent of [document.documentElement, document.body]) {
      if (!parent) continue
      const children = Array.from(parent.children)
      for (let i = children.length - 1; i >= 0; i--) {
        purgeParasites(children[i], appRoot)
      }
    }
  }

  const scheduleFollowupSweep = (node: Node) => {
    const appRoot = getAppRoot()
    if (!(node instanceof Element) || (appRoot && appRoot.contains(node))) return
    for (const delay of [50, 250, 800, 2000]) {
      const t = setTimeout(() => {
        timers.delete(t)
        if (node.isConnected) purgeParasites(node, getAppRoot())
      }, delay)
      timers.add(t)
    }
  }

  sweepTopLevel()

  const observer = new MutationObserver((mutations) => {
    const appRoot = getAppRoot()
    for (const m of mutations) {
      if (m.type === 'childList') {
        m.addedNodes.forEach((added) => {
          purgeParasites(added, appRoot)
          scheduleFollowupSweep(added)
        })
      } else if (m.type === 'attributes' && m.target instanceof Element) {
        stripIdmAttrs(m.target)
        purgeParasites(m.target, appRoot)
      }
    }
  })

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['__idm_id__', '__idm_frm__', 'data-idm', 'id', 'class', 'style', 'title', 'aria-label', 'src', 'type', 'popover'],
  })

  let lastSweepTs = 0
  let sweepQueued = false
  const scheduleInteractiveSweep = () => {
    const now = performance.now()
    if (sweepQueued || now - lastSweepTs < 200) return
    sweepQueued = true
    requestAnimationFrame(() => {
      sweepQueued = false
      lastSweepTs = performance.now()
      sweepTopLevel()
    })
  }

  const handleVisibility = () => {
    if (!document.hidden) sweepTopLevel()
  }

  window.addEventListener('pointerover', scheduleInteractiveSweep, { passive: true, capture: true })
  window.addEventListener('focus', sweepTopLevel, { passive: true })
  document.addEventListener('visibilitychange', handleVisibility)

  return () => {
    window.removeEventListener('message', blockIdmMessage, true)
    window.removeEventListener('pointerover', scheduleInteractiveSweep, { capture: true })
    window.removeEventListener('focus', sweepTopLevel)
    document.removeEventListener('visibilitychange', handleVisibility)
    observer.disconnect()
    timers.forEach((t) => clearTimeout(t))
    timers.clear()
  }
}
