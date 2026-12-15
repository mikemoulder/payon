import { useEffect, useState } from 'react'

/** The time, for code that runs in event handlers and loops rather than during render. */
export const clockTime = () => Date.now()

/** The current time, ticking every `every` milliseconds, for countdowns. */
export function useNow(every = 1000) {
  const [now, setNow] = useState(clockTime)
  useEffect(() => { const timer = setInterval(() => setNow(clockTime()), every); return () => clearInterval(timer) }, [every])
  return now
}
