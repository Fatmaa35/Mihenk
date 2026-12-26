import { useEffect, useState } from 'react'
import { AccessibilityInfo } from 'react-native'

/** Kişi telefonunda animasyonları kapattıysa geçişler de kapanır. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduced).catch(() => {})
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced)
    return () => listener.remove()
  }, [])
  return reduced
}
