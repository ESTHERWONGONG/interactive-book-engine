import { useEffect, useRef, useState } from 'react'

type Track = { source: AudioBufferSourceNode; gain: GainNode }
function retire(track: Track | undefined) {
  if (!track) return
  const t = track.gain.context.currentTime
  track.gain.gain.cancelScheduledValues(t)
  track.gain.gain.setTargetAtTime(0, t, 0.11)
  track.source.stop(t + 0.7)
}

// Only a user gesture can create the context. Re-rendering a paragraph never
// restarts its loop. A late decoder cannot resurrect the previous scene.
export function useAmbience(url: string | undefined, volume: number, duck: boolean) {
  const [ctx, setContext] = useState<AudioContext>()
  const [error, setError] = useState(false)
  const output = useRef<GainNode | undefined>(undefined)
  const track = useRef<Track | undefined>(undefined)
  const [playing, setPlaying] = useState('')
  function toggle() {
    if (ctx) {
      setContext(undefined)
      setPlaying('')
      return
    }
    try {
      const current = new AudioContext()
      const master = current.createGain()
      master.gain.value = 0
      master.connect(current.destination)
      output.current = master
      setError(false)
      setContext(current)
      void current.resume().catch(() => {
        if (current.state !== 'closed') setError(true)
      })
    } catch {
      setError(true)
    }
  }
  useEffect(() => {
    if (!ctx) return
    function visibility() {
      if (document.hidden) void ctx?.suspend()
      else void ctx?.resume()
    }
    document.addEventListener('visibilitychange', visibility)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      track.current = undefined
      void ctx.close()
    }
  }, [ctx])
  useEffect(() => {
    if (!ctx || !output.current) return
    const master = output.current
    master.gain.setTargetAtTime(
      Math.max(0, Math.min(1, volume / 100)) * (duck ? 0.18 : 1),
      ctx.currentTime,
      0.075,
    )
  }, [volume, duck, ctx])
  useEffect(() => {
    if (!ctx || !output.current) return
    const controller = new AbortController()
    const master = output.current
    retire(track.current)
    track.current = undefined
    if (!url) {
      // A review can return to the same URL after its previous loop has stopped.
      const { signal } = controller
      queueMicrotask(() => {
        if (!signal.aborted) setPlaying('')
      })
      return () => controller.abort()
    }
    const { signal } = controller
    fetch(url, { signal })
      .then(async (res) => {
        if (!res.ok) throw Error('audio')
        const buffer = await ctx.decodeAudioData(await res.arrayBuffer())
        if (signal.aborted) return
        const gain = ctx.createGain(),
          source = ctx.createBufferSource()
        source.buffer = buffer
        source.loop = true
        source.connect(gain).connect(master)
        gain.gain.value = 0
        gain.gain.setTargetAtTime(1, ctx.currentTime, 0.18)
        source.start()
        track.current = { source, gain }
        setPlaying(url)
        setError(false)
      })
      .catch(() => {
        if (!signal.aborted) setError(true)
      })
    return () => controller.abort()
  }, [url, ctx])
  return { enabled: !!ctx, ready: !!url && playing === url, error, toggle }
}
