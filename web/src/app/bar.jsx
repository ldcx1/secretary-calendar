import { door, NoAnswer } from '../door.js'
import { FocusPill } from '../focus/pill.jsx'
import { Button } from '../ui/button.jsx'
import { Icon } from '../ui/icon.jsx'
import { Menu } from '../ui/menu.jsx'
import { useApp } from './context.js'
import { useSignOutOrQuestion } from './sign-out.jsx'
import { TABS, titleOf } from './views.js'

function Tabs() {
  const { tab, setTab } = useApp()
  return (
    <nav aria-label="Parts of the calendar" className="tabs">
      {TABS.map(([key, name]) => (
        <button aria-current={tab === key ? 'page' : undefined} key={key} onClick={() => setTab(key)} type="button">
          {name}
        </button>
      ))}
    </nav>
  )
}

export function TabsOfPhone() {
  const { tab, setTab } = useApp()
  return (
    <nav aria-label="Parts of the calendar" className="tabs low">
      {TABS.map(([key, name, icon]) => (
        <button aria-current={tab === key ? 'page' : undefined} key={key} onClick={() => setTab(key)} type="button">
          <Icon name={icon} size={20} />
          <span>{name}</span>
        </button>
      ))}
    </nav>
  )
}

export function Heading() {
  const { tab, view, day, first, last, narrow } = useApp()
  const isCalendar = tab === 'calendar'
  const [title, quietWord] = isCalendar ? titleOf({ view, day, first, last }) : [TABS.find(([key]) => key === tab)[1]]
  const hasRoom = !(narrow && isCalendar && view === 'day')
  return (
    <h1 aria-live="polite">
      {title}
      {quietWord && hasRoom && <span> {quietWord}</span>}
    </h1>
  )
}

function AgentsButton() {
  const { proposals, setOpen } = useApp()
  const waiting = proposals.filter(proposal => proposal.state === 'open' && proposal.by !== 'planner').length
  const isWorking = proposals.some(proposal => proposal.state === 'working')
  if (!waiting && !isWorking) {
    return null
  }
  const waitingWords = `${waiting} ${waiting === 1 ? 'proposal waits' : 'proposals wait'} for your answer`
  return (
    <Button
      icon="agent"
      kind="soft"
      label={waiting ? waitingWords : 'An agent works for you'}
      onClick={() => setOpen({ is: 'work' })}
    >
      {isWorking ? 'Works…' : waiting}
    </Button>
  )
}

function MoreMenu() {
  const { arrange, canAssign, search, setOpen } = useApp()
  const signOut = useSignOutOrQuestion()
  const items = [
    { text: 'Change where you are', icon: 'place', key: 'O', do: () => arrange() },
    { text: 'Places and the normal week', icon: 'place', do: () => setOpen({ is: 'week' }) },
    { text: 'Special days', icon: 'star', do: () => setOpen({ is: 'special' }) },
    { text: 'Search', icon: 'search', key: '/', do: search },
    canAssign && { text: 'What the agents do', icon: 'agent', do: () => setOpen({ is: 'work' }) },
    '-',
    { text: 'Changes', icon: 'undo', do: () => setOpen({ is: 'settings', part: 'changes' }) },
    { text: 'Import', icon: 'copy', do: () => setOpen({ is: 'settings', part: 'import' }) },
    { text: 'Settings', icon: 'gear', do: () => setOpen({ is: 'settings' }) },
    { text: 'Keys', icon: 'note', key: '?', do: () => setOpen({ is: 'keys' }) },
    door.signOut && { text: 'Sign out', icon: 'leave', do: signOut },
  ]
  return <Menu items={items} label="More" />
}

const wordsOfProblem = (problem, narrow) => {
  if (problem instanceof NoAnswer) {
    return narrow ? 'Offline' : 'No connection'
  }
  return narrow ? 'Error' : 'Error of the calendar'
}

export function Bar() {
  const { narrow, problem, newTaskOfPage } = useApp()
  return (
    <div className="bar">
      {!narrow && <Tabs />}
      {narrow ? <Heading /> : <span className="gap" />}
      {problem && (
        <p className="pill" role="status" title={problem.message}>
          {wordsOfProblem(problem, narrow)}
        </p>
      )}
      <FocusPill />
      <AgentsButton />
      <Button
        icon="plus"
        kind="main"
        label="New task (N)"
        onClick={e => newTaskOfPage(narrow ? null : e.currentTarget)}
      >
        {narrow ? null : 'New task'}
      </Button>
      <MoreMenu />
    </div>
  )
}
