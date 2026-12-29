// `open` is {is: its name in windows.jsx, at: the box or the point beside which it opens, and what it needs}.
import { useEffect, useRef, useState } from 'react'
import { boxOf, placeOf, pointOf } from '../ui/box.js'
import { forgetInBrowser, forgetSent, keepSent } from './unsaved.jsx'

export const useOpenWindow = ({ page, act, folder }) => {
  const [open, setOpen] = useState(null)
  const [notSaved, setNotSaved] = useState([]) // Windows that come back when no other one is open.
  const grid = useRef(null)

  useEffect(() => {
    if (!open && notSaved.length) {
      const [first, ...others] = notSaved
      setOpen(first)
      setNotSaved(others)
    }
  }, [open, notSaved])

  const close = () => {
    setOpen(null)
    forgetInBrowser()
    grid.current?.unselect()
  }

  // Close the window at once and save. When the server does not take it, the window opens again with its words: `again`.
  const closeAndSave = async (request, message, again) => {
    close()
    keepSent(folder, again)
    const answer = await act(request, message)
    if (answer) {
      forgetSent(again)
    } else {
      setNotSaved(others => [...others, again])
    }
    return answer
  }

  const where = (element, event) => {
    if (element?.isConnected) {
      return boxOf(element, page.current)
    }
    const { left, top, width } = placeOf(page.current)
    if (event?.clientX) {
      const { x, y } = pointOf(event, page.current)
      return { x: x - left, y: y - top, w: 1, h: 1 }
    }
    return { x: width / 2 - 200, y: 90, w: 1, h: 1 }
  }

  const newTask = (draft = {}, element, event) => setOpen({ is: 'item', at: where(element, event), draft })

  return { open, setOpen, close, closeAndSave, where, newTask, grid }
}
