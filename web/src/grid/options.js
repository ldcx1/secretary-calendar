import dayGrid from 'fullcalendar/daygrid'
import theme from 'fullcalendar/themes/classic'
import timeGrid from 'fullcalendar/timegrid'
import { timeText, toDay } from '../time.js'
import { agentLine } from './agent-line.js'
import { bandContent } from './band.js'
import { blockContent } from './block-content.js'
import { blockWords, signWords } from './block-words.js'
import { element } from './draw.js'
import { hostContent } from './host-content.js'
import interaction from './interaction.js'
import { barClass, barContent, barWords, endClass } from './place-bars.js'
import { isPlace } from './place-pointer.js'
import { makeHint, pointerOptions } from './pointer.js'
import { daysAhead, isInRows, OWN_VIEWS, VIEWS } from './views.js'

const ONE_DAY = 24 * 60 * 60 * 1000 // milliseconds

const FIXED = {
  plugins: [theme, interaction, timeGrid, dayGrid],
  views: OWN_VIEWS,
  timeZone: 'UTC',
  locale: 'en-GB',
  headerToolbar: false,
  footerToolbar: false,
  height: '100%',
  allDayText: '',

  nowIndicator: true,
  dragScroll: false, // edge-scroll.js
  slotDuration: '00:30:00',
  snapDuration: '00:15:00',
  slotHeaderContent: '', // rail.jsx
  eventTimeFormat: { hour: '2-digit', minute: '2-digit', hour12: false },

  editable: true,
  selectable: true,
  selectMirror: true,
  selectMinDistance: 5,
  unselectAuto: false,
  droppable: true,
  dragRevertDuration: 150,
  eventDragMinDistance: 4,
  eventLongPressDelay: 350,
  selectLongPressDelay: 350,
  eventResizableFromStart: true,

  forceEventDuration: true,
  slotEventOverlap: false,
  eventDisplay: 'block',
  dayMaxEventRows: true,
  eventOrder: 'front,start,-duration,rank,title',
  eventOrderStrict: false,
  eventMinHeight: 14,
}

const CLASSES = {
  tableHeaderClass: 'heads',
  tableBodyClass: 'below',
  allDayDividerClass: 'rule',
  dayHeaderDividerClass: 'rule',
  slotHeaderDividerClass: 'rule',
  nowIndicatorLineClass: 'nl',
  nowIndicatorDotClass: 'nd',
  eventInnerClass: 'in',
  dayCellTopClass: 'ct',
  dayCellTopInnerClass: 'ct',
  dayCellInnerClass: 'ci',
  dayCellBottomClass: 'cb',
  dayHeaderInnerClass: 'hi',
  dayLaneClass: 'ln',
  dayLaneInnerClass: 'lane',
  moreLinkClass: 'more-link',
  moreLinkInnerClass: 'more-in',
}

// For us Monday is 0, for the library it is 1.
export const firstDayOf = settings => (settings.first_day + 1) % 7

const optionsOf = settings => ({
  firstDay: firstDayOf(settings),
  defaultTimedEventDuration: { minutes: settings.length },
})

const isFullHour = info => /:00(:|$)/.test(info.timeText ?? '') || !info.date?.getUTCMinutes()

const timeOptions = latest => ({
  viewClass: info => (isInRows(info.view.type) ? 'v-rows' : 'v-time'),
  slotLaneClass: info => (isFullHour(info) ? 'sl hour' : 'sl'),
  now: () => `${latest().now}:00Z`,
  datesSet: info => latest().onRange(toDay(info.start), toDay(info.end), { ahead: daysAhead(info.view.type) }),
  moreLinkContent: info => `+${info.num}`,
  moreLinkHint: count => `Show ${count} more`,
})

const minutesOf = ({ start, end }, block) => (block.all_day || !start ? 0 : (end - start) / 60000)

const isOfSomeDays = ({ allDay, start, end }) => allDay && end - start > ONE_DAY

const heightClass = (minutes, view) => {
  if (isInRows(view.type)) {
    return 'inrow'
  }
  return minutes >= 75 ? 'tall' : ''
}

