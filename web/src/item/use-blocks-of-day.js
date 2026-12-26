import { useEffect, useState } from 'react'
import { useApp } from '../app/context.js'
import { get } from '../door.js'
import { overlaps } from '../inside.js'
import { addDays, addMinutes } from '../time.js'
import { freeHours } from './free-hours.js'

export function useBlocksOfDay({ id, row, values, isSpecial, minutes }) {
  const { start, now } = useApp()
  const [range, setRange] = useState(null)
  const { day, time, list_id } = values

  useEffect(() => {
    if (!day || isSpecial) {
      return undefined
    }
    let isWanted = true
    get('/range', { from: day, to: addDays(day, 1) })
      .then(answer => {
        if (isWanted) {
          setRange(answer)
        }
      })
      .catch(() => isWanted && setRange(null)) // Without an answer no hour counts as free.
    return () => {
      isWanted = false
    }
  }, [day, isSpecial])

  const own = id && `item:${id}`
  const parent = row.parent_id && `item:${row.parent_id}`
  const free = freeHours({
    blocks: day && range?.blocks,
    day,
    minutes,
    settings: start.settings,
    now,
    list: (list_id === 'inbox' && row.parent_list) || list_id,
    ignoredOwners: [own, parent],
  })

  if (!day || !time || !range) {
    return { free, overlapping: [] }
  }
  const from = `${day}T${time}`
  const block = { owner: own, parent_id: row.parent_id, start: from, end: addMinutes(from, minutes) }
  return { free, overlapping: overlaps(range.blocks, block, other => other.owner === own) }
}
