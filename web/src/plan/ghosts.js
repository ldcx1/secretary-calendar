import { addDays, addMinutes } from '../time.js'

const DAY_LENGTH = 10
const SHORT = 30 // minutes

const kindOf = line => (line.owner?.startsWith('habit') ? 'habit' : line.item?.kind || 'task')

const oldBlockOf = (line, blocks = []) => {
  const isSameDay = block => (block.key || null) === (line.key || null)
  return line.do === 'place'
    ? blocks.find(block => block.owner === line.owner && isSameDay(block) && block.start)
    : null
}

const ghostOf = (line, moved, blocks) => {
  const planned = { start: line.start, end: line.end || addMinutes(line.start, line.item?.minutes || SHORT) }
  const { start, end } = moved || planned
  return {
    id: `g:${line.id}`,
    line: line.id,
    title: line.title,
    color: line.color,
    kind: kindOf(line),
    special: line.item?.special && { ...line.item.special, years: null },
    start,
    end,
    frame: line.frame,
    parent_id: line.parent_id,
    parent: line.parent,
    all_day: start.length === DAY_LENGTH,
    state: 'open',
    old: oldBlockOf(line, blocks)?.id || null,
    sign: line.do === 'add' ? '+ ' : '',
  }
}

const ghostOfStay = line => ({
  id: `g:${line.id}`,
  title: line.title,
  color: line.color,
  first: line.start,
  last: addDays(line.end, -1),
  all_day: true,
  isStay: true,
  isRemoved: !!line.remove,
  stay: line.stored?.week ? line.stored : null,
})

export const ghostsOf = (proposal, moved, refused, data) => {
  const standsInTheGrid = line => line.start && ['place', 'add', 'stay'].includes(line.do)
  const waits = line => line.state === 'open' && !refused.includes(line.id)
  return (proposal?.lines || [])
    .filter(line => waits(line) && standsInTheGrid(line))
    .map(line => (line.do === 'stay' ? ghostOfStay(line) : ghostOf(line, moved[line.id], data?.blocks)))
}
