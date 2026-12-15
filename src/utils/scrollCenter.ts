/**
 * Menggulir kontainer horizontal secara halus agar item yang diklik berada di tengah kontainer
 * (terjepit alami di ujung kiri/kanan tanpa memicu scroll vertikal halaman).
 */
export function centerScrollItem(
  container: HTMLElement | null | undefined,
  item: HTMLElement | null | undefined
): void {
  if (!container || !item) return
  const cRect = container.getBoundingClientRect()
  const iRect = item.getBoundingClientRect()
  const targetLeft =
    container.scrollLeft + (iRect.left - cRect.left) - (cRect.width / 2 - iRect.width / 2)
  const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth)
  const clampedLeft = Math.max(0, Math.min(maxScroll, targetLeft))
  container.scrollTo({ left: clampedLeft, behavior: 'smooth' })
}
