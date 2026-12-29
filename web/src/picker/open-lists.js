import { useEffect, useRef, useState } from 'react'
import { placeOf } from '../ui/box.js'

const SPACE_AROUND = 12
const PRESSES = ['pointerdown', 'pointerup', 'pointercancel']

// The lists and the field that they belong to, with its label, come into sight. The field counts more.
const scrollToLists = (lists, input) => {
  if (!lists) {
    return
  }
  const labelled = input.closest('.field') || input
  const part = lists.closest('.in')
  if (!part) {
    lists.scrollIntoView({ block: 'nearest' })
    labelled.scrollIntoView({ block: 'nearest' })
    return
  }
  const visible = placeOf(part)
  const field = placeOf(labelled)
  const hiddenBelow = placeOf(lists).bottom - visible.bottom + SPACE_AROUND
  const roomAbove = field.top - visible.top - SPACE_AROUND
  part.scrollTop += Math.min(Math.max(0, hiddenBelow), roomAbove)
}

const useIsPressed = isOn => {
  const isDown = useRef(false)
  useEffect(() => {
    if (!isOn) {
      return undefined
    }
    const onPress = e => {
      isDown.current = e.type === 'pointerdown'
    }
    PRESSES.forEach(name => addEventListener(name, onPress, true))
    return () => PRESSES.forEach(name => removeEventListener(name, onPress, true))
  }, [isOn])
  return isDown
}

export const useOpenLists = ({ input, lists, isTouch, onOpen }) => {
  const [isOpen, setOpen] = useState(false)
  const [isWriting, setWriting] = useState(false) // on a phone: with its keyboard, and not with the lists
  const isPressed = useIsPressed(isOpen)
  const open = () => {
    setOpen(true)
    onOpen?.(true)
  }
  const close = () => {
    setOpen(false)
    setWriting(false)
    onOpen?.(false)
  }
  const writeWithKeyboard = () => {
    setWriting(true)
    setTimeout(() => {
      input.current.focus()
      input.current.select()
    }, 0)
  }

  useEffect(() => {
    if (!isOpen) {
      return undefined
    }
    if (!isTouch && document.activeElement === input.current) {
      input.current.select()
    }
    // One picture later the window around the lists has its new size.
    const frame = requestAnimationFrame(() => scrollToLists(lists.current, input.current))
    return () => cancelAnimationFrame(frame)
  }, [isOpen])

  const contains = element => element === input.current || !!lists.current?.contains(element)
  const closeWhenLeft = () => {
    if (!contains(document.activeElement)) {
      close()
    }
  }
  // After a press of the mouse the lists wait for its end: else the page moves under it, and the click is lost.
  const closeAfterPress = () => {
    if (isPressed.current) {
      addEventListener('pointerup', () => setTimeout(closeWhenLeft, 60), { once: true, capture: true })
    } else {
      setTimeout(closeWhenLeft, 0)
    }
  }
  return { isOpen, open, close, closeAfterPress, contains, isWriting, writeWithKeyboard }
}
