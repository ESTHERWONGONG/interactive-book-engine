import { useEffect, useState } from 'react'
export default function Offline() {
  const [pending, setPending] = useState<ServiceWorker>()
  useEffect(() => {
    if (import.meta.env.LOCAL_READER || !import.meta.env.PROD || !('serviceWorker' in navigator)) return
    let active = true
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        if (!active) return
        if (reg.waiting && navigator.serviceWorker.controller) setPending(reg.waiting)
        reg.addEventListener('updatefound', () => {
          const sw = reg.installing
          sw?.addEventListener('statechange', () => {
            if (sw.state === 'installed' && navigator.serviceWorker.controller && active) setPending(sw)
          })
        })
      })
      .catch((e) => console.warn('离线缓存不可用', e))
    return () => {
      active = false
    }
  }, [])
  if (!pending) return null
  return (
    <div className="toast">
      新版本已就绪{' '}
      <button
        onClick={() => {
          navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {
            once: true,
          })
          pending.postMessage('apply')
        }}
      >
        更新
      </button>{' '}
      <button onClick={() => setPending(undefined)}>稍后</button>
    </div>
  )
}
