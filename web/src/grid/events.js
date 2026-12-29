import { isAtSameTime, nest } from '../inside.js'
import { countOf } from '../special/words.js'
import { addDays, timeText } from '../time.js'
import { barsOfGhosts, placeBars } from './place-bars.js'

const NO_HOSTS = { hosts: [], idsInside: new Set(), idsInsideTheirTask: new Set(), idsOnFullHosts: new Set() }
const RANK = { layer: 0, event: 1 }
const RANK_OF_THE_REST = 2
const RANK_OF_A_GHOST = 3

// Special days stand first on their day.
const orderOf = (block, today) => (block.special ? { front: 0, count: countOf(block, today) } : { front: 1 })

const makeLayout = ({ data, ghosts, lines, hasHours }) => {
  const leaving = new Set(ghosts.filter(ghost => ghost.old).map(ghost => ghost.old))
  const nested = hasHours ? nest([...data.blocks, ...ghosts], leaving) : NO_HOSTS
  const slimLines = hasHours ? lines.filter(line => line.slim) : []
  return {
    ...nested,
    leaving,
    hostIds: new Set(nested.hosts.map(host => host.block.id)),
    besideClass: block => (!block.all_day && slimLines.some(line => isAtSameTime(line, block)) ? 'beside' : ''),
  }
}

const withinClass = (block, { idsOnFullHosts, idsInside }) => {
  if (idsOnFullHosts.has(block.id)) {
    return 'within deep'
  }
  return idsInside.has(block.id) ? 'within' : ''
}
const positionOf = (block, layout) => ({
  lies: `${withinClass(block, layout)} ${block.start ? layout.besideClass(block) : ''}`,
  showsParent: !layout.idsInsideTheirTask.has(block.id),
})

const hostClass = (host, { besideClass, leaving }, picked) => {
  const { block } = host
  return [
    'fr',
    `k-${block.kind}`,
    `c-${block.color || 'gray'}`,
    `s-${block.state}`,
    host.side,
    besideClass(host),
    block.line ? 'ghost' : '',
    leaving.has(block.id) ? 'old' : '',
    picked.has(block.id) ? 'chosen' : '',
    host.start === block.start ? '' : 'goes-on',
    host.end === block.end ? '' : 'goes-over',
  ].join(' ')
}
const hostEvents = (layout, picked) =>
  layout.hosts.map(host => ({
    id: `h:${host.block.id}:${host.start}`,
    start: host.start,
    end: host.end,
    display: 'background',
    extendedProps: {
      cls: hostClass(host, layout, picked),
      host,
      ghost: !!host.block.line,
      line: host.block.line,
      sign: host.block.sign,
    },
  }))

const blockEvent = (block, isEditable, extendedProps) => ({
  id: block.id,
  title: block.title,
  start: block.start,
  end: block.end,
  allDay: block.all_day,
  editable: isEditable,
  extendedProps: { block, ...extendedProps },
})
const blockEvents = (blocks, layout, today) =>
  blocks
    .filter(block => block.start && !layout.hostIds.has(block.id))
    .map(block =>
      blockEvent(block, block.kind !== 'layer' && !block.special, {
        ...orderOf(block, today),
        ...positionOf(block, layout),
        old: layout.leaving.has(block.id),
        rank: RANK[block.kind] ?? RANK_OF_THE_REST,
      }),
    )
const ghostEvents = (ghosts, layout, today) =>
  ghosts
    .filter(ghost => !layout.hostIds.has(ghost.id))
    .map(ghost =>
      blockEvent(ghost, !ghost.special, {
        ...orderOf(ghost, today),
        ...positionOf(ghost, layout),
        ghost: true,
        line: ghost.line,
        sign: ghost.sign,
        rank: RANK_OF_A_GHOST,
      }),
    )

const background = (id, { start, end }, extendedProps) => ({ id, start, end, display: 'background', extendedProps })

const placeEvents = (infoByDay, places, hasBands) =>
  Object.entries(infoByDay).flatMap(([day, { parts }]) =>
    parts.flatMap(([time, id], index) => {
      const place = places[id]
      if (!place?.color && !hasBands) {
        return []
      }
      const before = parts[index - 1]
      const after = parts[index + 1]
      const end = after ? `${day}T${after[0]}` : `${addDays(day, 1)}T00:00`
      const beforeClass = before ? `next d-${places[before[1]]?.color || 'none'}` : ''
      return background(
        `p:${day}:${index}`,
        { start: `${day}T${time}`, end },
        {
          cls: `pl c-${place?.color || 'none'} ${beforeClass} ${after ? '' : 'end'}`,
          placeName: before && !hasBands ? `from ${timeText(time)} ${place.name}` : null,
          band: hasBands ? { day, index, parts } : null,
        },
      )
    }),
  )

const agentEvents = lines =>
  lines.map(line =>
    background(line.id, line, {
      cls: `rn ${line.slim ? 'slim' : ''} ${line.plan ? 'plan' : ''} ${line.live ? 'live' : ''}`,
      agents: line,
    }),
  )

const focusEvents = rounds =>
  rounds
    .filter(round => round.end > round.start)
    .map(round => background(`f:${round.id}`, round, { cls: `fo c-${round.color}`, focus: round }))

// A small page has no room for the bars of the places and for the tasks. Those with an hour do not stand in the way.
const withRoomForBars = ({ data, ghosts, hasHours, ...others }) => {
  const isInTheHours = block => hasHours && !block.all_day
  return {
    ...others,
    hasHours,
    data: { ...data, blocks: data.blocks.filter(isInTheHours) },
    ghosts: ghosts.filter(isInTheHours),
  }
}

export const eventsOf = given => {
  const isSmall = given.arranging && given.narrow
  return drawnEvents(isSmall ? withRoomForBars(given) : given)
}
const drawnEvents = ({ data, ghosts: allGhosts, lines, places, picked, arranging, showsPlaces, hasHours }) => {
  const today = data.now.slice(0, 10)
  const ghosts = allGhosts.filter(ghost => !ghost.isStay)
  const layout = makeLayout({ data, ghosts, lines, hasHours })
  const events = [
    ...hostEvents(layout, picked),
    ...blockEvents(data.blocks, layout, today),
    ...ghostEvents(ghosts, layout, today),
    ...barsOfGhosts(allGhosts.filter(ghost => ghost.isStay)),
  ]
  if (hasHours) {
    events.push(
      ...placeEvents(showsPlaces || arranging ? data.places : {}, places, !!arranging),
      ...agentEvents(lines),
      ...focusEvents(data.focus),
    )
  }
  if (arranging) {
    events.push(...placeBars({ data, places, arranging, hasHours }))
  }
  return { events, hosts: layout.hosts }
}
