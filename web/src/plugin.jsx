// The page inside Hermes. React and the SDK come from Hermes. The calendar inside brings its own small renderer.
import { App } from './app/app.jsx'
import { setDoor } from './door.js'
import { doorThroughHermes } from './hermes/door.js'
import { font } from './hermes/font.js'
import { labelCardsOnBoard } from './hermes/labels.js'
import { CALENDAR_PATH, comeBackAfterStart, openCalendar } from './hermes/pages.js'
import { KEYBINDS_AREA, PALETTE_AREA, ROUTES_AREA, SIDEBAR_NAV_AREA } from './hermes/sdk.js'
import pageStyle from './style/index.css?inline'

const COMMAND = { id: 'secretary-calendar.open', label: 'Open the calendar', run: openCalendar }

const PARTS = [
  { id: 'page', area: ROUTES_AREA, data: { path: CALENDAR_PATH }, render: () => <App /> },
  { id: 'nav', area: SIDEBAR_NAV_AREA, data: { path: CALENDAR_PATH, label: 'Calendar', codicon: 'calendar' } },
  { id: 'open', area: PALETTE_AREA, data: { ...COMMAND, keywords: ['calendar', 'tasks', 'habits', 'plan'] } },
  { id: 'key', area: KEYBINDS_AREA, data: { ...COMMAND, category: 'Calendar', defaults: [] } },
]

const addStyle = ctx => {
  const style = document.createElement('style')
  style.textContent = font + pageStyle
  document.head.append(style)
  ctx.onDispose(() => style.remove())
}

export default {
  id: 'secretary-calendar',
  name: 'Secretary Calendar',
  defaultEnabled: true,
  register(ctx) {
    setDoor(doorThroughHermes(ctx))
    addStyle(ctx)
    labelCardsOnBoard(ctx)
    ctx.registerMany(PARTS)
    comeBackAfterStart(ctx)
  },
}
