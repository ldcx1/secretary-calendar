import { useEffect } from 'react'
import { turnPage } from './views.js'

const FIELDS = 'input,textarea,select,[contenteditable=true]'
const VIEW_OF_KEY = {
  1: 'day',
  2: 'week',
  3: 'month',
  4: 'year',
  5: 'agenda',
  d: 'day',
  w: 'week',
  m: 'month',
  y: 'year',
  a: 'agenda',
}

const keysOfPage = app => ({
  n: () => app.newTaskOfPage(),
  '/': () => {
    app.search()
    setTimeout(() => app.root.current.querySelector('.search input')?.focus(), 60)
  },
  '?': () => app.setOpen({ is: 'keys' }),
  Escape: () => {
    if (app.picked.size) {
      app.setPicked(new Map())
    } else if (app.shownProposalId) {
      app.show(null)
    }
  },
})

const keysOfCalendar = app => {
  const back = () => app.setDay(turnPage(app.view, app.day, -1))
  const forward = () => app.setDay(turnPage(app.view, app.day, 1))
  return {
    t: () => app.setDay(app.now.slice(0, 10)),
    ArrowLeft: back,
    k: back,
    ArrowRight: forward,
    j: forward,
    l: () => app.setOpen({ is: 'places', days: [app.day], at: app.where(null) }),
    s: () => app.setSide(!app.side),
    p: () => app.setOpen({ is: 'plan' }),
  }
}

const actionOf = (key, app) => {
  if (app.tab === 'calendar' && VIEW_OF_KEY[key]) {
    return () => app.setView(VIEW_OF_KEY[key])
  }
  const keys = app.tab === 'calendar' ? { ...keysOfPage(app), ...keysOfCalendar(app) } : keysOfPage(app)
  return keys[key]
}

const isTyping = (target, page) => {
  const isOutside = target !== document.body && !page.contains(target)
  return isOutside || !!target.matches?.(FIELDS)
}

export const useKeys = app => {
  useEffect(() => {
    const onKey = e => {
      const page = app.root.current
      const isVisible = !!page?.offsetParent
      if (!isVisible || !app.start || app.open || isTyping(e.target, page)) {
        return
      }
      const isControl = e.ctrlKey || e.metaKey
      const isUndo = isControl && !e.shiftKey && e.key.toLowerCase() === 'z'
      const hasModifier = isControl || e.altKey
      const action = isUndo ? app.undoLast : !hasModifier && actionOf(e.key, app)
      if (action) {
        e.preventDefault()
        action()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })
}
