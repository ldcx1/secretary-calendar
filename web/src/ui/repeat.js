import { useEffect } from 'react'

// Run it again and again, as long as somebody can see the page.
export const useRepeat = (isOn, pause, run) => {
  useEffect(() => {
    if (!isOn) {
      return undefined
    }
    const timer = setInterval(() => {
      if (!document.hidden) {
        run()
      }
    }, pause)
    return () => clearInterval(timer)
  }, [isOn, pause])
}
