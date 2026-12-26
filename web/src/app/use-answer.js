import { useEffect, useState } from 'react'
import { useApp } from './context.js'

// What the server answers to `ask`. It asks again when `question` changes or when the calendar has loaded again.
// On a slow line an old answer can come after a newer one: it does not count.
export const useAnswer = (ask, question = '', pause = 0) => {
  const { sayNotLoaded, tick } = useApp()
  const [answer, setAnswer] = useState(null)
  useEffect(() => {
    let isWanted = true
    const load = async () => {
      try {
        const found = await ask()
        if (isWanted) {
          setAnswer(found)
        }
      } catch (error) {
        if (isWanted) {
          sayNotLoaded(error)
        }
      }
    }
    const timer = setTimeout(load, pause)
    return () => {
      isWanted = false
      clearTimeout(timer)
    }
  }, [question, tick])
  return answer
}
