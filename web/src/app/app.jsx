import { useRef } from 'react'
import { Focus } from '../focus/page.jsx'
import { Habits } from '../habits/habits.jsx'
import { Numbers } from '../numbers/numbers.jsx'
import { ManyBar } from '../tasks/many-bar.jsx'
import { Tasks } from '../tasks/tasks.jsx'
import { useBackOfPage } from '../ui/back.js'
import { Button } from '../ui/button.jsx'
import { Bar, TabsOfPhone } from './bar.jsx'
import { CalendarBar } from './calendar-bar.jsx'
import { Calendar } from './calendar.jsx'
import { AppContext, useApp } from './context.js'
import { useKeys } from './keys.js'
import { Messages } from './messages.jsx'
import { useAppState } from './state.js'
import { OpenWindow } from './windows.jsx'

const PAGES = { calendar: Calendar, tasks: Tasks, habits: Habits, focus: Focus, numbers: Numbers }

function Opening({ problem, onAgain }) {
  if (!problem) {
    return (
      <div className="wait">
        <p>The calendar opens…</p>
      </div>
    )
  }
  return (
    <div className="wait">
      <p>{problem.message}</p>
      <Button kind="main" onClick={onAgain}>
        Try again
      </Button>
    </div>
  )
}

function Content() {
  const { arranging, tab, picked, narrow, messages, open, undo } = useApp()
  const Page = PAGES[tab]
  return (
    <>
      <Bar />
      {tab === 'calendar' && <CalendarBar />}
      <main className={`body ${tab}`}>
        <Page />
      </main>
      {picked.size > 0 && <ManyBar />}
      {narrow && <TabsOfPhone />}
      <OpenWindow />
      <Messages isInPanel={!!arranging && tab === 'calendar' && !open} messages={messages} onUndo={undo} />
    </>
  )
}

export function App() {
  const page = useRef(null)
  const app = useAppState(page)
  useKeys(app)
  useBackOfPage()
  const isPhone = app.start && app.narrow
  const phoneClass = `${isPhone ? 'phone' : ''} ${isPhone && app.turned ? 'turned' : ''}`
  // The start does not replace this element: usePageSize() watches it.
  return (
    <AppContext.Provider value={app}>
      <div className={`wd ${phoneClass}`} data-look={app.look} ref={page}>
        {app.start ? <Content /> : <Opening onAgain={app.load} problem={app.problem} />}
      </div>
    </AppContext.Provider>
  )
}
