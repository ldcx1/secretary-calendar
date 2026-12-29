import dayGrid from 'fullcalendar/daygrid'
import interaction from 'fullcalendar/interaction'
import theme from 'fullcalendar/themes/classic'
import timeGrid from 'fullcalendar/timegrid'
import { clockOf, minuteOf, timeText, toDay } from '../time.js'
import { agentLine } from './agent-line.js'
import { blockContent } from './block-content.js'
import { blockWords, signWords } from './block-words.js'
import { element } from './draw.js'
import { hostContent } from './host-content.js'
import { makeHint, pointerOptions } from './pointer.js'
import { isInRows, OWN_VIEWS, VIEWS } from './views.js'

const FIXED = {
  plugins: [theme, interaction, timeGrid, dayGrid],
  views: OWN_VIEWS,
  timeZone: 'UTC',
  locale: 'en-GB',
  headerToolbar: false,
  footerToolbar: false,
  height: '100%',
  expandRows: true,
  allDayText: '',

  nowIndicator: true,
  scrollTimeReset: false,
  slotDuration: '00:30:00',
  snapDuration: '00:15:00',
  slotMinHeight: 28,
  slotHeaderInterval: '01:00',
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
  allDayDividerClass: 'rule',
  dayHeaderDividerClass: 'rule',
  slotHeaderDividerClass: 'rule',
  nowIndicatorLineClass: 'nl',
  nowIndicatorDotClass: 'nd',
  nowIndicatorHeaderClass: 'nh',
  eventInnerClass: 'in',
  dayCellTopClass: 'ct',
  dayCellTopInnerClass: 'ct',
  dayHeaderInnerClass: 'hi',
  dayLaneClass: 'ln',
  dayLaneInnerClass: 'lane',
  moreLinkClass: 'more-link',
  moreLinkInnerClass: 'more-in',
}

// For us Monday is 0, for the library it is 1.
export const firstDayOf = settings => (settings.first_day + 1) % 7

const HALF_AN_HOUR = 30
const optionsOf = (settings, now) => ({
  firstDay: firstDayOf(settings),
  // At night the line of now is above the start of your day.
  scrollTime: `${clockOf(Math.max(0, Math.min(minuteOf(settings.day_start), minuteOf(now)) - HALF_AN_HOUR))}:00`,
  slotHeaderFormat:
    settings.clock === 12 ? { hour: 'numeric', hour12: true } : { hour: '2-digit', minute: '2-digit', hour12: false },
  defaultTimedEventDuration: { minutes: settings.length },
})

// The time of now is as high as 20 minutes. At the two ends of the day, half of it has no place.
const edgeOfDay = minute => {
  if (minute < 10) {
    return 'first'
  }
  return minute > 24 * 60 - 10 ? 'last' : ''
}

const isFullHour = info => /:00(:|$)/.test(info.timeText ?? '') || !info.date?.getUTCMinutes()

const timeOptions = latest => ({
  viewClass: info => (isInRows(info.view.type) ? 'v-rows' : 'v-time'),
  slotLaneClass: info => (isFullHour(info) ? 'sl hour' : 'sl'),
  now: () => `${latest().now}:00Z`,
  nowIndicatorHeaderContent: () => {
    const { now } = latest()
    const withoutHalf = timeText(now).replace(/ .m$/, '')
    return { domNodes: [element('span', `nt ${edgeOfDay(minuteOf(now))}`, withoutHalf)] }
  },
  datesSet: info => latest().onRange(toDay(info.start), toDay(info.end)),
  moreLinkContent: info => `+${info.num}`,
  moreLinkHint: count => `Show ${count} more`,
})

const minutesOf = ({ start, end }, block) => (block.all_day || !start ? 0 : (end - start) / 60000)

const heightClass = (minutes, view) => {
  if (isInRows(view.type)) {
    return 'inrow'
  }
  return minutes >= 75 ? 'tall' : ''
}

const blockClass = (info, picked) => {
  const { event } = info
  const { block, count, ghost, old, lies } = event.extendedProps
  if (event.display === 'background') {
    return ''
  }
  if (!block) {
    return 'ev mirror'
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
    ghost ? 'ghost' : '',
    old ? 'old' : '',
    count === 'today' ? 'now' : '',
    block.conflict ? 'clash' : '',
    lies || '',
    info.isDragging || info.isResizing ? 'drag' : '',
    picked.has(event.id) ? 'chosen' : '',
  ].join(' ')
}

const mouseWords = (block, count) => {
  if (block.kind === 'layer') {
    return block.title
  }
  return block.kind === 'special' ? blockWords(block, count) : ''
}

const describeBlock = ({ event, el }) => {
  const { block, count } = event.extendedProps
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
  const { focus, host, agents, placeName } = event.extendedProps
  if (host || agents || placeName) {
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
  if (props.placeName) {
    return { domNodes: [element('span', 'bn', props.placeName)] }
  }
  return props.host ? { domNodes: hostContent(props.host, props, tools) } : ''
}

const blockOptions = tools => ({
  eventContent: info => {
    tools.fitSoon()
    return { domNodes: blockContent(info) }
  },
  eventClass: info => blockClass(info, tools.latest().app.picked),
  eventDidMount: describeBlock,
  backgroundEventClass: info => info.event.extendedProps.cls,
  backgroundEventContent: info => backgroundContent(info.event.extendedProps, tools),
  backgroundEventDidMount: describeBackground,
})

// The library keeps these functions as long as it lives, so `latest` gives the data and the handlers of now.
export const makeOptions = ({ view, day, settings, latest, root, fitSoon, heads }) => {
  const showHint = makeHint(latest)
  return {
    ...FIXED,
    ...CLASSES,
    ...optionsOf(settings, latest().now),
    ...timeOptions(latest),
    ...heads,
    dayHeaderDidMount: showHeadToReaders,
    ...blockOptions({ latest, fitSoon, showHint }),
    ...pointerOptions(latest, root, showHint),
    initialView: VIEWS[view],
    initialDate: day,
  }
}
