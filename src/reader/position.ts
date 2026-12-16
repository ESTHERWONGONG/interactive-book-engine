import type { Locator } from '../core/saves'

function topLine() {
  return (
    (document.querySelector<HTMLElement>('.readingBar')?.offsetHeight ?? 0) +
    (document.querySelector<HTMLElement>('.review')?.offsetHeight ?? 0) +
    8
  )
}

export function locate(): Locator | undefined {
  if (window.scrollY < 1) return
  const top = topLine()
  for (const block of document.querySelectorAll<HTMLElement>('.prose [data-anchor]')) {
    const r = block.getBoundingClientRect()
    if (r.bottom <= top || !r.height) continue
    if (r.top > top + 60) return
    return {
      block: block.dataset.anchor!,
      fraction: Math.max(0, (top - r.top) / r.height),
      gap: Math.max(0, r.top - top),
    }
  }
}

export function scrollToPoint(y: number, point?: Locator) {
  const block =
    point &&
    typeof point.block === 'string' &&
    document.querySelector<HTMLElement>('[data-anchor="' + CSS.escape(point.block) + '"]')
  if (block && point) {
    const box = block.getBoundingClientRect()
    const target = scrollY + box.top + point.fraction * box.height - point.gap - topLine()
    if (Number.isFinite(target)) y = target
  }
  window.scrollTo(0, Math.max(0, y))
}

// Keep the same part of a paragraph below the sticky toolbar when the column
// reflows. Plain pixel offsets still work for older snapshots and illustrations.
export function followPage(
  initial: number,
  locator: Locator | undefined,
  update: (y: number, point?: Locator) => void,
  flush: () => void,
) {
  let y = initial,
    point = locator
  let frame = 0,
    timer = 0
  const page = document.querySelector<HTMLElement>('.page')!
  const prose = page.querySelector<HTMLElement>('.prose')!
  const geometry = () => [prose.offsetWidth, prose.offsetHeight, topLine()].join(':')
  let layout = geometry()
  const images = Array.from(page.querySelectorAll<HTMLImageElement>('img')).filter(
    (img) => !img.complete,
  )
  const restore = () => scrollToPoint(y, point)
  let touched = false
  const interact = () => {
    touched = true
  }
  const loaded = () => {
    if (!touched) restore()
    schedule()
  }
  function sample() {
    const next = geometry()
    if (layout !== next) {
      layout = next
      restore()
    }
    if (touched || !images.some((img) => !img.complete) || window.scrollY >= y - 1) {
      y = Math.max(0, window.scrollY)
      point = locate()
    }
    update(y, point)
    clearTimeout(timer)
    timer = window.setTimeout(flush, 180)
  }
  function schedule() {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(sample)
  }
  function sync() {
    if (document.visibilityState === 'hidden') {
      sample()
      flush()
    }
  }
  function hide() {
    sample()
    flush()
  }
  restore()
  for (const img of images) {
    if (initial > 0) img.loading = 'eager'
    img.addEventListener('load', loaded)
    img.addEventListener('error', loaded)
  }
  const observer = new ResizeObserver(schedule)
  observer.observe(prose)
  for (const name of ['wheel', 'touchstart', 'keydown'])
    window.addEventListener(name, interact, { passive: true })
  window.addEventListener('scroll', schedule, { passive: true })
  window.addEventListener('resize', schedule)
  window.addEventListener('pagehide', hide)
  document.addEventListener('visibilitychange', sync)
  schedule()
  return () => {
    observer.disconnect()
    cancelAnimationFrame(frame)
    clearTimeout(timer)
    for (const img of images) {
      img.removeEventListener('load', loaded)
      img.removeEventListener('error', loaded)
    }
    for (const name of ['wheel', 'touchstart', 'keydown']) window.removeEventListener(name, interact)
    window.removeEventListener('scroll', schedule)
    window.removeEventListener('resize', schedule)
    window.removeEventListener('pagehide', hide)
    document.removeEventListener('visibilitychange', sync)
  }
}
