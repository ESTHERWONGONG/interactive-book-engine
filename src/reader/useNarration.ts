import { useEffect, useRef, useState } from 'react'
export function useNarration(page: string | undefined, language: string, rate: number) {
  const [status, set] = useState('朗读')
  const current = useRef(0)
  function stop() {
    set('朗读')
    current.current++
    speechSynthesis.cancel()
    document.querySelector('.speaking')?.classList.remove('speaking')
  }
  useEffect(
    () => () => {
      if (page && 'speechSynthesis' in window) stop()
    },
    [page],
  )
  if (!page || !('speechSynthesis' in window)) return undefined
  function toggle() {
    if (status === '暂停') {
      speechSynthesis.pause()
      set('继续朗读')
      return
    }
    if (status === '继续朗读') {
      speechSynthesis.resume()
      set('暂停')
      return
    }
    const list = [...document.querySelectorAll<HTMLElement>('.prose [data-anchor]')]
    const run = ++current.current
    function next(i: number) {
      if (current.current !== run) return
      document.querySelector('.speaking')?.classList.remove('speaking')
      const p = list[i]
      if (!p) {
        set('朗读')
        return
      }
      const line = new SpeechSynthesisUtterance(p.innerText)
      line.lang = language
      line.rate = rate
      line.onend = () => next(i + 1)
      line.onerror = () => {
        if (run === current.current) {
          set('朗读')
          p.classList.remove('speaking')
        }
      }
      p.classList.add('speaking')
      p.scrollIntoView({ block: 'center' })
      speechSynthesis.speak(line)
    }
    set('暂停')
    next(0)
  }
  return { status, toggle, stop }
}
