import { useEffect, useRef, useState } from 'react'
import { DayList } from '../agenda/agenda.jsx'
import { Assign } from '../assign/assign.jsx'
import { Work } from '../assign/work.jsx'
import { Cards } from '../boards/cards.jsx'
import { RemoveWithCard } from '../boards/task.jsx'
import { DayOfHabit } from '../habits/day.jsx'
import { HabitForm } from '../habits/form.jsx'
import { ItemForm } from '../item/item-form.jsx'
import { Scope } from '../item/scope.jsx'
import { BehindNumber } from '../numbers/behind.jsx'
import { LookBack } from '../numbers/look-back.jsx'
import { DayPlaces } from '../places/day.jsx'
import { NormalWeek } from '../places/normal-week.jsx'
import { PlanDialog } from '../plan/plan-dialog.jsx'
import { Settings } from '../settings/settings.jsx'
import { Shortcuts } from '../shortcuts.jsx'
import { SpecialDays } from '../special/all-days.jsx'
import { Edit } from '../tasks/edit.jsx'
import { useApp } from './context.js'
import { SignOutQuestion } from './sign-out.jsx'

const WINDOWS = {
  item: ItemForm,
  scope: Scope,
  habitday: DayOfHabit,
  habit: HabitForm,
  places: DayPlaces,
  week: NormalWeek,
  plan: PlanDialog,
  assign: Assign,
  cards: Cards,
  cut: RemoveWithCard,
  edit: Edit,
  work: Work,
  special: SpecialDays,
  settings: Settings,
  keys: Shortcuts,
  numbers: BehindNumber,
  lookback: LookBack,
  day: DayList,
  signout: SignOutQuestion,
}

const DOUBLE_CLICK = 300 // milliseconds

// The second click of a double click on "Add" does not press what lies behind the window.
function Shield() {
  const [isThere, setThere] = useState(true)
  useEffect(() => {
    const timer = setTimeout(() => setThere(false), DOUBLE_CLICK)
    return () => clearTimeout(timer)
  }, [])
  return isThere && <div className="shield" />
}

export function OpenWindow() {
  const { open, agentBoards } = useApp()
  const wasOpen = useRef(false)
  wasOpen.current ||= !!open
  const isBoardOff = !agentBoards
  if (!open || (open.is === 'cards' && isBoardOff)) {
    return wasOpen.current && <Shield />
  }
  const Window = WINDOWS[open.is]
  // Another task is another form: it does not keep what you wrote in the first one.
  const key = open.is === 'item' ? `${open.id || 'new'}${open.day || ''}` : open.is
  return <Window key={key} {...open} />
}
