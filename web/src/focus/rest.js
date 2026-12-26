import { useEffect, useState } from 'react'
import { door } from '../door.js'

const MINUTE = 60_000 // milliseconds

// Several open pages see the end of a round, but this device counts it once. Gives false when it is counted already.
export const keepRest = (focus, endedAt, settings) => {
  if (door.storage.get('rest')?.id === focus.id) {
    return false
  }
  const rounds = (door.storage.get('rounds') || 0) + 1
  const isLong = rounds % settings.every === 0
  const { id, owner, key, title, round } = focus
  door.storage.set('rounds', rounds)
  door.storage.set('rest', {
    id,
    until: endedAt + (isLong ? settings.long : settings.rest) * MINUTE,
    owner,
    key,
    title,
    round,
  })
  return true
}

export const isResting = () => door.storage.get('rest')?.until > Date.now()

export const endRest = () => door.storage.set('rest', null)

export const useRest = isRunning => {
  const rest = door.storage.get('rest')
  const secondsLeft = !isRunning && isResting() ? Math.ceil((rest.until - Date.now()) / 1000) : 0
  const [, drawAgain] = useState(0)
  useEffect(() => {
    if (!secondsLeft) {
      return undefined
    }
    const timer = setInterval(() => drawAgain(count => count + 1), 1000)
    return () => clearInterval(timer)
  }, [!!secondsLeft])
  return { rest, secondsLeft }
}
