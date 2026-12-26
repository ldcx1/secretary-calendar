import { host } from './sdk.js'

export const CALENDAR_PATH = '/calendar'
const BOARD_PATH = '/kanban'

export const openCalendar = () => host.navigate(CALENDAR_PATH)
export const isBoardOpen = () => location.hash.startsWith(`#${BOARD_PATH}`)

const WATCH_MS = 20_000
const LOOK_AGAIN_MS = 150
const ACTIONS = ['pointerdown', 'keydown']

// Hermes looks for a chat with the name of a page that it does not know, and goes to its first page when it finds none.
// It asks one agent after the other, so with many agents that takes some seconds. `look` runs again and again in this
// time, but not after the person does something.
const watchHermes = look => {
  const end = performance.now() + WATCH_MS
  const stop = () => {
    clearInterval(timer)
    ACTIONS.forEach(action => removeEventListener(action, stop, true))
  }
  const lookAgain = () => {
    if (performance.now() < end) {
      look(stop)
    } else {
      stop()
    }
  }
  const timer = setInterval(lookAgain, LOOK_AGAIN_MS)
  ACTIONS.forEach(action => addEventListener(action, stop, true))
  return stop
}

const BOARD_IS_OFF = {
  kind: 'info',
  title: 'The page of the boards is off',
  message: 'Switch on the plugin “Kanban” in Hermes Market, Plugins.',
  durationMs: 9000,
}

// The page of the boards can be off. After the way back the calendar is a new page, so Hermes itself shows the words.
export const openBoard = () => {
  host.navigate(BOARD_PATH)
  watchHermes(stop => {
    if (!isBoardOpen()) {
      stop()
      openCalendar()
      host.notify(BOARD_IS_OFF)
    }
  })
}

const isFirstStart = () => {
  const isFirst = !window.__secretary_calendar_opened
  window.__secretary_calendar_opened = true
  return isFirst
}

// Hermes was opened with the address of the calendar, before the plugin was there.
export const comeBackAfterStart = ctx => {
  const address = performance.getEntriesByType('navigation')[0]?.name || ''
  if (!isFirstStart() || !address.endsWith(`#${CALENDAR_PATH}`)) {
    return
  }
  const comeBack = () => {
    if (location.hash !== `#${CALENDAR_PATH}`) {
      openCalendar()
    }
  }
  ctx.onDispose(watchHermes(comeBack))
  comeBack()
}
