import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo } from 'react-native'

/** Counts up to the first value it is given, once, then follows the value exactly. */
export function useCountUp(target: number | null, duration = 750) {
  const [shown, setShown] = useState(target ?? 0)
  const started = useRef(false)
  useEffect(() => {
    if (target === null) return
    if (started.current) { setShown(target); return }
    started.current = true
    let frame = 0, cancelled = false
    void AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((reduce) => {
      if (cancelled) return
      if (reduce) { setShown(target); return }
      const begin = performance.now()
      const step = (now: number) => {
        const t = Math.min(1, (now - begin) / duration)
        setShown(target * (1 - Math.pow(1 - t, 3)))
        if (t < 1) frame = requestAnimationFrame(step)
      }
      frame = requestAnimationFrame(step)
    })
    return () => { cancelled = true; cancelAnimationFrame(frame) }
  }, [target, duration])
  return shown
}