const blockClass = (info, picked) => {
  const { event } = info
  const { bar, block, color, count, ghost, old, lies } = event.extendedProps
  if (event.display === 'background') {
    return ''
  }
  if (bar) {
    return barClass(info)
  }
  if (!block) {
    return isPlace(event) ? `ev stay drag c-${color}` : 'ev mirror'
  }
  const minutes = minutesOf(event, block)
  return [
    'ev',
    `k-${block.kind}`,
    `c-${block.color || 'gray'}`,
    `s-${block.state}`,
    minutes && minutes <= 30 ? 'short' : '',
    minutes && minutes < 30 ? 'tiny' : '',
    heightClass(minutes, info.view),
    block.all_day ? 'all' : '',
    isOfSomeDays(event) ? 'long' : '',
    ghost ? 'ghost' : '',
    old ? 'old' : '',
    count === 'today' ? 'now' : '',
    block.conflict ? 'clash' : '',
    lies || '',
    info.isDragging || info.isResizing || info.isMirror ? 'drag' : '',
    picked.has(event.id) ? 'chosen' : '',
  ].join(' ')
}

const mouseWords = (block, count) => {
  if (block.kind === 'layer') {
    return block.title
  }
  return block.kind === 'special' ? blockWords(block, count) : ''
}

const describeBar = (event, el) => {
  el.setAttribute('aria-label', barWords(event))
  el.dataset.id = event.id
}

const describeBlock = ({ event, el }) => {
  const { bar, block, count } = event.extendedProps
  if (bar) {
    describeBar(event, el)
  }
  if (block) {
    el.setAttribute('aria-label', blockWords(block, count))
    el.title = mouseWords(block, count)
    el.dataset.signs = signWords(block)
    el.dataset.id = event.id
  }
}

// The library hides the heads of the days and each background from a screen reader. Ours have buttons and names.
const showHeadToReaders = ({ el }) => el.querySelector(':scope > [aria-hidden]')?.removeAttribute('aria-hidden')
const describeBackground = ({ event, el }) => {
  const { band, focus, host, agents, placeName } = event.extendedProps
  if (host || agents || placeName || band) {
    el.closest('[aria-hidden]')?.removeAttribute('aria-hidden')
  }
  if (focus) {
    el.title = `Focus time, ${timeText(focus.start)} to ${timeText(focus.end)}: ${focus.title}`
  }
}

const backgroundContent = (props, tools) => {
  if (props.agents) {
    return { domNodes: [agentLine(props.agents, tools.latest)] }
  }
  if (props.band) {
    return { domNodes: bandContent(props.band, tools.latest) }
  }
  if (props.placeName) {
    return { domNodes: [element('span', 'bn', props.placeName)] }
  }
  return props.host ? { domNodes: hostContent(props.host, props, tools) } : ''
}

const blockOptions = tools => ({
  eventContent: info => {
    if (info.event.extendedProps.bar) {
      return { domNodes: [barContent(info)] }
    }
    if (isPlace(info.event)) {
      return { domNodes: [element('b', 'tt', info.event.title)] }
    }
    tools.fitSoon()
    return { domNodes: blockContent(info) }
  },
  eventClass: info => blockClass(info, tools.latest().app.picked),
  eventDidMount: describeBlock,
  rowEventBeforeClass: endClass('first'),
  rowEventAfterClass: endClass('last'),
  backgroundEventClass: info => info.event.extendedProps.cls,
  backgroundEventContent: info => backgroundContent(info.event.extendedProps, tools),
  backgroundEventDidMount: describeBackground,
})

// The library keeps these functions as long as it lives, so `latest` gives the data and the handlers of now.
export const makeOptions = ({ view, day, settings, latest, box, fitSoon, heads }) => {
  const showHint = makeHint(latest)
  return {
    ...FIXED,
    ...CLASSES,
    ...optionsOf(settings),
    ...timeOptions(latest),
    ...heads,
    dayHeaderDidMount: showHeadToReaders,
    ...blockOptions({ latest, fitSoon, showHint }),
    ...pointerOptions(latest, box, showHint),
    initialView: VIEWS[view],
    initialDate: day,
  }
}
