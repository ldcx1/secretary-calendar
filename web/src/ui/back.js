// "Back" of the browser or of the phone closes the window that is open, not the page. For this the page has a second
// entry in the history while a window is open. It stays there afterwards, and "Back" without a window jumps over it.
import { useEffect } from 'react'

const windows = [] // functions that close an open window, the one on top is the last

const addEntry = () => {
  if (!history.state?.isAboveCalendar) {
    history.replaceState({ ...history.state, isCalendar: true }, '')
    history.pushState({ ...history.state, isCalendar: false, isAboveCalendar: true }, '')
  }
}

const goBack = () => {
  if (!history.state?.isCalendar) {
    return
  }
  const closeTop = windows.at(-1)
  if (closeTop) {
    closeTop()
  } else {
    history.back()
  }
}

export const useBackOfPage = () => {
  useEffect(() => {
    addEventListener('popstate', goBack)
    return () => removeEventListener('popstate', goBack)
  }, [])
}

export const useBackOfWindow = latestClose => {
  useEffect(() => {
    const close = () => latestClose.current()
    windows.push(close)
    return () => {
      windows.splice(windows.indexOf(close), 1)
    }
  }, [])
  // After "Back" the window can still be there, with a question.
  useEffect(addEntry)
}
